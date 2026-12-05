const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8793';
const output = 'tmp/short-games-help';
const games = {
  sea_salt_paper: 'seaSaltPaper',
  coup: 'coup',
  faraway: 'faraway',
  kingdomino: 'kingdomino',
};
const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

async function measure(page) {
  return page.locator('dialog[open]').evaluate(dialog => {
    const bounds = node => {
      const box = node.getBoundingClientRect();
      return { top: box.top, right: box.right, bottom: box.bottom, left: box.left, height: box.height };
    };
    const overflow = [...dialog.querySelectorAll('*')].filter(node => {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('.obg-help-body')) return false;
      return box.left < 0 || box.right > innerWidth;
    }).map(node => node.className);
    return {
      head: bounds(dialog.querySelector('.obg-help-head')),
      title: bounds(dialog.querySelector('.obg-help-title')),
      language: bounds(dialog.querySelector('.obg-help-lang')),
      close: bounds(dialog.querySelector('.obg-help-close')),
      tabs: bounds(dialog.querySelector('.obg-help-tabs')),
      dialog: bounds(dialog),
      overflow,
      pageOverflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const measurements = [];
  try {
    for (const [game, prefix] of Object.entries(games)) {
      const context = await browser.newContext({ viewport: viewports[0], hasTouch: true });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(`${game}: ${error.message}`));
      await page.route('https://fonts.googleapis.com/**', route => route.abort());
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
      await page.evaluate(game => socket.emit('room:create', { name: 'Help layout reviewer', game_type: game }), game);
      await page.waitForFunction(game => roomSessionReady && isGameAssetsLoaded(game), game);
      await page.evaluate(() => setRoomControlsCollapsed(true));
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        await page.locator(`#${prefix}HelpBtn`).click();
        const dialog = page.locator('dialog[open]');
        assert.equal(await dialog.locator('[data-obg-help-lang="zh"]').innerText(), '中');
        assert.equal(await dialog.locator('[data-obg-help-lang="en"]').innerText(), '英');
        assert.equal(await dialog.locator('.obg-help-close').innerText(), 'Close');
        for (const language of ['zh', 'en']) {
          await dialog.locator(`[data-obg-help-lang="${language}"]`).click();
          const sections = await dialog.locator('[data-obg-help-tab]').evaluateAll(nodes => nodes.map(node => node.dataset.obgHelpTab));
          for (const section of sections) {
            await dialog.locator(`[data-obg-help-tab="${section}"]`).click();
            assert.equal(await dialog.locator(`[data-obg-help-section="${section}"]`).count(), 1);
            const size = await measure(page);
            assert.ok(size.head.height <= 40, `${game} compact head: ${size.head.height}`);
            assert.ok(size.tabs.height <= 76, `${game} compact tabs: ${size.tabs.height}`);
            assert.ok(size.title.right <= size.language.left + 1);
            assert.ok(size.language.right <= size.close.left);
            assert.ok(size.close.right >= size.head.right - 10, 'Controls align to the right');
            assert.ok(Math.abs(size.language.top - size.close.top) <= 1, 'Controls share a row');
            assert.ok(size.dialog.top >= 0 && size.dialog.bottom <= viewport.height);
            assert.deepEqual(size.overflow, []);
            assert.equal(size.pageOverflow, false);
            measurements.push({ game, viewport, language, section, headHeight: size.head.height, tabsHeight: size.tabs.height });
          }
          await page.screenshot({ path: `${output}/${game}-${viewport.width}-${language}.png` });
          await dialog.locator('.obg-help-body').evaluate(body => {
            if (body.scrollHeight <= body.clientHeight) {
              const stress = document.createElement('div');
              stress.textContent = body.innerText.repeat(40);
              body.appendChild(stress);
            }
          });
          const before = await measure(page);
          const scrolled = await dialog.locator('.obg-help-body').evaluate(body => {
            body.scrollTop = 180;
            return { top: body.scrollTop, contentTop: body.parentElement.scrollTop };
          });
          assert.ok(scrolled.top > 0, 'Long content scrolls inside the body');
          assert.equal(scrolled.contentTop, 0);
          const after = await measure(page);
          assert.deepEqual(after.head, before.head, 'Title stays fixed while content scrolls');
          assert.deepEqual(after.tabs, before.tabs, 'Tabs stay fixed while content scrolls');
          await dialog.locator('[data-obg-help-tab="__basic"]').click();
          assert.equal(await dialog.locator('[data-obg-help-tab="__basic"]').getAttribute('aria-selected'), 'true');
          assert.equal(await dialog.locator('.obg-help-body').evaluate(body => body.scrollTop), 0);
        }
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('dialog[open]').count(), 0);
        await page.locator(`#${prefix}HelpBtn`).click();
        await page.locator('dialog[open] .obg-help-close').click();
        assert.equal(await page.locator('dialog[open]').count(), 0);
      }
      await context.close();
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(`${output}/measurements.json`, JSON.stringify(measurements, null, 2));
    console.log('PASS: all four Help dialogs, compact right-aligned controls, fixed tabs, independent body scrolling, bilingual sections, Close/Escape, 320/390/1024/1440px');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
