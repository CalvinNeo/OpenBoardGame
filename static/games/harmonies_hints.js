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
    const result = { status: "lobby", summary: text("准备并开始游戏后，这里会根据你的地图和市场给出行动优先级。", "Ready up and start the game to see priorities based on your landscape and the market."), situation: "", available: [], items: [], notes: [] };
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
    result.notes.push(text("建议只使用你已收到的信息，不读取袋子或牌库顺序。排序是启发式判断，并非最优解，查看建议不会执行任何行动。", "Advice uses only information you have received, never bag or deck order. Priorities are heuristic, not guaranteed optimal. Reading advice does not execute moves."));
    if (view.game_over) {
      result.status = "over";
      result.summary = text("所有人已确认终局，可在 Room Control 选择 Play Again。", "Everyone has confirmed the final results. Use Play Again in Room Control for a new game.");
      return result;
    }
    if (!player) {
      result.status = "spectator";
      result.summary = text("你正在旁观，没有可执行的玩家行动。可以切换地图，观察公开的地形和动物卡。", "You are spectating and cannot act. Inspect the public landscapes and Animal cards instead.");
      return result;
    }
    const leader = Math.max(...view.players.map(member => member.score.total));
    result.situation = text(`你的总分 ${player.score.total} · 空格 ${player.empty} · 未完成卡 ${player.active_cards}/4 · 距当前最高分 ${leader - player.score.total} 分`,
      `Your score ${player.score.total} · ${player.empty} empty spaces · ${player.active_cards}/4 unfinished cards · ${leader - player.score.total} behind the current high score`);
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
      result.summary = text(`现在轮到 ${actor?.name || "其他玩家"}，你暂时不能行动。可先规划自己的 ${4 - player.active_cards} 个卡位与 ${player.empty} 个空格。`,
        `It is ${actor?.name || "another player"}'s turn. You cannot act yet. Plan around your ${4 - player.active_cards} free card slots and ${player.empty} empty spaces.`);
      return result;
    }
    result.status = "playing";
    result.summary = view.turn.hand.length
      ? text(`还有 ${view.turn.hand.length} 枚板块必须放完，期间可穿插合法动物与领卡行动。`, `You must still place ${view.turn.hand.length} tokens. Legal animal placements and taking a card may be interleaved.`)
      : view.turn.tokens_taken ? text("三枚板块已放完，先检查可得的动物分，再决定是否领卡或结束回合。", "All three tokens are placed. Check available animal points before taking a card or ending your turn.")
        : text("本回合必须取一整组三枚板块，还可领取至多一张动物卡和安置合法动物。", "You must take one complete group of three tokens this turn. You may also take up to one Animal card and settle legal animals.");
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
    const pointsText = amount => text(`地形及已激活自然之灵净变化 ${amount >= 0 ? "+" : ""}${amount} 分`, `Net landscape and activated Spirit change: ${amount >= 0 ? "+" : ""}${amount} points`);
    if (context.ending) result.notes.unshift(text("已经触发最后一轮，这是你最后一次行动机会。优先兑现分数，不要再为未来回合囤卡。", "The final round has been triggered. This is your last turn: cash in points instead of reserving cards for future turns."));
    if (allowed.has("choose_spirit")) {
      result.summary = text("必须先从私有的两张自然之灵中选一张，再进行本回合其他行动。", "Choose one of your two private Spirits before taking any other action this turn.");
      for (const cardId of view.spirit_choices) {
        const card = context.cards[cardId];
        const analysis = habitat(board, card, context);
        const bonus = spiritPoints(board.map(profile), card, context.neighbors);
        add(bonus + 8 / (1 + analysis.missing), text("选择 ", "Choose ") + name(card), { type: "choose_spirit", card: cardId }, [
          text(`激活图案至少还需 ${analysis.missing} 枚板块。按目前地图，激活后额外计 ${bonus} 分，最终数值会随地图改变。`, `Its activation pattern needs at least ${analysis.missing} more tokens. On the current landscape its activated bonus would be ${bonus} points, changing with the final board.`),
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
              card.spirit ? text(`图案已满足。激活后按当前地图额外得 ${gain} 分，终局按最终地图重算。`, `The habitat already matches. Activation adds ${gain} bonus points on this board, recalculated on the final landscape.`)
                : text(`图案已满足，累计分从 ${owned.placed ? card.scores[owned.placed - 1] : 0} 提升到 ${card.scores[owned.placed]}，本次净得 ${gain} 分。`, `The habitat already matches. Its cumulative score rises from ${owned.placed ? card.scores[owned.placed - 1] : 0} to ${card.scores[owned.placed]}, gaining ${gain} points.`),
              completes ? text("本次完成卡片，会释放一个未完成卡名额。", "This completes the card and frees an unfinished-card slot.") : text(`目前有 ${new Set(legal.map(candidate => candidate.cell)).size} 个合法落点，可以保留其他支撑格供更多动物共用。`, `There are ${new Set(legal.map(candidate => candidate.cell)).size} legal anchors. Supporting spaces remain reusable by other animals.`),
              blocksHand ? text("注意：落点会永久锁住，手中仍有板块能叠在这里。若要增高，请先放板块再安置动物。", "Caution: this permanently locks its space, and a token in your hand could still stack here. Build the desired height before settling.") : text("动物落点此后不能再堆叠，确认这里不需要继续增高。", "The animal's anchor cannot be stacked on afterwards. Make sure no further height is needed here."),
            ]);
        }
      }
      if (allowed.has("place_token")) {
        for (const move of tokenMoves(board, view.turn.hand, context, view.token_targets).slice(0, 2)) {
          add(move.value + 0.5, text("放置 ", "Place ") + tokenName(move.token) + text("：", ": ") + position(move.cell), { type: "place_token", token: move.token, cell: move.cell }, [
            pointsText(move.score) + (move.changes.length ? text("，涉及：", ", affecting ") + move.changes.map(key => category[key]).join(" · ") : ""),
            move.improved.length ? text("推进已持有栖息地：", "Advances owned habitats: ") + move.improved.map(analysis => name(context.cards[analysis.id]) + (analysis.missing === 0 ? text("（放下后可安置）", " (ready afterwards)") : text(`（至少还需 ${analysis.missing} 枚）`, ` (at least ${analysis.missing} tokens still needed)`))).join(" · ")
              : text("优先兼顾地形收益与空间，后续仍须把手中板块全部放完。", "Balances terrain value and space. Every remaining token in your hand must still be placed."),
            ...(move.triggersEnd ? [text("注意：这会只剩最多两个空格，回合结束时触发最后一轮。", "Caution: this leaves at most two empty spaces, triggering the final round at turn end.")] : []),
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
            text("一条可行的三步摆放方案中，", "In one possible three-placement sequence, ") + pointsText(after.score.total - before.score.total) + text("。这是试算收益，不代表最优摆法。", ". This is a simulated sequence, not a claim of optimal play."),
            improved.length ? text("同时推进：", "Also advances: ") + improved.map(analysis => name(context.cards[analysis.id])).join(" · ") : text("这一组优先发展地形与后续可堆叠的结构，不需要依赖未知抽取。", "Develops terrain and future stackable structures without relying on unknown draws."),
            text("参考次序：", "Example order: ") + plan.map(move => `${tokenName(move.token)} → ${position(move.cell)}`).join(" → "),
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
              prospect.ready.length ? text(`现有地图已有 ${prospect.ready.length} 个合法落点，领取后可在本回合安置首个动物，取得 ${card.scores[0]} 分。`, `Your landscape already has ${prospect.ready.length} legal anchors. After taking it, settle the first animal this turn for ${card.scores[0]} points.`)
                : text(`最接近的图案至少还缺 ${prospect.missing} 枚板块。先确认可获得所需颜色与精确高度，不把未来抽取当成保证。`, `The closest reachable pattern needs at least ${prospect.missing} more tokens. Check its colors and exact heights without assuming future draws.`),
              text(`未完成卡有 ${4 - player.active_cards} 个空位，领取会占一个且不能弃掉。本回合只能领一张，优先选择与现有地图相配的图案。`, `You have ${4 - player.active_cards} free unfinished-card slots. This uses one and cannot be discarded. You may take only one card this turn, so favor your existing landscape.`),
            ]);
        }
      }
      if (allowed.has("cycle_card") && view.deck_count > 0 && marketCards.length) {
        const worst = [...marketCards].sort((first, second) => second.missing - first.missing || first.slot - second.slot)[0];
        add(worst.missing > 3 ? 1.2 : 0.1, text("轮换 ", "Cycle ") + name(worst.card), { type: "cycle_card", slot: worst.slot }, [
          Number.isFinite(worst.missing) ? text(`这张卡至少还需 ${worst.missing} 枚板块，是市场中较难贴合现有地图的选择。`, `This card needs at least ${worst.missing} more tokens, making it one of the market's weaker fits.`) : text("你当前地图已无法通过合法叠放拼出这张卡的图案。", "Its pattern is no longer reachable through legal stacking on your landscape."),
          text("只适用于本回合没领动物卡的单人模式。轮换后本回合不能再领卡，新卡未知，不保证更好。", "Available in solo only if you took no Animal card this turn. Cycling prevents taking a card afterwards this turn. The replacement is unknown and may not be better."),
        ]);
      }
      if (allowed.has("end_turn")) add(0, text("结束回合，补充市场", "End the turn and refill the market"), { type: "end_turn" }, [
        text("三枚板块已经全部放完，结束回合合法。", "All three tokens are placed, so ending your turn is legal."),
        allowed.has("place_animal") ? text("先处理上方能立即得分的动物，否则这次可用的图案可能被后续堆叠改变。", "Consider the scoring animal placements above first: later stacking may change a currently available habitat.") : text("当前没有可立即安置的动物，不必为了结束回合强行领取不合适的卡。", "No animal can be settled immediately. You need not take a poorly fitting card just to finish your turn."),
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
