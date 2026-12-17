(function () {
  "use strict";

  const GAME_ID = "top_ten";
  const PREFIX = "topTen";
  const ATTR = "data-tt-explain";
  const TIP = "data-tt-tip";
  const REVEALED = ["round_summary", "final_review", "game_over"];
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  // A blank answer means the player said it aloud at the table.
  const SPOKEN_LABEL = "🗣️ said aloud";
  const spokenAnswer = (value) => !(typeof value === "string" && value.trim());
  const answerLabel = (value) => (spokenAnswer(value) ? SPOKEN_LABEL : value.trim());
  const answerSpan = (className, value) =>
    '<span class="' + className + (spokenAnswer(value) ? " is-spoken" : "") + '">' + esc(answerLabel(value)) + "</span>";

  const COLORS = ["#d9483b", "#2f7fc1", "#3a9a5c", "#c98a12", "#7d5bbd", "#0f8f9c", "#c2557f", "#6b7a2f", "#5a6b8c"];
  const SHAPES = [
    '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><path d="M8 1.5 15 14H1z" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="1.5" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><path d="M8 1 15 8 8 15 1 8z" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><path d="M8 1l2.1 4.6 5 .5-3.8 3.4 1.1 4.9L8 11.8 3.6 14.4l1.1-4.9L.9 6.1l5-.5z" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><path d="M8 1l6.5 3.8v6.4L8 15l-6.5-3.8V4.8z" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><path d="M6 1h4v5h5v4h-5v5H6v-5H1V6h5z" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><path d="M8 14.5S1.5 10.4 1.5 6.2A3.4 3.4 0 0 1 8 4.6a3.4 3.4 0 0 1 6.5 1.6c0 4.2-6.5 8.3-6.5 8.3z" fill="currentColor"/></svg>',
    '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="3.2"/></svg>'
  ];

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "脑洞量表 · Top Ten", en: "Top Ten" },
    basic: {
      win: {
        zh: "最后一轮结束时只要还剩至少一只独角兽（🦄），全队就赢了。",
        en: "The team wins if at least one unicorn (🦄) is still standing after the last round."
      },
      turn: {
        zh: "每轮队长选一道题，大家各抽一个秘密数字并写出程度相符的答案，再由队长把其他人的答案从低到高排好。",
        en: "Each round the captain picks a topic, everyone draws a secret number and writes an answer to match it, and the captain sorts the other players' answers from low to high."
      },
      key: {
        zh: "你的答案越贴近自己数字代表的位置，队长越容易排对，全队就越少翻独角兽。",
        en: "The closer your answer sits to what your own number means, the easier it is for the captain to sort it and the fewer unicorns the team loses."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "一轮怎么走", en: "A round" },
        html: {
          zh: "<p>本轮的队长戴着王冠（👑）。每一轮都按同样的五步进行。</p>"
            + "<p><strong>队长选题。</strong>队长翻一张主题卡，从卡上的两道题里选一道。</p>"
            + "<p><strong>抽数字。</strong>参与本题的每位玩家各抽一张 1 到 10 的数字牌，同一轮里数字不重复。队长通常也要抽牌作答，但队长的牌不参与排序。</p>"
            + "<p><strong>写答案。</strong>所有人同时作答，全部交完之后答案才一起公开，所以写的时候不用管别人写了什么。</p>"
            + "<p><strong>队长排序。</strong>队长把其他人的答案按数字从小到大排成一列，然后锁定。</p>"
            + "<p><strong>开牌。</strong>大家按队长排的顺序逐张翻开数字，看排错了多少张。</p>",
          en: "<p>This round's captain wears a crown (👑). Every round follows the same five steps.</p>"
            + "<p><strong>Captain picks a topic.</strong> The captain flips one topic card and chooses one of its two questions.</p>"
            + "<p><strong>Draw numbers.</strong> Every player in the round draws one number card from 1 to 10, and no two players share a number. The captain usually draws and answers too, but the captain's card is never sorted.</p>"
            + "<p><strong>Write answers.</strong> Everyone writes at the same time and all answers appear together once the last one is in, so you do not need to match what anyone else wrote.</p>"
            + "<p><strong>Captain sorts.</strong> The captain lines up the other players' answers from the lowest number to the highest and locks the order.</p>"
            + "<p><strong>Reveal.</strong> The numbers are flipped one by one in the captain's order to see how many cards landed in the wrong place.</p>"
        }
      },
      {
        id: "scale",
        label: { zh: "数字和答案", en: "Numbers and answers" },
        html: {
          zh: "<p>每道题都写明了这把尺子的两端，例如 1 是「最难下咽」，10 是「最多人想吃」。你的数字落在哪里，你的答案就该有多强。</p>"
            + "<table><thead><tr><th>数字</th><th>答案应该有多强</th><th>怎么写</th></tr></thead><tbody>"
            + "<tr><th>1 到 3</th><td>靠近数字小的一端</td><td>程度很轻，最好一眼看出是最小的那一档</td></tr>"
            + "<tr><th>4 到 7</th><td>两头中间</td><td>程度适中，和两端的答案都拉得开差距</td></tr>"
            + "<tr><th>8 到 10</th><td>靠近数字大的一端</td><td>程度很重，最好一眼看出是最大的那一档</td></tr>"
            + "</tbody></table>"
            + "<p>答案要写具体的想法，不能只写数字。队长只能看到文字，所以答案越直观越好。</p>"
            + "<p><strong>线下开黑。</strong>大家坐在一起时可以把答案当面说出来，然后直接点提交，不用打字。空着的答案会显示成「🗣️ said aloud」。</p>"
            + "<p>题目是写给队长的（用「我」称呼队长）时，以及九人局里，队长不抽牌也不作答。</p>",
          en: "<p>Every topic names both ends of its scale, for example 1 is \"least edible\" and 10 is \"most appetizing\". Your number tells you how strong your answer should be.</p>"
            + "<table><thead><tr><th>Number</th><th>How strong the answer is</th><th>How to write it</th></tr></thead><tbody>"
            + "<tr><th>1 to 3</th><td>Near the low end</td><td>Very mild, clearly the smallest kind of answer</td></tr>"
            + "<tr><th>4 to 7</th><td>In the middle</td><td>Moderate, clearly apart from both ends</td></tr>"
            + "<tr><th>8 to 10</th><td>Near the high end</td><td>Very strong, clearly the biggest kind of answer</td></tr>"
            + "</tbody></table>"
            + "<p>Write an idea and never just your number. The captain only sees the words, so the clearer the intensity, the better.</p>"
            + "<p><strong>Playing in person.</strong> When everyone sits together you can say your answer aloud and press Submit without typing. A blank answer shows as \"🗣️ said aloud\".</p>"
            + "<p>On topics written about the captain, and in nine-player games, the captain neither draws a number nor answers.</p>"
        }
      },
      {
        id: "reveal",
        label: { zh: "开牌和独角兽", en: "Reveal and unicorns" },
        html: {
          zh: "<p>开牌从队长排的第一张开始，一张一张翻。每张牌只和它前面那张已经翻开的牌比较。</p>"
            + "<ul><li>后一张比前一张大，就是排对了，继续翻下一张。</li>"
            + "<li>后一张比前一张小，就是排错了，要把一只独角兽（🦄）翻成便便（💩）。</li></ul>"
            + "<p>翻牌途中如果独角兽全部翻完，游戏立刻结束，全队失败，剩下的牌不再翻开。</p>"
            + "<p>每局的独角兽数量等于人数和 8 里较小的那个，所以四人局只有 4 只，八人或九人局有 8 只。</p>"
            + "<p>撑到最后一轮结束还剩至少一只独角兽（🦄），全队获胜。默认进行 5 轮，开局时也可以选 3 轮或 7 轮。</p>",
          en: "<p>Cards are flipped one at a time starting from the first card in the captain's order. Each card is compared only with the card flipped just before it.</p>"
            + "<ul><li>If the new card is higher, the order was right and the reveal continues.</li>"
            + "<li>If the new card is lower, the order was wrong and one unicorn (🦄) flips to poop (💩).</li></ul>"
            + "<p>If the last unicorn flips in the middle of a reveal, the game ends at once and the team loses. The remaining cards stay face down.</p>"
            + "<p>The team starts with as many unicorns as there are players, capped at 8, so a four-player game has 4 and an eight or nine-player game has 8.</p>"
            + "<p>If at least one unicorn (🦄) is still standing after the final round, the team wins. A game runs 5 rounds by default, and the room can choose 3 or 7 instead.</p>"
        }
      },
      {
        id: "tips",
        label: { zh: "排得准的诀窍", en: "Sorting well" },
        html: {
          zh: "<p><strong>写答案的人</strong>先看自己的数字，再决定答案写得多重。拿不准时把答案写得比直觉再极端一点，这样两端更容易分辨。</p>"
            + "<p><strong>队长</strong>先找最小和最大的两个答案，把两头放好，再填中间。拿不准的两张牌让它们挨在一起，因为只有比前一张小才算错。</p>"
            + "<p><strong>全队</strong>要留意还剩几只独角兽。剩得少的时候排序宁可保守一点，也不要把差别很小的答案排反。</p>",
          en: "<p><strong>Answer writers</strong> look at their number first and then decide how strong the answer should be. When in doubt, push the answer a little further so the ends stand out.</p>"
            + "<p><strong>The captain</strong> finds the smallest and the largest answer first, fixes both ends and then fills the middle. Keep two answers next to each other when you cannot tell them apart, because only a card lower than the one before it costs a unicorn.</p>"
            + "<p><strong>The team</strong> watches how many unicorns are left. When few remain, sort conservatively and avoid swapping answers that are close together.</p>"
        }
      }
    ]
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    if (typeof socket === "undefined") return;
    const panel = document.getElementById(PREFIX + "Panel");
    if (!panel || panel.dataset.ttReady) return;
    panel.dataset.ttReady = "true";
    const byId = (suffix) => document.getElementById(PREFIX + suffix);

    let view = null;
    let activeRoom = null;
    let busy = false;
    let cardIndex = 0;
    let selectedTopicId = null;
    let orderDraft = [];
    let draft = "";
    let flashText = null;
    let requestTimer = null;
    let previewTimer = null;
    let tipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let configRoomId = null;

    const help = window.obgCreateHelp(HELP);
    const explanations = {
      get lobby() { return explainText("lobby"); },
      get round() { return explainText("round"); },
      get captain() { return explainText("captain"); },
      get tokens() { return explainText("tokens"); },
      get status() { return explainText("status"); },
      get topic() { return explainText("topic"); },
      get answer() { return explainText("answer"); },
      get number() { return explainText("number"); },
      get submit() { return explainText("submit"); },
      get players() { return explainText("players"); },
      get board() { return explainText("board"); },
      get results() { return explainText("results"); },
      get history() { return explainText("history"); },
      get topic_choice() { return explainText("topic_choice"); },
      get lane() { return explainText("lane"); },
      get card() { return explainText("card"); },
      get reveal_button() { return explainText("reveal_button"); },
      get next_round() { return explainText("next_round"); },
      get confirm_end() { return explainText("confirm_end"); },
      get play_again() { return explainText("play_again"); }
    };
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-tt-explain",
      explanations: explanations,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn", ".obg-hint-dialog", ".obg-help-dialog"]
    });
    const hint = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      className: "tt-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (language) => hintMarkup(language)
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const players = () => (view && view.players) || [];
    const player = (pid) => players().find((entry) => entry.player_id === pid) || null;
    const nameOf = (pid) => {
      const found = player(pid);
      return found ? found.name : "Player";
    };
    const seatIndex = (pid) => {
      const index = players().findIndex((entry) => entry.player_id === pid);
      return index < 0 ? 0 : index;
    };
    const colorOf = (pid) => COLORS[seatIndex(pid) % COLORS.length];
    const marker = (pid) => '<span class="tt-marker" style="--tt-color:' + colorOf(pid) + '" aria-hidden="true">' + SHAPES[seatIndex(pid) % SHAPES.length] + "</span>";
    const me = () => (view ? player(view.you) : null);
    const isCaptain = () => !!view && view.captain_id === view.you;
    const can = (action) => !!view && !busy && (view.legal_actions || []).includes(action);
    const gameLang = () => (view && view.config && view.config.language === "en" ? "en" : "zh");
    const pick = (pair) => {
      if (!pair) return "";
      const lang = gameLang();
      return pair[lang] ?? pair.zh ?? pair.en ?? "";
    };

    function stageSentence(lang) {
      if (!view) return "";
      const zh = lang === "zh";
      if (view.stage === "topic_pick") return zh ? "现在队长正在选题。" : "The captain is picking a topic.";
      if (view.stage === "answering") return zh ? "现在所有答题的人同时写答案，全部交完后一起公开。" : "Everyone answers at the same time and all answers appear together.";
      if (view.stage === "ordering") return zh ? "现在队长正在把答案从低到高排序。" : "The captain is sorting the answers from low to high.";
      if (view.stage === "round_summary") return zh ? "本轮已经开牌，等全队确认后进入下一轮。" : "This round is revealed and the game waits for everyone to confirm.";
      if (view.stage === "final_review") return zh ? "最后一轮已经开牌，等全队确认终局结果。" : "The last round is revealed and the game waits for everyone to confirm the final result.";
      return zh ? "本局已经结束。" : "The game is over.";
    }

    function explainText(key) {
      const topic = view && view.topic;
      const prompt = topic ? pick(topic.prompt) : "";
      const low = topic ? pick(topic.low) : "";
      const high = topic ? pick(topic.high) : "";
      const tokens = view ? view.tokens_left + " / " + view.tokens_total : "";
      const captain = view ? nameOf(view.captain_id) : "";
      switch (key) {
        case "lobby":
          return {
            zh: "脑洞量表是 4 到 9 人的合作游戏。在 Room Control 里加人并按 Start 才开始。",
            en: "Top Ten is a cooperative game for 4 to 9 players. Add players in Room Control and press Start."
          };
        case "round":
          return {
            zh: view ? "现在是第 " + view.round + " 轮，一共 " + view.rounds_total + " 轮。全队要撑到最后一轮结束。" : "当前轮次。",
            en: view ? "This is round " + view.round + " of " + view.rounds_total + ". The team has to survive until the last round ends." : "The current round."
          };
        case "captain":
          return {
            zh: "本轮的队长是" + captain + "，头上戴着王冠（👑）。队长负责选题和给其他人的答案排序，每轮换人。",
            en: "This round's captain is " + captain + ", marked with a crown (👑). The captain picks the topic and sorts everyone else's answers, and the role moves on every round."
          };
        case "tokens":
          return {
            zh: "全队共用的独角兽。站着的独角兽（🦄）是剩余的机会，翻成便便（💩）的是已经扣掉的。现在剩 " + tokens + " 只，最后一轮结束时至少要留 1 只。",
            en: "The team's shared unicorns. A standing unicorn (🦄) is a chance left and a flipped one (💩) is a chance already lost. " + tokens + " remain, and at least 1 must survive the last round."
          };
        case "status":
          return {
            zh: "这一行说明现在轮到谁做什么。" + stageSentence("zh"),
            en: "This line says who acts now. " + stageSentence("en")
          };
        case "topic":
          if (!topic) {
            return {
              zh: "题目区。队长翻一张主题卡并选定题目后，这里会显示题目和这把尺子的两端。",
              en: "The topic area. Once the captain flips a card and picks a question, the topic and both ends of its scale appear here."
            };
          }
          return {
            zh: "本轮的题目和这把尺子的两端。1 是「" + low + "」，10 是「" + high + "」，每个人的答案要落在自己数字对应的位置。当前题目：" + prompt,
            en: "This round's topic and the two ends of its scale. 1 is \"" + low + "\" and 10 is \"" + high + "\", and every answer should sit where that player's number falls. Current topic: " + prompt
          };
        case "answer":
          return {
            zh: "写答案的区域。上方是你的秘密数字，答案的程度要和它相称。所有人交完之后答案才会一起公开。线下开黑时可以口头说出答案，留空提交。",
            en: "Where you write your answer. Your secret number is shown above and your answer should match its intensity. All answers appear together once everyone has submitted. Playing in person? Say your answer aloud and submit with the box empty."
          };
        case "number":
          return {
            zh: "你的秘密数字" + (view && view.your_number != null ? "是 " + view.your_number : "") + "。" + (topic ? "1 代表「" + low + "」，10 代表「" + high + "」。" : "") + "只有你自己能看到它，开牌前别人看不到。",
            en: "Your secret number" + (view && view.your_number != null ? " is " + view.your_number : "") + ". " + (topic ? "1 means \"" + low + "\" and 10 means \"" + high + "\". " : "") + "Only you can see it until the reveal."
          };
        case "submit":
          return {
            zh: "提交答案。提交后不能再改，所有人交完后答案会一起公开。留空也能提交，适合线下口头作答。",
            en: "Submit your answer. It cannot be changed afterwards, and every answer appears once all players have submitted. An empty box is allowed for in-person play."
          };
        case "players":
          return {
            zh: "本轮的玩家。名字左边的图形是每个人的颜色和形状标记。" + (view && view.stage === "answering" ? "✓ 表示已经交卷，… 表示还在写。" : "队长戴着王冠（👑）。"),
            en: "Players in this round. The badge beside each name is that player's color and shape marker. " + (view && view.stage === "answering" ? "A check means the answer is in and dots mean they are still writing." : "The captain wears a crown (👑).")
          };
        case "board":
          if (view && view.stage === "ordering") {
            return {
              zh: "答案区。队长按从小到大的顺序点选答案卡，上面的排序条会实时显示队长的草稿，排满后点 Reveal cards 开牌。",
              en: "The answers. The captain taps answer cards from lowest to highest, the row above shows the draft live, and the captain presses Reveal cards when every card is placed."
            };
          }
          return {
            zh: "答案区。所有人同时作答，交卷情况见上面的玩家标记。",
            en: "The answers. Everyone writes at the same time, and the player badges above show who has submitted."
          };
        case "results":
          return {
            zh: "本轮的开牌结果。每行是一张翻开的牌，左边是队长排的位置，右边是它真正的数字。带便便（💩）的行表示这张牌比前一张小，扣掉了一只独角兽（🦄）。全队都点 Next Round 之后才会进入下一轮。",
            en: "This round's reveal. Each row is one flipped card, with the captain's position on the left and the real number on the right. A row marked with poop (💩) was lower than the card before it and cost a unicorn (🦄). The next round starts only after everyone presses Next Round."
          };
        case "history":
          return {
            zh: "已经打完的每一轮：题目、队长、排错几张、还剩几只独角兽。",
            en: "Every finished round with its topic, captain, number of mistakes and unicorns left."
          };
        case "topic_choice":
          return {
            zh: "主题卡上的一道题，下面写着这把尺子的两端。点它选中，再用 Pick 确认。",
            en: "One question on the topic card, with both ends of its scale underneath. Tap it to select it, then confirm with Pick."
          };
        case "lane":
          return {
            zh: "队长的排序草稿，从左到右对应数字从小到大。队长的每一次点选都会实时显示在这里，其他玩家也能看到。",
            en: "The captain's draft order, left to right from the lowest number to the highest. Every tap updates this row live for the whole table."
          };
        case "card":
          return {
            zh: "一张答案卡。卡片左边是玩家的颜色和形状标记，下面是他写的答案。队长点它可以放进排序，再点一次移出。",
            en: "One answer card. The left edge carries the player's color and shape marker and the text below is their answer. The captain taps it to add it to the order and taps again to remove it."
          };
        case "reveal_button":
          return {
            zh: "锁定排序并开牌。开牌后不能再改，每张比前一张小的牌会翻掉一只独角兽（🦄）。",
            en: "Lock the order and flip the cards. The order cannot change afterwards, and every card lower than the one before it flips a unicorn (🦄)."
          };
        case "next_round":
          return {
            zh: "确认看完本轮结果并进入下一轮。全队都点过之后游戏才继续。",
            en: "Confirm that you have seen this round's result and move on. The game continues only after everyone presses it."
          };
        case "confirm_end":
          return {
            zh: "确认终局结算。全队都确认之后才可以 Play Again。",
            en: "Confirm the final results. Play Again becomes available once everyone has confirmed."
          };
        case "play_again":
          return {
            zh: "用同样的设置再开一局，主题卡会重新洗过。",
            en: "Start another game with the same settings and a freshly shuffled deck of topics."
          };
        default:
          return { zh: "", en: "" };
      }
    }

    function hintModel(lang) {
      const zh = lang === "zh";
      if (!view) {
        return {
          summary: zh ? "还没有开局" : "No game yet",
          situation: zh ? "需要 4 到 9 名玩家。" : "You need 4 to 9 players.",
          items: [{
            title: zh ? "在 Room Control 里加人，然后按 Start" : "Add players in Room Control, then press Start",
            reason: zh ? "人数决定这一局有几只独角兽（人数和 8 里取小的那个）。" : "The player count sets how many unicorns the team starts with, capped at 8."
          }]
        };
      }
      const captain = nameOf(view.captain_id);
      const mine = me();
      const results = view.round_results || [];
      const last = results[results.length - 1] || null;
      const tokens = view.tokens_left + " / " + view.tokens_total;
      const situation = (zh
        ? "第 " + view.round + " / " + view.rounds_total + " 轮，独角兽剩 " + tokens + " 只。"
        : "Round " + view.round + " of " + view.rounds_total + ", " + tokens + " unicorns left.")
        + (last ? (zh ? "上一轮排错 " + last.mistakes + " 张。" : " Last round had " + last.mistakes + " mistakes.") : "");
      const items = [];
      if (view.stage === "topic_pick") {
        if (isCaptain()) {
          items.push({
            title: zh ? "翻主题卡，选一道大家都答得上来的题" : "Flip through the cards and pick a topic everyone can answer",
            reason: zh ? "题目越好比较程度，队友越容易写出贴合数字的答案，你排序也越轻松。" : "An easy-to-compare topic helps everyone write an answer that matches their number, and it makes your sort easier too."
          });
          items.push({
            title: zh ? "想专心排序，就选队长不参与的题" : "Pick a captain-sits-out topic if you want to focus on sorting",
            reason: zh ? "这类题你不抽数字也不作答，可以专心给其他人排序。" : "On those topics you draw no number and write no answer, so you can focus on sorting."
          });
        } else {
          items.push({
            title: zh ? "等队长选题" : "Wait for the captain to pick a topic",
            reason: zh ? "题目公布后你会拿到一个秘密数字，先想想什么样的答案算轻、什么样的算重。" : "You get a secret number once the topic is up, so think about what counts as mild and what counts as strong."
          });
        }
      } else if (view.stage === "answering") {
        if (!mine || !mine.is_answerer) {
          items.push({
            title: zh ? "这题你不作答，先看尺子的两端" : "You sit out this topic, so read both ends of the scale",
            reason: zh ? "答案公开后你马上要给其他人排序，先想好什么样的答案算轻、什么样的算重。" : "You will sort the answers as soon as they appear, so decide now what counts as mild and what counts as strong."
          });
        } else if (mine.submitted) {
          items.push({
            title: zh ? "答案已锁定，等其他人交卷" : "Your answer is locked, wait for the others",
            reason: zh ? "全部交完后答案会一起公开，公开后队长开始排序。" : "All answers appear together once everyone is in, and then the captain sorts them."
          });
        } else {
          items.push({
            title: zh ? "先看自己的数字，再写答案" : "Read your secret number first, then write",
            reason: zh ? "1 靠近「" + pick(view.topic && view.topic.low) + "」，10 靠近「" + pick(view.topic && view.topic.high) + "」，答案的程度要落在中间对应的位置。" : "1 is near \"" + pick(view.topic && view.topic.low) + "\" and 10 is near \"" + pick(view.topic && view.topic.high) + "\", so match that intensity."
          });
          items.push({
            title: zh ? "写只有字面就能看懂的东西" : "Write something anyone can read at face value",
            reason: zh ? "队长只能按答案的文字排序，越直观越不容易排反。" : "The captain sorts by the words alone, and a clear answer is harder to misplace."
          });
        }
      } else if (view.stage === "ordering") {
        if (isCaptain()) {
          items.push({
            title: zh ? "先放两头，再填中间" : "Place both ends first, then fill the middle",
            reason: zh ? "先找出最小和最大的答案，范围定下来后中间的牌不容易排反。" : "Find the smallest and the largest answer first, because a fixed range keeps the middle cards from flipping."
          });
          items.push({
            title: zh ? "拿不准的两张让它们挨着" : "Keep uncertain cards next to each other",
            reason: zh ? "只有比前一张小的牌才会翻掉独角兽，挨着放最安全。" : "Only a card lower than the one before it costs a unicorn, so neighbors are the safe bet."
          });
          items.push({
            title: zh ? "排满后点 Reveal cards" : "Press Reveal cards when every card is placed",
            reason: zh ? "开牌后每张牌只和前一张比较，先看清排序条再锁定。" : "Each card is compared only with the one before it, so check the row once before locking it."
          });
        } else {
          items.push({
            title: zh ? "看队长的排序草稿" : "Watch the captain's draft row",
            reason: zh ? "队长每放一张牌都会实时显示在上面，等他排完再开牌。" : "Every card the captain places shows up live in the row above, and the reveal starts when they lock it."
          });
        }
      } else if (view.stage === "round_summary") {
        items.push({
          title: zh ? "看清哪几张翻了独角兽" : "See which cards flipped a unicorn",
          reason: zh ? "带便便（💩）的行比前一张小，看看它们为什么被排反，下一轮改进。" : "Rows marked with poop (💩) were lower than the card before them, so check why they slipped."
        });
        items.push({
          title: zh ? "看完后点 Next Round" : "Press Next Round when you are done",
          reason: zh ? "全队都点过之后才会开始下一轮，后面每轮至少要留 1 只独角兽。" : "The next round starts only after everyone confirms, and at least 1 unicorn must survive to the end."
        });
      } else if (view.stage === "final_review") {
        items.push({
          title: zh ? "看完结算后点 Confirm results" : "Read the results, then press Confirm results",
          reason: zh ? "全队都确认之后才会出现 Play Again。" : "Play Again appears only after everyone has confirmed."
        });
      } else {
        items.push({
          title: zh ? "点 Play Again 再来一局" : "Press Play Again for another game",
          reason: zh ? "会用同样的轮数和题目语言重新洗牌开局。" : "It reshuffles the topic cards with the same rounds and topic language."
        });
      }
      const summary = zh
        ? (view.stage === "game_over" ? "本局结束" : "现在可以做什么")
        : (view.stage === "game_over" ? "Game over" : "What you can do now");
      return { summary: summary, situation: situation, items: items };
    }

    function hintMarkup(lang) {
      const model = hintModel(lang);
      const items = model.items.map((item, index) =>
        '<li class="tt-hint-item"><span class="tt-hint-rank">' + (index + 1) + "</span><div><h4>" + esc(item.title) + "</h4><p>" + esc(item.reason) + "</p></div></li>"
      ).join("");
      return '<p class="tt-hint-summary">' + esc(model.summary) + "</p>"
        + '<p class="tt-hint-situation">' + esc(model.situation) + "</p>"
        + '<ol class="tt-hint-list">' + items + "</ol>";
    }

    const roundsSelect = document.getElementById(PREFIX + "Rounds");
    const languageSelect = document.getElementById(PREFIX + "Language");
    const answerInput = byId("AnswerInput");
    const answerForm = byId("AnswerForm");

    function statusText() {
      const captain = nameOf(view.captain_id);
      const mine = me();
      if (view.stage === "topic_pick") {
        return isCaptain() ? "You are the captain. Pick a topic card." : "Waiting for " + captain + " (captain) to pick a topic.";
      }
      if (view.stage === "answering") {
        if (!mine || !mine.is_answerer) return "You are the captain and sit out this topic. Wait for the answers.";
        if (mine.submitted) {
          const left = players().filter((entry) => entry.is_answerer && !entry.submitted).length;
          return left > 0 ? "Answer locked. Waiting for " + left + " more." : "Answer locked.";
        }
        return "Write an answer that matches your secret number.";
      }
      if (view.stage === "ordering") {
        return isCaptain() ? "Rank the answers from low to high, then reveal the cards." : captain + " (captain) is sorting the answers.";
      }
      if (view.stage === "round_summary") return "Round " + view.round + " is revealed. Confirm to start the next round.";
      if (view.stage === "final_review") return (view.team_won ? "The team wins!" : "No unicorns left.") + " Confirm the final results.";
      return view.team_won ? "The team wins!" : "No unicorns left.";
    }

    function tokenMarkup() {
      const parts = [];
      for (let index = 0; index < view.tokens_total; index += 1) {
        const standing = index < view.tokens_left;
        parts.push('<span class="tt-token" ' + TIP + '="' + (standing ? "Unicorn standing" : "Unicorn flipped") + '">' + (standing ? "🦄" : "💩") + "</span>");
      }
      return parts.join("");
    }

    function renderStatus() {
      byId("Round").textContent = "Round " + view.round + " / " + view.rounds_total;
      const captain = player(view.captain_id);
      byId("Captain").innerHTML = '<span class="tt-tag is-captain" ' + TIP + '="Captain">👑</span>'
        + (captain ? marker(captain.player_id) + '<span class="tt-name">' + esc(captain.name) + "</span>" : "");
      byId("Tokens").innerHTML = tokenMarkup();
      const state = byId("State");
      state.textContent = flashText || statusText();
      state.classList.toggle("tt-alert", !!flashText);
    }

    function topicMarkup(topic) {
      return '<p class="tt-prompt">' + esc(pick(topic.prompt)) + "</p>"
        + '<p class="tt-scale"><span><b>1</b> = ' + esc(pick(topic.low)) + "</span><span><b>10</b> = " + esc(pick(topic.high)) + "</span>"
        + (topic.captain_sits_out ? "<span>Captain sits out this topic</span>" : "")
        + "</p>";
    }

    function pickerMarkup() {
      const cards = view.remaining_cards || [];
      if (!cards.length) return '<p class="tt-note">No topic cards left.</p>';
      if (!isCaptain()) {
        return '<p class="tt-note">' + cards.length + " topic card" + (cards.length === 1 ? "" : "s")
          + " left. Waiting for " + esc(nameOf(view.captain_id)) + " to pick one.</p>";
      }
      if (cardIndex >= cards.length) cardIndex = 0;
      const card = cards[cardIndex];
      let html = '<div class="tt-picker"><div class="tt-picker-nav">'
        + '<button type="button" class="tt-btn" data-tt-card-nav="-1" aria-label="Previous card">◀</button>'
        + '<span class="tt-picker-count">Topic card ' + (cardIndex + 1) + " / " + cards.length + "</span>"
        + '<button type="button" class="tt-btn" data-tt-card-nav="1" aria-label="Next card">▶</button>'
        + "</div><div class=\"tt-topics\">";
      card.topics.forEach((topic) => {
        const selected = selectedTopicId === topic.id;
        html += '<div class="tt-topic-choice' + (selected ? " is-selected" : "") + '" ' + ATTR + '="topic_choice">'
          + '<button type="button" class="tt-choice-btn" data-tt-topic="' + esc(topic.id) + '" aria-pressed="' + selected + '">'
          + '<span class="tt-choice-prompt">' + esc(pick(topic.prompt)) + "</span>"
          + '<span class="tt-choice-scale">1 = ' + esc(pick(topic.low)) + " · 10 = " + esc(pick(topic.high))
          + (topic.captain_sits_out ? " · captain sits out" : "") + "</span></button>";
        if (selected) {
          html += '<div class="tt-choice-overlay">'
            + '<button type="button" class="tt-btn tt-primary" data-tt-pick="' + esc(topic.id) + '">Pick</button>'
            + '<button type="button" class="tt-btn" data-tt-cancel="1">Cancel</button>'
            + "</div>";
        }
        html += "</div>";
      });
      return html + "</div></div>";
    }

    function renderTopic() {
      const node = byId("Topic");
      if (view.stage === "topic_pick") {
        node.innerHTML = pickerMarkup();
        return;
      }
      node.innerHTML = view.topic ? topicMarkup(view.topic) : "";
    }

    function renderAnswer() {
      const section = byId("Answer");
      const active = view.stage === "answering";
      section.classList.toggle("hidden", !active);
      if (!active) return;
      const mine = me();
      const answering = !!mine && mine.is_answerer;
      const submitted = !!mine && mine.submitted;
      const form = byId("AnswerForm");
      const number = byId("Number");
      const note = byId("AnswerNote");
      if (!answering) {
        form.classList.add("hidden");
        number.innerHTML = '<span class="tt-number-big">—</span><span>You are the captain and do not answer this topic.</span>';
        note.textContent = "Read the two ends of the scale above. You will sort the answers next.";
        return;
      }
      number.innerHTML = '<span class="tt-number-big">' + esc(view.your_number ?? "?") + "</span>"
        + "<span>Your secret number · 1 = " + esc(pick(view.topic && view.topic.low)) + " · 10 = " + esc(pick(view.topic && view.topic.high)) + "</span>";
      form.classList.toggle("hidden", submitted);
      if (!submitted && answerInput.value !== draft && document.activeElement !== answerInput) answerInput.value = draft;
      note.textContent = submitted
        ? "Answer locked: " + answerLabel(view.your_answer)
        : "Everyone's answers appear together once all of them are in. Playing in person? Say it aloud and submit without typing.";
    }

    function renderPlayers() {
      const node = byId("Players");
      const show = !REVEALED.includes(view.stage);
      node.classList.toggle("hidden", !show);
      if (!show) {
        node.replaceChildren();
        return;
      }
      node.innerHTML = players().map((entry) => {
        const tags = [];
        if (entry.is_captain) tags.push('<span class="tt-tag is-captain" ' + TIP + '="Captain">👑</span>');
        if (entry.player_id === view.you) tags.push('<span class="tt-tag">YOU</span>');
        if (entry.is_bot) tags.push('<span class="tt-tag">BOT</span>');
        let state = "";
        if (view.stage === "answering") {
          if (!entry.is_answerer) state = '<span class="tt-player-state" ' + TIP + '="Captain sits out this topic">sits out</span>';
          else if (entry.submitted) state = '<span class="tt-player-state" ' + TIP + '="Answer submitted">✓</span>';
          else state = '<span class="tt-player-state" ' + TIP + '="Still writing">…</span>';
        }
        const classes = ["tt-player"];
        if (entry.player_id === view.you) classes.push("is-you");
        if (entry.submitted) classes.push("is-done");
        return '<span class="' + classes.join(" ") + '">' + marker(entry.player_id)
          + '<span class="tt-name">' + esc(entry.name) + "</span>" + tags.join("") + state + "</span>";
      }).join("");
    }

    function orderingMarkup() {
      const captain = isCaptain();
      const targets = view.targets || [];
      const order = captain ? orderDraft : (view.order_preview || []);
      const topic = view.topic;
      let html = "";
      if (topic) {
        html += '<div class="tt-lane-ends"><span>1 = ' + esc(pick(topic.low)) + "</span><span>10 = " + esc(pick(topic.high)) + "</span></div>";
      }
      html += '<ol class="tt-lane" ' + ATTR + '="lane" style="--tt-slots:' + Math.max(targets.length, 1) + '">';
      targets.forEach((pid, index) => {
        const ranked = order[index] ? player(order[index]) : null;
        html += '<li class="tt-slot' + (ranked ? " is-filled" : "") + '"><span class="tt-slot-rank">' + (index + 1) + "</span>";
        if (ranked) {
          html += '<span class="tt-slot-line">' + marker(ranked.player_id) + '<span class="tt-name">' + esc(ranked.name) + "</span></span>"
            + answerSpan("tt-slot-answer", ranked.answer);
        } else {
          html += '<span class="tt-slot-line">—</span>';
        }
        html += "</li>";
      });
      html += "</ol><div class=\"tt-cards\">";
      targets.forEach((pid) => {
        const entry = player(pid);
        if (!entry) return;
        const rank = order.indexOf(pid);
        const inner = '<span class="tt-card-head">' + marker(pid) + '<span class="tt-name">' + esc(entry.name) + "</span>"
          + (pid === view.you ? '<span class="tt-tag">YOU</span>' : "")
          + (entry.is_bot ? '<span class="tt-tag">BOT</span>' : "")
          + (rank >= 0 ? '<span class="tt-rank" ' + TIP + '="Position in the captain\'s order">' + (rank + 1) + "</span>" : "")
          + "</span>" + answerSpan("tt-card-answer", entry.answer);
        if (captain) {
          html += '<button type="button" class="tt-card" data-tt-target="' + esc(pid) + '" aria-pressed="' + (rank >= 0) + '" '
            + ATTR + '="card" style="--tt-color:' + colorOf(pid) + '">' + inner + "</button>";
        } else {
          html += '<div class="tt-card" ' + ATTR + '="card" style="--tt-color:' + colorOf(pid) + '">' + inner + "</div>";
        }
      });
      const ownCaptain = player(view.captain_id);
      if (ownCaptain && ownCaptain.is_answerer) {
        html += '<div class="tt-card is-reference" ' + ATTR + '="card" style="--tt-color:' + colorOf(ownCaptain.player_id) + '">'
          + '<span class="tt-card-head">' + marker(ownCaptain.player_id) + '<span class="tt-name">' + esc(ownCaptain.name) + "</span>"
          + '<span class="tt-tag is-captain" ' + TIP + '="Captain">👑</span><span class="tt-tag">not ranked</span></span>'
          + answerSpan("tt-card-answer", ownCaptain.answer) + "</div>";
      }
      html += "</div>";
      const complete = targets.length > 0 && order.length === targets.length;
      if (captain) {
        html += '<div class="tt-actions">'
          + '<button type="button" class="tt-btn tt-primary" data-tt-reveal="1" ' + ATTR + '="reveal_button" aria-disabled="' + (!complete) + '">Reveal cards</button>'
          + '<span class="tt-note">' + order.length + " / " + targets.length + " ranked · tap a ranked card again to take it back</span>"
          + "</div>";
      } else {
        html += '<p class="tt-note">' + esc(nameOf(view.captain_id)) + " is sorting. The row above follows their draft.</p>";
      }
      return html;
    }

    function renderBoard() {
      const node = byId("Board");
      if (view.stage !== "ordering") {
        node.classList.add("hidden");
        node.replaceChildren();
        return;
      }
      node.classList.remove("hidden");
      node.innerHTML = orderingMarkup();
    }

    function renderResults() {
      const node = byId("Results");
      const show = REVEALED.includes(view.stage);
      node.classList.toggle("hidden", !show);
      if (!show) {
        node.replaceChildren();
        return;
      }
      const results = view.round_results || [];
      const result = view.round_result || results[results.length - 1];
      if (!result) {
        node.replaceChildren();
        return;
      }
      const final = view.stage !== "round_summary";
      let html = "";
      if (final) {
        html += '<p class="tt-banner ' + (view.team_won ? "is-win" : "is-loss") + '">'
          + (view.team_won ? "The team wins!" : "No unicorns left, the team loses.") + "</p>";
        html += '<p class="tt-note">' + (view.team_won
          ? view.tokens_left + " of " + view.tokens_total + " unicorns still standing after " + results.length + " rounds."
          : "The last unicorn flipped in round " + result.round + ".") + "</p>";
      }
      html += "<h3>Round " + result.round + " reveal</h3>";
      if (result.topic) html += '<p class="tt-note">' + esc(pick(result.topic.prompt)) + "</p>";
      html += '<p class="tt-note">' + result.mistakes + " mistake" + (result.mistakes === 1 ? "" : "s")
        + " · " + result.tokens_lost + " unicorn" + (result.tokens_lost === 1 ? "" : "s") + " lost"
        + " · " + result.tokens_left + " / " + result.tokens_total + " left"
        + (result.truncated ? " · reveal stopped because the last unicorn flipped" : "") + "</p>";
      const revealed = result.reveal || [];
      html += '<ol class="tt-reveal">';
      revealed.forEach((entry, index) => {
        const who = player(entry.player_id);
        const classes = ["tt-reveal-row"];
        if (entry.mistake) classes.push("is-mistake");
        if (entry.player_id === view.you) classes.push("is-you");
        html += '<li class="' + classes.join(" ") + '"><span class="tt-reveal-pos">' + (index + 1) + "</span>"
          + '<span class="tt-reveal-main"><span class="tt-slot-line">' + marker(entry.player_id)
          + '<span class="tt-name">' + esc(who ? who.name : "Player") + "</span>"
          + (entry.player_id === view.you ? '<span class="tt-tag">YOU</span>' : "")
          + (entry.mistake ? "<span " + TIP + '="Lower than the card before it">💩</span>' : "")
          + "</span>" + answerSpan("tt-reveal-answer", entry.answer) + "</span>"
          + '<span class="tt-reveal-num">' + esc(entry.number) + "</span></li>";
      });
      (result.unrevealed || []).forEach((pid, offset) => {
        const who = player(pid);
        html += '<li class="tt-reveal-row"><span class="tt-reveal-pos">' + (revealed.length + offset + 1) + "</span>"
          + '<span class="tt-reveal-main"><span class="tt-slot-line">' + marker(pid)
          + '<span class="tt-name">' + esc(who ? who.name : "Player") + '</span></span>'
          + answerSpan("tt-reveal-answer", who ? who.answer : "") + "</span>"
          + '<span class="tt-reveal-num is-hidden">not flipped</span></li>';
      });
      html += "</ol>";
      if ((result.correct_order || []).length) {
        html += '<p class="tt-note">Correct order: ' + result.correct_order.map((pid) => esc(nameOf(pid))).join(" → ") + "</p>";
      }
      if (final) {
        html += '<table class="tt-rounds"><thead><tr><th>Round</th><th>Topic</th><th>Captain</th><th>Mistakes</th><th>Unicorns left</th></tr></thead><tbody>';
        results.forEach((entry) => {
          html += '<tr><th scope="row">' + entry.round + "</th><td>" + esc(entry.topic ? pick(entry.topic.prompt) : "") + "</td>"
            + "<td>" + esc(nameOf(entry.captain_id)) + "</td><td>" + entry.mistakes + "</td>"
            + "<td>" + entry.tokens_left + " / " + entry.tokens_total + "</td></tr>";
        });
        html += "</tbody></table>";
      }
      html += '<div class="tt-actions">';
      if (view.stage === "round_summary" && (view.legal_actions || []).includes("next_round")) {
        html += '<button type="button" class="tt-btn tt-primary" data-tt-next="1" ' + ATTR + '="next_round">Next Round</button>';
      }
      if (view.stage === "final_review" && (view.legal_actions || []).includes("confirm_end")) {
        html += '<button type="button" class="tt-btn tt-primary" data-tt-confirm-end="1" ' + ATTR + '="confirm_end">Confirm results</button>';
      }
      if (view.stage === "game_over") {
        html += '<button type="button" class="tt-btn tt-primary" data-tt-play-again="1" ' + ATTR + '="play_again">Play Again</button>';
      }
      html += "</div>";
      if (view.stage !== "game_over") {
        const readyNames = (view.ready || []).map((pid) =>
          '<span class="tt-player">' + marker(pid) + '<span class="tt-name">' + esc(nameOf(pid)) + "</span></span>").join("");
        html += '<div class="tt-ready"><span>' + (view.ready || []).length + " / " + view.ready_total + " confirmed</span>" + readyNames + "</div>";
      }
      node.innerHTML = html;
    }

    function renderHistory() {
      const list = byId("History");
      const results = (view.round_results || []).slice().reverse();
      list.innerHTML = results.length ? results.map((entry) =>
        "<li>R" + entry.round + " · " + esc(entry.topic ? pick(entry.topic.prompt) : "")
        + " · " + esc(nameOf(entry.captain_id)) + " · " + entry.mistakes + " mistake" + (entry.mistakes === 1 ? "" : "s")
        + " · " + entry.tokens_left + "/" + entry.tokens_total + " unicorns left</li>").join("")
        : "<li>No rounds finished yet.</li>";
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      renderStatus();
      renderTopic();
      renderAnswer();
      renderPlayers();
      renderBoard();
      renderResults();
      renderHistory();
      const needs = (view.legal_actions || []).length > 0 && !view.game_over;
      document.body.classList.toggle("tt-needs-action", needs);
      hint.refresh();
      if (explain.refresh) explain.refresh();
    }

    function flash(text) {
      flashText = text;
      renderStatus();
    }

    function send(action) {
      if (!can(action.type)) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      flashText = null;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => {
        busy = false;
        render();
      }, 4000);
    }

    function queuePreview() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        if (!view || view.stage !== "ordering" || !isCaptain()) return;
        if (!(view.legal_actions || []).includes("preview_order")) return;
        socket.emit("game:action", { action: { type: "preview_order", step: view.step, order: orderDraft.slice() } });
      }, 220);
    }

    function toggleTarget(pid) {
      if (view.stage !== "ordering" || !isCaptain()) return;
      const index = orderDraft.indexOf(pid);
      if (index >= 0) orderDraft.splice(index, 1);
      else orderDraft.push(pid);
      renderBoard();
      queuePreview();
    }

    function reveal() {
      const targets = view.targets || [];
      if (orderDraft.length !== targets.length) {
        flash("Rank every answer before revealing.");
        return;
      }
      send({ type: "submit_order", order: orderDraft.slice() });
    }

    function playAgain() {
      if (busy) return;
      busy = true;
      const config = view && view.config
        ? { rounds: view.config.rounds, language: view.config.language }
        : {};
      socket.emit("room:start", { room_id: activeRoom, config: config });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => {
        busy = false;
        render();
      }, 5000);
    }

    function showTip(text, anchor) {
      const tip = byId("Tooltip");
      if (!tip || !text) return;
      tip.textContent = text;
      tip.classList.remove("hidden");
      const box = anchor.getBoundingClientRect();
      const width = tip.offsetWidth || 180;
      const height = tip.offsetHeight || 32;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
      const top = box.top - height - 6 >= 8 ? box.top - height - 6 : Math.min(window.innerHeight - height - 8, box.bottom + 6);
      tip.style.left = left + "px";
      tip.style.top = top + "px";
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 3000);
    }

    function hideTip() {
      const tip = byId("Tooltip");
      if (tip) tip.classList.add("hidden");
    }

    function reset() {
      hint.close();
      help.close();
      explain.exit();
      hideTip();
      document.querySelectorAll("dialog.obg-explain-dialog[open]").forEach((dialog) => dialog.close());
      view = null;
      activeRoom = null;
      busy = false;
      cardIndex = 0;
      selectedTopicId = null;
      orderDraft = [];
      draft = "";
      flashText = null;
      clearTimeout(requestTimer);
      clearTimeout(previewTimer);
      document.body.classList.remove("tt-needs-action");
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
        && currentRoomState.room_id !== data.room_id) return;
      const previous = view;
      if (activeRoom !== data.room_id) {
        reset();
        activeRoom = data.room_id;
      }
      view = data.view;
      busy = false;
      flashText = null;
      clearTimeout(requestTimer);
      hideTip();
      const stageChanged = !previous || previous.stage !== view.stage || previous.round !== view.round;
      if (stageChanged) {
        selectedTopicId = null;
        if (view.stage === "topic_pick") {
          cardIndex = 0;
          orderDraft = [];
          draft = "";
        }
      }
      if (view.stage === "ordering") {
        if (stageChanged || !orderDraft.length) orderDraft = (view.order_preview || []).slice();
      } else {
        orderDraft = [];
      }
      render();
    }

    function syncConfig(room) {
      if (configRoomId === room.room_id) return;
      configRoomId = room.room_id;
      const config = room.game_config || {};
      const rounds = Number(config.rounds);
      if (roundsSelect && (rounds === 3 || rounds === 5 || rounds === 7)) roundsSelect.value = String(rounds);
      if (languageSelect && (config.language === "en" || config.language === "zh")) languageSelect.value = config.language;
    }

    function syncRoom(room) {
      const mine = !!room && room.game_type === GAME_ID;
      const inLobby = !room || room.status === "lobby";
      if (!mine || inLobby) reset();
      if (mine) syncConfig(room);
      window.updateTopTenConfigUI();
    }

    window.getTopTenConfig = () => ({
      rounds: Number.parseInt(roundsSelect ? roundsSelect.value : "5", 10) || 5,
      language: languageSelect && languageSelect.value === "en" ? "en" : "zh"
    });
    window.updateTopTenConfigUI = () => {
      const box = document.getElementById(PREFIX + "ConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };

    answerInput.addEventListener("input", () => { draft = answerInput.value; });
    answerForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!can("submit_answer")) return;
      // An empty box is a valid submission for tables playing in person.
      const answer = answerInput.value.trim();
      if (/^\d+$/.test(answer)) {
        flash("Answer with an idea, not your number.");
        return;
      }
      draft = answer;
      send({ type: "submit_answer", answer: answer });
    });

    byId("HintBtn").addEventListener("click", () => hint.open());
    byId("HelpBtn").addEventListener("click", () => { hint.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hint.close(); help.close(); hideTip(); explain.toggle(); });

    panel.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      suppressClick = false;
    });
    document.addEventListener("pointermove", (event) => {
      if (gesture && gesture.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => {
      suppressClick = !!(gesture && gesture.moved);
      gesture = null;
    }, true);

    panel.addEventListener("click", (event) => {
      if (event.target.closest("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const target = event.target;
      const nav = target.closest("[data-tt-card-nav]");
      if (nav) {
        const cards = view ? view.remaining_cards || [] : [];
        if (cards.length) {
          cardIndex = (cardIndex + Number(nav.dataset.ttCardNav) + cards.length) % cards.length;
          selectedTopicId = null;
          renderTopic();
        }
        return;
      }
      const pickButton = target.closest("[data-tt-pick]");
      if (pickButton) {
        const card = view ? (view.remaining_cards || [])[cardIndex] : null;
        if (card && can("pick_topic")) {
          selectedTopicId = null;
          send({ type: "pick_topic", card_id: card.id, topic_id: pickButton.dataset.ttPick });
        }
        return;
      }
      if (target.closest("[data-tt-cancel]")) {
        selectedTopicId = null;
        renderTopic();
        return;
      }
      const choice = target.closest("[data-tt-topic]");
      if (choice) {
        selectedTopicId = selectedTopicId === choice.dataset.ttTopic ? null : choice.dataset.ttTopic;
        renderTopic();
        return;
      }
      const card = target.closest("[data-tt-target]");
      if (card) {
        toggleTarget(card.dataset.ttTarget);
        return;
      }
      if (target.closest("[data-tt-reveal]")) {
        reveal();
        return;
      }
      if (target.closest("[data-tt-next]")) {
        send({ type: "next_round" });
        return;
      }
      if (target.closest("[data-tt-confirm-end]")) {
        send({ type: "confirm_end" });
        return;
      }
      if (target.closest("[data-tt-play-again]")) {
        playAgain();
        return;
      }
      const tip = target.closest("[" + TIP + "]");
      if (tip && !target.closest("button") && !window.matchMedia("(hover: hover)").matches) {
        showTip(tip.dataset.ttTip, tip);
        return;
      }
      if (selectedTopicId && !target.closest("button, .tt-topic-choice, form, details, label, input")) {
        selectedTopicId = null;
        renderTopic();
      }
    }, true);

    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest("[" + TIP + "]");
      if (node) showTip(node.dataset.ttTip, node);
    });
    panel.addEventListener("pointerout", (event) => {
      const node = event.target.closest("[" + TIP + "]");
      if (node && !(event.relatedTarget && node.contains(event.relatedTarget))) hideTip();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hint.isOpen() || explain.isActive()) return;
      if (document.querySelector("dialog[open]")) return;
      hideTip();
      if (selectedTopicId) {
        selectedTopicId = null;
        if (view) renderTopic();
      }
    });
    window.addEventListener("scroll", hideTip, true);

    window.renderTopTenGameState = renderState;
    window.showTopTenHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) reset();
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.topTenDebug = {
      snapshot: () => ({
        stage: view ? view.stage : null,
        round: view ? view.round : 0,
        roundsTotal: view ? view.rounds_total : 0,
        tokensLeft: view ? view.tokens_left : 0,
        tokensTotal: view ? view.tokens_total : 0,
        you: view ? view.you : null,
        captainId: view ? view.captain_id : null,
        legal: view ? view.legal_actions || [] : [],
        ready: view ? view.ready || [] : [],
        readyTotal: view ? view.ready_total : 0,
        teamWon: view ? view.team_won : null,
        gameOver: view ? view.game_over : false,
        yourNumber: view ? view.your_number : null,
        yourAnswer: view ? view.your_answer : null,
        orderDraft: orderDraft.slice(),
        orderPreview: view ? view.order_preview || [] : [],
        selectedTopicId: selectedTopicId,
        cardIndex: cardIndex,
        busy: busy,
        topicId: view && view.topic ? view.topic.id : null,
        remainingCards: view ? (view.remaining_cards || []).length : 0,
        players: players().map((entry) => ({
          id: entry.player_id,
          name: entry.name,
          isBot: entry.is_bot,
          isCaptain: entry.is_captain,
          submitted: entry.submitted,
          number: entry.number,
          answer: entry.answer
        }))
      })
    };

    socket.on("room:state", syncRoom);
    socket.on("system:error", (payload) => {
      if (!busy) return;
      busy = false;
      clearTimeout(requestTimer);
      flashText = (payload && payload.message) || "That did not work. Try again.";
      if (view) render();
    });

    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    window.updateTopTenConfigUI();

  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
