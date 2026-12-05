const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = process.env.POISON_OUTPUT || 'tmp/poison-ui';
fs.mkdirSync(output, { recursive: true });
const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json
from game.poison import PoisonGame as Game
from tests.test_poison_game import make_players, rig_state

views = {}
names = ['Alex', 'Beatrice', 'Charlie', 'Danielle', 'Elliott', 'Florence']
for count in (3, 4, 6):
    state = Game.init_game({'seed': 'compact-' + str(count)}, make_players(count))
    for index, name in enumerate(names[:count]):
        state['player_meta']['p' + str(index)]['name'] = name
    state['current_turn'] = 'p0'
    views['opening' + str(count)] = Game.get_public_view(state, 'p0')

state = Game.init_game({'seed': 'compact-active'}, make_players(6))
names[1] = 'VeryLongUnbrokenPlayerNameToCheckMobileOverflow'
names[2] = '名字很长的玩家用于验证手机布局不会溢出'
for index, name in enumerate(names):
    state['player_meta']['p' + str(index)]['name'] = name
rig_state(state, hands={'p0': ['poison-red-2-01', 'poison-red-7-01',
    'poison-blue-5-01', 'poison-purple-1-01', 'poison-toxic-4-01']},
    cauldrons=[['poison-red-7-02', 'poison-red-4-01'],
        ['poison-blue-7-01', 'poison-blue-2-01', 'poison-toxic-4-02'],
        ['poison-toxic-4-03']], current_turn='p0')
views['playing'] = Game.get_public_view(state, 'p0')
views['waiting'] = Game.get_public_view(state, 'p2')
views['spectator'] = Game.get_public_view(state, 'visitor')
state['current_turn'] = 'p1'
views['long_waiting'] = Game.get_public_view(state, 'p0')
rig_state(state, hands={'p0': ['poison-toxic-4-01']},
    cauldrons=[['poison-red-1-01', 'poison-red-1-02', 'poison-red-1-03',
        'poison-red-2-01', 'poison-red-2-02', 'poison-red-2-03',
        'poison-red-4-01'], [], []], current_turn='p0')
views['dense'] = Game.get_public_view(state, 'p0')

state = Game.init_game({'seed': 'compact-review'}, make_players(6))
for index, name in enumerate(names):
    state['player_meta']['p' + str(index)]['name'] = name
while state['phase'] == 'playing':
    actor = state['current_turn']
    error = Game.apply_action(state, actor, Game.bot_move(state, actor))[1]
    assert not error, error
views['review'] = Game.get_public_view(state, 'p0')
Game.apply_action(state, 'p0', {'type': 'next_round'})
views['ready'] = Game.get_public_view(state, 'p0')
while state['phase'] != 'game_over':
    actor = state['current_turn'] if state['phase'] == 'playing' else next(
        player for player in state['turn_order'] if player not in state['next_round_ready'])
    error = Game.apply_action(state, actor, Game.bot_move(state, actor))[1]
    assert not error, error
views['final'] = Game.get_public_view(state, 'p0')
print(json.dumps(views))
`], { encoding: 'utf8' }));

async function render(page, key) {
  await page.evaluate(view => {
    clearPoisonState();
    renderPoisonGameState({ game_type: 'poison', view });
    window.scrollTo(0, 0);
  }, views[key]);
}

async function layout(page, label) {
  const issues = await page.evaluate(() => {
    const bad = [];
    for (const element of document.querySelectorAll('#poisonPanel *, #poisonHeaderActions *, #poisonHelpModal:not(.hidden) *, #poisonExplainModal:not(.hidden) *')) {
      const bounds = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (!bounds.width || !bounds.height) continue;
      if (element.closest('details:not([open])') && !element.closest('summary')) continue;
      if (bounds.left < -1 || bounds.right > innerWidth + 1) bad.push(`viewport: ${element.className}`);
      if (element.clientWidth && element.scrollWidth > element.clientWidth + 1
          && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push(`content: ${element.className}`);
    }
    for (const selector of ['.poison-panel', '.poison-players', '.poison-cauldrons', '.poison-hand', '.poison-player-heading', '.poison-player-stats', '.poison-summary-players']) {
      for (const container of document.querySelectorAll(selector)) {
        const children = [...container.children].filter(element => getComputedStyle(element).position !== 'fixed');
        const boxes = children.map(element => element.getBoundingClientRect()).filter(bounds => bounds.width && bounds.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            if (Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left) > 2
                && Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top) > 2) bad.push(`overlap: ${selector}`);
          }
        }
      }
    }
    const reconnect = document.getElementById('gameReconnectBtn').getBoundingClientRect();
    const help = document.getElementById('poisonHelpBtn').getBoundingClientRect();
    if (Math.abs(reconnect.top + reconnect.height / 2 - help.top - help.height / 2) > 3) bad.push('Help/Reconnect wrapping');
    return { horizontalScroll: document.documentElement.scrollWidth > innerWidth, bad };
  });
  if (issues.horizontalScroll || issues.bad.length) await page.screenshot({ path: `${output}/failure-${label}.png`, fullPage: true });
  assert.deepEqual(issues, { horizontalScroll: false, bad: [] }, label);
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const errors = [];
  try {
    for (const width of [320, 390, 1024, 1440]) {
      const mobile = width < 720;
      const context = await browser.newContext({ viewport: { width, height: width === 320 ? 568 : mobile ? 844 : 900 }, hasTouch: mobile });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.goto(base);
      await page.waitForFunction(() => typeof ensureGameAssets === 'function');
      assert.equal(await page.locator('#poisonPanel').evaluate(element => element.children.length), 0);
      await page.evaluate(async () => {
        await ensureGameAssets('poison');
        currentGameType = 'poison';
        setGamePanelVisibility('poison');
        setRoomControlsCollapsed(true);
        window.poisonTestActions = [];
        sendAction = action => poisonTestActions.push(action);
      });
      await page.evaluate(() => ensureGameAssets('poison'));
      assert.equal(await page.locator('script[src*="/poison.js"]').count(), 1);
      const styleGroups = await page.evaluate(() => [...getGameStyleSlots()]
        .filter(([name]) => name.startsWith('obg-game-poison-'))
        .map(([, group]) => group.cssRules.length));
      assert.equal(styleGroups.length, 2);
      assert(styleGroups.every(count => count > 0), 'both original style slots are populated');

      for (const key of Object.keys(views)) {
        await render(page, key);
        await layout(page, `${width}-${key}`);
        if (['opening4', 'playing', 'review', 'final'].includes(key)) {
          await page.screenshot({ path: `${output}/${width}-${key}.png`, fullPage: true });
        }
      }

      await render(page, 'opening4');
      if (mobile) {
        const compact = await page.evaluate(() => ({
          players: document.querySelector('.poison-player-section').getBoundingClientRect().height,
          board: document.querySelector('.poison-board').getBoundingClientRect().height,
          cards: [...document.querySelectorAll('.poison-hand-card')].every(element => {
            const bounds = element.getBoundingClientRect();
            return bounds.width >= 44 && bounds.height >= 44;
          }),
        }));
        assert(compact.players < 180 && compact.board < 180 && compact.cards, JSON.stringify(compact));
      }
      assert.equal(await page.locator('.poison-activity').getAttribute('open'), null);
      await page.locator('.poison-activity summary').click();
      assert.equal(await page.locator('#poisonLog').isVisible(), true);
      await layout(page, `${width}-activity`);
      await page.locator('.poison-activity summary').click();

      async function activate(selector) {
        const target = page.locator(selector).first();
        if (mobile) await target.tap();
        else await target.click();
      }

      await render(page, 'playing');
      const redCard = '.poison-hand-card[data-poison-card-id="poison-red-2-01"]';
      await activate(redCard);
      assert.equal(await page.locator('.poison-cauldron.is-legal').count(), 1);
      assert.match(await page.locator('.poison-cauldron-preview').first().textContent(), /13\/13 · At limit/);
      await activate(redCard);
      assert.equal(await page.locator('.poison-hand-card.is-selected').count(), 0);
      await activate('.poison-hand-card[data-poison-card-id="poison-toxic-4-01"]');
      assert.equal(await page.locator('.poison-cauldron.is-legal').count(), 3);
      assert.equal(await page.locator('.poison-cauldron.will-overflow').count(), 2);
      await layout(page, `${width}-selected`);
      await page.screenshot({ path: `${output}/${width}-selected.png`, fullPage: true });
      assert.equal(await page.locator('#poisonTooltip').isVisible(), false, 'action buttons do not show tooltips');
      await activate('#poisonHandHeading');
      assert.equal(await page.locator('.poison-hand-card.is-selected').count(), 0);

      await page.locator(redCard).focus();
      const beforeScroll = await page.evaluate(() => scrollY);
      await page.keyboard.press('Enter');
      assert.equal(await page.locator(redCard).evaluate(element => element === document.activeElement), true);
      assert(Math.abs(await page.evaluate(() => scrollY) - beforeScroll) < 2, 'selection preserves scroll and keyboard focus');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.poison-hand-card.is-selected').count(), 0);
      await page.locator(redCard).focus();
      await page.keyboard.press('Space');
      await page.locator('.poison-cauldron.is-legal').focus();
      await page.keyboard.press('Enter');
      assert.deepEqual(await page.evaluate(() => poisonTestActions.pop()), { type: 'play_card', card_id: 'poison-red-2-01', cauldron_index: 0 });

      await render(page, 'playing');
      await activate('.poison-player-heading strong');
      assert.match(await page.locator('#poisonTooltip').textContent(), /Alex/);
      await activate('.poison-player-stats span:nth-child(2)');
      assert.match(await page.locator('#poisonTooltip').textContent(), /captured face-down/);
      if (width === 390) {
        await page.waitForFunction(() => document.getElementById('poisonTooltip').classList.contains('hidden'), null, { timeout: 4000 });
      }
      if (!mobile) {
        await page.locator('.poison-player-stats span:nth-child(3)').first().hover();
        assert.match(await page.locator('#poisonTooltip').textContent(), /total penalty/);
      }
      await page.keyboard.press('Escape');

      await activate('#poisonHelpBtn');
      assert.equal(await page.locator('#poisonHelpModal').isVisible(), true);
      await layout(page, `${width}-help`);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#poisonHelpModal').isVisible(), false);
      if (mobile) {
        const session = await context.newCDPSession(page);
        const touchCard = page.locator(redCard);
        await touchCard.scrollIntoViewIfNeeded();
        const cardBounds = await touchCard.boundingBox();
        const touchX = cardBounds.x + cardBounds.width / 2;
        const touchY = cardBounds.y + cardBounds.height / 2;
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchX, y: touchY }] });
        for (const distance of [15, 35, 60]) {
          await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchX, y: touchY - distance }] });
        }
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.equal(await page.locator('.poison-hand-card.is-selected').count(), 0, 'scrolling does not select a card');
        await activate('#poisonExplainBtn');
        const scrollCauldron = page.locator('.poison-cauldron').first();
        await scrollCauldron.scrollIntoViewIfNeeded();
        const scrollBounds = await scrollCauldron.boundingBox();
        const scrollX = scrollBounds.x + scrollBounds.width / 2;
        const scrollY = scrollBounds.y + scrollBounds.height / 2;
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: scrollX, y: scrollY }] });
        for (const distance of [15, 35, 60]) {
          await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: scrollX, y: scrollY - distance }] });
        }
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.equal(await page.locator('#poisonExplainModal').isVisible(), false, 'scrolling does not open an explanation');
        assert.equal(await page.locator('body').evaluate(element => element.classList.contains('poison-explain-mode')), true);
        await page.keyboard.press('Escape');
        await session.detach();
      }
      await activate('#poisonExplainBtn');
      const disabledCauldron = page.locator('.poison-cauldron').first();
      await disabledCauldron.scrollIntoViewIfNeeded();
      const disabledBounds = await disabledCauldron.boundingBox();
      if (mobile) await page.touchscreen.tap(disabledBounds.x + disabledBounds.width / 2, disabledBounds.y + disabledBounds.height / 2);
      else await page.mouse.click(disabledBounds.x + disabledBounds.width / 2, disabledBounds.y + disabledBounds.height / 2);
      assert.equal(await page.locator('#poisonExplainModal').isVisible(), true, 'disabled cauldrons remain explainable');
      assert.equal(await page.locator('body').evaluate(element => element.classList.contains('poison-explain-mode')), false);
      assert.equal(await page.evaluate(() => poisonTestActions.length), 0);
      await page.keyboard.press('Escape');
      await activate('#poisonHelpBtn');
      await activate('#poisonHelpCloseBtn');
      assert.equal(await page.locator('#poisonHelpModal').isVisible(), false, 'closing Help works after Explain');

      await render(page, 'waiting');
      assert.equal(await page.locator('.poison-hand-card:not(:disabled), .poison-cauldron:not(:disabled)').count(), 0);
      await render(page, 'review');
      assert.equal(await page.locator('.poison-hand-section').isVisible(), false);
      assert.equal(await page.locator('.poison-player-section').isVisible(), false);
      assert(await page.locator('#poisonSummary').evaluate(element => element.getBoundingClientRect().top
        < document.querySelector('.poison-board').getBoundingClientRect().top));
      await activate('#poisonNextRoundBtn');
      assert.deepEqual(await page.evaluate(() => poisonTestActions.pop()), { type: 'next_round' });
      await render(page, 'ready');
      assert.equal(await page.locator('#poisonNextRoundBtn').isDisabled(), true);
      assert.match(await page.locator('#poisonNextRoundBtn').textContent(), /Ready/);
      await render(page, 'final');
      await activate('#poisonPlayAgainBtn');
      assert.deepEqual(await page.evaluate(() => poisonTestActions.pop()), { type: 'play_again' });
      await render(page, 'playing');
      await activate('#poisonExplainBtn');
      await page.evaluate(() => { currentGameType = 'cabo'; setGamePanelVisibility('cabo'); });
      assert.equal(await page.locator('#poisonPanel').isVisible(), false);
      assert.equal(await page.locator('#poisonTooltip').isVisible(), false);
      assert.equal(await page.locator('body').evaluate(element => element.classList.contains('poison-explain-mode')), false);
      await context.close();
      console.log(`${width}px: layouts, compact spacing, cards, tooltips, Help/Explain, and review passed`);
    }
    assert.deepEqual(errors, [], 'browser errors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
