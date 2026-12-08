const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/acquire-ui-qa';
fs.mkdirSync(output, { recursive: true });

const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json
from game.acquire import AcquireGame as Game, CHAIN_IDS, _recount_chain_sizes

players = [{'player_id': 'person' + str(index), 'name': name, 'seat': index} for index, name in enumerate(['Alex', 'Beatrice', 'Chloe', 'Dimitri', 'Evelyn', 'Francesca'])]
state = Game.init_game({'seed': 29}, players)
state['turn_order'] = [entry['player_id'] for entry in players]
state['current_turn'] = 'person0'
state['current_turn_index'] = 0
state['turn_stage'] = 'play_tile'
state['board'] = {'2B': 'worldwide', '2C': 'worldwide', '4B': 'festival', '4C': 'festival', '5C': 'festival', '7D': 'orphan'}
state['chains']['worldwide']['active'] = True
state['chains']['festival']['active'] = True
for player in state['players'].values():
    player['hand'] = []
    player['stocks'] = {chain_id: 0 for chain_id in CHAIN_IDS}
state['players']['person0']['hand'] = ['3B', '7E', '10A', '8H', '12I', '1G']
state['players']['person1']['hand'] = ['12H']
state['players']['person0']['stocks'].update(worldwide=7, festival=2)
state['players']['person1']['stocks'].update(worldwide=4, festival=4)
state['players']['person2']['stocks']['festival'] = 3
_recount_chain_sizes(state)
views = {}
def save(key, viewer='person0'):
    views[key] = Game.get_public_view(state, viewer)
save('normal')
save('spectator', 'spectator')
initial = copy.deepcopy(state)
_, error = Game.apply_action(state, 'person0', {'type': 'play_tile', 'tile': '3B'})
assert error is None, error
save('merger')
save('merger_waiting', 'person1')
merger = copy.deepcopy(state)
_, error = Game.apply_action(state, 'person0', {'type': 'dispose_stock', 'trade': 2, 'sell': 2, 'hold': 1})
assert error is None, error
save('next_holder', 'person1')
_, error = Game.apply_action(state, 'person1', {'type': 'dispose_stock', 'trade': 1, 'sell': 2, 'hold': 0})
assert error is None, error
save('merged_buy')
state = copy.deepcopy(initial)
state['turn_stage'] = 'buy'
save('buy')
state['players']['person0']['money'] = 100
save('low_cash')
state = copy.deepcopy(merger)
state['players']['person2']['stocks']['festival'] = 18
_recount_chain_sizes(state)
save('limited_exchange')
state['players']['person2']['stocks']['festival'] = 19
_recount_chain_sizes(state)
save('no_exchange')
state = copy.deepcopy(initial)
_, error = Game.apply_action(state, 'person0', {'type': 'play_tile', 'tile': '7E'})
assert error is None, error
save('founding')
save('founding_waiting', 'person1')
state = copy.deepcopy(initial)
state['board']['5D'] = 'worldwide'
_recount_chain_sizes(state)
_, error = Game.apply_action(state, 'person0', {'type': 'play_tile', 'tile': '3B'})
assert error is None, error
save('survivor_tie')
save('survivor_waiting', 'person1')
state = copy.deepcopy(initial)
state['pending'] = {'type': 'merge', 'tile': '3B', 'triggering_player_id': 'person0', 'chains': ['worldwide', 'sackson', 'festival'], 'chain_sizes': {'worldwide': 2, 'sackson': 2, 'festival': 5}, 'acquirer': 'festival', 'choice': 'defunct', 'options': ['worldwide', 'sackson'], 'defunct_remaining': ['worldwide', 'sackson'], 'current_defunct': None, 'dispose_index': 0, 'dispose_order': []}
save('defunct_tie')
state['pending']['absorbed_tiles'] = ['3B']
state['chains']['sackson']['active'] = True
state['chains']['sackson']['size'] = 2
save('defunct_tie')
state = copy.deepcopy(initial)
state['board'] = {str(column) + row: 'worldwide' for row in 'AB' for column in range(1, 7)}
state['board'].update({str(column) + row: 'festival' for row in 'DE' for column in range(1, 7)})
state['players']['person0']['hand'] = ['1C', '7A', '12I']
_recount_chain_sizes(state)
save('dead')
state['turn_stage'] = 'buy'
save('can_end')
_, error = Game.apply_action(state, 'person0', {'type': 'buy_stocks', 'chain_ids': [], 'declare_end': True})
assert error is None, error
save('game_over')
state = copy.deepcopy(initial)
for index, entry in enumerate(players):
    player_id = entry['player_id']
    state['player_meta'][player_id]['name'] = ['AlexandertheGreatWithAnExtremelyLongUnbrokenName', '非常非常长的玩家名称用于检查手机布局'][index % 2]
    state['players'][player_id]['stocks'] = {chain_id: 3 for chain_id in CHAIN_IDS}
for chain_id in CHAIN_IDS:
    state['chains'][chain_id]['active'] = True
_recount_chain_sizes(state)
save('crowded')
state = copy.deepcopy(merger)
state['player_meta']['person0']['name'] = 'AlexandertheGreatWithAnExtremelyLongUnbrokenName'
save('long_merger')
from game.acquire_ai import build_hints
print(json.dumps({'views': views, 'merger': merger, 'hints': {key: {'ok': True, 'kind': 'hint', **build_hints(view)} for key, view in views.items()}}))
`], { encoding: 'utf8' }));
const views = fixtures.views;

async function render(page, key) {
  await page.evaluate(view => {
    currentGameType = 'acquire';
    setGamePanelVisibility('acquire');
    clearAcquireState();
    renderAcquireGameState({ view });
    setRoomControlsCollapsed(true);
    window.acquireQAActions = [];
    sendAction = action => acquireQAActions.push(action);
    window.acquireQAHintModel = null;
  }, views[key]);
  await page.evaluate(model => { window.acquireQAHintModel = model; }, fixtures.hints[key]);
}

async function mockHints(page) {
  await page.evaluate(() => {
    const originalEmit = socket.emit.bind(socket);
    window.acquireQAHintRequests = [];
    window.acquireQAHintReplies = [];
    socket.emit = (event, data, ...rest) => {
      if (event !== 'game:preview' || data?.action?.type !== 'hint') return originalEmit(event, data, ...rest);
      const preview = window.acquireQAHintModel;
      acquireQAHintRequests.push(data);
      const reply = () => socket.listeners('game:preview').forEach(listener => listener({ room_id: data.room_id, request_id: data.request_id, preview }));
      if (window.acquireQAHoldHints) acquireQAHintReplies.push(reply);
      else queueMicrotask(reply);
      return socket;
    };
    currentRoomState = { room_id: 'acquire-hint-fixture', game_type: 'acquire', status: 'in_game' };
  });
}

async function hint(page, key, trigger = '#acquireHintBtn') {
  await render(page, key);
  await page.locator(trigger).click();
  await page.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog .obg-help-body').textContent.match(/Evaluating|正在评估/));
}

async function bounds(page, label) {
  const issues = await page.evaluate(() => {
    const candidates = document.querySelectorAll('.game-panel[data-game-theme="acquire"] > .panel-header *, #acquirePanel *, .obg-help-dialog[open] *');
    return [...candidates].filter(node => {
      if (!node.checkVisibility() || node.closest('#acquireTooltip')) return false;
      const box = node.getBoundingClientRect();
      return box.width && box.height && (box.left < -1 || box.right > innerWidth + 1);
    }).map(node => ({ tag: node.tagName, id: node.id, class: node.className }));
  });
  assert.deepEqual(issues, [], `${label}: viewport overflow`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${label}: page overflow`);
  const header = await page.evaluate(() => {
    const shell = document.querySelector('.game-panel[data-game-theme="acquire"]');
    const nodes = [shell.querySelector('.game-panel-title h2'), document.getElementById('acquireHintBtn'), document.getElementById('acquireHelpBtn'), document.getElementById('gameReconnectBtn')];
    const boxes = nodes.map(node => node.getBoundingClientRect());
    return {
      title: nodes[0].textContent,
      sameRow: boxes.every(box => Math.abs(box.y + box.height / 2 - boxes[0].y - boxes[0].height / 2) < 3),
      separate: boxes.every((box, index) => boxes.every((other, otherIndex) => index === otherIndex || box.right <= other.left || box.left >= other.right))
    };
  });
  assert.equal(header.title, 'Acquire');
  assert.equal(header.sameRow, true, `${label}: Help and Reconnect share the title row`);
  assert.equal(header.separate, true, `${label}: header does not overlap`);
  assert.equal(await page.evaluate(() => document.getElementById('acquireHintBtn').nextElementSibling.id), 'acquireHelpBtn', 'Hint is immediately left of Help');
  const overlap = await page.evaluate(() => {
    const pairs = [['#acquireBoard', '.acquire-hand-area'], ['.acquire-hand-area', '.acquire-market'], ['#acquireChains', '#acquirePortfolios']];
    return pairs.filter(([first, second]) => {
      const firstBox = document.querySelector(first).getBoundingClientRect();
      const secondBox = document.querySelector(second).getBoundingClientRect();
      return Math.min(firstBox.right, secondBox.right) - Math.max(firstBox.left, secondBox.left) > 1 && Math.min(firstBox.bottom, secondBox.bottom) - Math.max(firstBox.top, secondBox.top) > 1;
    });
  });
  assert.deepEqual(overlap, [], `${label}: board, rack, market and portfolios do not overlap`);
}

async function actions(page) {
  return page.evaluate(() => acquireQAActions);
}

async function allocation(page) {
  return page.evaluate(() => ({ exchange: Number(document.getElementById('acquireExchangeInput').value), sell: Number(document.getElementById('acquireSellInput').value), keep: Number(document.querySelector('.acquire-keep-count').textContent) }));
}

async function explainAt(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator('.obg-explain-dialog[open]').waitFor();
  return page.locator('.obg-explain-text').textContent();
}

async function swipe(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const clientX = box.x + box.width / 2;
  const clientY = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: clientX, y: clientY }] });
  for (const distance of [12, 28, 50, 75]) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: clientX, y: clientY - distance }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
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
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    assert.equal(await page.locator('#acquireBoard').count(), 0, 'Acquire markup is lazy');
    let failAcquireScript = true;
    await page.route('**/static/games/acquire.js?*', route => {
      if (failAcquireScript) { failAcquireScript = false; return route.abort(); }
      return route.continue();
    });
    assert.equal(await page.evaluate(() => ensureGameAssets('acquire').then(() => false, () => true)), true, 'Failed lazy script can be retried');
    await page.evaluate(() => ensureGameAssets('acquire'));
    assert.equal(await page.locator('#acquireDecisionDialog').count(), 1, 'Retry does not duplicate interface');
    await mockHints(page);

    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 900 : 1000 });
      for (const key of ['normal', 'buy', 'low_cash', 'crowded', 'dead', 'spectator', 'founding', 'survivor_tie', 'defunct_tie', 'merger', 'long_merger', 'next_holder', 'merger_waiting', 'game_over']) {
        await render(page, key);
        await bounds(page, `${width}px ${key}`);
        if (key === 'crowded') {
          await page.locator('#acquirePortfolios').evaluate(node => { node.open = true; });
          await bounds(page, `${width}px expanded portfolios with long names`);
        }
      }
      for (const key of ['normal', 'buy', 'merger', 'survivor_tie']) {
        await render(page, key);
        await page.screenshot({ path: `${output}/${key}-${width}.png`, fullPage: true });
      }
      await render(page, 'buy');
      const marketHeight = await page.locator('#acquireChains').evaluate(node => node.getBoundingClientRect().height);
      assert.ok(marketHeight < 370, `Compact seven-company market at ${width}px`);
      await page.evaluate(() => setRoomControlsCollapsed(false));
      assert.equal(await page.locator('#acquireExplainBtn:visible').count(), 1, 'Expanded RC has one active Explain entry');
      await page.evaluate(() => setRoomControlsCollapsed(true));
      assert.equal(await page.locator('#acquireExplainBtn:visible').count(), 1, 'Collapsed RC retains one active Explain entry');
      await page.locator('#acquireHelpBtn').click();
      const help = page.locator('[data-obg-help-game="acquire"][open]');
      await help.locator('[data-obg-help-lang="en"]').click();
      await help.locator('[data-obg-help-tab="__basic"]').click();
      assert.equal(await help.locator('.obg-help-basic-row').count(), 3);
      await help.locator('[data-obg-help-tab="mergers"]').click();
      assert.match(await help.locator('.obg-help-body').textContent(), /Exchange counts old shares/);
      const tabsTop = await help.locator('.obg-help-tabs').evaluate(node => node.getBoundingClientRect().top);
      await help.locator('.obg-help-body').evaluate(node => { node.scrollTop = 1000; });
      assert.equal(await help.locator('.obg-help-tabs').evaluate(node => node.getBoundingClientRect().top), tabsTop, 'Help tabs stay fixed');
      await bounds(page, `${width}px English Help`);
      await help.locator('[data-obg-help-lang="zh"]').click();
      assert.match(await help.locator('.obg-help-body').textContent(), /数量是送出的旧股/);
      await bounds(page, `${width}px Chinese Help`);
      await page.screenshot({ path: `${output}/help-${width}.png`, fullPage: true });
      await page.keyboard.press('Escape');
      assert.equal(await help.count(), 0);
      for (const key of ['normal', 'buy', 'low_cash', 'founding', 'survivor_tie', 'defunct_tie', 'merger', 'next_holder', 'merger_waiting', 'spectator', 'game_over']) {
        const trigger = ['founding', 'survivor_tie', 'defunct_tie', 'merger', 'next_holder'].includes(key) ? '#acquireDecisionHintBtn' : '#acquireHintBtn';
        await hint(page, key, trigger);
        await bounds(page, `${width}px ${key} Hint`);
        const hintDialog = page.locator('dialog.obg-hint-dialog');
        await hintDialog.locator('[data-obg-help-lang="en"]').click();
        const items = page.locator('.acquire-hint-item');
        assert.equal(await items.count(), fixtures.hints[key].items.length, `${key} has prioritized choices`);
        if (await items.count()) {
          assert.equal(await items.first().locator('.acquire-hint-priority').textContent(), '1');
          assert.ok(await items.first().locator('p').count(), 'Advice includes reasons');
        }
        const headerTop = await hintDialog.locator('.obg-help-head').evaluate(node => node.getBoundingClientRect().top);
        await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(node => { node.scrollTop = 10000; });
        assert.equal(await hintDialog.locator('.obg-help-head').evaluate(node => node.getBoundingClientRect().top), headerTop, 'Hint header remains fixed');
        await hintDialog.locator('[data-obg-help-lang="zh"]').click();
        await bounds(page, `${width}px ${key} Chinese Hint`);
        assert.equal((await actions(page)).length, 0, 'Reading Hint never plays');
        if (['normal', 'merger'].includes(key)) {
          await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(node => { node.scrollTop = 0; });
          await page.screenshot({ path: `${output}/hint-${key}-${width}.png`, fullPage: true });
        }
        await page.keyboard.press('Escape');
        assert.equal(await hintDialog.isVisible(), false);
      }
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await render(page, 'normal');
    const tile = page.locator('#acquireBoard [data-acquire-tile="3B"]');
    await tile.click();
    assert.equal((await actions(page)).length, 0, 'Selecting a tile does not play it');
    assert.equal(await page.locator('#acquireTileConfirm').isVisible(), true);
    await page.locator('#acquireCancelTileBtn').click();
    assert.equal(await page.locator('#acquireTileConfirm').isVisible(), false);
    await tile.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#acquireTileConfirm').isVisible(), false);
    await tile.click();
    await page.locator('.acquire-main > .acquire-section-heading h3').click();
    assert.equal(await page.locator('#acquireTileConfirm').isVisible(), false, 'Blank space cancels');
    await tile.click();
    await page.locator('#acquirePlayTileBtn').click();
    assert.deepEqual(await actions(page), [{ type: 'play_tile', tile: '3B' }]);

    await render(page, 'buy');
    const festivalPlus = page.locator('[data-chain-id="festival"] [data-acquire-buy="plus"]');
    await festivalPlus.click({ clickCount: 2 });
    await page.locator('[data-chain-id="worldwide"] [data-acquire-buy="plus"]').click();
    assert.equal(await festivalPlus.isDisabled(), true, 'Maximum three shares');
    await page.locator('[data-chain-id="festival"] [data-acquire-buy="minus"]').click();
    assert.equal(await festivalPlus.isDisabled(), false);
    const expectedBuys = ['festival', 'worldwide'];
    await page.locator('#acquireSubmitBuyBtn').click();
    assert.deepEqual(await actions(page), [{ type: 'buy_stocks', chain_ids: expectedBuys, declare_end: false }]);
    await render(page, 'low_cash');
    assert.equal(await festivalPlus.isDisabled(), true, 'Cannot queue unaffordable stock');
    await page.locator('#acquireSubmitBuyBtn').click();
    assert.deepEqual(await actions(page), [{ type: 'buy_stocks', chain_ids: [], declare_end: false }]);
    await render(page, 'can_end');
    await page.locator('#acquireEndGameBtn').click();
    assert.deepEqual(await actions(page), [{ type: 'buy_stocks', chain_ids: [], declare_end: true }]);

    await render(page, 'merger');
    assert.deepEqual(await allocation(page), { exchange: 0, sell: 0, keep: 7 }, 'No default sale');
    await page.locator('[data-allocation-kind="exchange"][data-direction="plus"]').click({ clickCount: 2 });
    await page.locator('#acquireSellInput').fill('2');
    assert.deepEqual(await allocation(page), { exchange: 4, sell: 2, keep: 1 });
    assert.match(await page.locator('#acquireAllocationPreview').textContent(), /Receive \$400 cash \+ 2 Festival shares/);
    await page.locator('#acquireDockBtn').click();
    assert.equal(await page.locator('#acquireDecisionDialog').isVisible(), false);
    await page.locator('#acquireReviewBtn').click();
    assert.deepEqual(await allocation(page), { exchange: 4, sell: 2, keep: 1 }, 'Dock preserves allocation');
    await page.keyboard.press('Escape');
    await page.locator('#acquireReviewBtn').click();
    assert.deepEqual(await allocation(page), { exchange: 4, sell: 2, keep: 1 }, 'Escape preserves allocation');
    await page.evaluate(view => renderAcquireGameState({ view }), views.merger);
    assert.deepEqual(await allocation(page), { exchange: 4, sell: 2, keep: 1 }, 'Repeated state preserves allocation');
    await page.locator('#acquireConfirmAllocationBtn').click();
    assert.deepEqual(await actions(page), [{ type: 'dispose_stock', trade: 2, sell: 2, hold: 1 }]);
    await page.locator('#acquireConfirmAllocationBtn').evaluate(button => button.click());
    assert.equal((await actions(page)).length, 1, 'Submitting guard prevents duplicate allocations');
    const verified = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json, sys
from game.acquire import AcquireGame
payload = json.load(sys.stdin)
state = payload['state']
events, error = AcquireGame.apply_action(state, 'person0', payload['action'])
print(json.dumps({'error': error, 'worldwide': state['players']['person0']['stocks']['worldwide'], 'festival': state['players']['person0']['stocks']['festival'], 'next': AcquireGame.get_public_view(state, 'person1')['pending']['current_player']}))
`], { input: JSON.stringify({ state: fixtures.merger, action: (await actions(page))[0] }), encoding: 'utf8' }));
    assert.deepEqual(verified, { error: null, worldwide: 1, festival: 4, next: 'person1' }, 'Browser stock units match real server contract');

    await render(page, 'next_holder');
    assert.match(await page.locator('#acquireDecisionBody').textContent(), /Beatrice \(You\)/);
    await page.locator('[data-allocation-preset="keep"]').click();
    await page.locator('#acquireConfirmAllocationBtn').click();
    assert.deepEqual(await actions(page), [{ type: 'dispose_stock', trade: 0, sell: 0, hold: 4 }], 'Non-turn shareholder can act');
    await render(page, 'merger_waiting');
    assert.equal(await page.locator('#acquireDecisionDialog').isVisible(), false, 'Do not interrupt waiting players');
    await page.locator('#acquireReviewBtn').click();
    assert.equal(await page.locator('#acquireConfirmAllocationBtn').count(), 0, 'Waiting player cannot submit');
    await page.keyboard.press('Escape');
    for (const key of ['limited_exchange', 'no_exchange']) {
      await render(page, key);
      await page.locator('[data-allocation-preset="exchange"]').isEnabled().then(async enabled => { if (enabled) await page.locator('[data-allocation-preset="exchange"]').click(); });
      assert.equal((await allocation(page)).exchange, key === 'limited_exchange' ? 2 : 0, `${key} respects bank supply`);
    }
    await render(page, 'merger');
    await page.locator('#acquireExchangeInput').fill('99');
    await page.locator('#acquireSellInput').fill('999');
    assert.deepEqual(await allocation(page), { exchange: 6, sell: 1, keep: 0 }, 'Clamp oversize inputs and keep conservation');
    await page.locator('[data-allocation-preset="sell"]').click();
    assert.deepEqual(await allocation(page), { exchange: 0, sell: 7, keep: 0 });
    assert.equal((await actions(page)).length, 0, 'Presets do not submit');

    await render(page, 'founding');
    await page.locator('.acquire-choice-btn').filter({ hasText: 'Sackson' }).click();
    assert.deepEqual(await actions(page), [{ type: 'choose_chain', chain_id: 'sackson' }]);
    await render(page, 'survivor_waiting');
    await page.locator('#acquireReviewBtn').click();
    assert.equal(await page.locator('.acquire-choice-btn:enabled').count(), 0, 'Only the triggering player breaks a tie');
    await render(page, 'defunct_tie');
    await page.locator('.acquire-choice-btn').filter({ hasText: 'Worldwide' }).click();
    assert.deepEqual(await actions(page), [{ type: 'choose_chain', chain_id: 'worldwide' }]);

    await render(page, 'buy');
    await page.evaluate(() => localStorage.setItem('obgHelpLang', 'en'));
    await page.locator('#acquireHelpBtn').click();
    await page.locator('[data-obg-help-game="acquire"][open] [data-obg-help-lang="en"]').click();
    await page.keyboard.press('Escape');
    await page.locator('#acquireExplainBtn').click();
    const inactive = page.locator('[data-chain-id="sackson"] [data-acquire-buy="plus"]');
    assert.equal(await inactive.isDisabled(), true);
    const explanation = await explainAt(page, inactive);
    assert.match(explanation, /Sackson.*founded/);
    assert.equal((await actions(page)).length, 0, 'Disabled Explain does not buy');
    await page.keyboard.press('Escape');
    await page.locator('#acquireExplainBtn').click();
    const cashBefore = await page.locator('#acquireBuyQueue').textContent();
    await explainAt(page, festivalPlus);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#acquireBuyQueue').textContent(), cashBefore, 'Explain swallows follow-up click');
    await page.locator('#acquireExplainBtn').click();
    const portfoliosOpen = await page.locator('#acquirePortfolios').evaluate(node => node.open);
    await page.locator('#acquirePortfolios summary').click();
    assert.equal(await page.locator('#acquirePortfolios').evaluate(node => node.open), portfoliosOpen, 'Unexplained controls are inert');
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('obg-explaining')), true);
    await page.keyboard.press('Escape');
    await render(page, 'normal');
    await page.locator('#acquireExplainBtn').click();
    assert.match(await explainAt(page, page.locator('[data-acquire-tile="2B"]')), /Worldwide.*WOR.*size 2/);
    await page.keyboard.press('Escape');
    assert.equal((await actions(page)).length, 0);
    await render(page, 'merger');
    await page.locator('#acquireDecisionExplainBtn').click();
    assert.match(await explainAt(page, page.locator('[data-allocation-kind="exchange"][data-direction="minus"]')), /Exchange counts old shares/);
    await page.keyboard.press('Escape');
    assert.deepEqual(await allocation(page), { exchange: 0, sell: 0, keep: 7 });
    assert.equal((await actions(page)).length, 0);
    await page.locator('[data-allocation-kind="exchange"][data-direction="plus"]').click();
    await page.locator('#acquireConfirmAllocationBtn').click();
    await page.evaluate(() => socket.listeners('system:error').forEach(listener => listener({ message: 'QA rejection' })));
    assert.equal(await page.locator('#acquireConfirmAllocationBtn').isEnabled(), true, 'Server rejection releases submit guard');
    assert.deepEqual(await allocation(page), { exchange: 2, sell: 0, keep: 5 }, 'Rejected allocation stays editable');
    await page.keyboard.press('Escape');

    await render(page, 'normal');
    await page.locator('#acquireCash').hover();
    assert.equal(await page.locator('#acquireTooltip').isVisible(), true);
    await page.mouse.move(0, 0);
    assert.equal(await page.locator('#acquireTooltip').isVisible(), false);

    await render(page, 'normal');
    await page.locator('#acquireBoard [data-acquire-tile="3B"]').click();
    await page.locator('#acquireHintBtn').click();
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    assert.equal(await page.locator('#acquireTileConfirm').isVisible(), true, 'Hint preserves selected tile');
    await page.keyboard.press('Escape');
    await render(page, 'merger');
    await page.locator('[data-allocation-preset="exchange"]').click();
    const allocationBeforeHint = await allocation(page);
    await page.locator('#acquireDecisionHintBtn').click();
    await page.keyboard.press('Escape');
    assert.deepEqual(await allocation(page), allocationBeforeHint, 'Hint preserves draft merger allocation');
    await page.keyboard.press('Escape');

    await render(page, 'normal');
    await page.evaluate(() => { window.acquireQAHoldHints = true; });
    await page.locator('#acquireHintBtn').click();
    await page.evaluate(({ next, model }) => {
      window.acquireQAHintModel = model;
      renderAcquireGameState({ view: next });
      acquireQAHintReplies.shift()();
    }, { next: views.low_cash, model: fixtures.hints.low_cash });
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').textContent(), /正在评估|Evaluating/, 'Late old-position reply is ignored');
    await page.evaluate(() => { acquireQAHintReplies.shift()(); window.acquireQAHoldHints = false; });
    assert.match(await page.locator('.acquire-hint-item h3').first().textContent(), /跳过买股|Skip buying/, 'Hint updates to new position');
    await armHintClosed(page);
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    assert.equal(await hintClosed(page), true, 'Close closes the Hint dialog');
    assert.equal(await page.locator('#acquireHintBtn').getAttribute('aria-expanded'), 'false');
    await render(page, 'normal');
    await page.evaluate(() => { acquireQAHintModel = { ok: false, error: 'QA temporary hint error' }; });
    await page.locator('#acquireHintBtn').click();
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').textContent(), /QA temporary hint error/);
    await page.evaluate(model => { acquireQAHintModel = model; }, fixtures.hints.normal);
    await page.locator('#acquireHintRetryBtn').click();
    assert.ok(await page.locator('.acquire-hint-item').count(), 'Retry restores recommendations');
    await page.keyboard.press('Escape');
    await page.locator('#acquireExplainBtn').click();
    await page.locator('#acquireHintBtn').click();
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('obg-explaining')), false, 'Hint exits Explain');
    assert.equal((await actions(page)).length, 0);
    await page.keyboard.press('Escape');

    const touchContext = await browser.newContext({ viewport: { width: 390, height: 900 }, hasTouch: true, isMobile: true });
    const touch = await touchContext.newPage();
    touch.on('pageerror', error => errors.push(error.message));
    await touch.route('https://fonts.googleapis.com/**', route => route.abort());
    await touch.goto(base);
    await touch.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    await touch.evaluate(() => ensureGameAssets('acquire'));
    await mockHints(touch);
    await render(touch, 'normal');
    await touch.locator('#acquireCash').tap();
    assert.equal(await touch.locator('#acquireTooltip').isVisible(), true);
    await touch.locator('#acquireLastTile').tap();
    assert.match(await touch.locator('#acquireTooltip').textContent(), /played|No tile/);
    await touch.waitForTimeout(3200);
    assert.equal(await touch.locator('#acquireTooltip').isVisible(), false, 'Touch tip auto-hides after 3 seconds');
    await swipe(touch, touch.locator('#acquireBoard [data-acquire-tile="3B"]'));
    assert.equal(await touch.locator('#acquireTileConfirm').isVisible(), false, 'Scrolling the board does not select');
    await touch.locator('#acquireBoard [data-acquire-tile="3B"]').tap();
    assert.equal(await touch.locator('#acquireTooltip').isVisible(), false, 'Action taps have no tooltip');
    await touch.locator('#acquirePlayTileBtn').tap();
    assert.deepEqual(await actions(touch), [{ type: 'play_tile', tile: '3B' }]);
    await render(touch, 'buy');
    await touch.locator('#acquireExplainBtn').tap();
    await swipe(touch, touch.locator('#acquireChains [data-chain-id="festival"]'));
    assert.equal(await touch.locator('.obg-explain-dialog[open]').count(), 0, 'Explain swipe does not open a dialog');
    assert.equal(await touch.locator('body').evaluate(node => node.classList.contains('obg-explaining')), true);
    await touch.keyboard.press('Escape');
    const touchBuyPlus = touch.locator('[data-chain-id="festival"] [data-acquire-buy="plus"]');
    await touchBuyPlus.scrollIntoViewIfNeeded();
    await touchBuyPlus.focus();
    await touch.keyboard.press('Space');
    assert.equal(await touch.locator('[data-chain-id="festival"] .acquire-queued-count').textContent(), '1', 'Keyboard buying works');
    await touch.locator('#acquireExplainBtn').tap();
    await touchBuyPlus.scrollIntoViewIfNeeded();
    await touchBuyPlus.tap();
    assert.equal(await touch.locator('.obg-explain-dialog[open]').count(), 1, 'Touch Explain opens on release');
    await touch.keyboard.press('Escape');
    assert.equal(await touch.locator('[data-chain-id="festival"] .acquire-queued-count').textContent(), '1', 'Touch Explain does not buy');
    await render(touch, 'merger');
    await touch.locator('[data-allocation-preset="exchange"]').tap();
    await touch.locator('#acquireDockBtn').tap();
    await touch.locator('#acquireReviewBtn').tap();
    assert.deepEqual(await allocation(touch), { exchange: 6, sell: 0, keep: 1 });
    await touch.keyboard.press('Escape');
    await bounds(touch, '390px touch merger docked');
    await touch.setViewportSize({ width: 320, height: 700 });
    await render(touch, 'merger');
    await bounds(touch, '320px touch merger');
    await touch.screenshot({ path: `${output}/merger-touch-320.png`, fullPage: true });
    await touch.locator('#acquireDecisionHintBtn').tap();
    await touch.waitForFunction(() => document.querySelectorAll('.acquire-hint-item').length > 0);
    await bounds(touch, '320px touch merger Hint');
    await swipe(touch, touch.locator('.acquire-hint-item').first());
    assert.equal((await actions(touch)).length, 0, 'Scrolling Hint never acts');
    await touch.locator('dialog.obg-hint-dialog .obg-help-close').tap();
    assert.equal(await touch.locator('#acquireDecisionDialog').isVisible(), true, 'Closing Hint returns to merger');
    await touch.keyboard.press('Escape');

    await render(page, 'normal');
    await page.locator('#acquireExplainBtn').click();
    await explainAt(page, page.locator('[data-acquire-tile="2B"]'));
    await page.evaluate(() => { currentGameType = 'cabo'; showAcquireHeaderActions(false); });
    assert.equal(await page.locator('#acquireDecisionDialog').isVisible(), false, 'Changing games closes dialogs');
    assert.equal(await page.locator('.obg-explain-dialog[open]').count(), 0, 'Changing games closes Acquire explanations');
    await hint(page, 'normal');
    await page.evaluate(() => { currentGameType = 'cabo'; showAcquireHeaderActions(false); });
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'Changing games closes Hint');
    assert.deepEqual(errors, [], 'No browser errors');
    console.log(`Acquire UI passed: four widths, ranked bilingual Hint with stale-response and retry handling, stock allocation, Help, safe Explain, touch and tooltips. Screenshots: ${output}`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
