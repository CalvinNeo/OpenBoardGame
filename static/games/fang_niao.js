(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Static bird data. Thresholds mirror game/fang_niao.py BIRD_CONFIGS
   * and are refreshed from view.bird_config whenever the server sends it.
   * ------------------------------------------------------------------ */
  const BIRDS = [
    { id: "flamingo", zh: "火烈鸟", en: "Flamingo", emoji: "🦩", color: "#fb7185", count: 7, small: 2, big: 3 },
    { id: "owl", zh: "猫头鹰", en: "Owl", emoji: "🦉", color: "#f59e0b", count: 10, small: 3, big: 4 },
    { id: "toucan", zh: "大嘴鸟", en: "Toucan", emoji: "🦚", color: "#0ea5e9", count: 10, small: 3, big: 4 },
    { id: "duck", zh: "鸭子", en: "Duck", emoji: "🦆", color: "#facc15", count: 10, small: 3, big: 4 },
    { id: "pelican", zh: "鹈鹕", en: "Pelican", emoji: "🦢", color: "#2dd4bf", count: 10, small: 3, big: 4 },
    { id: "parrot", zh: "鹦鹉", en: "Parrot", emoji: "🦜", color: "#4ade80", count: 13, small: 4, big: 6 },
    { id: "sparrow", zh: "麻雀", en: "Sparrow", emoji: "🐦", color: "#a8a29e", count: 16, small: 4, big: 6 },
    { id: "magpie", zh: "喜鹊", en: "Magpie", emoji: "🪶", color: "#818cf8", count: 20, small: 5, big: 7 },
  ];
  const BIRD_META = {};
  BIRDS.forEach((bird) => { BIRD_META[bird.id] = bird; });

  const PLAYER_MARKS = ["fn-mark-circle", "fn-mark-square", "fn-mark-triangle", "fn-mark-diamond", "fn-mark-hexagon"];
  const PLAYER_COLORS = ["#2563eb", "#dc2626", "#059669", "#d97706", "#7c3aed"];

  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  const byId = (id) => document.getElementById(id);
  const isEn = () => typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en";
  const tr = (zh, en) => (isEn() ? en : zh);

  /* ------------------------------------------------------------------ *
   * Help (bilingual, tabbed, shared widget)
   * ------------------------------------------------------------------ */
  function helpBirdLabel(id, lang) {
    const bird = BIRD_META[id];
    if (!bird) return id;
    return lang === "en" ? `${bird.en} (${bird.emoji})` : `${bird.zh}(${bird.emoji})`;
  }

  function birdTable(lang) {
    const head = lang === "en"
      ? "<tr><th>Bird</th><th>Cards in deck</th><th>Small flock, keep 1</th><th>Big flock, keep 2</th></tr>"
      : "<tr><th>鸟种</th><th>牌库张数</th><th>小群，留 1</th><th>大群，留 2</th></tr>";
    const body = BIRDS.map((bird) =>
      `<tr><td>${helpBirdLabel(bird.id, lang)}</td><td>${bird.count}</td><td>${bird.small}</td><td>${bird.big}</td></tr>`
    ).join("");
    return `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
  }

  const FANG_NIAO_HELP = {
    gameId: "fang_niao",
    title: { zh: "方鸟", en: "Square Bird" },
    basic: {
      win: {
        zh: "先让收藏区有 7 种不同的鸟，或者有 2 种鸟各不少于 3 张，就立刻获胜。",
        en: "Win as soon as your collection holds 7 different birds, or 2 bird types with at least 3 of each.",
      },
      turn: {
        zh: "把手里某一种鸟全部放到一行的一端，夹走两只同种鸟之间的牌，然后可以把手牌凑够数的鸟收藏起来。",
        en: "Lay every bird of one type at a row end, capture the cards between matching birds, then bank any flock that reached its threshold.",
      },
      key: {
        zh: "出牌前先看四行两端的同种鸟在哪里，优先选能夹到最多牌、还能顺带凑够小群或大群的位置。",
        en: "Look at both ends of every row before you lay, and pick the spot that captures the most cards and completes a small or big flock.",
      },
    },
    sections: [
      {
        id: "setup",
        label: { zh: "开局", en: "Setup" },
        html: {
          zh: "<p>四行各翻开 3 张互不相同的鸟。每位玩家拿 8 张手牌，另外各有 1 张鸟直接放进收藏区。起始玩家随机决定。</p>",
          en: "<p>Each of the four rows starts with 3 different birds. Every player draws 8 cards and also gets 1 bird placed straight into their collection. The starting player is chosen at random.</p>",
        },
      },
      {
        id: "lay",
        label: { zh: "放鸟与夹取", en: "Lay and capture" },
        html: {
          zh: "<p>轮到你时必须先放鸟。选手里的一种鸟，把这种鸟<strong>全部</strong>放到某一行的左端(⬅️)或右端(➡️)。系统会从你放鸟的那一端往里找第一张同种鸟。</p><ul><li>两只同种鸟之间夹着牌时，你把中间的牌全部收进手牌，刚放下的鸟并到这一端。</li><li>这一端往里没有同种鸟，或者第一张同种鸟紧挨着端点、中间没有牌，就夹不到东西，改为从牌库(🃏)抽 2 张。</li></ul><p>行端的角标会提前告诉你能夹到几张牌，确认放鸟之前可以先看预览。</p>",
          en: "<p>Your turn starts with a lay. Choose one bird type and put <strong>every</strong> card of that type at the left end (⬅️) or right end (➡️) of a row. The game scans inward from that end for the first bird of the same type.</p><ul><li>If cards sit between the two matching birds, you take all of them into your hand and your birds join that end of the row.</li><li>If there is no matching bird, or the first match sits right at the end with nothing between, you capture nothing and draw 2 cards from the deck (🃏) instead.</li></ul><p>The badge on each row end shows how many cards you would capture before you confirm.</p>",
        },
      },
      {
        id: "bank",
        label: { zh: "收藏与胜利", en: "Bank and win" },
        html: {
          zh: "<p>放鸟之后可以反复收藏。手里某种鸟达到小群门槛时，点它并确认收藏，这种鸟会全部离开手牌，收藏区留下 1 张，多出来的进弃牌堆(♻️)。达到大群门槛则留下 2 张。</p><p>满足下面任一条件就立刻获胜。</p><ul><li>收藏区有 7 种不同的鸟。</li><li>收藏区有 2 种鸟各不少于 3 张。</li></ul><p>结束回合时如果手牌为空，其他玩家弃掉全部手牌，所有人重抽 8 张。</p>",
          en: "<p>After laying you may bank as often as you like. When one bird type reaches its small flock threshold, tap it and confirm to bank: all of that type leaves your hand, 1 card goes to your collection and the rest goes to the discard pile (♻️). Reaching the big flock threshold banks 2 cards instead.</p><p>You win immediately when either condition is met.</p><ul><li>Your collection holds 7 different birds.</li><li>Your collection holds 2 bird types with at least 3 of each.</li></ul><p>If your hand is empty when you end your turn, every other player discards their hand and everyone draws 8 new cards.</p>",
        },
      },
      {
        id: "birds",
        label: { zh: "鸟种与门槛", en: "Birds and thresholds" },
        html: {
          zh: "<p>鸟越稀有，牌库里越少，凑成群需要的张数也越少。</p>" + birdTable("zh"),
          en: "<p>Rarer birds have fewer copies in the deck and need fewer cards to form a flock.</p>" + birdTable("en"),
        },
      },
      {
        id: "icons",
        label: { zh: "界面图标", en: "Board icons" },
        html: {
          zh: "<ul><li>牌库(🃏)显示还没抽走的张数，抽空后弃牌堆会自动洗回去。</li><li>弃牌堆(♻️)存放收藏时多出的牌和换手时弃掉的手牌。</li><li>行端(⬅️)(➡️)上的角标表示把当前选中的鸟放在这里能夹到几张牌，写着 Draw 2 表示夹不到、改为抽 2 张。</li><li>手牌牌面上的小群和大群是收藏门槛，达标的那个会变成绿色。</li><li>玩家区的两排小方格分别表示距离 7 种和两种 3 张还差多少。</li></ul>",
          en: "<ul><li>Deck (🃏) shows how many cards are still undrawn. When it runs out, the discard pile is shuffled back in.</li><li>Discard pile (♻️) holds the spare cards from banking and the hands discarded on a redeal.</li><li>The badge on a row end (⬅️) (➡️) shows how many cards the selected bird would capture there. Draw 2 means no capture, so you draw 2 cards instead.</li><li>Small and big flock labels on a hand card are the banking thresholds. A reached threshold turns green.</li><li>The two meters in the players area show how far each player is from 7 types and from two flocks of 3.</li></ul>",
        },
      },
    ],
  };

  /* ------------------------------------------------------------------ *
   * Explain registry. Static keys are declared here so the markup and the
   * registry stay in sync; per-render keys are added below.
   * ------------------------------------------------------------------ */
  const FANG_NIAO_EXPLANATIONS = {
    hint: {
      zh: "提示：按当前局面列出优先建议和理由。点提示里的定位按钮会直接选中对应的鸟和位置，不会替你出牌。",
      en: "Hint: lists the best moves for the current position with reasons. Show me selects the bird and the row end for you without playing anything.",
    },
    status: {
      zh: "状态栏：显示轮到谁、牌库和弃牌堆各剩多少张，以及本回合进行到哪一步。轮到你时左侧标记会变蓝。",
      en: "Status bar: shows whose turn it is, how many cards are left in the deck and the discard pile, and which step of the turn you are in. The turn tag turns blue when it is your move.",
    },
    deck: {
      zh: "牌库：还没被抽走的牌。放鸟没夹到牌时要抽 2 张。牌库抽空后，弃牌堆会自动洗回去。",
      en: "Deck: the cards that have not been drawn yet. You draw 2 cards when a lay captures nothing. When the deck runs out, the discard pile is shuffled back in.",
    },
    discard: {
      zh: "弃牌堆：收藏时多出来的牌，以及换手时其他玩家弃掉的手牌。牌库抽空后会洗回牌库。",
      en: "Discard pile: spare cards from banking and the hands thrown away on a redeal. It is shuffled back into the deck when the deck runs out.",
    },
    phase: {
      zh: "当前步骤：Lay birds 是放鸟阶段，需要选一种手牌放到某一行的一端。Bank / End turn 是收藏阶段，可以收藏够数的鸟或直接结束回合。",
      en: "Current step: Lay birds means you still have to lay one bird type at a row end. Bank / End turn means you may bank flocks that reached their threshold, or end the turn.",
    },
    lastAction: {
      zh: "上一手：最近一次行动的结果，用来确认对手放了什么鸟、夹走了几张，或者有没有收藏。",
      en: "Last move: the result of the most recent action, so you can see what an opponent laid, how many cards were captured, and whether a flock was banked.",
    },
    result: {
      zh: "终局：显示获胜玩家和达成的是哪一个胜利条件。收藏区里的鸟就是这一局的最终结果。",
      en: "Result: shows the winner and which win condition was met. The collections are the final result of the game.",
    },
    fence: {
      zh: "围栏：四行公共鸟牌。你把一种手牌鸟放到某一行的左端或右端，从这一端往里找第一张同种鸟，中间夹着的牌全部收进手牌。找不到或中间没有牌，就改为抽 2 张。",
      en: "Fence: four public rows. You lay one bird type at the left or right end of a row, and the game scans inward for the first matching bird. Every card in between goes to your hand. With no match, or no cards in between, you draw 2 cards instead.",
    },
    hand: {
      zh: "你的手牌：每张牌显示手里这种鸟的数量，以及小群和大群两个收藏门槛。达到小群可以收藏 1 张，达到大群可以收藏 2 张，多出来的弃掉。放鸟时会把这种鸟全部打出去。",
      en: "Your hand: each card shows how many of that bird you hold and its small and big flock thresholds. A small flock banks 1 card, a big flock banks 2, and the rest is discarded. Laying a bird plays every card of that type.",
    },
    players: {
      zh: "玩家区：显示每位玩家的手牌数量和已收藏的鸟。胜利条件二选一：收藏 7 种不同的鸟，或者 2 种鸟各不少于 3 张。",
      en: "Players: shows each player's hand size and collection. You win either by collecting 7 different birds, or by holding at least 3 cards in each of 2 bird types.",
    },
    endTurn: {
      zh: "结束回合：放鸟之后可以先收藏够数的鸟，也可以直接结束。结束时如果手牌为空，其他玩家弃掉全部手牌，所有人重抽 8 张。",
      en: "End Turn: after laying you may bank flocks first, or end the turn right away. If your hand is empty when you end, every other player discards their hand and everyone draws 8 new cards.",
    },
    place: {
      zh: "放鸟：把选中的这种鸟全部放到这一行选定的这一端，并按规则夹走中间的牌或抽 2 张。",
      en: "Place: lays every card of the selected bird at the chosen end of this row, then captures the cards in between or draws 2 cards.",
    },
    bank: {
      zh: "收藏：把这种鸟全部亮出，达到小群留 1 张、达到大群留 2 张放进收藏区，其余进弃牌堆。",
      en: "Bank: turns in every card of this bird. A small flock keeps 1 card in your collection, a big flock keeps 2, and the rest goes to the discard pile.",
    },
    cancel: {
      zh: "取消：关掉这个确认蒙版，不会提交任何行动。",
      en: "Cancel: closes this confirmation mask without sending any action.",
    },
  };

  const tips = {};
  const explain = (key, zh, en) => { FANG_NIAO_EXPLANATIONS[key] = { zh: zh, en: en }; };
  const tip = (key, zh, en) => { tips[key] = { zh: zh, en: en }; };

  /* ------------------------------------------------------------------ *
   * DOM handles (the loader injects the markup before this script runs)
   * ------------------------------------------------------------------ */
  const panel = byId("fangNiaoPanel");
  const rowsEl = byId("fangNiaoRows");
  const handEl = byId("fangNiaoHand");
  const playersEl = byId("fangNiaoPlayers");
  const promptEl = byId("fangNiaoPrompt");
  const tipEl = byId("fangNiaoTip");
  const resultEl = byId("fangNiaoResult");
  const fenceNoteEl = byId("fangNiaoFenceNote");
  const handCountEl = byId("fangNiaoHandCount");
  const endBtn = byId("fangNiaoEndBtn");
  const hintBtn = byId("fangNiaoHintBtn");
  const helpBtn = byId("fangNiaoHelpBtn");
  const explainBtn = byId("fangNiaoExplainBtn");
  const headerEl = byId("fangNiaoHeaderActions");

  /* ------------------------------------------------------------------ *
   * View state
   * ------------------------------------------------------------------ */
  let view = null;
  let configMap = {};
  let selectedBird = null;
  let pendingPlay = null;
  let pendingBank = null;
  let flashText = null;
  let flashTimer = null;
  let tipTimer = null;
  let lastActionKey = "";
  let lastRoomId = null;
  const lastSentAt = {};

  const legal = () => (view && Array.isArray(view.legal_actions) ? view.legal_actions : []);
  const canPlay = () => legal().includes("play_birds");
  const canBank = () => legal().includes("bank_birds");
  const canEnd = () => legal().includes("end_turn");
  const isMyTurn = () => Boolean(view && !view.game_over && view.you && view.current_turn === view.you);

  function setConfig(nextView) {
    configMap = {};
    (Array.isArray(nextView.bird_config) ? nextView.bird_config : []).forEach((item) => {
      if (item && item.id) configMap[item.id] = item;
    });
  }

  function birdInfo(type) {
    const base = BIRD_META[type] || { id: type, zh: type, en: type, emoji: "🐦", color: "#cbd5e1", count: 0, small: 0, big: 0 };
    const cfg = configMap[type] || {};
    const pick = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback);
    return {
      id: base.id,
      zh: base.zh,
      en: base.en,
      emoji: base.emoji,
      color: base.color,
      count: pick(cfg.count, base.count),
      small: pick(cfg.small, base.small),
      big: pick(cfg.big, base.big),
    };
  }

  const birdName = (type) => (isEn() ? birdInfo(type).en : birdInfo(type).zh);
  const birdLabel = (type) => `${birdInfo(type).emoji} ${birdName(type)}`;

  function countBy(list) {
    const counts = {};
    (Array.isArray(list) ? list : []).forEach((item) => { counts[item] = (counts[item] || 0) + 1; });
    return counts;
  }

  function progress(collection) {
    const entries = Object.keys(collection || {}).map((key) => Number(collection[key] || 0)).filter((n) => n > 0);
    return { species: entries.length, big: entries.filter((n) => n >= 3).length };
  }

  const playerById = (id) => ((view && Array.isArray(view.players) ? view.players : []).find((player) => player.player_id === id) || null);
  const playerName = (id) => {
    const player = playerById(id);
    if (player && player.name) return player.name;
    if (typeof findPlayerName === "function") return findPlayerName(view, id) || "-";
    return id || "-";
  };

  // Mirrors the capture rule on the server: scan inward from the chosen end to
  // the first matching bird and take everything in between.
  function captureInfo(row, bird, side) {
    const list = Array.isArray(row) ? row : [];
    let matchIndex = -1;
    const capturedIndices = [];
    if (side === "left") {
      matchIndex = list.findIndex((type) => type === bird);
      if (matchIndex > 0) for (let i = 0; i < matchIndex; i += 1) capturedIndices.push(i);
    } else {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i] === bird) { matchIndex = i; break; }
      }
      if (matchIndex >= 0 && matchIndex < list.length - 1) {
        for (let i = matchIndex + 1; i < list.length; i += 1) capturedIndices.push(i);
      }
    }
    return {
      matchIndex: matchIndex,
      capturedIndices: capturedIndices,
      capturedTypes: capturedIndices.map((index) => list[index]),
    };
  }

  function handCount(type) {
    return (Array.isArray(view && view.hand) ? view.hand : []).filter((card) => card === type).length;
  }

  function isBankable(type) {
    const info = birdInfo(type);
    return handCount(type) >= info.small;
  }

  /* ------------------------------------------------------------------ *
   * Small DOM builders
   * ------------------------------------------------------------------ */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, className, onClick, explainKey) {
    const node = el("button", className, label);
    node.type = "button";
    if (explainKey) node.setAttribute("data-fang-niao-explain", explainKey);
    node.addEventListener("click", onClick);
    return node;
  }

  /* ------------------------------------------------------------------ *
   * Status bar, last action and result
   * ------------------------------------------------------------------ */
  function lastActionText() {
    const last = view && view.last_action;
    if (!last || !last.type) return "No moves yet";
    const actor = playerName(last.player_id);
    if (last.type === "play") {
      const side = last.side === "left" ? "left" : "right";
      const rowNumber = Number(last.row_index) + 1;
      const outcome = Number.isInteger(last.captured) && last.captured > 0
        ? `captured ${last.captured}`
        : `drew ${Number(last.drew) || 0}`;
      return `Last: ${actor} laid ${birdLabel(last.bird_type)} on Row ${rowNumber} ${side} · ${outcome}`;
    }
    if (last.type === "bank") {
      return `Last: ${actor} banked ${birdLabel(last.bird_type)} · kept ${last.kept}`;
    }
    if (last.type === "end") {
      return last.reset
        ? `Last: ${actor} ended the turn · everyone redrew 8 cards`
        : `Last: ${actor} ended the turn`;
    }
    return `Last: ${actor}`;
  }

  function renderStatus() {
    const turnEl = byId("fangNiaoTurn");
    const deckEl = byId("fangNiaoDeck");
    const discardEl = byId("fangNiaoDiscard");
    const phaseEl = byId("fangNiaoPhase");
    const lastEl = byId("fangNiaoLastAction");
    if (!turnEl) return;

    const mine = isMyTurn();
    if (view.game_over) {
      turnEl.textContent = "Game over";
    } else if (mine) {
      turnEl.textContent = "Your turn";
    } else {
      turnEl.textContent = `${playerName(view.current_turn)}'s turn`;
    }
    turnEl.classList.toggle("is-yours", mine);

    const deck = Number.isInteger(view.deck_count) ? view.deck_count : 0;
    const discard = Number.isInteger(view.discard_count) ? view.discard_count : 0;
    deckEl.textContent = String(deck);
    discardEl.textContent = String(discard);
    phaseEl.textContent = view.game_over ? "Finished" : view.phase === "bank" ? "Bank / End turn" : "Lay birds";
    if (lastEl) lastEl.textContent = lastActionText();

    tip("deck",
      `牌库还剩 ${deck} 张。放鸟没夹到牌时抽 2 张，抽空后弃牌堆会洗回来。`,
      `The deck has ${deck} cards left. You draw 2 when a lay captures nothing, and the discard pile is shuffled back in when it runs out.`);
    tip("discard",
      `弃牌堆有 ${discard} 张。收藏时多出的牌和换手时弃掉的手牌都在这里，抽空牌库后会洗回去。`,
      `The discard pile has ${discard} cards. Spare cards from banking and discarded hands land here, and it is shuffled back when the deck runs out.`);
    tip("phase",
      view.phase === "bank"
        ? "收藏阶段：可以收藏够数的鸟，也可以直接结束回合。"
        : "放鸟阶段：选一种手牌鸟，放到某一行的一端。",
      view.phase === "bank"
        ? "Bank step: bank any flock that reached its threshold, or end the turn."
        : "Lay step: pick one bird type and lay it at a row end.");
    tip("lastAction",
      "上一手：最近一次行动的结果。",
      "Last move: the result of the most recent action.");
    explain("deck",
      `牌库还剩 ${deck} 张。放鸟没夹到牌时要抽 2 张。牌库抽空后，弃牌堆会自动洗回去。`,
      `The deck has ${deck} cards left. You draw 2 cards when a lay captures nothing. When the deck runs out, the discard pile is shuffled back in.`);
    explain("discard",
      `弃牌堆有 ${discard} 张。收藏时多出来的牌，以及换手时其他玩家弃掉的手牌都在这里。牌库抽空后会洗回牌库。`,
      `The discard pile has ${discard} cards. Spare cards from banking and the hands discarded on a redeal land here. It is shuffled back into the deck when the deck runs out.`);
  }

  function renderResult() {
    if (!resultEl) return;
    if (!view || !view.game_over || !view.winner) {
      resultEl.classList.add("hidden");
      resultEl.replaceChildren();
      return;
    }
    const winner = playerById(view.winner);
    const won = progress(winner ? winner.collection : {});
    const reasons = [];
    if (won.species >= 7) reasons.push("7 different birds");
    if (won.big >= 2) reasons.push("two flocks of 3 or more");
    const reason = reasons.join(" and ") || "the win condition";
    const crown = el("span", "fn-result-crown", "🏆");
    crown.setAttribute("aria-hidden", "true");
    resultEl.replaceChildren(crown, el("strong", "fn-result-name", playerName(view.winner)), el("span", "fn-result-reason", ` wins · ${reason}`));
    resultEl.classList.remove("hidden");
  }

  /* ------------------------------------------------------------------ *
   * Fence rows
   * ------------------------------------------------------------------ */
  function sideButton(rowIndex, side, row) {
    const node = button("", "fn-side fn-side-" + side, () => onSideClick(rowIndex, side), `side:${rowIndex}:${side}`);
    const arrow = el("span", "fn-side-arrow", side === "left" ? "⬅️" : "➡️");
    arrow.setAttribute("aria-hidden", "true");
    node.appendChild(arrow);
    const sideZh = side === "left" ? "左端" : "右端";
    const sideEn = side === "left" ? "left end" : "right end";

    if (selectedBird && canPlay()) {
      const info = captureInfo(row, selectedBird, side);
      const count = info.capturedIndices.length;
      const badge = el("span", "fn-outcome " + (count ? "is-capture" : "is-draw"), count ? `+${count}` : "Draw 2");
      node.appendChild(badge);
      node.classList.add(count ? "has-capture" : "no-capture");
      node.setAttribute("aria-label", count ? `Lay on row ${rowIndex + 1} ${sideEn}, capture ${count}` : `Lay on row ${rowIndex + 1} ${sideEn}, draw 2`);
      const names = info.capturedTypes.map((type) => birdName(type)).join("、");
      const namesEn = info.capturedTypes.map((type) => birdName(type)).join(", ");
      explain(`side:${rowIndex}:${side}`,
        count
          ? `把选中的 ${birdLabel(selectedBird)} 放到第 ${rowIndex + 1} 行${sideZh}：从这一端往里第一张同种鸟在第 ${info.matchIndex + 1} 张，中间 ${count} 张（${names}）会被夹进手牌。`
          : `把选中的 ${birdLabel(selectedBird)} 放到第 ${rowIndex + 1} 行${sideZh}：这一端夹不到牌，放下后改为抽 2 张。`,
        count
          ? `Lay the selected ${birdLabel(selectedBird)} at the ${sideEn} of Row ${rowIndex + 1}: the first matching bird is card ${info.matchIndex + 1}, so the ${count} card(s) in between (${namesEn}) go to your hand.`
          : `Lay the selected ${birdLabel(selectedBird)} at the ${sideEn} of Row ${rowIndex + 1}: nothing can be captured from this end, so you draw 2 cards instead.`);
    } else {
      node.classList.add("is-idle");
      node.setAttribute("aria-label", `Lay on row ${rowIndex + 1} ${sideEn}`);
      explain(`side:${rowIndex}:${side}`,
        `把选中的鸟放到第 ${rowIndex + 1} 行${sideZh}。先在下面选一种手牌鸟，这里就会显示能夹到几张牌。`,
        `Lay the selected bird at the ${sideEn} of Row ${rowIndex + 1}. Pick a bird in your hand first and this button shows how many cards you would capture.`);
    }
    if (pendingPlay && pendingPlay.row === rowIndex && pendingPlay.side === side) node.classList.add("is-armed");
    return node;
  }

  function rowChip(rowIndex, cardIndex, type, row) {
    const info = birdInfo(type);
    const chip = el("span", "fn-chip");
    chip.style.setProperty("--fn-color", info.color);
    chip.dataset.fnTip = `card:${rowIndex}:${cardIndex}`;
    chip.setAttribute("data-fang-niao-explain", `card:${rowIndex}:${cardIndex}`);
    const emoji = el("span", "fn-chip-emoji", info.emoji);
    emoji.setAttribute("aria-hidden", "true");
    chip.append(emoji, el("span", "fn-chip-name", birdName(type)));
    if (cardIndex === 0) chip.classList.add("is-first");
    if (cardIndex === row.length - 1) chip.classList.add("is-last");

    let roleZh = "";
    let roleEn = "";
    if (pendingPlay && pendingPlay.row === rowIndex && selectedBird) {
      const capture = captureInfo(row, selectedBird, pendingPlay.side);
      if (capture.capturedIndices.includes(cardIndex)) {
        chip.classList.add("is-captured");
        roleZh = "按你当前的选择，这张会被夹进手牌。";
        roleEn = "With your current choice this card is captured into your hand.";
      } else if (capture.matchIndex === cardIndex && capture.capturedIndices.length) {
        chip.classList.add("is-match");
        roleZh = "按你当前的选择，这是被夹击的那张同种鸟，本身不会被拿走。";
        roleEn = "With your current choice this is the matching bird. It stays in the row.";
      }
    }
    const positionZh = `第 ${rowIndex + 1} 行第 ${cardIndex + 1} 张`;
    const positionEn = `Row ${rowIndex + 1}, card ${cardIndex + 1}`;
    tip(`card:${rowIndex}:${cardIndex}`,
      `${info.emoji} ${birdName(type)} · ${positionZh} · 小群 ${info.small} / 大群 ${info.big}`,
      `${info.emoji} ${birdName(type)} · ${positionEn} · small flock ${info.small} / big flock ${info.big}`);
    explain(`card:${rowIndex}:${cardIndex}`,
      `${positionZh}：${info.emoji} ${birdName(type)}。牌库共 ${info.count} 张，凑到 ${info.small} 张可以收藏 1 张，凑到 ${info.big} 张可以收藏 2 张。${roleZh}`,
      `${positionEn}: ${info.emoji} ${birdName(type)}. The deck holds ${info.count} of them. ${info.small} cards bank 1, ${info.big} cards bank 2. ${roleEn}`);
    return chip;
  }

  function playMask(rowIndex, row) {
    const info = birdInfo(selectedBird);
    const count = handCount(selectedBird);
    const capture = captureInfo(row, selectedBird, pendingPlay.side);
    const mask = el("div", "fn-mask fn-mask-play");
    const text = el("div", "fn-mask-text");
    const title = el("div", "fn-mask-title",
      `${info.emoji} ${birdName(selectedBird)} ×${count} → Row ${rowIndex + 1} ${pendingPlay.side}`);
    const detail = el("div", "fn-mask-detail",
      capture.capturedIndices.length
        ? `Capture ${capture.capturedIndices.length}: ${capture.capturedTypes.map((type) => birdInfo(type).emoji).join(" ")}`
        : "No capture · draw 2 from the deck");
    text.append(title, detail);
    const actions = el("div", "fn-mask-actions");
    actions.append(
      button("Place", "fn-btn fn-btn-primary", () => sendPlay(rowIndex, pendingPlay.side), "place"),
      button("Cancel", "fn-btn", () => { pendingPlay = null; renderRows(); renderPrompt(); }, "cancel")
    );
    mask.append(text, actions);
    return mask;
  }

  function renderRows() {
    if (!rowsEl) return;
    rowsEl.replaceChildren();
    const rows = Array.isArray(view.rows) ? view.rows : [];
    const last = view.last_action;
    rows.forEach((row, rowIndex) => {
      const list = Array.isArray(row) ? row : [];
      const rowEl = el("div", "fn-row");
      rowEl.setAttribute("data-fang-niao-explain", `row:${rowIndex}`);
      if (pendingPlay && pendingPlay.row === rowIndex) rowEl.classList.add("is-armed");
      if (last && last.type === "play" && last.row_index === rowIndex) rowEl.classList.add("is-recent");

      const num = el("span", "fn-row-num");
      const word = el("span", "fn-row-word", "Row ");
      num.append(word, document.createTextNode(String(rowIndex + 1)));

      const cards = el("div", "fn-row-cards");
      if (!list.length) {
        cards.appendChild(el("span", "fn-row-empty", "empty"));
      } else {
        list.forEach((type, cardIndex) => cards.appendChild(rowChip(rowIndex, cardIndex, type, list)));
      }

      rowEl.append(num, sideButton(rowIndex, "left", list), cards, sideButton(rowIndex, "right", list));
      if (pendingPlay && pendingPlay.row === rowIndex) rowEl.appendChild(playMask(rowIndex, list));
      rowsEl.appendChild(rowEl);

      const namesZh = list.map((type) => birdName(type)).join("、");
      const namesEn = list.map((type) => birdName(type)).join(", ");
      explain(`row:${rowIndex}`,
        `第 ${rowIndex + 1} 行：现在有 ${list.length} 张牌，从左到右是 ${namesZh}。放在左端(⬅️)时从左往右找第一张同种鸟，放在右端(➡️)时从右往左找，夹走中间的牌。`,
        `Row ${rowIndex + 1}: ${list.length} card(s), left to right: ${namesEn}. Laying at the left end (⬅️) scans from the left, laying at the right end (➡️) scans from the right, and the cards in between are captured.`);
    });
  }

  function onSideClick(rowIndex, side) {
    if (!canPlay()) {
      flash("Wait for your turn");
      return;
    }
    if (!selectedBird) {
      flash("Pick a bird in your hand first");
      return;
    }
    if (pendingPlay && pendingPlay.row === rowIndex && pendingPlay.side === side) {
      pendingPlay = null;
    } else {
      pendingPlay = { row: rowIndex, side: side };
      pendingBank = null;
    }
    renderRows();
    renderPrompt();
  }

  /* ------------------------------------------------------------------ *
   * Hand
   * ------------------------------------------------------------------ */
  function handTile(type) {
    const info = birdInfo(type);
    const count = handCount(type);
    const tile = button("", "fn-bird", () => onHandClick(type), `hand:${type}`);
    tile.style.setProperty("--fn-color", info.color);
    if (type === selectedBird) tile.classList.add("is-selected");
    if (type === pendingBank) tile.classList.add("is-selected");

    const head = el("span", "fn-bird-head");
    const emoji = el("span", "fn-bird-emoji", info.emoji);
    emoji.setAttribute("aria-hidden", "true");
    head.append(emoji, el("span", "fn-bird-name", birdName(type)), el("span", "fn-bird-count", `×${count}`));

    const foot = el("span", "fn-bird-foot");
    const smallChip = el("span", "fn-thr" + (count >= info.small ? " is-met" : ""),
      isEn() ? `Small ${info.small}` : `小群 ${info.small}`);
    const bigChip = el("span", "fn-thr" + (count >= info.big ? " is-met" : ""),
      isEn() ? `Big ${info.big}` : `大群 ${info.big}`);
    foot.append(smallChip, bigChip);

    const bankable = count >= info.small;
    if (canBank() && bankable) {
      const keep = count >= info.big ? 2 : 1;
      tile.classList.add("is-bankable");
      foot.appendChild(el("span", "fn-bank-tag", `Bank +${keep}`));
    }
    if (canPlay()) {
      tile.classList.add("is-selectable");
    } else if (!canBank() || !bankable) {
      tile.classList.add("is-dim");
    }
    tile.append(head, foot);

    let statusZh;
    let statusEn;
    if (count >= info.big) {
      statusZh = "已经够大群，可以收藏 2 张。";
      statusEn = "This is a big flock, so you can bank 2 cards.";
    } else if (count >= info.small) {
      statusZh = "已经够小群，可以收藏 1 张。";
      statusEn = "This is a small flock, so you can bank 1 card.";
    } else {
      statusZh = `还差 ${info.small - count} 张到小群。`;
      statusEn = `${info.small - count} more card(s) make a small flock.`;
    }
    explain(`hand:${type}`,
      `${info.emoji} ${birdName(type)}：手里 ${count} 张。小群 ${info.small} 张可以收藏 1 张，大群 ${info.big} 张可以收藏 2 张。${statusZh}放鸟时会把这种鸟全部打出去。`,
      `${info.emoji} ${birdName(type)}: you hold ${count}. ${info.small} cards bank 1, ${info.big} cards bank 2. ${statusEn} Laying this bird plays every card of this type.`);
    return tile;
  }

  function bankMask(type) {
    const info = birdInfo(type);
    const count = handCount(type);
    const keep = count >= info.big ? 2 : 1;
    const mask = el("div", "fn-mask fn-mask-bank");
    const text = el("div", "fn-mask-text");
    text.append(
      el("div", "fn-mask-title", `Bank ${info.emoji} ${birdName(type)} ×${count}`),
      el("div", "fn-mask-detail", `Keep ${keep} in your collection · discard ${count - keep}`)
    );
    const actions = el("div", "fn-mask-actions");
    actions.append(
      button("Bank", "fn-btn fn-btn-primary", () => sendBank(type), "bank"),
      button("Cancel", "fn-btn", () => { pendingBank = null; renderHand(); renderPrompt(); }, "cancel")
    );
    mask.append(text, actions);
    return mask;
  }

  function renderHand() {
    if (!handEl) return;
    handEl.replaceChildren();
    handEl.classList.toggle("is-armed", Boolean(pendingBank));
    const hand = Array.isArray(view.hand) ? view.hand : [];
    if (handCountEl) handCountEl.textContent = hand.length ? `(${hand.length})` : "(0)";

    const counts = countBy(hand);
    const order = (Array.isArray(view.bird_config) && view.bird_config.length
      ? view.bird_config.map((cfg) => cfg.id)
      : BIRDS.map((bird) => bird.id));
    const types = order.filter((type) => counts[type] > 0);
    Object.keys(counts).forEach((type) => { if (!types.includes(type)) types.push(type); });

    if (!types.length) {
      handEl.appendChild(el("div", "fn-hand-empty",
        canEnd() ? "Hand empty · End Turn to deal 8 new cards" : "No cards in hand"));
    } else {
      types.forEach((type) => handEl.appendChild(handTile(type)));
    }
    if (pendingBank) handEl.appendChild(bankMask(pendingBank));

    if (fenceNoteEl) {
      if (selectedBird && canPlay()) {
        fenceNoteEl.textContent = `Laying ${birdLabel(selectedBird)} ×${handCount(selectedBird)}`;
      } else if (canPlay()) {
        fenceNoteEl.textContent = "Pick a bird in your hand";
      } else if (canBank()) {
        fenceNoteEl.textContent = "Tap a flock marked Bank to score it";
      } else {
        fenceNoteEl.textContent = "";
      }
    }
  }

  function onHandClick(type) {
    if (canPlay()) {
      pendingPlay = null;
      selectedBird = selectedBird === type ? null : type;
      renderHand();
      renderRows();
      renderPrompt();
      return;
    }
    if (canBank()) {
      if (!isBankable(type)) {
        flash(`${birdName(type)} needs ${birdInfo(type).small} cards for a flock`);
        return;
      }
      pendingBank = pendingBank === type ? null : type;
      renderHand();
      renderPrompt();
      return;
    }
    flash("Wait for your turn");
  }

  /* ------------------------------------------------------------------ *
   * Prompt line
   * ------------------------------------------------------------------ */
  function promptText() {
    if (flashText) return flashText;
    if (!view) return "";
    if (view.game_over) return `${playerName(view.winner)} wins.`;
    if (!isMyTurn()) return `Waiting for ${playerName(view.current_turn)}…`;
    if (canPlay()) {
      if (!selectedBird) return "1) Pick a bird in your hand.";
      if (!pendingPlay) return `2) Pick ⬅️ or ➡️ on a row to lay ${birdLabel(selectedBird)}.`;
      return "3) Check the capture preview, then press Place.";
    }
    if (canBank()) {
      if (pendingBank) return "Press Bank to score this flock, or Cancel.";
      return "Bank a flock marked +1 or +2, or press End Turn.";
    }
    return "";
  }

  function renderPrompt() {
    if (!promptEl) return;
    promptEl.textContent = promptText();
    promptEl.classList.toggle("is-flash", Boolean(flashText));
  }

  function flash(text) {
    flashText = text;
    renderPrompt();
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashText = null;
      renderPrompt();
    }, 3200);
  }

  /* ------------------------------------------------------------------ *
   * Players
   * ------------------------------------------------------------------ */
  function meter(label, filled, total, tipKey, explainKey) {
    const wrap = el("span", "fn-meter");
    wrap.dataset.fnTip = tipKey;
    wrap.setAttribute("data-fang-niao-explain", explainKey);
    const segs = el("span", "fn-segs");
    for (let i = 0; i < total; i += 1) {
      const seg = el("i", "fn-seg" + (i < filled ? " is-on" : ""));
      segs.appendChild(seg);
    }
    wrap.append(el("span", "fn-meter-label", label), segs, el("span", "fn-meter-num", `${Math.min(filled, total)}/${total}`));
    return wrap;
  }

  function renderPlayers() {
    if (!playersEl) return;
    playersEl.replaceChildren();
    const players = Array.isArray(view.players) ? view.players : [];
    players.forEach((player, index) => {
      const id = player.player_id;
      const collection = player.collection || {};
      const prog = progress(collection);
      const card = el("div", "fn-player");
      card.setAttribute("data-fang-niao-explain", `player:${id}`);
      if (id === view.current_turn && !view.game_over) card.classList.add("is-current");
      if (id === view.winner) card.classList.add("is-winner");
      if (id === view.you) card.classList.add("is-you");

      const head = el("div", "fn-player-head");
      const mark = el("span", "fn-mark " + PLAYER_MARKS[index % PLAYER_MARKS.length]);
      mark.style.setProperty("--fn-mark", PLAYER_COLORS[index % PLAYER_COLORS.length]);
      mark.setAttribute("aria-hidden", "true");
      const name = el("span", "fn-player-name", player.name || id);
      head.append(mark, name);
      if (id === view.you) head.appendChild(el("span", "fn-you-tag", "You"));
      if (player.is_bot) head.appendChild(el("span", "fn-bot-tag", "🤖"));
      if (id === view.current_turn && !view.game_over) head.appendChild(el("span", "fn-turn-tag", "Turn"));
      head.appendChild(el("span", "fn-hand-count", `Hand ${Number.isInteger(player.hand_count) ? player.hand_count : "-"}`));

      const meters = el("div", "fn-player-meters");
      meters.append(
        meter("Types", prog.species, 7, `types:${id}`, `types:${id}`),
        meter("3+", prog.big, 2, `big:${id}`, `big:${id}`)
      );

      const chips = el("div", "fn-collection");
      const order = Array.isArray(view.bird_config) && view.bird_config.length
        ? view.bird_config.map((cfg) => cfg.id)
        : BIRDS.map((bird) => bird.id);
      let hasChip = false;
      order.forEach((type) => {
        const count = Number(collection[type] || 0);
        if (!count) return;
        hasChip = true;
        const info = birdInfo(type);
        const chip = el("span", "fn-coll");
        chip.style.setProperty("--fn-color", info.color);
        chip.dataset.fnTip = `collection:${id}:${type}`;
        chip.setAttribute("data-fang-niao-explain", `collection:${id}:${type}`);
        const emoji = el("span", "fn-coll-emoji", info.emoji);
        emoji.setAttribute("aria-hidden", "true");
        chip.append(emoji, el("span", "fn-coll-count", `×${count}`));
        chips.appendChild(chip);
        const who = player.name || id;
        tip(`collection:${id}:${type}`,
          `${info.emoji} ${birdName(type)} ×${count} · ${who} 的收藏`,
          `${info.emoji} ${birdName(type)} ×${count} · ${who}'s collection`);
        explain(`collection:${id}:${type}`,
          `${who} 的收藏里有 ${count} 张 ${info.emoji} ${birdName(type)}。这种鸟凑到 3 张就算一个达成 3 张的鸟种。`,
          `${who} has ${count} ${info.emoji} ${birdName(type)} in their collection. A type counts as a flock of 3 once it reaches 3 cards.`);
      });
      if (!hasChip) chips.appendChild(el("span", "fn-row-empty", "No collection yet"));

      card.append(head, meters, chips);
      playersEl.appendChild(card);

      const who = player.name || id;
      const youZh = id === view.you ? "这是你。" : "";
      const youEn = id === view.you ? "This is you." : "";
      tip(`types:${id}`,
        `${who}：已收藏 ${prog.species}/7 种不同的鸟`,
        `${who}: ${prog.species}/7 different birds collected`);
      tip(`big:${id}`,
        `${who}：${prog.big}/2 种鸟达到 3 张`,
        `${who}: ${prog.big}/2 bird types with 3 or more cards`);
      explain(`types:${id}`,
        `${who} 的第一项进度：收藏 7 种不同的鸟，现在 ${prog.species}/7 种。`,
        `${who}'s first win track: collect 7 different birds, currently ${prog.species}/7.`);
      explain(`big:${id}`,
        `${who} 的第二项进度：2 种鸟各不少于 3 张，现在 ${prog.big}/2 种。`,
        `${who}'s second win track: 2 bird types with at least 3 cards each, currently ${prog.big}/2.`);
      explain(`player:${id}`,
        `${who}：手牌 ${Number.isInteger(player.hand_count) ? player.hand_count : "-"} 张，已收藏 ${prog.species} 种鸟（${prog.species}/7），其中 ${prog.big} 种达到 3 张（${prog.big}/2）。${youZh}`,
        `${who}: ${Number.isInteger(player.hand_count) ? player.hand_count : "-"} card(s) in hand, ${prog.species} bird type(s) collected (${prog.species}/7), ${prog.big} of them with 3 or more (${prog.big}/2). ${youEn}`);
    });
  }

  /* ------------------------------------------------------------------ *
   * Actions
   * ------------------------------------------------------------------ */
  // A double tap on the same button must not send twice, but a different
  // action right after (bank, then end turn) has to go through.
  function send(action) {
    const now = Date.now();
    if (now - (lastSentAt[action.type] || 0) < 600) return;
    lastSentAt[action.type] = now;
    hideTip();
    if (typeof sendAction === "function") sendAction(action);
  }

  function sendPlay(rowIndex, side) {
    if (!canPlay() || !selectedBird) return;
    const action = { type: "play_birds", bird_type: selectedBird, row_index: rowIndex, side: side };
    selectedBird = null;
    pendingPlay = null;
    renderHand();
    renderRows();
    renderPrompt();
    send(action);
  }

  function sendBank(type) {
    if (!canBank()) return;
    pendingBank = null;
    renderHand();
    renderPrompt();
    send({ type: "bank_birds", bird_type: type });
  }

  function clearSelection() {
    if (!selectedBird && !pendingPlay && !pendingBank) return;
    selectedBird = null;
    pendingPlay = null;
    pendingBank = null;
    if (view) {
      renderHand();
      renderRows();
      renderPrompt();
    }
  }

  /* ------------------------------------------------------------------ *
   * Passive tooltips: hover on desktop, tap with a 3 s auto-hide on touch
   * ------------------------------------------------------------------ */
  function hideTip() {
    clearTimeout(tipTimer);
    if (tipEl) tipEl.classList.add("hidden");
  }

  function showTip(node) {
    if (!tipEl || explainWidget.isActive()) return;
    const entry = tips[node.dataset.fnTip];
    if (!entry) return;
    tipEl.textContent = isEn() ? entry.en : entry.zh;
    tipEl.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const width = tipEl.offsetWidth;
    const height = tipEl.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
    tipEl.style.left = `${left}px`;
    tipEl.style.top = `${top}px`;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 3000);
  }

  /* ------------------------------------------------------------------ *
   * Full render
   * ------------------------------------------------------------------ */
  function pruneSelection() {
    const hand = Array.isArray(view.hand) ? view.hand : [];
    if (selectedBird && (!canPlay() || !hand.includes(selectedBird))) selectedBird = null;
    if (pendingPlay && (!canPlay() || !selectedBird || !Array.isArray(view.rows) || pendingPlay.row >= view.rows.length)) {
      pendingPlay = null;
    }
    if (pendingBank && (!canBank() || !hand.includes(pendingBank) || !isBankable(pendingBank))) pendingBank = null;
  }

  function renderAll() {
    if (!view) return;
    renderStatus();
    renderResult();
    renderRows();
    renderHand();
    renderPrompt();
    renderPlayers();
    if (endBtn) {
      const show = canEnd();
      endBtn.classList.toggle("hidden", !show);
      endBtn.disabled = !show;
    }
    document.body.classList.toggle("fang-niao-needs-action", isMyTurn());
  }

  function renderGameState(data) {
    const incoming = data && data.view;
    if (!incoming) return;
    if (data.room_id && lastRoomId && data.room_id !== lastRoomId) {
      selectedBird = null;
      pendingPlay = null;
      pendingBank = null;
      lastActionKey = "";
    }
    if (data.room_id) lastRoomId = data.room_id;
    view = incoming;
    setConfig(incoming);
    if (typeof currentGameType !== "undefined" && currentGameType !== "fang_niao") {
      currentGameType = "fang_niao";
      if (typeof setGamePanelVisibility === "function") setGamePanelVisibility("fang_niao");
    }
    pruneSelection();
    const key = JSON.stringify(incoming.last_action || null);
    if (key !== lastActionKey) {
      lastActionKey = key;
      const last = incoming.last_action;
      if (last && last.type === "end" && last.reset) flash("Everyone discards and draws 8 new cards");
    }
    renderAll();
    if (typeof logGameEvents === "function") logGameEvents(data);
    hintWidget.refresh();
    explainWidget.refresh();
  }

  function clearState() {
    view = null;
    selectedBird = null;
    pendingPlay = null;
    pendingBank = null;
    flashText = null;
    lastActionKey = "";
    lastRoomId = null;
    clearTimeout(flashTimer);
    hideTip();
    hintWidget.close();
    helpWidget.close();
    explainWidget.exit();
    document.body.classList.remove("fang-niao-needs-action");
    if (rowsEl) rowsEl.replaceChildren();
    if (handEl) handEl.replaceChildren();
    if (playersEl) playersEl.replaceChildren();
    if (promptEl) promptEl.textContent = "";
    if (resultEl) resultEl.classList.add("hidden");
  }

  function showHeaderActions(show) {
    if (headerEl) headerEl.style.display = show ? "flex" : "none";
    if (!show) {
      hideTip();
      hintWidget.close();
      helpWidget.close();
      explainWidget.exit();
      document.body.classList.remove("fang-niao-needs-action");
    }
  }

  /* ------------------------------------------------------------------ *
   * Shared widgets
   * ------------------------------------------------------------------ */
  function closeExplainDialog() {
    document.querySelectorAll("dialog.obg-explain-dialog[open]").forEach((dialog) => dialog.close());
  }

  const helpWidget = typeof window.obgCreateHelp === "function"
    ? window.obgCreateHelp(FANG_NIAO_HELP)
    : { open() {}, close() {}, isOpen: () => false };

  function renderHint(lang) {
    const model = typeof window.getFangNiaoHints === "function" ? window.getFangNiaoHints(view, lang) : null;
    if (!model) return "<p>Hints are not available right now.</p>";
    const en = lang === "en";
    const labels = en ? ["First choice", "Second choice", "Alternative", "Also"] : ["首选", "次选", "备选", "补充"];
    const jumpLabel = en ? "Show me" : "定位到这里";
    const rows = model.items.map((entry, index) => {
      const tag = labels[Math.min(index, labels.length - 1)];
      let jump = "";
      if (entry.action && entry.action.type === "play") {
        jump = `<p class="fn-hint-go"><button type="button" class="fn-btn" data-fn-hint="play" data-fn-bird="${esc(entry.action.bird)}" data-fn-row="${Number(entry.action.row)}" data-fn-side="${esc(entry.action.side)}">${jumpLabel}</button></p>`;
      } else if (entry.action && entry.action.type === "bank") {
        jump = `<p class="fn-hint-go"><button type="button" class="fn-btn" data-fn-hint="bank" data-fn-bird="${esc(entry.action.bird)}">${jumpLabel}</button></p>`;
      }
      return `<li class="fn-hint-item"><div class="fn-hint-head"><span class="fn-hint-pri">${esc(tag)}</span><h4>${esc(entry.title)}</h4></div><p class="fn-hint-reason">${esc(entry.reason)}</p>${jump}</li>`;
    }).join("");
    return `<p class="fn-hint-summary">${esc(model.summary)}</p><ol class="fn-hint-list">${rows}</ol><p class="fn-hint-caveat">${esc(model.caveat)}</p>`;
  }

  const hintWidget = typeof window.obgCreateHint === "function"
    ? window.obgCreateHint({
      gameId: "fang_niao",
      button: hintBtn,
      className: "fn-hint-dialog",
      title: { zh: "方鸟 · 提示", en: "Square Bird · Hint" },
      onOpen: () => {
        explainWidget.exit();
        closeExplainDialog();
        helpWidget.close();
        hideTip();
      },
      onClick: (event, dialog) => {
        const node = event.target.closest && event.target.closest("[data-fn-hint]");
        if (!node || !view) return;
        const kind = node.dataset.fnHint;
        const bird = node.dataset.fnBird;
        const hand = Array.isArray(view.hand) ? view.hand : [];
        if (!hand.includes(bird)) return;
        if (kind === "play" && canPlay()) {
          selectedBird = bird;
          pendingPlay = { row: Number(node.dataset.fnRow), side: node.dataset.fnSide === "right" ? "right" : "left" };
          pendingBank = null;
          dialog.close();
          renderHand();
          renderRows();
          renderPrompt();
          const armed = rowsEl && rowsEl.querySelector(".fn-row.is-armed");
          if (armed && armed.scrollIntoView) armed.scrollIntoView({ block: "nearest" });
        } else if (kind === "bank" && canBank() && isBankable(bird)) {
          pendingBank = bird;
          pendingPlay = null;
          dialog.close();
          renderHand();
          renderPrompt();
        }
      },
      render: renderHint,
    })
    : { open() {}, close() {}, refresh() {}, isOpen: () => false };

  const explainWidget = typeof window.obgCreateExplain === "function"
    ? window.obgCreateExplain({
      gameId: "fang_niao",
      attribute: "data-fang-niao-explain",
      explanations: FANG_NIAO_EXPLANATIONS,
      button: explainBtn,
      root: () => panel,
      bypass: ["#fangNiaoHintBtn", "#fangNiaoHelpBtn", "#fangNiaoExplainBtn", ".obg-hint-dialog", ".obg-help-dialog"],
    })
    : { enter() {}, exit() {}, toggle() {}, isActive: () => false, refresh() {} };

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */
  if (endBtn) {
    endBtn.addEventListener("click", () => {
      if (!canEnd()) {
        flash("Lay a bird before ending your turn");
        return;
      }
      clearSelection();
      send({ type: "end_turn" });
    });
  }
  if (hintBtn) hintBtn.addEventListener("click", () => hintWidget.open());
  if (helpBtn) {
    helpBtn.addEventListener("click", () => {
      hintWidget.close();
      explainWidget.exit();
      closeExplainDialog();
      hideTip();
      helpWidget.open();
    });
  }
  if (explainBtn) {
    explainBtn.addEventListener("click", () => {
      hintWidget.close();
      helpWidget.close();
      closeExplainDialog();
      hideTip();
      explainWidget.toggle();
    });
  }

  if (panel) {
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest && event.target.closest("[data-fn-tip]");
      if (node && panel.contains(node) && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest && event.target.closest("[data-fn-tip]");
      if (node && !(event.relatedTarget && node.contains(event.relatedTarget))) hideTip();
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest && event.target.closest("[data-fn-tip]");
      if (node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("focusout", hideTip);
    panel.addEventListener("click", (event) => {
      if (!view || event.target.closest("dialog")) return;
      const node = event.target.closest && event.target.closest("[data-fn-tip]");
      if (node && panel.contains(node) && !node.closest("button")) {
        showTip(node);
        return;
      }
      if (event.target.closest("button, .fn-mask")) return;
      // Clicking blank space cancels the current selection (DEV_GUIDE).
      clearSelection();
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (hintWidget.isOpen() || helpWidget.isOpen()) return;
    hideTip();
    clearSelection();
  });

  document.addEventListener("obg:help-lang", () => {
    if (view) renderAll();
  });

  window.renderFangNiaoGameState = renderGameState;
  window.showFangNiaoHeaderActions = showHeaderActions;
  window.clearFangNiaoState = clearState;
})();
