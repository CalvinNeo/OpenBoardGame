const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = path.join(root, 'tmp/cv-review/browser');
const widths = [320, 390, 1024, 1440];
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy
import json
from game.cv_life import CvLifeGame, STACKS, _finish_game, _start_turn
from tests.test_cv_life import _act, _new_game, _set_pool

state = _new_game(4)
names = ['Alexandria', 'Benedict', 'Cassandra', 'Demetrius']
for player_id, name in zip(state['turn_order'], names):
    state['player_meta'][player_id]['name'] = name
    state['players'][player_id]['stacks'] = {kind: [] for kind in STACKS}
    state['players'][player_id]['hand'] = []
state['start_player'] = 'p0'
state['players']['p0']['stacks'].update(
    health=[17, 46], knowledge=[19, 53], relationship=[18, 20], work=[28], possession=[12, 52])
state['players']['p0']['hand'] = [5, 6, 11, 29]
state['players']['p1']['stacks']['work'] = [42]
state['players']['p1']['hand'] = [1]
state['track'] = [35, 45, 60, 74, 75]
_start_turn(state, 'p0')
_set_pool(state, ['B', 'B', 'H', 'K', 'R', 'M', 'L'])
state['turn']['throws_left'] = 2
state['phase'] = 'roll'
views = {'roll': CvLifeGame.get_public_view(state, 'p0')}
used = copy.deepcopy(state)
used['turn']['psychotherapy'] = True
used['step'] += 1
views['therapy_used'] = CvLifeGame.get_public_view(used, 'p0')
without = copy.deepcopy(state)
without['players']['p0']['stacks']['knowledge'] = [19]
without['step'] += 2
views['without_therapy'] = CvLifeGame.get_public_view(without, 'p0')

pending = copy.deepcopy(state)
_set_pool(pending, ['K', 'M', 'L', 'L'])
_act(pending, 'p0', {'type': 'play_hand', 'card': 6})
_act(pending, 'p0', {'type': 'buy', 'slot': 0, 'kind': 'knowledge'})
views['pending'] = CvLifeGame.get_public_view(pending, 'p0')
views['opponent'] = CvLifeGame.get_public_view(pending, 'p1')
views['spectator'] = CvLifeGame.get_public_view(pending, 'spectator')

social = copy.deepcopy(state)
social['phase'] = 'social'
social['social'] = {'queue': ['p1']}
social['cleanup'] = {'end_of_round': False}
social['track'] = [57]
views['social'] = CvLifeGame.get_public_view(social, 'p1')

misfortune = copy.deepcopy(state)
_set_pool(misfortune, ['B', 'B', 'B', 'M'])
_act(misfortune, 'p0', {'type': 'end_buy'})
views['misfortune'] = CvLifeGame.get_public_view(misfortune, 'p0')
_act(misfortune, 'p0', {'type': 'discard', 'kind': 'health'})
_start_turn(misfortune, 'p3')
_set_pool(misfortune, ['H'])
_act(misfortune, 'p3', {'type': 'end_buy'})
views['round_end'] = CvLifeGame.get_public_view(misfortune, 'p0')
_act(misfortune, 'p0', {'type': 'next_round'})
views['round_waiting'] = CvLifeGame.get_public_view(misfortune, 'p0')
_finish_game(misfortune)
views['final'] = CvLifeGame.get_public_view(misfortune, 'p0')
_act(misfortune, 'p0', {'type': 'confirm_end'})
views['final_waiting'] = CvLifeGame.get_public_view(misfortune, 'p0')
print(json.dumps(views))
`], { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));

async function open(browser, width, errors) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 1000 }, hasTouch: width < 500 });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  return page;
}

async function show(page, view) {
  await page.evaluate(view => {
    playerId = view.you;
    currentRoomState.players = view.players;
    window.renderCvLifeGameState({ room_id: currentRoomState.room_id, game_type: 'cv_life', view });
  }, view);
}

async function audit(page, label) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const visible = node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible'
      && !node.closest('details:not([open]) > :not(summary)');
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('horizontal page overflow');
    for (const node of document.querySelectorAll('#cvLifePanel *, dialog[open] *')) {
      if (!(node instanceof HTMLElement) || !visible(node)) continue;
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) problems.push('outside viewport: ' + node.className);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && style.textOverflow !== 'ellipsis'
        && !['auto', 'scroll'].includes(style.overflowX)) problems.push('content overflow: ' + node.className);
    }
    for (const selector of ['.cvl-card-head', '.cvl-card-cost', '.cvl-card-effect', '.cvl-actions', '.cvl-box-head', '.cvl-sheet-actions']) {
      for (const node of document.querySelectorAll(selector)) {
        if (!visible(node)) continue;
        const boxes = [...node.children].filter(visible).map(child => child.getBoundingClientRect());
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            if (Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left) > 2
              && Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top) > 2) {
              problems.push('overlapping children: ' + selector);
            }
          }
        }
      }
    }
    const help = document.getElementById('cvLifeHelpBtn').getBoundingClientRect();
    const reconnect = document.getElementById('gameReconnectBtn').getBoundingClientRect();
    if (Math.abs(help.top + help.height / 2 - reconnect.top - reconnect.height / 2) > 3) problems.push('Help / Reconnect alignment');
    return [...new Set(problems)];
  });
  if (issues.length) await page.screenshot({ path: path.join(output, 'failure-' + label + '.png'), fullPage: true });
  assert.deepEqual(issues, [], label);
}

async function changed(page, action) {
  const step = await page.evaluate(() => lastGameStatePayload.view.step);
  await action();
  await page.waitForFunction(step => lastGameStatePayload.view.step > step, step);
}

async function liveGame(browser, errors) {
  const host = await open(browser, 390, errors);
  const guest = await open(browser, 1440, errors);
  assert.equal(await host.locator('#cvLifePanel').evaluate(node => node.children.length), 0);
  await host.evaluate(() => socket.emit('room:create', { name: 'Alexandria', game_type: 'cv_life' }));
  await host.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('cv_life'));
  const room = await host.evaluate(() => currentRoomState.room_id);
  await guest.evaluate(room => socket.emit('room:join', { room_id: room, name: 'Benedict' }), room);
  await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('cv_life'));
  for (const page of [host, guest]) await page.evaluate(() => socket.emit('room:ready', { ready: true }));
  await host.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
  await host.evaluate(() => socket.emit('room:start', { config: {} }));
  for (const page of [host, guest]) {
    await page.waitForFunction(() => lastGameStatePayload?.view?.phase === 'draft');
    await page.evaluate(() => setRoomControlsCollapsed(true));
  }
  for (let stage = 0; stage < 2; stage += 1) {
    for (const page of [host, guest]) {
      await page.waitForFunction(() => lastGameStatePayload.view.legal_actions.includes('draft_pick'));
      await page.locator('[data-cvl-draft]').first().click();
      await changed(page, () => page.locator('.cvl-sheet [data-cvl-act="draft"]').click());
    }
  }
  for (let turn = 0; turn < 2; turn += 1) {
    for (const page of [host, guest]) await page.waitForFunction(() => lastGameStatePayload.view.phase === 'roll');
    const active = await host.evaluate(() => lastGameStatePayload.view.current_turn === playerId) ? host : guest;
    await changed(active, () => active.locator('[data-cvl-act="roll"]').click());
    await changed(active, () => active.locator('[data-cvl-act="end_roll"]').click());
    const slot = await active.evaluate(() => lastGameStatePayload.view.turn.slots.find(slot => !slot.blocked && slot.affordable)?.slot);
    if (slot !== undefined) {
      await active.locator('[data-cvl-slot="' + slot + '"]').click();
      await changed(active, () => active.locator('.cvl-sheet [data-cvl-act="buy"]').click());
      assert.equal(await active.locator('.cvl-pending .cvl-card').count(), 1);
    }
    await changed(active, () => active.locator('[data-cvl-act="end_buy"]').click());
    while (await active.evaluate(() => lastGameStatePayload.view.phase === 'misfortune')) {
      await active.locator('[data-cvl-act="open_discard"]').click();
      await changed(active, () => active.locator('.cvl-sheet [data-cvl-act="discard"]').click());
    }
  }
  for (const page of [host, guest]) await page.waitForFunction(() => lastGameStatePayload.view.phase === 'round_end');
  await changed(host, () => host.locator('[data-cvl-act="next_round"]').click());
  assert.equal(await host.evaluate(() => lastGameStatePayload.view.phase), 'round_end');
  assert.equal(await host.locator('[data-cvl-act="next_round"]').isDisabled(), true);
  await changed(guest, () => guest.locator('[data-cvl-act="next_round"]').click());
  await guest.reload();
  await guest.waitForFunction(() => lastGameStatePayload?.view?.round === 2 && isGameAssetsLoaded('cv_life'));
  assert.equal(await guest.evaluate(() => currentRoomState.room_id), room);
  assert.equal(await guest.locator('#cvLifePanel').isVisible(), true);
  await host.context().close();
  await guest.context().close();
}

async function fixtureChecks(browser, width, errors) {
  const page = await open(browser, width, errors);
  await page.evaluate(async () => {
    socket.disconnect();
    await ensureGameAssets('cv_life');
    currentGameType = 'cv_life';
    currentRoomState = { room_id: 'cv-review-fixture', game_type: 'cv_life', status: 'in_game', players: [] };
    roomSessionReady = true;
    setGamePanelVisibility('cv_life');
    setRoomControlsCollapsed(true);
    window.__cvActions = [];
    window.sendAction = action => window.__cvActions.push(action);
  });
  const press = (locator, options = {}) => width < 500 ? locator.tap(options) : locator.click(options);
  await show(page, fixtures.roll);
  await audit(page, width + '-roll');
  await page.screenshot({ path: path.join(output, width + '-roll.png'), fullPage: true });
  assert.equal(await page.locator('[data-cvl-die="0"]').getAttribute('aria-disabled'), 'false');
  await press(page.locator('[data-cvl-die="0"]'));
  await press(page.locator('[data-cvl-act="reroll"]'));
  assert.deepEqual(await page.evaluate(() => window.__cvActions.at(-1)), { step: fixtures.roll.step, type: 'reroll', dice: [0] });
  for (const view of [fixtures.therapy_used, fixtures.without_therapy]) {
    await show(page, view);
    assert.equal(await page.locator('[data-cvl-die="0"]').getAttribute('aria-disabled'), 'true');
    await press(page.locator('[data-cvl-die="0"]'), { force: true });
    assert.equal(await page.locator('[data-cvl-act="reroll"]').isDisabled(), true);
  }
  await show(page, fixtures.misfortune);
  await press(page.locator('.cvl-actions [data-cvl-hand="5"]'));
  assert.equal(await page.locator('.cvl-sheet [data-cvl-act="play"]').isEnabled(), true);
  await audit(page, width + '-insurance');
  await press(page.locator('.cvl-sheet [data-cvl-act="play"]'));
  assert.equal(await page.locator('.cvl-overlay').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.__cvActions.at(-1)), { step: fixtures.misfortune.step, type: 'play_hand', card: 5 });
  for (const label of ['pending', 'opponent', 'spectator', 'round_end', 'final']) {
    await show(page, fixtures[label]);
    await audit(page, width + '-' + label);
    if (['pending', 'opponent', 'spectator'].includes(label)) {
      assert.equal(await page.locator('.cvl-pending .cvl-card').count(), 1);
      assert.match(await page.locator('.cvl-played').innerText(), /幸运符|Lucky charm/);
    }
    if (label === 'round_end') assert.equal(await page.locator('.cvl-events .cvl-card').count(), 1);
    if (['pending', 'final'].includes(label)) await page.screenshot({ path: path.join(output, width + '-' + label + '.png'), fullPage: true });
  }
  for (const [label, action] of [['round_waiting', 'next_round'], ['final_waiting', 'confirm_end']]) {
    await show(page, fixtures[label]);
    assert.equal(await page.locator('[data-cvl-act="' + action + '"]').isDisabled(), true);
  }
  await show(page, fixtures.social);
  assert.equal(await page.locator('[data-cvl-act="social_skip"]').isEnabled(), true);
  await audit(page, width + '-social');
  await press(page.locator('[data-cvl-act="social_skip"]'));
  assert.deepEqual(await page.evaluate(() => window.__cvActions.at(-1)), { step: fixtures.social.step, type: 'social_skip' });
  await show(page, fixtures.pending);
  const actionsBefore = await page.evaluate(() => window.__cvActions.length);
  await press(page.locator('[data-cvl-hand="5"]').first());
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.cvl-overlay').count(), 0);
  await press(page.locator('#cvLifeHelpBtn'));
  for (const language of ['en', 'zh']) {
    await press(page.locator('.obg-help-dialog[open] [data-obg-help-lang="' + language + '"]'));
    for (const tab of await page.locator('.obg-help-dialog[open] [data-obg-help-tab]').all()) await press(tab);
    await audit(page, width + '-help-' + language);
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await press(page.locator('#cvLifeExplainBtn'));
  await press(page.locator('.cvl-pending .cvl-card'));
  assert.equal(await page.locator('.obg-explain-dialog[open]').count(), 1);
  assert.match(await page.locator('.obg-explain-text').innerText(), /魔术师|Magician|符号|symbol/);
  await page.keyboard.press('Escape');
  await show(page, fixtures.roll);
  assert.equal(await page.locator('[data-cvl-act="reroll"]').isDisabled(), true);
  await press(page.locator('#cvLifeExplainBtn'));
  await press(page.locator('[data-cvl-act="reroll"]'), { force: true });
  assert.equal(await page.locator('.obg-explain-dialog[open]').count(), 1);
  await page.keyboard.press('Escape');
  const firstTip = page.locator('.cvl-pool .cvl-pool-chip').first();
  const secondTip = page.locator('.cvl-token-row .cvl-pool-chip').last();
  if (width < 500) await press(firstTip); else await firstTip.hover();
  assert.equal(await page.locator('.cvl-tooltip').isVisible(), true);
  const firstText = await page.locator('.cvl-tooltip').innerText();
  if (width < 500) await press(secondTip); else await secondTip.hover();
  assert.equal(await page.locator('.cvl-tooltip').isVisible(), true);
  assert.notEqual(await page.locator('.cvl-tooltip').innerText(), firstText);
  if (width < 500) await page.waitForFunction(() => document.querySelector('.cvl-tooltip').hidden, null, { timeout: 4000 });
  assert.equal(await page.evaluate(() => window.__cvActions.length), actionsBefore);
  await page.context().close();
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    await liveGame(browser, errors);
    console.log('Live two-player draft, purchase, round pause and reconnect passed.');
    for (const width of widths) {
      await fixtureChecks(browser, width, errors);
      console.log(width + 'px: psychotherapy, insurance, assistance skip, public cards, summaries, Help / Explain / Escape, tooltips and layout passed.');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
