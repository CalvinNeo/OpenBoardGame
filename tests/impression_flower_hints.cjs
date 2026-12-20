const assert = require("node:assert/strict");
const { build } = require("../static/games/impression_flower_hints.js");

const PLAYERS = [
  { player_id: "alice", name: "Alice", seat: 0, ready: false },
  { player_id: "bob", name: "Bob", seat: 1, ready: false },
  { player_id: "carol", name: "Carol", seat: 2, ready: false }
];

function makeView(spec) {
  return Object.assign({
    game_id: "impression_flower",
    phase: "draw",
    round: 2,
    rounds_per_guesser: 3,
    you: "alice",
    guesser_id: "bob",
    guesser_name: "Bob",
    legal_actions: [],
    players: PLAYERS.map((player) => Object.assign({}, player)),
    config: { score_mode: "round", allow_review_votes: false },
    prompt_word: null,
    stamps_this_round: 4,
    word_bank: [],
    drawings: [],
    round_ready: [],
    final_ready: [],
    score_breakdown: [],
    game_over: false
  }, spec);
}

let checked = 0;
function test(name, run) {
  run();
  checked += 1;
}

test("lobby explains how to start", () => {
  const advice = build(null);
  assert.match(advice.summary, /not started/);
  assert.match(advice.items[0].title, /Room Control/);
  assert.match(advice.items[0].reason, /3–6 players/);
});

test("setter is told to lead with the outline of their own word", () => {
  const view = makeView({
    legal_actions: ["submit_drawing"],
    prompt_word: "Lighthouse",
    word_bank: ["Lighthouse", "Volcano", "Windmill", "Compass"]
  });
  const advice = build(view, { stampsLeft: 3, stampsMax: 4 });
  assert.match(advice.summary, /Lighthouse/);
  assert.match(advice.items[0].title, /Lighthouse/);
  assert.match(advice.items[0].reason, /2 point\(s\)/);
  assert.ok(advice.items.some((entry) => /Mask/.test(entry.title)));
  // Another setter's word must never surface in a hint.
  const text = JSON.stringify(advice);
  ["Volcano", "Windmill", "Compass"].forEach((word) => assert.doesNotMatch(text, new RegExp(word)));
});

test("setter with no stamps left is told to submit", () => {
  const advice = build(
    makeView({ legal_actions: ["submit_drawing"], prompt_word: "Anchor" }),
    { stampsLeft: 0, stampsMax: 3 }
  );
  assert.match(advice.items[0].title, /Submit Drawing/);
});

test("setter on the last stamp gets a saving tip", () => {
  const advice = build(
    makeView({ legal_actions: ["submit_drawing"], prompt_word: "Anchor" }),
    { stampsLeft: 1, stampsMax: 3 }
  );
  assert.ok(advice.items.some((entry) => /last stamp/i.test(entry.title)));
});

test("guesser in the draw phase is told to watch the setters", () => {
  const advice = build(makeView({ you: "bob", guesser_id: "bob" }));
  assert.match(advice.summary, /guesser this round/);
  assert.match(advice.items[0].title, /shapes and colours/);
});

test("setter who already submitted is told to wait", () => {
  const advice = build(makeView({ legal_actions: [], prompt_word: "Anchor" }));
  assert.match(advice.summary, /submitted/);
  assert.match(advice.items[0].title, /Wait for the other setters/);
});

test("guesser in matching pairs the surest drawing first, then submits", () => {
  const drawings = [
    { drawing_id: 1, author_id: "alice" },
    { drawing_id: 2, author_id: "carol" }
  ];
  const base = makeView({
    phase: "guess",
    you: "bob",
    guesser_id: "bob",
    legal_actions: ["submit_matches"],
    drawings,
    word_bank: ["Anchor", "Volcano", "Windmill", "Compass"]
  });
  const opening = build(base, { matches: { 1: "Anchor" } });
  assert.match(opening.items[0].title, /surest about first/);
  assert.match(opening.items[0].reason, /1 drawing\(s\) still need a word/);
  const decoyItem = opening.items.find((entry) => /decoys/i.test(entry.title));
  assert.ok(decoyItem);
  assert.match(decoyItem.reason, /2 words must stay unused/);

  const done = build(base, { matches: { 1: "Anchor", 2: "Volcano" } });
  assert.match(done.items[0].title, /Submit Matches/);
  assert.match(done.summary, /2\/2/);
});

test("setter in matching watches the guesser and counts the decoys", () => {
  const advice = build(makeView({
    phase: "guess",
    you: "alice",
    legal_actions: [],
    drawings: [{ drawing_id: 1, author_id: "alice" }, { drawing_id: 2, author_id: "carol" }],
    word_bank: ["Anchor", "Volcano", "Windmill", "Compass"]
  }));
  assert.match(advice.items[0].title, /Watch Bob match/);
  assert.match(advice.items[1].reason, /2 words must stay unused/);
});

test("round end asks for Next Round, votes and a careful End Game", () => {
  const view = makeView({
    phase: "round_end",
    legal_actions: ["continue_game", "end_game", "review_vote"],
    round_ready: [],
    config: { score_mode: "round", allow_review_votes: true }
  });
  const advice = build(view);
  assert.match(advice.items[0].title, /Next Round/);
  assert.ok(advice.items.some((entry) => /👍|Down|Up/.test(entry.title) || /vote/i.test(entry.title)));
  assert.ok(advice.items.some((entry) => /End Game/.test(entry.title)));
  assert.ok(advice.items[0].score > advice.items[advice.items.length - 1].score);
});

test("round end after confirming tells the player to wait", () => {
  const advice = build(makeView({
    phase: "round_end",
    legal_actions: ["end_game"],
    round_ready: ["alice"]
  }));
  assert.match(advice.items[0].title, /Wait for the others/);
  assert.match(advice.items[0].reason, /2 player\(s\) still to go/);
});

test("final review asks for Confirm Results, then Play Again", () => {
  const review = makeView({
    phase: "final_review",
    legal_actions: ["confirm_end"],
    final_ready: ["bob"],
    score_breakdown: [{ player_id: "bob", name: "Bob", total: 7 }]
  });
  const ask = build(review);
  assert.match(ask.items[0].title, /Confirm Results/);
  assert.match(ask.items[0].reason, /2 player\(s\) still have to confirm/);
  assert.match(ask.summary, /Bob leads with 7/);
  assert.doesNotMatch(JSON.stringify(ask), /Memories|📜/);

  const waiting = build(Object.assign({}, review, { legal_actions: [], final_ready: ["alice", "bob"] }));
  assert.match(waiting.items[0].title, /Wait for the others/);

  const over = build(Object.assign({}, review, { phase: "game_over", game_over: true, legal_actions: [] }));
  assert.match(over.items[0].title, /Play Again/);
});

test("hints are deterministic, ranked, capped and never mutate the view", () => {
  const view = makeView({
    legal_actions: ["submit_drawing"],
    prompt_word: "Lighthouse",
    config: { score_mode: "fixed", score_per_correct: 3, allow_review_votes: true }
  });
  const before = JSON.parse(JSON.stringify(view));
  const first = build(view, { stampsLeft: 2, stampsMax: 4 });
  assert.deepEqual(view, before);
  assert.deepEqual(build(view, { stampsLeft: 2, stampsMax: 4 }), first);
  assert.ok(first.items.length >= 1 && first.items.length <= 4);
  first.items.forEach((entry, index) => {
    if (index > 0) assert.ok(first.items[index - 1].score >= entry.score);
  });
  assert.match(first.items[0].reason, /3 point\(s\)/);
});

test("every hint is complete in Chinese and English", () => {
  const samples = [
    null,
    makeView({ legal_actions: ["submit_drawing"], prompt_word: "Anchor" }),
    makeView({ phase: "guess", you: "bob", guesser_id: "bob", legal_actions: ["submit_matches"], drawings: [{ drawing_id: 1 }], word_bank: ["A", "B", "C"] }),
    makeView({ phase: "round_end", legal_actions: ["continue_game", "end_game"] }),
    makeView({ phase: "final_review", legal_actions: ["confirm_end"] })
  ];
  samples.forEach((sample) => {
    const english = build(sample, { stampsLeft: 2, stampsMax: 3 }, "en");
    const chinese = build(sample, { stampsLeft: 2, stampsMax: 3 }, "zh");
    [english, chinese].forEach((advice) => {
      assert.ok(advice.summary.length > 3);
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
  });
});

console.log("Impression Flower Hint: " + checked + " tests passed.");
