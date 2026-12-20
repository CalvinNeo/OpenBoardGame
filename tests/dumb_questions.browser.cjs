// Browser acceptance for the Dumb Questions UI.
// Run with a local server:
//   ROOM_TEST_URL=http://127.0.0.1:8841 \
//   PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core \
//   node tests/dumb_questions.browser.cjs
// Optional: DQ_OUTPUT (default tmp/dumb-questions-ui).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8841';
const output = process.env.DQ_OUTPUT || 'tmp/dumb-questions-ui';
const widths = [320, 390, 1024, 1440];

async function layout(page, label) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const issues = await page.evaluate(() => {
    const bad = [];
    const panel = document.getElementById('dumbQuestionsPanel');
    if (!panel || panel.classList.contains('hidden')) return { pageOverflow: false, bad: ['panel hidden'] };
    for (const node of panel.querySelectorAll('*')) {
      if (node.closest('.hidden') || node.closest('svg')) continue;
      const style = getComputedStyle(node);
      if (style.position === 'fixed') continue;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`${node.id || node.className}: outside viewport`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) {
        bad.push(`${node.id || node.className}: content overflow ${node.scrollWidth}/${node.clientWidth}`);
      }
      if (node.clientHeight && node.scrollHeight > node.clientHeight + 2 && ['hidden', 'clip'].includes(style.overflowY)) {
        bad.push(`${node.id || node.className}: vertical clipping ${node.scrollHeight}/${node.clientHeight}`);
      }
    }
    if (panel.scrollWidth > panel.clientWidth + 2) bad.push(`panel overflow ${panel.scrollWidth}/${panel.clientWidth}`);
    for (const selector of ['.dq-ribbon', '.dq-category-grid', '.dq-board', '.dq-answers', '.dq-progress-chips', '.dq-ready-chips', '.dq-players', '.dq-final-rounds']) {
      for (const root of panel.querySelectorAll(selector)) {
        if (root.closest('.hidden')) continue;
        const boxes = [...root.children].map((node) => node.getBoundingClientRect()).filter((box) => box.width && box.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            const left = boxes[first];
            const right = boxes[second];
            if (Math.min(left.right, right.right) - Math.max(left.left, right.left) > 1
                && Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top) > 1) bad.push(`${selector}: overlap`);
          }
        }
      }
    }
    const reconnect = document.getElementById('gameReconnectBtn')?.getBoundingClientRect();
    const help = document.getElementById('dumbQuestionsHelpBtn')?.getBoundingClientRect();
    const hint = document.getElementById('dumbQuestionsHintBtn')?.getBoundingClientRect();
    if (reconnect && help && reconnect.width && help.width
        && Math.abs(reconnect.top + reconnect.height / 2 - help.top - help.height / 2) > 3) bad.push('Help/Reconnect line break');
    if (hint && help && hint.width && help.width && hint.left > help.left) bad.push('Hint is not left of Help');
    // When Room Controls is expanded the shared layer puts Explain back into the
    // game header; it must stay on the same line as Help.
    const header = document.getElementById('gameReconnectBtn')?.closest('.panel-header');
    const explain = document.getElementById('dumbQuestionsExplainBtn');
    if (header && explain && header.contains(explain)) {
      const explainBox = explain.getBoundingClientRect();
      if (explainBox.width && help && help.width
          && Math.abs(explainBox.top + explainBox.height / 2 - help.top - help.height / 2) > 3) bad.push('Explain/Help line break');
    }
    return { pageOverflow: document.documentElement.scrollWidth > innerWidth, bad };
  });
  await page.screenshot({ path: `${output}/${label}.png`, fullPage: true });
  assert.deepEqual(issues, { pageOverflow: false, bad: [] }, label);
}

async function sweep(page, label) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await layout(page, `${label}-${width}`);
  }
  await page.setViewportSize({ width: 390, height: 900 });
}

async function waitPhase(page, phase) {
  await page.waitForFunction(
    (expected) => lastGameStatePayload?.game_type === 'dumb_questions' && lastGameStatePayload.view.phase === expected,
    phase
  );
}

async function action(page, type, fields = {}) {
  await page.evaluate(({ type, fields }) => socket.emit('game:action', { action: { type, ...fields } }), { type, fields });
}

async function playRoundFast(pages, guesser) {
  const guesserId = await guesser.evaluate(() => lastGameStatePayload.view.guesser_id);
  const ids = await Promise.all(pages.map((page) => page.evaluate(() => lastGameStatePayload.view.you)));
  const answerers = pages.filter((page) => ids[pages.indexOf(page)] !== guesserId);
  await action(guesser, 'select_category', { category: 'player' });
  await waitPhase(guesser, 'answering');
  let index = 1;
  for (const page of answerers) {
    await action(page, 'submit_answer', { answer_text: `fast answer ${index}` });
    index += 1;
  }
  await waitPhase(guesser, 'guessing');
  for (let card = 0; card < 5; card += 1) {
    await action(guesser, 'reveal_next_card');
    await guesser.waitForFunction(() => !!lastGameStatePayload.view.pending_card);
    const { cardId, slot } = await guesser.evaluate(() => {
      const board = lastGameStatePayload.view.board_slots;
      const open = board.filter((entry) => !entry.card_id).map((entry) => entry.slot).sort((a, b) => b - a);
      return { cardId: lastGameStatePayload.view.pending_card.card_id, slot: open[0] };
    });
    await action(guesser, 'place_card', { slot, card_id: cardId });
    await guesser.waitForFunction(() => !lastGameStatePayload.view.pending_card);
  }
  await guesser.waitForFunction(() => lastGameStatePayload.view.legal_actions.includes('finish_ranking'));
  await action(guesser, 'finish_ranking');
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const contexts = [];
  const pages = [];
  const errors = [];

  async function client(name) {
    const context = await browser.newContext({ viewport: { width: 390, height: 900 }, hasTouch: true });
    contexts.push(context);
    const page = await context.newPage();
    pages.push(page);
    page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));
    await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await page.evaluate((value) => { window.dqTestName = value; }, name);
    return page;
  }

  try {
    const first = await client('Alice');
    assert.equal(await first.locator('#dumbQuestionsPanel').evaluate((node) => node.children.length), 0);
    assert.equal(await first.locator('script[src*="/dumb_questions.js"]').count(), 0);
    assert.equal(await first.locator('link[href*="/dumb_questions.css"]').count(), 0);
    await first.evaluate(() => socket.emit('room:create', { name: dqTestName, game_type: 'dumb_questions' }));
    await first.waitForFunction(() => roomSessionReady && currentGameType === 'dumb_questions' && isGameAssetsLoaded('dumb_questions'));
    const room = await first.evaluate(() => roomId);
    await client('Bob');
    await client('Carol');
    for (const page of pages.slice(1)) {
      await page.evaluate((id) => socket.emit('room:join', { room_id: id, name: dqTestName }), room);
      await page.waitForFunction(() => roomSessionReady && currentGameType === 'dumb_questions' && isGameAssetsLoaded('dumb_questions'));
    }
    for (const page of pages) await page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await first.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await first.locator('#startBtn').click();
    for (const page of pages) await waitPhase(page, 'category_selection');
    for (const page of pages) await page.evaluate(() => setRoomControlsCollapsed(true));

    const ids = await Promise.all(pages.map((page) => page.evaluate(() => lastGameStatePayload.view.you)));
    const guesserId = await first.evaluate(() => lastGameStatePayload.view.guesser_id);
    const guesser = pages[ids.indexOf(guesserId)];
    const answerers = pages.filter((page) => page !== guesser);
    assert.equal(answerers.length, 2);
    assert.equal(await first.evaluate(() => lastGameStatePayload.view.total_rounds), 3);

    // ---- category selection: in-place confirm + cancel ----
    assert.equal(await guesser.locator('#dqCategoryGrid .dq-category-card').count(), 6);
    assert.equal(await answerers[0].locator('#dqCategoryGrid .dq-category-card.is-selectable').count(), 0);
    await sweep(guesser, 'category-guesser');
    await sweep(answerers[0], 'category-answerer');
    // Room Controls expanded: the shared layer docks Explain into the Room Controls
    // header at every width (<= 900px, collapsed, or desktop popover), so the
    // game header only carries Hint + Help.
    await guesser.setViewportSize({ width: 1024, height: 900 });
    await guesser.evaluate(() => setRoomControlsCollapsed(false));
    await guesser.waitForTimeout(250);
    assert.equal(await guesser.locator('#mobileExplainSlot #dumbQuestionsExplainBtn').count(), 1);
    await sweep(guesser, 'category-guesser-rc-open');
    await guesser.evaluate(() => setRoomControlsCollapsed(true));
    await guesser.locator('#dqCategoryGrid .dq-category-card[data-dq-category="player"]').click();
    assert.equal(await guesser.locator('#dqCategoryGrid .dq-category-card.is-armed').count(), 1);
    await guesser.locator('[data-dq-cancel-category]').click();
    assert.equal(await guesser.locator('#dqCategoryGrid .dq-category-card.is-armed').count(), 0);
    assert.equal(await guesser.evaluate(() => lastGameStatePayload.view.phase), 'category_selection');
    await guesser.locator('#dqCategoryGrid .dq-category-card[data-dq-category="player"]').click();
    await guesser.locator('[data-dq-confirm-category="player"]').click();
    for (const page of pages) await waitPhase(page, 'answering');

    // ---- answering: prompt hidden from the guesser ----
    assert.equal(await guesser.evaluate(() => lastGameStatePayload.view.prompt_question), null);
    assert.equal(await guesser.locator('#dqPromptCard').isVisible(), false);
    assert.equal(await guesser.locator('#dqCurtain').isVisible(), true);
    assert.ok((await answerers[0].locator('#dqPromptText').innerText()).length > 5);
    await sweep(guesser, 'answering-guesser');
    await sweep(answerers[0], 'answering-answerer');
    for (const [index, page] of answerers.entries()) {
      await page.locator('#dqAnswerInput').fill(`honest answer ${index + 1}`);
      await page.locator('#dqSubmitAnswerBtn').click();
      await page.waitForFunction(() => lastGameStatePayload.view.players.some((player) => player.player_id === lastGameStatePayload.view.you && player.answered));
      assert.match(await page.locator('#dqAnswerNote').innerText(), /Submitted/);
    }
    for (const page of pages) await waitPhase(page, 'guessing');

    // ---- guessing: reveal, place, reorder, score ----
    const answers = await guesser.evaluate(() => lastGameStatePayload.view.answers);
    assert.equal(answers.length, 2);
    assert.ok(answers.every((entry) => Object.keys(entry).sort().join() === 'answer_text,is_mine'));
    assert.equal(await answerers[0].locator('#dqAnswers .dq-answer.is-mine').count(), 1);
    assert.equal(await guesser.locator('#dqAnswers .dq-answer.is-mine').count(), 0);
    assert.equal(await answerers[0].locator('#dqBoard .dq-slot.is-placeable').count(), 0);
    await guesser.locator('#dqRevealBtn').click();
    await guesser.waitForFunction(() => !!lastGameStatePayload.view.pending_card);
    await sweep(guesser, 'guessing-pending');
    await sweep(answerers[0], 'guessing-spectator');
    // arm then cancel by clicking elsewhere
    await guesser.locator('#dqBoard .dq-slot.is-placeable').first().click();
    assert.equal(await guesser.locator('#dqBoard .dq-slot.is-armed').count(), 1);
    await guesser.locator('#dqRibbon').click();
    assert.equal(await guesser.locator('#dqBoard .dq-slot.is-armed').count(), 0);
    assert.ok(await guesser.evaluate(() => !!lastGameStatePayload.view.pending_card));
    // place all five cards through the UI, highest open slot first
    for (let card = 0; card < 5; card += 1) {
      const pending = await guesser.evaluate(() => !!lastGameStatePayload.view.pending_card);
      if (!pending) {
        await guesser.locator('#dqRevealBtn').click();
        await guesser.waitForFunction(() => !!lastGameStatePayload.view.pending_card);
      }
      const slot = await guesser.evaluate(() => lastGameStatePayload.view.board_slots.filter((entry) => !entry.card_id).map((entry) => entry.slot).sort((a, b) => b - a)[0]);
      await guesser.locator(`#dqBoard .dq-slot.is-placeable[data-dq-slot="${slot}"]`).click();
      await guesser.locator(`[data-dq-confirm-slot="${slot}"]`).click();
      await guesser.waitForFunction(() => !lastGameStatePayload.view.pending_card);
    }
    await guesser.waitForFunction(() => lastGameStatePayload.view.legal_actions.includes('finish_ranking'));
    await sweep(guesser, 'guessing-all-placed');
    // reorder once: move the card in slot 3 up to slot 4
    const before = await guesser.evaluate(() => lastGameStatePayload.view.board_slots.map((entry) => entry.question_text));
    await guesser.locator('#dqBoard .dq-slot[data-dq-slot="3"] [data-dq-dir="1"]').click();
    await guesser.waitForFunction((previous) => {
      const slots = lastGameStatePayload.view.board_slots;
      return slots.find((entry) => entry.slot === 3)?.question_text !== previous[3];
    }, before);
    const after = await guesser.evaluate(() => lastGameStatePayload.view.board_slots.map((entry) => entry.question_text));
    assert.equal(after[3], before[4]);
    assert.equal(after[4], before[3]);

    // Explain + Hint + tooltip while the board is full
    await guesser.locator('#dumbQuestionsExplainBtn').click();
    assert.equal(await guesser.locator('#dumbQuestionsExplainBtn').getAttribute('aria-pressed'), 'true');
    assert.ok(await guesser.locator('#dumbQuestionsPanel .obg-has-explanation').count() > 5);
    const revisionBefore = await guesser.evaluate(() => lastGameStatePayload.view.revision);
    await guesser.locator('#dqBoard .dq-slot[data-dq-slot="2"]').click();
    await guesser.locator('dialog.obg-explain-dialog').waitFor({ state: 'visible' });
    assert.match(await guesser.locator('dialog.obg-explain-dialog').innerText(), /Slot 2|槽位 2/);
    assert.equal(await guesser.locator('#dumbQuestionsExplainBtn').getAttribute('aria-pressed'), 'false');
    await guesser.keyboard.press('Escape');
    await guesser.locator('dialog.obg-explain-dialog').waitFor({ state: 'hidden' });
    await guesser.locator('#dumbQuestionsHintBtn').click();
    const hintDialog = guesser.locator('dialog.obg-hint-dialog');
    await hintDialog.waitFor({ state: 'visible' });
    assert.ok((await hintDialog.locator('.dq-hint-summary').innerText()).length > 5);
    assert.ok(await hintDialog.locator('.dq-hint-list li').count() >= 2);
    await guesser.keyboard.press('Escape');
    await hintDialog.waitFor({ state: 'hidden' });
    assert.equal(await guesser.evaluate(() => lastGameStatePayload.view.revision), revisionBefore);
    await guesser.locator('#dumbQuestionsHelpBtn').click();
    const helpDialog = guesser.locator('dialog[data-obg-help-game="dumb_questions"]');
    await helpDialog.waitFor({ state: 'visible' });
    assert.ok(await helpDialog.locator('.obg-help-tab').count() >= 4);
    await helpDialog.locator('[data-obg-help-tab="board"]').click();
    for (const name of ['help_board_mobile', 'help_board_desktop']) {
      const figure = helpDialog.locator(`img[src*="${name}"]`);
      assert.equal(await figure.count(), 1, name);
      await figure.waitFor({ state: 'visible' });
      assert.ok(await figure.evaluate((node) => node.complete && node.naturalWidth > 0), `${name} must load`);
    }
    await guesser.keyboard.press('Escape');
    await helpDialog.waitFor({ state: 'hidden' });
    await guesser.locator('#dqPlayers .dq-player-chip').first().click();
    assert.equal(await guesser.locator('#dqTooltip').isVisible(), true);
    assert.ok((await guesser.locator('#dqTooltip').innerText()).length > 5);
    await guesser.waitForTimeout(3300);
    assert.equal(await guesser.locator('#dqTooltip').isVisible(), false);

    // score the round: confirm box first
    await guesser.locator('#dqScoreRoundBtn').click();
    assert.equal(await guesser.locator('#dqBoardActions .dq-confirm-box').count(), 1);
    await guesser.locator('[data-dq-cancel-score]').click();
    assert.equal(await guesser.locator('#dqScoreRoundBtn').count(), 1);
    await guesser.locator('#dqScoreRoundBtn').click();
    await guesser.locator('[data-dq-confirm-score]').click();
    for (const page of pages) await waitPhase(page, 'reveal');

    // ---- reveal: everyone must confirm before the next round ----
    assert.match(await guesser.locator('#dqResultBanner').innerText(), /Real question/);
    assert.equal(await guesser.locator('#dqResultBoard .dq-slot.is-target').count(), 1);
    await sweep(guesser, 'reveal');
    await guesser.locator('#dqNextRoundBtn').click();
    await guesser.waitForFunction(() => lastGameStatePayload.view.ready_player_ids.length === 1);
    assert.equal(await guesser.evaluate(() => lastGameStatePayload.view.phase), 'reveal');
    assert.equal(await guesser.locator('#dqNextRoundBtn').count(), 0);
    await answerers[0].locator('#dqNextRoundBtn').click();
    await answerers[0].waitForFunction(() => lastGameStatePayload.view.ready_player_ids.length === 2);
    assert.equal(await answerers[0].evaluate(() => lastGameStatePayload.view.phase), 'reveal');
    await answerers[1].locator('#dqNextRoundBtn').click();
    for (const page of pages) await waitPhase(page, 'category_selection');
    assert.equal(await first.evaluate(() => lastGameStatePayload.view.round), 2);

    // ---- remaining rounds ----
    for (let round = 2; round <= 3; round += 1) {
      const nextGuesserId = await first.evaluate(() => lastGameStatePayload.view.guesser_id);
      const nextGuesser = pages[ids.indexOf(nextGuesserId)];
      await playRoundFast(pages, nextGuesser);
      for (const page of pages) await waitPhase(page, round === 3 ? 'final_review' : 'reveal');
      if (round < 3) {
        for (const page of pages) await page.locator('#dqNextRoundBtn').click();
        for (const page of pages) await waitPhase(page, 'category_selection');
      }
    }

    // ---- final review: table, details, confirm gate, play again ----
    // The room must still be in play here, otherwise the shared bot scheduler
    // stops and the shared room gate rejects confirm_end.
    assert.equal(await first.evaluate(() => lastGameStatePayload.view.phase), 'final_review');
    assert.equal(await first.evaluate(() => lastGameStatePayload.view.game_over), false);
    assert.deepEqual(await first.evaluate(() => lastGameStatePayload.view.legal_actions), ['confirm_end']);
    assert.equal(await first.evaluate(() => lastGameStatePayload.view.round_history.length), 3);
    assert.equal(await first.locator('#dqFinalTable tbody tr').count(), 3);
    await sweep(first, 'game-over');
    await first.locator('#dqFinalToggle').click();
    assert.equal(await first.locator('#dqFinalDetails .dq-round-row').count(), 3);
    await sweep(first, 'game-over-details');
    assert.equal(await first.locator('#dqPlayAgainBtn').count(), 0);
    assert.equal(await first.locator('#dqConfirmResultBtn').count(), 1);
    await first.locator('#dqConfirmResultBtn').click();
    await first.waitForFunction(() => lastGameStatePayload.view.confirmed_player_ids.length === 1);
    assert.equal(await first.locator('#dqConfirmResultBtn').count(), 0);
    assert.equal(await first.locator('#dqPlayAgainBtn').count(), 0);
    // Two of three confirmations must not unlock Play Again.
    let confirmed = 1;
    for (const page of pages.slice(1)) {
      await page.locator('#dqConfirmResultBtn').click();
      confirmed += 1;
      await page.waitForFunction(
        (count) => lastGameStatePayload.view.confirmed_player_ids.length === count,
        confirmed
      );
      if (confirmed < pages.length) assert.equal(await first.locator('#dqPlayAgainBtn').count(), 0);
    }
    for (const page of pages) await waitPhase(page, 'game_over');
    await sweep(first, 'game-over-unlocked');
    assert.equal(await first.evaluate(() => lastGameStatePayload.view.game_over), true);
    assert.equal(await first.evaluate(() => lastGameStatePayload.view.confirmed_player_ids.length), 3);
    assert.equal(await first.locator('#dqPlayAgainBtn').count(), 1);
    await first.locator('#dqPlayAgainBtn').click();
    for (const page of pages) await waitPhase(page, 'category_selection');
    const reset = await first.evaluate(() => lastGameStatePayload.view);
    assert.equal(reset.round, 1);
    assert.ok(reset.players.every((player) => player.score === 0));
    assert.equal(reset.round_history.length, 0);
    await sweep(first, 'play-again');

    assert.deepEqual(errors, []);
    console.log('dumb_questions browser acceptance: OK');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
