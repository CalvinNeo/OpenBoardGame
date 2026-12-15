const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('static/games/gamblers_game_hints.js', 'utf8'), sandbox);
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import json, random
from game.gamblers_game import GamblersGame as Game
random.seed(7)
members = [{'player_id': 'alice', 'name': 'Alice', 'seat': 0}, {'player_id': 'bob', 'name': 'Bob', 'seat': 1}, {'player_id': 'carol', 'name': 'Carol', 'seat': 2}]
state = Game.init_game({}, members)
print(json.dumps({
    'start': Game.get_public_view(state, 'alice'),
    'round_end': Game.get_public_view(state, 'alice'),
}))
`], { encoding: 'utf8' }));

const hint = (view, language = 'en') => JSON.parse(JSON.stringify(sandbox.window.getGamblersGameHints(view, language)));
const clone = (value) => structuredClone(value);

test('lobby, spectator, waiting, review and over never invent actions', () => {
  assert.equal(hint(null).status, 'lobby');
  const view = clone(fixtures.start);
  view.you = null;
  assert.equal(hint(view).status, 'spectator');
  assert.deepEqual(hint(view).items, []);
  view.you = 'alice';
  view.current_turn = 'bob';
  view.legal_actions = [];
  assert.equal(hint(view).status, 'waiting');
  assert.deepEqual(hint(view).items, []);
  view.phase = 'round_end';
  view.legal_actions = ['next_round'];
  assert.equal(hint(view).items[0].action.type, 'next_round');
  view.legal_actions = [];
  assert.deepEqual(hint(view).items, []);
  view.game_over = true;
  assert.equal(hint(view).status, 'over');
  assert.deepEqual(hint(view).items, []);
});

test('only legal actions are offered and the public view is never mutated', () => {
  const view = clone(fixtures.start);
  const before = JSON.stringify(view);
  const result = hint(view);
  assert.equal(JSON.stringify(view), before);
  assert.ok(result.items.length >= 2);
  result.items.forEach((item, index) => {
    assert.equal(item.priority, index + 1);
    assert.ok(Number.isFinite(item.score));
    assert.ok(item.reasons.length && item.reasons.every((reason) => reason.length));
    assert.ok(view.legal_actions.includes(item.action.type));
  });
  assert.match(hint(view, 'zh').summary, /建议顺序/);
});

test('doubling is only offered when legal and affordable', () => {
  const view = clone(fixtures.start);
  view.legal_actions = ['buy', 'sell'];
  assert.ok(!hint(view).items.some((item) => item.action.type === 'double'));
  view.legal_actions = ['buy', 'sell', 'double'];
  view.players[0].bets = 2;
  const doubles = hint(view).items.filter((item) => item.action.type === 'double');
  assert.deepEqual(doubles.map((item) => item.action.extra).sort(), [1, 2]);
  view.players[0].bets = 1;
  assert.deepEqual(hint(view).items.filter((item) => item.action.type === 'double').map((item) => item.action.extra).sort(), [1]);
});

test('removal advice picks exactly the requested number of market cards', () => {
  const view = clone(fixtures.start);
  view.phase = 'remove';
  view.legal_actions = ['remove'];
  view.pending = { player_id: 'alice', count: 2 };
  view.market = [
    { id: 'a', stickers: { red: 1 }, flip: null },
    { id: 'b', stickers: { red: 3 }, flip: null },
    { id: 'c', stickers: { blue: 1 }, flip: null }
  ];
  view.counts = { red: 4, blue: 1, green: 0, yellow: 0 };
  view.thresholds = { red: 5, blue: 6, green: 7, yellow: 8 };
  const result = hint(view);
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].action.card_ids, ['b', 'a']);
});

test('crash estimates react to the market and the base card', () => {
  const view = clone(fixtures.start);
  view.market = [
    { id: 'a', stickers: { red: 4 }, flip: null },
    { id: 'b', stickers: { blue: 5 }, flip: null }
  ];
  view.counts = { red: 4, blue: 5, green: 0, yellow: 0 };
  view.thresholds = { red: 5, blue: 6, green: 7, yellow: 8 };
  view.volatility = {
    red: { side: 'low', value: 5, low: 5, high: 7 },
    blue: { side: 'low', value: 6, low: 6, high: 8 },
    green: { side: 'low', value: 7, low: 7, high: 9 },
    yellow: { side: 'low', value: 8, low: 8, high: 10 }
  };
  view.unknown_cards = [
    { id: 'u1', stickers: { red: 2 }, flip: null },
    { id: 'u2', stickers: { blue: 2 }, flip: null },
    { id: 'u3', stickers: { green: 1 }, flip: null },
    { id: 'u4', stickers: { yellow: 1 }, flip: null }
  ];
  view.black_swan_count = 1;
  view.players[0].base = { id: 'base', stickers: { red: 1 }, flip: null };
  view.players[0].base_used = false;
  const withBase = hint(view).items.find((item) => item.action.type === 'buy');
  view.players[0].base = null;
  view.players[0].base_used = true;
  const withoutBase = hint(view).items.find((item) => item.action.type === 'buy');
  assert.ok(withBase.score > withoutBase.score);
});
