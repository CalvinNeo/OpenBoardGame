(function () {
  "use strict";

  window.getMachiKoroHints = function (view, language = "zh") {
    const text = (zh, en) => language === "en" ? en : zh;
    const result = { status: "lobby", summary: text("先在 Room Control 准备并开始游戏。", "Ready up and start the game in Room Control."), situation: "", items: [], notes: [] };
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
    result.situation = text(`金币 ${self.coins} · 地标 ${self.landmarks.length}/${view.landmark_ids.length}${target ? ` · ${landmarkName(target)}${view.landmarks[target].cost > self.coins ? `还差 ${view.landmarks[target].cost - self.coins} 金币` : "已买得起"}` : ""}${urgent ? ` · ${leader.name} 只差一座地标` : ""}`, `${self.coins} coins · ${self.landmarks.length}/${view.landmark_ids.length} landmarks${target ? ` · ${landmarkName(target)}: ${view.landmarks[target].cost > self.coins ? `${view.landmarks[target].cost - self.coins} coins short` : "affordable"}` : ""}${urgent ? ` · ${leader.name} needs one more landmark` : ""}`);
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
      const stages = { roll: ["选择掷一骰还是两骰", "Choose how many dice to roll"], reroll: ["决定保留还是重掷", "Keep these dice or reroll"], harbor: ["比较原点数和港口加二", "Compare this total with Harbor's +2"], income: ["选择先结算哪张设施", "Choose which establishment resolves first"], choose: ["选择这次效果的目标", "Choose a target for this effect"], build: ["本回合可买一张设施、建一座地标或存钱", "Buy one establishment, build one landmark, or save"], invest: ["决定是否投资一金币", "Decide whether to invest one coin"] };
      result.summary = view.phase === "roll" && !has(self, "train_station") ? text("先掷一骰，再结算设施收入。", "Roll one die, then resolve establishment income.") : text(...(stages[view.phase] || ["选择当前行动", "Choose your next action"])) + text("，越靠前越推荐。", ", best first.");
      result.notes.push(text("只参考公开局势，不能预测骰点。", "Based on the visible position, not a prediction of the dice."));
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
      const productive = self.cards.filter(card => !card.closed && view.catalog[card.id].color !== "red" && payout(self, card.id) > 0 && probability(view.catalog[card.id].rolls, dice, has(self, "harbor")) > 0);
      const names = [...new Set(productive.map(card => name(card.id)))].slice(0, 3).join(text("、", ", "));
      const preferred = !has(self, "train_station") || rollValue(dice) >= rollValue(dice === 1 ? 2 : 1);
      const opening = names ? text(`能争取触发${names}`, `Can activate ${names}`) : text("当前没有能直接赚钱的自有设施", "None of your open establishments can currently earn directly");
      const comparison = preferred ? text("，结合对手收费，比另一种骰数更合适", ", and fits the current income and opposing fees at least as well as the other dice count") : text("，但考虑对手收费和现有组合，另一种骰数更合适", ", but the other dice count better fits your engine and opposing fees");
      const reason = !has(self, "train_station") ? text(`${opening}，还没有火车站，只能掷一骰。`, `${opening}. Without Train Station, one die is your only option.`) : `${opening}${comparison}${text("。", ".")}`;
      return reason + (type === "reroll" ? text("重掷会放弃当前全部骰子。", " Rerolling gives up all current dice.") : dice === 2 && has(self, "amusement_park") ? text("游乐园还能在对子时给你额外回合。", " Amusement Park also rewards doubles with an extra turn.") : "");
    }
    const diceOptions = has(self, "train_station") ? [1, 2] : [1];
    ["roll", "reroll"].forEach(type => {
      if (!legal.has(type)) return;
      diceOptions.forEach(dice => add(rollValue(dice) - (type === "reroll" ? .05 : 0), { type, dice }, text(`${type === "roll" ? "掷" : "重掷"}${dice === 1 ? "一" : "两"}颗骰子`, `${type === "roll" ? "Roll" : "Reroll"} ${dice}`), rollReason(dice, type)));
    });
    if (legal.has("keep")) {
      const total = view.dice.reduce((sum, die) => sum + die, 0);
      const value = Math.max(outcome(total).score, has(self, "harbor") && total >= 10 ? outcome(total + 2).score : -Infinity);
      const doubles = view.dice.length === 2 && view.dice[0] === view.dice[1] && has(self, "amusement_park");
      const score = value + (doubles ? 2 : 0);
      add(score, { type: "keep" }, text(`保留 ${total} 点`, `Keep ${total}`), doubles ? text("保住这次对子，就能用游乐园再行动一回合。", "Keeping these doubles preserves an extra turn from Amusement Park.") : score >= Math.max(...diceOptions.map(rollValue)) ? text("当前点数对你的设施和收费负担较有利，不必冒险重掷。", "This total already suits your establishments and fees, so there is little reason to risk a reroll.") : text("保留可以避免重掷风险，但目前组合更值得争取其他点数。", "Keeping avoids reroll risk, but your current engine gives you reason to try for another total."));
    }
    if (legal.has("harbor")) [false, true].forEach(bonus => {
      const total = view.total + (bonus ? 2 : 0);
      const value = outcome(total);
      const matches = [...new Set(self.cards.filter(card => !card.closed && view.catalog[card.id].color !== "red" && view.catalog[card.id].rolls.includes(total)).map(card => name(card.id)))].slice(0, 3);
      add(value.score, { type: "harbor", add: bonus }, text(`${bonus ? "港口加二 →" : "保留"} ${total}`, `${bonus ? "Harbor +2 →" : "Keep"} ${total}`), text(`${matches.length ? `可触发${matches.join("、")}` : "没有自有设施在这个点数触发"}，对手红色设施先收 ${value.fee} 金币。`, `${matches.length ? `Activates ${matches.join(", ")}` : "None of your establishments activate at this total"}. Opposing red cards charge ${value.fee} coins first.`));
    });
    if (legal.has("activate")) view.income_choices.forEach(uid => {
      const card = instance(self, uid);
      const value = card.closed ? .1 : payout(self, card.id);
      const tuna = card.id === "tuna_boat" && !view.tuna_roll?.length;
      const special = { loan_office: text(`先付最多 ${Math.min(2, self.coins)} 金币，再处理后续收入，避免后来赚的钱被扣走。`, `Pay up to ${Math.min(2, self.coins)} coins before later income arrives.`), park: text(`你现在有 ${self.coins} 金币，均分后每人会有 ${Math.ceil(players.reduce((sum, player) => sum + player.coins, 0) / players.length)}，先比较谁会从均分获利。`, `You hold ${self.coins} coins and an equal split would give each player ${Math.ceil(players.reduce((sum, player) => sum + player.coins, 0) / players.length)}. Check who benefits before resolving.`), demolition_company: text("接下来必须选一座地标拆除换八金币，先考虑要保留的地标效果。", "You must next choose a landmark to demolish for eight coins, so consider which effects to preserve."), moving_company: text("先领搬家奖励，接下来必须选一张非紫色设施送给对手。", "Collect the moving reward, then choose a non-Major to give away."), business_center: text("接下来可以用现有设施交换，先看对手有没有能配合你城市的牌。", "A swap comes next. Look for opposing cards that fit your city."), renovation_company: text("接下来选择停业类型，优先影响对手而不封住自己的收入。", "Choose a type to close next, favoring disruption that leaves your own income intact."), exhibit_hall: text("接下来可退回展览馆换一次触发，也可以保留它。", "Next, decide whether a one-off activation is worth returning Exhibit Hall."), tv_station: text(`可向一名对手收最多 ${value} 金币，接下来选择付款者。`, `You can take up to ${value} coins from one opponent. Choose the payer next.`) };
      add(value, { type: "activate", uid }, text(`结算 ${label(card)}`, `Resolve ${label(card)}`), card.closed ? text("这次只复业，暂时没有收入。", "This only reopens the card, so it pays nothing now.") : tuna ? text("金枪鱼额外骰还没掷，具体收入要等结果，不能当成固定七金币。", "The extra Tuna Boat dice have not been rolled, so its income is not a fixed seven coins.") : special[card.id] || text(`按当前设施组合，这次可收 ${value} 金币。`, `With your current establishments, this activation can earn ${value} coins.`));
    });
    if (legal.has("choose")) view.pending.choices.forEach((choice, index) => {
      const kind = view.pending.kind;
      let score = 0;
      let title = text("跳过效果", "Skip effect");
      let reason = kind === "exhibit_hall" ? text("保留展览馆，不为这次效果消耗一张七金币设施。", "Keep Exhibit Hall rather than spend a seven-coin establishment on this effect.") : text("不换牌，保留现有设施。", "Make no exchange and keep your cards.");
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
        const givingDebt = given.id === "loan_office";
        reason = kind === "moving_company"
          ? text(`${givingDebt ? "送走贷款公司可免去以后的扣款" : `送出后会失去${name(given.id)}的后续效果`}，搬家奖励已经到账，不会再领一次。`, `${givingDebt ? "Giving away Loan Office removes future payments" : `You give up future effects from ${name(given.id)}`}. The moving coins were already paid, not awarded again.`)
          : text(`${givingDebt ? "送走贷款公司能免去后续扣款" : `交出${name(given.id)}的后续效果`}，换入${name(taken.id)}${taken.closed ? "后还要等它先复业" : "来配合现有城市"}。`, `${givingDebt ? "Giving away Loan Office removes future payments" : `Give up future effects from ${name(given.id)}`} and receive ${name(taken.id)}${taken.closed ? ", which must reopen before it can earn" : " for your city"}.`);
      } else if (!choice.skip && kind === "renovation_company") {
        const ownOpen = self.cards.filter(card => card.id === choice.card && !card.closed).length;
        const enemyOpen = rivals.reduce((sum, player) => sum + player.cards.filter(card => card.id === choice.card && !card.closed).length, 0);
        const coins = rivals.reduce((sum, player) => sum + Math.min(player.coins, player.cards.filter(card => card.id === choice.card && !card.closed).length), 0);
        score = coins + enemyOpen * .3 - ownOpen * 2;
        title = text(`装修 ${name(choice.card)}`, `Renovate ${name(choice.card)}`);
        reason = text(`停业对手 ${enemyOpen} 张、自己 ${ownOpen} 张，最多收 ${coins} 金币${ownOpen ? "，也会中断自己的收入" : "，不影响自己的设施"}。`, `Closes ${enemyOpen} opposing and ${ownOpen} own cards, collecting up to ${coins} coins${ownOpen ? " but interrupting your income too" : " without disrupting your own cards"}.`);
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
      const boats = self.cards.filter(card => ["sushi_bar", "mackerel_boat", "tuna_boat"].includes(card.id)).length;
      const uses = {
        train_station: text("让你能选两骰，争取七点以上的收入，也会碰到对手的高点餐饮。", "Unlocks two dice for income above six, but also exposes you to high-total opposing restaurants."),
        shopping_mall: text(`你已有 ${count(self, "shop") + count(self, "restaurant")} 张商店或餐饮，它们收入时能多收钱。`, `You own ${count(self, "shop") + count(self, "restaurant")} shops or restaurants that can earn extra on activation.`),
        amusement_park: has(self, "train_station") ? text("你已有火车站，可以掷两骰争取对子额外回合。", "With your Train Station, you can roll two dice to pursue extra turns on doubles.") : text("推进地标进度，但还没有火车站，暂时无法掷两骰触发额外回合。", "Advances victory, but without Train Station you cannot yet roll two dice for its extra turn."),
        radio_tower: text("让你能放弃不利骰点再掷一次，减少空过或被餐饮收费的机会。", "Lets you try again after a poor roll, helping avoid missed income or restaurant fees."),
        harbor: text(boats ? `启用已有的 ${boats} 张船只或寿司店，并可在高点数时选择加二。` : "为高点数多一个选择，但你还没有需要港口的渔船或寿司店。", boats ? `Enables your ${boats} boats or Sushi Bars and offers +2 on high rolls.` : "Adds a choice on high rolls, though you do not yet own boats or Sushi Bars that need it."),
        airport: text("之后不建造的回合可领十金币，适合为剩余昂贵地标存钱。", "Future turns spent building nothing earn ten coins, helping save for expensive remaining landmarks.")
      };
      add(score, { type: "build", landmark }, text(`建造 ${landmarkName(landmark)}`, `Build ${landmarkName(landmark)}`), remaining.length === 1 ? text("现在付款就能直接获胜。", "Paying now wins immediately.") : `${uses[landmark]}${urgent ? text("对手只差一座地标，别再拖慢进度。", " An opponent needs only one more landmark, so keep the race moving.") : ""}`);
    });
    function purchaseReason(cardId) {
      const data = view.catalog[cardId];
      const pairings = { cheese_factory: ["animal", 3], furniture_factory: ["resource", 3], produce_market: ["grain", 2], food_warehouse: ["restaurant", 2] };
      if (pairings[cardId]) {
        const [category, rate] = pairings[cardId];
        const amount = count(self, category);
        return text(`已有 ${amount} 张配套设施，这张牌触发时可收 ${amount * rate} 金币${amount ? "，能直接接上现有组合" : "，需要先补配套才有收入"}。`, `Your ${amount} matching establishments would pay ${amount * rate} coins on activation${amount ? ", fitting your existing engine" : ", so it needs support before it can earn"}.`);
      }
      if (["corn_field", "general_store"].includes(cardId) && self.landmarks.length >= 2) return text(`你已建 ${self.landmarks.length} 座地标，这张牌目前不会产生收入。`, `With ${self.landmarks.length} landmarks already built, this card currently pays nothing.`);
      if (["sushi_bar", "mackerel_boat", "tuna_boat"].includes(cardId) && !has(self, "harbor")) return text("你还没有港口，买下后也暂时不能靠它赚钱。", "Without Harbor, buying it will not produce income yet.");
      if (cardId === "loan_office") return text("现在拿五金币，但以后触发要付两金币，而且本回合不能再建地标。", "Get five coins now, but later activations cost two and you cannot build a landmark this turn too.");
      if (cardId === "flower_shop") return text(`你有 ${owned(self, "flower_garden")} 张花田，配合${has(self, "shopping_mall") ? "购物中心" : "花店"}每次共可收 ${payout(self, cardId)} 金币。`, `Your ${owned(self, "flower_garden")} Flower Gardens${has(self, "shopping_mall") ? " and Shopping Mall" : ""} would pay ${payout(self, cardId)} coins per activation.`);
      if (cardId === "winery") return text(`你有 ${owned(self, "vineyard")} 张葡萄园，触发时可收 ${payout(self, cardId)} 金币，但之后要停业一次。`, `Your ${owned(self, "vineyard")} Vineyards would pay ${payout(self, cardId)} coins, but the Winery must then close once.`);
      if (cardId === "soda_bottling_plant") return text(`全场已有 ${players.reduce((sum, player) => sum + count(player, "restaurant"), 0)} 张餐饮，触发时能按这些设施收钱。`, `The table has ${players.reduce((sum, player) => sum + count(player, "restaurant"), 0)} restaurants to pay from on activation.`);
      if (cardId === "tax_office") return text(`现在有 ${rivals.filter(player => player.coins >= 10).length} 名对手达到十金币门槛，现金越多的对手越怕这张牌。`, `${rivals.filter(player => player.coins >= 10).length} opponents currently meet its ten-coin threshold, making wealthy rivals better targets.`);
      if (cardId === "publisher") return text(`对手合计有 ${rivals.reduce((sum, player) => sum + count(player, "shop") + count(player, "restaurant"), 0)} 张商店或餐饮，可以针对他们的城市收费。`, `Opponents own ${rivals.reduce((sum, player) => sum + count(player, "shop") + count(player, "restaurant"), 0)} shops and restaurants combined for this tax to target.`);
      if (cardId === "demolition_company") return text(self.landmarks.length ? "你已经有地标，触发会被迫拆掉一座，会拖慢胜利进度。" : "你还没有地标可拆，目前触发也拿不到拆迁奖励。", self.landmarks.length ? "You already own landmarks, so activation forces demolition and sets back victory." : "With no landmark to demolish, activation cannot pay a demolition reward yet.");
      if (cardId === "tech_startup") return text("还要继续投资、等十点触发才会回收现金，别因此耽误建地标。", "It needs investment and a ten to return cash, so avoid delaying landmarks for it.");
      if (cardId === "park") return text(`你有 ${self.coins} 金币，现在均分会变成 ${self.coins + payout(self, cardId)}，注意别把领先现金送给对手。`, `You hold ${self.coins} coins and an equal split now would leave ${self.coins + payout(self, cardId)}, so avoid sharing away a cash lead.`);
      if (data.color === "red") return text(`对手掷到 ${data.rolls.join("/")} 时可能付钱给你${cardId === "french_restaurant" || cardId === "private_club" ? "，但要先达到卡上的地标门槛" : "，也会影响他们选几颗骰子"}。`, `Opponents may pay you on ${data.rolls.join("/")}${cardId === "french_restaurant" || cardId === "private_club" ? ", but first must meet its landmark threshold" : ", which can also influence their dice choice"}.`);
      if (data.color === "blue") return text(`能在任何人的 ${data.rolls.join("/")} 点收钱，扩大不依赖自己回合的收入。`, `Earns on anyone's ${data.rolls.join("/")}, adding income outside your own turns.`);
      if (cardId === "moving_company") return text("可把低收益或贷款设施送出去换奖励，但也要避免送给对手有用的配套。", "Can turn weak or debt cards into a moving reward, but avoid completing an opponent's engine.");
      if (cardId === "renovation_company") return text("可封住对手常用设施，但相同类型的自有设施也会停业。", "Can close opponents' key establishments, but your copies of that type close too.");
      if (cardId === "business_center" || cardId === "exhibit_hall") return text("这是换牌或换一次效果的选择，不是稳定现金，先看场上有没有值得换的目标。", "Offers a swap or one-off effect rather than steady cash, so check whether the table offers a worthwhile target.");
      return text(`为自己掷到 ${data.rolls.join("/")} 点增加收入，但会占用本回合建造机会。`, `Adds income on your own ${data.rolls.join("/")}, using this turn's one build.`);
    }
    if (legal.has("buy")) Object.entries(view.supply).forEach(([cardId, stock]) => {
      const data = view.catalog[cardId];
      if (!stock || data.cost > self.coins || (data.color === "purple" && owned(self, cardId))) return;
      const value = cardValue(self, cardId);
      let score = value > 0 ? 1 + value * 5 / Math.max(1, data.cost) - self.landmarks.length * .3 : -1.5;
      if (remaining.length === 1 || urgent) score -= 3;
      if (cardId === "loan_office") score = target && self.coins < view.landmarks[target].cost && self.coins + 5 >= view.landmarks[target].cost ? 4 : -1;
      const warning = data.rolls.every(total => total > 6) && !has(self, "train_station") && data.color !== "blue" && data.color !== "red" ? text("没有火车站，你现在掷不出它的点数。", "Without Train Station you cannot roll its total.") : "";
      add(score, { type: "buy", card: cardId }, text(`购买 ${name(cardId)}`, `Buy ${name(cardId)}`), warning || purchaseReason(cardId));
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
