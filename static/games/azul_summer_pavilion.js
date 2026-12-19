(function () {
  "use strict";

  const GAME_ID = "azul_summer_pavilion";
  const PREFIX = "azulPavilion";
  const EXPLAIN_ATTR = "data-azul-pavilion-explain";
  const TIP_ATTR = "data-azul-pavilion-tip";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const MIN_UNIT = 25;
  const MIN_FIT_UNIT = 24;
  const MAX_UNIT = 74;
  const CORNER_POS = 4.2;
  const COLOR_NAMES = { red: "Red", blue: "Blue", yellow: "Yellow", orange: "Orange", green: "Green", purple: "Purple" };
  const STAR_NAMES = {
    center: "Centre star", red: "Red star", blue: "Blue star", yellow: "Yellow star",
    orange: "Orange star", green: "Green star", purple: "Purple star",
  };
  const FEATURE_NAMES = { pillar: "Pillar", statue: "Statue", window: "Window" };
  const MARKS = [
    { color: "#334155", shape: "circle" },
    { color: "#6d28d9", shape: "triangle" },
    { color: "#92400e", shape: "square" },
    { color: "#166534", shape: "diamond" },
  ];
  const MARK_SHAPES = {
    circle: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5"/></svg>',
    triangle: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l5.2 9.5H.8z"/></svg>',
    square: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.2" y="1.2" width="9.6" height="9.6" rx="1.5"/></svg>',
    diamond: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .6l5.4 5.4L6 11.4.6 6z"/></svg>',
  };
  const TILE = {
    red: { fill: "#dc2626", dark: "#7f1d1d", light: "#fca5a5", tint: "#fef2f2", glyph: "#ffffff" },
    blue: { fill: "#2563eb", dark: "#1e3a8a", light: "#93c5fd", tint: "#eff6ff", glyph: "#ffffff" },
    yellow: { fill: "#eab308", dark: "#713f12", light: "#fde047", tint: "#fefce8", glyph: "#422006" },
    orange: { fill: "#f97316", dark: "#7c2d12", light: "#fdba74", tint: "#fff7ed", glyph: "#ffffff" },
    green: { fill: "#16a34a", dark: "#14532d", light: "#86efac", tint: "#f0fdf4", glyph: "#ffffff" },
    purple: { fill: "#7c3aed", dark: "#4c1d95", light: "#c4b5fd", tint: "#f5f3ff", glyph: "#ffffff" },
  };
  const GLYPH_PATH = {
    red: "M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z",
    blue: "M7.5 4.5h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z",
    yellow: "M12 2.6l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.6l-5.9 3.2 1.2-6.6-4.8-4.6 6.6-.9z",
    orange: "M12 4l9.5 16.5h-19z",
    green: "M12 3l9 9-9 9-9-9z",
    purple: "M12 5.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z",
  };

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "花砖物语：夏日行宫", en: "Azul: Summer Pavilion" },
    basic: {
      win: {
        zh: "六轮打完总分最高的人赢。分来自放砖时的相邻得分、填满整颗星的奖励和集齐同数字的奖励。扣分来自起始标记和丢掉的砖。",
        en: "After six rounds the highest total wins. You score when you place tiles, when you complete a star and when you cover every space of one number. Taking the start marker and dropping tiles cost points.",
      },
      turn: {
        zh: "每一轮先轮流从工厂或中央拿砖，再轮流把砖放到自己的星图上。每回合放一块，或者过牌。",
        en: "Each round you first draft tiles from the factories or the center, then take turns placing them on your own star board. One tile per turn, or pass.",
      },
      key: {
        zh: "格子上的数字就是花费：放一块上去，其余同色或本轮万能色的砖进塔。先想好填哪颗星，再决定拿什么颜色。",
        en: "The number on a space is its cost: one tile goes on the board and the rest, in that colour or this round's wild colour, go into the tower. Decide which star you are filling before you draft.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>一局共六轮。每一轮先拿砖，工厂和中央都空了以后再放砖。放完这一轮就结束，重新摆满工厂开始下一轮。</p><h3>屏幕上有什么</h3><figure class='pav-help-figure'><img src='/static/games/azul_summer_pavilion_help_market.png?v=3' alt='屏幕上半部分，标出了状态栏、工厂、中央、奖励补给和行动条'></figure><ol class='pav-help-legend'><li><b>状态栏</b>：第几轮、本轮万能色（发亮的那块）、轮到谁、布袋(🎒)和塔(🏛)里还剩多少砖。</li><li><b>工厂</b>：每个工厂有 4 块砖，大家轮流从这里拿。</li><li><b>中央</b>：工厂里没被拿走的砖会滑到这里。</li><li><b>奖励补给</b>：10 块砖。围住柱子、雕像或窗户时从这里挑奖励砖。</li><li><b>行动条</b>：说明这一步在做什么，确认也点这里。</li></ol><figure class='pav-help-figure'><img src='/static/games/azul_summer_pavilion_help_board.png?v=3' alt='你的星图，标出了手牌、格子、已放的砖、标记、星奖励、四角和数字奖励'></figure><ol class='pav-help-legend'><li><b>手牌</b>：你手里的砖按颜色分开。本轮万能色(✦)那一堆可以当任何颜色付钱。</li><li><b>空格</b>：浅色的菱形格，上面的数字是放这一格要花掉的砖数。</li><li><b>已放的砖</b>：实心带图案的格子。</li><li><b>柱子、雕像、窗户</b>：格子之间的小标记，围满周围的格子就能拿奖励砖，标记上的数字就是奖励砖数。</li><li><b>星奖励</b>：填满整颗星在终局得到的分数。</li><li><b>四角</b>：过牌时最多保留 4 块砖放在这里，下一轮回到手里。</li><li><b>数字奖励</b>：7 颗星上同一个数字的格子全部填满时的终局加分。</li></ol><figure class='pav-help-figure'><img src='/static/games/azul_summer_pavilion_help_players.png?v=3' alt='屏幕最下面一行，标出了对手和 Log'></figure><ol class='pav-help-legend'><li><b>对手</b>：标记、名字和分数，点一下看他们的星图。</li><li><b>Log</b>：点一下看每一步的记录。</li></ol><p>工厂数量按人数是 5、7、9 个。状态栏里 6 块小砖是六轮的万能色，发亮的那块是这一轮的。</p>",
          en: "<p>A game lasts six rounds. In each round everyone drafts tiles first, and once the factories and the center are empty everyone places them. Then the round ends, the factories are refilled and the next round starts.</p><h3>What is on the screen</h3><figure class='pav-help-figure'><img src='/static/games/azul_summer_pavilion_help_market.png?v=3' alt='The top of the screen with the status bar, factories, center, bonus supply and action bar marked'></figure><ol class='pav-help-legend'><li><b>Status bar</b>: the round, this round's wild colour (the highlighted tile), whose turn it is and how many tiles are left in the bag (🎒) and the tower (🏛).</li><li><b>Factories</b>: each holds 4 tiles and everyone drafts from them in turn.</li><li><b>Center</b>: the tiles left in a factory slide here.</li><li><b>Bonus supply</b>: 10 tiles you choose from when you surround a pillar, a statue or a window.</li><li><b>Action bar</b>: it explains the current step and holds the confirmation.</li></ol><figure class='pav-help-figure'><img src='/static/games/azul_summer_pavilion_help_board.png?v=3' alt='Your star board with the hand, an empty space, a placed tile, a feature mark, a star bonus, a corner and the number bonus marked'></figure><ol class='pav-help-legend'><li><b>Hand</b>: the tiles you hold, by colour. This round's wild colour (✦) can pay for any space.</li><li><b>Empty space</b>: a pale diamond whose number is the cost of placing there.</li><li><b>Placed tile</b>: a solid space with a symbol.</li><li><b>Pillar, statue, window</b>: small marks between spaces. Fill every space around one to take bonus tiles, and the number on the mark is how many.</li><li><b>Star bonus</b>: what a completed star scores at the end.</li><li><b>Corner</b>: up to 4 tiles kept here when you pass. They return to your hand next round.</li><li><b>Number bonus</b>: extra end-game points for covering every space of one number across all 7 stars.</li></ol><figure class='pav-help-figure'><img src='/static/games/azul_summer_pavilion_help_players.png?v=3' alt='The bottom row of the screen with an opponent and Log marked'></figure><ol class='pav-help-legend'><li><b>Opponent</b>: mark, name and score. Tap it to see their board.</li><li><b>Log</b>: tap it to see every move.</li></ol><p>There are 5, 7 or 9 factories for 2, 3 or 4 players. The 6 small tiles in the status bar are the wild colours of the six rounds, and the highlighted one belongs to this round.</p>",
        },
      },
      {
        id: "take",
        label: { zh: "拿砖", en: "Draft" },
        html: {
          zh: "<p>从工厂拿：点工厂里的某种颜色，这个工厂里这种颜色的砖全部拿走，剩下的全部滑到中央。</p><p>从中央拿：点中央的某种颜色，中央这种颜色的砖全部拿走。</p><h3>万能色(✦)必须一起拿</h3><p>每轮有一种万能色。如果你要拿的那一堆里混着万能色的砖，必须把它一起拿走。如果那里只剩万能色的砖，你只能拿 1 块。</p><h3>起始标记(1st)</h3><p>每一轮第一个从中央拿砖的人，要把起始标记(1st)一起拿走，并按这次拿的砖数每块扣 1 分，分数最低到 1。标记被拿走后，别人从中央拿不再扣分。拿到标记的人下一轮先手，放砖阶段也先手。</p>",
          en: "<p>From a factory: tap a colour in one factory. You take every tile of that colour there, and the rest slide into the center.</p><p>From the center: tap a colour in the center. You take every tile of that colour there.</p><h3>The wild colour (✦) comes along</h3><p>Each round has one wild colour. If the group you take contains a wild tile, you must take that tile as well. If only wild tiles are left there, you may only take 1.</p><h3>Start marker (1st)</h3><p>The first player to take from the center in a round also takes the start marker (1st) and loses 1 point for every tile taken this way, down to a minimum score of 1. Once the marker is gone, taking from the center costs nothing. Whoever holds it starts the next round and places first.</p>",
        },
      },
      {
        id: "place",
        label: { zh: "放砖", en: "Place" },
        html: {
          zh: "<p>放砖阶段从起始标记持有者开始顺时针进行。每回合放 1 块砖，或者过牌。</p><ul><li>格子上写着几，就要花掉几块砖：1 块放到格子里，其余的进塔。</li><li>彩色星的格子只能放同色的砖。中心星的 6 格什么颜色都能放，但 6 格必须各不相同。</li><li>放上去的那块必须是这个颜色自己的砖。其余要付的砖可以是同色，也可以是本轮的万能色(✦)。</li><li>万能色的砖只能当成它自己的颜色放到同色的格子里，不能当别的颜色放。</li><li>得分是 1 分，加上同一颗星上已经填好的相邻格子数。</li></ul><p>手里有砖却哪里都放不了时，只能过牌。手里没有砖的玩家会被自动跳过。</p>",
          en: "<p>Placing starts with the holder of the start marker and goes clockwise. On your turn you place 1 tile or pass.</p><ul><li>The number on a space is its cost: 1 tile goes on the board and the rest go into the tower.</li><li>A space on a coloured star only takes a tile of that colour. The 6 spaces of the centre star take any colours, but all six must be different.</li><li>The tile you place must be a real tile of that colour. The rest of the cost can be paid with that colour or with this round's wild colour (✦).</li><li>A wild tile can only be placed as its own colour on a space of that colour, never as a different colour.</li><li>You score 1 point plus the number of filled spaces next to it on the same star.</li></ul><p>If you hold tiles but no space can take them, you must pass. Players with an empty hand are skipped automatically.</p>",
        },
      },
      {
        id: "features",
        label: { zh: "奖励砖", en: "Bonus tiles" },
        html: {
          zh: "<p>格子和格子之间有三种标记。把标记周围的格子全部填满，就能从奖励补给里挑砖，奖励必须拿。</p><table class='pav-help-table'><tr><th>标记</th><th>周围的格子</th><th>奖励砖</th></tr><tr><td>柱子</td><td>4 格</td><td>1 块</td></tr><tr><td>雕像</td><td>4 格</td><td>2 块</td></tr><tr><td>窗户</td><td>2 格</td><td>3 块</td></tr></table><p>从 10 个补给位里自己挑。轮到你挑时点补给里的砖，再点 Confirm。补给位会在下一位玩家行动前补满。</p>",
          en: "<p>There are three kinds of marks between the spaces. Fill every space around a mark to take bonus tiles from the supply. The bonus is compulsory.</p><table class='pav-help-table'><tr><th>Mark</th><th>Spaces around it</th><th>Bonus tiles</th></tr><tr><td>Pillar</td><td>4 spaces</td><td>1</td></tr><tr><td>Statue</td><td>4 spaces</td><td>2</td></tr><tr><td>Window</td><td>2 spaces</td><td>3</td></tr></table><p>You pick them yourself from the 10 supply spaces. On your turn, tap the supply tiles you want and press Confirm. Empty supply spaces are refilled before the next player acts.</p>",
        },
      },
      {
        id: "pass",
        label: { zh: "过牌", en: "Pass" },
        html: {
          zh: "<p>不想再放了，或者哪里都放不了，就点 Pass。过牌时可以挑最多 4 块砖留在星图的四角，下一轮回到手里。</p><p>其余的砖全部进塔，每块扣 1 分。过牌后这一轮的放砖阶段不能再行动。</p><p>最后一轮留在四角的砖不会再用上，终局时每块扣 1 分。</p>",
          en: "<p>If you want to stop placing, or no space can take your tiles, press Pass. You may keep up to 4 tiles in the corners of your board, and they return to your hand next round.</p><p>Every other tile goes into the tower and costs 1 point. After passing you are out of the placing phase for this round.</p><p>Tiles left in the corners after the last round are not used again and cost 1 point each at the end.</p>",
        },
      },
      {
        id: "end",
        label: { zh: "终局", en: "End" },
        html: {
          zh: "<p>六轮结束后再算三笔账，然后比总分。</p><table class='pav-help-table'><tr><th>项目</th><th>怎么算</th></tr><tr><td>整颗星</td><td>中心星 12，红 14，蓝 15，黄 16，橙 17，绿 18，紫 20</td></tr><tr><td>同数字</td><td>7 颗星上同一个数字的 7 格全部填满：1 得 4 分，2 得 8 分，3 得 12 分，4 得 16 分</td></tr><tr><td>四角</td><td>每块没用的砖扣 1 分</td></tr></table><p>总分最高的人赢，同分的人一起赢。</p>",
          en: "<p>After six rounds three more things are counted, and then the totals are compared.</p><table class='pav-help-table'><tr><th>Item</th><th>How it is counted</th></tr><tr><td>Completed star</td><td>Centre 12, red 14, blue 15, yellow 16, orange 17, green 18, purple 20</td></tr><tr><td>All of one number</td><td>Cover all 7 spaces of that number, one on every star: 1 gives 4 points, 2 gives 8, 3 gives 12 and 4 gives 16</td></tr><tr><td>Corners</td><td>1 point lost for every unused tile</td></tr></table><p>The highest total wins, and players tied for the lead win together.</p>",
        },
      },
      {
        id: "controls",
        label: { zh: "操作", en: "Controls" },
        html: {
          zh: "<p>拿砖：点工厂或中央的一种颜色，行动条会写清楚拿几块、扣不扣分，点 Confirm 确认，点 Cancel 或点空白处取消。</p><p>放砖：先点手牌里的一种颜色，星图上能放的格子会亮起来，再点一个格子。行动条会写清楚花几块砖、得几分，点 Confirm 落子。如果万能色(✦)能付的数量不止一种，可以在行动条里调。</p><p>过牌：点 Pass，点手牌挑要留在四角的砖，再点 Confirm。</p><h3>六种砖</h3><p>红色(🔴 十字)、蓝色(🔵 方块)、黄色(🟡 星形)、橙色(🟠 三角)、绿色(🟢 菱形)、紫色(🟣 圆点)。每种颜色都有固定的图案，分不清颜色时看图案。</p><p>状态栏里的布袋(🎒)是没抽的砖，塔(🏛)是用过和丢掉的砖。手机上点对手的名字可以看他们的星图，点 Log 看每一步的记录。</p>",
          en: "<p>Draft: tap a colour in a factory or the center. The action bar says how many tiles you take and what it costs. Press Confirm, or Cancel or empty space to drop it.</p><p>Place: tap a colour in your hand, the spaces that can take it light up, then tap a space. The action bar spells out the cost and the points, and Confirm places the tile. If more than one number of wild tiles (✦) could pay, you can adjust it in the action bar.</p><p>Pass: press Pass, tap the tiles you want to keep in the corners, then press Confirm.</p><h3>The six tiles</h3><p>Red (🔴 plus), Blue (🔵 square), Yellow (🟡 star), Orange (🟠 triangle), Green (🟢 diamond), Purple (🟣 circle). Every colour has its own symbol, so you can tell them apart without relying on colour.</p><p>In the status bar the bag (🎒) counts the tiles not drawn yet and the tower (🏛) the tiles used or dropped. On a phone, tap an opponent's name to see their board and tap Log for every move.</p>",
        },
      },
    ],
  };

  const EXPLANATIONS = {
    status: {
      zh: "状态栏：第几轮、本轮万能色(✦)（发亮的那块）、轮到谁、布袋(🎒)和塔(🏛)里还剩多少砖、起始标记(1st)在谁手里。",
      en: "Status bar: the round, this round's wild colour (✦, the highlighted tile), whose turn it is, how many tiles are left in the bag (🎒) and the tower (🏛), and who holds the start marker (1st).",
    },
    market: {
      zh: "公共区域：工厂、中央和奖励补给，所有人轮流从这里拿砖。",
      en: "The shared market: factories, the center and the bonus supply. Everyone drafts tiles from here in turn.",
    },
    factories: {
      zh: "工厂：每个工厂有 4 块砖。从工厂拿走一种颜色的全部砖后，剩下的滑到中央。工厂数量按人数是 5、7、9 个。带 ✦ 的是本轮万能色，拿砖时会被一起带走。",
      en: "Factories: each holds 4 tiles. After you take every tile of one colour from a factory, the rest slide into the center. There are 5, 7 or 9 factories for 2, 3 or 4 players. A tile marked ✦ is this round's wild colour and comes along with your pick.",
    },
    center: {
      zh: "中央：从工厂滑下来的砖堆在这里。每轮第一个从这里拿砖的人要同时拿起始标记(1st)，按这次拿的砖数每块扣 1 分，并成为下一轮先手。",
      en: "Center: tiles left in the factories pile up here. The first player to take from the center in a round also takes the start marker (1st), loses 1 point per tile taken this way and starts the next round.",
    },
    supply: {
      zh: "奖励补给：10 块砖。围满一根柱子拿 1 块、雕像拿 2 块、窗户拿 3 块，必须拿，自己从这 10 块里挑。",
      en: "Bonus supply: 10 tiles. Completing a pillar gives 1, a statue 2 and a window 3. The bonus is compulsory and you choose the tiles yourself from these 10.",
    },
    table: {
      zh: "你的星图区：行动条、手牌、星图和数字奖励都在这里。放砖、过牌和挑奖励砖都在这里操作。",
      en: "Your board area: the action bar, your hand, the star board and the number bonus. Placing, passing and bonus picks all happen here.",
    },
    action: {
      zh: "行动条：轮到你时说明现在能做什么，选好以后写清楚拿几块、花几块、得几分。点 Confirm 才真正执行，点 Cancel 或点空白处取消。别人行动时显示上一步。",
      en: "Action bar: on your turn it says what you can do, and once you have chosen it spells out how many tiles you take or spend and what you score. Confirm plays the move, and Cancel or empty space drops it. While others play it shows the last move.",
    },
    hand: {
      zh: "手牌：你手里的砖，按颜色分开。本轮万能色(✦)那一堆可以当任何颜色付钱。放砖时先点一种颜色，星图上能放的格子会亮起来。过牌时点这些砖选择留在四角的最多 4 块。",
      en: "Hand: the tiles you hold, by colour. This round's wild colour (✦) can pay for any space. To place, tap a colour here and the spaces that can take it light up on the board. When passing, tap tiles here to keep up to 4 in the corners.",
    },
    board: {
      zh: "星图：7 颗星，每颗 6 格。彩色星的格子只能放同色砖，中心星每格可以放一种不同的颜色。格子之间的标记是柱子、雕像和窗户，四角放你过牌时保留的砖。",
      en: "Star board: 7 stars of 6 spaces. A coloured star only takes tiles of its colour, and each space of the centre star takes a different colour. The marks between spaces are pillars, statues and windows, and the four corners hold the tiles you keep when you pass.",
    },
    space: {
      zh: "一格：上面的数字是花费，放这一格要花掉这么多块砖（1 块放上去，其余进塔）。至少要有 1 块这个颜色自己的砖，其余用同色或本轮万能色(✦)付。得分是 1 分加同一颗星上相邻已填格数。实心带图案的是已经放好的砖。",
      en: "A space: its number is the cost. Placing here spends that many tiles (1 goes on the board, the rest go into the tower). You need at least 1 tile of the space's own colour, and the rest can be that colour or this round's wild colour (✦). It scores 1 point plus the filled neighbours on the same star. A solid space with a symbol already holds a tile.",
    },
    star: {
      zh: "一颗星：6 格围成一圈，相邻的格子放砖时互相加分。填满整颗星在终局有额外奖励。",
      en: "A star: 6 spaces in a ring. Neighbouring spaces add points when filled, and a completed star scores a bonus at the end.",
    },
    feature: {
      zh: "柱子、雕像、窗户：把标记周围的格子全部填满，就能从奖励补给里挑砖。柱子 4 格给 1 块，雕像 4 格给 2 块，窗户 2 格给 3 块。数字就是奖励砖数，绿色对勾表示已经拿到。",
      en: "Pillar, statue or window: fill every space around the mark to take bonus tiles from the supply. A pillar has 4 spaces and gives 1 tile, a statue 4 spaces for 2, a window 2 spaces for 3. The number is the bonus, and a green tick means it was already claimed.",
    },
    bonus: {
      zh: "星奖励：填满这颗星的 6 格，终局时得到这个分数。中心星 12，红 14，蓝 15，黄 16，橙 17，绿 18，紫 20。",
      en: "Star bonus: fill all 6 spaces of this star to score these points at the end. Centre 12, red 14, blue 15, yellow 16, orange 17, green 18, purple 20.",
    },
    corner: {
      zh: "四角：过牌时最多保留 4 块砖放在这里，下一轮回到手里。最后一轮留下的每块砖在终局扣 1 分。",
      en: "Corners: when you pass you may keep up to 4 tiles here, and they return to your hand next round. Tiles left here after the last round cost 1 point each at the end.",
    },
    numbers: {
      zh: "数字奖励：7 颗星上同一个数字的 7 格全部填满，终局加分。1 得 4 分，2 得 8 分，3 得 12 分，4 得 16 分。这里显示你每个数字填了几格。",
      en: "Number bonus: cover all 7 spaces of one number, one on every star, for extra points at the end. 1 gives 4, 2 gives 8, 3 gives 12 and 4 gives 16. This row shows how many spaces of each number you have filled.",
    },
    token: {
      zh: "起始标记：每轮第一个从中央拿砖的人拿走它，按这次拿的砖数每块扣 1 分，并在下一轮先手。",
      en: "Start marker: the first player to take from the center in a round takes it, loses 1 point per tile taken this way and starts the next round.",
    },
    opponents: {
      zh: "其他玩家：每人的标记、名字和分数。手牌是公开的。电脑上点一下看得分组成，手机上点一下弹出他们的星图。",
      en: "The other players: each one's mark, name and score. Hands are public. On a computer a tap shows the score breakdown, and on a phone it opens their board.",
    },
    opp: {
      zh: "对手：标记和名字用来区分玩家，分数是当前总分。缩略图是他们的星图。",
      en: "An opponent: the mark and name tell players apart and the score is their current total. The thumbnail shows their star board.",
    },
    mini: {
      zh: "缩略星图：显示对手已经填了哪些格子，淡色格是空格。",
      en: "Mini star board: shows which spaces an opponent has filled. Pale spaces are still empty.",
    },
    log: {
      zh: "Log：按时间倒序列出每一步拿了什么、放在哪一格、得过少分。",
      en: "Log: every move in reverse order, with what was taken, where it was placed and what it scored.",
    },
    dock: {
      zh: "弹出面板：每轮结束的小结、终局计分表、对手的星图或者 Log。点 View board 可以暂时收起，查看主星图。",
      en: "Popup panel: the round summary, the final score table, an opponent's board or the Log. View board tucks it away so you can read the main board.",
    },
    tile: {
      zh: "一块砖：点一种颜色就选中这一处该颜色的全部砖。颜色和图案：红色(🔴 十字)、蓝色(🔵 方块)、黄色(🟡 星形)、橙色(🟠 三角)、绿色(🟢 菱形)、紫色(🟣 圆点)。带 ✦ 的是本轮万能色。",
      en: "A tile: tap a colour to select every tile of that colour in this spot. Colours and symbols: Red (🔴 plus), Blue (🔵 square), Yellow (🟡 star), Orange (🟠 triangle), Green (🟢 diamond), Purple (🟣 circle). A tile marked ✦ is this round's wild colour.",
    },
    pass: {
      zh: "Pass：结束你这一轮的放砖。最多留 4 块砖在四角，其余每块扣 1 分。",
      en: "Pass: stop placing for this round. You may keep up to 4 tiles in the corners, and every other tile costs 1 point.",
    },
  };

  let view = null;
  let takePick = null;
  let handColor = null;
  let targetSpace = null;
  let wildUsed = null;
  let passMode = false;
  let keepPick = [];
  let bonusPick = [];
  let bonusKey = "";
  let notice = "";
  let dockKind = "";
  let dockMinimized = false;
  let manualDock = null;
  let openCard = null;
  let layoutInfo = null;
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

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((key) => {
        if (attrs[key] !== null && attrs[key] !== undefined) node.setAttribute(key, String(attrs[key]));
      });
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  // Appends strings as text nodes and nodes as they are, skipping empty slots.
  function put(parent) {
    for (let index = 1; index < arguments.length; index += 1) {
      const item = arguments[index];
      if (item === null || item === undefined || item === false) continue;
      parent.appendChild(typeof item === "string" ? document.createTextNode(item) : item);
    }
    return parent;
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

  function makeTile(color, wild) {
    const tile = el("span", "pav-tile pav-c--" + color + (wild ? " is-wild" : ""));
    tile.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (GLYPH_PATH[color] || "") + '"/></svg>';
    return tile;
  }

  function inlineTile(color, wild) {
    const tile = makeTile(color, wild);
    tile.classList.add("pav-tile--inline");
    return tile;
  }

  function makeMark(pid) {
    const mark = markFor(pid);
    const node = el("span", "pav-mark");
    node.style.setProperty("--mark", mark.color);
    node.innerHTML = MARK_SHAPES[mark.shape];
    return node;
  }

  function isCompact() {
    return window.matchMedia("(max-width: 900px)").matches;
  }

  function sourceTiles(source) {
    if (!view || !source) return [];
    if (source.type === "center") return Array.isArray(view.center) ? view.center : [];
    const factory = Array.isArray(view.factories) ? view.factories[source.index] : null;
    return Array.isArray(factory) ? factory : [];
  }

  // Mirrors the server rule: a wild tile can only be picked on its own when it is alone there.
  function legalTakeColors(tiles) {
    const wild = view.wild_color;
    const onlyWild = tiles.length > 0 && tiles.every((tile) => tile === wild);
    return view.colors.filter((color) => tiles.indexOf(color) >= 0 && (color !== wild || onlyWild));
  }

  function takePreview(source, color) {
    const tiles = sourceTiles(source);
    const wild = view.wild_color;
    const colorCount = color === wild ? 1 : tiles.filter((tile) => tile === color).length;
    const extraWild = color !== wild && tiles.indexOf(wild) >= 0 ? 1 : 0;
    const count = colorCount + extraWild;
    const token = source.type === "center" && view.center_token;
    const me = self();
    const penalty = token && me ? Math.max(0, Math.min(count, me.score - 1)) : 0;
    return { count: count, colorCount: colorCount, extraWild: extraWild, token: token, penalty: penalty };
  }

  function centerColors(boardArr) {
    const list = [];
    for (let space = 0; space < 6; space += 1) {
      const color = boardArr[space];
      if (color && list.indexOf(color) < 0) list.push(color);
    }
    return list;
  }

  // Mirrors the server payment rule: N tiles in, one on the board, the rest into the tower.
  function paymentOptions(hand, color, wild, need) {
    const have = hand[color] || 0;
    if (have < 1) return null;
    const extra = need - 1;
    const availableColor = have - 1;
    const availableWild = wild !== color ? (hand[wild] || 0) : 0;
    if (availableColor + availableWild < extra) return null;
    return { min: Math.max(0, extra - availableColor), max: Math.min(extra, availableWild) };
  }

  function placementOptions(me, color) {
    const map = {};
    if (!me || !color || !view || !view.board) return map;
    const wild = view.wild_color;
    const center = centerColors(me.board);
    view.board.stars.forEach((star) => {
      star.cells.forEach((cell) => {
        if (me.board[cell.space] !== null) return;
        if (star.color) {
          if (star.color !== color) return;
        } else if (center.indexOf(color) >= 0) {
          return;
        }
        const pay = paymentOptions(me.hand, color, wild, cell.number);
        if (!pay) return;
        map[cell.space] = { space: cell.space, number: cell.number, min: pay.min, max: pay.max };
      });
    });
    return map;
  }

  function spaceStar(space) {
    return view.board.stars[Math.floor(space / 6)];
  }

  function spaceLabel(space) {
    const star = spaceStar(space);
    const cell = star.cells[space % 6];
    return (STAR_NAMES[star.id] || "Star") + " " + cell.number;
  }

  function neighbourSpaces(space) {
    const base = Math.floor(space / 6) * 6;
    const cell = space - base;
    return [base + ((cell + 1) % 6), base + ((cell + 5) % 6)];
  }

  function neighbourPoints(boardArr, space) {
    return 1 + neighbourSpaces(space).filter((other) => boardArr[other] !== null).length;
  }

  function featuresCompleting(boardArr, space) {
    return view.board.features.filter((feature) =>
      feature.cells.indexOf(space) >= 0
      && feature.cells.every((cell) => cell === space || boardArr[cell] !== null));
  }

  function pointsAttr(points) {
    return points.map((point) => point[0].toFixed(3) + "," + (-point[1]).toFixed(3)).join(" ");
  }

  function polarOffset(radius, degrees) {
    const radians = (degrees * Math.PI) / 180;
    return [radius * Math.cos(radians), radius * Math.sin(radians)];
  }

  function glyphNode(color, cx, cy, size) {
    const scale = size / 24;
    return svgEl("path", {
      d: GLYPH_PATH[color],
      transform: "translate(" + (cx - size / 2).toFixed(3) + " " + (cy - size / 2).toFixed(3) + ") scale(" + scale.toFixed(4) + ")",
      style: "fill:" + TILE[color].glyph,
      "pointer-events": "none",
    });
  }

  function boardBox(board, withCorners) {
    let maxX = 0;
    let maxY = 0;
    board.stars.forEach((star) => star.cells.forEach((cell) => cell.points.forEach((point) => {
      maxX = Math.max(maxX, Math.abs(point[0]));
      maxY = Math.max(maxY, Math.abs(point[1]));
    })));
    let half = Math.max(maxX, maxY);
    if (withCorners) {
      // The windows on the axes are the widest thing drawn, so they set the box.
      board.features.forEach((feature) => {
        maxX = Math.max(maxX, Math.abs(feature.position[0]) + 0.3);
        maxY = Math.max(maxY, Math.abs(feature.position[1]) + 0.34);
      });
      half = Math.max(maxX, maxY, CORNER_POS + 0.44) + 0.14;
    } else {
      half += 0.08;
    }
    return { min: -half, size: half * 2 };
  }

  // ---------- status ----------

  function renderStatus() {
    const node = byId("Status");
    node.replaceChildren();
    if (!view) {
      node.appendChild(el("span", "pav-hint", "Waiting for the game to start."));
      return;
    }
    const round = el("span", "pav-stat");
    put(round, el("span", "pav-stat-label", "Round"), el("b", "", view.round + "/" + view.rounds));
    node.appendChild(round);

    const track = el("span", "pav-stat pav-round-track");
    put(track, el("span", "pav-stat-label", "Wild"));
    view.wild_order.forEach((color, index) => {
      const wrap = el("span", index + 1 < view.round ? "is-past" : (index + 1 === view.round ? "is-now" : ""));
      wrap.appendChild(makeTile(color, index + 1 === view.round));
      track.appendChild(wrap);
    });
    track.setAttribute(TIP_ATTR, "Wild colour per round: the highlighted tile is this round's wild colour. Wild tiles pay for any space, but must themselves be placed on a space of their own colour.");
    track.tabIndex = 0;
    node.appendChild(track);

    const turn = el("span", "pav-stat pav-turn");
    const active = view.phase === "drafting" || view.phase === "placing" || view.phase === "bonus_pick";
    if (active && view.current_turn) {
      put(turn, makeMark(view.current_turn), el("b", "", view.current_turn === view.you ? "Your turn" : playerName(view.current_turn)));
    } else {
      put(turn, el("span", "pav-stat-label", "Status"), el("b", "", view.game_over ? "Game over" : (view.phase === "final_review" ? "Final scoring" : "Round complete")));
    }
    node.appendChild(turn);

    const token = el("span", "pav-stat");
    const holder = view.players.find((player) => player.has_start_token);
    put(token, el("span", "pav-token is-small", "1st"),
      el("span", "pav-stat-label", ""),
      el("b", "", holder ? playerName(holder.player_id) : (view.center_token ? "Center" : "-")));
    token.setAttribute(TIP_ATTR, "Start marker: the first player to take from the center this round takes it, loses 1 point per tile taken and starts the next round.");
    token.setAttribute(EXPLAIN_ATTR, "token");
    token.tabIndex = 0;
    node.appendChild(token);

    const bag = el("span", "pav-stat");
    put(bag, el("span", "pav-stat-label", "Bag"), el("span", "pav-emoji", "🎒"), el("b", "", view.bag_count));
    bag.setAttribute(TIP_ATTR, "Bag (🎒): tiles not drawn yet. When the bag runs out, the tower is shuffled back into it.");
    bag.tabIndex = 0;
    node.appendChild(bag);

    const tower = el("span", "pav-stat");
    put(tower, el("span", "pav-stat-label", "Tower"), el("span", "pav-emoji", "🏛"), el("b", "", view.tower_count));
    tower.setAttribute(TIP_ATTR, "Tower (🏛): tiles spent on spaces and tiles dropped when passing.");
    tower.tabIndex = 0;
    node.appendChild(tower);
  }

  // ---------- market ----------

  function selectTake(source, color) {
    if (!can("take_tiles")) return;
    notice = "";
    if (takePick && takePick.source.type === source.type && takePick.source.index === source.index && takePick.color === color) {
      takePick = null;
    } else {
      takePick = { source: source, color: color };
    }
    render();
  }

  function renderFactories() {
    const node = byId("Factories");
    node.replaceChildren();
    if (!view) return;
    const active = can("take_tiles");
    if (view.phase !== "drafting") {
      node.classList.add("is-idle");
      let text = "All tiles have been drafted. Place them on your board.";
      if (view.game_over || view.phase === "final_review") text = "The game has ended.";
      else if (view.phase === "round_end") text = "The round is complete. The factories are refilled for the next round.";
      node.appendChild(el("span", "pav-hint", text));
      return;
    }
    node.classList.remove("is-idle");
    view.factories.forEach((factory, index) => {
      const disc = el("div", "pav-factory");
      const isSource = !!takePick && takePick.source.type === "factory" && takePick.source.index === index;
      if (!factory.length) {
        disc.classList.add("is-empty");
        disc.appendChild(el("span", "pav-hint", "Empty"));
      }
      if (isSource) disc.classList.add("is-source");
      const allowed = legalTakeColors(factory);
      factory.forEach((color) => {
        const button = el("button", "pav-tile-btn");
        button.type = "button";
        button.appendChild(makeTile(color, color === view.wild_color));
        const chosen = isSource && takePick.color === color;
        const permitted = allowed.indexOf(color) >= 0;
        if (isSource) button.classList.add(chosen ? "is-selected" : "is-dim");
        if (!permitted) button.classList.add("is-blocked");
        button.setAttribute("aria-pressed", String(!!chosen));
        button.setAttribute("aria-disabled", String(!active || !permitted));
        button.setAttribute("aria-label", "Take " + COLOR_NAMES[color] + " from Factory " + (index + 1));
        button.setAttribute(EXPLAIN_ATTR, "tile");
        button.setAttribute(TIP_ATTR, permitted
          ? "Take every " + COLOR_NAMES[color] + " tile from Factory " + (index + 1) + "."
          : "This is the wild colour. It comes along with whatever colour you take from here.");
        button.addEventListener("click", () => {
          if (!permitted) {
            notice = "Wild tiles come along with the colour you take.";
            render();
            return;
          }
          selectTake({ type: "factory", index: index }, color);
        });
        disc.appendChild(button);
      });
      node.appendChild(disc);
    });
  }

  function renderCenter() {
    const node = byId("Center");
    node.replaceChildren();
    if (!view) return;
    node.appendChild(el("span", "pav-row-label", "Center"));
    const active = can("take_tiles");
    if (view.center_token && view.phase === "drafting") {
      const token = el("span", "pav-token", "1st");
      token.setAttribute(EXPLAIN_ATTR, "token");
      token.setAttribute(TIP_ATTR, "Start marker: the first player to take from the center this round takes it, loses 1 point per tile taken and starts the next round.");
      token.tabIndex = 0;
      node.appendChild(token);
    }
    if (!view.center.length) {
      node.appendChild(el("span", "pav-hint", "Empty"));
      return;
    }
    const allowed = legalTakeColors(view.center);
    view.colors.forEach((color) => {
      const count = view.center.filter((tile) => tile === color).length;
      if (!count) return;
      const permitted = allowed.indexOf(color) >= 0;
      const chip = el("button", "pav-chip");
      chip.type = "button";
      put(chip, makeTile(color, color === view.wild_color), el("span", "pav-chip-count", "×" + count));
      const chosen = !!takePick && takePick.source.type === "center" && takePick.color === color;
      if (chosen) chip.classList.add("is-selected");
      if (!permitted) chip.classList.add("is-blocked");
      chip.setAttribute("aria-pressed", String(chosen));
      chip.setAttribute("aria-disabled", String(!active || !permitted));
      chip.setAttribute("aria-label", "Take " + count + " " + COLOR_NAMES[color] + " from the center");
      chip.setAttribute(EXPLAIN_ATTR, "tile");
      chip.setAttribute(TIP_ATTR, permitted
        ? "Take every " + COLOR_NAMES[color] + " tile from the center."
        : "This is the wild colour. It comes along with whatever colour you take from here.");
      chip.addEventListener("click", () => {
        if (!permitted) {
          notice = "Wild tiles come along with the colour you take.";
          render();
          return;
        }
        selectTake({ type: "center" }, color);
      });
      node.appendChild(chip);
    });
  }

  function toggleBonus(index, count) {
    if (!can("pick_bonus")) return;
    notice = "";
    const at = bonusPick.indexOf(index);
    if (at >= 0) {
      bonusPick.splice(at, 1);
    } else if (bonusPick.length < count) {
      bonusPick.push(index);
    } else {
      notice = "You already chose " + count + ". Tap a chosen tile to change your pick.";
    }
    render();
  }

  function renderSupply() {
    const node = byId("Supply");
    node.replaceChildren();
    if (!view) return;
    node.appendChild(el("span", "pav-row-label", "Bonus"));
    const picking = can("pick_bonus");
    const count = picking && view.pending ? view.pending.count : 0;
    node.classList.toggle("is-picking", picking);
    view.supply.forEach((color, index) => {
      if (!color) {
        node.appendChild(el("span", "pav-slot-empty"));
        return;
      }
      const button = el("button", "pav-supply-btn");
      button.type = "button";
      button.appendChild(makeTile(color, color === view.wild_color));
      const chosen = bonusPick.indexOf(index) >= 0;
      if (chosen) button.classList.add("is-selected");
      button.setAttribute("aria-pressed", String(chosen));
      button.setAttribute("aria-disabled", String(!picking));
      button.setAttribute("aria-label", "Bonus tile " + (index + 1) + ": " + COLOR_NAMES[color]);
      button.setAttribute(EXPLAIN_ATTR, "tile");
      button.setAttribute(TIP_ATTR, picking
        ? "Bonus tile " + (index + 1) + ": " + COLOR_NAMES[color] + ". Tap to choose it as a bonus."
        : "Bonus tile " + (index + 1) + ": " + COLOR_NAMES[color] + ".");
      button.addEventListener("click", () => toggleBonus(index, count));
      node.appendChild(button);
    });
  }

  // ---------- action bar ----------

  function actionButton(label, primary, onClick, disabled) {
    const node = el("button", "pav-btn" + (primary ? " pav-btn--primary" : ""), label);
    node.type = "button";
    if (disabled) node.disabled = true;
    node.addEventListener("click", onClick);
    return node;
  }

  function moveLine(entry) {
    const name = playerName(entry.player_id);
    if (entry.kind === "take") {
      const from = entry.source === "center" ? "the center" : "Factory " + (entry.source_index + 1);
      const parts = [makeMark(entry.player_id), " " + name + " took ", inlineTile(entry.color, entry.wild), " ×" + entry.count + " from " + from];
      if (entry.token) parts.push(" + 1st");
      if (entry.penalty) parts.push(" (" + fmt(-entry.penalty) + ")");
      return parts;
    }
    if (entry.kind === "place") {
      const parts = [makeMark(entry.player_id), " " + name + " placed ", inlineTile(entry.color, entry.color === view.wild_color), " on " + spaceLabel(entry.space) + " for +" + entry.points];
      if (entry.bonus_tiles) parts.push(" and took " + entry.bonus_tiles + " bonus tile" + (entry.bonus_tiles > 1 ? "s" : ""));
      return parts;
    }
    if (entry.kind === "bonus") return [makeMark(entry.player_id), " " + name + " took " + entry.tiles.length + " bonus tile" + (entry.tiles.length > 1 ? "s" : "")];
    if (entry.kind === "bonus_empty") return [makeMark(entry.player_id), " " + name + " completed a feature but the supply is empty"];
    if (entry.kind === "pass") {
      const parts = [makeMark(entry.player_id), " " + name + " passed, kept " + entry.kept.length + ", dropped " + entry.discarded];
      if (entry.penalty) parts.push(" (" + fmt(-entry.penalty) + ")");
      return parts;
    }
    if (entry.kind === "round_start") return ["Round " + entry.round + " starts with " + name];
    if (entry.kind === "placing") return ["Placing starts with " + name];
    return [name];
  }

  function wildStepper(opt, used) {
    const group = el("span", "pav-stepper");
    group.setAttribute(TIP_ATTR, "How many wild tiles to spend on this space.");
    const minus = el("button", "pav-btn pav-btn--mini", "−");
    minus.type = "button";
    minus.disabled = used <= opt.min;
    minus.setAttribute("aria-label", "Spend fewer wild tiles");
    minus.addEventListener("click", () => { wildUsed = used - 1; render(); });
    const plus = el("button", "pav-btn pav-btn--mini", "+");
    plus.type = "button";
    plus.disabled = used >= opt.max;
    plus.setAttribute("aria-label", "Spend more wild tiles");
    plus.addEventListener("click", () => { wildUsed = used + 1; render(); });
    put(group, el("span", "pav-stepper-label", "Wild"), minus, el("b", "pav-stepper-value", used), plus);
    return group;
  }

  function renderAction() {
    const node = byId("Action");
    node.replaceChildren();
    node.className = "pav-action";
    if (!view) {
      node.hidden = true;
      return;
    }
    node.hidden = false;
    const main = el("div", "pav-action-main");
    const buttons = el("div", "pav-action-buttons");
    node.append(main, buttons);
    const me = self();

    if (view.game_over) {
      main.textContent = "Game over.";
      return;
    }
    if (view.phase === "final_review") {
      main.textContent = "Final scoring: everyone confirms in the table.";
      return;
    }
    if (view.phase === "round_end") {
      main.textContent = "Round " + view.round + " complete: everyone confirms in the summary.";
      return;
    }
    if (!me) {
      main.textContent = "You are watching this game.";
      return;
    }
    if (view.phase === "bonus_pick") {
      const pending = view.pending || {};
      if (pending.player_id === view.you && can("pick_bonus")) {
        node.classList.add("is-confirm");
        main.textContent = notice || ("Pick " + pending.count + " bonus tile" + (pending.count > 1 ? "s" : "") + " from the supply: " + bonusPick.length + "/" + pending.count + " chosen.");
        buttons.append(
          actionButton("Confirm", true, submitBonus, bonusPick.length !== pending.count),
          actionButton("Cancel", false, clearSelection),
        );
      } else {
        node.classList.add("is-waiting");
        main.textContent = playerName(pending.player_id) + " is picking bonus tiles.";
      }
      return;
    }

    if (can("take_tiles")) {
      if (takePick) {
        const info = takePreview(takePick.source, takePick.color);
        const from = takePick.source.type === "center" ? "the center" : "Factory " + (takePick.source.index + 1);
        node.classList.add("is-confirm");
        const parts = ["Take ", inlineTile(takePick.color, takePick.color === view.wild_color), " ×" + info.colorCount];
        if (info.extraWild) parts.push(" + 1 wild ");
        parts.push(" from " + from);
        if (info.token) parts.push(" + 1st (" + fmt(-info.penalty) + ")");
        put(main, ...parts);
        buttons.append(actionButton("Confirm", true, submitTake), actionButton("Cancel", false, clearSelection));
      } else {
        main.textContent = notice || "Your turn: tap a colour in a factory or the center.";
      }
      return;
    }

    if (can("place_tile") || can("pass_turn")) {
      const options = handColor ? placementOptions(me, handColor) : {};
      if (passMode) {
        const dropped = me.hand_total - keepPick.length;
        node.classList.add("is-confirm");
        main.textContent = "Pass: keep " + keepPick.length + " in the corners, drop " + dropped + " (" + fmt(-Math.min(dropped, me.score - 1)) + "). Tap hand tiles to keep up to 4.";
        buttons.append(actionButton("Confirm", true, submitPass), actionButton("Cancel", false, clearSelection));
        return;
      }
      if (handColor && targetSpace !== null && options[targetSpace]) {
        const opt = options[targetSpace];
        const used = wildUsed === null ? opt.min : Math.min(Math.max(wildUsed, opt.min), opt.max);
        const colourPay = opt.number - 1 - used;
        const points = neighbourPoints(me.board, targetSpace);
        const features = featuresCompleting(me.board, targetSpace);
        const bonusTiles = features.reduce((sum, feature) => sum + feature.tiles, 0);
        const spend = [];
        spend.push("1 " + COLOR_NAMES[handColor]);
        if (colourPay > 0) spend.push(colourPay + " more " + COLOR_NAMES[handColor]);
        if (used > 0) spend.push(used + " wild");
        node.classList.add("is-confirm");
        const parts = ["Place ", inlineTile(handColor, handColor === view.wild_color), " on " + spaceLabel(targetSpace) + ": spend " + opt.number + " (" + spend.join(" + ") + ") for +" + points];
        if (bonusTiles) parts.push(", +" + bonusTiles + " bonus tile" + (bonusTiles > 1 ? "s" : ""));
        put(main, ...parts);
        if (opt.max > opt.min) buttons.appendChild(wildStepper(opt, used));
        buttons.append(actionButton("Confirm", true, submitPlace), actionButton("Cancel", false, clearSelection));
        return;
      }
      if (handColor) {
        const count = Object.keys(options).length;
        if (!count) {
          put(main, inlineTile(handColor, handColor === view.wild_color), " has no space it can pay for. Pick another colour or pass.");
        } else {
          put(main, "Tap a highlighted space for ", inlineTile(handColor, handColor === view.wild_color), " (" + count + " available).");
        }
        buttons.append(actionButton("Cancel", false, clearSelection));
        return;
      }
      if (!can("place_tile")) {
        main.textContent = notice || "No space can take your tiles. You must pass this round.";
      } else {
        main.textContent = notice || "Your turn: tap a tile in your hand, then a space on the board.";
      }
      const pass = actionButton("Pass", false, startPass, !can("pass_turn"));
      pass.setAttribute(EXPLAIN_ATTR, "pass");
      buttons.appendChild(pass);
      return;
    }

    node.classList.add("is-waiting");
    const last = view.log.length ? view.log[view.log.length - 1] : null;
    if (last && !notice) {
      put(main, ...moveLine(last));
    } else {
      main.textContent = notice || ("Waiting for " + playerName(view.current_turn) + ".");
    }
  }

  function clearSelection() {
    takePick = null;
    handColor = null;
    targetSpace = null;
    wildUsed = null;
    passMode = false;
    keepPick = [];
    bonusPick = [];
    notice = "";
    render();
  }

  function submitTake() {
    if (!takePick || !can("take_tiles")) return;
    const action = { type: "take_tiles", source: takePick.source.type, color: takePick.color };
    if (takePick.source.type === "factory") action.source_index = takePick.source.index;
    sendAction(action);
    takePick = null;
    notice = "";
    render();
  }

  function submitPlace() {
    const me = self();
    if (!me || !can("place_tile") || !handColor || targetSpace === null) return;
    const opt = placementOptions(me, handColor)[targetSpace];
    if (!opt) return;
    const used = wildUsed === null ? opt.min : Math.min(Math.max(wildUsed, opt.min), opt.max);
    sendAction({ type: "place_tile", space: targetSpace, color: handColor, wild: used });
    handColor = null;
    targetSpace = null;
    wildUsed = null;
    notice = "";
    render();
  }

  function startPass() {
    if (!can("pass_turn")) return;
    notice = "";
    takePick = null;
    handColor = null;
    targetSpace = null;
    wildUsed = null;
    passMode = true;
    keepPick = [];
    render();
  }

  function submitPass() {
    if (!can("pass_turn")) return;
    sendAction({ type: "pass_turn", keep: keepPick.slice() });
    passMode = false;
    keepPick = [];
    notice = "";
    render();
  }

  function submitBonus() {
    if (!can("pick_bonus") || !view.pending || bonusPick.length !== view.pending.count) return;
    sendAction({ type: "pick_bonus", indices: bonusPick.slice().sort((a, b) => a - b) });
    bonusPick = [];
    notice = "";
    render();
  }

  // ---------- hand ----------

  function selectHandColor(color) {
    if (!can("place_tile")) {
      notice = can("pass_turn") ? "No space can take your tiles. You must pass this round." : "";
      render();
      return;
    }
    notice = "";
    passMode = false;
    keepPick = [];
    handColor = handColor === color ? null : color;
    targetSpace = null;
    wildUsed = null;
    render();
  }

  function toggleKeep(color) {
    const me = self();
    if (!me || !passMode) return;
    notice = "";
    const kept = keepPick.filter((entry) => entry === color).length;
    const at = keepPick.lastIndexOf(color);
    if (at >= 0 && kept >= (me.hand[color] || 0)) {
      keepPick.splice(at, 1);
    } else if (keepPick.length < 4) {
      keepPick.push(color);
    } else if (at < 0) {
      notice = "You can keep at most 4 tiles.";
    } else {
      keepPick.splice(at, 1);
    }
    render();
  }

  function renderHand() {
    const node = byId("Hand");
    node.replaceChildren();
    const me = self();
    if (!me || !view) return;
    node.appendChild(el("span", "pav-hand-label", "Hand"));
    const colors = view.colors.filter((color) => (me.hand[color] || 0) > 0);
    if (!colors.length) {
      node.appendChild(el("span", "pav-hint", "No tiles in hand"));
    }
    colors.forEach((color) => {
      const chip = el("button", "pav-hand-chip");
      chip.type = "button";
      put(chip, makeTile(color, color === view.wild_color), el("span", "pav-chip-count", "×" + me.hand[color]));
      const interactive = passMode ? can("pass_turn") : can("place_tile");
      if (passMode) {
        const kept = keepPick.filter((entry) => entry === color).length;
        if (kept) chip.classList.add("is-keep");
        chip.setAttribute("aria-pressed", String(kept > 0));
        chip.setAttribute("aria-label", "Keep " + COLOR_NAMES[color] + " (" + kept + " kept)");
        chip.addEventListener("click", () => toggleKeep(color));
      } else {
        const chosen = handColor === color;
        if (chosen) chip.classList.add("is-selected");
        if (can("place_tile") && !Object.keys(placementOptions(me, color)).length) chip.classList.add("is-dead");
        chip.setAttribute("aria-pressed", String(chosen));
        chip.setAttribute("aria-label", "Place " + COLOR_NAMES[color]);
        chip.addEventListener("click", () => selectHandColor(color));
      }
      chip.setAttribute("aria-disabled", String(!interactive));
      chip.setAttribute(EXPLAIN_ATTR, "tile");
      chip.setAttribute(TIP_ATTR, color === view.wild_color
        ? "Wild colour: these tiles can pay for any space this round, but they must be placed on a " + COLOR_NAMES[color] + " space."
        : COLOR_NAMES[color] + " tiles. Tap to see where they can go.");
      node.appendChild(chip);
    });
    if (passMode) {
      node.appendChild(el("span", "pav-hand-total", "Keep " + keepPick.length + "/4"));
    } else if (me.hand_total) {
      node.appendChild(el("span", "pav-hand-total", me.hand_total + (me.hand_total === 1 ? " tile" : " tiles")));
    }
  }

  // ---------- board ----------

  function selectSpace(space) {
    const me = self();
    if (!me || !can("place_tile") || passMode) return;
    const star = spaceStar(space);
    if (me.board[space] !== null) {
      notice = spaceLabel(space) + " is already filled.";
      render();
      return;
    }
    if (!handColor) {
      if (!star.color) {
        notice = "Pick a tile colour in your hand first.";
        render();
        return;
      }
      if (!(me.hand[star.color] > 0)) {
        notice = "You have no " + COLOR_NAMES[star.color] + " tiles.";
        render();
        return;
      }
      handColor = star.color;
    }
    const opt = placementOptions(me, handColor)[space];
    if (!opt) {
      notice = spaceLabel(space) + " cannot take your " + COLOR_NAMES[handColor] + " tiles.";
      render();
      return;
    }
    notice = "";
    targetSpace = space;
    wildUsed = opt.min;
    render();
  }

  function featureTip(feature, filledCount, done) {
    const name = FEATURE_NAMES[feature.kind] || "Feature";
    if (done) return name + ": completed, bonus already taken.";
    return name + ": fill its " + feature.cells.length + " spaces to take " + feature.tiles
      + " bonus tile" + (feature.tiles > 1 ? "s" : "") + " from the supply. " + filledCount + " of " + feature.cells.length + " filled.";
  }

  function buildMiniBoard(player) {
    const box = boardBox(view.board, false);
    const svg = svgEl("svg", {
      class: "pav-mini",
      viewBox: box.min + " " + box.min + " " + box.size + " " + box.size,
      "aria-hidden": "true",
    });
    view.board.stars.forEach((star) => star.cells.forEach((cell) => {
      const filled = player.board[cell.space];
      const shape = svgEl("polygon", { class: "pav-mini-cell", points: pointsAttr(cell.points) });
      shape.style.fill = filled ? TILE[filled].fill : (star.color ? TILE[star.color].tint : "#f1f5f9");
      shape.style.stroke = star.color ? TILE[star.color].light : "#cbd5e1";
      svg.appendChild(shape);
    }));
    return svg;
  }

  function renderBoard() {
    const host = byId("BoardBody");
    host.replaceChildren();
    const me = self();
    if (!me || !view || !view.board) return;
    const board = view.board;
    const box = boardBox(board, true);
    const svg = svgEl("svg", {
      class: "pav-board-svg",
      viewBox: box.min + " " + box.min + " " + box.size + " " + box.size,
      role: "group",
      "aria-label": "Your star board",
    });
    svg.setAttribute(EXPLAIN_ATTR, "board");
    svg.appendChild(svgEl("rect", {
      class: "pav-board-bg",
      x: (box.min + 0.08).toFixed(3),
      y: (box.min + 0.08).toFixed(3),
      width: (box.size - 0.16).toFixed(3),
      height: (box.size - 0.16).toFixed(3),
      rx: 0.45,
    }));

    const placing = can("place_tile") && !passMode;
    const options = placing && handColor ? placementOptions(me, handColor) : {};
    const target = targetSpace !== null && options[targetSpace] ? targetSpace : null;
    const scoring = {};
    if (target !== null) {
      neighbourSpaces(target).forEach((space) => {
        if (me.board[space] !== null) scoring[space] = true;
      });
    }
    const nextFeatures = {};
    if (target !== null) featuresCompleting(me.board, target).forEach((feature) => { nextFeatures[feature.id] = true; });

    board.stars.forEach((star) => {
      const group = svgEl("g", { class: "pav-star", "data-star": star.id });
      group.setAttribute(EXPLAIN_ATTR, "star");
      star.cells.forEach((cell) => {
        const filled = me.board[cell.space];
        const opt = options[cell.space] || null;
        let cls = "pav-cell";
        if (filled) cls += " is-filled";
        if (opt) cls += " is-legal";
        if (cell.space === target) cls += " is-target";
        if (scoring[cell.space]) cls += " is-scoring";
        const node = svgEl("g", { class: cls, "data-space": cell.space });
        node.setAttribute(EXPLAIN_ATTR, "space");
        const shape = svgEl("polygon", { class: "pav-cell-shape", points: pointsAttr(cell.points) });
        if (filled) {
          shape.style.fill = TILE[filled].fill;
          shape.style.stroke = TILE[filled].dark;
        } else if (star.color) {
          shape.style.fill = TILE[star.color].tint;
          shape.style.stroke = TILE[star.color].light;
        }
        node.appendChild(shape);
        const ink = star.color ? TILE[star.color].dark : "#475569";
        if (filled) {
          node.appendChild(glyphNode(filled, cell.center[0], -cell.center[1], 0.6));
        } else {
          node.appendChild(svgEl("text", {
            class: "pav-cell-num", x: cell.label[0], y: -cell.label[1], style: "fill:" + ink,
          }, cell.number));
        }
        if (cell.space === target && handColor) {
          node.appendChild(svgEl("polygon", {
            class: "pav-cell-preview", points: pointsAttr(cell.points), style: "fill:" + TILE[handColor].fill,
          }));
          node.appendChild(svgEl("text", {
            class: "pav-cell-num pav-cell-num--preview", x: cell.label[0], y: -cell.label[1],
          }, cell.number));
        }
        if (opt) {
          node.setAttribute("role", "button");
          node.setAttribute("tabindex", "0");
          node.setAttribute("aria-label", spaceLabel(cell.space) + ": cost " + cell.number);
          node.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              selectSpace(cell.space);
            }
          });
        }
        node.addEventListener("click", () => selectSpace(cell.space));
        group.appendChild(node);
      });
      svg.appendChild(group);
    });

    board.features.forEach((feature) => {
      const filledCount = feature.cells.filter((space) => me.board[space] !== null).length;
      const done = filledCount === feature.cells.length;
      const next = !!nextFeatures[feature.id];
      const node = svgEl("g", {
        class: "pav-feature" + (done ? " is-done" : "") + (next ? " is-next" : ""),
        "data-feature": feature.id,
        transform: "translate(" + feature.position[0] + " " + (-feature.position[1]) + ")",
      });
      node.setAttribute(EXPLAIN_ATTR, "feature");
      node.setAttribute(TIP_ATTR, featureTip(feature, filledCount, done));
      node.setAttribute("tabindex", "0");
      node.setAttribute("role", "img");
      node.setAttribute("aria-label", (FEATURE_NAMES[feature.kind] || "Feature") + ": " + feature.tiles
        + " bonus tile" + (feature.tiles > 1 ? "s" : "") + ", " + filledCount + " of " + feature.cells.length + " spaces filled");
      if (feature.kind === "pillar") {
        node.appendChild(svgEl("circle", { class: "pav-feature-shape", r: 0.36 }));
      } else if (feature.kind === "statue") {
        node.appendChild(svgEl("rect", { class: "pav-feature-shape", x: -0.29, y: -0.29, width: 0.58, height: 0.58, rx: 0.06, transform: "rotate(45)" }));
      } else {
        node.appendChild(svgEl("rect", { class: "pav-feature-shape", x: -0.28, y: -0.32, width: 0.56, height: 0.64, rx: 0.26 }));
      }
      if (done) {
        node.appendChild(svgEl("path", { class: "pav-feature-check", d: "M-0.17 0.02L-0.05 0.14L0.19 -0.13" }));
      } else {
        node.appendChild(svgEl("text", { class: "pav-feature-text", x: 0, y: 0.01 }, feature.tiles));
      }
      svg.appendChild(node);
    });

    board.stars.forEach((star) => {
      let pos = [0, 0];
      if (star.id !== "center") {
        const offset = polarOffset(1.5, star.beta + 60);
        pos = [star.center[0] + offset[0], star.center[1] + offset[1]];
      }
      const node = svgEl("g", {
        class: "pav-star-bonus",
        transform: "translate(" + pos[0].toFixed(3) + " " + (-pos[1]).toFixed(3) + ")",
      });
      node.setAttribute(EXPLAIN_ATTR, "bonus");
      node.setAttribute(TIP_ATTR, (STAR_NAMES[star.id] || "Star") + " bonus: fill all 6 spaces to score " + star.end_bonus + " points at the end.");
      node.setAttribute("tabindex", "0");
      node.setAttribute("role", "img");
      node.setAttribute("aria-label", (STAR_NAMES[star.id] || "Star") + " bonus " + star.end_bonus + " points");
      const text = String(star.end_bonus);
      const width = 0.38 * text.length + 0.52;
      node.appendChild(svgEl("rect", { class: "pav-bonus-rect", x: (-width / 2).toFixed(3), y: -0.27, width: width.toFixed(3), height: 0.54, rx: 0.27 }));
      node.appendChild(svgEl("path", {
        class: "pav-bonus-star",
        d: GLYPH_PATH.yellow,
        transform: "translate(" + (-width / 2 + 0.09).toFixed(3) + " -0.132) scale(0.011)",
      }));
      node.appendChild(svgEl("text", { class: "pav-bonus-text", x: 0.13, y: 0.01 }, text));
      svg.appendChild(node);
    });

    const kept = passMode ? keepPick : (me.corners || []);
    [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach((pair, index) => {
      const color = kept[index] || null;
      const node = svgEl("g", {
        class: "pav-corner" + (color ? " is-filled" : ""),
        transform: "translate(" + (pair[0] * CORNER_POS).toFixed(3) + " " + (-pair[1] * CORNER_POS).toFixed(3) + ")",
      });
      node.setAttribute(EXPLAIN_ATTR, "corner");
      node.setAttribute(TIP_ATTR, "Corner " + (index + 1) + ": tiles kept here when you pass come back to your hand next round. After the last round each one costs 1 point.");
      node.setAttribute("tabindex", "0");
      node.setAttribute("role", "img");
      node.setAttribute("aria-label", color ? "Corner " + (index + 1) + ": " + COLOR_NAMES[color] + " tile" : "Corner " + (index + 1) + ": empty");
      const shape = svgEl("rect", { class: "pav-corner-shape", x: -0.42, y: -0.42, width: 0.84, height: 0.84, rx: 0.16 });
      if (color) {
        shape.style.fill = TILE[color].fill;
        shape.style.stroke = TILE[color].dark;
      }
      node.appendChild(shape);
      if (color) node.appendChild(glyphNode(color, 0, 0, 0.5));
      svg.appendChild(node);
    });

    host.appendChild(svg);
  }

  function renderNumbers() {
    const node = byId("Numbers");
    node.replaceChildren();
    const me = self();
    if (!me || !view || !view.board) return;
    [1, 2, 3, 4].forEach((number) => {
      const spaces = [];
      view.board.stars.forEach((star) => star.cells.forEach((cell) => {
        if (cell.number === number) spaces.push(cell.space);
      }));
      const filled = spaces.filter((space) => me.board[space] !== null).length;
      const done = filled === spaces.length && spaces.length > 0;
      const bonus = view.board.numbers[String(number)];
      const chip = el("span", "pav-num" + (done ? " is-done" : ""));
      put(chip,
        el("span", "pav-num-label", "All " + number + "s"),
        el("b", "pav-num-count", filled + "/" + spaces.length),
        el("span", "pav-num-bonus", "+" + bonus));
      chip.setAttribute(TIP_ATTR, "All " + number + "s: cover all " + spaces.length + " spaces marked " + number
        + ", one on every star, to score " + bonus + " extra points at the end. You have " + filled + " of " + spaces.length + ".");
      chip.tabIndex = 0;
      node.appendChild(chip);
    });
  }

  // ---------- opponents and log ----------

  function breakdownText(player) {
    const breakdown = player.score_breakdown || {};
    return "Score " + player.score + ": placed " + fmt(breakdown.placement) + ", penalties " + fmt(-(breakdown.penalties || 0));
  }

  function openManual(spec) {
    manualDock = spec;
    dockMinimized = false;
    renderDock();
  }

  function renderOpponents() {
    const node = byId("Opponents");
    node.replaceChildren();
    if (!view) return;
    view.players.forEach((player) => {
      if (player.player_id === view.you) return;
      const card = el("button", "pav-opp");
      card.type = "button";
      const current = player.player_id === view.current_turn
        && (view.phase === "drafting" || view.phase === "placing" || view.phase === "bonus_pick");
      if (current) card.classList.add("is-current");
      card.style.setProperty("--mark", markFor(player.player_id).color);
      card.setAttribute(EXPLAIN_ATTR, "opp");
      card.setAttribute("aria-label", (player.name || "Player") + ": " + player.score + " points. Show details.");
      const mini = buildMiniBoard(player);
      mini.setAttribute(EXPLAIN_ATTR, "mini");
      mini.setAttribute(TIP_ATTR, "Mini star board: spaces " + player.name + " has filled. Pale spaces are still empty.");
      card.appendChild(mini);
      const info = el("div", "pav-opp-info");
      const name = el("div", "pav-opp-name");
      put(name, makeMark(player.player_id), el("span", "pav-opp-label", player.name || "Player"));
      if (player.has_start_token) name.appendChild(el("span", "pav-token is-small", "1st"));
      const score = el("span", "pav-score");
      put(score, el("b", "", player.score), el("span", "pav-pts", " pts"));
      name.appendChild(score);
      info.appendChild(name);
      info.appendChild(el("div", "pav-opp-line", "Tiles " + player.hand_total + " · spaces " + player.filled + "/42 · stars " + player.stars_done.length + "/7"));
      info.appendChild(el("div", "pav-opp-breakdown", breakdownText(player)));
      card.appendChild(info);
      if (openCard === player.player_id) card.classList.add("is-open");
      card.addEventListener("click", () => {
        if (isCompact()) {
          openManual({ kind: "opp", pid: player.player_id });
          return;
        }
        openCard = openCard === player.player_id ? null : player.player_id;
        renderOpponents();
      });
      node.appendChild(card);
    });
  }

  function logText(entry) {
    const name = playerName(entry.player_id);
    if (entry.kind === "take") {
      const from = entry.source === "center" ? "the center" : "Factory " + (entry.source_index + 1);
      let text = name + " took " + entry.count + " " + COLOR_NAMES[entry.color] + " from " + from;
      if (entry.token) text += " and the start marker";
      if (entry.penalty) text += " (" + fmt(-entry.penalty) + ")";
      return text;
    }
    if (entry.kind === "place") {
      let text = name + " placed " + COLOR_NAMES[entry.color] + " on " + spaceLabel(entry.space) + " for +" + entry.points;
      if (entry.wild_used) text += " (spent " + entry.wild_used + " wild)";
      if (entry.features && entry.features.length) text += ", completed " + entry.features.length + " feature" + (entry.features.length > 1 ? "s" : "");
      return text;
    }
    if (entry.kind === "bonus") return name + " took " + entry.tiles.map((color) => COLOR_NAMES[color]).join(" + ") + " as bonus";
    if (entry.kind === "bonus_empty") return name + " completed a feature but the supply is empty";
    if (entry.kind === "pass") {
      return name + " passed, kept " + entry.kept.length + ", dropped " + entry.discarded
        + (entry.penalty ? " (" + fmt(-entry.penalty) + ")" : "");
    }
    if (entry.kind === "round_start") return "Round " + entry.round + " starts with " + name;
    if (entry.kind === "placing") return "Placing starts with " + name;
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

  // ---------- dock ----------

  function dockTitle(kind) {
    if (kind === "round") return "Round " + view.round + " complete";
    if (kind === "final") return "Final scoring";
    if (kind === "over") return "Final scores";
    if (kind === "opp") return manualDock ? playerName(manualDock.pid) : "Opponent";
    if (kind === "log") return "Log";
    return "";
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
      const scroll = el("div", "pav-table-scroll");
      const table = el("table", "pav-table");
      table.appendChild(tableHead(
        ["Player", "Score", "Placed", "To tower", "Bonus", "Penalty", "1st"],
        ["", "Score after this round.", "Tiles placed on the board this round.", "Tiles spent on spaces or dropped when passing.", "Bonus tiles taken from the supply.", "Points lost this round.", "Took the start marker this round."],
      ));
      summary.players.forEach((entry) => {
        const row = el("tr", entry.player_id === view.you ? "is-me" : "");
        row.appendChild(el("td", "", playerName(entry.player_id)));
        row.appendChild(el("td", "", entry.score));
        row.appendChild(el("td", "", entry.placed));
        row.appendChild(el("td", "", entry.discarded));
        row.appendChild(el("td", "", entry.bonus_tiles));
        row.appendChild(el("td", "", fmt(-entry.penalty)));
        row.appendChild(el("td", "", entry.token ? "yes" : ""));
        table.appendChild(row);
      });
      scroll.appendChild(table);
      node.appendChild(scroll);
      if (summary.next_wild) {
        const note = el("p", "pav-dock-note", "Next round's wild colour: ");
        note.appendChild(makeTile(summary.next_wild, true));
        node.appendChild(note);
      }
    }
    const actions = el("div", "pav-dock-actions");
    const ready = can("next_round");
    const button = el("button", "pav-btn pav-btn--primary", ready ? "Next Round" : "Waiting");
    button.type = "button";
    button.disabled = !ready;
    button.addEventListener("click", () => { sendAction({ type: "next_round" }); });
    actions.appendChild(button);
    if (!ready) actions.appendChild(el("span", "pav-hint", waitingText()));
    node.appendChild(actions);
  }

  function starBonusText(id) {
    const star = view.board.stars.find((entry) => entry.id === id);
    return (STAR_NAMES[id] || id) + " " + fmt(star ? star.end_bonus : 0);
  }

  function renderFinalDock(node, kind) {
    const final = view.final || {};
    const scroll = el("div", "pav-table-scroll");
    const table = el("table", "pav-table");
    table.appendChild(tableHead(
      ["Player", "Total", "Placed", "Stars", "Numbers", "Penalties", "Corners"],
      ["", "Final score.", "Points scored while placing tiles.", "End-game bonus for completed stars.", "End-game bonus for covering every space of one number.", "Points lost to the start marker and to dropped tiles.", "Tiles left in the corners after the last round, 1 point each."],
    ));
    const details = el("ul", "pav-dock-details");
    view.players.forEach((player) => {
      const entry = final[player.player_id];
      if (!entry) return;
      const winner = view.winner.indexOf(player.player_id) >= 0;
      const row = el("tr", (player.player_id === view.you ? "is-me " : "") + (winner ? "is-winner" : ""));
      row.appendChild(el("td", "", (player.name || "Player") + (winner ? " (winner)" : "")));
      row.appendChild(el("td", "", entry.total));
      row.appendChild(el("td", "", fmt(entry.placement)));
      row.appendChild(el("td", "", fmt(entry.star_bonus)));
      row.appendChild(el("td", "", fmt(entry.number_bonus)));
      row.appendChild(el("td", "", fmt(-entry.penalties)));
      row.appendChild(el("td", "", fmt(-entry.corner_penalty) + " (" + entry.corner_tiles + ")"));
      table.appendChild(row);

      let text = (player.name || "Player") + ": ";
      text += entry.stars && entry.stars.length
        ? "stars " + entry.stars.map(starBonusText).join(", ")
        : "no completed star";
      text += " · ";
      text += entry.numbers && entry.numbers.length
        ? "all " + entry.numbers.map((number) => number + "s").join(", ")
        : "no number bonus";
      text += " · corners " + entry.corner_tiles;
      details.appendChild(el("li", "", text));
    });
    scroll.appendChild(table);
    node.append(scroll, details);
    if (kind === "over") {
      node.appendChild(el("p", "pav-dock-note", "The game is over. Use Play Again in Room Control."));
      return;
    }
    const actions = el("div", "pav-dock-actions");
    const ready = can("confirm_end");
    const button = el("button", "pav-btn pav-btn--primary", ready ? "Confirm" : "Waiting");
    button.type = "button";
    button.disabled = !ready;
    button.addEventListener("click", () => { sendAction({ type: "confirm_end" }); });
    actions.appendChild(button);
    if (!ready) actions.appendChild(el("span", "pav-hint", waitingText()));
    node.appendChild(actions);
  }

  function renderOppDock(node, pid) {
    const player = playerById(pid);
    if (!player) return;
    const box = el("div", "pav-opp-detail");
    box.style.setProperty("--mark", markFor(pid).color);
    const mini = buildMiniBoard(player);
    mini.classList.add("pav-mini--large");
    mini.setAttribute(EXPLAIN_ATTR, "mini");
    box.appendChild(mini);
    const info = el("div", "pav-opp-info");
    const name = el("div", "pav-opp-name");
    put(name, makeMark(pid), el("span", "pav-opp-label", player.name || "Player"));
    if (player.has_start_token) name.appendChild(el("span", "pav-token is-small", "1st"));
    info.appendChild(name);
    info.appendChild(el("div", "pav-opp-line", breakdownText(player)));
    info.appendChild(el("div", "pav-opp-line", "Spaces " + player.filled + "/42 · stars " + player.stars_done.length + "/7"));
    const hand = el("div", "pav-opp-hand");
    view.colors.forEach((color) => {
      const count = player.hand[color] || 0;
      if (!count) return;
      const chip = el("span", "pav-hand-chip is-static");
      put(chip, makeTile(color, color === view.wild_color), el("span", "pav-chip-count", "×" + count));
      hand.appendChild(chip);
    });
    if (player.corners.length) {
      const corners = el("span", "pav-opp-corners");
      corners.appendChild(el("span", "pav-hint", "Corners "));
      player.corners.forEach((color) => corners.appendChild(makeTile(color, color === view.wild_color)));
      hand.appendChild(corners);
    }
    info.appendChild(hand);
    box.appendChild(info);
    node.appendChild(box);
  }

  function logList(className) {
    const list = el("ol", className);
    if (!view) return list;
    view.log.slice().reverse().forEach((entry) => {
      list.appendChild(el("li", "", logText(entry)));
    });
    return list;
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
    if (kind) manualDock = null;
    else if (manualDock) kind = manualDock.kind;
    if (kind !== dockKind) {
      dockKind = kind;
      dockMinimized = false;
    }
    if (!kind) return;
    node.hidden = false;
    const manual = kind === "opp" || kind === "log";
    const head = el("div", "pav-dock-head");
    head.appendChild(el("span", "pav-dock-title", dockTitle(kind)));
    const toggle = el("button", "pav-btn", manual ? "Close" : (dockMinimized ? "Show" : "View board"));
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      if (manual) {
        manualDock = null;
        renderDock();
        return;
      }
      dockMinimized = !dockMinimized;
      renderDock();
    });
    head.appendChild(toggle);
    node.appendChild(head);
    if (dockMinimized) {
      node.classList.add("is-min");
      return;
    }
    if (kind === "round") renderRoundDock(node);
    else if (kind === "opp") renderOppDock(node, manualDock.pid);
    else if (kind === "log") node.appendChild(logList("pav-log-list"));
    else renderFinalDock(node, kind);
  }

  // ---------- tooltip ----------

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

  // ---------- layout ----------

  // Sizes the board from the room it really has. Phones keep everything on one screen
  // while a board space stays at MIN_FIT_UNIT pixels or more. When that is impossible the
  // page scrolls and the board is sized to the available width instead.
  function applyLayout() {
    const shell = panel && panel.closest ? panel.closest(".game-panel") : null;
    const root = byId("Root");
    const body = byId("BoardBody");
    if (!shell || !root || !body) return;
    if (!view || !view.board || !body.clientWidth) {
      shell.classList.remove("pav-fit");
      root.style.removeProperty("--board-size");
      layoutInfo = null;
      return;
    }
    const box = boardBox(view.board, true);
    const clamp = (value) => Math.max(MIN_UNIT, Math.min(MAX_UNIT, Math.floor(value)));
    const widthLimit = body.clientWidth / box.size;
    const record = (unit, fit) => {
      root.style.setProperty("--board-size", Math.round(unit * box.size) + "px");
      layoutInfo = {
        viewport: window.innerWidth + "x" + window.innerHeight,
        unit: Math.round(unit * 100) / 100,
        board: Math.round(unit * box.size),
        widthLimit: Math.round(widthLimit * 100) / 100,
        body: body.clientWidth + "x" + body.clientHeight,
        fit: fit,
      };
    };
    if (!isCompact()) {
      shell.classList.remove("pav-fit");
      const top = body.getBoundingClientRect().top + window.scrollY;
      const screenLimit = (window.innerHeight - top - 44) / box.size;
      record(clamp(Math.min(widthLimit, Math.max(screenLimit, MIN_UNIT))), false);
      return;
    }
    shell.classList.add("pav-fit");
    const fitUnit = Math.min(widthLimit, body.clientHeight / box.size);
    if (fitUnit < MIN_FIT_UNIT) {
      shell.classList.remove("pav-fit");
      record(clamp(widthLimit), false);
      return;
    }
    record(fitUnit, true);
  }

  // ---------- render ----------

  function syncSelection() {
    const me = self();
    if (!view || !me) {
      takePick = null;
      handColor = null;
      targetSpace = null;
      wildUsed = null;
      passMode = false;
      keepPick = [];
      bonusPick = [];
      return;
    }
    if (!can("take_tiles") || !takePick || sourceTiles(takePick.source).indexOf(takePick.color) < 0) takePick = null;
    if (!can("place_tile")) {
      handColor = null;
      targetSpace = null;
      wildUsed = null;
    } else if (handColor) {
      if (!(me.hand[handColor] > 0)) {
        handColor = null;
        targetSpace = null;
        wildUsed = null;
      } else if (targetSpace !== null && !placementOptions(me, handColor)[targetSpace]) {
        targetSpace = null;
        wildUsed = null;
      }
    }
    if (!can("pass_turn")) {
      passMode = false;
      keepPick = [];
    }
    const key = view.pending ? JSON.stringify([view.pending, view.supply]) : "";
    if (!can("pick_bonus") || key !== bonusKey) bonusPick = [];
    bonusKey = key;
  }

  function render() {
    if (!panel) return;
    hideTip();
    syncSelection();
    renderStatus();
    renderFactories();
    renderCenter();
    renderSupply();
    renderAction();
    renderHand();
    renderBoard();
    renderNumbers();
    renderOpponents();
    renderLog();
    renderDock();
    if (hint && hint.refresh) hint.refresh();
    applyLayout();
  }

  function renderState(data) {
    if (!data || !data.view) return;
    view = data.view;
    render();
  }

  function clearState() {
    view = null;
    takePick = null;
    handColor = null;
    targetSpace = null;
    wildUsed = null;
    passMode = false;
    keepPick = [];
    bonusPick = [];
    notice = "";
    dockKind = "";
    dockMinimized = false;
    manualDock = null;
    openCard = null;
    render();
  }

  function hintMarkup(language) {
    if (typeof window.getAzulPavilionHints !== "function") return "";
    const escape = (value) => String(value === undefined || value === null ? "" : value)
      .split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");
    const model = window.getAzulPavilionHints(view, language);
    const items = model.items.map((item) =>
      "<li><strong>" + escape(item.title) + "</strong>"
      + item.reasons.map((reason) => "<p>" + escape(reason) + "</p>").join("")
      + "</li>").join("");
    return "<p class=\"pav-hint-summary\">" + escape(model.summary) + "</p>"
      + "<ol class=\"pav-hint-list\">" + items + "</ol>"
      + model.notes.map((note) => "<p class=\"pav-hint-note\">" + escape(note) + "</p>").join("");
  }

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    help = window.obgCreateHelp(HELP);
    explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-azul-pavilion-explain",
      explanations: EXPLANATIONS,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn", ".obg-hint-dialog", ".obg-help-dialog"],
    });
    hint = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "pav-hint-dialog",
        onOpen: () => { explain.exit(); help.close(); hideTip(); },
        render: (language) => hintMarkup(language),
      })
      : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    byId("HintBtn").addEventListener("click", () => hint.open());
    byId("HelpBtn").addEventListener("click", () => { hint.close(); explain.exit(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    byId("LogBtn").addEventListener("click", () => openManual({ kind: "log" }));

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
      const inDock = event.target.closest("#" + PREFIX + "Dock");
      const inBoard = event.target.closest("#" + PREFIX + "BoardBody");
      if (!interactive && !target && !inDock && !inBoard) {
        hideTip();
        if (takePick || handColor || passMode || bonusPick.length || notice) clearSelection();
        else if (manualDock) {
          manualDock = null;
          renderDock();
        }
      }
    }, true);
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => {
      hideTip();
      applyLayout();
    });
    // Room Control docks and undocks on its own schedule, so the board is measured
    // again whenever the space around it changes.
    if (typeof ResizeObserver === "function") new ResizeObserver(() => applyLayout()).observe(byId("BoardBody"));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (explain.isActive()) return;
      if (takePick || handColor || passMode || bonusPick.length || notice) clearSelection();
      else if (manualDock) { manualDock = null; renderDock(); }
      else if (dockMinimized) { dockMinimized = false; renderDock(); }
    });

    window.showAzulPavilionHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        hint.close();
        help.close();
        explain.exit();
        hideTip();
        const shell = panel.closest(".game-panel");
        if (shell) shell.classList.remove("pav-fit");
      }
    };
    window.renderAzulPavilionGameState = renderState;
    window.clearAzulPavilionState = clearState;
    window.azulPavilionDebug = { getView: () => view, getLayout: () => layoutInfo };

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
