(function (root) {
  "use strict";

  // lang is "zh" or "en". English stays the default so existing callers keep working.
  const HAND_WEIGHT = 0.4;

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
    const dot = zh ? "。" : ".";
    const caveat = tr(
      "提示只使用你的手牌、你自己的暗牌和公开信息，不会替你出牌。",
      "Hints use only your hand, your own face-down cards and public information. They never play for you."
    );
    const result = (summary, items) => ({ summary, items, caveat });
    const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });

    if (!view) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("需要 2 名玩家。添加机器人或邀请好友，然后点击 Start。", "It needs 2 players. Add a bot or invite a friend, then use Start."))
      ]);
    }
    const players = view.players || [];
    const own = players.find((player) => player.player_id === view.you);
    const rival = players.find((player) => player.player_id !== view.you);
    if (!own || !rival) {
      return result(tr("观战中，没有可执行的行动。", "Spectating — no actions are available."), [
        item(tr("看七位艺伎的欢心", "Watch the seven favors"),
          tr("标记停在哪一侧，就表示这位艺伎的欢心现在属于谁。", "Whichever side a marker sits on shows who currently holds that geisha's favor."))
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
    const namesEn = (positions) => positions.map(labelEn).join(", ");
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
    const holderName = (holder) => (holder === "me" ? tr("你", "you") : holder === "opp" ? rivalName : tr("无人", "nobody"));
    // Each reason is a chain of sentences, so the English clauses start capitalized.
    const sentence = (text) => (zh ? text : text.charAt(0).toUpperCase() + text.slice(1));
    const changeText = (before, after) => {
      const moves = [];
      geishas.forEach((_, position) => {
        if (before[position] !== after[position]) moves.push(label(position) + " → " + holderName(after[position]));
      });
      return moves.length ? moves.join(zh ? "，" : ", ") : tr("欢心标记都不变", "no favor marker changes");
    };
    const geishaCount = (count) => count + (count === 1 ? " geisha" : " geishas");
    const totalsText = (state) => tr(
      `你有 ${state.countMe} 位艺伎、${state.charmMe} 点魅力，${rivalName} 有 ${state.countOpp} 位、${state.charmOpp} 点`,
      `you hold ${geishaCount(state.countMe)} and ${state.charmMe} charm, ${rivalName} holds ${geishaCount(state.countOpp)} and ${state.charmOpp} charm`
    );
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

    if (view.game_over) {
      const winner = view.winner === view.you ? tr("你赢了", "You won")
        : view.winner ? tr(`${name(view.winner)} 赢了`, `${name(view.winner)} won`) : tr("平局", "The game is a draw");
      return result(tr("本局已结束。", "The game is over."), [
        item(tr("再来一局", "Play Again"), tr(
          `${winner}。使用相同玩家重新发牌，欢心标记回到中间。`,
          `${winner}. A new deal starts with the same players and every favor marker back in the center.`
        ))
      ]);
    }
    if (view.phase === "round_end" || view.phase === "final_review") {
      const final = view.phase === "final_review";
      const key = final ? "confirm" : "continue";
      const waiting = players.filter((player) => !(view.ready || []).includes(player.player_id)).map((player) => player.name).join(zh ? "、" : ", ");
      const nextStarter = name(players.find((player) => player.player_id !== view.start_player)?.player_id);
      const scored = view.last_result;
      return result(final ? tr("终局结算——所有人都要确认。", "Final result — everyone must confirm.") : tr("本轮结算——下一轮暂停。", "Round scored — the next round is paused."), [
        item(tr("看结算表", "Read the result table"), tr(
          `${totalsText({ countMe: own.geishas, charmMe: own.charm, countOpp: rival.geishas, charmOpp: rival.charm })}。平手的艺伎保留原来的欢心。`,
          `${totalsText({ countMe: own.geishas, charmMe: own.charm, countOpp: rival.geishas, charmOpp: rival.charm })}. Tied geishas keep their previous favor.`
        )),
        legal.includes(key)
          ? item(final ? tr("确认结果", "Confirm results") : tr("下一轮", "Next Round"), final
            ? tr("所有人确认后才会开放 Play Again。", "Play Again stays unavailable until everyone confirms.")
            : tr(`下一轮由 ${nextStarter} 先手，欢心标记留在原位。`, `${nextStarter} starts the next round and every favor marker stays where it is.`),
          { type: key })
          : item(tr("等其他人确认", "Wait for the remaining confirmations"), tr(
            `你已经确认过了，还在等 ${waiting || "其他玩家"}。`,
            `You have already confirmed. Still waiting for ${waiting || "the other player"}.`
          ))
      ]);
    }
    if (context.inFlight) {
      return result(tr("正在发送你的行动。", "Your action is being sent."), [
        item(tr("等新状态", "Wait for the updated table"), tr("不要重复提交。", "Do not submit a second decision."))
      ]);
    }
    if (!legal.length) {
      const actor = view.phase === "choose" && view.pending ? view.pending.chooser : view.active_player;
      const unused = Object.keys(own.actions_used || {}).filter((action) => !own.actions_used[action]);
      return result(tr(`等待 ${name(actor)}，你还不能行动。`, `Waiting for ${name(actor)} — you cannot act yet.`), [
        item(tr("守住你已经拿到的欢心", "Protect the favors you already hold"), tr(
          `${totalsText(now)}。平手时标记不动，所以守住平手就能保住它们。`,
          `${totalsText(now)}. Ties do not move a marker, so holding a tie keeps them.`
        )),
        item(tr("想好剩下的行动", "Plan your remaining actions"), tr(
          `你本轮还可以用：${unused.join(zh ? "、" : ", ") || "无"}。${rival.has_secret ? "对手还有一张密谈牌没翻开。" : ""}`,
          `You can still use ${unused.join(", ") || "none"} this round.${rival.has_secret ? " Your opponent still has a face-down secret card." : ""}`
        ))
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
          tr(`拿走 ${names(pick.kinds)}`, `Take ${names(pick.kinds)}`),
          tr(`${rivalName} 留下 ${names(rest)}。${changeText(now.holders, state.holders)}。${totalsText(state)}。`,
            `${rivalName} keeps ${names(rest)}. ${sentence(changeText(now.holders, state.holders))}. ${sentence(totalsText(state))}.`),
          { type: "choose", cards: pick.ids },
          state.score + HAND_WEIGHT * potential(handKinds)
        );
        // Language-independent key so ties break the same way in both languages.
        entry.sortKey = pick.kinds.map(labelEn).join(", ");
        return entry;
      });
      scored.sort((first, second) => second.score - first.score || first.sortKey.localeCompare(second.sortKey));
      const summary = gift
        ? tr(`${rivalName} 摆出三张牌，你必须拿走一张。下面的顺序按对你更有利排列。`, `${rivalName} offers three cards and you must take one. The order below runs from most to least useful for you.`)
        : tr(`${rivalName} 摆出两组牌，你必须拿走一组。下面的顺序按对你更有利排列。`, `${rivalName} offers two pairs and you must take one. The order below runs from most to least useful for you.`);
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
        const change = changeText(now.holders, state.holders);
        const totals = totalsText(state);
        let title;
        let reason;
        if (option.action === "secret") {
          title = tr(`密谈：${names(option.groups[0])}`, `Secret: ${names(option.groups[0])}`);
          reason = tr(
            `计分时这张牌翻开放到你这一侧，${names(option.groups[0])} 变成 ${me[secret] + 1} 比 ${them[secret]}。${change}。${totals}。`,
            `It joins your side at scoring, making ${names(option.groups[0])} ${me[secret] + 1} to ${them[secret]}. ${sentence(change)}. ${sentence(totals)}.`
          );
        } else if (option.action === "tradeoff") {
          title = tr(`交易：${names(option.groups[0])}`, `Trade-off: ${names(option.groups[0])}`);
          reason = tr(
            `这两张牌本轮不再参与，不会给任何人加分。${change}。${totals}。`,
            `These two cards leave the round and score for nobody. ${sentence(change)}. ${sentence(totals)}.`
          );
        } else if (option.action === "gift") {
          title = tr(`赠礼：${names(option.groups[0])}`, `Gift: ${names(option.groups[0])}`);
          reason = tr(
            `对手会拿走 ${names(taken)}，你留下 ${names(kept)}。${change}。${totals}。`,
            `Your opponent takes ${names(taken)} and you keep ${names(kept)}. ${sentence(change)}. ${sentence(totals)}.`
          );
        } else {
          title = tr(`竞争：${names(option.groups[0])} / ${names(option.groups[1])}`, `Competition: ${names(option.groups[0])} / ${names(option.groups[1])}`);
          reason = tr(
            `对手会拿走 ${names(taken)} 这一组，你留下 ${names(kept)}。${change}。${totals}。`,
            `Your opponent takes the ${names(taken)} pair and you keep ${names(kept)}. ${sentence(change)}. ${sentence(totals)}.`
          );
        }
        candidates.push(item(title, reason, payload, state.score + HAND_WEIGHT * potential(remaining)));
      });
      let pool = candidates;
      let scope = "";
      if (selected.size) {
        pool = candidates.filter((candidate) => candidate.action.cards.length === selected.size
          && candidate.action.cards.every((id) => selected.has(id)));
        scope = tr(" 只在你已选的牌里排序，点空白处可以重新选择。", " Ranked within the cards you selected. Click empty board space to reconsider.");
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
      const secretNote = rival.has_secret ? tr(" 对手还有一张密谈牌没翻开。", " Your opponent still has a face-down secret card.") : "";
      return result(tr(
        `轮到你：选牌，再点一个行动标记。下面的顺序按当前局面从优先到次要排列。`,
        `Your turn: pick cards, then an action marker. The list below runs from most to least useful right now.`
      ) + scope + secretNote, ranked.length ? ranked : [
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
