const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8793';
const output = 'tmp/kingdomino-ui';
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import copy
import json
from game.kingdomino import KingdominoGame as Game, legal_placements

players = [{"player_id": "alice", "name": "Alexandria the Explorer", "seat": 0},
           {"player_id": "bob", "name": "Benedict of the Green Valley", "seat": 1}]
state = Game.init_game({"seed": 3}, players)
result = {"opening": Game.get_public_view(state, "alice")}
def move(kind, **fields):
    actor = Game.active_player(state)
    error = Game.apply_action(state, actor, {"type": kind, "step": state["step"], **fields})[1]
    assert not error, error
def claim():
    move("claim", domino=next(entry["domino"] for entry in state["market"] if entry["owner"] is None))
while state["stage"] == "opening":
    claim()
result["first_place"] = Game.get_public_view(state, "alice")
for label, board in {
    "offset_limit": {f"{column},0": {"terrain": "field", "crowns": 0} for column in range(-4, 1)},
    "edge_match": {"0,0": {"terrain": "castle", "crowns": 0}, "1,0": {"terrain": "field", "crowns": 0},
        "2,0": {"terrain": "field", "crowns": 0}, "3,0": {"terrain": "field", "crowns": 0}}
}.items():
    trial = copy.deepcopy(state)
    trial["players"]["alice"]["board"] = board
    board["0,0"] = {"terrain": "castle", "crowns": 0}
    trial["current"][trial["index"]]["domino"] = 1
    result[label] = Game.get_public_view(trial, "alice")
trial = copy.deepcopy(trial)
trial["current"][trial["index"]]["domino"] = 13
trial["players"]["alice"]["board"]["2,0"] = {"terrain": "water", "crowns": 0}
trial["players"]["alice"]["board"]["3,0"] = {"terrain": "forest", "crowns": 0}
result["second_half_match"] = Game.get_public_view(trial, "alice")
for index in range(4):
    entry = state["current"][state["index"]]
    placements = legal_placements(state["players"][entry["owner"]]["board"], entry["domino"])
    move("place", **placements[0])
    if index == 0:
        result["first_reserve"] = Game.get_public_view(state, "alice")
    claim()
    if index == 0:
        result["waiting_second"] = Game.get_public_view(state, "alice")
    if index == 2:
        result["second_place"] = Game.get_public_view(state, "alice")
result["review"] = Game.get_public_view(state, "alice")
for player in players:
    error = Game.apply_action(state, player["player_id"], {"type": "next_round", "step": state["step"]})[1]
    assert not error, error
result["next_round"] = Game.get_public_view(state, "alice")
discarded = copy.deepcopy(state)
actor = Game.active_player(discarded)
discarded["players"][actor]["board"] = {f"{column},{row}": {"terrain": "field", "crowns": 0}
    for column in range(-2, 3) for row in range(-2, 3)}
discarded["players"][actor]["board"]["0,0"] = {"terrain": "castle", "crowns": 0}
result["no_placement"] = Game.get_public_view(discarded, actor)
error = Game.apply_action(discarded, actor, {"type": "discard", "step": discarded["step"]})[1]
assert not error, error
result["discarded"] = Game.get_public_view(discarded, actor)
for unused in range(1000):
    if state["stage"] == "place" and not state["market"]:
        result["final_round"] = Game.get_public_view(state, "alice")
        result["spectator"] = Game.get_public_view(state, "spectator")
        break
    for player in players:
        action = Game.bot_move(state, player["player_id"])
        if action:
            error = Game.apply_action(state, player["player_id"], action)[1]
            assert not error, error
            break
while state["stage"] != "final_review":
    actor = next(player for player in state["players"] if Game.bot_move(state, player))
    error = Game.apply_action(state, actor, Game.bot_move(state, actor))[1]
    assert not error, error
result["final_review"] = Game.get_public_view(state, "alice")
result["review_spectator"] = Game.get_public_view(state, "spectator")
for player in players:
    error = Game.apply_action(state, player["player_id"], {"type": "confirm_end", "step": state["step"]})[1]
    assert not error, error
result["game_over"] = Game.get_public_view(state, "alice")
for count in (3, 4):
    members = players + [{"player_id": "carol", "name": "Carol 雨林探险家", "seat": 2}]
    if count == 4:
        members.append({"player_id": "daria", "name": "Daria", "seat": 3})
    multiplayer = Game.init_game({"seed": 3}, members)
    while multiplayer["stage"] == "opening":
        actor = Game.active_player(multiplayer)
        action = Game.bot_move(multiplayer, actor)
        error = Game.apply_action(multiplayer, actor, action)[1]
        assert not error, error
    result[f"players_{count}"] = Game.get_public_view(multiplayer, "alice")
print(json.dumps(result))
`], { encoding: 'utf8' }));

async function layout(page, label) {
  const issues = await page.evaluate(() => {
    const bad = [];
    for (const node of document.querySelectorAll('#kingdominoPanel *, dialog[open] *')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('.hidden, dialog:not([open])')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`viewport: ${node.className}`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push(`overflow: ${node.className}`);
    }
    for (const selector of ['.kingdomino-current-order', '.kingdomino-market', '.kingdomino-order-entry', '.kingdomino-round-progress', '.kingdomino-turn-steps', '.kingdomino-controls', '.kingdomino-placement-feedback', '.kingdomino-tabs', '.kingdomino-frame-controls']) {
      for (const container of document.querySelectorAll(selector)) {
        const boxes = [...container.children].map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            if (Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left) > 2
                && Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top) > 2) bad.push(`overlap: ${selector}`);
          }
        }
      }
    }
    const header = ['gameReconnectBtn', 'kingdominoHelpBtn'].map(id => document.getElementById(id).getBoundingClientRect());
    if (Math.abs(header[0].top + header[0].height / 2 - header[1].top - header[1].height / 2) > 3) bad.push('Help/Reconnect wrapping');
    return { scroll: document.documentElement.scrollWidth > innerWidth, bad };
  });
  if (issues.scroll || issues.bad.length) await page.screenshot({ path: `${output}/failure-${label}.png`, fullPage: true });
  assert.deepEqual(issues, { scroll: false, bad: [] }, label);
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await page.evaluate(() => socket.emit('room:create', { name: 'Kingdom reviewer', game_type: 'kingdomino' }));
    await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('kingdomino'));
    const room = await page.evaluate(() => roomId);
    const guestContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const guest = await guestContext.newPage();
    guest.on('pageerror', error => errors.push(error.message));
    await guest.route('https://fonts.googleapis.com/**', route => route.abort());
    await guest.goto(base, { waitUntil: 'domcontentloaded' });
    await guest.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    await guest.evaluate(room => socket.emit('room:join', { room_id: room, name: 'Other kingdom' }), room);
    await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('kingdomino'));
    for (const client of [page, guest]) await client.evaluate(() => socket.emit('room:ready', { ready: true }));
    await page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await page.evaluate(() => socket.emit('room:start', { config: { seed: 3 } }));
    for (const client of [page, guest]) {
      await client.waitForFunction(() => lastGameStatePayload?.game_type === 'kingdomino');
      await client.evaluate(() => setRoomControlsCollapsed(true));
    }
    for (let turn = 0; turn < 12; turn += 1) {
      const view = await page.evaluate(() => lastGameStatePayload.view);
      if (view.stage === 'round_over') break;
      const client = view.active_player === view.you ? page : guest;
      if (view.stage === 'opening' || view.stage === 'claim') {
        await client.locator('[data-kd-claim]:not(:disabled)').first().click();
        await client.locator('[data-sg-commit]').click();
      } else {
        await client.evaluate(() => socket.emit('game:action', { action: { type: 'place', step: lastGameStatePayload.view.step, ...lastGameStatePayload.view.placements[0] } }));
      }
      for (const browserPage of [page, guest]) await browserPage.waitForFunction(step => lastGameStatePayload.view.step > step, view.step);
    }
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), 'round_over');
    for (const client of [page, guest]) {
      assert.match(await client.locator('[data-kd-progress-current]').innerText(), /2\/2 placed · 0 left/);
      assert.match(await client.locator('[data-kd-progress-next]').innerText(), /2\/2 reserved/);
      assert.equal(await client.locator('#kingdominoReview').isVisible(), true, 'Round review opens automatically');
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => roomSessionReady && lastGameStatePayload?.game_type === 'kingdomino' && isGameAssetsLoaded('kingdomino'));
    assert.match(await page.locator('[data-kd-progress-current]').innerText(), /2\/2 placed · 0 left/);
    await page.getByRole('button', { name: 'Next Round', exact: true }).click();
    await page.waitForFunction(() => lastGameStatePayload.view.players.find(player => player.player_id === lastGameStatePayload.view.you).ready);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.stage), 'round_over', 'One acknowledgement cannot advance the round');
    assert.equal(await page.getByRole('button', { name: 'Waiting for table…', exact: true }).isDisabled(), true);
    await page.getByRole('button', { name: 'View board', exact: true }).click();
    await guest.getByRole('button', { name: 'Next Round', exact: true }).click();
    for (const client of [page, guest]) {
      await client.waitForFunction(() => lastGameStatePayload.view.round === 2 && lastGameStatePayload.view.stage === 'place');
      assert.equal(await client.locator('#kingdominoReview').isVisible(), false, 'Review closes when the last player confirms');
    }
    await page.evaluate(() => { setRoomControlsCollapsed(true); window.kdCaptured = []; socket.emit = (event, payload) => kdCaptured.push({ event, payload }); });
    const render = view => page.evaluate(({ room, view }) => renderKingdominoGameState({ room_id: room, game_type: 'kingdomino', view }), { room, view });
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      await page.waitForTimeout(250);
      for (const state of ['opening', 'first_place', 'first_reserve', 'waiting_second', 'second_place', 'review', 'final_review', 'review_spectator', 'game_over', 'next_round', 'discarded', 'final_round', 'spectator', 'players_3', 'players_4']) {
        await render(fixtures[state]);
        await page.evaluate(() => window.scrollTo(0, 0));
        await layout(page, `${state}-${width}`);
        if (['review', 'final_review', 'review_spectator', 'game_over'].includes(state)) {
          assert.equal(await page.locator('#kingdominoReview').isVisible(), true);
          const footer = await page.locator('#kingdominoReviewActions').boundingBox();
          assert.ok(footer.y + footer.height <= (width < 700 ? 844 : 900), 'Confirmation stays visible, independent of result scrolling');
          await page.screenshot({ path: `${output}/${state}-modal-${width}.png`, fullPage: true });
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('#kingdominoReview').isVisible(), false);
          await render(fixtures[state]);
          assert.equal(await page.locator('#kingdominoReview').isVisible(), false, 'A state update does not undo docking');
          await page.locator('[data-kd-review-open]').click();
          assert.equal(await page.locator('#kingdominoReview').isVisible(), true);
          if (state === 'review_spectator') assert.equal(await page.locator('#kingdominoReviewActions button').count(), 0);
          if (state === 'game_over') assert.match(await page.locator('#kingdominoReviewActions').innerText(), /All results confirmed/);
          await page.locator('[data-kd-review-close]').click();
        }
        if (width < 700) {
          const order = await page.evaluate(() => ({
            kingdom: document.querySelector('.kingdomino-kingdom').getBoundingClientRect().top,
            draft: document.querySelector('.kingdomino-draft-section').getBoundingClientRect().top,
          }));
          assert.ok(['claim', 'opening'].includes(fixtures[state].stage) ? order.draft < order.kingdom : order.kingdom < order.draft, 'Mobile prioritizes the current decision');
        }
        const view = fixtures[state];
        assert.equal(await page.locator('[data-kd-current]').count(), view.current.length);
        assert.equal(await page.locator('[data-kd-next]').count(), view.market.length);
        assert.equal(await page.locator('[data-kd-current] button').count(), 0, 'Current dominoes are not next-round draft buttons');
        if (['first_place', 'first_reserve', 'waiting_second', 'second_place'].includes(state)) {
          assert.match(await page.locator('[data-kd-progress-current]').innerText(), /You · this round/);
          assert.match(await page.locator('[data-kd-progress-next]').innerText(), /You · round 2/);
          assert.match(await page.locator('.kingdomino-status').innerText(), /King [12] of 2/);
        }
        if (state === 'waiting_second') {
          assert.match(await page.locator('[data-kd-progress-current]').innerText(), /1\/2 placed · 1 left/);
          assert.match(await page.locator('[data-kd-progress-next]').innerText(), /1\/2 reserved/);
          assert.equal(await page.locator('[data-kd-current="3"]').getAttribute('data-kd-status'), 'Placed');
          assert.equal(await page.locator('[data-kd-current="40"]').getAttribute('data-kd-status'), 'Waiting');
        }
        if (state === 'second_place') {
          assert.match(await page.locator('.kingdomino-status').innerText(), /King 2 of 2/);
          assert.equal(await page.locator('[aria-current="step"]').getAttribute('data-kd-current'), '40');
        }
        if (state === 'review') {
          assert.match(await page.locator('[data-kd-progress-current]').innerText(), /2\/2 placed · 0 left/);
          assert.match(await page.locator('[data-kd-progress-next]').innerText(), /2\/2 reserved/);
          assert.equal(await page.locator('[aria-current="step"]').count(), 0);
        }
        if (state === 'next_round') {
          assert.match(await page.locator('[data-kd-progress-current]').innerText(), /0\/2 placed · 2 left/);
          assert.match(await page.locator('[data-kd-progress-next]').innerText(), /round 3: 0\/2 reserved/);
        }
        if (state === 'discarded') assert.equal(await page.locator('[data-kd-status="Discarded"]').count(), 1);
        if (state === 'discarded') {
          assert.match(await page.locator('.kingdomino-status').innerText(), /Discarded/);
          assert.match(await page.locator('[data-kd-progress-current]').innerText(), /0\/2 placed · 1 discarded · 1 left/);
        }
        if (state === 'final_round') assert.match(await page.locator('.kingdomino-no-draft').innerText(), /no more reservations/);
        if (state === 'spectator') assert.equal(await page.locator('.kingdomino-round-progress').count(), 0);
        if (state.startsWith('players_')) {
          assert.equal(await page.locator('.kingdomino-king-turn').count(), 0);
          assert.match(await page.locator('[data-kd-progress-next]').innerText(), /0\/1 reserved/);
        }
        if (['first_place', 'waiting_second', 'second_place', 'review', 'players_4'].includes(state)) await page.screenshot({ path: `${output}/${state}-${width}.png`, fullPage: true });
      }
      await render(fixtures.first_reserve);
      const available = page.locator('[data-kd-claim]:not(:disabled)').first();
      await available.scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => scrollY);
      await available.click();
      assert.ok(Math.abs(await page.evaluate(() => scrollY) - before) <= 2, 'Reservation selection does not jump the page');
      await layout(page, `reserve-confirm-${width}`);
      await page.screenshot({ path: `${output}/reserve-confirm-${width}.png`, fullPage: true });
      await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const placeButton = page.locator('.kingdomino-controls [data-sg-action]');
    const feedback = page.locator('.kingdomino-placement-feedback');
    const cellAt = (column, row) => page.locator(`[data-kd-cell="${column},${row}"]`);
    await render(fixtures.first_place);
    await cellAt(2, 0).click();
    assert.equal(await placeButton.isEnabled(), true, 'A dot usable only in another orientation auto-selects that orientation');
    assert.match(await feedback.innerText(), /Ready to place/);
    assert.equal(JSON.parse(await placeButton.getAttribute('data-sg-action')).rotation, 2);
    const initial = await placeButton.getAttribute('data-sg-action');
    for (let turn = 0; turn < 4; turn += 1) await page.locator('[data-kd-rotate]').click();
    assert.equal(await placeButton.getAttribute('data-sg-action'), initial, 'Four rotations return to the same cells around the geometric center');
    await page.waitForTimeout(220);
    await cellAt(0, 0).click();
    assert.equal(await placeButton.isDisabled(), true);
    assert.match(await feedback.innerText(), /Occupied/);
    assert.match(await cellAt(0, 0).innerText(), /🏰/, 'An invalid preview must not hide the occupied castle');
    assert.equal(await page.locator('[data-kd-frame-origin]').count(), 1);
    assert.match(await page.locator('.kingdomino-frame-controls').innerText(), /\/25/);
    const originalFrame = await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin');
    const invalidAction = await placeButton.getAttribute('data-sg-action');
    const frameScroll = await page.evaluate(() => scrollY);
    const origins = new Set();
    for (let index = 0; index < 25; index += 1) {
      const origin = await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin');
      origins.add(origin);
      const [column, row] = origin.split(',').map(Number);
      assert.ok(column >= -4 && column <= 0 && row >= -4 && row <= 0, 'Every frame contains the castle and stays on the candidate grid');
      await page.locator('[data-kd-frame="1"]').click();
    }
    assert.equal(origins.size, 25, 'Every possible castle-only frame is selectable, with no duplicates');
    assert.equal(await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin'), originalFrame, 'Frame navigation wraps');
    assert.equal(await placeButton.getAttribute('data-sg-action'), invalidAction, 'Inspecting frames does not move or confirm the domino');
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - frameScroll) <= 2, 'Frame navigation preserves page scroll');
    await page.locator('[data-kd-frame="-1"]').dispatchEvent('pointerdown', { pointerId: 1, clientX: 20, clientY: 20 });
    await page.locator('[data-kd-frame="-1"]').dispatchEvent('pointermove', { pointerId: 1, clientX: 20, clientY: 70 });
    await page.locator('[data-kd-frame="-1"]').dispatchEvent('click');
    assert.equal(await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin'), originalFrame, 'Scrolling on frame controls does not change the frame');
    await page.locator('[data-kd-player="bob"]').click();
    assert.equal(await page.locator('[data-kd-player="bob"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.kingdomino-controls').count(), 0, 'Other kingdoms are read-only');
    assert.equal(await page.locator('[data-kd-frame-origin]').count(), 0, 'Own frame guide does not appear on another kingdom');
    const tabStyles = await page.locator('.kingdomino-tabs').evaluate(node => [...node.children].map(button => getComputedStyle(button).backgroundColor));
    assert.notEqual(tabStyles[0], tabStyles[1], 'Selected and unselected map buttons use different styles');
    await page.locator('[data-kd-player="alice"]').click();
    assert.equal(await page.locator('.kingdomino-cell.is-preview').count(), 2, 'Switching maps preserves the local preview');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.kingdomino-cell.is-preview').count(), 0);
    assert.equal(await page.locator('[data-kd-frame-origin]').count(), 0);
    await render(fixtures.offset_limit);
    await cellAt(1, 0).click();
    assert.match(await feedback.innerText(), /exceeds 5 × 5/);
    assert.equal(await placeButton.isDisabled(), true);
    assert.match(await page.locator('.kingdomino-frame-controls').innerText(), /\/5/);
    for (let index = 0; index < 5; index += 1) {
      const [column, row] = (await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin')).split(',').map(Number);
      assert.equal(column, -4, 'A five-cell-wide kingdom fixes both horizontal boundaries');
      assert.ok(row >= -4 && row <= 0);
      await page.locator('[data-kd-frame="1"]').click();
    }
    await cellAt(-4, -1).click();
    assert.match(await feedback.innerText(), /Ready to place · 5 × 2/);
    assert.equal(await placeButton.isEnabled(), true, 'The castle need not remain centered');
    assert.equal(await page.locator('[data-kd-frame-origin]').count(), 0, 'Valid placement hides the guide and is not constrained by the inspected frame');
    await render(fixtures.edge_match);
    await cellAt(2, 1).click();
    assert.equal(await placeButton.isEnabled(), true, 'A matching terrain without touching the castle is legal');
    await render(fixtures.second_half_match);
    await cellAt(2, 1).click();
    assert.equal(await placeButton.isEnabled(), true, 'Only the second half needs to match; the first need not match its neighbor');
    assert.equal(JSON.parse(await placeButton.getAttribute('data-sg-action')).rotation, 0);
    await cellAt(-1, -2).click();
    assert.equal(await placeButton.isDisabled(), true);
    assert.match(await feedback.innerText(), /No edge match/);
    await page.locator('#kingdominoExplainBtn').click();
    const disabledBounds = await placeButton.boundingBox();
    await page.mouse.click(disabledBounds.x + disabledBounds.width / 2, disabledBounds.y + disabledBounds.height / 2);
    assert.match(await page.locator('dialog[open]').innerText(), /No edge match/, 'Disabled Place explains the exact reason');
    await page.keyboard.press('Escape');
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await render(fixtures.second_place);
      await cellAt(0, -1).click();
      await layout(page, `placement-preview-${width}`);
      await page.screenshot({ path: `${output}/placement-preview-${width}.png`, fullPage: true });
      await cellAt(0, 0).click();
      await layout(page, `placement-invalid-${width}`);
      await page.screenshot({ path: `${output}/placement-invalid-${width}.png`, fullPage: true });
      assert.equal(await page.locator('[data-kd-frame-origin]').count(), 1, 'Invalid placement displays a possible frame');
      const frameBox = await page.locator('[data-kd-frame-origin]').boundingBox();
      const gridBox = await page.locator('.kingdomino-grid').boundingBox();
      assert.ok(Math.abs(frameBox.width - (gridBox.width - 2) * 5 / 9) < 1, 'Frame spans exactly five grid columns');
      assert.ok(Math.abs(frameBox.height - (gridBox.height - 2) * 5 / 9) < 1, 'Frame spans exactly five grid rows');
      const board = fixtures.second_place.players.find(player => player.player_id === 'alice').board;
      const [frameColumn, frameRow] = (await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin')).split(',').map(Number);
      for (const key of Object.keys(board)) {
        const [column, row] = key.split(',').map(Number);
        assert.ok(column >= frameColumn && column <= frameColumn + 4 && row >= frameRow && row <= frameRow + 4, 'Every placed tile fits in the guide');
      }
      await page.locator('[data-kd-frame="1"]').click();
      await page.locator('[data-kd-frame="-1"]').click();
      assert.equal(await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin'), `${frameColumn},${frameRow}`);
      await cellAt(0, -1).click();
      assert.equal(await placeButton.isEnabled(), true, 'The guide never intercepts board taps');
      assert.equal(await page.locator('[data-kd-frame-origin]').count(), 0);
      await render(fixtures.no_placement);
      assert.match(await page.locator('.kingdomino-frame-controls').innerText(), /1\/1 · only option/);
      assert.equal(await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin'), '-2,-2', 'A full 5 × 5 kingdom has a single frame');
      assert.equal(await page.locator('[data-kd-frame]').count(), 0, 'A unique frame needs no navigation buttons');
      await layout(page, `frame-only-option-${width}`);
      await page.screenshot({ path: `${output}/frame-only-option-${width}.png`, fullPage: true });
      await render(fixtures.offset_limit);
      await cellAt(1, 0).click();
      await layout(page, `frame-span-limit-${width}`);
      assert.match(await feedback.innerText(), /exceeds 5 × 5/);
      assert.equal((await page.locator('[data-kd-frame-origin]').getAttribute('data-kd-frame-origin')).split(',')[0], '-4');
      await page.screenshot({ path: `${output}/frame-span-limit-${width}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await render(fixtures.final_review);
    await layout(page, 'final-review-short-screen');
    const footerBefore = await page.locator('#kingdominoReviewActions').boundingBox();
    assert.ok(footerBefore.y >= 0);
    await page.locator('#kingdominoReviewBody').evaluate(node => { node.scrollTop = node.scrollHeight; });
    assert.deepEqual(await page.locator('#kingdominoReviewActions').boundingBox(), footerBefore, 'Long results scroll without moving final confirmation');
    assert.ok(footerBefore.y + footerBefore.height <= 568);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${output}/final-review-320x568.png` });
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await render(fixtures.first_reserve);
    const ticket = page.locator('[data-kd-claim]:not(:disabled)').first();
    await ticket.click();
    assert.match(await page.locator('[data-sg-commit]').innerText(), /Reserve #/);
    await page.locator('[data-sg-cancel]').click();
    assert.equal(await page.locator('[data-sg-confirm]').count(), 0);
    await ticket.click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-sg-confirm]').count(), 0);
    await ticket.dispatchEvent('pointerdown', { pointerId: 1, clientX: 20, clientY: 20 });
    await ticket.dispatchEvent('pointermove', { pointerId: 1, clientX: 20, clientY: 70 });
    await ticket.dispatchEvent('click');
    assert.equal(await page.locator('[data-sg-confirm]').count(), 0);
    await render(fixtures.second_place);
    const placement = fixtures.second_place.placements[0];
    await page.locator(`[data-kd-cell="${placement.x},${placement.y}"]`).click();
    assert.equal(await page.locator('.kingdomino-cell.is-preview').count(), 2);
    await page.getByRole('button', { name: 'Rotate ↻', exact: true }).click();
    await page.waitForTimeout(220);
    assert.equal(await page.locator('.kingdomino-cell.is-preview').count(), 2);
    await page.keyboard.press('Escape');
    await render(fixtures.waiting_second);
    await page.locator('[data-kd-current="40"]').tap();
    assert.match(await page.locator('#kingdominoTooltip').innerText(), /Alexandria the Explorer.*Waiting/);
    await page.waitForTimeout(3100);
    assert.equal(await page.locator('#kingdominoTooltip').isVisible(), false);
    await page.locator('#kingdominoExplainBtn').click();
    await page.locator('[data-kd-progress-current]').click();
    assert.match(await page.locator('dialog[open]').innerText(), /two kings/);
    await page.keyboard.press('Escape');
    await page.locator('#kingdominoHelpBtn').click();
    await page.locator('[data-obg-help-tab="two_kings"]').click();
    await page.locator('[data-obg-help-lang="zh"]').click();
    assert.match(await page.locator('dialog[open]').innerText(), /分两次行动放置/);
    await page.locator('[data-obg-help-lang="en"]').click();
    assert.match(await page.locator('dialog[open]').innerText(), /two separate turns/);
    await page.locator('[data-obg-help-tab="frames"]').click();
    assert.match(await page.locator('dialog[open]').innerText(), /blue dashed outline/);
    await page.locator('[data-obg-help-lang="zh"]').click();
    assert.match(await page.locator('dialog[open]').innerText(), /蓝色虚线/);
    await page.keyboard.press('Escape');
    await render(fixtures.first_place);
    await cellAt(0, 0).click();
    await page.locator('#kingdominoExplainBtn').click();
    await page.locator('[data-kd-frame="1"]').click();
    assert.match(await page.locator('dialog[open]').innerText(), /only a guide, not a locked boundary/);
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => kdCaptured.filter(entry => entry.event === 'game:action')), []);
    assert.deepEqual(errors, []);
    console.log('PASS: real two-player round/reconnect/all-player modal gate, dock/reopen/Escape/final/spectator review, current/next rows, two-king progress, rollover/discard/3–4 players, orientation auto-fit, overlap/span/edge-match feedback, all possible 5 × 5 frames/cycling/unique frame/nonblocking guide, center rotation, selected map styles, local confirmation/touch scrolling/Help/Explain/tooltips, 320/390/1024/1440px');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
