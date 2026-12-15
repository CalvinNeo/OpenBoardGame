(function () {
  "use strict";

  function init() {
    const byId = (suffix) => document.getElementById(`balatro${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.balatroReady) return;
    panel.dataset.balatroReady = "true";
    const attribute = "data-balatro-explain";
    const icons = { S: "♠️", H: "♥️", C: "♣️", D: "♦️" };
    const suits = { S: "Spades", H: "Hearts", C: "Clubs", D: "Diamonds" };
    const ranks = { 11: "J", 12: "Q", 13: "K", 14: "A" };
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const number = (value) => Number(value || 0).toLocaleString("en-US");
    const cardName = (card) => `${ranks[Number(card.slice(1))] || card.slice(1)} ${icons[card[0]]}`;
    let view = null;
    let activeRoom = null;
    let selected = [];
    let selectedJoker = null;
    let selectedOffer = null;
    let sort = "rank";
    let inFlight = false;
    let requestTimer = null;
    let previewSequence = 0;
    let gesture = null;
    let suppressClick = false;
    let tooltipTimer = null;

    const explanations = {
      ante: { zh: "底注表示闯关进度。每个底注依次挑战小盲注、大盲注和 Boss 盲注。打败第 8 底注的 Boss 即获胜。", en: "Each ante has a Small Blind, Big Blind and Boss Blind, in that order. Clear the eighth Boss to win." },
      target: { zh: "在出牌次数耗尽前，累计本轮分数达到目标即过关。Boss 会增加分数要求或限制卡牌和资源。", en: "Reach this round's target before your hands run out. Bosses change the target or restrict cards and resources." },
      score: { zh: "本盲注的累计分数。每手得分等于筹码乘以倍率，达到目标立即结算，不必打完剩余次数。", en: "Your cumulative score for this blind. Each hand scores Chips times Mult. Reaching the target ends the blind immediately." },
      money: { zh: "金钱（💰）用于购买小丑和升级牌型。过关收入包括盲注奖励、每次剩余出牌 1 元，以及结算前每 5 元获得 1 元利息，利息最多 5 元。", en: "Money (💰) buys Jokers and hand upgrades. Clear a blind to earn its reward, $1 per unused hand and $1 interest per $5 held before payout, up to $5 interest." },
      jokers: { zh: "这里显示已拥有的小丑牌（🃏），不是扑克牌型预览。开局没有小丑，过关后点击 Open Shop 进入商店购买，买到的小丑会立即出现在这里，最多 5 张。卡牌触发的奖励先结算，然后按从左到右的顺序结算小丑自身的加法或乘法。点击小丑可原地出售或调整顺序。", en: "This area shows owned Jokers (🃏), not a poker-hand preview. Start with none, clear a blind and use Open Shop to buy one. Purchased Jokers appear here immediately, up to five. Card-triggered bonuses resolve first, then independent Joker effects resolve from left to right. Select a Joker to sell or reorder it in place." },
      hands: { zh: "剩余出牌次数。通常每盲注 4 次，蓝牌组多 1 次，针 Boss 只有 1 次。过关时每次剩余出牌获得 1 元。", en: "Remaining hands. Normally four per blind, five with the Blue Deck and one against The Needle. Each unused hand pays $1 after a win." },
      discards: { zh: "每次可以弃掉 1 到 5 张牌，再从牌库补到手牌上限。通常每盲注 3 次，红牌组多 1 次。", en: "Discard one to five cards and refill from the deck. Normally three discards per blind, with one extra for the Red Deck." },
      deck: { zh: "牌库的剩余张数。每个盲注重新洗匀 52 张牌，已经打出或弃掉的牌在本盲注不会再抽到，未知顺序始终隐藏。", en: "Cards remaining in the deck. Shuffle all 52 cards at each blind. Played and discarded cards do not return during that blind, and the draw order remains hidden." },
      sort: { zh: "按点数或花色整理手牌，不消耗行动，也不会取消已经选中的牌。", en: "Sort your hand by rank or suit without spending an action or changing the selection." },
      play: { zh: "打出选中的 1 到 5 张牌，消耗 1 次出牌。只计算组成最佳牌型的卡牌筹码和触发，但所有选中的牌都会弃掉。灵媒 Boss 要求恰好 5 张。", en: "Play one to five selected cards and spend one hand. Only cards forming the best poker hand score card Chips and card triggers, but all played cards leave your hand. The Psychic requires five cards." },
      discard: { zh: "弃掉选中的 1 到 5 张牌，消耗 1 次弃牌，不计分也不消耗出牌次数，然后补牌。牌库为空时不能弃牌。", en: "Discard one to five selected cards, spend one discard and draw replacements. This scores nothing and spends no hand. You cannot discard when the deck is empty." },
      advance: { zh: "结果会暂停保留。Open Shop 直接进入商店购买小丑或行星，Next Blind 离开商店，Select Blind 开始下一场。终局先查看明细并确认，才能 Play Again。", en: "Results remain visible until you continue. Open Shop lets you buy Jokers or Planets, Next Blind leaves the shop and Select Blind starts the next challenge. Review and confirm the final score before Play Again becomes available." },
      shop: { zh: "商店提供两张小丑和一张行星。点选商品后原地确认购买。行星立即提高对应牌型 1 级。刷新起价 5 元，同一商店每次加价 1 元。", en: "Each shop offers two Jokers and one Planet. Select an offer and confirm the purchase in place. A Planet immediately raises its poker hand by one level. Rerolls start at $5 and cost $1 more each time in the same shop." },
      confirm: { zh: "确认选中的购买、出售或调整顺序。Cancel 或点击牌桌空白处取消选择，不消耗行动。", en: "Confirm the selected purchase, sale or reorder. Cancel or tap empty table space to deselect without spending an action." },
      levels: { zh: "每种牌型列出当前等级、基础筹码、基础倍率和本局使用次数。这里的数值尚未加入计分卡牌或小丑奖励。", en: "Each poker hand shows its current level, base Chips, base Mult and number of plays this run. Card Chips and Joker bonuses have not been added to these base values." },
    };
    const BALATRO_HELP = {
      gameId: "balatro", compact: true, title: { zh: "小丑牌 · 核心版", en: "Balatro · Core edition" },
      basic: {
        win: { zh: "在出牌次数用完前达成每场盲注目标，击败第 8 底注的 Boss 获胜。", en: "Beat each blind's score target before running out of hands, then defeat the eighth ante's Boss to win." },
        turn: { zh: "从手牌中选择 1 到 5 张来出牌计分，或花费弃牌次数换牌，过关后在商店购买小丑和行星。", en: "Select one to five cards to play for points or discard for replacements, then buy Jokers and Planets in the shop after clearing a blind." },
        key: { zh: "用小丑牌（🃏）组合筹码与倍率，升级主力牌型，并保留金钱（💰）赚取利息。", en: "Combine Jokers (🃏) to grow Chips and Mult, level your strongest poker hands and save Money (💰) to earn interest." },
      },
      sections: [
        { id: "flow", label: { zh: "一局怎么走", en: "Run flow" }, html: {
          zh: "<p>这是一款单人扑克闯关游戏，不需要和庄家比牌。每手得分加进 ROUND SCORE，在出牌次数用完前达到 TARGET 就过关。</p><ol><li>在 Room Control 选择牌组并 Start。红牌组每场多 1 次弃牌，蓝牌组多 1 次出牌。</li><li>Select Blind 开始一场。从 8 张手牌中选 1–5 张，用 Play Hand 计分或 Discard 换牌。通常每场有 4 次出牌和 3 次弃牌。</li><li>打出和弃掉的牌都会移走，再补到手牌上限。每场重新洗匀 52 张牌，同场用过的牌不会回来。牌库空时可能无法补满，也不能继续弃牌。</li><li>达标后暂停结算，核对收入并 Open Shop。购物后 Next Blind，再 Select Blind 开始下一场。</li></ol><p>每个底注（ANTE）依次经过小盲注、大盲注、Boss，共 8 个底注、24 场。出牌用尽仍未达标就失败。打败第 8 底注的 Boss 即获胜。终局先核对明细并 Confirm Result，再 Play Again。</p>",
          en: "<p>This is a solo poker score challenge, not a contest against a dealer. Each hand adds to ROUND SCORE. Reach TARGET before your hands run out.</p><ol><li>Choose a deck in Room Control and Start. Red grants one extra discard per blind. Blue grants one extra hand.</li><li>Use Select Blind to begin. Select one to five of your eight cards, then Play Hand to score or Discard to replace them. Normally you have four hands and three discards per blind.</li><li>Played and discarded cards leave your hand, then you draw up to the hand limit. All 52 cards are shuffled afresh each blind, but used cards never return within that blind. An empty deck may leave you short of cards and prevents further discards.</li><li>Clearing a blind pauses at the payout. Review it and Open Shop. After shopping, use Next Blind, then Select Blind to start the next challenge.</li></ol><p>Each ANTE has a Small, Big and Boss Blind. There are eight antes and 24 blinds. Running out of hands below the target ends your run. Beat the eighth Boss to win. Review the final breakdown and Confirm Result before Play Again.</p>" } },
        { id: "scoring", label: { zh: "牌型与计分", en: "Hands & scoring" }, html: {
          zh: "<p>每手得分 = 筹码（Chips）× 倍率（Mult）。先取牌型基础值，再加计分牌与小丑奖励。Lv. 是牌型等级，不是闯关进度。</p><ol><li>系统判定所选牌的最高牌型。只有组成该牌型的牌计分，但所有选中的牌都会离手。对子只算那一对，高牌只算最大一张。</li><li>计分牌按选择顺序结算。2–10 提供点数筹码，J、Q、K 提供 10，A 提供 11。每张牌触发的小丑奖励在此时计入。</li><li>再从左到右结算小丑自身的加法和乘法，最后用筹码乘以倍率。失效牌仍能组成牌型，但不提供卡牌筹码和卡牌触发奖励。</li></ol><p><strong>例子：</strong>没有小丑时，1 级对子基础为 10 筹码 × 2 倍率。打出两张 10，再加 20 筹码，得到 30 × 2 = 60 分。一起打出的杂牌不会贡献分数。</p><p>黑桃（♠️）、红桃（♥️）、梅花（♣️）、方块（♦️）各有 2 到 A。J、Q、K 是人头牌。顺子必须五张连续，A2345 和 10JQKA 合法，QKA23 不合法。同花与同花顺也必须五张。</p><h3>牌型速查</h3><div data-balatro-help-hands></div><p>表中是 1 级基础值，不含卡牌或小丑。当前等级和使用次数见主板的 Poker hands &amp; levels，出牌后可展开 Scoring breakdown 核对步骤。</p>",
          en: "<p>A hand scores Chips × Mult. Begin with the poker hand's base values, then add scoring cards and Joker bonuses. Lv. means hand level, not progress through the run.</p><ol><li>The game identifies the highest poker hand in your selection. Only cards forming that hand score, although every selected card leaves your hand. A Pair scores just the pair. High Card scores only its highest card.</li><li>Scoring cards resolve in selection order. Ranks 2–10 add their face value in Chips, J/Q/K add 10, and A adds 11. Each card's Joker triggers resolve at this step.</li><li>Independent Joker effects then resolve from left to right, followed by Chips × Mult. Debuffed cards still form hands but give no card Chips or card-triggered bonuses.</li></ol><p><strong>Example:</strong> With no Jokers, a level-one Pair starts at 10 Chips × 2 Mult. Two tens add 20 Chips, giving 30 × 2 = 60 points. Extra kickers add nothing.</p><p>Spades (♠️), Hearts (♥️), Clubs (♣️) and Diamonds (♦️) each run from 2 to Ace. J, Q and K are face cards. Straights need five consecutive ranks. A2345 and 10JQKA count, but QKA23 does not. Flushes and Straight Flushes also need five cards.</p><h3>Poker hand reference</h3><div data-balatro-help-hands></div><p>The table shows level-one values before cards or Jokers. Poker hands &amp; levels on the board shows current levels and play counts. After playing, expand Scoring breakdown to check each step.</p>" } },
        { id: "economy", label: { zh: "盲注与商店", en: "Blinds & shop" }, html: {
          zh: "<h3>先结算，再购物</h3><p>金钱（💰）在过关后发放，失败没有本场收入。总收入是盲注奖励，加每次剩余出牌 $1，再加利息。小盲注奖励 $3，大盲注 $4，Boss $5。利息按结算前本金每 $5 得 $1，最多 $5。例如原有 $12、剩 2 次出牌的小盲注，会赚 $3 + $2 + $2 = $7。</p><h3>小丑与行星</h3><ul><li>Your Jokers 是已拥有的小丑牌（🃏），不是牌型预览。开局没有小丑，先用普通扑克牌过第一关。</li><li>商店提供两张尚未持有的小丑和一张行星（🪐）。小丑持续影响出牌，最多持有 5 张且不能重复。商品牌面直接显示中英效果。</li><li>行星花费 $3，购买后立即让对应牌型升 1 级，没有消耗品库存。每种牌型增加的基础筹码和倍率不同，以商品数值为准。</li><li>点击商品后用原地的 Buy 确认，Cancel 取消。钱不够或小丑已满时不能确认。点击持有的小丑可出售或调整顺序，售价为原价一半向下取整，最低 $1。</li><li>Reroll 更换当前商品，起价 $5，同店每次加 $1，下个商店恢复 $5。不必花光钱，Next Blind 直接离店。</li></ul>",
          en: "<h3>Payout before shopping</h3><p>Money (💰) is paid only after clearing a blind. Failure pays nothing. Your payout adds the blind reward, $1 per unused hand and interest. Rewards are $3 for Small, $4 for Big and $5 for Boss. Interest pays $1 per $5 held before payout, capped at $5. Clearing a Small Blind with $12 held and two unused hands earns $3 + $2 + $2 = $7.</p><h3>Jokers and Planets</h3><ul><li>Your Jokers shows owned Jokers (🃏), not a poker-hand preview. You start with none and clear the first blind using ordinary playing cards.</li><li>A shop offers two unowned Jokers and a Planet (🪐). Jokers remain in your build and affect later hands. Hold at most five with no duplicates. Offers display Chinese and English effects.</li><li>A Planet costs $3 and immediately raises its poker hand one level. There is no consumable inventory. Each hand has its own base Chips and Mult gains, shown on the offer.</li><li>Select an offer and confirm with Buy in place, or Cancel. You cannot confirm without enough money or with full Joker slots. Select an owned Joker to sell or move it. Its sale value is half its cost rounded down, with a $1 minimum.</li><li>Reroll replaces the current offers. It starts at $5, rises by $1 each time in that shop and resets next shop. You do not need to spend everything. Next Blind leaves directly.</li></ul>" } },
        { id: "catalog", label: { zh: "小丑效果", en: "Jokers" }, html: {
          zh: "<p>小丑牌（🃏）有的逐张奖励计分牌，有的在所有卡牌计分后生效。+Mult 是加倍率，X Mult 是乘倍率。通常先加后乘更高：(2 + 4) × 3 = 18，但 2 × 3 + 4 = 10。</p><p>花色、奇偶与斐波那契奖励只看有效计分牌。黑板看出牌后、补牌前剩下的手牌，空手也满足。巴士遇到有效计分的 J、Q、K 会在本手计分前归零。</p><div data-balatro-help-jokers></div>",
          en: "<p>Jokers (🃏) either reward individual scoring cards or resolve after all card scoring. +Mult adds to the multiplier. X Mult multiplies it. Adding before multiplying is usually stronger: (2 + 4) × 3 = 18, but 2 × 3 + 4 = 10.</p><p>Suit, parity and Fibonacci bonuses need eligible scoring cards. Blackboard checks the cards left after playing but before refilling, and an empty hand qualifies. Ride the Bus resets before scoring if an eligible Jack, Queen or King scores.</p><div data-balatro-help-jokers></div>" } },
        { id: "bosses", label: { zh: "Boss 限制", en: "Bosses" }, html: {
          zh: "<p>同一底注的 Boss 提前公开，但限制只在 Boss 盲注生效。开始前先看它是否影响你的主要花色、手牌数量或出牌资源。</p><p>花色失效不会破坏牌型，只会移除相应卡牌的筹码与逐张触发。灵媒要求恰好打出 5 张，少选不会浪费次数。如果牌库已空、剩余手牌不足 5 张，会直接失败。</p><div data-balatro-help-bosses></div>",
          en: "<p>The current ante's Boss is revealed in advance, but its restriction applies only during the Boss Blind. Check whether it affects your main suit, hand size or available hands and discards.</p><p>A debuffed suit still forms poker hands but loses its card Chips and per-card triggers. The Psychic requires exactly five played cards. Smaller selections are blocked without spending a hand. If the deck is empty and fewer than five cards remain, the blind ends in defeat.</p><div data-balatro-help-bosses></div>" } },
        { id: "edition", label: { zh: "版本范围", en: "Edition" }, html: {
          zh: "<p>这是规则公开透明的核心闯关版，不是商业游戏的完整复刻。包含红蓝牌组、9 种牌型、24 种小丑、9 种 Boss、8 底注和即时行星升级。所有美术均为代码绘制和通用符号。</p><p>本版不包含跳过盲注与标签、塔罗、幻灵、卡牌增强、蜡封、版本、补充包、优惠券、解锁收藏、多赌注难度或无尽模式。商店固定提供两张小丑和一张立即使用的行星。灵媒阻止不足 5 张的出牌，而不是浪费次数。终局必须确认明细后才能再来一局。</p>",
          en: "<p>This is an explicitly scoped core run, not a complete reproduction of the commercial game. It includes Red and Blue Decks, nine poker hands, 24 Jokers, nine Bosses, eight antes and immediate Planet upgrades. Artwork uses only code and generic symbols.</p><p>This edition omits blind skips and Tags, Tarot, Spectral cards, enhancements, seals, editions, booster packs, Vouchers, collection unlocks, higher stakes and endless mode. Shops always offer two Jokers and one immediately used Planet. The Psychic blocks undersized plays instead of wasting a hand. Confirm the final breakdown before playing again.</p>" } },
      ],
    };
    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(BALATRO_HELP) : { open() {}, close() {} };
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
      gameId: "balatro", attribute: "data-balatro-explain", explanations: explanations,
      button: byId("ExplainBtn"), root: () => panel, bypass: ["#balatroHelpBtn", "#balatroExplainBtn", "#balatroHintBtn", ".obg-hint-dialog"],
    }) : { exit() {}, toggle() {}, refresh() {}, isActive: () => false };
    const hint = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: "balatro", button: byId("HintBtn"), title: "Hint",
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      render: (language) => {
        const advice = window.balatroHintTools.build(view, language, { selected, inFlight });
        return `<p>${esc(advice.summary)}</p>${advice.items.length ? `<ul>${advice.items.map((entry) => `<li><strong>${esc(entry.title)}</strong><p>${esc(entry.body)}</p></li>`).join("")}</ul>` : ""}`;
      },
    }) : { open() {}, close() {}, refresh() {} };
    const helpTemplates = BALATRO_HELP.sections.map((section) => ({ section, html: { ...section.html } }));
    const can = (type) => Boolean(view?.legal_actions.includes(type) && !inFlight);
    function describe(node, key, entry) {
      explanations[key] = entry;
      node.setAttribute(attribute, key);
    }
    function hideTooltip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function resetSelection() {
      selected = [];
      selectedJoker = null;
      selectedOffer = null;
      previewSequence += 1;
    }
    function send(action) {
      if (!can(action.type)) return;
      inFlight = true;
      hideTooltip();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 8000);
      socket.emit("game:action", { room_id: activeRoom, action });
      render();
    }
    function button(label, callback, key = "advance", primary = false) {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = label;
      node.disabled = inFlight;
      node.setAttribute(attribute, key);
      if (primary) node.className = "balatro-primary";
      node.addEventListener("click", callback);
      return node;
    }
    function updateCatalog() {
      const patterns = {
        high_card: ["没有更高牌型，只计最大的一张。", "No higher hand. Only the highest card scores."],
        pair: ["两张同点数，只计这两张。", "Two cards of one rank. Only the pair scores."],
        two_pair: ["两组不同点数的对子，计四张。", "Two pairs of different ranks. All four score."],
        three_kind: ["三张同点数，只计这三张。", "Three cards of one rank. Only those three score."],
        straight: ["五张连续点数，花色不限。", "Five consecutive ranks in any suits."],
        flush: ["五张同花色，点数不限。", "Five cards of one suit."],
        full_house: ["三张同点数，加另一组对子。", "Three of one rank plus a pair of another."],
        four_kind: ["四张同点数，只计这四张。", "Four cards of one rank. Only those four score."],
        straight_flush: ["五张连续点数且同花色。", "Five consecutive ranks in the same suit."],
      };
      for (const language of ["zh", "en"]) {
        const zh = language === "zh";
        const pending = `<p>${zh ? "开局后会在这里列出完整效果目录。" : "The full effect reference appears here once a run starts."}</p>`;
        const effects = (entries) => view ? `<dl class="balatro-help-effects">${Object.values(entries).map((entry) => `<dt>${esc(entry[zh ? "zh" : "name"])}</dt><dd>${esc(entry[zh ? "text_zh" : "en"])}</dd>`).join("")}</dl>` : pending;
        const hands = view ? `<table class="balatro-help-table"><thead><tr><th>${zh ? "牌型（从低到高）" : "Hand (low to high)"}</th><th>${zh ? "基础筹码 × 倍率" : "Base Chips × Mult"}</th></tr></thead><tbody>${Object.entries(view.catalog.hands).map(([key, entry]) => `<tr><td><strong>${esc(entry[zh ? "zh" : "name"])}</strong><br>${esc(patterns[key][zh ? 0 : 1])}</td><td>${entry.chips} × ${entry.mult}</td></tr>`).join("")}</tbody></table>` : pending;
        helpTemplates.forEach(({ section, html }) => {
          section.html[language] = html[language]
            .replace('<div data-balatro-help-hands></div>', hands)
            .replace('<div data-balatro-help-jokers></div>', effects(view?.catalog.jokers))
            .replace('<div data-balatro-help-bosses></div>', effects(view?.catalog.bosses));
        });
      }
    }
    function updateSelection() {
      byId("Hand").querySelectorAll("[data-balatro-card]").forEach((node) => {
        const active = selected.includes(node.dataset.balatroCard);
        node.classList.toggle("balatro-selected", active);
        node.setAttribute("aria-pressed", String(active));
      });
      byId("PlayBtn").disabled = !can("play") || !selected.length || (view.blind === 2 && view.boss === "psychic" && selected.length !== 5);
      byId("DiscardBtn").disabled = !can("discard") || !selected.length;
      byId("Preview").textContent = selected.length ? `${selected.length} selected · calculating…` : "Select up to 5 cards";
      const sequence = ++previewSequence;
      if (selected.length && can("play")) socket.emit("game:preview", { room_id: activeRoom, request_id: sequence, action: { type: "play", cards: selected } });
      hint.refresh();
    }
    function renderJokers() {
      const rack = byId("Jokers");
      rack.replaceChildren();
      byId("JokerCount").textContent = `${view.jokers.length} / 5`;
      const empty = view.jokers.length === 0;
      rack.classList.toggle("hidden", empty);
      byId("JokerEmpty").classList.toggle("hidden", !empty);
      byId("JokerOrder").classList.toggle("hidden", empty);
      byId("JokerEmptyHint").textContent = view.phase === "shop"
        ? "Choose a Joker below, then Buy. It will appear here."
        : view.phase === "round_review"
          ? "Blind cleared. Open the shop to buy a Joker."
          : ["end_review", "game_over"].includes(view.phase)
            ? "This run ended with no Jokers owned."
            : "Clear a blind, then buy Jokers in the shop. They will appear here.";
      view.jokers.forEach((joker, slot) => {
        const data = view.catalog.jokers[joker.id];
        const node = document.createElement("button");
        node.type = "button";
        node.className = `balatro-joker${selectedJoker === slot ? " balatro-selected" : ""}`;
        node.disabled = !can("sell");
        node.innerHTML = `<span class="balatro-joker-icon" aria-hidden="true">${esc(data.icon)}</span><strong>${esc(data.name)}</strong><small class="balatro-joker-description">${esc(data.en)}</small>${data.effect === "bus" ? `<small>+${joker.counter} Mult</small>` : ""}<span class="balatro-price">Sell 💰${Math.max(1, Math.floor(data.cost / 2))}</span>`;
        describe(node, `joker-${slot}`, { zh: `${data.zh}。${data.text_zh} 当前累计 ${joker.counter}。点击后可出售或排序。`, en: `${data.name}. ${data.en} Current counter: ${joker.counter}. Select to sell or reorder.` });
        node.addEventListener("click", () => { selectedJoker = selectedJoker === slot ? null : slot; renderJokers(); });
        rack.appendChild(node);
      });
      const confirm = byId("JokerConfirm");
      confirm.replaceChildren();
      confirm.classList.toggle("hidden", selectedJoker === null || !can("sell"));
      if (selectedJoker !== null && view.jokers[selectedJoker]) {
        const slot = selectedJoker;
        const label = document.createElement("span");
        const data = view.catalog.jokers[view.jokers[slot].id];
        label.textContent = `${data.name} · ${data.en}`;
        const left = button("← Move", () => send({ type: "move_joker", slot, direction: -1 }), "confirm");
        const right = button("Move →", () => send({ type: "move_joker", slot, direction: 1 }), "confirm");
        left.disabled ||= slot === 0;
        right.disabled ||= slot === view.jokers.length - 1;
        confirm.append(label, left, right,
          button(`Sell 💰${Math.max(1, Math.floor(view.catalog.jokers[view.jokers[slot].id].cost / 2))}`, () => send({ type: "sell", slot }), "confirm"),
          button("Cancel", () => { selectedJoker = null; renderJokers(); }, "confirm"));
      }
    }
    function renderShop() {
      const shop = byId("Shop");
      shop.classList.toggle("hidden", view.phase !== "shop");
      if (view.phase !== "shop") return;
      const controls = byId("ShopControls");
      const reroll = button(`Reroll 💰${view.reroll_cost}`, () => send({ type: "reroll" }), "shop");
      reroll.disabled ||= !can("reroll") || view.money < view.reroll_cost;
      controls.replaceChildren(reroll, button("Next Blind →", () => send({ type: "leave_shop" }), "advance", true));
      const offers = byId("Offers");
      offers.replaceChildren();
      view.shop.forEach((offer, slot) => {
        const node = document.createElement("button");
        node.type = "button";
        node.className = `balatro-offer${selectedOffer === slot ? " balatro-selected" : ""}`;
        node.disabled = !offer || inFlight;
        if (!offer) node.textContent = "Sold";
        else {
          const data = offer.kind === "joker" ? view.catalog.jokers[offer.id] : view.catalog.hands[offer.id];
          const text = {
            zh: offer.kind === "joker" ? data.text_zh : `${data.zh}：基础筹码 +${data.chip_gain}，倍率 +${data.mult_gain}。等级 ${view.levels[offer.id]} → ${view.levels[offer.id] + 1}。`,
            en: offer.kind === "joker" ? data.en : `${data.name}: +${data.chip_gain} Chips, +${data.mult_gain} Mult. Level ${view.levels[offer.id]} → ${view.levels[offer.id] + 1}.`
          };
          node.innerHTML = `<span class="balatro-joker-icon" aria-hidden="true">${offer.kind === "joker" ? esc(data.icon) : "🪐"}</span><strong>${esc(offer.kind === "joker" ? data.name : data.planet)}</strong><small lang="zh-CN">${esc(text.zh)}</small><small lang="en">${esc(text.en)}</small><span class="balatro-price">💰${offer.cost}</span>`;
          describe(node, `offer-${slot}`, { zh: `${offer.kind === "joker" ? `${data.zh}。` : ""}${text.zh} 价格 ${offer.cost} 元。`, en: `${text.en} Costs $${offer.cost}.` });
          node.addEventListener("click", () => { selectedOffer = selectedOffer === slot ? null : slot; renderShop(); });
        }
        offers.appendChild(node);
      });
      const confirm = byId("ShopConfirm");
      confirm.replaceChildren();
      const offer = view.shop[selectedOffer];
      confirm.classList.toggle("hidden", !offer);
      if (offer) {
        const buy = button(`Buy 💰${offer.cost}`, () => send({ type: "buy", slot: selectedOffer }), "confirm", true);
        buy.disabled ||= view.money < offer.cost || (offer.kind === "joker" && view.jokers.length >= 5);
        const label = document.createElement("span");
        label.textContent = offer.kind === "joker" && view.jokers.length >= 5 ? "Joker slots full. Sell one first." : view.money < offer.cost ? "Not enough money." : "Purchase this card?";
        confirm.append(label, buy, button("Cancel", () => { selectedOffer = null; renderShop(); }, "confirm"));
      }
    }
    function renderReview() {
      const node = byId("Review");
      node.classList.toggle("hidden", !["round_review", "end_review", "game_over"].includes(view.phase));
      if (!["round_review", "end_review", "game_over"].includes(view.phase)) return;
      const round = view.history[view.history.length - 1];
      const final = view.phase !== "round_review";
      node.innerHTML = `<h3>${final ? (view.won ? "Run won!" : "Run complete") : "Blind cleared"}</h3><p>${number(round.score)} / ${number(round.target)} · ${round.success ? "Target reached" : "Target not reached"}</p><div class="balatro-payout">${[["Blind reward", "blind"], ["Unused hands", "hands"], ["Interest", "interest"], ["Total earned", "total"]].map(([label, key]) => `<div>${label}<strong>💰${round.payout[key]}</strong></div>`).join("")}</div>`;
      if (final) {
        const totals = document.createElement("p");
        totals.textContent = `${view.players[view.player_id].name} · ${view.history.filter((entry) => entry.success).length} / 24 blinds cleared · Total score ${number(view.total_score)} · Best hand ${number(view.best_hand)} · Money $${view.money}`;
        node.appendChild(totals);
      }
      const controls = document.createElement("div");
      controls.className = "balatro-inline";
      if (view.is_owner) {
        const type = view.phase === "game_over" ? "play_again" : final ? "confirm_end" : "next_round";
        controls.appendChild(button(type === "play_again" ? "Play Again" : final ? "Confirm Result" : "Open Shop →", () => send({ type }), "advance", true));
      }
      node.appendChild(controls);
    }
    function renderHand() {
      const playing = view.phase === "play";
      byId("HandSection").classList.toggle("hidden", !playing);
      if (!playing) return;
      const hand = [...view.hand].sort((first, second) => sort === "suit" ? first[0].localeCompare(second[0]) || Number(second.slice(1)) - Number(first.slice(1)) : Number(second.slice(1)) - Number(first.slice(1)) || first[0].localeCompare(second[0]));
      const rack = byId("Hand");
      rack.replaceChildren();
      byId("HandCount").textContent = `${view.hand_count} / ${view.hand_size}`;
      byId("Hands").textContent = `${view.hands_left} hands`;
      byId("Discards").textContent = `${view.discards_left} discards`;
      byId("DeckCount").textContent = `${view.deck_count} in deck`;
      if (!view.is_owner) rack.innerHTML = '<div class="balatro-empty">The player’s hand is private.</div>';
      hand.forEach((card) => {
        const node = document.createElement("button");
        const boss = view.blind === 2 ? view.catalog.bosses[view.boss] : null;
        const debuffed = boss?.suit === card[0];
        node.type = "button";
        node.className = `balatro-card${"HD".includes(card[0]) ? " balatro-red" : ""}${debuffed ? " balatro-debuffed" : ""}`;
        node.dataset.balatroCard = card;
        node.setAttribute("aria-label", `${cardName(card)}${debuffed ? " · Debuffed" : ""}`);
        node.disabled = !can("play");
        node.innerHTML = `<span class="balatro-rank">${ranks[Number(card.slice(1))] || card.slice(1)}</span><span class="balatro-suit" aria-hidden="true">${icons[card[0]]}</span><span class="balatro-card-label">${debuffed ? "Debuffed" : suits[card[0]]}</span>`;
        describe(node, `card-${card}`, { zh: `${cardName(card)}。${debuffed ? "本场失效，仍组成牌型但没有卡牌筹码和触发奖励。" : `计分时提供 ${Number(card.slice(1)) === 14 ? 11 : Math.min(10, Number(card.slice(1)))} 筹码。`} 点击选择或取消，最多选 5 张。`, en: `${cardName(card)}. ${debuffed ? "Debuffed: forms hands but gives no card Chips or card bonuses." : `Gives ${Number(card.slice(1)) === 14 ? 11 : Math.min(10, Number(card.slice(1)))} Chips when scoring.`} Select up to five cards.` });
        node.addEventListener("click", () => {
          if (selected.includes(card)) selected = selected.filter((entry) => entry !== card);
          else if (selected.length < 5) selected.push(card);
          updateSelection();
        });
        rack.appendChild(node);
      });
      updateSelection();
    }
    function render() {
      if (!view) return;
      hint.refresh();
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Ante").textContent = `${view.ante} / 8`;
      byId("Target").textContent = number(view.target);
      byId("Score").textContent = number(view.round_score);
      byId("Money").textContent = `$${view.money}`;
      byId("Progress").value = Math.min(100, view.round_score * 100 / view.target);
      const boss = view.catalog.bosses[view.boss];
      byId("BlindCaption").textContent = `ANTE ${view.ante} · ${["SMALL BLIND", "BIG BLIND", "BOSS BLIND"][view.blind]}`;
      byId("BlindTitle").textContent = view.blind === 2 ? boss.name : ["Small Blind", "Big Blind"][view.blind];
      byId("BlindEffect").textContent = view.blind === 2 ? boss.en : `Reward $${view.reward} · Upcoming Boss: ${boss.name}`;
      describe(byId("BlindTitle"), "blind-details", { zh: view.blind === 2 ? `${boss.zh}。${boss.text_zh}` : `本盲注奖励 ${view.reward} 元。接下来的 Boss 是${boss.zh}。${boss.text_zh}`, en: view.blind === 2 ? `${boss.name}. ${boss.en}` : `Reward $${view.reward}. Upcoming Boss: ${boss.name}. ${boss.en}` });
      byId("BlindTitle").dataset.balatroTip = "blind-details";
      byId("BlindControls").replaceChildren();
      if (can("start_blind")) byId("BlindControls").appendChild(button("Select Blind →", () => send({ type: "start_blind" }), "advance", true));
      renderJokers();
      renderShop();
      renderReview();
      renderHand();
      byId("Levels").innerHTML = Object.entries(view.catalog.hands).map(([key, data]) => {
        const level = view.levels[key];
        return `<div class="balatro-level" data-balatro-explain="levels" data-balatro-tip="levels" tabindex="0"><span>${esc(data.name)} · Lv.${level}</span><span>${data.chips + (level - 1) * data.chip_gain} × ${data.mult + (level - 1) * data.mult_gain}<br>${view.played[key]} played</span></div>`;
      }).join("");
      const last = view.last_hand;
      byId("LastHand").classList.toggle("hidden", !last);
      if (last) byId("LastHand").innerHTML = `<h3>${esc(view.catalog.hands[last.kind].name)} · ${number(last.score)}</h3><p>${last.cards.map(cardName).join(" · ")}<br>${number(last.chips)} Chips × ${number(last.mult)} Mult</p><details><summary>Scoring breakdown</summary><div class="balatro-steps">${last.steps.map((step) => `<div><span>${esc(view.catalog.hands[step.source]?.name || view.catalog.jokers[step.source]?.name || cardName(step.source))}</span><span>${number(step.chips)} × ${number(step.mult)}</span></div>`).join("")}</div></details>`;
      byId("History").innerHTML = view.history.map((round) => `<p>Ante ${round.ante} · ${["Small", "Big", "Boss"][round.blind]} · ${number(round.score)} / ${number(round.target)} · ${round.success ? "Cleared" : "Failed"} · +$${round.payout.total}</p>`).join("");
      byId("Log").innerHTML = [...view.log].reverse().map((entry) => `<li>${esc(entry)}</li>`).join("");
      explain.refresh();
    }
    function syncRoom(room) {
      const active = room?.game_type === "balatro";
      const lobby = active && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      byId("Deck").disabled = !lobby;
      if (!active) {
        resetSelection();
        hideTooltip();
        explain.exit();
        help.close();
        hint.close();
        activeRoom = null;
        view = null;
        return;
      }
      if (activeRoom !== room.room_id || lobby) {
        hint.close();
        help.close();
        if (activeRoom !== room.room_id) byId("Deck").value = room.game_config?.deck || "red";
        activeRoom = room.room_id;
        view = null;
        inFlight = false;
        resetSelection();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
    }
    function renderState(data) {
      if (data?.game_type !== "balatro" || !data.view || data.room_id !== currentRoomState?.room_id) return;
      activeRoom = data.room_id;
      view = data.view;
      clearTimeout(requestTimer);
      inFlight = false;
      resetSelection();
      hideTooltip();
      byId("ConfigBox").classList.add("hidden");
      byId("ConfigBox").setAttribute("aria-hidden", "true");
      byId("Deck").value = view.config.deck;
      updateCatalog();
      render();
    }
    function showTooltip(node) {
      if (!node || explain.isActive() || node.closest("button, summary, select, input")) return;
      const entry = explanations[node.dataset.balatroTip];
      if (!entry) return;
      const tooltip = byId("Tooltip");
      tooltip.textContent = entry[window.obgHelpLang()] || entry.en;
      tooltip.classList.remove("hidden");
      const box = node.getBoundingClientRect();
      tooltip.style.left = `${Math.max(12, Math.min(innerWidth - tooltip.offsetWidth - 12, box.left))}px`;
      tooltip.style.top = `${Math.max(12, Math.min(innerHeight - tooltip.offsetHeight - 12, box.bottom + 8))}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }
    byId("HelpBtn").addEventListener("click", () => { hint.close(); explain.exit(); hideTooltip(); updateCatalog(); help.open(); });
    byId("HintBtn").addEventListener("click", () => hint.open());
    byId("ExplainBtn").addEventListener("click", () => { hint.close(); hideTooltip(); explain.toggle(); });
    byId("PlayBtn").addEventListener("click", () => send({ type: "play", cards: [...selected] }));
    byId("DiscardBtn").addEventListener("click", () => send({ type: "discard", cards: [...selected] }));
    byId("SortRankBtn").addEventListener("click", () => { sort = "rank"; renderHand(); });
    byId("SortSuitBtn").addEventListener("click", () => { sort = "suit"; renderHand(); });
    panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTooltip(event.target.closest("[data-balatro-tip]")); });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-balatro-tip]")) hideTooltip(); });
    panel.addEventListener("focusin", (event) => showTooltip(event.target.closest("[data-balatro-tip]")));
    document.addEventListener("pointerdown", (event) => {
      if (!panel.contains(event.target)) return;
      suppressClick = false;
      gesture = { startX: event.clientX, startY: event.clientY, touch: event.pointerType === "touch", moved: false };
    }, true);
    document.addEventListener("pointermove", (event) => {
      if (gesture && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 10) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture) return;
      suppressClick = gesture.moved;
      if (!gesture.moved && gesture.touch) showTooltip(event.target.closest("[data-balatro-tip]"));
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!view || event.target.closest("button, summary, details, [data-balatro-tip], .balatro-confirm")) return;
      resetSelection();
      renderJokers();
      renderShop();
      if (view.phase === "play") updateSelection();
    }, true);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTooltip();
      resetSelection();
      if (view) { renderJokers(); renderShop(); if (view.phase === "play") updateSelection(); }
    });
    window.addEventListener("scroll", hideTooltip, true);
    socket.on("room:state", syncRoom);
    socket.on("game:preview", (data) => {
      if (data.room_id !== activeRoom || data.request_id !== previewSequence || !selected.length) return;
      const result = data.preview;
      if (result.error) byId("Preview").textContent = result.error;
      else byId("Preview").innerHTML = `${esc(view.catalog.hands[result.kind].name)} · Lv.${result.level}<br><strong>${number(result.chips)} × ${number(result.mult)} = ${number(result.score)}</strong>`;
    });
    socket.on("system:error", () => { if (inFlight) { clearTimeout(requestTimer); inFlight = false; render(); } });
    window.getBalatroConfig = () => ({ deck: byId("Deck").value });
    window.renderBalatroGameState = renderState;
    window.showBalatroHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) { byId("ConfigBox").classList.add("hidden"); byId("ConfigBox").setAttribute("aria-hidden", "true"); hideTooltip(); explain.exit(); help.close(); hint.close(); }
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && currentRoomState?.game_type === "balatro" && currentRoomState.status !== "lobby") renderState(lastGameStatePayload);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
