// ROOM_TEST_URL, PLAYWRIGHT_MODULE and PYTHON can point to local installations.
// Screenshots are written to tmp/mythical_dice/ui (an ignored directory).
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8135';
const output = 'tmp/mythical_dice/ui';
fs.mkdirSync(output, {recursive: true});

const FIXTURE = [
  "import json",
  "from game import mythical_dice as md",
  "from game.mythical_dice import MythicalDiceGame as G, legal_die_ids",
  "from tests.test_mythical_dice import make_state, action",
  "YOU = 'p0'",
  "def apply(state, pid, move):",
  "    _, error = G.apply_action(state, pid, move)",
  "    assert error is None, error",
  "def bot_step(state):",
  "    legal = [p for p in state['turn_order'] if G.get_legal_actions(state, p)]",
  "    pid = next((p for p in legal if p != YOU), legal[0])",
  "    move = dict(G.bot_move(state, pid))",
  "    move.pop('delay_ms', None)",
  "    apply(state, pid, move)",
  "def roll(state, pid, prefer=None):",
  "    ids = legal_die_ids(state, pid)",
  "    hand = state['players'][pid]['hand']",
  "    chosen = next((d['id'] for d in hand if d['id'] in ids and prefer and d['kind'] == prefer), ids[0])",
  "    apply(state, pid, action(state, 'roll', die_id=chosen))",
  "def until(state, predicate, limit=6000):",
  "    steps = 0",
  "    while not predicate(state):",
  "        steps += 1",
  "        assert steps < limit, 'fixture did not reach the target phase'",
  "        bot_step(state)",
  "s = make_state(4, 'standard', 'ui-fixture-seed')",
  "s['player_meta']['p0']['name'] = 'You'",
  "s['player_meta']['p1']['name'] = 'VeryLongUnbrokenGamerNameToCheckEveryContainer'",
  "s['player_meta']['p2']['name'] = '名字很长的玩家验证手机布局不会重叠'",
  "s['player_meta']['p3']['name'] = 'Mia'",
  "for pid in ('p1', 'p2', 'p3'):",
  "    s['player_meta'][pid]['is_bot'] = True",
  "until(s, lambda st: st['round_number'] == 5 and st['phase'] == 'bidding')",
  "s['round_start'] = 'p2'",
  "apply(s, 'p1', action(s, 'bid', bid=2))",
  "apply(s, 'p2', action(s, 'bid', bid=1))",
  "views = {'bidding': G.get_public_view(s, YOU)}",
  "apply(s, 'p3', action(s, 'bid', bid=0))",
  "apply(s, YOU, action(s, 'bid', bid=2))",
  "assert s['phase'] == 'playing' and s['trick_order'] == ['p2', 'p3', 'p0', 'p1'], s['trick_order']",
  "my_kinds = {d['kind'] for d in s['players'][YOU]['hand']}",
  "shared = next((d['kind'] for d in s['players']['p2']['hand']",
  "               if d['kind'] in my_kinds and d['kind'] not in md.SPECIAL_KINDS), None)",
  "roll(s, 'p2', shared)",
  "roll(s, 'p3')",
  "assert s['current_turn'] == YOU",
  "views['playing'] = G.get_public_view(s, YOU)",
  "roll(s, YOU)",
  "roll(s, 'p1')",
  "assert s['phase'] == 'trick_review', s['phase']",
  "apply(s, 'p1', action(s, 'next_trick'))",
  "views['trick_review'] = G.get_public_view(s, YOU)",
  "views['spectator'] = G.get_public_view(s, 'visitor')",
  "until(s, lambda st: st['phase'] == 'round_review')",
  "views['round_review'] = G.get_public_view(s, YOU)",
  "until(s, lambda st: st['phase'] == 'final_review')",
  "views['final_review'] = G.get_public_view(s, YOU)",
  "until(s, lambda st: st['game_over'])",
  "views['game_over'] = G.get_public_view(s, YOU)",
  "print(json.dumps(views))",
].join("\n");
const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-W', 'ignore', '-c', FIXTURE], {encoding: 'utf8'}));

async function render(page, key) {
  await page.evaluate(view => {
    // Live server updates must not overwrite an injected fixture mid-check.
    if (!window.mythicalDiceOriginalRender) {
      window.mythicalDiceOriginalRender = window.renderMythicalDiceGameState;
      window.renderMythicalDiceGameState = data => {
        if (data?.view?.game_token === window.mythicalDiceFixtureToken) window.mythicalDiceOriginalRender(data);
      };
    }
    window.mythicalDiceFixtureToken = view.game_token;
    window.mythicalDiceFixtureRevision = (window.mythicalDiceFixtureRevision || 0) + 1;
    lastGameStatePayload = {room_id: roomId, game_type: 'mythical_dice', view: {...view, revision: mythicalDiceFixtureRevision}};
    renderMythicalDiceGameState(lastGameStatePayload);
  }, views[key]);
}
async function bounds(page, label) {
  const result = await page.evaluate(() => {
    const bad = [...document.querySelectorAll('#mythicalDicePanel *, .game-panel[data-game-theme="mythical_dice"] > .panel-header *, dialog.obg-hint-dialog[open], dialog.obg-hint-dialog[open] > .obg-help-content *, .obg-help-dialog[open] > .obg-help-head *, .obg-help-dialog[open] > .obg-help-content *, #roomControlsPanel #mobileExplainSlot *')].filter(el => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && (r.left < -1 || r.right > innerWidth + 1 ||
        (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !['hidden', 'auto'].includes(s.overflowX)));
    }).map(el => `${el.id || el.className}: ${el.textContent.slice(0, 50)} ${el.clientWidth}/${el.scrollWidth}`);
    return {width: innerWidth, scroll: document.documentElement.scrollWidth, bad};
  });
  assert(result.scroll <= result.width, `${label} page overflow ${JSON.stringify(result)}`);
  assert.deepEqual(result.bad, [], `${label} container overflow`);
}
async function noOverlap(page, label, selectors) {
  const rects = await page.evaluate(list => list.map(selector => {
    const el = document.querySelector(selector);
    if (!el || el.classList.contains('hidden') || !el.getBoundingClientRect().height) return null;
    const r = el.getBoundingClientRect();
    return {selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom};
  }), selectors);
  const visible = rects.filter(Boolean);
  for (let i = 0; i < visible.length; i += 1) {
    for (let j = i + 1; j < visible.length; j += 1) {
      const a = visible[i], b = visible[j];
      const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      assert.equal(overlap, false, `${label}: ${a.selector} overlaps ${b.selector}`);
    }
  }
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  const contexts = [], errors = [];
  async function newPage(viewport = {width: 1440, height: 1050}) {
    const context = await browser.newContext({viewport, hasTouch: true});
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://fonts.googleapis.com/**', r => r.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    return page;
  }
  try {
    const host = await newPage();
    // Lazy loading: nothing game-specific is present before the room exists.
    assert.equal(await host.locator('#mythicalDicePanel').evaluate(e => e.children.length), 0);
    assert.equal(await host.locator('script[src*="games/mythical_dice.js"]').count(), 0);
    assert.equal(await host.locator('script[src*="games/mythical_dice_hints.js"]').count(), 0);
    await host.evaluate(() => socket.emit('room:create', {name: 'Mythical Dice QA', game_type: 'mythical_dice'}));
    await host.waitForFunction(() => currentGameType === 'mythical_dice' && isGameAssetsLoaded('mythical_dice'));
    assert.equal(await host.locator('script[src*="games/mythical_dice_hints.js"]').count(), 1);
    assert.equal(await host.locator('script[src*="games/mythical_dice.js"]').count(), 1);
    assert.match(await host.locator('.game-panel-title h2').textContent(), /Mythical Dice/);

    // Header actions: Hint sits to the left of Help and Reconnect stays on one line.
    const hintDialog = host.locator('dialog.obg-hint-dialog');
    const boxes = await host.evaluate(() => ['mythicalDiceHintBtn', 'mythicalDiceHelpBtn', 'mythicalDiceExplainBtn'].map(id => {
      const r = document.getElementById(id).getBoundingClientRect();
      return {id, left: r.left, right: r.right, top: r.top, bottom: r.bottom};
    }));
    assert(boxes[0].right <= boxes[1].left + 1, 'Hint is left of Help');
    await host.evaluate(() => setRoomControlsCollapsed(false));
    assert.equal(await host.locator('#mythicalDiceConfigBox').isVisible(), true);
    assert.equal(await host.locator('#mythicalDiceVariant').inputValue(), 'standard');

    // Hint before the game starts, Escape closes and restores focus.
    await host.evaluate(() => setRoomControlsCollapsed(true));
    await host.locator('#mythicalDiceHintBtn').click();
    assert.match(await hintDialog.textContent(), /尚未开局|not started/);
    await host.keyboard.press('Escape');
    assert.equal(await hintDialog.evaluate(element => element.open), false);
    assert.equal(await host.locator('#mythicalDiceHintBtn').evaluate(element => element === document.activeElement), true);
    await host.evaluate(() => setRoomControlsCollapsed(false));

    // Help: tabs, three numbered screenshots, both languages, Escape.
    await host.locator('#mythicalDiceHelpBtn').click();
    const help = host.locator('[data-obg-help-game="mythical_dice"]');
    await bounds(host, 'desktop help');
    await help.locator('[data-obg-help-tab="quickstart"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(), /一轮只有四步/);
    assert.equal(await help.locator('.md-help-figure img').count(), 3);
    assert.equal(await help.locator('.md-help-legend').count(), 3);
    await help.waitForFunction(() => [...document.querySelectorAll('[data-obg-help-game="mythical_dice"] .md-help-figure img')].every(image => image.complete && image.naturalWidth > 0));
    const legendHeights = await help.locator('.md-help-legend li').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height)));
    assert(legendHeights.length === 12 && legendHeights.every(height => height < 120), `legend items wrap as text ${JSON.stringify(legendHeights)}`);
    await bounds(host, 'desktop help quickstart');
    await help.locator('[data-obg-help-tab="dice"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(), /牛头怪/);
    await help.locator('[data-obg-help-lang="en"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(), /Minotaur/);
    await help.locator('[data-obg-help-lang="zh"]').click();
    await host.keyboard.press('Escape');
    assert.equal(await help.evaluate(element => element.open), false);
    assert.equal(await host.locator('#mythicalDiceHelpBtn').evaluate(element => element === document.activeElement), true);

    // Real room: host plus two bots, then one complete round.
    for (let i = 0; i < 2; i += 1) await host.evaluate(() => socket.emit('room:add_bot', {room_id: roomId}));
    await host.waitForFunction(() => currentRoomState.players.length === 3);
    await host.evaluate(() => socket.emit('room:ready', {room_id: roomId, ready: true}));
    await host.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await host.locator('#startBtn').click();
    await host.waitForFunction(() => lastGameStatePayload?.view.phase === 'bidding');
    assert.equal(await host.locator('#mythicalDiceConfigBox').isVisible(), false);
    assert.equal(await host.locator('#mythicalDiceHand button').count(), 1);
    assert.equal(await host.locator('#mythicalDiceBids button').count(), 2);
    assert.equal(await host.locator('#mythicalDiceConfirmBid').isDisabled(), true);
    await host.locator('#mythicalDiceBids [data-bid="1"]').click();
    assert.equal(await host.locator('#mythicalDiceBids [data-bid="1"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await host.locator('#mythicalDiceConfirmBid').isDisabled(), false);
    await host.locator('#mythicalDiceConfirmBid').click();
    await host.waitForFunction(() => lastGameStatePayload.view.players.find(player => player.player_id === playerId).bid_locked);
    assert.equal(await host.locator('#mythicalDiceConfirmBid').isDisabled(), true);
    assert.equal(await host.evaluate(() => lastGameStatePayload.view.players.filter(player => player.is_bot).every(player => player.bid === null)), true);
    await host.waitForFunction(() => lastGameStatePayload.view.phase === 'playing');
    assert.equal(await host.locator('#mythicalDiceBidsReveal').isVisible(), true);

    // Wait for my turn, use the in-place confirm mask, back out with Escape, then roll.
    await host.waitForFunction(() => lastGameStatePayload.view.legal_actions.includes('roll'), null, {timeout: 30000});
    const revision = await host.evaluate(() => lastGameStatePayload.view.revision);
    const die = host.locator('#mythicalDiceHand button.mythical-dice-die:not(.is-illegal)').first();
    await die.click();
    assert.equal(await host.locator('#mythicalDiceSelection').isVisible(), true);
    assert.equal(await host.locator('#mythicalDiceHand').evaluate(element => element.inert), true);
    assert.equal(await host.locator('#mythicalDiceRoll').evaluate(element => element === document.activeElement), true);
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('#mythicalDiceSelection').isVisible(), false);
    assert.equal(await host.locator('#mythicalDiceHand').evaluate(element => element.inert), false);
    await host.locator('#mythicalDiceHand button.mythical-dice-die:not(.is-illegal)').first().click();
    await host.locator('#mythicalDiceRoll').click();
    await host.waitForFunction(rev => lastGameStatePayload.view.revision > rev, revision);

    // Round 1 has a single trick, so the next pause is the round review.
    await host.waitForFunction(() => lastGameStatePayload.view.phase === 'round_review', null, {timeout: 30000});
    assert.equal(await host.locator('#mythicalDiceRoundSummary').isVisible(), true);
    assert.equal(await host.locator('#mythicalDiceScoreRows > *').count(), 3);
    assert.equal(await host.locator('#mythicalDiceNext').textContent(), 'Next Round');
    await host.locator('#mythicalDiceNext').click();
    await host.waitForFunction(() => lastGameStatePayload.view.ready.includes(playerId));
    assert.equal(await host.locator('#mythicalDiceNext').isDisabled(), true);
    await host.waitForFunction(() => lastGameStatePayload.view.round_number === 2 && lastGameStatePayload.view.phase === 'bidding', null, {timeout: 30000});
    assert.equal(await host.locator('#mythicalDiceHand button').count(), 2);
    assert.equal(await host.locator('#mythicalDiceBids button').count(), 3);

    // Reconnect: a reload restores the room, the seat and the game state.
    const credentials = await host.evaluate(() => ({room: roomId, pid: playerId}));
    await host.reload();
    await host.waitForFunction(() => isGameAssetsLoaded('mythical_dice') && lastGameStatePayload?.view.round_number === 2);
    assert.deepEqual(await host.evaluate(() => ({room: roomId, pid: playerId})), credentials);
    assert.equal(await host.locator('#mythicalDiceHand button').count(), 2);

    // Fixture-driven layout checks at every required width.
    await host.evaluate(() => { window.mythicalDiceTestActions = []; sendAction = a => mythicalDiceTestActions.push(a); setRoomControlsCollapsed(true); });
    const widths = [1440, 1024, 390, 320];
    for (const width of widths) {
      await host.setViewportSize({width, height: 1000});
      for (const key of ['bidding', 'playing', 'trick_review', 'round_review', 'final_review', 'game_over', 'spectator']) {
        await render(host, key);
        await bounds(host, `${key} @${width}`);
        await noOverlap(host, `${key} @${width}`, ['.mythical-dice-statusbar', '#mythicalDiceTable', '#mythicalDiceHandBox', '#mythicalDiceRoundSummary']);
        await noOverlap(host, `${key} @${width}`, ['.game-panel[data-game-theme="mythical_dice"] > .panel-header', '.mythical-dice-statusbar']);
      }
      await render(host, 'playing');
      await host.locator('#mythicalDicePanel').screenshot({path: `${output}/playing-${width}.png`});
      await render(host, 'final_review');
      await host.locator('#mythicalDicePanel').screenshot({path: `${output}/final-${width}.png`});
    }

    // Captured dice in the player list keep their die colour.
    await host.setViewportSize({width: 1440, height: 1050});
    await render(host, 'final_review');
    const faceColors = await host.evaluate(() => [...document.querySelectorAll('.mythical-dice-pile-trick .mythical-dice-face')].map(node => getComputedStyle(node).backgroundColor));
    assert(faceColors.length > 0, 'captured dice are listed');
    assert(faceColors.every(color => color && color !== 'rgba(0, 0, 0, 0)'), `captured dice are coloured ${JSON.stringify(faceColors.slice(0, 4))}`);
    assert.equal(await host.locator('#mythicalDiceScoreRows .mythical-dice-score-row.is-final').count(), 4);
    assert.equal(await host.locator('#mythicalDiceNext').textContent(), 'Confirm Results');

    // Explain: explains the element that was pressed and never sends an action.
    await render(host, 'playing');
    await host.evaluate(() => setRoomControlsCollapsed(true));
    assert.equal(await host.locator('#mythicalDiceExplainBtn').isVisible(), true, 'Explain stays reachable with collapsed room controls');
    await host.locator('#mythicalDiceExplainBtn').click();
    assert.equal(await host.locator('#mythicalDiceExplainBtn').getAttribute('aria-pressed'), 'true');
    await host.locator('#mythicalDiceLead').click();
    const explanation = host.locator('.obg-explain-dialog');
    assert.match(await explanation.textContent(), /首色/);
    await host.keyboard.press('Escape');
    assert.equal(await explanation.evaluate(element => element.open), false);
    await host.locator('#mythicalDiceExplainBtn').click();
    const firstDie = host.locator('#mythicalDiceHand button.mythical-dice-die').first();
    const firstDieBox = await firstDie.boundingBox();
    await host.mouse.click(firstDieBox.x + firstDieBox.width / 2, firstDieBox.y + firstDieBox.height / 2);
    assert.match(await explanation.textContent(), /骰子|牛头怪|狮鹫|美人鱼|红骰|黄骰|紫骰|灰骰/);
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('#mythicalDiceSelection').isVisible(), false);
    assert.equal(await host.evaluate(() => mythicalDiceTestActions.length), 0);

    // Disabled dice stay explainable and nothing is dispatched.
    assert.equal(await host.locator('#mythicalDiceHand button.mythical-dice-die.is-illegal').count() > 0, true);
    await host.locator('#mythicalDiceExplainBtn').click();
    const illegal = host.locator('#mythicalDiceHand button.mythical-dice-die.is-illegal').first();
    const box = await illegal.boundingBox();
    await host.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await explanation.evaluate(element => element.open), true);
    await host.keyboard.press('Escape');
    assert.equal(await host.evaluate(() => mythicalDiceTestActions.length), 0);

    // Phone: the status bar is not covered at scroll top, tap a die, confirm mask fits.
    for (const width of [390, 320]) {
      await host.setViewportSize({width, height: 900});
      await render(host, 'playing');
      await host.evaluate(() => { setRoomControlsCollapsed(true); window.scrollTo(0, 0); });
      const covered = await host.evaluate(() => {
        const el = document.getElementById('mythicalDiceStatus');
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {covered: !el.contains(hit) && hit !== el, top: r.top};
      });
      assert.equal(covered.covered, false, `status bar is visible at ${width} (${JSON.stringify(covered)})`);
      await host.screenshot({path: `${output}/viewport-${width}.png`});
    }
    await host.setViewportSize({width: 390, height: 900});
    await render(host, 'playing');
    const legal = host.locator('#mythicalDiceHand button.mythical-dice-die:not(.is-illegal)').first();
    const dieBox = await legal.boundingBox();
    await host.touchscreen.tap(dieBox.x + dieBox.width / 2, dieBox.y + dieBox.height / 2);
    assert.equal(await host.locator('#mythicalDiceSelection').isVisible(), true);
    await bounds(host, 'selection mask @390');
    await noOverlap(host, 'selection mask @390', ['#mythicalDiceRoll', '#mythicalDiceCancel']);
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('#mythicalDiceSelection').isVisible(), false);
    await host.setViewportSize({width: 320, height: 900});
    await render(host, 'playing');
    await bounds(host, 'playing @320 collapsed controls');
    await host.locator('#mythicalDicePanel').screenshot({path: `${output}/playing-320-collapsed.png`});
    await host.locator('#mythicalDiceHelpBtn').click();
    await bounds(host, 'help @320');
    await host.locator('[data-obg-help-game="mythical_dice"] [data-obg-help-tab="quickstart"]').click();
    await bounds(host, 'help quickstart @320');
    await host.locator('[data-obg-help-game="mythical_dice"]').screenshot({path: `${output}/help-320.png`});
    await host.keyboard.press('Escape');

    assert.deepEqual(errors, [], 'no page errors');
    console.log('MYTHICAL_DICE_UI_OK', JSON.stringify({widths, screenshots: output}));
  } finally {
    for (const context of contexts) await context.close();
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
