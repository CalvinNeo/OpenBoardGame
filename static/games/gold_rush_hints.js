// Gold Rush Hint ranking. Pure logic, no DOM: the game script passes the
// viewer's own public view and gets back bilingual, prioritised advice.
//
//   window.goldRushHintTools.build(view, context, lang)
//   lang is "zh" or "en"; English stays the default for direct callers.
(function (root) {
  "use strict";

  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const items = [];
    const add = (title, reason, score) => items.push({ title, reason, score });
    const caveat = tr(
      "提示只用你看得见的信息，不会偷看别人的手牌。",
      "Hints only use what you can see. They never peek at another player's hand."
    );
    const finish = (summary) => ({
      summary,
      items: items.sort((first, second) => second.score - first.score).slice(0, 4),
      caveat
    });

    if (!view) {
      add(
        tr("在 Room Control 里准备并开始", "Ready up and press Start in Room Control"),
        tr("需要 2–6 名玩家，人不够可以先加机器人。", "It needs 2–6 players. Add a bot if a seat is empty."),
        100
      );
      return finish(tr("游戏还没开始。", "The game has not started."));
    }

    const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];
    const can = (type) => legal.includes(type);
    const players = Array.isArray(view.players) ? view.players : [];
    const me = players.find((player) => player.player_id === view.you) || null;
    const myTokens = me ? Number(me.tokens_available) || 0 : 0;
    const deckCount = Number(view.deck_count) || 0;
    const maxGold = Number(view.max_gold_cards) || 6;
    const nameOf = (playerId) => players.find((player) => player.player_id === playerId)?.name || "Player";

    const mines = (Array.isArray(view.mines) ? view.mines : []).map((mine) => {
      const tokens = mine.tokens_by_player || {};
      const entries = Object.entries(tokens)
        .map(([playerId, count]) => [playerId, Number(count) || 0])
        .filter(([, count]) => count > 0);
      const totalTokens = entries.reduce((sum, [, count]) => sum + count, 0);
      const top = entries.reduce((best, [, count]) => Math.max(best, count), 0);
      const leaders = entries.filter(([, count]) => count === top).map(([playerId]) => playerId);
      let state = "neutral";
      if (totalTokens > 0) {
        if (leaders.length > 1) state = "tied";
        else state = leaders[0] === view.you ? "mine" : "rival";
      }
      const goldCount = Number(mine.gold_count) || 0;
      return {
        id: mine.id,
        name: mine.name || "Mine " + mine.id,
        pot: Number(mine.gold_total) || 0,
        goldCount,
        full: goldCount >= maxGold,
        totalTokens,
        myTokens: Number(tokens[view.you]) || 0,
        state
      };
    });
    const mineById = (mineId) => mines.find((mine) => mine.id === mineId) || null;

    if (view.game_over) {
      add(
        tr("点 Play Again 再来一局", "Press Play Again"),
        tr("所有人都已确认成绩，可以用同样的玩家重新开始。", "Everyone confirmed the results, so the same players can start a fresh game."),
        100
      );
      add(
        tr("回看得分明细", "Re-read the score breakdown"),
        tr("每座矿的黄金按标记数平分，看完就知道分从哪里来。", "Each mine's gold is split by token count, so the breakdown shows where every point came from."),
        60
      );
      return finish(tr("本局已结束。", "This game is over."));
    }

    if (view.phase === "final_review") {
      const ready = Array.isArray(view.final_ready) ? view.final_ready : [];
      const waiting = Math.max(0, players.length - ready.length);
      if (can("confirm_end")) {
        add(
          tr("先看得分明细，再点 Confirm results", "Read the breakdown, then press Confirm results"),
          tr(`还差 ${waiting} 人确认，全部确认后才能再来一局。`, `${waiting} player(s) still have to confirm. Play Again unlocks only after everyone confirms.`),
          100
        );
      } else {
        add(
          tr("等其他人确认成绩", "Wait for the others to confirm"),
          tr(`你已经确认了，还差 ${waiting} 人。`, `You confirmed. ${waiting} player(s) to go.`),
          100
        );
      }
      add(
        tr("核对每座矿的分账", "Check how each mine was split"),
        tr("矿里的黄金除以标记总数并向下取整，余数作废。", "A mine's gold is divided by its token count and rounded down. The remainder is discarded."),
        70
      );
      return finish(tr("终局结算：确认后才能再来一局。", "Final scoring: confirm before playing again."));
    }

    if (view.current_turn !== view.you) {
      const who = nameOf(view.current_turn);
      add(
        tr(`等 ${who} 行动`, `Wait for ${who}`),
        tr("这是轮流行动的游戏，轮到你时按钮会自动亮起。", "Play passes around the table. Your controls light up on your turn."),
        100
      );
      const crowded = mines.filter((mine) => !mine.full && mine.goldCount >= maxGold - 1);
      if (crowded.length) {
        add(
          tr("留意快放满的矿", "Watch the nearly full mines"),
          tr(
            `${crowded.map((mine) => mine.name).join("、")} 只剩一个格子，放满 ${maxGold} 张就不能再进金卡。`,
            `${crowded.map((mine) => mine.name).join(", ")} have one slot left. At ${maxGold} cards a mine takes no more gold.`
          ),
          60
        );
      }
      if (myTokens > 0) {
        add(
          tr("先想好标记用在哪", "Plan where your tokens go"),
          tr(`你还有 ${myTokens} 个标记，只有刚往那座矿放了矿工才能投资。`, `You still hold ${myTokens} token(s). You can invest only right after placing a miner there.`),
          50
        );
      }
      return finish(tr(`现在轮到 ${who}。`, `It is ${who}'s turn.`));
    }

    if (view.phase === "turn" && view.mode !== "classic") {
      const hand = me && Array.isArray(me.hand) ? me.hand : [];
      hand.forEach((card) => {
        if (card.type === "gold") {
          const value = Number(card.value) || 0;
          const lead = mines.filter((mine) => !mine.full && mine.state === "mine").sort((first, second) => second.myTokens - first.myTokens)[0];
          const blockTarget = mines.filter((mine) => !mine.full && mine.state === "rival" && mine.goldCount >= 4).sort((first, second) => second.pot - first.pot)[0];
          if (value >= 3 && lead) {
            add(
              tr(`打出 💰${value}，放进 ${lead.name}`, `Play 💰${value} into ${lead.name}`),
              tr(
                `你在 ${lead.name} 有 ${lead.myTokens}/${lead.totalTokens} 个标记，高分金卡放进去大部分会回到你手里。`,
                `You hold ${lead.myTokens} of ${lead.totalTokens} tokens in ${lead.name}, so most of a big card there comes back to you.`
              ),
              90 + value
            );
          } else if (value >= 3) {
            const neutral = mines.find((mine) => !mine.full && mine.state === "neutral");
            add(
              tr(`打出 💰${value}`, `Play 💰${value}`),
              neutral
                ? tr(`你还没有占优的矿，先放进无人投资的 ${neutral.name}，以后再争取投资。`, `You lead no mine yet. Put it in ${neutral.name}, where nobody has invested, and fight for the tokens later.`)
                : tr("你还没有占优的矿，放进对你最有利的一座。", "You lead no mine yet. Put it wherever it helps you most."),
              70 + value
            );
          } else if (blockTarget) {
            add(
              tr(`打出 💰${value}，去堵 ${blockTarget.name}`, `Play 💰${value} to block ${blockTarget.name}`),
              tr(
                `${blockTarget.name} 已有 ${blockTarget.goldCount}/${maxGold} 张金卡而且对手占优。小金卡占掉格子，他们就放不进大金卡了。`,
                `${blockTarget.name} is at ${blockTarget.goldCount}/${maxGold} cards and a rival leads it. A small card takes a slot they wanted for big gold.`
              ),
              80 - value
            );
          } else {
            add(
              tr(`打出 💰${value}`, `Play 💰${value}`),
              tr("低分金卡加不了多少，尽量放进对手占优的矿，或者一座没人投资的矿。", "Low gold adds little. Send it to a mine a rival leads, or to one nobody owns."),
              40 - value
            );
          }
        } else if (card.type === "miner") {
          const mine = mineById(card.mine_id);
          const mineName = mine ? mine.name : "Mine " + card.mine_id;
          const pot = mine ? mine.pot : 0;
          if (myTokens > 0 && (pot >= 4 || deckCount < 10)) {
            add(
              tr(`打出 ${mineName} 矿工，然后投资`, `Play the ${mineName} miner, then invest`),
              tr(`${mineName} 现有 💰${pot}，你还有 ${myTokens} 个标记。放矿工是唯一的投资机会。`, `${mineName} holds 💰${pot} and you have ${myTokens} token(s) left. Placing a miner is the only way to invest.`),
              85
            );
          } else if (myTokens > 0) {
            add(
              tr(`先留着 ${mineName} 矿工`, `Hold the ${mineName} miner for now`),
              tr(`${mineName} 只有 💰${pot}，牌库还有 ${deckCount} 张。标记很珍贵，等金卡更多再投。`, `${mineName} only holds 💰${pot} and the deck still has ${deckCount} cards. Tokens are scarce, so invest when the pot is richer.`),
              35
            );
          } else {
            add(
              tr(`打出 ${mineName} 矿工`, `Play the ${mineName} miner`),
              tr("你已经用完标记，这张矿工只能填矿。", "You have no tokens left, so this miner only fills the mine."),
              30
            );
          }
        }
      });
      if (!items.length) {
        add(
          tr("等这一手结束", "Wait for this turn to resolve"),
          tr("手牌已经打空，服务器会自动推进。", "Your hand is empty, so the server advances the game for you."),
          50
        );
      }
      return finish(tr("轮到你：选一张手牌打出。", "Your turn: play one card from your hand."));
    }

    if (view.phase === "turn") {
      add(
        tr("点 Draw card 抽牌", "Press Draw card"),
        tr("经典模式没有手牌可选，抽到什么就结算什么。", "Classic mode has no hand choice. Whatever you draw is resolved right away."),
        100
      );
      return finish(tr("轮到你：抽一张牌。", "Your turn: draw a card."));
    }

    if (view.phase === "awaiting_invest") {
      const pendingId = view.pending_mine_id != null ? view.pending_mine_id : view.pending_card && view.pending_card.mine_id;
      const mine = mineById(pendingId);
      const pot = mine ? mine.pot : 0;
      const worthIt = pot >= 4 || deckCount < 10;
      if (myTokens <= 0) {
        add(tr("跳过投资", "Skip investing"), tr("你已经用完标记。", "You have no tokens left."), 100);
      } else if (mine && mine.totalTokens === 0) {
        add(
          tr(`投资 ${mine.name}`, `Invest in ${mine.name}`),
          tr(`现在只有 💰${pot}，但投了就独占：没人再加入的话整锅都是你的。`, `The pot is only 💰${pot}, but you would own it outright. If nobody joins, the whole pot is yours.`),
          worthIt ? 95 : 80
        );
        add(
          tr("或者跳过，把标记留给更肥的矿", "Or skip and save the token for a richer mine"),
          tr(`牌库还剩 ${deckCount} 张，标记用掉就拿不回来。`, `${deckCount} cards remain in the deck, and a spent token never comes back.`),
          worthIt ? 40 : 70
        );
      } else if (mine) {
        const shareNow = mine.totalTokens ? Math.floor(pot / mine.totalTokens) : pot;
        const shareAfter = Math.floor(pot / (mine.totalTokens + 1));
        add(
          tr(`投资 ${mine.name}`, `Invest in ${mine.name}`),
          tr(
            `矿里现在有 ${mine.totalTokens} 个标记，每个分到 💰${shareNow}。你加 1 个后变成 ${mine.totalTokens + 1} 个，每份降到 💰${shareAfter}，但你能拿 ${mine.myTokens + 1} 份。`,
            `The mine has ${mine.totalTokens} token(s) now, worth 💰${shareNow} each. Adding yours makes ${mine.totalTokens + 1} tokens at 💰${shareAfter} each, but you would hold ${mine.myTokens + 1} shares.`
          ),
          worthIt ? 90 : 60
        );
        add(
          tr("跳过，保留标记", "Skip and keep your token"),
          tr(`你还有 ${myTokens} 个标记，牌库剩 ${deckCount} 张。`, `You have ${myTokens} token(s) left and ${deckCount} cards remain in the deck.`),
          worthIt ? 40 : 75
        );
      } else {
        add(tr("决定是否投资", "Decide whether to invest"), tr("投资花掉一个标记，跳过则保留。", "Investing spends one token. Skipping keeps it."), 80);
      }
      return finish(tr("轮到你：投资还是跳过？", "Your turn: invest or skip?"));
    }

    if (view.phase === "awaiting_gold_placement") {
      const value = Number(view.pending_card && view.pending_card.value) || 0;
      const targets = mines.filter((mine) => !mine.full).map((mine) => {
        let score = 0;
        let reason = "";
        if (value >= 3) {
          if (mine.state === "mine") {
            score = 100 + mine.myTokens;
            reason = tr(`你占优（${mine.myTokens}/${mine.totalTokens} 个标记），高分金卡放进去最划算。`, `You lead it (${mine.myTokens}/${mine.totalTokens} tokens), so big gold pays you most.`);
          } else if (mine.state === "neutral") {
            score = 70;
            reason = tr("还没有人投资，放进去不会被对手分走。", "Nobody has invested here, so rivals get nothing from it.");
          } else if (mine.state === "tied") {
            score = 50;
            reason = tr("标记数打平，放进去有标记的人都能分到。", "Tokens are tied here, so everyone with a token shares it.");
          } else {
            score = 20;
            reason = tr("对手占优，放进去等于送分。", "A rival leads here, so this would mostly pay them.");
          }
        } else if (mine.state === "rival" && mine.goldCount >= 4) {
          score = 100;
          reason = tr(`对手占优而且已有 ${mine.goldCount}/${maxGold} 张，小金卡正好占掉他们想要的格子。`, `A rival leads and it already holds ${mine.goldCount}/${maxGold} cards. Small gold takes a slot they wanted.`);
        } else if (mine.state === "rival") {
          score = 75;
          reason = tr("对手占优，放小金卡不会让你亏太多。", "A rival leads here, so small gold costs you little.");
        } else if (mine.state === "neutral") {
          score = 60;
          reason = tr("没人投资，放进去不会让对手得利。", "Nobody has invested here, so rivals gain nothing.");
        } else if (mine.state === "mine") {
          score = 30;
          reason = tr("你自己占优，但小金卡加不了多少分。", "You lead it, but small gold adds little to your score.");
        } else {
          score = 25;
          reason = tr("标记打平，放进去大家平分。", "Tokens are tied, so the card is split.");
        }
        return { mine, score, reason };
      }).sort((first, second) => second.score - first.score);
      if (!targets.length) {
        add(tr("等服务器处理这张金卡", "Let the server resolve this card"), tr("所有矿都满了，金卡会被弃掉。", "Every mine is full, so the gold card is discarded."), 100);
      }
      targets.slice(0, 3).forEach((entry, index) => {
        const where = tr(`${entry.mine.name}（现有 💰${entry.mine.pot}）`, `${entry.mine.name} (holds 💰${entry.mine.pot})`);
        const title = entry.score >= 90
          ? tr(`首选：放进 ${where}`, `Best: place it in ${where}`)
          : entry.score >= 40
            ? tr(`备选：放进 ${where}`, `Alternative: place it in ${where}`)
            : tr(`不建议放进 ${where}`, `Not advised: ${where}`);
        add(title, entry.reason, entry.score - index);
      });
      return finish(tr(`轮到你：把 💰${value} 放进一座矿。`, `Your turn: place 💰${value} in a mine.`));
    }

    add(tr("等待游戏推进", "Wait for the game to advance"), tr("当前没有需要你处理的动作。", "There is nothing for you to do right now."), 50);
    return finish(tr("暂时没有可执行的行动。", "No action is available right now."));
  }

  root.goldRushHintTools = { build };
})(typeof window !== "undefined" ? window : globalThis);
