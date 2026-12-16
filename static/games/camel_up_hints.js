(function (root) {
  "use strict";

  // Hint ranking for Camel Up. It only reads what the viewer can see: the
  // public track, the dice still in the pyramid, the ticket stacks and the
  // viewer's own tickets and finish cards.
  const RACING = ["blue", "green", "purple", "red", "yellow"];
  const NAMES = {
    blue: ["蓝", "Blue"],
    green: ["绿", "Green"],
    purple: ["紫", "Purple"],
    red: ["红", "Red"],
    yellow: ["黄", "Yellow"],
  };

  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const camel = (id) => (NAMES[id] ? tr(NAMES[id][0], NAMES[id][1]) : id);
    const count = (number, singular, plural) => `${number} ${number === 1 ? singular : plural}`;
    const caveat = tr(
      "提示只看公开信息和你的手牌，不会替你行动。金字塔里还没摇的骰子随时会改变领先。",
      "Hints use public information and your own cards only. Dice still in the pyramid can change any lead."
    );
    const result = (summary, items) => ({ summary, items, caveat });
    const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });

    if (!view || !Array.isArray(view.players)) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("全员准备后点 Start 就会开赛。", "The race begins once everyone is ready and Start is pressed.")),
      ]);
    }
    const me = view.players.find((player) => player.is_you);
    if (!me) {
      return result(tr("你在观战。", "You are spectating."), [
        item(tr("看赛道和赔率", "Watch the track and the odds"),
          tr("观战时没有你能执行的行动。", "There is no action for you while spectating.")),
      ]);
    }
    if (view.game_over) {
      return result(tr("比赛结束了。", "The race is over."), [
        item(tr("看终局结算", "Read the final results"),
          tr("确认结果后可以点 Play Again 再来一局。", "Confirm the results, then use Play Again for a new race.")),
      ]);
    }
    if (view.stage === "leg_end") {
      return result(tr("这一段已经结算。", "This leg has been scored."), [
        item(tr("看结算，再点 Next Leg", "Read the payout, then press Next Leg"),
          tr("所有人都点过之后下一段才开始。", "The next leg starts once every player has confirmed.")),
      ]);
    }
    if (view.stage === "final_review") {
      return result(tr("终局结算出来了。", "The final results are in."), [
        item(tr("核对每一项得分", "Check each payout line"),
          tr("看完后点 Confirm results。", "Press Confirm results once you have read them.")),
      ]);
    }

    const diceLeft = view.dice_left || [];
    if (view.active_player !== me.player_id) {
      const actor = view.players.find((player) => player.player_id === view.active_player);
      const who = actor ? actor.name : tr("其他玩家", "another player");
      const racingLeft = diceLeft.filter((die) => die !== "grey").map(camel);
      const greyLeft = diceLeft.includes("grey");
      const diceText = racingLeft.length
        ? tr(`本段还没摇的赛驼骰：${racingLeft.join("、")}。这些骆驼还可能再走。${greyLeft ? "灰色骰子也还在，疯驼可能把骆驼往回带。" : ""}`,
          `Racing dice still in the pyramid this leg: ${racingLeft.join(", ")}. Those camels can still move.${greyLeft ? " The grey die is in there too, so a crazy camel may carry someone back." : ""}`)
        : tr("本段的赛驼骰都摇过了，只剩灰色骰子，疯驼还可能出手。", "Every racing die has been rolled this leg. Only the grey die is left, so a crazy camel can still move.");
      return result(tr(`${who} 正在行动。`, `${who} is acting.`), [
        item(tr("数剩下的骰子", "Count the dice still in the pyramid"), diceText),
        item(tr("先想好轮到你时做什么", "Plan your own turn"),
          tr("四个行动里选一个：赛段票、观众板块、摇骰子、总冠军或总垫底。",
            "You will choose one of four actions: a leg ticket, your spectator tile, a die roll, or a race bet.")),
      ]);
    }

    const ranking = view.ranking || [];
    const leader = ranking[0];
    const second = ranking[1];
    const last = ranking[ranking.length - 1];
    const positions = view.positions || {};
    const stacks = view.ticket_stacks || {};
    const pyramidLeft = view.pyramid_tickets || 0;
    const leaderSpace = positions[leader] ? positions[leader].space : 0;
    const secondSpace = positions[second] ? positions[second].space : 0;
    const leaderDieLeft = diceLeft.includes(leader);
    const held = me.tickets || [];
    const heldLeader = held.filter((ticket) => ticket.camel === leader).length;
    const maxSpace = Math.max(0, ...RACING.map((id) => (positions[id] ? positions[id].space : 0)));
    const items = [];

    // 1. A leg ticket on the leader, or on the runner-up when the leader's stack is gone.
    const ticketCamel = stacks[leader] && stacks[leader].length ? leader : second;
    const ticketValue = stacks[ticketCamel] && stacks[ticketCamel].length ? stacks[ticketCamel][0] : null;
    if (ticketValue) {
      const onLeader = ticketCamel === leader;
      const score = 40 + ticketValue * 4 + (onLeader ? (leaderDieLeft ? 0 : 10) : -6) + (pyramidLeft <= 2 ? 8 : 0);
      const heldNote = heldLeader
        ? tr(` 你已经押了它的 ${heldLeader} 张票。`, ` You already hold ${count(heldLeader, "ticket", "tickets")} on it.`)
        : "";
      const reason = onLeader
        ? tr(`${camel(leader)} 现在领先，在第 ${leaderSpace} 格。${leaderDieLeft ? "它的骰子还在金字塔里，领先还可能被改写。" : "它的骰子本段已经摇过，领先更稳。"}这张 ${ticketValue} 的票在它领先时按面值赔，第二名赔 1，落后面扣 1。${heldNote}`,
          `${camel(leader)} leads on space ${leaderSpace}. ${leaderDieLeft ? "Its die is still in the pyramid, so the lead can still change." : "Its die is already out this leg, so the lead is safer."} This ${ticketValue} ticket pays its value if that camel leads, 1 if it is second, and loses 1 otherwise.${heldNote}`)
        : tr(`${camel(leader)} 的票已经拿完。${camel(second)} 现在第二，在第 ${secondSpace} 格。第二名的票每张赔 1，就算落下去也只扣 1。`,
          `No ${camel(leader)} tickets are left. ${camel(second)} is second on space ${secondSpace}. A ticket on the runner-up pays 1, and a miss costs only 1.`);
      items.push(item(tr(`拿${camel(ticketCamel)}的赛段票（${ticketValue}）`, `Take the ${camel(ticketCamel)} ${ticketValue} leg ticket`),
        reason, { type: "bet_ticket", camel: ticketCamel }, score));
    }

    // 2. Rolling the pyramid: a safe coin, and it drives the leg forward.
    const lastRoll = pyramidLeft === 1;
    const pyramidScore = 34 + (held.length === 0 ? 8 : 0) + (lastRoll ? (heldLeader ? 12 : 4) : 0);
    items.push(item(tr("摇一颗骰子", "Roll a die"),
      lastRoll
        ? tr(`这是本段最后一颗骰子，摇完立刻结算。你手里的票马上算钱，金字塔票再加 1 块。${heldLeader ? `你押了领先者 ${heldLeader} 张票，这一摇可能保住也可能改掉领先。` : ""}`,
          `This is the last die of the leg, so scoring happens right after it. Your current tickets pay out at once and the pyramid ticket adds 1 coin.${heldLeader ? ` You hold ${count(heldLeader, "ticket", "tickets")} on the leader, so this roll can keep or change that lead.` : ""}`)
        : tr(`摇骰子稳拿 1 块金字塔票钱。本段还剩 ${pyramidLeft} 张金字塔票，越早摇，排名变数越多。`,
          `Rolling always pays 1 coin for the pyramid ticket. With ${count(pyramidLeft, "pyramid ticket", "pyramid tickets")} left this leg, an early roll shakes up the standings more.`),
      { type: "pyramid" }, pyramidScore));

    // 3. The spectator tile: coins when it is hit, plus a push or a shove.
    const legalSpaces = view.legal_spaces || [];
    if (legalSpaces.length) {
      const wanted = leaderSpace + 2;
      const space = legalSpaces.includes(wanted) ? wanted : (legalSpaces.find((entry) => entry > leaderSpace) ?? legalSpaces[0]);
      const side = heldLeader ? "cheer" : "boo";
      items.push(item(tr(`把观众板块放到第 ${space} 格`, `Place your spectator tile on space ${space}`),
        heldLeader
          ? tr(`你押了领先者，放在它前面两三格并翻到喝彩面。驼队停上去时你拿 1 块，还会再被推一格。`,
            `You back the leader, so put the tile two or three spaces ahead of it on the cheering side. A unit that stops there pays you 1 coin and moves one more space.`)
          : tr(`放在领先者前面两三格并翻到嘘声面，停上去的驼队会后退一格，帮你拖慢别人看好的骆驼。板块每次被踩都给主人 1 块。`,
            `Put it two or three spaces ahead of the leader on the booing side. A unit that stops there loses a space, which slows a camel your rivals like. Every stop on your tile also pays you 1 coin.`),
        { type: "spectator", space, side }, 30));
    }

    // 4. A race bet: worth it mainly early, while the big payouts are open.
    const myCards = view.my_cards || [];
    if (myCards.length) {
      const early = maxSpace < 9;
      items.push(item(tr("押一次总冠军或总垫底", "Place a race bet"),
        early
          ? tr(`比赛才到第 ${maxSpace} 格，越早押对赔得越多（8、5、3、2、1）。现在领先的是${camel(leader)}，押错只扣 1。`,
            `The race is only at space ${maxSpace}, and early correct cards pay the most (8, 5, 3, 2, 1). ${camel(leader)} leads right now, and a wrong card costs just 1.`)
          : tr(`比赛已经过半，正确的牌现在只剩小赔率。${camel(last)} 在最后一名，押总垫底仍然便宜，押错也只扣 1。`,
            `The race is past the halfway mark, so correct cards now pay less. ${camel(last)} is last, which keeps a loser bet cheap, and a miss still costs only 1.`),
        { type: "finish_bet", pile: early ? "winner" : "loser" }, early ? 46 : maxSpace < 13 ? 30 : 16));
    }

    items.sort((first, secondItem) => secondItem.score - first.score);
    return result(
      tr(`轮到你：${camel(leader)}领先（${leaderSpace} 格），${camel(second)}第二。下面按当前局面从优先到次要排列。`,
        `Your turn: ${camel(leader)} leads on space ${leaderSpace}, ${camel(second)} is second. The list runs from most to least useful right now.`),
      items);
  }

  root.camelUpHintTools = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof window !== "undefined" ? window : globalThis);
