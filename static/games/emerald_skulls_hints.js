(() => {
  "use strict";

  const costs = { 3: 0, 4: 1, 5: 3, 6: 6, 7: 10 };
  const capacities = { 1: 7, 2: 7, 3: 7, 4: 2, 5: 1 };
  const levels = { 1: "下颚（🦷 1）", 2: "上颚（🦷 2）", 3: "鼻子（👃 3）", 4: "眼睛（👁️ 4）", 5: "宝石（💎 5）" };
  const number = value => Number(value.toFixed(1));
  const clone = position => ({ ...position, board: position.board.map(die => ({ ...die })) });
  const counts = position => Object.fromEntries([1, 2, 3, 4, 5].map(level => [level, position.board.filter(die => die.level === level).length]));

  function positionOf(view) {
    const dice = view.dice || [];
    const tumbler = (view.players || []).find(player => player.player_id === view.active_player_id);
    return {
      board: dice.filter(die => die.zone === "board").map(die => ({ face: die.face, level: die.level })),
      hand: dice.filter(die => ["pool", "rolled"].includes(die.zone)).length,
      supply: dice.filter(die => die.zone === "supply").length,
      floor: view.minimum_level || 1, cubes: tumbler?.reroll_cubes || 0, picks: view.nose_picks || 0,
    };
  }

  function score(position, result, pot) {
    if (result === "bust_out") return { gears: 0, reroll_cubes: 0, option_id: "standard" };
    const high = ["run_out", "double_out"].includes(result);
    const gem = ["gem_out", "double_out"].includes(result);
    const values = { 1: 1, 2: high ? 2 : 1, 4: high ? 5 : 2, 5: high ? 5 : 3 };
    const options = [{ gears: 0, reroll_cubes: 0, option_id: "standard" }];
    for (const die of position.board) {
      if (die.face === "skull" && !gem) continue;
      if (die.level === 3) options[0].reroll_cubes += 1;
      else options[0].gears += values[die.level];
    }
    if (gem && position.board.length && position.board.every(die => die.face === "skull")) {
      options.push({ gears: position.board.length * 5, reroll_cubes: 0, option_id: "mad_nargash" });
    }
    if (high && position.board.length && position.board.every(die => die.level <= 2)) {
      options.push({ gears: position.board.filter(die => die.face !== "skull").length * 3, reroll_cubes: 0, option_id: "grim_grin" });
    }
    const placed = counts(position);
    if (result === "double_out" && position.board.length === 7 && placed[1] + placed[2] === 3 && placed[3] === 1 && placed[4] === 2 && placed[5] === 1) {
      options.push({ gears: 30, reroll_cubes: 0, option_id: "emerald_skull" });
    }
    return options.sort((first, second) => utility(second, position, pot) - utility(first, position, pot) || second.reroll_cubes - first.reroll_cubes)[0];
  }

  function utility(payout, position, pot) {
    const paid = Math.min(pot, payout.gears);
    return paid + Math.min(1, Math.max(0, pot - paid) / 12) * 6 * Math.log1p((position.cubes + payout.reroll_cubes) / 5);
  }

  function bustRisk(position) {
    const placed = counts(position);
    const open = [1, 2, 3, 4, 5].filter(level => level >= position.floor && placed[level] < capacities[level]).length;
    return open ? ((5 - open) / 6) ** position.hand : 1;
  }

  function placements(position, faces) {
    const placed = counts(position);
    const moves = [];
    for (let level = position.floor; level <= 5; level += 1) {
      const free = capacities[level] - placed[level];
      for (let ordinary = 0; ordinary <= Math.min(free, faces.filter(face => face === level).length); ordinary += 1) {
        for (let wild = 0; wild <= Math.min(free - ordinary, faces.filter(face => face === "skull").length); wild += 1) {
          if (ordinary + wild) moves.push({ type: "place_dice", level, ordinary, wild });
        }
      }
    }
    return moves;
  }

  function rescues(position) {
    const moves = [];
    if (position.cubes > 0) moves.push({ type: "spend_reroll_cube" });
    if (position.picks < 2 && position.board.some(die => die.face === 3 && die.level === 3)) moves.push({ type: "pick_nose" });
    return moves;
  }

  function transition(position, move) {
    const next = clone(position);
    let result = null;
    if (move.type === "place_dice") {
      next.hand -= move.ordinary + move.wild;
      next.floor = move.level;
      for (let index = 0; index < move.ordinary + move.wild; index += 1) next.board.push({ face: index < move.ordinary ? move.level : "skull", level: move.level });
      if (move.level === 5) result = next.hand ? "gem_out" : "double_out";
      else if (!next.hand) result = "run_out";
    } else if (move.type === "spend_reroll_cube") {
      next.cubes -= 1;
      if (next.supply > 0) { next.hand += 1; next.supply -= 1; }
    } else if (move.type === "pick_nose") {
      next.board.splice(next.board.findIndex(die => die.face === 3 && die.level === 3), 1);
      next.hand += 1;
      next.picks += 1;
      next.floor = Math.max(3, next.floor);
    } else if (move.type === "chicken_out") result = "chicken_out";
    else if (move.type === "accept_bust") result = "bust_out";
    return { position: next, result };
  }

  function estimate(position, pot) {
    const bank = utility(score(position, "chicken_out", pot), position, pot);
    const failed = utility(score(position, "bust_out", pot), position, pot);
    const risk = bustRisk(position) ** (1 + Math.min(position.cubes, 2) + Number(rescues(position).some(move => move.type === "pick_nose")));
    return (1 - risk) * (bank + 1.35 * position.hand) + risk * failed;
  }

  function randomFor(seed) {
    let value = seed;
    return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
  }

  function playout(start, pot, random, postPlace = false) {
    let position = clone(start);
    for (let step = 0; step < 24; step += 1) {
      if (postPlace && estimate(position, pot) <= utility(score(position, "chicken_out", pot), position, pot) + 0.15) return { position, result: "chicken_out" };
      const faces = Array.from({ length: position.hand }, () => { const face = 1 + Math.floor(random() * 6); return face === 6 ? "skull" : face; });
      let moves = placements(position, faces);
      if (!moves.length) moves = rescues(position);
      if (!moves.length) return { position, result: "bust_out" };
      let best = null;
      let bestValue = -Infinity;
      for (const move of moves) {
        const next = transition(position, move);
        const value = next.result ? utility(score(next.position, next.result, pot), next.position, pot) : estimate(next.position, pot);
        if (value > bestValue) { best = { ...next, move }; bestValue = value; }
      }
      position = best.position;
      if (best.result) return { position, result: best.result };
      postPlace = best.move.type === "place_dice";
    }
    return { position, result: postPlace ? "chicken_out" : "bust_out" };
  }

  function evaluate(position, move, pot, samples = 40) {
    const next = transition(position, move);
    let total = 0;
    for (let sample = 0; sample < samples; sample += 1) {
      const end = next.result ? next : playout(next.position, pot, randomFor(93107 + sample * 7919), move.type === "place_dice");
      total += utility(score(end.position, end.result, pot), end.position, pot);
    }
    return total / samples;
  }

  function winningBets(position, result) {
    const gem = ["gem_out", "double_out"].includes(result);
    const run = ["run_out", "double_out"].includes(result);
    const placed = counts(position);
    return {
      pick_bust: result === "bust_out" && position.picks > 0,
      mad_nargash: gem && position.board.length > 0 && position.board.every(die => die.face === "skull"),
      grim_grin: run && position.board.length > 0 && position.board.every(die => die.level <= 2),
      emerald_skull: result === "double_out" && position.board.length === 7 && placed[1] + placed[2] === 3 && placed[3] === 1 && placed[4] === 2 && placed[5] === 1,
      busted_fowl: ["bust_out", "chicken_out"].includes(result), final_jewel: gem, empty_hands: run, empty_shiny: result === "double_out",
    };
  }

  function build(view, { pending = false } = {}) {
    const items = [];
    const add = (title, reasons, action = null, value = 0) => items.push({ title, reasons, action, value });
    const caveat = "仅使用你可见的盘面。优先级为有限次模拟的启发式建议，不保证收益，也不会自动执行操作。押注估计未计入之后新加入的押注，实际掷骰者也可能选择不同策略。";
    if (!view) return { summary: "等待游戏状态", items: [{ priority: 1, title: "等待房间同步", reasons: ["收到盘面后才能分析当前合法行动。"], action: null }], caveat };
    const me = (view.players || []).find(player => player.player_id === view.you);
    const active = (view.players || []).find(player => player.player_id === view.active_player_id);
    const legal = new Set(view.legal_actions || []);
    const position = positionOf(view);
    const pot = view.gear_supply || 0;
    const bank = score(position, "chicken_out", pot);
    const risk = `${number(bustRisk(position) * 100)}%`;
    const summary = `第 ${view.turn_number} 回合 · ${active?.name || "掷骰者"} · 齿轮池 ${pot} ⚙️ · 当前下限 ${position.floor} 层`;
    if (pending) add("等待操作确认", ["上一个操作已提交，先等服务器同步，避免重复行动。"]);
    else if (!me) add("查看当前盘面", ["你不是本局玩家，不能下注或操作骰子。可观察掷骰者的放置下限、手中骰子及已锁定押注。"]);
    else if (legal.has("play_again")) add("查看最终得分，再确认 Play Again", [`你有 ${me.gears} ⚙️ 和 ${me.reroll_cubes} 🟩。确认只表示愿意再来一局，所有玩家确认后才会重开。`], { type: "play_again" });
    else if (legal.has("next_turn")) add("先查看结算，再点击 Next Turn", [`本回合你${view.you === view.active_player_id ? "是掷骰者" : `锁定了 ${(me.bets || []).length} 注`}。核对结算中的实得 / 应得和齿轮池余量，所有玩家确认后才换人。`], { type: "next_turn" });
    else if (!legal.size) {
      if (view.phase === "await_roll" && view.you === view.active_player_id) {
        const names = (view.pending_bettors || []).map(playerId => view.players.find(player => player.player_id === playerId)?.name || "押注者");
        add("等待押注者完成决定", [`${names.join("、") || "其他玩家"}尚未用完标记或选择不下注。当前不能掷骰，也没有超时跳过。`]);
      } else if (view.phase === "await_roll") add("保留当前决定，等待掷骰", [`你剩余 ${me.bet_markers_left} 枚标记（🎟️）。本次已跳过或已无可押位置，现有押注不能撤回。若仍有标记，之后重新开放下注时可押其他位置。`]);
      else add(view.game_over || view.phase === "turn_result" ? "等待其他玩家确认" : `观察 ${active?.name || "掷骰者"} 的行动`, [view.game_over || view.phase === "turn_result" ? "你已完成确认，不需要重复点击。" : "现在没有轮到你的合法行动。留意当前下限与剩余骰子，下一次开放下注时再决定。"]);
    } else if (legal.has("place_bet")) {
      const bets = (view.betting_options || []).filter(bet => bet.available);
      const estimates = Object.fromEntries(bets.map(bet => [bet.bet_id, { paid: 0, wins: 0 }]));
      for (let sample = 0; sample < 160; sample += 1) {
        const end = playout(position, pot, randomFor(17011 + sample * 7919));
        const wins = winningBets(end.position, end.result);
        let remaining = Math.max(0, pot - score(end.position, end.result, pot).gears);
        for (const bet of view.betting_options || []) {
          if (!wins[bet.bet_id]) continue;
          remaining = Math.max(0, remaining - bet.payouts.slice(0, bet.stack.length).reduce((total, amount) => total + amount, 0));
          if (estimates[bet.bet_id]) {
            estimates[bet.bet_id].wins += 1;
            estimates[bet.bet_id].paid += Math.min(remaining, bet.payouts[bet.stack.length]);
          }
        }
      }
      for (const bet of bets) {
        const expected = estimates[bet.bet_id].paid / 160;
        add(`押「${bet.name_zh || bet.name}」`, [`${bet.description}。当前可占第 ${bet.stack.length + 1} 位，押中应得 ${bet.payouts[bet.stack.length]} ⚙️。`, `160 次模拟中命中约 ${number(estimates[bet.bet_id].wins / 1.6)}%，预计实得约 ${number(expected)} ⚙️，已扣除掷骰者及更早中奖标记对齿轮池的占用。`, `你还有 ${me.bet_markers_left} 枚标记（🎟️），同侧每回合只能押一枚，落注不可撤回。`], { type: "place_bet", bet_id: bet.bet_id }, expected);
      }
      if (legal.has("pass_bet")) add("本次不再下注，保留标记", ["不下注不消耗标记，已有押注保留。若掷骰者继续、挖鼻或使用重掷方块，剩余标记可在下一次开放时使用。", "当当前押注预计回报很低时，等待更多盘面信息比立即用完两枚标记更稳妥。"], { type: "pass_bet" }, 0.35);
    } else if (legal.has("buy_dice")) {
      for (const [countText, cost] of Object.entries(costs)) {
        if (cost > me.gears) continue;
        const count = Number(countText);
        const trial = { ...position, hand: count, supply: 7 - count };
        const value = evaluate(trial, { type: "roll" }, pot + cost) - cost;
        add(`取 ${count} 颗骰子${cost ? `，支付 ${cost} ⚙️` : "（免费）"}`, [`你有 ${me.gears} ⚙️，购买后剩 ${me.gears - cost} ⚙️。${cost ? "买骰成本直接扣除得分，不能只看更多骰子的毛收益。" : "不付成本，可保留齿轮分数。"}`, `模拟净收益指标约 ${number(value)}，包含可用重掷方块的估值。骰子越多越容易有可放面，但必须全部放完才算 Run Out。`], { type: "buy_dice", count }, value);
      }
    } else if (legal.has("choose_payout")) {
      for (const payout of view.payout_options || []) {
        const bet = (view.betting_options || []).find(option => option.bet_id === payout.option_id);
        add(bet ? `${bet.name_zh} · ${bet.name}` : "标准结算 · Standard Payout", [`应得 ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩，当前池内实际最多支付 ${Math.min(pot, payout.gears)} ⚙️。`, payout.gears >= pot ? "这笔支付会耗尽齿轮池，立即结束游戏。未支付押注将取消，重掷方块不再有未来使用价值。" : `结算后池内还剩 ${pot - payout.gears} ⚙️，因此重掷方块仍有后续救骰价值。`, "大奖与标准结算只能选一种，不能叠加。"], { type: "choose_payout", option_id: payout.option_id }, utility(payout, position, pot));
      }
    } else if (legal.has("roll")) add("掷骰 · Roll Dice", [`所有押注者已完成决定，手中 ${position.hand} 颗骰子可以掷出。本次没有合法放置的概率为 ${risk}（未计重掷补救）。`], { type: "roll" });
    else {
      const rolled = (view.dice || []).filter(die => die.zone === "rolled");
      const moves = legal.has("place_dice") ? placements(position, rolled.map(die => die.face)) : [];
      moves.push(...rescues(position).filter(move => legal.has(move.type)));
      for (const type of ["chicken_out", "continue_roll", "accept_bust"]) if (legal.has(type)) moves.push({ type });
      for (const move of moves) {
        const action = { type: move.type };
        const next = transition(position, move);
        let title;
        let reasons;
        if (move.type === "place_dice") {
          const ordinary = rolled.filter(die => die.face === move.level).slice(0, move.ordinary);
          const wild = rolled.filter(die => die.face === "skull").slice(0, move.wild);
          action.level = move.level;
          action.die_ids = [...ordinary, ...wild].map(die => die.die_id);
          title = `将 ${move.ordinary + move.wild} 颗骰子放到${levels[move.level]}`;
          reasons = [`选择骰盘第 ${action.die_ids.map(dieId => rolled.findIndex(die => die.die_id === dieId) + 1).join("、")} 颗（${move.ordinary} 颗普通骰 + ${move.wild} 颗骷髅骰 💀）。放置后剩 ${next.position.hand} 颗，之后不能放到 ${move.level} 层以下。`];
          if (next.result) {
            const payout = score(next.position, next.result, pot);
            reasons.push(`这次放置立即达成 ${next.result === "double_out" ? "双重出局 · Double Out" : next.result === "gem_out" ? "宝石出局 · Gem Out" : "空手出局 · Run Out"}，最佳结算应得 ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩（齿轮实付最多 ${Math.min(pot, payout.gears)}）。`);
          } else reasons.push(`若之后继续掷骰，没有合法放置的概率约 ${number(bustRisk(next.position) * 100)}%（未计补救）。留在低层通常保留更多后续空间，冲高层则可能更快结束并得分。`);
        } else if (move.type === "chicken_out") {
          title = "主动收手 · Chicken Out";
          reasons = [`现在锁定 ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩，不再承担爆掉风险。骷髅骰（💀）在 Chicken Out 中不计分。`, `继续掷 ${position.hand} 颗骰子的单次无处可放概率为 ${risk}，你目前有 ${position.cubes} 个重掷方块（🟩）。`];
        } else if (move.type === "continue_roll") {
          title = "继续冒险 · Press Your Luck";
          reasons = [`当前可保底 ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩。继续后仍须放在 ${position.floor} 层或更高，单次无处可放概率为 ${risk}（未计补救）。`, "继续有机会提高计分或达成大奖，但爆掉会失去本回合掷骰收益。此操作先重新开放下注，不会立即掷骰。"];
        } else if (move.type === "spend_reroll_cube") {
          title = "使用重掷方块 · Spend Reroll";
          reasons = [`花费 1 个 🟩，剩 ${position.cubes - 1} 个。${position.supply ? "供应中还有骰子，会额外加入一颗。" : "已用完七颗骰子，只重掷手中骰子，不再加骰。"}`, `保留已放盘面，下次掷 ${next.position.hand} 颗，无处可放概率约 ${number(bustRisk(next.position) * 100)}%（未计之后的补救）。先重新开放下注。`];
        } else if (move.type === "pick_nose") {
          title = "挖鼻重掷 · Pick a Nose";
          action.die_id = (view.dice || []).find(die => die.zone === "board" && die.face === 3 && die.level === 3).die_id;
          reasons = [`取回一颗普通鼻子骰（👃 3），不花重掷方块，但失去这颗骰子潜在的 1 🟩 结算。用后本回合还可挖鼻 ${1 - position.picks} 次。`, `下限仍为 ${next.position.floor} 层，不能回到低层。下次掷 ${next.position.hand} 颗，无处可放概率约 ${number(bustRisk(next.position) * 100)}%。先重新开放下注。`];
        } else {
          title = "接受爆掉 · Accept Bust";
          reasons = ["当前没有合法放置。接受后本回合掷骰收益为 0；若仍有补救资源，可先比较重掷或挖鼻的预期收益，再决定是否放弃。"];
        }
        const value = evaluate(position, move, pot);
        reasons.push(`模拟收益指标约 ${number(value)}（含剩余重掷方块的未来价值），用于比较当前选择，不是保证实得。`);
        add(title, reasons, action, value);
      }
    }
    items.sort((first, second) => second.value - first.value);
    return { summary, items: items.map((item, index) => ({ ...item, priority: index + 1 })), caveat };
  }

  window.emeraldSkullsHintTools = { build, score, bustRisk, winningBets };
})();
