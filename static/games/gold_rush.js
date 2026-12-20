/* Gold Rush board UI. Rules and layout notes: designs/19.1.md. */
(function () {
  "use strict";

  const GAME_ID = "gold_rush";
  const EXPLAIN_ATTR = "data-gold-rush-explain";
  const TIP_ATTR = "data-gold-rush-tip";
  const MAX_ACTIVITY = 2;
  const TAP_SLOP = 10;
  const STARTING_TOKENS = 3;

  const MINE_EMOJI = { 0: "🦁", 1: "🐻", 2: "🐴", 3: "🐘" };
  const MINE_COLORS = { red: "#d14343", brown: "#8b5e34", blue: "#2563eb", gray: "#6b7280", green: "#2f9e44" };
  const GOLD_COLOR = "#d4a017";
  const PLAYER_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#9333ea", "#ea580c", "#0d9488"];
  const PLAYER_SHAPES = ["●", "■", "▲", "◆", "★", "✚"];

  const el = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
  const tipLang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const pick = (value) => {
    if (value == null) return "";
    if (typeof value === "string") return value;
    return value[tipLang()] ?? value.zh ?? value.en ?? "";
  };

  let view = null;
  let selectedHandIndex = null;
  let pending = null; // { kind: "card", index } | { kind: "mine", mineId }
  let activity = [];
  let reviewEl = null;
  let reviewDismissed = false;
  let wasInReview = false;
  let closingReview = false;
  let tooltipEl = null;
  let tipTimer = null;
  let gesture = null;
  let suppressClickUntil = 0;
  let widgetsReady = false;
  let explainWidget = null;
  let hintWidget = null;

  const EXPLANATIONS = {
    hint: {
      zh: "提示(💡)。按当前局势列出你现在最该做的事，并说明理由。只使用你看得见的信息。",
      en: "Hint(💡). Lists what you should do right now, in priority order, with the reason for each step. It only uses what you can see."
    },
    turn: {
      zh: "当前行动的玩家。形状加颜色的标记代表不同玩家，不会只用座位号。",
      en: "Whose turn it is. Each player has a shape and color marker, so nobody is reduced to a seat number."
    },
    deck: {
      zh: "牌库(🎴)剩余张数。牌库抽完后，所有人打完手牌就进入结算。",
      en: "Cards left in the deck(🎴). When it runs out and every hand is empty, the game goes to final scoring."
    },
    mode: {
      zh: "本局模式。手牌模式每回合选一张手牌打出，经典模式每回合直接抽牌。这里只是显示，开局配置在 Room Control。",
      en: "The mode of this game. Hand mode lets you choose a hand card each turn, Classic mode draws straight from the deck. This is display only; the choice lives in Room Control."
    },
    tokens: {
      zh: "你还没用掉的所有权标记(●)。只有刚往某座矿放了矿工牌(⛏️)才能在那里投资一个标记，用掉就拿不回来。",
      en: "Ownership tokens(●) you have not spent. You can invest one only right after placing a Miner(⛏️) card in that mine, and a spent token never comes back."
    },
    prompt: {
      zh: "当前这一步要做什么。轮到别人时会显示他们正在做什么。",
      en: "What this step needs. When it is someone else's turn it shows what they are doing."
    },
    activity: {
      zh: "最近两步操作，方便你看到别人刚才做了什么。",
      en: "The last two moves, so you can see what other players just did."
    },
    draw: {
      zh: "从牌库(🎴)顶抽一张牌并立刻结算。矿工牌(⛏️)放进对应矿，黄金牌(💰)由你选矿。",
      en: "Draw the top card of the deck(🎴) and resolve it. A Miner(⛏️) card goes to its mine, a Gold(💰) card is placed by you."
    },
    invest: {
      zh: "在刚放入矿工牌(⛏️)的矿里投一个所有权标记(●)。结算时这座矿的黄金按标记数分，标记越多分得越多。",
      en: "Spend one ownership token(●) on the mine where you just placed a Miner(⛏️) card. At scoring that mine's gold is split by token count, so more tokens means a bigger share."
    },
    skip: {
      zh: "这次不投资，保留所有权标记(●)。标记很珍贵，以后遇到更肥的矿还能用。",
      en: "Do not invest this time and keep your ownership token(●). Tokens are scarce, so you can save it for a richer mine."
    },
    play_card: {
      zh: "打出选中的手牌。矿工牌(⛏️)进对应矿并触发投资选择，黄金牌(💰)接下来由你选矿。",
      en: "Play the selected hand card. A Miner(⛏️) card goes to its mine and opens the invest choice, a Gold(💰) card asks you to pick a mine next."
    },
    place_gold: {
      zh: "把这张黄金牌(💰)放进这座矿。每座矿最多放 6 张，放进去之后不能拿回。",
      en: "Put this Gold(💰) card into this mine. A mine holds at most 6 gold cards, and placed cards cannot be taken back."
    },
    cancel: {
      zh: "取消这次选择。点击周围空白处也可以取消。",
      en: "Cancel this choice. Clicking empty space around the board does the same."
    },
    confirm_end: {
      zh: "确认终局得分明细。每位玩家都确认之后，才会出现 Play Again。",
      en: "Confirm the final score breakdown. Play Again appears only after every player has confirmed."
    },
    play_again: {
      zh: "用同样的玩家重新开一局。",
      en: "Start a fresh game with the same players."
    },
    review_open: {
      zh: "打开终局得分明细，查看每座矿的黄金是怎么分的。",
      en: "Open the final score breakdown to see how each mine's gold was shared."
    },
    review_close: {
      zh: "关闭得分明细，回到矿场。可以用 Score breakdown 按钮再打开。",
      en: "Close the breakdown and look at the mines. The Score breakdown button reopens it."
    },
    totals: {
      zh: "每位玩家的总分和没用掉的标记。总分最高者胜，平手时比较剩余标记。",
      en: "Each player's total and unused tokens. The highest total wins, and ties break by unused tokens."
    },
    breakdown: {
      zh: "每座矿的分账：黄金总值除以标记总数并向下取整，每个标记拿一份，余数作废。",
      en: "Each mine's split: total gold divided by total tokens, rounded down. Every token earns one share and the remainder is discarded."
    }
  };

  const TIPS = {
    turn: { zh: "现在轮到谁。形状和颜色区分玩家。", en: "Whose turn it is. Shape and color identify players." },
    deck: { zh: "牌库(🎴)剩余张数。", en: "Cards left in the deck(🎴)." },
    mode: { zh: "本局是手牌模式还是经典模式。", en: "Whether this game is Hand or Classic mode." },
    tokens: { zh: "你还没用掉的所有权标记(●)。", en: "Ownership tokens(●) you have not spent." },
    prompt: { zh: "当前这一步要做什么。", en: "What this step needs." },
    pot: { zh: "这座矿里黄金卡(💰)的总值，结算时按标记数分。", en: "Total value of the gold cards(💰) here. It is shared by token count at scoring." },
    miners: { zh: "放进这座矿的矿工牌(⛏️)数量。放矿工才有投资机会。", en: "Miner cards(⛏️) placed here. Placing one is the only way to invest." },
    gold_slots: { zh: "黄金卡(💰)格子。每矿最多 6 张，放满就不能再放。", en: "Gold card(💰) slots. A mine holds at most 6 cards." },
    mine_tokens: { zh: "谁在这座矿投了所有权标记(●)，各投了几个。", en: "Who invested ownership tokens(●) here and how many." },
    flag_safe: { zh: "你在这座矿占优，放金卡对你有利。", en: "You lead this mine, so adding gold helps you." },
    flag_danger: { zh: "对手在这座矿占优，放金卡多半便宜了他们。", en: "A rival leads this mine, so adding gold mostly helps them." },
    flag_tied: { zh: "这座矿的标记数打平，放进去大家分。", en: "Tokens are tied here, so the gold gets shared." },
    flag_neutral: { zh: "还没人投资这座矿。", en: "Nobody has invested in this mine yet." }
  };

  // ---- view helpers ----

  function ownHand() {
    if (!view || !Array.isArray(view.players)) return [];
    const me = view.players.find((player) => player.player_id === view.you);
    return me && Array.isArray(me.hand) ? me.hand : [];
  }

  function playerInfo(playerId) {
    const players = Array.isArray(view?.players) ? view.players : [];
    const index = players.findIndex((player) => player.player_id === playerId);
    const slot = index >= 0 ? index : 0;
    const player = index >= 0 ? players[index] : null;
    return {
      id: playerId,
      index,
      name: player?.name || playerId || "Player",
      color: PLAYER_COLORS[slot % PLAYER_COLORS.length],
      shape: PLAYER_SHAPES[slot % PLAYER_SHAPES.length],
      isYou: Boolean(view) && playerId === view.you,
      isTurn: Boolean(view) && playerId === view.current_turn && view.phase !== "final_review" && !view.game_over
    };
  }

  function markerHtml(info) {
    return `<i class="gold-rush-marker" style="color:${info.color}" aria-hidden="true">${info.shape}</i>`;
  }

  function mineById(mineId) {
    if (!view || !Array.isArray(view.mines)) return null;
    return view.mines.find((mine) => mine.id === mineId) || null;
  }

  function mineInfo(mine) {
    const maxGold = Number(view?.max_gold_cards) || 6;
    const tokens = mine.tokens_by_player || {};
    const players = Array.isArray(view?.players) ? view.players : [];
    const entries = players
      .map((player) => ({ id: player.player_id, count: Number(tokens[player.player_id]) || 0 }))
      .filter((entry) => entry.count > 0);
    const total = entries.reduce((sum, entry) => sum + entry.count, 0);
    const top = entries.reduce((best, entry) => Math.max(best, entry.count), 0);
    const leaders = entries.filter((entry) => entry.count === top).map((entry) => entry.id);
    let flag = "neutral";
    if (total > 0) {
      if (leaders.length > 1) flag = "tied";
      else flag = leaders[0] === view?.you ? "safe" : "danger";
    }
    const values = Array.isArray(mine.gold_values) ? mine.gold_values : [];
    const goldCount = Number(mine.gold_count ?? values.length) || 0;
    return {
      id: mine.id,
      name: mine.name || "Mine " + mine.id,
      emoji: MINE_EMOJI[mine.id] || "",
      color: MINE_COLORS[mine.color] || mine.color || "#6b7280",
      maxGold,
      goldCount,
      goldTotal: Number(mine.gold_total) || 0,
      values,
      miners: Number(mine.miners_count) || 0,
      entries,
      total,
      myTokens: Number(tokens[view?.you]) || 0,
      flag,
      full: goldCount >= maxGold
    };
  }

  function myTurn() {
    return Boolean(view) && view.current_turn === view.you && !view.game_over && view.phase !== "final_review";
  }

  function canPlayCards() {
    return myTurn() && Array.isArray(view.legal_actions) && view.legal_actions.includes("play_card");
  }

  function placingActive() {
    return myTurn() && view.phase === "awaiting_gold_placement" && Array.isArray(view.legal_actions) && view.legal_actions.includes("place_gold");
  }

  function canPlaceGold(mineId) {
    const mine = mineById(mineId);
    if (!mine || !placingActive()) return false;
    return mineInfo(mine).goldCount < (Number(view.max_gold_cards) || 6);
  }

  function pendingMine() {
    if (!view) return null;
    const mineId = view.pending_mine_id != null ? view.pending_mine_id : view.pending_card?.mine_id;
    return mineId != null ? mineById(mineId) : null;
  }

  function tokenPips(count) {
    const total = Math.max(STARTING_TOKENS, count);
    let html = '<span class="gold-rush-pips" aria-hidden="true">';
    for (let index = 0; index < total; index += 1) {
      html += `<i class="gold-rush-pip${index < count ? " is-on" : ""}"></i>`;
    }
    return html + "</span>";
  }

  function chipHtml(key, label, valueHtml) {
    return `<span class="gold-rush-chip" ${EXPLAIN_ATTR}="${key}" ${TIP_ATTR}="${key}"><span class="gold-rush-chip-label">${label}</span><b class="gold-rush-chip-value">${valueHtml}</b></span>`;
  }

  // ---- dynamic Explain / tip text ----

  function mineExplanation(info) {
    const names = info.entries.map((entry) => `${playerInfo(entry.id).name} ${entry.count}`).join(", ");
    const zhTokens = info.entries.length ? `标记(●)：${names}（共 ${info.total} 个）` : "还没有人投资";
    const enTokens = info.entries.length ? `Tokens(●): ${names} (${info.total} in total)` : "nobody has invested yet";
    const zh = `${info.name}矿：已放 ${info.miners} 张矿工牌(⛏️)，黄金卡(💰) ${info.goldCount}/${info.maxGold} 张，总值 💰${info.goldTotal}。${zhTokens}。结算时这座矿的黄金按标记数平分。`;
    const en = `${info.name} mine: ${info.miners} Miner(⛏️) card(s) placed, Gold(💰) cards ${info.goldCount}/${info.maxGold} worth 💰${info.goldTotal} in total. ${enTokens}. At scoring this mine's gold is shared by token count.`;
    if (info.full) {
      return { zh: zh + "这座矿已经放满，不能再放金卡。", en: en + " This mine is full, so no more gold can go in." };
    }
    if (placingActive()) {
      return { zh: zh + "现在可以把金卡放进来。", en: en + " You can place a gold card here right now." };
    }
    return { zh, en };
  }

  function cardExplanation(card) {
    if (card.type === "gold") {
      const value = Number(card.value) || 0;
      return {
        zh: `黄金牌(💰${value})。打出后选择任意一座没放满的矿放进去。${value >= 3 ? "高分卡适合放进你占优的矿。" : "低分卡可以用来堵对手的矿。"}`,
        en: `Gold card(💰${value}). After you play it, pick any mine that still has space. ${value >= 3 ? "Big gold belongs in a mine you lead." : "Small gold is useful for blocking a rival's mine."}`
      };
    }
    const mine = mineById(card.mine_id);
    const name = mine ? mine.name : "Mine " + card.mine_id;
    return {
      zh: `${name}的矿工牌(⛏️)。打出后自动进入${name}矿，随后你可以花一个所有权标记(●)投资这座矿。`,
      en: `Miner card(⛏️) for ${name}. It goes straight into the ${name} mine, and then you may spend one ownership token(●) to invest there.`
    };
  }

  function playerExplanation(player) {
    const info = playerInfo(player.player_id);
    return {
      zh: `${info.name}${info.isYou ? "（你）" : ""}：还有 ${player.tokens_available ?? 0} 个所有权标记(●)，手牌 ${player.hand_count ?? 0} 张。标记投得越多，结算时能分到的黄金越多。`,
      en: `${info.name}${info.isYou ? " (you)" : ""}: ${player.tokens_available ?? 0} ownership token(s)(●) left and ${player.hand_count ?? 0} card(s) in hand. More tokens in a mine means a bigger share of its gold.`
    };
  }

  function refreshTexts() {
    (view?.mines || []).forEach((mine) => {
      const info = mineInfo(mine);
      EXPLANATIONS["mine_" + info.id] = mineExplanation(info);
      TIPS["mine_" + info.id] = {
        zh: `${info.name}矿：💰${info.goldTotal}，标记 ${info.total} 个`,
        en: `${info.name} mine: 💰${info.goldTotal}, ${info.total} token(s)`
      };
      info.entries.forEach((entry) => {
        const player = playerInfo(entry.id);
        TIPS["token_" + info.id + "_" + player.index] = {
          zh: `${player.name} 在这座矿有 ${entry.count} 个所有权标记(●)。`,
          en: `${player.name} holds ${entry.count} ownership token(s)(●) in this mine.`
        };
      });
    });
    ownHand().forEach((card, index) => {
      EXPLANATIONS["card_" + index] = cardExplanation(card);
    });
    (view?.players || []).forEach((player, index) => {
      EXPLANATIONS["player_" + index] = playerExplanation(player);
      const info = playerInfo(player.player_id);
      TIPS["player_" + index] = {
        zh: `${info.name}：标记 ${player.tokens_available ?? 0} 个 · 手牌 ${player.hand_count ?? 0} 张`,
        en: `${info.name}: ${player.tokens_available ?? 0} token(s), ${player.hand_count ?? 0} card(s)`
      };
    });
  }

  // ---- activity feed ----

  function describeEvent(event) {
    const payload = event.payload || {};
    const name = payload.player_id ? playerInfo(payload.player_id).name : "";
    switch (event.type) {
      case "gold_rush:play_card": {
        const card = payload.card || {};
        if (card.type === "miner") {
          const mine = mineById(card.mine_id);
          return `${name} played a Miner(⛏️) into ${mine ? mine.name : "a mine"}`;
        }
        return `${name} played Gold(💰${card.value ?? 0})`;
      }
      case "gold_rush:invest": {
        const mine = payload.mine_id != null ? mineById(payload.mine_id) : null;
        return payload.invest
          ? `${name} invested a token(●) in ${mine ? mine.name : "a mine"}`
          : `${name} skipped investing`;
      }
      case "gold_rush:place_gold": {
        const mine = payload.mine_id != null ? mineById(payload.mine_id) : null;
        return `${name} placed gold in ${mine ? mine.name : "a mine"}`;
      }
      case "gold_rush:burn_gold":
        return `${name}'s gold was discarded (all mines full)`;
      case "gold_rush:confirm_end":
        return `${name} confirmed the results`;
      case "gold_rush:game_over":
        return "Final scoring is ready";
      case "gold_rush:confirmed_all":
        return "All players confirmed the results";
      case "gold_rush:play_again":
        return "A new game started";
      default:
        return "";
    }
  }

  function pushActivity(data) {
    const events = Array.isArray(data?.events) ? data.events : [];
    events.forEach((event) => {
      if (event.type === "gold_rush:play_again") activity = [];
      const text = describeEvent(event);
      if (!text) return;
      activity.unshift(text);
      if (typeof log === "function") log(text);
    });
    activity = activity.slice(0, MAX_ACTIVITY);
  }

  // ---- rendering ----

  function renderStatus() {
    const host = el("goldRushStatus");
    if (!host) return;
    if (!view) {
      host.innerHTML = "";
      return;
    }
    const turn = playerInfo(view.current_turn);
    const me = (view.players || []).find((player) => player.player_id === view.you);
    const idle = view.game_over || view.phase === "final_review";
    const turnValue = idle
      ? "—"
      : `${markerHtml(turn)}<span class="gold-rush-chip-name">${esc(turn.name)}${turn.isYou ? " (you)" : ""}</span>`;
    host.innerHTML = [
      chipHtml("turn", "Turn", turnValue),
      chipHtml("deck", "Deck", `<span aria-hidden="true">🎴</span> ${view.deck_count ?? 0}`),
      chipHtml("mode", "Mode", view.mode === "classic" ? "Classic" : "Hand"),
      chipHtml("tokens", "Your tokens", tokenPips(me?.tokens_available ?? 0))
    ].join("");
  }

  function promptText() {
    if (!view) return "Ready up and press Start in Room Control.";
    if (view.game_over) return "All results confirmed. Review the breakdown or play again.";
    if (view.phase === "final_review") return "Final scoring is ready. Every player must confirm the results.";
    const turn = playerInfo(view.current_turn);
    const who = turn.isYou ? "You" : turn.name;
    if (view.phase === "awaiting_invest") {
      const mine = pendingMine();
      const name = mine ? mine.name : "this mine";
      return turn.isYou
        ? `You placed a Miner(⛏️) in ${name}. Invest one ownership token(●)?`
        : `${who} is deciding whether to invest in ${name}.`;
    }
    if (view.phase === "awaiting_gold_placement") {
      const value = view.pending_card?.value ?? 0;
      return turn.isYou
        ? `Place your Gold(💰${value}) in a mine that still has space.`
        : `${who} is placing Gold(💰${value}).`;
    }
    if (view.mode === "classic") return turn.isYou ? "Your turn: draw the top card." : `Waiting for ${who}…`;
    return turn.isYou ? "Your turn: play a card from your hand." : `Waiting for ${who}…`;
  }

  function renderPrompt() {
    const host = el("goldRushPrompt");
    if (host) host.textContent = promptText();
  }

  function renderActivity() {
    const host = el("goldRushActivity");
    if (!host) return;
    if (!activity.length) {
      host.classList.add("hidden");
      host.innerHTML = "";
      return;
    }
    host.classList.remove("hidden");
    host.innerHTML = `<span class="gold-rush-activity-label">Last moves</span>` + activity
      .map((text, index) => `<span class="gold-rush-activity-item${index ? " is-old" : ""}">${esc(text)}</span>`)
      .join("");
  }

  function actionButton(label, explainKey, onClick, secondary) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = secondary ? "gold-rush-btn gold-rush-btn-secondary" : "gold-rush-btn";
    button.textContent = label;
    if (explainKey) button.setAttribute(EXPLAIN_ATTR, explainKey);
    if (onClick) button.addEventListener("click", onClick);
    return button;
  }

  function renderDecision() {
    const host = el("goldRushDecision");
    if (!host) return;
    host.innerHTML = "";
    if (!view) {
      host.classList.add("hidden");
      return;
    }
    const text = document.createElement("span");
    text.className = "gold-rush-decision-text";
    const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];

    if (view.game_over) {
      text.textContent = "Everyone confirmed the final results.";
      host.append(text,
        actionButton("Score breakdown", "review_open", openReview, true),
        actionButton("Play Again", "play_again", () => sendAction({ type: "play_again" })));
    } else if (view.phase === "final_review") {
      const ready = Array.isArray(view.final_ready) ? view.final_ready : [];
      const total = (view.players || []).length;
      text.textContent = `Confirmed ${ready.length}/${total}`;
      host.append(text, actionButton("Score breakdown", "review_open", openReview, true));
      if (legal.includes("confirm_end")) {
        host.append(actionButton("Confirm results", "confirm_end", () => sendAction({ type: "confirm_end" })));
      } else {
        const waiting = document.createElement("span");
        waiting.className = "gold-rush-decision-note";
        waiting.textContent = "You confirmed. Waiting for the table…";
        host.append(waiting);
      }
    } else if (myTurn() && legal.includes("invest")) {
      const mine = pendingMine();
      const me = (view.players || []).find((player) => player.player_id === view.you);
      const name = mine ? mine.name : "this mine";
      text.textContent = `Invest a token(●) in ${name}? You have ${me?.tokens_available ?? 0} left.`;
      host.append(text,
        actionButton("Invest", "invest", () => sendAction({ type: "invest", invest: true })),
        actionButton("Skip", "skip", () => sendAction({ type: "invest", invest: false }), true));
    } else if (myTurn() && legal.includes("draw_card")) {
      text.textContent = "Take the top card of the deck(🎴).";
      host.append(text, actionButton("Draw card", "draw", () => sendAction({ type: "draw_card" })));
    } else {
      host.classList.add("hidden");
      return;
    }
    host.classList.remove("hidden");
  }

  function goldSlotsHtml(info) {
    const slots = [];
    for (let index = 0; index < info.maxGold; index += 1) {
      const filled = index < info.goldCount;
      const value = info.values[index];
      slots.push(filled
        ? `<span class="gold-rush-slot is-filled${value === 0 ? " is-zero" : ""}">${value == null ? "•" : value}</span>`
        : '<span class="gold-rush-slot"></span>');
    }
    return slots.join("");
  }

  function flagLabel(flag) {
    if (flag === "safe") return "✔ Yours";
    if (flag === "danger") return "✖ Rival";
    if (flag === "tied") return "= Tied";
    return "– No tokens";
  }

  function buildConfirm(question, yesLabel, yesKey, onYes, compact) {
    const overlay = document.createElement("div");
    overlay.className = "gold-rush-confirm" + (compact ? " is-compact" : "");
    const actions = document.createElement("div");
    actions.className = "gold-rush-confirm-actions";
    const yes = actionButton(yesLabel, yesKey, (event) => { event.stopPropagation(); onYes(); });
    yes.className = "gold-rush-confirm-yes";
    const no = actionButton("Cancel", "cancel", (event) => { event.stopPropagation(); clearSelection(); });
    no.className = "gold-rush-confirm-no";
    actions.append(yes, no);
    if (question) {
      const text = document.createElement("p");
      text.textContent = question;
      overlay.appendChild(text);
    }
    overlay.appendChild(actions);
    return overlay;
  }

  function renderMines() {
    const host = el("goldRushMines");
    if (!host) return;
    host.innerHTML = "";
    if (!view || !Array.isArray(view.mines)) return;
    const placing = placingActive();
    const target = view.phase === "awaiting_invest" ? pendingMine() : null;
    view.mines.forEach((raw) => {
      const info = mineInfo(raw);
      const placeable = canPlaceGold(info.id);
      const wrap = document.createElement("div");
      wrap.className = "gold-rush-mine-wrap";
      const card = document.createElement("div");
      card.className = "gold-rush-mine";
      card.dataset.goldRushMine = String(info.id);
      card.setAttribute(EXPLAIN_ATTR, "mine_" + info.id);
      card.style.setProperty("--mine-color", info.color);
      if (placeable) {
        card.classList.add("is-placeable");
        card.classList.add("flag-" + info.flag);
        card.tabIndex = 0;
        card.setAttribute("role", "button");
      }
      if (info.full) card.classList.add("is-full");
      if (target && target.id === info.id) card.classList.add("is-target");
      if (pending?.kind === "mine" && pending.mineId === info.id) card.classList.add("is-pending");

      const tokensHtml = info.entries.length
        ? info.entries.map((entry) => {
            const player = playerInfo(entry.id);
            const tipKey = "token_" + info.id + "_" + player.index;
            return `<span class="gold-rush-token-chip" ${TIP_ATTR}="${tipKey}">${markerHtml(player)}<span class="gold-rush-token-name">${esc(player.name)}</span><b>${entry.count}</b></span>`;
          }).join("")
        : '<span class="gold-rush-muted">No tokens yet</span>';
      const flagHtml = placing && !info.full
        ? `<span class="gold-rush-flag flag-${info.flag}" ${TIP_ATTR}="flag_${info.flag}">${flagLabel(info.flag)}</span>`
        : "";

      card.innerHTML =
        `<div class="gold-rush-mine-head">`
        + `<span class="gold-rush-mine-id"><i class="gold-rush-dot" aria-hidden="true"></i>${info.emoji ? `<span aria-hidden="true">${info.emoji}</span>` : ""}<span class="gold-rush-mine-name">${esc(info.name)}</span></span>`
        + `<span class="gold-rush-mine-pot" ${TIP_ATTR}="pot"><span aria-hidden="true">💰</span> <b>${info.goldTotal}</b></span>`
        + "</div>"
        + `<div class="gold-rush-mine-mid">`
        + `<span class="gold-rush-mine-miners" ${TIP_ATTR}="miners"><span aria-hidden="true">⛏️</span> <b>${info.miners}</b></span>`
        + `<span class="gold-rush-mine-slots" ${TIP_ATTR}="gold_slots">Gold <b>${info.goldCount}</b>/${info.maxGold}</span>`
        + "</div>"
        + `<div class="gold-rush-mine-tokens" ${TIP_ATTR}="mine_tokens">${tokensHtml}</div>`
        + `<div class="gold-rush-mine-gold" ${TIP_ATTR}="gold_slots" aria-label="Gold cards">${goldSlotsHtml(info)}</div>`
        + flagHtml;

      if (placeable) {
        const choose = () => {
          pending = { kind: "mine", mineId: info.id };
          renderMines();
          explainWidget?.refresh();
        };
        card.addEventListener("click", choose);
        card.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            choose();
          }
        });
      }
      wrap.appendChild(card);
      if (pending?.kind === "mine" && pending.mineId === info.id) {
        const value = view.pending_card?.value ?? 0;
        wrap.appendChild(buildConfirm(`Place 💰${value} in ${info.name}?`, "Place here", "place_gold", () => {
          sendAction({ type: "place_gold", mine_id: info.id });
          clearSelection();
        }));
      }
      host.appendChild(wrap);
    });
  }

  function cardFace(card) {
    if (card.type === "gold") {
      return { kind: "Gold", value: `💰${card.value ?? 0}`, color: GOLD_COLOR };
    }
    const mine = mineById(card.mine_id);
    const emoji = MINE_EMOJI[card.mine_id] || "";
    return {
      kind: "Miner",
      value: `${emoji ? emoji + " " : ""}${mine ? mine.name : "Mine " + card.mine_id}`,
      color: mine ? (MINE_COLORS[mine.color] || mine.color || "#6b7280") : "#6b7280"
    };
  }

  function renderHand() {
    const row = el("goldRushHandRow");
    const host = el("goldRushHand");
    if (!row || !host) return;
    host.innerHTML = "";
    if (!view || view.mode === "classic") {
      row.classList.add("hidden");
      return;
    }
    row.classList.remove("hidden");
    const hand = ownHand();
    if (!hand.length) {
      host.innerHTML = '<span class="gold-rush-muted">No cards in hand</span>';
      return;
    }
    const playable = canPlayCards();
    hand.forEach((card, index) => {
      const face = cardFace(card);
      const wrap = document.createElement("div");
      wrap.className = "gold-rush-card-wrap";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gold-rush-card";
      button.style.setProperty("--card-color", face.color);
      button.setAttribute(EXPLAIN_ATTR, "card_" + index);
      button.disabled = !playable;
      if (pending?.kind === "card" && pending.index === index) button.classList.add("is-selected");
      button.innerHTML = `<span class="gold-rush-card-kind">${face.kind}</span><span class="gold-rush-card-value">${esc(face.value)}</span>`;
      button.addEventListener("click", () => {
        if (!playable) return;
        selectedHandIndex = index;
        pending = { kind: "card", index };
        renderHand();
        explainWidget?.refresh();
      });
      wrap.appendChild(button);
      if (pending?.kind === "card" && pending.index === index) {
        // A hand card is small, so its mask only carries the two buttons.
        wrap.appendChild(buildConfirm("", "Play", "play_card", () => {
          sendAction({ type: "play_card", hand_index: index });
          clearSelection();
        }, true));
      }
      host.appendChild(wrap);
    });
  }

  function renderPlayers() {
    const host = el("goldRushPlayers");
    if (!host) return;
    host.innerHTML = "";
    if (!view || !Array.isArray(view.players)) return;
    const scored = view.game_over || view.phase === "final_review";
    view.players.forEach((player, index) => {
      const info = playerInfo(player.player_id);
      const chip = document.createElement("span");
      chip.className = "gold-rush-player" + (info.isTurn ? " is-turn" : "");
      chip.setAttribute(EXPLAIN_ATTR, "player_" + index);
      chip.setAttribute(TIP_ATTR, "player_" + index);
      chip.innerHTML =
        markerHtml(info)
        + `<span class="gold-rush-player-name">${esc(info.name)}${info.isYou ? " (you)" : ""}</span>`
        + `<span class="gold-rush-player-meta">${tokenPips(player.tokens_available ?? 0)} · Hand ${player.hand_count ?? 0}`
        + (scored ? ` · <b>💰 ${player.score ?? 0}</b>` : "")
        + "</span>";
      host.appendChild(chip);
    });
  }

  function renderEmpty() {
    ["goldRushStatus", "goldRushActivity", "goldRushDecision", "goldRushMines", "goldRushHand", "goldRushPlayers"].forEach((id) => {
      const node = el(id);
      if (node) node.innerHTML = "";
    });
    el("goldRushDecision")?.classList.add("hidden");
    el("goldRushActivity")?.classList.add("hidden");
    el("goldRushHandRow")?.classList.add("hidden");
    const prompt = el("goldRushPrompt");
    if (prompt) prompt.textContent = promptText();
  }

  // ---- end-of-game review dialog ----

  function ensureReview() {
    if (reviewEl) return reviewEl;
    reviewEl = document.createElement("dialog");
    reviewEl.id = "goldRushReview";
    reviewEl.className = "gold-rush-review";
    reviewEl.innerHTML =
      '<div class="gold-rush-review-head">'
      + '<strong id="goldRushReviewTitle">Final scoring</strong>'
      + `<button type="button" class="gold-rush-review-close" data-gold-rush-review-close ${EXPLAIN_ATTR}="review_close">Close</button>`
      + "</div>"
      + `<div class="gold-rush-review-body" id="goldRushReviewBody" ${EXPLAIN_ATTR}="breakdown"></div>`
      + '<div class="gold-rush-review-foot" id="goldRushReviewFoot"></div>';
    document.body.appendChild(reviewEl);
    reviewEl.addEventListener("click", (event) => {
      if (event.target.closest("[data-gold-rush-review-close]")) {
        closeReview();
        return;
      }
      const action = event.target.closest("[data-gold-rush-review-action]");
      if (!action) return;
      const kind = action.getAttribute("data-gold-rush-review-action");
      if (kind === "confirm_end" || kind === "play_again") sendAction({ type: kind });
    });
    reviewEl.addEventListener("close", () => {
      if (!closingReview) reviewDismissed = true;
      closingReview = false;
    });
    return reviewEl;
  }

  function openReview() {
    if (!view || !(view.game_over || view.phase === "final_review")) return;
    const dialog = ensureReview();
    fillReview();
    reviewDismissed = false;
    if (!dialog.open) dialog.showModal();
  }

  function closeReview() {
    if (!reviewEl?.open) return;
    reviewDismissed = true;
    reviewEl.close();
  }

  function fillReview() {
    const body = el("goldRushReviewBody");
    const foot = el("goldRushReviewFoot");
    if (!body || !foot || !view) return;
    const players = Array.isArray(view.players) ? view.players : [];
    const winners = Array.isArray(view.winner) ? view.winner : [];
    const winnerNames = winners.map((playerId) => playerInfo(playerId).name).join(", ");
    const ranked = [...players].sort((first, second) =>
      (second.score ?? 0) - (first.score ?? 0) || (second.tokens_available ?? 0) - (first.tokens_available ?? 0));

    const totals = ranked.map((player) => {
      const info = playerInfo(player.player_id);
      const isWinner = winners.includes(player.player_id);
      return `<li class="${isWinner ? "is-winner" : ""}">${markerHtml(info)}<span class="gold-rush-review-name">${esc(info.name)}${info.isYou ? " (you)" : ""}${isWinner ? " 🏆" : ""}</span><b>💰 ${player.score ?? 0}</b><span class="gold-rush-review-meta">${player.tokens_available ?? 0} unused token(s)</span></li>`;
    }).join("");

    const mines = (Array.isArray(view.score_breakdown) ? view.score_breakdown : []).map((entry) => {
      const raw = mineById(entry.mine_id) || { id: entry.mine_id, name: entry.mine_name, tokens_by_player: entry.tokens_by_player || {} };
      const info = mineInfo({ ...raw, gold_total: entry.total_gold, gold_count: 0, gold_values: [] });
      const totalTokens = Number(entry.total_tokens) || 0;
      const tokenLine = info.entries.length
        ? info.entries.map((tokenEntry) => `${markerHtml(playerInfo(tokenEntry.id))} ${esc(playerInfo(tokenEntry.id).name)} ${tokenEntry.count}`).join(" · ")
        : "none";
      const gains = entry.gains_by_player || {};
      const gainLine = players
        .filter((player) => (gains[player.player_id] || 0) > 0)
        .map((player) => `${esc(playerInfo(player.player_id).name)} +${gains[player.player_id]}`).join(" · ");
      const shareLine = totalTokens
        ? `Each token earns 💰${entry.share ?? 0} · 💰${entry.remainder ?? 0} left over (discarded)`
        : "No tokens here, so nobody scores from this mine";
      return `<div class="gold-rush-breakdown-mine">`
        + `<div class="gold-rush-breakdown-head"><span>${info.emoji ? info.emoji + " " : ""}${esc(info.name)}</span><b>Pot 💰${entry.total_gold ?? 0}</b></div>`
        + `<div class="gold-rush-breakdown-line">Tokens: ${tokenLine}${totalTokens ? ` (total ${totalTokens})` : ""}</div>`
        + `<div class="gold-rush-breakdown-line">${shareLine}</div>`
        + `<div class="gold-rush-breakdown-gains">${gainLine ? "Gains: " + gainLine : "Nobody gains"}</div>`
        + "</div>";
    }).join("");

    body.innerHTML =
      `<p class="gold-rush-review-winner">${winnerNames ? `🏆 Winner: ${esc(winnerNames)}` : "Final scoring"}</p>`
      + `<section class="gold-rush-review-section" ${EXPLAIN_ATTR}="totals"><h4>Totals</h4><ol class="gold-rush-review-totals">${totals}</ol></section>`
      + `<section class="gold-rush-review-section" ${EXPLAIN_ATTR}="breakdown"><h4>Mine by mine</h4>${mines}</section>`;

    foot.innerHTML = "";
    const status = document.createElement("span");
    status.className = "gold-rush-review-status";
    const ready = Array.isArray(view.final_ready) ? view.final_ready : [];
    if (view.game_over) {
      status.textContent = "All results confirmed.";
      // The dialog's delegated click listener sends the action once.
      const again = actionButton("Play Again", "play_again", null);
      again.setAttribute("data-gold-rush-review-action", "play_again");
      foot.append(status, again);
      return;
    }
    status.textContent = `Confirmed ${ready.length}/${players.length}`;
    foot.appendChild(status);
    if (Array.isArray(view.legal_actions) && view.legal_actions.includes("confirm_end")) {
      const confirm = actionButton("Confirm results", "confirm_end", null);
      confirm.setAttribute("data-gold-rush-review-action", "confirm_end");
      foot.appendChild(confirm);
    } else {
      const note = document.createElement("span");
      note.className = "gold-rush-review-note";
      note.textContent = "You confirmed. Waiting for the table…";
      foot.appendChild(note);
    }
  }

  function syncReview() {
    const inReview = Boolean(view) && (view.game_over || view.phase === "final_review");
    if (!inReview) {
      if (wasInReview) {
        wasInReview = false;
        reviewDismissed = false;
        if (reviewEl?.open) {
          closingReview = true;
          reviewEl.close();
        }
      }
      return;
    }
    ensureReview();
    fillReview();
    if (!wasInReview) {
      wasInReview = true;
      reviewDismissed = false;
    }
    if (!reviewDismissed && !reviewEl.open) reviewEl.showModal();
  }

  // ---- tooltips for labels that are not interactive ----

  function tipNode() {
    if (!tooltipEl) {
      tooltipEl = document.createElement("div");
      tooltipEl.id = "goldRushTooltip";
      tooltipEl.className = "gold-rush-tooltip hidden";
      tooltipEl.setAttribute("role", "tooltip");
      document.body.appendChild(tooltipEl);
    }
    return tooltipEl;
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tipTimer = null;
    if (tooltipEl) tooltipEl.classList.add("hidden");
  }

  function showTip(node, autoHide) {
    if (!node || explainWidget?.isActive?.()) return;
    const key = node.getAttribute(TIP_ATTR);
    const entry = key ? TIPS[key] : null;
    const text = entry ? pick(entry) : "";
    if (!text) {
      hideTip();
      return;
    }
    const tip = tipNode();
    tip.textContent = text;
    tip.classList.remove("hidden");
    const anchor = node.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    let left = anchor.left + anchor.width / 2 - box.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - box.width - 8));
    let top = anchor.bottom + 6;
    if (top + box.height > window.innerHeight - 8) top = Math.max(8, anchor.top - box.height - 6);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    clearTimeout(tipTimer);
    tipTimer = autoHide ? setTimeout(hideTip, 3000) : null;
  }

  // ---- selection and gestures ----

  function clearSelection() {
    if (selectedHandIndex === null && !pending) return;
    selectedHandIndex = null;
    pending = null;
    renderHand();
    renderMines();
    explainWidget?.refresh();
  }

  function bindGestures() {
    const root = el("goldRushPanel");
    if (!root || root.dataset.goldRushBound === "1") return;
    root.dataset.goldRushBound = "1";
    root.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, touch: event.pointerType === "touch" };
    });
    document.addEventListener("pointermove", (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > TAP_SLOP) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      const press = gesture;
      gesture = null;
      if (press.moved) {
        suppressClickUntil = Date.now() + 250;
        hideTip();
        return;
      }
      if (press.touch) {
        const node = event.target.closest?.("[" + TIP_ATTR + "]");
        if (node && root.contains(node) && !node.closest(".is-placeable, button")) showTip(node, true);
      }
    }, true);
    document.addEventListener("pointercancel", () => { gesture = null; }, true);
    root.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest?.("[" + TIP_ATTR + "]");
      if (node) showTip(node, false);
    });
    root.addEventListener("pointerout", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest?.("[" + TIP_ATTR + "]");
      if (node && !node.contains(event.relatedTarget)) hideTip();
    });
    root.addEventListener("focusin", (event) => {
      const node = event.target.closest?.("[" + TIP_ATTR + "]");
      if (node) showTip(node, false);
    });
    root.addEventListener("focusout", hideTip);
    // A drag never selects a card or a mine. Clicking empty space cancels the
    // current choice, which is why there is no Clear Selection button.
    root.addEventListener("click", (event) => {
      if (Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.target.closest("button, .gold-rush-mine, .gold-rush-confirm")) return;
      clearSelection();
    }, true);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (reviewEl?.open) {
        // The native dialog closes on Escape. Record the dismissal here, because
        // the dialog "close" event is queued and a state update arriving before
        // it would otherwise reopen the review.
        reviewDismissed = true;
        return;
      }
      if (explainWidget?.isActive?.() || hintWidget?.isOpen?.()) return;
      hideTip();
      clearSelection();
    });
  }

  // ---- shared Help / Explain / Hint widgets ----

  function renderHint(lang) {
    const tools = window.goldRushHintTools;
    if (!tools || typeof tools.build !== "function") return "<p>Hints are unavailable.</p>";
    const advice = tools.build(view, {}, lang);
    const items = advice.items
      .map((item) => `<li><h4>${esc(item.title)}</h4><p>${esc(item.reason)}</p></li>`)
      .join("");
    return `<p class="gold-rush-hint-summary">${esc(advice.summary)}</p>`
      + `<ol class="gold-rush-hint-list">${items}</ol>`
      + `<p class="gold-rush-hint-caveat">${esc(advice.caveat)}</p>`;
  }

  function openHelp() {
    if (typeof window.obgOpenGameHelp === "function") window.obgOpenGameHelp(GAME_ID);
  }

  function initWidgets() {
    if (widgetsReady) return;
    widgetsReady = true;
    if (typeof window.obgCreateExplain === "function") {
      explainWidget = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: EXPLAIN_ATTR,
        explanations: EXPLANATIONS,
        button: el("goldRushExplainBtn"),
        root: () => document,
        bypass: ["#goldRushHelpBtn", "#goldRushExplainBtn", ".obg-hint-dialog", ".obg-help-dialog", "[data-gold-rush-review-close]"],
        onChange: () => hideTip()
      });
    }
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: el("goldRushHintBtn"),
        className: "gold-rush-hint-dialog",
        onOpen: () => { explainWidget?.exit(); hideTip(); },
        render: renderHint
      });
    }
    el("goldRushHelpBtn")?.addEventListener("click", () => {
      explainWidget?.exit();
      hintWidget?.close();
      hideTip();
      openHelp();
    });
    el("goldRushExplainBtn")?.addEventListener("click", () => {
      hintWidget?.close();
      explainWidget?.toggle();
    });
    el("goldRushHintBtn")?.addEventListener("click", () => {
      hideTip();
      hintWidget?.open();
    });
  }

  function render() {
    if (!view) {
      renderEmpty();
      return;
    }
    refreshTexts();
    renderStatus();
    renderPrompt();
    renderActivity();
    renderDecision();
    renderHand();
    renderMines();
    renderPlayers();
    syncReview();
    hintWidget?.refresh();
    explainWidget?.refresh();
  }

  // ---- public entry points used by app.js / room.js ----

  window.renderGoldRushGameState = function (data) {
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) {
      currentGameType = GAME_ID;
      if (typeof setGamePanelVisibility === "function") setGamePanelVisibility(GAME_ID);
    }
    const nextView = data && data.view ? data.view : null;
    if (nextView) {
      const leavingReview = view && (view.game_over || view.phase === "final_review")
        && !(nextView.game_over || nextView.phase === "final_review");
      if (!view || leavingReview) {
        selectedHandIndex = null;
        pending = null;
      }
      view = nextView;
      const hand = ownHand();
      if (selectedHandIndex !== null && selectedHandIndex >= hand.length) {
        selectedHandIndex = null;
        pending = null;
      }
      if (pending?.kind === "mine" && !canPlaceGold(pending.mineId)) pending = null;
      if (pending?.kind === "card" && !canPlayCards()) pending = null;
      pushActivity(data);
    }
    initWidgets();
    bindGestures();
    render();
  };

  window.clearGoldRushState = function () {
    view = null;
    selectedHandIndex = null;
    pending = null;
    activity = [];
    reviewDismissed = false;
    wasInReview = false;
    hideTip();
    hintWidget?.close();
    explainWidget?.exit();
    if (reviewEl?.open) {
      closingReview = true;
      reviewEl.close();
    }
    renderEmpty();
  };

  window.showGoldRushHeaderActions = function (show) {
    const host = el("goldRushHeaderActions");
    if (host) host.style.display = show ? "flex" : "none";
    if (!show) {
      hintWidget?.close();
      explainWidget?.exit();
      hideTip();
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { initWidgets(); bindGestures(); }, { once: true });
  } else {
    initWidgets();
    bindGestures();
  }
})();
