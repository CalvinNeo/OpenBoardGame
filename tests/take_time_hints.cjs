const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { build } = require('../static/games/take_time_hints.js');

function view(extra = {}) {
    const hand = [
        { id: 'solar-small', color: 'solar', value: 3 },
        { id: 'lunar-large', color: 'lunar', value: 10 },
        { id: 'solar-medium', color: 'solar', value: 7 }
    ];
    return {
        you: 'alice', phase: 'placement', current_turn: 'alice',
        clock: { id: 'intro', metric: 'sum', cap: 24, no_face_up: false, movable_hand: false, play_order: 'any', required_plays: {}, segments: Array.from({ length: 6 }, () => ({})) },
        players: [
            { player_id: 'alice', name: 'Alice', ready: true, hand, reserve: [], next_ready: false },
            { player_id: 'bob', name: 'Bob', ready: true, hand: [{ id: 'hidden', color: 'solar', value: null }], reserve: [], next_ready: false }
        ],
        board: Array.from({ length: 6 }, () => []), hand_segment: 0, targets: [3, 7, 10, 14, 18, 22],
        face_up_limit: 2, face_up_used: 0, placed_count: 8, deck_count: 12, second_hand: null,
        legal_actions: ['place'], legal_card_ids: hand.map(card => card.id), legal_segments: [0, 1, 2, 3, 4, 5],
        completed: [], itinerary: ['intro'], regrets: [], catalog: [{ id: 'awakening_1' }],
        result: null, next_choice: null, next_choices: [], bonus: 0, game_over: false, ...extra
    };
}

test('missing view, setup and spectators never get placement suggestions', () => {
    assert.equal(build(null).status, 'lobby');
    const setup = build(view({ phase: 'setup', legal_actions: ['select_clock'] }), {}, 'en');
    assert.deepEqual(setup.items[0].action, { type: 'select_clock', clock_id: 'awakening_1' });
    const spectator = build(view({ you: 'spectator', legal_actions: [] }), {}, 'en');
    assert.equal(spectator.status, 'spectator');
    assert.deepEqual(spectator.items, []);
});

test('discussion advice is blind to hand numbers and stops discussion after Ready', () => {
    const state = view({ phase: 'discussion', legal_actions: ['ready', 'set_plan'] });
    state.players[0].ready = false;
    const before = build(state, {}, 'en');
    state.players[0].hand.forEach(card => { card.value = 99; });
    assert.deepEqual(build(state, {}, 'en'), before);
    assert.equal(before.items.at(-1).action.type, 'ready');
    state.players[0].ready = true;
    state.legal_actions = [];
    const after = build(state, {}, 'en');
    assert.match(after.summary, /Stay silent/);
    assert.deepEqual(after.items, []);
});

test('waiting and game-over advice do not offer actions', () => {
    const waiting = build(view({ current_turn: 'bob', legal_actions: [] }), {}, 'en');
    assert.equal(waiting.status, 'waiting');
    assert.match(waiting.summary, /Bob/);
    assert.deepEqual(waiting.items, []);
    const over = build(view({ game_over: true, journey_complete: true }), {}, 'en');
    assert.equal(over.status, 'over');
    assert.deepEqual(over.items, []);
});

test('suggestions are legal, ranked, bilingual and do not mutate the view', () => {
    const state = view();
    const snapshot = structuredClone(state);
    const zh = build(state, {}, 'zh');
    const en = build(state, {}, 'en');
    assert.deepEqual(state, snapshot);
    assert.ok(en.items.length > 0 && en.items.length <= 3);
    assert.deepEqual(zh.items.map(item => item.action), en.items.map(item => item.action));
    en.items.forEach((item, index) => {
        assert.ok(state.legal_card_ids.includes(item.action.card_id));
        assert.ok(state.legal_segments.includes(item.action.segment));
        assert.ok(item.reasons.length > 0);
        assert.doesNotMatch(item.title + item.reasons.join(' '), /[\u3400-\u9fff]/);
        if (index) assert.ok(item.score <= en.items[index - 1].score);
    });
});

test('selection narrows suggestions to the selected card and segment', () => {
    const report = build(view(), { card: 'lunar-large', segment: 4 }, 'en');
    assert.equal(report.items.length, 1);
    assert.equal(report.items[0].action.card_id, 'lunar-large');
    assert.equal(report.items[0].action.segment, 4);
});

test('exact colours, counts, caps, ranges and forbidden values affect ranking', () => {
    const state = view({ legal_segments: [0] });
    state.clock.segments[0] = { colors: ['solar'], count: 1, range: [1, 6], forbidden: [7] };
    const result = build(state, {}, 'en');
    assert.equal(result.items[0].action.card_id, 'solar-small');
    state.clock.segments[0] = { count: 1 };
    state.board[0] = [{ color: 'solar', value: 12, owner: 'alice' }];
    const conflict = build(state, {}, 'en');
    assert.match(conflict.items[0].reasons.join(' '), /conflict/);
});

test('highest, lowest and leftmost restrictions use the server legal card list', () => {
    for (const mode of ['highest', 'lowest', 'leftmost']) {
        const state = view({ legal_card_ids: ['lunar-large'] });
        state.clock.play_order = mode;
        assert.ok(build(state, {}, 'en').items.every(item => item.action.card_id === 'lunar-large'));
    }
});

test('difference clocks rank pairs by difference rather than sum', () => {
    const state = view({ legal_segments: [0], targets: [2, 3, 4, 5, 6, 7] });
    state.clock.metric = 'difference';
    state.clock.segments[0] = { count: 2 };
    state.board[0] = [{ color: 'lunar', value: 9, owner: 'alice' }];
    const result = build(state, {}, 'en');
    assert.equal(result.items[0].action.card_id, 'solar-medium');
    assert.match(result.items[0].reasons.join(' '), /differ by 2/);
});

test('other hands, reserves, logs and face-down board values cannot affect advice', () => {
    const state = view();
    state.board[1] = [{ id: 'secret', color: 'solar', value: null, owner: 'bob', face_up: false }];
    state.players[0].reserve = [{ color: 'solar', value: null }];
    const baseline = build(state, {}, 'en');
    state.board[1][0].value = 99;
    state.players[1].hand[0].value = 99;
    state.players[0].reserve[0].value = 99;
    state.log = ['Private value 99'];
    assert.deepEqual(build(state, {}, 'en'), baseline);
    assert.doesNotMatch(JSON.stringify(baseline), /99/);
    const selected = build(state, { segment: 1 }, 'en');
    assert.match(selected.items[0].reasons.join(' '), /hidden/);
    assert.doesNotMatch(selected.items[0].reasons.join(' '), /confirm a sum/);
});

test('no-face-up rules and exhausted allowance never suggest face up', () => {
    const state = view();
    state.clock.segments = state.clock.segments.map(() => ({ count: 1 }));
    state.clock.no_face_up = true;
    assert.ok(build(state, {}, 'en').items.every(item => !item.action.face_up));
    state.clock.no_face_up = false;
    state.face_up_used = state.face_up_limit;
    assert.ok(build(state, {}, 'en').items.every(item => !item.action.face_up));
});

test('rotation, draws and the second hand are described without illegal destinations', () => {
    const state = view({ second_hand: 0 });
    state.clock.segments[1] = { rotate: 1 };
    state.clock.segments[2] = { draw: true };
    state.clock.segments[4] = { blocked: true };
    const result = build(state, {}, 'en');
    assert.ok(result.items.every(item => ![0, 3, 4].includes(item.action.segment)));
    assert.match(result.notes.join(' '), /rotation/i);
    assert.match(result.notes.join(' '), /replacement/i);
    assert.match(result.notes.join(' '), /segments 1 and 4/);
});

test('review prioritizes visible failures and preserves a selected continuation', () => {
    const state = view({ phase: 'round_end', next_choice: 'skip', bonus: 1, legal_actions: ['choose_next', 'next_round'] });
    state.result = { success: false, hand_segment: 0, segments: [
        { index: 0, sum: 10, value: 10, passed: true },
        { index: 1, sum: 4, value: 4, passed: false }
    ] };
    const report = build(state, {}, 'en');
    assert.match(report.summary, /Segments 2 failed/);
    assert.match(report.items[0].reasons.join(' '), /below the previous/);
    assert.match(report.items.at(-1).reasons.join(' '), /Skip to Regrets/);
    assert.deepEqual(report.items.at(-1).action, { type: 'next_round' });
    state.legal_actions = [];
    state.players[0].next_ready = true;
    const waiting = build(state, {}, 'en');
    assert.ok(waiting.items.every(item => !item.action));
    assert.match(waiting.notes.join(' '), /Waiting for Bob/);
});

test('a single card on a difference clock is not presented as a finished difference', () => {
    const state = view();
    state.clock.metric = 'difference';
    state.clock.segments = state.clock.segments.map(() => ({ count: 2 }));
    const result = build(state, {}, 'en');
    assert.ok(result.items.every(item => item.reasons.some(reason => /needs a second card/.test(reason))));
    assert.doesNotMatch(result.items.map(item => item.reasons.join(' ')).join(' '), /confirm a sum/);
});

test('forced placements and the actual final card are explained', () => {
    const state = view({ legal_segments: [3] });
    state.clock.required_plays['9'] = 3;
    assert.match(build(state, {}, 'en').items[0].reasons[0], /placement 9.*segment 4/);
    delete state.clock.required_plays['9'];
    state.clock.required_plays.last = 3;
    state.players[0].hand = [state.players[0].hand[0]];
    state.players[1].hand = [];
    assert.match(build(state, {}, 'en').items[0].reasons[0], /final card.*segment 4/);
});

test('all official and practice clocks give legal, private and bilingual advice for 2–4 players', () => {
    const snapshots = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import json
from game.take_time import TakeTimeGame as Game
from game.take_time_data import CLOCK_IDS

snapshots = []
for count in (2, 3, 4):
    members = [{"player_id": name, "name": name.title(), "seat": seat} for seat, name in enumerate(("alice", "bob", "celia", "daria")[:count])]
    for clock_id in CLOCK_IDS:
        state = Game.init_game({"seed": 98, "start_clock": clock_id}, members)
        snapshots.append(Game.get_public_view(state, "alice"))
        for member in members:
            _, error = Game.apply_action(state, member["player_id"], {"type": "ready"})
            assert error is None, error
        turn = 0
        while state["phase"] == "placement" and turn < 24:
            actor = state["current_turn"] or "alice"
            public = Game.get_public_view(state, actor)
            if turn in (0, 4, 8):
                snapshots.append(public)
            action = Game.bot_move(state, actor)
            if action is None:
                break
            _, error = Game.apply_action(state, actor, action)
            assert error is None, (clock_id, error)
            turn += 1
        if state["phase"] == "round_end":
            snapshots.append(Game.get_public_view(state, "alice"))
print(json.dumps(snapshots, ensure_ascii=False))
`], { cwd: require('node:path').join(__dirname, '..'), maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }));
    assert.ok(snapshots.length >= 51 * 3 * 4);
    for (const state of snapshots) {
        const before = structuredClone(state);
        const en = build(state, {}, 'en');
        const zh = build(state, {}, 'zh');
        assert.deepEqual(state, before);
        assert.deepEqual(en.items.map(item => item.action), zh.items.map(item => item.action));
        assert.doesNotMatch([en.summary, ...en.notes, ...en.items.flatMap(item => [item.title, ...item.reasons])].join(' '), /[\u3400-\u9fff]/);
        for (const item of en.items) {
            if (!item.action) continue;
            assert.ok(state.legal_actions.includes(item.action.type));
            if (item.action.type === 'place') {
                assert.ok(state.legal_card_ids.includes(item.action.card_id));
                assert.ok(state.legal_segments.includes(item.action.segment));
                if (item.action.face_up) assert.ok(!state.clock.no_face_up && state.face_up_used < state.face_up_limit);
            }
        }
        if (!state.result) {
            const own = state.players.find(player => player.player_id === state.you);
            for (const player of state.players) {
                if (player !== own || !player.ready) player.hand.forEach(card => { card.value = 99; });
                player.reserve.forEach(card => { card.value = 99; });
            }
            state.board.flat().filter(card => card.owner !== state.you && !card.face_up).forEach(card => { card.value = 99; });
            assert.deepEqual(build(state, {}, 'en'), en);
        }
    }
});
