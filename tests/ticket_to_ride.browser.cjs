// Run with a local server; PLAYWRIGHT_MODULE may point to an existing installation.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/ticket-to-ride-ui';
fs.mkdirSync(output, { recursive: true });
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json
from game.ticket_to_ride import TicketToRideGame as Game, score_game
from game.ticket_to_ride_data import CARD_COLORS, LOCOMOTIVE

def roster(names):
    return [{'player_id': 'p' + str(i), 'name': n, 'seat': i, 'is_bot': False} for i, n in enumerate(names)]

views = {}
states = {}
def save(key, state, viewer='p0'):
    views[key] = Game.get_public_view(state, viewer)
    states[key] = copy.deepcopy(state)

def finish_setup(state):
    for pid in list(state['seat_order']):
        if not state['players'][pid]['ready']:
            _, error = Game.apply_action(state, pid, {'type': 'keep_tickets',
                'revision': state['revision'],
                'tickets': state['players'][pid]['pending_tickets'][:2]})
            assert error is None, error
    return state

state = Game.init_game({'seed': 'ui'}, roster(['Alex', 'Beatrice', 'Celine', 'Dominic']))
save('setup', state)

waiting = copy.deepcopy(state)
first = waiting['seat_order'][0]
_, error = Game.apply_action(waiting, first, {'type': 'keep_tickets',
    'revision': waiting['revision'], 'tickets': waiting['players'][first]['pending_tickets'][:2]})
assert error is None, error
save('setup_waiting', waiting)

finish_setup(state)
state['current_turn'] = state['seat_order'][0]
save('turn', state)

rich = copy.deepcopy(state)
me = rich['current_turn']
assert me == rich['seat_order'][0], me
hand = dict.fromkeys(list(CARD_COLORS) + [LOCOMOTIVE], 0)
hand.update({'red': 6, 'blue': 5, 'green': 4, 'yellow': 3, 'white': 3, 'black': 2, LOCOMOTIVE: 4})
rich['players'][me]['hand'] = hand
save('claim', rich)

drawing = copy.deepcopy(rich)
drawing['stage'] = 'drawing'
drawing['draws_left'] = 1
save('drawing', drawing)

others = copy.deepcopy(rich)
others['current_turn'] = [p for p in others['seat_order'] if p != me][0]
save('waiting', others)

mid = copy.deepcopy(rich)
mid['stage'] = 'choosing_tickets'
mid['players'][me]['pending_tickets'] = mid['ticket_deck'][:3]
mid['ticket_deck'] = mid['ticket_deck'][3:]
save('tickets', mid)

final = copy.deepcopy(rich)
for index, pid in enumerate(final['seat_order']):
    player = final['players'][pid]
    player['routes'] = ['seattle--portland--0', 'portland--san-francisco--0',
                        'san-francisco--los-angeles--0'][: 1 + index % 3]
    player['route_points'] = 20 + 11 * index
    player['trains'] = 45 - 9 * (index + 1)
    player['tickets'] = ['seattle--los-angeles', 'seattle--new-york'][: 1 + index % 2]
    for route in player['routes']:
        final['claimed'][route] = pid
final['phase'] = 'final_round'
score_game(final)
save('over', final)

names = copy.deepcopy(rich)
names['player_meta']['p0']['name'] = 'AlexandertheGreatWithAnExtremelyLongName'
names['player_meta']['p1']['name'] = '非常非常长的玩家名字用于移动端布局验收'
save('long_names', names)

duo = Game.init_game({'seed': 'duo'}, roster(['Alex', 'Beatrice']))
finish_setup(duo)
duo['current_turn'] = duo['seat_order'][0]
duo['players'][duo['current_turn']]['hand'] = dict(hand)
save('two_players', duo)

five = Game.init_game({'seed': 'five'}, roster(['Alex', 'Beatrice', 'Celine', 'Dominic', 'Evelyn']))
finish_setup(five)
five['current_turn'] = five['seat_order'][0]
five['players'][five['current_turn']]['hand'] = dict(hand)
save('five_players', five)

late = copy.deepcopy(rich)
late['last_round'] = True
late['phase'] = 'final_round'
late['final_turns'] = list(late['seat_order'])
save('final_round', late)
save('spectator', rich, 'spectator')

europe = Game.init_game({'seed': 'europe-ui', 'map': 'europe'},
                       roster(['Alex', 'Beatrice', 'Celine', 'Dominic']))
save('europe_setup', europe)
finish_setup(europe)
europe['current_turn'] = europe['seat_order'][0]
europe['players']['p0']['hand'] = dict(hand)
save('europe_turn', europe)

tunnel = copy.deepcopy(europe)
tunnel['deck'] = ['blue', 'red', 'red']
tunnel['discard'] = []
_, error = Game.apply_action(tunnel, 'p0', {'type': 'claim_route',
    'route': 'paris--zurich--0', 'cards': {'red': 3}})
assert error is None, error
save('europe_tunnel', tunnel)
unaffordable = copy.deepcopy(tunnel)
unaffordable['players']['p0']['hand'] = dict.fromkeys(list(CARD_COLORS) + [LOCOMOTIVE], 0)
unaffordable['players']['p0']['hand']['red'] = 3
save('europe_tunnel_unaffordable', unaffordable)
_, error = Game.apply_action(tunnel, 'p0', {'type': 'resolve_tunnel', 'cards': {'red': 2}})
assert error is None, error
save('europe_tunnel_resolved', tunnel)

station = copy.deepcopy(europe)
_, error = Game.apply_action(station, 'p0', {'type': 'build_station',
    'city': 'Paris', 'cards': {'red': 1}})
assert error is None, error
save('europe_station', station)
score_game(station)
save('europe_over', station)

blocked = copy.deepcopy(europe)
blocked['players']['p0']['tickets'] = ['london--berlin']
blocked['players']['p0']['routes'] = ['amsterdam--london--0', 'frankfurt--essen--0', 'berlin--essen--0']
blocked['claimed'] = {route: 'p0' for route in blocked['players']['p0']['routes']}
blocked['claimed']['amsterdam--frankfurt--0'] = 'p1'
blocked['players']['p1']['routes'] = ['amsterdam--frankfurt--0']
save('europe_station_needed', blocked)
print(json.dumps({'views': views, 'states': states}))
`], { encoding: 'utf8' }));
const views = fixtures.views;
const hintSandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('static/games/ticket_to_ride_hints.js', 'utf8'), hintSandbox);
const recommendations = Object.entries(views).map(([key, view]) => {
  const before = JSON.stringify(view);
  const hints = hintSandbox.window.getTicketToRideHints(view, 'en');
  assert.equal(JSON.stringify(view), before, `Hints preserve the ${key} view`);
  for (const item of hints.items) assert.ok(view.legal_actions.includes(item.action.type), `${key}: legal hint`);
  return { state: fixtures.states[key], player: view.you, actions: hints.items.map(item => item.action) };
});
execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json, sys
from game.ticket_to_ride import TicketToRideGame as Game
for fixture in json.load(sys.stdin):
    for action in fixture['actions']:
        _, error = Game.apply_action(copy.deepcopy(fixture['state']), fixture['player'], action)
        assert error is None, (action, error)
print('All hinted actions pass server validation')
`], { input: JSON.stringify(recommendations), encoding: 'utf8' });

async function render(page, key) {
  await page.evaluate(view => {
    currentGameType = 'ticket_to_ride';
    setGamePanelVisibility('ticket_to_ride');
    renderTicketToRideGameState({ view });
    setRoomControlsCollapsed(true);
  }, views[key]);
}

// The collapsed Room Control docks a translucent bar over the top of the screen
// by design, so anything scrolled to the very top sits under it. Park the target
// clear of that bar and dispatch a real mouse click.
async function clickClear(page, selector) {
  const point = await page.evaluate(sel => {
    const node = document.querySelector(sel);
    node.scrollIntoView({block: 'center'});
    const box = node.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, selector);
  await page.mouse.click(point.x, point.y);
}

async function bounds(page, label) {
  const issues = await page.evaluate(() => {
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page horizontal overflow');
    const roots = '#ticketToRidePanel *, .game-panel > .panel-header, .obg-help-dialog[open], .obg-help-dialog[open] *';
    const frame = document.getElementById('ticketToRideMapFrame');
    if (frame && getComputedStyle(frame).overflow !== 'hidden') issues.push('map frame does not clip');
    for (const node of document.querySelectorAll(roots)) {
      if (!node.checkVisibility()) continue;
      // Map internals are deliberately clipped by the frame, so their geometric
      // rect may sit outside the viewport while nothing is actually visible there.
      if (node.closest('#ticketToRideMap')) continue;
      const box = node.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      if (box.left < -1 || box.right > innerWidth + 1) issues.push(`${node.id || node.className} outside viewport`);
      const style = getComputedStyle(node);
      if (node.scrollWidth > node.clientWidth + 2 && style.overflowX === 'visible') {
        issues.push(`${node.id || node.className} content overflow`);
      }
    }
    const pairs = [
      ['#ticketToRideMapFrame', '.ttr-workstation'],
      ['.ttr-market-section', '.ttr-hand-section'],
      ['.ttr-hand-section', '.ttr-tickets-section'],
      ['#ticketToRideReview', '.ttr-players-section'],
      ['.ttr-players-section', '.ttr-log'],
      ['#ticketToRideStats', '.ttr-board'],
    ];
    for (const [firstSelector, secondSelector] of pairs) {
      const first = document.querySelector(firstSelector);
      const second = document.querySelector(secondSelector);
      if (!first || !second || !first.checkVisibility() || !second.checkVisibility()) continue;
      const a = first.getBoundingClientRect();
      const b = second.getBoundingClientRect();
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlapX > 1 && overlapY > 1) issues.push(`${firstSelector} overlaps ${secondSelector}`);
    }
    // Reconnect, Hint and Help share the panel header: a collapsed Room Control
    // docks the game's Explain button into its own bar by design.
    const header = ['#gameReconnectBtn', '#ticketToRideHintBtn', '#ticketToRideHelpBtn']
      .map(selector => document.querySelector(selector))
      .filter(Boolean)
      .map(node => node.getBoundingClientRect());
    for (let i = 1; i < header.length; i++) {
      if (Math.abs(header[0].top - header[i].top) > 10) issues.push('header buttons wrap');
    }
    if (header.length === 3 && header[1].right > header[2].left) issues.push('Hint is not left of Help');
    return issues;
  });
  assert.deepEqual(issues, [], label);
}

// The shared Hint widget resets aria-expanded and returns focus from the
// dialog's close event, which the browser fires as a queued task after the
// dialog has closed. Arm a listener first, then wait for that event before
// reading the button.
async function armHintClosed(page) {
  await page.evaluate(() => {
    window.obgTestHintClosed = new Promise(resolve => {
      const dialog = document.querySelector('dialog.obg-hint-dialog');
      if (!dialog || !dialog.open) { resolve(false); return; }
      dialog.addEventListener('close', () => resolve(true), { once: true });
    });
  });
}
const hintClosed = page => page.evaluate(() => window.obgTestHintClosed);

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    assert.equal(await page.locator('#ticketToRidePanel').evaluate(node => node.children.length), 0);
    assert.equal(await page.locator('#ticketToRideHeaderActions').evaluate(node => node.children.length), 0);
    assert.equal(await page.locator('script[src*="games/ticket_to_ride.js"]').count(), 0);
    assert.equal(await page.locator('script[src*="games/ticket_to_ride_hints.js"]').count(), 0);
    await page.evaluate(() => ensureGameAssets('ticket_to_ride'));
    await page.waitForFunction(() => isGameAssetsLoaded('ticket_to_ride'));
    assert.equal(await page.locator('script[src*="games/ticket_to_ride.js"]').count(), 1);
    assert.equal(await page.locator('script[src*="games/ticket_to_ride_hints.js"]').count(), 1);
    assert.equal(await page.locator('#ticketToRideHintBtn + #ticketToRideHelpBtn').count(), 1);
    await page.evaluate(() => {
      window.ticketToRideTestActions = [];
      sendAction = action => ticketToRideTestActions.push(action);
    });
    await page.evaluate(() => {
      currentGameType = 'ticket_to_ride';
      setGamePanelVisibility('ticket_to_ride');
      setRoomControlsCollapsed(true);
    });
    await clickClear(page, '#ticketToRideHintBtn');
    assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-body .ttr-hint-item').count(), 0);
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();

    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      await page.evaluate(() => obgHelpSetLang('zh'));
      for (const key of ['setup', 'claim', 'drawing', 'waiting', 'europe_setup', 'europe_turn', 'europe_tunnel',
        'europe_tunnel_unaffordable', 'europe_station_needed', 'final_round', 'over', 'spectator']) {
        await render(page, key);
        const before = await page.evaluate(() => JSON.stringify(currentTicketToRideView));
        const actionCount = await page.evaluate(() => ticketToRideTestActions.length);
        await clickClear(page, '#ticketToRideHintBtn');
        await page.waitForSelector('dialog.obg-hint-dialog[open]');
        assert.equal(await page.locator('#ticketToRideHintBtn').getAttribute('aria-expanded'), 'true');
        await bounds(page, `${width}px ${key} Hint`);
        const items = await page.locator('dialog.obg-hint-dialog .obg-help-body .ttr-hint-item').evaluateAll(nodes => nodes.map(node => ({
          type: node.dataset.hintType,
          priority: node.querySelector('.ttr-hint-priority').textContent,
          reasons: node.querySelectorAll('.ttr-hint-content p').length,
        })));
        for (const [index, item] of items.entries()) {
          assert.ok(views[key].legal_actions.includes(item.type), `${key}: no unavailable hint`);
          assert.equal(item.priority, String(index + 1));
          assert.ok(item.reasons > 0);
        }
        if (['waiting', 'over', 'spectator'].includes(key)) assert.equal(items.length, 0);
        if (key === 'europe_station_needed') assert.ok(items.some(item => item.type === 'build_station'));
        if (key === 'europe_tunnel_unaffordable') assert.deepEqual(items.map(item => item.type), ['abandon_tunnel']);
        if (key === 'claim' || key === 'europe_station_needed') {
          await page.screenshot({ path: `${output}/hint-${key}-${width}.png`, fullPage: true });
        }
        assert.equal(await page.evaluate(() => JSON.stringify(currentTicketToRideView)), before);
        assert.equal(await page.evaluate(() => ticketToRideTestActions.length), actionCount);
        await armHintClosed(page);
        await page.keyboard.press('Escape');
        await page.waitForSelector('dialog.obg-hint-dialog[open]', { state: 'detached' });
        assert.equal(await hintClosed(page), true, 'Escape closes the Hint dialog');
        assert.equal(await page.locator('#ticketToRideHintBtn').getAttribute('aria-expanded'), 'false');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'ticketToRideHintBtn');
      }
    }

    await render(page, 'claim');
    await clickClear(page, '#ticketToRideHintBtn');
    await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="en"]').click();
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /It is your turn/);
    await page.locator('dialog.obg-hint-dialog [data-obg-help-lang="zh"]').click();
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText(), /轮到你/);
    await render(page, 'waiting');
    assert.equal(await page.locator('dialog.obg-hint-dialog').evaluate(dialog => dialog.open), true);
    assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-body .ttr-hint-item').count(), 0);
    await render(page, 'europe_tunnel_unaffordable');
    assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-body .ttr-hint-item').getAttribute('data-hint-type'), 'abandon_tunnel');
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await page.locator('#ticketToRideHintBtn').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('dialog.obg-hint-dialog[open]');
    await page.mouse.click(2, 2);
    assert.equal(await page.locator('dialog.obg-hint-dialog').evaluate(dialog => dialog.open), false);
    await clickClear(page, '#ticketToRideHintBtn');
    await page.evaluate(() => showTicketToRideHeaderActions(false));
    assert.equal(await page.locator('dialog.obg-hint-dialog').evaluate(dialog => dialog.open), false);
    await render(page, 'claim');
    await clickClear(page, '#ticketToRideExplainBtn');
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), true);
    await clickClear(page, '#ticketToRideHintBtn');
    assert.equal(await page.evaluate(() => document.body.classList.contains('obg-explaining')), false);
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await clickClear(page, '#ticketToRideHintBtn');
    await page.evaluate(() => socket.disconnect());
    await page.waitForFunction(() => !socket.connected);
    assert.match(await page.locator('dialog.obg-hint-dialog .obg-help-body .ttr-hint-notice').innerText(), /断开/);
    await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
    await page.evaluate(() => socket.connect());
    await page.waitForFunction(() => socket.connected);
    await render(page, 'europe_tunnel');
    await clickClear(page, '#ticketToRideHintBtn');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#ticketToRideRouteOverlay').isVisible(), true,
      'closing Hint does not dismiss the tunnel payment');
    await page.setViewportSize({ width: 390, height: 420 });
    await render(page, 'europe_station_needed');
    await clickClear(page, '#ticketToRideHintBtn');
    const hintBody = page.locator('dialog.obg-hint-dialog .obg-help-body');
    // The advice is short now, so pad the body to keep checking that long hints scroll inside the dialog.
    await hintBody.evaluate(element => {
      const filler = document.createElement('div');
      filler.style.height = '480px';
      element.appendChild(filler);
    });
    assert.ok(await hintBody.evaluate(element => element.scrollHeight > element.clientHeight), 'long hints scroll internally');
    const headingTop = await page.locator('dialog.obg-hint-dialog .obg-help-head').evaluate(element => element.getBoundingClientRect().top);
    await hintBody.evaluate(element => { element.scrollTop = element.scrollHeight; });
    assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-head').evaluate(element => element.getBoundingClientRect().top), headingTop);
    await page.screenshot({ path: `${output}/hint-short-390.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await render(page, 'claim');

    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      for (const key of Object.keys(views)) {
        await render(page, key);
        await bounds(page, `${width}px ${key}`);
      }
      // Ticket drafting now lives inside the ticket panel, so it is checked there.
      await render(page, 'setup');
      await page.waitForSelector('#ticketToRideTickets .ttr-ticket-choice');
      assert.equal(await page.locator('#ticketToRideTickets .ttr-ticket.is-offer').count(), 3);
      await bounds(page, `${width}px inline ticket draft`);
      await page.screenshot({ path: `${output}/setup-tickets-${width}.png`, fullPage: true });

      await render(page, 'claim');
      await page.screenshot({ path: `${output}/claim-${width}.png`, fullPage: true });
      await render(page, 'over');
      await page.screenshot({ path: `${output}/over-${width}.png`, fullPage: true });
      await render(page, 'turn');
      await page.screenshot({ path: `${output}/turn-${width}.png`, fullPage: true });

      for (const key of ['europe_setup', 'europe_turn', 'europe_tunnel', 'europe_station', 'europe_over']) {
        await render(page, key);
        await bounds(page, `${width}px ${key}`);
        await page.screenshot({ path: `${output}/${key}-${width}.png`, fullPage: true });
      }
    }

    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      await render(page, 'europe_turn');
      await clickClear(page, '#ticketToRideFit');
      await clickClear(page, '#ticketToRideStationMode');
      assert.equal(await page.locator('#ticketToRideStationMode').getAttribute('aria-pressed'), 'true');
      const city = page.locator('#ticketToRideMap [data-city="Paris"]');
      assert.equal(await city.getAttribute('role'), 'button');
      const point = await city.locator('.ttr-city-dot').evaluate(element => {
        const box = element.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      await page.mouse.click(point.x, point.y);
      await page.waitForSelector('#ticketToRideRouteOverlay:not(.hidden)');
      await bounds(page, `${width}px station payment`);
      await page.screenshot({ path: `${output}/europe-station-payment-${width}.png`, fullPage: true });
      await page.locator('#ticketToRideRouteOverlay button', { hasText: /^Build$/ }).click();
      const stationAction = await page.evaluate(() => ticketToRideTestActions.at(-1));
      assert.equal(stationAction.type, 'build_station');
      assert.equal(stationAction.city, 'Paris');
      assert.equal(Object.values(stationAction.cards).reduce((total, count) => total + count, 0), 1);

      await render(page, 'europe_tunnel');
      await bounds(page, `${width}px tunnel surcharge`);
      await page.locator('#ticketToRideRouteOverlay button', { hasText: /^Pay extra$/ }).click();
      const tunnelAction = await page.evaluate(() => ticketToRideTestActions.at(-1));
      assert.equal(tunnelAction.type, 'resolve_tunnel');
      assert.equal(Object.values(tunnelAction.cards).reduce((total, count) => total + count, 0), 2);
      await render(page, 'europe_tunnel_resolved');
      await render(page, 'europe_tunnel');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#ticketToRideRouteOverlay').isVisible(), false);
      await clickClear(page, '#ticketToRideTunnelStatus button');
      await page.waitForSelector('#ticketToRideRouteOverlay:not(.hidden)');
      await page.locator('#ticketToRideRouteOverlay button', { hasText: /^Abandon$/ }).click();
      assert.equal(await page.evaluate(() => ticketToRideTestActions.at(-1).type), 'abandon_tunnel');
      await render(page, 'europe_tunnel_resolved');
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await render(page, 'europe_turn');
    await clickClear(page, '#ticketToRideFit');
    const ferry = await page.locator('#ticketToRideMap [data-route="dieppe--london--0"] .ttr-route-hit')
      .evaluate(element => {
        const matrix = element.getScreenCTM();
        const point = new DOMPoint((Number(element.getAttribute('x1')) + Number(element.getAttribute('x2'))) / 2,
          (Number(element.getAttribute('y1')) + Number(element.getAttribute('y2'))) / 2).matrixTransform(matrix);
        return { x: point.x, y: point.y };
      });
    await page.mouse.click(ferry.x, ferry.y);
    await page.waitForSelector('#ticketToRideRouteOverlay:not(.hidden)');
    const ferryPayments = await page.locator('#ticketToRideRouteOverlay .ttr-payment-chip').allTextContents();
    assert.ok(ferryPayments.length > 0 && ferryPayments.every(text => text.includes('🚂')));
    await page.locator('#ticketToRideRouteOverlay button', { hasText: /^Claim$/ }).click();
    assert.ok(await page.evaluate(() => ticketToRideTestActions.at(-1).cards.locomotive >= 1));
    await render(page, 'europe_station');
    assert.equal(await page.locator('#ticketToRideMap [data-city="Paris"] .ttr-station-marker').count(), 1);
    await render(page, 'europe_over');
    assert.ok((await page.locator('#ticketToRideResults').innerText()).includes('Unused +8'));

    await render(page, 'europe_turn');
    await clickClear(page, '#ticketToRideHelpBtn');
    const europeHelp = page.locator('.obg-help-dialog[open]');
    await europeHelp.locator('[data-obg-help-lang="en"]').click();
    await europeHelp.locator('.obg-help-tab', { hasText: /^Europe$/ }).click();
    assert.match(await europeHelp.innerText(), /Ferries.*Tunnels.*station/s);
    await europeHelp.locator('[data-obg-help-lang="zh"]').click();
    assert.match(await europeHelp.innerText(), /轮渡.*隧道.*车站/s);
    await europeHelp.locator('[data-obg-help-tab="__basic"]').click();
    await page.keyboard.press('Escape');

    // Route selection: click an affordable route and confirm the overlay appears.
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      await render(page, 'claim');
      // Only routes actually inside the visible frame can be clicked; the phone
      // view crops a board that is wider than the screen.
      const route = await page.evaluate(() => {
        const frame = document.getElementById('ticketToRideMapFrame').getBoundingClientRect();
        for (const group of document.querySelectorAll('#ticketToRideMap .ttr-route.is-claimable')) {
          const box = group.getBoundingClientRect();
          const x = box.left + box.width / 2, y = box.top + box.height / 2;
          if (x > frame.left + 6 && x < frame.right - 6 && y > frame.top + 6 && y < frame.bottom - 6) {
            return group.dataset.route;
          }
        }
        return null;
      });
      assert.ok(route, `${width}px shows an affordable route inside the frame`);
      const point = await page.evaluate(id => {
        const group = document.querySelector(`#ticketToRideMap .ttr-route[data-route="${id}"]`);
        const box = group.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }, route);
      await page.mouse.click(point.x, point.y);
      await page.waitForSelector('#ticketToRideRouteOverlay:not(.hidden)');
      await bounds(page, `${width}px route selected`);
      const payment = await page.locator('#ticketToRideRouteOverlay .ttr-payment-chip').count();
      assert.ok(payment > 0, `${width}px offers a payment option`);
      await page.screenshot({ path: `${output}/route-selected-${width}.png`, fullPage: true });
      const before = await page.evaluate(() => ticketToRideTestActions.length);
      await page.locator('#ticketToRideRouteOverlay button', { hasText: 'Claim' }).click();
      await page.waitForFunction(count => ticketToRideTestActions.length > count, before);
      const action = await page.evaluate(() => ticketToRideTestActions.at(-1));
      assert.equal(action.type, 'claim_route');
      assert.equal(action.route, route);
      assert.ok(Object.values(action.cards).reduce((a, b) => a + b, 0) > 0);
      // Clicking empty map space clears the selection without a Clear button.
      await page.locator('#ticketToRideMap').click({ position: { x: 4, y: 4 } });
      await page.waitForFunction(() => document.getElementById('ticketToRideRouteOverlay').classList.contains('hidden'));
      // The stubbed sender never answers, so replay a different snapshot to clear
      // the in-flight guard exactly like a real server update would.
      await render(page, 'waiting');
    }

    // Map viewport controls: Fit frames the board, 1:1 is native size, and the
    // full-screen toggle docks everything except the board away.
    await page.setViewportSize({ width: 390, height: 844 });
    await render(page, 'claim');
    const readBox = () => page.evaluate(() => {
      const vb = document.getElementById('ticketToRideMap').getAttribute('viewBox').split(' ').map(Number);
      return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
    });
    const viewWidth = () => page.evaluate(() =>
      Number(document.getElementById('ticketToRideMap').getAttribute('viewBox').split(' ')[2]));
    // The app reframes on resize; wait for that instead of racing it.
    await page.waitForFunction(() =>
      Number(document.getElementById('ticketToRideMap').getAttribute('viewBox').split(' ')[2]) < 900,
      null, { timeout: 8000 });
    const opened = await readBox();
    assert.ok(opened.w < 900, 'the phone view opens filled rather than letterboxed');
    await clickClear(page, '#ticketToRideFit');
    const fitted = await readBox();
    assert.ok(fitted.w > 900 && fitted.w < 1010, 'Fit frames the real content, not the empty canvas');
    assert.ok(fitted.x > 0 && fitted.x < 20, 'Fit trims the left padding');
    await clickClear(page, '#ticketToRideOrigin');
    await page.waitForFunction(() =>
      Number(document.getElementById('ticketToRideMap').getAttribute('viewBox').split(' ')[2]) < 900);
    const native = await readBox();
    const mapWidth = await page.evaluate(() => document.getElementById('ticketToRideMap').getBoundingClientRect().width);
    assert.ok(Math.abs(native.w - mapWidth) < 2, 'Origin shows one map unit per screen pixel');
    assert.ok(native.w < fitted.w, 'Origin is zoomed in compared with Fit');
    await clickClear(page, '#ticketToRideFit');
    await page.waitForFunction(() =>
      Number(document.getElementById('ticketToRideMap').getAttribute('viewBox').split(' ')[2]) > 900);
    assert.deepEqual(await readBox(), fitted, 'Fit restores the framed board after Origin');
    await clickClear(page, '#ticketToRideFocus');
    await page.waitForFunction(() => document.body.classList.contains('ttr-map-focus'));
    await bounds(page, '390px full-screen map');
    const focusHeight = await page.evaluate(() =>
      document.getElementById('ticketToRideMap').getBoundingClientRect().height);
    assert.ok(focusHeight > 500, 'the full-screen map fills the phone screen');
    await page.screenshot({ path: `${output}/map-focus-390.png`, fullPage: false });
    await clickClear(page, '#ticketToRideFocus');
    await page.waitForFunction(() => !document.body.classList.contains('ttr-map-focus'));

    // Card market: two face-up picks, and a locomotive may not be the second.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await render(page, 'claim');
    let before = await page.evaluate(() => ticketToRideTestActions.length);
    await page.locator('#ticketToRideMarket .ttr-card').first().click();
    await page.waitForFunction(count => ticketToRideTestActions.length > count, before);
    assert.equal((await page.evaluate(() => ticketToRideTestActions.at(-1))).type, 'draw_card');

    await render(page, 'drawing');
    const blocked = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#ticketToRideMarket .ttr-card')];
      const wild = cards.find(card => card.classList.contains('ttr-card--locomotive'));
      return wild ? wild.disabled : null;
    });
    if (blocked !== null) assert.equal(blocked, true, 'a face-up locomotive is blocked as the second card');

    // Help: bilingual toggle, basics block and section tabs (task40 R1/R3/R6).
    await render(page, 'turn');
    await page.locator('#ticketToRideHelpBtn').click();
    await page.waitForSelector('.obg-help-dialog[open]');
    const help = page.locator('.obg-help-dialog[open]');
    assert.ok((await help.innerText()).includes('铁路环游'));
    assert.ok((await help.innerText()).includes('基本规则'));
    assert.ok(await page.locator('.obg-help-dialog[open] .obg-help-tab').count() >= 3, 'help renders section tabs');
    assert.ok(await page.locator('.obg-help-dialog[open] .obg-help-basic-row').count() === 3, 'help renders the three basics');
    await page.locator('.obg-help-dialog[open] [data-obg-help-lang="en"]').click();
    assert.ok((await help.innerText()).includes('How you win'), 'help switches to English');
    await page.locator('.obg-help-dialog[open] [data-obg-help-lang="zh"]').click();
    assert.ok((await help.innerText()).includes('靠什么赢'), 'help switches back to Chinese');
    await bounds(page, 'help dialog open');
    await page.screenshot({ path: `${output}/help-1440.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.obg-help-dialog[open]'));

    // Explain mode comes from the shared widget.
    await page.locator('#ticketToRideExplainBtn').click();
    await page.waitForFunction(() => document.body.classList.contains('obg-explaining'));
    await page.locator('#ticketToRideStats .ttr-stat').first().click();
    await page.waitForSelector('.obg-explain-dialog[open]');
    assert.ok((await page.locator('.obg-explain-dialog[open]').innerText()).length > 10);
    await page.keyboard.press('Escape');

    // Touch drag on the map must not scroll the page or select a route.
    await page.setViewportSize({ width: 390, height: 844 });
    await render(page, 'claim');
    const session = await page.context().newCDPSession(page);
    const hintBeforeTouch = await page.evaluate(() => ({
      revision: currentTicketToRideView.revision,
      actions: ticketToRideTestActions.length,
    }));
    const hintTarget = await page.locator('#ticketToRideHintBtn').boundingBox();
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{
      x: hintTarget.x + hintTarget.width / 2, y: hintTarget.y + hintTarget.height / 2,
    }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForSelector('dialog.obg-hint-dialog[open]');
    const closeTarget = await page.locator('dialog.obg-hint-dialog .obg-help-close').boundingBox();
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{
      x: closeTarget.x + closeTarget.width / 2, y: closeTarget.y + closeTarget.height / 2,
    }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog')?.open);
    assert.deepEqual(await page.evaluate(() => ({
      revision: currentTicketToRideView.revision,
      actions: ticketToRideTestActions.length,
    })), hintBeforeTouch, 'touching Hint and Close never plays an action');
    const mapBox = await page.locator('#ticketToRideMap').boundingBox();
    const startY = mapBox.y + mapBox.height / 2;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: mapBox.x + mapBox.width / 2, y: startY }] });
    for (const distance of [20, 45, 70, 95]) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: mapBox.x + mapBox.width / 2, y: startY - distance }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await page.evaluate(() => scrollY), 0, 'map drag does not scroll the page');
    assert.ok(await page.evaluate(() => document.getElementById('ticketToRideRouteOverlay').classList.contains('hidden')),
      'map drag does not select a route');

    await page.mouse.move(mapBox.x + mapBox.width / 2, startY);
    await page.mouse.down();
    await page.mouse.move(mapBox.x + mapBox.width + 30, startY + 50, { steps: 8 });
    await page.mouse.up();
    const releasedBox = await page.locator('#ticketToRideMap').getAttribute('viewBox');
    await page.mouse.move(mapBox.x + mapBox.width / 3, startY - 30, { steps: 4 });
    assert.equal(await page.locator('#ticketToRideMap').getAttribute('viewBox'), releasedBox,
      'releasing outside the map terminates panning');
    assert.equal(await page.locator('#ticketToRideRouteOverlay').isVisible(), false,
      'releasing a drag outside the map never selects a route');

    await clickClear(page, '#ticketToRideFit');
    await page.evaluate(() => scrollTo(0, 0));
    const fitBox = await page.locator('#ticketToRideMap').getAttribute('viewBox');
    assert.equal(await page.locator('#ticketToRideMap').evaluate(element => element.classList.contains('ttr-fit')), true);
    const fitRect = await page.locator('#ticketToRideMap').boundingBox();
    const fitX = fitRect.x + fitRect.width / 2;
    const fitY = fitRect.y + fitRect.height / 2;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fitX, y: fitY }] });
    for (const distance of [20, 45, 70, 95]) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fitX, y: fitY - distance }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => scrollY > 20);
    assert.equal(await page.locator('#ticketToRideMap').getAttribute('viewBox'), fitBox,
      'Fit view scrolls the page without panning the map');
    assert.equal(await page.locator('#ticketToRideRouteOverlay').isVisible(), false,
      'scrolling across Fit view never selects a route');
    await session.detach();

    assert.deepEqual(errors, [], 'no page errors');
    console.log('ticket_to_ride UI checks passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
