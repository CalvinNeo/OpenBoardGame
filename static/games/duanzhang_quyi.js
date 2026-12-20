(function () {
  "use strict";

  // Duanzhang Quyi (断章取义). Two drawers secretly agree on one two-character
  // word from 36 table words and each sketch one character. Everyone else
  // guesses from the same 36 words in up to three tries. Failed tries unlock
  // hint 1 (drawing order) and hint 2 (corner colour of the target word).

  const GAME_ID = "duanzhang_quyi";
  const EXPLAIN_ATTR = "data-duanzhang-quyi-explain";
  const TIP_ATTR = "data-duanzhang-quyi-tip";
  const DEFAULT_MAX_GUESS_ROUNDS = 3;
  const PENDING_TIMEOUT_MS = 8000;
  const TIMER_STEP_MS = 250;

  const SLOT_COLORS = ["blue", "yellow", "pink", "orange"];
  const SLOT_COLOR_HEX = { blue: "#2563eb", yellow: "#eab308", pink: "#db2777", orange: "#ea580c" };
  const SLOT_COLOR_NAME = { blue: "Blue", yellow: "Yellow", pink: "Pink", orange: "Orange" };

  const PEN_COLORS = [
    { key: "black", hex: "#111827", label: "Black" },
    { key: "red", hex: "#dc2626", label: "Red" },
    { key: "orange", hex: "#ea580c", label: "Orange" },
    { key: "green", hex: "#16a34a", label: "Green" },
    { key: "blue", hex: "#2563eb", label: "Blue" },
    { key: "purple", hex: "#7c3aed", label: "Purple" },
    { key: "brown", hex: "#92400e", label: "Brown" },
    { key: "gray", hex: "#6b7280", label: "Gray" }
  ];
  const BRUSHES = [
    { key: "s", label: "S", size: 3 },
    { key: "m", label: "M", size: 6 },
    { key: "l", label: "L", size: 11 }
  ];
  const SEAT_SHAPES = ["circle", "diamond", "triangle", "square"];
  const SEAT_COLORS = ["#245ecc", "#a94d10", "#16805b", "#8b4abb"];
  const PHASE_LABELS = { select: "Pick a word", draw: "Draw", guess: "Guess", round_over: "Round over", final: "Final" };

  const byId = (id) => document.getElementById(id);

  const memoriesBtn = byId("duanzhangQuyiMemoriesBtn");
  const hintButton = byId("duanzhangQuyiHintBtn");
  const helpButton = byId("duanzhangQuyiHelpBtn");
  const explainButton = byId("duanzhangQuyiExplainBtn");
  const configBox = byId("duanzhangQuyiConfigBox");
  const lengthRow = byId("duanzhangQuyiLengthRow");
  const lengthSelect = byId("duanzhangQuyiLengthSelect");
  const timerRow = byId("duanzhangQuyiTimerRow");
  const timerSelect = byId("duanzhangQuyiTimerSelect");
  const lobbyEl = byId("duanzhangQuyiLobby");
  const tableEl = byId("duanzhangQuyiTable");
  const phaseEl = byId("duanzhangQuyiPhase");
  const roundEl = byId("duanzhangQuyiRound");
  const totalRoundsEl = byId("duanzhangQuyiTotalRounds");
  const guessChip = byId("duanzhangQuyiGuessChip");
  const guessRoundEl = byId("duanzhangQuyiGuessRound");
  const timerChip = byId("duanzhangQuyiTimerChip");
  const timerEl = byId("duanzhangQuyiTimer");
  const playersEl = byId("duanzhangQuyiPlayers");
  const bannerEl = byId("duanzhangQuyiBanner");
  const mainEl = byId("duanzhangQuyiMain");
  const leftEl = byId("duanzhangQuyiLeft");
  const boardsEl = byId("duanzhangQuyiBoards");
  const hintsEl = byId("duanzhangQuyiHints");
  const studioEl = byId("duanzhangQuyiStudio");
  const promptCharEl = byId("duanzhangQuyiPromptChar");
  const promptWordEl = byId("duanzhangQuyiPromptWord");
  const slotTabsEl = byId("duanzhangQuyiSlotTabs");
  const canvases = [byId("duanzhangQuyiCanvas0"), byId("duanzhangQuyiCanvas1")];
  const contexts = canvases.map((canvas) => (canvas && canvas.getContext ? canvas.getContext("2d") : null));
  const clearConfirmEl = byId("duanzhangQuyiClearConfirm");
  const clearCancelBtn = byId("duanzhangQuyiClearCancelBtn");
  const clearConfirmBtn = byId("duanzhangQuyiClearConfirmBtn");
  const colorsEl = byId("duanzhangQuyiColors");
  const brushesEl = byId("duanzhangQuyiBrushes");
  const eraserBtn = byId("duanzhangQuyiEraserBtn");
  const clearBtn = byId("duanzhangQuyiClearBtn");
  const submitDrawBtn = byId("duanzhangQuyiSubmitDrawBtn");
  const resultEl = byId("duanzhangQuyiResult");
  const gridEl = byId("duanzhangQuyiGrid");
  const actionsEl = byId("duanzhangQuyiActions");
  const logEl = byId("duanzhangQuyiLog");
  const logCountEl = byId("duanzhangQuyiLogCount");
  const logBodyEl = byId("duanzhangQuyiLogBody");
  const finalEl = byId("duanzhangQuyiFinal");
  const tooltipEl = byId("duanzhangQuyiTooltip");
  const panelEl = byId("duanzhangQuyiPanel");

  // --- state ---------------------------------------------------------------

  let view = null;
  let renderedRoomId = null;
  let configRoomId = null;
  let lastRound = null;
  let lastPhase = null;
  let lastGuessRound = null;

  let selection = null;             // word index waiting for an in-place confirm
  let dismissedProposalKey = null;  // partner proposal mask hidden by the player
  let pendingAction = null;
  let pendingSlot = null;
  let pendingTimer = null;

  let activeSlot = 0;
  let canvasPrepared = [null, null];
  let penKey = PEN_COLORS[0].key;
  let penColor = PEN_COLORS[0].hex;
  let brushKey = "m";
  let erasing = false;
  let strokeSlot = null;
  let strokePointerId = null;
  let clearOpen = false;

  const slotStartedAt = [null, null];
  let serverClockUsed = false;
  let timerHandle = null;

  let tooltipTimer = null;
  let tooltipGesture = null;

  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;
  let widgetsReady = false;

  // --- small helpers -------------------------------------------------------

  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((key) => {
        const value = attrs[key];
        if (value == null || value === false) return;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else node.setAttribute(key, value === true ? "" : String(value));
      });
    }
    const list = Array.isArray(children) ? children : (children == null ? [] : [children]);
    list.forEach((child) => {
      if (child == null || child === false) return;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }

  function roomState() { return typeof currentRoomState !== "undefined" ? currentRoomState : null; }
  function activeGameType() { return typeof currentGameType !== "undefined" ? currentGameType : null; }
  function activeRoomId() { return typeof roomId !== "undefined" ? roomId : null; }

  function maxGuessRounds() {
    return view && view.max_guess_rounds ? view.max_guess_rounds : DEFAULT_MAX_GUESS_ROUNDS;
  }
  function isDrawer() { return !!view && view.your_role === "drawer"; }
  function soloDrawer() { return !!view && Array.isArray(view.drawers) && view.drawers.length === 1; }
  function partnerNames() {
    if (!view) return "";
    return (view.drawers || []).filter((drawer) => drawer.player_id !== view.you)
      .map((drawer) => drawer.name || drawer.player_id).join(", ");
  }
  function pendingSlots() {
    if (!view || view.phase !== "draw" || !view.target || !Array.isArray(view.target.your_slots)) return [];
    const done = new Set((view.your_boards || []).map((board) => board.slot));
    return view.target.your_slots.filter((slot) => !done.has(slot));
  }
  function wordText(index) {
    if (index == null || !view) return "";
    const entry = (view.cards || []).find((item) => item.index === index);
    return entry ? entry.text : "";
  }
  function formatPoints(value) {
    const amount = Number(value) || 0;
    return amount > 0 ? "+" + amount : String(amount);
  }
  function pointsClass(value) {
    const amount = Number(value) || 0;
    return amount > 0 ? " is-plus" : (amount < 0 ? " is-minus" : "");
  }

  // --- Help / Explain / Hint ----------------------------------------------

  const DUANZHANG_QUYI_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "断章取义", en: "Duanzhang Quyi" },
    basic: {
      win: {
        zh: "猜词者要在三轮内从桌面 36 个词里找出目标词。第 1 轮猜中得 2 分，第 2、3 轮猜中各得 1 分。全部轮次结束后分数最高的人获胜，出题人不参与得分。",
        en: "Guessers try to find the secret word among the 36 words on the table within three tries. A correct answer scores 2 points on try 1 and 1 point on tries 2 and 3. The highest total after the last round wins, and drawers never score."
      },
      turn: {
        zh: "每轮两位出题人先从 36 个词里暗中商定一个二字词，各画其中一个字，然后其余玩家同时从同一批词里选答案。",
        en: "Each round two drawers secretly agree on one two-character word from the 36 words, and each sketches one of its characters. Everyone else then picks an answer from the same words at the same time."
      },
      key: {
        zh: "两幅画各代表一个字，要合起来读成一个词。没人猜中时两位出题人各扣 1 分，所以画得让人认得出比画得漂亮更重要。",
        en: "Each picture stands for one character, and together they spell one word. When nobody guesses it both drawers lose 1 point, so a readable sketch matters more than a pretty one."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程与轮数", en: "Flow and rounds" },
        html: {
          zh: "<p>每轮开始时桌上铺开 9 张词卡，每张 4 个词，一共 36 个词，四角分别是蓝、黄、粉、橙四种颜色。</p>"
            + "<p>三人以上每轮有两位出题人，两人局则由一位出题人独自画两个字。</p>"
            + "<p>每位玩家作画两次后游戏结束。标准设置下轮数等于人数，加长设置下每人作画四次。</p>"
            + "<p>每轮结束会暂停并公开答案，所有人按 Next Round 后才进入下一轮。</p>"
            + "<p>卡住时点提示按钮(💡)，它会按当前阶段列出先做什么和原因。</p>",
          en: "<p>Every round deals 9 word cards with 4 words each, so 36 words in total, and their corners carry four colours: blue, yellow, pink and orange.</p>"
            + "<p>With three or more players each round has two drawers. In a two-player game one drawer sketches both characters alone.</p>"
            + "<p>The game ends once every player has drawn twice. Standard length gives one round per player, and the long setting lets everyone draw four times.</p>"
            + "<p>Each round ends with a pause that reveals the answer, and the next round starts only after everyone presses Next Round.</p>"
            + "<p>When you are stuck, press the Hint button (💡) for a ranked list of what to do next and why.</p>"
        }
      },
      {
        id: "select",
        label: { zh: "选词与分工", en: "Choosing the word" },
        html: {
          zh: "<p>出题人要点同一个词，并各自选画第 1 个还是第 2 个字。猜词者看不到你们选了什么。</p>"
            + "<p>点一张词卡后，卡片上会弹出原地确认。你选好要画的字后按确认，同伴会看到你的提议，可以按 Accept 接受，也可以自己另点一个词。</p>"
            + "<p>点空白处或按 Esc 可以取消当前选择。</p>",
          en: "<p>The drawers must land on the same word and each choose whether to draw its 1st or 2nd character. Guessers cannot see what you pick.</p>"
            + "<p>Tap a word card and an in-place confirmation opens on that card. Confirm the character you will draw and your partner sees the proposal, then presses Accept or taps a different word.</p>"
            + "<p>Tap anywhere else or press Esc to drop the current selection.</p>"
        }
      },
      {
        id: "draw",
        label: { zh: "作画", en: "Drawing" },
        html: {
          zh: "<p>画布上方写着你要画的那个字。只能画图形，不能写汉字、字母或数字。</p>"
            + "<p>Color 换颜色，Brush 的 S、M、L 换粗细，Eraser 是橡皮，Clear 会先在画布里确认再清空。</p>"
            + "<p>按 Submit Drawing 交卷，交完不能再改。两幅画都交齐后一起公开给猜词者，左右顺序会打乱。</p>"
            + "<p>房间开启作画限时时，Time 归零会自动交卷。</p>",
          en: "<p>The character you must draw is shown above the canvas. Draw shapes only, with no characters, letters or numbers.</p>"
            + "<p>Color switches the pen colour, Brush S, M and L switch the width, Eraser rubs strokes back to white, and Clear asks for confirmation inside the canvas before wiping it.</p>"
            + "<p>Press Submit Drawing to hand it in. It cannot be changed afterwards, and both drawings are revealed together once they are in, with their left-to-right order shuffled.</p>"
            + "<p>If the room enables a drawing timer, the canvas submits itself when Time reaches zero.</p>"
        }
      },
      {
        id: "guess",
        label: { zh: "猜词与提示", en: "Guessing and hints" },
        html: {
          zh: "<p>猜词者同时作答。点一个词再按 Guess 确认，也可以按 Pass 放弃这一轮。</p>"
            + "<p>一轮里只要有人猜中，本轮立刻结束并公开答案。</p>"
            + "<p>第 1 轮全员猜错会打开提示一，告诉你哪幅画是第 1 个字。第 2 轮全员猜错会打开提示二，告诉你目标词所在格的角标颜色。</p>"
            + "<p>猜错的词会被划掉，之后不能再选。三轮都没人猜中，两位出题人各扣 1 分。</p>",
          en: "<p>Guessers answer at the same time. Tap a word and press Guess to confirm it, or press Pass to skip this try.</p>"
            + "<p>As soon as someone guesses correctly the round ends and the answer is revealed.</p>"
            + "<p>If every guesser is wrong on try 1, hint 1 opens and shows which drawing is the 1st character. If try 2 also fails for everyone, hint 2 opens and shows the corner colour of the target word.</p>"
            + "<p>Wrong words are crossed out and cannot be chosen again. If nobody finds the word in three tries, both drawers lose 1 point.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "计分与终局", en: "Scoring and ending" },
        html: {
          zh: "<p>第 1 轮猜中得 2 分，第 2、3 轮猜中得 1 分。出题人不参与得分。</p>"
            + "<p>终局面板列出每位玩家的总分、每轮得分明细和每一轮的答案回顾。</p>"
            + "<p>所有人按 Finish Review 后才能 Play Again。面板顶部的 📜 按钮（Download Memories）可以把这一局的词、画和猜词记录存成一份可离线打开的 HTML 文件。</p>",
          en: "<p>A correct guess on try 1 scores 2 points, and on tries 2 and 3 it scores 1 point. Drawers never score.</p>"
            + "<p>The final panel lists every player's total, their points round by round and the answer of every round.</p>"
            + "<p>Play Again unlocks only after everyone presses Finish Review. The 📜 button in the panel header (Download Memories) saves the words, drawings and guesses of the game as one offline HTML file.</p>"
        }
      }
    ]
  };

  const DUANZHANG_QUYI_EXPLAIN = {
    game_title: {
      zh: "断章取义。两位出题人各画一个字，其余人从桌面 36 个词里猜出这个词。",
      en: "Duanzhang Quyi. Two drawers each sketch one character and everyone else finds the word among the 36 words on the table."
    },
    hint: {
      zh: "提示按钮(💡)。按当前阶段列出先做什么和原因，不会泄露答案。",
      en: "Hint button (💡). Lists what to do first for the current stage and why, without revealing the answer."
    },
    phase: {
      zh: "当前阶段。Pick a word 是选词，Draw 是作画，Guess 是猜词，Round over 是本轮结算，Final 是终局。",
      en: "The current stage: Pick a word, Draw, Guess, Round over for the round summary, and Final for the end of the game."
    },
    round: {
      zh: "现在是第几轮，以及这一局一共有多少轮。每轮都会换出题人。",
      en: "Which round is running and how many rounds this game lasts. The drawers change every round."
    },
    guess_round: {
      zh: "本轮第几次猜词，一共三次。第 1 次猜中得 2 分，后两次各得 1 分。",
      en: "Which of the three tries is running. A correct answer on try 1 scores 2 points and the later tries score 1."
    },
    timer: {
      zh: "作画剩余秒数。归零时画布会自动交卷，所以别把细节留到最后。",
      en: "Seconds left for drawing. The canvas submits itself at zero, so do not save the details for last."
    },
    players: {
      zh: "所有玩家的座位标记、姓名、分数和状态。Drawer 是本轮出题人，In 表示已提交，Ready 表示已确认继续。",
      en: "Every player's seat mark, name, score and status. Drawer is drawing this round, In means submitted, and Ready means confirmed to continue."
    },
    banner: {
      zh: "当前阶段一句话说明你该做什么，必要时附带这个阶段能用的按钮。",
      en: "One line telling you what to do in the current stage, with the buttons that stage allows."
    },
    proposal: {
      zh: "同伴提议的目标词和分工。Accept 接受这个词，Counter 关掉它让你另点一个词。",
      en: "The word and split your partner proposes. Accept locks it in, and Counter closes it so you can pick another word."
    },
    boards: {
      zh: "两位出题人的画。猜词时左右顺序是打乱的，提示一打开后才按第 1、2 个字排列。",
      en: "The two drawings. Their left-to-right order is shuffled while guessing and only matches the 1st and 2nd character once hint 1 is open."
    },
    board: {
      zh: "一幅画。猜词阶段只标 A 或 B，结算时标出它是哪个字、谁画的。",
      en: "One drawing. While guessing it is only labelled A or B, and at the reveal it shows which character it is and who drew it."
    },
    hints: {
      zh: "两条提示。提示一是两幅画的先后顺序，提示二是目标词所在格的角标颜色，分别在第 1、2 轮全员猜错后打开。",
      en: "Two hints. Hint 1 is the drawing order and hint 2 is the corner colour of the target word. They open after everyone misses on try 1 and try 2."
    },
    studio: {
      zh: "你的作画区。上方写着你要画的字，画完按 Submit Drawing。",
      en: "Your drawing area. The character to draw is shown above it and Submit Drawing hands it in."
    },
    slot_tabs: {
      zh: "两个字各有一块画布，点这里切换。只有两人局一个人画两个字时出现。",
      en: "Each character has its own canvas. These tabs switch between them and only appear in a two-player game where one person draws both."
    },
    canvas: {
      zh: "画布。按住鼠标或手指拖动就能画线，不能写汉字、字母或数字。",
      en: "The canvas. Drag with the mouse or a finger to draw lines. Characters, letters and numbers are not allowed."
    },
    colors: {
      zh: "画笔颜色，共八种，点色块切换。",
      en: "Eight pen colours. Tap a swatch to switch."
    },
    color_black: { zh: "黑色画笔，也是开局默认的画笔。", en: "The black pen, which is the default." },
    color_red: { zh: "红色画笔。", en: "The red pen." },
    color_orange: { zh: "橙色画笔。", en: "The orange pen." },
    color_green: { zh: "绿色画笔。", en: "The green pen." },
    color_blue: { zh: "蓝色画笔。", en: "The blue pen." },
    color_purple: { zh: "紫色画笔。", en: "The purple pen." },
    color_brown: { zh: "棕色画笔。", en: "The brown pen." },
    color_gray: { zh: "灰色画笔，适合淡一点的辅助线。", en: "The gray pen, useful for lighter guide lines." },
    brush: {
      zh: "笔刷粗细，S 最细，L 最粗。选中哪一档就一直用哪一档画。",
      en: "Brush width. S is the thinnest and L the thickest, and the selected one stays active."
    },
    brush_s: { zh: "最细的笔刷(S)，适合勾小细节。", en: "The thinnest brush (S), good for small details." },
    brush_m: { zh: "中等笔刷(M)，日常画线用这一档。", en: "The medium brush (M), the easiest width for ordinary lines." },
    brush_l: { zh: "最粗的笔刷(L)，适合画轮廓，在小图上更清楚。", en: "The thickest brush (L), best for outlines that stay clear at small sizes." },
    eraser: {
      zh: "橡皮。打开后擦过的地方变回白色，再点一次换回画笔。",
      en: "The eraser. It rubs strokes back to white, and pressing it again returns to the pen."
    },
    clear: {
      zh: "清空画布。会先在画布上弹出确认，选 Clear 才真的清空，Cancel、点空白或 Esc 取消。",
      en: "Wipe the canvas. A confirmation opens over it first: Clear wipes it, while Cancel, an outside tap or Esc keeps it."
    },
    submit_drawing: {
      zh: "把当前画布交出去，交完不能再改。两幅画都交齐后才进入猜词。",
      en: "Hand in the current canvas. It cannot be changed afterwards, and guessing starts once both drawings are in."
    },
    result: {
      zh: "本轮结算。公开答案、每个人的得分变化，以及进入下一轮的按钮。",
      en: "The round summary: the answer, every player's score change and the button that moves on."
    },
    grid: {
      zh: "桌面上的 9 张词卡，共 36 个词。出题人从这里选目标词，猜词者从这里选答案。",
      en: "The 9 word cards on the table, 36 words in total. Drawers pick the target here and guessers pick their answer here."
    },
    card: {
      zh: "一张词卡，上面有 4 个词，每个词的左侧色条对应蓝、黄、粉、橙四种角标颜色。",
      en: "One word card with 4 words. The colour bar beside each word is its corner colour: blue, yellow, pink or orange."
    },
    word: {
      zh: "一个候选词。划掉的是已被猜错排除的词，提示二打开后只高亮同色的词。",
      en: "One candidate word. Crossed-out words were ruled out by wrong guesses, and once hint 2 is open only the matching colour stays highlighted."
    },
    mask: {
      zh: "原地确认框。先看清选中的词，再点按钮提交。点别处或按 Esc 取消。",
      en: "In-place confirmation. Check the selected word, then press the button to submit. Tap elsewhere or press Esc to cancel."
    },
    pass_guess: {
      zh: "这一轮不猜，留到下一轮再猜。划掉的词会帮你缩小范围。",
      en: "Skip this try and guess on the next one. Crossed-out words will have narrowed the field for you."
    },
    guess_log: {
      zh: "本轮所有人的猜词记录，包括谁在哪一轮猜了什么、有没有猜中。",
      en: "Every guess this round: who guessed what on which try and whether it was right."
    },
    final: {
      zh: "终局面板。列出每位玩家的总分、每轮得分和全部轮次的答案回顾。",
      en: "The final panel: every player's total, their points round by round and the answer of every round."
    },
    scoreboard: {
      zh: "一位玩家的总分和每轮得分。绿色是得分，红色是扣分。",
      en: "One player's total and points per round. Green is a gain and red is a loss."
    },
    history: {
      zh: "这一局每一轮的答案、出题人和猜中的人。",
      en: "Each round's answer, its drawers and who guessed it."
    },
    next_round: {
      zh: "确认看完本轮结算。所有玩家都按下后才进入下一轮。",
      en: "Confirm you have read the round summary. The next round starts only after every player presses it."
    },
    confirm_end: {
      zh: "确认看完终局复盘。所有玩家确认后才能 Play Again。",
      en: "Confirm you have read the final review. Play Again unlocks once every player has confirmed."
    },
    memories: {
      zh: "下载这一局的回忆文件，包含每轮的词、两幅画、猜词记录和得分，可离线打开。",
      en: "Download this game's memories: every word, both drawings, the guesses and the scores, in one offline file."
    },
    play_again: {
      zh: "在同一房间再开一局，沿用刚才的房间设置。",
      en: "Start another game in this room with the same room settings."
    }
  };

  function hintItems(lang) {
    const zh = lang === "zh";
    const items = [];
    const add = (titleZh, bodyZh, titleEn, bodyEn) => items.push(zh ? { title: titleZh, body: bodyZh } : { title: titleEn, body: bodyEn });
    if (!view) {
      add("等待开局", "在 Room Control 里开始游戏后再看提示。", "Waiting to start", "Start the game from Room Control, then open the hint again.");
      return items;
    }
    const phase = view.phase;
    if (phase === "select") {
      if (isDrawer()) {
        if (view.proposal && view.proposal.from_partner) {
          add("先判断你那个字能不能画", "能画就按 Accept。原因是换词会拖慢整桌，只有你的字完全抽象时才 Counter。",
            "Check that you can draw your character", "Press Accept if you can sketch it. Counter only when your character is too abstract, because changing the word slows the whole table.");
        } else if (!soloDrawer()) {
          add("先和同伴口头商量", "两个人必须选同一个词。原因是只有你们能看到选词，意见不一致会卡住所有人。",
            "Agree out loud first", "Both drawers must land on the same word, because only you two can see the pick and a mismatch stalls everyone.");
        }
        add("挑两个字都有形状的词", "避开虚词和纯概念。原因是猜词者只看两幅画，每个字都要有东西可画。",
          "Pick a word with two drawable characters", "Avoid function words and pure concepts, because guessers only see two pictures and each character needs a shape.");
        add("点词后在原地选你画哪个字", "选你更有把握画像的那个。原因是每人只画一个字，画得像才有人猜得出。",
          "Choose which character you draw", "Tap the word, then pick 1st or 2nd in place. Take the character you can draw recognisably, because each of you draws only one.");
      } else {
        add("先把 36 个词扫一遍", "出题人正在暗选。原因是画一出现你就要选一个词，提前熟悉词表能省时间。",
          "Scan all 36 words now", "The drawers are choosing in secret. Knowing the grid saves time once the pictures appear, because each try allows one pick.");
      }
    } else if (phase === "draw") {
      if (pendingSlots().length) {
        add("只画形状，不写任何文字或数字", "写出来等于直接送答案，也违反规则。原因是猜词考的是两个字的形象。",
          "Draw shapes only, with no text or numbers", "Writing it out hands over the answer and breaks the rules, because guessing is about how the two characters look.");
        add("先画轮廓，再补最有辨识度的一笔", "画布显示得小，细节太多反而看不清。原因是猜词者是在小图上认字。",
          "Outline first, then add the most telling stroke", "The canvas is shown small and too much detail turns to noise, because guessers read the pictures at a small size.");
        add("用粗一点的笔刷", "Brush 选 M 或 L。原因是细线在小图上容易断，粗线轮廓更清楚。",
          "Use a thicker brush", "Pick M or L under Brush, because thin lines break up at small sizes while thick outlines stay readable.");
      } else if (isDrawer()) {
        add("等另一位出题人交卷", "两幅画都交齐才公开。原因是先交的人看不到对方的画，也不能改自己的。",
          "Wait for the other drawing", "Both pictures are revealed together, because the first one in cannot see the other sketch or change their own.");
      } else {
        add("看词表猜他们会选什么", "现在还不能猜。原因是提前缩小范围，画一出来你就能更快下手。",
          "Guess which words they might pick", "You cannot guess yet, but narrowing the grid now makes you faster once the drawings appear.");
      }
    } else if (phase === "guess") {
      if (isDrawer()) {
        add("安静等待", "出题人不得分，但没人猜中你们各扣 1 分。原因是这一轮的胜负在猜词者手里。",
          "Wait it out", "Drawers never score, yet you lose 1 point each if nobody finds the word, because the outcome rests with the guessers.");
      } else if (view.your_guess) {
        add("已提交，等其他人", "所有人交齐后一起揭晓。原因是本轮同时作答，谁也看不到别人的选择。",
          "Submitted, wait for the others", "Everything is revealed once all guesses are in, because this round is answered simultaneously.");
      } else {
        const worth = view.guess_round === 1 ? 2 : 1;
        add("第 " + view.guess_round + " 轮值 " + worth + " 分，优先押最像的词",
          "越早猜中分越高。原因是第 1 轮 2 分，后面每轮只有 1 分。",
          "Try " + view.guess_round + " is worth " + worth + " point" + (worth === 1 ? "" : "s") + ", so back your best match",
          "Earlier is worth more, because try 1 pays 2 points and the later tries pay 1.");
        add("把两幅画当成两个独立的字读", "每人只画一个字，左右顺序可能被打乱。原因是合起来正好是一个二字词。",
          "Read the two drawings as two separate characters", "Each drawer sketched one character and the order may be shuffled, because together they spell a two-character word.");
        if (view.hint_order) {
          add("提示一已开：左边是第 1 个字", "顺序确定后可以排除一半词序。原因是先字后字决定了词的读法。",
            "Hint 1 is open: the left picture is the 1st character", "Knowing the order rules out half the readings, because first and second decide how the word reads.");
        }
        if (view.hint_color != null) {
          add("提示二已开：只看同色角标的词", "目标词在那种颜色的一列。原因是其余颜色的词全部可以排除。",
            "Hint 2 is open: only words with the matching corner colour", "The target sits in that colour column, so every other colour is ruled out.");
        }
        if ((view.eliminated || []).length) {
          add("划掉的词不要再点", "它们已经被猜错排除。原因是重复排除不会带来新信息。",
            "Leave crossed-out words alone", "They were already ruled out by wrong guesses, and repeating them tells you nothing new.");
        }
        add("完全没把握就 Pass", "猜错会公开排除一个词，对手也会受益。Pass 留到下一轮再猜更稳。",
          "Pass when you have no real idea", "A wrong guess crosses a word out for everyone, which helps the other guessers too. Passing keeps your pick for the next try.");
      }
    } else if (phase === "round_over") {
      add("先看答案和得分变化", "确认看完再按 Next Round。原因是所有玩家都按下后才会进入下一轮。",
        "Read the answer and the score changes", "Press Next Round once you are done, because the next round waits for every player.");
    } else if (phase === "final") {
      add("核对每轮得分后按 Finish Review", "所有人确认后才能 Play Again。原因是终局要全员复盘完成才允许重开。",
        "Check the round-by-round scores, then press Finish Review", "Play Again unlocks only after everyone confirms, because the game waits for the whole table to finish reviewing.");
    }
    return items;
  }

  function renderHint(lang) {
    const zh = lang === "zh";
    const items = hintItems(zh ? "zh" : "en");
    const summary = zh
      ? "按现在的阶段先做这些，后面是原因。"
      : "Do these first for the current stage. The reason follows each one.";
    return "<p>" + esc(summary) + "</p>"
      + '<ol class="dzq-hint-list">'
      + items.map((item) => "<li><strong>" + esc(item.title) + "</strong><span class='dzq-hint-why'>" + esc(item.body) + "</span></li>").join("")
      + "</ol>";
  }

  function initWidgets() {
    if (widgetsReady || !helpButton || typeof window.obgCreateHelp !== "function") return;
    widgetsReady = true;
    helpWidget = window.obgCreateHelp(DUANZHANG_QUYI_HELP_CONFIG);
    if (typeof window.obgCreateExplain === "function") {
      explainWidget = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: EXPLAIN_ATTR,
        explanations: DUANZHANG_QUYI_EXPLAIN,
        button: explainButton,
        root: () => document.querySelector('.game-panel[data-game-theme="' + GAME_ID + '"]'),
        bypass: ["#duanzhangQuyiHelpBtn", "#duanzhangQuyiExplainBtn", ".obg-help-dialog", ".obg-hint-dialog"],
        onChange: (active) => {
          if (active) {
            hideTooltip();
            closeClearConfirm(false);
            endStroke();
          }
        }
      });
    }
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: hintButton,
        className: "dzq-hint-dialog",
        title: { zh: "断章取义 · 提示", en: "Duanzhang Quyi · Hint" },
        onOpen: () => {
          if (explainWidget) explainWidget.exit();
          if (helpWidget) helpWidget.close();
          hideTooltip();
        },
        render: (lang) => renderHint(lang === "en" ? "en" : "zh")
      });
    }
    helpButton.addEventListener("click", () => {
      if (explainWidget) explainWidget.exit();
      if (hintWidget) hintWidget.close();
      if (helpWidget) helpWidget.open();
    });
    if (explainButton) {
      explainButton.addEventListener("click", () => {
        if (explainWidget) explainWidget.toggle();
      });
    }
    if (hintButton) {
      hintButton.addEventListener("click", () => {
        if (!hintWidget) return;
        if (hintWidget.isOpen()) hintWidget.close();
        else hintWidget.open();
      });
    }
  }

  // --- actions -------------------------------------------------------------

  function isDuanzhangQuyiActionAvailable(actionType) {
    if (activeGameType() !== GAME_ID || !view || !Array.isArray(view.legal_actions)) return false;
    if (!view.legal_actions.includes(actionType)) return false;
    if (pendingAction) return false;
    return true;
  }

  function clearPendingState() {
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    pendingAction = null;
    pendingSlot = null;
  }

  function resetPending() {
    clearPendingState();
    if (view) renderAll();
  }

  function isPendingResolved() {
    if (!view || !pendingAction) return true;
    const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];
    if (pendingAction === "propose_word") return !!view.proposal || view.phase !== "select";
    if (pendingAction === "accept_word") return view.phase !== "select" || !view.proposal;
    if (pendingAction === "submit_drawing") return pendingSlot == null || !pendingSlots().includes(pendingSlot);
    if (pendingAction === "submit_guess" || pendingAction === "pass_guess") return !!view.your_guess || view.phase !== "guess";
    if (pendingAction === "next_round" || pendingAction === "confirm_end") return !!view.ready || !legal.includes(pendingAction);
    return true;
  }

  function send(action) {
    if (!action || !isDuanzhangQuyiActionAvailable(action.type)) return;
    if (explainWidget && explainWidget.isActive()) return;
    if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
    if (typeof window.sendAction !== "function") return;
    clearPendingState();
    pendingAction = action.type;
    pendingSlot = action.slot != null ? action.slot : null;
    renderAll();
    window.sendAction(action);
    pendingTimer = window.setTimeout(resetPending, PENDING_TIMEOUT_MS);
  }

  // --- drawing studio ------------------------------------------------------

  function drawSeconds() {
    const value = view && view.config ? Number(view.config.draw_seconds) : 0;
    return [60, 90, 120].includes(value) ? value : 0;
  }

  function resetSlotTimers() {
    slotStartedAt[0] = null;
    slotStartedAt[1] = null;
  }

  function activePendingSlot() {
    const pending = pendingSlots();
    if (!pending.length) return null;
    return pending.includes(activeSlot) ? activeSlot : pending[0];
  }

  function normalizeActiveSlot() {
    const slots = view && view.target && Array.isArray(view.target.your_slots) ? view.target.your_slots : [];
    if (!slots.length) return;
    if (!slots.includes(activeSlot)) {
      const pending = pendingSlots();
      activeSlot = pending.length ? pending[0] : slots[0];
    }
  }

  function slotDeadline(slot) {
    const seconds = drawSeconds();
    if (!seconds || slot == null || !pendingSlots().includes(slot)) return null;
    if (slotStartedAt[slot] == null) {
      const now = Date.now();
      let elapsed = 0;
      if (!serverClockUsed && view && view.phase_started_at) {
        // Server epoch seconds; clamp so a skewed client clock cannot stretch the timer.
        elapsed = Math.max(0, Math.min(seconds, Date.now() / 1000 - Number(view.phase_started_at)));
        serverClockUsed = true;
      }
      slotStartedAt[slot] = now - elapsed * 1000;
    }
    return slotStartedAt[slot] + seconds * 1000;
  }

  function remainingSeconds() {
    const seconds = drawSeconds();
    if (!seconds || !view || view.phase !== "draw") return null;
    const slot = activePendingSlot();
    if (slot != null) {
      const deadline = slotDeadline(slot);
      return deadline == null ? seconds : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    }
    const started = Number(view.phase_started_at);
    if (!Number.isFinite(started)) return seconds;
    const elapsed = Math.max(0, Math.min(seconds, Date.now() / 1000 - started));
    return Math.max(0, Math.ceil(seconds - elapsed));
  }

  function canDrawSlot(slot) {
    if (slot == null) return false;
    if (clearOpen) return false;
    if (explainWidget && explainWidget.isActive()) return false;
    return pendingSlots().includes(slot) && isDuanzhangQuyiActionAvailable("submit_drawing");
  }

  function prepareCanvas(slot) {
    const ctx = contexts[slot];
    const canvas = canvases[slot];
    if (!ctx || !canvas) return;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.beginPath();
  }

  function applyPen() {
    const brush = BRUSHES.find((item) => item.key === brushKey) || BRUSHES[1];
    contexts.forEach((ctx) => {
      if (!ctx) return;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = erasing ? "#ffffff" : penColor;
      ctx.lineWidth = brush.size * (erasing ? 2.2 : 1);
      ctx.beginPath();
    });
    if (colorsEl) {
      colorsEl.querySelectorAll("button").forEach((button) => {
        const on = button.dataset.penKey === penKey && !erasing;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-pressed", String(on));
      });
    }
    if (brushesEl) {
      brushesEl.querySelectorAll("button").forEach((button) => {
        const on = button.dataset.brushKey === brushKey;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-pressed", String(on));
      });
    }
    if (eraserBtn) {
      eraserBtn.classList.toggle("is-active", erasing);
      eraserBtn.setAttribute("aria-pressed", String(erasing));
    }
  }

  function buildTools() {
    if (colorsEl) {
      PEN_COLORS.forEach((pen) => {
        const button = el("button", {
          type: "button",
          class: "dzq-color",
          "data-pen-key": pen.key,
          "aria-label": pen.label + " pen",
          title: pen.label,
          "data-duanzhang-quyi-explain": "color_" + pen.key
        });
        if (button.style && button.style.setProperty) button.style.setProperty("--pen", pen.hex);
        button.addEventListener("click", () => {
          penKey = pen.key;
          penColor = pen.hex;
          erasing = false;
          applyPen();
        });
        colorsEl.appendChild(button);
      });
    }
    if (brushesEl) {
      BRUSHES.forEach((brush) => {
        const button = el("button", {
          type: "button",
          "data-brush-key": brush.key,
          "aria-label": "Brush " + brush.label,
          "data-duanzhang-quyi-explain": "brush_" + brush.key
        }, brush.label);
        button.addEventListener("click", () => {
          brushKey = brush.key;
          applyPen();
        });
        brushesEl.appendChild(button);
      });
    }
  }

  function canvasPoint(event, canvas) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width ? canvas.width / rect.width : 1;
    const scaleY = rect.height ? canvas.height / rect.height : 1;
    return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
  }

  function startStroke(event) {
    const canvas = event.currentTarget;
    const slot = Number.parseInt(canvas.dataset.slot, 10);
    if (!Number.isInteger(slot) || !canDrawSlot(slot)) return;
    if (event.isPrimary === false) return;
    if (event.button != null && event.button !== 0) return;
    event.preventDefault();
    const ctx = contexts[slot];
    if (!ctx) return;
    strokeSlot = slot;
    strokePointerId = event.pointerId;
    if (canvas.setPointerCapture && event.pointerId != null) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* pointer capture is best effort */
      }
    }
    const point = canvasPoint(event, canvas);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.01, point.y + 0.01);
    ctx.stroke();
  }

  function moveStroke(event) {
    if (strokeSlot == null || event.pointerId !== strokePointerId) return;
    const ctx = contexts[strokeSlot];
    const canvas = canvases[strokeSlot];
    if (!ctx || !canvas) return;
    event.preventDefault();
    const point = canvasPoint(event, canvas);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }

  function endStroke(event) {
    if (strokeSlot == null) return;
    if (event && event.pointerId != null && strokePointerId != null && event.pointerId !== strokePointerId) return;
    const canvas = canvases[strokeSlot];
    const ctx = contexts[strokeSlot];
    if (canvas && canvas.releasePointerCapture && strokePointerId != null) {
      try {
        if (!canvas.hasPointerCapture || canvas.hasPointerCapture(strokePointerId)) canvas.releasePointerCapture(strokePointerId);
      } catch (error) {
        /* releasing a finished pointer is harmless */
      }
    }
    if (ctx) ctx.beginPath();
    strokeSlot = null;
    strokePointerId = null;
  }

  function setupCanvases() {
    canvases.forEach((canvas, slot) => {
      if (!canvas) return;
      canvas.dataset.slot = String(slot);
      canvas.addEventListener("pointerdown", startStroke);
      canvas.addEventListener("pointermove", moveStroke);
      canvas.addEventListener("pointerup", endStroke);
      canvas.addEventListener("pointercancel", endStroke);
      canvas.addEventListener("lostpointercapture", endStroke);
      prepareCanvas(slot);
    });
    window.addEventListener("blur", () => endStroke());
  }

  function openClearConfirm() {
    if (!clearConfirmEl) return;
    endStroke();
    clearOpen = true;
    clearConfirmEl.classList.remove("hidden");
    if (clearCancelBtn && clearCancelBtn.focus) clearCancelBtn.focus({ preventScroll: true });
  }

  function closeClearConfirm(restoreFocus) {
    if (!clearConfirmEl) return;
    const wasOpen = clearOpen;
    clearOpen = false;
    clearConfirmEl.classList.add("hidden");
    if (wasOpen && restoreFocus && clearBtn && !clearBtn.disabled && clearBtn.focus) {
      clearBtn.focus({ preventScroll: true });
    }
  }

  function submitDrawing(slot) {
    if (!isDuanzhangQuyiActionAvailable("submit_drawing")) return;
    if (!pendingSlots().includes(slot)) return;
    const canvas = canvases[slot];
    if (!canvas || typeof canvas.toDataURL !== "function") return;
    endStroke();
    send({ type: "submit_drawing", slot, image_data: canvas.toDataURL("image/png") });
  }

  // --- timer ---------------------------------------------------------------

  function updateTimerDisplay() {
    const show = !!view && view.phase === "draw" && drawSeconds() > 0;
    timerChip.classList.toggle("hidden", !show);
    const remaining = show ? remainingSeconds() : null;
    timerChip.classList.toggle("is-warn", !!show && remaining != null && remaining <= 10);
    timerEl.textContent = show && remaining != null ? remaining + "s" : "-";
  }

  function tickTimer() {
    if (!view || view.phase !== "draw" || !drawSeconds()) {
      stopTimer();
      return;
    }
    updateTimerDisplay();
    const slot = activePendingSlot();
    if (slot == null) return;
    const deadline = slotDeadline(slot);
    if (deadline != null && Date.now() >= deadline && isDuanzhangQuyiActionAvailable("submit_drawing")) {
      submitDrawing(slot);
    }
  }

  function startTimer() {
    if (!timerHandle) timerHandle = window.setInterval(tickTimer, TIMER_STEP_MS);
  }

  function stopTimer() {
    if (timerHandle) {
      window.clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  // --- rendering -----------------------------------------------------------

  function seatSvg(seat) {
    const index = (((seat ?? 0) % 4) + 4) % 4;
    const color = SEAT_COLORS[index];
    const shapes = {
      circle: '<circle cx="6" cy="6" r="5" fill="' + color + '"/>',
      diamond: '<path d="M6 1 11 6 6 11 1 6Z" fill="' + color + '"/>',
      triangle: '<path d="M6 1 11 11 1 11Z" fill="' + color + '"/>',
      square: '<rect x="1.5" y="1.5" width="9" height="9" rx="1.5" fill="' + color + '"/>'
    };
    const span = document.createElement("span");
    span.className = "dzq-seat";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = '<svg viewBox="0 0 12 12" focusable="false">' + shapes[SEAT_SHAPES[index]] + "</svg>";
    return span;
  }

  function playerTag(player) {
    if (player.is_drawer) return "Drawer";
    if (player.ready) return "Ready";
    if (player.guessed) return "Solved";
    if (player.submitted) return "In";
    return "";
  }

  function playerTip(player) {
    const name = player.name || player.player_id;
    const parts = [name, "Score " + (player.score ?? 0)];
    if (player.is_drawer) parts.push("drawing this round");
    if (player.ready) parts.push("ready to continue");
    else if (player.guessed) parts.push("guessed the word");
    else if (player.submitted) parts.push("submitted");
    return parts.join(" · ");
  }

  function renderPlayers() {
    playersEl.replaceChildren();
    (view.players || []).forEach((player) => {
      const chip = el("span", {
        class: "dzq-player" + (player.player_id === view.you ? " is-you" : ""),
        "data-duanzhang-quyi-tip": playerTip(player)
      });
      chip.appendChild(seatSvg(player.seat));
      chip.appendChild(el("span", { class: "dzq-player-name" }, player.name || player.player_id));
      chip.appendChild(el("span", { class: "dzq-player-score" }, String(player.score ?? 0)));
      const tag = playerTag(player);
      if (tag) chip.appendChild(el("span", { class: "dzq-player-tag" }, tag));
      playersEl.appendChild(chip);
    });
  }

  function proposalKey(proposal) {
    return view.round + ":" + proposal.proposer + ":" + proposal.word + ":" + proposal.char;
  }

  function dismissProposal() {
    if (view && view.proposal) dismissedProposalKey = proposalKey(view.proposal);
    selection = null;
    renderGrid();
  }

  function bannerModel() {
    const buttons = [];
    let text = "";
    const phase = view.phase;
    if (phase === "select") {
      if (isDrawer()) {
        const proposal = view.proposal;
        if (proposal && proposal.from_partner) {
          text = (proposal.proposer_name || "Your partner") + ' proposes "' + proposal.text + '": ' + proposalNote(proposal)
            + '. Accept it, or tap another word to counter.';
          buttons.push({ label: "Accept", action: { type: "accept_word" }, primary: true, explain: "proposal" });
          buttons.push({ label: "Counter", onClick: dismissProposal, explain: "proposal" });
        } else if (proposal) {
          text = 'You proposed "' + proposal.text + '". ' + proposalNote(proposal) + '. Waiting for '
            + (partnerNames() || "your partner") + " to accept.";
        } else if (soloDrawer()) {
          text = "Pick one word from the 36 below. You will draw both characters.";
        } else {
          text = "You and " + (partnerNames() || "your partner") + " pick one word from the 36 below. Agree out loud, then tap it.";
        }
      } else if (view.your_role === "spectator") {
        text = "Watching. The drawers are secretly choosing a word.";
      } else {
        text = "The drawers are secretly choosing a word. Scan the 36 words while you wait.";
      }
    } else if (phase === "draw") {
      const pending = pendingSlots();
      const chars = view.target && Array.isArray(view.target.chars) ? view.target.chars : [];
      if (pending.length) {
        const slot = activePendingSlot();
        text = 'Draw "' + (chars[slot] || "") + '" with shapes only. No characters, letters or numbers.';
      } else if (isDrawer()) {
        text = "Your drawing is in. Waiting for the other drawing.";
      } else {
        text = "The drawers are sketching. Both drawings appear here together.";
      }
    } else if (phase === "guess") {
      if (isDrawer()) {
        text = "The guessers are choosing. Drawers never score, but if nobody finds it you lose 1 point.";
      } else if (view.your_guess) {
        text = view.your_guess.passed
          ? "You passed this try. Waiting for the others."
          : 'You locked in "' + wordText(view.your_guess.word) + '". Waiting for the others.';
      } else {
        const worth = view.guess_round === 1 ? 2 : 1;
        text = "Try " + view.guess_round + " of " + maxGuessRounds() + ". Tap one word and confirm. A correct answer now is worth "
          + worth + (worth === 1 ? " point." : " points.");
      }
    } else if (phase === "round_over") {
      text = "Round " + view.round + " is over. Check the reveal, then press Next Round.";
    }
    return { text, buttons };
  }

  function renderBanner() {
    bannerEl.replaceChildren();
    if (!view || view.phase === "final") return;
    const model = bannerModel();
    bannerEl.appendChild(el("span", { class: "dzq-banner-text" }, model.text));
    model.buttons.forEach((spec) => {
      const button = el("button", {
        type: "button",
        class: spec.primary ? "dzq-primary" : "dzq-btn",
        "data-duanzhang-quyi-explain": spec.explain
      }, spec.label);
      button.disabled = spec.action ? !isDuanzhangQuyiActionAvailable(spec.action.type) : false;
      button.addEventListener("click", () => {
        if (spec.onClick) spec.onClick();
        else if (spec.action) send(spec.action);
      });
      bannerEl.appendChild(button);
    });
  }

  function boardFigure(imageData, caption) {
    return el("figure", { class: "dzq-board", "data-duanzhang-quyi-explain": "board" }, [
      el("img", { src: imageData, alt: caption }),
      el("figcaption", null, caption)
    ]);
  }

  function placeholderBoard(text) {
    return el("div", { class: "dzq-board is-placeholder", "data-duanzhang-quyi-explain": "board", "data-duanzhang-quyi-tip": text }, text);
  }

  function boardCaption(board) {
    if (board.char != null) return board.char + " · drawn by " + (board.drawer_name || "?");
    if (board.char_position != null) return board.char_position === 0 ? "1st character" : "2nd character";
    return board.position === 0 ? "Drawing A" : "Drawing B";
  }

  function renderBoards() {
    boardsEl.replaceChildren();
    const boards = Array.isArray(view.boards) ? view.boards : [];
    if (boards.length) {
      boards.forEach((board) => boardsEl.appendChild(boardFigure(board.image_data, boardCaption(board))));
      return;
    }
    const own = Array.isArray(view.your_boards) ? view.your_boards : [];
    if (own.length) {
      const chars = view.target && Array.isArray(view.target.chars) ? view.target.chars : [];
      own.forEach((board) => {
        boardsEl.appendChild(boardFigure(board.image_data, "Your drawing · " + (chars[board.slot] || "")));
      });
      return;
    }
    if ((view.phase === "select" || view.phase === "draw") && !isDrawer()) {
      boardsEl.appendChild(placeholderBoard("Drawing A appears when both are in"));
      boardsEl.appendChild(placeholderBoard("Drawing B appears when both are in"));
    }
  }

  function renderHints() {
    hintsEl.replaceChildren();
    if (view.phase !== "guess") return;
    const orderOpen = !!view.hint_order;
    hintsEl.appendChild(el("span", {
      class: "dzq-hint" + (orderOpen ? " is-open" : ""),
      "data-duanzhang-quyi-tip": orderOpen
        ? "Hint 1 is open: the left drawing is the 1st character."
        : "Hint 1 opens when every guesser misses try 1."
    }, orderOpen ? "Hint 1 · order: left picture is the 1st character" : "Hint 1 · order (opens after try 1 fails)"));

    const colorOpen = view.hint_color != null;
    const colorKey = colorOpen ? SLOT_COLORS[view.hint_color] : null;
    const colorChip = el("span", {
      class: "dzq-hint" + (colorOpen ? " is-open" : ""),
      "data-duanzhang-quyi-tip": colorOpen
        ? "Hint 2 is open: the word sits in the " + SLOT_COLOR_NAME[colorKey] + " corner column."
        : "Hint 2 opens when every guesser misses try 2."
    });
    if (colorOpen) {
      colorChip.appendChild(el("span", { class: "dzq-swatch", style: "--swatch:" + SLOT_COLOR_HEX[colorKey], "aria-hidden": "true" }));
      colorChip.appendChild(document.createTextNode("Hint 2 · corner colour: " + SLOT_COLOR_NAME[colorKey]));
    } else {
      colorChip.textContent = "Hint 2 · corner colour (opens after try 2 fails)";
    }
    hintsEl.appendChild(colorChip);
  }

  function renderStudio() {
    const slots = view && view.target && Array.isArray(view.target.your_slots) ? view.target.your_slots : [];
    const pending = pendingSlots();
    // Once every slot is in, the studio closes and the submitted boards stay on show.
    const visible = !!view && view.phase === "draw" && slots.length > 0 && pending.length > 0;
    studioEl.classList.toggle("hidden", !visible);
    if (!visible) return;
    const chars = view.target && Array.isArray(view.target.chars) ? view.target.chars : [];
    promptCharEl.textContent = chars[activeSlot] || "-";
    promptWordEl.textContent = view.target && view.target.text ? "from " + view.target.text : "";

    slotTabsEl.replaceChildren();
    slotTabsEl.classList.toggle("hidden", slots.length < 2);
    if (slots.length > 1) {
      slots.forEach((slot) => {
        const done = !pending.includes(slot);
        const button = el("button", {
          type: "button",
          class: "dzq-slot-tab" + (slot === activeSlot ? " is-active" : ""),
          "data-slot": String(slot),
          "aria-pressed": String(slot === activeSlot),
          "data-duanzhang-quyi-explain": "slot_tabs"
        }, (chars[slot] || "-") + (done ? " ✓" : ""));
        slotTabsEl.appendChild(button);
      });
    }

    canvases.forEach((canvas, slot) => {
      if (!canvas) return;
      const key = view.round + ":" + slot;
      if (canvasPrepared[slot] !== key && pending.includes(slot)) {
        prepareCanvas(slot);
        canvasPrepared[slot] = key;
      }
      canvas.classList.toggle("hidden", slot !== activeSlot);
      canvas.classList.toggle("is-locked", !canDrawSlot(slot));
    });

    const canDraw = canDrawSlot(activeSlot);
    submitDrawBtn.disabled = !canDraw;
    if (clearBtn) clearBtn.disabled = !canDraw;
    if (eraserBtn) eraserBtn.disabled = !canDraw;
    if (colorsEl) colorsEl.querySelectorAll("button").forEach((button) => { button.disabled = !canDraw; });
    if (brushesEl) brushesEl.querySelectorAll("button").forEach((button) => { button.disabled = !canDraw; });
    applyPen();
  }

  function wordActionable(entry) {
    if (!view) return false;
    const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];
    if (view.phase === "select") {
      return isDrawer() && (legal.includes("propose_word") || legal.includes("accept_word"));
    }
    if (view.phase === "guess") {
      return legal.includes("submit_guess") && !(view.eliminated || []).includes(entry.index);
    }
    return false;
  }

  function pruneSelection() {
    if (selection == null || !view) return;
    const entry = (view.cards || []).find((item) => item.index === selection);
    if (!entry || !wordActionable(entry)) selection = null;
  }

  function maskButton(label, small, action, index, char, isGo) {
    return el("button", {
      type: "button",
      class: isGo ? "is-go" : "",
      "data-mask-action": action,
      "data-index": String(index),
      "data-char": String(char),
      "data-duanzhang-quyi-explain": "mask"
    }, [label, el("small", null, small)]);
  }

  function selectionMask(entry) {
    const chars = Array.from(entry.text || "");
    const row = el("div", { class: "dzq-mask-row" });
    if (soloDrawer()) {
      row.appendChild(maskButton("Pick", "both characters", "propose", entry.index, 0, true));
    } else {
      row.appendChild(maskButton(chars[0] || "1st", "I draw 1st", "propose", entry.index, 0, false));
      row.appendChild(maskButton(chars[1] || "2nd", "I draw 2nd", "propose", entry.index, 1, false));
    }
    return el("div", { class: "dzq-mask is-selection", "data-duanzhang-quyi-explain": "mask" }, [
      el("span", { class: "dzq-mask-word" }, entry.text),
      row
    ]);
  }

  function proposalNote(proposal) {
    const chars = Array.isArray(proposal.chars) && proposal.chars.length === 2
      ? proposal.chars
      : Array.from(proposal.text || "");
    const mine = proposal.char === 0 ? 1 : 0;
    return proposal.from_partner
      ? (proposal.proposer_name || "Your partner") + " draws " + (chars[proposal.char] || "?") + ", you draw " + (chars[mine] || "?")
      : "You draw " + (chars[proposal.char] || "?");
  }

  function proposalMask(proposal) {
    const row = el("div", { class: "dzq-mask-row" });
    if (proposal.from_partner) {
      row.appendChild(maskButton("Accept", "lock it in", "accept", proposal.word, 0, true));
      row.appendChild(maskButton("Counter", "new word", "dismiss", proposal.word, 0, false));
    } else {
      row.appendChild(maskButton("Change", "new word", "dismiss", proposal.word, 0, false));
    }
    return el("div", { class: "dzq-mask is-proposal", "data-duanzhang-quyi-explain": "proposal" }, [
      el("span", { class: "dzq-mask-word" }, proposal.text),
      row
    ]);
  }

  function guessMask(entry) {
    const row = el("div", { class: "dzq-mask-row" }, [maskButton("Guess", "lock it in", "guess", entry.index, 0, true)]);
    return el("div", { class: "dzq-mask is-guess", "data-duanzhang-quyi-explain": "mask" }, [
      el("span", { class: "dzq-mask-word" }, entry.text),
      row
    ]);
  }

  function buildMask(cardEntries) {
    const indices = new Set(cardEntries.map((entry) => entry.index));
    if (selection != null && indices.has(selection)) {
      const entry = cardEntries.find((item) => item.index === selection);
      if (view.phase === "select" && isDrawer()) return selectionMask(entry);
      if (view.phase === "guess") return guessMask(entry);
      return null;
    }
    const proposal = view.proposal;
    if (view.phase === "select" && isDrawer() && proposal && indices.has(proposal.word)
        && dismissedProposalKey !== proposalKey(proposal)) {
      return proposalMask(proposal);
    }
    return null;
  }

  function renderGrid() {
    if (!gridEl) return;
    gridEl.replaceChildren();
    if (!view) return;
    const byCard = new Map();
    (view.cards || []).forEach((entry) => {
      if (!byCard.has(entry.card)) byCard.set(entry.card, []);
      byCard.get(entry.card).push(entry);
    });
    const reveal = view.phase === "round_over" || view.phase === "final" || !!view.game_over;
    const revealedTarget = reveal && view.round_result ? view.round_result.target : null;
    const colorHint = view.phase === "guess" && view.hint_color != null ? view.hint_color : null;
    const eliminated = new Set(view.eliminated || []);

    byCard.forEach((cardEntries) => {
      const cardEl = el("div", { class: "dzq-card", "data-duanzhang-quyi-explain": "card" });
      cardEntries.forEach((entry) => {
        const classes = ["dzq-word", "dzq-slot-" + entry.color];
        if (eliminated.has(entry.index)) classes.push("is-eliminated");
        if (colorHint != null) classes.push(entry.slot === colorHint ? "is-color-hit" : "is-dimmed");
        if (revealedTarget === entry.index) classes.push("is-target");
        if (selection === entry.index) classes.push("is-selected");
        const button = el("button", {
          type: "button",
          class: classes.join(" "),
          "data-index": String(entry.index),
          "aria-pressed": String(selection === entry.index),
          "data-duanzhang-quyi-explain": "word"
        }, entry.text);
        button.disabled = !wordActionable(entry);
        cardEl.appendChild(button);
      });
      const mask = buildMask(cardEntries);
      if (mask) cardEl.appendChild(mask);
      gridEl.appendChild(cardEl);
    });
  }

  function renderActions() {
    actionsEl.replaceChildren();
    const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];
    if (view.phase === "guess" && legal.includes("pass_guess")) {
      const button = el("button", { type: "button", class: "dzq-btn", "data-duanzhang-quyi-explain": "pass_guess" }, "Pass this try");
      button.disabled = !isDuanzhangQuyiActionAvailable("pass_guess");
      button.addEventListener("click", () => {
        selection = null;
        send({ type: "pass_guess" });
      });
      actionsEl.appendChild(button);
      actionsEl.appendChild(el("span", null, "No idea? Pass and keep your guess for the next try."));
    } else if (view.phase === "select" && isDrawer()) {
      actionsEl.appendChild(el("span", null, "Tap a word, then choose which character you draw."));
    } else if (view.phase === "guess" && isDrawer()) {
      actionsEl.appendChild(el("span", null, "Crossed-out words were ruled out by wrong guesses."));
    }
  }

  function renderLog() {
    const entries = Array.isArray(view.guess_log) ? view.guess_log : [];
    logEl.classList.toggle("hidden", !entries.length);
    logCountEl.textContent = entries.length ? "(" + entries.length + ")" : "";
    logBodyEl.replaceChildren();
    entries.forEach((entry) => {
      const guess = entry.passed ? "passed" : (entry.text || "-");
      const mark = entry.correct ? "correct " + formatPoints(entry.points) : (entry.passed ? "pass" : "wrong");
      logBodyEl.appendChild(el("div", {
        class: "dzq-log-row" + (entry.player_id === view.you ? " is-you" : "")
      }, [
        el("span", null, "Try " + entry.guess_round),
        el("span", null, entry.player_name || entry.player_id),
        el("span", null, guess),
        el("span", { class: "dzq-mark" }, mark)
      ]));
    });
  }

  function reasonText(delta) {
    if (delta.reason === "guessed") return "guessed on try " + delta.guess_round;
    if (delta.reason === "drawers_missed") return "drawer, nobody guessed it";
    if (delta.reason === "drawer") return "drawer, no points for drawing";
    return "no points this round";
  }

  function revealSummary() {
    const boards = (view.boards || []).filter((board) => board.char != null);
    return boards.slice()
      .sort((left, right) => (left.char_position ?? 0) - (right.char_position ?? 0))
      .map((board) => board.char + " by " + (board.drawer_name || "?"))
      .join(" · ");
  }

  function renderResult() {
    const show = view.phase === "round_over" && !!view.round_result;
    resultEl.classList.toggle("hidden", !show);
    if (!show) {
      resultEl.replaceChildren();
      return;
    }
    const result = view.round_result;
    const players = view.players || [];
    const readyCount = players.filter((player) => player.ready).length;
    const deltas = el("div", { class: "dzq-deltas" });
    (result.deltas || []).forEach((delta) => {
      deltas.appendChild(el("div", { class: "dzq-delta" + (delta.player_id === view.you ? " is-you" : "") }, [
        el("span", { class: "dzq-delta-points" + pointsClass(delta.delta) }, formatPoints(delta.delta)),
        el("span", null, delta.player_name || delta.player_id),
        el("span", { class: "dzq-delta-reason" }, reasonText(delta))
      ]));
    });
    const nextButton = el("button", { type: "button", class: "dzq-primary", "data-duanzhang-quyi-explain": "next_round" },
      view.ready ? "Waiting for others…" : "Next Round");
    nextButton.disabled = !isDuanzhangQuyiActionAvailable("next_round");
    nextButton.addEventListener("click", () => send({ type: "next_round" }));
    const foot = el("div", { class: "dzq-result-foot" }, [
      nextButton,
      el("span", { class: "dzq-ready" }, readyCount + "/" + players.length + " ready")
    ]);
    resultEl.replaceChildren(
      el("h3", null, "Round " + view.round + " answer"),
      el("div", { class: "dzq-reveal" }, [
        el("span", { class: "dzq-reveal-word" }, result.word || "-"),
        el("span", { class: "dzq-reveal-chars" }, revealSummary())
      ]),
      deltas,
      foot
    );
  }

  function renderFinal() {
    const show = view.phase === "final" || !!view.game_over;
    finalEl.classList.toggle("hidden", !show);
    mainEl.classList.toggle("hidden", show);
    if (!show) {
      finalEl.replaceChildren();
      return;
    }
    const scoreboard = Array.isArray(view.scoreboard) ? view.scoreboard.slice() : [];
    scoreboard.sort((left, right) => (right.score - left.score) || ((left.seat ?? 0) - (right.seat ?? 0)));
    const winners = scoreboard.filter((row) => row.winner).map((row) => row.name || row.player_id);
    const winnerText = winners.length > 1 ? "Shared win: " + winners.join(", ") : "Winner: " + (winners[0] || "-");

    const list = el("div", { class: "dzq-score-list" });
    scoreboard.forEach((row) => {
      const chips = el("div", { class: "dzq-round-chips" });
      (row.rounds || []).forEach((round) => {
        chips.appendChild(el("span", {
          class: "dzq-round-chip" + pointsClass(round.delta),
          "data-duanzhang-quyi-tip": "Round " + round.round + ": " + formatPoints(round.delta) + " · " + reasonText(round)
        }, "R" + round.round + " " + formatPoints(round.delta)));
      });
      list.appendChild(el("div", {
        class: "dzq-score-card" + (row.winner ? " is-winner" : ""),
        "data-duanzhang-quyi-explain": "scoreboard"
      }, [
        el("div", { class: "dzq-score-head" }, [
          el("span", { class: "dzq-score-name" }, row.name || row.player_id),
          el("span", { class: "dzq-score-total" }, String(row.score ?? 0))
        ]),
        chips
      ]));
    });

    const actions = el("div", { class: "dzq-final-actions" });
    const players = view.players || [];
    if (view.game_over) {
      const again = el("button", { type: "button", class: "dzq-primary", "data-duanzhang-quyi-explain": "play_again" }, "Play Again");
      again.addEventListener("click", () => {
        if (typeof window.emitRoomStart === "function") window.emitRoomStart();
      });
      actions.appendChild(again);
    } else {
      const confirm = el("button", { type: "button", class: "dzq-primary", "data-duanzhang-quyi-explain": "confirm_end" },
        view.ready ? "Waiting for others…" : "Finish Review");
      confirm.disabled = !isDuanzhangQuyiActionAvailable("confirm_end");
      confirm.addEventListener("click", () => send({ type: "confirm_end" }));
      actions.appendChild(confirm);
      actions.appendChild(el("span", { class: "dzq-ready" },
        players.filter((player) => player.ready).length + "/" + players.length + " finished reviewing"));
    }

    const history = el("div", { class: "dzq-history", "data-duanzhang-quyi-explain": "history" });
    const historyRows = Array.isArray(view.history) ? view.history : [];
    historyRows.forEach((entry) => {
      const drawers = (entry.slot_drawers || [])
        .map((slot) => (slot.char || "?") + " by " + (slot.player_name || slot.player_id))
        .join(" · ");
      const solvers = (entry.correct_guessers || []).map((player) => player.name || player.player_id).join(", ");
      const row = el("div", { class: "dzq-history-row" }, [
        el("strong", null, "Round " + entry.round + ": " + (entry.word || "-")),
        el("div", null, "Drawn: " + (drawers || "-")),
        el("div", null, solvers ? "Guessed by: " + solvers : "Nobody guessed it. Each drawer lost 1 point.")
      ]);
      if (entry.round === view.round && Array.isArray(view.boards) && view.boards.length) {
        const strip = el("div", { class: "dzq-boards" });
        view.boards.forEach((board) => strip.appendChild(boardFigure(board.image_data, boardCaption(board))));
        row.appendChild(strip);
      }
      history.appendChild(row);
    });

    finalEl.replaceChildren(
      el("div", { class: "dzq-final-head" }, [
        el("h3", null, "Final scores"),
        el("span", { class: "dzq-winner" }, winnerText)
      ]),
      list,
      actions,
      history
    );
  }

  function renderStatus() {
    phaseEl.textContent = PHASE_LABELS[view.phase] || "-";
    roundEl.textContent = view.round != null ? String(view.round) : "-";
    totalRoundsEl.textContent = view.total_rounds != null ? String(view.total_rounds) : "-";
    const showTry = view.phase === "guess" || view.phase === "round_over" || view.phase === "final";
    guessChip.classList.toggle("hidden", !showTry);
    guessRoundEl.textContent = view.guess_round != null ? String(view.guess_round) : "-";
    updateTimerDisplay();
  }

  function syncMainLayout() {
    if (!mainEl) return;
    const leftHasContent = !!(boardsEl && boardsEl.childElementCount > 0)
      || !!(hintsEl && hintsEl.childElementCount > 0)
      || !!(studioEl && !studioEl.classList.contains("hidden"))
      || !!(resultEl && !resultEl.classList.contains("hidden"));
    mainEl.classList.toggle("is-single", !leftHasContent);
    if (leftEl) leftEl.classList.toggle("hidden", !leftHasContent);
  }

  function renderAll() {
    if (!view) return;
    normalizeActiveSlot();
    pruneSelection();
    renderStatus();
    renderPlayers();
    renderBanner();
    renderBoards();
    renderHints();
    renderStudio();
    renderGrid();
    renderActions();
    renderLog();
    renderResult();
    renderFinal();
    syncMainLayout();
    if (view.phase === "draw" && drawSeconds() > 0) startTimer();
    else stopTimer();
    if (explainWidget) explainWidget.refresh();
    if (hintWidget) hintWidget.refresh();
    syncMemoriesButton();
  }

  function renderDuanzhangQuyiGameState(data) {
    if (!data || !data.view) return;
    // A running game never shows the Room Control configuration card.
    [configBox, lengthRow, timerRow].forEach((node) => {
      if (!node) return;
      node.classList.add("hidden");
      node.setAttribute("aria-hidden", "true");
    });
    const next = data.view;
    const roomKey = data.room_id || null;
    const roomChanged = renderedRoomId !== roomKey;
    const newGame = !roomChanged && next.round === 1 && next.phase === "select" && lastPhase === "final";
    if (roomChanged || newGame) {
      clearDuanzhangQuyiState();
      renderedRoomId = roomKey;
      configRoomId = roomKey;
    }
    const roundChanged = lastRound !== next.round;
    const phaseChanged = lastPhase !== next.phase;
    const taskChanged = roomChanged || newGame || roundChanged || phaseChanged || lastGuessRound !== next.guess_round;
    view = next;
    if (taskChanged) {
      endStroke();
      closeClearConfirm(false);
      hideTooltip();
      selection = null;
      serverClockUsed = false;
      if (roundChanged || phaseChanged) {
        resetSlotTimers();
        dismissedProposalKey = null;
      }
    }
    if (pendingAction && isPendingResolved()) clearPendingState();
    if (next.config) syncConfig(next.config);
    if (activeGameType() !== GAME_ID) {
      try {
        currentGameType = GAME_ID;
      } catch (error) {
        /* shared state is owned by room.js */
      }
      if (typeof window.setGamePanelVisibility === "function") window.setGamePanelVisibility(GAME_ID);
    }
    lobbyEl.classList.add("hidden");
    tableEl.classList.remove("hidden");
    lastRound = next.round;
    lastPhase = next.phase;
    lastGuessRound = next.guess_round;
    renderAll();
    if (typeof logGameEvents === "function") logGameEvents(data);
  }

  // --- tooltip -------------------------------------------------------------

  function hideTooltip() {
    if (tooltipTimer) {
      window.clearTimeout(tooltipTimer);
      tooltipTimer = null;
    }
    if (tooltipEl) tooltipEl.classList.add("hidden");
  }

  function showTooltip(node) {
    if (!tooltipEl || !node) return;
    if (explainWidget && explainWidget.isActive()) return;
    const text = node.getAttribute(TIP_ATTR);
    if (!text) return;
    hideTooltip();
    tooltipEl.textContent = text;
    tooltipEl.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const box = tooltipEl.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, rect.left));
    const top = rect.bottom + box.height + 6 > window.innerHeight - 8
      ? Math.max(8, rect.top - box.height - 6)
      : rect.bottom + 6;
    tooltipEl.style.left = left + "px";
    tooltipEl.style.top = top + "px";
    tooltipTimer = window.setTimeout(hideTooltip, 3000);
  }

  function setupTooltips() {
    if (!panelEl) return;
    panelEl.addEventListener("pointerover", (event) => {
      const node = event.target.closest ? event.target.closest("[" + TIP_ATTR + "]") : null;
      if (event.pointerType === "mouse" && node && !node.contains(event.relatedTarget)) showTooltip(node);
    });
    panelEl.addEventListener("pointerout", (event) => {
      const node = event.target.closest ? event.target.closest("[" + TIP_ATTR + "]") : null;
      if (event.pointerType === "mouse" && node && !node.contains(event.relatedTarget)) hideTooltip();
    });
    panelEl.addEventListener("pointerdown", (event) => {
      const node = event.target.closest ? event.target.closest("[" + TIP_ATTR + "]") : null;
      if (!node || event.pointerType === "mouse") return;
      if (event.target.closest && event.target.closest("button, input, summary")) return;
      tooltipGesture = { node, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    });
    document.addEventListener("pointermove", (event) => {
      const gesture = tooltipGesture;
      if (gesture && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) tooltipGesture = null;
    });
    document.addEventListener("pointerup", (event) => {
      const gesture = tooltipGesture;
      tooltipGesture = null;
      if (gesture && gesture.pointerId === event.pointerId && gesture.node.contains(event.target)) showTooltip(gesture.node);
    });
    document.addEventListener("pointercancel", () => { tooltipGesture = null; });
    window.addEventListener("scroll", hideTooltip, true);
  }

  // --- config + lifecycle --------------------------------------------------

  function syncConfig(config) {
    if (!config) return;
    if (lengthSelect) lengthSelect.value = String(Number(config.draw_cycles) === 2 ? 2 : 1);
    if (timerSelect) {
      const seconds = Number(config.draw_seconds);
      timerSelect.value = String([60, 90, 120].includes(seconds) ? seconds : 0);
    }
  }

  function readConfig() {
    const cycles = lengthSelect ? Number.parseInt(lengthSelect.value, 10) : 1;
    const seconds = timerSelect ? Number.parseInt(timerSelect.value, 10) : 0;
    return {
      draw_cycles: cycles === 2 ? 2 : 1,
      draw_seconds: [60, 90, 120].includes(seconds) ? seconds : 0
    };
  }

  function getDuanzhangQuyiConfig() {
    const room = roomState();
    if (room && room.status !== "lobby" && view && view.config) return Object.assign({}, view.config);
    return readConfig();
  }

  function clearDuanzhangQuyiState() {
    endStroke();
    closeClearConfirm(false);
    hideTooltip();
    stopTimer();
    clearPendingState();
    view = null;
    renderedRoomId = null;
    configRoomId = null;
    lastRound = null;
    lastPhase = null;
    lastGuessRound = null;
    selection = null;
    dismissedProposalKey = null;
    activeSlot = 0;
    canvasPrepared = [null, null];
    penKey = PEN_COLORS[0].key;
    penColor = PEN_COLORS[0].hex;
    brushKey = "m";
    erasing = false;
    resetSlotTimers();
    serverClockUsed = false;

    phaseEl.textContent = "-";
    roundEl.textContent = "-";
    totalRoundsEl.textContent = "-";
    guessChip.classList.add("hidden");
    timerChip.classList.add("hidden");
    timerEl.textContent = "-";
    [playersEl, bannerEl, boardsEl, hintsEl, gridEl, actionsEl, logBodyEl, resultEl, finalEl].forEach((node) => {
      if (node) node.replaceChildren();
    });
    logEl.classList.add("hidden");
    logCountEl.textContent = "";
    studioEl.classList.add("hidden");
    slotTabsEl.classList.add("hidden");
    finalEl.classList.add("hidden");
    mainEl.classList.remove("hidden");
    canvases.forEach((canvas, slot) => {
      if (!canvas) return;
      canvas.classList.toggle("hidden", slot !== 0);
      canvas.classList.remove("is-locked");
      prepareCanvas(slot);
    });
    applyPen();
    lobbyEl.classList.remove("hidden");
    tableEl.classList.add("hidden");
    syncMemoriesButton();
  }

  function updateDuanzhangQuyiConfigRow() {
    const room = roomState();
    if (room && room.game_type === GAME_ID && configRoomId !== room.room_id) {
      clearDuanzhangQuyiState();
      configRoomId = room.room_id;
      syncConfig(room.game_config);
    }
    const show = !!(room && room.game_type === GAME_ID && room.status === "lobby");
    [configBox, lengthRow, timerRow].forEach((node) => {
      if (!node) return;
      node.classList.toggle("hidden", !show);
      node.setAttribute("aria-hidden", String(!show));
    });
    if (show) {
      lobbyEl.classList.remove("hidden");
      tableEl.classList.add("hidden");
    }
  }

  function showDuanzhangQuyiHeaderActions(show) {
    const box = byId("duanzhangQuyiHeaderActions");
    if (box) box.style.display = show ? "flex" : "none";
    const heading = document.querySelector(".game-panel-title h2");
    if (heading) {
      if (show) heading.setAttribute(EXPLAIN_ATTR, "game_title");
      else heading.removeAttribute(EXPLAIN_ATTR);
    }
    if (!show) {
      if (helpWidget) helpWidget.close();
      if (hintWidget) hintWidget.close();
      if (explainWidget) explainWidget.exit();
      hideTooltip();
      closeClearConfirm(false);
      endStroke();
    }
  }

  // Download Memories lives in the panel header, never in the board: it is a
  // room-level export, so it stays out of the round and final panels.
  function syncMemoriesButton() {
    if (!memoriesBtn) return;
    const available = !!view && !!activeRoomId();
    const label = available ? "Download Memories" : "Memories available once the game starts";
    memoriesBtn.disabled = !available;
    memoriesBtn.title = label;
    memoriesBtn.setAttribute("aria-label", label);
  }

  function downloadMemories(button) {
    if (typeof window.downloadMemoriesFile !== "function") return;
    const room = roomState();
    const id = activeRoomId() || (room && room.room_id);
    if (!id) return;
    window.downloadMemoriesFile(id, button);
  }

  // --- event wiring --------------------------------------------------------

  function handleMaskAction(button) {
    const action = button.dataset.maskAction;
    const index = Number.parseInt(button.dataset.index, 10);
    const char = Number.parseInt(button.dataset.char, 10);
    if (action === "propose") {
      if (!isDuanzhangQuyiActionAvailable("propose_word")) return;
      selection = null;
      send({ type: "propose_word", word: index, char: char === 1 ? 1 : 0 });
    } else if (action === "accept") {
      if (!isDuanzhangQuyiActionAvailable("accept_word")) return;
      send({ type: "accept_word" });
    } else if (action === "guess") {
      if (!isDuanzhangQuyiActionAvailable("submit_guess")) return;
      selection = null;
      send({ type: "submit_guess", word: index });
    } else if (action === "dismiss") {
      dismissProposal();
    }
  }

  function clearSelection() {
    if (selection == null) return;
    selection = null;
    renderGrid();
  }

  function setupEvents() {
    if (memoriesBtn) memoriesBtn.addEventListener("click", () => downloadMemories(memoriesBtn));
    if (gridEl) {
      gridEl.addEventListener("click", (event) => {
        const target = event.target;
        const actionButton = target.closest ? target.closest("[data-mask-action]") : null;
        if (actionButton) {
          handleMaskAction(actionButton);
          return;
        }
        const wordEl = target.closest ? target.closest(".dzq-word") : null;
        if (wordEl && !wordEl.disabled) {
          const index = Number.parseInt(wordEl.dataset.index, 10);
          selection = selection === index ? null : index;
          renderGrid();
          return;
        }
        if (target.closest && target.closest(".dzq-mask")) {
          // Tapping the dark overlay drops the selection, or hides a partner proposal.
          if (selection != null) clearSelection();
          else if (view && view.proposal && view.phase === "select") dismissProposal();
          return;
        }
        clearSelection();
      });
    }

    document.addEventListener("click", (event) => {
      // The grid re-renders inside its own click handler, so the target may
      // already be detached: test the path captured when the event was dispatched.
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      const inside = (selector) => path.some((node) => node && node.matches && node.matches(selector))
        || !!(event.target && event.target.closest && event.target.closest(selector));
      if (clearOpen && !inside(".dzq-clear-card, #duanzhangQuyiClearBtn")) {
        closeClearConfirm(true);
      }
      if (selection != null && !path.includes(gridEl) && !inside("#duanzhangQuyiGrid")) clearSelection();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (clearOpen) {
          event.preventDefault();
          closeClearConfirm(true);
          return;
        }
        if (selection != null || dismissedProposalKey != null) {
          selection = null;
          dismissedProposalKey = null;
          if (view) renderGrid();
        }
        return;
      }
      if (clearOpen && event.key === "Tab" && clearCancelBtn && clearConfirmBtn) {
        event.preventDefault();
        const next = document.activeElement === clearCancelBtn ? clearConfirmBtn : clearCancelBtn;
        next.focus({ preventScroll: true });
      }
    });

    if (eraserBtn) {
      eraserBtn.addEventListener("click", () => {
        erasing = !erasing;
        applyPen();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (canDrawSlot(activeSlot)) openClearConfirm();
      });
    }
    if (clearCancelBtn) clearCancelBtn.addEventListener("click", () => closeClearConfirm(true));
    if (clearConfirmBtn) {
      clearConfirmBtn.addEventListener("click", () => {
        const slot = activeSlot;
        // canDrawSlot() refuses while the confirmation is open, so close it first.
        closeClearConfirm(true);
        if (canDrawSlot(slot)) prepareCanvas(slot);
      });
    }
    if (submitDrawBtn) submitDrawBtn.addEventListener("click", () => submitDrawing(activeSlot));
    if (slotTabsEl) {
      slotTabsEl.addEventListener("click", (event) => {
        const tab = event.target.closest ? event.target.closest("[data-slot]") : null;
        if (!tab) return;
        const slot = Number.parseInt(tab.dataset.slot, 10);
        if (!Number.isInteger(slot) || slot === activeSlot) return;
        endStroke();
        activeSlot = slot;
        renderStudio();
        renderBanner();
      });
    }

    if (typeof socket !== "undefined" && socket && typeof socket.on === "function") {
      socket.on("room:state", (state) => {
        if (state && state.game_type === GAME_ID) updateDuanzhangQuyiConfigRow();
      });
      socket.on("system:error", resetPending);
    }
  }

  // --- public surface ------------------------------------------------------

  window.renderDuanzhangQuyiGameState = renderDuanzhangQuyiGameState;
  window.updateDuanzhangQuyiConfigRow = updateDuanzhangQuyiConfigRow;
  window.getDuanzhangQuyiConfig = getDuanzhangQuyiConfig;
  window.clearDuanzhangQuyiState = clearDuanzhangQuyiState;
  window.showDuanzhangQuyiHeaderActions = showDuanzhangQuyiHeaderActions;
  window.isDuanzhangQuyiActionAvailable = isDuanzhangQuyiActionAvailable;

  buildTools();
  setupCanvases();
  setupTooltips();
  setupEvents();
  initWidgets();
  applyPen();

  if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.game_type === GAME_ID) {
    updateDuanzhangQuyiConfigRow();
  }
  if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID) {
    renderDuanzhangQuyiGameState(lastGameStatePayload);
  }
})();
