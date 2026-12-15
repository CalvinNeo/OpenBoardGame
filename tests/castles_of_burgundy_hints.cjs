const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const sandbox = {window: {}};
vm.runInNewContext(fs.readFileSync('static/games/castles_of_burgundy_hints.js', 'utf8'), sandbox);
const hints = (view, language = 'en') => JSON.parse(JSON.stringify(sandbox.window.getBurgundyHints(view, language)));
const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-m', 'tests.castles_of_burgundy_ui_fixtures'], {encoding: 'utf8'}));
const fixture = name => structuredClone(fixtures[name]);
const own = view => view.players.find(owner => owner.player_id === view.you);
const item = (view, type) => hints(view).items.find(entry => entry.action.type === type);

test('all recommendations are legal, deterministic and do not mutate the public view', () => {
  for (const view of Object.values(fixtures)) {
    const original = JSON.stringify(view);
    const result = hints(view);
    assert.equal(JSON.stringify(view), original);
    assert.deepEqual(result, hints(view));
    assert.equal(new Set(result.items.map(entry => entry.action.type)).size, result.items.length);
    for (const entry of result.items) {
      assert(view.options.some(option => JSON.stringify(option.action) === JSON.stringify(entry.action)), JSON.stringify(entry.action));
      assert(entry.title && entry.reasons.length && Number.isFinite(entry.score));
      assert(entry.reason && Array.isArray(entry.warnings));
    }
  }
});

test('concise advice preserves contextual benefits, purchase costs and discard warnings', () => {
  const full = fixture('full');
  assert.match(item(full, 'take').warnings.join(' '), /must discard/);
  assert.match(item(full, 'buy').cost, /2 silverlings.*only purchase/);
  const mine = fixture('storage');
  const owner = own(mine);
  const cell = owner.estate.find(hex => hex.kind === 'mine');
  owner.storage = [{id: 'hint-mine', kind: 'mine', name: 'Mine', emoji: '⛏️'}];
  mine.options = [{action: {type: 'place', tile: 'hint-mine', cell: cell.id, die: 0}, workers: 0}];
  assert.match(item(mine, 'place').reason, /phase-end payouts/);
  assert.doesNotMatch(hints(full, 'zh').items.map(entry => entry.title + entry.reason + entry.warnings.join(' ')).join(' '), /Knowledge|Ship|Bank|Warehouse|Take|Worth/);
});

test('bilingual knowledge reference is complete before a game and returns independent maps', () => {
  for (const language of ['zh', 'en']) {
    const reference = sandbox.window.getBurgundyKnowledge(language);
    assert.equal(Object.keys(reference).length, 26);
    assert(reference[1] && reference[26]);
    reference[1] = 'changed';
    assert.notEqual(sandbox.window.getBurgundyKnowledge(language)[1], 'changed');
  }
});

test('lobby, waiting, spectator, round readiness and final states do not invent actions', () => {
  assert.equal(hints(null).status, 'lobby');
  assert.deepEqual(hints(fixture('spectator')).items, []);
  assert.equal(hints(fixture('finished')).status, 'over');
  const waiting = fixture('storage');
  waiting.current_turn = waiting.players.find(owner => owner.player_id !== waiting.you).player_id;
  assert.equal(hints(waiting).status, 'waiting');
  assert.deepEqual(hints(waiting).items, []);
  const review = fixture('review');
  assert.equal(hints(review).items[0].action.type, 'next_round');
  review.ready.push(review.you);
  review.options = [];
  assert.match(hints(review).summary, /already|have confirmed/);
  assert.deepEqual(hints(review).items, []);
});

test('compares both dice and uses exact worker costs or a die-free bonus', () => {
  const view = fixture('other_die');
  const best = item(view, 'place');
  assert.equal(best.action.die, 1);
  assert.match(best.reasons.join(' '), /die 2.*0 workers/);
  const bonus = fixture('free_place');
  const free = item(bonus, 'place');
  assert.equal(Object.hasOwn(free.action, 'die'), false);
  assert.match(free.reasons.join(' '), /does not spend a die/);
  assert.match(hints(bonus).summary, /immediate city hall bonus/);
});

test('completing a region and an entire colour explains exact phase and claim bonuses', () => {
  const view = fixture('storage');
  const owner = own(view);
  const target = owner.estate.find(cell => cell.kind === 'mine' && !cell.tile);
  const tile = {id: 'hint-mine', kind: 'mine', name: 'Mine', emoji: '⛏️', description: 'Gain 1 silverling per phase.'};
  for (const cell of owner.estate.filter(cell => cell.kind === 'mine' && cell.id !== target.id)) cell.tile = {...tile, id: `mine-${cell.id}`};
  owner.storage = [tile];
  view.options = [{action: {type: 'place', die: 0, tile: tile.id, cell: target.id}, workers: 0}, {action: {type: 'workers', die: 0}, workers: 0}];
  const best = hints(view).items[0];
  assert.equal(best.action.type, 'place');
  assert.match(best.reasons.join(' '), /region for 6 points plus.*10/);
  assert.match(best.reasons.join(' '), /first bonus for 5 points/);
  assert.match(best.reasons.join(' '), /5 phase-end payouts/);
  view.bonuses.mine = ['someone'];
  assert.match(item(view, 'place').reasons.join(' '), /second bonus for 2 points/);
});

test('early mines are valued above late mines and sales include knowledge income', () => {
  const view = fixture('storage');
  const owner = own(view);
  const target = owner.estate.find(cell => cell.kind === 'mine' && cell.neighbors.some(index => owner.estate[index].tile));
  owner.storage = [{id: 'mine', kind: 'mine', name: 'Mine', emoji: '⛏️', description: 'Income.'}];
  view.options = [{action: {type: 'place', die: 0, tile: 'mine', cell: target.id}, workers: 0}];
  const early = item(view, 'place');
  view.stage = 5;
  const late = item(view, 'place');
  assert(early.score > late.score);
  assert.match(late.reasons.join(' '), /1 phase-end payouts/);
  owner.knowledge = [3, 4, 15, 25];
  owner.goods = [3, 0, 0, 0, 0, 0];
  owner.sold = [0, 0, 0, 0, 0, 0];
  view.options = [{action: {type: 'sell', die: 0, goods: 1}, workers: 0}];
  const sale = item(view, 'sell');
  assert.match(sale.reasons.join(' '), /6 points and 2 silverlings/);
  assert.match(sale.reasons.join(' '), /Knowledge 4 also grants 1 worker/);
  assert.match(sale.reasons.join(' '), /6 more end-game points/);
});

test('animals rescore their pasture and knowledge contributes current estate points', () => {
  const view = fixture('storage');
  const owner = own(view);
  const target = owner.estate.find(cell => cell.kind === 'animal');
  const companion = owner.estate.find(cell => cell.kind === 'animal' && cell.region === target.region && cell.id !== target.id);
  companion.tile = {id: 'sheep-old', kind: 'animal', animal: 'sheep', count: 3};
  owner.knowledge = [7];
  owner.storage = [{id: 'sheep-new', kind: 'animal', animal: 'sheep', count: 2, name: '2 Sheep', emoji: '🐑'}];
  view.options = [{action: {type: 'place', die: 0, tile: 'sheep-new', cell: target.id}, workers: 0}];
  assert.match(item(view, 'place').reasons.join(' '), /7 livestock points/);
  owner.storage = [{id: 'tech', kind: 'knowledge', number: 15, name: 'Knowledge 15', emoji: '📜', description: '3 points per sold type.'}];
  owner.sold = [1, 1, 0, 0, 0, 0];
  const knowledgeCell = owner.estate.find(cell => cell.kind === 'knowledge');
  view.options = [{action: {type: 'place', die: 0, tile: 'tech', cell: knowledgeCell.id}, workers: 0}];
  assert.match(item(view, 'place').reasons.join(' '), /6 points on your current estate and records/);
});

test('full-storage acquisition names the discarded tile and final-round buying is downgraded', () => {
  const view = fixture('full');
  const acquisition = item(view, 'take');
  assert(acquisition.action.discard);
  const discarded = own(view).storage.find(tile => tile.id === acquisition.action.discard);
  assert(acquisition.reasons.some(reason => reason.includes(discarded.name)));
  const final = fixture('no_dice');
  final.stage = 5;
  final.round = 5;
  const tile = final.depots[0].tiles[0];
  final.options = [{action: {type: 'buy', depot: 0, tile: tile.id}, workers: 0}, {action: {type: 'end_turn'}, workers: 0}];
  assert.equal(hints(final).items[0].action.type, 'end_turn');
  assert.match(item(final, 'buy').reasons.join(' '), /Stored tiles score nothing/);
});

test('acquisition advice qualifies a pending bonus and does not promise future placement', () => {
  const view = fixture('other_die');
  const owner = own(view);
  const tile = owner.storage[0];
  owner.storage = [];
  view.pending = {kind: 'ship'};
  view.depots[0].tiles = [tile];
  view.options = [{action: {type: 'buy', depot: 0, tile: tile.id}, workers: 0}];
  assert.match(item(view, 'buy').reasons.join(' '), /resolve the pending bonus/);
  for (const cell of owner.estate.filter(cell => cell.kind === tile.kind)) cell.tile = {...tile};
  assert.match(item(view, 'buy').reasons.join(' '), /may remain unplaceable later/);
});

test('ship collection matches exact cargo and bilingual advice remains informative', () => {
  const view = fixture('ship');
  const best = hints(view).items[0];
  assert.equal(best.action.type, 'ship_goods');
  const count = best.action.depots.flatMap(id => view.depots[id].goods).filter(number => best.action.goods.includes(number)).length;
  assert.match(best.title, new RegExp(`Collect ${count} goods`));
  assert.match(hints(view, 'zh').summary, /即时奖励/);
  assert.match(hints(fixture('storage'), 'zh').notes[0], /不保证最优/);
});
