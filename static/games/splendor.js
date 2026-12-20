(() => {
  const byId = (id) => document.getElementById(`splendor${id}`);
  const panel = byId("Panel");
  const choice = byId("Choice");
  const tip = byId("Tip");
  const gems = ["white", "blue", "green", "red", "black"];
  const colors = [...gems, "gold"];
  const labels = { white: "W", blue: "B", green: "G", red: "R", black: "K", gold: "Gold" };
  const names = { white: "白", blue: "蓝", green: "绿", red: "红", black: "黑", gold: "黄金" };
  const total = (counts) => colors.reduce((sum, color) => sum + (counts[color] || 0), 0);
  const countsText = (counts) => colors.filter(color => counts[color]).map(color => `${labels[color]}${counts[color]}`).join(" ");
  let view;
  let self;
  let help;
  let hint;
  let explain;
  let selected;
  let picked = [];
  let tipTimeout;

  const helpConfig = {
    gameId: "splendor",
    title: { zh: "璀璨宝石", en: "Splendor" },
    basic: {
      win: {
        zh: "有人达到目标分数（默认 15 分）后，其他人各有最后一次行动，最后声望最高的人获胜。",
        en: "When someone reaches the target (normally 15), everyone else gets one last turn and the highest prestige wins."
      },
      turn: {
        zh: "每回合可以拿取宝石、预留一张发展卡，或买下一张市场或预留区里的发展卡。",
        en: "On your turn take gems, reserve a card, or buy one from the market or your reserve."
      },
      key: {
        zh: "先买便宜的卡积累永久折扣，再用这些折扣买高分卡、吸引贵族（👑）。",
        en: "Buy inexpensive cards for permanent discounts, then use those discounts to buy high-scoring cards and attract nobles (👑)."
      }
    },
    sections: [
      {
        id: "tokens", label: { zh: "筹码", en: "Gems" },
        html: {
          zh: "<p>筹码池显示白（W）、蓝（B）、绿（G）、红（R）、黑（K）和万能黄金（Gold）的余量。</p><p>点三种不同颜色各拿一枚。如果某色还剩至少四枚，也可以连点该颜色两次拿一对。选好后按 Take。黄金只能通过预留获得。</p><p>最多持有十枚筹码。超出时，在 Return 区选出要退回的筹码再确认，刚拿到的也可以退回。</p>",
          en: "<p>The supply shows white (W), blue (B), green (G), red (R), black (K) and wild gold (Gold).</p><p>Pick three different colors or tap one color twice for a pair if at least four remain. Press Take to confirm. Only reserving can earn gold.</p><p>You can keep ten tokens. If you go over, select the excess under Return before confirming. You may return tokens you just took.</p>"
        }
      },
      {
        id: "cards", label: { zh: "发展卡", en: "Cards" },
        html: {
          zh: "<p>右上角是声望（★），中间色条是永久折扣，底部是原价。例如 B2 表示需要两枚蓝色筹码。每张蓝色折扣卡都能减免一枚，缺少的颜色由黄金（Gold）补足。</p><p>绿框表示买得起。点开卡牌核对实际付款，再按 Buy。按 Reserve 可预留明牌，点左侧层级可盲抽该层牌堆顶的一张牌。只要池中有黄金，预留就会得到一枚。</p><p>最多预留三张。其他人只能看到数量。预留的卡要买下才有折扣和分数。</p>",
          en: "<p>Prestige (★) is at the top right, the colored band shows the permanent bonus and the bottom chips show the price. For example, B2 costs two blue tokens. Each blue bonus saves one, and gold (Gold) covers shortfalls.</p><p>A green border means you can afford the card. Select it to review payment before pressing Buy. Reserve holds a face-up card. Select the tier on the left to reserve its unseen top card instead. Either gives one gold if available.</p><p>Hold up to three cards privately. Opponents see only the count. A reserved card earns nothing until you buy it.</p>"
        }
      },
      {
        id: "scoring", label: { zh: "贵族与计分", en: "Scoring" },
        html: {
          zh: "<p>回合结束时，若你的永久折扣达到贵族（👑）的要求，就会自动获得三点声望（★），无需花费筹码。若同时满足多人，只能从绿框中选择一位。</p><p>发展卡与贵族的声望相加即为总分。同分时购买发展卡较少者胜，仍然相同则共享胜利。</p>",
          en: "<p>At the end of your turn, a noble (👑) whose requirements your permanent bonuses meet awards three prestige (★) without spending tokens. If several qualify, choose just one of the green outlines.</p><p>Add card and noble prestige. Ties favor the fewest purchased cards. If still tied, share the win.</p>"
        }
      }
    ]
  };

  const explanations = {
    turn: { zh: "只有当前玩家可以行动。达到目标后，其余玩家各行动一次。", en: "Only the current player can act. After the target is reached, each other player gets one last turn." },
    supply: { zh: "选三种不同颜色，或连点余量至少为四的同色两次。黄金（Gold）只能通过预留获得。", en: "Pick three colors or tap twice for a pair when four or more remain. Only reserving gives gold (Gold)." },
    market: { zh: "上层通常分值更高。绿框表示折扣和黄金（Gold）算入后买得起。", en: "Higher tiers generally score more. Green borders mean you can pay after bonuses and gold (Gold)." },
    nobles: { zh: "贵族（👑）只看永久折扣，不消耗筹码。每回合至多获得一位。", en: "Nobles (👑) require permanent bonuses, not tokens. At most one visits each turn." },
    reserved: { zh: "只有你能看到的预留卡，限三张。购买后才会提供折扣和声望（★）。", en: "Only you can see these cards. Hold up to three. Buy them to receive their bonus and prestige (★)." },
    players: { zh: "比较对手的折扣与筹码，判断他们能买哪些牌。预留牌只公开数量。", en: "Compare opponents’ bonuses and tokens to see what they can buy. Only the number of reserved cards is public." },
    results: { zh: "声望（★）来自发展卡和贵族（👑）。同分时已购卡较少者胜，仍相同则并列。", en: "Prestige (★) comes from cards and nobles (👑). Fewer purchased cards break ties, otherwise the win is shared." },
    cancel: { zh: "放弃这次选择，不消耗回合。", en: "Drop this selection without spending your turn." },
    discard: { zh: "退回超出十枚的筹码，可以退回刚获得的筹码。点已选颜色可循环调整数量。", en: "Return the excess over ten, including newly gained tokens. Tap a color repeatedly to change the number returned." }
  };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function describe(node, key, zh, en) {
    explanations[key] = { zh, en };
    node.dataset.splendorExplain = key;
    node.setAttribute("aria-label", en);
    if (node.tagName !== "BUTTON") node.dataset.tip = en;
    return node;
  }

  function can(action) {
    return self && !view.game_over && view.current_turn === view.you && view.legal_actions.includes(action);
  }

  function paymentFor(card) {
    const payment = { gold: 0 };
    for (const color of gems) {
      const cost = Math.max(0, (card.cost[color] || 0) - self.bonuses[color]);
      payment[color] = Math.min(cost, self.tokens[color]);
      payment.gold += cost - payment[color];
    }
    return payment.gold <= self.tokens.gold ? payment : null;
  }

  function chip(color, amount, tag = "span") {
    const node = element(tag, `cost-chip gem-${color}`, color === "gold" ? `Gold ${amount}` : `${labels[color]}${amount}`);
    if (tag === "span") node.dataset.tip = `${color}: ${amount}`;
    return node;
  }

  function costs(counts) {
    const row = element("span", "splendor-cost");
    for (const color of colors) {
      if (counts[color]) row.append(chip(color, counts[color]));
    }
    return row;
  }

  function resetChoice() {
    selected = null;
    picked = [];
    panel.querySelectorAll('[aria-pressed="true"]').forEach(node => node.setAttribute("aria-pressed", "false"));
    choice.classList.add("hidden");
    choice.replaceChildren();
  }

  function placeChoice(row, trigger) {
    const repeat = selected === trigger;
    resetChoice();
    if (repeat) return false;
    selected = trigger;
    trigger.setAttribute("aria-pressed", "true");
    row.after(choice);
    choice.classList.remove("hidden");
    return true;
  }

  function choiceButton(text, key, onClick, enabled = true) {
    const button = element("button", "splendor-confirm", text);
    button.type = "button";
    button.dataset.splendorExplain = key;
    button.disabled = !enabled;
    if (onClick) button.addEventListener("click", onClick);
    choice.append(button);
    return button;
  }

  function cancelButton() {
    choiceButton("Cancel", "cancel", resetChoice).classList.add("splendor-cancel");
  }

  function submit(action) {
    if (!can(action.type)) return;
    resetChoice();
    sendAction(action);
  }

  function confirmGain(action, gain, label, key) {
    const excess = total(self.tokens) + total(gain) - 10;
    if (excess <= 0) {
      choiceButton(label, key, () => submit(action));
      return;
    }
    const returned = {};
    const returns = element("div", "splendor-returns");
    const title = element("strong");
    const options = element("div", "splendor-gems");
    returns.append(title, options);
    choice.append(returns);
    const confirm = choiceButton(label, key, () => {
      if (action.type === "discard_tokens") submit({ ...action, tokens: returned });
      else submit({ ...action, discard: returned });
    });
    function update() {
      title.textContent = `Return ${total(returned)} / ${excess}`;
      confirm.disabled = total(returned) !== excess;
      for (const button of options.children) {
        const color = button.dataset.color;
        const count = returned[color] || 0;
        const available = (gain[color] || 0) + self.tokens[color];
        button.disabled = !available || (!count && total(returned) === excess);
        button.setAttribute("aria-pressed", String(count > 0));
        button.textContent = `${labels[color]} ${count}/${available}`;
        button.setAttribute("aria-label", `Return ${count} of ${available} ${color}`);
      }
    }
    colors.forEach(color => {
      const button = chip(color, 0, "button");
      button.dataset.color = color;
      button.dataset.splendorExplain = "discard";
      button.addEventListener("click", () => {
        const count = returned[color] || 0;
        const available = (gain[color] || 0) + self.tokens[color];
        returned[color] = count < available && total(returned) < excess ? count + 1 : 0;
        update();
      });
      options.append(button);
    });
    update();
  }

  function pickToken(color) {
    if (selected) resetChoice();
    const supply = byId("Supply");
    const pair = can("take_tokens_same") && view.tokens_supply[color] >= 4;
    if (picked.length === 1 && picked[0] === color && pair) picked.push(color);
    else if (picked.includes(color)) picked = picked.filter(item => item !== color);
    else if (picked.length === 3 || new Set(picked).size < picked.length || !can("take_tokens")) picked = [color];
    else picked.push(color);
    if (!picked.length) return resetChoice();
    for (const button of supply.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(picked.includes(button.dataset.color)));
    }
    const gain = {};
    picked.forEach(item => { gain[item] = (gain[item] || 0) + 1; });
    supply.after(choice);
    choice.classList.remove("hidden");
    const summary = element("div", "splendor-choice-info", "Take");
    summary.append(costs(gain));
    choice.replaceChildren(summary);
    explanations.take = {
      zh: `拿取 ${countsText(gain)}。选三种不同颜色，或从余量至少为四的同色中拿两枚。`,
      en: `Take ${countsText(gain)}. Choose three different colors or a pair from a pile of four or more.`
    };
    if (picked.length === 3) confirmGain({ type: "take_tokens", colors: picked }, gain, "Take 3", "take");
    else if (gain[color] === 2) confirmGain({ type: "take_tokens_same", color }, gain, "Take 2", "take");
    else summary.append(element("span", "", picked.length === 1 && pair ? "Pick a pair or 3 colors" : "Pick 3 colors"));
    cancelButton();
  }

  function renderSupply() {
    const supply = byId("Supply");
    supply.replaceChildren();
    for (const color of colors) {
      const amount = view.tokens_supply[color];
      const available = color !== "gold" && amount && (can("take_tokens") || (amount >= 4 && can("take_tokens_same")));
      const node = element(available ? "button" : "span", `splendor-pile gem-${color}`);
      node.append(element("span", "", labels[color]), element("strong", "", amount));
      node.dataset.color = color;
      const gold = color === "gold";
      describe(node, `supply-${color}`,
        `${names[color]}（${labels[color]}）剩 ${amount} 枚。${gold ? "预留可获一枚，可抵任意颜色。" : "可选三种不同颜色，余量至少为四时也可拿同色两枚。"}`,
        `${color} (${labels[color]}): ${amount} left. ${gold ? "Reserve to gain one wild token if available." : "Take three colors or a pair if at least four remain."}`);
      if (available) node.addEventListener("click", () => pickToken(color));
      supply.append(node);
    }
    if (can("discard_tokens")) {
      supply.after(choice);
      choice.classList.remove("hidden");
      confirmGain({ type: "discard_tokens" }, {}, "Return", "discard");
    }
  }

  function reserveButton(action, target) {
    const gold = view.tokens_supply.gold > 0 ? 1 : 0;
    const label = gold ? "Reserve +1 Gold" : "Reserve";
    explanations.reserve = {
      zh: `预留 ${target}，占用一个预留位（上限三张）。${gold ? "获得一枚万能黄金（Gold）。" : "已无黄金（Gold）可拿。"}`,
      en: `Hold ${target} in one of your three slots. ${gold ? "Gain one wild gold (Gold)." : "No gold (Gold) remains."}`
    };
    if (!can(action.type)) {
      choiceButton("Reserve full", "reserve", null, false);
    } else if (total(self.tokens) + gold > 10) {
      choiceButton(label, "reserve", () => {
        choice.replaceChildren(element("strong", "", target));
        confirmGain(action, { gold }, label, "reserve");
        cancelButton();
      });
    } else confirmGain(action, { gold }, label, "reserve");
  }

  function selectCard(node, row, card, tier, index) {
    if (!placeChoice(row, node)) return;
    const payment = paymentFor(card);
    const info = element("div", "splendor-choice-info");
    info.append(element("strong", "", card.id));
    const action = tier ? { type: "buy_market", tier, index } : { type: "buy_reserved", reserved_index: index };
    if (payment && total(payment)) info.append("Pay", costs(payment));
    else info.append(payment ? "Free" : "Not enough tokens");
    choice.append(info);
    explanations.buy = {
      zh: `购买 ${card.id}，获得 ${card.points} 点声望（★）和永久${names[card.bonus]}色折扣。${payment ? `实际支付：${countsText(payment) || "免费"}。` : "筹码不足。"}`,
      en: `Buy ${card.id} for ${card.points} prestige (★) and a permanent ${card.bonus} bonus. ${payment ? `Pay ${countsText(payment) || "nothing"}.` : "Not enough tokens."}`
    };
    choiceButton("Buy", "buy", () => submit({ ...action, payment }), payment && can(action.type));
    if (tier) reserveButton({ type: "reserve_market", tier, index }, card.id);
    cancelButton();
  }

  function cardFace(card, row, tier, index) {
    const active = row && self && view.phase === "turn" && view.current_turn === view.you && !view.game_over && !can("discard_tokens");
    const node = element(active ? "button" : "div", "splendor-card");
    const top = element("span", "splendor-face-top", card.id);
    top.append(element("strong", "", `★${card.points}`));
    const bonus = element("span", `splendor-bonus gem-${card.bonus}`, `Bonus ${labels[card.bonus]}`);
    node.append(top, bonus, costs(card.cost));
    if (row && card.affordable) node.classList.add("affordable");
    if (active) node.addEventListener("click", () => selectCard(node, row, card, tier, index));
    return describe(node, `card-${card.id}`,
      `${card.id} 值 ${card.points} 点声望（★），永久减免一枚${names[card.bonus]}色（${labels[card.bonus]}）筹码。原价 ${countsText(card.cost)}。${row ? (tier ? "可购买或预留。" : "从预留区购买。") : "已买下。"}`,
      `${card.id}: ${card.points} prestige (★), permanent ${card.bonus} (${labels[card.bonus]}) discount. Price: ${countsText(card.cost)}. ${row ? (tier ? "Buy or reserve." : "Buy from your reserve.") : "Already purchased."}`);
  }

  function renderCards() {
    for (const level of [3, 2, 1]) {
      const tier = `tier${level}`;
      const row = byId(`MarketTier${level}`);
      const cards = view.market[tier];
      const deck = element("button", "splendor-deck");
      deck.append(element("span", "", "Tier"), element("strong", "", level));
      deck.disabled = !can("reserve_deck") || cards.length < 4;
      describe(deck, tier, `预留第 ${level} 层的未知顶牌。有黄金（Gold）时可获得一枚。`, `Reserve the unseen top card of tier ${level} and gain one gold (Gold) if available.`);
      deck.addEventListener("click", () => {
        if (!placeChoice(row, deck)) return;
        choice.append(element("strong", "splendor-choice-info", `Tier ${level} · Top card`));
        reserveButton({ type: "reserve_deck", tier }, `Tier ${level}`);
        cancelButton();
      });
      row.replaceChildren(deck, ...cards.map((card, index) => cardFace(card, row, tier, index)));
      if (!cards.length) row.append(element("span", "splendor-empty", "Empty"));
    }
    const reserved = byId("Reserved");
    reserved.parentElement.classList.toggle("hidden", !self);
    byId("ReservedCount").textContent = `${view.your_reserved.length} / 3`;
    reserved.replaceChildren(...view.your_reserved.map((card, index) => cardFace(card, reserved, null, index)));
  }

  function renderNobles() {
    const row = byId("Nobles");
    row.replaceChildren();
    row.parentElement.classList.toggle("hidden", !view.nobles.length);
    for (const noble of view.nobles) {
      const active = can("choose_noble") && view.pending_nobles.includes(noble.id);
      const node = element(active ? "button" : "div", "splendor-card splendor-noble");
      if (active || noble.eligible) node.classList.add("affordable");
      const top = element("span", "splendor-face-top", noble.id);
      top.append(element("strong", "", `👑${noble.points}`));
      node.append(top, costs(noble.requirement));
      describe(node, `noble-${noble.id}`,
        `贵族（👑）${noble.id} 需要永久折扣 ${countsText(noble.requirement)}，不消耗筹码，获得 ${noble.points} 分。`,
        `Noble (👑) ${noble.id} needs bonuses ${countsText(noble.requirement)}. Gain ${noble.points} prestige without spending tokens.`);
      if (active) node.addEventListener("click", () => {
        if (!placeChoice(row, node)) return;
        choice.append(element("strong", "splendor-choice-info", `${noble.id} · +${noble.points} points`));
        choiceButton("Choose", `noble-${noble.id}`, () => submit({ type: "choose_noble", noble_id: noble.id }));
        cancelButton();
      });
      row.append(node);
    }
  }

  function renderPlayer(player, index, expanded) {
    const block = element("div", "splendor-player");
    const current = !view.game_over && view.current_turn === player.player_id;
    block.classList.toggle("splendor-current", current);
    const tokens = total(player.tokens);
    const header = element("div", "splendor-player-head");
    header.dataset.seat = player.seat ?? index;
    const name = element("strong", "splendor-name", player.name);
    name.dataset.tip = player.name;
    header.append(name);
    if (self === player) header.append(element("span", "splendor-you", "You"));
    header.append(element("span", "splendor-total", `${tokens}/10 tokens`), element("strong", "splendor-score", `Score ${player.score}`));
    describe(header, `player-${index}`, `${player.name}：${player.score} 分。已预留 ${player.reserved_count} 张。`,
      `${player.name}: ${player.score} prestige, ${player.reserved_count} reserved.`);
    block.append(header);
    const resources = element("div", "splendor-resources");
    for (const [label, values] of [["Tokens", player.tokens], ["Bonus", player.bonuses]]) {
      resources.append(element("span", "", label));
      for (const color of gems) resources.append(chip(color, values[color]));
      if (label === "Tokens") resources.append(chip("gold", values.gold));
    }
    describe(resources, `resources-${index}`,
      `筹码 ${tokens}/10：${countsText(player.tokens) || "无"}。永久折扣：${countsText(player.bonuses) || "无"}。折扣不会被花掉。`,
      `Tokens ${tokens}/10: ${countsText(player.tokens) || "none"}. Bonuses: ${countsText(player.bonuses) || "none"}. Bonuses are permanent.`);
    block.append(resources);
    const collection = element("details", "splendor-collection");
    const summary = element("summary", "", `${player.purchased_count} cards · ${player.nobles.length} nobles · ${player.reserved_count} reserved`);
    summary.dataset.splendorExplain = "players";
    collection.dataset.player = player.player_id;
    collection.open = expanded.has(player.player_id);
    collection.append(summary);
    const list = element("div", "splendor-owned");
    const purchased = [...player.purchased].sort((first, second) => gems.indexOf(first.bonus) - gems.indexOf(second.bonus));
    for (const card of purchased) list.append(cardFace(card));
    for (const noble of player.nobles) {
      const badge = element("span", "splendor-noble-badge", `${noble} 👑3`);
      badge.dataset.tip = `${noble}: 3 prestige`;
      badge.dataset.splendorExplain = "nobles";
      list.append(badge);
    }
    if (list.childElementCount) {
      collection.append(list);
      block.append(collection);
    } else {
      const counts = element("div", "splendor-counts", summary.textContent);
      counts.dataset.splendorExplain = "players";
      block.append(counts);
    }
    return block;
  }

  function renderPlayers() {
    const expanded = new Map([...panel.querySelectorAll("details[open]")].map(node => [
      node.dataset.player, node.querySelector(".splendor-owned").scrollTop
    ]));
    const players = byId("Players");
    const personal = byId("Self");
    players.replaceChildren();
    personal.replaceChildren();
    personal.classList.toggle("hidden", !self);
    view.players.forEach((player, index) => {
      const target = player === self ? personal : players;
      target.append(renderPlayer(player, index, expanded));
    });
    for (const node of panel.querySelectorAll("details[open]")) {
      node.querySelector(".splendor-owned").scrollTop = expanded.get(node.dataset.player);
    }
  }

  function renderStatus() {
    const status = byId("Status");
    const results = byId("Results");
    const current = view.players.find(player => player.player_id === view.current_turn);
    const target = view.config.target_score;
    results.classList.toggle("hidden", !view.game_over);
    results.replaceChildren();
    if (view.game_over) {
      const winners = view.players.filter(player => view.winner.includes(player.player_id));
      status.replaceChildren(element("strong", "", `Winner${winners.length > 1 ? "s" : ""}: ${winners.map(player => player.name).join(", ")}`));
      for (const player of [...view.players].sort((first, second) => second.score - first.score || first.purchased_count - second.purchased_count)) {
        const points = player.purchased.reduce((sum, card) => sum + card.points, 0);
        const row = element("div", "splendor-result");
        row.append(element("strong", "", player.name), element("span", "", `${player.purchased_count} cards: ${points} + Nobles: ${player.score - points} = ${player.score}`));
        results.append(row);
      }
      return;
    }
    const mine = self && self === current;
    const label = element("strong", mine ? "splendor-turn" : "", mine ? "Your turn" : `${current.name}’s turn`);
    status.replaceChildren(label);
    if (view.phase === "choose_noble") status.append(element("span", "", "Choose a noble"));
    if (view.phase === "discard_tokens" || can("discard_tokens")) status.append(element("span", "", "Return tokens"));
    if (view.final_round.active) status.append(element("strong", "splendor-last", "Final round"));
    status.append(element("span", "splendor-goal", `Target: ${target}`));
  }

  function advice(lang) {
    const local = (zh, en) => lang === "zh" ? zh : en;
    if (!view) return local("等待开局。", "Waiting for the game to start.");
    if (view.game_over) return explanations.results[lang];
    if (!self) return explanations.players[lang];
    if (can("choose_noble")) return local("先选一位绿框贵族。每位都给三分，优先选对手也快达成的那位。", "Choose a green-outlined noble. Each gives three points, so take one an opponent nearly qualifies for.");
    if (can("discard_tokens")) return local(`先退回 ${total(self.tokens) - 10} 枚。保留能补任意颜色的黄金。`, `Return ${total(self.tokens) - 10} tokens. Keep gold because it covers any color.`);
    if (choice.querySelector(".splendor-returns")) return explanations.discard[lang];
    const waiting = view.current_turn !== view.you;
    const prefix = waiting ? local("现在轮到对手，先规划下回合。", "Plan ahead while another player acts. ") : "";
    const market = Object.values(view.market).flat();
    const options = [...view.your_reserved, ...market].map(card => {
      const missing = {};
      for (const color of gems) missing[color] = Math.max(0, (card.cost[color] || 0) - self.bonuses[color] - self.tokens[color]);
      const needed = Math.max(0, total(missing) - self.tokens.gold);
      return { card, missing, needed };
    }).sort((first, second) => first.needed - second.needed || second.card.points - first.card.points);
    if (!options.length) return prefix + explanations.supply[lang];
    const { card, missing, needed } = options[0];
    if (!needed) {
      return prefix + local(`优先买 ${card.id}，这是目前买得起的最高分卡之一。获得 ${card.points} 分，并永久减免一枚${names[card.bonus]}色筹码。`,
        `Buy ${card.id} first. It is among your highest-scoring affordable cards and gives ${card.points} prestige plus a permanent ${card.bonus} discount.`);
    }
    const useful = gems.filter(color => missing[color] && view.tokens_supply[color]).sort((first, second) => missing[second] - missing[first]);
    const best = useful[0];
    const reason = local(`${card.id} 离买下只差 ${needed} 枚筹码。`, `${card.id} is only ${needed} token${needed === 1 ? "" : "s"} away. `);
    if (best && missing[best] >= 2 && view.tokens_supply[best] >= 4) {
      return prefix + reason + local(`优先拿两枚${names[best]}色，趁余量还有四枚以上多补一些同色费用。`, `Take two ${best} tokens while at least four remain to cover more of its cost.`);
    }
    if (useful.length && gems.filter(color => view.tokens_supply[color]).length >= 3) {
      const picks = useful.slice(0, 3);
      return prefix + reason + local(`拿三种不同颜色，优先选${picks.map(color => names[color]).join("、")}，它们能直接补上这张卡的费用。`, `Take three colors, prioritizing ${picks.join(", ")} to cover its cost.`);
    }
    if (can("reserve_market") && market.includes(card)) return reason + local(`可以预留 ${card.id}，防止对手先买走。`, `Reserve ${card.id} to keep it out of opponents’ hands.`);
    if (can("take_tokens_same")) {
      const color = gems.find(item => view.tokens_supply[item] >= 4);
      return local(`可拿两枚${names[color]}色，当前余量至少为四，适合为后续购买做准备。`, `Take two ${color} tokens while at least four remain to prepare for later purchases.`);
    }
    return prefix + reason + local("留意其他玩家付款后补回的颜色。", "Watch for the missing colors to return when opponents pay.");
  }

  function hideTip() {
    clearTimeout(tipTimeout);
    tip.classList.add("hidden");
  }

  function showTip(target, temporary) {
    const node = target.closest("[data-tip]");
    if (!node || target.closest("button, summary") || explain?.isActive()) return;
    hideTip();
    tip.textContent = node.dataset.tip;
    tip.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const left = Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, rect.left));
    const top = rect.bottom + tip.offsetHeight + 10 <= innerHeight ? rect.bottom + 5 : rect.top - tip.offsetHeight - 5;
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(6, top)}px`;
    if (temporary) tipTimeout = setTimeout(hideTip, 3000);
  }

  function bindBoard() {
    let press;
    let moved = false;
    panel.addEventListener("pointerdown", event => {
      press = event;
      moved = false;
    });
    const track = event => {
      if (press?.pointerId === event.pointerId && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 10) moved = true;
    };
    panel.addEventListener("pointermove", track);
    panel.addEventListener("pointerup", track);
    panel.addEventListener("pointercancel", () => { moved = true; });
    panel.addEventListener("click", event => {
      if (event.detail && moved) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      hideTip();
      if (event.target.closest("button, summary, #splendorChoice")) return;
      if (!can("discard_tokens")) resetChoice();
      if (event.pointerType === "touch" || press?.pointerType === "touch") showTip(event.target, true);
    }, true);
    panel.addEventListener("pointerover", event => {
      if (event.pointerType === "mouse") showTip(event.target, false);
    });
    panel.addEventListener("pointerout", event => {
      if (event.pointerType === "mouse") hideTip();
    });
    window.addEventListener("scroll", hideTip, { passive: true, capture: true });
    window.addEventListener("resize", hideTip);
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.defaultPrevented || !view || panel.classList.contains("hidden")) return;
      hideTip();
      if (!can("discard_tokens")) resetChoice();
    });
  }

  window.showSplendorHeaderActions = visible => {
    byId("HeaderActions").classList.toggle("hidden", !visible);
    if (!visible) {
      explain?.exit();
      hint?.close();
      help?.close();
      hideTip();
    }
  };

  window.clearSplendorState = () => {
    window.showSplendorHeaderActions(false);
    resetChoice();
    view = null;
    self = null;
    for (const id of ["Status", "Results", "Supply", "MarketTier3", "MarketTier2", "MarketTier1", "Nobles", "Reserved", "Self", "Players", "ReservedCount"]) {
      byId(id).replaceChildren();
    }
  };

  window.renderSplendorGameState = data => {
    if (currentGameType !== "splendor") {
      currentGameType = "splendor";
      setGamePanelVisibility("splendor");
    }
    hideTip();
    resetChoice();
    view = data.view;
    self = view.players.find(player => player.player_id === view.you);
    renderStatus();
    renderSupply();
    renderCards();
    renderNobles();
    renderPlayers();
    hint?.refresh();
  };

  function init() {
    bindBoard();
    if (window.obgCreateHelp) {
      help = window.obgCreateHelp(helpConfig);
      hint = window.obgCreateHint({
        gameId: "splendor", button: byId("HintBtn"), title: { zh: "行动建议", en: "Hint" },
        render: lang => element("p", "", advice(lang)).outerHTML
      });
      explain = window.obgCreateExplain({
        gameId: "splendor", attribute: "data-splendor-explain", explanations: explanations,
        button: byId("ExplainBtn"), root: panel,
        bypass: ["#splendorExplainBtn", "#splendorHelpBtn", "#splendorHintBtn"], onChange: hideTip
      });
      byId("HelpBtn").addEventListener("click", () => { explain.exit(); help.open(); });
      byId("HintBtn").addEventListener("click", () => { explain.exit(); hint.open(); });
      byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    }
    if (typeof currentRoomState !== "undefined" && currentRoomState?.game_type === "splendor" &&
        typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "splendor" && lastGameStatePayload.room_id === currentRoomState.room_id) {
      window.renderSplendorGameState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
