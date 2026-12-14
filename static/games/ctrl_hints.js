(() => {
  "use strict";
  const CORE = 3;
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const VIEWS = { top: [0, 1, 0], front: [0, 0, 1], right: [1, 0, 0], back: [0, 0, -1], left: [-1, 0, 0] };
  const DIR_NAMES = { 0: "right", 1: "left", 2: "top", 3: "bottom", 4: "front", 5: "back" };
  const DIR_WORD = {
    zh: { right: "右侧面", left: "左侧面", top: "顶面", front: "正面", back: "背面", bottom: "底面" },
    en: { right: "right face", left: "left face", top: "top face", front: "front face", back: "back face", bottom: "bottom face" },
  };
  const COLOR_WORD = {
    zh: { yellow: "黄", green: "绿", blue: "蓝", pink: "粉" },
    en: { yellow: "Yellow", green: "Green", blue: "Blue", pink: "Pink" },
  };

  const add = (first, second) => [first[0] + second[0], first[1] + second[1], first[2] + second[2]];
  const neg = (vector) => [-vector[0], -vector[1], -vector[2]];
  const key = (cell) => cell[0] + "," + cell[1] + "," + cell[2];
  const parse = (text) => text.split(",").map(Number);
  const isCore = (cell) => cell.every((value) => value >= 0 && value < CORE);
  const occupied = (blocks, cell) => isCore(cell) || key(cell) in blocks;
  const beyond = (cell, limit) => Math.max(Math.abs(cell[0]), Math.abs(cell[1]), Math.abs(cell[2])) > limit;

  function reach(blocks) {
    let widest = 0;
    Object.keys(blocks).forEach((text) => parse(text).forEach((value) => { widest = Math.max(widest, Math.abs(value)); }));
    return widest + CORE + 2;
  }

  function inFront(blocks, flags, cell, direction, limit) {
    let probe = cell;
    for (;;) {
      probe = add(probe, direction);
      if (beyond(probe, limit)) return null;
      if (occupied(blocks, probe)) return "block";
      if (flags.has(key(probe))) return "flag";
    }
  }

  function visibility(blocks, flags) {
    const limit = reach(blocks);
    const visible = {};
    Object.keys(blocks).forEach((text) => {
      const cell = parse(text);
      visible[text] = new Set(Object.keys(VIEWS).filter((name) => inFront(blocks, flags, cell, VIEWS[name], limit) === null));
    });
    return visible;
  }

  function pathGain(blocks, flags, visible, color, path) {
    const trial = Object.assign({}, blocks);
    path.forEach((cell) => { trial[key(cell)] = color; });
    const limit = reach(trial);
    const gain = {};
    path.forEach((cell) => {
      Object.keys(VIEWS).forEach((name) => {
        const direction = VIEWS[name];
        if (inFront(trial, flags, cell, direction, limit) === null) gain[color] = (gain[color] || 0) + 1;
        let behind = cell;
        for (;;) {
          behind = add(behind, neg(direction));
          if (beyond(behind, limit) || occupied(blocks, behind)) break;
        }
        const text = key(behind);
        if (text in blocks && visible[text] && visible[text].has(name)) gain[blocks[text]] = (gain[blocks[text]] || 0) - 1;
      });
    });
    return gain;
  }

  function flagLoss(blocks, visible, flagCell) {
    const limit = reach(blocks);
    const lost = {};
    Object.keys(VIEWS).forEach((name) => {
      let behind = flagCell;
      for (;;) {
        behind = add(behind, neg(VIEWS[name]));
        if (beyond(behind, limit) || occupied(blocks, behind)) break;
      }
      const text = key(behind);
      if (text in blocks && visible[text] && visible[text].has(name)) lost[blocks[text]] = (lost[blocks[text]] || 0) + 1;
    });
    return lost;
  }

  function weights(view, color) {
    const owner = (view.colors.find((entry) => entry.color === color) || {}).owner;
    const secret = view.secret;
    const result = {};
    view.turn_order.forEach((other) => {
      const otherOwner = (view.colors.find((entry) => entry.color === other) || {}).owner;
      if (otherOwner !== owner) result[other] = -0.4;
      else if (other === color) result[other] = 1.0;
      else result[other] = secret ? 0.3 : 1.0;
    });
    if (secret && secret === color) result[color] = 1.0;
    return result;
  }

  function chunk(list, size) {
    const out = [];
    for (let index = 0; index + size <= list.length; index += size) out.push(list.slice(index, index + size));
    return out;
  }

  function cellText(cell) {
    return "(" + cell[0] + "," + cell[1] + "," + cell[2] + ")";
  }

  window.getCtrlHints = (view, language) => {
    const en = language === "en";
    const model = { summary: "", items: [], notes: [] };
    const add2 = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });
    const say = (zh, enText) => (en ? enText : zh);
    const colorName = (color) => (COLOR_WORD[en ? "en" : "zh"][color] || color);

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add2(say("先在 Room Control 准备并按 Start", "Get ready in Room Control and press Start"),
        [say("开局后每回合放三块方块，再把旗帜插回去。", "Each turn you place three blocks and re-plant your flag.")]);
      return model;
    }

    if (view.game_over) {
      model.summary = say("这一局结束了。", "The game is over.");
      add2(say("看计分表里五个方向各数到几个面", "Read the score table to see the faces counted from each side"),
        [say("被旗帜挡住的面不算，同分时旗杆更高的人赢。", "Faces hidden by a flag do not count, and a higher flag wins a tie.")]);
      return model;
    }

    const actions = view.legal_actions || [];
    if (actions.includes("confirm_end")) {
      model.summary = say("终局计分已经算好，等所有人确认。", "The final scores are in. Everyone has to confirm.");
      add2(say("核对计分表后按确认", "Check the score table, then confirm"),
        [say("所有人确认后 Room Control 才会放开 Play Again。", "Play Again unlocks only after every player confirms.")]);
      return model;
    }

    if (actions.includes("choose_color")) {
      model.summary = say("两人局要先秘密选定计分颜色。", "In a two-player game you first pick your scoring colour in secret.");
      add2(say("选一个颜色作为你的计分颜色", "Pick the colour that will score for you"),
        [say("另一个颜色只用来干扰对手，终局时才公开。", "Your other colour is only there to distract, and it stays hidden until the end.")]);
      return model;
    }

    if (view.current_player !== view.you) {
      const name = (view.players.find((player) => player.player_id === view.current_player) || {}).name || say("对手", "your opponent");
      model.summary = say("现在轮到 " + name + "。", "It is " + name + "'s turn.");
      add2(say("先看自己的可见面数", "Look at your visible faces first"),
        [say("轮到你时再打开 Hint，局势会跟着变。", "Open Hint again on your turn, because the board will have changed.")]);
      return model;
    }

    const color = view.current;
    const blocks = view.blocks || {};
    const flags = new Set(Object.keys(view.flags || {}).filter((name) => view.flags[name]).map((name) => key(view.flags[name].cell)));
    const visible = visibility(blocks, flags);
    const myWeights = weights(view, color);
    const entry = view.colors.find((row) => row.color === color) || {};
    model.summary = say(
      "轮到你了：放" + colorName(color) + "色方块，还剩 " + (entry.remaining ?? "?") + " 块。",
      "Your turn: place " + colorName(color) + " blocks, " + (entry.remaining ?? "?") + " left."
    );

    if (actions.includes("place") && (view.paths || []).length) {
      const options = chunk(view.paths, 9).map((flat) => {
        const path = [flat.slice(0, 3), flat.slice(3, 6), flat.slice(6, 9)];
        const gain = pathGain(blocks, flags, visible, color, path);
        let score = 0;
        Object.keys(gain).forEach((name) => { score += gain[name] * (myWeights[name] ?? 0); });
        const top = Math.max(...path.map((cell) => cell[1]));
        score += top * 0.05;
        return { path, gain, score, top };
      }).sort((first, second) => second.score - first.score);
      options.slice(0, 3).forEach((option) => {
        const mine = option.gain[color] || 0;
        let others = 0;
        Object.keys(option.gain).forEach((name) => { if (name !== color) others += option.gain[name]; });
        const text = option.path.map(cellText).join(" → ");
        add2(say("把三块方块放到 " + text, "Place the three blocks on " + text),
          [say("你的可见面 " + (mine >= 0 ? "+" : "") + mine + "，别人的 " + (others >= 0 ? "+" : "") + others + "。最高到第 " + option.top + " 层。",
            "Your visible faces " + (mine >= 0 ? "+" : "") + mine + ", others " + (others >= 0 ? "+" : "") + others + ". It climbs to level " + option.top + ".")]);
      });
    }

    if (actions.includes("pass")) {
      add2(say("这一回合没有能放的路，可以跳过放方块", "No legal path this turn, so you may skip placing"),
        [say("跳过只移动旗帜，不会损失方块。", "Skipping only moves the flag, and you keep your blocks.")]);
    }

    if (actions.includes("flag") && (view.flag_options || []).length) {
      const options = chunk(view.flag_options, 4).map((flat) => {
        const cell = flat.slice(0, 3);
        const dir = flat[3];
        const flagCell = add(cell, DIRS[dir]);
        const lost = flagLoss(blocks, visible, flagCell);
        let score = 0;
        Object.keys(lost).forEach((name) => { score += -lost[name] * (myWeights[name] ?? 0); });
        score += (cell[1] + 1) * 0.05;
        return { cell, dir, lost, score };
      }).sort((first, second) => second.score - first.score);
      options.slice(0, 2).forEach((option) => {
        const mine = option.lost[color] || 0;
        let others = 0;
        Object.keys(option.lost).forEach((name) => { if (name !== color) others += option.lost[name]; });
        const face = DIR_WORD[en ? "en" : "zh"][DIR_NAMES[option.dir]] || DIR_NAMES[option.dir];
        add2(say("把旗帜插在 " + cellText(option.cell) + " 的" + face, "Plant the flag on the " + face + " of " + cellText(option.cell)),
          [say("挡住别人的 " + others + " 个面" + (mine ? "，也会挡住自己的 " + mine + " 个面" : "，不会挡住自己的面") + "。",
            "It hides " + others + " opponent face(s)" + (mine ? " and " + mine + " of your own" : " and none of yours") + ".")]);
      });
    }

    if (view.two_player && view.secret) {
      model.notes.push(say("你的计分颜色是" + colorName(view.secret) + "，另一个颜色只用来干扰。",
        "Your scoring colour is " + colorName(view.secret) + ". The other one only distracts."));
    }
    model.notes.push(say("提示只给建议，不会替你落子。", "Hint only advises. It never places anything for you."));
    if (!model.items.length) {
      add2(say("等合法行动刷新", "Wait for the legal actions to refresh"), [say("现在没有可以做的事。", "There is nothing you can do right now.")]);
    }
    return model;
  };
})();
