const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8796';
const output = 'tmp/castle-combo/browser';
const widths = [320, 390, 1024, 1440];
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import copy
import json
from tests.test_castle_combo import make_game, board_entry, play_until
from game.castle_combo import CastleComboGame as Game, CARDS, public_card, _allocate_final_gold, _resolve_effects

state = make_game()
actor = Game.active_player(state)
result = {'initial': Game.get_public_view(state, actor)}
result['hints'] = {'initial': Game.preview_action(state, actor, {'type': 'hint', 'step': state['step']})}
other = next(player_id for player_id in state['players'] if player_id != actor)
result['waiting'] = Game.get_public_view(state, other)
result['hints']['waiting'] = Game.preview_action(state, other, {'type': 'hint', 'step': state['step']})
state['players'][actor]['board'] = [board_entry(102)]
result['one_card'] = Game.get_public_view(state, actor)
result['hints']['one_card'] = Game.preview_action(state, actor, {'type': 'hint', 'step': state['step']})
state['players'][actor]['board'] = [board_entry(102), board_entry(103, 1), board_entry(138, 2), board_entry(1, 1, 1)]
state['effects'] = [{'type': 'PutGoldOnCard', 'cards_limit': 2}]
_resolve_effects(state)
result['purses'] = Game.get_public_view(state, actor)
result['hints']['purses'] = Game.preview_action(state, actor, {'type': 'hint', 'step': state['step']})
state = make_game()
actor = Game.active_player(state)
state.update(stage='choose_effect', pending={'effect': CARDS[108]['effects'][0]}, step=81)
result['choice'] = Game.get_public_view(state, actor)
result['hints']['choice'] = Game.preview_action(state, actor, {'type': 'hint', 'step': state['step']})
state.update(stage='discard', pending={'effect': {'type': 'DiscardFromRiver', 'river': 'castle', 'token': 'gold'}, 'cards': list(state['markets']['castle'])}, step=82)
result['discard'] = Game.get_public_view(state, actor)
result['hints']['discard'] = Game.preview_action(state, actor, {'type': 'hint', 'step': state['step']})
state = make_game(5)
actor = Game.active_player(state)
card_groups = [[32, 8, 100, 104, 102, 121, 136, 133, 31],
               [25, 36, 108, 115, 127, 137, 119, 20, 126],
               [2, 4, 5, 6, 7, 9, 10, 11, 12],
               [13, 14, 15, 16, 17, 18, 19, 21, 22],
               [23, 24, 26, 27, 28, 29, 30, 33, 34]]
for seat, player_id in enumerate(state['turn_order']):
    state['players'][player_id]['board'] = [board_entry(card_id, index % 3 - 2, index // 3 - 1, face_down=index == 8 and seat == 0)
        for index, card_id in enumerate(card_groups[seat])]
state.update(round=9, step=90)
result['five_players'] = Game.get_public_view(state, actor)
state.update(stage='final_review', index=5)
_allocate_final_gold(state)
result['final_review'] = Game.get_public_view(state, actor)
result['hints']['final_review'] = Game.preview_action(state, actor, {'type': 'hint', 'step': state['step']})
result['spectator'] = Game.get_public_view(state, 'spectator')
result['hints']['spectator'] = Game.preview_action(state, 'spectator', {'type': 'hint', 'step': state['step']})
state = make_game()
play_until(state, 'round_over')
result['round_review'] = Game.get_public_view(state, Game.active_player(make_game()))
result['hints']['round_review'] = Game.preview_action(state, Game.active_player(make_game()), {'type': 'hint', 'step': state['step']})
result['all_cards'] = [public_card(card_id) for card_id in CARDS]
print(json.dumps(result))
`], { encoding: 'utf8' }));

async function layout(page, label) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const bad = [];
    const visible = node => {
      const box = node.getBoundingClientRect();
      return box.width && box.height && !node.closest('.hidden, dialog:not([open])')
        && !(node.closest('details:not([open])') && !node.closest('summary'));
    };
    for (const node of document.querySelectorAll('#castleComboPanel *, dialog[open] *')) {
      if (!visible(node)) continue;
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`viewport: ${node.className}`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2
          && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push(`overflow: ${node.className} ${node.scrollWidth}/${node.clientWidth}`);
    }
    for (const selector of ['.cc-layout', '.cc-card', '.cc-card-top', '.cc-shields', '.cc-resources', '.cc-market-cards', '.cc-board', '.cc-players', '.cc-board-heading', '.cc-market-tools', '.cc-review > header', '.cc-review > footer', '.cc-score-row', '.obg-help-head']) {
      for (const container of document.querySelectorAll(selector)) {
        if (!visible(container)) continue;
        const boxes = [...container.children].filter(visible).map(node => node.getBoundingClientRect());
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            if (Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left) > 2
                && Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top) > 2) bad.push(`overlap: ${selector}`);
          }
        }
      }
    }
    const header = ['gameReconnectBtn', 'castleComboHelpBtn'].map(id => document.getElementById(id).getBoundingClientRect());
    if (Math.abs(header[0].top + header[0].height / 2 - header[1].top - header[1].height / 2) > 3) bad.push('Help/Reconnect not on one line');
    const hint = document.getElementById('castleComboHintBtn').getBoundingClientRect();
    if (hint.right > header[1].left + 1 || Math.abs(hint.top + hint.height / 2 - header[1].top - header[1].height / 2) > 3) bad.push('Hint is not immediately left of Help');
    return { scroll: document.documentElement.scrollWidth > innerWidth, bad };
  });
  if (issues.scroll || issues.bad.length) await page.screenshot({ path: `${output}/failure-${label}.png`, fullPage: true });
  assert.deepEqual(issues, { scroll: false, bad: [] }, label);
}

async function show(page, fixture) {
  await page.evaluate(view => renderCastleComboGameState({ room_id: currentRoomState.room_id, game_type: 'castle_combo', view }), fixture);
}

async function lastHintRequest(page) {
  return page.evaluate(() => castleComboCaptured.filter(entry => entry.event === 'game:preview').at(-1).payload);
}

async function deliverHint(page, request, preview, room) {
  await page.evaluate(data => socket.listeners('game:preview').forEach(listener => listener({
    room_id: data.room || currentRoomState.room_id, request_id: data.request.request_id, preview: data.preview
  })), { request, preview, room });
}

async function startRoom(browser, errors) {
  async function client(width, name) {
    const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 1000 }, hasTouch: width < 500 });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    return { context, page, name };
  }
  const host = await client(390, 'Alexandria the Explorer');
  assert.equal(await host.page.locator('#castleComboPanel').evaluate(node => node.children.length), 0);
  assert.equal(await host.page.locator('script[src*="castle_combo.js"]').count(), 0);
  await host.page.evaluate(name => socket.emit('room:create', { name, game_type: 'castle_combo' }), host.name);
  await host.page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('castle_combo'));
  await host.page.evaluate(() => { closeSettingsModal(); setRoomControlsCollapsed(true); });
  const hintButton = host.page.getByRole('button', { name: 'Hint', exact: true });
  assert.equal(await hintButton.innerText(), '💡');
  await hintButton.click();
  assert.equal(await hintButton.getAttribute('aria-expanded'), 'true');
  assert.match(await host.page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /Start/);
  await host.page.keyboard.press('Escape');
  const roomId = await host.page.evaluate(() => currentRoomState.room_id);
  const guest = await client(1440, 'Benedict of the Green Valley');
  await guest.page.evaluate(data => socket.emit('room:join', data), { room_id: roomId, name: guest.name });
  await guest.page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('castle_combo'));
  for (const client of [host, guest]) await client.page.evaluate(() => socket.emit('room:ready', { ready: true }));
  await host.page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
  await host.page.evaluate(() => socket.emit('room:start', { config: { seed: 1 } }));
  for (const client of [host, guest]) {
    await client.page.waitForFunction(() => lastGameStatePayload?.game_type === 'castle_combo');
    await client.page.evaluate(() => setRoomControlsCollapsed(true));
  }
  return { host, guest };
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const { host, guest } = await startRoom(browser, errors);
    const page = host.page;
    const guestPage = guest.page;
    const beforeHint = await page.evaluate(() => JSON.stringify(lastGameStatePayload));
    const messenger = await page.evaluate(() => lastGameStatePayload.view.messenger);
    await page.locator(`[data-cc-location="${messenger}"] [data-cc-card]`).first().click();
    await page.locator('[data-cc-slot="0,0"]').click();
    await page.locator('#castleComboHintBtn').click();
    await page.locator('dialog.obg-hint-dialog .cc-hint-item').first().waitFor();
    assert.equal(await page.evaluate(() => JSON.stringify(lastGameStatePayload)), beforeHint, 'Hint does not advance or change the game');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-cc-preview]').count(), 1, 'Closing Hint preserves the local placement preview');
    await page.keyboard.press('Escape');
    await guestPage.locator('#castleComboHintBtn').click();
    await guestPage.locator('dialog.obg-hint-dialog .cc-hint-item').first().waitFor();
    assert.match(await guestPage.locator('.cc-hint-summary').innerText(), /还不能招募|cannot recruit/);
    for (let turn = 0; turn < 2; turn += 1) {
      const view = await page.evaluate(() => lastGameStatePayload.view);
      const client = view.active_player === view.you ? page : guestPage;
      const messenger = view.messenger;
      await client.locator(`[data-cc-market="${messenger}"]`).click();
      await client.locator(`[data-cc-location="${messenger}"] [data-cc-card]`).first().click();
      await client.locator('[data-cc-face="down"]').click();
      await client.locator('[data-cc-slot="0,0"]').click();
      assert.equal(await client.evaluate(() => lastGameStatePayload.view.step), view.step, 'Selection spends no resources');
      await client.locator('[data-cc-preview] [data-cc-commit]').click();
      for (const target of [page, guestPage]) await target.waitForFunction(step => lastGameStatePayload.view.step > step, view.step);
      if (turn === 0) {
        await guestPage.waitForFunction(() => {
          return Boolean(document.querySelector('.cc-hint-placement'));
        });
        await guestPage.keyboard.press('Escape');
      }
    }
    for (const target of [page, guestPage]) assert.equal(await target.locator('#castleComboReview').isVisible(), true);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), 'round_over');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => roomSessionReady && lastGameStatePayload?.game_type === 'castle_combo' && isGameAssetsLoaded('castle_combo'));
    assert.equal(await page.locator('#castleComboReview').isVisible(), true, 'Reconnect restores round review');
    await page.getByRole('button', { name: 'Next Round', exact: true }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.ready.includes(lastGameStatePayload.view.you));
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), 'round_over');
    assert.equal(await page.getByRole('button', { name: 'Waiting for table…', exact: true }).isDisabled(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#castleComboReview').isVisible(), false);
    await page.locator('[data-cc-review-open]').click();
    assert.equal(await page.locator('#castleComboReview').isVisible(), true);
    await guestPage.getByRole('button', { name: 'Next Round', exact: true }).click();
    for (const target of [page, guestPage]) await target.waitForFunction(() => lastGameStatePayload.view.round === 2 && lastGameStatePayload.view.stage === 'recruit');
    assert.equal(await page.locator('#castleComboReview').isVisible(), false);
    await page.evaluate(() => { setRoomControlsCollapsed(true); window.castleComboCaptured = []; window.castleComboOriginalEmit = socket.emit.bind(socket); socket.emit = (event, payload) => castleComboCaptured.push({ event, payload }); });

    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      for (const fixture of ['initial', 'five_players', 'choice', 'purses', 'discard']) {
        await show(page, fixtures[fixture]);
        await layout(page, `${fixture}-${width}`);
        if (['initial', 'five_players', 'purses'].includes(fixture)) await page.screenshot({ path: `${output}/${fixture}-${width}.png`, fullPage: true });
      }
      await show(page, fixtures.five_players);
      await page.locator('.cc-extras details').evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
      await layout(page, `expanded-details-${width}`);
      await page.locator('.cc-extras details').evaluateAll(nodes => nodes.forEach(node => { node.open = false; }));
      await page.screenshot({ path: `${output}/five-players-selected-${width}.png`, fullPage: true });
      await show(page, fixtures.final_review);
      await layout(page, `final-${width}`);
      await page.screenshot({ path: `${output}/final-${width}.png`, fullPage: true });
      const review = page.locator('#castleComboReview');
      assert.equal(await review.isVisible(), true);
      await page.locator('#castleComboReviewBody').evaluate(node => { node.scrollTop = node.scrollHeight; });
      assert.equal(await page.locator('[data-cc-review-confirm]').evaluate(node => {
        const box = node.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight;
      }), true);
      await page.keyboard.press('Escape');
      assert.equal(await review.isVisible(), false);
      await page.locator('[data-cc-review-open]').click();
      assert.equal(await review.isVisible(), true);
      await page.locator('#castleComboReviewClose').click();
      await show(page, fixtures.initial);
      await page.locator('#castleComboHelpBtn').click();
      const help = page.locator('dialog[data-obg-help-game="castle_combo"]');
      for (const language of ['zh', 'en']) {
        await help.locator(`[data-obg-help-lang="${language}"]`).click();
        const tabs = await help.locator('[data-obg-help-tab]').evaluateAll(nodes => nodes.map(node => node.dataset.obgHelpTab));
        assert.deepEqual(tabs, ['__basic', 'turn', 'grid', 'abilities', 'score', 'icons']);
        for (const tab of tabs) {
          await help.locator(`[data-obg-help-tab="${tab}"]`).click();
          assert.doesNotMatch(await help.locator('.obg-help-body').innerText(), /[；;]/);
          await layout(page, `help-${language}-${tab}-${width}`);
          if (tab === 'turn' || tab === 'grid') {
            assert.equal(await help.locator('figure.cc-help-example figcaption').count(), 1);
            await help.screenshot({ path: `${output}/help-${language}-${tab}-${width}.png` });
          }
          if (tab === 'score') {
            assert.equal(await help.locator('.cc-help-score tfoot td').innerText(), '16');
            await help.screenshot({ path: `${output}/help-${language}-score-${width}.png` });
          }
        }
      }
      await page.screenshot({ path: `${output}/help-${width}.png`, fullPage: true });
      await page.keyboard.press('Escape');
      assert.equal(await help.isVisible(), false);
      for (const fixture of ['initial', 'one_card', 'choice', 'purses', 'discard', 'waiting', 'round_review', 'final_review', 'spectator']) {
        await show(page, fixtures[fixture]);
        if (await page.locator('#castleComboReview').isVisible()) await page.keyboard.press('Escape');
        await page.locator('#castleComboHintBtn').click();
        const request = await lastHintRequest(page);
        await deliverHint(page, request, fixtures.hints[fixture]);
        for (const language of ['zh', 'en']) {
          await page.locator(`dialog.obg-hint-dialog [data-obg-help-lang="${language}"]`).click();
          const hint = page.locator('dialog[data-obg-hint-game="castle_combo"]');
          const text = await hint.locator('.obg-help-body').innerText();
          assert.match(text, language === 'zh' ? /[\u4e00-\u9fff]/ : /[A-Za-z]/);
          assert.doesNotMatch(text, /[；;]/);
          const ranked = ['initial', 'one_card', 'choice', 'purses', 'discard'].includes(fixture);
          assert.equal(await hint.locator('.cc-hint-first').count(), Number(ranked));
          if (fixture === 'one_card') {
            assert.match(await hint.locator('.cc-hint-placement').first().innerText(), language === 'zh' ? /乡村牧师/ : /Vicar/);
            assert.equal(await hint.locator('.cc-hint-list [data-cc-hint-retry], .cc-hint-list button').count(), 0);
          }
          await layout(page, `hint-${fixture}-${language}-${width}`);
          if (fixture === 'initial' && language === 'zh') await page.screenshot({ path: `${output}/hint-${width}.png`, fullPage: true });
          if (fixture === 'one_card') await hint.screenshot({ path: `${output}/hint-${language}-placement-${width}.png` });
        }
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false);
      }
    }

    await show(page, fixtures.initial);
    await page.locator('#castleComboHintBtn').click();
    const oldHint = await lastHintRequest(page);
    await show(page, { ...fixtures.initial, step: 501 });
    const newHint = await lastHintRequest(page);
    assert.notEqual(oldHint.request_id, newHint.request_id);
    await deliverHint(page, oldHint, fixtures.hints.initial);
    assert.equal(await page.locator('.cc-hint-summary').count(), 0, 'Late advice from an old decision is ignored');
    await deliverHint(page, newHint, { ...fixtures.hints.initial, step: 501 }, 'a-different-room');
    assert.equal(await page.locator('.cc-hint-summary').count(), 0, 'Advice from another room is ignored');
    await deliverHint(page, newHint, { ...fixtures.hints.initial, step: 501 });
    assert.equal(await page.locator('.cc-hint-summary').count(), 1);
    await page.keyboard.press('Escape');
    await page.locator('#castleComboHintBtn').click();
    const staleRequest = await lastHintRequest(page);
    await deliverHint(page, staleRequest, { kind: 'hint', step: 502, stale: true, stage: 'recruit' });
    await page.locator('[data-cc-hint-retry]').click();
    const retryRequest = await lastHintRequest(page);
    assert.notEqual(retryRequest.request_id, staleRequest.request_id);
    await deliverHint(page, retryRequest, { ...fixtures.hints.initial, step: 501 });
    assert.equal(await page.locator('.cc-hint-summary').count(), 1);
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await page.locator('#castleComboHintBtn').click();
    const cancelledRequest = await lastHintRequest(page);
    await page.keyboard.press('Escape');
    await deliverHint(page, cancelledRequest, { ...fixtures.hints.initial, step: 501 });
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'A response cannot reopen a closed Hint');
    await page.locator('#castleComboExplainBtn').click();
    await page.locator('#castleComboHintBtn').click();
    await deliverHint(page, await lastHintRequest(page), { ...fixtures.hints.initial, step: 501 });
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), true, 'Hint remains accessible from Explain mode');
    await page.evaluate(() => showCastleComboHeaderActions(false));
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'Hiding the game closes Hint');
    await page.evaluate(() => showCastleComboHeaderActions(true));
    await page.locator('#castleComboHintBtn').click();
    const resetRequest = await lastHintRequest(page);
    await page.evaluate(() => clearCastleComboState());
    await deliverHint(page, resetRequest, { ...fixtures.hints.initial, step: 501 });
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false, 'Reset discards pending advice');
    await show(page, fixtures.initial);
    await page.evaluate(() => { castleComboCaptured.length = 0; });

    await page.setViewportSize({ width: 320, height: 844 });
    for (const place of ['castle', 'village']) {
      const cards = fixtures.all_cards.filter(card => card.place === place);
      for (let batch = 0; batch < cards.length; batch += 3) {
        const view = JSON.parse(JSON.stringify(fixtures.initial));
        view.step = 200 + batch;
        view.messenger = place;
        view.markets[place] = cards.slice(batch, batch + 3).map(card => ({ ...card, price: Math.max(0, card.cost - 3) }));
        view.players.find(player => player.player_id === view.you).board = view.markets[place].map((card, index) => ({ id: card.id, card, x: index, y: 0, face_down: false, purse: 0 }));
        view.placements = [];
        await show(page, view);
        await page.locator(`[data-cc-market="${place}"]`).click();
        await layout(page, `all-cards-${place}-${batch}`);
      }
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await show(page, fixtures.initial);
    await page.locator('[data-cc-location="village"] [data-cc-card]').first().click();
    await page.locator('[data-cc-face="down"]').click();
    await page.locator('[data-cc-slot="0,0"]').click();
    await layout(page, 'recruit-preview-390');
    await page.screenshot({ path: `${output}/recruit-preview-390.png`, fullPage: true });
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 320, height: 568 });
    await show(page, fixtures.final_review);
    await layout(page, 'final-short-320');
    await page.screenshot({ path: `${output}/final-short-320.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await show(page, fixtures.initial);
    await page.locator('#castleComboHelpBtn').click();
    const shortHelp = page.locator('dialog[data-obg-help-game="castle_combo"]');
    await shortHelp.locator('[data-obg-help-lang="en"]').click();
    await shortHelp.locator('[data-obg-help-tab="turn"]').click();
    const headBefore = await shortHelp.locator('.obg-help-head').boundingBox();
    const tabsBefore = await shortHelp.locator('.obg-help-tabs').boundingBox();
    const bodyScroll = await shortHelp.locator('.obg-help-body').evaluate(node => { node.scrollTop = node.scrollHeight; return node.scrollTop; });
    assert(bodyScroll > 0);
    assert.deepEqual(await shortHelp.locator('.obg-help-head').boundingBox(), headBefore);
    assert.deepEqual(await shortHelp.locator('.obg-help-tabs').boundingBox(), tabsBefore);
    await layout(page, 'help-short-320');
    await shortHelp.screenshot({ path: `${output}/help-short-320.png` });
    await shortHelp.locator('.obg-help-close').click();
    await page.locator('#castleComboHintBtn').click();
    await deliverHint(page, await lastHintRequest(page), fixtures.hints.initial);
    for (const language of ['zh', 'en']) {
      await page.locator(`dialog.obg-hint-dialog [data-obg-help-lang="${language}"]`).click();
      const headerBefore = await page.locator('dialog.obg-hint-dialog .obg-help-head').boundingBox();
      await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
      assert.deepEqual(await page.locator('dialog.obg-hint-dialog .obg-help-head').boundingBox(), headerBefore, 'Hint controls stay fixed while advice scrolls');
      assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-close').evaluate(node => {
        const box = node.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight;
      }), true, 'Short screens keep Close reachable');
      await layout(page, `hint-short-${language}-320`);
    }
    await page.screenshot({ path: `${output}/hint-short-320.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await page.evaluate(() => { castleComboCaptured.length = 0; });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-cc-market="castle"]').click();
    assert.equal(await page.locator('[data-cc-key="move_messenger"]').isEnabled(), true);
    await page.locator('[data-cc-key="move_messenger"]').click();
    assert.equal(await page.locator('[data-cc-commit]').count(), 1);
    assert.equal(await page.evaluate(() => castleComboCaptured.length), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-cc-commit]').count(), 0);
    await page.locator('[data-cc-key="refresh"]').click();
    await page.locator('[data-cc-commit]').click();
    assert.equal(await page.evaluate(() => castleComboCaptured.at(-1).payload.action.type), 'refresh');
    await show(page, fixtures.initial);
    await page.evaluate(() => { castleComboCaptured.length = 0; });
    await page.locator('[data-cc-market="village"]').click();
    const marketCards = page.locator('[data-cc-location="village"] [data-cc-card]');
    await marketCards.first().click();
    await page.locator('[data-cc-slot="0,0"]').click();
    assert.equal(await page.locator('[data-cc-preview]').count(), 1);
    await page.locator('[data-cc-cancel]').click();
    assert.equal(await page.locator('[data-cc-preview]').count(), 0);
    await marketCards.first().click();
    await page.locator('[data-cc-slot="0,0"]').click();
    await page.locator('#castleComboRound').click();
    assert.equal(await page.locator('[data-cc-preview]').count(), 0);
    assert.equal(await page.evaluate(() => castleComboCaptured.length), 0);

    await show(page, fixtures.one_card);
    const reached = new Set();
    for (let horizontal = 0; horizontal < 3; horizontal += 1) {
      for (let vertical = 0; vertical < 3; vertical += 1) {
        for (const coordinate of await page.locator('[data-cc-slot][aria-disabled="false"]').evaluateAll(nodes => nodes.map(node => node.dataset.ccSlot))) reached.add(coordinate);
        const direction = horizontal % 2 ? '0,-1' : '0,1';
        if (vertical < 2) {
          const arrow = page.locator(`[data-cc-frame="${direction}"]`);
          if (await arrow.isEnabled()) await arrow.click();
        }
      }
      const arrow = page.locator('[data-cc-frame="1,0"]');
      if (await arrow.isEnabled()) await arrow.click();
    }
    for (const position of fixtures.one_card.placements) assert(reached.has(`${position.x},${position.y}`), `Frame exposes ${JSON.stringify(position)}`);
    await page.locator('[data-cc-frame="-1,0"]').click();
    const frameBefore = await page.locator('[data-cc-slot]').first().getAttribute('data-cc-slot');
    await page.locator('[data-cc-location="village"] [data-cc-card]').nth(0).click();
    await page.locator('[data-cc-location="village"] [data-cc-card]').nth(1).click();
    assert.equal(await page.locator('[data-cc-slot]').first().getAttribute('data-cc-slot'), frameBefore, 'Changing a character preserves frame');
    assert.equal(await page.evaluate(() => castleComboCaptured.length), 0, 'Frame does not send a game action');

    await show(page, fixtures.choice);
    await page.locator('[data-cc-choice="1"]').click();
    assert.equal(await page.evaluate(() => castleComboCaptured.at(-1).payload.action.choice), 1);
    await show(page, fixtures.purses);
    const purseButtons = page.locator('[data-cc-purse]');
    await purseButtons.nth(0).click();
    assert.equal(await page.locator('[data-cc-commit]').isDisabled(), true);
    await purseButtons.nth(2).click();
    assert.equal(await page.locator('[data-cc-commit]').isEnabled(), true);
    await page.locator('[data-cc-commit]').click();
    assert.equal(await page.evaluate(() => castleComboCaptured.at(-1).payload.action.cards.length), 2);
    await show(page, fixtures.discard);
    await page.locator('[data-cc-location="castle"] [data-cc-card]').first().click();
    await page.locator('[data-cc-commit]').click();
    assert.equal(await page.evaluate(() => castleComboCaptured.at(-1).payload.action.type), 'discard');

    await show(page, fixtures.initial);
    await page.evaluate(() => { castleComboCaptured.length = 0; });
    await page.locator('[data-cc-key="move_messenger"]').click();
    await page.locator('[data-cc-commit]').click();
    const locked = { ...fixtures.initial, key_used: true, legal_actions: ['recruit'], step: 120 };
    await show(page, locked);
    assert.equal(await page.locator('[data-cc-key="move_messenger"]').isDisabled(), true);
    await page.evaluate(() => { castleComboCaptured.length = 0; });
    await page.locator('#castleComboExplainBtn').click({ force: true });
    const disabledBox = await page.locator('[data-cc-key="move_messenger"]').boundingBox();
    await page.mouse.click(disabledBox.x + disabledBox.width / 2, disabledBox.y + disabledBox.height / 2);
    assert.equal(await page.locator('dialog.obg-explain-dialog[open]').count(), 1, 'Explain reaches disabled buttons');
    assert.match(await page.locator('.obg-explain-text').innerText(), /钥匙|key/i);
    assert.equal(await page.evaluate(() => castleComboCaptured.length), 0);
    await page.keyboard.press('Escape');
    await page.locator('[data-cc-market="village"]').click();
    await page.locator('#castleComboExplainBtn').click({ force: true });
    await page.locator('[data-cc-location="village"] [data-cc-card]').first().click();
    assert.match(await page.locator('.obg-explain-text').innerText(), /Carpenter|木匠/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-cc-card][aria-pressed="true"]').count(), 0, 'Explain never selects a card');

    await show(page, fixtures.initial);
    const resource = page.locator('#castleComboResources [data-cc-tip]').nth(1);
    await resource.click();
    assert.equal(await page.locator('#castleComboTooltip').isVisible(), true);
    await page.waitForTimeout(3150);
    assert.equal(await page.locator('#castleComboTooltip').isVisible(), false, 'Tap tooltip expires after three seconds');
    const cardBox = await page.locator('[data-cc-location="village"] [data-cc-card]').first().boundingBox();
    await page.mouse.move(cardBox.x + 20, cardBox.y + 20);
    await page.mouse.down();
    await page.mouse.move(cardBox.x + 20, cardBox.y + 70, { steps: 6 });
    await page.mouse.up();
    assert.equal(await page.locator('[data-cc-card][aria-pressed="true"]').count(), 0, 'Scrolling gesture does not select');
    await page.locator('[data-cc-location="village"] [data-cc-card]').first().click();
    assert.equal(await page.locator('#castleComboTooltip').isVisible(), false, 'Interactive cards do not open tips');

    await show(page, fixtures.initial);
    await page.keyboard.press('Escape');
    await page.locator('[data-cc-market="village"]').click();
    await page.locator('[data-cc-location="village"] [data-cc-card]').first().scrollIntoViewIfNeeded();
    const touchBox = await page.locator('[data-cc-location="village"] [data-cc-card]').first().boundingBox();
    const touch = await host.context.newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchBox.x + 25, y: touchBox.y + 50 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchBox.x + 25, y: touchBox.y + 10 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchBox.x + 25, y: Math.max(1, touchBox.y - 40) }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-cc-card][aria-pressed="true"]').count(), 0, 'Actual touch scrolling does not select a card');
    await touch.detach();
    await page.locator('[data-cc-location="village"] [data-cc-card]').first().tap();
    assert.equal(await page.locator('[data-cc-card][aria-pressed="true"]').count(), 1, 'A tap after a cancelled gesture still works');

    await show(page, fixtures.spectator);
    assert.equal(await page.locator('[data-cc-review-confirm]').count(), 0);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { clearCastleComboState(); });
    assert.equal(await page.locator('#castleComboTable').isVisible(), false);
    assert.equal(await page.locator('#castleComboLobby').isVisible(), true);
    assert.equal(await page.locator('#castleComboReview').isVisible(), false);
    await page.evaluate(() => { socket.emit = castleComboOriginalEmit; });
    for (let turn = 0; turn < 35; turn += 1) {
      const view = await page.evaluate(() => lastGameStatePayload.view);
      if (view.stage === 'final_review') break;
      if (view.stage === 'round_over') {
        const step = view.step;
        await Promise.all([page, guestPage].map(client => client.evaluate(step => socket.emit('game:action', { action: { type: 'next_round', step } }), step)));
        for (const target of [page, guestPage]) await target.waitForFunction(step => lastGameStatePayload.view.step > step, step);
      } else {
        const client = view.active_player === view.you ? page : guestPage;
        await client.evaluate(() => {
          const current = lastGameStatePayload.view;
          socket.emit('game:action', { action: { type: 'recruit', step: current.step, card: current.markets[current.messenger][0].id, ...current.placements[0], face_down: true } });
        });
        for (const target of [page, guestPage]) await target.waitForFunction(step => lastGameStatePayload.view.step > step, view.step);
      }
    }
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), 'final_review');
    for (const target of [page, guestPage]) {
      assert.equal(await target.locator('#castleComboReview').isVisible(), true);
      assert.equal(await target.locator('#reopenBtn').isVisible(), false, 'Play Again stays hidden until everyone confirms');
    }
    await page.locator('[data-cc-review-confirm="confirm_end"]').click();
    await page.waitForFunction(() => lastGameStatePayload.view.ready.includes(lastGameStatePayload.view.you));
    assert.equal(await page.evaluate(() => currentRoomState.status), 'in_game');
    await guestPage.locator('[data-cc-review-confirm="confirm_end"]').click();
    for (const target of [page, guestPage]) await target.waitForFunction(() => currentRoomState.status === 'game_over' && lastGameStatePayload.view.game_over);
    await page.locator('#castleComboReviewClose').click();
    await page.evaluate(() => setRoomControlsCollapsed(false));
    await page.locator('#reopenBtn').click();
    for (const target of [page, guestPage]) await target.waitForFunction(() => currentRoomState.status === 'in_game' && lastGameStatePayload.view.round === 1 && lastGameStatePayload.view.players.every(player => !player.board.length));
    assert.equal(await page.locator('#castleComboReview').isVisible(), false, 'Play Again clears old results');
    assert.equal(await page.locator('script[src*="castle_combo.js"]').count(), 1, 'Lazy scripts load once');
    assert.deepEqual(errors, []);
    console.log('Castle Combo: live read-only Hint, selection preservation, turn refresh, stale/foreign/late response handling, bilingual ranked advice for every phase, Hint/Help/Reconnect header at 320/390/1024/1440px, plus nine-round game/reconnect/confirmation/Play Again, all 78 card faces, Help/Explain, frame, abilities, tips and touch-scroll checks passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
