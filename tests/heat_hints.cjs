// Logic tests for the HEAT Hint. The ranking functions are read straight out of
// static/games/heat.js, so the shipped code is the code under test.
// Run with: node tests/heat_hints.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'static', 'games', 'heat.js'), 'utf8');

// Braced block starting at "from", skipping strings and comments.
function block(from) {
  let depth = 0;
  let quote = null;
  let i = from;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') { i = source.indexOf('\n', i); if (i === -1) i = source.length; continue; }
    if (ch === '/' && next === '*') { i = source.indexOf('*/', i) + 2; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; i += 1; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') { depth -= 1; if (depth === 0) return source.slice(from, i + 1); }
    i += 1;
  }
  throw new Error('unbalanced block at ' + from);
}

function fn(name) {
  const index = source.indexOf('function ' + name + '(');
  assert.notEqual(index, -1, name + ' is missing from heat.js');
  const open = source.indexOf('{', index);
  return source.slice(index, open) + block(open);
}

function line(name) {
  const match = source.match(new RegExp('^\\s*const ' + name + ' = .*;$', 'm'));
  assert.ok(match, name + ' is missing from heat.js');
  return match[0].trim();
}

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext([
  'let view = null;',
  line('me'), line('nameOf'), line('face'), line('tr'), line('fmt'), line('REACT_STEPS'),
  fn('simulate'), fn('nextCorner'), fn('canSlipstream'), fn('reactOptions'),
  fn('projectedHeat'), fn('combinations'), fn('scorePlan'), fn('planReasons'), fn('planHints'),
  fn('discardHints'), fn('reactStepName'), fn('simulateReactions'), fn('bestReaction'), fn('reactHints'), fn('buildHints'),
  'globalThis.api = { buildHints, setView: (value) => { view = value; } };',
].join('\n'), sandbox);
const { buildHints, setView } = sandbox.api;

const TRACK = { id: 'test', name: 'Test', space_count: 40, laps: 1, corners: [{ after: 9, limit: 4 }, { after: 19, limit: 3 }, { after: 30, limit: 2 }] };
const card = (id, kind, value = null) => ({ id, kind, value });
const basics = (values) => values.map((value, index) => card(index + 1, 'basic', value));
const heats = (count, from = 1) => Array.from({ length: count }, (_, index) => card(from + index, 'heat'));
const stresses = (count, from = 1) => Array.from({ length: count }, (_, index) => card(from + index, 'stress'));

function player(overrides = {}) {
  return Object.assign({
    player_id: 'p0', name: 'A', on_track: true, finished: false, submitted: false, ready: false,
    gear: 1, engine: 6, space: 5, to_go: 34, hand_count: 7, deck_count: 10, discard_count: 0, hand: [],
  }, overrides);
}

function view(overrides = {}) {
  return Object.assign({
    you: 'p0', phase: 'plan', round: 1, step: 1, pending: null, legal_actions: ['plan'],
    track: TRACK, players: [player()], submitted: [], ready: [], turn: null,
  }, overrides);
}

function hints(v) {
  setView(v);
  return JSON.parse(JSON.stringify(buildHints()));
}

const find = (data, pattern) => data.items.find((item) => pattern.test(item.title));
const why = (item) => item.why.join(' | ');
const itemText = (item) => item.title + ' | ' + item.why.join(' | ');
const reactTurn = (overrides = {}) => Object.assign({
  speed: 3, crossed: [], gear: 1, boost: null, adrenaline_available: false, adrenaline_move: false,
  gear_cooldown_used: false, adrenaline_cooldown_used: false,
}, overrides);
const reactView = (playerOverrides, turnOverrides) => view({
  phase: 'react', pending: 'p0', legal_actions: ['react'], turn: reactTurn(turnOverrides), players: [player(playerOverrides)],
});

test('plan: a plan that spins out is flagged and never ranked first', () => {
  const track = Object.assign({}, TRACK, { corners: [{ after: 9, limit: 2 }, { after: 19, limit: 3 }, { after: 30, limit: 2 }] });
  const data = hints(view({ track, players: [player({ hand: basics([4, 4, 4, 3, 3, 3, 2]) })] }));
  assert.equal(data.items[0].rank, '首选');
  assert.match(data.items[0].title, /挡位 1/);
  const trap = find(data, /挡位 3/);
  assert.equal(trap.rank, '不建议');
  assert.match(why(trap), /打滑/);
  assert.ok(data.items.every((item) => item.why.length >= 1));
});

test('plan: the Heat paid for a two-gear shift is part of the spin-out check', () => {
  // Every three-card play crosses the limit-2 line and owes 4 Heat, which 4 engine Heat can pay.
  // A two-gear shift from first gear leaves only 3, so gear 3 has to be flagged.
  const track = Object.assign({}, TRACK, { corners: [{ after: 5, limit: 2 }, { after: 19, limit: 3 }, { after: 30, limit: 2 }] });
  const data = hints(view({ track, players: [player({ engine: 4, hand: basics([2, 2, 2, 2, 2, 2, 2]) })] }));
  const third = find(data, /挡位 3/);
  assert.equal(third.rank, '不建议');
  assert.match(why(third), /打滑/);
  assert.equal(data.items[0].rank, '首选');
});

test('plan: a cluttered gear is flagged while a clean lower gear stays first', () => {
  const hand = heats(5).concat(stresses(2, 6));
  const data = hints(view({ players: [player({ hand })] }));
  assert.equal(data.items[0].rank, '首选');
  assert.match(data.items[0].title, /挡位 [12]/);
  const clogged = find(data, /挡位 3/);
  assert.equal(clogged.rank, '不建议');
  assert.match(why(clogged), /拥堵/);
});

test('plan: a hand with no playable card offers the cluttered play as the only option', () => {
  const data = hints(view({ players: [player({ gear: 2, hand: heats(7) })] }));
  assert.equal(data.items[0].rank, '唯一选择');
  assert.match(data.items[0].title, /保持 2 挡/);
  assert.equal(data.items[0].cards.length, 2);
  assert.match(why(find(data, /Heat/)), /Cooldown/);
});

test('plan: finished and submitted players are told to wait', () => {
  const done = hints(view({ players: [player({ on_track: false, finished: true })] }));
  assert.match(done.now, /完赛/);
  assert.equal(done.items[0].rank, '等待');
  const locked = hints(view({ players: [player({ submitted: true })], submitted: ['p0'] }));
  assert.match(locked.now, /锁定/);
  assert.equal(locked.items[0].rank, '等待');
});

test('react: cooldown first when ending the reaction now would spin out', () => {
  const data = hints(reactView(
    { gear: 1, engine: 1, space: 12, to_go: 30, hand: heats(2).concat(basics([2])) },
    { speed: 6, crossed: [{ after: 9, limit: 4 }] },
  ));
  assert.equal(data.items[0].rank, '首选');
  assert.match(data.items[0].title, /Cooldown/);
  assert.match(why(data.items[0]), /直接结束反应会打滑/);
  assert.match(itemText(data.items[0]), /点 Finish reacting/);
  assert.equal(find(data, /Boost/).rank, '不建议');
  assert.ok(data.items.some((item) => item.rank === '局势'));
});

test('react: a safe boost from a healthy engine ends the reaction by itself', () => {
  const data = hints(reactView({ gear: 3, engine: 6, space: 0, to_go: 40, hand: basics([1, 2]) }, { speed: 3 }));
  assert.equal(data.items[0].rank, '首选');
  assert.match(data.items[0].title, /Boost/);
  assert.match(itemText(data.items[0]), /反应自动结束/);
  assert.match(why(data.items[0]), /2\.5/);
});

test('react: cooldown on an empty engine unlocks boost', () => {
  const data = hints(reactView({ gear: 2, engine: 0, space: 0, to_go: 40, hand: heats(1).concat(basics([1, 2])) }, { speed: 3 }));
  assert.match(data.items[0].title, /Cooldown/);
  assert.match(itemText(data.items[0]), /Cooldown.*Boost/);
  assert.match(itemText(data.items[0]), /反应自动结束/);
});

test('react: when every effect spins out the advice is to finish reacting', () => {
  const data = hints(reactView(
    { gear: 3, engine: 0, space: 12, to_go: 30, hand: basics([1, 2]) },
    { speed: 5, crossed: [{ after: 9, limit: 2 }], adrenaline_available: true },
  ));
  assert.equal(data.items[0].rank, '首选');
  assert.match(data.items[0].title, /Finish reacting/);
  assert.equal(find(data, /Adrenaline/).rank, '不建议');
});

test('react: server-provided options are used and slipstream is left to its own phase', () => {
  const data = hints(reactView(
    { gear: 3, engine: 5, space: 0, to_go: 40, hand: basics([1, 2]) },
    { speed: 2 },
  ));
  data.react_options = null;
  const withServer = hints(Object.assign(reactView(
    { gear: 3, engine: 5, space: 0, to_go: 40, hand: basics([1, 2]) },
    { speed: 2 },
  ), { react_options: { boost: true, adrenaline: false, cooldown_max: 0, adrenaline_cooldown_max: 0, heat_in_hand: 0, engine: 5, slipstream: true } }));
  assert.match(withServer.items[0].title, /Boost/);
  assert.ok(!withServer.items.some((item) => /Slipstream/.test(item.title)));
});

test('react: another driver deciding means waiting', () => {
  const data = hints(view({
    phase: 'react', pending: 'p1', legal_actions: [], turn: reactTurn({ gear: 2 }),
    players: [player(), Object.assign(player(), { player_id: 'p1', name: 'B' })],
  }));
  assert.match(data.now, /B/);
  assert.equal(data.items[0].rank, '等待');
});

test('slipstream: judged by the Heat owed after two more spaces', () => {
  const base = { phase: 'slipstream', pending: 'p0', legal_actions: ['slipstream'] };
  const safe = hints(view(Object.assign({}, base, { turn: reactTurn({ speed: 4 }), players: [player({ space: 7, to_go: 30, engine: 1 })] })));
  assert.equal(safe.items[0].rank, '首选');
  const risky = hints(view(Object.assign({}, base, { turn: reactTurn({ speed: 6 }), players: [player({ space: 8, to_go: 30, engine: 1 })] })));
  assert.equal(risky.items[0].rank, '不建议');
  assert.match(why(risky.items[0]), /打滑/);
});

test('discard: low cards are dropped, and Heat, Stress and the reshuffle are explained', () => {
  const hand = [card(1, 'upgrade', 0)].concat(basics([1, 1, 3, 4]).map((c, i) => card(i + 2, 'basic', c.value))).concat(heats(2, 7)).concat(stresses(1, 9));
  const data = hints(view({
    phase: 'discard', pending: 'p0', legal_actions: ['discard'],
    players: [player({ hand, deck_count: 1, discard_count: 6 })],
  }));
  assert.equal(data.items[0].rank, '首选');
  assert.match(data.items[0].title, /弃掉 0、1、1/);
  assert.equal(data.items[0].cards.length, 3);
  assert.match(why(find(data, /Heat/)), /Cooldown/);
  assert.match(why(find(data, /Stress/)), /不能弃/);
  assert.match(why(find(data, /牌堆/)), /洗回/);
});

test('discard: a hand without 0 or 1 keeps every card', () => {
  const data = hints(view({
    phase: 'discard', pending: 'p0', legal_actions: ['discard'],
    players: [player({ hand: basics([2, 3, 3, 4, 4]) })],
  }));
  assert.equal(data.items[0].rank, '首选');
  assert.match(data.items[0].title, /不弃牌/);
});

test('round over, final review and game over point at the one available button', () => {
  const over = hints(view({ phase: 'round_over', legal_actions: ['next_round'], players: [player({ space: 5 })] }));
  assert.match(over.items[0].title, /Next Round/);
  assert.ok(over.items.some((item) => item.rank === '局势'));
  const finished = hints(view({ phase: 'round_over', legal_actions: ['next_round'], players: [player({ on_track: false, finished: true })] }));
  assert.match(finished.items[1].title, /完赛/);
  const final = hints(view({ phase: 'final_review', legal_actions: ['confirm_end'] }));
  assert.match(final.items[0].title, /确认结果/);
  const ended = hints(view({ phase: 'game_over', legal_actions: [] }));
  assert.match(ended.items[0].title, /Play Again/);
});

test('hints never change the view they read', () => {
  const v = reactView(
    { gear: 1, engine: 2, space: 6, to_go: 30, hand: heats(2).concat(basics([3, 4])) },
    { speed: 5, crossed: [{ after: 9, limit: 4 }], adrenaline_available: true },
  );
  const before = JSON.stringify(v);
  hints(v);
  assert.equal(JSON.stringify(v), before);
});
