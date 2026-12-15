const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8792';
const output = process.env.FLOWER_FIELDS_OUTPUT || 'tmp/flower-fields/help-hint-20261215';
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json
from unittest.mock import patch
from game.flower_fields import FlowerFieldsGame as Game, SIZE, _finish_season

members = [{"player_id": name.lower(), "name": name, "seat": index} for index, name in enumerate([
    "Alexandria 花园的主人", "Benedict of the Green Valley", "Celia", "Daria"]) ]
with patch("game.flower_fields.random.getrandbits", return_value=23):
    state = Game.init_game({}, members)
state["turn"] = 0
actor = members[0]["player_id"]
result = {"turn": Game.get_public_view(state, actor)}
state["turn"] = 1
result["waiting"] = Game.get_public_view(state, actor)
state["turn"] = 0
def act(kind, **fields):
    error = Game.apply_action(state, actor, {"type": kind, "revision": state["revision"], **fields})[1]
    assert not error, error
state["ring"][0]["tile"] = "f02"
act("take_tile", tile="f02")
result["place"] = Game.get_public_view(state, actor)
act("place", x=3, y=7, rotation=1)
result["bonus"] = Game.get_public_view(state, actor)
act("skip")
for decision in range(45):
    active = Game.active_player(state)
    if not active:
        break
    error = Game.apply_action(state, active, Game.bot_move(state, active))[1]
    assert not error, error
state.update(stage="turn", turn=0, pending=None, bonus_tile=None)
state["center"] = 1
state["small"][0] = {"tile": None, "bees": 1}
result["planted"] = Game.get_public_view(state, actor)
state["players"][actor]["reserve"] = 0
result["poor"] = Game.get_public_view(state, actor)
state["players"][actor]["reserve"] = 8
_finish_season(state)
result["season_review"] = Game.get_public_view(state, actor)
state["ready"] = [actor]
result["confirmed"] = Game.get_public_view(state, actor)
state["ready"] = []
result["spectator"] = Game.get_public_view(state, "watcher")
state["season"] = 3
_finish_season(state)
result["final_review"] = Game.get_public_view(state, actor)
state.update(stage="game_over", game_over=True, ready=state["order"][:])
result["game_over"] = Game.get_public_view(state, actor)
state.update(stage="place", game_over=False, turn=0, pending="f02", ready=[])
state["players"][actor]["placed"] = [{"tile": "f01", "x": column, "y": row, "rotation": 0}
    for row in range(SIZE) for column in range(0, 8, 2)]
state["players"][actor]["placed"] += [{"tile": "f03", "x": 8, "y": row, "rotation": 1} for row in (0, 3, 6)]
result["discard"] = Game.get_public_view(state, actor)
with patch("game.flower_fields.random.getrandbits", return_value=23):
    solo = Game.init_game({}, members[:1])
result["solo"] = Game.get_public_view(solo, actor)
print(json.dumps(result))
`], { encoding: 'utf8' }));

async function layout(page, label) {
  const issues = await page.evaluate(() => {
    const bad = [];
    for (const node of document.querySelectorAll('#flowerFieldsPanel *, .game-panel[data-game-theme="flower_fields"] > .panel-header *, dialog[open] *')) {
      if (node instanceof SVGElement || node.closest('svg')) continue;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('.hidden, dialog:not([open])')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`viewport: ${node.id || node.className}`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push(`overflow: ${node.id || node.className}`);
    }
    for (const selector of ['.flower-fields-layout', '.flower-fields-player-tabs', '.flower-fields-market', '.flower-fields-small-market', '.flower-fields-tile-top', '.flower-fields-tile-bottom', '.flower-fields-controls', '.flower-fields-inline', '.flower-fields-score-strip', '.flower-fields-review-colors', '.flower-fields-review header', '.flower-fields-review footer', '.obg-hint-dialog .obg-help-head', '#flowerFieldsHeaderActions', '.obg-help-head']) {
      for (const container of document.querySelectorAll(selector)) {
        const boxes = [...container.children].map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            if (Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left) > 2
                && Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top) > 2) bad.push(`overlap: ${selector}`);
          }
        }
      }
    }
    const header = ['gameReconnectBtn', 'flowerFieldsHelpBtn', 'flowerFieldsHintBtn'].map(id => document.getElementById(id).getBoundingClientRect());
    if (header.some(box => Math.abs(header[0].top + header[0].height / 2 - box.top - box.height / 2) > 3)) bad.push('Hint/Help/Reconnect wrapping');
    if (header[2].right > header[1].left) bad.push('Hint must be left of Help');
    return { scroll: document.documentElement.scrollWidth > innerWidth, bad };
  });
  if (issues.scroll || issues.bad.length) await page.screenshot({ path: `${output}/failure-${label}.png`, fullPage: true });
  assert.deepEqual(issues, { scroll: false, bad: [] }, label);
}

async function connect(page) {
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
}

async function place(page, view) {
  const position = view.placements[0];
  await page.locator(`[data-flower-fields-cell="${position.x},${position.y}"]`).click();
  await page.getByRole('button', { name: 'Place', exact: true }).click();
}

// The shared Hint widget resets aria-expanded and returns focus from the
// dialog's close event, which the browser fires as a queued task after the
// dialog has closed. Arm a listener first, then wait for that event before
// reading the button.
async function armHintClosed(page) {
  await page.evaluate(() => {
    window.obgTestHintClosed = new Promise(resolve => {
      const dialog = document.querySelector('dialog.obg-hint-dialog');
      if (!dialog || !dialog.open) { resolve(false); return; }
      dialog.addEventListener('close', () => resolve(true), { once: true });
    });
  });
}
const hintClosed = page => page.evaluate(() => window.obgTestHintClosed);

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await connect(page);
    assert.equal(await page.locator('script[src*="/flower_fields.js"]').count(), 0, 'Game is not eagerly loaded');
    await page.evaluate(() => socket.emit('room:create', { name: 'Garden host', game_type: 'flower_fields' }));
    await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('flower_fields'));
    assert.equal(await page.locator('script[src*="/flower_fields.js"]').count(), 1);
    assert.equal(await page.locator('#flowerFieldsHintBtn').innerText(), '💡');
    assert.equal(await page.locator('#flowerFieldsHintBtn').getAttribute('aria-label'), 'Hint');
    assert.deepEqual(await page.locator('script[src*="/flower_fields"]').evaluateAll(nodes => nodes.map(node => new URL(node.src).pathname)), ['/static/games/flower_fields_hints.js', '/static/games/flower_fields.js'], 'Hint helper loads once, before its caller');
    await page.evaluate(() => setRoomControlsCollapsed(true));
    await page.locator('#flowerFieldsHintBtn').click();
    await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="en"]').click();
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /Ready up in Room Control/);
    await armHintClosed(page);
    await page.keyboard.press('Escape');
    assert.equal(await hintClosed(page), true, 'Escape closes the Hint dialog');
    assert.equal(await page.locator('#flowerFieldsHintBtn').getAttribute('aria-expanded'), 'false');
    await layout(page, 'lobby-390');
    const room = await page.evaluate(() => roomId);
    const guestContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const guest = await guestContext.newPage();
    guest.on('pageerror', error => errors.push(error.message));
    await connect(guest);
    await guest.evaluate(room => socket.emit('room:join', { room_id: room, name: 'Garden guest' }), room);
    await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('flower_fields'));
    for (const client of [page, guest]) await client.evaluate(() => socket.emit('room:ready', { ready: true }));
    await page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await page.evaluate(() => socket.emit('room:start', {}));
    for (const client of [page, guest]) {
      await client.waitForFunction(() => lastGameStatePayload?.game_type === 'flower_fields');
      await client.evaluate(() => setRoomControlsCollapsed(true));
    }
    let refreshed = false;
    let seasons = 0;
    for (let decision = 0; decision < 180; decision += 1) {
      const view = await page.evaluate(() => lastGameStatePayload.view);
      if (view.game_over) break;
      if (view.stage.endsWith('review')) {
        seasons += 1;
        const label = view.season === 3 ? 'Confirm result' : 'Next Round';
        assert.equal(await page.locator('#flowerFieldsReview').isVisible(), true);
        await page.getByRole('button', { name: label, exact: true }).click();
        await page.waitForFunction(() => lastGameStatePayload.view.ready.includes(lastGameStatePayload.view.you));
        assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), view.stage, 'Waits for every player');
        assert.equal(await page.getByRole('button', { name: label, exact: true }).isDisabled(), true);
        if (view.season === 3) {
          assert.equal(await page.locator('#reopenBtn').isVisible(), false, 'Play Again stays hidden until all confirmations');
        }
        await page.getByRole('button', { name: 'View board', exact: true }).click();
        await page.locator('[data-flower-fields-review-open]').click();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#flowerFieldsReview').isVisible(), false);
        await guest.getByRole('button', { name: label, exact: true }).click();
      } else {
        const client = view.active_player === view.you ? page : guest;
        const own = await client.evaluate(() => lastGameStatePayload.view);
        if (view.stage === 'turn') {
          await client.locator('[data-flower-fields-pick]:not(:disabled)').first().click();
          await client.getByRole('button', { name: 'Take', exact: true }).click();
        } else if (view.stage === 'place') {
          if (!refreshed) {
            const pending = own.pending.id;
            await client.reload({ waitUntil: 'domcontentloaded' });
            await client.waitForFunction(() => roomSessionReady && lastGameStatePayload?.view.stage === 'place' && isGameAssetsLoaded('flower_fields'));
            assert.equal(await client.evaluate(() => lastGameStatePayload.view.pending.id), pending, 'Reconnect restores mandatory tile');
            await client.evaluate(() => setRoomControlsCollapsed(true));
            refreshed = true;
          }
          if (own.legal_actions.includes('discard')) await client.getByRole('button', { name: 'Discard', exact: true }).click();
          else await place(client, own);
        } else if (view.stage === 'bonus_bee') {
          await client.getByRole('button', { name: 'Skip', exact: true }).click();
        }
      }
      for (const client of [page, guest]) await client.waitForFunction(revision => lastGameStatePayload.view.revision > revision, view.revision);
    }
    assert.equal(seasons, 3);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.game_over), true);
    await page.waitForFunction(() => !document.getElementById('reopenBtn').disabled && !document.getElementById('reopenBtn').classList.contains('hidden'));
    console.log('PASS real two-player game, reconnect, three all-player reviews, Play Again gate');
    await guestContext.close();

    await page.evaluate(() => {
      window.flowerFieldsTestEmits = [];
      const original = socket.emit.bind(socket);
      socket.emit = (event, ...args) => {
        if (event === 'game:action') { window.flowerFieldsTestEmits.push(args[0].action); return socket; }
        return original(event, ...args);
      };
    });
    let version = await page.evaluate(() => lastGameStatePayload.view.version);
    async function render(key) {
      version += 1;
      await page.evaluate(({ view, version }) => {
        const payload = { room_id: roomId, game_type: 'flower_fields', view: { ...view, version, revision: version } };
        lastGameStatePayload = payload;
        renderFlowerFieldsGameState(payload);
      }, { view: fixtures[key], version });
    }
    const lastAction = () => page.evaluate(() => window.flowerFieldsTestEmits.at(-1));
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 1000 });
      for (const state of ['turn', 'place', 'bonus', 'planted', 'poor', 'season_review', 'final_review', 'game_over', 'spectator', 'discard', 'solo']) {
        await render(state);
        if (state === 'place') {
          await page.locator('[data-flower-fields-cell="0,0"]').click();
          assert.equal(await page.getByRole('button', { name: 'Place', exact: true }).isDisabled(), true);
        }
        if (state === 'bonus') assert.equal(await page.getByRole('button', { name: 'Skip', exact: true }).count(), 1);
        await layout(page, `${state}-${width}`);
        if (['planted', 'place', 'season_review', 'final_review'].includes(state)) {
          await page.locator('#flowerFieldsPanel').screenshot({ path: `${output}/${state}-${width}.png` });
          if (await page.locator('#flowerFieldsReview').isVisible()) await page.locator('#flowerFieldsReview').screenshot({ path: `${output}/${state}-dialog-${width}.png` });
        }
        if (state === 'spectator') assert.equal(await page.getByRole('button', { name: 'Next Round', exact: true }).isDisabled(), true);
        if (state === 'discard') assert.equal(await page.getByRole('button', { name: 'Discard', exact: true }).isEnabled(), true);
        if (await page.locator('#flowerFieldsReview').isVisible()) {
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('#flowerFieldsReview').isVisible(), false);
          await page.evaluate(() => renderFlowerFieldsGameState(lastGameStatePayload));
          assert.equal(await page.locator('#flowerFieldsReview').isVisible(), false, 'State refresh preserves review docking');
        }
      }
      await render('planted');
      await page.evaluate(() => {
        setRoomControlsCollapsed(false);
        syncRoomControlsExplainButton();
        window.scrollTo(0, 0);
      });
      await layout(page, `header-${width}`);
      await page.screenshot({ path: `${output}/header-${width}.png`, fullPage: true });
      await page.evaluate(() => {
        setRoomControlsCollapsed(true);
        syncRoomControlsExplainButton();
      });
      assert.equal(await page.locator('#flowerFieldsExplainBtn').count(), 1);
      assert.equal(await page.locator('#flowerFieldsExplainBtn').isVisible(), true, 'Collapsed Room Control keeps the real Explain button');
      await page.evaluate(() => window.scrollTo(0, 0));
      await layout(page, `hint-header-${width}`);
      await page.screenshot({ path: `${output}/hint-header-${width}.png` });
      const beforeHint = await page.evaluate(() => ({ actions: window.flowerFieldsTestEmits.length, view: JSON.stringify(lastGameStatePayload.view) }));
      await page.locator('#flowerFieldsHintBtn').click();
      assert.equal(await page.locator('#flowerFieldsHintBtn').getAttribute('aria-expanded'), 'true');
      for (const language of ['zh', 'en']) {
        await page.locator(`dialog.obg-hint-dialog [data-obg-help-lang="${language}"]`).click();
        const recommendations = page.locator('[data-flower-fields-hint-kind]');
        assert.ok(await recommendations.count() >= 1 && await recommendations.count() <= 3);
        assert.match(await page.locator('.flower-fields-hint-available').innerText(), language === 'zh' ? /当前可做/ : /Available/);
        assert.equal(await recommendations.first().locator('.flower-fields-hint-rank').innerText(), '1');
        assert.ok((await recommendations.first().locator('p').first().innerText()).length > 5, 'Provides a short reason');
        assert.equal(await recommendations.locator('details:not([open])').count(), await recommendations.count(), 'Detailed steps start collapsed');
        await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(node => { node.scrollTop = 0; });
        await layout(page, `hint-${language}-${width}`);
        await page.locator('dialog.obg-hint-dialog').screenshot({ path: `${output}/hint-${language}-${width}.png` });
        await recommendations.first().locator('summary').click();
        assert.ok(await recommendations.first().locator('details[open] p').isVisible());
        await layout(page, `hint-steps-${language}-${width}`);
        const expandedText = await recommendations.first().locator('details').innerText();
        await page.evaluate(() => renderFlowerFieldsGameState(lastGameStatePayload));
        assert.equal(await recommendations.first().locator('details[open]').count(), 1, 'Live refresh preserves expanded steps');
        assert.equal(await recommendations.first().locator('details').innerText(), expandedText);
        await recommendations.first().locator('summary').click();
      }
      const hintHead = await page.locator('.obg-hint-dialog .obg-help-head').boundingBox();
      await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
      assert.equal((await page.locator('.obg-hint-dialog .obg-help-head').boundingBox()).y, hintHead.y, 'Hint heading stays fixed while scrolling');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false);
      assert.deepEqual(await page.evaluate(() => ({ actions: window.flowerFieldsTestEmits.length, view: JSON.stringify(lastGameStatePayload.view) })), beforeHint, 'Opening, translating and closing Hint is read-only');
      await page.locator('#flowerFieldsHelpBtn').click();
      // The Hint dialog shares the Help chrome classes, so scope to the Help dialog.
      const help = page.locator('[data-obg-help-game="flower_fields"]');
      const helpHead = await help.locator('.obg-help-head').boundingBox();
      const helpTabs = await help.locator('.obg-help-tabs').boundingBox();
      await help.locator('.obg-help-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
      assert.equal((await help.locator('.obg-help-head').boundingBox()).y, helpHead.y, 'Help heading stays fixed');
      assert.equal((await help.locator('.obg-help-tabs').boundingBox()).y, helpTabs.y, 'Help tabs stay fixed');
      for (const lang of ['zh', 'en']) {
        await help.locator(`[data-obg-help-lang="${lang}"]`).click();
        for (const tab of await page.locator('[data-obg-help-game="flower_fields"] [data-obg-help-tab]').all()) {
          await tab.click();
          await layout(page, `help-${lang}-${width}`);
          const section = await tab.getAttribute('data-obg-help-tab');
          const body = help.locator('.obg-help-body');
          if (section === 'actions') {
            await body.locator('.flower-fields-help-visual summary').click();
            const example = body.locator('.flower-fields-help-visual img');
            await example.evaluate(node => node.decode());
            assert.ok(await example.evaluate(node => node.naturalWidth > 0));
            await body.locator('.flower-fields-help-visual').scrollIntoViewIfNeeded();
            await layout(page, `help-collect-${lang}-${width}`);
            await help.screenshot({ path: `${output}/help-collect-${lang}-${width}.png` });
            await body.locator('.flower-fields-help-visual summary').click();
          }
          if (section === 'bees') {
            assert.equal(await body.locator('table tbody tr').count(), 3, 'Bee costs have their own complete section');
            assert.match(await body.innerText(), /Skip/);
            assert.match(await body.innerText(), /Pollinate/);
            assert.match(await body.innerText(), lang === 'zh' ? /季末补蜂/ : /Season income/);
            const fixedHead = await help.locator('.obg-help-head').boundingBox();
            const fixedTabs = await help.locator('.obg-help-tabs').boundingBox();
            await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
            assert.equal((await help.locator('.obg-help-head').boundingBox()).y, fixedHead.y, 'Bee rules scroll below the heading');
            assert.equal((await help.locator('.obg-help-tabs').boundingBox()).y, fixedTabs.y, 'Bee rules scroll below the tabs');
          }
          if (section === 'score') {
            assert.equal(await body.locator('table tbody tr').count(), 3);
            assert.match(await body.innerText(), /5.*1.*5/);
            assert.match(await body.innerText(), lang === 'zh' ? /不是 11/ : /not 11/);
          }
          if (['__basic', 'actions', 'bees', 'score', 'solo'].includes(section)) {
            await body.evaluate(node => { node.scrollTop = 0; });
            await help.screenshot({ path: `${output}/help-${section}-${lang}-${width}.png` });
          }
        }
      }
      await help.locator('[data-obg-help-tab="edition"]').click();
      assert.match(await help.locator('.obg-help-body').innerText(), /original|reconstruct/i);
      await page.locator('[data-obg-help-game="flower_fields"]').screenshot({ path: `${output}/help-${width}.png` });
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('[data-obg-help-game="flower_fields"]').isVisible(), false);
      console.log(`PASS ${width}px layouts, Hint/Help/Reconnect heading, Chinese/English Hint and Help, fixed dialog headings, read-only advice`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const hintActions = await page.evaluate(() => window.flowerFieldsTestEmits.length);
    for (const [state, kind] of [['turn', null], ['poor', null], ['place', 'place'], ['bonus', null], ['waiting', 'waiting'], ['spectator', 'watch'], ['discard', 'discard'], ['season_review', 'review'], ['confirmed', 'review'], ['final_review', 'review'], ['game_over', 'review']]) {
      await render(state);
      if (await page.locator('#flowerFieldsReview').isVisible()) await page.keyboard.press('Escape');
      await page.locator('#flowerFieldsHintBtn').click();
      await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="en"]').click();
      if (kind) assert.equal(await page.locator('[data-flower-fields-hint-kind]').first().getAttribute('data-flower-fields-hint-kind'), kind, state);
      if (state === 'confirmed') assert.equal(await page.locator('[data-flower-fields-hint-kind]').nth(1).getAttribute('data-flower-fields-hint-kind'), 'waiting');
      if (state === 'final_review') assert.equal(await page.locator('[data-flower-fields-hint-kind]').nth(1).getAttribute('data-flower-fields-hint-kind'), 'confirm_end');
      if (state === 'game_over') {
        const playAgain = page.locator('[data-flower-fields-hint-kind="play_again"]');
        await playAgain.locator('summary').click();
        assert.match(await playAgain.locator('details[open]').innerText(), /Play Again/);
      }
      await layout(page, `hint-state-${state}`);
      await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    }
    await render('place');
    const hintPosition = fixtures.place.placements[0];
    await page.locator(`[data-flower-fields-cell="${hintPosition.x},${hintPosition.y}"]`).click();
    const previewBeforeHint = await page.getByRole('button', { name: 'Place', exact: true }).getAttribute('data-flower-fields-action');
    await page.locator('#flowerFieldsHintBtn').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button', { name: 'Place', exact: true }).getAttribute('data-flower-fields-action'), previewBeforeHint, 'Escape closes only Hint and preserves the pending placement');
    await page.locator('#flowerFieldsHintBtn').click();
    await page.mouse.click(2, 2);
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'Backdrop closes Hint');
    assert.equal(await page.getByRole('button', { name: 'Place', exact: true }).getAttribute('data-flower-fields-action'), previewBeforeHint, 'Backdrop preserves placement');
    await page.locator('#flowerFieldsExplainBtn').click();
    await page.locator('#flowerFieldsHintBtn').click();
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), true, 'Hint remains available in Explain mode');
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('obg-explaining')), false, 'Hint exits Explain mode');
    await render('waiting');
    assert.equal(await page.locator('[data-flower-fields-hint-kind="waiting"]').count(), 1, 'Open Hint refreshes when the turn changes');
    await render('season_review');
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'A new round review takes precedence over Hint');
    assert.equal(await page.locator('#flowerFieldsReview').isVisible(), true, 'Hint never bypasses the required round pause');
    await page.keyboard.press('Escape');
    await render('planted');
    await page.locator('[data-flower-fields-player]').nth(1).click();
    await page.locator('#flowerFieldsHintBtn').click();
    assert.match(await page.locator('.flower-fields-hint-context').innerText(), /Alexandria/, 'Advice is for your garden, not the selected opponent');
    await page.evaluate(() => socket.disconnect());
    await page.waitForFunction(() => document.querySelector('[data-flower-fields-hint-kind="reconnect"]'));
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), true, 'Disconnect updates the open advice');
    await page.keyboard.press('Escape');
    await page.evaluate(() => socket.connect());
    await page.waitForFunction(() => socket.connected && roomSessionReady);
    assert.equal(await page.evaluate(() => window.flowerFieldsTestEmits.length), hintActions, 'Hint interactions never send a game action');
    console.log('PASS phase-aware Hint, preview preservation, Escape/Close/backdrop, Explain bypass, live turn/disconnect updates, required reviews and own-garden advice');

    await render('place');
    await page.locator('[data-flower-fields-cell="3,4"]').click();
    const previewAction = async () => JSON.parse(await page.getByRole('button', { name: 'Place', exact: true }).getAttribute('data-flower-fields-action'));
    const before = await previewAction();
    await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
    const after = await previewAction();
    assert.equal(after.rotation, 1);
    assert.ok(after.x !== before.x || after.y !== before.y, 'Rotation compensates anchor for geometric center');
    await page.keyboard.press('ArrowRight');
    assert.equal((await previewAction()).x, after.x + 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button', { name: 'Place', exact: true }).isDisabled(), true);
    assert.match(await page.locator('.flower-fields-pending-caption').innerText(), /F02/, 'Cancel does not return mandatory tile');
    const count = await page.evaluate(() => window.flowerFieldsTestEmits.length);
    await page.locator('#flowerFieldsExplainBtn').click();
    const disabled = await page.getByRole('button', { name: 'Place', exact: true }).boundingBox();
    await page.mouse.click(disabled.x + disabled.width / 2, disabled.y + disabled.height / 2);
    assert.match(await page.locator('.obg-explain-text').innerText(), /server checks/i);
    assert.equal(await page.evaluate(() => window.flowerFieldsTestEmits.length), count, 'Explaining disabled controls never acts');
    await page.keyboard.press('Escape');
    await render('poor');
    await page.locator('#flowerFieldsExplainBtn').click();
    const costly = await page.locator('[data-flower-fields-pick]:disabled').first().boundingBox();
    await page.mouse.click(costly.x + costly.width / 2, costly.y + costly.height / 2);
    assert.match(await page.locator('.obg-explain-text').innerText(), /distinct zones.*bee spaces/i);
    await page.keyboard.press('Escape');

    await render('planted');
    await page.locator('[data-flower-fields-source="0"]').click();
    await page.locator('[data-flower-fields-source="1"]').click();
    await page.getByRole('button', { name: 'Take 2', exact: true }).click();
    assert.deepEqual((await lastAction()).sources, [0, 1]);
    await render('bonus');
    const option = fixtures.bonus.bee_options.find(entry => entry.affordable);
    assert.ok(option);
    await page.locator(`[data-flower-fields-zone="${option.zone}"]`).click();
    await page.getByRole('button', { name: 'Pollinate', exact: true }).click();
    assert.equal((await lastAction()).zone, option.zone);

    await render('planted');
    await page.locator('[data-flower-fields-player]').nth(1).click();
    assert.match(await page.locator('#flowerFieldsGardenTitle').innerText(), /Benedict/);
    assert.equal(await page.locator('[data-flower-fields-zone]').count(), 0, 'Cannot act on another garden');
    await page.locator('[data-flower-fields-player]').first().click();
    const tip = page.locator('.flower-fields-score-item').first();
    await tip.tap();
    assert.equal(await page.locator('#flowerFieldsTooltip').isVisible(), true);
    await page.locator('.flower-fields-score-item').nth(1).tap();
    assert.match(await page.locator('#flowerFieldsTooltip').innerText(), /Yellow/);
    await page.waitForTimeout(3100);
    assert.equal(await page.locator('#flowerFieldsTooltip').isVisible(), false);
    await page.locator('[data-flower-fields-pick]:not(:disabled)').first().click();
    assert.equal(await page.locator('#flowerFieldsTooltip').isVisible(), false, 'Interactive tiles have no click tooltip');
    await page.locator('.flower-fields-sun-caption').click();
    assert.equal(await page.getByRole('button', { name: 'Take', exact: true }).count(), 0, 'Blank area cancels local selection');

    const card = page.locator('[data-flower-fields-pick]:not(:disabled)').first();
    await card.scrollIntoViewIfNeeded();
    const cardBox = await card.boundingBox();
    await card.dispatchEvent('pointerdown', { clientX: cardBox.x + 10, clientY: cardBox.y + 10, pointerType: 'touch', bubbles: true });
    await page.evaluate(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: 30, pointerType: 'touch' }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 300, clientY: 30, pointerType: 'touch' }));
    });
    await card.dispatchEvent('click');
    assert.equal(await page.getByRole('button', { name: 'Take', exact: true }).count(), 0, 'Scrolling cannot select a tile');
    const scroll = await page.evaluate(() => scrollY);
    await card.tap();
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - scroll) <= 2, 'Selection preserves scroll position');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button', { name: 'Take', exact: true }).count(), 0);

    await render('planted');
    await page.evaluate(() => window.scrollTo(0, 0));
    const boardBox = await page.locator('#flowerFieldsBoard').boundingBox();
    const touch = await context.newCDPSession(page);
    const touchX = boardBox.x + boardBox.width / 2;
    const touchY = Math.min(700, boardBox.y + boardBox.height * .8);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchX, y: touchY }] });
    for (let step = 1; step <= 5; step += 1) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchX, y: touchY - step * 28 }] });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    assert.ok(await page.evaluate(() => scrollY) > 20, 'The full-board touch gesture scrolls the page');
    assert.equal(await page.getByRole('button', { name: 'Pollinate', exact: true }).count(), 0, 'Touch scrolling does not pollinate');
    await touch.detach();

    const cssBefore = await page.locator('.flower-fields-player-tab').first().evaluate(node => getComputedStyle(node).backgroundColor);
    const scriptCount = await page.locator('script[src*="/flower_fields.js"]').count();
    await page.locator('#flowerFieldsHintBtn').click();
    await page.evaluate(async () => {
      await ensureGameAssets('factory_funner');
      showFlowerFieldsHeaderActions(false);
    });
    assert.equal(await page.locator('#flowerFieldsExplainBtn').isVisible(), false, 'Leaving hides the game header and docked Explain');
    assert.equal(await page.locator('#flowerFieldsHintBtn').isVisible(), false, 'Leaving hides Hint');
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'Leaving closes Hint');
    await page.evaluate(() => {
      showFlowerFieldsHeaderActions(true);
      syncRoomControlsExplainButton();
    });
    await render('planted');
    assert.equal(await page.locator('.flower-fields-player-tab').first().evaluate(node => getComputedStyle(node).backgroundColor), cssBefore, 'Loading another game cannot override game-scoped styles');
    assert.equal(await page.locator('script[src*="/flower_fields.js"]').count(), scriptCount);
    await page.evaluate(() => ensureGameAssets('flower_fields'));
    assert.equal(await page.locator('script[src*="/flower_fields.js"]').count(), 1, 'Lazy reload never executes the script twice');
    assert.equal(await page.locator('script[src*="/flower_fields_hints.js"]').count(), 1, 'Lazy reload never executes the hint helper twice');
    assert.deepEqual(errors, []);
    console.log('PASS centered placement, disabled/dynamic Explain, split bees, pollination, garden tabs, tooltips, touch-scroll separation, RC docking and cross-game lazy reload');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
