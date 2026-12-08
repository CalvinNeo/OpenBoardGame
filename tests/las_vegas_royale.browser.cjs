// Run from the repository root. PYTHON and PLAYWRIGHT_MODULE may select runtimes.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const python = process.env.PYTHON || 'python';
const views = JSON.parse(execFileSync(python, ['-m', 'tests.las_vegas_royale_fixtures'], {cwd: root, encoding: 'utf8'}));
const output = path.join(root, 'build/las-vegas-royale-qa');
fs.mkdirSync(output, {recursive: true});
const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/games') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify([{game_id: 'las_vegas', name: 'Las Vegas', min_players: 2, max_players: 5}]));
        return;
    }
    const file = path.resolve(root, url.pathname === '/' ? 'static/index.html' : `.${decodeURIComponent(url.pathname)}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', ({'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'})[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
});
async function render(page, key) {
    await page.evaluate(({view, key}) => {
        playerId = view.you;
        roomSessionReady = true;
        const room = {room_id: `royale-${key}`, game_type: 'las_vegas', status: 'in_game', players: view.players, host_id: 'p0', game_config: view.config};
        renderRoomState(room);
        renderGameState({room_id: room.room_id, game_type: 'las_vegas', view});
    }, {view: views[key], key});
}
async function lastAction(page) { return page.evaluate(() => vegasActions.at(-1)); }
async function checkHint(page, key, width) {
    const before = await page.evaluate(() => vegasActions.length);
    const hintDialog = page.locator('dialog.obg-hint-dialog');
    await page.locator('#lasVegasHintBtn').click();
    assert.equal(await page.locator('#lasVegasHintBtn').getAttribute('aria-expanded'), 'true');
    assert.equal(await hintDialog.locator('.obg-help-title').innerText(), 'Hint');
    for (const language of ['en', 'zh']) {
        await hintDialog.locator(`[data-obg-help-lang="${language}"]`).click();
        assert.ok((await hintDialog.locator('.lv-hint-summary').innerText()).length > 10, `${key} summary`);
        assert.ok(await hintDialog.locator('.lv-hint-item:visible').count() > 0, `${key} priorities`);
        assert.ok((await hintDialog.locator('.lv-hint-caveat').innerText()).length > 30, `${key} limitations`);
        const detail = hintDialog.locator('.lv-hint-more');
        if (await detail.count()) await detail.locator('summary').click();
        const issues = await hintDialog.evaluate(dialog => [...dialog.querySelectorAll('*')].filter(node => {
            const box = node.getBoundingClientRect();
            return !node.closest('.room-controls-layer') && node.checkVisibility() && box.width && (box.left < -1 || box.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1);
        }).map(node => `${node.className}: ${node.textContent.slice(0, 30)}`));
        assert.deepEqual(issues, [], `${width}px ${key} Hint ${language}`);
        const header = await hintDialog.locator('.obg-help-head').boundingBox();
        await hintDialog.locator('.obg-help-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
        assert.equal((await hintDialog.locator('.obg-help-head').boundingBox()).y, header.y, `${key} Hint header stays fixed`);
        if (await detail.count()) await detail.locator('summary').click();
    }
    await hintDialog.locator('.obg-help-body').evaluate(node => { node.scrollTop = 0; });
    if ([320, 390, 1024, 1440].includes(width) && ['playing', 'fifty_fifty'].includes(key)) {
        await page.screenshot({path: path.join(output, `hint-${key}-${width}.png`), fullPage: true});
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog.obg-hint-dialog[open]') && document.getElementById('lasVegasHintBtn').getAttribute('aria-expanded') === 'false');
    assert.equal(await hintDialog.evaluate(node => node.open), false);
    assert.equal(await page.locator('#lasVegasHintBtn').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#lasVegasHintBtn').evaluate(node => node === document.activeElement), true);
    assert.equal(await page.evaluate(() => vegasActions.length), before, `${key} Hint never sends actions`);
}
async function checkEarnings(page, key) {
    const view = views[key];
    const rendered = await page.locator('.lv-earning').evaluateAll(nodes => nodes.map(node => ({
        playerId: node.dataset.lvEarningPlayer,
        own: node.classList.contains('is-you'),
        sources: [...node.querySelectorAll('[data-lv-income]')].map(source => ({
            kind: source.dataset.lvIncome,
            face: Number(source.dataset.lvIncomeFace),
            amount: Number(source.dataset.lvIncomeAmount),
        })),
    })));
    assert.equal(rendered.length, view.round_summary.earnings.length, `${key} all players have a summary`);
    for (const row of view.round_summary.earnings) {
        const actual = rendered.find(item => item.playerId === row.player_id);
        assert.ok(actual, `${key} ${row.player_id}`);
        assert.equal(actual.own, row.player_id === view.you, `${key} highlight self only`);
        assert.equal(actual.sources.reduce((total, source) => total + source.amount, 0), row.amount, `${key} income reconciles`);
        const casinos = view.round_summary.casinos.flatMap(casino => casino.payouts
            .filter(payout => payout.player_id === row.player_id)
            .map(payout => ({kind: 'casino', face: casino.face, amount: payout.amount})));
        assert.deepEqual(actual.sources.filter(source => source.kind === 'casino'), casinos, `${key} exact casino sources`);
        if (row.adjustments) assert.equal(actual.sources.some(source => source.kind === 'legacy'), false, `${key} all new income is itemized`);
    }
    const overlaps = await page.locator('.lv-earning-heading, .lv-income-source').evaluateAll(nodes => nodes.filter(node => {
        const label = node.firstElementChild.getBoundingClientRect();
        const amount = node.lastElementChild.getBoundingClientRect();
        return label.right > amount.left + 1;
    }).map(node => node.innerText));
    assert.deepEqual(overlaps, [], `${key} names and sources do not overlap amounts`);
}
(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true});
        const page = await browser.newPage({viewport: {width: 1280, height: 1000}});
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('https://fonts.googleapis.com/**', route => route.abort());
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => typeof socket !== 'undefined');
        await page.evaluate(async () => {
            socket.disconnect();
            await ensureGameAssets('las_vegas');
            window.vegasActions = [];
            sendAction = action => vegasActions.push(action);
            const room = {room_id: 'royale-lobby', game_type: 'las_vegas', status: 'lobby', players: [], game_config: {}};
            renderRoomState(room);
            socket.emitEvent(['room:state', room]);
        });
        await page.locator('#lasVegasEdition').selectOption('royale');
        assert.equal(await page.locator('#lasVegasHintBtn').count(), 1);
        await page.locator('#lasVegasHintBtn').click();
        assert.match(await page.locator('dialog.obg-hint-dialog .lv-hint-summary').innerText(), /还未开局/);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#roomPanel #lasVegasEdition').count(), 1);
        assert.equal(await page.locator('#lasVegasPanel select').count(), 0);
        assert.deepEqual(await page.evaluate(() => getLasVegasConfig()), {edition: 'royale', neutral_dice: false});
        const start = await page.evaluate(() => {
            const original = ensureRoomConnection, originalRequest = sendRoomRequest;
            let request;
            ensureRoomConnection = () => true;
            sendRoomRequest = (event, payload) => { request = {event, payload}; };
            try { emitRoomStart(); } finally { ensureRoomConnection = original; sendRoomRequest = originalRequest; }
            return request;
        });
        assert.equal(start.event, 'room:start');
        assert.deepEqual(start.payload.config, {edition: 'royale', neutral_dice: false});
        assert.equal(await page.locator('#lasVegasNeutralOption').isVisible(), false);
        await page.locator('#lasVegasHelpBtn').click();
        assert.match(await page.locator('#lasVegasDialogBody').innerText(), /16 种玩法/);
        await page.locator('[data-lv-language="en"]').click();
        assert.match(await page.locator('#lasVegasHelpSection').innerText(), /Win by having/);
        await page.locator('[data-lv-help-tab="tiles"]').click();
        assert.equal(await page.locator('#lasVegasHelpSection h3').count(), 16);
        assert.match(await page.locator('#lasVegasHelpSection').innerText(), /Biggy counts twice/);
        await page.locator('[data-lv-language="zh"]').click();
        await page.locator('[data-lv-help-tab="basics"]').click();
        await page.keyboard.press('Escape');
        await render(page, 'playing');
        assert.equal(await page.locator('.lv-log-box').getAttribute('open'), null);
        assert.equal(await page.locator('.lv-wallet').getAttribute('open'), null);
        assert.equal(await page.locator('.lv-roll-tray, .lv-sidebar').count(), 0);
        assert.match(await page.locator('.lv-big-badge').innerText(), /大骰/);
        assert.equal(await page.locator('.lv-roll-group[data-lv-face="6"]').isDisabled(), true);
        await page.locator('.lv-roll-group[data-lv-face="1"]').click();
        assert.equal(await page.locator('.lv-casino.is-selected [data-lv-action="place"]').count(), 1);
        assert.match(await page.locator('.lv-casino').first().locator('.lv-dice-count').innerText(), /4🎲/);
        await page.locator('[data-lv-action="place"]').click();
        assert.deepEqual(await lastAction(page), {type: 'place', round: 1, turn: 1, face: 1});
        await render(page, 'playing');
        await page.locator('[data-lv-action="royale_pass"]').click();
        assert.equal((await lastAction(page)).type, 'royale_pass');
        for (const key of ['lucky_punch', 'lucky_guess', 'fifty_fifty', 'no_entry', 'knockout', 'block_it', 'handicap', 'double_down', 'nice_dice', 'my_choice', 'black_pick']) {
            await render(page, key);
            const decision = views[key].decision;
            await page.locator('[data-lv-option]').first().click();
            assert.deepEqual(await lastAction(page), {type: 'royale_choose', round: 1, turn: 1, decision: decision.id, option: decision.options[0].id});
        }
        await render(page, 'black_split');
        assert.equal(await page.locator('[data-lv-option]').isDisabled(), true);
        await page.locator('[data-lv-token="0"]').click();
        await page.locator('[data-lv-token="3"]').click();
        await page.locator('[data-lv-option]').click();
        assert.equal((await lastAction(page)).option, '9');
        await render(page, 'black_waiting');
        assert.equal(await page.locator('[data-lv-token], [data-lv-option]').count(), 0);
        assert.match(await page.locator('.lv-controls').innerText(), /等待 Mira/);
        assert.match(await page.locator('.lv-note-status').first().innerText(), /已发放/);
        await render(page, 'spectator');
        assert.equal(await page.locator('.lv-wallet').count(), 0);
        assert.equal(await page.locator('[data-lv-action="royale_pass"]').count(), 0);
        for (const width of [320, 390, 600, 768, 1024, 1440]) {
            await page.setViewportSize({width, height: 1000});
            for (const key of Object.keys(views)) {
                await render(page, key);
                await checkHint(page, key, width);
                if (views[key].phase === 'round_end') {
                    await checkEarnings(page, key);
                    if ([320, 390, 1024, 1440].includes(width) && ['classic_settled', 'neutral_settled', 'income_breakdown'].includes(key)) {
                        await page.locator('.lv-review').screenshot({path: path.join(output, `payouts-${key}-${width}.png`)});
                    }
                }
                const issues = await page.evaluate(() => [...document.querySelectorAll('#lasVegasPanel *')].filter(node => {
                    const r = node.getBoundingClientRect(), s = getComputedStyle(node);
                    return node.checkVisibility() && r.width && r.height && (r.left < -1 || r.right > innerWidth + 1 ||
                        (node.clientWidth && node.scrollWidth > node.clientWidth + 1 && !['auto', 'hidden'].includes(s.overflowX)));
                }).map(node => `${node.className}: ${node.textContent.slice(0, 35)}`));
                assert.deepEqual(issues, [], `${width}px ${key}`);
                assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${width}px ${key} page overflow`);
                const playerHeights = await page.locator('.lv-player-heading').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
                assert.ok(playerHeights.every(height => height < 28), `${width}px ${key} player headings wrap: ${playerHeights}`);
            }
            await render(page, 'playing');
            await page.locator('#lasVegasHelpBtn').click();
            for (const language of ['en', 'zh']) {
                await page.locator(`[data-lv-language="${language}"]`).click();
                for (const tab of ['basics', 'rules', 'controls', 'tiles']) {
                    await page.locator(`[data-lv-help-tab="${tab}"]`).click();
                    assert.equal(await page.locator('#lasVegasDialog').evaluate(node => node.scrollWidth > node.clientWidth + 1), false, `${width}px Help ${language}/${tab}`);
                }
            }
            await page.keyboard.press('Escape');
            const header = await page.locator('.game-panel[data-game-theme="las_vegas"] > .panel-header').evaluate(node => {
                const box = node.getBoundingClientRect();
                return {width: box.width, overflow: node.scrollWidth > node.clientWidth + 1};
            });
            assert.equal(header.overflow, false, `${width}px header`);
            const headerControls = await page.evaluate(() => {
                const bounds = id => {
                    const box = document.getElementById(id).getBoundingClientRect();
                    return {left: box.left, right: box.right, top: box.top, bottom: box.bottom};
                };
                return {hint: bounds('lasVegasHintBtn'), help: bounds('lasVegasHelpBtn'), reconnect: bounds('gameReconnectBtn'),
                    title: document.querySelector('.game-panel-title h2').getBoundingClientRect().toJSON()};
            });
            assert.ok(headerControls.hint.right <= headerControls.help.left, `${width}px Hint is left of Help`);
            assert.ok(headerControls.title.right <= headerControls.reconnect.left, `${width}px title does not overlap Reconnect`);
            assert.ok(headerControls.reconnect.bottom > headerControls.hint.top && headerControls.reconnect.top < headerControls.hint.bottom, `${width}px header stays on one line`);
            if ([320, 390, 1024, 1440].includes(width)) {
                await page.locator('.lv-roll-group[data-lv-face="1"]').click();
                const metrics = await page.evaluate(() => {
                    const bounds = selector => document.querySelector(selector).getBoundingClientRect();
                    const board = bounds('.lv-casinos');
                    const panel = bounds('.game-panel[data-game-theme="las_vegas"]');
                    const confirm = bounds('[data-lv-action="place"]');
                    const selected = bounds('.lv-casino.is-selected');
                    return {width: innerWidth, panelHeight: Math.ceil(panel.height), boardHeight: Math.ceil(board.height), boardTop: Math.ceil(board.top), boardBottom: Math.ceil(board.bottom), confirmTop: Math.ceil(confirm.top - selected.top)};
                });
                assert.ok(metrics.panelHeight < (width < 500 ? 760 : 580), `${width}px compact height: ${JSON.stringify(metrics)}`);
                assert.ok(metrics.boardTop < 275, `${width}px board should start near the top`);
                assert.ok(metrics.confirmTop < 155, `${width}px confirmation should be beside the selection`);
                fs.writeFileSync(path.join(output, `metrics-${width}.json`), JSON.stringify(metrics, null, 2));
                await page.screenshot({path: path.join(output, `board-${width}.png`), fullPage: true});
                await render(page, 'crowded');
                await page.locator('.lv-wallet > summary').click();
                assert.equal(await page.locator('.lv-wallet-notes > span').count(), 2);
                await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
                await page.screenshot({path: path.join(output, `crowded-${width}.png`), fullPage: true});
                await page.locator('.lv-wallet > summary').click();
            }
        }
        await page.setViewportSize({width: 1440, height: 1000});
        await render(page, 'playing');
        await page.locator('.lv-roll-group[data-lv-face="1"]').click();
        await page.locator('#lasVegasHintBtn').click();
        const oldSummary = await page.locator('dialog.obg-hint-dialog .lv-hint-summary').innerText();
        await render(page, 'fifty_fifty');
        assert.equal(await page.locator('dialog.obg-hint-dialog').evaluate(node => node.open), true);
        assert.notEqual(await page.locator('dialog.obg-hint-dialog .lv-hint-summary').innerText(), oldSummary);
        assert.match(await page.locator('dialog.obg-hint-dialog .lv-hint-summary').innerText(), /Fifty Fifty/);
        await page.locator('dialog.obg-hint-dialog .obg-help-close').click();
        await render(page, 'playing');
        await page.locator('.lv-roll-group[data-lv-face="1"]').click();
        await page.locator('#lasVegasHintBtn').click();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.lv-casino.is-selected').count(), 1, 'Hint preserves an unsubmitted selection');
        await page.locator('#lasVegasExplainBtn').click();
        await page.locator('#lasVegasHintBtn').click();
        assert.equal(await page.locator('#lasVegasExplainBtn').getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator('dialog.obg-hint-dialog .obg-help-title').innerText(), 'Hint');
        await page.keyboard.press('Escape');
        await page.locator('#lasVegasHintBtn').focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('dialog.obg-hint-dialog').evaluate(node => node.open), true, 'keyboard opens Hint');
        await page.mouse.click(2, 2);
        assert.equal(await page.locator('dialog.obg-hint-dialog').evaluate(node => node.open), false, 'Hint backdrop closes');
        await page.locator('#lasVegasHintBtn').click();
        await page.evaluate(() => showLasVegasHeaderActions(false));
        assert.equal(await page.locator('dialog.obg-hint-dialog').evaluate(node => node.open), false, 'leaving closes Hint');
        await render(page, 'playing');
        const beforePending = await page.evaluate(() => vegasActions.length);
        await page.locator('[data-lv-action="royale_pass"]').click();
        await page.locator('#lasVegasHintBtn').click();
        assert.match(await page.locator('dialog.obg-hint-dialog .lv-hint-summary').innerText(), /服务器确认/);
        assert.equal(await page.evaluate(() => vegasActions.length), beforePending + 1);
        await page.keyboard.press('Escape');
        await render(page, 'income_breakdown');
        const ownIncome = page.locator('[data-lv-earning-player="p0"]');
        assert.equal(await ownIncome.locator('[data-lv-income="casino"]').count(), 2);
        assert.equal(await ownIncome.locator('[data-lv-income="pass"]').getAttribute('data-lv-income-amount'), '-20000');
        assert.equal(await ownIncome.locator('[data-lv-income-tile="pay_day"]').getAttribute('data-lv-income-amount'), '40000');
        assert.equal(await ownIncome.locator('[data-lv-income-tile="high_five"]').getAttribute('data-lv-income-amount'), '100000');
        assert.equal(await ownIncome.locator('[data-lv-income-tile="bad_luck"]').getAttribute('data-lv-income-amount'), '-50000');
        assert.match(await page.locator('[data-lv-earning-player="p4"]').innerText(), /本轮无收支/);
        await page.locator('#lasVegasExplainBtn').click();
        await ownIncome.locator('[data-lv-income-tile="pay_day"] > span').click();
        assert.match(await page.locator('#lasVegasDialogBody').innerText(), /Pay Day.*赌场 1.*\+\$40,000.*合计 2 次/s);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#lasVegasExplainBtn').getAttribute('aria-pressed'), 'false');
        await render(page, 'income_waiting');
        assert.equal(await page.locator('[data-lv-action="next"]').isDisabled(), true);
        assert.match(await page.locator('.lv-action-line').innerText(), /1 \/ 5/);
        await render(page, 'income_spectator');
        assert.equal(await page.locator('.lv-earning.is-you').count(), 0);
        assert.equal(await page.locator('[data-lv-action="next"]').isDisabled(), true);
        await render(page, 'legacy_income');
        assert.match(await page.locator('[data-lv-earning-player="p0"] [data-lv-income="legacy"]').innerText(), /旧存档/);
        assert.equal(await page.locator('[data-lv-earning-player="p0"] [data-lv-income="bonus"]').count(), 0);
        await render(page, 'playing');
        await page.screenshot({path: path.join(output, 'desktop.png'), fullPage: true});
        await page.locator('#lasVegasExplainBtn').click();
        await page.locator('.lv-tile h4 > span').first().click();
        assert.ok((await page.locator('#lasVegasDialogBody').innerText()).length > 25);
        await page.keyboard.press('Escape');
        await render(page, 'playing');
        await page.locator('.lv-wallet > summary').click();
        await page.locator('.lv-roll-group[data-lv-face="1"]').click();
        assert.equal(await page.locator('.lv-wallet').getAttribute('open'), '');
        await page.locator('.lv-wallet > summary').click();
        await page.locator('.lv-log-box > summary').click();
        assert.equal(await page.locator('.lv-log-box').getAttribute('open'), '');
        await page.locator('.lv-roll-group[data-lv-face="1"]').click();
        assert.equal(await page.locator('.lv-log-box').getAttribute('open'), '');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.lv-casino.is-selected').count(), 0);
        await page.locator('#lasVegasExplainBtn').click();
        const disabledBox = await page.locator('.lv-roll-group[data-lv-face="6"]').boundingBox();
        const beforeExplain = await page.evaluate(() => vegasActions.length);
        await page.mouse.click(disabledBox.x + disabledBox.width / 2, disabledBox.y + disabledBox.height / 2);
        assert.equal(await page.locator('#lasVegasDialog').evaluate(node => node.open), true);
        assert.equal(await page.evaluate(() => vegasActions.length), beforeExplain);
        await page.keyboard.press('Escape');
        await page.locator('#lasVegasExplainBtn').click();
        await page.locator('.lv-banknotes [data-lv-tip]').first().click();
        assert.match(await page.locator('#lasVegasDialogBody').innerText(), /50,000/);
        await page.keyboard.press('Escape');
        await render(page, 'black_split');
        await page.screenshot({path: path.join(output, 'secret-split.png'), fullPage: true});
        await page.setViewportSize({width: 390, height: 852});
        await render(page, 'playing');
        await page.screenshot({path: path.join(output, 'mobile.png'), fullPage: true});
        await render(page, 'final');
        assert.match(await page.locator('.lv-final').innerText(), /3 轮奖金/);
        await render(page, 'settled');
        await page.screenshot({path: path.join(output, 'settled-390.png'), fullPage: true});
        await page.locator('[data-lv-action="next"]').click();
        assert.equal((await lastAction(page)).type, 'next_round');
        for (const edition of ['classic', 'neutral']) {
            await render(page, `${edition}_playing`);
            assert.equal(await page.locator('.lv-tile').count(), 0);
            assert.equal(await page.locator('[data-lv-action="royale_pass"]').count(), 0);
            await page.locator('.lv-roll-group').first().click();
            await page.locator('.lv-casino.is-selected [data-lv-action="place"]').click();
            assert.equal((await lastAction(page)).type, 'place');
            await page.locator('#lasVegasHelpBtn').click();
            await page.locator('[data-lv-language="en"]').click();
            await page.locator('[data-lv-help-tab="basics"]').click();
            assert.match(await page.locator('#lasVegasHelpSection').innerText(), /4 rounds/);
            assert.equal(await page.locator('[data-lv-help-tab="tiles"]').count(), 0);
            await page.keyboard.press('Escape');
        }
        const mobile = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
        const touchPage = await mobile.newPage();
        touchPage.on('pageerror', error => errors.push(error.message));
        await touchPage.goto(`http://127.0.0.1:${server.address().port}`);
        await touchPage.evaluate(async () => {
            socket.disconnect();
            await ensureGameAssets('las_vegas');
            window.vegasActions = [];
            sendAction = action => vegasActions.push(action);
        });
        for (const width of [320, 390]) {
            await touchPage.setViewportSize({width, height: 844});
            await render(touchPage, 'black_split');
            await touchPage.locator('#lasVegasHintBtn').tap();
            assert.equal(await touchPage.locator('dialog.obg-hint-dialog').isVisible(), true);
            const touchBefore = await touchPage.evaluate(() => vegasActions.length);
            await touchPage.locator('dialog.obg-hint-dialog .lv-hint-more > summary').tap();
            const session = await mobile.newCDPSession(touchPage);
            const area = await touchPage.locator('dialog.obg-hint-dialog .obg-help-body').boundingBox();
            await session.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: area.x + area.width / 2, y: area.y + area.height - 35}]});
            await session.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: area.x + area.width / 2, y: area.y + 35}]});
            await session.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
            assert.equal(await touchPage.evaluate(() => vegasActions.length), touchBefore, 'scrolling Hint never acts');
            await touchPage.locator('dialog.obg-hint-dialog .obg-help-close').tap();
            await touchPage.waitForFunction(() => document.getElementById('lasVegasHintBtn').getAttribute('aria-expanded') === 'false');
            assert.equal(await touchPage.locator('#lasVegasHintBtn').getAttribute('aria-expanded'), 'false');
            await render(touchPage, 'income_breakdown');
            await checkEarnings(touchPage, 'income_breakdown');
            await touchPage.locator('[data-lv-earning-player="p0"] [data-lv-income-tile="pay_day"] > span').tap();
            assert.match(await touchPage.locator('#lasVegasTooltip').innerText(), /Pay Day.*赌场 1.*\+\$40,000/s);
            await touchPage.locator('[data-lv-earning-player="p0"] [data-lv-income-tile="bad_luck"] > span').tap();
            assert.match(await touchPage.locator('#lasVegasTooltip').innerText(), /Bad Luck.*−\$50,000/s);
            await touchPage.waitForTimeout(3200);
            assert.equal(await touchPage.locator('#lasVegasTooltip').isVisible(), false);
            assert.deepEqual(await touchPage.evaluate(() => vegasActions), []);
        }
        await render(touchPage, 'playing');
        await touchPage.locator('.lv-roll-group[data-lv-face="1"]').tap();
        assert.equal(await touchPage.locator('.lv-casino.is-selected').count(), 1);
        await touchPage.locator('.lv-casino.is-selected [data-lv-action="place"]').tap();
        assert.equal((await lastAction(touchPage)).face, 1);
        assert.equal(await touchPage.locator('#lasVegasTooltip').isVisible(), false);
        await render(touchPage, 'playing');
        await touchPage.locator('.lv-player .lv-identity').last().tap();
        assert.match(await touchPage.locator('#lasVegasTooltip').innerText(), /LongPlayerName<&>/);
        await touchPage.locator('.lv-banner').tap();
        await touchPage.locator('.lv-status [data-lv-tip]').tap();
        assert.equal(await touchPage.locator('#lasVegasTooltip').isVisible(), true);
        const oldTip = await touchPage.locator('#lasVegasTooltip').innerText();
        await touchPage.locator('.lv-round-marker [data-lv-tip]').tap();
        assert.notEqual(await touchPage.locator('#lasVegasTooltip').innerText(), oldTip);
        await touchPage.waitForTimeout(3200);
        assert.equal(await touchPage.locator('#lasVegasTooltip').isVisible(), false);
        await touchPage.locator('.lv-banknotes [data-lv-tip]').first().tap();
        assert.match(await touchPage.locator('#lasVegasTooltip').innerText(), /50,000/);
        const noteBox = await touchPage.locator('.lv-roll-group[data-lv-face="1"]').boundingBox();
        const scrollSession = await mobile.newCDPSession(touchPage);
        const scrollX = noteBox.x + noteBox.width / 2, scrollY = noteBox.y + noteBox.height / 2;
        await scrollSession.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: scrollX, y: scrollY}]});
        await scrollSession.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: scrollX, y: scrollY - 60}]});
        await scrollSession.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        assert.equal(await touchPage.locator('.lv-casino.is-selected').count(), 0);
        await touchPage.locator('#lasVegasExplainBtn').tap();
        const touchBox = await touchPage.locator('.lv-roll-group[data-lv-face="6"]').boundingBox();
        const touchSession = await mobile.newCDPSession(touchPage);
        const touchX = touchBox.x + touchBox.width / 2, touchY = touchBox.y + touchBox.height / 2;
        await touchSession.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: touchX, y: touchY}]});
        await touchSession.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: touchX, y: touchY - 75}]});
        await touchSession.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        assert.equal(await touchPage.locator('#lasVegasDialog').evaluate(node => node.open), false);
        assert.equal(await touchPage.locator('#lasVegasExplainBtn').getAttribute('aria-pressed'), 'true');
        await touchPage.locator('.lv-status [data-lv-tip]').tap();
        assert.equal(await touchPage.locator('#lasVegasDialog').evaluate(node => node.open), true);
        assert.equal(await touchPage.locator('#lasVegasExplainBtn').getAttribute('aria-pressed'), 'false');
        assert.deepEqual(await touchPage.evaluate(() => vegasActions), [{type: 'place', round: 1, turn: 1, face: 1}]);
        await mobile.close();
        assert.deepEqual(errors, []);
        console.log(`PASS: Classic/neutral/Royale, actions, Biggy, secrets, payouts, bilingual Hint priorities/refresh/privacy, Help, disabled Explain, log, cancellation, touch scroll/tooltips; 6 widths × ${Object.keys(views).length} views.`);
    } finally {
        await browser?.close();
        await new Promise(resolve => server.close(resolve));
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
