// UI checks for Ace of Spades with real public-view fixtures and a local static server.
// Set PLAYWRIGHT_MODULE, PYTHON and BROWSER_CHANNEL when needed.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'build', 'ace-of-spades-ui');
fs.mkdirSync(output, { recursive: true });
const payload = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json, sys
sys.path.insert(0, '.')
from game import ace_of_spades as aos
Game = aos.AceOfSpadesGame
players = [{'player_id': 'p1', 'name': 'Calvin', 'seat': 0}, {'player_id': 'p2', 'name': 'Zack', 'seat': 1}]
views = {}
hints = {}

def solo():
    return Game.init_game({'difficulty': 'normal', 'seed': 7}, players[:1])

def save(key, state, viewer='p1'):
    views[key] = Game.get_public_view(state, viewer)
    hints[key] = Game.preview_action(state, viewer, {'type': 'hint'})

state = solo()
state['enemy_deck'] = state['enemy_deck'][2:]
state['defeated'] = 2
state['enemy'] = None
state['permanent'] = ['sheriff']
state['one_time'] = ['coyote', 'voodoo_baron', 'outlaw']
aos._start_duel(state, new_scene=False)
state['discard'] = [aos.make_card(i) for i in range(5)]
state['hands_left'] = 3
state['discards_left'] = 2
save('playing', state)

boss = solo()
boss['enemy_deck'] = boss['enemy_deck'][-1:]
boss['enemy'] = None
aos._start_duel(boss, new_scene=False)
boss['one_time'] = ['john']
save('boss', boss)

summary = copy.deepcopy(state)
summary['enemy']['life'] = 0
hand = summary['players']['p1']['hand']
Game.apply_action(summary, 'p1', {'type': 'play_hand', 'cards': [c['id'] for c in hand[:5]]})
save('summary', summary)

won = copy.deepcopy(boss)
won['enemy']['life'] = 1
cards = [aos.make_card(aos.SUITS.index('S') * 13 + 12), aos.make_card(aos.SUITS.index('H') * 13 + 12),
         aos.make_card(aos.SUITS.index('D') * 13 + 12), aos.make_card(aos.SUITS.index('C') * 13 + 12),
         aos.make_card(aos.SUITS.index('S') * 13 + 11), aos.make_card(aos.SUITS.index('H') * 13 + 1),
         aos.make_card(aos.SUITS.index('D') * 13 + 2), aos.make_card(aos.SUITS.index('C') * 13 + 3)]
won['players']['p1']['hand'] = cards
won['config'] = {'difficulty': 'easy'}
won['enemy']['condition'] = None
Game.apply_action(won, 'p1', {'type': 'play_hand', 'cards': [c['id'] for c in cards[:5]]})
save('won', won)

lost = copy.deepcopy(state)
poor = [aos.make_card(aos.SUITS.index(s) * 13 + r) for s, r in [('S', 0), ('H', 2), ('D', 5), ('C', 7), ('S', 10), ('H', 1), ('D', 3), ('C', 4)]]
for _ in range(3):
    lost['players']['p1']['hand'] = list(poor)
    Game.apply_action(lost, 'p1', {'type': 'play_hand', 'cards': [c['id'] for c in poor[:5]]})
save('lost', lost)

coop = Game.init_game({'difficulty': 'normal', 'seed': 7}, players)
save('coop', coop)
save('waiting', coop, viewer='p2')

hard = Game.init_game({'difficulty': 'hard', 'seed': 7}, players[:1])
hard['discard'] = [aos.make_card(i) for i in range(3)]
save('hard', hard)
print(json.dumps({'views': views, 'hints': hints}))
`], { cwd: root, encoding: 'utf8' }));
const views = payload.views;
const hints = payload.hints;

const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/api/games') {
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify([{ game_id: 'ace_of_spades', name: 'Ace of Spades', min_players: 1, max_players: 2 }]));
        return;
    }
    const file = path.resolve(root, url.pathname === '/' ? 'static/index.html' : `.${decodeURIComponent(url.pathname)}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        response.writeHead(404).end();
        return;
    }
    response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream');
    response.end(fs.readFileSync(file));
});

async function prepare(page, base) {
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined');
    await page.evaluate(() => {
        window.aosTestActions = [];
        window.aosLastPreview = null;
        window.aosPreviewHandler = null;
        const originalOn = socket.on.bind(socket);
        socket.on = (event, handler) => {
            if (event === 'game:preview') window.aosPreviewHandler = handler;
            return originalOn(event, handler);
        };
        try { Object.defineProperty(socket, 'connected', { get: () => true, configurable: true }); } catch (error) { /* keep default */ }
        socket.emit = (event, payload) => { if (event === 'game:preview') window.aosLastPreview = payload; };
        window.ensureRoomConnection = () => true;
    });
    await page.evaluate(async () => { await ensureGameAssets('ace_of_spades'); });
    await page.evaluate(() => { sendAction = action => window.aosTestActions.push(action); });
}

async function render(page, key = 'playing') {
    await page.evaluate(view => {
        clearAceOfSpadesState();
        playerId = view.you;
        roomId = 'aos-ui-preview';
        roomSessionReady = true;
        renderRoomState({ room_id: 'aos-ui-preview', game_type: 'ace_of_spades', status: 'in_game', players: view.players, host_id: 'p1', game_config: {} });
        renderGameState({ game_type: 'ace_of_spades', room_id: 'aos-ui-preview', view });
        syncRoomControlsExplainButton();
        window.aosTestActions.length = 0;
        window.scrollTo(0, 0);
    }, views[key]);
    await page.locator('#aceOfSpadesPanel').waitFor({ state: 'visible' });
}

async function bounds(page, label) {
    const issues = await page.evaluate(() => {
        const bad = [...document.querySelectorAll('#aceOfSpadesPanel *')].filter(node => {
            const rect = node.getBoundingClientRect();
            const style = getComputedStyle(node);
            if (!node.checkVisibility() || !rect.width || !rect.height || style.opacity === '0') return false;
            return rect.left < -1 || rect.right > innerWidth + 1 ||
                (node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1 && !['auto', 'hidden'].includes(style.overflowX));
        }).map(node => `${node.id || node.className}: ${node.textContent.slice(0, 55)}`);
        return { overflow: document.documentElement.scrollWidth > innerWidth, bad };
    });
    if (issues.overflow || issues.bad.length) await page.screenshot({ path: path.join(output, 'layout-failure.png'), fullPage: true });
    assert.deepEqual(issues, { overflow: false, bad: [] }, label);
}

const actions = page => page.evaluate(() => window.aosTestActions);
const handCards = page => page.locator('#aceOfSpadesHand .ace-of-spades-card');
const selectedCards = page => page.locator('#aceOfSpadesHand .ace-of-spades-card.is-selected');

async function feedPreview(page, preview) {
    const payload = await page.evaluate(() => window.aosLastPreview);
    assert.ok(payload, 'no preview request captured');
    await page.evaluate(({ payload, value }) => {
        window.aosPreviewHandler({ room_id: payload.room_id, request_id: payload.request_id, preview: value });
    }, { payload, value: preview });
}

async function oneScreen(page, label) {
    const result = await page.evaluate(() => {
        const panel = document.getElementById('aceOfSpadesPanel');
        const rect = panel.getBoundingClientRect();
        const cards = [...document.querySelectorAll('#aceOfSpadesHand .ace-of-spades-card')].map(node => node.getBoundingClientRect());
        const minCard = cards.length ? Math.min(...cards.map(box => box.height)) : 0;
        const offenders = [...document.querySelectorAll('body *')].filter(node => {
            const box = node.getBoundingClientRect();
            return node.checkVisibility() && box.height > 0 && box.bottom > innerHeight + 1;
        }).slice(0, 8).map(node => `${node.tagName}#${node.id}.${String(node.className).slice(0, 40)} bottom=${Math.round(node.getBoundingClientRect().bottom)} h=${Math.round(node.getBoundingClientRect().height)}`);
        return {
            pageScroll: document.documentElement.scrollHeight > innerHeight + 1,
            panelBottom: Math.round(rect.bottom),
            panelTop: Math.round(rect.top),
            scrollHeight: document.documentElement.scrollHeight,
            viewport: innerHeight,
            minCard: Math.round(minCard),
            offenders,
        };
    });
    if (result.pageScroll) console.log('DEBUG', label, JSON.stringify(result));
    if (result.pageScroll || result.panelBottom > result.viewport + 1) {
        await page.screenshot({ path: path.join(output, 'one-screen-failure.png'), fullPage: true });
    }
    assert.equal(result.pageScroll, false, label + ' page scrolls');
    assert.ok(result.panelBottom <= result.viewport + 1, label + ' panel overflows the viewport');
    assert.ok(result.minCard >= 44, label + ' cards too small: ' + result.minCard);
}

async function explain(page, selector) {
    await page.locator('#aceOfSpadesExplainBtn').click();
    const target = page.locator(selector);
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.obg-explain-dialog[open]').waitFor();
    assert.equal(await page.locator('#aceOfSpadesExplainBtn').getAttribute('aria-pressed'), 'false');
}

(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    let browser;
    const errors = [];
    try {
        browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
        const desktop = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        desktop.on('pageerror', error => errors.push(error.message));
        await prepare(desktop, base);
        for (const width of [320, 390, 1024, 1440]) {
            await desktop.setViewportSize({ width, height: 900 });
            for (const key of Object.keys(views)) {
                await render(desktop, key);
                await bounds(desktop, `${width}px ${key}`);
                const header = await desktop.evaluate(() => {
                const box = document.getElementById('aceOfSpadesHeaderActions').getBoundingClientRect();
                const hint = document.getElementById('aceOfSpadesHintBtn').getBoundingClientRect();
                const help = document.getElementById('aceOfSpadesHelpBtn').getBoundingClientRect();
                return { left: box.left, right: box.right, width: innerWidth, hintLeft: hint.left, helpLeft: help.left, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
            });
            assert.ok(header.left >= 0 && header.right <= header.width + 1 && !header.overflow, width + 'px header actions overflow');
            assert.ok(header.hintLeft < header.helpLeft, width + 'px Hint is not left of Help');

            await desktop.evaluate(() => document.querySelectorAll('#aceOfSpadesPanel details').forEach(node => { node.open = true; }));
                await bounds(desktop, `${width}px ${key}, details open`);
            }
            await render(desktop, 'playing');
            await desktop.screenshot({ path: path.join(output, `playing-${width}.png`), fullPage: true });
        }
        console.log(`PASS layouts: 4 widths × ${Object.keys(views).length} public views`);

        await desktop.setViewportSize({ width: 1280, height: 900 });
        await render(desktop, 'playing');
        await desktop.locator('[data-ace-of-spades-explain="hands"]').hover();
        assert.equal(await desktop.locator('#aceOfSpadesTooltip').isVisible(), true);
        await desktop.mouse.move(1, 1);
        assert.equal(await desktop.locator('#aceOfSpadesTooltip').isVisible(), false);

        const mobile = await browser.newPage({ viewport: { width: 390, height: 852 }, isMobile: true, hasTouch: true });
        mobile.on('pageerror', error => errors.push(error.message));
        await prepare(mobile, base);
        await render(mobile, 'playing');
        await mobile.screenshot({ path: path.join(output, 'mobile-playing.png'), fullPage: true });
        assert.equal(await handCards(mobile).count(), 8);
        assert.equal(await mobile.locator('#aceOfSpadesClearSelection').count(), 0);

        for (let index = 0; index < 5; index += 1) await handCards(mobile).nth(index).tap();
        assert.equal(await selectedCards(mobile).count(), 5);
        assert.equal(await mobile.locator('#aceOfSpadesOverlay').isVisible(), true);
        assert.equal(await mobile.locator('#aceOfSpadesPlay').isEnabled(), true);
        await mobile.waitForFunction(() => window.aosLastPreview !== null);
        await feedPreview(mobile, { ok: true, combo: 'two_pair', damage: 9, scoring: [], breakdown: { base: 2, combo_bonus: 0, face: 1, ace: 6, rank: 0, suit: 0, flat: 0 } });
        assert.match(await mobile.locator('#aceOfSpadesPreview').textContent(), /9/);
        await mobile.locator('#aceOfSpadesPlay').tap();
        const playAction = (await actions(mobile))[0];
        assert.equal(playAction.type, 'play_hand');
        assert.equal(playAction.cards.length, 5);
        assert.deepEqual(playAction.bonuses, []);

        await render(mobile, 'playing');
        assert.equal(await mobile.locator('#aceOfSpadesPlay').isDisabled(), true);
        assert.equal(await mobile.locator('#aceOfSpadesDiscard').isDisabled(), true);
        await handCards(mobile).nth(0).tap();
        assert.equal(await selectedCards(mobile).count(), 1);
        assert.equal(await mobile.locator('#aceOfSpadesPlay').isDisabled(), true);
        assert.equal(await mobile.locator('#aceOfSpadesDiscard').isEnabled(), true);
        await handCards(mobile).nth(0).tap();
        assert.equal(await selectedCards(mobile).count(), 0);
        await handCards(mobile).nth(0).tap();
        await mobile.locator('#aceOfSpadesEnemyName').tap();
        assert.equal(await selectedCards(mobile).count(), 0);
        assert.equal(await mobile.locator('#aceOfSpadesDiscard').isDisabled(), true);

        await render(mobile, 'playing');
        await handCards(mobile).nth(0).tap();
        await handCards(mobile).nth(1).tap();
        await mobile.locator('#aceOfSpadesDiscard').tap();
        const discardAction = (await actions(mobile))[0];
        assert.equal(discardAction.type, 'discard_draw');
        assert.equal(discardAction.cards.length, 2);

        await render(mobile, 'playing');
        const handBonus = mobile.locator('#aceOfSpadesOneTime [data-bonus-id="coyote"]');
        await handBonus.tap();
        assert.equal(await handBonus.evaluate(node => node.classList.contains('is-on')), true);
        await handBonus.tap();
        assert.equal(await handBonus.evaluate(node => node.classList.contains('is-on')), false);
        await mobile.locator('#aceOfSpadesOneTime [data-bonus-id="voodoo_baron"]').tap();
        assert.deepEqual(await actions(mobile), [{ type: 'use_bonus', bonus: 'voodoo_baron' }]);

        await render(mobile, 'playing');
        await mobile.locator('#aceOfSpadesDiscardBtn').tap();
        await mobile.locator('#aceOfSpadesDialog[open]').waitFor();
        await bounds(mobile, 'discard dialog');
        assert.equal(await mobile.locator('#aceOfSpadesDialogBody .ace-of-spades-card').count(), 5);
        await mobile.keyboard.press('Escape');
        assert.equal(await mobile.locator('#aceOfSpadesDialog').isVisible(), false);

        await render(mobile, 'summary');
        assert.equal(await mobile.locator('#aceOfSpadesSummary').isVisible(), true);
        assert.equal(await mobile.locator('#aceOfSpadesNext').isEnabled(), true);
        await mobile.locator('#aceOfSpadesNext').tap();
        assert.deepEqual(await actions(mobile), [{ type: 'next_duel' }]);

        await render(mobile, 'coop');
        assert.equal(await mobile.locator('#aceOfSpadesHand .ace-of-spades-card.is-shared').count(), 3);
        assert.equal(await handCards(mobile).count(), 8);
        await oneScreen(mobile, 'coop 390x852');
        await render(mobile, 'waiting');
        assert.equal(await handCards(mobile).count(), 8);
        assert.equal(await mobile.locator('#aceOfSpadesHand .ace-of-spades-card:disabled').count(), 8);

        await render(mobile, 'summary');
        await mobile.locator('#aceOfSpadesLogBtn').tap();
        await mobile.locator('#aceOfSpadesDialog[open]').waitFor();
        assert.match(await mobile.locator('#aceOfSpadesDialogBody').textContent(), /高牌|伤害|弃牌|discard/);
        await mobile.keyboard.press('Escape');

        for (const [width, height] of [[390, 852], [360, 640], [320, 568]]) {
            await mobile.setViewportSize({ width, height });
            for (const key of ['playing', 'coop', 'summary', 'won']) {
                await render(mobile, key);
                await oneScreen(mobile, `${key} ${width}x${height}`);
            }
        }
        await mobile.setViewportSize({ width: 390, height: 852 });
        await render(mobile, 'playing');
        await mobile.screenshot({ path: path.join(output, 'mobile-playing.png'), fullPage: true });

        await render(mobile, 'hard');
        assert.equal(await mobile.locator('#aceOfSpadesDiscardBtn').isDisabled(), true);
        await explain(mobile, '#aceOfSpadesDiscardBtn');
        assert.match(await mobile.locator('.obg-explain-text').textContent(), /困难|噩梦|Hard|Nightmare/);
        assert.deepEqual(await actions(mobile), []);
        await mobile.keyboard.press('Escape');

        await render(mobile, 'won');
        assert.match(await mobile.locator('#aceOfSpadesSummaryTitle').textContent(), /Victory|胜利/);
        await mobile.screenshot({ path: path.join(output, 'mobile-won.png'), fullPage: true });
        await render(mobile, 'lost');
        assert.match(await mobile.locator('#aceOfSpadesSummaryTitle').textContent(), /Defeat|失败/);

        await render(mobile, 'playing');
        await mobile.locator('#aceOfSpadesHelpBtn').tap();
        await mobile.locator('.obg-help-dialog[open]').waitFor();
        await bounds(mobile, 'mobile help');
        await mobile.screenshot({ path: path.join(output, 'mobile-help.png') });
        await mobile.keyboard.press('Escape');
        assert.equal(await mobile.locator('.obg-help-dialog[data-obg-help-game]').isVisible(), false);
        await mobile.locator('#aceOfSpadesExplainBtn').tap();
        assert.equal(await mobile.locator('#aceOfSpadesExplainBtn').getAttribute('aria-pressed'), 'true');
        await mobile.keyboard.press('Escape');
        assert.equal(await mobile.locator('#aceOfSpadesExplainBtn').getAttribute('aria-pressed'), 'false');

        await render(mobile, 'playing');
        await mobile.locator('[data-ace-of-spades-explain="hands"]').tap();
        assert.match(await mobile.locator('#aceOfSpadesTooltip').textContent(), /Hands|子弹/);
        await mobile.waitForFunction(() => document.getElementById('aceOfSpadesTooltip').classList.contains('hidden'), null, { timeout: 5000 });

        // Hint: the button sits left of Help, ranks the options and can select the suggested cards.
        await render(mobile, 'playing');
        const hintBox = await mobile.locator('#aceOfSpadesHintBtn').boundingBox();
        const helpBox = await mobile.locator('#aceOfSpadesHelpBtn').boundingBox();
        assert.ok(hintBox && helpBox && hintBox.x < helpBox.x, 'Hint is not left of Help');
        assert.ok(hintBox.x >= 0 && hintBox.x + hintBox.width <= 390 + 1, 'Hint button overflows the phone width');
        await mobile.locator('#aceOfSpadesHintBtn').tap();
        await mobile.locator('.ace-of-spades-hint-dialog[open]').waitFor();
        assert.equal(await mobile.locator('.ace-of-spades-hint-dialog .obg-help-body').getAttribute('lang'), 'zh-CN');
        await feedPreview(mobile, hints.playing);
        await mobile.locator('.ace-of-spades-hint-dialog .obg-help-body ol li').first().waitFor();
        const hintText = await mobile.locator('.ace-of-spades-hint-dialog .obg-help-body').textContent();
        assert.match(hintText, /现在可以做什么/);
        assert.match(hintText, /当前局势/);
        assert.match(hintText, /优先级/);
        assert.match(hintText, /理由|伤害|生命/);
        await mobile.locator('.ace-of-spades-hint-dialog [data-obg-help-lang="en"]').tap();
        assert.equal(await mobile.locator('.ace-of-spades-hint-dialog .obg-help-body').getAttribute('lang'), 'en');
        assert.match(await mobile.locator('.ace-of-spades-hint-dialog .obg-help-body').textContent(), /Priorities/);
        await mobile.screenshot({ path: path.join(output, 'mobile-hint.png') });
        const hintSelect = mobile.locator('.ace-of-spades-hint-dialog [data-aos-hint-cards]').first();
        assert.ok(await hintSelect.count() >= 1, 'no selectable suggestion in the hint');
        await hintSelect.tap();
        assert.equal(await mobile.locator('.ace-of-spades-hint-dialog').isVisible(), false);
        assert.ok(await selectedCards(mobile).count() > 0, 'the hint selection did nothing');
        assert.deepEqual(await actions(mobile), []);

        await render(mobile, 'waiting');
        await mobile.locator('#aceOfSpadesHintBtn').tap();
        await mobile.locator('.ace-of-spades-hint-dialog[open]').waitFor();
        assert.match(await mobile.locator('.ace-of-spades-hint-dialog .obg-help-body').textContent(), /turn|轮到/);
        await mobile.keyboard.press('Escape');
        assert.equal(await mobile.locator('.ace-of-spades-hint-dialog').isVisible(), false);

        await render(mobile, 'summary');
        await mobile.locator('#aceOfSpadesHintBtn').tap();
        await mobile.locator('.ace-of-spades-hint-dialog[open]').waitFor();
        assert.match(await mobile.locator('.ace-of-spades-hint-dialog .obg-help-body').textContent(), /Next Duel/);
        await mobile.locator('.ace-of-spades-hint-dialog .obg-help-close').tap();
        assert.equal(await mobile.locator('.ace-of-spades-hint-dialog').isVisible(), false);

        assert.deepEqual(errors, [], 'page errors');
        console.log('PASS interactions: selection, overlay, bonuses, dialogs, Help, Explain, Escape');
    } finally {
        if (browser) await browser.close();
        server.close();
    }
})().catch(error => {
    console.error(error);
    process.exit(1);
});
