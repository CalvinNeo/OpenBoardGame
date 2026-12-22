(function () {
  "use strict";

  const GAME_ID = "dumb_questions";
  const EXPLAIN_ATTR = "data-dumb-questions-explain";
  const MAX_ANSWER = 120;
  const SLOT_ORDER = [4, 3, 2, 1, 0];

  const CATEGORY_META = {
    player: { emoji: "🧑", en: "Players", blurb: { zh: "拿在场的人开玩笑的问题", en: "Questions about the people playing" } },
    number: { emoji: "🔢", en: "Numbers", blurb: { zh: "和数字有关的问题", en: "Questions about numbers" } },
    creature: { emoji: "🐾", en: "Creatures", blurb: { zh: "和动物、生物有关的问题", en: "Questions about animals and creatures" } },
    food: { emoji: "🍜", en: "Food", blurb: { zh: "和食物有关的问题", en: "Questions about food" } },
    item: { emoji: "🎒", en: "Items", blurb: { zh: "和日常物品有关的问题", en: "Questions about everyday objects" } },
    celebrity: { emoji: "🌟", en: "Celebrities", blurb: { zh: "会提到名人的问题", en: "Questions that mention famous people" } },
  };

  const MARKER_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];
  const MARKER_SHAPES = {
    circle: '<circle cx="12" cy="12" r="9"/>',
    square: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
    triangle: '<path d="M12 3 22 20H2z"/>',
    diamond: '<path d="M12 2 22 12 12 22 2 12z"/>',
    pentagon: '<path d="M12 2 22 9.5 18.2 21H5.8L2 9.5z"/>',
    hexagon: '<path d="M12 2 20.7 7v10L12 22 3.3 17V7z"/>',
    star: '<path d="m12 2 2.9 6.6 7.1.7-5.4 4.8 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.3l7.1-.7z"/>',
    heart: '<path d="M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.8-8 11-8 11z"/>',
  };
  const MARKER_NAMES = Object.keys(MARKER_SHAPES);

  const explanations = {
    "round": {
      zh: "当前是第几轮，以及整局一共有多少轮。每位玩家都当过一次猜测者(🎯)算一轮。",
      en: "Shows the current round and how many rounds the game lasts. One round means every player has been the guesser (🎯) once.",
    },
    "category-chip": {
      zh: "猜测者(🎯)为本轮选定的类别(🗂️)。本轮的五张候选问题都来自这个类别。",
      en: "The category (🗂️) the guesser (🎯) picked for this round. All five candidate questions come from it.",
    },
    "guesser-chip": {
      zh: "本轮的猜测者(🎯)。只有他能选类别、翻牌和排列槽位，也只有他在本轮得分。",
      en: "This round's guesser (🎯). Only the guesser picks the category, reveals cards and orders the slots, and only the guesser scores this round.",
    },
    "role-chip": {
      zh: "你在本轮的身份。猜测者负责猜题，答题者负责写一个真实回答。",
      en: "Your role this round. The guesser infers the question and everyone else writes one honest answer.",
    },
    "status": {
      zh: "当前阶段和下一步该做什么。",
      en: "Shows the current phase and what to do next.",
    },
    "players": {
      zh: "所有玩家的颜色形状标记、全名和总分。🎯 表示本轮猜测者，✓ 表示已经提交回答或已经确认。",
      en: "Every player's colour-and-shape marker, full name and total score. 🎯 marks this round's guesser and ✓ means an answer or a confirmation is in.",
    },
    "category-stage": {
      zh: "选类别阶段。猜测者点一张类别卡并确认，系统就从该类别抽出五张问题牌，其中第一张是真正的秘密问题。",
      en: "Category selection. The guesser taps a category card and confirms it. The game then draws five questions from that category and the first one becomes the secret question.",
    },
    "prompt": {
      zh: "本轮的秘密问题(🎯)。所有答题者回答的都是这同一道题，猜测者看不到它。",
      en: "This round's secret question (🎯). Every answerer replies to this one question and the guesser cannot see it.",
    },
    "curtain": {
      zh: "猜测者在回答阶段看不到问题，只能等所有人提交。全部提交后他会看到大家的回答。",
      en: "The guesser cannot see the question during the answering phase. Once everyone has submitted, the answers become visible.",
    },
    "answer-input": {
      zh: "在这里写下你对秘密问题的真实回答(✍️)。最多 120 个字，提交后在别人交完之前还能修改。",
      en: "Write your honest answer (✍️) to the secret question here. Up to 120 characters. You can edit it until everyone has submitted.",
    },
    "answer-submit": {
      zh: "提交或更新你的回答。回答只会在所有人提交后一起公开，猜测者看不到是谁写的。",
      en: "Submit or update your answer. Answers become public only after everyone has submitted, and the guesser does not see who wrote which one.",
    },
    "answer-progress": {
      zh: "答题进度。✓ 表示该玩家已经提交，全部提交后自动进入翻牌阶段。",
      en: "Answer progress. ✓ means that player has submitted. The reveal starts automatically once everyone is done.",
    },
    "current-card": {
      zh: "当前卡牌(🃏)。翻开前是一叠背面牌，翻开后显示一道候选问题，猜测者要把它放进一个空槽位。",
      en: "The current card (🃏). Before the reveal it is a face-down stack. Once revealed it shows one candidate question that the guesser must place in an empty slot.",
    },
    "board": {
      zh: "分数板(📊)有 0 到 4 五个槽位，每个槽位只能放一张牌。秘密问题落在哪个槽位，猜测者就得那个槽位的分数。",
      en: "The score board (📊) has five slots worth 0 to 4. Each slot holds one card. The guesser scores the value of the slot holding the secret question.",
    },
    "answers-panel": {
      zh: "所有答题者提交的回答(🧠)。猜测阶段不显示是谁写的，请把所有回答放在一起比较。",
      en: "The answers (🧠) submitted this round. Names are hidden while guessing, so compare all of them together.",
    },
    "reveal-next": {
      zh: "翻开牌堆顶上的下一张候选问题(🃏)。每翻开一张，都要先放进一个空槽位才能翻下一张。",
      en: "Turn over the next candidate question (🃏) from the deck. You must place each revealed card in an empty slot before revealing another.",
    },
    "move": {
      zh: "把这张牌移到相邻槽位。▲ 移向更高分，▼ 移向更低分。结算前可以随意调整。",
      en: "Move this card to a neighbouring slot. ▲ moves it toward a higher score and ▼ toward a lower one. You can reorder freely before scoring.",
    },
    "score-round": {
      zh: "按当前顺序结算本轮。秘密问题所在的槽位是几分，猜测者就得几分。结算后顺序锁定。",
      en: "Score the round with the current order. The slot holding the secret question is worth that many points to the guesser. Scoring locks the order.",
    },
    "result-banner": {
      zh: "本轮结算(🏁)。这里显示真正的秘密问题、它被放在哪个槽位，以及猜测者得了多少分。",
      en: "The round result (🏁). It shows the real secret question, the slot it landed in and how many points the guesser scored.",
    },
    "result-board": {
      zh: "结算后的分数板(📊)。🎯 标出真正的秘密问题所在的槽位，它的分值就是猜测者本轮的得分。",
      en: "The score board (📊) after scoring. 🎯 marks the slot holding the real secret question, and that slot's value is the guesser's score for the round.",
    },
    "result-answers": {
      zh: "本轮所有人的回答和对应玩家。结算后才会公开是谁写的。",
      en: "Every answer from this round with its author. Names appear only after scoring.",
    },
    "agent-tag": {
      zh: "这个座位本轮由房间的 Agent 代打(🤖)：回答由 Agent 写，或槽位由 Agent 决定。",
      en: "This seat was played by the room's Agent (🤖) this round: the answer was written by the Agent, or the slot was chosen by it.",
    },
    "next-round": {
      zh: "所有玩家都点 Next Round 后才会开始下一轮。已确认的玩家会显示 ✓。",
      en: "The next round starts only after every player presses Next Round. Confirmed players show ✓.",
    },
    "final-banner": {
      zh: "终局结果(🏆)。这里显示总分最高的玩家。",
      en: "The final result (🏆). It shows the player with the highest total score.",
    },
    "final-table": {
      zh: "终局排名。Total 是总分，Points from rounds 列出这位玩家当猜测者时每一轮的得分。",
      en: "Final standings. Total is the overall score and Points from rounds lists what this player scored in each round as guesser.",
    },
    "final-rounds": {
      zh: "逐轮明细。每一轮都写明猜测者、类别、真正的秘密问题、所在槽位和得分。",
      en: "Round-by-round details. Each round lists the guesser, the category, the real secret question, its slot and the points.",
    },
    "confirm-result": {
      zh: "确认你已经看过终局结果。所有玩家都确认后才会出现 Play Again。",
      en: "Confirm that you have seen the final result. Play Again appears only after every player has confirmed.",
    },
    "play-again": {
      zh: "用同样的玩家重新开始一局，分数清零。",
      en: "Start a fresh game with the same players and scores reset to zero.",
    },
  };

  const DUMB_QUESTIONS_HELP = {
    gameId: GAME_ID,
    title: { zh: "问非所答", en: "Dumb Questions to Ask Your Friends" },
    basic: {
      win: {
        zh: "猜测者(🎯)根据朋友们的真实回答认出真正的问题，它被放在几分槽位就得到几分，全部分数最高的人获胜。",
        en: "The guesser (🎯) infers the real question from honest answers and scores the value of the slot holding it. The highest total wins.",
      },
      turn: {
        zh: "每轮猜测者先选类别，其他人回答同一个秘密问题，然后猜测者把五张候选问题(🃏)逐张放进分数板(📊)的五个槽位。",
        en: "Each round the guesser picks a category, everyone else answers the same secret question, and the guesser places five candidate questions (🃏) into the five slots of the score board (📊).",
      },
      key: {
        zh: "回答要真实又具体，猜测者要找的是大多数回答共同指向的那张问题。",
        en: "Answers should be honest and concrete, because the guesser is looking for the one question most answers point to.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "回合流程", en: "Round flow" },
        html: {
          zh: "<h3>角色</h3><p>每轮有一名猜测者(🎯)，其他玩家都是答题者。猜测者先从六个类别(🗂️)里选一个，系统从该类别抽出五张问题牌，并把第一张定为这一轮的秘密问题。</p><h3>回答</h3><p>所有答题者都会看到秘密问题，并各写一个真实回答(✍️)。猜测者这时看不到问题，只能等大家交完。</p><h3>逐张翻牌</h3><p>全部回答提交后，猜测者看到大家的回答(🧠)，并逐张翻开五张候选问题(🃏)。每翻开一张，就要放进分数板(📊)的一个空槽位，放好才能翻下一张。</p><h3>结算与下一轮</h3><p>五张牌都放好后，猜测者可以继续调整顺序，再点 Score Round 结算。结算页(🏁)会停住，所有玩家都点 Next Round 后才进入下一轮，猜测者按座位轮流。</p>",
          en: "<h3>Roles</h3><p>Each round one player is the guesser (🎯) and everyone else answers. The guesser picks one of six categories (🗂️). The game draws five question cards from it and makes the first one the secret question.</p><h3>Answers</h3><p>Every answerer sees the secret question and writes one honest answer (✍️). The guesser cannot see the question and waits until everyone is done.</p><h3>Revealing cards</h3><p>Once all answers are in, the guesser sees them (🧠) and reveals the five candidate questions (🃏) one at a time. Each revealed card goes into an empty slot on the score board (📊) before the next card can be revealed.</p><h3>Scoring and the next round</h3><p>After all five cards are placed the guesser may still reorder them, then presses Score Round. The result (🏁) stays on screen until every player presses Next Round, and the guesser role passes around the table.</p>",
        },
      },
      {
        id: "board",
        label: { zh: "分数板", en: "Score board" },
        html: {
          zh: "<h3>五个槽位</h3><p>分数板(📊)有五个槽位，从上到下依次是 4、3、2、1、0 分。4 表示最可能是秘密问题，0 表示最不可能。</p><table><thead><tr><th>槽位</th><th>含义</th><th>命中得分</th></tr></thead><tbody><tr><td>4</td><td>最像秘密问题</td><td>4 分</td></tr><tr><td>3</td><td>很像</td><td>3 分</td></tr><tr><td>2</td><td>一般</td><td>2 分</td></tr><tr><td>1</td><td>不太像</td><td>1 分</td></tr><tr><td>0</td><td>最不像</td><td>0 分</td></tr></tbody></table><h3>放置与调整</h3><p>点一个空槽位，再点 Place 确认，当前卡牌(🃏)就会放进去。每个槽位只能放一张牌。放好的牌不会锁死，结算前随时可以用 ▲ 和 ▼ 把它移到相邻槽位，所以高分槽位要留给最有把握的牌。</p><figure class=\"dq-help-figure\"><img src=\"/static/assets/dumb_questions/help_board_mobile.png?v=1\" alt=\"猜测阶段的手机版界面，上方是当前卡牌，中间是大家的回答，下方是分数板\" /><figcaption>① 当前卡牌 ② 大家的回答 ③ 已放好的牌（▲▼ 调序）④ 空槽位（点一下再点 Place）</figcaption></figure><figure class=\"dq-help-figure\"><img src=\"/static/assets/dumb_questions/help_board_desktop.png?v=1\" alt=\"猜测阶段的桌面版界面，左上是当前卡牌，左下是分数板，右侧是大家的回答\" /><figcaption>桌面版：① 当前卡牌 ② 分数板 ③ 已放好的牌 ④ 空槽位 ⑤ 大家的回答</figcaption></figure>",
          en: "<h3>Five slots</h3><p>The score board (📊) has five slots worth 4, 3, 2, 1 and 0 points from top to bottom. 4 means most likely to be the secret question and 0 means least likely.</p><table><thead><tr><th>Slot</th><th>Meaning</th><th>Score if correct</th></tr></thead><tbody><tr><td>4</td><td>Best match for the secret question</td><td>4 points</td></tr><tr><td>3</td><td>Strong match</td><td>3 points</td></tr><tr><td>2</td><td>Possible match</td><td>2 points</td></tr><tr><td>1</td><td>Weak match</td><td>1 point</td></tr><tr><td>0</td><td>Least likely</td><td>0 points</td></tr></tbody></table><h3>Placing and reordering</h3><p>Tap an empty slot and then Place to put the current card (🃏) there. Each slot holds only one card. Placed cards are not locked, so ▲ and ▼ can move a card to a neighbouring slot any time before scoring. Save the high slots for the cards you trust most.</p><figure class=\"dq-help-figure\"><img src=\"/static/assets/dumb_questions/help_board_mobile.png?v=1\" alt=\"Phone layout during guessing: current card at the top, the answers in the middle and the score board below\" /><figcaption>1 Current card 2 Answers 3 Placed card (▲▼ to reorder) 4 Empty slot (tap, then Place)</figcaption></figure><figure class=\"dq-help-figure\"><img src=\"/static/assets/dumb_questions/help_board_desktop.png?v=1\" alt=\"Desktop layout during guessing: current card top left, score board bottom left and the answers on the right\" /><figcaption>Desktop: 1 Current card 2 Score board 3 Placed card 4 Empty slot 5 Answers</figcaption></figure>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分与终局", en: "Scoring and ending" },
        html: {
          zh: "<h3>只有猜测者得分</h3><p>每轮只有猜测者得分，分数等于秘密问题所在槽位的分值。答题者这一轮不得分，不过你的回答越有指向性，猜测者越容易认出问题。</p><h3>轮数</h3><p>每位玩家都当过猜测者（默认每人一次）后游戏结束。顶部的 Round 显示当前进度。</p><h3>终局</h3><p>终局面板(🏆)列出每个人的总分，以及每一轮得分的来源。所有玩家都点 Confirm Result 确认后，才会出现 Play Again。</p>",
          en: "<h3>Only the guesser scores</h3><p>Only the guesser scores each round, and the score is the value of the slot holding the secret question. Answerers score nothing that round, but a pointed answer makes the question easier to recognise.</p><h3>Number of rounds</h3><p>The game ends once every player has been the guesser, once each by default. The Round counter at the top shows your progress.</p><h3>Ending</h3><p>The final panel (🏆) lists each player's total and where every point came from. Play Again appears only after every player has pressed Confirm Result.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "上手提示", en: "Quick tips" },
        html: {
          zh: "<h3>答题者怎么写</h3><p>写出真实的第一反应，最好具体到名字、数字或理由。空泛的感叹放在任何问题上都成立，对猜测者没有帮助。</p><h3>猜测者怎么排</h3><p>不要只盯着一条回答。把所有回答放在一起看，找出多数人共同指向的那张问题，再决定它值几分。</p><h3>别急着花掉高分槽</h3><p>先翻开的牌不一定最像。后面可能还有更像的牌，所以 4 分槽位要留到最有把握的时候再用。</p><h3>Bot Agent</h3><p>在房间面板打开 Bot Agent 后，机器人座位的回答改由 Agent 写，机器人当猜测者时也由 Agent 放牌，结算页会标出 🤖 Agent。Agent 只看得到它所替座位本来就能看到的信息，所以出资人当猜测者的那一轮，机器人回答仍由内置规则生成。</p>",
          en: "<h3>Writing an answer</h3><p>Write your real first reaction and make it concrete with a name, a number or a reason. A vague reaction fits any question and gives the guesser nothing.</p><h3>Ranking the cards</h3><p>Do not rely on a single answer. Read all answers together, find the question most of them point to, and decide what that is worth.</p><h3>Save the 4-point slot</h3><p>The first card revealed is not always the best match. A better one may follow, so keep the 4-point slot for the card you are most sure about.</p><h3>Bot Agent</h3><p>With Bot Agent switched on in the room panel, the Agent writes answers for bot seats and places cards when a bot is the guesser. Those seats are marked 🤖 Agent on the round result. The Agent only sees what the seat it plays may see, so in a round where the sponsor is the guesser bot answers still come from the built-in rules.</p>",
        },
      },
    ],
  };

  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  const byId = (id) => document.getElementById(id);
  const helpLang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const pick = (value) => {
    if (value == null) return "";
    if (typeof value === "string") return value;
    return value[helpLang()] ?? value.zh ?? value.en ?? "";
  };
  const setText = (id, text) => {
    const node = byId(id);
    if (node) node.textContent = text;
  };
  const show = (id, visible) => {
    const node = byId(id);
    if (node) node.classList.toggle("hidden", !visible);
  };

  let panel = null;
  let view = null;
  let lastPhase = null;
  let lastPendingId = null;
  let helpWidget = null;
  let explain = null;
  let hintWidget = null;
  let tipTimer = null;
  let flightTimer = null;
  const ui = {
    armedCategory: null,
    armedSlot: null,
    armedScore: false,
    answersOpen: true,
    detailsOpen: false,
    draft: "",
    submitted: false,
    inFlight: false,
  };

  function marker(index) {
    const color = MARKER_COLORS[index % MARKER_COLORS.length];
    const shape = MARKER_SHAPES[MARKER_NAMES[index % MARKER_NAMES.length]];
    return `<svg class="dq-marker" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="${color}">${shape}</svg>`;
  }

  function agentBadge(isAgent) {
    return isAgent ? `<span class="dq-answer-agent" data-dq-tip="agent-tag" ${EXPLAIN_ATTR}="agent-tag">🤖 Agent</span>` : "";
  }

  function players() {
    return (Array.isArray(view && view.players) ? view.players : []).map((player, index) => ({ ...player, index }));
  }

  function playerOf(playerId) {
    return players().find((player) => player.player_id === playerId) || null;
  }

  function nameOf(playerId) {
    const player = playerOf(playerId);
    return (player && player.name) || playerId || "—";
  }

  function can(type) {
    return Array.isArray(view && view.legal_actions) && view.legal_actions.includes(type);
  }

  function cardsLeft() {
    return Math.max(0, (view.total_cards || 5) - (view.revealed_count || 0));
  }

  function send(type, fields) {
    if (ui.inFlight) return;
    ui.inFlight = true;
    clearTimeout(flightTimer);
    flightTimer = setTimeout(() => {
      ui.inFlight = false;
      render();
    }, 2500);
    const action = Object.assign({ type }, fields || {});
    if (typeof sendAction === "function") sendAction(action);
    else if (typeof socket !== "undefined") socket.emit("game:action", { action });
  }

  function maskHtml(text, confirmAttr, confirmLabel, cancelAttr) {
    return `<div class="dq-mask" role="group">
      <span class="dq-mask-text">${esc(text)}</span>
      <span class="dq-mask-actions">
        <button type="button" class="dq-btn dq-btn-primary" ${confirmAttr}>${esc(confirmLabel)} ✓</button>
        <button type="button" class="dq-btn" ${cancelAttr}>Cancel ✕</button>
      </span>
    </div>`;
  }

  /* ---- dynamic Explain / tooltip content ---- */

  function updateExplanations() {
    if (!view) return;
    (Array.isArray(view.categories) ? view.categories : []).forEach((category) => {
      const meta = CATEGORY_META[category.id] || {};
      const blurb = meta.blurb || {};
      explanations[`category:${category.id}`] = {
        zh: `类别(🗂️)「${category.label}」：${blurb.zh || ""}。猜测者确认后，本轮五张候选问题都来自这个类别。`,
        en: `Category (🗂️) "${category.label}": ${blurb.en || ""}. Once the guesser confirms it, all five candidate questions come from this category.`,
      };
    });
    players().forEach((player) => {
      const zhBits = [`${player.name}，总分 ${player.score} 分`];
      const enBits = [`${player.name}, ${player.score} point(s) in total`];
      if (player.is_guesser) {
        zhBits.push("本轮猜测者(🎯)");
        enBits.push("this round's guesser (🎯)");
      }
      if (view.phase === "answering" && !player.is_guesser) {
        zhBits.push(player.answered ? "已提交回答" : "还没提交");
        enBits.push(player.answered ? "has submitted an answer" : "has not submitted yet");
      }
      if (view.phase === "reveal") {
        zhBits.push(player.ready ? "已确认进入下一轮" : "还没确认");
        enBits.push(player.ready ? "confirmed for the next round" : "not confirmed yet");
      }
      if (view.phase === "final_review" || view.phase === "game_over") {
        zhBits.push(player.confirmed ? "已确认终局" : "还没确认");
        enBits.push(player.confirmed ? "confirmed the final result" : "not confirmed yet");
      }
      explanations[`player:${player.player_id}`] = { zh: `${zhBits.join("，")}。`, en: `${enBits.join(", ")}.` };
    });
    (Array.isArray(view.answers) ? view.answers : []).forEach((answer, index) => {
      explanations[`answer:${index}`] = {
        zh: `第 ${index + 1} 条回答：“${answer.answer_text || ""}”。${answer.is_mine ? "这是你写的。" : ""}猜测者用它来推断秘密问题，猜测阶段不显示是谁写的。`,
        en: `Answer ${index + 1}: "${answer.answer_text || ""}". ${answer.is_mine ? "This one is yours. " : ""}The guesser uses it to infer the secret question, and names are hidden while guessing.`,
      };
    });
    (Array.isArray(view.board_slots) ? view.board_slots : []).forEach((slot) => {
      const filledZh = slot.card_id ? `已放入「${slot.question_text || ""}」` : "目前是空的";
      const filledEn = slot.card_id ? `currently holds "${slot.question_text || ""}"` : "is currently empty";
      explanations[`slot:${slot.slot}`] = {
        zh: `槽位 ${slot.slot}，秘密问题落在这里就得 ${slot.slot} 分。${filledZh}。0 表示最不可能，4 表示最可能。每个槽位只能放一张牌，放入后仍可用 ▲▼ 调整。`,
        en: `Slot ${slot.slot} is worth ${slot.slot} point(s) if the secret question is here. It ${filledEn}. 0 means least likely and 4 means most likely. Each slot holds one card and ▲▼ can still move it before scoring.`,
      };
    });
    const pending = view.pending_card;
    const remaining = cardsLeft();
    if (pending && pending.question_text) {
      explanations["current-card"] = {
        zh: `当前卡牌(🃏)：「${pending.question_text}」。猜测者要把它放进一个空槽位，放好才能翻下一张。`,
        en: `Current card (🃏): "${pending.question_text}". The guesser must place it in an empty slot before the next card can be revealed.`,
      };
    } else if (remaining > 0) {
      explanations["current-card"] = {
        zh: `牌堆里还有 ${remaining} 张没翻开的候选问题(🃏)。猜测者点 Reveal Next Card 逐张翻开。`,
        en: `${remaining} candidate question(s) (🃏) are still face down. The guesser presses Reveal Next Card to turn them over one by one.`,
      };
    } else {
      explanations["current-card"] = {
        zh: "五张候选问题(🃏)都已经放到分数板上。猜测者可以继续调整顺序，然后结算。",
        en: "All five candidate questions (🃏) are on the score board. The guesser can still reorder them and then score the round.",
      };
    }
  }

  /* ---- ribbon and stages ---- */

  function statusText() {
    const guesser = nameOf(view.guesser_id);
    const isGuesser = view.you === view.guesser_id;
    const remaining = cardsLeft();
    switch (view.phase) {
      case "category_selection":
        return isGuesser ? "Pick a category to deal this round's five prompts." : `${guesser} is choosing a category.`;
      case "answering":
        return isGuesser
          ? "Everyone is answering. You will see the answers when all are in."
          : "Write one honest answer to the secret question.";
      case "guessing":
        if (!isGuesser) return `${guesser} is ranking the five prompts.`;
        if (view.pending_card) return "Tap an empty slot to place this card.";
        if (remaining > 0) return "Reveal the next card.";
        return "Adjust the order if needed, then score the round.";
      case "reveal":
        return "Round scored. Everyone confirms to start the next round.";
      case "final_review":
        return "Final scores. Everyone confirms before Play Again.";
      case "game_over":
        return "Everyone confirmed. Play Again is unlocked.";
      default:
        return view.status_text || "";
    }
  }

  function renderRibbon() {
    setText("dqRoundChip", `Round ${view.round || 1}/${view.total_rounds || 0}`);
    const categoryChip = byId("dqCategoryChip");
    if (categoryChip) {
      if (view.selected_category) {
        const meta = CATEGORY_META[view.selected_category] || {};
        categoryChip.innerHTML = `<span aria-hidden="true">${esc(meta.emoji || "🗂️")}</span><span>${esc(view.selected_category_label || view.selected_category)}</span>`;
        categoryChip.classList.remove("hidden");
      } else {
        categoryChip.classList.add("hidden");
      }
    }
    const guesserChip = byId("dqGuesserChip");
    const guesser = playerOf(view.guesser_id);
    if (guesserChip) {
      guesserChip.innerHTML = `<span aria-hidden="true">🎯</span>${guesser ? marker(guesser.index) : ""}<span>${esc(guesser ? guesser.name : "—")}</span>`;
    }
    setText("dqRoleChip", view.you === view.guesser_id ? "You: Guesser" : "You: Answerer");
    setText("dqStatus", statusText());
  }

  function renderCategory() {
    const canSelect = can("select_category");
    const guesserName = nameOf(view.guesser_id);
    setText("dqCategoryTitle", canSelect ? "🗂️ Choose a category" : `🗂️ ${guesserName} is choosing a category`);
    setText(
      "dqCategorySub",
      canSelect
        ? "The game deals five prompts from the category you confirm. The first one is the secret question."
        : "You will answer the secret question as soon as the category is set."
    );
    const grid = byId("dqCategoryGrid");
    if (!grid) return;
    const categories = Array.isArray(view.categories) ? view.categories : [];
    grid.innerHTML = categories
      .map((category) => {
        const meta = CATEGORY_META[category.id] || {};
        const armed = ui.armedCategory === category.id;
        const classes = ["dq-category-card", canSelect ? "is-selectable" : "is-locked"];
        if (armed) classes.push("is-armed");
        const attrs = [
          `data-dq-category="${esc(category.id)}"`,
          `${EXPLAIN_ATTR}="category:${esc(category.id)}"`,
        ];
        if (canSelect && !armed) attrs.push('role="button"', 'tabindex="0"');
        if (!canSelect) attrs.push(`data-dq-tip="category:${esc(category.id)}"`);
        const mask = armed
          ? maskHtml(
              `Choose ${category.label || category.id}?`,
              `data-dq-confirm-category="${esc(category.id)}"`,
              "Choose",
              "data-dq-cancel-category"
            )
          : "";
        return `<div class="${classes.join(" ")}" ${attrs.join(" ")}>
          <span class="dq-category-emoji" aria-hidden="true">${esc(meta.emoji || "🗂️")}</span>
          <span class="dq-category-name">${esc(category.label || category.id)}</span>
          <span class="dq-category-en">${esc(meta.en || "")}</span>
          ${mask}
        </div>`;
      })
      .join("");
  }

  function updateAnswerCount() {
    const input = byId("dqAnswerInput");
    setText("dqAnswerCount", `${input ? input.value.length : 0}/${MAX_ANSWER}`);
  }

  function renderAnswer() {
    const isGuesser = view.you === view.guesser_id;
    show("dqPromptCard", !isGuesser);
    show("dqAnswerForm", !isGuesser);
    show("dqCurtain", isGuesser);
    if (!isGuesser) {
      setText("dqPromptText", view.prompt_question || "");
      const input = byId("dqAnswerInput");
      if (input && input.value !== ui.draft) input.value = ui.draft;
      updateAnswerCount();
      const button = byId("dqSubmitAnswerBtn");
      if (button) {
        button.disabled = !can("submit_answer");
        button.textContent = ui.submitted ? "Update Answer" : "Submit Answer";
      }
      setText(
        "dqAnswerNote",
        ui.submitted
          ? "Submitted ✓ You can still update it until everyone has answered."
          : "Answers stay hidden until everyone has submitted."
      );
    }
    const answerers = players().filter((player) => !player.is_guesser);
    const done = answerers.filter((player) => player.answered).length;
    const progress = byId("dqAnswerProgress");
    if (progress) {
      progress.innerHTML = `<div class="dq-caption">Answered ${done} / ${answerers.length}</div>
        <div class="dq-progress-chips">${answerers
          .map(
            (player) =>
              `<span class="dq-chip${player.answered ? " is-done" : ""}" data-dq-tip="player:${esc(player.player_id)}">${marker(player.index)}<span>${esc(player.name)}</span><span aria-hidden="true">${player.answered ? "✓" : "…"}</span></span>`
          )
          .join("")}</div>`;
    }
  }

  function slotRow(slot, options) {
    const index = slot.slot;
    const filled = !!slot.card_id;
    const placeable = !!options.placeable && !filled;
    const armed = placeable && ui.armedSlot === index;
    const canMove = !!options.interactive && filled && can("move_card");
    const classes = ["dq-slot", `dq-slot-${index}`, filled ? "is-filled" : "is-empty"];
    if (placeable) classes.push("is-placeable");
    if (armed) classes.push("is-armed");
    if (slot.is_target) classes.push("is-target");
    const attrs = [`data-dq-slot="${index}"`, `${EXPLAIN_ATTR}="slot:${index}"`];
    if (placeable && !armed) attrs.push('role="button"', 'tabindex="0"');
    if (!placeable) attrs.push(`data-dq-tip="slot:${index}"`);
    const text = filled ? esc(slot.question_text || "") : placeable ? "Tap to place here" : "Empty";
    const controls = canMove
      ? `<div class="dq-slot-controls">
          <button type="button" class="dq-move" data-dq-move="${index}" data-dq-dir="1" ${slot.can_move_down ? "" : "disabled"} aria-label="Move to a higher slot" ${EXPLAIN_ATTR}="move">▲</button>
          <button type="button" class="dq-move" data-dq-move="${index}" data-dq-dir="-1" ${slot.can_move_up ? "" : "disabled"} aria-label="Move to a lower slot" ${EXPLAIN_ATTR}="move">▼</button>
        </div>`
      : "<span></span>";
    const mask = armed
      ? maskHtml(
          `Place here for ${index} point${index === 1 ? "" : "s"}?`,
          `data-dq-confirm-slot="${index}"`,
          "Place",
          "data-dq-cancel-slot"
        )
      : "";
    return `<div class="${classes.join(" ")}" ${attrs.join(" ")}>
      <div class="dq-slot-score"><b>${index}</b><span>pts</span></div>
      <div class="dq-slot-body">
        <div class="dq-slot-text">${text}</div>
        ${slot.is_target ? '<span class="dq-target-badge">🎯 Real question</span>' : ""}
      </div>
      ${controls}${mask}
    </div>`;
  }

  function renderBoard(container, options) {
    if (!container) return;
    const bySlot = {};
    (Array.isArray(options.slots) ? options.slots : []).forEach((slot) => {
      bySlot[slot.slot] = slot;
    });
    container.innerHTML = SLOT_ORDER.map((index) => slotRow(bySlot[index] || { slot: index }, options)).join("");
  }

  function renderAnswersPanel() {
    const toggle = byId("dqAnswersToggle");
    const list = byId("dqAnswers");
    if (!toggle || !list) return;
    const answers = Array.isArray(view.answers) ? view.answers : [];
    toggle.setAttribute("aria-expanded", String(ui.answersOpen));
    list.classList.toggle("hidden", !ui.answersOpen);
    setText("dqAnswersCount", `(${answers.length})`);
    list.innerHTML = answers
      .map(
        (answer, index) =>
          `<div class="dq-answer${answer.is_mine ? " is-mine" : ""}" data-dq-tip="answer:${index}" ${EXPLAIN_ATTR}="answer:${index}">
            <span class="dq-answer-index">${index + 1}</span>
            <span class="dq-answer-text">${esc(answer.answer_text || "—")}${answer.is_mine ? '<span class="dq-answer-mine">You</span>' : ""}</span>
          </div>`
      )
      .join("");
  }

  function renderGuess() {
    const isGuesser = view.you === view.guesser_id;
    const pending = view.pending_card;
    const remaining = cardsLeft();
    const guesserName = nameOf(view.guesser_id);
    const current = byId("dqCurrentCard");
    if (!current) return;
    if (pending && pending.question_text) {
      current.innerHTML = `<div class="dq-current-card">
        <div class="dq-caption">🃏 Current card</div>
        <div class="dq-current-text">${esc(pending.question_text)}</div>
        <div class="dq-current-sub">${
          isGuesser ? "Tap an empty slot on the score board to place it." : `Waiting for ${esc(guesserName)} to place it.`
        }</div>
      </div>`;
    } else if (remaining > 0) {
      const backs = '<span class="dq-card-back">?</span>'.repeat(Math.min(3, remaining));
      current.innerHTML = `<div class="dq-current-card is-deck">
        <div class="dq-deck-row">
          <div class="dq-deck-stack" aria-hidden="true">${backs}</div>
          <div>
            <div class="dq-current-title">${remaining} card${remaining === 1 ? "" : "s"} face down</div>
            <div class="dq-current-sub">${
              isGuesser ? "Reveal them one at a time and place each card." : `Waiting for ${esc(guesserName)} to reveal.`
            }</div>
          </div>
        </div>
        ${
          isGuesser
            ? `<button type="button" class="dq-btn dq-btn-primary dq-btn-wide" id="dqRevealBtn" ${EXPLAIN_ATTR}="reveal-next">Reveal Next Card</button>`
            : ""
        }
      </div>`;
    } else {
      current.innerHTML = `<div class="dq-current-card is-done">
        <div class="dq-caption">🃏 Current card</div>
        <div class="dq-current-title">All five cards are on the board</div>
        <div class="dq-current-sub">${
          isGuesser ? "Reorder with ▲▼ if needed, then score the round." : `Waiting for ${esc(guesserName)} to score the round.`
        }</div>
      </div>`;
    }
    renderBoard(byId("dqBoard"), {
      interactive: isGuesser,
      placeable: isGuesser && !!(pending && pending.question_text),
      slots: view.board_slots,
    });
    const actions = byId("dqBoardActions");
    if (actions) {
      const placed = (Array.isArray(view.board_slots) ? view.board_slots : []).filter((slot) => slot.card_id).length;
      if (can("finish_ranking")) {
        actions.innerHTML = ui.armedScore
          ? `<div class="dq-confirm-box" role="group">
              <span>Lock this ranking and score the round?</span>
              <button type="button" class="dq-btn dq-btn-primary" data-dq-confirm-score="1">Score ✓</button>
              <button type="button" class="dq-btn" data-dq-cancel-score="1">Cancel ✕</button>
            </div>`
          : `<button type="button" class="dq-btn dq-btn-primary dq-btn-wide" id="dqScoreRoundBtn" ${EXPLAIN_ATTR}="score-round">Score Round</button>`;
      } else {
        actions.innerHTML = isGuesser ? `<p class="dq-note">${placed}/5 cards placed. Place all five to score the round.</p>` : "";
      }
    }
    renderAnswersPanel();
  }

  function readyListHtml(entries) {
    const done = entries.filter((entry) => entry.done).length;
    return `<div class="dq-ready-list">
      <span class="dq-caption">Confirmed ${done} / ${entries.length}</span>
      <div class="dq-ready-chips">${entries
        .map(
          (entry) =>
            `<span class="dq-chip${entry.done ? " is-done" : ""}" data-dq-tip="player:${esc(entry.player.player_id)}">${marker(entry.player.index)}<span>${esc(entry.player.name)}</span><span aria-hidden="true">${entry.done ? "✓" : "…"}</span></span>`
        )
        .join("")}</div>
    </div>`;
  }

  function renderReveal() {
    const summary = view.last_round_summary;
    const banner = byId("dqResultBanner");
    if (!summary || !banner) return;
    const guesser = playerOf(summary.guesser_id);
    const slotText = Number.isInteger(summary.guessed_slot) ? String(summary.guessed_slot) : "—";
    const points = summary.points || 0;
    banner.innerHTML = `<div class="dq-caption">🏁 Round ${esc(summary.round || view.round || 1)} result</div>
      <div class="dq-result-question"><span class="dq-target-pill">🎯 Real question</span>${esc(summary.target_question || "")}</div>
      <div class="dq-result-points">${guesser ? marker(guesser.index) : ""}<b>${esc(summary.guesser_name || nameOf(summary.guesser_id))}</b>${agentBadge(summary.guesser_agent)}<span>placed it in slot ${esc(slotText)}</span><span class="dq-points-pill">+${esc(points)} pt${points === 1 ? "" : "s"}</span></div>`;
    renderBoard(byId("dqResultBoard"), { interactive: false, placeable: false, slots: summary.slots });
    const answersBox = byId("dqResultAnswers");
    if (answersBox) {
      const answers = Array.isArray(summary.answers) ? summary.answers : [];
      answersBox.innerHTML = `<div class="dq-caption">🧠 Who said what</div>
        <div class="dq-answers">${answers
          .map((answer) => {
            const player = playerOf(answer.player_id);
            return `<div class="dq-answer" data-dq-tip="player:${esc(answer.player_id)}">
              <span>${player ? marker(player.index) : '<span class="dq-answer-index">?</span>'}</span>
              <span class="dq-answer-text"><b>${esc(answer.name || (player && player.name) || "—")}:</b> ${esc(answer.answer_text || "—")}${agentBadge(answer.agent)}</span>
            </div>`;
          })
          .join("")}</div>`;
    }
    const cont = byId("dqRoundContinue");
    if (cont) {
      const roster = players();
      cont.innerHTML = `${
        can("continue_next_round")
          ? `<button type="button" class="dq-btn dq-btn-primary dq-btn-wide" id="dqNextRoundBtn" ${EXPLAIN_ATTR}="next-round">Next Round</button>`
          : '<p class="dq-note">You confirmed ✓ The next round starts when everyone has confirmed.</p>'
      }${readyListHtml(roster.map((player) => ({ player, done: !!player.ready })))}`;
    }
  }

  function roundRowHtml(entry) {
    const guesser = playerOf(entry.guesser_id);
    const points = entry.points || 0;
    return `<div class="dq-round-row">
      <div class="dq-round-row-head">
        <span>R${esc(entry.round)}</span>
        <span class="dq-final-player">${guesser ? marker(guesser.index) : ""}<span>${esc(entry.guesser_name || nameOf(entry.guesser_id))}</span></span>
        <span>${esc(entry.category_label || "")}</span>
        <span>slot ${Number.isInteger(entry.guessed_slot) ? esc(entry.guessed_slot) : "—"}</span>
        <span class="dq-points-pill">+${esc(points)}</span>
      </div>
      <div class="dq-round-row-q">🎯 ${esc(entry.target_question || "")}</div>
    </div>`;
  }

  function renderFinal() {
    const roster = players();
    const ranked = roster.slice().sort((a, b) => b.score - a.score || a.index - b.index);
    const history = Array.isArray(view.round_history) ? view.round_history : [];
    const winners = Array.isArray(view.winner_ids) && view.winner_ids.length
      ? ranked.filter((player) => view.winner_ids.includes(player.player_id))
      : ranked.filter((player) => ranked.length && player.score === ranked[0].score);
    const banner = byId("dqFinalBanner");
    if (banner) {
      banner.innerHTML = `<div class="dq-caption">🏆 Game over</div>
        <div class="dq-final-winners">${winners
          .map((player) => `<span class="dq-final-player">${marker(player.index)}<span>${esc(player.name)}</span></span>`)
          .join("")}<span>${winners.length > 1 ? "tie for first" : "wins"}</span></div>
        <div class="dq-final-sub">Best score: ${esc(ranked.length ? ranked[0].score : 0)} point${ranked.length && ranked[0].score === 1 ? "" : "s"}</div>`;
    }
    const table = byId("dqFinalTable");
    if (table) {
      const rows = ranked
        .map((player, position) => {
          const rank = 1 + ranked.filter((other) => other.score > player.score).length;
          const own = history.filter((entry) => entry.guesser_id === player.player_id);
          const breakdown = own.length ? own.map((entry) => `R${entry.round} +${entry.points || 0}`).join(" · ") : "—";
          const isWinner = winners.some((winner) => winner.player_id === player.player_id);
          return `<tr class="${isWinner ? "is-winner" : ""}" data-position="${position}">
            <td>${rank}</td>
            <td><span class="dq-final-player">${marker(player.index)}<span>${esc(player.name)}</span></span>${isWinner ? ' <span aria-hidden="true">🏆</span>' : ""}</td>
            <td><b>${esc(player.score)}</b></td>
            <td class="dq-final-breakdown">${esc(breakdown)}</td>
          </tr>`;
        })
        .join("");
      table.innerHTML = `<table class="dq-final-table">
        <thead><tr><th class="dq-col-rank">#</th><th>Player</th><th class="dq-col-total">Total</th><th>Points from rounds</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
    }
    const details = byId("dqFinalDetails");
    if (details) {
      details.innerHTML = `<button type="button" class="dq-btn" id="dqFinalToggle" aria-expanded="${String(ui.detailsOpen)}">${
        ui.detailsOpen ? "Hide" : "Show"
      } round details (${history.length})</button>
      ${ui.detailsOpen ? `<div class="dq-final-rounds">${history.map(roundRowHtml).join("")}</div>` : ""}`;
    }
    const actions = byId("dqFinalActions");
    if (actions) {
      let html = "";
      if (can("play_again")) {
        html += `<button type="button" class="dq-btn dq-btn-primary dq-btn-wide" id="dqPlayAgainBtn" ${EXPLAIN_ATTR}="play-again">Play Again</button>`;
      } else if (can("confirm_end")) {
        html += `<button type="button" class="dq-btn dq-btn-primary dq-btn-wide" id="dqConfirmResultBtn">Confirm Result</button>`;
      } else {
        html += '<p class="dq-note">You confirmed ✓ Play Again unlocks when everyone has confirmed.</p>';
      }
      html += readyListHtml(roster.map((player) => ({ player, done: !!player.confirmed })));
      actions.innerHTML = html;
    }
  }

  function renderPlayers() {
    const container = byId("dqPlayers");
    if (!container) return;
    const phase = view.phase;
    container.innerHTML = players()
      .map((player) => {
        let badge = "";
        if (player.is_guesser) badge += '<span class="dq-player-badge" aria-label="Guesser">🎯</span>';
        if (phase === "answering" && !player.is_guesser) badge += `<span class="dq-player-badge">${player.answered ? "✓" : "…"}</span>`;
        if (phase === "reveal") badge += `<span class="dq-player-badge">${player.ready ? "✓" : "…"}</span>`;
        if (phase === "final_review" || phase === "game_over") badge += `<span class="dq-player-badge">${player.confirmed ? "✓" : "…"}</span>`;
        const classes = ["dq-player-chip"];
        if (player.is_guesser) classes.push("is-guesser");
        if (player.player_id === view.you) classes.push("is-me");
        return `<div class="${classes.join(" ")}" data-dq-tip="player:${esc(player.player_id)}" ${EXPLAIN_ATTR}="player:${esc(player.player_id)}">${marker(player.index)}<span class="dq-player-name">${esc(player.name)}</span><span class="dq-player-score">${esc(player.score)}</span>${badge}</div>`;
      })
      .join("");
  }

  function render() {
    if (!view || !panel) return;
    // The element a tooltip points at may be gone after a state update.
    hideTip();
    ui.inFlight = false;
    clearTimeout(flightTimer);
    const phase = view.phase;
    const pendingId = view.pending_card ? view.pending_card.card_id : null;
    if (phase !== lastPhase) {
      if (phase !== "category_selection") ui.armedCategory = null;
      if (phase !== "guessing") {
        ui.armedSlot = null;
        ui.armedScore = false;
      }
      if (phase !== "answering") {
        ui.submitted = false;
        ui.draft = "";
        const input = byId("dqAnswerInput");
        if (input) input.value = "";
      }
      lastPhase = phase;
    }
    if (pendingId !== lastPendingId) {
      ui.armedSlot = null;
      lastPendingId = pendingId;
    }
    updateExplanations();
    renderRibbon();
    show("dqCategoryStage", phase === "category_selection");
    show("dqAnswerStage", phase === "answering");
    show("dqGuessStage", phase === "guessing");
    show("dqRevealStage", phase === "reveal");
    const isFinal = phase === "final_review" || phase === "game_over";
    show("dqFinalStage", isFinal);
    show("dqPlayers", !isFinal);
    if (phase === "category_selection") renderCategory();
    else if (phase === "answering") renderAnswer();
    else if (phase === "guessing") renderGuess();
    else if (phase === "reveal") renderReveal();
    else if (isFinal) renderFinal();
    if (!isFinal) renderPlayers();
    if (hintWidget && hintWidget.refresh) hintWidget.refresh();
    if (explain && explain.refresh) explain.refresh();
  }

  /* ---- tooltips ---- */

  function hideTip() {
    clearTimeout(tipTimer);
    const tip = byId("dqTooltip");
    if (tip) tip.classList.add("hidden");
  }

  function showTip(node) {
    if (explain && explain.isActive && explain.isActive()) return;
    const tip = byId("dqTooltip");
    const text = pick(explanations[node.getAttribute("data-dq-tip")]);
    if (!tip || !text) return;
    tip.textContent = text;
    tip.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 3000);
  }

  /* ---- Hint ---- */

  function slotList(slots) {
    if (!slots.length) return "";
    return slots.map((slot) => `${slot} pt${slot === 1 ? "" : "s"}`).join(", ");
  }

  function buildAdvice(language) {
    const zh = language !== "en";
    const L = (z, e) => (zh ? z : e);
    const caveat = L("提示只给优先级，不会替你操作。", "Hints suggest priorities and never act for you.");
    if (!view) return { summary: L("游戏还没开始。", "The game has not started yet."), items: [], caveat };
    const isGuesser = view.you === view.guesser_id;
    const guesserName = nameOf(view.guesser_id);
    const items = [];
    let summary = "";
    switch (view.phase) {
      case "category_selection": {
        if (isGuesser) {
          summary = L("你是本轮猜测者(🎯)，先选一个类别。", "You are the guesser (🎯) this round. Start by picking a category.");
          items.push({
            title: L("选你最熟悉的类别", "Pick a category you know well"),
            reason: L("你要从朋友们的回答里反推问题，越熟悉的话题线索越清楚。", "You must infer the question from your friends' answers, and familiar topics give clearer clues."),
          });
          items.push({
            title: L("点类别卡后再点 Choose", "Tap a category card and then Choose"),
            reason: L("确认后才锁定，点错了可以点 Cancel 取消。", "It locks only after you confirm, and Cancel backs out if you mis-tapped."),
          });
        } else {
          summary = L(`等待 ${guesserName} 选类别。`, `Waiting for ${guesserName} to choose a category.`);
          items.push({
            title: L("想想这群朋友的笑点", "Think about what this group finds funny"),
            reason: L("类别定了以后你就会看到秘密问题，现在可以先热身。", "You will see the secret question as soon as the category is set, so warm up now."),
          });
        }
        break;
      }
      case "answering": {
        if (isGuesser) {
          summary = L("回答阶段，你看不到问题。", "Answering phase. You cannot see the question.");
          items.push({
            title: L("先别猜题", "Do not guess yet"),
            reason: L("所有人的回答提交完之前，你什么也看不到。", "Nothing is visible until every answer is in."),
          });
          items.push({
            title: L("想想朋友们的回答风格", "Think about your friends' style"),
            reason: L("他们通常怎么回答？这能帮你判断哪张候选问题最吻合。", "How do they usually answer? It helps you judge which candidate question fits best."),
          });
        } else {
          summary = L("写一个真实又具体的回答。", "Write one honest and specific answer.");
          items.push({
            title: L("写第一反应", "Write your first reaction"),
            reason: L("猜测者只看到你的文字，具体的人名、数字或理由比一句感叹更有用。", "The guesser only sees your words. A concrete name, number or reason beats an exclamation."),
          });
          items.push({
            title: L("别写空泛的感叹", "Avoid vague reactions"),
            reason: L("“哈哈”“太离谱”放在任何问题上都成立，对猜测者没有帮助。", "'lol' or 'so weird' fits any question and gives the guesser nothing."),
          });
          items.push({
            title: L("交完还能改", "You can still edit after submitting"),
            reason: L("所有人提交之前你的回答不会公开，随时可以更新。", "Your answer stays private until everyone submits, so update it freely."),
          });
        }
        break;
      }
      case "guessing": {
        const answers = Array.isArray(view.answers) ? view.answers : [];
        const openSlots = (Array.isArray(view.board_slots) ? view.board_slots : [])
          .filter((slot) => !slot.card_id)
          .map((slot) => slot.slot)
          .sort((a, b) => b - a);
        const placed = 5 - openSlots.length;
        const remaining = cardsLeft();
        if (isGuesser) {
          if (view.pending_card) {
            summary = L("把这张牌放进一个空槽位。", "Place this card into an empty slot.");
            items.push({
              title: L(`先对照全部 ${answers.length} 条回答`, `Compare it with all ${answers.length} answers first`),
              reason: L("多数回答都指向它，就值得高分槽。只对上一条回答，放低一点更稳。", "If most answers point to it, it deserves a high slot. If only one matches, a lower slot is safer."),
            });
            items.push({
              title: L(`可用槽位：${slotList(openSlots)}`, `Open slots: ${slotList(openSlots)}`),
              reason: L("每个槽位只能放一张牌。点空槽，再点 Place 确认。", "Each slot holds one card. Tap an empty slot and then Place to confirm."),
            });
            items.push({
              title: L("高分槽留有余地", "Keep your best slots flexible"),
              reason: L(`还有 ${remaining} 张牌没翻开，秘密问题可能是其中任何一张。`, `${remaining} card(s) are still face down and the real question can be any of them.`),
            });
          } else if (remaining > 0) {
            summary = L("翻开下一张牌。", "Reveal the next card.");
            items.push({
              title: L("点 Reveal Next Card", "Press Reveal Next Card"),
              reason: L(`还有 ${remaining} 张牌没翻开。每翻开一张都要先放好才能翻下一张。`, `${remaining} card(s) remain. You must place each revealed card before revealing the next.`),
            });
            if (placed > 0) {
              items.push({
                title: L("回头看看已放的牌", "Re-check the cards already placed"),
                reason: L("现在调整顺序不花任何代价，用 ▲▼ 就能移动。", "Reordering is free right now. Use ▲▼ to move a card."),
              });
            }
          } else {
            summary = L("五张牌都放好了，检查顺序后结算。", "All five cards are placed. Review the order, then score.");
            items.push({
              title: L("把最吻合的问题放在最高槽", "Put the best match in the highest slot you can spare"),
              reason: L("结算只看秘密问题落在哪个槽位，那个槽位几分你就得几分。", "Scoring looks only at the slot holding the real question, and that slot's value is your score."),
            });
            items.push({
              title: L("用 ▲▼ 微调，再点 Score Round", "Fine-tune with ▲▼, then press Score Round"),
              reason: L("结算后顺序锁定，不能再改。", "Scoring locks the order for good."),
            });
          }
        } else {
          summary = L(`${guesserName} 正在排列五张候选问题。`, `${guesserName} is ranking the five candidate questions.`);
          items.push({
            title: L("看看你的回答把他引向哪张牌", "Watch which card your answer points to"),
            reason: L("你现在没有操作，但可以看看自己的回答有没有帮上忙。", "You have nothing to do now, but you can see whether your answer helped."),
          });
        }
        break;
      }
      case "reveal": {
        const roster = players();
        const ready = roster.filter((player) => player.ready).length;
        const result = view.last_round_summary;
        summary = L("本轮已结算，看清结果再进入下一轮。", "The round is scored. Check the result before moving on.");
        if (result) {
          items.push({
            title: L(`真正的秘密问题在槽位 ${result.guessed_slot}`, `The real question landed in slot ${result.guessed_slot}`),
            reason: L(`${result.guesser_name || guesserName} 本轮得 ${result.points || 0} 分，分数板上的 🎯 标出了它的位置。`, `${result.guesser_name || guesserName} scored ${result.points || 0} point(s), and the 🎯 mark on the board shows where it landed.`),
          });
        }
        items.push({
          title: L("看完后点 Next Round", "Press Next Round when you are done"),
          reason: L(`所有玩家都确认后才会开始下一轮。已确认 ${ready} / ${roster.length}。`, `The next round starts only after every player confirms. Confirmed ${ready} / ${roster.length}.`),
        });
        break;
      }
      case "final_review":
      case "game_over": {
        const roster = players();
        const confirmed = roster.filter((player) => player.confirmed).length;
        summary = L("终局，查看总分来源并确认结果。", "Game over. Review where the scores came from, then confirm.");
        items.push({
          title: L("看终局表的得分来源", "Read the points column in the final table"),
          reason: L("每位猜测者的分数都来自他放对秘密问题的那个槽位。", "Each guesser's points come from the slot holding the real question in their rounds."),
        });
        items.push({
          title: L("展开逐轮明细", "Open the round details"),
          reason: L("里面列出每一轮的秘密问题、所在槽位和得分。", "They list each round's real question, its slot and the points."),
        });
        if (can("play_again")) {
          items.push({
            title: L("点 Play Again 再来一局", "Press Play Again"),
            reason: L("所有人都已确认，可以用同样的玩家重新开始。", "Everyone has confirmed, so you can start again with the same players."),
          });
        } else {
          items.push({
            title: L("点 Confirm Result", "Press Confirm Result"),
            reason: L(`所有玩家确认后才会出现 Play Again。已确认 ${confirmed} / ${roster.length}。`, `Play Again unlocks after every player confirms. Confirmed ${confirmed} / ${roster.length}.`),
          });
        }
        break;
      }
      default:
        summary = view.status_text || "";
    }
    return { summary, items, caveat };
  }

  function hintHtml(language) {
    const advice = buildAdvice(language);
    return `<p class="dq-hint-summary">${esc(advice.summary)}</p>
      <ol class="dq-hint-list">${advice.items
        .map((item, index) => `<li><h4>${index + 1}. ${esc(item.title)}</h4><p>${esc(item.reason)}</p></li>`)
        .join("")}</ol>
      <p class="dq-hint-caveat">${esc(advice.caveat)}</p>`;
  }

  /* ---- interaction ---- */

  function submitAnswer() {
    if (!can("submit_answer")) return;
    const input = byId("dqAnswerInput");
    const text = (input ? input.value : ui.draft).trim().replace(/\s+/g, " ");
    if (!text) {
      setText("dqAnswerNote", "Type an answer before submitting.");
      if (input) input.focus();
      return;
    }
    ui.draft = input ? input.value : text;
    ui.submitted = true;
    send("submit_answer", { answer_text: text });
    render();
  }

  function moveCard(slot, delta) {
    if (!can("move_card")) return;
    send("move_card", { slot, direction: delta > 0 ? "down" : "up" });
  }

  function disarmAll() {
    ui.armedCategory = null;
    ui.armedSlot = null;
    ui.armedScore = false;
  }

  function onPanelClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const confirmCategory = target.closest("[data-dq-confirm-category]");
    if (confirmCategory) {
      ui.armedCategory = null;
      hideTip();
      send("select_category", { category: confirmCategory.getAttribute("data-dq-confirm-category") });
      render();
      return;
    }
    if (target.closest("[data-dq-cancel-category]")) {
      ui.armedCategory = null;
      render();
      return;
    }
    const confirmSlot = target.closest("[data-dq-confirm-slot]");
    if (confirmSlot) {
      const slot = Number(confirmSlot.getAttribute("data-dq-confirm-slot"));
      const card = view && view.pending_card;
      ui.armedSlot = null;
      hideTip();
      if (card) send("place_card", { slot, card_id: card.card_id });
      render();
      return;
    }
    if (target.closest("[data-dq-cancel-slot]")) {
      ui.armedSlot = null;
      render();
      return;
    }
    if (target.closest("[data-dq-confirm-score]")) {
      ui.armedScore = false;
      send("finish_ranking");
      render();
      return;
    }
    if (target.closest("[data-dq-cancel-score]")) {
      ui.armedScore = false;
      render();
      return;
    }
    if (target.closest("#dqRevealBtn")) {
      hideTip();
      send("reveal_next_card");
      return;
    }
    if (target.closest("#dqScoreRoundBtn")) {
      ui.armedScore = true;
      render();
      return;
    }
    if (target.closest("#dqNextRoundBtn")) {
      hideTip();
      send("continue_next_round");
      return;
    }
    if (target.closest("#dqConfirmResultBtn")) {
      hideTip();
      send("confirm_end");
      return;
    }
    if (target.closest("#dqPlayAgainBtn")) {
      hideTip();
      send("play_again");
      return;
    }
    if (target.closest("#dqSubmitAnswerBtn")) {
      submitAnswer();
      return;
    }
    if (target.closest("#dqAnswersToggle")) {
      ui.answersOpen = !ui.answersOpen;
      renderAnswersPanel();
      return;
    }
    if (target.closest("#dqFinalToggle")) {
      ui.detailsOpen = !ui.detailsOpen;
      renderFinal();
      return;
    }
    const moveButton = target.closest("[data-dq-move]");
    if (moveButton) {
      if (moveButton.disabled) return;
      hideTip();
      moveCard(Number(moveButton.getAttribute("data-dq-move")), Number(moveButton.getAttribute("data-dq-dir")));
      return;
    }
    const categoryCard = target.closest(".dq-category-card.is-selectable:not(.is-armed)");
    if (categoryCard) {
      ui.armedCategory = categoryCard.getAttribute("data-dq-category");
      hideTip();
      render();
      return;
    }
    const slotNode = target.closest(".dq-slot.is-placeable:not(.is-armed)");
    if (slotNode) {
      ui.armedSlot = Number(slotNode.getAttribute("data-dq-slot"));
      hideTip();
      render();
      return;
    }
    if (ui.armedCategory || ui.armedSlot !== null || ui.armedScore) {
      disarmAll();
      render();
      return;
    }
    const tipNode = target.closest("[data-dq-tip]");
    if (tipNode) showTip(tipNode);
    else hideTip();
  }

  function onPanelKeydown(event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const categoryCard = target.closest(".dq-category-card.is-selectable:not(.is-armed)");
    if (categoryCard && target === categoryCard) {
      event.preventDefault();
      ui.armedCategory = categoryCard.getAttribute("data-dq-category");
      render();
      return;
    }
    const slotNode = target.closest(".dq-slot.is-placeable:not(.is-armed)");
    if (slotNode && target === slotNode) {
      event.preventDefault();
      ui.armedSlot = Number(slotNode.getAttribute("data-dq-slot"));
      render();
    }
  }

  function onPanelInput(event) {
    if (event.target && event.target.id === "dqAnswerInput") {
      ui.draft = event.target.value;
      updateAnswerCount();
    }
  }

  function onPanelHover(event) {
    if (event.pointerType !== "mouse") return;
    const node = event.target instanceof Element ? event.target.closest("[data-dq-tip]") : null;
    if (node) showTip(node);
  }

  /* ---- wiring ---- */

  function init() {
    if (helpWidget) return true;
    panel = byId("dumbQuestionsPanel");
    if (!panel || !byId("dqRibbon")) return false;
    const helpBtn = byId("dumbQuestionsHelpBtn");
    const explainBtn = byId("dumbQuestionsExplainBtn");
    const hintBtn = byId("dumbQuestionsHintBtn");

    helpWidget = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(DUMB_QUESTIONS_HELP) : null;
    explain =
      typeof window.obgCreateExplain === "function"
        ? window.obgCreateExplain({
            gameId: GAME_ID,
            attribute: "data-dumb-questions-explain",
            explanations: explanations,
            button: explainBtn,
            root: () => panel,
            bypass: [
              "#dumbQuestionsHintBtn",
              "#dumbQuestionsHelpBtn",
              "#dumbQuestionsExplainBtn",
              ".obg-help-dialog",
              ".obg-hint-dialog",
            ],
          })
        : null;
    hintWidget =
      typeof window.obgCreateHint === "function"
        ? window.obgCreateHint({
            gameId: GAME_ID,
            button: hintBtn,
            className: "dq-hint-dialog",
            onOpen: () => {
              if (explain) explain.exit();
              if (helpWidget) helpWidget.close();
              hideTip();
            },
            render: (language) => hintHtml(language),
          })
        : null;

    if (helpBtn) {
      helpBtn.addEventListener("click", () => {
        if (explain) explain.exit();
        hideTip();
        if (helpWidget) helpWidget.open();
      });
    }
    if (explainBtn) {
      explainBtn.addEventListener("click", () => {
        hideTip();
        if (explain) explain.toggle();
      });
    }
    if (hintBtn) {
      hintBtn.addEventListener("click", () => {
        if (!hintWidget) return;
        if (hintWidget.isOpen()) hintWidget.close();
        else hintWidget.open();
      });
    }

    panel.addEventListener("click", onPanelClick);
    panel.addEventListener("keydown", onPanelKeydown);
    panel.addEventListener("input", onPanelInput);
    panel.addEventListener("pointerover", onPanelHover);
    document.addEventListener("obg:help-lang", () => render());
    return true;
  }

  window.renderDumbQuestionsGameState = function (data) {
    if (!data || !data.view || !init()) return;
    view = data.view;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) {
      currentGameType = GAME_ID;
      if (typeof setGamePanelVisibility === "function") setGamePanelVisibility(GAME_ID);
    }
    render();
    if (typeof logGameEvents === "function") logGameEvents(data);
  };

  window.showDumbQuestionsHeaderActions = function (visible) {
    const header = byId("dumbQuestionsHeaderActions");
    if (header) header.style.display = visible ? "flex" : "none";
    if (visible) return;
    if (explain) explain.exit();
    if (helpWidget) helpWidget.close();
    if (hintWidget) hintWidget.close();
    hideTip();
    disarmAll();
  };

  function boot() {
    if (!init()) return;
    if (
      typeof lastGameStatePayload !== "undefined" &&
      lastGameStatePayload &&
      lastGameStatePayload.game_type === GAME_ID
    ) {
      window.renderDumbQuestionsGameState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
