/* Onitama (形意棋) board UI.
 *
 * The server sends the full list of legal actions for the viewer, so this file
 * never decides rules. The player picks a card, then a piece, then a square,
 * and the exact action object offered by the server is sent back.
 */
(function () {
  "use strict";

  const GAME_ID = "onitama";
  const PREFIX = "onitama";
  const COLUMNS = "ABCDE";
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  // Keep in sync with game/assets/onitama/cards.json (checked by tests/test_onitama.py).
  // Rows: [id, English name, Chinese name, emoji, stamp colour, moves from the holder's view].
  const CARD_GALLERY = [
    ["tiger", "Tiger", "虎", "🐯", "blue", [[0, 2], [0, -1]]],
    ["dragon", "Dragon", "龙", "🐉", "red", [[-2, 1], [2, 1], [-1, -1], [1, -1]]],
    ["frog", "Frog", "蛙", "🐸", "red", [[-2, 0], [-1, 1], [1, -1]]],
    ["rabbit", "Rabbit", "兔", "🐰", "blue", [[2, 0], [1, 1], [-1, -1]]],
    ["crab", "Crab", "蟹", "🦀", "blue", [[0, 1], [-2, 0], [2, 0]]],
    ["elephant", "Elephant", "象", "🐘", "red", [[-1, 1], [1, 1], [-1, 0], [1, 0]]],
    ["goose", "Goose", "鹅", "🦢", "blue", [[-1, 1], [-1, 0], [1, 0], [1, -1]]],
    ["rooster", "Rooster", "鸡", "🐓", "red", [[1, 1], [1, 0], [-1, 0], [-1, -1]]],
    ["monkey", "Monkey", "猴", "🐒", "blue", [[-1, 1], [1, 1], [-1, -1], [1, -1]]],
    ["mantis", "Mantis", "螳螂", "🦗", "red", [[-1, 1], [1, 1], [0, -1]]],
    ["horse", "Horse", "马", "🐴", "red", [[0, 1], [-1, 0], [0, -1]]],
    ["ox", "Ox", "牛", "🐂", "blue", [[0, 1], [1, 0], [0, -1]]],
    ["crane", "Crane", "鹤", "🕊️", "blue", [[0, 1], [-1, -1], [1, -1]]],
    ["boar", "Boar", "野猪", "🐗", "red", [[0, 1], [-1, 0], [1, 0]]],
    ["eel", "Eel", "鳗", "🐟", "blue", [[-1, 1], [-1, -1], [1, 0]]],
    ["cobra", "Cobra", "眼镜蛇", "🐍", "red", [[1, 1], [1, -1], [-1, 0]]],
  ];

  const EXPLANATIONS = {
    status: {
      zh: "这里告诉你现在轮到谁，以及你下一步要点什么。",
      en: "Shows whose turn it is and what to tap next.",
    },
    board: {
      zh: "5×5 棋盘。每方有一枚宗师（师）和四枚弟子（徒）。带菱形记号的两格是寺门。",
      en: "The 5×5 board. Each side has one Master (M) and four Students (S). The two squares marked with a diamond are the temples.",
    },
    square: {
      zh: "棋盘的一格。轮到你的牌和棋子选好之后，可以走的格子会出现圆点。",
      en: "One square of the board. Once a card and a piece are picked, legal squares show a dot.",
    },
    temple: {
      zh: "寺门。任何一方的宗师走进对方寺门，就按川之道获胜。",
      en: "A temple. A Master that steps onto the enemy temple wins by the Way of the Stream.",
    },
    piece: {
      zh: "棋子。圆形是红方，圆角方形是蓝方。写着「师」的是宗师，被吃就直接输。",
      en: "A piece. Round pieces are Red, rounded squares are Blue. The one marked M is the Master. Losing it loses the game.",
    },
    target: {
      zh: "当前可以走到的格子。蓝色圆点是空格，红圈表示落在那里会吃掉对方棋子，绿色表示这一步直接获胜。",
      en: "A square the selected piece can reach. A blue dot is an empty square, a red ring captures an enemy piece, and green means the move wins at once.",
    },
    my_cards: {
      zh: "你自己的两张手牌。每回合选一张，按牌面走一枚棋子。牌面正中间的深色圆点是要走的棋子，橙色圆点是可走的位置。",
      en: "Your two hand cards. Play one each turn to move one piece. The dark dot in the middle of a card is the piece, and the orange dots are where it can go.",
    },
    card: {
      zh: "一张走法牌。牌面从你自己的方向画：你这边永远是棋盘下方。边框亮起表示这张牌现在能用。",
      en: "A move card drawn from your own side of the board. A highlighted border means you can play it now.",
    },
    opp_cards: {
      zh: "对手的两张手牌。牌面已经转成对手的方向，方便你预判对手能走到哪里。",
      en: "Your opponent's two cards, rotated to their side of the board so you can see where they can move.",
    },
    spare: {
      zh: "交换牌。你走完一步后，刚用过的牌会换到这里，而这张牌会进你的手牌。它上面的印记颜色在开局时决定谁先走。",
      en: "The spare card. After you move, the card you played lands here and this one joins your hand. Its stamp colour decided who moves first.",
    },
    spare_card: {
      zh: "当前的交换牌。谁打出牌，谁就把它换走。",
      en: "The current spare card. Whoever plays a card next takes it.",
    },
    pass: {
      zh: "无路可走时出现。选一张牌和交换牌对调，然后跳过这一回合。",
      en: "Shown when you have no legal move. Swap one card with the spare card and skip the turn.",
    },
    end: {
      zh: "终局面板。这里列出获胜方、获胜方式和双方的剩余棋子、吃子数量。",
      en: "The final panel. It lists the winner, how the game was won, and the pieces and captures for both sides.",
    },
    confirm_end: {
      zh: "确认终局结果。每位玩家都要点一次，所有人都确认之后才会出现 Play Again。",
      en: "Confirm the final result. Every player must confirm before Play Again appears.",
    },
    play_again: {
      zh: "用同样的房间和设置再来一局。",
      en: "Start another game with the same room and settings.",
    },
    log: {
      zh: "走法记录，按时间倒序列出每一步用的牌和路线。",
      en: "The move log, newest first, with the card and squares of each move.",
    },
    hint: {
      zh: "提示：根据当前局面列出你现在能做什么、局势如何，以及最该先做的事和理由。",
      en: "Hint: what you can do now, where you stand, and the most urgent thing to do with the reason.",
    },
  };

  function escape(value) {
    const source = value === null || value === undefined ? "" : String(value);
    let out = "";
    for (let index = 0; index < source.length; index += 1) out += ESCAPES[source.charAt(index)] || source.charAt(index);
    return out;
  }

  function lang() {
    return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
  }

  function text(zh, en) {
    return lang() === "en" ? en : zh;
  }

  function miniGridHtml(moves, rotated) {
    const cells = [];
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        const dx = rotated ? 2 - col : col - 2;
        const dy = rotated ? row - 2 : 2 - row;
        const self = row === 2 && col === 2;
        const hit = !self && moves.some((move) => move[0] === dx && move[1] === dy);
        cells.push('<i class="' + (self ? "oni-mini-self" : hit ? "oni-mini-move" : "oni-mini-cell") + '"></i>');
      }
    }
    return '<span class="oni-mini" aria-hidden="true">' + cells.join("") + "</span>";
  }

  function galleryHtml(zh) {
    return '<div class="oni-gallery">' + CARD_GALLERY.map((card) => {
      const name = zh ? card[2] + "（" + card[3] + "）" : card[1] + " (" + card[3] + ")";
      const stamp = zh ? (card[4] === "red" ? "红印" : "蓝印") : (card[4] === "red" ? "Red stamp" : "Blue stamp");
      return '<div class="oni-gallery-item">' + miniGridHtml(card[5], false)
        + '<span class="oni-gallery-name">' + escape(name) + "</span>"
        + '<span class="oni-gallery-stamp oni-stamp-' + card[4] + '">' + escape(stamp) + "</span></div>";
    }).join("") + "</div>";
  }

  function shotHtml(src, alt, caption) {
    return '<figure class="oni-shot"><img src="' + src + '" alt="' + escape(alt) + '"><figcaption>' + escape(caption) + "</figcaption></figure>";
  }

  function turnHtml(zh) {
    const steps = zh ? [
      "<strong>① 选牌</strong>：点下方自己两张手牌里的一张，能用的牌边框会亮起来。",
      "<strong>② 选子</strong>：点了牌之后，棋盘上能用这张牌走的己方棋子会亮起来，点其中一枚。",
      "<strong>③ 选落点</strong>：棋盘上出现圆点或红圈，点一个落点就走完这一步。点别的格子可以取消选择。",
      "<strong>④ 换牌</strong>：走完之后，刚用过的牌自动换成中间那张交换牌。",
    ] : [
      "<strong>① Pick a card</strong> from your own two cards at the bottom. Cards you can play light up.",
      "<strong>② Pick a piece</strong> that this card can move. Those pieces light up on the board.",
      "<strong>③ Pick a square</strong> shown as a dot or a red ring. That finishes the move. Tap any other square to cancel.",
      "<strong>④ Swap</strong>: after the move, the card you played automatically swaps with the spare card in the middle.",
    ];
    const intro = zh
      ? "每回合只做一件事：选一张手牌，按牌面走一枚棋子。"
      : "Each turn you do one thing: play one card from your hand and move one piece the way the card shows.";
    const alt = zh
      ? "手机版形意棋界面，标出了手牌、可走的棋子、落点和交换牌"
      : "Onitama on a phone with the hand card, movable piece, destination and spare card marked";
    const caption = zh
      ? "① 自己的手牌　② 能走的棋子　③ 落点　④ 交换牌"
      : "① Your card  ② A movable piece  ③ A destination  ④ The spare card";
    return "<p>" + intro + "</p>"
      + '<ol class="oni-steps">' + steps.map((step) => "<li>" + step + "</li>").join("") + "</ol>"
      + shotHtml("/static/assets/onitama/help-turn.png?v=1", alt, caption);
  }

  function winHtml(zh) {
    const items = zh ? [
      "<strong>石之道</strong>：用任意一枚棋子吃掉对方的宗师（师）。",
      "<strong>川之道</strong>：让自己的宗师走进对方的寺门，也就是对方底线正中间那一格。",
    ] : [
      "<strong>Way of the Stone</strong>: capture the enemy Master (M) with any of your pieces.",
      "<strong>Way of the Stream</strong>: walk your own Master onto the enemy temple, the middle square of the far row.",
    ];
    const tail = zh
      ? [
        "任何一条成立就立刻获胜。如果一步同时满足两条，按石之道算。",
        "形意棋没有将军的概念，也允许走到会被对方吃掉的格子上。保护宗师要靠自己提前算。",
        "棋盘上带菱形记号的两格就是双方的寺门。",
      ]
      : [
        "Either way wins at once. If one move does both, it counts as the Way of the Stone.",
        "There is no check in Onitama and you may step onto a square where your piece can be captured, so plan your Master's safety yourself.",
        "The two squares marked with a diamond are the temples.",
      ];
    return "<ul>" + items.map((item) => "<li>" + item + "</li>").join("") + "</ul>"
      + tail.map((line) => "<p>" + line + "</p>").join("");
  }

  function cardsHtml(zh) {
    const paragraphs = zh ? [
      "每局从 16 张牌里随机发 5 张：你 2 张、对手 2 张、中间 1 张交换牌。",
      "牌面从持牌人自己的方向画：正中间的深色圆点是要走的棋子，橙色圆点是这一步可以走到的位置。红方和蓝方看到的牌上下相反，界面上已经替你转好了。",
      "棋子不能落在自己的棋子上，也不能走出棋盘。落在对方棋子上就是吃子，被吃的棋子移出棋盘。",
      "交换牌上的印记颜色决定谁先走：红印红方先，蓝印蓝方先。",
    ] : [
      "Every game deals 5 of the 16 cards: 2 for you, 2 for your opponent and 1 spare card in the middle.",
      "A card is drawn from its holder's side: the dark dot in the middle is the piece you move and the orange dots are where it can go. Red and Blue read the same card upside down from each other, and the screen turns it for you.",
      "A piece may not land on your own piece or leave the board. Landing on an enemy piece captures it and removes it from the board.",
      "The stamp colour on the spare card decides who moves first: a red stamp means Red starts, a blue stamp means Blue starts.",
    ];
    return paragraphs.map((line) => "<p>" + line + "</p>").join("") + galleryHtml(zh);
  }

  function passHtml(zh) {
    const paragraphs = zh ? [
      "轮到你时，如果手里两张牌都走不了任何一步，你必须选一张牌和中间的交换牌对调，然后跳过这一回合。",
      "这种情况下，你的手牌会变成虚线框的换牌按钮，上面写着「点一张牌换掉并跳过」。点其中一张就完成这一回合。",
    ] : [
      "If neither of your cards can move any piece, you must swap one card with the spare card and skip the turn.",
      "When that happens your hand cards turn into dashed swap buttons under the note \"Tap a card to swap and skip\". Tap one of them to finish the turn.",
    ];
    const alt = zh
      ? "无路可走时的手机版界面，手牌变成虚线框的换牌按钮"
      : "Onitama on a phone when no legal move is left and the hand cards become swap buttons";
    const caption = zh
      ? "① 点虚线框里的手牌换掉并跳过　② 交换牌"
      : "① Tap a dashed hand card to swap and skip  ② The spare card";
    return paragraphs.map((line) => "<p>" + line + "</p>").join("")
      + shotHtml("/static/assets/onitama/help-pass.png?v=1", alt, caption);
  }

  function endHtml(zh) {
    const paragraphs = zh ? [
      "有人获胜，或者同一个局面出现三次，游戏就结束。",
      "终局面板会列出获胜方、获胜方式和双方剩下的棋子、吃子数量。每位玩家都要点一次确认终局，所有人都确认之后才会出现 Play Again。",
      "同一个局面出现三次会判和。这条规则可以在建房设置里关掉。",
      "单人玩时可以在房间里加一个电脑对手，难度有简单、普通、困难三档。",
    ] : [
      "The game ends when someone wins, or when the same position appears three times.",
      "The final panel lists the winner, how the game was won, and the pieces and captures for both sides. Every player confirms once, and Play Again appears only after everyone has confirmed.",
      "Three identical positions end the game as a draw. You can switch that rule off when creating the room.",
      "To play alone, add a bot to the room. It has three levels: easy, normal and hard.",
    ];
    const alt = zh
      ? "终局面板，标出了统计表和确认终局按钮"
      : "The end-of-game panel with the score table and the confirm button marked";
    const caption = zh
      ? "① 胜负与统计　② 确认终局"
      : "① Result and stats  ② Confirm result";
    return paragraphs.slice(0, 2).map((line) => "<p>" + line + "</p>").join("")
      + shotHtml("/static/assets/onitama/help-end.png?v=1", alt, caption)
      + paragraphs.slice(2).map((line) => "<p>" + line + "</p>").join("");
  }

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "形意棋", en: "Onitama" },
    basic: {
      win: {
        zh: "吃掉对方的宗师，或者让自己的宗师走进对方的寺门。",
        en: "Capture the enemy Master, or walk your own Master onto the enemy temple.",
      },
      turn: {
        zh: "每回合选一张手牌，按牌面走一枚棋子，再把这张牌和中间的交换牌对调。",
        en: "Each turn play one card, move one piece the way the card shows, then swap that card with the spare card.",
      },
      key: {
        zh: "走法由牌决定，牌每回合都在换。打出去的牌会到对手手里，所以要算对手拿到它能走什么。",
        en: "The cards decide where pieces can go and they change every turn. The card you play goes to your opponent, so think about what they can do with it.",
      },
    },
    sections: [
      { id: "turn", label: { zh: "走一步", en: "A turn" }, html: { zh: turnHtml(true), en: turnHtml(false) } },
      { id: "win", label: { zh: "怎么赢", en: "Winning" }, html: { zh: winHtml(true), en: winHtml(false) } },
      { id: "cards", label: { zh: "十六张牌", en: "The 16 cards" }, html: { zh: cardsHtml(true), en: cardsHtml(false) } },
      { id: "pass", label: { zh: "无路可走", en: "No legal move" }, html: { zh: passHtml(true), en: passHtml(false) } },
      { id: "end", label: { zh: "终局", en: "End of game" }, html: { zh: endHtml(true), en: endHtml(false) } },
    ],
  };

  let view = null;
  let activeRoom = null;
  let selectedCard = null;
  let selectedFrom = null;
  let busy = false;
  let busyTimer = null;
  let gameOverNotified = false;
  let drawerDismissToken = 0;
  let lastVersion = null;
  let botStatus = null;
  let help = null;
  let hintWidget = null;
  let explain = null;

  function byId(suffix) {
    return document.getElementById(PREFIX + suffix);
  }

  function keyOf(x, y) {
    return x + "," + y;
  }

  function squareName(x, y) {
    return COLUMNS[x] + (y + 1);
  }

  function pathOf(action) {
    const from = squareName(action.from[0], action.from[1]);
    const to = squareName(action.to[0], action.to[1]);
    return text(from + " 到 " + to, from + " to " + to);
  }

  function pieceAt(x, y) {
    return ((view && view.board) || []).find((piece) => piece.x === x && piece.y === y) || null;
  }

  function bottomPlayer() {
    const players = (view && view.players) || [];
    return players.find((player) => player.player_id === view.you) || players[0] || null;
  }

  function topPlayer() {
    const players = (view && view.players) || [];
    return players.find((player) => player.player_id !== view.you) || players[1] || null;
  }

  function flipped() {
    const bottom = bottomPlayer();
    return !!bottom && bottom.color === "blue";
  }

  function sessionReady() {
    return !(typeof roomSessionReady !== "undefined" && !roomSessionReady);
  }

  function isMyTurn() {
    return !!view && !view.game_over && view.current_turn === view.you && (view.legal || []).length > 0;
  }

  function myMoves() {
    return isMyTurn() ? (view.legal || []).filter((action) => action.type === "move") : [];
  }

  function myPasses() {
    return isMyTurn() ? (view.legal || []).filter((action) => action.type === "pass") : [];
  }

  function flagFor(action) {
    const analysis = view && view.analysis;
    if (!analysis || !analysis.flags) return null;
    const index = (view.legal || []).indexOf(action);
    return index >= 0 ? analysis.flags[index] : null;
  }

  function cardInfo(cardId) {
    return (view && view.card_info && view.card_info[cardId]) || null;
  }

  function cardName(cardId) {
    const info = cardInfo(cardId);
    if (!info) return cardId;
    return text(info.name_zh || info.name, info.name) + (info.icon ? " " + info.icon : "");
  }

  function currentTargets() {
    if (!selectedCard || !selectedFrom) return [];
    return myMoves().filter((action) => action.card === selectedCard
      && keyOf(action.from[0], action.from[1]) === selectedFrom);
  }

  function selectablePieces() {
    const set = new Set();
    if (!selectedCard) return set;
    myMoves().forEach((action) => {
      if (action.card === selectedCard) set.add(keyOf(action.from[0], action.from[1]));
    });
    return set;
  }

  function clearSelection() {
    if (!selectedCard && !selectedFrom) return;
    selectedCard = null;
    selectedFrom = null;
    render();
  }

  function send(action) {
    if (!view || busy || !sessionReady()) return;
    busy = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => {
      busy = false;
      render();
    }, 6000);
    selectedCard = null;
    selectedFrom = null;
    render();
    if (typeof window.sendAction === "function") window.sendAction(action);
  }

  function selectCard(cardId) {
    if (!isMyTurn() || busy) return;
    if (!myMoves().some((action) => action.card === cardId)) return;
    selectedCard = selectedCard === cardId ? null : cardId;
    selectedFrom = null;
    render();
  }

  function clickCell(x, y) {
    if (!isMyTurn() || busy) {
      clearSelection();
      return;
    }
    const key = keyOf(x, y);
    const target = currentTargets().find((action) => action.to[0] === x && action.to[1] === y);
    if (target) {
      send(target);
      return;
    }
    const piece = pieceAt(x, y);
    const me = bottomPlayer();
    if (piece && me && piece.owner === me.player_id) {
      const cards = [];
      myMoves().forEach((action) => {
        if (keyOf(action.from[0], action.from[1]) === key && !cards.includes(action.card)) cards.push(action.card);
      });
      if (!cards.length) {
        clearSelection();
        return;
      }
      if (selectedCard && cards.includes(selectedCard)) {
        selectedFrom = selectedFrom === key ? null : key;
      } else {
        selectedCard = cards[0];
        selectedFrom = key;
      }
      render();
      return;
    }
    clearSelection();
  }

  function handleEndAction(name) {
    if (!view || busy) return;
    if (name === "confirm_end") {
      if ((view.legal_actions || []).includes("confirm_end")) send({ type: "confirm_end" });
      return;
    }
    if (name === "play_again" && typeof socket !== "undefined" && activeRoom) {
      socket.emit("room:start", { room_id: activeRoom });
    }
  }

  function templeAt(color, x, y) {
    const temple = view && view.temples && view.temples[color];
    return !!temple && temple[0] === x && temple[1] === y;
  }

  function pieceHtml(piece, explainKey) {
    const master = piece.kind === "master";
    return '<span class="oni-piece oni-piece-' + piece.color + (master ? " oni-piece-master" : "")
      + '" data-oni-explain="' + explainKey + '" aria-hidden="true">'
      + escape(master ? text("师", "M") : text("徒", "S")) + "</span>";
  }

  function renderBoard() {
    const board = byId("Board");
    if (!board) return;
    const bottom = bottomPlayer();
    const bottomColor = bottom ? bottom.color : "red";
    const goalColor = bottomColor === "red" ? "blue" : "red";
    const targets = new Map();
    currentTargets().forEach((action) => targets.set(keyOf(action.to[0], action.to[1]), action));
    const selectable = selectablePieces();
    const last = view.last_move;
    const lastFrom = last && last.from ? keyOf(last.from[0], last.from[1]) : "";
    const lastTo = last && last.to ? keyOf(last.to[0], last.to[1]) : "";
    const html = [];
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        const x = flipped() ? 4 - col : col;
        const y = flipped() ? row : 4 - row;
        const key = keyOf(x, y);
        const piece = pieceAt(x, y);
        const target = targets.get(key);
        const isGoal = templeAt(goalColor, x, y);
        const isHome = templeAt(bottomColor, x, y);
        const classes = ["oni-cell", (x + y) % 2 === 0 ? "oni-cell-light" : "oni-cell-dark"];
        if (isGoal || isHome) classes.push("oni-temple");
        if (isGoal) classes.push("oni-temple-goal");
        if (selectable.has(key) && !selectedFrom) classes.push("oni-selectable");
        if (selectedFrom === key) classes.push("oni-selected");
        if (lastFrom === key) classes.push("oni-last-from");
        if (lastTo === key) classes.push("oni-last-to");
        if (target) classes.push("oni-target");
        if (target && piece) classes.push("oni-target-capture");
        const flag = target ? flagFor(target) : null;
        if (flag && flag.wins) classes.push("oni-target-win");
        const cellKey = target ? "target" : (isGoal || isHome ? "temple" : "square");
        const label = squareName(x, y) + (piece
          ? text("，" + (piece.kind === "master" ? "宗师" : "弟子"), ", " + (piece.kind === "master" ? "Master" : "Student"))
          : "");
        html.push('<button type="button" class="' + classes.join(" ") + '" data-oni-x="' + x + '" data-oni-y="' + y
          + '" data-oni-explain="' + cellKey + '" aria-label="' + escape(label) + '">'
          + (isGoal || isHome ? '<span class="oni-temple-mark" aria-hidden="true">◆</span>' : "")
          + (piece ? pieceHtml(piece, target ? "target" : "piece") : "")
          + "</button>");
      }
    }
    board.innerHTML = html.join("");
  }

  function cardFaceHtml(cardId, rotated) {
    const info = cardInfo(cardId);
    if (!info) return "";
    const name = text(info.name_zh || info.name, info.name);
    return '<span class="oni-card-face">'
      + '<span class="oni-card-top"><span class="oni-card-icon" aria-hidden="true">' + escape(info.icon || "") + "</span>"
      + miniGridHtml(info.moves || [], rotated) + "</span>"
      + '<span class="oni-card-name">' + escape(name) + "</span>"
      + '<span class="oni-stamp oni-stamp-' + escape(info.stamp) + '" aria-hidden="true"></span>'
      + "</span>";
  }

  function playerLine(player) {
    if (!player) return "";
    const color = player.color === "red" ? text("红方", "Red") : text("蓝方", "Blue");
    const meta = color + " · " + text(player.pieces_left + " 枚棋子", player.pieces_left + " pieces");
    return '<div class="oni-player"><span class="oni-dot oni-dot-' + escape(player.color) + '" aria-hidden="true"></span>'
      + '<span class="oni-player-name">' + escape(player.name) + "</span>"
      + '<span class="oni-player-meta">' + escape(meta) + "</span></div>";
  }

  function renderMyCards() {
    const box = byId("MyCards");
    const me = bottomPlayer();
    if (!box || !me) return;
    const moves = myMoves();
    const passes = busy ? [] : myPasses();
    if (passes.length && !moves.length) {
      box.innerHTML = playerLine(me)
        + '<div class="oni-pass-note" data-oni-explain="pass">'
        + escape(text("点一张牌换掉并跳过", "Tap a card to swap and skip"))
        + '</div><div class="oni-cards-grid">'
        + passes.map((action) => '<button type="button" class="oni-card is-pass" data-oni-pass="' + escape(action.card)
          + '" data-oni-explain="card" aria-label="'
          + escape(text("换掉「" + cardName(action.card) + "」并跳过", "Swap " + cardName(action.card) + " and skip"))
          + '">' + cardFaceHtml(action.card, false) + "</button>").join("")
        + "</div>";
      return;
    }
    const playable = new Set(moves.map((action) => action.card));
    const cards = (view.hands && view.hands[me.player_id]) || [];
    box.innerHTML = playerLine(me) + '<div class="oni-cards-grid">' + cards.map((cardId) => {
      const usable = isMyTurn() && playable.has(cardId) && !busy;
      const selected = selectedCard === cardId;
      return '<button type="button" class="oni-card' + (usable ? " is-playable" : "") + (selected ? " is-selected" : "")
        + '" data-oni-card="' + escape(cardId) + '" data-oni-explain="card" aria-pressed="' + String(selected) + '"'
        + (usable ? "" : " disabled") + ">" + cardFaceHtml(cardId, false) + "</button>";
    }).join("") + "</div>";
  }

  function renderOppCards() {
    const box = byId("OppCards");
    const opp = topPlayer();
    if (!box || !opp) return;
    const cards = (view.hands && view.hands[opp.player_id]) || [];
    box.innerHTML = playerLine(opp)
      + '<div class="oni-cards-grid">' + cards.map((cardId) =>
        '<div class="oni-card" data-oni-explain="card">' + cardFaceHtml(cardId, true) + "</div>").join("") + "</div>";
  }

  function renderSpare() {
    const box = byId("Spare");
    if (!box || !view.spare) return;
    box.innerHTML = '<div class="oni-card" data-oni-explain="spare_card">' + cardFaceHtml(view.spare, false) + "</div>"
      + '<span class="oni-spare-label">' + escape(text("交换牌", "Exchange")) + "</span>";
  }

  function reasonText(reason) {
    if (reason === "stone") return text("石之道，吃掉了对方宗师", "Way of the Stone, enemy Master captured");
    if (reason === "stream") return text("川之道，宗师走进了对方寺门", "Way of the Stream, Master reached the enemy temple");
    return text("同一局面出现三次", "threefold repetition");
  }

  function resultHeadline() {
    const winners = view.winner || [];
    if (!winners.length) {
      return text("平局：" + reasonText(view.result_reason), "Draw: " + reasonText(view.result_reason));
    }
    const winner = (view.players || []).find((player) => player.player_id === winners[0]);
    const name = winner ? winner.name : winners[0];
    const who = winners.includes(view.you) ? text("你赢了", "You win") : text(name + " 赢了", name + " wins");
    return who + text("（", " (") + reasonText(view.result_reason) + text("）", ")");
  }

  function renderStatus() {
    const box = byId("Status");
    if (!box) return;
    let message = "";
    let tone = "wait";
    if (view.game_over) {
      message = resultHeadline();
      tone = "over";
    } else if (isMyTurn()) {
      tone = "mine";
      if (busy) message = text("正在提交这一步…", "Sending your move…");
      else if (myPasses().length) message = text("无路可走：选一张牌换掉并跳过。", "No legal move: swap a card and skip.");
      else if (!selectedCard) message = text("轮到你：先点一张手牌。", "Your turn: tap one of your cards.");
      else if (!selectedFrom) message = text("再点一枚亮起来的己方棋子。", "Now tap one of your highlighted pieces.");
      else message = text("最后点一个高亮落点。点别的格子可以取消。", "Finally tap a highlighted square. Tap elsewhere to cancel.");
    } else {
      const current = (view.players || []).find((player) => player.player_id === view.current_turn);
      const name = current ? current.name : "";
      const thinking = botStatus && botStatus.running;
      message = thinking
        ? text(name + " 正在思考…", name + " is thinking…")
        : text("等 " + name + " 行动。", "Waiting for " + name + ".");
    }
    box.textContent = message;
    box.className = "oni-status oni-status-" + tone;
  }

  function renderEnd() {
    const box = byId("End");
    if (!box) return;
    if (!view.game_over) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.classList.remove("hidden");
    const confirmed = view.confirmed || [];
    const players = view.players || [];
    const allConfirmed = players.length > 0 && players.every((player) => confirmed.includes(player.player_id));
    const waiting = players.filter((player) => !confirmed.includes(player.player_id)).map((player) => player.name);
    const canConfirm = (view.legal_actions || []).includes("confirm_end") && !busy && sessionReady();
    const rows = players.map((player) => "<tr><td>" + escape(player.name) + "</td><td>" + player.pieces_left
      + "</td><td>" + player.students_left + "</td><td>" + player.captures + "</td><td>" + player.lost + "</td></tr>").join("");
    const actions = [];
    if (allConfirmed) {
      actions.push('<button type="button" class="oni-btn oni-btn-primary" data-oni-action="play_again" data-oni-explain="play_again">Play Again</button>');
    } else {
      if (canConfirm) {
        actions.push('<button type="button" class="oni-btn oni-btn-primary" data-oni-action="confirm_end" data-oni-explain="confirm_end">'
          + escape(text("确认终局", "Confirm result")) + "</button>");
      } else if (confirmed.includes(view.you)) {
        actions.push('<span class="oni-end-waiting">'
          + escape(text("你已确认，等其他人确认。", "You confirmed. Waiting for the others.")) + "</span>");
      }
      if (waiting.length) {
        actions.push('<span class="oni-end-waiting">'
          + escape(text("还没确认：" + waiting.join("、"), "Waiting for " + waiting.join(", "))) + "</span>");
      }
    }
    box.innerHTML = "<h3>" + escape(resultHeadline()) + "</h3>"
      + '<table class="oni-end-table"><thead><tr>'
      + "<th>" + escape(text("玩家", "Player")) + "</th>"
      + "<th>" + escape(text("剩余棋子", "Pieces")) + "</th>"
      + "<th>" + escape(text("弟子", "Students")) + "</th>"
      + "<th>" + escape(text("吃子", "Captured")) + "</th>"
      + "<th>" + escape(text("被吃", "Lost")) + "</th>"
      + "</tr></thead><tbody>" + rows + "</tbody></table>"
      + '<div class="oni-end-actions">' + actions.join("") + "</div>";
  }

  function logLine(entry) {
    const player = (view.players || []).find((item) => item.player_id === entry.player_id);
    const who = player ? player.name : entry.player_id;
    const card = cardName(entry.card);
    if (entry.type === "pass") {
      return text(who + " 无路可走，换掉「" + card + "」", who + " had no legal move and swapped " + card);
    }
    const piece = entry.piece_kind === "master" ? text("宗师", "Master") : text("弟子", "Student");
    const path = squareName(entry.from[0], entry.from[1]) + "→" + squareName(entry.to[0], entry.to[1]);
    let line = text(who + " 用「" + card + "」把" + piece + " " + path, who + " moved " + piece + " " + path + " with " + card);
    if (entry.captured_kind) {
      const taken = entry.captured_kind === "master" ? text("宗师", "Master") : text("弟子", "Student");
      line += text("，吃掉" + taken, ", capturing " + taken);
    }
    return line;
  }

  function renderLog() {
    const summary = byId("LogSummary");
    if (summary) summary.textContent = text("走法记录", "Moves");
    const list = byId("LogList");
    if (!list) return;
    const entries = (view.activity || []).slice(-40).reverse();
    list.innerHTML = entries.map((entry) => "<li>" + escape(logLine(entry)) + "</li>").join("");
  }

  function hintSection(title, bodyHtml) {
    return '<section class="oni-hint-section"><h4>' + escape(title) + "</h4>" + bodyHtml + "</section>";
  }

  function hintHtml() {
    if (!view) {
      return "<p>" + escape(text("开局之后这里会给出建议。", "Advice appears here once the game starts.")) + "</p>";
    }
    if (view.game_over) {
      return hintSection(text("本局已结束", "The game is over"), "<p>" + escape(resultHeadline()) + "</p>");
    }
    const analysis = view.analysis;
    if (!analysis || !isMyTurn()) {
      const current = (view.players || []).find((player) => player.player_id === view.current_turn);
      const name = current ? current.name : "";
      const note = current
        ? text("现在轮到 " + name + "，等他走完再看建议。", "It is " + name + "'s turn. Advice returns after this move.")
        : text("等对手行动。", "Waiting for the next move.");
      const reminders = [
        text("你打出去的牌会换给对手，先想一步对手拿到它能走什么。", "The card you play goes to your opponent, so check what it lets them do."),
        text("宗师被吃，或者对手宗师走进你的寺门，都会立刻输。", "You lose at once if your Master is captured or if the enemy Master reaches your temple."),
      ];
      return hintSection(text("现在", "Right now"), "<p>" + escape(note) + "</p>")
        + hintSection(text("先记着", "Keep in mind"),
          "<ul>" + reminders.map((item) => "<li>" + escape(item) + "</li>").join("") + "</ul>");
    }

    const legal = view.legal || [];
    const wins = analysis.wins || [];
    const threats = analysis.threats || {};
    const handover = analysis.handover || {};
    const risky = Object.keys(handover).filter((card) => handover[card].master || handover[card].temple);
    const safe = legal.filter((action) => {
      const flag = flagFor(action);
      return !!flag && !flag.master_risk && !flag.temple_risk;
    });

    let now;
    if (analysis.must_pass) now = text("你现在没有任何合法走法，只能选一张牌换掉并跳过。", "You have no legal move, so you must swap a card and skip.");
    else if (!selectedCard) now = text("先点一张手牌，再点棋子，最后点落点。现在一共有 " + legal.length + " 种走法。", "Tap a card, then a piece, then a square. You have " + legal.length + " legal moves.");
    else if (!selectedFrom) now = text("已经选了「" + cardName(selectedCard) + "」，现在点一枚亮起来的棋子。", cardName(selectedCard) + " is selected. Tap a highlighted piece.");
    else now = text("点一个落点完成走子。", "Tap a square to finish the move.");
    const blocks = [hintSection(text("现在可以做什么", "What you can do now"), "<p>" + escape(now) + "</p>")];

    const standing = [];
    if (analysis.master_distance != null && analysis.enemy_master_distance != null) {
      standing.push(text(
        "你的宗师离对方寺门还有 " + analysis.master_distance + " 格，对手宗师离你的寺门还有 " + analysis.enemy_master_distance + " 格。",
        "Your Master is " + analysis.master_distance + " squares from the enemy temple, and the enemy Master is "
          + analysis.enemy_master_distance + " from yours."));
    }
    const me = bottomPlayer();
    const opp = topPlayer();
    if (me && opp) {
      standing.push(text("你还剩 " + me.pieces_left + " 枚棋子，对手还剩 " + opp.pieces_left + " 枚。",
        "You have " + me.pieces_left + " pieces left and your opponent has " + opp.pieces_left + "."));
    }
    if (risky.length) {
      standing.push(text("小心：把「" + risky.map(cardName).join("」「") + "」换给对手，对手拿到就能立刻取胜。",
        "Careful: handing over " + risky.map(cardName).join(" or ") + " lets your opponent win at once."));
    }
    if (standing.length) {
      blocks.push(hintSection(text("当前局势", "Where you stand"),
        "<ul>" + standing.map((item) => "<li>" + escape(item) + "</li>").join("") + "</ul>"));
    }

    const priorities = [];
    if (wins.length) {
      const win = wins[0];
      priorities.push({
        title: text("这一步直接取胜", "Win with this move"),
        why: text("用「" + cardName(win.card) + "」从 " + pathOf(win) + "。", "Play " + cardName(win.card) + " from " + pathOf(win) + "."),
      });
    }
    const masterThreat = (threats.master || []).length > 0;
    const templeThreat = (threats.temple || []).length > 0;
    if (masterThreat || templeThreat) {
      priorities.push({
        title: text("先化解对手的下一手", "Answer the immediate threat"),
        why: masterThreat
          ? text("对手下一步就能吃掉你的宗师。把宗师挪开，或者吃掉威胁它的棋子。", "Your Master can be captured next turn. Move it away or remove the attacker.")
          : text("对手下一步就能走进你的寺门。用棋子占住那一格，或者挡住路线。", "The enemy Master can reach your temple next turn. Occupy that square or block the path."),
      });
    }
    if (analysis.must_pass) {
      const safer = ((view.hands && view.hands[view.you]) || []).filter((card) => !risky.includes(card));
      priorities.push({
        title: text("换牌并跳过", "Swap a card and skip"),
        why: safer.length
          ? text("换掉「" + cardName(safer[0]) + "」更安全，它不会让对手下一步取胜。", "Swap " + cardName(safer[0]) + ". It does not give your opponent an immediate win.")
          : text("两张牌都会帮到对手，挑一张影响小的换掉。", "Both cards help your opponent, so swap the one that helps less."),
      });
    } else {
      if (risky.length && safe.some((action) => !risky.includes(action.card))) {
        priorities.push({
          title: text("别把危险牌换给对手", "Do not hand over a dangerous card"),
          why: text("「" + risky.map(cardName).join("」「") + "」一旦换过去，对手拿到就能立刻取胜。",
            "Handing over " + risky.map(cardName).join(" or ") + " lets your opponent win immediately."),
        });
      }
      const capture = safe.find((action) => {
        const flag = flagFor(action);
        return !!flag && flag.captures && !risky.includes(action.card);
      });
      if (capture) {
        priorities.push({
          title: text("先吃一枚子", "Capture a piece"),
          why: text("用「" + cardName(capture.card) + "」从 " + pathOf(capture) + "，对手能进攻的棋子就少一枚。",
            "Play " + cardName(capture.card) + " from " + pathOf(capture) + " to remove one of the attacking pieces."),
        });
      }
      const advance = safe.find((action) => {
        const flag = flagFor(action);
        return !!flag && flag.master_gain > 0 && !risky.includes(action.card);
      });
      if (advance) {
        priorities.push({
          title: text("让宗师靠近对方寺门", "Advance your Master"),
          why: text("宗师离对方寺门越近，川之道的威胁越大。从 " + pathOf(advance) + " 这一步暂时安全。",
            "A Master closer to the enemy temple threatens the Way of the Stream. " + pathOf(advance) + " is safe for now."),
        });
      }
      if (!priorities.length) {
        priorities.push({
          title: text("稳步走子", "Make a steady move"),
          why: safe.length
            ? text("有 " + safe.length + " 种走法不会让对手下一步取胜，挑其中一种。", "You have " + safe.length + " moves that do not let your opponent win next turn.")
            : text("每种走法都有风险，先护住宗师。", "Every move carries risk, so protect your Master first."),
        });
      }
    }
    blocks.push(hintSection(text("先做什么", "What to do first"), "<ol>"
      + priorities.slice(0, 3).map((item) => "<li><strong>" + escape(item.title) + "</strong><br>" + escape(item.why) + "</li>").join("")
      + "</ol>"));
    return blocks.join("");
  }

  function render() {
    if (!view) return;
    renderStatus();
    renderOppCards();
    renderBoard();
    renderMyCards();
    renderSpare();
    renderEnd();
    const table = byId("Table");
    if (table) table.classList.toggle("oni-over", !!view.game_over);
    renderLog();
    if (hintWidget) hintWidget.refresh();
  }

  function showTable(onTable) {
    const lobby = byId("Lobby");
    const table = byId("Table");
    if (lobby) lobby.classList.toggle("hidden", onTable);
    if (table) table.classList.toggle("hidden", !onTable);
  }

  function resetState() {
    view = null;
    botStatus = null;
    selectedCard = null;
    selectedFrom = null;
    busy = false;
    lastVersion = null;
    gameOverNotified = false;
    drawerDismissToken += 1;
    clearTimeout(busyTimer);
    if (help) help.close();
    if (explain) explain.exit();
    if (hintWidget) hintWidget.close();
    showTable(false);
  }

  function renderState(data) {
    if (!data || data.game_type !== GAME_ID || !data.view) return;
    if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
      && currentRoomState.room_id !== data.room_id) return;
    const versionKey = data.room_id + ":" + data.state_version;
    if (versionKey !== lastVersion) {
      selectedCard = null;
      selectedFrom = null;
      lastVersion = versionKey;
    }
    activeRoom = data.room_id;
    view = data.view;
    botStatus = data.bot_status || null;
    busy = false;
    clearTimeout(busyTimer);
    showTable(true);
    render();
    if (view.game_over && !gameOverNotified) {
      gameOverNotified = true;
      dismissRoomControlsSoon();
    } else if (!view.game_over) {
      gameOverNotified = false;
    }
  }

  // The shared shell re-opens Room Controls when a game ends (a drawer on
  // mobile that marks the game panel inert, a popover on desktop that covers
  // it). The end panel lives in the game panel, so fold Room Controls back
  // while the result still has to be confirmed.
  function dismissRoomControlsSoon() {
    const token = ++drawerDismissToken;
    [0, 150, 400, 800, 1400, 2000].forEach((delay) => {
      setTimeout(() => {
        if (token !== drawerDismissToken || !view || !view.game_over) return;
        const drawerOpen = document.body.classList.contains("room-controls-drawer-open");
        const popoverOpen = document.body.classList.contains("room-controls-desktop-popover");
        if (!drawerOpen && !popoverOpen) return;
        const button = document.querySelector(drawerOpen ? "#roomControlsCollapseBtn" : "#roomControlsToggleBtn");
        if (button && typeof button.click === "function") button.click();
      }, delay);
    });
  }

  function syncRoom(room) {
    const inGame = !!room && room.game_type === GAME_ID && room.status !== "lobby" && activeRoom === room.room_id;
    if (!inGame) resetState();
    activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
  }

  function init() {
    const panel = byId("Panel");
    if (!panel) return;

    if (typeof window.obgCreateHelp === "function") help = window.obgCreateHelp(HELP);
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        title: { zh: "提示", en: "Hint" },
        render: hintHtml,
      });
    }
    if (typeof window.obgCreateExplain === "function") {
      explain = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-oni-explain",
        button: byId("ExplainBtn"),
        explanations: EXPLANATIONS,
      });
    }

    panel.addEventListener("click", (event) => {
      const node = event.target.closest("[data-oni-card], [data-oni-x], [data-oni-pass], [data-oni-action]");
      if (!node || !panel.contains(node)) return;
      if (node.dataset.oniCard) {
        selectCard(node.dataset.oniCard);
      } else if (node.dataset.oniPass) {
        const action = myPasses().find((item) => item.card === node.dataset.oniPass);
        if (action) send(action);
      } else if (node.dataset.oniAction) {
        handleEndAction(node.dataset.oniAction);
      } else if (node.dataset.oniX !== undefined) {
        clickCell(Number(node.dataset.oniX), Number(node.dataset.oniY));
      }
    });

    document.addEventListener("obg:help-lang", () => {
      if (view) render();
    });

    const hintBtn = byId("HintBtn");
    const helpBtn = byId("HelpBtn");
    const explainBtn = byId("ExplainBtn");
    if (hintBtn) hintBtn.addEventListener("click", () => hintWidget && hintWidget.open());
    if (helpBtn) helpBtn.addEventListener("click", () => help && help.open());
    if (explainBtn) explainBtn.addEventListener("click", () => explain && explain.toggle());

    window.renderOnitamaGameState = renderState;
    window.showOnitamaHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      if (!visible) resetState();
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };

    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", () => {
        if (busy) {
          busy = false;
          clearTimeout(busyTimer);
          render();
        }
      });
    }
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
