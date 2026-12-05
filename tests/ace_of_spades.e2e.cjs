// End to end smoke against a running server (default http://127.0.0.1:8777).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8777';

(async () => {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 852 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
        await page.goto(base);
        await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
        const created = await page.evaluate(() => new Promise(resolve => {
            socket.once('system:info', resolve);
            socket.once('system:error', error => resolve({ error }));
            socket.emit('room:create', { name: 'Calvin', game_type: 'ace_of_spades', config: { difficulty: 'normal' } });
        }));
        assert.ok(created.room_id, JSON.stringify(created));
        const started = await page.evaluate(({ room_id }) => new Promise(resolve => {
            const onState = payload => {
                if (payload?.view?.game_id === 'ace_of_spades' && payload.view.phase === 'playing') {
                    socket.off('game:state', onState);
                    resolve(payload.view);
                }
            };
            socket.on('game:state', onState);
            socket.once('system:error', error => resolve({ error }));
            socket.emit('room:ready', { room_id, ready: true });
            socket.emit('room:start', { room_id, config: { difficulty: 'normal' } });
        }), created);
        assert.equal(started.you, created.player_id);
        assert.equal(started.players[0].hand.length, 8);

        const preview = await page.evaluate(({ room_id, cards }) => new Promise(resolve => {
            socket.once('game:preview', resolve);
            socket.emit('game:preview', { room_id, request_id: 7, action: { type: 'play_hand', cards } });
        }), { room_id: created.room_id, cards: started.players[0].hand.slice(0, 5).map(card => card.id) });
        assert.equal(preview.request_id, 7);
        assert.equal(preview.preview.ok, true);

        const after = await page.evaluate(({ room_id, cards }) => new Promise(resolve => {
            const onState = payload => {
                if (payload?.view?.game_id === 'ace_of_spades' && payload.view.history.length) {
                    socket.off('game:state', onState);
                    resolve(payload.view);
                }
            };
            socket.on('game:state', onState);
            socket.once('system:error', error => resolve({ error }));
            socket.emit('game:action', { room_id, action: { type: 'play_hand', cards } });
        }), { room_id: created.room_id, cards: started.players[0].hand.slice(0, 5).map(card => card.id) });
        assert.equal(after.hands_left, started.hands_left - 1);
        assert.equal(after.history[after.history.length - 1].type, 'hand');
        assert.deepEqual(errors, []);
        console.log('PASS e2e: room create, start, preview, play hand', {
            combo: after.history[after.history.length - 1].combo,
            damage: after.history[after.history.length - 1].damage,
        });
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exit(1); });
