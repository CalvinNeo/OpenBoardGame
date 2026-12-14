// 熵增猫 / Entropy Cats — browser client.
// Help & Explain follow designs/task40.md via the shared widgets.
// Rules and card data provenance: designs/task216.md

const ecPanel = document.getElementById("entropyCatsPanel");
const ecHeader = document.getElementById("entropyCatsHeaderActions");
const ecHintButton = document.getElementById("entropyCatsHintBtn");
const ecHelpButton = document.getElementById("entropyCatsHelpBtn");
const ecExplainButton = document.getElementById("entropyCatsExplainBtn");

const EC_HELP_CONFIG = {
  gameId: "entropy_cats",
  title: { zh: "熵增猫", en: "Entropy Cats" },
  basic: {
    win: {
      zh: "第一个打完手里全部目标牌(🎯)的玩家立刻获胜，其余玩家各再走一个补偿回合。某一堆小猫牌(🐱)被摸空时游戏立刻结束，这时手里剩余目标牌(🎯)上猫的总数最少的人获胜。",
      en: "The first player to play every goal card (🎯) wins on the spot and everyone else gets one last compensation turn. The game also ends the moment a kitten pile (🐱) runs out, and then the player whose remaining goal cards (🎯) show the fewest cats wins."
    },
    turn: {
      zh: "轮到你时先投骰子，把小猫牌(🐱)补进储备，然后可以按任意顺序摆放小猫牌(🐱)、摆放目标牌(🎯)、更换一次目标牌(🎯)、打出一张道具牌(🃏)，最后结束回合。",
      en: "On your turn you first roll the dice to refill your reserve with kitten cards (🐱). Then, in any order, you may lay kitten cards (🐱), lay goal cards (🎯), swap a goal card (🎯) once, and play one item card (🃏), before ending the turn."
    },
    key: {
      zh: "目标牌(🎯)必须盖住两格带猫的格子，这两格上猫的总数和花色都要和牌面一致，而且第一张目标牌(🎯)定下的轴向之后不能改变。",
      en: "A goal card (🎯) must cover two cells that both show cats, and the total number and colours of those cats must match the card. The axis set by the first goal card (🎯) can never change."
    }
  },
  sections: [
    {
      id: "setup",
      label: { zh: "开局", en: "Setup" },
      html: {
        zh: "<p>场上中央先放一张翻开的小猫牌(🐱)，颜色由骰子决定。目标牌(🎯)按牌上的猫数分成四猫、三猫、二猫三堆，正面朝上摆放。</p>"
          + "<p>2 到 3 人局每人拿 2 张四猫、2 张三猫、3 张二猫。4 人局每人拿 2 张四猫、2 张三猫、2 张二猫，起始玩家多拿 1 张二猫。</p>"
          + "<p>道具模式下每人开局再拿 2 张道具牌(🃏)。</p>",
        en: "<p>One face up kitten card (🐱) starts in the middle of the table, and its colour comes from a die roll. Goal cards (🎯) are split by cat count into four-cat, three-cat and two-cat piles, all face up.</p>"
          + "<p>With 2 or 3 players everyone takes 2 four-cat, 2 three-cat and 3 two-cat cards. With 4 players everyone takes 2 four-cat, 2 three-cat and 2 two-cat cards, and the start player takes one extra two-cat card.</p>"
          + "<p>In item mode everyone also starts with 2 item cards (🃏).</p>"
      }
    },
    {
      id: "turn",
      label: { zh: "回合流程", en: "Your turn" },
      html: {
        zh: "<p><strong>准备流程。</strong>你有几个空的储备格就投几颗骰子，骰子总数不会超过手里的目标牌(🎯)数量，也不会超过 3 颗，全局第一个回合只能投 1 颗。每颗骰子对应一堆颜色，从那堆里摸一张小猫牌(🐱)放进储备。</p>"
          + "<p>投完之后如果储备里凑齐 3 张同色小猫牌(🐱)，就触发一次同色三连奖励。道具模式奖励一张道具牌(🃏)，无道具模式奖励一张任意颜色的小猫牌(🐱)。</p>"
          + "<p><strong>行动流程。</strong>四种行动顺序不限，也不是必须做。摆放小猫牌(🐱)可以放任意多张，更换目标牌(🎯)每回合一次，打出道具牌(🃏)每回合一次。</p>"
          + "<p><strong>结束流程。</strong>如果场上的脚印(🐾)超过 2 个，你必须投骰子拿小猫牌(🐱)把多出来的脚印(🐾)盖到只剩 2 个。</p>",
        en: "<p><strong>Preparation.</strong> Roll one die for every empty reserve slot, never more than the number of goal cards (🎯) in your hand and never more than three, and the very first turn of the game rolls only one die. Each die points at a colour pile, and you take one kitten card (🐱) from it.</p>"
          + "<p>If your reserve then holds 3 kitten cards (🐱) of one colour you trigger a same-colour triple. Item mode rewards an item card (🃏), and no-item mode rewards a kitten card (🐱) of any colour.</p>"
          + "<p><strong>Actions.</strong> The four actions can be taken in any order and none is compulsory. You may lay any number of kitten cards (🐱), swap a goal card (🎯) once, and play one item card (🃏) once.</p>"
          + "<p><strong>End of turn.</strong> If more than 2 paw prints (🐾) are on the table you must roll dice and cover the extras with kitten cards (🐱) until only 2 remain.</p>"
      }
    },
    {
      id: "goal",
      label: { zh: "目标牌三原则", en: "The three rules" },
      html: {
        zh: "<p><strong>场无脚印。</strong>场上还有脚印(🐾)时不能放目标牌(🎯)，必须先用小猫牌(🐱)把脚印(🐾)盖住。</p>"
          + "<p><strong>顺应方向。</strong>箭头（↑、→、↓、←）只标记目标牌(🎯)原本的朝向，牌仍可旋转。第一张目标牌(🎯)实际落下的轴向决定全场横放还是竖放。之后按同一轴向放，猫(🐱)和脚印(🐾)哪边朝前都可以。双向放置变体下横竖都行。</p>"
          + "<p><strong>同数同色。</strong>目标牌(🎯)盖住的两格都必须有猫，这两格牌面上猫的总数和花色必须和目标牌(🎯)上的图案完全一致。</p>"
          + "<p>小猫牌(🐱)只能放在已有猫的上下左右相邻格，可以盖住脚印(🐾)，但不能盖住猫。目标牌(🎯)可以叠在已有的目标牌(🎯)上，只要那两格仍然符合要求。</p>",
        en: "<p><strong>No paw prints.</strong> You cannot lay a goal card (🎯) while a paw print (🐾) is still on the table, so cover it with a kitten card (🐱) first.</p>"
          + "<p><strong>Follow the direction.</strong> The arrow (↑, →, ↓ or ←) shows the printed orientation. You can still rotate any goal card (🎯). The first placement sets the table axis. Later cards follow that axis with the cat (🐱) half or the paw-print (🐾) half at either end. The two-axis variant allows both horizontal and vertical placements.</p>"
          + "<p><strong>Same count, same colour.</strong> Both covered cells must show cats, and the total count and colours of those cats must match the pattern printed on the goal card (🎯).</p>"
          + "<p>A kitten card (🐱) may only go on an empty cell next to a cat, and it may cover a paw print (🐾) but never a cat. A goal card (🎯) may stack on an existing goal card (🎯) as long as the two cells still qualify.</p>"
      }
    },
    {
      id: "items",
      label: { zh: "道具牌", en: "Item cards" },
      html: {
        zh: "<p>道具牌(🃏)分五类。回合生效卡只能在自己的回合用，即时生效卡任何时候都能用，延时生效卡抽到就立刻发动，回合放置卡相当于一张小猫牌(🐱)，回合覆盖卡用来盖住场上的格子。</p>"
          + "<p>每张道具牌(🃏)的具体效果写在牌面上，鼠标悬停或点一下就能看到。墨菲的猫砂盆可以抵消别人对你使用的下一张道具牌(🃏)。</p>"
          + "<p>特斯拉的项圈只能在别人的回合打出目标牌(🎯)。若这张牌首次触发补偿轮，正在行动的玩家先完成当前回合，稍后仍有完整的补偿回合。使用伽利略的逗猫盘或阿基米德的撬棍时，先选玩家，再从背面朝上的牌里盲选。</p>"
          + "<p>讲解者本人更推荐无道具玩法，所以开局配置里可以关掉道具牌(🃏)。</p>",
        en: "<p>Item cards (🃏) come in five kinds. Turn-effect cards only work on your own turn, instant cards work at any time, delayed cards fire the moment you draw them, turn-placement cards behave like a kitten card (🐱), and turn-cover cards cover a cell on the table.</p>"
          + "<p>Each item card (🃏) carries its own effect text, which appears on hover or on a tap. Murphy's litter box cancels the next item card (🃏) another player uses against you.</p>"
          + "<p>Tesla's collar only plays a goal card (🎯) during another player's turn. If it starts the compensation round, the active player finishes the current turn and still gets a full compensation turn later. For Galileo's disc or Archimedes' crowbar, choose a player and then a face-down card.</p>"
          + "<p>The reviewer who taught the game prefers the no-item variant, so the room configuration can switch item cards (🃏) off.</p>"
      }
    },
    {
      id: "online",
      label: { zh: "线上操作", en: "Playing online" },
      html: {
        zh: "<p>轮到你在准备流程时，按面板上的 Roll dice 投骰子。行动时先点手牌，再点棋盘上的亮格，确认后才会真正落子。</p>"
          + "<p>点目标牌(🎯)时手牌下方会出现更换选项。点道具牌(🃏)时手牌下方会列出它的目标。点面板空白处可以取消选择。</p>"
          + "<p>放目标牌(🎯)时先选相邻两格。棋盘下方的两张效果图分别显示猫(🐱)和脚印(🐾)对调后的样子。点一张图预览棋盘，再按 Confirm 落子。若有多组相邻格可选，先点另一个亮格来确定是哪一对。棋盘太大时可按 Fit 看全图，按 Origin 看原尺寸。</p>"
          + "<p>结束流程可盖任何脚印(🐾)，不受相邻猫的限制。只盖到剩下 2 个脚印(🐾)，然后按 End turn。</p>"
          + "<p>每个回合结束都会暂停并结算，所有人按下 Continue 之后才轮到下一位。分出胜负后按 Play again 再来一局。</p>"
          + "<p>按 Explain 之后再点任意控件可以查看它的说明，Explain 模式下不会执行任何游戏操作，再按一次 Explain 或按 Esc 退出。</p>",
        en: "<p>In the preparation step press Roll dice on the panel. During actions pick a hand card first, then a highlighted cell on the board. Only Confirm commits the move.</p>"
          + "<p>Selecting a goal card (🎯) shows the swap choices under your hand, and selecting an item card (🃏) lists its targets there. Tapping empty panel space clears the selection.</p>"
          + "<p>For a goal card (🎯), choose a pair of neighbouring cells. The two pictures beneath the board show the cats (🐱) and paw prints (🐾) swapping ends. Pick a picture to preview the board and press Confirm to place it. If several pairs share a cell, tap its highlighted neighbour first. On a large board, use Fit for the whole layout or Origin for full-size cells.</p>"
          + "<p>During cleanup you can cover any paw print (🐾), even without an adjacent cat. Stop at two paw prints (🐾), then press End turn.</p>"
          + "<p>Every turn ends with a settlement pause, and play only moves on once everybody has pressed Continue. After a result, Play again starts a fresh game.</p>"
          + "<p>Press Explain and then any control to read its description. Explain never performs a game action, and a second press or Esc leaves the mode.</p>"
      }
    }
  ]
};

const EC_EXPLAIN = {
  mode: {
    zh: "本局玩法。道具模式使用道具牌(🃏)，无道具模式的三连奖励改为一张任意颜色的小猫牌(🐱)，1v1 对战模式不用道具并且储备上限是 4 张。",
    en: "The mode in play. Item mode uses item cards (🃏), no-item mode turns the triple reward into a kitten card (🐱) of any colour, and duel mode drops items and raises the reserve cap to 4."
  },
  direction: {
    zh: "全场方向，也就是目标牌(🎯)的摆放轴向。第一张目标牌(🎯)放下去时定下：定成上下就只能竖着放，定成左右就只能横着放，同一个轴上朝哪一边都可以。",
    en: "The table direction, which is the axis goal cards (🎯) must lie along. The first goal card (🎯) fixes it: up or down means vertical only, left or right means horizontal only, and either facing along that axis is fine."
  },
  turn: {
    zh: "当前的回合编号和玩家。即时生效道具牌(🃏)可以在别人的回合使用。",
    en: "The turn number and active player. Instant item cards (🃏) can also be used on someone else's turn."
  },
  paws: {
    zh: "场上脚印(🐾)的数量和上限。放目标牌(🎯)之前必须把脚印(🐾)全部盖住，回合结束时不能留下超过上限的脚印(🐾)。",
    en: "How many paw prints (🐾) are on the table and how many may stay. Every paw print (🐾) must be covered before a goal card (🎯) goes down, and a turn may not end with more than the limit."
  },
  banner: {
    zh: "这里显示当前阶段、回合结算或等待状态。投骰、结束回合或继续的按钮在状态栏右侧。",
    en: "This shows the current phase, turn summary or waiting state. Roll dice, End turn or Continue appears beside the turn status."
  },
  roll: {
    zh: "投骰补充储备小猫(🐱)。没有可投的骰子时，Skip roll 直接进入行动阶段。",
    en: "Roll to refill your reserve kittens (🐱). If there are no dice to roll, Skip roll starts your action phase."
  },
  bonus: {
    zh: "无道具模式投骰后凑成同色三连，可以选一张橘猫(🐱)或黑猫(🐈‍⬛)放入储备。",
    en: "In a game without items, a three-of-a-kind roll lets you choose one orange (🐱) or black (🐈‍⬛) kitten for your reserve."
  },
  board: {
    zh: "小猫宇宙，也就是所有牌叠放的地方。每个格子显示最上面那张牌的内容。",
    en: "The cat universe, where every card stacks. Each cell shows whatever the top card of that stack displays."
  },
  cells: {
    zh: "亮格是合法落点。放目标牌(🎯)时先选相邻两格，再点下方的效果图预览，确认后才真正落子。",
    en: "Highlights mark legal targets. For a goal card (🎯), choose neighbouring cells and pick a picture below to preview the result. The move only happens on confirmation."
  },
  cell: {
    zh: "一个格子。猫格显示猫的颜色和数量，脚印格(🐾)必须先被小猫牌(🐱)盖住，猫窝格(🏠)是下一名玩家必须先放小猫的位置。",
    en: "One cell. A cat cell shows the colours and count of its cats, a paw print cell (🐾) must be covered by a kitten card (🐱) first, and a nest cell (🏠) is where the next player must place a kitten first."
  },
  zoom: {
    zh: "棋盘放不下时可以缩放。Fit 缩到能看全棋盘，Origin 恢复原尺寸。原尺寸太宽时可以横向滑动棋盘。",
    en: "Zoom when the board does not fit. Fit shows the whole board, and Origin restores the original cell size. Scroll sideways within the board if it is too wide."
  },
  goals: {
    zh: "你手里的目标牌(🎯)。箭头（↑、→、↓、←）是牌面原朝向，落子时仍可旋转。",
    en: "Your goal cards (🎯). The arrows (↑, →, ↓ or ←) show their printed orientations. You can still rotate the cards when placing them."
  },
  goal_card: {
    zh: "一张可旋转的目标牌(🎯)，箭头是原牌面方向。覆盖的两格必须凑出牌上的猫色与数量，落下后其中一格会留下脚印(🐾)。",
    en: "A goal card (🎯) you can rotate. The arrow shows its printed orientation. The two covered cells must match its cats in colour and count. One cell becomes paw prints (🐾)."
  },
  placement: {
    zh: "这张图按棋盘方向显示落子结果。蓝框标出先选的格子，猫(🐱)和脚印(🐾)是落下后各格会显示的内容。",
    en: "The picture follows the board's orientation. The blue outline marks the first square you picked. The cats (🐱) and paw prints (🐾) show what will be left in each cell."
  },
  reserve: {
    zh: "储备小猫牌(🐱)通常有 3 个补牌位，对战模式有 4 个。准备流程按空位投骰，手里剩余目标牌、骰子上限和法拉第的猫笼都可能限制补牌数量。",
    en: "Your reserve for kitten cards (🐱) has three slots, or four in duel mode. Preparation rolls for empty slots, limited by your remaining goals, the dice cap and Faraday's Cage."
  },
  kitten_card: {
    zh: "一张储备里的小猫牌(🐱)。选中后点棋盘上亮起来的格子把它放下去。",
    en: "One kitten card (🐱) in your reserve. Select it and then tap a highlighted cell to lay it."
  },
  items: {
    zh: "你手里的道具牌(🃏)。每回合只能打出一张，即时生效卡可以在别人的回合使用。",
    en: "The item cards (🃏) in your hand. You may play one per turn, and instant cards also work during another player's turn."
  },
  players: {
    zh: "每位玩家的简表显示目标牌(🎯)的张数和剩余猫数、储备小猫(🐱)、道具牌(🃏)张数和护盾(🛡️)。结算时的勾表示已确认。",
    en: "Each player summary shows goal cards (🎯), remaining cats, reserve kittens (🐱), items (🃏) and shields (🛡️). A check at a pause marks a confirmed player."
  },
  player: {
    zh: "一位玩家。蓝色边框表示现在轮到他行动。",
    en: "One player. A blue border marks whoever is acting right now."
  },
  piles: {
    zh: "场上的牌堆。三堆目标牌(🎯)按猫数分成四猫、三猫、二猫，只露出最上面一张。另外两堆是小猫牌(🐱)，按颜色分开。",
    en: "The piles on the table. Three goal piles (🎯) split by cat count into four, three and two, each showing only its top card, plus two kitten piles (🐱) split by colour."
  },
  pile: {
    zh: "一个牌堆，显示最上面那张牌和剩下的张数。某一堆小猫牌(🐱)被摸空时游戏立刻结束。",
    en: "One pile, showing its top card and how many cards remain. The game ends the moment a kitten pile (🐱) is empty."
  },
  pick: {
    zh: "当前选中的牌和它的可选项。点面板空白处可以取消选择。",
    en: "The card you selected and its choices. Tapping empty panel space clears the selection."
  },
  log: {
    zh: "行动日志，记录发牌、投骰子、落子、更换目标牌(🎯)、道具牌(🃏)和胜负。",
    en: "The action log, recording the deal, dice rolls, placements, goal card (🎯) swaps, item cards (🃏) and the result."
  },
  result: {
    zh: "最终排名。打完所有目标牌(🎯)的人按完成顺序排在前面，其余人按剩余目标牌(🎯)上猫的总数从少到多排。",
    en: "The final ranking. Players who played out every goal card (🎯) come first in the order they finished, and the rest follow by the fewest cats left on their goal cards (🎯)."
  }
};

const EC_CAT_EMOJI = { orange: "🐱", black: "🐈‍⬛" };
const EC_DIR_GLYPH = ["↑", "→", "↓", "←"];
const EC_PAW_HTML = '<span class="ec-paw">🐾</span>';
const EC_BOARD_ORIGIN = 48;
const EC_KIND_WORD = {
  turn_effect: { zh: "回合生效卡", en: "Turn effect" },
  instant: { zh: "即时生效卡", en: "Instant" },
  delayed: { zh: "延时生效卡", en: "Delayed" },
  turn_place: { zh: "回合放置卡", en: "Turn placement" },
  turn_cover: { zh: "回合覆盖卡", en: "Turn cover" }
};
const EC_MODE_WORD = {
  standard: { zh: "道具模式", en: "Item mode" },
  no_items: { zh: "无道具", en: "No items" },
  duel: { zh: "1v1 对战", en: "Duel" }
};
const EC_PLAYER_DOTS = ["#1b6ef3", "#d9480f", "#2f9e44", "#9c36b5"];

let ecView = null;
let ecPicked = null;
let ecPickState = {};
let ecTarget = null;
let ecPending = false;
let ecPendingTimer = null;
let ecSignature = null;
let ecHelpWidget = null;
let ecExplainWidget = null;
let ecExplainPress = false;
let ecGrid = { cols: 1, rows: 1 };
let ecBoardZoom = null;
let ecBoardSize = EC_BOARD_ORIGIN;
let ecBoardFit = EC_BOARD_ORIGIN;
let ecTipTimer = null;
let ecBound = false;

function ecEsc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function ecKey(x, y) {
  return x + "," + y;
}

function ecTipAttrs(text) {
  const label = ecEsc(text);
  return ' title="' + label + '" data-ec-tip="' + label + '"';
}

function ecHideTip() {
  window.clearTimeout(ecTipTimer);
  const tip = document.getElementById("ecTooltip");
  if (tip) tip.hidden = true;
}

function ecShowTip(target) {
  const tip = document.getElementById("ecTooltip");
  if (!tip) return;
  ecHideTip();
  tip.textContent = target.dataset.ecTip;
  tip.hidden = false;
  const anchor = target.getBoundingClientRect();
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const left = Math.max(8, Math.min(anchor.left + (anchor.width - width) / 2, window.innerWidth - width - 8));
  const top = anchor.top >= height + 8 ? anchor.top - height - 6 : anchor.bottom + 6;
  tip.style.left = left + "px";
  tip.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + "px";
  ecTipTimer = window.setTimeout(ecHideTip, 3000);
}

function ecCatSummary(cats) {
  return ["orange", "black"].map((color) => {
    const count = cats.filter((cat) => cat === color).length;
    return count ? (color === "orange" ? "橘猫" : "黑猫") + " ×" + count : "";
  }).filter(Boolean).join(" · ");
}

function ecCatChip(color) {
  const cls = color === "black" ? "ec-cat-k" : "ec-cat-o";
  return '<span class="ec-cat ' + cls + '">' + EC_CAT_EMOJI[color] + "</span>";
}

function ecCatsHtml(cats) {
  if (!cats || !cats.length) return "";
  return '<span class="ec-cats">' + cats.map(ecCatChip).join("") + "</span>";
}

function ecLegal(type) {
  return !!(ecView && ecView.legal_actions && ecView.legal_actions.indexOf(type) >= 0);
}

function ecIsMyTurn() {
  return !!(ecView && ecView.current_player && ecView.current_player === ecView.you);
}

function ecSend(action) {
  if (ecPending) return;
  ecPending = true;
  window.clearTimeout(ecPendingTimer);
  ecPendingTimer = window.setTimeout(() => {
    ecPending = false;
    ecRender();
  }, 8000);
  if (typeof sendAction === "function") sendAction(action);
  ecPicked = null;
  ecPickState = {};
  ecTarget = null;
  ecRender();
}

function ecClearPick() {
  ecPicked = null;
  ecPickState = {};
  ecTarget = null;
}

function ecGoalCardHtml(card, options) {
  const info = ecView.catalog.goals[card];
  if (!info) return "";
  const direction = EC_DIR_GLYPH[info.dir];
  const label = "目标牌：" + ecCatSummary(info.cats) + " · 牌面 " + direction + "（可旋转）";
  const classes = ["ec-card"];
  if (options.on) classes.push("ec-card-on");
  if (options.off) classes.push("ec-card-off");
  const tag = options.preview ? "span" : "button";
  const attribute = options.give ? "data-ec-tmine" : "data-ec-goal";
  const attrs = options.preview ? "" : ' type="button" ' + attribute + '="' + ecEsc(card) + '" aria-label="'
    + ecEsc(label) + '" aria-pressed="' + !!options.on + '"' + (options.off ? " disabled" : "");
  return "<" + tag + ' class="' + classes.join(" ") + '"' + attrs + ecTipAttrs(label)
    + ' data-ec-explain="goal_card">'
    + '<span class="ec-half" aria-hidden="true">' + ecCatsHtml(info.cats) + "</span>"
    + '<span class="ec-half ec-half-paw" aria-hidden="true"><span class="ec-dir">' + direction + "</span>" + EC_PAW_HTML + "</span>"
    + "</" + tag + ">";
}

function ecKittenHtml(card, options) {
  const color = card.split("-")[1];
  const cls = color === "black" ? "ec-cat-k" : "ec-cat-o";
  const classes = ["ec-kitten", cls];
  if (options.on) classes.push("ec-card-on");
  const label = "小猫牌：" + ecCatSummary([color]);
  return '<button type="button" class="' + classes.join(" ") + '" data-ec-kitten="' + ecEsc(card) + '"'
    + ' data-ec-explain="kitten_card" aria-label="' + ecEsc(label) + '" aria-pressed="' + !!options.on + '"'
    + ecTipAttrs(label) + (options.off ? " disabled" : "") + ">"
    + EC_CAT_EMOJI[color] + "</button>";
}

function ecItemHtml(card, options) {
  const info = ecView.catalog.items[card];
  if (!info) return "";
  const classes = ["ec-item"];
  if (options.on) classes.push("ec-card-on");
  const kind = EC_KIND_WORD[info.kind] || { zh: info.kind, en: info.kind };
  const explanation = "item_card:" + card;
  EC_EXPLAIN[explanation] = { zh: kind.zh + " · " + info.text_zh, en: kind.en + " · " + info.text_en };
  const tag = options.off ? "span" : "button";
  const attrs = options.off ? ' role="button" aria-disabled="true"' : ' type="button" aria-pressed="' + !!options.on + '"';
  return "<" + tag + ' class="' + classes.join(" ") + '" data-ec-item="' + ecEsc(card) + '"'
    + ' data-ec-explain="' + ecEsc(explanation) + '"' + attrs + ecTipAttrs(kind.zh + " · " + info.text_zh) + ">"
    + '<span class="ec-item-name">' + ecEsc(info.name_zh) + "</span>"
    + "</" + tag + ">";
}

function ecTargetMap() {
  const map = {};
  if (!ecView) return map;
  const addPlacement = (entry, kind) => {
    entry.cells.forEach((cell) => {
      const key = ecKey(cell[0], cell[1]);
      if (!map[key]) map[key] = { kind, cell, entries: [] };
      map[key].entries.push(entry);
    });
  };
  if (ecLegal("cover_paw") && ecPicked?.kind !== "item") {
    (ecView.legal_cover_cells || []).forEach((cell) => {
      map[ecKey(cell[0], cell[1])] = { kind: "cover", cell };
    });
    return map;
  }
  if (!ecPicked) return map;
  if (ecPicked.kind === "kitten" && ecLegal("place_kitten")) {
    (ecView.legal_kitten_cells || []).forEach((cell) => {
      map[ecKey(cell[0], cell[1])] = { kind: "kitten", cell };
    });
  } else if (ecPicked.kind === "goal") {
    (ecView.legal_goal_placements || []).forEach((entry) => {
      if (entry.card !== ecPicked.card) return;
      addPlacement(entry, "goal");
    });
  } else if (ecPicked.kind === "item") {
    const targets = (ecView.legal_items || []).find((entry) => entry.card === ecPicked.card)?.targets;
    const cells = targets?.cells_by_color ? targets.cells_by_color[ecPickState.color] : targets?.cells;
    if (cells) {
      cells.forEach((cell) => {
        map[ecKey(cell[0], cell[1])] = { kind: "item", cell };
      });
    }
    const goals = targets?.goals;
    if (goals) {
      goals.forEach((entry) => {
        addPlacement(entry, "item-goal");
      });
    }
  }
  return map;
}

function ecPlacementNeighbor(entry, key) {
  return entry.cells.map((cell) => ecKey(...cell)).find((cellKey) => cellKey !== key);
}

function ecPickBoardTarget(key, target) {
  if (!target.entries) {
    ecTarget = { kind: target.kind, key, cell: target.cell };
    return;
  }
  const anchor = ecTarget?.kind === target.kind ? ecTarget : null;
  if (anchor && !anchor.entries && anchor.neighbors.includes(key)) {
    const entries = anchor.options.filter((entry) => ecPlacementNeighbor(entry, anchor.key) === key);
    ecTarget = { ...anchor, entries, entry: entries.length === 1 ? entries[0] : null };
    return;
  }
  const effects = new Map();
  target.entries.forEach((entry) => {
    const effect = entry.cells.map((cell) => ecKey(...cell)).join(":");
    if (!effects.has(effect)) effects.set(effect, entry);
  });
  const options = Array.from(effects.values());
  const neighbors = Array.from(new Set(options.map((entry) => ecPlacementNeighbor(entry, key))));
  const entries = neighbors.length === 1 ? options : null;
  ecTarget = { kind: target.kind, key, neighbors, options, entries, entry: entries?.length === 1 ? entries[0] : null };
}

function ecRenderBoard() {
  const host = document.getElementById("ecBoard");
  if (!host || !ecView) return;
  const targets = ecTargetMap();
  const goalTarget = ecTarget?.neighbors ? ecTarget : null;
  const previewCells = new Map(goalTarget?.entry?.cells.map((cell, index) => [ecKey(...cell), index]));
  const previewCats = goalTarget?.entry ? ecView.catalog.goals[goalTarget.entry.card].cats : null;
  const pairedCells = new Set(goalTarget?.entries?.[0].cells.map((cell) => ecKey(...cell)));
  const cells = {};
  (ecView.board || []).forEach((entry) => {
    cells[ecKey(entry.x, entry.y)] = entry;
  });
  Object.keys(targets).forEach((key) => {
    if (!cells[key]) cells[key] = { x: Number(key.split(",")[0]), y: Number(key.split(",")[1]), kind: "empty", cats: [], stack: 0 };
  });
  const keys = Object.keys(cells);
  if (!keys.length) {
    host.innerHTML = "";
    ecGrid = { cols: 1, rows: 1 };
    return;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  keys.forEach((key) => {
    const parts = key.split(",");
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  });
  const cols = maxX - minX + 1;
  const rows = maxY - minY + 1;
  ecGrid = { cols, rows };
  host.style.gridTemplateColumns = "repeat(" + cols + ", var(--ec-cell))";
  let html = "";
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const key = ecKey(x, y);
      const cell = cells[key];
      const target = !goalTarget || (!goalTarget.entries && goalTarget.neighbors.includes(key)) ? targets[key] : null;
      if (!cell) {
        html += '<span class="ec-cell"></span>';
        continue;
      }
      const classes = ["ec-cell"];
      let inner = "";
      let label = "空格";
      if (cell.kind === "cat") {
        classes.push("ec-cell-cat");
        inner = ecCatsHtml(cell.cats);
        label = ecCatSummary(cell.cats);
      } else if (cell.kind === "paw") {
        classes.push("ec-cell-paw");
        inner = EC_PAW_HTML;
        label = "脚印";
      } else if (cell.kind === "nest") {
        classes.push("ec-cell-nest");
        inner = '<span class="ec-nest">🏠</span>';
        label = "猫窝";
      }
      if (target) {
        classes.push(target.kind === "goal" || target.kind === "item-goal" ? "ec-cell-pair" : "ec-cell-target");
      }
      if (ecTarget?.key === key) classes.push("ec-cell-picked");
      if (previewCells.has(key)) {
        const isCat = previewCells.get(key) === 0;
        classes.push("ec-cell-preview", isCat ? "ec-preview-cats" : "ec-preview-paws");
        inner = isCat ? ecCatsHtml(previewCats) : EC_PAW_HTML;
        label = "预览：" + (isCat ? ecCatSummary(previewCats) : "脚印");
      } else if (pairedCells.has(key)) {
        classes.push("ec-cell-pair-selected");
      }
      const description = key + " · " + label + (cell.stack > 1 ? " · 叠放 " + cell.stack + " 层" : "");
      const tag = target ? "button" : "span";
      const attrs = target
        ? ' type="button" data-ec-cell="' + key + '" aria-label="' + ecEsc(description) + '"'
        : "";
      html += "<" + tag + ' class="' + classes.join(" ") + '"' + attrs + ecTipAttrs(description)
        + ' data-ec-explain="cell">' + inner + "</" + tag + ">";
    }
  }
  host.innerHTML = html;
  ecFitBoard();
}

function ecFitBoard() {
  const viewport = document.getElementById("ecBoardViewport");
  const controls = document.getElementById("ecZoom");
  if (!viewport?.clientWidth || !controls || !ecPanel) return;
  const gap = (cell) => Math.min(2, cell / 13);
  const fit = (space, count) => {
    const fullGap = (space - (count - 1) * 2) / count;
    return fullGap >= 26 ? fullGap : space / (count + (count - 1) / 13);
  };
  const width = viewport.clientWidth - 8;
  const height = Math.max(180, Math.min(420, window.innerHeight * 0.48));
  ecBoardFit = Math.max(4, Math.floor(Math.min(EC_BOARD_ORIGIN, fit(width, ecGrid.cols), fit(height, ecGrid.rows))));
  ecBoardSize = Math.max(ecBoardFit, ecBoardZoom ?? ecBoardFit);
  ecPanel.style.setProperty("--ec-cell", ecBoardSize + "px");
  const scrolls = ecBoardSize * ecGrid.cols + gap(ecBoardSize) * (ecGrid.cols - 1) > width;
  viewport.classList.toggle("ec-board-scroll", scrolls);
  viewport.classList.toggle("ec-board-compact", ecBoardSize < 26);
  if (scrolls) viewport.tabIndex = 0;
  else viewport.removeAttribute("tabindex");
  controls.hidden = ecBoardFit === EC_BOARD_ORIGIN && ecBoardSize === EC_BOARD_ORIGIN;
  controls.querySelector('[data-ec-zoom="out"]').disabled = ecBoardSize <= ecBoardFit;
  controls.querySelector('[data-ec-zoom="in"]').disabled = ecBoardSize >= 64;
}

function ecZoomBoard(mode) {
  if (mode === "fit") ecBoardZoom = null;
  else if (mode === "origin") ecBoardZoom = EC_BOARD_ORIGIN;
  else if (mode === "in") ecBoardZoom = Math.min(64, Math.ceil(ecBoardSize * 1.5));
  else if (mode === "out") ecBoardZoom = Math.max(ecBoardFit, Math.floor(ecBoardSize / 1.5));
  ecFitBoard();
}

function ecRenderHand() {
  const goalsHost = document.getElementById("ecGoals");
  const reserveHost = document.getElementById("ecReserve");
  const itemsHost = document.getElementById("ecItems");
  const goalsCount = document.getElementById("ecGoalsCount");
  const reserveCount = document.getElementById("ecReserveCount");
  if (!goalsHost || !ecView) return;
  const me = ecMe();
  document.getElementById("ecHand").hidden = !me;
  if (!me) return;
  const goals = me.goals || [];
  const reserve = me.reserve || [];
  const items = me.items || [];
  const cap = ecView.reserve_cap;
  const enabledGoals = new Set([...(ecView.legal_goal_placements || []), ...(ecView.legal_swaps || [])].map((entry) => entry.card));
  const enabledItems = new Set((ecView.legal_items || []).map((entry) => entry.card));
  goalsHost.innerHTML = goals.map((card) => ecGoalCardHtml(card, {
    on: ecPicked && ecPicked.kind === "goal" && ecPicked.card === card,
    off: !enabledGoals.has(card),
  })).join("");
  let reserveHtml = reserve.map((card) => ecKittenHtml(card, {
    on: ecPicked && ecPicked.kind === "kitten" && ecPicked.card === card,
    off: !ecLegal("place_kitten"),
  })).join("");
  for (let slot = reserve.length; slot < cap; slot += 1) {
    reserveHtml += '<span class="ec-slot" aria-hidden="true"></span>';
  }
  reserveHost.innerHTML = reserveHtml;
  itemsHost.innerHTML = items.map((card) => ecItemHtml(card, {
    on: ecPicked && ecPicked.kind === "item" && ecPicked.card === card,
    off: !enabledItems.has(card),
  })).join("");
  document.getElementById("ecItemsBox").hidden = !items.length;
  goalsCount.textContent = goals.length + " · " + me.goal_cats + " 🐱";
  reserveCount.textContent = reserve.length + "/" + cap;
  const reserveNote = document.getElementById("ecReserveNote");
  const dice = ecView.dice_breakdown;
  const draw = ecView.turn_flags?.reserve_draw;
  let note = "";
  if (ecLegal("roll") && dice && dice.count < dice.slots) {
    note = "空 " + dice.slots + " 格，补 " + dice.count + " 张：" + ecDiceReasons("zh").join(" · ");
  } else if (draw?.player === ecView.you) {
    const label = { roll: "本次补牌", take_bonus: "三连奖励", skinner_bowl: "猫碗补牌", hawking_hole: "老鼠洞重抽" }[draw.source];
    if (draw.requested) note = label + " " + draw.drawn + "/" + draw.requested + " 张";
    if (draw.drawn < draw.requested && ecView.deck_out) {
      note += "（牌堆已摸空）";
    } else if (draw.dice && draw.dice.count < draw.dice.slots) {
      note = (note || "本次没有补牌") + " · " + ecDiceReasons("zh", draw.dice).join(" · ");
    }
  }
  reserveNote.textContent = note;
  reserveNote.hidden = !note;
  ecRenderPick();
}

function ecRenderPick() {
  const host = document.getElementById("ecPick");
  if (!host) return;
  if (!ecPicked || !ecView || ecTarget?.neighbors) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  host.hidden = false;
  let title = "";
  let text = "";
  let hint = "";
  let buttons = "";
  if (ecPicked.kind === "goal") {
    const info = ecView.catalog.goals[ecPicked.card];
    title = "目标牌 · " + ecCatSummary(info.cats);
    const canPlace = (ecView.legal_goal_placements || []).some((entry) => entry.card === ecPicked.card);
    hint = canPlace ? "点亮格选落点，可旋转放置。" : "这张牌暂时无法摆放。";
    (ecView.legal_swaps || []).forEach((entry) => {
      if (entry.card !== ecPicked.card) return;
      const label = entry.mode === "same" ? "换同级" : "换低一级 ×2";
      buttons += '<button type="button" class="ec-btn" data-ec-swap="' + entry.mode + '">' + label + "</button>";
    });
  } else if (ecPicked.kind === "kitten") {
    title = "小猫牌 · " + ecCatSummary([ecPicked.card.split("-")[1]]);
    hint = "点亮格以摆放。";
  } else {
    const info = ecView.catalog.items[ecPicked.card];
    const option = (ecView.legal_items || []).find((entry) => entry.card === ecPicked.card);
    title = info.name_zh + " · " + (EC_KIND_WORD[info.kind] || { zh: info.kind }).zh;
    text = info.text_zh;
    const targets = (option && option.targets) || {};
    const colors = Object.keys(targets.cells_by_color || {});
    if (targets.cells || colors.length) hint = colors.length && !ecPickState.color ? "先选颜色，再选棋盘格。" : "点棋盘上亮起来的格子。";
    else if (targets.goals) hint = "点棋盘上亮起来的两格。";
    if (targets.players) {
      buttons += targets.players.map((pid) => {
        const row = (ecView.players || []).find((entry) => entry.player_id === pid);
        const name = row?.is_you ? "You" : (row ? row.name : pid);
        const on = ecPickState.player === pid;
        return '<button type="button" class="ec-btn ec-choice-name' + (on ? " ec-btn-primary" : "") + '" data-ec-tplayer="'
          + ecEsc(pid) + '">' + ecEsc(name) + "</button>";
      }).join("");
    }
    if (targets.mine) {
      buttons += '<span class="ec-pick-hint">交出：</span>' + targets.mine.map((card) => {
        return ecGoalCardHtml(card, { give: true, on: ecPickState.own === card });
      }).join("");
    }
    if (targets.cards) {
      const cards = targets.cards[ecPickState.player] || [];
      hint = ecPickState.player ? "选择一张背面朝上的牌。" : "先选择一名玩家，再盲选一张牌。";
      buttons += cards.map((card, index) => {
        const on = ecPickState.take === card;
        return '<button type="button" class="ec-btn' + (on ? " ec-btn-primary" : "") + '" data-ec-ttake="'
          + ecEsc(card) + '">🂠 Card ' + (index + 1) + "</button>";
      }).join("");
    }
    if (colors.length) {
      buttons += colors.map((color) => {
        const on = ecPickState.color === color;
        return '<button type="button" class="ec-btn' + (on ? " ec-btn-primary" : "") + '" data-ec-tcolor="'
          + color + '">' + (color === "black" ? "黑猫" : "橘猫") + "</button>";
      }).join("");
    }
    const needsPlayer = !!targets.players;
    const needsMine = !!targets.mine;
    const needsTake = !!targets.cards;
    const ready = !!option && (!needsPlayer || ecPickState.player)
      && (!needsMine || ecPickState.own)
      && (!needsTake || ecPickState.take)
      && !targets.cells && !colors.length && !targets.goals;
    if (ready) {
      buttons += '<button type="button" class="ec-btn ec-btn-primary" data-ec-playitem="1">Play</button>';
    }
  }
  buttons += '<button type="button" class="ec-btn" data-ec-cancel="1">Cancel</button>';
  host.innerHTML = '<div class="ec-pick-title" data-ec-explain="pick">' + ecEsc(title) + "</div>"
    + (text ? '<div class="ec-pick-text">' + ecEsc(text) + "</div>" : "")
    + (hint ? '<div class="ec-pick-hint">' + ecEsc(hint) + "</div>" : "")
    + '<div class="ec-btn-row">' + buttons + "</div>";
}

function ecRenderPlayers() {
  const host = document.getElementById("ecPlayers");
  if (!host || !ecView) return;
  const option = ecPicked && ecPicked.kind === "item"
    ? (ecView.legal_items || []).find((entry) => entry.card === ecPicked.card)
    : null;
  const pickable = option && option.targets && option.targets.players;
  host.style.setProperty("--ec-player-count", ecView.players.length);
  host.innerHTML = (ecView.players || []).map((entry, index) => {
    const classes = ["ec-player"];
    if (entry.is_current) classes.push("ec-player-current");
    const dot = EC_PLAYER_DOTS[index % EC_PLAYER_DOTS.length];
    const reserve = (entry.reserve || []).map((card) => card.split("-")[1]);
    const reserveIcons = ["orange", "black"].map((color) => {
      const qty = reserve.filter((kitten) => kitten === color).length;
      return qty ? '<span class="ec-seat-kitten ec-cat-' + (color === "orange" ? "o" : "k") + '">'
        + EC_CAT_EMOJI[color] + qty + "</span>" : "";
    }).join("");
    const confirmed = (ecView.stage === "result" || ecView.stage === "game_over") && entry.ready;
    const description = entry.name + " · " + entry.goal_count + " 张目标牌，剩 " + entry.goal_cats + " 只猫"
      + (reserve.length ? " · 储备：" + ecCatSummary(reserve) : " · 储备为空") + " · 道具 " + entry.item_count + " 张"
      + (entry.shield ? " · 护盾 " + entry.shield : "") + (entry.finished ? " · 已打完目标牌" : "")
      + (confirmed ? " · 已确认" : "");
    const selectable = pickable && pickable.includes(entry.player_id);
    const tag = selectable ? "button" : "div";
    const attrs = selectable
      ? ' type="button" data-ec-tplayer="' + ecEsc(entry.player_id) + '" aria-pressed="' + (ecPickState.player === entry.player_id) + '"'
      : "";
    return "<" + tag + ' class="' + classes.join(" ") + '" data-ec-explain="player"' + attrs + ecTipAttrs(description) + ">"
      + '<span class="ec-player-name"><span class="ec-player-dot" style="background:' + dot + '"></span>'
      + '<span class="ec-turn-name">' + ecEsc(entry.name) + '</span>'
      + (entry.is_you ? '<span class="ec-you">You</span>' : "") + "</span>"
      + '<span class="ec-player-stat"><span>🎯' + entry.goal_count + " · " + entry.goal_cats + "🐱</span>"
      + (entry.item_count ? "<span>🃏" + entry.item_count + "</span>" : "")
      + (entry.shield ? "<span>🛡️" + entry.shield + "</span>" : "")
      + (confirmed || entry.finished ? "<span>✓</span>" : "") + reserveIcons + "</span>"
      + "</" + tag + ">";
  }).join("");
}

function ecRenderPiles() {
  const host = document.getElementById("ecPiles");
  if (!host || !ecView) return;
  let html = "";
  ["4", "3", "2"].forEach((level) => {
    const pile = ecView.goal_piles[level];
    const top = pile.top;
    html += '<div class="ec-pile" data-ec-explain="pile">'
      + '<span class="ec-pile-count">' + level + "猫 ×" + pile.count + "</span>"
      + (top ? ecGoalCardHtml(top, { preview: true }) : "")
      + "</div>";
  });
  ["orange", "black"].forEach((color) => {
    const pile = ecView.kitten_piles[color];
    const label = (color === "black" ? "黑猫" : "橘猫") + "牌堆：" + pile.count + " 张";
    html += '<div class="ec-pile" data-ec-explain="pile"' + ecTipAttrs(label) + ">"
      + EC_CAT_EMOJI[color] + " ×" + pile.count + "</div>";
  });
  if (ecView.mode === "standard") {
    html += '<div class="ec-pile" data-ec-explain="pile"' + ecTipAttrs("道具牌堆：" + ecView.item_pile_count + " 张")
      + ">🃏 ×" + ecView.item_pile_count + "</div>";
  }
  host.innerHTML = html;
}

function ecResultHtml() {
  const rows = (ecView.ranking || []).map((pid, index) => {
    const entry = (ecView.players || []).find((item) => item.player_id === pid);
    if (!entry) return "";
    const classes = ["ec-result-row"];
    if (index === 0) classes.push("ec-result-win");
    const detail = entry.finished
      ? "打完所有目标牌"
      : "剩 " + entry.goal_count + " 张 · " + entry.goal_cats + " 只猫";
    return '<div class="' + classes.join(" ") + '" data-ec-explain="result">'
      + "<span>" + (index + 1) + ".</span>"
      + '<span class="ec-result-name">' + ecEsc(entry.name) + "</span>"
      + '<span class="ec-player-stat">' + detail + "</span>"
      + "</div>";
  }).join("");
  return '<div class="ec-result">' + rows + "</div>";
}

/* Why this turn rolls that many dice, one clause per reason, in the given language. */
function ecDiceReasons(language, info = ecView.dice_breakdown) {
  const en = language === "en";
  if (!info) return [];
  if (info.slots === 0) {
    return [en ? "Your reserve is full." : "储备已满"];
  }
  const reasons = [];
  if (info.goal_cap < info.slots && info.goal_cap <= info.die_cap) {
    reasons.push(en ? "You only hold " + info.goal_cap + (info.goal_cap === 1 ? " goal card." : " goal cards.") : "手里只剩 " + info.goal_cap + " 张目标牌");
  }
  if (info.die_cap < info.slots && info.die_cap <= info.goal_cap) {
    reasons.push(info.first_turn
      ? (en ? "The first turn rolls at most one die." : "全局首回合最多投 1 颗骰子")
      : (en ? "You can roll at most " + info.die_cap + " dice." : "最多投 " + info.die_cap + " 颗骰子"));
  }
  const lost = info.before_penalty - info.count;
  if (lost > 0) {
    reasons.push(en ? "Faraday's Cage takes " + lost + (lost === 1 ? " die." : " dice.") : "被法拉第的猫笼扣掉 " + lost + " 颗骰子");
  }
  return reasons.length ? reasons : [en ? "It refills your empty reserve slots." : "按储备空位补小猫牌。"];
}

const EC_PAW_OFFSET = { 0: [0, 1], 1: [-1, 0], 2: [0, -1], 3: [1, 0] };

function ecMe() {
  return (ecView.players || []).find((entry) => entry.player_id === ecView.you) || null;
}

function ecFaceMap() {
  const map = {};
  (ecView.board || []).forEach((entry) => {
    map[ecKey(entry.x, entry.y)] = entry;
  });
  return map;
}

function ecCatsAt(map, key) {
  const entry = map[key];
  if (!entry || entry.kind !== "cat") return null;
  return entry.cats || [];
}

function ecGoalDirs() {
  if (ecView.bidirectional || ecView.direction == null) return [0, 1, 2, 3];
  const axis = ecView.direction % 2;
  return [axis, axis + 2];
}

function ecGoalFits(map, info, dir, ax, ay) {
  const off = EC_PAW_OFFSET[dir];
  const first = ecCatsAt(map, ecKey(ax, ay));
  const second = ecCatsAt(map, ecKey(ax + off[0], ay + off[1]));
  if (!first || !second) return false;
  const total = first.concat(second).slice().sort();
  const want = info.cats.slice().sort();
  return total.length === want.length && total.every((color, index) => color === want[index]);
}

function ecPawCount(map) {
  return Object.keys(map).filter((key) => map[key].kind === "paw").length;
}

/* Every reserve card and cell that would immediately unlock a goal card. */
function ecEnablingPlacements() {
  const me = ecMe();
  if (!me) return [];
  const base = ecFaceMap();
  const goals = me.goals || [];
  const reserve = me.reserve || [];
  const found = [];
  (ecView.legal_kitten_cells || []).forEach((cell) => {
    const key = ecKey(cell[0], cell[1]);
    reserve.forEach((card) => {
      const next = Object.assign({}, base);
      next[key] = { x: cell[0], y: cell[1], kind: "cat", cats: [card.split("-")[1]] };
      if (!(ecView.turn_flags || {}).no_paw_rule && ecPawCount(next) > 0) return;
      goals.forEach((goalId) => {
        const info = ecView.catalog.goals[goalId];
        ecGoalDirs().forEach((dir) => {
          const anchors = [
            [cell[0], cell[1]],
            [cell[0] + 1, cell[1]],
            [cell[0] - 1, cell[1]],
            [cell[0], cell[1] + 1],
            [cell[0], cell[1] - 1],
          ];
          for (const anchor of anchors) {
            if (ecGoalFits(next, info, dir, anchor[0], anchor[1])) {
              found.push({ card, cell, goalId, dir });
              return;
            }
          }
        });
      });
    });
  });
  return found;
}

/* At most three short facts that change the decision, in the given language. */
function ecSituation(language) {
  const en = language === "en";
  const me = ecMe();
  const bits = [ecView.bidirectional ? (en ? "Either axis" : "横竖皆可") : ecView.direction === null || ecView.direction === undefined
    ? (en ? "No axis yet" : "方向未定")
    : (ecView.direction % 2 === 0 ? (en ? "Vertical only" : "全场竖放") : (en ? "Horizontal only" : "全场横放"))];
  bits.push((en ? "Paw prints " : "场上脚印 ") + (ecView.paw_count || 0) + "/" + ecView.paw_limit);
  const others = (ecView.players || []).filter((entry) => entry.player_id !== ecView.you && !entry.finished);
  const leader = others.length && me ? others.reduce((a, b) => (a.goal_count <= b.goal_count ? a : b)) : null;
  if (leader && leader.goal_count < me.goal_count) {
    bits.push(en ? leader.name + " leads with " + leader.goal_count + (leader.goal_count === 1 ? " goal card" : " goal cards") + " left" : leader.name + " 领先，只剩 " + leader.goal_count + " 张");
  } else if (me) {
    bits.push((en ? "You hold " : "你还有 ") + (me.goals || []).length + (en ? ((me.goals || []).length === 1 ? " goal card" : " goal cards") : " 张目标牌"));
  }
  return bits.join(" · ");
}

/* Ordered best first. Each entry is one short sentence saying what to do and at most
   one short sentence saying why, in the given language. */
function ecBuildHints(language) {
  const en = language === "en";
  const hints = [];
  if (!ecView) return hints;
  const me = ecMe();
  const stage = ecView.stage;
  const flags = ecView.turn_flags || {};
  const itemHints = (ecView.legal_items || []).map((entry) => {
    const info = ecView.catalog.items[entry.card];
    return { what: (en ? "Play " : "打出 ") + (en ? info.name_en : info.name_zh), why: en ? info.text_en : info.text_zh, how: "" };
  });

  if (stage === "game_over") {
    hints.push({
      what: en ? "The game is over." : "本局已结束。",
      why: ecLegal("play_again")
        ? (en ? "Play again reshuffles with the same seats and mode." : "按 Play again 用同样的座位和玩法重新开局。")
        : (en ? "Wait for the others to confirm." : "等其他人确认再来一局。"),
      how: "",
    });
    return hints;
  }
  if (stage === "result") {
    hints.push({
      what: ecLegal("continue") ? (en ? "Press Continue." : "按 Continue 继续。") : (en ? "Wait for the others to confirm." : "等其他人确认。"),
      why: en ? "The next turn starts after everyone confirms." : "所有人确认后才轮到下一位。",
      how: "",
    });
    return hints;
  }
  if (!ecIsMyTurn()) {
    const current = (ecView.players || []).find((entry) => entry.player_id === ecView.current_player);
    hints.push({
      what: en ? "Wait for " + (current ? current.name : "the others") + "." : "等 " + (current ? current.name : "其他玩家") + " 行动。",
      why: itemHints.length
        ? (en ? "You can still play an instant item." : "现在也可以用即时道具。")
        : (en ? "Nothing to do until your turn." : "轮到你之前没有可做的事。"),
      how: "",
    });
    return hints.concat(itemHints);
  }
  if (stage === "prep") {
    if (ecLegal("take_bonus")) {
      return [{
        what: en ? "Take the same-colour triple bonus." : "在状态栏领取同色三连奖励。",
        why: en ? "Your reserve holds three kittens of one colour." : "储备里有三张同色小猫。",
        how: "",
      }].concat(itemHints);
    }
    hints.push({
      what: ecView.dice_count
        ? (en ? "Roll " + ecView.dice_count + (ecView.dice_count === 1 ? " die." : " dice.") : "按 Roll dice 投 " + ecView.dice_count + " 颗骰子。")
        : (en ? "Press Skip roll." : "按 Skip roll 跳过投骰。"),
      why: ecDiceReasons(language)[0] || (en ? "It refills your empty reserve slots." : "按储备空位补小猫牌。"),
      how: "",
    });
    return hints.concat(itemHints);
  }
  if (stage === "cleanup") {
    if (ecLegal("end_turn")) {
      return [{
        what: en ? "Press End turn." : "按 End turn 结束回合。",
        why: en ? "The paw prints are within the limit." : "脚印已降到上限内。",
        how: "",
      }].concat(itemHints);
    }
    hints.push({
      what: en ? "Cover the extra paw prints, then press Confirm." : "点亮起来的脚印格盖掉多余脚印，再按 Confirm。",
      why: en ? "A turn cannot end with more than " + ecView.paw_limit + " paw prints." : "回合结束时脚印不能超过 " + ecView.paw_limit + " 个。",
      how: "",
    });
    return hints.concat(itemHints);
  }

  const placements = ecView.legal_goal_placements || [];
  const reserve = (me && me.reserve) || [];
  const legalCells = ecView.legal_kitten_cells || [];

  if (ecView.nest?.player === ecView.you && ecLegal("place_kitten") && !ecLegal("end_turn")) {
    hints.push({
      what: en ? "Place a kitten card on " + ecView.nest.cell + " first." : "先在 " + ecView.nest.cell + " 放一张小猫牌。",
      why: en ? "The nest forces you to place there." : "猫窝要求你先放在这里。",
      how: "",
    });
  }

  if (placements.length) {
    const byCard = {};
    placements.forEach((entry) => {
      (byCard[entry.card] = byCard[entry.card] || []).push(entry);
    });
    Object.keys(byCard).forEach((card) => {
      const info = ecView.catalog.goals[card];
      hints.push({
        what: en ? "Play the " + info.level + "-cat goal card on the two highlighted cells." : "打出 " + info.level + " 猫目标牌，盖住亮起来的两格。",
        why: en ? "Goal cards are the only way to win." : "目标牌是唯一能推进胜利的方式。",
        how: "",
      });
    });
  }

  const enabling = ecEnablingPlacements();
  const seen = {};
  enabling.forEach((entry) => {
    const info = ecView.catalog.goals[entry.goalId];
    const id = entry.card + "@" + entry.cell.join(",") + ">" + entry.goalId;
    if (seen[id]) return;
    seen[id] = true;
    const black = entry.card.split("-")[1] === "black";
    hints.push({
      what: en
        ? "Put the " + (black ? "black" : "orange") + " kitten on " + entry.cell.join(",") + "."
        : "把" + (black ? "黑猫" : "橘猫") + "放到 " + entry.cell.join(",") + "。",
      why: en ? "It completes the " + info.level + "-cat goal card." : "放下去就能凑出 " + info.level + " 猫目标牌。",
      how: "",
    });
  });

  const pawCount = ecView.paw_count || 0;
  if (pawCount > 0 && !placements.length && !flags.no_paw_rule && reserve.length) {
    const pawTargets = legalCells.filter((cell) => {
      const entry = (ecView.board || []).find((item) => item.x === cell[0] && item.y === cell[1]);
      return entry && entry.kind === "paw";
    });
    hints.push({
      what: pawTargets.length
        ? (en ? "Cover a paw print with a kitten card." : "用小猫牌盖住亮起来的脚印格。")
        : (en ? "You cannot cover the paw prints this turn." : "这一回合盖不了脚印。"),
      why: en ? "No goal card can go down while paw prints remain." : "场上有脚印时不能放目标牌。",
      how: "",
    });
  }

  if (reserve.length && legalCells.length && !enabling.length) {
    hints.push({
      what: en ? "Lay your reserve kitten cards on the highlighted cells." : "把储备里的小猫牌放到亮起来的格子。",
      why: en ? "Cards left in reserve mean fewer dice next turn." : "储备里留牌会让下回合少投骰子。",
      how: "",
    });
  }

  const swaps = ecView.legal_swaps || [];
  if (swaps.length && !placements.length) {
    const option = swaps[0];
    hints.push({
      what: en
        ? "Swap a goal card (" + (option.mode === "same" ? "same level" : "two cards one level lower") + ")."
        : "更换目标牌（" + (option.mode === "same" ? "同级换同级" : "降一级换两张") + "）。",
      why: en ? "Your goal cards cannot be built yet." : "手里的目标牌现在凑不出来。",
      how: "",
    });
  }

  hints.push(...itemHints);

  if (ecLegal("end_turn")) {
    hints.push({
      what: en ? "Press End turn." : "按 End turn 结束回合。",
      why: reserve.length
        ? (en ? "Reserve cards left mean fewer dice next turn." : "储备里还留着牌，下回合能投的骰子更少。")
        : (en ? "Nothing better is left." : "没有更好的行动了。"),
      how: "",
    });
  }
  return hints;
}

/* Shared Hint dialog (designs/task226.md): the game only supplies the body. */
const ecHintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
  gameId: "entropy_cats",
  button: ecHintButton,
  onOpen: () => { ecExplainWidget?.exit(); ecHelpWidget?.close(); },
  render: (language) => {
    if (!ecView) return "";
    const hints = ecBuildHints(language).slice(0, 7);
    return '<div class="ec-hint-situation">' + ecEsc(ecSituation(language)) + "</div>"
      + hints.map((hint, index) => '<div class="ec-hint-item' + (index === 0 ? " ec-hint-top" : "") + '">'
        + '<span class="ec-hint-rank">' + (index + 1) + "</span>"
        + '<span class="ec-hint-text">'
        + '<span class="ec-hint-what">' + ecEsc(hint.what) + "</span>"
        + (hint.why ? '<span class="ec-hint-why">' + ecEsc(hint.why) + "</span>" : "")
        + (hint.how ? '<span class="ec-hint-how">' + ecEsc(hint.how) + "</span>" : "")
        + "</span></div>").join("");
  },
}) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

function ecRenderBanner() {
  const host = document.getElementById("ecBanner");
  const actions = document.getElementById("ecTurnActions");
  const results = document.getElementById("ecResults");
  if (!host || !ecView) return;
  let text = "";
  let buttons = "";
  if (ecView.stage === "game_over") {
    text = ecView.deck_out ? (ecView.deck_out === "black" ? "黑猫" : "橘猫") + "牌堆已摸空。" : "最终排名";
    if (ecLegal("play_again")) {
      buttons = '<button type="button" class="ec-btn ec-btn-primary" data-ec-again="1" data-ec-explain="result">Play again</button>';
    }
  } else if (ecView.stage === "result") {
    const last = ecView.last_result || {};
    const summary = [];
    if (last.rolled?.length) summary.push("🎲 " + last.rolled.map((color) => EC_CAT_EMOJI[color]).join(""));
    if (last.placed_kittens) summary.push("小猫 " + last.placed_kittens);
    if (last.placed_goals?.length) summary.push("目标牌落子 " + last.placed_goals.length);
    if (last.swapped) summary.push("已换牌");
    if (ecLegal("continue")) {
      buttons = '<button type="button" class="ec-btn ec-btn-primary" data-ec-continue="1" data-ec-explain="banner">Continue</button>';
    } else {
      summary.push("等待其他玩家确认");
    }
    text = summary.join(" · ");
  } else if (ecView.stage === "prep") {
    if (ecView.turn_flags?.bonus_pending) {
      text = ecIsMyTurn() ? "同色三连：任选一张小猫。" : "等待玩家领取同色三连奖励。";
      if (ecLegal("take_bonus")) {
        buttons = '<button type="button" class="ec-btn ec-btn-primary" data-ec-bonus="orange" data-ec-explain="bonus">🐱 橘猫</button>'
          + '<button type="button" class="ec-btn ec-btn-primary" data-ec-bonus="black" data-ec-explain="bonus">🐈‍⬛ 黑猫</button>';
      }
    } else {
      text = ecIsMyTurn() ? (ecView.dice_count ? "投 " + ecView.dice_count + " 颗骰子补储备。" : "无需投骰，可直接行动。") : "等待投骰补储备。";
      if (ecLegal("roll")) {
        buttons = '<button type="button" class="ec-btn ec-btn-primary" data-ec-roll="1" data-ec-explain="roll" title="'
          + ecEsc(ecDiceReasons("zh").join(" · ")) + '">' + (ecView.dice_count ? "Roll dice" : "Skip roll") + "</button>";
      }
    }
  } else if (ecView.stage === "cleanup") {
    text = ecIsMyTurn()
      ? (ecLegal("cover_paw") ? "点亮格投骰，盖到只剩 " + ecView.paw_limit + " 个脚印。" : "脚印已处理完毕。")
      : "等待清理多余脚印。";
  } else {
    text = ecIsMyTurn()
      ? (ecPicked ? "" : "选一张手牌开始行动。")
      : (ecLegal("play_item") ? "可以使用即时道具。" : "等待行动。");
  }
  if (ecLegal("end_turn")) {
    buttons = '<button type="button" class="ec-btn" data-ec-end="1" data-ec-explain="banner">End turn</button>';
  }
  if (ecView.final_round && ecView.stage !== "game_over") {
    text += (text ? " · " : "") + "待补偿 " + (ecView.final_pending || []).length + " 位";
  }
  if (ecView.turn_flags?.item_message) {
    text += (text ? " · " : "") + ecView.turn_flags.item_message;
  }
  host.hidden = !text;
  if (host.textContent !== text) host.textContent = text;
  actions.hidden = !buttons;
  actions.innerHTML = buttons;
  results.hidden = ecView.stage !== "game_over";
  results.innerHTML = results.hidden ? "" : ecResultHtml();
}

function ecRenderStatus() {
  const mode = document.getElementById("ecMode");
  const direction = document.getElementById("ecDirection");
  const turn = document.getElementById("ecTurn");
  const paws = document.getElementById("ecPaws");
  if (!mode || !ecView) return;
  const modeWord = EC_MODE_WORD[ecView.mode] || { zh: ecView.mode, en: ecView.mode };
  mode.textContent = modeWord.zh;
  direction.textContent = ecView.bidirectional
    ? "双向"
    : ecView.direction === null || ecView.direction === undefined
      ? "方向未定"
      : (ecView.direction % 2 === 0 ? "↕ 纵向" : "↔ 横向");
  direction.title = "目标牌：" + direction.textContent;
  direction.dataset.ecTip = direction.title;
  const playerId = ecView.current_player || (ecView.stage === "result" ? ecView.last_result?.player : null);
  const seat = ecView.players.findIndex((entry) => entry.player_id === playerId);
  const current = ecView.players[seat];
  const turnLabel = ecView.stage === "game_over" ? "游戏结束" : "第 " + ecView.turn + " 回合";
  const name = current ? (current.is_you && ecView.stage !== "result" ? "You" : current.name) : "";
  turn.innerHTML = (current ? '<span class="ec-player-dot" style="background:' + EC_PLAYER_DOTS[seat] + '"></span>' : "")
    + '<span class="ec-turn-name">' + ecEsc(turnLabel + (name ? " · " + name : "")) + "</span>";
  turn.title = turnLabel + (current ? " · " + current.name : "");
  turn.dataset.ecTip = turn.title;
  paws.textContent = "🐾 " + ecView.paw_count + "/" + ecView.paw_limit;
  paws.title = "脚印 " + ecView.paw_count + " 个，回合结束上限 " + ecView.paw_limit + " 个";
  paws.dataset.ecTip = paws.title;
  paws.classList.toggle("ec-chip-over", ecView.paw_count > ecView.paw_limit);
  const note = document.getElementById("ecBoardNote");
  if (note) {
    const flags = ecView.turn_flags || {};
    const bits = [];
    if (flags.no_paw_rule) bits.push("本回合不用盖脚印");
    if (flags.four_cat_empty) bits.push("四猫牌格视为空位");
    if (ecView.nest) {
      const mustCover = ecLegal("place_kitten") && ecView.nest.player === ecView.you && !ecLegal("end_turn");
      bits.push(mustCover ? "先盖猫窝 " + ecView.nest.cell : "猫窝 " + ecView.nest.cell);
    }
    note.textContent = bits.join(" · ");
    note.hidden = !bits.length;
  }
}

function ecRenderLog() {
  const host = document.getElementById("ecLog");
  if (!host || !ecView) return;
  host.innerHTML = (ecView.log || []).slice(-40).reverse()
    .map((line) => "<div>" + ecEsc(line) + "</div>").join("");
}

function ecPlacementOptionHtml(entry, index) {
  const catsFirst = entry.dir === 0 || entry.dir === 3;
  const vertical = entry.dir % 2 === 0;
  const catPosition = vertical ? (catsFirst ? "上" : "下") : (catsFirst ? "左" : "右");
  const pawPosition = vertical ? (catsFirst ? "下" : "上") : (catsFirst ? "右" : "左");
  const info = ecView.catalog.goals[entry.card];
  const chosen = entry === ecTarget.entry;
  const firstCell = (cell) => ecKey(...cell) === ecTarget.key ? " ec-placement-origin" : "";
  const cats = '<span class="ec-placement-tile ec-preview-cats' + firstCell(entry.cells[0]) + '">' + ecCatsHtml(info.cats) + "</span>";
  const paws = '<span class="ec-placement-tile ec-preview-paws' + firstCell(entry.cells[1]) + '">' + EC_PAW_HTML + "</span>";
  const label = "猫在" + catPosition + "，脚印在" + pawPosition;
  return '<button type="button" class="ec-placement-option" data-ec-placement="' + index
    + '" data-ec-explain="placement" aria-pressed="' + chosen + '" aria-label="' + ecEsc(label) + '">'
    + '<span class="ec-placement-diagram' + (vertical ? " ec-placement-vertical" : "") + '" aria-hidden="true">'
    + (catsFirst ? cats + paws : paws + cats) + "</span></button>";
}

function ecRenderPlacementPanel() {
  const panel = document.getElementById("ecPlacementPanel");
  if (!panel) return;
  panel.hidden = !ecTarget?.neighbors;
  if (panel.hidden) {
    panel.innerHTML = "";
    return;
  }
  const choices = ecTarget.entries?.map(ecPlacementOptionHtml).join("") || "";
  const text = ecTarget.entries ? "选一张效果图" : "再点一个亮格，选定这两格";
  panel.innerHTML = '<div class="ec-placement-options">'
    + '<span class="ec-placement-instruction" role="status">' + text + "</span>" + choices + "</div>"
    + '<div class="ec-btn-row">'
    + (choices ? '<button type="button" class="ec-btn ec-btn-primary" data-ec-confirm="1"' + (ecTarget.entry ? "" : " disabled") + '>Confirm</button>' : "")
    + '<button type="button" class="ec-btn" data-ec-cancel="1">Cancel</button></div>';
}

function ecRenderBoardMask() {
  const mask = document.getElementById("ecBoardMask");
  const panel = document.getElementById("ecBoardMaskPanel");
  if (!mask || !panel) return;
  if (!ecTarget || ecTarget.neighbors) {
    mask.hidden = true;
    panel.innerHTML = "";
    return;
  }
  mask.hidden = false;
  let text = "";
  if (ecTarget.kind === "kitten") {
    const color = ecPicked.card.split("-")[1];
    text = "把" + (color === "black" ? "黑猫" : "橘猫") + "放到 " + ecTarget.key + "？";
  } else if (ecTarget.kind === "cover") {
    text = "投一颗骰子，拿一张小猫牌盖住 " + ecTarget.key + " 的脚印？";
  } else if (ecTarget.kind === "item") {
    const info = ecView.catalog.items[ecPicked.card];
    text = ecPickState.color
      ? "把 " + ecTarget.key + " 改为" + (ecPickState.color === "black" ? "黑猫" : "橘猫") + "？"
      : "对 " + ecTarget.key + " 使用" + info.name_zh + "？";
  }
  panel.innerHTML = '<div class="ec-mask-text">' + ecEsc(text) + "</div>"
    + '<div class="ec-btn-row">'
    + '<button type="button" class="ec-btn ec-btn-primary" data-ec-confirm="1">Confirm</button>'
    + '<button type="button" class="ec-btn" data-ec-cancel="1">Cancel</button>'
    + "</div>";
}

function ecRender() {
  if (!ecView) return;
  ecRenderStatus();
  ecRenderBanner();
  ecRenderBoard();
  ecRenderBoardMask();
  ecRenderPlacementPanel();
  ecRenderHand();
  ecRenderPlayers();
  ecRenderPiles();
  ecRenderLog();
  if (ecExplainWidget && typeof ecExplainWidget.refresh === "function") ecExplainWidget.refresh();
  ecHintWidget?.refresh();
}

function ecConfirmTarget() {
  if (!ecTarget || !ecView || (ecTarget.neighbors && !ecTarget.entry)) return;
  const turn = ecView.turn;
  if (ecTarget.kind === "kitten") {
    ecSend({ type: "place_kitten", turn, card: ecPicked.card, cell: ecTarget.cell });
  } else if (ecTarget.kind === "goal") {
    ecSend({
      type: "place_goal",
      turn,
      card: ecTarget.entry.card,
      cell: ecTarget.entry.cells[0],
      dir: ecTarget.entry.dir,
    });
  } else if (ecTarget.kind === "cover") {
    ecSend({ type: "cover_paw", turn, cell: ecTarget.cell });
  } else if (ecTarget.kind === "item") {
    const action = { type: "play_item", turn, card: ecPicked.card, target_cell: ecTarget.cell };
    if (ecPickState.color) action.color = ecPickState.color;
    ecSend(action);
  } else if (ecTarget.kind === "item-goal") {
    ecSend({
      type: "play_item",
      turn,
      card: ecPicked.card,
      target_card: ecTarget.entry.card,
      target_cell: ecTarget.entry.cells[0],
      dir: ecTarget.entry.dir,
    });
  }
}

function ecPlayItem() {
  if (!ecPicked || ecPicked.kind !== "item") return;
  const action = { type: "play_item", turn: ecView.turn, card: ecPicked.card };
  if (ecPickState.player) action.target_player = ecPickState.player;
  if (ecPickState.take) action.target_card = ecPickState.take;
  if (ecPickState.own) action.own_card = ecPickState.own;
  if (ecPickState.color) action.color = ecPickState.color;
  ecSend(action);
}

function ecBindPanel() {
  if (ecBound || !ecPanel) return;
  ecBound = true;
  document.addEventListener("pointerdown", () => {
    ecExplainPress = !!ecExplainWidget?.isActive();
  }, true);
  window.addEventListener("scroll", ecHideTip, { capture: true, passive: true });
  ecPanel.addEventListener("click", (event) => {
    if (ecExplainWidget?.isActive()) return;
    if (ecExplainPress) {
      ecExplainPress = false;
      return;
    }
    if (!ecView) return;
    const target = event.target;
    ecHideTip();
    const extra = target.closest("[data-ec-extra]");
    if (extra) {
      const content = document.getElementById(extra.dataset.ecExtra);
      content.hidden = !content.hidden;
      extra.setAttribute("aria-expanded", String(!content.hidden));
      return;
    }
    const zoom = target.closest("[data-ec-zoom]");
    if (zoom) {
      ecZoomBoard(zoom.dataset.ecZoom);
      return;
    }
    const placement = target.closest("[data-ec-placement]");
    if (placement && ecTarget?.entries) {
      ecTarget.entry = ecTarget.entries[Number(placement.getAttribute("data-ec-placement"))];
      ecRenderBoard();
      ecRenderPlacementPanel();
      document.querySelector('#ecPlacementPanel [aria-pressed="true"]')?.focus({ preventScroll: true });
      ecExplainWidget?.refresh();
      return;
    }
    if (target.closest("[data-ec-confirm]")) {
      ecConfirmTarget();
      return;
    }
    const cancel = target.closest("[data-ec-cancel]");
    if (cancel) {
      if (cancel.closest("#ecPlacementPanel")) ecTarget = null;
      else ecClearPick();
      ecRender();
      return;
    }
    if (target.closest("[data-ec-roll]")) {
      if (ecLegal("roll")) ecSend({ type: "roll", turn: ecView.turn });
      return;
    }
    const bonus = target.closest("[data-ec-bonus]");
    if (bonus) {
      if (ecLegal("take_bonus")) {
        ecSend({ type: "take_bonus", turn: ecView.turn, color: bonus.getAttribute("data-ec-bonus") });
      }
      return;
    }
    if (target.closest("[data-ec-end]")) {
      if (ecLegal("end_turn")) ecSend({ type: "end_turn", turn: ecView.turn });
      return;
    }
    if (target.closest("[data-ec-continue]")) {
      if (ecLegal("continue")) ecSend({ type: "continue", turn: ecView.turn });
      return;
    }
    if (target.closest("[data-ec-again]")) {
      if (ecLegal("play_again")) ecSend({ type: "play_again" });
      return;
    }
    const cell = target.closest("[data-ec-cell]");
    if (cell) {
      const key = cell.getAttribute("data-ec-cell");
      const map = ecTargetMap();
      const entry = map[key];
      if (!entry) return;
      ecPickBoardTarget(key, entry);
      ecRender();
      if (ecTarget.neighbors && event.detail === 0 && !event.pointerType) {
        const next = ecTarget.entries ? "[data-ec-placement]" : "#ecBoard [data-ec-cell]";
        ecPanel.querySelector(next)?.focus({ preventScroll: true });
      }
      return;
    }
    const goal = target.closest("[data-ec-goal]");
    if (goal && !goal.disabled) {
      const card = goal.getAttribute("data-ec-goal");
      ecPicked = ecPicked && ecPicked.kind === "goal" && ecPicked.card === card ? null : { kind: "goal", card };
      ecPickState = {};
      ecTarget = null;
      ecRender();
      return;
    }
    const kitten = target.closest("[data-ec-kitten]");
    if (kitten && !kitten.disabled) {
      const card = kitten.getAttribute("data-ec-kitten");
      ecPicked = ecPicked && ecPicked.kind === "kitten" && ecPicked.card === card ? null : { kind: "kitten", card };
      ecPickState = {};
      ecTarget = null;
      ecRender();
      return;
    }
    const item = target.closest("[data-ec-item]");
    if (item && item.getAttribute("aria-disabled") !== "true") {
      const card = item.getAttribute("data-ec-item");
      ecPicked = ecPicked && ecPicked.kind === "item" && ecPicked.card === card ? null : { kind: "item", card };
      ecPickState = {};
      ecTarget = null;
      ecRender();
      return;
    }
    const swap = target.closest("[data-ec-swap]");
    if (swap && ecPicked && ecPicked.kind === "goal") {
      ecSend({ type: "swap_goal", turn: ecView.turn, card: ecPicked.card, mode: swap.getAttribute("data-ec-swap") });
      return;
    }
    const tplayer = target.closest("[data-ec-tplayer]");
    if (tplayer && ecPicked && ecPicked.kind === "item") {
      ecPickState.player = tplayer.getAttribute("data-ec-tplayer");
      delete ecPickState.take;
      ecRender();
      return;
    }
    const tmine = target.closest("[data-ec-tmine]");
    if (tmine) {
      ecPickState.own = tmine.getAttribute("data-ec-tmine");
      ecRender();
      return;
    }
    const ttake = target.closest("[data-ec-ttake]");
    if (ttake) {
      ecPickState.take = ttake.getAttribute("data-ec-ttake");
      ecRender();
      return;
    }
    const tcolor = target.closest("[data-ec-tcolor]");
    if (tcolor) {
      ecPickState.color = tcolor.getAttribute("data-ec-tcolor");
      ecTarget = null;
      ecRender();
      return;
    }
    if (target.closest("[data-ec-playitem]")) {
      ecPlayItem();
      return;
    }
    const tooltipTarget = target.closest("[data-ec-tip]");
    const touch = event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents;
    if (touch && tooltipTarget && !tooltipTarget.closest("button")) {
      ecShowTip(tooltipTarget);
      return;
    }
    if (!target.closest(".ec-mask-panel, .ec-placement-panel, .ec-pick")) {
      if (ecPicked || ecTarget) {
        ecClearPick();
        ecRender();
      }
    }
  });
}

function ecClearState() {
  ecView = null;
  ecClearPick();
  ecPending = false;
  ecSignature = null;
  window.clearTimeout(ecPendingTimer);
  ecHideTip();
  ecBoardZoom = null;
  ecHintWidget?.close();
  ecHelpWidget?.close();
  ecExplainWidget?.exit();
  ecExplainPress = false;
  if (ecPanel) {
    ["ecMode", "ecDirection", "ecTurn", "ecPaws", "ecBanner", "ecTurnActions", "ecResults", "ecBoard", "ecGoals", "ecReserve", "ecItems", "ecPick", "ecPlayers", "ecPiles", "ecLog", "ecBoardMaskPanel", "ecPlacementPanel", "ecBoardNote", "ecGoalsCount", "ecReserveCount", "ecReserveNote"].forEach((id) => {
      document.getElementById(id)?.replaceChildren();
    });
    ecPanel.querySelectorAll("[data-ec-extra]").forEach((button) => {
      document.getElementById(button.dataset.ecExtra).hidden = true;
      button.setAttribute("aria-expanded", "false");
    });
    document.getElementById("ecBoardViewport")?.scrollTo(0, 0);
    const mask = document.getElementById("ecBoardMask");
    if (mask) mask.hidden = true;
    const placements = document.getElementById("ecPlacementPanel");
    if (placements) placements.hidden = true;
    const pick = document.getElementById("ecPick");
    if (pick) pick.hidden = true;
  }
}

window.renderEntropyCatsGameState = (data) => {
  const next = data?.view || data;
  if (!next?.players || next.game_id !== "entropy_cats") return;
  const signature = JSON.stringify([
    data?.room_id,
    data?.state_version,
    next,
  ]);
  if (signature !== ecSignature) {
    ecClearPick();
    ecPending = false;
    window.clearTimeout(ecPendingTimer);
  }
  ecSignature = signature;
  ecView = next;
  initEntropyCatsHelpExplain();
  ecBindPanel();
  ecRender();
};

window.showEntropyCatsHeaderActions = (visible) => {
  if (ecHeader) ecHeader.style.display = visible ? "flex" : "none";
  if (!visible) ecClearState();
};
window.clearEntropyCatsState = ecClearState;

function initEntropyCatsHelpExplain() {
  if (ecHelpWidget || typeof window.obgCreateHelp !== "function") return;
  ecHelpWidget = window.obgCreateHelp(EC_HELP_CONFIG);
  ecExplainWidget = window.obgCreateExplain({
    gameId: "entropy_cats",
    attribute: "data-ec-explain",
    explanations: EC_EXPLAIN,
    button: ecExplainButton,
    root: () => document.getElementById("entropyCatsPanel"),
    bypass: ["#entropyCatsHelpBtn", "#entropyCatsExplainBtn"]
  });
}

ecHintButton?.addEventListener("click", () => {
  ecHintWidget.open();
});
ecHelpButton?.addEventListener("click", () => {
  initEntropyCatsHelpExplain();
  ecHelpWidget?.open();
});
ecExplainButton?.addEventListener("click", () => {
  initEntropyCatsHelpExplain();
  ecExplainWidget?.toggle();
});

document.addEventListener("keydown", (event) => {
  if (!ecView || event.key !== "Escape") return;
  if (ecExplainWidget?.isActive() || document.querySelector("dialog[open]")) return;
  if (!ecPicked && !ecTarget) return;
  ecClearPick();
  ecRender();
}, true);

window.addEventListener("resize", () => {
  if (ecView) ecFitBoard();
});

document.fonts?.ready?.then(() => {
  if (ecView) ecFitBoard();
});

if (typeof ResizeObserver === "function" && ecPanel) {
  let lastWidth = 0;
  const observer = new ResizeObserver(() => {
    const width = ecPanel.clientWidth;
    if (!ecView || width === lastWidth) return;
    lastWidth = width;
    ecFitBoard();
  });
  observer.observe(ecPanel);
}

function connectEntropyCatsEvents() {
  if (typeof socket === "undefined") return;
  socket.on("system:error", () => {
    if (ecPending) {
      ecPending = false;
      window.clearTimeout(ecPendingTimer);
      ecRender();
    }
  });
  if (typeof currentRoomState !== "undefined" && currentRoomState) {
    window.renderEntropyCatsGameState(currentRoomState);
  }
}
if (document.readyState === "loading" || typeof socket === "undefined") {
  window.addEventListener("DOMContentLoaded", connectEntropyCatsEvents, { once: true });
} else {
  connectEntropyCatsEvents();
}
