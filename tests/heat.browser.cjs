// Browser acceptance for HEAT: four widths, Help / Explain / Escape, tooltips,
// the end-of-round pause and a full race against a bot.
// Run with a local server: node tests/heat.browser.cjs
// PLAYWRIGHT_MODULE may point to an existing Playwright installation and
// ROOM_TEST_URL to another server. Screenshots land in HEAT_SHOTS_DIR.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const track = process.env.HEAT_TRACK || 'italy';
const cornerCount = { usa: 4, france: 5, great_britain: 5, italy: 3 }[track];
const shots = process.env.HEAT_SHOTS_DIR || 'tmp/heat-acceptance/' + track;

async function settle(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function open(browser, options, errors) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
  page.on('console', (message) => {
    // Resource failures are reported per URL below, so only keep other console errors.
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push('console: ' + message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && !/fonts.googleapis.com/.test(response.url())) errors.push('http ' + response.status() + ' ' + response.url());
  });
  page.on('requestfailed', (request) => {
    if (!/fonts.googleapis.com/.test(request.url())) errors.push('requestfailed ' + request.url());
  });
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  return page;
}

async function audit(page, label) {
  return page.evaluate((label) => {
    const panel = document.getElementById('heatPanel');
    const rect = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right, bottom: box.bottom };
    };
    const clipped = [];
    panel.querySelectorAll('*').forEach((node) => {
      if (!node.getClientRects().length) return;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.overflow === 'visible' || style.textOverflow === 'ellipsis') return;
      if (node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1) {
        clipped.push((node.className || node.tagName) + ' ' + node.scrollWidth + '>' + node.clientWidth);
      }
    });
    const cards = Array.from(panel.querySelectorAll('.heat-hand .heat-card')).map((node) => node.getBoundingClientRect());
    let overlaps = 0;
    for (let i = 0; i < cards.length; i += 1) {
      for (let j = i + 1; j < cards.length; j += 1) {
        const a = cards[i];
        const b = cards[j];
        if (a.x < b.right - 1 && b.x < a.right - 1 && a.y < b.bottom - 1 && b.y < a.bottom - 1) overlaps += 1;
      }
    }
    const board = rect('#heatBoard');
    const dock = rect('#heatDock');
    const racers = rect('#heatRacers');
    const status = rect('.heat-status');
    const hit = (a, b) => !!a && !!b && a.x < b.right - 1 && b.x < a.right - 1 && a.y < b.bottom - 1 && b.y < a.bottom - 1;
    const help = rect('#heatHelpBtn');
    const explain = rect('#heatExplainBtn');
    const reconnect = rect('#gameReconnectBtn');
    const hint = rect('#heatHintBtn');
    return {
      label,
      width: window.innerWidth,
      height: window.innerHeight,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      panelOverflow: panel.scrollWidth > panel.clientWidth + 1,
      clipped,
      handCount: cards.length,
      handOverlaps: overlaps,
      minCardWidth: cards.length ? Math.round(Math.min(...cards.map((card) => card.width))) : 0,
      boardInside: !!board && board.x >= -1 && board.right <= window.innerWidth + 1,
      boardOverlapsStatus: hit(board, status),
      boardOverlapsRacers: hit(board, racers),
      boardOverlapsDock: hit(board, dock),
      racersOverlapDock: hit(racers, dock),
      headerOnOneLine: !!help && !!reconnect
        && Math.abs(help.y + help.height / 2 - reconnect.y - reconnect.height / 2) < 6
        && help.height < 48 && reconnect.height < 48
        && document.getElementById('heatHelpBtn').getClientRects().length === 1,
      hintLeftOfHelp: !!hint && !!help && hint.x + hint.width <= help.x + 1
        && Math.abs(hint.y + hint.height / 2 - help.y - help.height / 2) < 6,
      explainVisible: !!explain && explain.width > 0 && explain.height > 0
        && document.getElementById('heatExplainBtn').getClientRects().length === 1,
      headerVisible: getComputedStyle(document.getElementById('heatHeaderActions')).display !== 'none',
      pageHeight: document.documentElement.scrollHeight,
      cars: panel.querySelectorAll('.heat-car').length,
      corners: panel.querySelectorAll('.heat-sign').length,
    };
  }, label);
}

function checkLayout(row) {
  assert.equal(row.pageOverflow, false, 'page overflow ' + row.label);
  assert.equal(row.panelOverflow, false, 'panel overflow ' + row.label);
  assert.deepEqual(row.clipped, [], 'clipped content ' + row.label);
  assert.equal(row.handOverlaps, 0, 'hand overlap ' + row.label);
  assert.equal(row.boardInside, true, 'board outside viewport ' + row.label);
  assert.equal(row.boardOverlapsStatus, false, 'board overlaps status ' + row.label);
  assert.equal(row.boardOverlapsRacers, false, 'board overlaps racers ' + row.label);
  assert.equal(row.boardOverlapsDock, false, 'dock covers board ' + row.label);
  assert.equal(row.racersOverlapDock, false, 'dock covers racers ' + row.label);
  assert.equal(row.headerOnOneLine, true, 'header wraps ' + row.label);
  assert.equal(row.headerVisible, true, 'header hidden ' + row.label);
  assert.equal(row.explainVisible, true, 'explain button ' + row.label);
  assert.equal(row.hintLeftOfHelp, true, 'hint button ' + row.label);
  assert.equal(row.cars, 3, 'cars ' + row.label);
  assert.equal(row.corners, cornerCount, 'corner signs ' + row.label);
  if (row.handCount) assert.ok(row.minCardWidth >= 30, 'card too small ' + row.label);
}

// Open Hint and read what it advises. Returns the ranked items and the dialog fit.
async function hintAudit(page) {
  await page.click('#heatHintBtn');
  await page.waitForSelector('dialog.obg-hint-dialog[open]');
  return page.evaluate(() => {
    const dialog = document.querySelector('dialog.obg-hint-dialog[open]');
    const items = Array.from(dialog.querySelectorAll('.heat-hint-list > li'));
    const box = dialog.getBoundingClientRect();
    return {
      now: dialog.querySelector('.heat-hint-now').textContent,
      count: items.length,
      ranks: items.map((li) => li.querySelector('.heat-hint-rank').textContent),
      titles: items.map((li) => li.querySelector('.heat-hint-head').textContent),
      reasons: items.map((li) => li.querySelectorAll('.heat-hint-why li').length),
      fits: box.left >= -1 && box.right <= window.innerWidth + 1 && box.top >= -1,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
}

// One decision step for the human on this page. Returns what it did.
async function driveStep(page, options) {
  return page.evaluate(async (options) => {
    const dock = document.getElementById('heatDock');
    if (!dock) return 'wait';
    if (typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.status === 'game_over') return 'done';
    const round = document.getElementById('heatRound').textContent;
    const confirm = dock.querySelector('[data-heat-commit="confirm_end"]');
    if (confirm && !confirm.disabled) { confirm.click(); return 'confirm'; }
    const next = dock.querySelector('[data-heat-commit="next_round"]');
    if (next && !next.disabled) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (document.getElementById('heatRound').textContent !== round) return 'round-advanced';
      if (!window.__heatPause) {
        window.__heatPause = round;
        window.__heatReviewRows = dock.querySelectorAll('.heat-review li').length;
      }
      if (options.holdNext) return 'next-ready';
      next.click();
      return 'next';
    }
    const slip = dock.querySelector('[data-heat-slip="no"]');
    if (slip && !slip.disabled) { slip.click(); return 'slip-no'; }
    const discard = dock.querySelector('[data-heat-commit="discard"]');
    if (discard && !discard.disabled) {
      const unwanted = dock.querySelector('.heat-hand .heat-card:not([disabled]):not(.selected)');
      if (options.holdDiscard && !window.__heatDiscardShot) { window.__heatDiscardShot = true; return 'discard-ready'; }
      if (unwanted && !dock.querySelector('.heat-hand .heat-card.selected')) { unwanted.click(); return 'discard-card'; }
      discard.click();
      return 'discard';
    }
    const react = dock.querySelector('[data-heat-commit="react"]');
    if (react && !react.disabled) {
      if (options.holdReact && !window.__heatReactShot) { window.__heatReactShot = true; return 'react-ready'; }
      const cool = dock.querySelector('[data-heat-effect="cooldown"]:not([disabled])');
      if (cool) { cool.click(); return 'cooldown'; }
      const boost = dock.querySelector('[data-heat-effect="boost"]:not([disabled])');
      if (boost && options.boost) { boost.click(); return 'boost'; }
      react.click();
      return 'react';
    }
    const plan = dock.querySelector('[data-heat-commit="plan"]');
    if (plan) {
      if (!plan.disabled) { plan.click(); return 'plan'; }
      const fresh = dock.querySelector('.heat-hand .heat-card:not([disabled]):not(.selected)');
      if (fresh) { fresh.click(); return 'card'; }
      const picked = dock.querySelector('.heat-hand .heat-card.selected:not([disabled])');
      if (picked) { picked.click(); return 'card'; }
      return 'wait';
    }
    if (dock.textContent.includes('All results confirmed')) return 'done';
    return 'wait';
  }, options);
}

(async () => {
  fs.mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const report = { widths: [], notes: {} };
  try {
    const dp = await open(browser, { viewport: { width: 1440, height: 950 } }, errors);
    const mp = await open(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, errors);

    await dp.evaluate((track) => socket.emit('room:create', { name: 'Heat QA', game_type: 'heat', config: { track, laps: 1 } }), track);
    await dp.waitForFunction(() => roomSessionReady && currentGameType === 'heat');
    await dp.waitForFunction(() => isGameAssetsLoaded('heat'));
    const roomId = await dp.evaluate(() => roomId);

    await dp.evaluate(() => setRoomControlsCollapsed(false));
    for (const [defaultTrack, laps] of Object.entries({ usa: 2, france: 2, great_britain: 2, italy: 3 })) {
      await dp.selectOption('#heatTrack', defaultTrack);
      assert.equal(await dp.inputValue('#heatLaps'), String(laps), defaultTrack + ' default laps');
    }
    await dp.selectOption('#heatTrack', track);
    await dp.selectOption('#heatLaps', '1');
    await dp.evaluate(() => setRoomControlsCollapsed(true));

    const lobby = await dp.evaluate(() => ({
      lobbyVisible: !document.getElementById('heatLobby').classList.contains('hidden'),
      configVisible: !document.getElementById('heatConfigBox').classList.contains('hidden'),
      tracks: Array.from(document.getElementById('heatTrack').options).map((option) => option.value),
      config: window.getHeatConfig(),
      title: document.querySelector('.game-panel-title h2').textContent,
    }));
    assert.equal(lobby.lobbyVisible, true, 'lobby hidden');
    assert.equal(lobby.configVisible, true, 'room config hidden');
    assert.deepEqual(lobby.tracks, ['usa', 'france', 'great_britain', 'italy']);
    assert.deepEqual(lobby.config, { track, laps: 1 });
    report.notes.lobby = lobby;

    await mp.evaluate((id) => socket.emit('room:join', { room_id: id, name: 'Mobile QA' }), roomId);
    await mp.waitForFunction(() => roomSessionReady && currentGameType === 'heat');
    await mp.waitForFunction(() => isGameAssetsLoaded('heat'));
    await dp.evaluate((id) => socket.emit('room:add_bot', { room_id: id, name: 'Bot' }), roomId);
    await dp.waitForFunction(() => currentRoomState.players.length === 3);
    for (const page of [dp, mp]) {
      await page.evaluate((id) => socket.emit('room:ready', { room_id: id, ready: true }), roomId);
    }
    await dp.waitForFunction(() => currentRoomState.players.every((player) => player.ready || player.is_bot));
    await dp.evaluate((id) => socket.emit('room:start', { room_id: id, config: window.getHeatConfig() }), roomId);
    for (const page of [dp, mp]) {
      await page.waitForFunction(() => currentRoomState.status === 'in_game'
        && !document.getElementById('heatTable').classList.contains('hidden'));
      await page.waitForFunction(() => document.querySelectorAll('#heatBoard .heat-car').length === 3);
      await page.waitForFunction(() => document.querySelector('[data-heat-commit="plan"]'));
    }
    assert.equal(await dp.evaluate(() => document.getElementById('heatConfigBox').classList.contains('hidden')), true,
      'room config still visible in game');

    for (const [width, height] of [[1440, 950], [1024, 900]]) {
      await dp.setViewportSize({ width, height });
      await dp.waitForTimeout(450);
      await settle(dp);
      const row = await audit(dp, 'plan-' + width);
      report.widths.push(row);
      checkLayout(row);
      await dp.screenshot({ path: shots + '/heat-plan-' + width + '.png' });
    }
    for (const [width, height] of [[390, 844], [320, 844]]) {
      await mp.setViewportSize({ width, height });
      await mp.waitForTimeout(450);
      await settle(mp);
      const row = await audit(mp, 'plan-' + width);
      report.widths.push(row);
      checkLayout(row);
      await mp.screenshot({ path: shots + '/heat-plan-' + width + '.png' });
    }
    await dp.setViewportSize({ width: 1440, height: 950 });
    await mp.setViewportSize({ width: 390, height: 844 });
    await dp.waitForTimeout(300);

    // Help: tabs, language switch and Escape.
    await dp.click('#heatHelpBtn');
    await dp.waitForSelector('dialog.obg-help-dialog[open]');
    const help = await dp.evaluate(() => {
      const dialog = document.querySelector('dialog.obg-help-dialog[open]');
      return { tabs: dialog.querySelectorAll('[data-obg-help-tab]').length, zh: dialog.textContent.includes('基本规则') };
    });
    assert.ok(help.tabs >= 3, 'help tabs');
    assert.equal(help.zh, true, 'help zh');
    await dp.click('dialog.obg-help-dialog [data-obg-help-lang="en"]');
    assert.ok(await dp.evaluate(() => document.querySelector('dialog.obg-help-dialog[open]').textContent.includes('How you win')));
    await dp.keyboard.press('Escape');
    await dp.waitForFunction(() => !document.querySelector('dialog.obg-help-dialog[open]'));

    // Explain: a click explains without acting, Escape leaves the mode.
    await dp.click('#heatExplainBtn');
    await dp.waitForFunction(() => document.body.classList.contains('obg-explaining'));
    const gearBox = await dp.locator('[data-heat-gear="2"]').boundingBox();
    await dp.mouse.click(gearBox.x + gearBox.width / 2, gearBox.y + gearBox.height / 2);
    await dp.waitForSelector('dialog.obg-explain-dialog[open]');
    const explained = await dp.evaluate(() => ({
      text: document.querySelector('dialog.obg-explain-dialog .obg-explain-text').textContent,
      active: document.body.classList.contains('obg-explaining'),
      gear: document.querySelector('[data-heat-gear="2"]').getAttribute('aria-pressed'),
    }));
    assert.ok(explained.text.length > 10, 'explain text');
    assert.equal(explained.active, false, 'explain mode still on');
    assert.equal(explained.gear, 'false', 'explained click changed the gear');
    await dp.keyboard.press('Escape');
    await dp.waitForFunction(() => !document.querySelector('dialog.obg-explain-dialog[open]'));
    await dp.click('#heatExplainBtn');
    await dp.waitForFunction(() => document.body.classList.contains('obg-explaining'));
    await dp.keyboard.press('Escape');
    await dp.waitForFunction(() => !document.body.classList.contains('obg-explaining'));

    // Hint: left of the Help "?" button, prioritised actions with reasons, Escape closes.
    const hint = await hintAudit(dp);
    report.notes.planHint = hint;
    assert.equal(hint.fits, true, 'hint dialog outside viewport 1440');
    assert.equal(hint.pageOverflow, false, 'hint dialog overflows the page 1440');
    assert.ok(hint.count >= 2, 'hint items');
    assert.ok(hint.reasons.every((count) => count >= 1), 'every hint has a reason');
    assert.ok(/Best|首选/.test(hint.ranks[0]), 'first hint is the best option');
    await dp.screenshot({ path: shots + '/heat-hint-1440.png' });
    await dp.keyboard.press('Escape');
    await dp.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog[open]'));

    // Hint on mobile: the dialog stays inside the viewport at 390 and 320.
    for (const [width, height] of [[390, 844], [320, 844]]) {
      await mp.setViewportSize({ width, height });
      await mp.waitForTimeout(250);
      const row = await hintAudit(mp);
      report.notes['hint' + width] = row;
      assert.equal(row.fits, true, 'hint dialog outside viewport ' + width);
      assert.equal(row.pageOverflow, false, 'hint dialog overflows the page ' + width);
      assert.ok(row.count >= 2, 'mobile hint items ' + width);
      assert.ok(row.reasons.every((count) => count >= 1), 'mobile hint reasons ' + width);
      await mp.screenshot({ path: shots + '/heat-hint-' + width + '.png' });
      await mp.keyboard.press('Escape');
      await mp.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog[open]'));
    }
    await mp.setViewportSize({ width: 390, height: 844 });
    await mp.waitForTimeout(250);

    // Desktop hover tooltip.
    const racerBox = await dp.locator('.heat-racer').first().boundingBox();
    await dp.mouse.move(racerBox.x + 20, racerBox.y + racerBox.height / 2);
    await dp.waitForFunction(() => !document.getElementById('heatTooltip').classList.contains('hidden'));
    assert.ok(await dp.evaluate(() => document.getElementById('heatTooltip').textContent.includes('gear')));
    await dp.mouse.move(4, 4);
    await dp.waitForFunction(() => document.getElementById('heatTooltip').classList.contains('hidden'));

    // Selection: tap empty board space and Escape both clear it.
    await dp.locator('.heat-hand .heat-card:not([disabled])').first().click();
    assert.equal(await dp.locator('.heat-hand .heat-card.selected').count(), 1);
    const boardBox = await dp.locator('#heatBoard').boundingBox();
    await dp.mouse.click(boardBox.x + 5, boardBox.y + 5);
    assert.equal(await dp.locator('.heat-hand .heat-card.selected').count(), 0, 'board tap did not clear');
    await dp.locator('.heat-hand .heat-card:not([disabled])').first().click();
    await dp.keyboard.press('Escape');
    assert.equal(await dp.locator('.heat-hand .heat-card.selected').count(), 0, 'Escape did not clear');

    assert.equal(await dp.locator('[data-heat-discard]').count(), 0, 'planning must not allow discarding');
    assert.equal(await dp.locator('[data-heat-commit="discard"]').count(), 0, 'planning must not refill');

    // Mobile: tap tooltip auto-hides, dock collapses to show the board.
    const carBox = await mp.locator('.heat-car').first().boundingBox();
    await mp.touchscreen.tap(carBox.x + carBox.width / 2, carBox.y + carBox.height / 2);
    await mp.waitForFunction(() => !document.getElementById('heatTooltip').classList.contains('hidden'));
    await mp.waitForTimeout(3300);
    await mp.waitForFunction(() => document.getElementById('heatTooltip').classList.contains('hidden'));
    await mp.tap('[data-heat-dock-toggle]');
    await mp.waitForFunction(() => document.getElementById('heatDock').classList.contains('collapsed'));
    const collapsed = await audit(mp, 'collapsed-390');
    assert.equal(collapsed.boardOverlapsDock, false, 'collapsed dock covers board');
    await mp.screenshot({ path: shots + '/heat-dock-collapsed-390.png' });
    await mp.tap('[data-heat-dock-toggle]');
    await mp.waitForFunction(() => !document.getElementById('heatDock').classList.contains('collapsed'));

    // Race to the end. The first review and the first React get a screenshot.
    const started = Date.now();
    const raceMs = Number(process.env.HEAT_RACE_MS || 300000);
    let reviewShot = false;
    let reactShot = false;
    let discardShot = false;
    let finished = false;
    let lastLog = 0;
    const snap = (page) => page.evaluate(() => {
      const dock = document.getElementById('heatDock');
      const head = dock.querySelector('.heat-dock-head');
      return {
        round: document.getElementById('heatRound').textContent,
        state: document.getElementById('heatState').textContent,
        head: head ? head.textContent : '',
        buttons: Array.from(dock.querySelectorAll('button')).map((button) => (button.dataset.heatCommit || button.dataset.heatEffect || button.dataset.heatSlip || button.dataset.heatGear || 'card') + (button.disabled ? ':off' : ':on')).join(' '),
        selected: dock.querySelectorAll('.heat-card.selected').length,
        cards: dock.querySelectorAll('.heat-hand .heat-card').length,
        status: currentRoomState && currentRoomState.status,
      };
    });
    while (!finished && Date.now() - started < raceMs) {
      const desktop = await driveStep(dp, { boost: true, holdNext: !reviewShot, holdReact: !reactShot, holdDiscard: !discardShot });
      if (desktop === 'next-ready') {
        await dp.setViewportSize({ width: 1024, height: 900 });
        await dp.waitForTimeout(400);
        const row = await audit(dp, 'review-1024');
        report.widths.push(row);
        checkLayout(row);
        await dp.screenshot({ path: shots + '/heat-review-1024.png' });
        await mp.waitForTimeout(200);
        await mp.screenshot({ path: shots + '/heat-review-390.png' });
        await dp.setViewportSize({ width: 1440, height: 950 });
        await dp.waitForTimeout(250);
        const roundHint = await hintAudit(dp);
        report.notes.roundHint = roundHint;
        assert.ok(/Best|首选/.test(roundHint.ranks[0]) && /Next Round/.test(roundHint.titles[0]), 'round-over hint');
        assert.ok(roundHint.reasons.every((count) => count >= 1), 'round-over hint reasons');
        await dp.keyboard.press('Escape');
        await dp.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog[open]'));
        reviewShot = true;
      } else if (desktop === 'react-ready') {
        // Cooldown must start preselected at the highest available amount.
        const cool = await dp.evaluate(() => {
          const row = document.querySelector('.heat-cool');
          return row ? { value: Number(row.querySelector('b').textContent), note: row.querySelector('small').textContent } : null;
        });
        if (cool) assert.equal(cool.value, Number((cool.note.match(/max (\d+)/) || [])[1] || 0), 'cooldown default is not the maximum');
        for (const [width, height] of [[1440, 950], [1024, 900], [390, 844], [320, 844]]) {
          await dp.setViewportSize({ width, height });
          await dp.waitForTimeout(250);
          const row = await audit(dp, 'react-' + width);
          report.widths.push(row);
          await dp.screenshot({ path: shots + '/heat-react-' + width + '.png' });
          checkLayout(row);
        }
        await dp.setViewportSize({ width: 1440, height: 950 });
        await dp.waitForTimeout(250);
        const reactHint = await hintAudit(dp);
        report.notes.reactHint = reactHint;
        assert.ok(reactHint.count >= 2, 'react hint items');
        assert.ok(reactHint.reasons.every((count) => count >= 1), 'react hint reasons');
        assert.ok(/Best|首选/.test(reactHint.ranks[0]), 'react hint starts with the best option');
        assert.ok(/先 |First |Finish reacting/.test(reactHint.titles[0]), 'react hint names the next action');
        assert.ok(reactHint.ranks.some((rank) => /局势|Situation/.test(rank)), 'react hint describes the situation');
        await dp.screenshot({ path: shots + '/heat-hint-react-1440.png' });
        await dp.keyboard.press('Escape');
        await dp.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog[open]'));
        reactShot = true;
      } else if (desktop === 'discard-ready') {
        for (const [width, height] of [[1440, 950], [1024, 900], [390, 844], [320, 844]]) {
          await dp.setViewportSize({ width, height });
          await dp.waitForTimeout(250);
          const row = await audit(dp, 'discard-' + width);
          report.widths.push(row);
          checkLayout(row);
          await dp.screenshot({ path: shots + '/heat-discard-' + width + '.png' });
        }
        const discardHint = await hintAudit(dp);
        report.notes.discardHint = discardHint;
        assert.equal(discardHint.fits, true, 'discard hint outside viewport 320');
        assert.equal(discardHint.pageOverflow, false, 'discard hint overflows the page 320');
        assert.ok(discardHint.count >= 1, 'discard hint items');
        assert.ok(/Best|首选/.test(discardHint.ranks[0]), 'discard hint starts with the best option');
        assert.ok(/弃|Discard|Keep/.test(discardHint.titles[0]), 'discard hint names the discard choice');
        assert.ok(discardHint.reasons.every((count) => count >= 1), 'discard hint reasons');
        await dp.screenshot({ path: shots + '/heat-hint-discard-320.png' });
        await dp.keyboard.press('Escape');
        await dp.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog[open]'));
        const handCount = await dp.locator('.heat-hand .heat-card').count();
        assert.ok(handCount < 7, 'discard decision must precede the refill');
        await dp.locator('.heat-hand .heat-card:not([disabled])').first().click();
        assert.equal(await dp.locator('.heat-hand .heat-card.selected').count(), 1, 'discard selection');
        await dp.keyboard.press('Escape');
        assert.equal(await dp.locator('.heat-hand .heat-card.selected').count(), 0, 'discard Escape');
        await dp.click('#heatExplainBtn');
        await dp.click('[data-heat-commit="discard"]');
        await dp.waitForSelector('dialog.obg-explain-dialog[open]');
        assert.equal(await dp.locator('.heat-hand .heat-card').count(), handCount, 'Explain must not discard or refill');
        await dp.keyboard.press('Escape');
        await dp.setViewportSize({ width: 1440, height: 950 });
        discardShot = true;
      }
      const mobile = await driveStep(mp, { boost: false, holdNext: false, holdReact: false });
      if (desktop === 'done' && mobile === 'done') finished = true;
      if (process.env.HEAT_DEBUG && Date.now() - lastLog > 4000) {
        lastLog = Date.now();
        console.log('DEBUG ' + JSON.stringify({ desktop: await snap(dp), mobile: await snap(mp), step: [desktop, mobile], errors: errors.slice(-4) }));
      }
      await dp.waitForTimeout(110);
    }
    assert.equal(finished, true, 'race did not finish');
    assert.equal(discardShot, true, 'discard phase was not checked');
    const pause = await dp.evaluate(() => ({ round: window.__heatPause, rows: window.__heatReviewRows }));
    assert.equal(pause.round, 'ROUND 1', 'round advanced before Next Round');
    assert.equal(pause.rows, 3, 'review rows');
    report.notes.pause = pause;

    const final = await dp.evaluate(() => ({
      rows: document.querySelectorAll('.heat-final tbody tr').length,
      text: document.getElementById('heatDock').textContent,
      status: currentRoomState.status,
    }));
    assert.equal(final.rows, 3, 'final rows');
    assert.ok(final.text.includes('wins'), 'winner line');
    assert.equal(final.status, 'game_over', 'room status');
    report.notes.final = { rows: final.rows };
    await dp.screenshot({ path: shots + '/heat-final-1440.png' });
    await mp.screenshot({ path: shots + '/heat-final-390.png' });

    assert.deepEqual(errors, [], 'page errors');
    console.log(JSON.stringify(report, null, 1));
    console.log('HEAT_BROWSER_OK');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
