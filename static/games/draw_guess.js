// --- Help & Explain (designs/task40.md, designs/task185.md) -------------
const drawGuessHelpButton = document.getElementById("drawGuessHelpBtn");
const drawGuessExplainButton = document.getElementById("drawGuessExplainBtn");

const DRAW_GUESS_HELP_CONFIG = {
  gameId: "draw_guess",
  title: { zh: "你画我猜接力(🎨) · Draw & Guess", en: "Draw & Guess (🎨)" },
  basic: {
    win: {
      zh: "这个游戏不记分数，比的是每本画册(📖)最后那句猜测离它开头的题目还有多近，最后一轮结束时所有画册会一起翻开。",
      en: "This game keeps no score. What you compare is how close the final guess in each book (📖) lands to the prompt it started with, and every book is opened at once when the last round ends."
    },
    turn: {
      zh: "每一轮所有人同时动手，轮到你画画时就照着画册上的那个词在画布(🖌️)上画一张图，轮到你猜词时就看着上一位玩家留下的画写下一个词。",
      en: "Every round everyone acts at the same time. In a drawing round you sketch the word written in your book on the canvas (🖌️), and in a guessing round you write one word for the drawing the previous player left behind."
    },
    key: {
      zh: "重点是接力，画册每轮往下家传一位，所以画的时候要让下一个人看得懂，猜的时候要尽量还原上一个词，信息才不会在中途断掉。",
      en: "The key is the relay, because each book moves one seat down every round. Draw so the next player can read it and guess so the previous word survives, otherwise the chain breaks halfway."
    }
  },
  sections: [
    {
      id: "books",
      label: { zh: "画册与轮数", en: "Books and rounds" },
      html: {
        zh: "<p>开局时每位玩家都拿到一本属于自己的画册(📖)，里面只写着一个题目词，只有本轮持有这本画册的人能看到它。</p>"
          + "<p>每过一轮画册就往下家传一位，所以你在第几轮拿到的画册，里面装的就是前几位玩家接力留下的东西。</p>"
          + "<p>总轮数等于玩家人数（人数为偶数）或人数减一（人数为奇数，最少两轮），这样每本画册都会被好几位玩家经手。</p>"
          + "<p>轮次按画画和猜词交替推进，全部提交后先暂停。所有人按 Next Round 后才传递画册进入下一轮。</p>",
        en: "<p>At the start every player owns one book (📖) that holds a single prompt word, and only the player currently holding that book can see it.</p>"
          + "<p>Each round every book passes one seat down, so the book you hold in a later round already carries what several earlier players added to it.</p>"
          + "<p>The number of rounds equals the player count when it is even, or the player count minus one when it is odd, with two rounds as the minimum, so several players touch every book.</p>"
          + "<p>Rounds alternate between drawing and guessing. After everyone submits, the game pauses with your own submission visible. Every player must press Next Round before the books pass on.</p>"
      }
    },
    {
      id: "draw",
      label: { zh: "画画阶段", en: "Drawing round" },
      html: {
        zh: "<p>轮到你画画时，Prompt 会显示你这本画册当前的词，你要用画布(🖌️)把它画出来交给下一位玩家去猜。</p>"
          + "<p>Color 提供九种颜色，Brush 的 S、M、L、XL 是四种粗细，Eraser 切换橡皮。Clear 打开画布内确认，Clear Drawing 清空，Cancel、空白或 Esc 取消。</p>"
          + "<p>画好之后按 Submit Drawing 交卷，提交之前可以随便改，一旦提交就只能等其他玩家，本轮结束前不能再动笔。</p>",
        en: "<p>When it is your turn to draw, Prompt shows the word currently sitting in your book and you sketch it on the canvas (🖌️) for the next player to guess.</p>"
          + "<p>Color offers nine pen colours and Brush offers four widths called S, M, L and XL. Eraser rubs strokes back to white. Clear opens a confirmation over the canvas. Choose Clear Drawing to erase it, or cancel with Cancel, an outside tap or Escape.</p>"
          + "<p>Press Submit Drawing when the picture is ready. You may keep editing until you submit, and after that you simply wait for the others.</p>"
      }
    },
    {
      id: "guess",
      label: { zh: "猜词阶段", en: "Guessing round" },
      html: {
        zh: "<p>轮到你猜词时，你会看到上一位玩家刚刚画好的那张图，你要猜出他画的到底是哪个词。</p>"
          + "<p>在输入框里写下答案再按 Submit Guess，你写的这个词会作为文字进入画册，变成下一位玩家要画的内容。</p>"
          + "<p>房间打开答案长度提示时，每次猜词都会显示 Answer length，计算这张图对应词的非空白字符数。后续轮次使用上一位玩家真正作画时的词。</p>",
        en: "<p>In a guessing round you are shown the picture the previous player has just drawn, and you have to work out which word it stands for.</p>"
          + "<p>Type your answer and press Submit Guess. Your word enters the book as text and becomes what the next player has to draw.</p>"
          + "<p>If answer length is enabled, Answer length shows the number of non-space characters in the word used for this drawing. It appears in every guessing round, including rounds based on an earlier player's guess.</p>"
      }
    },
    {
      id: "review",
      label: { zh: "回顾与结局", en: "Review and ending" },
      html: {
        zh: "<p>最后一轮结束后游戏进入 Review，每本画册(📖)都会完整摊开：最初的题目、每一轮的画与猜、以及最后那句猜测。</p>"
          + "<p>如果最后的猜测与最初题目一致（忽略大小写、首尾空白与重复空白），这本画册会标记成 Match，否则显示 Changed。</p>"
          + "<p>游戏没有分数。所有人按 Finish Review 后才能 Play Again。Download Memories 下载包含原词、完整图片与猜词的 HTML 回忆文件。</p>",
        en: "<p>After the last round the game moves to Review and every book (📖) is laid out in full: the original prompt, each round's drawing and guess, and the final guess.</p>"
          + "<p>A book is marked Match when its final guess equals the original prompt after ignoring letter case, trimming outer whitespace and collapsing repeated whitespace. Otherwise it is marked Changed.</p>"
          + "<p>Nothing is scored here. Everyone must press Finish Review before Play Again becomes available. Download Memories saves the prompts, full drawings and guesses in a self-contained HTML file.</p>"
      }
    },
    {
      id: "options",
      label: { zh: "房间设置", en: "Room options" },
      html: {
        zh: "<p>题库语言决定 Prompt 用中文还是英文出题，房间里所有玩家共用同一套题库。</p>"
          + "<p>Show answer length 打开之后，猜词阶段会额外显示答案的字数，让猜词轻松一些。</p>"
          + "<p>由发起 Start 的玩家在 Room Control 的 Room 中选择设置，开局后不再变化。玩家旁的圆、菱形、三角、方块和颜色辅助辨认座位，始终保留姓名。</p>",
        en: "<p>The prompt language decides whether Prompt hands out Chinese or English words, and every player in the room draws from the same pool.</p>"
          + "<p>With Show answer length turned on, the guessing round also reveals how many characters the answer has, which makes guessing easier.</p>"
          + "<p>The player pressing Start chooses these options in Room Control before play. They stay fixed during play. Colored circles, diamonds, triangles and squares distinguish seats alongside each player's full name.</p>"
      }
    }
  ]
};

const DRAW_GUESS_EXPLAIN = {
  game_title: { zh: "你画我猜接力(🎨)，画册在玩家之间一轮轮传递的画画猜词游戏。", en: "Draw & Guess (🎨), a drawing and guessing relay where the books pass from player to player." },
  phase: { zh: "Drawing 是画画，Guessing 是猜词，Round complete 等待所有人确认，Review 是回顾画册。", en: "Drawing is sketching, Guessing is naming the picture, Round complete waits for everyone's confirmation, and Review opens the finished books." },
  round: { zh: "当前是第几轮，以及这一局一共有多少轮。", en: "Which round is running and how many rounds this game lasts in total." },
  submitted: { zh: "你本轮是否已经交卷。所有人交齐之后本轮才会结算。", en: "Whether you have already handed in this round. The round only resolves once everyone has submitted." },
  prompt: { zh: "你这本画册(📖)当前要处理的词，画画阶段照着它画，猜词阶段不看它。", en: "The word currently sitting in your book (📖). You draw it in a drawing round and you never see it in a guessing round." },
  canvas: { zh: "画布(🖌️)。按住鼠标或用手指在上面拖动就能画线，画完按 Submit Drawing 交卷。", en: "The canvas (🖌️). Drag with the mouse or a finger to draw lines, then press Submit Drawing to hand it in." },
  colors: { zh: "画笔颜色一共九种，点其中一个色块就把画笔换成那种颜色。", en: "There are nine pen colours, and clicking a swatch switches the pen to that colour." },
  color_black: { zh: "黑色画笔，画出来的线是黑色，也是默认的画笔。", en: "The black pen, which draws black lines and is the pen you start with." },
  color_red: { zh: "红色画笔，画出来的线是红色。", en: "The red pen, which draws red lines." },
  color_orange: { zh: "橙色画笔，画出来的线是橙色。", en: "The orange pen, which draws orange lines." },
  color_yellow: { zh: "黄色画笔，画出来的线是黄色。", en: "The yellow pen, which draws yellow lines." },
  color_bright_yellow: { zh: "亮黄色画笔，比普通黄色更浅更亮。", en: "The bright yellow pen, a lighter and brighter yellow than the plain one." },
  color_green: { zh: "绿色画笔，画出来的线是绿色。", en: "The green pen, which draws green lines." },
  color_blue: { zh: "蓝色画笔，画出来的线是蓝色。", en: "The blue pen, which draws blue lines." },
  color_purple: { zh: "紫色画笔，画出来的线是紫色。", en: "The purple pen, which draws purple lines." },
  color_brown: { zh: "棕色画笔，画出来的线是棕色。", en: "The brown pen, which draws brown lines." },
  brush: { zh: "笔刷粗细一共四档，S 最细，XL 最粗，选中哪一档就一直用哪一档画。", en: "There are four brush widths, from the thinnest S to the thickest XL, and the selected one is used for every stroke." },
  brush_s: { zh: "最细的笔刷(S)，适合勾细节和写小字。", en: "The thinnest brush (S), good for details and small marks." },
  brush_m: { zh: "中等粗细的笔刷(M)，日常画线用这一档最顺手。", en: "The medium brush (M), the easiest width for ordinary lines." },
  brush_l: { zh: "较粗的笔刷(L)，适合画轮廓和大块的形。", en: "The large brush (L), useful for outlines and bigger shapes." },
  brush_xl: { zh: "最粗的笔刷(XL)，适合大面积涂抹。", en: "The extra large brush (XL), useful for broad strokes." },
  clear: { zh: "在画布上打开清空确认。Clear Drawing 清空整张图，Cancel、点空白或 Esc 取消，不依赖浏览器弹窗。", en: "Open a confirmation over the canvas. Clear Drawing wipes it. Cancel, an outside tap or Escape keeps the picture. No browser popup is needed." },
  eraser: { zh: "切换橡皮，橡皮擦过的地方会变回白色，再点一次换回画笔。", en: "Switch to the eraser, which rubs strokes back to white. Press it again to return to the pen." },
  submit_drawing: { zh: "把画布(🖌️)上现在的图交出去，交给下一位玩家去猜，交完不能再改。", en: "Hand in whatever is on the canvas (🖌️) right now. It goes to the next player to guess and cannot be changed afterwards." },
  image: { zh: "上一位玩家画好的图，你要看着它猜出原本的词。", en: "The picture the previous player drew. You have to work out the original word from it." },
  answer_length: { zh: "答案的字数提示，只有房间打开这个选项时才会出现。", en: "The character count of the answer. It only appears when the room enables that option." },
  guess_input: { zh: "写下你猜的词，猜词阶段结束后它会变成下一位玩家要画的内容。", en: "Type the word you guessed. Once the round resolves it becomes what the next player has to draw." },
  submit_guess: { zh: "提交你写的猜测，提交后本轮就等其他人了。", en: "Submit the guess you typed. After that you wait for the rest of the round." },
  players: { zh: "颜色和圆、菱形、三角、方块标记辅助辨认姓名。Working 表示正在画或猜，Submitted 表示已提交，Reviewing 表示正在查看，Ready 表示已确认继续。", en: "Colored circles, diamonds, triangles and squares identify seats beside full names. Working means drawing or guessing, Submitted means handed in, Reviewing means reading results, and Ready means confirmed to continue." },
  books: { zh: "回顾阶段展开的全部画册(📖)，每本都按顺序列出题目、画和猜。", en: "Every book (📖) opened during the review, each listing its prompt, drawings and guesses in order." },
  round_end: { zh: "本轮结束后保留你自己的提交供查看，不提前公开其他人的画或词。所有人确认后才传递画册。", en: "Your own submission stays visible during the pause. Other players' words and drawings stay hidden until the books are passed on." },
  next_round: { zh: "确认看完本轮，所有玩家都按下后才进入下一轮，不会再弹确认。", en: "The next round begins only after everyone presses Next Round, with no extra confirmation." },
  confirm_end: { zh: "确认看完全部画册，所有玩家确认后才允许再开一局。游戏没有分数或额外奖励。", en: "Everyone must confirm that they have reviewed the books before another game starts. This game has no points or additional rewards." },
  memories: { zh: "下载包含玩家、配置、原始题目、图片、猜词和最终对照的独立 HTML 文件，可离线打开。", en: "Download a standalone HTML file with players, settings, prompts, original drawings, guesses and final comparisons for offline viewing." },
  restart: { zh: "所有玩家完成复盘后，在同一房间再开一局并保留语言、Bot 猜词方式与字数提示设置。", en: "Start another game after everyone finishes reviewing, keeping the language, bot guessing method and answer length setting." }
};

let drawGuessHelpWidget = null;
let drawGuessExplainWidget = null;

function initDrawGuessHelpExplain() {
  if (drawGuessHelpWidget || typeof window.obgCreateHelp !== "function") return;
  drawGuessHelpWidget = window.obgCreateHelp(DRAW_GUESS_HELP_CONFIG);
  drawGuessExplainWidget = window.obgCreateExplain({
    gameId: "draw_guess",
    attribute: "data-draw-guess-explain",
    explanations: DRAW_GUESS_EXPLAIN,
    button: drawGuessExplainButton,
    root: () => document.querySelector('.game-panel[data-game-theme="draw_guess"]'),
    bypass: ["#drawGuessHelpBtn", "#drawGuessExplainBtn"],
    onChange: (active) => {
      if (active) {
        hideDrawGuessTooltip();
        closeDrawGuessClearConfirm(false);
        endDrawGuess();
      }
    }
  });
  drawGuessHelpButton?.addEventListener("click", () => {
    drawGuessExplainWidget?.exit();
    drawGuessHelpWidget.open();
  });
  drawGuessExplainButton?.addEventListener("click", () => drawGuessExplainWidget?.toggle());
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDrawGuessHelpExplain);
} else {
  initDrawGuessHelpExplain();
}

const drawGuessConfigBox = document.getElementById("drawGuessConfigBox");
const drawGuessLanguageRow = document.getElementById("drawGuessLanguageRow");
const drawGuessLanguageSelect = document.getElementById("drawGuessLanguageSelect");
const drawGuessGuessMethodRow = document.getElementById("drawGuessGuessMethodRow");
const drawGuessGuessMethodSelect = document.getElementById("drawGuessGuessMethodSelect");
const drawGuessAnswerLengthOptionRow = document.getElementById("drawGuessAnswerLengthOptionRow");
const drawGuessAnswerLengthToggle = document.getElementById("drawGuessAnswerLengthToggle");

const drawGuessPhaseLabel = document.getElementById("drawGuessPhase");
const drawGuessRoundLabel = document.getElementById("drawGuessRound");
const drawGuessTotalRoundsLabel = document.getElementById("drawGuessTotalRounds");
const drawGuessSubmittedLabel = document.getElementById("drawGuessSubmitted");
const drawGuessPromptRow = document.getElementById("drawGuessPromptRow");
const drawGuessPromptLabel = document.getElementById("drawGuessPrompt");
const drawGuessDrawArea = document.getElementById("drawGuessDrawArea");
const drawGuessGuessArea = document.getElementById("drawGuessGuessArea");
const drawGuessCanvas = document.getElementById("drawGuessCanvas");
const drawGuessClearBtn = document.getElementById("drawGuessClearBtn");
const drawGuessEraserBtn = document.getElementById("drawGuessEraserBtn");
const drawGuessSubmitDrawBtn = document.getElementById("drawGuessSubmitDrawBtn");
const drawGuessImage = document.getElementById("drawGuessImage");
const drawGuessAnswerLengthHintRow = document.getElementById("drawGuessAnswerLengthHintRow");
const drawGuessAnswerLengthLabel = document.getElementById("drawGuessAnswerLength");
const drawGuessInput = document.getElementById("drawGuessInput");
const drawGuessSubmitGuessBtn = document.getElementById("drawGuessSubmitGuessBtn");
const drawGuessPlayers = document.getElementById("drawGuessPlayers");
const drawGuessReview = document.getElementById("drawGuessReview");
const drawGuessBooks = document.getElementById("drawGuessBooks");
const drawGuessRestartBtn = document.getElementById("drawGuessRestartBtn");
const drawGuessColorPalette = document.getElementById("drawGuessColorPalette");
const drawGuessColorButtons = drawGuessColorPalette
  ? Array.from(drawGuessColorPalette.querySelectorAll("button[data-color]"))
  : [];
const drawGuessBrushSizes = document.getElementById("drawGuessBrushSizes");
const drawGuessBrushButtons = drawGuessBrushSizes
  ? Array.from(drawGuessBrushSizes.querySelectorAll("button[data-size]"))
  : [];
const drawGuessCtx = drawGuessCanvas ? drawGuessCanvas.getContext("2d") : null;
const drawGuessLobby = document.getElementById("drawGuessLobby");
const drawGuessTable = document.getElementById("drawGuessTable");
const drawGuessClearConfirm = document.getElementById("drawGuessClearConfirm");
const drawGuessClearCancelBtn = document.getElementById("drawGuessClearCancelBtn");
const drawGuessClearConfirmBtn = document.getElementById("drawGuessClearConfirmBtn");
const drawGuessRoundEnd = document.getElementById("drawGuessRoundEnd");
const drawGuessRoundImage = document.getElementById("drawGuessRoundImage");
const drawGuessRoundText = document.getElementById("drawGuessRoundText");
const drawGuessNextRoundBtn = document.getElementById("drawGuessNextRoundBtn");
const drawGuessConfirmEndBtn = document.getElementById("drawGuessConfirmEndBtn");
const drawGuessMemoriesBtn = document.getElementById("drawGuessMemoriesBtn");
const drawGuessTooltip = document.getElementById("drawGuessTooltip");

let currentDrawGuessView = null;

let drawGuessLastRound = null;
let drawGuessLastPhase = null;
let drawGuessIsDrawing = false;
let drawGuessHasDrawn = false;
let drawGuessIsErasing = false;
let drawGuessBrushColor = "#000000";
let drawGuessBrushSize = 3;
let drawGuessPointerId = null;
let drawGuessConfigRoomId = null;
let drawGuessRenderedRoomId = null;
let drawGuessReviewRendered = false;
let drawGuessPending = null;
let drawGuessPendingTimer = null;
let drawGuessTooltipTimer = null;
let drawGuessTooltipGesture = null;

const drawGuessActionButtons = {
  submit_drawing: drawGuessSubmitDrawBtn,
  submit_guess: drawGuessSubmitGuessBtn,
  next_round: drawGuessNextRoundBtn,
  confirm_end: drawGuessConfirmEndBtn,
};

function showDrawGuessHeaderActions(show) {
  document.getElementById("drawGuessHeaderActions").style.display = show ? "flex" : "none";
  const heading = document.querySelector(".game-panel-title h2");
  if (show) {
    heading.dataset.drawGuessExplain = "game_title";
  } else {
    delete heading.dataset.drawGuessExplain;
  }
  if (!show) {
    drawGuessHelpWidget?.close();
    drawGuessExplainWidget?.exit();
    hideDrawGuessTooltip();
    closeDrawGuessClearConfirm(false);
    endDrawGuess();
  }
}

function syncDrawGuessConfig(config) {
  drawGuessLanguageSelect.value = config?.language === "en" ? "en" : "zh";
  drawGuessGuessMethodSelect.value = config?.guess_method === "cv" ? "cv" : "normal";
  drawGuessAnswerLengthToggle.checked = config?.show_answer_length === true;
}

function getDrawGuessConfig() {
  if (currentRoomState?.status !== "lobby" && currentDrawGuessView?.config) {
    return { ...currentDrawGuessView.config };
  }
  return {
    language: drawGuessLanguageSelect.value || "zh",
    guess_method: drawGuessGuessMethodSelect.value || "normal",
    show_answer_length: drawGuessAnswerLengthToggle.checked,
  };
}

function updateDrawGuessLanguageRow() {
  const showRow = currentRoomState && currentGameType === "draw_guess" && currentRoomState.status === "lobby";
  if (currentRoomState?.game_type === "draw_guess" && drawGuessConfigRoomId !== currentRoomState.room_id) {
    clearDrawGuessState();
    drawGuessConfigRoomId = currentRoomState.room_id;
    syncDrawGuessConfig(currentRoomState.game_config);
    document.getElementById("drawGuessPlayersDetails").open = window.innerWidth > 700;
  }
  if (showRow) {
    drawGuessLobby.classList.remove("hidden");
    drawGuessTable.classList.add("hidden");
  }
  if (drawGuessConfigBox) {
    drawGuessConfigBox.classList.toggle("hidden", !showRow);
    drawGuessConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (drawGuessLanguageRow) {
    drawGuessLanguageRow.classList.toggle("hidden", !showRow);
    drawGuessLanguageRow.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (drawGuessGuessMethodRow) {
    drawGuessGuessMethodRow.classList.toggle("hidden", !showRow);
    drawGuessGuessMethodRow.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (drawGuessAnswerLengthOptionRow) {
    drawGuessAnswerLengthOptionRow.classList.toggle("hidden", !showRow);
    drawGuessAnswerLengthOptionRow.setAttribute("aria-hidden", (!showRow).toString());
  }
}

function clearDrawGuessState() {
  endDrawGuess();
  closeDrawGuessClearConfirm(false);
  hideDrawGuessTooltip();
  clearTimeout(drawGuessPendingTimer);
  drawGuessPending = null;
  drawGuessConfigRoomId = null;
  drawGuessReviewRendered = false;
  drawGuessRenderedRoomId = null;
  currentDrawGuessView = null;
  drawGuessLastRound = null;
  drawGuessLastPhase = null;
  drawGuessIsDrawing = false;
  drawGuessHasDrawn = false;
  drawGuessBrushColor = "#000000";
  drawGuessBrushSize = 3;
  setDrawGuessTool(false);
  updateDrawGuessColorButtons();
  updateDrawGuessBrushButtons();
  drawGuessPhaseLabel.textContent = "-";
  drawGuessRoundLabel.textContent = "-";
  drawGuessTotalRoundsLabel.textContent = "-";
  drawGuessSubmittedLabel.textContent = "-";
  drawGuessPromptLabel.textContent = "-";
  if (drawGuessAnswerLengthLabel) {
    drawGuessAnswerLengthLabel.textContent = "-";
  }
  if (drawGuessAnswerLengthHintRow) {
    drawGuessAnswerLengthHintRow.classList.add("hidden");
  }
  drawGuessPlayers.innerHTML = "";
  drawGuessBooks.innerHTML = "";
  drawGuessReview.classList.add("hidden");
  drawGuessRoundEnd.classList.add("hidden");
  drawGuessLobby.classList.remove("hidden");
  drawGuessTable.classList.add("hidden");
  drawGuessDrawArea.classList.add("hidden");
  drawGuessGuessArea.classList.add("hidden");
  drawGuessPromptRow.classList.remove("hidden");
  if (drawGuessInput) {
    drawGuessInput.value = "";
  }
  if (drawGuessImage) {
    drawGuessImage.removeAttribute("src");
  }
  clearDrawGuessCanvas();
  updateDrawGuessButtons();
}

function updateDrawGuessColorButtons() {
  if (!drawGuessColorButtons.length) {
    return;
  }
  drawGuessColorButtons.forEach((button) => {
    const color = button.dataset.color;
    const isActive = color === drawGuessBrushColor;
    button.classList.toggle("color-active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function updateDrawGuessBrushButtons() {
  if (!drawGuessBrushButtons.length) {
    return;
  }
  drawGuessBrushButtons.forEach((button) => {
    const size = Number.parseFloat(button.dataset.size);
    const isActive = Number.isFinite(size) && size === drawGuessBrushSize;
    button.classList.toggle("tool-active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function getDrawGuessLineWidth() {
  const baseSize = Number.isFinite(drawGuessBrushSize) ? drawGuessBrushSize : 3;
  return baseSize * 2 * (drawGuessIsErasing ? 4 : 1);
}

function setDrawGuessBrushSize(size) {
  const nextSize = Number.parseFloat(size);
  if (!Number.isFinite(nextSize) || nextSize <= 0) {
    return;
  }
  drawGuessBrushSize = nextSize;
  if (drawGuessCtx) {
    drawGuessCtx.lineWidth = getDrawGuessLineWidth();
  }
  updateDrawGuessBrushButtons();
}

function setDrawGuessColor(color) {
  if (typeof color !== "string" || !color.trim()) {
    return;
  }
  drawGuessBrushColor = color;
  if (drawGuessIsErasing) {
    setDrawGuessTool(false);
  } else if (drawGuessCtx) {
    drawGuessCtx.strokeStyle = drawGuessBrushColor;
  }
  updateDrawGuessColorButtons();
}

function setDrawGuessTool(isErasing) {
  drawGuessIsErasing = !!isErasing;
  if (drawGuessCtx) {
    drawGuessCtx.globalCompositeOperation = "source-over";
    drawGuessCtx.strokeStyle = drawGuessIsErasing ? "#ffffff" : drawGuessBrushColor;
    drawGuessCtx.lineWidth = getDrawGuessLineWidth();
    drawGuessCtx.beginPath();
  }
  if (drawGuessEraserBtn) {
    drawGuessEraserBtn.classList.toggle("tool-active", drawGuessIsErasing);
    drawGuessEraserBtn.setAttribute("aria-pressed", String(drawGuessIsErasing));
  }
}

function clearDrawGuessCanvas() {
  if (!drawGuessCtx || !drawGuessCanvas) {
    return;
  }
  endDrawGuess();
  const previousComposite = drawGuessCtx.globalCompositeOperation;
  drawGuessCtx.globalCompositeOperation = "source-over";
  drawGuessCtx.fillStyle = "#fff";
  drawGuessCtx.fillRect(0, 0, drawGuessCanvas.width, drawGuessCanvas.height);
  drawGuessCtx.globalCompositeOperation = previousComposite;
  drawGuessCtx.beginPath();
  drawGuessHasDrawn = false;
}

function getDrawGuessPosition(event) {
  const rect = drawGuessCanvas.getBoundingClientRect();
  const point = event;
  const scaleX = rect.width ? drawGuessCanvas.width / rect.width : 1;
  const scaleY = rect.height ? drawGuessCanvas.height / rect.height : 1;
  return {
    x: (point.clientX - rect.left) * scaleX,
    y: (point.clientY - rect.top) * scaleY,
  };
}

function startDrawGuess(event) {
  if (!drawGuessCtx || !drawGuessCanvas || !isDrawGuessActionAvailable("submit_drawing")
      || drawGuessExplainWidget?.isActive() || !drawGuessClearConfirm.classList.contains("hidden")
      || event.isPrimary === false || event.button !== 0) {
    return;
  }
  event.preventDefault();
  drawGuessIsDrawing = true;
  drawGuessPointerId = event.pointerId;
  drawGuessCanvas.setPointerCapture(event.pointerId);
  const pos = getDrawGuessPosition(event);
  drawGuessCtx.beginPath();
  drawGuessCtx.moveTo(pos.x, pos.y);
  drawGuessCtx.lineTo(pos.x + .01, pos.y + .01);
  drawGuessCtx.stroke();
  drawGuessHasDrawn = true;
}

function moveDrawGuess(event) {
  if (!drawGuessIsDrawing || !drawGuessCtx || event.pointerId !== drawGuessPointerId) {
    return;
  }
  event.preventDefault();
  const pos = getDrawGuessPosition(event);
  drawGuessCtx.lineTo(pos.x, pos.y);
  drawGuessCtx.stroke();
}

function endDrawGuess(event) {
  if (!drawGuessIsDrawing || !drawGuessCtx) {
    return;
  }
  if (event && event.pointerId !== drawGuessPointerId) return;
  event?.preventDefault();
  drawGuessIsDrawing = false;
  const pointerId = drawGuessPointerId;
  drawGuessPointerId = null;
  if (drawGuessCanvas.hasPointerCapture(pointerId)) drawGuessCanvas.releasePointerCapture(pointerId);
  drawGuessCtx.beginPath();
}

function setupDrawGuessCanvas() {
  if (!drawGuessCanvas || !drawGuessCtx) {
    return;
  }
  drawGuessCtx.lineCap = "round";
  drawGuessCtx.lineJoin = "round";
  setDrawGuessTool(false);
  clearDrawGuessCanvas();
  updateDrawGuessColorButtons();
  updateDrawGuessBrushButtons();

  drawGuessCanvas.addEventListener("pointerdown", startDrawGuess);
  drawGuessCanvas.addEventListener("pointermove", moveDrawGuess);
  drawGuessCanvas.addEventListener("pointerup", endDrawGuess);
  drawGuessCanvas.addEventListener("pointercancel", endDrawGuess);
  drawGuessCanvas.addEventListener("lostpointercapture", endDrawGuess);
  window.addEventListener("blur", () => endDrawGuess());
}

function isDrawGuessActionAvailable(actionType) {
  if (currentGameType !== "draw_guess" || !currentDrawGuessView) {
    return false;
  }
  if (!Array.isArray(currentDrawGuessView.legal_actions)) {
    return false;
  }
  if (!currentDrawGuessView.legal_actions.includes(actionType)) {
    return false;
  }
  if (drawGuessPending) return false;
  if (actionType === "submit_guess") {
    return !!drawGuessInput.value.trim();
  }
  return true;
}

function updateDrawGuessButtons() {
  if (currentGameType !== "draw_guess") {
    Object.values(drawGuessActionButtons).forEach((button) => {
      button.classList.remove("action-allowed");
      button.disabled = true;
    });
    drawGuessClearBtn.disabled = true;
    if (drawGuessEraserBtn) {
      drawGuessEraserBtn.disabled = true;
    }
    drawGuessColorButtons.forEach((button) => {
      button.disabled = true;
    });
    drawGuessBrushButtons.forEach((button) => {
      button.disabled = true;
    });
    return;
  }
  Object.entries(drawGuessActionButtons).forEach(([actionType, button]) => {
    const allowed = isDrawGuessActionAvailable(actionType);
    if (allowed) {
      button.classList.add("action-allowed");
    } else {
      button.classList.remove("action-allowed");
    }
    button.disabled = !allowed;
  });
  const canDraw = isDrawGuessActionAvailable("submit_drawing");
  drawGuessClearBtn.disabled = !canDraw;
  if (drawGuessEraserBtn) {
    drawGuessEraserBtn.disabled = !canDraw;
  }
  drawGuessColorButtons.forEach((button) => {
    button.disabled = !canDraw;
  });
  drawGuessBrushButtons.forEach((button) => {
    button.disabled = !canDraw;
  });
  drawGuessCanvas.style.pointerEvents = canDraw ? "auto" : "none";
  drawGuessInput.disabled = !currentDrawGuessView?.legal_actions?.includes("submit_guess") || !!drawGuessPending;
  drawGuessRestartBtn.disabled = !currentDrawGuessView?.game_over || !!drawGuessPending;
}

function renderDrawGuessPlayers(view) {
  drawGuessPlayers.innerHTML = "";
  const paused = ["round_over", "review"].includes(view.phase);
  document.getElementById("drawGuessPlayerCount").textContent = `(${view.players.length})`;
  view.players.forEach((player) => {
    const line = document.createElement("div");
    line.className = "draw-guess-player";
    const name = document.createElement("span");
    name.className = "draw-guess-player-name";
    const tags = [];
    if (player.player_id === view.you) {
      tags.push("you");
    }
    if (player.is_bot) {
      tags.push("bot");
    }
    name.textContent = `${player.name || "Unknown"}${tags.length ? ` (${tags.join(", ")})` : ""}`;
    const state = document.createElement("span");
    state.className = "draw-guess-player-state";
    state.textContent = paused ? (player.ready ? "Ready" : "Reviewing") : (player.submitted ? "Submitted" : "Working");
    const marker = document.createElement("span");
    marker.textContent = ["●", "◆", "▲", "■"][player.seat % 4];
    marker.style.color = ["#245ecc", "#a94d10", "#16805b", "#8b4abb"][player.seat % 4];
    marker.setAttribute("aria-hidden", "true");
    line.dataset.drawGuessTip = `${player.name || "Unknown"}: ${state.textContent}`;
    line.append(marker, name, state);
    drawGuessPlayers.appendChild(line);
  });
}

function renderDrawGuessReview(view) {
  if (!view.review || !view.review.books) {
    drawGuessReview.classList.add("hidden");
    return;
  }
  drawGuessReview.classList.remove("hidden");
  const readyCount = view.players.filter((player) => player.ready).length;
  document.getElementById("drawGuessReviewStatus").textContent = view.game_over
    ? "No points · Compare each final guess with its original word"
    : `${readyCount}/${view.players.length} finished reviewing`;
  drawGuessConfirmEndBtn.classList.toggle("hidden", !!view.game_over);
  drawGuessConfirmEndBtn.textContent = view.ready ? "Waiting for others…" : "Finish Review";
  drawGuessRestartBtn.classList.toggle("hidden", !view.game_over);
  if (drawGuessReviewRendered) return;
  drawGuessReviewRendered = true;
  drawGuessBooks.innerHTML = "";
  view.review.books.forEach((book) => {
    const wrapper = document.createElement("details");
    wrapper.className = "draw-guess-book";
    wrapper.open = book.owner_id === view.you;
    if (book.final_match) {
      wrapper.classList.add("match");
    }
    const title = document.createElement("summary");
    title.textContent = `${book.owner_name || book.owner_id} · ${book.final_match ? "Match" : "Changed"}`;
    const summary = document.createElement("div");
    summary.className = "draw-guess-book-summary";
    const promptLine = document.createElement("div");
    promptLine.textContent = `Prompt: ${book.prompt || "-"}`;
    const finalLine = document.createElement("div");
    finalLine.textContent = `Final guess: ${book.final_guess || "-"}`;
    wrapper.appendChild(title);
    summary.append(promptLine, finalLine);
    wrapper.appendChild(summary);
    const entries = document.createElement("div");
    entries.className = "draw-guess-book-entries";

    book.entries.forEach((entry) => {
      const entryEl = document.createElement("div");
      entryEl.className = "draw-guess-review-entry";
      const label = document.createElement("div");
      label.className = "draw-guess-caption";
      const authorName = entry.author_name || entry.author_id || "unknown";
      label.textContent = `Round ${entry.round} ${entry.type} by ${authorName}`;
      entryEl.appendChild(label);
      if (entry.type === "drawing") {
        const img = document.createElement("img");
        img.src = entry.image_data || "";
        img.alt = "drawing";
        entryEl.appendChild(img);
      } else {
        const text = document.createElement("div");
        text.textContent = entry.text || "-";
        entryEl.appendChild(text);
      }
      entries.appendChild(entryEl);
    });

    wrapper.appendChild(entries);
    drawGuessBooks.appendChild(wrapper);
  });
}

function renderDrawGuessGameState(data) {
  const view = data.view;
  const roomChanged = drawGuessRenderedRoomId !== data.room_id;
  const taskChanged = roomChanged || drawGuessLastRound !== view.round || drawGuessLastPhase !== view.phase;
  const newGame = !roomChanged && view.round === 1 && view.phase === "draw" && drawGuessLastPhase === "review";
  if (roomChanged || newGame) {
    clearDrawGuessState();
    drawGuessRenderedRoomId = data.room_id;
    drawGuessConfigRoomId = data.room_id;
    document.getElementById("drawGuessPlayersDetails").open = window.innerWidth > 700;
  }
  if (taskChanged || newGame) {
    endDrawGuess();
    closeDrawGuessClearConfirm(false);
    hideDrawGuessTooltip();
    if (view.phase === "review") document.getElementById("drawGuessPlayersDetails").open = false;
  }
  currentDrawGuessView = view;
  if (drawGuessPending && (taskChanged || view.submitted || view.ready)) resetDrawGuessPending();
  if (view.config) syncDrawGuessConfig(view.config);
  if (currentGameType !== "draw_guess") {
    currentGameType = "draw_guess";
    setGamePanelVisibility("draw_guess");
  }

  drawGuessLobby.classList.add("hidden");
  drawGuessTable.classList.remove("hidden");
  const phaseNames = { draw: "Drawing", guess: "Guessing", round_over: "Round complete", review: "Review" };
  drawGuessPhaseLabel.textContent = phaseNames[view.phase] || view.phase || "-";
  drawGuessRoundLabel.textContent = view.round ?? "-";
  drawGuessTotalRoundsLabel.textContent = view.total_rounds ?? "-";
  drawGuessSubmittedLabel.textContent = ["round_over", "review"].includes(view.phase)
    ? `${view.players.filter((player) => player.ready).length}/${view.players.length} ready`
    : view.submitted ? "Submitted · Waiting for others" : "Your turn";
  drawGuessRoundEnd.classList.toggle("hidden", view.phase !== "round_over");
  document.querySelector(".draw-guess-workspace").classList.toggle("hidden", view.phase === "review");

  renderDrawGuessPlayers(view);
  logGameEvents(data);

  if (view.phase === "draw") {
    drawGuessPromptRow.classList.remove("hidden");
    drawGuessPromptLabel.textContent = view.current_prompt || "-";
    drawGuessDrawArea.classList.remove("hidden");
    drawGuessGuessArea.classList.add("hidden");
    drawGuessReview.classList.add("hidden");
    if (drawGuessAnswerLengthHintRow) {
      drawGuessAnswerLengthHintRow.classList.add("hidden");
    }
    drawGuessInput.disabled = true;
    if (taskChanged || newGame) {
      clearDrawGuessCanvas();
      setDrawGuessTool(false);
      if (view.your_submission?.image_data) {
        const image = new Image();
        image.onload = () => {
          if (drawGuessRenderedRoomId === data.room_id && currentDrawGuessView?.round === view.round
              && currentDrawGuessView?.phase === "draw" && currentDrawGuessView?.submitted) {
            drawGuessCtx.drawImage(image, 0, 0, drawGuessCanvas.width, drawGuessCanvas.height);
          }
        };
        image.src = view.your_submission.image_data;
      }
    }
    drawGuessCanvas.style.pointerEvents = view.submitted ? "none" : "auto";
  } else if (view.phase === "guess") {
    drawGuessPromptRow.classList.add("hidden");
    drawGuessDrawArea.classList.add("hidden");
    drawGuessGuessArea.classList.remove("hidden");
    drawGuessReview.classList.add("hidden");
    if (taskChanged) {
      drawGuessInput.value = view.your_submission?.text || "";
    }
    if (view.current_drawing) {
      drawGuessImage.src = view.current_drawing;
    } else {
      drawGuessImage.removeAttribute("src");
    }
    const hasAnswerLength = Number.isFinite(view.answer_length);
    if (drawGuessAnswerLengthLabel) {
      drawGuessAnswerLengthLabel.textContent = hasAnswerLength ? `${view.answer_length}` : "-";
    }
    if (drawGuessAnswerLengthHintRow) {
      drawGuessAnswerLengthHintRow.classList.toggle("hidden", !hasAnswerLength);
    }
    drawGuessInput.disabled = view.submitted;
    drawGuessCanvas.style.pointerEvents = "none";
  } else if (view.phase === "round_over") {
    drawGuessPromptRow.classList.add("hidden");
    drawGuessDrawArea.classList.add("hidden");
    drawGuessGuessArea.classList.add("hidden");
    drawGuessReview.classList.add("hidden");
    const submission = view.your_submission;
    drawGuessRoundImage.classList.toggle("hidden", !submission?.image_data);
    drawGuessRoundText.classList.toggle("hidden", !submission?.text);
    if (submission?.image_data) drawGuessRoundImage.src = submission.image_data;
    drawGuessRoundText.textContent = submission?.text || "";
    document.getElementById("drawGuessRoundEndTitle").textContent = `Round ${view.round} complete`;
    document.getElementById("drawGuessReadyCount").textContent = `${view.players.filter((player) => player.ready).length}/${view.players.length} ready`;
    drawGuessNextRoundBtn.textContent = view.ready ? "Waiting for others…" : "Next Round";
  } else if (view.phase === "review") {
    drawGuessPromptRow.classList.add("hidden");
    drawGuessDrawArea.classList.add("hidden");
    drawGuessGuessArea.classList.add("hidden");
    if (drawGuessAnswerLengthHintRow) {
      drawGuessAnswerLengthHintRow.classList.add("hidden");
    }
    drawGuessInput.disabled = true;
    drawGuessCanvas.style.pointerEvents = "none";
    renderDrawGuessReview(view);
  } else {
    drawGuessDrawArea.classList.add("hidden");
    drawGuessGuessArea.classList.add("hidden");
    drawGuessReview.classList.add("hidden");
    if (drawGuessAnswerLengthHintRow) {
      drawGuessAnswerLengthHintRow.classList.add("hidden");
    }
    drawGuessCanvas.style.pointerEvents = "none";
  }

  drawGuessLastRound = view.round;
  drawGuessLastPhase = view.phase;
  updateDrawGuessButtons();
  drawGuessExplainWidget?.refresh();
}

drawGuessClearBtn.addEventListener("click", () => {
  if (!isDrawGuessActionAvailable("submit_drawing")) return;
  endDrawGuess();
  drawGuessClearConfirm.classList.remove("hidden");
  drawGuessClearCancelBtn.focus({ preventScroll: true });
});

if (drawGuessEraserBtn) {
  drawGuessEraserBtn.addEventListener("click", () => {
    setDrawGuessTool(!drawGuessIsErasing);
  });
}

if (drawGuessColorButtons.length) {
  drawGuessColorButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const color = button.dataset.color;
      if (color) {
        setDrawGuessColor(color);
      }
    });
  });
}

if (drawGuessBrushButtons.length) {
  drawGuessBrushButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const size = Number.parseFloat(button.dataset.size);
      if (Number.isFinite(size)) {
        setDrawGuessBrushSize(size);
      }
    });
  });
}

drawGuessSubmitDrawBtn.addEventListener("click", () => {
  endDrawGuess();
  sendDrawGuessAction({ type: "submit_drawing", image_data: drawGuessCanvas.toDataURL("image/png") });
});

document.getElementById("drawGuessGuessForm").addEventListener("submit", (event) => {
  event.preventDefault();
  if (drawGuessExplainWidget?.isActive()) return;
  const guess = drawGuessInput.value.trim();
  if (!guess) {
    log("Enter a guess");
    return;
  }
  sendDrawGuessAction({ type: "submit_guess", text: guess });
});

drawGuessInput.addEventListener("input", () => {
  updateDrawGuessButtons();
});

if (drawGuessRestartBtn) {
  drawGuessRestartBtn.addEventListener("click", () => {
    if (!currentDrawGuessView?.game_over) return;
    emitRoomStart();
  });
}

setupDrawGuessCanvas();

function closeDrawGuessClearConfirm(restoreFocus = true) {
  const wasOpen = !drawGuessClearConfirm.classList.contains("hidden");
  drawGuessClearConfirm.classList.add("hidden");
  if (wasOpen && restoreFocus && !drawGuessClearBtn.disabled) drawGuessClearBtn.focus({ preventScroll: true });
}

function resetDrawGuessPending() {
  clearTimeout(drawGuessPendingTimer);
  drawGuessPending = null;
  updateDrawGuessButtons();
}

function sendDrawGuessAction(action) {
  if (!isDrawGuessActionAvailable(action.type) || drawGuessExplainWidget?.isActive()) return;
  if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
  drawGuessPending = action.type;
  updateDrawGuessButtons();
  sendAction(action);
  drawGuessPendingTimer = setTimeout(resetDrawGuessPending, 8000);
}

function hideDrawGuessTooltip() {
  clearTimeout(drawGuessTooltipTimer);
  drawGuessTooltip.classList.add("hidden");
}

function showDrawGuessTooltip(node) {
  if (drawGuessExplainWidget?.isActive()) return;
  hideDrawGuessTooltip();
  drawGuessTooltip.textContent = node.dataset.drawGuessTip;
  drawGuessTooltip.classList.remove("hidden");
  const rect = node.getBoundingClientRect();
  const box = drawGuessTooltip.getBoundingClientRect();
  drawGuessTooltip.style.left = `${Math.max(8, Math.min(innerWidth - box.width - 8, rect.left))}px`;
  const top = rect.bottom + box.height + 6 > innerHeight - 8 ? Math.max(8, rect.top - box.height - 6) : rect.bottom + 6;
  drawGuessTooltip.style.top = `${top}px`;
  drawGuessTooltipTimer = setTimeout(hideDrawGuessTooltip, 3000);
}

drawGuessClearCancelBtn.addEventListener("click", () => closeDrawGuessClearConfirm());
drawGuessClearConfirmBtn.addEventListener("click", () => {
  if (isDrawGuessActionAvailable("submit_drawing")) clearDrawGuessCanvas();
  closeDrawGuessClearConfirm();
});
document.addEventListener("click", (event) => {
  if (!drawGuessClearConfirm.classList.contains("hidden")
      && !event.target.closest(".draw-guess-clear-card, #drawGuessClearBtn")) closeDrawGuessClearConfirm();
});
document.addEventListener("keydown", (event) => {
  if (drawGuessClearConfirm.classList.contains("hidden")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeDrawGuessClearConfirm();
  } else if (event.key === "Tab") {
    event.preventDefault();
    const focusConfirm = document.activeElement === drawGuessClearCancelBtn;
    (focusConfirm ? drawGuessClearConfirmBtn : drawGuessClearCancelBtn).focus({ preventScroll: true });
  }
});
drawGuessNextRoundBtn.addEventListener("click", () => sendDrawGuessAction({ type: "next_round" }));
drawGuessConfirmEndBtn.addEventListener("click", () => sendDrawGuessAction({ type: "confirm_end" }));
drawGuessMemoriesBtn.addEventListener("click", () => downloadMemoriesFile(roomId, drawGuessMemoriesBtn));

document.getElementById("drawGuessPanel").addEventListener("pointerover", (event) => {
  const node = event.target.closest("[data-draw-guess-tip]");
  if (event.pointerType === "mouse" && node && !node.contains(event.relatedTarget)) showDrawGuessTooltip(node);
});
document.getElementById("drawGuessPanel").addEventListener("pointerout", (event) => {
  const node = event.target.closest("[data-draw-guess-tip]");
  if (event.pointerType === "mouse" && node && !node.contains(event.relatedTarget)) hideDrawGuessTooltip();
});
document.getElementById("drawGuessPanel").addEventListener("pointerdown", (event) => {
  const node = event.target.closest("[data-draw-guess-tip]");
  if (!node || event.pointerType === "mouse" || event.target.closest("button, input, summary")) return;
  drawGuessTooltipGesture = { node, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
});
document.addEventListener("pointermove", (event) => {
  const gesture = drawGuessTooltipGesture;
  if (gesture && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) drawGuessTooltipGesture = null;
});
document.addEventListener("pointerup", (event) => {
  const gesture = drawGuessTooltipGesture;
  drawGuessTooltipGesture = null;
  if (gesture?.pointerId === event.pointerId && gesture.node.contains(event.target)) showDrawGuessTooltip(gesture.node);
});
document.addEventListener("pointercancel", () => { drawGuessTooltipGesture = null; });
window.addEventListener("scroll", hideDrawGuessTooltip, true);
socket.on("room:state", (state) => {
  if (state.game_type === "draw_guess") updateDrawGuessLanguageRow();
});
socket.on("system:error", resetDrawGuessPending);
if (typeof currentRoomState !== "undefined" && currentRoomState?.game_type === "draw_guess") updateDrawGuessLanguageRow();
