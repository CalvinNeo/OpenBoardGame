/* Everdell (仙境幽谷) — hint ranking.
 * Reads only what the viewer may see: the public valley and Meadow, the
 * viewer's own hand, city and resources. It never sends an action; the
 * "Show me" button only highlights the element to look at.
 */
(function (root) {
  "use strict";

  const RES = ["twig", "resin", "pebble", "berry"];
  const RES_ICON = { twig: "🌿", resin: "🔶", pebble: "⚪", berry: "🍇" };
  const RES_WEIGHT = { twig: 1.0, resin: 1.6, pebble: 2.6, berry: 1.2 };
  const CARD_WEIGHT = 1.2;
  const POINT_WEIGHT = 1.6;
  const FOREST_BASE = {
    for_any2: 3.2,
    for_cards2_any: 4.0,
    for_discard_draw: 3.0,
    for_discard3_any: 2.6,
    for_copy_basic: 4.2,
    for_meadow_play: 3.4
  };

  function label(pair, lang) {
    if (!pair) return "";
    if (typeof pair === "string") return pair;
    return (lang === "zh" ? (pair.zh || pair.en) : (pair.en || pair.zh)) || "";
  }

  function mapById(list) {
    const out = {};
    (list || []).forEach((entry) => { if (entry && entry.id) out[entry.id] = entry; });
    return out;
  }

  function paymentValue(payment) {
    return RES.reduce((sum, res) => sum + RES_WEIGHT[res] * Number((payment || {})[res] || 0), 0);
  }

  function paymentIcons(payment) {
    const parts = RES.filter((res) => payment && payment[res]).map((res) => RES_ICON[res] + (payment[res] > 1 ? payment[res] : ""));
    return parts.length ? parts.join(" ") : null;
  }

  function shorten(text, limit) {
    const value = String(text || "");
    return value.length > limit ? value.slice(0, limit - 1) + "…" : value;
  }

  function cardScore(card, option) {
    let score = Number(card.vp || 0) * POINT_WEIGHT + 3.5;
    if (card.type === "production") score += 2.2;
    else if (card.type === "destination") score += 2.6;
    else if (card.type === "prosperity") score += 1.4;
    else if (card.type === "governance") score += 1.0;
    else score += 0.8;
    score -= paymentValue(option.payment);
    if (option.discount) score += 1.5;
    return score;
  }

  function playReason(card, option, lang) {
    const zh = lang === "zh";
    const pay = paymentIcons(option.payment);
    const parts = [];
    if (zh) {
      parts.push((pay ? "花 " + pay : "不花钱") + "，得 " + card.vp + " 分");
      if (card.type === "production") parts.push("以后每次生产都有收益");
      else if (card.type === "destination") parts.push("多一个可以派工人的地方");
      else if (card.type === "prosperity") parts.push("终局按城市规模加分");
      if (option.discount) parts.push("用到了折扣");
    } else {
      parts.push((pay ? "pay " + pay : "free") + ", " + card.vp + " pts");
      if (card.type === "production") parts.push("pays off every Production");
      else if (card.type === "destination") parts.push("adds a place for workers");
      else if (card.type === "prosperity") parts.push("scores more as your city grows");
      if (option.discount) parts.push("uses a discount");
    }
    return parts.join(" · ") + (zh ? "。" : ".");
  }

  function visitAdvice(target, me, cards, locations, events, view, lang) {
    const zh = lang === "zh";
    if (!target) return null;
    if (target.kind === "location") {
      const loc = locations[target.id];
      if (!loc) return null;
      const gain = loc.gain || {};
      let score = 0;
      const gains = [];
      RES.forEach((res) => {
        if (gain[res]) {
          score += RES_WEIGHT[res] * gain[res];
          gains.push(RES_ICON[res] + gain[res]);
        }
      });
      if (gain.cards) { score += CARD_WEIGHT * gain.cards; gains.push("🃏" + gain.cards); }
      if (gain.points) { score += POINT_WEIGHT * gain.points; gains.push("⭐" + gain.points); }
      let reason;
      if (loc.group === "journey") {
        const vp = Number((view.static.journey_vp || {})[target.id] || 0);
        score = vp * 0.9 - vp * 0.3 + (me.hand_count - vp >= 3 ? 1 : 0);
        reason = zh ? "弃 " + vp + " 张手牌，换终局 " + vp + " 分" : "discard " + vp + " cards for " + vp + " end-game points";
      } else if (loc.group === "haven") {
        score = me.hand_count >= 4 ? 2.4 : 0.4;
        reason = zh ? "每弃 2 张手牌换 1 个任意资源，手牌多时很值" : "1 of any resource per 2 cards discarded, best with a full hand";
      } else if (!gains.length) {
        score = FOREST_BASE[loc.id] || 3;
        if (loc.id === "for_discard_draw" || loc.id === "for_discard3_any") score = me.hand_count >= 3 ? score : 0.8;
        reason = shorten(label(loc.text, lang), 64);
      } else {
        reason = (zh ? "拿到 " : "gain ") + gains.join(" ");
      }
      return {
        score,
        title: zh ? "派工人去 " + loc.name.zh : "Place a worker on " + loc.name.en,
        reason: reason + (zh ? "。" : "."),
        focus: "loc:" + target.id
      };
    }
    if (target.kind === "event") {
      const ev = events[target.id];
      if (!ev) return null;
      const score = (Number(ev.vp || 0) * POINT_WEIGHT) + 3.2;
      const reason = Number(ev.vp || 0) > 0
        ? (zh ? "终局 " + ev.vp + " 分。" + shorten(ev.text.zh, 44) : ev.vp + " points at the end. " + shorten(ev.text.en, 44))
        : shorten(label(ev.text, lang), 72);
      return {
        score,
        title: zh ? "达成事件 " + ev.name.zh : "Achieve the Event " + ev.name.en,
        reason,
        focus: "event:" + target.id
      };
    }
    const ownerId = target.owner || me.player_id;
    const owner = view.players.find((player) => player.player_id === ownerId);
    const slot = owner && (owner.city || []).find((entry) => String(entry.uid) === String(target.id));
    const card = slot && cards[slot.cards[0]];
    if (!card) return null;
    const mine = ownerId === me.player_id;
    return {
      score: mine ? 3.2 : 2.2,
      title: zh ? "派工人去 " + card.name.zh + (mine ? "" : "（" + owner.name + "）") : "Visit " + card.name.en + (mine ? "" : " (" + owner.name + ")"),
      reason: shorten(label(card.text, lang), 64) + (zh ? "。" : "."),
      focus: "dest:" + ownerId + ":" + target.id
    };
  }

  function pendingAdvice(pending, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const items = [];
    const push = (title, reason) => items.push({ title, reason, focus: null });
    if (pending.kind === "resources") {
      if (pending.to_spend) {
        push(tr("给出你最不缺的资源", "Give what you need least"),
          tr("先给树枝和浆果，它们最容易再拿到。", "Give twigs and berries first, they are the easiest to replace."));
      } else {
        push(tr("拿你下一张牌缺的资源", "Take what your next card needs"),
          tr("看草地和手牌里最便宜的那张牌还差什么，先补齐。", "Check the cheapest card in your hand or the Meadow and cover its missing cost."));
      }
    } else if (pending.kind === "cards") {
      if (pending.source === "hand") {
        push(tr("弃掉最不可能打出的牌", "Discard the cards you are least likely to play"),
          tr("留下能和城市里建造物配对的小动物，以及现在付得起的牌。", "Keep Critters that pair with Constructions already in your city, plus cards you can afford."));
      } else if (pending.source === "city") {
        push(tr("弃掉分数低、以后用不上的牌", "Discard low-value cards you no longer need"),
          tr("先确认它不会拆掉你正在追的事件条件。", "Make sure it does not break an Event you are chasing."));
      } else {
        push(tr("拿打得起、分数高的牌", "Take cards you can afford with good points"),
          tr("手牌上限 8 张，别拿太多付不起的牌。", "The hand limit is 8, so avoid taking cards you cannot pay for."));
      }
    } else if (pending.kind === "play") {
      push(tr("优先打分数高或马上有收益的牌", "Play the card with the most points or an immediate payoff"),
        tr("这是效果给你的出牌机会，不占用你这一回合的行动。", "This play comes from the effect, so it does not use your turn action."));
    } else if (pending.kind === "option") {
      push(tr("按你最缺的资源来选", "Pick by what you lack most"),
        tr("看草地和手牌里最想打出的那张牌需要什么。", "Look at the card you most want to play and what it costs."));
    } else if (pending.kind === "player") {
      push(tr("选分数领先的对手", "Pick the opponent who is ahead"),
        tr("把资源和牌给领先的人通常最有利。", "Giving resources or cards to the leader is usually best."));
    } else if (pending.kind === "location") {
      push(tr("选现在收益最高的地点", "Pick the location that pays best right now"),
        tr("优先拿能让你立刻打出牌的资源。", "Take the resources that let you play a card now."));
    } else if (pending.kind === "production") {
      push(tr("选马上能兑现的生产牌", "Pick the Production card that pays off now"),
        tr("优先选能帮你这回合打出牌的。", "Choose the one that helps you play a card this turn."));
    } else if (pending.kind === "worker") {
      push(tr("选放在低收益地点上的工人", "Pick a worker on a low-value location"),
        tr("移动或收回它，比动高收益地点上的工人更划算。", "Moving or recalling it costs you less than taking a worker off a strong location."));
    } else if (pending.kind === "target") {
      push(tr("把工人放到收益最高的地方", "Send the worker where it pays most"),
        tr("独占地点和森林地点通常比基础地点更值钱。", "Exclusive and Forest locations are usually worth more than basic ones."));
    }
    return items;
  }

  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const item = (title, reason, focus = null, score = 0) => ({ title, reason, focus, score });
    const caveat = tr("提示只读公开信息和你的手牌，不会替你落子。", "Hints read public information and your own hand only. They never act for you.");
    const result = (summary, items) => ({ summary, items, caveat });

    if (!view || !Array.isArray(view.players)) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("所有人准备后点 Start 就会开始。", "The game begins once everyone is ready and Start is pressed."))
      ]);
    }
    const me = view.players.find((player) => player.player_id === view.you);
    if (!me) {
      return result(tr("你在观战。", "You are spectating."), [
        item(tr("看河谷和草地", "Watch the valley and the Meadow"),
          tr("观战时没有你能执行的行动。", "There is nothing for you to do while spectating."))
      ]);
    }
    if (view.game_over) {
      return result(tr("这一局结束了。", "This game is over."), [
        item(tr("看终局得分表", "Read the final score table"),
          tr("确认结果后可以在 Room Control 开始新一局。", "Once confirmed, start a new game from Room Control."))
      ]);
    }
    if (view.phase === "final_review") {
      const confirmed = (view.ready || []).includes(view.you);
      return result(tr("终局得分已经算好。", "The final scores are in."), [
        item(confirmed ? tr("等其他人确认", "Wait for the others to confirm") : tr("核对每一项得分，然后确认", "Check each scoring line, then confirm"),
          tr("所有人确认后才能开始新一局。", "Everyone must confirm before a new game can start."),
          null, 10)
      ]);
    }
    const stat = view.static || {};
    const cards = mapById(stat.cards);
    const locations = mapById(stat.locations);
    const events = mapById(stat.events);
    const pending = view.pending;
    if (pending) {
      const who = (view.players.find((player) => player.player_id === pending.player) || {}).name || "";
      if (!pending.for_you) {
        return result(tr(who + " 正在做选择。", who + " is making a choice."), [
          item(tr("先看草地和河谷", "Check the Meadow and the valley"),
            tr("趁等待想想下一手要打什么牌、工人去哪。", "Use the wait to plan your next card and worker placement."))
        ]);
      }
      const advice = pendingAdvice(pending, lang);
      advice.push(item(tr("拿不准时可以收起窗口", "Dock the window if you are unsure"),
        tr("点「收起」去看牌桌，再点「展开」回来确认。", "Press Dock to inspect the table, then Expand to confirm.")));
      return result(tr("先完成眼前的选择：" + label(pending.title, lang), "Finish this choice first: " + label(pending.title, lang)), advice);
    }
    if (view.current !== view.you) {
      const who = (view.players.find((player) => player.player_id === view.current) || {}).name || "";
      return result(tr("等待 " + who + " 行动。", "Waiting for " + who + "."), [
        item(tr("先看草地里有没有想打的牌", "Look for a Meadow card you want"),
          tr("记下它的费用，轮到你就知道工人该去哪拿资源。", "Note its cost so you know where to send a worker when it is your turn.")),
        item(tr("检查事件条件", "Check the Events"),
          tr("基础事件只要凑够某一类型的牌。", "Basic Events only need enough cards of one type."))
      ]);
    }

    const options = [];
    const addPlay = (row, index, source) => {
      if (!row || !row.playable || !row.options || !row.options.length) return;
      const card = cards[row.card];
      if (!card) return;
      const best = row.options.slice().sort((a, b) => paymentValue(a.payment) - paymentValue(b.payment))[0];
      const where = source === "meadow" ? tr("（草地）", " (Meadow)") : tr("（手牌）", " (hand)");
      options.push({
        score: cardScore(card, best),
        title: tr("打出 " + card.name.zh, "Play " + card.name.en) + where,
        reason: playReason(card, best, lang),
        focus: source + ":" + index
      });
    };
    (view.hand_info || []).forEach((row, index) => addPlay(row, index, "hand"));
    (view.meadow_info || []).forEach((row, index) => addPlay(row, index, "meadow"));
    (view.visits || []).forEach((visit) => {
      if (!visit || !visit.ok) return;
      const entry = visitAdvice(visit.target, me, cards, locations, events, view, lang);
      if (entry) options.push(entry);
    });
    const legal = view.legal_actions || [];
    if (legal.includes("prepare")) {
      options.push({
        score: 1.5,
        title: tr("准备换季", "Prepare for Season"),
        reason: tr("本季工人已经用完。换季会收回工人，给你新工人和季节奖励。", "Every worker is placed. Preparing brings them back with new workers and the season bonus."),
        focus: null
      });
    }
    if (legal.includes("finish")) {
      options.push({
        score: 0.2,
        title: tr("结束本局", "Finish the game"),
        reason: tr("秋季可以随时结束。确认没有更值得做的事再点。", "You may finish any time in Autumn. Make sure nothing better is left first."),
        focus: null
      });
    }
    options.sort((a, b) => b.score - a.score);
    const summary = zh
      ? "你有 " + me.workers_available + " 个可用工人、" + me.hand_count + " 张手牌，城市 " + me.spaces + "/" + (stat.city_limit || 15) + " 格，当前 " + me.score_now + " 分。"
      : "You have " + me.workers_available + " workers available, " + me.hand_count + " cards in hand, " + me.spaces + "/" + (stat.city_limit || 15) + " city spaces and " + me.score_now + " points.";
    if (!options.length) {
      return result(summary, [
        item(tr("现在没有明显的好棋", "No obvious move right now"),
          tr("看看河谷、草地和手牌，选一个最接近你目标的动作。", "Look at the valley, the Meadow and your hand, and pick the move closest to your plan."))
      ]);
    }
    return result(summary, options.slice(0, 3));
  }

  root.everdellHintTools = { build };
})(typeof window !== "undefined" ? window : globalThis);
