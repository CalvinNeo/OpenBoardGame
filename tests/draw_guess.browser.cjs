const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/draw-guess-qa/browser';
const errors = [];
const snapshots = {};
const names = ['Alice', 'Bob', 'Charlie', 'Diana'];

async function client(browser, width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 700 });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => { errors.push('Unexpected native dialog: ' + dialog.message()); dialog.dismiss(); });
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  return { context, page };
}

async function phase(page, expected, round = null) {
  await page.waitForFunction(({ expected, round }) => typeof currentDrawGuessView !== 'undefined'
    && currentDrawGuessView?.phase === expected && (round === null || currentDrawGuessView.round === round), { expected, round });
}

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function hasInk(page) {
  return page.evaluate(() => drawGuessCtx.getImageData(0, 0, drawGuessCanvas.width, drawGuessCanvas.height)
    .data.some((channel, index) => index % 4 < 3 && channel < 240));
}

async function stroke(page, outside = false) {
  const box = await page.locator('#drawGuessCanvas').boundingBox();
  await page.mouse.move(box.x + box.width * .2, box.y + box.height * .3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .6, box.y + box.height * .7, { steps: 6 });
  if (outside) await page.mouse.move(box.x + box.width + 8, box.y + box.height + 8);
  await page.mouse.up();
}

async function snapshot(page, label) {
  snapshots[label] = await page.evaluate(() => JSON.parse(JSON.stringify(currentDrawGuessView)));
}

async function audit(page, label) {
  await settle(page);
  const result = await page.evaluate(() => {
    const panel = document.getElementById('drawGuessPanel');
    const issues = [];
    for (const node of panel.querySelectorAll('*')) {
      if (!node.getClientRects().length) continue;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.left < -1 || box.right > innerWidth + 1) issues.push('outside viewport: ' + (node.id || node.className));
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2) issues.push('clipped: ' + (node.id || node.className));
    }
    const help = document.getElementById('drawGuessHelpBtn').getBoundingClientRect();
    const reconnect = document.getElementById('gameReconnectBtn').getBoundingClientRect();
    if (Math.abs(help.top + help.height / 2 - reconnect.top - reconnect.height / 2) > 3) issues.push('Help/Reconnect wrapped');
    const colors = [...document.querySelectorAll('.draw-guess-color')].map(node => node.getBoundingClientRect()).filter(box => box.width);
    if (colors.length && colors.some(box => Math.abs(box.top - colors[0].top) > 1)) issues.push('palette wrapped');
    return { pageOverflow: document.documentElement.scrollWidth > innerWidth, issues: [...new Set(issues)] };
  });
  if (result.pageOverflow || result.issues.length) await page.screenshot({ path: `${output}/failed-${label}.png`, fullPage: true });
  assert.equal(result.pageOverflow, false, label + ' page overflow');
  assert.deepEqual(result.issues, [], label);
}

async function clearAndDrawing(page) {
  await stroke(page, true);
  assert.equal(await hasInk(page), true);
  assert.equal(await page.evaluate(() => drawGuessIsDrawing), false, 'release outside ends the stroke');
  const original = await page.evaluate(() => drawGuessCanvas.toDataURL());
  await page.locator('#drawGuessClearBtn').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'drawGuessClearCancelBtn');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'drawGuessClearConfirmBtn');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'drawGuessClearCancelBtn');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#drawGuessClearConfirm').isVisible(), false);
  assert.equal(await page.evaluate(() => drawGuessCanvas.toDataURL()), original);
  await page.locator('#drawGuessClearBtn').click();
  await page.locator('#drawGuessClearCancelBtn').click();
  assert.equal(await hasInk(page), true);
  await page.locator('#drawGuessClearBtn').click();
  await page.locator('#drawGuessClearConfirm').click({ position: { x: 3, y: 3 } });
  assert.equal(await page.locator('#drawGuessClearConfirm').isVisible(), false);
  await page.locator('#drawGuessClearBtn').click();
  await page.locator('#drawGuessClearConfirmBtn').click();
  assert.equal(await hasInk(page), false, 'Clear actually wipes the bitmap');
  await page.locator('[data-color="#3b82f6"]').click();
  await page.locator('[data-size="9"]').click();
  await stroke(page);
  await page.locator('#drawGuessEraserBtn').click();
  assert.equal(await page.locator('#drawGuessEraserBtn').getAttribute('aria-pressed'), 'true');
  await stroke(page);
  assert.equal(await hasInk(page), false, 'eraser paints an opaque white background');
  await page.locator('#drawGuessEraserBtn').click();
  await stroke(page);
}

async function touchInteractions(page, context) {
  await show(page, 'draw');
  const session = await context.newCDPSession(page);
  const canvas = await page.locator('#drawGuessCanvas').boundingBox();
  const start = { x: canvas.x + canvas.width * .2, y: canvas.y + canvas.height * .3 };
  const finish = { x: canvas.x + canvas.width * .7, y: canvas.y + canvas.height * .6 };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finish] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await hasInk(page), true, 'finger draws on the canvas');
  assert.equal(await page.evaluate(() => scrollY), 0, 'canvas owns its drawing gesture');
  assert.equal(await page.evaluate(() => drawGuessIsDrawing), false);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finish] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  assert.equal(await page.evaluate(() => drawGuessIsDrawing), false, 'touch cancellation ends the stroke');
  await page.locator('#drawGuessClearBtn').tap();
  await page.locator('#drawGuessClearConfirmBtn').tap();
  assert.equal(await hasInk(page), false, 'Clear works with touch');
  await show(page, 'guess');
  const hint = await page.locator('#drawGuessAnswerLengthHintRow').boundingBox();
  const tipStart = { x: hint.x + hint.width / 2, y: hint.y + hint.height / 2 };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tipStart] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tipStart.x, y: tipStart.y + 45 }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await page.locator('#drawGuessTooltip').isVisible(), false, 'scroll gesture is not a tooltip tap');
  await show(page, 'draw');
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.id = 'drawGuessTouchSpacer';
    spacer.style.height = '1000px';
    document.querySelector('.main').append(spacer);
  });
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 8, y: 750 }] });
  for (let step = 1; step <= 8; step++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 8, y: 750 - step * 25 }] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => scrollY > 20);
  await page.evaluate(() => { document.getElementById('drawGuessTouchSpacer').remove(); window.scrollTo(0, 0); });
  await session.detach();
}

async function realGame(browser) {
  const clients = [];
  try {
    for (const name of names) clients.push(await client(browser));
    const pages = clients.map(entry => entry.page);
    const host = pages[0];
    await host.evaluate(() => socket.emit('room:create', { name: 'Alice', game_type: 'draw_guess', config: { prompt_pool: ['热 气 球'] } }));
    await host.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('draw_guess'));
    assert.equal(await host.locator('#drawGuessLanguageSelect').count(), 1, 'room setup is mounted lazily');
    const room = await host.evaluate(() => roomId);
    for (let index = 1; index < pages.length; index++) {
      await pages[index].evaluate(({ room, name }) => socket.emit('room:join', { room_id: room, name }), { room, name: names[index] });
      await pages[index].waitForFunction(() => roomSessionReady && isGameAssetsLoaded('draw_guess'));
      await pages[index].evaluate(() => socket.emit('room:ready', { ready: true }));
    }
    await host.waitForFunction(() => currentRoomState.players.every(player => player.ready));
    await host.evaluate(() => { drawGuessAnswerLengthToggle.checked = true; emitRoomStart(); });
    for (const page of pages) await phase(page, 'draw', 1);
    assert.equal(await host.locator('#drawGuessConfigBox').isVisible(), false);
    await clearAndDrawing(host);
    await snapshot(host, 'draw');
    await host.locator('#drawGuessSubmitDrawBtn').click();
    await host.waitForFunction(() => currentDrawGuessView.submitted);
    const submitted = await host.evaluate(() => drawGuessCanvas.toDataURL());
    await stroke(host);
    assert.equal(await host.evaluate(() => drawGuessCanvas.toDataURL()), submitted, 'submitted drawing stays locked');
    await host.reload();
    await phase(host, 'draw', 1);
    await host.waitForFunction(() => currentDrawGuessView.submitted && drawGuessCtx.getImageData(0, 0, 960, 720).data.some((channel, index) => index % 4 < 3 && channel < 240));
    assert.equal(await host.locator('#drawGuessClearBtn').isDisabled(), true);
    for (const page of pages.slice(1)) {
      await page.locator('[data-color="#ef4444"]').click();
      await stroke(page);
      await page.locator('#drawGuessSubmitDrawBtn').click();
    }
    for (const page of pages) await phase(page, 'round_over', 1);
    await snapshot(host, 'round_over');
    await host.locator('#drawGuessNextRoundBtn').click();
    await host.waitForFunction(() => currentDrawGuessView.ready);
    assert.equal(await host.evaluate(() => currentDrawGuessView.phase), 'round_over');
    assert.equal(await host.locator('#drawGuessNextRoundBtn').isDisabled(), true);
    for (const page of pages.slice(1)) await page.locator('#drawGuessNextRoundBtn').click();
    for (const page of pages) await phase(page, 'guess', 2);
    for (const page of pages) assert.equal(await page.locator('#drawGuessAnswerLength').textContent(), '3');
    await snapshot(host, 'guess');
    await host.reload();
    await phase(host, 'guess', 2);
    assert.equal(await host.locator('#drawGuessAnswerLengthHintRow').isVisible(), true);
    await host.locator('#drawGuessInput').fill('红 色 自 行 车');
    await host.locator('#drawGuessInput').press('Enter');
    await host.waitForFunction(() => currentDrawGuessView.submitted);
    await host.reload();
    await phase(host, 'guess', 2);
    assert.equal(await host.locator('#drawGuessInput').inputValue(), '红 色 自 行 车');
    assert.equal(await host.locator('#drawGuessInput').isDisabled(), true);
    for (const page of pages.slice(1)) {
      await page.locator('#drawGuessInput').fill('红 色 自 行 车');
      await page.locator('#drawGuessSubmitGuessBtn').click();
    }
    for (const page of pages) await phase(page, 'round_over', 2);
    for (const page of pages) await page.locator('#drawGuessNextRoundBtn').click();
    for (const page of pages) await phase(page, 'draw', 3);
    assert.equal(await hasInk(host), false, 'new drawing round starts blank');
    assert.equal(await host.locator('#drawGuessPrompt').textContent(), '红 色 自 行 车');
    for (const page of pages) { await stroke(page); await page.locator('#drawGuessSubmitDrawBtn').click(); }
    for (const page of pages) await phase(page, 'round_over', 3);
    for (const page of pages) await page.locator('#drawGuessNextRoundBtn').click();
    for (const page of pages) await phase(page, 'guess', 4);
    for (const page of pages) {
      assert.equal(await page.locator('#drawGuessAnswerLength').textContent(), '5');
      await page.locator('#drawGuessInput').fill('红色自行车');
      await page.locator('#drawGuessSubmitGuessBtn').click();
    }
    for (const page of pages) await phase(page, 'review');
    await snapshot(host, 'review');
    assert.equal(await host.locator('#drawGuessRestartBtn').isVisible(), false);
    const downloadPromise = host.waitForEvent('download');
    await host.locator('#drawGuessMemoriesBtn').click();
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /^draw_guess-\d{8}-\d{6}-[a-z0-9]+\.html$/);
    await download.saveAs(`${output}/memories.html`);
    const html = fs.readFileSync(`${output}/memories.html`, 'utf8');
    for (const text of ['热 气 球', '红色自行车', 'data:image/png', 'Show Answer Length']) assert(html.includes(text), text);
    for (const page of pages.slice(0, -1)) await page.locator('#drawGuessConfirmEndBtn').click();
    assert.equal(await host.locator('#drawGuessRestartBtn').isVisible(), false, 'wait for the last reviewer');
    await pages.at(-1).locator('#drawGuessConfirmEndBtn').click();
    await host.waitForFunction(() => currentDrawGuessView.game_over);
    await snapshot(host, 'game_over');
    await pages[1].evaluate(() => setRoomControlsCollapsed(true));
    await pages[1].locator('#drawGuessRestartBtn').click();
    for (const page of pages) await phase(page, 'draw', 1);
    assert.equal(await pages[1].evaluate(() => getDrawGuessConfig().show_answer_length), true);
    for (const page of pages) await page.locator('#drawGuessSubmitDrawBtn').click();
    for (const page of pages) await phase(page, 'round_over', 1);
    for (const page of pages) await page.locator('#drawGuessNextRoundBtn').click();
    for (const page of pages) await phase(page, 'guess', 2);
    for (const page of pages) assert.equal(await page.locator('#drawGuessAnswerLength').textContent(), '3');
    console.log('Four-player relay, Clear, eraser, pointer release, round/final confirmation, reconnect, memories and cross-player restart passed.');
  } finally {
    for (const entry of clients) await entry.context.close();
  }
}

async function show(page, label) {
  await page.evaluate(view => {
    clearDrawGuessState();
    currentRoomState.status = 'in_game';
    renderDrawGuessGameState({ room_id: currentRoomState.room_id, game_type: 'draw_guess', view });
    setRoomControlsCollapsed(true);
    window.scrollTo(0, 0);
  }, snapshots[label]);
  await settle(page);
}

async function layouts(browser) {
  for (const width of [320, 390, 1024, 1440]) {
    const { context, page } = await client(browser, width);
    try {
      await page.evaluate(() => socket.emit('room:create', { name: 'Layout QA', game_type: 'draw_guess' }));
      await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('draw_guess'));
      for (const label of ['draw', 'round_over', 'guess', 'review', 'game_over']) {
        await show(page, label);
        await audit(page, `${width}-${label}`);
        await page.screenshot({ path: `${output}/${width}-${label}.png`, fullPage: true });
      }
      await show(page, 'draw');
      await page.locator('#drawGuessHelpBtn').click();
      const help = page.locator('dialog[data-obg-help-game="draw_guess"]');
      await help.waitFor({ state: 'visible' });
      await help.locator('[data-obg-help-lang="en"]').click();
      await help.locator('[data-obg-help-tab="draw"]').click();
      await page.screenshot({ path: `${output}/${width}-help.png` });
      await page.keyboard.press('Escape');
      assert.equal(await help.isVisible(), false);
      await page.locator('#drawGuessExplainBtn').click();
      const before = await page.evaluate(() => drawGuessCanvas.toDataURL());
      await page.locator('#drawGuessCanvas').click({ position: { x: 20, y: 20 } });
      await page.locator('dialog.obg-explain-dialog[open]').waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => drawGuessCanvas.toDataURL()), before, 'Explain never draws');
      await page.keyboard.press('Escape');
      await show(page, 'guess');
      await page.locator('#drawGuessExplainBtn').click();
      const button = await page.locator('#drawGuessSubmitGuessBtn').boundingBox();
      await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
      await page.locator('dialog.obg-explain-dialog[open]').waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await page.locator('#drawGuessExplainBtn').click();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#drawGuessExplainBtn').getAttribute('aria-pressed'), 'false');
      if (width < 700) {
        await page.locator('#drawGuessAnswerLengthHintRow').tap();
        assert.equal(await page.locator('#drawGuessTooltip').isVisible(), true);
        await page.waitForFunction(() => document.getElementById('drawGuessTooltip').classList.contains('hidden'));
      } else {
        await page.locator('#drawGuessAnswerLengthHintRow').hover();
        assert.equal(await page.locator('#drawGuessTooltip').isVisible(), true);
        await page.mouse.move(0, 0);
      }
      await page.evaluate(() => {
        currentDrawGuessView.players[0].name = 'AlexandriaSupercalifragilisticexpialidociousLongName';
        renderDrawGuessPlayers(currentDrawGuessView);
        document.getElementById('drawGuessPlayersDetails').open = true;
      });
      await audit(page, `${width}-long-name`);
      if (width < 700) await touchInteractions(page, context);
      await page.evaluate(() => socket.emit('room:create', { name: 'Layout QA', game_type: 'cabo' }));
      await page.waitForFunction(() => currentGameType === 'cabo' && roomSessionReady && isGameAssetsLoaded('cabo'));
      assert.equal(await page.locator('#drawGuessHelpBtn').isVisible(), false);
      assert.equal(await page.locator('#drawGuessExplainBtn').isVisible(), false);
      await page.evaluate(() => socket.emit('room:create', { name: 'Layout QA', game_type: 'draw_guess' }));
      await page.waitForFunction(() => currentGameType === 'draw_guess' && roomSessionReady);
      assert.equal(await page.locator('#drawGuessLanguageSelect').count(), 1, 'reusing loaded assets does not duplicate room setup');
      await page.evaluate(() => setRoomControlsCollapsed(false));
      assert.equal(await page.locator('#drawGuessConfigBox').isVisible(), true);
      assert.equal(await page.locator('#drawGuessTable').isVisible(), false);
      console.log(`${width}px drawing, guessing, pauses, review, Help, Explain, tooltip and long-name layouts passed.`);
    } finally {
      await context.close();
    }
  }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await realGame(browser);
    await layouts(browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
