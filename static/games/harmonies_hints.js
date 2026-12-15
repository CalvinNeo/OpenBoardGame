(function () {
  "use strict";

  const STACKS = {
    W: [["blue"]], F: [["yellow"]], L1: [["brown"]], L2: [["brown", "brown"]],
    T1: [["green"]], T2: [["brown", "green"]], T3: [["brown", "brown", "green"]],
    M1: [["gray"]], M2: [["gray", "gray"]], M3: [["gray", "gray", "gray"]],
    R: [["red"]], B: [["brown", "red"], ["gray", "red"], ["red", "red"]],
  };
  const PROFILES = new Map(Object.entries(STACKS).flatMap(([kind, stacks]) => stacks.map(stack => [stack.join(","), kind])));
  const TOP_COLORS = { W: "blue", F: "yellow", L1: "brown", L2: "brown", T1: "green", T2: "green", T3: "green", M1: "gray", M2: "gray", M3: "gray", R: "red", B: "red" };
  const DISTANCES = new Map();

  function profile(cell) {
    return PROFILES.get(cell.stack.join(",")) || "";
  }
  function distance(current, required) {
    const key = current + ":" + required;
    if (!DISTANCES.has(key)) {
      const starts = current ? STACKS[current] : [[]];
      const values = STACKS[required].flatMap(target => starts.map(start =>
        start.every((token, index) => target[index] === token) ? target.length - start.length : Infinity));
      DISTANCES.set(key, Math.min(...values));
    }
    return DISTANCES.get(key);
  }
  function canPlace(board, token, cell) {
    return board[cell].animal == null && PROFILES.has([...board[cell].stack, token].join(","));
  }
  function groups(indices, neighbors) {
    const remaining = new Set(indices);
    const result = [];
    while (remaining.size) {
      const connected = [remaining.values().next().value];
      remaining.delete(connected[0]);
      for (let index = 0; index < connected.length; index += 1) {
        for (const neighbor of neighbors[connected[index]]) {
          if (remaining.delete(neighbor)) connected.push(neighbor);
        }
      }
      result.push(connected);
    }
    return result;
  }
  function spiritPoints(profiles, card, neighbors) {
    const matching = profiles.flatMap((kind, cell) => kind.startsWith(card.bonus.terrain) ? [cell] : []);
    return card.bonus.mode === "groups"
      ? groups(matching, neighbors).reduce((total, group) => total + card.bonus.points[Math.min(3, group.length)], 0)
      : matching.reduce((total, cell) => total + card.bonus.points[Number(profiles[cell].slice(1)) || 1], 0);
  }
  function landscape(board, context) {
    const profiles = board.map(profile);
    const indices = profiles.map((unused, index) => index);
    const score = { trees: 0, mountains: 0, fields: 0, buildings: 0, water: 0, spirits: 0 };
    profiles.forEach((kind, cell) => {
      if (kind.startsWith("T")) score.trees += 2 ** Number(kind[1]) - 1;
      if (kind.startsWith("M") && context.neighbors[cell].some(neighbor => profiles[neighbor].startsWith("M"))) score.mountains += 2 ** Number(kind[1]) - 1;
      if (kind === "B" && new Set(context.neighbors[cell].map(neighbor => TOP_COLORS[profiles[neighbor]]).filter(Boolean)).size >= 3) score.buildings += 5;
    });
    score.fields = 5 * groups(indices.filter(cell => profiles[cell] === "F"), context.neighbors).filter(group => group.length >= 2).length;
    const water = new Set(indices.filter(cell => profiles[cell] === "W"));
    if (context.side === "B") score.water = 5 * groups(indices.filter(cell => !water.has(cell)), context.neighbors).length;
    else {
      let longest = 0;
      for (const origin of water) {
        const distances = new Map([[origin, 1]]);
        const queue = [origin];
        for (let index = 0; index < queue.length; index += 1) {
          const cell = queue[index];
          longest = Math.max(longest, distances.get(cell));
          for (const neighbor of context.neighbors[cell]) {
            if (water.has(neighbor) && !distances.has(neighbor)) {
              distances.set(neighbor, distances.get(cell) + 1);
              queue.push(neighbor);
            }
          }
        }
      }
      score.water = longest <= 6 ? [0, 0, 2, 5, 8, 11, 15][longest] : 15 + 4 * (longest - 6);
    }
    for (const owned of context.owned) {
      const card = context.cards[owned.id];
      if (card.spirit && owned.placed) score.spirits += spiritPoints(profiles, card, context.neighbors);
    }
    return { ...score, total: Object.values(score).reduce((total, points) => total + points, 0) };
  }
  function patterns(card, context) {
    if (!context.patterns.has(card.id)) {
      const variants = [];
      context.coordinates.forEach(([column, row], anchor) => {
        for (let rotation = 0; rotation < 6; rotation += 1) {
          const cells = card.pattern.map(([offsetColumn, offsetRow]) => {
            for (let turn = 0; turn < rotation; turn += 1) [offsetColumn, offsetRow] = [-offsetRow, offsetColumn + offsetRow];
            return context.lookup.get([column + offsetColumn, row + offsetRow].join(","));
          });
          if (cells.every(cell => cell !== undefined)) variants.push({ cell: anchor, rotation, cells });
        }
      });
      context.patterns.set(card.id, variants);
    }
    return context.patterns.get(card.id);
  }
  function habitat(board, card, context, profiles = board.map(profile)) {
    let missing = Infinity;
    const ready = [];
    const anchors = new Set();
    for (const variant of patterns(card, context)) {
      if (board[variant.cell].animal != null) continue;
      let needed = 0;
      for (let index = 0; index < variant.cells.length; index += 1) {
        const cell = variant.cells[index];
        const amount = distance(profiles[cell], card.pattern[index][2]);
        needed += board[cell].animal != null && amount > 0 ? Infinity : amount;
        if (!Number.isFinite(needed)) break;
      }
      missing = Math.min(missing, needed);
      if (needed === 0 && !anchors.has(variant.cell)) {
        anchors.add(variant.cell);
        ready.push(variant);
      }
    }
    return { missing, ready };
  }
  function nextPoints(owned, context, board) {
    const card = context.cards[owned.id];
    return card.spirit ? spiritPoints(board.map(profile), card, context.neighbors)
      : card.scores[owned.placed] - (owned.placed ? card.scores[owned.placed - 1] : 0);
  }
  function evaluate(board, context) {
    const profiles = board.map(profile);
    const analyses = context.active.map(owned => ({ id: owned.id, ...habitat(board, context.cards[owned.id], context, profiles) }));
    const score = landscape(board, context);
    const potential = analyses.reduce((total, analysis, index) => total +
      Math.max(2, nextPoints(context.active[index], context, board)) * 0.55 ** analysis.missing, 0);
    const construction = profiles.reduce((total, kind) => total + ({ L1: 0.45, L2: 0.9, R: 0.2 }[kind] || 0), 0);
    return { score, analyses, value: score.total + 1.4 * potential + construction, empty: profiles.filter(kind => !kind).length };
  }
  function tokenMoves(board, tokens, context, targets) {
    const before = evaluate(board, context);
    const moves = [];
    for (const token of [...new Set(tokens)]) {
      const cells = targets ? targets[token] || [] : board.map((unused, index) => index);
      for (const cell of cells) {
        if (!canPlace(board, token, cell)) continue;
        board[cell].stack.push(token);
        const after = evaluate(board, context);
        const triggersEnd = !context.ending && before.empty > 2 && after.empty <= 2;
        moves.push({ token, cell, value: after.value - before.value - (triggersEnd ? 1.5 : 0),
          score: after.score.total - before.score.total,
          changes: Object.keys(after.score).filter(key => key !== "total" && after.score[key] !== before.score[key]),
          improved: after.analyses.filter((analysis, index) => analysis.missing < before.analyses[index].missing), triggersEnd });
        board[cell].stack.pop();
      }
    }
    return moves.sort((first, second) => second.value - first.value || first.cell - second.cell || first.token.localeCompare(second.token));
  }

  window.getHarmoniesHints = function (view, language = "zh") {
    const text = (zh, en) => language === "en" ? en : zh;
    const result = { status: "lobby", summary: text("开始后，这里会按你的地图和市场列出该做的事。", "Start the game to see what to do next."), situation: "", available: [], items: [], notes: [] };
    if (!view) return result;
    const player = view.players.find(member => member.player_id === view.you);
    const allowed = new Set(view.legal_actions);
    const labels = {
      choose_spirit: text("选择自然之灵", "Choose a Spirit"), take_tokens: text("取一组三枚板块", "Take three tokens"),
      place_token: text("放置手中板块", "Place a token"), take_card: text("领取一张动物卡", "Take an Animal card"),
      place_animal: text("安置动物或自然之灵", "Settle an animal or Spirit"), cycle_card: text("轮换一张市场卡", "Cycle a market card"),
      end_turn: text("结束回合", "End turn"), next_round: "Next Round", confirm_end: "Confirm results",
    };
    result.available = [...allowed].map(type => labels[type] || type);
    result.notes.push(text("只看你已经收到的信息，不会替你行动。", "Uses only what you have received and never acts for you."));
    if (view.game_over) {
      result.status = "over";
      result.summary = text("所有人已确认终局，可在 Room Control 选择 Play Again。", "Everyone has confirmed the final results. Use Play Again in Room Control for a new game.");
      return result;
    }
    if (!player) {
      result.status = "spectator";
      result.summary = text("你在旁观，不能行动。", "You are spectating and cannot act.");
      return result;
    }
    const leader = Math.max(...view.players.map(member => member.score.total));
    result.situation = text(`总分 ${player.score.total} · 落后最高分 ${leader - player.score.total} 分\n空格 ${player.empty} 个 · 未完成卡 ${player.active_cards}/4`,
      `Score ${player.score.total} · ${leader - player.score.total} behind the leader\n${player.empty} empty spaces · ${player.active_cards}/4 unfinished cards`);
    if (["round_review", "final_review"].includes(view.stage)) {
      result.status = "review";
      const final = view.stage === "final_review";
      const kind = final ? "confirm_end" : "next_round";
      result.summary = final ? text("先核对每项得分，再确认终局。", "Check the itemized scores before confirming the final results.") : text("这一轮已完成，先看本轮的得分变化。", "The round is complete. Review the score changes first.");
      if (allowed.has(kind)) result.items.push({ priority: 1, title: final ? "Confirm results" : "Next Round", action: { type: kind }, reasons: [text("检查下方结算后再确认，只有所有玩家都确认才会继续。", "Confirm after checking the review below. Play proceeds only after everyone acknowledges.")] });
      else result.notes.unshift(text("你已确认，正在等待：", "You have confirmed. Waiting for: ") + view.players.filter(member => !view.review_ready.includes(member.player_id)).map(member => member.name).join(" · "));
      return result;
    }
    if (view.current_turn !== view.you) {
      result.status = "waiting";
      const actor = view.players.find(member => member.player_id === view.current_turn);
      result.summary = text(`现在轮到 ${actor?.name || "其他玩家"}，你不能行动。`,
        `It is ${actor?.name || "another player"}'s turn, so you cannot act yet.`);
      return result;
    }
    result.status = "playing";
    result.summary = view.turn.hand.length
      ? text(`手里还有 ${view.turn.hand.length} 枚板块要放。`, `You still have ${view.turn.hand.length} token${view.turn.hand.length === 1 ? "" : "s"} to place.`)
        + (allowed.has("place_animal") ? text("也可以先安置已经符合图案的动物。", " You can also settle animals whose patterns already match.") : "")
      : view.turn.tokens_taken ? (allowed.has("take_card")
        ? text("三枚板块已放完，还可以领一张动物卡，或准备结束回合。", "All three tokens are placed. You may still take one Animal card, or finish your turn.")
        : text("三枚板块已放完。先看看下面还有没有值得做的事，再结束回合。", "All three tokens are placed. Check the remaining options below before ending your turn."))
        : text("这回合还需要取一整组三枚板块，先比较下面哪一组更合适。", "You still need to take one group of three tokens. Compare the groups suggested below.");
    const context = { side: view.config.side, coordinates: view.coordinates, neighbors: view.neighbors, cards: view.catalog.cards,
      owned: player.cards, active: player.cards.filter(owned => owned.placed < (view.catalog.cards[owned.id].spirit ? 1 : view.catalog.cards[owned.id].scores.length)),
      ending: Boolean(view.end_trigger), lookup: new Map(view.coordinates.map((coordinate, cell) => [coordinate.join(","), cell])), patterns: new Map() };
    const board = player.board.map(cell => ({ stack: [...cell.stack], animal: cell.animal }));
    const name = card => `${language === "en" ? card.name : card.zh} (${card.icon})`;
    const tokenName = token => `${language === "en" ? view.catalog.tokens[token].name : view.catalog.tokens[token].zh} (${view.catalog.tokens[token].icon})`;
    const position = cell => {
      const column = view.coordinates[cell][0];
      const offset = view.coordinates.slice(0, cell + 1).filter(coordinate => coordinate[0] === column).length;
      return context.side === "A" ? text(`第 ${cell + 1} 格（左起第 ${column + 1} 列，上起第 ${offset} 格）`, `space ${cell + 1} (column ${column + 1} from left, position ${offset} from top)`)
        : text(`第 ${cell + 1} 格（上起第 ${column + 1} 行，左起第 ${offset} 格）`, `space ${cell + 1} (row ${column + 1} from top, position ${offset} from left)`);
    };
    const category = { trees: text("树木", "trees"), mountains: text("山峰", "mountains"), fields: text("田野", "fields"), buildings: text("建筑", "buildings"), water: context.side === "A" ? text("河流", "river") : text("岛屿", "islands"), spirits: text("已激活自然之灵", "activated Spirits") };
    const candidates = [];
    const add = (value, title, action, reasons) => { if (allowed.has(action.type)) candidates.push({ value, title, action, reasons }); };
    const pointsText = amount => text(`地形得分 ${amount >= 0 ? "+" : ""}${amount} 分`, `Landscape score ${amount >= 0 ? "+" : ""}${amount} points`);
    if (context.ending) result.notes.unshift(text("这是最后一轮，先把分拿到手。", "This is the last turn, so take points now."));
    if (allowed.has("choose_spirit")) {
      result.summary = text("先选一张自然之灵。", "Choose one of your two Spirits first.");
      for (const cardId of view.spirit_choices) {
        const card = context.cards[cardId];
        const analysis = habitat(board, card, context);
        const bonus = spiritPoints(board.map(profile), card, context.neighbors);
        add(bonus + 8 / (1 + analysis.missing), text("选择 ", "Choose ") + name(card), { type: "choose_spirit", card: cardId }, [
          text(`图案至少还差 ${analysis.missing} 枚板块。激活后，按现在的地图可额外得 ${bonus} 分，最终得分还会随地图改变。`, `It needs at least ${analysis.missing} more token${analysis.missing === 1 ? "" : "s"} to activate. On your current landscape its bonus would be ${bonus} points, changing as you build.`),
          language === "en" ? card.en : card.text_zh,
        ]);
      }
    } else {
      if (allowed.has("place_animal")) {
        for (const owned of context.active) {
          const card = context.cards[owned.id];
          const legal = view.habitats[owned.id] || [];
          if (!legal.length) continue;
          const gain = nextPoints(owned, context, board);
          const completes = owned.placed + 1 === (card.spirit ? 1 : card.scores.length);
          const move = legal.find(candidate => !view.turn.hand.some(token => canPlace(board, token, candidate.cell))) || legal[0];
          const blocksHand = view.turn.hand.some(token => canPlace(board, token, move.cell));
          add(gain + 2 + (completes ? 2 : 0) - (blocksHand ? 1.5 : 0), text("安置 ", "Settle ") + name(card) + text("：", ": ") + position(move.cell),
            { type: "place_animal", card: owned.id, cell: move.cell, rotation: move.rotation }, [
              card.spirit ? text(`图案已经满足，激活后按现在的地图加 ${gain} 分，之后随地图变化。`, `The habitat matches. Activating adds ${gain} points on the current landscape, changing as you build.`)
                : text(`图案已经满足，这次得 ${gain} 分。`, `The habitat matches, so this scores ${gain} points.`),
              completes ? text("这张卡完成，空出一个卡位。", "This completes the card and frees a card slot.") : text(`共有 ${new Set(legal.map(candidate => candidate.cell)).size} 个可用落点。配套地形仍可给其他动物使用，但新动物不能占同一个落点。`, `There are ${new Set(legal.map(candidate => candidate.cell)).size} legal spots. Other animals may reuse the supporting terrain, but not the same cube space.`),
              blocksHand ? text("这格会被锁住，手里的板块就叠不上去了。", "This locks the space, so your remaining tokens cannot go here.") : text("这格以后不能再叠板块。", "This space can never take another token."),
            ]);
        }
      }
      if (allowed.has("place_token")) {
        for (const move of tokenMoves(board, view.turn.hand, context, view.token_targets).slice(0, 2)) {
          add(move.value + 0.5, text("放置 ", "Place ") + tokenName(move.token) + text("：", ": ") + position(move.cell), { type: "place_token", token: move.token, cell: move.cell }, [
            pointsText(move.score) + (move.changes.length ? text("，涉及：", ", affecting ") + move.changes.map(key => category[key]).join(" · ") : ""),
            move.improved.length ? text("更接近：", "Gets closer to: ") + move.improved.map(analysis => name(context.cards[analysis.id]) + (analysis.missing === 0 ? text("（放下后可安置）", " (ready afterwards)") : text(`（还差 ${analysis.missing} 枚）`, ` (${analysis.missing} more needed)`))).join(" · ")
              : board[move.cell].stack.length ? text("在已有格子上加高，保留空格给其他板块。", "Build on an occupied space and save empty spaces for other tokens.")
                : text(`这会占用一个空格，放下后还剩 ${player.empty - 1} 个。`, `This uses one empty space, leaving ${player.empty - 1}.`),
            ...(move.triggersEnd ? [text("这会只剩两个空格，触发最后一轮。", "This leaves two empty spaces and triggers the final round.")] : []),
          ]);
        }
      }
      if (allowed.has("take_tokens")) {
        const before = evaluate(board, context);
        view.market.forEach((tokens, slot) => {
          if (tokens.length !== 3) return;
          const trial = board.map(cell => ({ stack: [...cell.stack], animal: cell.animal }));
          const hand = [...tokens];
          const plan = [];
          while (hand.length) {
            const move = tokenMoves(trial, hand, context)[0];
            if (!move) break;
            trial[move.cell].stack.push(move.token);
            hand.splice(hand.indexOf(move.token), 1);
            plan.push(move);
          }
          if (hand.length) return;
          const after = evaluate(trial, context);
          const improved = after.analyses.filter((analysis, index) => analysis.missing < before.analyses[index].missing);
          add(after.value - before.value - (plan.some(move => move.triggersEnd) ? 1.5 : 0), text(`取第 ${slot + 1} 组：`, `Take group ${slot + 1}: `) + tokens.map(tokenName).join(" · "), { type: "take_tokens", slot }, [
            text("按一种可行的摆法，", "In one workable order, ") + pointsText(after.score.total - before.score.total) + text("。", "."),
            improved.length ? text("同时推进：", "Also advances: ") + improved.map(analysis => name(context.cards[analysis.id])).join(" · ") : text("这一组对地形和以后的堆叠都有帮助。", "This group helps terrain and later stacking."),
            text("试摆顺序：", "Example order: ") + plan.map((move, index) => `${index + 1}. ${tokenName(move.token)} → ${position(move.cell)}`).join("\n"),
          ]);
        });
      }
      const marketCards = view.card_market.flatMap((cardId, slot) => cardId ? [{ card: context.cards[cardId], slot, ...habitat(board, context.cards[cardId], context) }] : []);
      if (allowed.has("take_card")) {
        const remaining = view.turn.hand.length + (view.turn.tokens_taken ? 0 : 3);
        for (const prospect of marketCards) {
          if (!Number.isFinite(prospect.missing) || (context.ending && prospect.missing > remaining)) continue;
          const card = prospect.card;
          add(card.scores[0] / (1 + prospect.missing) + (prospect.ready.length ? 4 : 0) + (4 - player.active_cards) * 0.4,
            text("领取 ", "Take ") + name(card), { type: "take_card", slot: prospect.slot }, [
              prospect.ready.length ? text(`你的地图已经符合图案，本回合就能安置得 ${card.scores[0]} 分。`, `Your landscape already fits it, so you can settle it this turn for ${card.scores[0]} points.`)
                : text(`至少还差 ${prospect.missing} 枚板块才放得下。`, `It needs at least ${prospect.missing} more token${prospect.missing === 1 ? "" : "s"} to fit.`),
              text(`还有 ${4 - player.active_cards} 个卡位，领取的卡不能弃掉。`, `You have ${4 - player.active_cards} free card slots, and a taken card cannot be dropped.`),
            ]);
        }
      }
      if (allowed.has("cycle_card") && view.deck_count > 0 && marketCards.length) {
        const worst = [...marketCards].sort((first, second) => second.missing - first.missing || first.slot - second.slot)[0];
        add(worst.missing > 3 ? 1.2 : 0.1, text("轮换 ", "Cycle ") + name(worst.card), { type: "cycle_card", slot: worst.slot }, [
          Number.isFinite(worst.missing) ? text(`它至少还差 ${worst.missing} 枚板块，是市场里最难放的一张。`, `It needs at least ${worst.missing} more token${worst.missing === 1 ? "" : "s"}, the weakest fit in the market.`) : text("你的地图已经拼不出这个图案。", "Your landscape can no longer build this pattern."),
          text("仅单人可用，之后不能再领卡，新卡是未知的。", "Solo only, and you cannot take a card afterwards. The replacement is unknown."),
        ]);
      }
      if (allowed.has("end_turn")) add(0, text("结束回合，补充市场", "End the turn and refill the market"), { type: "end_turn" }, [
        text("板块已经放完。", "All three tokens are placed."),
        allowed.has("place_animal") ? text("结束前还可以安置符合图案的动物，先比较上面的得分建议。", "You can still settle matching animals before ending. Compare their points above first.") : text("现在没有能放的动物，不必硬领一张卡。", "No animal fits right now, so you need not take a card."),
      ]);
    }
    const seen = new Set();
    result.items = candidates.sort((first, second) => second.value - first.value).filter(item => {
      const key = ["choose_spirit", "take_tokens", "place_token", "place_animal"].includes(item.action.type) ? item.action.type + ":" + (item.action.card ?? item.action.slot ?? item.action.token) : item.action.type;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 5).map((item, index) => ({ priority: index + 1, title: item.title, action: item.action, reasons: item.reasons }));
    return result;
  };
})();
