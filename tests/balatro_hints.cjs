const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { build, bestHand, score } = require('../static/games/balatro_hints.js');

const fixtures = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-c', `
import itertools, json, random
from game.balatro import BalatroGame, CARDS, JOKERS, BOSSES, score_hand
random.seed(211)
samples = []
for index in range(120):
    state = BalatroGame.init_game({}, [{'player_id': 'owner', 'name': 'Calvin'}])
    BalatroGame.apply_action(state, 'owner', {'type': 'start_blind'})
    state['hand'] = random.sample(CARDS, 8)
    state['jokers'] = [{'id': key, 'counter': index % 5} for key in random.sample(list(JOKERS), 5)]
    if index < len(JOKERS):
        state['jokers'] = [{'id': list(JOKERS)[index], 'counter': 4}]
    state['blind'] = 2
    state['boss'] = list(BOSSES)[index % len(BOSSES)]
    state['discards_left'] = index % 4
    state['levels'] = {key: index % 3 + 1 for key in state['levels']}
    cards = state['hand'][:index % 5 + 1]
    candidates = [score_hand(state, list(cards)) for size in range(1, 6)
                  if state['boss'] != 'psychic' or size == 5
                  for cards in itertools.combinations(state['hand'], size)]
    best = max(result['score'] for result in candidates)
    samples.append({'view': BalatroGame.get_public_view(state, 'owner'), 'cards': cards,
                    'score': score_hand(state, cards)['score'], 'best': best})
print(json.dumps(samples))
`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));

for (const fixture of fixtures) {
  const before = JSON.stringify(fixture.view);
  assert.equal(score(fixture.view, fixture.cards).score, fixture.score);
  const best = bestHand(fixture.view);
  assert.equal(best.score, fixture.best);
  assert(best.cards.every(card => fixture.view.hand.includes(card)));
  assert(best.cards.length >= 1 && best.cards.length <= 5);
  if (fixture.view.boss === 'psychic') assert.equal(best.cards.length, 5);
  for (const language of ['zh', 'en']) {
    const advice = build(fixture.view, language);
    assert(advice.summary.length);
    assert(advice.items.length >= 1 && advice.items.length <= 3);
    assert(!JSON.stringify(advice).includes('undefined'));
    const selection = build(fixture.view, language, { selected: fixture.cards });
    assert(selection.items.length <= 3);
  }
  assert.equal(JSON.stringify(fixture.view), before);
}

const view = structuredClone(fixtures[0].view);
Object.defineProperty(view, 'deck', { get() { throw new Error('hidden deck accessed'); } });
Object.defineProperty(view, 'bosses', { get() { throw new Error('future bosses accessed'); } });
for (const phase of ['blind_select', 'play', 'shop', 'round_review', 'end_review', 'game_over']) {
  view.phase = phase;
  for (const language of ['zh', 'en']) assert(build(view, language).summary);
}
assert.match(build(null, 'en').summary, /Start/);
assert.match(build({ ...fixtures[0].view, is_owner: false }, 'en').summary, /spectating/);
assert.match(build(fixtures[0].view, 'en', { inFlight: true }).summary, /processed/);
const shop = { ...fixtures[0].view, phase: 'shop', money: 4, jokers: [], legal_actions: ['buy', 'leave_shop'], shop: [{ kind: 'joker', id: 'joker', cost: 2 }] };
assert.match(build(shop, 'en').items[0].title, /Joker/);
assert.match(build({ ...shop, money: 0 }, 'en').items[0].title, /Nothing/);
assert.match(build({ ...shop, jokers: Array(5).fill({ id: 'joker', counter: 0 }) }, 'en').items[0].title, /full/);
const planet = { ...shop, shop: [{ kind: 'planet', id: 'pair', cost: 3 }], levels: { ...shop.levels, pair: 3 } };
assert.match(build(planet, 'en').items[0].body, /3 to 4/);
assert.notEqual(build(shop, 'zh').summary, build(shop, 'en').summary);
const plain = { ...fixtures[0].view, jokers: [], blind: 0, levels: Object.fromEntries(Object.keys(fixtures[0].view.levels).map(kind => [kind, 1])) };
for (const [cards, kind] of [
  [['S14'], 'high_card'], [['S10', 'H10', 'D2'], 'pair'], [['S10', 'H10', 'D2', 'C2'], 'two_pair'],
  [['S10', 'H10', 'D10', 'C2'], 'three_kind'], [['S14', 'H2', 'D3', 'C4', 'S5'], 'straight'],
  [['S2', 'S4', 'S6', 'S8', 'S10'], 'flush'], [['S10', 'H10', 'D10', 'C2', 'S2'], 'full_house'],
  [['S10', 'H10', 'D10', 'C10', 'S2'], 'four_kind'], [['S10', 'S11', 'S12', 'S13', 'S14'], 'straight_flush']
]) assert.equal(score({ ...plain, hand: cards }, cards).kind, kind);
assert.equal(score({ ...plain, hand: ['S10', 'H10', 'D2'] }, ['S10', 'H10', 'D2']).score, 60);
const ordered = { ...plain, hand: ['S10', 'H10'], jokers: [{ id: 'joker', counter: 0 }, { id: 'blackboard', counter: 0 }] };
assert.equal(score(ordered, ordered.hand).score, 540);
assert.equal(score({ ...ordered, jokers: [...ordered.jokers].reverse() }, ordered.hand).score, 300);
assert.equal(score({ ...plain, hand: ['S12'], jokers: [{ id: 'bus', counter: 4 }] }, ['S12']).score, 15);
assert.match(build({ ...plain, hand: ['S2', 'H2'], phase: 'play', legal_actions: ['play'], target: 10000, round_score: 0, discards_left: 0, deck_count: 0 }, 'en').items[1].title, /Take/);
console.log('Balatro hints passed: 120 server-score comparisons, best hands, all Jokers/Bosses, phases, privacy, immutability and bilingual shop advice.');
