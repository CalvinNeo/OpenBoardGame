const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8806';
const output = process.env.MODERN_ART_UI_OUTPUT || 'tmp/modern-art-ui';
const widths = [320, 390, 1024, 1440];
const fixtures = JSON.parse(execFileSync('python3', ['tests/modern_art_ui_fixtures.py'], { encoding: 'utf8' }));

async function showFixture(page, room, label) {
  await page.evaluate(({ room, view }) => renderModernArtGameState({ room_id: room, game_type: 'modern_art', view }), { room, view: fixtures[label] });
}

async function checkMarketPrice(page, name, bonuses, price) {
  const artist = page.locator('#modernArtMarket').getByRole('group', { name });
  const history = artist.locator('.ma-market-history');
  const current = artist.locator('.ma-market-current');
  assert.deepEqual(await history.locator('span').allTextContents(), bonuses);
  assert.equal(await current.locator('strong').textContent(), `${price}K`);
  const [pastBox, currentBox] = await Promise.all([history.boundingBox(), current.boundingBox()]);
  assert.ok(pastBox.y + pastBox.height <= currentBox.y, `${name}: historical prices sit above the current price`);
  const color = await history.evaluate(node => getComputedStyle(node).color);
  assert.equal(/^rgb\((\d+), \1, \1\)$/.test(color), price === 0, `${name}: only a zero current price grays the history`);
}

async function layout(page, label) {
  await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement?.blur(); });
  const issues = await page.evaluate(() => {
    const bad = [];
    for (const node of document.querySelectorAll('#modernArtPanel *, .game-panel > .panel-header *, dialog[open] *')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('.hidden,svg,dialog:not([open])')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`${node.id || node.className}: outside viewport`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push(`${node.id || node.className}: text overflow`);
    }
    for (const selector of ['.ma-board', '.ma-play', '.ma-status', '.ma-market', '.ma-artist', '.ma-market-stat', '.ma-market-history', '.ma-market-current', '.ma-auction-stage', '.ma-lot', '.ma-auction-controls',
      '.ma-bid-form', '.ma-revealed-bids', '.ma-hand', '.ma-players', '.ma-player-top', '.ma-buttons', '.ma-selection', '.ma-ledger', '.ma-result-total',
      '.game-panel > .panel-header', '.obg-help-head', '.obg-help-tabs', '.obg-help-lang']) {
      const boxes = [...document.querySelectorAll(`${selector} > *`)].map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
      for (let first = 0; first < boxes.length; first += 1) for (let second = first + 1; second < boxes.length; second += 1) {
        const left = boxes[first], right = boxes[second];
        if (Math.min(left.right, right.right) - Math.max(left.left, right.left) > 1 && Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top) > 1) bad.push(`${selector}: overlap`);
      }
    }
    const header = ['gameReconnectBtn', 'modernArtHintBtn', 'modernArtHelpBtn'].map(id => document.getElementById(id).getBoundingClientRect());
    if (header.some(box => !box.width || !box.height || Math.abs(box.top + box.height / 2 - header[0].top - header[0].height / 2) > 3)) bad.push('Hint/Help/Reconnect must be visible on one line');
    if (header[1].right > header[2].left) bad.push('Hint should be to the left of Help');
    if (header[2].width < 32 || header[2].height < 32) bad.push('Help hit area is too small');
    return { pageOverflow: document.documentElement.scrollWidth > innerWidth, bad };
  });
  await page.screenshot({ path: `${output}/${label}.png`, fullPage: true });
  assert.deepEqual(issues, { pageOverflow: false, bad: [] }, label);
}

async function dialogGeometry(dialog) {
  const issues = await dialog.evaluate(node => {
    const box = node.getBoundingClientRect();
    const head = node.querySelector('.obg-help-head');
    const buttons = [...head.querySelectorAll('button')];
    const tabs = node.querySelector('.obg-help-tabs');
    const body = node.querySelector('.obg-help-body');
    return {
      outside: box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth,
      headerTooTall: head.getBoundingClientRect().height > 42,
      buttonsWrapped: buttons.some(button => Math.abs(button.getBoundingClientRect().top - buttons[0].getBoundingClientRect().top) > 1),
      clipped: [head, tabs, body, ...buttons, ...node.querySelectorAll('.obg-help-tab')].filter(Boolean).some(element => element.scrollWidth > element.clientWidth + 1)
    };
  });
  assert.deepEqual(issues, { outside: false, headerTooTall: false, buttonsWrapped: false, clipped: false });
}

async function helpLayout(page, width) {
  const trigger = page.locator('#modernArtHelpBtn');
  const help = page.locator('dialog[data-obg-help-game="modern_art"][open]');
  await trigger.click();
  assert.equal(await help.locator('[role="tab"]').count(), 5);
  for (const language of ['en', 'zh']) {
    await help.locator(`[data-obg-help-lang="${language}"]`).click();
    const body = help.locator('.obg-help-body');
    assert.equal(await body.getAttribute('lang'), language === 'zh' ? 'zh-CN' : 'en');
    await help.locator('[data-obg-help-tab="__basic"]').click();
    assert.equal(await body.locator('dd').count(), 3);
    assert.match(await body.locator('dd').first().textContent(), /(?:cash \(💰\)|现金\(💰\))/);
    await layout(page, `help-basics-${language}-${width}`);
    await help.locator('[data-obg-help-tab="play"]').click();
    assert.equal(await body.locator('.ma-help-table tbody tr').count(), 3);
    await dialogGeometry(help);
    await help.locator('[data-obg-help-tab="auctions"]').click();
    assert.equal(await body.locator('li').count(), 4);
    await layout(page, `help-auctions-${language}-${width}`);
    await help.locator('[data-obg-help-tab="double"]').click();
    assert.equal(await body.locator('li').count(), 3);
    await dialogGeometry(help);
    await help.locator('[data-obg-help-tab="settlement"]').click();
    assert.match(await body.locator('.ma-help-example').textContent(), /60K/);
    assert.match(await body.textContent(), /Yoko\s*[（(]◆[）)]/);
    await layout(page, `help-scoring-${language}-${width}`);
    await dialogGeometry(help);
  }
  await page.setViewportSize({ width, height: 480 });
  const height = await help.locator('.obg-help-body').evaluate(node => node.scrollHeight - node.clientHeight);
  assert.ok(height > 10, 'the body can scroll with limited vertical space');
  const headBefore = await help.locator('.obg-help-head').boundingBox();
  const tabsBefore = await help.locator('.obg-help-tabs').boundingBox();
  await help.locator('.obg-help-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
  assert.ok(await help.locator('.obg-help-body').evaluate(node => node.scrollTop > 0));
  assert.deepEqual(await help.locator('.obg-help-tabs').boundingBox(), tabsBefore, 'tabs stay fixed above the scrolling help body');
  assert.deepEqual(await help.locator('.obg-help-head').boundingBox(), headBefore, 'language and Close stay fixed above the scrolling help body');
  await help.locator('[data-obg-help-lang="en"]').click();
  assert.equal(await help.locator('[data-obg-help-tab="settlement"]').getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Escape');
  await help.waitFor({ state: 'hidden' });
  assert.equal(await trigger.evaluate(node => node === document.activeElement), true);
  await page.setViewportSize({ width, height: 900 });
}

async function hintLayout(page, room, width) {
  await showFixture(page, room, 'fixed');
  const trigger = page.locator('#modernArtHintBtn');
  const hint = page.locator('dialog[data-obg-hint-game="modern_art"][open]');
  const body = hint.locator('.obg-help-body');
  await trigger.click();
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
  await hint.locator('[data-obg-help-lang="zh"]').click();
  assert.match(await body.textContent(), /10K 买入.*30K/);
  await layout(page, `hint-zh-${width}`);
  await dialogGeometry(hint);
  await hint.locator('[data-obg-help-lang="en"]').click();
  assert.equal(await body.getAttribute('lang'), 'en');
  assert.match(await body.textContent(), /buying at 10K.*30K/);
  await layout(page, `hint-en-${width}`);
  await dialogGeometry(hint);
  await showFixture(page, room, 'sealed-wait');
  assert.match(await body.textContent(), /10K bid is locked/);
  await page.keyboard.press('Escape');
  await hint.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.getElementById('modernArtHintBtn').getAttribute('aria-expanded') === 'false');
  assert.equal(await trigger.evaluate(node => node === document.activeElement), true);
}

async function expandedHand(page, room, width) {
  await showFixture(page, room, 'long-hand');
  const hand = page.locator('#modernArtHand');
  const cards = hand.locator('[data-ma-card]');
  assert.equal(await cards.count(), 22);
  const dimensions = await hand.evaluate(node => ({
    height: node.clientHeight,
    content: node.scrollHeight,
    overflow: getComputedStyle(node).overflowY,
    clipped: [...node.querySelectorAll('[data-ma-card]')].some(card => card.getBoundingClientRect().bottom > node.getBoundingClientRect().bottom + 1)
  }));
  assert.equal(dimensions.clipped, false, `all paintings fit the expanded hand at ${width}px`);
  assert.ok(dimensions.content <= dimensions.height + 1, `no internal hand scroll at ${width}px`);
  assert.ok(!['auto', 'scroll', 'hidden', 'clip'].includes(dimensions.overflow), `hand stays in document flow at ${width}px`);
  assert.equal(await page.locator('#modernArtAuction').isVisible(), false, 'no empty stage between market and hand');
  if (width <= 390) {
    await page.setViewportSize({ width, height: 568 });
    await layout(page, `long-hand-short-${width}`);
    const secondRow = await cards.nth(3).boundingBox();
    const galleries = await page.locator('#modernArtPlayers').boundingBox();
    assert.ok(secondRow.y + secondRow.height <= 568 && secondRow.y < galleries.y, 'two rows of the primary hand fit above the fold on mobile');
    await page.setViewportSize({ width, height: 900 });
  }
  await layout(page, `long-hand-${width}`);
  for (const index of [0, 10, 21]) {
    const card = cards.nth(index);
    await card.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    const beforeTop = await card.evaluate(node => node.getBoundingClientRect().top);
    await card.click();
    const after = await page.evaluate(() => window.scrollY);
    assert.ok(Math.abs(after - before) <= 1, `selecting painting ${index} keeps page position at ${width}px`);
    assert.ok(Math.abs(await card.evaluate(node => node.getBoundingClientRect().top) - beforeTop) <= 1, 'selected painting does not move');
    const proximity = await page.evaluate(() => {
      const controls = document.getElementById('modernArtSelection').getBoundingClientRect();
      const selected = [...document.querySelectorAll('#modernArtHand .ma-selected')].at(-1).getBoundingClientRect();
      return { gap: controls.top - selected.bottom, width: controls.width, cardWidth: selected.width };
    });
    assert.ok(proximity.gap >= 0 && proximity.gap <= 10, 'confirmation follows the selected row without covering paintings');
    assert.ok(proximity.width >= proximity.cardWidth * 2, 'confirmation uses the row width');
    await page.screenshot({ path: `${output}/long-hand-selected-${index}-${width}.png`, fullPage: true });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#modernArtSelection').isVisible(), false);
    assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - before) <= 1, 'deselection keeps page position');
  }
  await cards.nth(8).scrollIntoViewIfNeeded();
  await cards.nth(8).click();
  await page.locator('#modernArtSelection button').filter({ hasText: 'Cancel' }).click();
  assert.equal(await page.locator('#modernArtSelection').isVisible(), false);
  await cards.nth(8).click();
  await page.locator('#modernArtHandSection .ma-caption').click();
  assert.equal(await page.locator('#modernArtSelection').isVisible(), false, 'blank hand space cancels');
  await page.evaluate(() => window.scrollTo(0, 0));
  const scrollRange = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  if (scrollRange > 30) {
    await cards.first().scrollIntoViewIfNeeded();
    await cards.first().hover();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 180);
    await page.waitForFunction(before => window.scrollY > before + 30, scrollBefore);
  } else {
    assert.ok(await cards.last().evaluate(node => node.getBoundingClientRect().bottom <= innerHeight), 'a hand that fits needs no scrolling');
  }
  assert.equal(await hand.evaluate(node => node.scrollTop), 0, 'wheel over the hand scrolls the page, never an inner area');
  assert.equal(await page.locator('#modernArtSelection').isVisible(), false, 'wheel does not select paintings');
  await hand.locator('[data-ma-card="lite_metal-double-0"]').click();
  assert.ok(await hand.locator('[data-ma-card="lite_metal-open-0"]').evaluate(node => node.classList.contains('ma-companion')));
  await hand.locator('[data-ma-card="lite_metal-open-0"]').click();
  assert.equal(await hand.locator('.ma-selected').count(), 2, 'double selection survives page scrolling');
  assert.equal(await page.locator('#modernArtSelection > span').textContent(), '2 selected');
  await showFixture(page, room, 'long-hand');
  assert.equal(await hand.locator('.ma-selected').count(), 2, 'same-step updates preserve the selected lot');
  await page.setViewportSize({ width: width <= 390 ? 1024 : 390, height: 900 });
  await layout(page, `long-hand-resized-${width}`);
  const rowGap = await page.evaluate(() => document.getElementById('modernArtSelection').getBoundingClientRect().top
    - document.querySelector('[data-ma-card="lite_metal-open-0"]').getBoundingClientRect().bottom);
  assert.ok(rowGap >= 0 && rowGap <= 10, 'confirmation follows the latest selected row after resizing');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width, height: 900 });
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const contexts = [], pages = [], errors = [];
  async function client(name) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: name === 'Carol', isMobile: name === 'Carol' });
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await page.evaluate(name => { window.maTestName = name; }, name);
    pages.push(page);
    return page;
  }
  try {
    const first = await client('Alice');
    assert.equal(await first.locator('script[src*="/modern_art.js"]').count(), 0);
    await first.evaluate(() => socket.emit('room:create', { name: maTestName, game_type: 'modern_art' }));
    await first.waitForFunction(() => roomSessionReady && currentGameType === 'modern_art' && isGameAssetsLoaded('modern_art'));
    await first.locator('#modernArtLobby').waitFor({ state: 'visible' });
    const room = await first.evaluate(() => roomId);
    for (const name of ['Bob', 'Carol']) {
      const page = await client(name);
      await page.evaluate(room => socket.emit('room:join', { room_id: room, name: maTestName }), room);
      await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('modern_art'));
    }
    for (const page of pages) await page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await first.waitForFunction(() => !document.getElementById('startBtn').disabled);
    if (!await first.locator('#startBtn').isVisible()) await first.locator('#roomControlsToggleBtn').click();
    await first.locator('#startBtn').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload?.game_type === 'modern_art' && lastGameStatePayload.view.phase === 'offer');
    for (const page of pages) await page.evaluate(() => setRoomControlsCollapsed(true));
    const original = await first.evaluate(() => structuredClone(lastGameStatePayload));
    const touch = pages[2];
    const touchOriginal = await touch.evaluate(() => structuredClone(lastGameStatePayload));
    for (const width of [320, 390]) {
      await touch.setViewportSize({ width, height: 900 });
      await touch.evaluate(({ room, view }) => renderModernArtGameState({ room_id: room, game_type: 'modern_art', view }), { room, view: fixtures['long-hand'] });
      await touch.locator('#modernArtHand button').first().tap();
      assert.equal(await touch.locator('#modernArtSelection').isVisible(), true, `touch selects a card at ${width}px`);
      await layout(touch, `touch-${width}`);
      await touch.locator('#modernArtSelection button').filter({ hasText: 'Cancel' }).tap();
      await touch.locator('#modernArtCash').tap();
      assert.equal(await touch.locator('#modernArtTooltip').isVisible(), true);
      await touch.waitForTimeout(3100);
      assert.equal(await touch.locator('#modernArtTooltip').isVisible(), false);
      const touchCard = touch.locator('#modernArtHand button').first();
      await touchCard.scrollIntoViewIfNeeded();
      const box = await touchCard.boundingBox();
      const beforeSwipe = await touch.evaluate(() => window.scrollY);
      const cdp = await touch.context().newCDPSession(touch);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
      for (let step = 1; step <= 5; step += 1) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 - step * 28 }] });
        await touch.waitForTimeout(35);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
      await touch.waitForFunction(before => window.scrollY > before + 30, beforeSwipe);
      assert.equal(await touch.locator('#modernArtHand').evaluate(node => node.scrollTop), 0, 'native swipe scrolls the document');
      assert.equal(await touch.locator('#modernArtSelection').isVisible(), false, 'native touch scrolling does not select');
      await touch.waitForTimeout(450);
      await touch.locator('#modernArtHelpBtn').tap();
      const help = touch.locator('dialog[data-obg-help-game="modern_art"][open]');
      await help.locator('[data-obg-help-tab="double"]').tap();
      await help.locator('[data-obg-help-lang="en"]').tap();
      assert.match(await help.locator('.obg-help-body').textContent(), /No companion/);
      await help.locator('.obg-help-close').tap();
      await help.waitFor({ state: 'hidden' });
      await showFixture(touch, room, 'market-live');
      await touch.locator('#modernArtMarket').getByRole('group', { name: 'Karl Gitter' }).tap();
      const tip = touch.locator('#modernArtTooltip');
      await tip.waitFor({ state: 'visible' });
      assert.match(await tip.textContent(), /本轮不计入这些加值|These bonuses do not count this season/);
      await tip.waitFor({ state: 'hidden', timeout: 4500 });
    }
    await touch.evaluate(payload => renderModernArtGameState(payload), touchOriginal);
    for (const width of widths) {
      await first.setViewportSize({ width, height: 900 });
      await expandedHand(first, room, width);
      for (const label of Object.keys(fixtures)) {
        await showFixture(first, room, label);
        if (label === 'long-hand') await checkMarketPrice(first, 'Lite Metal', ['—'], 0);
        if (label === 'market-live') {
          await checkMarketPrice(first, 'Lite Metal', ['30', '30', '30'], 120);
          await checkMarketPrice(first, 'Yoko', ['10', '0', '20'], 50);
          await checkMarketPrice(first, 'Karl Gitter', ['20', '20', '0'], 0);
        }
        if (label === 'market-settled') {
          await checkMarketPrice(first, 'Karl Gitter', ['20', '20', '0'], 70);
          await checkMarketPrice(first, 'Christin P.', ['0', '10', '10'], 0);
        }
        if (label === 'five-players') await first.locator('#modernArtHand button').first().click();
        if (label === 'auction-end') assert.equal(await first.locator('.ma-revealed-bids .ma-you').count(), 1);
        if (label === 'closing-offer') {
          assert.equal(await first.locator('.ma-artist.ma-closing').count(), 1);
          await first.locator('#modernArtHand button').first().click();
          assert.match(await first.locator('#modernArtSelection').textContent(), /Ends the season without a sale/);
        }
        if (label === 'double') {
          const enabled = first.locator('#modernArtHand [data-ma-card]:enabled');
          assert.equal(await enabled.count(), 1);
          await enabled.click();
          assert.equal(await first.locator('#modernArtConfirmBtn').textContent(), 'Add painting');
        }
        if (label === 'double-pass') assert.equal(await first.locator('#modernArtHand [data-ma-card]:enabled').count(), 0);
        if (label === 'double-lot') {
          assert.equal(await first.locator('#modernArtLot .ma-painting').count(), 2);
          assert.match(await first.locator('#modernArtAuctionKind').textContent(), /Lot est\. 60K/);
        }
        if (label === 'season-end' || label === 'final') {
          assert.equal(await first.locator('#modernArtAuction').isVisible(), false);
          assert.equal(await first.locator('#modernArtResults #modernArtNextBtn').textContent(), label === 'final' ? 'Confirm results' : 'Next Round');
          assert.equal(await first.locator('#modernArtHand .ma-painting-value:visible').count(), 0);
          assert.equal(await first.locator('#modernArtPlayAgainBtn').count(), 0);
        }
        if (label === 'spectator') assert.equal(await first.locator('#modernArtHandSection').isVisible(), false);
        await layout(first, `${label}-${width}`);
      }
      await first.evaluate(payload => renderModernArtGameState(payload), original);
      await helpLayout(first, width);
      await hintLayout(first, room, width);
    }
    await first.setViewportSize({ width: 390, height: 900 });
    await first.evaluate(({ room, view }) => renderModernArtGameState({ room_id: room, game_type: 'modern_art', view }), { room, view: fixtures.open });
    const disabled = first.locator('#modernArtHand button').first();
    assert.equal(await disabled.isDisabled(), true);
    await first.locator('#modernArtExplainBtn').click();
    await disabled.scrollIntoViewIfNeeded();
    const disabledBox = await disabled.boundingBox();
    await first.mouse.click(disabledBox.x + disabledBox.width / 2, disabledBox.y + disabledBox.height / 2);
    await first.locator('dialog.obg-explain-dialog[open]').waitFor();
    await first.keyboard.press('Escape');
    await first.evaluate(payload => renderModernArtGameState(payload), original);
    await first.locator('#modernArtHand button').first().click();
    await first.locator('#modernArtConfirmBtn').waitFor({ state: 'visible' });
    await first.keyboard.press('Escape');
    assert.equal(await first.locator('#modernArtSelection').isVisible(), false);
    await first.locator('#modernArtCash').click();
    assert.equal(await first.locator('#modernArtTooltip').isVisible(), true);
    await first.waitForTimeout(3100);
    assert.equal(await first.locator('#modernArtTooltip').isVisible(), false);
    const hand = first.locator('#modernArtHand');
    await hand.scrollIntoViewIfNeeded();
    await hand.evaluate(node => {
      const card = node.querySelector('button'), box = card.getBoundingClientRect();
      card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: box.x + 10, clientY: box.y + 10 }));
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: box.x + 10, clientY: -10 }));
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: box.x + 10, clientY: -10 }));
      card.click();
    });
    assert.equal(await first.locator('#modernArtSelection').isVisible(), false, 'scroll does not select');
    await first.waitForTimeout(450);
    await first.evaluate(({ room, view }) => renderModernArtGameState({ room_id: room, game_type: 'modern_art', view }), { room, view: fixtures['five-players'] });
    await hand.locator('[data-ma-card]').nth(4).click();
    assert.equal(await hand.evaluate(node => node.scrollTop), 0, 'selection never creates an internal hand scroller');
    await first.setViewportSize({ width: 1024, height: 900 });
    await first.evaluate(payload => renderModernArtGameState(payload), original);
    const ids = await Promise.all(pages.map(page => page.evaluate(() => lastGameStatePayload.view.you)));
    const state = () => first.evaluate(() => structuredClone(lastGameStatePayload.view));
    async function play(playerId, type, choice) {
      const before = await state();
      const page = pages[ids.indexOf(playerId)];
      if (type === 'offer' || type === 'add') {
        await page.locator(`[data-ma-card="${choice}"]`).click();
        await page.locator('#modernArtConfirmBtn').click();
      } else if (type === 'bid' || type === 'set_price') {
        await page.locator('#modernArtAmount').fill(String(choice));
        await page.locator('#modernArtBidBtn').click();
      } else {
        const selector = {
          buy: '#modernArtAuctionButtons button[data-ma-explain="buy"]',
          pass: '#modernArtAuctionButtons button[data-ma-explain^="pass_"]',
          next_round: '#modernArtNextBtn'
        }[type];
        await page.locator(selector).click();
      }
      await Promise.all(pages.map(page => page.waitForFunction(revision => lastGameStatePayload.view.revision > revision, before.revision)));
      if (type === 'next_round' && before.next_ready.length + 1 < before.players.length) {
        const after = await state();
        assert.equal(after.phase, before.phase, 'review waits for everyone');
        assert.equal(after.round, before.round);
        assert.equal(after.game_over, false);
        assert.equal(await page.locator('#modernArtNextBtn').count(), 0);
        assert.equal(await page.locator('#modernArtPlayAgainBtn').count(), 0);
      }
    }
    const cardId = original.view.hand.find(cardId => original.view.card_catalog[cardId].kind === 'sealed')
      || original.view.hand.find(cardId => original.view.card_catalog[cardId].kind !== 'double') || original.view.hand[0];
    await play(ids[0], 'offer', cardId);
    await first.waitForFunction(() => lastGameStatePayload.view.phase !== 'offer');
    const seen = new Set();
    for (let turn = 0; turn < 3000; turn += 1) {
      const view = await state();
      seen.add(view.phase);
      if (view.game_over) break;
      let moved = false;
      for (const playerId of ids) {
        const own = await pages[ids.indexOf(playerId)].evaluate(() => lastGameStatePayload.view);
        const actions = own.legal_actions, auction = own.auction;
        if (!actions.length) continue;
        if (actions.includes('next_round')) await play(playerId, 'next_round');
        else if (actions.includes('offer')) {
          const card = own.hand.find(cardId => own.card_catalog[cardId].kind !== 'double') || own.hand[0];
          await play(playerId, 'offer', card);
        } else if (actions.includes('add')) {
          const card = own.hand.find(cardId => own.card_catalog[cardId].artist === own.card_catalog[auction.cards[0]].artist && own.card_catalog[cardId].kind !== 'double');
          await play(playerId, 'add', card);
        } else if (actions.includes('set_price')) await play(playerId, 'set_price', Math.min(8, own.cash));
        else if (actions.includes('buy')) await play(playerId, 'buy');
        else if (actions.includes('bid') && (own.phase === 'sealed' || auction.high_bid < 3 || !actions.includes('pass'))) await play(playerId, 'bid', Math.min(own.cash, own.phase === 'sealed' ? 2 : auction.high_bid + 1));
        else if (actions.includes('pass')) await play(playerId, 'pass');
        else continue;
        moved = true;
        break;
      }
      assert.equal(moved, true, `Game makes progress in ${view.phase}`);
    }
    assert.equal((await state()).game_over, true);
    assert.equal((await state()).final_results.length, 3);
    await layout(first, 'live-final');
    await first.reload();
    await first.waitForFunction(() => roomSessionReady && lastGameStatePayload?.view?.game_over && isGameAssetsLoaded('modern_art'));
    assert.equal((await state()).hand.length, (await state()).players.find(player => player.player_id === ids[0]).hand_count);
    const token = (await state()).game_token;
    await first.locator('#modernArtPlayAgainBtn').click();
    await first.waitForFunction(token => lastGameStatePayload.view.game_token !== token && lastGameStatePayload.view.phase === 'offer', token);
    assert.equal((await state()).cash, 100);
    await first.locator('#modernArtHintBtn').click();
    await first.locator('dialog[data-obg-hint-game="modern_art"][open]').waitFor();
    await first.evaluate(() => socket.emit('room:create', { name: 'Alice', game_type: 'cabo' }));
    await first.waitForFunction(() => currentGameType === 'cabo' && isGameAssetsLoaded('cabo'));
    assert.equal(await first.locator('#modernArtPanel').isVisible(), false);
    assert.equal(await first.locator('#modernArtHeaderActions').isVisible(), false);
    await first.locator('dialog[data-obg-hint-game="modern_art"]').waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    console.log(`Modern Art browser passed: ${widths.join('/')}px, ${Object.keys(fixtures).length} states, Help/Hint/Explain, page scrolling and settlement, full game/reconnect. Phases: ${[...seen].join(', ')}`);
  } finally {
    for (const context of contexts) await context.close();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
