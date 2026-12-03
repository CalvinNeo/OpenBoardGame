(() => {
  const panel = document.getElementById("kumataPanel");
  const area = panel.querySelector(".kumata-board-area");
  const board = document.getElementById("kumataBoard");
  const cellsLayer = document.getElementById("kumataCells");
  const framesLayer = document.getElementById("kumataFrames");
  const ghostLayer = document.getElementById("kumataGhost");
  const targetsLayer = document.getElementById("kumataTargets");
  const confirmBox = document.getElementById("kumataConfirm");
  const playersBox = document.getElementById("kumataPlayers");
  const reserveBox = document.getElementById("kumataReserve");
  const resultBox = document.getElementById("kumataResult");
  const logBox = document.getElementById("kumataLog");
  const turnLabel = document.getElementById("kumataTurn");
  const hintLabel = document.getElementById("kumataHint");
  const totemsLabel = document.getElementById("kumataTotems");
  const tooltip = document.getElementById("kumataTooltip");
  const rotateButton = document.getElementById("kumataRotate");
  const flipButton = document.getElementById("kumataFlip");
  const reserveTitle = document.getElementById("kumataReserveTitle");
  const legendLabel = document.getElementById("kumataLegend");
  const kumataHelpButton = document.getElementById("kumataHelpBtn");
  const kumataExplainButton = document.getElementById("kumataExplainBtn");

  const CLAN_EMOJI = { monkey: "🐒", snake: "🐍", toucan: "🦜", tiger: "🐯", hippo: "🦛", crocodile: "🐊" };
  const CLAN_ZH = { monkey: "猴子", snake: "蛇", toucan: "巨嘴鸟", tiger: "老虎", hippo: "河马", crocodile: "鳄鱼" };
  // In-game wording follows the shared Help language (designs/help_explain_guide.md).
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const tr = (zh, en) => (lang() === "en" ? en : zh);
  const halfText = (value) => (value === null ? tr("空白", "blank") : String(value));

  // --- Help & Explain (designs/task40.md, designs/help_explain_guide.md) -----
  const KUMATA_HELP_CONFIG = {
    gameId: "kumata",
    title: { zh: "库玛搭搭 · Kumata", en: "Kumata" },
    basic: {
      win: {
        zh: "终局时总分最高的人获胜，总分来自你本族所有还露在表面的点数(🔢)。",
        en: "The highest total wins. Your total is every point of your clan that is still visible when the game ends."
      },
      turn: {
        zh: "轮到你时，从自己牌堆顶上选一张牌放到版图上，可以直接放在版图上，也可以叠在两张不同的牌上。",
        en: "On your turn take the top domino of one of your stacks and place it, either straight on the board or on top of two different dominoes."
      },
      key: {
        zh: "用点数匹配去盖掉对手的牌，把自己的高点牌叠到高层，再用图腾(🗿)锁住最值钱的那张牌。",
        en: "Cover opponents with matching values, push your own high halves up high, and lock your best domino with the totem (🗿)."
      }
    },
    sections: [
      {
        id: "setup",
        label: { zh: "准备与目标", en: "Setup and goal" },
        html: {
          zh: "<p>2 人局使用版图背面的双色面，双方分别是河马(🦛)和鳄鱼(🐊)，每人 15 张牌分成 3 堆，每人有 2 个图腾(🗿)。3 到 4 人局使用四色面，氏族是猴子(🐒)、蛇(🐍)、巨嘴鸟(🦜)和老虎(🐯)，每人 10 张牌分成 2 堆，每人有 1 个图腾(🗿)。3 人局会随机空出一个氏族。</p>"
            + "<p>9 块版图板块随机摆成 3×3 的方形，版图上每个格子印着某个氏族的颜色和一个点数，也有没有点数的空格。每位玩家牌堆顶上那一张对所有人公开。</p>"
            + "<p>先手属于牌堆顶上点数总和最高的玩家，平手时随机决定，之后按座位顺时针轮流行动。</p>",
          en: "<p>The 2-player game uses the two-colour side of the board. The clans are Hippos (🦛) and Crocodiles (🐊), each player takes 15 dominoes in 3 stacks and 2 totems (🗿). The 3 to 4 player game uses the four-colour side with Monkeys (🐒), Snakes (🐍), Toucans (🦜) and Tigers (🐯), 10 dominoes in 2 stacks and 1 totem (🗿) each. In a 3-player game one clan is left out at random.</p>"
            + "<p>The 9 board tiles are shuffled into a 3×3 square. Every board square carries a clan colour and a value, and some squares are blank. The domino on top of each stack is public.</p>"
            + "<p>The player whose stack tops add up to the highest total goes first, ties are broken at random, and play then runs clockwise.</p>"
        }
      },
      {
        id: "placing",
        label: { zh: "落牌规则", en: "Placing a domino" },
        html: {
          zh: "<p>一张牌有两半，每半印着 1 到 4 之间的一个点数或者空白。3 到 4 人局里不会出现 4。</p>"
            + "<p>放牌时两半都必须盖住点数相同的格子，氏族颜色无所谓，盖自己的牌也可以。空白半边可以盖住任何东西，也可以被任何东西盖住。</p>"
            + "<p>牌必须平放。第一层直接放在版图上，可以放在同一块板块里，也可以横跨相邻的两块板块。</p>",
          en: "<p>A domino has two halves. Each half shows a value from 1 to 4 or is blank, and the 3 to 4 player game never uses 4.</p>"
            + "<p>Both halves must cover matching values. The clan colour does not matter, so covering your own dominoes is allowed. A blank half covers anything and can be covered by anything.</p>"
            + "<p>A domino always lies flat. On the first level it sits directly on the board, inside one tile or across two adjacent tiles.</p>"
        }
      },
      {
        id: "stacking",
        label: { zh: "叠牌与图腾(🗿)", en: "Stacking and the totem (🗿)" },
        html: {
          zh: "<p>叠牌要同时满足两条：下面必须是两张不同的牌，而且高度相同，不允许悬空。你不能把下面的一张牌整个盖住。</p>"
            + "<p>每局一次（2 人局两次），你可以在刚放下的那张牌上放图腾(🗿)。图腾放在牌的正中间，这张牌的两半从此不能再被盖住，分数保留到终局。2 人局里两个图腾(🗿)不能放在同一张牌上。</p>"
            + "<p>终局时每个图腾(🗿)按它所在的高度加分，直接放在版图上算 1 分，每高一层再加 1 分。留在手里没用掉的图腾(🗿)每个扣 1 分。</p>",
          en: "<p>Stacking needs two things at once. The two halves must rest on two different dominoes, and those dominoes must be at the same height, so nothing may overhang. You can never cover a whole domino with one new domino.</p>"
            + "<p>Once per game, twice in a 2-player game, you may put your totem (🗿) on the domino you have just played. It sits in the middle of that domino, both halves can never be covered again, and their points stay in the final scoring. In a 2-player game both totems (🗿) cannot go on the same domino.</p>"
            + "<p>At the end each totem (🗿) scores its height, so a domino lying on the board is worth 1 point and every extra level adds 1 more. Each totem (🗿) still in your reserve costs 1 point.</p>"
        }
      },
      {
        id: "blocked",
        label: { zh: "无牌可出与终局", en: "No legal move and game end" },
        html: {
          zh: "<p>轮到你时如果牌堆顶上的牌一张也放不下，你必须从某个至少还有两张牌的牌堆顶上拿一张，放到旁边开一个新堆，然后跳过这一回合。下回合这个新堆的顶牌就是你多出来的一张可用的牌。</p>"
            + "<p>只要有一张牌放得下，你就必须出牌，不能主动开新堆。</p>"
            + "<p>轮到某位玩家时如果他已经没有牌，或者一张也放不下又开不了新堆，对局立刻结束，直接进入终局计分，其他玩家不再行动。</p>",
          en: "<p>If none of your stack tops can be placed, you must take the top domino of a stack that still holds at least two dominoes, set it beside your stacks as a new stack, and skip your turn. On your next turn that new stack gives you one more domino to choose from.</p>"
            + "<p>As long as one of your dominoes can be placed you must play it, so opening a new stack is never voluntary.</p>"
            + "<p>The game ends at once when the player on turn has no dominoes left, or cannot place any and cannot open a new stack. Nobody else takes another turn.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<p>每位玩家依次结算五项：版图上还没被盖住的本族格子的点数，场上自己还露在表面的每一半的点数，牌堆顶上剩余牌的点数，图腾(🗿)的高度分，以及没用掉的图腾(🗿)的罚分。</p>"
            + "<p>总分最高的人获胜。平分时图腾(🗿)放得最高的人获胜，仍然平手则并列获胜。</p>"
            + "<p>终局面板会逐项列出每个人的得分，所有人都确认之后才能用同样的座位再来一局。</p>",
          en: "<p>Each player adds up five things: the values of their clan's board squares that are still uncovered, the values of their own halves still visible on the board, the values of the dominoes left on top of their stacks, the height bonus of their totems (🗿), and the penalty for totems (🗿) they never used.</p>"
            + "<p>The highest total wins. A tie goes to the player whose totem (🗿) sits highest, and a remaining tie is shared.</p>"
            + "<p>The result panel lists every line of every score, and a rematch starts with the same seats once all players have confirmed.</p>"
        }
      }
    ]
  };

  const KUMATA_EXPLAIN = {
    status: {
      zh: "当前轮到谁，以及你现在可以做什么。",
      en: "Whose turn it is and what you may do right now."
    },
    rotate: {
      zh: "把选中的牌在横放和竖放之间切换。也可以按 R 键。",
      en: "Turn the selected domino between horizontal and vertical. You can also press R."
    },
    flip: {
      zh: "把选中牌的两半对调，让另一半落在你点的那一格。也可以按 F 键。",
      en: "Swap the two halves of the selected domino. You can also press F."
    },
    reserve: {
      zh: "你的一堆牌。只有最上面这张可以打出或拿去开新堆，数字是这堆里还剩几张。",
      en: "One of your stacks. Only the top domino can be played or moved to a new stack, and the number is how many dominoes are left in it."
    },
    target: {
      zh: "选中的牌可以放下的位置。每个虚线框就是这张牌会占的两格，加号在牌的第一个半边上，点框内任意位置都会选中这个落点，然后在原地出现确认按钮。",
      en: "A place where the selected domino can go. Each dashed outline is the two squares that domino would cover, the plus sits on its first half, and tapping anywhere inside picks that spot and brings up the confirm buttons."
    },
    cell: {
      zh: "版图上的一格。没有牌时显示版图格子的氏族颜色和点数，有牌时显示最上面那一半的主人、点数和层数。右上角的数字是这一格的高度，没有数字表示还是空的版图格。",
      en: "One square of the board. Uncovered it shows the board square's clan colour and value. Covered it shows the top half's owner, value and level. The number in the corner is the height of this square, and no number means it is still a bare board square."
    },
    legend: {
      zh: "版图上每格右上角的数字是它的高度，叠牌时两半必须落在同一高度。",
      en: "The number in the corner of each square is its height. A stacked domino must rest on two halves of the same height."
    },
    player: {
      zh: "一位玩家的氏族、牌堆顶上的牌、剩余图腾(🗿)和此刻已经可见的得分。",
      en: "A player's clan, the dominoes on top of their stacks, their remaining totems (🗿) and the points they can already see."
    },
    totems: {
      zh: "你还没用掉的图腾(🗿)。放在刚打出的牌上可以锁住那张牌并按高度加分。",
      en: "Your unused totems (🗿). Place one on the domino you just played to lock it and score its height."
    },
    confirm_place: {
      zh: "把预览中的牌放下。",
      en: "Place the previewed domino."
    },
    confirm_totem: {
      zh: "放下这张牌并把图腾(🗿)放在牌的正中间，它的两半从此不能再被盖住。",
      en: "Place the domino and put your totem (🗿) in the middle of it. Its halves can never be covered again."
    },
    confirm_cancel: {
      zh: "取消这次落子，回到选牌。",
      en: "Cancel this placement and go back to choosing."
    },
    new_stack: {
      zh: "从这堆牌顶上拿一张放到旁边开一个新堆，并跳过本回合。",
      en: "Move the top domino of this stack beside it as a new stack and skip your turn."
    },
    new_stack_confirm: {
      zh: "确认开新堆，本回合不再出牌。",
      en: "Confirm the new stack. You play no domino this turn."
    },
    play_again: {
      zh: "确认已经看过终局得分。所有玩家都确认后，用同样的座位重新开一局。",
      en: "Confirm that you have read the final scores. Once everyone confirms, a new game starts with the same seats."
    }
  };

  let kumataHelpWidget = null;
  let kumataExplainWidget = null;

  function initKumataHelpExplain() {
    if (kumataHelpWidget || typeof window.obgCreateHelp !== "function") return;
    kumataHelpWidget = window.obgCreateHelp(KUMATA_HELP_CONFIG);
    kumataExplainWidget = window.obgCreateExplain({
      gameId: "kumata",
      attribute: "data-kumata-explain",
      explanations: KUMATA_EXPLAIN,
      button: kumataExplainButton,
      root: () => panel,
      bypass: ["#kumataHelpBtn", "#kumataExplainBtn"]
    });
    kumataHelpButton?.addEventListener("click", () => {
      kumataExplainWidget?.exit();
      kumataHelpWidget.open();
    });
    kumataExplainButton?.addEventListener("click", () => kumataExplainWidget?.toggle());
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initKumataHelpExplain);
  } else {
    initKumataHelpExplain();
  }

  let view = null;
  let signature = null;
  let selected = null;
  let orientation = "h";
  let flip = false;
  let chosen = null;
  let hovered = null;
  let newStackPick = null;
  let pending = false;
  let pendingTimer = null;
  let tipTimer = null;
  let flashTimer = null;
  let flashText = "";
  let rejectTimer = null;

  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
  ));
  const active = () => !panel.classList.contains("hidden") && currentGameType === "kumata";
  const player = (id) => view?.players.find((entry) => entry.player_id === id) || null;
  const playerName = (id) => player(id)?.name || "Player";
  const can = (type) => !pending && !!view?.legal_actions.includes(type);
  const ownTurn = () => !!view && !view.game_over && view.current_turn === view.you;
  const clanOf = (id) => view?.clans[id] || { name: id, symbol: "" };
  const emojiOf = (id) => CLAN_EMOJI[id] || "🐾";
  const clanName = (id) => (lang() === "en" ? clanOf(id).name : CLAN_ZH[id] || clanOf(id).name);
  const movesFor = (index) => view.legal_moves.filter((move) => move.stack === index);
  const currentMoves = () => (selected === null
    ? []
    : movesFor(selected).filter((move) => move.orientation === orientation && move.flip === flip));
  const stackTop = (index) => player(view.you)?.stacks[index]?.top || null;

  function hideTip() {
    clearTimeout(tipTimer);
    tooltip.classList.add("hidden");
  }

  function showTip(element, text) {
    if (kumataExplainWidget?.isActive() || !element || !active()) return;
    hideTip();
    tooltip.textContent = text || element.dataset.kumataTip;
    if (!tooltip.textContent) return;
    tooltip.classList.remove("hidden");
    const bounds = element.getBoundingClientRect();
    const tipBounds = tooltip.getBoundingClientRect();
    const left = Math.max(10, Math.min(innerWidth - tipBounds.width - 10, bounds.left + bounds.width / 2 - tipBounds.width / 2));
    const top = bounds.top - tipBounds.height - 8;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top >= 8 ? top : Math.min(innerHeight - tipBounds.height - 8, bounds.bottom + 8)}px`;
    tipTimer = setTimeout(hideTip, 3000);
  }

  function flash(text) {
    flashText = text;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashText = "";
      if (view) renderStatus();
    }, 2600);
    renderStatus();
  }

  function resetSelection() {
    selected = null;
    chosen = null;
    hovered = null;
    newStackPick = null;
    orientation = "h";
    flip = false;
  }

  function selectStack(index) {
    if (!ownTurn() || !can("place")) return;
    const moves = movesFor(index);
    if (!moves.length) {
      flash(tr("这张牌现在没有可放的位置。", "This domino has no legal spot right now."));
      return;
    }
    if (index === selected) {
      resetSelection();
    } else {
      selected = index;
      chosen = null;
      hovered = null;
      newStackPick = null;
      if (!moves.some((move) => move.orientation === orientation && move.flip === flip)) {
        orientation = moves[0].orientation;
        flip = moves[0].flip;
      }
    }
    hideTip();
    render();
  }

  function rotate() {
    if (selected === null || !can("place")) return;
    const other = orientation === "h" ? "v" : "h";
    const moves = movesFor(selected).filter((move) => move.orientation === other);
    if (!moves.length) {
      flash(tr("这张牌换个方向也没有可放的位置。", "This domino has no legal spot in the other direction."));
      return;
    }
    orientation = other;
    if (!moves.some((move) => move.flip === flip)) flip = moves[0].flip;
    chosen = null;
    hovered = null;
    render();
  }

  function flipDomino() {
    if (selected === null || !can("place")) return;
    if (!movesFor(selected).some((move) => move.orientation === orientation && move.flip === !flip)) {
      flash(tr("这个方向上对调两半后没有可放的位置。", "Swapping the halves leaves no legal spot in this direction."));
      return;
    }
    flip = !flip;
    chosen = null;
    hovered = null;
    render();
  }

  // Why a domino cannot start on this square, for feedback only. The server
  // still validates every move, so this never decides what is legal.
  function fitError(row, col, dir, swapped) {
    const values = stackTop(selected);
    if (!values) return "generic";
    const second = dir === "h" ? [row, col + 1] : [row + 1, col];
    if (second[0] >= 6 || second[1] >= 6) return "edge";
    const first = view.board[row][col];
    const other = view.board[second[0]][second[1]];
    if (first.level !== other.level) return "height";
    if (first.level > 0 && (first.totem || other.totem)) return "totem";
    if (first.level > 0 && first.domino === other.domino) return "same";
    const halves = swapped ? [values[1], values[0]] : [values[0], values[1]];
    const matches = (half, top) => half === null || top === null || half === top;
    if (!matches(halves[0], first.value) || !matches(halves[1], other.value)) return "value";
    return null;
  }

  function whyNot(row, col) {
    const reasons = {
      edge: tr("牌不能伸出版图。", "A domino cannot hang off the board."),
      height: tr("两半必须落在同一层。", "Both halves must rest on the same level."),
      totem: tr("有图腾的牌不能再被盖住。", "A domino locked by a totem cannot be covered."),
      same: tr("不能把下面一张牌整个盖住。", "You cannot cover a whole domino with one new domino."),
      value: tr("两半都要盖住相同的点数，空白可以盖任何东西。", "Both halves must cover matching values, and a blank half covers anything.")
    };
    const here = fitError(row, col, orientation, flip);
    if (here === null) return tr("这一格可以放，点它的虚线框。", "This spot is legal, so tap its dashed outline.");
    if (fitError(row, col, orientation, !flip) === null) {
      return tr("这一格可以放，但两半要对调。按 Flip 再点。", "It fits here with the halves swapped. Press Flip, then tap again.");
    }
    if (fitError(row, col, orientation === "h" ? "v" : "h", flip) === null) {
      return tr("这一格换个方向就能放。按 Rotate 再点。", "It fits here in the other direction. Press Rotate, then tap again.");
    }
    return reasons[here] || tr("这一格不能放这张牌。", "This domino cannot go there.");
  }

  function rejectSpot(row, col) {
    chosen = null;
    hovered = null;
    hideTip();
    flash(whyNot(row, col));
    render();
    const cell = cellsLayer.children[row * 6 + col];
    if (!cell) return;
    cell.classList.add("is-rejected");
    clearTimeout(rejectTimer);
    rejectTimer = setTimeout(() => cell.classList.remove("is-rejected"), 900);
  }

  function chooseTarget(key) {
    if (!can("place")) return;
    const [row, col] = key.split(",").map(Number);
    if (!currentMoves().some((move) => move.row === row && move.col === col)) return;
    chosen = { row, col };
    hideTip();
    render();
  }

  function previewMove() {
    const spot = chosen || hovered;
    if (selected === null || !spot) return null;
    return currentMoves().find((move) => move.row === spot.row && move.col === spot.col) || null;
  }

  function submit(action) {
    if (!action || pending || typeof sendAction !== "function") return;
    pending = true;
    hideTip();
    render();
    sendAction({ ...action });
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pending = false;
      if (view) render();
    }, 6000);
  }

  function confirmPlacement(withTotem) {
    const move = previewMove();
    if (!move || !can("place")) return;
    submit({ ...move, totem: withTotem });
  }

  function cellTip(cell) {
    const clan = clanName(cell.clan);
    if (cell.level === 0) {
      return cell.value === null
        ? tr(`版图空格（${clan}）。任何半边都可以盖住它，它本身不计分。`, `Blank board square of ${clan}. Any half may cover it and it scores nothing.`)
        : tr(`版图格：没被盖住时给${clan} ${cell.value} 分。`, `Board square: ${cell.value} point${cell.value === 1 ? "" : "s"} for ${clan} while it stays uncovered.`);
    }
    const owner = player(cell.owner);
    const name = owner ? owner.name : tr("玩家", "Player");
    const value = cell.value === null
      ? tr("空白", "blank")
      : tr(`${cell.value} 分`, `${cell.value} point${cell.value === 1 ? "" : "s"}`);
    const below = (cell.stack || []).slice(0, -1).map((entry, index) => (
      tr(`第 ${index + 1} 层 ${emojiOf(entry.clan)} ${halfText(entry.value)}`, `level ${index + 1} ${emojiOf(entry.clan)} ${halfText(entry.value)}`)
    )).join(tr("，", ", "));
    return tr(`${name} 的半牌，${value}，在第 ${cell.level} 层${cell.totem ? "，被图腾锁定" : ""}。`,
      `${name}'s ${value} half on level ${cell.level}${cell.totem ? ", locked by a totem" : ""}.`)
      + (below ? tr(` 下面：${below}。`, ` Underneath: ${below}.`) : "");
  }

  function faceHtml(cell, extra) {
    const value = cell.value === null ? "" : cell.value;
    const level = cell.level > 0 ? `<span class="kumata-level">${cell.level}</span>` : "";
    const depth = cell.level > 0 ? ` kumata-depth-${Math.min(cell.level, 8)}` : "";
    return `<span class="kumata-face kumata-clan-${escape(cell.clan)} ${cell.level ? "is-half" : "is-square"}${depth}${extra ? " " + extra : ""}" style="--kumata-depth:${cell.level}">`
      + `<span class="kumata-mark">${escape(clanOf(cell.clan).symbol)}</span><span class="kumata-value">${value}</span>${level}</span>`;
  }

  function dominoHtml(values, clan, extra, level) {
    const chip = level ? `<span class="kumata-level">${level}</span>` : "";
    const halves = (values || [null, null]).map((value) => (
      `<span class="kumata-face kumata-clan-${escape(clan)} is-half ${extra || ""}"><span class="kumata-value">${value === null ? "" : value}</span>${chip}</span>`
    )).join("");
    return `<span class="kumata-domino">${halves}</span>`;
  }

  function visibleDominoes() {
    const map = new Map();
    view.board.forEach((line, row) => line.forEach((cell, col) => {
      if (cell.level === 0) return;
      const entry = map.get(cell.domino) || { id: cell.domino, cells: [], totem: cell.totem };
      entry.cells.push([row, col]);
      map.set(cell.domino, entry);
    }));
    return [...map.values()];
  }

  function spanStyle(first, second) {
    if (!second) return `grid-row:${first[0] + 1};grid-column:${first[1] + 1}`;
    return first[0] === second[0]
      ? `grid-row:${first[0] + 1};grid-column:${first[1] + 1} / span 2`
      : `grid-row:${first[0] + 1} / span 2;grid-column:${first[1] + 1}`;
  }

  function renderBoard() {
    const lastId = view.last_move?.type === "place" ? view.last_move.domino : null;
    cellsLayer.innerHTML = view.board.map((line, row) => line.map((cell, col) => {
      const tip = cellTip(cell);
      return `<div class="kumata-cell" data-kumata-cell="${row},${col}" tabindex="0" data-kumata-tip="${escape(tip)}" data-kumata-explain="cell" aria-label="${escape(tip)}">${faceHtml(cell)}</div>`;
    }).join("")).join("");

    framesLayer.innerHTML = visibleDominoes().map((entry) => {
      const [first, second] = entry.cells;
      const classes = ["kumata-frame"];
      if (entry.totem) classes.push("is-locked");
      if (entry.id === lastId) classes.push("is-last");
      const totem = entry.totem ? '<span class="kumata-totem">🗿</span>' : "";
      return `<div class="${classes.join(" ")}" style="${spanStyle(first, second)}">${totem}</div>`;
    }).join("");

    const moves = currentMoves();
    targetsLayer.classList.toggle("is-dense", moves.length > 12);
    // One outline per legal placement, covering the whole 1x2 footprint. Footprints
    // come in row-major order, so each one is the topmost target on its own first
    // square and a tap there always picks the placement that starts on it.
    targetsLayer.innerHTML = moves.map((move) => {
      const isChosen = chosen && chosen.row === move.row && chosen.col === move.col;
      const second = move.orientation === "h" ? [move.row, move.col + 1] : [move.row + 1, move.col];
      const classes = ["kumata-target"];
      if (move.orientation === "v") classes.push("is-vertical");
      if (isChosen) classes.push("is-chosen");
      const label = tr(`放在第 ${move.row + 1} 行，第 ${move.col + 1} 和 ${move.col + 2} 列`, `Place on row ${move.row + 1}, columns ${move.col + 1} and ${move.col + 2}`);
      const verticalLabel = tr(`放在第 ${move.col + 1} 列，第 ${move.row + 1} 和 ${move.row + 2} 行`, `Place on column ${move.col + 1}, rows ${move.row + 1} and ${move.row + 2}`);
      return `<button type="button" class="${classes.join(" ")}" style="${spanStyle([move.row, move.col], second)}" data-kumata-target="${move.row},${move.col}" data-kumata-explain="target" aria-label="${move.orientation === "h" ? label : verticalLabel}"></button>`;
    }).join("");

    renderGhost();
  }

  function renderGhost() {
    const move = previewMove();
    if (!move) {
      ghostLayer.innerHTML = "";
      return;
    }
    const values = stackTop(selected);
    if (!values) {
      ghostLayer.innerHTML = "";
      return;
    }
    const halves = move.flip ? [values[1], values[0]] : [values[0], values[1]];
    const clan = player(view.you).clan;
    const level = view.board[move.row][move.col].level + 1;
    const second = move.orientation === "h" ? [move.row, move.col + 1] : [move.row + 1, move.col];
    ghostLayer.innerHTML = `<div class="kumata-ghost${move.orientation === "h" ? "" : " is-vertical"}" style="${spanStyle([move.row, move.col], second)}">${dominoHtml(halves, clan, "is-ghost", level)}</div>`;
  }

  function renderConfirm() {
    const placement = previewMove();
    const viewer = player(view.you);
    const showPlacement = !!placement && !!chosen && can("place");
    const showNewStack = newStackPick !== null && can("new_stack");
    confirmBox.classList.toggle("hidden", !showPlacement && !showNewStack);
    if (!showPlacement && !showNewStack) {
      confirmBox.replaceChildren();
      confirmBox.removeAttribute("style");
      return;
    }
    if (showPlacement) {
      const values = stackTop(selected);
      const halves = placement.flip ? [values[1], values[0]] : [values[0], values[1]];
      const level = Math.max(view.board[placement.row][placement.col].level, 0) + 1;
      const describe = halfText;
      const totemButton = viewer.totems > 0
        ? '<button type="button" class="kumata-primary" data-kumata-confirm="totem" data-kumata-explain="confirm_totem">✓ + 🗿</button>'
        : "";
      const line = tr(`第 ${level} 层 · 盖住 ${describe(halves[0])} 和 ${describe(halves[1])}`, `Level ${level} · covers ${describe(halves[0])} and ${describe(halves[1])}`);
      confirmBox.innerHTML = `<div class="kumata-confirm-card"><span class="kumata-confirm-text">${line}</span>`
        + `<div class="kumata-confirm-buttons"><button type="button" class="kumata-primary" data-kumata-confirm="place" data-kumata-explain="confirm_place">${tr("✓ 放下", "✓ Place")}</button>${totemButton}`
        + `<button type="button" data-kumata-confirm="cancel" data-kumata-explain="confirm_cancel" aria-label="${tr("取消", "Cancel")}">✕</button></div></div>`;
      const cells = placement.orientation === "h"
        ? [[placement.row, placement.col], [placement.row, placement.col + 1]]
        : [[placement.row, placement.col], [placement.row + 1, placement.col]];
      placeConfirm(cells.map(([row, col]) => cellsLayer.children[row * 6 + col]));
      return;
    }
    const ask = tr("把这堆顶上的牌放到旁边开一个新堆？本回合跳过。", "Set this pile's top domino aside as a new pile? You skip this turn.");
    confirmBox.innerHTML = `<div class="kumata-confirm-card"><span class="kumata-confirm-text">${ask}</span>`
      + `<div class="kumata-confirm-buttons"><button type="button" class="kumata-primary" data-kumata-confirm="new_stack" data-kumata-explain="new_stack_confirm">${tr("✓ 开新堆", "✓ New pile")}</button>`
      + `<button type="button" data-kumata-confirm="cancel" data-kumata-explain="confirm_cancel" aria-label="${tr("取消", "Cancel")}">✕</button></div></div>`;
    const stackButton = reserveBox.querySelector(`[data-kumata-stack="${newStackPick}"]`);
    placeConfirm(stackButton ? [stackButton] : []);
  }

  function placeConfirm(anchors) {
    if (!anchors.length) return;
    const areaBounds = panel.getBoundingClientRect();
    const centreY = (first, second) => (first + second) / 2 - areaBounds.top;
    const rects = anchors.map((node) => node.getBoundingClientRect());
    const left = Math.min(...rects.map((rect) => rect.left));
    const right = Math.max(...rects.map((rect) => rect.right));
    const top = Math.min(...rects.map((rect) => rect.top));
    const bottom = Math.max(...rects.map((rect) => rect.bottom));
    const box = confirmBox.getBoundingClientRect();
    const gap = 6;
    const centreX = (left + right) / 2 - areaBounds.left;
    const clampX = (value) => Math.max(0, Math.min(Math.max(0, areaBounds.width - box.width), value));
    const clampY = (value) => Math.max(0, Math.min(Math.max(0, areaBounds.height - box.height), value));
    // Keep the footprint itself visible: sit below it, then above, then beside it.
    const below = bottom - areaBounds.top + gap;
    const above = top - areaBounds.top - box.height - gap;
    const beside = right - areaBounds.left + gap;
    const before = left - areaBounds.left - box.width - gap;
    const fitsY = (value) => value >= 0 && value + box.height <= areaBounds.height;
    const fitsX = (value) => value >= 0 && value + box.width <= areaBounds.width;
    let x = clampX(centreX - box.width / 2);
    let y = clampY((top + bottom) / 2 - areaBounds.top - box.height / 2);
    if (fitsY(below)) y = below;
    else if (fitsY(above)) y = above;
    else if (fitsX(beside)) {
      x = beside;
      y = clampY(centreY(top, bottom) - box.height / 2);
    } else if (fitsX(before)) {
      x = before;
      y = clampY(centreY(top, bottom) - box.height / 2);
    }
    confirmBox.style.left = `${x}px`;
    confirmBox.style.top = `${y}px`;
  }

  function renderPlayers() {
    playersBox.innerHTML = view.players.map((entry) => {
      const isCurrent = !view.game_over && entry.player_id === view.current_turn;
      const classes = ["kumata-player"];
      if (isCurrent) classes.push("is-current");
      if (entry.player_id === view.you) classes.push("is-you");
      if (view.winner.includes(entry.player_id)) classes.push("is-winner");
      const stacks = entry.stacks.map((stack) => {
        if (!stack.top) return '<span class="kumata-mini is-empty" aria-hidden="true">—</span>';
        const tip = tr(`顶牌 ${halfText(stack.top[0])} 和 ${halfText(stack.top[1])}，这堆还剩 ${stack.count} 张。`,
          `Top domino ${halfText(stack.top[0])} and ${halfText(stack.top[1])}. ${stack.count} domino${stack.count === 1 ? "" : "es"} left in this stack.`);
        return `<span class="kumata-mini" tabindex="0" data-kumata-tip="${escape(tip)}">${dominoHtml(stack.top, entry.clan)}<b>×${stack.count}</b></span>`;
      }).join("");
      const totems = `🗿×${entry.totems}`;
      const tip = tr(`${entry.name} 使用${clanName(entry.clan)}，现在能看到 ${entry.visible} 分。`,
        `${entry.name} plays ${clanName(entry.clan)} and can see ${entry.visible} point${entry.visible === 1 ? "" : "s"} right now.`);
      const score = view.game_over ? view.scores[entry.player_id].total : entry.visible;
      const scoreTip = view.game_over
        ? tr("最终总分，含图腾加分和未用图腾的罚分。", "Final total, including totems and unused totem penalties.")
        : tr("这位玩家现在在版图上已经能看到的分数。", "Points this player can already see on the board.");
      return `<div class="${classes.join(" ")}" tabindex="0" data-kumata-explain="player" data-kumata-tip="${escape(tip)}">`
        + `<div class="kumata-player-head"><span class="kumata-clan-badge kumata-clan-${escape(entry.clan)}">${emojiOf(entry.clan)}</span>`
        + `<span class="kumata-player-name">${escape(entry.name)}${entry.is_bot ? " · AI" : ""}${entry.player_id === view.you ? tr(" · 你", " · You") : ""}</span>`
        + `<span class="kumata-player-score" tabindex="0" data-kumata-tip="${escape(scoreTip)}">${score}</span></div>`
        + `<div class="kumata-player-stacks">${stacks}<span class="kumata-totem-count" tabindex="0" data-kumata-tip="${escape(tr("还剩的图腾。终局时每个没用的图腾扣 1 分。", "Totems still in reserve. Each unused totem costs 1 point at the end."))}">${totems}</span></div></div>`;
    }).join("");
  }

  function renderReserve() {
    const viewer = player(view.you);
    if (!viewer) {
      reserveBox.innerHTML = `<span class="kumata-note">${tr("观战中 · 所有牌堆都是公开的。", "Spectating · every reserve is public.")}</span>`;
      reserveTitle.textContent = tr("你的牌堆", "Your reserve");
      totemsLabel.textContent = "";
      rotateButton.disabled = true;
      flipButton.disabled = true;
      return;
    }
    const left = viewer.stacks.reduce((total, stack) => total + stack.count, 0);
    reserveTitle.textContent = tr(`你的牌堆 · 共 ${left} 张`, `Your reserve · ${left} left`);
    totemsLabel.textContent = viewer.totems > 0 ? `🗿 × ${viewer.totems}` : tr("图腾已用完", "No totem left");
    const mustOpen = ownTurn() && can("new_stack");
    const mayPlace = ownTurn() && can("place");
    reserveBox.innerHTML = viewer.stacks.map((stack, index) => {
      if (!stack.top) return "";
      const playable = mayPlace && movesFor(index).length > 0;
      const openable = mustOpen && stack.count >= 2;
      const enabled = playable || openable;
      const classes = ["kumata-stack"];
      if (selected === index) classes.push("is-selected");
      if (newStackPick === index) classes.push("is-selected");
      if (mayPlace && !playable) classes.push("is-blocked");
      const label = tr(`${halfText(stack.top[0])} 和 ${halfText(stack.top[1])}，这堆还剩 ${stack.count} 张`, `${halfText(stack.top[0])} and ${halfText(stack.top[1])}, ${stack.count} left`);
      return `<button type="button" class="${classes.join(" ")}" data-kumata-stack="${index}" data-kumata-explain="${openable ? "new_stack" : "reserve"}" aria-pressed="${selected === index}"${enabled ? "" : " disabled"}>`
        + `${dominoHtml(stack.top, viewer.clan)}<b>×${stack.count}</b><span class="kumata-stack-label">${escape(label)}</span></button>`;
    }).join("") || `<span class="kumata-note">${tr("你的牌已经全部打出。", "Your reserve is empty.")}</span>`;
    rotateButton.disabled = selected === null || !can("place");
    flipButton.disabled = selected === null || !can("place");
  }

  function hintText() {
    if (!view) return "";
    if (flashText) return flashText;
    if (pending) return tr("正在发送…", "Sending move…");
    if (view.game_over) return tr("终局得分在下方，所有人确认后才会重开。", "Final scores are below. Everyone confirms before a rematch.");
    if (!ownTurn()) return tr(`等待 ${playerName(view.current_turn)} 行动。`, `Waiting for ${playerName(view.current_turn)}.`);
    if (can("new_stack")) {
      return tr("你牌堆顶上的牌都放不下。点一个还有 2 张以上牌的牌堆，把它顶上的牌放到旁边开一个新堆，本回合跳过。",
        "None of your top dominoes fits. Tap a pile with 2 or more dominoes to set its top domino aside as a new pile. You skip this turn.");
    }
    if (selected === null) return tr("先从牌堆里选一张牌，再点版图上虚线框出的位置。", "Pick a domino from your reserve, then tap a dashed outline on the board.");
    if (chosen) return tr("在版图旁确认，或点别处取消。", "Confirm next to the board, or tap elsewhere to cancel.");
    const count = currentMoves().length;
    if (!count) return tr("这张牌在当前方向没有可放的位置。", "No spot for this domino in this position.");
    return tr(`这张牌有 ${count} 个可放的位置。`, `${count} legal spot${count === 1 ? "" : "s"} for this domino.`);
  }

  function renderStatus() {
    if (!view) return;
    if (view.game_over) {
      turnLabel.textContent = tr("对局结束", "Game over");
    } else if (ownTurn()) {
      turnLabel.textContent = tr("轮到你", "Your turn");
    } else {
      turnLabel.textContent = tr(`轮到 ${playerName(view.current_turn)}`, `${playerName(view.current_turn)}'s turn`);
    }
    hintLabel.textContent = hintText();
  }

  function renderResult() {
    resultBox.classList.toggle("hidden", !view.game_over);
    if (!view.game_over) {
      resultBox.replaceChildren();
      return;
    }
    const winners = view.winner.map(playerName);
    const title = winners.length > 1
      ? tr(`${winners.join(" 和 ")} 并列获胜！`, `${winners.join(" & ")} share the win!`)
      : tr(`${winners[0] || "无人"} 获胜！`, `${winners[0] || "Nobody"} wins!`);
    const reason = view.result_reason === "no_reserve"
      ? tr(`${playerName(view.ended_by)} 已经没有牌了，对局立刻结束。`, `${playerName(view.ended_by)} had no dominoes left, so the game ended at once.`)
      : tr(`${playerName(view.ended_by)} 既放不了牌也开不了新堆，对局立刻结束。`, `${playerName(view.ended_by)} could not place a domino or open a new pile, so the game ended at once.`);
    const cards = view.players.map((entry) => {
      const score = view.scores[entry.player_id];
      const classes = ["kumata-score-card"];
      if (view.winner.includes(entry.player_id)) classes.push("is-winner");
      if (entry.player_id === view.you) classes.push("is-you");
      const row = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
      return `<div class="${classes.join(" ")}"><div class="kumata-score-head"><span class="kumata-clan-badge kumata-clan-${escape(entry.clan)}">${emojiOf(entry.clan)}</span>`
        + `<b>${escape(entry.name)}${entry.player_id === view.you ? tr(" · 你", " · You") : ""}</b><span class="kumata-score-total">${score.total}</span></div>`
        + `<dl class="kumata-score-rows">${row(tr("版图格", "Board squares"), score.board)}${row(tr("场上的牌", "Dominoes in play"), score.play)}${row(tr("牌堆顶牌", "Reserve tops"), score.reserve)}`
        + `${row(tr("图腾高度", "Totem height"), score.totem)}${row(tr("未用图腾", "Unused totems"), score.penalty)}</dl></div>`;
    }).join("");
    const ready = view.rematch_ready.includes(view.you);
    const waiting = view.rematch_ready.length;
    const button = view.you
      ? `<button type="button" id="kumataPlayAgain" class="kumata-primary" data-kumata-explain="play_again"${ready || !can("play_again") ? " disabled" : ""}>${ready ? tr("已确认 ✓", "Ready ✓") : tr("✓ 确认并再来一局", "✓ Confirm & Play Again")}</button>`
      : "";
    resultBox.innerHTML = `<strong>${escape(title)}</strong><span class="kumata-result-reason">${escape(reason)}</span>`
      + `<div class="kumata-score-cards">${cards}</div>${button}`
      + `<span class="kumata-result-ready">${tr(`${waiting} / ${view.players.length} 已确认。`, `${waiting} of ${view.players.length} confirmed.`)}</span>`;
  }

  function renderLog() {
    const previous = logBox.scrollTop;
    const atBottom = logBox.scrollHeight - logBox.clientHeight - previous < 12;
    logBox.innerHTML = view.history.map((entry) => {
      const name = escape(playerName(entry.player_id));
      let text = tr("结束了对局", "ended the game");
      if (entry.type === "place") {
        const values = entry.values.map(halfText).join(tr(" 和 ", " and "));
        text = tr(`在第 ${entry.level} 层放下 ${values}${entry.totem ? "，并放上图腾" : ""}`,
          `placed ${values} on level ${entry.level}${entry.totem ? " with the totem" : ""}`);
      } else if (entry.type === "new_stack") {
        text = tr("开了一个新堆", "opened a new pile");
      }
      return `<li class="${entry.player_id === view.you ? "is-you" : ""}">T${entry.turn} · ${name} ${escape(text)}</li>`;
    }).join("");
    logBox.scrollTop = atBottom ? logBox.scrollHeight : previous;
  }

  function render() {
    if (!view) return;
    legendLabel.textContent = tr("右上角数字 = 层数 · 没有数字 = 空的版图格", "Corner number = level · no number = bare board square");
    legendLabel.dataset.kumataTip = tr("右上角的数字是这一格叠了几层。叠牌时两半必须落在同一层。", "The corner number is how many halves are stacked on this square. A stacked domino must rest on two halves of the same level.");
    renderStatus();
    renderPlayers();
    renderReserve();
    renderBoard();
    renderConfirm();
    renderResult();
    renderLog();
  }

  function tapGuard(element, handler) {
    let gesture = null;
    let swallow = false;
    element.addEventListener("pointerdown", (event) => {
      swallow = false;
      if (event.button !== 0 || !event.isPrimary) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    });
    element.addEventListener("pointermove", (event) => {
      if (gesture && gesture.id === event.pointerId
        && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) gesture.moved = true;
    });
    const finish = (event) => {
      if (!gesture || (event && gesture.id !== event.pointerId)) return;
      const ended = gesture;
      gesture = null;
      swallow = ended.moved || (event.type === "pointerup" && !element.contains(event.target));
    };
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", () => { gesture = null; });
    element.addEventListener("click", (event) => {
      if (swallow) {
        swallow = false;
        return;
      }
      handler(event);
    });
  }

  tapGuard(area, (event) => {
    const target = event.target.closest("[data-kumata-target]");
    if (target) {
      chooseTarget(target.dataset.kumataTarget);
      return;
    }
    if (event.target.closest("#kumataConfirm")) return;
    const cell = event.target.closest("[data-kumata-cell]");
    if (cell && selected !== null) {
      // Trying an illegal square keeps the domino selected and says why it fails.
      const [row, col] = cell.dataset.kumataCell.split(",").map(Number);
      rejectSpot(row, col);
      return;
    }
    if (cell && newStackPick === null) {
      showTip(cell);
      return;
    }
    if (selected !== null || newStackPick !== null) {
      resetSelection();
      render();
    }
  });

  targetsLayer.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    const target = event.target.closest("[data-kumata-target]");
    if (!target || chosen) return;
    const [row, col] = target.dataset.kumataTarget.split(",").map(Number);
    hovered = { row, col };
    renderGhost();
  });
  targetsLayer.addEventListener("pointerout", (event) => {
    if (event.pointerType === "touch" || chosen) return;
    if (event.target.closest("[data-kumata-target]") && !event.target.contains(event.relatedTarget)) {
      hovered = null;
      renderGhost();
    }
  });

  tapGuard(reserveBox, (event) => {
    const button = event.target.closest("[data-kumata-stack]");
    if (!button || button.disabled) return;
    const index = Number(button.dataset.kumataStack);
    if (can("new_stack")) {
      newStackPick = newStackPick === index ? null : index;
      selected = null;
      chosen = null;
      render();
      return;
    }
    selectStack(index);
  });

  confirmBox.addEventListener("click", (event) => {
    const button = event.target.closest("[data-kumata-confirm]");
    if (!button) return;
    const kind = button.dataset.kumataConfirm;
    if (kind === "cancel") {
      chosen = null;
      newStackPick = null;
      render();
    } else if (kind === "place") {
      confirmPlacement(false);
    } else if (kind === "totem") {
      confirmPlacement(true);
    } else if (kind === "new_stack" && newStackPick !== null && can("new_stack")) {
      submit({ type: "new_stack", stack: newStackPick });
    }
  });

  resultBox.addEventListener("click", (event) => {
    if (event.target.closest("#kumataPlayAgain") && can("play_again")) submit({ type: "play_again" });
  });

  rotateButton.addEventListener("click", rotate);
  flipButton.addEventListener("click", flipDomino);

  panel.addEventListener("pointerover", (event) => {
    // A rejection message owns the status line while it is showing.
    if (event.pointerType === "touch" || flashText) return;
    const target = event.target.closest("[data-kumata-tip]");
    if (target && !target.closest("button")) showTip(target);
  });
  panel.addEventListener("pointerout", (event) => {
    const target = event.target.closest("[data-kumata-tip]");
    if (target && !target.contains(event.relatedTarget)) hideTip();
  });
  panel.addEventListener("focusin", (event) => {
    if (event.target.dataset?.kumataTip) showTip(event.target);
  });

  document.addEventListener("obg:help-lang", () => {
    if (view) render();
  });

  document.addEventListener("keydown", (event) => {
    if (!active() || !view) return;
    if (event.key === "Escape") {
      hideTip();
      if (selected !== null || newStackPick !== null) {
        resetSelection();
        render();
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (key === "r" && selected !== null) {
      event.preventDefault();
      rotate();
    } else if (key === "f" && selected !== null) {
      event.preventDefault();
      flipDomino();
    } else if (event.key === "Enter" && chosen) {
      event.preventDefault();
      confirmPlacement(false);
    }
  }, true);

  new ResizeObserver(() => {
    if (view && active() && !confirmBox.classList.contains("hidden")) renderConfirm();
  }).observe(board);

  function clear() {
    clearTimeout(pendingTimer);
    clearTimeout(flashTimer);
    clearTimeout(rejectTimer);
    hideTip();
    resetSelection();
    pending = false;
    flashText = "";
    view = null;
    signature = null;
    [cellsLayer, framesLayer, ghostLayer, targetsLayer, playersBox, reserveBox, resultBox, logBox, confirmBox]
      .forEach((node) => node.replaceChildren());
    confirmBox.classList.add("hidden");
    confirmBox.removeAttribute("style");
    resultBox.classList.add("hidden");
    turnLabel.textContent = tr("等待开始", "Waiting to start");
    hintLabel.textContent = "";
    totemsLabel.textContent = "";
    reserveTitle.textContent = tr("你的牌堆", "Your reserve");
    legendLabel.textContent = "";
    rotateButton.disabled = true;
    flipButton.disabled = true;
  }

  window.renderKumataGameState = (data) => {
    if (!data?.view || currentGameType !== "kumata"
      || (data.room_id && data.room_id !== currentRoomState?.room_id)) return;
    const next = data.view;
    const nextSignature = JSON.stringify([data.room_id, next.you, next.revision]);
    if (signature !== nextSignature) {
      resetSelection();
      hideTip();
      flashText = "";
    }
    signature = nextSignature;
    view = next;
    pending = false;
    clearTimeout(pendingTimer);
    render();
  };

  window.showKumataHeaderActions = (visible) => {
    document.getElementById("kumataHeaderActions").style.display = visible ? "flex" : "none";
    if (!visible) clear();
  };
  window.clearKumataState = clear;

  if (typeof socket !== "undefined") {
    socket.on("system:error", () => {
      if (pending) {
        pending = false;
        clearTimeout(pendingTimer);
        if (view) render();
      }
    });
    socket.on("disconnect", () => {
      pending = false;
      clearTimeout(pendingTimer);
      resetSelection();
      if (view) render();
    });
    socket.on("room:state", (room) => {
      if (room.game_type !== "kumata" || room.status === "lobby"
        || (signature && JSON.parse(signature)[0] !== room.room_id)) clear();
    });
  }

  function sync() {
    if (typeof lastGameStatePayload !== "undefined"
      && lastGameStatePayload?.game_type === "kumata"
      && currentRoomState?.room_id === lastGameStatePayload.room_id) {
      window.renderKumataGameState(lastGameStatePayload);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
