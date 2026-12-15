const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('static/games/harmonies_hints.js', 'utf8'), sandbox);
const hint = (view, language = 'en') => JSON.parse(JSON.stringify(sandbox.window.getHarmoniesHints(view, language)));
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import copy
import json
from game.harmonies import HarmoniesGame as Game, board_coordinates, can_place_token
members = [{'player_id': 'alice', 'name': 'Alice', 'seat': 0}, {'player_id': 'bob', 'name': 'Bob', 'seat': 1}]
state = Game.init_game({'seed': 21}, members)
result = {'initial': Game.get_public_view(state, 'alice')}
state['players']['alice']['cards'] = [{'id': 'meerkat', 'placed': 0}]
coordinates = board_coordinates('A')
state['players']['alice']['board'][coordinates.index((2, 1))]['stack'] = ['gray']
state['players']['alice']['board'][coordinates.index((1, 1))]['stack'] = ['yellow']
result['animal'] = Game.get_public_view(state, 'alice')
state['turn'].update({'tokens_taken': True, 'hand': ['gray', 'green', 'brown']})
result['placing'] = Game.get_public_view(state, 'alice')
state['turn']['hand'] = []
result['end'] = Game.get_public_view(state, 'alice')
state['stage'] = 'round_review'
state['current_turn'] = None
result['review'] = Game.get_public_view(state, 'alice')
state['review_ready'] = ['alice']
result['confirmed'] = Game.get_public_view(state, 'alice')
state['stage'] = 'final_review'
state['review_ready'] = []
result['final'] = Game.get_public_view(state, 'alice')
state['stage'] = 'game_over'
state['game_over'] = True
result['over'] = Game.get_public_view(state, 'alice')
for side in ['A', 'B']:
    state = Game.init_game({'seed': 5, 'side': side}, members[:1])
    state['turn'].update({'tokens_taken': True, 'hand': []})
    result['solo_' + side] = Game.get_public_view(state, 'alice')
spirit = Game.init_game({'seed': 4, 'nature_spirits': True}, members)
result['spirit'] = Game.get_public_view(spirit, 'alice')
print(json.dumps(result))
`], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }));
const fixture = name => structuredClone(fixtures[name]);

test('lobby, spectator, waiting, round review, final and finished states are accurate', () => {
  assert.equal(hint(null).status, 'lobby');
  const spectator = fixture('initial');
  spectator.you = null;
  spectator.legal_actions = [];
  assert.equal(hint(spectator).status, 'spectator');
  assert.deepEqual(hint(spectator).items, []);
  const waiting = fixture('initial');
  waiting.current_turn = 'bob';
  waiting.legal_actions = [];
  assert.match(hint(waiting).summary, /Bob/);
  assert.deepEqual(hint(waiting).items, []);
  assert.equal(hint(fixture('review')).items[0].action.type, 'next_round');
  assert.deepEqual(hint(fixture('confirmed')).items, []);
  assert.match(hint(fixture('confirmed')).notes[0], /Bob/);
  assert.equal(hint(fixture('final')).items[0].action.type, 'confirm_end');
  assert.equal(hint(fixture('over')).status, 'over');
  assert.deepEqual(hint(fixture('over')).items, []);
});

test('animal recommendation uses a legal anchor and the actual cumulative score gain', () => {
  const view = fixture('animal');
  view.legal_actions = ['place_animal'];
  const best = hint(view).items[0];
  assert.equal(best.action.type, 'place_animal');
  assert.equal(best.action.card, 'meerkat');
  assert.ok(view.habitats.meerkat.some(move => move.cell === best.action.cell && move.rotation === best.action.rotation));
  assert.match(best.reasons.join(' '), /scores 2 points/);
  view.players[0].cards[0].placed = 3;
  view.players[0].active_cards = 4;
  const complete = hint(view).items[0];
  assert.match(complete.reasons.join(' '), /scores 5 points/);
  assert.match(complete.reasons.join(' '), /frees a card slot/);
});

test('taking a currently playable card beats speculative cards and ending', () => {
  const view = fixture('end');
  view.players[0].cards = [];
  view.players[0].active_cards = 0;
  view.habitats = {};
  view.legal_actions = ['take_card', 'end_turn'];
  view.card_market = ['meerkat', 'bat', 'fennec', 'crocodile', 'ladybug'];
  const best = hint(view).items[0];
  assert.deepEqual(best.action, { type: 'take_card', slot: 0 });
  assert.match(best.reasons.join(' '), /already fits it/);
  assert.match(best.reasons.join(' '), /settle it this turn for 2 points/);
});

test('private spirit choices are mandatory and ranked with concrete activation reasons', () => {
  const view = fixture('spirit');
  const result = hint(view);
  assert.equal(result.items.length, 2);
  assert.match(result.summary, /Choose one of your two Spirits/);
  assert.ok(result.items.every(item => item.action.type === 'choose_spirit' && view.spirit_choices.includes(item.action.card)));
  assert.match(result.items[0].reasons[0], /needs at least \d+ more token/);
});

test('legal token placements explain immediate terrain effects and cannot overwrite cubes', () => {
  const view = fixture('placing');
  view.legal_actions = ['place_token'];
  const result = hint(view);
  assert.ok(result.items.length);
  for (const item of result.items) {
    assert.ok(view.turn.hand.includes(item.action.token));
    assert.ok(view.token_targets[item.action.token].includes(item.action.cell));
    assert.equal(view.players[0].board[item.action.cell].animal, null);
    assert.match(item.reasons[0], /Landscape score.*points/);
  }
});

test('token groups are ranked by simulated results using exactly one group of three', () => {
  const view = fixture('initial');
  view.legal_actions = ['take_tokens'];
  view.market = [['brown', 'red', 'blue'], ['green', 'green', 'green'], ['yellow', 'yellow', 'yellow'], [], []];
  const result = hint(view);
  assert.equal(result.items[0].action.type, 'take_tokens');
  assert.equal(result.items[0].action.slot, 2);
  assert.match(result.items[0].reasons[0], /\+5 points/);
  assert.match(result.items[0].reasons[2], /Example order/);
  assert.equal(result.items.length, 3);
});

test('field scoring penalizes merging two valuable field groups', () => {
  const view = fixture('initial');
  const board = view.players[0].board;
  const cellAt = (column, row) => view.coordinates.findIndex(coordinate => coordinate[0] === column && coordinate[1] === row);
  for (const [column, row] of [[1, 0], [0, 0], [3, 0], [4, 0]]) board[cellAt(column, row)].stack = ['yellow'];
  const bridge = cellAt(2, 0);
  view.turn = { tokens_taken: true, hand: ['yellow'] };
  view.legal_actions = ['place_token'];
  view.token_targets = { yellow: [bridge] };
  const item = hint(view).items[0];
  assert.match(item.reasons[0], /-5 points/);
});

test('both maps produce readable locations and final-round warnings', () => {
  for (const side of ['A', 'B']) {
    const view = fixture('solo_' + side);
    view.turn.hand = ['green'];
    view.legal_actions = ['place_token'];
    view.token_targets = { green: [0] };
    const result = hint(view);
    assert.match(result.items[0].title, side === 'A' ? /column 1/ : /row 1/);
    assert.match(result.items[0].reasons[0], /\+1 points/);
    for (let index = 3; index < view.players[0].board.length; index += 1) view.players[0].board[index].stack = ['yellow'];
    assert.match(hint(view).items[0].reasons.join(' '), /triggers the final round/);
  }
});

test('single-player cycling acknowledges the unknown replacement and only appears when legal', () => {
  const view = fixture('solo_A');
  view.legal_actions = ['cycle_card', 'end_turn'];
  const result = hint(view);
  const cycle = result.items.find(item => item.action.type === 'cycle_card');
  assert.ok(cycle);
  assert.match(cycle.reasons.join(' '), /replacement is unknown/);
  assert.match(cycle.reasons.join(' '), /cannot take a card afterwards/);
  view.deck_count = 0;
  assert.ok(hint(view).items.every(item => item.action.type !== 'cycle_card'));
});

test('turn summaries do not offer card-taking after the allowance is spent', () => {
  const view = fixture('end');
  view.legal_actions = ['end_turn'];
  assert.doesNotMatch(hint(view).summary, /take.*card/i);
  assert.doesNotMatch(hint(view, 'zh').summary, /可以领|还可以领/);
  view.legal_actions = ['take_card', 'end_turn'];
  assert.match(hint(view).summary, /may still take one Animal card/);
});

test('location text identifies the position within the displayed column or row', () => {
  for (const side of ['A', 'B']) {
    const view = fixture('solo_' + side);
    const cell = 2;
    view.turn.hand = ['green'];
    view.legal_actions = ['place_token'];
    view.token_targets = { green: [cell] };
    assert.match(hint(view).items[0].title, side === 'A' ? /column 1 from left, position 3 from top/ : /row 1 from top, position 3 from left/);
    assert.match(hint(view, 'zh').items[0].title, side === 'A' ? /左起第 1 列，上起第 3 格/ : /上起第 1 行，左起第 3 格/);
  }
});

test('the final round avoids cards whose pattern needs more tokens than remain', () => {
  const view = fixture('end');
  view.players[0].cards = [];
  view.players[0].active_cards = 0;
  view.card_market = ['crocodile'];
  view.legal_actions = ['take_card', 'end_turn'];
  view.end_trigger = { reason: 'bag_empty' };
  const result = hint(view);
  assert.equal(result.items[0].action.type, 'end_turn');
  assert.ok(result.items.every(item => item.action.type !== 'take_card'));
  assert.match(result.notes[0], /last turn/);
});

test('hint evaluation is deterministic and cannot mutate state or read hidden supplies', () => {
  const view = fixture('placing');
  const before = JSON.stringify(view);
  const expected = hint(view);
  assert.equal(JSON.stringify(view), before);
  for (const key of ['bag', 'deck', 'seed', 'spirit_deck']) Object.defineProperty(view, key, { get() { throw new Error('hidden order read'); } });
  Object.defineProperty(view.players[1], 'spirit_choices', { get() { throw new Error('opponent choices read'); } });
  assert.deepEqual(hint(view), expected);
  const frozen = value => {
    Object.freeze(value);
    for (const child of Object.values(value)) if (child && typeof child === 'object' && !Object.isFrozen(child)) frozen(child);
  };
  const copy = fixture('placing');
  frozen(copy);
  assert.deepEqual(hint(copy), expected);
});

test('each recommendation is legal, ordered, nonempty, bilingual and bounded', () => {
  for (const view of Object.values(fixtures)) {
    for (const language of ['en', 'zh']) {
      const result = hint(structuredClone(view), language);
      assert.ok(result.items.length <= 5);
      result.items.forEach((item, index) => {
        assert.equal(item.priority, index + 1);
        assert.ok(view.legal_actions.includes(item.action.type));
        assert.ok(item.title.length > 0 && item.reasons.every(reason => reason.length > 0));
        assert.doesNotMatch(item.reasons.join(' '), /Infinity|NaN|undefined/);
      });
    }
  }
});

test('a crowded four-card landscape produces hints promptly', () => {
  const view = fixture('initial');
  const animalIds = Object.keys(view.catalog.cards).filter(card => !view.catalog.cards[card].spirit).slice(0, 4);
  view.players[0].cards = animalIds.map(id => ({ id, placed: 0 }));
  view.players[0].active_cards = 4;
  const started = performance.now();
  const result = hint(view);
  const elapsed = performance.now() - started;
  assert.ok(result.items.length > 0);
  assert.ok(elapsed < 2000, `Hint took ${elapsed.toFixed(0)}ms`);
});
