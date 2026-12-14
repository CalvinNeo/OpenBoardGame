(() => {
  "use strict";

  const COLOR_WORD = {
    zh: { blue: "蓝色", yellow: "黄色", red: "红色", orange: "橙色", white: "白色" },
    en: { blue: "Blue", yellow: "Yellow", red: "Red", orange: "Orange", white: "White" },
  };
  const VALUE = [4, 3, 3, 2, 2, 1, 1, 2];
  const TRACK = [0, -1, -2, -4, -5, -8, -10, -12, -15, -18];

  function freeSpaces(slot, color) {
    let free = 0;
    for (let index = 0; index < slot.pattern.length; index += 1) {
      if (slot.panes[index] === null && (slot.pattern[index] === color || slot.pattern[index] === "joker")) free += 1;
    }
    return free;
  }

  function windowHasPane(player, index) {
    return player.windows[index][0] !== null || player.windows[index][1] !== null;
  }

  function completionPoints(player, index) {
    let points = VALUE[index];
    for (let other = index + 1; other < 8; other += 1) {
      if (windowHasPane(player, other)) points += VALUE[other];
    }
    return points;
  }

  function marginalBroken(index) {
    const last = TRACK.length - 1;
    if (index >= last - 1) return Math.abs(TRACK[last]) + 4;
    return Math.abs(TRACK[index + 1]) - Math.abs(TRACK[index]) + 0.4;
  }

  function colorCountOnWindows(player, color) {
    let count = 0;
    player.windows.forEach((window) => window.forEach((pane) => { if (pane === color) count += 1; }));
    return count;
  }

  function options(view, me) {
    const list = [];
    const sources = [];
    view.factories.forEach((factory, index) => {
      if (factory.length) sources.push({ type: "factory", index: index, tiles: factory });
    });
    sources.push({ type: "center", index: null, tiles: view.center });
    sources.forEach((source) => {
      view.colors.forEach((color) => {
        const count = source.tiles.filter((tile) => tile === color).length;
        if (!count) return;
        const token = source.type === "center" && view.center_token;
        const cost = marginalBroken(me.broken);
        const reachable = [];
        me.strips.forEach((slot, index) => {
          if (slot.removed || index < me.glazier) return;
          const free = freeSpaces(slot, color);
          if (free > 0) reachable.push({ index: index, free: free });
        });
        if (!reachable.length) {
          list.push({
            source: source, color: color, count: count, token: token, slot: -1,
            placed: 0, broken: count, completes: false, value: -count * (cost + 0.3), potential: 0,
          });
          return;
        }
        reachable.forEach((target) => {
          const slot = me.strips[target.index];
          const placed = Math.min(target.free, count);
          const broken = count - placed;
          const filled = slot.panes.filter((pane) => pane !== null).length;
          const total = slot.pattern.length;
          const completes = filled + placed === total;
          const panesAfter = slot.panes.filter((pane) => pane !== null).concat(new Array(placed).fill(color));
          const bonus = view.round_color ? panesAfter.filter((pane) => pane === view.round_color).length : 0;
          const potential = completionPoints(me, target.index) + bonus;
          let value = placed * 0.9 - broken * cost - (token ? cost : 0);
          value += potential * (Math.pow((filled + placed) / total, 1.6) - Math.pow(filled / total, 1.6)) * 0.85;
          if (completes) value += 1.2;
          if (filled === 0 && target.index > 0) value += 0.25 * VALUE[target.index];
          value -= Math.max(0, target.index - me.glazier) * 0.12;
          list.push({
            source: source, color: color, count: count, token: token, slot: target.index,
            placed: placed, broken: broken, completes: completes, value: value, potential: potential, bonus: bonus,
          });
        });
      });
    });
    return list;
  }

  window.getAzulSintraHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const colorName = (color) => COLOR_WORD[en ? "en" : "zh"][color] || color;
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title: title, reasons: reasons });

    if (!view || !view.players) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("先在 Room Control 准备并按 Start", "Get ready in Room Control and press Start"),
        [say("开局后每回合拿一种颜色的全部玻璃片，放到工匠够得着的花纹条上。", "Each turn you take every pane of one colour and place them on a strip your glazier can reach.")]);
      return model;
    }

    const me = view.players.find((player) => player.player_id === view.you) || null;
    if (view.game_over) {
      model.summary = say("这一局结束了。", "The game is over.");
      add(say("看终局计分表里每一项得分", "Read the final table to see where every point came from"),
        [say("同分时碎玻璃扣得少的人赢。", "On a tie the player who lost fewer points to broken glass wins.")]);
      return model;
    }
    if (view.phase === "final_review") {
      model.summary = say("终局计分已经算好，等所有人确认。", "The final scores are in. Everyone has to confirm.");
      add(say("核对计分表后点 Confirm", "Check the score table, then press Confirm"),
        [say("所有人确认后 Room Control 才会放开 Play Again。", "Play Again unlocks only after every player confirms.")]);
      return model;
    }
    if (view.phase === "round_end") {
      model.summary = say("第 " + view.round + " 轮结束。", "Round " + view.round + " is over.");
      add(say("看完本轮小结后点 Next Round", "Read the round summary, then press Next Round"),
        [say("所有人都确认后才会开始下一轮。", "The next round starts only after every player confirms.")]);
      return model;
    }
    if (!me) {
      model.summary = say("你不在这一局里。", "You are not in this game.");
      return model;
    }
    if (view.phase === "keep_choice" && view.pending && view.pending.player_id === view.you) {
      let best = null;
      let bestCount = -1;
      view.pending.options.forEach((color) => {
        const count = colorCountOnWindows(me, color);
        if (count > bestCount) { best = color; bestCount = count; }
      });
      model.summary = say("第 " + (view.pending.slot + 1) + " 扇窗户完成了，要留下一块玻璃片。", "Window " + (view.pending.slot + 1) + " is complete and you keep one pane.");
      add(say("留下" + colorName(best), "Keep " + colorName(best)),
        [say("B 面的终局奖励是完成的窗户数乘上窗户上数量最多的颜色，你现在窗户上有 " + bestCount + " 块" + colorName(best) + "。", "The side B bonus is completed windows times your most common window colour, and you already have " + bestCount + " " + colorName(best) + " panes on the windows.")]);
      model.notes.push(say("提示只给建议，不会替你落子。", "Hint only advises. It never places anything for you."));
      return model;
    }
    if (view.current_turn !== view.you) {
      const name = (view.players.find((player) => player.player_id === view.current_turn) || {}).name || say("对手", "your opponent");
      model.summary = say("现在轮到 " + name + "。", "It is " + name + "'s turn.");
      add(say("先看工匠够得着哪几条花纹条", "Check which strips your glazier can reach"),
        [say("轮到你时再打开 Hint，局势会跟着变。", "Open Hint again on your turn, because the table will have changed.")]);
      return model;
    }

    const list = options(view, me).sort((first, second) => second.value - first.value);
    const bonus = view.round_color ? colorName(view.round_color) : "";
    model.summary = say(
      "轮到你了。工匠在第 " + (me.glazier + 1) + " 条花纹条上，本轮奖励色是" + bonus + "。",
      "Your turn. Your glazier is on strip " + (me.glazier + 1) + " and this round's bonus colour is " + bonus + ".",
    );
    list.slice(0, 3).forEach((option) => {
      const from = option.source.type === "center"
        ? say("中央", "the center")
        : say("工厂 " + (option.source.index + 1), "Factory " + (option.source.index + 1));
      const color = colorName(option.color);
      if (option.slot < 0) {
        add(say("从" + from + "拿 " + option.count + " 块" + color + "，全部碎掉", "Take " + option.count + " " + color + " from " + from + " and break them all"),
          [say("工匠够得着的花纹条都没有这种颜色的空格，每碎一块都会让碎玻璃轨道再扣分。", "No strip within reach has a free space of that colour, and every broken pane costs more on the broken glass track.")]);
        return;
      }
      const reasons = [];
      if (option.completes) {
        reasons.push(say("这条就填满了：窗户得 " + option.potential + " 分" + (option.bonus ? "，其中颜色奖励 " + option.bonus + " 分" : "") + "。", "That completes the strip: the window scores " + option.potential + (option.bonus ? " including " + option.bonus + " colour bonus" : "") + "."));
      } else {
        const left = me.strips[option.slot].pattern.length - me.strips[option.slot].panes.filter((pane) => pane !== null).length - option.placed;
        reasons.push(say("填上 " + option.placed + " 格，这条还差 " + left + " 格。", "It fills " + option.placed + " spaces and leaves " + left + " to go."));
      }
      if (option.broken) reasons.push(say("多出的 " + option.broken + " 块会碎掉，碎玻璃轨道继续下移。", "The extra " + option.broken + " will break and push your broken glass marker down."));
      if (option.token) reasons.push(say("第一个从中央拿要同时拿起始标记，再碎 1 块，但下一轮由你先手。", "Taking from the center first also takes the start tile and breaks 1 pane, but you start the next round."));
      if (option.slot > me.glazier) reasons.push(say("工匠要向右移到第 " + (option.slot + 1) + " 条。", "Your glazier moves right to strip " + (option.slot + 1) + "."));
      add(say("从" + from + "拿 " + option.count + " 块" + color + "，放到第 " + (option.slot + 1) + " 条", "Take " + option.count + " " + color + " from " + from + " and place them on strip " + (option.slot + 1)), reasons);
    });
    if (view.legal_actions.indexOf("reset_glazier") >= 0 && (!list.length || list[0].value < 1.2)) {
      add(say("把工匠移回最左边的花纹条", "Move your glazier back to the leftmost strip"),
        [say("够得着的花纹条都没有好位置，这一步用掉一个回合，但下一回合选择更多。", "Nothing within reach is worth much. It costs a turn, but next turn you can reach every strip.")]);
    }
    model.notes.push(say("提示只给建议，不会替你落子。", "Hint only advises. It never places anything for you."));
    return model;
  };
})();
