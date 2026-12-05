const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/game-sort';
const sortKey = 'openboardgame:game_sort';
const reverseKey = 'openboardgame:game_sort_reverse';
const recentKey = 'openboardgame:recent_games';
const games = [
  { game_id: 'cabo', name: 'Cabo', updated_at: 30, dev_order: 1 },
  { game_id: 'azul', name: 'Azul', updated_at: 20, dev_order: 3 },
  { game_id: 'abraca_what', name: 'Abraca What', updated_at: 10, dev_order: 3 },
  { game_id: 'mystery', name: 'Mystery' },
  { game_id: 'acquire', name: 'Acquire', updated_at: 30, dev_order: 2 },
  { game_id: 'felix', name: 'Felix', updated_at: null, dev_order: null },
].map(game => ({ ...game, min_players: 2, max_players: 4, tags: [] }));
const orders = {
  recent: ['cabo', 'azul', 'abraca_what', 'acquire', 'felix', 'mystery'],
  updated: ['abraca_what', 'azul', 'acquire', 'cabo', 'felix', 'mystery'],
  dev_order: ['cabo', 'acquire', 'abraca_what', 'azul', 'felix', 'mystery'],
  alpha: ['abraca_what', 'acquire', 'azul', 'cabo', 'felix', 'mystery'],
  weight: ['cabo', 'felix', 'abraca_what', 'azul', 'acquire', 'mystery'],
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  fs.mkdirSync(output, { recursive: true });

  async function preparePage(context) {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/games*', route => route.fulfill({ json: games }));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    return page;
  }

  async function openPicker(page) {
    await page.evaluate(() => setRoomControlsCollapsed(false));
    await page.locator('#roomControlsBody').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    await page.locator('#createBtn').click();
    await page.waitForFunction(() => gameListCount.textContent.startsWith('Showing'));
  }

  async function expectOrder(page, expected) {
    await page.waitForFunction(ids => JSON.stringify([...document.querySelectorAll('#gameList .game-item')]
      .map(item => item.dataset.gameId)) === JSON.stringify(ids), expected);
  }

  async function emitRoomState(page, gameId, status, initialization = null) {
    await page.evaluate(state => {
      const originalRenderRoomState = renderRoomState;
      renderRoomState = () => {};
      try {
        socket.listeners('room:state').forEach(handler => handler(state));
      } finally {
        renderRoomState = originalRenderRoomState;
      }
    }, { room_id: `played-${gameId}`, game_type: gameId, status, initialization });
  }

  async function expectRecentGames(page, expected) {
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), recentKey), expected);
  }

  try {
    for (const width of [320, 390, 1024, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 }, isMobile: width < 640, hasTouch: width < 640,
      });
      await context.addInitScript(() => {
        localStorage.setItem('openboardgame:name', 'Sort tester');
        localStorage.setItem('openboardgame:recent_games', JSON.stringify(['cabo', 'azul']));
      });
      try {
        const page = await preparePage(context);
        await openPicker(page);
        assert.deepEqual(await page.locator('#gameSortSelect option').allTextContents(),
          ['Played', 'Updated', 'Development', 'Alphabet', 'Weight']);
        assert.equal(await page.getByLabel('Reverse', { exact: true }).isChecked(), false);
        for (const [mode, expected] of Object.entries(orders)) {
          await page.locator('#gameSortSelect').selectOption(mode);
          await expectOrder(page, expected);
          await page.locator('label[for="gameSortReverse"]').click();
          await expectOrder(page, [...expected].reverse());
          assert.equal(await page.evaluate(key => localStorage.getItem(key), reverseKey), 'true');
          await page.locator('#gameSortReverse').press('Space');
          await expectOrder(page, expected);
        }
        await page.locator('#gameSortSelect').selectOption('dev_order');
        await expectOrder(page, orders.dev_order);
        await page.locator('#gameSortReverse').check();
        const layout = await page.evaluate(() => {
          const caption = document.querySelector('.game-sort-caption');
          const sortLabel = document.querySelector('label[for="gameSortSelect"]').getBoundingClientRect();
          const reverseLabel = document.querySelector('label[for="gameSortReverse"]').getBoundingClientRect();
          const checkbox = document.querySelector('#gameSortReverse').getBoundingClientRect();
          const sortSelect = document.querySelector('#gameSortSelect');
          const selectStyle = getComputedStyle(sortSelect);
          const canvas = document.createElement('canvas').getContext('2d');
          canvas.font = selectStyle.font;
          const labelWidth = canvas.measureText(sortSelect.selectedOptions[0].textContent).width;
          const controls = [...document.querySelectorAll('.create-room-controls > *')].map(element => element.getBoundingClientRect());
          return {
            fits: document.documentElement.scrollWidth <= innerWidth && caption.scrollWidth <= caption.clientWidth,
            sameLine: Math.abs(sortLabel.top + sortLabel.height / 2 - reverseLabel.top - reverseLabel.height / 2) <= 1,
            noOverlap: sortLabel.right <= reverseLabel.left && checkbox.right <= reverseLabel.right,
            controlsFit: controls.every(bounds => bounds.left >= 0 && bounds.right <= innerWidth),
            sortLabelFits: labelWidth + parseFloat(selectStyle.paddingLeft) + parseFloat(selectStyle.paddingRight) + 20 <= sortSelect.clientWidth,
          };
        });
        assert.deepEqual(layout, { fits: true, sameLine: true, noOverlap: true, controlsFit: true, sortLabelFits: true }, `${width}px layout`);
        await page.screenshot({ path: `${output}/picker-${width}.png` });
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#createRoomModal').isVisible(), false);
        await openPicker(page);
        await expectOrder(page, [...orders.dev_order].reverse());
        assert.equal(await page.locator('#gameSortReverse').isChecked(), true);
        await page.locator('#gameSearchInput').fill('cabo');
        await expectOrder(page, ['cabo']);
        await page.locator('#gameFilterDetails > summary').click();
        await page.locator('#playerCountFilter').selectOption('2');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#createRoomModal').isVisible(), true);
        await page.reload();
        await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
        await openPicker(page);
        await expectOrder(page, [...orders.dev_order].reverse());
        assert.equal(await page.locator('#gameSortSelect').inputValue(), 'dev_order');
        assert.equal(await page.locator('#gameSortReverse').isChecked(), true);
        await page.locator('#gameSortReverse').uncheck();
        await expectOrder(page, orders.dev_order);
        await page.keyboard.press('Escape');
        const reopenedPage = await preparePage(context);
        await openPicker(reopenedPage);
        await expectOrder(reopenedPage, orders.dev_order);
        assert.equal(await reopenedPage.locator('#gameSortReverse').isChecked(), false);
        console.log(`${width}px: all sort directions, label/touch/keyboard, filters, Escape, reopen, reload and new-page persistence passed`);
      } finally {
        await context.close();
      }
    }
    const playedContext = await browser.newContext();
    try {
      await playedContext.addInitScript(() => {
        localStorage.setItem('openboardgame:name', 'Played tester');
        if (!localStorage.getItem('openboardgame:recent_games')) {
          localStorage.setItem('openboardgame:recent_games', JSON.stringify(['cabo', 'azul']));
        }
      });
      const page = await preparePage(playedContext);
      await openPicker(page);
      await page.locator('#gameSortSelect').selectOption('recent');
      await expectOrder(page, orders.recent);
      await page.evaluate(() => {
        const originalSendRoomRequest = sendRoomRequest;
        sendRoomRequest = () => {};
        try {
          createRoomForGame('acquire');
        } finally {
          sendRoomRequest = originalSendRoomRequest;
        }
      });
      await expectRecentGames(page, ['cabo', 'azul']);
      for (const status of ['lobby', 'game_over']) {
        await emitRoomState(page, 'acquire', status);
        await expectRecentGames(page, ['cabo', 'azul']);
      }
      await emitRoomState(page, 'acquire', 'in_game', { status: 'loading' });
      await expectRecentGames(page, ['cabo', 'azul']);
      await emitRoomState(page, 'acquire', 'in_game');
      await expectRecentGames(page, ['acquire', 'cabo', 'azul']);
      await page.evaluate(() => applyGameFilters());
      await expectOrder(page, ['acquire', 'cabo', 'azul', 'abraca_what', 'felix', 'mystery']);
      await emitRoomState(page, 'azul', 'in_game');
      await emitRoomState(page, 'azul', 'in_game');
      await emitRoomState(page, 'cabo', 'lobby');
      await expectRecentGames(page, ['azul', 'acquire', 'cabo']);
      const playedOrder = ['azul', 'acquire', 'cabo', 'abraca_what', 'felix', 'mystery'];
      await page.keyboard.press('Escape');
      await openPicker(page);
      await expectOrder(page, playedOrder);
      await page.locator('#gameSortReverse').check();
      await expectOrder(page, [...playedOrder].reverse());
      await page.locator('#gameSortReverse').uncheck();
      await page.reload();
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
      await openPicker(page);
      await expectOrder(page, playedOrder);
      await expectRecentGames(page, ['azul', 'acquire', 'cabo']);
      const reopenedPage = await preparePage(playedContext);
      await openPicker(reopenedPage);
      await expectOrder(reopenedPage, playedOrder);
      console.log('Played history: active games only, most-recent-first, replay deduplication, Reverse and persistence passed');
    } finally {
      await playedContext.close();
    }
    for (const [legacy, expectedMode, expectedReverse] of [
      ['difficulty_asc', 'weight', false], ['difficulty_desc', 'weight', true],
      ['dev_order', 'dev_order', false], ['invalid', 'alpha', false],
    ]) {
      const context = await browser.newContext();
      try {
        await context.addInitScript(({ key, value }) => {
          localStorage.setItem('openboardgame:name', 'Legacy sort tester');
          localStorage.setItem(key, value);
        }, { key: sortKey, value: legacy });
        const page = await preparePage(context);
        await openPicker(page);
        assert.equal(await page.locator('#gameSortSelect').inputValue(), expectedMode);
        assert.equal(await page.locator('#gameSortReverse').isChecked(), expectedReverse);
        await expectOrder(page, expectedReverse ? [...orders[expectedMode]].reverse() : orders[expectedMode]);
      } finally {
        await context.close();
      }
    }
    assert.deepEqual(errors, [], 'Browser errors');
    console.log('Legacy weight migration, development-order restoration and invalid-sort fallback passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
