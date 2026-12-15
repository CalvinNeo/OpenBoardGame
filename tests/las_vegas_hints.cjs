const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(root, 'static/games/las_vegas_hints.js'), 'utf8'), context);
const tools = context.window.lasVegasHintTools;
const plain = value => JSON.parse(JSON.stringify(value));
const hint = (view, options) => plain(tools.build(view, options));
const players = ['Alex', 'Blair', 'Casey'].map((name, index) => ({player_id: `p${index}`, name, remaining: 4, chips: 2}));
let checks = 0;

function check(name, run) {
    run();
    checks++;
    console.log(`PASS ${name}`);
}

function board(royale = false) {
    return {
        you: 'p0', edition: royale ? 'royale' : 'classic', config: {neutral_dice: false},
        phase: 'place', current_turn: 'p0', round: 1, total_rounds: royale ? 3 : 4,
        players: plain(players), legal_actions: ['place'], roll: {own: [1, 2], neutral: []},
        roll_pieces: [{id: 'p0:0', player_id: 'p0', face: 1, big: false, location: 'supply'},
            {id: 'p0:1', player_id: 'p0', face: 2, big: false, location: 'supply'}],
        casinos: Array.from({length: 6}, (_, index) => ({face: index + 1, banknotes: [60000],
            dice: {p0: 0, p1: 0, p2: 0}, neutral_dice: 0, gray_dice: 0})),
        tiles: [], tile_pieces: [], your_total: 100000, next_ready: [], winner: [],
    };
}

check('all positive-count ties and denominations match an independent oracle', () => {
    for (let encoded = 0; encoded < 1024; encoded++) {
        let remaining = encoded;
        const participants = ['p0', 'p1', 'p2', '__neutral__', '__gray__'].map(playerId => {
            const count = remaining % 4;
            remaining = Math.floor(remaining / 4);
            return {playerId, count};
        });
        const casino = {banknotes: [30000, 90000, 10000],
            dice: Object.fromEntries(participants.slice(0, 3).map(row => [row.playerId, row.count])),
            neutral_dice: participants[3].count, gray_dice: participants[4].count};
        const eligible = participants.filter(row => row.count && participants.filter(other => other.count === row.count).length === 1)
            .sort((first, second) => second.count - first.count);
        const expected = eligible.slice(0, 3).map((row, index) => ({player_id: row.playerId, dice: row.count, amount: [90000, 30000, 10000][index]}));
        assert.deepEqual(plain(tools.rankCasino(casino)).payouts, expected);
    }
});

check('prefer a paying casino over a higher note cancelled by a tie', () => {
    const view = board();
    view.roll.own = [1, 1, 2];
    view.casinos[0].banknotes = [90000];
    view.casinos[0].dice.p1 = 2;
    const model = hint(view);
    assert.equal(model.items[0].action.face, 2);
    assert.match(model.items.find(item => item.action.face === 1).reasons.join(' '), /Blair.*平手取消/);
});

check('compare a single awarded note, not the casino pool, and preserve dice', () => {
    const view = board();
    view.roll.own = [1, 2, 2];
    view.casinos[0].banknotes = [90000, 30000];
    view.casinos[0].dice.p1 = 4;
    view.casinos[1].banknotes = [50000];
    assert.equal(hint(view).items[0].action.face, 2);
    assert.match(hint(view).items.find(item => item.action.face === 1).reasons.join(' '), /\$30,000/);
    view.casinos[0].dice.p1 = 0;
    view.casinos[1].banknotes = [90000];
    view.roll.own = [1, 1, 1, 2];
    assert.equal(hint(view).items[0].action.face, 2);
});

check('neutral-only placement can cancel an opponent without spending own dice', () => {
    const view = board();
    view.config.neutral_dice = true;
    view.roll = {own: [2], neutral: [1, 1]};
    view.casinos[0].dice = {p0: 1, p1: 2, p2: 0};
    view.casinos[0].banknotes = [90000, 30000];
    view.casinos[1].banknotes = [10000];
    const model = hint(view);
    assert.equal(model.items[0].action.face, 1);
    assert.match(model.items[0].reasons.join(' '), /0 枚自己的骰子及 2 枚白骰/);
    assert.match(model.items[0].reasons.join(' '), /\$30,000 → \$90,000/);
});

check('Biggy counts twice and closed or unrolled casinos are excluded', () => {
    const view = board(true);
    view.roll_pieces[0].big = true;
    view.casinos[0].dice.p1 = 1;
    view.casinos[0].banknotes = [90000];
    assert.equal(hint(view).items[0].action.face, 1);
    assert.match(hint(view).items[0].reasons.join(' '), /计两点的大骰/);
    view.closed_casino = 1;
    assert.deepEqual(hint(view).items.map(item => item.action.face), [2]);
});

check('High Five is valuable only when its unclaimed threshold is reached', () => {
    const view = board(true);
    view.tiles = [{id: 'high_five', name: 'High Five · 五骰大奖', face: 1, owner: null}];
    view.casinos[0].dice.p0 = 4;
    view.casinos[0].banknotes = [30000];
    view.casinos[1].banknotes = [90000];
    assert.equal(hint(view).items[0].action.face, 1);
    assert.match(hint(view).items[0].reasons.join(' '), /达到 5.*\$100,000/);
    view.tiles[0].owner = 'p1';
    assert.equal(hint(view).items[0].action.face, 2);
    assert.match(hint(view).items.find(item => item.action.face === 1).reasons.join(' '), /Blair/);
});

check('Bad Luck fine avoidance can outrank a larger casino note', () => {
    const view = board(true);
    view.tiles = [{id: 'bad_luck', name: 'Bad Luck · 厄运', face: 1}];
    view.roll.own = [1, 1, 2];
    view.roll_pieces.push({id: 'p0:2', face: 1, big: false, location: 'supply'});
    view.casinos[0].dice = {p0: 0, p1: 1, p2: 1};
    view.casinos[0].banknotes = [30000];
    assert.equal(hint(view).items[0].action.face, 1);
    assert.match(hint(view).items[0].reasons.join(' '), /暂时避开最高 \$50,000/);
});

check('Fifty Fifty uses exact dice odds and compares collecting now', () => {
    const view = board(true);
    view.legal_actions = ['royale_choose'];
    view.decision = {kind: 'fifty_fifty', face: 1, total: 7, reward: 30000,
        options: ['stop', 'higher', 'lower'].map(id => ({id, label: id}))};
    view.tiles = [{id: 'fifty_fifty', name: 'Fifty Fifty', face: 1}];
    assert.equal(hint(view).items[0].action.option, 'stop');
    assert.match(hint(view).items.find(item => item.action.option === 'higher').reasons.join(' '), /15\/36/);
    view.decision.total = 2;
    assert.equal(hint(view).items[0].action.option, 'higher');
    assert.match(hint(view).items[0].reasons.join(' '), /35\/36.*38,889/);
});

check('optional manipulation skip has no fictitious payout or NaN', () => {
    const view = board(true);
    view.legal_actions = ['royale_choose'];
    view.decision = {kind: 'manipulate', face: 1, options: [{id: 'skip', label: 'Skip'}]};
    const result = hint(view).items[0];
    assert.equal(result.score, 0);
    assert.match(result.reasons.join(' '), /不改变赌场排名/);
});

check('My Choice cannot recommend a golden placement without a supply die', () => {
    const view = board(true);
    view.players[0].remaining = 0;
    view.legal_actions = ['royale_choose'];
    view.decision = {kind: 'my_choice', face: 1, options: [{id: '6', label: 'Golden'}, {id: '3', label: 'Cash'}]};
    assert.equal(hint(view).items[0].action.option, '3');
    assert.match(hint(view).items[1].reasons.join(' '), /没有剩余骰子/);
});

check('Prime Time compares both bonus dice and avoids a one-die tie', () => {
    const view = board(true);
    view.tiles = [{id: 'prime_time', name: 'Prime Time', face: 1, last_roll: [2, 2]}];
    view.legal_actions = ['royale_choose'];
    view.decision = {kind: 'prime_time', face: 1, options: [0, 1, 2, 3].map(mask => ({id: String(mask), label: `Add ${mask}`}))};
    view.casinos[1].banknotes = [90000, 40000];
    view.casinos[1].dice = {p0: 2, p1: 3, p2: 0};
    const model = hint(view);
    assert.equal(model.items[0].action.option, '3');
    assert.ok(model.items.find(item => item.action.option === '0').score > model.items.find(item => item.action.option === '1').score);
});

check('Nice Dice does not sacrifice a larger casino note for a smaller reward', () => {
    const view = board(true);
    view.casinos[0].banknotes = [90000];
    view.casinos[0].dice.p0 = 1;
    view.casinos[0].pieces = [{id: 'p0:0', player_id: 'p0', face: 1, big: false, location: 'casino:1'}];
    view.roll_pieces = [];
    view.tiles = [{id: 'nice_dice', name: 'Nice Dice', face: 1}];
    view.legal_actions = ['royale_choose'];
    view.decision = {kind: 'nice_dice', face: 1, options: [{id: 'skip', label: 'Skip'}, {id: 'p0:0', label: 'Reward'}]};
    assert.equal(hint(view).items[0].action.option, 'skip');
});

check('Double Down balances the casino claim against the separate payout', () => {
    const view = board(true);
    view.casinos[0].banknotes = [90000];
    view.casinos[0].dice.p0 = 1;
    view.tiles = [{id: 'double_down', name: 'Double Down', face: 1}];
    view.legal_actions = ['royale_choose'];
    view.decision = {kind: 'double_down', face: 1, options: [{id: '0:0', label: 'Keep'}, {id: '1:0', label: 'Move'}]};
    assert.equal(hint(view).items[0].action.option, '0:0');
    view.casinos[0].dice.p1 = 1;
    assert.equal(hint(view).items[0].action.option, '1:0');
});

check('Block It can prioritize a gray-dice tie cancelling an opponent', () => {
    const view = board(true);
    view.casinos[0].banknotes = [90000];
    view.casinos[0].dice.p1 = 1;
    view.tiles = [{id: 'block_it', name: 'Block It', face: 3, groups: [1, 2]}];
    view.legal_actions = ['royale_choose'];
    view.decision = {kind: 'block_it', face: 3, options: [{id: '0:1', label: 'Cancel'}, {id: '0:2', label: 'Empty'}]};
    assert.equal(hint(view).items[0].action.option, '0:1');
});

check('Power Play is compared against rolling when it can secure a valuable note', () => {
    const view = board(true);
    view.phase = 'roll';
    view.legal_actions = ['roll', 'royale_power'];
    view.casinos[4].banknotes = [100000];
    view.tiles = [{id: 'power_play', name: 'Power Play', face: 1, owner: 'p0'}];
    assert.equal(hint(view).items[0].action.type, 'royale_power');
    assert.match(hint(view).items[0].reasons.join(' '), /不花 Pass 筹码/);
});

check('pending, lobby and a forced free pass produce appropriate legal steps', () => {
    const view = board(true);
    assert.match(hint(view, {pending: true}).summary, /服务器确认/);
    assert.equal(hint(view, {pending: true}).items.filter(item => item.action).length, 0);
    assert.match(hint(null).summary, /还未开局/);
    view.legal_actions = ['royale_pass'];
    assert.equal(hint(view).items[0].action.type, 'royale_pass');
    assert.match(hint(view).items[0].title, /Free/);
});

const views = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-m', 'tests.las_vegas_royale_fixtures'], {cwd: root, encoding: 'utf8'}));

check('all real public views return deterministic, immutable, legal advice in both languages', () => {
    for (const [key, view] of Object.entries(views)) for (const language of ['zh', 'en']) {
        const saved = JSON.stringify(view);
        const model = hint(view, {language});
        assert.equal(JSON.stringify(view), saved, `${key} does not mutate state`);
        assert.deepEqual(hint(view, {language}), model, `${key} is deterministic`);
        assert.ok(model.summary && model.caveat && model.items.length, key);
        for (const item of model.items) {
            assert.ok(Number.isFinite(item.score) && item.reasons.length && item.priority > 0, key);
            if (!item.action) continue;
            assert.ok(view.legal_actions.includes(item.action.type), `${key}: ${item.action.type}`);
            if (item.action.type === 'place') {
                assert.ok([...view.roll.own, ...view.roll.neutral].includes(item.action.face), key);
                assert.notEqual(item.action.face, view.closed_casino, key);
            }
            if (item.action.type === 'royale_choose') assert.ok(view.decision.options.some(option => option.id === item.action.option), key);
        }
        const hidden = plain(view);
        hidden.banknote_deck = [999999999];
        hidden.secret = 'not available to the player';
        hidden.players.filter(row => row.player_id !== view.you).forEach(row => { row.total = 999999999; row.banknotes = [999999999]; });
        assert.deepEqual(hint(hidden, {language}), model, `${key} does not consult hidden totals or future cards`);
    }
});

check('secret guesses and box choices are honestly tied, not predicted', () => {
    for (const key of ['lucky_guess', 'black_pick']) {
        const model = hint(views[key]);
        assert.ok(model.items.every(item => item.priority === 1), key);
        assert.match(model.items[0].reasons.join(' '), /未知|秘密|不知道/);
    }
    assert.ok(hint(views.black_split).items[0].reasons[0].includes('$60,000'));
    assert.equal(hint(views.income_waiting).items.filter(item => item.action).length, 0);
    assert.equal(hint(views.spectator).items.filter(item => item.action).length, 0);
});

console.log(`PASS ${checks} Hint checks, 1,024 ranking combinations and ${Object.keys(views).length} real public views in two languages.`);
