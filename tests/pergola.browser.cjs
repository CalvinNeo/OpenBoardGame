// Browser acceptance for Pergola (闲庭花语).
// Needs Node.js, Playwright (PLAYWRIGHT_MODULE or a local install), Chrome and a
// running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/pergola.browser.cjs
//
// Covers lazy loading, the solo-challenge config box, a real two-player round
// through the UI, the round-review pause, reconnect, fixture layouts at
// 320/390/1024/1440, and the Help / Hint / Explain dialogs.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8791';
const output = process.env.PERGOLA_UI_OUTPUT || 'tmp/pergola-ui';

const PYTHON_FIXTURES = `import copy
import json
import os
import sys

sys.path.insert(0, os.getcwd())
from game.pergola import PergolaGame as Game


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
                raise RuntimeError(f"no bot move at {stage} step {state['step']} for {pid}")
            act(state, pid, action)
    raise RuntimeError("simulation limit reached")


def alice_choose(state):
    return (state["stage"] == "playing" and state["current_turn"] == "alice"
            and state["turn"]["phase"] == "choose_tool")


def capture_steps(base):
    found = {}
    for slot in range(4):
        state = copy.deepcopy(base)
        if not state["board"]["slots"][slot]:
            continue
        act(state, "alice", {"type": "choose_tool", "slot": slot})
        for _ in range(40):
            if state["stage"] != "playing" or state["current_turn"] != "alice":
                break
            legal = Game.get_legal_actions(state, "alice")
            for key in ("move_drop", "jump_frog", "flutter_move", "take_leaf", "take_insect"):
                if key in legal and key not in found:
                    found[key] = Game.get_public_view(state, "alice")
            action = Game.bot_move(state, "alice")
            if not action:
                break
            act(state, "alice", action)
    return found


members = [
    {"player_id": "alice", "name": "Alice 园丁", "seat": 0},
    {"player_id": "bob", "name": "Bob A very long gardener name", "seat": 1},
    {"player_id": "carol", "name": "Carol", "seat": 2},
    {"player_id": "daria", "name": "Daria", "seat": 3},
]

out = {}
state = Game.init_game({"seed": 11}, members)
out["start"] = Game.get_public_view(state, "alice")
run_until(state, lambda item: item["round"] >= 9 and alice_choose(item))
base = copy.deepcopy(state)
out["mid"] = Game.get_public_view(state, "alice")
out.update(capture_steps(base))

act(state, "alice", Game.bot_move(state, "alice"))
out["place"] = Game.get_public_view(state, "alice")
run_until(state, lambda item: item["stage"] != "playing" or item["current_turn"] == "bob")
out["waiting"] = Game.get_public_view(state, "alice")
run_until(state, lambda item: item["stage"] == "round_review")
out["review"] = Game.get_public_view(state, "alice")
act(state, "bob", {"type": "next_round"})
out["review_wait"] = Game.get_public_view(state, "alice")
run_until(state, lambda item: item["stage"] == "final_review")
out["final"] = Game.get_public_view(state, "alice")
confirm_all(state, "confirm_end")
out["over"] = Game.get_public_view(state, "alice")

two = Game.init_game({"seed": 23}, members[:2])
run_until(two, lambda item: item["round"] >= 10 and alice_choose(item))
out["mid2"] = Game.get_public_view(two, "alice")

solo = Game.init_game({"seed": 5, "challenge": 3}, members[:1])
run_until(solo, lambda item: item["round"] >= 7 and alice_choose(item))
out["solo"] = Game.get_public_view(solo, "alice")

print(json.dumps(out))
`;
const fixtures = JSON.parse(execFileSync('python3', ['-c', PYTHON_FIXTURES], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

const OVERLAP_SELECTORS = [
  '.pergola-topbar', '.pergola-statusbar', '.pergola-tools', '.pergola-zones', '.pergola-widgets',
  '.pergola-columns', '.pergola-piles', '.pergola-player-tabs', '.pergola-review-actions',
  '.pergola-actions', '.pergola-garden', '.pergola-shared', '.pergola-details',
];

async function layout(page, label, screenshot = false) {
  await page.mouse.move(1, 1);
  const issues = await page.evaluate((selectors) => {
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('Page scrolls horizontally');
    for (const node of document.querySelectorAll('#pergolaPanel *, #pergolaConfigBox *, dialog[open] *')) {
      if (node.namespaceURI === 'http://www.w3.org/2000/svg' || node.closest('svg')) continue;
      if (!node.checkVisibility({ checkVisibilityCSS: true }) || node.closest('.hidden')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const name = node.className && typeof node.className === 'string' ? node.className : node.tagName;
      if (box.left < -1 || box.right > innerWidth + 1) problems.push('Viewport: ' + name);
      const style = getComputedStyle(node);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) {
        problems.push('Content overflow: ' + name);
      }
    }
    for (const selector of selectors) {
      for (const container of document.querySelectorAll(selector)) {
        if (!container.checkVisibility() || container.closest('.hidden')) continue;
        const boxes = [...container.children].map((node) => node.getBoundingClientRect()).filter((box) => box.width && box.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            const horizontal = Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left);
            const vertical = Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top);
            if (horizontal > 2 && vertical > 2) problems.push('Overlap: ' + selector);
          }
        }
      }
    }
    const title = document.querySelector('.game-panel-title').getBoundingClientRect();
    const reconnect = document.querySelector('#gameReconnectBtn').getBoundingClientRect();
    const help = document.querySelector('#pergolaHelpBtn');
    const hint = document.querySelector('#pergolaHintBtn');
    if (help.checkVisibility() && Math.abs(help.getBoundingClientRect().top - reconnect.top) > 10) problems.push('Help and Reconnect wrap');
    if (hint.checkVisibility() && (hint.getBoundingClientRect().right > help.getBoundingClientRect().left + 1
      || Math.abs(hint.getBoundingClientRect().top - help.getBoundingClientRect().top) > 10)) problems.push('Hint is not immediately left of Help');
    if (reconnect.bottom > title.bottom + 2) problems.push('Reconnect outside title');
    return [...new Set(problems)];
  }, OVERLAP_SELECTORS);
  assert.deepEqual(issues, [], label);
  if (screenshot) await page.screenshot({ path: output + '/' + label + '.png', fullPage: true });
}

async function viewInfo(page) {
  return page.evaluate(() => {
    const v = lastGameStatePayload && lastGameStatePayload.view;
    return v ? { stage: v.stage, me: v.you, cur: v.current_turn, legal: v.legal_actions, step: v.step } : null;
  });
}

async function waitStep(page, previous, label) {
  try {
    await page.waitForFunction((p) => ((lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.step) ?? -1) > p, previous, { timeout: 8000 });
  } catch (error) {
    const info = await page.evaluate(() => ({
      feedback: document.querySelector('#roomFeedback') && document.querySelector('#roomFeedback').textContent,
      view: lastGameStatePayload && lastGameStatePayload.view ? { step: lastGameStatePayload.view.step, stage: lastGameStatePayload.view.stage, legal: lastGameStatePayload.view.legal_actions } : null,
    }));
    throw new Error(label + ' did not advance: ' + JSON.stringify(info));
  }
}

async function clickFirst(page, selector) {
  const locator = page.locator(selector).first();
  if (!(await locator.count())) return false;
  await locator.click({ timeout: 5000 });
  return true;
}

async function playTurn(page, label) {
  for (let guard = 0; guard < 80; guard += 1) {
    const info = await viewInfo(page);
    if (!info || info.stage !== 'playing' || info.cur !== info.me) return;
    const legal = info.legal;
    const before = info.step;
    let acted = false;
    if (legal.includes('fill_pot')) acted = await clickFirst(page, "#pergolaActions button[data-pergola-act='pot']");
    if (!acted && legal.includes('place')) {
      const chip = page.locator("#pergolaActions button.pergola-comp:not([disabled])").first();
      if (await chip.count()) {
        await chip.click({ timeout: 5000 });
        await page.waitForTimeout(80);
        if ((await viewInfo(page)).step === before) {
          const option = "#pergolaActions .pergola-options button[data-pergola-act='place_choice'], #pergolaActions .pergola-options button[data-pergola-act='place_spot'], #pergolaGarden button[data-pergola-act='place_spot']";
          if (await clickFirst(page, option)) acted = true;
        } else acted = true;
      }
    }
    if (!acted && legal.includes('use_lantern')) acted = await clickFirst(page, "#pergolaActions button[data-pergola-act='lantern']");
    if (!acted && legal.includes('choose_tool')) acted = await clickFirst(page, "#pergolaActions button[data-pergola-act='tool']");
    if (!acted && legal.includes('take_leaf')) {
      acted = await clickFirst(page, "#pergolaActions button[data-pergola-act='leaf']:not([disabled])")
        || await clickFirst(page, "#pergolaShared button[data-pergola-act='leaf']:not([disabled])");
    }
    if (!acted && legal.includes('take_insect')) acted = await clickFirst(page, "#pergolaActions button[data-pergola-act='free_insect']:not([disabled])");
    if (!acted && legal.includes('move_drop')) {
      if (await clickFirst(page, "#pergolaActions button[data-pergola-act='pick_drop']")) {
        await page.waitForTimeout(80);
        if (await clickFirst(page, "#pergolaActions button[data-pergola-act='drop_move']")) acted = true;
        else {
          const insect = await clickFirst(page, "#pergolaActions button[data-pergola-act='water_insect']:not([disabled])");
          const bonus = await clickFirst(page, "#pergolaActions button[data-pergola-act='water_bonus']");
          if (insect && bonus && await clickFirst(page, "#pergolaActions button[data-pergola-act='drop_bottom']")) acted = true;
        }
      }
    }
    if (!acted && legal.includes('jump_frog')) acted = await clickFirst(page, "#pergolaActions button[data-pergola-act='jump']");
    if (!acted && legal.includes('flutter_move')) {
      if (await clickFirst(page, "#pergolaPanel button[data-pergola-act='flutter_source']")) {
        await page.waitForTimeout(80);
        if (await clickFirst(page, "#pergolaPanel button[data-pergola-act='flutter_target']")) acted = true;
      }
    }
    if (!acted && legal.includes('end_action')) acted = await clickFirst(page, "#pergolaPrimary button[data-pergola-act='end_action']");
    if (!acted && legal.includes('end_turn')) {
      await clickFirst(page, "#pergolaPrimary button[data-pergola-act='end_turn']");
      await page.waitForTimeout(200);
      return;
    }
    if (!acted) throw new Error(label + ' could not act with legal=' + JSON.stringify(legal));
    await waitStep(page, before, label + ' ' + JSON.stringify(legal));
    await page.waitForTimeout(60);
  }
  throw new Error(label + ' exceeded turn guard');
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 920 }, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push('host: ' + error.message));
    await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);

    assert.equal(await page.locator('#pergolaPanel').evaluate((node) => node.children.length), 0, 'Lazy panel starts empty');
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some((entry) => /\/games\/pergola\./.test(entry.name))), false, 'Pergola assets are not eager');

    await page.evaluate(() => socket.emit('room:create', { name: 'Alice', game_type: 'pergola' }));
    await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('pergola'));
    assert.equal(await page.locator('#pergolaConfigBox').isVisible(), true, 'Solo challenge config is visible in the lobby');
    assert.match(await page.locator('#pergolaHintBtn').innerText(), /💡/);
    assert.equal(await page.locator('#pergolaHintBtn').getAttribute('aria-label'), 'Hint');
    assert.deepEqual(await page.evaluate(() => getPergolaConfig()), { challenge: 10 });
    await page.locator('#pergolaChallenge').selectOption('3');
    assert.deepEqual(await page.evaluate(() => getPergolaConfig()), { challenge: 3 });
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      await layout(page, 'lobby-' + width, true);
    }
    console.log('Lazy load, lobby config and lobby layout passed');

    const guestContext = await browser.newContext({ viewport: { width: 1024, height: 920 } });
    const guest = await guestContext.newPage();
    guest.on('pageerror', (error) => errors.push('guest: ' + error.message));
    await guest.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await guest.goto(base, { waitUntil: 'domcontentloaded' });
    await guest.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    const room = await page.evaluate(() => roomId);
    await guest.evaluate((id) => socket.emit('room:join', { room_id: id, name: 'Bob' }), room);
    await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('pergola'));
    for (const client of [page, guest]) await client.evaluate(() => socket.emit('room:ready', { ready: true }));
    await page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every((player) => player.ready));
    await page.setViewportSize({ width: 390, height: 920 });
    await page.locator('#startBtn').click();
    for (const client of [page, guest]) {
      await client.waitForFunction(() => lastGameStatePayload && lastGameStatePayload.game_type === 'pergola' && !document.querySelector('#pergolaTable').classList.contains('hidden'));
    }
    assert.equal(await page.locator('#pergolaConfigBox').isVisible(), false, 'Config box hides once the game starts');
    assert.equal(await page.locator('#reopenBtn').isVisible(), false, 'Reopen is hidden during play');
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.solo), false);
    assert.deepEqual(await page.evaluate(() => lastGameStatePayload.view.config), {});

    const pages = new Map();
    pages.set(await page.evaluate(() => playerId), page);
    pages.set(await guest.evaluate(() => playerId), guest);
    const order = await page.evaluate(() => lastGameStatePayload.view.turn_order);
    for (const pid of order) {
      const client = pages.get(pid);
      assert.ok(client, 'page for ' + pid);
      await playTurn(client, pid);
      await page.waitForTimeout(150);
    }
    for (const client of [page, guest]) await client.waitForFunction(() => lastGameStatePayload.view.stage === 'round_review');
    assert.equal(await page.locator('#pergolaReview').isVisible(), true);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#pergolaTable .pergola-layout')).display), 'none');
    await layout(page, 'round-review-real-390', true);

    const hostId = await page.evaluate(() => playerId);
    const guestId = await guest.evaluate(() => playerId);
    await page.locator('#pergolaReview').getByRole('button', { name: 'Next Round', exact: true }).click();
    await page.waitForFunction((id) => lastGameStatePayload.view.review_ready.includes(id), hostId);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), 'round_review', 'Round stays paused until everyone confirms');
    assert.equal(await page.locator('#pergolaReview button[data-pergola-act="next_round"]').isDisabled(), true);
    await guest.locator('#pergolaReview').getByRole('button', { name: 'Next Round', exact: true }).click();
    for (const client of [page, guest]) await client.waitForFunction(() => lastGameStatePayload.view.round === 2 && lastGameStatePayload.view.stage === 'playing');
    assert.equal(await page.locator('#pergolaReview').isVisible(), false);
    console.log('Real 2-player round, UI actions, round barrier passed');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('pergola') && lastGameStatePayload && lastGameStatePayload.game_type === 'pergola' && lastGameStatePayload.view.round === 2);
    assert.equal(await page.locator('#pergolaTable').isVisible(), true, 'Table restored after reconnect');
    assert.equal(await page.locator('#pergolaConfigBox').isVisible(), false);
    console.log('Reconnect passed');

    await page.evaluate(() => {
      window.pergolaCaptured = [];
      socket.emit = (event, payload) => pergolaCaptured.push({ event, payload });
      setRoomControlsCollapsed(true);
      showPergolaHeaderActions(true);
    });
    const render = async (view, status) => {
      await page.evaluate(({ id, view, status }) => {
        currentRoomState = { ...currentRoomState, room_id: id, game_type: 'pergola', status: status || (view.game_over ? 'game_over' : 'in_game') };
        renderPergolaGameState({ room_id: id, game_type: 'pergola', view });
        updateReopenButton();
      }, { id: room, view, status });
      await page.mouse.move(1, 1);
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(60);
    };

    const shot = new Set(['mid', 'place', 'review', 'final', 'solo', 'mid2', 'move_drop', 'flutter_move']);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      for (const key of ['start', 'mid', 'mid2', 'solo', 'place', 'waiting', 'move_drop', 'flutter_move', 'take_leaf', 'review', 'review_wait', 'final', 'over']) {
        if (!fixtures[key]) continue;
        await render(fixtures[key]);
        await layout(page, key + '-' + width, shot.has(key));
      }
    }
    console.log('Fixture layouts passed at 320/390/1024/1440');

    for (const lang of ['en', 'zh']) {
      await page.evaluate((value) => obgHelpSetLang(value), lang);
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 920 });
        await render(fixtures.mid);
        await layout(page, 'lang-' + lang + '-mid-' + width, false);
        await render(fixtures.final);
        await layout(page, 'lang-' + lang + '-final-' + width, false);
      }
    }

    // Round review pause and Next Round without confirmation dialogs.
    await page.setViewportSize({ width: 390, height: 920 });
    await page.evaluate(() => { pergolaCaptured.length = 0; });
    await render(fixtures.review);
    assert.equal(await page.locator('#pergolaReview').isVisible(), true);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#pergolaTable .pergola-layout')).display), 'none');
    await page.locator('#pergolaReview button[data-pergola-act="next_round"]').click();
    assert.deepEqual(await page.evaluate(() => pergolaCaptured.filter((entry) => entry.event === 'game:action').map((entry) => entry.payload.action.type)), ['next_round']);
    assert.equal(await page.locator('dialog[open]').count(), 0, 'Next Round does not open a confirmation dialog');

    // Final review: confirm button emits confirm_end and Play Again stays hidden until game_over.
    await page.evaluate(() => { pergolaCaptured.length = 0; });
    await render(fixtures.final);
    assert.equal(await page.locator('#reopenBtn').isVisible(), false, 'Reopen hidden before everyone confirms');
    assert.equal(await page.locator('#pergolaReview button[data-pergola-act="play_again"]').count(), 0, 'Play Again hidden before everyone confirms');
    await page.locator('#pergolaReview button[data-pergola-act="confirm_end"]').click();
    assert.deepEqual(await page.evaluate(() => pergolaCaptured.filter((entry) => entry.event === 'game:action').map((entry) => entry.payload.action.type)), ['confirm_end']);
    await render(fixtures.over);
    assert.equal(await page.locator('#pergolaReview button[data-pergola-act="confirm_end"]').count(), 0);
    assert.equal(await page.locator('#pergolaReview button[data-pergola-act="play_again"]').count(), 1, 'Play Again appears after game_over');
    await page.evaluate(() => { pergolaCaptured.length = 0; });
    await page.locator('#pergolaReview button[data-pergola-act="play_again"]').click();
    assert.deepEqual(await page.evaluate(() => pergolaCaptured.map((entry) => entry.event)), ['room:start']);

    // Help dialog.
    await page.evaluate(() => obgHelpSetLang('zh'));
    await render(fixtures.mid);
    await page.locator('#pergolaHelpBtn').click();
    const helpDialog = page.locator('dialog.obg-help-dialog[data-obg-help-game="pergola"][open]');
    await helpDialog.waitFor({ state: 'visible' });
    assert.ok((await helpDialog.locator('.obg-help-tab').count()) >= 3, 'Help has at least 3 section tabs');
    assert.ok((await helpDialog.locator('.obg-help-body').innerText()).includes('15 轮'));
    await helpDialog.locator('[data-obg-help-tab="turn"]').click();
    await helpDialog.locator('.pergola-help-figure img').first().waitFor({ state: 'visible' });
    await page.waitForFunction(() => [...document.querySelectorAll('dialog[open] .pergola-help-figure img')].every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 10000 });
    assert.equal(await helpDialog.locator('.pergola-help-figure').count(), 2, 'Turn tab embeds 2 numbered figures');
    await layout(page, 'help-turn-zh-390', true);
    await helpDialog.screenshot({ path: output + '/help-turn-zh-390-dialog.png' });
    await helpDialog.locator('[data-obg-help-lang="en"]').click();
    assert.ok((await helpDialog.locator('.obg-help-body').innerText()).includes('15 rounds'));
    await page.keyboard.press('Escape');
    assert.equal(await helpDialog.isVisible(), false, 'Escape closes Help');
    await page.setViewportSize({ width: 1440, height: 920 });
    await page.locator('#pergolaHelpBtn').click();
    await helpDialog.waitFor({ state: 'visible' });
    await helpDialog.locator('[data-obg-help-tab="score"]').click();
    await helpDialog.locator('.pergola-help-figure img').first().waitFor({ state: 'visible' });
    await page.waitForFunction(() => [...document.querySelectorAll('dialog[open] .pergola-help-figure img')].every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 10000 });
    assert.equal(await helpDialog.locator('.pergola-help-figure').count(), 1, 'Scoring tab embeds the final-scoring figure');
    await layout(page, 'help-en-1440', true);
    await page.keyboard.press('Escape');

    // Hint dialog.
    await page.setViewportSize({ width: 390, height: 920 });
    await page.locator('#pergolaHintBtn').click();
    const hintDialog = page.locator('dialog.obg-hint-dialog[open]');
    await hintDialog.waitFor({ state: 'visible' });
    const hintText = await hintDialog.locator('.obg-help-body').innerText();
    assert.ok(hintText.length > 40, 'Hint has content');
    await layout(page, 'hint-en-390', true);
    await hintDialog.locator('[data-obg-help-lang="zh"]').click();
    assert.ok((await hintDialog.locator('.obg-help-body').innerText()).length > 20);
    await page.keyboard.press('Escape');
    assert.equal(await hintDialog.isVisible(), false, 'Escape closes Hint');

    // Explain mode explains concrete elements and blocks game actions.
    await page.evaluate(() => { pergolaCaptured.length = 0; });
    await page.locator('#pergolaExplainBtn').click();
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), true);
    await page.locator('#pergolaGarden [data-pergola-explain="hollyhock"]').first().click();
    const explainDialog = page.locator('dialog.obg-explain-dialog[open]');
    await explainDialog.waitFor({ state: 'visible' });
    assert.ok((await explainDialog.locator('.obg-explain-text').innerText()).length > 10);
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), false, 'Explain mode exits after one explanation');
    await layout(page, 'explain-390', true);
    await page.keyboard.press('Escape');
    assert.equal(await explainDialog.isVisible(), false, 'Escape closes the explanation');
    await page.locator('#pergolaExplainBtn').click();
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), true);
    await page.locator("#pergolaActions button[data-pergola-act='tool']").first().click({ force: true });
    assert.equal(await page.evaluate(() => pergolaCaptured.filter((entry) => entry.event === 'game:action').length), 0, 'Explain mode blocks game actions');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), false, 'Escape exits explain mode');

    // Floating descriptions: tapping a non-interactive icon shows its text for 3 seconds.
    await page.setViewportSize({ width: 390, height: 920 });
    await render(fixtures.mid);
    const tip = page.locator('#pergolaTip');
    const plainTokens = page.locator('#pergolaGarden div.pergola-token[title]');
    assert.ok((await plainTokens.count()) >= 2, 'Mid-game garden has non-interactive tokens');
    await plainTokens.nth(0).click();
    assert.equal(await tip.isVisible(), true, 'Tapping a non-interactive token shows a floating description');
    const firstTip = await tip.innerText();
    assert.ok(firstTip.length > 0);
    const tipBox = await tip.boundingBox();
    assert.ok(tipBox && tipBox.x >= 0 && tipBox.x + tipBox.width <= 391, 'Floating description stays inside the viewport');
    await plainTokens.nth(1).click();
    assert.equal(await tip.isVisible(), true, 'A newer tap keeps the floating description visible');
    assert.notEqual(await tip.innerText(), firstTip, 'Floating description shows the newest element');
    await page.waitForTimeout(3400);
    assert.equal(await tip.isVisible(), false, 'Floating description disappears after 3 seconds');
    await page.locator("#pergolaActions button[data-pergola-act='tool']").first().click();
    assert.equal(await tip.isVisible(), false, 'Interactive buttons never show a floating description');

    // Selection cancel: a blank click clears a selected flutter source, and there is no Clear Selection button.
    await render(fixtures.flutter_move);
    const source = page.locator("#pergolaActions [data-pergola-act='flutter_source']").first();
    if (await source.count()) {
      await source.click();
      assert.ok((await page.locator('#pergolaActions .is-selected').count()) > 0, 'Flutter source becomes selected');
      await page.locator('#pergolaTopbar .pergola-round').click();
      assert.equal(await page.locator('#pergolaActions .is-selected').count(), 0, 'Blank click clears the selection');
      assert.equal(await page.locator('#pergolaClearSelection').count(), 0, 'No Clear Selection button exists');
    }
    console.log('Help, Hint, Explain, floating tips and review gating passed');

    assert.deepEqual(errors, [], 'No page errors');
    console.log('PERGOLA_QA_OK');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error('PERGOLA_QA_FAIL', error && error.stack ? error.stack : error);
  process.exit(1);
});
