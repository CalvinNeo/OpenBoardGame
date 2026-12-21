(function () {
  "use strict";
  const GAME_ID = "just_one";
  const PREFIX = "justOne";
  const SEAT_COLORS = ["#e0524c", "#2f7fd1", "#2f9e62", "#d99a1c", "#8b55c9", "#1f9aa8", "#c2577f"];
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "独家暗语", en: "Just One" },
    basic: {
      win: {
        zh: "所有人是一队，13 张词卡里猜对的张数就是全队的成绩，猜对越多越好。",
        en: "Everyone is one team. Your score is how many of the 13 word cards the guesser gets right, so aim high together.",
      },
      turn: {
        zh: "每回合有一名猜词者，他在看不到词卡的情况下报一个 1 到 5 的数字，其他人各自写一个词来提示这个数字对应的词。",
        en: "Each round one guesser calls a number from 1 to 5 without seeing the card, and everyone else writes one word to hint at the word under that number.",
      },
      key: {
        zh: "重复的线索会全部作废，所以既要写得好懂，又要尽量写别人想不到的词。",
        en: "Identical clues cancel each other out, so a good clue is easy to understand and still unlikely to be what the others write.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>下图用编号标出了牌桌各位置，下面的说明与编号一一对应。</p><figure class='jo-help-figure jo-help-desktop'><img src='/static/assets/just_one/help_desktop.png?v=1' alt='电脑端牌桌的编号图'></figure><figure class='jo-help-figure jo-help-mobile'><img src='/static/assets/just_one/help_mobile.png?v=1' alt='手机端牌桌的编号图'></figure><ol class='jo-help-legend'><li>回合数、剩余牌堆和当前得分。</li><li>词卡区。猜词者只看到 1 到 5 的数字按钮，其他人看到五个词和被选中的那个词。</li><li>线索架。每人一块，写完之前互相看不到内容。</li><li>操作区。写线索、确认线索、猜词或放弃都在这里完成。</li><li>轮末结算和终局计分面板，全员确认后才继续。</li></ol><p>每回合先由猜词者从牌堆顶抽一张词卡，卡面朝向其他人，再报一个数字。如果写线索的人不认识这个词，可以请猜词者换一个数字，只要还没有人写下线索就可以换。</p><p>其他人每人写一个词。3 到 4 人时每人写两个不同的词，5 到 7 人时每人写一个。全部写完后线索同时亮给写线索的人看，重复或违规的线索作废，留下的线索才给猜词者看。</p><p>猜词者只能猜一次，也可以放弃。回合结束后所有人确认结果，再轮到下一个人当猜词者。</p>",
          en: "<p>The numbered picture shows where everything is on the table, and the list explains each number.</p><figure class='jo-help-figure jo-help-desktop'><img src='/static/assets/just_one/help_desktop.png?v=1' alt='Numbered map of the table on a desktop screen'></figure><figure class='jo-help-figure jo-help-mobile'><img src='/static/assets/just_one/help_mobile.png?v=1' alt='Numbered map of the table on a phone'></figure><ol class='jo-help-legend'><li>Round number, cards left in the deck and the current score.</li><li>The word card. The guesser only sees buttons 1 to 5, everyone else sees the five words and the chosen one.</li><li>The clue easels, one per player. Nobody can read another easel before the reveal.</li><li>The action area, where you write clues, confirm clues, guess or pass.</li><li>The round result and final score panels. The game continues only after every player confirms.</li></ol><p>Each round the guesser draws the top card face down for themselves and calls a number. If a clue writer does not know that word, they can ask the guesser to pick another number, as long as nobody has written a clue yet.</p><p>Everyone else writes one word. With 3 or 4 players each writer gives two different clues, with 5 to 7 players one clue each. When all clues are in, they are revealed to the writers together, duplicate or rule-breaking clues are cancelled, and only the survivors are shown to the guesser.</p><p>The guesser gets one guess or may pass. After the round everyone confirms the result and the next player becomes the guesser.</p>",
        },
      },
      {
        id: "clues",
        label: { zh: "线索规则", en: "Clue rules" },
        html: {
          zh: "<p>比较线索时，下面这些情况要把相关线索全部作废。</p><ul><li>完全相同的词。</li><li>同一词族的不同写法，例如「日本」和「日本人」。</li><li>单复数变化，或者明显是同一个词的错别字。</li><li>目标词的翻译、同音词、临时编造的词。</li><li>用几个词或一整句话来解释。</li><li>线索里直接包含目标词。</li></ul><p>人名、地名、品牌名、复合词、数字、拟声词、缩写和符号都可以单独作为线索。系统会自动作废完全相同的线索和明显违规的线索。剩下的线索由写线索的人判断，点一下线索架就能标记作废，超过一半的人同意就作废。房间设置里选了 Agent 判定时，这一步改由 Agent 判断，并给出一句理由。</p><p>猜词者在比较线索时不能看。如果所有线索都被作废，这张卡直接移出游戏，不猜词。</p>",
          en: "<p>When clues are compared, cancel every clue that falls into one of these cases.</p><ul><li>Exactly the same word.</li><li>Different forms of the same word family, such as Japan and Japanese.</li><li>A plural, or a misspelling that clearly means the same word.</li><li>A translation of the secret word, a homophone, or an invented word.</li><li>Several words or a whole sentence used as an explanation.</li><li>A clue that contains the secret word itself.</li></ul><p>A single name, place, brand, compound word, number, sound word, abbreviation or symbol is fine as a clue. The game cancels exact duplicates and clear rule breaks automatically. The writers judge the rest by tapping an easel to mark a clue for cancelling, and it is cancelled when more than half of the writers agree. With Agent judging chosen in the room settings, the Agent makes this call instead and gives a one-line reason.</p><p>The guesser must not look while clues are compared. If every clue is cancelled, the card leaves the game with no guess.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "猜词与计分", en: "Guessing and scoring" },
        html: {
          zh: "<p>猜词者只有一次机会。答对得 1 张卡。答错除了丢掉当前卡，还要再丢掉牌堆顶的下一张卡。牌堆已经空了的话，就从已经得到的卡里退回一张。放弃只丢当前卡。</p><table class='jo-help-table'><thead><tr><th>结果</th><th>卡牌变化</th></tr></thead><tbody><tr><td>猜对</td><td>保留当前卡，得 1 分</td></tr><tr><td>猜错</td><td>作废当前卡，再作废牌堆顶一张，牌堆为空时退回一张已得卡</td></tr><tr><td>放弃</td><td>只作废当前卡</td></tr><tr><td>线索全部作废</td><td>只作废当前卡</td></tr></tbody></table><p>13 张卡全部处理完就结束。13 张是满分，11 到 12 张是优秀，9 到 10 张是良好，7 到 8 张是平均水平，4 到 6 张是有进步，0 到 3 张需要再挑战一次。房间选项里的短局用 7 张卡，等级按同样比例计算。</p><p>答案和目标词完全相同或同音时系统直接判对。其他情况由写线索的人投票，超过一半同意才算对。房间设置里选了 Agent 判定时，答案也由 Agent 判定。</p>",
          en: "<p>The guesser has one try. A correct answer keeps the card for 1 point. A wrong answer discards the current card and also burns the next card on the deck. When the deck is empty, a card you already kept is lost instead. Passing only loses the current card.</p><table class='jo-help-table'><thead><tr><th>Result</th><th>Cards</th></tr></thead><tbody><tr><td>Correct</td><td>Keep the card for 1 point</td></tr><tr><td>Wrong</td><td>Lose the current card and the top card of the deck, or a kept card if the deck is empty</td></tr><tr><td>Pass</td><td>Lose only the current card</td></tr><tr><td>All clues cancelled</td><td>Lose only the current card</td></tr></tbody></table><p>The game ends when all 13 cards have been played. 13 is a perfect score, 11 to 12 is excellent, 9 to 10 is good, 7 to 8 is average, 4 to 6 is getting there and 0 to 3 means try again. The short game in the room options uses 7 cards and scales the grades by the same ratio.</p><p>An answer that matches the secret word exactly, or sounds the same, is accepted automatically. Any other answer goes to a vote of the clue writers and needs more than half of them to accept. With Agent judging chosen in the room settings, the Agent decides instead.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>写线索时先想最直接的词，再换一个角度。最直接的词最容易和别人撞车，撞车的线索会全部消失。</p><p>线索太偏会让猜词者无从下手，太直白又容易重复。想想你和猜词者的共同经历，熟悉的梗往往既好懂又不容易撞车。</p><p>界面上的图标：对勾(✓)表示线索保留，叉号(✕)表示线索作废，灯泡(💡)是 Hint 按钮。</p>",
          en: "<p>Start with the most obvious word, then step sideways. The obvious word is the one most likely to collide with someone else's, and colliding clues all disappear.</p><p>A clue that is too obscure leaves the guesser lost, while a blunt one gets duplicated. Shared memories with the guesser often make a clue that is both clear and unique.</p><p>Icons on the table: check mark (✓) means a clue was kept, cross (✕) means it was cancelled, and light bulb (💡) is the Hint button.</p>",
        },
      },
    ],
  };

  const explanations = {
    hint: {
      zh: "提示。告诉你现在能做什么、当前局势下先做什么，以及为什么。",
      en: "Hint. Shows what you can do now, what to prioritise in the current situation and why.",
    },
    status: {
      zh: "状态栏。左边是回合数和当前得分，右边是现在轮到谁做什么。",
      en: "Status bar. The round and score on the left, and what the table is doing now on the right.",
    },
    track: {
      zh: "卡牌进度。每个小格是一张词卡，绿色是猜对保留的，红色是丢掉的，蓝框是当前这一张，灰色是还在牌堆里的。",
      en: "Card tracker. Each small box is one word card. Green cards were kept, red cards were lost, the blue outline is the card in play and grey cards are still in the deck.",
    },
    card: {
      zh: "词卡区。",
      en: "The word card area.",
    },
    pick: {
      zh: "选号按钮。你看不到词卡，只能报一个 1 到 5 的数字，其他人看到这个词并给你写线索。",
      en: "Number buttons. You cannot see the card, so you call a number from 1 to 5 and the others write clues for that word.",
    },
    easels: {
      zh: "线索架区域。每位写线索的玩家有一块或两块线索架。",
      en: "The clue easels. Every clue writer has one or two easels here.",
    },
    easel: {
      zh: "一块线索架。",
      en: "One clue easel.",
    },
    action: {
      zh: "操作区。",
      en: "The action area.",
    },
    agent: {
      zh: "Agent 判定。Agent 会说明哪些线索被作废、为什么，以及答案算不算对。",
      en: "Agent judgement. The Agent explains which clues were cancelled and why, and whether the answer counts.",
    },
    result: {
      zh: "回合结算。显示目标词、猜词者的答案和卡牌变化，所有人确认后才进入下一回合。",
      en: "Round result. Shows the secret word, the guess and how the cards changed. The next round starts only after every player confirms.",
    },
    final: {
      zh: "终局计分。列出每一回合的目标词、线索和结果，以及全队总分和成绩等级。",
      en: "Final scores. Lists every round's word, clues and result, plus the team score and grade.",
    },
  };

  const OUTCOMES = {
    correct: { icon: "✓", text: "Correct", cls: "is-correct" },
    wrong: { icon: "✕", text: "Wrong guess", cls: "is-wrong" },
    pass: { icon: "–", text: "Passed", cls: "is-pass" },
    no_clues: { icon: "✕", text: "All clues cancelled", cls: "is-pass" },
  };
  const REASONS = {
    duplicate: "Same as another clue",
    vote: "Cancelled by vote",
    invalid: "Breaks a clue rule",
    agent: "Cancelled by the Agent",
  };
  const RATINGS = {
    perfect: { zh: "满分", en: "Perfect score" },
    excellent: { zh: "优秀", en: "Excellent" },
    good: { zh: "良好", en: "Good" },
    average: { zh: "平均水平", en: "Average" },
    progress: { zh: "有进步", en: "Getting there" },
    low: { zh: "再挑战一次", en: "Try again" },
  };
  const JUDGE_CHOICES = ["vote", "agent"];
  const judgeModeValue = (config) => {
    const value = String((config && config.judge_mode) ?? "");
    return JUDGE_CHOICES.includes(value) ? value : "vote";
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function" || typeof window.obgCreateHint !== "function") return;
    if (typeof socket === "undefined") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let errorText = "";
    let press = null;
    let moved = false;
    let configSignature = null;
    let pendingKey = null;
    const drafts = { clue: ["", ""], guess: "" };
    const pendingCancels = new Set();
    let agentEnablePending = false;
    let agentEnableError = "";
    let judgeTouched = false;
    let configRoom = null;

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-jo-explain",
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });
    const hintWidget = window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      title: { zh: "提示", en: "Hint" },
      render: hintContent,
    });

    const playerById = (id) => (view ? view.players.find((member) => member.player_id === id) || null : null);
    const nameOf = (id) => (playerById(id) || {}).name || "Player";
    const me = () => playerById(view ? view.you : null);
    const isGuesser = () => !!view && view.guesser === view.you;
    const can = (kind) => !busy && !!view && view.legal_actions.includes(kind);
    const clueGiverCount = () => (view ? view.players.filter((member) => !member.is_guesser).length : 0);
    const reasonLabel = (reason) => REASONS[reason] || "Cancelled";
    const agentJudge = () => !!view && judgeModeValue(view) === "agent";

    function captureFocus() {
      const active = document.activeElement;
      if (!active || !panel.contains(active) || !active.id) return null;
      return { id: active.id, start: active.selectionStart, end: active.selectionEnd };
    }

    function restoreFocus(snapshot) {
      if (!snapshot) return;
      const node = document.getElementById(snapshot.id);
      if (!node) return;
      node.focus({ preventScroll: true });
      try {
        node.setSelectionRange(snapshot.start, snapshot.end);
      } catch (error) {
        /* not a text field */
      }
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTip(node) {
      hideTip();
      const target = byId("Tooltip");
      target.textContent = node.dataset.joTip;
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      const below = rect.bottom + 6;
      const top = below + box.height + 12 > window.innerHeight ? Math.max(12, rect.top - box.height - 6) : below;
      target.style.left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left)) + "px";
      target.style.top = Math.min(Math.max(12, top), Math.max(12, window.innerHeight - box.height - 12)) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function send(action) {
      if (busy || !view) return;
      busy = true;
      errorText = "";
      const payload = Object.assign({}, action, { step: view.step });
      if (typeof sendAction === "function") sendAction(payload);
      else socket.emit("game:action", { room_id: activeRoom, action: payload });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function submitClue(slot) {
      const text = (drafts.clue[slot] || "").trim();
      if (!text) { errorText = "Write a clue first."; render(); return; }
      if (/\s/.test(text)) { errorText = "A clue must be a single word."; render(); return; }
      if (text.length > 12) { errorText = "A clue is at most 12 characters."; render(); return; }
      send({ type: "clue", clue: text });
    }

    function submitGuess() {
      const text = (drafts.guess || "").trim();
      if (!text) { errorText = "Type your one guess, or pass."; render(); return; }
      send({ type: "guess", text: text });
    }

    function toggleCancel(id) {
      if (pendingCancels.has(id)) pendingCancels.delete(id);
      else pendingCancels.add(id);
      render();
    }

    function needsAction() {
      if (!view || view.game_over) return false;
      const stage = view.stage;
      if (stage === "pick") return view.legal_actions.includes("pick");
      if (stage === "clues") return view.legal_actions.includes("clue");
      return ["vote", "guess", "judge"].some((kind) => view.legal_actions.includes(kind));
    }

    function statusText() {
      if (busy) return "Sending…";
      const guesser = isGuesser();
      const who = nameOf(view.guesser);
      switch (view.stage) {
        case "pick":
          return guesser ? "Pick a number" : who + " is picking a number";
        case "clues":
          if (guesser) return "Others are writing clues";
          return can("clue") ? "Write your clue" : "Waiting for clues";
        case "compare":
          if (agentJudge()) return guesser ? "Eyes closed while the Agent compares clues" : "The Agent is comparing the clues";
          if (guesser) return "Eyes closed while clues are compared";
          return can("vote") ? "Compare the clues" : "Waiting for the comparison";
        case "guess":
          return guesser ? "Make your guess" : who + " is guessing";
        case "judge":
          if (agentJudge()) return "The Agent is judging the answer";
          if (guesser) return "The others are judging your answer";
          return can("judge") ? "Judge the answer" : "Waiting for the vote";
        case "round_end":
          return view.ready.includes(view.you) ? "Waiting for the table" : "Round over";
        case "final_review":
          return view.ready.includes(view.you) ? "Waiting for the table" : "Final scores";
        case "game_over":
          return "Game over";
        default:
          return "";
      }
    }

    function renderTrack() {
      const total = view.card_count;
      const finished = view.stage === "final_review" || view.stage === "game_over";
      const current = finished || view.stage === "round_end" ? 0 : 1;
      const lost = Math.max(0, total - view.score - view.deck_left - current);
      const slots = [];
      for (let index = 0; index < view.score; index += 1) slots.push('<span class="jo-slot is-success" data-jo-tip="Kept card"></span>');
      for (let index = 0; index < lost; index += 1) slots.push('<span class="jo-slot is-lost" data-jo-tip="Lost card"></span>');
      if (current) slots.push('<span class="jo-slot is-current" data-jo-tip="Card in play"></span>');
      for (let index = 0; index < view.deck_left; index += 1) slots.push('<span class="jo-slot" data-jo-tip="Still in the deck"></span>');
      const caption = '<span class="jo-track-caption">Score ' + view.score + " / " + total + " · Deck " + view.deck_left + "</span>";
      return slots.join("") + caption;
    }

    function pickButtons(enabled) {
      return [1, 2, 3, 4, 5].map((number) => {
        const picked = number === view.number ? " is-picked" : "";
        return '<button type="button" class="jo-num-btn' + picked + '" data-jo-pick="' + number + '" data-jo-explain="pick"'
          + (enabled ? "" : " disabled") + ">" + number + "</button>";
      }).join("");
    }

    function renderCard() {
      const guesser = isGuesser();
      if (view.card_words) {
        const rows = view.card_words.map((word, index) => {
          const number = index + 1;
          const target = number === view.number;
          return '<div class="jo-card-row' + (target ? " is-target" : "") + '"><span class="jo-num">' + number
            + '</span><span class="jo-word">' + escape(word) + "</span></div>";
        }).join("");
        return '<div class="jo-card-title">Word card</div>' + rows;
      }
      if (guesser && view.stage === "pick") {
        return '<div class="jo-card-back"><div class="jo-card-title">Pick a number</div><div class="jo-picks">'
          + pickButtons(can("pick"))
          + '</div><p class="jo-card-note">You cannot see the card. Everyone else will see the word you pick.</p></div>';
      }
      if (guesser) {
        const chosen = view.number ? "You picked " + view.number + ". " : "";
        const repick = view.can_repick
          ? '<div class="jo-picks">' + pickButtons(can("pick")) + '</div><p class="jo-card-note">Nobody has written a clue yet, so you can still change the number.</p>'
          : "";
        return '<div class="jo-card-back"><div class="jo-card-title">Your word card</div><p class="jo-card-note">'
          + chosen + "The card stays hidden until the round ends.</p>" + repick + "</div>";
      }
      return '<div class="jo-card-back"><div class="jo-card-title">Word card</div><p class="jo-card-note">Waiting for '
        + escape(nameOf(view.guesser)) + " to pick a number.</p></div>";
    }

    function easelBody(easel) {
      if (easel.state === "shown") return '<div class="jo-easel-body has-text">' + escape(easel.text) + "</div>";
      if (easel.state === "cancelled") {
        return easel.text
          ? '<div class="jo-easel-body has-text">' + escape(easel.text) + "</div>"
          : '<div class="jo-easel-body is-muted">Cancelled</div>';
      }
      if (easel.state === "written") return '<div class="jo-easel-body is-muted">Written</div>';
      if (easel.state === "hidden") return '<div class="jo-easel-body is-muted">Hidden</div>';
      return '<div class="jo-easel-body is-muted">' + (easel.mine ? "Your easel" : "Empty") + "</div>";
    }

    function easelFoot(easel, votable, marked) {
      const votes = easel.votes || 0;
      const agent = agentJudge();
      const tally = agent ? "" : '<span data-jo-tip="Votes to cancel this clue">' + votes + "/" + clueGiverCount() + "</span>";
      if (votable) {
        const label = marked ? "✕ Marked to cancel" : "Tap to mark for cancelling";
        return '<div class="jo-easel-foot"><span>' + label + "</span>" + tally + "</div>";
      }
      if (easel.state === "cancelled") {
        const reason = easel.reason ? "✕ " + escape(reasonLabel(easel.reason)) : "";
        return '<div class="jo-easel-foot"><span>' + reason + "</span>"
          + (view.stage === "compare" ? tally : "") + "</div>";
      }
      if (easel.state === "shown" && view.stage !== "clues") {
        const label = agent && view.stage === "compare" ? "Checking…" : "✓ Kept";
        return '<div class="jo-easel-foot"><span>' + label + "</span>"
          + (view.stage === "compare" ? tally : "") + "</div>";
      }
      return '<div class="jo-easel-foot"></div>';
    }

    function renderEasel(easel) {
      const owner = playerById(easel.player_id);
      const color = SEAT_COLORS[((owner && owner.seat) || 0) % SEAT_COLORS.length];
      const voting = view.stage === "compare" && !isGuesser() && can("vote");
      const marked = easel.clue_id !== null && pendingCancels.has(easel.clue_id);
      const interactive = voting && easel.clue_id !== null && !easel.cancelled && easel.state !== "cancelled";
      const classes = ["jo-easel"];
      if (easel.mine) classes.push("is-mine");
      if (easel.state === "cancelled") classes.push("is-cancelled");
      if (marked && easel.state !== "cancelled") classes.push("is-marked");
      const tag = interactive ? "button" : "div";
      const attrs = interactive ? ' type="button" data-jo-vote="' + easel.clue_id + '"' : "";
      const slotLabel = view.clues_per_player > 1 ? " · " + (easel.slot + 1) : "";
      const head = '<div class="jo-easel-head"><span class="jo-dot" style="--jo-dot:' + color + '" aria-hidden="true"></span>'
        + '<span class="jo-name" title="' + escape(nameOf(easel.player_id)) + '">' + escape(nameOf(easel.player_id)) + slotLabel + "</span>"
        + (easel.mine ? '<span class="jo-you">you</span>' : "") + "</div>";
      return "<" + tag + ' class="' + classes.join(" ") + '" data-jo-explain="easel"' + attrs + ">"
        + head + easelBody(easel) + easelFoot(easel, interactive, marked) + "</" + tag + ">";
    }

    function renderEasels() {
      return view.easels.map(renderEasel).join("");
    }

    function renderAction() {
      const stage = view.stage;
      const guesser = isGuesser();
      const rows = [];
      if (stage === "clues" && can("clue")) {
        const written = (me() || {}).clues_written || 0;
        for (let slot = written; slot < view.clues_per_player; slot += 1) {
          rows.push('<div class="jo-row"><label class="jo-label" for="' + PREFIX + "Clue" + slot + '">Clue ' + (slot + 1) + "</label>"
            + '<input id="' + PREFIX + "Clue" + slot + '" class="jo-input" type="text" maxlength="12" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="One word" value="'
            + escape(drafts.clue[slot] || "") + '" /><button type="button" class="jo-btn" data-jo-write="' + slot + '">Write</button></div>');
        }
        rows.push('<p class="jo-note">Your clue for <strong>' + escape(view.target || "") + "</strong>. One word, no spaces.</p>");
      } else if (stage === "pick" && guesser) {
        rows.push('<p class="jo-note">Pick a number on the card. Everyone else will see the word under that number.</p>');
      } else if (stage === "clues" && guesser) {
        rows.push('<p class="jo-note">' + (view.can_repick
          ? "Nobody has written a clue yet, so you can still change the number on the card."
          : "The others are writing their clues. Keep your eyes off their screens.") + "</p>");
      } else if (stage === "compare" && agentJudge()) {
        rows.push('<p class="jo-note jo-agent-note">🤖 ' + (guesser
          ? "Keep your eyes closed while the Agent checks the clues."
          : "The Agent is checking the clues for same-word duplicates and rule breaks.") + "</p>");
      } else if (stage === "judge" && agentJudge()) {
        rows.push('<p class="jo-note jo-agent-note">🤖 The Agent is judging the answer <strong>'
          + escape((view.guess || {}).text || "") + "</strong>.</p>");
      } else if (stage === "compare" && can("vote")) {
        rows.push('<div class="jo-row"><p class="jo-note">Tap a clue to mark it for cancelling. Same words and rule-breaking clues must go.</p>'
          + '<button type="button" class="jo-btn" data-jo-confirm-votes="1">'
          + (pendingCancels.size ? "Confirm clues" : "Keep all clues") + "</button></div>");
      } else if (stage === "compare" && !guesser) {
        rows.push('<p class="jo-note">You have confirmed. Waiting for the other clue writers.</p>');
      } else if (stage === "compare") {
        rows.push('<p class="jo-note">Keep your eyes closed while the clue writers compare their clues.</p>');
      } else if (stage === "guess" && guesser) {
        rows.push('<div class="jo-row"><label class="jo-label" for="' + PREFIX + 'Guess">Your guess</label>'
          + '<input id="' + PREFIX + 'Guess" class="jo-input" type="text" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="The secret word" value="'
          + escape(drafts.guess) + '" /><button type="button" class="jo-btn" data-jo-guess="1">Guess</button>'
          + '<button type="button" class="jo-btn is-secondary" data-jo-pass="1">Pass</button></div>');
        rows.push('<p class="jo-note">One guess only. Passing loses this card only, a wrong guess also loses the next card.</p>');
      } else if (stage === "guess") {
        rows.push('<p class="jo-note">' + escape(nameOf(view.guesser)) + " is looking at the surviving clues.</p>");
      } else if (stage === "judge" && can("judge")) {
        rows.push('<div class="jo-row"><p class="jo-note">' + escape(nameOf(view.guesser)) + " answered <strong>"
          + escape((view.guess || {}).text || "") + "</strong>. Accept only the secret word or something that sounds the same.</p>"
          + '<button type="button" class="jo-btn" data-jo-judge="1">Accept</button>'
          + '<button type="button" class="jo-btn is-secondary" data-jo-judge="0">Reject</button></div>');
      } else if (stage === "judge") {
        rows.push('<p class="jo-note">The clue writers are voting on the answer.</p>');
      } else if (stage === "round_end") {
        rows.push('<p class="jo-note">This round is over. Confirm the result below to continue.</p>');
      } else if (stage === "final_review") {
        rows.push('<p class="jo-note">The game is finished. Confirm the final scores below.</p>');
      } else if (stage === "game_over") {
        rows.push('<p class="jo-note">Game over. Use Play Again in Room Control.</p>');
      }
      if (errorText) rows.push('<p class="jo-error" role="alert">' + escape(errorText) + "</p>");
      return rows.join("");
    }

    function agentNoteHtml(entry) {
      const notes = [];
      const compare = entry && entry.agent_compare;
      const judge = entry && entry.agent_judge;
      if (compare && compare.reason) notes.push("🤖 Clues: " + compare.reason);
      if (judge && judge.reason) notes.push("🤖 Answer " + (judge.accept ? "accepted" : "rejected") + ": " + judge.reason);
      if (!notes.length) return "";
      return '<div class="jo-agent-notes" data-jo-explain="agent">'
        + notes.map((note) => "<span>" + escape(note) + "</span>").join("") + "</div>";
    }

    function roundItem(entry) {
      const outcome = OUTCOMES[entry.outcome] || { icon: "", text: entry.outcome, cls: "" };
      const chips = (entry.clues || []).map((clue) => {
        const cancelled = !!clue.cancelled;
        const tip = cancelled ? reasonLabel(clue.reason) : "Kept";
        return '<span class="jo-chip ' + (cancelled ? "is-cancelled" : "is-kept") + '" data-jo-tip="' + escape(tip) + '">'
          + (cancelled ? "✕ " : "✓ ") + escape(clue.text) + " <em>" + escape(nameOf(clue.player_id)) + "</em></span>";
      }).join("");
      const guess = entry.guess
        ? 'Guess: <strong>' + escape(entry.guess) + "</strong>"
        : entry.outcome === "pass" ? "Passed" : "No guess";
      return '<div class="jo-round-item"><div class="jo-round-line"><span class="jo-round-num">#' + entry.round + "</span>"
        + "<span>" + escape(nameOf(entry.guesser)) + '</span><span>Word: <strong>' + escape(entry.target || "") + "</strong></span>"
        + "<span>" + guess + '</span><span class="jo-round-outcome">' + outcome.icon + " " + escape(outcome.text) + "</span>"
        + "<span>Score " + entry.score + '</span></div><div class="jo-chips">' + chips + "</div>"
        + agentNoteHtml(entry) + "</div>";
    }

    function resultEffect(entry) {
      if (entry.outcome === "correct") return "One card kept.";
      if (entry.outcome === "wrong") {
        if (entry.burned !== null && entry.burned !== undefined) return "This card and the next card from the deck are discarded.";
        if (entry.lost !== null && entry.lost !== undefined) return "This card is discarded and one kept card is lost.";
        return "This card is discarded.";
      }
      if (entry.outcome === "no_clues") return "Every clue was cancelled, so the card is discarded with no guess.";
      return "Passed, so only this card is discarded.";
    }

    function renderResult() {
      const totalPlayers = view.players.length;
      if (view.stage === "round_end" && view.round_result) {
        const entry = view.round_result;
        const outcome = OUTCOMES[entry.outcome] || { icon: "", text: entry.outcome, cls: "" };
        const guessLine = entry.guess ? "Guess: <strong>" + escape(entry.guess) + "</strong>" : "No guess";
        const ready = can("next_round")
          ? '<button type="button" class="jo-btn" data-jo-next="1">Next Round</button>'
          : '<span class="jo-note">Waiting for the table (' + view.ready.length + "/" + totalPlayers + ")</span>";
        return '<div class="jo-result ' + outcome.cls + '" data-jo-explain="result">'
          + '<div class="jo-result-head"><span class="jo-result-title">' + outcome.icon + " " + escape(outcome.text) + "</span>"
          + '<span class="jo-note">Round ' + entry.round + " · Score " + entry.score + " / " + view.card_count + "</span></div>"
          + '<div class="jo-result-lines"><span>Secret word: <strong>' + escape(entry.target || "") + "</strong></span>"
          + "<span>" + guessLine + "</span><span>" + escape(resultEffect(entry)) + "</span>"
          + agentNoteHtml(entry) + "</div>"
          + '<div class="jo-result-foot"><span class="jo-note">Every clue is now visible on the easels.</span>' + ready + "</div></div>";
      }
      if (view.stage === "final_review" || view.stage === "game_over") {
        const rating = (RATINGS[view.rating] || {}).en || "";
        const rounds = view.history.map(roundItem).join("");
        const footer = view.stage === "final_review"
          ? (can("confirm_end")
            ? '<button type="button" class="jo-btn" data-jo-confirm-end="1">Confirm final scores</button>'
            : '<span class="jo-note">Waiting for the table (' + view.ready.length + "/" + totalPlayers + ")</span>")
          : '<p class="jo-note">Game over. Use Play Again in Room Control.</p>';
        return '<div class="jo-final" data-jo-explain="final"><h3>Final scores</h3>'
          + '<div class="jo-final-head"><span class="jo-final-score">' + view.score + " / " + view.card_count + "</span>"
          + '<span class="jo-final-rating">' + escape(rating) + '</span></div>'
          + '<div class="jo-round-list">' + rounds + "</div>"
          + '<div class="jo-result-foot"><span class="jo-note">Every round, its clues and its result are listed above.</span>' + footer + "</div></div>";
      }
      return "";
    }

    function renderLog() {
      return view.history.length ? '<div class="jo-round-list">' + view.history.map(roundItem).join("") + "</div>" : "";
    }

    function updateExplanations() {
      const stage = view ? view.stage : "";
      const guesser = view ? isGuesser() : false;
      if (view && view.card_words) {
        explanations.card = {
          zh: "词卡。本回合的五个词按 1 到 5 编号，高亮的一行是猜词者选中的目标词，也就是其他人要提示的词。",
          en: "The word card. The five words are numbered 1 to 5 and the highlighted row is the secret word the guesser picked, which is the word everyone else is hinting at.",
        };
      } else if (guesser) {
        explanations.card = {
          zh: "词卡区。你是猜词者，看不到卡面，只能报一个 1 到 5 的数字。回合结束后才会揭晓五个词。",
          en: "The word card area. You are the guesser, so you cannot see the card and can only call a number from 1 to 5. The five words are revealed when the round ends.",
        };
      } else {
        explanations.card = {
          zh: "词卡区。猜词者选好数字后，这里会显示五个词并高亮目标词。",
          en: "The word card area. Once the guesser picks a number, the five words appear here with the secret word highlighted.",
        };
      }
      explanations.easel = {
        zh: "一块线索架，对应一位玩家的一条线索。亮出的文字是线索内容，划掉的是作废的线索，Hidden 表示还没到亮给你看的时候，Empty 表示这位玩家还没写。"
          + (agentJudge() ? "Agent 判定时不用点线索架，由 Agent 决定哪些作废。" : "比较线索时点它可以标记作废。"),
        en: "One clue easel holding a single clue from one player. A visible word is the clue, a struck word is a cancelled clue, Hidden means it is not revealed to you yet and Empty means that player has not written. "
          + (agentJudge() ? "With Agent judging you do not tap easels, because the Agent decides which clues are cancelled." : "During the comparison you can tap it to mark it for cancelling."),
      };
      const actionText = {
        pick: ["操作区。猜词者选号后，其他人在这里写线索。", "The action area. After the guesser picks a number, the other players write their clues here."],
        clues: ["操作区。写线索的输入框在这里，每人写一个词，3 到 4 人时写两个。", "The action area. Clue writers type their clue here, one word each, or two words each with 3 to 4 players."],
        compare: ["操作区。写线索的人检查线索并确认哪些作废。", "The action area. The clue writers check the clues and confirm which ones are cancelled."],
        guess: ["操作区。猜词者在这里写下唯一的一次答案或选择放弃。", "The action area. The guesser types their single answer here or chooses to pass."],
        judge: ["操作区。写线索的人在这里投票决定答案算不算对。", "The action area. The clue writers vote here on whether the answer counts."],
        round_end: ["操作区。本回合的操作已经结束，请看下面的结算面板。", "The action area. This round's actions are done, see the result panel below."],
        final_review: ["操作区。本局已经结束，请看下面的终局计分面板。", "The action area. The game is finished, see the final score panel below."],
        game_over: ["操作区。本局已经结束。", "The action area. The game is over."],
      }[stage] || ["操作区。", "The action area."];
      if (agentJudge() && stage === "compare") {
        explanations.action = {
          zh: "操作区。Agent 正在检查线索里有没有意思相同的词，并决定哪些作废。",
          en: "The action area. The Agent is checking the clues for same-word duplicates and deciding which ones are cancelled.",
        };
      } else if (agentJudge() && stage === "judge") {
        explanations.action = {
          zh: "操作区。Agent 正在判断猜词者的答案算不算对。",
          en: "The action area. The Agent is deciding whether the guesser's answer counts.",
        };
      } else {
        explanations.action = { zh: actionText[0], en: actionText[1] };
      }
    }

    function hintSection(title, body) {
      return '<section class="obg-help-section"><h3>' + escape(title) + "</h3>" + body + "</section>";
    }

    function hintContent(language) {
      const zh = language !== "en";
      const t = (zhText, enText) => (zh ? zhText : enText);
      const list = (items, ordered) => {
        const tag = ordered ? "ol" : "ul";
        return "<" + tag + ">" + items.map((item) =>
          "<li><strong>" + escape(item.title) + "</strong><br>" + escape(item.why) + "</li>").join("") + "</" + tag + ">";
      };
      if (!view) {
        return hintSection(t("现在可以做什么", "What you can do now"),
          "<p>" + escape(t("游戏还没开始。准备好之后在 Room Control 里点 Start。", "The game has not started yet. Ready up, then press Start in Room Control.")) + "</p>");
      }
      const guesser = isGuesser();
      const who = nameOf(view.guesser);
      const stage = view.stage;
      const totalClues = clueGiverCount() * view.clues_per_player;
      const surviving = view.easels.filter((easel) => easel.state === "shown" && !easel.cancelled).length;
      const rating = (RATINGS[view.rating] || {})[zh ? "zh" : "en"] || "";
      const standing = t("牌堆还剩 " + view.deck_left + " 张，目前得分 " + view.score + " / " + view.card_count + "。",
        view.deck_left + " cards left in the deck and the score is " + view.score + " / " + view.card_count + ".");
      let now = "";
      let priorities = [];
      const situation = [standing];

      if (stage === "pick") {
        if (guesser) {
          now = t("在词卡上点一个 1 到 5 的数字。", "Tap a number from 1 to 5 on the card.");
          priorities = [
            { title: t("现在就选", "Pick now"), why: t("其他人要看到你选的词才能写线索。", "The others need your word before they can write any clues.") },
            { title: t("选完还能改", "You can still change it"), why: t("只要还没有人写下线索，如果有人不认识这个词，你可以换一个数字。", "As long as nobody has written a clue yet, you can pick another number if someone does not know the word.") },
          ];
        } else {
          now = t("等 " + who + " 选数字。", "Wait for " + who + " to pick a number.");
          priorities = [
            { title: t("先看牌面", "Look at the card"), why: t("数字选出来后，高亮的那一行就是你要提示的词。", "Once the number is called, the highlighted row is the word you must hint at.") },
          ];
        }
      } else if (stage === "clues") {
        if (guesser) {
          now = view.can_repick
            ? t("你还可以改数字，也可以等其他人写线索。", "You can still change the number, or wait for the others to write their clues.")
            : t("等其他人写线索。", "Wait while the others write their clues.");
          priorities = [
            { title: t("别看别人的屏幕", "Keep your eyes off their screens"), why: t("猜词者只能靠亮出来的线索来猜。", "The guesser may only use the clues that are revealed.") },
          ];
        } else {
          now = t("给「" + (view.target || "") + "」写线索。", "Write your clue for \"" + (view.target || "") + "\".");
          priorities = [
            { title: t("先想最直接的词，再换一个角度", "Start with the obvious word, then step sideways"), why: t("这一回合一共有 " + totalClues + " 条线索，重复的会全部作废。", "There are " + totalClues + " clues this round and every duplicate gets cancelled.") },
            { title: t("只写一个词", "Write one word only"), why: t("句子、几个词、目标词本身或它的同音词都会被作废。", "Sentences, several words, the secret word itself and homophones all get cancelled.") },
            { title: t("线索要好懂", "Keep the clue understandable"), why: t("猜词者只有一次机会，太偏的线索会让他放弃。", "The guesser gets one try, and an obscure clue pushes them to pass.") },
          ];
          const last = view.history[view.history.length - 1];
          if (last) {
            const cancelled = (last.clues || []).filter((clue) => clue.cancelled).length;
            situation.push(t("上一回合有 " + cancelled + " 条线索被作废。", cancelled + " clues were cancelled last round."));
          }
        }
      } else if (stage === "compare") {
        if (guesser) {
          now = t("闭上眼睛，其他人正在比较线索。", "Eyes closed: the others are comparing the clues.");
          priorities = [
            { title: t("等线索亮出来", "Wait for the reveal"), why: t("被作废的线索不会给你看。", "Cancelled clues are never shown to you.") },
          ];
        } else if (agentJudge()) {
          now = t("等 Agent 检查线索，不用点任何东西。", "Wait while the Agent checks the clues. There is nothing to tap.");
          priorities = [
            { title: t("准备下一回合", "Get ready for the next round"), why: t("Agent 判定后，留下的线索才会给猜词者看。", "Only the clues the Agent keeps are shown to the guesser.") },
          ];
        } else if (view.legal_actions.includes("vote")) {
          now = t("逐条检查线索，点线索架标记作废，然后确认。", "Check each clue, tap an easel to mark it for cancelling, then confirm.");
          priorities = [
            { title: t("作废相同的词", "Cancel clues that are the same word"), why: t("同词族、单复数、明显错拼都算相同，相关线索全部作废。", "Same word family, plurals and obvious misspellings all count, and every matching clue is cancelled.") },
            { title: t("作废违规的线索", "Cancel clues that break a rule"), why: t("翻译、同音词、自造词和包含目标词的线索不能保留。", "Translations, homophones, invented words and clues containing the secret word cannot stay.") },
            { title: t("别因为线索冷门就作废", "Do not cancel a clue just because it is unusual"), why: t("只要它是一个合法的词，就留给猜词者判断。", "If it is a legal single word, leave it for the guesser to judge.") },
          ];
        } else {
          now = t("你已经确认，等其他人确认。", "You have confirmed. Wait for the others.");
        }
      } else if (stage === "guess") {
        if (guesser) {
          now = t("你有 " + surviving + " 条线索。写下一个答案，或者放弃。", "You have " + surviving + " clues. Type one answer, or pass.");
          priorities = [
            { title: t("找所有线索的共同点", "Find what the clues have in common"), why: t("留下的线索都指向同一个词。", "Every surviving clue points at the same word.") },
            { title: t("没把握就放弃", "Pass if you are unsure"), why: view.deck_left > 0
              ? t("放弃只丢这一张卡，猜错还要再丢牌堆顶的一张。", "Passing loses only this card, while a wrong guess also burns the top card of the deck.")
              : t("牌堆已经空了，猜错会从已经得到的卡里退回一张。", "The deck is empty, so a wrong guess also loses a card you already kept.") },
          ];
        } else {
          now = t("等 " + who + " 猜词。", "Wait for " + who + " to guess.");
          priorities = [
            { title: t("不能补充提示", "No extra hints"), why: t("猜词者只能根据亮出的线索猜一次。", "The guesser may only use the revealed clues and gets one try.") },
          ];
        }
      } else if (stage === "judge") {
        const answer = (view.guess || {}).text || "";
        if (agentJudge()) {
          now = t("等 Agent 判定答案「" + answer + "」算不算对。", "Wait while the Agent decides whether \"" + answer + "\" counts.");
        } else if (guesser) {
          now = t("等其他人判定你的答案。", "Wait while the others judge your answer.");
        } else if (view.legal_actions.includes("judge")) {
          now = t(who + " 的答案是「" + answer + "」。判断它算不算对。", who + " answered \"" + answer + "\". Decide whether it counts.");
          priorities = [
            { title: t("只有目标词或同音才算对", "Accept only the secret word or a homophone"), why: t("意思相近不算对，判错还要再丢一张卡。", "A similar meaning does not count, and a wrong answer costs another card.") },
          ];
        } else {
          now = t("你已经投票，等其他人投票。", "You have voted. Wait for the others.");
        }
      } else if (stage === "round_end") {
        const entry = view.round_result || {};
        now = view.legal_actions.includes("next_round")
          ? t("看一遍结果，然后点 Next Round。", "Read the result, then press Next Round.")
          : t("等其他人确认结果。", "Wait for the others to confirm the result.");
        situation.push(entry.outcome === "correct"
          ? t("这一回合猜对了，全队多得 1 张卡。", "Correct this round, so the team keeps one more card.")
          : entry.outcome === "wrong"
            ? t("这一回合猜错了，除了当前卡还多丢了一张。", "Wrong guess this round, so one extra card was lost.")
            : t("这一回合没有猜，只丢了当前卡。", "No guess this round, so only the current card was lost."));
        priorities = [
          { title: t("看看哪些线索被作废了", "Look at which clues were cancelled"), why: t("知道哪些词撞车，下一回合可以避开。", "Knowing which words collided helps you avoid them next round.") },
        ];
      } else if (stage === "final_review") {
        now = view.legal_actions.includes("confirm_end")
          ? t("看完成绩明细，点 Confirm final scores。", "Read the score breakdown, then press Confirm final scores.")
          : t("等其他人确认最终成绩。", "Wait for the others to confirm the final scores.");
        situation.push(t("总分 " + view.score + " / " + view.card_count + "，等级是「" + rating + "」。", "Final score " + view.score + " / " + view.card_count + ", rated " + rating + "."));
        priorities = [
          { title: t("确认后才能再来一局", "Confirm to unlock Play Again"), why: t("全员确认后可以在 Room Control 里点 Play Again。", "Once everyone confirms, use Play Again in Room Control.") },
        ];
      } else if (stage === "game_over") {
        now = t("本局结束。可以在 Room Control 里点 Play Again。", "The game is over. Use Play Again in Room Control.");
        situation.push(t("总分 " + view.score + " / " + view.card_count + "，等级是「" + rating + "」。", "Final score " + view.score + " / " + view.card_count + ", rated " + rating + "."));
      }

      const blocks = [hintSection(t("现在可以做什么", "What you can do now"), "<p>" + escape(now) + "</p>")];
      blocks.push(hintSection(t("当前局势", "Where you stand"),
        "<ul>" + situation.map((item) => "<li>" + escape(item) + "</li>").join("") + "</ul>"));
      if (priorities.length) {
        blocks.push(hintSection(t("优先级和理由", "Priorities and why"), list(priorities, true)));
      }
      return blocks.join("");
    }

    function render() {
      if (!view) return;
      const focus = captureFocus();
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Round").textContent = "ROUND " + view.round + " · SCORE " + view.score + " / " + view.card_count;
      byId("State").textContent = statusText();
      byId("Track").innerHTML = renderTrack();
      byId("Card").innerHTML = renderCard();
      byId("Easels").innerHTML = renderEasels();
      byId("Action").innerHTML = renderAction();
      byId("Result").innerHTML = renderResult();
      byId("LogBody").innerHTML = renderLog();
      const finished = view.stage === "final_review" || view.stage === "game_over";
      byId("Board").classList.toggle("hidden", finished);
      byId("Log").classList.toggle("hidden", finished || !view.history.length);
      updateExplanations();
      explain.refresh();
      hintWidget.refresh();
      document.body.classList.toggle("just-one-needs-action", needsAction());
      restoreFocus(focus);
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const next = data.view;
      const key = data.room_id + ":" + next.round + ":" + next.stage;
      if (pendingKey !== key) {
        pendingCancels.clear();
        pendingKey = key;
      }
      if (!next.legal_actions.includes("vote")) {
        pendingCancels.clear();
        (next.my_votes || []).forEach((id) => pendingCancels.add(id));
      }
      if (!view || view.round !== next.round) {
        drafts.clue = ["", ""];
        drafts.guess = "";
      }
      activeRoom = data.room_id;
      view = next;
      busy = false;
      errorText = "";
      clearTimeout(requestTimer);
      hideTip();
      render();
    }

    function selectedJudgeMode() {
      return judgeModeValue({ judge_mode: (document.getElementById("justOneJudgeSelect") || {}).value });
    }

    // The judge hint doubles as the Agent readiness line for the lobby: it says
    // whether the room's Agent is on, configured, or still waiting on settings.
    function renderJudgeHint(room) {
      const hint = document.getElementById("justOneJudgeHint");
      const settings = document.getElementById("justOneJudgeSettingsBtn");
      if (!hint || !settings) return;
      const mode = selectedJudgeMode();
      const agent = room && room.agent ? room.agent : null;
      const lobby = !!room && room.status === "lobby";
      let text = mode === "agent"
        ? "The Agent cancels same-word clues and judges close answers, with a one-line reason."
        : "Clue writers vote on same-word clues and close answers.";
      let showSettings = false;
      let ready = false;
      if (mode === "agent" && lobby) {
        const local = Boolean(window.obgRoomAgent && window.obgRoomAgent.hasLocalConfig && window.obgRoomAgent.hasLocalConfig());
        if (agent && agent.enabled && agent.configured) {
          text += " Agent ready ✓";
          ready = true;
        } else if (!local) {
          text = "Save Agent settings in Settings → Agent first.";
          showSettings = true;
        } else if (!(agent && agent.enabled)) {
          text = agentEnableError || (agentEnablePending
            ? "Turning on the room's Agent…"
            : "The room's Agent must be turned on before the game starts.");
        } else {
          text = "Sending Agent settings to the room…";
        }
      }
      hint.textContent = text;
      hint.classList.toggle("is-ready", ready);
      settings.hidden = !showSettings;
    }

    // The judge select drives the room's Agent switch both ways: picking Agent
    // judging turns it on, picking player voting turns it off.
    function syncJudgeAgent() {
      const api = window.obgRoomAgent;
      const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
      const agent = room && room.agent ? room.agent : null;
      agentEnableError = "";
      if (!room || room.status !== "lobby" || !api || typeof api.setEnabled !== "function") {
        renderJudgeHint(room);
        return;
      }
      const wantsAgent = selectedJudgeMode() === "agent";
      if (Boolean(agent && agent.enabled) === wantsAgent || agentEnablePending) {
        renderJudgeHint(room);
        return;
      }
      agentEnablePending = true;
      renderJudgeHint(room);
      api.setEnabled(wantsAgent).then((response) => {
        agentEnablePending = false;
        agentEnableError = response && response.ok
          ? ""
          : ((response && response.message) || (wantsAgent ? "Could not turn on the Agent." : "Could not turn off the Agent."));
        renderJudgeHint(typeof currentRoomState === "undefined" ? null : currentRoomState);
      });
    }

    function syncRoomConfig(room) {
      const checkbox = document.getElementById("justOneShortGame");
      const judgeSelect = document.getElementById("justOneJudgeSelect");
      if (!room || room.game_type !== GAME_ID || !checkbox) return;
      const lobby = room.status === "lobby";
      const config = room.game_config || {};
      const value = !!config.short_game;
      if (configRoom !== room.room_id) {
        configRoom = room.room_id;
        judgeTouched = false;
      }
      // In the lobby the judge mode is the room's Agent switch, so every player
      // sees the same choice. While a player's own choice is still being applied
      // the room state has not caught up and must not overwrite the select.
      const judgeValue = lobby ? (room.agent && room.agent.enabled ? "agent" : "vote") : judgeModeValue(config);
      const signature = JSON.stringify([room.room_id, value, judgeValue]);
      if (configSignature !== signature) {
        checkbox.checked = value;
        if (judgeSelect && !judgeTouched) judgeSelect.value = judgeValue;
        configSignature = signature;
      }
      if (judgeSelect && judgeSelect.value === judgeValue) judgeTouched = false;
      const locked = !lobby;
      checkbox.disabled = locked;
      if (judgeSelect) judgeSelect.disabled = locked;
      renderJudgeHint(room);
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        busy = false;
        errorText = "";
        pendingKey = null;
        pendingCancels.clear();
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
        document.body.classList.remove("just-one-needs-action");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
      syncRoomConfig(room);
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true;
    });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; press = null; return; }
      press = null;
      const pick = event.target.closest("[data-jo-pick]");
      if (pick && !pick.disabled) { send({ type: "pick", number: Number(pick.dataset.joPick) }); return; }
      const write = event.target.closest("[data-jo-write]");
      if (write && !write.disabled) { submitClue(Number(write.dataset.joWrite)); return; }
      const vote = event.target.closest("[data-jo-vote]");
      if (vote && !vote.disabled) { toggleCancel(Number(vote.dataset.joVote)); return; }
      const confirmVotes = event.target.closest("[data-jo-confirm-votes]");
      if (confirmVotes && !confirmVotes.disabled) { send({ type: "vote", cancels: Array.from(pendingCancels) }); return; }
      const guess = event.target.closest("[data-jo-guess]");
      if (guess && !guess.disabled) { submitGuess(); return; }
      const pass = event.target.closest("[data-jo-pass]");
      if (pass && !pass.disabled) { send({ type: "pass" }); return; }
      const judge = event.target.closest("[data-jo-judge]");
      if (judge && !judge.disabled) { send({ type: "judge", accept: judge.dataset.joJudge === "1" }); return; }
      const next = event.target.closest("[data-jo-next]");
      if (next && !next.disabled) { send({ type: "next_round" }); return; }
      const end = event.target.closest("[data-jo-confirm-end]");
      if (end && !end.disabled) { send({ type: "confirm_end" }); return; }
      const tip = event.target.closest("[data-jo-tip]");
      if (tip && !tip.closest("button")) { showTip(tip); return; }
      if (pendingCancels.size && !event.target.closest("button, input, label, summary, details")) {
        pendingCancels.clear();
        render();
      }
    });
    panel.addEventListener("input", (event) => {
      const node = event.target;
      if (node.id === PREFIX + "Guess") drafts.guess = node.value;
      else if (node.id.startsWith(PREFIX + "Clue")) drafts.clue[Number(node.id.slice((PREFIX + "Clue").length)) || 0] = node.value;
      errorText = "";
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      const node = event.target;
      if (node.id === PREFIX + "Guess") { event.preventDefault(); submitGuess(); }
      else if (node.id.startsWith(PREFIX + "Clue")) {
        event.preventDefault();
        submitClue(Number(node.id.slice((PREFIX + "Clue").length)) || 0);
      }
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-jo-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-jo-tip]")) hideTip(); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (pendingCancels.size) { pendingCancels.clear(); render(); }
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showJustOneHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        help.close();
        explain.exit();
        hideTip();
        hintWidget.close();
        document.body.classList.remove("just-one-needs-action");
      }
    };
    document.addEventListener("change", (event) => {
      if (!event.target || event.target.id !== PREFIX + "JudgeSelect") return;
      judgeTouched = true;
      if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
      syncJudgeAgent();
    });
    document.addEventListener("click", (event) => {
      const target = event.target && event.target.closest ? event.target.closest("#" + PREFIX + "JudgeSettingsBtn") : null;
      if (target && window.obgRoomAgent && window.obgRoomAgent.openSettings) window.obgRoomAgent.openSettings();
    });
    window.getJustOneConfig = () => ({
      short_game: !!(document.getElementById("justOneShortGame") || {}).checked,
      judge_mode: selectedJudgeMode(),
    });
    window.obgOnAgentSettingsChanged = () => {
      const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
      if (!room || room.game_type !== GAME_ID) return;
      if (selectedJudgeMode() === "agent") syncJudgeAgent();
      else renderJudgeHint(room);
    };
    window.updateJustOneConfigUI = () => {
      const box = document.getElementById("justOneConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };
    window.renderJustOneGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", (payload) => {
      if (!busy) return;
      busy = false;
      clearTimeout(requestTimer);
      errorText = (payload && payload.message) || "That did not work.";
      render();
    });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    window.updateJustOneConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
