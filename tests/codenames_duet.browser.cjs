// Browser acceptance for Codenames: Duet (game/codenames_duet.py, static/games/codenames_duet.*).
// Usage: start the server (python -m uvicorn app:app --port 8797), then
//   PLAYWRIGHT_MODULE=/path/to/playwright node tests/codenames_duet.browser.cjs
// Optional: ROOM_TEST_URL (default http://127.0.0.1:8797), CHROME_PATH, PYTHON.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8797';
const output = 'tmp/codenames_duet-ui';
fs.mkdirSync(output, {recursive: true});

const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy
import json
from game.codenames_duet import CodenamesDuetGame as Game
from tests.test_codenames_duet import action, member, other, players, start_game, start_pictures

views = {}
state = None

def snap(key, viewer):
    views[key] = Game.get_public_view(state, viewer)

def must(current, player_id, kind, **fields):
    _, error = Game.apply_action(current, player_id, action(current, kind, **fields))
    if error:
        raise AssertionError(kind + ": " + str(error))

def give_clue(current, player_id, number=2):
    words = [card["word"].casefold() for card in current["board"]]
    for candidate in ("线索", "联系", "暗号", "zqxjv", "kwv"):
        probe = candidate.casefold()
        if any(probe in word or word in probe for word in words):
            continue
        _, error = Game.apply_action(current, player_id, action(current, "clue", word=candidate, number=number))
        if not error:
            return candidate
    raise AssertionError("no valid clue word")

def open_index(current, side, identity):
    return next(index for index, card in enumerate(current["board"])
                if card["key"][side] == identity and not card["agent_found"]
                and side not in card["bystander_marks"])

def confirm_all(current, kind="next_round"):
    for player_id in list(current["players"]):
        if player_id not in current["confirmations"]:
            must(current, player_id, kind)

state = Game.init_game({}, players(2))
snap("setup", state["host"])
snap("setup_guest", member(state, "dusk"))

state = start_game(2)
cluer = member(state, state["active_side"])
guesser = member(state, other(state["active_side"]))
snap("clue", cluer)
snap("waiting", guesser)
snap("spectator", "visitor")
give_clue(state, cluer, 2)
snap("guess", guesser)
snap("guess_cluer", cluer)
must(state, guesser, "guess", index=open_index(state, state["active_side"], "agent"))
snap("guess_after_agent", guesser)
must(state, guesser, "guess", index=open_index(state, state["active_side"], "bystander"))
snap("turn_end", guesser)
snap("turn_end_cluer", cluer)
confirm_all(state)
snap("next_clue", member(state, state["active_side"]))

state = start_game(2)
for _ in range(12):
    if state["phase"] == "sudden_death":
        break
    cluer = member(state, state["active_side"])
    guesser = member(state, other(state["active_side"]))
    give_clue(state, cluer, 1)
    must(state, guesser, "guess", index=open_index(state, state["active_side"], "bystander"))
    if state["phase"] == "turn_end":
        confirm_all(state)
assert state["phase"] == "sudden_death", state["phase"]
for player_id, entry in state["players"].items():
    snap("sudden_" + entry["side"], player_id)
snap("sudden_spectator", "visitor")

state = start_game(2)
for _ in range(6):
    if state["phase"] in ("result", "game_over"):
        break
    side = state["active_side"]
    give_clue(state, member(state, side), 9)
    guesser = member(state, other(side))
    for index, card in enumerate(state["board"]):
        if state["phase"] != "guess":
            break
        if card["key"][side] == "agent" and not card["agent_found"] and side not in card["bystander_marks"]:
            must(state, guesser, "guess", index=index)
    if state["phase"] == "guess":
        must(state, guesser, "end_turn")
    if state["phase"] == "turn_end":
        confirm_all(state)
assert state["phase"] == "result", state["phase"]
for player_id, entry in state["players"].items():
    snap("win_" + entry["side"], player_id)
confirm_all(state, "confirm_result")
snap("game_over", state["host"])

state = start_game(2)
cluer = member(state, state["active_side"])
guesser = member(state, other(state["active_side"]))
give_clue(state, cluer, 1)
must(state, guesser, "guess", index=open_index(state, state["active_side"], "assassin"))
snap("loss", guesser)
snap("loss_partner", cluer)
snap("loss_spectator", "visitor")

state = start_game(2, "en")
cluer = member(state, state["active_side"])
guesser = member(state, other(state["active_side"]))
snap("english_clue", cluer)
give_clue(state, cluer, 2)
snap("english", guesser)

state = Game.init_game({}, players(2))
must(state, state["host"], "edition", edition="pictures")
snap("pic_setup", state["host"])
snap("pic_setup_guest", member(state, "dusk"))

state = start_pictures(2)
cluer = member(state, state["active_side"])
guesser = member(state, other(state["active_side"]))
snap("pic_clue", cluer)
must(state, cluer, "clue", word="联系", number=2)
snap("pic_guess", guesser)
snap("pic_guess_cluer", cluer)
snap("pic_spectator", "visitor")
must(state, guesser, "guess", index=open_index(state, state["active_side"], "agent"))
snap("pic_guess_after_agent", guesser)

state = start_pictures(2)
cluer = member(state, state["active_side"])
guesser = member(state, other(state["active_side"]))
must(state, cluer, "clue", word="联系", number=1)
must(state, guesser, "guess", index=open_index(state, state["active_side"], "assassin"))
snap("pic_loss", guesser)

views["long_names"] = copy.deepcopy(views["loss"])
for entry in views["long_names"]["players"]:
    entry["name"] = "VeryLongUnbrokenPlayerNameForResponsiveLayout" + entry["player_id"]
views["long_names"]["history"] = views["long_names"]["history"] * 30
print(json.dumps(views))
`], {encoding: 'utf8'}));

const SCREENSHOT_KEYS = new Set(['setup', 'clue', 'guess', 'guess_after_agent', 'turn_end', 'sudden_dawn', 'win_dawn', 'loss', 'spectator', 'english', 'long_names', 'pic_setup', 'pic_guess', 'pic_loss']);

async function fixture(page, key) {
  await page.evaluate(async source => {
    // A fresh revision makes the renderer treat every fixture as a new server state,
    // which clears any pending action and selection left by the previous scenario.
    window.__cndRevision = (window.__cndRevision || 1e12) + 1;
    const view = {...source, revision: window.__cndRevision};
    roomId = 'codenames-duet-fixture';
    playerId = view.you;
    roomSessionReady = true;
    renderRoomState({room_id: roomId, game_type: 'codenames_duet', status: view.phase === 'game_over' ? 'game_over' : 'in_game',
      players: view.players, min_players: 2, max_players: 4, game_config: {}});
    await ensureGameAssets('codenames_duet');
    setGamePanelVisibility('codenames_duet');
    lastGameStatePayload = {room_id: roomId, game_type: 'codenames_duet', view};
    renderGameState(lastGameStatePayload);
    setRoomControlsCollapsed(true);
    window.codenamesDuetTestActions = [];
    window.scrollTo(0, 0);
  }, views[key]);
}

async function installActionCapture(page) {
  await page.evaluate(async () => {
    await ensureGameAssets('codenames_duet');
    const original = socket.emit.bind(socket);
    socket.emit = (event, payload, ...rest) => {
      if (event === 'game:action') {
        window.codenamesDuetTestActions = [...(window.codenamesDuetTestActions || []), payload.action];
        return socket;
      }
      return original(event, payload, ...rest);
    };
  });
}

const emitted = page => page.evaluate(() => (window.codenamesDuetTestActions || []).map(action => {
  const {type, game_token, revision, ...fields} = action;
  return [type, ...Object.values(fields)];
}));

async function layout(page, label) {
  const result = await page.evaluate(() => {
    const issues = [];
    const panel = document.getElementById('codenamesDuetPanel');
    const header = document.querySelector('.game-panel[data-game-theme="codenames_duet"] > .panel-header');
    const nodes = [...panel.querySelectorAll('*'), ...(header ? [header, ...header.querySelectorAll('*')] : [])];
    for (const node of nodes) {
      if (!node.getClientRects().length || node.closest('[hidden], .room-controls-layer')) continue;
      const bounds = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (!bounds.width || !bounds.height || style.position === 'fixed') continue;
      if (bounds.left < -1 || bounds.right > innerWidth + 1) issues.push(`viewport: ${node.id || node.className}`);
      if (node.clientWidth && node.scrollWidth > node.clientWidth + 1
        && !['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX) && !node.matches('input,select')) {
        issues.push(`text: ${node.id || node.className} in ${node.parentElement?.id || node.parentElement?.className} (${node.clientWidth}/${node.scrollWidth})`);
      }
    }
    const groups = ['.cnd-masthead', '.cnd-status', '.cnd-metric', '.cnd-side-status', '.cnd-side-chip', '.cnd-briefing',
      '.cnd-clue-form', '.cnd-side-choices', '.cnd-side-choice', '.cnd-setup-controls', '.cnd-board', '.cnd-card',
      '.cnd-selection', '.cnd-turn-controls', '.cnd-result', '.cnd-table', '.cnd-sides', '.cnd-side',
      '.cnd-section-heading', '.cnd-sudden', '.cnd-details',
      '.game-panel[data-game-theme="codenames_duet"] > .panel-header'];
    for (const selector of groups) {
      for (const parent of document.querySelectorAll(selector)) {
        if (!parent.getClientRects().length) continue;
        const children = [...parent.children].filter(node => node.getClientRects().length && !node.closest('[hidden]'));
        for (let first = 0; first < children.length; first += 1) {
          for (let second = first + 1; second < children.length; second += 1) {
            const left = children[first].getBoundingClientRect();
            const right = children[second].getBoundingClientRect();
            if (Math.min(left.right, right.right) - Math.max(left.left, right.left) > 1
              && Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top) > 1) {
              issues.push(`overlap: ${selector} ${children[first].className || children[first].id} / ${children[second].className || children[second].id}`);
            }
          }
        }
      }
    }
    return {overflow: document.documentElement.scrollWidth > innerWidth, issues};
  });
  if (result.overflow || result.issues.length) await page.screenshot({path: `${output}/failure.png`, fullPage: true});
  assert.deepEqual(result, {overflow: false, issues: []}, label);
}

async function dialogIssues(page, selector) {
  return page.locator(selector).evaluate(dialog => {
    const bounds = dialog.getBoundingClientRect();
    return {outside: bounds.left < 0 || bounds.right > innerWidth || bounds.top < 0 || bounds.bottom > innerHeight + 1,
      overflow: dialog.scrollWidth > dialog.clientWidth + 1};
  });
}

async function checkHeaderOrder(page, label) {
  const hint = await page.locator('#codenamesDuetHintBtn').boundingBox();
  const help = await page.locator('#codenamesDuetHelpBtn').boundingBox();
  assert.ok(hint.x < help.x, `${label}: Hint sits left of Help`);
  assert.ok(Math.abs((hint.y + hint.height / 2) - (help.y + help.height / 2)) <= 6, `${label}: Hint and Help stay on one line`);
  assert.equal(await page.locator('#codenamesDuetHintBtn').textContent(), '💡');
  assert.equal(await page.locator('#codenamesDuetHintBtn').getAttribute('aria-label'), 'Hint');
  // Room Control docks the game's real Explain button while RC is hidden, so it may live outside the header.
  const explain = page.locator('#codenamesDuetExplainBtn');
  assert.equal(await explain.count(), 1, `${label}: exactly one Explain entry`);
  assert.equal(await explain.isVisible(), true, `${label}: Explain is reachable`);
  assert.equal(await explain.getAttribute('aria-label'), 'Explain');
}

async function checkFixtures(browser) {
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('/games/codenames_duet.'))), false,
    'game resources stay lazy until the game is selected');
  await installActionCapture(page);
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(entry => entry.name.includes('/games/codenames_duet.js'))), true);

  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({width, height: width < 600 ? 844 : 1000});
    for (const key of Object.keys(views)) {
      await fixture(page, key);
      await layout(page, `${width}px ${key}`);
      if (key === 'loss') {
        const overflow = await page.evaluate(() => [...document.querySelectorAll('#codenamesDuetResult .cnd-table-scroll')].map(node => node.scrollWidth - node.clientWidth));
        assert.ok(overflow.every(value => value <= 1), `${width}px result tables fit without horizontal scrolling (${overflow})`);
      }
      if (SCREENSHOT_KEYS.has(key)) await page.screenshot({path: `${output}/${width}-${key}.png`, fullPage: true});
    }

    await fixture(page, 'guess');
    await checkHeaderOrder(page, `${width}px`);

    await page.locator('#codenamesDuetHelpBtn').click();
    await page.locator('dialog[open]').waitFor();
    for (const language of ['zh', 'en']) {
      await page.locator(`dialog[open] [data-obg-help-lang="${language}"]`).click();
      const tabs = page.locator('dialog[open] [data-obg-help-tab]');
      const count = await tabs.count();
      assert.ok(count >= 3, `${width}px Help has ${count} tabs`);
      for (let index = 0; index < count; index += 1) {
        await tabs.nth(index).click();
        assert.deepEqual(await dialogIssues(page, 'dialog[open]'), {outside: false, overflow: false}, `${width}px ${language} Help tab ${index}`);
        assert.ok((await page.locator('dialog[open] .obg-help-body').innerText()).length > 40, `${width}px ${language} Help tab ${index} has prose`);
      }
      await page.screenshot({path: `${output}/${width}-help-${language}.png`, fullPage: true});
    }
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog[open]').count(), 0, `${width}px Help closes with Escape`);

    await page.locator('#codenamesDuetHintBtn').click();
    await page.locator('dialog.obg-hint-dialog[open]').waitFor();
    const hintText = await page.locator('dialog.obg-hint-dialog .obg-help-body').innerText();
    assert.ok(hintText.includes(views.guess.clue.word), `${width}px Hint mentions the current clue`);
    assert.ok(await page.locator('dialog.obg-hint-dialog .cnd-hint-list li').count() >= 2, `${width}px Hint lists prioritised advice`);
    assert.deepEqual(await dialogIssues(page, 'dialog.obg-hint-dialog[open]'), {outside: false, overflow: false}, `${width}px Hint dialog`);
    await page.screenshot({path: `${output}/${width}-hint.png`, fullPage: true});
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog[open]').count(), 0, `${width}px Hint closes with Escape`);

    await page.locator('#codenamesDuetExplainBtn').click();
    assert.equal(await page.locator('#codenamesDuetExplainBtn').getAttribute('aria-pressed'), 'true');
    await page.locator('#codenamesDuetBoard .cnd-card').nth(3).click();
    await page.locator('dialog.obg-explain-dialog[open]').waitFor();
    const explanation = await page.locator('dialog.obg-explain-dialog .obg-explain-text').innerText();
    assert.ok(explanation.includes(views.guess.board[3].word), `${width}px Explain names the card it describes`);
    assert.ok(/Agent|Bystander|Assassin/.test(explanation), `${width}px Explain states the card's key identity`);
    assert.ok(!/\.[A-Z]/.test(explanation), `${width}px Explain separates English sentences with spaces`);
    assert.equal((await emitted(page)).length, 0, `${width}px Explain never triggers an action`);
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
    assert.deepEqual(await dialogIssues(page, 'dialog.obg-explain-dialog[open]'), {outside: false, overflow: false}, `${width}px Explain dialog`);
    await page.screenshot({path: `${output}/${width}-explain.png`, fullPage: true});
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog[open]').count(), 0, `${width}px Explain closes with Escape`);
  }

  await page.setViewportSize({width: 390, height: 844});

  // Setup screen: host-only controls, sides, and the Begin gate.
  await fixture(page, 'setup');
  assert.equal(await page.locator('#codenamesDuetSetup').isVisible(), true);
  assert.equal(await page.locator('#codenamesDuetMission').isVisible(), false);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-card').count(), 0);
  assert.equal(await page.locator('#codenamesDuetBegin').isDisabled(), false);
  await page.locator('#codenamesDuetLanguage').selectOption('en');
  assert.deepEqual(await emitted(page), [['language', 'en']]);
  await fixture(page, 'setup');
  await page.locator('#codenamesDuetTokens').selectOption('11');
  assert.deepEqual(await emitted(page), [['timer_tokens', 11]]);
  await fixture(page, 'setup');
  await page.locator('#codenamesDuetFirstSide').selectOption('dusk');
  assert.deepEqual(await emitted(page), [['first_side', 'dusk']]);
  await fixture(page, 'setup');
  await page.locator('[data-cnd-side="dusk"]').click();
  assert.deepEqual(await emitted(page), [['choose_side', 'dusk']]);
  await fixture(page, 'setup');
  await page.locator('#codenamesDuetBegin').click();
  assert.deepEqual(await emitted(page), [['begin']]);
  await fixture(page, 'setup');
  await page.evaluate(() => renderCodenamesDuetGameState({...lastGameStatePayload,
    view: {...lastGameStatePayload.view, sides_valid: false, revision: lastGameStatePayload.view.revision + 1}}));
  assert.equal(await page.locator('#codenamesDuetBegin').isDisabled(), true, 'Begin needs both sides staffed');
  await fixture(page, 'setup_guest');
  assert.equal(await page.locator('#codenamesDuetLanguage').isDisabled(), true);
  assert.equal(await page.locator('#codenamesDuetTokens').isDisabled(), true);
  assert.equal(await page.locator('#codenamesDuetFirstSide').isDisabled(), true);
  assert.equal(await page.locator('#codenamesDuetBegin').isDisabled(), true);

  // Clue phase: only the clue-giver sees the form; client validation blocks bad clues.
  await fixture(page, 'clue');
  assert.equal(await page.locator('#codenamesDuetClueForm').isVisible(), true);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 25);
  await page.locator('#codenamesDuetClueWord').fill('two words');
  await page.locator('#codenamesDuetSendClue').click();
  assert.equal((await emitted(page)).length, 0);
  assert.equal(await page.locator('#codenamesDuetError').isVisible(), true);
  await page.locator('#codenamesDuetClueWord').fill('联想');
  await page.locator('#codenamesDuetClueNumber').selectOption('2');
  await page.locator('#codenamesDuetSendClue').click();
  assert.deepEqual(await emitted(page), [['clue', '联想', 2]]);
  await fixture(page, 'waiting');
  assert.equal(await page.locator('#codenamesDuetClueForm').isVisible(), false);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 25, 'the waiting side sees its own key only');

  // Guess phase: select, cancel by button, Escape, blank click, then confirm.
  await fixture(page, 'guess');
  assert.equal(await page.locator('#codenamesDuetEndTurn').isDisabled(), true, 'cannot end the turn before guessing');
  const cards = page.locator('#codenamesDuetBoard .cnd-card');
  assert.equal(await cards.count(), 25);
  await cards.first().click();
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 1);
  assert.equal(await page.locator('#codenamesDuetSelection').isVisible(), true);
  assert.equal((await emitted(page)).length, 0, 'selecting a card never submits it');
  await layout(page, 'selection');
  await page.locator('#codenamesDuetCancelGuess').click();
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
  await cards.first().click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
  await cards.first().click();
  await page.locator('#codenamesDuetHeadline').click();
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0, 'a blank click cancels the selection');
  await cards.first().click();
  await page.locator('#codenamesDuetConfirmGuess').click();
  assert.deepEqual(await emitted(page), [['guess', 0]]);

  await fixture(page, 'guess_after_agent');
  const covered = await page.evaluate(() => lastGameStatePayload.view.board.findIndex(card => card.agent_found));
  assert.equal(await page.locator(`[data-cnd-index="${covered}"]`).getAttribute('aria-disabled'), 'true');
  await page.locator(`[data-cnd-index="${covered}"]`).click({force: true});
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0, 'covered agents cannot be guessed again');
  assert.equal((await emitted(page)).length, 0);
  assert.equal(await page.locator('#codenamesDuetEndTurn').isDisabled(), false, 'ending the turn unlocks after a guess');
  await page.locator('#codenamesDuetEndTurn').click();
  assert.deepEqual(await emitted(page), [['end_turn']]);

  await fixture(page, 'guess_cluer');
  assert.equal(await page.locator('#codenamesDuetEndTurn').isVisible(), false);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-card[aria-disabled="false"]').count(), 0);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 25);

  // Round end and result gates.
  await fixture(page, 'turn_end');
  assert.equal(await page.locator('#codenamesDuetNext').textContent(), 'Next Round');
  assert.match(await page.locator('#codenamesDuetStatusLine').textContent(), /0 \/ 2 confirmed/);
  await page.locator('#codenamesDuetNext').click();
  assert.deepEqual(await emitted(page), [['next_round']]);
  await fixture(page, 'loss');
  assert.equal(await page.locator('#codenamesDuetResult').isVisible(), true);
  assert.equal(await page.locator('#codenamesDuetResultTitle').textContent(), 'Mission failed');
  assert.equal(await page.locator('#codenamesDuetResultStats table tbody tr').count(), 5);
  assert.equal(await page.locator('#codenamesDuetResultPlayers table tbody tr').count(), 2);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 50, 'the debrief reveals both halves of the key');
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-card[data-fate="assassin"]').count(), 1, 'the contacted assassin is highlighted');
  assert.equal(await page.locator('#codenamesDuetNext').textContent(), 'Confirm result');
  await page.locator('#codenamesDuetNext').click();
  assert.deepEqual(await emitted(page), [['confirm_result']]);
  await fixture(page, 'game_over');
  assert.equal(await page.locator('#codenamesDuetNext').isDisabled(), true, 'no further confirmation once the debrief is closed');

  await fixture(page, 'win_dawn');
  assert.equal(await page.locator('#codenamesDuetResultTitle').textContent(), 'Mission complete');
  assert.match(await page.locator('#codenamesDuetResultStats').textContent(), /Total/);
  assert.match(await page.locator('#codenamesDuetResultReason').textContent(), /^15 \/ 15 agents contacted in \d+ turns?\.$/);

  // Long unbroken names must not break table headers mid-word on narrow screens.
  await fixture(page, 'long_names');
  assert.equal(await page.locator('#codenamesDuetResult .cnd-table-scroll').count(), 2);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#codenamesDuetResult th')].every(th => getComputedStyle(th).whiteSpace === 'nowrap')), true);

  await fixture(page, 'sudden_dawn');
  assert.equal(await page.locator('#codenamesDuetSudden').isVisible(), true);
  assert.equal(await page.locator('#codenamesDuetClueForm').isVisible(), false);

  // Spectators never see either key before the debrief.
  await fixture(page, 'spectator');
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 0);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-card[aria-disabled="false"]').count(), 0);
  assert.equal(await page.locator('#codenamesDuetKeyLabel').textContent(), 'Keys hidden');
  await fixture(page, 'loss_spectator');
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 50);

  // Leaving the game clears the board so a private key never lingers in the DOM.
  await fixture(page, 'guess');
  await page.evaluate(() => showCodenamesDuetHeaderActions(false));
  assert.equal(await page.locator('#codenamesDuetBoard').textContent(), '');
  assert.equal(await page.locator('#codenamesDuetContent').isVisible(), false);

  assert.deepEqual(errors, [], 'no page errors');
  await context.close();
}

async function checkPictures(browser) {
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  await installActionCapture(page);

  // Setup: the Deck selector is host-only and switches the mission to pictures.
  await fixture(page, 'setup');
  assert.equal(await page.locator('#codenamesDuetEdition').inputValue(), 'words');
  assert.equal(await page.locator('#codenamesDuetLanguageLabel').textContent(), 'Word deck');
  await page.locator('#codenamesDuetEdition').selectOption('pictures');
  assert.deepEqual(await emitted(page), [['edition', 'pictures']]);
  await fixture(page, 'setup_guest');
  assert.equal(await page.locator('#codenamesDuetEdition').isDisabled(), true);
  await fixture(page, 'pic_setup');
  assert.equal(await page.locator('#codenamesDuetEdition').inputValue(), 'pictures');
  assert.equal(await page.locator('#codenamesDuetLanguageLabel').textContent(), 'Bot clue language');

  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({width, height: width < 600 ? 844 : 1000});
    await fixture(page, 'pic_guess');
    assert.equal(await page.locator('#codenamesDuetPanel.cnd-pictures').count(), 1);
    assert.equal(await page.locator('#codenamesDuetBoardTitle').textContent(), 'Picture grid');
    assert.equal(await page.locator('#codenamesDuetBoard').getAttribute('aria-label'), 'Codenames Duet picture grid');
    assert.equal(await page.locator('#codenamesDuetEyebrow').textContent(), 'DUET MISSION / 25 PICTURES');
    assert.equal(await page.locator('#codenamesDuetBoard .cnd-picture-card').count(), 25);
    assert.equal(await page.locator('#codenamesDuetBoard .cnd-card[aria-disabled]').count(), 0, 'picture cards stay open for browsing');
    assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 25);
    await page.waitForFunction(() => [...document.querySelectorAll('#codenamesDuetBoard .cnd-card-picture')].every(image => image.complete), null, {timeout: 15000});
    const images = await page.evaluate(() => [...document.querySelectorAll('#codenamesDuetBoard .cnd-card-picture')]
      .map(image => ({src: image.getAttribute('src'), ok: image.complete && image.naturalWidth > 0})));
    assert.equal(images.length, 25);
    assert.ok(images.every(image => /^\/static\/codenames\/pictures\/p\d{3}\.svg\?v=2$/.test(image.src)), `${width}px cards use the original drawing deck`);
    assert.ok(images.every(image => image.ok), `${width}px all 25 drawings load`);
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.board.some(card => 'tags' in card || 'elements' in card || 'subject' in card || 'drawing' in card)), false,
      'the picture payload never carries semantic labels');
    assert.equal(await page.evaluate(() => lastGameStatePayload.view.board.every(card => card.keys === undefined)), true);

    // The guessing side opens the large view; browsing stays local.
    await page.locator('#codenamesDuetBoard .cnd-card').nth(2).click();
    await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
    assert.equal(await page.locator('#codenamesDuetPictureTitle').textContent(), views.pic_guess.board[2].word);
    await page.waitForFunction(() => { const image = document.getElementById('codenamesDuetPictureLarge'); return image.complete && image.naturalWidth > 0; }, null, {timeout: 15000});
    assert.match(await page.locator('#codenamesDuetPictureIdentity').textContent(), /Your key: .*(Agent|Bystander|Assassin)/);
    assert.equal(await page.locator('#codenamesDuetPictureGuess').isVisible(), true);
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 1);
    assert.equal(await page.locator('#codenamesDuetSelectedWord').textContent(), views.pic_guess.board[2].word);
    assert.equal((await emitted(page)).length, 0, 'opening a picture never submits it');
    assert.deepEqual(await dialogIssues(page, '#codenamesDuetPictureDialog[open]'), {outside: false, overflow: false}, `${width}px picture dialog`);
    await page.mouse.move(2, 2);
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('codenamesDuetPictureGuess')).backgroundColor), 'rgb(47, 125, 85)',
      `${width}px Confirm guess uses the primary style`);
    await page.locator('#codenamesDuetPictureGuess').hover();
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('codenamesDuetPictureGuess')).backgroundColor), 'rgb(38, 104, 72)',
      `${width}px Confirm guess keeps the primary hover style`);
    await page.mouse.move(2, 2);
    await layout(page, `${width}px picture dialog`);
    await page.screenshot({path: `${output}/${width}-picture-dialog.png`});

    await page.locator('#codenamesDuetPictureNext').click();
    assert.equal(await page.locator('#codenamesDuetPictureTitle').textContent(), views.pic_guess.board[3].word);
    assert.equal(await page.locator('#codenamesDuetSelectedWord').textContent(), views.pic_guess.board[3].word);
    await page.locator('#codenamesDuetPicturePrevious').click();
    assert.equal(await page.locator('#codenamesDuetPictureTitle').textContent(), views.pic_guess.board[2].word);
    assert.equal((await emitted(page)).length, 0, 'Previous and Next only browse locally');

    await page.locator('#codenamesDuetPictureClose').click();
    assert.equal(await page.locator('#codenamesDuetPictureDialog[open]').count(), 0);
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 1, 'Back to board keeps the selection');

    await page.locator('#codenamesDuetBoard .cnd-card').nth(4).click();
    await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#codenamesDuetPictureDialog[open]').count(), 0, 'Escape closes the large view');
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0, 'Escape cancels the selection');

    await page.locator('#codenamesDuetBoard .cnd-card').nth(5).click();
    await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
    const bounds = await page.locator('#codenamesDuetPictureDialog').boundingBox();
    await page.mouse.click(Math.max(2, bounds.x - 6), bounds.y + 6);
    assert.equal(await page.locator('#codenamesDuetPictureDialog[open]').count(), 0, 'a backdrop click closes the large view');
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0, 'a backdrop click cancels the selection');

    await page.locator('#codenamesDuetBoard .cnd-card').nth(6).click();
    await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
    await page.locator('#codenamesDuetPictureGuess').click();
    assert.deepEqual(await emitted(page), [['guess', 6]]);
    assert.equal(await page.locator('#codenamesDuetPictureDialog[open]').count(), 0, 'confirming a guess closes the large view');
  }

  await page.setViewportSize({width: 390, height: 844});

  await fixture(page, 'pic_guess_cluer');
  await page.locator('#codenamesDuetBoard .cnd-card').nth(1).click();
  await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
  assert.equal(await page.locator('#codenamesDuetPictureGuess').isVisible(), false, 'only the guessing side can confirm a guess');
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
  await page.keyboard.press('Escape');

  await fixture(page, 'pic_spectator');
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 0);
  await page.locator('#codenamesDuetBoard .cnd-card').first().click();
  await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
  assert.equal(await page.locator('#codenamesDuetPictureIdentity').textContent(), 'Keys hidden');
  assert.equal(await page.locator('#codenamesDuetPictureGuess').isVisible(), false);
  await page.keyboard.press('Escape');

  await fixture(page, 'pic_guess_after_agent');
  const covered = await page.evaluate(() => lastGameStatePayload.view.board.findIndex(card => card.agent_found));
  await page.locator(`[data-cnd-index="${covered}"]`).click();
  await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
  assert.equal(await page.locator('#codenamesDuetPictureGuess').isVisible(), false, 'a contacted agent cannot be guessed again');
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
  await page.keyboard.press('Escape');

  await fixture(page, 'pic_loss');
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 50, 'the debrief reveals both halves of the key');
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-card[data-fate="assassin"]').count(), 1, 'the contacted assassin is highlighted by picture');
  await page.locator('#codenamesDuetBoard .cnd-card[data-fate="assassin"]').click();
  await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
  assert.match(await page.locator('#codenamesDuetPictureIdentity').textContent(), /Revealed key: Dawn .+ · Dusk /);
  await page.keyboard.press('Escape');

  // Explain names the picture card and never opens the large view.
  await fixture(page, 'pic_guess');
  await page.locator('#codenamesDuetExplainBtn').click();
  assert.equal(await page.locator('#codenamesDuetExplainBtn').getAttribute('aria-pressed'), 'true');
  await page.locator('#codenamesDuetBoard .cnd-card').nth(3).click();
  await page.locator('dialog.obg-explain-dialog[open]').waitFor();
  const explanation = await page.locator('dialog.obg-explain-dialog .obg-explain-text').innerText();
  assert.match(explanation, /Picture card 04|第 04 张图片卡/, 'Explain names the picture card it describes');
  assert.match(explanation, /Agent|Bystander|Assassin|特工|旁观者|刺客/, 'Explain states the key identity');
  assert.equal(await page.locator('#codenamesDuetPictureDialog[open]').count(), 0, 'Explain never opens the large view');
  assert.equal((await emitted(page)).length, 0);
  assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0);

  // Help carries the Picture cards tab in both languages.
  await page.locator('#codenamesDuetHelpBtn').click();
  await page.locator('dialog[open]').waitFor();
  for (const [language, label] of [['en', 'Picture cards'], ['zh', '图形版卡面']]) {
    await page.locator(`dialog[open] [data-obg-help-lang="${language}"]`).click();
    const tabs = await page.locator('dialog[open] [data-obg-help-tab]').allTextContents();
    assert.ok(tabs.some(text => text.includes(label)), `${language} Help tabs: ${tabs}`);
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0);

  // A failed drawing offers a retry on the card and in the large view.
  await fixture(page, 'pic_guess');
  await page.evaluate(() => { document.querySelector('#codenamesDuetBoard .cnd-card-picture').src = '/static/codenames/pictures/missing.svg'; });
  await page.waitForFunction(() => document.querySelector('#codenamesDuetBoard .cnd-card').classList.contains('cnd-image-failed'));
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-card .cnd-image-error').first().isVisible(), true);
  await page.locator('#codenamesDuetBoard .cnd-card').first().click();
  await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
  await page.locator('#codenamesDuetPictureClose').click();
  await page.waitForFunction(() => !document.querySelector('#codenamesDuetBoard .cnd-card').classList.contains('cnd-image-failed')
    && document.querySelector('#codenamesDuetBoard .cnd-card-picture').naturalWidth > 0);
  assert.equal(await page.locator('#codenamesDuetBoard .cnd-card .cnd-image-error').first().isVisible(), false);

  await page.locator('#codenamesDuetBoard .cnd-card').nth(1).click();
  await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
  await page.evaluate(() => { document.getElementById('codenamesDuetPictureLarge').src = '/static/codenames/pictures/missing.svg'; });
  await page.waitForFunction(() => !document.getElementById('codenamesDuetPictureFailure').hidden);
  assert.equal(await page.locator('#codenamesDuetPictureRetry').isVisible(), true);
  await page.locator('#codenamesDuetPictureRetry').click();
  await page.waitForFunction(() => document.getElementById('codenamesDuetPictureFailure').hidden
    && document.getElementById('codenamesDuetPictureLarge').naturalWidth > 0);
  await page.keyboard.press('Escape');

  // Leaving the game closes an open large view so no drawing lingers.
  await page.locator('#codenamesDuetBoard .cnd-card').first().click();
  await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
  await page.evaluate(() => showCodenamesDuetHeaderActions(false));
  assert.equal(await page.locator('#codenamesDuetPictureDialog[open]').count(), 0);
  assert.equal(await page.locator('#codenamesDuetPictureLarge').getAttribute('src'), null);

  assert.deepEqual(errors, [], 'no page errors in picture checks');
  await context.close();
}

async function checkLivePictures(browser) {
  const contexts = [];
  const pages = [];
  try {
    for (const name of ['Taylor', 'Jordan']) {
      const context = await browser.newContext({viewport: {width: 1024, height: 900}});
      contexts.push(context);
      const page = await context.newPage();
      pages.push(page);
      await page.goto(base);
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
      if (pages.length === 1) await page.evaluate(name => socket.emit('room:create', {name, game_type: 'codenames_duet'}), name);
      else {
        const code = await pages[0].evaluate(() => roomId);
        await page.evaluate(({name, code}) => socket.emit('room:join', {name, room_id: code}), {name, code});
      }
      await page.waitForFunction(() => currentRoomState?.game_type === 'codenames_duet');
      await page.evaluate(() => socket.emit('room:ready', {ready: true}));
    }
    await pages[0].waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(member => member.ready));
    await pages[0].evaluate(() => socket.emit('room:start', {}));
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload?.view?.phase === 'setup');
    await pages[0].locator('#codenamesDuetEdition').selectOption('pictures');
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload.view.edition === 'pictures');
    assert.equal(await pages[1].locator('#codenamesDuetEdition').isDisabled(), true, 'only the host picks the deck');
    assert.equal(await pages[1].locator('#codenamesDuetLanguageLabel').textContent(), 'Bot clue language');
    await pages[0].locator('#codenamesDuetBegin').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload?.view?.phase === 'clue');

    const meta = await Promise.all(pages.map(page => page.evaluate(() => ({you: playerId, view: lastGameStatePayload.view}))));
    const cluerIndex = meta.findIndex(entry => entry.view.legal_actions.includes('clue'));
    assert.ok(cluerIndex >= 0, 'one side gives the first clue');
    const cluer = pages[cluerIndex];
    const guesser = pages[1 - cluerIndex];
    assert.equal(await guesser.locator('#codenamesDuetBoard .cnd-picture-card').count(), 25);
    await guesser.waitForFunction(() => [...document.querySelectorAll('#codenamesDuetBoard .cnd-card-picture')].every(image => image.complete && image.naturalWidth > 0), null, {timeout: 15000});
    assert.equal(await guesser.evaluate(() => [...document.querySelectorAll('#codenamesDuetBoard .cnd-card-picture')].every(image => image.complete && image.naturalWidth > 0)), true,
      'all 25 drawings load from the static route');
    assert.equal(await guesser.evaluate(() => lastGameStatePayload.view.board.every(card => typeof card.picture_id === 'string' && card.keys === undefined)), true);
    await cluer.locator('#codenamesDuetClueWord').fill('联系');
    await cluer.locator('#codenamesDuetClueNumber').selectOption('2');
    await cluer.locator('#codenamesDuetSendClue').click();
    await guesser.waitForFunction(() => lastGameStatePayload.view.phase === 'guess');

    const picks = await cluer.evaluate(() => {
      const view = lastGameStatePayload.view;
      const find = identity => view.board.findIndex(card => card.key === identity && !card.agent_found);
      return {agent: find('agent'), assassin: find('assassin')};
    });
    await guesser.locator(`[data-cnd-index="${picks.agent}"]`).click();
    await guesser.locator('#codenamesDuetPictureDialog[open]').waitFor();
    assert.equal(await guesser.locator('#codenamesDuetPictureTitle').textContent(), `Image ${String(picks.agent + 1).padStart(2, '0')}`);
    await guesser.locator('#codenamesDuetPictureGuess').click();
    await guesser.waitForFunction(() => lastGameStatePayload.view.agents_found >= 1);
    await guesser.locator(`[data-cnd-index="${picks.assassin}"]`).click();
    await guesser.locator('#codenamesDuetPictureDialog[open]').waitFor();
    await guesser.locator('#codenamesDuetPictureGuess').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload.view.phase === 'result');
    assert.equal(await guesser.locator('#codenamesDuetResultTitle').textContent(), 'Mission failed');
    assert.equal(await guesser.locator('#codenamesDuetBoard .cnd-key').count(), 50);
    assert.equal(await guesser.locator('#codenamesDuetBoard .cnd-card[data-fate="assassin"]').count(), 1);
    await guesser.screenshot({path: `${output}/live-picture-result.png`, fullPage: true});
  } finally {
    for (const context of contexts) await context.close();
  }
}

async function safeClue(page) {
  return page.evaluate(() => {
    const words = lastGameStatePayload.view.board.map(card => card.word);
    const candidates = ['联想', '暗号', '联系', '提示', 'zqxjv', 'kwv'];
    return candidates.find(word => !words.some(other => other.toLowerCase().includes(word.toLowerCase())
      || word.toLowerCase().includes(other.toLowerCase()))) || 'zqxjv';
  });
}

async function checkLive(browser) {
  const contexts = [];
  const pages = [];
  try {
    for (const name of ['Alex', 'Morgan']) {
      const context = await browser.newContext({viewport: {width: 1024, height: 900}});
      contexts.push(context);
      const page = await context.newPage();
      pages.push(page);
      await page.goto(base);
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
      if (pages.length === 1) await page.evaluate(name => socket.emit('room:create', {name, game_type: 'codenames_duet', auto_save: true}), name);
      else {
        const code = await pages[0].evaluate(() => roomId);
        await page.evaluate(({name, code}) => socket.emit('room:join', {name, room_id: code}), {name, code});
      }
      await page.waitForFunction(() => currentRoomState?.game_type === 'codenames_duet');
      await page.evaluate(() => socket.emit('room:ready', {ready: true}));
    }
    await pages[0].waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(member => member.ready));
    await pages[0].evaluate(() => socket.emit('room:auto_save', {auto_save: true}));
    await pages[0].waitForFunction(() => currentRoomState.auto_save);
    await pages[0].evaluate(() => socket.emit('room:start', {}));
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload?.view?.phase === 'setup');
    assert.equal(await pages[0].locator('#codenamesDuetSetup').isVisible(), true);
    assert.equal(await pages[0].locator('#codenamesDuetMission').isVisible(), false);
    await pages[0].locator('#codenamesDuetBegin').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload?.view?.phase === 'clue');

    const meta = await Promise.all(pages.map(page => page.evaluate(() => ({you: playerId, view: lastGameStatePayload.view}))));
    const cluerIndex = meta.findIndex(entry => entry.view.legal_actions.includes('clue'));
    assert.ok(cluerIndex >= 0, 'exactly one side gives the first clue');
    const cluer = pages[cluerIndex];
    const guesser = pages[1 - cluerIndex];
    for (const page of pages) {
      assert.equal(await page.locator('#codenamesDuetBoard .cnd-key').count(), 25, 'each player sees exactly one half of the key');
      assert.equal(await page.evaluate(() => lastGameStatePayload.view.board.every(card => card.keys === undefined)), true,
        'the payload never carries the partner half of the key');
    }

    await cluer.locator('#codenamesDuetClueWord').fill(await safeClue(cluer));
    await cluer.locator('#codenamesDuetClueNumber').selectOption('2');
    await cluer.locator('#codenamesDuetSendClue').click();
    await guesser.waitForFunction(() => lastGameStatePayload.view.phase === 'guess');
    assert.equal(await guesser.locator('#codenamesDuetEndTurn').isDisabled(), true);

    // Reconnect in the middle of a turn: state and private key come back, selection does not.
    await guesser.locator('.cnd-card').first().click();
    assert.equal(await guesser.locator('.cnd-card.cnd-selected').count(), 1);
    await guesser.reload();
    await guesser.waitForFunction(() => lastGameStatePayload?.view?.phase === 'guess');
    assert.equal(await guesser.locator('#codenamesDuetBoard .cnd-card').count(), 25);
    assert.equal(await guesser.locator('#codenamesDuetBoard .cnd-key').count(), 25);
    assert.equal(await guesser.locator('.cnd-card.cnd-selected').count(), 0);
    assert.equal(await guesser.locator('#codenamesDuetError').isVisible(), false);

    const picks = await cluer.evaluate(() => {
      const view = lastGameStatePayload.view;
      const find = identity => view.board.findIndex(card => card.key === identity && !card.agent_found);
      return {agent: find('agent'), bystander: find('bystander')};
    });
    await guesser.locator(`[data-cnd-index="${picks.agent}"]`).click();
    await guesser.locator('#codenamesDuetConfirmGuess').click();
    await guesser.waitForFunction(() => lastGameStatePayload.view.agents_found >= 1);
    assert.equal(await guesser.locator('#codenamesDuetEndTurn').isDisabled(), false);
    await guesser.locator(`[data-cnd-index="${picks.bystander}"]`).click();
    await guesser.locator('#codenamesDuetConfirmGuess').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload.view.phase === 'turn_end');

    // Round-end pause: nothing advances until every player confirms.
    await pages[0].locator('#codenamesDuetNext').click();
    await pages[0].waitForFunction(() => lastGameStatePayload.view.confirmations.length === 1);
    assert.equal(await pages[1].evaluate(() => lastGameStatePayload.view.phase), 'turn_end');
    await pages[1].locator('#codenamesDuetNext').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload.view.phase === 'clue' && lastGameStatePayload.view.turn === 2);

    // An active mission cannot be downloaded as a save file.
    const code = await cluer.evaluate(() => roomId);
    assert.equal((await cluer.request.get(`${base}/api/room/save?source_room_id=${code}`)).status(), 403);

    // Turn 2: the other side gives the clue. Touch an assassin to end the mission.
    const second = await Promise.all(pages.map(page => page.evaluate(() => ({you: playerId, view: lastGameStatePayload.view}))));
    const secondIndex = second.findIndex(entry => entry.view.legal_actions.includes('clue'));
    const cluer2 = pages[secondIndex];
    const guesser2 = pages[1 - secondIndex];
    await cluer2.locator('#codenamesDuetClueWord').fill(await safeClue(cluer2));
    await cluer2.locator('#codenamesDuetSendClue').click();
    await guesser2.waitForFunction(() => lastGameStatePayload.view.phase === 'guess');
    const assassin = await cluer2.evaluate(() => lastGameStatePayload.view.board.findIndex(card => card.key === 'assassin' && !card.agent_found));
    await guesser2.locator(`[data-cnd-index="${assassin}"]`).click();
    await guesser2.locator('#codenamesDuetConfirmGuess').click();
    for (const page of pages) await page.waitForFunction(() => lastGameStatePayload.view.phase === 'result');
    assert.equal(await guesser2.locator('#codenamesDuetResultTitle').textContent(), 'Mission failed');
    assert.equal(await guesser2.locator('#codenamesDuetBoard .cnd-key').count(), 50);

    // Play Again stays locked until every player confirms the debrief.
    await pages[0].locator('#codenamesDuetNext').click();
    await pages[0].waitForFunction(() => lastGameStatePayload.view.confirmations.length === 1);
    assert.equal(await pages[0].locator('#codenamesDuetNext').textContent(), 'Confirmed ✓');
    assert.notEqual(await pages[0].evaluate(() => currentRoomState.status), 'game_over');
    await pages[1].locator('#codenamesDuetNext').click();
    await pages[0].waitForFunction(() => currentRoomState.status === 'game_over');
    assert.equal((await cluer.request.get(`${base}/api/room/save?source_room_id=${code}`)).status(), 200);

    await pages[0].evaluate(() => socket.emit('room:start', {}));
    await pages[0].waitForFunction(() => lastGameStatePayload.view.phase === 'setup');
    assert.equal(await pages[0].locator('#codenamesDuetBoard').textContent(), '');
  } finally {
    for (const context of contexts) await context.close();
  }
}

async function checkTouch(browser) {
  for (const width of [320, 390]) {
    const context = await browser.newContext({viewport: {width, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 1});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await installActionCapture(page);
    await fixture(page, 'guess');
    await layout(page, `touch ${width}`);
    // The docked Room Control bar must sit above the game panel, never over it.
    const dock = await page.evaluate(() => {
      const controls = document.getElementById('roomControlsPanel').getBoundingClientRect();
      const panel = document.querySelector('.game-panel[data-game-theme="codenames_duet"]').getBoundingClientRect();
      return {controlsBottom: Math.round(controls.bottom), panelTop: Math.round(panel.top)};
    });
    assert.ok(dock.controlsBottom <= dock.panelTop, `touch ${width}px: Room Control bar (${dock.controlsBottom}) overlaps the game panel (${dock.panelTop})`);
    const client = await context.newCDPSession(page);
    const drag = async selector => {
      const box = await page.locator(selector).first().boundingBox();
      const point = {x: box.x + box.width / 2, y: box.y + box.height / 2};
      await client.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [point]});
      await client.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: point.x, y: point.y - 65}]});
      await client.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    };

    // A scroll that starts on a card must not select or submit it.
    await drag('.cnd-card');
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
    assert.equal((await emitted(page)).length, 0);
    await page.locator('.cnd-card').first().tap();
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 1);
    await page.locator('#codenamesDuetHeadline').tap();
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0, 'a tap on blank space cancels the selection');
    await page.locator('.cnd-card').first().tap();
    await page.locator('#codenamesDuetConfirmGuess').tap();
    assert.deepEqual(await emitted(page), [['guess', 0]]);

    // Tooltips answer a tap and clear themselves.
    await fixture(page, 'guess');
    await page.locator('#codenamesDuetKeyLabel').tap();
    assert.equal(await page.locator('#codenamesDuetTooltip').isVisible(), true);
    await page.waitForFunction(() => document.getElementById('codenamesDuetTooltip').hidden, {timeout: 4500});
    await page.locator('#codenamesDuetLegend').tap();
    assert.equal(await page.locator('#codenamesDuetTooltip').isVisible(), true);

    // Explain mode explains on tap and never acts; scrolling must not open it.
    await page.locator('#codenamesDuetExplainBtn').tap();
    assert.equal(await page.locator('#codenamesDuetExplainBtn').getAttribute('aria-pressed'), 'true');
    await drag('.cnd-card');
    assert.equal(await page.locator('dialog[open]').count(), 0, 'a scroll never opens an explanation');
    await page.locator('.cnd-card').first().tap();
    await page.locator('dialog.obg-explain-dialog[open]').waitFor();
    assert.ok((await page.locator('dialog.obg-explain-dialog .obg-explain-text').innerText()).includes(views.guess.board[0].word));
    assert.equal((await emitted(page)).length, 0);
    assert.equal(await page.locator('.cnd-card.cnd-selected').count(), 0);
    await page.keyboard.press('Escape');

    await page.locator('#codenamesDuetHintBtn').tap();
    await page.locator('dialog.obg-hint-dialog[open]').waitFor();
    assert.deepEqual(await dialogIssues(page, 'dialog.obg-hint-dialog[open]'), {outside: false, overflow: false}, `touch ${width}px Hint`);
    await page.keyboard.press('Escape');

    // Picture cards: a scroll never opens the large view, and a tap browses and confirms.
    await fixture(page, 'pic_guess');
    await layout(page, `touch ${width} pictures`);
    await drag('.cnd-card');
    assert.equal(await page.locator('#codenamesDuetPictureDialog[open]').count(), 0, 'a scroll never opens the large view');
    assert.equal((await emitted(page)).length, 0);
    await page.locator('.cnd-card').first().tap();
    await page.locator('#codenamesDuetPictureDialog[open]').waitFor();
    assert.deepEqual(await dialogIssues(page, '#codenamesDuetPictureDialog[open]'), {outside: false, overflow: false}, `touch ${width}px picture dialog`);
    await page.locator('#codenamesDuetPictureNext').tap();
    assert.equal(await page.locator('#codenamesDuetPictureTitle').textContent(), views.pic_guess.board[1].word);
    assert.equal((await emitted(page)).length, 0);
    await page.locator('#codenamesDuetPictureGuess').tap();
    assert.deepEqual(await emitted(page), [['guess', 1]]);

    await page.screenshot({path: `${output}/${width}-touch.png`, fullPage: true});
    assert.deepEqual(errors, [], `touch ${width}px page errors`);
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? {headless: true, executablePath: process.env.CHROME_PATH}
    : {channel: 'chrome', headless: true});
  try {
    await checkFixtures(browser);
    await checkPictures(browser);
    await checkLive(browser);
    await checkLivePictures(browser);
    await checkTouch(browser);
    console.log('Codenames: Duet — 320/390/1024/1440px layouts, lazy loading, Help/Explain/Hint, selection and cancel rules, '
      + 'private keys, Words and Pictures decks with the large picture view, live 2-player games with reconnect and save '
      + 'protection, and mobile touch/scroll checks passed.');
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
