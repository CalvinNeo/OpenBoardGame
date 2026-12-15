const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8806';
const output = 'tmp/entropy-cats-reserve/browser';
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json
from unittest.mock import patch
from game.entropy_cats import BLACK, ORANGE, EntropyCatsGame, STAGE_CLEANUP, _finalize
from tests.test_entropy_cats import fresh, to_action, board

state = to_action(fresh(3, seed=216))
names = ['Alice', 'Bob', 'Charlie']
for index, player_id in enumerate(state['turn_order']):
    state['player_meta'][player_id]['name'] = names[index]
state['players']['p0']['items'] = ['i-galileo_disc-0', 'i-archimedes_crowbar-0', 'i-newton_wand-0']
fixtures = {'action': EntropyCatsGame.get_public_view(state, 'p0')}
assert EntropyCatsGame.apply_action(state, 'p0', {'type': 'play_item', 'turn': 1, 'card': 'i-newton_wand-0'})[1] is None
fixtures['item_done'] = EntropyCatsGame.get_public_view(state, 'p0')

limited = fresh(2, seed=216)
limited['turn'] = 2
limited['players']['p0']['goals'] = limited['players']['p0']['goals'][:2]
limited['players']['p1']['items'] = ['i-faraday_cage-0']
assert EntropyCatsGame.apply_action(limited, 'p1', {
    'type': 'play_item', 'turn': 2, 'card': 'i-faraday_cage-0', 'target_player': 'p0',
})[1] is None
fixtures['limited'] = EntropyCatsGame.get_public_view(limited, 'p0')
with patch('game.entropy_cats._roll_dice', return_value=[BLACK]):
    assert EntropyCatsGame.apply_action(limited, 'p0', {'type': 'roll', 'turn': 2})[1] is None
fixtures['limited_done'] = EntropyCatsGame.get_public_view(limited, 'p0')

deck_out = fresh(2, seed=216)
deck_out['turn'] = 2
deck_out['kitten_piles'][ORANGE] = ['k-orange-24']
with patch('game.entropy_cats._roll_dice', return_value=[ORANGE, BLACK, BLACK]):
    assert EntropyCatsGame.apply_action(deck_out, 'p0', {'type': 'roll', 'turn': 2})[1] is None
fixtures['short_draw'] = EntropyCatsGame.get_public_view(deck_out, 'p0')

hawking = to_action(fresh(2, seed=216))
hawking['players']['p0']['items'] = ['i-hawking_hole-0']
hawking['players']['p0']['reserve'] = [hawking['kitten_piles'][BLACK].pop() for _ in range(2)]
fixtures['hawking'] = EntropyCatsGame.get_public_view(hawking, 'p0')
with patch('game.entropy_cats._roll_dice', return_value=[ORANGE, BLACK]):
    assert EntropyCatsGame.apply_action(hawking, 'p0', {
        'type': 'play_item', 'turn': 1, 'card': 'i-hawking_hole-0', 'target_player': 'p0',
    })[1] is None
fixtures['hawking_done'] = EntropyCatsGame.get_public_view(hawking, 'p0')

goal = to_action(fresh(2, seed=216))
board(goal, [(0, 0, 'k-orange-0', 'kitten'), (1, 0, 'k-black-0', 'kitten'), (2, 0, 'k-orange-1', 'kitten')])
goal['players']['p0']['goals'] = ['g2-KO-3']
goal['players']['p0']['items'] = []
fixtures['goal'] = EntropyCatsGame.get_public_view(goal, 'p0')

rotated = copy.deepcopy(goal)
rotated['direction'] = 0
board(rotated, [(0, 0, 'k-orange-0', 'kitten'), (0, 1, 'k-black-0', 'kitten'), (1, 0, 'k-black-1', 'kitten')])
fixtures['rotated'] = EntropyCatsGame.get_public_view(rotated, 'p0')

mendel = copy.deepcopy(goal)
mendel['players']['p0']['items'] = ['i-mendel_can-0', 'i-tesla_collar-0']
fixtures['mendel'] = EntropyCatsGame.get_public_view(mendel, 'p0')

wide = to_action(fresh(4, seed=216))
board(wide, [(column, 0, 'k-orange-' + str(column), 'kitten') for column in range(20)] + [
    (4, 0, 'g4-KKOO-1', 'cats'), (5, 0, 'g4-KKOO-1', 'paws'), (6, -1, 'i-matthew_nest-0', 'nest'),
])
wide['players']['p0']['reserve'] = ['k-black-0']
wide['players']['p0']['items'] = []
wide['player_meta']['p0']['name'] = 'Alexandria-with-a-very-long-player-name'
fixtures['wide'] = EntropyCatsGame.get_public_view(wide, 'p0')

bonus = fresh(2, seed=216, mode='no_items')
bonus['players']['p0']['reserve'] = ['k-black-0', 'k-black-1', 'k-black-2']
bonus['turn_flags']['rolled'] = True
bonus['turn_flags']['bonus_pending'] = True
fixtures['bonus'] = EntropyCatsGame.get_public_view(bonus, 'p0')

instant = copy.deepcopy(goal)
instant['players']['p1']['goals'] = ['g2-KO-0', 'g2-KO-3']
instant['players']['p1']['items'] = ['i-tesla_collar-0']
fixtures['tesla'] = EntropyCatsGame.get_public_view(instant, 'p1')

cleanup = to_action(fresh(2, seed=216))
board(cleanup, [(0, 0, 'k-orange-0', 'kitten'), (1, 0, 'g2-KO-3', 'paws'),
                (2, 0, 'k-orange-1', 'kitten'), (3, 0, 'g2-KO-1', 'paws'),
                (4, 0, 'k-orange-2', 'kitten'), (5, 0, 'g2-KK-3', 'paws')])
cleanup['stage'] = STAGE_CLEANUP
cleanup['players']['p0']['items'] = []
fixtures['cleanup'] = EntropyCatsGame.get_public_view(cleanup, 'p0')
cleanup['board']['1,0'].append({'card': 'k-orange-24', 'half': 'kitten'})
fixtures['cleanup_done'] = EntropyCatsGame.get_public_view(cleanup, 'p0')
_finalize(cleanup)
fixtures['game_over'] = EntropyCatsGame.get_public_view(cleanup, 'p0')
print(json.dumps(fixtures))
`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function client(browser, width, errors) {
  const heights = { 320: 640, 390: 844, 1024: 768, 1440: 900 };
  const context = await browser.newContext({ viewport: { width, height: heights[width] }, hasTouch: width < 500 });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  return { context, page };
}

async function show(page, name, version = 1) {
  await page.evaluate(({ view, version }) => {
    renderEntropyCatsGameState({ room_id: 'entropy-fixture', game_type: 'entropy_cats', state_version: version, view });
  }, { view: fixtures[name], version });
  await settle(page);
}

async function audit(page, label) {
  await settle(page);
  const result = await page.evaluate(() => {
    const bad = [];
    const panel = document.getElementById('entropyCatsPanel');
    for (const node of panel.querySelectorAll('*')) {
      if (!node.getClientRects().length || node.closest('[hidden], details:not([open])')) continue;
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const scroller = node.closest('.ec-board-scroll');
      if (!scroller && (box.left < -1 || box.right > innerWidth + 1)) bad.push('outside viewport: ' + (node.id || node.className));
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && style.textOverflow !== 'ellipsis' && style.overflowX !== 'auto') {
        bad.push('clipped content: ' + (node.id || node.className));
      }
    }
    const help = document.getElementById('entropyCatsHelpBtn').getBoundingClientRect();
    const reconnect = document.getElementById('gameReconnectBtn').getBoundingClientRect();
    if (Math.abs(help.top + help.height / 2 - reconnect.top - reconnect.height / 2) > 3) bad.push('Help/Reconnect wrapped');
    return { pageOverflow: document.documentElement.scrollWidth > innerWidth, bad: [...new Set(bad)] };
  });
  if (result.pageOverflow || result.bad.length) await page.screenshot({ path: output + '/failed-' + label + '.png', fullPage: true });
  assert.equal(result.pageOverflow, false, label + ' page overflow');
  assert.deepEqual(result.bad, [], label);
}

async function swipeBoard(context, page) {
  const viewport = page.locator('#ecBoardViewport');
  await viewport.scrollIntoViewIfNeeded();
  const box = await viewport.boundingBox();
  const session = await context.newCDPSession(page);
  const x = Math.floor(box.x + box.width * 0.8);
  const y = Math.floor(box.y + box.height / 2);
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 6; step++) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - step * 22, y }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach();
  }
}

async function realGame(browser, errors) {
  const host = await client(browser, 390, errors);
  const guest = await client(browser, 1024, errors);
  try {
    await host.page.evaluate(() => socket.emit('room:create', { name: 'Alice', game_type: 'entropy_cats' }));
    await host.page.waitForFunction(() => roomSessionReady && currentGameType === 'entropy_cats');
    const room = await host.page.evaluate(() => roomId);
    await guest.page.evaluate(room => socket.emit('room:join', { name: 'Bob', room_id: room }), room);
    for (const entry of [host, guest]) {
      await entry.page.waitForFunction(() => currentRoomState?.players.length === 2);
      await entry.page.evaluate(() => socket.emit('room:ready', { ready: true }));
    }
    await host.page.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await host.page.evaluate(() => socket.emit('room:start', { config: { mode: 'no_items', seed: 216 } }));
    await host.page.waitForFunction(() => lastGameStatePayload?.view?.stage === 'prep');
    assert.match(await host.page.locator('#ecReserveNote').innerText(), /空 3 格，补 1 张.*首回合/);
    await host.page.locator('[data-ec-roll]').click();
    await host.page.waitForFunction(() => lastGameStatePayload?.view?.stage === 'action' && !ecPending);
    assert.match(await host.page.locator('#ecReserveNote').innerText(), /本次补牌 1\/1 张.*首回合/);
    await host.page.locator('#ecReserve [data-ec-kitten]').first().click();
    const target = await host.page.evaluate(() => {
      const first = ecView.board[0].cats[0];
      const drawn = ecMe().reserve[0].split('-')[1];
      const matching = ecMe().goals.find(card => {
        const cats = ecView.catalog.goals[card].cats;
        return cats.length === 2 && [...cats].sort().join(',') === [first, drawn].sort().join(',');
      });
      if (!matching) return null;
      const originalAxis = ecView.catalog.goals[matching].dir % 2;
      return { matching, originalAxis, square: originalAxis ? '0,1' : '1,0' };
    });
    assert.ok(target, 'the seeded opening has a matching two-cat goal');
    await host.page.locator('[data-ec-cell="' + target.square + '"]').click();
    await host.page.locator('[data-ec-confirm]').click();
    await host.page.waitForFunction(() => lastGameStatePayload?.view?.board?.length === 2 && !ecPending);
    await host.page.locator('#ecGoals [data-ec-goal="' + target.matching + '"]').click();
    await host.page.locator('[data-ec-cell="0,0"]').click();
    const placed = await choosePlacement(host.page, 1, target.originalAxis ? 'vertical' : 'horizontal', 390);
    await host.page.locator('#ecPlacementPanel [data-ec-confirm]').click();
    await host.page.waitForFunction(() => ecView.placed.length === 1 && !ecPending);
    assert.deepEqual(await host.page.evaluate(() => ecView.placed[0].cells), placed.cells);
    assert.equal(await host.page.evaluate(() => ecView.direction % 2), 1 - target.originalAxis);
    await guest.page.waitForFunction(() => ecView.paw_count === 1);
    await host.page.locator('[data-ec-end]').click();
    await host.page.waitForFunction(() => lastGameStatePayload?.view?.stage === 'result');
    await guest.page.waitForFunction(() => lastGameStatePayload?.view?.stage === 'result');
    await host.page.locator('[data-ec-continue]').click();
    await host.page.waitForFunction(() => !ecPending);
    assert.equal(await host.page.evaluate(() => ecView.stage), 'result');
    await guest.page.locator('[data-ec-continue]').click();
    await guest.page.waitForFunction(() => lastGameStatePayload?.view?.stage === 'prep' && ecView.current_player === ecView.you);
    await guest.page.locator('[data-ec-roll]').click();
    await guest.page.waitForFunction(() => ecView.turn_flags.reserve_draw?.drawn === 3 && !ecPending);
    assert.equal(await guest.page.locator('#ecReserve [data-ec-kitten]').count(), 3);
    assert.match(await guest.page.locator('#ecReserveNote').innerText(), /本次补牌 3\/3 张/);
    await audit(host.page, 'real-turn');
    await host.page.reload();
    await host.page.waitForFunction(() => typeof ecView !== 'undefined' && ecView?.game_id === 'entropy_cats' && roomSessionReady);
    assert.equal(await host.page.evaluate(() => roomId), room);
    assert.equal(await host.page.locator('#ecBoard .ec-cell').count() > 0, true);
    const reconnect = await host.page.evaluate(() => ({ room_id: roomId, ...getRoomAuth(roomId) }));
    await host.page.evaluate(() => socket.emit('room:create', { name: 'Alice', game_type: 'cabo' }));
    await host.page.waitForFunction(() => currentGameType === 'cabo' && roomSessionReady);
    await host.page.evaluate(auth => socket.emit('room:reconnect', auth), reconnect);
    await host.page.waitForFunction(() => currentGameType === 'entropy_cats' && typeof ecView !== 'undefined' && ecView?.board?.length === 2);
    assert.equal(await host.page.locator('#ecBoard').count(), 1);
    assert.equal(await host.page.locator('#ecBoard .ec-cell').count() > 0, true);
    await audit(host.page, 'room-return');
  } finally {
    await host.context.close();
    await guest.context.close();
  }
}

async function choosePlacement(page, index, axis, width) {
  const panel = page.locator('#ecPlacementPanel');
  const options = panel.locator('[data-ec-placement]');
  assert.equal(await options.count(), 2);
  assert.equal(await panel.locator('[data-ec-confirm]').isDisabled(), true);
  assert.equal(await page.locator('#ecBoardMask').isVisible(), false);
  assert.equal(await page.locator('#ecPick').isVisible(), false);
  const diagrams = await options.evaluateAll(elements => elements.map(element => {
    const diagram = element.querySelector('.ec-placement-diagram');
    return {
      axis: diagram.classList.contains('ec-placement-vertical') ? 'vertical' : 'horizontal',
      paw: [...diagram.children].findIndex(tile => tile.classList.contains('ec-preview-paws')),
    };
  }));
  assert.deepEqual(diagrams.map(diagram => diagram.axis), [axis, axis]);
  assert.deepEqual(diagrams.map(diagram => diagram.paw).sort(), [0, 1]);
  assert.doesNotMatch(await panel.innerText(), /-?\d+,-?\d+/);
  if (width < 500) await options.nth(index).tap();
  else await options.nth(index).click();
  assert.equal(await options.nth(index).getAttribute('aria-pressed'), 'true');
  assert.equal(await panel.locator('[data-ec-confirm]').isEnabled(), true);
  const preview = await page.evaluate(() => ({
    entry: structuredClone(ecTarget.entry),
    cats: document.querySelector('#ecBoard .ec-cell-preview.ec-preview-cats')?.title,
    paws: document.querySelector('#ecBoard .ec-cell-preview.ec-preview-paws')?.title,
  }));
  assert.ok(preview.cats?.startsWith(preview.entry.cells[0].join(',') + ' · 预览'));
  assert.ok(preview.paws?.startsWith(preview.entry.cells[1].join(',') + ' · 预览'));
  return preview.entry;
}

async function fixtureGame(browser, width, errors) {
  const { context, page } = await client(browser, width, errors);
  try {
    await page.evaluate(() => socket.emit('room:create', { name: 'Alice', game_type: 'entropy_cats' }));
    await page.waitForFunction(() => currentGameType === 'entropy_cats' && isGameAssetsLoaded('entropy_cats'));
    await page.evaluate(() => {
      window.ecSent = [];
      sendAction = action => window.ecSent.push(action);
      setRoomControlsCollapsed(true);
    });
    await show(page, 'action');
    await audit(page, 'action-' + width);
    const arrows = ['↑', '→', '↓', '←'];
    const hand = fixtures.action.players.find(player => player.is_you);
    assert.deepEqual(await page.locator('#ecGoals .ec-dir').allTextContents(), hand.goals.map(card => arrows[fixtures.action.catalog.goals[card].dir]));
    await page.screenshot({ path: output + '/action-' + width + '.png', fullPage: true });
    assert.equal(await page.locator('#ecPiles').isVisible(), false);
    assert.equal(await page.locator('#ecLog').isVisible(), false);
    await page.locator('[data-ec-extra="ecPiles"]').click();
    assert.equal(await page.locator('#ecPiles .ec-pile').count(), 6);
    const tops = ['4', '3', '2'].map(level => fixtures.action.goal_piles[level].top);
    assert.deepEqual(await page.locator('#ecPiles .ec-dir').allTextContents(), tops.map(card => arrows[fixtures.action.catalog.goals[card].dir]));
    await page.locator('[data-ec-extra="ecLog"]').click();
    await audit(page, 'expanded-' + width);
    await page.locator('[data-ec-extra="ecPiles"]').click();
    await page.locator('[data-ec-extra="ecLog"]').click();

    await page.locator('#ecItems [data-ec-item="i-newton_wand-0"]').click();
    await page.locator('[data-ec-playitem]').click();
    assert.equal(await page.evaluate(() => ecPending), true);
    await show(page, 'action');
    assert.equal(await page.evaluate(() => ecPending), true);
    await show(page, 'item_done', 2);
    assert.equal(await page.evaluate(() => ecPending), false);
    assert.match(await page.locator('#ecBanner').innerText(), /挥动牛顿的逗猫棒/);
    await page.locator('[data-ec-end]').click();
    assert.equal(await page.evaluate(() => ecSent.at(-1).type), 'end_turn');
    await show(page, 'item_done', 3);
    assert.equal(await page.evaluate(() => ecPending), false);

    await show(page, 'action', 3);
    await page.locator('#ecItems [data-ec-item="i-galileo_disc-0"]').click();
    await page.locator('#ecPick [data-ec-tplayer="p1"]').click();
    assert.equal(await page.locator('[data-ec-ttake]').count(), 7);
    assert.match(await page.locator('[data-ec-ttake]').first().innerText(), /Card 1/);
    await page.locator('[data-ec-ttake]').first().click();
    await page.locator('#ecPick [data-ec-tplayer="p2"]').click();
    assert.equal(await page.locator('[data-ec-playitem]').count(), 0);
    await page.locator('[data-ec-ttake]').first().click();
    await page.locator('[data-ec-tmine]').first().click();
    assert.equal(await page.locator('[data-ec-tmine] .ec-dir').count(), hand.goals.length);
    await audit(page, 'blind-pick-' + width);
    await page.locator('[data-ec-playitem]').click();
    assert.equal(await page.evaluate(() => ecSent.at(-1).target_card), 'goals-2-0');

    await show(page, 'goal', 4);
    if (width < 500) await page.locator('#ecGoals [data-ec-goal]').first().tap();
    else await page.locator('#ecGoals [data-ec-goal]').first().click();
    await page.locator('[data-ec-cell="1,0"]').click();
    assert.equal(await page.locator('[data-ec-placement]').count(), 0);
    assert.equal(await page.locator('#ecBoard [data-ec-cell]').count(), 2);
    assert.equal(await page.locator('#ecPick').isVisible(), false);
    await page.locator('[data-ec-cell="2,0"]').click();
    const expected = await choosePlacement(page, 1, 'horizontal', width);
    await audit(page, 'placement-' + width);
    await page.screenshot({ path: output + '/placement-' + width + '.png', fullPage: true });
    await page.locator('[data-ec-confirm]').click();
    assert.deepEqual(await page.evaluate(() => ({ cell: ecSent.at(-1).cell, dir: ecSent.at(-1).dir })), { cell: expected.cells[0], dir: expected.dir });

    await show(page, 'tesla', 5);
    await page.locator('#ecItems [data-ec-item]').click();
    await page.locator('[data-ec-cell="0,0"]').click();
    const instant = await choosePlacement(page, 0, 'horizontal', width);
    await page.locator('[data-ec-confirm]').click();
    assert.deepEqual(await page.evaluate(() => ({ cell: ecSent.at(-1).target_cell, dir: ecSent.at(-1).dir })), { cell: instant.cells[0], dir: instant.dir });

    await show(page, 'cleanup', 6);
    assert.equal(await page.locator('[data-ec-end]').count(), 0);
    await page.locator('[data-ec-cell="1,0"]').click();
    await audit(page, 'cleanup-' + width);
    await page.locator('[data-ec-confirm]').click();
    assert.equal(await page.evaluate(() => ecSent.at(-1).type), 'cover_paw');
    await show(page, 'cleanup_done', 7);
    assert.equal(await page.locator('#ecBoard [data-ec-cell]').count(), 0);
    assert.equal(await page.locator('[data-ec-end]').count(), 1);
    await audit(page, 'cleanup-done-' + width);
    await page.locator('[data-ec-end]').click();
    assert.equal(await page.evaluate(() => ecSent.at(-1).type), 'end_turn');

    await show(page, 'goal', 8);
    await page.locator('#ecGoals [data-ec-goal]').first().click();
    await page.locator('[data-ec-cell="0,0"]').click();
    await page.locator('#ecPlacementPanel [data-ec-cancel]').click();
    assert.equal(await page.locator('#ecPlacementPanel').isVisible(), false);
    assert.equal(await page.locator('#ecPick').isVisible(), true);
    assert.equal(await page.locator('#ecBoard [data-ec-cell]').count(), 3);
    await page.locator('[data-ec-cell="1,0"]').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#ecPlacementPanel').isVisible(), false);
    await page.locator('#entropyCatsHelpBtn').click();
    await page.locator('.obg-help-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.obg-help-dialog[open]').count(), 0);
    await page.locator('#entropyCatsExplainBtn').click();
    const sentCount = await page.evaluate(() => ecSent.length);
    await page.locator('#ecGoals [data-ec-goal]').first().click();
    await page.locator('.obg-explain-dialog[open]').waitFor();
    assert.equal(await page.evaluate(() => ecSent.length), sentCount);
    assert.equal(await page.evaluate(() => ecPicked), null);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { showEntropyCatsHeaderActions(false); showEntropyCatsHeaderActions(true); });
    await show(page, 'goal', 9);
    assert.equal(await page.locator('#ecGoals [data-ec-goal]').count(), 1);
    await show(page, 'game_over', 10);
    await audit(page, 'game-over-' + width);
    await page.screenshot({ path: output + '/game-over-' + width + '.png', fullPage: true });

    await show(page, 'bonus', 11);
    assert.equal(await page.locator('#ecItemsBox').isVisible(), false);
    await page.locator('#entropyCatsHintBtn').click();
    const hint = page.locator('.obg-hint-dialog[data-obg-hint-game="entropy_cats"]');
    await hint.locator('[data-obg-help-lang="zh"]').click();
    assert.match(await hint.locator('.ec-hint-what').first().innerText(), /领取同色三连奖励/);
    await hint.locator('[data-obg-help-lang="en"]').click();
    assert.match(await hint.locator('.ec-hint-what').first().innerText(), /triple bonus/);
    await page.keyboard.press('Escape');
    assert.equal(await hint.isVisible(), false);
    await audit(page, 'bonus-' + width);

    await show(page, 'mendel', 12);
    assert.equal(await page.locator('#ecItems [data-ec-item="i-tesla_collar-0"]').isDisabled(), true);
    await page.locator('#ecItems [data-ec-item="i-mendel_can-0"]').click();
    assert.equal(await page.locator('#ecBoard [data-ec-cell]').count(), 0);
    await page.locator('[data-ec-tcolor="black"]').click();
    assert.equal(await page.locator('[data-ec-cell="1,0"]').count(), 0);
    await page.locator('[data-ec-cell="0,0"]').click();
    assert.match(await page.locator('#ecBoardMask').innerText(), /改为黑猫/);
    await page.locator('[data-ec-confirm]').click();
    assert.equal(await page.evaluate(() => ecSent.at(-1).color), 'black');

    await show(page, 'wide', 13);
    await page.locator('#ecReserve [data-ec-kitten]').click();
    const viewport = page.locator('#ecBoardViewport');
    const zoom = mode => page.locator('[data-ec-zoom="' + mode + '"]');
    const scrolled = () => viewport.evaluate(element => element.scrollLeft);
    const tileWidth = () => viewport.locator('.ec-cell').first().evaluate(element => element.offsetWidth);
    assert.equal(await viewport.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    await audit(page, 'wide-fit-' + width);
    await page.screenshot({ path: output + '/wide-fit-' + width + '.png', fullPage: true });
    if (width < 500) {
      await page.locator('#ecPaws').tap();
      assert.match(await page.locator('#ecTooltip').innerText(), /回合结束上限/);
      await page.locator('#ecDirection').tap();
      assert.match(await page.locator('#ecTooltip').innerText(), /目标牌/);
      if (width === 320) await page.locator('#ecTooltip').waitFor({ state: 'hidden', timeout: 4000 });
    }
    const fitted = await tileWidth();
    await zoom('in').click();
    assert.ok(await tileWidth() > fitted);
    await zoom('out').click();
    assert.equal(await tileWidth(), fitted);
    await zoom('origin').click();
    assert.equal(await viewport.evaluate(element => element.scrollWidth > element.clientWidth), true);
    if (width < 500) {
      await swipeBoard(context, page);
      await page.waitForFunction(() => document.getElementById('ecBoardViewport').scrollLeft > 0);
      assert.equal(await page.locator('#ecBoardMask').isVisible(), false);
      assert.ok(await scrolled() > 0);
    }
    await page.locator('[data-ec-cell="20,0"]').click();
    await audit(page, 'wide-origin-' + width);
    await page.locator('[data-ec-cancel]').first().click();
    await zoom('fit').click();
    assert.equal(await viewport.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true);
    assert.equal(await scrolled(), 0);
    await audit(page, 'wide-refit-' + width);

    await show(page, 'rotated', 14);
    await page.locator('#ecGoals [data-ec-goal="g2-KO-3"]').click();
    assert.equal(await page.locator('[data-ec-cell="1,0"]').count(), 0);
    await page.locator('[data-ec-cell="0,0"]').click();
    const rotated = await choosePlacement(page, 0, 'vertical', width);
    await audit(page, 'rotated-' + width);
    await page.screenshot({ path: output + '/rotated-' + width + '.png', fullPage: true });
    await page.locator('#ecPlacementPanel [data-ec-confirm]').click();
    assert.deepEqual(await page.evaluate(() => ecSent.at(-1)), {
      type: 'place_goal', turn: fixtures.rotated.turn, card: 'g2-KO-3', cell: rotated.cells[0], dir: rotated.dir,
    });

    await show(page, 'limited', 15);
    assert.match(await page.locator('#ecReserveNote').innerText(), /空 3 格，补 1 张.*只剩 2 张目标牌.*法拉第的猫笼/);
    await audit(page, 'limited-' + width);
    await page.screenshot({ path: output + '/limited-' + width + '.png', fullPage: true });
    await show(page, 'limited_done', 16);
    assert.match(await page.locator('#ecReserveNote').innerText(), /本次补牌 1\/1 张.*只剩 2 张目标牌.*法拉第的猫笼/);
    await audit(page, 'limited-done-' + width);
    await page.screenshot({ path: output + '/limited-done-' + width + '.png', fullPage: true });
    await show(page, 'short_draw', 17);
    assert.match(await page.locator('#ecReserveNote').innerText(), /本次补牌 1\/3 张（牌堆已摸空）/);
    await audit(page, 'short-draw-' + width);

    await show(page, 'hawking', 18);
    await page.locator('#ecItems [data-ec-item="i-hawking_hole-0"]').click();
    assert.deepEqual(await page.locator('#ecPick [data-ec-tplayer]').allTextContents(), ['You']);
    await page.locator('#ecPick [data-ec-tplayer="p0"]').click();
    await page.locator('[data-ec-playitem]').click();
    assert.deepEqual(await page.evaluate(() => ecSent.at(-1)), {
      type: 'play_item', turn: 1, card: 'i-hawking_hole-0', target_player: 'p0',
    });
    await show(page, 'hawking_done', 19);
    assert.match(await page.locator('#ecBanner').innerText(), /霍金的老鼠洞.*重抽了 2\/2 张/);
    assert.match(await page.locator('#ecReserveNote').innerText(), /老鼠洞重抽 2\/2 张/);
    await audit(page, 'hawking-' + width);
    await page.screenshot({ path: output + '/hawking-' + width + '.png', fullPage: true });
  } finally {
    await context.close();
  }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    await realGame(browser, errors);
    for (const width of [320, 390, 1024, 1440]) await fixtureGame(browser, width, errors);
    assert.deepEqual(errors, []);
    console.log('Entropy Cats browser regression passed: direction arrows, live rotation and refill, item feedback, draw limits, previews, reconnect, help and board controls; widths 320/390/1024/1440.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
