const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8793';
const output = 'tmp/sea-salt-paper/browser';
const widths = [320, 390, 1024, 1440];
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import copy
import json
from game.sea_salt_paper import CARDS, COLLECTIONS, SeaSaltPaperGame as Game

players = [{"player_id": "alice", "name": "Alexandria the Explorer", "seat": 0},
           {"player_id": "bob", "name": "Benedict of the Green Valley", "seat": 1}]
state = Game.init_game({"seed": 1}, players)
by_kind = lambda kind: [card_id for card_id, card in CARDS.items() if card["kind"] == kind]
fish = by_kind("fish")[:2]
boats = by_kind("boat")[:2]
shells = by_kind("shell")[:3]
player = state["players"]["alice"]
player.update(hand=fish + shells[:2] + by_kind("penguin")[:1] + by_kind("mermaid")[:1] + by_kind("lighthouse"), played=[boats], score=12)
used = set(player["hand"] + boats)
remaining = [card_id for card_id in CARDS if card_id not in used and card_id != shells[2]]
state["piles"] = [[remaining.pop()], [remaining.pop()]]
state["players"]["bob"]["hand"] = [remaining.pop(), remaining.pop()]
state.update(deck=remaining + [shells[2]], stage="play", step=100)
result = {"before_duo": Game.get_public_view(state, "alice")}
error = Game.apply_action(state, "alice", {"type": "duo", "cards": fish, "step": state["step"]})[1]
assert not error, error
result["after_duo"] = Game.get_public_view(state, "alice")
error = Game.apply_action(state, "alice", {"type": "end_turn", "step": state["step"]})[1]
assert not error, error
result["waiting"] = Game.get_public_view(state, "alice")
result["waiting_opponent"] = Game.get_public_view(state, "bob")
drawing = copy.deepcopy(state)
drawing.update(active_player="alice", stage="draw", step=106)
result["drawing"] = Game.get_public_view(drawing, "alice")
error = Game.apply_action(drawing, "alice", {"type": "draw", "step": drawing["step"]})[1]
assert not error, error
result["keeping"] = Game.get_public_view(drawing, "alice")
state["players"]["alice"]["hand"] = [card_id for card_id in CARDS if card_id not in boats + fish]
state.update(step=104, stage="round_over", active_player="alice")
result["large_collection"] = Game.get_public_view(state, "alice")
state.update(step=105, round=2, stage="draw")
state["players"]["alice"].update(hand=[], played=[])
result["new_round"] = Game.get_public_view(state, "alice")
icons = copy.deepcopy(state)
icons.update(stage="play", step=107)
icons["players"]["alice"]["hand"] = [by_kind(kind)[0] for kind in dict.fromkeys(card["kind"] for card in CARDS.values())]
result["ability_icons"] = Game.get_public_view(icons, "alice")
result["card_scales"] = {kind: values[1:] for kind, values in COLLECTIONS.items()}
print(json.dumps(result))
`], { encoding: 'utf8' }));

async function layout(page, label) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const bad = [];
    for (const node of document.querySelectorAll('#seaSaltPaperPanel *, dialog[open] *')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('.hidden, dialog:not([open])')) continue;
      if (node.closest('details:not([open])') && !node.closest('summary')) continue;
      const style = getComputedStyle(node);
      if (box.left < -1 || box.right > innerWidth + 1) bad.push(`viewport: ${node.className}`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 2
          && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)) {
        bad.push(`overflow: ${node.className} ${node.scrollWidth}/${node.clientWidth}`);
      }
    }
    for (const selector of ['.sea_salt_paper-scores', '.sea_salt_paper-cards', '.sea_salt_paper-played', '.sea_salt_paper-duo-cards', '.sea_salt_paper-spread', '.sea_salt_paper-card', '.sea_salt_paper-score-scale', '.sea_salt_paper-card-title']) {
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
    const header = ['gameReconnectBtn', 'seaSaltPaperHelpBtn'].map(id => document.getElementById(id).getBoundingClientRect());
    if (Math.abs(header[0].top + header[0].height / 2 - header[1].top - header[1].height / 2) > 3) bad.push('Help/Reconnect wrapping');
    return { scroll: document.documentElement.scrollWidth > innerWidth, bad };
  });
  if (issues.scroll || issues.bad.length) await page.screenshot({ path: `${output}/failure-${label}.png`, fullPage: true });
  assert.deepEqual(issues, { scroll: false, bad: [] }, label);
}

async function scoreMatches(page, view) {
  const player = view.players.find(member => member.player_id === view.you);
  assert.equal(Number(await page.locator('[data-sea-score="round_score"]').innerText()), player.breakdown.total);
  assert.equal(Number(await page.locator('[data-sea-score="banked_score"]').innerText()), player.score);
  assert.equal(Number(await page.locator('[data-sea-score="color_bonus"]').innerText()), player.breakdown.color_bonus);
  assert.equal(await page.locator('[data-sea-hand] [data-sea-card-id]').count(), player.hand.length);
  assert.equal(await page.locator('.sea_salt_paper-played [data-sea-card-id]').count(), player.played.flat().length);
  for (const card of player.hand) await page.locator(`[data-sea-hand] [data-sea-card-id="${card.id}"]`).waitFor();
  const faces = await page.locator('#seaSaltPaperPanel .sea_salt_paper-card:has(.sea_salt_paper-card-title)').count();
  assert.equal(await page.locator('[data-sea-effect]').count(), faces, 'Every face-up card has an effect');
  for (const [kind, values] of Object.entries(fixtures.card_scales)) {
    const scales = await page.locator(`[data-sea-effect="${kind}"] .sea_salt_paper-score-scale`).evaluateAll(nodes => nodes.map(node => [...node.children].map(value => Number(value.textContent))));
    for (const scale of scales) assert.deepEqual(scale, values, `${kind} scoring scale matches the rules`);
  }
  const splitScores = await page.locator('.sea_salt_paper-score-scale>span').evaluateAll(nodes => nodes.filter(node => node.getBoundingClientRect().height > 18).map(node => node.textContent));
  assert.deepEqual(splitScores, [], 'A scoring value must not wrap onto two lines');
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const contexts = [];
  try {
    for (const touch of [true, false]) {
      const context = await browser.newContext({ viewport: { width: touch ? 390 : 1440, height: 900 }, hasTouch: touch });
      contexts.push(context);
    }
    const host = await contexts[0].newPage();
    const guest = await contexts[1].newPage();
    for (const page of [host, guest]) {
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    }
    await host.evaluate(() => socket.emit('room:create', { name: 'Alexandria the Explorer', game_type: 'sea_salt_paper' }));
    await host.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('sea_salt_paper'));
    const room = await host.evaluate(() => roomId);
    await guest.evaluate(room => socket.emit('room:join', { room_id: room, name: 'Benedict of the Green Valley' }), room);
    await guest.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('sea_salt_paper'));
    for (const page of [host, guest]) await page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await host.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await host.evaluate(() => socket.emit('room:start', { config: { seed: 1 } }));
    await host.waitForFunction(() => lastGameStatePayload?.game_type === 'sea_salt_paper');
    await host.evaluate(() => setRoomControlsCollapsed(true));
    await host.getByRole('button', { name: /Draw two/ }).click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'keep');
    const penguin = await host.evaluate(() => lastGameStatePayload.view.offered.find(card => card.kind === 'penguin'));
    await host.locator(`[data-sg-select="${penguin.id}"]`).click();
    await host.getByRole('button', { name: 'Pile 1', exact: true }).click();
    await host.waitForFunction(() => lastGameStatePayload.view.stage === 'play');
    await scoreMatches(host, await host.evaluate(() => lastGameStatePayload.view));
    assert.equal(await host.locator('[data-sea-hand] .is-recent .sea_salt_paper-new').innerText(), 'NEW');
    assert.match(await host.locator('.sea_salt_paper-received').innerText(), /Penguin.*pink/);
    assert.equal(await host.locator('[data-sea-score="round_score"]').innerText(), '1');
    assert.equal(await host.locator('[data-sea-score="banked_score"]').innerText(), '0');
    await host.getByRole('button', { name: 'End turn', exact: true }).click();
    await host.waitForFunction(() => lastGameStatePayload.view.active_player !== lastGameStatePayload.view.you);
    await scoreMatches(host, await host.evaluate(() => lastGameStatePayload.view));
    assert.equal(await guest.evaluate(() => lastGameStatePayload.view.players.find(player => player.player_id !== lastGameStatePayload.view.you).hand.length), 0);
    await host.reload({ waitUntil: 'domcontentloaded' });
    await host.waitForFunction(() => roomSessionReady && lastGameStatePayload?.game_type === 'sea_salt_paper' && isGameAssetsLoaded('sea_salt_paper'));
    await scoreMatches(host, await host.evaluate(() => lastGameStatePayload.view));

    await host.evaluate(() => { window.seaCaptured = []; socket.emit = (event, payload) => seaCaptured.push({ event, payload }); });
    const render = async (view) => host.evaluate(({ room, view }) => window.renderSeaSaltPaperGameState({ room_id: room, game_type: 'sea_salt_paper', view }), { room, view });
    const measurements = [];
    const mobileIssues = [];
    for (const viewport of [{ width: 320, height: 568 }, { width: 320, height: 640 }, { width: 390, height: 667 }, { width: 390, height: 844 }]) {
      await host.setViewportSize(viewport);
      await host.waitForTimeout(250);
      for (const state of ['after_duo', 'waiting', 'before_duo', 'drawing', 'keeping']) {
        await render(fixtures.new_round);
        await render(fixtures[state]);
        await host.evaluate(() => window.scrollTo(0, 0));
        await layout(host, `${state}-${viewport.width}x${viewport.height}`);
        if (state === 'keeping') {
          await host.locator('#seaSaltPaperBoard [data-sg-select]').first().click();
          await host.evaluate(() => window.scrollTo(0, 0));
        }
        const size = await host.evaluate(() => ({
          viewport: `${innerWidth}x${innerHeight}`,
          bottom: Math.ceil(document.getElementById('seaSaltPaperPanel').getBoundingClientRect().bottom),
          decisionBottom: Math.ceil(Math.max(...[...document.querySelectorAll('#seaSaltPaperPersonal button, #seaSaltPaperBoard button')].map(node => node.getBoundingClientRect().bottom))),
          height: innerHeight,
        }));
        measurements.push({ state, ...size });
        await host.screenshot({ path: `${output}/compact-${state}-${viewport.width}x${viewport.height}.png` });
        if (viewport.height >= 844 || viewport.width >= 390 && ['after_duo', 'waiting', 'drawing'].includes(state)) {
          if (size.decisionBottom > size.height) mobileIssues.push(`${state}: decision controls ${JSON.stringify(size)}`);
          if (state !== 'keeping' && size.bottom > size.height) mobileIssues.push(`${state}: one-screen ${JSON.stringify(size)}`);
        }
        if (viewport.width === 320 && size.bottom > 760) mobileIssues.push(`${state}: compact content height ${JSON.stringify(size)}`);
      }
      await render(fixtures.new_round);
      await render(fixtures.before_duo);
      await host.locator('[data-sea-hand] [data-sg-select]').first().click();
      const confirmation = await host.locator('[data-sg-confirm]').boundingBox();
      assert.ok(confirmation.y + confirmation.height <= viewport.height, 'Duo confirmation stays next to the visible hand');
      await host.keyboard.press('Escape');
      await host.locator('.sea_salt_paper-player-details summary').click();
      await render(fixtures.waiting);
      assert.equal(await host.locator('.sea_salt_paper-player-details').getAttribute('open'), '');
      await layout(host, `players-expanded-${viewport.width}`);
      await host.locator('.sea_salt_paper-player-details summary').click();
      await render(fixtures.large_collection);
      const collection = await host.evaluate(() => {
        const hand = document.querySelector('[data-sea-hand]');
        return { overflow: getComputedStyle(hand).overflowY, height: hand.clientHeight, pageHeight: document.documentElement.scrollHeight };
      });
      assert.equal(collection.overflow, 'visible');
      assert.ok(collection.height > viewport.height);
      assert.ok(collection.pageHeight > viewport.height);
      await render(fixtures.before_duo);
      await host.locator('[data-sea-score-details] summary').click();
      const handCard = host.locator('[data-sea-hand] [data-sg-select]').first();
      await handCard.scrollIntoViewIfNeeded();
      const scrollBefore = await host.evaluate(() => window.scrollY);
      await handCard.click();
      assert.ok(Math.abs(await host.evaluate(() => window.scrollY) - scrollBefore) <= 2, 'Selecting does not jump the page');
      await host.keyboard.press('Escape');
      await host.evaluate(() => window.scrollTo(0, 0));
    }
    fs.writeFileSync(`${output}/mobile-measurements.json`, JSON.stringify(measurements, null, 2));
    assert.deepEqual(mobileIssues, []);
    for (const width of widths) {
      await host.setViewportSize({ width, height: 900 });
      await host.waitForTimeout(250);
      await render(fixtures.new_round);
      await render(fixtures.before_duo);
      await host.locator('[data-sea-score-details] summary').click();
      await render(fixtures.after_duo);
      await scoreMatches(host, fixtures.after_duo);
      assert.equal(await host.locator('[data-sea-score-details]').getAttribute('open'), '');
      assert.equal(await host.locator('[data-sea-hand] .is-recent').count(), 1);
      await layout(host, `live-${width}`);
      await host.screenshot({ path: `${output}/live-${width}.png`, fullPage: true });
      await render(fixtures.waiting);
      await scoreMatches(host, fixtures.waiting);
      await layout(host, `waiting-${width}`);
      await render(fixtures.large_collection);
      await scoreMatches(host, fixtures.large_collection);
      await layout(host, `large-collection-${width}`);
      const effects = {
        crab: ['Pair · 1 pt', 'Recover discard'], boat: ['Pair · 1 pt', 'Draw again'],
        fish: ['Pair · 1 pt', 'Draw 1'], shark: ['Swimmer · 1 pt', 'Steal 1 randomly'],
        swimmer: ['Shark · 1 pt', 'Steal 1 randomly'], mermaid: ['1 different color', '1 pt/card · 4 win'],
        lighthouse: ['Boat', '+1 point'], shoal: ['Fish', '+1 point'],
        colony: ['Penguin', '+2 points'], captain: ['Sailor', '+3 points'],
      };
      for (const [kind, lines] of Object.entries(effects)) {
        const effect = host.locator(`[data-sea-effect="${kind}"]`).first();
        for (const line of lines) assert.ok((await effect.innerText()).includes(line), `${kind}: ${line}`);
      }
      const icons = {crab:'♻️',boat:'🔁',fish:'🎴',shark:'🖐️',swimmer:'🖐️',mermaid:'🎨',lighthouse:'➕',shoal:'➕',colony:'➕',captain:'➕'};
      for (const [kind, symbol] of Object.entries(icons)) {
        const badges = host.locator(`[data-sea-ability="${kind}"]`);
        assert.ok(await badges.count() > 0, `${kind} has ability symbols`);
        for (const badge of await badges.all()) {
          assert.equal(await badge.textContent(), symbol);
          assert.equal(await badge.getAttribute('role'), 'img');
          assert.ok((await badge.getAttribute('aria-label')).includes(symbol));
        }
      }
      for (const kind of Object.keys(fixtures.card_scales)) {
        const collectionCard = host.locator(`.sea_salt_paper-card:has([data-sea-effect="${kind}"])`).first();
        assert.equal(await collectionCard.locator('[data-sea-ability]').count(), 0, 'Collection scales are not action abilities');
      }
      await host.screenshot({ path: `${output}/effects-all-${width}.png`, fullPage: true });
      await render(fixtures.ability_icons);
      await layout(host, `ability-icons-${width}`);
      const lighthouseName = host.locator('.sea_salt_paper-card-title>span:first-child').filter({ hasText: /^Lighthouse$/ }).first();
      const titleLines = await lighthouseName.evaluate(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length;
      });
      assert.equal(titleLines, 1, 'The longest card name stays on one line beside its badge');
      await host.screenshot({ path: `${output}/ability-icons-${width}.png`, fullPage: true });
      await render(fixtures.new_round);
      assert.equal(await host.locator('[data-sea-score="round_score"]').innerText(), '0');
      assert.equal(await host.locator('[data-sea-hand] .is-recent').count(), 0);
    }
    await host.setViewportSize({ width: 390, height: 900 });
    await render(fixtures.drawing);
    await host.locator('[data-sea-pile="0"] [data-sea-ability]').click();
    assert.equal(await host.locator('[data-sg-commit]').innerText(), 'Take top card', 'Tapping the badge selects the card, not a separate tooltip');
    assert.equal(await host.locator('#seaSaltPaperTooltip').isVisible(), false);
    await host.keyboard.press('Escape');
    await host.locator('[data-sea-pile="0"] .sea_salt_paper-card-effect').click();
    assert.equal(await host.locator('[data-sg-commit]').innerText(), 'Take top card');
    await host.keyboard.press('Escape');
    await host.locator('#seaSaltPaperExplainBtn').click();
    await host.locator('[data-sea-pile="0"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /Captain.*Add three points per sailor/);
    await host.keyboard.press('Escape');
    await render(fixtures.ability_icons);
    await host.locator('#seaSaltPaperExplainBtn').click();
    await host.locator('[data-sea-ability="mermaid"]').first().click();
    assert.match(await host.locator('dialog[open]').innerText(), /Color scoring, not a wildcard \(🎨\)/);
    await host.keyboard.press('Escape');
    await host.locator('#seaSaltPaperExplainBtn').click();
    await host.locator('[data-sea-ability="shark"]').first().click();
    assert.match(await host.locator('dialog[open]').innerText(), /Steal one random opponent card \(🖐️\)/);
    await host.keyboard.press('Escape');
    await render(fixtures.before_duo);
    const card = host.locator('[data-sea-hand] [data-sg-select]').first();
    await card.locator('[data-sea-ability]').click();
    assert.equal(await card.getAttribute('aria-pressed'), 'true', 'Tapping an ability badge preserves card selection');
    assert.equal(await host.locator('#seaSaltPaperTooltip').isVisible(), false);
    await host.locator('[data-sg-cancel]').click();
    assert.equal(await host.locator('[data-sg-commit]').count(), 0);
    await card.click();
    await host.keyboard.press('Escape');
    assert.equal(await host.locator('[data-sg-commit]').count(), 0);
    await card.dispatchEvent('pointerdown', { pointerId: 1, clientX: 20, clientY: 20 });
    await card.dispatchEvent('pointermove', { pointerId: 1, clientX: 20, clientY: 65 });
    await card.dispatchEvent('click');
    assert.equal(await host.locator('[data-sg-commit]').count(), 0);
    await host.locator('#seaSaltPaperHelpBtn').click();
    await host.locator('[data-obg-help-tab="your_cards"]').click();
    await host.locator('[data-obg-help-lang="en"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /Banked total.*settled rounds/);
    await layout(host, 'help-en');
    await host.locator('[data-obg-help-lang="zh"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /已打出的对子/);
    await host.locator('[data-obg-help-tab="effect_icons"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /回收弃牌\(♻️\)/);
    assert.match(await host.locator('dialog[open]').innerText(), /不是能代替其他牌的百搭牌/);
    await host.locator('[data-obg-help-lang="en"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /Random steal \(🖐️\)/);
    await layout(host, 'help-effect-icons');
    await host.keyboard.press('Escape');
    await host.locator('.sea_salt_paper-played [data-sea-ability="boat"]').first().tap();
    assert.match(await host.locator('#seaSaltPaperTooltip').innerText(), /Draw again \(🔁\)/, 'Passive played-card badge includes an ability explanation');
    await host.waitForTimeout(3100);
    await host.locator('#seaSaltPaperTooltip').waitFor({ state: 'hidden' });
    await host.locator('#seaSaltPaperExplainBtn').click();
    await host.locator('[data-sea-score="round_score"]').click();
    assert.match(await host.locator('dialog[open]').innerText(), /live card score/);
    await host.keyboard.press('Escape');
    await host.locator('[data-sea-score="color_bonus"]').tap();
    await host.locator('#seaSaltPaperTooltip').waitFor({ state: 'visible' });
    await host.locator('[data-sea-score="banked_score"]').tap();
    assert.match(await host.locator('#seaSaltPaperTooltip').innerText(), /banked total/);
    await host.waitForTimeout(3100);
    await host.locator('#seaSaltPaperTooltip').waitFor({ state: 'hidden' });
    assert.deepEqual(await host.evaluate(() => seaCaptured.filter(entry => entry.event === 'game:action')), []);
    assert.deepEqual(errors, []);
    console.log('PASS: real draw/keep/wait/reconnect, ability icons and labels, badge selection and static tooltips, color scoring not wildcard, card effects and scoring scales, compact mobile controls, natural large-hand scrolling, live scores, full played cards, recent cards, score details, cancellation, touch scrolling, Help/Explain/tooltips, 320/390/1024/1440px');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
