(function (root) {
  "use strict";

  function evaluate(cards) {
    const counts = new Map();
    cards.forEach((card) => counts.set(Number(card.slice(1)), (counts.get(Number(card.slice(1))) || 0) + 1));
    const ranks = [...counts.keys()].sort((first, second) => first - second);
    const groups = [...counts.values()].sort((first, second) => second - first);
    const flush = cards.length === 5 && new Set(cards.map((card) => card[0])).size === 1;
    const straight = ranks.length === 5 && (ranks[4] - ranks[0] === 4 || ranks.join(",") === "2,3,4,5,14");
    const contains = ["high_card"];
    if (groups[0] >= 2) contains.push("pair");
    if (groups[0] >= 3) contains.push("three_kind");
    if (groups.filter((count) => count >= 2).length >= 2) contains.push("two_pair");
    if (straight) contains.push("straight");
    if (flush) contains.push("flush");
    const kind = straight && flush ? "straight_flush" : groups[0] === 4 ? "four_kind"
      : groups.join(",") === "3,2" ? "full_house" : flush ? "flush" : straight ? "straight"
        : groups[0] === 3 ? "three_kind" : contains.includes("two_pair") ? "two_pair" : groups[0] === 2 ? "pair" : "high_card";
    const threshold = { pair: 2, two_pair: 2, three_kind: 3, four_kind: 4 }[kind];
    const scoring = threshold ? cards.filter((card) => counts.get(Number(card.slice(1))) >= threshold)
      : kind === "high_card" ? [cards.reduce((highest, card) => Number(card.slice(1)) > Number(highest.slice(1)) ? card : highest)] : [...cards];
    return { kind, contains, scoring };
  }

  function score(view, cards) {
    const result = evaluate(cards);
    const definition = view.catalog.hands[result.kind];
    const level = view.levels[result.kind];
    let chips = definition.chips + (level - 1) * definition.chip_gain;
    let mult = definition.mult + (level - 1) * definition.mult_gain;
    const boss = view.blind === 2 ? view.catalog.bosses[view.boss] : null;
    const active = result.scoring.filter((card) => card[0] !== boss?.suit);
    active.forEach((card) => {
      const rank = Number(card.slice(1));
      chips += rank === 14 ? 11 : Math.min(rank, 10);
      view.jokers.forEach((joker) => {
        const data = view.catalog.jokers[joker.id];
        if ((data.effect === "suit" && card[0] === data.suit)
          || (data.effect === "fibonacci" && [14, 2, 3, 5, 8].includes(rank))
          || (data.effect === "even" && [2, 4, 6, 8, 10].includes(rank))) mult += data.value;
        else if (data.effect === "odd" && [14, 3, 5, 7, 9].includes(rank)) chips += data.value;
      });
    });
    const held = view.hand.filter((card) => !cards.includes(card));
    view.jokers.forEach((joker) => {
      const data = view.catalog.jokers[joker.id];
      if (data.effect === "mult") mult += data.value;
      else if (data.effect === "contains_mult" && result.contains.includes(data.contains)) mult += data.value;
      else if (data.effect === "contains_chips" && result.contains.includes(data.contains)) chips += data.value;
      else if (data.effect === "half" && cards.length <= 3) mult += data.value;
      else if (data.effect === "banner") chips += data.value * view.discards_left;
      else if (data.effect === "mystic" && view.discards_left === 0) mult += data.value;
      else if (data.effect === "abstract") mult += data.value * view.jokers.length;
      else if (data.effect === "blackboard" && held.every((card) => "SC".includes(card[0]))) mult *= data.value;
      else if (data.effect === "bus") mult += active.some((card) => [11, 12, 13].includes(Number(card.slice(1)))) ? 0 : joker.counter + 1;
    });
    return { kind: result.kind, score: chips * mult, cards: [...cards] };
  }

  function bestHand(view) {
    let best = null;
    const visit = (start, cards) => {
      if (cards.length && !(view.blind === 2 && view.boss === "psychic" && cards.length !== 5)) {
        const candidate = score(view, cards);
        if (!best || candidate.score > best.score || (candidate.score === best.score && candidate.cards.length < best.cards.length)) best = candidate;
      }
      if (cards.length === 5) return;
      for (let index = start; index < view.hand.length; index += 1) visit(index + 1, [...cards, view.hand[index]]);
    };
    visit(0, []);
    return best;
  }

  function build(view, language, context = {}) {
    const tr = (chinese, english) => language === "zh" ? chinese : english;
    const result = (summary, items = []) => ({ summary, items });
    const item = (title, body) => ({ title, body });
    const money = (value) => `$${value}`;
    const number = (value) => Number(value).toLocaleString("en-US");
    const name = (data) => data[language === "zh" ? "zh" : "name"];
    const cardNames = (cards) => cards.map((card) => `${{ 11: "J", 12: "Q", 13: "K", 14: "A" }[card.slice(1)] || card.slice(1)}${{ S: "♠️", H: "♥️", C: "♣️", D: "♦️" }[card[0]]}`).join(" · ");
    if (!view) return result(tr("先开始一局。", "Start a run first."), [item(tr("在 Room Control 选择牌组并 Start。", "Choose a deck in Room Control and use Start."), tr("红牌组多一次弃牌，蓝牌组多一次出牌。", "Red Deck gives an extra discard. Blue Deck gives an extra hand."))]);
    if (!view.is_owner) return result(tr("你正在观战，没有可执行的行动。", "You are spectating and cannot act."));
    if (context.inFlight) return result(tr("正在处理上一步，请稍等。", "Your last action is being processed."));
    const legal = view.legal_actions || [];
    if (view.phase === "blind_select") {
      const boss = view.catalog.bosses[view.boss];
      return result(tr("准备好后，点击 Select Blind 开始。", "Use Select Blind when you are ready."), [item(tr(`本场目标 ${number(view.target)} 分。`, `This blind needs ${number(view.target)} points.`), tr(`本底注的 Boss 是${boss.zh}：${boss.text_zh}`, `This ante's Boss is ${boss.name}: ${boss.en}`))]);
    }
    if (view.phase === "round_review") return result(tr("先核对收入，再点击 Open Shop。", "Review your payout, then use Open Shop."), [item(tr("过关后才能买小丑。", "Buy Jokers after clearing a blind."), tr(`你现在有 ${money(view.money)}，小丑和行星在接下来的商店出售。`, `You have ${money(view.money)}. The next shop sells Jokers and Planets.`))]);
    if (view.phase === "end_review") return result(tr("查看本局明细，再点击 Confirm Result。", "Review the run, then use Confirm Result."));
    if (view.phase === "game_over" || view.game_over) return result(tr("本局已结束，可以点击 Play Again。", "The run is over. Use Play Again for a new run."));
    if (view.phase === "shop") {
      if (!legal.includes("buy")) return result(tr("当前无法购买，请等待状态更新。", "Purchasing is unavailable. Wait for the state to update."));
      const available = (view.shop || []).filter((offer) => offer && offer.cost <= view.money && (offer.kind !== "joker" || view.jokers.length < 5));
      available.sort((first, second) => {
        const priority = (offer) => offer.kind === "joker" ? (view.jokers.length ? 1 : 100) : (view.played[offer.id] || 0);
        return priority(second) - priority(first) || first.cost - second.cost;
      });
      const offer = available[0];
      const items = [];
      if (offer) {
        const data = view.catalog[offer.kind === "joker" ? "jokers" : "hands"][offer.id];
        items.push(item(tr(`可以考虑${offer.kind === "joker" ? name(data) : `${name(data)}的行星`}（${money(offer.cost)}）。`, `Consider ${offer.kind === "joker" ? name(data) : `${data.planet} for ${data.name}`} (${money(offer.cost)}).`),
          offer.kind === "joker" ? data[language === "zh" ? "text_zh" : "en"] : tr(`这会把${data.zh}从 ${view.levels[offer.id]} 升到 ${view.levels[offer.id] + 1} 级。`, `This raises ${data.name} from level ${view.levels[offer.id]} to ${view.levels[offer.id] + 1}.`)));
        items.push(item(tr(`买后剩 ${money(view.money - offer.cost)}。`, `You would keep ${money(view.money - offer.cost)}.`), offer.kind === "planet" && !view.played[offer.id]
          ? tr("这局还没打过这种牌型，不打算改路线就留钱离店。", "You have not played this hand yet. Keep the money if it is not part of your plan.")
          : tr("再看看它是否适合你常打的牌型，不必把钱花光。", "Check that it fits the hands you play. You do not need to spend everything.")));
      } else if (view.jokers.length >= 5) items.push(item(tr("小丑槽已满，不能直接再买小丑。", "Your Joker slots are full."), tr("只有确定要替换时才出售，否则保留组合继续闯关。", "Sell only if you have a clear replacement. Otherwise keep your combination.")));
      else items.push(item(tr("当前没有买得起的商品。", "Nothing here is affordable right now."), tr("可以保留金钱，点击 Next Blind 继续。", "Keep your money and continue with Next Blind.")));
      return result(tr("先看现有组合，再决定要不要买。", "Buy for your current build, not just because you can."), items);
    }
    if (view.phase !== "play" || !legal.includes("play")) return result(tr("当前没有需要执行的出牌行动。", "There is no hand to play right now."));
    const best = bestHand(view);
    if (!best) return result(tr("当前无法组成合法出牌，请等待状态更新。", "No legal hand is available. Wait for the state to update."));
    const needed = Math.max(0, view.target - view.round_score);
    const items = [item(tr(`可打 ${cardNames(best.cards)}。`, `Play ${cardNames(best.cards)}.`), tr(`${name(view.catalog.hands[best.kind])}，本手可得 ${number(best.score)} 分。`, `${name(view.catalog.hands[best.kind])} scores ${number(best.score)} points.`))];
    if (best.score >= needed) items.push(item(tr("这一手足够过关。", "This hand clears the blind."), tr("尽早过关能保留出牌次数，每次剩余出牌奖励 $1。", "Clearing now saves unused hands, each worth $1.")));
    else if (legal.includes("discard") && view.discards_left > 0 && view.deck_count > 0) items.push(item(tr("也可以先弃牌寻找更强组合。", "You can also discard to seek a stronger hand."), tr("这手还不够过关。换到什么牌未知，弃牌不保证提升。", "This hand falls short of the target. Replacements are unknown and may not improve it.")));
    else items.push(item(tr("先拿到这手分数。", "Take these points first."), tr(`还差 ${number(needed)} 分，剩 ${view.hands_left} 次出牌。`, `You need ${number(needed)} more points with ${view.hands_left} hand(s) left.`)));
    const chosen = context.selected || [];
    if (chosen.length && chosen.length <= 5 && new Set(chosen).size === chosen.length && chosen.every((card) => view.hand.includes(card))) {
      if (view.blind === 2 && view.boss === "psychic" && chosen.length !== 5) items.push(item(tr("灵媒要求恰好选 5 张。", "The Psychic requires exactly five cards."), tr("当前选择不能出牌，不会消耗次数。", "Your current selection cannot be played and spends no hand.")));
      else items.push(item(tr(`当前选择得 ${number(score(view, chosen).score)} 分。`, `Your selection scores ${number(score(view, chosen).score)} points.`), tr("建议只比较眼前这一手，不保证整局最优。", "The suggestion compares immediate scores, not the best whole-run plan.")));
    }
    return result(tr(`本盲注还差 ${number(needed)} 分。只比较已知手牌，不预测补牌。`, `${number(needed)} points still needed. This compares your known hand only, not future draws.`), items);
  }

  root.balatroHintTools = { build, bestHand, score };
  if (typeof module !== "undefined" && module.exports) module.exports = root.balatroHintTools;
})(typeof window !== "undefined" ? window : globalThis);
