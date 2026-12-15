const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = path.resolve(root, process.env.IOC_TEST_OUTPUT || 'tmp/isle-of-cats-ui-qa');
fs.mkdirSync(output, { recursive: true });
const widths = (process.env.IOC_WIDTHS || '1024').split(',').map((value) => Number(value.trim())).filter(Boolean);
const maxSteps = Number(process.env.IOC_MAX_STEPS || 1500);

async function step(page) {
  return await page.evaluate(() => {
    const byId = (id) => document.getElementById(id);
    const overlay = byId('isleOfCatsOverlay');
    const placeBar = byId('isleOfCatsPlaceBar');
    const actions = byId('isleOfCatsActions');
    const cardsBox = byId('isleOfCatsCards');
    const title = byId('isleOfCatsCardsTitle') ? byId('isleOfCatsCardsTitle').textContent : '';
    const cards = [...cardsBox.querySelectorAll('.ioc-card')].filter((card) => !card.disabled);
    const pressed = cards.filter((card) => card.getAttribute('aria-pressed') === 'true');
    const primary = actions ? [...actions.querySelectorAll('button')].find((button) => button.classList.contains('ioc-primary')) : null;

    if (overlay && !overlay.classList.contains('hidden')) {
      const buttons = [...overlay.querySelectorAll('button')];
      const enabledPrimary = buttons.find((button) => button.classList.contains('ioc-primary') && !button.disabled);
      if (enabledPrimary) { enabledPrimary.click(); return 'overlay'; }
      const choice = buttons.find((button) => button.classList.contains('ioc-choice') && !button.disabled);
      if (choice) { choice.click(); return 'choice'; }
      const mini = buttons.find((button) => button.classList.contains('ioc-mini-button') && !button.disabled);
      if (mini) { mini.click(); return 'overlay-mini'; }
      return null;
    }

    if (placeBar && !placeBar.classList.contains('hidden')) {
      const place = [...placeBar.querySelectorAll('button')].find((button) => button.classList.contains('ioc-primary'));
      if (place && !place.disabled) { place.click(); window.__iocAnchorTry = 0; return 'place'; }
      const cells = [...document.querySelectorAll('#isleOfCatsBoat [data-ioc-cell]')].filter((cell) => !cell.classList.contains('ioc-cell-tile'));
      window.__iocAnchorTry = (window.__iocAnchorTry || 0) + 1;
      if (window.__iocAnchorTry > cells.length + 2) {
        const cancel = [...placeBar.querySelectorAll('button')].find((button) => button.classList.contains('ioc-cancel'));
        if (cancel) { cancel.click(); window.__iocAnchorTry = 0; return 'cancel-place'; }
      }
      const pick = cells[window.__iocAnchorTry % Math.max(1, cells.length)];
      if (pick) { pick.click(); return 'anchor'; }
      return null;
    }

    if (/Draft|轮抽/.test(title)) {
      if (pressed.length < 2) {
        const unpressed = cards.filter((card) => card.getAttribute('aria-pressed') !== 'true');
        const next = unpressed.find((card) => card.classList.contains('ioc-card-rescue')) || unpressed[0];
        if (next) { next.click(); return 'draft-select'; }
      }
      if (primary && !primary.disabled) { primary.click(); return 'draft-keep'; }
      return null;
    }

    if (/Buy|购买/.test(title)) {
      const isRescue = (card) => card.classList.contains('ioc-card-rescue');
      const ordered = cards.filter((card) => card.getAttribute('aria-pressed') !== 'true')
        .sort((a, b) => Number(isRescue(b)) - Number(isRescue(a)));
      for (const card of ordered.slice(0, 3)) {
        card.click();
        const button = [...actions.querySelectorAll('button')].find((node) => node.classList.contains('ioc-primary'));
        if (button && button.disabled) { card.click(); break; }
      }
      const button = [...actions.querySelectorAll('button')].find((node) => node.classList.contains('ioc-primary'));
      if (button && !button.disabled) { button.click(); return 'buy'; }
      return null;
    }

    if (/Declare|声明/.test(title)) {
      const unpressed = cards.filter((card) => card.getAttribute('aria-pressed') !== 'true');
      if (unpressed.length) { unpressed.forEach((card) => card.click()); return 'declare-select'; }
      if (primary && !primary.disabled) { primary.click(); return 'declare'; }
      return null;
    }

    const fieldButton = [...document.querySelectorAll('.ioc-field .ioc-mini-button')].find((button) => !button.disabled);
    if (fieldButton) { fieldButton.click(); return 'pick-cat'; }
    const mapButton = actions ? [...actions.querySelectorAll('.ioc-mini-button')].find((button) => !button.disabled) : null;
    if (mapButton) { mapButton.click(); return 'map-treasure'; }
    const pass = actions ? [...actions.querySelectorAll('button')].find((button) => !button.disabled && /Pass|放弃|Skip|跳过/.test(button.textContent)) : null;
    if (pass) { pass.click(); return 'pass'; }
    const handCard = cards[0];
    if (handCard) { handCard.click(); return 'hand-card'; }
    return null;
  });
}

async function hideRoomControls(page) {
  await page.evaluate(() => {
    const panel = document.getElementById('roomControlsPanel');
    if (!panel || panel.classList.contains('collapsed')) return;
    const toggle = document.getElementById('roomControlsToggleBtn');
    if (toggle && toggle.offsetParent !== null && toggle.getAttribute('aria-expanded') === 'true') { toggle.click(); return; }
    const collapse = document.getElementById('roomControlsCollapseBtn');
    if (collapse && collapse.offsetParent !== null) collapse.click();
  });
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => document.getElementById('roomControlsPanel')?.classList.contains('collapsed')), true, 'Room Control should collapse');
}

async function checkHelp(page, tag) {
  await page.click('#isleOfCatsHelpBtn');
  await page.waitForSelector('dialog.obg-help-dialog[open]', { timeout: 5000 });
  const info = await page.evaluate(() => {
    const dialog = document.querySelector('dialog.obg-help-dialog[open]');
    const rect = dialog.getBoundingClientRect();
    return {
      tabs: [...dialog.querySelectorAll('[data-obg-help-tab]')].map((button) => button.textContent.trim()),
      fits: rect.left >= -1 && rect.right <= window.innerWidth + 1 && rect.top >= -1 && rect.bottom <= window.innerHeight + 1,
      overflowX: dialog.scrollWidth > dialog.clientWidth + 1,
    };
  });
  assert.ok(info.tabs.length >= 3, 'Help should expose at least three sections');
  assert.equal(info.fits, true, 'Help dialog should fit the viewport');
  assert.equal(info.overflowX, false, 'Help dialog should not scroll horizontally');
  const tabIds = await page.evaluate(() => [...document.querySelectorAll('dialog.obg-help-dialog[open] [data-obg-help-tab]')].map((button) => button.dataset.obgHelpTab));
  let figureCount = 0;
  for (const id of tabIds) {
    await page.click('dialog.obg-help-dialog[open] [data-obg-help-tab="' + id + '"]');
    await page.waitForTimeout(200);
    const images = await page.evaluate(async () => {
      const dialog = document.querySelector('dialog.obg-help-dialog[open]');
      const list = [...dialog.querySelectorAll('figure img')];
      await Promise.all(list.map((img) => (img.complete ? Promise.resolve() : new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      }))));
      return list.map((img) => ({ src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0 }));
    });
    images.forEach((image) => assert.ok(image.ok, 'Help image failed to load: ' + image.src));
    figureCount += images.length;
  }
  assert.ok(figureCount >= 5, 'Help should include annotated screenshots, found ' + figureCount);
  await page.screenshot({ path: path.join(output, tag + '-help.png') });
  await page.evaluate(() => {
    const dialog = document.querySelector('dialog.obg-help-dialog[open]');
    const focusable = dialog.querySelector('button');
    if (focusable) focusable.focus();
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => !document.querySelector('dialog.obg-help-dialog[open]')), true, 'Escape should close Help');
  return info;
}

async function checkExplain(page, tag) {
  await page.click('#isleOfCatsExplainBtn');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.getElementById('isleOfCatsExplainBtn').getAttribute('aria-pressed')), 'true');
  const target = await page.evaluate(() => {
    const node = document.querySelector('#isleOfCatsPanel [data-ioc-explain]');
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  assert.ok(target, 'Explain mode needs at least one describable element');
  await page.mouse.click(target.x, target.y);
  await page.waitForSelector('dialog.obg-explain-dialog[open]', { timeout: 5000 });
  const text = await page.evaluate(() => document.querySelector('dialog.obg-explain-dialog .obg-explain-text')?.textContent || '');
  assert.ok(text.trim().length > 0, 'Explain dialog should show an explanation');
  await page.screenshot({ path: path.join(output, tag + '-explain.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => !document.querySelector('dialog.obg-explain-dialog[open]') && document.getElementById('isleOfCatsExplainBtn').getAttribute('aria-pressed') === 'false'), true, 'Escape should leave Explain mode');
  return text;
}

async function checkPlacement(page, tag) {
  const ghost = () => page.evaluate(() => [...document.querySelectorAll('#isleOfCatsBoat [data-ioc-cell]')]
    .filter((cell) => cell.classList.contains('ioc-cell-ghost-ok') || cell.classList.contains('ioc-cell-ghost-bad'))
    .map((cell) => cell.dataset.iocCell)
    .sort().join('|'));
  const clickBar = (index) => page.evaluate((position) => {
    const buttons = [...document.getElementById('isleOfCatsPlaceBar').querySelectorAll('button')];
    if (!buttons[position]) return false;
    buttons[position].click();
    return true;
  }, index);

  const bar = await page.evaluate(() => [...document.getElementById('isleOfCatsPlaceBar').querySelectorAll('button')].map((button) => ({
    text: button.textContent.trim(),
    aria: button.getAttribute('aria-label'),
    tip: button.dataset.iocTip || null,
    cls: button.className,
  })));
  assert.equal(bar.length, 8, 'Place bar should expose rotate, flip, four arrows, place and cancel');
  bar.slice(0, 6).forEach((button) => {
    assert.ok(button.aria && button.aria.length > 0, 'Symbol button needs an accessible name: ' + button.text);
    assert.ok(button.tip, 'Symbol button needs an Explain entry: ' + button.text);
  });

  const initial = await ghost();
  assert.ok(initial.length > 0, 'Ghost preview should be visible while placing');
  for (let i = 0; i < 4; i += 1) await clickBar(0);
  assert.equal(await ghost(), initial, 'Four rotations should restore the tile');
  for (let i = 0; i < 2; i += 1) await clickBar(1);
  assert.equal(await ghost(), initial, 'Two flips should restore the tile');
  await clickBar(2);
  const moved = await ghost();
  assert.notEqual(moved, initial, 'Arrow buttons should move the tile');
  await clickBar(5);
  assert.equal(await ghost(), initial, 'Opposite arrows should restore the position');
  for (let i = 0; i < 4; i += 1) { await page.keyboard.press('r'); await page.waitForTimeout(80); }
  assert.equal(await ghost(), initial, 'Keyboard rotation should match the button');
  await page.screenshot({ path: path.join(output, tag + '-place.png') });

  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.getElementById('isleOfCatsPlaceBar').classList.contains('hidden')), true, 'Escape should cancel placing');
  const reentered = await page.evaluate(() => {
    const button = [...document.querySelectorAll('.ioc-field .ioc-mini-button')].find((node) => !node.disabled);
    if (!button) return false;
    button.click();
    return true;
  });
  assert.equal(reentered, true, 'A cancelled tile should stay selectable');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => !document.getElementById('isleOfCatsPlaceBar').classList.contains('hidden')), true, 'Place bar should return after reselecting a tile');

  const cells = await page.evaluate(() => [...document.querySelectorAll('#isleOfCatsBoat [data-ioc-cell]')]
    .filter((cell) => !cell.classList.contains('ioc-cell-tile'))
    .map((cell) => cell.dataset.iocCell));
  let placed = false;
  for (let i = 0; i < cells.length + 2 && !placed; i += 1) {
    const ready = await page.evaluate(() => {
      const button = [...document.getElementById('isleOfCatsPlaceBar').querySelectorAll('button')].find((node) => node.classList.contains('ioc-primary'));
      return Boolean(button && !button.disabled);
    });
    if (ready) {
      await page.evaluate(() => { [...document.getElementById('isleOfCatsPlaceBar').querySelectorAll('button')].find((node) => node.classList.contains('ioc-primary')).click(); });
      placed = true;
      break;
    }
    await page.evaluate((key) => {
      const cell = document.querySelector('#isleOfCatsBoat [data-ioc-cell="' + key + '"]');
      if (cell) cell.click();
    }, cells[i % Math.max(1, cells.length)]);
    await page.waitForTimeout(90);
  }
  assert.equal(placed, true, 'The tile should be placeable somewhere on the boat');
  return { buttons: bar.map((button) => button.aria) };
}

async function checkDock(page, tag) {
  await page.mouse.move(4, 4);
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const docked = await page.evaluate(() => ({
    hidden: document.getElementById('isleOfCatsOverlay').classList.contains('hidden'),
    chips: [...document.querySelectorAll('#isleOfCatsStatus button')].map((button) => button.textContent.trim()),
  }));
  assert.equal(docked.hidden, true, 'Escape should dock the summary dialog');
  assert.ok(docked.chips.some((label) => /结算|Summary/.test(label)), 'A chip should reopen the docked summary');
  await page.screenshot({ path: path.join(output, tag + '-docked.png') });
  await page.evaluate(() => {
    const chip = [...document.querySelectorAll('#isleOfCatsStatus button')].find((button) => /结算|Summary/.test(button.textContent));
    if (chip) chip.click();
  });
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => !document.getElementById('isleOfCatsOverlay').classList.contains('hidden')), true, 'The chip should reopen the summary');
}

async function run(width) {
  const tag = 'ioc-' + width;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const dpr = Number(process.env.IOC_DPR || (width <= 720 ? 3 : 2));
  const context = await browser.newContext({ viewport: { width: width, height: width < 500 ? 780 : 900 }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  const pageErrors = [];
  const badResponses = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400 && !/favicon/.test(response.url())) badResponses.push(response.status() + ' ' + response.url());
  });

  await page.goto(base);
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  await page.evaluate(([game, name]) => socket.emit('room:create', { name: name, game_type: game }), ['isle_of_cats', 'IOC browser ' + width]);
  await page.waitForFunction(() => roomSessionReady && currentGameType === 'isle_of_cats');
  await page.waitForFunction(() => isGameAssetsLoaded('isle_of_cats'));
  for (let i = 0; i < 2; i += 1) {
    await page.evaluate(() => socket.emit('room:add_bot', { room_id: roomId }));
    await page.waitForFunction((count) => currentRoomState.players.length === count, i + 2);
  }
  await page.evaluate(() => socket.emit('room:ready', { room_id: roomId, ready: true }));
  await page.waitForFunction(() => !document.getElementById('startBtn').disabled);
  await page.evaluate(() => socket.emit('room:start', { room_id: roomId }));
  await page.waitForFunction(() => currentRoomState.status === 'in_game');
  await page.waitForSelector('#isleOfCatsTable:not(.hidden)');
  await hideRoomControls(page);

  const board = await page.evaluate(() => ({
    cells: document.querySelectorAll('#isleOfCatsBoat [data-ioc-cell]').length,
    rats: document.querySelectorAll('#isleOfCatsBoat .ioc-cell-rat').length,
    maps: document.querySelectorAll('#isleOfCatsBoat .ioc-cell-map').length,
  }));
  assert.equal(board.cells, 142, 'The boat should render 142 squares');
  assert.equal(board.rats, 19, 'The boat should render 19 rats');
  assert.equal(board.maps, 5, 'The boat should render 5 treasure maps');

  const readLayout = () => page.evaluate(() => {
    const boat = document.getElementById('isleOfCatsBoat');
    const rect = boat.querySelector('.ioc-cell').getBoundingClientRect();
    return {
      stacked: boat.classList.contains('ioc-boat-stacked'),
      portrait: boat.classList.contains('ioc-boat-portrait'),
      cols: getComputedStyle(boat).gridTemplateColumns.split(' ').length,
      halves: boat.querySelectorAll('.ioc-boat-half').length,
      cell: Math.round(rect.width),
      marks: boat.querySelectorAll('.ioc-cell-mark').length,
      legend: document.querySelectorAll('#isleOfCatsLegend .ioc-legend-item').length,
      label: document.getElementById('isleOfCatsZoomBtn').textContent,
    };
  });
  const layout = await readLayout();
  assert.equal(layout.halves, 2, 'The boat should render as two halves');
  assert.equal(layout.marks, 24, 'Rats and maps should render as vector marks');
  assert.equal(layout.legend, 7, 'The legend should list the seven rooms');
  if (width <= 560) {
    assert.equal(layout.portrait, true, 'Phones should show the rotated portrait board');
    assert.equal(layout.cols, 9, 'The portrait board should have nine columns');
    assert.ok(layout.cell >= 22, 'Portrait cells should be at least 22px, got ' + layout.cell);
  } else if (width <= 720) {
    assert.equal(layout.stacked, true, 'Small tablets should stack the two halves');
    assert.equal(layout.cols, 11, 'The stacked board should have eleven columns');
  } else {
    assert.equal(layout.portrait, false, 'Wide screens should not rotate the board');
    assert.equal(layout.stacked, false, 'Wide screens should keep a single row');
    assert.equal(layout.cols, 22, 'The wide board should have 22 columns');
  }
  if (width <= 720) {
    await page.click('#isleOfCatsZoomBtn');
    await page.waitForTimeout(200);
    const flipped = await readLayout();
    assert.equal(flipped.portrait, !layout.portrait, 'The button should switch between portrait and landscape');
    await page.click('#isleOfCatsZoomBtn');
    await page.waitForTimeout(200);
    const restored = await readLayout();
    assert.equal(restored.portrait, layout.portrait, 'The button should switch back');
  }

  const hintButtons = await page.evaluate(() => {
    const rect = (id) => {
      const node = document.getElementById(id);
      if (!node) return null;
      const bounds = node.getBoundingClientRect();
      return { left: bounds.left, right: bounds.right, middle: bounds.top + bounds.height / 2, width: bounds.width, height: bounds.height };
    };
    return { hint: rect('isleOfCatsHintBtn'), help: rect('isleOfCatsHelpBtn') };
  });
  assert.ok(hintButtons.hint && hintButtons.hint.width > 0, 'The Hint button should be visible');
  assert.ok(hintButtons.help && hintButtons.help.width > 0, 'The Help button should be visible');
  assert.ok(hintButtons.hint.right <= hintButtons.help.left + 1, 'Hint should sit to the left of the Help question mark');
  assert.ok(Math.abs(hintButtons.hint.middle - hintButtons.help.middle) <= 3, 'Hint and Help should share a row');

  await page.click('#isleOfCatsHintBtn');
  await page.waitForSelector('dialog.obg-hint-dialog[open]');
  const hint = await page.evaluate(() => {
    const dialog = document.querySelector('dialog.obg-hint-dialog[open]');
    if (!dialog) return null;
    const body = dialog.querySelector('.obg-help-body');
    const rect = dialog.getBoundingClientRect();
    return {
      summary: [...body.querySelectorAll('.ioc-hint-summary li')].map((node) => node.textContent),
      items: [...body.querySelectorAll('.ioc-hint-item')].map((node) => ({
        level: node.querySelector('.ioc-hint-level')?.textContent || '',
        title: node.querySelector('strong')?.textContent || '',
        reason: node.querySelector('p')?.textContent || '',
      })),
      fits: rect.left >= -1 && rect.right <= window.innerWidth + 1 && rect.top >= -1 && rect.bottom <= window.innerHeight + 1,
      expanded: document.getElementById('isleOfCatsHintBtn').getAttribute('aria-expanded'),
      text: body.innerText,
    };
  });
  assert.ok(hint, 'Clicking Hint should open the hint dialog');
  assert.equal(hint.expanded, 'true', 'The Hint button should report its open state');
  assert.ok(hint.summary.length >= 3, 'The hint should summarise the situation');
  assert.ok(hint.items.length >= 1, 'The hint should list at least one suggestion');
  hint.items.forEach((item) => {
    assert.ok(item.level.length > 0, 'Every suggestion needs a priority label');
    assert.ok(item.title.length > 0, 'Every suggestion needs a title');
  });
  assert.ok(hint.items.some((item) => item.reason.length > 0), 'Suggestions should explain why');
  assert.equal(hint.fits, true, 'The hint dialog should fit the viewport');
  await page.click('dialog.obg-hint-dialog[open] [data-obg-help-lang="en"]');
  const english = await page.evaluate(() => {
    const body = document.querySelector('dialog.obg-hint-dialog[open] .obg-help-body');
    return { lang: body.lang, text: body.innerText };
  });
  assert.equal(english.lang, 'en', 'The shared language switch should repaint the hint');
  assert.match(english.text, /Day \d of 5/, 'The English hint should summarise the day');
  assert.notEqual(english.text, hint.text, 'The English hint should differ from the Chinese one');
  await page.click('dialog.obg-hint-dialog[open] [data-obg-help-lang="zh"]');
  assert.equal(await page.evaluate(() => document.querySelector('dialog.obg-hint-dialog[open] .obg-help-body').innerText), hint.text, 'Switching back should restore the Chinese hint');
  await page.screenshot({ path: path.join(output, tag + '-hint.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => !document.querySelector('dialog.obg-hint-dialog[open]') && document.getElementById('isleOfCatsHintBtn').getAttribute('aria-expanded') === 'false'), true, 'Escape should close the hint dialog');

  const help = await checkHelp(page, tag);
  const explain = await checkExplain(page, tag);

  let placement = null;
  let dayDocked = false;
  let finalDocked = false;
  let steps = 0;
  let finished = false;
  const overflow = [];
  while (steps < maxSteps) {
    const info = await page.evaluate(() => {
      const overlay = document.getElementById('isleOfCatsOverlay');
      const overlayOpen = Boolean(overlay && !overlay.classList.contains('hidden'));
      return {
        overlayOpen: overlayOpen,
        heading: overlayOpen ? (overlay.querySelector('.ioc-dialog h3')?.textContent || '') : '',
        placeBar: !document.getElementById('isleOfCatsPlaceBar').classList.contains('hidden'),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        status: currentRoomState ? currentRoomState.status : '',
      };
    });
    if (info.scrollWidth > info.innerWidth + 1) overflow.push({ step: steps, scrollWidth: info.scrollWidth, innerWidth: info.innerWidth });
    if (info.status === 'game_over') { finished = true; break; }
    if (info.placeBar && !placement) {
      placement = await checkPlacement(page, tag);
      steps += 1;
      await page.waitForTimeout(150);
      continue;
    }
    if (info.overlayOpen && /天结束|is over/.test(info.heading) && !dayDocked) {
      await checkDock(page, tag + '-day');
      dayDocked = true;
      steps += 1;
      continue;
    }
    if (info.overlayOpen && /终局计分|Final scoring/.test(info.heading) && !finalDocked) {
      await checkDock(page, tag + '-final');
      finalDocked = true;
      steps += 1;
      continue;
    }
    const did = await step(page);
    if (!did) await page.waitForTimeout(350);
    steps += 1;
    await page.waitForTimeout(120);
  }

  if (!finished && process.env.IOC_DEBUG) {
    console.error(JSON.stringify(await page.evaluate(() => ({
      width: window.innerWidth,
      status: currentRoomState ? currentRoomState.status : '',
      cardsTitle: document.getElementById('isleOfCatsCardsTitle')?.textContent || '',
      statusText: document.getElementById('isleOfCatsStatus')?.textContent || '',
      overlayOpen: !document.getElementById('isleOfCatsOverlay').classList.contains('hidden'),
      overlayHeading: document.querySelector('#isleOfCatsOverlay .ioc-dialog h3')?.textContent || '',
      hintOpen: Boolean(document.querySelector('dialog.obg-hint-dialog[open]')),
      placeBar: !document.getElementById('isleOfCatsPlaceBar').classList.contains('hidden'),
      actions: [...document.querySelectorAll('#isleOfCatsActions button')].map((button) => button.textContent.trim() + (button.disabled ? ' (disabled)' : '')),
      cards: [...document.querySelectorAll('#isleOfCatsCards .ioc-card')].map((card) => card.textContent.trim().slice(0, 24) + (card.disabled ? ' (disabled)' : '')),
      fields: document.querySelectorAll('.ioc-field .ioc-mini-button:not(:disabled)').length,
    })), null, 1));
  }
  assert.equal(finished, true, 'The scripted game should reach game over');
  assert.equal(dayDocked, true, 'The day-end dialog should have been exercised');
  assert.equal(finalDocked, true, 'The final dialog should have been exercised');
  assert.deepEqual(overflow, [], 'No horizontal page overflow');

  await hideRoomControls(page);
  const final = await page.evaluate(() => {
    const overlay = document.getElementById('isleOfCatsOverlay');
    const dialog = overlay.querySelector('.ioc-dialog');
    const rect = dialog ? dialog.getBoundingClientRect() : null;
    const subRows = [...overlay.querySelectorAll('.ioc-score-sub')].map((node) => node.textContent);
    return {
      rect: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      placeholders: subRows.filter((text) => /^(LESSON|课程卡|PUBLIC LESSON|公共课程卡) \d+/.test(text)),
      subRows: subRows.length,
      tiles: document.querySelectorAll('#isleOfCatsBoat .ioc-cell-tile').length,
    };
  });
  if (process.env.IOC_DEBUG) console.error(JSON.stringify({ width: width, steps: steps, placement: placement, final: final }, null, 1));
  assert.ok(final.rect, 'The final scoring dialog should be open');
  assert.ok(final.rect.left >= -1 && final.rect.right <= final.innerWidth + 1, 'The final dialog should fit the viewport width');
  assert.ok(final.rect.top >= -1 && final.rect.bottom <= final.innerHeight + 1, 'The final dialog should fit the viewport height');
  assert.deepEqual(final.placeholders, [], 'Lesson rows should show their scoring condition, not a card id');
  assert.ok(final.subRows > 0, 'The final dialog should list scoring details');
  assert.ok(placement, 'The scripted player should have reached a placement');
  assert.ok(final.tiles > 0, 'The scripted player should have placed tiles');
  await page.screenshot({ path: path.join(output, tag + '-final.png') });

  assert.deepEqual(pageErrors, [], 'No page errors');
  assert.deepEqual(badResponses, [], 'No failed requests');
  await browser.close();
  return { width: width, steps: steps, board: board, helpTabs: help.tabs, explain: explain, placement: placement, final: final };
}

async function runWithRetry(width) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await run(width);
    } catch (error) {
      if (!/placement|placed tiles|reach game over/.test(String(error && error.message))) throw error;
      lastError = error;
      console.error('width ' + width + ' attempt ' + attempt + ' never reached a placement; retrying');
    }
  }
  throw lastError;
}

(async () => {
  const results = [];
  for (const width of widths) {
    results.push(await runWithRetry(width));
  }
  console.log(JSON.stringify(results, null, 1));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
