(function () {
  "use strict";

  const GAME_ID = "gamblers_game";
  const COLORS = ["red", "blue", "green", "yellow"];
  const COLOR_META = {
    red: { icon: "🐕", zh: "红色", en: "Red" },
    blue: { icon: "🎮", zh: "蓝色", en: "Blue" },
    green: { icon: "⚛", zh: "绿色", en: "Green" },
    yellow: { icon: "🍴", zh: "黄色", en: "Yellow" }
  };
  const SEAT_MARKS = ["●", "▲", "■", "◆", "★"];
  const SEAT_CLASSES = ["gg-seat-0", "gg-seat-1", "gg-seat-2", "gg-seat-3", "gg-seat-4"];

  function byId(suffix) {
    return document.getElementById("gamblersGame" + suffix);
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character]);
  }

  function lang() {
    return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
  }

  function text(zh, en) {
    return lang() === "en" ? en : zh;
  }

  function colorName(color) {
    return COLOR_META[color][lang()];
  }

  function describeCard(card) {
    const parts = Object.entries(card.stickers || {}).map(([color, amount]) => `${colorName(color)}×${amount}`);
    const stickers = parts.join("+");
    const flip = card.flip ? text("，带翻转符号（打出时翻转该颜色波动卡）", ", carries a flip symbol (flips that colour's volatility card when played)") : "";
    return `${text("股票卡：", "Stock card: ")}${stickers}${flip}`;
  }

  let view = null;
  let activeRoom = null;
  let selection = [];
  let doubleOpen = false;
  let inFlight = false;
  let requestTimer = null;
  let tooltipTimer = null;
  let gesture = null;
  let suppressClick = false;

  const explanations = {
    round: { zh: "当前是第几轮。每一轮开始时所有人各押 1 枚赌注(♥)、各拿 1 张底仓，并暗置与人数相同的黑天鹅事件。", en: "The current round. Every round everyone bets one token (♥), takes one base card, and face-down black swan cards equal to the player count are laid out." },
    pot: { zh: "底池(♥)是场上所有的赌注标记。成功撤退的人拿回自己的赌注，最后一名成功撤退的人拿走底池里剩下的全部。", en: "The pot (♥) holds every bet token on the table. A player who retires takes back their own tokens, and the last player to retire takes everything left in the pot." },
    deck: { zh: "牌堆里还剩多少张股票卡。增持时从牌堆顶摸 1 张进市场。牌堆用完后会把弃牌堆洗回去。", en: "How many stock cards remain in the deck. Buying draws the top card into the market. When the deck runs out the discard pile is shuffled back in." },
    swans: { zh: "黑天鹅事件是暗置的股票卡。抛售时翻开 1 张进市场，本轮最后一名玩家抛售时要把剩下的全部翻开。它们的翻转符号不会触发。", en: "Black swan events are face-down stock cards. Selling flips one into the market, and the last player of the round flips all that remain. Their flip symbols never trigger." },
    discard: { zh: "弃牌堆里的卡牌数。成功撤退后从市场移除的卡牌、失败时弃掉的底仓和黑天鹅事件都进这里。", en: "Cards in the discard pile. Market cards removed after a retreat, plus base and black swan cards discarded on a failure, all go here." },
    turn: { zh: "现在轮到谁行动，以及当前阶段。增持摸牌、抛售翻黑天鹅，危险行情必须打出底仓。", en: "Whose turn it is and the current phase. Buying draws a card, selling flips a black swan, and a dangerous market forces you to play your base card." },
    volatility: { zh: "四张股票波动卡。数值是市场最多能容纳的该颜色股票数，超过即崩盘。同时有两只及以上崩盘就是危险行情。2–3 人用低面，4–5 人用高面，翻转符号会把它翻面。", en: "The four volatility cards. The number is how many stickers of that colour the market can hold before it crashes. Two or more crashed colours at once make a dangerous market. 2–3 players use the low side, 4–5 the high side, and flip symbols turn a card over." },
    market: { zh: "市场里已经翻开的股票卡。每张卡上的贴纸按颜色计入对应股票的数量，崩盘判定只看贴纸总数，不看卡牌张数。", en: "The face-up stock cards in the market. Stickers count toward their colour's total, and crash checks use sticker totals rather than card counts." },
    players: { zh: "所有玩家的钱(💰)、赌注(♥)、本轮状态和底仓。底仓只有你自己能看到牌面，别人只能看到你还持有底仓。", en: "Every player's money (💰), bet tokens (♥), round status and base card. Only you can see your own base card face; others just show whether they still hold one." },
    log: { zh: "本局最近发生的行动记录。", en: "A log of the most recent actions in this game." },
    buy: { zh: "增持股票：从牌堆摸 1 张股票卡进市场，然后检查崩盘。安全则轮到下一位；危险则必须打出底仓。", en: "Buy more: draw the top stock card into the market, then check for crashes. Safe passes the turn, dangerous forces you to play your base card." },
    sell: { zh: "抛售股票：翻开 1 张黑天鹅事件进市场（最后一名玩家翻全部），然后检查崩盘。安全就成功撤退并结算收益。", en: "Sell: flip one black swan card into the market (the last player flips all), then check for crashes. Safe means a successful retreat with income." },
    double: { zh: "加倍押注：有人离场后，每轮一次，在你的回合额外押 1 或 2 枚赌注(♥)并必须增持。成功撤退时收益倍数变为 ×2 或 ×3。", en: "Double: after someone has left, once per round, add one or two bet tokens (♥) on your turn and you must buy. A successful retreat then pays ×2 or ×3." },
    double1: { zh: "额外押 1 枚赌注(♥)，本轮收益 ×2，然后必须增持。", en: "Add one bet token (♥) for a ×2 payout this round, then you must buy." },
    double2: { zh: "额外押 2 枚赌注(♥)，本轮收益 ×3，然后必须增持。", en: "Add two bet tokens (♥) for a ×3 payout this round, then you must buy." },
    remove: { zh: "成功撤退后，从市场移除与初始收益相同张数的卡牌，由你选择。", en: "After a successful retreat, remove as many market cards as your base income, chosen by you." },
    next_round: { zh: "确认本轮结果。所有玩家都确认后才会开始下一轮。", en: "Acknowledge this round. The next round starts only after every player confirms." },
    confirm_end: { zh: "确认终局得分。所有玩家确认后可以在 Room Control 里 Play Again。", en: "Confirm the final scores. Play Again appears in Room Control after everyone confirms." },
    summary: { zh: "本轮结算：每个人的结果、收益构成，以及底池(♥)归谁。", en: "Round settlement: everyone's result, income breakdown and who takes the pot (♥)." },
    final: { zh: "终局结算：钱(💰)加上每枚剩余赌注(♥)兑换的 3 块，总额最高者获胜，相同则共享胜利。", en: "Final scoring: money (💰) plus 3 per remaining bet token (♥). The highest total wins, and ties share the win." },
    base: { zh: "底仓是你每轮拿到的一张股票卡。危险行情时必须打出它，抵扣市场中对应颜色的股票；不用它则撤退时多拿 1 块。", en: "Your base card is the stock card dealt to you each round. A dangerous market forces you to play it to cancel matching stickers in the market, and keeping it earns 1 extra coin when you retire." },
    crash: { zh: "崩盘标记：这一颜色的股票数已经超过波动卡数值。", en: "Crash marker: this colour's sticker count already exceeds its volatility card." }
  };

  const HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "赌狗的游戏", en: "A Gambler's Game" },
    basic: {
      win: {
        zh: "有人输光 3 枚赌注(♥)的那一轮就是最后一轮，终局每枚剩余赌注(♥)兑换 3 块，加上手里的钱(💰)最多者获胜。",
        en: "The round in which someone loses all three bet tokens (♥) is the last one. Every remaining token (♥) is worth 3 coins at the end, and the most money (💰) in total wins."
      },
      turn: {
        zh: "轮到你时选择增持（从牌堆摸 1 张进市场）或抛售（翻开 1 张黑天鹅事件进市场），然后检查崩盘。",
        en: "On your turn choose to buy more (draw one card into the market) or to sell (flip one black swan card into the market), then check for crashes."
      },
      key: {
        zh: "市场里同时有两只股票崩盘就是危险行情，这时必须打出底仓(🃏)抵扣，赌的是多留一轮多赚一点，还是在崩盘前脱身。",
        en: "Two crashed stocks at once make a dangerous market and force you to play your base card (🃏). You weigh one more round of profit against getting out before the crash."
      }
    },
    sections: [
      {
        id: "cards",
        label: { zh: "牌与图标", en: "Cards and icons" },
        html: {
          zh: "<p>四张股票波动卡(🐕红色、🎮蓝色、⚛绿色、🍴黄色)决定市场最多能容纳多少只对应颜色的股票。2–3 人时低面朝上（5、6、7、8），4–5 人时高面朝上（7、8、9、10）。</p><p>48 张股票卡上印着 1 到 4 枚贴纸，可能同色也可能混色。某颜色在市场里的贴纸总数超过波动卡数值，这只股票就崩盘。卡牌张数和贴纸数不是一回事，崩盘只看贴纸。</p><p>带翻转符号(🔄)的股票卡从牌堆被打进市场时，把对应颜色的波动卡翻面。底仓手牌和黑天鹅事件上的翻转符号不会触发。</p><p>每人 3 枚赌注(♥)，钱币用 💰 表示。每轮开始时每人押 1 枚赌注(♥)进底池，各拿 1 张股票卡作底仓(🃏)，并暗置与人数相同的黑天鹅事件。</p>",
          en: "<p>Four volatility cards (🐕 red, 🎮 blue, ⚛ green, 🍴 yellow) set how many stickers of that colour the market can hold. With 2–3 players the low side is up (5, 6, 7, 8), with 4–5 players the high side (7, 8, 9, 10).</p><p>The 48 stock cards carry one to four stickers, sometimes one colour and sometimes mixed. When a colour's sticker total in the market exceeds its volatility value, that stock crashes. Card count and sticker count are different, and only stickers matter.</p><p>A stock card with a flip symbol (🔄) turns over the matching volatility card when it is played into the market from the deck. Flip symbols on base cards and black swan cards never trigger.</p><p>Everyone starts with three bet tokens (♥) and money is shown as 💰. Each round everyone bets one token (♥) into the pot, takes one stock card as a base card (🃏), and face-down black swan cards equal to the player count are laid out.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "增持与抛售", en: "Buying and selling" },
        html: {
          zh: "<p>增持：从牌堆摸 1 张股票卡进市场，然后检查崩盘。安全行情就交给顺时针下一位玩家。危险行情则必须打出底仓(🃏)，它能抵扣市场中对应颜色的股票。抵扣后恢复安全，就再翻开 1 张黑天鹅事件，仍然安全才算成功撤退并结算收益。抵扣后仍然危险，或者翻出的黑天鹅事件让行情重新变危险，都算失败。</p><p>抛售：翻开 1 张黑天鹅事件进市场，然后检查崩盘。安全行情直接成功撤退。危险行情同样必须打出底仓(🃏)，抵扣后安全就成功撤退，仍然危险则失败。本轮最后一名玩家抛售时，要把剩下的黑天鹅事件全部翻开。</p><p>失败的人失去本轮的赌注(♥)，弃掉底仓和这次翻出的黑天鹅事件，市场恢复到行动前的状态。</p>",
          en: "<p>Buy more: draw one stock card into the market and check for crashes. A safe market passes the turn clockwise. A dangerous market forces you to play your base card (🃏), which cancels matching stickers in the market. If that restores safety you flip one black swan card, and only if it is still safe do you retire with income. Still dangerous after the base card, or dangerous again after the black swan card, means failure.</p><p>Sell: flip one black swan card into the market and check for crashes. Safe means a successful retreat. Dangerous forces your base card (🃏) as well, safe after the offset is a retreat and still dangerous is a failure. The last player of the round flips every remaining black swan card.</p><p>A player who fails loses this round's bet tokens (♥), discards the base card and the black swan cards just flipped, and the market returns to its state before the action.</p>"
        }
      },
      {
        id: "crash",
        label: { zh: "崩盘与底仓", en: "Crashes and the base card" },
        html: {
          zh: "<p>崩盘：某颜色的贴纸总数超过该颜色波动卡数值。场上只有一只股票崩盘仍是安全行情，同时有两只或更多崩盘才是危险行情。</p><p>底仓(🃏)是你自己的手牌，只有你能看到牌面。危险行情时必须打出它，把它上面的贴纸从市场对应颜色的计数里扣掉。打出的底仓随后弃掉，本轮不能再用。</p><p>底仓手牌和黑天鹅事件上的翻转符号(🔄)不会触发，只有从牌堆摸进市场的卡牌才会触发翻转。波动卡翻面后一直保持到下一轮。</p>",
          en: "<p>Crash: a colour's sticker total exceeds its volatility value. One crashed stock is still a safe market, while two or more at once make a dangerous market.</p><p>The base card (🃏) is your private hand card. A dangerous market forces you to play it, subtracting its stickers from the matching colours in the market. A played base card is discarded and cannot be used again this round.</p><p>Flip symbols (🔄) on base cards and black swan cards never trigger, only cards drawn from the deck into the market do. A flipped volatility card stays flipped into the next round.</p>"
        }
      },
      {
        id: "income",
        label: { zh: "收益与加倍", en: "Income and doubling" },
        html: {
          zh: "<p>成功撤退后立刻结算三种收益。初始收益等于市场股票卡牌张数除以剩余人数（向下取整，剩余人数包含正在结算的你）。底仓收益是底仓(🃏)没用过时得到的 1 块。赌注收益是本轮的倍数，没有加倍押注就是 ×1。</p><p>本轮最终收益等于初始收益加底仓收益，再乘以赌注收益。结算后你拿回自己本轮押的全部赌注(♥)，并从市场移除与初始收益相同张数的卡牌，由你选择。</p><p>加倍押注：有人离场之后，每轮一次，你可以在自己的回合额外押 1 枚或 2 枚赌注(♥)，然后必须增持。成功撤退时倍数变成 ×2 或 ×3，失败则多丢这 1 枚或 2 枚。</p>",
          en: "<p>A successful retreat settles three kinds of income at once. Base income is the number of market cards divided by the number of remaining players, rounded down, counting yourself. Base-card income is 1 coin when your base card (🃏) was never played. Bet income is the round multiplier, ×1 without doubling.</p><p>Your round income is base income plus base-card income, multiplied by the bet multiplier. You then take back every token (♥) you bet this round and remove as many market cards as your base income, chosen by you.</p><p>Doubling: after someone has left, once per round you may add one or two bet tokens (♥) on your turn, and then you must buy. A successful retreat pays ×2 or ×3, and a failure loses those extra tokens as well.</p>"
        }
      },
      {
        id: "rounds",
        label: { zh: "轮次与终局", en: "Rounds and the endgame" },
        html: {
          zh: "<p>所有人撤退或失败后本轮结束。最后一名成功撤退的玩家拿走底池(♥)里剩下的全部赌注标记。如果这一轮没有人成功撤退，底池原样留到下一轮。</p><p>每一轮第一个离场的玩家成为下一轮的起始玩家。每一轮结束后所有人点击 Next Round 才会开始下一轮。</p><p>有人输光赌注(♥)的那一轮就是最后一轮。终局每枚剩余赌注(♥)兑换 3 块，加上手里的钱(💰)最多者获胜，相同则共享胜利。所有玩家确认终局得分后，可以在 Room Control 里 Play Again。</p>",
          en: "<p>The round ends once everyone has retired or failed. The last player to retire successfully takes every token (♥) left in the pot. If nobody retired this round, the pot stays for the next one.</p><p>The first player to leave each round starts the next round. Every round waits for all players to click Next Round.</p><p>The round in which someone loses their last token (♥) is the final round. Each remaining token (♥) is worth 3 coins, and the most money (💰) in total wins, with ties sharing the win. After everyone confirms the final scores, use Play Again in Room Control.</p>"
        }
      },
      {
        id: "hints",
        label: { zh: "局势提示", en: "Hints" },
        html: {
          zh: "<p>Hint 在问号左边，按当前局势把合法行动排出优先级并说明理由。它只使用公开局势和牌组构成，不读取牌堆顺序，也不会替你行动。概率是按未知牌逐张枚举得到的估计，实际结果仍取决于牌堆顺序。</p>",
          en: "<p>Hint sits left of Help. It ranks your legal actions for the current position and explains each one. It uses only public state and the known deck list, never the deck order, and never acts for you. Probabilities come from enumerating the unknown cards, so the real outcome still depends on the deck order.</p>"
        }
      }
    ]
  };

  let help = { open() {}, close() {} };
  let explain = { exit() {}, toggle() {}, refresh() {}, isActive: () => false };

  function playerName(playerId) {
    const player = view?.players.find((entry) => entry.player_id === playerId);
    return player ? player.name || player.player_id : text("玩家", "Player");
  }

  function self() {
    return view?.players.find((player) => player.player_id === view.you) || null;
  }

  function can(type) {
    return Boolean(view && view.legal_actions.includes(type) && !inFlight);
  }

  function send(type, fields) {
    if (!can(type)) return;
    inFlight = true;
    selection = [];
    doubleOpen = false;
    hideTooltip();
    clearTimeout(requestTimer);
    requestTimer = setTimeout(() => { inFlight = false; render(); }, 6000);
    sendAction({ type, step: view.step, ...(fields || {}) });
    render();
  }

  function hideTooltip() {
    clearTimeout(tooltipTimer);
    byId("Tooltip")?.classList.add("hidden");
  }

  function showTooltip(node) {
    if (!node || explain.isActive() || node.closest("button, select, label")) return;
    const description = explanations[node.dataset.ggTip];
    if (!description) return;
    const tooltip = byId("Tooltip");
    tooltip.textContent = description[lang()] || description.zh;
    tooltip.classList.remove("hidden");
    const bounds = node.getBoundingClientRect();
    tooltip.style.left = `${Math.max(8, Math.min(innerWidth - tooltip.offsetWidth - 8, bounds.left))}px`;
    tooltip.style.top = `${Math.max(8, Math.min(innerHeight - tooltip.offsetHeight - 8, bounds.bottom + 6))}px`;
    clearTimeout(tooltipTimer);
    tooltipTimer = setTimeout(hideTooltip, 3000);
  }

  function cardElement(card, options) {
    const node = document.createElement(options.selectable ? "button" : "div");
    node.className = "gg-card" + (options.isNew ? " is-new" : "") + (options.selected ? " is-selected" : "");
    if (options.selectable) node.type = "button";
    node.dataset.cardId = card.id;
    node.dataset.ggExplain = "card_" + card.id;
    node.dataset.ggTip = "card_" + card.id;
    node.tabIndex = 0;
    explanations["card_" + card.id] = { zh: describeCard(card), en: describeCard(card) };
    COLORS.forEach((color) => {
      const amount = card.stickers[color] || 0;
      for (let index = 0; index < amount; index += 1) {
        const sticker = document.createElement("span");
        sticker.className = "gg-sticker gg-" + color;
        sticker.textContent = COLOR_META[color].icon;
        node.appendChild(sticker);
      }
    });
    if (card.flip) {
      const flip = document.createElement("span");
      flip.className = "gg-flip";
      flip.textContent = "🔄";
      node.appendChild(flip);
    }
    node.setAttribute("aria-label", describeCard(card));
    return node;
  }

  function renderStatus() {
    byId("Round").textContent = text("第 ", "Round ") + view.round + text(" 轮", "");
    byId("Pot").textContent = text("底池 ", "Pot ") + "♥" + view.pot;
    byId("Deck").textContent = text("牌堆 ", "Deck ") + view.deck_count;
    byId("Swans").textContent = text("黑天鹅 ", "Black swans ") + view.black_swan_count;
    byId("Discard").textContent = text("弃牌 ", "Discard ") + view.discard_count;
  }

  function renderTurn() {
    let line;
    if (view.game_over) {
      line = text("胜者：", "Winner: ") + (view.winner || []).map(playerName).join("、");
    } else if (view.phase === "final_review") {
      line = text("最后一轮结束，请确认终局得分。", "Final round complete. Confirm the final scores.");
    } else if (view.phase === "round_end") {
      line = text("本轮结束，请查看结算后继续。", "Round complete. Review the settlement and continue.");
    } else if (view.phase === "remove") {
      const pending = view.pending || {};
      line = pending.player_id === view.you
        ? text(`从市场选择 ${pending.count} 张卡牌移除。`, `Choose ${pending.count} market card(s) to remove.`)
        : text(`${playerName(pending.player_id)} 正在选择要移除的卡牌。`, `${playerName(pending.player_id)} is choosing cards to remove.`);
    } else if (view.current_turn === view.you) {
      line = text("轮到你：增持或抛售。", "Your turn: buy more or sell.");
    } else {
      line = text(`${playerName(view.current_turn)} 正在行动。`, `${playerName(view.current_turn)} is acting.`);
    }
    byId("Turn").textContent = line;
    byId("Turn").classList.toggle("is-mine", view.current_turn === view.you && view.phase === "action");
  }

  function renderVolatility() {
    const wrap = byId("Volatility");
    wrap.replaceChildren();
    COLORS.forEach((color) => {
      const info = view.volatility[color];
      const crashed = view.crashed.includes(color);
      const node = document.createElement("div");
      node.className = "gg-vol gg-" + color + (crashed ? " is-crashed" : "");
      node.dataset.ggExplain = "vol_" + color;
      node.dataset.ggTip = "vol_" + color;
      node.tabIndex = 0;
      const key = "vol_" + color;
      explanations[key] = {
        zh: `${colorName(color)}波动卡：现在朝上的是${info.side === "low" ? "低面" : "高面"} ${info.value}，市场里该颜色已有 ${view.counts[color]} 只股票${crashed ? "，已经崩盘" : ""}。`,
        en: `${colorName(color)} volatility card: the ${info.side} side ${info.value} is up, and the market holds ${view.counts[color]} stickers of this colour${crashed ? ", which has crashed" : ""}.`
      };
      node.innerHTML = `<span class="gg-vol-icon">${COLOR_META[color].icon}</span>`
        + `<span class="gg-vol-name">${escapeHtml(colorName(color))}</span>`
        + `<strong class="gg-vol-value">${info.value}</strong>`
        + `<span class="gg-vol-count">${view.counts[color]}/${info.value}</span>`
        + `<span class="gg-vol-side">${info.side === "low" ? text("低面", "low") : text("高面", "high")}</span>`
        + (crashed ? `<span class="gg-vol-crash">💥</span>` : "");
      wrap.appendChild(node);
    });
    byId("MarketState").textContent = view.dangerous
      ? text("危险行情", "Dangerous market")
      : view.crashed.length ? text("安全行情（1 只崩盘）", "Safe market (1 crashed)") : text("安全行情", "Safe market");
    byId("MarketState").classList.toggle("is-danger", view.dangerous);
  }

  function renderMarket() {
    const wrap = byId("Market");
    wrap.replaceChildren();
    const pending = view.pending || {};
    const choosing = view.phase === "remove" && pending.player_id === view.you;
    const lastIds = new Set((view.last_action?.cards || []).map((card) => card.id));
    if (!view.market.length) {
      const empty = document.createElement("p");
      empty.className = "gg-empty";
      empty.textContent = text("市场还是空的。", "The market is empty.");
      wrap.appendChild(empty);
    }
    view.market.forEach((card) => {
      const node = cardElement(card, { selectable: choosing, isNew: lastIds.has(card.id), selected: selection.includes(card.id) });
      if (choosing) {
        node.addEventListener("click", () => {
          if (selection.includes(card.id)) selection = selection.filter((id) => id !== card.id);
          else if (selection.length < pending.count) selection = [...selection, card.id];
          renderMarket();
          renderActions();
        });
      }
      wrap.appendChild(node);
    });
  }

  function renderActions() {
    const wrap = byId("Actions");
    wrap.replaceChildren();
    if (view.game_over || view.phase === "round_end" || view.phase === "final_review") return;
    if (view.phase === "remove") {
      const pending = view.pending || {};
      if (pending.player_id !== view.you) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gg-btn gg-btn-primary";
      button.dataset.ggExplain = "remove";
      button.dataset.ggAction = "remove";
      button.disabled = selection.length !== pending.count || inFlight;
      button.textContent = text(`移除选中的 ${pending.count} 张卡牌`, `Remove ${pending.count} selected card(s)`);
      button.addEventListener("click", () => send("remove", { card_ids: selection.slice() }));
      wrap.appendChild(button);
      return;
    }
    if (view.phase !== "action" || view.current_turn !== view.you) return;
    const buy = document.createElement("button");
    buy.type = "button";
    buy.className = "gg-btn gg-btn-primary";
    buy.dataset.ggExplain = "buy";
    buy.dataset.ggAction = "buy";
    buy.disabled = !can("buy");
    buy.textContent = text("增持 · 摸 1 张", "Buy more · draw 1");
    buy.addEventListener("click", () => send("buy"));
    const sell = document.createElement("button");
    sell.type = "button";
    sell.className = "gg-btn";
    sell.dataset.ggExplain = "sell";
    sell.dataset.ggAction = "sell";
    sell.disabled = !can("sell");
    sell.textContent = text("抛售 · 翻黑天鹅", "Sell · flip a black swan");
    sell.addEventListener("click", () => send("sell"));
    wrap.append(buy, sell);
    if (view.legal_actions.includes("double")) {
      const mine = self();
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "gg-btn gg-btn-ghost";
      toggle.dataset.ggExplain = "double";
      toggle.dataset.ggAction = "double";
      toggle.disabled = inFlight;
      toggle.setAttribute("aria-expanded", String(doubleOpen));
      toggle.textContent = text("加倍押注", "Double");
      toggle.addEventListener("click", () => { doubleOpen = !doubleOpen; renderActions(); });
      wrap.appendChild(toggle);
      if (doubleOpen) {
        const panel = document.createElement("div");
        panel.className = "gg-double";
        [1, 2].forEach((extra) => {
          if (mine.bets < extra) return;
          const option = document.createElement("button");
          option.type = "button";
          option.className = "gg-btn gg-btn-primary";
          option.dataset.ggExplain = "double" + extra;
          option.dataset.ggAction = "double-" + extra;
          option.disabled = inFlight;
          option.textContent = text(`+${extra} ♥ → ×${extra + 1} 并增持`, `+${extra} ♥ → ×${extra + 1} and buy`);
          option.addEventListener("click", () => send("double", { extra }));
          panel.appendChild(option);
        });
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "gg-btn gg-btn-ghost";
        cancel.textContent = "Cancel";
        cancel.dataset.ggAction = "double-cancel";
        cancel.addEventListener("click", () => { doubleOpen = false; renderActions(); });
        panel.appendChild(cancel);
        wrap.appendChild(panel);
      }
    }
  }

  function renderPlayers() {
    const wrap = byId("Players");
    wrap.replaceChildren();
    const ordered = view.players.slice().sort((first, second) => Number(second.player_id === view.you) - Number(first.player_id === view.you) || first.seat - second.seat);
    ordered.forEach((player) => {
      const me = player.player_id === view.you;
      const node = document.createElement("div");
      node.className = "gg-player" + (me ? " is-self" : "") + (player.player_id === view.current_turn && view.phase === "action" ? " is-turn" : "") + (player.status !== "active" ? " is-out" : "");
      node.dataset.ggExplain = "player_" + player.player_id;
      node.dataset.ggTip = "player_" + player.player_id;
      node.tabIndex = 0;
      const result = player.round_result;
      const statusText = player.status === "active"
        ? text("在场", "In play")
        : result && result.outcome === "retired"
          ? text(`已撤退 +${result.income}`, `Retired +${result.income}`)
          : text("失败", "Failed");
      explanations["player_" + player.player_id] = {
        zh: `${player.name}：钱 ${player.money}，持有赌注 ${player.bets} 枚，本轮已押 ${player.round_bet} 枚，${statusText}。`,
        en: `${player.name}: money ${player.money}, ${player.bets} bet token(s) held, ${player.round_bet} bet this round, ${statusText}.`
      };
      const mark = document.createElement("span");
      mark.className = "gg-mark " + SEAT_CLASSES[player.seat % SEAT_CLASSES.length];
      mark.textContent = SEAT_MARKS[player.seat % SEAT_MARKS.length];
      const name = document.createElement("span");
      name.className = "gg-name";
      name.textContent = (player.name || player.player_id) + (me ? text("（你）", " (you)") : "") + (player.is_bot ? text("（机器人）", " (bot)") : "");
      const money = document.createElement("span");
      money.className = "gg-money";
      money.textContent = "💰" + player.money;
      const bets = document.createElement("span");
      bets.className = "gg-bets";
      bets.textContent = "♥" + player.bets;
      const status = document.createElement("span");
      status.className = "gg-status";
      status.textContent = statusText;
      const base = document.createElement("span");
      base.className = "gg-base";
      base.dataset.ggExplain = "base";
      if (player.base) base.appendChild(cardElement(player.base, { selectable: false }));
      else base.textContent = player.base_used ? text("底仓已打出", "base card played") : text("无底仓", "no base card");
      node.append(mark, name, money, bets, status, base);
      wrap.appendChild(node);
    });
  }

  function resultLine(player) {
    const result = player.round_result;
    if (!result) return text("没有行动", "no action");
    if (result.outcome === "failed") return text(`失败，失去 ♥${result.lost_bets}`, `failed, lost ♥${result.lost_bets}`);
    return text(`撤退 +${result.income}（初始 ${result.base_income} + 底仓 ${result.base_bonus}）×${result.multiplier}，移除 ${result.removed} 张`,
      `retired +${result.income} (base ${result.base_income} + base card ${result.base_bonus}) ×${result.multiplier}, removed ${result.removed}`);
  }

  function renderSummary() {
    const summary = byId("Summary");
    const show = view.phase === "round_end";
    summary.classList.toggle("hidden", !show);
    summary.replaceChildren();
    if (!show) return;
    const data = view.last_round_summary || {};
    const title = document.createElement("h3");
    title.textContent = text(`第 ${data.round} 轮结算`, `Round ${data.round} settlement`);
    summary.appendChild(title);
    const list = document.createElement("ul");
    view.players.forEach((player) => {
      const item = document.createElement("li");
      if (player.player_id === view.you) item.className = "is-self";
      item.textContent = `${player.name || player.player_id}: ${resultLine(player)}`;
      list.appendChild(item);
    });
    summary.appendChild(list);
    const pot = document.createElement("p");
    const anyRetired = view.players.some((player) => player.round_result && player.round_result.outcome === "retired");
    pot.textContent = data.pot_winner
      ? text(`底池 ♥${data.pot_awarded} 归 ${playerName(data.pot_winner)}（最后一名成功撤退）。`, `The pot ♥${data.pot_awarded} goes to ${playerName(data.pot_winner)} (last to retire).`)
      : anyRetired
        ? text("本轮没有人输掉赌注，底池已经清空。", "Nobody lost a bet this round, so the pot is empty.")
        : text(`本轮没有人成功撤退，底池 ♥${data.pot_left} 留到下一轮。`, `Nobody retired this round, so the pot ♥${data.pot_left} stays for the next round.`);
    summary.appendChild(pot);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gg-btn gg-btn-primary";
    button.dataset.ggExplain = "next_round";
    button.dataset.ggAction = "next_round";
    const ready = view.round_ready.includes(view.you);
    button.disabled = ready || !can("next_round");
    button.textContent = ready
      ? text(`等待其他玩家 · ${view.round_ready.length}/${view.players.length}`, `Waiting for others · ${view.round_ready.length}/${view.players.length}`)
      : text(`Next Round · ${view.round_ready.length}/${view.players.length}`, `Next Round · ${view.round_ready.length}/${view.players.length}`);
    button.addEventListener("click", () => send("next_round"));
    summary.appendChild(button);
  }

  function renderFinal() {
    const panel = byId("Final");
    const show = view.phase === "final_review" || view.game_over;
    panel.classList.toggle("hidden", !show);
    panel.replaceChildren();
    if (!show || !view.final) return;
    const title = document.createElement("h3");
    title.textContent = text("终局得分", "Final scores");
    panel.appendChild(title);
    const table = document.createElement("table");
    table.className = "gg-final-table";
    table.innerHTML = `<thead><tr><th>${text("玩家", "Player")}</th><th>💰</th><th>♥</th><th>♥×${view.final.bet_value}</th><th>${text("合计", "Total")}</th></tr></thead>`;
    const body = document.createElement("tbody");
    view.players.forEach((player) => {
      const row = view.final.players[player.player_id];
      const tr = document.createElement("tr");
      if (view.winner.includes(player.player_id)) tr.className = "is-winner";
      tr.innerHTML = `<td>${escapeHtml(player.name || player.player_id)}${view.winner.includes(player.player_id) ? " 🏆" : ""}</td><td>${row.money}</td><td>${row.bets}</td><td>${row.bet_value}</td><td><strong>${row.total}</strong></td>`;
      body.appendChild(tr);
    });
    table.appendChild(body);
    panel.appendChild(table);
    const note = document.createElement("p");
    note.textContent = view.game_over
      ? text("所有玩家已确认，可以在 Room Control 里 Play Again。", "Everyone has confirmed. Use Play Again in Room Control.")
      : text("确认后全员都可以在 Room Control 里 Play Again。", "After everyone confirms, Play Again appears in Room Control.");
    panel.appendChild(note);
    if (!view.game_over) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gg-btn gg-btn-primary";
      button.dataset.ggExplain = "confirm_end";
      button.dataset.ggAction = "confirm_end";
      const ready = view.ready.includes(view.you);
      button.disabled = ready || !can("confirm_end");
      button.textContent = ready
        ? text(`等待其他玩家 · ${view.ready.length}/${view.players.length}`, `Waiting for others · ${view.ready.length}/${view.players.length}`)
        : text(`确认终局得分 · ${view.ready.length}/${view.players.length}`, `Confirm final scores · ${view.ready.length}/${view.players.length}`);
      button.addEventListener("click", () => send("confirm_end"));
      panel.appendChild(button);
    }
  }

  function historyLine(entry) {
    const who = playerName(entry.player);
    if (entry.kind === "buy") return text(`${who} 增持，摸进 ${(entry.cards || []).map(describeCard).join("、")}。`, `${who} bought more: ${(entry.cards || []).map(describeCard).join(", ")}.`);
    if (entry.kind === "sell") return text(`${who} 抛售，翻开 ${(entry.cards || []).map(describeCard).join("、")}。`, `${who} sold: flipped ${(entry.cards || []).map(describeCard).join(", ")}.`);
    if (entry.kind === "retire") return text(`${who} 成功撤退，获得 ${entry.income}。`, `${who} retired with ${entry.income}.`);
    if (entry.kind === "fail") return text(`${who} 失败，失去 ♥${entry.lost_bets}。`, `${who} failed and lost ♥${entry.lost_bets}.`);
    if (entry.kind === "remove") return text(`${who} 从市场移除了 ${(entry.cards || []).length} 张卡牌。`, `${who} removed ${(entry.cards || []).length} market card(s).`);
    if (entry.kind === "next_round") return text(`${who} 确认了本轮结算。`, `${who} acknowledged the round.`);
    if (entry.kind === "confirm_end") return text(`${who} 确认了终局得分。`, `${who} confirmed the final scores.`);
    return entry.kind;
  }

  function renderLog() {
    byId("Log").innerHTML = (view.history || []).slice(-20).reverse()
      .map((entry) => `<li>${escapeHtml(historyLine(entry))}</li>`).join("");
  }

  function render() {
    if (!view) return;
    byId("Lobby").classList.add("hidden");
    byId("Table").classList.remove("hidden");
    renderStatus();
    renderTurn();
    renderVolatility();
    renderMarket();
    renderActions();
    renderPlayers();
    renderSummary();
    renderFinal();
    renderLog();
    explain.refresh();
    renderHint();
  }

  function renderHint() {
    const dialog = byId("HintDialog");
    if (!dialog || !dialog.open) return;
    const hint = typeof window.getGamblersGameHints === "function" ? window.getGamblersGameHints(view, lang()) : null;
    if (!hint) return;
    const body = byId("HintBody");
    const scroll = body.scrollTop;
    const expanded = body.querySelector("details")?.open;
    const item = (advice) => `<li value="${advice.priority}"><h3>${text("优先级", "Priority")} ${advice.priority} · ${escapeHtml(advice.title)}</h3>${advice.reasons.map((reason) => `<p>${escapeHtml(reason)}</p>`).join("")}</li>`;
    body.innerHTML = `<p class="gg-hint-summary">${escapeHtml(hint.summary)}</p>${hint.situation ? `<p class="gg-hint-situation">${escapeHtml(hint.situation)}</p>` : ""}`
      + `<ol class="gg-hint-list">${hint.items.slice(0, 3).map(item).join("")}</ol>`
      + (hint.items.length > 3 ? `<details class="gg-hint-more" ${expanded ? "open" : ""}><summary>${text("其他合法选择", "Other legal choices")} (${hint.items.length - 3})</summary><ol class="gg-hint-list">${hint.items.slice(3).map(item).join("")}</ol></details>` : "")
      + hint.notes.map((note) => `<p class="gg-hint-note">${escapeHtml(note)}</p>`).join("");
    body.lang = lang() === "en" ? "en" : "zh-CN";
    body.scrollTop = scroll;
  }

  function openHint() {
    explain.exit();
    help.close();
    hideTooltip();
    const dialog = byId("HintDialog");
    if (!dialog.open) dialog.showModal();
    byId("HintBtn").setAttribute("aria-expanded", "true");
    renderHint();
  }

  function closeHint() {
    const dialog = byId("HintDialog");
    if (dialog && dialog.open) dialog.close();
    byId("HintBtn")?.setAttribute("aria-expanded", "false");
  }

  function init() {
    const panel = byId("Panel");
    if (!panel || panel.dataset.ggReady) return;
    panel.dataset.ggReady = "true";
    if (typeof window.obgCreateHelp === "function") help = window.obgCreateHelp(HELP_CONFIG);
    if (typeof window.obgCreateExplain === "function") {
      explain = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-gg-explain",
        explanations: explanations,
        button: byId("ExplainBtn"),
        root: () => panel,
        bypass: ["#gamblersGameHintBtn", "#gamblersGameHintDialog", "#gamblersGameHelpBtn", "#gamblersGameExplainBtn"]
      });
    }
    byId("HintBtn")?.addEventListener("click", openHint);
    byId("HintClose")?.addEventListener("click", closeHint);
    byId("HintDialog")?.addEventListener("cancel", (event) => { event.preventDefault(); closeHint(); });
    byId("HintDialog")?.addEventListener("close", () => byId("HintBtn")?.setAttribute("aria-expanded", "false"));
    byId("HintDialog")?.addEventListener("click", (event) => {
      const language = event.target.closest("[data-gg-hint-lang]");
      if (language && typeof window.obgHelpSetLang === "function") window.obgHelpSetLang(language.dataset.ggHintLang);
      if (event.target === byId("HintDialog")) {
        const bounds = byId("HintDialog").getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeHint();
      }
    });
    document.addEventListener("obg:help-lang", renderHint);
    byId("HelpBtn")?.addEventListener("click", () => { closeHint(); explain.exit(); hideTooltip(); help.open(); });
    byId("ExplainBtn")?.addEventListener("click", () => { closeHint(); hideTooltip(); explain.toggle(); });

    panel.addEventListener("pointerdown", (event) => { gesture = { id: event.pointerId, x: event.clientX, y: event.clientY }; suppressClick = false; });
    panel.addEventListener("pointermove", (event) => { if (gesture && gesture.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) suppressClick = true; });
    document.addEventListener("pointerup", () => { gesture = null; });
    document.addEventListener("pointercancel", () => { gesture = null; suppressClick = true; });
    panel.addEventListener("click", (event) => {
      if (event.target.closest("#gamblersGameHintDialog")) return;
      if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); suppressClick = false; return; }
      if (explain.isActive()) return;
      const passive = event.target.closest("[data-gg-tip]");
      if (passive && !passive.closest("button")) showTooltip(passive);
      if (selection.length && !event.target.closest(".gg-card, #gamblersGameActions")) { selection = []; renderMarket(); renderActions(); }
    }, true);
    panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTooltip(event.target.closest("[data-gg-tip]")); });
    panel.addEventListener("pointerout", hideTooltip);
    panel.addEventListener("focusin", (event) => showTooltip(event.target.closest("[data-gg-tip]")));
    window.addEventListener("scroll", hideTooltip, true);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (byId("HintDialog")?.open) { closeHint(); return; }
      hideTooltip();
      if (selection.length) { selection = []; renderMarket(); renderActions(); }
    });

    window.getGamblersGameView = () => view;
    window.renderGamblersGameState = (data) => {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && data.room_id && currentRoomState.room_id !== data.room_id) return;
      if (activeRoom !== data.room_id) closeHint();
      activeRoom = data.room_id;
      clearTimeout(requestTimer);
      inFlight = false;
      selection = [];
      doubleOpen = false;
      view = data.view;
      hideTooltip();
      render();
    };
    window.showGamblersGameHeaderActions = (show) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = show ? "flex" : "none";
      if (!show) {
        view = null;
        selection = [];
        doubleOpen = false;
        closeHint();
        explain.exit();
        help.close();
        hideTooltip();
        byId("Lobby")?.classList.remove("hidden");
        byId("Table")?.classList.add("hidden");
      }
    };
    if (typeof socket !== "undefined" && socket?.on) {
      socket.on("room:state", (room) => {
        if (room?.game_type !== GAME_ID) return;
        const lobby = room.status === "lobby";
        if (lobby) {
          view = null;
          selection = [];
          inFlight = false;
          clearTimeout(requestTimer);
          closeHint();
          byId("Lobby")?.classList.remove("hidden");
          byId("Table")?.classList.add("hidden");
        }
      });
      socket.on("system:error", () => { if (inFlight) { clearTimeout(requestTimer); inFlight = false; render(); } });
    }
    if (typeof currentRoomState !== "undefined" && currentRoomState?.game_type === GAME_ID && currentRoomState.status === "lobby") {
      byId("Lobby")?.classList.remove("hidden");
      byId("Table")?.classList.add("hidden");
    }
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) window.renderGamblersGameState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
