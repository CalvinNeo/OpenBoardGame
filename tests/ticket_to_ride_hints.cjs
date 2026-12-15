const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('static/games/ticket_to_ride_hints.js', 'utf8'), sandbox);
const hint = (view, language = 'en') => JSON.parse(JSON.stringify(sandbox.window.getTicketToRideHints(view, language)));

function fixture() {
  return {
    map_id: 'north_america', phase: 'playing', stage: 'action', you: 'alex', current_turn: 'alex',
    game_over: false, last_round: false, draws_left: 0, ticket_deck_count: 20,
    deck_count: 60, discard_count: 0, face_up: ['red', 'blue', 'locomotive', 'yellow', 'green'],
    players: [
      { player_id: 'alex', name: 'Alex', trains: 35, routes: ['zurich--wien'],
        stations: [], hand: { red: 4, blue: 3, locomotive: 1 }, tickets: ['paris--wien'], pending_tickets: [] },
      { player_id: 'beatrice', name: 'Beatrice', trains: 35, routes: [], stations: [], hand: null, tickets: null },
    ],
    cities: { Paris: {}, Zurich: {}, Wien: {}, Venezia: {}, Lisboa: {} },
    routes: {
      'paris--zurich': { a: 'Paris', b: 'Zurich', length: 2, color: 'red' },
      'zurich--wien': { a: 'Zurich', b: 'Wien', length: 2, color: 'blue' },
      'paris--wien': { a: 'Paris', b: 'Wien', length: 6, color: 'gray' },
      'zurich--venezia': { a: 'Zurich', b: 'Venezia', length: 3, color: 'green' },
      'wien--venezia': { a: 'Wien', b: 'Venezia', length: 2, color: 'yellow' },
    },
    destinations: {
      'paris--wien': { a: 'Paris', b: 'Wien', points: 6 },
      'zurich--wien': { a: 'Zurich', b: 'Wien', points: 2 },
      'paris--venezia': { a: 'Paris', b: 'Venezia', points: 8 },
      'zurich--venezia': { a: 'Zurich', b: 'Venezia', points: 3 },
      'lisboa--wien': { a: 'Lisboa', b: 'Wien', points: 20, long: true },
    },
    claimed: { 'zurich--wien': 'alex' }, claimable: ['paris--zurich'],
    station_cities: [], station_links: {}, route_points: { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15, 8: 21 },
    legal_actions: ['draw_card', 'claim_route', 'draw_tickets'],
  };
}

test('no state, spectators, waiting and game over have no actionable suggestions', () => {
  assert.equal(hint(null).items.length, 0);
  const view = fixture();
  view.you = 'spectator';
  assert.equal(hint(view).status, 'spectator');
  assert.deepEqual(hint(view).items, []);
  view.you = 'alex';
  view.legal_actions = [];
  view.current_turn = 'beatrice';
  assert.match(hint(view).summary, /Beatrice/);
  assert.deepEqual(hint(view).items, []);
  view.phase = 'setup';
  assert.match(hint(view).summary, /confirmed/);
  view.game_over = true;
  assert.equal(hint(view).status, 'over');
  assert.deepEqual(hint(view).items, []);
});

test('priority favors a ticket-completing route and explains the score swing', () => {
  const result = hint(fixture());
  assert.equal(result.items[0].action.type, 'claim_route');
  assert.equal(result.items[0].action.route, 'paris--zurich');
  assert.match(result.items[0].reasons.join(' '), /improves ticket scoring by 12/);
  result.items.forEach((item, index) => assert.equal(item.priority, index + 1));
  assert.ok(result.items.every(item => item.reasons.length > 0));
});

test('hints neither mutate the view nor read opponent secrets or deck order', () => {
  const view = fixture();
  const before = JSON.stringify(view);
  const result = hint(view);
  assert.equal(JSON.stringify(view), before);
  for (const key of ['hand', 'tickets', 'pending_tickets']) {
    Object.defineProperty(view.players[1], key, { get() { throw new Error('opponent secret accessed'); } });
  }
  for (const key of ['seed', 'deck', 'ticket_deck']) {
    Object.defineProperty(view, key, { get() { throw new Error('server secret accessed'); } });
  }
  assert.deepEqual(hint(view), result);
});

test('only legal action types are suggested', () => {
  const view = fixture();
  view.legal_actions = ['draw_card'];
  assert.ok(hint(view).items.every(item => item.action.type === 'draw_card'));
});

test('draw recommendations prefer a visible card that unlocks a ticket route', () => {
  const view = fixture();
  view.players[0].hand = { red: 1, locomotive: 0 };
  view.claimable = [];
  view.legal_actions = ['draw_card', 'draw_tickets'];
  const best = hint(view).items[0];
  assert.deepEqual(best.action, { type: 'draw_card', source: 'face_up', index: 0 });
  assert.match(best.reasons.join(' '), /completes the payment.*Paris → Zurich/);
});

test('second draw excludes face-up locomotives and cannot change actions', () => {
  const view = fixture();
  view.stage = 'drawing';
  view.draws_left = 1;
  view.legal_actions = ['draw_card'];
  view.face_up = ['locomotive', 'green'];
  const result = hint(view);
  assert.match(result.summary, /no claiming/);
  assert.ok(result.items.every(item => item.action.type === 'draw_card'));
  assert.ok(result.items.every(item => item.action.source !== 'face_up' || item.action.index !== 0));
  assert.match(result.items.find(item => item.action.source === 'deck').reasons.join(' '), /last draw/);
});

test('an empty deck only recommends available face-up cards', () => {
  const view = fixture();
  view.legal_actions = ['draw_card'];
  view.deck_count = 0;
  view.discard_count = 0;
  assert.ok(hint(view).items.every(item => item.action.source === 'face_up'));
});

test('mandatory starting ticket choice avoids an unreachable long ticket', () => {
  const view = fixture();
  view.phase = 'setup';
  view.stage = 'choosing_tickets';
  view.legal_actions = ['keep_tickets'];
  view.players[0].tickets = [];
  view.players[0].pending_tickets = ['paris--wien', 'zurich--wien', 'lisboa--wien'];
  const result = hint(view);
  assert.match(result.summary, /at least 2/);
  assert.deepEqual(result.items[0].action.tickets.sort(), ['paris--wien', 'zurich--wien']);
  assert.ok(result.items.every(item => item.action.type === 'keep_tickets'));
});

test('all four offered tickets may be recommended when already connected', () => {
  const view = fixture();
  view.phase = 'setup';
  view.legal_actions = ['keep_tickets'];
  view.players[0].routes.push('paris--zurich', 'zurich--venezia');
  view.claimed['paris--zurich'] = 'alex';
  view.claimed['zurich--venezia'] = 'alex';
  view.players[0].tickets = [];
  view.players[0].pending_tickets = ['paris--wien', 'zurich--wien', 'paris--venezia', 'zurich--venezia'];
  assert.equal(hint(view).items[0].action.tickets.length, 4);
});

test('late ticket choice prefers a completed ticket over a costly new objective', () => {
  const view = fixture();
  view.legal_actions = ['keep_tickets'];
  view.stage = 'choosing_tickets';
  view.last_round = true;
  view.players[0].pending_tickets = ['paris--venezia', 'zurich--wien'];
  assert.deepEqual(hint(view).items[0].action.tickets, ['zurich--wien']);
});

function tunnelView() {
  const view = fixture();
  view.map_id = 'europe';
  view.stage = 'tunnel';
  view.legal_actions = ['resolve_tunnel', 'abandon_tunnel'];
  view.pending_tunnel = { route: 'paris--zurich', color: 'red', extra: 2, cards: { red: 2 } };
  return view;
}

test('a useful tunnel recommends an affordable surcharge after reserving base cards', () => {
  const view = tunnelView();
  const result = hint(view);
  assert.equal(result.items[0].action.type, 'resolve_tunnel');
  assert.deepEqual(result.items[0].action.cards, { red: 2 });
  assert.match(result.items[0].reasons.join(' '), /after the base cards/);
});

test('an unaffordable tunnel only recommends abandoning', () => {
  const view = tunnelView();
  view.players[0].hand = { red: 2, locomotive: 0 };
  view.legal_actions = ['abandon_tunnel'];
  const result = hint(view);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].action.type, 'abandon_tunnel');
  assert.match(result.items[0].reasons.join(' '), /only legal choice/);
});

test('locomotive-only tunnel surcharges never spend colored cards', () => {
  const view = tunnelView();
  view.pending_tunnel.color = 'locomotive';
  view.pending_tunnel.cards = { locomotive: 2 };
  view.players[0].hand = { red: 8, locomotive: 4 };
  const payment = hint(view).items.find(item => item.action.type === 'resolve_tunnel').action.cards;
  assert.deepEqual(payment, { locomotive: 2 });
});

test('expensive unplanned tunnels can favor abandoning despite being affordable', () => {
  const view = tunnelView();
  view.players[0].tickets = [];
  view.players[0].hand = { red: 2, locomotive: 3 };
  view.pending_tunnel.extra = 3;
  assert.equal(hint(view).items[0].action.type, 'abandon_tunnel');
});

test('ferry recommendations include the mandatory locomotive payment', () => {
  const view = fixture();
  view.map_id = 'europe';
  view.routes['paris--zurich'].ferries = 2;
  view.players[0].hand = { red: 8, locomotive: 2 };
  const claim = hint(view).items.find(item => item.action.type === 'claim_route');
  assert.equal(claim.action.cards.locomotive, 2);
  assert.match(claim.reasons.join(' '), /ferry requires at least 2/);
});

test('a station completing a blocked ticket outranks draws and includes the lost bonus', () => {
  const view = fixture();
  view.map_id = 'europe';
  view.claimed['paris--zurich'] = 'beatrice';
  view.claimable = [];
  view.legal_actions = ['build_station', 'draw_card', 'draw_tickets'];
  view.station_cities = ['Paris', 'Zurich'];
  const best = hint(view).items[0];
  assert.equal(best.action.type, 'build_station');
  assert.match(best.reasons.join(' '), /net \+8/);
  assert.match(best.reasons.join(' '), /losing the 4-point/);
  assert.equal(Object.values(best.action.cards).reduce((sum, count) => sum + count, 0), 1);
});

test('stations that cannot immediately help are low priority and explain saving them', () => {
  const view = fixture();
  view.map_id = 'europe';
  view.legal_actions.push('build_station');
  view.station_cities = ['Paris', 'Zurich'];
  const result = hint(view);
  const station = result.items.find(item => item.action.type === 'build_station');
  assert.notEqual(result.items[0], station);
  assert.match(station.reasons.join(' '), /keep the 4-point bonus/);
});

test('a ticket-completing route outranks a station with lower net points', () => {
  const view = fixture();
  view.map_id = 'europe';
  view.claimed['paris--wien'] = 'beatrice';
  view.players[1].routes = ['paris--wien'];
  view.legal_actions.push('build_station');
  view.station_cities = ['Paris', 'Wien'];
  const result = hint(view);
  const station = result.items.find(item => item.action.type === 'build_station');
  assert.equal(result.items[0].action.type, 'claim_route');
  assert.ok(result.items[0].score > station.score);
  assert.match(station.reasons.join(' '), /net \+8/);
});

test('station borrowing uses one consistent route rather than borrowing both branches', () => {
  const view = fixture();
  view.map_id = 'europe';
  view.cities = { London: {}, Amsterdam: {}, Dieppe: {}, Berlin: {}, Wien: {} };
  view.routes = {
    'london--amsterdam': { a: 'London', b: 'Amsterdam', color: 'gray', length: 2 },
    'london--dieppe': { a: 'London', b: 'Dieppe', color: 'gray', length: 2 },
    'amsterdam--berlin': { a: 'Amsterdam', b: 'Berlin', color: 'blue', length: 2 },
    'dieppe--wien': { a: 'Dieppe', b: 'Wien', color: 'green', length: 2 },
    'berlin--wien': { a: 'Berlin', b: 'Wien', color: 'red', length: 1 },
  };
  view.destinations = { 'london--berlin': { a: 'London', b: 'Berlin', points: 5 }, 'london--wien': { a: 'London', b: 'Wien', points: 10 } };
  view.players[0].routes = ['amsterdam--berlin', 'dieppe--wien'];
  view.players[0].stations = ['London'];
  view.players[0].tickets = ['london--berlin', 'london--wien'];
  view.claimed = { 'london--amsterdam': 'beatrice', 'london--dieppe': 'beatrice', 'amsterdam--berlin': 'alex', 'dieppe--wien': 'alex' };
  view.station_links = { London: 'london--dieppe' };
  view.claimable = ['berlin--wien'];
  const claim = hint(view).items.find(item => item.action.type === 'claim_route');
  assert.match(claim.reasons.join(' '), /improves ticket scoring by 10/);
});

test('endgame hints favor immediate points and warn against risky ticket draws', () => {
  const view = fixture();
  view.last_round = true;
  const result = hint(view);
  assert.equal(result.items[0].action.type, 'claim_route');
  assert.match(result.notes.join(' '), /one action left/);
  assert.match(result.items.find(item => item.action.type === 'draw_tickets').reasons.join(' '), /high-risk fallback/);
});

test('spending the final trains warns about triggering the last round', () => {
  const view = fixture();
  view.players[0].trains = 3;
  assert.match(hint(view).items.find(item => item.action.type === 'claim_route').reasons.join(' '), /triggers the final round/);
});

test('Chinese advice and English advice use the same ranked actions', () => {
  const view = fixture();
  assert.match(hint(view, 'zh').summary, /轮到你/);
  assert.deepEqual(hint(view, 'en').items.map(item => item.action), hint(view, 'zh').items.map(item => item.action));
});

test('pass-only positions explain why passing is required', () => {
  const view = fixture();
  view.legal_actions = ['pass'];
  const result = hint(view);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].action.type, 'pass');
  assert.match(result.items[0].reasons.join(' '), /Nothing else is legal/);
});
