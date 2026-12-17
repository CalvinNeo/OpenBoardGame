"use strict";
// Unit checks for the Hanamikoji Hint ranking (static/games/hanamikoji_hints.js).
//
//   node tests/hanamikoji_hints.cjs
const assert = require("assert");
const { build, multiset, pairSplits } = require("../static/games/hanamikoji_hints.js");

const GEISHAS = [
  { id: "flute", charm: 2, color: "#7b5ea7", en: "Flute", zh: "笛" },
  { id: "fan", charm: 2, color: "#c8453c", en: "Fan", zh: "扇子" },
  { id: "scroll", charm: 2, color: "#b8860b", en: "Scroll", zh: "卷轴" },
  { id: "strings", charm: 3, color: "#d9772b", en: "Strings", zh: "琴" },
  { id: "umbrella", charm: 3, color: "#3b74b8", en: "Umbrella", zh: "伞" },
  { id: "tea", charm: 4, color: "#4f8a5b", en: "Tea", zh: "茶碗" },
  { id: "flowers", charm: 5, color: "#d0609a", en: "Flowers", zh: "花" },
];
const EMPTY_TABLE = { flute: 0, fan: 0, scroll: 0, strings: 0, umbrella: 0, tea: 0, flowers: 0 };

function player(id, name, seat, extra) {
  return Object.assign({
    player_id: id, name, seat, is_bot: seat === 1, is_you: seat === 0,
    hand_count: 5, table: Object.assign({}, EMPTY_TABLE), has_secret: false, tradeoff_count: 0,
    actions_used: { secret: false, tradeoff: false, gift: false, competition: false },
    ready: false, geishas: 0, charm: 0,
  }, extra);
}

function makeView(extra) {
  return Object.assign({
    game_id: "hanamikoji", you: "a", revision: 3, phase: "action", round: 1, turn: 3, turns_total: 8,
    start_player: "a", active_player: "a", geishas: GEISHAS,
    players: [
      player("a", "Ann", 0, { hand_count: 5, table: Object.assign({}, EMPTY_TABLE, { flute: 1 }) }),
      player("b", "Bot", 1, { hand_count: 4, table: Object.assign({}, EMPTY_TABLE, { flute: 1 }), has_secret: true, tradeoff_count: 2 }),
    ],
    favor: { flute: null, fan: "b", scroll: null, strings: null, umbrella: null, tea: null, flowers: null },
    deck_count: 4,
    hand: [
      { id: "c1", kind: "flowers" }, { id: "c2", kind: "flowers" }, { id: "c3", kind: "tea" },
      { id: "c4", kind: "umbrella" }, { id: "c5", kind: "fan" },
    ],
    secret: null, tradeoff: [], drawn_card_id: "c5", pending: null, last_result: null, log: [], ready: [],
    winner: null, win_reason: null, game_over: false,
    legal_actions: ["act"], available_actions: ["secret", "tradeoff", "gift", "competition"],
  }, extra);
}

const results = [];
function check(name, run) {
  try {
    run();
    results.push({ name, ok: true });
    console.log("PASS " + name);
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
    console.log("FAIL " + name + " · " + error.message);
  }
}

check("multiset combinations are unique and sorted", () => {
  assert.deepStrictEqual(multiset([1, 1, 2], 2), [[1, 1], [1, 2]]);
  assert.deepStrictEqual(multiset([3, 1], 2), [[1, 3]]);
  assert.strictEqual(multiset([0, 0, 0, 1, 2], 3).length, 4);
});

check("pair splits cover every partition without duplicates", () => {
  assert.strictEqual(pairSplits([0, 1, 2, 3]).length, 3);
  assert.strictEqual(pairSplits([2, 2, 2, 2]).length, 1);
  assert.deepStrictEqual(pairSplits([0, 0, 1, 1]), [[[0, 0], [1, 1]], [[0, 1], [0, 1]]]);
});

check("a missing view asks the player to ready up", () => {
  const advice = build(null, {}, "en");
  assert.match(advice.summary, /not started/);
  assert.strictEqual(advice.items.length, 1);
  assert.ok(advice.caveat.length > 0);
});

check("spectators get no actions", () => {
  const view = makeView({ you: "spectator", legal_actions: [], available_actions: [] });
  const advice = build(view, {}, "en");
  assert.match(advice.summary, /spectating/i);
});

check("my turn ranks at most three playable actions", () => {
  const advice = build(makeView(), {}, "en");
  assert.ok(advice.items.length >= 1 && advice.items.length <= 3, "items " + advice.items.length);
  const needs = { secret: 1, tradeoff: 2, gift: 3, competition: 4 };
  advice.items.forEach((item) => {
    assert.strictEqual(item.action.type, "act");
    assert.strictEqual(item.action.cards.length, needs[item.action.action]);
    assert.strictEqual(new Set(item.action.cards).size, item.action.cards.length);
    assert.ok(item.action.cards.every((id) => ["c1", "c2", "c3", "c4", "c5"].includes(id)));
    if (item.action.action === "competition") {
      assert.strictEqual(item.action.groups.length, 2);
      assert.deepStrictEqual(item.action.groups.flat().sort(), item.action.cards.slice().sort());
    }
    assert.ok(item.title.length > 0 && item.reason.length > 0);
  });
  for (let index = 1; index < advice.items.length; index++) {
    assert.ok(advice.items[index - 1].score >= advice.items[index].score, "items are sorted by score");
  }
});

check("the best move secures the 5-charm geisha with a flower card", () => {
  const advice = build(makeView(), {}, "en");
  const top = advice.items[0];
  assert.ok(top.action.cards.includes("c1") || top.action.cards.includes("c2"), JSON.stringify(top.action));
  assert.match(top.reason, /Flowers becomes 1 for you and 0 for Bot/);
  assert.match(top.reason, /You win the favor of Flowers \(5 charm\)/);
  assert.ok(new Set(advice.items.map((item) => item.action.action)).size >= 2, "the list compares different actions");
});

check("the hint uses the official Chinese action names", () => {
  const advice = build(makeView(), {}, "zh");
  const text = advice.summary + advice.items.map((item) => item.title + item.reason).join(" ");
  assert.ok(/密约|取舍|赠予|竞争/.test(text), text);
  assert.ok(!/密谈|交易|赠礼/.test(text), text);
  assert.ok(advice.items.every((item) => item.reason.length <= 120), "reasons stay short");
});

check("the ranking is identical in both languages", () => {
  const zh = build(makeView(), {}, "zh");
  const en = build(makeView(), {}, "en");
  assert.deepStrictEqual(zh.items.map((item) => item.action), en.items.map((item) => item.action));
  assert.ok(zh.items.every((item) => /[一-鿿]/.test(item.reason)));
  assert.ok(en.items.every((item) => !/[一-鿿]/.test(item.reason)));
});

check("a selection narrows the ranking to those cards", () => {
  const advice = build(makeView(), { selected: ["c3", "c4", "c5"] }, "en");
  assert.ok(advice.items.length >= 1);
  advice.items.forEach((item) => {
    assert.deepStrictEqual(item.action.cards.slice().sort(), ["c3", "c4", "c5"]);
  });
  assert.match(advice.summary, /selected/);
});

check("an unusable selection explains itself", () => {
  const advice = build(makeView({ available_actions: ["gift"] }), { selected: ["c1"] }, "en");
  assert.strictEqual(advice.items.length, 1);
  assert.strictEqual(advice.items[0].action, null);
});

check("the chooser is told to take the card that wins the most", () => {
  const view = makeView({
    phase: "choose", active_player: "b", legal_actions: ["choose"], available_actions: [],
    pending: { type: "gift", actor: "b", chooser: "a", cards: [{ id: "o1", kind: "flowers" }, { id: "o2", kind: "flute" }, { id: "o3", kind: "fan" }] },
  });
  const advice = build(view, {}, "en");
  assert.strictEqual(advice.items[0].action.type, "choose");
  assert.deepStrictEqual(advice.items[0].action.cards, ["o1"]);
  assert.match(advice.items[0].title, /Flowers/);
  assert.ok(advice.items.length <= 3);
});

check("the chooser ranks competition pairs", () => {
  const view = makeView({
    phase: "choose", active_player: "b", legal_actions: ["choose"], available_actions: [],
    pending: { type: "competition", actor: "b", chooser: "a", groups: [[{ id: "o1", kind: "tea" }, { id: "o2", kind: "tea" }], [{ id: "o3", kind: "flute" }, { id: "o4", kind: "fan" }]] },
  });
  const advice = build(view, {}, "en");
  assert.deepStrictEqual(advice.items[0].action.cards, ["o3", "o4"]);
  assert.match(advice.items[0].reason, /keeps Tea/);
});

check("waiting explains what to watch", () => {
  const view = makeView({ active_player: "b", legal_actions: [], available_actions: [] });
  const advice = build(view, {}, "en");
  assert.match(advice.summary, /Waiting for Bot/);
  assert.strictEqual(advice.items.length, 2);
});

check("round end and final review ask for the right confirmation", () => {
  const round = build(makeView({ phase: "round_end", legal_actions: ["continue"], available_actions: [] }), {}, "en");
  assert.strictEqual(round.items[1].action.type, "continue");
  const final = build(makeView({ phase: "final_review", legal_actions: ["confirm"], available_actions: [], winner: "a", win_reason: "charm" }), {}, "en");
  assert.strictEqual(final.items[1].action.type, "confirm");
  const waiting = build(makeView({ phase: "final_review", legal_actions: [], available_actions: [], ready: ["a"] }), {}, "en");
  assert.match(waiting.items[1].title, /Wait/);
});

check("game over points at Play Again", () => {
  const advice = build(makeView({ phase: "game_over", game_over: true, legal_actions: [], available_actions: [], winner: "b" }), {}, "en");
  assert.match(advice.items[0].title, /Play Again/);
  assert.match(advice.summary, /Bot won/);
});

check("an in-flight action asks the player to wait", () => {
  const advice = build(makeView(), { inFlight: true }, "en");
  assert.match(advice.summary, /sent/);
});

const failed = results.filter((entry) => !entry.ok);
console.log("\n" + (results.length - failed.length) + " passed, " + failed.length + " failed");
process.exit(failed.length ? 1 : 0);
