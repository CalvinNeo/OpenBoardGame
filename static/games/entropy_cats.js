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
          + "<p><strong>顺应方向。</strong>每张目标牌(🎯)的角上有一个三角，指向牌上印着脚印(🐾)的那一半，三角朝上下就是竖牌、朝左右就是横牌。第一张目标牌(🎯)决定了全场的轴向，之后每张目标牌(🎯)都必须顺着这个轴放，同一个轴上朝哪一边都可以。</p>"
          + "<p><strong>同数同色。</strong>目标牌(🎯)盖住的两格都必须有猫，这两格牌面上猫的总数和花色必须和目标牌(🎯)上的图案完全一致。</p>"
          + "<p>小猫牌(🐱)只能放在已有猫的上下左右相邻格，可以盖住脚印(🐾)，但不能盖住猫。目标牌(🎯)可以叠在已有的目标牌(🎯)上，只要那两格仍然符合要求。</p>",
        en: "<p><strong>No paw prints.</strong> You cannot lay a goal card (🎯) while a paw print (🐾) is still on the table, so cover it with a kitten card (🐱) first.</p>"
          + "<p><strong>Follow the direction.</strong> Every goal card (🎯) carries a corner triangle that points at the half printed with paw prints (🐾), and an up or down triangle means a vertical card while a left or right triangle means a horizontal one. The first goal card (🎯) fixes the axis for the whole game and every later card must lie along it, facing either way.</p>"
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
          + "<p>特斯拉的项圈只能在别人的回合打出目标牌(🎯)。使用伽利略的逗猫盘或阿基米德的撬棍时，先选玩家，再从背面朝上的牌里盲选，不能提前查看对手的手牌。</p>"
          + "<p>讲解者本人更推荐无道具玩法，所以开局配置里可以关掉道具牌(🃏)。</p>",
        en: "<p>Item cards (🃏) come in five kinds. Turn-effect cards only work on your own turn, instant cards work at any time, delayed cards fire the moment you draw them, turn-placement cards behave like a kitten card (🐱), and turn-cover cards cover a cell on the table.</p>"
          + "<p>Each item card (🃏) carries its own effect text, which appears on hover or on a tap. Murphy's litter box cancels the next item card (🃏) another player uses against you.</p>"
          + "<p>Tesla's collar only plays a goal card (🎯) during another player's turn. For Galileo's disc or Archimedes' crowbar, choose a player and then a face-down card without seeing their hand.</p>"
          + "<p>The reviewer who taught the game prefers the no-item variant, so the room configuration can switch item cards (🃏) off.</p>"
      }
    },
    {
      id: "online",
      label: { zh: "线上操作", en: "Playing online" },
      html: {
        zh: "<p>轮到你在准备流程时，按面板上的 Roll dice 投骰子。行动流程里先点手牌，再点棋盘上亮起来的格子，棋盘上会盖一层蒙版，按 Confirm 才会真的落子，按 Cancel 或点蒙版空白处取消。</p>"
          + "<p>点目标牌(🎯)时手牌下方会出现更换选项。点道具牌(🃏)时手牌下方会列出它的目标。点面板空白处可以取消选择。</p>"
          + "<p>同一格有多个合法摆法时，在确认层选择猫(🐱)和脚印(🐾)各自所在的格子，再按 Confirm。结束流程只盖到剩下 2 个脚印(🐾)，然后按 End turn。</p>"
          + "<p>每个回合结束都会暂停并结算，所有人按下 Continue 之后才轮到下一位。分出胜负后按 Play again 再来一局。</p>"
          + "<p>按 Explain 之后再点任意控件可以查看它的说明，Explain 模式下不会执行任何游戏操作，再按一次 Explain 或按 Esc 退出。</p>",
        en: "<p>In the preparation step press Roll dice on the panel. During actions pick a hand card first and then a highlighted cell on the board, and a layer appears over the board so that only Confirm commits the move. Cancel or a tap on the empty part of the layer drops it.</p>"
          + "<p>Selecting a goal card (🎯) shows the swap choices under your hand, and selecting an item card (🃏) lists its targets there. Tapping empty panel space clears the selection.</p>"
          + "<p>If a cell has several legal placements, choose which cell will show cats (🐱) and which will show paw prints (🐾) in the confirmation layer. Cleanup stops at two paw prints (🐾), then End turn becomes available.</p>"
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
    zh: "当前是第几个回合以及轮到谁。只有轮到你的时候，手牌和棋盘上的格子才可以点。",
    en: "The turn number and whose turn it is. Your hand and the board only respond on your own turn."
  },
  paws: {
    zh: "场上脚印(🐾)的数量和上限。放目标牌(🎯)之前必须把脚印(🐾)全部盖住，回合结束时不能留下超过上限的脚印(🐾)。",
    en: "How many paw prints (🐾) are on the table and how many may stay. Every paw print (🐾) must be covered before a goal card (🎯) goes down, and a turn may not end with more than the limit."
  },
  banner: {
    zh: "当前提示和这一阶段的按钮。轮到谁、要投骰子还是结束回合，以及回合结算和最终排名都写在这里。",
    en: "The live message and this stage's buttons. It says whose turn it is, whether to roll or end the turn, and it hosts the settlement and the final ranking."
  },
  board: {
    zh: "小猫宇宙，也就是所有牌叠放的地方。每个格子显示最上面那张牌的内容。",
    en: "The cat universe, where every card stacks. Each cell shows whatever the top card of that stack displays."
  },
  cells: {
    zh: "棋盘上的格子。亮起虚线框的格子是当前可以落子的位置，点一下会盖上蒙版，确认后才真的落子。",
    en: "The cells of the board. A dashed highlight marks a legal target, and tapping it lays a layer so that only a confirmation commits the move."
  },
  cell: {
    zh: "一个格子。猫格显示猫的颜色和数量，脚印格(🐾)必须先被小猫牌(🐱)盖住，猫窝格(🏠)是下一名玩家必须先放小猫的位置。",
    en: "One cell. A cat cell shows the colours and count of its cats, a paw print cell (🐾) must be covered by a kitten card (🐱) first, and a nest cell (🏠) is where the next player must place a kitten first."
  },
  hand: {
    zh: "你的手牌区，从左到右是目标牌(🎯)、储备里的小猫牌(🐱)和道具牌(🃏)。",
    en: "Your hand area, from left to right: goal cards (🎯), the kitten cards (🐱) in your reserve, and item cards (🃏)."
  },
  goals: {
    zh: "你手里的目标牌(🎯)。每张牌一半印着需要的猫，一半印着脚印(🐾)，角上的三角指向脚印(🐾)那一半。",
    en: "The goal cards (🎯) in your hand. Half of each card shows the cats it needs and the other half shows paw prints (🐾), and the corner triangle points at the paw half."
  },
  goal_card: {
    zh: "一张目标牌(🎯)。圆角里的箭头是它的方向，绿色表示和全场方向一致，红色表示方向对不上。",
    en: "One goal card (🎯). The badge shows its direction, green when it matches the table direction and red when it does not."
  },
  reserve: {
    zh: "你的储备小猫牌(🐱)，最多 3 张，对战模式是 4 张。准备流程按空位数量投骰子补牌。",
    en: "The kitten cards (🐱) in your reserve, at most 3 and 4 in duel mode. Preparation rolls one die per empty slot."
  },
  kitten_card: {
    zh: "一张储备里的小猫牌(🐱)。选中后点棋盘上亮起来的格子把它放下去。",
    en: "One kitten card (🐱) in your reserve. Select it and then tap a highlighted cell to lay it."
  },
  items: {
    zh: "你手里的道具牌(🃏)。每回合只能打出一张，即时生效卡可以在别人的回合使用。",
    en: "The item cards (🃏) in your hand. You may play one per turn, and instant cards also work during another player's turn."
  },
  item_card: {
    zh: "一张道具牌(🃏)。牌面上写着类别和效果，选中后手牌下方会列出它的目标。",
    en: "One item card (🃏). Its kind and effect are printed on it, and selecting it lists its targets under your hand."
  },
  players: {
    zh: "每位玩家一行，显示手里目标牌(🎯)的张数和猫的总数、储备里的小猫牌(🐱)、道具牌(🃏)张数以及是否轮到他。",
    en: "One row per player, showing the count and total cats of their goal cards (🎯), their reserve kittens (🐱), their item cards (🃏) and whose turn it is."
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
const EC_DIR_ARROW = { 0: "⬆️", 1: "➡️", 2: "⬇️", 3: "⬅️" };
const EC_DIR_WORD = {
  0: { zh: "上", en: "up" },
  1: { zh: "右", en: "right" },
  2: { zh: "下", en: "down" },
  3: { zh: "左", en: "left" }
};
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
  const vert = info.dir === 0 || info.dir === 2;
  const catsFirst = info.dir === 0 || info.dir === 3;
  const cats = '<span class="ec-half">' + ecCatsHtml(info.cats) + "</span>";
  const paws = '<span class="ec-half ec-half-paw"><span class="ec-paw">🐾</span></span>';
  const body = catsFirst ? cats + paws : paws + cats;
  let dirClass = "";
  if (ecView.direction !== null && ecView.direction !== undefined) {
    const ok = ecView.bidirectional || (info.dir % 2) === (ecView.direction % 2);
    dirClass = ok ? " ec-dir-match" : " ec-dir-blocked";
  }
  const classes = ["ec-card", vert ? "ec-card-vert" : "ec-card-horiz"];
  if (options.on) classes.push("ec-card-on");
  if (options.off) classes.push("ec-card-off");
  return '<button type="button" class="' + classes.join(" ") + '" data-ec-goal="' + ecEsc(card) + '"'
    + ' data-ec-explain="goal_card"' + (options.off ? " disabled" : "") + ">"
    + '<span class="ec-dir' + dirClass + '">' + EC_DIR_ARROW[info.dir] + "</span>"
    + body
    + "</button>";
}

function ecKittenHtml(card, options) {
  const color = card.split("-")[1];
  const cls = color === "black" ? "ec-cat-k" : "ec-cat-o";
  const classes = ["ec-kitten", cls];
  if (options.on) classes.push("ec-card-on");
  return '<button type="button" class="' + classes.join(" ") + '" data-ec-kitten="' + ecEsc(card) + '"'
    + ' data-ec-explain="kitten_card"' + (options.off ? " disabled" : "") + ">"
    + EC_CAT_EMOJI[color] + "</button>";
}

function ecItemHtml(card, options) {
  const info = ecView.catalog.items[card];
  if (!info) return "";
  const classes = ["ec-item"];
  if (options.on) classes.push("ec-card-on");
  const kind = EC_KIND_WORD[info.kind] || { zh: info.kind, en: info.kind };
  return '<button type="button" class="' + classes.join(" ") + '" data-ec-item="' + ecEsc(card) + '"'
    + ' data-ec-explain="item_card"' + (options.off ? " disabled" : "") + ">"
    + '<span class="ec-item-name">' + ecEsc(info.name_zh) + "</span>"
    + '<span class="ec-item-kind">' + ecEsc(kind.zh) + "</span>"
    + "</button>";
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
  if (ecView.stage === "cleanup" && ecPicked?.kind !== "item") {
    (ecView.legal_cover_cells || []).forEach((cell) => {
      map[ecKey(cell[0], cell[1])] = { kind: "cover", cell };
    });
    return map;
  }
  if (!ecPicked) return map;
  if (ecPicked.kind === "kitten") {
    (ecView.legal_kitten_cells || []).forEach((cell) => {
      map[ecKey(cell[0], cell[1])] = { kind: "kitten", cell };
    });
  } else if (ecPicked.kind === "goal") {
    (ecView.legal_goal_placements || []).forEach((entry) => {
      if (entry.card !== ecPicked.card) return;
      addPlacement(entry, "goal");
    });
  } else if (ecPicked.kind === "item") {
    const option = (ecView.legal_items || []).find((entry) => entry.card === ecPicked.card);
    const cells = option && option.targets && option.targets.cells;
    if (cells) {
      cells.forEach((cell) => {
        map[ecKey(cell[0], cell[1])] = { kind: "item", cell };
      });
    }
    const goals = option && option.targets && option.targets.goals;
    if (goals) {
      goals.forEach((entry) => {
        addPlacement(entry, "item-goal");
      });
    }
  }
  return map;
}

function ecRenderBoard() {
  const host = document.getElementById("ecBoard");
  if (!host || !ecView) return;
  const targets = ecTargetMap();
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
      const target = targets[key];
      if (!cell) {
        html += '<span class="ec-cell"></span>';
        continue;
      }
      const classes = ["ec-cell"];
      let inner = "";
      if (cell.kind === "cat") {
        classes.push("ec-cell-cat");
        inner = ecCatsHtml(cell.cats);
      } else if (cell.kind === "paw") {
        classes.push("ec-cell-paw");
        inner = '<span class="ec-paw">🐾</span>';
      } else if (cell.kind === "nest") {
        classes.push("ec-cell-nest");
        inner = '<span class="ec-nest">🏠</span>';
      }
      if (target) {
        classes.push(target.kind === "goal" || target.kind === "item-goal" ? "ec-cell-pair" : "ec-cell-target");
        if (ecTarget && ecTarget.key === key) classes.push("ec-cell-picked");
      }
      if (cell.stack > 1) inner += '<span class="ec-stack">' + cell.stack + "</span>";
      const tag = target ? "button" : "span";
      const attrs = target
        ? ' type="button" data-ec-cell="' + key + '" data-ec-explain="cell"'
        : ' data-ec-explain="cell"';
      html += "<" + tag + ' class="' + classes.join(" ") + '"' + attrs + ">" + inner + "</" + tag + ">";
    }
  }
  host.innerHTML = html;
  ecFitBoard();
}

function ecFitBoard() {
  const wrap = document.getElementById("ecBoardWrap");
  if (!wrap || !ecPanel) return;
  const availW = Math.max(120, wrap.clientWidth - 6);
  const availH = Math.max(120, Math.min(340, Math.round(window.innerHeight * 0.36)));
  const cell = Math.max(28, Math.min(54, Math.floor(Math.min(availW / ecGrid.cols, availH / ecGrid.rows)) - 2));
  ecPanel.style.setProperty("--ec-cell", cell + "px");
}

function ecRenderHand() {
  const goalsHost = document.getElementById("ecGoals");
  const reserveHost = document.getElementById("ecReserve");
  const itemsHost = document.getElementById("ecItems");
  const goalsCount = document.getElementById("ecGoalsCount");
  const reserveCount = document.getElementById("ecReserveCount");
  const itemsCount = document.getElementById("ecItemsCount");
  if (!goalsHost || !ecView) return;
  const me = (ecView.players || []).find((entry) => entry.player_id === ecView.you);
  if (!me) return;
  const mine = ecIsMyTurn() && ecView.stage === "action";
  const goals = me.goals || [];
  const reserve = me.reserve || [];
  const items = me.items || [];
  const cap = ecView.reserve_cap;
  goalsHost.dataset.empty = "No goal cards left";
  reserveHost.dataset.empty = "";
  itemsHost.dataset.empty = ecView.mode === "standard" ? "No item cards" : "Items are off in this mode";
  goalsHost.innerHTML = goals.map((card) => ecGoalCardHtml(card, {
    on: ecPicked && ecPicked.kind === "goal" && ecPicked.card === card,
    off: !mine,
  })).join("");
  let reserveHtml = reserve.map((card) => ecKittenHtml(card, {
    on: ecPicked && ecPicked.kind === "kitten" && ecPicked.card === card,
    off: !mine,
  })).join("");
  for (let slot = reserve.length; slot < cap; slot += 1) {
    reserveHtml += '<span class="ec-slot">' + (slot + 1) + "</span>";
  }
  reserveHost.innerHTML = reserveHtml;
  itemsHost.innerHTML = items.map((card) => ecItemHtml(card, {
    on: ecPicked && ecPicked.kind === "item" && ecPicked.card === card,
    off: !ecLegal("play_item"),
  })).join("");
  if (goalsCount) goalsCount.textContent = goals.length + " cards · " + me.goal_cats + " cats";
  if (reserveCount) reserveCount.textContent = reserve.length + " / " + cap;
  if (itemsCount) itemsCount.textContent = items.length ? items.length + " cards" : "";
  ecRenderPick();
}

function ecRenderPick() {
  const host = document.getElementById("ecPick");
  if (!host) return;
  if (!ecPicked || !ecView) {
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
    title = "目标牌 " + info.level + " 猫 · 方向 " + EC_DIR_ARROW[info.dir];
    text = "需要两格合起来正好是 " + info.level + " 只猫，颜色和牌面一致。";
    hint = ecLegal("place_goal") ? "点棋盘上亮起来的两格来摆放。" : "现在没有可以摆放的位置。";
    (ecView.legal_swaps || []).forEach((entry) => {
      if (entry.card !== ecPicked.card) return;
      const label = entry.mode === "same" ? "换同级" : "换低一级 ×2";
      buttons += '<button type="button" class="ec-btn" data-ec-swap="' + entry.mode + '">' + label + "</button>";
    });
  } else if (ecPicked.kind === "kitten") {
    const color = ecPicked.card.split("-")[1];
    title = "小猫牌 " + (color === "black" ? "黑猫" : "橘猫");
    text = "只能放在已有猫的上下左右相邻格，可以盖住脚印，但不能盖住猫。";
    hint = ecLegal("place_kitten") ? "点棋盘上亮起来的格子。" : "现在没有可以放的位置。";
  } else {
    const info = ecView.catalog.items[ecPicked.card];
    const option = (ecView.legal_items || []).find((entry) => entry.card === ecPicked.card);
    title = info.name_zh + " · " + (EC_KIND_WORD[info.kind] || { zh: info.kind }).zh;
    text = info.text_zh;
    const targets = (option && option.targets) || {};
    if (targets.cells) hint = "点棋盘上亮起来的格子。";
    else if (targets.goals) hint = "点棋盘上亮起来的两格。";
    if (targets.players) {
      buttons += targets.players.map((pid) => {
        const row = (ecView.players || []).find((entry) => entry.player_id === pid);
        const name = row ? row.name : pid;
        const on = ecPickState.player === pid;
        return '<button type="button" class="ec-btn' + (on ? " ec-btn-primary" : "") + '" data-ec-tplayer="'
          + ecEsc(pid) + '">' + ecEsc(name) + "</button>";
      }).join("");
    }
    if (targets.mine) {
      buttons += '<span class="ec-pick-hint">交出：</span>' + targets.mine.map((card) => {
        const info2 = ecView.catalog.goals[card];
        const on = ecPickState.own === card;
        return '<button type="button" class="ec-btn' + (on ? " ec-btn-primary" : "") + '" data-ec-tmine="'
          + ecEsc(card) + '">' + info2.level + "猫" + EC_DIR_ARROW[info2.dir] + "</button>";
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
    if (ecPicked.card.indexOf("mendel_can") >= 0) {
      buttons += ["orange", "black"].map((color) => {
        const on = ecPickState.color === color;
        return '<button type="button" class="ec-btn' + (on ? " ec-btn-primary" : "") + '" data-ec-tcolor="'
          + color + '">' + (color === "black" ? "黑猫" : "橘猫") + "</button>";
      }).join("");
    }
    const needsPlayer = !!targets.players;
    const needsMine = !!targets.mine;
    const needsTake = !!targets.cards;
    const needsColor = ecPicked.card.indexOf("mendel_can") >= 0;
    const ready = !!option && (!needsPlayer || ecPickState.player)
      && (!needsMine || ecPickState.own)
      && (!needsTake || ecPickState.take)
      && (!needsColor || ecPickState.color)
      && !targets.cells && !targets.goals;
    if (ready) {
      buttons += '<button type="button" class="ec-btn ec-btn-primary" data-ec-playitem="1">Play</button>';
    }
  }
  buttons += '<button type="button" class="ec-btn" data-ec-cancel="1">Cancel</button>';
  host.innerHTML = '<div class="ec-pick-title" data-ec-explain="pick">' + ecEsc(title) + "</div>"
    + '<div class="ec-pick-text">' + ecEsc(text) + "</div>"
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
  host.innerHTML = (ecView.players || []).map((entry, index) => {
    const classes = ["ec-player"];
    if (entry.is_current) classes.push("ec-player-current");
    const dot = EC_PLAYER_DOTS[index % EC_PLAYER_DOTS.length];
    const reserve = (entry.reserve || []).map((card) => ecCatChip(card.split("-")[1])).join("");
    const stat = "🎯" + entry.goal_count + " · " + entry.goal_cats + "🐱"
      + (entry.item_count ? " · 🃏" + entry.item_count : "")
      + (entry.shield ? " · 🛡️" + entry.shield : "")
      + (entry.finished ? " · ✔" : "");
    const selectable = pickable && pickable.includes(entry.player_id);
    const tag = selectable ? "button" : "div";
    const attrs = selectable
      ? ' type="button" data-ec-tplayer="' + ecEsc(entry.player_id) + '"'
      : "";
    return "<" + tag + ' class="' + classes.join(" ") + '" data-ec-explain="player"' + attrs + ">"
      + '<span class="ec-player-dot" style="background:' + dot + '"></span>'
      + '<span class="ec-player-name">' + ecEsc(entry.name) + (entry.is_you ? " (you)" : "") + "</span>"
      + '<span class="ec-player-stat">' + stat + "</span>"
      + (reserve ? '<span class="ec-cats">' + reserve + "</span>" : "")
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
      + (top ? ecGoalCardHtml(top, { on: false, off: true }) : '<span class="ec-pile-count">空</span>')
      + "</div>";
  });
  ["orange", "black"].forEach((color) => {
    const pile = ecView.kitten_piles[color];
    html += '<div class="ec-pile" data-ec-explain="pile">'
      + '<span class="ec-pile-count">' + (color === "black" ? "黑猫" : "橘猫") + " ×" + pile.count + "</span>"
      + (pile.top ? ecCatChip(color) : '<span class="ec-pile-count">空</span>')
      + "</div>";
  });
  html += '<div class="ec-pile" data-ec-explain="pile"><span class="ec-pile-count">🃏 ×'
    + ecView.item_pile_count + "</span></div>";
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
      + '<span class="ec-player-name">' + ecEsc(entry.name) + "</span>"
      + '<span class="ec-player-stat">' + detail + "</span>"
      + "</div>";
  }).join("");
  return '<div class="ec-result">' + rows + "</div>";
}

function ecDiceReason() {
  const info = ecView.dice_breakdown;
  if (!info) return "";
  const reasons = [];
  if (info.slots === 0) {
    reasons.push("储备 " + info.cap + " 格已经满了，这一步不用投骰子");
  } else if (info.slots < info.cap) {
    reasons.push("储备还留着 " + (info.cap - info.slots) + " 张小猫牌，只剩 " + info.slots + " 个空位");
  } else {
    reasons.push("储备 " + info.cap + " 格全空");
  }
  if (info.goal_cap < info.slots) {
    reasons.push("手里只剩 " + info.goal_cap + " 张目标牌，骰子数不能超过它");
  }
  if (info.first_turn && info.count < info.slots) {
    reasons.push("全局第一个回合只能投 1 颗");
  }
  if (info.penalty > 0) {
    reasons.push("被法拉第的猫笼扣掉 " + info.penalty + " 颗");
  }
  return "（" + reasons.join("；") + "）";
}

const EC_PAW_OFFSET = { 0: [0, 1], 1: [-1, 0], 2: [0, -1], 3: [1, 0] };

let ecHintDialog = null;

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

function ecGoalDirs(info) {
  if (ecView.bidirectional) return [0, 1, 2, 3];
  return [info.dir, (info.dir + 2) % 4];
}

function ecDirAllowed(dir) {
  if (ecView.direction === null || ecView.direction === undefined) return true;
  if (ecView.bidirectional) return true;
  return dir % 2 === ecView.direction % 2;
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
        ecGoalDirs(info).forEach((dir) => {
          if (!ecDirAllowed(dir)) return;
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

function ecSituation() {
  const me = ecMe();
  const bits = ["第 " + ecView.turn + " 回合"];
  bits.push(ecView.direction === null || ecView.direction === undefined
    ? "方向未定"
    : (ecView.direction % 2 === 0 ? "全场竖放" : "全场横放"));
  bits.push("场上脚印 " + (ecView.paw_count || 0) + "/" + ecView.paw_limit);
  if (me) {
    bits.push("你还有 " + (me.goals || []).length + " 张目标牌（" + me.goal_cats + " 只猫）");
    bits.push("储备 " + (me.reserve || []).length + "/" + ecView.reserve_cap);
  }
  const others = (ecView.players || []).filter((entry) => entry.player_id !== ecView.you && !entry.finished);
  if (others.length && me) {
    const leader = others.reduce((a, b) => (a.goal_count <= b.goal_count ? a : b));
    if (leader.goal_count < me.goal_count) {
      bits.push(leader.name + " 领先，只剩 " + leader.goal_count + " 张");
    }
  }
  return bits.join(" · ");
}

/* Ordered best first. Each entry says what to do, why it matters right now, and how. */
function ecBuildHints() {
  const hints = [];
  if (!ecView) return hints;
  const me = ecMe();
  const stage = ecView.stage;
  const flags = ecView.turn_flags || {};

  if (stage === "game_over") {
    hints.push({
      what: "本局已结束",
      why: "按 Play again 可以用同样的座位和玩法重新洗牌开局。",
      how: "",
    });
    return hints;
  }
  if (stage === "result") {
    hints.push({
      what: "按 Continue 继续",
      why: "每个回合结束都会暂停结算，所有人确认之后才会轮到下一位。",
      how: "",
    });
    return hints;
  }
  if (!ecIsMyTurn()) {
    const current = (ecView.players || []).find((entry) => entry.player_id === ecView.current_player);
    hints.push({
      what: "现在不是你的回合，等待 " + (current ? current.name : "其他玩家"),
      why: "轮到你时手牌和棋盘才会响应。",
      how: "",
    });
    (ecView.legal_items || []).forEach((entry) => {
      const info = ecView.catalog.items[entry.card];
      if (info.kind !== "instant") return;
      hints.push({
        what: "可以打出 " + info.name_zh + "（即时生效卡）",
        why: info.text_zh,
        how: "点手牌区的这张道具牌。",
      });
    });
    return hints;
  }
  if (stage === "prep") {
    hints.push({
      what: "投 " + ecView.dice_count + " 颗骰子",
      why: ecDiceReason().replace(/^[（(]|[）)]$/g, "") || "按储备空位补小猫牌。",
      how: "按提示条上的 Roll dice。",
    });
    return hints;
  }
  if (stage === "cleanup") {
    hints.push({
      what: "盖掉多出来的脚印",
      why: "场上脚印超过 " + ecView.paw_limit + " 个，回合结束前必须投骰子拿小猫牌盖到只剩 " + ecView.paw_limit + " 个。",
      how: "点棋盘上亮起来的脚印格，再按 Confirm。",
    });
    return hints;
  }

  const placements = ecView.legal_goal_placements || [];
  const reserve = (me && me.reserve) || [];
  const goals = (me && me.goals) || [];
  const legalCells = ecView.legal_kitten_cells || [];

  if (ecView.nest && ecView.nest.player === ecView.you) {
    hints.push({
      what: "必须先在 " + ecView.nest.cell + " 放一张小猫牌",
      why: "上一位玩家放了马太的猫窝，规则要求你先在这里放小猫。",
      how: "点储备里的小猫牌，再点亮起来的那个格子。",
    });
  }

  if (placements.length) {
    const byCard = {};
    placements.forEach((entry) => {
      (byCard[entry.card] = byCard[entry.card] || []).push(entry);
    });
    Object.keys(byCard).forEach((card) => {
      const info = ecView.catalog.goals[card];
      const first = byCard[card][0];
      hints.push({
        what: "打出 " + info.level + " 猫目标牌",
        why: "目标牌是唯一能推进胜利的方式，每打出一张就离打完更近一步。",
        how: "点这张目标牌，再点棋盘上亮起来的 " + first.cells[0].join(",") + " 和 " + first.cells[1].join(",") + "。",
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
    hints.push({
      what: "把" + (entry.card.split("-")[1] === "black" ? "黑猫" : "橘猫") + "放到 " + entry.cell.join(","),
      why: "放下去之后就能凑出 " + info.level + " 猫目标牌需要的猫，这是打目标牌的前置。",
      how: "点储备里的这张小猫牌，再点 " + entry.cell.join(",") + "。",
    });
  });

  const pawCount = ecView.paw_count || 0;
  if (pawCount > 0 && !placements.length && !flags.no_paw_rule) {
    const pawTargets = legalCells.filter((cell) => {
      const entry = (ecView.board || []).find((item) => item.x === cell[0] && item.y === cell[1]);
      return entry && entry.kind === "paw";
    });
    hints.push({
      what: pawTargets.length ? "先用小猫牌盖住脚印" : "场上有脚印，但这一回合盖不了",
      why: "场无脚印原则：场上还有 " + pawCount + " 个脚印，下一张目标牌就放不下去。",
      how: pawTargets.length
        ? "点储备里的小猫牌，再点亮起来的脚印格 " + pawTargets.map((cell) => cell.join(",")).join(" / ") + "。"
        : "储备里没有小猫牌，或者脚印格旁边没有猫，只能先结束回合。",
    });
  }

  if (reserve.length && legalCells.length && !enabling.length) {
    hints.push({
      what: "把储备里的小猫牌放出去",
      why: "版图越大越容易凑出目标牌。而且储备里留牌会让下回合少投骰子，所以尽量放完。",
      how: "点储备里的小猫牌，再点棋盘上亮起来的格子。",
    });
  }

  const blocked = goals.filter((card) => !ecDirAllowed(ecView.catalog.goals[card].dir));
  const swaps = ecView.legal_swaps || [];
  if (swaps.length && (blocked.length || !placements.length)) {
    const preferred = blocked.length ? blocked[0] : goals[0];
    const option = swaps.find((entry) => entry.card === preferred) || swaps[0];
    hints.push({
      what: "更换目标牌（" + (option.mode === "same" ? "同级换同级" : "降一级换两张") + "）",
      why: blocked.length
        ? "手牌里有 " + blocked.length + " 张牌的轴向和全场方向对不上，永远放不下去，先换掉。"
        : "手里的目标牌现在都凑不出来，换一张可能更快。",
      how: "点这张目标牌，再按手牌下方的 " + (option.mode === "same" ? "换同级" : "换低一级 ×2") + "。",
    });
  }

  (ecView.legal_items || []).forEach((entry) => {
    const info = ecView.catalog.items[entry.card];
    hints.push({
      what: "打出 " + info.name_zh,
      why: info.text_zh,
      how: "点手牌区的这张道具牌。",
    });
  });

  hints.push({
    what: "结束回合",
    why: reserve.length
      ? "储备里还留着 " + reserve.length + " 张小猫牌，下回合只能投 "
        + Math.max(0, ecView.reserve_cap - reserve.length) + " 颗骰子，能放就先放。"
      : "没有更好的行动了。",
    how: "按提示条上的 End turn。",
  });
  return hints;
}

function ecOpenHint() {
  if (!ecView) return;
  if (!ecHintDialog) {
    ecHintDialog = document.createElement("dialog");
    ecHintDialog.className = "ec-hint-dialog";
    ecHintDialog.innerHTML = '<div class="ec-hint-head">'
      + '<span class="ec-hint-title">Hint</span>'
      + '<button type="button" class="ec-hint-close" data-ec-hintclose="1">Close</button>'
      + "</div>"
      + '<div class="ec-hint-body" id="ecHintBody"></div>';
    document.body.appendChild(ecHintDialog);
    ecHintDialog.addEventListener("click", (event) => {
      if (event.target.closest("[data-ec-hintclose]")) ecHintDialog.close();
    });
  }
  const body = ecHintDialog.querySelector("#ecHintBody");
  const hints = ecBuildHints().slice(0, 7);
  body.innerHTML = '<div class="ec-hint-situation">' + ecEsc(ecSituation()) + "</div>"
    + hints.map((hint, index) => '<div class="ec-hint-item' + (index === 0 ? " ec-hint-top" : "") + '">'
      + '<span class="ec-hint-rank">' + (index + 1) + "</span>"
      + '<span class="ec-hint-text">'
      + '<span class="ec-hint-what">' + ecEsc(hint.what) + "</span>"
      + (hint.why ? '<span class="ec-hint-why">' + ecEsc(hint.why) + "</span>" : "")
      + (hint.how ? '<span class="ec-hint-how">' + ecEsc(hint.how) + "</span>" : "")
      + "</span></div>").join("");
  if (typeof ecHintDialog.showModal === "function") ecHintDialog.showModal();
  else ecHintDialog.setAttribute("open", "open");
}

function ecRenderBanner() {
  const host = document.getElementById("ecBanner");
  if (!host || !ecView) return;
  const current = (ecView.players || []).find((entry) => entry.player_id === ecView.current_player);
  const who = current ? current.name : "";
  let text = "";
  let buttons = "";
  if (ecView.stage === "game_over") {
    text = "游戏结束。";
    if (ecView.deck_out) {
      text += (ecView.deck_out === "black" ? "黑猫" : "橘猫") + "那一堆被摸空了。";
    }
    if (ecLegal("play_again")) {
      buttons += '<button type="button" class="ec-btn ec-btn-primary" data-ec-again="1">Play again</button>';
    }
  } else if (ecView.stage === "result") {
    const last = ecView.last_result || {};
    const owner = (ecView.players || []).find((entry) => entry.player_id === last.player);
    text = (owner ? owner.name : "上一位") + " 的回合结束。"
      + (last.rolled && last.rolled.length ? " 投出 " + last.rolled.map((color) => (color === "black" ? "黑" : "橘")).join("") + "。" : "")
      + " 场上脚印 " + (last.paws || 0) + " 个。";
    if (ecLegal("continue")) {
      buttons += '<button type="button" class="ec-btn ec-btn-primary" data-ec-continue="1">Continue</button>';
    } else {
      text += " 等待其他玩家按下 Continue。";
    }
  } else if (ecView.stage === "prep") {
    if (ecView.turn_flags && ecView.turn_flags.bonus_pending) {
      text = "同色三连！再拿一张任意颜色的小猫牌。";
      if (ecLegal("take_bonus")) {
        buttons += '<button type="button" class="ec-btn ec-btn-primary" data-ec-bonus="orange">橘猫</button>'
          + '<button type="button" class="ec-btn ec-btn-primary" data-ec-bonus="black">黑猫</button>';
      }
    } else {
      text = ecIsMyTurn()
        ? "准备流程：投 " + ecView.dice_count + " 颗骰子补小猫牌。" + ecDiceReason()
        : "等待 " + who + " 投骰子。";
      if (ecLegal("roll")) {
        buttons += '<button type="button" class="ec-btn ec-btn-primary" data-ec-roll="1">Roll dice</button>';
      }
    }
  } else if (ecView.stage === "cleanup") {
    text = ecIsMyTurn()
      ? (ecView.legal_cover_cells || []).length
        ? "结束流程：场上有 " + ecView.paw_count + " 个脚印，超过 " + ecView.paw_limit + " 个。投骰子拿小猫牌盖掉多出来的脚印。"
        : "脚印已处理完毕，可以结束回合。"
      : "等待 " + who + " 盖掉多出来的脚印。";
    if (ecLegal("end_turn") && !(ecView.legal_cover_cells || []).length) {
      buttons += '<button type="button" class="ec-btn" data-ec-end="1">End turn</button>';
    }
  } else {
    text = ecIsMyTurn()
      ? "行动流程：点手牌再点棋盘，或者直接结束回合。"
      : "等待 " + who + " 行动。";
    if (ecLegal("end_turn")) {
      buttons += '<button type="button" class="ec-btn" data-ec-end="1">End turn</button>';
    }
  }
  if (ecView.final_round && ecView.stage !== "game_over") {
    text += " 补偿轮：还剩 " + (ecView.final_pending || []).length + " 位玩家。";
  }
  host.classList.toggle("ec-banner-live", ecIsMyTurn() && ecView.stage !== "game_over" && ecView.stage !== "result");
  host.innerHTML = '<span>' + ecEsc(text) + "</span>"
    + (buttons ? '<span class="ec-btn-row">' + buttons + "</span>" : "")
    + (ecView.stage === "game_over" ? ecResultHtml() : "");
}

function ecRenderStatus() {
  const mode = document.getElementById("ecMode");
  const direction = document.getElementById("ecDirection");
  const turn = document.getElementById("ecTurn");
  const paws = document.getElementById("ecPaws");
  if (!mode || !ecView) return;
  const modeWord = EC_MODE_WORD[ecView.mode] || { zh: ecView.mode, en: ecView.mode };
  mode.textContent = modeWord.zh + (ecView.bidirectional ? " · 双向" : "");
  direction.textContent = ecView.bidirectional
    ? "方向 双向"
    : ecView.direction === null || ecView.direction === undefined
      ? "方向未定"
      : (ecView.direction % 2 === 0 ? "方向 ⬆️⬇️ 纵向" : "方向 ⬅️➡️ 横向");
  const current = (ecView.players || []).find((entry) => entry.player_id === ecView.current_player);
  turn.textContent = "第 " + ecView.turn + " 回合" + (current ? " · " + current.name : "");
  paws.textContent = "脚印 " + ecView.paw_count + "/" + ecView.paw_limit;
  const note = document.getElementById("ecBoardNote");
  if (note) {
    const flags = ecView.turn_flags || {};
    const bits = [];
    if (flags.no_paw_rule) bits.push("本回合不用盖脚印");
    if (flags.four_cat_empty) bits.push("四猫牌格视为空位");
    if (ecView.nest && ecView.nest.player === ecView.you) bits.push("必须先在 " + ecView.nest.cell + " 放小猫");
    else if (ecView.nest) bits.push(ecView.nest.cell + " 的猫窝等待下一位");
    note.textContent = bits.join(" · ");
  }
  const handNote = document.getElementById("ecHandNote");
  if (handNote) handNote.textContent = "";
}

function ecRenderLog() {
  const host = document.getElementById("ecLog");
  if (!host || !ecView) return;
  host.innerHTML = (ecView.log || []).slice(-40).reverse()
    .map((line) => "<div>" + ecEsc(line) + "</div>").join("");
}

function ecRenderBoardMask() {
  const mask = document.getElementById("ecBoardMask");
  const panel = document.getElementById("ecBoardMaskPanel");
  if (!mask || !panel) return;
  document.getElementById("ecBoardWrap")?.classList.toggle("ec-board-confirming", !!ecTarget);
  if (!ecTarget) {
    mask.hidden = true;
    panel.innerHTML = "";
    return;
  }
  mask.hidden = false;
  let text = "";
  if (ecTarget.kind === "kitten") {
    const color = ecPicked.card.split("-")[1];
    text = "把" + (color === "black" ? "黑猫" : "橘猫") + "放到 " + ecTarget.key + "？";
  } else if (ecTarget.kind === "goal") {
    const info = ecView.catalog.goals[ecTarget.entry.card];
    text = "用 " + info.level + " 猫目标牌盖住 " + ecTarget.entry.cells[0].join(",") + " 和 "
      + ecTarget.entry.cells[1].join(",") + "？";
  } else if (ecTarget.kind === "cover") {
    text = "投一颗骰子，拿一张小猫牌盖住 " + ecTarget.key + " 的脚印？";
  } else if (ecTarget.kind === "item") {
    const info = ecView.catalog.items[ecPicked.card];
    text = "对 " + ecTarget.key + " 使用" + info.name_zh + "？";
  } else if (ecTarget.kind === "item-goal") {
    const info = ecView.catalog.items[ecPicked.card];
    text = "用" + info.name_zh + "打出目标牌，盖住 " + ecTarget.entry.cells[0].join(",")
      + " 和 " + ecTarget.entry.cells[1].join(",") + "？";
  }
  let choices = "";
  if (ecTarget.entries && ecTarget.entries.length > 1) {
    choices = '<div class="ec-btn-row ec-placement-choices">' + ecTarget.entries.map((entry, index) => {
      const on = entry === ecTarget.entry;
      const info = ecView.catalog.goals[entry.card];
      const label = info.level + "🐱 · 🐱 " + entry.cells[0].join(",") + " → 🐾 " + entry.cells[1].join(",");
      return '<button type="button" class="ec-btn' + (on ? " ec-btn-primary" : "")
        + '" data-ec-placement="' + index + '" aria-pressed="' + on + '">' + ecEsc(label) + "</button>";
    }).join("") + "</div>";
  }
  panel.innerHTML = '<div class="ec-mask-text">' + ecEsc(text) + "</div>"
    + choices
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
  ecRenderHand();
  ecRenderPlayers();
  ecRenderPiles();
  ecRenderLog();
  if (ecExplainWidget && typeof ecExplainWidget.refresh === "function") ecExplainWidget.refresh();
}

function ecConfirmTarget() {
  if (!ecTarget || !ecView) return;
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
    if (ecPicked.card.indexOf("mendel_can") >= 0) {
      action.color = ecPickState.color || "orange";
    }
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
  ecPanel.addEventListener("click", (event) => {
    if (ecExplainWidget?.isActive()) return;
    if (ecExplainPress) {
      ecExplainPress = false;
      return;
    }
    if (!ecView) return;
    const target = event.target;
    const placement = target.closest("[data-ec-placement]");
    if (placement && ecTarget?.entries) {
      ecTarget.entry = ecTarget.entries[Number(placement.getAttribute("data-ec-placement"))];
      ecRenderBoardMask();
      return;
    }
    if (target.closest("[data-ec-confirm]")) {
      ecConfirmTarget();
      return;
    }
    if (target.closest("[data-ec-cancel]")) {
      ecClearPick();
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
      ecTarget = { kind: entry.kind, key, cell: entry.cell, entries: entry.entries, entry: entry.entries?.[0] };
      ecRender();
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
    if (item && !item.disabled) {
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
      ecRender();
      return;
    }
    if (target.closest("[data-ec-playitem]")) {
      ecPlayItem();
      return;
    }
    if (!target.closest(".ec-mask-panel") && !target.closest(".ec-pick")) {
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
  ecHelpWidget?.close();
  ecExplainWidget?.exit();
  ecExplainPress = false;
  if (ecPanel) {
    ["ecMode", "ecDirection", "ecTurn", "ecPaws", "ecBanner", "ecBoard", "ecGoals", "ecReserve", "ecItems", "ecPick", "ecPlayers", "ecPiles", "ecLog", "ecBoardMaskPanel", "ecBoardNote", "ecHandNote", "ecGoalsCount", "ecReserveCount", "ecItemsCount"].forEach((id) => {
      document.getElementById(id)?.replaceChildren();
    });
    document.getElementById("ecBoardWrap")?.classList.remove("ec-board-confirming");
    const mask = document.getElementById("ecBoardMask");
    if (mask) mask.hidden = true;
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
  ecOpenHint();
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
  if (ecExplainWidget?.isActive()) return;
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
