const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const context = { window: {} };
vm.runInNewContext(fs.readFileSync('static/games/emerald_skulls_hints.js', 'utf8'), context);
const tools = context.window.emeraldSkullsHintTools;
const plain = value => JSON.parse(JSON.stringify(value));
let checks = 0;
function check(name, run) { run(); checks++; console.log(`PASS ${name}`); }
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import copy, json
from game.emerald_skulls import EmeraldSkullsGame as Game
from tests.test_emerald_skulls_game import make_players
views = {}
state = Game.init_game({'seed':'hint-test'}, make_players(3))
active = state['active_player_id']
gambler = next(player for player in state['turn_order'] if player != active)
def save(key, viewer=active):
    views[key] = Game.get_public_view(state, viewer)
def act(player, action):
    _, error = Game.apply_action(state, player, action)
    assert error is None, (action, error)
def roll():
    for player in Game.get_public_view(state, active)['pending_bettors']:
        act(player, {'type':'pass_bet'})
    act(active, {'type':'roll'})
save('buy_free')
state['players'][active]['gears'] += 10
state['gear_supply'] -= 10
save('buy')
act(active, {'type':'buy_dice', 'count':5})
save('waiting')
save('bets', gambler)
act(gambler, {'type':'place_bet', 'bet_id':'pick_bust'})
save('bet_once', gambler)
act(gambler, {'type':'pass_bet'})
save('passed', gambler)
roll()
for die, face in zip(state['dice'], [3, 1, 'skull', 4, 4]):
    die['face'] = face
save('place')
act(active, {'type':'place_dice', 'level':3, 'die_ids':['die-1']})
save('press')
act(active, {'type':'continue_roll'})
save('reopened', gambler)
roll()
state['players'][active]['reroll_cubes'] = 1
for die in state['dice']:
    if die['zone'] == 'rolled': die['face'] = 1
save('rescue')
state['players'][active]['reroll_cubes'] = 0
state['nose_picks'] = 2
state['phase'] = 'post_place'
act(active, {'type':'chicken_out'})
save('review')
act(active, {'type':'next_turn'})
save('confirmed')
views['spectator'] = Game.get_public_view(state, 'spectator')
for key in ['place', 'bets', 'press']:
    views[key + '_low_pot'] = copy.deepcopy(views[key])
    views[key + '_low_pot']['gear_supply'] = 1
print(json.dumps(views))
`], { encoding: 'utf8' }));

check('all phases are deterministic, ranked, read-only, finite and legal', () => {
    for (const [key, view] of Object.entries(fixtures)) {
        const before = JSON.stringify(view);
        const advice = plain(tools.build(view));
        assert(advice.items.length, key);
        assert.deepEqual(advice, plain(tools.build(view)), key);
        assert.equal(JSON.stringify(view), before, key);
        for (const [index, item] of advice.items.entries()) {
            assert.equal(item.priority, index + 1);
            assert(item.title && item.reasons.length && item.reasons.every(Boolean));
            assert(Number.isFinite(item.value));
            if (item.action) assert(view.legal_actions.includes(item.action.type), `${key}: ${item.action.type}`);
            if (item.action?.type === 'place_bet') assert(view.betting_options.find(bet => bet.bet_id === item.action.bet_id).available);
            if (item.action?.type === 'place_dice') {
                const dice = item.action.die_ids.map(dieId => view.dice.find(die => die.die_id === dieId));
                assert(dice.length > 0 && dice.every(die => die.zone === 'rolled' && (die.face === 'skull' || die.face === item.action.level)));
                assert(item.action.level >= view.minimum_level);
                assert(dice.length + view.dice.filter(die => die.zone === 'board' && die.level === item.action.level).length <= ({ 4: 2, 5: 1 }[item.action.level] || 7));
            }
        }
    }
});
check('free dice, affordability, waiting, pending and spectator handling', () => {
    assert.equal(tools.build(fixtures.buy_free).items.length, 1);
    assert.equal(tools.build(fixtures.buy_free).items[0].action.count, 3);
    assert.equal(tools.build(fixtures.buy).items.length, 5);
    assert.match(tools.build(fixtures.waiting).items[0].title, /等待押注者/);
    assert.equal(tools.build(fixtures.spectator).items[0].action, null);
    assert.equal(tools.build(fixtures.place, { pending: true }).items[0].action, null);
    assert.equal(tools.build(null).items[0].action, null);
});
check('same-side exclusion survives reopened betting and pass stays available', () => {
    for (const key of ['bet_once', 'reopened']) {
        const items = tools.build(fixtures[key]).items;
        assert(!items.some(item => item.action?.bet_id === 'pick_bust'));
        assert(items.some(item => item.action?.type === 'pass_bet'));
    }
    assert(tools.build(fixtures.passed).items.every(item => !item.action));
});
check('placement caps, wild dice, rescues and continue/stop explanations', () => {
    const placements = tools.build(fixtures.place).items.filter(item => item.action?.type === 'place_dice');
    assert(placements.some(item => item.action.level === 4 && item.action.die_ids.length === 2));
    assert(!placements.some(item => item.action.level === 4 && item.action.die_ids.length > 2));
    const rescues = tools.build(fixtures.rescue).items;
    for (const action of ['spend_reroll_cube', 'pick_nose', 'accept_bust']) assert(rescues.some(item => item.action?.type === action));
    assert.match(rescues.find(item => item.action?.type === 'pick_nose').reasons.join(''), /下限仍为 3/);
    assert.match(tools.build(fixtures.press).items.find(item => item.action.type === 'chicken_out').reasons.join(''), /骷髅骰.*不计分/);
});
check('risk is exact for the next roll before rescue', () => {
    const position = { board: [], floor: 4, hand: 2, supply: 5, cubes: 0, picks: 0 };
    assert(Math.abs(tools.bustRisk(position) - 0.25) < 1e-10);
    position.board = [{ face: 4, level: 4 }, { face: 4, level: 4 }];
    assert(Math.abs(tools.bustRisk(position) - (4 / 6) ** 2) < 1e-10);
});
check('seven-die rerolls, nose-pick limit and confirmed reviews stay accurate', () => {
    const view = plain(fixtures.rescue);
    for (const die of view.dice) if (die.zone === 'supply') { die.zone = 'rolled'; die.face = 1; }
    const cube = tools.build(view).items.find(item => item.action?.type === 'spend_reroll_cube');
    assert.match(cube.reasons.join(''), /不再加骰/);
    view.nose_picks = 2;
    view.legal_actions = ['spend_reroll_cube', 'accept_bust'];
    assert(!tools.build(view).items.some(item => item.action?.type === 'pick_nose'));
    assert(tools.build(fixtures.confirmed).items.every(item => !item.action));
    view.game_over = true;
    view.phase = 'game_over';
    view.legal_actions = ['play_again'];
    assert.equal(tools.build(view).items[0].action.type, 'play_again');
});
check('low pot prioritizes preserving markers and caps payout choices', () => {
    const view = plain(fixtures.bets);
    view.gear_supply = 1;
    assert.equal(tools.build(view).items[0].action.type, 'pass_bet');
    view.legal_actions = ['choose_payout'];
    view.phase = 'choose_payout';
    view.payout_options = [{ option_id: 'standard', gears: 3, reroll_cubes: 2 }, { option_id: 'emerald_skull', gears: 30, reroll_cubes: 0 }];
    const advice = tools.build(view);
    assert(advice.items.every(item => item.value === 1 && item.reasons.join('').includes('立即结束游戏')));
});
check('score and all eight bet conditions agree with the server', () => {
    const boards = [[], [{ face: 'skull', level: 5 }], [{ face: 1, level: 1 }, { face: 'skull', level: 2 }], [1, 1, 2, 3, 4, 4, 5].map((face, index) => ({ face, level: [1, 1, 2, 3, 4, 4, 5][index] }))];
    const cases = boards.flatMap(board => ['bust_out', 'chicken_out', 'gem_out', 'run_out', 'double_out'].map(result => ({ position: { board, cubes: 0, picks: 1 }, result })));
    const expected = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json, sys
from game.emerald_skulls import _payout_options, _bet_wins, BET_SPECS
rows = []
for item in json.loads(sys.stdin.read()):
    state = {'dice':[dict(die, zone='board') for die in item['position']['board']], 'result':item['result'], 'nose_picks':1}
    rows.append({'options':_payout_options(state) or [{'gears':0, 'reroll_cubes':0, 'option_id':'standard'}], 'wins':{bet['bet_id']:_bet_wins(state, bet['bet_id']) for bet in BET_SPECS}})
print(json.dumps(rows))
`], { input: JSON.stringify(cases), encoding: 'utf8' }));
    for (const [index, item] of cases.entries()) {
        const result = plain(tools.score(item.position, item.result, 100));
        assert(expected[index].options.some(option => option.gears === result.gears && option.reroll_cubes === result.reroll_cubes && option.option_id === result.option_id));
        assert.deepEqual(plain(tools.winningBets(item.position, item.result)), expected[index].wins);
    }
});
check('English advice is complete and contains no Chinese text', () => {
    const chinese = /[\u4e00-\u9fff]/;
    for (const [key, view] of Object.entries(fixtures)) {
        const zh = plain(tools.build(view));
        const en = plain(tools.build(view, { lang: 'en' }));
        assert.equal(en.items.length, zh.items.length, key);
        assert(en.summary && en.caveat, key);
        assert.notEqual(en.summary, zh.summary, key);
        assert(!chinese.test(en.caveat), key);
        assert.deepEqual(en.items.map(item => item.action), zh.items.map(item => item.action), key);
        assert.deepEqual(en.items.map(item => item.value), zh.items.map(item => item.value), key);
        for (const item of en.items) {
            assert(item.title && item.reasons.length && item.reasons.every(Boolean), key);
            assert(!chinese.test(item.title), `${key}: ${item.title}`);
            assert(!item.reasons.some(reason => chinese.test(reason)), `${key}: ${item.reasons.join(' ')}`);
        }
    }
});
console.log(`PASS ${checks} Emerald Skulls hint groups`);
