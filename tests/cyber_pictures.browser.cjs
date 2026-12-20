const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/cyber-pictures-ui-qa';
fs.mkdirSync(output, { recursive: true });

const matrix = Array.from({ length: 16 }, (_, index) => {
  const coord = 'ABCD'[Math.floor(index / 4)] + (index % 4 + 1);
  const colors = ['#5b879d', '#658a75', '#bd8d68', '#8a7ba2'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="520"><rect width="720" height="520" fill="${colors[index % 4]}"/><circle cx="${110 + index * 20}" cy="130" r="65" fill="#f8e6b5"/><path d="M0 450L210 190L470 470L600 280L720 420V520H0Z" fill="#274a49"/><path d="M0 490L340 320L720 510V520H0Z" fill="#122d37"/><text x="580" y="90" fill="white" font-size="48" font-family="sans-serif">${coord}</text></svg>`;
  return { id: coord, url: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') };
});

const players = [
  { player_id: 'alice', name: 'Alice', score: 4, tool_index: 0 },
  { player_id: 'beatrice', name: 'Beatrice', score: 3, tool_index: 1 },
  { player_id: 'charlie', name: 'Charlie', score: 2, tool_index: 2 },
];
const submission = { tool: 'pixel_grid', width: 360, height: 360, cells: ['#ef4444', '#ef4444', '#ef4444', '#ffffff', '#000000', '#ffffff', '#22c55e', '#22c55e', '#22c55e'] };
const works = players.map((player, index) => ({ work_id: 'work-' + index, is_self: index === 0, submission }));
const initialView = {
  phase: 'crafting', round: 1, total_rounds: 5, your_tool: 0, your_target: 'B2', you: 'alice',
  submitted: false, guessed: false, matrix, players,
};

async function render(page, changes = {}, reset = true) {
  await page.evaluate(({ view, reset }) => {
    currentGameType = 'cyber_pictures';
    setGamePanelVisibility('cyber_pictures');
    if (reset) clearCyberState();
    renderCyberPicturesGameState({ view });
    setRoomControlsCollapsed(true);
    window.cyberQAActions = [];
    sendAction = action => cyberQAActions.push(action);
  }, { view: { ...initialView, ...changes }, reset });
}

async function checkBounds(page, label) {
  const issues = await page.evaluate(() => {
    const selectors = '#cyberPicturesPanel *, .game-panel[data-game-theme="cyber_pictures"] > .panel-header *, .obg-help-dialog[open] *';
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page overflow');
    document.querySelectorAll(selectors).forEach(node => {
      if (!node.checkVisibility() || node.closest('#cyberPicturesTooltip')) return;
      const bounds = node.getBoundingClientRect();
      if (bounds.width && (bounds.left < -1 || bounds.right > innerWidth + 1)) issues.push(node.id || node.className || node.tagName);
      if (node.matches('button, select, .score-name, .cyber-player-name, .cyber-player-ready, .cyber-work-header, .cyber-reveal-header') && node.scrollWidth > node.clientWidth + 2) {
        if (!node.closest('.cyber-icon-palette')) issues.push('content: ' + (node.id || node.className));
      }
    });
    return issues;
  });
  assert.deepEqual(issues, [], label);
}

async function checkPhoto(page, coord) {
  assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), true);
  assert.equal(await page.locator('#cyberMatrixPhotoCoord').textContent(), coord);
  assert.equal(await page.locator('#cyberMatrixPhoto').getAttribute('alt'), 'Matrix photo ' + coord);
  assert.equal(await page.locator('#cyberMatrixPhoto').evaluate(node => getComputedStyle(node).objectFit), 'contain');
  assert.equal(await page.locator('#cyberMatrixPhoto').evaluate(node => node.complete && node.naturalWidth > 0), true);
}

async function swipe(page) {
  const cell = await page.locator('.cyber-cell').nth(10).boundingBox();
  const client = await page.context().newCDPSession(page);
  const startX = cell.x + cell.width / 2;
  const startY = cell.y + cell.height / 2;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY }] });
  for (let step = 1; step <= 8; step += 1) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX, y: startY - step * 20 }] });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await client.detach();
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const errors = [];
  try {
    for (const width of [320, 390, 1024, 1440]) {
      const touch = width < 800;
      const context = await browser.newContext({ viewport: { width, height: touch ? 844 : 1000 }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base);
      await page.waitForFunction(() => typeof ensureGameAssets === 'function');
      assert.equal(await page.locator('#cyberPicturesPanel').evaluate(node => node.children.length), 0);
      await page.evaluate(() => ensureGameAssets('cyber_pictures'));
      await render(page);
      await checkBounds(page, 'craft ' + width);
      assert.equal(await page.locator('.cyber-cell').count(), 16);
      assert.equal(await page.locator('.cyber-cell.target').getAttribute('data-coord'), 'B2');
      assert.equal(await page.locator('.game-panel > .panel-header #cyberPicturesHelpBtn').count(), 1);
      const canvas = await page.locator('#cyberShoelaceCanvas').boundingBox();
      assert.ok(Math.abs(canvas.width - canvas.height) < 1, 'square drawing canvas');
      const title = await page.locator('.game-panel-title').boundingBox();
      const help = await page.locator('#cyberPicturesHelpBtn').boundingBox();
      assert.ok(Math.abs(title.y - help.y) < 8, 'Help / Reconnect stay on one line');
      await page.screenshot({ path: `${output}/craft-${width}.png` });

      const photo = page.locator('.cyber-cell[data-coord="B2"]');
      await photo.click();
      await checkPhoto(page, 'B2');
      await checkBounds(page, 'photo ' + width);
      const dialog = await page.locator('#cyberMatrixDialog').boundingBox();
      assert.ok(dialog.y >= 0 && dialog.y + dialog.height <= (touch ? 844 : 1000), 'dialog fits viewport');
      await page.screenshot({ path: `${output}/photo-${width}.png` });
      await page.locator('#cyberMatrixNextBtn').click();
      await checkPhoto(page, 'B3');
      await page.keyboard.press('ArrowLeft');
      await checkPhoto(page, 'B2');
      await render(page, {}, false);
      await checkPhoto(page, 'B2');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), false);
      assert.equal(await photo.evaluate(node => document.activeElement === node), true, 'focus returns to photo');
      await photo.focus();
      await page.keyboard.press('Enter');
      await checkPhoto(page, 'B2');
      await page.locator('#cyberMatrixCloseBtn').click();
      await page.locator('.cyber-cell').first().click();
      assert.equal(await page.locator('#cyberMatrixPrevBtn').isDisabled(), true);
      await page.mouse.click(2, 2);
      assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), false);
      await page.locator('.cyber-cell').last().click();
      assert.equal(await page.locator('#cyberMatrixNextBtn').isDisabled(), true);
      await page.keyboard.press('Escape');
      assert.deepEqual(await page.evaluate(() => cyberQAActions), []);

      await page.locator('#cyberShoelaceCanvas').scrollIntoViewIfNeeded();
      const drawingCanvas = await page.locator('#cyberShoelaceCanvas').boundingBox();
      await page.mouse.move(drawingCanvas.x + 30, drawingCanvas.y + 30);
      await page.mouse.down();
      await page.mouse.move(drawingCanvas.x - 6, drawingCanvas.y + 80, { steps: 4 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => cyberShoelaceDrawing), false, 'release outside ends drawing');
      assert.equal(await page.evaluate(() => cyberShoelacePaths.length), 1);
      assert.equal(await page.evaluate(() => cyberShoelacePaths.every(path => path.points.every(point => point.x >= 0 && point.x <= 360 && point.y >= 0 && point.y <= 360))), true);
      await page.locator('#cyberShoelaceClearBtn').click();
      await page.mouse.move(drawingCanvas.x + 30, drawingCanvas.y + 30);
      await page.mouse.down();
      await page.locator('#cyberShoelaceCanvas').dispatchEvent('pointercancel', { pointerId: 1 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => cyberShoelaceDrawing), false, 'pointercancel ends drawing');
      await page.locator('#cyberShoelaceClearBtn').click();

      // Shoelace length budget: a long stroke is cut off at the shared limit.
      assert.match(await page.locator('#cyberShoelaceMeterLabel').textContent(), /100%/);
      await page.locator('#cyberToolShoelaces').screenshot({ path: `${output}/shoelace-full-${width}.png` });
      const strokeStartX = drawingCanvas.x + 8;
      const strokeStartY = drawingCanvas.y + 20;
      await page.mouse.move(strokeStartX, strokeStartY);
      await page.mouse.down();
      for (let lap = 0; lap < 6; lap += 1) {
        await page.mouse.move(drawingCanvas.x + drawingCanvas.width - 8, strokeStartY + lap * 8, { steps: 6 });
        await page.mouse.move(strokeStartX, strokeStartY + (lap + 1) * 8, { steps: 6 });
      }
      await page.mouse.up();
      const budget = await page.evaluate(() => ({
        used: getCyberShoelaceUsedLength(),
        max: CYBER_SHOELACE_MAX_LENGTH,
        drawing: cyberShoelaceDrawing,
        paths: cyberShoelacePaths.length,
      }));
      assert.ok(budget.used <= budget.max + 0.5, `shoelace length ${budget.used} exceeds ${budget.max}`);
      assert.ok(budget.used > budget.max - 1, `shoelace length ${budget.used} never reaches ${budget.max}`);
      assert.equal(budget.drawing, false, 'the stroke ends when the length runs out');
      assert.equal(await page.locator('#cyberShoelaceMeterLabel').textContent(), 'No shoelace left');
      const meterLayout = await page.evaluate(() => {
        const meter = document.getElementById('cyberShoelaceMeter').getBoundingClientRect();
        const box = document.getElementById('cyberShoelaceMeterLabel').getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(document.getElementById('cyberShoelaceMeterLabel'));
        const text = range.getBoundingClientRect();
        return { overflow: text.width - box.width, meterLeft: meter.left, meterRight: meter.right, boxLeft: box.left, boxRight: box.right };
      });
      assert.ok(meterLayout.overflow <= 1, `shoelace label overflows its box at ${width}: ${meterLayout.overflow}px`);
      assert.ok(meterLayout.boxLeft >= meterLayout.meterLeft - 1 && meterLayout.boxRight <= meterLayout.meterRight + 1, `shoelace label leaves the meter row at ${width}`);
      await page.locator('#cyberToolShoelaces').screenshot({ path: `${output}/shoelace-empty-${width}.png` });
      await checkBounds(page, 'shoelace empty ' + width);
      await page.mouse.move(drawingCanvas.x + 40, drawingCanvas.y + 200);
      await page.mouse.down();
      await page.mouse.move(drawingCanvas.x + 80, drawingCanvas.y + 220, { steps: 3 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => cyberShoelacePaths.length), budget.paths, 'no extra path once the length is spent');
      await page.locator('#cyberShoelaceUndoBtn').click();
      assert.match(await page.locator('#cyberShoelaceMeterLabel').textContent(), /Shoelace left: 100%/);
      await page.locator('#cyberShoelaceClearBtn').click();
      await page.evaluate(() => cyberPicturesExplainWidget.enter());
      await page.locator('#cyberShoelaceMeter').click();
      assert.match(await page.locator('.obg-explain-dialog[open]').textContent(), /remaining Shoelace length|剩余长度条/);
      await page.keyboard.press('Escape');

      // Submitted works are locked: no tool may change the creation any more.
      await render(page, { your_tool: 0, submitted: true });
      assert.equal(await page.locator('#cyberCraftLocked').isVisible(), true);
      assert.match(await page.locator('#cyberCraftLocked').textContent(), /Editing is locked/);
      assert.equal(await page.locator('#cyberShoelaceUndoBtn').isDisabled(), true);
      assert.equal(await page.locator('#cyberShoelaceClearBtn').isDisabled(), true);
      assert.equal(await page.locator('#cyberSubmitBtn').isDisabled(), true);
      await checkBounds(page, 'locked ' + width);
      await page.locator('#cyberCraftArea').screenshot({ path: `${output}/locked-${width}.png` });
      const lockedCanvas = await page.locator('#cyberShoelaceCanvas').boundingBox();
      await page.mouse.move(lockedCanvas.x + 30, lockedCanvas.y + 30);
      await page.mouse.down();
      await page.mouse.move(lockedCanvas.x + 140, lockedCanvas.y + 140, { steps: 5 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => cyberShoelacePaths.length), 0, 'no shoelace path after submit');
      await page.evaluate(() => cyberPicturesExplainWidget.enter());
      await page.locator('#cyberShoelaceCanvas').click();
      assert.match(await page.locator('.obg-explain-dialog[open]').textContent(), /Shoelaces canvas|鞋带线/);
      await page.keyboard.press('Escape');

      const snapshot = () => page.evaluate(() => ({
        shoelace: JSON.stringify(cyberShoelacePaths),
        pixel: JSON.stringify(cyberPixelCells),
        pixelColor: cyberPixelSelectedColor,
        icons: JSON.stringify(cyberIconItems),
        letters: JSON.stringify(cyberLetterItems),
        shapes: JSON.stringify(cyberShapeItems),
        thruster: cyberThrusterPaths.length,
        attempts: cyberThrusterAttemptsLeft,
        synth: JSON.stringify(cyberSynthValues),
        actions: cyberQAActions.length,
      }));
      for (let tool = 0; tool < 7; tool += 1) {
        await render(page, { your_tool: tool, submitted: true });
        assert.equal(await page.evaluate(() => document.querySelectorAll('#cyberCraftArea button:not(:disabled), #cyberCraftArea input:not(:disabled)').length), 0, `tool ${tool} leaves no enabled control after submit`);
        const before = await snapshot();
        await page.evaluate(() => {
          clearCyberShoelace();
          undoCyberShoelace();
          addCyberIcon('😀');
          removeCyberIcon();
          clearCyberIcons();
          addCyberLetter('A');
          setCyberLetterRotation(90);
          rotateSelectedCyberLetter();
          removeSelectedCyberLetter();
          clearCyberLetters();
          addCyberShape('square');
          setCyberShapeRotation(90);
          removeSelectedCyberShape();
          clearCyberShapes();
          startCyberThrusterLaunch();
          undoCyberThrusterRun();
          const click = (node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          document.querySelectorAll('.cyber-pixel-cell').forEach(click);
          document.querySelectorAll('.cyber-pixel-color').forEach(click);
          document.querySelectorAll('.cyber-synth-slider').forEach((slider) => {
            slider.value = '77';
            slider.dispatchEvent(new Event('input', { bubbles: true }));
          });
          click(document.querySelector('#cyberShoelaceClearBtn'));
          click(document.querySelector('#cyberSubmitBtn'));
        });
        if (tool === 5) {
          await page.locator('#cyberThrusterCanvas').click({ force: true });
          await page.keyboard.press('Space');
        }
        const after = await snapshot();
        assert.deepEqual(after, before, `tool ${tool} state unchanged after submit`);
      }

      // The lock lifts in the next round.
      await render(page, { your_tool: 1, submitted: false, round: 2 });
      assert.equal(await page.locator('#cyberCraftLocked').isVisible(), false);
      assert.equal(await page.locator('.cyber-pixel-cell').first().isDisabled(), false);
      await page.locator('.cyber-pixel-cell').first().click();
      assert.equal(await page.evaluate(() => cyberPixelCells.filter(Boolean).length), 1, 'tools work again in a new round');

      // Submitting locks immediately, before the server broadcast arrives.
      await render(page, { your_tool: 0, submitted: false, round: 3 });
      const pendingCanvas = await page.locator('#cyberShoelaceCanvas').boundingBox();
      await page.mouse.move(pendingCanvas.x + 20, pendingCanvas.y + 20);
      await page.mouse.down();
      await page.mouse.move(pendingCanvas.x + 120, pendingCanvas.y + 60, { steps: 4 });
      await page.mouse.up();
      await page.locator('#cyberSubmitBtn').click();
      assert.match(await page.locator('#cyberCraftLocked').textContent(), /Submitting/);
      assert.equal(await page.evaluate(() => document.querySelectorAll('#cyberCraftArea button:not(:disabled), #cyberCraftArea input:not(:disabled)').length), 0, 'a pending submit disables every control');
      await page.evaluate(() => document.querySelector('#cyberSubmitBtn').dispatchEvent(new MouseEvent('click', { bubbles: true })));
      assert.equal(await page.evaluate(() => cyberQAActions.filter(action => action.type === 'submit_crafting').length), 1, 'only one submit action is sent');
      const pathsBefore = await page.evaluate(() => cyberShoelacePaths.length);
      await page.mouse.move(pendingCanvas.x + 40, pendingCanvas.y + 200);
      await page.mouse.down();
      await page.mouse.move(pendingCanvas.x + 120, pendingCanvas.y + 240, { steps: 4 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => cyberShoelacePaths.length), pathsBefore, 'no drawing while the submit is pending');
      await render(page, { your_tool: 0, submitted: true, round: 3 });
      assert.match(await page.locator('#cyberCraftLocked').textContent(), /Submitted/);

      await page.locator('#cyberPicturesHelpBtn').click();
      await page.locator('[data-obg-help-lang="en"]').click();
      await page.locator('[data-obg-help-tab="matrix"]').click();
      assert.match(await page.locator('.obg-help-dialog[open]').textContent(), /full image/);
      await checkBounds(page, 'help ' + width);
      await page.screenshot({ path: `${output}/help-${width}.png` });
      await page.keyboard.press('Escape');
      await page.evaluate(() => cyberPicturesExplainWidget.enter());
      await photo.click();
      assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), false);
      assert.match(await page.locator('.obg-explain-dialog[open]').textContent(), /enlarge/);
      await page.keyboard.press('Escape');
      await page.evaluate(() => cyberPicturesExplainWidget.enter());
      await page.locator('#cyberSubmitBtn').scrollIntoViewIfNeeded();
      const disabled = await page.locator('#cyberSubmitBtn').boundingBox();
      await page.mouse.click(disabled.x + disabled.width / 2, disabled.y + disabled.height / 2);
      assert.match(await page.locator('.obg-explain-dialog[open]').textContent(), /requirements/);
      await page.keyboard.press('Escape');
      assert.deepEqual(await page.evaluate(() => cyberQAActions), []);

      for (let tool = 0; tool < 7; tool += 1) {
        await render(page, { your_tool: tool });
        await checkBounds(page, `tool ${tool} at ${width}`);
        if ([2, 3, 4].includes(tool)) {
          const palette = ['#cyberIconPalette', '#cyberLetterPalette', '#cyberShapePalette'][tool - 2];
          await page.locator(palette + ' button').first().click();
          await checkBounds(page, `tool ${tool} populated at ${width}`);
        }
        await page.locator('#cyberCraftArea').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${output}/tool-${tool}-${width}.png` });
      }

      await render(page, { your_tool: 5 });
      await page.evaluate(() => {
        startCyberThrusterLaunch();
        openCyberMatrixPhoto('B2');
        cyberMatrixDialog.focus();
      });
      const thrusterBefore = await page.evaluate(() => ({ x: cyberThrusterX, y: cyberThrusterY, attempts: cyberThrusterAttemptsLeft, paths: cyberThrusterPaths }));
      await page.keyboard.press('Space');
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.deepEqual(await page.evaluate(() => ({ x: cyberThrusterX, y: cyberThrusterY, attempts: cyberThrusterAttemptsLeft, paths: cyberThrusterPaths })), thrusterBefore, 'photo preview pauses thruster');
      await page.keyboard.press('Escape');
      await page.evaluate(() => endCyberThrusterRun());

      const longPlayers = players.map(player => ({ ...player, name: player.name.repeat(14) }));
      await render(page, { phase: 'guessing', works, players: longPlayers });
      const selects = page.locator('.cyber-guess-select');
      await selects.nth(0).selectOption('A2');
      await selects.nth(1).selectOption('C4');
      assert.equal(await page.locator('#cyberSubmitGuessBtn').isEnabled(), true);
      await page.locator('.cyber-cell[data-coord="C4"]').click();
      await page.locator('#cyberMatrixCloseBtn').click();
      assert.deepEqual(await selects.evaluateAll(nodes => nodes.map(node => node.value)), ['A2', 'C4']);
      await render(page, { phase: 'guessing', works, players: longPlayers }, false);
      assert.deepEqual(await selects.evaluateAll(nodes => nodes.map(node => node.value)), ['A2', 'C4']);
      await checkBounds(page, 'guess ' + width);
      await page.locator('#cyberGuessArea').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${output}/guess-${width}.png` });
      await page.locator('#cyberSubmitGuessBtn').click();
      assert.deepEqual(await page.evaluate(() => cyberQAActions), [{ type: 'submit_guesses', guesses: { 'work-1': 'A2', 'work-2': 'C4' } }]);

      const roundScores = longPlayers.map(player => ({ player_id: player.player_id, name: player.name, guess_points: 1, artist_points: 2, total_score: 7 }));
      const reveal = longPlayers.map(player => ({ owner_id: player.player_id, owner_name: player.name, target: 'B2', submission, guesses: longPlayers.filter(other => other.player_id !== player.player_id).map(other => ({ name: other.name, guess: 'B2', correct: true })) }));
      const waitingPlayers = longPlayers.map((player, index) => ({ ...player, ready: index === 1 }));
      await render(page, {
        phase: 'scoring', round_scores: roundScores, reveal, allow_next_round: true, you_ready: false,
        next_round_ready: ['beatrice'], next_round_total: 3, players: waitingPlayers,
      });
      await checkBounds(page, 'score ' + width);
      await page.locator('#cyberScoreArea').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${output}/score-${width}.png` });
      assert.equal(await page.locator('#cyberNextRoundStatus').textContent(), '1 / 3 ready');
      assert.deepEqual(await page.locator('#cyberPlayers .cyber-player-ready').evaluateAll(nodes => nodes.map(node => node.textContent)), ['Waiting…', 'Ready ✓', 'Waiting…']);
      assert.deepEqual(await page.evaluate(() => cyberQAActions), [], 'round review does not advance automatically');
      await page.locator('#cyberNextRoundBtn').click();
      assert.deepEqual(await page.evaluate(() => cyberQAActions), [{ type: 'next_round' }]);
      assert.equal(await page.locator('#cyberNextRoundBtn').isDisabled(), true, 'button locks after confirming');
      await page.locator('#cyberNextRoundBtn').dispatchEvent('click');
      assert.deepEqual(await page.evaluate(() => cyberQAActions), [{ type: 'next_round' }], 'double click sends one action');

      const confirmedPlayers = longPlayers.map(player => ({ ...player, ready: player.player_id !== 'charlie' }));
      await render(page, {
        phase: 'scoring', round_scores: roundScores, reveal, allow_next_round: false, you_ready: true,
        next_round_ready: ['alice', 'beatrice'], next_round_total: 3, players: confirmedPlayers,
      }, false);
      await checkBounds(page, 'score waiting ' + width);
      assert.equal(await page.locator('#cyberNextRoundBtn').isDisabled(), true);
      assert.equal(await page.locator('#cyberNextRoundBtn').textContent(), 'Ready ✓');
      assert.equal(await page.locator('#cyberNextRoundStatus').textContent(), 'Waiting for others · 2 / 3 ready');
      await page.locator('#cyberNextRoundBtn').dispatchEvent('click');
      assert.deepEqual(await page.evaluate(() => cyberQAActions), [], 'confirmed player cannot confirm twice');
      await render(page, { phase: 'ended', round: 5, round_scores: roundScores, reveal, allow_next_round: false });
      await checkBounds(page, 'ended ' + width);
      assert.equal(await page.locator('#cyberNextRoundBtn').isDisabled(), true);

      await render(page, { your_tool: 3 });
      await page.locator('#cyberLetterPalette button').first().click();
      const letter = await page.locator('#cyberLetterCanvas .cyber-stage-item').boundingBox();
      await page.mouse.move(letter.x + letter.width / 2, letter.y + letter.height / 2);
      await page.mouse.down();
      await page.mouse.move(5, letter.y + letter.height / 2 + 20, { steps: 4 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => cyberLetterDragging), null, 'release outside ends letter drag');
      assert.equal(await page.evaluate(() => cyberLetterItems[0].rotation), 0, 'drag does not rotate');
      await page.locator('#cyberLetterCanvas .cyber-stage-item').dispatchEvent('pointerdown', { button: 0, clientX: 15, clientY: 15 });
      await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel')));
      assert.equal(await page.evaluate(() => cyberLetterDragging), null);
      assert.equal(await page.evaluate(() => cyberLetterItems[0].rotation), 0, 'cancel does not rotate');
      const saved = await page.evaluate(() => buildCyberSubmission(3));
      await page.locator('.cyber-cell').nth(5).click();
      await page.locator('#cyberMatrixCloseBtn').click();
      assert.deepEqual(await page.evaluate(() => buildCyberSubmission(3)), saved);
      await page.setViewportSize({ width: width === 320 ? 390 : 320, height: 844 });
      assert.deepEqual(await page.evaluate(() => buildCyberSubmission(3)), saved, 'resize preserves normalized artwork');
      await page.setViewportSize({ width, height: touch ? 844 : 1000 });
      await page.locator('.cyber-cell').nth(5).click();
      await render(page, { your_tool: 3, round: 2 }, false);
      assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), false, 'new round closes old photo');
      await page.locator('.cyber-cell').nth(5).click();
      await page.evaluate(() => setGamePanelVisibility(''));
      assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), false);
      assert.equal(await page.locator('#cyberPicturesHeaderActions').isVisible(), false);
      await page.evaluate(() => setGamePanelVisibility('cyber_pictures'));
      await page.locator('.cyber-cell').nth(5).click();
      await page.evaluate(() => clearCyberState());
      assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), false);

      if (touch) {
        await render(page);
        await page.evaluate(() => scrollTo(0, 0));
        await swipe(page);
        await page.waitForFunction(() => scrollY > 10);
        assert.equal(await page.locator('#cyberMatrixDialog').evaluate(node => node.open), false, 'scrolling must not open a photo');
        await page.evaluate(() => scrollTo(0, 0));
        await photo.tap();
        await checkPhoto(page, 'B2');
        await page.locator('#cyberMatrixCloseBtn').tap();
        await page.locator('[data-cyber-pictures-explain="target"]').tap();
        assert.equal(await page.locator('#cyberPicturesTooltip').isVisible(), true);
        await page.waitForFunction(() => document.getElementById('cyberPicturesTooltip').classList.contains('hidden'), null, { timeout: 4000 });
      }
      await context.close();
      console.log(`Cyber Pictures ${width}px passed`);
    }
    assert.deepEqual(errors, []);
    console.log('Cyber Pictures browser checks passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
