const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/perfect-mismatch-ui';
const fixtures = JSON.parse(execFileSync('python3', ['tests/perfect_mismatch_browser_fixtures.py'], { encoding: 'utf8' }));
const SHOT_STATES = ['leader_start', 'guessing_guesser', 'ready_reveal', 'reveal_leader', 'final_review_leader', 'game_over', 'six_guesser', 'six_final'];
const WAITING_STATES = ['leader_start_guesser', 'spectator', 'reveal_spectator', 'final_review_confirmed'];
const HELP_DIALOG = 'dialog.obg-help-dialog:not(.obg-hint-dialog):not(.obg-explain-dialog)';

async function layout(page, label) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const bad = [];
    const describe = (node) => {
      const name = (node.id ? '#' + node.id : '')
        + (typeof node.className === 'string' && node.className.trim() ? '.' + node.className.trim().split(/\s+/).join('.') : '');
      return name || node.tagName;
    };
    const hidden = (node) => node.closest('.hidden, dialog:not([open])');
    for (const node of document.querySelectorAll('#mismatchPanel *, dialog[open].mismatch-dialog *, #mismatchHeaderActions *')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || hidden(node)) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push('viewport: ' + describe(node));
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2
          && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push('overflow: ' + describe(node));
    }
    const groups = [
      '.mismatch-status', '.mismatch-status > *', '.mismatch-words', '.mismatch-word',
      '.mismatch-sliders', '.mismatch-slider-row', '.mismatch-slider-top', '.mismatch-actions',
      '.mismatch-players', '.mismatch-player',
      'dialog[open].mismatch-dialog .mismatch-result-list',
      'dialog[open].mismatch-dialog .mismatch-result-row',
      'dialog[open].mismatch-dialog .mismatch-dialog-buttons',
      'dialog[open].mismatch-dialog .mismatch-final-rounds > li',
    ];
    for (const selector of groups) {
      for (const node of document.querySelectorAll(selector)) {
        if (hidden(node)) continue;
        const boxes = [...node.children]
          .filter((child) => !child.matches('.mismatch-word-confirm'))
          .map((child) => child.getBoundingClientRect())
          .filter((box) => box.width && box.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            const overlapX = Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left);
            const overlapY = Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top);
            if (overlapX > 2 && overlapY > 2) bad.push('overlap: ' + selector);
          }
        }
      }
    }
    // Explain may be docked into Room Controls by the shared shell, so only the
    // buttons that are still inside the game header take part in this check.
    const ids = ['gameReconnectBtn'].concat(Array.from(document.querySelectorAll('#mismatchHeaderActions button')).map((node) => node.id));
    const header = ids
      .map((id) => document.getElementById(id))
      .filter(Boolean)
      .map((node) => ({ id: node.id, box: node.getBoundingClientRect() }))
      .filter((entry) => entry.box.width && entry.box.height);
    for (const entry of header) {
      const first = header[0].box;
      if (Math.abs(first.top + first.height / 2 - entry.box.top - entry.box.height / 2) > 3) bad.push('header wraps: ' + entry.id);
      if (entry.box.right > innerWidth + 1 || entry.box.left < -1) bad.push('header offscreen: ' + entry.id);
    }
    const byId = Object.fromEntries(header.map((entry) => [entry.id, entry.box]));
    if (byId.mismatchHintBtn && byId.mismatchHelpBtn && byId.mismatchHintBtn.left > byId.mismatchHelpBtn.left) bad.push('Hint must sit left of Help');
    if (byId.mismatchHelpBtn && byId.mismatchExplainBtn && byId.mismatchHelpBtn.left > byId.mismatchExplainBtn.left) bad.push('Help must sit left of Explain');
    for (const dialog of document.querySelectorAll('dialog[open]')) {
      const box = dialog.getBoundingClientRect();
      if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1) bad.push('dialog outside viewport: ' + describe(dialog));
    }
    return { scroll: document.documentElement.scrollWidth > innerWidth, bad: [...new Set(bad)] };
  });
  if (issues.scroll || issues.bad.length) await page.screenshot({ path: output + '/failure-' + label + '.png', fullPage: true });
  assert.deepEqual(issues, { scroll: false, bad: [] }, label);
}

const withinViewport = (locator) => locator.evaluate((node) => {
  const box = node.getBoundingClientRect();
  return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
});

(async () => {
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const pages = [];
    for (const touch of [false, true]) {
      const context = await browser.newContext({ viewport: { width: touch ? 390 : 1440, height: 844 }, hasTouch: touch });
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
      pages.push(page);
    }
    const host = pages[0];
    const guest = pages[1];

    // --- real two-player match -------------------------------------------
    await host.evaluate(() => socket.emit('room:create', { name: 'Alexandria the Explorer', game_type: 'perfect_mismatch' }));
    await host.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('perfect_mismatch'));
    const room = await host.evaluate(() => roomId);
    await guest.evaluate((id) => socket.emit('room:join', { room_id: id, name: 'Benedict of the Green Valley' }), room);
    await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('perfect_mismatch'));
    for (const page of pages) await page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await host.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every((player) => player.ready));
    await host.evaluate(() => socket.emit('room:start', { config: { slider_count: 3 } }));
    for (const page of pages) {
      await page.waitForFunction(() => lastGameStatePayload && lastGameStatePayload.game_type === 'perfect_mismatch' && lastGameStatePayload.view);
      await page.evaluate(() => setRoomControlsCollapsed(true));
    }
    assert.equal(await host.locator('#mismatchHeaderActions').isVisible(), true);
    const headerIds = await host.locator('#mismatchHeaderActions button').evaluateAll((nodes) => nodes.map((node) => node.id));
    assert.ok(headerIds.indexOf('mismatchHintBtn') >= 0 && headerIds.indexOf('mismatchHelpBtn') > headerIds.indexOf('mismatchHintBtn'), 'Hint sits left of Help');
    assert.equal(await host.locator('#mismatchExplainBtn').isVisible(), true);

    async function setSlider(page, value, nextIndex) {
      const row = page.locator('.mismatch-slider-row.is-active');
      await row.waitFor({ state: 'visible' });
      await row.locator('.mismatch-range').evaluate((el, v) => {
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
      await row.locator('button.mismatch-btn').click();
      await page.waitForFunction((index) => lastGameStatePayload.view.active_slider_index === index, nextIndex);
    }

    async function lockWord(page, index) {
      await page.waitForFunction(() => (lastGameStatePayload.view.legal_actions || []).includes('submit_guess'));
      await page.locator('.mismatch-word[role="button"][data-mismatch-word="' + index + '"]').click();
      await page.locator('[data-mismatch-lock="' + index + '"]').click();
      await page.waitForFunction(() => !!lastGameStatePayload.view.your_guess);
    }

    async function playRound() {
      const view = await host.evaluate(() => lastGameStatePayload.view);
      const ids = await Promise.all(pages.map((page) => page.evaluate(() => lastGameStatePayload.view.you)));
      const leader = pages[ids.indexOf(view.leader_id)];
      const guesser = pages[1 - ids.indexOf(view.leader_id)];
      assert.ok(leader, 'leader page');
      for (let index = 0; index < 3; index += 1) await setSlider(leader, (index * 3 + 2) % 11, index + 1);
      await lockWord(guesser, 0);
      await leader.locator('[data-mismatch-action="reveal"]').click();
      for (const page of pages) await page.waitForFunction(() => ['reveal', 'final_review'].includes(lastGameStatePayload.view.phase));
    }

    await playRound();
    for (const page of pages) {
      await page.waitForSelector('dialog.mismatch-dialog[open]');
      assert.match(await page.locator('#mismatchDialogTitle').innerText(), /Round 1 results/);
      assert.equal(await page.locator('[data-mismatch-dialog="next_round"]').isEnabled(), true);
    }
    await host.locator('[data-mismatch-dialog="next_round"]').click();
    await host.waitForFunction(() => (lastGameStatePayload.view.ready || []).length === 1 && lastGameStatePayload.view.phase === 'reveal');
    assert.match(await host.locator('#mismatchPrompt').innerText(), /Waiting for everyone \(1\/2\)/);
    assert.equal(await host.locator('[data-mismatch-dialog="next_round"]').count(), 0);
    await guest.locator('[data-mismatch-dialog="next_round"]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.round === 2 && lastGameStatePayload.view.phase === 'leader_set');

    await playRound();
    for (const page of pages) {
      await page.waitForSelector('dialog.mismatch-dialog[open]');
      assert.match(await page.locator('#mismatchDialogTitle').innerText(), /Final scores/);
      assert.equal(await page.locator('[data-mismatch-dialog="play_again"]').count(), 0);
      assert.equal(await page.locator('dialog.mismatch-dialog .mismatch-final-table tbody tr').count(), 2);
    }
    await host.locator('[data-mismatch-dialog="confirm_end"]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.phase === 'final_review' && (lastGameStatePayload.view.legal_actions || []).length === 0);
    assert.equal(await host.locator('[data-mismatch-dialog="play_again"]').count(), 0);
    assert.equal(await host.evaluate(() => lastGameStatePayload.view.game_over), false);
    await guest.locator('[data-mismatch-dialog="confirm_end"]').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload.view.game_over === true && lastGameStatePayload.view.phase === 'game_over');
    assert.equal(await host.locator('[data-mismatch-dialog="play_again"]').isEnabled(), true);
    await host.locator('[data-mismatch-dialog="play_again"]').click();
    for (const page of pages) {
      await page.waitForFunction(() => lastGameStatePayload.view.round === 1 && lastGameStatePayload.view.phase === 'leader_set' && lastGameStatePayload.view.game_over === false);
    }

    // --- deterministic fixtures with socket.emit captured -------------------
    for (const page of pages) {
      await page.evaluate(() => {
        window.mmCaptured = [];
        socket.emit = (event, payload) => { window.mmCaptured.push({ event, payload }); };
      });
    }
    const render = (page, view) => page.evaluate((payload) => renderMismatchGameState(payload), { room_id: room, game_type: 'perfect_mismatch', view });
    const actions = (page) => page.evaluate(() => window.mmCaptured.filter((entry) => entry.event === 'game:action').map((entry) => entry.payload.action));
    const decisionControls = (page) => page.locator('.mismatch-word[role="button"], .mismatch-range:not([disabled]), [data-mismatch-action="reveal"]').count();

    const measures = [];
    for (const width of [320, 390, 1024, 1440]) {
      await host.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      await host.waitForTimeout(200);
      // The shared shell docks Explain into Room Controls; it must stay visible and drawn.
      assert.equal(await host.locator('#mismatchExplainBtn').isVisible(), true, 'Explain visible at ' + width);
      assert.ok(await host.locator('#mismatchExplainBtn').evaluate((node) => parseFloat(getComputedStyle(node, '::before').borderTopWidth) > 0), 'Explain keeps the shared magnifier at ' + width);
      for (const [state, view] of Object.entries(fixtures)) {
        await render(host, view);
        await host.evaluate(() => window.scrollTo(0, 0));
        await host.waitForTimeout(40);
        await layout(host, state + '-' + width);
        const legal = view.legal_actions || [];
        if (WAITING_STATES.includes(state) || state === 'guessing_locked') {
          assert.equal(await decisionControls(host), 0, state + ': no decision controls while waiting');
        }
        if (legal.includes('submit_guess')) assert.equal(await host.locator('.mismatch-word[role="button"]').count(), 5, state + ': five pickable words');
        if (view.you === view.leader_id && !['reveal', 'final_review', 'game_over'].includes(view.phase)) {
          assert.equal(await host.locator('.mismatch-word[role="button"]').count(), 0, state + ': leader never picks a word');
        }
        if (['reveal', 'final_review', 'game_over'].includes(view.phase)) {
          assert.equal(await host.locator('dialog.mismatch-dialog[open]').count(), 1, state + ': review dialog');
          assert.equal(await host.locator('[data-mismatch-explain="word_target"]').count(), 1, state + ': target word is public after reveal');
        } else if (!Number.isInteger(view.target_index)) {
          assert.equal(await host.locator('[data-mismatch-explain="word_target"]').count(), 0, state + ': target word stays hidden');
        }
        if (state === 'reveal_confirmed') {
          assert.equal(await host.locator('[data-mismatch-dialog="next_round"]').count(), 0);
          assert.match(await host.locator('dialog.mismatch-dialog .mismatch-dialog-foot').innerText(), /Waiting for others/);
        }
        if (state === 'final_review_confirmed') {
          assert.equal(await host.locator('[data-mismatch-dialog="confirm_end"]').count(), 0);
          assert.equal(await host.locator('[data-mismatch-dialog="play_again"]').count(), 0);
        }
        if (state === 'game_over') assert.equal(await host.locator('[data-mismatch-dialog="play_again"]').isEnabled(), true);
        if (SHOT_STATES.includes(state)) {
          await host.screenshot({ path: output + '/' + state + '-' + width + '.png', fullPage: true });
          const size = await host.locator('#mismatchPanel').boundingBox();
          measures.push({ state, width, height: Math.ceil(size.height) });
        }
      }
      await render(host, fixtures.guessing_guesser);
      await host.locator('.mismatch-word[role="button"][data-mismatch-word="2"]').click();
      assert.equal(await host.locator('[data-mismatch-confirm]').count(), 1);
      await layout(host, 'confirm-' + width);
      await host.screenshot({ path: output + '/confirm-' + width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
      assert.equal(await host.locator('[data-mismatch-confirm]').count(), 0, 'Escape clears the word selection');
    }
    fs.writeFileSync(output + '/measurements.json', JSON.stringify(measures, null, 2));

    // --- interactions (host, phone width) -----------------------------------
    await host.setViewportSize({ width: 390, height: 844 });
    await render(host, fixtures.guessing_guesser);
    await host.locator('.mismatch-word[role="button"][data-mismatch-word="1"]').click();
    assert.equal(await host.locator('[data-mismatch-confirm]').count(), 1);
    assert.equal(await host.locator('[data-mismatch-lock="1"]').count(), 1);
    assert.deepEqual(await actions(host), [], 'selecting a word never submits it');
    await host.locator('[data-mismatch-cancel]').click();
    assert.equal(await host.locator('[data-mismatch-confirm]').count(), 0);
    await host.locator('.mismatch-word[role="button"][data-mismatch-word="1"]').click();
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('[data-mismatch-confirm]').count(), 0);
    await host.locator('.mismatch-word[role="button"][data-mismatch-word="3"]').click();
    await host.locator('#mismatchPrompt').click();
    assert.equal(await host.locator('[data-mismatch-confirm]').count(), 0, 'clicking the board clears the selection');
    const dragged = host.locator('.mismatch-word[role="button"][data-mismatch-word="0"]');
    await dragged.dispatchEvent('pointerdown', { pointerId: 1, clientX: 40, clientY: 300 });
    await dragged.dispatchEvent('pointerup', { pointerId: 1, clientX: 40, clientY: 360 });
    await dragged.dispatchEvent('click');
    assert.equal(await host.locator('[data-mismatch-confirm]').count(), 0, 'scrolling does not select a word');
    await host.locator('.mismatch-word[role="button"][data-mismatch-word="1"]').click();
    await host.locator('[data-mismatch-lock="1"]').click();
    assert.deepEqual(await actions(host), [{ type: 'submit_guess', choice_index: 1 }]);
    assert.equal(await host.locator('[data-mismatch-confirm]').count(), 0);

    await render(host, fixtures.leader_start);
    const active = host.locator('.mismatch-slider-row.is-active');
    await active.locator('.mismatch-range').evaluate((el) => {
      el.value = '9';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await active.locator('.mismatch-slider-value').innerText(), '9');
    await active.locator('button.mismatch-btn').click();
    assert.deepEqual((await actions(host)).slice(-1), [{ type: 'set_slider', slider_index: 0, value: 9 }]);

    await render(host, fixtures.ready_reveal);
    await host.locator('[data-mismatch-action="reveal"]').click();
    assert.deepEqual((await actions(host)).slice(-1), [{ type: 'reveal' }]);

    await render(host, fixtures.reveal_leader);
    await host.waitForSelector('dialog.mismatch-dialog[open]');
    assert.match(await host.locator('dialog.mismatch-dialog .mismatch-result-hero').innerText(), /🎯/);
    await host.locator('[data-mismatch-dialog="next_round"]').click();
    assert.deepEqual((await actions(host)).slice(-1), [{ type: 'next_round' }]);
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('dialog.mismatch-dialog[open]').count(), 0, 'Escape closes the review dialog');
    await host.locator('[data-mismatch-action="review_results"]').click();
    assert.equal(await host.locator('dialog.mismatch-dialog[open]').count(), 1, 'Review results reopens the dialog');

    await render(host, fixtures.final_review_guesser);
    await host.waitForSelector('dialog.mismatch-dialog[open]');
    assert.equal(await host.locator('dialog.mismatch-dialog .mismatch-final-table thead th').count(), 4);
    assert.ok(await host.locator('dialog.mismatch-dialog .mismatch-final-rounds > li').count() >= 3);
    await host.locator('[data-mismatch-dialog="confirm_end"]').click();
    assert.deepEqual((await actions(host)).slice(-1), [{ type: 'confirm_end' }]);

    await render(host, fixtures.game_over);
    await host.waitForSelector('dialog.mismatch-dialog[open]');
    await host.locator('[data-mismatch-dialog="play_again"]').click();
    assert.deepEqual((await actions(host)).slice(-1), [{ type: 'play_again' }]);
    await host.keyboard.press('Escape');

    // --- Explain (designs/task40.md) ---------------------------------------
    const beforeExplain = (await actions(host)).length;
    await render(host, fixtures.guessing_leader);
    await host.locator('#mismatchExplainBtn').click();
    assert.equal(await host.locator('#mismatchExplainBtn').getAttribute('aria-pressed'), 'true');
    assert.equal(await host.evaluate(() => document.body.classList.contains('obg-explaining')), true);
    assert.ok(await host.locator('#mismatchPanel .obg-has-explanation').count() > 0);
    await host.locator('#mismatchCluesTitle').click();
    assert.equal(await host.locator('dialog.obg-explain-dialog[open]').count(), 0, 'elements without an explanation stay quiet');
    assert.equal(await host.locator('#mismatchExplainBtn').getAttribute('aria-pressed'), 'true');
    const disabled = host.locator('.mismatch-range:disabled').first();
    const disabledBox = await disabled.boundingBox();
    await host.mouse.click(disabledBox.x + disabledBox.width / 2, disabledBox.y + disabledBox.height / 2);
    await host.waitForSelector('dialog.obg-explain-dialog[open]');
    assert.match(await host.locator('dialog.obg-explain-dialog .obg-explain-text').innerText(), /0/);
    assert.equal(await host.locator('#mismatchExplainBtn').getAttribute('aria-pressed'), 'false');
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('dialog.obg-explain-dialog[open]').count(), 0);

    await render(host, fixtures.guessing_guesser);
    await host.locator('#mismatchExplainBtn').click();
    const word = host.locator('.mismatch-word[role="button"][data-mismatch-word="2"]');
    const wordBox = await word.boundingBox();
    await host.mouse.click(wordBox.x + wordBox.width / 2, wordBox.y + wordBox.height / 2);
    await host.waitForSelector('dialog.obg-explain-dialog[open]');
    assert.equal(await host.locator('[data-mismatch-confirm]').count(), 0, 'Explain never runs the control it describes');
    await host.keyboard.press('Escape');
    await host.locator('#mismatchExplainBtn').click();
    assert.equal(await host.locator('#mismatchExplainBtn').getAttribute('aria-pressed'), 'true');
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('#mismatchExplainBtn').getAttribute('aria-pressed'), 'false');
    assert.equal((await actions(host)).length, beforeExplain, 'Explain emits no game actions');

    // --- Hint / Help bilingual ---------------------------------------------
    await render(host, fixtures.guessing_guesser);
    await host.locator('#mismatchHintBtn').click();
    await host.waitForSelector('dialog.obg-hint-dialog[open]');
    await host.locator('dialog.obg-hint-dialog [data-obg-help-lang="zh"]').click();
    assert.match(await host.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /越早锁定越值钱/);
    await host.locator('dialog.obg-hint-dialog [data-obg-help-lang="en"]').click();
    assert.match(await host.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /Locking in early is worth more/);
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('dialog.obg-hint-dialog[open]').count(), 0);

    await host.locator('#mismatchHelpBtn').click();
    await host.waitForSelector(HELP_DIALOG + '[open]');
    assert.ok(await host.locator(HELP_DIALOG + ' [data-obg-help-tab]').count() >= 3);
    await host.locator(HELP_DIALOG + ' [data-obg-help-tab="scoring"]').click();
    await host.locator(HELP_DIALOG + ' [data-obg-help-lang="zh"]').click();
    assert.match(await host.locator(HELP_DIALOG).innerText(), /第 1 个锁定的人猜中得 3 分/);
    await host.locator(HELP_DIALOG + ' [data-obg-help-lang="en"]').click();
    assert.match(await host.locator(HELP_DIALOG).innerText(), /The first player to lock in scores 3/);
    await host.keyboard.press('Escape');
    assert.equal(await host.locator(HELP_DIALOG + '[open]').count(), 0);

    // --- tooltip ------------------------------------------------------------
    await render(host, fixtures.guessing_guesser);
    await host.locator('.mismatch-player').first().hover();
    await host.waitForSelector('#mismatchTip:not(.hidden)');
    assert.match(await host.locator('#mismatchTip').innerText(), /Alexandria the Explorer/);
    await host.waitForTimeout(3200);
    assert.equal(await host.locator('#mismatchTip').isVisible(), false);

    // --- touch (guest page) -------------------------------------------------
    await guest.setViewportSize({ width: 390, height: 844 });
    await render(guest, fixtures.guessing_guesser);
    await guest.locator('.mismatch-word[role="button"][data-mismatch-word="4"]').tap();
    assert.equal(await guest.locator('[data-mismatch-confirm]').count(), 1);
    await guest.locator('[data-mismatch-cancel]').tap();
    assert.equal(await guest.locator('[data-mismatch-confirm]').count(), 0);
    await guest.locator('.mismatch-player').first().tap();
    assert.match(await guest.locator('#mismatchTip').innerText(), /Alexandria the Explorer/);
    assert.deepEqual(await actions(guest), []);

    // Informational markers pop a tip; interactive word cards never do.
    await guest.locator('.mismatch-slider-value').first().tap();
    assert.match(await guest.locator('#mismatchTip').innerText(), /Value 8 of 10/);
    await guest.waitForTimeout(3200);
    assert.equal(await guest.locator('#mismatchTip').isVisible(), false);
    await guest.locator('.mismatch-word[role="button"]').first().tap();
    assert.equal(await guest.locator('[data-mismatch-confirm]').count(), 1);
    assert.equal(await guest.locator('#mismatchTip').isVisible(), false, 'interactive words never pop a tip');
    await guest.locator('[data-mismatch-cancel]').tap();

    // Explain from the docked Room Controls button on a phone.
    await guest.locator('#mismatchExplainBtn').tap();
    assert.equal(await guest.locator('#mismatchExplainBtn').getAttribute('aria-pressed'), 'true');
    const chip = guest.locator('.mismatch-player').first();
    const chipBox = await chip.boundingBox();
    await guest.touchscreen.tap(chipBox.x + chipBox.width / 2, chipBox.y + chipBox.height / 2);
    await guest.waitForSelector('dialog.obg-explain-dialog[open]');
    assert.match(await guest.locator('dialog.obg-explain-dialog .obg-explain-text').innerText(), /玩家|player/i);
    await guest.keyboard.press('Escape');
    assert.deepEqual(await actions(guest), []);

    // --- Hint / Help / Explain dialogs at phone and desktop widths ---------
    for (const width of [390, 1440]) {
      await host.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      await render(host, fixtures.guessing_guesser);
      await host.locator('#mismatchHintBtn').click();
      await host.waitForSelector('dialog.obg-hint-dialog[open]');
      await layout(host, 'hint-' + width);
      await host.screenshot({ path: output + '/hint-' + width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
      await host.locator('#mismatchHelpBtn').click();
      await host.waitForSelector(HELP_DIALOG + '[open]');
      await host.locator(HELP_DIALOG + ' [data-obg-help-tab="sliders"]').click();
      await layout(host, 'help-' + width);
      await host.screenshot({ path: output + '/help-' + width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
      await render(host, fixtures.guessing_leader);
      await host.locator('#mismatchExplainBtn').click();
      const range = host.locator('.mismatch-slider-row.is-active .mismatch-range');
      const rangeBox = await range.boundingBox();
      await host.mouse.click(rangeBox.x + rangeBox.width / 2, rangeBox.y + rangeBox.height / 2);
      await host.waitForSelector('dialog.obg-explain-dialog[open]');
      await layout(host, 'explain-' + width);
      await host.screenshot({ path: output + '/explain-' + width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
    }

    // --- short viewports ----------------------------------------------------
    for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 667 }]) {
      await host.setViewportSize(viewport);
      await render(host, fixtures.guessing_guesser);
      await host.locator('.mismatch-word[role="button"][data-mismatch-word="2"]').click();
      const lock = host.locator('[data-mismatch-lock="2"]');
      await lock.scrollIntoViewIfNeeded();
      assert.equal(await withinViewport(lock), true, 'Lock in reachable at ' + viewport.width);
      await layout(host, 'short-confirm-' + viewport.width);
      await host.screenshot({ path: output + '/short-confirm-' + viewport.width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
      await render(host, fixtures.reveal_leader);
      await host.waitForSelector('dialog.mismatch-dialog[open]');
      const next = host.locator('[data-mismatch-dialog="next_round"]');
      await next.scrollIntoViewIfNeeded();
      assert.equal(await withinViewport(next), true, 'Next Round reachable at ' + viewport.width);
      await layout(host, 'short-dialog-' + viewport.width);
      await host.screenshot({ path: output + '/short-dialog-' + viewport.width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
      await render(host, fixtures.guessing_guesser);
      await host.locator('#mismatchHintBtn').click();
      await host.waitForSelector('dialog.obg-hint-dialog[open]');
      await layout(host, 'short-hint-' + viewport.width);
      await host.screenshot({ path: output + '/short-hint-' + viewport.width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
      await host.locator('#mismatchHelpBtn').click();
      await host.waitForSelector(HELP_DIALOG + '[open]');
      await layout(host, 'short-help-' + viewport.width);
      await host.screenshot({ path: output + '/short-help-' + viewport.width + '.png', fullPage: true });
      await host.keyboard.press('Escape');
    }

    assert.deepEqual(errors, []);
    console.log('PASS: real 2-player match with all-player round/final confirmation, Play Again, in-place Lock in/Cancel/Escape, sliders, Explain, bilingual Hint/Help, tooltips, touch, 320/390/1024/1440px');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
