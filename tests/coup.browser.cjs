const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8793';
const output = 'tmp/coup-ui';
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import copy
import json
from game.coup import CARDS, CoupGame as Game

names = ["Alexandria the Explorer", "Benedict of the Green Valley", "Carol 雨林探险家", "Daria", "Evan", "Faye"]
members = [{"player_id": player_id, "name": names[index], "seat": index}
    for index, player_id in enumerate(("alice", "bob", "carol", "daria", "evan", "faye"))]
result = {}
def setup(count=2):
    state = Game.init_game({"seed": 3}, members[:count])
    available = list(CARDS)
    for player_id, roles in (("alice", ("duke", "assassin")), ("bob", ("contessa", "captain"))):
        hand = []
        for role in roles:
            card = next(card for card in available if CARDS[card] == role)
            hand.append(card)
            available.remove(card)
        state["players"][player_id]["hand"] = hand
    for player_id in list(state["players"])[2:]:
        state["players"][player_id]["hand"] = [available.pop(), available.pop()]
    state["deck"] = available
    return state
def move(state, player, kind, **fields):
    error = Game.apply_action(state, player, {"type": kind, "step": state["step"], **fields})[1]
    assert not error, error
def save(label, state, viewer="alice"):
    result[label] = Game.get_public_view(state, viewer)

state = setup()
save("turn", state)
save("waiting", state, "bob")
save("spectator", state, "spectator")
state["players"]["alice"]["coins"] = 7
save("rich_turn", state)
state["players"]["alice"]["coins"] = 10
save("forced", state)
move(state, "alice", "coup", target="bob")
save("lose", state, "bob")
save("waiting_loss", state)

state = setup()
move(state, "alice", "tax")
save("challenge", state, "bob")
save("waiting_challenge", state)
move(state, "bob", "challenge")
save("failed_challenge", state, "bob")

state = setup()
move(state, "alice", "aid")
save("block_aid", state, "bob")
move(state, "bob", "block", role="duke")
save("challenge_block", state)
save("waiting_block", state, "bob")

state = setup()
move(state, "alice", "steal", target="bob")
move(state, "bob", "accept")
save("block_steal", state, "bob")

state = setup()
state["players"]["alice"]["coins"] = 3
move(state, "alice", "assassinate", target="bob")
save("challenge_assassination", state, "bob")
move(state, "bob", "accept")
save("block_assassination", state, "bob")

state = setup()
move(state, "alice", "exchange")
move(state, "bob", "accept")
save("exchange", state)
save("waiting_exchange", state, "bob")
state = setup()
state["players"]["alice"]["revealed"].append(state["players"]["alice"]["hand"].pop())
move(state, "alice", "exchange")
move(state, "bob", "accept")
save("exchange_one", state)

state = setup(6)
save("six_players", state)
for unused in range(1000):
    if state["stage"] == "final_review":
        break
    for player_id in state["players"]:
        action = Game.bot_move(state, player_id)
        if action:
            move(state, player_id, action.pop("type"), **{key: value for key, value in action.items() if key != "step"})
            break
assert state["stage"] == "final_review"
save("final", state)
for player_id in state["players"]:
    move(state, player_id, "confirm_end")
save("game_over", state)
state = setup(6)
state["players"]["alice"]["revealed"] = state["players"]["alice"]["hand"]
state["players"]["alice"]["hand"] = []
state["active_player"] = "bob"
save("eliminated", state)
print(json.dumps(result))
`], { encoding: 'utf8' }));

async function layout(page, label) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const bad = [];
    for (const node of document.querySelectorAll('#coupPanel *, dialog[open] *')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('.hidden, dialog:not([open])')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`viewport: ${node.className}`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2 && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) bad.push(`overflow: ${node.className}`);
    }
    for (const selector of ['.coup-claims', '.coup-claims>button', '.coup-cards', '.coup-card', '.coup-targets', '.coup-responses', '.coup-players', '.coup-player h4', '.coup-player-stats', '.coup-layout', '.coup-inline']) {
      for (const node of document.querySelectorAll(selector)) {
        const boxes = [...node.children].map(child => child.getBoundingClientRect()).filter(box => box.width && box.height);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            if (Math.min(boxes[first].right, boxes[second].right) - Math.max(boxes[first].left, boxes[second].left) > 2
                && Math.min(boxes[first].bottom, boxes[second].bottom) - Math.max(boxes[first].top, boxes[second].top) > 2) bad.push(`overlap: ${selector}`);
          }
        }
      }
    }
    const header = ['gameReconnectBtn', 'coupHelpBtn'].map(id => document.getElementById(id).getBoundingClientRect());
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
    const pages = [];
    for (const touch of [true, false]) {
      const context = await browser.newContext({ viewport: { width: touch ? 390 : 1440, height: 844 }, hasTouch: touch });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
      pages.push(page);
    }
    const [host, guest] = pages;
    await host.evaluate(() => socket.emit('room:create', { name: 'Alexandria the Explorer', game_type: 'coup' }));
    await host.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('coup'));
    const room = await host.evaluate(() => roomId);
    await guest.evaluate(room => socket.emit('room:join', { room_id: room, name: 'Benedict of the Green Valley' }), room);
    await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('coup'));
    for (const page of pages) await page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await host.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await host.evaluate(() => socket.emit('room:start', { config: { seed: 3 } }));
    for (const page of pages) {
      await page.waitForFunction(() => lastGameStatePayload?.game_type === 'coup');
      await page.evaluate(() => setRoomControlsCollapsed(true));
    }
    await host.locator('[data-coup-claim="tax"]').click();
    await host.locator('[data-sg-commit]').click();
    await guest.waitForFunction(() => lastGameStatePayload.view.stage === 'challenge_action');
    await guest.getByRole('button', { name: /Allow claim/ }).click();
    await guest.waitForFunction(() => lastGameStatePayload.view.stage === 'turn');
    await guest.locator('[data-coup-claim="steal"]').click();
    await guest.locator('[data-coup-target]').click();
    await guest.locator('[data-sg-commit]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'challenge_action');
    await host.getByRole('button', { name: /Allow claim/ }).click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'block_window');
    await host.getByRole('button', { name: /Block · Captain/ }).click();
    await host.locator('[data-sg-commit]').click();
    await guest.waitForFunction(() => lastGameStatePayload.view.stage === 'challenge_block');
    await guest.getByRole('button', { name: /Allow block/ }).click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'turn' && lastGameStatePayload.view.active_player === lastGameStatePayload.view.you);
    await host.locator('[data-coup-claim="exchange"]').click();
    await host.locator('[data-sg-commit]').click();
    await guest.waitForFunction(() => lastGameStatePayload.view.stage === 'challenge_action');
    await guest.getByRole('button', { name: /Allow claim/ }).click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'exchange');
    assert.equal(await host.locator('[data-coup-hand] [data-sg-select]').count(), 4);
    for (let index = 0; index < 2; index += 1) await host.locator('[data-coup-hand] [data-sg-select]').nth(index).click();
    await host.locator('[data-sg-commit]').click();
    await guest.waitForFunction(() => lastGameStatePayload.view.stage === 'turn');
    await guest.locator('[data-coup-claim="tax"]').click();
    await guest.locator('[data-sg-commit]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'challenge_action');
    await host.getByRole('button', { name: /Challenge.*Wrong call/ }).click();
    await host.locator('[data-sg-commit]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'lose');
    const loser = await host.evaluate(() => lastGameStatePayload.view.decision_player === lastGameStatePayload.view.you) ? host : guest;
    await loser.locator('[data-coup-hand] [data-sg-select]').first().click();
    await loser.locator('[data-sg-commit]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage !== 'lose');
    await host.reload({ waitUntil: 'domcontentloaded' });
    await host.waitForFunction(() => roomSessionReady && lastGameStatePayload?.game_type === 'coup' && isGameAssetsLoaded('coup'));
    assert.equal(await host.evaluate(() => lastGameStatePayload.view.players.find(player => player.player_id !== lastGameStatePayload.view.you).hand.length), 0);
    await host.evaluate(() => { setRoomControlsCollapsed(true); window.coupCaptured = []; socket.emit = (event, payload) => coupCaptured.push({ event, payload }); });
    const render = view => host.evaluate(({ room, view }) => renderCoupGameState({ room_id: room, game_type: 'coup', view }), { room, view });
    const measures = [];
    for (const width of [320, 390, 1024, 1440]) {
      await host.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      await host.waitForTimeout(200);
      for (const [state, view] of Object.entries(fixtures)) {
        await render(view);
        await host.evaluate(() => window.scrollTo(0, 0));
        await layout(host, `${state}-${width}`);
        if (state.startsWith('waiting') || ['eliminated', 'spectator'].includes(state)) {
          assert.equal(await host.locator('[data-coup-claim], [data-coup-response], [data-sg-select]').count(), 0, 'Waiting viewers have no irrelevant decision controls');
        }
        if (state === 'forced') {
          assert.equal(await host.locator('[data-coup-claim]').count(), 1);
          assert.match(await host.locator('.coup-status').innerText(), /10\+ coins · Coup required/);
        }
        if (state === 'turn') {
          assert.match(await host.locator('[data-coup-claim="assassinate"]').innerText(), /Need 3 💰/);
          assert.equal(await host.locator('[data-coup-claim="tax"]').isEnabled(), true);
        }
        if (state === 'challenge_assassination') assert.match(await host.locator('.coup-status').innerText(), /another from the assassination/);
        if (['turn', 'challenge', 'block_steal', 'exchange', 'lose', 'six_players', 'final'].includes(state)) {
          await host.screenshot({ path: `${output}/${state}-${width}.png`, fullPage: true });
          const size = await host.locator('#coupPanel').boundingBox();
          measures.push({ state, width, height: Math.ceil(size.height) });
        }
      }
      await render(fixtures.rich_turn);
      await host.locator('[data-coup-claim="coup"]').click();
      assert.equal(await host.locator('[data-sg-commit]').isDisabled(), true);
      const target = host.locator('[data-coup-target]').first();
      await target.scrollIntoViewIfNeeded();
      const before = await host.evaluate(() => scrollY);
      await target.click();
      assert.equal(await host.locator('[data-sg-commit]').isEnabled(), true);
      assert.ok(Math.abs(await host.evaluate(() => scrollY) - before) <= 2, 'Target selection keeps page position');
      await layout(host, `target-confirm-${width}`);
      await host.screenshot({ path: `${output}/target-confirm-${width}.png`, fullPage: true });
      await host.keyboard.press('Escape');
      assert.equal(await host.locator('[data-coup-selection]').count(), 0);
    }
    for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 667 }]) {
      await host.setViewportSize(viewport);
      for (const state of ['turn', 'rich_turn', 'exchange', 'lose', 'six_players']) {
        await render(fixtures[state]);
        if (state === 'rich_turn') {
          await host.locator('[data-coup-claim="coup"]').click();
          await host.locator('[data-coup-target]').first().click();
          await host.locator('[data-sg-commit]').scrollIntoViewIfNeeded();
          assert.equal(await host.locator('[data-sg-commit]').evaluate(node => { const box = node.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; }), true);
        }
        if (state === 'exchange' || state === 'lose') {
          await host.locator('[data-sg-select]').first().click();
          await host.locator('[data-sg-commit]').scrollIntoViewIfNeeded();
          assert.equal(await host.locator('[data-sg-commit]').evaluate(node => { const box = node.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; }), true);
        }
        await layout(host, `short-${state}-${viewport.width}`);
        await host.screenshot({ path: `${output}/short-${state}-${viewport.width}.png`, fullPage: true });
        await host.keyboard.press('Escape');
      }
    }
    fs.writeFileSync(`${output}/measurements.json`, JSON.stringify(measures, null, 2));
    await host.setViewportSize({ width: 390, height: 844 });
    await render(fixtures.turn);
    await host.locator('#coupExplainBtn').click();
    const disabled = await host.locator('[data-coup-claim="coup"]').boundingBox();
    await host.mouse.click(disabled.x + disabled.width / 2, disabled.y + disabled.height / 2);
    assert.match(await host.locator('dialog[open]').innerText(), /Need 7 💰 · you have 1/);
    await host.keyboard.press('Escape');
    await render(fixtures.exchange);
    await host.locator('[data-sg-select]').first().click();
    assert.equal(await host.locator('[data-sg-commit]').isDisabled(), true);
    await host.locator('[data-sg-select]').nth(1).click();
    assert.equal(await host.locator('[data-sg-commit]').isEnabled(), true);
    await host.locator('[data-sg-cancel]').click();
    assert.equal(await host.locator('#coupBoard [aria-pressed="true"]').count(), 0);
    await render(fixtures.lose);
    await host.locator('[data-sg-select]').first().click();
    assert.match(await host.locator('.coup-selection-count').innerText(), /1\/1/);
    await host.keyboard.press('Escape');
    await render(fixtures.challenge);
    const challenge = host.locator('[data-coup-response]').first();
    await challenge.dispatchEvent('pointerdown', { pointerId: 1, clientX: 20, clientY: 20 });
    await challenge.dispatchEvent('pointermove', { pointerId: 1, clientX: 20, clientY: 70 });
    await challenge.dispatchEvent('click');
    assert.equal(await host.locator('[data-sg-commit]').count(), 0, 'Scrolling does not select a challenge');
    await challenge.click();
    await host.locator('[data-sg-cancel]').click();
    assert.equal(await host.locator('[data-sg-commit]').count(), 0);
    await host.locator('[data-coup-player="alice"]').tap();
    assert.match(await host.locator('#coupTooltip').innerText(), /Alexandria the Explorer.*Coins.*Influence/);
    await host.waitForTimeout(3100);
    assert.equal(await host.locator('#coupTooltip').isVisible(), false);
    await host.locator('#coupHelpBtn').click();
    await host.locator('[data-obg-help-tab="first_turn"]').click();
    await host.locator('[data-obg-help-lang="zh"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /不要把自己的手牌当成唯一可用行动/);
    await host.locator('[data-obg-help-tab="responses"]').click();
    await host.locator('[data-obg-help-lang="en"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /Allow claim.*Allow action.*Allow block/);
    await host.keyboard.press('Escape');
    assert.deepEqual(await host.evaluate(() => coupCaptured.filter(entry => entry.event === 'game:action')), []);
    assert.deepEqual(errors, []);
    console.log('PASS: real tax/steal/block/exchange/challenge/loss/reconnect, stage-specific hints, waiting privacy, forced Coup and coin hints, targets/confirmation/cancel/Escape, touch scrolling, role count selection, full-name tooltips and bilingual Help/Explain, 320/390/1024/1440px');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
