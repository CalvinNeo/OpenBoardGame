(function () {
  "use strict";

  const COLORS = ["red", "blue", "green", "yellow"];
  const NAMES = {
    zh: { red: "红色", blue: "蓝色", green: "绿色", yellow: "黄色" },
    en: { red: "Red", blue: "Blue", green: "Green", yellow: "Yellow" }
  };
  const SAMPLES = 240;

  function addCounts(counts, stickers) {
    const result = { ...counts };
    Object.entries(stickers || {}).forEach(([color, amount]) => { result[color] = (result[color] || 0) + amount; });
    return result;
  }

  function crashCount(counts, limits, offset) {
    let crashed = 0;
    COLORS.forEach((color) => {
      let value = counts[color] || 0;
      if (offset && offset[color]) value = Math.max(0, value - offset[color]);
      if (value > limits[color]) crashed += 1;
    });
    return crashed;
  }

  function limitsWithFlip(view, card) {
    const limits = { ...view.thresholds };
    if (card && card.flip) {
      const info = view.volatility[card.flip];
      limits[card.flip] = info.side === "low" ? info.high : info.low;
    }
    return limits;
  }

  function income(marketCards, remaining, baseBonus, multiplier) {
    return (Math.floor(marketCards / Math.max(1, remaining)) + baseBonus) * multiplier;
  }

  function estimate(view, self) {
    const remaining = view.players.filter((player) => player.status === "active").length;
    const baseBonus = self.base_used ? 0 : 1;
    const multiplier = 1 + (self.extra_bet || 0);
    const offset = self.base ? self.base.stickers : null;
    const unknown = view.unknown_cards || [];
    const swans = view.black_swan_count || 0;
    const marketCards = view.market.length;

    let buyFail = 0;
    let buyRetire = 0;
    let buyContinue = 0;
    let incomeRetire = 0;
    let incomeNext = 0;
    unknown.forEach((card) => {
      const limits = limitsWithFlip(view, card);
      const after = addCounts(view.counts, card.stickers);
      if (crashCount(after, limits, null) < 2) {
        buyContinue += 1;
        incomeNext += income(marketCards + 1, remaining, baseBonus, multiplier);
        return;
      }
      if (!offset || crashCount(after, limits, offset) >= 2) {
        buyFail += 1;
        return;
      }
      if (swans <= 0) {
        buyRetire += 1;
        incomeRetire += income(marketCards + 1, remaining, 0, multiplier);
        return;
      }
      let secondTotal = 0;
      let secondFail = 0;
      let secondIncome = 0;
      unknown.forEach((swan) => {
        if (swan.id === card.id) return;
        secondTotal += 1;
        if (crashCount(addCounts(after, swan.stickers), limits, offset) >= 2) secondFail += 1;
        else secondIncome += income(marketCards + 2, remaining, 0, multiplier);
      });
      const pFail = secondTotal ? secondFail / secondTotal : 0;
      buyFail += pFail;
      buyRetire += 1 - pFail;
      incomeRetire += (1 - pFail) * (secondTotal ? secondIncome / secondTotal : income(marketCards + 1, remaining, 0, multiplier));
    });
    const total = Math.max(1, unknown.length);

    const swanCount = remaining === 1 ? swans : Math.min(1, swans);
    const limits = view.thresholds;
    let sellTotal = 0;
    let sellFail = 0;
    const incomeSell = income(marketCards + swanCount, remaining, baseBonus, multiplier);
    const failsAfter = (counts) => crashCount(counts, limits, null) >= 2 && (!offset || crashCount(counts, limits, offset) >= 2);
    if (swanCount === 0) {
      sellTotal = 1;
      if (failsAfter(view.counts)) sellFail = 1;
    } else if (swanCount === 1) {
      unknown.forEach((card) => {
        sellTotal += 1;
        if (failsAfter(addCounts(view.counts, card.stickers))) sellFail += 1;
      });
    } else {
      for (let index = 0; index < SAMPLES; index += 1) {
        const pool = unknown.slice();
        let counts = view.counts;
        for (let pick = 0; pick < swanCount && pool.length; pick += 1) {
          const chosen = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
          counts = addCounts(counts, chosen.stickers);
        }
        sellTotal += 1;
        if (failsAfter(counts)) sellFail += 1;
      }
    }

    const betValue = (view.config && view.config.bet_value) || 3;
    const failCost = betValue * Math.max(1, self.round_bet) + 1;
    const pFailBuy = buyFail / total;
    const pRetireBuy = buyRetire / total;
    const pContinueBuy = buyContinue / total;
    const pFailSell = sellTotal ? sellFail / sellTotal : 0;
    return {
      remaining,
      swanCount,
      multiplier,
      baseBonus,
      incomeSell,
      incomeRetire: incomeRetire / total,
      incomeNext: incomeNext / total,
      pFailBuy,
      pRetireBuy,
      pContinueBuy,
      pFailSell,
      failCost,
      buyValue: pRetireBuy * (incomeRetire / total) + pContinueBuy * 0.75 * (incomeNext / total) - pFailBuy * failCost,
      sellValue: (1 - pFailSell) * incomeSell - pFailSell * failCost
    };
  }

  function pressureOf(view, card) {
    return Object.entries(card.stickers || {}).reduce((sum, [color, amount]) => sum + amount * (view.counts[color] || 0) / Math.max(1, view.thresholds[color]), 0);
  }

  function removalAdvice(view) {
    const pending = view.pending || { count: 0 };
    const ordered = view.market.slice().sort((first, second) => pressureOf(view, second) - pressureOf(view, first) || (first.id < second.id ? -1 : 1));
    return ordered.slice(0, pending.count);
  }

  window.getGamblersGameHints = function (view, language) {
    const lang = language === "en" ? "en" : "zh";
    const text = (zh, en) => (lang === "en" ? en : zh);
    const percent = (value) => Math.round(value * 100) + "%";
    const result = {
      status: "lobby",
      summary: text("开局后，Hint 会按局势排列当前合法行动。", "Once the game starts, Hint ranks your current legal actions."),
      situation: "",
      items: [],
      notes: [text("仅使用公开局势与牌组构成，不读取牌堆顺序，也不会替你行动。估值是启发式参考。", "Uses only public state and the known deck list, never the deck order, and never acts for you. Estimates are heuristic.")]
    };
    if (!view) return result;
    const self = view.players.find((player) => player.player_id === view.you);
    if (view.game_over) {
      result.status = "over";
      result.summary = text("游戏已结束，查看终局结算。", "The game is over. Review the final scoring.");
      return result;
    }
    if (!self) {
      result.status = "spectator";
      result.summary = text("你正在旁观。", "You are spectating.");
      return result;
    }
    const legal = new Set(view.legal_actions || []);
    const active = view.players.find((player) => player.player_id === view.current_turn);
    const colorLine = COLORS.map((color) => `${NAMES[lang][color]} ${view.counts[color]}/${view.thresholds[color]}`).join(" · ");
    result.situation = text(
      `第 ${view.round} 轮，市场 ${view.market.length} 张，底池 ♥${view.pot}。${colorLine}。你的钱 💰${self.money}，赌注 ♥${self.bets}。`,
      `Round ${view.round}, market ${view.market.length} cards, pot ♥${view.pot}. ${colorLine}. Your money 💰${self.money}, bets ♥${self.bets}.`
    );
    const add = (score, action, title, reasons) => result.items.push({ score, action, title, reasons });

    if (view.phase === "round_end" || view.phase === "final_review") {
      result.status = "review";
      result.summary = text("先看清结算，再确认。", "Read the settlement, then confirm.");
      if (legal.has("next_round")) add(1, { type: "next_round" }, "Next Round", [text("所有玩家确认后才会开始下一轮。", "The next round starts only after every player confirms.")]);
      if (legal.has("confirm_end")) add(1, { type: "confirm_end" }, text("确认终局得分", "Confirm final scores"), [text("全员确认后可以在 Room Control 里 Play Again。", "Play Again appears in Room Control after everyone confirms.")]);
    } else if (view.phase === "remove" && legal.has("remove")) {
      result.status = "action";
      result.summary = text("选择要从市场移除的卡牌。", "Pick the market cards to remove.");
      const picks = removalAdvice(view);
      add(1, { type: "remove", card_ids: picks.map((card) => card.id) },
        text(`移除 ${picks.map((card) => describeCard(card, lang)).join("、")}`, `Remove ${picks.map((card) => describeCard(card, lang)).join(", ")}`),
        [text("优先移除最接近崩盘颜色的贴纸，给后面的玩家留下更安全的盘面。", "Remove stickers from the colours closest to crashing so later players face a safer market.")]);
    } else if (!legal.size) {
      result.status = "waiting";
      result.summary = text(`现在由 ${active ? active.name : "其他玩家"} 行动。`, `${active ? active.name : "Another player"} is acting.`);
    } else {
      result.status = "action";
      result.summary = text("当前可做的事按建议优先级排列。", "Your available actions, in recommended priority order.");
      const estimateResult = estimate(view, self);
      const baseIncome = Math.floor((view.market.length + estimateResult.swanCount) / Math.max(1, estimateResult.remaining));
      if (legal.has("sell")) {
        add(estimateResult.sellValue, { type: "sell" }, text("抛售股票", "Sell"), [
          text(`翻 ${estimateResult.swanCount} 张黑天鹅事件进市场，失败概率 ${percent(estimateResult.pFailSell)}。成功可得 💰${estimateResult.incomeSell}（初始收益 ${baseIncome} + 底仓收益 ${estimateResult.baseBonus}）×${estimateResult.multiplier}。`,
            `Flip ${estimateResult.swanCount} black swan card(s) into the market, ${percent(estimateResult.pFailSell)} chance of failing. Success pays 💰${estimateResult.incomeSell} (base ${baseIncome} + base-card bonus ${estimateResult.baseBonus}) ×${estimateResult.multiplier}.`)
        ]);
      }
      if (legal.has("buy")) {
        add(estimateResult.buyValue, { type: "buy" }, text("增持股票", "Buy more"), [
          text(`摸 1 张进市场后直接失败 ${percent(estimateResult.pFailBuy)}，被底仓救回并撤退 ${percent(estimateResult.pRetireBuy)}，安全继续 ${percent(estimateResult.pContinueBuy)}。继续持有能让市场变大，但崩盘风险随之上升。`,
            `After drawing one card you fail outright ${percent(estimateResult.pFailBuy)}, are rescued by your base card and retire ${percent(estimateResult.pRetireBuy)}, or stay safe ${percent(estimateResult.pContinueBuy)}. Holding grows the market and the payout, but the crash risk rises too.`)
        ]);
      }
      if (legal.has("double")) {
        [1, 2].forEach((extra) => {
          if (self.bets < extra) return;
          const scaled = estimateResult.buyValue + estimateResult.pContinueBuy * 0.75 * estimateResult.incomeNext * extra - estimateResult.pFailBuy * 3 * extra;
          add(scaled, { type: "double", extra }, text(`加倍押注 +${extra} ♥ 并增持`, `Double +${extra} ♥ and buy`), [
            text(`本轮收益倍数变为 ×${1 + extra}，但失败会多丢 ${extra} 枚赌注标记，且这一手必须是增持。`,
              `Your round multiplier becomes ×${1 + extra}, but a failure loses ${extra} more bet token(s) and this turn must be a buy.`)
          ]);
        });
      }
      result.notes.push(text("加倍押注每轮只能选一次。", "You can double only once per round."));
    }
    result.items.sort((first, second) => second.score - first.score);
    result.items.forEach((item, index) => { item.priority = index + 1; });
    return result;
  };

  function describeCard(card, lang) {
    const parts = Object.entries(card.stickers || {}).map(([color, amount]) => `${NAMES[lang][color]}×${amount}`);
    return parts.join("+") + (card.flip ? (lang === "en" ? " (flip)" : "（翻转）") : "");
  }
})();
