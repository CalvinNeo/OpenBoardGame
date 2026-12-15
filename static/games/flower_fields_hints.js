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
    const report = { context: "", available: [], recommendations: [], note: "" };
    const add = (kind, title, why, next, value = 0, details = {}) => report.recommendations.push({ kind, title, why, next, value, ...details });
    if (options.connected === false) {
      report.context = text("Disconnected. This garden may be out of date.", "连接已断开，花园可能不是最新状态。");
      add("reconnect", text("Reconnect first", "先重连"), text("The market and bee supply may have changed.", "市场和蜂的供应可能已经变化。"), text("Use Reconnect next to the game title.", "点击游戏标题旁的 Reconnect。"));
      return report;
    }
    if (!view) {
      report.context = text("The game has not started.", "游戏还没开始。");
      add("lobby", text("Ready up in Room Control", "在 Room Control 准备"), text("Everyone must be ready before the host can start the game.", "所有人准备后，房主才能开始这一局。"), text("Press Ready, then let the host choose Start.", "先点 Ready，等房主点 Start。"));
      return report;
    }
    const player = view.players.find((member) => member.player_id === view.you);
    if (!player) {
      report.context = text("You are spectating.", "你正在旁观。");
      add("watch", text("Look at the player gardens", "查看玩家花园"), text("You have no moves in this game.", "这一局你没有可执行的行动。"), text("Use the player tabs to compare gardens.", "切换玩家标签对比各自的花园。"));
      return report;
    }
    report.context = text(`Season ${view.season}/3 · ${player.name} · ${player.reserve} bee${player.reserve === 1 ? "" : "s"} · ${player.score.total} point${player.score.total === 1 ? "" : "s"}`, `第 ${view.season}/3 季 · ${player.name} · 储备 ${player.reserve} 蜂 · ${player.score.total} 分`);
    if (options.busy) {
      add("waiting", text("Wait for the server", "等待服务端确认"), text("Your last move is still being confirmed.", "上一步操作还在确认中。"), text("Hint updates when the new garden arrives.", "收到新局面后 Hint 会自动更新。"));
      return report;
    }
    if (["season_review", "final_review", "game_over"].includes(view.stage)) {
      const confirmed = view.ready.includes(view.you);
      const final = view.season === 3;
      add("review", text(final ? "Check the final scores" : "Check this season's income", final ? "核对最终得分" : "核对本季收入"), text(final ? `Your colors and lines total ${player.score.total} points.` : `Hives ${player.score.hives} minus webs ${player.score.webs} set this season's bees.`, final ? `你的花色与行列合计 ${player.score.total} 分。` : `蜂巢 ${player.score.hives} 减蛛网 ${player.score.webs} 决定本季的蜂。`), text("Close Hint and open Review results.", "关闭 Hint，打开 Review results。"));
      add(view.game_over ? "play_again" : confirmed ? "waiting" : final ? "confirm_end" : "next_round", text(view.game_over ? "Play again" : confirmed ? "Wait for the others" : final ? "Confirm your result" : "Go to the next season", view.game_over ? "再来一局" : confirmed ? "等待其他人" : final ? "确认终局" : "进入下一季"), text(`${view.ready.length}/${view.players.length} confirmed.`, `已有 ${view.ready.length}/${view.players.length} 人确认。`), text(view.game_over ? "Use Play Again in Room Control." : confirmed ? "Nothing to press while they decide." : `Press ${final ? "Confirm result" : "Next Round"} in the review.`, view.game_over ? "使用 Room Control 的 Play Again。" : confirmed ? "不用再点，等其他人确认。" : `在结算窗口点 ${final ? "Confirm result" : "Next Round"}。`));
      return report;
    }
    if (view.active_player !== view.you) {
      const active = view.players.find((member) => member.player_id === view.active_player);
      add("waiting", text(`Wait for ${active?.name || "the active gardener"}`, `等待 ${active?.name || "当前玩家"}`), text("The market and bee costs can change before your turn.", "轮到你之前，市场和放蜂成本都可能变化。"), text("Open Hint again on your turn.", "轮到你时再看 Hint。"));
      return report;
    }
    const labels = { take_tile: ["Take a circle tile", "拿圆环花田"], take_small: ["Buy a small tile", "买小花田"], take_bees: ["Collect exactly two bees", "取两蜂"], pollinate: ["Pollinate an empty bee space", "给空蜂位授粉"], place: ["Plant the pending tile", "放置手上板块"], discard: ["Discard the unplantable tile", "弃置无处可放的板块"], skip: ["Skip optional pollination", "跳过可选授粉"] };
    report.available = view.legal_actions.filter((kind) => labels[kind]).map((kind) => labels[kind][chinese ? 1 : 0]);
    if (view.legal_actions.includes("discard")) {
      add("discard", text(`Discard ${view.pending.id.toUpperCase()}`, `弃置 ${view.pending.id.toUpperCase()}`), text("No orientation fits your garden.", "任何朝向都放不进你的花园。"), text("Press Discard below the garden.", "点击花园下方的 Discard。"));
      return report;
    }
    const before = analyze(player.garden, view.size);
    const incomeRounds = 3 - view.season;
    const coordinates = (placement) => text(`row ${placement.y + 1}, column ${placement.x + 1}`, `第 ${placement.y + 1} 行、第 ${placement.x + 1} 列`);
    const placementStep = (placement) => text(`Count rows and columns from the garden's top-left, starting at 1. Rotate ${placement.rotation * 90}° clockwise from the market view, position the rotated tile's top-left corner at ${coordinates(placement)}, then choose Place.`, `从花园左上角数格，行列从 1 开始。以市场朝向为起点顺时针旋转 ${placement.rotation * 90}°，让旋转后板块的左上角落在${coordinates(placement)}，再点 Place。`);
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
      const lines = best.after.lines - before.lines;
      const effects = [];
      if (best.gain > 0) effects.push(text(`adds ${best.gain} point${best.gain === 1 ? "" : "s"}${lines ? `, including ${lines} completed line${lines === 1 ? "" : "s"}` : ""}`, `增加 ${best.gain} 分${lines ? `，其中包含补满 ${lines} 条行列的奖励` : ""}`));
      if (best.gain < 0) effects.push(text(`loses ${-best.gain} current point${best.gain === -1 ? "" : "s"}`, `损失 ${-best.gain} 分`));
      if (incomeRounds && best.income !== 0) effects.push(text(`${best.income > 0 ? "increases" : "reduces"} each remaining season's bee income by ${Math.abs(best.income)}`, `${best.income > 0 ? "增加" : "减少"}后续每次季末收入 ${Math.abs(best.income)} 蜂`));
      if (effects.length < 2 && best.bonus > 0) effects.push(text(`lets you spend bees after planting to gain ${best.bonus} more point${best.bonus === 1 ? "" : "s"}`, `种下后可付费授粉增加 ${best.bonus} 分`));
      if (effects.length < 2 && best.after.growth > before.growth && incomeRounds) effects.push(text("enlarges a same-color area for later pollination", "扩大同色花区，方便以后授粉得分"));
      if (!effects.length) effects.push(text("fills gaps toward complete rows and columns without adding points yet", "先填补空隙、推进完整行列，暂时不加分"));
      return text(`This ${effects.slice(0, 2).join(" and ")}.`, `这个摆法${effects.slice(0, 2).join("，也")}。`);
    }
    if (view.stage === "place") {
      const best = bestPlanting(view.pending, view.placements, player.reserve);
      if (best) add("place", text(`Plant ${view.pending.id.toUpperCase()} at ${coordinates(best.placement)}`, `先把 ${view.pending.id.toUpperCase()} 种在${coordinates(best.placement)}`), plantingReason(best), placementStep(best.placement), best.value, { tile: view.pending.id, placement: best.placement, gain: best.gain, income: best.income });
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
      const { option, gain, value } = pollination[0];
      const zone = player.garden.zones.find((entry) => entry.id === option.zone);
      const why = gain > 0 ? text(`This adds ${gain} point${gain === 1 ? "" : "s"} to your total${view.stage === "bonus_bee" ? " without using another turn" : ` and leaves ${player.reserve - option.cost} reserve bees`}.`, `总分能增加 ${gain} 分${view.stage === "bonus_bee" ? "，还不额外占用回合" : `，付完还剩 ${player.reserve - option.cost} 蜂`}。`) : text("This area still scores no more than your best area of that color, so save the bees unless you plan to expand it.", "这片花区仍没超过同色最佳得分，除非打算继续扩大，否则先省下这些蜂。");
      candidates.push({ kind: "pollinate", title: text(`Pollinate ${colorName(option.color)} for ${option.cost} bee${option.cost === 1 ? "" : "s"}`, `花 ${option.cost} 蜂给${colorName(option.color)}花区授粉`), why, next: text(`Count from the garden's top-left and tap the empty bee space at row ${Math.floor(zone.anchor[1] / 2) + 1}, column ${Math.floor(zone.anchor[0] / 2) + 1}, then choose Pollinate.${view.stage === "bonus_bee" ? " Only the new tile is eligible, and this costs no extra turn." : " This uses your turn."}`, `从花园左上角数，点击第 ${Math.floor(zone.anchor[1] / 2) + 1} 行、第 ${Math.floor(zone.anchor[0] / 2) + 1} 列的空蜂位，再点 Pollinate。${view.stage === "bonus_bee" ? "只能选新板块上的蜂位，不额外占用回合。" : "这会用掉本回合。"}`), value, gain, zone: option.zone, beeCost: option.cost });
    }
    if (view.stage === "bonus_bee") {
      if (view.legal_actions.includes("skip")) candidates.push({ kind: "skip", title: text("Skip the bonus and keep your bees", "跳过可选授粉，保留蜂"), why: pollination[0]?.gain ? text(`Skipping keeps your ${player.reserve} bees for later.`, `跳过可以留着 ${player.reserve} 蜂以后用。`) : text("No affordable bonus raises your score.", "没有付得起的授粉能提高分数。"), next: text("Press Skip below the garden.", "点击花园下方的 Skip。"), value: pollination[0]?.gain ? (player.reserve <= 2 && incomeRounds ? 2 : 0) : 1 });
    } else {
      const addTile = (entry, cost, kind, slot) => {
        if (cost > player.reserve) return;
        const reserve = player.reserve - cost + (kind === "take_tile" ? entry.bees : 0);
        const best = bestPlanting(entry.tile_data, placementsFor(player, entry.tile_data, view.size), reserve);
        if (!best) {
          if (kind === "take_tile" && cost === 0) candidates.push({ kind, tile: entry.tile, title: text(`Take ${entry.tile.toUpperCase()} only to move the market on`, `只为了推进市场而拿 ${entry.tile.toUpperCase()}`), why: text("No orientation fits, so you must discard it.", "任何朝向都放不下，拿了只能弃置。"), next: text("Take it, then Discard.", "先拿取，再点 Discard。"), value: -100 });
          return;
        }
        candidates.push({ kind, tile: entry.tile, slot, placement: best.placement, gain: best.gain, income: best.income, beeCost: cost, value: best.value + (reserve - player.reserve) * (player.reserve < 3 ? 1.8 : .9), title: text(`${kind === "take_small" ? "Buy small tile" : "Take"} ${entry.tile.toUpperCase()} for ${cost} bee${cost === 1 ? "" : "s"}`, `${kind === "take_small" ? "买小花田" : "拿花田"} ${entry.tile.toUpperCase()}（${cost} 蜂）`), why: plantingReason(best), next: text(`Select ${entry.tile.toUpperCase()} ${kind === "take_small" ? `in small-tile slot ${slot + 1}` : "in the circle"}, then choose Take. `, `选中${kind === "take_small" ? `小花田第 ${slot + 1} 位的` : "圆环中的"} ${entry.tile.toUpperCase()}，再点 Take。`) + placementStep(best.placement) });
      };
      if (view.legal_actions.includes("take_tile")) view.ring.forEach((entry, index) => addTile(entry, index, "take_tile"));
      if (view.legal_actions.includes("take_small")) view.small.forEach((entry, index) => { if (entry.tile) addTile(entry, 2, "take_small", index); });
      if (view.legal_actions.includes("take_bees")) {
        const supplies = [view.center, ...view.small.map((entry) => entry.bees)];
        const sources = supplies.flatMap((count, index) => Array(Math.min(2, count)).fill(index)).slice(0, 2);
        const futureBee = before.areas.some((area) => area.color !== "white" && area.bees + 1 > player.reserve && area.bees + 1 <= player.reserve + 2 && area.count * (area.bees + 1) > before.best[area.color] && area.zones.some((zone) => player.garden.zones.some((entry) => entry.id === zone && entry.bee_space && !entry.bee)));
        candidates.push({ kind: "take_bees", sources, title: text(`Collect 2 bees (reserve ${player.reserve} → ${player.reserve + 2})`, `取 2 蜂（储备 ${player.reserve} → ${player.reserve + 2}）`), why: text(futureBee ? "Two more bees unlock a scoring pollination you cannot afford yet." : player.reserve < 2 ? "Your reserve is low, so collecting bees restores the option to buy a small tile." : "More bees leave room for later tile choices and pollination, but score nothing now.", futureBee ? "多两蜂就付得起一次目前做不了的增分授粉。" : player.reserve < 2 ? "储备太少买不起小花田，先补蜂就能重新选择。" : "先留蜂方便以后选板和授粉，但这回合不会加分。"), next: text(`Select ${sources.map((source) => source === 0 ? "one center bee" : `one bee from empty small-tile slot ${source}`).join(" + ")}, then Take 2.`, `选择${sources.map((source) => source === 0 ? "中央的一蜂" : `空小花田第 ${source} 位的一蜂`).join(" + ")}，再点 Take 2。`), value: (player.reserve < 2 ? 7 : player.reserve < 4 ? 3 : -.5) + (futureBee ? 5 : 0) });
      }
    }
    const usedKinds = new Set();
    candidates.sort((first, second) => second.value - first.value).forEach((candidate) => {
      if (report.recommendations.length >= 3 || usedKinds.has(candidate.kind)) return;
      report.recommendations.push(candidate);
      usedKinds.add(candidate.kind);
    });
    if (view.ring.length <= 2) report.note = text(`Only ${view.ring.length} circle tile${view.ring.length === 1 ? "" : "s"} left. Taking the last ends the season after planting and any bonus pollination.`, `圆环只剩 ${view.ring.length} 块，最后一块完成种植和可选授粉后，本季就结束。`);
    return report;
  }

  const api = Object.freeze({ build: buildHints });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.flowerFieldsHints = api;
})(typeof window !== "undefined" ? window : globalThis);
