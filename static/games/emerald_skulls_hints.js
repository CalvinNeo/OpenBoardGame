(() => {
  "use strict";

  const costs = { 3: 0, 4: 1, 5: 3, 6: 6, 7: 10 };
  const capacities = { 1: 7, 2: 7, 3: 7, 4: 2, 5: 1 };
  const levels = {
    zh: { 1: "下颚（🦷 1）", 2: "上颚（🦷 2）", 3: "鼻子（👃 3）", 4: "眼睛（👁️ 4）", 5: "宝石（💎 5）" },
    en: { 1: "Lower jaw (🦷 1)", 2: "Upper jaw (🦷 2)", 3: "Nose (👃 3)", 4: "Eyes (👁️ 4)", 5: "Gem (💎 5)" },
  };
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

  function build(view, { pending = false, lang = "zh" } = {}) {
    const en = lang === "en";
    const levelName = level => levels[en ? "en" : "zh"][level];
    const items = [];
    const add = (title, reasons, action = null, value = 0) => items.push({ title, reasons, action, value });
    const caveat = en
      ? "Only the board you can see is used. The ranking is a heuristic from a limited number of simulations: it does not guarantee a payout and never performs an action for you. Bet estimates ignore bets placed later, and the actual tumbler may choose a different strategy."
      : "仅使用你可见的盘面。优先级为有限次模拟的启发式建议，不保证收益，也不会自动执行操作。押注估计未计入之后新加入的押注，实际掷骰者也可能选择不同策略。";
    if (!view) {
      return {
        summary: en ? "Waiting for the game state" : "等待游戏状态",
        items: [{
          priority: 1,
          title: en ? "Waiting for the room to sync" : "等待房间同步",
          reasons: [en ? "The current legal actions can only be analysed once the board arrives." : "收到盘面后才能分析当前合法行动。"],
          action: null,
        }],
        caveat,
      };
    }
    const me = (view.players || []).find(player => player.player_id === view.you);
    const active = (view.players || []).find(player => player.player_id === view.active_player_id);
    const legal = new Set(view.legal_actions || []);
    const position = positionOf(view);
    const pot = view.gear_supply || 0;
    const bank = score(position, "chicken_out", pot);
    const risk = `${number(bustRisk(position) * 100)}%`;
    const summary = en
      ? `Turn ${view.turn_number} · ${active?.name || "the tumbler"} · gear pot ${pot} ⚙️ · floor now level ${position.floor}`
      : `第 ${view.turn_number} 回合 · ${active?.name || "掷骰者"} · 齿轮池 ${pot} ⚙️ · 当前下限 ${position.floor} 层`;
    if (pending) add(en ? "Waiting for the action to be confirmed" : "等待操作确认", [en
      ? "Your last action was submitted, so wait for the server to sync and do not act twice."
      : "上一个操作已提交，先等服务器同步，避免重复行动。"]);
    else if (!me) add(en ? "Look at the current board" : "查看当前盘面", [en
      ? "You are not a player in this game, so you cannot bet or handle the dice. You can watch the tumbler's placement floor, the dice in hand and the locked bets."
      : "你不是本局玩家，不能下注或操作骰子。可观察掷骰者的放置下限、手中骰子及已锁定押注。"]);
    else if (legal.has("play_again")) add(en ? "Check the final scores, then confirm Play Again" : "查看最终得分，再确认 Play Again", [en
      ? `You have ${me.gears} ⚙️ and ${me.reroll_cubes} 🟩. Confirming only means you are willing to play again; the game restarts once every player has confirmed.`
      : `你有 ${me.gears} ⚙️ 和 ${me.reroll_cubes} 🟩。确认只表示愿意再来一局，所有玩家确认后才会重开。`], { type: "play_again" });
    else if (legal.has("next_turn")) add(en ? "Review the result, then click Next Turn" : "先查看结算，再点击 Next Turn", [en
      ? `This turn you ${view.you === view.active_player_id ? "were the tumbler" : `locked ${(me.bets || []).length} bet(s)`}. Check the paid and owed amounts and the gear pot left in the result; the turn passes on once every player has confirmed.`
      : `本回合你${view.you === view.active_player_id ? "是掷骰者" : `锁定了 ${(me.bets || []).length} 注`}。核对结算中的实得 / 应得和齿轮池余量，所有玩家确认后才换人。`], { type: "next_turn" });
    else if (!legal.size) {
      if (view.phase === "await_roll" && view.you === view.active_player_id) {
        const names = (view.pending_bettors || []).map(playerId => view.players.find(player => player.player_id === playerId)?.name || (en ? "a bettor" : "押注者"));
        add(en ? "Waiting for the bettors to decide" : "等待押注者完成决定", [en
          ? `${names.join(", ") || "The other players"} have not used up their markers or chosen to pass. You cannot roll yet and there is no timeout.`
          : `${names.join("、") || "其他玩家"}尚未用完标记或选择不下注。当前不能掷骰，也没有超时跳过。`]);
      } else if (view.phase === "await_roll") add(en ? "Keep your decision and wait for the roll" : "保留当前决定，等待掷骰", [en
        ? `You have ${me.bet_markers_left} marker(s) (🎟️) left. You passed this time or there was no free spot, and existing bets cannot be withdrawn. If you still have markers, you can bet another spot when betting reopens.`
        : `你剩余 ${me.bet_markers_left} 枚标记（🎟️）。本次已跳过或已无可押位置，现有押注不能撤回。若仍有标记，之后重新开放下注时可押其他位置。`]);
      else add(view.game_over || view.phase === "turn_result" ? (en ? "Waiting for the other players to confirm" : "等待其他玩家确认") : (en ? `Watch ${active?.name || "the tumbler"}` : `观察 ${active?.name || "掷骰者"} 的行动`), [view.game_over || view.phase === "turn_result"
        ? (en ? "You have already confirmed, so there is no need to click again." : "你已完成确认，不需要重复点击。")
        : (en ? "There is no legal action for you right now. Watch the current floor and the dice left, and decide the next time betting opens." : "现在没有轮到你的合法行动。留意当前下限与剩余骰子，下一次开放下注时再决定。")]);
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
        add(en ? `Bet on “${bet.name}”` : `押「${bet.name_zh || bet.name}」`, [
          en
            ? `${bet.description}. You would take slot ${bet.stack.length + 1}, which pays ${bet.payouts[bet.stack.length]} ⚙️ if it wins.`
            : `${bet.description}。当前可占第 ${bet.stack.length + 1} 位，押中应得 ${bet.payouts[bet.stack.length]} ⚙️。`,
          en
            ? `About ${number(estimates[bet.bet_id].wins / 1.6)}% of 160 simulations hit it, for an expected ${number(expected)} ⚙️ after the tumbler and earlier winning markers take their share of the gear pot.`
            : `160 次模拟中命中约 ${number(estimates[bet.bet_id].wins / 1.6)}%，预计实得约 ${number(expected)} ⚙️，已扣除掷骰者及更早中奖标记对齿轮池的占用。`,
          en
            ? `You have ${me.bet_markers_left} marker(s) (🎟️) left; each side takes one marker per turn and a bet cannot be withdrawn.`
            : `你还有 ${me.bet_markers_left} 枚标记（🎟️），同侧每回合只能押一枚，落注不可撤回。`,
        ], { type: "place_bet", bet_id: bet.bet_id }, expected);
      }
      if (legal.has("pass_bet")) add(en ? "Pass this time and keep your markers" : "本次不再下注，保留标记", en
        ? ["Passing costs no marker and keeps your existing bets. If the tumbler continues, picks a nose or spends a reroll cube, your remaining markers can be used the next time betting opens.", "When the expected return is low, waiting for more of the board is safer than spending both markers at once."]
        : ["不下注不消耗标记，已有押注保留。若掷骰者继续、挖鼻或使用重掷方块，剩余标记可在下一次开放时使用。", "当当前押注预计回报很低时，等待更多盘面信息比立即用完两枚标记更稳妥。"], { type: "pass_bet" }, 0.35);
    } else if (legal.has("buy_dice")) {
      for (const [countText, cost] of Object.entries(costs)) {
        if (cost > me.gears) continue;
        const count = Number(countText);
        const trial = { ...position, hand: count, supply: 7 - count };
        const value = evaluate(trial, { type: "roll" }, pot + cost) - cost;
        add(en ? `Take ${count} dice${cost ? `, paying ${cost} ⚙️` : " (free)"}` : `取 ${count} 颗骰子${cost ? `，支付 ${cost} ⚙️` : "（免费）"}`, [
          en
            ? `You have ${me.gears} ⚙️ and would keep ${me.gears - cost} ⚙️. ${cost ? "The cost comes straight off your score, so do not look only at the gross gain of more dice." : "It costs nothing, so you keep your gear score."}`
            : `你有 ${me.gears} ⚙️，购买后剩 ${me.gears - cost} ⚙️。${cost ? "买骰成本直接扣除得分，不能只看更多骰子的毛收益。" : "不付成本，可保留齿轮分数。"}`,
          en
            ? `Simulated net value is about ${number(value)}, including the value of usable reroll cubes. More dice make a placeable face likelier, but you must place them all for a Run Out.`
            : `模拟净收益指标约 ${number(value)}，包含可用重掷方块的估值。骰子越多越容易有可放面，但必须全部放完才算 Run Out。`,
        ], { type: "buy_dice", count }, value);
      }
    } else if (legal.has("choose_payout")) {
      for (const payout of view.payout_options || []) {
        const bet = (view.betting_options || []).find(option => option.bet_id === payout.option_id);
        add(en ? (bet ? bet.name : "Standard Payout") : (bet ? `${bet.name_zh} · ${bet.name}` : "标准结算 · Standard Payout"), [
          en
            ? `Owed ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩, and the pot can actually pay at most ${Math.min(pot, payout.gears)} ⚙️.`
            : `应得 ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩，当前池内实际最多支付 ${Math.min(pot, payout.gears)} ⚙️。`,
          payout.gears >= pot
            ? (en ? "This payout empties the gear pot and ends the game at once. Unpaid bets are cancelled and reroll cubes have no future value." : "这笔支付会耗尽齿轮池，立即结束游戏。未支付押注将取消，重掷方块不再有未来使用价值。")
            : (en ? `The pot keeps ${pot - payout.gears} ⚙️ afterwards, so reroll cubes are still worth having for later rescues.` : `结算后池内还剩 ${pot - payout.gears} ⚙️，因此重掷方块仍有后续救骰价值。`),
          en ? "A jackpot and the standard payout are alternatives; they cannot be combined." : "大奖与标准结算只能选一种，不能叠加。",
        ], { type: "choose_payout", option_id: payout.option_id }, utility(payout, position, pot));
      }
    } else if (legal.has("roll")) add(en ? "Roll the dice" : "掷骰 · Roll Dice", [en
      ? `Every bettor has decided, so the ${position.hand} dice in hand can be rolled. The chance of no legal placement is ${risk} (before any reroll rescue).`
      : `所有押注者已完成决定，手中 ${position.hand} 颗骰子可以掷出。本次没有合法放置的概率为 ${risk}（未计重掷补救）。`], { type: "roll" });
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
          title = en
            ? `Place ${move.ordinary + move.wild} dice on ${levelName(move.level)}`
            : `将 ${move.ordinary + move.wild} 颗骰子放到${levelName(move.level)}`;
          reasons = [en
            ? `Pick dice ${action.die_ids.map(dieId => rolled.findIndex(die => die.die_id === dieId) + 1).join(", ")} in the tray (${move.ordinary} ordinary + ${move.wild} skull 💀). You keep ${next.position.hand} in hand afterwards and cannot place below level ${move.level} any more.`
            : `选择骰盘第 ${action.die_ids.map(dieId => rolled.findIndex(die => die.die_id === dieId) + 1).join("、")} 颗（${move.ordinary} 颗普通骰 + ${move.wild} 颗骷髅骰 💀）。放置后剩 ${next.position.hand} 颗，之后不能放到 ${move.level} 层以下。`];
          if (next.result) {
            const payout = score(next.position, next.result, pot);
            const resultName = next.result === "double_out" ? "Double Out" : next.result === "gem_out" ? "Gem Out" : "Run Out";
            reasons.push(en
              ? `This placement immediately reaches ${resultName}, and the best payout owes ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩 (the pot actually pays at most ${Math.min(pot, payout.gears)} ⚙️).`
              : `这次放置立即达成 ${next.result === "double_out" ? "双重出局 · Double Out" : next.result === "gem_out" ? "宝石出局 · Gem Out" : "空手出局 · Run Out"}，最佳结算应得 ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩（齿轮实付最多 ${Math.min(pot, payout.gears)}）。`);
          } else reasons.push(en
            ? `If you roll again, the chance of no legal placement is about ${number(bustRisk(next.position) * 100)}% (before any rescue). Staying on low levels usually leaves more room later, while pushing higher can end the turn sooner with a payout.`
            : `若之后继续掷骰，没有合法放置的概率约 ${number(bustRisk(next.position) * 100)}%（未计补救）。留在低层通常保留更多后续空间，冲高层则可能更快结束并得分。`);
        } else if (move.type === "chicken_out") {
          title = en ? "Chicken Out" : "主动收手 · Chicken Out";
          reasons = en
            ? [`You lock in ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩 now and take no bust risk. Skull dice (💀) score nothing on a Chicken Out.`, `Rolling the ${position.hand} dice in hand again has a ${risk} chance of no legal placement, and you hold ${position.cubes} reroll cube(s) (🟩).`]
            : [`现在锁定 ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩，不再承担爆掉风险。骷髅骰（💀）在 Chicken Out 中不计分。`, `继续掷 ${position.hand} 颗骰子的单次无处可放概率为 ${risk}，你目前有 ${position.cubes} 个重掷方块（🟩）。`];
        } else if (move.type === "continue_roll") {
          title = en ? "Press Your Luck" : "继续冒险 · Press Your Luck";
          reasons = en
            ? [`You can bank ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩 now. Continuing still requires level ${position.floor} or higher, with a ${risk} chance of no legal placement (before any rescue).`, "Continuing can raise the payout or reach a jackpot, but busting loses this turn's earnings. This action reopens betting first and does not roll immediately."]
            : [`当前可保底 ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩。继续后仍须放在 ${position.floor} 层或更高，单次无处可放概率为 ${risk}（未计补救）。`, "继续有机会提高计分或达成大奖，但爆掉会失去本回合掷骰收益。此操作先重新开放下注，不会立即掷骰。"];
        } else if (move.type === "spend_reroll_cube") {
          title = en ? "Spend a reroll cube" : "使用重掷方块 · Spend Reroll";
          reasons = en
            ? [`It costs 1 🟩 and leaves ${position.cubes - 1}. ${position.supply ? "Unused dice remain, so one more die joins the hand." : "All seven dice are in use, so only the dice in hand are rerolled and no die is added."}`, `The board stays as it is; the next roll uses ${next.position.hand} dice with about a ${number(bustRisk(next.position) * 100)}% chance of no legal placement (before later rescues). Betting reopens first.`]
            : [`花费 1 个 🟩，剩 ${position.cubes - 1} 个。${position.supply ? "供应中还有骰子，会额外加入一颗。" : "已用完七颗骰子，只重掷手中骰子，不再加骰。"}`, `保留已放盘面，下次掷 ${next.position.hand} 颗，无处可放概率约 ${number(bustRisk(next.position) * 100)}%（未计之后的补救）。先重新开放下注。`];
        } else if (move.type === "pick_nose") {
          title = en ? "Pick a Nose" : "挖鼻重掷 · Pick a Nose";
          action.die_id = (view.dice || []).find(die => die.zone === "board" && die.face === 3 && die.level === 3).die_id;
          reasons = en
            ? [`It takes back one ordinary nose die (👃 3) without spending a reroll cube, but you lose the 1 🟩 that die could have paid. You can still pick a nose ${1 - position.picks} more time(s) this turn.`, `The floor stays at level ${next.position.floor}, so you cannot go back down. The next roll uses ${next.position.hand} dice with about a ${number(bustRisk(next.position) * 100)}% chance of no legal placement. Betting reopens first.`]
            : [`取回一颗普通鼻子骰（👃 3），不花重掷方块，但失去这颗骰子潜在的 1 🟩 结算。用后本回合还可挖鼻 ${1 - position.picks} 次。`, `下限仍为 ${next.position.floor} 层，不能回到低层。下次掷 ${next.position.hand} 颗，无处可放概率约 ${number(bustRisk(next.position) * 100)}%。先重新开放下注。`];
        } else {
          title = en ? "Accept the bust" : "接受爆掉 · Accept Bust";
          reasons = [en
            ? "There is no legal placement. Accepting means this turn pays 0; if you still have a rescue left, compare the expected value of a reroll or a nose pick before giving up."
            : "当前没有合法放置。接受后本回合掷骰收益为 0；若仍有补救资源，可先比较重掷或挖鼻的预期收益，再决定是否放弃。"];
        }
        const value = evaluate(position, move, pot);
        reasons.push(en
          ? `Simulated value is about ${number(value)} (including the future value of the reroll cubes left); it compares the current choices and is not a guaranteed payout.`
          : `模拟收益指标约 ${number(value)}（含剩余重掷方块的未来价值），用于比较当前选择，不是保证实得。`);
        add(title, reasons, action, value);
      }
    }
    items.sort((first, second) => second.value - first.value);
    return { summary, items: items.map((item, index) => ({ ...item, priority: index + 1 })), caveat };
  }

  window.emeraldSkullsHintTools = { build, score, bustRisk, winningBets };
})();
