const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8766';
const output = path.resolve(root, process.env.HELP_TEST_OUTPUT || 'tmp/help-layout');
const source = fs.readFileSync(path.join(root, 'static/game_assets.js'), 'utf8');
const assets = JSON.parse(source.slice(source.indexOf('{'), source.indexOf('\n};') + 2));
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-m', 'tests.help_layout_fixtures'], {
  cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
}));
const requested = new Set(process.argv.slice(2));
const games = Object.keys(assets).filter(gameId => !requested.size || requested.has(gameId));
const widths = [320, 390, 1024, 1440];
const heights = { 320: 568, 390: 844, 1024: 768, 1440: 900 };
const screenshotGames = new Set(['texas_holdem', 'the_crew', 'dice_throne', 'orloj', 'blokus', 'lost_code',
  'terra_nova', 'tucano', 'ark_nova', 'cheaty_mages', 'las_vegas', 'boomerang_australia',
  'age_of_war', 'bohnanza_dice', 'witch_cauldron', 'cabo', 'acquire', 'balatro']);

async function prepare(page, gameId) {
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof ensureGameAssets === 'function' && typeof obgCreateHelp === 'function');
  return page.evaluate(async ({ gameId, fixture }) => {
    socket.disconnect();
    window.__helpActionCount = 0;
    const originalEmit = socket.emit;
    socket.emit = function (event, ...args) {
      if (event === 'game:action') window.__helpActionCount += 1;
      return originalEmit.call(this, event, ...args);
    };
    window.__helpSources = {};
    const originalOpen = window.obgOpenGameHelp;
    window.obgOpenGameHelp = (id, rules) => {
      window.__helpSources[id] = rules;
      return originalOpen(id, rules);
    };
    await ensureGameAssets(gameId);
    await ensureGameAssets(gameId);
    currentGameType = gameId;
    currentRoomState = { room_id: 'help-layout-fixture', game_type: gameId, status: 'in_game', players: fixture?.players || [] };
    const asset = GAME_ASSETS[gameId];
    document.getElementById(asset.panel)?.classList.remove('hidden');
    if (asset.header && typeof window[asset.header] === 'function') window[asset.header](true);
    if (fixture) {
      playerId = fixture.you;
      roomSessionReady = true;
      const renderers = {
        orloj: 'renderOrlojGameState', red_doors: 'renderRedDoorsGameState',
        gaia_project: 'renderGaiaProjectGameState', texas_holdem: 'renderTexasHoldemGameState',
        dice_throne: 'renderDiceThroneGameState', terra_nova: 'renderTerraNovaGameState',
        tucano: 'renderTucanoGameState', the_crew: 'renderTheCrewGameState',
        rebel_princess: 'renderRebelPrincessGameState',
        castles_of_burgundy: 'renderBurgundyGameState',
      };
      window[renderers[gameId]]({ room_id: currentRoomState.room_id, game_type: gameId, view: fixture });
      document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    }
    setRoomControlsCollapsed(true);
    const prefix = asset.panel.replace(/Panel$/, '');
    const buttons = [...document.querySelectorAll('button')].filter(button => /^(?:\?\s*)?Help$/i.test(button.textContent.trim())
      && /help/i.test(button.id) && !/config/i.test(button.id) && button.getClientRects().length);
    const button = document.getElementById(prefix + 'HelpBtn') || buttons[0];
    if (!button) throw new Error(gameId + ': Help button missing');
    button.focus({ preventScroll: true });
    button.click();
    for (const url of asset.scripts) {
      const loaded = [...document.scripts].filter(script => script.src === new URL(url, location.href).href);
      if (loaded.length !== 1) throw new Error(gameId + ': duplicate or missing resource ' + url);
    }
    return { buttonId: button.id, migrated: !!window.__helpSources[gameId] };
  }, { gameId, fixture: fixtures[gameId] });
}

async function installInspector(page) {
  await page.evaluate(() => {
    const visible = element => element?.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
    const own = element => !element.closest('#roomControlsLayer');
    const box = element => element.getBoundingClientRect();
    const language = button => /^(中文|English|EN|中|英|Chinese|英文)$/i.test(button.textContent.trim());
    const normalize = value => value.replace(/\s+/g, '').normalize('NFC');
    const current = () => {
      const overlays = [...document.querySelectorAll('dialog[open], .modal:not(.hidden), [role="dialog"][aria-modal="true"]')]
        .filter(element => own(element) && element.id !== 'roomControlsPanel' && visible(element));
      const overlay = overlays.find(element => element.tagName === 'DIALOG') || overlays.find(element => /help/i.test(element.id))
        || overlays.find(element => element.getAttribute('role') === 'dialog');
      if (!overlay) throw new Error('No visible Help dialog');
      const root = overlay.tagName === 'DIALOG' ? overlay : overlay.querySelector(':scope > .modal-content') || overlay;
      const heading = root.querySelector('.obg-help-head,.modal-header,[class*="dialog-head"],[class*="dialog-heading"],[class*="help-head"],:scope > header');
      const buttons = [...root.querySelectorAll('button')].filter(button => own(button) && visible(button));
      const languages = buttons.filter(language);
      const tabs = buttons.filter(button => !language(button) && (button.getAttribute('role') === 'tab'
        || button.closest('[role="tablist"],[class*="help-tabs"],[class*="help-nav"],.witch-cauldron-tabs')
        || /Help(?:Basics|Details)Btn/.test(button.id)));
      const strip = tabs[0]?.parentElement;
      const body = root.querySelector('.obg-help-body,[role="tabpanel"],.boomerang-help-content,.witch-cauldron-dialog-body,.age-of-war-help-content,.bohnanza-dice-help-content,.gaia-dialog-body');
      const close = [...heading.querySelectorAll('button')].find(button => /^(Close|关闭)$/i.test(button.textContent.trim()));
      return { overlay, root, heading, languages, tabs, strip, body, close };
    };
    window.helpLayout = {
      current,
      inspect(label) {
        const { root, heading, languages, tabs, strip, body, close } = current();
        const failures = [];
        const check = (condition, message) => { if (!condition) failures.push(label + ': ' + message); };
        const bounds = box(root);
        const head = box(heading);
        check(bounds.left >= -1 && bounds.right <= innerWidth + 1 && bounds.top >= -1 && bounds.bottom <= innerHeight + 1, 'dialog exceeds viewport');
        check(head.height <= 45, 'title row is ' + head.height + 'px');
        check(languages.length === 2, 'expected two language buttons');
        check(tabs.length >= 2, 'missing chapters');
        check(!!close, 'missing Close');
        check(!!body && body.textContent.trim().length > 5, 'blank chapter');
        check(document.documentElement.scrollWidth <= innerWidth + 1, 'page horizontal overflow');
        check(root.scrollWidth <= root.clientWidth + 2, 'dialog horizontal overflow');
        const luminance = color => {
          const channels = color.match(/[\d.]+/g).slice(0, 3).map(value => Number(value) / 255)
            .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
          return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
        };
        for (const reference of body.querySelectorAll('.tucano-help-fruits p,.tn-help-card,.dt-rule-ability,.dt-legend-item')) {
          if (!visible(reference)) continue;
          const style = getComputedStyle(reference);
          const foreground = luminance(style.color);
          const background = luminance(style.backgroundColor);
          check((Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05) >= 4.5,
            'reference text has insufficient contrast');
        }
        for (const button of [...languages, close].filter(Boolean)) {
          const bounds = box(button);
          check(heading.contains(button) && bounds.top >= head.top - 1 && bounds.bottom <= head.bottom + 1, 'controls outside title row');
        }
        for (const tab of tabs) check(box(tab).width <= strip.clientWidth + 1, 'chapter button wider than strip');
        let scrollChecks = 0;
        const scrollers = [root, ...root.querySelectorAll('*')].filter(element => own(element) && visible(element)
          && /auto|scroll/.test(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight + 2
          && element !== strip && !strip.contains(element));
        for (const scroller of scrollers) {
          const original = scroller.scrollTop;
          const before = box(strip).top;
          const headingBefore = box(heading).top;
          scroller.scrollTop = Math.min(180, scroller.scrollHeight - scroller.clientHeight);
          check(Math.abs(box(strip).top - before) <= 1, 'chapters move with rule body');
          check(Math.abs(box(heading).top - headingBefore) <= 1, 'title moves with rule body');
          if (scroller.scrollTop > 0) scrollChecks += 1;
          scroller.scrollTop = original;
        }
        return { failures, scrollChecks, headerHeight: head.height, tabCount: tabs.length, text: body?.textContent || '' };
      },
      states(gameId) {
        const readings = [];
        const texts = {};
        const languageLabels = current().languages.map(button => button.textContent.trim());
        for (const label of languageLabels) {
          current().languages.find(button => button.textContent.trim() === label).click();
          const languageId = /^(中|中文|Chinese)$/.test(label) ? 'zh' : 'en';
          texts[languageId] = [];
          const count = current().tabs.length;
          for (let index = 0; index < count; index += 1) {
            const tab = current().tabs[index];
            const title = tab.textContent.trim();
            tab.click();
            const state = current();
            const chapter = this.inspect(languageId + '/' + title);
            if (state.body.scrollTop > 1) chapter.failures.push(title + ': new chapter did not reset body scroll');
            state.body.querySelectorAll('details').forEach(details => { details.open = true; });
            readings.push(chapter, this.inspect(languageId + '/' + title + '/expanded'));
            texts[languageId].push(normalize(state.body.textContent));
            state.body.scrollTop = state.body.scrollHeight;
          }
        }
        const rules = window.__helpSources[gameId];
        if (rules) {
          for (const languageId of ['zh', 'en']) {
            const toHTML = source => {
              const html = typeof source === 'function' ? source() : source;
              return html?.outerHTML || html || '';
            };
            const html = toHTML(rules[languageId]) + toHTML(rules.references?.[languageId]);
            if (!html) continue;
            const template = document.createElement('template');
            template.innerHTML = html;
            const paragraphs = [...template.content.querySelectorAll('p,li,td,th,summary')].map(element => normalize(element.textContent)).filter(Boolean);
            const content = texts[languageId].join('\n');
            const missing = paragraphs.filter(paragraph => !content.includes(paragraph));
            if (missing.length) readings[0].failures.push(languageId + ': original rule text lost: ' + missing.slice(0, 3).join(' | '));
          }
        }
        current().tabs[0].click();
        return readings.map(({ text, ...reading }) => reading);
      },
      reference(gameId, languageId) {
        const sources = window.__helpSources[gameId];
        if (!sources) return null;
        const template = document.createElement('template');
        const toHTML = source => {
          const html = typeof source === 'function' ? source() : source;
          return html?.outerHTML || html || '';
        };
        template.innerHTML = toHTML(sources[languageId]) + toHTML(sources.references?.[languageId]);
        return { text: template.content.textContent, heroReferences: template.content.querySelectorAll('details.dt-rule-section').length,
          fruitReferences: template.content.querySelectorAll('.tucano-help-fruits p').length,
          factionReferences: template.content.querySelectorAll('[data-tn-help-faction]').length };
      },
    };
  });
}

async function interactionChecks(page, gameId, opened) {
  await page.evaluate(() => helpLayout.current().close.click());
  await page.waitForFunction(() => !document.querySelector('dialog[open]')
    && ![...document.querySelectorAll('.modal:not(.hidden)')].some(element => element.id !== 'roomControlsPanel' && !element.closest('#roomControlsLayer') && element.getClientRects().length));
  await page.waitForFunction(buttonId => document.activeElement.id === buttonId, opened.buttonId);
  await page.evaluate(buttonId => document.getElementById(buttonId).click(), opened.buttonId);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  for (const languageId of ['zh', 'en']) {
    const reference = await page.evaluate(({ gameId, languageId }) => helpLayout.reference(gameId, languageId), { gameId, languageId });
    if (gameId === 'dice_throne') {
      assert.equal(reference.heroReferences, Object.keys(fixtures[gameId].hero_catalog).length);
      assert(!reference.text.includes('0 champions'));
    }
    if (gameId === 'tucano') assert.equal(reference.fruitReferences, Object.keys(fixtures[gameId].fruit_defs).length);
    if (gameId === 'terra_nova') assert.equal(reference.factionReferences, Object.keys(fixtures[gameId].factions).length);
    if (gameId === 'orloj') for (const assistant of Object.values(fixtures[gameId].catalog.assistants)) assert(reference.text.includes(assistant.name));
    if (gameId === 'the_crew') assert(reference.text.includes(fixtures[gameId].spec.text));
    if (gameId === 'rebel_princess') assert(reference.text.includes(fixtures[gameId].your_princess.summary));
  }
  if (opened.migrated || gameId === 'texas_holdem') {
    const explainId = await page.evaluate(buttonId => {
      const help = document.getElementById(buttonId);
      const isExplain = button => /ExplainBtn$/.test(button.id) || /^(Explain|说明|解释)$/.test(button.textContent.trim());
      const local = [...help.parentElement.querySelectorAll('button')].find(isExplain);
      return (local || [...document.querySelectorAll('button')].find(button => isExplain(button)
        && button.getClientRects().length && !button.closest('#roomControlsLayer')))?.id;
    }, opened.buttonId);
    assert(explainId, gameId + ': Explain entry missing');
    await page.locator('#' + explainId).click();
    await page.locator('#' + opened.buttonId).click();
    await page.locator('dialog[open] [data-obg-help-lang="en"]').click();
    await page.locator('dialog[open] [data-obg-help-tab]').last().click();
    await page.locator('dialog[open] .obg-help-close').click();
  }
  if (opened.migrated) {
    await page.evaluate(({ gameId, buttonId }) => {
      document.getElementById(buttonId).click();
      document.getElementById(GAME_ASSETS[gameId].panel).classList.add('hidden');
    }, { gameId, buttonId: opened.buttonId });
    await page.waitForFunction(gameId => !document.querySelector(`dialog[data-obg-help-game="${gameId}"][open]`), gameId);
  }
  assert.equal(await page.evaluate(() => window.__helpActionCount), 0, gameId + ': Help emitted a gameplay action');
}

async function captureChapters(page, gameId, width) {
  for (const languageId of ['zh', 'en']) {
    const selection = await page.evaluate(languageId => {
      const chinese = /^(中|中文|Chinese)$/;
      const state = helpLayout.current();
      state.languages.find(button => chinese.test(button.textContent.trim()) === (languageId === 'zh')).click();
      helpLayout.current().tabs[0].click();
      let selected = 1;
      let longest = 0;
      const count = helpLayout.current().tabs.length;
      for (let index = 1; index < count; index += 1) {
        helpLayout.current().tabs[index].click();
        const body = helpLayout.current().body;
        body.querySelectorAll('details').forEach(details => { details.open = true; });
        const score = body.querySelectorAll('table,details,[class*="icon-item"]').length * 1000 + body.textContent.length;
        if (score > longest) { longest = score; selected = index; }
      }
      helpLayout.current().tabs[0].click();
      return selected;
    }, languageId);
    await page.screenshot({ path: path.join(output, `${gameId}-${width}-${languageId}-basics.png`) });
    await page.evaluate(selection => {
      helpLayout.current().tabs[selection].click();
      const { body } = helpLayout.current();
      body.querySelectorAll('details').forEach(details => { details.open = true; });
      body.scrollTop = 0;
    }, selection);
    await page.screenshot({ path: path.join(output, `${gameId}-${width}-${languageId}-reference.png`) });
  }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
  const contexts = [
    await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true }),
    await browser.newContext({ viewport: { width: 1024, height: 768 } }),
  ];
  for (const context of contexts) await context.addInitScript(() => localStorage.setItem('obgHelpLang', 'zh'));
  const results = [];
  try {
    for (const gameId of games) {
      const result = { gameId, readings: [], errors: [] };
      for (const [contextIndex, context] of contexts.entries()) {
        const page = await context.newPage();
        page.on('pageerror', error => result.errors.push(error.message));
        try {
          const opened = await prepare(page, gameId);
          await installInspector(page);
          for (const width of widths.slice(contextIndex * 2, contextIndex * 2 + 2)) {
            await page.setViewportSize({ width, height: heights[width] });
            const readings = await page.evaluate(gameId => helpLayout.states(gameId), gameId);
            result.readings.push(...readings.map(reading => ({ width, ...reading })));
            if (screenshotGames.has(gameId)) await captureChapters(page, gameId, width);
          }
          await interactionChecks(page, gameId, opened);
        } catch (error) {
          result.errors.push(error.message);
          await page.screenshot({ path: path.join(output, gameId + '-' + contextIndex + '-failure.png') }).catch(() => {});
        } finally {
          await page.close();
        }
      }
      results.push(result);
      fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
      const failures = result.readings.flatMap(reading => reading.failures);
      console.log((result.errors.length || failures.length ? 'FAIL ' : 'PASS ') + gameId + ': ' + result.readings.length + ' states'
        + (result.errors.length ? ' ' + result.errors.join(' | ') : '') + (failures.length ? ' ' + failures.slice(0, 3).join(' | ') : ''));
    }
    const failures = results.filter(result => result.errors.length || result.readings.some(reading => reading.failures.length));
    const readings = results.flatMap(result => result.readings);
    console.log(JSON.stringify({ games: results.length, states: readings.length, naturalScrollChecks: readings.reduce((sum, reading) => sum + reading.scrollChecks, 0), failed: failures.map(result => result.gameId) }));
    assert.deepEqual(failures.map(result => result.gameId), []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
