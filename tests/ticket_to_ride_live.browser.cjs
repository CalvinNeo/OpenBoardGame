// Live end-to-end check against a real server: create a room, add bots, and
// play a whole game through the actual UI.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const mapId = process.env.TICKET_TO_RIDE_MAP || 'north_america';
const output = `tmp/ticket-to-ride-live-${mapId}`;
fs.mkdirSync(output, { recursive: true });

// sendAction() is a no-op while a room request is still in flight, so every
// interaction has to wait for the room to go quiet first.
async function waitRoomIdle(page) {
  await page.waitForFunction(() =>
    typeof socket !== 'undefined' && socket.connected && roomSessionReady && !pendingRoomRequest);
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const errors = [];
  const systemErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);

    if (!(await page.locator('#createBtn').isVisible())) {
      await page.locator('#roomControlsToggleBtn').click();
    }
    await page.locator('#createBtn').click();
    if (await page.locator('#playerNameModal').isVisible()) {
      await page.locator('#nameInput').fill('Ticket QA');
      await page.locator('#playerNameForm button[type=submit]').click();
    }
    await page.locator('#gameSearchInput').fill('铁路环游');
    const item = page.locator('#gameList [data-game-id="ticket_to_ride"]');
    await item.waitFor();
    assert.equal(await item.locator('.game-item-ai').textContent(), '🤖', 'catalog marks the strategic bot');
    assert.match(await item.getAttribute('aria-label'), /Strategic AI available/);
    assert.match(await item.innerText(), /1\.82/, 'catalog shows the BGG weight');

    await item.click();
    await page.waitForFunction(() => roomSessionReady && currentGameType === 'ticket_to_ride');
    await page.waitForFunction(() => isGameAssetsLoaded('ticket_to_ride'));

    if (!(await page.locator('#addBotBtn').isVisible())) {
      await page.locator('#roomControlsToggleBtn').click();
    }
    for (const count of [2, 3]) {
      await page.locator('#addBotBtn').click();
      await page.waitForFunction(expected => currentRoomState.players.length === expected, count);
    }
    await page.evaluate(() => {
      window.ttrSystemErrors = [];
      socket.on('system:error', payload => ttrSystemErrors.push(payload));
    });
    assert.equal(await page.locator('#roomPanel #ticketToRideConfigBox').count(), 1);
    assert.equal(await page.locator('#ticketToRidePanel #ticketToRideMapChoice').count(), 0);
    await page.locator('#ticketToRideMapChoice').selectOption(mapId);
    await page.evaluate(() => socket.emit('room:ready', { room_id: roomId, ready: false }));
    await page.waitForFunction(() => currentRoomState.players.some(player => player.player_id === playerId && !player.ready));
    assert.equal(await page.locator('#ticketToRideMapChoice').inputValue(), mapId);
    await page.evaluate(() => socket.emit('room:ready', { room_id: roomId, ready: true }));
    await page.waitForFunction(() => !document.getElementById('startBtn').disabled);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      await page.evaluate(() => setRoomControlsCollapsed(false));
      await page.locator('#ticketToRideConfigBox').scrollIntoViewIfNeeded();
      const issues = await page.locator('#ticketToRideConfigBox').evaluate(element => {
        const issues = [];
        for (const node of [element, ...element.querySelectorAll('*')]) {
          const box = node.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          if (box.left < -1 || box.right > innerWidth + 1) issues.push(`${node.id || node.tagName}: outside viewport`);
          if (node.clientWidth && node.scrollWidth > node.clientWidth + 2) issues.push(`${node.id || node.tagName}: overflow`);
        }
        const label = element.querySelector('label').getBoundingClientRect();
        const select = element.querySelector('select').getBoundingClientRect();
        if (Math.abs(label.top + label.height / 2 - select.top - select.height / 2) > 5) issues.push('Map label wraps');
        if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('Page overflow');
        return issues;
      });
      assert.deepEqual(issues, [], `Map selector at ${width}px`);
      await page.screenshot({ path: `${output}/map-choice-${width}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('#startBtn').click();

    // The draft dialog opens by itself; keep the preselected tickets.
    // The draft is inline in the ticket panel: tick the offered tickets and keep.
    await page.waitForSelector('#ticketToRideTickets .ttr-ticket-choice');
    assert.equal(await page.locator('#ticketToRideTickets .ttr-ticket.is-offer').count(), mapId === 'europe' ? 4 : 3);
    assert.equal(await page.evaluate(() => currentRoomState.game_config.map), mapId);
    assert.equal(await page.locator('#ticketToRideConfigBox').isVisible(), false);
    await page.locator('#ticketToRideHintBtn').click();
    await page.waitForSelector('dialog.obg-hint-dialog[open]');
    assert.equal(await page.locator('dialog.obg-hint-dialog .ttr-hint-item').getAttribute('data-hint-type'), 'keep_tickets');
    const revisionBeforeHint = await page.evaluate(() => currentTicketToRideView.revision);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => currentTicketToRideView.revision), revisionBeforeHint, 'Hint never submits an action');
    await waitRoomIdle(page);
    await page.locator('#ticketToRideTickets .ttr-choice-row button').click();
    // Wait for the server to confirm the draft, otherwise the loop below can act
    // on the pre-submit snapshot.
    await page.waitForFunction(() => {
      const v = window.currentTicketToRideView;
      const me = v && v.players.find(p => p.player_id === v.you);
      return Boolean(me && me.ready);
    });

    let steps = 0;
    let shots = 0;
    let retries = 0;
    while (steps < 400) {
      await page.waitForFunction(() => {
        const v = window.currentTicketToRideView;
        return v && (v.game_over || v.legal_actions.length > 0);
      }, null, { timeout: 30000 });
      const state = await page.evaluate(() => window.currentTicketToRideView);
      assert.equal(state.map_id, mapId);
      assert.equal(state.players.filter(p => p.is_bot).length, 2);
      assert.ok(!('deck' in state), 'the deck order is never sent to the client');
      if (state.game_over) break;
      assert.ok(state.players.every(p => p.player_id === state.you || (p.hand === null && p.tickets === null)),
        'other hands and tickets stay hidden until scoring');
      // The snapshot can go stale between the wait and the read while the other
      // seats are still drafting, so simply re-check on the next pass.
      if (!state.legal_actions.length) { retries += 1; if (retries > 15) throw new Error('stalled waiting for a turn'); continue; }

      if (shots < 2 && steps > 6) {
        await page.screenshot({ path: `${output}/live-${shots}.png`, fullPage: true });
        shots += 1;
      }

      await waitRoomIdle(page);
      const legal = state.legal_actions;
      if (legal.includes('keep_tickets')) {
        await page.waitForSelector('#ticketToRideTickets .ttr-choice-row button');
        await page.locator('#ticketToRideTickets .ttr-choice-row button').click();
      } else if (state.stage === 'tunnel') {
        const label = legal.includes('resolve_tunnel') ? 'Pay extra' : 'Abandon';
        await page.locator('#ticketToRideRouteOverlay button', { hasText: label }).click();
      } else if (legal.includes('build_station') && steps > 4 && state.players.find(player => player.player_id === state.you).stations_left === 3) {
        await page.locator('#ticketToRideFit').click();
        await page.locator('#ticketToRideStationMode').click();
        const city = await page.locator('#ticketToRideMap .ttr-city.is-station-choice').first().getAttribute('data-city');
        const point = await page.locator(`#ticketToRideMap [data-city="${city}"] .ttr-city-dot`).evaluate(element => {
          const box = element.getBoundingClientRect();
          return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        });
        await page.mouse.click(point.x, point.y);
        await page.locator('#ticketToRideRouteOverlay button', { hasText: /^Build$/ }).click();
      } else if (legal.includes('claim_route') && await page.evaluate(() =>
        Boolean(document.querySelector('#ticketToRideMap .ttr-route.is-claimable')))) {
        const route = await page.evaluate(() =>
          document.querySelector('#ticketToRideMap .ttr-route.is-claimable').dataset.route);
        // Centre the route first: the collapsed Room Control docks a bar over the
        // top of the screen, so anything parked at the top is not clickable.
        const point = await page.evaluate(id => {
          const group = document.querySelector(`#ticketToRideMap .ttr-route[data-route="${id}"]`);
          group.scrollIntoView({block: 'center', inline: 'center'});
          const line = group.querySelector('.ttr-route-hit');
          const matrix = line.getScreenCTM();
          for (const fraction of [0.5, 0.25, 0.75, 0.125, 0.875]) {
            const candidate = new DOMPoint(
              line.x1.baseVal.value + (line.x2.baseVal.value - line.x1.baseVal.value) * fraction,
              line.y1.baseVal.value + (line.y2.baseVal.value - line.y1.baseVal.value) * fraction,
            ).matrixTransform(matrix);
            const target = document.elementFromPoint(candidate.x, candidate.y);
            if (candidate.y > 40 && candidate.y < innerHeight - 20
                && target?.closest('[data-route]')?.dataset.route === id) {
              return { x: candidate.x, y: candidate.y };
            }
          }
          return null;
        }, route);
        assert.ok(point, 'the route has an exposed hit target clear of crossing routes and room chrome');
        await page.mouse.click(point.x, point.y);
        // A fresh snapshot can land between the read and the click and take the
        // turn away, so treat a missing panel as "retry on the next pass".
        const panel = await page.waitForSelector('#ticketToRideRouteOverlay:not(.hidden)', { timeout: 6000 })
          .catch(() => null);
        if (!panel) { retries += 1; if (retries > 15) throw new Error('stalled opening the claim panel'); continue; }
        await page.locator('#ticketToRideRouteOverlay button', { hasText: 'Claim' }).click();
      } else if (legal.includes('draw_card')) {
        await page.locator('#ticketToRideMarket .ttr-card--deck').click();
      } else if (legal.includes('draw_tickets')) {
        await page.locator('#ticketToRideTicketAction').click();
      } else if (legal.includes('pass')) {
        await page.evaluate(() => sendAction({ type: 'pass', revision: currentTicketToRideView.revision }));
      } else {
        throw new Error('unhandled legal actions: ' + JSON.stringify(legal));
      }
      const before = JSON.stringify(state);
      try {
        await page.waitForFunction(previous => JSON.stringify(window.currentTicketToRideView) !== previous,
          before, { timeout: 15000 });
      } catch (error) {
        // The snapshot went stale before the click landed; re-read and retry.
        retries += 1;
        if (retries > 15) throw new Error('stalled waiting for the state to change');
        continue;
      }
      steps += 1;
      retries = 0;
      if (steps % 10 === 0) console.log('  ...' + steps + ' turns played');
    }

    const final = await page.evaluate(() => window.currentTicketToRideView);
    assert.ok(final.game_over, 'the game reaches a scored finish');
    assert.ok(final.winner_ids.length > 0);
    assert.ok(final.final_results.every(r => typeof r.total === 'number'));
    await page.screenshot({ path: `${output}/live-final.png`, fullPage: true });
    assert.deepEqual(await page.evaluate(() => ttrSystemErrors), [], 'no server-side rejections');
    assert.deepEqual(errors, [], 'no page errors');
    await page.reload();
    await page.waitForFunction(() => window.currentTicketToRideView?.game_over && roomSessionReady);
    assert.equal(await page.evaluate(() => currentTicketToRideView.map_id), mapId);
    assert.equal(await page.locator('#ticketToRideConfigBox').isVisible(), false);
    await page.locator('#ticketToRideHintBtn').click();
    await page.waitForSelector('dialog.obg-hint-dialog[open]');
    assert.equal(await page.locator('dialog.obg-hint-dialog .ttr-hint-item').count(), 0);
    await page.keyboard.press('Escape');
    console.log(`ticket_to_ride ${mapId} live game finished in ${steps} human turns`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
