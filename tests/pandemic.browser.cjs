// Browser acceptance for Pandemic: real two-player start, real actions, then fixture layouts at four widths.
// Run with a local server; PLAYWRIGHT_MODULE may point to an existing installation.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8797';
const output = 'tmp/pandemic/browser';
const widths = [320, 390, 1024, 1440];
const fixtures = JSON.parse(execFileSync('python3', ['tests/pandemic_fixtures.py'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

async function layout(page, label) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const bad = [];
    const visible = node => {
      const box = node.getBoundingClientRect();
      return box.width && box.height && !node.closest('.hidden, dialog:not([open])')
        && !(node.closest('details:not([open])') && !node.closest('summary'));
    };
    for (const node of document.querySelectorAll('#pandemicPanel *, dialog[open] *')) {
      // SVG shapes are clipped by the map viewport, so only HTML boxes are checked here.
      if (!(node instanceof HTMLElement) || !visible(node)) continue;
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push('viewport: ' + (node.className.baseVal ?? node.className));
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2
          && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push('overflow: ' + (node.className.baseVal ?? node.className) + ' ' + node.scrollWidth + '/' + node.clientWidth);
    }
    for (const selector of ['.pd-status', '.pd-cards', '.pd-team', '.pd-pane-head', '.pd-map-tools', '.pd-tabs', '.pd-menu', '.pd-dialog-head', '.pd-dialog-actions', '.pd-review-dock', '.pd-event-row', '.pd-member-head', '.pd-hint-dock', '.pd-hint-list', '.pd-hint-item']) {
      for (const container of document.querySelectorAll(selector)) {
        if (!visible(container)) continue;
        const boxes = [...container.children].filter(visible).map(node => node.getBoundingClientRect());
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            if (Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left) > 2
                && Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top) > 2) bad.push('overlap: ' + selector);
          }
        }
      }
    }
    const header = ['gameReconnectBtn', 'pandemicHelpBtn'].map(id => document.getElementById(id).getBoundingClientRect());
    if (Math.abs(header[0].top + header[0].height / 2 - header[1].top - header[1].height / 2) > 3) bad.push('Help/Reconnect not on one line');
    const table = document.getElementById('pandemicTable').getBoundingClientRect();
    return {
      scroll: document.documentElement.scrollWidth > innerWidth,
      pageHeight: document.documentElement.scrollHeight, innerHeight, tableBottom: Math.round(table.bottom),
      bad: [...new Set(bad)],
    };
  });
  if (issues.scroll || issues.bad.length) await page.screenshot({ path: output + '/failure-' + label + '.png', fullPage: true });
  assert.equal(issues.scroll, false, label + ' page scroll');
  assert.deepEqual(issues.bad, [], label);
  return issues;
}

async function show(page, view) {
  await page.evaluate(view => renderPandemicGameState({ room_id: currentRoomState.room_id, game_type: 'pandemic', view }), view);
}

async function client(browser, width, name, errors) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 780 : 900 }, hasTouch: width < 500 });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  // Font requests are aborted on purpose below, and the site has no favicon: ignore both.
  page.on('console', message => { if (message.type() === 'error' && !/net::ERR_FAILED|favicon/.test(message.text())) errors.push(message.text()); });
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  return { context, page, name };
}

async function tapCity(page, cityId) {
  const box = await page.locator('[data-pd-city="' + cityId + '"] circle').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const report = [];
  try {
    const host = await client(browser, 390, 'Alexandria', errors);
    const guest = await client(browser, 1440, 'Benedict', errors);
    assert.equal(await host.page.locator('#pandemicPanel').evaluate(node => node.children.length), 0, 'panel empty before entering');
    assert.equal(await host.page.locator('script[src*="pandemic.js"]').count(), 0, 'no eager script');
    await host.page.evaluate(name => socket.emit('room:create', { name, game_type: 'pandemic' }), host.name);
    await host.page.waitForFunction(() => roomSessionReady && currentGameType === 'pandemic' && isGameAssetsLoaded('pandemic'));
    assert.equal(await host.page.locator('#pandemicConfigBox').isVisible(), true, 'config box visible in lobby');
    await host.page.selectOption('#pandemicEpidemics', '4');
    const roomId = await host.page.evaluate(() => currentRoomState.room_id);
    await guest.page.evaluate(data => socket.emit('room:join', data), { room_id: roomId, name: guest.name });
    await guest.page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('pandemic'));
    for (const target of [host, guest]) await target.page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await host.page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await host.page.evaluate(() => socket.emit('room:start', { config: window.getPandemicConfig() }));
    for (const target of [host, guest]) {
      await target.page.waitForFunction(() => lastGameStatePayload?.game_type === 'pandemic');
      await target.page.evaluate(() => setRoomControlsCollapsed(true));
    }
    assert.equal(await host.page.locator('#pandemicConfigBox').isVisible(), false, 'config hidden in game');
    assert.equal(await host.page.evaluate(() => lastGameStatePayload.view.config.epidemics), 4, 'config sent on start');

    // Real interaction: the active player drives to Chicago, then ends the turn.
    const page = host.page;
    const guestPage = guest.page;
    let view = await page.evaluate(() => lastGameStatePayload.view);
    assert.equal(view.active_player, view.you);
    await tapCity(page, 'chicago');
    await page.locator('[data-pd-action]').first().click();
    await page.waitForFunction(() => lastGameStatePayload.view.players.find(p => p.player_id === lastGameStatePayload.view.you).location === 'chicago');
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.actions_left), 3);
    await tapCity(page, 'chicago');
    assert.equal(await page.locator('#pandemicMenu').isVisible(), true, 'menu reopens');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pandemicMenu').isVisible(), false, 'Escape closes menu');
    await page.locator('[data-pd-end-turn]').click();
    for (const target of [page, guestPage]) await target.waitForFunction(() => lastGameStatePayload.view.phase === 'review');
    assert.equal(await page.locator('#pandemicReview').isVisible(), true, 'review dialog opens');
    await page.getByRole('button', { name: 'Next Round', exact: true }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.ready.includes(lastGameStatePayload.view.you));
    await guestPage.waitForFunction(() => lastGameStatePayload.view.ready.length >= 1);
    await guestPage.getByRole('button', { name: 'Next Round', exact: true }).click();
    for (const target of [page, guestPage]) {
      await target.waitForFunction(() => lastGameStatePayload.view.phase === 'actions' && lastGameStatePayload.view.turn_number === 2, null, { timeout: 15000 })
        .catch(async () => {
          const state = await target.evaluate(() => { const v = lastGameStatePayload.view; return { phase: v.phase, turn: v.turn_number, step: v.step, ready: v.ready, you: v.you, legal: v.legal_actions }; });
          throw new Error('next round did not advance on ' + (target === page ? 'host' : 'guest') + ': ' + JSON.stringify(state));
        });
    }
    assert.equal(await page.locator('#pandemicReview').isVisible(), false, 'review closes');
    // Zoom controls and Help / Explain.
    await page.locator('#pandemicFit').click();
    assert.equal(await page.evaluate(() => document.getElementById('pandemicMap').getAttribute('viewBox')), '0 0 1000 387');
    await page.locator('#pandemicZoomIn').click();
    assert.notEqual(await page.evaluate(() => document.getElementById('pandemicMap').getAttribute('viewBox')), '0 0 1000 387');
    await page.locator('#pandemicHelpBtn').click();
    assert.equal(await page.locator('.obg-help-dialog').isVisible(), true, 'Help opens');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.obg-help-dialog').isVisible(), false, 'Escape closes Help');
    await page.locator('#pandemicExplainBtn').click();
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), true, 'Explain on');
    await page.locator('#pandemicHandPane .pd-card').first().click({ force: true });
    assert.equal(await page.locator('.obg-explain-dialog').isVisible(), true, 'Explain describes a control without firing it');
    await page.keyboard.press('Escape');
    // Hint: sits left of the question mark, lists ranked suggestions, and docks into a bar.
    const hintBox = await page.locator('#pandemicHintBtn').boundingBox();
    const helpBox = await page.locator('#pandemicHelpBtn').boundingBox();
    assert.ok(hintBox.x + hintBox.width <= helpBox.x + 1, 'Hint sits left of the question mark');
    await page.locator('#pandemicHintBtn').click();
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), true, 'Hint opens');
    assert.ok(await page.locator('dialog.obg-hint-dialog .pd-hint-item').count() >= 1, 'Hint lists suggestions');
    assert.ok(await page.locator('dialog.obg-hint-dialog .pd-hint-notes li').count() >= 1, 'Hint shows the situation');
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'Hint closes');
    assert.equal(await page.locator('#pandemicHintDock').isVisible(), true, 'Hint docks');
    await page.locator('[data-pd-hint-hide]').click();
    assert.equal(await page.locator('#pandemicHintDock').isVisible(), false, 'Hint bar can be hidden');

    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 500 ? 780 : 900 });
      for (const name of ['initial', 'midgame', 'review', 'discard', 'forecast', 'victory', 'defeat']) {
        await show(page, fixtures[name]);
        const issues = await layout(page, name + '-' + width);
        report.push(name + '@' + width + ' pageH=' + issues.pageHeight + '/' + issues.innerHeight + ' tableBottom=' + issues.tableBottom);
        if (['initial', 'midgame', 'victory'].includes(name)) await page.screenshot({ path: output + '/' + name + '-' + width + '.png', fullPage: width >= 1024 });
      }
      await show(page, fixtures.midgame);
      assert.equal(await page.locator('[data-pd-cube-city="chicago"][data-pd-cube-color="blue"]').count(), 3);
      assert.equal(await page.locator('[data-pd-cube-city="chicago"][data-pd-cube-color="yellow"]').count(), 2);
      await tapCity(page, 'chicago');
      assert.equal(await page.locator('#pandemicMenu [data-pd-explain="treat"]').count(), 2);
      await layout(page, 'menu-' + width);
      await page.screenshot({ path: output + '/menu-' + width + '.png', fullPage: width >= 1024 });
      await page.keyboard.press('Escape');
      await page.locator('#pandemicHintBtn').click();
      await layout(page, 'hint-' + width);
      assert.equal(await page.locator('dialog.obg-hint-dialog .pd-hint-item .pd-hint-rank').first().innerText(), '1', 'Hint ranks start at 1');
      assert.ok(await page.locator('dialog.obg-hint-dialog .pd-hint-item .pd-hint-text p').first().innerText().then(text => text.length > 10), 'Hint gives a reason');
      await page.screenshot({ path: output + '/hint-' + width + '.png', fullPage: width >= 1024 });
      const jump = page.locator('dialog.obg-hint-dialog .pd-hint-item[data-pd-hint="city"]').first();
      if (await jump.count()) {
        await jump.click();
        assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'Hint closes on jump');
        assert.equal(await page.locator('#pandemicMenu').isVisible(), true, 'Hint jump opens the city menu');
        await page.keyboard.press('Escape');
      } else {
        await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
      }
      assert.equal(await page.locator('#pandemicHintDock').isVisible(), true, 'Hint bar stays after closing');
      await page.locator('[data-pd-hint-hide]').click();
      // Research stations: a Help section, an explainable map icon and a status chip.
      assert.ok(await page.locator('#pandemicMap [data-pd-explain="station"]').count() >= 1, 'station icons are explainable');
      assert.equal(await page.locator('#pandemicStatus [data-pd-explain="stations"]').count(), 1, 'station count chip');
      if (width === 390) {
        await page.locator('#pandemicHelpBtn').click();
        await page.locator('[data-obg-help-tab="stations"]').click();
        const helpText = await page.locator('.obg-help-dialog:not(.obg-hint-dialog) .obg-help-body').innerText();
        assert.ok(helpText.includes('研究站') && helpText.includes('穿梭航班'), 'Help explains research stations');
        // Every operation flow in the Help points at a screenshot, and each one must load.
        const figures = {};
        for (const tab of ['turn', 'actions', 'roles', 'events', 'stations', 'icons']) {
          await page.locator('[data-obg-help-tab="' + tab + '"]').click();
          const loaded = await page.locator('.obg-help-dialog:not(.obg-hint-dialog) .pd-help-figure img').evaluateAll((nodes) => Promise.all(nodes.map((node) => node.complete
            ? Promise.resolve(node.naturalWidth > 0)
            : new Promise((resolve) => { node.addEventListener('load', () => resolve(node.naturalWidth > 0)); node.addEventListener('error', () => resolve(false)); }))));
          assert.ok(loaded.length > 0, 'Help tab ' + tab + ' shows at least one figure');
          assert.ok(loaded.every(Boolean), 'every figure loads in Help tab ' + tab);
          loaded.forEach((ok, index) => { figures[tab + index] = ok; });
        }
        assert.equal(Object.keys(figures).length, 14, 'fourteen Help figures in total');
        await page.keyboard.press('Escape');
        await page.locator('#pandemicExplainBtn').click();
        await page.locator('#pandemicMap [data-pd-explain="station"] .pd-station').first().click({ force: true });
        const explainText = await page.locator('.obg-explain-dialog').innerText();
        assert.ok(explainText.includes('研究站'), 'Explain describes a research station');
        await page.keyboard.press('Escape');
      }
      if (width < 500) {
        await page.locator('[data-pd-tab="team"]').click();
        await layout(page, 'team-' + width);
        await page.screenshot({ path: output + '/team-' + width + '.png' });
        await page.locator('[data-pd-tab="hand"]').click();
      }
    }
    console.log(report.join('\n'));
    assert.deepEqual(errors, [], 'no page errors');
    console.log('ACCEPTANCE OK');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
