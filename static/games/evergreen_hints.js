(function (root) {
  "use strict";

  // Hint ranking for Evergreen. It reads only what the viewer can see: the
  // public drafting pool, the fertility zone and the viewer's own planet.
  const SHADOW = { small: 1, big: 2 };
  const LIGHT = { small: 1, big: 2 };
  const FOREST = ["small", "big", "bush"];

  function cellBiome(layout, r, c) {
    const value = layout[r] && layout[r][c];
    return !value || value === "rift" ? null : value;
  }

  function lightStats(board, sun) {
    let points = 0;
    let shaded = 0;
    let trees = 0;
    Object.keys(board).forEach((key) => {
      const piece = board[key];
      if (!LIGHT[piece]) return;
      trees += 1;
      const [r, c] = key.split(",").map(Number);
      let dark = false;
      for (const d of [1, 2]) {
        const src = board[(r - sun.dr * d) + "," + (c - sun.dc * d)];
        if (SHADOW[src] && d <= SHADOW[src] && SHADOW[src] >= SHADOW[piece]) {
          dark = true;
          break;
        }
      }
      if (dark) shaded += 1;
      else points += LIGHT[piece];
    });
    return { points, shaded, trees };
  }

  function biggestForest(board) {
    const cells = new Set(Object.keys(board).filter((key) => FOREST.includes(board[key])));
    const seen = new Set();
    let best = 0;
    cells.forEach((start) => {
      if (seen.has(start)) return;
      let size = 0;
      const stack = [start];
      seen.add(start);
      while (stack.length) {
        const current = stack.pop();
        size += 1;
        const [r, c] = current.split(",").map(Number);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dr, dc]) => {
          const key = (r + dr) + "," + (c + dc);
          if (cells.has(key) && !seen.has(key)) {
            seen.add(key);
            stack.push(key);
          }
        });
      }
      if (size > best) best = size;
    });
    return best;
  }

  function planetFacts(view, me) {
    const layout = view.static.board;
    const board = me.board || {};
    const facts = { all: { empty: 0, sprout: 0, small: 0, big: 0, bush: 0, lake: 0 } };
    layout.forEach((row, r) => row.forEach((value, c) => {
      const biome = cellBiome(layout, r, c);
      if (!biome) return;
      const piece = board[r + "," + c] || null;
      if (!facts[biome]) facts[biome] = { empty: 0, sprout: 0, small: 0, big: 0, bush: 0, lake: 0 };
      if (piece) {
        facts[biome][piece] += 1;
        facts.all[piece] += 1;
      } else {
        facts[biome].empty += 1;
        facts.all.empty += 1;
      }
    }));
    return facts;
  }

  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });
    const caveat = tr(
      "提示只读公开信息和你的星球，不会替你落子。",
      "Hints read public information and your own planet only. They never place anything for you."
    );
    const result = (summary, items) => ({ summary, items, caveat });

    if (!view || !Array.isArray(view.players)) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("所有人准备后点 Start 就会开始。", "The game begins once everyone is ready and Start is pressed.")),
      ]);
    }
    const me = view.players.find((player) => player.player_id === view.you);
    if (!me) {
      return result(tr("你在观战。", "You are spectating."), [
        item(tr("看轮抽和肥力区", "Watch the draft and the fertility zone"),
          tr("观战时没有你能执行的行动。", "There is nothing for you to do while spectating.")),
      ]);
    }
    if (view.game_over) {
      return result(tr("这一局结束了。", "This game is over."), [
        item(tr("看终局得分表", "Read the final score table"),
          tr("确认结果后可以点 Play Again 再来一局。", "Confirm the results, then press Play Again for a new game.")),
      ]);
    }
    if (view.phase === "final_review") {
      return result(tr("终局得分已经算好。", "The final scores are in."), [
        item(tr("核对每一项得分", "Check each scoring line"),
          tr("看完后点 Confirm results，所有人确认后才能重开。", "Press Confirm results when done. Everyone must confirm before a new game."),
          { type: "confirm_end" }, 10),
      ]);
    }
    if (view.phase === "round_end") {
      return result(tr("这一轮已经结算。", "This round is scored."), [
        item(tr("看大家做了什么，再点 Next Round", "Read what everyone did, then press Next Round"),
          tr("所有人都点过之后下一轮才开始。", "The next round starts once every player has pressed it."),
          { type: "next_round" }, 10),
      ]);
    }

    const stat = view.static || {};
    const biomes = {};
    (stat.biomes || []).forEach((entry) => { biomes[entry.id] = entry; });
    const powers = {};
    (stat.powers || []).forEach((entry) => { powers[entry.id] = entry; });
    const sunPositions = stat.sun_positions || [];
    const biomeName = (id) => {
      if (id === "wild") return tr("百搭", "Wild");
      const entry = biomes[id];
      return entry ? (zh ? entry.name.zh : entry.name.en) : id;
    };
    const powerName = (id) => {
      const entry = powers[id];
      return entry ? (zh ? entry.name.zh : entry.name.en) : id;
    };
    const sunName = (index) => {
      const entry = sunPositions[index];
      return entry ? (zh ? entry.name.zh : entry.name.en) : "?";
    };
    const facts = planetFacts(view, me);
    const fertility = (id) => (view.fertility && view.fertility[id] ? view.fertility[id].value : 0);
    const nextUses = (powerId) => {
      const entry = powers[powerId];
      if (!entry) return 0;
      const level = Math.min((me.powers && me.powers[powerId] || 0) + 1, entry.levels.length);
      return entry.levels[level - 1];
    };

    if (view.phase === "draft") {
      const available = (view.market || []).filter((card) => !card.taken_by);
      if (view.draft_turn !== view.you) {
        const picker = view.players.find((player) => player.player_id === view.draft_turn);
        const who = picker ? picker.name : tr("其他玩家", "another player");
        const tokenCard = (view.market || []).find((card) => card.token);
        const tokenLine = tokenCard
          ? tr("先手标记在" + biomeName(tokenCard.biome) + "卡上，拿走它的人下轮先手。",
            "The first-player token sits on the " + biomeName(tokenCard.biome) + " card. Whoever takes it goes first next round.")
          : "";
        return result(tr(who + " 正在选牌。", who + " is picking."), [
          item(tr("先想好你要哪张", "Plan your own pick"),
            tr("每张卡左上角是肥力(🌸)或干旱(💀)，右下角是能力。" + tokenLine,
              "Each card shows fertility(🌸) or aridity(💀) at the top left and its power at the bottom right. " + tokenLine)),
          item(tr("留意剩下哪张", "Watch which card is left over"),
            tr("没人拿的最后一张会让对应群系更肥沃或更干旱，影响终局大树得分。",
              "The one card nobody takes makes its biome more fertile or more arid, which changes end-game Big Tree points.")),
        ]);
      }
      const scored = available.map((card) => {
        const scope = card.biome === "wild" ? facts.all : (facts[card.biome] || { empty: 0, sprout: 0, small: 0, big: 0 });
        const growable = scope.sprout + scope.small;
        const uses = nextUses(card.power);
        const fert = card.biome === "wild" ? 0 : fertility(card.biome);
        let score = uses * (card.power === "bud" ? 0.9 : 0.5);
        if (card.biome === "wild") score += 3;
        else score += growable * 0.35 + Math.min(fert, 6) * 0.15 + scope.big * 0.3 + (scope.empty > 0 ? 0.2 : 0);
        if (card.token) score += 1.2;
        return { card, score, scope, growable, uses, fert };
      }).sort((first, second) => second.score - first.score);

      const items = scored.slice(0, 3).map((entry, index) => {
        const card = entry.card;
        const title = tr("拿" + biomeName(card.biome) + "卡（" + powerName(card.power) + "）",
          "Take the " + biomeName(card.biome) + " card (" + powerName(card.power) + ")");
        const parts = [];
        if (card.biome === "wild") {
          parts.push(tr("百搭卡的行动可以落在任意群系，你全图有 " + entry.growable + " 格可以生长。",
            "A Wild card lets your action go anywhere, and you have " + entry.growable + " growable spaces on the whole planet."));
        } else {
          parts.push(tr(biomeName(card.biome) + "里有 " + entry.scope.empty + " 个空格、" + entry.growable + " 格可以生长。",
            biomeName(card.biome) + " has " + entry.scope.empty + " empty spaces and " + entry.growable + " growable spaces."));
          if (entry.fert > 0 || entry.scope.big > 0) {
            parts.push(tr("那里肥力 " + entry.fert + "，你有 " + entry.scope.big + " 棵大树。",
              "Its fertility is " + entry.fert + " and you have " + entry.scope.big + " Big Trees there."));
          }
        }
        parts.push(tr(powerName(card.power) + "升到 " + entry.uses + "。", powerName(card.power) + " upgrades to " + entry.uses + "."));
        if (card.token) parts.push(tr("它带着先手标记，拿了下一轮你先手。", "It carries the first-player token, so you go first next round."));
        return item(title, parts.join(tr(" ", " ")), { type: "draft", uid: card.uid }, 100 - index * 10);
      });
      const best = scored[0];
      items.push(item(
        tr("想想剩下哪张", "Think about which card is left"),
        tr("最后没人拿的那张会进肥力区或带来干旱(💀)。如果你不拿的正好是低肥力群系的干旱卡，反而是好事。",
          "The last card goes to the fertility zone or brings aridity(💀). Leaving an aridity card in a biome you have no Big Trees in can help you."),
        null, 5
      ));
      const summary = best
        ? tr("轮到你选牌。首选" + biomeName(best.card.biome) + "卡，下面按用处从高到低排列。",
          "Your pick. The " + biomeName(best.card.biome) + " card looks strongest right now, and the list runs from most to least useful.")
        : tr("轮到你选牌。", "Your pick.");
      return result(summary, items);
    }

    // Action phase.
    const card = me.card;
    if (!card) {
      return result(tr("等轮抽结束。", "Waiting for the draft to finish."), [
        item(tr("看看肥力区", "Check the fertility zone"),
          tr("肥力高的群系值得多放 大树(🌲)。", "Biomes with high fertility are worth filling with Big Trees(🌲).")),
      ]);
    }
    const sun = sunPositions[view.sun] || { dr: 1, dc: 0 };
    const now = lightStats(me.board || {}, sun);
    const nextSunIndex = (view.sun + 1) % Math.max(1, sunPositions.length);
    const later = lightStats(me.board || {}, sunPositions[nextSunIndex] || sun);
    const forest = biggestForest(me.board || {});
    const scope = card.biome === "wild" ? facts.all : (facts[card.biome] || { empty: 0, sprout: 0, small: 0, big: 0 });
    const growable = scope.sprout + scope.small;
    const uses = nextUses(card.power);
    const fert = card.biome === "wild" ? 0 : fertility(card.biome);
    const items = [];

    if (me.done) {
      return result(tr("你这一轮已经做完，正在等其他玩家。", "You are done this round and waiting for the others."), [
        item(tr("检查光照", "Check your light"),
          tr("现在太阳在" + sunName(view.sun) + "，你有 " + now.shaded + " 棵树被遮住。下季转到" + sunName(nextSunIndex) + "后能拿 " + later.points + " 分。",
            "The sun is in the " + sunName(view.sun) + " and " + now.shaded + " of your trees are shaded. Next season it moves to the " + sunName(nextSunIndex) + " for " + later.points + " points.")),
        item(tr("检查最大森林", "Check your biggest forest"),
          tr("你的最大森林现在有 " + forest + " 格，季末每格 1 分。把 灌木(🌿) 放在树旁边可以连起来。",
            "Your biggest forest has " + forest + " spaces and pays 1 point each at season end. Bushes(🌿) next to trees connect them.")),
      ]);
    }

    // 1. Order of power and action.
    if (card.power === "bud") {
      items.push(item(tr("先用 萌芽(🌼) 能力", "Use the Bud(🌼) power first"),
        tr("萌芽直接给你 " + uses + " 分，和行动不冲突，早用早安心。", "Bud simply pays " + uses + " points and never conflicts with your action."),
        { type: "power" }, 95));
    } else if (card.power === "sprout" && !me.action_done && growable < 2) {
      items.push(item(tr("先放能力再行动", "Use the power before your action"),
        tr("发芽能力先在" + (card.biome === "wild" ? "任意群系" : biomeName(card.biome)) + "里多种几棵幼苗(🌱)，行动 B 才有更多树可以长。",
          "Plant extra Sprouts(🌱) with the power first so a Growth action has more trees to grow."),
        { type: "power" }, 90));
    } else if ((card.power === "small" || card.power === "big") && !me.action_done) {
      items.push(item(tr("先行动再用能力", "Do your action before the power"),
        tr("先用行动在" + (card.biome === "wild" ? "任意群系" : biomeName(card.biome)) + "里发芽或生长，再用" + powerName(card.power) + "多长一格。",
          "Act first in " + (card.biome === "wild" ? "any biome" : biomeName(card.biome)) + ", then use " + powerName(card.power) + " on the fresh pieces."),
        { type: "act" }, 88));
    } else if (card.power === "lake") {
      items.push(item(tr("把 湖泊(💧) 放在能长树的空格旁边", "Place the Lake(💧) beside growable spaces"),
        tr("湖泊本身不采光也不进森林，但可以让紧邻的两格各生长一次。旁边没有幼苗(🌱)或小树(🌳)时它几乎没用。",
          "A lake collects no light and joins no forest, but it grows up to two adjacent spaces. It wastes the power if no Sprout(🌱) or Small Tree(🌳) is next to it."),
        { type: "power" }, 84));
    } else {
      items.push(item(tr("用掉 " + powerName(card.power) + " 能力（" + uses + " 次）", "Use the " + powerName(card.power) + " power (" + uses + " uses)"),
        tr("能力可以在任意群系生效，先把能长的格子用完再行动。", "Powers work in any biome. Spend them on the best spaces first, then take your action."),
        { type: "power" }, 80));
    }

    // 2. Which action.
    if (!me.action_done) {
      let actionId = "A";
      let reason;
      if (card.biome !== "wild" && scope.empty === 0 && growable === 0) {
        actionId = "D";
        reason = tr(biomeName(card.biome) + "已经种满，也没有能长的树。用行动 D 在别的群系发芽或生长。",
          biomeName(card.biome) + " is full and has nothing to grow. Use action D to plant or grow in another biome.");
      } else if (growable >= 2 && scope.small >= 1) {
        actionId = "B";
        reason = tr("你在" + (card.biome === "wild" ? "全图" : biomeName(card.biome)) + "有 " + growable + " 格可以生长，其中 " + scope.small + " 棵已经是小树(🌳)。大树(🌲)采光 2 分，终局还按肥力加分。",
          "You have " + growable + " growable spaces" + (card.biome === "wild" ? " on the planet" : " in " + biomeName(card.biome)) + " and " + scope.small + " are already Small Trees(🌳). Big Trees(🌲) collect 2 light and score fertility at the end.");
      } else if (scope.empty >= 3 && growable === 0) {
        actionId = "A";
        reason = tr((card.biome === "wild" ? "全图" : biomeName(card.biome)) + "有 " + scope.empty + " 个空格，先种满三棵幼苗(🌱)，下季才有树可长。",
          "There are " + scope.empty + " empty spaces" + (card.biome === "wild" ? "" : " in " + biomeName(card.biome)) + ". Plant three Sprouts(🌱) now so they can grow later.");
      } else if (scope.empty >= 1 && growable >= 1) {
        actionId = "C";
        reason = tr("种一棵再长一棵最灵活：空格还有 " + scope.empty + " 个，能长的有 " + growable + " 格。",
          "One sprout plus one growth is the flexible pick: " + scope.empty + " empty spaces and " + growable + " growable spaces.");
      } else if (growable >= 1) {
        actionId = "B";
        reason = tr("把能长的 " + growable + " 格长起来，格子空了以后再用 A 或 C 补种。",
          "Grow the " + growable + " spaces you can, then refill empty spaces with A or C later.");
      } else {
        actionId = "A";
        reason = tr("现在没有能长的树，先在空格里种幼苗(🌱)。", "Nothing can grow yet, so plant Sprouts(🌱) on empty spaces.");
      }
      const actionLabel = { A: tr("A · 最多 3 次发芽", "A · up to 3 Sprouts"), B: tr("B · 最多 2 次生长", "B · up to 2 Growths"),
        C: tr("C · 1 发芽 + 1 生长", "C · 1 Sprout + 1 Growth"), D: tr("D · 任意 1 格", "D · any 1 space") }[actionId];
      items.push(item(tr("行动选 " + actionLabel, "Pick action " + actionLabel), reason, { type: "act", action: actionId }, 92));
    }

    // 3. Light and forest.
    if (now.trees > 0) {
      items.push(item(tr("看一眼光照和森林", "Check light and forest"),
        tr("太阳在" + sunName(view.sun) + "，现在能采 " + now.points + " 分，" + now.shaded + " 棵树被遮住。下季转到" + sunName(nextSunIndex) + "后能采 " + later.points + " 分，最大森林 " + forest + " 格。",
          "The sun is in the " + sunName(view.sun) + ": " + now.points + " light points now and " + now.shaded + " trees shaded. Next season in the " + sunName(nextSunIndex) + " gives " + later.points + ", and your biggest forest is " + forest + " spaces."),
        null, 60));
    }
    // 4. Fertility.
    if (card.biome !== "wild" && (fert > 0 || scope.big > 0)) {
      items.push(item(tr("终局别忘了肥力", "Remember fertility for the end game"),
        tr(biomeName(card.biome) + "肥力 " + fert + "，你在那里有 " + scope.big + " 棵大树(🌲)，终局值 " + (fert * scope.big) + " 分。",
          biomeName(card.biome) + " has fertility " + fert + " and you have " + scope.big + " Big Trees(🌲) there, worth " + (fert * scope.big) + " points at the end."),
        null, 50));
    }

    const summary = me.action_done
      ? tr("行动已经做完，只差能力。", "Your action is done. Only the power is left.")
      : tr("你还要做一个行动，并用掉 " + powerName(card.power) + " 能力。", "You still owe one action and the " + powerName(card.power) + " power.");
    return result(summary, items.slice(0, 4));
  }

  root.evergreenHintTools = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof window !== "undefined" ? window : globalThis);
