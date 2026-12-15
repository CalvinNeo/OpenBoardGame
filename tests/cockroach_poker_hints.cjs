const assert = require('node:assert/strict');
const { build } = require('../static/games/cockroach_poker_hints.js');
const creatures = require('../game/assets/cockroach_poker/creatures.json');
const clone = (value) => JSON.parse(JSON.stringify(value));
const counts = () => Object.fromEntries(creatures.map((entry) => [entry.id, 0]));

function fixture(phase = 'offer') {
  const players = ['alice', 'bob', 'carol'].map((playerId) => ({
    player_id: playerId, name: playerId[0].toUpperCase() + playerId.slice(1), hand_count: 8,
    is_you: playerId === 'alice', counts: counts()
  }));
  return {
    you: 'alice', players, creatures: clone(creatures), phase, active_player: 'alice',
    hand: [{ id: 'own-cockroach', kind: 'cockroach' }, { id: 'own-bat', kind: 'bat' }],
    loss_limit: 4, legal_actions: [phase === 'receive' ? 'judge' : phase], targets: ['bob', 'carol'],
    profiles: Object.fromEntries(players.map((player) => [player.player_id, { truth: 0, lie: 0, believe: 0, doubt: 0 }])),
    ready: [], pending: phase === 'offer' ? null : {
      sender: 'bob', receiver: 'alice', claim: 'cockroach', card: null, seen: ['bob'],
      trail: [{ sender: 'bob', receiver: 'alice', claim: 'cockroach' }]
    }
  };
}

let checked = 0;
function test(name, callback) {
  callback();
  checked += 1;
  console.log(`PASS ${name}`);
}

test('lobby explains how to start without suggesting an action', () => {
  const advice = build(null);
  assert.match(advice.summary, /not started/);
  assert.match(advice.items[0].reason, /2–6 players/);
  assert.equal(advice.items[0].action, null);
});

test('offer gives legal ranked choices and concrete collection evidence', () => {
  const view = fixture();
  const before = clone(view);
  const advice = build(view);
  assert.equal(advice.items.length, 3);
  assert.match(advice.summary, /Choose a hand card/);
  for (const entry of advice.items) {
    assert.equal(entry.action.type, 'offer');
    assert.ok(view.hand.some((card) => card.id === entry.action.card));
    assert.ok(view.targets.includes(entry.action.target));
    assert.match(entry.reason, /penalties/);
    assert.match(entry.reason, /No revealed calls from (Bob|Carol) yet/);
  }
  assert.ok(advice.items[0].score >= advice.items[1].score);
  assert.deepEqual(view, before);
  assert.deepEqual(build(view), advice);
});

test('prioritizes an opponent one card from losing', () => {
  const view = fixture();
  view.players[1].counts.bat = 3;
  const best = build(view).items[0];
  assert.equal(best.action.card, 'own-bat');
  assert.equal(best.action.target, 'bob');
  assert.match(best.reason, /Bob has 3\/4 Bat penalties — one more would lose/);
});

test('avoids taking a lethal creature back', () => {
  const view = fixture();
  view.players[0].counts.cockroach = 3;
  assert.equal(build(view).items[0].action.card, 'own-bat');
});

test('adapts truth and bluff to revealed receiver habits', () => {
  const believer = fixture();
  believer.targets = ['bob'];
  believer.profiles.bob.believe = 100;
  const liar = build(believer).items[0].action;
  assert.notEqual(liar.claim, believer.hand.find((card) => card.id === liar.card).kind);
  const doubter = clone(believer);
  doubter.profiles.bob = { believe: 0, doubt: 100, truth: 0, lie: 0 };
  const truth = build(doubter).items[0].action;
  assert.equal(truth.claim, doubter.hand.find((card) => card.id === truth.card).kind);
});

test('respects selected card claim and recipient without changing them', () => {
  const view = fixture();
  const context = { card: 'own-bat', target: 'carol', claim: 'rat' };
  const advice = build(view, context);
  assert.equal(advice.items.length, 1);
  assert.deepEqual(advice.items[0].action, { type: 'offer', card: 'own-bat', target: 'carol', claim: 'rat' });
  assert.match(advice.summary, /current selections/);
});

test('peeking commits to the actual card and only unseen recipients', () => {
  const view = fixture('pass');
  view.pending.card = { id: 'peek-id', kind: 'rat' };
  view.pending.seen.push('alice');
  view.players[2].counts.rat = 3;
  view.targets = ['bob', 'carol'];
  const advice = build(view);
  assert.match(advice.summary, /peeked at Rat.*must pass/);
  for (const entry of advice.items) {
    assert.equal(entry.action.type, 'pass');
    assert.equal(entry.action.target, 'carol');
    assert.match(entry.title, /Pass Rat/);
  }
  assert.equal(build({ ...view, pending: { ...view.pending, seen: ['bob'] } }).items[0].action, null);
});

test('last card and empty-hand counterattack risks are explained', () => {
  const view = fixture();
  view.hand = view.hand.slice(0, 1);
  const advice = build(view);
  assert.match(advice.items[0].reason, /unable to open next/);
  const receive = fixture('receive');
  receive.players[0].hand_count = 0;
  receive.players[1].hand_count = 0;
  const text = JSON.stringify(build(receive));
  assert.match(text, /open next empty-handed and lose/);
  assert.match(text, /sender open next empty-handed and lose/);
});

test('uncertain receiving prefers information when passing is legal', () => {
  const view = fixture('receive');
  view.legal_actions.push('peek');
  const advice = build(view);
  assert.equal(advice.items[0].action.type, 'peek');
  assert.match(advice.items[0].reason, /commits you to passing/);
  assert.equal(advice.items.filter((entry) => entry.action.type === 'judge').length, 2);
});

test('impossible claim is identified by exact public counts without peeking', () => {
  const view = fixture('receive');
  view.legal_actions.push('peek');
  view.players[1].counts.cockroach = 7;
  const advice = build(view);
  assert.deepEqual(advice.items[0].action, { type: 'judge', believe: false });
  assert.match(advice.items[0].reason, /All eight Cockroach/);
});

test('only remaining kind gives a certain true call', () => {
  const view = fixture('receive');
  view.hand = [];
  for (const entry of creatures) view.players[2].counts[entry.id] = entry.id === 'cockroach' ? 0 : 8;
  const advice = build(view);
  assert.equal(advice.items[0].action.believe, true);
  assert.match(advice.items[0].reason, /claim must be true/);
});

test('two-player hidden removed cards remain unknown and cannot enable peeking', () => {
  const view = fixture('receive');
  view.players.pop();
  view.loss_limit = 5;
  const advice = build(view);
  assert.equal(advice.items.length, 2);
  assert.ok(advice.items.every((entry) => entry.action.type === 'judge'));
  assert.match(advice.items[0].reason, /ten removed cards are also unseen/);
});

test('hidden card and opponent-hand fields never influence receive advice', () => {
  const view = fixture('receive');
  const other = clone(view);
  other.pending.card = { id: 'not-authorized', kind: 'SECRET_UNSEEN_CREATURE' };
  other.players[1].hand = [{ kind: 'SECRET_OPPONENT_HAND' }];
  other.removed = ['SECRET_REMOVED_CARDS'];
  assert.deepEqual(build(view), build(other));
  assert.doesNotMatch(JSON.stringify(build(other)), /SECRET_/);
});

test('waiting spectators cannot receive private or playable suggestions', () => {
  const view = fixture();
  view.you = 'watcher';
  view.legal_actions = [];
  view.hand = [{ id: 'invalid-private', kind: 'SECRET' }];
  const advice = build(view);
  assert.match(advice.summary, /Spectating/);
  assert.equal(advice.items[0].action, null);
  assert.doesNotMatch(JSON.stringify(advice), /SECRET/);
});

test('off-turn advice waits for the correct player', () => {
  const view = fixture('receive');
  view.pending.receiver = 'carol';
  view.legal_actions = [];
  const advice = build(view);
  assert.match(advice.summary, /Waiting for Carol/);
  assert.ok(advice.items.every((entry) => !entry.action));
  const unauthorized = clone(view);
  unauthorized.pending.card = { kind: 'SECRET_PEEK' };
  assert.deepEqual(build(unauthorized), advice);
});

test('revealed sender honesty changes the judgment priority', () => {
  const view = fixture('receive');
  view.hand = [];
  for (const entry of creatures) if (entry.id !== 'cockroach') view.players[2].counts[entry.id] = 7;
  view.profiles.bob.truth = 100;
  assert.equal(build(view).items[0].action.believe, true);
  view.profiles.bob = { truth: 0, lie: 100, believe: 0, doubt: 0 };
  assert.equal(build(view).items[0].action.believe, false);
});

test('a dangerous unclaimed creature is named in the True-call risk', () => {
  const view = fixture('receive');
  view.players[0].counts.rat = 3;
  const advice = build(view);
  const trueCall = advice.items.find((entry) => entry.action?.believe === true);
  assert.match(trueCall.reason, /Rat could instead complete your losing set/);
});

test('two-player fifth-card threshold is used for targeting', () => {
  const view = fixture();
  view.loss_limit = 5;
  view.players.pop();
  view.targets = ['bob'];
  view.players[1].counts.bat = 4;
  assert.match(build(view).items[0].reason, /Bob has 4\/5 Bat penalties — one more would lose/);
});

test('reveal and final confirmation respect the all-player gate', () => {
  for (const phase of ['review', 'final_review']) {
    const view = fixture();
    view.phase = phase;
    view.legal_actions = [phase === 'review' ? 'continue' : 'confirm'];
    view.last_result = { sender: 'bob', receiver: 'carol', collector: 'bob', claim: 'bat', card: { kind: 'rat' }, believe: false, correct: true };
    assert.equal(build(view).items[1].action.type, view.legal_actions[0]);
    view.legal_actions = [];
    view.ready = ['alice'];
    assert.match(build(view).items[1].reason, /already confirmed.*Bob, Carol/);
    assert.equal(build(view).items[1].action, null);
  }
});

test('game over and pending requests do not offer stale gameplay', () => {
  const view = fixture();
  view.game_over = true;
  view.loser = 'bob';
  assert.match(build(view).items[0].title, /Play Again/);
  assert.equal(build(view).items[0].action, null);
  delete view.game_over;
  assert.match(build(view, { inFlight: true }).summary, /being sent/);
  assert.equal(build(view, { inFlight: true }).items[0].action, null);
});

test('every hint is complete in Chinese and English', () => {
  for (const phase of ['offer', 'receive', 'pass']) {
    const view = fixture(phase);
    if (phase === 'pass') {
      view.pending.card = { id: 'peek-id', kind: 'rat' };
      view.pending.seen.push('alice');
    }
    const english = build(view, {}, 'en');
    const chinese = build(view, {}, 'zh');
    [english, chinese].forEach((advice) => {
      assert.ok(advice.summary.length > 5);
      assert.ok(advice.caveat.length > 5);
      assert.ok(advice.items.length > 0);
      advice.items.forEach((entry) => {
        assert.ok(entry.title.length > 0);
        assert.ok(entry.reason.length > 0);
      });
    });
    assert.notEqual(english.summary, chinese.summary);
    assert.notEqual(english.items[0].title, chinese.items[0].title);
    assert.notEqual(english.caveat, chinese.caveat);
    assert.deepEqual(english.items.map((entry) => entry.action), chinese.items.map((entry) => entry.action));
  }
  // Creature names follow the catalog in both languages.
  assert.match(build(fixture(), {}, 'en').items[0].title, /Bat|Cockroach/);
  assert.match(build(fixture(), {}, 'zh').items[0].title, /蝙蝠|蟑螂/);
  // Default language stays English for existing callers.
  assert.deepEqual(build(fixture()), build(fixture(), {}, 'en'));
});

console.log(`Cockroach Poker Hint: ${checked} tests passed.`);
