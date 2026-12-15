const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8778';
const output = 'tmp/balatro-ui';
const widths = [320, 390, 1024, 1440];
const fixture = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json
from game.balatro import BalatroGame, JOKERS, score_hand
state = BalatroGame.init_game({'deck': 'blue'}, [{'player_id': 'owner', 'name': 'Calvin — a deliberately long player name'}])
BalatroGame.apply_action(state, 'owner', {'type': 'start_blind'})
state.update({'blind': 2, 'boss': 'psychic', 'target': 600, 'money': 35})
state['jokers'] = [{'id': key, 'counter': 3} for key in ['joker', 'blackboard', 'fibonacci', 'abstract', 'bus']]
state['hand'] = ['S14', 'H14', 'D14', 'C13', 'H13', 'D11', 'C10', 'S2']
state['last_hand'] = score_hand(state, state['hand'][:5])
state['shop'] = [{'kind': 'joker', 'id': 'greedy', 'cost': 5}, {'kind': 'joker', 'id': 'half', 'cost': 5}, {'kind': 'planet', 'id': 'straight_flush', 'cost': 3}]
state['history'] = [{'ante': 1, 'blind': 2, 'boss': 'psychic', 'score': 850, 'target': 600, 'success': True, 'payout': {'blind': 5, 'hands': 2, 'interest': 5, 'total': 12}}]
state['round_score'] = 850
state['total_score'] = 275091
state['best_hand'] = 232561
print(json.dumps(BalatroGame.get_public_view(state, 'owner')))
`], { encoding: 'utf8' }));

async function layout(page, label) {
  const issues = await page.evaluate(() => {
    const bad = [];
    for (const node of document.querySelectorAll('#balatroPanel *, .game-panel > .panel-header *, dialog[open].obg-help-dialog *')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('.hidden, dialog:not([open])')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`${node.id || node.className}: outside viewport`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push(`${node.id || node.className}: content overflow`);
    }
    for (const selector of ['.balatro-hand', '.balatro-jokers', '.balatro-offers', '.balatro-stats', '.balatro-play-controls']) {
      const boxes = [...document.querySelector(selector).children].map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
      for (let first = 0; first < boxes.length; first += 1) {
        for (let second = first + 1; second < boxes.length; second += 1) {
          const left = boxes[first], right = boxes[second];
          if (Math.min(left.right, right.right) - Math.max(left.left, right.left) > 1 && Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top) > 1) bad.push(`${selector}: overlap`);
        }
      }
    }
    const centers = ['gameReconnectBtn', 'balatroHelpBtn'].map(id => document.getElementById(id).getBoundingClientRect()).filter(box => box.width && box.height).map(box => box.top + box.height / 2);
    if (Math.max(...centers) - Math.min(...centers) > 3) bad.push('Help/Reconnect not on one line');
    return { pageOverflow: document.documentElement.scrollWidth > innerWidth, bad };
  });
  if (issues.pageOverflow || issues.bad.length) await page.screenshot({ path: `${output}/failure-${label}.png`, fullPage: true });
  assert.deepEqual(issues, { pageOverflow: false, bad: [] }, label);
}

async function phase(page, expected) {
  await page.waitForFunction(expected => lastGameStatePayload?.game_type === 'balatro' && lastGameStatePayload.view.phase === expected, expected);
}

async function dialogLayout(page) {
  assert.equal(await page.locator('dialog[open]').evaluate(dialog => {
    const head = dialog.querySelector('.obg-help-head');
    const buttons = [...head.querySelectorAll('button')].map(node => node.getBoundingClientRect());
    if (buttons.some(box => Math.abs(box.top - buttons[0].top) > 2)) return false;
    for (let index = 1; index < buttons.length; index += 1) if (buttons[index].left < buttons[index - 1].right) return false;
    const body = dialog.querySelector('.obg-help-body');
    const top = head.getBoundingClientRect().top;
    const tabs = dialog.querySelector('.obg-help-tabs');
    const tabsTop = tabs?.getBoundingClientRect().top;
    body.scrollTop = body.scrollHeight;
    const stable = Math.abs(head.getBoundingClientRect().top - top) < 1 && (!tabs || Math.abs(tabs.getBoundingClientRect().top - tabsTop) < 1);
    body.scrollTop = 0;
    return stable;
  }), true);
}

async function scene(page, name, overrides = {}) {
  await page.evaluate(({ fixture, name, overrides }) => {
    const view = { ...structuredClone(fixture), ...overrides };
    view.phase = name;
    view.player_id = playerId;
    view.you = playerId;
    view.players = { [playerId]: fixture.players.owner };
    view.is_owner = overrides.is_owner ?? true;
    view.legal_actions = overrides.legal_actions ?? (name === 'blind_select' ? ['start_blind'] : name === 'play' ? ['play', 'discard', 'sell', 'move_joker'] : name === 'shop' ? ['buy', 'reroll', 'leave_shop', 'sell', 'move_joker'] : name === 'round_review' ? ['next_round'] : name === 'end_review' ? ['confirm_end'] : ['play_again']);
    renderBalatroGameState({ game_type: 'balatro', room_id: roomId, view });
    window.scrollTo(0, 0);
  }, { fixture, name, overrides });
  await page.mouse.move(1, 1);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function bilingualShop(page, width) {
  const offers = [
    ...Object.entries(fixture.catalog.jokers).map(([id, data]) => ({ kind: 'joker', id, cost: data.cost })),
    ...Object.keys(fixture.catalog.hands).map(id => ({ kind: 'planet', id, cost: 3 }))
  ];
  for (let offset = 0; offset < offers.length; offset += 3) {
    const shop = offers.slice(offset, offset + 3);
    const levels = Object.fromEntries(Object.keys(fixture.levels).map(id => [id, 3]));
    await scene(page, 'shop', { jokers: [], shop, levels });
    for (const [slot, offer] of shop.entries()) {
      const card = page.locator('.balatro-offer').nth(slot);
      const data = fixture.catalog[offer.kind === 'joker' ? 'jokers' : 'hands'][offer.id];
      const chinese = card.locator('small[lang="zh-CN"]');
      const english = card.locator('small[lang="en"]');
      assert.equal(await chinese.isVisible(), true);
      assert.equal(await english.isVisible(), true);
      assert.equal(await chinese.textContent(), offer.kind === 'joker' ? data.text_zh : `${data.zh}：基础筹码 +${data.chip_gain}，倍率 +${data.mult_gain}。等级 3 → 4。`);
      assert.equal(await english.textContent(), offer.kind === 'joker' ? data.en : `${data.name}: +${data.chip_gain} Chips, +${data.mult_gain} Mult. Level 3 → 4.`);
    }
    await layout(page, `bilingual-shop-${offset}-${width}`);
    await page.screenshot({ path: `${output}/bilingual-shop-${offset}-${width}.png`, fullPage: true });
  }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  try {
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    assert.equal(await page.locator('#balatroPanel').evaluate(node => node.children.length), 0);
    assert.equal(await page.locator('script[src*="/balatro.js"]').count(), 0);
    await page.evaluate(() => {
      window.balatroSystemErrors = [];
      socket.on('system:error', data => window.balatroSystemErrors.push(data.message));
      socket.emit('room:create', { name: 'Balatro browser QA', game_type: 'balatro' });
    });
    await page.waitForFunction(() => roomSessionReady && currentGameType === 'balatro' && isGameAssetsLoaded('balatro'));
    const credentials = await page.evaluate(() => ({ room_id: roomId, ...getRoomAuth(roomId) }));
    await page.locator('#balatroLobby').waitFor({ state: 'visible' });
    await page.evaluate(() => setRoomControlsCollapsed(false));
    await page.locator('#balatroDeck').selectOption('blue');
    await page.locator('#startBtn').click();
    await phase(page, 'blind_select');
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.config.deck), 'blue');
    assert.equal(await page.locator('#balatroConfigBox').isVisible(), false);
    await page.evaluate(() => setRoomControlsCollapsed(true));
    assert.equal(await page.locator('#balatroJokerEmpty strong').textContent(), 'No Jokers owned');
    assert.match(await page.locator('#balatroJokerEmptyHint').textContent(), /Clear a blind/);
    assert.equal(await page.locator('#balatroJokerOrder').isVisible(), false);
    assert.equal(await page.locator('#balatroJokers').isVisible(), false);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      await layout(page, `blind-${width}`);
    }
    await page.locator('#balatroBlindControls button').click();
    await phase(page, 'play');
    const before = await page.evaluate(() => ({ hands: lastGameStatePayload.view.hands_left, deck: lastGameStatePayload.view.deck_count, hand: lastGameStatePayload.view.hand }));
    await page.locator('.balatro-card').first().click();
    await page.waitForFunction(() => document.getElementById('balatroPreview').textContent.includes(' = '));
    await page.locator('#balatroPlayBtn').click();
    await page.waitForFunction(hands => lastGameStatePayload.view.hands_left === hands - 1, before.hands);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.deck_count), before.deck - 1);
    await page.reload();
    await page.waitForFunction(() => roomSessionReady && currentGameType === 'balatro' && isGameAssetsLoaded('balatro') && lastGameStatePayload?.view.phase === 'play');
    await page.evaluate(() => {
      window.balatroSystemErrors = [];
      socket.on('system:error', data => window.balatroSystemErrors.push(data.message));
    });
    await page.evaluate(() => setRoomControlsCollapsed(true));
    assert.equal(await page.locator('.balatro-card').count(), 8);
    await page.locator('.balatro-card').first().click();
    await page.locator('#balatroDiscardBtn').click();
    await page.waitForFunction(() => lastGameStatePayload.view.discards_left === 2);

    await page.evaluate(() => {
      window.balatroCaptured = [];
      const original = socket.emit.bind(socket);
      socket.balatroOriginalEmit = original;
      socket.emit = (event, data, ...rest) => {
        if (event === 'game:action') { window.balatroCaptured.push(data.action); return socket; }
        return original(event, data, ...rest);
      };
    });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      await bilingualShop(page, width);
      for (const name of ['play', 'shop', 'round_review', 'end_review']) {
        await scene(page, name, { jokers: [] });
        assert.equal(await page.locator('#balatroJokerEmpty').isVisible(), true);
        assert.equal(await page.locator('#balatroJokerOrder').isVisible(), false);
        assert.equal(await page.locator('.balatro-joker').count(), 0);
        assert.equal(await page.locator('#balatroPanel').getByText('Your next combination starts in the shop').count(), 0);
        if (name === 'shop') {
          assert.match(await page.locator('#balatroJokerEmptyHint').textContent(), /Choose a Joker below/);
          assert.equal(await page.locator('.balatro-offer').count(), 3);
        } else if (name === 'round_review') {
          assert.equal(await page.locator('#balatroReview button').textContent(), 'Open Shop →');
        } else if (name === 'end_review') {
          assert.match(await page.locator('#balatroJokerEmptyHint').textContent(), /run ended/);
        }
        await layout(page, `empty-${name}-${width}`);
        await page.screenshot({ path: `${output}/empty-${name}-${width}.png`, fullPage: true });
      }
      for (const name of ['play', 'shop', 'round_review', 'end_review']) {
        await scene(page, name);
        assert.equal(await page.locator('#balatroJokerEmpty').isVisible(), false);
        assert.equal(await page.locator('#balatroJokerOrder').isVisible(), true);
        await layout(page, `${name}-${width}`);
        await page.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true });
      }
      await page.locator('#balatroHelpBtn').click();
      await page.locator('dialog.obg-help-dialog[open]').waitFor();
      for (const language of ['zh', 'en']) {
        await page.locator(`dialog[open] [data-obg-help-lang="${language}"]`).click();
        for (const section of ['__basic', 'flow', 'scoring', 'economy', 'catalog', 'bosses', 'edition']) {
          await page.locator(`dialog[open] [data-obg-help-tab="${section}"]`).click();
          await layout(page, `help-${language}-${section}-${width}`);
          await dialogLayout(page);
          if (section === 'scoring') assert.equal(await page.locator('dialog[open] .balatro-help-table tbody tr').count(), 9);
          if (section === 'catalog') assert.equal(await page.locator('dialog[open] .balatro-help-effects dt').count(), 24);
          if (section === 'bosses') assert.equal(await page.locator('dialog[open] .balatro-help-effects dt').count(), 9);
          assert.equal(await page.locator('dialog[open] .obg-help-tabs').evaluate(node => node.scrollHeight > node.clientHeight + 1), false);
          if (['flow', 'scoring', 'catalog'].includes(section)) await page.screenshot({ path: `${output}/help-${language}-${section}-${width}.png`, fullPage: true });
        }
      }
      await page.screenshot({ path: `${output}/help-${width}.png`, fullPage: true });
      await page.keyboard.press('Escape');
      for (const name of ['blind_select', 'play', 'shop', 'round_review', 'end_review', 'game_over']) {
        await scene(page, name, { round_score: 0 });
        const beforeHint = await page.evaluate(() => window.balatroCaptured.length);
        await page.locator('#balatroHintBtn').click();
        await page.locator('dialog.obg-hint-dialog[open]').waitFor();
        assert.equal(await page.locator('#balatroHintBtn').getAttribute('aria-expanded'), 'true');
        for (const language of ['zh', 'en']) {
          await page.locator(`dialog[open] [data-obg-help-lang="${language}"]`).click();
          const body = page.locator('dialog[open] .obg-help-body');
          assert.equal(await body.getAttribute('lang'), language === 'zh' ? 'zh-CN' : 'en');
          assert((await body.textContent()).length > 4);
          await layout(page, `hint-${language}-${name}-${width}`);
          await dialogLayout(page);
          if (['play', 'shop'].includes(name)) await page.screenshot({ path: `${output}/hint-${language}-${name}-${width}.png`, fullPage: true });
        }
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.getElementById('balatroHintBtn').getAttribute('aria-expanded') === 'false');
        assert.equal(await page.locator('#balatroHintBtn').getAttribute('aria-expanded'), 'false');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'balatroHintBtn');
        assert.equal(await page.evaluate(() => window.balatroCaptured.length), beforeHint);
      }
    }
    await scene(page, 'play', { boss: 'club' });
    await page.locator('.balatro-card').first().click();
    await page.locator('#balatroHintBtn').click();
    assert.match(await page.locator('dialog.obg-hint-dialog[open] .obg-help-body').textContent(), /Your selection|当前选择/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.balatro-card.balatro-selected').count(), 1);
    await scene(page, 'play');
    await page.locator('#balatroExplainBtn').evaluate(node => node.click());
    await page.locator('#balatroHintBtn').click();
    await page.locator('dialog.obg-hint-dialog[open]').waitFor();
    assert.equal(await page.locator('#balatroExplainBtn').getAttribute('aria-pressed'), 'false');
    await scene(page, 'shop');
    assert.match(await page.locator('dialog.obg-hint-dialog[open] .obg-help-body').textContent(), /build|组合/);
    await page.locator('dialog.obg-hint-dialog[open] .obg-help-close').click();
    await scene(page, 'play', { is_owner: false, hand: [], legal_actions: [] });
    await page.locator('#balatroHintBtn').click();
    assert.match(await page.locator('dialog.obg-hint-dialog[open] .obg-help-body').textContent(), /spectating|观战/);
    await page.keyboard.press('Escape');
    await scene(page, 'round_review', { jokers: [] });
    await page.locator('#balatroReview button').click();
    assert.deepEqual(await page.evaluate(() => window.balatroCaptured.at(-1)), { type: 'next_round' });
    await scene(page, 'shop', { jokers: [] });
    await page.locator('.balatro-offer').first().click();
    await page.locator('#balatroShopConfirm button').first().click();
    assert.deepEqual(await page.evaluate(() => window.balatroCaptured.at(-1)), { type: 'buy', slot: 0 });
    await scene(page, 'shop', { jokers: [{ id: 'greedy', counter: 0 }], shop: [null, ...fixture.shop.slice(1)] });
    assert.equal(await page.locator('#balatroJokerEmpty').isVisible(), false);
    assert.equal(await page.locator('.balatro-joker').count(), 1);
    assert.match(await page.locator('.balatro-joker').textContent(), /Greedy Joker/);
    assert.equal(await page.locator('#balatroJokerCount').textContent(), '1 / 5');
    await page.locator('.balatro-joker').click();
    await page.locator('#balatroJokerConfirm button').filter({ hasText: 'Sell' }).click();
    assert.deepEqual(await page.evaluate(() => window.balatroCaptured.at(-1)), { type: 'sell', slot: 0 });
    await scene(page, 'shop', { jokers: [] });
    assert.equal(await page.locator('#balatroJokerEmpty').isVisible(), true);
    assert.equal(await page.locator('#balatroJokerCount').textContent(), '0 / 5');
    assert.equal(await page.locator('#balatroJokerOrder').isVisible(), false);
    await page.locator('#balatroExplainBtn').evaluate(node => node.click());
    await page.locator('#balatroJokerEmpty').click();
    await page.locator('dialog.obg-help-dialog[open]').waitFor();
    assert.match(await page.locator('dialog[open] .obg-explain-text').textContent(), /not a poker-hand preview|不是扑克牌型预览/);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { window.balatroCaptured = []; });
    await scene(page, 'play');
    await page.locator('.balatro-card').first().click();
    assert.equal(await page.locator('#balatroPlayBtn').isDisabled(), true);
    await page.locator('#balatroSortSuitBtn').click();
    assert.equal(await page.locator('.balatro-card.balatro-selected').count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.balatro-card.balatro-selected').count(), 0);
    await page.locator('#balatroExplainBtn').evaluate(node => node.click());
    await page.locator('#balatroPlayBtn').dispatchEvent('pointerdown', { clientX: 0, clientY: 0 });
    const disabled = await page.locator('#balatroPlayBtn').boundingBox();
    await page.mouse.click(disabled.x + disabled.width / 2, disabled.y + disabled.height / 2);
    await page.locator('dialog.obg-help-dialog[open]').waitFor();
    assert.equal(await page.evaluate(() => window.balatroCaptured.length), 0);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 390, height: 1000 });
    await scene(page, 'play');
    const money = await page.locator('#balatroMoney').boundingBox();
    await page.touchscreen.tap(money.x + money.width / 2, money.y + money.height / 2);
    await page.locator('#balatroTooltip').waitFor({ state: 'visible' });
    await page.locator('#balatroTooltip').waitFor({ state: 'hidden', timeout: 4500 });
    await page.locator('.balatro-card').first().dispatchEvent('pointerdown', { pointerType: 'touch', clientX: 50, clientY: 500 });
    await page.locator('.balatro-card').first().dispatchEvent('pointermove', { pointerType: 'touch', clientX: 50, clientY: 400 });
    await page.locator('.balatro-card').first().dispatchEvent('pointerup', { pointerType: 'touch', clientX: 50, clientY: 400 });
    await page.locator('.balatro-card').first().dispatchEvent('click');
    assert.equal(await page.locator('.balatro-card.balatro-selected').count(), 0);
    await page.locator('.balatro-joker').first().click();
    await page.locator('#balatroJokerConfirm').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#balatroTooltip').isVisible(), false);
    await page.screenshot({ path: `${output}/joker-confirm-390.png`, fullPage: true });
    await layout(page, 'joker-confirm-390');
    await page.locator('#balatroJokerConfirm button').filter({ hasText: 'Move →' }).click();
    assert.deepEqual(await page.evaluate(() => window.balatroCaptured.at(-1)), { type: 'move_joker', slot: 0, direction: 1 });
    await scene(page, 'shop');
    await page.locator('.balatro-offer').first().click();
    assert.equal(await page.locator('#balatroTooltip').isVisible(), false);
    assert.equal(await page.locator('#balatroShopConfirm button').first().isDisabled(), true);
    await page.locator('.balatro-offer').nth(2).click();
    await layout(page, 'buy-confirm-390');
    await page.locator('#balatroShopConfirm button').first().click();
    assert.deepEqual(await page.evaluate(() => window.balatroCaptured.at(-1)), { type: 'buy', slot: 2 });
    await page.evaluate(() => { window.balatroCaptured = []; });
    await scene(page, 'shop');
    await page.locator('.balatro-offer').nth(2).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#balatroShopConfirm').isVisible(), false);
    for (const slot of [0, 2]) {
      const offer = fixture.shop[slot];
      const data = fixture.catalog[offer.kind === 'joker' ? 'jokers' : 'hands'][offer.id];
      for (const language of ['zh', 'en']) {
        await page.locator('#balatroHelpBtn').click();
        await page.locator(`dialog[open] [data-obg-help-lang="${language}"]`).click();
        await page.keyboard.press('Escape');
        await page.locator('#balatroExplainBtn').evaluate(node => node.click());
        await page.locator('.balatro-offer').nth(slot).click();
        await page.locator('dialog.obg-help-dialog[open]').waitFor();
        const text = await page.locator('dialog[open] .obg-explain-text').textContent();
        assert(text.includes(offer.kind === 'joker' ? data[language === 'zh' ? 'text_zh' : 'en'] : data[language === 'zh' ? 'zh' : 'name']));
        assert(text.includes(language === 'zh' ? `价格 ${offer.cost} 元` : `Costs $${offer.cost}`));
        assert.deepEqual(await page.evaluate(() => window.balatroCaptured), []);
        await page.keyboard.press('Escape');
      }
    }
    await scene(page, 'end_review');
    await page.locator('#balatroReview button').click();
    assert.deepEqual(await page.evaluate(() => window.balatroCaptured.at(-1)), { type: 'confirm_end' });
    await scene(page, 'game_over');
    await page.locator('#balatroReview button').click();
    assert.deepEqual(await page.evaluate(() => window.balatroCaptured.at(-1)), { type: 'play_again' });
    await page.evaluate(() => { window.balatroCaptured = []; });
    await scene(page, 'play');
    await page.locator('#balatroHelpBtn').click();
    await page.locator('dialog.obg-help-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.evaluate(() => { socket.emit = socket.balatroOriginalEmit; });
    await page.locator('#balatroHintBtn').click();
    await page.evaluate(() => socket.emit('room:create', { name: 'Balatro switch QA', game_type: 'cabo' }));
    await page.waitForFunction(() => currentGameType === 'cabo' && isGameAssetsLoaded('cabo'));
    assert.equal(await page.locator('#balatroPanel').isVisible(), false);
    assert.equal(await page.locator('#balatroConfigBox').isVisible(), false);
    assert.equal(await page.locator('#balatroHeaderActions').isVisible(), false);
    assert.equal(await page.locator('dialog.obg-hint-dialog[open]').count(), 0);
    await page.evaluate(credentials => socket.emit('room:reconnect', credentials), credentials);
    await page.waitForFunction(room => roomSessionReady && roomId === room && currentGameType === 'balatro' && lastGameStatePayload?.view.phase === 'play', credentials.room_id);
    await page.evaluate(() => setRoomControlsCollapsed(true));
    for (let turn = 0; turn < 6; turn += 1) {
      const current = await page.evaluate(() => ({ phase: lastGameStatePayload.view.phase, hands: lastGameStatePayload.view.hands_left }));
      if (current.phase !== 'play') break;
      const cards = await page.evaluate(() => lastGameStatePayload.view.hand.slice(0, 5));
      await page.evaluate(cards => socket.emit('game:action', { action: { type: 'play', cards } }), cards);
      await page.waitForFunction(hands => lastGameStatePayload.view.hands_left < hands, current.hands);
    }
    const ending = await page.evaluate(() => lastGameStatePayload.view.phase);
    assert(['round_review', 'end_review'].includes(ending));
    if (ending === 'end_review') {
      assert.equal(await page.locator('#balatroReview button').textContent(), 'Confirm Result');
      await page.locator('#balatroReview button').click();
      await phase(page, 'game_over');
      await page.locator('#balatroReview button').click();
      await phase(page, 'blind_select');
    } else {
      await page.locator('#balatroReview button').click();
      await phase(page, 'shop');
      await page.locator('#balatroShopControls button').last().click();
      await phase(page, 'blind_select');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(await page.evaluate(() => window.balatroSystemErrors), []);
    console.log('Balatro browser QA passed: 320/390/1024/1440, bilingual Help and all Hint phases, pinned tabs, focus return, selection retention, spectator privacy, no auto-actions, 24 Joker + 9 Planet shop effects, live play/discard/reconnect, Explain, touch, reorder and settlement.');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
