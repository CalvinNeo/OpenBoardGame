const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('static/games/machi_koro_hints.js', 'utf8'), sandbox);
const fixtures = JSON.parse(execFileSync('python3', ['-c', `
import json
from game.machi_koro import MachiKoroGame as Game
members = [{'player_id': 'alice', 'name': 'Alice', 'seat': 0}, {'player_id': 'bob', 'name': 'Bob', 'seat': 1}]
print(json.dumps({edition: Game.get_public_view(Game.init_game({'edition': edition, 'market': 'all', 'seed': 17}, members), 'alice') for edition in ['base', 'harbor', 'millionaires', 'all']}))
`], { encoding: 'utf8' }));
const fixture = (edition = 'all') => structuredClone(fixtures[edition]);
const hint = (view, language = 'en') => JSON.parse(JSON.stringify(sandbox.window.getMachiKoroHints(view, language)));
const cards = (player, ids) => { player.cards = ids.map((id, index) => ({ id, uid: index + (player.player_id === 'alice' ? 10 : 100), closed: false })); };
const phase = (view, name, legal) => { view.phase = name; view.legal_actions = legal; return view; };
const reasons = item => item.reasons.join(' ');

test('lobby, spectator, waiting, review, confirmed and over have no invented actions', () => {
  assert.equal(hint(null).status, 'lobby');
  const view = fixture();
  view.you = null;
  assert.equal(hint(view).status, 'spectator');
  assert.deepEqual(hint(view).items, []);
  view.you = 'alice';
  view.current_turn = 'bob';
  view.legal_actions = [];
  assert.equal(hint(view).status, 'waiting');
  assert.match(hint(view).summary, /Bob/);
  assert.deepEqual(hint(view).items, []);
  phase(view, 'round_summary', ['next_round']);
  assert.equal(hint(view).items[0].action.type, 'next_round');
  view.ready = ['alice'];
  view.legal_actions = [];
  assert.match(hint(view).notes[0], /Bob/);
  assert.deepEqual(hint(view).items, []);
  view.game_over = true;
  assert.equal(hint(view).status, 'over');
  assert.deepEqual(hint(view).items, []);
});

test('every edition only offers legal actions and never mutates the public view', () => {
  for (const edition of Object.keys(fixtures)) {
    const view = fixture(edition);
    phase(view, 'build', ['buy', 'build', 'pass']);
    view.players[0].coins = 7;
    view.players[0].cards.push({ id: 'stadium', uid: 900, closed: false });
    const before = JSON.stringify(view);
    const result = hint(view);
    assert.equal(JSON.stringify(view), before);
    assert.ok(result.items.length > 3);
    result.items.forEach((item, index) => {
      assert.equal(item.priority, index + 1);
      assert.ok(Number.isFinite(item.score));
      assert.ok(item.reasons.length && item.reasons.every(reason => reason.length));
      assert.ok(view.legal_actions.includes(item.action.type));
      if (item.action.type === 'buy') {
        assert.ok(view.supply[item.action.card] > 0);
        assert.ok(view.catalog[item.action.card].cost <= 7);
        assert.notEqual(item.action.card, 'stadium');
      }
      if (item.action.type === 'build') assert.ok(view.landmark_ids.includes(item.action.landmark));
    });
    assert.match(hint(view, 'zh').summary, /越靠前越推荐/);
  }
});

test('roll count responds to facilities, Train Station, red fees and closed cards', () => {
  const view = fixture();
  assert.deepEqual(hint(view).items.map(item => item.action), [{ type: 'roll', dice: 1 }]);
  const self = view.players[0];
  self.landmarks = ['train_station'];
  cards(self, ['bakery', 'bakery', 'bakery']);
  cards(view.players[1], []);
  assert.equal(hint(view).items[0].action.dice, 1);
  cards(self, ['vineyard', 'vineyard', 'vineyard']);
  assert.equal(hint(view).items[0].action.dice, 2);
  cards(self, ['bakery']);
  cards(view.players[1], ['cafe', 'cafe', 'cafe', 'cafe', 'cafe']);
  assert.equal(hint(view).items[0].action.dice, 2);
  view.players[1].cards.forEach(card => { card.closed = true; });
  assert.equal(hint(view).items[0].action.dice, 1);
});

test('reroll compares keeping a strong current roll and preserves doubles value', () => {
  const view = phase(fixture(), 'reroll', ['reroll', 'keep']);
  view.players[0].landmarks = ['train_station', 'amusement_park', 'radio_tower'];
  cards(view.players[0], ['mine', 'mine', 'mine']);
  cards(view.players[1], []);
  view.dice = [4, 5];
  view.total = 9;
  assert.equal(hint(view).items[0].action.type, 'keep');
  view.dice = [1, 1];
  cards(view.players[0], []);
  assert.equal(hint(view).items[0].action.type, 'keep');
});

test('Harbor compares replacement totals rather than treating +2 as always beneficial', () => {
  const view = phase(fixture(), 'harbor', ['harbor']);
  view.players[0].landmarks = ['train_station', 'harbor'];
  view.total = 10;
  view.dice = [5, 5];
  cards(view.players[0], ['tuna_boat']);
  cards(view.players[1], []);
  assert.equal(hint(view).items[0].action.add, true);
  cards(view.players[0], ['apple_orchard', 'apple_orchard']);
  assert.equal(hint(view).items[0].action.add, false);
});

test('final landmark wins now, whereas Airport saving never implies a same-turn build', () => {
  const view = phase(fixture(), 'build', ['buy', 'build', 'pass']);
  view.players[0].landmarks = view.landmark_ids.filter(id => id !== 'radio_tower');
  view.players[0].coins = 22;
  assert.deepEqual(hint(view).items[0].action, { type: 'build', landmark: 'radio_tower' });
  assert.match(reasons(hint(view).items[0]), /wins immediately/);
  view.players[0].coins = 12;
  assert.equal(hint(view).items[0].action.type, 'pass');
  assert.match(reasons(hint(view).items[0]), /later turn/);
  assert.ok(!hint(view).items.some(item => item.action.type === 'build'));
});

test('income only ranks server-provided instances and explains closed cards', () => {
  const view = phase(fixture(), 'income', ['activate']);
  cards(view.players[0], ['winery', 'vineyard']);
  view.players[0].cards[0].closed = true;
  view.income_choices = [10];
  assert.deepEqual(hint(view).items.map(item => item.action), [{ type: 'activate', uid: 10 }]);
  assert.match(reasons(hint(view).items[0]), /only reopens/);
});

test('target choices use actual coins and demolition uses real replacement cost', () => {
  const view = phase(fixture(), 'choose', ['choose']);
  view.players.push({ player_id: 'carol', name: 'Carol', coins: 1, landmarks: [], cards: [], investment: 0 });
  view.players[1].coins = 8;
  view.pending = { kind: 'tv_station', choices: [{ target: 'carol' }, { target: 'bob' }] };
  assert.equal(hint(view).items[0].action.choice, 1);
  assert.match(reasons(hint(view).items[0]), /take 5/);
  view.pending = { kind: 'demolition_company', choices: [{ landmark: 'airport' }, { landmark: 'harbor' }] };
  assert.equal(hint(view).items[0].action.choice, 1);
});

test('gift, exchange, renovation and exhibition rank supplied choices with explicit tradeoffs', () => {
  const view = phase(fixture(), 'choose', ['choose']);
  cards(view.players[0], ['loan_office', 'vineyard', 'winery']);
  cards(view.players[1], ['bakery', 'vineyard', 'vineyard']);
  view.pending = { kind: 'moving_company', choices: [{ give: 11, target: 'bob' }, { give: 10, target: 'bob' }] };
  assert.equal(hint(view).items[0].action.choice, 1);
  assert.match(reasons(hint(view).items[0]), /already paid/);
  view.pending = { kind: 'business_center', choices: [{ skip: true }, { give: 10, target: 'bob', take: 101 }] };
  assert.equal(hint(view).items[0].action.choice, 1);
  view.pending = { kind: 'renovation_company', choices: [{ card: 'winery' }, { card: 'bakery' }] };
  assert.equal(hint(view).items[0].action.choice, 1);
  view.pending = { kind: 'exhibit_hall', choices: [{ skip: true }, { uid: 12, hall: 99 }] };
  assert.equal(hint(view).items[0].action.choice, 0);
  view.players[0].cards.push({ id: 'vineyard', uid: 20, closed: false });
  assert.equal(hint(view).items[0].action.choice, 1);
  view.players[0].cards[2].closed = true;
  assert.equal(hint(view).items[0].action.choice, 0);
  assert.match(reasons(hint(view).items[1]), /only reopens/);
});

test('investment is conservative near a landmark and impossible with zero cash', () => {
  const view = phase(fixture(), 'invest', ['invest']);
  view.players[0].landmarks = ['train_station'];
  view.players[0].coins = 8;
  assert.equal(hint(view).items[0].action.invest, true);
  view.players[0].coins = 2;
  assert.equal(hint(view).items[0].action.invest, false);
  view.players[0].coins = 0;
  assert.deepEqual(hint(view).items.map(item => item.action), [{ type: 'invest', invest: false }]);
});

test('inactive early-game shops and unreachable combinations are not preferred over saving', () => {
  const view = phase(fixture(), 'build', ['buy', 'build', 'pass']);
  view.players[0].landmarks = ['train_station', 'harbor'];
  view.players[0].coins = 0;
  view.supply = { general_store: 3 };
  assert.equal(hint(view).items[0].action.type, 'pass');
  view.players[0].landmarks = [];
  view.players[0].coins = 5;
  view.supply = { cheese_factory: 3 };
  view.legal_actions = ['buy', 'pass'];
  assert.equal(hint(view).items[0].action.type, 'pass');
  assert.match(reasons(hint(view).items[1]), /Without Train Station/);
});

test('Help groups the turn, building, landmarks and expansions without interface filler', () => {
  const source = fs.readFileSync('static/games/machi_koro.js', 'utf8');
  const config = vm.runInNewContext(`(${source.slice(source.indexOf('const MACHI_KORO_HELP = ') + 'const MACHI_KORO_HELP = '.length, source.indexOf('\n    const help =')).trim().replace(/;$/, '')})`, { GAME_ID: 'machi_koro' });
  assert.deepEqual(Array.from(config.sections, section => section.id), ['flow', 'market', 'landmarks', 'harbor', 'millionaires', 'icons']);
  for (const language of ['zh', 'en']) {
    for (const key of ['win', 'turn', 'key']) assert.ok(config.basic[key][language].length);
    config.sections.forEach(section => {
      assert.ok(section.html[language].length);
      assert.doesNotMatch(section.html[language], /Hint|Explain|<script|[；;]/);
    });
    assert.match(config.sections[0].html[language], /<table>/);
    assert.match(config.sections[1].html[language], /<ul>/);
    assert.match(config.sections[2].html[language], /<table>/);
  }
  assert.match(config.sections[0].html.en, /one coin and a two-coin fee/);
  assert.match(config.sections[3].html.en, /City Hall/);
  assert.match(config.sections[4].html.en, /renovation markers stay with cards/);
});

test('purchase explanations use actual combinations in both languages, not just prices', () => {
  const view = phase(fixture(), 'build', ['buy']);
  view.players[0].coins = 5;
  view.players[0].landmarks = ['train_station'];
  cards(view.players[0], ['ranch', 'ranch']);
  view.supply = { cheese_factory: 2 };
  assert.match(reasons(hint(view).items[0]), /2 matching establishments.*6 coins/);
  assert.match(reasons(hint(view, 'zh').items[0]), /2 张配套设施.*6 金币/);
  cards(view.players[0], []);
  assert.match(reasons(hint(view).items[0]), /0 coins.*needs support/);
});

test('landmark, roll and waiting explanations describe this position', () => {
  const view = fixture();
  assert.match(hint(view, 'zh').items[0].title, /掷一颗骰子/);
  assert.match(reasons(hint(view).items[0]), /Wheat Field.*Bakery/);
  assert.doesNotMatch(hint(view).situation, /0 coins short/);
  phase(view, 'build', ['build']);
  view.players[0].coins = 20;
  cards(view.players[0], ['bakery', 'cafe', 'bakery']);
  assert.match(reasons(hint(view).items.find(item => item.action.landmark === 'shopping_mall')), /3 shops or restaurants/);
  assert.match(reasons(hint(view).items.find(item => item.action.landmark === 'amusement_park')), /without Train Station/);
  view.legal_actions = [];
  view.current_turn = 'bob';
  assert.match(hint(view).summary, /Bob/);
  assert.deepEqual(hint(view).items, []);
});

test('special income does not describe Park losses or debt as positive payouts', () => {
  const view = phase(fixture(), 'income', ['activate']);
  cards(view.players[0], ['park', 'loan_office']);
  view.players[0].coins = 20;
  view.players[1].coins = 0;
  view.income_choices = [10, 11];
  assert.match(reasons(hint(view).items.find(item => item.action.uid === 10)), /hold 20.*give each player 10/);
  assert.match(reasons(hint(view).items.find(item => item.action.uid === 11)), /Pay up to 2/);
  assert.ok(hint(view).items.every(item => !/pays -/.test(reasons(item))));
});

test('renovation explains self-damage and exhibition skip names the establishment kept', () => {
  const view = phase(fixture(), 'choose', ['choose']);
  cards(view.players[0], ['bakery']);
  cards(view.players[1], ['bakery', 'bakery']);
  view.pending = { kind: 'renovation_company', choices: [{ card: 'bakery' }] };
  assert.match(reasons(hint(view).items[0]), /2 opposing and 1 own.*interrupting your income/);
  view.pending = { kind: 'exhibit_hall', choices: [{ skip: true }] };
  assert.match(reasons(hint(view).items[0]), /Keep Exhibit Hall/);
});

test('unrolled Tuna Boat income is not presented as a guaranteed seven coins', () => {
  const view = phase(fixture(), 'income', ['activate']);
  view.players[0].landmarks = ['harbor'];
  cards(view.players[0], ['tuna_boat']);
  view.income_choices = [10];
  view.tuna_roll = [];
  assert.match(reasons(hint(view).items[0]), /not a fixed seven coins/);
  assert.match(reasons(hint(view, 'zh').items[0]), /不能当成固定七金币/);
  view.tuna_roll = [3, 5];
  assert.match(reasons(hint(view).items[0]), /earn 8 coins/);
});
