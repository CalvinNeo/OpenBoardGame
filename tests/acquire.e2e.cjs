const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');

const output = 'tmp/acquire-ui-qa';
fs.mkdirSync(output, { recursive: true });

const serverSource = `
import socket, tempfile
import uvicorn
import app as server
from game.acquire import AcquireGame as Game

server.DATA_DIR = tempfile.mkdtemp(prefix='live-data-', dir='tmp/acquire-ui-qa')
members = [server.Player(player_id='acquire-person-' + str(index), name=name, seat=index, socket_id=None, ready=True, connected=False, seat_claimed=True, reconnect_token='acquire-qa-token-' + str(index)) for index, name in enumerate(['Alex', 'Beatrice', 'Chloe'])]
players = [{'player_id': member.player_id, 'name': member.name, 'seat': member.seat} for member in members]
room = server.Room('acquire-ui-live', game_type='acquire', game_config={'seed': 29}, status='in_game', players=members, game_state=Game.init_game({'seed': 29}, players))
server.ROOMS[room.room_id] = room

@server.fastapi_app.get('/__acquire_ui_next')
async def next_action():
    state = room.game_state
    if state['game_over']:
        return {'done': True, 'version': room.state_version, 'winner': state['winner']}
    actor = next(player_id for player_id in state['turn_order'] if Game.get_legal_actions(state, player_id))
    return {'done': False, 'version': room.state_version, 'actor': actor, 'action': Game.bot_move(state, actor)}

bound = socket.socket()
bound.bind(('127.0.0.1', 0))
bound.listen(128)
print('ACQUIRE_QA_PORT=' + str(bound.getsockname()[1]), flush=True)
uvicorn.Server(uvicorn.Config(server.app, log_level='warning')).run(sockets=[bound])
`;

(async () => {
  const server = spawn(process.env.PYTHON || 'python3', ['-u', '-c', serverSource], { stdio: ['ignore', 'pipe', 'pipe'] });
  let browser;
  let logs = '';
  server.stderr.on('data', chunk => { logs = (logs + chunk).slice(-12000); });
  try {
    const port = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Test server timed out: ${logs}`)), 30000);
      server.once('error', error => { clearTimeout(timeout); reject(error); });
      server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Test server exited ${code}: ${logs}`)); });
      server.stdout.on('data', chunk => {
        const match = String(chunk).match(/ACQUIRE_QA_PORT=(\d+)/);
        if (match) { clearTimeout(timeout); resolve(Number(match[1])); }
      });
    });
    const base = `http://127.0.0.1:${port}`;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try { if ((await fetch(base)).ok) break; } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
    const pages = [];
    const errors = [];
    const systemErrors = [];
    for (const [index, width] of [390, 1024, 1440].entries()) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 900 : 1000 } });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.exposeFunction('acquireQAError', payload => systemErrors.push(payload));
      await page.goto(base);
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
      await page.evaluate(index => {
        socket.on('system:error', payload => window.acquireQAError(payload));
        socket.emit('room:reconnect', { room_id: 'acquire-ui-live', player_id: `acquire-person-${index}`, reconnect_token: `acquire-qa-token-${index}` });
      }, index);
      await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('acquire') && lastGameStatePayload?.view?.game_id === 'acquire');
      await page.evaluate(() => setRoomControlsCollapsed(true));
      pages.push(page);
    }

    const counts = {};
    const hintedPhases = new Set();
    let hintedNonTurnDisposal = false;
    let hintedWaiting = false;
    let reloadedMerger = false;
    let nonTurnDisposal = false;
    let done = false;
    async function checkHint(page, status, type) {
      const before = await (await fetch(`${base}/__acquire_ui_next`)).json();
      const previousView = await page.evaluate(() => {
        window.acquireQAHintReply = null;
        socket.once('game:preview', payload => { window.acquireQAHintReply = payload; });
        return JSON.stringify(lastGameStatePayload.view);
      });
      const decisionOpen = await page.locator('#acquireDecisionDialog').isVisible();
      const trigger = decisionOpen ? '#acquireDecisionHintBtn' : '#acquireHintBtn';
      await page.locator(trigger).click();
      await page.waitForFunction(() => window.acquireQAHintReply?.preview?.ok);
      const response = await page.evaluate(() => window.acquireQAHintReply);
      assert.equal(response.room_id, 'acquire-ui-live');
      assert.match(response.request_id, /^acquire-hint-\d+$/);
      assert.equal(response.preview.kind, 'hint');
      assert.equal(response.preview.status, status);
      if (type) {
        assert.equal(response.preview.items[0].action.type, type);
        await page.locator(`.acquire-hint-item[data-hint-type="${type}"]`).first().waitFor();
      } else if (status === 'waiting') {
        assert.ok(response.preview.items.every(item => item.action === null));
        await page.locator('.acquire-hint-item[data-hint-type="observe"]').waitFor();
      }
      for (const language of ['en', 'zh']) {
        await page.locator(`dialog.obg-hint-dialog [data-obg-help-lang="${language}"]`).click();
        assert.equal(await page.locator('.acquire-hint-summary').textContent(), response.preview.summary[language]);
      }
      assert.equal(await page.evaluate(() => JSON.stringify(lastGameStatePayload.view)), previousView, 'Hint never changes the client position');
      assert.deepEqual(await (await fetch(`${base}/__acquire_ui_next`)).json(), before, 'Hint never commits an action or advances the room');
      await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
      assert.equal(await page.locator('dialog.obg-hint-dialog').isVisible(), false);
      assert.equal(await page.locator('#acquireDecisionDialog').isVisible(), decisionOpen, 'Hint returns to the same merger decision');
      assert.equal(await page.locator(trigger).evaluate(node => node === document.activeElement), true, 'Hint restores focus');
    }
    for (let step = 0; step < 400; step += 1) {
      const next = await (await fetch(`${base}/__acquire_ui_next`)).json();
      if (next.done) { done = true; break; }
      const page = pages[Number(next.actor.split('-').at(-1))];
      const action = next.action;
      counts[action.type] = (counts[action.type] || 0) + 1;
      const phase = await page.evaluate(() => {
        const pending = lastGameStatePayload.view.pending;
        return pending?.current_defunct ? 'disposal' : pending?.type === 'founding' ? 'founding' : pending?.choice || lastGameStatePayload.view.turn_stage;
      });
      if (!hintedPhases.has(phase)) {
        await checkHint(page, 'ready', action.type);
        hintedPhases.add(phase);
      }
      if (!hintedWaiting) {
        await checkHint(pages.find(candidate => candidate !== page), 'waiting');
        hintedWaiting = true;
      }
      if (action.type === 'play_tile') {
        await page.locator(`#acquireBoard [data-acquire-tile="${action.tile}"]`).click();
        const uncommitted = await (await fetch(`${base}/__acquire_ui_next`)).json();
        assert.equal(uncommitted.version, next.version, 'Selection does not submit a move');
        await page.locator('#acquirePlayTileBtn').click();
      } else if (action.type === 'choose_chain') {
        if (!await page.locator('#acquireDecisionDialog').isVisible()) await page.locator('#acquireReviewBtn').click();
        await page.locator(`.acquire-choice-btn[data-chain-id="${action.chain_id}"]`).click();
      } else if (action.type === 'dispose_stock') {
        const turnOwner = await page.evaluate(() => lastGameStatePayload.view.current_turn);
        if (turnOwner !== next.actor) nonTurnDisposal = true;
        if (!reloadedMerger) {
          await page.reload();
          await page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('acquire') && lastGameStatePayload?.view?.pending?.current_player === lastGameStatePayload?.view?.you);
          await page.evaluate(() => setRoomControlsCollapsed(true));
          reloadedMerger = true;
          assert.equal(await page.locator('#acquireDecisionDialog').isVisible(), true, 'Lazy reconnect restores the merger decision');
          await checkHint(page, 'ready', 'dispose_stock');
          await page.screenshot({ path: `${output}/live-merger-reconnect.png`, fullPage: true });
        }
        if (turnOwner !== next.actor && !hintedNonTurnDisposal) {
          await checkHint(page, 'ready', 'dispose_stock');
          hintedNonTurnDisposal = true;
        }
        if (!await page.locator('#acquireDecisionDialog').isVisible()) await page.locator('#acquireReviewBtn').click();
        await page.locator('#acquireExchangeInput').fill(String(action.trade * 2));
        await page.locator('#acquireSellInput').fill(String(action.sell));
        assert.equal(Number(await page.locator('.acquire-keep-count').textContent()), action.hold);
        await page.locator('#acquireConfirmAllocationBtn').click();
      } else if (action.type === 'buy_stocks') {
        for (const chainId of action.chain_ids) await page.locator(`#acquireChains [data-chain-id="${chainId}"] [data-acquire-buy="plus"]`).click();
        await page.locator(action.declare_end ? '#acquireEndGameBtn' : '#acquireSubmitBuyBtn').click();
      } else assert.fail(`Unexpected action ${action.type}`);
      await Promise.all(pages.map(page => page.waitForFunction(version => lastGameStatePayload?.state_version > version, next.version)));
    }
    assert.equal(done, true, 'Game completes through the actual UI and Socket.IO');
    assert.equal(reloadedMerger, true, 'Reconnection during a merger is covered');
    assert.equal(nonTurnDisposal, true, 'A shareholder other than the original turn owner acts');
    assert.equal(hintedNonTurnDisposal, true, 'Non-turn shareholders receive their own legal hints');
    assert.equal(hintedWaiting, true, 'Waiting players receive observation guidance, not executable moves');
    for (const phase of ['play_tile', 'buy', 'founding', 'disposal']) assert.ok(hintedPhases.has(phase), `Hint covers ${phase}`);
    for (const type of ['play_tile', 'choose_chain', 'dispose_stock', 'buy_stocks']) assert.ok(counts[type] > 0, `Covered ${type}`);
    for (const page of pages) {
      assert.match(await page.locator('#acquireStatus').textContent(), /Winner/);
      assert.equal(await page.locator('#acquireDecisionDialog').isVisible(), false);
      assert.equal(await page.locator('#acquirePortfolios').evaluate(node => node.open), true, 'Final cash standings are expanded');
      await checkHint(page, 'finished');
    }
    assert.deepEqual(errors, [], 'No browser errors');
    assert.deepEqual(systemErrors, [], 'No rejected server actions');
    fs.writeFileSync(`${output}/live-results.json`, JSON.stringify({ counts, reloadedMerger, nonTurnDisposal, hintedPhases: [...hintedPhases], hintedNonTurnDisposal, hintedWaiting }, null, 2));
    console.log('Acquire live UI passed: complete three-player game, real read-only bilingual hints, non-turn shareholders and merger reload.', counts, [...hintedPhases]);
  } catch (error) {
    if (logs) console.error(logs);
    throw error;
  } finally {
    await browser?.close();
    server.kill('SIGTERM');
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
