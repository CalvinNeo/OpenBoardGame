/* Fromage (奶酪世家) — browser UI.
 * Renders the rotating four-quadrant board, the player's own board and the
 * round / final review dialogs. Help, Explain and Hint use the shared widgets.
 */
(function () {
  "use strict";

  const GAME_ID = "fromage";
  const EXPLAIN_ATTR = "data-fromage-explain";
  const TIP_ATTR = "data-fromage-tip";
  const REVIEW_PHASES = ["round_end", "final_review", "game_over"];

  const MARKERS = ["●", "◆", "▲", "■"];
  const MARKER_COLORS = ["#c2410c", "#1d4ed8", "#15803d", "#7e22ce"];
  const RESOURCE_ICON = { structure: "🧱", livestock: "🐄", fruit: "🍎", orders: "📜" };
  const TYPE_ICON = { soft: "🟡", hard: "🟫", bleu: "🔵", any: "🎲" };
  const AGE_ICON = { 1: "🥉", 2: "🥈", 3: "🥇" };
  const FRUIT_ICON = { fruit: "🍎", jam: "🍓" };
  const VENUE_ICON = { festival: "🎪", fromagerie: "🏪", bistro: "🍽️", villes: "🏘️" };
  const VENUE_SHORT = {
    festival: { zh: "节日", en: "Festival" },
    fromagerie: { zh: "奶酪店", en: "Fromagerie" },
    bistro: { zh: "小酒馆", en: "Bistro" },
    villes: { zh: "城镇", en: "Villes" }
  };
  const SHELF_BONUS_TEXT = {
    two_resources: { zh: "任选 2 种资源", en: "gain 2 different resources" },
    one_resource: { zh: "任选 1 种资源", en: "gain 1 resource" },
    discard_resource: { zh: "弃 1 换 1", en: "discard 1, gain 1" },
    points: { zh: "每块得分", en: "points per cheese" }
  };
  const END_SCORE_LABEL = {
    structure_used: { zh: "已用建筑", en: "structure used" },
    orders_done: { zh: "已完成订单", en: "completed order" },
    fruit_used: { zh: "已用水果", en: "fruit used" },
    livestock_used: { zh: "已用牲畜", en: "livestock used" }
  };
  const DISCARD_KINDS = ["structure", "livestock", "fruit", "order"];

  const FROMAGE_HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "奶酪世家", en: "Fromage" },
    basic: {
      win: {
        zh: "把自己的 15 个奶酪标记(🧀)放进四个场地，再加上完成的订单和用掉的水果，总分最高的人获胜。",
        en: "Place your 15 cheese tokens(🧀) across the four venues, add completed orders and fruit you used, and the highest total wins."
      },
      turn: {
        zh: "每轮在自己面前的象限里最多收集一次资源、最多做一次奶酪，顺序随意，做完点「结束回合」，等所有人都结束后版图顺时针转 90 度。",
        en: "Each round, in the quadrant in front of you, gather resources once and make cheese once in either order, then press End Turn. Once everyone has finished, the board turns 90 degrees clockwise."
      },
      key: {
        zh: "工人用掉后要等奶酪熟成或资源槽的轮数才会回来，所以要让三个工人轮流上场，并把奶酪放进能连成片、凑成对、占住地区的格子。",
        en: "A worker stays away for as many rounds as the cheese ages or the resource slot shows, so keep all three workers rotating and place cheese where it joins groups, fills pairs and wins regions."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "一局怎么进行", en: "How a game runs" },
        html: {
          zh: "<h3>开局</h3><p>四个场地随机摆成一圈，每个象限配一种资源，分别是建筑(🧱)、牲畜(🐄)、水果(🍎)和订单(📜)。每人拿 15 个奶酪标记(🧀)和三个工人，软质(🟡)、硬质(🟫)、蓝纹(🔵)各一个。起始资源是左手边象限的资源 2 个，加上对面象限的资源 1 个。</p><h3>同时行动</h3><p>每轮所有人在自己面前的象限里同时行动，互不等待。全员点「结束回合」之后本轮才算结束，随后弹出本轮小结，所有人都点「下一轮」才会开始下一轮。</p><h3>版图每轮旋转</h3><p>每轮结束版图顺时针转 90 度，你面前的象限换到下一个场地和下一种资源，所以同一块场地要隔几轮才会再轮到你。</p><h3>工人回收</h3><p>收集资源时工人要过槽上的轮数才回来，1 号槽 1 轮、2 号槽 2 轮、3 号槽 3 轮。做奶酪时工人要过熟成时间才回来，铜(🥉)1 轮、银(🥈)2 轮、金(🥇)3 轮。</p><h3>终局</h3><p>有人放下第 15 个奶酪标记(🧀)时触发终局，这一轮所有人行动完后立刻结算总分。</p>",
          en: "<h3>Setup</h3><p>The four venues sit in a ring and each quadrant gets one resource: Structures(🧱), Livestock(🐄), Fruit(🍎) or Orders(📜). Everyone takes 15 cheese tokens(🧀) and three workers, one Soft(🟡), one Hard(🟫) and one Bleu(🔵). You start with 2 of the resource in the quadrant to your left and 1 of the resource across from you.</p><h3>Simultaneous turns</h3><p>Everyone acts at the same time in the quadrant in front of them. A round ends only when every player has pressed End Turn, and the next round starts only when everyone has pressed Next Round on the recap.</p><h3>The board turns</h3><p>After every round the board turns 90 degrees clockwise, so the venue and the resource in front of you change and it takes several rounds before the same venue comes back to you.</p><h3>Workers come back</h3><p>A worker gathering resources stays away for as many rounds as its slot shows: 1, 2 or 3. A worker making cheese stays away for as long as the cheese ages: Bronze(🥉) 1 round, Silver(🥈) 2 rounds, Gold(🥇) 3 rounds.</p><h3>End of the game</h3><p>The game ends when someone places their 15th cheese token(🧀). Final scoring happens as soon as that round is finished.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "每回合做什么", en: "Your turn" },
        html: {
          zh: "<h3>收集资源</h3><p>点自己象限里空着的资源槽，再选一个空闲工人。槽上的数字就是你拿到的资源数，工人要过同样多轮才回来。每轮只能收集一次。</p><h3>做奶酪</h3><p>点自己场地里空着的奶酪格。格子的图标表示需要的工人类型，带水果(🍎)或果酱(🍓)图标的格子还要付 1 个水果。工人要等熟成结束才回来。每轮只能做一次奶酪。</p><h3>挤奶室</h3><p>付牲畜(🐄)在符合要求的格子额外放一个奶酪，不用工人，也不占用本轮做奶酪的机会。每个挤奶室整局只能用一次。</p><h3>解锁建筑能力</h3><p>付建筑(🧱)解锁玩家板上的能力，解锁后永久生效。工人型能力每放一个空闲工人就得到 1 个对应资源，工人下一轮回来，不算收集资源行动。</p><h3>完成订单</h3><p>做出与订单卡(📜)类型和熟成都相同的奶酪时，可以立刻完成这张订单并计分，也可以留着以后用。</p>",
          en: "<h3>Gather resources</h3><p>Tap an open resource slot in your quadrant and choose a free worker. The slot number is how many resources you take, and the worker returns after that many rounds. You may gather only once per round.</p><h3>Make cheese</h3><p>Tap an open cheese space in your venue. The icon on the space tells you which worker type it needs, and a space with a Fruit(🍎) or Jam(🍓) icon also costs 1 Fruit. The worker returns when the cheese has aged. You may make cheese only once per round.</p><h3>Milking parlours</h3><p>Pay Livestock(🐄) to place an extra cheese on a matching space. It needs no worker and does not use up your make-cheese action. Each parlour works once per game.</p><h3>Structures</h3><p>Pay Structures(🧱) to unlock an ability on your player board. It stays active for the rest of the game. A worker ability lets you place a free worker to gain 1 of its resource, and that worker returns next round.</p><h3>Complete orders</h3><p>When you make a cheese whose type and age match an order card(📜), you may complete that order right away for points or keep the card for later.</p>"
        }
      },
      {
        id: "venues",
        label: { zh: "四个场地", en: "The four venues" },
        html: {
          zh: "<h3>节日广场 Festival(🎪)</h3><p>5×5 棋盘的四个角和中心各有一份免费试吃(🍴)。把你的奶酪和免费试吃上下左右连成一片，每一片按大小计分。</p><table><thead><tr><th>一片的大小</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7</th><th>每多 1 格</th></tr></thead><tbody><tr><th>得分</th><td>2</td><td>4</td><td>6</td><td>9</td><td>12</td><td>15</td><td>+5</td></tr></tbody></table><h3>奶酪店 Fromagerie(🏪)</h3><p>六层货架，每层三个格子。你占了几层货架就按几层计分，同一层放多块不重复计层数。放奶酪时还能立刻拿到货架奖励：S1 任选 2 种资源，S2 每块 3 分，S3 任选 1 种资源，S4 每块 2 分，S5 弃 1 个资源换 1 个资源，S6 每块 1 分。</p><table><thead><tr><th>占用的货架数</th><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th></tr></thead><tbody><tr><th>得分</th><td>0</td><td>2</td><td>5</td><td>9</td><td>14</td><td>20</td></tr></tbody></table><h3>小酒馆 Bistro(🍽️)</h3><p>九张桌子，每张左右各一个座位。同一张桌子两个座位都是你的才算一次搭配。搭配次数决定每块奶酪按熟成拿多少分。</p><table><thead><tr><th>搭配次数</th><th>铜(🥉)</th><th>银(🥈)</th><th>金(🥇)</th></tr></thead><tbody><tr><th>0</th><td>0</td><td>2</td><td>4</td></tr><tr><th>1</th><td>1</td><td>3</td><td>5</td></tr><tr><th>2</th><td>2</td><td>4</td><td>6</td></tr><tr><th>3 次以上</th><td>3</td><td>6</td><td>9</td></tr></tbody></table><h3>城镇地图 Villes(🏘️)</h3><p>地图分成六个地区，每个地区有一枚顾客标记。每块奶酪会影响它接触的 1 到 3 个地区，地区里奶酪最多的人得分：2 人局 4 分、3 人局 5 分、4 人局 6 分。平手时 2 人局不计分，3 到 4 人局每人 2 分。</p>",
          en: "<h3>Festival(🎪)</h3><p>The 5 by 5 grid has a free sample(🍴) in each corner and in the centre. Connect your cheese and the free samples orthogonally, and every connected group scores by its size.</p><table><thead><tr><th>Group size</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7</th><th>Each extra</th></tr></thead><tbody><tr><th>Points</th><td>2</td><td>4</td><td>6</td><td>9</td><td>12</td><td>15</td><td>+5</td></tr></tbody></table><h3>Fromagerie(🏪)</h3><p>Six shelves with three spaces each. You score by how many different shelves hold your cheese, and extra cheese on the same shelf does not count again. Each shelf also pays when you place there: S1 gives any 2 different resources, S2 gives 3 points per cheese, S3 gives any 1 resource, S4 gives 2 points per cheese, S5 lets you discard 1 resource to gain 1, and S6 gives 1 point per cheese.</p><table><thead><tr><th>Shelves covered</th><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th></tr></thead><tbody><tr><th>Points</th><td>0</td><td>2</td><td>5</td><td>9</td><td>14</td><td>20</td></tr></tbody></table><h3>Bistro(🍽️)</h3><p>Nine tables with a left and a right seat. A table counts as a pairing only when both seats are yours. Your number of pairings decides how much every cheese scores by its age.</p><table><thead><tr><th>Pairings</th><th>Bronze(🥉)</th><th>Silver(🥈)</th><th>Gold(🥇)</th></tr></thead><tbody><tr><th>0</th><td>0</td><td>2</td><td>4</td></tr><tr><th>1</th><td>1</td><td>3</td><td>5</td></tr><tr><th>2</th><td>2</td><td>4</td><td>6</td></tr><tr><th>3 or more</th><td>3</td><td>6</td><td>9</td></tr></tbody></table><h3>Villes(🏘️)</h3><p>The map has six regions and each one holds a customer token. Every cheese influences the 1 to 3 regions it touches, and the player with the most cheese in a region scores it: 4 points in a 2-player game, 5 in a 3-player game and 6 in a 4-player game. A tied region scores nothing at 2 players and 2 points each at 3 or 4 players.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "终局计分", en: "Final scoring" },
        html: {
          zh: "<h3>总分由八项相加</h3><table><thead><tr><th>项目</th><th>算法</th></tr></thead><tbody><tr><th>四个场地</th><td>节日广场、奶酪店、小酒馆、城镇地图各算一份，算法见「四个场地」一节</td></tr><tr><th>订单卡(📜)</th><td>完成 1 到 6 张得 1、2、3、5、7、10 分，之后每多 1 张加 4 分</td></tr><tr><th>水果</th><td>用在果味奶酪上的水果(🍎)数乘以用在果酱(🍓)上的水果数</td></tr><tr><th>建筑能力</th><td>解锁 5 个建筑的能力后，按已用建筑、已完成订单、已用水果或已用牲畜的数量加分</td></tr><tr><th>未使用资源</th><td>每 2 个算 1 分，包括建筑、牲畜、水果和手里没完成的订单卡</td></tr></tbody></table><h3>平局</h3><p>总分相同时，放出奶酪标记(🧀)更多的人获胜。</p>",
          en: "<h3>Eight parts make the total</h3><table><thead><tr><th>Part</th><th>How it scores</th></tr></thead><tbody><tr><th>The four venues</th><td>Festival, Fromagerie, Bistro and Villes each score separately, as described in The four venues</td></tr><tr><th>Order cards(📜)</th><td>Completing 1 to 6 cards scores 1, 2, 3, 5, 7 and 10 points, then 4 more for each extra card</td></tr><tr><th>Fruit</th><td>Fruit(🍎) used on fruited cheese multiplied by Fruit used on Jam(🍓)</td></tr><tr><th>Structure ability</th><td>Once you unlock the 5-structure ability, it scores 1 point for every structure used, order completed, fruit used or livestock used</td></tr><tr><th>Unused resources</th><td>1 point for every 2 left over, counting Structures, Livestock, Fruit and unfinished order cards in hand</td></tr></tbody></table><h3>Ties</h3><p>If totals are equal, the player who placed more cheese tokens(🧀) wins.</p>"
        }
      },
      {
        id: "screen",
        label: { zh: "界面怎么用", en: "Using the screen" },
        html: {
          zh: "<h3>整体布局</h3><p>下面是手机版的界面（行动阶段），编号对应说明。</p><ol class=\"fr-help-legend\"><li><b>状态栏</b>：当前轮次、你面前的场地和资源、还能做什么，右侧的 Results 可以重新打开本轮小结。</li><li><b>你的资源</b>：四种资源的数量、三个工人是否空闲、剩下的奶酪标记，以及你现在的分数。</li><li><b>场地</b>：四个场地用页签切换，第一个是你当前所在的场地。每个场地顶部是它的资源和三个资源槽，下面是奶酪格。</li></ol><figure class=\"fr-help-figure\"><img src=\"/static/assets/fromage/overview_top.png?v=2\" alt=\"手机版牌桌界面上半部分\" loading=\"lazy\"></figure><ol class=\"fr-help-legend\" start=\"4\"><li><b>你的玩家板</b>：四个建筑能力和四个挤奶室，可以解锁或使用。</li><li><b>订单卡</b>：手里的订单，做奶酪时类型和熟成相同就可以完成。</li><li><b>玩家</b>：每个人的总分、放出的奶酪数、工人状态和是否结束回合。</li></ol><figure class=\"fr-help-figure\"><img src=\"/static/assets/fromage/overview_bottom.png?v=2\" alt=\"手机版牌桌界面下半部分\" loading=\"lazy\"></figure><p>点奶酪格或资源槽会弹出确认卡，在卡里选工人、订单和货架奖励，确认后才会执行。点卡外空白、Cancel 或按 Esc 可以取消。</p>",
          en: "<h3>The layout</h3><p>The pictures below show the phone layout during the action phase, and the numbers match the list.</p><ol class=\"fr-help-legend\"><li><b>Status bar</b>: the round, the venue and resource in front of you, what you can still do, and Results to reopen the recap.</li><li><b>Your resources</b>: your four resources, whether each worker is free, your remaining cheese tokens and your current score.</li><li><b>Venues</b>: four tabs, the first one is the venue in front of you. Each venue shows its resource and three resource slots on top and its cheese spaces below.</li></ol><figure class=\"fr-help-figure\"><img src=\"/static/assets/fromage/overview_top.png?v=2\" alt=\"The top half of the table on a phone\" loading=\"lazy\"></figure><ol class=\"fr-help-legend\" start=\"4\"><li><b>Your player board</b>: four structure abilities and four milking parlours to unlock or use.</li><li><b>Order cards</b>: the orders in your hand, completed when you make cheese of the same type and age.</li><li><b>Players</b>: everyone's total, cheese placed, worker status and whether they have ended the turn.</li></ol><figure class=\"fr-help-figure\"><img src=\"/static/assets/fromage/overview_bottom.png?v=2\" alt=\"The bottom half of the table on a phone\" loading=\"lazy\"></figure><p>Tapping a cheese space or a resource slot opens a confirmation card where you pick the worker, the order and the shelf bonus. Nothing happens until you confirm. Tap outside the card, press Cancel or press Esc to close it.</p>"
        }
      }
    ]
  };

  const fromageExplanations = {
    status: {
      zh: "状态栏。显示当前轮次、你面前的场地和资源，以及这一轮你还能做哪些行动。所有人同时行动，所以别人的进度不会挡住你。",
      en: "The status bar. It shows the round, the venue and resource in front of you, and which actions you can still take. Everyone acts at the same time, so other players never block you."
    },
    results_btn: {
      zh: "重新打开本轮小结或终局计分面板。看完后关掉它，牌局不会受影响。",
      en: "Reopen the round recap or the final scoring panel. Closing it again does not affect the game."
    },
    tray: {
      zh: "你的资源区。四种资源分别是建筑(🧱)、牲畜(🐄)、水果(🍎) 和订单卡(📜)。未使用的资源每 2 个在终局算 1 分，所以花掉它们通常更划算。",
      en: "Your resource tray. The four resources are Structures(🧱), Livestock(🐄), Fruit(🍎) and Orders(📜). Every 2 unused resources score 1 point at the end, so spending them is usually better."
    },
    res_structure: {
      zh: "建筑(🧱)。用来解锁玩家板上的四个能力，每个能力需要 1 到 5 个建筑。解锁花掉的建筑数还会被终局计分型能力计算。",
      en: "Structures(🧱). They unlock the four abilities on your player board, each costing 1 to 5 structures. Structures spent this way also count for the end-scoring ability."
    },
    res_livestock: {
      zh: "牲畜(🐄)。用来启动挤奶室，四个挤奶室分别需要 2、3、4、5 个牲畜。用掉的牲畜数会被终局计分型能力计算。",
      en: "Livestock(🐄). They pay for the milking parlours, which cost 2, 3, 4 and 5 livestock. Livestock spent this way counts for the end-scoring ability."
    },
    res_fruit: {
      zh: "水果(🍎)。放在带水果或果酱图标的奶酪格时要付 1 个。终局时用在果味奶酪上的数量乘以用在果酱上的数量，所以两种用途都要有。",
      en: "Fruit(🍎). Placing cheese on a space with a fruit or jam icon costs 1 fruit. At the end, fruit used on fruited cheese is multiplied by fruit used on jam, so you want both."
    },
    res_orders: {
      zh: "订单卡(📜)。每张订单要求一种奶酪类型和一种熟成。做出完全相同的奶酪时可以选择立刻完成并计分，没完成的订单卡在终局只算未使用资源。",
      en: "Order cards(📜). Each order asks for one cheese type and one age. When you make exactly that cheese you may complete the order for points. Unfinished cards only count as unused resources."
    },
    worker: {
      zh: "你的三个工人，软质(🟡)、硬质(🟫)、蓝纹(🔵)各一个。空闲的工人可以放进资源槽或对应类型的奶酪格。用掉的工人要过一段时间才回来，期间的行动会受限。",
      en: "Your three workers: one Soft(🟡), one Hard(🟫) and one Bleu(🔵). A free worker can go on a resource slot or on a cheese space of its type. A used worker is away for a few rounds, which limits what you can do meanwhile."
    },
    cheese_left: {
      zh: "奶酪标记(🧀)。每局 15 个，每放一块奶酪用掉 1 个。放下第 15 个会触发终局，本轮结束后进行总计算。",
      en: "Cheese tokens(🧀). You have 15 per game and each cheese you place uses 1. Placing your 15th triggers the end, and final scoring follows that round."
    },
    score_now: {
      zh: "你现在的分数。依次是节日广场、奶酪店、小酒馆、城镇地图、订单、水果、建筑能力和未使用资源，最后是总分。分数会随着版图变化。",
      en: "Your current score: Festival, Fromagerie, Bistro, Villes, orders, fruit, ability and unused resources, then the total. It changes as the board fills."
    },
    board: {
      zh: "版图。四个象限各有一个场地和一种资源。每轮结束版图顺时针转 90 度，带高亮的象限是你当前所在的场地和资源，只有这里可以行动。",
      en: "The board. Each of the four quadrants holds one venue and one resource. The board turns 90 degrees clockwise after every round. The highlighted quadrant is yours, and you may act only there."
    },
    venue_tab: {
      zh: "场地页签。第一个是你当前所在的场地，后面三个按接下来几轮轮到你面前的顺序排列。标注「当前」的场地才能放奶酪。",
      en: "Venue tabs. The first tab is the venue in front of you, and the other three are in the order they will come to you over the next rounds. You can make cheese only in the venue marked now."
    },
    venue_festival: {
      zh: "节日广场 Festival(🎪)。5×5 棋盘，四个角和中心是免费试吃(🍴)。把你的奶酪和免费试吃上下左右连成片，每片按大小计分，所以要尽量靠近角落和中心。",
      en: "Festival(🎪). A 5 by 5 grid with a free sample(🍴) in each corner and in the centre. Your cheese and the free samples form orthogonally connected groups, and each group scores by its size, so build around corners and the centre."
    },
    venue_fromagerie: {
      zh: "奶酪店 Fromagerie(🏪)。六层货架各三个格子，终局按你占用的货架层数计分，所以分散到不同层比堆在同一层更值钱。每层还有自己的即时奖励。",
      en: "Fromagerie(🏪). Six shelves with three spaces each. Final scoring counts how many different shelves hold your cheese, so spreading out beats stacking one shelf. Each shelf also has its own immediate bonus."
    },
    venue_bistro: {
      zh: "小酒馆 Bistro(🍽️)。九张桌子，每张左右各一个座位。同一张桌子两个座位都是你的才算一次搭配，搭配越多，每块奶酪按熟成拿到的分越高。",
      en: "Bistro(🍽️). Nine tables with a left and a right seat. A table is a pairing only when both seats are yours, and more pairings make every cheese score higher by its age."
    },
    venue_villes: {
      zh: "城镇地图 Villes(🏘️)。六个地区各有顾客标记，每块奶酪影响它接触的 1 到 3 个地区。地区里奶酪最多的人得分，平手时按人数给很少的分或不给分。",
      en: "Villes(🏘️). Six regions hold customer tokens, and every cheese influences the 1 to 3 regions it touches. The player with the most cheese in a region scores it, while ties score little or nothing."
    },
    quadrant_resource: {
      zh: "这个象限的资源板块。三个资源槽上的数字是拿到的资源数，同时也是工人离开的轮数。别人的工人也可能占着槽位，槽位空出来之前谁都用不了。",
      en: "This quadrant's resource tile. The number on each slot is how many resources you take and also how many rounds the worker stays away. Other players' workers can occupy slots too, and an occupied slot is closed until the worker returns."
    },
    gather_slot_1: {
      zh: "1 号资源槽。放一个空闲工人，拿 1 个这种资源，工人下一轮回来。适合手里缺这种资源但又想保留工人周转的时候。",
      en: "Resource slot 1. Place a free worker to take 1 of this resource, and the worker returns next round. Good when you need the resource but want your worker back soon."
    },
    gather_slot_2: {
      zh: "2 号资源槽。放一个空闲工人，拿 2 个这种资源，工人两轮后回来。",
      en: "Resource slot 2. Place a free worker to take 2 of this resource, and the worker returns after two rounds."
    },
    gather_slot_3: {
      zh: "3 号资源槽。放一个空闲工人，拿 3 个这种资源，工人三轮后回来。拿得最多，但工人会离开很久。",
      en: "Resource slot 3. Place a free worker to take 3 of this resource, and the worker returns after three rounds. It pays the most but ties the worker up for a long time."
    },
    slot_taken: {
      zh: "被占用的资源槽。数字表示工人的主人还要等几轮才会回来，回来后这个槽位才重新开放。",
      en: "An occupied resource slot. The number is how many rounds until that worker returns, after which the slot opens again."
    },
    slot_free: {
      zh: "空着的资源槽，但不在你当前的象限里，所以现在不能使用。等版图把它转到你面前时再来。",
      en: "A free resource slot in a quadrant that is not yours right now, so you cannot use it yet. Wait until the board brings it to you."
    },
    space_taken: {
      zh: "已经有奶酪的格子。颜色和形状标记表示是谁放的。每个格子整局只能放一块奶酪。",
      en: "A space that already holds cheese. The colour and shape show who placed it. Every space holds only one cheese for the whole game."
    },
    space_blocked: {
      zh: "当前人数下被封住的格子，整局都不能使用。人数越少，被封的格子越多。",
      en: "A space blocked at this player count. It cannot be used for the whole game, and fewer players block more spaces."
    },
    free_sample: {
      zh: "免费试吃(🍴)。它不属于任何人，但会和你相邻的奶酪连成一片，让你的群组更大。",
      en: "A free sample(🍴). Nobody owns it, but it connects with your adjacent cheese and makes your groups larger."
    },
    shelf_S1: {
      zh: "货架 S1（金）。在这里放奶酪时立刻任选 2 种不同的资源各 1 个。层数本身在终局按占用货架数计分。",
      en: "Shelf S1 (gold). Placing cheese here immediately gives any 2 different resources. The shelf also counts toward the number of shelves you cover at the end."
    },
    shelf_S2: {
      zh: "货架 S2（金）。你在这里的每块奶酪终局额外得 3 分。",
      en: "Shelf S2 (gold). Each of your cheese here scores 3 extra points at the end."
    },
    shelf_S3: {
      zh: "货架 S3（银）。在这里放奶酪时立刻任选 1 种资源。",
      en: "Shelf S3 (silver). Placing cheese here immediately gives any 1 resource."
    },
    shelf_S4: {
      zh: "货架 S4（银）。你在这里的每块奶酪终局额外得 2 分。",
      en: "Shelf S4 (silver). Each of your cheese here scores 2 extra points at the end."
    },
    shelf_S5: {
      zh: "货架 S5（铜）。在这里放奶酪时可以弃掉 1 个资源，再任选 1 种资源拿 1 个。可以选择不用。",
      en: "Shelf S5 (bronze). When you place cheese here you may discard 1 resource to gain any 1 resource. Using it is optional."
    },
    shelf_S6: {
      zh: "货架 S6（铜）。你在这里的每块奶酪终局额外得 1 分。",
      en: "Shelf S6 (bronze). Each of your cheese here scores 1 extra point at the end."
    },
    table: {
      zh: "一张桌子。左右两个座位都放上你的奶酪才算一次搭配。搭配次数决定整张小酒馆里每块奶酪的分值。",
      en: "One table. It counts as a pairing only when both the left and the right seat hold your cheese. Your pairings set the value of every cheese in the Bistro."
    },
    region: {
      zh: "城镇地图的地区。彩色圆点表示这块奶酪影响哪些地区，地区里奶酪最多的人拿到该地区的顾客分。",
      en: "Villes regions. The coloured dots show which regions this cheese influences, and the player with the most cheese in a region takes that region's customer points."
    },
    customer: {
      zh: "顾客标记。每个地区一枚，在该地区奶酪最多的人得分。数字是当前人数下的多数分值，平手时的分值见 Help。",
      en: "A customer token. Each region has one, and the player with the most cheese in that region scores it. The number is the majority value at this player count; see Help for ties."
    },
    player_board: {
      zh: "你的玩家板。上排是四个建筑能力，用建筑(🧱)解锁后永久生效。下排是四个挤奶室，用牲畜(🐄)启动，每局各一次。",
      en: "Your player board. The top row holds four structure abilities that you unlock with Structures(🧱) for the rest of the game. The bottom row holds four milking parlours that you pay for with Livestock(🐄), each usable once per game."
    },
    ability_barn: {
      zh: "工人型能力。解锁后可以每轮把空闲工人放进这里，每个工人得到 1 个指定资源，工人下一轮回来。它不算收集资源行动，所以可以和收集同时做。",
      en: "A worker ability. Once unlocked, you may place a free worker here each round to gain 1 of its resource, and that worker returns next round. It does not count as your gather action, so you can do both."
    },
    ability_bonus_resource: {
      zh: "加成型能力。解锁后，每回合第一次获得指定资源时额外多拿 1 个。",
      en: "A bonus ability. Once unlocked, the first time you gain its resource each turn you take 1 extra."
    },
    ability_venue_resource: {
      zh: "场地型能力。解锁后，每次在指定场地放奶酪时额外得到 1 个指定资源。",
      en: "A venue ability. Once unlocked, every cheese you place in its venue also gives 1 of its resource."
    },
    ability_end_score: {
      zh: "终局计分型能力。解锁后，终局按你已用掉的对应资源数量加分，每个 1 分。",
      en: "An end-scoring ability. Once unlocked, it scores 1 point at the end for every matching resource you have used."
    },
    parlour: {
      zh: "挤奶室。付左边的牲畜数，在一个类型和熟成都符合要求的格子额外放一块奶酪，不用工人，也不占用本轮做奶酪的机会。每局只能用一次。",
      en: "A milking parlour. Pay the livestock shown to place an extra cheese on a space that matches the type and age shown. It needs no worker and does not use your make-cheese action. Each parlour works once per game."
    },
    orders: {
      zh: "订单卡区。每张卡要求一种奶酪类型(🟡🟫🔵)和一种熟成(🥉🥈🥇)。做出完全相同的奶酪时可以立刻完成它。",
      en: "Order cards. Each card asks for one cheese type(🟡🟫🔵) and one age(🥉🥈🥇). When you make exactly that cheese you may complete it right away."
    },
    order_card: {
      zh: "一张订单卡。左边是奶酪类型，右边是熟成。完成 1 到 6 张订单分别得 1、2、3、5、7、10 分。",
      en: "One order card. The left icon is the cheese type and the right one is the age. Completing 1 to 6 orders scores 1, 2, 3, 5, 7 and 10 points."
    },
    players: {
      zh: "玩家列表。显示每个人的总分、当前所在的场地、放出的奶酪数、三个工人的状态，以及本轮是否已经结束。所有人同时行动。",
      en: "Players. Each row shows the total score, the venue in front of that player, cheese placed, the three workers' status and whether the player has ended the round. Everyone acts at the same time."
    },
    log: {
      zh: "历史记录，按时间倒序列出最近几轮每个人的行动。",
      en: "History, newest first: what every player did in the last few rounds."
    },
    review: {
      zh: "小结面板。每轮结束弹出，列出每个人做了什么，与你相关的条目会高亮。所有人点「下一轮」后才会继续。终局时这里显示完整的得分表。",
      en: "The recap panel. It opens after every round with what each player did, and entries about you are highlighted. The game continues only when everyone presses Next Round. At the end it shows the full score table."
    },
    next_round: {
      zh: "确认已经看过本轮小结。所有玩家都点过之后才会开始下一轮。",
      en: "Confirm that you have read the recap. The next round starts once every player has pressed it."
    },
    confirm_end: {
      zh: "确认已经看过终局得分。所有玩家确认之后才能再来一局。",
      en: "Confirm that you have read the final scores. A new game can start only after every player confirms."
    },
    play_again: {
      zh: "所有玩家都已确认结果。用同样的玩家重新开一局。",
      en: "Everyone has confirmed the results. Start a new game with the same players."
    },
    close_review: {
      zh: "关掉小结面板去看版图。可以用状态栏右侧的 Results 再打开。",
      en: "Close the recap and look at the board. The Results button in the status bar reopens it."
    },
    end_turn: {
      zh: "结束你这一轮的行动。之后不能再收集或做奶酪，但可以点「继续行动」改主意。所有人都结束后本轮才结算。",
      en: "End your round. You cannot gather or make cheese afterwards, but Resume turn lets you change your mind. The round is scored only when everyone has ended."
    },
    resume_turn: {
      zh: "撤销结束回合，继续这一轮的行动。",
      en: "Take back your End Turn and keep acting this round."
    },
    choice_confirm: {
      zh: "确认并执行这次选择。执行后奶酪或工人会立刻放到版图上。",
      en: "Confirm and carry out this choice. The cheese or worker goes on the board immediately."
    },
    choice_cancel: {
      zh: "取消这次选择，版图保持不变。点确认框外面的空白处也可以取消。",
      en: "Cancel this choice and leave the board unchanged. Tapping outside the box also cancels."
    },
    choice_worker: {
      zh: "选择要派出的工人。工人类型必须和奶酪格的类型一致，收集资源时任选一个空闲工人即可。",
      en: "Choose the worker to send. Its type must match the cheese space, while gathering resources accepts any free worker."
    },
    choice_bonus: {
      zh: "选择货架奖励要拿的资源。这一层的奖励在放奶酪时立刻生效。",
      en: "Choose the resources for this shelf's bonus. The bonus is gained as soon as the cheese is placed."
    },
    choice_discard: {
      zh: "选择要弃掉的资源。这一层货架可以弃 1 个资源换 1 个别的资源，也可以选择不用。",
      en: "Choose the resource to discard. This shelf lets you discard 1 resource to gain 1 other resource, or you can skip it."
    },
    choice_order: {
      zh: "选择要不要用这次做奶酪完成一张订单。完成订单立刻计分，但卡会用掉。",
      en: "Choose whether to complete an order with this cheese. Completing it scores immediately, but the card is used up."
    }
  };

  function init() {
    const byId = (suffix) => document.getElementById("fromage" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.fromageReady) return;
    panel.dataset.fromageReady = "true";
    const sock = typeof socket !== "undefined" ? socket : null;
    const tooltip = byId("Tooltip");
    if (tooltip && tooltip.parentElement !== document.body) document.body.appendChild(tooltip);

    let view = null;
    let activeRoom = null;
    let configRoom = null;
    let inFlight = false;
    let flashText = null;
    let flashTimer = null;
    let requestTimer = null;
    let tipTimer = null;
    let reviewSignature = null;
    let lastPhase = null;
    let lastRound = null;
    let lastOwnSignature = null;
    let selection = null;
    let milkMode = null;
    let activeTab = null;
    let gesture = null;
    let suppressClick = false;
    let info = { data: {}, spaces: {}, shelves: {}, blocked: {}, abilityNames: {} };

    const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[character]);
    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const t = (zh, en) => (lang() === "zh" ? zh : en);
    const L = (pair) => (pair ? (pair[lang()] || pair.en || pair.zh || "") : "");

    const me = () => (view ? (view.players || []).find((player) => player.player_id === view.you) || null : null);
    const playerById = (pid) => (view ? (view.players || []).find((player) => player.player_id === pid) || null : null);
    const playerName = (pid) => { const player = playerById(pid); return player ? player.name : pid; };
    const canNow = (action) => Boolean(view && (view.legal_actions || []).indexOf(action) >= 0);
    const can = (action) => Boolean(view && !inFlight && canNow(action));
    const myOptions = () => { const mine = me(); return (mine && mine.options) || null; };
    const playerIndex = (pid) => Math.max(0, (view ? view.players || [] : []).findIndex((player) => player.player_id === pid));
    const markHtml = (pid) => {
      const index = playerIndex(pid);
      return "<span class=\"fr-mark\" style=\"color:" + MARKER_COLORS[index % MARKER_COLORS.length] + "\">" + MARKERS[index % MARKERS.length] + "</span>";
    };

    function syncInfo() {
      const data = (view && view.static) || {};
      const spaces = {};
      const venues = data.venues || [];
      venues.forEach((venue) => {
        (((data[venue] || {}).spaces) || []).forEach((space) => { spaces[space.id] = space; });
      });
      const shelves = {};
      (((data.fromagerie || {}).shelves) || []).forEach((shelf) => { shelves[shelf.id] = shelf; });
      const blocked = {};
      venues.forEach((venue) => { blocked[venue] = new Set((data.blocked || {})[venue] || []); });
      const abilityNames = {};
      const boards = data.player_boards || {};
      Object.keys(boards).forEach((boardId) => {
        ((boards[boardId] || {}).abilities || []).forEach((ability) => { abilityNames[ability.id] = ability; });
      });
      info = { data: data, spaces: spaces, shelves: shelves, blocked: blocked, abilityNames: abilityNames };
    }

    const venueName = (id) => L((info.data.venue_names || {})[id]) || id;
    const resourceName = (id) => L((info.data.resource_names || {})[id]) || id;
    const typeName = (id) => L((info.data.type_names || {})[id]) || id;
    const ageName = (age) => L((info.data.age_names || {})[String(age)]) || String(age);
    const venueShort = (id) => L(VENUE_SHORT[id]) || venueName(id);
    const myQuadrant = () => { const mine = me(); return mine ? mine.quadrant : 0; };
    const discardName = (kind) => (kind === "order" ? t("一张订单卡", "an order card") : resourceName(kind));
    const discardIcon = (kind) => (kind === "order" ? RESOURCE_ICON.orders : RESOURCE_ICON[kind]);

    function abilityText(ability) {
      if (!ability) return "";
      if (ability.kind === "barn") {
        return t("放 1 个空闲工人，+1 " + resourceName(ability.resource) + "，工人下一轮回来", "Place 1 free worker: +1 " + resourceName(ability.resource) + ", back next round");
      }
      if (ability.kind === "bonus_resource") {
        return t("每回合第一次获得" + resourceName(ability.resource) + "时额外 +1", "First " + resourceName(ability.resource) + " you gain each turn gives 1 extra");
      }
      if (ability.kind === "venue_resource") {
        return t("在" + venueName(ability.venue) + "放奶酪时 +1 " + resourceName(ability.resource), "Cheese placed in " + venueName(ability.venue) + " gives +1 " + resourceName(ability.resource));
      }
      if (ability.kind === "end_score") {
        return t("终局每个" + L(END_SCORE_LABEL[ability.resource]) + " 1 分", "1 point per " + L(END_SCORE_LABEL[ability.resource]) + " at game end");
      }
      return "";
    }

    function spaceLabel(space) {
      if (!space) return "";
      let text = TYPE_ICON[space.type] + " " + typeName(space.type) + " " + AGE_ICON[space.age] + " " + ageName(space.age);
      if (space.fruit) text += " · " + FRUIT_ICON[space.fruit] + " " + t("需要 1 个水果", "needs 1 fruit");
      return text;
    }

    // ---- help / explain / hint widgets ------------------------------------
    const help = typeof window.obgCreateHelp === "function"
      ? window.obgCreateHelp(FROMAGE_HELP)
      : { open() {}, close() {}, isOpen: () => false };
    const explain = typeof window.obgCreateExplain === "function"
      ? window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-fromage-explain",
        explanations: fromageExplanations,
        button: byId("ExplainBtn"),
        root: () => panel,
        bypass: ["#fromageHelpBtn", "#fromageExplainBtn", "#fromageHintBtn", ".obg-hint-dialog", ".obg-help-dialog"]
      })
      : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };

    function tipText(key) {
      const entry = fromageExplanations[key];
      return entry ? (entry[lang()] || entry.en || entry.zh) : "";
    }

    function hintItemText(item, zh) {
      const params = item.params || {};
      const gain = item.gain >= 0.5 ? (zh ? "预计立刻多拿约 " + Math.round(item.gain) + " 分。" : "Worth roughly " + Math.round(item.gain) + " points right away.") : "";
      if (item.code === "gather") {
        const name = zh ? resourceName(params.resource) : resourceName(params.resource);
        return {
          title: zh ? "在 " + params.slot + " 号槽收集" + name : "Gather " + name + " at slot " + params.slot,
          why: (zh ? "你现在缺这种资源，工人 " + params.slot + " 轮后回来。" : "You need this resource, and the worker is back in " + params.slot + (params.slot === 1 ? " round." : " rounds.")) + gain,
          pick: true
        };
      }
      if (item.code === "make_cheese" || item.code === "milk") {
        const space = info.spaces[params.space] || params;
        const venue = params.venue || "";
        const label = VENUE_ICON[venue] + " " + venueName(venue) + " · " + spaceLabel(space);
        const reasons = [];
        if (params.order) reasons.push(zh ? "能顺手完成一张订单。" : "It can complete an order.");
        if (params.bonus) reasons.push(zh ? "这一层货架还有奖励。" : "This shelf pays a bonus.");
        reasons.push(gain);
        return {
          title: item.code === "milk" ? (zh ? "用挤奶室在" + venueName(venue) + "多放一块" : "Use a parlour for an extra cheese in " + venueName(venue)) : (zh ? "在" + venueName(venue) + "做一块奶酪" : "Make cheese in " + venueName(venue)),
          why: label + " " + reasons.join(""),
          pick: true
        };
      }
      if (item.code === "unlock") {
        const entry = info.abilityNames[params.ability_id] || { zh: params.ability_id, en: params.ability_id };
        return {
          title: zh ? "解锁" + L(entry) : "Unlock " + L(entry),
          why: zh ? "花 " + params.cost + " 个建筑，能力整局生效。" : "Costs " + params.cost + " structures and stays active all game.",
          pick: true
        };
      }
      if (item.code === "barn") {
        return {
          title: zh ? "把空闲工人放进工人型能力" : "Send a free worker to your worker ability",
          why: (zh ? "白拿 1 个" + resourceName(params.resource) + "，工人下一轮回来。" : "It gives 1 " + resourceName(params.resource) + " and the worker is back next round.") + gain,
          pick: true
        };
      }
      if (item.code === "end_turn") {
        return { title: zh ? "这一轮没有更好的行动了" : "Nothing better left this round", why: zh ? "点「结束回合」等其他人。" : "Press End Turn and wait for the others.", pick: true };
      }
      if (item.code === "resume_turn") {
        return { title: zh ? "你还可以继续行动" : "You can still act", why: zh ? "点「继续行动」回到这一轮。" : "Press Resume turn to continue.", pick: true };
      }
      if (item.code === "next_round") {
        return { title: zh ? "看过本轮小结后继续" : "Read the recap, then continue", why: zh ? "所有人点「下一轮」后才会开始。" : "The next round starts when everyone presses Next Round.", pick: true };
      }
      if (item.code === "confirm_end") {
        return { title: zh ? "确认终局得分" : "Confirm the final scores", why: zh ? "所有人确认后就能再来一局。" : "Everyone must confirm before a new game can start.", pick: true };
      }
      return { title: zh ? "等待其他玩家" : "Wait for the other players", why: "", pick: false };
    }

    function hintHtml(hintLang) {
      if (!view) return "<p>" + (hintLang === "zh" ? "游戏还没开始。" : "The game has not started.") + "</p>";
      const zh = hintLang === "zh";
      const mine = me();
      const hint = view.hint || { items: [] };
      const myScore = mine ? (((view.scores || {})[mine.player_id] || {}).total || 0) : 0;
      let html = "<p class=\"fr-hint-summary\">" + (zh
        ? "第 " + view.round + " 轮，你现在 " + myScore + " 分，手里还有 " + (mine ? mine.cheese_left : 0) + " 个奶酪标记。"
        : "Round " + view.round + ": you have " + myScore + " points and " + (mine ? mine.cheese_left : 0) + " cheese tokens left.") + "</p>";
      const items = hint.items || [];
      if (!items.length) return html + "<p>" + (zh ? "现在没有建议。" : "No advice right now.") + "</p>";
      html += "<ol class=\"fr-hint-list\">";
      items.slice(0, 4).forEach((item, index) => {
        const text = hintItemText(item, zh);
        html += "<li><h4>" + esc(text.title) + "</h4><p>" + esc(text.why) + "</p>"
          + (text.pick ? "<button type=\"button\" class=\"fr-btn\" data-fr-hint=\"" + index + "\">" + (zh ? "选这个" : "Pick this") + "</button>" : "")
          + "</li>";
      });
      return html + "</ol>";
    }

    const hintWidget = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "fr-hint-dialog",
        onOpen: () => { explain.exit(); help.close(); hideTip(); },
        onClick: (event, dialog) => {
          const node = event.target.closest ? event.target.closest("[data-fr-hint]") : null;
          if (!node) return;
          const item = ((view && view.hint && view.hint.items) || [])[Number(node.dataset.frHint)];
          dialog.close();
          applyHintItem(item);
        },
        render: (hintLang) => hintHtml(hintLang)
      })
      : { open() {}, close() {}, isOpen: () => false, refresh() {} };

    // ---- actions -----------------------------------------------------------
    function flash(text) {
      flashText = text;
      const node = byId("Status");
      if (node) {
        node.textContent = text;
        node.classList.add("is-alert");
      }
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; if (view) renderStatus(); }, 3600);
    }

    function armRequestTimeout() {
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
    }

    function send(action) {
      if (!view || inFlight || !sock) return;
      inFlight = true;
      selection = null;
      milkMode = null;
      hideTip();
      // The action schema forbids extra keys, so no `step` is sent.
      sock.emit("game:action", { action: action });
      render();
      armRequestTimeout();
    }

    function playAgain() {
      if (inFlight || !sock) return;
      inFlight = true;
      sock.emit("room:start", { config: {} });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
    }

    function newSelection(extra) {
      return Object.assign({ kind: "", space: null, via: "worker", parlour: null, slot: null, ability: null, worker: null, order: null, bonus: [], discard: null, useDiscard: false }, extra);
    }

    function selectSlot(slot) {
      const options = myOptions();
      if (!can("gather") || !options || (options.free_slots || []).indexOf(slot) < 0) {
        flash(t("这个资源槽现在不能用。", "That resource slot is not available."));
        return;
      }
      const workers = options.available_workers || [];
      selection = newSelection({ kind: "gather", slot: slot, worker: workers.length === 1 ? workers[0] : null });
      activeTab = myQuadrant();
      flashText = null;
      render();
    }

    function selectSpace(spaceId, via, parlour) {
      const mine = me();
      const options = myOptions();
      const space = info.spaces[spaceId];
      if (!mine || !options || !space) return;
      if (via === "milk") {
        if (!can("milk") || ((options.milk_spaces || {})[String(parlour)] || []).indexOf(spaceId) < 0) {
          flash(t("这个挤奶室不能用这个格子。", "This parlour cannot use that space."));
          return;
        }
      } else if (!can("make_cheese") || (options.cheese_spaces || []).indexOf(spaceId) < 0) {
        flash(t("这个奶酪格现在不能用。", "That cheese space is not available."));
        return;
      }
      selection = newSelection({ kind: "cheese", space: spaceId, via: via, parlour: parlour });
      activeTab = mine.quadrant;
      flashText = null;
      render();
    }

    function selectUnlock(index) {
      const options = myOptions();
      if (!can("unlock") || !options || (options.unlockable || []).indexOf(index) < 0) {
        flash(t("现在不能解锁这个能力。", "You cannot unlock that ability right now."));
        return;
      }
      selection = newSelection({ kind: "unlock", ability: index });
      flashText = null;
      render();
    }

    function selectBarn(index) {
      const options = myOptions();
      if (!can("barn") || !options || !options.barn_ready) {
        flash(t("现在没有空闲工人可以用。", "No free worker is available right now."));
        return;
      }
      const workers = options.available_workers || [];
      selection = newSelection({ kind: "barn", ability: index, worker: workers.length === 1 ? workers[0] : null });
      flashText = null;
      render();
    }

    function toggleMilkMode(index) {
      if (!can("milk")) {
        flash(t("现在不能用挤奶室。", "You cannot use a parlour right now."));
        return;
      }
      const options = myOptions() || {};
      if (!((options.milk_spaces || {})[String(index)] || []).length) {
        flash(t("这个挤奶室现在没有可用的格子或牲畜不够。", "This parlour has no matching space or you lack livestock."));
        return;
      }
      milkMode = milkMode === index ? null : index;
      if (milkMode !== null) activeTab = myQuadrant();
      render();
    }

    function cancelSelection() {
      if (!selection) return;
      selection = null;
      render();
    }

    function applyHintItem(item) {
      if (!view || !item) return;
      const params = item.params || {};
      if (item.code === "gather" && params.slot) { selectSlot(params.slot); return; }
      if (item.code === "make_cheese" && params.space) { selectSpace(params.space, "worker", null); return; }
      if (item.code === "milk" && params.space) { selectSpace(params.space, "milk", params.parlour); return; }
      if (item.code === "unlock" && params.ability != null) { selectUnlock(params.ability); return; }
      if (item.code === "barn") { selectBarn(0); return; }
      if (item.code === "end_turn" && can("end_turn")) { send({ type: "end_turn" }); return; }
      if (item.code === "resume_turn" && can("resume_turn")) { send({ type: "resume_turn" }); return; }
      if (item.code === "next_round" || item.code === "confirm_end") openReview();
    }

    function shelfKind(space) {
      if (!space || !space.shelf) return null;
      const shelf = info.shelves[space.shelf];
      return shelf && shelf.bonus ? shelf.bonus : null;
    }

    function bonusNeed() {
      if (!selection || selection.kind !== "cheese") return 0;
      const bonus = shelfKind(info.spaces[selection.space]);
      if (!bonus) return 0;
      if (bonus.kind === "two_resources") return 2;
      if (bonus.kind === "one_resource") return 1;
      if (bonus.kind === "discard_resource") return selection.useDiscard ? 1 : 0;
      return 0;
    }

    function toggleBonus(kind) {
      const need = bonusNeed();
      const chosen = selection.bonus;
      const index = chosen.indexOf(kind);
      if (index >= 0) {
        chosen.splice(index, 1);
      } else if (need === 1) {
        selection.bonus = [kind];
      } else {
        if (chosen.length >= 2) chosen.shift();
        chosen.push(kind);
      }
    }

    function discardOptions(mine) {
      const held = ["structure", "livestock", "fruit"].filter((kind) => ((mine.resources || {})[kind] || 0) > 0);
      if ((mine.order_cards || []).length) held.push("order");
      return held;
    }

    function selectionReady() {
      if (!selection) return false;
      const mine = me();
      if (!mine) return false;
      if (selection.kind === "gather" || selection.kind === "barn") return Boolean(selection.worker);
      if (selection.kind === "unlock") return true;
      if (selection.kind === "cheese") {
        const need = bonusNeed();
        if (need === 0) return true;
        if (selection.bonus.length !== need) return false;
        if (new Set(selection.bonus).size !== need) return false;
        const bonus = shelfKind(info.spaces[selection.space]);
        if (bonus && bonus.kind === "discard_resource") return Boolean(selection.discard);
        return true;
      }
      return false;
    }

    function confirmSelection() {
      if (!selection || !selectionReady()) return;
      if (selection.kind === "gather") {
        send({ type: "gather", slot: selection.slot, worker: selection.worker });
      } else if (selection.kind === "cheese") {
        const action = selection.via === "milk"
          ? { type: "milk", parlour: selection.parlour, space: selection.space }
          : { type: "make_cheese", space: selection.space };
        if (selection.order) action.order = selection.order;
        if (selection.bonus.length) action.bonus = selection.bonus.slice();
        if (selection.discard) action.discard = selection.discard;
        send(action);
      } else if (selection.kind === "unlock") {
        send({ type: "unlock", ability: selection.ability });
      } else if (selection.kind === "barn") {
        send({ type: "barn", worker: selection.worker });
      }
    }

    // ---- tooltip -----------------------------------------------------------
    function hideTip() {
      clearTimeout(tipTimer);
      if (tooltip) tooltip.classList.add("hidden");
    }

    function isInteractive(target) {
      return Boolean(target && target.closest && target.closest("button, [data-fromage-space], [role=\"button\"]"));
    }

    function showTip(node) {
      if (!tooltip || explain.isActive()) return;
      const key = node.getAttribute(TIP_ATTR);
      const text = tipText(key);
      if (!text) return;
      tooltip.textContent = text;
      tooltip.classList.remove("hidden");
      // Measure from a neutral spot: a stale inline left from the previous tip
      // (possibly shown in another viewport) would shrink the available width
      // and wrap the text into a tall column.
      tooltip.style.left = "0px";
      tooltip.style.top = "0px";
      // A re-render can detach the tapped node; anchor to its live twin.
      const anchor = node.isConnected ? node
        : (panel.querySelector("[" + TIP_ATTR + "=\"" + String(key).replace(/"/g, "") + "\"]") || node);
      const rect = anchor.getBoundingClientRect();
      const width = tooltip.offsetWidth;
      const height = tooltip.offsetHeight;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2));
      let top = rect.bottom + 6;
      if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
      tooltip.style.left = left + "px";
      tooltip.style.top = top + "px";
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 3000);
    }

    // ---- rendering ---------------------------------------------------------
    const REGION_SHORT = {
      purple: { zh: "西", en: "W" },
      blue: { zh: "北", en: "N" },
      white: { zh: "中北", en: "CN" },
      green: { zh: "东", en: "E" },
      orange: { zh: "中南", en: "CS" },
      pink: { zh: "南", en: "S" }
    };

    function statusText() {
      const mine = me();
      const players = view.players || [];
      const doneCount = players.filter((player) => player.done).length;
      if (view.game_over) return t("本局结束。", "Game over.");
      if (view.phase === "final_review") return t("终局得分：确认结果后才能再来一局。", "Final scores: confirm the results to play again.");
      if (view.phase === "round_end") return t("第 " + view.round + " 轮结束：看过小结后点「下一轮」。", "Round " + view.round + " finished: read the recap, then press Next Round.");
      if (!mine) return t("第 " + view.round + " 轮进行中。", "Round " + view.round + " in progress.");
      const where = VENUE_ICON[mine.venue] + " " + venueName(mine.venue) + " · " + RESOURCE_ICON[mine.resource] + " " + resourceName(mine.resource);
      if (mine.done) {
        return t("第 " + view.round + " 轮 · " + where + "。你已结束本轮，已结束 " + doneCount + "/" + players.length + "。",
          "Round " + view.round + " · " + where + ". You ended your turn, " + doneCount + "/" + players.length + " finished.");
      }
      const todo = [];
      if (canNow("gather")) todo.push(t("收集资源", "gather"));
      if (canNow("make_cheese")) todo.push(t("做奶酪", "make cheese"));
      if (canNow("milk")) todo.push(t("挤奶室", "parlour"));
      if (canNow("unlock")) todo.push(t("解锁建筑", "unlock"));
      if (canNow("barn")) todo.push(t("工人能力", "worker ability"));
      const next = todo.length
        ? t("还可以：" + todo.join("、") + "。", "You can still: " + todo.join(", ") + ".")
        : t("没有可做的行动了，点「结束回合」。", "Nothing left, press End Turn.");
      return t("第 " + view.round + " 轮 · " + where + "。" + next, "Round " + view.round + " · " + where + ". " + next);
    }

    function renderStatus() {
      const node = byId("Status");
      if (!node || !view) return;
      const wrap = node.parentElement;
      if (flashText) {
        node.textContent = flashText;
        if (wrap) wrap.classList.add("is-alert");
      } else {
        if (wrap) wrap.classList.remove("is-alert");
        node.textContent = statusText();
      }
      byId("ResultsBtn").classList.toggle("hidden", REVIEW_PHASES.indexOf(view.phase) < 0);
    }

    function scoreLine(score) {
      const parts = [
        VENUE_ICON.festival + " " + (score.festival || 0),
        VENUE_ICON.fromagerie + " " + (score.fromagerie || 0),
        VENUE_ICON.bistro + " " + (score.bistro || 0),
        VENUE_ICON.villes + " " + (score.villes || 0),
        RESOURCE_ICON.orders + " " + (score.orders || 0),
        RESOURCE_ICON.fruit + " " + (score.fruit || 0)
      ];
      if (score.ability) parts.push("🏅 " + score.ability);
      if (score.unused) parts.push("📦 " + score.unused);
      return parts.join(" · ") + " = <b>" + (score.total || 0) + "</b>";
    }

    function turnButtonHtml() {
      if (view.phase !== "action") return "";
      const mine = me();
      if (!mine) return "";
      if (mine.done) {
        return can("resume_turn")
          ? "<button type=\"button\" class=\"fr-btn fr-btn-primary fr-turn-btn\" data-fromage-resume=\"1\" " + EXPLAIN_ATTR + "=\"resume_turn\">" + t("继续行动", "Resume turn") + "</button>"
          : "<p class=\"fr-muted\">" + t("等待其他玩家结束本轮。", "Waiting for the other players.") + "</p>";
      }
      return can("end_turn")
        ? "<button type=\"button\" class=\"fr-btn fr-btn-primary fr-turn-btn\" data-fromage-end=\"1\" " + EXPLAIN_ATTR + "=\"end_turn\">" + t("结束回合", "End Turn") + "</button>"
        : "";
    }

    function trayHtml() {
      const mine = me();
      if (!mine) return "";
      const score = (view.scores || {})[mine.player_id] || {};
      let html = "<div class=\"fr-caption\"><span>" + t("你的资源", "Your resources") + "</span><span " + EXPLAIN_ATTR + "=\"cheese_left\" " + TIP_ATTR + "=\"cheese_left\">🧀 " + mine.cheese_left + "/15</span></div><div class=\"fr-chips\">";
      ["structure", "livestock", "fruit", "orders"].forEach((kind) => {
        const count = kind === "orders" ? (mine.order_cards || []).length : (mine.resources || {})[kind] || 0;
        html += "<span class=\"fr-chip\" " + EXPLAIN_ATTR + "=\"res_" + kind + "\" " + TIP_ATTR + "=\"res_" + kind + "\">"
          + RESOURCE_ICON[kind] + " " + esc(resourceName(kind)) + " <b>" + count + "</b></span>";
      });
      html += "</div><div class=\"fr-chips\">";
      (info.data.types || []).forEach((type) => {
        const worker = (mine.workers || {})[type] || { available: true, free_round: 0 };
        const wait = Math.max(0, (worker.free_round || 0) - view.round);
        html += "<span class=\"fr-chip fr-worker" + (worker.available ? " is-free" : " is-busy") + "\" " + EXPLAIN_ATTR + "=\"worker\" " + TIP_ATTR + "=\"worker\">"
          + TYPE_ICON[type] + " " + esc(typeName(type)) + " " + (worker.available ? t("空闲", "free") : "⏳" + wait) + "</span>";
      });
      html += "</div><div class=\"fr-score-line\" " + EXPLAIN_ATTR + "=\"score_now\" " + TIP_ATTR + "=\"score_now\">" + scoreLine(score) + "</div>";
      return html + turnButtonHtml();
    }

    function cellOptions(venue, space) {
      const mine = me();
      const options = myOptions();
      const isMine = Boolean(mine && mine.venue === venue);
      const workerLegal = Boolean(isMine && options && (options.cheese_spaces || []).indexOf(space.id) >= 0);
      const milkLegal = Boolean(isMine && options && milkMode !== null && ((options.milk_spaces || {})[String(milkMode)] || []).indexOf(space.id) >= 0);
      return { workerLegal: workerLegal, milkLegal: milkLegal };
    }

    function regionDots(regionIds) {
      const regions = {};
      (((info.data.villes || {}).regions) || []).forEach((region) => { regions[region.id] = region; });
      let html = "<span class=\"fr-dots\">";
      (regionIds || []).forEach((id) => { html += "<i style=\"background:" + ((regions[id] || {}).color || "#999") + "\"></i>"; });
      return html + "</span>";
    }

    function spaceCellHtml(venue, space, extraClass) {
      const token = ((view.cheese || {})[venue] || {})[space.id];
      const blocked = Boolean(info.blocked[venue] && info.blocked[venue].has(space.id));
      const opts = cellOptions(venue, space);
      const interactive = milkMode !== null ? opts.milkLegal : opts.workerLegal;
      const classes = ["fr-space", "fr-type-" + space.type, "fr-age-" + space.age];
      if (extraClass) classes.push(extraClass);
      if (blocked) classes.push("is-blocked");
      if (token) classes.push("is-taken");
      if (token && token.pid === view.you) classes.push("is-mine");
      if (interactive) classes.push("is-legal");
      if (milkMode !== null && opts.milkLegal) classes.push("is-milk");
      let inner = "<span class=\"fr-space-type\">" + TYPE_ICON[space.type] + "</span>"
        + "<span class=\"fr-space-age\">" + space.age + "</span>";
      if (space.fruit) inner += "<span class=\"fr-space-fruit\">" + FRUIT_ICON[space.fruit] + "</span>";
      if (space.regions) inner += regionDots(space.regions);
      if (token) {
        const index = playerIndex(token.pid);
        inner += "<span class=\"fr-space-owner\" style=\"color:" + MARKER_COLORS[index % MARKER_COLORS.length] + "\">" + MARKERS[index % MARKERS.length] + "</span>";
      }
      let attrs = "";
      if (interactive) attrs += " data-fromage-space=\"" + esc(space.id) + "\" role=\"button\" tabindex=\"0\"";
      else if (token) attrs += " " + TIP_ATTR + "=\"space_taken\"";
      else if (blocked) attrs += " " + TIP_ATTR + "=\"space_blocked\"";
      return "<div class=\"" + classes.join(" ") + "\"" + attrs + ">" + inner + "</div>";
    }

    function festivalHtml() {
      const data = info.data.festival || { spaces: [], free_samples: [] };
      const byCell = {};
      (data.spaces || []).forEach((space) => { byCell[space.row + "," + space.col] = space; });
      const free = new Set((data.free_samples || []).map((cell) => cell[0] + "," + cell[1]));
      let html = "<div class=\"fr-festival\">";
      for (let row = 1; row <= 5; row += 1) {
        for (let col = 1; col <= 5; col += 1) {
          const key = row + "," + col;
          const space = byCell[key];
          if (space) html += spaceCellHtml("festival", space, "");
          else if (free.has(key)) html += "<div class=\"fr-sample\" " + EXPLAIN_ATTR + "=\"free_sample\" " + TIP_ATTR + "=\"free_sample\"><span>🍴</span></div>";
          else html += "<div class=\"fr-void\"></div>";
        }
      }
      return html + "</div>";
    }

    function fromagerieHtml() {
      const data = info.data.fromagerie || { shelves: [], spaces: [] };
      const rows = {};
      (data.spaces || []).forEach((space) => { (rows[space.shelf] = rows[space.shelf] || {})[space.slot] = space; });
      let html = "<div class=\"fr-shelves\">";
      (data.shelves || []).forEach((shelf) => {
        const bonus = shelf.bonus || {};
        const text = bonus.kind === "points" ? t("每块 " + bonus.points + " 分", bonus.points + " pt each") : L(SHELF_BONUS_TEXT[bonus.kind]);
        html += "<div class=\"fr-shelf\" " + EXPLAIN_ATTR + "=\"shelf_" + esc(shelf.id) + "\" " + TIP_ATTR + "=\"shelf_" + esc(shelf.id) + "\">"
          + "<span class=\"fr-shelf-label\"><b>" + esc(shelf.id) + "</b> " + AGE_ICON[shelf.age] + " " + esc(text) + "</span>"
          + "<div class=\"fr-shelf-slots\">";
        [1, 2, 3].forEach((slot) => {
          const space = rows[shelf.id] && rows[shelf.id][slot];
          html += space ? spaceCellHtml("fromagerie", space, "") : "<div class=\"fr-void\"></div>";
        });
        html += "</div></div>";
      });
      return html + "</div>";
    }

    function bistroHtml() {
      const data = info.data.bistro || { spaces: [] };
      const tables = {};
      (data.spaces || []).forEach((space) => { (tables[space.table] = tables[space.table] || {})[space.side] = space; });
      let html = "<div class=\"fr-tables\">";
      Object.keys(tables).sort().forEach((id) => {
        const pair = tables[id];
        html += "<div class=\"fr-table-pair\" " + EXPLAIN_ATTR + "=\"table\" " + TIP_ATTR + "=\"table\">"
          + "<span class=\"fr-table-id\">" + esc(id) + "</span>"
          + spaceCellHtml("bistro", pair.L, "") + spaceCellHtml("bistro", pair.R, "") + "</div>";
      });
      return html + "</div>";
    }

    function regionSvg() {
      return "<svg class=\"fr-map-bg\" viewBox=\"0 0 100 100\" preserveAspectRatio=\"none\" aria-hidden=\"true\">"
        + "<polygon points=\"0,0 100,0 100,30 62,31 40,29 0,32\" fill=\"#8fc0e6\" opacity=\".6\"></polygon>"
        + "<polygon points=\"0,0 30,0 46,26 38,55 36,100 0,100\" fill=\"#8b7fb8\" opacity=\".5\"></polygon>"
        + "<polygon points=\"38,19 78,19 80,46 38,48\" fill=\"#efeae0\" opacity=\".9\"></polygon>"
        + "<polygon points=\"64,0 100,0 100,70 74,56 64,30\" fill=\"#7fa07a\" opacity=\".5\"></polygon>"
        + "<polygon points=\"34,42 76,40 82,68 34,70\" fill=\"#e3b169\" opacity=\".55\"></polygon>"
        + "<polygon points=\"0,62 100,60 100,100 0,100\" fill=\"#e6b3c0\" opacity=\".55\"></polygon>"
        + "</svg>";
    }

    function villesHtml() {
      const data = info.data.villes || { regions: [], spaces: [] };
      const values = (((info.data.customers || {}).values) || {})[String(view.player_count)] || {};
      let html = "<div class=\"fr-villes\" " + EXPLAIN_ATTR + "=\"region\">" + regionSvg();
      (data.spaces || []).forEach((space) => {
        html += "<div class=\"fr-node-wrap\" style=\"left:" + space.x + "%;top:" + space.y + "%\">" + spaceCellHtml("villes", space, "fr-node") + "</div>";
      });
      html += "</div><div class=\"fr-legend\">";
      (data.regions || []).forEach((region) => {
        html += "<span class=\"fr-legend-item\" " + EXPLAIN_ATTR + "=\"customer\" " + TIP_ATTR + "=\"customer\"><i class=\"fr-swatch\" style=\"background:" + region.color + "\"></i>"
          + esc(L(REGION_SHORT[region.id]) || L(region)) + " <b>" + (values.majority == null ? 0 : values.majority) + "</b></span>";
      });
      return html + "</div>";
    }

    function venueBodyHtml(venue) {
      if (venue === "festival") return festivalHtml();
      if (venue === "fromagerie") return fromagerieHtml();
      if (venue === "bistro") return bistroHtml();
      if (venue === "villes") return villesHtml();
      return "";
    }

    function slotsHtml(q, resource, isMine) {
      const slots = (view.resource_slots || {})[String(q)] || {};
      const options = myOptions();
      const free = new Set(isMine && options ? options.free_slots || [] : []);
      let html = "<div class=\"fr-slots\">";
      [1, 2, 3].forEach((slot) => {
        const entry = slots[String(slot)];
        const busy = Boolean(entry && entry.free_round > view.round);
        const usable = isMine && !busy && free.has(slot) && can("gather");
        const key = busy ? "slot_taken" : (isMine ? "gather_slot_" + slot : "slot_free");
        html += "<button type=\"button\" class=\"fr-slot" + (busy ? " is-busy" : "") + (usable ? " is-legal" : "") + "\""
          + (usable ? " data-fromage-slot=\"" + slot + "\"" : " disabled")
          + " " + EXPLAIN_ATTR + "=\"" + key + "\" " + TIP_ATTR + "=\"" + key + "\">"
          + "<span class=\"fr-slot-num\">" + slot + "</span>"
          + "<span class=\"fr-slot-icon\">" + RESOURCE_ICON[resource] + "×" + slot + "</span>"
          + (busy ? "<span class=\"fr-slot-owner\" style=\"color:" + MARKER_COLORS[playerIndex(entry.pid) % MARKER_COLORS.length] + "\">" + MARKERS[playerIndex(entry.pid) % MARKERS.length] + " ⏳" + Math.max(1, entry.free_round - view.round) + "</span>" : "")
          + "</button>";
      });
      return html + "</div>";
    }

    function venueCardHtml(q, venue, isMine, pos, isActive) {
      const resource = (view.resources || [])[q];
      const seated = (view.players || []).filter((player) => player.quadrant === q)
        .map((player) => markHtml(player.player_id) + " " + esc(player.name)).join(" · ");
      const classes = ["fr-venue", "fr-pos-" + pos];
      if (isMine) classes.push("is-mine");
      if (isActive) classes.push("is-active");
      return "<article class=\"" + classes.join(" ") + "\" data-fr-quadrant=\"" + q + "\" data-fr-venue=\"" + esc(venue) + "\" " + EXPLAIN_ATTR + "=\"venue_" + esc(venue) + "\">"
        + "<div class=\"fr-venue-head\"><span class=\"fr-venue-title\">" + VENUE_ICON[venue] + " " + esc(venueName(venue))
        + (isMine ? " <em>" + t("你的场地", "your venue") + "</em>" : "") + "</span>"
        + "<span class=\"fr-venue-seats\">" + (seated || "—") + "</span></div>"
        + "<div class=\"fr-venue-res\" " + EXPLAIN_ATTR + "=\"quadrant_resource\" " + TIP_ATTR + "=\"quadrant_resource\">"
        + "<span class=\"fr-res-label\">" + RESOURCE_ICON[resource] + " " + esc(resourceName(resource)) + "</span>"
        + slotsHtml(q, resource, isMine) + "</div>"
        + venueBodyHtml(venue)
        + "</article>";
    }

    function boardHtml() {
      const q0 = myQuadrant();
      const order = [q0, (q0 + 1) % 4, (q0 + 2) % 4, (q0 + 3) % 4];
      const activeQ = activeTab == null ? q0 : activeTab;
      let html = "<div class=\"fr-tabs\" role=\"tablist\">";
      order.forEach((q, index) => {
        const venue = (view.venues || [])[q];
        const on = q === activeQ;
        html += "<button type=\"button\" role=\"tab\" class=\"fr-tab" + (on ? " is-active" : "") + "\" aria-selected=\"" + on + "\" data-fromage-tab=\"" + q + "\" " + EXPLAIN_ATTR + "=\"venue_tab\">"
          + VENUE_ICON[venue] + "<span>" + esc(venueShort(venue)) + "</span>" + (index === 0 ? "<em>" + t("当前", "now") + "</em>" : "") + "</button>";
      });
      html += "</div><div class=\"fr-venues\">";
      // Desktop grid order: top-left, top-right, bottom-left (yours), bottom-right.
      [[order[1], 0], [order[2], 1], [order[0], 2], [order[3], 3]].forEach((pair) => {
        html += venueCardHtml(pair[0], (view.venues || [])[pair[0]], pair[0] === q0, pair[1], pair[0] === activeQ);
      });
      return html + "</div>";
    }

    function playerBoardHtml() {
      const mine = me();
      if (!mine) return "";
      const board = (info.data.player_boards || {})[mine.board];
      if (!board) return "";
      const options = myOptions() || {};
      const unlockable = new Set(options.unlockable || []);
      let html = "<div class=\"fr-caption\"><span>" + t("你的玩家板", "Your player board") + " · " + esc(mine.board) + "</span>"
        + (milkMode !== null ? "<span class=\"fr-milk-on\">" + t("挤奶室：点一个高亮格", "Parlour: tap a highlighted space") + "</span>" : "") + "</div>";
      html += "<div class=\"fr-abilities\">";
      (board.abilities || []).forEach((ability, index) => {
        const unlocked = Boolean((mine.unlocked || [])[index]);
        const canUnlock = !unlocked && unlockable.has(index) && can("unlock");
        const barnReady = unlocked && ability.kind === "barn" && Boolean(options.barn_ready) && can("barn");
        const classes = ["fr-ability", unlocked ? "is-unlocked" : "is-locked"];
        if (canUnlock || barnReady) classes.push("is-legal");
        html += "<button type=\"button\" class=\"" + classes.join(" ") + "\""
          + (canUnlock ? " data-fromage-unlock=\"" + index + "\"" : "")
          + (barnReady ? " data-fromage-barn=\"" + index + "\"" : "")
          + (!canUnlock && !barnReady ? " disabled" : "")
          + " " + EXPLAIN_ATTR + "=\"ability_" + esc(ability.kind) + "\">"
          + "<span class=\"fr-ability-name\">" + esc(L(ability)) + "</span>"
          + "<span class=\"fr-ability-cost\">" + (unlocked ? "✓" : "🧱×" + ability.cost) + "</span>"
          + "<span class=\"fr-ability-text\">" + esc(abilityText(ability)) + "</span>"
          + "</button>";
      });
      html += "</div><div class=\"fr-parlours\">";
      (board.parlours || []).forEach((parlour, index) => {
        const used = Boolean((mine.parlours_used || [])[index]);
        const usable = !used && Boolean(((options.milk_spaces || {})[String(index)] || []).length) && can("milk");
        const classes = ["fr-parlour", used ? "is-used" : "is-open"];
        if (usable) classes.push("is-legal");
        if (milkMode === index) classes.push("is-selected");
        const requirement = TYPE_ICON[parlour.type] + " " + (parlour.age ? AGE_ICON[parlour.age] + " " + esc(ageName(parlour.age)) : t("任意熟成", "any age"));
        html += "<button type=\"button\" class=\"" + classes.join(" ") + "\""
          + (usable ? " data-fromage-parlour=\"" + index + "\"" : " disabled")
          + " " + EXPLAIN_ATTR + "=\"parlour\">"
          + "<span class=\"fr-parlour-cost\">🐄×" + parlour.livestock + "</span>"
          + "<span class=\"fr-parlour-req\">" + requirement + "</span>"
          + (used ? "<span class=\"fr-parlour-used\">" + t("已用", "used") + "</span>" : "")
          + "</button>";
      });
      return html + "</div>";
    }

    function ordersHtml() {
      const mine = me();
      const cards = (mine && mine.order_cards) || [];
      let html = "<div class=\"fr-caption\"><span>" + t("订单卡", "Order cards") + " · " + cards.length + "</span><span " + TIP_ATTR + "=\"res_orders\">📜 " + t("牌库", "deck") + " " + view.order_deck_count + "</span></div>";
      if (!cards.length) return html + "<p class=\"fr-muted\">" + t("手里没有订单卡。", "No order cards in hand.") + "</p>";
      html += "<div class=\"fr-order-list\">";
      cards.forEach((card) => {
        html += "<span class=\"fr-order\" " + EXPLAIN_ATTR + "=\"order_card\" " + TIP_ATTR + "=\"order_card\">"
          + TYPE_ICON[card.type] + " " + AGE_ICON[card.age] + " " + esc(typeName(card.type)) + " " + card.age + "</span>";
      });
      return html + "</div>";
    }

    function workerDots(player) {
      return (info.data.types || []).map((type) => {
        const worker = (player.workers || {})[type] || { available: true };
        return "<span class=\"fr-wdot" + (worker.available ? " is-free" : " is-busy") + "\">" + TYPE_ICON[type] + "</span>";
      }).join("");
    }

    function playersHtml() {
      const scores = view.scores || {};
      let html = "<div class=\"fr-caption\"><span>" + t("玩家", "Players") + "</span><span>" + t("总分", "Total") + "</span></div>";
      (view.players || []).forEach((player) => {
        const score = scores[player.player_id] || {};
        const state = view.phase === "action"
          ? (player.done ? t("已结束", "done") : t("行动中", "acting"))
          : (player.ready ? t("已确认", "ready") : t("未确认", "not ready"));
        html += "<div class=\"fr-player" + (player.player_id === view.you ? " is-me" : "") + "\">"
          + "<span class=\"fr-player-name\">" + markHtml(player.player_id) + " " + esc(player.name) + (player.is_bot ? " 🤖" : "") + "</span>"
          + "<span class=\"fr-player-score\">" + (score.total || 0) + "</span>"
          + "<span class=\"fr-player-sub\">" + VENUE_ICON[player.venue] + " " + esc(venueShort(player.venue)) + " · " + RESOURCE_ICON[player.resource]
          + " · 🧀 " + player.cheese_made + " · " + workerDots(player) + " · " + esc(state) + "</span>"
          + "</div>";
      });
      return html;
    }

    function actionText(entry) {
      if (!entry) return "";
      if (entry.kind === "retrieve") {
        return entry.workers && entry.workers.length ? t("取回工人 ", "workers back: ") + entry.workers.map((worker) => TYPE_ICON[worker] || worker).join("") : "";
      }
      if (entry.kind === "gather") {
        return t("收集 ", "gathered ") + RESOURCE_ICON[entry.resource] + "×" + entry.amount + " (" + entry.slot + t(" 号槽", " slot") + ")";
      }
      if (entry.kind === "cheese") {
        return t("做奶酪 ", "cheese ") + (VENUE_ICON[entry.venue] || "") + " " + TYPE_ICON[entry.type] + AGE_ICON[entry.age] + (entry.order ? " 📜" : "");
      }
      if (entry.kind === "milk") {
        return t("挤奶室 ", "parlour ") + (VENUE_ICON[entry.venue] || "") + " " + TYPE_ICON[entry.type] + AGE_ICON[entry.age];
      }
      if (entry.kind === "unlock") {
        const ability = info.abilityNames[entry.ability_id];
        return t("解锁 ", "unlocked ") + (ability ? L(ability) : entry.ability_id);
      }
      if (entry.kind === "barn") {
        return t("工人能力 ", "worker ability ") + RESOURCE_ICON[entry.resource] + "×" + entry.amount;
      }
      if (entry.kind === "game_end") return t("终局计分", "final scoring");
      return "";
    }

    function renderLog() {
      const node = byId("Log");
      if (!node) return;
      const entries = (view.log || []).slice(-40).reverse();
      node.innerHTML = entries.map((entry) => {
        const round = t("第 " + entry.round + " 轮", "R" + entry.round);
        const who = entry.player_id ? markHtml(entry.player_id) + " " + esc(playerName(entry.player_id)) + ": " : "";
        return "<li><span class=\"fr-log-round\">" + round + "</span> " + who + esc(actionText(entry)) + "</li>";
      }).join("") || "<li>" + t("还没有记录。", "No history yet.") + "</li>";
    }

    // ---- confirmation box --------------------------------------------------
    function workerPicker(types) {
      let html = "<div class=\"fr-choice-group\" " + EXPLAIN_ATTR + "=\"choice_worker\"><span class=\"fr-choice-label\">" + t("选择工人", "Choose a worker") + "</span><div class=\"fr-pick-row\">";
      (types || []).forEach((type) => {
        const on = selection.worker === type;
        html += "<button type=\"button\" class=\"fr-pick" + (on ? " is-on" : "") + "\" aria-pressed=\"" + on + "\" data-fr-worker=\"" + esc(type) + "\">"
          + TYPE_ICON[type] + " " + esc(typeName(type)) + "</button>";
      });
      return html + "</div></div>";
    }

    function resourcePicker(label, chosen) {
      let html = "<div class=\"fr-choice-group\" " + EXPLAIN_ATTR + "=\"choice_bonus\"><span class=\"fr-choice-label\">" + esc(label) + "</span><div class=\"fr-pick-row\">";
      ["structure", "livestock", "fruit", "orders"].forEach((kind) => {
        const on = chosen.indexOf(kind) >= 0;
        html += "<button type=\"button\" class=\"fr-pick" + (on ? " is-on" : "") + "\" aria-pressed=\"" + on + "\" data-fr-bonus=\"" + kind + "\">"
          + RESOURCE_ICON[kind] + " " + esc(resourceName(kind)) + "</button>";
      });
      return html + "</div></div>";
    }

    function discardPicker(held) {
      let html = "<div class=\"fr-choice-group\" " + EXPLAIN_ATTR + "=\"choice_discard\"><span class=\"fr-choice-label\">" + t("弃掉", "Discard") + "</span><div class=\"fr-pick-row\">";
      held.forEach((kind) => {
        const on = selection.discard === kind;
        html += "<button type=\"button\" class=\"fr-pick" + (on ? " is-on" : "") + "\" aria-pressed=\"" + on + "\" data-fr-discard=\"" + kind + "\">"
          + discardIcon(kind) + " " + esc(discardName(kind)) + "</button>";
      });
      return html + "</div></div>";
    }

    function choiceHtml() {
      const mine = me();
      const options = (mine && mine.options) || {};
      let title = "";
      let body = "";
      if (selection.kind === "gather") {
        const resource = mine ? mine.resource : "";
        title = t("收集资源 · " + selection.slot + " 号槽", "Gather resources · slot " + selection.slot);
        body = "<p class=\"fr-choice-info\">" + RESOURCE_ICON[resource] + " " + esc(resourceName(resource)) + " ×" + selection.slot + " · "
          + t("工人 " + selection.slot + " 轮后回来", "worker back in " + selection.slot + (selection.slot === 1 ? " round" : " rounds")) + "</p>"
          + workerPicker(options.available_workers || []);
      } else if (selection.kind === "cheese") {
        const space = info.spaces[selection.space];
        const venue = mine ? mine.venue : "";
        title = selection.via === "milk" ? t("挤奶室放奶酪", "Parlour cheese") : t("做奶酪", "Make cheese");
        body = "<p class=\"fr-choice-info\">" + VENUE_ICON[venue] + " " + esc(venueName(venue)) + " · " + spaceLabel(space) + "</p>";
        if (selection.via === "milk") {
          const parlour = ((((info.data.player_boards || {})[mine.board] || {}).parlours) || [])[selection.parlour];
          if (parlour) body += "<p class=\"fr-choice-note\">🐄×" + parlour.livestock + " · " + t("不用工人", "no worker needed") + "</p>";
        } else if (space) {
          body += "<p class=\"fr-choice-note\">" + t("派出 ", "Sends the ") + TYPE_ICON[space.type] + " " + esc(typeName(space.type))
            + t(" 工人，" + space.age + " 轮后回来", " worker, away for " + space.age + (space.age === 1 ? " round" : " rounds")) + "</p>";
        }
        const matches = (options.matching_orders || {})[selection.space] || [];
        if (matches.length) {
          body += "<div class=\"fr-choice-group\" " + EXPLAIN_ATTR + "=\"choice_order\"><span class=\"fr-choice-label\">" + t("完成订单（可选）", "Complete an order (optional)") + "</span><div class=\"fr-pick-row\">";
          matches.forEach((id) => {
            const card = (mine.order_cards || []).find((item) => item.id === id);
            if (!card) return;
            const on = selection.order === id;
            body += "<button type=\"button\" class=\"fr-pick" + (on ? " is-on" : "") + "\" aria-pressed=\"" + on + "\" data-fr-order=\"" + esc(id) + "\">"
              + TYPE_ICON[card.type] + " " + AGE_ICON[card.age] + " " + esc(typeName(card.type)) + " " + card.age + "</button>";
          });
          body += "</div></div>";
        }
        const bonus = shelfKind(space);
        if (bonus && bonus.kind === "points") {
          body += "<p class=\"fr-choice-note\">" + t("货架奖励：终局每块 " + bonus.points + " 分", "Shelf bonus: " + bonus.points + " points per cheese at the end") + "</p>";
        } else if (bonus && (bonus.kind === "two_resources" || bonus.kind === "one_resource")) {
          const need = bonus.kind === "two_resources" ? 2 : 1;
          body += resourcePicker(t("货架奖励：选 " + need + " 种资源", "Shelf bonus: pick " + need + (need === 1 ? " resource" : " different resources")), selection.bonus);
        } else if (bonus && bonus.kind === "discard_resource") {
          body += "<div class=\"fr-choice-group\"><button type=\"button\" class=\"fr-pick" + (selection.useDiscard ? " is-on" : "") + "\" aria-pressed=\"" + selection.useDiscard + "\" data-fr-use-discard=\"1\">"
            + t("使用货架奖励：弃 1 换 1", "Use shelf bonus: discard 1, gain 1") + "</button></div>";
          if (selection.useDiscard) body += discardPicker(discardOptions(mine)) + resourcePicker(t("换成", "Gain"), selection.bonus);
        }
      } else if (selection.kind === "unlock") {
        const ability = ((((info.data.player_boards || {})[mine.board] || {}).abilities) || [])[selection.ability];
        title = t("解锁建筑能力", "Unlock ability");
        body = "<p class=\"fr-choice-info\"><b>" + esc(L(ability)) + "</b> · 🧱×" + ability.cost + "</p><p class=\"fr-choice-note\">" + esc(abilityText(ability)) + "</p>";
      } else if (selection.kind === "barn") {
        const ability = ((((info.data.player_boards || {})[mine.board] || {}).abilities) || [])[selection.ability];
        title = L(ability);
        body = "<p class=\"fr-choice-info\">" + RESOURCE_ICON[ability.resource] + " +1 " + esc(resourceName(ability.resource)) + " · " + t("工人下一轮回来", "worker back next round") + "</p>"
          + workerPicker(options.available_workers || []);
      }
      const ready = selectionReady();
      return "<h4>" + esc(title) + "</h4>" + body
        + "<div class=\"fr-choice-buttons\">"
        + "<button type=\"button\" class=\"fr-btn\" data-fr-cancel=\"1\" " + EXPLAIN_ATTR + "=\"choice_cancel\">" + t("取消", "Cancel") + "</button>"
        + "<button type=\"button\" class=\"fr-btn fr-btn-primary\" data-fr-confirm=\"1\" " + EXPLAIN_ATTR + "=\"choice_confirm\"" + (ready ? "" : " disabled") + ">" + t("确认", "Confirm") + "</button>"
        + "</div>";
    }

    function renderChoice() {
      const node = byId("Choice");
      const main = byId("Main");
      if (!node || !main) return;
      if (!selection || !view) {
        node.classList.add("hidden");
        node.innerHTML = "";
        if (node.parentElement !== main) main.appendChild(node);
        return;
      }
      // The mask is fixed to the viewport, so it must not sit inside the
      // panel's size container while it is open.
      if (node.parentElement !== document.body) document.body.appendChild(node);
      node.classList.remove("hidden");
      node.innerHTML = "<div class=\"fr-choice-card\" role=\"document\">" + choiceHtml() + "</div>";
    }

    // ---- review dialog -----------------------------------------------------
    const num = (value) => "<td class=\"fr-num\">" + (value || 0) + "</td>";

    function recapHtml() {
      const summary = view.summary;
      if (!summary) return "";
      let html = "";
      (view.players || []).forEach((player) => {
        const entries = (summary.players || {})[player.player_id] || [];
        const lines = entries.map(actionText).filter(Boolean);
        html += "<div class=\"fr-recap-row" + (player.player_id === view.you ? " is-me" : "") + "\">"
          + "<strong>" + markHtml(player.player_id) + " " + esc(player.name) + "</strong>"
          + "<span class=\"fr-recap-detail\">" + (lines.length ? esc(lines.join(" · ")) : t("本轮没有行动", "no action this round")) + "</span></div>";
      });
      if (summary.end_triggered) {
        html += "<p class=\"fr-note\">" + t("有人放下了第 15 个奶酪标记，本轮结束后进行终局计分。", "Someone placed their 15th cheese token. Final scoring follows this round.") + "</p>";
      }
      return html;
    }

    function detailHtml(player, score) {
      const parts = [];
      if (score.festival_groups && score.festival_groups.length) parts.push(t("节日广场群组 ", "Festival groups ") + score.festival_groups.join("/"));
      parts.push(t("货架 ", "Shelves ") + (score.fromagerie_shelves || 0) + (score.fromagerie_bonus ? " (+" + score.fromagerie_bonus + ")" : ""));
      parts.push(t("搭配 ", "Pairings ") + (score.bistro_pairings || 0));
      parts.push(t("订单 ", "Orders ") + (player.orders_done || 0));
      parts.push(t("水果 ", "Fruit ") + (player.fruit_used_cheese || 0) + "×" + (player.fruit_used_jam || 0));
      parts.push(t("剩余资源 ", "Unused ") + (score.unused_total || 0));
      return "<p class=\"fr-note\">" + markHtml(player.player_id) + " <b>" + esc(player.name) + "</b>: " + esc(parts.join(" · ")) + "</p>";
    }

    function finalHtml() {
      const winners = view.winners || [];
      const scores = view.scores || {};
      const sorted = (view.players || []).slice().sort((first, second) => {
        const a = (scores[first.player_id] || {}).total || 0;
        const b = (scores[second.player_id] || {}).total || 0;
        return (b - a) || ((second.cheese_made || 0) - (first.cheese_made || 0));
      });
      let html = "";
      if (winners.length) html += "<p class=\"fr-winner\">🏆 " + esc(winners.map(playerName).join(", ")) + "</p>";
      let rows = "";
      sorted.forEach((player) => {
        const score = scores[player.player_id] || {};
        rows += "<tr class=\"" + (player.player_id === view.you ? "is-me" : "") + "\"><th>" + markHtml(player.player_id) + " " + esc(player.name)
          + (winners.indexOf(player.player_id) >= 0 ? " 🏆" : "") + "</th>"
          + num(score.festival) + num(score.fromagerie) + num(score.bistro) + num(score.villes)
          + num(score.orders) + num(score.fruit) + num(score.ability) + num(score.unused)
          + "<td class=\"fr-num\"><b>" + (score.total || 0) + "</b></td></tr>";
      });
      html += "<table class=\"fr-table\"><thead><tr><th>" + t("玩家", "Player") + "</th>"
        + "<th class=\"fr-num\">🎪</th><th class=\"fr-num\">🏪</th><th class=\"fr-num\">🍽️</th><th class=\"fr-num\">🏘️</th>"
        + "<th class=\"fr-num\">📜</th><th class=\"fr-num\">🍎</th><th class=\"fr-num\">🏅</th><th class=\"fr-num\">📦</th>"
        + "<th class=\"fr-num\">" + t("总分", "Total") + "</th></tr></thead><tbody>" + rows + "</tbody></table>";
      sorted.forEach((player) => { html += detailHtml(player, scores[player.player_id] || {}); });
      return html;
    }

    function reviewContent() {
      const players = view.players || [];
      const readyCount = players.filter((player) => player.ready).length;
      let title = "";
      let body = "";
      let buttons = "";
      if (view.phase === "round_end") {
        title = t("第 " + view.round + " 轮小结", "Round " + view.round + " recap");
        body = recapHtml();
        if (can("next_round")) {
          buttons = "<button type=\"button\" class=\"fr-btn fr-btn-primary\" data-fromage-next=\"1\" " + EXPLAIN_ATTR + "=\"next_round\">" + t("下一轮", "Next Round") + "</button>";
        }
      } else {
        title = t("终局得分", "Final results");
        body = finalHtml();
        if (view.phase === "final_review" && can("confirm_end")) {
          buttons = "<button type=\"button\" class=\"fr-btn fr-btn-primary\" data-fromage-confirm=\"1\" " + EXPLAIN_ATTR + "=\"confirm_end\">" + t("确认结果", "Confirm results") + "</button>";
        } else if (view.game_over) {
          buttons = "<button type=\"button\" class=\"fr-btn fr-btn-primary\" data-fromage-again=\"1\" " + EXPLAIN_ATTR + "=\"play_again\">" + t("再来一局", "Play Again") + "</button>";
        }
      }
      return {
        title: title,
        body: body,
        progress: t("已确认 " + readyCount + "/" + players.length, readyCount + "/" + players.length + " confirmed"),
        buttons: buttons
      };
    }

    function renderReview(force) {
      const dialog = byId("Review");
      if (!dialog) return;
      if (!view || REVIEW_PHASES.indexOf(view.phase) < 0) {
        if (dialog.open) dialog.close();
        dialog.replaceChildren();
        reviewSignature = null;
        return;
      }
      const signature = [view.phase, view.step, (view.ready || []).length, view.game_over, lang()].join(":");
      if (!force && signature === reviewSignature) return;
      reviewSignature = signature;
      const content = reviewContent();
      dialog.innerHTML = "<div class=\"fr-review-head\"><h3>" + esc(content.title) + "</h3><button type=\"button\" class=\"fr-btn\" data-fromage-close-review=\"1\" "
        + EXPLAIN_ATTR + "=\"close_review\">Close</button></div><div class=\"fr-review-body\">" + content.body + "</div>"
        + "<div class=\"fr-review-foot\"><span class=\"fr-muted\">" + esc(content.progress) + "</span><div class=\"fr-choice-buttons\">" + content.buttons + "</div></div>";
    }

    function openReview() {
      const dialog = byId("Review");
      if (!dialog || !view || REVIEW_PHASES.indexOf(view.phase) < 0) return;
      renderReview(true);
      if (!dialog.open) dialog.showModal();
    }

    function updateTurnCue() {
      const needs = Boolean(view && !inFlight && !view.game_over && (view.legal_actions || []).length);
      const controls = document.getElementById("roomControlsPanel");
      if (controls) controls.classList.toggle("fromage-turn", needs);
    }

    function render() {
      if (!view) return;
      syncInfo();
      const main = byId("Main");
      const choice = byId("Choice");
      // Park the confirmation box outside the sections that get re-rendered.
      if (choice && main && choice.parentElement !== main) main.appendChild(choice);
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      renderStatus();
      byId("TraySection").innerHTML = trayHtml();
      byId("BoardSection").innerHTML = boardHtml();
      byId("PlayerBoard").innerHTML = playerBoardHtml();
      byId("OrdersSection").innerHTML = ordersHtml();
      byId("PlayersSection").innerHTML = playersHtml();
      renderLog();
      renderReview(false);
      renderChoice();
      updateTurnCue();
      hintWidget.refresh();
      if (explain.refresh) explain.refresh();
    }

    // ---- state plumbing ----------------------------------------------------
    function ownSignature(incoming) {
      const mine = (incoming.players || []).find((player) => player.player_id === incoming.you) || null;
      return JSON.stringify({
        phase: incoming.phase,
        round: incoming.round,
        you: incoming.you,
        legal: incoming.legal_actions || [],
        done: mine ? mine.done : null,
        options: mine ? mine.options : null
      });
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const incoming = data.view;
      const roomChanged = activeRoom !== data.room_id;
      const viewerChanged = Boolean(view && view.you !== incoming.you);
      const own = ownSignature(incoming);
      if (roomChanged || viewerChanged || own !== lastOwnSignature) {
        selection = null;
        milkMode = null;
      }
      lastOwnSignature = own;
      if (roomChanged || viewerChanged) hintWidget.close();
      activeRoom = data.room_id;
      view = incoming;
      inFlight = false;
      flashText = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTip();
      const phaseChanged = roomChanged || viewerChanged || lastPhase !== incoming.phase;
      const roundChanged = roomChanged || lastRound !== incoming.round;
      lastPhase = incoming.phase;
      lastRound = incoming.round;
      if (roundChanged || activeTab == null) {
        syncInfo();
        activeTab = myQuadrant();
      }
      render();
      if (phaseChanged && REVIEW_PHASES.indexOf(incoming.phase) >= 0) openReview();
    }

    function reset() {
      hintWidget.close();
      help.close();
      explain.exit();
      hideTip();
      const dialog = byId("Review");
      if (dialog && dialog.open) dialog.close();
      view = null;
      activeRoom = null;
      inFlight = false;
      flashText = null;
      selection = null;
      milkMode = null;
      activeTab = null;
      lastPhase = null;
      lastRound = null;
      lastOwnSignature = null;
      reviewSignature = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      const controls = document.getElementById("roomControlsPanel");
      if (controls) controls.classList.remove("fromage-turn");
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
      ["TraySection", "BoardSection", "PlayerBoard", "OrdersSection", "PlayersSection", "Log"].forEach((suffix) => {
        const node = byId(suffix);
        if (node) node.replaceChildren();
      });
      const choice = byId("Choice");
      if (choice) {
        choice.classList.add("hidden");
        choice.innerHTML = "";
        const main = byId("Main");
        if (main && choice.parentElement !== main) main.appendChild(choice);
      }
    }

    function syncConfig(room) {
      if (!room || room.room_id === configRoom) return;
      configRoom = room.room_id;
      const config = room.game_config || {};
      const input = document.getElementById("fromageSeedInput");
      if (input) input.value = config.seed == null ? "" : String(config.seed);
    }

    function updateConfigUI() {
      const box = document.getElementById("fromageConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || (activeRoom && activeRoom !== room.room_id)) reset();
      if (room && room.game_type === GAME_ID) syncConfig(room);
      updateConfigUI();
    }

    // ---- events ------------------------------------------------------------
    const reviewDialog = byId("Review");
    if (reviewDialog) {
      reviewDialog.addEventListener("click", (event) => {
        if (event.target === reviewDialog || event.target.closest("[data-fromage-close-review]")) {
          reviewDialog.close();
          return;
        }
        if (event.target.closest("[data-fromage-next]")) send({ type: "next_round" });
        else if (event.target.closest("[data-fromage-confirm]")) send({ type: "confirm_end" });
        else if (event.target.closest("[data-fromage-again]")) playAgain();
      });
    }

    byId("ResultsBtn")?.addEventListener("click", openReview);
    byId("HintBtn")?.addEventListener("click", () => hintWidget.open());
    byId("HelpBtn")?.addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn")?.addEventListener("click", () => { hintWidget.close(); hideTip(); explain.toggle(); });

    const choiceNode = byId("Choice");
    const onPointerDown = (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === "touch" };
      suppressClick = false;
    };
    panel.addEventListener("pointerdown", onPointerDown);
    if (choiceNode) choiceNode.addEventListener("pointerdown", onPointerDown);

    function handleSelectionClick(event) {
      const target = event.target;
      if (target === choiceNode) { cancelSelection(); return; }
      const pick = (selector) => (target.closest ? target.closest(selector) : null);
      const worker = pick("[data-fr-worker]");
      if (worker) { selection.worker = worker.dataset.frWorker; renderChoice(); return; }
      const bonus = pick("[data-fr-bonus]");
      if (bonus) { toggleBonus(bonus.dataset.frBonus); renderChoice(); return; }
      const discard = pick("[data-fr-discard]");
      if (discard) { selection.discard = discard.dataset.frDiscard; renderChoice(); return; }
      const order = pick("[data-fr-order]");
      if (order) {
        const id = order.dataset.frOrder;
        selection.order = selection.order === id ? null : id;
        renderChoice();
        return;
      }
      if (pick("[data-fr-use-discard]")) {
        selection.useDiscard = !selection.useDiscard;
        if (!selection.useDiscard) { selection.discard = null; selection.bonus = []; }
        renderChoice();
        return;
      }
      if (pick("[data-fr-cancel]")) { cancelSelection(); return; }
      if (pick("[data-fr-confirm]")) { confirmSelection(); return; }
      if (!pick(".fr-choice-card")) cancelSelection();
    }
    if (choiceNode) {
      choiceNode.addEventListener("click", (event) => {
        if (!selection) return;
        if (suppressClick) {
          suppressClick = false;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        handleSelectionClick(event);
      });
    }
    document.addEventListener("pointermove", (event) => {
      if (gesture && gesture.id === event.pointerId
        && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved) {
        const node = event.target.closest ? event.target.closest("[" + TIP_ATTR + "]") : null;
        if (node && panel.contains(node) && !isInteractive(event.target)) showTip(node);
        else if (isInteractive(event.target)) hideTip();
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture && gesture.moved); gesture = null; }, true);

    panel.addEventListener("click", (event) => {
      if (event.target.closest && event.target.closest("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const target = event.target;
      const pick = (selector) => (target.closest ? target.closest(selector) : null);
      if (selection) {
        handleSelectionClick(event);
        return;
      }
      const slot = pick("[data-fromage-slot]");
      if (slot) { selectSlot(Number(slot.dataset.fromageSlot)); return; }
      const space = pick("[data-fromage-space]");
      if (space) {
        selectSpace(space.dataset.fromageSpace, milkMode !== null ? "milk" : "worker", milkMode);
        return;
      }
      const unlock = pick("[data-fromage-unlock]");
      if (unlock) { selectUnlock(Number(unlock.dataset.fromageUnlock)); return; }
      const barn = pick("[data-fromage-barn]");
      if (barn) { selectBarn(Number(barn.dataset.fromageBarn)); return; }
      const parlour = pick("[data-fromage-parlour]");
      if (parlour) { toggleMilkMode(Number(parlour.dataset.fromageParlour)); return; }
      if (pick("[data-fromage-end]")) { send({ type: "end_turn" }); return; }
      if (pick("[data-fromage-resume]")) { send({ type: "resume_turn" }); return; }
      const tab = pick("[data-fromage-tab]");
      if (tab) { activeTab = Number(tab.dataset.fromageTab); render(); return; }
      // Tapping empty space leaves a parlour selection or a milk mode.
      if (milkMode !== null && !pick("#fromagePlayerBoard") && !pick("#fromageBoardSection")) {
        milkMode = null;
        render();
      }
    }, true);

    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const node = event.target.closest ? event.target.closest("[data-fromage-space], [data-fromage-tab]") : null;
      if (!node || event.target.closest("button")) return;
      event.preventDefault();
      node.click();
    });

    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest ? event.target.closest("[" + TIP_ATTR + "]") : null;
      if (node && panel.contains(node) && !isInteractive(event.target)) showTip(node);
      else if (isInteractive(event.target)) hideTip();
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest ? event.target.closest("[" + TIP_ATTR + "]") : null;
      if (node && panel.contains(node) && !isInteractive(event.target)) showTip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen() || help.isOpen() || (reviewDialog && reviewDialog.open)) return;
      hideTip();
      if (selection) cancelSelection();
      else if (milkMode !== null) { milkMode = null; render(); }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);

    if (sock) {
      sock.on("room:state", syncRoom);
      sock.on("system:error", (payload) => {
        if (!inFlight) return;
        inFlight = false;
        clearTimeout(requestTimer);
        const message = payload && typeof payload === "object" ? payload.message : payload;
        if (message) flash(String(message));
        if (view) render();
      });
    }

    window.renderFromageGameState = renderState;
    window.showFromageHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      const shell = panel.closest(".game-panel");
      if (shell) shell.classList.toggle("fr-active", Boolean(visible));
      if (!visible) reset();
      updateConfigUI();
    };
    window.getFromageConfig = () => {
      const input = document.getElementById("fromageSeedInput");
      const config = {};
      const seed = input ? parseInt(input.value, 10) : NaN;
      if (Number.isFinite(seed)) config.seed = seed;
      return config;
    };
    window.updateFromageConfigUI = updateConfigUI;
    window.fromageDebug = {
      snapshot: () => ({
        phase: view ? view.phase : null,
        round: view ? view.round : null,
        you: view ? view.you : null,
        legal: view ? (view.legal_actions || []) : [],
        selection: selection ? { kind: selection.kind, space: selection.space, slot: selection.slot } : null,
        milkMode: milkMode,
        activeTab: activeTab,
        inFlight: inFlight,
        reviewOpen: Boolean(reviewDialog && reviewDialog.open),
        gameOver: Boolean(view && view.game_over),
        winners: view ? (view.winners || []) : []
      }),
      selectSlot: selectSlot,
      selectSpace: selectSpace,
      selectUnlock: selectUnlock,
      selectBarn: selectBarn,
      toggleMilkMode: toggleMilkMode,
      confirmSelection: confirmSelection,
      cancelSelection: cancelSelection,
      openReview: openReview
    };

    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && lastGameStatePayload
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    updateConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
