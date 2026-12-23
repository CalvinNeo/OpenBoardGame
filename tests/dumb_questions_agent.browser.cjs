// Browser acceptance for the Dumb Questions Bot Agent badges.
// Run with a local server:
//   ROOM_TEST_URL=http://127.0.0.1:8841 \
//   PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core \
//   node tests/dumb_questions_agent.browser.cjs
// Optional: DQ_OUTPUT (default tmp/dumb-questions-agent-ui).
//
// The script starts a fake OpenAI-compatible endpoint, opens a room with two
// human clients and one bot, turns the room Agent on, and checks that rounds
// played by the Agent are marked at 320 / 390 / 1024 / 1440px.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8841';
const output = process.env.DQ_OUTPUT || 'tmp/dumb-questions-agent-ui';
const widths = [320, 390, 1024, 1440];

function startFakeModel() {
  const requests = [];
  let answers = 0;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      const messages = (body.messages || []).map((message) => (
        typeof message.content === 'string' ? message.content : JSON.stringify(message.content)
      ));
      requests.push({ authorization: req.headers.authorization, messages });
      let content;
      if (messages.some((text) => text.includes('"slot"'))) {
        const match = messages.join('\n').match(/空槽位 \[([^\]]*)\]/);
        const slots = (match ? match[1] : '')
          .split(',')
          .map((item) => Number(item.trim()))
          .filter((item) => Number.isInteger(item));
        content = JSON.stringify({ slot: slots.length ? slots[slots.length - 1] : 0, reason: 'browser acceptance' });
      } else {
        answers += 1;
        content = JSON.stringify({ answer: `Agent answer ${answers}` });
      }
      const payload = JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) });
      res.end(payload);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, requests });
    });
  });
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const model = await startFakeModel();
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

  async function waitPhase(page, phase) {
    await page.waitForFunction(
      (expected) => lastGameStatePayload?.game_type === 'dumb_questions' && lastGameStatePayload.view.phase === expected,
      phase
    );
  }

  async function action(page, type, fields = {}) {
    await page.evaluate(({ type, fields }) => socket.emit('game:action', { action: { type, ...fields } }), { type, fields });
  }

  function emitAck(page, event, payload) {
    return page.evaluate(({ event, payload }) => new Promise((resolve) => {
      socket.timeout(8000).emit(event, payload, (error, response) => {
        resolve(error ? { ok: false, message: String(error) } : response);
      });
    }), { event, payload });
  }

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
      }
      if (panel.scrollWidth > panel.clientWidth + 2) bad.push(`panel overflow ${panel.scrollWidth}/${panel.clientWidth}`);
      const badges = [...panel.querySelectorAll('.dq-answer-agent')].filter((node) => !node.closest('.hidden'));
      for (const badge of badges) {
        const box = badge.getBoundingClientRect();
        const parent = badge.parentElement.getBoundingClientRect();
        if (!box.width || !box.height) bad.push('agent badge hidden');
        if (box.left < -1 || box.right > innerWidth + 1) bad.push('agent badge outside viewport');
        if (box.top < parent.top - 2 || box.bottom > parent.bottom + 2) bad.push('agent badge clipped by its row');
      }
      return { pageOverflow: document.documentElement.scrollWidth > innerWidth, bad, badges: badges.length };
    });
    await page.screenshot({ path: `${output}/${label}.png`, fullPage: true });
    assert.equal(issues.pageOverflow, false, label);
    assert.deepEqual(issues.bad, [], label);
    return issues.badges;
  }

  async function sweep(page, label) {
    const counts = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      counts.push(await layout(page, `${label}-${width}`));
    }
    await page.setViewportSize({ width: 390, height: 900 });
    return counts;
  }

  async function humanGuess(guesser) {
    await waitPhase(guesser, 'guessing');
    for (let card = 0; card < 5; card += 1) {
      await action(guesser, 'reveal_next_card');
      await guesser.waitForFunction(() => !!lastGameStatePayload.view.pending_card);
      const { cardId, slot } = await guesser.evaluate(() => {
        const view = lastGameStatePayload.view;
        const open = view.board_slots.filter((entry) => !entry.card_id).map((entry) => entry.slot).sort((a, b) => b - a);
        return { cardId: view.pending_card.card_id, slot: open[0] };
      });
      await action(guesser, 'place_card', { slot, card_id: cardId });
      await guesser.waitForFunction(() => !lastGameStatePayload.view.pending_card);
    }
    await guesser.waitForFunction(() => lastGameStatePayload.view.legal_actions.includes('finish_ranking'));
    await action(guesser, 'finish_ranking');
  }

  try {
    const host = await client('Host');
    await host.evaluate(() => socket.emit('room:create', {
      name: dqTestName,
      game_type: 'dumb_questions',
      config: { rounds_per_guesser: 2 },
    }));
    await host.waitForFunction(() => roomSessionReady && currentGameType === 'dumb_questions' && isGameAssetsLoaded('dumb_questions'));
    const room = await host.evaluate(() => roomId);
    const guest = await client('Guest');
    await guest.evaluate((id) => socket.emit('room:join', { room_id: id, name: dqTestName }), room);
    await guest.waitForFunction(() => roomSessionReady && currentGameType === 'dumb_questions' && isGameAssetsLoaded('dumb_questions'));
    await host.evaluate((id) => socket.emit('room:add_bot', { room_id: id, name: 'Agent Bot' }), room);
    await host.waitForFunction(() => currentRoomState && currentRoomState.players.length === 3);

    // The shared Bot Agent switch must be offered for this game.
    await host.setViewportSize({ width: 1024, height: 900 });
    await host.evaluate(() => setRoomControlsCollapsed(false));
    await host.waitForTimeout(250);
    assert.equal(await host.locator('#roomAgentConfigBox').isVisible(), true, 'shared Bot Agent row');
    assert.equal(await host.locator('#roomAgentToggle').isVisible(), true, 'shared Bot Agent switch');

    const enabled = await emitAck(host, 'agent:enable', { room_id: room, enabled: true });
    assert.equal(enabled.ok, true, enabled.message);
    const configured = await emitAck(host, 'agent:configure', {
      room_id: room,
      config: { url: `http://127.0.0.1:${model.port}/v1`, api_key: 'sk-browser-test', model: 'fake-model' },
    });
    assert.equal(configured.ok, true, configured.message);

    for (const page of pages) await page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await host.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await host.locator('#startBtn').click();
    for (const page of pages) await waitPhase(page, 'category_selection');
    for (const page of pages) await page.evaluate(() => setRoomControlsCollapsed(true));

    let answerBadgeRound = 0;
    let guessBadgeRound = 0;
    const rounds = [];
    for (let round = 1; round <= 5 && !(answerBadgeRound && guessBadgeRound); round += 1) {
      const ids = await Promise.all(pages.map((page) => page.evaluate(() => lastGameStatePayload.view.you)));
      const guesserId = await host.evaluate(() => lastGameStatePayload.view.guesser_id);
      const guesserPage = pages.find((page, index) => ids[index] === guesserId) || null;
      const before = model.requests.length;

      if (guesserPage) await action(guesserPage, 'select_category', { category: 'player' });
      for (const page of pages) await waitPhase(page, 'answering');
      for (const [index, page] of pages.entries()) {
        if (page === guesserPage) continue;
        await action(page, 'submit_answer', { answer_text: `human answer ${ids[index]}` });
      }
      if (guesserPage) await humanGuess(guesserPage);
      for (const page of pages) await waitPhase(page, 'reveal');

      const summary = await host.evaluate(() => lastGameStatePayload.view.last_round_summary);
      const answerAgents = summary.answers.filter((entry) => entry.agent).length;
      const roundRequests = model.requests.slice(before);
      rounds.push({
        round,
        guesser: guesserPage ? 'human' : 'bot',
        answerAgents,
        guesserAgent: summary.guesser_agent,
        requests: roundRequests.length,
      });

      // The DOM must match the summary on every client.
      for (const page of pages) {
        assert.equal(await page.locator('#dqResultAnswers .dq-answer-agent').count(), answerAgents, `round ${round} answers`);
        assert.equal(
          await page.locator('#dqResultBanner .dq-answer-agent').count(),
          summary.guesser_agent ? 1 : 0,
          `round ${round} guesser`
        );
      }

      if (answerAgents > 0 && !answerBadgeRound) {
        const badge = host.locator('#dqResultAnswers .dq-answer-agent').first();
        assert.match(await badge.innerText(), /🤖 Agent/);
        await host.evaluate(() => {
          window.dqTipLog = [];
          const tip = document.getElementById('dqTooltip');
          new MutationObserver(() => window.dqTipLog.push([Date.now(), tip.className, tip.textContent.slice(0, 24)]))
            .observe(tip, { attributes: true, childList: true, characterData: true, subtree: true });
        });
        await badge.click();
        assert.equal(await host.locator('#dqTooltip').isVisible(), true);
        assert.match(await host.locator('#dqTooltip').innerText(), /Agent/);
        const hidden = await host
          .waitForFunction(() => document.getElementById('dqTooltip').classList.contains('hidden'), null, { timeout: 6000 })
          .then(() => true)
          .catch(() => false);
        const tipLog = await host.evaluate(() => window.dqTipLog);
        assert.equal(hidden, true, `tooltip did not hide: ${JSON.stringify(tipLog)}`);

        await host.locator('#dumbQuestionsExplainBtn').click();
        assert.equal(await host.locator('#dumbQuestionsExplainBtn').getAttribute('aria-pressed'), 'true');
        await badge.click();
        const dialog = host.locator('dialog.obg-explain-dialog');
        await dialog.waitFor({ state: 'visible' });
        assert.match(await dialog.innerText(), /Agent/);
        await host.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });

        const counts = await sweep(host, `reveal-answer-agent-${round}`);
        assert.ok(counts.every((count) => count >= answerAgents), 'answer badges visible at every width');
        answerBadgeRound = round;
      }
      if (summary.guesser_agent && !guessBadgeRound) {
        const badge = host.locator('#dqResultBanner .dq-answer-agent').first();
        assert.match(await badge.innerText(), /🤖 Agent/);
        const counts = await sweep(host, `reveal-guesser-agent-${round}`);
        assert.ok(counts.every((count) => count >= 1), 'guesser badge visible at every width');
        guessBadgeRound = round;
      }
      if (!answerBadgeRound || !guessBadgeRound) {
        for (const page of pages) await page.locator('#dqNextRoundBtn').click();
        for (const page of pages) await waitPhase(page, 'category_selection');
      }
    }

    assert.ok(answerBadgeRound, `no round marked an Agent answer: ${JSON.stringify(rounds)}`);
    assert.ok(guessBadgeRound, `no round marked an Agent guesser: ${JSON.stringify(rounds)}`);

    // Help documents the Bot Agent behaviour.
    await host.locator('#dumbQuestionsHelpBtn').click();
    const helpDialog = host.locator('dialog[data-obg-help-game="dumb_questions"]');
    await helpDialog.waitFor({ state: 'visible' });
    await helpDialog.locator('[data-obg-help-tab="tips"]').click();
    assert.match(await helpDialog.innerText(), /Bot Agent/);
    await host.keyboard.press('Escape');
    await helpDialog.waitFor({ state: 'hidden' });

    const answererRequests = model.requests.filter((entry) => !entry.messages.some((text) => text.includes('"slot"')));
    const guesserRequests = model.requests.filter((entry) => entry.messages.some((text) => text.includes('"slot"')));
    assert.ok(answererRequests.length >= 1, 'the model was asked for an answer');
    assert.ok(guesserRequests.length >= 1, 'the model was asked to place a card');
    assert.ok(model.requests.every((entry) => entry.authorization === 'Bearer sk-browser-test'));
    assert.deepEqual(errors, []);
    console.log(`dumb_questions agent browser acceptance: OK ${JSON.stringify({ rounds, answerBadgeRound, guessBadgeRound })}`);
  } finally {
    await browser.close();
    model.server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
