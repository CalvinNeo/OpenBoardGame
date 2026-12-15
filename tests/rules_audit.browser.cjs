const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8797';
const output = 'tmp/rules-audit-ui';
const widths = [320, 390, 1024, 1440];
const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json
from game.catan_starfarers import CatanStarfarersGame
from game.istanbul import IstanbulGame
from tests.test_catan_starfarers_game import CatanStarfarersGameTests, move_supply_to_hand
from tests.test_istanbul_warehouse import IstanbulMosqueTests

star_tests = CatanStarfarersGameTests()
star_build = star_tests.make_state()
star_build['phase'] = 'trade_build'
star_build['board']['ships']['ship-p0-1']['node_id'] = 'n05'
for resource in ('ore', 'fuel', 'carbon', 'food', 'goods'):
    move_supply_to_hand(star_build, 'p0', resource, 3)
star_tests.set_upgrades(star_build, 'freight', 5)
star_flight = star_tests.make_state()
ship_id = star_tests.enter_flight(star_flight, 'n08', 2, ship_kind='trade')
star_tests.set_upgrades(star_flight, 'freight', 1)
assert CatanStarfarersGame.apply_action(star_flight, 'p0', {
    'type': 'move_ship_step', 'ship_id': ship_id, 'node_id': 'n08-dock',
})[1] is None

istanbul_tests = IstanbulMosqueTests()
istanbul, tiles = istanbul_tests.make_state(3)
player = istanbul['players']['p1']
player['goods'].update(red=2, green=1)
istanbul['player_meta']['p1']['name'] = 'Merchant'
istanbul['phase'] = 'action'
player['merchant_pos'] = tiles[15]
views = {'mosque': IstanbulGame.get_public_view(istanbul, 'p1')}
player['lira'] = 4
player['mosque_tiles'].update(red=True, green=True, yellow=True)
player['assistants_on_board'] = [tiles[2]]
istanbul['pending'] = {'type': 'dice', 'roll': 7, 'dice': [2, 5], 'context': {'type': 'black_market'}}
views['dice'] = IstanbulGame.get_public_view(istanbul, 'p1')
player['goods']['green'] = player['capacity']
istanbul['pending'] = {'type': 'warehouse_bonus'}
views['warehouse'] = IstanbulGame.get_public_view(istanbul, 'p1')
views['star_build'] = CatanStarfarersGame.get_public_view(star_build, 'p0')
views['star_flight'] = CatanStarfarersGame.get_public_view(star_flight, 'p0')
print(json.dumps(views))
`], { encoding: 'utf8' }));

async function show(page, gameId, key) {
  await page.evaluate(async ({ gameId, view }) => {
    socket.disconnect();
    await ensureGameAssets(gameId);
    playerId = view.you;
    roomSessionReady = true;
    renderRoomState({ room_id: 'rules-audit-fixture', game_type: gameId, status: 'in_game', players: view.players, host_id: view.you });
    setGamePanelVisibility(gameId);
    renderGameState({ room_id: 'rules-audit-fixture', game_type: gameId, view });
    setRoomControlsCollapsed(true);
    window.rulesAuditActions = [];
    sendAction = action => rulesAuditActions.push(action);
  }, { gameId, view: views[key] });
  await page.locator(gameId === 'istanbul' ? '#istanbulPanel' : '#catanStarfarersPanel').waitFor({ state: 'visible' });
}

async function checkLayout(page, prefix, label) {
  const issues = await page.evaluate(prefix => {
    const help = document.getElementById(prefix + 'HelpBtn').getBoundingClientRect();
    const reconnect = document.getElementById('gameReconnectBtn').getBoundingClientRect();
    const panel = document.getElementById(prefix + 'Panel');
    const elements = [...panel.querySelectorAll('button, select'), ...document.querySelectorAll('dialog[open] button')];
    const clipped = elements.filter(element => {
      const box = element.getBoundingClientRect();
      return box.width && box.height && (box.left < -1 || box.right > innerWidth + 1 || element.scrollWidth > element.clientWidth + 2);
    }).map(element => element.id || element.textContent);
    return { pageOverflow: document.documentElement.scrollWidth > innerWidth,
      splitHeader: Math.abs(help.top + help.height / 2 - reconnect.top - reconnect.height / 2) > 3, clipped };
  }, prefix);
  assert.deepEqual(issues, { pageOverflow: false, splitHeader: false, clipped: [] }, label);
}

async function click(page, locator) {
  if (page.viewportSize().width < 500) await locator.tap();
  else await locator.click();
}

async function checkHelp(page, gameId, prefix, chapter, rule) {
  await click(page, page.locator(`#${prefix}HelpBtn`));
  const dialog = page.locator(`dialog[data-obg-help-game="${gameId}"][open]`);
  await dialog.waitFor();
  await click(page, dialog.locator('[data-obg-help-lang="en"]'));
  await click(page, dialog.getByRole('tab', { name: chapter }));
  assert.match(await dialog.textContent(), rule);
  await checkLayout(page, prefix, gameId + ' Help');
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
}

async function checkStarfarers(page, width) {
  const prefix = 'catanStarfarers';
  await show(page, 'catan_starfarers', 'star_build');
  assert.equal(await page.locator('.catan-starfarers-planet').count(), 36);
  await checkLayout(page, prefix, `Starfarers build ${width}`);
  const freight = page.locator('.catan-starfarers-build-card').filter({ hasText: 'Freight' });
  assert.match(await freight.textContent(), /5\/5/);
  assert.equal(await freight.locator('button').isDisabled(), true);
  await click(page, page.locator('.catan-starfarers-build-card').filter({ hasText: 'Colony Ship' }).locator('button'));
  const options = page.locator('#catanStarfarersLaunch select');
  assert.equal(await options.locator('option').count(), 3);
  assert.equal(await page.locator('#catanStarfarersConfirmLaunch').isDisabled(), true);
  const site = views.star_build.launch_options[1];
  const mapNode = page.locator(`[data-catan-starfarers-node="${site.node_id}"]`);
  await mapNode.scrollIntoViewIfNeeded();
  await click(page, mapNode.locator('circle').nth(1));
  assert.equal(await options.inputValue(), site.node_id);
  await checkLayout(page, prefix, `Starfarers launch ${width}`);
  await click(page, page.locator('#catanStarfarersConfirmLaunch'));
  assert.deepEqual(await page.evaluate(() => rulesAuditActions), [{
    type: 'build_ship', ship_type: 'colony', spaceport_id: site.spaceport_id, node_id: site.node_id,
  }]);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#catanStarfarersLaunch').isVisible(), false);
  await click(page, page.locator('#catanStarfarersMapOrigin'));
  const map = page.locator('#catanStarfarersMapWrap');
  const svg = page.locator('#catanStarfarersMap');
  assert.equal(await svg.evaluate(node => node.getBoundingClientRect().width), 1000);
  if (width >= 500) {
    if (await map.evaluate(node => node.scrollWidth <= node.clientWidth)) {
      await click(page, page.locator('#catanStarfarersMapZoomIn'));
    }
    await map.scrollIntoViewIfNeeded();
    const box = await map.boundingBox();
    const x = box.x + box.width * 0.7;
    const y = box.y + 60;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(box.x - 4, y, { steps: 10 });
    await page.mouse.up();
    assert.ok(await map.evaluate(node => node.scrollLeft) > 0);
    assert.equal(await page.evaluate(() => rulesAuditActions.length), 1);
  }
  await click(page, page.locator('#catanStarfarersMapFit'));
  assert.equal(await map.evaluate(node => node.scrollLeft), 0);
  assert.ok(await map.evaluate(node => node.scrollWidth <= node.clientWidth));
  await show(page, 'catan_starfarers', 'star_flight');
  assert.equal(await page.getByRole('button', { name: 'Finish This Ship' }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'End Flight' }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: /Establish Station/ }).isEnabled(), true);
  await checkLayout(page, prefix, `Starfarers dock ${width}`);
  await click(page, page.locator('#catanStarfarersExplainBtn'));
  await click(page, page.getByRole('button', { name: /Establish Station/ }));
  assert.equal(await page.evaluate(() => rulesAuditActions.length), 0);
  assert.match(await page.locator('#catanStarfarersExplainContent').textContent(), /five docks/);
  await page.keyboard.press('Escape');
  await click(page, page.getByRole('button', { name: /Establish Station/ }));
  assert.equal((await page.evaluate(() => rulesAuditActions[0])).type, 'establish_trade_station');
  await checkHelp(page, 'catan_starfarers', prefix, /Building/, /either free site/);
  await page.locator('#catanStarfarersMap').screenshot({ path: `${output}/starfarers-${width}.png` });
}

async function checkIstanbul(page, width) {
  await show(page, 'istanbul', 'mosque');
  await click(page, page.locator('#istanbulMosquesToggle'));
  assert.match(await page.locator('#istanbulMosques').textContent(), /2 \/ 3 \/ 4/);
  await checkLayout(page, 'istanbul', `Istanbul stacks ${width}`);
  await click(page, page.locator('#istanbulMosquesToggle'));
  assert.match(await page.locator('#istanbulMosqueredBtn').textContent(), /2 \/ 付 1/);
  assert.equal(await page.locator('#istanbulMosquegreenBtn').isDisabled(), true);
  await click(page, page.locator('#istanbulMosqueredBtn'));
  assert.deepEqual(await page.evaluate(() => rulesAuditActions), [{ type: 'location_action', color: 'red' }]);
  await show(page, 'istanbul', 'dice');
  assert.match(await page.locator('#istanbulActionHint').textContent(), /2 \+ 5 = 7/);
  await checkLayout(page, 'istanbul', `Istanbul dice ${width}`);
  await click(page, page.locator('#istanbulExplainBtn'));
  await click(page, page.locator('#istanbulDiceSetFour0'));
  assert.equal(await page.evaluate(() => rulesAuditActions.length), 0);
  await page.keyboard.press('Escape');
  await click(page, page.locator('#istanbulDiceSetFour0'));
  await click(page, page.locator('[id^="istanbulYellowReturn"]').first());
  assert.deepEqual(await page.evaluate(() => rulesAuditActions.map(action => action.type)), ['dice_modify', 'mosque_return_assistant']);
  await page.locator('#istanbulActionControls').screenshot({ path: `${output}/istanbul-${width}.png` });
  await show(page, 'istanbul', 'warehouse');
  assert.equal(await page.locator('#istanbulWarehouseBonusgreen').isDisabled(), true);
  await click(page, page.locator('#istanbulWarehouseBonusblue'));
  await click(page, page.locator('#istanbulWarehouseBonusSkip'));
  assert.deepEqual(await page.evaluate(() => rulesAuditActions), [{ type: 'warehouse_bonus', good: 'blue' }, { type: 'warehouse_bonus' }]);
  await checkHelp(page, 'istanbul', 'istanbul', /Mosque tiles/, /pay only one/);
}

(async () => {
  mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    for (const width of widths) {
      const page = await browser.newPage({ viewport: { width, height: width < 500 ? 820 : 900 }, hasTouch: width < 500 });
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof ensureGameAssets === 'function');
      await checkStarfarers(page, width);
      await checkIstanbul(page, width);
      await page.close();
      console.log(`PASS Starfarers and Istanbul @ ${width}px`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
