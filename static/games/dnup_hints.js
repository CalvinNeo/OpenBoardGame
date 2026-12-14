(() => {
  "use strict";

  function maxBySize(table) {
    const max = {};
    (table || []).forEach((entry) => {
      max[entry.size] = Math.max(max[entry.size] || 0, entry.value);
    });
    return max;
  }

  function legalSizes(max, value, count) {
    const sizes = [];
    for (let size = 1; size <= count; size += 1) {
      if (!(size in max) || value > max[size]) sizes.push(size);
    }
    return sizes;
  }

  function bestPlay(hand, max) {
    const groups = {};
    (hand || []).forEach((card) => { (groups[card.value] = groups[card.value] || []).push(card.id); });
    let best = null;
    Object.keys(groups).forEach((text) => {
      const value = Number(text);
      const count = groups[text].length;
      const sizes = legalSizes(max, value, count);
      if (!sizes.length) return;
      const size = Math.max(...sizes);
      if (!best || size > best.size || (size === best.size && value > best.value)) best = { value, size, count };
    });
    return best;
  }

  function flipped(hand) {
    return (hand || []).map((card) => Object.assign({}, card, { value: card.other, other: card.value }));
  }

  function suppressedBy(table, size, value) {
    return (table || []).filter((entry) => entry.size === size && entry.value < value);
  }

  window.getDnupHints = (view, language) => {
    const en = language === "en";
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });
    const say = (zh, enText) => (en ? enText : zh);
    const nameOf = (playerId) => (view.players.find((player) => player.player_id === playerId) || {}).name || say("对手", "an opponent");

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The round has not started, so there is nothing to do yet.");
      add(say("先在 Room Control 准备并按 Start", "Get ready in Room Control and press Start"),
        [say("开局后每回合只能做一件事：出牌、加牌、拿牌或旋转手牌。", "Each turn you do exactly one thing: play, add, take or rotate.")]);
      return model;
    }

    const actions = view.legal_actions || [];
    if (view.game_over || view.phase === "game_over") {
      model.summary = say("这一局结束了。", "The game is over.");
      if (actions.includes("confirm_results")) {
        add(say("核对结果后按确认", "Check the result, then confirm"),
          [say("所有人确认后才能再来一局。", "Play Again unlocks once everyone has confirmed.")]);
      } else if (actions.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another game"), [say("设置和座位都不变。", "The setup and seats stay the same.")]);
      }
      return model;
    }

    if (view.phase === "round_summary") {
      model.summary = say("这一轮结算完了，等所有人确认。", "The round is scored. Everyone has to confirm.");
      add(actions.includes("next_round")
        ? say("按 Next Round 进入下一轮", "Press Next Round to continue")
        : say("你已经确认，等其他人", "You are ready, waiting for the others"),
      [say("先看这一轮谁拿了字母标记。", "Check who took the letter tokens this round.")]);
      return model;
    }

    const me = view.players.find((player) => player.player_id === view.you);
    if (view.current_turn !== view.you || !actions.length) {
      const name = nameOf(view.current_turn);
      model.summary = say("现在轮到 " + name + "。", "It is " + name + "'s turn.");
      add(say("先看桌面上谁压着谁", "Watch which sets are being beaten"),
        [say("被压制的牌组会回到主人手里并翻面。", "A beaten set goes back to its owner and flips over.")]);
      return model;
    }

    const hand = view.your_hand || [];
    const table = view.table || [];
    const max = maxBySize(table);
    const now = bestPlay(hand, max);
    const rotated = bestPlay(flipped(hand), max);
    model.summary = say(
      "轮到你了，手里 " + hand.length + " 张牌，桌上有 " + table.length + " 组牌。",
      "Your turn. You hold " + hand.length + " cards and there are " + table.length + " sets on the table."
    );

    if (now && now.size === hand.length) {
      add(say("把手里全部 " + now.size + " 张 " + now.value + " 一次打出", "Play all " + now.size + " of your " + now.value + " cards at once"),
        [say("打光手牌立刻拿字母标记，这是最快的一步。", "Emptying your hand scores a letter token right away, so this is the fastest step.")]);
    } else if (now) {
      const beaten = suppressedBy(table, now.size, now.value);
      const reasons = [say("这是你现在能打出的最大一组，一次卸掉 " + now.size + " 张。", "This is the biggest set you can play right now, shedding " + now.size + " cards at once.")];
      if (beaten.length) {
        reasons.push(say("打出去会压掉 " + beaten.map((entry) => nameOf(entry.owner) + " 的 " + entry.value).join("、") + "，他们的牌会翻面回到手里。",
          "It beats " + beaten.map((entry) => nameOf(entry.owner) + "'s " + entry.value).join(", ") + ", so those cards flip back into their hands."));
      }
      add(say("打出 " + now.size + " 张 " + now.value, "Play " + now.size + " cards of " + now.value), reasons);
    }

    if (rotated && (!now || rotated.size > now.size)) {
      add(say("先旋转手牌", "Rotate your hand first"),
        [say("翻过来之后能打出 " + rotated.size + " 张 " + rotated.value + "，比现在多。", "After the flip you can play " + rotated.size + " cards of " + rotated.value + ", which is more than now.")]);
    }

    (view.legal_takes || []).forEach((take) => {
      const entry = table.find((row) => row.owner === take.target_player && row.area === take.area);
      if (!entry) return;
      const grown = hand.concat(flipped(entry.cards || []));
      const after = bestPlay(grown, max);
      if (after && (!now || after.size > now.size)) {
        add(say("拿走 " + nameOf(take.target_player) + " 的 " + take.value + " 牌组", "Take " + nameOf(take.target_player) + "'s set of " + take.value),
          [say("拿回来会翻面，之后能打出 " + after.size + " 张 " + after.value + "。", "The cards flip when you take them, and afterwards you can play " + after.size + " cards of " + after.value + ".")]);
      }
    });

    if (!now && (view.legal_adds || []).length) {
      const target = view.legal_adds[0];
      add(say("把一张 " + target.value + " 加到 " + nameOf(target.target_player) + " 的牌组上", "Add one of your " + target.value + " cards to " + nameOf(target.target_player) + "'s set"),
        [say("这张牌自己打不出去，加过去能让对方的牌组变大。", "You cannot play that card yourself, and adding it makes their set bigger.")]);
    }

    if (!now && !rotated) {
      add(say("把用不上的牌加到对手的牌组，或者旋转手牌", "Add a spare card to an opponent's set, or rotate your hand"),
        [say("这两步都能改变你手里的可用点数。", "Both moves change the values you can use.")]);
    }

    if (me && view.target_tokens) {
      model.notes.push(say("你有 " + me.tokens + " / " + view.target_tokens + " 枚字母标记。", "You hold " + me.tokens + " of " + view.target_tokens + " letter tokens."));
    }
    model.notes.push(say("从桌面回到手里的牌都会翻面。", "Any card that comes back from the table flips over."));
    if (!model.items.length) {
      add(say("挑一个合法行动", "Pick a legal action"), [say("现在没有更好的建议。", "There is no better suggestion right now.")]);
    }
    return model;
  };
})();
