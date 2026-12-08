(function (root) {
  "use strict";

  const HOOK_VALUE = { anchor: 1.2, cannon: 1.0, chest: 0.3, hook: 0.2, key: 0.3, kraken: -2.0, map: 0.3, mermaid: 0.0, oracle: 0.8, sword: 1.5 };
  // [zh, en] — one short clause saying what the hooked card does for you.
  const HOOK_NOTE = {
    anchor: ["它能保住甲板区的牌。", "It protects the Play Area."],
    cannon: ["可以再打一次对手。", "You can hit an opponent again."],
    chest: ["和钥匙一起收牌有额外补牌。", "With a Key it adds bonus cards."],
    hook: ["可以再接一个钩子。", "It chains into another Hook."],
    key: ["和宝箱一起收牌有额外补牌。", "With a Chest it adds bonus cards."],
    kraken: ["必须再进两张牌。", "It forces two more cards."],
    map: ["会翻开三张弃牌。", "It reveals three discard cards."],
    mermaid: ["直接回到收藏区。", "It just returns to your Bank."],
    oracle: ["可以再看一次下一张。", "You see the next card again."],
    sword: ["再夺一张对手的牌。", "It steals another opponent card."]
  };

  function suitsOf(view) { return (view && view.catalog && view.catalog.suits) || []; }

  function cardOf(view, id) {
    const suit = suitsOf(view)[Math.floor(id / 6)];
    if (!suit) return { id, suit: "?", value: 0, name: "?", zh: "?" };
    return { id, suit: suit.id, value: suit.values[id % 6], name: suit.name, zh: suit.name_zh || suit.name };
  }

  function allCards(view) {
    const total = suitsOf(view).length * 6;
    const cards = [];
    for (let id = 0; id < total; id += 1) cards.push(cardOf(view, id));
    return cards;
  }

  function knownIds(view) {
    const ids = [];
    (view.discard || []).forEach((id) => ids.push(id));
    (view.river || []).forEach((entry) => ids.push(entry.card));
    (view.map_options || []).forEach((id) => ids.push(id));
    (view.players || []).forEach((player) => {
      Object.values(player.bank || {}).forEach((stack) => stack.forEach((id) => ids.push(id)));
    });
    return new Set(ids);
  }

  function deckCards(view) {
    const known = knownIds(view);
    return allCards(view).filter((card) => !known.has(card.id));
  }

  function topValue(view, bank, suit) {
    const stack = (bank || {})[suit];
    return stack && stack.length ? cardOf(view, stack[0]).value : 0;
  }

  function gainOf(view, bank, card) {
    return Math.max(0, card.value - topValue(view, bank, card.suit));
  }

  function riverCards(view) {
    return (view.river || []).map((entry) => Object.assign(cardOf(view, entry.card), { protected: !!entry.protected }));
  }

  function riverGain(view, bank, onlyProtected) {
    return riverCards(view)
      .filter((card) => !onlyProtected || card.protected)
      .reduce((total, card) => total + gainOf(view, bank, card), 0);
  }

  function stackLoss(view, bank, suit) {
    const stack = (bank || {})[suit] || [];
    if (!stack.length) return 0;
    const next = stack.length > 1 ? cardOf(view, stack[1]).value : 0;
    return cardOf(view, stack[0]).value - next;
  }

  function nameOf(view, playerId) {
    const player = (view.players || []).find((entry) => entry.player_id === playerId);
    return player ? player.name : "another player";
  }

  function pct(value) { return Math.round(value * 100); }

  function rank(items) { return items.sort((left, right) => right.score - left.score); }

  // lang is "zh" or "en"; English stays the default so existing callers keep working.
  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const cardText = (card) => (zh ? card.zh : card.name) + " " + card.value;
    const caveat = tr(
      "提示只用公开信息和你的水晶球，不会替你行动。",
      "Hints use only public information and your own Oracle peek. They never act for you."
    );
    const result = (summary, items) => ({ summary, items, caveat });
    const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });
    const advice = (summary, items) => result(summary, rank(items));
    const bustNote = tr("花色已在甲板区，会爆炸。", "It repeats a suit in the Play Area, so it busts.");

    function decideAdvice(me, legal) {
      const river = riverCards(view);
      const suits = new Set(river.map((card) => card.suit));
      const deck = deckCards(view);
      const bust = deck.filter((card) => suits.has(card.suit));
      const safe = deck.filter((card) => !suits.has(card.suit));
      const bustChance = deck.length ? bust.length / deck.length : 1;
      const gainNow = riverGain(view, me.bank, false);
      const protectedGain = riverGain(view, me.bank, true);
      const expected = safe.length ? safe.reduce((total, card) => total + gainOf(view, me.bank, card), 0) / safe.length : 0;
      const kraken = view.kraken_needed || 0;
      const items = [];
      if (legal.includes("bank")) {
        items.push(item(
          tr("现在收牌，+" + gainNow + " 分", "Bank now for +" + gainNow),
          protectedGain
            ? tr("安全，船锚已保住 " + protectedGain + " 分。", "Safe. The Anchor already protects " + protectedGain + " of that.")
            : tr("安全，甲板区的牌不会丢。", "Safe. Nothing in the Play Area can be lost."),
          { type: "bank" }, gainNow));
      }
      if (legal.includes("draw")) {
        const value = (1 - bustChance) * (gainNow + expected) + bustChance * protectedGain;
        const reason = tr("下一张有 " + pct(bustChance) + "% 的概率爆炸。", "The next flip busts " + pct(bustChance) + "% of the time.")
          + (kraken ? tr("海怪还要求再进 " + kraken + " 张牌。", " The Kraken still forces " + kraken + " more card(s).") : "");
        items.push(item(tr("再翻一张", "Flip another card"), reason, { type: "draw" }, value));
      }
      if (!items.length) return result(tr("现在没有可做的决定。", "No decision is available."), []);
      const best = items.slice().sort((left, right) => right.score - left.score)[0];
      const summary = best.action.type === "bank"
        ? tr("现在收牌更稳妥。", "Banking now is the safer line.")
        : tr("再翻一张更划算。", "Flipping is the better line.");
      return advice(summary, items);
    }

    function oracleAdvice(me, legal) {
      if (view.oracle_card == null) {
        return result(tr("等待水晶球的决定。", "Waiting for the Oracle decision."),
          [item(tr("查看下一张牌", "Oracle peek"),
            tr("只有偷看过的人决定是打出还是收牌。", "Only the player who peeked decides whether to play the card or bank."))]);
      }
      const card = cardOf(view, view.oracle_card);
      const suits = new Set(riverCards(view).map((entry) => entry.suit));
      const gain = gainOf(view, me.bank, card);
      const items = [];
      if (suits.has(card.suit)) {
        if (legal.includes("oracle_bank")) {
          items.push(item(tr("改为收牌", "Bank instead"),
            tr(cardText(card) + " 的花色已在甲板区，打出就爆炸。", cardText(card) + " repeats a suit already in the Play Area, so playing it busts."),
            { type: "oracle_bank" }, 100));
        }
        items.push(item(tr("打出 " + cardText(card), "Play " + cardText(card)),
          tr("会爆炸，甲板区全部沉没。", "It busts the turn and the Play Area sinks."),
          { type: "oracle_play" }, -100));
      } else {
        const forced = ["hook", "sword", "map", "kraken"].includes(card.suit);
        items.push(item(tr("打出 " + cardText(card), "Play " + cardText(card)),
          tr("安全，约加 " + gain + " 分，之后可以收牌。", "Safe. It adds about " + gain + " and you may bank right after.")
            + (forced ? tr("它的花色能力会先结算。", " Its Suit Ability still resolves first.") : ""),
          { type: "oracle_play" }, 100 + gain));
        if (legal.includes("oracle_bank")) {
          items.push(item(tr("改为收牌", "Bank instead"),
            tr("白白少拿约 " + gain + " 分。", "You give up about " + gain + " points for nothing."),
            { type: "oracle_bank" }, gain));
        }
      }
      return advice(items[0].action.type === "oracle_play" && items[0].score > 0
        ? tr("这张牌安全，打出它。", "The peeked card is safe, so play it.")
        : tr("这张牌会爆炸，改为收牌。", "The peeked card would bust you, so bank."), items);
    }

    function mapAdvice(me) {
      const suits = new Set(riverCards(view).map((entry) => entry.suit));
      const items = (view.options.cards || []).map((id) => {
        const card = cardOf(view, id);
        const safe = !suits.has(card.suit);
        const gain = gainOf(view, me.bank, card);
        return item(tr("打出 " + cardText(card), "Play " + cardText(card)),
          safe ? tr("安全，约值 " + gain + " 分。", "Safe and worth about " + gain + ".") : bustNote,
          { type: "map_pick", card: id }, safe ? 100 + gain : -100 - card.value);
      });
      if (!items.length) return result(tr("没有可选的藏宝图牌。", "No Map card is available."), []);
      return advice(items[0].score > 0
        ? tr("选一张不会爆炸的牌。", "Pick a card that keeps the turn alive.")
        : tr("三张都会爆炸，选代价最小的。", "Every revealed card busts you, so lose the cheapest one."), items);
    }

    function hookAdvice(me) {
      const suits = new Set(riverCards(view).map((entry) => entry.suit));
      const items = (view.options.suits || []).map((suit) => {
        const stack = me.bank[suit] || [];
        const card = cardOf(view, stack[0]);
        const safe = !suits.has(suit);
        const note = HOOK_NOTE[suit];
        return item(tr("用钩子打出 " + cardText(card), "Hook " + cardText(card)),
          safe ? (note ? tr(note[0], note[1]) : tr("它回到你的收藏区。", "It returns to your Bank.")) : bustNote,
          { type: "hook_pick", suit }, safe ? 100 + (HOOK_VALUE[suit] || 0) : -100 - card.value);
      });
      if (!items.length) return result(tr("没有可用的钩子目标。", "No Hook target is available."), []);
      return advice(tr("钩子必须用，选最有利的一叠。", "A Hook is mandatory, so choose the stack that helps most."), items);
    }

    function swordAdvice(me) {
      const suits = new Set(riverCards(view).map((entry) => entry.suit));
      const items = (view.options.targets || []).map((target) => {
        const rival = view.players.find((player) => player.player_id === target.target);
        const card = cardOf(view, rival.bank[target.suit][0]);
        const safe = !suits.has(target.suit);
        const gain = gainOf(view, me.bank, card);
        const loss = stackLoss(view, rival.bank, target.suit);
        return item(tr("夺取 " + rival.name + " 的 " + cardText(card), "Steal " + cardText(card) + " from " + rival.name),
          safe
            ? tr("安全，你约加 " + gain + " 分，" + rival.name + " 少 " + loss + " 分。",
              "Safe. It adds about " + gain + " to your Bank and costs " + rival.name + " " + loss + ".")
            : bustNote,
          { type: "sword_pick", target: target.target, suit: target.suit }, safe ? 100 + gain + loss * 0.5 : -100 - card.value);
      });
      if (!items.length) return result(tr("没有可用的利剑目标。", "No Sword target is available."), []);
      return advice(tr("利剑必须用，选最划算的一张。", "A Sword is mandatory, so take the card that pays best."), items);
    }

    function cannonAdvice() {
      const rivals = view.players.filter((player) => player.player_id !== view.you);
      const best = rivals.reduce((top, player) => Math.max(top, player.score), -1);
      const items = (view.options.targets || []).map((target) => {
        const rival = view.players.find((player) => player.player_id === target.target);
        const card = cardOf(view, rival.bank[target.suit][0]);
        const loss = stackLoss(view, rival.bank, target.suit);
        const leader = rival.score === best;
        return item(tr("弃置 " + rival.name + " 的 " + cardText(card), "Discard " + rival.name + "'s " + cardText(card)),
          tr(rival.name + " 少 " + loss + " 分" + (leader ? "，而且他领先。" : "。"),
            "Costs " + rival.name + " " + loss + " point(s)" + (leader ? " and they lead the table." : ".")),
          { type: "cannon_pick", target: target.target, suit: target.suit }, loss * (leader ? 0.6 : 0.25));
      });
      if (!items.length) return result(tr("没有可用的大炮目标。", "No Cannon target is available."), []);
      return advice(tr("大炮必须用，选对手损失最大的一叠。", "A Cannon is mandatory, so hit the stack that costs an opponent most."), items);
    }

    const options = context || {};
    if (!view) {
      return result(tr("游戏还没开始。", "The game has not started."),
        [item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("需要 2-4 名玩家。添加机器人或邀请好友，然后点击 Start。",
            "Dead Man's Draw needs 2-4 players. Add bots or invite friends, then use Start."))]);
    }
    const me = (view.players || []).find((player) => player.player_id === view.you);
    if (!me) {
      return result(tr("观战中，没有可执行的行动。", "Spectating - no actions are available."),
        [item(tr("看甲板区", "Watch the Play Area"),
          tr("收藏区和弃牌堆都是公开的，可以跟着数牌。",
            "Every Bank and the discard pile are public, so you can follow the count."))]);
    }
    if (view.game_over) {
      return result(tr("本局已结束。", "The game is over."),
        [item(tr("在 Room Control 里点 Play Again", "Play Again in Room Control"),
          tr("Room Control 会开放 Play Again。", "Room Control offers Play Again."))]);
    }
    if (view.bust_notice) {
      const notice = view.bust_notice;
      const buster = nameOf(view, notice.player);
      const reason = notice.acked
        ? tr("其他人确认后或三秒后关闭。", "It closes once everyone else acknowledges or three seconds pass.")
        : notice.is_buster
          ? tr("只有你确认后才会关闭。", "It closes only after you acknowledge it.")
          : tr("需要 " + buster + " 先确认。", buster + " must acknowledge first.");
      return result(notice.is_buster ? tr("请确认你的爆炸。", "Acknowledge your bust.") : tr("刚才有人爆炸了。", "A bust just happened."),
        [item(tr("确认这次爆炸", "Acknowledge the bust"), reason, notice.acked ? null : { type: "ack_bust" }, 1)]);
    }
    if (view.phase === "final_review") {
      const ready = (view.ready || []).includes(view.you);
      return result(ready ? tr("等待其他人确认。", "Waiting for the rest of the table to confirm.") : tr("查看最终得分并确认。", "Review the final scores and confirm."),
        [item(tr("确认最终得分", "Confirm the final scores"),
          tr("所有人都确认后才能 Play Again。", "Every player must confirm before Room Control allows Play Again."),
          ready ? null : { type: "confirm_end" }, 1)]);
    }
    const legal = view.legal_actions || [];
    if (!legal.length) {
      const active = view.active_player ? nameOf(view, view.active_player) : tr("其他玩家", "the table");
      return result(tr("等待 " + active + "。", "Waiting for " + active + "."),
        [item(tr("看甲板区", "Follow the Play Area"),
          tr("甲板区 " + (view.river || []).length + " 张，抽牌堆还剩 " + view.deck_count + " 张，你的收藏区已有 " + me.score + " 分。",
            (view.river || []).length + " card(s) in the Play Area, " + view.deck_count + " left in the draw pile, your Bank scores " + me.score + "."))]);
    }
    if (options.inFlight) {
      return result(tr("正在发送你的行动。", "Your action is being sent."),
        [item(tr("等一下", "Wait for the table"), tr("服务器正在处理你的上一步。", "The server is applying your last decision."))]);
    }
    if (view.phase === "draw") {
      return result(tr("轮到你：翻开牌堆顶的牌。", "Your turn: flip the top card."),
        [item(tr("翻开牌堆顶的牌", "Flip the top card"),
          tr("抽牌堆还剩 " + view.deck_count + " 张，本回合第一张不会爆炸。",
            view.deck_count + " cards left. The first flip of a turn cannot bust."),
          { type: "draw" }, 1)]);
    }
    if (view.phase === "decide") return decideAdvice(me, legal);
    if (view.phase === "oracle") return oracleAdvice(me, legal);
    if (view.phase === "map") return mapAdvice(me);
    if (view.phase === "hook") return hookAdvice(me);
    if (view.phase === "sword") return swordAdvice(me);
    if (view.phase === "cannon") return cannonAdvice();
    return result(tr("这一步暂时没有提示。", "No hint is available for this step."), []);
  }

  root.deadMansDrawHintTools = { build, deckCards, cardOf };
  if (typeof module !== "undefined" && module.exports) module.exports = { build, deckCards, cardOf };
})(typeof window !== "undefined" ? window : globalThis);
