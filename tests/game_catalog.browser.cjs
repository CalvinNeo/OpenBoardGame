const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/game-catalog';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  fs.mkdirSync(output, { recursive: true });

  async function preparePage(width = 1024) {
    const context = await browser.newContext({
      viewport: { width, height: 900 }, isMobile: width < 640, hasTouch: width < 640,
    });
    await context.addInitScript(() => localStorage.setItem('openboardgame:name', 'Catalog tester'));
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    return { context, page };
  }

  async function openPicker(page) {
    await page.evaluate(() => setRoomControlsCollapsed(false));
    await page.locator('#roomControlsBody').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    await page.locator('#createBtn').click();
    await page.waitForFunction(() => gameListCount.textContent.startsWith('Showing'));
  }

  try {
    for (const width of [320, 390, 1024, 1440]) {
      const { context, page } = await preparePage(width);
      const requests = [];
      page.on('request', request => requests.push(new URL(request.url()).pathname + new URL(request.url()).search));
      try {
        await page.goto(base);
        await page.waitForFunction(() => typeof cachedGameList !== 'undefined' && cachedGameList && socket.connected);
        const compact = await (await page.request.get(`${base}/api/games?compact=true`)).json();
        const catalogRequests = () => requests.filter(url => url.startsWith('/api/games'));
        const initialRequests = catalogRequests().length;
        assert.equal(initialRequests, 1, `${width}: preload and client share one request`);
        assert.equal(catalogRequests()[0], '/api/games?compact=true');
        await openPicker(page);
        assert.equal(await page.locator('#gameList .game-item').count(), compact.games.length);
        const expectedAiCount = compact.games.filter(game => game.has_strategic_ai).length;
        assert.equal(await page.locator('#gameList .game-item-ai').count(), expectedAiCount);
        const expectedTags = compact.tags.map(tag => tag.id);
        assert.deepEqual(await page.locator('.game-type-filter-chip').evaluateAll(chips => chips.map(chip => chip.dataset.tagId)), expectedTags);
        assert.equal(catalogRequests().length, initialRequests, `${width}: opening reuses prefetched data`);

        const layout = await page.evaluate(() => {
          const modal = document.querySelector('#createRoomModal .modal-content').getBoundingClientRect();
          const overflow = [...document.querySelectorAll('#gameList .game-item')]
            .filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.dataset.gameId);
          return { pageFits: document.documentElement.scrollWidth <= innerWidth, modalFits: modal.left >= 0 && modal.right <= innerWidth + 1, overflow };
        });
        assert.deepEqual(layout, { pageFits: true, modalFits: true, overflow: [] }, `${width}: layout`);
        await page.screenshot({ path: `${output}/picker-${width}.png` });
        await page.locator('#gameSearchInput').fill('cabo');
        await page.waitForFunction(() => document.querySelectorAll('#gameList .game-item').length === 1);
        await page.locator('#gameSortSelect').selectOption('updated');
        await page.locator('#gameSortReverse').check();
        assert.equal(catalogRequests().length, initialRequests, `${width}: filters and sorting need no requests`);
        await page.keyboard.press('Escape');
        await context.setOffline(true);
        await page.waitForFunction(() => !socket.connected);
        await openPicker(page);
        assert.equal(await page.locator('#gameList .game-item').count(), compact.games.length);
        assert.equal(catalogRequests().length, initialRequests, `${width}: offline reopening uses cache`);
        assert.deepEqual(requests.filter(url => /\/static\/games\//.test(url) && !/\/shared(?:_help|_effects)?\.js/.test(url)), [], `${width}: picker loads no game resources`);
        await context.setOffline(false);
        await page.waitForFunction(() => socket.connected);
        if (width === 1024) {
          await page.locator('#gameSearchInput').fill('cabo');
          await page.locator('[data-game-id="cabo"]').click();
          await page.waitForFunction(() => roomSessionReady && currentGameType === 'cabo' && isGameAssetsLoaded('cabo'));
          assert.equal(await page.locator('#caboPanel').isVisible(), true);
          assert.equal(requests.some(url => url.startsWith('/static/games/cabo.js')), true);
          assert.equal(requests.some(url => url.startsWith('/static/games/azul.js')), false);
        }
        console.log(`${width}px: one compact request, complete metadata, cached/offline reopening, filters, sorting and no game resources passed`);
      } finally {
        await context.close();
      }
    }

    const cacheContext = await browser.newContext();
    try {
      const cachePage = await cacheContext.newPage();
      const sessions = await cacheContext.newCDPSession(cachePage);
      const cachedResponses = [];
      await sessions.send('Network.enable');
      await sessions.send('Network.setBlockedURLs', { urls: ['https://fonts.googleapis.com/*'] });
      sessions.on('Network.responseReceived', event => {
        if (new URL(event.response.url).pathname === '/api/games') cachedResponses.push(event.response);
      });
      await cachePage.goto(base, { waitUntil: 'domcontentloaded' });
      await cachePage.waitForFunction(() => typeof cachedGameList !== 'undefined' && cachedGameList);
      await cachePage.goto('about:blank');
      await cachePage.goto(base, { waitUntil: 'domcontentloaded' });
      await cachePage.waitForFunction(() => typeof cachedGameList !== 'undefined' && cachedGameList);
      assert.equal(cachedResponses.length, 2);
      assert.equal(cachedResponses[1].fromDiskCache, true, 'A new page uses the HTTP-cached compact response');
      console.log('HTTP cache: a fresh page reuses the compact catalog without another download');
    } finally {
      await cacheContext.close();
    }

    const { context, page } = await preparePage();
    try {
      let attempts = 0;
      let releaseRefresh;
      const refreshGate = new Promise(resolve => { releaseRefresh = resolve; });
      const compact = await (await page.request.get(`${base}/api/games?compact=true`)).json();
      await page.route('**/api/games*', async route => {
        attempts += 1;
        if (attempts <= 2) return route.fulfill({ status: 503, json: {} });
        if (attempts === 4) await refreshGate;
        if (attempts === 5) return route.fulfill({ status: 503, json: {} });
        return route.fulfill({ json: attempts >= 4 ? {
          games: [...compact.games, { ...compact.games[0], game_id: 'catalog_regression', name: 'Catalog regression' }],
          tags: compact.tags,
        } : compact });
      });
      await page.goto(base);
      await page.waitForFunction(() => typeof gameListRequest !== 'undefined' && gameListRequest === null && !cachedGameList);
      await page.evaluate(() => { void openCreateRoomModal(); });
      await page.locator('#gameListRetryBtn').waitFor({ state: 'visible' });
      assert.equal(attempts, 2, 'Failed prefetch is retryable');
      await page.locator('#gameListRetryBtn').click();
      await page.waitForFunction(() => gameListCount.textContent.startsWith('Showing'));
      assert.equal(attempts, 3, 'Retry button recovers from a failed initial load');
      await page.evaluate(() => { gameListFetchedAt = Date.now() - GAME_LIST_CACHE_TTL - 1; });
      await page.keyboard.press('Escape');
      await openPicker(page);
      await page.waitForFunction(() => Boolean(gameListRequest));
      assert.equal(await page.locator('#gameList .game-item').count(), compact.games.length, 'Stale cache stays visible while refreshing');
      await page.locator('#gameSearchInput').fill('cabo');
      await page.waitForFunction(() => document.querySelectorAll('#gameList .game-item').length === 1);
      await page.keyboard.press('Escape');
      await openPicker(page);
      assert.equal(attempts, 4, 'Concurrent stale opens share one refresh');
      releaseRefresh();
      await page.locator('[data-game-id="catalog_regression"]').waitFor();
      assert.equal(await page.locator('#gameList .game-item').count(), compact.games.length + 1);
      await page.evaluate(() => { gameListFetchedAt = Date.now() - GAME_LIST_CACHE_TTL - 1; });
      await page.keyboard.press('Escape');
      await openPicker(page);
      await page.waitForFunction(() => gameListRequest === null);
      assert.equal(attempts, 5);
      assert.equal(await page.locator('#gameList .game-item').count(), compact.games.length + 1, 'Refresh failure retains usable cache');
      assert.equal(await page.locator('#gameListRetryBtn').isVisible(), false);
      console.log('Failed initial load, nonblocking stale refresh, deduplication, updated catalog and failed refresh fallback passed');
    } finally {
      await context.close();
    }
    assert.deepEqual(errors, [], 'Browser errors');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
