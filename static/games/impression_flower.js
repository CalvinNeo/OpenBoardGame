// Impression Flower — stamp-and-guess drawing game.
// Rules and UI notes: designs/13.1.md. Help / Explain / Hint follow designs/task40.md.
(function () {
  'use strict';

  const GAME_ID = 'impression_flower';
  const EXPLAIN_ATTR = 'data-impression-flower-explain';
  const TIP_ATTR = 'data-impression-flower-tip';
  const byId = (id) => document.getElementById(id);
  const QUOTE = String.fromCharCode(34);
  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', [QUOTE]: '&quot;', "'": '&#39;' };
  const esc = (value) => String(value ?? '').split('').map((ch) => ESCAPES[ch] || ch).join('');
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const show = (node, visible) => node?.classList.toggle('hidden', !visible);

  const SELECTION_PADDING = 6;
  const ROTATE_BUTTON_OFFSET = 8;
  const ROTATE_STEP_DEG = 5;
  const ROTATE_HOLD_SPEED = 120;
  const PRESS_MAX_MS = 500;
  const TAP_SLOP = 9;
  const PLAYER_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2'];
  const PLAYER_SHAPES = ['circle', 'square', 'triangle', 'diamond', 'circle', 'square'];
  const SHAPE_LABELS = { circle: 'Circle', triangle: 'Triangle', square: 'Square', bar: 'Bar' };
  const PHASE_LABELS = {
    draw: 'Drawing',
    guess: 'Matching',
    round_end: 'Round results',
    final_review: 'Final scores',
    game_over: 'Game over'
  };

  const panel = byId('impressionFlowerPanel');
  const lobbyEl = byId('impressionLobby');
  const tableEl = byId('impressionTable');
  const phaseLabel = byId('impressionPhase');
  const roundLabel = byId('impressionRound');
  const roundsPerGuesserLabel = byId('impressionRoundsPerGuesser');
  const guesserLabel = byId('impressionGuesser');
  const roleLabel = byId('impressionRole');
  const scoreLabel = byId('impressionScore');
  const promptRow = byId('impressionPromptRow');
  const promptLabel = byId('impressionPrompt');
  const stampsLeftLabel = byId('impressionStampsLeft');
  const drawArea = byId('impressionDrawArea');
  const waitNote = byId('impressionWaitNote');
  const canvasWrap = byId('impressionCanvasWrap');
  const canvas = byId('impressionCanvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const maskEl = byId('impressionMask');
  const rotateControls = byId('impressionRotateControls');
  const rotateLeftBtn = byId('impressionRotateLeftBtn');
  const rotateRightBtn = byId('impressionRotateRightBtn');
  const pressMeter = byId('impressionPressMeter');
  const pressFill = byId('impressionPressFill');
  const shapeButtonsEl = byId('impressionShapeButtons');
  const shapeCaption = byId('impressionShapeCaption');
  const undoBtn = byId('impressionUndoBtn');
  const maskBtn = byId('impressionMaskBtn');
  const submitDrawBtn = byId('impressionSubmitDrawBtn');
  const maskControls = byId('impressionMaskControls');
  const maskRotationInput = byId('impressionMaskRotation');
  const maskScaleInput = byId('impressionMaskScale');
  const guessArea = byId('impressionGuessArea');
  const wordBankEl = byId('impressionWordBank');
  const guessStatusEl = byId('impressionGuessStatus');
  const drawingsEl = byId('impressionDrawings');
  const submitMatchesBtn = byId('impressionSubmitMatchesBtn');
  const roundEndEl = byId('impressionRoundEnd');
  const roundTitleEl = byId('impressionRoundTitle');
  const roundResultEl = byId('impressionRoundResult');
  const reviewListEl = byId('impressionReviewList');
  const readyStatusEl = byId('impressionReadyStatus');
  const roundActionsEl = byId('impressionRoundActions');
  const continueBtn = byId('impressionContinueBtn');
  const endBtn = byId('impressionEndBtn');
  const endConfirmEl = byId('impressionEndConfirm');
  const endConfirmBtn = byId('impressionEndConfirmBtn');
  const endCancelBtn = byId('impressionEndCancelBtn');
  const finalEl = byId('impressionFinal');
  const finalWinnerEl = byId('impressionFinalWinner');
  const breakdownEl = byId('impressionBreakdown');
  const finalRoundsEl = byId('impressionFinalRounds');
  const finalReviewEl = byId('impressionFinalReview');
  const finalStatusEl = byId('impressionFinalStatus');
  const confirmEndBtn = byId('impressionConfirmEndBtn');
  const playAgainBtn = byId('impressionPlayAgainBtn');
  const playersEl = byId('impressionPlayers');
  const tooltipEl = byId('impressionTooltip');
  const headerActionsEl = byId('impressionFlowerHeaderActions');
  const hintBtn = byId('impressionFlowerHintBtn');
  const helpBtn = byId('impressionFlowerHelpBtn');
  const explainBtn = byId('impressionFlowerExplainBtn');

  let view = null;
  let config = null;
  let configSignature = null;
  let stampHistory = [];
  let stampsLeft = 0;
  let stampsMax = 0;
  let shapeColorMap = {};
  let currentShape = null;
  let currentColor = null;
  let rotation = 0;
  let pressStart = null;
  let previewPosition = null;
  let previewStamp = null;
  let previewRaf = null;
  let activeStampIndex = null;
  let draggingStamp = null;
  let maskTarget = null;
  let maskActive = false;
  let maskState = null;
  let maskDrag = null;
  let rotateHold = null;
  let selectedWord = null;
  let matches = {};
  let lastRoundKey = null;
  let lastPhase = null;
  let shapeButtons = [];
  let gesture = null;
  let suppressUntil = 0;
  let tooltipTimer = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;

  const send = (action) => {
    if (typeof sendAction === 'function') sendAction(action);
  };
  const isLegal = (type) => Boolean(view && Array.isArray(view.legal_actions) && view.legal_actions.includes(type));
  const playerName = (playerId) => (view?.players || []).find((player) => player.player_id === playerId)?.name || 'Guest';
  const scoreValue = () => {
    const cfg = view?.config || {};
    if (cfg.score_mode === 'fixed') return Number(cfg.score_per_correct) || 1;
    return Number(view?.last_result?.round ?? view?.round) || 1;
  };
  // ---- Help content (designs/task40.md): basics first, then mechanics ----
  const HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: '印象花语 · Impression Flower', en: 'Impression Flower' },
    basic: {
      win: {
        zh: '每位玩家都当过一次猜题者(Guesser)之后游戏结束，分数最高的人获胜。',
        en: 'The game ends once every player has been the guesser, and the highest score wins.'
      },
      turn: {
        zh: '当出题者(Setter)时，用有限的印章(Stamp)画出只有你知道的词。当猜题者(Guesser)时，把词库里的词配到对应的画上。',
        en: 'As a setter you stamp a picture of a word only you can see. As the guesser you pair the words in the bank with the drawings.'
      },
      key: {
        zh: '印章很少，画得太直白会被一眼认出来，画得太抽象又会被配错词，所以每一枚的位置、角度和深浅都是在给猜题者递线索。',
        en: 'You only get a few stamps. Too literal gives the word away and too abstract gets it mismatched, so every position, angle and shade is a clue for the guesser.'
      }
    },
    sections: [
      {
        id: 'roles',
        label: { zh: '角色与轮次', en: 'Roles and rounds' },
        html: {
          zh: '<p>每一轮有一个人当猜题者(Guesser)，其余的人都是出题者(Setter)。猜题者这一轮不画画，只等别人交稿。</p>'
            + '<p>系统给每位出题者发一个只有他自己能看到的词，再额外抽 2 个干扰词，和出题者的词一起放进词库。</p>'
            + '<p>同一位猜题者要连闯数关，每闯一关印章(Stamp)就少一枚。闯完之后猜题者的位置传给下一位玩家。</p>',
          en: '<p>Each round has one guesser and everyone else is a setter. The guesser does not draw and waits for the finished pictures.</p>'
            + '<p>Every setter gets a word only they can see, and two extra decoy words join the setters\' words in the word bank.</p>'
            + '<p>One guesser plays several rounds in a row and the stamp allowance shrinks after each of them. The guesser role then passes to the next player.</p>'
        }
      },
      {
        id: 'stamps',
        label: { zh: '印章作画', en: 'Stamping' },
        html: {
          zh: '<p>你的词显示在画布上方的黄色条里，印章形状和按钮在画布下方。</p>'
            + '<p>在画布上按住不放会出现预览印章(Stamp)，按得越久颜色越实，按满半秒就是最浓的颜色，松手才真正盖下去。</p>'
            + '<p>形状和颜色是绑定的，默认圆形(Circle)是红色、三角(Triangle)是绿色、方形(Square)是蓝色、长条(Bar)是黄色。</p>'
            + '<p>只有刚盖下的那一枚可以调整：它旁边的 Rotate Left（◀）和 Rotate Right（▶）按钮可以旋转它，也可以直接把它拖到别的位置，旧印章落下后固定。</p>'
            + '<p>Undo（↩）撤掉最后一枚印章并把它还给你，Submit Drawing 交稿。</p>',
          en: '<p>Your word sits in the yellow bar above the canvas, and the stamp shapes and buttons sit below it.</p>'
            + '<p>Press and hold on the canvas to preview a stamp. The longer you hold the more solid it becomes, reaching full colour after half a second, and it is only placed when you let go.</p>'
            + '<p>Shapes and colours are tied together. By default Circle is red, Triangle is green, Square is blue and Bar is yellow.</p>'
            + '<p>Only the stamp you just placed can be adjusted: the Rotate Left (◀) and Rotate Right (▶) buttons beside it rotate it, or you can drag it somewhere else. Older stamps are fixed.</p>'
            + '<p>Undo (↩) removes the last stamp and gives it back, and Submit Drawing hands the picture in.</p>'
        }
      },
      {
        id: 'mask',
        label: { zh: '废纸遮罩', en: 'The mask' },
        html: {
          zh: '<p>按 Mask（🧻）取出一张废纸遮罩，它是画布上一块可以拖动的虚线方框，代表印章上要被挖掉的部分。</p>'
            + '<p>遮罩打开时，挖空会作用在当前选中的印章上（如果它还没被遮罩处理过），否则作用在下一枚盖下的印章上。</p>'
            + '<p>Angle（🧻）调挖空的角度，Size（🧻）调挖空的大小。印章盖下后遮罩会自动收起。</p>',
          en: '<p>Press Mask (🧻) to pull out the waste paper mask, a draggable dashed square on the canvas that marks the part to cut away from a stamp.</p>'
            + '<p>While it is open the cut applies to the selected stamp if it has not been masked yet, and otherwise to the next stamp you place.</p>'
            + '<p>Angle (🧻) sets the angle of the cut and Size (🧻) sets how big it is. The mask closes by itself once the stamp is placed.</p>'
        }
      },
      {
        id: 'matching',
        label: { zh: '配对与计分', en: 'Matching and scoring' },
        html: {
          zh: '<p>所有出题者交稿后进入配对阶段。词库固定在画面顶部，滚动时不会移走。</p>'
            + '<p>配对时先点一个词再点画下面的虚线框，也可以直接把词拖进框里。每张画都要配一个词，同一个词不能用两次。</p>'
            + '<p>画上放好的词旁边有删除号（✕），点它或者点词库里划掉的词，就能把这个词退回词库重新分配。点周围空白处取消当前选中的词。</p>'
            + '<table><thead><tr><th>情况</th><th>猜题者</th><th>出题者</th></tr></thead><tbody>'
            + '<tr><td>画被配上正确的词</td><td>+当前关卡数</td><td>+当前关卡数</td></tr>'
            + '<tr><td>画被配错</td><td>0</td><td>0</td></tr>'
            + '<tr><td>评价 Up（👍）或 Down（👎），房间开启评价时</td><td>—</td><td>+1 或 −1</td></tr>'
            + '</tbody></table>'
            + '<p>猜题阶段作者是公开的，所以猜题者既要看画，也要琢磨是谁画的。</p>',
          en: '<p>Matching starts once every setter has submitted. The word bank stays pinned at the top while you scroll.</p>'
            + '<p>To pair, tap a word and then the dashed box under a drawing, or drag the word straight into the box. Every drawing needs a word and no word may be used twice.</p>'
            + '<p>A word on a drawing shows a remove mark (✕). Tap it, or a struck-through word in the bank, to send that word back. Tap empty space to clear the word you selected.</p>'
            + '<table><thead><tr><th>Case</th><th>Guesser</th><th>Setter</th></tr></thead><tbody>'
            + '<tr><td>Drawing matched to its real word</td><td>+ round number</td><td>+ round number</td></tr>'
            + '<tr><td>Drawing matched to the wrong word</td><td>0</td><td>0</td></tr>'
            + '<tr><td>Up (👍) or Down (👎) vote, when the room enables votes</td><td>—</td><td>+1 or −1</td></tr>'
            + '</tbody></table>'
            + '<p>Authors are public during matching, so the guesser reads the picture and who drew it.</p>'
        }
      },
      {
        id: 'review',
        label: { zh: '结算与回顾', en: 'Results and review' },
        html: {
          zh: '<p>配对结束后进入本轮结算。回顾区逐张展示每幅画的真实词和被配上的词。配对正确的画是绿框并标着 Correct（✓），配错的是红框并标着 Not matched（✗），和你有关的画会额外加亮。</p>'
            + '<p>所有人都按 Next Round 之后才会开始下一关。想就此收工可以按 End Game，它会直接进入终局结算。</p>'
            + '<p>如果房间开启了评价功能，可以给别人的画点 Up（👍）或 Down（👎），每个赞给作者加 1 分，每个踩减 1 分，不能评价自己的画。</p>',
          en: '<p>When matching is done the round pauses on its results. Review shows every drawing with its real word and the guessed word. A correct pair is framed green and tagged Correct (✓), a miss is framed red and tagged Not matched (✗), and drawings that involve you are highlighted.</p>'
            + '<p>The next round only starts after everyone presses Next Round. End Game closes the game instead and goes straight to the final scores.</p>'
            + '<p>When the room enables votes you can press Up (👍) or Down (👎) on someone else\'s drawing. Each vote changes that author\'s score by 1 and you cannot vote on your own drawing.</p>'
        }
      },
      {
        id: 'ending',
        label: { zh: '终局与再来一局', en: 'Final scores and replay' },
        html: {
          zh: '<p>终局面板列出每个人的总分和得分来源：当猜题者配对得了多少分，当出题者被认出得了多少分，评价又带来多少分。总分最高的人名字旁会有奖杯（🏆），折叠的 Round by round 里可以逐轮查看。</p>'
            + '<p>所有人都按 Confirm Results 之后才会出现 Play Again，用同样的玩家再开一局。</p>'
            + '<p>卡住时可以按 Hint（💡），它会按当前局势列出你现在最该做的事。</p>',
          en: '<p>The final panel lists every player\'s total and where it came from: points earned as the guesser, points earned as a setter whose drawing was recognised, and points from votes. The leader gets a trophy (🏆), and Round by round lets you check each round.</p>'
            + '<p>Play Again appears only after everyone presses Confirm Results, and it starts a fresh game with the same players.</p>'
            + '<p>If you are stuck, press Hint (💡) for a ranked list of what to do next.</p>'
        }
      }
    ]
  };
  const EXPLANATIONS = {
    hint: { zh: `Hint（💡）：按当前局势列出你现在最该做的事，并说明理由。`, en: `Hint (💡): lists what you should do now, ranked by priority, with the reason for each step.` },
    phase: { zh: `当前阶段。Drawing 是出题者作画，Matching 是猜题者配对，Round results 是本轮结算，Final scores 是终局结算。`, en: `The current phase. Drawing is the setters stamping, Matching is the guesser pairing words, Round results is the round summary, Final scores is the end of the game.` },
    round: { zh: `当前是这位猜题者(Guesser)的第几关，以及他一共要闯几关。`, en: `Which round of the current guesser's run is being played, and how many rounds that run lasts.` },
    guesser: { zh: `本轮的猜题者(Guesser)，他不作画，只负责把词配到画上。`, en: `This round's guesser, who does not draw and only pairs words with the pictures.` },
    role: { zh: `你本轮的角色。Guesser 是猜题者，Setter 是出题者。`, en: `Your role this round. Guesser means you match words, Setter means you draw.` },
    score: { zh: `你当前的分数。`, en: `Your current score.` },
    prompt: { zh: `系统分配给你的词，只有你知道，你要用印章(Stamp)把它画出来。`, en: `The word the system gave you. Only you can see it, and you have to draw it with stamps.` },
    stamps_left: { zh: `你本关还剩几枚印章(Stamp)，每盖一枚就少一枚，Undo 会还回来。`, en: `How many stamps you may still place this round. Each stamp placed costs one and Undo gives it back.` },
    canvas: { zh: `画布。按住不放会出现预览印章(Stamp)，按得越久颜色越实，松手才真正盖下去。最新的一枚可以拖动和旋转。`, en: `The canvas. Press and hold to preview a stamp, hold longer for a more solid colour, and release to place it. The newest stamp can be dragged and rotated.` },
    mask_overlay: { zh: `废纸遮罩，拖动它可以决定印章上哪一块被挖掉。`, en: `The waste paper mask. Drag it to choose which part of the stamp gets cut away.` },
    rotate_left: { zh: `Rotate Left（◀）：按住可以持续逆时针旋转最新盖下的印章(Stamp)。`, en: `Rotate Left (◀): hold it to keep turning the newest stamp counterclockwise.` },
    rotate_right: { zh: `Rotate Right（▶）：按住可以持续顺时针旋转最新盖下的印章(Stamp)。`, en: `Rotate Right (▶): hold it to keep turning the newest stamp clockwise.` },
    shape: { zh: `选择印章(Stamp)的形状，每个形状固定绑定一种颜色。`, en: `Pick the shape of your stamp. Every shape is tied to one fixed colour.` },
    color_hint: { zh: `颜色跟着形状走，所以选定形状的同时颜色也就定下来了。`, en: `Colours follow shapes, so choosing a shape also chooses its colour.` },
    undo: { zh: `Undo（↩）：撤掉最后一枚印章(Stamp)，并把这枚印章还给你。`, en: `Undo (↩): remove the last stamp you placed and get that stamp back.` },
    mask_toggle: { zh: `Mask（🧻）：打开或关闭废纸遮罩。遮罩打开时，选中的印章或下一枚印章会被挖掉一块。`, en: `Mask (🧻): open or close the waste paper mask. While it is open the selected stamp or the next stamp loses a piece of itself.` },
    submit_drawing: { zh: `提交你的画。所有人都交完之后进入配对阶段。`, en: `Submit your picture. Matching starts once every setter has submitted.` },
    wait_note: { zh: `等待提示：这一轮你不用画画，或者你的画已经交上去了，正在等其他人。`, en: `Waiting note: you do not draw this round, or your picture is already in and you are waiting for the others.` },
    mask_rotation: { zh: `Angle（🧻）：旋转废纸遮罩，决定挖空部分的角度。`, en: `Angle (🧻): rotate the waste paper mask to set the angle of the cut.` },
    mask_scale: { zh: `Size（🧻）：缩放废纸遮罩，决定挖空部分的大小。`, en: `Size (🧻): scale the waste paper mask to set the size of the cut.` },
    word_bank: { zh: `词库，里面既有每位出题者(Setter)的真词，也有 2 个干扰词。点词再点画上的虚线框即可配对。`, en: `The word bank with every setter's real word plus two decoys. Tap a word, then the dashed box on a drawing.` },
    word_chip: { zh: `一个候选词。点一下选中它再点画上的虚线框，或者直接拖进框里。划掉的词表示已经配给了某张画，点它可以退回。`, en: `One candidate word. Tap it and then the dashed box on a drawing, or drag it straight in. A struck-through word is already on a drawing; tap it to take it back.` },
    drawings: { zh: `本轮所有出题者(Setter)交上来的画，猜题者(Guesser)要把词配上去。`, en: `All the pictures the setters handed in this round. The guesser has to match words to them.` },
    drawing: { zh: `一张画。配对阶段不隐藏作者，所以你能看到它是谁画的。`, en: `One picture. Authors are not hidden during matching, so you can see who drew it.` },
    drawing_author: { zh: `这幅画的作者，配对阶段作者是公开的。颜色和形状标记对应底部的玩家列表。`, en: `The author of this picture, which stays public during matching. The colour and shape match the player list at the bottom.` },
    dropzone: { zh: `配对框。先在词库里选好一个词再点这里，或者直接把词拖进来。`, en: `The matching box. Select a word in the bank and tap here, or drag a word straight in.` },
    assigned_word: { zh: `你已经配上去的词，后面的删除号（✕）表示点一下就能把它退回词库重新分配。`, en: `The word you already assigned. The remove mark (✕) means tapping it sends the word back to the bank.` },
    submit_matches: { zh: `提交全部配对。每一张画都配好词之后才能按下。`, en: `Submit every pairing. It only unlocks once each drawing has a word.` },
    round_notice: { zh: `本轮结算区。所有人都按 Next Round 之后才会开始下一关。`, en: `The round results. The next round starts only after everyone presses Next Round.` },
    round_result: { zh: `本轮配对的结果：猜对了几张，以及每个人得到的分数。`, en: `This round's outcome: how many drawings were matched and the points each player earned.` },
    ready_status: { zh: `确认进度。所有人都确认之后游戏才会继续。`, en: `Who has confirmed so far. Play continues only after everyone confirms.` },
    continue_game: { zh: `Next Round：确认进入下一关。所有人都按下之后才会真正开始。`, en: `Next Round: confirm you are ready. Play continues only after everyone has pressed it.` },
    end_game: { zh: `End Game：结束整局游戏，直接进入终局结算，当前分数就是最终成绩。`, en: `End Game: close the whole game and go straight to the final scores, keeping the current scores.` },
    end_confirm: { zh: `确认结束整局。结束后所有人都会看到终局得分明细。`, en: `Confirm ending the whole game. Everyone then sees the final score breakdown.` },
    end_cancel: { zh: `取消，继续查看本轮结算。`, en: `Cancel and stay on the round results.` },
    final_panel: { zh: `终局结算。列出每个人的总分和得分来源，所有人都确认之后才能 Play Again。`, en: `The final scores with every player's total and where it came from. Play Again opens once everyone confirms.` },
    final_winner: { zh: `最终排名和获胜者，名字前的奖杯（🏆）标出第一名。`, en: `The final standing and the winner. The trophy (🏆) marks first place.` },
    breakdown: { zh: `每位玩家的得分来源：当猜题者配对得分、当出题者被认出得分、评价得分，以及合计。`, en: `Where each player's points came from: guessing correctly, being recognised as a setter, votes, and the total.` },
    round_table: { zh: `逐轮记录：每一关的猜题者、猜对数量和每个人的得分。`, en: `Round by round: the guesser, how many drawings were matched and what each player scored.` },
    confirm_end: { zh: `确认你已经看过终局得分。所有人都确认之后才会出现 Play Again。`, en: `Confirm you have read the final scores. Play Again appears once everyone has confirmed.` },
    play_again: { zh: `用同样的玩家和设置再开一局。`, en: `Start a fresh game with the same players and settings.` },
    review_card: { zh: `一幅画的回顾。绿框加 Correct（✓）表示配对正确，红框加 Not matched（✗）表示配错。`, en: `One picture under review. A green frame tagged Correct (✓) means the match was right and a red frame tagged Not matched (✗) means it was wrong.` },
    review_words: { zh: `这幅画的真实词(Word)和猜题者(Guesser)给它配上的词(Guessed)。`, en: `The real word of this picture (Word) and the word the guesser gave it (Guessed).` },
    review_up: { zh: `Up（👍）：给这幅画点赞，作者加 1 分。再点一次取消。`, en: `Up (👍): praise this picture and add 1 point to its author. Press again to undo.` },
    review_down: { zh: `Down（👎）：给这幅画点踩，作者减 1 分。再点一次取消。`, en: `Down (👎): criticise this picture and cost its author 1 point. Press again to undo.` },
    review_counts: { zh: `这幅画收到的赞和踩的数量，以及它们合计带来的分数变化。`, en: `How many up and down votes this picture received and the score change they add up to.` },
    score_row: { zh: `一位玩家的总分和得分来源。`, en: `One player's total and where the points came from.` },
    players: { zh: `所有玩家的分数和状态。guesser 是本轮猜题者，done 表示已交稿，ready 表示已确认下一轮。`, en: `All players with their scores and status. guesser marks this round's guesser, done means the drawing is submitted and ready means the player confirmed the next round.` },
    player_marker: { zh: `玩家标记：颜色和形状对应同一位玩家，在画作作者旁边也会出现。`, en: `Player marker: the colour and shape identify one player and also appear next to that player's drawings.` }
  };

  const TIPS = {
    phase: { zh: `当前阶段。`, en: `Current phase.` },
    round: { zh: `这位猜题者的第几关 / 总关数。`, en: `Round of the current guesser / total rounds.` },
    guesser: { zh: `本轮的猜题者，他不画画。`, en: `This round's guesser. They do not draw.` },
    role: { zh: `你本轮的角色。`, en: `Your role this round.` },
    score: { zh: `你当前的分数。`, en: `Your current score.` },
    stamps_left: { zh: `本关还剩几枚印章。`, en: `Stamps left this round.` },
    color_hint: { zh: `颜色跟随形状。`, en: `Colour follows shape.` },
    word_bank: { zh: `真词加 2 个干扰词。`, en: `Real words plus two decoys.` },
    ready_status: { zh: `还需要谁确认。`, en: `Who still has to confirm.` },
    final_winner: { zh: `最终获胜者。`, en: `The final winner.` },
    players: { zh: `玩家分数与状态。`, en: `Player scores and status.` }
  };
  // ---- Stamp palette and canvas ----
  function applyConfig(cfg) {
    if (!cfg || !canvas || !ctx) return;
    const signature = JSON.stringify(cfg);
    if (signature === configSignature) return;
    configSignature = signature;
    config = cfg;
    const size = Number.parseInt(cfg.canvas_size, 10) || 600;
    canvas.width = size;
    canvas.height = size;
    rotation = 0;
    const shapes = Array.isArray(cfg.stamp_shapes) && cfg.stamp_shapes.length
      ? cfg.stamp_shapes
      : ['circle', 'triangle', 'square', 'bar'];
    const colors = Array.isArray(cfg.stamp_colors) && cfg.stamp_colors.length
      ? cfg.stamp_colors
      : ['#ef4444', '#22c55e', '#3b82f6', '#eab308'];
    shapeColorMap = {};
    shapes.forEach((shape, index) => {
      shapeColorMap[shape] = colors[index] || colors[0] || '#111827';
    });
    buildShapeButtons(shapes);
    if (!currentShape || !shapes.includes(currentShape)) currentShape = shapes[0];
    currentColor = shapeColorMap[currentShape] || colors[0] || '#111827';
    stampHistory = [];
    stampsLeft = 0;
    stampsMax = 0;
    activeStampIndex = null;
    maskTarget = null;
    clearCanvas();
    renderCanvas();
    resetMaskState();
    updateShapeButtons();
  }

  function buildShapeButtons(shapes) {
    if (!shapeButtonsEl) return;
    shapeButtonsEl.replaceChildren();
    shapeButtons = [];
    shapes.forEach((shape) => {
      const button = el('button', 'impression-shape-btn');
      button.type = 'button';
      button.dataset.shape = shape;
      button.setAttribute(EXPLAIN_ATTR, 'shape');
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-label', `${SHAPE_LABELS[shape] || shape} stamp`);
      button.title = SHAPE_LABELS[shape] || shape;
      button.style.setProperty('--impression-shape-color', shapeColorMap[shape] || '#111827');
      const glyph = el('span', 'impression-glyph');
      glyph.setAttribute('aria-hidden', 'true');
      button.appendChild(glyph);
      button.addEventListener('click', () => setShape(shape));
      shapeButtonsEl.appendChild(button);
      shapeButtons.push(button);
    });
  }

  function updateShapeButtons() {
    shapeButtons.forEach((button) => {
      const active = button.dataset.shape === currentShape;
      button.classList.toggle('active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
    });
    if (shapeCaption) {
      shapeCaption.replaceChildren();
      const swatch = el('span', 'impression-swatch');
      swatch.style.background = currentColor || '#111827';
      shapeCaption.appendChild(swatch);
      shapeCaption.appendChild(el('span', 'impression-shape-name', SHAPE_LABELS[currentShape] || currentShape || ''));
      shapeCaption.appendChild(el('span', 'impression-shape-note', ' · colour follows shape'));
    }
  }

  function setShape(shape) {
    if (!shape) return;
    currentShape = shape;
    currentColor = shapeColorMap[shape] || currentColor;
    updateShapeButtons();
  }

  function activeStamp() {
    if (activeStampIndex === null || activeStampIndex < 0 || activeStampIndex >= stampHistory.length) return null;
    return stampHistory[activeStampIndex] || null;
  }

  function setActiveStampIndex(index) {
    if (index === null || index < 0 || index >= stampHistory.length) {
      activeStampIndex = null;
      return;
    }
    activeStampIndex = index;
    const stamp = activeStamp();
    if (stamp) rotation = normalizeDegrees((stamp.rotation * 180) / Math.PI);
  }

  function normalizeDegrees(value) {
    let normalized = Number.parseFloat(value);
    if (!Number.isFinite(normalized)) normalized = 0;
    normalized %= 360;
    if (normalized < 0) normalized += 360;
    return normalized;
  }

  function setRotation(value, applyToActive) {
    rotation = normalizeDegrees(value);
    if (applyToActive) {
      const stamp = activeStamp();
      if (stamp) {
        stamp.rotation = (rotation * Math.PI) / 180;
        renderCanvas();
      }
    } else if (pressStart !== null && previewStamp) {
      renderCanvas();
    }
  }

  function rotateActiveStamp(deltaDeg) {
    const stamp = activeStamp();
    if (stamp && pressStart === null && !draggingStamp) {
      setRotation((stamp.rotation * 180) / Math.PI + deltaDeg, true);
      return;
    }
    setRotation(rotation + deltaDeg, false);
  }

  function startRotateHold(direction) {
    if (!direction || !isLegal('submit_drawing')) return;
    stopRotateHold();
    const state = { direction: direction < 0 ? -1 : 1, lastTime: null, rafId: null };
    rotateHold = state;
    rotateActiveStamp(state.direction * ROTATE_STEP_DEG);
    const tick = (time) => {
      if (rotateHold !== state) return;
      if (!isLegal('submit_drawing')) {
        stopRotateHold();
        return;
      }
      if (state.lastTime !== null) {
        rotateActiveStamp(((time - state.lastTime) / 1000) * ROTATE_HOLD_SPEED * state.direction);
      }
      state.lastTime = time;
      state.rafId = requestAnimationFrame(tick);
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function stopRotateHold() {
    if (!rotateHold) return;
    if (rotateHold.rafId) cancelAnimationFrame(rotateHold.rafId);
    rotateHold = null;
  }

  function bindRotateButton(button, direction) {
    if (!button) return;
    const start = (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      if (event.cancelable) event.preventDefault();
      if (event.pointerId !== undefined && button.setPointerCapture) {
        try { button.setPointerCapture(event.pointerId); } catch (error) { /* not capturable */ }
      }
      startRotateHold(direction);
    };
    const stop = () => stopRotateHold();
    if (window.PointerEvent) {
      button.addEventListener('pointerdown', start);
      button.addEventListener('pointerup', stop);
      button.addEventListener('pointercancel', stop);
      button.addEventListener('pointerleave', stop);
      button.addEventListener('lostpointercapture', stop);
    } else {
      button.addEventListener('mousedown', start);
      button.addEventListener('mouseup', stop);
      button.addEventListener('mouseleave', stop);
    }
    button.addEventListener('keydown', (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      rotateActiveStamp((direction < 0 ? -1 : 1) * ROTATE_STEP_DEG);
    });
  }

  function clearCanvas() {
    if (!ctx || !canvas) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  function renderCanvas() {
    if (!ctx || !canvas) return;
    clearCanvas();
    stampHistory.forEach(drawStamp);
    if (previewStamp) drawStamp(previewStamp);
    drawSelection(activeStamp());
    updateRotateControls();
  }

  function drawStamp(stamp) {
    if (!ctx || !canvas || !stamp) return;
    ctx.save();
    if (stamp.mask) {
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(stamp.x, stamp.y);
      ctx.rotate(stamp.rotation);
      ctx.translate(stamp.mask.offset_x, stamp.mask.offset_y);
      ctx.rotate(stamp.mask.rotation);
      ctx.rect(-stamp.mask.size / 2, -stamp.mask.size / 2, stamp.mask.size, stamp.mask.size);
      ctx.restore();
      ctx.clip('evenodd');
    }
    ctx.translate(stamp.x, stamp.y);
    ctx.rotate(stamp.rotation);
    ctx.globalAlpha = stamp.alpha;
    ctx.fillStyle = stamp.color;
    const size = stamp.size;
    if (stamp.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (stamp.shape === 'square') {
      ctx.fillRect(-size / 2, -size / 2, size, size);
    } else if (stamp.shape === 'triangle') {
      const height = size * 0.866;
      ctx.beginPath();
      ctx.moveTo(0, (-height * 2) / 3);
      ctx.lineTo(-size / 2, height / 3);
      ctx.lineTo(size / 2, height / 3);
      ctx.closePath();
      ctx.fill();
    } else if (stamp.shape === 'bar') {
      const barRatio = Number.parseFloat(config && config.bar_ratio) || 0.25;
      const height = size * barRatio;
      ctx.fillRect(-size / 2, -height / 2, size, height);
    }
    ctx.restore();
  }

  function drawSelection(stamp) {
    if (!ctx || !canvas || !stamp || pressStart !== null) return;
    const size = (stamp.size || 0) + SELECTION_PADDING * 2;
    ctx.save();
    ctx.translate(stamp.x, stamp.y);
    ctx.rotate(stamp.rotation);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(-size / 2, -size / 2, size, size);
    ctx.restore();
  }

  function hideRotateControls() {
    stopRotateHold();
    if (rotateControls) rotateControls.classList.add('hidden');
  }

  function updateRotateControls() {
    if (!rotateControls || !canvas) return;
    const stamp = activeStamp();
    if (!stamp || !stampHistory.length || pressStart !== null || !isLegal('submit_drawing')) {
      hideRotateControls();
      return;
    }
    const canvasRect = canvas.getBoundingClientRect();
    const wrapRect = canvasWrap ? canvasWrap.getBoundingClientRect() : canvasRect;
    if (!canvasRect.width || !canvasRect.height) {
      hideRotateControls();
      return;
    }
    const scaleX = canvasRect.width / canvas.width;
    const scaleY = canvasRect.height / canvas.height;
    rotateControls.classList.remove('hidden');
    const width = rotateControls.offsetWidth;
    const height = rotateControls.offsetHeight;
    const half = (stamp.size || 0) / 2 + SELECTION_PADDING;
    const offsetX = canvasRect.left - wrapRect.left;
    const offsetY = canvasRect.top - wrapRect.top;
    const centerX = offsetX + stamp.x * scaleX;
    const above = offsetY + (stamp.y - half) * scaleY - ROTATE_BUTTON_OFFSET - height;
    const below = offsetY + (stamp.y + half) * scaleY + ROTATE_BUTTON_OFFSET;
    let top = above < 0 ? below : above;
    let left = centerX - width / 2;
    left = Math.max(0, Math.min(left, Math.max(0, wrapRect.width - width)));
    top = Math.max(0, Math.min(top, Math.max(0, wrapRect.height - height)));
    rotateControls.style.left = `${left}px`;
    rotateControls.style.top = `${top}px`;
  }
  function alphaForDuration(durationMs) {
    const clamped = Math.min(Math.max(durationMs, 0), PRESS_MAX_MS);
    return 0.2 + (clamped / PRESS_MAX_MS) * 0.8;
  }

  function getPosition(event) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const point = event.touches ? event.touches[0] : event;
    if (!point) return null;
    const scaleX = rect.width ? canvas.width / rect.width : 1;
    const scaleY = rect.height ? canvas.height / rect.height : 1;
    return { x: (point.clientX - rect.left) * scaleX, y: (point.clientY - rect.top) * scaleY };
  }

  function buildMask(position, stampRotation) {
    if (!position || !maskState || !config) return null;
    const maskSize = (Number.parseInt(config.mask_size, 10) || 180) * maskState.scale;
    const maskRotation = (Math.PI / 180) * maskState.rotation;
    const dx = maskState.x - position.x;
    const dy = maskState.y - position.y;
    const cos = Math.cos(-stampRotation);
    const sin = Math.sin(-stampRotation);
    return {
      offset_x: dx * cos - dy * sin,
      offset_y: dx * sin + dy * cos,
      size: maskSize,
      rotation: maskRotation - stampRotation
    };
  }

  function buildStamp(position, alpha, useMask) {
    if (!position || !config || !currentShape) return null;
    const color = shapeColorMap[currentShape] || currentColor;
    if (!color) return null;
    const size = Number.parseInt(config.stamp_size, 10) || 64;
    const stampRotation = (Math.PI / 180) * (Number.parseFloat(rotation) || 0);
    const shouldMask = useMask === undefined ? maskActive : useMask;
    return {
      shape: currentShape,
      color,
      alpha,
      x: position.x,
      y: position.y,
      size,
      rotation: stampRotation,
      mask: shouldMask ? buildMask(position, stampRotation) : null
    };
  }

  function isPointOnStamp(position, stamp) {
    if (!position || !stamp) return false;
    const half = (stamp.size || 0) / 2;
    return Math.abs(position.x - stamp.x) <= half && Math.abs(position.y - stamp.y) <= half;
  }

  // Only the newest stamp can be moved. Older stamps stay where they landed.
  function startDrag(event) {
    if (!canvas || !ctx || pressStart !== null || !stampHistory.length) return false;
    const position = getPosition(event);
    if (!position) return false;
    const lastIndex = stampHistory.length - 1;
    const stamp = stampHistory[lastIndex];
    if (!stamp || !isPointOnStamp(position, stamp)) return false;
    if (event.cancelable) event.preventDefault();
    stopPreviewLoop();
    setActiveStampIndex(lastIndex);
    draggingStamp = { index: lastIndex, offsetX: position.x - stamp.x, offsetY: position.y - stamp.y };
    renderCanvas();
    return true;
  }

  function updateDrag(event) {
    if (!draggingStamp || !canvas) return;
    const stamp = stampHistory[draggingStamp.index];
    if (!stamp) return;
    const position = getPosition(event);
    if (!position) return;
    if (event.cancelable) event.preventDefault();
    const half = (stamp.size || 0) / 2;
    stamp.x = Math.max(half, Math.min(canvas.width - half, position.x - draggingStamp.offsetX));
    stamp.y = Math.max(half, Math.min(canvas.height - half, position.y - draggingStamp.offsetY));
    renderCanvas();
  }

  function endDrag() {
    draggingStamp = null;
    renderCanvas();
  }

  function startPreviewLoop() {
    if (previewRaf) return;
    const tick = () => {
      if (pressStart === null || !previewPosition) {
        previewRaf = null;
        return;
      }
      const elapsed = Date.now() - pressStart;
      previewStamp = buildStamp(previewPosition, alphaForDuration(elapsed), maskActive && maskTarget !== 'active');
      if (pressFill) pressFill.style.width = `${Math.min(100, (elapsed / PRESS_MAX_MS) * 100)}%`;
      renderCanvas();
      previewRaf = requestAnimationFrame(tick);
    };
    previewRaf = requestAnimationFrame(tick);
  }

  function stopPreviewLoop() {
    if (previewRaf) cancelAnimationFrame(previewRaf);
    previewRaf = null;
    previewStamp = null;
    previewPosition = null;
    show(pressMeter, false);
    if (pressFill) pressFill.style.width = '0%';
  }

  function startPress(event) {
    if (!canvas || !ctx || !isLegal('submit_drawing')) return;
    if (stampsLeft <= 0) {
      if (typeof log === 'function') log('No stamps left. Undo a stamp or Submit Drawing.');
      return;
    }
    if (maskActive && maskTarget === 'active') maskTarget = 'next';
    if (event.cancelable) event.preventDefault();
    const position = getPosition(event);
    if (!position) return;
    pressStart = Date.now();
    previewPosition = position;
    const preview = buildStamp(position, alphaForDuration(0), maskActive && maskTarget !== 'active');
    if (!preview) {
      pressStart = null;
      previewPosition = null;
      return;
    }
    previewStamp = preview;
    show(pressMeter, true);
    renderCanvas();
    startPreviewLoop();
  }

  function updatePreviewPosition(event) {
    if (pressStart === null) return;
    const position = getPosition(event);
    if (!position) return;
    if (event.cancelable) event.preventDefault();
    previewPosition = position;
    if (!previewRaf) startPreviewLoop();
  }

  function endPress(event) {
    if (!canvas || !ctx || pressStart === null) return;
    if (event && event.cancelable) event.preventDefault();
    if (stampsLeft <= 0 || !currentShape || !config) {
      pressStart = null;
      stopPreviewLoop();
      renderCanvas();
      return;
    }
    const position = previewPosition || getPosition(event);
    if (!position) {
      pressStart = null;
      stopPreviewLoop();
      renderCanvas();
      return;
    }
    const alpha = alphaForDuration(Date.now() - pressStart);
    const stamp = buildStamp(position, alpha, maskActive && maskTarget !== 'active');
    if (!stamp) {
      pressStart = null;
      stopPreviewLoop();
      renderCanvas();
      return;
    }
    stamp.mask_used = !!stamp.mask;
    stampHistory.push(stamp);
    setActiveStampIndex(stampHistory.length - 1);
    stampsLeft = Math.max(0, stampsLeft - 1);
    if (stampsLeftLabel) stampsLeftLabel.textContent = String(stampsLeft);
    stopPreviewLoop();
    pressStart = null;
    renderCanvas();
    if (maskActive) {
      setMaskActive(false);
      maskTarget = null;
    }
    updateButtons();
  }

  function cancelPress() {
    pressStart = null;
    stopPreviewLoop();
    renderCanvas();
  }

  function onCanvasDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (!isLegal('submit_drawing')) return;
    if (event.pointerId !== undefined && canvas.setPointerCapture) {
      try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* not capturable */ }
    }
    if (startDrag(event)) return;
    startPress(event);
  }

  function onCanvasMove(event) {
    if (draggingStamp) {
      updateDrag(event);
      return;
    }
    updatePreviewPosition(event);
  }

  function onCanvasUp(event) {
    if (draggingStamp) {
      endDrag();
      return;
    }
    endPress(event);
  }

  function onCanvasCancel() {
    if (draggingStamp) {
      endDrag();
      return;
    }
    cancelPress();
  }

  function resetMaskState() {
    if (!canvas) return;
    maskState = { x: canvas.width / 2, y: canvas.height / 2, rotation: 0, scale: 1 };
    if (maskRotationInput) maskRotationInput.value = '0';
    if (maskScaleInput) maskScaleInput.value = '1';
    updateMaskElement();
  }

  function updateMaskElement() {
    if (!maskEl || !canvas || !maskState || !config) return;
    const rect = canvas.getBoundingClientRect();
    const wrapRect = canvasWrap ? canvasWrap.getBoundingClientRect() : rect;
    const scaleX = rect.width ? rect.width / canvas.width : 1;
    const scaleY = rect.height ? rect.height / canvas.height : 1;
    const size = (Number.parseInt(config.mask_size, 10) || 180) * maskState.scale;
    maskEl.style.width = `${size * scaleX}px`;
    maskEl.style.height = `${size * scaleY}px`;
    maskEl.style.left = `${rect.left - wrapRect.left + maskState.x * scaleX}px`;
    maskEl.style.top = `${rect.top - wrapRect.top + maskState.y * scaleY}px`;
    maskEl.style.transform = `translate(-50%, -50%) rotate(${maskState.rotation}deg)`;
  }

  function applyMaskToActiveStamp() {
    const stamp = activeStamp();
    if (!stamp || stamp.mask_used) return;
    const mask = buildMask({ x: stamp.x, y: stamp.y }, stamp.rotation || 0);
    if (!mask) return;
    stamp.mask = mask;
    stamp.mask_used = true;
    renderCanvas();
  }

  function setMaskActive(active) {
    maskActive = active;
    if (maskEl) maskEl.classList.toggle('hidden', !active);
    if (maskControls) maskControls.classList.toggle('hidden', !active);
    if (maskBtn) maskBtn.classList.toggle('tool-active', active);
    if (active && !maskState) resetMaskState();
    updateMaskElement();
  }

  function startMaskDrag(event) {
    if (!maskActive || !maskState || !canvas) return;
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    const point = event.touches ? event.touches[0] : event;
    maskDrag = { startX: point.clientX, startY: point.clientY, originX: maskState.x, originY: maskState.y };
    if (event.pointerId !== undefined && maskEl && maskEl.setPointerCapture) {
      try { maskEl.setPointerCapture(event.pointerId); } catch (error) { /* not capturable */ }
    }
  }

  function onMaskDrag(event) {
    if (!maskDrag || !canvas || !maskState) return;
    if (event.cancelable) event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const point = event.touches ? event.touches[0] : event;
    const scaleX = rect.width ? canvas.width / rect.width : 1;
    const scaleY = rect.height ? canvas.height / rect.height : 1;
    maskState.x = Math.max(0, Math.min(canvas.width, maskDrag.originX + (point.clientX - maskDrag.startX) * scaleX));
    maskState.y = Math.max(0, Math.min(canvas.height, maskDrag.originY + (point.clientY - maskDrag.startY) * scaleY));
    updateMaskElement();
  }

  function endMaskDrag() {
    maskDrag = null;
  }

  // The dashed selection box is a UI affordance, so it must never end up in
  // the picture that gets submitted.
  function exportCanvas() {
    if (!canvas || !ctx) return '';
    clearCanvas();
    stampHistory.forEach(drawStamp);
    const data = canvas.toDataURL('image/png');
    renderCanvas();
    return data;
  }
  // ---- Shared card pieces ----
  function seatOf(playerId) {
    const players = Array.isArray(view?.players) ? view.players : [];
    const index = players.findIndex((player) => player.player_id === playerId);
    const seat = index >= 0 ? players[index].seat : 0;
    return Number.isInteger(seat) ? seat : Math.max(0, index);
  }

  function buildMarker(playerId) {
    const seat = seatOf(playerId);
    const marker = el('span', 'impression-marker');
    marker.dataset.shape = PLAYER_SHAPES[seat % PLAYER_SHAPES.length];
    marker.style.setProperty('--impression-player-color', PLAYER_COLORS[seat % PLAYER_COLORS.length]);
    marker.setAttribute('aria-hidden', 'true');
    return marker;
  }

  function buildDrawingHead(authorId, authorName) {
    const head = el('div', 'impression-drawing-head');
    head.setAttribute(EXPLAIN_ATTR, 'drawing_author');
    head.appendChild(buildMarker(authorId));
    head.appendChild(el('span', 'impression-drawing-author', authorName || 'Unknown'));
    if (authorId === view?.you) head.appendChild(el('span', 'impression-drawing-tag', 'your drawing'));
    return head;
  }

  function buildDeltaChip(playerId, delta) {
    const chip = el('span', 'impression-delta', `${playerName(playerId)} +${delta}`);
    if (playerId === view?.you) chip.classList.add('is-you');
    return chip;
  }

  // ---- Matching phase ----
  function assignWord(drawingId, word) {
    if (!word || drawingId === undefined || drawingId === null) return;
    Object.keys(matches).forEach((key) => {
      if (matches[key] === word) delete matches[key];
    });
    matches[drawingId] = word;
    selectedWord = null;
    renderGuess();
    updateButtons();
  }

  function unassignWord(word) {
    Object.keys(matches).forEach((key) => {
      if (matches[key] === word) delete matches[key];
    });
    renderGuess();
    updateButtons();
  }

  function clearSelectedWord() {
    if (selectedWord === null) return;
    selectedWord = null;
    renderGuess();
  }

  function renderWordBank() {
    if (!wordBankEl) return;
    wordBankEl.replaceChildren();
    const words = Array.isArray(view?.word_bank) ? view.word_bank : [];
    if (!words.length) {
      wordBankEl.appendChild(el('span', 'impression-muted', 'Words appear when matching starts.'));
      return;
    }
    const used = new Set(Object.values(matches));
    if (selectedWord && used.has(selectedWord)) selectedWord = null;
    const canMatch = isLegal('submit_matches');
    words.forEach((word) => {
      const chip = el('button', 'impression-word', word);
      chip.type = 'button';
      chip.dataset.word = word;
      chip.setAttribute(EXPLAIN_ATTR, 'word_chip');
      const assigned = used.has(word);
      if (assigned) chip.classList.add('assigned');
      if (selectedWord === word) chip.classList.add('selected');
      chip.setAttribute('aria-pressed', selectedWord === word ? 'true' : 'false');
      if (!assigned && canMatch) {
        chip.draggable = true;
        chip.addEventListener('dragstart', (event) => {
          event.dataTransfer.setData('text/plain', word);
          event.dataTransfer.effectAllowed = 'move';
        });
      }
      chip.addEventListener('click', () => {
        if (!canMatch) return;
        if (assigned) {
          unassignWord(word);
          return;
        }
        selectedWord = selectedWord === word ? null : word;
        renderGuess();
      });
      wordBankEl.appendChild(chip);
    });
  }

  function renderDrawings() {
    if (!drawingsEl) return;
    drawingsEl.replaceChildren();
    const drawings = Array.isArray(view?.drawings) ? view.drawings : [];
    if (!drawings.length) {
      drawingsEl.appendChild(el('p', 'impression-muted', 'Drawings appear once every setter has submitted.'));
      return;
    }
    const canMatch = isLegal('submit_matches');
    drawings.forEach((drawing) => {
      const card = el('article', 'impression-drawing');
      card.appendChild(buildDrawingHead(drawing.author_id, drawing.author_name));
      const image = el('img');
      image.src = drawing.image_data;
      image.alt = `Drawing by ${drawing.author_name || 'a setter'}`;
      image.setAttribute(EXPLAIN_ATTR, 'drawing');
      card.appendChild(image);

      const zone = el('button', 'impression-dropzone');
      zone.type = 'button';
      const assigned = matches[drawing.drawing_id];
      if (assigned) {
        zone.classList.add('filled');
        zone.textContent = `${assigned} ✕`;
        zone.setAttribute(EXPLAIN_ATTR, 'assigned_word');
        zone.setAttribute('aria-label', `${assigned}. Tap to return it to the word bank.`);
      } else {
        zone.textContent = canMatch
          ? (selectedWord ? `Place ${selectedWord} here` : 'Tap a word, then tap here')
          : 'Waiting for the guesser';
        zone.setAttribute(EXPLAIN_ATTR, 'dropzone');
        if (canMatch && selectedWord) zone.classList.add('is-target');
      }
      zone.disabled = !canMatch;
      zone.addEventListener('click', () => {
        if (!canMatch) return;
        if (matches[drawing.drawing_id]) {
          delete matches[drawing.drawing_id];
          renderGuess();
          updateButtons();
          return;
        }
        if (selectedWord) assignWord(drawing.drawing_id, selectedWord);
      });
      zone.addEventListener('dragover', (event) => {
        if (!canMatch) return;
        event.preventDefault();
        zone.classList.add('active');
      });
      zone.addEventListener('dragleave', () => zone.classList.remove('active'));
      zone.addEventListener('drop', (event) => {
        event.preventDefault();
        zone.classList.remove('active');
        if (!canMatch) return;
        const word = event.dataTransfer.getData('text/plain');
        if (word) assignWord(drawing.drawing_id, word);
      });
      card.appendChild(zone);
      drawingsEl.appendChild(card);
    });
  }

  function renderGuessStatus() {
    if (!guessStatusEl) return;
    const drawings = Array.isArray(view?.drawings) ? view.drawings : [];
    if (isLegal('submit_matches')) {
      const done = drawings.filter((drawing) => matches[drawing.drawing_id]).length;
      guessStatusEl.textContent = `You are matching: ${done} of ${drawings.length} drawings paired.`;
    } else {
      guessStatusEl.textContent = `${view?.guesser_name || 'The guesser'} is matching the words to the drawings.`;
    }
    show(submitMatchesBtn, isLegal('submit_matches'));
  }

  function renderGuess() {
    renderWordBank();
    renderDrawings();
    renderGuessStatus();
  }

  // ---- Review and round results ----
  function buildVoteRow(drawing) {
    const row = el('div', 'impression-review-votes');
    const yourVote = Number(drawing.your_vote) || 0;
    const canVote = isLegal('review_vote') && drawing.author_id !== view?.you;
    const makeButton = (symbol, value, key, label) => {
      const button = el('button', 'impression-review-vote-btn', symbol);
      button.type = 'button';
      button.setAttribute(EXPLAIN_ATTR, key);
      button.setAttribute('aria-label', label);
      button.disabled = !canVote;
      if (yourVote === value) button.classList.add('active');
      button.addEventListener('click', () => {
        send({ type: 'review_vote', drawing_id: drawing.drawing_id, vote: yourVote === value ? 0 : value });
      });
      return button;
    };
    row.appendChild(makeButton('👍', 1, 'review_up', 'Up vote'));
    row.appendChild(makeButton('👎', -1, 'review_down', 'Down vote'));
    const total = Number(drawing.vote_total) || 0;
    const counts = el('span', 'impression-review-vote-count',
      `${Number(drawing.votes_up) || 0} up · ${Number(drawing.votes_down) || 0} down (${total >= 0 ? '+' : ''}${total})`);
    counts.setAttribute(EXPLAIN_ATTR, 'review_counts');
    row.appendChild(counts);
    return row;
  }

  function buildReviewCard(drawing, allowVotes) {
    const card = el('article', 'impression-drawing impression-review-card');
    card.setAttribute(EXPLAIN_ATTR, 'review_card');
    if (drawing.is_correct === true) card.classList.add('correct');
    else if (drawing.is_correct === false) card.classList.add('incorrect');
    const mine = drawing.author_id === view?.you;
    if (mine) card.classList.add('is-mine');
    card.appendChild(buildDrawingHead(drawing.author_id, drawing.author_name));
    const image = el('img');
    image.src = drawing.image_data;
    image.alt = `Drawing by ${drawing.author_name || 'a setter'}`;
    card.appendChild(image);
    const words = el('div', 'impression-review-words');
    words.setAttribute(EXPLAIN_ATTR, 'review_words');
    const actual = el('div');
    actual.append('Word ', el('strong', '', drawing.actual_word || '-'));
    const guessed = el('div');
    guessed.append('Guessed ', el('strong', '', drawing.guessed_word || '-'));
    words.append(actual, guessed);
    card.appendChild(words);
    const points = scoreValue();
    const badge = el('span', 'impression-review-badge');
    if (drawing.is_correct) {
      badge.classList.add('ok');
      badge.textContent = `✓ Correct · +${points} for ${playerName(view.guesser_id)} and ${drawing.author_name || 'the author'}`;
    } else {
      badge.classList.add('miss');
      badge.textContent = '✗ Not matched';
    }
    card.appendChild(badge);
    if (drawing.is_correct && (mine || view.you === view.guesser_id)) {
      card.appendChild(el('span', 'impression-delta is-you', `You +${points}`));
    }
    if (allowVotes && view?.config?.allow_review_votes) card.appendChild(buildVoteRow(drawing));
    return card;
  }

  function renderRoundEnd() {
    if (!roundEndEl) return;
    const result = view?.last_result || null;
    const review = Array.isArray(view?.review_drawings) ? view.review_drawings : [];
    const correct = review.filter((drawing) => drawing.is_correct === true).length;
    if (roundTitleEl) roundTitleEl.textContent = `Round ${result?.round ?? view?.round ?? ''} results`.trim();
    if (roundResultEl) {
      roundResultEl.replaceChildren();
      roundResultEl.appendChild(el('span', '', `Matched ${correct} of ${review.length}`));
      Object.entries(result?.scores_delta || {}).forEach(([playerId, delta]) => {
        roundResultEl.appendChild(buildDeltaChip(playerId, delta));
      });
    }
    if (reviewListEl) reviewListEl.replaceChildren(...review.map((drawing) => buildReviewCard(drawing, true)));
    const players = Array.isArray(view?.players) ? view.players : [];
    const readyIds = Array.isArray(view?.round_ready) ? view.round_ready : [];
    const waiting = players.filter((player) => !readyIds.includes(player.player_id)).map((player) => player.name);
    const youReady = readyIds.includes(view?.you);
    if (readyStatusEl) {
      readyStatusEl.textContent = youReady
        ? `You confirmed. Waiting for ${waiting.join(', ') || 'the others'} (${readyIds.length}/${players.length}).`
        : `Next round starts after everyone confirms (${readyIds.length}/${players.length}). Still waiting for ${waiting.join(', ')}.`;
    }
    if (continueBtn) {
      continueBtn.disabled = !isLegal('continue_game');
      continueBtn.textContent = youReady ? 'Waiting for others…' : 'Next Round';
    }
    if (endBtn) endBtn.disabled = !isLegal('end_game');
    if (!isLegal('end_game')) closeEndConfirm();
  }
  // ---- Final scores ----
  function renderFinal() {
    if (!finalEl) return;
    const rows = Array.isArray(view?.score_breakdown) ? view.score_breakdown : [];
    const rounds = Array.isArray(view?.final_rounds) ? view.final_rounds : [];
    const top = rows[0];
    const tied = top ? rows.filter((row) => row.total === top.total) : [];
    if (finalWinnerEl) {
      const pointsLabel = `${top?.total ?? 0} point${top?.total === 1 ? '' : 's'}`;
      finalWinnerEl.textContent = !top
        ? ''
        : tied.length > 1
          ? `Tie at ${pointsLabel}: ${tied.map((row) => row.name).join(', ')}`
          : `🏆 ${top.name} wins with ${pointsLabel}`;
    }
    if (breakdownEl) {
      breakdownEl.replaceChildren(...rows.map((row, index) => {
        const card = el('div', 'impression-score-row');
        card.setAttribute(EXPLAIN_ATTR, 'score_row');
        if (row.player_id === view?.you) card.classList.add('is-mine');
        const head = el('div', 'impression-score-head');
        head.appendChild(buildMarker(row.player_id));
        head.appendChild(el('span', 'impression-score-name', `${row.name || 'Guest'}${row.player_id === view?.you ? ' (you)' : ''}`));
        if (index === 0 && tied.length === 1 && rows.length > 1) head.appendChild(el('span', '', '🏆'));
        head.appendChild(el('span', 'impression-score-total', String(row.total ?? 0)));
        card.appendChild(head);
        const sources = el('div', 'impression-score-sources');
        sources.append(
          el('span', '', `Guesser +${row.guesser_points} (${row.correct_guesses}/${row.pairs_total} matched)`),
          el('span', '', `Setter +${row.setter_points} (${row.correct_as_setter}/${row.drawings_total} recognised)`),
          el('span', '', `Votes ${row.vote_points >= 0 ? '+' : ''}${row.vote_points}`)
        );
        card.appendChild(sources);
        return card;
      }));
    }
    if (finalRoundsEl) {
      finalRoundsEl.replaceChildren(...rounds.map((round) => {
        const line = el('div', 'impression-round-row');
        line.append(
          el('span', '', `Round ${round.index}`),
          el('span', '', `Guesser: ${round.guesser_name || 'Guest'}`),
          el('span', '', `Matched ${round.correct}/${round.total}`)
        );
        Object.entries(round.scores_delta || {}).forEach(([playerId, delta]) => {
          line.appendChild(buildDeltaChip(playerId, delta));
        });
        return line;
      }));
    }
    if (finalReviewEl) {
      const review = Array.isArray(view?.review_drawings) ? view.review_drawings : [];
      finalReviewEl.replaceChildren(...review.map((drawing) => buildReviewCard(drawing, false)));
    }
    const players = Array.isArray(view?.players) ? view.players : [];
    const readyIds = Array.isArray(view?.final_ready) ? view.final_ready : [];
    const waiting = players.filter((player) => !readyIds.includes(player.player_id)).map((player) => player.name);
    if (finalStatusEl) {
      finalStatusEl.textContent = view.game_over
        ? 'Everyone confirmed the final scores.'
        : readyIds.includes(view?.you)
          ? `You confirmed. Waiting for ${waiting.join(', ') || 'the others'} (${readyIds.length}/${players.length}).`
          : `Confirm the final scores (${readyIds.length}/${players.length} confirmed).`;
    }
    show(confirmEndBtn, !view.game_over);
    if (confirmEndBtn) confirmEndBtn.disabled = !isLegal('confirm_end');
    show(playAgainBtn, !!view.game_over);
  }

  // ---- Players strip (edge of the board) ----
  function renderPlayers() {
    if (!playersEl) return;
    playersEl.replaceChildren();
    const players = Array.isArray(view?.players) ? view.players : [];
    players.forEach((player) => {
      const chip = el('span', 'impression-player');
      if (player.player_id === view?.you) chip.classList.add('is-you');
      chip.appendChild(buildMarker(player.player_id));
      chip.appendChild(el('span', 'impression-player-name', player.name || 'Guest'));
      chip.appendChild(el('span', 'impression-player-score', String(player.score ?? 0)));
      const tags = [];
      if (player.is_guesser) tags.push('guesser');
      if (view.phase === 'draw' && player.submitted) tags.push('done');
      if ((view.phase === 'round_end' || view.phase === 'final_review') && player.ready) tags.push('ready');
      if (player.is_bot) tags.push('bot');
      if (tags.length) chip.appendChild(el('span', 'impression-player-tag', tags.join(' · ')));
      playersEl.appendChild(chip);
    });
  }

  // ---- Short tooltips for labels that are not interactive ----
  function tipLanguage() {
    return typeof window.obgHelpLang === 'function' && window.obgHelpLang() === 'en' ? 'en' : 'zh';
  }

  function hideTooltip() {
    clearTimeout(tooltipTimer);
    tooltipTimer = null;
    if (tooltipEl) tooltipEl.classList.add('hidden');
  }

  function showTooltip(node, autoHide) {
    if (!tooltipEl || !node || explainWidget?.isActive?.()) return;
    const key = node.getAttribute(TIP_ATTR);
    const entry = key ? TIPS[key] : null;
    const text = entry ? entry[tipLanguage()] : '';
    if (!text) return;
    tooltipEl.textContent = text;
    tooltipEl.classList.remove('hidden');
    const rect = node.getBoundingClientRect();
    const tip = tooltipEl.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tip.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tip.width - 8));
    let top = rect.bottom + 6;
    if (top + tip.height > window.innerHeight - 8) top = Math.max(8, rect.top - tip.height - 6);
    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${top}px`;
    clearTimeout(tooltipTimer);
    tooltipTimer = autoHide ? setTimeout(hideTooltip, 3000) : null;
  }
  // ---- Round-end pause controls ----
  function openEndConfirm() {
    show(roundActionsEl, false);
    show(endConfirmEl, true);
    endConfirmBtn?.focus({ preventScroll: true });
  }

  function closeEndConfirm() {
    show(endConfirmEl, false);
    show(roundActionsEl, true);
  }

  function matchesComplete() {
    const drawings = Array.isArray(view?.drawings) ? view.drawings : [];
    return drawings.length > 0 && drawings.every((drawing) => Boolean(matches[drawing.drawing_id]));
  }

  function updateButtons() {
    const canDraw = isLegal('submit_drawing');
    if (!canDraw) stopRotateHold();
    if (undoBtn) undoBtn.disabled = !canDraw || stampHistory.length === 0;
    if (maskBtn) maskBtn.disabled = !canDraw;
    if (submitDrawBtn) submitDrawBtn.disabled = !canDraw;
    shapeButtons.forEach((button) => { button.disabled = !canDraw; });
    if (rotateLeftBtn) rotateLeftBtn.disabled = !canDraw;
    if (rotateRightBtn) rotateRightBtn.disabled = !canDraw;
    if (maskRotationInput) maskRotationInput.disabled = !canDraw;
    if (maskScaleInput) maskScaleInput.disabled = !canDraw;
    if (submitMatchesBtn) submitMatchesBtn.disabled = !(isLegal('submit_matches') && matchesComplete());
    if (continueBtn) continueBtn.disabled = !isLegal('continue_game');
    if (endBtn) endBtn.disabled = !isLegal('end_game');
    if (confirmEndBtn) confirmEndBtn.disabled = !isLegal('confirm_end');
    if (canvas) canvas.classList.toggle('is-readonly', !canDraw);
  }

  function renderAll() {
    if (!view) return;
    const phase = view.phase;
    const isGuesser = Boolean(view.guesser_id && view.you === view.guesser_id);
    const players = Array.isArray(view.players) ? view.players : [];
    const me = players.find((player) => player.player_id === view.you);
    const key = `${view.guesser_id || ''}:${view.round || 0}`;
    const newRound = lastRoundKey !== key;
    const phaseChanged = lastPhase !== phase;

    if (view.config) applyConfig(view.config);
    hideRotateControls();

    if (phaseLabel) phaseLabel.textContent = PHASE_LABELS[phase] || phase || '-';
    if (roundLabel) roundLabel.textContent = view.round ?? '-';
    if (roundsPerGuesserLabel) roundsPerGuesserLabel.textContent = view.rounds_per_guesser ?? '-';
    if (guesserLabel) guesserLabel.textContent = view.guesser_name || '-';
    if (roleLabel) roleLabel.textContent = isGuesser ? 'Guesser' : 'Setter';
    if (scoreLabel) scoreLabel.textContent = String(view.scores?.[view.you] ?? me?.score ?? 0);

    const canDraw = isLegal('submit_drawing');
    const drawingNow = phase === 'draw' && canDraw;
    show(drawArea, drawingNow);
    show(promptRow, phase === 'draw' && Boolean(view.prompt_word));
    if (promptLabel) promptLabel.textContent = view.prompt_word || '-';
    show(waitNote, phase === 'draw' && !drawingNow);
    if (waitNote && phase === 'draw' && !drawingNow) {
      const pending = players.filter((player) => !player.is_guesser && !player.submitted).length;
      waitNote.textContent = isGuesser
        ? 'You are the guesser this round. The drawings appear for matching once every setter has submitted.'
        : `Your drawing is submitted. Waiting for ${pending} other setter(s).`;
    }

    if (drawingNow && (newRound || phaseChanged)) {
      stampHistory = [];
      stampsMax = Number.parseInt(view.stamps_this_round, 10) || 0;
      stampsLeft = stampsMax;
      clearCanvas();
      renderCanvas();
      setMaskActive(false);
      maskTarget = null;
      setActiveStampIndex(null);
    }
    if (stampsLeftLabel) stampsLeftLabel.textContent = isGuesser || phase !== 'draw' ? '-' : String(stampsLeft);

    show(guessArea, phase === 'guess');
    if (phase === 'guess') {
      if (phaseChanged) {
        matches = {};
        selectedWord = null;
      }
      renderGuess();
    }

    show(roundEndEl, phase === 'round_end');
    if (phase === 'round_end') renderRoundEnd();
    const isFinal = phase === 'final_review' || phase === 'game_over' || Boolean(view.game_over);
    show(finalEl, isFinal);
    if (isFinal) renderFinal();

    renderPlayers();
    updateButtons();
    updateRotateControls();
    updateMaskElement();
    hintWidget?.refresh();
    lastRoundKey = key;
    lastPhase = phase;
  }

  function renderState(data) {
    const next = data && data.view;
    if (!next || (next.game_id && next.game_id !== GAME_ID)) return;
    if (typeof currentRoomState !== 'undefined' && currentRoomState?.room_id && data.room_id
      && currentRoomState.room_id !== data.room_id) return;
    view = next;
    if (typeof currentGameType !== 'undefined' && currentGameType !== GAME_ID) {
      currentGameType = GAME_ID;
      if (typeof setGamePanelVisibility === 'function') setGamePanelVisibility(GAME_ID);
    }
    show(lobbyEl, false);
    show(tableEl, true);
    renderAll();
    if (typeof logGameEvents === 'function') logGameEvents(data);
  }

  function clearState() {
    view = null;
    config = null;
    configSignature = null;
    stampHistory = [];
    stampsLeft = 0;
    stampsMax = 0;
    shapeColorMap = {};
    currentShape = null;
    currentColor = null;
    rotation = 0;
    pressStart = null;
    activeStampIndex = null;
    draggingStamp = null;
    maskTarget = null;
    maskActive = false;
    maskState = null;
    maskDrag = null;
    selectedWord = null;
    matches = {};
    lastRoundKey = null;
    lastPhase = null;
    stopRotateHold();
    stopPreviewLoop();
    hideTooltip();
    hintWidget?.close();
    closeEndConfirm();
    wordBankEl?.replaceChildren();
    drawingsEl?.replaceChildren();
    reviewListEl?.replaceChildren();
    finalReviewEl?.replaceChildren();
    playersEl?.replaceChildren();
    show(promptRow, false);
    show(drawArea, false);
    show(guessArea, false);
    show(roundEndEl, false);
    show(finalEl, false);
    show(waitNote, false);
    show(lobbyEl, true);
    show(tableEl, false);
    setMaskActive(false);
    clearCanvas();
    hideRotateControls();
    updateButtons();
  }

  function updateConfigRow() {
    const inLobby = typeof currentRoomState !== 'undefined' && currentRoomState
      && typeof currentGameType !== 'undefined' && currentGameType === GAME_ID
      && currentRoomState.status === 'lobby';
    [byId('impressionConfigBox'), byId('impressionVoteRow')].forEach((node) => {
      if (!node) return;
      node.classList.toggle('hidden', !inLobby);
      node.setAttribute('aria-hidden', String(!inLobby));
    });
  }

  function showHeaderActions(visible) {
    if (headerActionsEl) headerActionsEl.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      hintWidget?.close();
      hideTooltip();
      closeEndConfirm();
    }
  }

  function renderHint(lang) {
    const tools = window.impressionFlowerHintTools;
    if (!tools || typeof tools.build !== 'function') return '<p>Hints are unavailable.</p>';
    const advice = tools.build(view, { stampsLeft, stampsMax, matches }, lang);
    const items = advice.items.map((suggestion, index) =>
      `<li><h4>${index + 1}. ${esc(suggestion.title)}</h4><p>${esc(suggestion.reason)}</p></li>`).join('');
    return `<p class='impression-hint-summary'>${esc(advice.summary)}</p>`
      + `<ol class='impression-hint-list'>${items}</ol>`
      + `<p class='impression-hint-caveat'>${esc(advice.caveat)}</p>`;
  }

  function initWidgets() {
    if (helpWidget || typeof window.obgCreateHelp !== 'function') return;
    helpWidget = window.obgCreateHelp(HELP_CONFIG);
    if (typeof window.obgCreateExplain === 'function') {
      explainWidget = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: EXPLAIN_ATTR,
        explanations: EXPLANATIONS,
        button: explainBtn,
        root: () => document,
        bypass: ['#impressionFlowerHelpBtn', '#impressionFlowerExplainBtn', '.obg-hint-dialog', '.obg-help-dialog']
      });
    }
    if (typeof window.obgCreateHint === 'function') {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: hintBtn,
        className: 'impression-hint-dialog',
        onOpen: () => { explainWidget?.exit(); helpWidget?.close(); hideTooltip(); },
        render: renderHint
      });
    }
    helpBtn?.addEventListener('click', () => {
      explainWidget?.exit();
      hintWidget?.close();
      helpWidget?.open();
    });
    explainBtn?.addEventListener('click', () => {
      hintWidget?.close();
      explainWidget?.toggle();
    });
    hintBtn?.addEventListener('click', () => hintWidget?.open());
  }
  // ---- Event wiring ----
  function bindCanvas() {
    if (!canvas) return;
    if (window.PointerEvent) {
      canvas.addEventListener('pointerdown', onCanvasDown);
      canvas.addEventListener('pointermove', onCanvasMove);
      canvas.addEventListener('pointerup', onCanvasUp);
      canvas.addEventListener('pointercancel', onCanvasCancel);
      canvas.addEventListener('lostpointercapture', onCanvasCancel);
    } else {
      canvas.addEventListener('mousedown', onCanvasDown);
      canvas.addEventListener('mousemove', onCanvasMove);
      canvas.addEventListener('mouseup', onCanvasUp);
      canvas.addEventListener('mouseleave', onCanvasCancel);
      canvas.addEventListener('touchstart', onCanvasDown, { passive: false });
      canvas.addEventListener('touchmove', onCanvasMove, { passive: false });
      canvas.addEventListener('touchend', onCanvasUp, { passive: false });
      canvas.addEventListener('touchcancel', onCanvasCancel, { passive: false });
    }
    if (!maskEl) return;
    if (window.PointerEvent) {
      maskEl.addEventListener('pointerdown', startMaskDrag);
      maskEl.addEventListener('pointermove', onMaskDrag);
      maskEl.addEventListener('pointerup', endMaskDrag);
      maskEl.addEventListener('pointercancel', endMaskDrag);
      maskEl.addEventListener('lostpointercapture', endMaskDrag);
    } else {
      maskEl.addEventListener('mousedown', startMaskDrag);
      maskEl.addEventListener('touchstart', startMaskDrag, { passive: false });
      document.addEventListener('mousemove', onMaskDrag);
      document.addEventListener('mouseup', endMaskDrag);
      document.addEventListener('touchmove', onMaskDrag, { passive: false });
      document.addEventListener('touchend', endMaskDrag);
    }
    window.addEventListener('resize', () => {
      updateMaskElement();
      updateRotateControls();
    });
  }

  // Scroll-safe taps (DEV_GUIDE): a drag never selects a word or opens a tip,
  // and tapping a non-interactive label shows its short explanation.
  function bindPanelGestures() {
    if (!panel) return;
    panel.addEventListener('pointerdown', (event) => {
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, touch: event.pointerType === 'touch' };
    });
    document.addEventListener('pointermove', (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > TAP_SLOP) gesture.moved = true;
    }, true);
    document.addEventListener('pointerup', (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      const press = gesture;
      gesture = null;
      if (press.moved) {
        suppressUntil = Date.now() + 250;
        hideTooltip();
        return;
      }
      if (press.touch) {
        const node = event.target.closest?.(`[${TIP_ATTR}]`);
        if (node && panel.contains(node)) showTooltip(node, true);
      }
    }, true);
    document.addEventListener('pointercancel', () => { gesture = null; }, true);
    panel.addEventListener('pointerover', (event) => {
      if (event.pointerType === 'touch') return;
      const node = event.target.closest?.(`[${TIP_ATTR}]`);
      if (node) showTooltip(node, false);
    });
    panel.addEventListener('pointerout', (event) => {
      if (event.pointerType === 'touch') return;
      const node = event.target.closest?.(`[${TIP_ATTR}]`);
      if (node && !node.contains(event.relatedTarget)) hideTooltip();
    });
    panel.addEventListener('focusin', (event) => {
      const node = event.target.closest?.(`[${TIP_ATTR}]`);
      if (node) showTooltip(node, false);
    });
    panel.addEventListener('focusout', hideTooltip);
    panel.addEventListener('click', (event) => {
      if (Date.now() < suppressUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!guessArea || !guessArea.contains(event.target)) return;
      if (event.target.closest('button, input, label, summary, details')) return;
      clearSelectedWord();
    }, true);
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || hintWidget?.isOpen()) return;
      hideTooltip();
      clearSelectedWord();
      closeEndConfirm();
    });
    window.addEventListener('scroll', hideTooltip, true);
  }

  bindRotateButton(rotateLeftBtn, -1);
  bindRotateButton(rotateRightBtn, 1);
  bindCanvas();
  bindPanelGestures();

  undoBtn?.addEventListener('click', () => {
    if (!stampHistory.length || !isLegal('submit_drawing')) return;
    stampHistory.pop();
    setActiveStampIndex(stampHistory.length - 1);
    stampsLeft = Math.min(stampsLeft + 1, stampsMax);
    if (stampsLeftLabel) stampsLeftLabel.textContent = String(stampsLeft);
    renderCanvas();
    updateButtons();
  });

  maskBtn?.addEventListener('click', () => {
    if (!isLegal('submit_drawing')) return;
    const stamp = activeStamp();
    const canApplyToActive = !!stamp && !stamp.mask_used && pressStart === null && !draggingStamp;
    if (maskActive) {
      if (maskTarget === 'active' && canApplyToActive) applyMaskToActiveStamp();
      setMaskActive(false);
      maskTarget = null;
      updateButtons();
      return;
    }
    maskTarget = canApplyToActive ? 'active' : 'next';
    setMaskActive(true);
  });

  maskRotationInput?.addEventListener('input', () => {
    if (!maskState) return;
    maskState.rotation = Number.parseFloat(maskRotationInput.value) || 0;
    updateMaskElement();
  });

  maskScaleInput?.addEventListener('input', () => {
    if (!maskState) return;
    const scale = Number.parseFloat(maskScaleInput.value);
    maskState.scale = Number.isFinite(scale) ? scale : 1;
    updateMaskElement();
  });

  submitDrawBtn?.addEventListener('click', () => {
    if (!canvas || !isLegal('submit_drawing')) return;
    const imageData = exportCanvas();
    if (!imageData) return;
    send({ type: 'submit_drawing', image_data: imageData });
  });

  submitMatchesBtn?.addEventListener('click', () => {
    const drawings = Array.isArray(view?.drawings) ? view.drawings : [];
    if (!drawings.length || !matchesComplete()) {
      if (typeof log === 'function') log('Match every drawing before submitting.');
      return;
    }
    send({
      type: 'submit_matches',
      matches: drawings.map((drawing) => ({ drawing_id: drawing.drawing_id, word: matches[drawing.drawing_id] }))
    });
  });

  continueBtn?.addEventListener('click', () => {
    if (isLegal('continue_game')) send({ type: 'continue_game' });
  });

  endBtn?.addEventListener('click', () => {
    if (isLegal('end_game')) openEndConfirm();
  });

  endConfirmBtn?.addEventListener('click', () => {
    closeEndConfirm();
    if (isLegal('end_game')) send({ type: 'end_game' });
  });

  endCancelBtn?.addEventListener('click', () => {
    closeEndConfirm();
    endBtn?.focus({ preventScroll: true });
  });

  confirmEndBtn?.addEventListener('click', () => {
    if (isLegal('confirm_end')) send({ type: 'confirm_end' });
  });

  playAgainBtn?.addEventListener('click', () => {
    if (view?.game_over && typeof emitRoomStart === 'function') emitRoomStart();
  });

  function syncRoom(state) {
    if (!state || state.game_type !== GAME_ID) return;
    const inLobby = state.status === 'lobby' || !view;
    show(lobbyEl, inLobby);
    show(tableEl, !inLobby);
  }

  if (typeof socket !== 'undefined' && socket && typeof socket.on === 'function') {
    socket.on('room:state', syncRoom);
  }

  window.renderImpressionGameState = renderState;
  window.clearImpressionFlowerState = clearState;
  window.updateImpressionConfigRow = updateConfigRow;
  window.showImpressionFlowerHeaderActions = showHeaderActions;
  window.impressionVoteToggle = byId('impressionVoteToggle');
  window.impressionFlowerDebug = {
    snapshot: () => ({
      phase: view?.phase || null,
      round: view?.round || 0,
      you: view?.you || null,
      guesserId: view?.guesser_id || null,
      legal: view?.legal_actions || [],
      stampsLeft,
      stampsMax,
      placed: stampHistory.length,
      stamp: activeStamp() ? { x: activeStamp().x, y: activeStamp().y, rotation: activeStamp().rotation, shape: activeStamp().shape, alpha: activeStamp().alpha, masked: !!activeStamp().mask } : null,
      maskActive,
      currentShape,
      matches: { ...matches },
      selectedWord,
      ready: view?.round_ready || [],
      finalReady: view?.final_ready || [],
      gameOver: Boolean(view?.game_over)
    })
  };

  updateConfigRow();
  clearState();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWidgets);
  } else {
    initWidgets();
  }
})();
