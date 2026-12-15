(function () {
  "use strict";

  const GAME_ID = "azul_sintra";
  const PREFIX = "azulSintra";
  const EXPLAIN_ATTR = "data-azul-sintra-explain";
  const TIP_ATTR = "data-azul-sintra-tip";
  const MIN_PANE = 24;
  const MAX_PANE = 60;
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
    joker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.2 6.8L22 12l-6.8 3.2L12 22l-3.2-6.8L2 12l6.8-3.2z"/></svg>',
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
        zh: "六轮打完，总分最高的人赢。分主要靠填满花纹条挣，碎掉的玻璃片会扣分。",
        en: "After six rounds the highest total wins. Most points come from filling pattern strips, and every broken pane costs points.",
      },
      turn: {
        zh: "轮到你时只做一件事：从工厂或中央挑一种颜色，把这种颜色的玻璃片全部拿走，放到一条花纹条上。",
        en: "On your turn you do one thing: pick a colour in a factory or the center, take every pane of that colour, and put them all on one pattern strip.",
      },
      key: {
        zh: "工匠只会往右走，放不下的玻璃片会碎掉扣分，所以每一步都要先想好去哪条花纹条。",
        en: "Your glazier only moves right and panes that do not fit break and cost points, so decide which strip you want before you take anything.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>一局共六轮。每一轮大家轮流拿玻璃片，直到工厂和中央都空了，这一轮就结束，然后重新摆满工厂，开始下一轮。</p><h3>屏幕上有什么</h3><figure class='sintra-help-figure'><img src='/static/games/azul_sintra_help_market.png?v=1' alt='屏幕上半部分，标出了状态栏、工厂、中央和行动条'></figure><ol class='sintra-help-legend'><li><b>状态栏</b>：第几轮、本轮奖励色、轮到谁、还剩多少玻璃片。</li><li><b>工厂</b>：圆盘，每个上面有 4 块玻璃片，大家从这里拿。</li><li><b>中央</b>：工厂里没被拿走的玻璃片会滑到这里。</li><li><b>行动条</b>：告诉你这一步放几块、碎几块，别人行动时显示上一步。</li></ol><figure class='sintra-help-figure'><img src='/static/games/azul_sintra_help_palace.png?v=1' alt='你的宫殿，标出了工匠、背面图案、花纹条、空格、已放的玻璃片、窗户、分值和装饰'></figure><ol class='sintra-help-legend'><li><b>工匠(♟)</b>：站在花纹条上方的小棋子，标出你能够得着的范围。</li><li><b>背面的图案</b>：这条花纹条第一次填满后会翻到这一面。</li><li><b>花纹条</b>：8 条竖条，每条 5 格，每格标着能放的颜色。</li><li><b>空格</b>：浅色虚线格，只能放同色的玻璃片。</li><li><b>已放的玻璃片</b>：实心发亮的那几块。</li><li><b>窗户</b>：每条花纹条下面一扇，分上下两格。花纹条填满时窗户得分。</li><li><b>分值</b>：这扇窗户每次完成时得到的分数。</li><li><b>装饰</b>：A 面才有，终局时看它周围的窗格计分。</li></ol><figure class='sintra-help-figure'><img src='/static/games/azul_sintra_help_players.png?v=1' alt='屏幕最下面一行，标出了碎玻璃、对手和 Log'></figure><ol class='sintra-help-legend'><li><b>碎玻璃(💥)</b>：你现在要扣的分，箭头后面是再碎一块后的扣分。</li><li><b>对手</b>：点一下看他们的宫殿。</li><li><b>Log</b>：点一下看每一步的记录。</li></ol><p>工厂数量按人数是 5、7、9 个。状态栏有 6 块小玻璃片，是六轮的颜色奖励。轮到哪一轮，发亮的那块就是这一轮的奖励色。</p>",
          en: "<p>A game lasts six rounds. In each round everyone takes panes in turn until the factories and the center are empty. Then the round ends, the factories are refilled and the next round starts.</p><h3>What is on the screen</h3><figure class='sintra-help-figure'><img src='/static/games/azul_sintra_help_market.png?v=1' alt='The top of the screen with the status bar, factories, center and action bar marked'></figure><ol class='sintra-help-legend'><li><b>Status bar</b>: the round, this round's bonus colour, whose turn it is and how many panes are left.</li><li><b>Factories</b>: round discs with 4 panes each. Everyone takes panes from them.</li><li><b>Center</b>: the panes left in a factory slide here.</li><li><b>Action bar</b>: it says how many panes this move places and breaks, and shows the last move while others play.</li></ol><figure class='sintra-help-figure'><img src='/static/games/azul_sintra_help_palace.png?v=1' alt='Your palace with the glazier, back pattern, strip, empty space, placed pane, window, value and ornament marked'></figure><ol class='sintra-help-legend'><li><b>Glazier (♟)</b>: the small pawn above a strip. It marks how far you can reach.</li><li><b>Back pattern</b>: the side this strip flips to after its first completion.</li><li><b>Pattern strip</b>: there are 8 of them, each with 5 spaces that show the colour they take.</li><li><b>Empty space</b>: a pale dashed cell that only takes a pane of its own colour.</li><li><b>Placed pane</b>: the solid glossy ones.</li><li><b>Window</b>: one under every strip, with two frames. It scores when its strip is full.</li><li><b>Value</b>: what this window scores each time it is completed.</li><li><b>Ornament</b>: side A only, it scores from the frames around it at the end.</li></ol><figure class='sintra-help-figure'><img src='/static/games/azul_sintra_help_players.png?v=1' alt='The bottom row of the screen with broken glass, an opponent and Log marked'></figure><ol class='sintra-help-legend'><li><b>Broken glass (💥)</b>: what you lose right now, and after the arrow what you lose after one more break.</li><li><b>Opponent</b>: tap it to see their palace.</li><li><b>Log</b>: tap it to see every move.</li></ol><p>There are 5, 7 or 9 factories for 2, 3 or 4 players. The status bar shows 6 small panes, one bonus colour per round. The highlighted pane is the bonus colour of the current round.</p>",
        },
      },
      {
        id: "take",
        label: { zh: "拿片", en: "Take" },
        html: {
          zh: "<p>从工厂拿：点一个工厂里的某种颜色，这个工厂里这种颜色的玻璃片全部拿走，剩下的全部滑到中央。</p><p>从中央拿：点中央的某种颜色，中央这种颜色的玻璃片全部拿走。</p><h3>起始标记(1st)</h3><p>每一轮第一个从中央拿的人，要把中央的起始标记(1st)一起拿走，多碎 1 块玻璃片，并且下一轮由他先手。标记被拿走后，别人从中央拿就不用再碎。</p>",
          en: "<p>From a factory: tap a colour in one factory. You take every pane of that colour there, and the rest of the factory slides into the center.</p><p>From the center: tap a colour in the center. You take every pane of that colour there.</p><h3>Start tile (1st)</h3><p>The first player to take from the center in a round also takes the start tile (1st). That breaks 1 extra pane and makes them the first player of the next round. Once the tile is gone, taking from the center costs nothing extra.</p>",
        },
      },
      {
        id: "place",
        label: { zh: "放片", en: "Place" },
        html: {
          zh: "<p>拿到的玻璃片必须全部放在同一条花纹条上，只能放在工匠所在的那条，或者它右边的任意一条。左边的花纹条够不着。</p><ul><li>实心发亮的是已经放好的玻璃片，浅色虚线的是空格。</li><li>空格是什么颜色，就只能放什么颜色的玻璃片。</li><li>灰色万能格(✳️)什么颜色都能放。它们开局时藏在花纹条背面，第一次填满翻面后才会出现。</li><li>放不下的玻璃片全部碎掉，每碎一块都扣分。</li><li>放完之后，工匠走到这条花纹条上。</li></ul><p>只要够得着的花纹条上有同色的空格，就必须放上去，不能故意全部摔碎。一种颜色都放不下时，才可以全部摔碎，这时工匠不动。</p>",
          en: "<p>All the panes you took go on one pattern strip. It must be the strip under your glazier or any strip to its right. Strips on its left are out of reach.</p><ul><li>A solid glossy pane is already placed. A pale dashed cell is an empty space.</li><li>A space only takes a pane of the colour printed on it.</li><li>A grey joker space (✳️) takes any colour. Joker spaces start on the back of a strip and appear when it flips after its first completion.</li><li>Panes that do not fit break, and every broken pane costs points.</li><li>Afterwards your glazier moves to that strip.</li></ul><p>As long as a strip within reach has a free space of that colour you must place the panes there. Only when no strip within reach can take the colour may you break them all, and then your glazier stays put.</p>",
        },
      },
      {
        id: "glazier",
        label: { zh: "工匠", en: "Glazier" },
        html: {
          zh: "<p>工匠(♟)只会往右走，不会回头。你把玻璃片放到右边的花纹条上，它就跟着过去，从那以后左边的花纹条都够不着。</p><p>想回头只有一个办法：点行动条上的 Reset glazier，花掉整整一个回合，把工匠移回最左边还有花纹条的位置。工匠已经在那里时不能这样做。</p>",
          en: "<p>Your glazier (♟) only moves right and never goes back. When you place panes on a strip to its right, it follows, and from then on the strips on its left are out of reach.</p><p>There is one way back: tap Reset glazier in the action bar. It uses your whole turn and moves the glazier to the leftmost slot that still has a strip. You cannot do this when the glazier is already there.</p>",
        },
      },
      {
        id: "windows",
        label: { zh: "完成窗户", en: "Windows" },
        html: {
          zh: "<p>一条花纹条的 5 格填满时立刻结算，分三部分。</p><ol><li>这条花纹条上每有一块和本轮奖励色相同的玻璃片，得 1 分。</li><li>得这扇窗户下面的分值。</li><li>再得它右边每一扇已经放过玻璃片的窗户的分值。</li></ol><p>举个例子：你填满第 4 扇窗户上方的花纹条，这扇窗户分值是 2。右边第 5 扇窗户已经放过玻璃片，分值 2，第 6 扇也放过，分值 1。这一次就得 2 + 2 + 1 = 5 分。</p><p>所以先把玻璃片放进右边的窗户，再回头填满左边的花纹条，挣得更多。</p><h3>结算之后</h3><p>这条花纹条上的 5 块玻璃片全部拿下来，4 块放进玻璃塔，1 块留在窗户上。第一次完成时留在窗户的上格，花纹条翻到另一面，上面的图案会变。第二次完成时留在下格，窗户填满，花纹条移出游戏。</p><p>使用 B 面时，留在窗户上的那一块由你挑，因为终局会数它的颜色。</p>",
          en: "<p>As soon as the 5 spaces of a strip are full it scores, in three parts.</p><ol><li>1 point for every pane on the strip that matches this round's bonus colour.</li><li>The value printed under that window.</li><li>The value of every window to its right that already holds a pane.</li></ol><p>For example, you fill the strip above window 4, which is worth 2. Window 5 to its right already holds a pane and is worth 2, and window 6 holds one too and is worth 1. That completion is worth 2 + 2 + 1 = 5 points.</p><p>So put panes into the windows on the right first and fill the strips on the left later. That scores more.</p><h3>After scoring</h3><p>All 5 panes come off the strip. Four go into the glass tower and one stays on the window. The first time a strip is completed the pane goes on the top frame and the strip flips to its other side, so its pattern changes. The second time the pane goes on the bottom frame, the window is full and the strip leaves the game.</p><p>On side B you choose which pane stays on the window, because the end-game bonus counts its colour.</p>",
        },
      },
      {
        id: "broken",
        label: { zh: "碎玻璃", en: "Broken glass" },
        html: {
          zh: "<p>每碎一块玻璃片，你的标记在碎玻璃轨道上往下走一格。走到哪一格，终局就扣哪一格的分，越往下扣得越多。</p><table class='sintra-help-table'><tr><th>第几格</th><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr><tr><th>扣分</th><td>0</td><td>-1</td><td>-2</td><td>-4</td><td>-5</td></tr><tr><th>第几格</th><td>6</td><td>7</td><td>8</td><td>9</td><td>10</td></tr><tr><th>扣分</th><td>-8</td><td>-10</td><td>-12</td><td>-15</td><td>-18</td></tr></table><p>标记走到最后一格时，当场扣 18 分，然后回到起点重新走。</p>",
          en: "<p>Every broken pane moves your marker one step down the broken glass track. At the end of the game you lose the points of the step it stands on, and the steps get worse.</p><table class='sintra-help-table'><tr><th>Step</th><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr><tr><th>Cost</th><td>0</td><td>-1</td><td>-2</td><td>-4</td><td>-5</td></tr><tr><th>Step</th><td>6</td><td>7</td><td>8</td><td>9</td><td>10</td></tr><tr><th>Cost</th><td>-8</td><td>-10</td><td>-12</td><td>-15</td><td>-18</td></tr></table><p>When the marker reaches the last step you lose 18 points at once and it goes back to the first step.</p>",
        },
      },
      {
        id: "end",
        label: { zh: "终局", en: "End" },
        html: {
          zh: "<p>六轮结束后再算三笔账，然后比总分。</p><table class='sintra-help-table'><tr><th>项目</th><th>怎么算</th></tr><tr><td>花纹条上剩下的玻璃片</td><td>每 3 块得 1 分，不够 3 块的不计</td></tr><tr><td>碎玻璃</td><td>按标记所在的那一格扣分</td></tr><tr><td>宫殿奖励</td><td>看下面，按房间选的版面</td></tr></table><h3>宫殿奖励</h3><ul><li><b>A 面</b>：窗户之间有 4 个菱形装饰，每个装饰管着它左右两扇窗户的 4 个窗格。4 格里填了 2 格得 3 分，3 格得 6 分，4 格得 10 分。</li><li><b>B 面</b>：数你填满的窗户有几扇，再数你窗户上最多的那种颜色有几块，两个数相乘。</li></ul><p>总分最高的人赢。同分时碎玻璃扣得少的人赢，再一样就一起赢。</p>",
          en: "<p>After six rounds three more things are counted, and then the totals are compared.</p><table class='sintra-help-table'><tr><th>Item</th><th>How it is counted</th></tr><tr><td>Panes left on your strips</td><td>1 point for every 3 panes, and leftovers below 3 count for nothing</td></tr><tr><td>Broken glass</td><td>The cost of the step your marker stands on</td></tr><tr><td>Palace bonus</td><td>See below, it depends on the side chosen for the room</td></tr></table><h3>Palace bonus</h3><ul><li><b>Side A</b>: there are 4 diamond ornaments between the windows. Each one looks at the 4 frames of the two windows beside it. It scores 3 points when 2 of them are filled, 6 points for 3 and 10 points for 4.</li><li><b>Side B</b>: count your completed windows, then count the panes of your most common colour on the windows, and multiply the two numbers.</li></ul><p>The highest total wins. On a tie the player who lost fewer points to broken glass wins, and if that is level too they win together.</p>",
        },
      },
      {
        id: "controls",
        label: { zh: "操作", en: "Controls" },
        html: {
          zh: "<p>点工厂或中央的一种颜色，再点一条发亮的花纹条。宫殿上方的行动条会告诉你放几块、碎几块，点 Confirm 确认，点 Cancel 或点空白处取消。每一轮结束后所有人点 Next Round 才会继续。</p><h3>玻璃片的颜色</h3><p>蓝色(🔵 八角星)、黄色(🟡 圆环)、红色(🔴 六辐轮)、橙色(🟠 五点花)、白色(⚪ 虚线圈)。花纹条上方的小图是它背面的图案。</p><p>状态栏里的布袋(🎒)和玻璃塔(🏛)是还没用上的玻璃片数量，碎玻璃(💥)是你现在要扣的分。手机上点对手的名字可以看他们的宫殿，点 Log 看每一步的记录。</p>",
          en: "<p>Tap a colour in a factory or the center, then tap a highlighted strip. The action bar above the palace says how many panes are placed and how many break. Press Confirm to play, or Cancel or empty space to drop the selection. After each round everyone presses Next Round.</p><h3>Pane colours</h3><p>Blue (🔵 eight-point star), Yellow (🟡 ring), Red (🔴 six-spoke wheel), Orange (🟠 five dots), White (⚪ dashed ring). The small icon above a strip is the pattern on its back.</p><p>In the status bar the bag (🎒) and the glass tower (🏛) count the panes that are not in play, and broken glass (💥) is what you lose right now. On a phone, tap an opponent's name to see their palace and tap Log for every move.</p>",
        },
      },
    ],
  };

  const EXPLANATIONS = {
    status: {
      zh: "状态栏：当前是第几轮、本轮的颜色奖励（发亮的那块玻璃片）、轮到谁、布袋(🎒)和玻璃塔(🏛)里还剩多少玻璃片、房间选的宫殿版面。",
      en: "Status bar: the current round, this round's bonus colour (the highlighted pane), whose turn it is, how many panes are left in the bag (🎒) and the tower (🏛), and the palace side chosen for the room.",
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
    action: {
      zh: "行动条：轮到你时提示先点颜色再点花纹条。选好目标后这里写明放几块、碎几块，点 Confirm 才真正落子，点 Cancel 或点空白处取消。别人行动时这里显示上一步做了什么。",
      en: "Action bar: on your turn it tells you to tap a colour and then a strip. Once a target is chosen it says how many panes are placed and how many break. Confirm plays the move, and Cancel or empty space drops it. While others play it shows the last move.",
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
      zh: "碎玻璃轨道(💥)：每碎一块玻璃片，标记下移一格。走到最后一格立刻扣 18 分并回到起点，终局时按标记所在格扣分。手机上只显示当前扣分和再碎一块后的扣分。",
      en: "Broken glass track (💥): every broken pane moves your marker one step down. Reaching the last step costs 18 points at once and sends the marker back to the top. At the end you lose the points of the step you are on. On a phone only the current cost and the cost after one more break are shown.",
    },
    opponents: {
      zh: "其他玩家：每人的标记、名字和分数。电脑上点一下看得分组成，手机上点一下弹出他们的宫殿。",
      en: "The other players: each one's mark, name and score. On a computer a tap shows the score breakdown, and on a phone it opens their palace.",
    },
    opp: {
      zh: "对手：标记和名字用来区分玩家，分数是当前总分。电脑版这里还有缩略宫殿，点一下看得分组成。手机版点一下在弹出面板里看他们的宫殿、碎玻璃和完成的窗户数。",
      en: "An opponent: the mark and name tell the players apart, and the score is their current total. On a computer the card also shows a mini palace and a tap shows the score breakdown. On a phone a tap opens their palace, broken glass and completed windows in a panel.",
    },
    log: {
      zh: "Log：按时间倒序列出每一步拿了什么、放在哪条花纹条、碎了几块、完成了哪扇窗户。手机上是弹出面板。",
      en: "Log: every move in reverse order, with what was taken, which strip it went to, how many panes broke and which windows were completed. On a phone it opens as a panel.",
    },
    dock: {
      zh: "弹出面板：每轮结束的小结、终局计分表、B 面完成窗户时选择留下的玻璃片，或者对手的宫殿和 Log。点 View board 可以暂时收起，查看主板图。",
      en: "Popup panel: the round summary, the final score table, the choice of which pane to keep on side B, or an opponent's palace and the Log. View board tucks it away so you can read the table.",
    },
    pane: {
      zh: "玻璃片：点一种颜色，就会选中这个工厂（或中央）里该颜色的全部玻璃片，再点一条发亮的花纹条决定放在哪里。颜色和形状：蓝色(🔵 八角星)、黄色(🟡 圆环)、红色(🔴 六辐轮)、橙色(🟠 五点花)、白色(⚪ 虚线圈)。",
      en: "A glass pane: tap a colour to select every pane of that colour in this factory (or the center), then tap a highlighted strip to choose where they go. Colours and shapes: Blue (🔵 eight-point star), Yellow (🟡 ring), Red (🔴 six-spoke wheel), Orange (🟠 five dots), White (⚪ dashed ring).",
    },
    strip: {
      zh: "花纹条：5 格只能放同色玻璃片，灰色万能格可以放任何颜色。工匠所在的花纹条和它右边的都可以放，左边的够不着。",
      en: "A pattern strip: its 5 spaces take panes of the printed colour, and grey joker spaces take any colour. You may place on the strip under your glazier or any strip to its right, never to its left.",
    },
    glass: {
      zh: "花纹条上的一格。实心发亮的是已经放上去的玻璃片，浅色虚线的是空格，只能放同色玻璃片，灰色万能格(✳️)可以放任何颜色。颜色和形状：蓝色(🔵 八角星)、黄色(🟡 圆环)、红色(🔴 六辐轮)、橙色(🟠 五点花)、白色(⚪ 虚线圈)。",
      en: "One space on a pattern strip. A solid glossy pane is already placed, and a pale dashed cell is empty and only takes a pane of the same colour, while a grey joker space (✳️) takes any colour. Colours and shapes: Blue (🔵 eight-point star), Yellow (🟡 ring), Red (🔴 six-spoke wheel), Orange (🟠 five dots), White (⚪ dashed ring).",
    },
    back: {
      zh: "花纹条背面的图案：这条花纹条第一次完成后会翻到这一面。小图标的 5 个色块从左到右对应花纹条的 5 格。",
      en: "The pattern on the back of this strip: it flips to this side after its first completion. The five cells of the small icon run left to right like the strip.",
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
  };

  let view = null;
  let selection = null;
  let target = null;
  let resetArmed = false;
  let keepPick = null;
  let dockKind = "";
  let dockMinimized = false;
  let manualDock = null;
  let layoutInfo = null;
  let openCard = null;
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

  function makePane(color) {
    const pane = el("span", "sintra-pane sintra-c--" + color);
    pane.innerHTML = GLYPHS[color] || "";
    return pane;
  }

  function inlinePane(color) {
    const pane = makePane(color);
    pane.classList.add("sintra-pane--inline");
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

  function isCompact() {
    return window.matchMedia("(max-width: 900px)").matches;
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
    put(round, el("span", "sintra-round-label", "Round"), el("b", "", view.round + "/" + view.rounds));
    node.appendChild(round);

    const track = el("span", "sintra-stat sintra-round-track");
    put(track, el("span", "sintra-stat-label", "Bonus"));
    view.round_colors.forEach((color, index) => {
      const wrap = el("span", index + 1 < view.round ? "is-past" : (index + 1 === view.round ? "is-now" : ""));
      wrap.appendChild(makePane(color));
      track.appendChild(wrap);
    });
    track.setAttribute(TIP_ATTR, "Round indicator: the highlighted pane is the bonus colour of this round, and a completed strip scores 1 point for each pane of that colour. The other panes are the bonus colours of the coming rounds.");
    track.tabIndex = 0;
    node.appendChild(track);

    const turn = el("span", "sintra-stat sintra-turn");
    if (view.phase === "drafting" || view.phase === "keep_choice") {
      put(turn, makeMark(view.current_turn), el("b", "", view.current_turn === view.you ? "Your turn" : playerName(view.current_turn)));
    } else {
      put(turn, el("span", "sintra-stat-label", "Status"), el("b", "", statusText()));
    }
    node.appendChild(turn);

    const bag = el("span", "sintra-stat");
    put(bag, el("span", "sintra-stat-label", "Bag"), el("span", "sintra-emoji", "🎒"), el("b", "", view.bag_count));
    bag.setAttribute(TIP_ATTR, "Bag (🎒): panes left in the bag. When the bag runs out, the glass tower is shuffled back into it.");
    bag.tabIndex = 0;
    node.appendChild(bag);

    const tower = el("span", "sintra-stat");
    put(tower, el("span", "sintra-stat-label", "Tower"), el("span", "sintra-emoji", "🏛"), el("b", "", view.tower_count));
    tower.setAttribute(TIP_ATTR, "Glass tower (🏛): broken panes and the panes taken off completed strips.");
    tower.tabIndex = 0;
    node.appendChild(tower);

    const side = el("span", "sintra-stat sintra-stat--wide");
    put(side, el("span", "sintra-stat-label", "Palace side"), el("b", "", view.board_side));
    side.setAttribute(TIP_ATTR, view.board_side === "A"
      ? "Side A: the end-game bonus comes from the 4 ornaments between the windows."
      : "Side B: the end-game bonus is completed windows times your most common window colour.");
    side.tabIndex = 0;
    node.appendChild(side);
  }

  function selectSource(source, color) {
    if (!can("take_panes")) return;
    resetArmed = false;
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
      node.appendChild(el("span", "sintra-hint", "Center is empty"));
      return;
    }
    view.colors.forEach((color) => {
      const count = view.center.filter((tile) => tile === color).length;
      if (!count) return;
      const chip = el("button", "sintra-chip");
      chip.type = "button";
      put(chip, makePane(color), el("span", "sintra-chip-count", "×" + count));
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

  // The confirmation line for the chosen target, as a list of strings and nodes.
  function takeSummary() {
    const me = self();
    if (!me || !selection || target === null) return null;
    const count = selectedCount();
    const from = selection.source.type === "center" ? "the center" : "Factory " + (selection.source.index + 1);
    const token = selection.source.type === "center" && view.center_token;
    const head = [inlinePane(selection.color), " ×" + count];
    if (target < 0) {
      head.push(el("span", "sintra-wide", " from " + from));
      head.push(": break all, no strip in reach has a free space");
      if (token) head.push(" · +1st (1 break)");
      return head;
    }
    const free = freeSpaces(me.strips[target], selection.color);
    const placed = Math.min(free, count);
    const broken = count - placed;
    head.push(el("span", "sintra-wide", " from " + from));
    head.push(" → strip " + (target + 1) + ": place " + placed);
    if (broken) head.push(", break " + broken);
    if (token) head.push(" · +1st (1 break)");
    return head;
  }

  // The last logged move, as a list of strings and nodes.
  function moveLine(entry) {
    const name = playerName(entry.player_id);
    if (entry.kind === "take") {
      const from = entry.source === "center" ? "the center" : "Factory " + (entry.source_index + 1);
      const parts = [makeMark(entry.player_id), " " + name + " took ", inlinePane(entry.color), " ×" + entry.count + " from " + from];
      if (entry.slot >= 0) {
        parts.push(" → strip " + (entry.slot + 1));
        const detail = [];
        if (entry.placed) detail.push(entry.placed + " placed");
        if (entry.broken) detail.push(entry.broken + " broken");
        if (detail.length) parts.push(" (" + detail.join(", ") + ")");
      } else {
        parts.push(" (all " + entry.broken + " broken)");
      }
      if (entry.token) parts.push(" + 1st");
      if (entry.lost) parts.push(", lost " + entry.lost);
      return parts;
    }
    if (entry.kind === "complete") {
      return [makeMark(entry.player_id), " " + name + " completed window " + (entry.slot + 1) + " for +" + entry.points + (entry.bonus ? " (colour bonus " + entry.bonus + ")" : "")];
    }
    if (entry.kind === "reset") return [makeMark(entry.player_id), " " + name + " moved the glazier back to strip " + (entry.slot + 1)];
    if (entry.kind === "round_start") return ["Round " + entry.round + " starts with " + name];
    return [name];
  }

  function actionButton(label, primary, onClick, disabled) {
    const node = el("button", "sintra-btn" + (primary ? " sintra-btn--primary" : ""), label);
    node.type = "button";
    if (disabled) node.disabled = true;
    node.addEventListener("click", onClick);
    return node;
  }

  function renderAction() {
    const node = byId("Action");
    node.replaceChildren();
    node.className = "sintra-action";
    if (!view) {
      node.hidden = true;
      return;
    }
    node.hidden = false;
    const main = el("div", "sintra-action-main");
    const buttons = el("div", "sintra-action-buttons");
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
    if (view.phase === "keep_choice") {
      const pending = view.pending;
      const who = pending ? pending.player_id : view.current_turn;
      main.textContent = pending && who === view.you
        ? "Choose the pane to keep on window " + (pending.slot + 1) + "."
        : playerName(who) + " is choosing a pane to keep.";
      return;
    }
    if (!me) {
      main.textContent = "You are watching this game.";
      return;
    }
    const myTurn = can("take_panes");
    if (resetArmed && can("reset_glazier")) {
      node.classList.add("is-confirm");
      main.textContent = "Move the glazier back to the leftmost strip? This uses your turn.";
      buttons.append(
        actionButton("Confirm reset", true, () => { resetArmed = false; sendAction({ type: "reset_glazier" }); render(); }),
        actionButton("Cancel", false, () => { resetArmed = false; render(); }),
      );
      return;
    }
    if (selection && myTurn) {
      const summary = takeSummary();
      if (summary) {
        node.classList.add("is-confirm");
        put(main, ...summary);
        buttons.append(actionButton("Confirm", true, submitTarget), actionButton("Cancel", false, clearSelection));
        return;
      }
      put(main, "Tap a highlighted strip for ", inlinePane(selection.color), " ×" + selectedCount() + ".");
      return;
    }
    if (myTurn) {
      main.textContent = "Your turn: tap a colour, then a strip.";
    } else {
      const last = view.log.length ? view.log[view.log.length - 1] : null;
      if (last) {
        node.classList.add("is-waiting");
        put(main, ...moveLine(last));
      } else {
        main.textContent = "Waiting for " + playerName(view.current_turn) + ".";
      }
    }
    const reset = el("button", "sintra-btn");
    reset.type = "button";
    put(reset, el("span", "sintra-wide", "Reset glazier"), el("span", "sintra-narrow", "Reset ♟"));
    reset.disabled = !can("reset_glazier");
    reset.setAttribute(EXPLAIN_ATTR, "reset");
    reset.setAttribute("aria-label", "Reset glazier");
    reset.addEventListener("click", () => {
      selection = null;
      target = null;
      resetArmed = true;
      render();
    });
    buttons.appendChild(reset);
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

  function makeGapColumn() {
    const col = el("div", "sintra-col sintra-col--gap");
    col.appendChild(el("div", "sintra-glazier-cell"));
    const ghost = el("div", "sintra-strip is-ghost");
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
      if (!slot.removed) {
        const back = makeMiniIcon(slot.reverse);
        back.setAttribute(EXPLAIN_ATTR, "back");
        back.setAttribute(TIP_ATTR, "Back of this strip: the pattern it flips to after its first completion.");
        glazierCell.appendChild(back);
      }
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
        cell.setAttribute(EXPLAIN_ATTR, "glass");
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
    const track = view.broken_track;
    const here = me.broken;
    const next = here + 1 < track.length ? track[here + 1] : 0;

    const full = el("div", "sintra-broken-full");
    full.appendChild(el("span", "", "Broken glass"));
    const cells = el("span", "sintra-track");
    track.forEach((value, index) => {
      const cell = el("span", "sintra-track-cell", value === 0 ? "0" : "-" + Math.abs(value));
      if (index < here) cell.classList.add("is-passed");
      if (index === here) cell.classList.add("is-here");
      cell.setAttribute(TIP_ATTR, index === here
        ? "Your marker is here: " + value + " points at the end of the game."
        : "Step " + index + " costs " + value + " points.");
      cells.appendChild(cell);
    });
    put(full, cells, el("span", "sintra-hint", "now " + fmt(me.broken_penalty)));

    const mini = el("div", "sintra-broken-mini");
    put(mini, el("span", "sintra-emoji", "💥"), el("b", "", fmt(me.broken_penalty)), el("span", "sintra-hint", "▸ " + fmt(next)));
    mini.setAttribute(TIP_ATTR, "Broken glass (💥): your marker is on step " + here + " and costs " + fmt(me.broken_penalty) + " at the end. The next broken pane moves it to " + fmt(next) + ".");
    mini.tabIndex = 0;

    node.append(full, mini);
  }

  function makeMiniPalace(player, size) {
    const mini = el("div", "sintra-mini");
    if (size) mini.style.setProperty("--mini", size + "px");
    mini.setAttribute(EXPLAIN_ATTR, "mini");
    mini.setAttribute(TIP_ATTR, "Mini palace: 5 strip cells above 2 window frames per column, with the glazier as a dot on top. Pale cells are still empty.");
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

  function breakdownText(player) {
    const breakdown = player.score_breakdown || {};
    return "Score " + player.score + ": windows " + fmt(breakdown.window_points)
      + ", colour bonus " + fmt(breakdown.color_bonus)
      + ", broken glass " + fmt(-(breakdown.broken_immediate || 0));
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
      const card = el("button", "sintra-opp");
      card.type = "button";
      if (player.player_id === view.current_turn && view.phase === "drafting") card.classList.add("is-current");
      card.style.setProperty("--mark", markFor(player.player_id).color);
      card.setAttribute(EXPLAIN_ATTR, "opp");
      card.setAttribute("aria-label", (player.name || "Player") + ": " + player.score + " points. Show details.");
      card.appendChild(makeMiniPalace(player, 0));
      const info = el("div", "sintra-opp-info");
      const name = el("div", "sintra-opp-name");
      put(name, makeMark(player.player_id), el("span", "sintra-opp-label", player.name || "Player"));
      if (player.has_start_token) {
        const token = el("span", "sintra-token is-small", "1st");
        token.setAttribute(TIP_ATTR, "This player starts the next round.");
        name.appendChild(token);
      }
      const score = el("span", "sintra-score");
      put(score, el("b", "", player.score), el("span", "sintra-pts", " pts"));
      name.appendChild(score);
      info.appendChild(name);
      info.appendChild(el("div", "sintra-opp-line", "Broken glass " + fmt(player.broken_penalty) + " · windows " + completedWindows(player) + "/8"));
      info.appendChild(el("div", "sintra-opp-line", "Panes on strips " + panesOnStrips(player)));
      info.appendChild(el("div", "sintra-opp-breakdown", breakdownText(player)));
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

  function logList(className) {
    const list = el("ol", className);
    if (!view) return list;
    view.log.slice().reverse().forEach((entry) => {
      list.appendChild(el("li", "", logText(entry)));
    });
    return list;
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
    if (kind === "opp") return manualDock ? playerName(manualDock.pid) : "Opponent";
    if (kind === "log") return "Log";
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

  function renderOppDock(node, pid) {
    const player = playerById(pid);
    if (!player) return;
    const box = el("div", "sintra-opp-detail");
    box.style.setProperty("--mark", markFor(pid).color);
    box.appendChild(makeMiniPalace(player, 12));
    const info = el("div", "sintra-opp-info");
    const name = el("div", "sintra-opp-name");
    put(name, makeMark(pid), el("span", "sintra-opp-label", player.name || "Player"));
    if (player.has_start_token) name.appendChild(el("span", "sintra-token is-small", "1st"));
    info.appendChild(name);
    info.appendChild(el("div", "sintra-opp-line", breakdownText(player)));
    info.appendChild(el("div", "sintra-opp-line", "Glazier on strip " + (player.glazier + 1) + " · windows " + completedWindows(player) + "/8"));
    info.appendChild(el("div", "sintra-opp-line", "Panes on strips " + panesOnStrips(player) + " · broken glass " + fmt(player.broken_penalty)));
    box.appendChild(info);
    node.appendChild(box);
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
    if (kind) manualDock = null;
    else if (manualDock) kind = manualDock.kind;
    if (kind !== dockKind) {
      dockKind = kind;
      dockMinimized = false;
      keepPick = null;
    }
    if (!kind) return;
    node.hidden = false;
    const manual = kind === "opp" || kind === "log";
    const head = el("div", "sintra-dock-head");
    head.appendChild(el("span", "sintra-dock-title", dockTitle(kind)));
    const toggle = el("button", "sintra-btn", manual ? "Close" : (dockMinimized ? "Show" : "View board"));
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
    else if (kind === "keep") renderKeepDock(node);
    else if (kind === "opp") renderOppDock(node, manualDock.pid);
    else if (kind === "log") node.appendChild(logList("sintra-log-list"));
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

  // How much room the palace needs besides its panes, measured on the live grid.
  function palaceMetrics() {
    const grid = byId("Grid");
    const space = grid.querySelector(".sintra-space");
    const col = grid.querySelector(".sintra-col");
    const gapCol = grid.querySelector(".sintra-col--gap");
    const glazierCell = grid.querySelector(".sintra-glazier-cell");
    if (!space || !col || !gapCol || !glazierCell) return null;
    const pane = space.getBoundingClientRect().width;
    if (!pane) return null;
    const style = window.getComputedStyle(grid);
    const px = (name) => parseFloat(style.getPropertyValue(name)) || 0;
    const gap = px("column-gap") || px("grid-column-gap");
    const frameX = px("padding-left") + px("padding-right") + px("border-left-width") + px("border-right-width");
    const frameY = px("padding-top") + px("padding-bottom") + px("border-top-width") + px("border-bottom-width");
    const rows = glazierCell.getBoundingClientRect().height / pane + 7;
    const tracks = style.getPropertyValue("grid-template-columns").split(" ").map((value) => parseFloat(value) || 0);
    const ornTracks = tracks.length === 12 ? tracks.filter((value, index) => index % 3 === 1).reduce((sum, value) => sum + value, 0) : 0;
    return {
      rows: rows,
      chromeX: (ornTracks || 4 * gapCol.getBoundingClientRect().width) + 11 * gap + frameX,
      chromeY: col.getBoundingClientRect().height - rows * pane + frameY,
    };
  }

  // Sizes the panes from the room the palace really has. Phones keep everything on one
  // screen while the panes stay at MIN_PANE pixels or larger. When that is impossible the
  // page scrolls, and the palace is sized to end inside the first screen if it can.
  function applyLayout() {
    const shell = panel && panel.closest ? panel.closest(".game-panel") : null;
    const root = byId("Root");
    if (!shell || !root) return;
    const body = byId("PalaceBody");
    const grid = byId("Grid");
    const opponents = byId("Opponents");
    const metrics = palaceMetrics();
    if (!metrics) {
      shell.classList.remove("sintra-fit");
      opponents.classList.remove("has-room");
      root.style.removeProperty("--pp");
      layoutInfo = null;
      return;
    }
    const widthLimit = Math.floor((body.clientWidth - metrics.chromeX) / 8);
    const top = body.getBoundingClientRect().top + window.scrollY;
    const screenLimit = Math.floor((window.innerHeight - top - 1 - metrics.chromeY) / metrics.rows);
    const use = (size) => {
      const pane = Math.max(MIN_PANE, Math.min(size, MAX_PANE));
      root.style.setProperty("--pp", pane + "px");
      layoutInfo = {
        viewport: window.innerWidth + "x" + window.innerHeight,
        top: Math.round(top),
        body: body.clientWidth + "x" + body.clientHeight,
        widthLimit: widthLimit,
        screenLimit: screenLimit,
        chromeX: Math.round(metrics.chromeX * 10) / 10,
        chromeY: Math.round(metrics.chromeY * 10) / 10,
        rows: Math.round(metrics.rows * 100) / 100,
        pane: pane,
        fit: shell.classList.contains("sintra-fit"),
      };
    };
    const scroll = () => {
      shell.classList.remove("sintra-fit");
      opponents.classList.remove("has-room");
      use(screenLimit >= MIN_PANE ? screenLimit : widthLimit);
    };
    if (!isCompact()) {
      shell.classList.remove("sintra-fit");
      opponents.classList.remove("has-room");
      use(screenLimit >= 30 ? screenLimit : widthLimit);
      return;
    }
    const fitLimit = () => Math.min(widthLimit, Math.floor((body.clientHeight - metrics.chromeY) / metrics.rows));
    shell.classList.add("sintra-fit");
    let size = fitLimit();
    if (size < MIN_PANE) {
      scroll();
      return;
    }
    use(size);
    const room = opponents.classList.contains("has-room");
    const spare = body.clientHeight - grid.offsetHeight;
    if (room ? spare < 30 : spare >= 160) {
      opponents.classList.toggle("has-room");
      size = fitLimit();
      if (size < MIN_PANE && room) {
        opponents.classList.remove("has-room");
        size = fitLimit();
      }
      if (size < MIN_PANE) {
        scroll();
        return;
      }
      use(size);
    }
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
    renderAction();
    renderPalace();
    renderBroken();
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
    selection = null;
    target = null;
    resetArmed = false;
    keepPick = null;
    dockKind = "";
    dockMinimized = false;
    manualDock = null;
    openCard = null;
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
    return "<p class=" + '"sintra-hint-summary"' + ">" + escape(model.summary) + "</p>"
      + "<ol class=" + '"sintra-hint-list"' + ">" + items + "</ol>"
      + model.notes.map((note) => "<p class=" + '"sintra-hint-note"' + ">" + escape(note) + "</p>").join("");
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
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn", ".obg-hint-dialog", ".obg-help-dialog"],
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
      if (!interactive && !target && !inDock) {
        hideTip();
        if (selection || resetArmed) clearSelection();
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
    // Room Control docks and undocks on its own schedule, so the palace is measured
    // again whenever the space around it changes.
    if (typeof ResizeObserver === "function") new ResizeObserver(() => applyLayout()).observe(byId("PalaceBody"));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (explain.isActive()) return;
      if (selection || resetArmed) clearSelection();
      else if (manualDock) { manualDock = null; renderDock(); }
      else if (dockMinimized) { dockMinimized = false; renderDock(); }
    });

    window.showAzulSintraHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        hint.close();
        help.close();
        explain.exit();
        hideTip();
        const shell = panel.closest(".game-panel");
        if (shell) shell.classList.remove("sintra-fit");
      }
    };
    window.renderAzulSintraGameState = renderState;
    window.clearAzulSintraState = clearState;
    window.azulSintraDebug = { getView: () => view, getLayout: () => layoutInfo };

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
