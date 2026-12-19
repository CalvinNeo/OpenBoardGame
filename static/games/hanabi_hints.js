(function (root) {
  "use strict";

  // Hanabi Hint builder (designs/task226.md): ranks the viewer's legal actions
  // and explains each one in plain language. Only public information is used:
  // the clues on your own cards, everyone's visible hands, the fireworks and
  // the discard counts.
  const COLORS = ["red", "yellow", "green", "blue", "white"];
  const RANKS = [1, 2, 3, 4, 5];
  const COPIES = { 1: 3, 2: 2, 3: 2, 4: 2, 5: 1 };
  const SYMBOLS = { red: "🔴", yellow: "🟡", green: "🟢", blue: "🔵", white: "⚪" };
  const NAMES = {
    zh: { red: "红色", yellow: "黄色", green: "绿色", blue: "蓝色", white: "白色" },
    en: { red: "Red", yellow: "Yellow", green: "Green", blue: "Blue", white: "White" }
  };

  function possibleColors(card) {
    if (card.known_color) return [card.known_color];
    return COLORS.filter((color) => !(card.not_colors || []).includes(color));
  }

  function possibleRanks(card) {
    if (Number.isInteger(card.known_rank)) return [card.known_rank];
    return RANKS.filter((rank) => !(card.not_ranks || []).includes(rank));
  }

  // Copies that can no longer be this identity: discards, cards visible in
  // other hands, and the copy already sitting on that firework.
  function goneCount(view, color, rank, ownerId) {
    let gone = Number(view.discard_stats?.[color]?.[rank] || 0);
    (view.players || []).forEach((player) => {
      if (player.player_id === ownerId) return;
      (player.hand || []).forEach((card) => {
        if (!card.hidden && card.color === color && card.rank === rank) gone += 1;
      });
    });
    if ((view.tableau?.[color] || 0) >= rank) gone += 1;
    return gone;
  }

  // Every (color, number) this card could still be, seen from its owner.
  function identities(view, card, ownerId) {
    const out = [];
    possibleColors(card).forEach((color) => possibleRanks(card).forEach((rank) => {
      if (goneCount(view, color, rank, ownerId) >= COPIES[rank]) return;
      out.push({ color: color, rank: rank });
    }));
    return out;
  }

  function isPlayable(identity, tableau) {
    return identity.rank === (tableau?.[identity.color] || 0) + 1;
  }

  function classify(view, card, ownerId) {
    const ids = identities(view, card, ownerId);
    const playableIds = ids.filter((identity) => isPlayable(identity, view.tableau));
    const liveIds = ids.filter((identity) => (view.tableau?.[identity.color] || 0) < identity.rank);
    return {
      total: ids.length,
      playable: playableIds.length,
      certain: ids.length > 0 && playableIds.length === ids.length,
      dead: liveIds.length === 0
    };
  }

  function colorLabel(color, zh) {
    return zh ? `${NAMES.zh[color]}(${SYMBOLS[color]})` : `${NAMES.en[color]} (${SYMBOLS[color]})`;
  }

  function valueLabel(type, value, zh) {
    if (type === "color") return colorLabel(value, zh);
    return zh ? `数字 ${value}` : `number ${value}`;
  }

  function cardLabel(color, rank, zh) {
    return `${colorLabel(color, zh)} ${rank}`;
  }

  function knownLabel(card, zh) {
    if (card.known_color && Number.isInteger(card.known_rank)) return cardLabel(card.known_color, card.known_rank, zh);
    if (card.known_color) return colorLabel(card.known_color, zh);
    if (Number.isInteger(card.known_rank)) return valueLabel("rank", card.known_rank, zh);
    return zh ? "还没有提示" : "no clues yet";
  }

  function neededList(view, zh) {
    const parts = [];
    COLORS.forEach((color) => {
      const height = view.tableau?.[color] || 0;
      if (height >= 5) return;
      parts.push(`${colorLabel(color, zh)} ${height + 1}`);
    });
    return parts.join(zh ? "、" : ", ");
  }

  // Colors whose next card is already gone, so the stack can never grow again.
  function lostCards(view) {
    const lost = [];
    COLORS.forEach((color) => {
      const needed = (view.tableau?.[color] || 0) + 1;
      if (needed > 5) return;
      if (Number(view.discard_stats?.[color]?.[needed] || 0) >= COPIES[needed]) lost.push({ color: color, rank: needed });
    });
    return lost;
  }

  function discardReason(view, zh) {
    const lost = lostCards(view);
    if (lost.length) {
      const list = lost.map((entry) => cardLabel(entry.color, entry.rank, zh)).join(zh ? "、" : ", ");
      return zh
        ? `${list} 已经全部用光，这些颜色再也叠不上去，别再为它们花线索。`
        : `${list} can no longer be played, so those colors are stuck. Do not spend clues on them.`;
    }
    return zh
      ? "变红的格子表示这张牌已经全部用光，出牌和弃牌前先看一眼。"
      : "A red cell means every copy of that card is gone. Check it before you play or discard.";
  }

  function clueCandidates(view, ownId) {
    const out = [];
    (view.players || []).filter((player) => player.player_id !== ownId).forEach((player) => {
      const hand = player.hand || [];
      if (!hand.length) return;
      [["color", COLORS], ["rank", RANKS]].forEach(([type, values]) => {
        values.forEach((value) => {
          const matched = [];
          hand.forEach((card, index) => {
            if (card[type] === value) matched.push({ card: card, index: index });
          });
          if (!matched.length) return;
          let score = 0;
          let unlock = null;
          let informed = 0;
          matched.forEach((entry) => {
            const card = entry.card;
            const before = classify(view, card, player.player_id);
            const after = Object.assign({}, card, type === "color"
              ? { known_color: value, not_colors: COLORS.filter((color) => color !== value) }
              : { known_rank: value, not_ranks: RANKS.filter((rank) => rank !== value) });
            const next = classify(view, after, player.player_id);
            const isNew = type === "color" ? card.known_color !== value : card.known_rank !== value;
            if (next.certain && !before.certain) {
              score += 12;
              if (card.rank === 5) score += 3;
              if (!unlock) unlock = { index: entry.index, card: card };
            } else if (next.playable > 0 && before.playable === 0) {
              score += 5;
            } else if (isNew) {
              score += 3;
            }
            if (isNew) informed += 1;
          });
          // A clue also rules its value out on the cards it does not touch.
          score += Math.min(hand.length - matched.length, 2);
          if (matched.length === 1) score += 1;
          out.push({ target: player, type: type, value: value, score: score, unlock: unlock, informed: informed, matched: matched.length });
        });
      });
    });
    out.sort((first, second) => second.score - first.score
      || (first.target.seat || 0) - (second.target.seat || 0)
      || first.type.localeCompare(second.type)
      || String(first.value).localeCompare(String(second.value)));
    return out;
  }

  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const result = (summary, items) => ({
      summary: summary,
      items: items,
      caveat: tr(
        "提示只根据你看得见的牌和公开信息估算，队友会不会这样理解你的提示，要靠你们自己约定。",
        "Hints only use the cards you can see and public information. Agree with your team on how to read each clue."
      )
    });
    const item = (title, reason, action, score) => ({ title: title, reason: reason, action: action || null, score: score || 0 });
    // Chinese sentences join without a space; English ones need one.
    const withStatus = (lead) => (zh ? lead + status : lead + " " + status);

    if (!view) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("需要 2 到 5 名玩家。添加机器人或邀请好友，然后点 Start。", "It needs 2 to 5 players. Add a bot or invite a friend, then use Start."))
      ]);
    }

    const players = view.players || [];
    const own = players.find((player) => player.player_id === view.you);
    const clues = view.clue_tokens ?? 0;
    const maxClues = view.max_clue_tokens ?? 8;
    const fuses = view.fuse_tokens ?? 0;
    const maxFuses = view.max_fuse_tokens ?? 3;
    const score = view.score_standard ?? view.score ?? 0;
    const status = tr(
      `线索 💡 ${clues}/${maxClues}，引信 ❤️ ${fuses}/${maxFuses}，得分 ⭐ ${score}/25。`,
      `Clues 💡 ${clues}/${maxClues}, fuses ❤️ ${fuses}/${maxFuses}, score ⭐ ${score}/25.`
    );

    if (view.game_over) {
      return result(tr(`游戏结束，得分 ⭐ ${score}/25。`, `Game over. Score ⭐ ${score}/25.`), [
        item(tr("看翻开的牌复盘", "Review the revealed hands"),
          tr("所有人的牌都翻开了，看看哪一步的信息没接上。", "Every hand is face up now, so check where a clue was missed.")),
        item(tr("再来一局", "Play again"), tr("回到 Room Control 开新的一局。", "Start a new game from Room Control."))
      ]);
    }

    if (!own) {
      return result(withStatus(tr("你在观战。", "You are spectating.")), [
        item(tr("看下一张要什么", "Watch what is needed next"),
          tr(`下一张需要：${neededList(view, zh)}。`, `Next up: ${neededList(view, zh)}.`)),
        item(tr("看弃牌堆(♻️)", "Check the discards (♻️)"), discardReason(view, zh))
      ]);
    }

    if (view.current_turn !== view.you) {
      const current = players.find((player) => player.player_id === view.current_turn);
      const who = current?.name || tr("队友", "a teammate");
      return result(withStatus(tr(`等 ${who} 行动。`, `Waiting for ${who}.`)), [
        item(tr("先想好轮到你打什么", "Plan your own turn"),
          tr(`下一张需要：${neededList(view, zh)}。对照你手牌上的提示，看看哪张最接近。`,
            `Next up: ${neededList(view, zh)}. Compare that with the clues on your hand.`)),
        item(tr("看一眼弃牌堆(♻️)", "Glance at the discards (♻️)"), discardReason(view, zh))
      ]);
    }

    const candidates = [];
    let order = 0;
    const push = (entry) => {
      entry.order = order++;
      candidates.push(entry);
    };

    (own.hand || []).forEach((card, index) => {
      const info = classify(view, card, own.player_id);
      const position = index + 1;
      if (info.certain) {
        let reason = card.known_color && Number.isInteger(card.known_rank)
          ? tr(`已经确认是${cardLabel(card.known_color, card.known_rank, zh)}，正是这堆烟花要的下一张，打出去稳拿 1 分。`,
            `It is confirmed as ${cardLabel(card.known_color, card.known_rank, zh)}, exactly what that firework needs next, so it scores a safe point.`)
          : tr("按你收到的提示，这张牌只可能是现在打得上的牌，打出去稳拿 1 分。",
            "By your clues, every card this could be is playable right now, so it scores a safe point.");
        if (card.known_rank === 5) {
          reason += tr("打出 5 还会补回一个线索标记(💡)。", " A 5 also returns a clue token (💡).");
        }
        push(item(tr(`打出第 ${position} 张（${knownLabel(card, zh)}）`, `Play card #${position} (${knownLabel(card, zh)})`),
          reason, { type: "play", card_index: index }, 100));
      } else if (info.playable > 0) {
        let reason = tr(`${info.total} 种可能的牌里有 ${info.playable} 种能打，打错会扣一个引信(❤️)。`,
          `${info.playable} of ${info.total} possible cards would play, and a wrong play costs one fuse (❤️).`);
        if (fuses <= 1) reason += tr("现在只剩最后一个引信，失败就结束。", " Only one fuse is left, so a mistake ends the game.");
        push(item(tr(`打出第 ${position} 张（有风险）`, `Play card #${position} (risky)`), reason,
          { type: "play", card_index: index }, fuses <= 1 ? 5 : 10 + Math.round(30 * info.playable / info.total)));
      }
      if (clues < maxClues) {
        let reason;
        let discardScore;
        if (info.dead) {
          reason = tr("这张牌已经用不上了，弃掉换回一个线索标记(💡)。", "This card can no longer help. Discard it to get a clue token (💡) back.");
          discardScore = 70;
        } else if (info.playable === 0 && !card.known_color && !Number.isInteger(card.known_rank)) {
          reason = tr("这张牌现在打不出去，也没有任何提示，弃掉换回一个线索标记(💡)。",
            "It cannot be played now and has no clues yet. Discard it to get a clue token (💡) back.");
          discardScore = 45;
        } else if (info.playable === 0) {
          reason = tr("这张牌现在打不出去，弃掉比盲打安全，还能换回一个线索标记(💡)。",
            "It cannot be played now, so discarding is safer than a blind play and returns a clue token (💡).");
          discardScore = 35;
        } else {
          reason = tr("这张牌还有机会打出去，但弃掉能换回一个线索标记(💡)。",
            "This card might still be playable, but discarding it returns a clue token (💡).");
          discardScore = 20;
        }
        push(item(tr(`弃掉第 ${position} 张`, `Discard card #${position}`), reason,
          { type: "discard", card_index: index }, discardScore));
      }
    });

    if (clues > 0) {
      const best = clueCandidates(view, own.player_id)[0];
      if (best) {
        const name = best.target.name || tr("队友", "your teammate");
        const value = valueLabel(best.type, best.value, zh);
        let reason;
        if (best.unlock) {
          const position = best.unlock.index + 1;
          const identity = cardLabel(best.unlock.card.color, best.unlock.card.rank, zh);
          reason = tr(`他的第 ${position} 张正好是${identity}，这样一说，他就能放心打出来。`,
            `Their card #${position} is ${identity}, so this clue lets them play it safely.`);
          if (best.unlock.card.rank === 5) {
            reason += tr("打的是 5，还会补回一个线索标记(💡)。", " A 5 also returns a clue token (💡).");
          }
        } else if (best.informed > 0) {
          reason = tr(`能给他的 ${best.informed} 张牌补上新信息。`, `It adds new information to ${best.informed} of their cards.`);
          if (best.matched === 1) {
            reason += tr("只命中一张，他也能顺便排除其他牌的这个属性。",
              " It touches one card, so their other cards rule that value out too.");
          }
        } else {
          reason = tr("这是现有选项里信息量最大的一个。", "This is the most informative clue available.");
        }
        const clueScore = best.score >= 12 ? 80 + Math.min(best.score, 20) : (best.score > 0 ? 60 + Math.min(best.score, 10) : 10);
        push(item(tr(`给 ${name} 提示：${value}`, `Clue ${name}: ${value}`), reason,
          { type: "give_clue", target_player_id: best.target.player_id, clue_type: best.type, value: best.value }, clueScore));
      }
    }

    candidates.sort((first, second) => second.score - first.score || first.order - second.order);
    const ranked = [];
    const perType = {};
    candidates.forEach((candidate) => {
      if (ranked.length >= 3) return;
      const type = candidate.action.type;
      perType[type] = perType[type] || 0;
      if (perType[type] >= 2) return;
      perType[type] += 1;
      ranked.push(candidate);
    });

    let summary = withStatus(tr("轮到你。", "Your turn."));
    if (Number.isInteger(view.final_rounds_remaining)) {
      summary += tr(`最后回合还剩 ${view.final_rounds_remaining} 步，能出牌就出牌。`,
        ` ${view.final_rounds_remaining} final turn(s) left, so score points while you can.`);
    }
    return result(summary, ranked.length ? ranked : [
      item(tr("等一下", "Hold on"), tr("现在没有可以建议的行动。", "No supported action is available right now."))
    ]);
  }

  root.hanabiHintTools = { build: build, classify: classify, identities: identities, clueCandidates: clueCandidates, possibleColors: possibleColors, possibleRanks: possibleRanks };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.hanabiHintTools;
  }
})(typeof window !== "undefined" ? window : globalThis);
