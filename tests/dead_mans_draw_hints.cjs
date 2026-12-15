const assert = require("node:assert/strict");
const { build, deckCards, cardOf } = require("../static/games/dead_mans_draw_hints.js");
const catalog = require("../game/assets/dead_mans_draw/cards.json");

const SUITS = catalog.suits.map((suit) => suit.id);
const ALL_IDS = catalog.cards.map((card) => card.id);
const cardId = (suit, value) => SUITS.indexOf(suit) * 6 + (value - (suit === "mermaid" ? 4 : 2));
const NAMES = { alice: "Alice", bob: "Bob", carol: "Carol" };

function makeView(spec) {
  const deck = spec.deck || [];
  const river = spec.river || [];
  const mapOptions = spec.map_options || [];
  const banks = spec.banks || {};
  const known = new Set([...deck, ...river.map((entry) => entry.card), ...mapOptions]);
  Object.values(banks).forEach((bank) => Object.values(bank).forEach((stack) => stack.forEach((id) => known.add(id))));
  const deckSuits = {};
  deck.forEach((id) => {
    const suit = catalog.cards[id].suit;
    deckSuits[suit] = (deckSuits[suit] || 0) + 1;
  });
  const players = Object.keys(NAMES).map((id, index) => {
    const bank = banks[id] || {};
    const score = Object.values(bank).reduce((total, stack) => total + (stack.length ? catalog.cards[stack[0]].value : 0), 0);
    return {
      player_id: id,
      name: NAMES[id],
      seat: index,
      is_bot: false,
      bank,
      score: spec.scores && spec.scores[id] !== undefined ? spec.scores[id] : score,
      cards: Object.values(bank).reduce((total, stack) => total + stack.length, 0),
      ready: false
    };
  });
  return Object.assign({
    game_id: "dead_mans_draw",
    phase: "decide",
    step: 4,
    turn: 3,
    active_player: "alice",
    you: "alice",
    legal_actions: ["draw", "bank"],
    options: { draw: true, bank: true },
    deck_count: deck.length,
    deck_suits: deckSuits,
    discard: ALL_IDS.filter((id) => !known.has(id)),
    river,
    kraken_needed: 0,
    map_options: mapOptions,
    oracle_pending: false,
    oracle_card: null,
    ready: [],
    winners: [],
    game_over: false,
    summary: null,
    log: [],
    catalog: { suits: catalog.suits },
    players
  }, spec);
}

let checked = 0;
function test(name, run) {
  run();
  checked += 1;
}

test("lobby explains how to start without suggesting an action", () => {
  const advice = build(null);
  assert.match(advice.summary, /not started/);
  assert.equal(advice.items[0].action, null);
  assert.match(advice.items[0].reason, /2-4 players/);
});

test("card mapping follows the catalog layout", () => {
  const sample = makeView({});
  catalog.cards.forEach((card) => {
    const mapped = cardOf(sample, card.id);
    assert.equal(mapped.suit, card.suit);
    assert.equal(mapped.value, card.value);
  });
});

test("public counting reproduces the server draw pile composition", () => {
  const deck = [cardId("anchor", 2), cardId("cannon", 3), cardId("sword", 4)];
  const sample = makeView({
    deck,
    river: [{ card: cardId("mermaid", 6), protected: false }],
    banks: { alice: { anchor: [cardId("anchor", 5)] }, bob: { map: [cardId("map", 4)] } }
  });
  assert.deepEqual(sample.deck_suits, { anchor: 1, cannon: 1, sword: 1 });
  assert.deepEqual(deckCards(sample).map((card) => card.id).sort((left, right) => left - right), deck);
});

test("decide ranks bank above a risky flip and explains the odds", () => {
  const sample = makeView({
    deck: [cardId("anchor", 2), cardId("anchor", 3), cardId("anchor", 4), cardId("cannon", 2)],
    river: [{ card: cardId("anchor", 6), protected: false }]
  });
  const advice = build(sample);
  assert.equal(advice.items[0].action.type, "bank");
  assert.match(advice.items[1].reason, /busts 75% of the time/);
  assert.ok(advice.items[0].score >= advice.items[1].score);
  assert.match(advice.summary, /safer line/);
});

test("decide prefers a flip when the draw pile is safe", () => {
  const sample = makeView({
    deck: ALL_IDS.filter((id) => catalog.cards[id].suit === "mermaid"),
    river: [{ card: cardId("anchor", 2), protected: false }]
  });
  const advice = build(sample);
  assert.equal(advice.items[0].action.type, "draw");
  assert.match(advice.items[0].reason, /busts 0% of the time/);
  assert.match(advice.summary, /better line/);
});

test("kraken pending removes the bank option", () => {
  const sample = makeView({
    kraken_needed: 2,
    legal_actions: ["draw"],
    options: { draw: true, bank: false },
    deck: [cardId("anchor", 2)],
    river: [{ card: cardId("kraken", 5), protected: false }]
  });
  const advice = build(sample);
  assert.equal(advice.items.length, 1);
  assert.equal(advice.items[0].action.type, "draw");
  assert.match(advice.items[0].reason, /Kraken still forces 2 more/);
});

test("oracle advice uses the peeked card and never leaks it to others", () => {
  const safe = makeView({
    phase: "oracle",
    legal_actions: ["oracle_play", "oracle_bank"],
    options: { play: true, bank: true },
    oracle_pending: true,
    oracle_card: cardId("anchor", 5),
    deck: [cardId("anchor", 5)],
    river: [{ card: cardId("mermaid", 6), protected: false }]
  });
  assert.equal(build(safe).items[0].action.type, "oracle_play");
  const busting = makeView({
    phase: "oracle",
    legal_actions: ["oracle_play", "oracle_bank"],
    options: { play: true, bank: true },
    oracle_pending: true,
    oracle_card: cardId("mermaid", 8),
    deck: [cardId("mermaid", 8)],
    river: [{ card: cardId("mermaid", 6), protected: false }]
  });
  assert.equal(build(busting).items[0].action.type, "oracle_bank");
  const spectator = makeView({
    phase: "oracle",
    you: "bob",
    active_player: "alice",
    legal_actions: [],
    options: {},
    oracle_pending: true,
    oracle_card: 999,
    deck: [cardId("anchor", 5)],
    river: [{ card: cardId("mermaid", 6), protected: false }]
  });
  assert.doesNotMatch(JSON.stringify(build(spectator)), /999/);
  assert.match(build(spectator).summary, /Waiting for Alice/);
});

test("map recommends the safe card and ranks the busting one last", () => {
  const sample = makeView({
    phase: "map",
    legal_actions: ["map_pick"],
    options: { cards: [cardId("anchor", 3), cardId("mermaid", 5)] },
    map_options: [cardId("anchor", 3), cardId("mermaid", 5)],
    river: [{ card: cardId("map", 4), protected: false }, { card: cardId("anchor", 2), protected: false }]
  });
  const advice = build(sample);
  assert.equal(advice.items[0].action.card, cardId("mermaid", 5));
  assert.equal(advice.items[1].action.card, cardId("anchor", 3));
  assert.match(advice.items[1].reason, /busts/);
});

test("hook, sword and cannon recommend a legal target", () => {
  const hook = makeView({
    phase: "hook",
    legal_actions: ["hook_pick"],
    options: { suits: ["sword", "anchor"] },
    river: [{ card: cardId("hook", 4), protected: false }],
    banks: { alice: { sword: [cardId("sword", 6)], anchor: [cardId("anchor", 2)] } }
  });
  assert.equal(build(hook).items[0].action.suit, "sword");

  const sword = makeView({
    phase: "sword",
    legal_actions: ["sword_pick"],
    options: { targets: [{ target: "bob", suit: "mermaid" }, { target: "carol", suit: "anchor" }] },
    river: [{ card: cardId("sword", 4), protected: false }],
    banks: { bob: { mermaid: [cardId("mermaid", 9)] }, carol: { anchor: [cardId("anchor", 3)] } }
  });
  const swordAdvice = build(sword);
  assert.equal(swordAdvice.items[0].action.target, "bob");
  assert.equal(swordAdvice.items[0].action.suit, "mermaid");

  const cannon = makeView({
    phase: "cannon",
    legal_actions: ["cannon_pick"],
    options: { targets: [{ target: "bob", suit: "mermaid" }, { target: "carol", suit: "anchor" }] },
    river: [{ card: cardId("cannon", 4), protected: false }],
    banks: { bob: { mermaid: [cardId("mermaid", 9)] }, carol: { anchor: [cardId("anchor", 3)] } },
    scores: { bob: 20, carol: 8 }
  });
  const cannonAdvice = build(cannon);
  assert.equal(cannonAdvice.items[0].action.target, "bob");
  assert.match(cannonAdvice.items[0].reason, /lead the table/);
});

test("bust notice asks for an acknowledgement and never acts for the buster", () => {
  const notice = {
    id: 3, player: "alice", card: cardId("mermaid", 9), source: "deck", river: [cardId("mermaid", 6)],
    duplicate: cardId("mermaid", 6), kept: [], lost: [cardId("mermaid", 6), cardId("mermaid", 9)],
    acks: [], acked: false, is_buster: true
  };
  const mine = makeView({ bust_notice: notice, legal_actions: ["ack_bust"], options: {} });
  const advice = build(mine);
  assert.equal(advice.items[0].action.type, "ack_bust");
  assert.match(advice.items[0].reason, /closes only after you acknowledge/);
  const other = makeView({ you: "bob", bust_notice: Object.assign({}, notice, { is_buster: false }), legal_actions: ["ack_bust"], options: {} });
  assert.match(build(other).items[0].reason, /Alice must acknowledge first/);
  const acked = makeView({ bust_notice: Object.assign({}, notice, { acks: ["alice"], acked: true }), legal_actions: [], options: {} });
  assert.equal(build(acked).items[0].action, null);
  assert.match(build(acked).items[0].reason, /three seconds/);
});

test("final review, game over, waiting and in-flight states", () => {
  const review = makeView({ phase: "final_review", legal_actions: ["confirm_end"], options: {}, ready: [] });
  assert.equal(build(review).items[0].action.type, "confirm_end");
  const confirmed = makeView({ phase: "final_review", legal_actions: [], options: {}, ready: ["alice"] });
  assert.equal(build(confirmed).items[0].action, null);
  const over = makeView({ game_over: true, phase: "game_over", legal_actions: [], options: {} });
  assert.match(build(over).summary, /game is over/);
  const waiting = makeView({ active_player: "bob", legal_actions: [], options: {}, river: [{ card: cardId("anchor", 2), protected: false }] });
  assert.match(build(waiting).summary, /Waiting for Bob/);
  const inFlight = build(makeView({}), { inFlight: true });
  assert.match(inFlight.summary, /being sent/);
  assert.equal(inFlight.items[0].action, null);
});

test("hints are deterministic and never mutate the view", () => {
  const sample = makeView({
    deck: [cardId("anchor", 2), cardId("cannon", 3)],
    river: [{ card: cardId("anchor", 6), protected: false }],
    banks: { alice: { cannon: [cardId("cannon", 4)] } }
  });
  const before = JSON.parse(JSON.stringify(sample));
  const advice = build(sample);
  assert.deepEqual(sample, before);
  assert.deepEqual(build(sample), advice);
});

test("every hint is complete in Chinese and English", () => {
  const sample = makeView({
    deck: [cardId("anchor", 2), cardId("cannon", 3)],
    river: [{ card: cardId("anchor", 6), protected: false }],
    banks: { alice: { cannon: [cardId("cannon", 4)] } }
  });
  const english = build(sample, {}, "en");
  const chinese = build(sample, {}, "zh");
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
  // Card names follow the catalog in both languages.
  const peek = makeView({
    phase: "oracle",
    legal_actions: ["oracle_play", "oracle_bank"],
    options: { play: true, bank: true },
    oracle_pending: true,
    oracle_card: cardId("anchor", 5),
    deck: [cardId("anchor", 5)],
    river: [{ card: cardId("mermaid", 6), protected: false }]
  });
  assert.match(build(peek, {}, "en").items[0].title, /Anchor 5/);
  assert.match(build(peek, {}, "zh").items[0].title, /船锚 5/);
});

console.log("Dead Man's Draw Hint: " + checked + " tests passed.");
