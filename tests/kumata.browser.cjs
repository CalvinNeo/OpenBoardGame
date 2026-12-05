/* Browser regression for Kumata (designs/task209.md).
 * Usage: ROOM_TEST_URL=http://127.0.0.1:8766 node tests/kumata.browser.cjs
 * Needs Node, Playwright (PLAYWRIGHT_MODULE) and Chrome.
 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const out = 'tmp/kumata-ui';
fs.mkdirSync(out, { recursive: true });

const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json, random
from game.kumata import KumataGame as Game, GRID

def players(count):
    return [{"player_id": f"p{i}", "name": name, "seat": i, "is_bot": i > 0}
            for i, name in enumerate(["Kumata UI QA", "Bot 2", "Bot 3", "Bot 4"][:count])]

def new_stack_state():
    random.seed(4)
    state = Game.init_game({}, players(2))
    state["board"] = [[{"value": 1, "clan": "hippo"} for _ in range(GRID)] for _ in range(GRID)]
    state["stacks"] = [[[] for _ in range(GRID)] for _ in range(GRID)]
    state["dominoes"] = []
    state["current_turn"] = "p0"
    state["turn_order"] = ["p0", "p1"]
    state["game_over"] = False
    state["players"]["p0"]["stacks"] = [[[1, 1], [3, 3]], [[3, 3], [3, 3]]]
    state["players"]["p1"]["stacks"] = [[[1, 1]], [[1, 1]]]
    return state

def stacked_state():
    random.seed(21)
    state = Game.init_game({}, players(4))
    for _ in range(16):
        if state["game_over"]:
            break
        pid = state["current_turn"]
        action = Game.bot_move(state, pid)
        _, error = Game.apply_action(state, pid, action)
        assert error is None, error
    return state

stacked = stacked_state()
print(json.dumps({
    "new_stack": Game.get_public_view(new_stack_state(), "p0"),
    "stacked": Game.get_public_view(stacked, stacked["current_turn"]),
}))
`], { encoding: 'utf8' }));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? ' :: ' + detail : ''));
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push('console: ' + m.text());
  });
  page.on('response', (response) => {
    // The app ships no favicon, so that one 404 is expected.
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) {
      errors.push('http ' + response.status() + ': ' + response.url());
    }
  });
  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);

  await page.evaluate(() => socket.emit('room:create', { name: 'Kumata UI QA', game_type: 'kumata' }));
  await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('kumata'));
  check('assets load lazily', await page.locator('script[src*="/kumata.js"]').count() === 1);

  const getView = () => page.evaluate(() => lastGameStatePayload.view);
  const waitMyTurn = async (timeout = 40000) => {
    await page.waitForFunction(() => {
      const v = lastGameStatePayload?.view;
      return v && (v.game_over || (v.current_turn === v.you && v.legal_actions.length > 0));
    }, null, { timeout });
  };

  const layout = async (label) => {
    const data = await page.evaluate(() => {
      const panel = document.getElementById('kumataPanel');
      const board = document.getElementById('kumataBoard').getBoundingClientRect();
      const side = panel.querySelector('.kumata-side').getBoundingClientRect();
      const overflowing = [];
      panel.querySelectorAll('*').forEach((el) => {
        const style = getComputedStyle(el);
        if (style.overflowX !== 'visible' || style.display === 'none') return;
        if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
          overflowing.push(el.className + ' ' + el.scrollWidth + '>' + el.clientWidth);
        }
      });
      return {
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        overlapping: side.top < board.bottom && side.top > board.top && side.left < board.right,
        overflowing: overflowing.slice(0, 6),
        board: Math.round(board.width),
      };
    });
    check(label + ' has no page horizontal scroll', data.pageOverflow <= 0, 'overflow=' + data.pageOverflow);
    check(label + ' keeps content inside its box', data.overflowing.length === 0, data.overflowing.join(' | '));
    check(label + ' keeps board and side apart', !data.overlapping, 'board=' + data.board);
  };

  const render = async (view, roomId) => {
    await page.evaluate(({ view, roomId }) => {
      window.kumataSent = [];
      sendAction = (action) => window.kumataSent.push(action);
      playerId = view.you;
      renderRoomState({
        room_id: roomId, game_type: 'kumata', status: 'in_game', host_id: view.you,
        players: view.players.map((entry) => ({ ...entry, ready: true, connected: true })), game_config: {}
      });
      setGamePanelVisibility('kumata');
      setRoomControlsCollapsed(true);
      renderKumataGameState({ room_id: roomId, game_type: 'kumata', view });
      window.scrollTo(0, 0);
    }, { view, roomId });
    await page.waitForTimeout(250);
  };

  // --- live game --------------------------------------------------------------
  await page.evaluate(() => socket.emit('room:add_bot', { room_id: roomId }));
  await page.waitForFunction(() => currentRoomState?.players.length === 2);
  await page.evaluate(() => socket.emit('room:add_bot', { room_id: roomId }));
  await page.waitForFunction(() => currentRoomState?.players.length === 3);
  await page.evaluate(() => socket.emit('room:ready', { room_id: roomId, ready: true }));
  await page.waitForFunction(() => currentRoomState?.players.find((p) => p.player_id === playerId)?.ready);
  await page.evaluate(() => socket.emit('room:start', { room_id: roomId }));
  await page.waitForFunction(() => lastGameStatePayload?.game_type === 'kumata' && lastGameStatePayload.view?.players?.length === 3, null, { timeout: 20000 });
  await page.evaluate(() => setRoomControlsCollapsed(true));
  await waitMyTurn();

  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    await page.waitForTimeout(300);
    await layout('w' + width + ' initial');
    await page.screenshot({ path: out + '/initial-' + width + '.png', fullPage: true });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await waitMyTurn();
  const opening = await getView();
  if (!opening.game_over && opening.current_turn === opening.you && opening.legal_moves.length) {
    await page.locator('[data-kumata-stack="' + opening.legal_moves[0].stack + '"]').click();
    await page.waitForSelector('.kumata-target');
    check('selecting a domino shows targets', await page.locator('.kumata-target').count() > 0);
    await page.locator('.kumata-target').first().click();
    await page.waitForSelector('#kumataConfirm:not(.hidden)');
    await layout('w390 confirm');
    await page.screenshot({ path: out + '/confirm-390.png', fullPage: true });
    const inside = await page.evaluate(() => {
      const panel = document.getElementById('kumataPanel').getBoundingClientRect();
      const box = document.getElementById('kumataConfirm').getBoundingClientRect();
      return box.left >= panel.left - 1 && box.right <= panel.right + 1 && box.top >= panel.top - 1 && box.bottom <= panel.bottom + 1;
    });
    check('confirm overlay stays inside the game panel', inside);
    await page.locator('[data-kumata-confirm="place"]').click();
    await page.waitForFunction((before) => lastGameStatePayload.view.revision > before, opening.revision, { timeout: 10000 });
    check('placing a domino advances the game', true);
  } else {
    check('viewer had an opening move', false);
  }

  await waitMyTurn();
  const second = await getView();
  if (!second.game_over && second.current_turn === second.you && second.legal_moves.length) {
    const stackIndex = second.legal_moves[0].stack;
    await page.locator('[data-kumata-stack="' + stackIndex + '"]').click();
    await page.waitForSelector('.kumata-target');
    const illegal = await page.evaluate(() => {
      const covered = new Set();
      document.querySelectorAll('.kumata-target').forEach((el) => {
        const [row, col] = el.dataset.kumataTarget.split(',').map(Number);
        covered.add(row + ',' + col);
        covered.add(el.classList.contains('is-vertical') ? (row + 1) + ',' + col : row + ',' + (col + 1));
      });
      for (const el of document.querySelectorAll('.kumata-cell')) {
        if (!covered.has(el.dataset.kumataCell)) return el.dataset.kumataCell;
      }
      return null;
    });
    if (illegal) {
      const box = await page.evaluate((key) => {
        const el = document.querySelector('[data-kumata-cell="' + key + '"]').getBoundingClientRect();
        return { x: el.left + el.width / 2, y: el.top + el.height / 2 };
      }, illegal);
      await page.mouse.click(box.x, box.y);
      await page.waitForTimeout(200);
      const kept = await page.locator('.kumata-stack.is-selected').count();
      const targets = await page.locator('.kumata-target').count();
      check('an illegal square keeps the domino selected', kept === 1 && targets > 0, 'square=' + illegal + ' targets=' + targets);
      const hint = await page.locator('#kumataHint').textContent();
      check('an illegal square explains why', hint.length > 6, hint);
      await page.screenshot({ path: out + '/rejected-390.png', fullPage: true });
      await page.locator('[data-kumata-stack="' + stackIndex + '"]').click();
      check('tapping the pile again deselects', await page.locator('.kumata-stack.is-selected').count() === 0);
    } else {
      check('found an illegal square to test', false);
    }
  } else {
    check('viewer had a second turn to test illegal squares', false);
  }

  await page.locator('#kumataHelpBtn').click();
  await page.waitForSelector('.obg-help-dialog[open]');
  check('Help opens with tabs', await page.locator('.obg-help-tab').count() >= 3);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.obg-help-dialog[open]'));
  check('Escape closes Help', true);
  await page.locator('#kumataExplainBtn').click();
  await page.waitForFunction(() => document.body.classList.contains('obg-explaining'));
  check('Explain highlights explained controls', await page.locator('#kumataPanel .obg-has-explanation').count() > 3);
  const rotateBox = await page.locator('#kumataRotate').boundingBox();
  await page.mouse.click(rotateBox.x + rotateBox.width / 2, rotateBox.y + rotateBox.height / 2);
  await page.waitForSelector('.obg-explain-dialog[open]');
  check('Explain describes a disabled control', (await page.locator('.obg-explain-text').textContent()).length > 10);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.obg-explain-dialog[open]'));

  for (let guard = 0; guard < 400; guard += 1) {
    await waitMyTurn();
    const state = await getView();
    if (state.game_over) break;
    await page.evaluate(() => {
      const v = lastGameStatePayload.view;
      if (v.legal_actions.includes('place')) {
        sendAction({ ...v.legal_moves[0], totem: false });
      } else {
        const me = v.players.find((p) => p.player_id === v.you);
        sendAction({ type: 'new_stack', stack: me.stacks.findIndex((stack) => stack.count >= 2) });
      }
    });
    await page.waitForFunction((before) => lastGameStatePayload.view.revision > before, state.revision, { timeout: 40000 });
  }
  const finalView = await getView();
  check('game reaches the final scoring panel', finalView.game_over === true, 'reason=' + finalView.result_reason);
  check('score cards render for every player', await page.locator('.kumata-score-card').count() === finalView.players.length);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    await page.waitForTimeout(300);
    await layout('w' + width + ' result');
    await page.screenshot({ path: out + '/result-' + width + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#kumataPlayAgain').click();
  await page.waitForFunction(() => lastGameStatePayload.view.game_over === false, null, { timeout: 15000 });
  check('Play Again starts a fresh game once everyone confirms', true);

  // --- fixtures ---------------------------------------------------------------
  const newStack = fixtures.new_stack;
  check('fixture has no legal placement', newStack.legal_actions.join() === 'new_stack', newStack.legal_actions.join());
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await render(newStack, 'fixture-new-' + width);
    await layout('w' + width + ' new stack');
    await page.screenshot({ path: out + '/new-stack-' + width + '.png', fullPage: true });
  }
  await page.locator('[data-kumata-stack="0"]').click();
  await page.waitForSelector('#kumataConfirm:not(.hidden)');
  await page.locator('[data-kumata-confirm="new_stack"]').click();
  const sent = await page.evaluate(() => window.kumataSent);
  check('new stack sends the right action', sent.length === 1 && sent[0].type === 'new_stack' && sent[0].stack === 0, JSON.stringify(sent));

  const stacked = fixtures.stacked;
  check('fixture is a stacked position', Math.max(...stacked.board.flat().map((cell) => cell.level)) >= 2);
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    await render(stacked, 'fixture-stacked-' + width);
    await layout('w' + width + ' stacked');
    await page.screenshot({ path: out + '/stacked-' + width + '.png', fullPage: true });
  }

  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  const failed = results.filter((entry) => !entry.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(2);
});
