/* Hint builder for Embalming Girl. Loaded before embalming_girl.js and exposed
   as window.embalmingGirlHintTools.build(view, context, lang). lang is "zh" or "en".
   The advice only uses what the viewer can see, plus the bot heuristics. */
(function (root) {
  "use strict";

  const ROLE_WEIGHT = {
    president: 1.0, class_committee: 1.0, talent: 1.0, discipline: 1.0,
    health: 1.0, lady: 0.4, library: 1.0, newspaper: 1.0,
    homecoming: 0.2, alien: -0.2, accomplice: -0.7, criminal: -0.6, infected: -1.4
  };
  const SKILL_VALUE = {
    lady: 1.1, library: 0.9, newspaper: 0.5, homecoming: 0.8, class_committee: 0.7,
    discipline: 0.8, talent: 1.2, health: 1.0, accomplice: 0.9, infected: 0.6,
    president: -0.3, alien: -1.5
  };
  const PENDING_KIND = {
    class_swap: "class_committee", lady_give: "lady", newspaper_pass: "newspaper",
    homecoming_swap: "homecoming", infected_take: "infected", health_take: "health",
    accomplice_move: "accomplice", talent_response: "talent"
  };

  function build(view, context, lang) {
    const zh = lang === "zh";
    const tr = (chinese, english) => (zh ? chinese : english);
    const item = (title, reason, action) => ({ title, reason, action: action || null });
    const result = (summary, items) => ({
      summary,
      items,
      caveat: tr("提示只按你看得见的牌估算，背面的手牌按 MP 1 算。", "Hints only use what you can see. A face-down hand card counts as MP 1.")
    });

    if (!view) {
      return result(tr("游戏还没开始。", "The game has not started."), [
        item(tr("在 Room Control 里准备", "Ready up in Room Control"),
          tr("需要 3–6 名玩家。添加机器人或邀请好友，然后点 Start。", "It needs 3–6 players. Add a bot or invite a friend, then use Start."))
      ]);
    }
    const players = view.players || [];
    const own = players.find((player) => player.player_id === view.you);
    if (!own) {
      return result(tr("你在观战。", "You are spectating."), [
        item(tr("看调和堆和质疑牌", "Watch the pile and the suspicions"),
          tr("调和堆的牌全部翻开时，总和达到目标值就是调和成功。", "When the pile is revealed, a total that reaches the target means the embalming succeeds."))
      ]);
    }
    const types = view.card_types || {};
    const mpOf = (kind) => (types[kind] ? types[kind].mp : 1);
    const label = (kind) => (types[kind] ? `${types[kind].icon} ${zh ? types[kind].name.zh : types[kind].name.en}` : "?");
    const playerName = (pid) => players.find((player) => player.player_id === pid)?.name || "Guest";
    const hand = view.your_hand || [];
    const visible = hand.map((card) => card.kind).filter(Boolean);
    const stance = visible.reduce((sum, kind) => sum + (ROLE_WEIGHT[kind] || 0), 0);
    const wantsHarmony = stance >= 0.5 ? 1 : stance <= -0.5 ? -1 : 0;
    const legal = view.legal_actions || [];

    if (view.game_over) {
      const won = (view.winner || []).includes(view.you);
      return result(tr("这一局结束了。", "This game is over.") + (won ? tr("你赢了。", " You won.") : ""), [
        item(tr("点 Play Again", "Use Play Again"), tr("用同样的玩家重新发牌。", "Deal again with the same players."))
      ]);
    }
    if (view.phase === "final_review") {
      const waiting = players.filter((player) => !(view.ready || []).includes(player.player_id))
        .map((player) => player.name).join(zh ? "、" : ", ");
      return result(tr("终局结算。", "The final result."), [
        item(tr("先看结算表", "Read the result"),
          tr("看清调和是否成功、谁被监禁、哪个优先级赢了。", "Check whether the embalming succeeded, who was imprisoned and which priority won.")),
        legal.includes("confirm")
          ? item(tr("点 Confirm results", "Use Confirm results"),
            tr("所有人都确认后才会出现 Play Again。", "Play Again appears after everyone confirms."), { type: "confirm" })
          : item(tr("等其他人确认", "Wait for the others"), tr(`还在等 ${waiting || "其他玩家"}。`, `Still waiting for ${waiting || "the others"}.`))
      ]);
    }

    const pending = view.pending;
    if (pending && legal.includes("respond")) {
      return result(pendingSummary(pending), pendingAdvice(pending));
    }
    if (pending) {
      const waiting = (pending.responders || []).filter((pid) => !(pending.responded || []).includes(pid))
        .map(playerName).join(zh ? "、" : ", ");
      return result(tr("有人发动了能力。", "An ability is resolving."), [
        item(tr("等回应", "Wait for the response"),
          tr(`${playerName(pending.actor)} 发动了${label(kindOfPending(view, pending))}，还在等 ${waiting}。`,
            `${playerName(pending.actor)} used ${label(kindOfPending(view, pending))}. Still waiting for ${waiting}.`))
      ]);
    }
    if (!legal.includes("play")) {
      return result(tr(`等 ${playerName(view.active)} 行动。`, `Waiting for ${playerName(view.active)}.`), [
        item(tr("想好留哪张牌", "Decide which card to keep"),
          tr("最后留在手里的那张牌决定你的胜利条件。", "The last card left in your hand decides your win condition.")),
        item(tr("看别人的已使用牌", "Watch the used cards"),
          tr("它们是公开信息，能帮你猜谁在凑调和、谁在往你面前塞质疑牌。", "They are public and help you guess who builds the embalming and who is framing you."))
      ]);
    }
    return result(playSummary(), playAdvice());

    // ---- helpers -------------------------------------------------------- //

    function knownPile() {
      const pile = (view.harmony || []).map((entry) => entry.known_kind || null);
      const notes = (view.notes || []).filter((note) => note.type === "library");
      const latest = notes[notes.length - 1];
      if (latest && (latest.cards || []).length === pile.length) return latest.cards.slice();
      return pile;
    }

    function kindOfPending() {
      return PENDING_KIND[pending.type] || "library";
    }

    function isHiddenCriminal(card) {
      return Boolean(card.concealed && !card.kind && card.modes && card.modes.length === 0);
    }

    function valueOf(card) {
      if (isHiddenCriminal(card)) return wantsHarmony >= 0 ? 0.2 : 3.2;
      return keepValue(card.kind);
    }

    function keepValue(kind) {
      if (!kind) return 0.6;
      if (kind === "criminal") return 3.0;
      if (kind === "infected") return wantsHarmony < 0 ? 1.8 : 0.7;
      if (kind === "accomplice" || kind === "alien") return 1.3;
      if (kind === "homecoming") return 1.4;
      if (kind === "lady") return 1.5;
      if (types[kind] && types[kind].priority === 4) return wantsHarmony >= 0 ? 1.1 : 0.5;
      return 0.8;
    }

    function leastWanted(cards) {
      return cards.slice().sort((first, second) => valueOf(first) - valueOf(second) || first.id.localeCompare(second.id))[0];
    }

    function pendingSummary(current) {
      const actor = playerName(current.actor);
      const target = current.target ? playerName(current.target) : "";
      switch (current.type) {
        case "class_swap": return tr(`${actor} 发动了班长：你要和 ${target} 背面换 1 张牌。`, `${actor} used Class Committee. You and ${target} trade one card face down.`);
        case "lady_give": return tr(`${actor} 发动了大小姐：选 1 张手牌背面给 ${target}。`, `${actor} used Lady. Pick 1 hand card to give ${target} face down.`);
        case "newspaper_pass": return tr(`${actor} 发动了新闻部：每人选 1 张牌传给下家。`, `${actor} used Newspaper Club. Everyone passes one card to the left.`);
        case "homecoming_swap": return tr("归宅部：选调和堆里的 1 张和自己的 1 张手牌交换。", "Homecoming Club: swap one pile card with one hand card.");
        case "infected_take": return tr("感染者生效：从调和堆拿 1 张加入手牌。", "Infected triggers: take 1 card from the embalming pile.");
        case "health_take": return tr(`保健委员：从 ${target} 的已使用牌里拿 1 张。`, `Health Committee: take 1 used card from ${target}.`);
        case "accomplice_move": return tr("共犯：把 1 张质疑牌从一个人移到另一个人。", "Accomplice: move one suspicion card from one player to another.");
        case "talent_response": return tr(`${actor} 发动了优等生：请选择吐不吐舌头。`, `${actor} used Talent. Choose whether to stick out your tongue.`);
        default: return tr("请回应。", "Please respond.");
      }
    }

    function pendingAdvice(current) {
      const target = current.target ? playerName(current.target) : "";
      if (current.type === "talent_response") {
        if (visible.includes("criminal")) {
          return [item(tr("吐舌头", "Stick out your tongue"),
            tr("你持有犯人，必须让优等生看到。", "You hold the Criminal, so you have to show yourself."))];
        }
        if (visible.includes("alien")) {
          return [item(tr("自己决定是否假装", "Decide whether to bluff"),
            tr("你是外星人。吐舌头会让优等生把你当成犯人，但也可能让你被盯上。", "You hold the Alien. Sticking out your tongue makes the Talent think you are the Criminal, but it also draws attention."))];
        }
        return [item(tr("不用吐舌头", "Stay hidden"),
          tr("只有持有犯人或外星人的人吐舌才算数，你点了也没有效果。", "Only the Criminal or the Alien can count, so your choice has no effect."))];
      }
      if (current.type === "class_swap" || current.type === "lady_give" || current.type === "newspaper_pass") {
        const pick = leastWanted(hand);
        const who = current.type === "newspaper_pass" ? tr("下家", "your left neighbour") : target;
        const pickName = pick ? (pick.kind ? label(pick.kind) : tr("一张背面牌", "a face-down card")) : "";
        const items = [
          item(pick ? tr(`给出 ${pickName}`, `Give ${pickName}`) : tr("选一张手牌", "Pick a hand card"),
            tr(`这张牌对你的胜利条件帮助最小，背面交给 ${who} 后你就不用再管它。`,
              `This card helps your win condition the least. Once it is handed to ${who} face down you no longer own it.`), { type: "respond" }),
          item(tr("背面牌优先送出去", "Pass face-down cards first"),
            tr("你自己都不知道牌面的牌，留着只会增加不确定性。", "A card whose face you cannot see only adds uncertainty, so it is a good one to pass on."))
        ];
        if (hand.some(isHiddenCriminal)) {
          items.unshift(wantsHarmony >= 0
            ? item(tr("把打不出去的背面牌送走", "Give away the unplayable face-down card"),
              tr("这张牌就是犯人。你要靠调和成功才赢，犯人留在别人手里比留在你手里好。",
                "That card is the Criminal. You win through the embalming, so the Criminal is better off in someone else's hand."))
            : item(tr("留下那张打不出去的背面牌", "Keep the unplayable face-down card"),
              tr("这张牌就是犯人。犯人没被监禁时优先级 3 很高，别把它送人。",
                "That card is the Criminal. An un-imprisoned Criminal wins at priority 3, so do not give it away.")));
        }
        return items;
      }
      if (current.type === "homecoming_swap") {
        const criminal = hand.find((card) => card.kind === "criminal" || isHiddenCriminal(card));
        const pile = knownPile();
        const known = pile.filter(Boolean);
        const items = [];
        if (criminal && wantsHarmony >= 0) {
          items.push(item(tr("把犯人换进调和堆", "Swap the Criminal into the pile"),
            tr("犯人不在任何人手里时第 3 优先级作废，调和成功时第 4 优先级就能赢。",
              "With the Criminal out of every hand, priority 3 is void and priority 4 can win if the embalming succeeds."), { type: "respond" }));
        }
        const pick = known[0];
        items.push(item(pick ? tr(`拿调和堆里已知的 ${label(pick)}`, `Take the known ${label(pick)} from the pile`) : tr("随便换一张", "Swap any card"),
          known.length
            ? tr("你知道牌面的位置最值得换，因为你清楚换回来的是什么。", "A position you know is the best one to take because you know what you get back.")
            : tr("调和堆对你都是未知的，换回哪张都靠运气。", "Every pile card is unknown to you, so any position is a guess."), { type: "respond" }));
        items.push(item(tr("用手牌里最不想要的牌去换", "Give away your least wanted card"),
          tr("换出去的那张会留在调和堆里，结束时公开计入 MP。", "The card you give stays in the pile and its MP counts at the end.")));
        return items;
      }
      if (current.type === "infected_take") {
        const pile = knownPile();
        const known = pile.filter(Boolean);
        return [item(known.length ? tr(`拿已知的 ${label(known[0])}`, `Take the known ${label(known[0])}`) : tr("挑一个位置拿牌", "Pick any position"),
          known.length
            ? tr("你看过调和堆，知道这张牌是什么。", "You have seen the pile, so you know what this card is.")
            : tr("所有位置对你都一样，拿哪张都靠运气。", "Every position looks the same, so it is a blind draw."), { type: "respond" })];
      }
      if (current.type === "health_take") {
        const victim = players.find((player) => player.player_id === current.target);
        const eligible = ((victim && victim.used) || []).filter((row) => row.kind !== "health");
        const infected = eligible.find((row) => row.kind === "infected");
        const best = eligible.slice().sort((first, second) => mpOf(second.kind) - mpOf(first.kind))[0];
        const items = [];
        if (infected) {
          items.push(item(tr("拿走感染者", "Take the Infected card"),
            tr("对方下回合就拿不到调和堆的牌，而且这张牌回到场上。", "The owner loses their next draw, and the card is back in play."), { type: "respond" }));
        }
        if (best) {
          items.push(item(tr(`拿走 ${label(best.kind)}`, `Take ${label(best.kind)}`),
            tr(`这张 MP ${mpOf(best.kind)}，到你手里可以再打一次。`, `It is worth MP ${mpOf(best.kind)} and you can play it again.`), { type: "respond" }));
        }
        return items.length ? items : [item(tr("选一张已使用牌", "Pick a used card"), tr("保健委员牌不能拿。", "Health Committee cards cannot be taken."))];
      }
      if (current.type === "accomplice_move") {
        const counts = Object.fromEntries(players.map((player) => [player.player_id, player.suspicion_count]));
        const source = players.filter((player) => player.suspicion_count > 0)
          .sort((first, second) => second.suspicion_count - first.suspicion_count)[0];
        const destination = players.filter((player) => player.player_id !== view.you && (!source || player.player_id !== source.player_id))
          .sort((first, second) => first.suspicion_count - second.suspicion_count)[0];
        if (!source || !destination) {
          return [item(tr("没有可移动的质疑牌", "Nothing to move"), tr("现在没有人面前有质疑牌，或者只剩你自己可以选。", "Nobody holds a suspicion, or you are the only possible target."))];
        }
        return [item(tr(`把 ${source.name} 的 1 张质疑牌移给 ${destination.name}`, `Move one suspicion from ${source.name} to ${destination.name}`),
          tr(`${source.name} 现在有 ${counts[source.player_id]} 张，最多。移到最少的人身上，被监禁的人会更明确。`,
            `${source.name} holds ${counts[source.player_id]}, the most on the table. Moving one to the least suspected player sharpens who gets imprisoned.`),
          { type: "respond" })];
      }
      return [item(tr("按提示操作", "Follow the prompt"), tr("这一步没有更多建议。", "There is nothing more to add for this step."))];
    }

    function playSummary() {
      const base = tr("轮到你：点一张手牌，再选技能、调和或质疑。", "Your turn: tap a hand card, then choose Skill, Embalm or Suspect.");
      if (hand.length <= 2) {
        return base + tr(" 你只剩 2 张牌，这一步决定把哪张留到最后。", " You only have 2 cards, so this move decides which one you keep.");
      }
      return base;
    }

    function playAdvice() {
      const playable = new Set(view.playable || []);
      const options = view.options || { suspect_targets: [], skill_targets: {} };
      const pile = knownPile();
      const knownMp = pile.filter(Boolean).reduce((sum, kind) => sum + mpOf(kind), 0);
      const unknown = pile.length - pile.filter(Boolean).length;
      const need = view.target - (knownMp + 0.9 * unknown);
      const counts = Object.fromEntries(players.map((player) => [player.player_id, player.suspicion_count]));
      const top = Math.max(0, ...Object.values(counts));
      const holdsAlien = visible.includes("alien");
      const candidates = [];
      const add = (score, title, reason, action) => candidates.push({ score, title, reason, action });

      hand.forEach((card) => {
        if (!playable.has(card.id)) return;
        const kind = card.kind;
        const mp = kind ? mpOf(kind) : 1;
        const keep = keepValue(kind);
        const shown = card.concealed ? tr("一张背面牌", "a face-down card") : label(kind);
        let embalmScore;
        let embalmReason;
        if (wantsHarmony > 0) {
          embalmScore = 0.9 * mp + (need > 0 ? 1.2 : -0.4) + (need > 0 && mp >= 2 ? 0.6 : 0);
          embalmReason = need > 0
            ? tr(`调和堆估计还差 ${Math.max(1, Math.round(need))} 点。这张 MP ${mp}，能帮你凑到目标值 ${view.target}。`,
              `The pile is about ${Math.max(1, Math.round(need))} short. This MP ${mp} card helps you reach ${view.target}.`)
            : tr(`调和堆看起来已经够 ${view.target} 点。少放一张低 MP 牌，把牌留在手里更灵活。`,
              `The pile already looks close to ${view.target}. Keeping a low-MP card in hand is more flexible.`);
        } else if (wantsHarmony < 0) {
          embalmScore = 0.9 * (1 - mp) + (need <= 1 ? 1.0 : 0.2);
          embalmReason = tr(`你手里的牌要靠调和失败才赢。这张 MP ${mp} 放进去，总和涨得最慢。`,
            `Your cards win when the embalming fails. MP ${mp} adds the least to the pile.`);
        } else {
          embalmScore = 0.5 * mp;
          embalmReason = tr(`这张 MP ${mp}。放进调和堆可以推进结算。`, `MP ${mp}. Putting it in the pile moves the game toward scoring.`);
        }
        add(embalmScore - 0.35 * keep, tr(`调和：${shown}`, `Embalm: ${shown}`), embalmReason, { type: "play", mode: "embalm", card: card.id });

        (options.suspect_targets || []).forEach((targetId) => {
          const count = counts[targetId] || 0;
          const score = 0.3 + 0.45 * mp + (holdsAlien ? (count === 0 ? 0.5 : -0.2) : (count >= top ? 0.5 : 0)) - 0.25 * keep;
          add(score, tr(`质疑 ${playerName(targetId)}：${shown}`, `Suspect ${playerName(targetId)}: ${shown}`),
            tr(`${playerName(targetId)} 面前已有 ${count} 张质疑牌。MP ${mp} 会让被监禁的人更明确，不会把票分散。`,
              `${playerName(targetId)} already holds ${count} suspicion card(s). MP ${mp} sharpens one prisoner instead of spreading the votes.`),
            { type: "play", mode: "suspect", card: card.id, target: targetId });
        });

        if (kind && !card.concealed) {
          let base = SKILL_VALUE[kind];
          if (kind === "infected" && (hand.length < 3 || pile.length === 0)) base = -0.8;
          if ((kind === "library" || kind === "homecoming") && pile.length === 0) base = -0.5;
          if (base > -0.4) {
            const targets = options.skill_targets && options.skill_targets[kind];
            const reason = skillReason(kind, targets);
            if (Array.isArray(targets)) {
              targets.forEach((targetId) => add(base + 0.1 - 0.2 * keep,
                tr(`技能 ${label(kind)} → ${playerName(targetId)}`, `Skill ${label(kind)} → ${playerName(targetId)}`),
                reason, { type: "play", mode: "skill", card: card.id, target: targetId }));
            } else {
              add(base - 0.2 * keep, tr(`技能：${label(kind)}`, `Skill: ${label(kind)}`), reason,
                { type: "play", mode: "skill", card: card.id });
            }
          }
        }
      });

      candidates.sort((first, second) => second.score - first.score);
      const picked = [];
      const seen = new Set();
      candidates.forEach((candidate) => {
        const key = candidate.title.split("：")[0];
        if (picked.length < 3 && !seen.has(key)) {
          seen.add(key);
          picked.push(candidate);
        }
      });
      candidates.forEach((candidate) => {
        if (picked.length < 3 && !picked.includes(candidate)) picked.push(candidate);
      });
      const items = picked.map((candidate) => item(candidate.title, candidate.reason, candidate.action));
      if (hand.length === 2) {
        const keep = hand.slice().sort((first, second) => valueOf(second) - valueOf(first))[0];
        if (keep) {
          const keepName = keep.kind ? label(keep.kind) : tr("一张背面牌", "a face-down card");
          items.push(item(tr(`留下 ${keepName}`, `Keep ${keepName}`),
            keep.kind === "lady"
              ? tr("大小姐只要最后没被监禁就能赢，和调和成败无关。别让自己面前的质疑牌变成最多。",
                "The Lady wins as long as she is not imprisoned, whatever happens to the embalming. Do not let the most suspicions land on you.")
              : tr("这张牌的胜利条件和你手里的其他牌最合拍，适合留到最后当身份。", "Its win condition fits the rest of your hand best, so it is the right final identity.")));
        }
      }
      return items.length ? items : [item(tr("重新选牌", "Pick again"), tr("这张牌现在没有可用的用法。", "This card has no legal use right now."))];
    }

    function skillReason(kind, targets) {
      const firstTarget = Array.isArray(targets) && targets[0] ? playerName(targets[0]) : "";
      switch (kind) {
        case "lady": return tr("随机抽对方 1 张手牌看牌面，再把不想要的牌背面塞回去。", "Draw one of their cards at random to see it, then hand back a card you do not want.");
        case "library": return tr(`看清调和堆里的 ${(view.harmony || []).length} 张牌，之后换牌和拿牌都更准。`, `See all ${(view.harmony || []).length} pile cards, which makes later swaps and draws precise.`);
        case "newspaper": return tr("把一张不想要的牌背面传给下家，同时收一张未知的牌。", "Pass an unwanted card face down to the left and receive an unknown one.");
        case "homecoming": return tr("把调和堆的 1 张牌和手牌交换，适合把不想要的身份牌换掉。", "Swap one pile card with a hand card, a clean way to dump a role you do not want.");
        case "class_committee": return tr(`和 ${firstTarget} 背面换 1 张牌，可以把犯人或低 MP 牌塞给对方。`, `Trade one card face down with ${firstTarget}, a way to dump the Criminal or a low-MP card.`);
        case "discipline": return tr(`看清 ${firstTarget} 的全部手牌。`, `See every card in ${firstTarget}'s hand.`);
        case "talent": return tr("其他人闭眼，持有犯人的人吐舌。你会知道谁吐了舌头。", "Everyone else closes their eyes and the Criminal sticks out their tongue. You learn who did.");
        case "health": return tr(`从 ${firstTarget} 的已使用牌里拿回 1 张，你的手牌会多一张。`, `Take one used card back from ${firstTarget}, which gives you an extra hand card.`);
        case "infected": return tr("下回合开始时如果它还在已使用区，你能从调和堆再拿 1 张。", "At the start of your next turn, if it is still used, you take one more card from the pile.");
        case "accomplice": return tr("把 1 张质疑牌移到别人身上，可以保护同伙或嫁祸。", "Move one suspicion to another player to shield an ally or frame someone.");
        default: return tr("这张牌正面打出没有效果。", "Playing this card face up has no effect.");
      }
    }
  }

  root.embalmingGirlHintTools = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof window !== "undefined" ? window : globalThis);
