/* Pack & Stack (搬家达人) — game interface.
 * Globals: renderPackStackGameState, showPackStackHeaderActions,
 * getPackStackConfig, updatePackStackConfigUI.
 */
(function () {
  "use strict";

  const GAME_ID = "pack_stack";
  const PREFIX = "packStack";
  const CLASS = "ps";
  const ATTR = "data-ps-explain";
  const ROWS = 3;
  const COLS = 5;
  const AXES = ["x", "y", "z"];
  const AXIS_LABEL = { x: "Across", y: "Down", z: "Upright" };
  const SEAT_COLORS = ["#e0524c", "#2f7fd1", "#2f9e62", "#d99a1c", "#8b55c9", "#0f9bb5"];
  const FIGURES = "/static/assets/pack_stack/";
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));

  const figure = (name, altZh, altEn, zh) =>
    "<figure class=\"ps-help-figure " + (zh ? "ps-help-desktop" : "ps-help-mobile") + "\"><img src=\"" + FIGURES + name + ".png?v=1\" alt=\""
    + escape(zh ? altZh : altEn) + "\"></figure>";

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "搬家达人", en: "Pack & Stack" },
    basic: {
      win: {
        zh: "每轮结束后按空位和没装上车的货物扣分，扣得最少的人额外得 10 分。有人分数归零后游戏结束，剩分最多的人获胜。",
        en: "After each round you lose points for empty spaces and cargo left outside, and the lowest penalty earns 10 points. The game ends once somebody reaches zero, and the most points wins.",
      },
      turn: {
        zh: "每轮先掷骰子拿木条，再轮流从别人面前的车卡里挑一辆或抽牌堆，最后所有人同时装车，装完点 Done loading。",
        en: "Each round you roll dice for wooden bars, take turns picking a truck from another player's offer or the deck, then everyone packs at the same time and presses Done loading.",
      },
      key: {
        zh: "车厢空位每格扣 1 分，没装上车的木条每格扣 2 分，所以先装长木条，再把空位填满。",
        en: "An empty space costs 1 point and a bar left outside costs 2 per cube, so place the long bars first and then fill the gaps.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>下图是选车阶段的界面，图上的编号对应下面的说明。</p>"
            + figure("help_pick_desktop", "电脑端选车阶段各位置的编号图", "", true)
            + figure("help_pick_mobile", "", "手机端选车阶段各位置的编号图", false)
            + "<ol class=\"ps-help-legend\"><li>状态条，显示第几轮、当前阶段、牌堆张数和本轮奖励。</li><li>Hint、Help 和 Explain 三个按钮。</li><li>你的货物，五种长度的木条和各自的数量。</li><li>别人面前的车卡。每张卡显示车主、车厢形状、有几层高和总格数。</li><li>牌堆，车卡背朝上，抽到哪辆不确定。</li><li>玩家列表，显示每个人的分数、当前的车和装车进度。</li></ol>"
            + "<p>每轮分三步。第一步所有人掷五颗骰子，骰子上的数字就是你这轮拿到的五种木条数量（3）。第二步按顺序轮流选车：点一张别人面前的车卡（4），再点蒙版上的 Take 确认，或者点牌堆（5）盲抽一张。不能拿自己面前的车卡，最后一个选车的人只能抽牌堆。3 到 4 人时每人面前有 2 张车卡，5 到 6 人时每人 1 张。</p>"
            + "<p>第三步是装车阶段，界面见下图。</p>"
            + figure("help_load_desktop", "电脑端装车阶段各位置的编号图", "", true)
            + figure("help_load_mobile", "", "手机端装车阶段各位置的编号图", false)
            + "<ol class=\"ps-help-legend\"><li>你的货物。点一种木条选中它，再点车厢里发绿光的格子放下。</li><li>车厢俯视图。每个格子是一列，木条从下往上堆。</li><li>已经装进去的木条，上面的数字是它的长度，颜色和货物条一致。</li><li>朝向按钮：Across 横着放，Down 竖着放，Upright 立起来放。</li><li>刚放下的那根木条可以用方向按钮移动、用 Rotate 旋转，也可以 Undo 撤回或 Unload all 全部卸下。</li><li>装车统计：已装格数、空位扣分和没装上的货物扣分。</li></ol>"
            + "<p>装好后点 Done loading。等所有人都点完，这一轮结算。结算面板（见下图）会列出每个人的空位、剩余货物和扣分，所有玩家都点 Next Round 之后才会开始下一轮。</p>"
            + figure("help_review_desktop", "电脑端结算面板各位置的编号图", "", true)
            + figure("help_review_mobile", "", "手机端结算面板各位置的编号图", false)
            + "<ol class=\"ps-help-legend\"><li>结算面板的标题和计分规则。</li><li>每位玩家的得分明细，你自己的那一行会高亮。</li><li>确认按钮，所有玩家确认后才进入下一轮。</li><li>本轮所有人的车厢，方便比较谁装得更满。</li></ol>",
          en: "<p>The picture below shows the truck draft, and the numbers on it match the list that follows.</p>"
            + figure("help_pick_desktop", "", "Numbered map of the truck draft on a desktop screen", true)
            + figure("help_pick_mobile", "", "Numbered map of the truck draft on a phone", false)
            + "<ol class=\"ps-help-legend\"><li>Status bar with the round number, the current phase, the deck size and the round bonus.</li><li>The Hint, Help and Explain buttons.</li><li>Your cargo: bars of five lengths with the count of each.</li><li>Truck cards offered by other players. Each card shows its owner, the truck shape, how many levels high it is and its total spaces.</li><li>The deck. Truck cards are face down, so a draw is a surprise.</li><li>The players list with points, current truck and loading progress.</li></ol>"
            + "<p>A round has three steps. First everyone rolls five dice, and the numbers are how many bars of each length you get (3). Second, players pick trucks in turn order: tap a truck card offered by another player (4) and then Take on the overlay, or tap the deck (5) to draw blind. You may not take your own cards, and the last player to pick must draw from the deck. With 3 or 4 players each player offers 2 truck cards, with 5 or 6 players each offers 1.</p>"
            + "<p>Third comes loading, shown below.</p>"
            + figure("help_load_desktop", "", "Numbered map of the loading phase on a desktop screen", true)
            + figure("help_load_mobile", "", "Numbered map of the loading phase on a phone", false)
            + "<ol class=\"ps-help-legend\"><li>Your cargo. Tap a bar to select it, then tap a green cell in the truck bed to place it.</li><li>The truck bed seen from above. Every square is one column and bars stack from the floor up.</li><li>Bars already loaded. The number is the bar length and the colour matches the cargo strip.</li><li>Orientation buttons: Across, Down or Upright.</li><li>The bar you just placed can be moved with the arrow buttons and turned with Rotate. Undo takes it back and Unload all empties the truck.</li><li>Loading totals: spaces filled, empty spaces and the penalty for cargo left outside.</li></ol>"
            + "<p>Press Done loading when you are finished. Once everybody has pressed it the round is scored. The scoring panel (below) lists empty spaces, leftover cargo and penalties for each player, and the next round starts only after every player presses Next Round.</p>"
            + figure("help_review_desktop", "", "Numbered map of the scoring panel on a desktop screen", true)
            + figure("help_review_mobile", "", "Numbered map of the scoring panel on a phone", false)
            + "<ol class=\"ps-help-legend\"><li>The scoring panel heading and the scoring rule.</li><li>One row of detail per player. Your own row is highlighted.</li><li>The confirm button. The game continues only after every player confirms.</li><li>Every truck as loaded this round, so you can compare how full they are.</li></ol>",
        },
      },
      {
        id: "rules",
        label: { zh: "选车与装车", en: "Trucks and loading" },
        html: {
          zh: "<p><strong>货物</strong>：五颗骰子分别对应长度 1 到 5 的木条，掷出的数字就是这种木条的数量，没掷到就是 0。整盒木条共 96 根（长度 1 有 30 根，2 有 24 根，3 有 18 根，4 有 12 根，5 有 12 根）。</p>"
            + "<p><strong>车卡</strong>：牌堆共 30 张。车卡决定车厢的形状和层高，层高从 1 层到 4 层不等。车卡上的斜线格表示那里没有车厢，木条不能放上去。</p>"
            + "<p><strong>选车</strong>：只能从别人面前的车卡里拿，或者从牌堆顶盲抽，不能拿自己面前的车卡。最后一个选车的人只能抽牌堆。本轮没人要的车卡进弃牌堆，牌堆摸空时把弃牌堆洗回来。</p>"
            + "<p><strong>装车</strong>：木条有三种放法。Across 横着放，占同一行里相邻的格子。Down 竖着放，占同一列里相邻的格子。Upright 立起来放，叠在同一格的层上。横放或竖放的木条下面必须一样平，不能悬空。任何木条都不能超出一列的层高。点 Done loading 之前可以随便调整。</p>",
          en: "<p><strong>Cargo</strong>: the five dice match bar lengths 1 to 5, and the number rolled is how many bars of that length you get, including zero. The box holds 96 bars in total (30 of length 1, 24 of length 2, 18 of length 3, 12 of length 4 and 12 of length 5).</p>"
            + "<p><strong>Truck cards</strong>: the deck has 30 cards. A card sets the shape of the truck bed and how many levels high it is, from 1 to 4 levels. Hatched squares are not part of the bed and cannot hold bars.</p>"
            + "<p><strong>Picking</strong>: you take a truck from another player's offer or draw blind from the deck. You may never take your own cards. The last player to pick must draw from the deck. Unused cards go to the discard pile, which is shuffled back when the deck runs out.</p>"
            + "<p><strong>Loading</strong>: a bar can go Across (neighbouring squares in a row), Down (neighbouring squares in a column) or Upright (stacked levels in one column). A bar lying Across or Down needs a flat surface under all of it and may not hang in the air. No bar may rise above the truck's height. You can adjust everything until you press Done loading.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<p>每轮结束时先算扣分。车厢里每个空格扣 1 分。每根没装上车的木条按长度扣分，每格扣 2 分。两项加起来就是本轮扣分。</p>"
            + "<p>本轮扣分最少的人得 10 分奖励，并列最少的人都能拿到。然后从各自的分数里减去扣分、加上奖励，分数最低到 0 为止。</p>"
            + "<table class=\"ps-help-table\"><tr><th>情况</th><th>计算</th><th>扣分</th></tr><tr><td>20 格的车装了 15 格，外面剩一根 3 格木条</td><td>空 5 格扣 5 分，木条扣 6 分</td><td>11</td></tr><tr><td>15 格的车装满，没有剩余木条</td><td>没有空位，没有剩余</td><td>0，并且拿到 10 分奖励</td></tr></table>"
            + "<p>有人分数降到 0 之后，这一轮结算完游戏就结束。终局面板会列出每一轮的明细，所有玩家确认之后才能 Play Again。分数最多的人获胜，并列的人一起获胜。</p>",
          en: "<p>At the end of a round you first work out the penalty. Every empty space in the truck costs 1 point. Every bar left outside costs 2 points per cube of its length. Add the two together.</p>"
            + "<p>The player with the lowest penalty of the round gains 10 points, and everyone tied for the lowest gets it too. Then subtract the penalty and add the bonus. Scores never drop below 0.</p>"
            + "<table class=\"ps-help-table\"><tr><th>Situation</th><th>Working</th><th>Penalty</th></tr><tr><td>15 of 20 spaces filled, one 3-cube bar left outside</td><td>5 empty costs 5, the bar costs 6</td><td>11</td></tr><tr><td>All 15 spaces filled, no cargo left</td><td>Nothing empty, nothing left out</td><td>0, and the 10 point bonus</td></tr></table>"
            + "<p>When somebody reaches 0 the game ends after that round is scored. The final panel lists every round in detail, and Play Again unlocks only after all players confirm. The most points wins and tied players share the win.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>没装上的木条每格扣 2 分，空位每格只扣 1 分，所以先把长木条装进去，再考虑填满空位。</p>"
            + "<p>选车前先算一下自己货物的总格数。车厢比货物小很多，就会有木条留在外面。车厢比货物大很多，就会剩很多空位。两者接近的最好。</p>"
            + "<p>横放的木条要求下面一样平，所以尽量一层一层铺平。立着放的木条只占一列，适合补那些周围不平的角落。</p>"
            + "<p>后选车的人能看到前面的人拿走了什么，而最后一个选车的人只能抽牌堆。</p>",
          en: "<p>Cargo left outside costs 2 per cube while an empty space costs 1, so load the long bars first and only then worry about filling gaps.</p>"
            + "<p>Before you pick, add up the cubes in your cargo. A truck much smaller than your cargo leaves bars outside, and a truck much larger leaves empty spaces. The closer the two are, the better.</p>"
            + "<p>Bars lying flat need a level surface, so build layer by layer. Upright bars use a single column and are good for filling a corner that is not level.</p>"
            + "<p>Later pickers see what earlier players took, while the last player has to draw blind from the deck.</p>",
        },
      },
    ],
  };

  const EXPLANATIONS = {
    status: {
      zh: "状态条：第几轮、当前阶段、牌堆张数和本轮奖励。",
      en: "Status bar: round number, current phase, deck size and the round bonus.",
    },
    review: {
      zh: "结算面板：每位玩家这一轮的空位、剩余货物、扣分和奖励。所有玩家确认后才会继续。",
      en: "Scoring panel: each player's empty spaces, leftover cargo, penalty and bonus. The game continues only after everyone confirms.",
    },
    cargo: {
      zh: "你的货物：五种长度的木条和剩余数量。装车时先点一种木条，再点车厢里发绿光的格子。",
      en: "Your cargo: bars of five lengths and how many are left. During loading, tap a bar and then a green cell in the truck bed.",
    },
    main: {
      zh: "主区域：选车阶段显示别人面前的车卡和牌堆，装车阶段显示你的车厢。",
      en: "Main area: truck offers and the deck during the draft, your truck bed during loading.",
    },
    players: {
      zh: "玩家列表：每位玩家的分数、当前的车、已装格数和当前扣分。",
      en: "Players: each player's points, current truck, spaces loaded and current penalty.",
    },
    hint: {
      zh: "提示：告诉你现在能做什么、当前局势下先做什么，以及理由。",
      en: "Hint: what you can do now, what to prioritise in the current situation and why.",
    },
    offers: {
      zh: "别人面前的车卡。每张卡上方的名字是车主，图形是车厢形状，2 high 是层高，20 spaces 是总格数，est. 是按你现在的货物估算的扣分。点一张卡再点 Take 确认。",
      en: "Truck cards offered by other players. The name at the top is the owner, the grid is the truck shape, 2 high is the number of levels, 20 spaces is the capacity and est. is the estimated penalty for your cargo. Tap a card and then Take.",
    },
    deck: {
      zh: "牌堆：车卡背朝上。点它再点 Draw 可以盲抽一辆。最后一个选车的人只能从这里抽。",
      en: "The deck: truck cards are face down. Tap it and then Draw to take a blind truck. The last picker must draw from here.",
    },
    bed: {
      zh: "你的车厢俯视图。每个格子是一列，从下往上堆。发绿光的格子可以放下当前选中的木条。",
      en: "Your truck bed seen from above. Each square is one column that stacks from the floor up. A green square accepts the selected bar.",
    },
    blocked: {
      zh: "斜线格：这辆车这里没有车厢，木条不能放。",
      en: "Hatched square: this truck has no bed here, so bars cannot go on it.",
    },
    axis_x: {
      zh: "Across：让木条横着放，占同一行里相邻的格子。",
      en: "Across: lay the bar along a row, covering neighbouring squares.",
    },
    axis_y: {
      zh: "Down：让木条竖着放，占同一列里相邻的格子。",
      en: "Down: lay the bar along a column, covering neighbouring squares.",
    },
    axis_z: {
      zh: "Upright：让木条立起来，叠在同一格的层上，需要这一列有足够的层高。",
      en: "Upright: stand the bar on end, stacking levels in one column. The column needs enough height.",
    },
    adjust: {
      zh: "调整刚放下的木条：四个方向按钮各挪一格，Rotate 绕木条中心换一种朝向。",
      en: "Adjust the bar you just placed: the four arrows move it one square and Rotate changes its orientation around its centre.",
    },
    undo: {
      zh: "Undo：撤回最后放下的木条，它会回到你的货物里。",
      en: "Undo: take back the last bar you placed. It returns to your cargo.",
    },
    clear: {
      zh: "Unload all：卸下车上所有木条，重新开始装。",
      en: "Unload all: remove every bar from the truck and start loading again.",
    },
    done: {
      zh: "Done loading：确认装车完成。所有人点完之后本轮结算。",
      en: "Done loading: confirm your load. The round is scored once everyone has pressed it.",
    },
    done_confirm: {
      zh: "确认装车完成并锁定，确认后不能再调整。",
      en: "Confirm and lock your load. You cannot adjust it afterwards.",
    },
    cancel: {
      zh: "取消，回到刚才的界面继续调整。",
      en: "Cancel and go back to adjusting your load.",
    },
    next_round: {
      zh: "确认本轮结算。所有玩家都确认后开始下一轮。",
      en: "Confirm this round. The next round starts once every player confirms.",
    },
    confirm_end: {
      zh: "确认最终得分。所有玩家确认后可以在 Room Control 里 Play Again。",
      en: "Confirm the final scores. Play Again in Room Control unlocks once everyone confirms.",
    },
    pick_take: {
      zh: "确认选这辆车。",
      en: "Confirm that you take this truck.",
    },
    pick_draw: {
      zh: "确认从牌堆盲抽一辆车。",
      en: "Confirm that you draw a blind truck from the deck.",
    },
    pick_cancel: {
      zh: "取消这次选择，可以重新挑一辆车。",
      en: "Cancel this choice and pick a different truck.",
    },
    order: {
      zh: "本轮选车顺序。高亮的是当前正在选车的玩家。",
      en: "Pick order for this round. The highlighted player is choosing now.",
    },
    history: {
      zh: "每一轮的净得分和最终总分。",
      en: "Net score for every round and the final total.",
    },
    beds: {
      zh: "本轮所有人的车厢。颜色越深表示这一列装得越高，数字是木条长度。",
      en: "Every truck as loaded this round. Darker squares are filled higher and the numbers are bar lengths.",
    },
  };

  /* ------------------------------------------------------------------ *
   * Truck geometry (mirrors game/pack_stack.py)
   * ------------------------------------------------------------------ */

  function pieceCells(piece) {
    const cells = [];
    for (let offset = 0; offset < piece.size; offset += 1) {
      if (piece.axis === "x") cells.push([piece.row, piece.col + offset, piece.level]);
      else if (piece.axis === "y") cells.push([piece.row + offset, piece.col, piece.level]);
      else cells.push([piece.row, piece.col, piece.level + offset]);
    }
    return cells;
  }

  function columnHeights(truck, placements) {
    const heights = [];
    for (let row = 0; row < ROWS; row += 1) {
      heights.push([]);
      for (let col = 0; col < COLS; col += 1) heights[row].push(truck.mask[row][col] === "#" ? 0 : -1);
    }
    (placements || []).forEach((piece) => {
      pieceCells(piece).forEach(([row, col, level]) => {
        if (heights[row][col] >= 0) heights[row][col] = Math.max(heights[row][col], level + 1);
      });
    });
    return heights;
  }

  function findLevel(truck, heights, size, row, col, axis) {
    const open = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS && truck.mask[r][c] === "#";
    if (axis === "z") {
      if (!open(row, col)) return null;
      const level = heights[row][col];
      return level + size <= truck.height ? level : null;
    }
    const cells = [];
    for (let offset = 0; offset < size; offset += 1) {
      const r = row + (axis === "y" ? offset : 0);
      const c = col + (axis === "x" ? offset : 0);
      if (!open(r, c)) return null;
      cells.push([r, c]);
    }
    const level = heights[cells[0][0]][cells[0][1]];
    if (cells.some(([r, c]) => heights[r][c] !== level)) return null;
    return level + 1 <= truck.height ? level : null;
  }

  function legalPlacements(truck, placements, size) {
    const heights = columnHeights(truck, placements);
    const found = [];
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        for (const axis of AXES) {
          const level = findLevel(truck, heights, size, row, col, axis);
          if (level !== null) found.push({ size: size, row: row, col: col, axis: axis, level: level });
        }
      }
    }
    return found;
  }

  function remainingCounts(cargo, placements) {
    const left = (cargo || [0, 0, 0, 0, 0]).slice();
    (placements || []).forEach((piece) => { left[piece.size - 1] -= 1; });
    return left;
  }

  function scoreLoad(truck, cargo, placements) {
    const left = remainingCounts(cargo, placements);
    const loaded = (placements || []).reduce((sum, piece) => sum + piece.size, 0);
    const leftoverVolume = left.reduce((sum, count, index) => sum + count * (index + 1), 0);
    const empty = truck.capacity - loaded;
    return {
      capacity: truck.capacity,
      loaded: loaded,
      empty: empty,
      leftover: left,
      leftoverPieces: left.reduce((sum, count) => sum + count, 0),
      leftoverVolume: leftoverVolume,
      penalty: empty + 2 * leftoverVolume,
    };
  }

  function columnsSupported(truck, placements) {
    const levels = {};
    (placements || []).forEach((piece) => {
      pieceCells(piece).forEach(([row, col, level]) => {
        const key = row + "," + col;
        (levels[key] = levels[key] || []).push(level);
      });
    });
    return Object.keys(levels).every((key) => {
      const found = levels[key].slice().sort((a, b) => a - b);
      return found.every((level, index) => level === index);
    });
  }

  /* ------------------------------------------------------------------ *
   * Packing estimate used by the Hint
   * ------------------------------------------------------------------ */

  function seeded(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function placementCost(truck, placements, option) {
    const heights = columnHeights(truck, placements.concat([option]));
    let rough = 0;
    let wells = 0;
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        if (truck.mask[row][col] !== "#") continue;
        const height = heights[row][col];
        let lowest = Infinity;
        let seen = false;
        [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([dRow, dCol]) => {
          const r = row + dRow;
          const c = col + dCol;
          if (r < 0 || r >= ROWS || c < 0 || c >= COLS || truck.mask[r][c] !== "#") return;
          seen = true;
          lowest = Math.min(lowest, heights[r][c]);
          if (dRow >= 0 && dCol >= 0) rough += Math.abs(height - heights[r][c]);
        });
        if (seen && height + 1 < lowest) wells += lowest - height - 1;
      }
    }
    return rough * 3 + wells * 2 + option.level * 2;
  }

  function greedyPack(truck, start, order, random) {
    const placements = start.slice();
    order.forEach((size) => {
      const options = legalPlacements(truck, placements, size);
      if (!options.length) return;
      let best = options[0];
      let bestKey = null;
      options.forEach((option) => {
        const key = [placementCost(truck, placements, option), random()];
        if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) {
          best = option;
          bestKey = key;
        }
      });
      placements.push(best);
    });
    return placements;
  }

  function packPlan(truck, start, counts, seed, tries) {
    const sizes = [];
    counts.forEach((count, index) => {
      for (let i = 0; i < count; i += 1) sizes.push(index + 1);
    });
    if (!sizes.length) return start.slice();
    const random = seeded(seed);
    let best = start.slice();
    let bestVolume = best.reduce((sum, piece) => sum + piece.size, 0);
    for (let attempt = 0; attempt < Math.max(1, tries); attempt += 1) {
      const order = sizes.slice().sort((a, b) => b - a);
      if (attempt) {
        const swaps = 1 + Math.floor(random() * 3);
        for (let i = 0; i < swaps; i += 1) {
          const left = Math.floor(random() * order.length);
          const right = Math.min(order.length - 1, Math.max(0, left + [-2, -1, 1, 2][Math.floor(random() * 4)]));
          const held = order[left];
          order[left] = order[right];
          order[right] = held;
        }
      }
      const plan = greedyPack(truck, start, order, random);
      const volume = plan.reduce((sum, piece) => sum + piece.size, 0);
      if (volume > bestVolume) {
        bestVolume = volume;
        best = plan;
      }
    }
    return best;
  }

  function estimatePenalty(truck, counts, seed, tries) {
    return scoreLoad(truck, counts, packPlan(truck, [], counts, seed, tries)).penalty;
  }

  /* ------------------------------------------------------------------ *
   * Interface
   * ------------------------------------------------------------------ */

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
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
    let press = null;
    let moved = false;
    let selectedSize = null;
    let axis = "x";
    let selectedPick = null;
    let doneArmed = false;
    let configSignature = null;
    const estimateCache = new Map();

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: ATTR,
      explanations: EXPLANATIONS,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn"],
    });
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      render: (language) => hintContent(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const me = () => (view ? view.players.find((member) => member.player_id === view.you) || null : null);
    const playerOf = (playerId) => (view ? view.players.find((member) => member.player_id === playerId) || null : null);
    const nameOf = (playerId) => (playerOf(playerId) || {}).name || "Player";
    const truckOf = (truckId) => (truckId && view && view.trucks[truckId]) || null;
    const myTruck = () => {
      const player = me();
      return player ? truckOf(player.truck) : null;
    };
    const allowed = (kind) => !!view && view.legal_actions.includes(kind);
    const can = (kind) => !busy && allowed(kind);
    const dot = (seat) => `<span class="${CLASS}-dot" style="--ps-seat:${SEAT_COLORS[(seat || 0) % SEAT_COLORS.length]}" aria-hidden="true"></span>`;
    const seatTag = (player) => `<span class="${CLASS}-seat">${dot(player.seat)}<span class="${CLASS}-seat-name">${escape(player.name)}</span>${player.player_id === view.you ? "<em class=\"ps-tag\">You</em>" : ""}${player.is_bot ? "<em class=\"ps-tag\">Bot</em>" : ""}</span>`;
    const truckLabel = (truck) => "Truck " + Number(String(truck.id).replace(/\D/g, ""));
    const cellName = (row, col) => "row " + (row + 1) + ", column " + (col + 1);
    const signed = (value) => (value > 0 ? "+" + value : value < 0 ? "−" + Math.abs(value) : "0");

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTip(node) {
      const text = node.dataset.psTip;
      if (!text) return;
      hideTip();
      const target = byId("Tooltip");
      target.textContent = text;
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
      if (!can(action.type)) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => {
        busy = false;
        render();
      }, 8000);
      render();
    }

    function estimateFor(truck, counts) {
      const key = view.round + "|" + truck.id + "|" + counts.join(",");
      if (!estimateCache.has(key)) {
        if (estimateCache.size > 200) estimateCache.clear();
        let seed = 17;
        for (let i = 0; i < key.length; i += 1) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
        estimateCache.set(key, estimatePenalty(truck, counts, seed, 4));
      }
      return estimateCache.get(key);
    }

    function deckEstimate(counts) {
      const key = view.round + "|deck|" + counts.join(",");
      if (!estimateCache.has(key)) {
        let seed = 91;
        for (let i = 0; i < key.length; i += 1) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
        const ids = Object.keys(view.trucks);
        const total = ids.reduce((sum, id) => sum + estimatePenalty(view.trucks[id], counts, seed, 1), 0);
        estimateCache.set(key, Math.round(total / ids.length));
      }
      return estimateCache.get(key);
    }

    function pickChoices() {
      const choices = [];
      if (!view || view.phase !== "pick") return choices;
      const myTurn = view.current_picker === view.you && allowed("pick_truck");
      const index = view.pick_order.indexOf(view.current_picker);
      const last = index >= 0 && index === view.pick_order.length - 1;
      const deckReady = view.deck_count + view.discard_count > 0;
      let otherOffers = 0;
      view.players.forEach((owner) => {
        if (owner.player_id !== view.you) otherOffers += (owner.offers || []).length;
      });
      view.players.forEach((owner) => {
        (owner.offers || []).forEach((truckId) => {
          const mine = owner.player_id === view.you;
          let legal = false;
          let reason = "";
          if (!myTurn) reason = "";
          else if (last && deckReady) reason = "Must draw from the deck";
          else if (mine && !(last && otherOffers === 0)) reason = "Your own card";
          else legal = true;
          choices.push({ source: "offer", owner: owner.player_id, truck: truckId, legal: legal, off: myTurn && !legal, reason: reason, mine: mine });
        });
      });
      if (deckReady) {
        choices.push({ source: "deck", owner: null, truck: null, legal: myTurn, off: false, reason: "", mine: false });
      }
      return choices;
    }

    function statusText() {
      if (!view) return "";
      if (busy) return "Sending…";
      const player = me();
      if (view.phase === "game_over") return "Play Again in Room Control";
      if (view.phase === "final_review") return player && player.ready ? "Waiting for the table" : "Confirm the final scores";
      if (view.phase === "round_end") return player && player.ready ? "Waiting for the table" : "Review the round";
      if (view.phase === "pick") {
        if (view.current_picker === view.you) return "Your pick: choose a truck";
        return nameOf(view.current_picker) + " is picking a truck";
      }
      if (view.phase === "load") {
        if (player && player.done) return "You finished loading";
        if (allowed("place")) return "Pack your truck";
        return "Watching the table";
      }
      return "";
    }

    function normalizeSelection() {
      if (!view || view.phase !== "load" || !allowed("place")) {
        selectedSize = null;
        return;
      }
      const player = me();
      const truck = myTruck();
      if (!player || !truck) return;
      const left = remainingCounts(player.cargo, player.placements);
      const fits = (size) => left[size - 1] > 0 && legalPlacements(truck, player.placements, size).length > 0;
      // Keep the chosen bar while it still fits somewhere. Once it no longer
      // fits, move on to the longest bar that still has a legal placement.
      if (!selectedSize || !fits(selectedSize)) {
        selectedSize = null;
        for (let size = 5; size >= 1; size -= 1) {
          if (fits(size)) {
            selectedSize = size;
            break;
          }
        }
        if (!selectedSize) {
          for (let size = 5; size >= 1; size -= 1) {
            if (left[size - 1] > 0) {
              selectedSize = size;
              break;
            }
          }
        }
      }
      if (!selectedSize) return;
      const counts = {};
      legalPlacements(truck, player.placements, selectedSize).forEach((option) => {
        counts[option.axis] = (counts[option.axis] || 0) + 1;
      });
      if (!counts[axis]) {
        const best = AXES.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];
        if (counts[best]) axis = best;
      }
    }

    function legalMap(truck, placements, size, chosenAxis) {
      const map = {};
      if (!truck || !size) return map;
      legalPlacements(truck, placements, size).forEach((option) => {
        if (option.axis !== chosenAxis) return;
        map[option.row + "," + option.col] = { type: "place", size: size, row: option.row, col: option.col, axis: option.axis };
      });
      return map;
    }

    function lastPiece() {
      const player = me();
      if (!player || !player.placements.length) return null;
      return player.placements[player.placements.length - 1];
    }

    function moveTarget(piece, row, col, nextAxis) {
      const truck = myTruck();
      const player = me();
      if (!truck || !player || !piece) return null;
      const others = player.placements.filter((other) => other.id !== piece.id);
      if (!columnsSupported(truck, others)) return null;
      const targetAxis = nextAxis || piece.axis;
      const level = findLevel(truck, columnHeights(truck, others), piece.size, row, col, targetAxis);
      if (level === null) return null;
      return { type: "move", id: piece.id, row: row, col: col, axis: targetAxis };
    }

    function nudgeTarget(piece, dRow, dCol) {
      return moveTarget(piece, piece.row + dRow, piece.col + dCol, piece.axis);
    }

    function rotateTarget(piece) {
      const half = Math.floor((piece.size - 1) / 2);
      const centreRow = piece.row + (piece.axis === "y" ? half : 0);
      const centreCol = piece.col + (piece.axis === "x" ? half : 0);
      const nextAxis = AXES[(AXES.indexOf(piece.axis) + 1) % AXES.length];
      const row = centreRow - (nextAxis === "y" ? half : 0);
      const col = centreCol - (nextAxis === "x" ? half : 0);
      const direct = moveTarget(piece, row, col, nextAxis);
      if (direct) return direct;
      return moveTarget(piece, piece.row, piece.col, nextAxis);
    }

    function miniMarkup(truck, placements, small) {
      const heights = columnHeights(truck, placements);
      let html = `<div class="${CLASS}-mini${small ? " is-small" : ""}" aria-hidden="true">`;
      for (let row = 0; row < ROWS; row += 1) {
        for (let col = 0; col < COLS; col += 1) {
          if (truck.mask[row][col] !== "#") {
            html += `<span class="${CLASS}-mini-cell is-blocked"></span>`;
            continue;
          }
          const filled = heights[row][col];
          const style = filled ? ` style="background: rgba(37, 99, 235, ${(0.2 + 0.8 * filled / truck.height).toFixed(2)})"` : "";
          html += `<span class="${CLASS}-mini-cell"${style}></span>`;
        }
      }
      return html + "</div>";
    }

    function bedMarkup(truck, placements, options) {
      const settings = options || {};
      const heights = columnHeights(truck, placements);
      const owner = {};
      (placements || []).forEach((piece) => {
        pieceCells(piece).forEach(([row, col, level]) => {
          owner[row + "," + col + "," + level] = piece;
        });
      });
      const legal = settings.legal || {};
      let html = `<div class="${CLASS}-bed">`;
      for (let row = 0; row < ROWS; row += 1) {
        for (let col = 0; col < COLS; col += 1) {
          const key = row + "," + col;
          if (truck.mask[row][col] !== "#") {
            html += `<div class="${CLASS}-cell is-blocked" data-ps-cell="${key}" ${ATTR}="blocked" data-ps-tip="Hatched square: this truck has no bed here."></div>`;
            continue;
          }
          EXPLANATIONS["cell_" + row + "_" + col] = {
            zh: "第 " + (row + 1) + " 行第 " + (col + 1) + " 列。这一列已经装了 " + heights[row][col] + " 层，车厢共 " + truck.height + " 层。",
            en: "Row " + (row + 1) + ", column " + (col + 1) + ". This column has " + heights[row][col] + " of " + truck.height + " levels filled.",
          };
          let levels = "";
          for (let level = 0; level < truck.height; level += 1) {
            const piece = owner[key + "," + level];
            if (piece) levels += `<span class="${CLASS}-level is-filled ${CLASS}-size-${piece.size}">${piece.size}</span>`;
            else levels += `<span class="${CLASS}-level">${level + 1}</span>`;
          }
          const start = legal[key];
          if (start && settings.interactive) {
            const label = "Place the " + start.size + "-bar " + AXIS_LABEL[start.axis] + " starting at " + cellName(row, col);
            html += `<button type="button" class="${CLASS}-cell is-legal" data-ps-cell="${key}" data-ps-place="${escape(JSON.stringify(start))}" ${ATTR}="cell_${row}_${col}" aria-label="${escape(label)}">${levels}</button>`;
          } else {
            html += `<div class="${CLASS}-cell" data-ps-cell="${key}" ${ATTR}="cell_${row}_${col}">${levels}</div>`;
          }
        }
      }
      return html + "</div>";
    }

    function renderStatus() {
      const deck = view.deck_count + view.discard_count;
      const phase = {
        pick: "Truck draft",
        load: "Loading",
        round_end: "Round complete",
        final_review: "Final scores",
        game_over: "Game over",
      }[view.phase] || "";
      return `<span class="${CLASS}-chip is-strong">Round ${view.round}</span>`
        + `<span class="${CLASS}-chip">${escape(phase)}</span>`
        + `<span class="${CLASS}-chip is-strong">${escape(statusText())}</span>`
        + `<span class="${CLASS}-chip" data-ps-tip="Truck cards left in the deck and discard pile.">Deck ${deck}</span>`
        + `<span class="${CLASS}-chip is-good" data-ps-tip="The lowest penalty of the round gains ${view.config.bonus} points.">Best packer +${view.config.bonus}</span>`;
    }

    function renderCargo() {
      const player = me();
      if (!player) return `<span class="${CLASS}-cargo-label">You are watching this table</span>`;
      const left = remainingCounts(player.cargo, player.placements);
      const selectable = allowed("place");
      let html = `<span class="${CLASS}-cargo-label">Your cargo</span>`;
      for (let size = 1; size <= 5; size += 1) {
        const count = left[size - 1];
        const bar = `<span class="${CLASS}-bar" aria-hidden="true">${"<i></i>".repeat(size)}</span>`;
        const tip = count + (count === 1 ? " bar" : " bars") + " of length " + size + " left";
        EXPLANATIONS["piece" + size] = {
          zh: "长度 " + size + " 的木条，还剩 " + count + " 根。",
          en: "Bars of length " + size + ": " + count + " left.",
        };
        if (!selectable) {
          html += `<span class="${CLASS}-piece ${CLASS}-size-${size}${count ? "" : " is-empty"}" ${ATTR}="piece${size}" data-ps-tip="${escape(tip)}">${bar}<span class="${CLASS}-piece-count">×${count}</span></span>`;
        } else {
          const selected = selectedSize === size;
          html += `<button type="button" class="${CLASS}-piece ${CLASS}-size-${size}${selected ? " is-selected" : ""}${count ? "" : " is-empty"}" data-ps-size="${size}" ${ATTR}="piece${size}" aria-pressed="${selected}" aria-label="${escape(tip)}" ${count && !busy ? "" : "disabled"}>${bar}<span class="${CLASS}-piece-count">×${count}</span></button>`;
        }
      }
      if (selectable) {
        const truck = myTruck();
        const canPlace = selectedSize && truck && legalPlacements(truck, player.placements, selectedSize).length > 0;
        html += `<span class="${CLASS}-note">${canPlace ? "Tap a green cell to place the " + selectedSize + "-bar " + AXIS_LABEL[axis] + "." : "No bar fits any more."}</span>`;
      }
      return html;
    }

    function renderOffers() {
      const myTurn = view.current_picker === view.you && allowed("pick_truck");
      const player = me();
      const counts = player ? player.cargo : [0, 0, 0, 0, 0];
      const cards = pickChoices().map((choice) => {
        if (choice.source === "deck") {
          const picked = selectedPick && selectedPick.source === "deck";
          const estimate = myTurn ? `<span class="${CLASS}-badge" data-ps-tip="Average estimated penalty for a blind draw.">est. −${deckEstimate(counts)}</span>` : "";
          const overlay = picked ? `<div class="${CLASS}-confirm"><button type="button" class="${CLASS}-btn-primary" data-ps-commit-pick ${ATTR}="pick_draw" ${busy ? "disabled" : ""}>Draw</button><button type="button" class="${CLASS}-btn-danger" data-ps-cancel-pick ${ATTR}="pick_cancel">Cancel</button></div>` : "";
          return `<div class="${CLASS}-offer ${CLASS}-deck${myTurn && !busy ? " is-clickable" : ""}" role="button" tabindex="${myTurn ? "0" : "-1"}" aria-disabled="${!myTurn}" data-ps-pick="${escape(JSON.stringify({ source: "deck" }))}" ${ATTR}="deck">`
            + `<strong>Deck</strong><span>${view.deck_count + view.discard_count} face-down cards</span>${estimate}${overlay}</div>`;
        }
        const truck = truckOf(choice.truck);
        const owner = playerOf(choice.owner);
        if (!truck || !owner) return "";
        const key = choice.owner + "|" + choice.truck;
        const picked = selectedPick && selectedPick.source === "offer" && selectedPick.owner === choice.owner && selectedPick.truck === choice.truck;
        EXPLANATIONS["offer_" + key] = {
          zh: owner.name + " 面前的车卡，" + truckLabel(truck) + "，车厢 " + truck.height + " 层高、共 " + truck.capacity + " 格。" + (choice.off ? choice.reason + "。" : ""),
          en: "A truck card offered by " + owner.name + ": " + truckLabel(truck) + ", " + truck.height + " levels high with " + truck.capacity + " spaces." + (choice.off ? " " + choice.reason + "." : ""),
        };
        const estimate = myTurn && !choice.mine ? `<span class="${CLASS}-badge" data-ps-tip="Estimated penalty if you load this truck with your cargo.">est. −${estimateFor(truck, counts)}</span>` : "";
        const reason = choice.off && choice.reason ? `<span class="${CLASS}-badge">${escape(choice.reason)}</span>` : "";
        const overlay = picked ? `<div class="${CLASS}-confirm"><button type="button" class="${CLASS}-btn-primary" data-ps-commit-pick ${ATTR}="pick_take" ${busy ? "disabled" : ""}>Take</button><button type="button" class="${CLASS}-btn-danger" data-ps-cancel-pick ${ATTR}="pick_cancel">Cancel</button></div>` : "";
        return `<div class="${CLASS}-offer${myTurn && choice.legal && !busy ? " is-clickable" : ""}${choice.mine ? " is-mine" : ""}${choice.off ? " is-off" : ""}" role="button" tabindex="${myTurn && choice.legal ? "0" : "-1"}" aria-disabled="${!(myTurn && choice.legal)}" data-ps-pick="${escape(JSON.stringify({ source: "offer", owner: choice.owner, truck: choice.truck }))}" ${ATTR}="offer_${escape(key)}" data-ps-tip="${escape(owner.name + " · " + truckLabel(truck) + " · " + truck.height + " high · " + truck.capacity + " spaces")}">`
          + `<div class="${CLASS}-offer-head">${seatTag(owner)}<span>${escape(truckLabel(truck))}</span></div>`
          + miniMarkup(truck, [], false)
          + `<div class="${CLASS}-offer-meta"><span class="${CLASS}-badge is-height">${truck.height} high</span><span class="${CLASS}-badge is-cap">${truck.capacity} spaces</span>${estimate}${reason}</div>${overlay}</div>`;
      }).join("");
      const order = view.pick_order.map((playerId) => {
        const member = playerOf(playerId);
        if (!member) return "";
        return `<span class="${CLASS}-chip${playerId === view.current_picker ? " is-strong" : ""}">${seatTag(member)}</span>`;
      }).join("");
      const heading = myTurn ? "Choose a truck" : escape(nameOf(view.current_picker)) + " is choosing a truck";
      const hint = myTurn
        ? "Tap a truck card from another player, then Take. You cannot take your own cards."
        : "Truck cards left in front of each player are shown below.";
      return `<h4>${heading}</h4><div class="${CLASS}-pick-order" ${ATTR}="order"><span class="${CLASS}-cargo-label">Pick order</span>${order}</div>`
        + `<div class="${CLASS}-offers" ${ATTR}="offers">${cards}</div><p class="${CLASS}-note">${hint}</p>`;
    }

    function renderLoad() {
      const player = me();
      const truck = myTruck();
      if (!player || !truck) return `<p class="${CLASS}-note">Waiting for a truck.</p>`;
      const detail = scoreLoad(truck, player.cargo, player.placements);
      const active = allowed("place");
      const legal = active && selectedSize ? legalMap(truck, player.placements, selectedSize, axis) : {};
      const piece = lastPiece();
      const adjust = piece && can("move") ? piece : null;
      const head = `<div class="${CLASS}-bed-head"><strong>${escape(truckLabel(truck))}</strong>`
        + `<span class="${CLASS}-badge is-height">${truck.height} high</span><span class="${CLASS}-badge is-cap">${truck.capacity} spaces</span>`
        + `<span class="${CLASS}-chip" data-ps-tip="Spaces filled out of ${truck.capacity}.">Loaded ${detail.loaded}/${truck.capacity}</span>`
        + `<span class="${CLASS}-chip" data-ps-tip="Each empty space costs 1 point.">Empty ${detail.empty} (−${detail.empty})</span>`
        + `<span class="${CLASS}-chip" data-ps-tip="Each cube left outside costs 2 points.">Outside ${detail.leftoverVolume} cubes (−${2 * detail.leftoverVolume})</span>`
        + `<span class="${CLASS}-chip ${detail.penalty ? "is-warn" : "is-good"}">Penalty −${detail.penalty}</span></div>`;
      const bed = `<div class="${CLASS}-bed-wrap" ${ATTR}="bed">${bedMarkup(truck, player.placements, { interactive: active && !busy, legal: legal })}`;
      if (!active) {
        const waiting = view.players.filter((member) => !member.done).map((member) => member.name);
        const note = player.done
          ? "You finished loading." + (waiting.length ? " Waiting for " + escape(waiting.join(", ")) + "." : "")
          : "The trucks are being loaded.";
        return `<div class="${CLASS}-load">${head}${bed}</div><p class="${CLASS}-note">${note}</p>`;
      }
      const axisButtons = AXES.map((name) => {
        const on = axis === name;
        return `<button type="button" class="${CLASS}-axis${on ? " is-active" : ""}" data-ps-axis="${name}" ${ATTR}="axis_${name}" aria-pressed="${on}" ${busy ? "disabled" : ""}>${AXIS_LABEL[name]}</button>`;
      }).join("");
      const arrow = (label, dRow, dCol) => {
        const target = adjust ? nudgeTarget(adjust, dRow, dCol) : null;
        return `<button type="button" class="${CLASS}-nudge" data-ps-nudge="${dRow},${dCol}" aria-label="Move ${label}" ${target && !busy ? "" : "disabled"}>${label}</button>`;
      };
      const rotate = adjust ? rotateTarget(adjust) : null;
      const adjustRow = adjust
        ? `<div class="${CLASS}-tools" ${ATTR}="adjust"><span class="${CLASS}-cargo-label">Last bar · ${adjust.size} ${AXIS_LABEL[adjust.axis]}</span>${arrow("←", 0, -1)}${arrow("↑", -1, 0)}${arrow("↓", 1, 0)}${arrow("→", 0, 1)}<button type="button" data-ps-rotate ${rotate && !busy ? "" : "disabled"}>Rotate</button></div>`
        : "";
      const doneButtons = doneArmed
        ? `<button type="button" class="${CLASS}-btn-primary" data-ps-action="${escape(JSON.stringify({ type: "done_loading" }))}" ${ATTR}="done_confirm" ${busy ? "disabled" : ""}>Confirm done</button><button type="button" class="${CLASS}-btn-danger" data-ps-cancel-done ${ATTR}="cancel">Cancel</button>`
        : `<button type="button" class="${CLASS}-btn-primary" data-ps-arm-done ${ATTR}="done" ${busy ? "disabled" : ""}>Done loading</button>`;
      const tools = `<div class="${CLASS}-bed-side"><div class="${CLASS}-tools">${axisButtons}</div>${adjustRow}`
        + `<div class="${CLASS}-tools"><button type="button" data-ps-action="${escape(JSON.stringify({ type: "undo" }))}" ${ATTR}="undo" ${can("undo") ? "" : "disabled"}>Undo</button>`
        + `<button type="button" data-ps-action="${escape(JSON.stringify({ type: "clear" }))}" ${ATTR}="clear" ${can("clear") ? "" : "disabled"}>Unload all</button>${doneButtons}</div></div>`;
      const fits = [1, 2, 3, 4, 5].some((size) => remainingCounts(player.cargo, player.placements)[size - 1] > 0 && legalPlacements(truck, player.placements, size).length);
      const note = fits
        ? "Pick a bar above, choose an orientation, then tap a green cell."
        : "Nothing else fits. Press Done loading.";
      return `<div class="${CLASS}-load">${head}${bed}${tools}</div><p class="${CLASS}-note">${note}</p>`;
    }

    function renderBeds() {
      const beds = view.players.map((player) => {
        const truck = truckOf(player.truck);
        if (!truck) return "";
        const loaded = player.placements.reduce((sum, piece) => sum + piece.size, 0);
        return `<div class="${CLASS}-load"><div class="${CLASS}-bed-head">${seatTag(player)}<span class="${CLASS}-badge is-height">${truck.height} high</span><span class="${CLASS}-badge">${loaded}/${truck.capacity}</span></div>${bedMarkup(truck, player.placements, {})}</div>`;
      }).join("");
      return `<h4>Trucks this round</h4><div class="${CLASS}-beds" ${ATTR}="beds">${beds}</div>`;
    }

    function renderMain() {
      if (view.phase === "pick") return renderOffers();
      if (view.phase === "load") return renderLoad();
      return renderBeds();
    }

    function renderPlayers() {
      const rows = view.players.map((player) => {
        const isMe = player.player_id === view.you;
        const truck = truckOf(player.truck);
        const detail = truck ? scoreLoad(truck, player.cargo, player.placements) : null;
        const left = remainingCounts(player.cargo, player.placements);
        const isPicker = view.phase === "pick" && view.current_picker === player.player_id;
        const badges = [];
        if (isPicker) badges.push(`<span class="${CLASS}-badge is-height">Picking</span>`);
        if (player.done && view.phase === "load") badges.push(`<span class="${CLASS}-badge is-cap">Done</span>`);
        if (player.ready && (view.phase === "round_end" || view.phase === "final_review")) badges.push(`<span class="${CLASS}-badge is-cap">Confirmed</span>`);
        if (view.winners.includes(player.player_id) && (view.phase === "final_review" || view.phase === "game_over")) badges.push(`<span class="${CLASS}-badge is-height">Winner</span>`);
        EXPLANATIONS["player_" + player.player_id] = {
          zh: player.name + "，当前 " + player.points + " 分。" + (truck ? "的车是 " + truckLabel(truck) + "，" + truck.height + " 层高、共 " + truck.capacity + " 格，已经装了 " + detail.loaded + " 格，当前扣分 " + detail.penalty + "。" : "还没有选车。"),
          en: player.name + ", " + player.points + " points. " + (truck ? "Driving " + truckLabel(truck) + ", " + truck.height + " levels high with " + truck.capacity + " spaces, " + detail.loaded + " loaded and a current penalty of " + detail.penalty + "." : "No truck yet."),
        };
        const cargoChips = left.map((count, index) => `<span class="${CLASS}-badge ${CLASS}-size-${index + 1}${count ? "" : " is-zero"}">${index + 1}×${count}</span>`).join("");
        const truckLine = truck
          ? `<span data-ps-tip="${escape(truckLabel(truck) + " · " + truck.height + " high · " + truck.capacity + " spaces")}">${escape(truckLabel(truck))} · ${detail.loaded}/${truck.capacity}</span><span class="${CLASS}-badge${detail.penalty ? "" : " is-cap"}">−${detail.penalty}</span>`
          : `<span>${(player.offers || []).length} truck card${(player.offers || []).length === 1 ? "" : "s"} offered</span>`;
        return `<article class="${CLASS}-player${isMe ? " is-me" : ""}${isPicker ? " is-turn" : ""}" ${ATTR}="player_${escape(player.player_id)}">`
          + `<div class="${CLASS}-player-top">${seatTag(player)}${badges.join("")}</div><span class="${CLASS}-player-points">${player.points} pts</span>`
          + `<div class="${CLASS}-player-line">${truck ? miniMarkup(truck, player.placements, true) : ""}${truckLine}${cargoChips}</div></article>`;
      }).join("");
      return `<h4>Players</h4>${rows}`;
    }

    function renderReview() {
      if (!["round_end", "final_review", "game_over"].includes(view.phase) || !view.round_result) return "";
      const final = view.phase !== "round_end";
      const waiting = view.players.filter((player) => !player.ready).map((player) => player.name);
      const winners = view.winners || [];
      const heading = view.phase === "game_over"
        ? escape(winners.map(nameOf).join(" & ")) + " wins"
        : final ? "Final scores" : "Round " + view.round + " complete";
      const best = Math.min.apply(null, view.players.map((player) => view.round_result[player.player_id].penalty));
      const rows = view.players.map((player) => {
        const result = view.round_result[player.player_id];
        const truck = truckOf(result.truck);
        const isBest = result.penalty === best;
        EXPLANATIONS["review_" + player.player_id] = {
          zh: player.name + "：装了 " + result.loaded + " 格，空 " + result.empty + " 格，外面剩 " + result.leftover_pieces + " 根木条共 " + result.leftover_volume + " 格，扣 " + result.penalty + " 分" + (result.bonus ? "，拿到 " + result.bonus + " 分奖励" : "") + "，分数从 " + result.points_before + " 变成 " + result.points_after + "。",
          en: player.name + ": " + result.loaded + " spaces loaded, " + result.empty + " empty, " + result.leftover_pieces + " bars (" + result.leftover_volume + " cubes) left outside, penalty " + result.penalty + (result.bonus ? ", bonus " + result.bonus : "") + ", points " + result.points_before + " to " + result.points_after + ".",
        };
        return `<div class="${CLASS}-review-row${player.player_id === view.you ? " is-me" : ""}${isBest ? " is-best" : ""}" ${ATTR}="review_${escape(player.player_id)}">`
          + `<div class="${CLASS}-review-head"><span class="${CLASS}-player-top">${seatTag(player)}${winners.includes(player.player_id) && final ? "<em class=\"ps-tag\">Winner</em>" : ""}</span><span class="${CLASS}-player-points">${result.points_before} → ${result.points_after} pts</span></div>`
          + `<div class="${CLASS}-review-stats"><span>${truck ? escape(truckLabel(truck)) + " · " + truck.height + " high · " + truck.capacity + " spaces" : "No truck"}</span>`
          + `<span>loaded ${result.loaded}</span><span>empty ${result.empty} (−${result.empty})</span>`
          + `<span>outside ${result.leftover_pieces} bars / ${result.leftover_volume} cubes (−${2 * result.leftover_volume})</span>`
          + `<span>penalty −${result.penalty}</span>${result.bonus ? `<span>bonus +${result.bonus}</span>` : ""}<span>net ${signed(result.delta)}</span></div></div>`;
      }).join("");
      let history = "";
      if (final && view.round_history.length) {
        const lines = view.round_history.map((entry) => {
          const cells = view.players.map((player) => {
            const row = entry.players[player.player_id];
            return `<span>${escape(player.name)} ${row ? signed(row.delta) : "0"}</span>`;
          }).join("");
          return `<div class="${CLASS}-history-row"><b>Round ${entry.round}</b>${cells}</div>`;
        }).join("");
        history = `<div class="${CLASS}-history" ${ATTR}="history"><span class="${CLASS}-cargo-label">Net score each round</span>${lines}</div>`;
      }
      let actions = `<span>All results confirmed · use Play Again in Room Control.</span>`;
      if (view.phase !== "game_over") {
        const kind = final ? "confirm_end" : "next_round";
        const player = me();
        const mine = !!(player && player.ready);
        const label = mine ? "Waiting for the table…" : final ? "Confirm final scores" : "Next Round";
        actions = `<button type="button" class="${CLASS}-btn-primary" data-ps-action="${escape(JSON.stringify({ type: kind }))}" ${ATTR}="${kind}" ${!mine && can(kind) ? "" : "disabled"}>${label}</button>`
          + `<span>${waiting.length ? "Waiting for " + escape(waiting.join(", ")) : ""}</span>`;
      }
      return `<h4>${heading}</h4><p class="${CLASS}-note">Each empty space costs 1 · each cube left outside costs 2 · the lowest penalty gains ${view.config.bonus}</p>`
        + rows + history + `<div class="${CLASS}-review-actions">${actions}</div>`;
    }

    function hintSection(title, body) {
      return `<section class="obg-help-section"><h3>${escape(title)}</h3>${body}</section>`;
    }

    function hintContent(language) {
      const zh = language !== "en";
      const text = (zhText, enText) => (zh ? zhText : enText);
      if (!view) {
        return hintSection(text("现在可以做什么", "What you can do now"),
          `<p>${text("游戏还没开始。准备好之后在 Room Control 里点 Start。", "The game has not started yet. Ready up, then press Start in Room Control.")}</p>`);
      }
      const player = me();
      const blocks = [];
      let action = "";
      const stand = [];
      const priorities = [];
      let suggestion = "";

      if (view.phase === "pick") {
        const myTurn = view.current_picker === view.you && allowed("pick_truck");
        const cargo = player ? player.cargo : [0, 0, 0, 0, 0];
        const volume = cargo.reduce((sum, count, index) => sum + count * (index + 1), 0);
        action = myTurn
          ? text("点一张别人面前的车卡再点 Take，或者点牌堆盲抽。", "Tap a truck card offered by another player and then Take, or tap the deck to draw blind.")
          : text(`${nameOf(view.current_picker)} 正在选车，轮到你时再选。`, `${nameOf(view.current_picker)} is picking. Choose when it is your turn.`);
        if (player) stand.push(text(`你的货物一共 ${volume} 格，当前 ${player.points} 分。`, `Your cargo adds up to ${volume} cubes and you have ${player.points} points.`));
        if (myTurn) {
          const index = view.pick_order.indexOf(view.you);
          const last = index === view.pick_order.length - 1;
          const ranked = pickChoices().filter((choice) => choice.legal).map((choice) => {
            const truck = truckOf(choice.truck);
            return {
              choice: choice,
              truck: truck,
              estimate: truck ? estimateFor(truck, cargo) : deckEstimate(cargo),
              label: truck ? truckLabel(truck) + " (" + truck.height + " high, " + truck.capacity + " spaces)" : "the deck",
              owner: truck ? nameOf(choice.owner) : "",
            };
          }).sort((a, b) => a.estimate - b.estimate);
          priorities.push({
            title: text("先挑估算扣分最低的车", "Take the truck with the lowest estimated penalty"),
            why: text(`空位每格扣 1 分，没装上的木条每格扣 2 分，所以容量和货物接近的车最好。`, "Empty spaces cost 1 each and cargo left outside costs 2 per cube, so a truck close to your cargo volume is best."),
          });
          if (last) {
            priorities.push({
              title: text("你最后一个选，只能抽牌堆", "You pick last and must draw from the deck"),
              why: text("前面的人把好车拿走也没有办法，只能尽量把手里的木条装好。", "You cannot control what the others leave, so focus on packing whatever you draw."),
            });
          } else {
            priorities.push({
              title: text("别给后面的人留太大的车", "Do not leave a big truck for the players behind you"),
              why: text("车厢越大越容易装满，但别人也会抢。拿你现在最合身的。", "A big truck is easy to fill, but others want it too. Take the one that fits your cargo now."),
            });
          }
          if (ranked.length) {
            const best = ranked[0];
            suggestion = `<p><strong>${escape(text("选 " + best.label + (best.owner ? "（" + best.owner + " 的）" : ""), "Take " + best.label + (best.owner ? " from " + best.owner : "")))}</strong> `
              + escape(text(`估算扣分 ${best.estimate}。`, `Estimated penalty ${best.estimate}.`)) + "</p>";
            if (ranked.length > 1) {
              const next = ranked[1];
              suggestion += `<p>${escape(text("备选 " + next.label + "，估算扣分 " + next.estimate + "。", "Alternative: " + next.label + ", estimated penalty " + next.estimate + "."))}</p>`;
            }
            stand.push(text(`可选的车里最好的一辆估算扣 ${best.estimate} 分。`, `The best option on the table is estimated at ${best.estimate} penalty.`));
          }
        }
      } else if (view.phase === "load") {
        const truck = myTruck();
        if (player && truck) {
          const detail = scoreLoad(truck, player.cargo, player.placements);
          const left = remainingCounts(player.cargo, player.placements);
          const canPlace = allowed("place");
          action = canPlace
            ? text("选一种木条，再点车厢里发绿光的格子。装好后点 Done loading。", "Pick a bar, then tap a green cell in the truck bed. Press Done loading when you are finished.")
            : player.done
              ? text("你已经装完，等其他人。", "You have finished loading. Wait for the others.")
              : text("看其他人装车。", "Watch the others load.");
          const others = view.players.filter((member) => member.player_id !== view.you && member.truck).map((member) => ({
            member: member,
            penalty: scoreLoad(truckOf(member.truck), member.cargo, member.placements).penalty,
          }));
          const ahead = others.filter((entry) => entry.penalty < detail.penalty).length;
          stand.push(text(`你现在空 ${detail.empty} 格、外面剩 ${detail.leftoverVolume} 格，扣分 ${detail.penalty}，比 ${ahead} 个对手少。`,
            `You have ${detail.empty} empty spaces and ${detail.leftoverVolume} cubes outside for a penalty of ${detail.penalty}, ahead of ${ahead} opponents.`));
          if (canPlace) {
            const longest = [5, 4, 3, 2, 1].find((size) => left[size - 1] > 0);
            if (longest >= 3) {
              priorities.push({
                title: text(`先放长度 ${longest} 的长木条`, `Place the length ${longest} bars first`),
                why: text("长木条放不进去时每格要扣 2 分，而它腾出来的空位每格只扣 1 分。", "A long bar left outside costs 2 per cube, while the spaces it would fill only cost 1 each."),
              });
            }
            priorities.push({
              title: text("保持表面平整", "Keep the surface flat"),
              why: text("横放或竖放的木条要求下面一样平，坑洼会让后面的木条放不进去。", "A bar lying flat needs a level surface, and holes you dig now block later bars."),
            });
            priorities.push({
              title: text("立着放补角落", "Use upright bars for uneven corners"),
              why: text("立起来的木条只占一列，只要这一列层高够就能放。", "An upright bar uses a single column and only needs enough height there."),
            });
            const plan = packPlan(truck, player.placements, left, 7 + view.step, 4);
            const next = plan.length > player.placements.length ? plan[player.placements.length] : null;
            if (next) {
              const after = scoreLoad(truck, player.cargo, plan).penalty;
              suggestion = `<p><strong>${escape(text(`把长度 ${next.size} 的木条${AXIS_LABEL[next.axis] === "Upright" ? "立着" : AXIS_LABEL[next.axis] === "Down" ? "竖着" : "横着"}放在第 ${next.row + 1} 行第 ${next.col + 1} 列。`,
                `Place the length ${next.size} bar ${AXIS_LABEL[next.axis]} starting at ${cellName(next.row, next.col)}.`))}</strong> `
                + escape(text(`照这个思路装完，估算扣分 ${after}。`, `Following this plan the estimated penalty is ${after}.`)) + "</p>";
            } else {
              suggestion = `<p><strong>${escape(text("剩下的木条都放不进去了，点 Done loading。", "Nothing else fits. Press Done loading."))}</strong></p>`;
            }
          }
        } else {
          action = text("等别人装车。", "Wait while the others load.");
        }
      } else if (view.phase === "round_end") {
        action = player && player.ready
          ? text("你已经确认，等其他人点 Next Round。", "You have confirmed. Wait for the others to press Next Round.")
          : text("看一下结算面板，然后点 Next Round。", "Read the scoring panel and press Next Round.");
        const result = player && view.round_result ? view.round_result[player.player_id] : null;
        if (result) stand.push(text(`本轮你扣 ${result.penalty} 分${result.bonus ? "，拿到 10 分奖励" : ""}，现在 ${result.points_after} 分。`, `You lost ${result.penalty} this round${result.bonus ? " and gained the 10 point bonus" : ""}, leaving ${result.points_after} points.`));
        priorities.push({
          title: text("下一轮先看自己的货物总量", "Check your cargo volume before picking a truck"),
          why: text("选容量接近货物的车，空位和剩余木条都最少。", "A truck close to your cargo volume keeps both empty spaces and leftover bars low."),
        });
      } else {
        action = view.phase === "game_over"
          ? text("本局结束，可以在 Room Control 里点 Play Again。", "The game is over. Press Play Again in Room Control.")
          : player && player.ready
            ? text("你已经确认最终得分，等其他人确认。", "You have confirmed the final scores. Wait for the others.")
            : text("看完每一轮的明细，然后点 Confirm final scores。", "Read the round-by-round detail and press Confirm final scores.");
        if (player) stand.push(text(`你的最终得分是 ${player.points} 分。`, `Your final score is ${player.points} points.`));
      }

      blocks.push(hintSection(text("现在可以做什么", "What you can do now"), `<p>${escape(action)}</p>`));
      if (stand.length) blocks.push(hintSection(text("当前局势", "Where you stand"), `<ul>${stand.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`));
      if (priorities.length) blocks.push(hintSection(text("优先级", "Priorities"), `<ol>${priorities.map((item) => `<li><strong>${escape(item.title)}</strong><br>${escape(item.why)}</li>`).join("")}</ol>`));
      if (suggestion) blocks.push(hintSection(text("建议", "Suggested move"), suggestion));
      return blocks.join("");
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      normalizeSelection();
      byId("Status").innerHTML = renderStatus();
      const review = renderReview();
      byId("Review").innerHTML = review;
      byId("Review").classList.toggle("hidden", !review);
      byId("Cargo").innerHTML = renderCargo();
      byId("Main").innerHTML = renderMain();
      byId("Players").innerHTML = renderPlayers();
      explain.refresh();
      hintWidget.refresh();
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.phase !== data.view.phase) {
        selectedPick = null;
        doneArmed = false;
      }
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
    }

    function syncRoomConfig(state) {
      const checkbox = document.getElementById("packStackQuickGame");
      if (!state || state.game_type !== GAME_ID || !checkbox) return;
      const quick = !!(state.game_config && Number(state.game_config.starting_points) === 40);
      const signature = JSON.stringify([state.room_id, quick]);
      if (configSignature !== signature) checkbox.checked = quick;
      configSignature = signature;
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selectedPick = null;
        selectedSize = null;
        doneArmed = false;
        busy = false;
        estimateCache.clear();
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
      syncRoomConfig(room);
    }

    function togglePick(choice) {
      if (!can("pick_truck")) return;
      const same = selectedPick && selectedPick.source === choice.source && selectedPick.owner === (choice.owner || null) && selectedPick.truck === (choice.truck || null);
      selectedPick = same ? null : { source: choice.source, owner: choice.owner || null, truck: choice.truck || null };
      render();
    }

    function commitPick() {
      if (!selectedPick) return;
      const action = selectedPick.source === "deck"
        ? { type: "pick_truck", source: "deck" }
        : { type: "pick_truck", source: "offer", owner: selectedPick.owner, truck: selectedPick.truck };
      selectedPick = null;
      send(action);
    }

    function previewPlacement(node) {
      clearPreview();
      if (!node) return;
      let action = null;
      try {
        action = JSON.parse(node.dataset.psPlace);
      } catch (error) {
        return;
      }
      const truck = myTruck();
      const player = me();
      if (!truck || !player) return;
      const level = findLevel(truck, columnHeights(truck, player.placements), action.size, action.row, action.col, action.axis);
      if (level === null) return;
      const covered = pieceCells({ size: action.size, row: action.row, col: action.col, axis: action.axis, level: level });
      covered.forEach(([row, col]) => {
        if (action.axis === "z") return;
        const cell = panel.querySelector(`[data-ps-cell="${row},${col}"]`);
        if (cell) cell.classList.add("is-preview");
      });
      node.classList.add("is-preview");
    }

    function clearPreview() {
      panel.querySelectorAll(".is-preview").forEach((node) => node.classList.remove("is-preview"));
    }

    // A press that turns into a scroll must not also act. The flag only lives
    // for the click that ends the gesture, so a keyboard or script click that
    // follows a cancelled drag is never swallowed.
    const endGesture = () => {
      press = null;
      setTimeout(() => {
        moved = false;
      }, 400);
    };
    panel.addEventListener("pointerdown", (event) => {
      press = { x: event.clientX, y: event.clientY };
      moved = false;
    });
    panel.addEventListener("pointermove", (event) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true;
    });
    panel.addEventListener("pointerup", () => {
      if (moved) endGesture();
      else press = null;
    });
    panel.addEventListener("pointercancel", () => {
      moved = true;
      endGesture();
    });
    panel.addEventListener("click", (event) => {
      if (moved) {
        moved = false;
        press = null;
        return;
      }
      const target = event.target;
      if (target.closest("[data-ps-cancel-pick]")) {
        selectedPick = null;
        render();
        return;
      }
      if (target.closest("[data-ps-commit-pick]")) {
        commitPick();
        return;
      }
      const card = target.closest("[data-ps-pick]");
      if (card) {
        if (card.getAttribute("aria-disabled") === "true") return;
        togglePick(JSON.parse(card.dataset.psPick));
        return;
      }
      const sizeButton = target.closest("[data-ps-size]");
      if (sizeButton && !sizeButton.disabled) {
        selectedSize = Number(sizeButton.dataset.psSize);
        render();
        return;
      }
      const axisButton = target.closest("[data-ps-axis]");
      if (axisButton && !axisButton.disabled) {
        axis = axisButton.dataset.psAxis;
        render();
        return;
      }
      const cell = target.closest("[data-ps-place]");
      if (cell && !cell.disabled) {
        clearPreview();
        send(JSON.parse(cell.dataset.psPlace));
        return;
      }
      const nudge = target.closest("[data-ps-nudge]");
      if (nudge && !nudge.disabled) {
        const piece = lastPiece();
        const parts = nudge.dataset.psNudge.split(",").map(Number);
        const action = piece ? nudgeTarget(piece, parts[0], parts[1]) : null;
        if (action) send(action);
        return;
      }
      const rotate = target.closest("[data-ps-rotate]");
      if (rotate && !rotate.disabled) {
        const piece = lastPiece();
        const action = piece ? rotateTarget(piece) : null;
        if (action) send(action);
        return;
      }
      if (target.closest("[data-ps-arm-done]")) {
        doneArmed = true;
        render();
        return;
      }
      if (target.closest("[data-ps-cancel-done]")) {
        doneArmed = false;
        render();
        return;
      }
      const action = target.closest("[data-ps-action]");
      if (action && !action.disabled) {
        doneArmed = false;
        send(JSON.parse(action.dataset.psAction));
        return;
      }
      const tipNode = target.closest("[data-ps-tip]");
      if (tipNode && !tipNode.closest("button, [role='button']")) {
        showTip(tipNode);
        return;
      }
      if (selectedPick || doneArmed) {
        selectedPick = null;
        doneArmed = false;
        render();
      }
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest("[data-ps-pick]");
      if (!card || card.getAttribute("aria-disabled") === "true") return;
      event.preventDefault();
      togglePick(JSON.parse(card.dataset.psPick));
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-ps-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button, [role='button']")) showTip(node);
      const cell = event.target.closest("[data-ps-place]");
      if (event.pointerType === "mouse" && cell) previewPlacement(cell);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.target.closest("[data-ps-tip]")) hideTip();
      if (event.target.closest("[data-ps-place]")) clearPreview();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (selectedPick || doneArmed) {
        selectedPick = null;
        doneArmed = false;
        render();
      }
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showPackStackHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        help.close();
        explain.exit();
        hideTip();
        hintWidget.close();
      }
    };
    window.getPackStackConfig = () => {
      const checkbox = document.getElementById("packStackQuickGame");
      return { starting_points: checkbox && checkbox.checked ? 40 : 75 };
    };
    window.updatePackStackConfigUI = () => {
      const box = byId("ConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };
    window.renderPackStackGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => {
      if (busy) {
        busy = false;
        clearTimeout(requestTimer);
        render();
      }
    });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    window.updatePackStackConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
