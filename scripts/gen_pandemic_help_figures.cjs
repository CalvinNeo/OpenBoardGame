// Generates the UI crops that show where each Pandemic operation flow happens on screen.
// Run with a local server; PLAYWRIGHT_MODULE may point to an existing installation.
//   ROOM_TEST_URL=http://127.0.0.1:8797 node scripts/gen_pandemic_help_figures.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8797';
const outDir = 'static/games';
const fixtures = JSON.parse(execFileSync('python3', ['tests/pandemic_fixtures.py'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const RED = '#d4443c';
const BADGE = 'position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:' + RED + ';color:#fff;'
  + 'font:700 13px/22px Arial,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff,0 1px 4px rgba(0,0,0,.45);';

async function client(browser, width, name) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 780 : 900 }, hasTouch: width < 500 });
  const page = await context.newPage();
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
  return { context, page, name };
}

// Captures the union box of selectors with red rings drawn on the page where the flow happens.
// markers: { n, selector } rings a page element, { n, svg: [x, y], radius } rings a map point.
async function capture(page, name, selectors, markers, pad = 10) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = await page.evaluate((list) => {
    const rects = list.map((selector) => document.querySelector(selector).getBoundingClientRect());
    const left = Math.min(...rects.map((rect) => rect.left));
    const top = Math.min(...rects.map((rect) => rect.top));
    return { x: left, y: top, width: Math.max(...rects.map((rect) => rect.right)) - left, height: Math.max(...rects.map((rect) => rect.bottom)) - top };
  }, selectors);
  const clip = { x: Math.max(0, Math.floor(box.x - pad)), y: Math.max(0, Math.floor(box.y - pad)), width: Math.ceil(box.width + pad * 2), height: Math.ceil(box.height + pad * 2) };
  await page.evaluate(({ markers, badge, color }) => {
    document.getElementById('pdCaptureLayer')?.remove();
    const layer = document.createElement('div');
    layer.id = 'pdCaptureLayer';
    layer.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
    const outline = 'border:3px solid ' + color + ';box-sizing:border-box;box-shadow:0 0 0 2px rgba(255,255,255,.7);';
    markers.forEach((marker) => {
      let x;
      let y;
      let w;
      let h;
      if (marker.svg) {
        const svg = document.getElementById('pandemicMap');
        const point = svg.createSVGPoint();
        point.x = marker.svg[0];
        point.y = marker.svg[1];
        const screen = point.matrixTransform(svg.getScreenCTM());
        const radius = marker.radius || 18;
        x = screen.x - radius;
        y = screen.y - radius;
        w = radius * 2;
        h = radius * 2;
      } else {
        const rect = document.querySelector(marker.selector).getBoundingClientRect();
        x = rect.left - 4;
        y = rect.top - 4;
        w = rect.width + 8;
        h = rect.height + 8;
      }
      layer.insertAdjacentHTML('beforeend', '<div style="position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h
        + 'px;border-radius:' + (marker.svg ? '50%' : '9px') + ';' + outline + '"></div><span style="' + badge + 'left:' + x + 'px;top:' + y + 'px">' + marker.n + '</span>');
    });
    document.body.appendChild(layer);
  }, { markers, badge: BADGE, color: RED });
  await page.screenshot({ path: path.join(outDir, 'pandemic_help_' + name + '.png'), clip });
  await page.evaluate(() => document.getElementById('pdCaptureLayer')?.remove());
  console.log(name, clip.width + 'x' + clip.height, markers.length + ' marks');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const host = await client(browser, 1440, 'Alexandria');
    const guest = await client(browser, 1024, 'Benedict');
    await host.page.evaluate(name => socket.emit('room:create', { name, game_type: 'pandemic' }), host.name);
    await host.page.waitForFunction(() => roomSessionReady && currentGameType === 'pandemic' && isGameAssetsLoaded('pandemic'));
    const roomId = await host.page.evaluate(() => currentRoomState.room_id);
    await guest.page.evaluate(data => socket.emit('room:join', data), { room_id: roomId, name: guest.name });
    await guest.page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('pandemic'));
    for (const target of [host, guest]) await target.page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await host.page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await host.page.evaluate(() => socket.emit('room:start', { config: window.getPandemicConfig() }));
    await host.page.waitForFunction(() => lastGameStatePayload?.game_type === 'pandemic');
    const page = host.page;
    await page.evaluate(() => setRoomControlsCollapsed(true));
    const show = view => page.evaluate(view => renderPandemicGameState({ room_id: currentRoomState.room_id, game_type: 'pandemic', view }), view);
    const city = id => page.evaluate(id => window.PANDEMIC_WORLD.cities.find(entry => entry.id === id), id);
    const tapCity = async (id) => {
      const box = await page.locator('[data-pd-city="' + id + '"] circle').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const closeMenu = () => page.keyboard.press('Escape');
    const fit = () => page.locator('#pandemicFit').click();

    // Turn flow: remaining actions and End Turn, the end-of-turn review, and discarding.
    await show(fixtures.tour);
    await fit();
    await capture(page, 'turn', ['#pandemicStatus [data-pd-explain="turn"]', '#pandemicStatus [data-pd-end-turn]'], [
      { n: 1, selector: '#pandemicStatus [data-pd-explain="turn"]' },
      { n: 2, selector: '#pandemicStatus [data-pd-end-turn]' },
    ]);
    await show(fixtures.review);
    await page.waitForFunction(() => document.getElementById('pandemicReview').open);
    await capture(page, 'review', ['#pandemicReview'], [
      { n: 1, selector: '#pandemicReview [data-pd-review-confirm]' },
      { n: 2, selector: '#pandemicReviewClose' },
    ]);
    await page.locator('#pandemicReviewClose').click();
    await show(fixtures.discard);
    await page.locator('#pandemicHandPane .pd-card').first().click();
    await capture(page, 'discard', ['#pandemicHandPane'], [
      { n: 1, selector: '#pandemicHandPane .pd-pick span' },
      { n: 2, selector: '#pandemicHandPane .pd-card[aria-pressed="true"]' },
      { n: 3, selector: '#pandemicHandPane [data-pd-pick-confirm]' },
    ]);

    // Action flows: move, treat, discover a cure.
    await show(fixtures.tour);
    await fit();
    const atlanta = await city('atlanta');
    await tapCity('atlanta');
    await capture(page, 'move', ['[data-pd-city="atlanta"]', '#pandemicMenu'], [
      { n: 1, svg: [atlanta.x, atlanta.y], radius: 20 },
      { n: 2, selector: '#pandemicMenu .pd-menu-action:nth-of-type(1)' },
    ], 26);
    await closeMenu();
    await tapCity('chicago');
    await capture(page, 'treat', ['#pandemicMenu'], [
      { n: 1, selector: '#pandemicMenu .pd-menu-action:nth-of-type(1)' },
    ]);
    await page.locator('#pandemicMenu .pd-menu-action').nth(1).click();
    await page.locator('#pandemicHandPane .pd-card:not(.pd-event)').first().click();
    await capture(page, 'cure', ['#pandemicHandPane'], [
      { n: 1, selector: '#pandemicHandPane .pd-pick span' },
      { n: 2, selector: '#pandemicHandPane .pd-card[aria-pressed="true"]' },
      { n: 3, selector: '#pandemicHandPane [data-pd-pick-confirm]' },
    ]);
    await page.locator('[data-pd-pick-cancel]').click();

    // Station flow: build one from the city menu.
    await show(fixtures.tour_build);
    await tapCity('montreal');
    await capture(page, 'build', ['#pandemicMenu'], [
      { n: 1, selector: '#pandemicMenu .pd-menu-action:nth-of-type(1)' },
    ]);
    await closeMenu();

    // Event flow: the card in hand, then the window it opens.
    await show(fixtures.tour);
    await capture(page, 'event_card', ['#pandemicHandPane'], [
      { n: 1, selector: '#pandemicHandPane .pd-card.pd-event' },
    ]);
    await show(fixtures.forecast);
    await page.waitForFunction(() => document.getElementById('pandemicEvent').open);
    await capture(page, 'event_play', ['#pandemicEvent'], [
      { n: 1, selector: '#pandemicEvent .pd-event-row [data-pd-event="down"]' },
      { n: 2, selector: '#pandemicEvent [data-pd-event="play"]' },
    ]);
    await page.locator('#pandemicEventClose').click();

    // Hint, zoom, the Dispatcher, and reading the map.
    await show(fixtures.tour);
    await page.locator('#pandemicHintBtn').click();
    await page.waitForSelector('.obg-hint-dialog[open]');
    await page.keyboard.press('Escape');
    await capture(page, 'hint', ['#pandemicHintBtn', '#pandemicHintDock'], [
      { n: 1, selector: '#pandemicHintBtn' },
      { n: 2, selector: '#pandemicHintDock [data-pd-hint-open]' },
    ]);
    await page.locator('[data-pd-hint-hide]').click();
    await capture(page, 'zoom', ['.pd-map-tools'], [
      { n: 1, selector: '.pd-map-tools' },
    ]);
    await capture(page, 'dispatcher', ['#pandemicTeamPane .pd-member'], [
      { n: 1, selector: '#pandemicTeamPane .pd-member .pd-member-tools' },
    ]);
    await fit();
    const chicago = await city('chicago');
    const node = await page.locator('[data-pd-city="chicago"] circle').boundingBox();
    for (let step = 0; step < 6; step += 1) {
      await page.mouse.move(node.x + node.width / 2, node.y + node.height / 2);
      await page.mouse.wheel(0, -120);
    }
    await capture(page, 'map', ['[data-pd-city="chicago"]', '[data-pd-city="atlanta"]'], [
      { n: 1, svg: [chicago.x, chicago.y], radius: 20 },
      { n: 2, svg: [chicago.x + 14, chicago.y - 10], radius: 20 },
      { n: 3, svg: [chicago.x - 12, chicago.y], radius: 18 },
      { n: 4, svg: [chicago.x, chicago.y + 27], radius: 18 },
      { n: 5, svg: [chicago.x - 20, chicago.y + 15], radius: 18 },
    ], 40);
    await fit();

    // Phone layout: its own two-player room, because a started room does not take new players.
    const phone = await client(browser, 390, 'Phone host');
    const phoneGuest = await client(browser, 390, 'Phone guest');
    await phone.page.evaluate(name => socket.emit('room:create', { name, game_type: 'pandemic' }), phone.name);
    await phone.page.waitForFunction(() => roomSessionReady && currentGameType === 'pandemic' && isGameAssetsLoaded('pandemic'));
    const phoneRoom = await phone.page.evaluate(() => currentRoomState.room_id);
    await phoneGuest.page.evaluate(data => socket.emit('room:join', data), { room_id: phoneRoom, name: phoneGuest.name });
    await phoneGuest.page.waitForFunction(() => roomSessionReady && isGameAssetsLoaded('pandemic'));
    for (const target of [phone, phoneGuest]) await target.page.evaluate(() => socket.emit('room:ready', { ready: true }));
    await phone.page.waitForFunction(() => currentRoomState.players.length === 2 && currentRoomState.players.every(player => player.ready));
    await phone.page.evaluate(() => socket.emit('room:start', { config: window.getPandemicConfig() }));
    await phone.page.waitForFunction(() => lastGameStatePayload?.game_type === 'pandemic');
    await phone.page.evaluate(() => setRoomControlsCollapsed(true));
    await phone.page.evaluate(view => renderPandemicGameState({ room_id: currentRoomState.room_id, game_type: 'pandemic', view }), fixtures.tour);
    await capture(phone.page, 'mobile', ['.pd-tabs'], [
      { n: 1, selector: '.pd-tabs [data-pd-tab="hand"]' },
      { n: 2, selector: '.pd-tabs [data-pd-tab="team"]' },
      { n: 3, selector: '.pd-tabs [data-pd-tab="log"]' },
      { n: 4, selector: '#pandemicDockToggle' },
    ]);
    console.log('FIGURES OK');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
