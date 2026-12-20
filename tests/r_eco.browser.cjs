/* R-Eco browser checks at 320 / 390 / 1024 / 1440 px.
 *
 * Drives headless Chrome over the DevTools protocol, so it needs only Node and
 * Chrome (no Playwright). Requires a running server; default
 * ROOM_TEST_URL=http://127.0.0.1:8766. Screenshots land in tmp/r_eco-ui/.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");

const base = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const chromePath = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const debugPort = Number(process.env.CHROME_DEBUG_PORT || 9338);
const output = process.env.R_ECO_UI_OUT || "tmp/r_eco-ui";
fs.mkdirSync(output, { recursive: true });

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

discard = copy.deepcopy(turn)
discard["players"]["Olive"]["hand"] = [19, 0, 24, 45, 68, 46, 69]
discard["phase"] = "discard"
discard["pending"] = {"discard_count": 2, "material": "cans", "stack_emptied": False}
views["discard"] = Game.get_public_view(discard, "Olive")

passv = copy.deepcopy(base)
passv["players"]["Olive"]["hand"] = []
views["pass"] = Game.get_public_view(passv, "Olive")

waiting = copy.deepcopy(turn)
waiting["current_turn"] = "Milo"
views["waiting"] = Game.get_public_view(waiting, "Olive")
views["spectator"] = Game.get_public_view(turn, "visitor")

crowded = Game.init_game({"seed": "ui-crowded"}, roster(NAMES))
crowded["current_turn"] = "Olive"
crowded["player_meta"]["Milo"]["name"] = "VeryLongUnbrokenName测试长名字" * 3
crowded["player_meta"]["Willow"]["name"] = "AnotherLongNameWithoutSpaces" * 3
crowded["players"]["Olive"]["hand"] = [0, 1, 2, 3, 4, 5, 19, 20, 21]
crowded["players"]["Olive"]["rewards"] = {"cans": [0, 1, 2, 3, -2, 4, 5], "glass": [0, 1, 2, 3, -2, 4, 5], "plastic": [0, 1], "paper": []}
crowded["players"]["Milo"]["illegal"] = [0, 1, 2]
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
done = copy.deepcopy(over)
done["confirmed"] = list(done["turn_order"])
views["confirmed"] = Game.get_public_view(done, "Olive")

print(json.dumps(views))
`;

const views = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", PYTHON_VIEWS], { encoding: "utf8" }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let currentStep = "setup";
let currentWidth = 0;
const step = (name) => { currentStep = name; };

const AUDIT = `(() => {
  const panel = document.getElementById("rEcoPanel");
  const pr = panel.getBoundingClientRect();
  const issues = [];
  const visible = (node) => {
    const cs = getComputedStyle(node);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const skipped = (node) => node.closest("#rEcoTip, .obg-help-dialog, .obg-explain-dialog, .obg-hint-dialog, details:not([open])");
  panel.querySelectorAll("*").forEach((node) => {
    if (!visible(node) || skipped(node)) return;
    const r = node.getBoundingClientRect();
    const cs = getComputedStyle(node);
    const name = node.id || String(node.className);
    if (r.left < pr.left - 1 || r.right > pr.right + 1) issues.push(["outside-panel", name]);
    const clips = cs.overflowX !== "visible" && node.clientWidth && node.scrollWidth > node.clientWidth + 1;
    if (clips && !node.classList.contains("r-eco-player-name") && !node.classList.contains("r-eco-end-name")) {
      issues.push(["clipped", name, node.clientWidth, node.scrollWidth]);
    }
  });
  const selectors = [".r-eco-factory", ".r-eco-zone", ".r-eco-player", ".r-eco-card", ".r-eco-reward",
    ".r-eco-chip", ".r-eco-reward-group", ".r-eco-end-card", ".r-eco-btn", ".r-eco-deck-row", ".r-eco-pip"];
  selectors.forEach((sel) => {
    const byParent = new Map();
    panel.querySelectorAll(sel).forEach((node) => {
      if (!visible(node)) return;
      const list = byParent.get(node.parentElement) || [];
      list.push(node);
      byParent.set(node.parentElement, list);
    });
    byParent.forEach((list) => {
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i].getBoundingClientRect();
          const b = list[j].getBoundingClientRect();
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 1 && h > 1) issues.push(["overlap", sel, String(list[i].className), String(list[j].className)]);
        }
      }
    });
  });
  const hand = panel.querySelector("#rEcoHand");
  const overlay = panel.querySelector(".r-eco-confirm");
  if (hand && overlay && visible(overlay)) {
    const hr = hand.getBoundingClientRect();
    const or = overlay.getBoundingClientRect();
    if (overlay.scrollHeight > overlay.clientHeight + 1) issues.push(["overlay-clipped", overlay.scrollHeight, overlay.clientHeight]);
    overlay.querySelectorAll("button").forEach((button) => {
      const br = button.getBoundingClientRect();
      if (br.top < or.top - 1 || br.bottom > or.bottom + 1 || br.left < hr.left - 1 || br.right > hr.right + 1) {
        issues.push(["overlay-button-outside", button.textContent]);
      }
    });
  }
  const helpBtn = document.getElementById("rEcoHelpBtn");
  const reconnectBtn = document.getElementById("gameReconnectBtn");
  const headerAligned = helpBtn && reconnectBtn && visible(helpBtn) && visible(reconnectBtn)
    ? Math.abs(helpBtn.getBoundingClientRect().top - reconnectBtn.getBoundingClientRect().top) < 8 : null;
  return {
    issues,
    pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    innerWidth: window.innerWidth,
    panelHeight: Math.round(pr.height),
    headerAligned,
  };
})()`;

async function connect(port) {
  let version = null;
  for (let i = 0; i < 80 && !version; i += 1) {
    try {
      version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    } catch (error) {
      await sleep(250);
    }
  }
  if (!version) throw new Error("Chrome did not expose a DevTools endpoint");
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  let nextId = 1;
  const pending = new Map();
  const listeners = [];
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(entry.method + ": " + msg.error.message));
      else entry.resolve(msg.result);
    } else if (msg.method) {
      listeners.forEach((fn) => fn(msg));
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { ws, send, listeners };
}

async function openPage(browser, { width, height, mobile }) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  await send("Runtime.enable");
  const metrics = { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile };
  await send("Emulation.setDeviceMetricsOverride", metrics);
  if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const errors = [];
  browser.listeners.push((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown") {
      const detail = msg.params.exceptionDetails;
      errors.push((detail.exception && detail.exception.description) || detail.text);
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      errors.push(msg.params.args.map((arg) => arg.value || arg.description || "").join(" "));
    }
  });
  const page = {
    send,
    errors,
    targetId,
    async eval(expression) {
      const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        throw new Error("eval failed: " + ((res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text) + " :: " + expression.slice(0, 120));
      }
      return res.result.value;
    },
    async waitFor(expression, timeout = 10000) {
      const started = Date.now();
      while (Date.now() - started < timeout) {
        if (await page.eval(expression)) return true;
        await sleep(120);
      }
      throw new Error("timeout waiting for " + expression);
    },
    async goto(url) {
      await send("Page.navigate", { url });
      await page.waitFor("document.readyState === 'complete'", 15000);
    },
    async setViewport(w, h) {
      await send("Emulation.setDeviceMetricsOverride", Object.assign({}, metrics, { width: w, height: h }));
      await sleep(120);
    },
    async screenshot(file) {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(file, Buffer.from(data, "base64"));
    },
    async mouse(type, x, y) {
      await send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    },
    async click(x, y) {
      await page.mouse("mouseMoved", x, y);
      await page.mouse("mousePressed", x, y);
      await page.mouse("mouseReleased", x, y);
    },
    async tap(x, y) {
      // CDP touch commands reject in this Chrome build, so dispatch a touch
      // pointer sequence at the real hit-tested target instead.
      const hit = await page.eval(`(() => {
        const target = document.elementFromPoint(${x}, ${y});
        if (!target) return false;
        const init = { bubbles: true, cancelable: true, composed: true, pointerId: 91, isPrimary: true,
          pointerType: "touch", clientX: ${x}, clientY: ${y}, button: 0, buttons: 1 };
        target.dispatchEvent(new PointerEvent("pointerdown", init));
        target.dispatchEvent(new PointerEvent("pointerup", Object.assign({}, init, { buttons: 0 })));
        target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: ${x}, clientY: ${y} }));
        return true;
      })()`);
      assert.equal(hit, true, `no element at ${x},${y}`);
    },
    async press(key) {
      const code = key === "Escape" ? 27 : 0;
      await send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
    },
  };
  return page;
}

async function pointOf(page, selector) {
  const point = await page.eval(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    node.scrollIntoView({ block: "center", inline: "center" });
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
  })()`);
  assert.ok(point, "missing element " + selector);
  return point;
}

async function act(page, selector, mobile) {
  const point = await pointOf(page, selector);
  if (mobile) await page.tap(point.x, point.y);
  else await page.click(point.x, point.y);
  await sleep(60);
}

const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const count = (selector) => `document.querySelectorAll(${JSON.stringify(selector)}).length`;

let version = 0;
async function render(page, key) {
  version += 1;
  await page.eval(`(() => {
    renderREcoGameState({ room_id: roomId, game_type: "r_eco", state_version: ${version}, view: ${JSON.stringify(views[key])} });
    window.scrollTo(0, 0);
  })()`);
  await sleep(60);
}

async function check(page, label, screenshot) {
  const result = await page.eval(AUDIT);
  if (screenshot) {
    // A mouse parked over the board leaves a hover tip in the capture, and Chrome
    // re-fires that hover after every layout change, so park it off the table.
    await page.mouse("mouseMoved", 2, 2);
    await page.eval("(document.getElementById('rEcoTip') || { classList: { add() {} } }).classList.add('hidden')");
    await sleep(40);
    await page.screenshot(path.join(output, `${label}.png`));
  }
  assert.equal(result.pageOverflow <= 0, true, `${label}: page overflows horizontally ${JSON.stringify(result)}`);
  assert.deepEqual(result.issues, [], `${label}: ${JSON.stringify(result.issues)}`);
  assert.equal(result.headerAligned, true, `${label}: Help and Reconnect are not on one line`);
  return result;
}

async function setupRoom(page) {
  await page.goto(base);
  await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList", 20000);
  await page.eval("typeof window.obgHelpSetLang === 'function' && (window.obgHelpSetLang('zh'), true)");
  await page.eval("void socket.emit('room:create', { name: 'R-Eco QA', game_type: 'r_eco' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('r_eco')", 20000);
  await page.eval(`(() => {
    window.rEcoTestActions = [];
    window.sendAction = (action) => window.rEcoTestActions.push(action);
    playerId = ${JSON.stringify(views.start.you)};
    renderRoomState({ room_id: roomId, game_type: "r_eco", status: "in_game", host_id: playerId,
      players: ${JSON.stringify(views.start.players)}, game_config: {} });
    setGamePanelVisibility("r_eco");
    setRoomControlsCollapsed(true);
  })()`);
  await sleep(200);
}

async function interactions(page, width, mobile) {
  const press = (selector) => act(page, selector, mobile);
  const actions = () => page.eval("window.rEcoTestActions.slice()");
  const reset = () => page.eval("window.rEcoTestActions = []");

  step("deliver");
  // --- deliver flow ---
  await render(page, "turn");
  assert.equal(await page.eval(count(".r-eco-confirm")), 0, "overlay hidden before a card is picked");
  assert.equal(await page.eval(`${q("#rEcoStatus")} && ${q("#rEcoStatus")}.textContent.includes("Your turn")`), true);
  assert.equal(await page.eval(`${q("#roomControlsPanel")}.classList.contains("r-eco-turn")`), true, "RC dock gets the red-border class on my turn");
  await press('[data-r-eco-card="19"]');
  assert.equal(await page.eval(count(".r-eco-confirm")), 1, "overlay appears after picking a card");
  assert.equal(await page.eval(count(".r-eco-factory.is-target")), 1, "target factory is highlighted");
  await check(page, `${width}-deliver-overlay`, true);
  const overlayText = await page.eval(`${q(".r-eco-confirm")}.innerText`);
  assert.match(overlayText, /Deliver 1 Cans card/);
  assert.match(overlayText, /reward/);
  await press('[data-r-eco-card="0"]');
  assert.match(await page.eval(`${q(".r-eco-confirm")}.innerText`), /Deliver 2 Cans card\(s\) · 3 icon\(s\)/);
  await press('[data-r-eco-action="confirm"]');
  assert.deepEqual(await actions(), [{ type: "deliver", material: "cans", cards: [19, 0] }]);
  // The stubbed sender never answers, so re-render to clear the in-flight lock.
  await render(page, "turn");

  step("cancel");
  // cancel by tapping empty space, then by Escape
  await reset();
  await press('[data-r-eco-card="19"]');
  assert.equal(await page.eval(count(".r-eco-confirm")), 1);
  await act(page, "#rEcoStatus", mobile);
  assert.equal(await page.eval(count(".r-eco-confirm")), 0, "tapping empty space clears the selection");
  await press('[data-r-eco-card="19"]');
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval(count(".r-eco-confirm")), 0, "Escape clears the selection");
  assert.deepEqual(await actions(), []);

  step("switch-material");
  // picking another material switches the selection
  await press('[data-r-eco-card="19"]');
  await press('[data-r-eco-card="24"]');
  assert.equal(await page.eval(count(".r-eco-card.is-selected")), 1);
  assert.equal(await page.eval(`${q('[data-r-eco-card="24"]')}.classList.contains("is-selected")`), true);
  await press('[data-r-eco-action="cancel"]');
  assert.equal(await page.eval(count(".r-eco-confirm")), 0);

  step("scroll-guard");
  // a scroll gesture must not select a card
  await reset();
  await page.eval(`(() => {
    const card = document.querySelector('[data-r-eco-card="19"]');
    const r = card.getBoundingClientRect();
    const start = { pointerId: 77, isPrimary: true, pointerType: "touch", clientX: r.left + 5, clientY: r.top + 5, bubbles: true };
    card.dispatchEvent(new PointerEvent("pointerdown", start));
    card.dispatchEvent(new PointerEvent("pointermove", Object.assign({}, start, { clientY: r.top - 60 })));
    card.dispatchEvent(new PointerEvent("pointerup", Object.assign({}, start, { clientY: r.top - 60 })));
    card.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  })()`);
  await sleep(60);
  assert.equal(await page.eval(count(".r-eco-confirm")), 0, "scrolling does not select");
  assert.deepEqual(await actions(), []);

  step("discard");
  // --- illegal dump flow ---
  await render(page, "discard");
  assert.match(await page.eval(`${q("#rEcoStatus")}.textContent`), /dump/);
  await press('[data-r-eco-card="19"]');
  assert.equal(await page.eval(`${q('[data-r-eco-action="confirm"]')}.disabled`), true, "Dump waits for the full quota");
  await press('[data-r-eco-card="0"]');
  assert.equal(await page.eval(`${q('[data-r-eco-action="confirm"]')}.disabled`), false);
  await check(page, `${width}-dump-overlay`, true);
  await press('[data-r-eco-card="24"]');
  assert.equal(await page.eval(count(".r-eco-card.is-selected")), 2, "quota stays at two cards");
  await press('[data-r-eco-action="confirm"]');
  assert.deepEqual(await actions(), [{ type: "discard", cards: [0, 24] }]);
  await render(page, "discard");

  step("pass");
  // --- pass ---
  await reset();
  await render(page, "pass");
  assert.equal(await page.eval(count('[data-r-eco-action="pass"]')), 1);
  await press('[data-r-eco-action="pass"]');
  assert.deepEqual(await actions(), [{ type: "pass" }]);

  step("waiting");
  // --- waiting / spectator ---
  for (const key of ["waiting", "spectator"]) {
    await render(page, key);
    assert.equal(await page.eval(`${q("#rEcoPanel")}.querySelectorAll("button:enabled").length`), 0, `${key}: no enabled buttons`);
    assert.equal(await page.eval(`${q("#roomControlsPanel")}.classList.contains("r-eco-turn")`), false);
  }

  step("end");
  // --- end of game ---
  await render(page, "over");
  assert.equal(await page.eval(count(".r-eco-end-card")), 4);
  assert.equal(await page.eval(count('[data-r-eco-action="play_again"]')), 0);
  await check(page, `${width}-over`, true);
  await reset();
  await press('[data-r-eco-action="confirm_end"]');
  assert.deepEqual(await actions(), [{ type: "confirm_end" }]);
  await render(page, "confirmed");
  assert.equal(await page.eval(count('[data-r-eco-action="play_again"]')), 1);
  await check(page, `${width}-confirmed`, true);

  step("hint");
  // --- Hint ---
  await render(page, "turn");
  await act(page, "#rEcoHintBtn", false);
  await page.waitFor(`${q(".obg-hint-dialog")} && ${q(".obg-hint-dialog")}.open`);
  const firstHint = await page.eval(`${q(".obg-hint-dialog .obg-help-body")}.innerText`);
  assert.ok(firstHint.length > 20, "hint has advice");
  const currentLang = await page.eval("window.obgHelpLang()");
  const otherLang = currentLang === "en" ? "zh" : "en";
  await act(page, `.obg-hint-dialog [data-obg-help-lang="${otherLang}"]`, false);
  const secondHint = await page.eval(`${q(".obg-hint-dialog .obg-help-body")}.innerText`);
  assert.notEqual(secondHint, firstHint, "hint is bilingual");
  if (width === 390) await page.screenshot(path.join(output, `${width}-hint.png`));
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval(`${q(".obg-hint-dialog")} ? ${q(".obg-hint-dialog")}.open : false`), false);

  step("help");
  // --- Help ---
  const helpDialog = '.obg-help-dialog[data-obg-help-game="r_eco"]';
  await act(page, "#rEcoHelpBtn", false);
  await page.waitFor(`${q(helpDialog)} && ${q(helpDialog)}.open`);
  assert.ok(await page.eval(`${q(helpDialog)}.querySelectorAll(".obg-help-tab").length`) >= 5, "help has tabs");
  await act(page, helpDialog + ' [data-obg-help-lang="en"]', false);
  await sleep(150);
  if (width === 390 || width === 1440) await page.screenshot(path.join(output, `${width}-help-en.png`));
  await act(page, helpDialog + ' [data-obg-help-lang="zh"]', false);
  await sleep(150);
  // The figures live in different tabs and load lazily, so visit every tab.
  const tabIds = await page.eval(`[...${q(helpDialog)}.querySelectorAll("[data-obg-help-tab]")].map((b) => b.dataset.obgHelpTab)`);
  const images = [];
  for (const tabId of tabIds) {
    await act(page, `${helpDialog} [data-obg-help-tab="${tabId}"]`, mobile);
    await sleep(60);
    const found = await page.eval(`Promise.all([...${q(helpDialog)}.querySelectorAll('[data-obg-help-section="${tabId}"] .r-eco-shot img')].map((img) => new Promise((resolve) => {
      const done = () => {
        const r = img.getBoundingClientRect();
        const box = img.closest(".obg-help-dialog").getBoundingClientRect();
        resolve({ src: img.getAttribute("src"), ok: img.complete && img.naturalWidth > 0,
          fits: r.left >= box.left - 1 && r.right <= box.right + 1 && r.width > 40 });
      };
      if (img.complete) done(); else { img.addEventListener("load", done); img.addEventListener("error", done); setTimeout(done, 4000); }
    })))`);
    images.push(...found);
  }
  assert.ok(images.length >= 3, "help embeds the numbered figures");
  images.forEach((img) => assert.equal(img.ok, true, `help figure missing: ${img.src}`));
  images.forEach((img) => assert.equal(img.fits, true, `help figure overflows the dialog: ${img.src}`));
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval(`${q(helpDialog)} ? ${q(helpDialog)}.open : false`), false);

  step("explain");
  // --- Explain ---
  await reset();
  await render(page, "discard");
  await press('[data-r-eco-card="19"]');
  assert.equal(await page.eval(`${q('[data-r-eco-action="confirm"]')}.disabled`), true, "Dump is still disabled with one card picked");
  await act(page, "#rEcoExplainBtn", false);
  assert.equal(await page.eval("document.body.classList.contains('obg-explaining')"), true);
  const style = await page.eval(`(() => {
    const node = document.querySelector('[data-r-eco-explain="recycle"]');
    const cs = getComputedStyle(node);
    return { cursor: cs.cursor, outline: cs.outlineStyle, has: node.classList.contains("obg-has-explanation") };
  })()`);
  assert.deepEqual(style, { cursor: "help", outline: "dashed", has: true });
  // Disabled controls stay explainable.
  const disabledPoint = await pointOf(page, '[data-r-eco-action="confirm"]');
  await page.click(disabledPoint.x, disabledPoint.y);
  await sleep(120);
  assert.equal(await page.eval(`${q(".obg-explain-dialog")} ? ${q(".obg-explain-dialog")}.open : false`), true, "explain dialog opens on a disabled control");
  await page.press("Escape");
  await sleep(80);
  // Explaining an enabled control never fires it.
  await press('[data-r-eco-card="0"]');
  assert.equal(await page.eval(`${q('[data-r-eco-action="confirm"]')}.disabled`), false, "Dump is enabled once the quota is met");
  await act(page, "#rEcoExplainBtn", false);
  const enabledPoint = await pointOf(page, '[data-r-eco-action="confirm"]');
  await page.click(enabledPoint.x, enabledPoint.y);
  await sleep(120);
  assert.equal(await page.eval(`${q(".obg-explain-dialog")} ? ${q(".obg-explain-dialog")}.open : false`), true, "explain dialog opens");
  assert.ok((await page.eval(`${q(".obg-explain-text")}.textContent`)).length > 10);
  assert.deepEqual(await actions(), []);
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval("document.body.classList.contains('obg-explaining')"), false);
  assert.equal(await page.eval(`${q(".obg-explain-dialog")} ? ${q(".obg-explain-dialog")}.open : false`), false);

  step("tooltip");
  // --- tooltips ---
  await render(page, "turn");
  const chip = await pointOf(page, ".r-eco-chip");
  if (mobile) {
    await page.tap(chip.x, chip.y);
    await sleep(80);
    assert.equal(await page.eval(`${q("#rEcoTip")}.classList.contains("hidden")`), false, "tap shows a tip");
    await sleep(3300);
    assert.equal(await page.eval(`${q("#rEcoTip")}.classList.contains("hidden")`), true, "tip disappears after 3 seconds");
  } else {
    await page.mouse("mouseMoved", chip.x, chip.y);
    await sleep(80);
    assert.equal(await page.eval(`${q("#rEcoTip")}.classList.contains("hidden")`), false, "hover shows a tip");
    await page.mouse("mouseMoved", 2, 2);
    await sleep(80);
    assert.equal(await page.eval(`${q("#rEcoTip")}.classList.contains("hidden")`), true, "tip hides on mouse out");
  }
  // Interactive controls never show a tip.
  await act(page, '[data-r-eco-card="19"]', mobile);
  assert.equal(await page.eval(`${q("#rEcoTip")}.classList.contains("hidden")`), true, "buttons do not show tips");
}

async function liveGame(page) {
  await page.goto(base);
  await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList", 20000);
  await page.eval("typeof window.obgHelpSetLang === 'function' && (window.obgHelpSetLang('zh'), true)");
  await page.eval("void socket.emit('room:create', { name: 'R-Eco Live', game_type: 'r_eco' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && isGameAssetsLoaded('r_eco')", 20000);
  await page.eval("void socket.emit('room:add_bot', {})");
  await page.waitFor("currentRoomState.players.length === 2 && !document.getElementById('startBtn').disabled", 15000);
  await page.eval("setRoomControlsCollapsed(false)");
  await page.eval("document.getElementById('startBtn').click()");
  await page.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.current_turn === playerId && !lastGameStatePayload.view.game_over", 40000);
  const before = await page.eval("lastGameStatePayload.state_version");
  await act(page, ".r-eco-card:not([disabled])", true);
  assert.equal(await page.eval(count(".r-eco-confirm")), 1, "live game shows the confirm mask");
  await act(page, '[data-r-eco-action="confirm"]', true);
  await page.waitFor(`lastGameStatePayload.state_version !== ${before}`, 20000);
  const turn = await page.eval("lastGameStatePayload.view.turn_number");
  assert.ok(turn >= 1);
  await check(page, "390-live", true);
  // Reconnecting keeps the seat and the table.
  const identity = await page.eval("[roomId, playerId]");
  await page.send("Page.reload");
  await page.waitFor("document.readyState === 'complete'", 15000);
  await page.waitFor("typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('r_eco') && lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.you === playerId", 30000);
  assert.deepEqual(await page.eval("[roomId, playerId]"), identity);
  assert.equal(await page.eval(count(".r-eco-factory")), 4, "table is restored after a reload");
}

(async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "r-eco-chrome-"));
  const chrome = spawn(chromePath, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDataDir}`, "about:blank",
  ], { stdio: "ignore" });
  let browser = null;
  const failures = [];
  try {
    browser = await connect(debugPort);
    for (const mobile of [true, false]) {
      const page = await openPage(browser, { width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile });
      try {
        await setupRoom(page);
        for (const width of mobile ? [320, 390] : [1024, 1440]) {
          currentWidth = width;
          await page.setViewport(width, width === 320 ? 640 : 860);
          for (const key of ["start", "turn", "crowded", "waiting", "spectator", "discard", "pass", "over"]) {
            step("render-" + key);
            await render(page, key);
            await check(page, `${width}-${key}`, key !== "spectator");
          }
          await interactions(page, width, mobile);
        }
        await page.eval("void socket.emit('room:leave', {})");
      } catch (error) {
        failures.push(`${mobile ? "mobile" : "desktop"} ${currentWidth}px [${currentStep}]: ${error.message}`);
      }
      failures.push(...page.errors.map((message) => `${mobile ? "mobile" : "desktop"} console: ${message}`));
      await browser.send("Target.closeTarget", { targetId: page.targetId }).catch(() => {});
    }
    if (!failures.some((message) => message.startsWith("mobile:"))) {
      const live = await openPage(browser, { width: 390, height: 844, mobile: true });
      try {
        await liveGame(live);
      } catch (error) {
        failures.push("live: " + error.message);
      }
      failures.push(...live.errors.map((message) => "live console: " + message));
    }
  } finally {
    try { browser && browser.ws.close(); } catch (error) { /* ignore */ }
    chrome.kill("SIGTERM");
    await sleep(400);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (error) { /* Chrome may still be writing; the temp dir is disposable */ }
  }
  if (failures.length) {
    console.error("R-Eco browser checks FAILED:\n" + failures.join("\n"));
    process.exit(1);
  }
  console.log("R-Eco browser checks passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
