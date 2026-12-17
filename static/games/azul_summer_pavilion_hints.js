(() => {
  "use strict";

  const COLOR_WORD = {
    zh: { red: "红色", blue: "蓝色", yellow: "黄色", orange: "橙色", green: "绿色", purple: "紫色" },
    en: { red: "Red", blue: "Blue", yellow: "Yellow", orange: "Orange", green: "Green", purple: "Purple" },
  };
  const STAR_WORD = {
    zh: { center: "中心星", red: "红星", blue: "蓝星", yellow: "黄星", orange: "橙星", green: "绿星", purple: "紫星" },
    en: { center: "centre star", red: "red star", blue: "blue star", yellow: "yellow star", orange: "orange star", green: "green star", purple: "purple star" },
  };
  const FEATURE_WORD = {
    zh: { pillar: "柱子", statue: "雕像", window: "窗户" },
    en: { pillar: "pillar", statue: "statue", window: "window" },
  };

  function cellsOf(view) {
    const cells = [];
    view.board.stars.forEach((star, starIndex) => star.cells.forEach((cell, cellIndex) => {
      cells.push({ space: cell.space, number: cell.number, star: star, starIndex: starIndex, cellIndex: cellIndex });
    }));
    return cells;
  }

  function centreColors(board) {
    const list = [];
    for (let space = 0; space < 6; space += 1) {
      if (board[space] && list.indexOf(board[space]) < 0) list.push(board[space]);
    }
    return list;
  }

  // Tiles of this colour the board can still use: its own star plus one centre space.
  function needFor(board, cells, color) {
    let need = 0;
    cells.forEach((cell) => {
      if (board[cell.space] === null && cell.star.color === color) need += cell.number;
    });
    if (centreColors(board).indexOf(color) < 0) {
      const free = cells
        .filter((cell) => cell.star.id === "center" && board[cell.space] === null)
        .map((cell) => cell.number);
      if (free.length) need += Math.min.apply(null, free);
    }
    return need;
  }

  function starProgress(board, star) {
    return star.cells.filter((cell) => board[cell.space] !== null).length;
  }

  function takeOptions(view, me, cells) {
    const wild = view.wild_color;
    const sources = [];
    view.factories.forEach((factory, index) => {
      if (factory.length) sources.push({ type: "factory", index: index, tiles: factory });
    });
    if (view.center.length) sources.push({ type: "center", index: null, tiles: view.center });
    const list = [];
    sources.forEach((source) => {
      const onlyWild = source.tiles.every((tile) => tile === wild);
      view.colors.forEach((color) => {
        const count = source.tiles.filter((tile) => tile === color).length;
        if (!count) return;
        if (color === wild && !onlyWild) return;
        const colorCount = color === wild ? 1 : count;
        const extraWild = color !== wild && source.tiles.indexOf(wild) >= 0 ? 1 : 0;
        const token = source.type === "center" && view.center_token;
        const need = needFor(me.board, cells, color);
        const have = me.hand[color] || 0;
        const useful = Math.max(0, Math.min(colorCount, need - have));
        const surplus = colorCount - useful;
        const freeCorners = Math.max(0, 4 - me.corners.length);
        const wildTaken = extraWild + (color === wild ? 1 : 0);
        const star = view.board.stars.find((entry) => entry.color === color);
        const progress = star ? starProgress(me.board, star) : 0;
        let value = useful * 1.15 + wildTaken * 0.9 - surplus * 0.4 + progress * 0.12;
        if (surplus > freeCorners) value -= (surplus - freeCorners) * 0.5;
        if (token) value += 0.5 - (colorCount + extraWild) * 0.85;
        list.push({
          source: source, color: color, colorCount: colorCount, extraWild: extraWild, token: token,
          need: need, have: have, useful: useful, surplus: surplus, value: value, star: star,
        });
      });
    });
    return list.sort((first, second) => second.value - first.value);
  }

  function placeOptions(view, me, cells) {
    const wild = view.wild_color;
    const centre = centreColors(me.board);
    const list = [];
    cells.forEach((cell) => {
      if (me.board[cell.space] !== null) return;
      const colors = cell.star.color ? [cell.star.color] : view.colors.filter((color) => centre.indexOf(color) < 0);
      colors.forEach((color) => {
        const have = me.hand[color] || 0;
        if (have < 1) return;
        const extra = cell.number - 1;
        const wildAvail = wild !== color ? (me.hand[wild] || 0) : 0;
        if (have - 1 + wildAvail < extra) return;
        const wildUsed = Math.max(0, extra - (have - 1));
        const base = cell.starIndex * 6;
        const neighbours = [base + ((cell.cellIndex + 1) % 6), base + ((cell.cellIndex + 5) % 6)]
          .filter((space) => me.board[space] !== null).length;
        const points = 1 + neighbours;
        const features = view.board.features.filter((feature) =>
          feature.cells.indexOf(cell.space) >= 0
          && feature.cells.every((space) => space === cell.space || me.board[space] !== null));
        const bonusTiles = features.reduce((sum, feature) => sum + feature.tiles, 0);
        const filled = starProgress(me.board, cell.star);
        const starGain = cell.star.end_bonus * (Math.pow((filled + 1) / 6, 2) - Math.pow(filled / 6, 2));
        const sameNumber = cells.filter((entry) => entry.number === cell.number && me.board[entry.space] !== null).length;
        const numberBonus = view.board.numbers[String(cell.number)] || 0;
        const numberGain = numberBonus * (Math.pow((sameNumber + 1) / 7, 3) - Math.pow(sameNumber / 7, 3));
        const value = points + bonusTiles * 1.8 + starGain * 0.8 + numberGain * 0.6 - wildUsed * 0.35 - 0.1 * cell.number;
        list.push({
          cell: cell, color: color, wildUsed: wildUsed, points: points, neighbours: neighbours,
          features: features, bonusTiles: bonusTiles, starAfter: filled + 1, value: value,
        });
      });
    });
    return list.sort((first, second) => second.value - first.value);
  }

  function keepAdvice(view, me, cells) {
    const tiles = [];
    view.colors.forEach((color) => {
      for (let count = 0; count < (me.hand[color] || 0); count += 1) {
        tiles.push({ color: color, need: needFor(me.board, cells, color) });
      }
    });
    tiles.sort((first, second) => second.need - first.need);
    return tiles.slice(0, 4);
  }

  window.getAzulPavilionHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const words = COLOR_WORD[en ? "en" : "zh"];
    const stars = STAR_WORD[en ? "en" : "zh"];
    const features = FEATURE_WORD[en ? "en" : "zh"];
    const colorName = (color) => words[color] || color;
    const starName = (star) => stars[star.id] || star.id;
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title: title, reasons: reasons });
    const adviceNote = say("提示只给建议，不会替你落子。", "Hint only advises. It never places anything for you.");

    if (!view || !view.players || !view.board) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("先在 Room Control 准备并按 Start", "Get ready in Room Control and press Start"),
        [say("开局后每一轮先轮流拿砖，再轮流把砖放到自己的星图上。", "Each round you first draft tiles in turn, then take turns placing them on your own board.")]);
      return model;
    }
    if (view.game_over) {
      model.summary = say("这一局结束了。", "The game is over.");
      add(say("看终局计分表里每一项得分", "Read the final table to see where every point came from"),
        [say("总分最高的人赢，同分的人一起赢。", "The highest total wins, and players tied for the lead win together.")]);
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
    const me = view.players.find((player) => player.player_id === view.you) || null;
    if (!me) {
      model.summary = say("你不在这一局里。", "You are not in this game.");
      return model;
    }
    const cells = cellsOf(view);
    const wild = colorName(view.wild_color);

    if (view.phase === "bonus_pick" && view.pending && view.pending.player_id === view.you) {
      const count = view.pending.count;
      const scored = [];
      view.supply.forEach((tile, index) => {
        if (!tile) return;
        scored.push({ index: index, tile: tile, need: needFor(me.board, cells, tile) - (me.hand[tile] || 0), wild: tile === view.wild_color });
      });
      scored.sort((first, second) => (second.need - first.need) || ((second.wild ? 1 : 0) - (first.wild ? 1 : 0)) || (first.index - second.index));
      const picks = scored.slice(0, count);
      model.summary = say("你围满了标记，要从补给里挑 " + count + " 块奖励砖。", "You completed a feature, so pick " + count + " bonus tile" + (count > 1 ? "s" : "") + " from the supply.");
      if (picks.length) {
        add(say("拿 " + picks.map((pick) => colorName(pick.tile)).join(" + "), "Take " + picks.map((pick) => colorName(pick.tile)).join(" + ")),
          picks.map((pick) => (pick.wild
            ? say(colorName(pick.tile) + "是本轮万能色，可以付任何格子的费用。", colorName(pick.tile) + " is this round's wild colour and can pay for any space.")
            : say(colorName(pick.tile) + "的星还差 " + Math.max(0, pick.need) + " 块。", "The " + colorName(pick.tile).toLowerCase() + " star still needs " + Math.max(0, pick.need) + " tiles."))));
      }
      model.notes.push(adviceNote);
      return model;
    }
    if (view.current_turn !== view.you) {
      const name = (view.players.find((player) => player.player_id === view.current_turn) || {}).name || say("对手", "your opponent");
      model.summary = say("现在轮到 " + name + "。", "It is " + name + "'s turn.");
      add(say("先看哪颗星最接近填满", "Check which star is closest to complete"),
        [say("轮到你时再打开 Hint，局势会跟着变。", "Open Hint again on your turn, because the table will have changed.")]);
      return model;
    }

    if (view.phase === "drafting") {
      model.summary = say("轮到你拿砖了。本轮万能色是" + wild + "。", "Your turn to draft. This round's wild colour is " + wild + ".");
      const options = takeOptions(view, me, cells);
      options.slice(0, 3).forEach((option) => {
        const from = option.source.type === "center"
          ? say("中央", "the center")
          : say("工厂 " + (option.source.index + 1), "Factory " + (option.source.index + 1));
        const reasons = [];
        if (option.useful > 0) {
          reasons.push(say(
            (option.star ? stars[option.star.id] : "中心星") + "还需要 " + option.need + " 块" + colorName(option.color) + "，你手里有 " + option.have + " 块。",
            (option.star ? "The " + stars[option.star.id] : "The centre star") + " still needs " + option.need + " " + colorName(option.color).toLowerCase() + " tiles and you hold " + option.have + ".",
          ));
        } else {
          reasons.push(say("星图现在用不上更多" + colorName(option.color) + "，拿了只能留着或者丢掉。", "Your board cannot use more " + colorName(option.color).toLowerCase() + " right now, so these would only be kept or dropped."));
        }
        if (option.extraWild) reasons.push(say("这一堆里混着万能色，必须一起拿走，它能付任何格子的费用。", "A wild tile is mixed in and comes along. It can pay for any space."));
        if (option.surplus) reasons.push(say("多出的 " + option.surplus + " 块暂时用不上，过牌时最多留 4 块在四角。", option.surplus + " extra tile" + (option.surplus > 1 ? "s" : "") + " cannot be placed yet, and you can only keep 4 in the corners when passing."));
        if (option.token) reasons.push(say("第一个从中央拿要拿起始标记，按拿的砖数每块扣 1 分，但下一轮由你先手。", "Taking from the center first also takes the start marker. It costs 1 point per tile taken, but you start the next round."));
        add(say(
          "从" + from + "拿 " + option.colorCount + " 块" + colorName(option.color) + (option.extraWild ? "（加 1 块万能色）" : ""),
          "Take " + option.colorCount + " " + colorName(option.color).toLowerCase() + (option.extraWild ? " (plus 1 wild)" : "") + " from " + from,
        ), reasons);
      });
      if (!options.length) add(say("现在没有可以拿的砖", "There is nothing to take right now"), []);
      model.notes.push(adviceNote);
      return model;
    }

    if (view.phase === "placing") {
      const options = placeOptions(view, me, cells);
      model.summary = say("轮到你放砖了。手里有 " + me.hand_total + " 块，本轮万能色是" + wild + "。", "Your turn to place. You hold " + me.hand_total + " tile" + (me.hand_total === 1 ? "" : "s") + " and this round's wild colour is " + wild + ".");
      options.slice(0, 3).forEach((option) => {
        const cell = option.cell;
        const reasons = [];
        reasons.push(say(
          "这一格现在得 " + option.points + " 分（相邻已填 " + option.neighbours + " 格），花费 " + cell.number + " 块砖" + (option.wildUsed ? "，其中 " + option.wildUsed + " 块用万能色付" : "") + "。",
          "This space scores " + option.points + " now (" + option.neighbours + " filled neighbour" + (option.neighbours === 1 ? "" : "s") + ") and costs " + cell.number + " tiles" + (option.wildUsed ? ", " + option.wildUsed + " of them wild" : "") + ".",
        ));
        if (option.bonusTiles) {
          reasons.push(say(
            "放下去就围满" + option.features.map((feature) => features[feature.kind]).join("和") + "，可以拿 " + option.bonusTiles + " 块奖励砖。",
            "It completes the " + option.features.map((feature) => features[feature.kind]).join(" and the ") + ", so you take " + option.bonusTiles + " bonus tile" + (option.bonusTiles > 1 ? "s" : "") + ".",
          ));
        }
        reasons.push(say(
          starName(cell.star) + "会填到 " + option.starAfter + "/6 格，填满终局得 " + cell.star.end_bonus + " 分。",
          "The " + starName(cell.star) + " reaches " + option.starAfter + " of 6 spaces, and a full star is worth " + cell.star.end_bonus + " at the end.",
        ));
        add(say("把" + colorName(option.color) + "放到" + starName(cell.star) + "的 " + cell.number + " 格", "Place " + colorName(option.color).toLowerCase() + " on the " + cell.number + " of the " + starName(cell.star)), reasons);
      });
      const best = options.length ? options[0].value : -1;
      if (!options.length || best < 0.8) {
        const keep = keepAdvice(view, me, cells);
        const reasons = [];
        if (!options.length) reasons.push(say("星图上没有任何格子付得起你手里的砖。", "No space on your board can be paid for with the tiles you hold."));
        else reasons.push(say("现在放一块砖不如留着砖等下一轮。", "Placing a tile now is worth less than keeping your tiles for the next round."));
        if (keep.length) {
          reasons.push(say("留 " + keep.map((entry) => colorName(entry.color)).join("、") + " 在四角，其余每块扣 1 分。", "Keep " + keep.map((entry) => colorName(entry.color).toLowerCase()).join(", ") + " in the corners. Every other tile costs 1 point."));
        }
        if (view.round >= view.rounds) reasons.push(say("这是最后一轮，留在四角的砖终局每块也要扣 1 分。", "This is the last round, so kept tiles also cost 1 point each at the end."));
        add(say("过牌（Pass）", "Pass this round"), reasons);
      }
      model.notes.push(adviceNote);
      return model;
    }

    model.summary = say("等其他人行动。", "Waiting for the other players.");
    return model;
  };
})();
