// Browser acceptance for the Gold Rush board UI (DEV_GUIDE.md UI Acceptance Gate).
// Needs a running server (ROOM_TEST_URL, default http://127.0.0.1:8766) and
// PLAYWRIGHT_MODULE pointing at playwright / playwright-core.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = 'tmp/gold-rush-ui';
const widths = [320, 390, 1024, 1440];
const states = [
  'opening', 'invest', 'waiting', 'waiting_empty_hand', 'placing', 'classic', 'classic_waiting',
  'opening_6', 'placing_6', 'final_review', 'final_review_waiting', 'game_over', 'spectator',
  'final_review_6', 'game_over_6',
];
const reviewStates = ['final_review', 'final_review_waiting', 'game_over', 'spectator', 'final_review_6', 'game_over_6'];

const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import copy
import json
from game.gold_rush import GoldRushGame as Game

PLAYERS = [
    {"player_id": "alice", "name": "Alexandria the Prospector", "seat": 0},
    {"player_id": "bob", "name": "Benedict", "seat": 1},
]
SIX = PLAYERS + [
    {"player_id": "carol", "name": "Charlotte \\u6295\\u91d1\\u8005", "seat": 2},
    {"player_id": "dave", "name": "Dominic", "seat": 3},
    {"player_id": "erin", "name": "Eleanor the Bold", "seat": 4},
    {"player_id": "frank", "name": "Fitzgerald", "seat": 5},
]


def act(state, actor, action):
    events, error = Game.apply_action(state, actor, action)
    assert not error, (action, error)
    return events


def seeded(mode, members):
    state = Game.init_game({"mode": mode}, members)
    mine_count = len(state["mines"])
    deck = []
    for index in range(14):
        deck.append({"type": "miner", "mine_id": index % mine_count})
        deck.append({"type": "gold", "value": index % 7})
    state["deck"] = deck
    return state


def fill_mine(mine, values, tokens, miners):
    mine["gold"] = [{"type": "gold", "value": value} for value in values]
    mine["tokens"] = dict(tokens)
    mine["miners"] = [{"type": "miner", "mine_id": mine["id"]} for _ in range(miners)]


def set_hands(state, hands):
    for pid, hand in hands.items():
        state["players"][pid]["hand"] = [dict(card) for card in hand]


def two_player_board(state):
    fill_mine(state["mines"][0], (6, 5, 4, 1), {"alice": 1, "bob": 1}, 2)
    fill_mine(state["mines"][1], (2,), {}, 1)
    fill_mine(state["mines"][2], (3, 3), {"bob": 2}, 3)
    state["players"]["alice"]["tokens_available"] = 2
    state["players"]["bob"]["tokens_available"] = 1


def six_player_board(state):
    fill_mine(state["mines"][0], (6, 5, 4, 1, 0, 2), {"bob": 3, "alice": 1}, 4)
    fill_mine(state["mines"][1], (2, 1, 1), {"alice": 2, "bob": 1}, 3)
    fill_mine(state["mines"][2], (5, 4, 3, 2), {"bob": 2, "carol": 2}, 2)
    fill_mine(state["mines"][3], (1,), {"dave": 1}, 1)
    fill_mine(state["mines"][4], (), {}, 0)
    for pid, used in {"alice": 3, "bob": 6, "carol": 2, "dave": 1, "erin": 0, "frank": 0}.items():
        state["players"][pid]["tokens_available"] = max(0, 3 - used)


def drive_to_review(members, setup):
    state = seeded("hand", members)
    setup(state)
    state["deck"] = []
    ids = list(state["players"].keys())
    for index, pid in enumerate(ids):
        state["players"][pid]["hand"] = [
            {"type": "miner", "mine_id": index % len(state["mines"])},
            {"type": "gold", "value": (index + 1) % 7},
        ]
    for _ in range(300):
        if state["phase"] == "final_review":
            break
        moved = False
        for pid in ids:
            action = Game.bot_move(state, pid)
            if action:
                act(state, pid, action)
                moved = True
                break
        assert moved, "fixture game stalled"
    assert state["phase"] == "final_review", state["phase"]
    return state


result = {}

state = seeded("hand", PLAYERS)
two_player_board(state)
set_hands(state, {
    "alice": [{"type": "miner", "mine_id": 0}, {"type": "gold", "value": 4}, {"type": "miner", "mine_id": 1}],
    "bob": [{"type": "gold", "value": 2}, {"type": "miner", "mine_id": 2}],
})
result["opening"] = Game.get_public_view(state, "alice")
act(state, "alice", {"type": "play_card", "hand_index": 0})
result["invest"] = Game.get_public_view(state, "alice")
act(state, "alice", {"type": "invest", "invest": True})
result["waiting"] = Game.get_public_view(state, "alice")
act(state, "bob", {"type": "play_card", "hand_index": 0})
act(state, "bob", {"type": "place_gold", "mine_id": 2})
empty_hand = copy.deepcopy(state)
empty_hand["current_turn"] = "bob"
empty_hand["players"]["alice"]["hand"] = []
result["waiting_empty_hand"] = Game.get_public_view(empty_hand, "alice")
fill_mine(state["mines"][0], (3, 1, 0, 2, 4, 5), {"alice": 1, "bob": 1}, 3)
fill_mine(state["mines"][1], (6, 5, 1, 2, 0), {"bob": 2}, 3)
state["mines"][2]["tokens"] = {"alice": 1}
state["players"]["alice"]["tokens_available"] = 1
state["players"]["bob"]["tokens_available"] = 0
gold_index = next(i for i, card in enumerate(state["players"]["alice"]["hand"]) if card["type"] == "gold")
act(state, "alice", {"type": "play_card", "hand_index": gold_index})
result["placing"] = Game.get_public_view(state, "alice")

classic = seeded("classic", PLAYERS)
two_player_board(classic)
classic["deck"][-1] = {"type": "miner", "mine_id": 1}
result["classic"] = Game.get_public_view(classic, "alice")
act(classic, "alice", {"type": "draw_card"})
act(classic, "alice", {"type": "invest", "invest": False})
result["classic_waiting"] = Game.get_public_view(classic, "alice")

six = seeded("hand", SIX)
six_player_board(six)
set_hands(six, {
    "alice": [
        {"type": "miner", "mine_id": 0}, {"type": "gold", "value": 4}, {"type": "miner", "mine_id": 3},
        {"type": "gold", "value": 0}, {"type": "miner", "mine_id": 4}, {"type": "gold", "value": 6},
    ],
})
result["opening_6"] = Game.get_public_view(six, "alice")
six["phase"] = "awaiting_gold_placement"
six["pending_card"] = {"type": "gold", "value": 4}
result["placing_6"] = Game.get_public_view(six, "alice")

end_state = drive_to_review(PLAYERS, two_player_board)
result["final_review"] = Game.get_public_view(end_state, "alice")
act(end_state, "alice", {"type": "confirm_end"})
result["final_review_waiting"] = Game.get_public_view(end_state, "alice")
act(end_state, "bob", {"type": "confirm_end"})
result["game_over"] = Game.get_public_view(end_state, "alice")
result["spectator"] = Game.get_public_view(end_state, "spectator")

end_six = drive_to_review(SIX, six_player_board)
result["final_review_6"] = Game.get_public_view(end_six, "alice")
for pid in list(end_six["players"].keys()):
    act(end_six, pid, {"type": "confirm_end"})
result["game_over_6"] = Game.get_public_view(end_six, "alice")

print(json.dumps(result))
`], { encoding: 'utf8' }));

async function openClient(browser, viewport, touch, errors) {
  const context = await browser.newContext({ viewport, hasTouch: touch });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error' && !/fonts\.googleapis|ERR_FAILED|ERR_ABORTED/.test(text)) errors.push('console: ' + text);
  });
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  return { context, page };
}

async function layout(page, label) {
  const issues = await page.evaluate(() => {
    const bad = [];
    const describe = (node) => {
      const id = node.id ? '#' + node.id : '';
      const cls = typeof node.className === 'string' && node.className
        ? '.' + node.className.trim().split(/\s+/).join('.')
        : '';
      return node.tagName.toLowerCase() + id + cls;
    };
    const visibleBox = (node) => {
      if (node.closest('.hidden, [hidden], dialog:not([open]), .gold-rush-tooltip')) return null;
      const box = node.getBoundingClientRect();
      return box.width && box.height ? box : null;
    };
    const nodes = [...document.querySelectorAll('#goldRushPanel *, #goldRushHeaderActions *, dialog[open] *')];
    for (const node of nodes) {
      const box = visibleBox(node);
      if (!box) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`viewport: ${describe(node)}`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2
        && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) {
        bad.push(`overflow: ${describe(node)}`);
      }
    }
    const containers = [
      '.gold-rush-status', '.gold-rush-activity', '.gold-rush-mines', '.gold-rush-hand', '.gold-rush-players',
      '.gold-rush-decision', '.gold-rush-review-head', '.gold-rush-review-foot', '.gold-rush-review-totals',
      '.gold-rush-mine-head', '.gold-rush-mine-mid', '.gold-rush-mine-tokens', '.gold-rush-mine-gold',
      '.gold-rush-confirm-actions', '.gold-rush-breakdown-head', '#goldRushHeaderActions',
    ];
    for (const selector of containers) {
      for (const container of document.querySelectorAll(selector)) {
        if (container.closest('.hidden, [hidden], dialog:not([open])')) continue;
        const boxes = [...container.children]
          .filter((node) => getComputedStyle(node).position !== 'absolute')
          .map((node) => visibleBox(node))
          .filter(Boolean);
        for (let first = 0; first < boxes.length; first += 1) {
          for (let second = first + 1; second < boxes.length; second += 1) {
            const a = boxes[first];
            const b = boxes[second];
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2
              && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) {
              bad.push(`overlap: ${selector}`);
            }
          }
        }
      }
    }
    // Nothing may spill out of a mine card or a hand card.
    for (const card of document.querySelectorAll('.gold-rush-mine, .gold-rush-card')) {
      const outer = card.getBoundingClientRect();
      for (const child of card.children) {
        const inner = visibleBox(child);
        if (!inner) continue;
        if (inner.left < outer.left - 1 || inner.right > outer.right + 1 || inner.bottom > outer.bottom + 1) {
          bad.push(`spill: ${describe(child)} in ${describe(card)}`);
        }
      }
    }
    // Reconnect, Hint and Help share one header row. The shared shell may dock
    // the Explain button into the Room Control bar, which is not a wrap.
    const header = document.querySelector('.game-panel > .panel-header');
    const docked = document.getElementById('mobileExplainSlot');
    const headerIds = ['gameReconnectBtn', 'goldRushHintBtn', 'goldRushHelpBtn', 'goldRushExplainBtn'];
    const centers = [];
    for (const id of headerIds) {
      const node = document.getElementById(id);
      if (!node) {
        bad.push('header missing: ' + id);
        continue;
      }
      const inHeader = header.contains(node);
      if (id === 'goldRushExplainBtn' && !inHeader && docked?.contains(node)) continue;
      if (!inHeader) bad.push('header missing: ' + id);
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) {
        bad.push('header hidden: ' + id);
        continue;
      }
      centers.push({ id, mid: box.top + box.height / 2 });
    }
    for (const entry of centers.slice(1)) {
      if (Math.abs(entry.mid - centers[0].mid) > 3) bad.push('Help/Reconnect wrapping: ' + entry.id);
    }
    // The board is the game itself, not another framed box.
    const board = document.querySelector('.gold-rush-board');
    if (board) {
      const style = getComputedStyle(board);
      if (style.borderTopWidth !== '0px' || style.backgroundColor !== 'rgba(0, 0, 0, 0)') bad.push('nested board frame');
    }
    const text = document.getElementById('goldRushPanel')?.innerText || '';
    if (/\bP[1-6]\b/.test(text)) bad.push('P1/P2 seat labels');
    if (/🫏/.test(document.body.innerText)) bad.push('unsupported emoji');
    return { scroll: document.documentElement.scrollWidth > innerWidth, bad };
  });
  if (issues.scroll || issues.bad.length) {
    await page.screenshot({ path: `${output}/failure-${label}.png`, fullPage: true });
  }
  assert.deepEqual(issues, { scroll: false, bad: [] }, label);
}

async function checkMaskFit(page, label) {
  const spill = await page.evaluate(() => {
    const bad = [];
    for (const mask of document.querySelectorAll('.gold-rush-confirm')) {
      if (mask.closest('.hidden, dialog:not([open])')) continue;
      const outer = mask.getBoundingClientRect();
      for (const child of mask.querySelectorAll('p, button')) {
        const inner = child.getBoundingClientRect();
        if (!inner.width || !inner.height) continue;
        if (inner.left < outer.left - 1 || inner.right > outer.right + 1
          || inner.top < outer.top - 1 || inner.bottom > outer.bottom + 1) {
          bad.push(`${child.tagName.toLowerCase()}: ${child.textContent}`);
        }
      }
    }
    return bad;
  });
  assert.deepEqual(spill, [], label);
}

async function checkState(page, state, view, width) {
  const panel = page.locator('#goldRushPanel');
  assert.equal(await panel.locator('.gold-rush-mine').count(), view.mines.length, `${state}: mine count`);
  assert.equal(await panel.locator('.gold-rush-player').count(), view.players.length, `${state}: player chips`);
  const me = view.players.find((player) => player.player_id === view.you);
  const handRow = panel.locator('#goldRushHandRow');
  const decision = panel.locator('#goldRushDecision');
  if (view.mode === 'hand') {
    assert.equal(await handRow.isVisible(), true, `${state}: hand row`);
    const cards = me && Array.isArray(me.hand) ? me.hand.length : 0;
    assert.equal(await panel.locator('.gold-rush-card').count(), cards, `${state}: hand size`);
  } else {
    assert.equal(await handRow.isVisible(), false, `${state}: classic mode hides the hand`);
  }
  if (view.mines.length) {
    const full = view.mines.filter((mine) => mine.gold_count >= view.max_gold_cards).length;
    assert.equal(await panel.locator('.gold-rush-mine.is-full').count(), full, `${state}: full mines`);
    assert.equal(await panel.locator('.gold-rush-slot').count(), view.mines.length * view.max_gold_cards, `${state}: gold slots`);
  }
  assert.equal(await page.locator('#goldRushPanel, #goldRushReview').getByRole('button', { name: /clear/i }).count(), 0,
    `${state}: no Clear Selection button`);

  if (state === 'opening' || state === 'opening_6') {
    assert.equal(await decision.isVisible(), false, `${state}: no dedicated ACTION area`);
    assert.match(await panel.locator('#goldRushPrompt').innerText(), /Your turn: play a card/);
    assert.equal(await panel.locator('.gold-rush-card:disabled').count(), 0, `${state}: cards playable`);
  }
  if (state === 'invest') {
    assert.equal(await decision.isVisible(), true);
    assert.deepEqual((await decision.getByRole('button').allInnerTexts()).sort(), ['Invest', 'Skip']);
    assert.equal(await panel.locator('.gold-rush-mine.is-target').count(), 1, 'pending mine highlighted');
  }
  if (state === 'waiting') {
    assert.equal(await decision.isVisible(), false);
    assert.match(await panel.locator('#goldRushPrompt').innerText(), /Waiting for Benedict/);
    assert.ok(await panel.locator('.gold-rush-card:disabled').count() > 0, 'cards disabled off-turn');
  }
  if (state === 'waiting_empty_hand') {
    assert.match(await handRow.innerText(), /No cards in hand/);
  }
  if (state === 'classic') {
    assert.deepEqual(await decision.getByRole('button').allInnerTexts(), ['Draw card']);
  }
  if (state === 'classic_waiting') {
    assert.equal(await decision.isVisible(), false);
    assert.match(await panel.locator('#goldRushPrompt').innerText(), /Waiting for Benedict/);
  }
  if (state === 'placing' || state === 'placing_6') {
    const placeable = view.mines.filter((mine) => mine.gold_count < view.max_gold_cards).length;
    assert.equal(await panel.locator('.gold-rush-mine.is-placeable').count(), placeable, `${state}: placeable mines`);
    assert.equal(await decision.isVisible(), false, `${state}: placement happens on the mine itself`);
  }
  if (state === 'placing') {
    assert.equal(await panel.locator('.gold-rush-flag.flag-danger').count(), 1);
    assert.equal(await panel.locator('.gold-rush-flag.flag-safe').count(), 1);
  }
  if (state === 'placing_6') {
    for (const flag of ['flag-safe', 'flag-danger', 'flag-tied', 'flag-neutral']) {
      assert.equal(await panel.locator(`.gold-rush-flag.${flag}`).count(), 1, flag);
    }
  }

  if (reviewStates.includes(state)) {
    const review = page.locator('#goldRushReview');
    assert.equal(await review.isVisible(), true, `${state}: review opens`);
    assert.equal(await review.locator('.gold-rush-review-totals li').count(), view.players.length, `${state}: totals`);
    assert.equal(await review.locator('.gold-rush-breakdown-mine').count(), view.mines.length, `${state}: breakdown`);
    const foot = review.locator('#goldRushReviewFoot');
    const footBox = await foot.boundingBox();
    assert.ok(footBox.y + footBox.height <= (width < 700 ? 844 : 900), `${state}: confirmation stays visible`);
    const footText = await foot.innerText();
    if (state === 'final_review' || state === 'final_review_6') {
      assert.match(footText, new RegExp(`Confirmed 0/${view.players.length}`));
      assert.deepEqual(await foot.getByRole('button').allInnerTexts(), ['Confirm results']);
      assert.equal(await review.getByRole('button', { name: 'Play Again' }).count(), 0);
    } else if (state === 'final_review_waiting') {
      assert.match(footText, /Confirmed 1\/2/);
      assert.match(footText, /You confirmed\. Waiting for the table/);
      assert.equal(await review.getByRole('button', { name: 'Play Again' }).count(), 0);
    } else {
      assert.match(footText, /All results confirmed/);
      assert.ok((await review.getByRole('button', { name: 'Play Again' }).count()) >= 1);
    }
  }

  if (width < 700) {
    const order = await page.evaluate(() => {
      const top = (selector) => {
        const node = document.querySelector(selector);
        if (!node || node.closest('.hidden')) return null;
        const box = node.getBoundingClientRect();
        return box.height ? box.top : null;
      };
      return {
        decision: top('#goldRushDecision'),
        hand: top('#goldRushHandRow'),
        mines: top('#goldRushMines'),
        players: top('#goldRushPlayers'),
      };
    });
    assert.ok(order.mines !== null, `${state}: mines visible`);
    if (order.decision !== null) assert.ok(order.decision <= order.mines, `${state}: decision above the mines`);
    if (order.hand !== null) assert.ok(order.hand <= order.mines, `${state}: hand above the mines`);
    if (order.players !== null) assert.ok(order.players >= order.mines, `${state}: players below the mines`);
  } else if (width >= 1100) {
    const sides = await page.evaluate(() => ({
      mines: document.querySelector('#goldRushMines').getBoundingClientRect(),
      side: document.querySelector('.gold-rush-side').getBoundingClientRect(),
    }));
    assert.ok(sides.mines.right <= sides.side.left + 2, `${state}: mines and side column do not overlap`);
  }
}

async function interactionSuite(page, room, touch) {
  const tag = touch ? 'phone' : 'desktop';
  const shot = (name) => page.screenshot({ path: `${output}/${name}-${tag}.png` });
  const render = (view) => page.evaluate(({ room, view }) => {
    clearGoldRushState();
    renderGoldRushGameState({ room_id: room, game_type: 'gold_rush', view });
  }, { room, view });
  const softRender = (view) => page.evaluate(({ room, view }) => {
    renderGoldRushGameState({ room_id: room, game_type: 'gold_rush', view });
  }, { room, view });
  const captured = () => page.evaluate(() => window.__grCaptured.slice());
  const resetCaptured = () => page.evaluate(() => { window.__grCaptured.length = 0; });
  const press = async (locator) => {
    if (touch) await locator.tap();
    else await locator.click();
  };
  const pressPoint = async (box) => {
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  await page.evaluate(() => {
    window.__grCaptured = [];
    socket.emit = (event, payload) => {
      if (event === 'game:action') window.__grCaptured.push(payload.action);
    };
  });
  await page.evaluate(() => window.obgHelpSetLang('en'));

  // 1. Hand cards confirm in place: select -> mask with Play / Cancel.
  await render(fixtures.opening);
  await resetCaptured();
  assert.equal(await page.locator('.gold-rush-confirm').count(), 0);
  await press(page.locator('#goldRushHand .gold-rush-card').first());
  const cardOverlay = page.locator('#goldRushHand .gold-rush-card-wrap .gold-rush-confirm').first();
  assert.equal(await cardOverlay.isVisible(), true, 'confirm mask appears on the selected card');
  const cardBox = await page.locator('#goldRushHand .gold-rush-card').first().boundingBox();
  const maskBox = await cardOverlay.boundingBox();
  assert.ok(maskBox.width >= cardBox.width - 2 && maskBox.height >= cardBox.height - 2, 'mask covers the card');
  assert.deepEqual(await cardOverlay.locator('button').allInnerTexts(), ['Play', 'Cancel']);
  await checkMaskFit(page, 'card mask content stays inside the card');
  await shot('mask-card');
  await press(cardOverlay.getByRole('button', { name: 'Play' }));
  assert.deepEqual(await captured(), [{ type: 'play_card', hand_index: 0 }]);
  assert.equal(await page.locator('.gold-rush-confirm').count(), 0, 'mask closes after playing');

  // 2. Clicking empty space (or Escape) cancels the selection; there is no Clear button.
  await render(fixtures.opening);
  await resetCaptured();
  await press(page.locator('#goldRushHand .gold-rush-card').first());
  assert.equal(await page.locator('.gold-rush-confirm').count(), 1);
  await page.locator('#goldRushStatus').click({ position: { x: 2, y: 2 } });
  assert.equal(await page.locator('.gold-rush-confirm').count(), 0, 'empty-space click cancels');
  await press(page.locator('#goldRushHand .gold-rush-card').first());
  assert.equal(await page.locator('.gold-rush-confirm').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.gold-rush-confirm').count(), 0, 'Escape cancels');
  assert.deepEqual(await captured(), []);

  // 3. Gold placement confirms on the mine itself.
  await render(fixtures.placing);
  await resetCaptured();
  const placeable = page.locator('.gold-rush-mine.is-placeable');
  assert.equal(await placeable.count(), 2);
  await press(placeable.first());
  const mineOverlay = page.locator('.gold-rush-mine-wrap .gold-rush-confirm');
  assert.equal(await mineOverlay.count(), 1);
  assert.match(await mineOverlay.locator('p').innerText(), /Place 💰4 in/);
  await checkMaskFit(page, 'mine mask content stays inside the mine');
  await shot('mask-mine');
  await press(mineOverlay.getByRole('button', { name: 'Place here' }));
  const placed = await captured();
  assert.equal(placed.length, 1);
  assert.equal(placed[0].type, 'place_gold');
  assert.equal(typeof placed[0].mine_id, 'number');

  // 4. A scroll drag never selects a card; a tap does.
  await render(fixtures.opening);
  await resetCaptured();
  await page.evaluate(() => {
    const card = document.querySelector('#goldRushHand .gold-rush-card');
    const box = card.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const fire = (target, type, clientX, clientY) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX, clientY,
    }));
    fire(card, 'pointerdown', x, y);
    fire(document, 'pointermove', x, y - 40);
    fire(document, 'pointerup', x, y - 40);
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y - 40 }));
  });
  assert.equal(await page.locator('.gold-rush-confirm').count(), 0, 'a drag never selects a card');
  assert.deepEqual(await captured(), []);
  await page.waitForTimeout(300); // the drag suppression window must be over
  await press(page.locator('#goldRushHand .gold-rush-card').first());
  assert.equal(await page.locator('.gold-rush-confirm').count(), 1, 'a tap selects');

  // 5. Tooltips: hover on desktop, tap + 3s auto-hide on touch, never on interactive controls.
  await render(fixtures.opening);
  const tooltip = page.locator('#goldRushTooltip');
  if (!touch) {
    await page.locator('.gold-rush-chip[data-gold-rush-tip="deck"]').hover();
    assert.equal(await tooltip.isVisible(), true, 'hover shows a tip');
    assert.match(await tooltip.innerText(), /deck|牌库/i);
    await shot('tooltip');
    await page.mouse.move(2, 2);
    assert.equal(await tooltip.isVisible(), false, 'tip hides when the pointer leaves');
    await page.locator('#goldRushHand .gold-rush-card').first().hover();
    assert.equal(await tooltip.isVisible(), false, 'interactive controls do not get tips');
  } else {
    await page.locator('.gold-rush-chip[data-gold-rush-tip="tokens"]').tap();
    assert.equal(await tooltip.isVisible(), true, 'tap shows a tip');
    const first = await tooltip.innerText();
    await page.locator('.gold-rush-chip[data-gold-rush-tip="deck"]').tap();
    const second = await tooltip.innerText();
    assert.notEqual(first, second, 'consecutive taps show the latest tip');
    await shot('tooltip');
    await page.waitForTimeout(3200);
    assert.equal(await tooltip.isVisible(), false, 'tip auto-hides after 3 seconds');
    await page.locator('#goldRushHand .gold-rush-card').first().tap();
    assert.equal(await tooltip.isVisible(), false, 'interactive controls do not get tips');
  }

  // 6. Explain: disabled controls stay explainable, actions never fire, Escape exits.
  await render(fixtures.waiting);
  await resetCaptured();
  const explainBtn = page.locator('#goldRushExplainBtn');
  const explaining = () => page.evaluate(() => document.body.classList.contains('obg-explaining'));
  await explainBtn.click();
  assert.equal(await explaining(), true);
  assert.equal(await explainBtn.getAttribute('aria-pressed'), 'true');
  assert.ok(await page.locator('#goldRushPanel .obg-has-explanation').count() > 0, 'targets are highlighted');
  const disabledCard = page.locator('#goldRushHand .gold-rush-card:disabled').first();
  assert.equal(await disabledCard.count(), 1, 'off-turn cards are disabled');
  await pressPoint(await disabledCard.boundingBox());
  const explainDialog = page.locator('dialog.obg-explain-dialog');
  assert.equal(await explainDialog.isVisible(), true, 'disabled card explains');
  assert.match(await explainDialog.innerText(), /Miner|Gold|矿工|黄金/);
  await shot('explain');
  assert.equal(await explaining(), false, 'explain mode exits after showing an explanation');
  assert.deepEqual(await captured(), [], 'explaining never triggers the control');
  assert.equal(await page.locator('.gold-rush-confirm').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await explainDialog.isVisible(), false, 'Escape closes the explanation');
  await explainBtn.click();
  assert.equal(await explaining(), true);
  await page.keyboard.press('Escape');
  assert.equal(await explaining(), false, 'Escape exits explain mode');
  await render(fixtures.opening);
  await explainBtn.click();
  await press(page.locator('.gold-rush-mine').first());
  assert.equal(await explainDialog.isVisible(), true);
  assert.match(await explainDialog.innerText(), /Lion/);
  assert.match(await explainDialog.innerText(), /💰/);
  await page.keyboard.press('Escape');
  await render(fixtures.invest);
  await resetCaptured();
  await explainBtn.click();
  await press(page.locator('#goldRushDecision').getByRole('button', { name: 'Invest' }));
  assert.equal(await explainDialog.isVisible(), true);
  assert.deepEqual(await captured(), [], 'explained buttons do not act');
  await page.keyboard.press('Escape');

  // 7. Help: tabs, bilingual, emoji named in brackets, no semicolon chains, Escape closes.
  await render(fixtures.opening);
  const helpDialog = page.locator('dialog.obg-help-dialog:not(.obg-hint-dialog):not(.obg-explain-dialog)');
  await page.locator('#goldRushHelpBtn').click();
  assert.equal(await helpDialog.isVisible(), true);
  assert.ok(await helpDialog.locator('[data-obg-help-tab]').count() >= 4, 'basics + rule tabs');
  await shot('help');
  assert.match(await helpDialog.innerText(), /How you win/);
  await helpDialog.locator('[data-obg-help-tab]').nth(1).click();
  assert.match(await helpDialog.innerText(), /Cards and mines/);
  await helpDialog.locator('[data-obg-help-lang="zh"]').click();
  assert.match(await helpDialog.innerText(), /卡牌与矿井/);
  assert.match(await helpDialog.innerText(), /矿工牌\(⛏️\)/);
  assert.match(await helpDialog.innerText(), /黄金牌\(💰\)/);
  await helpDialog.locator('[data-obg-help-tab]').nth(0).click();
  await helpDialog.locator('[data-obg-help-lang="en"]').click();
  assert.match(await helpDialog.innerText(), /Collect the most gold/);
  assert.doesNotMatch(await helpDialog.innerText(), /[;；]/, 'no semicolon chains in Help');
  await page.keyboard.press('Escape');
  assert.equal(await helpDialog.isVisible(), false, 'Escape closes Help');

  // 8. Hint: left of Help/Explain, bilingual, names the mines, refreshes with the state.
  const headerOrder = await page.evaluate(() => {
    const header = document.querySelector('.game-panel > .panel-header');
    const left = (id) => {
      const node = document.getElementById(id);
      return header.contains(node) ? node.getBoundingClientRect().left : null;
    };
    return { hint: left('goldRushHintBtn'), help: left('goldRushHelpBtn'), explain: left('goldRushExplainBtn') };
  });
  assert.ok(headerOrder.hint < headerOrder.help, 'Hint sits left of Help');
  if (headerOrder.explain !== null) assert.ok(headerOrder.help < headerOrder.explain, 'Help sits left of Explain');
  const hintBtn = page.locator('#goldRushHintBtn');
  assert.match(await hintBtn.innerText(), /💡/, 'Hint uses the bulb icon');
  await render(fixtures.placing);
  await hintBtn.click();
  const hintDialog = page.locator('dialog.obg-hint-dialog');
  assert.equal(await hintDialog.isVisible(), true);
  assert.equal(await hintBtn.getAttribute('aria-expanded'), 'true');
  const hintText = await hintDialog.locator('.obg-help-body').innerText();
  assert.match(hintText, /Lion|Bear|Horse/, 'hint ranks the actual mines');
  assert.ok(await hintDialog.locator('.gold-rush-hint-list li').count() >= 1, 'hint gives prioritised steps');
  const hintTitles = await hintDialog.locator('.gold-rush-hint-list h4').allInnerTexts();
  for (const title of hintTitles) assert.doesNotMatch(title, /^\d+[.)]/, 'the ordered list numbers the steps, not the titles');
  assert.match(hintTitles[0], /^(Best|Alternative|Not advised):/, 'placement advice is ranked by wording');
  await shot('hint');
  await hintDialog.locator('[data-obg-help-lang="zh"]').click();
  assert.match(await hintDialog.locator('.obg-help-body').innerText(), /矿/, 'hint switches to Chinese');
  await hintDialog.locator('[data-obg-help-lang="en"]').click();
  await softRender(fixtures.invest);
  const refreshed = await hintDialog.locator('.obg-help-body').innerText();
  assert.notEqual(refreshed, hintText, 'hint refreshes when the state changes');
  await page.keyboard.press('Escape');
  assert.equal(await hintDialog.isVisible(), false, 'Escape closes Hint');

  // 9. Decision buttons emit the right actions.
  await render(fixtures.invest);
  await resetCaptured();
  await press(page.locator('#goldRushDecision').getByRole('button', { name: 'Invest' }));
  assert.deepEqual(await captured(), [{ type: 'invest', invest: true }]);
  await render(fixtures.invest);
  await press(page.locator('#goldRushDecision').getByRole('button', { name: 'Skip' }));
  assert.deepEqual(await captured(), [{ type: 'invest', invest: true }, { type: 'invest', invest: false }]);
  await render(fixtures.classic);
  await press(page.locator('#goldRushDecision').getByRole('button', { name: 'Draw card' }));
  assert.deepEqual((await captured()).at(-1), { type: 'draw_card' });

  // 10. End-of-game review: detailed, dismissible, confirm / play-again emit.
  await render(fixtures.final_review);
  const review = page.locator('#goldRushReview');
  assert.equal(await review.isVisible(), true);
  assert.match(await review.locator('.gold-rush-review-winner').innerText(), /Winner:/);
  assert.match(await review.innerText(), /Each token earns 💰\d+/);
  assert.match(await review.innerText(), /left over \(discarded\)/);
  await page.keyboard.press('Escape');
  assert.equal(await review.isVisible(), false, 'Escape closes the review');
  await softRender(fixtures.final_review);
  assert.equal(await review.isVisible(), false, 'a state update does not reopen a dismissed review');
  await press(page.locator('#goldRushDecision').getByRole('button', { name: 'Score breakdown' }));
  assert.equal(await review.isVisible(), true, 'Score breakdown reopens it');
  await press(review.locator('[data-gold-rush-review-close]'));
  assert.equal(await review.isVisible(), false);
  await press(page.locator('#goldRushDecision').getByRole('button', { name: 'Score breakdown' }));
  await resetCaptured();
  await press(review.getByRole('button', { name: 'Confirm results' }));
  assert.deepEqual(await captured(), [{ type: 'confirm_end' }]);
  await render(fixtures.game_over);
  await resetCaptured();
  await press(review.getByRole('button', { name: 'Play Again' }));
  assert.deepEqual(await captured(), [{ type: 'play_again' }]);
  await render(fixtures.opening);
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    // ---- Phase A: a real two-player room ----
    const host = await openClient(browser, { width: 390, height: 844 }, true, errors);
    const hostPage = host.page;
    await hostPage.evaluate(() => socket.emit('room:create', { name: 'Gold reviewer', game_type: 'gold_rush' }));
    await hostPage.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('gold_rush'));
    const room = await hostPage.evaluate(() => roomId);
    const guest = await openClient(browser, { width: 1440, height: 900 }, false, errors);
    const guestPage = guest.page;
    await guestPage.evaluate((roomId) => socket.emit('room:join', { room_id: roomId, name: 'Other prospector' }), room);
    await guestPage.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('gold_rush'));
    for (const client of [hostPage, guestPage]) {
      await client.evaluate(() => socket.emit('room:ready', { ready: true }));
    }
    await hostPage.waitForFunction(() => currentRoomState.players.length === 2
      && currentRoomState.players.every((player) => player.ready));
    await hostPage.evaluate(() => socket.emit('room:start', { config: { mode: 'hand' } }));
    for (const client of [hostPage, guestPage]) {
      await client.waitForFunction(() => lastGameStatePayload?.game_type === 'gold_rush');
      await client.evaluate(() => setRoomControlsCollapsed(true));
    }
    for (const [client, width] of [[hostPage, 390], [guestPage, 1440]]) {
      await client.waitForFunction(() => document.querySelectorAll('#goldRushMines .gold-rush-mine').length > 0);
      assert.equal(await client.locator('#goldRushHeaderActions').isVisible(), true, 'header actions visible');
      assert.equal(await client.locator('.gold-rush-mine').count(), 3, 'two players use three mines');
      await layout(client, `real-room-${width}`);
      await client.screenshot({ path: `${output}/real-room-${width}.png`, fullPage: true });
    }
    console.log('phase A ok: real room renders on both clients');

    // ---- Phase B: play a real game to the end and confirm the results ----
    const actAndWait = async (client, action) => {
      const before = await client.evaluate(() => JSON.stringify(lastGameStatePayload?.view));
      await client.evaluate(({ roomId, action }) => socket.emit('game:action', { room_id: roomId, action }), { roomId: room, action });
      await client.waitForFunction((snapshot) => JSON.stringify(lastGameStatePayload?.view) !== snapshot, before);
    };
    let steps = 0;
    while (steps < 400) {
      const hostView = await hostPage.evaluate(() => lastGameStatePayload.view);
      if (hostView.phase === 'final_review' || hostView.game_over) break;
      const actor = hostView.current_turn === hostView.you ? hostPage : guestPage;
      const view = await actor.evaluate(() => lastGameStatePayload.view);
      const legal = view.legal_actions || [];
      let action = null;
      if (legal.includes('play_card')) action = { type: 'play_card', hand_index: 0 };
      else if (legal.includes('invest')) action = { type: 'invest', invest: true };
      else if (legal.includes('place_gold')) {
        const mine = view.mines.find((entry) => entry.gold_count < view.max_gold_cards);
        assert.ok(mine, 'place_gold requires a mine with space');
        action = { type: 'place_gold', mine_id: mine.id };
      } else if (legal.includes('draw_card')) action = { type: 'draw_card' };
      assert.ok(action, `no legal action for ${view.current_turn} in phase ${view.phase}`);
      await actAndWait(actor, action);
      steps += 1;
      if (steps === 6) {
        // Other players' moves are visible while you wait.
        assert.equal(await hostPage.locator('#goldRushActivity').isVisible(), true, 'last moves are shown');
        assert.ok((await hostPage.locator('.gold-rush-activity-item').count()) >= 1);
        await hostPage.screenshot({ path: `${output}/real-midgame-390.png`, fullPage: true });
      }
    }
    assert.equal(await hostPage.evaluate(() => lastGameStatePayload.view.phase), 'final_review', 'real game reaches final review');
    const hostId = await hostPage.evaluate(() => lastGameStatePayload.view.you);
    for (const client of [hostPage, guestPage]) {
      await client.waitForFunction(() => document.getElementById('goldRushReview')?.open === true);
      assert.equal(await client.locator('#goldRushReview').getByRole('button', { name: 'Play Again' }).count(), 0,
        'no Play Again before every player confirms');
      assert.match(await client.locator('#goldRushReviewFoot').innerText(), /Confirmed 0\/2/);
      await client.screenshot({ path: `${output}/real-final-review-${client === hostPage ? 390 : 1440}.png`, fullPage: true });
    }
    await hostPage.locator('#goldRushReview').getByRole('button', { name: 'Confirm results' }).click();
    await hostPage.waitForFunction((id) => lastGameStatePayload.view.final_ready.includes(id), hostId);
    for (const client of [hostPage, guestPage]) {
      await client.waitForFunction(() => /Confirmed 1\/2/.test(document.getElementById('goldRushReviewFoot')?.innerText || ''));
      assert.equal(await client.locator('#goldRushReview').getByRole('button', { name: 'Play Again' }).count(), 0,
        'one confirmation does not unlock Play Again');
    }
    assert.match(await hostPage.locator('#goldRushReviewFoot').innerText(), /You confirmed\. Waiting for the table/);
    await guestPage.locator('#goldRushReview').getByRole('button', { name: 'Confirm results' }).click();
    for (const client of [hostPage, guestPage]) {
      await client.waitForFunction(() => lastGameStatePayload.view.game_over === true);
      await client.waitForFunction(() => /All results confirmed/.test(document.getElementById('goldRushReviewFoot')?.innerText || ''));
      assert.equal(await client.locator('#goldRushReview').getByRole('button', { name: 'Play Again' }).count(), 1);
      await client.screenshot({ path: `${output}/real-game-over-${client === hostPage ? 390 : 1440}.png`, fullPage: true });
    }
    await hostPage.locator('#goldRushReview').getByRole('button', { name: 'Play Again' }).click();
    for (const client of [hostPage, guestPage]) {
      await client.waitForFunction(() => lastGameStatePayload.view.game_over === false && lastGameStatePayload.view.phase === 'turn');
      await client.waitForFunction(() => document.getElementById('goldRushReview')?.open !== true, null, { timeout: 5000 });
      assert.ok(await client.evaluate(() => lastGameStatePayload.view.deck_count > 40), 'a fresh deck was dealt');
    }
    console.log(`phase B ok: real game played (${steps} actions), everyone confirmed, Play Again restarted it`);

    // ---- Phase C: reload restores the board ----
    await hostPage.reload({ waitUntil: 'domcontentloaded' });
    await hostPage.waitForFunction(() => roomSessionReady && lastGameStatePayload?.game_type === 'gold_rush'
      && isGameAssetsLoaded('gold_rush'));
    await hostPage.waitForFunction(() => document.querySelectorAll('#goldRushMines .gold-rush-mine').length === 3);
    assert.equal(await hostPage.locator('#goldRushHintBtn').isVisible(), true, 'header actions after reconnect');
    console.log('phase C ok: reload restores the board');

    // ---- Phase D: fixture states at every acceptance width ----
    for (const width of widths) {
      await hostPage.setViewportSize({ width, height: width < 700 ? 844 : 900 });
      await hostPage.waitForTimeout(200);
      for (const state of states) {
        const view = fixtures[state];
        await hostPage.evaluate(({ roomId, view }) => {
          clearGoldRushState();
          renderGoldRushGameState({ room_id: roomId, game_type: 'gold_rush', view });
          window.scrollTo(0, 0);
        }, { roomId: room, view });
        await layout(hostPage, `${state}-${width}`);
        await checkState(hostPage, state, view, width);
        await hostPage.screenshot({ path: `${output}/${state}-${width}.png`, fullPage: true });
        if (['opening', 'opening_6'].includes(state)) {
          await hostPage.locator('#goldRushHand .gold-rush-card').first().click();
          assert.equal(await hostPage.locator('.gold-rush-confirm').count(), 1, `${state}-${width}: card mask`);
          await checkMaskFit(hostPage, `card-mask-${state}-${width}`);
          await hostPage.screenshot({ path: `${output}/card-mask-${state}-${width}.png` });
          await hostPage.keyboard.press('Escape');
        }
        if (['placing', 'placing_6'].includes(state)) {
          await hostPage.locator('.gold-rush-mine.is-placeable').first().click();
          assert.equal(await hostPage.locator('.gold-rush-confirm').count(), 1, `${state}-${width}: mine mask`);
          await checkMaskFit(hostPage, `mine-mask-${state}-${width}`);
          await hostPage.screenshot({ path: `${output}/mine-mask-${state}-${width}.png` });
          await hostPage.keyboard.press('Escape');
        }
      }
      console.log(`phase D ok: ${width}px`);
    }

    // ---- Phase E: interactions on a phone and on a desktop ----
    await hostPage.setViewportSize({ width: 390, height: 844 });
    await hostPage.waitForTimeout(200);
    await interactionSuite(hostPage, room, true);
    console.log('phase E ok: phone interactions');
    await guestPage.evaluate(() => setRoomControlsCollapsed(true));
    await interactionSuite(guestPage, room, false);
    console.log('phase E ok: desktop interactions');

    assert.deepEqual(errors, [], 'no page errors');
    console.log('ALL OK');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
