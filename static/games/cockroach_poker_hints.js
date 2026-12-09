(function (root) {
  "use strict";

  // lang is "zh" or "en"; English stays the default so existing callers keep working.
  function build(view, context = {}, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const dot = zh ? "。" : ".";
    const caveat = tr(
      "提示只用手牌、你已获准偷看的牌和公开信息，不会替你出牌。",
      "Hints use only your hand, authorized peeks and public information. They never play for you."
    );
    const result = (summary, items) => ({ summary, items, caveat });
    const item = (title, reason, action = null, score = 0) => ({ title, reason, action, score });
    if (!view) return result(tr("游戏还没开始。", "The game has not started."), [item(tr("在 Room Control 里准备", "Ready up in Room Control"), tr("需要 2–6 名玩家。添加机器人或邀请好友，然后点击 Start。", "The classic game needs 2–6 players. Add bots or invite friends, then use Start."))]);
    const players = view.players || [];
    const own = players.find((player) => player.player_id === view.you);
    const name = (playerId) => players.find((player) => player.player_id === playerId)?.name || "Guest";
    const creatures = view.creatures || [];
    const label = (kind) => {
      const entry = creatures.find((candidate) => candidate.id === kind);
      return entry ? (zh ? entry.zh : entry.en) || kind : kind;
    };
    // Language-independent name, so the ranking never depends on the display language.
    const labelEn = (kind) => creatures.find((candidate) => candidate.id === kind)?.en || kind;
    const count = (player, kind) => player?.counts?.[kind] || 0;
    const limit = view.loss_limit || 4;
    const legal = view.legal_actions || [];
    const pending = view.pending;
    const risk = (player, kind, givingLast = false) => player.hand_count === 0 || givingLast ? 160 : count(player, kind) + 1 >= limit ? 140 : 1 + 1.8 * count(player, kind) + count(player, kind) ** 2;
    const pressure = (player, kind) => tr(
      `${name(player.player_id)} 有 ${count(player, kind)}/${limit} 张${label(kind)}罚牌`,
      `${name(player.player_id)} has ${count(player, kind)}/${limit} ${label(kind)} penalties`
    );
    const danger = (player, kind) => count(player, kind) + 1 >= limit
      ? tr("再收一张就输", "one more would lose")
      : tr(`再收 ${limit - count(player, kind) - 1} 张才输`, `${limit - count(player, kind) - 1} more before losing`);
    const profile = (playerId) => view.profiles?.[playerId] || { truth: 0, lie: 0, believe: 0, doubt: 0 };

    if (!own) return result(tr("观战中，没有可执行的行动。", "Spectating — no actions are available."), [item(tr("看公开收集区和声明", "Watch the public collections and claims"), tr("别人的手牌和当前暗牌都看不到。", "Other hands and the current face-down creature stay private."))]);
    if (view.game_over) return result(tr("本局已结束。", "The game is over. Everyone has confirmed."), [item(tr("再来一局", "Play Again"), tr(
      `${name(view.loser)} 输了——${view.loss_reason === "empty_hand" ? "没有牌可以发起下一轮" : `同类动物收满 ${limit} 张`}。其他人共同获胜。`,
      `${name(view.loser)} lost. ${view.loss_reason === "empty_hand" ? "They had no card to open the next exchange." : `They collected ${limit} of one creature.`} Every other player shares the win.`
    ))]);
    if (["review", "final_review"].includes(view.phase)) {
      const final = view.phase === "final_review";
      const last = view.last_result;
      const title = final ? tr("确认结果", "Confirm results") : tr("下一轮", "Next Round");
      const description = last
        ? tr(
          `${name(last.receiver)} 喊了${last.believe ? "真" : "假"}，判断${last.correct ? "正确" : "错误"}。${name(last.collector)} 收下${label(last.card.kind)}。`,
          `${name(last.receiver)} called ${last.believe ? "true" : "false"} and was ${last.correct ? "correct" : "wrong"}. ${name(last.collector)} collected ${label(last.card.kind)}.`
        )
        : tr("先看公开结果再继续。", "Review the public result before continuing.");
      const waiting = players.filter((player) => !(view.ready || []).includes(player.player_id)).map((player) => player.name).join(", ");
      return result(final ? tr("最终结果——所有人都要确认。", "Final results — all players must confirm.") : tr("揭牌结果——下一轮暂停。", "Reveal — the next exchange is paused."), [
        item(tr("看揭牌结果", "Read the reveal"), description),
        legal.includes(final ? "confirm" : "continue")
          ? item(title, final
            ? tr("所有人确认后才会开放 Play Again。", "Play Again stays unavailable until everyone confirms.")
            : tr(`${name(view.active_player)} 收牌后发起下一轮，其他人先确认。`, `${name(view.active_player)} opens next. Every player must confirm first.`),
          { type: final ? "confirm" : "continue" })
          : item(tr("等其他人确认", "Wait for the remaining confirmations"), tr(`你已经确认过了，还在等 ${waiting || "其他玩家"}。`, `You have already confirmed. Still waiting for ${waiting || "the other players"}.`))
      ]);
    }
    if (!legal.length) {
      const actor = pending?.receiver || view.active_player;
      const known = pending?.seen?.includes(view.you) ? pending.card : null;
      return result(tr(`等待 ${name(actor)}，你还不能行动。`, `Waiting for ${name(actor)} — you cannot act yet.`), [
        item(tr("看当前的声明", "Watch the current decision"), pending
          ? tr(`${name(pending.sender)} 向 ${name(pending.receiver)} 声明是${label(pending.claim)}。`, `${name(pending.sender)} claimed ${label(pending.claim)} to ${name(pending.receiver)}.`)
          : tr(`${name(actor)} 要选牌、声明和收件人。`, `${name(actor)} must choose a card, a claim and a recipient.`)),
        item(tr("先想好下一步", "Plan your next move"), known
          ? tr(`你之前看过这张牌是${label(known.kind)}。`, `You previously saw ${label(known.kind)}.`)
          : tr(`你最多的罚牌是 ${Math.max(0, ...creatures.map((entry) => count(own, entry.id)))}/${limit}。`, `Your largest collection is ${Math.max(0, ...creatures.map((entry) => count(own, entry.id)))}/${limit}.`))
      ]);
    }
    if (context.inFlight) return result(tr("正在发送你的行动。", "Your action is being sent."), [item(tr("等新状态", "Wait for the updated table"), tr("不要重复提交。", "Do not submit a second decision."))]);

    if (legal.includes("offer") || legal.includes("pass")) {
      const passing = legal.includes("pass");
      const authorized = passing && pending?.receiver === view.you && pending?.seen?.includes(view.you);
      const hand = view.hand || [];
      const cards = passing ? (authorized && pending.card ? [pending.card] : []) : hand.filter((card, index) => hand.findIndex((other) => other.kind === card.kind) === index);
      if (!cards.length) return result(tr("没有可用的牌。", "No usable card is visible."), [item(tr("等新状态或重连", "Wait for a fresh state or reconnect"), tr("提示不能用没看过的牌。", "A recommendation cannot use an unseen card."))]);
      const selected = passing ? null : hand.find((card) => card.id === context.card);
      const seen = new Set(pending?.seen || [view.you]);
      const targets = players.filter((player) => player.player_id !== view.you && (view.targets || []).includes(player.player_id) && (!passing || !seen.has(player.player_id)));
      const candidates = [];
      for (const card of selected ? [selected] : cards) {
        for (const target of targets.filter((player) => !context.target || player.player_id === context.target)) {
          const history = profile(target.player_id);
          const samples = history.believe + history.doubt;
          const belief = (history.believe + 2) / (samples + 4);
          for (const claim of creatures.filter((entry) => !context.claim || entry.id === context.claim)) {
            const acceptance = Math.min(0.87, Math.max(0.13, belief - 0.22 * count(target, claim.id) / limit));
            const truthful = card.kind === claim.id;
            const caught = truthful ? 1 - acceptance : acceptance;
            const ownRisk = risk(own, card.kind, !passing && hand.length === 1);
            const targetRisk = risk(target, card.kind);
            const unseen = players.filter((player) => player.player_id !== target.player_id && !seen.has(player.player_id)).length;
            const canPass = unseen > 0;
            const score = caught * targetRisk - (1 - caught) * ownRisk;
            const habit = samples
              ? tr(`${name(target.player_id)} 揭牌时喊真 ${history.believe} 次、喊假 ${history.doubt} 次。`, `${name(target.player_id)} called true ${history.believe} and false ${history.doubt} times.`)
              : tr(`${name(target.player_id)} 还没有揭牌记录。`, `No revealed calls from ${name(target.player_id)} yet.`);
            const ownCount = tr(`你有 ${count(own, card.kind)}/${limit} 张${label(card.kind)}`, `You have ${count(own, card.kind)}/${limit} ${label(card.kind)}`);
            const ownClause = ownRisk === 160
              ? tr(`${ownCount}，拿回来就没有牌发起下一轮。`, `${ownCount}, and taking it back would leave you unable to open next.`)
              : count(own, card.kind) + 1 >= limit
                ? tr(`${ownCount}，拿回来就输。`, `${ownCount} — taking it back would lose.`)
                : ownCount + dot;
            const reason = `${pressure(target, card.kind)} — ${danger(target, card.kind)}${dot} ${ownClause} ${habit}`;
            candidates.push(item(
              tr(
                `把${label(card.kind)}${passing ? "转传给" : "送给"} ${name(target.player_id)} · 声明${label(claim.id)}（${truthful ? "真话" : "谎话"}）`,
                `${passing ? "Pass" : "Offer"} ${label(card.kind)} to ${name(target.player_id)} · claim ${label(claim.id)} (${truthful ? "truth" : "bluff"})`
              ),
              reason,
              { type: passing ? "pass" : "offer", ...(passing ? {} : { card: selected?.id || card.id }), target: target.player_id, claim: claim.id }, score));
          }
        }
      }
      // Ties break on the English title so both languages rank the same choices in the same order.
      const sortTitle = (candidate) => {
        const action = candidate.action;
        const card = passing ? pending.card : hand.find((entry) => entry.id === action.card);
        return `${passing ? "Pass" : "Offer"} ${labelEn(card.kind)} to ${name(action.target)} · claim ${labelEn(action.claim)} (${card.kind === action.claim ? "truth" : "bluff"})`;
      };
      candidates.sort((first, second) => second.score - first.score || sortTitle(first).localeCompare(sortTitle(second)));
      const ranked = [];
      const truthful = (candidate) => candidate.action.claim === (passing ? pending.card.kind : hand.find((card) => card.id === candidate.action.card).kind);
      for (const candidate of candidates) {
        const duplicate = ranked.some((other) => other.action.target === candidate.action.target && other.action.card === candidate.action.card
          && truthful(other) === truthful(candidate));
        if (!duplicate) ranked.push(candidate);
        if (ranked.length === 3) break;
      }
      const selection = selected || context.claim || context.target ? tr(" 只在你已选的范围内排序，点空白处可重新选择。", " Ranked within your current selections. Click empty board space to reconsider other choices.") : "";
      const summary = passing
        ? tr(`你偷看了${label(pending.card?.kind)}，必须把同一张牌转传出去。`, `You peeked at ${label(pending.card?.kind)} and must pass the same card.`) + selection
        : tr("选一张手牌、一个声明和一个收件人，然后面朝下送出。", "Choose a hand card, any creature claim and a recipient, then use Offer face down.") + selection;
      return result(summary, ranked.length ? ranked : [item(tr("重新选择收件人", "Reconsider the selected recipient"), tr("这位玩家不能收这张牌，点空白处重新选。", "That player is not an eligible unseen recipient. Click empty board space and choose again."))]);
    }

    if (legal.includes("judge") && pending) {
      const sender = players.find((player) => player.player_id === pending.sender);
      const remaining = Object.fromEntries(creatures.map((entry) => [entry.id, Math.max(0, 8 - (view.hand || []).filter((card) => card.kind === entry.id).length - players.reduce((sum, player) => sum + count(player, entry.id), 0))]));
      const total = Object.values(remaining).reduce((sum, value) => sum + value, 0);
      const history = profile(pending.sender);
      const samples = history.truth + history.lie;
      const base = remaining[pending.claim] / Math.max(1, total);
      const honesty = (history.truth + 2.5) / (samples + 5);
      const certain = remaining[pending.claim] === 0 ? false : remaining[pending.claim] === total && total > 0 ? true : null;
      const probability = certain === null ? Math.min(0.94, Math.max(0.06, (honesty + 2 * base) / 3 - 0.12 * count(own, pending.claim) / limit)) : Number(certain);
      const otherKinds = creatures.filter((entry) => entry.id !== pending.claim);
      const otherTotal = otherKinds.reduce((sum, entry) => sum + remaining[entry.id], 0);
      const otherRisk = (player) => otherKinds.reduce((sum, entry) => sum + risk(player, entry.id) * remaining[entry.id], 0) / Math.max(1, otherTotal);
      const assumeTrue = probability * risk(sender, pending.claim) - (1 - probability) * otherRisk(own);
      const assumeFalse = (1 - probability) * otherRisk(sender) - probability * risk(own, pending.claim);
      const fact = certain === false
        ? tr(`八张${label(pending.claim)}都已在你的手牌或公开收集区，这个声明不可能是真的。`, `All eight ${label(pending.claim)} cards are already in your hand or public collections, so this claim cannot be true.`)
        : certain === true
          ? tr(`只剩${label(pending.claim)}还没露面，这个声明一定是真的。`, `Only ${label(pending.claim)} remains outside your hand and public collections, so this claim must be true.`)
          : tr(
            `还没露面的牌里有 ${remaining[pending.claim]}/${total} 张可能是${label(pending.claim)}。`,
            `${remaining[pending.claim]} of ${total} unseen cards could be ${label(pending.claim)}.`
          );
      const hiddenNote = players.length === 2 ? tr(" 双人局被移除的十张牌也看不到。", " The ten removed cards are also unseen.") : "";
      const alternativeThreats = otherKinds.filter((entry) => remaining[entry.id] > 0 && count(own, entry.id) + 1 >= limit).map((entry) => label(entry.id));
      const reading = certain !== null
        ? tr("公开计数已经能确定。", "The public count is decisive.")
        : probability < 0.4
          ? tr("牌数和习惯都偏向假话。", "The count and the history lean toward a false claim.")
          : probability > 0.6
            ? tr("牌数和习惯都偏向真话。", "The count and the history lean toward a true claim.")
            : tr("牌数和习惯都看不出明显偏向。", "The count and the history do not strongly favor either claim.");
      // Only the stakes that can decide the call are worth a sentence.
      const stakes = [];
      if (count(own, pending.claim) + 1 >= limit) stakes.push(tr("你再收一张" + label(pending.claim) + "就输。", "One more " + label(pending.claim) + " would lose for you."));
      if (count(sender, pending.claim) + 1 >= limit) stakes.push(tr(name(sender.player_id) + " 再收一张" + label(pending.claim) + "就输。", "One more " + label(pending.claim) + " would lose for " + name(sender.player_id) + "."));
      if (own.hand_count === 0) stakes.push(tr("你收任何牌都会空手发起下一轮而输。", "Taking any card would make you open next empty-handed and lose."));
      if (sender.hand_count === 0) stakes.push(tr("判断正确会让送牌人空手发起下一轮而输。", "A correct judgment would make the sender open next empty-handed and lose."));
      const consequences = stakes.join(" ");
      const caution = alternativeThreats.length
        ? tr(`如果声明是假的，${alternativeThreats.join("、")} 反而可能凑齐你的输牌。`, `If the claim is false, ${alternativeThreats.join(", ")} could instead complete your losing set.`)
        : "";
      const evidence = `${fact} ${reading}${hiddenNote}`;
      const judgments = [
        item(tr("喊真", "Call True"), `${evidence} ${consequences}${caution ? " " + caution : ""}`, { type: "judge", believe: true }, assumeTrue),
        item(tr("喊假", "Call False"), `${evidence} ${consequences}`, { type: "judge", believe: false }, assumeFalse)
      ];
      if (certain !== null) judgments.sort((first, second) => Number(second.action.believe === certain) - Number(first.action.believe === certain));
      else judgments.sort((first, second) => second.score - first.score);
      if (legal.includes("peek")) {
        const eligible = players.filter((player) => player.player_id !== view.you && !(pending.seen || []).includes(player.player_id));
        const peek = item(tr("偷看后转传", "Peek & pass"),
          tr(`还有 ${eligible.length} 人没看过这张牌。偷看后必须转传，不能再判断。`, `There are ${eligible.length} eligible unseen recipients. Peeking commits you to passing.`),
          { type: "peek" });
        if (certain === null && (Math.max(probability, 1 - probability) < 0.76 || Math.min(risk(own, pending.claim), otherRisk(own)) >= 5)) judgments.unshift(peek);
        else judgments.push(peek);
      }
      return result(
        tr(`${name(pending.sender)} 声明是${label(pending.claim)}，由你决定。`, `You must respond to ${name(pending.sender)} claiming ${label(pending.claim)}.`)
          + (legal.includes("peek")
            ? tr("可以直接判断，也可以偷看后转传。", " Judge without looking, or peek and commit to passing.")
            : tr("不能偷看，只能喊真或喊假。", " You cannot peek and pass, so choose True or False.")),
        judgments);
    }
    return result(tr("等待下一个决定。", "Wait for the next decision."), [item(tr("看桌面", "Read the current table"), tr("现在没有可建议的决定。", "No supported decision is currently available."))]);
  }

  root.cockroachPokerHintTools = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof window !== "undefined" ? window : globalThis);
