const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8787';
const output = 'tmp/machi_koro/qa';

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const contexts = [];
  async function newPage() {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    return page;
  }
  async function resolveIncome(page) {
    for (let index = 0; index < 15; index += 1) {
      const phase = await page.evaluate(() => lastGameStatePayload.view.phase);
      if (phase !== 'income') return;
      await page.locator('#machiKoroChoiceContent button').first().click();
      await page.waitForTimeout(100);
    }
    throw new Error('Income did not resolve');
  }
  try {
    const page = await newPage();
    assert(await page.evaluate(() => cachedGameList.some(game => game.game_id === 'machi_koro' && game.has_strategic_ai)));
    assert.equal(await page.locator('script[src*="machi_koro.js"]').count(), 0);
    await page.evaluate(() => socket.emit('room:create', { name: 'Mayor One', game_type: 'machi_koro', config: { seed: 17 } }));
    await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('machi_koro'));
    assert.equal(await page.locator('#machiKoroEdition').inputValue(), 'all');
    await page.locator('#roomControlsCollapseBtn').click();
    await page.locator('#machiKoroHintBtn').click();
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /开始游戏|start the game/);
    await page.keyboard.press('Escape');
    await page.locator('#roomControlsToggleBtn').click();
    assert.equal(await page.locator('#roomPanel #machiKoroEdition').count(), 1);
    assert.equal(await page.locator('#machiKoroPanel select').count(), 0);
    await page.locator('#machiKoroMarket').selectOption('all');
    const room = await page.evaluate(() => currentRoomState.room_id);
    const second = await newPage();
    await second.evaluate(roomId => socket.emit('room:join', { name: 'Mayor Two', room_id: roomId }), room);
    await second.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('machi_koro'));
    await second.evaluate(() => socket.emit('room:ready', { ready: true }));
    await page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await page.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => lastGameStatePayload?.game_type === 'machi_koro');
    await page.locator('#machiKoroTable').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#machiKoroConfigBox').isVisible(), false);
    assert.equal(await page.locator('.mk-card').count(), 39);
    assert.equal(await page.locator('.mk-landmark').count(), 6);
    assert.equal(await page.locator('#machiKoroHelpBtn').count(), 1);
    assert.equal(await page.locator('#machiKoroHintBtn').getAttribute('aria-label'), 'Hint');
    assert.match(await page.locator('#machiKoroHintBtn').innerText(), /💡/);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      await page.locator('#machiKoroTable').scrollIntoViewIfNeeded();
      await page.waitForTimeout(60);
      const layout = await page.evaluate(() => {
        const panel = document.getElementById('machiKoroPanel').getBoundingClientRect();
        const controls = [...document.querySelectorAll('#machiKoroPanel button')].filter(button => {
          const bounds = button.getBoundingClientRect();
          return bounds.width && bounds.height && (button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1);
        }).map(button => button.textContent);
        const collisions = [...document.querySelectorAll('.mk-card-footer')].filter(footer => {
          const [left, right] = footer.children;
          return left.getBoundingClientRect().right > right.getBoundingClientRect().left - 2;
        }).map(footer => footer.textContent);
        return { width: innerWidth, scroll: document.documentElement.scrollWidth, left: panel.left, right: panel.right, controls, collisions,
          diceHeight: document.querySelector('.mk-dice-row').getBoundingClientRect().height,
          landmarkHeight: document.getElementById('machiKoroLandmarks').getBoundingClientRect().height,
          filterHeight: document.getElementById('machiKoroFilters').getBoundingClientRect().height,
          cardHeight: document.querySelector('.mk-card').getBoundingClientRect().height };
      });
      assert(layout.scroll <= width + 1, `Page overflow: ${JSON.stringify(layout)}`);
      assert(layout.left >= 0 && layout.right <= width + 1, `Panel overflow at ${width}`);
      assert.deepEqual(layout.controls, [], `Clipped controls at ${width}`);
      assert.deepEqual(layout.collisions, [], `Card labels overlap at ${width}`);
      assert(layout.diceHeight <= 48, `Roll toolbar is too tall at ${width}: ${layout.diceHeight}`);
      assert(await page.locator('#machiKoroDiceRow').isHidden(), 'Roll must not reserve a separate toolbar');
      assert.equal(await page.locator('#machiKoroRollSlot #machiKoroTurnButtons button').count(), 1);
      assert(await page.locator('#machiKoroDice').isHidden(), 'No placeholder die before rolling');
      if (width < 500) {
        assert(layout.landmarkHeight <= 105, `Landmarks are too tall at ${width}: ${layout.landmarkHeight}`);
        assert(layout.cardHeight <= 110, `Market cards are too tall at ${width}: ${layout.cardHeight}`);
        assert(layout.filterHeight <= 34, `Market filters should fit one row at ${width}`);
        console.log(`Compact ${width}px: roll ${layout.diceHeight}px, landmarks ${layout.landmarkHeight}px, card ${layout.cardHeight}px.`);
      }
      await page.screenshot({ path: `${output}/machi-koro-${width}.png`, fullPage: true });
      const beforeHint = await page.evaluate(() => JSON.stringify(lastGameStatePayload));
      await page.locator('#machiKoroHintBtn').click();
      await page.locator('dialog.obg-hint-dialog[open]').waitFor();
      assert.equal(await page.locator('#machiKoroHintBtn').getAttribute('aria-expanded'), 'true');
      assert.equal(await page.locator('[data-mk-hint-action="roll"]').count(), 1);
      await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="en"]').click();
      assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /Roll 1/);
      const hintLayout = await page.evaluate(() => {
        const dialog = document.querySelector('dialog.obg-hint-dialog');
        const bounds = dialog.getBoundingClientRect();
        const hint = document.getElementById('machiKoroHintBtn').getBoundingClientRect();
        const help = document.getElementById('machiKoroHelpBtn').getBoundingClientRect();
        const buttons = [...dialog.querySelectorAll('.obg-help-head button')].map(button => button.getBoundingClientRect());
        return { inside: bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight,
          overflow: dialog.scrollWidth > dialog.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
          headerAligned: hint.right < help.left && Math.abs(hint.top + hint.height / 2 - help.top - help.height / 2) < 1,
          buttonsInside: buttons.every(button => button.left >= bounds.left && button.right <= bounds.right),
          headerRow: buttons.every(button => Math.abs(button.top - buttons[0].top) < 1),
          bounds: bounds.toJSON(), hint: hint.toJSON(), help: help.toJSON(), buttons: buttons.map(button => button.toJSON()) };
      });
      await page.screenshot({ path: `${output}/hint-layout-${width}.png`, fullPage: true });
      assert(hintLayout.inside && !hintLayout.overflow && hintLayout.headerAligned && hintLayout.buttonsInside && hintLayout.headerRow, `Hint layout at ${width}: ${JSON.stringify(hintLayout)}`);
      await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="zh"]').click();
      assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /先掷一骰/);
      await page.screenshot({ path: `${output}/hint-roll-${width}.png`, fullPage: true });
      await page.keyboard.press('Tab');
      assert(await page.evaluate(() => document.querySelector('dialog.obg-hint-dialog').contains(document.activeElement)), 'Focus stays inside Hint');
      await page.keyboard.press('Escape');
      await page.locator('dialog.obg-hint-dialog').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.getElementById('machiKoroHintBtn').getAttribute('aria-expanded') === 'false');
      await page.waitForFunction(() => document.activeElement.id === 'machiKoroHintBtn');
      assert.equal(await page.locator('#machiKoroHintBtn').getAttribute('aria-expanded'), 'false');
      assert.equal(await page.evaluate(() => JSON.stringify(lastGameStatePayload)), beforeHint, 'Hint must never send a game action');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#machiKoroHelpBtn').click();
    await page.locator('.obg-help-dialog[open]').waitFor();
    await page.locator('dialog[data-obg-help-game="machi_koro"] [data-obg-help-lang="en"]').click();
    assert(await page.locator('.obg-help-dialog[open]').innerText().then(text => text.includes('Win by')));
    await page.locator('[data-obg-help-tab="millionaires"]').click();
    assert(await page.locator('.obg-help-dialog[open]').innerText().then(text => text.includes('Renovation Company')));
    await page.locator('dialog[data-obg-help-game="machi_koro"] [data-obg-help-lang="zh"]').click();
    assert(await page.locator('.obg-help-dialog[open]').innerText().then(text => text.includes('装修公司')));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.obg-help-dialog[open]').count(), 0);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      await page.locator('#machiKoroHelpBtn').click();
      const dialog = page.locator('dialog[data-obg-help-game="machi_koro"]');
      for (const language of ['zh', 'en']) {
        await dialog.locator(`[data-obg-help-lang="${language}"]`).click();
        for (const section of ['__basic', 'flow', 'market', 'landmarks', 'harbor', 'millionaires', 'icons']) {
          await dialog.locator(`[data-obg-help-tab="${section}"]`).click();
          const body = dialog.locator('.obg-help-body');
          assert.doesNotMatch(await body.innerText(), /Hint|Explain/, 'Help explains rules rather than other buttons');
          const layout = await dialog.evaluate(element => {
            const bounds = element.getBoundingClientRect();
            const content = element.querySelector('.obg-help-body');
            const buttons = [...element.querySelectorAll('.obg-help-head button')].map(button => button.getBoundingClientRect());
            return { inside: bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight,
              overflow: content.scrollWidth > content.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
              headerRow: buttons.every(button => Math.abs(button.top - buttons[0].top) < 1),
              tableOverflow: [...content.querySelectorAll('table')].some(table => table.scrollWidth > content.clientWidth + 1) };
          });
          assert(layout.inside && !layout.overflow && layout.headerRow && !layout.tableOverflow, `Help ${section}/${language}/${width}: ${JSON.stringify(layout)}`);
          if (section === 'flow') assert.equal(await body.locator('tbody tr').count(), 4);
          if (section === 'flow' || section === 'millionaires') {
            const top = await dialog.locator('.obg-help-tabs').evaluate(element => element.getBoundingClientRect().top);
            await body.evaluate(element => { element.scrollTop = element.scrollHeight; });
            assert.equal(await dialog.locator('.obg-help-tabs').evaluate(element => element.getBoundingClientRect().top), top, 'Help tabs stay above scrolling prose');
            await body.evaluate(element => { element.scrollTop = 0; });
            await page.screenshot({ path: `${output}/help-${section}-${language}-${width}.png`, fullPage: true });
          }
        }
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#machiKoroExplainBtn').click();
    await page.locator('#machiKoroHintBtn').click();
    assert.equal(await page.locator('#machiKoroExplainBtn').getAttribute('aria-pressed'), 'false');
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await page.locator('#machiKoroExplainBtn').click();
    const disabled = page.locator('[data-mk-landmark="airport"]');
    const disabledBounds = await disabled.boundingBox();
    await page.mouse.click(disabledBounds.x + disabledBounds.width / 2, disabledBounds.y + disabledBounds.height / 2);
    await page.locator('.obg-explain-dialog[open]').waitFor();
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.phase), 'roll');
    await page.keyboard.press('Escape');
    await page.locator('#machiKoroTurnButtons button').first().click();
    await page.waitForFunction(() => lastGameStatePayload.view.phase !== 'roll');
    await resolveIncome(page);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.phase), 'build');
    await page.locator('#machiKoroDice').tap();
    await page.locator('#machiKoroTooltip').waitFor({ state: 'visible' });
    await page.waitForTimeout(3100);
    assert(await page.locator('#machiKoroTooltip').isHidden());
    await page.setViewportSize({ width: 320, height: 844 });
    await page.locator('#machiKoroMarketGrid').scrollIntoViewIfNeeded();
    const marketBounds = await page.locator('#machiKoroMarketGrid').boundingBox();
    const session = await page.context().newCDPSession(page);
    const touchX = marketBounds.x + marketBounds.width / 2;
    const touchY = Math.min(780, marketBounds.y + 200);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchX, y: touchY }] });
    for (let step = 1; step <= 6; step += 1) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchX, y: touchY - step * 18 }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.mk-confirm').count(), 0, 'Scrolling must not select a card');
    assert(await page.locator('#machiKoroMarketGrid').evaluate(element => element.scrollTop > 0));
    await page.locator('#machiKoroMarketGrid').evaluate(element => { element.scrollTop = 0; });
    await page.setViewportSize({ width: 390, height: 844 });
    const coins = await page.evaluate(() => lastGameStatePayload.view.players.find(player => player.player_id === playerId).coins);
    await page.locator('[data-mk-card="wheat_field"]').click();
    await page.locator('.mk-confirm').waitFor();
    await page.locator('.mk-confirm button').last().click();
    assert.equal(await page.locator('.mk-confirm').count(), 0);
    await page.locator('[data-mk-card="wheat_field"]').click();
    await page.locator('.mk-confirm .mk-primary').click();
    await page.waitForFunction(() => lastGameStatePayload.view.current_turn !== playerId);
    const ownCards = await page.evaluate(() => lastGameStatePayload.view.players.find(player => player.player_id === playerId));
    assert.equal(ownCards.coins, coins - 1);
    assert.equal(ownCards.cards.filter(card => card.id === 'wheat_field').length, 2);
    await second.waitForFunction(() => lastGameStatePayload?.view.current_turn === playerId);
    await second.locator('#machiKoroTurnButtons button').first().click();
    await second.waitForFunction(() => lastGameStatePayload.view.phase !== 'roll');
    await resolveIncome(second);
    await second.locator('#machiKoroTurnButtons button').filter({ hasText: 'Build nothing' }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.phase === 'round_summary');
    await page.locator('#machiKoroSummary button').click();
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.phase), 'round_summary');
    await second.waitForFunction(() => lastGameStatePayload.view.phase === 'round_summary');
    await second.locator('#machiKoroSummary button').click();
    await page.waitForFunction(() => lastGameStatePayload.view.round_number === 2);
    const beforeReload = await page.evaluate(() => ({ turn: lastGameStatePayload.view.turn_number, dice: lastGameStatePayload.view.dice }));
    await page.reload();
    await page.waitForFunction(() => roomSessionReady && lastGameStatePayload?.game_type === 'machi_koro' && isGameAssetsLoaded('machi_koro'));
    assert.deepEqual(await page.evaluate(() => ({ turn: lastGameStatePayload.view.turn_number, dice: lastGameStatePayload.view.dice })), beforeReload);
    await page.locator('.mk-player').last().click();
    assert(await page.locator('#machiKoroCity').getAttribute('open') !== null);
    const snapshot = await page.evaluate(() => structuredClone(lastGameStatePayload));
    await page.evaluate(payload => {
      const current = payload.view.players.find(player => player.player_id === payload.view.you);
      payload.view.current_turn = payload.view.you;
      payload.view.phase = 'choose';
      payload.view.legal_actions = ['choose'];
      payload.view.pending = { kind: 'business_center', choices: [{ skip: true }, ...current.cards.map(card => ({ give: card.uid, target: payload.view.players[1].player_id, take: payload.view.players[1].cards[0].uid }))] };
      renderMachiKoroGameState(payload);
    }, structuredClone(snapshot));
    assert.equal(await page.locator('#machiKoroChoiceContent select').count(), 3);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      await page.locator('#machiKoroChoice').scrollIntoViewIfNeeded();
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.screenshot({ path: `${output}/trade-${width}.png`, fullPage: true });
    }
    await page.evaluate(payload => renderMachiKoroGameState(payload), snapshot);
    await page.evaluate(payload => {
      payload.view.phase = 'build';
      payload.view.current_turn = payload.view.you;
      payload.view.legal_actions = ['buy', 'build', 'pass'];
      payload.view.players.find(player => player.player_id === payload.view.you).coins = 100;
      renderMachiKoroGameState(payload);
    }, structuredClone(snapshot));
    await page.locator('#machiKoroHintBtn').click();
    assert(await page.locator('[data-mk-hint-action="buy"]').count() > 0);
    await page.locator('dialog.obg-hint-dialog .mk-hint-more > summary').click();
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      assert(await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(element => element.scrollHeight > element.clientHeight && element.scrollWidth <= element.clientWidth + 1));
      await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(element => { element.scrollTop = 150; });
      const scroll = await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(element => element.scrollTop);
      await page.evaluate(payload => {
        payload.view.phase = 'build';
        payload.view.current_turn = payload.view.you;
        payload.view.legal_actions = ['buy', 'build', 'pass'];
        payload.view.players.find(player => player.player_id === payload.view.you).coins = 100;
        renderMachiKoroGameState(payload);
      }, structuredClone(snapshot));
      assert.equal(await page.locator('dialog.obg-hint-dialog .mk-hint-more').getAttribute('open'), '');
      assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(element => element.scrollTop), scroll, 'Hint refresh preserves scroll');
      await page.locator('dialog.obg-hint-dialog .obg-help-body').evaluate(element => { element.scrollTop = 0; });
      await page.screenshot({ path: `${output}/hint-build-${width}.png`, fullPage: true });
    }
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await page.locator('[data-mk-card="wheat_field"]').click();
    await page.locator('#machiKoroHintBtn').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.mk-confirm').count(), 1, 'Closing Hint must not cancel a pending board selection');
    await page.keyboard.press('Escape');
    await page.locator('#machiKoroHintBtn').click();
    await page.evaluate(payload => {
      payload.view.current_turn = payload.view.players.find(player => player.player_id !== payload.view.you).player_id;
      payload.view.legal_actions = [];
      renderMachiKoroGameState(payload);
    }, structuredClone(snapshot));
    assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-body [data-mk-hint-action]').count(), 0, 'New state removes stale advice');
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await page.evaluate(payload => {
      payload.view.phase = 'build';
      payload.view.current_turn = payload.view.you;
      payload.view.legal_actions = ['buy', 'build', 'pass'];
      payload.view.players.find(player => player.player_id === payload.view.you).coins = 100;
      renderMachiKoroGameState(payload);
    }, structuredClone(snapshot));
    await page.locator('#machiKoroMarketGrid').evaluate(element => { element.scrollTop = 450; });
    const later = page.locator('[data-mk-card="vineyard"]');
    await later.scrollIntoViewIfNeeded();
    const marketScroll = await page.locator('#machiKoroMarketGrid').evaluate(element => element.scrollTop);
    await later.click();
    assert.equal(await page.locator('#machiKoroMarketGrid').evaluate(element => element.scrollTop), marketScroll, 'Selection must preserve market scroll');
    await page.keyboard.press('Escape');
    await page.locator('[data-mk-landmark="harbor"]').click();
    assert.equal(await page.locator('.mk-landmark .mk-confirm').count(), 1);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      const confirmation = await page.locator('.mk-landmark .mk-confirm').evaluate(overlay => {
        const bounds = overlay.getBoundingClientRect();
        const buttons = [...overlay.querySelectorAll('button')].map(button => button.getBoundingClientRect());
        return {
          clipped: [...overlay.querySelectorAll('button, strong')].some(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1),
          contained: buttons.every(button => button.left >= bounds.left && button.right <= bounds.right && button.top >= bounds.top && button.bottom <= bounds.bottom),
          overlap: buttons[0].right > buttons[1].left,
          bounds: bounds.toJSON(), buttons: buttons.map(bounds => bounds.toJSON())
        };
      });
      assert(!confirmation.clipped && confirmation.contained && !confirmation.overlap, `Landmark confirmation clipped at ${width}: ${JSON.stringify(confirmation)}`);
    }
    await page.locator('#machiKoroRound').click();
    assert.equal(await page.locator('.mk-confirm').count(), 0, 'Blank space cancels the selection');
    for (const phase of ['roll', 'reroll', 'harbor', 'invest']) {
      const payload = structuredClone(snapshot);
      payload.view.current_turn = payload.view.you;
      payload.view.phase = phase;
      payload.view.legal_actions = { roll: ['roll'], reroll: ['reroll', 'keep'], harbor: ['harbor'], invest: ['invest'] }[phase];
      payload.view.dice = phase === 'roll' ? [] : [5, 6];
      payload.view.total = phase === 'roll' ? null : 11;
      payload.view.players.find(player => player.player_id === payload.view.you).landmarks = ['train_station', 'radio_tower', 'harbor'];
      await page.evaluate(payload => renderMachiKoroGameState(payload), payload);
      for (const width of [320, 390, 1024, 1440]) {
        await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
        const toolbarLocator = page.locator(phase === 'roll' ? '.mk-landmark-caption' : '.mk-dice-row');
        await toolbarLocator.scrollIntoViewIfNeeded();
        const toolbar = await toolbarLocator.evaluate(element => ({
          height: element.getBoundingClientRect().height,
          overflow: element.scrollWidth > element.clientWidth + 1,
          clipped: [...element.querySelectorAll('button')].some(button => button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1)
        }));
        assert(toolbar.height <= 48, `${phase} toolbar too tall at ${width}: ${JSON.stringify(toolbar)}`);
        assert(!toolbar.overflow && !toolbar.clipped, `${phase} toolbar clipped at ${width}`);
        if (phase === 'roll') {
          assert(await page.locator('#machiKoroDiceRow').isHidden());
          assert.equal(await page.locator('#machiKoroRollSlot button').count(), 2);
          const header = await page.locator('.mk-landmark-caption').evaluate(element => {
            const title = element.querySelector('h3').getBoundingClientRect();
            const tools = element.querySelector('.mk-landmark-tools').getBoundingClientRect();
            const goal = element.querySelector('#machiKoroGoal').getBoundingClientRect();
            const roll = element.querySelector('#machiKoroRollSlot').getBoundingClientRect();
            return { titleRight: title.right, toolsLeft: tools.left, goalRight: goal.right, rollLeft: roll.left,
              aligned: Math.abs((title.top + title.height / 2) - (roll.top + roll.height / 2)) < 1 };
          });
          assert(header.titleRight < header.toolsLeft && header.goalRight < header.rollLeft && header.aligned, `Roll buttons must stay right of Landmarks at ${width}: ${JSON.stringify(header)}`);
        } else {
          assert.equal(await page.locator('#machiKoroRollSlot button').count(), 0);
        }
        await page.screenshot({ path: `${output}/${phase}-${width}.png`, fullPage: true });
      }
    }
    await page.evaluate(payload => {
      payload.view.current_turn = payload.view.players.find(player => player.player_id !== payload.view.you).player_id;
      payload.view.phase = 'reroll';
      payload.view.legal_actions = [];
      payload.view.dice = [5, 6];
      payload.view.total = 11;
      renderMachiKoroGameState(payload);
    }, structuredClone(snapshot));
    assert(await page.locator('#machiKoroTurnButtons').isHidden(), 'No disabled action row on another player\'s turn');
    assert(await page.locator('#machiKoroMessage').innerText().then(text => text.startsWith('Waiting for')));
    const crowded = structuredClone(snapshot);
    for (let index = crowded.view.players.length; index < 5; index += 1) {
      crowded.view.players.push({ ...structuredClone(crowded.view.players[0]), player_id: `layout-${index}`, name: `A very long mayor name ${index}`, coins: 123, investment: 123 });
    }
    await page.evaluate(payload => renderMachiKoroGameState(payload), crowded);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Five-city overflow at ${width}`);
    }
    await page.evaluate(payload => renderMachiKoroGameState(payload), snapshot);
    const botPage = await newPage();
    await botPage.evaluate(() => socket.emit('room:create', { name: 'Bot QA', game_type: 'machi_koro', config: { seed: 9 } }));
    await botPage.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('machi_koro'));
    await botPage.evaluate(() => socket.emit('room:add_bot', {}));
    await botPage.waitForFunction(() => currentRoomState.players.length === 2);
    await botPage.evaluate(() => socket.emit('room:ready', { ready: true }));
    await botPage.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await botPage.locator('#startBtn').click();
    await botPage.waitForFunction(() => lastGameStatePayload?.game_type === 'machi_koro');
    assert.equal(await botPage.locator('.mk-card').count(), 10);
    await botPage.locator('#machiKoroTurnButtons button').first().click();
    await botPage.waitForFunction(() => lastGameStatePayload.view.phase !== 'roll');
    await resolveIncome(botPage);
    await botPage.locator('#machiKoroTurnButtons button').filter({ hasText: 'Build nothing' }).click();
    await botPage.waitForFunction(() => lastGameStatePayload.view.phase === 'round_summary', null, { timeout: 15000 });
    await botPage.waitForFunction(() => lastGameStatePayload.view.ready.length === 1);
    await botPage.locator('#machiKoroSummary button').click();
    await botPage.waitForFunction(() => lastGameStatePayload.view.round_number === 2);
    await page.locator('#machiKoroHintBtn').click();
    await page.evaluate(() => showMachiKoroHeaderActions(false));
    assert(await page.locator('dialog.obg-hint-dialog').isHidden(), 'Switching game closes Hint');
    await page.evaluate(payload => { showMachiKoroHeaderActions(true); renderMachiKoroGameState(payload); }, snapshot);
    await page.locator('#machiKoroHintBtn').click();
    await page.mouse.click(1, 1);
    await page.locator('dialog.obg-hint-dialog').waitFor({ state: 'hidden' });
    await page.locator('#machiKoroHintBtn').click();
    await page.evaluate(() => {
      const room = { ...currentRoomState, room_id: 'hint-other-room', status: 'in_game' };
      socket.listeners('room:state').forEach(listener => listener(room));
    });
    assert(await page.locator('dialog.obg-hint-dialog').isHidden(), 'Switching room closes stale Hint');
    assert.deepEqual(errors, []);
    console.log('Machi Koro browser QA passed: 320/390/1024/1440, Hint position/languages/priorities/no actions/focus/Escape/backdrop/live refresh/scroll preservation/game and room switches, compact toolbars, mobile heights, five-city layout, Help/Explain, tooltips, buy/cancel, round pause, reload/reconnect, trade selectors, touch scrolling, bot turns and variable market.');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
