const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8796';
const output = process.env.HARMONIES_UI_OUTPUT || 'tmp/harmonies-ui';
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import copy
import json
from game.harmonies import HarmoniesGame as Game, CARDS, board_coordinates, can_place_token

members = [{"player_id": "alice", "name": "Alice 雨林探索者", "seat": 0},
           {"player_id": "bob", "name": "Bob A very long landscape architect", "seat": 1},
           {"player_id": "carol", "name": "Carol", "seat": 2},
           {"player_id": "daria", "name": "Daria", "seat": 3}]
result = {}
for side in ("A", "B"):
    state = Game.init_game({"seed": 37, "side": side}, members)
    player = state["players"]["alice"]
    stacks = [["green"], ["brown", "green"], ["brown", "brown", "green"],
              ["gray"], ["gray", "gray"], ["gray", "gray", "gray"],
              ["blue"], ["yellow"], ["gray", "red"], ["brown"], ["brown", "brown"], ["red"]]
    for index, stack in enumerate(stacks):
        player["board"][index]["stack"] = list(stack)
    player["cards"] = [{"id": card, "placed": placed} for card, placed in
                        [("meerkat", 1), ("bat", 0), ("ladybug", 2), ("spirit_lion", 0), ("fennec", 3)]]
    for coordinate, stack in [((2,1), ["gray"]), ((1,1), ["yellow"]), ((2,2), ["gray"]), ((1,2), ["yellow"])]:
        player["board"][board_coordinates(side).index(coordinate)]["stack"] = stack
    state["turn"].update({"tokens_taken": True, "hand": ["brown", "green", "gray"]})
    result[side] = Game.get_public_view(state, "alice")
    waiting = copy.deepcopy(state)
    waiting["turn_index"] = 1
    waiting["current_turn"] = "bob"
    result[side + "_waiting"] = Game.get_public_view(waiting, "alice")
    state["stage"] = "round_review"
    state["current_turn"] = None
    state["round_summary"] = [{"player_id": member["player_id"], "total": 30 + index, "delta": 8 + index}
                               for index, member in enumerate(members)]
    result[side + "_review"] = Game.get_public_view(state, "alice")
    state["stage"] = "final_review"
    from game.harmonies import score_player
    state["scores"] = {identity: score_player(owned, side) for identity, owned in state["players"].items()}
    state["winner"] = ["alice"]
    result[side + "_final"] = Game.get_public_view(state, "alice")

spirit = Game.init_game({"seed": 4, "side": "B", "nature_spirits": True}, members[:1])
result["spirit"] = Game.get_public_view(spirit, "alice")
solo = Game.init_game({"seed": 5}, members[:1])
solo["turn"].update({"tokens_taken": True, "hand": []})
result["solo_cycle"] = Game.get_public_view(solo, "alice")
print(json.dumps(result))
`], { encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 }));

async function layout(page, label, screenshot = false) {
  await page.mouse.move(1, 1);
  const issues = await page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('Page scrolls horizontally');
    for (const node of document.querySelectorAll('#harmoniesPanel *, #harmoniesConfigBox *, dialog[open] *')) {
      if (node.namespaceURI === 'http://www.w3.org/2000/svg' || node.closest('svg')) continue;
      if (!node.checkVisibility({ checkVisibilityCSS: true }) || node.closest('.hidden')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.left < -1 || box.right > innerWidth + 1) problems.push(`Viewport: ${node.className}`);
      const style = getComputedStyle(node);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) problems.push(`Content overflow: ${node.className}`);
    }
    for (const selector of ['.harmonies-scoreline', '.harmonies-market', '.harmonies-card-market', '.harmonies-players', '.harmonies-owned', '.harmonies-placement', '.harmonies-turnbar', '.harmonies-caption', '.harmonies-card-head', '.harmonies-card-track', '.harmonies-hand', 'dialog[open] .obg-help-head', 'dialog[open] .obg-help-lang', 'dialog[open] .obg-help-tabs']) {
      for (const container of document.querySelectorAll(selector)) {
        if (!container.checkVisibility() || container.closest('.hidden')) continue;
        const boxes = [...container.children].map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            const horizontal = Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left);
            const vertical = Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top);
            if (horizontal > 2 && vertical > 2) problems.push(`Overlap: ${selector}`);
          }
        }
      }
    }
    const title = document.querySelector('.game-panel-title').getBoundingClientRect();
    const reconnect = document.querySelector('#gameReconnectBtn').getBoundingClientRect();
    const help = document.querySelector('#harmoniesHelpBtn');
    const hint = document.querySelector('#harmoniesHintBtn');
    if (help.checkVisibility() && Math.abs(help.getBoundingClientRect().top - reconnect.top) > 10) problems.push('Help and Reconnect wrap');
    if (hint.checkVisibility() && (hint.getBoundingClientRect().right > help.getBoundingClientRect().left + 1 || Math.abs(hint.getBoundingClientRect().top - help.getBoundingClientRect().top) > 10)) problems.push('Hint is not immediately left of Help');
    if (reconnect.bottom > title.bottom + 2) problems.push('Reconnect outside title');
    return problems;
  });
  assert.deepEqual(issues, [], label);
  if (screenshot) await page.screenshot({ path: `${output}/${label}.png`, fullPage: true });
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 920 }, hasTouch: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    assert.equal(await page.locator('#harmoniesPanel').evaluate(node => node.children.length), 0, 'Lazy panel starts empty');
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => /\/games\/harmonies\./.test(entry.name))), false);
    await page.evaluate(() => socket.emit('room:create', { name: 'Alice', game_type: 'harmonies' }));
    await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('harmonies'));
    assert.equal(await page.locator('#harmoniesConfigBox').isVisible(), true);
    assert.match(await page.locator('#harmoniesHintBtn').innerText(), /💡/);
    assert.equal(await page.locator('#harmoniesHintBtn').getAttribute('aria-label'), 'Hint');
    await page.evaluate(() => setRoomControlsCollapsed(true));
    await page.locator('#harmoniesHintBtn').click();
    await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="en"]').click();
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /Start the game/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false);
    await page.evaluate(() => setRoomControlsCollapsed(false));
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      await layout(page, `lobby-${width}`, true);
    }
    const guestContext = await browser.newContext({ viewport: { width: 1024, height: 920 } });
    const guest = await guestContext.newPage();
    guest.on('pageerror', error => errors.push(error.message));
    await guest.route('https://fonts.googleapis.com/**', route => route.abort());
    await guest.goto(base, { waitUntil: 'domcontentloaded' });
    await guest.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    const room = await page.evaluate(() => roomId);
    await guest.evaluate(room => socket.emit('room:join', { room_id: room, name: 'Bob' }), room);
    await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('harmonies'));
    for (const client of [page, guest]) await client.evaluate(() => socket.emit('room:ready', { ready: true }));
    await page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await page.setViewportSize({ width: 390, height: 920 });
    await page.locator('#harmoniesSide').selectOption('B');
    await page.locator('#harmoniesSpirits').check();
    await page.locator('#startBtn').click();
    for (const client of [page, guest]) await client.waitForFunction(() => lastGameStatePayload?.game_type === 'harmonies' && document.querySelector('#harmoniesBoard').children.length === 25);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.config.side), 'B');
    assert.equal(await page.locator('#harmoniesConfigBox').isVisible(), false);
    assert.equal(await page.locator('#reopenBtn').isVisible(), false);
    await page.locator('#harmoniesSpiritOffers .harmonies-card').first().click();
    await page.locator('#harmoniesSpiritOffers button').filter({ hasText: /^Choose$/ }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.step === 1);
    await page.locator('#harmoniesCardMarket .harmonies-card').first().click();
    await page.locator('#harmoniesCardMarket').getByRole('button', { name: 'Take card', exact: true }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.step === 2);
    await page.locator('#harmoniesMarket .harmonies-group').first().click();
    await page.locator('#harmoniesMarket').getByRole('button', { name: 'Take', exact: true }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.turn.hand.length === 3);
    for (let index = 0; index < 3; index += 1) {
      const step = await page.evaluate(() => lastGameStatePayload.view.step);
      await page.locator('#harmoniesHand button:not(:disabled)').first().click();
      await page.locator('.harmonies-cell.is-target').first().click();
      assert.equal(await page.locator('.harmonies-cell.is-ghost').count(), 1, 'Placement previews the token');
      await page.locator('#harmoniesPlacement').getByRole('button', { name: 'Place token', exact: true }).click();
      await page.waitForFunction(step => lastGameStatePayload.view.step > step, step);
    }
    await page.locator('#harmoniesEndTurnBtn').click();
    await guest.waitForFunction(() => lastGameStatePayload.view.current_turn === playerId);
    const stepBeforeReload = await guest.evaluate(() => lastGameStatePayload.view.step);
    await page.waitForFunction(step => lastGameStatePayload.view.step === step, stepBeforeReload);
    await page.reload({ waitUntil: 'domcontentloaded' });
    try {
      await page.waitForFunction(step => roomSessionReady && isGameAssetsLoaded('harmonies') && lastGameStatePayload?.view.step === step, stepBeforeReload);
    } catch (error) {
      console.error('Reconnect state:', await page.evaluate(() => ({ ready: roomSessionReady, room: currentRoomState, payload: lastGameStatePayload, feedback: document.querySelector('#roomFeedback')?.textContent })));
      throw error;
    }
    assert.equal(await page.locator('#harmoniesConfigBox').isVisible(), false);
    await guest.evaluate(() => {
      const view = lastGameStatePayload.view;
      socket.emit('game:action', { action: { type: 'choose_spirit', card: view.spirit_choices[0], step: view.step } });
    });
    await guest.waitForFunction(() => !lastGameStatePayload.view.spirit_choices.length);
    await guest.evaluate(() => socket.emit('game:action', { action: { type: 'take_tokens', slot: 0, step: lastGameStatePayload.view.step } }));
    await guest.waitForFunction(() => lastGameStatePayload.view.turn.hand.length === 3);
    for (let index = 0; index < 3; index += 1) {
      const previous = await guest.evaluate(() => {
        const view = lastGameStatePayload.view;
        const token = view.turn.hand[0];
        socket.emit('game:action', { action: { type: 'place_token', token, cell: view.token_targets[token][0], step: view.step } });
        return view.step;
      });
      await guest.waitForFunction(step => lastGameStatePayload.view.step > step, previous);
    }
    await guest.locator('#harmoniesEndTurnBtn').click();
    for (const client of [page, guest]) await client.waitForFunction(() => lastGameStatePayload.view.stage === 'round_review');
    await page.locator('#harmoniesReview').getByRole('button', { name: 'Next Round', exact: true }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.review_ready.includes(playerId));
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), 'round_review');
    await guest.locator('#harmoniesReview').getByRole('button', { name: 'Next Round', exact: true }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.round === 2);
    console.log('Socket.IO create/start, base-box config, placement, reconnect and round barrier passed');

    await page.evaluate(() => {
      window.harmoniesCaptured = [];
      socket.emit = (event, payload) => harmoniesCaptured.push({ event, payload });
      setRoomControlsCollapsed(true);
    });
    const render = async (view) => {
      await page.evaluate(({ room, view }) => {
        currentRoomState = { ...currentRoomState, room_id: room, game_type: 'harmonies', status: view.game_over ? 'game_over' : 'in_game' };
        renderHarmoniesGameState({ room_id: room, game_type: 'harmonies', view });
        updateReopenButton();
      }, { room, view });
      await page.mouse.move(1, 1);
      await page.evaluate(() => scrollTo(0, 0));
    };

    if (process.env.HARMONIES_CAPTURE_HELP === '1') {
      fs.mkdirSync('static/assets/harmonies', { recursive: true });
      await page.setViewportSize({ width: 390, height: 920 });
      await page.evaluate(() => obgHelpSetLang('en'));
      await render(fixtures.solo_cycle);
      await page.locator('.harmonies-market-section').screenshot({ path: 'static/assets/harmonies/help-market.png', animations: 'disabled' });
      await render(fixtures.A);
      await page.locator('#harmoniesHabitatDockBtn').click();
      await page.locator('#harmoniesOwned [data-harmonies-explain="card-meerkat"]').screenshot({ path: 'static/assets/harmonies/help-card.png', animations: 'disabled' });
      await page.locator('#harmoniesHabitatDockClose').click();
    }

    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      for (const state of ['A', 'B', 'A_waiting', 'B_review', 'A_final', 'spirit']) {
        await render(fixtures[state]);
        await layout(page, `${state}-${width}`, ['A', 'B', 'A_final', 'spirit'].includes(state));
        await page.locator('#harmoniesHintBtn').click();
        const hintDialog = page.locator('dialog.obg-hint-dialog');
        assert.equal(await hintDialog.isVisible(), true);
        assert.equal(await page.locator('#harmoniesHintBtn').getAttribute('aria-expanded'), 'true');
        const capturedBefore = await page.evaluate(() => harmoniesCaptured.length);
        for (const language of ['en', 'zh']) {
          await hintDialog.locator(`[data-obg-help-lang="${language}"]`).click();
          await hintDialog.locator('.obg-help-body').evaluate(node => { node.scrollTop = 0; });
          await layout(page, `hint-${state}-${language}-${width}`, ['A', 'B', 'A_waiting', 'spirit'].includes(state));
          const content = await hintDialog.locator('.obg-help-body').innerText();
          assert.match(content, language === 'en' ? /Uses only what you have received/ : /只看你已经收到的信息/);
          const items = await hintDialog.locator('[data-harmonies-hint-type]').count();
          assert.equal(items > 0, state !== 'A_waiting');
          if (state === 'A_waiting') assert.match(content, /Bob/);
          if (state === 'spirit') assert.equal(await hintDialog.locator('[data-harmonies-hint-type="choose_spirit"]').count(), 2);
          if (['A', 'B'].includes(state)) {
            const target = hintDialog.locator('[data-harmonies-hint-cell][data-harmonies-hint-target="true"]').first();
            const cell = Number(await target.getAttribute('data-harmonies-hint-cell'));
            assert.ok(Number.isInteger(cell) && cell >= 0 && cell < fixtures[state].coordinates.length);
            assert.equal(await hintDialog.locator('.harmonies-hint-map svg').first().getAttribute('role'), 'img');
            assert.match(content, language === 'en' ? /gold outline/ : /金边/);
            const alternatives = hintDialog.locator('.harmonies-hint-list details');
            if (await alternatives.count()) {
              await alternatives.first().locator('summary').click();
              assert.equal(await alternatives.first().evaluate(node => node.open), true);
              await layout(page, `hint-expanded-${state}-${language}-${width}`, language === 'zh');
              await hintDialog.locator(`[data-obg-help-lang="${language}"]`).click();
              assert.equal(await hintDialog.locator('.harmonies-hint-list details').first().evaluate(node => node.open), true);
              await hintDialog.locator('.harmonies-hint-list details').first().locator('summary').click();
            }
          }
          const canScroll = await hintDialog.locator('.obg-help-body').evaluate(node => node.scrollHeight > node.clientHeight);
          if (canScroll) {
            await hintDialog.locator('.obg-help-body').evaluate(node => { node.scrollTop = 100; });
            assert.ok(await hintDialog.locator('.obg-help-body').evaluate(node => node.scrollTop > 0));
          }
        }
        assert.equal(await page.evaluate(() => harmoniesCaptured.length), capturedBefore, 'Hints never execute moves');
        await page.keyboard.press('Escape');
        assert.equal(await hintDialog.isVisible(), false);
        await page.waitForFunction(() => document.querySelector('#harmoniesHintBtn').getAttribute('aria-expanded') === 'false');
        assert.equal(await page.locator('#harmoniesHintBtn').getAttribute('aria-expanded'), 'false');
      }
      await render(fixtures.A);
      if (width < 651) await page.locator('#harmoniesHabitatDockBtn').click();
      await layout(page, `habitat-dock-${width}`, width < 651);
      const card = page.locator('#harmoniesOwned [data-harmonies-explain="card-meerkat"]');
      assert.equal(await card.isDisabled(), false);
      await card.click();
      await page.locator('.harmonies-cell.is-target').first().click();
      const anchorBeforeRotation = await page.locator('.harmonies-cell.is-chosen').getAttribute('data-harmonies-cell');
      await page.locator('#harmoniesPlacement').getByRole('button', { name: '↻ Rotate', exact: true }).click();
      await layout(page, `placement-${width}`, true);
      for (let turn = 1; turn < 6; turn += 1) await page.locator('#harmoniesPlacement').getByRole('button', { name: '↻ Rotate', exact: true }).click();
      assert.equal(await page.locator('.harmonies-cell.is-chosen').getAttribute('data-harmonies-cell'), anchorBeforeRotation, 'A full rotation preserves the original anchor');
      await page.locator('#harmoniesPlacement').getByRole('button', { name: '↺ Rotate', exact: true }).click();
      await page.locator('#harmoniesPlacement').getByRole('button', { name: '↻ Rotate', exact: true }).click();
      assert.equal(await page.locator('.harmonies-cell.is-chosen').getAttribute('data-harmonies-cell'), anchorBeforeRotation, 'Opposite rotations cancel');
      await page.locator('#harmoniesHintBtn').click();
      await page.keyboard.press('r');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.harmonies-cell.is-chosen').getAttribute('data-harmonies-cell'), anchorBeforeRotation, 'Hint keyboard events preserve the placement preview');
      await page.keyboard.press('r');
      await page.keyboard.press('Shift+r');
      assert.equal(await page.locator('.harmonies-cell.is-chosen').getAttribute('data-harmonies-cell'), anchorBeforeRotation, 'Keyboard rotations use the same geometric center');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#harmoniesPlacement').isVisible(), false);
      await page.locator('#harmoniesHelpBtn').click();
      const help = page.locator('dialog.obg-help-dialog[open]');
      for (const language of ['en', 'zh']) {
        await help.locator(`[data-obg-help-lang="${language}"]`).click();
        assert.equal(await help.locator('[data-obg-help-tab]').count(), 8);
        assert.equal(await help.locator('[data-obg-help-tab="__basic"]').getAttribute('aria-selected'), 'true');
        assert.equal(await help.locator('.obg-help-basic-row').count(), 3);
        for (const tab of await help.locator('[data-obg-help-tab]').all()) {
          await tab.click();
          const section = await tab.getAttribute('data-obg-help-tab');
          assert.equal(await tab.getAttribute('aria-selected'), 'true');
          if (['turn', 'animals'].includes(section)) {
            const image = help.locator('.harmonies-help-figure img');
            await image.evaluate(node => node.decode());
            assert.ok(await image.evaluate(node => node.naturalWidth > 0 && node.naturalHeight > 0));
            assert.ok((await image.getAttribute('alt')).length > 30);
          }
          if (['stack', 'score', 'spirits', 'solo'].includes(section)) {
            assert.ok(await help.locator('table caption').count());
            assert.ok(await help.locator('th[scope="col"]').count() >= 2);
          }
          if (section === 'spirits') assert.equal(await help.locator('tbody tr').count(), 10);
          const scroller = help.locator('.obg-help-body');
          const headTop = await help.locator('.obg-help-head').evaluate(node => node.getBoundingClientRect().top);
          const tabsTop = await help.locator('.obg-help-tabs').evaluate(node => node.getBoundingClientRect().top);
          await scroller.evaluate(node => { node.scrollTop = node.scrollHeight; });
          assert.equal(await help.locator('.obg-help-head').evaluate(node => node.getBoundingClientRect().top), headTop);
          assert.equal(await help.locator('.obg-help-tabs').evaluate(node => node.getBoundingClientRect().top), tabsTop);
          await scroller.evaluate(node => { node.scrollTop = 0; });
          await layout(page, `help-${section}-${language}-${width}`, ['__basic', 'turn', 'stack', 'score', 'animals', 'spirits'].includes(section));
        }
        await help.locator('[data-obg-help-tab="__basic"]').click();
      }
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('dialog[open]').count(), 0);
    }

    await page.setViewportSize({ width: 390, height: 920 });
    await render(fixtures.A);
    await page.locator('#harmoniesHintBtn').click();
    await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="en"]').click();
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /What to do now/);
    await render(fixtures.A_waiting);
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /It is Bob/);
    assert.equal(await page.locator('dialog.obg-hint-dialog [data-harmonies-hint-type]').count(), 0);
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await page.locator('#harmoniesHelpBtn').click();
    const ruleDialog = page.locator('dialog[data-obg-help-game="harmonies"]');
    await ruleDialog.locator('[data-obg-help-lang="zh"]').click();
    await page.keyboard.press('Escape');
    await page.locator('#harmoniesHintBtn').click();
    assert.equal(await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="zh"]').getAttribute('aria-pressed'), 'true');
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await render(fixtures.A);
    if (!(await page.locator('#harmoniesExplainBtn').isVisible())) await page.evaluate(() => setRoomControlsCollapsed(true));
    await page.locator('#harmoniesExplainBtn').click({ force: true });
    await page.locator('#harmoniesHintBtn').click();
    assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), true);
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), false);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { window.harmoniesCaptured = []; });
    await page.locator('#harmoniesExplainBtn').click({ force: true });
    const disabled = await page.locator('#harmoniesEndTurnBtn').boundingBox();
    await page.mouse.click(disabled.x + disabled.width / 2, disabled.y + disabled.height / 2);
    assert.equal(await page.locator('dialog.obg-explain-dialog[open]').count(), 1);
    assert.equal(await page.evaluate(() => harmoniesCaptured.length), 0, 'Explain does not execute disabled controls');
    await page.keyboard.press('Escape');
    await page.locator('#harmoniesExplainBtn').click({ force: true });
    const disabledCard = page.locator('#harmoniesCardMarket .harmonies-card').first();
    await disabledCard.scrollIntoViewIfNeeded();
    const disabledCardBox = await disabledCard.boundingBox();
    await page.mouse.click(disabledCardBox.x + disabledCardBox.width / 2, disabledCardBox.y + disabledCardBox.height / 2);
    const explanation = await page.locator('.obg-explain-text').innerText();
    assert.match(explanation, /累计|Cumulative|得分|scores/);
    await page.keyboard.press('Escape');

    await render(fixtures.solo_cycle);
    await page.locator('#harmoniesCardMarket .harmonies-card').first().click();
    assert.equal(await page.locator('#harmoniesCardMarket').getByRole('button', { name: 'Take card', exact: true }).count(), 1);
    assert.equal(await page.locator('#harmoniesCardMarket').getByRole('button', { name: 'Cycle', exact: true }).count(), 1);
    await page.locator('#harmoniesCardMarket').getByRole('button', { name: 'Cycle', exact: true }).click();
    assert.equal(await page.evaluate(() => harmoniesCaptured.at(-1).payload.action.type), 'cycle_card');

    await render(fixtures.A);
    await page.locator('#harmoniesHand button').first().click();
    const chosenCell = page.locator('.harmonies-cell.is-target').first();
    const box = await chosenCell.boundingBox();
    await page.evaluate(({ column, row }) => {
      const node = document.elementFromPoint(column, row);
      node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 48, isPrimary: true, clientX: column, clientY: row }));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'touch', pointerId: 48, isPrimary: true, clientX: column, clientY: row + 60 }));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 48, isPrimary: true, clientX: column, clientY: row + 60 }));
      node.click();
    }, { column: box.x + box.width / 2, row: box.y + box.height / 2 });
    assert.equal(await page.locator('.harmonies-cell.is-chosen').count(), 0, 'Scrolling cannot select a space');
    await page.keyboard.press('Escape');
    await page.locator('#harmoniesSupply').tap();
    assert.equal(await page.locator('#harmoniesTooltip').isVisible(), true);
    await page.waitForTimeout(3150);
    assert.equal(await page.locator('#harmoniesTooltip').isVisible(), false);

    await render(fixtures.A_final);
    await page.locator('#harmoniesReview').getByRole('button', { name: 'Confirm results', exact: true }).click();
    assert.equal(await page.evaluate(() => harmoniesCaptured.at(-1).payload.action.type), 'confirm_end');
    assert.equal(await page.locator('#reopenBtn').isVisible(), false);
    await page.evaluate(() => showHarmoniesHeaderActions(false));
    assert.equal(await page.locator('#harmoniesConfigBox').isVisible(), false);
    assert.equal(await page.locator('#harmoniesHeaderActions').isVisible(), false);
    const soloContext = await browser.newContext({ viewport: { width: 390, height: 920 } });
    const solo = await soloContext.newPage();
    solo.on('pageerror', error => errors.push(error.message));
    await solo.route('https://fonts.googleapis.com/**', route => route.abort());
    await solo.goto(base, { waitUntil: 'domcontentloaded' });
    await solo.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    await solo.evaluate(() => socket.emit('room:create', { name: 'Solo Explorer', game_type: 'harmonies' }));
    await solo.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('harmonies'));
    await solo.evaluate(() => socket.emit('room:ready', { ready: true }));
    await solo.waitForFunction(() => currentRoomState.players.every(player => player.ready));
    await solo.locator('#startBtn').click();
    await solo.waitForFunction(() => lastGameStatePayload?.view.stage === 'playing');
    const originalSoloRoom = await solo.evaluate(() => roomId);
    let reachedFinal = false;
    for (let count = 0; count < 160; count += 1) {
      const snapshot = await solo.evaluate(() => ({ step: lastGameStatePayload.view.step, stage: lastGameStatePayload.view.stage }));
      if (snapshot.stage === 'final_review') {
        reachedFinal = true;
        break;
      }
      const action = await solo.evaluate(() => {
        const view = lastGameStatePayload.view;
        if (view.stage === 'round_review') return { type: 'next_round', step: view.step };
        if (view.turn.hand.length) {
          const token = view.turn.hand[0];
          const targets = view.token_targets[token];
          const player = view.players.find(player => player.player_id === view.you);
          return { type: 'place_token', token, cell: targets.find(cell => !player.board[cell].stack.length) ?? targets[0], step: view.step };
        }
        if (!view.turn.tokens_taken) return { type: 'take_tokens', slot: view.market.findIndex(group => group.length === 3), step: view.step };
        return { type: 'end_turn', step: view.step };
      });
      await solo.evaluate(action => socket.emit('game:action', { action }), action);
      await solo.waitForFunction(step => lastGameStatePayload.view.step > step, snapshot.step);
    }
    assert.equal(reachedFinal, true, 'A real solo game reaches its final review');
    assert.equal(await solo.evaluate(() => currentRoomState.status), 'in_game');
    assert.equal(await solo.locator('#reopenBtn').isVisible(), false);
    await solo.locator('#harmoniesReview').getByRole('button', { name: 'Confirm results', exact: true }).click();
    await solo.waitForFunction(() => currentRoomState.status === 'game_over' && lastGameStatePayload.view.game_over);
    await solo.evaluate(() => setRoomControlsCollapsed(false));
    assert.equal(await solo.locator('#reopenBtn').isVisible(), true);
    await solo.locator('#reopenBtn').click();
    await solo.waitForFunction(previous => roomId !== previous && currentRoomState.status === 'in_game' && lastGameStatePayload.view.round === 1 && lastGameStatePayload.view.step === 0, originalSoloRoom);
    assert.equal(await solo.evaluate(() => lastGameStatePayload.view.players.every(player => player.board.every(cell => !cell.stack.length))), true);
    await solo.evaluate(() => setRoomControlsCollapsed(false));
    await solo.locator('#leaveBtn').click();
    await solo.locator('#leaveConfirmBtn').click();
    await solo.waitForFunction(() => !currentRoomState);
    await solo.evaluate(() => socket.emit('room:create', { name: 'Solo Explorer', game_type: 'cabo' }));
    await solo.waitForFunction(() => roomSessionReady && currentGameType === 'cabo' && isGameAssetsLoaded('cabo'));
    assert.equal(await solo.locator('#harmoniesPanel').isVisible(), false);
    assert.equal(await solo.locator('#harmoniesConfigBox').isVisible(), false);
    assert.equal(await solo.locator('#harmoniesHeaderActions').isVisible(), false);
    assert.equal(await solo.evaluate(() => document.body.classList.contains('harmonies-turn-attention')), false);
    console.log('Real solo full game, final confirmation, Room Control Play Again and fresh board passed');
    await soloContext.close();
    assert.deepEqual(errors, []);
    console.log('320/390/1024/1440 layouts, maps, previews, card dock, Help/Explain/Escape, touch, solo cycle and final confirmation passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
