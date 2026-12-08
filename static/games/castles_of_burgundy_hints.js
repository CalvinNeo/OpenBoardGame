(() => {
  "use strict";
  const dice = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  const buildingKnowledge = {warehouse: 16, watchtower: 17, workshop: 18, church: 19, market: 20, boarding_house: 21, bank: 22, city_hall: 23};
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
      reasons.push(text(`完成 ${region.length} 格区域，立即获得 ${sizePoints} 分和本阶段 ${phasePoints} 分奖励。`, `Complete this ${region.length}-hex region for ${sizePoints} points plus the current phase bonus of ${phasePoints}.`));
    } else {
      value += 3 / (remaining - 1);
      reasons.push(text(`推进同色区域，放置后还差 ${remaining - 1} 格完成，越早完成阶段奖励越高。`, `Advance this region to ${remaining - 1} empty hexes remaining. Earlier completion earns a larger phase bonus.`));
    }
    const colourLeft = owner.estate.filter(hex => hex.kind === tile.kind && !hex.tile).length;
    const claimed = view.bonuses[tile.kind]?.length || 0;
    if (colourLeft === 1 && claimed < 2) {
      const bonus = view.players.length + (claimed === 0 ? 3 : 0);
      points += bonus;
      reasons.push(text(`完成整种颜色，领取第 ${claimed + 1} 份颜色奖励 ${bonus} 分。`, `Complete the entire colour and claim its ${claimed === 0 ? "first" : "second"} bonus for ${bonus} points.`));
    }
    if (claimed < 2 && colourLeft <= 2 && view.players.some(other => other.player_id !== owner.player_id && other.estate.filter(hex => hex.kind === tile.kind && !hex.tile).length <= 1)) {
      value += 2;
      reasons.push(text("对手也接近完成此颜色，尽早建设可争夺剩余颜色奖励。", "An opponent is also close to completing this colour, so build promptly to contest its remaining bonus."));
    }
    const unlocked = cell.neighbors.filter(index => {
      const neighbor = owner.estate[index];
      return !neighbor.tile && !neighbor.neighbors.some(adjacent => owner.estate[adjacent].tile);
    }).length;
    value += unlocked * .45;
    if (tile.kind === "animal") {
      const matching = region.flatMap(hex => hex.tile?.animal === tile.animal ? [hex.tile] : []);
      const livestock = tile.count + total(matching.map(existing => existing.count)) + (tech(owner, 7) ? matching.length + 1 : 0);
      points += livestock;
      reasons.push(text(`同牧场 ${matching.length} 块同类动物再次计分，本次动物收益共 ${livestock} 分。`, `Rescore ${matching.length} matching animal tiles in this pasture for ${livestock} livestock points in total.`));
      if (tech(owner, 24) && !owner.estate.some(hex => hex.tile?.animal === tile.animal)) {
        value += 4;
        reasons.push(text("增加一种新动物，知识 24 的终局收益增加 4 分。", "Add a new animal type for 4 more end-game points from knowledge 24."));
      }
    } else if (tile.kind === "mine") {
      const income = 6 - view.stage;
      value += income * 1.7;
      reasons.push(text(`包含本阶段，尚有 ${income} 次阶段末收入，这座矿山可生产 ${income} 枚银币${tech(owner, 2) ? `和 ${income} 名工人` : ""}。`, `Including this phase, ${income} phase-end payouts remain: this mine can produce ${income} silverlings${tech(owner, 2) ? ` and ${income} workers` : ""}.`));
      if (tech(owner, 2)) value += income;
    } else if (tile.kind === "castle") {
      value += 6;
      reasons.push(text("立即获得一个任意骰值的额外行动，可继续建设、拿板块、卖货或取工人。", "Immediately gain an extra action with any die value to build, take a tile, sell goods or gain workers."));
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
      reasons.push(text(`当前单个货站最多能容纳地取回 ${cargo} 件货物${finalRound ? "，本局已无下一轮顺序收益" : "，并推进下一轮行动顺序"}。`, `A single current depot can supply up to ${cargo} compatible goods${finalRound ? ". There is no next-round order benefit in the final round" : ", and the ship advances next round's turn order"}.`));
    } else if (tile.kind === "building") {
      if (tile.building === "watchtower") { points += 4; reasons.push(text("瞭望塔立即获得 4 分。", "The watchtower immediately scores 4 points.")); }
      else if (tile.building === "bank") { value += 3; reasons.push(text("银行立即获得 2 枚银币，可为黑市购买提供资金。", "The bank immediately grants 2 silverlings to fund a black-depot purchase.")); }
      else if (tile.building === "boarding_house") { value += owner.workers < 3 ? 5 : 2; reasons.push(text("旅馆立即获得 4 名工人，提高后续骰点调整能力。", "The boarding house immediately grants 4 workers for later die adjustments.")); }
      else {
        const useful = tile.building === "city_hall" ? owner.storage.some(stored => stored.id !== tile.id && owner.estate.some(hex => hex.id !== cell.id && canPlace(owner, stored, hex))) :
          tile.building === "warehouse" ? owner.goods.some(Boolean) : view.depots.slice(1).some(depot => depot.tiles.some(offered =>
            tile.building === "workshop" ? offered.kind === "building" : tile.building === "church" ? ["castle", "mine", "knowledge"].includes(offered.kind) : ["ship", "animal"].includes(offered.kind)));
        value += useful ? 4 : .5;
        reasons.push(text(`${tile.description}${useful ? " 当前有可利用的目标，能节约一个骰子行动。" : " 当前未发现可直接利用的目标，不宜只为奖励建设。"}`, `${tile.description}${useful ? " There is a usable target now, offering an action without a die." : " No directly usable target is visible now, so do not build solely for its bonus."}`));
      }
      if (tech(owner, buildingKnowledge[tile.building])) {
        value += 4;
        reasons.push(text("对应建筑知识使终局收益增加 4 分。", "Your matching building knowledge adds 4 end-game points."));
      }
    } else if (tile.kind === "knowledge") {
      const contribution = knowledgePoints(owner, tile.number);
      value += tile.number >= 15 ? contribution : Math.max(1, 6 - view.stage);
      reasons.push(text(`知识 ${tile.number}：${tile.description}${tile.number >= 15 ? ` 按当前领地和记录，终局贡献为 ${contribution} 分。` : " 越早取得，可利用此能力的回合越多。"}`, `Knowledge ${tile.number}: ${tile.description}${tile.number >= 15 ? ` Its end-game contribution on your current estate and records is ${contribution} points.` : " Earlier acquisition gives more turns to use this ability."}`));
    }
    if (unlocked && reasons.length < 3) reasons.push(text(`新连通 ${unlocked} 个此前不邻接已建板块的空格，扩展后续选择。`, `Open adjacency to ${unlocked} previously unreachable empty hexes for future expansion.`));
    return {value: value + points, reasons};
  }
  function evaluateOption(context, option) {
    const {view, owner, text} = context;
    const action = option.action;
    const type = action.type;
    const reasons = [];
    let title = "";
    let value = 0;
    if (type === "place") {
      const tile = owner.storage.find(stored => stored.id === action.tile);
      const cell = owner.estate[action.cell];
      if (!tile || !cell) return null;
      const outcome = evaluateTile(context, tile, cell);
      value = outcome.value + (owner.storage.length === 3 ? 3 : 0);
      title = text(`将 ${tile.emoji} ${tile.name} 放到第 ${cell.id + 1} 格`, `Place ${tile.emoji} ${tile.name} on hex ${cell.id + 1}`);
      reasons.push(...outcome.reasons);
      if (owner.storage.length === 3) reasons.push(text("仓储已满，先建设可腾出一格，避免下次拿取时弃板块。", "Storage is full: build first to free a slot and avoid discarding on the next take."));
    } else if (type === "take" || type === "buy") {
      const tile = view.depots.find(depot => depot.id === action.depot)?.tiles.find(offered => offered.id === action.tile);
      if (!tile) return null;
      const targets = owner.estate.filter(cell => canPlace(owner, tile, cell));
      const best = targets.map(cell => ({cell, outcome: evaluateTile(context, tile, cell)})).sort((left, right) => right.outcome.value - left.outcome.value)[0];
      const remainingDice = owner.used.flatMap((used, index) => !used && index !== action.die ? [index] : []);
      const canBuild = targets.some(cell => remainingDice.some(die => workerCost(owner, die, cell, tile) <= owner.workers - (option.workers || 0)));
      value = best ? best.outcome.value * .6 - owner.storage.length * 1.3 : -10;
      title = text(`${type === "buy" ? "购买" : "拿取"} ${tile.emoji} ${tile.name} · 货站 ${action.depot || "Black"}`, `${type === "buy" ? "Buy" : "Take"} ${tile.emoji} ${tile.name} · ${action.depot ? `depot ${action.depot}` : "black depot"}`);
      if (best) reasons.push(text(`这是后续放置的收益，不是拿取立即计分：${best.outcome.reasons[0]}`, `Potential follow-up benefit, not points for taking the tile: ${best.outcome.reasons[0]}`));
      else reasons.push(text("当前没有符合颜色、相邻和建筑不重复限制的空格，之后也不一定能放下这块板块。", "No empty hex currently satisfies the colour, adjacency and building-uniqueness rules. This tile may remain unplaceable later."));
      reasons.push(text(canBuild ? `按当前骰子和工人计算，拿取后仍能支付放置费用${view.pending ? "，但必须先处理即时奖励，实际后续选择可能改变" : "，可考虑本回合连续建设"}。` : "拿取不会自动放置，当前剩余骰子无法直接完成后续建设。", canBuild ? `An unused die can afford placement after this take${view.pending ? ", but resolve the pending bonus first; it may change the follow-up options" : ", allowing a take-then-build sequence"}.` : "Taking does not place the tile, and no remaining die can currently afford the follow-up placement."));
      if (!canBuild && view.stage === 5 && view.round === 5) {
        value -= 30;
        reasons.push(text("已是最后一轮，没有以后的回合可放置，除非再获得额外放置奖励，仓储板块终局不计分。", "This is the final round: without an extra placement bonus, there is no later turn to build it. Stored tiles score nothing at game end."));
      }
      if (type === "buy") { value -= 3; reasons.push(text("花费 2 枚银币，不消耗骰子，但占用本回合唯一一次购买机会。", "Spend 2 silverlings without a die, using your once-per-turn purchase.")); }
      if (action.discard) {
        const discarded = owner.storage.find(stored => stored.id === action.discard);
        const lost = discarded ? Math.max(0, ...owner.estate.filter(cell => canPlace(owner, discarded, cell)).map(cell => evaluateTile(context, discarded, cell).value)) : 0;
        value -= 5 + lost * .5;
        reasons.push(text(`仓储已满，必须弃掉 ${discarded?.name || action.discard}，已降低此建议的优先级。`, `Storage is full: discard ${discarded?.name || action.discard}. This opportunity cost lowers the recommendation's priority.`));
      }
    } else if (type === "sell") {
      const count = owner.goods[action.goods - 1];
      const points = count * view.players.length;
      const silver = tech(owner, 3) ? 2 : 1;
      value = points + silver * 1.5 + (owner.goods.filter(Boolean).length === 3 ? 2 : 0);
      title = text(`出售第 ${action.goods} 类全部 ${count} 件货物`, `Sell all ${count} type ${action.goods} goods`);
      reasons.push(text(`立即获得 ${points} 分和 ${silver} 枚银币，并腾出一种货物位置。`, `Immediately gain ${points} points and ${silver} silverling${silver > 1 ? "s" : ""}, freeing one goods-type slot.`));
      if (tech(owner, 4)) { value += 1; reasons.push(text("知识 4 额外获得 1 名工人。", "Knowledge 4 also grants 1 worker.")); }
      const knowledgeGain = (tech(owner, 15) && !owner.sold[action.goods - 1] ? 3 : 0) + (tech(owner, 25) ? count : 0);
      if (knowledgeGain) { value += knowledgeGain; reasons.push(text(`知识 15 / 25 的终局收益增加 ${knowledgeGain} 分。`, `Knowledge 15 / 25 adds ${knowledgeGain} more end-game points from this sale.`)); }
      if (owner.silver < 2 && owner.silver + silver >= 2) reasons.push(text("银币将达到 2 枚，可支付黑市购买。", "Your silver will reach 2, enough to fund a black-depot purchase."));
    } else if (type === "workers") {
      const gain = tech(owner, 14) ? 4 : 2;
      const remainingDice = owner.used.flatMap((used, index) => !used && index !== action.die ? [index] : []);
      const unlocked = owner.storage.filter(tile => owner.estate.some(cell => canPlace(owner, tile, cell) && remainingDice.some(die => {
        const cost = workerCost(owner, die, cell, tile);
        return cost > owner.workers && cost <= owner.workers + gain;
      }))).length;
      value = (owner.workers < 2 ? 4 : .5) + unlocked * 2 + (tech(owner, 13) ? 1.5 : 0);
      title = text(`取得 ${gain} 名工人 👷`, `Gain ${gain} workers 👷`);
      reasons.push(text(`现有 ${owner.workers} 名工人，取得后为 ${owner.workers + gain} 名，可调整后续骰点${tech(owner, 13) ? "，知识 13 还给 1 枚银币" : ""}。`, `Increase your ${owner.workers} workers to ${owner.workers + gain} for die adjustments${tech(owner, 13) ? ", with 1 silverling from knowledge 13" : ""}.`));
      if (unlocked) reasons.push(text(`剩余骰子将可放置 ${unlocked} 种当前缺工人而放不下的仓储板块。`, `A remaining die can then place ${unlocked} stored tile type${unlocked > 1 ? "s" : ""} currently blocked by worker costs.`));
      if (view.stage === 5 && view.round === 5 && !remainingDice.length && !view.pending) {
        value = Math.floor((owner.workers + gain) / 2) - Math.floor(owner.workers / 2) + Number(tech(owner, 13));
        reasons.push(text("最后一轮且没有剩余骰子，主要收益是每两工人的终局 1 分，不再按长期灵活性估值。", "With no dice remaining in the final round, value this mainly for the end-game point per two workers, not future flexibility."));
      }
    } else if (type === "ship_goods") {
      const goods = action.depots.flatMap(id => view.depots.find(depot => depot.id === id).goods).filter(number => action.goods.includes(number));
      const counts = action.goods.map(number => `${number} ×${goods.filter(good => good === number).length}`).join(", ");
      value = goods.length * 2 + action.goods.reduce((sum, number) => sum + owner.goods[number - 1], 0) * .15;
      title = text(`从货站 ${action.depots.join(" + ")} 取回 ${goods.length} 件货物`, `Collect ${goods.length} goods from depot ${action.depots.join(" + ")}`);
      reasons.push(text(`保留的货物为 ${counts || "无兼容货物"}，不超过三种仓储上限。`, `Keep ${counts || "no compatible goods"}, respecting your three-type storage limit.`));
      reasons.push(text("优先取回更多货物，之后可按种类整批出售；本次取货不直接获得出售分数。", "Prefer a larger haul for later batch sales. Collecting goods does not immediately score sale points."));
    } else if (type === "skip_bonus") {
      value = -50;
      title = text("跳过当前可选奖励", "Skip this optional bonus");
      reasons.push(text("只有不想执行任何合法奖励行动时才跳过，先比较是否能免费取得实际收益。", "Skip only if you do not want any legal bonus action. First compare the free benefits available."));
    } else if (type === "end_turn") {
      title = text("结束回合", "End your turn");
      reasons.push(text("骰子和必须的奖励均已处理。购买是可选的，不值得购买时应保留银币并结束。", "Your dice and mandatory bonuses are resolved. Buying is optional: keep the silver and end if no purchase is worthwhile."));
    } else if (type === "next_round") {
      title = text("确认本轮结果", "Confirm this round's results");
      reasons.push(text("先查看领地、分差和收入，再点 Next Round，所有人确认后继续。", "Review estates, score changes and income, then choose Next Round. Play resumes after everyone confirms."));
    } else return null;
    if (Object.hasOwn(action, "die")) {
      const cost = option.workers || 0;
      value -= cost * (owner.workers < 3 ? 2 : 1.3);
      reasons.push(text(`使用第 ${action.die + 1} 颗骰子 ${dice[owner.dice[action.die] - 1]}，需要 ${cost} 名工人调整骰点。`, `Use die ${action.die + 1} ${dice[owner.dice[action.die] - 1]}, spending ${cost} workers on die adjustment.`));
    } else if (!["buy", "end_turn", "next_round", "skip_bonus"].includes(type)) reasons.push(text("这是即时奖励行动，不消耗骰子。", "This immediate bonus action does not spend a die."));
    if (view.pending && ["take", "place", "sell", "workers", "ship_goods"].includes(type)) value += 20;
    return {action: {...action}, title, reasons, score: value};
  }
  function getBurgundyHints(view, language = "en") {
    const text = (zh, en) => language === "zh" ? zh : en;
    const result = {status: "lobby", summary: "", available: [], notes: [], items: []};
    if (!view) { result.summary = text("游戏开始后，将根据当前局面提供建议。", "Start a game to receive advice based on the current position."); return result; }
    if (view.game_over) { result.status = "over"; result.summary = text("本局已结束，请查看最终计分。", "The game is complete. Review the final scoring."); return result; }
    const owner = view.players.find(player => player.player_id === view.you);
    if (!owner) { result.status = "spectator"; result.summary = text("你正在旁观，不能执行游戏行动。", "You are spectating and cannot take game actions."); return result; }
    if (view.phase === "round_end") {
      result.status = "review";
      result.summary = view.ready.includes(view.you) ? text("你已确认本轮结果，等待其他玩家。", "You have confirmed this round. Wait for the other players.") : text("本轮已结束，先查看结算再确认。", "The round is complete. Review the results before confirming.");
    } else if (view.current_turn !== view.you) {
      result.status = "waiting";
      const current = view.players.find(player => player.player_id === view.current_turn)?.name || "—";
      result.summary = text(`当前轮到 ${current}，你可以查看各玩家领地，等自己的回合再行动。`, `It is ${current}'s turn. Inspect the estates while waiting for your own turn.`);
      return result;
    } else {
      result.status = "turn";
      result.summary = view.pending ? text(`先处理 ${view.pending.kind} 即时奖励，再继续普通行动。`, `Resolve the immediate ${view.pending.kind} bonus before returning to normal actions.`) :
        text(`阶段 ${"ABCDE"[view.stage - 1]}，第 ${view.round}/5 轮。剩余 ${owner.used.filter(used => !used).length} 颗骰子、${owner.workers} 名工人、${owner.silver} 枚银币。`, `Phase ${"ABCDE"[view.stage - 1]}, round ${view.round}/5. You have ${owner.used.filter(used => !used).length} dice, ${owner.workers} workers and ${owner.silver} silverlings left.`);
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
    result.notes.push(text("每类行动显示一个较优的合法选择，已比较两颗骰子和工人费用。优先级是基于公开局面的启发式建议，不保证全局最优。", "One promising legal choice is shown per action type, comparing both dice and worker costs. Priorities are public-position heuristics, not a guarantee of optimal play."));
    return result;
  }
  window.getBurgundyHints = getBurgundyHints;
})();
