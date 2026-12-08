(function () {
  "use strict";

  window.getMachiKoroHints = function (view, language = "zh") {
    const text = (zh, en) => language === "en" ? en : zh;
    const result = { status: "lobby", summary: text("开局后，Hint 会列出你现在能做的事。", "Start a game and Hint will list what you can do."), situation: "", items: [], notes: [text("Hint 只看公开局势，不会替你行动。", "Hint uses only public information and never acts for you.")] };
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
    const label = card => `${name(card.id)} #${card.uid}${card.closed ? text("（装修中）", " (closed)") : ""}`;
    if (view.game_over) {
      result.status = "over";
      result.summary = text("游戏已结束，看看各城市的地标。", "The game is over. Check the final landmarks.");
      return result;
    }
    if (!self) {
      result.status = "spectator";
      result.summary = text(`你在旁观，等 ${active?.name || "玩家"} 行动。`, `You are watching. ${active?.name || "Another player"} is acting.`);
      return result;
    }
    const remaining = view.landmark_ids.filter(landmark => !has(self, landmark));
    const target = [...remaining].sort((first, second) => view.landmarks[first].cost - view.landmarks[second].cost)[0];
    const rivals = opponents(self);
    const leader = [...rivals].sort((first, second) => second.landmarks.length - first.landmarks.length || second.coins - first.coins)[0];
    const urgent = leader && leader.landmarks.length >= view.landmark_ids.length - 1;
    result.situation = text(`💰 ${self.coins} · ★ ${self.landmarks.length}/${view.landmark_ids.length}${target ? ` · 目标${landmarkName(target)}，还差 ${Math.max(0, view.landmarks[target].cost - self.coins)}` : ""}${leader ? ` · ${leader.name} 已有 ${leader.landmarks.length} 座` : ""}`, `💰 ${self.coins} · ★ ${self.landmarks.length}/${view.landmark_ids.length}${target ? ` · ${landmarkName(target)}: ${Math.max(0, view.landmarks[target].cost - self.coins)} coins short` : ""}${leader ? ` · ${leader.name} has ${leader.landmarks.length}` : ""}`);
    const add = (score, action, title, ...reasons) => result.items.push({ score, action, title, reasons });
    if (view.phase === "round_summary") {
      result.status = "review";
      result.summary = text("本轮结束，先看看金币和新建了什么。", "Round over. Check the coins and the new buildings.");
      if (legal.has("next_round")) add(1, { type: "next_round" }, "Next Round", text("看完结算再点。", "Check the results, then confirm."));
      else result.notes.unshift(text(`你已确认，等 ${players.filter(player => !view.ready.includes(player.player_id)).map(player => player.name).join("、")}。`, `You have confirmed. Waiting for ${players.filter(player => !view.ready.includes(player.player_id)).map(player => player.name).join(", ")}.`));
    } else if (!legal.size) {
      result.status = "waiting";
      result.summary = text(`${active?.name || "其他玩家"} 正在行动，你还不能操作。`, `${active?.name || "Another player"} is acting, so you cannot act yet.`);
      result.notes.unshift(text("可以先看看市场，计划下一次建造。", "Check the market and plan your next build."));
    } else {
      result.status = "action";
      result.summary = text("这些是你现在能做的事，越靠前越推荐。", "Here is what you can do now, best first.");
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
    function rollReason(dice, type) {
      if (type === "reroll") return text("放弃当前所有骰子，广播塔本回合只能用一次。", "You give up all current dice, and Radio Tower works only once per turn.");
      return text(dice === 1 ? "只掷得到 1–6 点。" : `能掷到 7–12 点${has(self, "amusement_park") ? "，对子还能配合游乐园" : ""}。`, dice === 1 ? "You can only roll 1–6." : `You can reach 7–12${has(self, "amusement_park") ? ", and doubles suit Amusement Park" : ""}.`);
    }
    const diceOptions = has(self, "train_station") ? [1, 2] : [1];
    ["roll", "reroll"].forEach(type => {
      if (!legal.has(type)) return;
      diceOptions.forEach(dice => add(rollValue(dice) - (type === "reroll" ? .05 : 0), { type, dice }, `${type === "roll" ? "Roll" : "Reroll"} ${dice}`, rollReason(dice, type)));
    });
    if (legal.has("keep")) {
      const total = view.dice.reduce((sum, die) => sum + die, 0);
      const value = Math.max(outcome(total).score, has(self, "harbor") && total >= 10 ? outcome(total + 2).score : -Infinity);
      add(value + (view.dice.length === 2 && view.dice[0] === view.dice[1] && has(self, "amusement_park") ? 2 : 0), { type: "keep" }, text(`保留 ${total} 点`, `Keep ${total}`), text("不用再赌一次点数。", "You do not have to gamble on another roll."));
    }
    if (legal.has("harbor")) [false, true].forEach(bonus => {
      const total = view.total + (bonus ? 2 : 0);
      const value = outcome(total);
      add(value.score, { type: "harbor", add: bonus }, text(`${bonus ? "港口加二 →" : "保留"} ${total}`, `${bonus ? "Harbor +2 →" : "Keep"} ${total}`), text(`按 ${total} 点结算：收 ${value.income}，付红色 ${value.fee}。`, `At ${total} you collect ${value.income} and pay ${value.fee} in red fees.`));
    });
    if (legal.has("activate")) view.income_choices.forEach(uid => {
      const card = instance(self, uid);
      const value = card.closed ? .1 : payout(self, card.id);
      add(value, { type: "activate", uid }, text(`结算 ${label(card)}`, `Resolve ${label(card)}`), card.closed ? text("这次只复业，暂时没有收入。", "This only reopens the card, so it pays nothing now.") : text(`这张牌现在能收 ${value} 金币。`, `This card pays ${value} coins now.`));
    });
    if (legal.has("choose")) view.pending.choices.forEach((choice, index) => {
      const kind = view.pending.kind;
      let score = 0;
      let title = text("跳过效果", "Skip effect");
      let reason = text("不换牌，保留现有设施。", "Make no exchange and keep your cards.");
      const other = players.find(player => player.player_id === choice.target);
      if (!choice.skip && kind === "tv_station") {
        const coins = Math.min(5, other.coins);
        score = coins + (other === leader ? .2 : 0);
        title = text(`向 ${other.name} 收费`, `Charge ${other.name}`);
        reason = text(`对方有 ${other.coins} 金币，这次最多拿 ${coins}。`, `They have ${other.coins} coins, so you can take ${coins}.`);
      } else if (!choice.skip && kind === "demolition_company") {
        score = 8 - view.landmarks[choice.landmark].cost;
        title = text(`拆除 ${landmarkName(choice.landmark)}`, `Demolish ${landmarkName(choice.landmark)}`);
        reason = text(`拿 8 金币，但以后要花 ${view.landmarks[choice.landmark].cost} 重建。`, `Gain 8 coins, but rebuilding it later costs ${view.landmarks[choice.landmark].cost}.`);
      } else if (!choice.skip && ["business_center", "moving_company"].includes(kind)) {
        const given = instance(self, choice.give);
        const taken = kind === "business_center" ? instance(other, choice.take) : null;
        score = (taken ? cardValue(self, taken.id) * (taken.closed ? .5 : 1) : 0) - cardValue(self, given.id) * (given.closed ? .5 : 1) - Math.max(0, cardValue(other, given.id)) * .2;
        title = text(`给 ${other.name}：${label(given)}${taken ? `，换入 ${label(taken)}` : ""}`, `Give ${other.name} ${label(given)}${taken ? `; receive ${label(taken)}` : ""}`);
        reason = kind === "moving_company"
          ? text("搬家的 4 金币已经到账，这次只选送哪张。", "The 4 moving coins were already paid, so this only picks the gift.")
          : text("尽量送出用不上的牌，别帮对手凑成组合。", "Give away cards you do not use, and do not complete an opponent's set.");
      } else if (!choice.skip && kind === "renovation_company") {
        const ownOpen = self.cards.filter(card => card.id === choice.card && !card.closed).length;
        const enemyOpen = rivals.reduce((sum, player) => sum + player.cards.filter(card => card.id === choice.card && !card.closed).length, 0);
        const coins = rivals.reduce((sum, player) => sum + Math.min(player.coins, player.cards.filter(card => card.id === choice.card && !card.closed).length), 0);
        score = coins + enemyOpen * .3 - ownOpen * 2;
        title = text(`装修 ${name(choice.card)}`, `Renovate ${name(choice.card)}`);
        reason = text(`对手有 ${enemyOpen} 张会被停业，最多收 ${coins} 金币。`, `It closes ${enemyOpen} opposing cards and collects up to ${coins} coins.`);
      } else if (!choice.skip && kind === "exhibit_hall") {
        const card = instance(self, choice.uid);
        score = (card.closed ? 0 : payout(self, card.id)) - view.catalog.exhibit_hall.cost;
        title = text(`展览馆触发 ${label(card)}`, `Exhibit: activate ${label(card)}`);
        reason = card.closed
          ? text("目标只会复业、不付钱，还要退回展览馆。", "The target only reopens and pays nothing, and you give up Exhibit Hall.")
          : text("用展览馆换这一次效果。", "Trade Exhibit Hall for this one effect.");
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
      add(score, { type: "build", landmark }, text(`建造 ${landmarkName(landmark)}`, `Build ${landmarkName(landmark)}`), remaining.length === 1 ? text("现在付款就能直接获胜。", "Paying now wins immediately.") : text(`付 ${view.landmarks[landmark].cost} 金币，剩 ${self.coins - view.landmarks[landmark].cost}。${urgent ? "对手快赢了，抓紧建地标。" : "地标越多越接近胜利。"}`, `Pay ${view.landmarks[landmark].cost}, leaving ${self.coins - view.landmarks[landmark].cost}.${urgent ? " An opponent is close to winning, so build fast." : " Every landmark brings you closer to winning."}`));
    });
    if (legal.has("buy")) Object.entries(view.supply).forEach(([cardId, stock]) => {
      const data = view.catalog[cardId];
      if (!stock || data.cost > self.coins || (data.color === "purple" && owned(self, cardId))) return;
      const value = cardValue(self, cardId);
      let score = value > 0 ? 1 + value * 5 / Math.max(1, data.cost) - self.landmarks.length * .3 : -1.5;
      if (remaining.length === 1 || urgent) score -= 3;
      if (cardId === "loan_office") score = target && self.coins < view.landmarks[target].cost && self.coins + 5 >= view.landmarks[target].cost ? 4 : -1;
      const warning = data.rolls.every(total => total > 6) && !has(self, "train_station") && data.color !== "blue" && data.color !== "red" ? text(`没有火车站，你现在掷不出它的点数（${data.cost} 金币）。`, `Without Train Station you cannot roll its total (${data.cost} coins).`) : "";
      add(score, { type: "buy", card: cardId }, text(`购买 ${name(cardId)}`, `Buy ${name(cardId)}`), warning || (cardId === "loan_office" ? text("现在拿 5 金币，以后每次触发要付 2。", "Get 5 coins now, but pay 2 each time it triggers.") : text(`花 ${data.cost} 金币，剩 ${self.coins - data.cost}。`, `Pay ${data.cost}, leaving ${self.coins - data.cost}.`)));
    });
    if (legal.has("pass")) {
      const airport = has(self, "airport");
      const saving = target ? Math.max(0, view.landmarks[target].cost - self.coins - (airport ? 10 : 0)) : 0;
      const engine = self.cards.reduce((sum, card) => sum + cardValue(self, card.id) * (card.closed ? .5 : 1), 0);
      add(airport ? 6 + (remaining.length === 1 ? 3 : 0) : target && self.coins < view.landmarks[target].cost && (engine >= 2.5 || urgent || remaining.length === 1) ? 4 : -.5, { type: "pass" }, text(airport ? "不建造，机场获得 10 金币" : "不建造，保留金币", airport ? "Build nothing: Airport +10 coins" : "Build nothing: save coins"), text(`${airport ? `机场给你 10 金币，共 ${self.coins + 10}` : `留着 ${self.coins} 金币`}${target ? `，离${landmarkName(target)}还差 ${saving}` : ""}，下回合再建。`, `${airport ? `Airport pays 10, so you hold ${self.coins + 10}` : `You keep ${self.coins} coins`}${target ? `, ${saving} short of ${landmarkName(target)}` : ""}, and build on a later turn.`));
    }
    if (legal.has("invest")) [false, true].forEach(invest => {
      if (invest && self.coins < 1) return;
      const affordableGoal = target && self.coins >= view.landmarks[target].cost && self.coins - 1 < view.landmarks[target].cost;
      add(invest ? (has(self, "train_station") && !affordableGoal && self.coins >= 8 ? 2 : -1) : 0, { type: "invest", invest }, text(invest ? "投资科技公司 1 金币" : "跳过投资，保留现金", invest ? "Invest 1 coin in Tech Startup" : "Skip investment: keep cash"), text(invest ? (affordableGoal ? "这一金币会让你暂时买不起下一座地标。" : "这枚金币拿不回来，只有掷到点数才回本。") : "现金留给地标更稳妥。", invest ? (affordableGoal ? "This coin puts your next landmark out of reach for now." : "The coin is gone for good and only pays back when it triggers.") : "Keeping the cash for landmarks is safer."));
    });
    result.items.sort((first, second) => second.score - first.score);
    result.items.forEach((item, index) => { item.priority = index + 1; });
    return result;
  };
})();
