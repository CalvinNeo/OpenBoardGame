/* I'm the Boss! Hint content. Loaded before im_the_boss.js.
 * Exposes window.getImTheBossHints(view, language) -> { summary, items, notes }.
 * The hint reads only the public view, so it never sees hidden cards or cash.
 */
(() => {
  "use strict";

  const COLORS = {
    red: { zh: "红·传媒", en: "red Media" },
    yellow: { zh: "黄·金融", en: "yellow Finance" },
    blue: { zh: "蓝·科研", en: "blue Research" },
    orange: { zh: "橙·法律", en: "orange Legal" },
    purple: { zh: "紫·政界", en: "purple Politics" },
    green: { zh: "绿·科技", en: "green Technology" }
  };

  window.getImTheBossHints = (view, language) => {
    const en = language === "en";
    const say = (zh, enText) => (en ? enText : zh);
    const colorName = (color) => (COLORS[color] ? (en ? COLORS[color].en : COLORS[color].zh) : color);
    const model = { summary: "", items: [], notes: [] };
    const add = (title, reasons) => model.items.push({ priority: model.items.length + 1, title, reasons });
    const nameOf = (pid) => {
      const row = (view && view.players || []).find((player) => player.player_id === pid);
      return row ? row.name : say("对手", "an opponent");
    };

    if (!view) {
      model.summary = say("还没开局，现在没有可做的事。", "The game has not started, so there is nothing to do yet.");
      add(say("在 Room Control 按 Start 开局", "Press Start in Room Control to begin"),
        [say("需要 3 到 6 个座位，可以混合真人和电脑。", "It needs 3 to 6 seats, and humans can play with bots.")]);
      return model;
    }

    const legal = view.legal_actions || [];
    const me = (view.players || []).find((player) => player.player_id === view.you);
    if (!me) {
      model.summary = say("你在观战。", "You are spectating.");
      return model;
    }

    if (view.game_over) {
      model.summary = say("这一局结束了，先看终局明细。", "The game is over. Read the final breakdown first.");
      if (legal.includes("confirm_end")) {
        add(say("看完明细后按 Confirm", "Read the breakdown, then press Confirm"),
          [say("所有真人都确认后才会出现 Play Again。", "Play Again appears once every human player has confirmed.")]);
      } else if (legal.includes("play_again")) {
        add(say("按 Play Again 再来一局", "Press Play Again for another game"),
          [say("玩家不变，重新分配投资人和手牌。", "Same players, with fresh investors and hands.")]);
      }
      return model;
    }

    const space = view.space || { groups: [], teams: 0, dividend: 0 };
    const needed = [];
    space.groups.forEach((group) => group.colors.forEach((color) => {
      if (!needed.includes(color)) needed.push(color);
    }));
    const teams = space.teams || 0;
    const total = view.total || 0;
    const hand = view.your_hand || [];
    const myColors = new Set(me.investors || []);
    (me.table_cards || []).forEach((card) => myColors.add(card.color));
    const handTeamColors = hand.filter((card) => card.kind === "team").map((card) => card.color);
    const cover = needed.filter((color) => myColors.has(color) || handTeamColors.includes(color));
    const missing = needed.filter((color) => !cover.includes(color));
    const countKind = (kind) => hand.filter((card) => card.kind === kind).length;
    const publicInvestors = (view.investors || []).filter((row) => row.owner === "public").map((row) => row.color);
    const coverText = say("你能覆盖 " + cover.length + " / " + teams + " 个必需团队",
      "You cover " + cover.length + " of " + teams + " required teams");
    const missingText = missing.length
      ? say("还缺 " + missing.map(colorName).join("、") + "。", "Missing " + missing.map(colorName).join(", ") + ".")
      : say("需要的颜色你都能提供。", "You can supply every colour this deal needs.");

    model.notes.push(say("别人的现金在终局前是隐藏的，你只能看到自己的。",
      "Other players' cash stays hidden until the end. Only your own total is shown."));

    if (view.phase === "place_pawn") {
      if (legal.includes("place_pawn")) {
        model.summary = say("先决定棋子从哪一格开始。", "First choose the opening deal space.");
        add(say("选一个你投资人或团队牌能多覆盖几色的格子", "Pick a space your investors and team cards cover well"),
          [say("起始格决定了第一笔谈判的需求。", "The opening space sets the requirements for the first negotiation."),
           say("分红份数越多的格子，总收益越高，但通常需要更多团队。",
             "Spaces with more dividend shares pay more, but usually need more teams.")]);
      } else {
        model.summary = say("等待 " + nameOf(view.current_turn) + " 选择起始格。",
          "Waiting for " + nameOf(view.current_turn) + " to place the pawn.");
      }
      return model;
    }

    if (view.phase === "turn_choice" || view.phase === "after_move") {
      const mine = view.current_turn === view.you;
      if (!mine) {
        model.summary = say("现在轮到 " + nameOf(view.current_turn) + " 选行动。",
          "It is " + nameOf(view.current_turn) + "'s turn to choose.");
        add(say("等他行动时可以整理思路", "Use the wait to plan"),
          [coverText + say("，总收益 $", ", total $") + total + "M。",
           say("轮到你之前不能出牌，但可以先看别人缺什么颜色。",
             "You cannot play cards before the negotiation opens, but you can watch which colours others lack.")]);
        return model;
      }
      model.summary = say("轮到你行动了。", "It is your turn.");
      if (cover.length >= teams) {
        add(say("在当前格发起谈判", "Open the negotiation on this space"),
          [say("需要的颜色你都能提供，不用分钱给别人。", "You can supply every colour, so nobody else has to be paid."),
           say("总收益 $", "The deal is worth $") + total + "M。"]);
      } else if (legal.includes("draw_cards")) {
        if (hand.length <= 6) {
          add(say("掷骰移动，然后抽 3 张牌", "Roll the die, then draw 3 cards"),
            [coverText + "，" + missingText,
             say("手牌太少时先补牌，才有团队牌、旅行牌和 STOP 可用。",
               "With a small hand, draw first so you have team, travel, and STOP cards to use.")]);
        } else {
          add(say("掷骰移动再决定谈判或补牌", "Roll the die, then negotiate or draw"),
            [coverText + "，" + missingText,
             say("移动后看新格的需求，再决定是谈判还是抽 3 张牌。",
               "After moving, check the new requirements and decide between negotiating and drawing 3 cards.")]);
        }
      }
      if (cover.length < teams && cover.length >= teams - 1 && total >= 12) {
        add(say("也可以直接谈判，用分红换缺的团队", "Or negotiate now and pay for the missing teams"),
          [say("总收益 $", "The deal is worth $") + total + "M，只差一两个团队时值得去谈。",
           say("手牌上限是 12 张，手牌多时补牌反而要弃牌。",
             "The hand limit is 12 cards, so drawing when your hand is already large forces discards.")]);
      }
      return model;
    }

    if (view.phase === "hand_limit") {
      const mine = (view.hand_limit_queue || []).includes(view.you);
      if (!mine) {
        model.summary = say("等待 " + nameOf((view.hand_limit_queue || [])[0]) + " 整理超限手牌。",
          "Waiting for " + nameOf((view.hand_limit_queue || [])[0]) + " to trim their hand.");
        return model;
      }
      model.summary = say("你的手牌超过 12 张，需要处理。", "Your hand is over 12 cards.");
      if (legal.includes("play_recruit")) {
        add(say("打出一组三张招募", "Play three Recruit cards"),
          [say("招募会消耗 3 张牌，还能得到一位投资人。",
            "Recruit burns 3 cards and gives you an investor."),
           publicInvestors.length
             ? say("公共投资人还在，必须先招募公共的。", "Public investors remain, so you must recruit one of those first.")
             : say("没有公共投资人了，可以直接招募别人的。", "No public investor remains, so you may recruit a rival's.")]);
      }
      add(say("弃掉最没用的牌", "Discard your least useful cards"),
        [say("先弃与自己投资人同色的团队牌，以及凑不够三张的招募牌。",
          "Start with team cards whose colour you already own as an investor, and Recruit cards you cannot triple.")]);
      return model;
    }

    if (view.phase === "round_end") {
      model.summary = say("这一轮结算完了，先看结果。", "This round is settled. Review the result first.");
      if (legal.includes("next_round")) {
        add(say("看完后按 Next Round", "Read the result, then press Next Round"),
          [say("所有真人都点击后才会开始下一回合。", "The next turn starts once every human has clicked it.")]);
      }
      return model;
    }

    if (view.phase === "stop_window") {
      const pending = view.pending || {};
      const polled = pending.polled === view.you;
      if (polled) {
        model.summary = say("轮到你决定是否使用 STOP。", "You may play a STOP card now.");
        const mineHit = pending.kind === "travel" && pending.target && pending.target.kind === "investor"
          && (view.investors || []).some((row) => row.color === pending.target.color && row.owner === view.you);
        if (mineHit || pending.kind === "recruit" && (view.investors || []).some((row) => row.color === pending.color && row.owner === view.you)) {
          add(say("这会打掉你正在提供的代表，建议用 STOP", "This removes a representative you are supplying, so consider STOP"),
            [say("STOP 和对方的牌都会弃置，你的代表保住。", "STOP and the other card are both discarded, and your representative stays.")]);
        } else if (pending.kind === "boss") {
          add(say("新老板会清空当前方案", "A new boss wipes the current proposal"),
            [say("如果你在当前方案里拿得多，就用 STOP 保住它。", "If the current proposal pays you well, use STOP to keep it.")]);
        } else {
          add(say("不影响你就可以不使用 STOP", "If it does not hurt you, decline the STOP"),
            [say("把 STOP 留给更关键的时刻。", "Save your STOP for a moment that matters more.")]);
        }
      } else {
        model.summary = say("等待 " + nameOf(pending.polled) + " 回应 STOP 窗口。",
          "Waiting for " + nameOf(pending.polled) + " to answer the STOP window.");
      }
      return model;
    }

    if (view.phase === "close_check") {
      const polled = view.close_poll && view.close_poll.polled === view.you;
      if (polled) {
        model.summary = say("老板宣布成交了，轮到你表态。", "The boss declared the deal closed and it is your turn to answer.");
        const proposal = view.proposal;
        const included = proposal && (proposal.payouts[view.you] > 0
          || proposal.reps.some((rep) => rep.owner === view.you));
        if (!included && countKind("travel") > 0) {
          add(say("你被排除在外，可以送走方案里的代表搅局", "You are left out, so you can travel a representative in the proposal"),
            [say("成交后这 $", "After closing, this $") + total + "M 就归别人了。",
             say("点手牌里的旅行牌(✈️)，选一个方案里的代表。", "Tap a Travel card (✈️) and pick a representative from the proposal.")]);
        }
        add(say("没有要改的就点不再干预", "If you have no objection, let the deal pass"),
          [say("老板落槌后这笔交易就结算。", "The boss can finalise once everyone has passed.")]);
      } else {
        model.summary = say("等待 " + nameOf(view.close_poll && view.close_poll.polled) + " 确认不干预。",
          "Waiting for " + nameOf(view.close_poll && view.close_poll.polled) + " to confirm no intervention.");
      }
      return model;
    }

    if (view.phase === "gavel") {
      if (view.boss === view.you) {
        model.summary = say("全员不干预，轮到你落槌。", "Everyone passed. You may finalise the deal.");
        add(say("点落槌成交", "Finalise the deal"),
          [say("银行会按方案把钱分给每个人。", "The bank pays everyone exactly as proposed.")]);
        add(say("如果方案已经不值，也可以放弃", "You can still call it off if the split no longer works"),
          [say("失败不会消耗交易牌，但这一回合就结束了。", "A failed deal does not use up the deal tile, but your turn ends.")]);
      } else {
        model.summary = say("等待老板 " + nameOf(view.boss) + " 落槌。", "Waiting for boss " + nameOf(view.boss) + " to finalise.");
      }
      return model;
    }

    // Negotiation.
    const proposal = view.proposal;
    const boss = view.boss;
    if (boss === view.you) {
      model.summary = say("你是这笔交易的老板。", "You are the boss of this deal.");
      if (!proposal || !proposal.valid) {
        add(say("先提出分红方案", "Propose a payout plan first"),
          [say("为每个必需颜色选一个代表，再给每位提供者填分红。", "Pick one representative per required colour, then set a payout for each provider."),
           say("你自己保留总收益 $", "You keep $") + total + "M 减去分给别人的部分。", "M of the $" + total + "M deal after the other payouts.",
           missingText]);
      } else {
        const waiting = (proposal.required || []).filter((pid) => !(proposal.accepted || []).includes(pid));
        if (waiting.length) {
          add(say("等待必要参与方确认", "Wait for the required parties to accept"),
            [say("还在等 " + waiting.map(nameOf).join("、") + "。", "Still waiting for " + waiting.map(nameOf).join(", ") + "."),
             say("对方嫌少时可以提高分红再发一次方案。", "If someone holds out, raise their payout and send a new proposal.")]);
        } else {
          add(say("所有必要方已确认，宣布成交", "Everyone required has accepted, so declare the deal closed"),
            [say("之后其他玩家会被逐一询问是否干预。", "Every other player is then asked whether they want to intervene.")]);
        }
      }
      add(say("也可以随时放弃交易", "You may call off the deal at any time"),
        [say("如果别人要价太高，失败比亏本成交更好。", "When demands are too high, failing is better than a bad split.")]);
      return model;
    }

    model.summary = say("谈判进行中，老板是 " + nameOf(boss) + "。", "Negotiation is open. The boss is " + nameOf(boss) + ".");
    if (proposal && proposal.valid && (proposal.required || []).includes(view.you)) {
      const payout = proposal.payouts[view.you] || 0;
      const ask = (view.asks || {})[view.you];
      if (ask != null && payout >= ask) {
        add(say("接受这份分红", "Accept this payout"),
          [say("方案给你 $", "The proposal pays you $") + payout + "M" + say("，不低于你的报价 $", ", which meets your ask of $") + ask + "M。"]);
      } else {
        add(say("先别接受，等老板加价", "Hold out for a better payout"),
          [say("方案给你 $", "The proposal pays you $") + payout + "M" + (ask != null ? say("，低于你的报价 $", ", below your ask of $") + ask + "M。" : "。"),
           say("你手里的代表越难替代，越应该坚持。", "The harder your representatives are to replace, the more you should hold out.")]);
      }
    }
    if (legal.includes("set_ask") && (me.ask == null) && cover.length) {
      add(say("登记你的报价", "Post your ask"),
        [say("你能提供 " + cover.map(colorName).join("、") + "。", "You can supply " + cover.map(colorName).join(", ") + "."),
         say("报价是整笔交易你希望拿到的总额，老板提案时会参考。",
           "Your ask is the total you want from the whole deal, and the boss sees it when proposing.")]);
    }
    if (countKind("team") > 0 && cover.length < teams) {
      add(say("亮出团队牌参与谈判", "Show a team card to join the deal"),
        [say("团队牌要先公开到桌面，才能作为代表谈条件。", "A team card must be face up on the table before it can represent a team."),
         say("成交时用掉的团队牌会弃置，没用上的会回到手里。",
           "A team card used in the deal is discarded, and an unused one returns to your hand.")]);
    }
    if (countKind("boss") > 0 && proposal && proposal.valid) {
      add(say("考虑用老板牌(👑)接管谈判", "Consider taking over with a Boss card (👑)"),
        [say("接管后由你重新分配这 $", "After taking over you set the split of this $") + total + "M。",
         say("别人可以用 STOP(🛑) 取消你的老板牌。", "Anyone can cancel your Boss card with a STOP (🛑).")]);
    }
    if (countKind("recruit") >= 3 && publicInvestors.length) {
      add(say("用三张招募牌(🤝)拿走公共投资人", "Spend three Recruit cards (🤝) on a public investor"),
        [say("公共投资人颜色是 " + publicInvestors.map(colorName).join("、") + "，招募后长期归你。",
           "Public investors are " + publicInvestors.map(colorName).join(", ") + ". A recruited investor stays yours.")]);
    }
    return model;
  };
})();
