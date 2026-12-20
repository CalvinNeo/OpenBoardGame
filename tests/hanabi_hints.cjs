"use strict";
// Unit checks for the Hanabi Hint ranking (static/games/hanabi_hints.js).
//
//   node tests/hanabi_hints.cjs
const assert = require("assert");
const { build, classify } = require("../static/games/hanabi_hints.js");

const COLORS = ["red", "yellow", "green", "blue", "white"];

function emptyDiscardStats() {
  const stats = {};
  COLORS.forEach((color) => {
    stats[color] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  });
  return stats;
}

function ownCard(extra) {
  return Object.assign({ index: 0, color: null, rank: null, hidden: true, known_color: null, known_rank: null, not_colors: [], not_ranks: [] }, extra);
}

function visibleCard(color, rank, extra) {
  return Object.assign({ index: 0, color: color, rank: rank, hidden: false, known_color: null, known_rank: null, not_colors: [], not_ranks: [] }, extra);
}

function known(color, rank) {
  return { known_color: color, known_rank: rank, not_colors: COLORS.filter((c) => c !== color), not_ranks: [1, 2, 3, 4, 5].filter((r) => r !== rank) };
}

function makeView(extra) {
  return Object.assign({
    game_id: "hanabi",
    you: "p0",
    phase: "playing",
    current_turn: "p0",
    players: [
      { player_id: "p0", name: "Alex", seat: 0, is_bot: false, hand: [ownCard({ index: 0 }), ownCard({ index: 1 })], hand_count: 2 },
      { player_id: "p1", name: "River", seat: 1, is_bot: false, hand: [visibleCard("red", 1, { index: 0 }), visibleCard("blue", 4, { index: 1 }), visibleCard("green", 3, { index: 2 })], hand_count: 3 }
    ],
    clue_tokens: 5,
    max_clue_tokens: 8,
    fuse_tokens: 2,
    max_fuse_tokens: 3,
    deck_count: 30,
    tableau: { red: 0, yellow: 0, green: 0, blue: 0, white: 0 },
    discard_pile: [],
    discard_stats: emptyDiscardStats(),
    final_rounds_remaining: null,
    score: 0,
    score_standard: 0,
    score_display: "0 Points",
    end_reason: null,
    legal_actions: ["play", "give_clue", "discard"],
    game_over: false
  }, extra);
}

let failed = 0;
function check(name, run) {
  try {
    run();
    console.log("PASS " + name);
  } catch (error) {
    failed += 1;
    console.log("FAIL " + name + " · " + error.message);
  }
}

check("a missing view asks the player to ready up", () => {
  const advice = build(null, {}, "en");
  assert.match(advice.summary, /not started/);
  assert.strictEqual(advice.items.length, 1);
  assert.ok(advice.caveat.length > 0);
});

check("spectators get no actions", () => {
  const view = makeView({ you: "visitor", current_turn: "p1" });
  const advice = build(view, {}, "en");
  assert.match(advice.summary, /spectating/i);
  assert.ok(advice.items.every((item) => item.action === null));
});

check("waiting explains what to plan", () => {
  const advice = build(makeView({ current_turn: "p1" }), {}, "en");
  assert.match(advice.summary, /Waiting for River/);
  assert.match(advice.items[0].reason, /Next up/);
  assert.ok(advice.items.every((item) => item.action === null));
});

check("a confirmed playable card ranks first", () => {
  const view = makeView();
  view.tableau.red = 0;
  view.players[0].hand[0] = ownCard(Object.assign({ index: 0 }, known("red", 1)));
  const advice = build(view, {}, "en");
  assert.match(advice.items[0].title, /Play card #1/);
  assert.deepStrictEqual(advice.items[0].action, { type: "play", card_index: 0 });
  assert.match(advice.items[0].reason, /safe point/);
});

check("a clue that unlocks a teammate's safe play ranks first", () => {
  const advice = build(makeView(), {}, "en");
  const top = advice.items[0];
  assert.strictEqual(top.action.type, "give_clue");
  assert.strictEqual(top.action.target_player_id, "p1");
  assert.strictEqual(top.action.clue_type, "rank");
  assert.strictEqual(top.action.value, 1);
  assert.match(top.reason, /card #1 is Red/);
});

check("a dead card is the discard to make", () => {
  const view = makeView();
  view.tableau.red = 3;
  view.players[0].hand[0] = ownCard(Object.assign({ index: 0 }, known("red", 2)));
  // River already knows everything, so no clue adds information.
  view.players[1].hand = [visibleCard("red", 1, Object.assign({ index: 0 }, known("red", 1))), visibleCard("blue", 4, Object.assign({ index: 1 }, known("blue", 4)))];
  const advice = build(view, {}, "en");
  assert.match(advice.items[0].title, /Discard card #1/);
  assert.match(advice.items[0].reason, /can no longer help/);
  assert.deepStrictEqual(advice.items[0].action, { type: "discard", card_index: 0 });
});

check("a card whose every possible identity is gone counts as dead", () => {
  const view = makeView();
  const card = ownCard(Object.assign({ index: 0 }, known("red", 1)));
  view.players[0].hand[0] = card;
  assert.strictEqual(classify(view, card, "p0").dead, false);
  view.discard_stats.red[1] = 3;
  assert.strictEqual(classify(view, card, "p0").dead, true);
});

check("full clue tokens remove every discard suggestion", () => {
  const view = makeView({ clue_tokens: 8 });
  const advice = build(view, {}, "en");
  assert.ok(advice.items.every((item) => item.action.type !== "discard"));
});

check("no clue tokens remove every clue suggestion and favor discarding", () => {
  const view = makeView({ clue_tokens: 0 });
  const advice = build(view, {}, "en");
  assert.ok(advice.items.every((item) => item.action.type !== "give_clue"));
  assert.strictEqual(advice.items[0].action.type, "discard");
});

check("a finished game points at the revealed hands", () => {
  const view = makeView({ game_over: true, score_standard: 18, end_reason: "deck_exhausted" });
  const advice = build(view, {}, "en");
  assert.match(advice.summary, /18\/25/);
  assert.match(advice.items[0].title, /revealed hands/);
});

check("both languages are complete and different", () => {
  const en = build(makeView(), {}, "en");
  const zh = build(makeView(), {}, "zh");
  assert.match(en.summary, /Your turn\. Clues/);
  assert.match(zh.summary, /轮到你/);
  assert.strictEqual(en.items.length, zh.items.length);
  assert.notStrictEqual(en.items[0].title, zh.items[0].title);
  assert.ok(zh.items.every((item) => item.title.length > 0 && item.reason.length > 0));
});

check("ranking is stable and never returns more than three items", () => {
  const first = build(makeView(), {}, "en");
  const second = build(makeView(), {}, "en");
  assert.deepStrictEqual(first.items, second.items);
  assert.ok(first.items.length <= 3);
});

if (failed) {
  console.error(failed + " check(s) failed");
  process.exitCode = 1;
} else {
  console.log("All Hanabi hint checks passed");
}
