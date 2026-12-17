(function (root) {
  "use strict";

  // lang is "zh" or "en". English stays the default so existing callers keep working.
  const HAND_WEIGHT = 0.4;
  // Official Chinese names from the Chinese rule sheet: 密約 / 取舍 / 贈予 / 競爭.
  const ACTION_NAMES = {
    secret: { zh: "密约", en: "Secret" },
    tradeoff: { zh: "取舍", en: "Trade-off" },
    gift: { zh: "赠予", en: "Gift" },
    competition: { zh: "竞争", en: "Competition" }
  };

  function multiset(values, size) {
    const seen = new Set();
    const out = [];
    const chosen = [];
    const walk = (start) => {
      if (chosen.length === size) {
        const sorted = chosen.slice().sort((first, second) => first - second);
        const key = sorted.join(",");
        if (!seen.has(key)) {
          seen.add(key);
          out.push(sorted);
        }
        return;
      }
      for (let position = start; position < values.length; position++) {
        chosen.push(values[position]);
        walk(position + 1);
        chosen.pop();
      }
    };
    walk(0);
    return out;
  }

  function pairSplits(four) {
    const [first, second, third, fourth] = four;
    const pair = (left, right) => [left, right].sort((a, b) => a - b);
    const seen = new Set();
    const out = [];
    [[pair(first, second), pair(third, fourth)], [pair(first, third), pair(second, fourth)], [pair(first, fourth), pair(second, third)]].forEach((groups) => {
      const sorted = groups.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const key = JSON.stringify(sorted);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(sorted);
      }
    });
    return out;
  }

  function build(view, context = {}, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const caveat = tr(
      "提示只按你看得见的牌估算，对手的暗牌不算在内。",
      "Hints only use the cards you can see. Your opponent's hidden cards are not counted."
    );
    const result = (summary, items) => ({ summary, items, caveat });
    const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });

    if (!view) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("需要 2 名玩家。添加机器人或邀请好友，然后点 Start。", "It needs 2 players. Add a bot or invite a friend, then use Start."))
      ]);
    }
    const players = view.players || [];
    const own = players.find((player) => player.player_id === view.you);
    const rival = players.find((player) => player.player_id !== view.you);
    if (!own || !rival) {
      return result(tr("你在观战。", "You are spectating."), [
        item(tr("看七位艺伎的欢心", "Watch the seven favors"),
          tr("圆点靠上表示欢心在一边，靠下表示在另一边。", "A dot near the top means one side holds that favor, near the bottom means the other side does."))
      ]);
    }
    const rivalName = rival.name || "Guest";
    const geishas = view.geishas || [];
    const index = Object.fromEntries(geishas.map((geisha, position) => [geisha.id, position]));
    const charm = geishas.map((geisha) => geisha.charm);
    const label = (position) => {
      const geisha = geishas[position];
      return geisha ? (zh ? geisha.zh : geisha.en) || geisha.id : "?";
    };
    // Language-independent names keep the ranking identical in both languages.
    const labelEn = (position) => geishas[position]?.en || "?";
    const names = (positions) => positions.map(label).join(zh ? "、" : ", ");
    const actionName = (action) => (zh ? `${ACTION_NAMES[action].zh} ${ACTION_NAMES[action].en}` : ACTION_NAMES[action].en);
    const legal = view.legal_actions || [];
    const me = geishas.map((geisha) => own.table[geisha.id] || 0);
    const them = geishas.map((geisha) => rival.table[geisha.id] || 0);
    const favor = geishas.map((geisha) => (view.favor[geisha.id] === own.player_id ? "me" : view.favor[geisha.id] ? "opp" : null));
    const secretMe = view.secret ? index[view.secret.kind] : -1;
    const hand = view.hand || [];
    const handKinds = hand.map((card) => index[card.kind]);
    const name = (playerId) => players.find((player) => player.player_id === playerId)?.name || "Guest";

    function evaluate(mine, theirs, secret) {
      let charmMe = 0;
      let charmOpp = 0;
      let countMe = 0;
      let countOpp = 0;
      const holders = [];
      for (let position = 0; position < geishas.length; position++) {
        const left = mine[position] + (secret === position ? 1 : 0);
        const right = theirs[position];
        const holder = left > right ? "me" : right > left ? "opp" : favor[position];
        holders.push(holder);
        if (holder === "me") {
          charmMe += charm[position];
          countMe += 1;
        } else if (holder === "opp") {
          charmOpp += charm[position];
          countOpp += 1;
        }
      }
      const meGoal = countMe >= 4 || charmMe >= 11;
      const oppGoal = countOpp >= 4 || charmOpp >= 11;
      let score;
      if (meGoal || oppGoal) {
        const margin = charmMe - charmOpp;
        if (meGoal && !oppGoal) score = 100 + margin;
        else if (oppGoal && !meGoal) score = -100 + margin;
        else score = (charmMe >= 11 ? 100 : -100) + margin;
      } else {
        score = (charmMe - charmOpp) + 1.6 * (countMe - countOpp)
          + 9 * (Math.max(charmMe / 11, countMe / 4) - Math.max(charmOpp / 11, countOpp / 4));
      }
      return { score, charmMe, charmOpp, countMe, countOpp, holders };
    }

    const now = evaluate(me, them, secretMe);
    const gains = (() => {
      const table = me.slice();
      return geishas.map((_, position) => {
        let base = evaluate(table, them, secretMe).score;
        const steps = [];
        for (let step = 0; step < 5; step++) {
          table[position] += 1;
          const value = evaluate(table, them, secretMe).score;
          steps.push(value - base);
          base = value;
        }
        table[position] -= 5;
        return steps;
      });
    })();
    const potential = (remaining) => {
      const seen = {};
      let total = 0;
      remaining.forEach((kind) => {
        const used = seen[kind] || 0;
        total += gains[kind]?.[used] || 0;
        seen[kind] = used + 1;
      });
      return total;
    };
    const idsFor = (kinds) => {
      const pool = hand.slice();
      return kinds.map((kind) => {
        const at = pool.findIndex((card) => index[card.kind] === kind);
        return pool.splice(at, 1)[0].id;
      });
    };

    // Plain-language outcome: which favors change hands if the round were scored now.
    function favorText(before, after) {
      const parts = [];
      geishas.forEach((geisha, position) => {
        if (before[position] === after[position]) return;
        if (after[position] === "me") parts.push(tr(`${geisha.zh}的欢心归你（${geisha.charm} 点）`, `you win the favor of ${geisha.en} (${geisha.charm} charm)`));
        else if (after[position] === "opp") parts.push(tr(`${geisha.zh}的欢心被 ${rivalName} 拿走（${geisha.charm} 点）`, `${rivalName} wins the favor of ${geisha.en} (${geisha.charm} charm)`));
        else parts.push(tr(`${geisha.zh}的欢心回到中间`, `the favor of ${geisha.en} goes back to the middle`));
      });
      if (!parts.length) return tr("欢心都不变", "no favor changes");
      const text = parts.join(zh ? "，" : ", ");
      return zh ? text : text.charAt(0).toUpperCase() + text.slice(1);
    }
    const countText = (kinds, mine, theirs) => [...new Set(kinds)].map((kind) => tr(
      `${label(kind)}这边变成你 ${mine[kind]} 张、对手 ${theirs[kind]} 张`,
      `${label(kind)} becomes ${mine[kind]} for you and ${theirs[kind]} for ${rivalName}`
    )).join(zh ? "，" : ", ");
    const geishaCount = (count) => count + (count === 1 ? " geisha" : " geishas");
    const scoreLine = tr(
      `你现在 ${own.geishas} 位艺伎 ${own.charm} 点，${rivalName} ${rival.geishas} 位 ${rival.charm} 点。`,
      `You hold ${geishaCount(own.geishas)} and ${own.charm} charm, ${rivalName} holds ${geishaCount(rival.geishas)} and ${rival.charm}.`
    );

    if (view.game_over) {
      const winner = view.winner === view.you ? tr("你赢了。", "You won.")
        : view.winner ? tr(`${name(view.winner)} 赢了。`, `${name(view.winner)} won.`) : tr("平局。", "The game is a draw.");
      return result(tr("这一局结束了。", "This game is over.") + winner, [
        item(tr("点 Play Again", "Use Play Again"), tr("用同样的玩家重新发牌，欢心全部回到中间。", "Deal again with the same players and every favor back in the middle."))
      ]);
    }
    if (view.phase === "round_end" || view.phase === "final_review") {
      const final = view.phase === "final_review";
      const key = final ? "confirm" : "continue";
      const waiting = players.filter((player) => !(view.ready || []).includes(player.player_id)).map((player) => player.name).join(zh ? "、" : ", ");
      return result(final ? tr("终局结算。", "The final result.") : tr("这一轮结算完了。", "The round is scored."), [
        item(tr("先看结算表", "Read the result table"), scoreLine),
        legal.includes(key)
          ? item(final ? tr("点 Confirm results", "Use Confirm results") : tr("点 Next Round", "Use Next Round"), final
            ? tr("两人都确认后才会出现 Play Again。", "Play Again appears after both players confirm.")
            : tr("两人都点了才发下一轮，欢心留在原位。", "The next round is dealt after both players choose, and the favors stay in place."),
          { type: key })
          : item(tr("等其他人确认", "Wait for the others"), tr(
            `你已经确认过了，还在等${waiting || "其他玩家"}。`,
            `You have already confirmed. Still waiting for ${waiting || "the other player"}.`
          ))
      ]);
    }
    if (context.inFlight) {
      return result(tr("正在发送你的选择。", "Your choice is being sent."), [
        item(tr("等一下", "Wait a moment"), tr("不要重复提交。", "Do not submit a second time."))
      ]);
    }
    if (!legal.length) {
      const actor = view.phase === "choose" && view.pending ? view.pending.chooser : view.active_player;
      const unused = Object.keys(own.actions_used || {}).filter((action) => !own.actions_used[action])
        .map((action) => (zh ? ACTION_NAMES[action].zh : ACTION_NAMES[action].en));
      return result(tr(`等${name(actor)}行动。`, `Waiting for ${name(actor)}.`), [
        item(tr("想好下一步", "Plan your next move"), tr(
          `你本轮还能用：${unused.join(zh ? "、" : ", ") || "无"}。`,
          `You can still use ${unused.join(", ") || "none"} this round.`
        )),
        item(tr("守住已有的欢心", "Protect the favors you hold"),
          tr("平手时欢心不动，所以守住平手就能保住。", "A tie leaves a favor where it is, so keeping the count level keeps her."))
      ]);
    }

    if (legal.includes("choose") && view.pending) {
      const pending = view.pending;
      const gift = pending.type === "gift";
      const offeredKinds = gift ? pending.cards.map((card) => index[card.kind]) : pending.groups.flat().map((card) => index[card.kind]);
      const picks = gift
        ? pending.cards.map((card) => ({ ids: [card.id], kinds: [index[card.kind]] }))
        : pending.groups.map((group) => ({ ids: group.map((card) => card.id), kinds: group.map((card) => index[card.kind]) }));
      const scored = picks.map((pick) => {
        const mine = me.slice();
        const theirs = them.slice();
        const rest = offeredKinds.slice();
        pick.kinds.forEach((kind) => {
          const at = rest.indexOf(kind);
          if (at >= 0) rest.splice(at, 1);
          mine[kind] += 1;
        });
        rest.forEach((kind) => { theirs[kind] += 1; });
        const state = evaluate(mine, theirs, secretMe);
        const entry = item(
          tr(`拿${names(pick.kinds)}`, `Take ${names(pick.kinds)}`),
          tr(`${rivalName}拿剩下的${names(rest)}。${countText(pick.kinds, mine, theirs)}。${favorText(now.holders, state.holders)}。`,
            `${rivalName} keeps ${names(rest)}. ${countText(pick.kinds, mine, theirs)}. ${favorText(now.holders, state.holders)}.`),
          { type: "choose", cards: pick.ids },
          state.score + HAND_WEIGHT * potential(handKinds)
        );
        // Language-independent key so ties break the same way in both languages.
        entry.sortKey = pick.kinds.map(labelEn).join(", ");
        return entry;
      });
      scored.sort((first, second) => second.score - first.score || first.sortKey.localeCompare(second.sortKey));
      const summary = gift
        ? tr(`${rivalName}摆出三张牌，你必须拿一张。${scoreLine}`, `${rivalName} laid out three cards and you must take one. ${scoreLine}`)
        : tr(`${rivalName}摆出两组牌，你必须拿一组。${scoreLine}`, `${rivalName} laid out two pairs and you must take one. ${scoreLine}`);
      return result(summary, scored.slice(0, 3));
    }

    if (legal.includes("act")) {
      const unused = view.available_actions || [];
      const options = [];
      if (unused.includes("secret")) new Set(handKinds).forEach((kind) => options.push({ action: "secret", groups: [[kind]] }));
      if (unused.includes("tradeoff")) multiset(handKinds, 2).forEach((pair) => options.push({ action: "tradeoff", groups: [pair] }));
      if (unused.includes("gift")) multiset(handKinds, 3).forEach((triple) => options.push({ action: "gift", groups: [triple] }));
      if (unused.includes("competition")) {
        multiset(handKinds, 4).forEach((four) => pairSplits(four).forEach((split) => options.push({ action: "competition", groups: split })));
      }
      if (!options.length) {
        return result(tr("没有可用的行动。", "No action is available."), [
          item(tr("等新状态或重连", "Wait for a fresh state or reconnect"), tr("提示不能用你没有的牌。", "A recommendation cannot use cards you do not hold."))
        ]);
      }
      const selected = new Set(context.selected || []);
      const candidates = [];
      options.forEach((option) => {
        const mine = me.slice();
        const theirs = them.slice();
        let secret = secretMe;
        let taken = null;
        let kept = null;
        if (option.action === "secret") {
          secret = option.groups[0][0];
        } else if (option.action === "gift") {
          const triple = option.groups[0];
          let best = null;
          triple.forEach((kind, position) => {
            const branchMine = mine.slice();
            const branchTheirs = theirs.slice();
            branchTheirs[kind] += 1;
            triple.forEach((other, otherPosition) => { if (otherPosition !== position) branchMine[other] += 1; });
            const score = evaluate(branchMine, branchTheirs, secret).score;
            if (!best || score < best.score) best = { score, position, mine: branchMine, theirs: branchTheirs, kind };
          });
          taken = [best.kind];
          kept = triple.filter((_, position) => position !== best.position);
          best.mine.forEach((value, position) => { mine[position] = value; });
          best.theirs.forEach((value, position) => { theirs[position] = value; });
        } else if (option.action === "competition") {
          let best = null;
          option.groups.forEach((group, position) => {
            const branchMine = mine.slice();
            const branchTheirs = theirs.slice();
            group.forEach((kind) => { branchTheirs[kind] += 1; });
            option.groups.forEach((other, otherPosition) => {
              if (otherPosition !== position) other.forEach((kind) => { branchMine[kind] += 1; });
            });
            const score = evaluate(branchMine, branchTheirs, secret).score;
            if (!best || score < best.score) best = { score, position, mine: branchMine, theirs: branchTheirs };
          });
          taken = option.groups[best.position];
          kept = option.groups.filter((_, position) => position !== best.position)[0];
          best.mine.forEach((value, position) => { mine[position] = value; });
          best.theirs.forEach((value, position) => { theirs[position] = value; });
        }
        const state = evaluate(mine, theirs, secret);
        const remaining = handKinds.slice();
        option.groups.flat().forEach((kind) => {
          const at = remaining.indexOf(kind);
          if (at >= 0) remaining.splice(at, 1);
        });
        const ids = option.groups.map((group) => idsFor(group));
        const payload = { type: "act", action: option.action, cards: ids.flat() };
        if (option.action === "competition") payload.groups = ids;
        const favor = favorText(now.holders, state.holders);
        let title;
        let reason;
        if (option.action === "secret") {
          const kind = option.groups[0][0];
          const withSecret = mine.slice();
          withSecret[kind] += 1;
          title = tr(`${actionName("secret")}：${names(option.groups[0])}`, `${actionName("secret")}: ${names(option.groups[0])}`);
          reason = tr(
            `结算时这张牌翻开算你的。${countText([kind], withSecret, theirs)}。${favor}。`,
            `It is revealed at scoring and counts for you. ${countText([kind], withSecret, theirs)}. ${favor}.`
          );
        } else if (option.action === "tradeoff") {
          title = tr(`${actionName("tradeoff")}：${names(option.groups[0])}`, `${actionName("tradeoff")}: ${names(option.groups[0])}`);
          reason = tr(
            `这两张本轮作废，谁也不得分。你还剩 ${remaining.length} 张牌留给后面的行动。`,
            `Both cards leave the round and score for nobody, leaving you ${remaining.length} cards for your remaining actions.`
          );
        } else if (option.action === "gift") {
          title = tr(`${actionName("gift")}：${names(option.groups[0])}`, `${actionName("gift")}: ${names(option.groups[0])}`);
          reason = tr(
            `对手先拿 1 张，你拿 2 张。对手多半拿${names(taken)}，你拿${names(kept)}。${favor}。`,
            `Your opponent takes 1 and you keep 2. They are likely to take ${names(taken)}, leaving you ${names(kept)}. ${favor}.`
          );
        } else {
          title = tr(`${actionName("competition")}：${names(option.groups[0])} / ${names(option.groups[1])}`,
            `${actionName("competition")}: ${names(option.groups[0])} / ${names(option.groups[1])}`);
          reason = tr(
            `对手先选一组，你拿另一组。对手多半选${names(taken)}，你拿${names(kept)}。${favor}。`,
            `Your opponent picks one pair and you keep the other. They are likely to take ${names(taken)}, leaving you ${names(kept)}. ${favor}.`
          );
        }
        candidates.push(item(title, reason, payload, state.score + HAND_WEIGHT * potential(remaining)));
      });
      let pool = candidates;
      let scope = "";
      if (selected.size) {
        pool = candidates.filter((candidate) => candidate.action.cards.length === selected.size
          && candidate.action.cards.every((id) => selected.has(id)));
        scope = tr("（只在你已选的牌里排序，点空白处可以重新选。）", " (Ranked within the cards you selected. Click empty board space to choose again.)");
      }
      const sortKey = (candidate) => candidate.action.action + " " + candidate.action.cards
        .map((id) => labelEn(index[hand.find((card) => card.id === id).kind])).join(" ");
      pool.sort((first, second) => second.score - first.score || sortKey(first).localeCompare(sortKey(second)));
      // Show the best option of each action first so the list compares different actions.
      const ranked = [];
      const actions = new Set();
      pool.forEach((candidate) => {
        if (ranked.length < 3 && !actions.has(candidate.action.action)) {
          ranked.push(candidate);
          actions.add(candidate.action.action);
        }
      });
      pool.forEach((candidate) => {
        if (ranked.length < 3 && !ranked.includes(candidate)) ranked.push(candidate);
      });
      ranked.sort((first, second) => second.score - first.score || sortKey(first).localeCompare(sortKey(second)));
      const secretNote = rival.has_secret ? tr("对手还有一张密约牌没翻开。", " Your opponent still has a face-down secret card.") : "";
      return result(tr(`轮到你：选牌，再点一个行动。${scoreLine}`, `Your turn: pick cards, then an action. ${scoreLine}`) + scope + secretNote,
        ranked.length ? ranked : [
          item(tr("重新选择手牌", "Reconsider your selection"), tr("已选的牌凑不出一个可用行动，点空白处重新选。", "The selected cards do not form a usable action. Click empty board space and choose again."))
        ]);
    }

    return result(tr("等待下一个决定。", "Wait for the next decision."), [
      item(tr("看桌面", "Read the current table"), tr("现在没有可建议的决定。", "No supported decision is currently available."))
    ]);
  }

  root.hanamikojiHintTools = { build, multiset, pairSplits };
  if (typeof module !== "undefined" && module.exports) module.exports = { build, multiset, pairSplits };
})(typeof window !== "undefined" ? window : globalThis);
