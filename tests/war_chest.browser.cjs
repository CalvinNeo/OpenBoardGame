const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const scenarios = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", `
import json, random
from tests.test_war_chest import WarChestGame, apply, give_coin, place, sandbox, wc

def view():
    return WarChestGame.get_public_view(state, "p0")

random.seed(236)
state = sandbox()
first = place(state, "p0", "footman", "5,3")
second = place(state, "p0", "footman", "5,2")
place(state, "p1", "swordsman", "6,2")
coin = give_coin(state, "p0", "footman")
give_coin(state, "p0", "royal")
cases = {"start": view()}
apply(state, "p0", {"type": "tactic", "coin": coin, "unit": second, "params": {"kind": "mobilize"}})
cases["second"] = view()
apply(state, "p0", {"type": "resolve", "id": state["pending"][0]["id"], "skip": True})
cases["first"] = view()
wc._finish_by_score(state, "round_limit")
cases["tiebreak"] = view()
state = sandbox()
wc._finish_by_score(state, "round_limit")
cases["draw"] = view()
cases["recruits"] = []
types = sorted(wc.UNIT_DATA)
for offset in range(0, len(types), 4):
    state = sandbox()
    state["players"]["p0"]["units"] = types[offset:offset + 4]
    state["players"]["p1"]["units"] = [unit for unit in types if unit not in state["players"]["p0"]["units"]][:4]
    wc._setup_armies(state)
    cases["recruits"].append(view())
print(json.dumps(cases))
`], { encoding: "utf8" }));

async function check(browser, width, height) {
  const mobile = width < 700;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  const click = (selector) => mobile ? page.locator(selector).tap() : page.locator(selector).click();
  const hex = (key) => `[data-wc-hex="${key}"]`;
  const unit = (key) => `${hex(key)} .wc-unit-disc`;
  const intent = (kind) => click(`[data-wc-intent="${kind}"]`);
  async function show(view) {
    await page.evaluate((view) => {
      window.sent = [];
      window.sendAction = (action) => window.sent.push(action);
      window.renderWarChestGameState({ game_type: "war_chest", room_id: roomId, state_version: ++window.version, view });
    }, view);
  }
  async function layout() {
    assert.deepEqual(await page.evaluate(() => {
      const nodes = document.querySelectorAll("#warChestPanel button, .wc-main, .wc-coins, .wc-team, .wc-card, .wc-prompt");
      return [...nodes, document.documentElement].filter((node) => node.scrollWidth > node.clientWidth + 1)
        .map((node) => node.className || node.tagName);
    }), []);
  }
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== "undefined" && socket.connected && cachedGameList);
  await page.evaluate(() => { socket.emit("room:create", { name: "Raven", game_type: "war_chest" }); });
  await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded("war_chest"));
  assert.deepEqual(await page.evaluate(() => currentRoomState.player_counts), [2, 4]);
  await page.evaluate(() => { socket.emit("room:ready", { room_id: roomId, ready: true }); });
  const seats = mobile ? 2 : 4;
  for (let count = 2; count <= seats; count++) {
    await page.evaluate(() => { socket.emit("room:add_bot", { room_id: roomId }); });
    await page.waitForFunction((count) => currentRoomState.players.length === count, count);
    assert.equal(await page.locator("#startBtn").isDisabled(), count === 3);
  }
  await page.evaluate(() => { window.version = 1000; document.getElementById("startBtn").click(); });
  await page.locator("#warChestTable .wc-hex").first().waitFor();
  assert.equal(await page.locator(".wc-hex").count(), seats === 2 ? 37 : 47);
  await layout();
  await click("#warChestCoins button[data-wc-coin]:first-child");
  await intent("recruit");
  assert.equal(await page.locator(".wc-recruit").count(), seats === 2 ? 4 : 3);
  await click(".wc-recruit:first-child .wc-draft-text");
  await page.waitForFunction(() => lastGameStatePayload.view.players.find((player) => player.player_id === playerId).hand_count === 2);
  await page.waitForFunction(() => lastGameStatePayload.view.current_turn === playerId && lastGameStatePayload.view.legal.length);
  assert.equal(await page.evaluate(() => lastGameStatePayload.view.players.find((player) => player.player_id === playerId).discard_up.length), 1);
  const sent = () => page.evaluate(() => window.sent);
  const start = scenarios.start;
  const footman = (key) => start.board.find((cell) => cell.key === key).unit.id;
  for (const kind of ["move", "attack"]) {
    for (const origin of ["5,3", "5,2"]) {
      await show(start);
      await click('[data-wc-explain="coin_footman"]');
      await intent(kind);
      await click(unit(origin === "5,3" ? "5,2" : "5,3"));
      await click(unit(origin));
      assert.deepEqual(await sent(), []);
      assert.equal(await page.locator(`${hex(origin)} .is-match`).count(), 1);
      assert.equal(await page.locator("#warChestTip").isVisible(), false);
      await layout();
      if (process.env.WAR_CHEST_SHOTS && origin === "5,3" && kind === "move") {
        await page.screenshot({ path: `${process.env.WAR_CHEST_SHOTS}/${width}.png`, fullPage: true });
      }
      await click(kind === "move" ? `${hex("4,3")} polygon.wc-hex-shape` : unit("6,2"));
      const expected = start.legal.find((action) => action.type === kind && action.unit === footman(origin)
        && (kind === "attack" ? action.target === footman("6,2") : action.to === "4,3"));
      assert.deepEqual(await sent(), [expected]);
    }
  }
  await show(start);
  await click('[data-wc-explain="coin_footman"]');
  await intent("tactic");
  const options = await page.locator(".wc-option").allTextContents();
  assert.equal(new Set(options).size, 2);
  await click(`[data-wc-focus-unit="${footman("5,2")}"]`);
  assert.deepEqual(await sent(), [start.legal.find((action) => action.type === "tactic" && action.unit === footman("5,2"))]);
  for (const view of [scenarios.second, scenarios.first]) {
    await show(view);
    assert.equal(await page.locator(".wc-unit.is-match").getAttribute("data-wc-unit"), view.pending.unit);
    assert.equal(await page.locator("button[data-wc-coin]").count(), 0);
    await intent("skip");
    assert.deepEqual(await sent(), [{ type: "resolve", id: view.pending.id, skip: true }]);
  }
  await show(scenarios.tiebreak);
  assert.match(await page.locator(".wc-card p").innerText(), /场上硬币更多|more coins on board/);
  await click('[data-wc-action="toggle_results"]');
  await show(start);
  await show(scenarios.draw);
  assert.match(await page.locator(".wc-card p").innerText(), /均相同|Equal markers and coins/);
  assert.equal(await page.locator(".wc-results-table").count(), 1);
  await layout();
  await show(start);
  await click("#warChestHelpBtn");
  await click('[data-obg-help-tab="units"]');
  await page.keyboard.press("Escape");
  await page.locator("dialog.obg-help-dialog[open]").waitFor({ state: "hidden" });
  await click("#warChestExplainBtn");
  await click(unit("5,3"));
  assert.deepEqual(await sent(), []);
  await page.keyboard.press("Escape");
  for (const language of ["zh", "en"]) {
    for (const view of scenarios.recruits) {
      await show(view);
      const player = view.players[0];
      const coin = player.hand[0].id;
      const choices = view.legal.filter((action) => action.type === "recruit" && action.coin === coin);
      await click(`[data-wc-coin="${coin}"]`);
      await intent("recruit");
      if (await page.evaluate(() => window.obgHelpLang()) !== language) {
        await click("#warChestHelpBtn");
        await click(`dialog[open] [data-obg-help-lang="${language}"]`);
        await page.keyboard.press("Escape");
      }
      const cards = page.locator(".wc-recruit");
      assert.equal(await cards.count(), choices.length);
      for (const [index, action] of choices.entries()) {
        const info = view.unit_info[action.recruit];
        const card = cards.nth(index);
        const header = await card.locator(".wc-draft-head").innerText();
        assert(header.includes(info.icon) && header.includes(language === "zh" ? info.name_zh : info.name));
        assert(header.includes(String(player.supply[action.recruit])));
        assert.equal(await card.locator(".wc-draft-text").textContent(), info["text_" + language]);
        assert(await card.evaluate((node) => node.scrollHeight <= node.clientHeight + 1));
      }
      await layout();
      if (player.units.includes("royal_guard")) {
        if (process.env.WAR_CHEST_SHOTS) {
          await page.screenshot({ path: `${process.env.WAR_CHEST_SHOTS}/recruit-${width}-${language}.png`, fullPage: true });
        }
        await click("#warChestExplainBtn");
        await click(".wc-recruit:first-child");
        const text = view.unit_info[choices[0].recruit]["text_" + language];
        assert((await page.locator(".obg-explain-dialog[open]").innerText()).includes(text));
        await page.keyboard.press("Escape");
      }
      assert.deepEqual(await sent(), []);
      await click(".wc-recruit:last-child .wc-draft-text");
      assert.deepEqual(await sent(), [choices.at(-1)]);
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`${width}px: room, board, Footmen, scoring, Help, Explain and all 16 bilingual recruits passed`);
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const [width, height] of [[320, 568], [390, 844], [1024, 768], [1440, 900]]) {
      await check(browser, width, height);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
