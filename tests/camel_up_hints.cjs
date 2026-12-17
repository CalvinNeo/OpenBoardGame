"use strict";
// Unit checks for the Camel Up Hint ranking (static/games/camel_up_hints.js).
//
//   node tests/camel_up_hints.cjs
const assert = require("assert");
const { build } = require("../static/games/camel_up_hints.js");

function makeView(extra) {
  return Object.assign({
    game_id: "camel_up",
    you: "a",
    revision: 4,
    stage: "playing",
    leg: 2,
    active_player: "a",
    legal_actions: ["bet_ticket", "spectator", "pyramid", "finish_bet"],
    legal_spaces: [4, 6, 8, 10, 12],
    ranking: ["blue", "red", "green", "yellow", "purple"],
    positions: {
      blue: { space: 6, height: 0 }, red: { space: 5, height: 0 }, green: { space: 4, height: 0 },
      yellow: { space: 3, height: 0 }, purple: { space: 2, height: 0 },
      black: { space: 13, height: 0 }, white: { space: 15, height: 0 },
    },
    ticket_stacks: {
      blue: [5, 3, 2, 2], red: [5, 3, 2, 2], green: [5, 3, 2, 2],
      yellow: [5, 3, 2, 2], purple: [5, 3, 2, 2],
    },
    pyramid_tickets: 3,
    dice_left: ["blue", "red", "grey"],
    my_cards: ["blue", "red", "green", "yellow", "purple"],
    game_over: false,
    players: [
      { player_id: "a", name: "Ann", is_you: true, is_bot: false, tickets: [], pyramid_tickets: 0 },
      { player_id: "b", name: "Bot 1", is_you: false, is_bot: true, tickets: [{ camel: "blue", value: 5 }], pyramid_tickets: 1 },
      { player_id: "c", name: "Bot 2", is_you: false, is_bot: true, tickets: [], pyramid_tickets: 0 },
    ],
  }, extra);
}

const results = [];
function check(name, run) {
  try {
    run();
    results.push({ name: name, ok: true });
    console.log("PASS " + name);
  } catch (error) {
    results.push({ name: name, ok: false, detail: error.message });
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
  const base = makeView({ you: "spectator", active_player: "a", legal_actions: [] });
  base.players = base.players.map((entry) => Object.assign({}, entry, { is_you: false }));
  const advice = build(base, {}, "en");
  assert.match(advice.summary, /spectating/i);
  assert.ok(advice.items.every((item) => item.action === null));
});

check("review stages ask for the right confirmation", () => {
  const leg = build(makeView({ stage: "leg_end", legal_actions: ["continue"] }), {}, "en");
  assert.match(leg.items[0].title, /Next Leg/);
  const final = build(makeView({ stage: "final_review", legal_actions: ["confirm_end"] }), {}, "en");
  assert.match(final.items[0].title + " " + final.items[0].reason, /Confirm results/);
});

check("a finished race points at the results", () => {
  const advice = build(makeView({ stage: "game_over", game_over: true, legal_actions: [] }), {}, "en");
  assert.match(advice.items[0].title, /final results/);
});

check("waiting explains what to watch", () => {
  const view = makeView({ active_player: "b", legal_actions: [] });
  const advice = build(view, {}, "en");
  assert.match(advice.summary, /Bot 1 is acting/);
  assert.strictEqual(advice.items.length, 2);
  assert.ok(advice.items.every((item) => item.action === null));
  assert.match(advice.items[0].reason, /Blue, Red/);
});

check("my turn ranks playable actions from best to worst", () => {
  const advice = build(makeView(), {}, "en");
  assert.ok(advice.items.length >= 3, "items " + advice.items.length);
  for (let index = 1; index < advice.items.length; index++) {
    assert.ok(advice.items[index - 1].score >= advice.items[index].score, "items are sorted by score");
  }
  const types = advice.items.map((item) => item.action && item.action.type);
  assert.ok(types.includes("bet_ticket") && types.includes("pyramid") && types.includes("spectator"), types.join(","));
  advice.items.forEach((item) => {
    assert.ok(item.title.length > 0 && item.reason.length > 20);
  });
});

check("the top advice is a value ticket on the leader", () => {
  const advice = build(makeView(), {}, "en");
  const ticket = advice.items.find((item) => item.action.type === "bet_ticket");
  assert.strictEqual(ticket.action.camel, "blue");
  assert.match(ticket.title, /5 leg ticket/);
  assert.match(ticket.reason, /Blue leads on space 6/);
  const pyramid = advice.items.find((item) => item.action.type === "pyramid");
  assert.match(pyramid.reason, /3 pyramid tickets left/);
});

check("an empty leader stack moves the ticket tip to the runner-up", () => {
  const view = makeView({ ticket_stacks: { blue: [], red: [3, 2, 2], green: [5, 3, 2, 2], yellow: [5, 3, 2, 2], purple: [5, 3, 2, 2] } });
  const advice = build(view, {}, "en");
  const ticket = advice.items.find((item) => item.action.type === "bet_ticket");
  assert.strictEqual(ticket.action.camel, "red");
  assert.match(ticket.reason, /No Blue tickets are left/);
});

check("the spectator tip names a legal space", () => {
  const advice = build(makeView(), {}, "en");
  const tile = advice.items.find((item) => item.action.type === "spectator");
  assert.ok([4, 6, 8, 10, 12].includes(tile.action.space));
  assert.ok(["cheer", "boo"].includes(tile.action.side));
});

check("actions that are not legal are left out", () => {
  const view = makeView({ legal_spaces: [], my_cards: [] });
  const advice = build(view, {}, "en");
  const types = advice.items.map((item) => item.action && item.action.type);
  assert.ok(!types.includes("spectator"), "no spectator advice without a legal space");
  assert.ok(!types.includes("finish_bet"), "no race bet advice without cards");
});

check("the ranking is identical in both languages", () => {
  const zh = build(makeView(), {}, "zh");
  const en = build(makeView(), {}, "en");
  assert.deepStrictEqual(zh.items.map((item) => item.action), en.items.map((item) => item.action));
  assert.ok(zh.items.every((item) => /[一-鿿]/.test(item.reason)));
  assert.ok(en.items.every((item) => !/[一-鿿]/.test(item.reason)));
  assert.ok(/[一-鿿]/.test(zh.summary) && !/[一-鿿]/.test(en.summary));
});

check("the last roll of the leg is called out", () => {
  const advice = build(makeView({ pyramid_tickets: 1, dice_left: ["grey"] }), {}, "en");
  const pyramid = advice.items.find((item) => item.action.type === "pyramid");
  assert.match(pyramid.reason, /last die of the leg/);
});

const failed = results.filter((entry) => !entry.ok);
console.log("\n" + (results.length - failed.length) + " passed, " + failed.length + " failed");
process.exit(failed.length ? 1 : 0);
