const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/splendor-ui';
fs.mkdirSync(output, { recursive: true });
const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json, random
from game.splendor import SplendorGame as Game
from game.splendor_data import TIER_DECKS, COLORS
random.seed(5)
roster = [dict(player_id=name, name=name, seat=index) for index, name in enumerate(['Olive', 'Milo', 'Willow', 'Jade'])]
state = Game.init_game({}, roster)
def public(data):
    return Game.get_public_view(data, 'Olive')
views = {'start': public(state)}
player = state['players']['Olive']
player['reserved'] = [TIER_DECKS['tier1'][2]]
player['tokens'].update(blue=2, gold=1, red=2, black=1)
state['market']['tier1'][0] = TIER_DECKS['tier1'][1]
state['market']['tier3'][1] = TIER_DECKS['tier3'][3]
for index, data in enumerate(state['players'].values()):
    data['purchased'] = TIER_DECKS['tier2'][index*3:index*3+2]
    data['score'] = sum(card['points'] for card in data['purchased'])
    for card in data['purchased']:
        data['bonuses'][card['bonus']] += 1
views['turn'] = public(state)
views['spectator'] = Game.get_public_view(state, 'visitor')
crowded = copy.deepcopy(state)
crowded['player_meta']['Olive']['name'] = 'VeryLongUnbrokenName测试长名字' * 3
crowded['player_meta']['Milo']['name'] = 'AnotherLongNameWithoutSpaces' * 3
crowded['players']['Olive']['purchased'] = TIER_DECKS['tier1'][:24]
crowded['players']['Olive']['reserved'] = TIER_DECKS['tier1'][-3:]
views['crowded'] = public(crowded)
crowded['current_turn'] = 'Milo'
crowded['final_round'].update(active=True, triggered_by='Olive')
views['waiting'] = public(crowded)
crowded.update(game_over=True, phase='game_over', winner=['Milo', 'Jade'])
views['over'] = public(crowded)
limit = copy.deepcopy(state)
limit['players']['Olive']['tokens'].update(white=2, green=2)
views['limit'] = public(limit)
limit['players']['Olive']['tokens']['green'] += 2
limit['phase'] = 'discard_tokens'
views['discard'] = public(limit)
nobles = copy.deepcopy(state)
nobles['players']['Olive']['bonuses'] = {color: 4 for color in COLORS}
nobles.update(phase='choose_noble', pending_nobles=[noble['id'] for noble in nobles['nobles']])
views['noble'] = public(nobles)
state['market']['tier1'] = []
state['decks']['tier1'] = []
state['tokens_supply']['gold'] = 0
views['empty'] = public(state)
print(json.dumps(views))
`], { encoding: 'utf8' }));

async function render(page, key) {
  await page.evaluate(view => {
    renderSplendorGameState({ room_id: roomId, game_type: 'splendor', view });
    window.scrollTo(0, 0);
  }, views[key]);
}

async function check(page, label, screenshot = false) {
  const result = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    const overflow = [...document.querySelectorAll('#splendorPanel *, .game-panel > .panel-header, .obg-help-dialog[open] *')]
      .filter(node => {
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height || node.closest('.room-controls-layer, details:not([open]) .splendor-owned')) return false;
        return rect.left < -1 || rect.right > innerWidth + 1 || (node.clientWidth && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX === 'visible');
      }).map(node => [node.id || node.className, node.textContent.slice(0, 20), node.clientWidth, node.scrollWidth]);
    return {
      overflow, pageOverflow: document.documentElement.scrollWidth - innerWidth,
      aligned: Math.abs(box('#splendorHelpBtn').top - box('#gameReconnectBtn').top) < 5,
      height: Math.round(box('#splendorPanel').height), marketBottom: Math.round(box('#splendorMarket').bottom),
      rows: new Set([...document.querySelectorAll('.splendor-offer .splendor-card')].map(node => node.getBoundingClientRect().top)).size,
    };
  });
  if (screenshot) await page.screenshot({ path: `${output}/${label}.png`, fullPage: true });
  if (label.endsWith('start')) console.log(label, result);
  assert.ok(result.pageOverflow <= 0 && result.aligned, `${label}: ${JSON.stringify(result)}`);
  assert.deepEqual(result.overflow, [], label);
  assert.ok(result.rows <= 3, label);
}

async function interactions(page, width) {
  const card = page.locator('#splendorMarketTier1 .splendor-card').first();
  const supply = color => page.locator(`#splendorSupply [data-color="${color}"]`);
  const confirm = text => page.locator('#splendorChoice').getByRole('button', { name: text, exact: true }).click();
  const last = () => page.evaluate(() => splendorTestActions.at(-1));
  const escape = () => page.keyboard.press('Escape');
  await render(page, 'turn');
  await card.click();
  await check(page, `${width}-buy`, true);
  await confirm('Buy');
  assert.deepEqual(await last(), { type: 'buy_market', tier: 'tier1', index: 0, payment: { white: 0, blue: 2, green: 0, red: 0, black: 0, gold: 1 } });
  await page.locator('#splendorReserved .splendor-card').click();
  await confirm('Buy');
  assert.equal((await last()).type, 'buy_reserved');
  await card.click();
  await confirm('Reserve +1 Gold');
  assert.deepEqual(await last(), { type: 'reserve_market', tier: 'tier1', index: 0 });
  await page.locator('#splendorMarketTier2 .splendor-deck').click();
  await confirm('Reserve +1 Gold');
  assert.deepEqual(await last(), { type: 'reserve_deck', tier: 'tier2' });
  await supply('blue').click();
  await supply('blue').click();
  await confirm('Take 2');
  assert.deepEqual(await last(), { type: 'take_tokens_same', color: 'blue' });
  await render(page, 'limit');
  for (const color of ['blue', 'green', 'red']) await supply(color).click();
  await check(page, `${width}-return`, true);
  assert.ok(await page.getByRole('button', { name: 'Take 3' }).isDisabled());
  await page.locator('.splendor-returns [data-color="green"]').click({ clickCount: 3 });
  await confirm('Take 3');
  assert.deepEqual(await last(), { type: 'take_tokens', colors: ['blue', 'green', 'red'], discard: { green: 3 } });
  await card.click();
  await confirm('Reserve +1 Gold');
  await page.locator('.splendor-returns [data-color="gold"]').click();
  await confirm('Reserve +1 Gold');
  assert.deepEqual((await last()).discard, { gold: 1 });
  await render(page, 'discard');
  await escape();
  await page.locator('.splendor-returns [data-color="white"]').dblclick();
  await confirm('Return');
  assert.deepEqual(await last(), { type: 'discard_tokens', tokens: { white: 2 } });
  await render(page, 'noble');
  await page.locator('#splendorNobles button').first().click();
  await confirm('Choose');
  assert.deepEqual(await last(), { type: 'choose_noble', noble_id: views.noble.pending_nobles[0] });
  await render(page, 'empty');
  assert.ok(await page.locator('#splendorMarketTier1 .splendor-deck').isDisabled());
  await page.locator('#splendorMarketTier3 .splendor-card').first().click();
  await confirm('Reserve');
  assert.equal((await last()).type, 'reserve_market');
  await render(page, 'start');
  await card.click();
  await page.locator('#splendorStatus').click();
  assert.ok(await page.locator('#splendorChoice').isHidden());
  await card.click();
  await page.locator('#splendorExplainBtn').click();
  const disabled = page.locator('#splendorChoice button:disabled');
  assert.deepEqual(await disabled.evaluate(node => [getComputedStyle(node).cursor, getComputedStyle(node).outlineStyle]), ['help', 'dashed']);
  await disabled.click({ force: true });
  await page.locator('.obg-explain-dialog[open]').waitFor();
  assert.ok((await page.locator('.obg-explain-text').innerText()).includes(views.start.market.tier1[0].id));
  await escape();
  await escape();
  assert.ok(await page.locator('#splendorChoice').isHidden());
  await page.locator('#splendorHelpBtn').click();
  await page.locator('[data-obg-help-game="splendor"] [data-obg-help-lang="en"]').click();
  await check(page, `${width}-help`, true);
  await escape();
  await page.locator('#splendorHintBtn').click();
  const advice = page.locator('.obg-hint-dialog .obg-help-body');
  const english = await advice.innerText();
  await page.locator('.obg-hint-dialog [data-obg-help-lang="zh"]').click();
  assert.notEqual(await advice.innerText(), english);
  await escape();
  assert.equal(await page.evaluate(() => splendorTestActions.length), 10);
  if (width < 500) {
    await supply('gold').tap();
    assert.ok(await page.locator('#splendorTip').isVisible());
    await check(page, `${width}-tooltip`);
    await card.tap();
    assert.ok(await page.locator('#splendorTip').isHidden());
    await confirm('Cancel');
    const point = { pointerId: 55, isPrimary: true, pointerType: 'touch', clientX: 80, clientY: 160 };
    await card.dispatchEvent('pointerdown', point);
    await card.dispatchEvent('pointermove', { ...point, clientY: 85 });
    await card.dispatchEvent('pointerup', { ...point, clientY: 85 });
    await card.dispatchEvent('click', { detail: 1 });
    assert.ok(await page.locator('#splendorChoice').isHidden());
  } else {
    await supply('gold').hover();
    assert.ok(await page.locator('#splendorTip').isVisible());
    await check(page, `${width}-tooltip`);
  }
}

async function liveGame(page) {
  await page.evaluate(() => socket.emit('room:add_bot', {}));
  await page.waitForFunction(() => currentRoomState.players.length === 2 && !document.getElementById('startBtn').disabled);
  await page.evaluate(() => setRoomControlsCollapsed(false));
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => lastGameStatePayload?.view?.current_turn === playerId);
  const identity = await page.evaluate(() => [roomId, playerId]);
  await page.locator('#splendorMarketTier2 .splendor-deck').tap();
  await page.getByRole('button', { name: 'Reserve +1 Gold' }).tap();
  await page.waitForFunction(() => lastGameStatePayload.view.your_reserved.length === 1);
  const reserved = await page.evaluate(() => lastGameStatePayload.view.your_reserved[0].id);
  await page.reload();
  await page.waitForFunction(() => isGameAssetsLoaded('splendor') && lastGameStatePayload?.view?.you === playerId);
  assert.deepEqual(await page.evaluate(() => [roomId, playerId]), identity);
  assert.ok((await page.locator('#splendorReserved').innerText()).includes(reserved));
  await check(page, '390-live', true);
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    for (const mobile of [true, false]) {
      const page = await browser.newPage({ hasTouch: mobile, isMobile: mobile });
      page.setDefaultTimeout(6000);
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.goto(base);
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
      assert.equal(await page.locator('#splendorPanel > *').count(), 0);
      await page.evaluate(() => socket.emit('room:create', { name: 'Splendor QA', game_type: 'splendor' }));
      await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('splendor'));
      if (mobile) {
        await page.setViewportSize({ width: 390, height: 844 });
        await liveGame(page);
        await page.evaluate(() => openLeaveConfirmModal());
        await page.locator('#leaveConfirmBtn').click();
        await page.waitForFunction(() => !roomId);
        await page.evaluate(() => socket.emit('room:create', { name: 'Splendor QA', game_type: 'splendor' }));
        await page.waitForFunction(() => roomSessionReady);
      }
      await page.evaluate(view => {
        window.sendAction = action => splendorTestActions.push(action);
        playerId = view.you;
        renderRoomState({ room_id: roomId, game_type: 'splendor', status: 'in_game', host_id: view.you, players: view.players, game_config: {} });
        setGamePanelVisibility('splendor');
        setRoomControlsCollapsed(true);
      }, views.turn);
      for (const width of mobile ? [320, 390] : [1024, 1440]) {
        await page.setViewportSize({ width, height: width === 320 ? 640 : 860 });
        await page.evaluate(() => { window.splendorTestActions = []; });
        for (const key of ['start', 'turn', 'crowded', 'waiting', 'spectator', 'over']) {
          await render(page, key);
          if (key === 'crowded') {
            await page.locator('#splendorSelf summary').click();
            const offset = await page.locator('#splendorSelf .splendor-owned').evaluate(node => {
              node.scrollTop = 80;
              return node.scrollTop;
            });
            assert.ok(offset > 0);
            await render(page, key);
            assert.equal(await page.locator('#splendorSelf .splendor-owned').evaluate(node => node.scrollTop), offset);
          }
          if (key === 'spectator') assert.ok(await page.locator('.splendor-hold').isHidden());
          if (['waiting', 'spectator', 'over'].includes(key)) assert.equal(await page.locator('#splendorPanel button:enabled').count(), 0);
          await check(page, `${width}-${key}`, key !== 'spectator');
          if (key === 'crowded') await page.locator('#splendorSelf summary').click();
        }
        await interactions(page, width);
      }
      await page.evaluate(() => { clearSplendorState(); setGamePanelVisibility(null); socket.emit('room:leave', {}); });
      assert.ok(await page.locator('#splendorHeaderActions').isHidden());
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('Splendor browser checks passed');
  } finally {
    await browser.close();
  }
})();
