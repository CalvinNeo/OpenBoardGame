(() => {
  "use strict";
  const dice = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  const buildingKnowledge = {warehouse: 16, watchtower: 17, workshop: 18, church: 19, market: 20, boarding_house: 21, bank: 22, city_hall: 23};
  const buildingNames = {warehouse: ["仓库", "Warehouse"], watchtower: ["瞭望塔", "Watchtower"], workshop: ["木工坊", "Workshop"], church: ["教堂", "Church"], market: ["市场", "Market"], boarding_house: ["旅馆", "Boarding House"], bank: ["银行", "Bank"], city_hall: ["市政厅", "City Hall"]};
  const animalNames = {cow: ["牛", "Cows"], sheep: ["羊", "Sheep"], pig: ["猪", "Pigs"], chicken: ["鸡", "Chickens"]};
  const knowledgeRules = {
    1: ["同一城市可以放置多座相同建筑。", "Identical buildings may share a city."],
    2: ["每座矿山在每阶段末额外生产一名工人。", "Each mine also produces one worker at each phase end."],
    3: ["每次售货获得两枚银币，取代通常的一枚。", "Each sale earns two silverlings instead of one."],
    4: ["每次售货额外获得一名工人。", "Each sale also earns one worker."],
    5: ["船只可从两个相邻货站取货，1 号与 6 号也相邻。", "Ships may collect from two adjacent depots, with 1 and 6 also adjacent."],
    6: ["每回合一次的购买也可选择编号货站，仍花两枚银币。", "Your once-per-turn purchase may use any depot, still costing two silverlings."],
    7: ["动物计分时，每块参与计分的板块额外得一分，包含再次计分的旧板块。", "Each animal tile being scored earns one extra point, including rescored tiles."],
    8: ["每名工人可调整最多两点骰值，取代通常的一点。", "Each worker adjusts a die by up to two steps instead of one."],
    9: ["放置建筑时可免费调整最多一点骰值。", "Placing a building has a free die adjustment of up to one step."],
    10: ["放置船只或动物时可免费调整最多一点骰值。", "Placing a ship or animal has a free die adjustment of up to one step."],
    11: ["放置城堡、矿山或知识时可免费调整最多一点骰值。", "Placing a castle, mine or knowledge tile has a free adjustment of up to one step."],
    12: ["从编号货站拿板块时可免费调整最多一点骰值。", "Taking a tile from a numbered depot has a free adjustment of up to one step."],
    13: ["取工人行动额外获得一枚银币，旅馆奖励不适用。", "The gain-workers action also earns one silverling. Boarding houses do not trigger this."],
    14: ["取工人行动获得四名工人，取代通常的两名。", "The gain-workers action earns four workers instead of two."],
    15: ["终局时，每种售出过的货物得三分。", "At game end, score three points per different goods type sold."],
    24: ["终局时，领地中每种动物得四分。", "At game end, score four points per different animal type on your estate."],
    25: ["终局时，每件已售货物得一分。", "At game end, score one point per goods tile sold."],
    26: ["终局时，每块已取得的整色奖励得两分。", "At game end, score two points per colour award claimed."]
  };
  for (const [building, number] of Object.entries(buildingKnowledge)) knowledgeRules[number] = [`终局时，领地中每座${buildingNames[building][0]}得四分。`, `At game end, score four points per ${buildingNames[building][1]} on your estate.`];
  function getBurgundyKnowledge(language = "en") {
    return Object.fromEntries(Object.entries(knowledgeRules).map(([number, descriptions]) => [number, descriptions[language === "zh" ? 0 : 1]]));
  }
  function tileName(tile, text) {
    if (tile.kind === "building") return text(...buildingNames[tile.building]);
    if (tile.kind === "animal") return text(`${tile.count} 只${animalNames[tile.animal][0]}`, `${tile.count} ${animalNames[tile.animal][1]}`);
    if (tile.kind === "knowledge") return text(`知识 ${tile.number}`, `Knowledge ${tile.number}`);
    return {castle: text("城堡", "Castle"), ship: text("船只", "Ship"), mine: text("矿山", "Mine")}[tile.kind] || tile.name;
  }
  const total = values => values.reduce((sum, value) => sum + value, 0);
  const tech = (owner, number) => owner.knowledge.includes(number);
  function canPlace(owner, tile, cell) {
    return !cell.tile && cell.kind === tile.kind && cell.neighbors.some(index => owner.estate[index].tile) &&
      (tile.kind !== "building" || tech(owner, 1) || !owner.estate.some(existing => existing.region === cell.region && existing.tile?.building === tile.building));
  }
  function workerCost(owner, die, cell, tile) {
    const difference = Math.abs(owner.dice[die] - cell.number);
    const discount = tile.kind === "building" ? tech(owner, 9) : ["ship", "animal"].includes(tile.kind) ? tech(owner, 10) : tech(owner, 11);
    return Math.ceil(Math.max(0, Math.min(difference, 6 - difference) - Number(discount)) / (tech(owner, 8) ? 2 : 1));
  }
  function knowledgePoints(owner, number) {
    const tiles = owner.estate.flatMap(cell => cell.tile ? [cell.tile] : []);
    if (number === 15) return 3 * owner.sold.filter(Boolean).length;
    if (number === 24) return 4 * new Set(tiles.filter(tile => tile.kind === "animal").map(tile => tile.animal)).size;
    if (number === 25) return total(owner.sold);
    if (number === 26) return 2 * owner.bonus_tiles.length;
    const building = Object.keys(buildingKnowledge).find(kind => buildingKnowledge[kind] === number);
    return building ? 4 * tiles.filter(tile => tile.building === building).length : 0;
  }
  function evaluateTile(context, tile, cell) {
    const {view, owner, text} = context;
    const reasons = [];
    let value = 2;
    let points = 0;
    const region = owner.estate.filter(hex => hex.region === cell.region);
    const remaining = region.filter(hex => !hex.tile).length;
    if (remaining === 1) {
      const sizePoints = region.length * (region.length + 1) / 2;
      const phasePoints = 12 - view.stage * 2;
      points += sizePoints + phasePoints;
      reasons.push(text(`完成 ${region.length} 格区域，得 ${sizePoints} 分 + 本阶段奖励 ${phasePoints} 分。`, `Complete this ${region.length}-hex region for ${sizePoints} point${sizePoints === 1 ? "" : "s"} plus the phase bonus of ${phasePoints}.`));
    } else {
      value += 3 / (remaining - 1);
      reasons.push(text(`同色区域还差 ${remaining - 1} 格，越早完成奖励越高。`, `This region needs ${remaining - 1} more hexes, and finishing early earns more.`));
    }
    const colourLeft = owner.estate.filter(hex => hex.kind === tile.kind && !hex.tile).length;
    const claimed = view.bonuses[tile.kind]?.length || 0;
    if (colourLeft === 1 && claimed < 2) {
      const bonus = view.players.length + (claimed === 0 ? 3 : 0);
      points += bonus;
      reasons.push(text(`完成整种颜色，拿第 ${claimed + 1} 份颜色奖励 ${bonus} 分。`, `Finish the whole colour and claim its ${claimed === 0 ? "first" : "second"} bonus for ${bonus} points.`));
    }
    if (claimed < 2 && colourLeft <= 2 && view.players.some(other => other.player_id !== owner.player_id && other.estate.filter(hex => hex.kind === tile.kind && !hex.tile).length <= 1)) {
      value += 2;
      reasons.push(text("对手也快完成这种颜色，早点建可以抢奖励。", "An opponent is close to finishing this colour too, so build now to contest the bonus."));
    }
    const unlocked = cell.neighbors.filter(index => {
      const neighbor = owner.estate[index];
      return !neighbor.tile && !neighbor.neighbors.some(adjacent => owner.estate[adjacent].tile);
    }).length;
    value += unlocked * .45;
    const effectIndex = reasons.length;
    if (tile.kind === "animal") {
      const matching = region.flatMap(hex => hex.tile?.animal === tile.animal ? [hex.tile] : []);
      const livestock = tile.count + total(matching.map(existing => existing.count)) + (tech(owner, 7) ? matching.length + 1 : 0);
      points += livestock;
      reasons.push(text(`同牧场 ${matching.length} 块同类动物一起计分，共 ${livestock} 分。`, `Rescore ${matching.length} matching animal tiles in this pasture for ${livestock} livestock points.`));
      if (tech(owner, 24) && !owner.estate.some(hex => hex.tile?.animal === tile.animal)) {
        value += 4;
        reasons.push(text("新增一种动物，知识 24 让终局多 4 分。", "A new animal type adds 4 end-game points from knowledge 24."));
      }
    } else if (tile.kind === "mine") {
      const income = 6 - view.stage;
      value += income * 1.7;
      reasons.push(text(`还有 ${income} 次阶段末收入，共 ${income} 枚银币${tech(owner, 2) ? `和 ${income} 名工人` : ""}。`, `${income} phase-end payouts left, worth ${income} silverlings${tech(owner, 2) ? ` and ${income} workers` : ""}.`));
      if (tech(owner, 2)) value += income;
    } else if (tile.kind === "castle") {
      value += 6;
      reasons.push(text("马上多一个任意骰值的行动。", "You get an extra action with any die value."));
    } else if (tile.kind === "ship") {
      const held = owner.goods.filter(Boolean).length;
      const cargo = Math.max(0, ...view.depots.slice(1).map(depot => {
        const types = [...new Set(depot.goods)];
        return total(types.filter(number => owner.goods[number - 1]).map(number => depot.goods.filter(good => good === number).length)) +
          total(types.filter(number => !owner.goods[number - 1]).map(number => depot.goods.filter(good => good === number).length).sort((left, right) => right - left).slice(0, 3 - held));
      }));
      value += 2 + cargo * 1.2;
      const finalRound = view.stage === 5 && view.round === 5;
      if (!finalRound) value += 2;
      reasons.push(text(`一个货站最多能取回 ${cargo} 件货物${finalRound ? "" : "，还能提前下轮顺序"}。`, `One depot can supply up to ${cargo} goods${finalRound ? "" : ", and the ship moves you earlier next round"}.`));
    } else if (tile.kind === "building") {
      if (tile.building === "watchtower") { points += 4; reasons.push(text("瞭望塔立即得 4 分。", "The watchtower scores 4 points at once.")); }
      else if (tile.building === "bank") { value += 3; reasons.push(text("银行立即给 2 枚银币。", "The bank gives 2 silverlings at once.")); }
      else if (tile.building === "boarding_house") { value += owner.workers < 3 ? 5 : 2; reasons.push(text("旅馆立即给 4 名工人。", "The boarding house gives 4 workers at once.")); }
      else {
        const builtOwner = {...owner, estate: owner.estate.map(hex => hex.id === cell.id ? {...hex, tile} : hex)};
        const useful = tile.building === "city_hall" ? owner.storage.some(stored => stored.id !== tile.id && builtOwner.estate.some(hex => canPlace(builtOwner, stored, hex))) :
          tile.building === "warehouse" ? owner.goods.some(Boolean) : view.depots.slice(1).some(depot => depot.tiles.some(offered =>
            tile.building === "workshop" ? offered.kind === "building" : tile.building === "church" ? ["castle", "mine", "knowledge"].includes(offered.kind) : ["ship", "animal"].includes(offered.kind)));
        value += useful ? 4 : .5;
        const bonus = {city_hall: text("可免费放一块仓储板块", "Place another stored tile for free"), warehouse: text("可免费卖一类货物", "Sell one goods type for free"), workshop: text("可免费拿一块建筑", "Take a building for free"), church: text("可免费拿城堡、矿山或知识", "Take a castle, mine or knowledge tile for free"), market: text("可免费拿船只或动物", "Take a ship or animal tile for free")}[tile.building];
        reasons.push(text(`${bonus}${useful ? "，现在有合适的目标。" : "，但当前没有可用目标。"}`, `${bonus}${useful ? ". A suitable target is available now." : ", but no suitable target is available now."}`));
      }
      if (tech(owner, buildingKnowledge[tile.building])) {
        value += 4;
        reasons.push(text("对应建筑知识让终局多 4 分。", "Your matching building knowledge adds 4 end-game points."));
      }
    } else if (tile.kind === "knowledge") {
      const contribution = knowledgePoints(owner, tile.number);
      value += tile.number >= 15 ? contribution : Math.max(1, 6 - view.stage);
      const description = knowledgeRules[tile.number];
      reasons.push(text(`知识 ${tile.number}：${description[0]}${tile.number >= 15 ? ` 按现在的领地和记录是 ${contribution} 分。` : ""}`, `Knowledge ${tile.number}: ${description[1]}${tile.number >= 15 ? ` It is worth ${contribution} points on your current estate and records.` : ""}`));
    }
    if (unlocked && reasons.length < 3) reasons.push(text(`新连通 ${unlocked} 个空格，以后更好放。`, `Opens up ${unlocked} empty hexes for later.`));
    const highlights = remaining === 1 ? reasons.slice(0, Math.min(effectIndex, 2)) : [];
    if (highlights.length < 2 && reasons[effectIndex]) highlights.push(reasons[effectIndex]);
    return {value: value + points, reasons, reason: highlights.join(" ") || reasons[0]};
  }
  function evaluateOption(context, option) {
    const {view, owner, text} = context;
    const action = option.action;
    const type = action.type;
    const reasons = [];
    const warnings = [];
    let reason = "";
    let title = "";
    let value = 0;
    if (type === "place") {
      const tile = owner.storage.find(stored => stored.id === action.tile);
      const cell = owner.estate[action.cell];
      if (!tile || !cell) return null;
      const outcome = evaluateTile(context, tile, cell);
      value = outcome.value + (owner.storage.length === 3 ? 3 : 0);
      const location = Number.isInteger(cell.r) && Number.isInteger(cell.q) ? text(`领地第 ${cell.r + 4} 行第 ${cell.q - Math.max(-3, -cell.r - 3) + 1} 格`, `estate row ${cell.r + 4}, space ${cell.q - Math.max(-3, -cell.r - 3) + 1}`) : text(`第 ${cell.id + 1} 格`, `hex ${cell.id + 1}`);
      title = text(`将 ${tile.emoji} ${tileName(tile, text)} 放到${location}`, `Place ${tile.emoji} ${tileName(tile, text)} on ${location}`);
      reason = outcome.reason;
      reasons.push(...outcome.reasons);
      if (owner.storage.length === 3) { reasons.push(text("仓储已满，先放一块腾出位置。", "Storage is full, so building frees a slot.")); warnings.push(reasons.at(-1)); }
    } else if (type === "take" || type === "buy") {
      const tile = view.depots.find(depot => depot.id === action.depot)?.tiles.find(offered => offered.id === action.tile);
      if (!tile) return null;
      const targets = owner.estate.filter(cell => canPlace(owner, tile, cell));
      const best = targets.map(cell => ({cell, outcome: evaluateTile(context, tile, cell)})).sort((left, right) => right.outcome.value - left.outcome.value)[0];
      const remainingDice = owner.used.flatMap((used, index) => !used && index !== action.die ? [index] : []);
      const canBuild = targets.some(cell => remainingDice.some(die => workerCost(owner, die, cell, tile) <= owner.workers - (option.workers || 0)));
      value = best ? best.outcome.value * .6 - owner.storage.length * 1.3 : -10;
      title = text(`从${action.depot ? `货站 ${action.depot}` : "黑市"}${type === "buy" ? "购买" : "拿取"} ${tile.emoji} ${tileName(tile, text)}`, `${type === "buy" ? "Buy" : "Take"} ${tile.emoji} ${tileName(tile, text)} · ${action.depot ? `depot ${action.depot}` : "black depot"}`);
      if (best) reasons.push(text(`放下后：${best.outcome.reasons[0]}`, `Once placed: ${best.outcome.reasons[0]}`));
      else reasons.push(text("现在没有能放下它的空格，之后也不一定放得下。", "No empty hex fits it now, and it may remain unplaceable later."));
      reasons.push(text(canBuild ? `拿取后还有骰子能放下它${view.pending ? "，但要先处理即时奖励" : ""}。` : "拿了不会自动放，剩余骰子放不下它。", canBuild ? `A remaining die can still place it${view.pending ? " once you resolve the pending bonus" : ""}.` : "Taking does not place it, and no remaining die can afford it."));
      reason = best ? text(`之后建成时：${best.outcome.reason}`, `After a separate placement: ${best.outcome.reason}`) : reasons[0];
      if (!canBuild || view.pending) warnings.push(reasons.at(-1));
      if (!canBuild && view.stage === 5 && view.round === 5) {
        value -= 30;
        reasons.push(text("这是最后一轮，之后没机会放，仓储板块终局不计分。", "This is the final round, so there is no later turn to place it. Stored tiles score nothing."));
        warnings.push(text("最后一轮已没有骰子可建设。除非另获放置奖励，否则留在仓储里是零分。", "No remaining die can build this in the final round. Without an extra placement bonus, it stays in storage for no points."));
      }
      if (type === "buy") { value -= 3; reasons.push(text("花 2 枚银币，不占骰子，但用掉本回合唯一一次购买。", "Costs 2 silverlings and no die, but uses your only purchase this turn.")); }
      if (action.discard) {
        const discarded = owner.storage.find(stored => stored.id === action.discard);
        const lost = discarded ? Math.max(0, ...owner.estate.filter(cell => canPlace(owner, discarded, cell)).map(cell => evaluateTile(context, discarded, cell).value)) : 0;
        value -= 5 + lost * .5;
        reasons.push(text(`仓储已满，要弃掉 ${discarded ? tileName(discarded, text) : action.discard}。`, `Storage is full, so you must discard ${discarded ? tileName(discarded, text) : action.discard}.`));
        warnings.push(reasons.at(-1));
      }
    } else if (type === "sell") {
      const count = owner.goods[action.goods - 1];
      const points = count * view.players.length;
      const silver = tech(owner, 3) ? 2 : 1;
      value = points + silver * 1.5 + (owner.goods.filter(Boolean).length === 3 ? 2 : 0);
      title = text(`出售第 ${action.goods} 类全部 ${count} 件货物`, `Sell all ${count} goods of type ${action.goods}`);
      reasons.push(text(`得 ${points} 分和 ${silver} 枚银币，并腾出一个货物位置。`, `Gain ${points} points and ${silver} silverling${silver > 1 ? "s" : ""}, and free one goods slot.`));
      if (tech(owner, 4)) { value += 1; reasons.push(text("知识 4 再给 1 名工人。", "Knowledge 4 also grants 1 worker.")); }
      const knowledgeGain = (tech(owner, 15) && !owner.sold[action.goods - 1] ? 3 : 0) + (tech(owner, 25) ? count : 0);
      if (knowledgeGain) { value += knowledgeGain; reasons.push(text(`知识 15 / 25 让终局多 ${knowledgeGain} 分。`, `Knowledge 15 / 25 adds ${knowledgeGain} more end-game points.`)); }
      reason = reasons.join(" ");
      if (owner.silver < 2 && owner.silver + silver >= 2) reasons.push(text("银币到 2 枚，够黑市购买。", "Your silver reaches 2, enough for a black-depot purchase."));
    } else if (type === "workers") {
      const gain = tech(owner, 14) ? 4 : 2;
      const remainingDice = owner.used.flatMap((used, index) => !used && index !== action.die ? [index] : []);
      const unlocked = owner.storage.filter(tile => owner.estate.some(cell => canPlace(owner, tile, cell) && remainingDice.some(die => {
        const cost = workerCost(owner, die, cell, tile);
        return cost > owner.workers && cost <= owner.workers + gain;
      }))).length;
      value = (owner.workers < 2 ? 4 : .5) + unlocked * 2 + (tech(owner, 13) ? 1.5 : 0);
      title = text(`取得 ${gain} 名工人 👷`, `Gain ${gain} workers 👷`);
      reasons.push(text(`工人从 ${owner.workers} 变成 ${owner.workers + gain}，之后更好调骰点${tech(owner, 13) ? "，知识 13 再给 1 枚银币" : ""}。`, `Your workers go from ${owner.workers} to ${owner.workers + gain} for die adjustments${tech(owner, 13) ? ", plus 1 silverling from knowledge 13" : ""}.`));
      if (unlocked) { reasons.push(text(`剩余骰子就能放下 ${unlocked} 种现在缺工人的板块。`, `A remaining die can then place ${unlocked} stored tile type${unlocked > 1 ? "s" : ""} that worker costs block now.`)); reason = reasons.at(-1); }
      if (view.stage === 5 && view.round === 5 && !remainingDice.length && !view.pending) {
        value = Math.floor((owner.workers + gain) / 2) - Math.floor(owner.workers / 2) + Number(tech(owner, 13));
        reasons.push(text("最后一轮没有剩余骰子，主要靠每两名工人的终局 1 分。", "No dice remain in the final round, so this is mainly worth the end-game point per two workers."));
        reason = reasons.at(-1);
      }
    } else if (type === "ship_goods") {
      const goods = action.depots.flatMap(id => view.depots.find(depot => depot.id === id).goods).filter(number => action.goods.includes(number));
      const counts = action.goods.map(number => `${number} ×${goods.filter(good => good === number).length}`).join(", ");
      value = goods.length * 2 + action.goods.reduce((sum, number) => sum + owner.goods[number - 1], 0) * .15;
      title = text(`从货站 ${action.depots.join(" + ")} 取回 ${goods.length} 件货物`, `Collect ${goods.length} goods from depot ${action.depots.join(" + ")}`);
      reasons.push(text(`留下 ${counts || "没有可放的货物"}，不超过三种。`, `You keep ${counts || "no compatible goods"}, within the three-type limit.`));
      reasons.push(text("取货本身不计分，凑够再整批卖。", "Collecting does not score; sell the type later in one batch."));
    } else if (type === "skip_bonus") {
      value = -50;
      title = text("跳过当前可选奖励", "Skip this optional bonus");
      reasons.push(text("只有不想用任何合法奖励时才跳过。", "Skip only if you do not want any legal bonus action."));
    } else if (type === "end_turn") {
      title = text("结束回合", "End your turn");
      reasons.push(text("骰子和必做的奖励都处理完了，买板块不划算就结束。", "Your dice and mandatory bonuses are done, so end the turn unless a purchase is worth it."));
    } else if (type === "next_round") {
      title = text("确认本轮结果", "Confirm this round's results");
      reasons.push(text("看完结算再点 Next Round。", "Review the results, then press Next Round."));
    } else return null;
    let cost = "";
    if (Object.hasOwn(action, "die")) {
      const workers = option.workers || 0;
      value -= workers * (owner.workers < 3 ? 2 : 1.3);
      cost = text(`用第 ${action.die + 1} 颗骰子 ${dice[owner.dice[action.die] - 1]}，${workers} 名工人。`, `Use die ${action.die + 1} ${dice[owner.dice[action.die] - 1]}, ${workers} workers.`);
      reasons.push(cost);
    } else if (type === "buy") {
      cost = text("花 2 枚银币，不用骰子，占用本回合唯一一次购买。", "Spend 2 silverlings and no die, using this turn's only purchase.");
    } else if (!["end_turn", "next_round", "skip_bonus"].includes(type)) {
      cost = text("这是即时奖励，不消耗骰子。", "This bonus action does not spend a die.");
      reasons.push(cost);
    }
    if (view.pending && ["take", "place", "sell", "workers", "ship_goods"].includes(type)) value += 20;
    return {action: {...action}, title, reasons, reason: reason || reasons[0], warnings, cost, score: value};
  }
  function getBurgundyHints(view, language = "en") {
    const text = (zh, en) => language === "zh" ? zh : en;
    const bonusNames = {castle: text("城堡", "castle"), ship: text("船只", "ship"), city_hall: text("市政厅", "city hall"), warehouse: text("仓库", "warehouse"), workshop: text("木工坊", "workshop"), church: text("教堂", "church"), market: text("市场", "market")};
    const result = {status: "lobby", summary: "", available: [], notes: [], items: []};
    if (!view) { result.summary = text("开局后会根据当前局面给建议。", "Start a game to get advice for the position."); return result; }
    if (view.game_over) { result.status = "over"; result.summary = text("本局已结束，请看最终计分。", "The game is complete. Review the final scoring."); return result; }
    const owner = view.players.find(player => player.player_id === view.you);
    if (!owner) { result.status = "spectator"; result.summary = text("你正在旁观，不能执行行动。", "You are spectating and cannot take actions."); return result; }
    if (view.phase === "round_end") {
      result.status = "review";
      result.summary = view.ready.includes(view.you) ? text("你已确认本轮结果，等其他玩家。", "You have confirmed this round. Wait for the other players.") : text("本轮已结束，先看结算再确认。", "The round is over. Review the results before confirming.");
    } else if (view.current_turn !== view.you) {
      result.status = "waiting";
      const current = view.players.find(player => player.player_id === view.current_turn)?.name || "—";
      result.summary = text(`现在轮到 ${current}，等你的回合再行动。`, `It is ${current}'s turn. Act when it is yours.`);
      return result;
    } else {
      result.status = "turn";
      const bonus = bonusNames[view.pending?.kind] || view.pending?.kind || "";
      result.summary = view.pending ? text(`先处理${bonus}的即时奖励，再继续普通行动。`, `Resolve the immediate ${bonus} bonus first, then continue.`) :
        text(`阶段 ${"ABCDE"[view.stage - 1]}，第 ${view.round}/5 轮：还有 ${owner.used.filter(used => !used).length} 颗骰子、${owner.workers} 名工人、${owner.silver} 枚银币。`, `Phase ${"ABCDE"[view.stage - 1]}, round ${view.round}/5: ${owner.used.filter(used => !used).length} dice, ${owner.workers} worker${owner.workers === 1 ? "" : "s"} and ${owner.silver} silverling${owner.silver === 1 ? "" : "s"} left.`);
    }
    const labels = {take: text("拿取板块", "Take a tile"), place: text("放置板块", "Place a tile"), sell: text("出售货物", "Sell goods"), buy: text("购买板块", "Buy a tile"), workers: text("取得工人", "Gain workers"), ship_goods: text("船只取货", "Collect ship goods"), skip_bonus: text("跳过奖励", "Skip bonus"), end_turn: text("结束回合", "End turn"), next_round: "Next Round"};
    const candidates = (view.options || []).map(option => evaluateOption({view, owner, text}, option)).filter(Boolean).sort((left, right) => right.score - left.score || left.title.localeCompare(right.title));
    const types = new Set();
    for (const candidate of candidates) {
      if (types.has(candidate.action.type)) continue;
      types.add(candidate.action.type);
      result.items.push(candidate);
      result.available.push(labels[candidate.action.type]);
    }
    result.notes.push(text("每类行动只显示一个较好的合法选择，不保证最优。", "One promising legal choice is shown per action type. It is not guaranteed to be optimal."));
    return result;
  }
  window.getBurgundyHints = getBurgundyHints;
  window.getBurgundyKnowledge = getBurgundyKnowledge;
})();
