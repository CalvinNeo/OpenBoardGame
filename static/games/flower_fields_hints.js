(function (root) {
  "use strict";
  const COLORS = ["red", "yellow", "blue", "white"];
  const COLOR_NAMES = { red: ["Red", "红色"], yellow: ["Yellow", "黄色"], blue: ["Blue", "蓝色"], white: ["White", "白色"] };

  function shapeOf(tile, rotation) {
    let width = tile.width * 2;
    let height = tile.height * 2;
    let pixels = tile.pixels.map((pixel) => [...pixel]);
    for (let turn = 0; turn < rotation; turn += 1) {
      pixels = pixels.map(([column, row, zone]) => [height - row - 1, column, zone]);
      [width, height] = [height, width];
    }
    const cells = [...new Set(pixels.map(([column, row]) => `${Math.floor(column / 2)},${Math.floor(row / 2)}`))].map((cell) => cell.split(",").map(Number));
    return { pixels, cells, width: width / 2, height: height / 2 };
  }

  function gardenAfter(player, tile, placement, shape, size) {
    const covered = new Set(shape.cells.map(([column, row]) => (column + placement.x) + (row + placement.y) * size));
    const pixels = player.garden.pixels.filter(([column, row]) => !covered.has(Math.floor(column / 2) + Math.floor(row / 2) * size));
    pixels.push(...shape.pixels.map(([column, row, zone]) => [column + placement.x * 2, row + placement.y * 2, `hint:${tile.id}:${zone}`]));
    const zones = player.garden.zones.concat(tile.zones.map((zone) => ({ ...zone, id: `hint:${tile.id}:${zone.index}`, bee: false })));
    const symbols = player.garden.symbols.filter((symbol) => !covered.has(symbol.x + symbol.y * size));
    return { pixels, zones, symbols };
  }

  function analyze(garden, size) {
    const width = size * 2;
    const pixels = Array(width * width).fill(null);
    const zones = new Map(garden.zones.map((zone) => [zone.id, zone]));
    const visible = new Set();
    const filled = new Set();
    garden.pixels.forEach(([column, row, zone]) => {
      pixels[column + row * width] = zone;
      visible.add(zone);
      filled.add(Math.floor(column / 2) + Math.floor(row / 2) * size);
    });
    const visited = new Uint8Array(pixels.length);
    const areas = [];
    for (let start = 0; start < pixels.length; start += 1) {
      if (pixels[start] === null || visited[start]) continue;
      const color = zones.get(pixels[start]).color;
      const stack = [start];
      const areaZones = new Set();
      visited[start] = 1;
      while (stack.length) {
        const position = stack.pop();
        areaZones.add(pixels[position]);
        const column = position % width;
        const neighbors = [column ? position - 1 : -1, column < width - 1 ? position + 1 : -1, position - width, position + width];
        neighbors.forEach((neighbor) => {
          if (neighbor < 0 || neighbor >= pixels.length || visited[neighbor] || pixels[neighbor] === null || zones.get(pixels[neighbor]).color !== color) return;
          visited[neighbor] = 1;
          stack.push(neighbor);
        });
      }
      const bees = [...areaZones].filter((zone) => zones.get(zone).bee).length;
      areas.push({ color, zones: [...areaZones], count: areaZones.size, bees, points: areaZones.size * (color === "white" ? 1 : bees) });
    }
    const best = Object.fromEntries(COLORS.map((color) => [color, Math.max(0, ...areas.filter((area) => area.color === color).map((area) => area.points))]));
    const rowCounts = Array(size).fill(0);
    const columnCounts = Array(size).fill(0);
    filled.forEach((cell) => { rowCounts[Math.floor(cell / size)] += 1; columnCounts[cell % size] += 1; });
    const lines = rowCounts.filter((count) => count === size).length + columnCounts.filter((count) => count === size).length;
    const progress = [...rowCounts, ...columnCounts].reduce((sum, count) => sum + (count / size) ** 3, 0);
    const hives = garden.symbols.filter((symbol) => symbol.kind === "hive").length + [...visible].filter((zone) => zones.get(zone).hive).length;
    const webs = garden.symbols.filter((symbol) => symbol.kind === "web").length;
    const growth = COLORS.filter((color) => color !== "white").reduce((sum, color) => sum + Math.max(0, ...areas.filter((area) => area.color === color).map((area) => area.count)), 0);
    return { areas, best, total: Object.values(best).reduce((sum, points) => sum + points, lines * 5), lines, progress, growth, income: Math.max(0, hives - webs), hives, webs };
  }

  function placementsFor(player, tile, size) {
    const occupied = new Set(player.garden.occupied.map(([column, row]) => column + row * size));
    const placements = [];
    for (let rotation = 0; rotation < 4; rotation += 1) {
      const shape = shapeOf(tile, rotation);
      for (let row = 0; row <= size - shape.height; row += 1) {
        for (let column = 0; column <= size - shape.width; column += 1) {
          const cells = shape.cells.map(([offsetX, offsetY]) => [column + offsetX, row + offsetY]);
          if (cells.some(([cellX, cellY]) => occupied.has(cellX + cellY * size))) continue;
          const connected = occupied.size ? cells.some(([cellX, cellY]) => [[cellX - 1, cellY], [cellX + 1, cellY], [cellX, cellY - 1], [cellX, cellY + 1]].some(([nextX, nextY]) => nextX >= 0 && nextX < size && nextY >= 0 && nextY < size && occupied.has(nextX + nextY * size))) : cells.some((cell) => cell[1] === size - 1);
          if (connected) placements.push({ x: column, y: row, rotation, shape });
        }
      }
    }
    return placements;
  }

  function buildHints(view, language = "en", options = {}) {
    const chinese = language === "zh";
    const text = (english, translation) => chinese ? translation : english;
    const colorName = (color) => COLOR_NAMES[color][chinese ? 1 : 0];
    const report = { context: "", available: [], recommendations: [], note: text("Visible information only. These are heuristic priorities, not a guaranteed best move. Hint never plays for you.", "只使用当前公开信息。这是启发式优先级，不保证最优，也不会替你执行操作。") };
    const add = (kind, title, why, next, value = 0, details = {}) => report.recommendations.push({ kind, title, why, next, value, ...details });
    if (options.connected === false) {
      report.context = text("The room is disconnected. The displayed garden may be out of date.", "房间连接已断开，屏幕上的花园可能不是最新状态。");
      add("reconnect", text("Reconnect first", "先恢复房间连接"), text("Do not plan a move using an old market or bee balance.", "市场和储备蜂可能已经变化，暂时不要按旧局面行动。"), text("Use Reconnect beside the game title.", "点击游戏标题旁的 Reconnect。"));
      return report;
    }
    if (!view) {
      report.context = text("The garden has not started yet.", "花园尚未开局。");
      add("lobby", text("Ready up in Room Control", "在 Room Control 准备"), text("The game starts with five reserve bees and lasts three seasons.", "每人从五只储备蜂开始，经过三个季节后比较总分。"), text("Choose Ready, then Start when the table is ready.", "点击 Ready，所有人准备后点击 Start。"));
      return report;
    }
    const player = view.players.find((member) => member.player_id === view.you);
    if (!player) {
      report.context = text("You are watching this garden as a spectator.", "你正在以旁观者身份查看花园。");
      add("watch", text("Inspect the player gardens", "查看玩家花园"), text("Spectators cannot plant, spend bees or confirm for players.", "旁观者不能种植、花蜂或代玩家确认。"), text("Use the player tabs to compare their best color areas and reserve bees.", "切换玩家标签，对比各色最佳花区和储备蜂。"));
      return report;
    }
    report.context = text(`Season ${view.season}/3 · ${player.name} · ${player.reserve} reserve bees · ${player.score.total} points`, `第 ${view.season}/3 季 · ${player.name} · 储备 ${player.reserve} 蜂 · ${player.score.total} 分`);
    if (options.busy) {
      add("waiting", text("Wait for the server response", "等待服务端确认"), text("Your previous action is still being sent, so new priorities may change.", "上一步操作还在发送中，确认后才有可靠的新局面。"), text("Hint updates when the new garden arrives.", "收到新局面后，Hint 会自动更新。"));
      return report;
    }
    if (["season_review", "final_review", "game_over"].includes(view.stage)) {
      const confirmed = view.ready.includes(view.you);
      const final = view.season === 3;
      add("review", text(final ? "Check the final score breakdown" : "Check this season's income", final ? "核对终局计分明细" : "核对本季收入"), text(final ? `Your color and line scores total ${player.score.total}. Ties compare reserve bees (${player.reserve}).` : `Visible hives (${player.score.hives}) minus webs (${player.score.webs}) determine bee income.`, final ? `你的四色与行列合计 ${player.score.total} 分。平分时比较储备蜂，你有 ${player.reserve} 蜂。` : `可见蜂巢 ${player.score.hives} 减蛛网 ${player.score.webs} 决定本季蜜蜂收入。`), text("Close Hint and choose Review results to inspect everyone's garden.", "关闭 Hint，点击 Review results 查看各人的花园与得分。"));
      add(view.game_over ? "play_again" : confirmed ? "waiting" : final ? "confirm_end" : "next_round", text(view.game_over ? "Start another garden when ready" : confirmed ? "Wait for the other confirmations" : final ? "Confirm your result when finished" : "Continue after reviewing", view.game_over ? "准备好后开始下一局" : confirmed ? "等待其他人确认" : final ? "看完后确认终局" : "看完后确认进入下一季"), text(`${view.ready.length}/${view.players.length} players have confirmed. Everyone must acknowledge before play continues.`, `已有 ${view.ready.length}/${view.players.length} 人确认，所有人确认后才能继续。`), text(view.game_over ? "Use Play Again in Room Control." : confirmed ? "No second confirmation is needed." : `Use ${final ? "Confirm result" : "Next Round"} in the review, not in Hint.`, view.game_over ? "使用 Room Control 的 Play Again。" : confirmed ? "你不需要再次确认。" : `到结算窗口点击 ${final ? "Confirm result" : "Next Round"}，Hint 不会代点。`));
      return report;
    }
    if (view.active_player !== view.you) {
      const active = view.players.find((member) => member.player_id === view.active_player);
      add("waiting", text(`Wait for ${active?.name || "the active gardener"}`, `等待 ${active?.name || "当前玩家"} 操作`), text("It is not your turn. Market tiles and bee costs may change before you act.", "现在不是你的回合，轮到你之前市场板块和放蜂成本都可能变化。"), text("You can inspect gardens and Help without taking an action. Reopen Hint on your turn for ranked legal moves.", "可以切换花园或查看 Help，不会消耗回合。轮到你时重新查看 Hint，获得合法行动排序。"));
      return report;
    }
    const labels = { take_tile: ["Take a circle tile", "拿圆环花田"], take_small: ["Buy a small tile", "买小花田"], take_bees: ["Collect exactly two bees", "取两蜂"], pollinate: ["Pollinate an empty bee space", "给空蜂位授粉"], place: ["Plant the pending tile", "放置手上板块"], discard: ["Discard the unplantable tile", "弃置无处可放的板块"], skip: ["Skip optional pollination", "跳过可选授粉"] };
    report.available = view.legal_actions.filter((kind) => labels[kind]).map((kind) => labels[kind][chinese ? 1 : 0]);
    if (view.legal_actions.includes("discard")) {
      add("discard", text(`Discard ${view.pending.id.toUpperCase()}`, `弃置 ${view.pending.id.toUpperCase()}`), text("The server found no legal position in any orientation. You cannot return this tile to the market.", "服务端检查了所有朝向和位置，均无法合法放置。这块板块不能退回市场。"), text("Close Hint and use Discard below your garden.", "关闭 Hint，点击花园下方的 Discard。"));
      return report;
    }
    const before = analyze(player.garden, view.size);
    const incomeRounds = 3 - view.season;
    const coordinates = (placement) => text(`row ${placement.y + 1}, column ${placement.x + 1}, ${placement.rotation * 90}° clockwise`, `第 ${placement.y + 1} 行、第 ${placement.x + 1} 列，顺时针 ${placement.rotation * 90}°`);
    const placementStep = (placement) => text(`Use ${coordinates(placement)} for the rotated tile's top-left corner, counting from the garden's top-left. Rotate from the market orientation, preview, then Place.`, `从花园左上角数格，以旋转后板块的左上角定位在${coordinates(placement)}。角度以市场展示方向为准，预览后点击 Place。`);
    function bestPlanting(tile, placements, reserve) {
      let best = null;
      placements.forEach((placement) => {
        const shape = placement.shape || shapeOf(tile, placement.rotation);
        const after = analyze(gardenAfter(player, tile, placement, shape, view.size), view.size);
        const bonus = after.areas.filter((area) => area.color !== "white" && area.bees + 1 <= reserve && area.zones.some((zone) => zone.startsWith(`hint:${tile.id}:`) && tile.zones.find((entry) => `hint:${tile.id}:${entry.index}` === zone)?.bee_space)).reduce((highest, area) => Math.max(highest, Math.max(after.best[area.color], area.count * (area.bees + 1)) - after.best[area.color]), 0);
        const gain = after.total - before.total;
        const income = after.income - before.income;
        const value = gain * 4 + income * incomeRounds * 1.5 + (after.growth - before.growth) * (incomeRounds ? .7 : .2) + (after.progress - before.progress) * 1.2 + bonus * 1.8;
        if (!best || value > best.value) best = { placement: { x: placement.x, y: placement.y, rotation: placement.rotation }, gain, income, after, value, bonus };
      });
      return best;
    }
    function plantingReason(best) {
      return text(`This placement changes your score by ${best.gain >= 0 ? "+" : ""}${best.gain} and completes ${best.after.lines - before.lines} new lines. `, `此摆法即时得分变化 ${best.gain >= 0 ? "+" : ""}${best.gain}，新增 ${best.after.lines - before.lines} 条完整行列。`) + (incomeRounds ? text(`Seasonal bee income changes by ${best.income >= 0 ? "+" : ""}${best.income}, with ${incomeRounds} income collections left.`, `每次季末收入变化 ${best.income >= 0 ? "+" : ""}${best.income} 蜂，还剩 ${incomeRounds} 次收入。`) : text("There is no further hive income this season, so prioritize final points and completed lines.", "本季不再发蜂巢收入，应优先兑现终局分数和完整行列。")) + (incomeRounds && best.after.growth > before.growth ? text(` The largest red, yellow and blue areas gain a combined ${best.after.growth - before.growth} zones, improving future pollination potential.`, ` 红、黄、蓝各自最大花区的分区合计增加 ${best.after.growth - before.growth}，提升了以后授粉的潜力。`) : "") + (best.bonus ? text(` An affordable bonus bee could add another ${best.bonus} points, but is not included in that immediate score.`, ` 若选择支付额外放蜂成本，还可通过可选授粉增加 ${best.bonus} 分，这不包含在上述即时分数中。`) : "");
    }
    if (view.stage === "place") {
      const best = bestPlanting(view.pending, view.placements, player.reserve);
      if (best) add("place", text(`Plant ${view.pending.id.toUpperCase()} at ${coordinates(best.placement)}`, `将 ${view.pending.id.toUpperCase()} 放在${coordinates(best.placement)}`), plantingReason(best) + text(" This is a mandatory placement. You cannot buy another tile or collect bees first.", " 这是必须完成的种植，不能先买另一块板块或取蜂。"), placementStep(best.placement), best.value, { tile: view.pending.id, placement: best.placement, gain: best.gain, income: best.income });
      return report;
    }
    const candidates = [];
    const pollination = (view.bee_options || []).filter((option) => option.affordable).map((option) => {
      const area = before.areas.find((region) => region.zones.includes(option.zone));
      const points = area.count * (area.bees + 1);
      const gain = Math.max(before.best[option.color], points) - before.best[option.color];
      const value = gain * 4 - option.cost * (player.reserve <= 2 && incomeRounds ? 1.6 : .8);
      return { option, area, points, gain, value };
    }).sort((first, second) => second.value - first.value);
    if (view.legal_actions.includes("pollinate") && pollination.length) {
      const { option, area, points, gain, value } = pollination[0];
      const zone = player.garden.zones.find((entry) => entry.id === option.zone);
      candidates.push({ kind: "pollinate", title: text(`Pollinate ${colorName(option.color)} for ${option.cost} bee${option.cost === 1 ? "" : "s"}`, `花 ${option.cost} 蜂给${colorName(option.color)}花区授粉`), why: text(`${area.count} zones × ${area.bees + 1} bees = ${points} area points. Only the best ${option.color} area counts, so your total rises by ${gain}. You keep ${player.reserve - option.cost} reserve bees.`, `${area.count} 个分区 × ${area.bees + 1} 蜂 = 花区 ${points} 分。每色只计最佳花区，所以总分实际增加 ${gain} 分，支付后储备剩 ${player.reserve - option.cost} 蜂。`), next: text(`Tap the empty bee space in row ${Math.floor(zone.anchor[1] / 2) + 1}, column ${Math.floor(zone.anchor[0] / 2) + 1}, then Pollinate.${view.stage === "bonus_bee" ? " This bonus does not use a new turn, but only the new tile is eligible." : " This uses your whole turn."}`, `点击第 ${Math.floor(zone.anchor[1] / 2) + 1} 行、第 ${Math.floor(zone.anchor[0] / 2) + 1} 列的空蜂位，再点 Pollinate。${view.stage === "bonus_bee" ? "这是不额外占回合的可选放蜂，但只能放在刚种植的板块上。" : "这会消耗整个回合。"}`), value, gain, zone: option.zone, beeCost: option.cost });
    }
    if (view.stage === "bonus_bee") {
      if (view.legal_actions.includes("skip")) candidates.push({ kind: "skip", title: text("Keep your bees and skip the bonus", "保留储备蜂，跳过可选授粉"), why: text(`You have ${player.reserve} reserve bees. ${pollination[0]?.gain ? "Skipping saves the bee cost for later choices, but gives up the immediate gain above." : "No affordable bonus improves your best color scores, so spending bees brings no immediate points."}`, `你有 ${player.reserve} 只储备蜂。${pollination[0]?.gain ? "跳过可以保留后续选板块或授粉的资源，但会放弃本次即时增分。" : "当前可负担的可选授粉不能提高各色最佳分数，花蜂没有即时得分收益。"}`), next: text("Use Skip below the garden. The planted tile stays in place.", "点击花园下方的 Skip，已经种植的板块会保留。"), value: pollination[0]?.gain ? (player.reserve <= 2 && incomeRounds ? 2 : 0) : 1 });
    } else {
      const addTile = (entry, cost, kind, slot) => {
        if (cost > player.reserve) return;
        const reserve = player.reserve - cost + (kind === "take_tile" ? entry.bees : 0);
        const best = bestPlanting(entry.tile_data, placementsFor(player, entry.tile_data, view.size), reserve);
        if (!best) {
          if (kind === "take_tile" && cost === 0) candidates.push({ kind, tile: entry.tile, title: text(`Take the free ${entry.tile.toUpperCase()} only to advance the field`, `只为推进市场而免费拿 ${entry.tile.toUpperCase()}`), why: text("No orientation fits your garden. You would have to discard it. Prefer a useful action if one is available.", "这块板块在所有朝向都放不下，拿后必须弃置。如有其他有效行动，应优先选择。"), next: text("Take the tile, then use Discard. Taking the last circle tile ends the season after resolution.", "拿取后点击 Discard。若这是圆环最后一块，处理完就会结束本季。"), value: -100 });
          return;
        }
        candidates.push({ kind, tile: entry.tile, slot, placement: best.placement, gain: best.gain, income: best.income, beeCost: cost, value: best.value + (reserve - player.reserve) * (player.reserve < 3 ? 1.8 : .9), title: text(`${kind === "take_small" ? "Buy small tile" : "Take"} ${entry.tile.toUpperCase()} · ${cost} bee${cost === 1 ? "" : "s"}`, `${kind === "take_small" ? "买小花田" : "拿花田"} ${entry.tile.toUpperCase()} · 花 ${cost} 蜂`), why: text(`Pay ${cost}${kind === "take_tile" ? ` and collect ${entry.bees}` : ""} bees, leaving ${reserve} in reserve. `, `支付 ${cost} 蜂${kind === "take_tile" ? `，取回板块上的 ${entry.bees} 蜂` : ""}，储备剩 ${reserve} 蜂。`) + plantingReason(best), next: text(`Select ${entry.tile.toUpperCase()} ${kind === "take_small" ? `in small-tile slot ${slot + 1}` : "in the circle"}, then Take. `, `选中${kind === "take_small" ? `小花田第 ${slot + 1} 位的` : "圆环中的"} ${entry.tile.toUpperCase()}，再点 Take。`) + placementStep(best.placement) });
      };
      if (view.legal_actions.includes("take_tile")) view.ring.forEach((entry, index) => addTile(entry, index, "take_tile"));
      if (view.legal_actions.includes("take_small")) view.small.forEach((entry, index) => { if (entry.tile) addTile(entry, 2, "take_small", index); });
      if (view.legal_actions.includes("take_bees")) {
        const supplies = [view.center, ...view.small.map((entry) => entry.bees)];
        const sources = supplies.flatMap((count, index) => Array(Math.min(2, count)).fill(index)).slice(0, 2);
        const futureBee = before.areas.some((area) => area.color !== "white" && area.bees + 1 > player.reserve && area.bees + 1 <= player.reserve + 2 && area.count * (area.bees + 1) > before.best[area.color] && area.zones.some((zone) => player.garden.zones.some((entry) => entry.id === zone && entry.bee_space && !entry.bee)));
        candidates.push({ kind: "take_bees", sources, title: text(`Collect two bees · reserve ${player.reserve} → ${player.reserve + 2}`, `取两蜂 · 储备 ${player.reserve} → ${player.reserve + 2}`), why: text(`The field has ${supplies.reduce((sum, count) => sum + count, 0)} available bees. ${futureBee ? "Two more would unlock a currently unaffordable scoring bee." : player.reserve < 2 ? "Your low reserve limits small tiles, skipping and pollination." : "This strengthens future buying and pollination but adds no points now."} This consumes a turn without removing a circle tile.`, `中央及空小花田位共有 ${supplies.reduce((sum, count) => sum + count, 0)} 蜂可取。${futureBee ? "多两蜂可解锁目前付不起的增分授粉。" : player.reserve < 2 ? "储备较少，限制了买小花田、跳板和授粉。" : "可为以后买板块和授粉备蜂，但本次不直接增分。"}这会消耗一回合，但不移除圆环板块。`), next: text(`Select ${sources.map((source) => source === 0 ? "one center bee" : `one bee from empty small-tile slot ${source}`).join(" + ")}, then Take 2. Circle-tile bees are not available this way.`, `选择${sources.map((source) => source === 0 ? "中央的一蜂" : `空小花田第 ${source} 位的一蜂`).join(" + ")}，再点 Take 2。圆环板块上的蜂不能这样取。`), value: (player.reserve < 2 ? 7 : player.reserve < 4 ? 3 : -.5) + (futureBee ? 5 : 0) });
      }
    }
    const usedKinds = new Set();
    candidates.sort((first, second) => second.value - first.value).forEach((candidate) => {
      if (report.recommendations.length >= 3 || usedKinds.has(candidate.kind)) return;
      report.recommendations.push(candidate);
      usedKinds.add(candidate.kind);
    });
    if (view.ring.length <= 2) report.note = text(`Only ${view.ring.length} circle tile${view.ring.length === 1 ? " remains" : "s remain"}. Taking the last ends this season after planting and optional pollination. `, `圆环只剩 ${view.ring.length} 块。拿完最后一块、完成种植与可选授粉后，本季立即结束。`) + report.note;
    return report;
  }

  const api = Object.freeze({ build: buildHints });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.flowerFieldsHints = api;
})(typeof window !== "undefined" ? window : globalThis);
