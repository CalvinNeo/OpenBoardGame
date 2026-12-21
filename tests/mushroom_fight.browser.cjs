// Browser acceptance for 菇菌奋战 (Mushroom Fight).
//
// Needs a running server plus a Playwright installation:
//   ROOM_TEST_URL=http://127.0.0.1:8796 \
//   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright-core \
//   node tests/mushroom_fight.browser.cjs
//
// The first half drives a real four-player room (host + three bots) through a
// whole game. The second half injects fixture views and checks layout, Explain,
// touch and dialog behaviour at 1440 / 1024 / 390 / 320 px.
// Screenshots are written to tmp/mushroom_fight/ui (an ignored directory).
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8796';
const output = 'tmp/mushroom_fight/ui';
fs.mkdirSync(output, {recursive: true});

const FIXTURE = `
import json
from game.mushroom_fight import MushroomFightGame as G
from tests.test_mushroom_fight import make_players

YOU = "p0"

def build(count, seed, names):
    players = make_players(count)
    for index, name in enumerate(names):
        players[index]["name"] = name
        players[index]["is_bot"] = index > 0
    return G.init_game({"seed": seed}, players)

def apply(state, pid, move):
    payload = dict(move)
    payload.pop("delay_ms", None)
    payload.setdefault("turn", state["turn"])
    _, error = G.apply_action(state, pid, payload)
    assert error is None, (pid, payload, error)

def bot(state, pid):
    move = G.bot_move(state, pid)
    assert move is not None, (pid, state["stage"])
    apply(state, pid, move)

def my_setup(state):
    hand = state["players"][YOU]["hand"]
    apply(state, YOU, {"type": "setup", "personal": hand[0], "pool": hand[1]})

def my_place(state, token=None, pool=False):
    targets = G.get_public_view(state, YOU)["legal_targets"]
    assert targets, state["stage"]
    pool_targets = [slot for slot in targets if slot.startswith("pool:")]
    front_targets = [slot for slot in targets if slot.startswith("front:")]
    if pool:
        target = pool_targets[0]
    else:
        target = front_targets[0] if front_targets else pool_targets[0]
    tokens = state["players"][YOU]["tokens"]
    if token is None:
        token = "normal" if tokens["normal"] else "special"
    apply(state, YOU, {"type": "place", "target": target, "token": token})

def bots_until(state, predicate, limit=200):
    steps = 0
    while not predicate(state):
        steps += 1
        assert steps < limit, "fixture did not reach the target"
        pid = state["active_player"]
        assert pid and pid != YOU, (pid, state["stage"])
        bot(state, pid)

def ready_bots(state, kind):
    for pid in state["turn_order"]:
        if pid != YOU:
            apply(state, pid, {"type": kind})

views = {}
s = build(4, 7, ["You", "VeryLongUnbrokenGamerNameToCheckEveryContainer",
                  "名字很长的玩家验证手机布局不会重叠", "Mia"])
views["setup"] = G.get_public_view(s, YOU)
my_setup(s)
views["setup_wait"] = G.get_public_view(s, YOU)
for pid in s["turn_order"]:
    if pid != YOU:
        bot(s, pid)
assert s["stage"] == "placing" and s["active_player"] == YOU, (s["stage"], s["active_player"])
views["placing_me"] = G.get_public_view(s, YOU)

my_place(s, "normal")
assert s["active_player"] != YOU
views["placing_other"] = G.get_public_view(s, YOU)
bots_until(s, lambda st: st["active_player"] == YOU and st["placement"] == 1)
my_place(s, "normal")
bots_until(s, lambda st: st["active_player"] == YOU and st["placement"] == 2)
my_place(s, "normal")
bots_until(s, lambda st: st["active_player"] == YOU and st["placement"] == 3)
assert s["placement"] == 3 and s["active_player"] == YOU
assert any(slot.startswith("pool:") for slot in G.get_public_view(s, YOU)["legal_targets"])
views["placing_fourth"] = G.get_public_view(s, YOU)
views["spectator"] = G.get_public_view(s, "visitor")
my_place(s, "special", pool=True)
assert s["players"][YOU]["star"] is False
bots_until(s, lambda st: st["stage"] == "round_over")
views["round_over"] = G.get_public_view(s, YOU)

ready_bots(s, "next_round")
views["round_over_wait"] = G.get_public_view(s, YOU)
apply(s, YOU, {"type": "next_round"})
assert s["round"] == 2 and s["stage"] == "setup", (s["round"], s["stage"])

for round_no in (2, 3, 4):
    my_setup(s)
    for pid in s["turn_order"]:
        if pid != YOU:
            bot(s, pid)
    while s["stage"] == "placing":
        if s["active_player"] == YOU:
            my_place(s)
        else:
            bot(s, s["active_player"])
    assert s["stage"] == "round_over", s["stage"]
    if round_no == 4:
        views["round_over_last"] = G.get_public_view(s, YOU)
    ready_bots(s, "next_round")
    apply(s, YOU, {"type": "next_round"})

assert s["stage"] == "final_review", s["stage"]
views["final_review"] = G.get_public_view(s, YOU)
ready_bots(s, "confirm_end")
views["final_review_wait"] = G.get_public_view(s, YOU)
apply(s, YOU, {"type": "confirm_end"})
assert s["stage"] == "game_over" and s["game_over"]
views["game_over"] = G.get_public_view(s, YOU)

t = build(2, 21, ["You", "VeryLongUnbrokenGamerNameToCheckEveryContainer"])
my_setup(t)
bot(t, "p1")
assert t["stage"] == "placing" and t["active_player"] == YOU
views["two_players"] = G.get_public_view(t, YOU)
print(json.dumps(views))
`;
const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-W', 'ignore', '-c', FIXTURE], {encoding: 'utf8'}));

async function render(page, key) {
  await page.evaluate(({view, token}) => {
    // Live server updates must not overwrite an injected fixture mid-check.
    if (!window.mfightOriginalRender) {
      window.mfightOriginalRender = window.renderMushroomFightGameState;
      window.renderMushroomFightGameState = data => {
        if (data?.view?.fixture === window.mfightFixtureToken) window.mfightOriginalRender(data);
      };
    }
    window.mfightFixtureToken = token;
    window.mfightFixtureRevision = (window.mfightFixtureRevision || 0) + 1;
    lastGameStatePayload = {room_id: roomId, game_type: 'mushroom_fight',
      view: {...view, fixture: token, revision: window.mfightFixtureRevision}};
    window.renderMushroomFightGameState(lastGameStatePayload);
  }, {view: views[key], token: `${key}:${Date.now()}:${Math.random()}`});
}

async function bounds(page, label) {
  const result = await page.evaluate(() => {
    const roots = ['#mushroomFightPanel', '.game-panel > .panel-header',
      'dialog.obg-help-dialog[open]', 'dialog.obg-hint-dialog[open]'];
    const bad = [];
    for (const rootSelector of roots) {
      const root = document.querySelector(rootSelector);
      if (!root) continue;
      for (const el of [root, ...root.querySelectorAll('*')]) {
        // The room moves .room-controls-layer into the open modal dialog, so the
        // shared Room Control panel is not part of what this game must lay out.
        if (el.closest && el.closest('.room-controls-layer')) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const style = getComputedStyle(el);
        const name = `${rootSelector} :: ${el.id || el.className || el.tagName}`;
        if (r.left < -1 || r.right > innerWidth + 1) {
          bad.push(`${name} outside viewport ${Math.round(r.left)}..${Math.round(r.right)}`);
        }
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 1
            && !['hidden', 'auto', 'scroll', 'clip'].includes(style.overflowX)) {
          bad.push(`${name} scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
        }
      }
    }
    return {width: innerWidth, scroll: document.documentElement.scrollWidth, bad};
  });
  assert(result.scroll <= result.width, `${label}: page scrolls sideways ${JSON.stringify(result)}`);
  assert.deepEqual(result.bad, [], `${label}: container overflow`);
}

async function noOverlap(page, label, selectors) {
  const rects = await page.evaluate(list => list.map(selector => {
    const el = document.querySelector(selector);
    if (!el || el.hidden || !el.getBoundingClientRect().height) return null;
    const r = el.getBoundingClientRect();
    return {selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom};
  }), selectors);
  checkRects(label, rects.filter(Boolean));
}

async function noOverlapAll(page, label, selector) {
  const rects = await page.evaluate(sel => [...document.querySelectorAll(sel)].map((el, index) => {
    if (el.hidden || !el.getBoundingClientRect().height) return null;
    const r = el.getBoundingClientRect();
    return {selector: `${sel}#${index}`, left: r.left, top: r.top, right: r.right, bottom: r.bottom};
  }).filter(Boolean), selector);
  checkRects(label, rects);
}

function checkRects(label, visible) {
  for (let i = 0; i < visible.length; i += 1) {
    for (let j = i + 1; j < visible.length; j += 1) {
      const a = visible[i], b = visible[j];
      const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      assert.equal(overlap, false, `${label}: ${a.selector} overlaps ${b.selector}`);
    }
  }
}

// Room Control docks the game's Explain button into its own dock whenever the
// controls are collapsed or the viewport is narrow (designs/room_control.md), so
// only Hint and Help are always in the panel header and Explain must exist once.
async function headerCheck(page, label) {
  const info = await page.evaluate(() => {
    const header = document.querySelector('.game-panel > .panel-header');
    const rectOf = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (!r.width || !r.height || style.visibility === 'hidden' || style.display === 'none') return null;
      return {
        id: el.id, top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right),
        bottom: Math.round(r.bottom), inHeader: header.contains(el)
      };
    };
    const title = document.querySelector('.game-panel-title h2');
    const tr = title.getBoundingClientRect();
    return {
      hint: rectOf(document.getElementById('mushroomFightHintBtn')),
      help: rectOf(document.getElementById('mushroomFightHelpBtn')),
      reconnect: rectOf(document.getElementById('gameReconnectBtn')),
      explains: [...document.querySelectorAll('#mushroomFightExplainBtn')].map(rectOf).filter(Boolean),
      title: {
        left: Math.round(tr.left), right: Math.round(tr.right), top: Math.round(tr.top),
        bottom: Math.round(tr.bottom), text: title.textContent
      },
      width: innerWidth
    };
  });
  const sameRow = (a, b) => a.top < b.bottom - 1 && b.top < a.bottom - 1;
  assert(info.hint && info.help, `${label}: Hint and Help are visible`);
  assert(info.hint.inHeader && info.help.inHeader, `${label}: Hint and Help live in the panel header`);
  assert(info.hint.right <= info.help.left + 1, `${label}: Hint sits left of Help (${JSON.stringify(info)})`);
  assert(sameRow(info.hint, info.help), `${label}: Hint and Help share one line`);
  assert.equal(info.explains.length, 1, `${label}: exactly one Explain entry (${JSON.stringify(info.explains)})`);
  const explain = info.explains[0];
  if (explain.inHeader) {
    assert(info.help.right <= explain.left + 1, `${label}: Explain sits right of Help`);
    assert(sameRow(info.help, explain), `${label}: Explain shares the header line`);
    assert(explain.right <= info.width, `${label}: Explain fits the viewport`);
  }
  if (info.reconnect) {
    assert(info.reconnect.right <= info.width, `${label}: Reconnect fits the viewport`);
    assert(sameRow(info.reconnect, info.title), `${label}: Reconnect stays on the title line`);
    assert(sameRow(info.reconnect, info.help), `${label}: Reconnect and Help stay on one line`);
  }
  assert(info.title.left >= -1 && info.title.right <= info.width + 1, `${label}: title stays inside the viewport`);
}

async function statusVisible(page, label) {
  const covered = await page.evaluate(() => {
    const el = document.querySelector('.mfight-status');
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {covered: !el.contains(hit) && hit !== el, top: Math.round(r.top), hit: hit ? (hit.id || hit.className) : null};
  });
  assert.equal(covered.covered, false, `${label}: status row is covered (${JSON.stringify(covered)})`);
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

    // --- lazy loading -------------------------------------------------------
    assert.equal(await host.locator('#mushroomFightPanel').evaluate(e => e.children.length), 0);
    assert.equal(await host.locator('script[src*="games/mushroom_fight.js"]').count(), 0);
    assert.equal(await host.locator('link[href*="games/mushroom_fight.css"]').count(), 0);
    await host.evaluate(() => socket.emit('room:create', {name: 'Mushroom Fight QA', game_type: 'mushroom_fight'}));
    await host.waitForFunction(() => currentGameType === 'mushroom_fight' && isGameAssetsLoaded('mushroom_fight'));
    assert.equal(await host.locator('script[src*="games/mushroom_fight.js"]').count(), 1);
    assert.equal(await host.locator('link[href*="games/mushroom_fight.css"]').count(), 1);
    assert.match(await host.locator('.game-panel-title h2').textContent(), /菇菌奋战/);
    assert.equal(await host.locator('#mushroomFightPanel .mfight-root').count(), 1);

    // --- header actions, Hint before the game starts -------------------------
    await headerCheck(host, 'lobby @1440');
    const hintDialog = host.locator('dialog.obg-hint-dialog');
    await host.locator('#mushroomFightHintBtn').click();
    assert.match(await hintDialog.textContent(), /尚未开局|not started/);
    assert.match(await hintDialog.textContent(), /Room Controls/);
    await host.keyboard.press('Escape');
    assert.equal(await hintDialog.evaluate(element => element.open), false);
    assert.equal(await host.locator('#mushroomFightHintBtn').evaluate(element => element === document.activeElement), true);

    // --- Help: tabs, both languages, no semicolons, Escape -------------------
    const help = host.locator('[data-obg-help-game="mushroom_fight"]');
    await host.locator('#mushroomFightHelpBtn').click();
    await bounds(host, 'help @1440');
    assert.equal(await help.locator('[data-obg-help-tab]').count(), 7);
    const tabIds = ['__basic', 'setup', 'tokens', 'showdown', 'star', 'online', 'source'];
    for (const id of tabIds) assert.equal(await help.locator(`[data-obg-help-tab="${id}"]`).count(), 1, `tab ${id}`);
    await help.locator('[data-obg-help-tab="showdown"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(), /葫芦/);
    assert.equal(await help.locator('.mfight-help-table').count(), 1);
    await help.locator('[data-obg-help-lang="en"]').click();
    assert.match(await help.locator('.obg-help-content').textContent(), /Full House/);
    for (const id of tabIds) {
      await help.locator(`[data-obg-help-tab="${id}"]`).click();
      const text = await help.locator('.obg-help-content').textContent();
      assert.equal(text.includes(';'), false, `Help tab ${id} (en) has no semicolons`);
    }
    await help.locator('[data-obg-help-lang="zh"]').click();
    for (const id of tabIds) {
      await help.locator(`[data-obg-help-tab="${id}"]`).click();
      const text = await help.locator('.obg-help-content').textContent();
      assert.equal(/[;；]/.test(text), false, `Help tab ${id} (zh) has no semicolons`);
    }
    await host.keyboard.press('Escape');
    assert.equal(await help.evaluate(element => element.open), false);
    assert.equal(await host.locator('#mushroomFightHelpBtn').evaluate(element => element === document.activeElement), true);

    // --- real room: host + three bots ----------------------------------------
    // Room Controls can be collapsed (and were re-parented while Help was open),
    // so expand them before touching Start.
    await host.evaluate(() => setRoomControlsCollapsed(false));
    for (let i = 0; i < 3; i += 1) await host.evaluate(() => socket.emit('room:add_bot', {room_id: roomId}));
    await host.waitForFunction(() => currentRoomState.players.length === 4);
    await host.evaluate(() => socket.emit('room:ready', {room_id: roomId, ready: true}));
    await host.locator('#startBtn').waitFor({state: 'visible', timeout: 15000});
    await host.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await host.locator('#startBtn').click();
    await host.waitForFunction(() => lastGameStatePayload?.view.stage === 'setup');

    // --- setup: pick, confirm bar, Escape, blank-area cancel -------------------
    const handCards = host.locator('#mfightHandBlock button.mfight-card');
    assert.equal(await handCards.count(), 8);
    const confirmSetup = host.locator('[data-mfight-confirm-setup]');
    assert.equal(await confirmSetup.isDisabled(), true);
    await handCards.nth(0).click();
    assert.equal(await handCards.nth(0).getAttribute('class').then(v => v.includes('is-personal')), true);
    assert.equal(await confirmSetup.isDisabled(), true);
    await handCards.nth(3).click();
    assert.equal(await handCards.nth(3).getAttribute('class').then(v => v.includes('is-poolsel')), true);
    assert.equal(await confirmSetup.isDisabled(), false);
    assert.match(await host.locator('#mfightHandBlock .mfight-actionbar').textContent(), /\d \d \d \d \d \d/);
    await host.keyboard.press('Escape');
    assert.equal(await confirmSetup.isDisabled(), true);
    assert.equal(await host.locator('#mfightHandBlock .is-personal').count(), 0);
    await handCards.nth(1).click();
    await handCards.nth(2).click();
    assert.equal(await confirmSetup.isDisabled(), false);
    await host.locator('#mfightBanner').click({position: {x: 4, y: 4}});
    assert.equal(await confirmSetup.isDisabled(), true, 'tapping empty space clears the picks');
    await handCards.nth(0).click();
    await handCards.nth(1).click();
    await confirmSetup.click();
    await host.waitForFunction(() => lastGameStatePayload.view.players.find(player => player.is_you).submitted);
    assert.equal(await host.locator('#mfightHandBlock').isVisible(), false);

    // --- placing: token bar, in-place confirm layer, pool gating ---------------
    const waitMyTurn = () => host.waitForFunction(() => {
      const view = lastGameStatePayload?.view;
      return view && view.stage === 'placing' && view.active_player === playerId && view.legal_targets.length > 0;
    }, null, {timeout: 60000});
    await waitMyTurn();
    assert.equal(await host.locator('.mfight-tokenbar').isVisible(), true);
    assert.equal(await host.locator('#mfightPoolBlock .is-target').count(), 0, 'pool is closed before the fourth placement');
    const firstTarget = host.locator('#mfightPlayers button.mfight-card.is-target').first();
    await firstTarget.click();
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), true);
    assert.equal(await host.locator('[data-mfight-take]').evaluate(element => element === document.activeElement), true);
    assert.equal(await host.locator('[data-mfight-mask]').evaluate(mask => mask.parentElement.querySelector('.mfight-cardrow').inert), true);
    assert.equal(await host.locator('.mfight-card.is-pending').count(), 1);
    const pendingSlot = await host.locator('.mfight-card.is-pending').getAttribute('data-mfight-slot');
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), false);
    assert.equal(await host.locator(`button.mfight-card[data-mfight-slot="${pendingSlot}"]`).evaluate(element => element === document.activeElement), true);
    await firstTarget.click();
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), true);
    await host.locator('[data-mfight-cancel-take]').click();
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), false);
    await firstTarget.click();
    const maskBox = await host.locator('[data-mfight-mask]').boundingBox();
    await host.mouse.click(maskBox.x + 3, maskBox.y + 3);
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), false, 'tapping the layer outside its buttons cancels');

    // Hollow token, then confirm a placement for real.
    await host.locator('[data-mfight-token="special"]').click();
    assert.equal(await host.locator('[data-mfight-token="special"]').getAttribute('class').then(v => v.includes('is-on')), true);
    const beforeTurn = await host.evaluate(() => lastGameStatePayload.view.turn);
    await host.locator('#mfightPlayers button.mfight-card.is-target').first().click();
    assert.match(await host.locator('[data-mfight-mask]').textContent(), /镂空标记|hollow token/);
    await host.locator('[data-mfight-take]').click();
    await host.waitForFunction(turn => lastGameStatePayload.view.turn > turn, beforeTurn, {timeout: 30000});
    assert.equal(await host.locator('.mfight-claim--special').count(), 1);

    // Remaining placements of round 1: the fourth one may reach the pool.
    for (let index = 1; index < 4; index += 1) {
      await waitMyTurn();
      if (index < 3) assert.equal(await host.locator('#mfightPoolBlock .is-target').count(), 0);
      const turn = await host.evaluate(() => lastGameStatePayload.view.turn);
      const normal = host.locator('[data-mfight-token="normal"]');
      if (await normal.isEnabled()) await normal.click();
      let target = host.locator('#mfightPlayers button.mfight-card.is-target').first();
      if (index === 3) {
        assert.equal(await host.locator('[data-mfight-token="special"]').isDisabled(), true);
        const poolTarget = host.locator('#mfightPoolBlock button.mfight-card.is-target').first();
        if (await poolTarget.count()) {
          target = poolTarget;
          const hollow = host.locator('[data-mfight-token="special"]');
          if (await hollow.isEnabled()) await hollow.click();
        }
      }
      await target.click();
      await host.locator('[data-mfight-take]').click();
      await host.waitForFunction(t => lastGameStatePayload.view.turn > t, turn, {timeout: 30000});
    }

    // --- round-end pause ------------------------------------------------------
    await host.waitForFunction(() => lastGameStatePayload?.view.stage === 'round_over', null, {timeout: 60000});
    assert.equal(await host.locator('#mfightRoundPanel').isVisible(), true);
    assert.equal(await host.locator('#mfightRoundPanel .mfight-round-row').count(), 4);
    assert.equal(await host.locator('[data-mfight-next]').textContent(), 'Next Round');
    assert.equal(await host.locator('[data-mfight-next]').isDisabled(), false);
    await host.locator('[data-mfight-next]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.ready.includes(playerId));
    assert.equal(await host.locator('[data-mfight-next]').isDisabled(), true);
    if (await host.evaluate(() => lastGameStatePayload.view.stage === 'round_over')) {
      assert.equal(await host.locator('#mfightRoundPanel').isVisible(), true, 'the board stays on the round result while others confirm');
    }
    await host.waitForFunction(() => lastGameStatePayload.view.round === 2 && lastGameStatePayload.view.stage === 'setup', null, {timeout: 60000});
    assert.equal(await host.locator('#mfightHandBlock button.mfight-card').count(), 8);

    // --- reconnect ------------------------------------------------------------
    const credentials = await host.evaluate(() => ({room: roomId, pid: playerId}));
    await host.reload();
    await host.waitForFunction(() => isGameAssetsLoaded('mushroom_fight') && lastGameStatePayload?.view.round === 2);
    assert.deepEqual(await host.evaluate(() => ({room: roomId, pid: playerId})), credentials);
    assert.equal(await host.locator('#mfightHandBlock button.mfight-card').count(), 8);

    // --- rounds 2-4, final review, game over ----------------------------------
    for (let round = 2; round <= 4; round += 1) {
      await host.waitForFunction(() => {
        const view = lastGameStatePayload?.view;
        return view && view.stage === 'setup' && !view.players.find(player => player.is_you).submitted;
      }, null, {timeout: 60000});
      const cards = host.locator('#mfightHandBlock button.mfight-card');
      await cards.nth(0).click();
      await cards.nth(1).click();
      await host.locator('[data-mfight-confirm-setup]').click();
      await host.waitForFunction(() => lastGameStatePayload.view.stage === 'placing', null, {timeout: 60000});
      for (let index = 0; index < 4; index += 1) {
        await waitMyTurn();
        const turn = await host.evaluate(() => lastGameStatePayload.view.turn);
        const normal = host.locator('[data-mfight-token="normal"]');
        if (await normal.isEnabled()) await normal.click();
        else await host.locator('[data-mfight-token="special"]').click();
        let target = host.locator('#mfightPlayers button.mfight-card.is-target').first();
        if (index === 3) {
          const poolTarget = host.locator('#mfightPoolBlock button.mfight-card.is-target').first();
          if (await poolTarget.count()) target = poolTarget;
        }
        await target.click();
        await host.locator('[data-mfight-take]').click();
        await host.waitForFunction(t => lastGameStatePayload.view.turn > t, turn, {timeout: 30000});
      }
      await host.waitForFunction(() => lastGameStatePayload?.view.stage === 'round_over', null, {timeout: 60000});
      assert.equal(await host.locator('[data-mfight-next]').textContent(), round === 4 ? 'See Final Scores' : 'Next Round');
      await host.locator('[data-mfight-next]').click();
      if (round < 4) {
        await host.waitForFunction(r => lastGameStatePayload.view.round === r + 1, round, {timeout: 60000});
      }
    }
    await host.waitForFunction(() => lastGameStatePayload?.view.stage === 'final_review', null, {timeout: 60000});
    assert.equal(await host.locator('#mfightFinalPanel').isVisible(), true);
    assert.equal(await host.locator('#mfightFinalPanel tbody tr').count(), 4);
    assert.equal(await host.locator('#mfightFinalPanel tbody tr.is-winner').count() >= 1, true);
    assert.equal(await host.locator('#mfightFinalPanel thead th').count(), 6);
    assert.match(await host.locator('[data-mfight-confirm-end]').textContent(), /Confirm Result/);
    await host.locator('[data-mfight-confirm-end]').click();
    await host.waitForFunction(() => lastGameStatePayload.view.ready.includes(playerId));
    assert.equal(await host.locator('[data-mfight-confirm-end]').isDisabled(), true);
    await host.waitForFunction(() => lastGameStatePayload?.view.game_over === true, null, {timeout: 60000});
    assert.equal(await host.locator('#mfightFinalPanel').isVisible(), true, 'the final table stays on screen after the last confirmation');
    assert.match(await host.locator('#mfightFinalPanel .mfight-panel-foot').textContent(), /Game over|结束/);

    // --- fixture layout sweep at every required width --------------------------
    await host.evaluate(() => { window.mfightTestActions = []; window.sendAction = action => window.mfightTestActions.push(action); });
    const widths = [1440, 1024, 390, 320];
    const keys = ['setup', 'setup_wait', 'placing_me', 'placing_other', 'placing_fourth', 'round_over',
      'round_over_wait', 'round_over_last', 'final_review', 'final_review_wait', 'game_over', 'spectator', 'two_players'];
    const blocks = ['.mfight-status', '#mfightBanner', '#mfightHandBlock', '#mfightPoolBlock', '#mfightPlayers',
      '#mfightRoundPanel', '#mfightFinalPanel', '#mfightLogBox'];
    for (const width of widths) {
      await host.setViewportSize({width, height: 1000});
      for (const key of keys) {
        await render(host, key);
        await bounds(host, `${key}@${width}`);
        await noOverlap(host, `${key}@${width}`, blocks);
        await noOverlapAll(host, `${key}@${width}`, '#mfightPlayers .mfight-player');
        await headerCheck(host, `${key}@${width}`);
      }
      for (const key of ['setup', 'placing_me', 'placing_fourth', 'round_over', 'final_review']) {
        await render(host, key);
        await host.locator('#mushroomFightPanel').screenshot({path: `${output}/${key}-${width}.png`});
      }
    }

    // --- hidden information is not painted ------------------------------------
    await host.setViewportSize({width: 1440, height: 1050});
    await render(host, 'placing_me');
    const privacy = await host.evaluate(() => {
      const view = lastGameStatePayload.view;
      const rows = [...document.querySelectorAll('#mfightPlayers .mfight-player')];
      const wrong = [];
      view.players.forEach((player, playerIndex) => {
        player.front.forEach((slot, slotIndex) => {
          const card = rows[playerIndex].querySelectorAll('.mfight-front .mfight-card')[slotIndex];
          const face = card.classList.contains('mfight-card--face');
          const showsNumber = card.querySelector('.mfight-card-num') !== null;
          if (face !== (slot.card.number != null) || showsNumber !== (slot.card.number != null)) {
            wrong.push(`${player.name}#${slotIndex}`);
          }
        });
      });
      return wrong;
    });
    assert.deepEqual(privacy, [], 'a card is painted face up only when the view exposes its number');

    // --- Explain: describes the exact card and never sends an action ------------
    await host.evaluate(() => setRoomControlsCollapsed(true));
    assert.equal(await host.locator('#mushroomFightExplainBtn').isVisible(), true, 'Explain stays reachable with collapsed room controls');
    const explanation = host.locator('.obg-explain-dialog');
    await host.locator('#mushroomFightExplainBtn').click();
    assert.equal(await host.locator('#mushroomFightExplainBtn').getAttribute('aria-pressed'), 'true');
    assert.equal(await host.locator('#mushroomFightPanel .obg-has-explanation').count() > 10, true);
    const targetCard = host.locator('#mfightPlayers .mfight-player:not(.is-you) .mfight-front .mfight-card').nth(2);
    let box = await targetCard.boundingBox();
    await host.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await explanation.evaluate(element => element.open), true);
    const cardText = await explanation.textContent();
    assert.match(cardText, /前排的第 3 张牌/);
    assert.match(cardText, /只可能是 \d 到 \d|只能是 \d|已经翻开，数字是 \d/);
    assert.match(cardText, /现在轮到你|已经用/);
    assert.equal(await host.locator('#mushroomFightExplainBtn').getAttribute('aria-pressed'), 'false');
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), false, 'Explain never opens the confirm layer');
    await host.keyboard.press('Escape');
    assert.equal(await explanation.evaluate(element => element.open), false);

    // A disabled control stays explainable.
    await render(host, 'placing_fourth');
    const disabledToken = host.locator('[data-mfight-token="normal"]');
    assert.equal(await disabledToken.isDisabled(), true);
    await host.locator('#mushroomFightExplainBtn').click();
    box = await disabledToken.boundingBox();
    await host.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await explanation.evaluate(element => element.open), true);
    assert.match(await explanation.textContent(), /普通蘑菇标记/);
    assert.equal(await host.locator('[data-mfight-token="normal"]').getAttribute('class').then(v => v.includes('is-on')), false);
    await host.keyboard.press('Escape');

    // A hand card is explained without being picked.
    await render(host, 'setup');
    await host.locator('#mushroomFightExplainBtn').click();
    const handCard = host.locator('#mfightHandBlock button.mfight-card').nth(1);
    box = await handCard.boundingBox();
    await host.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.match(await explanation.textContent(), /起始牌里的一张/);
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('#mfightHandBlock .is-personal').count(), 0);
    assert.deepEqual(await host.evaluate(() => window.mfightTestActions), [], 'Explain sends no actions');

    // --- tooltips on non-interactive icons ------------------------------------
    await render(host, 'placing_me');
    const score = host.locator('#mfightPlayers .mfight-score').first();
    await score.click();
    assert.equal(await host.locator('.mfight-tip').isVisible(), true);
    await host.waitForFunction(() => {
      const tip = document.querySelector('.mfight-tip');
      return !tip || tip.hidden;
    }, null, {timeout: 6000});

    // --- English panel follows the Help language and still fits ---------------
    await host.setViewportSize({width: 320, height: 900});
    await render(host, 'placing_me');
    await host.evaluate(() => { setRoomControlsCollapsed(true); window.scrollTo(0, 0); });
    await host.locator('#mushroomFightHelpBtn').click();
    await help.locator('[data-obg-help-lang="en"]').click();
    await host.keyboard.press('Escape');
    await host.waitForFunction(() => document.getElementById('mushroomFightPanel')?.textContent.includes('Public pool'));
    await bounds(host, 'placing_me en @320');
    await statusVisible(host, 'placing_me en @320');
    await host.screenshot({path: `${output}/viewport-en-320.png`});
    await host.locator('#mushroomFightHelpBtn').click();
    await help.locator('[data-obg-help-lang="zh"]').click();
    await host.keyboard.press('Escape');
    await host.waitForFunction(() => document.getElementById('mushroomFightPanel')?.textContent.includes('公共区'));

    // --- phones: status row, touch confirm layer, dialogs -----------------------
    for (const width of [390, 320]) {
      await host.setViewportSize({width, height: 900});
      await render(host, 'placing_me');
      await host.evaluate(() => { setRoomControlsCollapsed(true); window.scrollTo(0, 0); });
      await statusVisible(host, `placing_me@${width}`);
      await host.screenshot({path: `${output}/viewport-${width}.png`});
    }
    await host.setViewportSize({width: 390, height: 900});
    await render(host, 'placing_me');
    const touchTarget = host.locator('#mfightPlayers button.mfight-card.is-target').first();
    box = await touchTarget.boundingBox();
    await host.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), true);
    await bounds(host, 'confirm layer @390');
    await noOverlap(host, 'confirm layer @390', ['[data-mfight-take]', '[data-mfight-cancel-take]']);
    await host.locator('#mushroomFightPanel').screenshot({path: `${output}/confirm-390.png`});
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('[data-mfight-mask]').isVisible(), false);

    await host.setViewportSize({width: 320, height: 900});
    await render(host, 'placing_me');
    await bounds(host, 'placing_me @320 collapsed');
    await host.locator('#mushroomFightHelpBtn').click();
    await bounds(host, 'help @320');
    for (const id of ['setup', 'tokens', 'showdown']) {
      await help.locator(`[data-obg-help-tab="${id}"]`).click();
      await bounds(host, `help ${id} @320`);
    }
    await help.screenshot({path: `${output}/help-320.png`});
    await host.keyboard.press('Escape');
    await host.locator('#mushroomFightHintBtn').click();
    await bounds(host, 'hint @320');
    await hintDialog.screenshot({path: `${output}/hint-320.png`});
    await host.keyboard.press('Escape');

    assert.deepEqual(errors, [], 'no page errors');
    console.log('MUSHROOM_FIGHT_UI_OK', JSON.stringify({widths, views: keys.length, screenshots: output}));
  } finally {
    for (const context of contexts) await context.close();
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
