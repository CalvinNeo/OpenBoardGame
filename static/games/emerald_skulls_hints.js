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
      ? "Advice uses only the board you can see, and never acts for you."
      : "建议只看你能看到的盘面，不会替你操作。";
    if (!view) {
      return {
        summary: en ? "Waiting for the game state" : "等待游戏状态",
        items: [{
          priority: 1,
          title: en ? "Waiting for the room to sync" : "等待房间同步",
          reasons: [en ? "Advice appears once the board arrives." : "盘面到了才会给建议。"],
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
      ? `${active?.name || "The tumbler"} is rolling · gear pot ${pot} ⚙️ · floor at level ${position.floor}`
      : `${active?.name || "掷骰者"}在掷骰 · 齿轮池 ${pot} ⚙️ · 下限 ${position.floor} 层`;
    if (pending) add(en ? "Wait for the action to be confirmed" : "等待操作确认", [en
      ? "Your last action is in, so do not act twice."
      : "上一个操作已提交，别重复行动。"]);
    else if (!me) add(en ? "Look at the current board" : "查看当前盘面", [en
      ? "You are not a player here, so you cannot bet or handle the dice."
      : "你不是本局玩家，不能下注或操作骰子。"]);
    else if (legal.has("play_again")) add(en ? "Confirm Play Again" : "确认 Play Again", [en
      ? "The game restarts once every player has confirmed."
      : "所有玩家确认后才会重开。"], { type: "play_again" });
    else if (legal.has("next_turn")) add(en ? "Check the result, then click Next Turn" : "先看结算，再点 Next Turn", [en
      ? "Check what was paid and what is left in the gear pot."
      : "核对实得和齿轮池余量。"], { type: "next_turn" });
    else if (!legal.size) {
      if (view.phase === "await_roll" && view.you === view.active_player_id) {
        const names = (view.pending_bettors || []).map(playerId => view.players.find(player => player.player_id === playerId)?.name || (en ? "a bettor" : "押注者"));
        add(en ? "Waiting for the bettors to decide" : "等待押注者完成决定", [en
          ? `${names.join(", ") || "The other players"} have not finished betting, so you cannot roll yet.`
          : `${names.join("、") || "其他玩家"}还没下完注，你现在不能掷骰。`]);
      } else if (view.phase === "await_roll") add(en ? "Wait for the roll" : "等掷骰", [en
        ? `You still have ${me.bet_markers_left} marker(s) (🎟️) for the next time betting opens.`
        : `你还有 ${me.bet_markers_left} 枚标记（🎟️），下次开放下注时可以用。`]);
      else add(view.game_over || view.phase === "turn_result" ? (en ? "Waiting for the other players to confirm" : "等待其他玩家确认") : (en ? `Watch ${active?.name || "the tumbler"}` : `观察 ${active?.name || "掷骰者"} 的行动`), [view.game_over || view.phase === "turn_result"
        ? (en ? "You have already confirmed." : "你已经确认过了。")
        : (en ? "Watch the floor and the dice left, and decide when betting opens again." : "留意下限和剩余骰子，下次开放下注再决定。")]);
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
        add(en ? `Bet on “${bet.name}”` : `押「${bet.name_zh || bet.name}」`, [en
          ? `Slot ${bet.stack.length + 1} pays ${bet.payouts[bet.stack.length]} ⚙️ if it wins.`
          : `押中拿 ${bet.payouts[bet.stack.length]} ⚙️，你会占第 ${bet.stack.length + 1} 位。`], { type: "place_bet", bet_id: bet.bet_id }, expected);
      }
      if (legal.has("pass_bet")) add(en ? "Pass this time and keep your markers" : "本次不押，保留标记", en
        ? ["Passing costs no marker, and you can bet the next time betting opens."]
        : ["不押不花标记，下次开放下注时还能用。"], { type: "pass_bet" }, 0.35);
    } else if (legal.has("buy_dice")) {
      for (const [countText, cost] of Object.entries(costs)) {
        if (cost > me.gears) continue;
        const count = Number(countText);
        const trial = { ...position, hand: count, supply: 7 - count };
        const value = evaluate(trial, { type: "roll" }, pot + cost) - cost;
        add(en ? `Take ${count} dice${cost ? `, paying ${cost} ⚙️` : " (free)"}` : `取 ${count} 颗骰子${cost ? `，支付 ${cost} ⚙️` : "（免费）"}`, [cost
          ? (en ? `It costs ${cost} ⚙️, leaving you ${me.gears - cost} ⚙️.` : `花 ${cost} ⚙️，剩 ${me.gears - cost} ⚙️。`)
          : (en ? "It costs nothing, so your gear score stays." : "不用花钱，齿轮分数不变。")], { type: "buy_dice", count }, value);
      }
    } else if (legal.has("choose_payout")) {
      for (const payout of view.payout_options || []) {
        const bet = (view.betting_options || []).find(option => option.bet_id === payout.option_id);
        add(en ? (bet ? bet.name : "Standard Payout") : (bet ? `${bet.name_zh} · ${bet.name}` : "标准结算 · Standard Payout"), [payout.gears >= pot
          ? (en ? `Owed ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩, and this empties the gear pot and ends the game at once.` : `应得 ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩，这会清空齿轮池并立即结束游戏。`)
          : (en ? `Owed ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩, and the pot can pay at most ${Math.min(pot, payout.gears)} ⚙️.` : `应得 ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩，池内最多付 ${Math.min(pot, payout.gears)} ⚙️。`)], { type: "choose_payout", option_id: payout.option_id }, utility(payout, position, pot));
      }
    } else if (legal.has("roll")) add(en ? "Roll the dice" : "掷骰 · Roll Dice", [en
      ? `Your ${position.hand} dice can be rolled; the chance of no legal placement is ${risk}.`
      : `手中 ${position.hand} 颗骰子可以掷出，无处可放的概率是 ${risk}。`], { type: "roll" });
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
          const picks = action.die_ids.map(dieId => rolled.findIndex(die => die.die_id === dieId) + 1).join(en ? ", " : "、");
          title = en
            ? `Place dice ${picks} on ${levelName(move.level)}`
            : `把骰盘第 ${picks} 颗放到${levelName(move.level)}`;
          if (next.result) {
            const payout = score(next.position, next.result, pot);
            const resultName = next.result === "double_out" ? "Double Out" : next.result === "gem_out" ? "Gem Out" : "Run Out";
            reasons = [en
              ? `This reaches ${resultName} and pays ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩.`
              : `这样直接达成 ${next.result === "double_out" ? "双重出局 · Double Out" : next.result === "gem_out" ? "宝石出局 · Gem Out" : "空手出局 · Run Out"}，应得 ${payout.gears} ⚙️ + ${payout.reroll_cubes} 🟩。`];
          } else reasons = [en
            ? `After this you cannot place below level ${move.level}.`
            : `之后不能再放到 ${move.level} 层以下。`];
        } else if (move.type === "chicken_out") {
          title = en ? "Chicken Out" : "主动收手 · Chicken Out";
          reasons = [en
            ? `You bank ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩 now, and skull dice (💀) score nothing.`
            : `现在锁定 ${Math.min(pot, bank.gears)} ⚙️ + ${bank.reroll_cubes} 🟩，骷髅骰不计分。`];
        } else if (move.type === "continue_roll") {
          title = en ? "Press Your Luck" : "继续冒险 · Press Your Luck";
          reasons = [en
            ? "You can raise the payout or reach a jackpot, but a bust loses this turn's earnings."
            : "有机会提高得分或达成大奖，但爆掉会失去本回合收益。"];
        } else if (move.type === "spend_reroll_cube") {
          title = en ? "Spend a reroll cube" : "使用重掷方块 · Spend Reroll";
          reasons = [position.supply
            ? (en ? "It costs 1 🟩, and one more die joins your hand." : "花 1 个 🟩，还会再加入一颗骰子。")
            : (en ? "It costs 1 🟩, and only the dice in hand are rerolled with no die added." : "花 1 个 🟩，只重掷手中的骰子，不再加骰。")];
        } else if (move.type === "pick_nose") {
          title = en ? "Pick a Nose" : "挖鼻重掷 · Pick a Nose";
          action.die_id = (view.dice || []).find(die => die.zone === "board" && die.face === 3 && die.level === 3).die_id;
          reasons = [en
            ? `You take back a nose die (👃 3) for free, and the floor stays at level ${next.position.floor}.`
            : `免费取回一颗鼻子骰（👃 3），下限仍为 ${next.position.floor} 层。`];
        } else {
          title = en ? "Accept the bust" : "接受爆掉 · Accept Bust";
          reasons = [en
            ? "There is no legal placement, and accepting pays 0 for this turn."
            : "现在没有能放的位置，接受后本回合得 0。"];
        }
        add(title, reasons, action, evaluate(position, move, pot));
      }
    }
    items.sort((first, second) => second.value - first.value);
    return { summary, items: items.map((item, index) => ({ ...item, priority: index + 1 })), caveat };
  }

  window.emeraldSkullsHintTools = { build, score, bustRisk, winningBets };
})();
