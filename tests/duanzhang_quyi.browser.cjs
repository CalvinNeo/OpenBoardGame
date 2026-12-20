/* Duanzhang Quyi browser checks at 320 / 390 / 1024 / 1440 px.
 *
 * Drives headless Chrome over the DevTools protocol, so it needs only Node and
 * Chrome (no Playwright). Requires a running server; default
 * ROOM_TEST_URL=http://127.0.0.1:8766. Screenshots land in tmp/duanzhang-quyi-ui/.
 *
 * Views come from the real engine: a Python helper plays the game up to each
 * stage and exports get_public_view() for the human seat, then the page renders
 * them through window.renderDuanzhangQuyiGameState with sendAction stubbed.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");

const base = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const chromePath = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const debugPort = Number(process.env.CHROME_DEBUG_PORT || 9347);
const output = process.env.DUANZHANG_QUYI_UI_OUT || "tmp/duanzhang-quyi-ui";
fs.mkdirSync(output, { recursive: true });

// The two long blocks below live in function comments so that they stay
// verbatim (quotes, indentation) and are extracted at run time.
function extractComment(fn, marker) {
  const src = fn.toString();
  const open = "/*" + marker;
  const start = src.indexOf(open) + open.length;
  const end = src.indexOf("*/", start);
  if (start < open.length || end < 0) throw new Error("missing comment " + marker);
  return src.slice(start, end);
}

function pythonViewsSource() {
/*DUANZHANG_VIEWS
import copy, json, random
from game import duanzhang_quyi as G

random.seed(11)
Game = G.DuanzhangQuyiGame
ORDER = ["Olive", "Milo", "Willow", "Jade"]
CROWD = ["Olive", "Bartholomew the Extremely Long Name", "Willow", "Jade",
         "Maximilian_WithoutAnySpacesAtAll_1234567890", "Penelope"]

def roster(names):
    return [dict(player_id=name, name=name, seat=index, is_bot=(name != "Olive")) for index, name in enumerate(names)]

def crowd_roster():
    return [dict(player_id="p" + str(index), name=name, seat=index, is_bot=(index > 0)) for index, name in enumerate(CROWD)]

def strip(action):
    action = dict(action or {})
    action.pop("delay_ms", None)
    return action

def act(state, pid, action):
    events, error = Game.apply_action(state, pid, strip(action))
    assert error is None, (pid, action, error)

def other_drawer(state, pid):
    return [name for name in state["drawers"] if name != pid][0]

def lock_word(state, proposer, word, char=0):
    act(state, proposer, {"type": "propose_word", "word": word, "char": char})
    if len(state["drawers"]) > 1:
        act(state, other_drawer(state, proposer), {"type": "accept_word"})

def submit_all(state):
    for slot, owner in enumerate(state["slot_drawers"]):
        if slot not in state["drawings"]:
            act(state, owner, {"type": "submit_drawing", "slot": slot,
                "image_data": G._bot_drawing("ui-{0}-{1}-{2}".format(state["round"], owner, slot))})

def fresh_wrong(state, used):
    blocked = set(state["eliminated"]) | {state["target"]} | set(used)
    return next(index for index in range(G.CANDIDATE_COUNT) if index not in blocked)

def fail_try(state):
    used = []
    for pid in list(G._active_guessers(state)):
        choice = fresh_wrong(state, used)
        used.append(choice)
        act(state, pid, {"type": "submit_guess", "word": choice})

def solve_try(state, solver):
    for pid in list(G._active_guessers(state)):
        if pid == solver:
            act(state, pid, {"type": "submit_guess", "word": state["target"]})
        else:
            act(state, pid, {"type": "pass_guess"})

views = {}

# Round 1: Olive draws one character with a partner, two bots guess.
s1 = Game.init_game({"draw_cycles": 1, "draw_seconds": 0}, roster(ORDER))
assert "Olive" in s1["drawers"] and len(s1["drawers"]) == 2, s1["drawers"]
partner = other_drawer(s1, "Olive")
views["select_drawer"] = Game.get_public_view(s1, "Olive")

sp = copy.deepcopy(s1)
act(sp, partner, {"type": "propose_word", "word": 5, "char": 0})
views["select_partner"] = Game.get_public_view(sp, "Olive")

so = copy.deepcopy(s1)
act(so, "Olive", {"type": "propose_word", "word": 5, "char": 1})
views["select_own"] = Game.get_public_view(so, "Olive")

sd = copy.deepcopy(s1)
lock_word(sd, partner, 5, 0)
views["draw_drawer"] = Game.get_public_view(sd, "Olive")

sw = copy.deepcopy(sd)
act(sw, "Olive", {"type": "submit_drawing", "slot": sw["slot_drawers"].index("Olive"),
    "image_data": G._bot_drawing("ui-waiting")})
views["draw_waiting"] = Game.get_public_view(sw, "Olive")

sg1 = copy.deepcopy(sd)
submit_all(sg1)
assert sg1["phase"] == "guess"
views["guess_drawer"] = Game.get_public_view(sg1, "Olive")
views["spectator"] = Game.get_public_view(sg1, "visitor")

st = Game.init_game({"draw_cycles": 1, "draw_seconds": 60}, roster(ORDER))
lock_word(st, other_drawer(st, "Olive"), 5, 0)
views["draw_timer"] = Game.get_public_view(st, "Olive")

# Two-player game: one drawer sketches both characters.
duo = Game.init_game({"draw_cycles": 1, "draw_seconds": 0}, roster(["Olive", "Milo"]))
assert duo["drawers"] == ["Olive"], duo["drawers"]
views["select_solo"] = Game.get_public_view(duo, "Olive")
act(duo, "Olive", {"type": "propose_word", "word": 5, "char": 0})
assert duo["phase"] == "draw"
views["draw_solo"] = Game.get_public_view(duo, "Olive")

# Round 2: Olive is a guesser.
s2 = copy.deepcopy(s1)
lock_word(s2, partner, 5, 0)
submit_all(s2)
solve_try(s2, G._active_guessers(s2)[0])
assert s2["phase"] == "round_over", s2["phase"]
for pid in s2["turn_order"]:
    act(s2, pid, {"type": "next_round"})
assert s2["round"] == 2 and "Olive" not in s2["drawers"], (s2["round"], s2["drawers"])
views["select_guesser"] = Game.get_public_view(s2, "Olive")
lock_word(s2, s2["drawers"][0], 9, 0)
submit_all(s2)
assert s2["phase"] == "guess"
views["guess_guesser"] = Game.get_public_view(s2, "Olive")

s3 = copy.deepcopy(s2)
fail_try(s3)
fail_try(s3)
assert s3["guess_round"] == 3 and s3["hint_order"] and s3["hint_color"] is not None, (s3["guess_round"], s3["hint_order"], s3["hint_color"])
views["guess_hints"] = Game.get_public_view(s3, "Olive")

ssub = copy.deepcopy(s3)
act(ssub, "Olive", {"type": "submit_guess", "word": fresh_wrong(ssub, [])})
assert ssub["phase"] == "guess" and len(ssub["guesses"]) == 1, (ssub["phase"], ssub["guesses"])
views["guess_submitted"] = Game.get_public_view(ssub, "Olive")

ro = copy.deepcopy(s3)
solve_try(ro, "Olive")
assert ro["phase"] == "round_over", ro["phase"]
views["round_over"] = Game.get_public_view(ro, "Olive")
rr = copy.deepcopy(ro)
act(rr, "Olive", {"type": "next_round"})
views["round_over_ready"] = Game.get_public_view(rr, "Olive")

# Full game with bots: final panel, confirmed and game over.
fin = Game.init_game({"draw_cycles": 1, "draw_seconds": 0}, roster(ORDER))
guard = 0
while fin["phase"] != "final" and guard < 5000:
    guard += 1
    moved = False
    for pid in list(fin["turn_order"]):
        move = Game.bot_move(fin, pid)
        if move is not None:
            act(fin, pid, move)
            moved = True
    assert moved, fin["phase"]
views["final"] = Game.get_public_view(fin, "Olive")
fr = copy.deepcopy(fin)
act(fr, "Olive", {"type": "confirm_end"})
views["final_ready"] = Game.get_public_view(fr, "Olive")
for pid in fr["turn_order"]:
    if pid not in fr["ready"]:
        act(fr, pid, {"type": "confirm_end"})
assert fr["game_over"]
views["game_over"] = Game.get_public_view(fr, "Olive")

# Crowded table with long names.
sc = Game.init_game({"draw_cycles": 1, "draw_seconds": 0}, crowd_roster())
lock_word(sc, sc["drawers"][0], 7, 0)
submit_all(sc)
fail_try(sc)
views["crowded"] = Game.get_public_view(sc, "p0")

print(json.dumps(views))
*/
}

function auditSource() {
/*DZQ_AUDIT
(() => {
  const root = document.querySelector('.game-panel[data-game-theme="duanzhang_quyi"]') || document.getElementById("duanzhangQuyiPanel");
  const rr = root.getBoundingClientRect();
  const issues = [];
  const visible = (node) => {
    const cs = getComputedStyle(node);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const r = node.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const skipped = (node) => node.closest("#duanzhangQuyiTooltip, .obg-help-dialog, .obg-explain-dialog, .obg-hint-dialog, details:not([open])");
  const ellipsis = (node) => node.classList.contains("dzq-player-name") || node.tagName === "H2"
    || (node.tagName === "SMALL" && !!(node.parentElement && node.parentElement.closest(".dzq-mask")));
  root.querySelectorAll("*").forEach((node) => {
    if (!visible(node) || skipped(node)) return;
    const r = node.getBoundingClientRect();
    const cs = getComputedStyle(node);
    const name = node.id || String(node.className);
    if (r.left < rr.left - 1 || r.right > rr.right + 1) issues.push(["outside-panel", name]);
    if (r.left < -1 || r.right > window.innerWidth + 1) issues.push(["outside-viewport", name]);
    const clipsX = cs.overflowX !== "visible" && node.clientWidth && node.scrollWidth > node.clientWidth + 1;
    const clipsY = cs.overflowY !== "visible" && node.clientHeight && node.scrollHeight > node.clientHeight + 1;
    if (clipsX && !ellipsis(node)) issues.push(["clipped-x", name, node.clientWidth, node.scrollWidth]);
    if (clipsY && !node.closest(".dzq-log-body")) issues.push(["clipped-y", name, node.clientHeight, node.scrollHeight]);
  });
  root.querySelectorAll(".dzq-mask").forEach((mask) => {
    if (!visible(mask)) return;
    const mr = mask.getBoundingClientRect();
    const card = mask.parentElement.getBoundingClientRect();
    if (mr.left < card.left - 1 || mr.right > card.right + 1 || mr.top < card.top - 1 || mr.bottom > card.bottom + 1) issues.push(["mask-outside-card"]);
    mask.querySelectorAll("button").forEach((button) => {
      const br = button.getBoundingClientRect();
      if (br.left < mr.left - 1 || br.right > mr.right + 1 || br.top < mr.top - 1 || br.bottom > mr.bottom + 1) issues.push(["mask-button-outside", button.textContent]);
      if (br.width < 24 || br.height < 24) issues.push(["mask-button-tiny", button.textContent, br.width, br.height]);
    });
  });
  root.querySelectorAll(".dzq-card").forEach((card) => {
    const cr = card.getBoundingClientRect();
    card.querySelectorAll(".dzq-word").forEach((word) => {
      const wr = word.getBoundingClientRect();
      if (wr.left < cr.left - 1 || wr.right > cr.right + 1 || wr.top < cr.top - 1 || wr.bottom > cr.bottom + 1) issues.push(["word-outside-card", word.textContent]);
      if (word.scrollWidth > word.clientWidth + 1) issues.push(["word-clipped", word.textContent]);
    });
  });
  const selectors = [".dzq-chip", ".dzq-player", ".dzq-board", ".dzq-card", ".dzq-word", ".dzq-color",
    ".dzq-slot-tab", ".dzq-mask button", ".dzq-score-card", ".dzq-history-row", ".dzq-btn", ".dzq-primary", ".dzq-hint", ".dzq-delta"];
  selectors.forEach((sel) => {
    const byParent = new Map();
    root.querySelectorAll(sel).forEach((node) => {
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
  const canvas = root.querySelector(".dzq-canvas:not(.hidden)");
  if (canvas && visible(canvas)) {
    const cr = canvas.getBoundingClientRect();
    if (cr.right > rr.right + 1 || cr.left < rr.left - 1) issues.push(["canvas-outside"]);
    const ratio = cr.width / cr.height;
    if (Math.abs(ratio - 1.6) > 0.05) issues.push(["canvas-ratio", ratio]);
  }
  const helpBtn = document.getElementById("duanzhangQuyiHelpBtn");
  const hintBtn = document.getElementById("duanzhangQuyiHintBtn");
  const explainBtn = document.getElementById("duanzhangQuyiExplainBtn");
  const reconnectBtn = document.getElementById("gameReconnectBtn");
  const headerAligned = helpBtn && reconnectBtn && visible(helpBtn) && visible(reconnectBtn)
    ? Math.abs(helpBtn.getBoundingClientRect().top - reconnectBtn.getBoundingClientRect().top) < 8 : null;
  const hintLeftOfHelp = hintBtn && helpBtn && visible(hintBtn) && visible(helpBtn)
    ? hintBtn.getBoundingClientRect().right <= helpBtn.getBoundingClientRect().left + 1 : null;
  // Download Memories must not appear anywhere in the game panel, header included.
  const memoriesInPanel = root.querySelectorAll("#duanzhangQuyiMemoriesBtn, [data-duanzhang-quyi-explain='memories'], .room-memories-btn").length;
  if (memoriesInPanel) issues.push(["memories-in-panel", memoriesInPanel]);
  const headerRight = Math.max(...[helpBtn, hintBtn, explainBtn, reconnectBtn].filter(Boolean).map((b) => b.getBoundingClientRect().right));
  if (headerRight > window.innerWidth + 1) issues.push(["header-outside-viewport", headerRight]);
  return {
    issues,
    pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    innerWidth: window.innerWidth,
    panelHeight: Math.round(rr.height),
    headerAligned,
    hintLeftOfHelp,
    memoriesInPanel,
  };
})()
*/
}

const PYTHON_VIEWS = extractComment(pythonViewsSource, "DUANZHANG_VIEWS");
const AUDIT = extractComment(auditSource, "DZQ_AUDIT");
const views = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", PYTHON_VIEWS], { encoding: "utf8" }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let currentStep = "setup";
let currentWidth = 0;
const step = (name) => { currentStep = name; };

async function connect(port) {
  let version = null;
  for (let i = 0; i < 80 && !version; i += 1) {
    try {
      version = await (await fetch("http://127.0.0.1:" + port + "/json/version")).json();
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
        throw new Error("eval failed: " + ((res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text) + " :: " + expression.slice(0, 160));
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
      const expression = "(() => { const target = document.elementFromPoint(" + x + ", " + y + "); if (!target) return false;"
        + " const init = { bubbles: true, cancelable: true, composed: true, pointerId: 91, isPrimary: true, pointerType: 'touch', clientX: " + x + ", clientY: " + y + ", button: 0, buttons: 1 };"
        + " target.dispatchEvent(new PointerEvent('pointerdown', init));"
        + " target.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, init, { buttons: 0 })));"
        + " target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: " + x + ", clientY: " + y + " }));"
        + " return true; })()";
      const hit = await page.eval(expression);
      assert.equal(hit, true, "no element at " + x + "," + y);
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
  const expression = "(() => { const node = document.querySelector(" + JSON.stringify(selector) + "); if (!node) return null;"
    + " node.scrollIntoView({ block: 'center', inline: 'center' }); const r = node.getBoundingClientRect();"
    + " return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height }; })()";
  const point = await page.eval(expression);
  assert.ok(point, "missing element " + selector);
  return point;
}

async function act(page, selector, mobile) {
  const point = await pointOf(page, selector);
  if (mobile) await page.tap(point.x, point.y);
  else await page.click(point.x, point.y);
  await sleep(60);
}

const q = (selector) => "document.querySelector(" + JSON.stringify(selector) + ")";
const count = (selector) => "document.querySelectorAll(" + JSON.stringify(selector) + ").length";
const textOf = (selector) => "(document.querySelector(" + JSON.stringify(selector) + ") || {}).textContent || ''";
const hidden = (id) => "document.getElementById(" + JSON.stringify(id) + ").classList.contains('hidden')";

let version = 0;
async function render(page, key) {
  version += 1;
  // Every rendered view starts from a clean client state, so a stubbed send()
  // from the previous check cannot leave its pending lock behind.
  await page.eval("typeof window.clearDuanzhangQuyiState === 'function' && window.clearDuanzhangQuyiState()");
  const expression = "(() => { window.renderDuanzhangQuyiGameState({ room_id: roomId, game_type: 'duanzhang_quyi', state_version: " + version
    + ", view: " + JSON.stringify(views[key]) + " }); window.scrollTo(0, 0); })()";
  await page.eval(expression);
  await sleep(60);
}

async function check(page, label, screenshot) {
  const result = await page.eval(AUDIT);
  if (screenshot) {
    await page.mouse("mouseMoved", 2, 2);
    await page.eval("(document.getElementById('duanzhangQuyiTooltip') || { classList: { add() {} } }).classList.add('hidden')");
    await sleep(40);
    await page.screenshot(path.join(output, label + ".png"));
  }
  assert.equal(result.pageOverflow <= 0, true, label + ": page overflows horizontally " + JSON.stringify(result));
  assert.deepEqual(result.issues, [], label + ": " + JSON.stringify(result.issues));
  assert.equal(result.headerAligned, true, label + ": Help and Reconnect are not on one line");
  assert.equal(result.hintLeftOfHelp, true, label + ": Hint must sit left of Help");
  assert.equal(result.memoriesInPanel, 0, label + ": Download Memories must not appear in the game panel");
  return result;
}

async function setupRoom(page, width) {
  await page.goto(base);
  await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList", 20000);
  await page.eval("typeof window.obgHelpSetLang === 'function' && (window.obgHelpSetLang('zh'), true)");
  await page.eval("void socket.emit('room:create', { name: 'Duanzhang QA', game_type: 'duanzhang_quyi' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('duanzhang_quyi')", 20000);
  await sleep(250);

  // --- lobby: configuration lives in Room Control only ---
  step("lobby");
  assert.equal(await page.eval(hidden("duanzhangQuyiConfigBox")), false, "Room Control shows the config card in the lobby");
  assert.equal(await page.eval(hidden("duanzhangQuyiLobby")), false, "panel shows the lobby line");
  assert.equal(await page.eval(hidden("duanzhangQuyiTable")), true, "table is hidden in the lobby");
  assert.equal(await page.eval("document.getElementById('duanzhangQuyiPanel').contains(document.getElementById('duanzhangQuyiConfigBox'))"), false,
    "config must not sit inside the game panel");
  assert.equal(await page.eval("document.getElementById('duanzhangQuyiConfigBox').getBoundingClientRect().right <= window.innerWidth + 1"), true,
    "config card fits the viewport");
  assert.deepEqual(await page.eval("window.getDuanzhangQuyiConfig()"), { draw_cycles: 1, draw_seconds: 0 });
  assert.equal(await page.eval("document.getElementById('duanzhangQuyiMemoriesBtn') === null"), true,
    "the game panel header has no Download Memories button");
  assert.equal(await page.eval(count(".game-panel #duanzhangQuyiMemoriesBtn, .game-panel [data-duanzhang-quyi-explain='memories'], .game-panel .room-memories-btn")), 0,
    "Download Memories must stay out of the game panel");
  await page.waitFor("!!Array.from(document.querySelectorAll('.room-memories-btn')).find((n) => n.closest('.room-item') && n.closest('.room-item').dataset.roomId === roomId)", 15000);
  assert.deepEqual(await page.eval("(() => { const b = Array.from(document.querySelectorAll('.room-memories-btn')).find((n) => n.closest('.room-item') && n.closest('.room-item').dataset.roomId === roomId); return b ? [b.disabled, b.title] : null; })()"),
    [true, "Memories available once the game starts"], "Room Control owns Download Memories and keeps it disabled in the lobby");
  await page.eval("(() => { const a = document.getElementById('duanzhangQuyiLengthSelect'); a.value = '2'; a.dispatchEvent(new Event('change', { bubbles: true })); const b = document.getElementById('duanzhangQuyiTimerSelect'); b.value = '90'; b.dispatchEvent(new Event('change', { bubbles: true })); })()");
  assert.deepEqual(await page.eval("window.getDuanzhangQuyiConfig()"), { draw_cycles: 2, draw_seconds: 90 });
  await page.eval("(() => { const a = document.getElementById('duanzhangQuyiLengthSelect'); a.value = '1'; const b = document.getElementById('duanzhangQuyiTimerSelect'); b.value = '0'; })()");
  await check(page, width + "-lobby", true);

  const inject = "(() => { window.dzqTestActions = []; window.sendAction = (action) => window.dzqTestActions.push(action);"
    + " playerId = " + JSON.stringify(views.select_drawer.you) + ";"
    + " renderRoomState({ room_id: roomId, game_type: 'duanzhang_quyi', status: 'in_game', host_id: playerId,"
    + " players: " + JSON.stringify(views.select_drawer.players) + ", game_config: {} });"
    + " setGamePanelVisibility('duanzhang_quyi'); setRoomControlsCollapsed(true); window.updateDuanzhangQuyiConfigRow(); })()";
  await page.eval(inject);
  await sleep(200);
  assert.equal(await page.eval(hidden("duanzhangQuyiConfigBox")), true, "config card hides once the game starts");
}

function inkedExpression(canvasSelector) {
  return "(() => { const c = document.querySelector(" + JSON.stringify(canvasSelector) + "); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;"
    + " for (let i = 0; i < d.length; i += 4) { if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) return true; } return false; })()";
}

async function scribble(page, canvasSelector) {
  const expression = "(() => { const c = document.querySelector(" + JSON.stringify(canvasSelector) + "); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()";
  const box = await page.eval(expression);
  await page.mouse("mouseMoved", box.x + box.w * 0.2, box.y + box.h * 0.3);
  await page.mouse("mousePressed", box.x + box.w * 0.2, box.y + box.h * 0.3);
  await page.mouse("mouseMoved", box.x + box.w * 0.45, box.y + box.h * 0.55);
  await page.mouse("mouseMoved", box.x + box.w * 0.7, box.y + box.h * 0.35);
  await page.mouse("mouseReleased", box.x + box.w * 0.7, box.y + box.h * 0.35);
  await sleep(60);
}

async function interactions(page, width, mobile) {
  const press = (selector) => act(page, selector, mobile);
  const actions = () => page.eval("window.dzqTestActions.slice()");
  const reset = () => page.eval("window.dzqTestActions = []");
  const n = (selector) => page.eval(count(selector));
  const text = (selector) => page.eval(textOf(selector));
  const nextSel = "#duanzhangQuyiResult button[data-duanzhang-quyi-explain='next_round']";
  const memoriesInBoard = ".game-panel #duanzhangQuyiMemoriesBtn, .game-panel [data-duanzhang-quyi-explain='memories'], .game-panel .room-memories-btn";
  const confirmSel = "button[data-duanzhang-quyi-explain='confirm_end']";
  const againSel = "button[data-duanzhang-quyi-explain='play_again']";
  const helpDialog = ".obg-help-dialog[data-obg-help-game='duanzhang_quyi']";
  const helpOpen = q(helpDialog) + " && " + q(helpDialog) + ".open";
  const hintOpen = "(document.querySelector('.obg-hint-dialog') || { open: false }).open";
  const explainOpen = "(document.querySelector('.obg-explain-dialog') || { open: false }).open";

  // --- choosing a word ---
  step("select");
  await reset();
  await render(page, "select_drawer");
  assert.equal(await n(".dzq-word"), 36, "36 table words");
  assert.equal(await n(".dzq-word:not(:disabled)"), 36, "a drawer can pick any word");
  assert.equal(await n(".dzq-mask"), 0, "no mask before a word is tapped");
  await check(page, width + "-select", true);
  await press(".dzq-word[data-index='1']");
  assert.equal(await n(".dzq-mask"), 1, "mask opens in place");
  assert.equal(await n(".dzq-mask button"), 2, "choose which character to draw");
  await check(page, width + "-select-mask", true);
  await press(".dzq-mask button[data-char='0']");
  assert.deepEqual(await actions(), [{ type: "propose_word", word: 1, char: 0 }]);
  await reset();
  await render(page, "select_drawer");
  await press(".dzq-word[data-index='2']");
  assert.equal(await n(".dzq-mask"), 1);
  await act(page, "#duanzhangQuyiPhase", mobile);
  assert.equal(await n(".dzq-mask"), 0, "tapping blank space clears the selection");
  await press(".dzq-word[data-index='2']");
  await page.press("Escape");
  await sleep(80);
  assert.equal(await n(".dzq-mask"), 0, "Escape clears the selection");
  assert.deepEqual(await actions(), []);

  await reset();
  await render(page, "select_partner");
  assert.equal(await n(".dzq-mask"), 1, "a partner proposal opens its mask");
  assert.equal((await text(".dzq-banner-text")).includes("you draw"), true, "the split is spelled out");
  await check(page, width + "-select-partner", true);
  await press(".dzq-mask button[data-mask-action='accept']");
  assert.deepEqual(await actions(), [{ type: "accept_word" }]);
  await reset();
  await render(page, "select_partner");
  await press(".dzq-mask button[data-mask-action='dismiss']");
  assert.equal(await n(".dzq-mask"), 0, "Counter hides the proposal mask");
  await press(".dzq-word[data-index='3']");
  assert.equal(await n(".dzq-mask"), 1, "a counter pick opens a fresh mask");
  await page.press("Escape");
  await sleep(60);

  await reset();
  await render(page, "select_own");
  assert.equal(await n(".dzq-mask"), 1, "own proposal shows a Change mask");
  await press(".dzq-mask button[data-mask-action='dismiss']");
  assert.equal(await n(".dzq-mask"), 0);

  await render(page, "select_solo");
  assert.equal(await n(".dzq-word:not(:disabled)"), 36);
  await press(".dzq-word[data-index='6']");
  assert.equal(await n(".dzq-mask button"), 1, "two-player mode picks the word with one button");
  await page.press("Escape");
  await sleep(60);

  await render(page, "select_guesser");
  assert.equal(await n(".dzq-word:not(:disabled)"), 0, "guessers cannot pick during select");
  await check(page, width + "-select-guesser", true);

  // --- drawing ---
  step("draw");
  await reset();
  await render(page, "draw_drawer");
  assert.equal(await page.eval(hidden("duanzhangQuyiStudio")), false, "studio opens for the pending character");
  const slot = views.draw_drawer.target.your_slots[0];
  const canvasSelector = "#duanzhangQuyiCanvas" + slot;
  assert.equal(await page.eval("document.getElementById('duanzhangQuyiPromptChar').textContent"), views.draw_drawer.target.chars[slot]);
  await check(page, width + "-draw", true);
  const swatches = await page.eval("[...document.querySelectorAll('#duanzhangQuyiColors .dzq-color')].map((b) => getComputedStyle(b).backgroundColor)");
  assert.equal(swatches.length, 8, "eight pen colours");
  assert.equal(new Set(swatches).size, 8, "each pen swatch shows its own colour: " + swatches.join(", "));
  await scribble(page, canvasSelector);
  assert.equal(await page.eval(inkedExpression(canvasSelector)), true, "dragging on the canvas leaves ink");
  await press("#duanzhangQuyiClearBtn");
  assert.equal(await page.eval(hidden("duanzhangQuyiClearConfirm")), false, "Clear asks inside the canvas");
  await check(page, width + "-clear-confirm", true);
  await press("#duanzhangQuyiClearCancelBtn");
  assert.equal(await page.eval(hidden("duanzhangQuyiClearConfirm")), true, "Cancel closes the confirmation");
  assert.equal(await page.eval(inkedExpression(canvasSelector)), true, "Cancel keeps the drawing");
  await press("#duanzhangQuyiClearBtn");
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval(hidden("duanzhangQuyiClearConfirm")), true, "Escape closes the confirmation");
  await press("#duanzhangQuyiClearBtn");
  await press("#duanzhangQuyiClearConfirmBtn");
  assert.equal(await page.eval(inkedExpression(canvasSelector)), false, "Clear wipes the canvas");
  await scribble(page, canvasSelector);
  await press("#duanzhangQuyiSubmitDrawBtn");
  const submitted = await actions();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].type, "submit_drawing");
  assert.equal(submitted[0].slot, slot);
  assert.equal(submitted[0].image_data.startsWith("data:image/png;base64,"), true, "drawing is sent as a PNG data URL");
  await reset();
  await render(page, "draw_waiting");
  assert.equal(await page.eval(hidden("duanzhangQuyiStudio")), true, "studio closes after submitting");
  assert.equal(await n(".dzq-board img"), 1, "own submitted drawing stays visible");
  assert.equal(await page.eval("Array.from(document.querySelectorAll('#duanzhangQuyiStudio button')).filter((b) => !b.disabled && b.getClientRects().length > 0).length"),
    0, "no drawing action stays available while waiting");

  await render(page, "draw_solo");
  assert.equal(await n(".dzq-slot-tab"), 2, "two-player mode has a canvas per character");
  await press(".dzq-slot-tab[data-slot='1']");
  assert.equal(await page.eval("document.getElementById('duanzhangQuyiPromptChar').textContent"), views.draw_solo.target.chars[1]);
  assert.equal(await page.eval(hidden("duanzhangQuyiCanvas1")), false);
  await check(page, width + "-draw-solo", true);

  await render(page, "draw_timer");
  assert.equal(await page.eval(hidden("duanzhangQuyiTimerChip")), false, "timer chip shows when the room enables it");
  const timerText = await text("#duanzhangQuyiTimer");
  assert.equal(timerText.endsWith("s") && Number.isInteger(Number.parseInt(timerText, 10)), true, "timer shows whole seconds: " + timerText);
  await check(page, width + "-draw-timer", true);

  // --- guessing ---
  step("guess");
  await reset();
  await render(page, "guess_guesser");
  assert.equal(await n(".dzq-board img"), 2, "both drawings are revealed");
  assert.equal(await n(".dzq-hint"), 2, "both hint chips are listed");
  assert.equal(await n(".dzq-hint.is-open"), 0, "hints start locked");
  await check(page, width + "-guess", true);
  await press(".dzq-word[data-index='4']");
  assert.equal(await n(".dzq-mask"), 1);
  await check(page, width + "-guess-mask", true);
  await press(".dzq-mask button[data-mask-action='guess']");
  assert.deepEqual(await actions(), [{ type: "submit_guess", word: 4 }]);
  await reset();
  await render(page, "guess_guesser");
  await press("#duanzhangQuyiActions button");
  assert.deepEqual(await actions(), [{ type: "pass_guess" }]);

  await reset();
  await render(page, "guess_hints");
  assert.equal(await n(".dzq-hint.is-open"), 2, "both hints open on try 3");
  assert.equal(await n(".dzq-word.is-color-hit"), 9, "only the matching corner colour stays highlighted");
  assert.equal(await n(".dzq-word.is-dimmed"), 27);
  assert.ok(await n(".dzq-word.is-eliminated") >= 2, "wrong words are crossed out");
  await check(page, width + "-guess-hints", true);

  await render(page, "guess_submitted");
  assert.equal(await n(".dzq-word:not(:disabled)"), 0, "words lock after the guess is in");
  assert.equal(await n("#duanzhangQuyiActions button"), 0, "no Pass after submitting");

  await render(page, "guess_drawer");
  assert.equal(await n(".dzq-word:not(:disabled)"), 0, "drawers cannot guess");
  await check(page, width + "-guess-drawer", true);

  await render(page, "spectator");
  assert.equal(await page.eval("[...document.querySelectorAll('#duanzhangQuyiPanel button')].filter((b) => !b.disabled && b.getBoundingClientRect().width > 0).length"), 0,
    "spectators get no enabled controls");
  await check(page, width + "-spectator", true);

  await render(page, "crowded");
  await check(page, width + "-crowded", true);

  // --- round end ---
  step("round-over");
  await reset();
  await render(page, "round_over");
  assert.equal(await n(".dzq-word.is-target"), 1, "the answer is highlighted on the table");
  assert.equal(await page.eval(hidden("duanzhangQuyiResult")), false, "round summary is shown");
  await check(page, width + "-round-over", true);
  await press(nextSel);
  assert.deepEqual(await actions(), [{ type: "next_round" }]);
  await render(page, "round_over_ready");
  assert.equal(await page.eval(q(nextSel) + ".disabled"), true, "Next Round locks once you are ready");
  await reset();
  await render(page, "round_over");
  assert.equal(await n(memoriesInBoard), 0, "the game panel has no Download Memories control");

  // --- final panel ---
  step("final");
  await reset();
  await render(page, "final");
  assert.equal(await page.eval(hidden("duanzhangQuyiMain")), true, "table closes for the final panel");
  assert.equal(await n(".dzq-score-card"), views.final.players.length);
  assert.equal(await n(".dzq-history-row"), views.final.history.length);
  assert.equal(await n(againSel), 0, "Play Again waits for every confirmation");
  assert.equal(await n(memoriesInBoard), 0, "final panel has no Download Memories button");
  await check(page, width + "-final", true);
  await press(confirmSel);
  assert.deepEqual(await actions(), [{ type: "confirm_end" }]);
  await render(page, "final_ready");
  assert.equal(await page.eval(q(confirmSel) + ".disabled"), true, "Finish Review locks once you are ready");
  await render(page, "game_over");
  assert.equal(await n(againSel), 1, "Play Again appears after everyone confirms");
  assert.equal(await n(confirmSel), 0);
  await check(page, width + "-game-over", true);

  // --- Hint ---
  step("hint");
  await render(page, "guess_guesser");
  await act(page, "#duanzhangQuyiHintBtn", false);
  await page.waitFor(hintOpen);
  const firstHint = await text(".obg-hint-dialog .obg-help-body");
  assert.ok(firstHint.length > 40, "hint has advice");
  assert.equal(await n(".obg-hint-dialog .dzq-hint-list li") >= 3, true, "hint is ranked");
  const currentLang = await page.eval("window.obgHelpLang()");
  const otherLang = currentLang === "en" ? "zh" : "en";
  await act(page, ".obg-hint-dialog [data-obg-help-lang='" + otherLang + "']", false);
  const secondHint = await text(".obg-hint-dialog .obg-help-body");
  assert.notEqual(secondHint, firstHint, "hint is bilingual");
  if (width === 390) await page.screenshot(path.join(output, width + "-hint.png"));
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval(hintOpen), false, "Escape closes the hint");

  // --- Help ---
  step("help");
  await act(page, "#duanzhangQuyiHelpBtn", false);
  await page.waitFor(helpOpen);
  assert.ok(await n(helpDialog + " .obg-help-tab") >= 5, "help has tabs");
  await act(page, helpDialog + " [data-obg-help-lang='en']", false);
  await sleep(150);
  const helpEn = await text(helpDialog + " .obg-help-body");
  await act(page, helpDialog + " [data-obg-help-lang='zh']", false);
  await sleep(150);
  const helpZh = await text(helpDialog + " .obg-help-body");
  assert.notEqual(helpEn, helpZh, "help is bilingual");
  if (width === 390 || width === 1440) await page.screenshot(path.join(output, width + "-help.png"));
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval(helpOpen), false, "Escape closes Help");

  // --- Explain ---
  step("explain");
  await reset();
  await render(page, "guess_guesser");
  await act(page, "#duanzhangQuyiExplainBtn", false);
  assert.equal(await page.eval("document.body.classList.contains('obg-explaining')"), true);
  const wordPoint = await pointOf(page, ".dzq-word[data-index='0']");
  await page.click(wordPoint.x, wordPoint.y);
  await sleep(120);
  assert.equal(await page.eval(explainOpen), true, "explain opens on a word");
  assert.ok((await text(".obg-explain-text")).length > 10);
  assert.deepEqual(await actions(), [], "explain never fires a real action");
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval("document.body.classList.contains('obg-explaining')"), false);
  // Disabled controls stay explainable.
  await render(page, "round_over");
  await act(page, "#duanzhangQuyiExplainBtn", false);
  const targetPoint = await pointOf(page, ".dzq-word.is-target");
  await page.click(targetPoint.x, targetPoint.y);
  await sleep(120);
  assert.equal(await page.eval(explainOpen), true, "explain opens on a disabled word");
  assert.deepEqual(await actions(), []);
  await page.press("Escape");
  await sleep(80);
  assert.equal(await page.eval(explainOpen), false);
  // --- tooltips ---
  step("tooltip");
  await render(page, "guess_guesser");
  const chip = await pointOf(page, ".dzq-player");
  if (mobile) {
    await page.tap(chip.x, chip.y);
    await sleep(80);
    assert.equal(await page.eval(hidden("duanzhangQuyiTooltip")), false, "tap shows a tip");
    await sleep(3300);
    assert.equal(await page.eval(hidden("duanzhangQuyiTooltip")), true, "tip disappears after 3 seconds");
  } else {
    await page.mouse("mouseMoved", chip.x, chip.y);
    await sleep(80);
    assert.equal(await page.eval(hidden("duanzhangQuyiTooltip")), false, "hover shows a tip");
    await page.mouse("mouseMoved", 2, 2);
    await sleep(80);
    assert.equal(await page.eval(hidden("duanzhangQuyiTooltip")), true, "tip hides on mouse out");
  }
  await press(".dzq-word[data-index='0']");
  assert.equal(await page.eval(hidden("duanzhangQuyiTooltip")), true, "buttons do not show tips");
}

async function liveGame(page) {
  step("live");
  await page.goto(base);
  await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList", 20000);
  await page.eval("void socket.emit('room:create', { name: 'Duanzhang Live', game_type: 'duanzhang_quyi' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && isGameAssetsLoaded('duanzhang_quyi')", 20000);
  await page.eval("void socket.emit('room:add_bot', {})");
  await page.eval("void socket.emit('room:add_bot', {})");
  await page.waitFor("currentRoomState.players.length === 3 && !document.getElementById('startBtn').disabled", 15000);
  await page.eval("document.getElementById('startBtn').click()");
  await page.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'select'", 40000);
  assert.equal(await page.eval(count(".dzq-word")), 36, "live game deals 36 words");
  // Download Memories lives in Room Control's room list, never in the game panel.
  await page.waitFor("!!Array.from(document.querySelectorAll('.room-memories-btn')).find((n) => n.closest('.room-item') && n.closest('.room-item').dataset.roomId === roomId)", 15000);
  assert.deepEqual(await page.eval("(() => { const b = Array.from(document.querySelectorAll('.room-memories-btn')).find((n) => n.closest('.room-item') && n.closest('.room-item').dataset.roomId === roomId); return b ? [b.disabled, b.title] : null; })()"),
    [false, "Download Memories"], "Room Control room list offers Download Memories while the game runs");
  assert.equal(await page.eval(count(".game-panel #duanzhangQuyiMemoriesBtn, .game-panel [data-duanzhang-quyi-explain='memories'], .game-panel .room-memories-btn")), 0,
    "the live game panel has no Download Memories control");
  assert.deepEqual(await page.eval("fetch('/api/room/memories?room_id=' + encodeURIComponent(roomId)).then(async (r) => [r.status, (r.headers.get('content-type') || '').indexOf('text/html') >= 0, (await r.text()).length > 200])"),
    [200, true, true], "the memories endpoint still builds the offline file");
  const role = await page.eval("lastGameStatePayload.view.your_role");
  if (role === "drawer") {
    const before = await page.eval("lastGameStatePayload.state_version");
    // A bot partner may already have proposed a word; its mask covers that card,
    // so tap a word on a different card.
    const pick = await page.eval("(() => { const v = lastGameStatePayload.view; const cards = v.cards || []; const proposed = v.proposal ? v.proposal.word : -1; const propCard = cards.filter((c) => c.index === proposed)[0]; const other = cards.filter((c) => !propCard || c.card !== propCard.card)[0]; return other ? other.index : 0; })()");
    await act(page, ".dzq-word[data-index='" + pick + "']", true);
    assert.equal(await page.eval(count(".dzq-mask.is-selection")), 1, "live game shows the confirm mask on the tapped card");
    await act(page, ".dzq-mask.is-selection button[data-char='0']", true);
    await page.waitFor("lastGameStatePayload.state_version !== " + before, 20000);
    await page.waitFor("lastGameStatePayload.view.phase === 'draw' || lastGameStatePayload.view.proposal", 20000);
    if (await page.eval("lastGameStatePayload.view.phase === 'draw' && lastGameStatePayload.view.legal_actions.includes('submit_drawing')")) {
      const slot = await page.eval("lastGameStatePayload.view.target.your_slots[0]");
      await scribble(page, "#duanzhangQuyiCanvas" + slot);
      const versionBefore = await page.eval("lastGameStatePayload.state_version");
      await act(page, "#duanzhangQuyiSubmitDrawBtn", true);
      await page.waitFor("lastGameStatePayload.state_version !== " + versionBefore, 20000);
      await page.waitFor("lastGameStatePayload.view.phase === 'guess'", 30000);
      assert.equal(await page.eval(count(".dzq-board img")), 2, "both drawings appear on the table once guessing starts");
    }
  }
  await page.waitFor("lastGameStatePayload.view.phase !== 'select'", 40000);
  await check(page, "390-live", true);
  // Reconnecting keeps the seat and the table.
  const identity = await page.eval("[roomId, playerId]");
  await page.send("Page.reload");
  await page.waitFor("document.readyState === 'complete'", 15000);
  await page.waitFor("typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('duanzhang_quyi') && lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.you === playerId", 30000);
  assert.deepEqual(await page.eval("[roomId, playerId]"), identity);
  assert.equal(await page.eval(count(".dzq-word")), 36, "table is restored after a reload");
}

(async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "duanzhang-quyi-chrome-"));
  const chrome = spawn(chromePath, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--remote-debugging-port=" + debugPort, "--user-data-dir=" + userDataDir, "about:blank",
  ], { stdio: "ignore" });
  let browser = null;
  const failures = [];
  const renderedViews = ["select_drawer", "select_partner", "select_own", "select_solo", "select_guesser",
    "draw_drawer", "draw_waiting", "draw_solo", "draw_timer",
    "guess_guesser", "guess_hints", "guess_submitted", "guess_drawer", "spectator", "crowded",
    "round_over", "round_over_ready", "final", "final_ready", "game_over"];
  const noShot = new Set(["spectator", "round_over_ready", "final_ready", "guess_submitted"]);
  try {
    browser = await connect(debugPort);
    for (const mobile of [true, false]) {
      const page = await openPage(browser, { width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile });
      try {
        const firstWidth = mobile ? 390 : 1440;
        await setupRoom(page, firstWidth);
        for (const width of mobile ? [320, 390] : [1024, 1440]) {
          currentWidth = width;
          await page.setViewport(width, width === 320 ? 640 : 860);
          for (const key of renderedViews) {
            step("render-" + key);
            await render(page, key);
            await check(page, width + "-" + key, !noShot.has(key));
          }
          await interactions(page, width, mobile);
        }
        await page.eval("void socket.emit('room:leave', {})");
      } catch (error) {
        failures.push((mobile ? "mobile" : "desktop") + " " + currentWidth + "px [" + currentStep + "]: " + error.message);
      }
      failures.push(...page.errors.map((message) => (mobile ? "mobile" : "desktop") + " console: " + message));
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
    console.error("Duanzhang Quyi browser checks FAILED:\n" + failures.join("\n"));
    process.exit(1);
  }
  console.log("Duanzhang Quyi browser checks passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
