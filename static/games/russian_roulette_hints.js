(function (root) {
  "use strict";

  // lang is "zh" or "en". Hints only use public information plus the viewer's own cards.
  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const caveat = tr(
      "提示只用公开信息和你的手牌，不会替你行动。",
      "Hints use only public information and your own cards. They never act for you."
    );
    const item = (title, reason, score) => ({ title, reason, score: score || 0 });
    const advice = (summary, items) => ({ summary, items: items.slice().sort((a, b) => b.score - a.score), caveat });
    const pct = (value) => Math.round(Math.max(0, Math.min(1, value)) * 100);
    const players = (view && view.players) || [];
    const me = players.find((entry) => entry.player_id === view.you) || null;
    const nameOf = (id) => {
      const player = players.find((entry) => entry.player_id === id);
      return player ? player.name : tr("其他玩家", "another player");
    };
    const alive = players.filter((entry) => !entry.eliminated);
    const legal = (view && view.legal_actions) || [];
    const phase = view ? view.phase : "lobby";
    const winPoints = (view && view.win_points) || 15;
    const catalog = (view && view.catalog && view.catalog.action_cards) || [];
    const cardInfo = (id) => catalog.find((card) => card.id === id) || null;
    const cardName = (id) => {
      const card = cardInfo(id);
      if (!card) return id;
      return zh ? card.name_zh : card.name;
    };
    const playableCards = (((view || {}).options || {}).action_cards || []).filter((entry) => entry.playable);

    function survivalWith(chamber, pulls) {
      let blanks = chamber.blank;
      let total = chamber.blank + chamber.bang;
      let odds = 1;
      for (let index = 0; index < pulls; index += 1) {
        if (total <= 0) return 0;
        odds *= blanks / total;
        blanks -= 1;
        total -= 1;
      }
      return odds;
    }

    function ownSurvival(pulls) {
      if (!me || !me.chamber) return 1;
      const known = ((view.peeks || []).find((peek) => peek.card === "top_three" && peek.target === view.you) || {}).cards || [];
      if (!known.length) return survivalWith(me.chamber, pulls);
      const bangAt = known.indexOf("bang");
      if (bangAt !== -1 && bangAt < pulls) return 0;
      const used = Math.min(pulls, known.length);
      const rest = { blank: me.chamber.blank - known.slice(0, used).filter((card) => card === "blank").length,
        bang: me.chamber.bang - known.slice(0, used).filter((card) => card === "bang").length };
      return survivalWith(rest, Math.max(0, pulls - used));
    }

    function leaderGap() {
      const others = alive.filter((entry) => entry.player_id !== view.you);
      if (!others.length || !me) return 0;
      return Math.max.apply(null, others.map((entry) => entry.score)) - me.score;
    }

    function waiting() {
      const pending = alive.filter((entry) => !entry.ready && entry.player_id !== view.you).map((entry) => entry.name);
      const text = pending.length
        ? tr("还在等 " + pending.join("、") + "。", "Still waiting for " + pending.join(", ") + ".")
        : tr("其他人已经就绪。", "Everyone else is ready.");
      return advice(tr("现在不用你操作。", "Nothing for you to do right now."), [
        item(tr("看一下桌面", "Follow the table"), text, 1)
      ]);
    }

    function pocketAdvice() {
      const deck = (((view.options || {}).pocket || {}).deck) || { blank: 6, bang: 1 };
      const items = [];
      if (deck.blank > 0) {
        const chamber = { blank: deck.blank - 1, bang: deck.bang };
        items.push(item(
          tr("藏一张空响", "Pocket a CLICK"),
          tr("不会被质疑，但枪里还剩 " + chamber.bang + " 颗子弹，开 5 枪的存活率是 " + pct(survivalWith(chamber, 5)) + "%。",
            "Nobody can catch you, but " + chamber.bang + " bullet(s) stay in the gun. Surviving 5 pulls is " + pct(survivalWith(chamber, 5)) + "%."),
          60));
      }
      if (deck.bang > 0) {
        const chamber = { blank: deck.blank, bang: deck.bang - 1 };
        const safe = chamber.bang === 0;
        items.push(item(
          tr("藏子弹作弊", "Pocket the BULLET (cheat)"),
          tr((safe ? "枪里没有子弹，开 5 枪也安全。" : "枪里还剩 " + chamber.bang + " 颗子弹。")
            + "被抓到会立刻死一名队员并失去本轮。",
            (safe ? "Your chamber has no bullet, so even 5 pulls are safe." : chamber.bang + " bullet(s) would stay in the chamber.")
            + " Getting caught kills a teammate at once and ends your round."),
          safe ? 45 + Math.min(20, leaderGap() * 3) : 20));
      }
      if (!items.length) return advice(tr("没有可选的枪牌。", "No gun card is available."), []);
      const cheat = items.length > 1 && items[1].score > items[0].score;
      return advice(cheat
        ? tr("这把落后较多，藏子弹的收益更大，但要想好被质疑的风险。", "You are behind, so pocketing the bullet pays more, but weigh the challenge risk.")
        : tr("稳妥起见先藏空响，把子弹留在枪里。", "The safe line is to pocket a CLICK and leave the bullet in the gun."), items);
    }

    function spinAdvice() {
      const items = [item(tr("按 Ready 进入下注", "Press Ready to bid"),
        tr("全员 Ready 后才公开下注。", "Bids are revealed once everyone is ready."), 50)];
      playableCards.forEach((entry) => {
        const info = cardInfo(entry.id);
        if (!info) return;
        items.push(item(tr("打出「" + cardName(entry.id) + "」", "Play " + cardName(entry.id)),
          tr("现在打出可以先看清牌序再下注。", "Playing it now gives you information before you bid."), 60));
      });
      const peek = (view.peeks || [])[0];
      if (peek) {
        items.push(item(tr("看偷看结果", "Read your peek"),
          tr(nameOf(peek.target) + " 的枪牌顺序是 " + peek.cards.map((card) => (card === "bang" ? "💥" : "空响")).join(" "),
            nameOf(peek.target) + "'s deck order is " + peek.cards.map((card) => (card === "bang" ? "💥" : "CLICK")).join(" ")), 80));
      }
      return advice(tr("枪已经洗好。", "The guns are shuffled."), items);
    }

    function bidAdvice() {
      const membersLeft = me ? Math.max(0, me.characters_left - 1) : 0;
      const deathCost = membersLeft > 0 ? 1.6 * (membersLeft + 1) : 100;
      const items = [];
      for (let bid = 0; bid <= 5; bid += 1) {
        const survival = ownSurvival(bid);
        const value = survival * (bid + 1) - (1 - survival) * deathCost;
        items.push(item(
          tr("下注 " + bid, "Bid " + bid),
          tr("存活率 " + pct(survival) + "%，活下来得 " + (bid + 1) + " 分。",
            pct(survival) + "% to survive for " + (bid + 1) + " point(s)."),
          value));
      }
      const best = items.slice().sort((a, b) => b.score - a.score)[0];
      const note = membersLeft === 0
        ? tr("你只剩队长，下注 0 最稳。", "Only your captain is left, so bidding 0 is safest.")
        : tr("推荐" + best.title + "，它在得分和风险之间最均衡。", "The best balance of points and risk is: " + best.title + ".");
      return advice(note, items);
    }

    function suspicion(target) {
      let score = 0.14 + 0.10 * (((target.stats || {}).caught) || 0);
      let survivedHigh = 0;
      (view.history || []).forEach((row) => {
        (row.rows || []).forEach((entry) => {
          if (entry.player_id === target.player_id && entry.survived && (entry.bid || 0) >= 3) survivedHigh += 1;
        });
      });
      score += 0.09 * survivedHigh;
      if ((target.bid || 0) >= 4) score += 0.10;
      if ((target.extra_bangs || 0) > 0 && (target.bid || 0) >= 3) score += 0.06;
      if (target.characters_left <= 2) score += 0.04;
      return { score: Math.min(0.75, score), survivedHigh };
    }

    function challengeAdvice() {
      const membersLeft = me ? Math.max(0, me.characters_left - 1) : 0;
      const targets = (view.options && view.options.targets) || [];
      const items = [item(tr("不质疑", "Pass"),
        tr("质疑失败会让你的枪里永久多一颗子弹。", "A failed challenge puts an extra bullet in your gun."), 40)];
      targets.forEach((id) => {
        const target = players.find((entry) => entry.player_id === id);
        if (!target) return;
        const guess = suspicion(target);
        const reason = tr(
          nameOf(id) + " 本轮下注 " + (target.bid == null ? "?" : target.bid) + "，以前有 " + guess.survivedHigh + " 次高注存活，可疑度约 " + pct(guess.score) + "%。",
          nameOf(id) + " bid " + (target.bid == null ? "?" : target.bid) + " and has survived " + guess.survivedHigh + " high bid(s). Suspicion is about " + pct(guess.score) + "%.");
        items.push(item(tr("质疑 " + nameOf(id), "Challenge " + nameOf(id)), reason, guess.score * 100 - (membersLeft === 0 ? 30 : 0)));
      });
      const best = items.slice().sort((a, b) => b.score - a.score)[0];
      const worth = best !== items[0];
      return advice(worth
        ? tr("有值得一试的质疑对象。", "There is a challenge worth making.")
        : tr("证据不足，建议不质疑。", "Not enough evidence, so passing is safer."), items);
    }

    function aimAdvice() {
      const targets = (view.options && view.options.aim_targets) || [];
      const others = targets.filter((id) => id !== view.you);
      if (!others.length) {
        return advice(tr("只能瞄准自己。", "You can only aim at yourself."), [
          item(tr("瞄准自己", "Aim at yourself"), tr("这相当于照常开枪。", "That is the same as a normal pull."), 1)
        ]);
      }
      const leader = others
        .map((id) => players.find((entry) => entry.player_id === id))
        .filter(Boolean)
        .sort((a, b) => b.score - a.score)[0];
      return advice(tr("选一个目标替你吃子弹。", "Pick a target to take the bullet for you."), [
        item(tr("瞄准 " + leader.name, "Aim at " + leader.name),
          tr("他目前分数最高，翻到子弹时死的是他。", "They lead on points, and a bullet kills them instead of you."), 90),
        item(tr("瞄准自己", "Aim at yourself"),
          tr("翻到子弹时死的是你自己的队员。", "A bullet would kill one of your own teammates."), 10)
      ]);
    }

    function triggerAdvice() {
      if (legal.includes("choose_aim")) return aimAdvice();
      const items = [];
      if (legal.includes("pull")) {
        const survival = ownSurvival(1);
        items.push(item(tr("扣扳机", "Pull the trigger"),
          tr("这一枪的存活率约 " + pct(survival) + "%。", "This pull is about " + pct(survival) + "% safe."), 50));
      }
      playableCards.forEach((entry) => {
        const info = cardInfo(entry.id);
        if (!info) return;
        const kind = info.effect && info.effect.kind;
        let score = 40;
        let reason = tr("现在可以打出。", "It can be played now.");
        if (kind === "air_gun") {
          const survival = ownSurvival(1);
          score = 30 + (1 - survival) * 70;
          reason = tr("这一枪有 " + pct(1 - survival) + "% 的概率中弹，对天开枪可以跳过它。",
            "This pull has a " + pct(1 - survival) + "% chance of a bullet. Air Gun skips it.");
        } else if (kind === "aim_self" || kind === "aim_all") {
          score = me && me.characters_left <= 1 ? 5 : 55;
          reason = tr("把下一枪转到别人身上，翻到子弹时死的是他。",
            "Move your next pull onto someone else, so a bullet kills them.");
        }
        items.push(item(tr("打出「" + cardName(entry.id) + "」", "Play " + cardName(entry.id)), reason, score));
      });
      if (!items.length) {
        return advice(tr("这一枪不用你开。", "You do not pull on this shot."), [
          item(tr("看别人开枪", "Watch the pull"), tr("等所有开枪的人都扣下扳机。", "The shot resolves once every shooter has pulled."), 1)
        ]);
      }
      const best = items.slice().sort((a, b) => b.score - a.score)[0];
      return advice(tr("第 " + view.shot + " 枪：" + best.title + "。", "Shot " + view.shot + ": " + best.title + "."), items);
    }

    if (!view || !me) {
      return advice(tr("先在 Room Control 里准备并开始。", "Ready up and start in Room Control."), [
        item(tr("按 Start 开始", "Press Start"), tr("需要 2 到 6 名玩家。", "The game needs 2 to 6 players."), 1)
      ]);
    }
    if (phase === "final_review" || phase === "game_over") {
      const ready = (view.ready || []).includes(view.you);
      return advice(ready ? tr("等其他人确认终局。", "Waiting for the table to confirm.") : tr("看完终局得分后确认。", "Review the final scores, then confirm."), [
        item(tr("确认最终得分", "Confirm the final scores"),
          tr("所有人确认后 Room Control 才开放 Play Again。", "Room Control offers Play Again only after everyone confirms."),
          1)
      ]);
    }
    if (phase === "round_end") {
      return advice(tr("本轮结算完毕。", "The round is scored."), [
        item(tr("按 Next Round", "Press Next Round"),
          tr("目标是 " + winPoints + " 分且独占最高分，或成为最后存活的队长。",
            "Reach " + winPoints + " points as sole leader, or be the last captain standing."), 1)
      ]);
    }
    if (!legal.length) return waiting();
    if ((context && context.inFlight)) {
      return advice(tr("正在发送你的行动。", "Your action is being sent."), [
        item(tr("稍等", "Wait"), tr("服务器正在处理。", "The server is applying it."), 1)
      ]);
    }
    if (phase === "pocket") return pocketAdvice();
    if (phase === "spin") return spinAdvice();
    if (phase === "bid") return bidAdvice();
    if (phase === "challenge") return challengeAdvice();
    if (phase === "challenge_result") {
      return advice(tr("质疑结果已公开。", "The challenge results are public."), [
        item(tr("按 Continue", "Press Continue"), tr("全员确认后进入开枪阶段。", "The Trigger Phase starts once everyone continues."), 1)
      ]);
    }
    if (phase === "trigger") return triggerAdvice();
    return advice(tr("这一步暂时没有提示。", "No hint is available for this step."), []);
  }

  root.russianRouletteHintTools = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof window !== "undefined" ? window : globalThis);
