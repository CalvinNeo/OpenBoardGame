const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const hints = require('../static/games/flower_fields_hints.js');
const python = process.env.PYTHON || 'python3';
const fixtures = JSON.parse(execFileSync(python, ['-c', `
import copy, json
from unittest.mock import patch
from game.flower_fields import FlowerFieldsGame as Game, SIZE, _finish_season

members = [{"player_id": name, "name": name.capitalize(), "seat": index}
           for index, name in enumerate(("alice", "boris", "celia", "daria"))]
with patch("game.flower_fields.random.getrandbits", return_value=23):
    state = Game.init_game({}, members)
state["turn"] = 0
result = {"turn": Game.get_public_view(state, "alice")}
state["players"]["alice"]["reserve"] = 0
state["ring"] = [{"tile": "f01", "bees": 0}]
result["poor"] = Game.get_public_view(state, "alice")
state["players"]["alice"]["reserve"] = 5
state["stage"] = "place"
for tile in ("f12", "f04", "f05", "f07"):
    state["pending"] = tile
    result["place_" + tile] = Game.get_public_view(state, "alice")
state["players"]["alice"]["placed"] = [{"tile": "f04", "x": 0, "y": 8, "rotation": 0},
    {"tile": "f40", "x": 3, "y": 8, "rotation": 0}, {"tile": "f01", "x": 5, "y": 8, "rotation": 0}]
state["players"]["alice"]["bees"] = ["f04:1"]
state.update(stage="bonus_bee", pending=None, bonus_tile="f01")
result["zero_bonus"] = Game.get_public_view(state, "alice")
state["players"]["alice"]["bees"] = []
result["bonus"] = Game.get_public_view(state, "alice")
state.update(stage="turn", bonus_tile=None)
state["players"]["alice"]["reserve"] = 0
state["center"] = 1
state["small"][0] = {"tile": None, "bees": 1}
result["split"] = Game.get_public_view(state, "alice")
state["players"]["alice"]["reserve"] = 6
state["season"] = 3
result["late"] = Game.get_public_view(state, "alice")
state["turn"] = 1
result["waiting"] = Game.get_public_view(state, "alice")
state["turn"] = 0
_finish_season(state)
result["final"] = Game.get_public_view(state, "alice")
state["ready"] = ["alice"]
result["ready"] = Game.get_public_view(state, "alice")
state.update(stage="game_over", game_over=True, ready=state["order"][:])
result["over"] = Game.get_public_view(state, "alice")
result["watcher"] = Game.get_public_view(state, "watcher")
state.update(stage="place", game_over=False, pending="f12", ready=[])
state["players"]["alice"]["placed"] = [{"tile": "f01", "x": column, "y": row, "rotation": 0}
    for row in range(SIZE) for column in range(0, 8, 2)]
state["players"]["alice"]["placed"] += [{"tile": "f03", "x": 8, "y": row, "rotation": 1} for row in (0, 3, 6)]
state["players"]["alice"]["bees"] = []
result["discard"] = Game.get_public_view(state, "alice")
state.update(stage="turn", pending=None, ring=[{"tile": "f12", "bees": 0}], center=0)
state["players"]["alice"]["reserve"] = 0
state["small"] = [{"tile": None, "bees": 0} for unused in range(4)]
result["no_fit_turn"] = Game.get_public_view(state, "alice")
for player_count, seed in ((1, 41), (2, 23), (4, 59)):
    with patch("game.flower_fields.random.getrandbits", return_value=seed):
        sampled = Game.init_game({}, members[:player_count])
    for decision in range(180):
        if sampled["game_over"]:
            break
        if sampled["stage"] in ("season_review", "final_review"):
            for member in members[:player_count]:
                move = Game.bot_move(sampled, member["player_id"])
                if move:
                    error = Game.apply_action(sampled, member["player_id"], move)[1]
                    assert not error, error
            continue
        active = Game.active_player(sampled)
        if decision % 9 == 0:
            result[f"sample_{player_count}_{decision}"] = Game.get_public_view(sampled, active)
        error = Game.apply_action(sampled, active, Game.bot_move(sampled, active))[1]
        assert not error, error
print(json.dumps(result))
`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));

test('lobby, disconnected, waiting and spectator hints never recommend a move', () => {
  assert.equal(hints.build(null).recommendations[0].kind, 'lobby');
  assert.equal(hints.build(fixtures.turn, 'en', { connected: false }).recommendations[0].kind, 'reconnect');
  assert.match(hints.build(fixtures.waiting).recommendations[0].title, /Boris/);
  assert.equal(hints.build(fixtures.watcher).recommendations[0].kind, 'watch');
  assert.equal(hints.build(fixtures.turn, 'en', { busy: true }).recommendations[0].kind, 'waiting');
});

test('low reserves prioritize collecting bees and identify split public sources', () => {
  assert.equal(hints.build(fixtures.poor).recommendations[0].kind, 'take_bees');
  const collect = hints.build(fixtures.split).recommendations.find(entry => entry.kind === 'take_bees');
  assert.deepEqual(collect.sources, [0, 1]);
  assert.match(collect.why, /reserve is low|unlock/);
  assert.match(collect.next, /empty small-tile slot 1/);
  assert.match(hints.build(fixtures.poor).note, /Taking the last ends/);
});

test('mandatory planting and forced discard do not suggest other actions', () => {
  for (const tile of ['f12', 'f04', 'f05', 'f07']) {
    const result = hints.build(fixtures[`place_${tile}`]);
    assert.deepEqual(result.recommendations.map(entry => entry.kind), ['place']);
    assert.match(result.recommendations[0].title, /Plant/);
    assert.match(result.recommendations[0].next, /top-left corner/);
  }
  assert.deepEqual(hints.build(fixtures.discard).recommendations.map(entry => entry.kind), ['discard']);
});

test('bonus pollination counts only the improvement over the best same-color area', () => {
  const skip = hints.build(fixtures.zero_bonus).recommendations;
  assert.equal(skip[0].kind, 'skip');
  assert.equal(skip.find(entry => entry.kind === 'pollinate').gain, 0);
  assert.match(skip[0].why, /No affordable bonus/);
  const bonus = hints.build(fixtures.bonus).recommendations;
  assert.equal(bonus[0].kind, 'pollinate');
  assert.equal(bonus[0].zone, 'f01:0');
  assert.equal(bonus[0].gain, 1);
  assert.equal(bonus[0].beeCost, 1);
  assert.match(bonus[0].why, /without using another turn/);
  assert.match(bonus[0].next, /Only the new tile is eligible/);
  assert.match(skip.find(entry => entry.kind === 'pollinate').why, /no more than your best area/);
});

test('season three prioritizes actual points and never promises future hive income', () => {
  const late = hints.build(fixtures.late);
  assert.ok(late.recommendations[0].gain > 0, 'Prioritize a concrete scoring improvement');
  const pollinationOnly = hints.build({ ...fixtures.late, legal_actions: ['pollinate', 'take_bees'] });
  assert.equal(pollinationOnly.recommendations[0].kind, 'pollinate');
  assert.ok(pollinationOnly.recommendations[0].gain > 0);
  late.recommendations.filter(entry => entry.placement).forEach(entry => {
    assert.doesNotMatch(entry.why, /season.*income|season.*bees/);
  });
});

test('an unplantable market tile is an explicit last-resort discard, not a planting promise', () => {
  const result = hints.build(fixtures.no_fit_turn);
  assert.deepEqual(result.recommendations.map(entry => entry.kind), ['take_tile']);
  assert.match(result.recommendations[0].why, /No orientation fits/);
  assert.match(result.recommendations[0].next, /Discard/);
  assert.equal(result.recommendations[0].placement, undefined);
});

test('review hints distinguish unconfirmed, already confirmed and completed results', () => {
  assert.equal(hints.build(fixtures.final).recommendations[1].kind, 'confirm_end');
  assert.equal(hints.build(fixtures.ready).recommendations[1].kind, 'waiting');
  assert.equal(hints.build(fixtures.over).recommendations[1].kind, 'play_again');
});

test('both languages use the same legal ranked priorities and real reasons', () => {
  for (const key of ['turn', 'late', 'bonus', 'zero_bonus', 'poor']) {
    const english = hints.build(fixtures[key]);
    const chinese = hints.build(fixtures[key], 'zh');
    assert.deepEqual(english.recommendations.map(entry => entry.kind), chinese.recommendations.map(entry => entry.kind));
    assert.ok(english.recommendations.length >= 1 && english.recommendations.length <= 3);
    english.recommendations.forEach((entry, index) => {
      assert.ok(fixtures[key].legal_actions.includes(entry.kind), entry.kind);
      assert.ok(entry.why.length > 5 && entry.next.length > 5);
      if (index) assert.ok(english.recommendations[index - 1].value >= entry.value);
    });
    assert.match(chinese.recommendations[0].why, /[\u4e00-\u9fff]/);
  }
});

test('advice gives one readable reason with detailed instructions kept separate', () => {
  for (const language of ['en', 'zh']) {
    for (const view of Object.values(fixtures)) {
      const report = hints.build(view, language);
      assert.doesNotMatch(JSON.stringify(report), /heuristic|guaranteed|启发式|估值|优先级/);
      for (const entry of report.recommendations) {
        assert.ok(entry.why.length <= (language === 'zh' ? 100 : 200), `${language}: ${entry.why}`);
        assert.equal((entry.why.match(/[.!?。！？](?:\s|$)/g) || []).length, 1, entry.why);
        if (entry.placement) assert.match(entry.next, language === 'zh' ? /市场朝向.*顺时针.*左上角/ : /clockwise from the market.*top-left corner/);
      }
    }
  }
});

test('hint evaluation is deterministic, read-only and does not consult hidden state', () => {
  const view = structuredClone(fixtures.turn);
  const before = JSON.stringify(view);
  const expected = hints.build(view);
  assert.equal(JSON.stringify(view), before);
  for (const key of ['deck', 'small_deck', 'random_state', 'seed']) {
    Object.defineProperty(view, key, { get() { throw new Error('Hidden state accessed'); } });
  }
  assert.deepEqual(hints.build(view), expected);
});

test('recommended moves and score deltas match Python rules across early, late and solo gardens', () => {
  const records = Object.values(fixtures).flatMap(view => {
    const before = JSON.stringify(view);
    const result = hints.build(view);
    assert.equal(JSON.stringify(view), before);
    return result.recommendations.filter(entry => entry.tile || entry.zone || entry.sources).map(entry => ({ view, entry }));
  });
  const result = execFileSync(python, ['-c', `
import copy, json, sys
from game.flower_fields import bee_options, can_place, legal_placements, score_garden
for record in json.load(sys.stdin):
    view, entry = record["view"], record["entry"]
    player = copy.deepcopy(next(member for member in view["players"] if member["player_id"] == view["you"]))
    before = score_garden(player)
    assert entry["kind"] in view["legal_actions"]
    if entry["kind"] == "take_tile":
        cost = next(index for index, tile in enumerate(view["ring"]) if tile["tile"] == entry["tile"])
        assert player["reserve"] >= cost
        if "beeCost" in entry:
            assert entry["beeCost"] == cost
    elif entry["kind"] == "take_small":
        assert view["small"][entry["slot"]]["tile"] == entry["tile"]
        assert entry["beeCost"] == 2 and player["reserve"] >= 2
    elif entry["kind"] == "take_bees":
        supplies = [view["center"]] + [tile["bees"] for tile in view["small"]]
        assert len(entry["sources"]) == 2
        for source in entry["sources"]:
            assert supplies[source] > 0
            supplies[source] -= 1
        continue
    if "placement" in entry:
        placement = entry["placement"]
        assert can_place(player, entry["tile"], placement["x"], placement["y"], placement["rotation"]), entry
        player["placed"].append({"tile": entry["tile"], **placement})
        after = score_garden(player)
        assert entry["income"] == after["income"] - before["income"], entry
    elif "zone" in entry:
        option = next(option for option in bee_options(player, view["bonus_tile"]) if option["zone"] == entry["zone"])
        assert option["affordable"] and option["cost"] == entry["beeCost"], entry
        player["bees"].append(entry["zone"])
        after = score_garden(player)
    else:
        assert not legal_placements(player, entry["tile"])
        continue
    assert entry["gain"] == after["total"] - before["total"], (entry, before["total"], after["total"])
print("Validated", ${records.length}, "recommended moves")
`], { input: JSON.stringify(records), encoding: 'utf8' });
  assert.match(result, /Validated/);
});
