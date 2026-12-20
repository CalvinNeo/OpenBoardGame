/* R-Eco hint model.
 *
 * window.getREcoHints(view, language) -> { summary, items: [{ priority, title, reasons }], notes }
 * `language` is "zh" or "en". The table UI renders the result inside the shared
 * Hint dialog, so the advice always matches the current position.
 */
(() => {
  "use strict";

  function materialOf(view, id) {
    return ((view && view.materials) || []).find((item) => item.id === id)
      || { id, name_en: id, name_zh: id, emoji: "" };
  }

  function factoryOf(view, id) {
    return ((view && view.factories) || []).find((item) => item.material === id)
      || { recycle_icons: 0, dump: [], rewards: [] };
  }

  function groupHand(hand) {
    const groups = {};
    (hand || []).forEach((card) => {
      if (!groups[card.material]) groups[card.material] = { material: card.material, icons: 0, cards: [] };
      groups[card.material].icons += card.icons;
      groups[card.material].cards.push(card);
    });
    return Object.values(groups);
  }

  // Fewest cards that reach `need` icons: spend double-icon cards first.
  function minimalCards(cards, need) {
    const sorted = (cards || []).slice().sort((a, b) => b.icons - a.icons);
    const picked = [];
    let icons = 0;
    sorted.forEach((card) => {
      if (icons >= need) return;
      picked.push(card);
      icons += card.icons;
    });
    return { cards: picked, icons };
  }

  function fmt(value) {
    return value > 0 ? "+" + value : String(value).replace("-", "−");
  }

  function ordinal(value, en) {
    if (!en) return String(value);
    const mod100 = value % 100;
    if (mod100 >= 11 && mod100 <= 13) return value + "th";
    if (value % 10 === 1) return value + "st";
    if (value % 10 === 2) return value + "nd";
    if (value % 10 === 3) return value + "rd";
    return value + "th";
  }

  window.getREcoHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 里准备并按 Start", "Get ready in Room Control and press Start"),
        [say("开局后每回合把同一种材料的牌出到对应工厂。", "Each turn you deliver cards of one material to its factory.")]);
      return model;
    }

    const actions = view.legal_actions || [];
    const has = (type) => actions.some((action) => action.type === type);
    const nameOf = (id) => ((view.players || []).find((player) => player.player_id === id) || {}).name || say("其他玩家", "another player");
    const matName = (id) => {
      const material = materialOf(view, id);
      return en ? material.name_en : material.name_zh;
    };

    if (view.game_over) {
      model.summary = say("这一局结束了。", "The game is over.");
      if (has("confirm_end")) {
        add(say("核对计分后按 Confirm result", "Check the scoring, then press Confirm result"),
          [say("所有人确认后才会出现 Play Again。", "Play Again appears only after everyone has confirmed.")]);
      } else {
        add(say("等其他人确认结果", "Wait for the others to confirm"),
          [say("终局面板列出了每个人每种材料的得分、非法倾倒和清洁奖励。",
            "The final panel lists every player's reward sets, illegal dumps and clean bonus.")]);
      }
      return model;
    }

    const hand = view.your_hand || [];
    const limit = view.hand_limit || 5;
    const threshold = view.recycle_threshold || 4;
    const me = (view.players || []).find((player) => player.player_id === view.you) || { rewards: {}, illegal_count: 0 };

    if (view.current_turn !== view.you || !actions.length) {
      const name = nameOf(view.current_turn);
      model.summary = say("现在轮到 " + name + "。", "It is " + name + "'s turn.");
      add(say("盯住各工厂回收区的图标数", "Watch the recycle icons at each factory"), [
        say("回收区里已有的图标越多，下一个人越容易凑满 " + threshold + " 个并拿走奖励牌。",
          "The more icons already sit in a recycle area, the easier it is for the next player to reach " + threshold + " and take the reward."),
      ]);
      model.notes.push(say("同一种奖励牌要 2 张以上才计分。", "A reward set only scores once you hold at least 2 cards of that material."));
      return model;
    }

    if (view.phase === "discard" && view.pending) {
      const need = view.pending.discard_count;
      model.summary = say("手牌超过 " + limit + " 张，必须盖着扔掉 " + need + " 张，每张扣 1 分。",
        "Your hand is over " + limit + " cards. Dump " + need + " card(s) face down for −1 each.");
      const groups = groupHand(hand).sort((a, b) => a.icons - b.icons);
      const weakest = groups[0];
      if (weakest) {
        const factory = factoryOf(view, weakest.material);
        add(say("先扔「" + matName(weakest.material) + "」里最零散的牌", "Dump your loosest " + matName(weakest.material) + " cards"), [
          say("你手里这种材料只有 " + weakest.icons + " 个图标，回收区已有 " + factory.recycle_icons + " 个，最难凑满 " + threshold + " 个。",
            "You hold only " + weakest.icons + " icon(s) of it and the recycle area has " + factory.recycle_icons + ", so it is the hardest to complete."),
          say("带 ×2 的牌尽量留着，它一张顶两张。", "Keep ×2 cards when you can, since each one counts as two icons."),
        ]);
      }
      add(say("留下最接近凑满的一种材料", "Keep the material closest to completing"), [
        say("下一步把留下的牌出到对应工厂，才有机会再拿奖励牌。",
          "Delivering the cards you keep next turn gives you another shot at a reward card."),
      ]);
      model.notes.push(say("非法倾倒除了每张扣 1 分，还会失去清洁奖励。",
        "Illegal dumps cost 1 point each and also lose the clean collector bonus."));
      return model;
    }

    if (has("pass")) {
      model.summary = say("你手里没有牌可以出。", "You have no cards to deliver.");
      add(say("按 Pass 跳过这一回合", "Press Pass to skip this turn"), [
        say("空手时没有别的合法行动。", "An empty hand leaves no other legal move."),
      ]);
      return model;
    }

    const options = groupHand(hand).map((group) => {
      const factory = factoryOf(view, group.material);
      const existing = factory.recycle_icons || 0;
      const need = Math.max(1, threshold - existing);
      const completes = group.icons >= need;
      const pick = completes ? minimalCards(group.cards, need) : { cards: group.cards, icons: group.icons };
      const reached = existing + pick.icons;
      const rewards = factory.rewards || [];
      const reward = completes && rewards.length ? rewards[0] : null;
      const mine = (me.rewards && me.rewards[group.material]) || [];
      const collect = (factory.dump || []).length;
      const handAfter = hand.length - pick.cards.length + collect;
      const overflow = Math.max(0, handAfter - limit);
      let score = 0;
      if (completes) {
        score += 10;
        if (reward !== null) {
          score += 4;
          if (mine.length >= 1) score += 4;
          if (reward > 0) score += reward;
          if (reward < 0 && mine.length === 0) score -= 6;
        }
        if (rewards.length === 1) score += 2;
      } else {
        score += 1 + Math.min(reached, threshold - 1);
      }
      score -= overflow * 3;
      if (!collect) score += 1;
      return { group, factory, existing, completes, pick, reached, reward, mine, collect, handAfter, overflow, score, rewardsLeft: rewards.length };
    }).sort((a, b) => b.score - a.score);

    model.summary = say("轮到你了，手里 " + hand.length + " / " + limit + " 张牌。",
      "Your turn. You hold " + hand.length + " of " + limit + " cards.");

    const best = options[0];
    if (best) {
      const name = matName(best.group.material);
      const reasons = [];
      let title;
      if (best.completes) {
        title = best.reward === null
          ? say("把「" + name + "」回收区凑满", "Complete the " + name + " recycle")
          : say("凑满「" + name + "」回收区，拿 " + fmt(best.reward) + " 奖励牌",
            "Complete the " + name + " recycle and take the " + fmt(best.reward) + " reward");
        reasons.push(say("出 " + best.pick.cards.length + " 张牌加 " + best.pick.icons + " 个图标，加上回收区已有的 " + best.existing + " 个，正好达到 " + threshold + " 个。",
          "Play " + best.pick.cards.length + " card(s) for " + best.pick.icons + " icon(s). With the " + best.existing + " already there, that reaches " + threshold + "."));
        if (best.reward !== null && best.mine.length >= 1) {
          reasons.push(say("这会成为你的第 " + ordinal(best.mine.length + 1, false) + " 张「" + name + "」奖励牌，凑够 2 张后这一组开始计分。",
            "This becomes your " + ordinal(best.mine.length + 1, true) + " " + name + " reward card, so that set starts to score."));
        } else if (best.reward !== null && best.reward <= 0) {
          reasons.push(say("这张是 " + fmt(best.reward) + "，单张不计分也不扣分，只算这一组的一张牌。",
            "That card is " + fmt(best.reward) + ". It neither scores nor costs points on its own, it only counts toward the set."));
        } else if (best.reward !== null) {
          reasons.push(say("单张奖励牌不计分，但它是这一组的第一张。", "A single reward card scores nothing, but it opens the set."));
        }
        if (best.rewardsLeft === 1) {
          reasons.push(say("这座工厂的奖励堆只剩这 1 张，拿走它就会触发终局。",
            "This is the last card of the stack, so taking it ends the game."));
        }
      } else {
        title = say("把「" + name + "」铺到 " + best.reached + " / " + threshold + " 个图标",
          "Build " + name + " to " + best.reached + " / " + threshold + " icons");
        reasons.push(say("这一步还差一点，但下一次出同种材料就能凑满。",
          "This does not complete it yet, but another delivery of the same material will."));
        reasons.push(say("回收区会留下 " + best.reached + " 个图标，倾倒站随之补 " + (best.reached + 1) + " 张牌，下一个人会全部收走。",
          best.reached + " icon(s) stay in the recycle area, so the dump site refills with " + (best.reached + 1) + " cards that the next player collects."));
      }
      if (best.overflow) {
        reasons.push(say("注意：收走倾倒站的 " + best.collect + " 张后手牌会到 " + best.handAfter + " 张，要扔掉 " + best.overflow + " 张，扣 " + best.overflow + " 分。",
          "Careful: after collecting " + best.collect + " card(s) your hand reaches " + best.handAfter + ", so you must dump " + best.overflow + " for −" + best.overflow + "."));
      } else {
        reasons.push(say("收走倾倒站的 " + best.collect + " 张后手牌是 " + best.handAfter + " / " + limit + "，不会超上限。",
          "After collecting " + best.collect + " card(s) your hand is " + best.handAfter + " / " + limit + ", so nothing has to be dumped."));
      }
      add(title, reasons);
    }

    const second = options[1];
    if (second) {
      const name = matName(second.group.material);
      add(second.completes
        ? say("备选：凑满「" + name + "」", "Alternative: complete " + name)
        : say("备选：把「" + name + "」铺到 " + second.reached + " / " + threshold,
          "Alternative: build " + name + " to " + second.reached + " / " + threshold),
      [second.overflow
        ? say("这条路会超手牌上限，要扔 " + second.overflow + " 张。", "This line overflows your hand and forces " + second.overflow + " dump(s).")
        : say("这条路不会超手牌上限。", "This line keeps your hand within the limit.")]);
    }

    if (options.length && options.every((option) => option.overflow)) {
      const fewest = options.slice().sort((a, b) => a.overflow - b.overflow)[0];
      add(say("每条路都会超上限，选扔得最少的一条", "Every line overflows, so pick the one with the fewest dumps"), [
        say("「" + matName(fewest.group.material) + "」这条路只扔 " + fewest.overflow + " 张。",
          "The " + matName(fewest.group.material) + " line dumps only " + fewest.overflow + " card(s)."),
      ]);
    }

    model.notes.push(say("同一种奖励牌要 2 张以上才计分。", "A reward set only scores once you hold at least 2 cards of that material."));
    const ending = (view.factories || []).filter((factory) => (factory.rewards || []).length === 1);
    if (ending.length) {
      model.notes.push(say("「" + matName(ending[0].material) + "」的奖励堆只剩 1 张，谁拿走它谁就触发终局。",
        "The " + matName(ending[0].material) + " stack has 1 card left. Whoever takes it ends the game."));
    }
    model.notes.push(say("非法倾倒每张扣 1 分，还会失去清洁奖励。",
      "Illegal dumps cost 1 point each and lose the clean collector bonus."));
    if (!model.items.length) {
      add(say("挑一种材料出牌", "Pick one material to deliver"),
        [say("现在没有更好的建议。", "There is no better suggestion right now.")]);
    }
    return model;
  };
})();
