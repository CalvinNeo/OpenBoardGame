(function () {
  "use strict";

  const GAME_ID = "azul_sintra";
  const PREFIX = "azulSintra";
  const EXPLAIN_ATTR = "data-azul-sintra-explain";
  const TIP_ATTR = "data-azul-sintra-tip";
  const COLOR_NAMES = { blue: "Blue", yellow: "Yellow", red: "Red", orange: "Orange", white: "White", joker: "Any colour" };
  const MARKS = [
    { color: "#334155", shape: "circle" },
    { color: "#6d28d9", shape: "triangle" },
    { color: "#92400e", shape: "square" },
    { color: "#166534", shape: "diamond" },
  ];
  const GLYPHS = {
    blue: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l2 6.1 5.4-3.4-3.4 5.4 6.1 2-6.1 2 3.4 5.4-5.4-3.4-2 6.1-2-6.1-5.4 3.4 3.4-5.4-6.1-2 6.1-2-3.4-5.4 5.4 3.4z"/></svg>',
    yellow: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="3.2"/></svg>',
    red: '<svg viewBox="0 0 24 24" aria-hidden="true"><g stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 12V3M12 12l7.8-4.5M12 12l7.8 4.5M12 12v9M12 12L4.2 16.5M12 12L4.2 7.5"/></g><circle cx="12" cy="12" r="2.6"/></svg>',
    orange: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.6"/><circle cx="18.2" cy="9.5" r="2.6"/><circle cx="15.8" cy="17" r="2.6"/><circle cx="8.2" cy="17" r="2.6"/><circle cx="5.8" cy="9.5" r="2.6"/></svg>',
    white: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-dasharray="3.2 2.6"/><circle cx="12" cy="12" r="2.2"/></svg>',
    joker: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>',
  };
  const MARK_SHAPES = {
    circle: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5"/></svg>',
    triangle: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l5.2 9.5H.8z"/></svg>',
    square: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.2" y="1.2" width="9.6" height="9.6" rx="1.5"/></svg>',
    diamond: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .6l5.4 5.4L6 11.4.6 6z"/></svg>',
  };
  const PAWN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a4 4 0 0 1 2.6 7c2.3 1.2 3.6 3.4 3.4 6H6c-.2-2.6 1.1-4.8 3.4-6A4 4 0 0 1 12 2zm-6.5 15h13l1.5 4.5h-16z"/></svg>';
  const ICON_FLIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M17.5 2.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_PANE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="10" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M11 12h8m-3-3l3 3-3 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "花砖物语：琉璃之光", en: "Azul: Stained Glass of Sintra" },
    basic: {
      win: {
        zh: "六轮结束后总分最高的人获胜。分数来自完成的窗户、每轮的颜色奖励、宫殿奖励和终局的剩余玻璃片，碎玻璃会扣分。",
        en: "After six rounds the highest total wins. Points come from completed windows, the colour bonus each round, the palace bonus and leftover panes, minus broken glass.",
      },
      turn: {
        zh: "每回合要么从工厂或中央拿走一种颜色的全部玻璃片，放到工匠所在或右边的一条花纹条上，要么把工匠移回最左边的花纹条。",
        en: "Each turn either take every pane of one colour from a factory or the center and place them on the strip under your glazier or one to its right, or move your glazier back to the leftmost strip.",
      },
      key: {
        zh: "工匠只能向右走，放不下或拿多了的玻璃片会碎掉并扣分。完成左边的窗户时，右边已经放有玻璃片的窗户会一起再得分。",
        en: "Your glazier only moves right, and panes you cannot place break and cost points. Completing a window on the left scores again every window to its right that already holds a pane.",
      },
    },
    sections: [
      {
        id: "setup",
        label: { zh: "开局", en: "Setup" },
        html: {
          zh: "<p>每人有一块宫殿板和 8 条双面花纹条，每条 5 格。花纹条洗混后随机摆到 8 扇窗户上方，顶部的小图标显示的是背面的图案。带 2 个灰色万能格的那一面开局必须朝下。工匠(♟)开局站在最左边的花纹条上。</p><p>工厂数量按人数是 5、7、9 个，每个放 4 块玻璃片。回合指示条上 6 个位置各放一块玻璃片，轮到哪一轮，哪一块就是这一轮的颜色奖励。</p>",
          en: "<p>Each player has a palace board and 8 double-sided pattern strips of 5 spaces. The strips are shuffled above the 8 windows, and the small icon at the top of a strip shows the pattern on its back. The side with 2 grey joker spaces always starts face down. Your glazier(♟) starts above the leftmost strip.</p><p>There are 5, 7 or 9 factories for 2, 3 or 4 players, each holding 4 panes. The round indicator holds one pane per round, and the pane of the current round is that round's bonus colour.</p>",
        },
      },
      {
        id: "take",
        label: { zh: "拿片与放置", en: "Taking panes" },
        html: {
          zh: "<p>从工厂拿：选一个工厂和一种颜色，拿走该颜色全部玻璃片，工厂里剩下的都滑到中央。从中央拿：拿走中央该颜色的全部玻璃片。本轮第一个从中央拿的人同时拿起始标记(1st)，碎玻璃轨道下移一格，并成为下一轮的先手。</p><p>拿到的玻璃片必须全部放在同一条花纹条上，只能放在工匠所在的那条或它右边的任意一条，然后工匠移到这条上。空格颜色相同才能放，灰色万能格可以放任何颜色。放不下的玻璃片全部碎掉，每碎一块，碎玻璃轨道下移一格。</p><p>只要工匠够得着的花纹条上有同色空格，就必须放上去，不能故意全部摔碎。</p>",
          en: "<p>From a factory: pick one factory and one colour, take every pane of that colour, and slide the rest into the center. From the center: take every pane of that colour there. The first player to take from the center in a round also takes the start tile(1st), moves one step down the broken glass track and starts the next round.</p><p>All the panes you took go on one pattern strip, either the one under your glazier or any strip to its right, and the glazier then moves to that strip. A pane only fits a space of its own colour, and a grey joker space takes any colour. Panes that do not fit break, and each one moves your marker one step down the broken glass track.</p><p>As long as a strip within reach has a free matching space you must place the panes there, even if you would rather drop them all.</p>",
        },
      },
      {
        id: "glazier",
        label: { zh: "工匠", en: "Glazier" },
        html: {
          zh: "<p>工匠(♟)只能向右移动，不能回头。把玻璃片放到右边的花纹条时，工匠跟着过去，之后左边的花纹条就够不着了。花掉一整个回合可以把工匠移回最左边还摆着花纹条的位置，工匠已经在那里时不能这样做。</p>",
          en: "<p>Your glazier(♟) only moves right. When you place panes on a strip to the right it follows, and the strips on its left are out of reach. You may spend a whole turn moving it back to the leftmost strip that still holds a pattern strip, unless it is already there.</p>",
        },
      },
      {
        id: "windows",
        label: { zh: "完成窗户", en: "Completing windows" },
        html: {
          zh: "<p>花纹条 5 格填满就立刻结算。先数这条上与本轮奖励色相同的玻璃片，每块 1 分。然后把 5 块玻璃片都拿下来，4 块放进玻璃塔，留 1 块放到下方窗户的上格。第一次完成时把花纹条翻到另一面，第二次完成时窗户上下两格都填满，花纹条移出游戏。</p><p>每次完成窗户，得窗户下方的分值，再加上它右边所有已经放有玻璃片的窗户的分值。所以先把玻璃片放进右边的窗户，再去完成左边的窗户，分数会更高。</p><p>使用 B 面时，留下的那块玻璃片要自己选，因为终局奖励会数它的颜色。</p>",
          en: "<p>A strip scores as soon as its 5 spaces are full. First count the panes on it that match this round's bonus colour, 1 point each. Then take all 5 panes off, drop 4 into the glass tower and place 1 on the top frame of the window below. The first time you complete a strip it flips to its other side, and the second time the window has both frames filled and the strip leaves the game.</p><p>Each completion scores the value printed under that window plus the values of every window to its right that already holds a pane. Seeding the right-hand windows first and finishing the left-hand ones later therefore scores more.</p><p>On side B you choose which pane to keep, because the end-game bonus counts its colour.</p>",
        },
      },
      {
        id: "broken",
        label: { zh: "碎玻璃", en: "Broken glass" },
        html: {
          zh: "<p>每碎一块玻璃片，碎玻璃轨道上的标记下移一格。轨道各格的扣分是 0、-1、-2、-4、-5、-8、-10、-12、-15、-18。标记走到最后一格时立刻扣 18 分并回到起点。终局时按标记所在格扣分。</p>",
          en: "<p>Every broken pane moves your marker one step down the broken glass track. The steps cost 0, -1, -2, -4, -5, -8, -10, -12, -15 and -18. Reaching the last step costs 18 points at once and sends the marker back to the top. At the end of the game you lose the points of the step your marker is on.</p>",
        },
      },
      {
        id: "end",
        label: { zh: "终局", en: "End of the game" },
        html: {
          zh: "<p>六轮结束后依次结算。花纹条上每剩 3 块玻璃片得 1 分。碎玻璃按标记位置扣分。宫殿奖励按房间选择的版面：A 面有 4 个装饰，每个装饰周围 4 个窗格，填 2 格得 3 分、3 格得 6 分、4 格得 10 分。B 面数完成的窗户数，乘上自己窗户上数量最多的那种颜色的玻璃片数。</p><p>总分最高的人获胜。同分时碎玻璃扣分少的人获胜，再相同就共享胜利。</p>",
          en: "<p>After six rounds the final scoring adds 1 point for every 3 panes left on your strips and subtracts the broken glass step of your marker. The palace bonus depends on the side chosen in the room: side A has 4 ornaments, and each ornament scores 3, 6 or 10 points when 2, 3 or 4 of the frame spaces around it hold a pane. Side B multiplies your completed windows by the number of panes of your most common colour on the windows.</p><p>The highest total wins. On a tie the player who lost fewer points to broken glass wins, and if that is level too the victory is shared.</p>",
        },
      },
      {
        id: "controls",
        label: { zh: "操作", en: "Controls" },
        html: {
          zh: "<p>点工厂或中央的一种颜色，再点发亮的目标花纹条，确认条里会写明放几块、碎几块，点 Confirm 确认，点 Cancel 或空白处取消。点 Reset glazier 可以把工匠移回最左边。每一轮结束后所有人点 Next Round 才会继续。</p><p>玻璃片的颜色和形状：蓝(八角星)、黄(圆环)、红(六辐轮)、橙(五点花)、白(虚线圈)。花纹条顶部的 5 格小图标是它背面的图案。</p>",
          en: "<p>Tap a colour in a factory or the center, then tap a highlighted strip. The confirmation bar says how many panes are placed and how many break. Press Confirm to play, or Cancel or empty space to drop the selection. Reset glazier moves your glazier back to the left. After each round everyone presses Next Round.</p><p>Pane colours and shapes: Blue (eight-point star), Yellow (ring), Red (six-spoke wheel), Orange (five dots), White (dashed ring). The 5-cell icon at the top of a strip is the pattern on its back.</p>",
        },
      },
    ],
  };

  const EXPLANATIONS = {
    status: {
      zh: "状态栏：当前是第几轮、本轮的颜色奖励、轮到谁、布袋和玻璃塔里还剩多少玻璃片、房间选的宫殿版面。",
      en: "Status bar: the current round, this round's bonus colour, whose turn it is, how many panes are left in the bag and the tower, and the palace side chosen for the room.",
    },
    market: {
      zh: "公共区域：工厂和中央。这里是所有人轮流拿玻璃片的地方。",
      en: "The shared market: factories and the center. Everyone takes panes from here in turn.",
    },
    factories: {
      zh: "工厂：每个工厂有 4 块玻璃片。从工厂拿走一种颜色的全部玻璃片后，剩下的会滑到中央。工厂数量按人数是 5、7、9 个。",
      en: "Factories: each holds 4 panes. After you take every pane of one colour from a factory, the rest slide into the center. There are 5, 7 or 9 factories for 2, 3 or 4 players.",
    },
    center: {
      zh: "中央：从工厂滑下来的玻璃片堆在这里。拿走一种颜色的全部玻璃片。本轮第一个从这里拿的人要同时拿起始标记(1st)，碎 1 块玻璃片，并成为下一轮先手。",
      en: "Center: panes from the factories pile up here. Take every pane of one colour. The first player to take from here in a round also takes the start tile (1st), breaks 1 pane and starts the next round.",
    },
    palace: {
      zh: "你的宫殿：上面是 8 条花纹条，下面是 8 扇窗户。工匠(♟)站在花纹条上方，标出你够得着的范围。",
      en: "Your palace: 8 pattern strips above 8 windows. Your glazier (pawn) stands above a strip and marks how far you can reach.",
    },
    reset: {
      zh: "Reset glazier：花掉一整个回合，把工匠移回最左边还摆着花纹条的位置。工匠已经在那里时不能使用。",
      en: "Reset glazier: spend a whole turn moving your glazier back to the leftmost slot that still holds a strip. It is unavailable when the glazier is already there.",
    },
    grid: {
      zh: "花纹条和窗户：每条花纹条有 5 格，只能放同色玻璃片（灰色万能格除外）。填满后立刻结算，并给下方的窗户放一块玻璃片。窗户下方的数字是每次完成时得到的分数。",
      en: "Strips and windows: each strip has 5 spaces that only take panes of the printed colour (grey joker spaces take any). A full strip scores at once and puts one pane on the window below. The number under a window is what it scores each time.",
    },
    broken: {
      zh: "碎玻璃轨道：每碎一块玻璃片，标记下移一格。走到最后一格立刻扣 18 分并回到起点，终局时按标记所在格扣分。",
      en: "Broken glass track: every broken pane moves your marker one step down. Reaching the last step costs 18 points at once and sends the marker back to the top. At the end you lose the points of the step you are on.",
    },
    opponents: {
      zh: "其他玩家的宫殿：缩略图显示他们的花纹条、窗户和工匠位置。点名字旁边的分数可以看得分组成。",
      en: "The other palaces: the thumbnails show their strips, windows and glazier. Tap a score next to a name to see its components.",
    },
    dock: {
      zh: "弹出面板：每轮结束的小结、终局计分表，或者 B 面完成窗户时选择留下的玻璃片。点 View board 可以暂时收起，查看主板图。",
      en: "Popup panel: the round summary, the final score table, or the choice of which pane to keep on side B. View board tucks it away so you can read the table.",
    },
    pane: {
      zh: "玻璃片：点一种颜色，就会选中这个工厂（或中央）里该颜色的全部玻璃片。再点一条发亮的花纹条决定放在哪里。",
      en: "A glass pane: tap a colour to select every pane of that colour in this factory (or the center), then tap a highlighted strip to choose where they go.",
    },
    strip: {
      zh: "花纹条：5 格只能放同色玻璃片，灰色万能格可以放任何颜色。顶部的小图标是背面的图案。工匠所在的花纹条和它右边的都可以放，左边的够不着。",
      en: "A pattern strip: its 5 spaces take panes of the printed colour, and grey joker spaces take any colour. The small icon on top is the pattern on the back. You may place on the strip under your glazier or any strip to its right, never to its left.",
    },
    window: {
      zh: "窗户：上下两个窗格。第一次完成上方的花纹条时放上格，第二次完成时放下格并把花纹条移出游戏。每次完成都得窗户下方的分数，再加上右边已有玻璃片的窗户的分数。",
      en: "A window with two frame spaces. The first completion of the strip above fills the top frame, the second fills the bottom frame and removes the strip. Each completion scores the value under the window plus the values of the windows to its right that already hold a pane.",
    },
    value: {
      zh: "窗户分值：每次完成这扇窗户上方的花纹条时得到这么多分，并且右边所有已有玻璃片的窗户也会各得它们自己的分值。",
      en: "Window value: you score this much each time the strip above this window is completed, and every window to the right that holds a pane scores its own value again.",
    },
    ornament: {
      zh: "装饰（A 面）：它周围的 4 个窗格就是左右两扇窗户的上下格。终局时填 2 格得 3 分、3 格得 6 分、4 格得 10 分。",
      en: "Ornament (side A): the 4 frame spaces around it are the two frames of the windows on either side. At the end it scores 3, 6 or 10 points when 2, 3 or 4 of them hold a pane.",
    },
    glazier: {
      zh: "工匠：只能向右移动。花纹条完成后工匠留在原地，所以它可能站在一条已经移走的花纹条上方。",
      en: "Your glazier: it only moves right. It stays put when a strip is completed, so it can end up above a slot whose strip has been removed.",
    },
    token: {
      zh: "起始标记：本轮第一个从中央拿玻璃片的人拿走它，碎 1 块玻璃片，并在下一轮先手。",
      en: "Start tile: the first player to take from the center this round takes it, breaks 1 pane and starts the next round.",
    },
    mini: {
      zh: "缩略宫殿：每列是一条花纹条（上面 5 格）和它下方的窗户（2 格）。淡色格是还没放玻璃片的空格，顶部的小圆点是工匠。",
      en: "Mini palace: each column is a pattern strip (5 cells) above its window (2 cells). Pale cells are still empty and the small dot on top is the glazier.",
    },
    score: {
      zh: "分数：点一下可以看这个玩家的得分组成。",
      en: "Score: tap it to see how this player earned the points.",
    },
  };

  let view = null;
  let selection = null;
  let target = null;
  let resetArmed = false;
  let keepPick = null;
  let dockKind = "";
  let dockMinimized = false;
  let bannerTimer = null;
  let tipTimer = null;
  let panel = null;
  let help = null;
  let explain = null;
  let hint = null;

  const byId = (suffix) => document.getElementById(PREFIX + suffix);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function can(action) {
    return !!view && Array.isArray(view.legal_actions) && view.legal_actions.indexOf(action) >= 0;
  }

  function playerById(pid) {
    if (!view || !Array.isArray(view.players)) return null;
    return view.players.find((player) => player.player_id === pid) || null;
  }

  function self() {
    return view ? playerById(view.you) : null;
  }

  function playerName(pid) {
    const player = playerById(pid);
    return player && player.name ? player.name : "Player";
  }

  function markFor(pid) {
    const index = view && Array.isArray(view.players) ? view.players.findIndex((player) => player.player_id === pid) : 0;
    return MARKS[(index + MARKS.length) % MARKS.length];
  }

  function fmt(value) {
    const amount = Number(value) || 0;
    if (amount === 0) return "0";
    return amount > 0 ? "+" + amount : "-" + Math.abs(amount);
  }

  function makePane(color) {
    const pane = el("span", "sintra-pane sintra-pane--" + color);
    pane.innerHTML = GLYPHS[color] || "";
    return pane;
  }

  function makeMark(pid) {
    const mark = markFor(pid);
    const node = el("span", "sintra-mark");
    node.style.setProperty("--mark", mark.color);
    node.innerHTML = MARK_SHAPES[mark.shape];
    return node;
  }

  function makeMiniIcon(pattern) {
    const icon = el("span", "sintra-mini-icon");
    const cells = [pattern[0], null, pattern[1], null, pattern[2], null, pattern[3], null, pattern[4]];
    cells.forEach((color) => {
      const cell = el("i", "sintra-mini-cell");
      if (color) cell.className = "sintra-mini-cell has-color sintra-c--" + color;
      icon.appendChild(cell);
    });
    return icon;
  }

  function freeSpaces(slot, color) {
    let free = 0;
    for (let index = 0; index < slot.pattern.length; index += 1) {
      if (slot.panes[index] === null && (slot.pattern[index] === color || slot.pattern[index] === "joker")) free += 1;
    }
    return free;
  }

  function placeableStrips(me, color) {
    const list = [];
    me.strips.forEach((slot, index) => {
      if (!slot.removed && index >= me.glazier && freeSpaces(slot, color) > 0) list.push(index);
    });
    return list;
  }

  function sourceTiles(source) {
    if (!view || !source) return [];
    if (source.type === "center") return Array.isArray(view.center) ? view.center : [];
    const factory = Array.isArray(view.factories) ? view.factories[source.index] : null;
    return Array.isArray(factory) ? factory : [];
  }

  function selectedCount() {
    if (!selection) return 0;
    return sourceTiles(selection.source).filter((tile) => tile === selection.color).length;
  }

  function completedWindows(player) {
    let count = 0;
    player.windows.forEach((window) => { if (window[0] !== null && window[1] !== null) count += 1; });
    return count;
  }

  function panesOnStrips(player) {
    let count = 0;
    player.strips.forEach((slot) => slot.panes.forEach((pane) => { if (pane !== null) count += 1; }));
    return count;
  }

  function statusText() {
    if (!view) return "-";
    if (view.phase === "round_end") return "Round complete";
    if (view.phase === "final_review") return "Final scoring";
    if (view.game_over) return "Game over";
    return playerName(view.current_turn);
  }

  function renderStatus() {
    const node = byId("Status");
    node.replaceChildren();
    if (!view) {
      node.appendChild(el("span", "sintra-hint", "Waiting for the game to start."));
      return;
    }
    const round = el("span", "sintra-stat");
    round.appendChild(el("span", "", "Round"));
    round.appendChild(el("b", "", view.round + " / " + view.rounds));
    node.appendChild(round);

    const track = el("span", "sintra-stat sintra-round-track");
    track.appendChild(el("span", "", "Bonus"));
    view.round_colors.forEach((color, index) => {
      const wrap = el("span", index + 1 < view.round ? "is-past" : (index + 1 === view.round ? "is-now" : ""));
      wrap.appendChild(makePane(color));
      track.appendChild(wrap);
    });
    track.setAttribute(TIP_ATTR, "Round indicator: the highlighted pane is the bonus colour of this round, and a completed strip scores 1 point for each pane of that colour. The other panes are the bonus colours of the coming rounds.");
    track.tabIndex = 0;
    node.appendChild(track);

    const turn = el("span", "sintra-stat");
    turn.appendChild(el("span", "", view.phase === "drafting" || view.phase === "keep_choice" ? "Turn" : "Status"));
    turn.appendChild(el("b", "", statusText()));
    node.appendChild(turn);

    const bag = el("span", "sintra-stat");
    bag.appendChild(el("span", "", "Bag"));
    bag.appendChild(el("b", "", view.bag_count));
    bag.setAttribute(TIP_ATTR, "Panes left in the bag. When the bag runs out, the glass tower is shuffled back into it.");
    bag.tabIndex = 0;
    node.appendChild(bag);

    const tower = el("span", "sintra-stat");
    tower.appendChild(el("span", "", "Tower"));
    tower.appendChild(el("b", "", view.tower_count));
    tower.setAttribute(TIP_ATTR, "Panes in the glass tower: broken panes and the panes taken off completed strips.");
    tower.tabIndex = 0;
    node.appendChild(tower);

    const side = el("span", "sintra-stat");
    side.appendChild(el("span", "", "Palace side"));
    side.appendChild(el("b", "", view.board_side));
    side.setAttribute(TIP_ATTR, view.board_side === "A"
      ? "Side A: the end-game bonus comes from the 4 ornaments between the windows."
      : "Side B: the end-game bonus is completed windows times your most common window colour.");
    side.tabIndex = 0;
    node.appendChild(side);
  }

  function selectSource(source, color) {
    if (!can("take_panes")) return;
    if (selection && selection.source.type === source.type && selection.source.index === source.index && selection.color === color) {
      clearSelection();
      return;
    }
    selection = { source: source, color: color };
    target = null;
    const me = self();
    if (me && !placeableStrips(me, color).length) target = -1;
    render();
  }

  function clearSelection() {
    selection = null;
    target = null;
    resetArmed = false;
    render();
  }

  function renderFactories() {
    const node = byId("Factories");
    node.replaceChildren();
    if (!view) return;
    const active = can("take_panes");
    view.factories.forEach((factory, index) => {
      const disc = el("div", "sintra-factory");
      const isSource = !!selection && selection.source.type === "factory" && selection.source.index === index;
      if (!factory.length) {
        disc.classList.add("is-empty");
        disc.appendChild(el("span", "sintra-hint", "Empty"));
      }
      if (isSource) disc.classList.add("is-source");
      factory.forEach((color) => {
        const button = el("button", "sintra-pane-btn");
        button.type = "button";
        button.appendChild(makePane(color));
        const chosen = isSource && selection.color === color;
        if (isSource) button.classList.add(chosen ? "is-selected" : "is-dim");
        button.setAttribute("aria-pressed", String(!!chosen));
        button.setAttribute("aria-disabled", String(!active));
        button.setAttribute("aria-label", "Take " + COLOR_NAMES[color] + " from Factory " + (index + 1));
        button.setAttribute(EXPLAIN_ATTR, "pane");
        button.addEventListener("click", () => selectSource({ type: "factory", index: index }, color));
        disc.appendChild(button);
      });
      node.appendChild(disc);
    });
  }

  function renderCenter() {
    const node = byId("Center");
    node.replaceChildren();
    if (!view) return;
    const active = can("take_panes");
    if (view.center_token) {
      const token = el("span", "sintra-token", "1st");
      token.setAttribute(EXPLAIN_ATTR, "token");
      token.setAttribute(TIP_ATTR, "Start tile: the first player to take from the center this round takes it, breaks 1 pane and starts the next round.");
      token.tabIndex = 0;
      node.appendChild(token);
    }
    if (!view.center.length) {
      node.appendChild(el("span", "sintra-hint", "Empty"));
      return;
    }
    view.colors.forEach((color) => {
      const count = view.center.filter((tile) => tile === color).length;
      if (!count) return;
      const chip = el("button", "sintra-chip");
      chip.type = "button";
      chip.appendChild(makePane(color));
      chip.appendChild(el("span", "", "×" + count));
      const chosen = !!selection && selection.source.type === "center" && selection.color === color;
      if (chosen) chip.classList.add("is-selected");
      chip.setAttribute("aria-pressed", String(chosen));
      chip.setAttribute("aria-disabled", String(!active));
      chip.setAttribute("aria-label", "Take " + count + " " + COLOR_NAMES[color] + " from the center");
      chip.setAttribute(EXPLAIN_ATTR, "pane");
      chip.addEventListener("click", () => selectSource({ type: "center" }, color));
      node.appendChild(chip);
    });
  }

  function confirmText() {
    const me = self();
    if (!me || !selection || target === null) return "";
    const count = selectedCount();
    const color = COLOR_NAMES[selection.color];
    const from = selection.source.type === "center" ? "the center" : "Factory " + (selection.source.index + 1);
    const token = selection.source.type === "center" && view.center_token;
    if (target < 0) {
      return "Break all " + count + " " + color + " from " + from + (token ? " and take the start tile" : "") + ": no strip within reach has a free space for it.";
    }
    const free = freeSpaces(me.strips[target], selection.color);
    const placed = Math.min(free, count);
    const broken = count - placed;
    let text = "Take " + count + " " + color + " from " + from + " to strip " + (target + 1) + ": place " + placed;
    if (broken) text += ", break " + broken;
    if (token) text += ", plus the start tile (1 broken)";
    return text;
  }

  function submitTarget() {
    if (!selection || target === null || !can("take_panes")) return;
    const action = { type: "take_panes", source: selection.source.type, color: selection.color, strip: target };
    if (selection.source.type === "factory") action.source_index = selection.source.index;
    sendAction(action);
    selection = null;
    target = null;
    render();
  }

  function renderConfirm() {
    const node = byId("Confirm");
    node.replaceChildren();
    node.hidden = true;
    if (!view || !selection || target === null || !can("take_panes")) return;
    const ok = el("button", "sintra-btn sintra-btn--primary", "Confirm");
    ok.type = "button";
    ok.addEventListener("click", submitTarget);
    const cancel = el("button", "sintra-btn", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", clearSelection);
    node.append(el("span", "sintra-confirm-text", confirmText()), ok, cancel);
    node.hidden = false;
  }

  function renderReset() {
    const node = byId("Reset");
    node.replaceChildren();
    const me = self();
    if (!me) return;
    if (!resetArmed) {
      const button = el("button", "sintra-btn", "Reset glazier");
      button.type = "button";
      button.disabled = !can("reset_glazier");
      button.addEventListener("click", () => { resetArmed = true; render(); });
      node.append(button, el("span", "sintra-hint", "Glazier on strip " + (me.glazier + 1)));
      return;
    }
    const ok = el("button", "sintra-btn sintra-btn--primary", "Confirm reset");
    ok.type = "button";
    ok.addEventListener("click", () => {
      resetArmed = false;
      sendAction({ type: "reset_glazier" });
      render();
    });
    const cancel = el("button", "sintra-btn", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", () => { resetArmed = false; render(); });
    node.append(el("span", "", "Move the glazier back to the leftmost strip? This uses your turn."), ok, cancel);
  }

  function makeGapColumn() {
    const col = el("div", "sintra-col sintra-col--gap");
    col.appendChild(el("div", "sintra-glazier-cell"));
    const ghost = el("div", "sintra-strip is-ghost");
    ghost.appendChild(el("span", "sintra-mini-icon"));
    for (let index = 0; index < 5; index += 1) ghost.appendChild(el("div", "sintra-space is-blank"));
    col.appendChild(ghost);
    const holder = el("div", "sintra-ornament");
    if (view.board_side === "A") {
      const mark = el("span", "sintra-ornament-mark");
      mark.setAttribute(EXPLAIN_ATTR, "ornament");
      mark.setAttribute(TIP_ATTR, "Ornament: at the end it scores 3, 6 or 10 points when 2, 3 or 4 of the 4 frame spaces around it hold a pane.");
      mark.tabIndex = 0;
      holder.appendChild(mark);
    } else {
      holder.appendChild(el("span", "sintra-pillar"));
    }
    col.appendChild(holder);
    col.appendChild(el("div", "sintra-value", ""));
    return col;
  }

  function renderPalace() {
    const grid = byId("Grid");
    grid.replaceChildren();
    const me = self();
    if (!me || !view) return;
    const active = can("take_panes") && !!selection;
    const count = selectedCount();
    const mark = markFor(me.player_id);
    for (let index = 0; index < 8; index += 1) {
      const slot = me.strips[index];
      const col = el("div", "sintra-col");
      col.dataset.slot = String(index);
      if (index < me.glazier) col.classList.add("is-unreachable");
      const glazierCell = el("div", "sintra-glazier-cell");
      if (me.glazier === index) {
        const pawn = el("span", "sintra-pawn");
        pawn.style.setProperty("--mark", mark.color);
        pawn.innerHTML = PAWN_SVG;
        pawn.setAttribute(EXPLAIN_ATTR, "glazier");
        glazierCell.appendChild(pawn);
      }
      col.appendChild(glazierCell);

      const free = active && !slot.removed ? freeSpaces(slot, selection.color) : 0;
      const placeable = active && index >= me.glazier && free > 0;
      const strip = el(placeable ? "button" : "div", "sintra-strip");
      if (placeable) {
        const placed = Math.min(free, count);
        const broken = count - placed;
        strip.type = "button";
        strip.setAttribute("aria-label", "Strip " + (index + 1) + ": place " + placed + (broken ? ", break " + broken : ""));
        if (broken) strip.classList.add("has-break");
        strip.addEventListener("click", () => { target = index; render(); });
      }
      if (placeable) strip.classList.add("is-placeable");
      if (target === index) strip.classList.add("is-target");
      if (slot.removed) strip.classList.add("is-removed");
      strip.setAttribute(EXPLAIN_ATTR, "strip");
      strip.appendChild(makeMiniIcon(slot.reverse));

      const willFill = new Array(slot.pattern.length).fill(false);
      let toFill = placeable ? Math.min(free, count) : 0;
      [false, true].forEach((jokers) => {
        for (let k = 0; k < slot.pattern.length && toFill > 0; k += 1) {
          if (slot.panes[k] !== null || willFill[k]) continue;
          const space = slot.pattern[k];
          if (space === selection.color || (jokers && space === "joker")) {
            willFill[k] = true;
            toFill -= 1;
          }
        }
      });
      slot.pattern.forEach((space, k) => {
        const cell = el("div", "sintra-space");
        const pane = slot.panes[k];
        if (pane) {
          cell.classList.add("is-filled");
          cell.appendChild(makePane(pane));
        } else if (slot.removed) {
          cell.classList.add("is-blank");
        } else {
          cell.classList.add("is-empty");
          if (willFill[k]) cell.classList.add("will-fill");
          cell.appendChild(makePane(space));
        }
        strip.appendChild(cell);
      });
      col.appendChild(strip);

      const windowNode = el("div", "sintra-window");
      windowNode.setAttribute(EXPLAIN_ATTR, "window");
      [0, 1].forEach((k) => {
        const frame = el("div", "sintra-frame");
        const pane = me.windows[index][k];
        if (pane) {
          frame.appendChild(makePane(pane));
        } else {
          frame.classList.add("is-empty");
          const icon = el("span", "sintra-frame-icon");
          icon.innerHTML = k === 0 ? ICON_FLIP : ICON_PANE;
          frame.appendChild(icon);
        }
        windowNode.appendChild(frame);
      });
      col.appendChild(windowNode);

      const value = view.window_values[index];
      const valueNode = el("div", "sintra-value", value);
      valueNode.setAttribute(EXPLAIN_ATTR, "value");
      valueNode.setAttribute(TIP_ATTR, "Window " + (index + 1) + " scores " + value + " points each time the strip above it is completed.");
      valueNode.tabIndex = 0;
      col.appendChild(valueNode);

      grid.appendChild(col);
      if (index % 2 === 0 && index < 7) grid.appendChild(makeGapColumn());
    }
  }

  function renderBroken() {
    const node = byId("Broken");
    node.replaceChildren();
    const me = self();
    if (!me || !view) return;
    node.appendChild(el("span", "", "Broken glass"));
    const track = el("span", "sintra-track");
    view.broken_track.forEach((value, index) => {
      const cell = el("span", "sintra-track-cell", value === 0 ? "0" : "-" + Math.abs(value));
      if (index < me.broken) cell.classList.add("is-passed");
      if (index === me.broken) cell.classList.add("is-here");
      cell.setAttribute(TIP_ATTR, index === me.broken
        ? "Your marker is here: " + value + " points at the end of the game."
        : "Step " + index + " costs " + value + " points.");
      track.appendChild(cell);
    });
    node.append(track, el("span", "sintra-hint", "now " + fmt(me.broken_penalty)));
  }

  function makeMiniPalace(player) {
    const mini = el("div", "sintra-mini");
    mini.setAttribute(EXPLAIN_ATTR, "mini");
    mini.setAttribute(TIP_ATTR, "Mini palace: 5 strip cells above 2 window frames per column, with the glazier as a dot on top. Pale cells are still empty.");
    mini.tabIndex = 0;
    player.strips.forEach((slot, index) => {
      const col = el("div", "sintra-mini-col");
      if (slot.removed) col.classList.add("is-removed");
      const glazier = el("span", "sintra-mini-glazier");
      if (player.glazier === index) glazier.appendChild(el("i"));
      col.appendChild(glazier);
      slot.pattern.forEach((space, k) => {
        const pane = slot.panes[k];
        const cell = el("span", "sintra-mini-cell sintra-c--" + (pane || space));
        if (!pane) cell.classList.add("is-empty");
        col.appendChild(cell);
      });
      player.windows[index].forEach((pane) => {
        const cell = el("span", "sintra-mini-cell");
        if (pane) cell.classList.add("sintra-c--" + pane);
        else cell.classList.add("is-frame");
        col.appendChild(cell);
      });
      mini.appendChild(col);
    });
    return mini;
  }

  function showBanner(player) {
    const node = byId("Banner");
    const breakdown = player.score_breakdown || {};
    const parts = [
      "Windows " + fmt(breakdown.window_points),
      "Colour bonus " + fmt(breakdown.color_bonus),
      "Broken glass " + fmt(-(breakdown.broken_immediate || 0)),
    ];
    node.textContent = (player.name || "Player") + " · " + player.score + " pts — " + parts.join(" · ");
    node.hidden = false;
    window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => { node.hidden = true; }, 5000);
  }

  function renderOpponents() {
    const node = byId("Opponents");
    node.replaceChildren();
    if (!view) return;
    view.players.forEach((player) => {
      if (player.player_id === view.you) return;
      const card = el("div", "sintra-opp");
      if (player.player_id === view.current_turn) card.classList.add("is-current");
      card.style.setProperty("--mark", markFor(player.player_id).color);
      card.appendChild(makeMiniPalace(player));
      const info = el("div", "sintra-opp-info");
      const name = el("div", "sintra-opp-name");
      name.appendChild(makeMark(player.player_id));
      name.appendChild(el("span", "", player.name || "Player"));
      if (player.has_start_token) {
        const token = el("span", "sintra-token is-small", "1st");
        token.setAttribute(TIP_ATTR, "This player starts the next round.");
        name.appendChild(token);
      }
      const score = el("button", "sintra-score-btn", player.score + " pts");
      score.type = "button";
      score.setAttribute(EXPLAIN_ATTR, "score");
      score.setAttribute("aria-label", "Show the score breakdown of " + (player.name || "Player"));
      score.addEventListener("click", () => showBanner(player));
      name.appendChild(score);
      info.appendChild(name);
      info.appendChild(el("div", "sintra-opp-line", "Broken glass " + fmt(player.broken_penalty) + " · windows " + completedWindows(player) + "/8"));
      info.appendChild(el("div", "sintra-opp-line", "Panes on strips " + panesOnStrips(player)));
      card.appendChild(info);
      node.appendChild(card);
    });
  }

  function logText(entry) {
    const name = playerName(entry.player_id);
    if (entry.kind === "take") {
      const from = entry.source === "center" ? "the center" : "Factory " + (entry.source_index + 1);
      let text = name + " took " + entry.count + " " + COLOR_NAMES[entry.color] + " from " + from;
      if (entry.slot >= 0) {
        text += " to strip " + (entry.slot + 1) + " (" + entry.placed + " placed";
        if (entry.broken) text += ", " + entry.broken + " broken";
        text += ")";
      } else {
        text += " (all " + entry.broken + " broken)";
      }
      if (entry.token) text += " and the start tile";
      if (entry.lost) text += ", lost " + entry.lost;
      return text;
    }
    if (entry.kind === "complete") {
      return name + " completed window " + (entry.slot + 1) + " for " + entry.points + " points"
        + (entry.bonus ? " (colour bonus " + entry.bonus + ")" : "")
        + (entry.removed ? " and removed the strip" : "");
    }
    if (entry.kind === "reset") return name + " moved the glazier back to strip " + (entry.slot + 1);
    if (entry.kind === "round_start") return "Round " + entry.round + " starts with " + name;
    return name;
  }

  function renderLog() {
    const node = byId("Log");
    node.replaceChildren();
    if (!view) return;
    view.log.slice().reverse().forEach((entry) => {
      node.appendChild(el("li", "", logText(entry)));
    });
  }

  function dockTitle(kind) {
    if (kind === "round") return "Round " + view.round + " complete";
    if (kind === "final") return "Final scoring";
    if (kind === "over") return "Final scores";
    return "Keep a pane";
  }

  function waitingText() {
    const waiting = view.players
      .filter((player) => view.ready.indexOf(player.player_id) < 0)
      .map((player) => player.name || "Player");
    return waiting.length ? "Waiting for " + waiting.join(", ") : "";
  }

  function tableHead(titles, tips) {
    const row = el("tr");
    titles.forEach((title, index) => {
      const cell = el("th", "", title);
      const tip = tips && tips[index];
      if (tip) {
        cell.setAttribute(TIP_ATTR, tip);
        cell.tabIndex = 0;
      }
      row.appendChild(cell);
    });
    return row;
  }

  function renderRoundDock(node) {
    const summary = view.round_summary;
    if (summary) {
      const scroll = el("div", "sintra-table-scroll");
      const table = el("table", "sintra-table");
      table.appendChild(tableHead(
        ["Player", "Score", "Placed", "Broken", "Windows", "Bonus", "Points"],
        ["", "Score after this round.", "Panes placed on strips this round.", "Panes that broke this round.", "Strips completed this round.", "Colour bonus: 1 point per pane of this round's bonus colour on a completed strip.", "Window points: the completed window plus the windows to its right that hold a pane."],
      ));
      summary.players.forEach((entry) => {
        const row = el("tr", entry.player_id === view.you ? "is-me" : "");
        row.appendChild(el("td", "", playerName(entry.player_id) + (entry.token ? " (1st)" : "")));
        row.appendChild(el("td", "", entry.score));
        row.appendChild(el("td", "", entry.placed));
        row.appendChild(el("td", "", entry.broken));
        row.appendChild(el("td", "", entry.windows.length));
        row.appendChild(el("td", "", fmt(entry.color_bonus)));
        row.appendChild(el("td", "", fmt(entry.window_points)));
        table.appendChild(row);
      });
      scroll.appendChild(table);
      node.appendChild(scroll);
      if (summary.next_round_color) {
        const note = el("p", "sintra-dock-note", "Next round bonus colour: ");
        note.appendChild(makePane(summary.next_round_color));
        node.appendChild(note);
      }
    }
    const actions = el("div", "sintra-dock-actions");
    const ready = can("next_round");
    const button = el("button", "sintra-btn sintra-btn--primary", ready ? "Next Round" : "Waiting");
    button.type = "button";
    button.disabled = !ready;
    button.addEventListener("click", () => { sendAction({ type: "next_round" }); });
    actions.appendChild(button);
    if (!ready) actions.appendChild(el("span", "sintra-hint", waitingText()));
    node.appendChild(actions);
  }

  function renderFinalDock(node, kind) {
    const final = view.final || {};
    const scroll = el("div", "sintra-table-scroll");
    const table = el("table", "sintra-table");
    table.appendChild(tableHead(
      ["Player", "Total", "Windows", "Bonus", "Left", "Palace", "Glass"],
      ["", "Final score.", "Points from completed windows.", "Colour bonus points.", "1 point per 3 panes left on your strips, with the panes left in brackets.", "Palace bonus.", "Broken glass: lost during the game / lost at the end."],
    ));
    const details = el("ul", "sintra-dock-details");
    view.players.forEach((player) => {
      const entry = final[player.player_id];
      if (!entry) return;
      const winner = view.winner.indexOf(player.player_id) >= 0;
      const row = el("tr", (player.player_id === view.you ? "is-me " : "") + (winner ? "is-winner" : ""));
      row.appendChild(el("td", "", (player.name || "Player") + (winner ? " (winner)" : "")));
      row.appendChild(el("td", "", entry.total));
      row.appendChild(el("td", "", fmt(entry.window_points)));
      row.appendChild(el("td", "", fmt(entry.color_bonus)));
      row.appendChild(el("td", "", fmt(entry.leftover_points) + " (" + entry.leftover_panes + ")"));
      row.appendChild(el("td", "", fmt(entry.palace_bonus)));
      row.appendChild(el("td", "", fmt(-entry.broken_immediate) + " / " + fmt(entry.broken_final)));
      table.appendChild(row);

      const detail = entry.palace_detail || {};
      let text = (player.name || "Player") + ": palace ";
      if (detail.side === "B") {
        text += detail.completed_windows + " completed windows × " + detail.color_count + " "
          + (detail.color ? COLOR_NAMES[detail.color] : "-") + " = " + fmt(entry.palace_bonus);
      } else {
        text += (detail.ornaments || []).map((ornament, index) => "ornament " + (index + 1) + " " + ornament.filled + "/4 = " + fmt(ornament.points)).join(", ");
      }
      text += " · broken glass " + fmt(-entry.broken_immediate) + " during the game and " + fmt(entry.broken_final) + " at the end";
      details.appendChild(el("li", "", text));
    });
    scroll.appendChild(table);
    node.append(scroll, details);
    if (kind === "over") {
      node.appendChild(el("p", "sintra-dock-note", "The game is over. Use Play Again in Room Control."));
      return;
    }
    const actions = el("div", "sintra-dock-actions");
    const ready = can("confirm_end");
    const button = el("button", "sintra-btn sintra-btn--primary", ready ? "Confirm" : "Waiting");
    button.type = "button";
    button.disabled = !ready;
    button.addEventListener("click", () => { sendAction({ type: "confirm_end" }); });
    actions.appendChild(button);
    if (!ready) actions.appendChild(el("span", "sintra-hint", waitingText()));
    node.appendChild(actions);
  }

  function renderKeepDock(node) {
    const pending = view.pending;
    const me = self();
    const panes = me && pending ? me.strips[pending.slot].panes : [];
    node.appendChild(el("p", "sintra-dock-note", "Window " + (pending.slot + 1) + " is complete. Choose the pane that stays on the palace window. Side B counts this colour at the end."));
    const options = el("div", "sintra-keep-options");
    pending.options.forEach((color) => {
      const count = panes.filter((pane) => pane === color).length;
      const option = el("button", "sintra-keep-option");
      option.type = "button";
      option.appendChild(makePane(color));
      option.appendChild(el("span", "", COLOR_NAMES[color] + (count > 1 ? " ×" + count : "")));
      if (keepPick === color) option.classList.add("is-picked");
      option.setAttribute("aria-pressed", String(keepPick === color));
      option.addEventListener("click", () => { keepPick = color; renderDock(); });
      options.appendChild(option);
    });
    node.appendChild(options);
    const actions = el("div", "sintra-dock-actions");
    const keep = el("button", "sintra-btn sintra-btn--primary", "Keep");
    keep.type = "button";
    keep.disabled = !keepPick;
    keep.addEventListener("click", () => {
      if (!keepPick) return;
      sendAction({ type: "keep_pane", color: keepPick });
      keepPick = null;
    });
    const cancel = el("button", "sintra-btn", "Cancel");
    cancel.type = "button";
    cancel.disabled = !keepPick;
    cancel.addEventListener("click", () => { keepPick = null; renderDock(); });
    actions.append(keep, cancel);
    node.appendChild(actions);
  }

  function renderDock() {
    const node = byId("Dock");
    node.replaceChildren();
    node.hidden = true;
    node.classList.remove("is-min");
    if (!view) return;
    let kind = "";
    if (view.phase === "round_end") kind = "round";
    else if (view.phase === "final_review") kind = "final";
    else if (view.game_over) kind = "over";
    else if (view.phase === "keep_choice" && view.pending && view.pending.player_id === view.you) kind = "keep";
    if (kind !== dockKind) {
      dockKind = kind;
      dockMinimized = false;
      keepPick = null;
    }
    if (!kind) return;
    node.hidden = false;
    const head = el("div", "sintra-dock-head");
    head.appendChild(el("span", "sintra-dock-title", dockTitle(kind)));
    const toggle = el("button", "sintra-btn", dockMinimized ? "Show" : "View board");
    toggle.type = "button";
    toggle.addEventListener("click", () => { dockMinimized = !dockMinimized; renderDock(); });
    head.appendChild(toggle);
    node.appendChild(head);
    if (dockMinimized) {
      node.classList.add("is-min");
      return;
    }
    if (kind === "round") renderRoundDock(node);
    else if (kind === "keep") renderKeepDock(node);
    else renderFinalDock(node, kind);
  }

  function hideTip() {
    window.clearTimeout(tipTimer);
    tipTimer = null;
    const node = byId("Tip");
    if (node) node.hidden = true;
  }

  function showTip(target, timed) {
    const text = target.getAttribute(TIP_ATTR);
    if (!text || (explain && explain.isActive())) return;
    hideTip();
    const node = byId("Tip");
    node.textContent = text;
    node.hidden = false;
    const rect = target.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, rect.left));
    const top = rect.top - box.height - 6;
    node.style.left = left + "px";
    node.style.top = (top >= 8 ? top : Math.min(window.innerHeight - box.height - 8, rect.bottom + 6)) + "px";
    if (timed) tipTimer = window.setTimeout(hideTip, 3000);
  }

  function render() {
    hideTip();
    if (!can("reset_glazier")) resetArmed = false;
    if (!can("take_panes")) {
      selection = null;
      target = null;
    } else if (selection) {
      const me = self();
      if (!me || sourceTiles(selection.source).indexOf(selection.color) < 0) {
        selection = null;
        target = null;
      } else {
        const placeable = placeableStrips(me, selection.color);
        if (target !== null && target >= 0 && placeable.indexOf(target) < 0) target = null;
        if (!placeable.length) target = -1;
      }
    }
    renderStatus();
    renderFactories();
    renderCenter();
    renderConfirm();
    renderReset();
    renderPalace();
    renderBroken();
    renderOpponents();
    renderLog();
    renderDock();
    if (hint && hint.refresh) hint.refresh();
  }

  function renderState(data) {
    if (!data || !data.view) return;
    view = data.view;
    render();
  }

  function clearState() {
    view = null;
    selection = null;
    target = null;
    resetArmed = false;
    keepPick = null;
    dockKind = "";
    dockMinimized = false;
    const banner = byId("Banner");
    if (banner) banner.hidden = true;
    render();
  }

  function hintMarkup(language) {
    if (typeof window.getAzulSintraHints !== "function") return "";
    const escape = (value) => String(value === undefined || value === null ? "" : value)
      .split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");
    const model = window.getAzulSintraHints(view, language);
    const items = model.items.map((item) =>
      "<li><strong>" + escape(item.title) + "</strong>"
      + item.reasons.map((reason) => "<p>" + escape(reason) + "</p>").join("")
      + "</li>").join("");
    return "<p class=\"sintra-hint-summary\">" + escape(model.summary) + "</p>"
      + "<ol class=\"sintra-hint-list\">" + items + "</ol>"
      + model.notes.map((note) => "<p class=\"sintra-hint-note\">" + escape(note) + "</p>").join("");
  }

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    help = window.obgCreateHelp(HELP);
    explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: EXPLAIN_ATTR,
      explanations: EXPLANATIONS,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#azulSintraHelpBtn", "#azulSintraExplainBtn", "#azulSintraHintBtn", ".obg-hint-dialog", ".obg-help-dialog"],
    });
    hint = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "sintra-hint-dialog",
        onOpen: () => { explain.exit(); help.close(); hideTip(); },
        render: (language) => hintMarkup(language),
      })
      : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    byId("HintBtn").addEventListener("click", () => hint.open());
    byId("HelpBtn").addEventListener("click", () => { hint.close(); explain.exit(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());

    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target.closest("[" + TIP_ATTR + "]");
      if (target) showTip(target, false);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target.closest("[" + TIP_ATTR + "]");
      if (target && !target.contains(event.relatedTarget)) hideTip();
    });
    panel.addEventListener("click", (event) => {
      const target = event.target.closest("[" + TIP_ATTR + "]");
      const interactive = event.target.closest("button, a, summary, input, select, textarea");
      if (target && !interactive && window.matchMedia("(hover: none)").matches) showTip(target, true);
      if (!interactive && !target) {
        hideTip();
        if (selection || resetArmed) clearSelection();
      }
    }, true);
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (explain.isActive()) return;
      if (selection || resetArmed) clearSelection();
      else if (dockMinimized) { dockMinimized = false; renderDock(); }
    });

    window.showAzulSintraHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        hint.close();
        help.close();
        explain.exit();
        hideTip();
      }
    };
    window.renderAzulSintraGameState = renderState;
    window.clearAzulSintraState = clearState;
    window.azulSintraDebug = { getView: () => view };

    if (typeof socket !== "undefined") {
      socket.on("room:state", (state) => {
        if (!state || state.game_type !== GAME_ID || state.status === "lobby") clearState();
      });
    }
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID) {
      renderState(lastGameStatePayload);
    } else {
      render();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
