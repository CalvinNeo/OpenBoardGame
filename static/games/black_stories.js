(function () {
  "use strict";

  const GAME_ID = "black_stories";
  const EXPLAIN_ATTR = "data-bs-explain";
  const MAX_QUESTION = 120;
  const MAX_SOLUTION = 240;
  const MOBILE_QUERY = "(max-width: 720px)";
  const COLLAPSED_LOG_ITEMS = 5;

  const COLORS = ["#0f766e", "#b45309", "#1d4ed8", "#b91c1c", "#7c3aed", "#0369a1", "#be185d", "#4d7c0f"];
  const SHAPES = [
    '<circle cx="12" cy="12" r="9"/>',
    '<rect x="4" y="4" width="16" height="16" rx="2"/>',
    '<path d="M12 3 22 20H2z"/>',
    '<path d="M12 2 22 12 12 22 2 12z"/>',
    '<path d="M12 2 20.7 7v10L12 22 3.3 17V7z"/>',
    '<path d="m12 2 2.9 6.6 7.1.7-5.4 4.8 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.3l7.1-.7z"/>',
    '<rect x="4" y="4" width="16" height="16" rx="8"/>',
    '<rect x="3" y="6" width="18" height="12" rx="2"/>'
  ];

  const VERDICTS = {
    yes: { icon: "✅", zh: "是", en: "Yes", cls: "bs-badge-yes", key: "verdict-yes" },
    no: { icon: "❌", zh: "否", en: "No", cls: "bs-badge-no", key: "verdict-no" },
    partly: { icon: "🟨", zh: "部分是", en: "Partly", cls: "bs-badge-partly", key: "verdict-partly" },
    irrelevant: { icon: "⚪", zh: "无关", en: "Irrelevant", cls: "bs-badge-irrelevant", key: "verdict-irrelevant" },
    correct: { icon: "🎉", zh: "还原成功", en: "Solved", cls: "bs-badge-correct", key: "verdict-correct" },
    close: { icon: "🟨", zh: "很接近", en: "Close", cls: "bs-badge-close", key: "verdict-close" },
    wrong: { icon: "❌", zh: "不对", en: "Wrong", cls: "bs-badge-wrong", key: "verdict-wrong" },
    hint: { icon: "🔔", zh: "提示", en: "Hint", cls: "bs-badge-hint", key: "verdict-hint" },
    pending: { icon: "⏳", zh: "等待讲述人", en: "Waiting", cls: "bs-badge-pending", key: "verdict-pending" },
    cancelled: { icon: "—", zh: "本题已结束", en: "Story ended", cls: "bs-badge-pending", key: "verdict-pending" }
  };

  const KINDS = {
    question: { icon: "❓", zh: "提问", en: "Question" },
    solution: { icon: "🎯", zh: "还原", en: "Solution" },
    hint: { icon: "🔔", zh: "求提示", en: "Hint request" }
  };

  const DIFFICULTY_TEXT = {
    easy: { zh: "清汤 · 入门", en: "Easy" },
    medium: { zh: "中等", en: "Medium" },
    hard: { zh: "红汤 · 烧脑", en: "Hard" }
  };

  const explanations = {
    "round": { zh: "第几题和总题数。每题都是一则独立的汤面。", en: "Which story you are on and how many stories the game lasts. Each story is an independent puzzle." },
    "difficulty": { zh: "本题难度：清汤(入门)、中等、红汤(烧脑)。", en: "This story's difficulty: Easy, Medium or Hard." },
    "storyteller": { zh: "讲述人(🤖)是房间的 Agent。它持有汤底并负责回答和判定。", en: "The storyteller (🤖) is the room's Agent. It holds the solution and judges every answer." },
    "status": { zh: "当前阶段和下一步该做什么。", en: "Shows the current phase and what to do next." },
    "surface": { zh: "汤面：所有人都能看到的谜面。里面每个反常细节都可能有用。", en: "The surface: the puzzle everyone can see. Every odd detail can matter." },
    "composer": { zh: "在这里提问、还原汤底、求提示或放弃本题。", en: "Ask questions, submit a reconstruction, request a hint or give up from here." },
    "mode-question": { zh: "提问(❓)：把输入框里的内容作为是非题交给讲述人。只能问能用是或否回答的问题，最多 120 字。", en: "Ask (❓): sends the text as a yes or no question to the storyteller. Questions are up to 120 characters." },
    "mode-solution": { zh: "还原汤底(🎯)：把输入框里的内容作为完整还原交给讲述人。最多 240 字。只有判「不对」才扣次数，每题最多判错 3 次。", en: "Solve (🎯): sends the text as a full reconstruction to the storyteller. Up to 240 characters. Only a Wrong verdict uses up an attempt, three per story." },
    "input": { zh: "输入框：Ask 和 Solve 两个按钮共用同一份文字。提问最多 120 字，还原最多 240 字。Ctrl+Enter 等同于点 Ask。", en: "Input box: Ask and Solve share this text. Questions are up to 120 characters, reconstructions up to 240. Ctrl+Enter presses Ask." },
    "send": { zh: "把输入框里的内容交给讲述人。回答出来前不能再发第二条。", en: "Sends the text to the storyteller. You cannot send another item until it is answered." },
    "ask-hint": { zh: "提示线索(🔔)：请讲述人指一个方向，不直接说答案。次数有限。", en: "Hint (🔔): ask the storyteller for a nudge, not the answer. Limited per story." },
    "give-up": { zh: "放弃本题(🏳️)：所有玩家都同意后直接揭晓汤底，不加分。", en: "Give up (🏳️): once every player agrees, the solution is revealed with no solve bonus." },
    "solve-history": { zh: "你之前提交过的还原。判定新还原时，Agent 会把本题你所有还原合并起来看，所以只需要补上新的想法，不用重打一遍。", en: "Your earlier reconstructions. The Agent judges them together with the new one, so you only need to add what is new." },
    "log": { zh: "问答记录：所有人的提问、还原和提示都在这里公开。", en: "Q and A log: every question, reconstruction and hint is public here." },
    "filter-clues": { zh: "只看有效线索：回答为是、部分是、很接近、还原成功或提示的条目。", en: "Clues only: entries answered Yes, Partly, Close, Solved or with a hint." },
    "verdict-yes": { zh: "是(✅)：按汤底，这个说法成立。提问者得 1 分。", en: "Yes (✅): the statement holds in the solution. The asker scores 1 point." },
    "verdict-no": { zh: "否(❌)：按汤底，这个说法不成立。", en: "No (❌): the statement does not hold in the solution." },
    "verdict-partly": { zh: "部分是(🟨)：只有一部分成立，或问题有几层意思。提问者得 1 分。", en: "Partly (🟨): only part of it holds, or the question has several meanings. The asker scores 1 point." },
    "verdict-irrelevant": { zh: "无关(⚪)：这件事和汤底的关键因果无关。", en: "Irrelevant (⚪): this has no bearing on the solution." },
    "verdict-correct": { zh: "还原成功(🎉)：说中了汤底的核心因果，得 5 分，本题结束。", en: "Solved (🎉): the reconstruction hits the core of the solution, scores 5 points and ends the story." },
    "verdict-close": { zh: "很接近(🟨)：方向对了，但核心反转还没说中。不扣还原次数。", en: "Close (🟨): the direction is right but the core twist is not. It does not use up an attempt." },
    "verdict-wrong": { zh: "不对(❌)：方向错了。", en: "Wrong (❌): that is not the solution." },
    "verdict-hint": { zh: "提示(🔔)：讲述人给的方向性提示。", en: "Hint (🔔): a nudge from the storyteller." },
    "verdict-pending": { zh: "等待讲述人回答，或本题已结束而未回答。", en: "Waiting for the storyteller, or the story ended before it was answered." },
    "players": { zh: "所有玩家的颜色形状标记、名字和总分。等待(⏳)、已确认(✓)、已放弃(🏳️)。", en: "Every player's colour-and-shape marker, name and total score. Waiting (⏳), confirmed (✓), gave up (🏳️)." },
    "result-banner": { zh: "本题结果：谁还原成功，或者本题未解出。", en: "This story's result: who solved it, or that nobody did." },
    "bottom": { zh: "汤底：本题的完整真相，揭晓后所有人可见。", en: "The solution: the full truth of this story, visible to everyone after the reveal." },
    "story-points": { zh: "本题每个人的得分。有效提问每次 1 分，还原成功 5 分。", en: "Points each player earned in this story. 1 per useful question and 5 for the solve." },
    "next-story": { zh: "进入下一题。所有玩家都确认后才会继续。", en: "Go to the next story. The game waits until every player has confirmed." },
    "final-banner": { zh: "终局结果：总分最高的玩家获胜。", en: "Final result: the highest total score wins." },
    "final-table": { zh: "终局计分表：每位玩家每题得分和总分。", en: "Final table: each player's points per story and the total." },
    "final-history": { zh: "全部题目的汤面和汤底回顾。", en: "Every story's surface and solution for review." },
    "confirm-end": { zh: "确认终局结果。所有玩家确认后才能 Play Again。", en: "Confirm the final result. Play Again unlocks once everyone has confirmed." },
    "play-again": { zh: "用同一批玩家重新开一局，题目会重新抽取。", en: "Start a new game with the same players and a freshly drawn set of stories." }
  };

  const BLACK_STORIES_HELP = {
    gameId: GAME_ID,
    title: { zh: "海龟汤 Black Stories", en: "Black Stories" },
    basic: {
      win: {
        zh: "靠提问和推理还原汤底。谁的还原被讲述人判为正确，谁拿到 5 分。",
        en: "Score by reconstructing the hidden solution. A correct reconstruction earns 5 points."
      },
      turn: {
        zh: "任何时候都可以在输入框里写一个能用是或否回答的问题点 Ask，也可以写一段完整还原点 Solve，或者向讲述人要一条提示。",
        en: "At any time type one yes or no question and press Ask, type a full reconstruction and press Solve, or request a hint from the storyteller."
      },
      key: {
        zh: "汤面里的每个反常细节都有用。先问身份、关系、时间和物品，再把它们串成因果。",
        en: "Every odd detail in the surface matters. Ask about identity, relationships, timing and objects, then connect the answers."
      }
    },
    sections: [
      {
        label: { zh: "怎么玩", en: "How to play" },
        html: {
          zh: "<p>讲述人(🤖)由房间的 Agent 担任。它持有汤底，所有玩家只看到同一段汤面。</p>"
            + "<p>提问时只能问能用是或否回答的问题。讲述人会回答是(✅)、否(❌)、部分是(🟨)或无关(⚪)。</p>"
            + "<p>全部问答对所有人公开，大家可以一起接力推理。</p>"
            + "<p>输入框由 Ask 和 Solve 两个按钮共用。平时写一个是非题点 Ask，想通了就用一两句话把身份、动机、手法和因果说清楚再点 Solve。</p>"
            + "<p>卡住时可以点提示线索(🔔)，讲述人只指方向，不给答案。每题次数有限。</p>"
            + "<p>放弃本题(🏳️)需要所有玩家都同意，同意后直接揭晓汤底，不加分。</p>",
          en: "<p>The storyteller (🤖) is the room's Agent. It holds the solution while every player sees only the same surface.</p>"
            + "<p>Ask only questions that can be answered with yes or no. The storyteller answers Yes (✅), No (❌), Partly (🟨) or Irrelevant (⚪).</p>"
            + "<p>Every question and answer is public, so the whole table can reason together.</p>"
            + "<p>Ask and Solve share one input box. Type a yes or no question and press Ask, or when the truth clicks state the identity, motive, method and cause in a sentence or two and press Solve.</p>"
            + "<p>If you are stuck, ask for a hint (🔔). The storyteller only points a direction and the number of hints per story is limited.</p>"
            + "<p>Giving up (🏳️) needs every player's agreement. It reveals the solution and awards no solve bonus.</p>"
        }
      },
      {
        label: { zh: "讲述人与判定", en: "Storyteller and verdicts" },
        html: {
          zh: "<p>讲述人只回答你问到的内容，不会主动多说，同一件事前后回答也保持一致。</p>"
            + "<p>还原汤底有三种判定：还原成功(🎉)、很接近(🟨)、不对(❌)。很接近表示方向对了但还没说中核心反转，不扣次数。</p>"
            + "<p>判定还原时，Agent 会把你本题之前的所有还原和这次的内容合并起来看，所以你只需要写新的想法，不用把之前的话重打一遍。</p>"
            + "<p>汤底在本题结束后才发给所有人，结束前任何玩家的浏览器里都没有汤底。</p>"
            + "<p>注意：汤底会发送给提供 Agent 设置的玩家所配置的模型接口，开局前请确认你信任该接口。</p>",
          en: "<p>The storyteller answers only what you asked and stays consistent about the same fact.</p>"
            + "<p>A reconstruction is judged Solved (🎉), Close (🟨) or Wrong (❌). Close means the direction is right but the core twist is not, and it uses up no attempt.</p>"
            + "<p>When judging a reconstruction the Agent reads all your earlier attempts in this story together with the new one, so you only need to add what is new.</p>"
            + "<p>The solution is sent to every player only after the story ends. No browser sees it before then.</p>"
            + "<p>Note: the solution is sent to the model endpoint configured by the player who supplied the Agent settings. Make sure you trust that endpoint before starting.</p>"
        }
      },
      {
        label: { zh: "计分与流程", en: "Scoring and flow" },
        html: {
          zh: "<p>提问被判为是或部分是，每次得 1 分。还原成功得 5 分，很接近或不对不加分。</p>"
            + "<p>只有判不对才扣还原次数，每题最多判错 3 次，最多提交 6 次。很接近不扣次数。</p>"
            + "<p>每题结束后所有人点 Next Story 才进入下一题。最后一题结束后核对总分并确认，才能 Play Again。</p>"
            + "<p>机器人只会按内置示例问题提问，不会替你还原汤底。</p>",
          en: "<p>Each question answered Yes or Partly earns 1 point. A correct reconstruction earns 5 points and Close or Wrong earns nothing.</p>"
            + "<p>Only a Wrong verdict uses up a solve attempt: three per story, with at most six submissions. Close never counts.</p>"
            + "<p>After each story everyone presses Next Story before the next one begins. After the last story, confirm the final scores to unlock Play Again.</p>"
            + "<p>Bots only ask the built-in sample questions and never reconstruct the solution for you.</p>"
        }
      }
    ]
  };

  let panel = null;
  let view = null;
  let helpWidget = null;
  let hintWidget = null;
  let explain = null;
  let logFilter = "all";
  let logExpanded = false;
  let tipTimer = null;
  let lastLogSignature = "";
  let pendingDraft = null;
  let draftTimer = null;
  let configSignature = "";
  let agentSyncKey = "";
  let agentSyncPending = false;

  function byId(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function lang() {
    return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
  }

  function t(zh, en) {
    return lang() === "en" ? en : zh;
  }

  function isMobile() {
    return typeof window.matchMedia === "function" && window.matchMedia(MOBILE_QUERY).matches;
  }

  function send(action) {
    if (typeof sendAction === "function") sendAction(action);
    else if (typeof socket !== "undefined") socket.emit("game:action", { action: action });
  }

  function legal(name) {
    return Boolean(view && view.legal_actions && view.legal_actions.indexOf(name) !== -1);
  }

  function markerSvg(index) {
    const color = COLORS[index % COLORS.length];
    const shape = SHAPES[index % SHAPES.length];
    return '<svg class="bs-marker" viewBox="0 0 24 24" aria-hidden="true" fill="' + color + '">' + shape + "</svg>";
  }

  function playerIndex(playerId) {
    const players = (view && view.players) || [];
    for (let index = 0; index < players.length; index += 1) {
      if (players[index].player_id === playerId) return index;
    }
    return -1;
  }

  function nameOf(playerId) {
    const index = playerIndex(playerId);
    if (index >= 0) return view.players[index].name;
    return playerId || "";
  }

  function tipText(key) {
    const entry = explanations[key];
    return entry ? t(entry.zh, entry.en) : "";
  }

  /* ---- tooltip ---- */

  function hideTip() {
    const tip = byId("bsTooltip");
    if (tip) tip.classList.add("hidden");
    if (tipTimer) {
      clearTimeout(tipTimer);
      tipTimer = null;
    }
  }

  function showTip(node) {
    const tip = byId("bsTooltip");
    const text = node && node.getAttribute ? node.getAttribute("data-bs-tip") : "";
    if (!tip || !text) return;
    tip.textContent = text;
    tip.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));
    let top = rect.top - tipRect.height - 8;
    if (top < 8) top = rect.bottom + 8;
    tip.style.left = left + "px";
    tip.style.top = top + "px";
    if (tipTimer) clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 3000);
  }

  function tipTarget(event) {
    const node = event.target instanceof Element ? event.target.closest("[data-bs-tip]") : null;
    return node && panel && panel.contains(node) ? node : null;
  }

  /* ---- rendering ---- */

  function statusText() {
    if (!view) return "";
    const pending = view.pending_item;
    if (view.status_code === "game_over") {
      return t("本局结束，确认后可以再来一局。", "Game over. Confirm to play again.");
    }
    if (view.status_code === "final_review") {
      return t("核对最终得分后确认。", "Check the final scores, then confirm.");
    }
    if (view.status_code === "reveal") {
      return t("本题已揭晓。", "This story has been revealed.");
    }
    if (pending) {
      const who = pending.player_name || "";
      return t("🤖 讲述人正在回答 " + who + "…", "🤖 Storyteller is answering " + who + "...");
    }
    return t("提问、还原汤底，或求一条提示。", "Ask a question, try the solution, or request a hint.");
  }

  function renderRibbon() {
    const round = byId("bsRoundChip");
    const difficulty = byId("bsDifficultyChip");
    const status = byId("bsStatus");
    if (!view) {
      if (round) round.textContent = "Story -";
      if (difficulty) difficulty.textContent = "";
      if (status) status.textContent = "";
      return;
    }
    if (round) {
      round.textContent = t("第 " + view.round + "/" + view.total_rounds + " 题", "Story " + view.round + "/" + view.total_rounds);
      round.setAttribute("data-bs-tip", tipText("round"));
    }
    if (difficulty) {
      const info = DIFFICULTY_TEXT[view.story && view.story.difficulty] || { zh: "", en: "" };
      difficulty.textContent = t(info.zh, info.en);
      difficulty.setAttribute("data-bs-tip", tipText("difficulty"));
    }
    if (status) status.textContent = statusText();
  }

  function renderSurface() {
    const story = (view && view.story) || null;
    const title = byId("bsStoryTitle");
    const text = byId("bsSurfaceText");
    const tags = byId("bsStoryTags");
    if (!story) return;
    if (title) title.textContent = story.title || "";
    if (text) text.textContent = story.surface || "";
    if (tags) {
      tags.innerHTML = (story.tags || []).map(function (tag) {
        return "<span>" + esc(tag) + "</span>";
      }).join("");
    }
  }

  function filteredItems() {
    const items = ((view && view.story && view.story.log) || []).slice();
    if (logFilter !== "clues") return items;
    return items.filter(function (item) {
      if (item.status !== "answered") return false;
      return ["yes", "partly", "close", "correct", "hint"].indexOf(item.verdict) !== -1;
    });
  }

  function logItemHtml(item) {
    const index = playerIndex(item.player_id);
    const marker = index >= 0 ? markerSvg(index) : "";
    const kind = KINDS[item.kind] || KINDS.question;
    const verdictKey = item.status === "answered" ? item.verdict : (item.status === "cancelled" ? "cancelled" : "pending");
    const verdict = VERDICTS[verdictKey] || VERDICTS.pending;
    const clue = item.status === "answered" && (item.verdict === "yes" || item.verdict === "partly");
    const body = item.kind === "hint"
      ? t("（请求一条提示线索）", "(requested a hint)")
      : item.text;
    return [
      '<article class="bs-item' + (clue ? " is-clue" : "") + '" data-item-id="' + esc(item.id) + '">',
        '<div class="bs-item-head">',
          '<span class="bs-item-who">' + marker + "<span>" + esc(item.player_name) + "</span></span>",
          '<span class="bs-item-kind">' + kind.icon + " " + esc(t(kind.zh, kind.en)) + "</span>",
          '<span class="bs-badge ' + verdict.cls + '" ' + EXPLAIN_ATTR + '="' + verdict.key + '" data-bs-tip="' + esc(tipText(verdict.key)) + '">' + verdict.icon + " " + esc(t(verdict.zh, verdict.en)) + "</span>",
          item.points ? '<span class="bs-points">+' + esc(item.points) + "</span>" : "",
        "</div>",
        '<p class="bs-item-text">' + esc(body) + "</p>",
        item.reply && item.kind !== "solution" ? '<p class="bs-item-reply">' + esc(item.reply) + "</p>" : "",
      "</article>"
    ].join("");
  }

  function renderLog() {
    const logEl = byId("bsLog");
    const moreBtn = byId("bsLogMore");
    const countEl = byId("bsLogCount");
    if (!logEl || !view || !view.story) return;
    const all = filteredItems();
    const total = (view.story.log || []).length;
    if (countEl) countEl.textContent = logFilter === "clues" ? all.length + "/" + total : String(total);
    const collapsible = isMobile() && all.length > COLLAPSED_LOG_ITEMS;
    const hiddenCount = collapsible && !logExpanded ? all.length - COLLAPSED_LOG_ITEMS : 0;
    const shown = hiddenCount ? all.slice(hiddenCount) : all;
    const previousTop = logEl.scrollTop;
    if (!shown.length) {
      logEl.innerHTML = '<p class="bs-log-empty">' + esc(t("还没有问答，先写一个是非题点 Ask 吧。", "No questions yet. Type the first yes or no question and press Ask.")) + "</p>";
    } else {
      logEl.innerHTML = shown.map(logItemHtml).join("");
    }
    if (moreBtn) {
      moreBtn.classList.toggle("hidden", !collapsible);
      if (collapsible) {
        moreBtn.textContent = logExpanded
          ? t("收起较早的记录", "Show fewer entries")
          : t("展开较早的 " + hiddenCount + " 条", "Show " + hiddenCount + " earlier entries");
      }
    }
    const last = all.length ? all[all.length - 1] : null;
    const signature = [view.round, logFilter, all.length, last ? last.id : 0, last ? last.status : ""].join(":");
    if (signature !== lastLogSignature) {
      lastLogSignature = signature;
      logEl.scrollTop = logEl.scrollHeight;
    } else {
      logEl.scrollTop = previousTop;
    }
  }

  function renderComposer() {
    const composer = byId("bsComposer");
    if (!composer) return;
    const visible = Boolean(view && view.phase === "story" && view.story && !view.story.ended);
    composer.classList.toggle("hidden", !visible);
    if (!visible) return;
    const story = view.story;
    const input = byId("bsInput");
    const label = byId("bsInputLabel");
    const hintBtn = byId("bsAskHintBtn");
    const giveUpBtn = byId("bsGiveUpBtn");

    if (input) {
      if (input.maxLength !== MAX_SOLUTION) input.maxLength = MAX_SOLUTION;
      input.placeholder = t(
        "只能问是或否的问题；想通了也可以直接写完整还原",
        "A yes or no question, or the full reconstruction once you know it"
      );
      input.disabled = !legal("ask_question") && !legal("guess_solution");
    }
    if (label) {
      label.textContent = t(
        "输入是非题或完整还原，再点下面的按钮",
        "Type a yes or no question or the full reconstruction, then pick a button"
      );
    }
    updateComposerCount();

    if (hintBtn) {
      hintBtn.textContent = "🔔 " + t("提示线索 Hint (" + story.hints_left + ")", "Hint (" + story.hints_left + ")");
      hintBtn.disabled = !legal("request_hint");
      hintBtn.setAttribute("data-bs-tip", tipText("ask-hint"));
    }
    if (giveUpBtn) {
      const gaveUp = (story.give_up_ids || []).length;
      const total = (view.players || []).length;
      const mine = (story.give_up_ids || []).indexOf(view.you) !== -1;
      giveUpBtn.textContent = mine
        ? "🏳️ " + t("已选择放弃 (" + gaveUp + "/" + total + ")", "Gave up (" + gaveUp + "/" + total + ")")
        : "🏳️ " + t("放弃本题 Give up (" + gaveUp + "/" + total + ")", "Give up (" + gaveUp + "/" + total + ")");
      giveUpBtn.disabled = !legal("give_up");
      giveUpBtn.setAttribute("data-bs-tip", tipText("give-up"));
    }
    const historyEl = byId("bsSolveHistory");
    if (historyEl) {
      const mine = (story.log || []).filter(function (item) {
        return item.kind === "solution" && item.player_id === view.you && item.status === "answered";
      });
      historyEl.classList.toggle("hidden", mine.length === 0);
      if (mine.length) {
        historyEl.innerHTML = "<strong>" + esc(t(
          "会和你之前的 " + mine.length + " 次还原合并判定，只需补充新想法：",
          "Judged together with your earlier " + mine.length + " solve attempt(s). Add only what is new:"
        )) + "</strong>" + mine.slice(-3).map(function (item) {
          return "<p>" + esc(item.text) + "</p>";
        }).join("");
      }
    }
    updateComposerNote();
  }

  function updateComposerNote() {
    const note = byId("bsComposerNote");
    if (!note || !view || !view.story) return;
    const story = view.story;
    const attemptsLeft = (story.attempts_left && story.attempts_left[view.you]) || 0;
    const parts = [];
    if (view.your_pending) {
      parts.push(t("你有一条内容正在等讲述人回答。", "Your last item is still waiting for the storyteller."));
    } else if (attemptsLeft === 0) {
      parts.push(t("本题已被判错 3 次，不能再还原了。", "Three wrong verdicts: no solve attempts left."));
    } else {
      parts.push(t(
        "还原还能被判错 " + attemptsLeft + " 次（「很接近」不扣次数）",
        "Wrong verdicts left for Solve: " + attemptsLeft + " (Close does not use one up)"
      ));
    }
    if (story.hint_limit === 0) {
      parts.push(t("本局没有提示线索。", "No hints in this game."));
    }
    note.textContent = parts.join(" ");
  }

  function updateComposerCount() {
    const input = byId("bsInput");
    const count = byId("bsInputCount");
    const limitNote = byId("bsInputLimit");
    const askBtn = byId("bsAskBtn");
    const solveBtn = byId("bsSolveBtn");
    if (!input || !count) return;
    const length = input.value.length;
    const trimmed = input.value.trim();
    const busy = Boolean(pendingDraft);
    const tooLongForAsk = length > MAX_QUESTION;
    count.textContent = length + "/" + MAX_SOLUTION;
    if (askBtn) {
      askBtn.disabled = !legal("ask_question") || trimmed.length === 0 || busy || tooLongForAsk;
    }
    if (solveBtn) {
      solveBtn.disabled = !legal("guess_solution") || trimmed.length === 0 || busy;
    }
    if (limitNote) {
      limitNote.classList.toggle("hidden", !tooLongForAsk);
      if (tooLongForAsk) {
        limitNote.textContent = t(
          "提问最多 120 字，长内容请点 Solve",
          "Questions are capped at 120 characters. Use Solve for a longer text."
        );
      }
    }
    updateComposerNote();
  }

  function renderReveal() {
    const stage = byId("bsRevealStage");
    if (!stage) return;
    const visible = Boolean(view && view.phase === "reveal" && view.story);
    stage.classList.toggle("hidden", !visible);
    if (!visible) return;
    const story = view.story;
    const banner = byId("bsResultBanner");
    const bottom = byId("bsBottomText");
    const facts = byId("bsKeyFacts");
    const points = byId("bsStoryPoints");
    const nextBtn = byId("bsNextStoryBtn");
    const nextHint = byId("bsNextHint");
    const solved = story.ended_reason === "solved";
    if (banner) {
      banner.classList.toggle("is-solved", solved);
      banner.textContent = solved
        ? "🎉 " + t(story.solved_by_name + " 还原了汤底！", (story.solved_by_name || "Someone") + " solved this story!")
        : "🏳️ " + t("本题未解出，汤底揭晓。", "Nobody solved this story. Here is the solution.");
    }
    if (bottom) bottom.textContent = story.bottom || "";
    if (facts) {
      facts.innerHTML = (story.key_facts || []).map(function (fact) {
        return "<li>" + esc(fact) + "</li>";
      }).join("");
    }
    if (points) {
      points.innerHTML = (view.players || []).map(function (player, index) {
        const value = (story.story_points || {})[player.player_id] || 0;
        const solver = story.solved_by === player.player_id;
        return '<div class="bs-point-card' + (solver ? " is-solver" : "") + '">'
          + '<span class="bs-item-who">' + markerSvg(index) + "<span>" + esc(player.name) + "</span></span>"
          + '<span class="bs-point-value">+' + esc(value) + "</span>"
          + "</div>";
      }).join("");
    }
    const readyCount = (view.ready_player_ids || []).length;
    const total = (view.players || []).length;
    if (nextBtn) {
      const lastStory = view.round >= view.total_rounds;
      nextBtn.textContent = lastStory
        ? t("查看终局结果 ▶", "Final results ▶")
        : t("下一题 Next Story ▶", "Next Story ▶");
      nextBtn.disabled = !legal("next_story");
    }
    if (nextHint) {
      nextHint.textContent = legal("next_story")
        ? t("等待其他玩家确认 (" + readyCount + "/" + total + ")", "Waiting for everyone (" + readyCount + "/" + total + ")")
        : t("已确认，等待其他玩家 (" + readyCount + "/" + total + ")", "Confirmed. Waiting for everyone (" + readyCount + "/" + total + ")");
    }
  }

  function renderFinal() {
    const stage = byId("bsFinalStage");
    if (!stage) return;
    const visible = Boolean(view && (view.phase === "final_review" || view.phase === "game_over"));
    stage.classList.toggle("hidden", !visible);
    if (!visible) return;
    const banner = byId("bsFinalBanner");
    const table = byId("bsFinalTable");
    const history = byId("bsFinalHistory");
    const actions = byId("bsFinalActions");
    const winners = (view.winner_ids || []).map(nameOf).filter(Boolean);
    if (banner) {
      banner.classList.add("is-solved");
      banner.textContent = "🏆 " + t("最高分：" + winners.join("、"), "Winner: " + winners.join(", "));
    }
    if (table) {
      const rows = (view.players || []).slice().sort(function (left, right) {
        return right.score - left.score || left.seat - right.seat;
      });
      table.innerHTML = rows.map(function (player, index) {
        const stories = (view.history || []).map(function (entry) {
          const value = (entry.points || {})[player.player_id] || 0;
          return "<span>S" + esc(entry.round) + " +" + esc(value) + "</span>";
        }).join("");
        const classes = ["bs-final-row"];
        if ((view.winner_ids || []).indexOf(player.player_id) !== -1) classes.push("is-winner");
        if (player.player_id === view.you) classes.push("is-you");
        return '<div class="' + classes.join(" ") + '">'
          + '<span class="bs-item-who">' + markerSvg(playerIndex(player.player_id) >= 0 ? playerIndex(player.player_id) : index) + "<span>" + esc(player.name) + "</span></span>"
          + '<span class="bs-final-stories">' + stories + "</span>"
          + '<span class="bs-final-total">' + esc(player.score) + "</span>"
          + "</div>";
      }).join("");
    }
    if (history) {
      history.innerHTML = (view.history || []).map(function (entry) {
        const result = entry.solved
          ? t("由 " + entry.solved_by_name + " 还原", "solved by " + entry.solved_by_name)
          : t("未解出", "unsolved");
        return "<details>"
          + "<summary>" + esc(t("第 " + entry.round + " 题 · ", "Story " + entry.round + " · ")) + esc(entry.title) + " — " + esc(result) + "</summary>"
          + "<p><strong>" + esc(t("汤面", "Surface")) + "：</strong>" + esc(entry.surface) + "</p>"
          + "<p><strong>" + esc(t("汤底", "Solution")) + "：</strong>" + esc(entry.bottom) + "</p>"
          + "</details>";
      }).join("");
    }
    if (actions) {
      const confirmed = (view.confirmed_player_ids || []).length;
      const total = (view.players || []).length;
      if (view.phase === "final_review") {
        const canConfirm = legal("confirm_end");
        actions.innerHTML = '<button type="button" class="bs-btn bs-btn-primary" id="bsConfirmEndBtn" data-bs-action="confirm_end" data-bs-explain="confirm-end"'
          + (canConfirm ? "" : " disabled") + ">"
          + esc(canConfirm ? t("确认终局结果 Confirm", "Confirm result") : t("已确认 ✓", "Confirmed ✓"))
          + "</button>"
          + '<span class="bs-note">' + esc(t("已确认 " + confirmed + "/" + total, "Confirmed " + confirmed + "/" + total)) + "</span>";
      } else {
        const canPlay = legal("play_again");
        actions.innerHTML = '<button type="button" class="bs-btn bs-btn-primary" id="bsPlayAgainBtn" data-bs-action="play_again" data-bs-explain="play-again"'
          + (canPlay ? "" : " disabled") + ">" + esc(t("再来一局 Play Again", "Play Again")) + "</button>"
          + '<span class="bs-note">' + esc(canPlay
            ? t("所有人已确认。", "Everyone has confirmed.")
            : t("等待所有人确认 (" + confirmed + "/" + total + ")", "Waiting for everyone (" + confirmed + "/" + total + ")")) + "</span>";
      }
    }
  }

  function renderPlayers() {
    const host = byId("bsPlayers");
    if (!host) return;
    const players = (view && view.players) || [];
    if (!players.length) {
      host.innerHTML = "";
      return;
    }
    host.innerHTML = players.map(function (player, index) {
      const flags = [];
      if (player.pending) {
        flags.push('<span class="bs-player-flag" data-bs-tip="' + esc(t("正在等讲述人回答", "Waiting for the storyteller")) + '">⏳</span>');
      }
      if (player.ready) {
        flags.push('<span class="bs-player-flag" data-bs-tip="' + esc(t("已确认", "Confirmed")) + '">✓</span>');
      }
      if (player.give_up) {
        flags.push('<span class="bs-player-flag" data-bs-tip="' + esc(t("已选择放弃本题", "Gave up this story")) + '">🏳️</span>');
      }
      return '<span class="bs-player' + (player.player_id === view.you ? " is-you" : "") + '">'
        + markerSvg(index)
        + '<span class="bs-player-name" title="' + esc(player.name) + '">' + esc(player.name) + "</span>"
        + '<span class="bs-player-score">' + esc(player.score) + "</span>"
        + flags.join("")
        + "</span>";
    }).join("");
  }

  function clearDraftIfQueued() {
    if (!pendingDraft || !view) return;
    const items = (view.story && view.story.log) || [];
    const mine = items.some(function (item) {
      return item.player_id === view.you && item.text === pendingDraft.text;
    });
    if (!mine) return;
    const input = byId("bsInput");
    if (input && input.value.trim() === pendingDraft.text) input.value = "";
    pendingDraft = null;
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
  }

  function render() {
    if (!panel) return;
    const lobby = byId("bsLobbyStage");
    const main = byId("bsMain");
    const ribbon = byId("bsRibbon");
    if (!view) {
      if (lobby) lobby.classList.remove("hidden");
      if (main) main.classList.add("hidden");
      if (ribbon) ribbon.classList.add("hidden");
      renderPlayers();
      return;
    }
    if (lobby) lobby.classList.add("hidden");
    if (ribbon) ribbon.classList.remove("hidden");
    const finalPhase = view.phase === "final_review" || view.phase === "game_over";
    if (main) main.classList.toggle("hidden", finalPhase);
    clearDraftIfQueued();
    renderRibbon();
    renderSurface();
    renderComposer();
    renderLog();
    renderReveal();
    renderFinal();
    renderPlayers();
    updateComposerCount();
  }

  /* ---- actions ---- */

  function submitComposer(kind) {
    const input = byId("bsInput");
    if (!input || !view) return;
    const text = input.value.trim();
    if (!text || pendingDraft) return;
    const action = kind === "solution" ? "guess_solution" : "ask_question";
    if (!legal(action)) return;
    if (action === "ask_question" && input.value.length > MAX_QUESTION) return;
    send({ type: action, text: text });
    pendingDraft = { text: text };
    updateComposerCount();
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      pendingDraft = null;
      draftTimer = null;
      updateComposerCount();
    }, 5000);
  }

  function resetDraft() {
    pendingDraft = null;
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    updateComposerCount();
  }

  /* ---- hint dialog ---- */

  function hintHtml(language) {
    const en = language === "en";
    if (!view) {
      return "<p>" + (en ? "Start the game from Room Control." : "在 Room Control 里点 Start 开始。") + "</p>";
    }
    const story = view.story || {};
    const rows = [];
    if (view.status_code === "asking" || view.status_code === "agent_thinking") {
      if (view.your_pending) {
        rows.push([
          en ? "Wait for the storyteller" : "先等讲述人回答",
          en
            ? "You already have one item in the queue. Read the other answers and prepare your next question."
            : "你已经有一条内容在排队。先看别人的回答，准备下一问。"
        ]);
      } else {
        rows.push([
          en ? "Type one yes or no question and press Ask" : "先写一个是非题点 Ask",
          en
            ? "Ask about identity, relationships, timing or an odd object in the surface. Each Yes or Partly earns 1 point."
            : "从身份、关系、时间线或汤面里反常的物品入手。回答为是或部分是的提问每次得 1 分。"
        ]);
        if (legal("guess_solution")) {
          rows.push([
            en ? "Once it clicks, write the solution and press Solve" : "想通了就写完整还原点 Solve",
            en
              ? "A correct reconstruction scores 5 points and ends the story. Wrong verdicts left: "
                + ((story.attempts_left && story.attempts_left[view.you]) || 0) + ". Close does not use one up."
              : "还原成功得 5 分并结束本题。还能被判错 " + ((story.attempts_left && story.attempts_left[view.you]) || 0) + " 次，很接近不扣次数。"
          ]);
        }
        if (legal("request_hint")) {
          rows.push([
            en ? "Ask for a hint if everyone is stuck" : "全桌卡住就求提示",
            en
              ? story.hints_left + " hint(s) left. A hint points a direction and never gives the answer."
              : "还剩 " + story.hints_left + " 次。提示只指方向，不给答案。"
          ]);
        }
      }
    } else if (view.status_code === "reveal") {
      rows.push([
        en ? "Read the solution, then press Next Story" : "先看汤底，再点 Next Story",
        en
          ? "The next story starts only after every player has confirmed."
          : "所有人都确认后才会进入下一题。"
      ]);
    } else if (view.status_code === "final_review") {
      rows.push([
        en ? "Check the score table, then confirm" : "核对计分表后确认",
        en
          ? "Play Again unlocks only after every player has confirmed the final result."
          : "所有玩家确认终局结果后，Play Again 才会解锁。"
      ]);
    } else if (view.status_code === "game_over") {
      rows.push([
        en ? "Play again when everyone is ready" : "准备好就再来一局",
        en ? "A new game draws a fresh set of stories." : "新的一局会重新抽题。"
      ]);
    }
    const clues = (story.log || []).filter(function (item) {
      return item.status === "answered" && (item.verdict === "yes" || item.verdict === "partly");
    }).length;
    const summary = en
      ? "Useful clues so far: " + clues + ". Questions asked: " + (story.question_count || 0) + "."
      : "目前的有效线索：" + clues + " 条，已提问 " + (story.question_count || 0) + " 个。";
    return "<ol>" + rows.map(function (row) {
      return "<li><strong>" + esc(row[0]) + "。</strong>" + esc(row[1]) + "</li>";
    }).join("") + "</ol><p>" + esc(summary) + "</p>";
  }

  /* ---- Room Control config card ---- */

  function readConfig() {
    const difficulty = byId("blackStoriesDifficultySelect");
    const rounds = byId("blackStoriesRoundsSelect");
    const hints = byId("blackStoriesHintsSelect");
    return {
      difficulty: difficulty ? difficulty.value : "all",
      rounds: rounds ? Number(rounds.value) || 3 : 3,
      hints_per_story: hints ? Number(hints.value) : 2
    };
  }

  function renderAgentHint(state) {
    const hint = byId("blackStoriesAgentHint");
    const settingsBtn = byId("blackStoriesAgentSettingsBtn");
    if (!hint) return;
    const agent = (state && state.agent) || {};
    const api = window.obgRoomAgent;
    const local = Boolean(api && api.hasLocalConfig && api.hasLocalConfig());
    let text;
    let showSettings = false;
    if (agent.enabled && agent.configured) {
      text = "✓ " + t("Agent 已就绪，将担任讲述人。", "Agent ready: it will be the storyteller.");
    } else if (agent.enabled) {
      text = local
        ? t("正在把本机的 Agent 设置发送到房间…", "Sending this browser's Agent settings to the room...")
        : t("Agent 已开启，但本机还没有 Agent 设置。", "The Agent is on, but this browser has no Agent settings.");
      showSettings = !local;
    } else if (local) {
      text = t("正在开启房间 Agent…", "Turning the room Agent on...");
    } else {
      text = t(
        "需要先在 Settings → Agent 里保存 Agent 设置，Agent 才能担任讲述人。",
        "Save your Agent settings in Settings → Agent first. The Agent is the storyteller."
      );
      showSettings = true;
    }
    hint.textContent = "🤖 " + text;
    if (settingsBtn) settingsBtn.hidden = !showSettings;
  }

  async function syncRoomAgent(state) {
    const api = window.obgRoomAgent;
    if (!api || !state || state.status !== "lobby" || state.game_type !== GAME_ID) return;
    const agent = state.agent || {};
    if (agent.enabled && agent.configured) return;
    if (!api.hasLocalConfig || !api.hasLocalConfig()) return;
    const key = [state.room_id, agent.enabled ? "1" : "0", agent.configured ? "1" : "0"].join("|");
    if (agentSyncPending || agentSyncKey === key) return;
    agentSyncKey = key;
    agentSyncPending = true;
    try {
      if (!agent.enabled) await api.setEnabled(true);
      else await api.configure();
    } finally {
      agentSyncPending = false;
    }
  }

  function updateConfigUI(state) {
    const box = byId("blackStoriesConfigBox");
    if (!box) return;
    const visible = Boolean(state && state.game_type === GAME_ID && state.status === "lobby");
    box.classList.toggle("hidden", !visible);
    box.setAttribute("aria-hidden", String(!visible));
    if (!visible) {
      configSignature = "";
      agentSyncKey = "";
      return;
    }
    const config = state.game_config || {};
    const signature = JSON.stringify([state.room_id, config.difficulty || "all", config.rounds || 3, config.hints_per_story == null ? 2 : config.hints_per_story]);
    if (signature !== configSignature) {
      configSignature = signature;
      const difficulty = byId("blackStoriesDifficultySelect");
      const rounds = byId("blackStoriesRoundsSelect");
      const hints = byId("blackStoriesHintsSelect");
      if (difficulty && config.difficulty) difficulty.value = config.difficulty;
      if (rounds && config.rounds) rounds.value = String(config.rounds);
      if (hints && config.hints_per_story != null) hints.value = String(config.hints_per_story);
    }
    const locked = state.status !== "lobby";
    ["blackStoriesDifficultySelect", "blackStoriesRoundsSelect", "blackStoriesHintsSelect"].forEach(function (id) {
      const control = byId(id);
      if (control) control.disabled = locked;
    });
    renderAgentHint(state);
    syncRoomAgent(state);
  }

  /* ---- wiring ---- */

  function init() {
    if (helpWidget) return true;
    panel = byId("blackStoriesPanel");
    if (!panel || !byId("blackStoriesRoot")) return false;
    const helpBtn = byId("blackStoriesHelpBtn");
    const explainBtn = byId("blackStoriesExplainBtn");
    const hintBtn = byId("blackStoriesHintBtn");

    helpWidget = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(BLACK_STORIES_HELP) : null;
    explain = typeof window.obgCreateExplain === "function"
      ? window.obgCreateExplain({
          gameId: GAME_ID,
          attribute: EXPLAIN_ATTR,
          explanations: explanations,
          button: explainBtn,
          root: function () { return panel; },
          bypass: [
            "#blackStoriesHintBtn",
            "#blackStoriesHelpBtn",
            "#blackStoriesExplainBtn",
            ".obg-help-dialog",
            ".obg-hint-dialog"
          ]
        })
      : null;
    hintWidget = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
          gameId: GAME_ID,
          button: hintBtn,
          className: "bs-hint-dialog",
          onOpen: function () {
            if (explain) explain.exit();
            if (helpWidget) helpWidget.close();
            hideTip();
          },
          render: hintHtml
        })
      : null;

    if (helpBtn) {
      helpBtn.addEventListener("click", function () {
        if (explain) explain.exit();
        hideTip();
        if (helpWidget) helpWidget.open();
      });
    }
    if (explainBtn) {
      explainBtn.addEventListener("click", function () {
        hideTip();
        if (explain) explain.toggle();
      });
    }
    if (hintBtn) {
      hintBtn.addEventListener("click", function () {
        if (!hintWidget) return;
        if (hintWidget.isOpen()) hintWidget.close();
        else hintWidget.open();
      });
    }

    const input = byId("bsInput");
    if (input) {
      input.addEventListener("input", updateComposerCount);
      input.addEventListener("keydown", function (event) {
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
          event.preventDefault();
          submitComposer("question");
        }
      });
    }
    const askBtn = byId("bsAskBtn");
    const solveBtn = byId("bsSolveBtn");
    if (askBtn) askBtn.addEventListener("click", function () { submitComposer("question"); });
    if (solveBtn) solveBtn.addEventListener("click", function () { submitComposer("solution"); });
    const askHintBtn = byId("bsAskHintBtn");
    if (askHintBtn) {
      askHintBtn.addEventListener("click", function () {
        if (legal("request_hint")) send({ type: "request_hint" });
      });
    }
    const giveUpBtn = byId("bsGiveUpBtn");
    if (giveUpBtn) {
      giveUpBtn.addEventListener("click", function () {
        if (legal("give_up")) send({ type: "give_up" });
      });
    }
    const nextBtn = byId("bsNextStoryBtn");
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        if (legal("next_story")) send({ type: "next_story" });
      });
    }
    const filterAll = byId("bsFilterAll");
    const filterClues = byId("bsFilterClues");
    function setFilter(next) {
      logFilter = next;
      if (filterAll) filterAll.classList.toggle("is-active", next === "all");
      if (filterClues) filterClues.classList.toggle("is-active", next === "clues");
      lastLogSignature = "";
      renderLog();
    }
    if (filterAll) filterAll.addEventListener("click", function () { setFilter("all"); });
    if (filterClues) filterClues.addEventListener("click", function () { setFilter("clues"); });
    const logMore = byId("bsLogMore");
    if (logMore) {
      logMore.addEventListener("click", function () {
        logExpanded = !logExpanded;
        lastLogSignature = "";
        renderLog();
      });
    }
    const finalActions = byId("bsFinalActions");
    if (finalActions) {
      finalActions.addEventListener("click", function (event) {
        const button = event.target instanceof Element ? event.target.closest("[data-bs-action]") : null;
        if (!button || button.disabled) return;
        const action = button.getAttribute("data-bs-action");
        if (action === "confirm_end" && legal("confirm_end")) send({ type: "confirm_end" });
        if (action === "play_again" && legal("play_again")) send({ type: "play_again" });
      });
    }

    panel.addEventListener("pointerover", function (event) {
      if (event.pointerType !== "mouse") return;
      const node = tipTarget(event);
      if (node) showTip(node);
    });
    panel.addEventListener("pointerout", function (event) {
      if (event.pointerType === "mouse") hideTip();
    });
    panel.addEventListener("click", function (event) {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest("button, input, textarea, select, a, summary, label")) return;
      const node = tipTarget(event);
      if (node) showTip(node);
    });

    const settingsBtn = byId("blackStoriesAgentSettingsBtn");
    if (settingsBtn) {
      settingsBtn.addEventListener("click", function () {
        if (window.obgRoomAgent && window.obgRoomAgent.openSettings) window.obgRoomAgent.openSettings();
      });
    }
    ["blackStoriesDifficultySelect", "blackStoriesRoundsSelect", "blackStoriesHintsSelect"].forEach(function (id) {
      const control = byId(id);
      if (!control) return;
      control.addEventListener("change", function () {
        if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
      });
    });

    document.addEventListener("obg:help-lang", function () {
      render();
      if (typeof currentRoomState !== "undefined" && currentRoomState) renderAgentHint(currentRoomState);
    });
    if (typeof socket !== "undefined") {
      socket.on("room:state", function (state) {
        updateConfigUI(state);
      });
      socket.on("system:error", function () {
        resetDraft();
      });
    }
    return true;
  }

  window.renderBlackStoriesGameState = function (data) {
    if (!init()) return;
    if (!data || !data.view) {
      view = null;
      render();
      return;
    }
    view = data.view;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) {
      currentGameType = GAME_ID;
      if (typeof setGamePanelVisibility === "function") setGamePanelVisibility(GAME_ID);
    }
    render();
    if (typeof logGameEvents === "function") logGameEvents(data);
  };

  window.showBlackStoriesHeaderActions = function (visible) {
    const header = byId("blackStoriesHeaderActions");
    if (header) header.style.display = visible ? "flex" : "none";
    if (visible) return;
    if (explain) explain.exit();
    if (helpWidget) helpWidget.close();
    if (hintWidget) hintWidget.close();
    hideTip();
  };

  window.getBlackStoriesConfig = readConfig;
  window.updateBlackStoriesConfigUI = updateConfigUI;
  window.obgOnAgentSettingsChanged = function () {
    if (typeof currentRoomState === "undefined" || !currentRoomState) return;
    renderAgentHint(currentRoomState);
    syncRoomAgent(currentRoomState);
  };

  function boot() {
    if (!init()) return;
    if (typeof currentRoomState !== "undefined" && currentRoomState) updateConfigUI(currentRoomState);
    if (
      typeof lastGameStatePayload !== "undefined" &&
      lastGameStatePayload &&
      lastGameStatePayload.game_type === GAME_ID
    ) {
      window.renderBlackStoriesGameState(lastGameStatePayload);
      return;
    }
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
