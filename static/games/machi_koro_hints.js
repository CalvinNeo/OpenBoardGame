(function () {
  "use strict";

  window.getMachiKoroHints = function (view, language = "zh") {
    const text = (zh, en) => language === "en" ? en : zh;
    const result = { status: "lobby", summary: text("开局后，Hint 会按局势排列当前合法行动。", "Start a game to rank your current legal actions."), situation: "", items: [], notes: [text("仅使用公开局势的启发式建议，不会自动行动。估值不是保证收益，也不预测未公开牌库或未来骰点。", "Heuristic advice from public information only. It never acts for you. Estimates are not guaranteed income and do not predict the hidden deck or future dice.")] };
    if (!view) return result;
    const players = view.players;
    const self = players.find(player => player.player_id === view.you);
    const active = players.find(player => player.player_id === view.current_turn);
    const legal = new Set(view.legal_actions);
    const name = cardId => view.catalog[cardId]?.[language === "en" ? "name" : "name_zh"] || cardId;
    const landmarkName = landmark => view.landmarks[landmark]?.[language === "en" ? "name" : "name_zh"] || landmark;
    const instance = (player, uid) => player.cards.find(card => card.uid === uid);
    const has = (player, landmark) => player.landmarks.includes(landmark);
    const count = (player, category) => player.cards.filter(card => view.catalog[card.id].category === category).length;
    const owned = (player, cardId) => player.cards.filter(card => card.id === cardId).length;
    const opponents = player => players.filter(other => other !== player);
    const number = value => Number(value).toFixed(2);
    const label = card => `${name(card.id)} #${card.uid}${card.closed ? text("（装修中）", " (closed)") : ""}`;
    if (view.game_over) {
      result.status = "over";
      result.summary = text("游戏已结束，查看各城市的最终地标。", "The game is over. Review the cities' final landmarks.");
      return result;
    }
    if (!self) {
      result.status = "spectator";
      result.summary = text(`你正在旁观，等待 ${active?.name || "玩家"} 行动。`, `You are spectating. Waiting for ${active?.name || "the players"}.`);
      return result;
    }
    const remaining = view.landmark_ids.filter(landmark => !has(self, landmark));
    const target = [...remaining].sort((first, second) => view.landmarks[first].cost - view.landmarks[second].cost)[0];
    const rivals = opponents(self);
    const leader = [...rivals].sort((first, second) => second.landmarks.length - first.landmarks.length || second.coins - first.coins)[0];
    const urgent = leader && leader.landmarks.length >= view.landmark_ids.length - 1;
    result.situation = text(`金币(💰) ${self.coins}，地标(★) ${self.landmarks.length}/${view.landmark_ids.length}。${target ? `最近目标是${landmarkName(target)}，还差 ${Math.max(0, view.landmarks[target].cost - self.coins)} 金币。` : ""}${leader ? `${leader.name} 已建 ${leader.landmarks.length} 座地标。` : ""}`, `Coins (💰): ${self.coins}. Landmarks (★): ${self.landmarks.length}/${view.landmark_ids.length}.${target ? ` Cheapest remaining: ${landmarkName(target)}, ${Math.max(0, view.landmarks[target].cost - self.coins)} more coins needed.` : ""}${leader ? ` ${leader.name} has ${leader.landmarks.length} landmarks.` : ""}`);
    const add = (score, action, title, ...reasons) => result.items.push({ score, action, title, reasons });
    if (view.phase === "round_summary") {
      result.status = "review";
      result.summary = text("本轮结束，先比较金币变化和新建项目。", "Round complete. Review coin changes and new buildings first.");
      if (legal.has("next_round")) add(1, { type: "next_round" }, "Next Round", text("查看结果后确认。必须等所有玩家确认才能继续，不需要再次确认弹窗。", "Confirm after reviewing. The next round waits for every player, without a second confirmation dialog."));
      else result.notes.unshift(text(`你已确认，等待 ${players.filter(player => !view.ready.includes(player.player_id)).map(player => player.name).join("、")}。`, `You have confirmed. Waiting for ${players.filter(player => !view.ready.includes(player.player_id)).map(player => player.name).join(", ")}.`));
    } else if (!legal.size) {
      result.status = "waiting";
      result.summary = text(`现在由 ${active?.name || "其他玩家"} 行动，你暂时不能操作。`, `${active?.name || "Another player"} is acting. You cannot act yet.`);
      result.notes.unshift(text("可以查看市场和城市，计划下一次建造。Hint 不会把对手的选择列为你的合法行动。", "Inspect the market and cities to plan your next purchase. Opponents' choices are not listed as your legal actions."));
    } else {
      result.status = "action";
      result.summary = text("当前可做的事按建议优先级排列。", "Your available actions, in recommended priority order.");
    }
    if (result.status !== "action") {
      result.items.forEach((item, index) => { item.priority = index + 1; });
      return result;
    }

    function payout(player, cardId, payer = self) {
      const data = view.catalog[cardId];
      const mall = Number(has(player, "shopping_mall") && ["shop", "restaurant"].includes(data.category));
      const fixed = { wheat_field: 1, ranch: 1, forest: 1, flower_garden: 1, bakery: 1, convenience_store: 3, mine: 5, apple_orchard: 3, vineyard: 3, cafe: 1, family_restaurant: 2, pizza_joint: 1, hamburger_stand: 1 };
      if (cardId in fixed) return fixed[cardId] + mall;
      if (["sushi_bar", "mackerel_boat", "tuna_boat"].includes(cardId)) return has(player, "harbor") ? (cardId === "tuna_boat" ? (view.tuna_roll?.length ? view.tuna_roll.reduce((sum, die) => sum + die, 0) : 7) : 3) + mall : 0;
      if (["corn_field", "general_store"].includes(cardId)) return player.landmarks.length < 2 ? (cardId === "corn_field" ? 1 : 2) + mall : 0;
      if (cardId === "french_restaurant") return payer.landmarks.length >= 2 ? 5 + mall : 0;
      if (cardId === "private_club") return payer.landmarks.length >= 3 ? payer.coins + mall : 0;
      if (cardId === "cheese_factory") return 3 * count(player, "animal");
      if (cardId === "furniture_factory") return 3 * count(player, "resource");
      if (cardId === "produce_market") return 2 * count(player, "grain");
      if (cardId === "flower_shop") return (1 + mall) * owned(player, "flower_garden");
      if (cardId === "food_warehouse") return 2 * count(player, "restaurant");
      if (cardId === "soda_bottling_plant") return players.reduce((sum, owner) => sum + count(owner, "restaurant"), 0);
      if (cardId === "winery") return 6 * owned(player, "vineyard");
      if (cardId === "loan_office") return -2;
      if (cardId === "moving_company") return 4;
      if (cardId === "demolition_company") return player.landmarks.length ? 8 - Math.min(...player.landmarks.map(landmark => view.landmarks[landmark].cost)) : 0;
      if (cardId === "tv_station") return Math.max(0, ...opponents(player).map(other => Math.min(5, other.coins)));
      if (cardId === "park") return Math.ceil(players.reduce((sum, owner) => sum + owner.coins, 0) / players.length) - player.coins;
      const dues = { stadium: () => 2, publisher: other => count(other, "shop") + count(other, "restaurant"), tax_office: other => other.coins >= 10 ? Math.floor(other.coins / 2) : 0, tech_startup: () => player.investment };
      if (dues[cardId]) return opponents(player).reduce((sum, other) => sum + Math.min(other.coins, dues[cardId](other)), 0);
      return 0;
    }
    function probability(rolls, dice, harbor = false) {
      let matches = 0;
      for (let first = 1; first <= 6; first += 1) {
        for (let second = dice === 1 ? 0 : 1; second <= (dice === 1 ? 0 : 6); second += 1) {
          const total = first + second;
          if (rolls.includes(total) || (harbor && total >= 10 && rolls.includes(total + 2))) matches += 1;
        }
      }
      return matches / (dice === 1 ? 6 : 36);
    }
    function cardValue(player, cardId) {
      const data = view.catalog[cardId];
      const turns = data.color === "blue" ? players : data.color === "red" ? opponents(player) : [player];
      return turns.reduce((sum, roller) => {
        const chance = Math.max(...(has(roller, "train_station") ? [1, 2] : [1]).map(dice => probability(data.rolls, dice, has(roller, "harbor"))));
        const amount = payout(player, cardId, roller) / (cardId === "winery" ? 2 : 1);
        return sum + chance * (data.color === "red" ? Math.min(roller.coins, amount) : amount);
      }, 0);
    }
    function outcome(total) {
      let fee = 0;
      const position = players.indexOf(self);
      for (let offset = 1; offset < players.length; offset += 1) {
        const owner = players[(position - offset + players.length) % players.length];
        owner.cards.forEach(card => {
          const data = view.catalog[card.id];
          if (!card.closed && data.color === "red" && data.rolls.includes(total)) fee += Math.min(Math.max(0, self.coins - fee), payout(owner, card.id));
        });
      }
      let income = 0;
      let rivalIncome = 0;
      players.forEach(owner => owner.cards.forEach(card => {
        const data = view.catalog[card.id];
        if (card.closed || !data.rolls.includes(total)) return;
        if (owner === self && data.color !== "red") income += payout(owner, card.id);
        else if (owner !== self && data.color === "blue") rivalIncome += payout(owner, card.id);
      }));
      return { income, fee, score: income - fee - rivalIncome * .15 };
    }
    function rollValue(dice) {
      let score = 0;
      for (let first = 1; first <= 6; first += 1) {
        for (let second = dice === 1 ? 0 : 1; second <= (dice === 1 ? 0 : 6); second += 1) {
          const total = first + second;
          let value = outcome(total).score;
          if (has(self, "harbor") && total >= 10) value = Math.max(value, outcome(total + 2).score);
          if (dice === 2 && first === second && has(self, "amusement_park")) value += 2;
          score += value;
        }
      }
      return score / (dice === 1 ? 6 : 36);
    }
    function rollReason(dice) {
      return text(`${dice === 1 ? "一骰只覆盖 1–6" : "两骰覆盖 2–12，7 最常见"}，结合自有设施、对手红色收费和港口选择，局面估值约 ${number(rollValue(dice))}。${dice === 2 && has(self, "amusement_park") ? "游乐园使对子有 1/6 的额外回合机会。" : ""}`, `${dice === 1 ? "One die covers 1–6" : "Two dice cover 2–12, with 7 most likely"}. With your establishments, opponents' red fees and Harbor choices, the position estimate is ${number(rollValue(dice))}.${dice === 2 && has(self, "amusement_park") ? " Amusement Park gives doubles a 1/6 extra-turn chance." : ""}`);
    }
    const diceOptions = has(self, "train_station") ? [1, 2] : [1];
    ["roll", "reroll"].forEach(type => {
      if (!legal.has(type)) return;
      diceOptions.forEach(dice => add(rollValue(dice) - (type === "reroll" ? .05 : 0), { type, dice }, `${type === "roll" ? "Roll" : "Reroll"} ${dice}`, rollReason(dice), text(type === "reroll" ? "重掷会放弃当前所有骰子，广播塔本回合只能用一次。" : "到 Landmarks 右侧选择对应的 Roll 按钮。", type === "reroll" ? "Reroll discards all current dice and uses Radio Tower's once-per-turn option." : "Choose the matching Roll button to the right of Landmarks.")));
    });
    if (legal.has("keep")) {
      const total = view.dice.reduce((sum, die) => sum + die, 0);
      const value = Math.max(outcome(total).score, has(self, "harbor") && total >= 10 ? outcome(total + 2).score : -Infinity);
      add(value + (view.dice.length === 2 && view.dice[0] === view.dice[1] && has(self, "amusement_park") ? 2 : 0), { type: "keep" }, text(`保留 ${total} 点`, `Keep ${total}`), text(`当前局面估值 ${number(value)}，可与重掷选项比较。保留不再承担重新掷骰的不确定性。`, `Current position estimate: ${number(value)}. Compare with the reroll estimates. Keeping avoids another uncertain roll.`));
    }
    if (legal.has("harbor")) [false, true].forEach(bonus => {
      const total = view.total + (bonus ? 2 : 0);
      const value = outcome(total);
      add(value.score, { type: "harbor", add: bonus }, text(`${bonus ? "港口加二 →" : "保留"} ${total}`, `${bonus ? "Harbor +2 →" : "Keep"} ${total}`), text(`该点数自有设施估计收入 ${number(value.income)}，红色收费 ${number(value.fee)}。加二会替换原触发点数，并非同时触发两组设施，不改变对子。`, `At this total, estimated own income is ${number(value.income)}, red fees ${number(value.fee)}. Adding two replaces the activation total; it does not activate both totals or change doubles.`));
    });
    if (legal.has("activate")) view.income_choices.forEach(uid => {
      const card = instance(self, uid);
      const value = card.closed ? .1 : payout(self, card.id);
      add(value, { type: "activate", uid }, text(`结算 ${label(card)}`, `Resolve ${label(card)}`), card.closed ? text("本次只复业，不获得收入；恢复后才能在下次触发时赚钱。", "This activation only reopens the card. It earns nothing now and can pay on a later activation.") : text(`该设施效果估值 ${number(value)}。仅比较服务端当前允许的结算顺序；收益与转移、拆迁等效果会影响后续局势。`, `Effect estimate: ${number(value)}. Only currently permitted resolution choices are ranked. Income, transfers and demolition can change later effects.`));
    });
    if (legal.has("choose")) view.pending.choices.forEach((choice, index) => {
      const kind = view.pending.kind;
      let score = 0;
      let title = text("跳过效果", "Skip effect");
      let reason = text("保留现有设施，避免不划算的交换或消耗展览馆。", "Keep your establishments rather than make an unfavorable exchange or consume Exhibit Hall.");
      const other = players.find(player => player.player_id === choice.target);
      if (!choice.skip && kind === "tv_station") {
        const coins = Math.min(5, other.coins);
        score = coins + (other === leader ? .2 : 0);
        title = text(`向 ${other.name} 收费`, `Charge ${other.name}`);
        reason = text(`对方有 ${other.coins} 金币，本次最多拿到 ${coins}；收益相同时优先牵制地标领先者。`, `They have ${other.coins} coins, so you can take ${coins}. Ties favor slowing the landmark leader.`);
      } else if (!choice.skip && kind === "demolition_company") {
        score = 8 - view.landmarks[choice.landmark].cost;
        title = text(`拆除 ${landmarkName(choice.landmark)}`, `Demolish ${landmarkName(choice.landmark)}`);
        reason = text(`获得 8 金币，但失去该地标效果并需花 ${view.landmarks[choice.landmark].cost} 金币重建。优先拆低成本地标，仍需考虑现有组合。`, `Gain 8 coins but lose its effect and pay ${view.landmarks[choice.landmark].cost} to rebuild. Prefer a low replacement cost, considering your engine.`);
      } else if (!choice.skip && ["business_center", "moving_company"].includes(kind)) {
        const given = instance(self, choice.give);
        const taken = kind === "business_center" ? instance(other, choice.take) : null;
        score = (taken ? cardValue(self, taken.id) * (taken.closed ? .5 : 1) : 0) - cardValue(self, given.id) * (given.closed ? .5 : 1) - Math.max(0, cardValue(other, given.id)) * .2;
        title = text(`给 ${other.name}：${label(given)}${taken ? `，换入 ${label(taken)}` : ""}`, `Give ${other.name} ${label(given)}${taken ? `; receive ${label(taken)}` : ""}`);
        reason = text(`按双方现有组合评估，组合改善约 ${number(score)}。优先送出贷款公司、低收益或重复牌，避免帮助对手凑成组合。${kind === "moving_company" ? "搬家奖励已在进入选择前发放，本次选择不会再增加 4 金币。" : "装修标记随牌转移。"}`, `Engine improvement estimate: ${number(score)}. Favor giving away debt or low-value duplicates without completing an opponent's engine.${kind === "moving_company" ? " The moving reward was already paid before this choice; selecting a gift does not grant another 4 coins." : " Renovation markers travel with cards."}`);
      } else if (!choice.skip && kind === "renovation_company") {
        const ownOpen = self.cards.filter(card => card.id === choice.card && !card.closed).length;
        const enemyOpen = rivals.reduce((sum, player) => sum + player.cards.filter(card => card.id === choice.card && !card.closed).length, 0);
        const coins = rivals.reduce((sum, player) => sum + Math.min(player.coins, player.cards.filter(card => card.id === choice.card && !card.closed).length), 0);
        score = coins + enemyOpen * .3 - ownOpen * 2;
        title = text(`装修 ${name(choice.card)}`, `Renovate ${name(choice.card)}`);
        reason = text(`新停业对手 ${enemyOpen} 张、自有 ${ownOpen} 张，最多收 ${coins} 金币。优先影响对手而不封住自己的引擎；已停业牌不重复收费。`, `Newly closes ${enemyOpen} opposing and ${ownOpen} own cards, collecting at most ${coins} coins. Favor disrupting opponents without shutting your own engine. Already closed cards do not pay again.`);
      } else if (!choice.skip && kind === "exhibit_hall") {
        const card = instance(self, choice.uid);
        score = (card.closed ? 0 : payout(self, card.id)) - view.catalog.exhibit_hall.cost;
        title = text(`展览馆触发 ${label(card)}`, `Exhibit: activate ${label(card)}`);
        reason = text(`本次效果估值 ${number(score + view.catalog.exhibit_hall.cost)}，但会退回价值 ${view.catalog.exhibit_hall.cost} 金币的展览馆。${card.closed ? "目标只会复业，不支付收入。" : "比较即时收益与保留展览馆的后续机会。"}`, `Effect estimate: ${number(score + view.catalog.exhibit_hall.cost)}, but you return Exhibit Hall (cost ${view.catalog.exhibit_hall.cost}).${card.closed ? " The target only reopens and pays nothing." : " Weigh the immediate effect against keeping Exhibit Hall."}`);
      }
      add(score, { type: "choose", choice: index }, title, reason);
    });
    if (legal.has("build")) remaining.filter(landmark => view.landmarks[landmark].cost <= self.coins).forEach(landmark => {
      let score = 2 + self.landmarks.length + (urgent ? 3 : 0);
      if (remaining.length === 1) score = 10000;
      if (landmark === "train_station") score += Math.max(0, rollValue(2) - rollValue(1)) * 4;
      if (landmark === "harbor") score += self.cards.filter(card => ["sushi_bar", "mackerel_boat", "tuna_boat"].includes(card.id)).length * 2;
      if (landmark === "shopping_mall") score += (count(self, "shop") + count(self, "restaurant")) * .5;
      if (landmark === "amusement_park" && has(self, "train_station")) score += 1;
      if (landmark === "radio_tower") score += 1.5;
      if (landmark === "airport") score += 3;
      add(score, { type: "build", landmark }, text(`建造 ${landmarkName(landmark)}`, `Build ${landmarkName(landmark)}`), remaining.length === 1 ? text("这是最后一座未建地标，现在支付费用即可立即获胜，优先于任何设施或存钱。", "This is your last unbuilt landmark. Paying now wins immediately, ahead of any establishment or saving." ) : text(`支付 ${view.landmarks[landmark].cost} 金币后剩 ${self.coins - view.landmarks[landmark].cost}。${view.landmarks[landmark].effect_zh}${urgent ? "对手已接近胜利，需加速地标进度。" : "地标推进胜利，但也会占用本回合唯一的建造机会。"}`, `Pay ${view.landmarks[landmark].cost}, leaving ${self.coins - view.landmarks[landmark].cost} coins. ${view.landmarks[landmark].effect}${urgent ? " An opponent is close to winning, so accelerate landmarks." : " This advances victory but uses your one build this turn."}`));
    });
    if (legal.has("buy")) Object.entries(view.supply).forEach(([cardId, stock]) => {
      const data = view.catalog[cardId];
      if (!stock || data.cost > self.coins || (data.color === "purple" && owned(self, cardId))) return;
      const value = cardValue(self, cardId);
      let score = value > 0 ? 1 + value * 5 / Math.max(1, data.cost) - self.landmarks.length * .3 : -1.5;
      if (remaining.length === 1 || urgent) score -= 3;
      if (cardId === "loan_office") score = target && self.coins < view.landmarks[target].cost && self.coins + 5 >= view.landmarks[target].cost ? 4 : -1;
      const warning = data.rolls.every(total => total > 6) && !has(self, "train_station") && data.color !== "blue" && data.color !== "red" ? text("没有火车站，当前不能自己掷出所需点数。", "Without Train Station, you cannot currently roll its activation total yourself.") : "";
      add(score, { type: "buy", card: cardId }, text(`购买 ${name(cardId)}`, `Buy ${name(cardId)}`), text(`费用 ${data.cost}，购买后剩 ${self.coins - data.cost} 金币，库存 ${stock}。按当前组合和可选骰数，每轮收益上限式估值约 ${number(value)}；未假定对手一定选择最利于你的骰数。`, `Cost ${data.cost}, leaving ${self.coins - data.cost} coins; stock ${stock}. With current combinations and available dice, optimistic per-round income estimate: ${number(value)}. Opponents may choose different dice.`), warning || (cardId === "loan_office" ? text("现在获得 5 金币，但以后触发 5/6 点需支付 2；这消耗本回合建造机会，不能立刻再建地标。", "Receive 5 coins now, but future 5/6 activations cost 2. This uses your build, so you cannot immediately build a landmark too.") : (language === "en" ? data.effect : data.effect_zh)));
    });
    if (legal.has("pass")) {
      const airport = has(self, "airport");
      const saving = target ? Math.max(0, view.landmarks[target].cost - self.coins - (airport ? 10 : 0)) : 0;
      const engine = self.cards.reduce((sum, card) => sum + cardValue(self, card.id) * (card.closed ? .5 : 1), 0);
      add(airport ? 6 + (remaining.length === 1 ? 3 : 0) : target && self.coins < view.landmarks[target].cost && (engine >= 2.5 || urgent || remaining.length === 1) ? 4 : -.5, { type: "pass" }, text(airport ? "不建造，机场获得 10 金币" : "不建造，保留金币", airport ? "Build nothing: Airport +10 coins" : "Build nothing: save coins"), text(`不花钱，${airport ? `现金变为 ${self.coins + 10}` : `保留 ${self.coins} 金币`}。${target ? `距${landmarkName(target)}还差 ${saving} 金币。` : ""}本回合不会建造，需等下一回合再购买。`, `Spend nothing and ${airport ? `reach ${self.coins + 10}` : `keep ${self.coins}`} coins.${target ? ` ${saving} more needed for ${landmarkName(target)}.` : ""} You forgo this turn's build and must wait until a later turn to buy.`));
    }
    if (legal.has("invest")) [false, true].forEach(invest => {
      if (invest && self.coins < 1) return;
      const affordableGoal = target && self.coins >= view.landmarks[target].cost && self.coins - 1 < view.landmarks[target].cost;
      const value = cardValue(self, "tech_startup");
      add(invest ? (has(self, "train_station") && !affordableGoal && self.coins >= 8 ? 2 : -1) : 0, { type: "invest", invest }, text(invest ? "投资科技公司 1 金币" : "跳过投资，保留现金", invest ? "Invest 1 coin in Tech Startup" : "Skip investment: keep cash"), text(invest ? `投资从 ${self.investment} 增至 ${self.investment + 1}，触发时每位对手多付最多 1 金币，但投资无法取回。现有科技收益估值 ${number(value)}。${affordableGoal ? "这一金币会使下一座地标暂时买不起。" : "只有掷到触发点数才会回本。"}` : "保留可用于地标的现金；尤其适合还不能掷两骰、现金紧张或接近建成最后地标时。", invest ? `Investment rises from ${self.investment} to ${self.investment + 1}, collecting up to 1 extra per opponent on activation, but it is irreversible. Current Tech income estimate: ${number(value)}.${affordableGoal ? " This coin would put your next landmark out of reach." : " It only repays when activated."}` : "Keep spendable cash for landmarks, especially without two dice, with little cash, or near your final landmark."));
    });
    result.items.sort((first, second) => second.score - first.score);
    result.items.forEach((item, index) => { item.priority = index + 1; });
    result.notes.push(text("估值近似处理结算顺序与复杂连锁，装修牌本次只复业；请结合卡面核对。所有建议都需要你回到棋盘手动选择。", "Estimates approximate resolution order and complex chains. Closed cards only reopen on activation. Check card effects and make your choice on the board."));
    return result;
  };
})();
