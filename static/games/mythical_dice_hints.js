(() => {
  "use strict";
  // [中文名, English name, emoji, rough chance to win a trick]
  const KINDS = {
    minotaur: ["牛头怪", "Minotaur", "🐂", 0.78],
    griffin: ["狮鹫", "Griffin", "🦅", 0.72],
    mermaid: ["美人鱼", "Mermaid", "🧜", 0.70],
    red: ["红骰", "Red die", "", 0.40],
    yellow: ["黄骰", "Yellow die", "", 0.18],
    purple: ["紫骰", "Purple die", "", 0.04],
    grey: ["灰骰", "Grey die", "", 0.12],
  };

  function faceText(face) {
    if (typeof face === "number") return String(face);
    if (face === "flag") return "🏳️";
    return KINDS[face] ? KINDS[face][2] : String(face);
  }
  function facesText(die) {
    return die.faces.map(faceText).join(" ");
  }
  function kindName(kind, english) {
    const info = KINDS[kind];
    if (!info) return kind;
    return info[english ? 1 : 0] + (info[2] ? " (" + info[2] + ")" : "");
  }

  function resolve(trick) {
    const symbols = new Set(trick.map(play => play.face).filter(face => typeof face === "string" && face !== "flag"));
    let winner = 0;
    if (symbols.size) {
      let face;
      if (symbols.size === 3) face = "mermaid";
      else if (symbols.has("minotaur") && symbols.has("griffin")) face = "minotaur";
      else if (symbols.has("griffin") && symbols.has("mermaid")) face = "griffin";
      else if (symbols.has("mermaid") && symbols.has("minotaur")) face = "mermaid";
      else face = Array.from(symbols)[0];
      for (let index = trick.length - 1; index >= 0; index--) {
        if (trick[index].face === face) { winner = index; break; }
      }
    } else {
      const value = play => (typeof play.face === "number" ? play.face : 0);
      const best = Math.max(...trick.map(value));
      if (best > 0) {
        for (let index = trick.length - 1; index >= 0; index--) {
          if (value(trick[index]) === best) { winner = index; break; }
        }
      }
    }
    const winFace = trick[winner].face;
    let bonus = 0;
    if (winFace === "minotaur") bonus = trick.filter((play, index) => index !== winner && play.face === "griffin").length * 30;
    if (winFace === "mermaid" && trick.some((play, index) => index !== winner && play.face === "minotaur")) bonus = 50;
    return {winner_id: trick[winner].player_id, bonus};
  }
  function winProbability(trick, die, me) {
    if (!trick.length) return KINDS[die.kind] ? KINDS[die.kind][3] : 0.1;
    let wins = 0;
    for (const face of die.faces) {
      if (resolve(trick.concat([{player_id: me, die, face}])).winner_id === me) wins += 1;
    }
    return wins / die.faces.length;
  }
  function strength(die) {
    return die.faces.reduce((sum, face) => {
      if (typeof face === "number") return sum + face;
      return sum + (face === "flag" ? 0 : 12);
    }, 0) / die.faces.length;
  }
  function estimateBid(hand, playerCount) {
    const scale = 1 + 0.08 * Math.max(0, playerCount - 3);
    return hand.reduce((sum, die) => sum + (KINDS[die.kind] ? KINDS[die.kind][3] : 0.1), 0) / scale;
  }

  window.getMythicalDiceHints = (view, language = "zh") => {
    const english = language === "en";
    const choose = (zh, en) => (english ? en : zh);
    const model = {step: "", summary: "", items: [], notes: [choose(
      "建议只看你的骰子和公开信息，不保证结果，也不会替你操作。",
      "Advice uses only your dice and public information. It is not a guarantee and never acts for you."
    )]};
    const add = (title, reasons, action = null) => model.items.push({priority: model.items.length + 1, title, reasons, action});
    if (!view) {
      model.step = choose("尚未开局", "Not started");
      model.summary = choose("还没开局，现在没有可下注或可掷的骰子。", "The game has not started, so there is nothing to bid or roll.");
      add(choose("先在 Room Control 里准备并开始", "Ready up and start in Room Control"), [choose("开局后每轮先看骰子再下注。", "Each round starts by reading your dice and bidding.")]);
      return model;
    }
    const me = view.players.find(player => player.player_id === view.you);
    const name = playerId => view.players.find(player => player.player_id === playerId)?.name || "—";
    const ready = view.ready || [];
    if (view.game_over || view.phase === "game_over") {
      model.step = choose("对局结束", "Game over");
      model.summary = choose("所有轮次已经打完，现在只看结果。", "Every round is finished, so only the results remain.");
      const rounds = (view.score_history || []).flatMap(round => round.players.filter(row => row.player_id === view.you));
      const base = rounds.reduce((total, row) => total + row.base, 0);
      const bonus = rounds.reduce((total, row) => total + row.bonus, 0);
      add(choose("复盘最终得分", "Review the final standings"), [me ? choose(
        "你的总分是 " + me.total_score + "，其中基础分 " + base + "，奖励分 " + bonus + "。看看哪几轮叫准了。",
        "Your total is " + me.total_score + ": base " + base + " plus bonus " + bonus + ". Check which rounds were exact."
      ) : choose("查看最终名次和 Score sheet。", "Check the final standings and the Score sheet.")]);
      return model;
    }
    if (!me) {
      model.step = choose("旁观中", "Spectating");
      model.summary = choose("你在旁观，不能下注也不能掷骰。", "You are spectating and cannot bid or roll.");
      add(choose("观察公开局势", "Follow the public table"), [choose("比较每个人的叫墩、已赢墩数和总分。", "Compare bids, tricks won and totals.")]);
      return model;
    }
    const reviewAction = {trick_review: "next_trick", round_review: "next_round", final_review: "confirm_results"}[view.phase];
    if (reviewAction) {
      const button = {next_trick: "Next Trick", next_round: "Next Round", confirm_results: "Confirm Results"}[reviewAction];
      model.step = choose("确认阶段", "Confirm");
      model.summary = choose("牌桌暂停中，" + ready.length + " / " + view.players.length + " 人已确认。",
        "The table is paused: " + ready.length + " / " + view.players.length + " players are ready.");
      const winner = view.trick_result ? name(view.trick_result.winner_id) : "";
      const reason = view.trick_result ? choose(
        "本墩由 " + winner + " 赢下" + (view.trick_result.bonus ? "，并带 " + view.trick_result.bonus + " 奖励(✨)，叫墩准确才兑现。" : "。"),
        winner + " took the trick" + (view.trick_result.bonus ? " with " + view.trick_result.bonus + " bonus (✨), payable only on an exact bid." : ".")
      ) : choose("先看清本轮的叫墩与得分。", "Read the bids and scores for this round first.");
      add(choose("点 " + button, "Press " + button), [
        reason,
        ready.includes(view.you) ? choose("你已经确认过，等其他人。", "You already confirmed. Waiting for the others.")
          : choose("全桌确认后才继续，不会再问一次。", "Play continues once everyone confirms, without another prompt."),
      ], {type: reviewAction});
      return model;
    }
    if (view.phase === "bidding") {
      const estimate = estimateBid(view.hand, view.players.length);
      const bid = Math.min(view.dice_per_player, Math.max(0, Math.round(estimate)));
      const specials = view.hand.filter(die => KINDS[die.kind] && KINDS[die.kind][2]).length;
      const reds = view.hand.filter(die => die.kind === "red").length;
      const greys = view.hand.filter(die => die.kind === "grey").length;
      model.step = choose("第 2 步 · 叫墩", "Step 2 · Bid");
      model.summary = me.bid_locked
        ? choose("你的叫墩已锁定，等其他人。", "Your bid is locked. Waiting for the others.")
        : choose("你有 " + view.hand.length + " 颗骰子，粗略估计能赢 " + estimate.toFixed(1) + " 墩。",
          "You hold " + view.hand.length + " dice, a rough estimate is " + estimate.toFixed(1) + " tricks.");
      const reasons = [];
      reasons.push(choose(
        "特殊骰 " + specials + " 颗，红骰 " + reds + " 颗，灰骰 " + greys + " 颗。特殊骰掷出符号面就能压过所有数字。",
        specials + " special, " + reds + " red and " + greys + " grey dice. A special symbol beats every number."
      ));
      reasons.push(choose(
        "叫墩必须刚好赢到，多赢或少赢都扣分，所以宁可跟着估计走。",
        "You must hit the bid exactly, so follow the estimate rather than hoping for luck."
      ));
      if (bid === 0) reasons.push(choose(
        "你的骰子偏弱，叫 0 墩成功可以拿 " + (view.round_number * 10) + " 分。",
        "Your dice are weak. A successful zero bid pays " + (view.round_number * 10) + " points."
      ));
      add(choose("叫 " + bid + " 墩", "Bid " + bid), reasons, {type: "bid", bid});
      if (bid + 1 <= view.dice_per_player) add(choose("激进一点：叫 " + (bid + 1) + " 墩", "Push it: bid " + (bid + 1)), [choose(
        "只有在你觉得别人会抢着让墩时才值得冒险。",
        "Worth the risk only when you expect opponents to duck."
      )], {type: "bid", bid: bid + 1});
      return model;
    }
    const need = me.bid - me.won;
    const legal = new Set(view.legal_die_ids || []);
    const options = view.hand.filter(die => legal.has(die.id)).map(die => {
      const win = winProbability(view.trick, die, view.you);
      const power = strength(die);
      const utility = need > 0 ? win * 10 + power * 0.1 + (need >= view.hand.length ? win * 5 : 0) : (1 - win) * 10 - power * 0.1;
      return {die, win, utility};
    }).sort((first, second) => second.utility - first.utility);
    model.step = choose("第 3 步 · 掷骰", "Step 3 · Roll");
    model.summary = need > 0
      ? choose("你还差 " + need + " 墩，要挑容易赢的骰子。", "You still need " + need + " trick(s), so pick a die that can win.")
      : need === 0
        ? choose("你已经赢够叫墩数，这一墩要尽量输掉。", "You already have your bid, so try to lose this trick.")
        : choose("你已经多赢了，这一墩继续输掉就好。", "You are already over your bid, so keep losing tricks.");
    const lead = view.trick.length ? null : true;
    const top = view.trick.length ? resolve(view.trick).winner_id : null;
    options.slice(0, 5).forEach(option => {
      const die = option.die;
      const reasons = [];
      if (lead) reasons.push(need > 0 ? choose(
        "你是这一墩第一个掷骰的人，出强骰更容易拿下。",
        "You lead this trick, so a stronger die makes it easier to take."
      ) : choose(
        "你先掷，弱骰更可能把这一墩让出去。",
        "You lead, so a weak die is more likely to hand the trick away."
      ));
      else {
        reasons.push(top === view.you ? choose(
          "现在桌上领先的是你，再掷一颗能赢的骰子可以稳住。",
          "You are currently winning, so another winning die keeps it."
        ) : choose(
          "现在领先的是 " + name(top) + "，这张骰子有 " + Math.round(option.win * 100) + "% 的面能反超。",
          name(top) + " is winning. " + Math.round(option.win * 100) + "% of this die's faces would overtake."
        ));
      }
      if (need > 0) reasons.push(choose(
        "这张骰子的六个面是 " + facesText(die) + "。",
        "Its six faces are " + facesText(die) + "."
      ));
      else reasons.push(option.win > 0.5 ? choose(
        "这张很可能再赢一墩，只有没骰子可躲时才用。",
        "This die would probably win again, so use it only when nothing else can duck."
      ) : choose(
        "这张大概率输掉这一墩，正合你的需要。",
        "This die most likely loses the trick, which is what you want."
      ));
      add(choose("掷 " + kindName(die.kind, false) + "（" + facesText(die) + "）",
        "Roll " + kindName(die.kind, true) + " (" + facesText(die) + ")"), reasons, {type: "roll", die_id: die.id});
    });
    if (!options.length) add(choose("等状态更新", "Wait for a fresh state"), [choose("现在没有可掷的骰子。", "No die can be rolled right now.")]);
    if (view.lead_kind) {
      const blocked = view.hand.some(die => !legal.has(die.id));
      model.notes.push(blocked ? choose(
        "本墩首色是" + kindName(view.lead_kind, false) + "。你有这一色就必须跟这一色，但特殊骰随时可以改掷。",
        "The lead is " + kindName(view.lead_kind, true) + ". You must follow it if you hold it, but a special die can always be rolled."
      ) : choose(
        "本墩首色是" + kindName(view.lead_kind, false) + "，你手里没有这一色，所以数字骰可以任选。",
        "The lead is " + kindName(view.lead_kind, true) + " and you hold none, so any number die is allowed."
      ));
    } else if (view.trick.length) {
      model.notes.push(choose(
        "本墩还没有数字骰，所以暂时没有必须跟的颜色。",
        "No number die has been rolled yet, so no colour is imposed."
      ));
    }
    model.notes.push(choose("怎么操作：点手里的骰子，再点 Roll。", "How to act: tap a die in your hand, then press Roll."));
    return model;
  };
})();
