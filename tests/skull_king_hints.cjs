const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');

const sandbox = {window: {}};
vm.runInNewContext(fs.readFileSync('static/games/skull_king_hints.js', 'utf8'), sandbox);
const hint = (view, language = 'en') => JSON.parse(JSON.stringify(sandbox.window.getSkullKingHints(view, language)));
const card = id => {
  const separator = id.lastIndexOf('_');
  const kind = id.slice(0, separator);
  return ['green', 'yellow', 'purple', 'black'].includes(kind) ?
    {id, kind: 'number', suit: kind, rank: Number(id.slice(separator + 1))} : {id, kind};
};
const play = (playerId, id, mode) => ({player_id: playerId, card: card(id), ...(mode ? {mode} : {})});

function fixture(ids = ['green_2', 'green_14', 'escape_1', 'pirate_1', 'mermaid_1', 'tigress_1', 'skull_king_1']) {
  return {
    game_id: 'skull_king', game_token: 'hint-fixture', phase: 'playing', game_over: false,
    you: 'alex', current_turn: 'alex', cards_dealt: ids.length, round_number: 3, total_rounds: 10,
    trick_number: 1, trick_order: ['bea', 'alex', 'chen'], trick: [], led_suit: null,
    legal_actions: ['play'], legal_card_ids: ids, hand: ids.map(card), ghost: null,
    players: [
      {player_id: 'alex', name: 'Alex', bid: 1, won: 0, bonus: 0, total_score: 40, bid_locked: true},
      {player_id: 'bea', name: 'Beatrice', bid: 1, won: 0, total_score: 20},
      {player_id: 'chen', name: 'Chen', bid: 2, won: 0, total_score: 0},
    ],
    ready: [], winner_ids: [], round_summary: null, trick_result: null, trick_history: [], score_history: [],
  };
}

test('lobby, spectator, waiting, locked bid and game over never recommend a submission', () => {
  assert.match(hint(null).summary, /not started/);
  assert.ok(hint(null).items.every(item => item.action === null));
  for (const mode of ['spectator', 'waiting', 'locked', 'finished']) {
    const view = fixture();
    view.legal_actions = [];
    if (mode === 'spectator') { view.you = 'visitor'; view.hand = []; }
    if (mode === 'waiting') view.current_turn = 'bea';
    if (mode === 'locked') view.phase = 'bidding';
    if (mode === 'finished') { view.phase = 'game_over'; view.game_over = true; }
    assert.ok(hint(view).items.every(item => item.action === null), mode);
  }
});

test('bidding ranks nearby valid estimates, explains risk, and remains immutable', () => {
  const view = fixture(['black_14', 'pirate_1', 'skull_king_1', 'escape_1', 'green_2']);
  view.phase = 'bidding'; view.legal_actions = ['bid']; view.players[0].bid_locked = false;
  view.players[0].bid = null;
  const before = JSON.stringify(view);
  const result = hint(view);
  assert.equal(result.items[0].action.type, 'bid');
  assert.equal(result.items[0].action.bid, 2);
  assert.ok(result.items.every(item => item.action.bid >= 0 && item.action.bid <= view.cards_dealt));
  assert.deepEqual(result.items.map(item => item.priority), [1, 2, 3]);
  assert.match(result.items[0].reasons.join(' '), /should win about.*Trump/);
  assert.match(result.notes.join(' '), /never locks/);
  assert.equal(JSON.stringify(view), before);
});

test('a zero bid explains both positive and negative stakes and all-escape uncertainty', () => {
  const view = fixture(['escape_1']);
  view.phase = 'bidding'; view.legal_actions = ['bid']; view.players[0].bid_locked = false;
  const bid = hint(view).items[0];
  assert.equal(bid.action.bid, 0);
  assert.match(bid.reasons.join(' '), /pays 10.*costs 10/);
  view.phase = 'playing'; view.legal_actions = ['play']; view.players[0].bid = 0;
  assert.match(hint(view).items[0].reasons.join(' '), /first escape wins an all-escape/);
});

test('an unmet target prefers a modest legal current winner and excludes off-suit cards', () => {
  const view = fixture(['green_2', 'green_12', 'black_14', 'pirate_1', 'skull_king_1']);
  view.trick = [play('bea', 'green_10')]; view.led_suit = 'green';
  view.legal_card_ids = ['green_2', 'green_12', 'pirate_1', 'skull_king_1'];
  const result = hint(view);
  assert.equal(result.items[0].action.card_id, 'green_12');
  assert.ok(result.items.every(item => view.legal_card_ids.includes(item.action.card_id)));
  assert.match(result.items[0].reasons.join(' '), /smaller current winner/);
  assert.match(result.items[0].reasons.join(' '), /1 seat still/);
  assert.match(result.notes.join(' '), /follow suit/);
  assert.match(result.notes.join(' '), /Chen needs 2/);
});

test('an achieved target sheds a strong losing card instead of taking a bonus trick', () => {
  const view = fixture(['green_14', 'mermaid_1', 'escape_1', 'skull_king_1']);
  view.players[0].won = 1; view.players[0].bonus = 30;
  view.trick = [play('bea', 'pirate_1')];
  const result = hint(view);
  assert.equal(result.items[0].action.card_id, 'mermaid_1');
  assert.match(result.summary, /forfeits 30 pending/);
  assert.match(result.items[0].reasons.join(' '), /Shed a stronger card/);
  assert.equal(result.items.at(-1).action.card_id, 'escape_1');
});

test('overbid and unreachable targets explain damage control accurately', () => {
  const view = fixture(['green_2']);
  view.players[0].bid = 0; view.players[0].won = 2;
  assert.match(hint(view).summary, /zero-bid penalty is fixed/);
  view.players[0].bid = 4; view.players[0].won = 0;
  assert.match(hint(view).summary, /exact bid is out of reach/);
});

test('Mermaid beats Skull King even with a Pirate present, and bonus stays conditional', () => {
  const view = fixture(['mermaid_1', 'skull_king_1', 'green_2']);
  view.trick_order = ['bea', 'chen', 'alex'];
  view.trick = [play('bea', 'pirate_1'), play('chen', 'skull_king_1')];
  const result = hint(view);
  assert.equal(result.items[0].action.card_id, 'mermaid_1');
  assert.match(result.items[0].reasons.join(' '), /even with a Pirate/);
  assert.match(result.items[0].reasons.join(' '), /40 bonus.*exact bid/);
  assert.match(result.items[0].reasons.join(' '), /nobody can respond/);
});

test('Skull King is not described as a winner against a Mermaid', () => {
  const view = fixture(['skull_king_1']);
  view.trick = [play('bea', 'mermaid_1')];
  const item = hint(view).items[0];
  assert.match(item.reasons.join(' '), /currently loses to Beatrice/);
  assert.match(item.reasons.join(' '), /not the highest card/);
});

test('Tigress offers both explicit roles and uses the pirate mode to take a needed trick', () => {
  const view = fixture(['tigress_1']);
  view.trick = [play('bea', 'black_14')];
  const result = hint(view);
  assert.deepEqual(result.items.map(item => item.action.mode), ['pirate', 'escape']);
  assert.match(result.items[0].title, /Tigress.*Pirate/);
  assert.match(result.items[0].reasons.join(' '), /Declare the Tigress/);
  view.players[0].won = 1;
  assert.equal(hint(view).items[0].action.mode, 'escape');
});

test('Graybeard is a visible extra seat, never a hidden hand', () => {
  const view = fixture();
  view.players.pop();
  view.ghost = {player_id: 'ghost', won: 1, hand_count: 4};
  view.current_turn = 'ghost'; view.legal_actions = [];
  assert.match(hint(view).summary, /Graybeard/);
  view.phase = 'bidding'; view.legal_actions = ['bid']; view.players[0].bid_locked = false;
  assert.match(hint(view).summary, /2 other seats/);
});

test('review confirmation is only suggested while legal and final breakdown spans the voyage', () => {
  const view = fixture();
  for (const [phase, action] of [['trick_review', 'next_trick'], ['round_review', 'next_round'], ['final_review', 'confirm_results']]) {
    view.phase = phase; view.legal_actions = [action];
    assert.equal(hint(view).items[0].action.type, action);
    view.ready = ['alex']; view.legal_actions = [];
    assert.equal(hint(view).items[0].action, null);
    assert.match(hint(view).items[0].title, /Already ready/);
    view.ready = [];
  }
  view.phase = 'game_over'; view.game_over = true;
  view.score_history = [{players: [{player_id: 'alex', base: 20, bonus: 10}]}, {players: [{player_id: 'alex', base: 10, bonus: 0}]}];
  assert.match(hint(view).items[0].reasons.join(' '), /base 30 and bonus 10/);
});

test('secret bids, other hands and unused server data cannot affect suggestions', () => {
  const view = fixture();
  view.phase = 'bidding'; view.legal_actions = ['bid']; view.players[0].bid_locked = false;
  const baseline = hint(view);
  for (const player of view.players.slice(1)) {
    Object.defineProperty(player, 'hand', {get() { throw new Error('hidden hand read'); }});
    Object.defineProperty(player, 'bid', {get() { throw new Error('secret bid read'); }});
  }
  Object.defineProperty(view, 'deck', {get() { throw new Error('hidden deck read'); }});
  Object.defineProperty(view, 'ghost_hand', {get() { throw new Error('ghost cards read'); }});
  assert.deepEqual(hint(view), baseline);
});

test('bilingual output contains priorities, reasons and uncertainty notes', () => {
  const view = fixture();
  const before = JSON.stringify(view);
  assert.match(hint(view, 'zh').summary, /轮到你/);
  assert.match(hint(view).summary, /Your turn/);
  for (const language of ['en', 'zh']) {
    const result = hint(view, language);
    assert.ok(result.items.length <= 3);
    result.items.forEach((item, index) => {
      assert.equal(item.priority, index + 1);
      assert.ok(item.reasons.length > 0);
    });
    assert.match(result.notes.join(' '), language === 'en' ? /not a guaranteed result/ : /不保证结果/);
  }
  assert.equal(JSON.stringify(view), before);
});

test('client winner evaluation agrees with the server across public trick combinations', () => {
  const cases = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import itertools,json,random
from game.skull_king import build_deck,resolve_trick
deck=build_deck()
sample=[next(card for card in deck if card['id']==key) for key in ['green_2','green_14','yellow_14','black_1','black_14','escape_1','escape_2','pirate_1','pirate_2','mermaid_1','mermaid_2','tigress_1','skull_king_1']]
rng=random.Random(135)
cases=[]
for size in [1,2,3]:
 for cards in itertools.product(sample,repeat=size):
  trick=[{'player_id':f'crew{index}','card':card,**({'mode':rng.choice(['pirate','escape'])} if card['kind']=='tigress' else {})} for index,card in enumerate(cards)]
  for choice in sample:
   for mode in ['pirate','escape'] if choice['kind']=='tigress' else [None]:
    play={'player_id':'alex','card':choice,**({'mode':mode} if mode else {})}
    result=resolve_trick(trick+[play])
    cases.append({'trick':trick,'card':choice,'mode':mode,'winner':result['winner_id']})
print(json.dumps(cases))
`], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}));
  for (const scenario of cases) {
    const view = fixture([scenario.card.id]);
    view.trick = scenario.trick;
    view.trick_order = [...scenario.trick.map(entry => entry.player_id), 'alex'];
    const result = hint(view);
    const item = result.items.find(entry => (entry.action.mode || null) === scenario.mode);
    const reasons = item.reasons.join(' ');
    assert.equal(reasons.includes('This card leads the current table'), scenario.winner === 'alex', JSON.stringify(scenario));
  }
});
