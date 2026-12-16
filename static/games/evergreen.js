(function () {
  "use strict";

  const GAME_ID = "evergreen";
  const EXPLAIN_ATTR = "data-ev-explain";
  const MARKERS = ["●", "◆", "▲", "■", "★"];
  const MARKER_COLORS = ["#2f6fd0", "#c2410c", "#2f9e5b", "#8b4fc9", "#b45309"];
  const SHADOW = { small: 1, big: 2 };
  const LIGHT = { small: 1, big: 2 };
  const GROW_FROM = { sprout: "small", small: "big" };
  const SUN_ARROW = { N: "↓", E: "←", S: "↑", W: "→" };
  const POWER_PIECE = { sprout: "sprout", bush: "bush", small: "small", big: "big" };
  const REVIEW_PHASES = ["round_end", "final_review", "game_over"];

  const EVERGREEN_HELP = {
    gameId: GAME_ID,
    title: { zh: "苍翠之星", en: "Evergreen" },
    basic: {
      win: {
        zh: "14 轮结束后总分最高的人获胜。分数来自每个季末的光照和最大森林，再加上终局时每棵大树(🌲)按所在群系肥力换来的分。",
        en: "After 14 rounds the highest total wins. Points come from Light and your biggest Forest at the end of each season, plus fertility points for every Big Tree(🌲) at the end of the game."
      },
      turn: {
        zh: "每轮先从公共牌池轮抽一张群系卡，再用它做一个行动（发芽或生长），并用掉卡上的能力。",
        en: "Each round you draft one Biome card from the shared pool, take one Action with it (plant or grow), and use the Power printed on that card."
      },
      key: {
        zh: "树要晒到太阳才得分，但太阳每季转 90 度，而且树自己会挡光。把大树(🌲)种在肥力高的群系里，终局才值钱。",
        en: "Trees only score when sunlight reaches them, the sun turns 90 degrees every season, and trees shade each other. Big Trees(🌲) are worth the most in biomes with high fertility."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "一局怎么进行", en: "How a game runs" },
        html: {
          zh: "<h3>四个季节</h3><p>一局共 14 轮，分成春 5 轮、夏 4 轮、秋 3 轮、冬 2 轮。每一轮都有三步：轮抽、行动与能力、轮末小结。</p><h3>同时行动</h3><p>只有轮抽是按先手顺序轮流进行的。轮抽结束后所有人同时做行动和能力，等所有人都做完才一起进入下一轮。</p><h3>季末</h3><p>每季最后一轮结束后先结算光照和最大森林，再把手里的群系卡全部弃掉，并把太阳顺时针转到下一个方位。</p>",
          en: "<h3>Four seasons</h3><p>A game lasts 14 rounds: 5 in Spring, 4 in Summer, 3 in Autumn and 2 in Winter. Every round has three steps: the draft, actions and powers, and a recap.</p><h3>Simultaneous play</h3><p>Only the draft goes in turn order. Once every card is taken, all players take their action and power at the same time, and the next round starts when everyone has finished.</p><h3>End of season</h3><p>After the last round of a season you score Light and your biggest Forest, discard every Biome card you collected, and move the sun one step clockwise.</p>"
        }
      },
      {
        id: "draft",
        label: { zh: "轮抽与肥力", en: "Drafting and fertility" },
        html: {
          zh: "<h3>牌池与先手标记</h3><p>每轮翻出「人数 + 1」张群系卡。先手第一个拿牌，然后把先手标记(⭐)放到最左边剩下的那张卡上。拿到带标记那张卡的人成为下一轮先手。如果没人拿，标记回到本轮先手手里。</p><h3>群系卡上有什么</h3><p>卡面中间的图标是群系，它决定你这轮的行动能落在星球的哪一片区域。右下角是能力。百搭(🌈)卡的行动可以落在任意群系。左上角的肥力(🌸)或干旱(💀)只在没人拿这张卡时生效。</p><h3>剩下的一张</h3><ul><li>肥力(🌸)：放进对应群系的肥力区，那个群系的肥力增加图标上的数字。</li><li>干旱(💀)：把对应群系肥力区最上面一张翻面作废，再把干旱卡压上去。</li><li>没有图标：直接进弃牌堆。</li></ul>",
          en: "<h3>The pool and the first-player token</h3><p>Each round reveals one more card than there are players. The first player drafts first and then puts the first-player token(⭐) on the leftmost remaining card. Whoever takes that card goes first next round. If nobody takes it, the token returns to the current first player.</p><h3>What is on a Biome card</h3><p>The icon in the middle is the biome, which decides where your action may land on your planet. The bottom right shows the power. A Wild(🌈) card lets your action land anywhere. The fertility(🌸) or aridity(💀) at the top left only matters when nobody takes the card.</p><h3>The leftover card</h3><ul><li>Fertility(🌸): it goes to that biome's fertility stack and raises its fertility by the number shown.</li><li>Aridity(💀): flip the top card of that biome's fertility stack face down, then place the aridity card on top.</li><li>No icon: the card goes to the discard pile.</li></ul>"
        }
      },
      {
        id: "actions",
        label: { zh: "行动与能力", en: "Actions and powers" },
        html: {
          zh: "<h3>四个行动</h3><p>每轮必须做一个行动，作用范围是你这张卡的群系。</p><table><thead><tr><th>行动</th><th>效果</th></tr></thead><tbody><tr><th>A</th><td>最多 3 次发芽</td></tr><tr><th>B</th><td>最多 2 次生长，必须是不同格</td></tr><tr><th>C</th><td>1 次发芽加 1 次生长，必须是不同格</td></tr><tr><th>D</th><td>忽略群系限制，任意 1 格发芽或生长</td></tr></tbody></table><p>发芽是把幼苗(🌱)放到空格。生长是把幼苗(🌱)换成小树(🌳)，或者把小树(🌳)换成大树(🌲)。</p><h3>六种能力</h3><p>能力可以落在任意群系。每次使用前先把自己的能力轨升一级，再按升级后的数字使用 1 到那么多次。</p><table><thead><tr><th>能力</th><th>效果</th><th>三级数值</th></tr></thead><tbody><tr><th>发芽(🌱)</th><td>在空格放幼苗</td><td>2 / 3 / 4</td></tr><tr><th>长成小树(🌳)</th><td>把幼苗长成小树</td><td>1 / 2 / 3</td></tr><tr><th>长成大树(🌲)</th><td>把小树长成大树</td><td>1 / 1 / 2</td></tr><tr><th>种灌木(🌿)</th><td>在空格放灌木</td><td>1 / 1 / 2</td></tr><tr><th>放湖泊(💧)</th><td>在空格放湖泊，再让紧邻的最多 2 格各生长 1 次</td><td>1 / 1 / 2</td></tr><tr><th>萌芽(🌼)</th><td>直接得到萌芽轨上的分数</td><td>1 / 2 / 4</td></tr></tbody></table><h3>顺序规则</h3><p>能力可以放在行动之前或之后，但必须整组用完，不能拆开。能力可以作用在行动刚放过的同一格。</p><h3>落子示意</h3><p>先点行动或能力按钮，再点星球上的格子，最后点 Confirm。</p><figure class='ev-help-figure'><img src='/static/assets/evergreen/action.png?v=3' alt='选择格子时的界面' loading='lazy'></figure><ol class='ev-help-legend'><li><b>选中的按钮</b>：高亮的那个是你正在用的行动或能力。</li><li><b>可点的格子</b>：带虚线框，点一下选中。</li><li><b>已选的格子</b>：显示半透明的棋子预览。</li><li><b>Confirm</b>：确认落子。旁边的 Cancel 放弃这次选择。</li></ol><p>点错格子可以再点一次取消。点星球和按钮以外的空白处，或者按 Esc，也可以退出这次选择。</p>",
          en: "<h3>The four actions</h3><p>You must take one action each round, and it applies to the biome on your card.</p><table><thead><tr><th>Action</th><th>Effect</th></tr></thead><tbody><tr><th>A</th><td>Up to 3 Sprouts</td></tr><tr><th>B</th><td>Up to 2 Growths on different spaces</td></tr><tr><th>C</th><td>1 Sprout and 1 Growth on different spaces</td></tr><tr><th>D</th><td>Ignore the biome and plant or grow on any 1 space</td></tr></tbody></table><p>Planting puts a Sprout(🌱) on an empty space. Growth turns a Sprout(🌱) into a Small Tree(🌳), or a Small Tree(🌳) into a Big Tree(🌲).</p><h3>The six powers</h3><p>Powers may be used anywhere on your planet. Each use first moves that power's track up one step, then applies the effect between 1 and the new value of times.</p><table><thead><tr><th>Power</th><th>Effect</th><th>Three levels</th></tr></thead><tbody><tr><th>Plant Sprout(🌱)</th><td>Place a Sprout on an empty space</td><td>2 / 3 / 4</td></tr><tr><th>Small Tree Growth(🌳)</th><td>Grow a Sprout into a Small Tree</td><td>1 / 2 / 3</td></tr><tr><th>Big Tree Growth(🌲)</th><td>Grow a Small Tree into a Big Tree</td><td>1 / 1 / 2</td></tr><tr><th>Plant Bush(🌿)</th><td>Place a Bush on an empty space</td><td>1 / 1 / 2</td></tr><tr><th>Place Lake(💧)</th><td>Place a Lake on an empty space and grow up to 2 adjacent spaces</td><td>1 / 1 / 2</td></tr><tr><th>Bud(🌼)</th><td>Gain the points shown on the Bud track</td><td>1 / 2 / 4</td></tr></tbody></table><h3>Order</h3><p>You may use your power before or after your action, but all of its effects must be used together. A power may target the same space your action just used.</p><h3>Placing pieces</h3><p>Pick an action or power button, tap spaces on your planet, then press Confirm.</p><figure class='ev-help-figure'><img src='/static/assets/evergreen/action.png?v=3' alt='The screen while choosing spaces' loading='lazy'></figure><ol class='ev-help-legend'><li><b>The selected button</b>: the highlighted one is the action or power you are using.</li><li><b>Legal spaces</b>: they have a dashed frame, and a tap chooses one.</li><li><b>Chosen spaces</b>: they show a pale preview piece.</li><li><b>Confirm</b>: places the pieces, while Cancel leaves the selection.</li></ol><p>Tap a chosen space again to remove it. Tap empty space outside the planet and buttons, or press Esc, to leave the selection.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<h3>棋子一览</h3><table><thead><tr><th>棋子</th><th>采光</th><th>影子</th><th>算森林</th><th>终局</th></tr></thead><tbody><tr><th>幼苗(🌱)</th><td>0</td><td>无</td><td>否</td><td>无</td></tr><tr><th>小树(🌳)</th><td>1</td><td>1 格</td><td>是</td><td>无</td></tr><tr><th>大树(🌲)</th><td>2</td><td>2 格</td><td>是</td><td>群系肥力分</td></tr><tr><th>灌木(🌿)</th><td>0</td><td>无</td><td>是</td><td>无</td></tr><tr><th>湖泊(💧)</th><td>0</td><td>无</td><td>否</td><td>无</td></tr></tbody></table><h3>光照</h3><p>季末按太阳方位逐行或逐列结算。阳光从太阳所在的一侧照过来，每棵树都朝背对太阳的方向投下影子，影子长度要算上裂隙。被同高度或更高的树遮住的树不采光。</p><h3>最大森林</h3><p>把上下左右相邻的小树(🌳)、大树(🌲)和灌木(🌿)连成一片，最大的一片每格 1 分。</p><h3>终局肥力</h3><p>冬季结算之后，每个群系的肥力(🌸)乘以你在那个群系里的大树(🌲)数量，就是终局加分。平手时按最后一轮的先后顺序决定，靠近先手的一方获胜。</p>",
          en: "<h3>Pieces at a glance</h3><table><thead><tr><th>Piece</th><th>Light</th><th>Shadow</th><th>In a Forest</th><th>End game</th></tr></thead><tbody><tr><th>Sprout(🌱)</th><td>0</td><td>none</td><td>no</td><td>none</td></tr><tr><th>Small Tree(🌳)</th><td>1</td><td>1 space</td><td>yes</td><td>none</td></tr><tr><th>Big Tree(🌲)</th><td>2</td><td>2 spaces</td><td>yes</td><td>biome fertility</td></tr><tr><th>Bush(🌿)</th><td>0</td><td>none</td><td>yes</td><td>none</td></tr><tr><th>Lake(💧)</th><td>0</td><td>none</td><td>no</td><td>none</td></tr></tbody></table><h3>Light</h3><p>At the end of a season, score one row or column at a time from the side where the sun stands. Every tree casts a shadow away from the sun, and crevices count toward shadow length. A tree in the shadow of a tree of equal or greater height collects no Light.</p><h3>Biggest Forest</h3><p>Find your largest group of orthogonally adjacent Small Trees(🌳), Big Trees(🌲) and Bushes(🌿). It scores 1 point per space.</p><h3>End-game fertility</h3><p>After Winter scoring, each biome's fertility(🌸) is multiplied by your number of Big Trees(🌲) in that biome. Ties go to the player who was closer to first player in the last round.</p>"
        }
      },
      {
        id: "screen",
        label: { zh: "界面怎么用", en: "Using the screen" },
        html: {
          zh: "<h3>整体布局</h3><p>下面是手机版的实拍界面（行动阶段），编号对应说明。</p><figure class='ev-help-figure'><img src='/static/assets/evergreen/overview.png?v=3' alt='手机版牌桌界面' loading='lazy'></figure><ol class='ev-help-legend'><li><b>你的星球</b>：格子底色是群系，虚线格是裂隙。黄框表示这棵树现在能采到光，变暗表示被影子挡住。</li><li><b>行动与能力</b>：轮抽结束后出现在星球下方。</li><li><b>轮抽牌池</b>：每张卡上方是肥力(🌸)或干旱(💀)，中间是群系，右下角是能力，星星(⭐)是先手标记。轮到你时点一张卡，再点 Take。</li><li><b>你的卡和能力轨</b>：每用一次能力，对应能力轨升一级。</li><li><b>肥力区</b>：显示每个群系现在的肥力(🌸)，以及你的大树(🌲)在那里值多少分。</li><li><b>玩家</b>：显示每个人的分数、本轮拿的卡和是否做完。</li></ol>",
          en: "<h3>The layout</h3><p>The photo below is the phone layout during the action phase, and the numbers match the list.</p><figure class='ev-help-figure'><img src='/static/assets/evergreen/overview.png?v=3' alt='The table on a phone' loading='lazy'></figure><ol class='ev-help-legend'><li><b>Your planet</b>: the background color is the biome and dashed spaces are crevices. A yellow frame means that tree currently collects Light, and a dark cell means it is shaded.</li><li><b>Actions and powers</b>: they appear under the planet once the draft is over.</li><li><b>The drafting pool</b>: the top of each card shows fertility(🌸) or aridity(💀), the middle shows the biome, the bottom right shows the power, and the star(⭐) is the first-player token. On your pick, tap a card and then press Take.</li><li><b>Your card and power tracks</b>: each use of a power moves its track up one step.</li><li><b>The fertility zone</b>: each biome's current fertility(🌸) and what your Big Trees(🌲) there are worth.</li><li><b>Players</b>: scores, the card each player drafted and who has finished.</li></ol>"
        }
      },
      {
        id: "solo",
        label: { zh: "单人模式", en: "Solo mode" },
        html: {
          zh: "<h3>单人模式</h3><p>一个人开局时，牌池仍然翻 3 张，其中一张由 A.I. 抽走。A.I. 没有星球，只负责抽牌：它优先拿百搭(🌈)卡，其次拿肥力(🌸)最多的卡，再次拿干旱(💀)且对应群系肥力最低的卡，否则拿最左边的一张。它抽走的卡进弃牌堆。</p><p>终局按总分给出段位，从西兰花一路排到传奇红杉。</p>",
          en: "<h3>Solo mode</h3><p>In a solo game the pool still shows 3 cards and the A.I. drafts one of them. The A.I. has no planet and only drafts: it prefers a Wild(🌈) card, then the card with the most fertility(🌸), then an aridity(💀) card whose biome has the lowest fertility, and otherwise the leftmost card. The card it takes goes to the discard pile.</p><p>Your final score earns a rank, from Broccoli up to Legendary Sequoia.</p>"
        }
      }
    ]
  };

  const explanations = {
    market: {
      zh: "轮抽牌池。每轮翻出「人数 + 1」张群系卡。卡面中间的图标是群系，决定你这轮的行动能落在哪里。右下角是能力。左上角是肥力(🌸)或干旱(💀)，只在没人拿这张卡时生效。带 ⭐ 的是先手标记，拿到它的人下一轮先手。",
      en: "The drafting pool. Each round shows one more card than there are players. The icon in the middle is the biome, which decides where your action may land. The bottom right shows the power. The top left shows fertility(🌸) or aridity(💀), which only matters if nobody takes the card. A ⭐ marks the first-player token, and whoever takes that card goes first next round."
    },
    sun: {
      zh: "本季进度和太阳方位。阳光从太阳所在的一侧照过来，季末结算光照时树会朝反方向投下影子。每季结束太阳顺时针转 90 度。☀️ 后面的数字是你现在能采到的光，🌲 后面的数字是最大森林的格数，⭐ 是本轮先手。",
      en: "Season progress and the sun. Light comes from the side where the sun stands, so trees cast shadows the other way when Light is scored. The sun moves 90 degrees clockwise every season. The number after ☀️ is the Light you would collect now, the number after 🌲 is your biggest Forest, and ⭐ marks the first player."
    },
    board: {
      zh: "你的星球。10 行 9 列，格子底色是群系，虚线格是裂隙，不能放任何东西。格子里是棋子：幼苗(🌱)、小树(🌳)、大树(🌲)、灌木(🌿)、湖泊(💧)。黄色内框表示这棵树现在能采到光，变暗表示被影子遮住。",
      en: "Your planet, 10 rows by 9 columns. The background color is the biome and dashed spaces are crevices that hold nothing. Pieces are Sprouts(🌱), Small Trees(🌳), Big Trees(🌲), Bushes(🌿) and Lakes(💧). A yellow frame means the tree collects Light right now, and a dark cell means it is shaded."
    },
    powers: {
      zh: "你本轮的群系卡和六条能力轨。每用一次能力，对应能力轨升一级，以后再用就能多用几次。绿色高亮的那条是你这张卡上的能力。圆点表示当前等级，箭头后面的数字是下次使用时的次数。",
      en: "Your Biome card for this round and your six power tracks. Each use moves that power up one step, so later uses apply more times. The highlighted track is the power on your card. Dots show the current level and the number after the arrow is how many times the next use applies."
    },
    fertility: {
      zh: "肥力区。每个群系有一叠没人拿走的卡，🌸 的总数就是这个群系的肥力。终局时每个群系的肥力乘以你在那里的大树(🌲)数量。💀 干旱卡会把它下面那张肥力卡翻面作废。",
      en: "The fertility zone. Each biome has a stack of leftover cards, and its total 🌸 is that biome's fertility. At the end of the game each biome's fertility is multiplied by your Big Trees(🌲) there. A 💀 aridity card flips the fertility card under it face down."
    },
    players: {
      zh: "玩家列表。显示每人的分数、是否先手、本轮拿的群系卡和能力、这轮是否做完，以及现在能采到的光和最大森林格数。",
      en: "Players. Each row shows the score, who is first player, the Biome card and power drafted this round, whether that player has finished, and their current Light and biggest Forest."
    },
    log: {
      zh: "历史记录，按时间倒序列出每轮的轮抽、行动、能力和计分。",
      en: "History, newest first: drafts, actions, powers and scoring for every round."
    },
    review: {
      zh: "结算面板。每轮结束弹出，列出每个人做了什么。季末会加上光照和森林得分，终局会列出完整的得分表。所有人确认后才会继续。",
      en: "The results panel. It opens after every round with what each player did, adds Light and Forest at the end of a season, and shows the full score table at the end of the game. Nothing continues until everyone confirms."
    },
    results_btn: {
      zh: "重新打开这一轮或终局的结算面板。",
      en: "Reopen the results panel for this round or for the final scoring."
    },
    rift: {
      zh: "裂隙。不能放任何棋子，但计算影子长度时算作一格。",
      en: "A crevice. Nothing can be placed here, but it counts as one space when shadow length is measured."
    },
    card: {
      zh: "一张群系卡。中间的图标是群系，决定行动落点。右下角是能力。左上角是肥力(🌸)或干旱(💀)，只在没人拿这张卡时生效。",
      en: "A Biome card. The middle icon is the biome where your action lands. The bottom right shows the power. The top left shows fertility(🌸) or aridity(💀), which only applies if nobody takes the card."
    },
    take_card: {
      zh: "拿走这张群系卡。它决定你本轮行动的群系和能力。",
      en: "Take this Biome card. It sets the biome for your action and the power you may use this round."
    },
    mask_cancel: {
      zh: "取消这次选牌，牌池保持不变。",
      en: "Cancel this pick and leave the pool unchanged."
    },
    action_A: {
      zh: "行动 A：在这张卡的群系里最多放 3 棵幼苗(🌱)。适合空地多、还没开始生长的群系。",
      en: "Action A: place up to 3 Sprouts(🌱) in the card's biome. Best early, when the biome still has open spaces."
    },
    action_B: {
      zh: "行动 B：在这张卡的群系里让最多 2 个不同格各生长一次。幼苗(🌱)长成小树(🌳)，小树(🌳)长成大树(🌲)。",
      en: "Action B: grow up to 2 different spaces in the card's biome. A Sprout(🌱) becomes a Small Tree(🌳), and a Small Tree(🌳) becomes a Big Tree(🌲)."
    },
    action_C: {
      zh: "行动 C：在这张卡的群系里放 1 棵幼苗(🌱)，再让另 1 格生长一次。两格必须不同。",
      en: "Action C: place 1 Sprout(🌱) and grow 1 other space in the card's biome. The two spaces must be different."
    },
    action_D: {
      zh: "行动 D：忽略群系限制，在星球任意 1 格发芽或生长。当卡上的群系已经种满或没有可长的树时用它。",
      en: "Action D: ignore the biome and plant or grow on any 1 space of your planet. Use it when the card's biome is full or has nothing to grow."
    },
    power_sprout: {
      zh: "发芽能力：先升级能力轨，再在任意空格放幼苗(🌱)，次数等于升级后的数字。",
      en: "Plant Sprout power: upgrade the track, then place Sprouts(🌱) on any empty spaces, as many times as the new value."
    },
    power_small: {
      zh: "长成小树能力：先升级能力轨，再把任意位置的幼苗(🌱)长成小树(🌳)，次数等于升级后的数字。",
      en: "Small Tree Growth power: upgrade the track, then grow any Sprouts(🌱) into Small Trees(🌳), as many times as the new value."
    },
    power_big: {
      zh: "长成大树能力：先升级能力轨，再把任意位置的小树(🌳)长成大树(🌲)。大树采光 2 分，终局还按群系肥力加分。",
      en: "Big Tree Growth power: upgrade the track, then grow any Small Trees(🌳) into Big Trees(🌲). A Big Tree collects 2 Light and scores its biome's fertility at the end."
    },
    power_bush: {
      zh: "种灌木能力：先升级能力轨，再在任意空格放灌木(🌿)。灌木不采光也不挡光，但算森林成员，可以把分散的树连成一片。",
      en: "Plant Bush power: upgrade the track, then place Bushes(🌿) on any empty spaces. Bushes collect no Light and cast no shadow, but they join Forests and connect scattered trees."
    },
    power_lake: {
      zh: "放湖泊能力：先升级能力轨，再在任意空格放湖泊(💧)，并让紧邻它的最多 2 个不同格各生长一次。湖泊自己不采光也不进森林。",
      en: "Place Lake power: upgrade the track, then place a Lake(💧) on an empty space and grow up to 2 different spaces next to it. A lake collects no Light and is not part of a Forest."
    },
    power_bud: {
      zh: "萌芽能力：先升级能力轨，再立刻得到萌芽轨上的分数。它不占格子，也不用选择位置。",
      en: "Bud power: upgrade the track, then immediately gain the points shown on it. It uses no spaces and needs no target."
    },
    skip_power: {
      zh: "放弃本轮的能力。行动已经做完但不想用能力时点它。",
      en: "Give up this round's power. Use it after your action when you do not want the power."
    },
    confirm_plan: {
      zh: "确认当前选好的格子并落子。落子前可以再点格子取消。",
      en: "Confirm the chosen spaces and place the pieces. You can still tap a space to remove it first."
    },
    cancel_plan: {
      zh: "退出这次行动或能力的选择，不改变星球。",
      en: "Leave this action or power without changing your planet."
    },
    next_round: {
      zh: "确认已经看过本轮小结。所有玩家都点过之后下一轮才开始。",
      en: "Confirm that you have read this round's recap. The next round starts once every player has pressed it."
    },
    confirm_end: {
      zh: "确认已经看过终局得分。所有玩家确认之后才能重开一局。",
      en: "Confirm that you have read the final results. A new game can start only after every player confirms."
    },
    play_again: {
      zh: "所有玩家都已确认结果。用同样的玩家重新开一局。",
      en: "Everyone has confirmed the results. Start a new game with the same players."
    },
    close_review: {
      zh: "关掉结算面板去看星球。可以用 Results 按钮再打开。",
      en: "Close the results panel and look at the planet. The Results button reopens it."
    }
  };

  function init() {
    const byId = (suffix) => document.getElementById("evergreen" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.evReady) return;
    panel.dataset.evReady = "true";
    const sock = typeof socket !== "undefined" ? socket : null;
    const tooltip = byId("Tooltip");
    if (tooltip && tooltip.parentElement !== document.body) document.body.appendChild(tooltip);

    let view = null;
    let activeRoom = null;
    let configRoom = null;
    let inFlight = false;
    let flashText = null;
    let mode = null;
    let pending = emptyPending();
    let maskUid = null;
    let highlightUid = null;
    let lastPhase = null;
    let reviewSignature = null;
    let planSignature = null;
    let flashTimer = null;
    let requestTimer = null;
    let retryAction = null;
    let tipTimer = null;
    let highlightTimer = null;
    let gesture = null;
    let suppressClick = false;
    const info = { biomes: {}, boardBiomes: [], powers: {}, pieces: {}, actions: [], seasons: [], sun: [], layout: [] };

    const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const t = (chinese, english) => (lang() === "zh" ? chinese : english);

    function emptyPending() {
      return { sprouts: [], grows: [], cells: [], lakes: [] };
    }

    function syncInfo() {
      const stat = (view && view.static) || {};
      info.biomes = {};
      info.boardBiomes = [];
      (stat.biomes || []).forEach((entry) => {
        info.biomes[entry.id] = entry;
        if (entry.board !== false) info.boardBiomes.push(entry.id);
      });
      info.powers = {};
      (stat.powers || []).forEach((entry) => { info.powers[entry.id] = entry; });
      info.pieces = {};
      (stat.pieces || []).forEach((entry) => { info.pieces[entry.id] = entry; });
      info.actions = stat.actions || [];
      info.seasons = stat.seasons || [];
      info.sun = stat.sun_positions || [];
      info.layout = stat.board || [];
    }

    const biomeEntry = (id) => info.biomes[id] || { id: id, emoji: "?", color: "#8a9a90", name: { en: id, zh: id } };
    const biomeName = (id) => {
      const entry = biomeEntry(id).name || {};
      return entry[lang()] || entry.en || id;
    };
    const biomeEmoji = (id) => biomeEntry(id).emoji;
    const powerEntry = (id) => info.powers[id] || { id: id, emoji: "?", levels: [1, 1, 1], name: { en: id, zh: id } };
    const powerName = (id) => {
      const entry = powerEntry(id).name || {};
      return entry[lang()] || entry.en || id;
    };
    const powerEmoji = (id) => powerEntry(id).emoji;
    const pieceEmoji = (id) => (info.pieces[id] ? info.pieces[id].emoji : "?");
    const pieceName = (id) => {
      const entry = info.pieces[id] ? info.pieces[id].name : null;
      return entry ? (entry[lang()] || entry.en || id) : id;
    };
    const seasonName = (entry) => (entry && entry.name ? (entry.name[lang()] || entry.name.en) : "");
    const sunName = (entry) => (entry && entry.name ? (entry.name[lang()] || entry.name.en) : "");

    function tint(hex, ratio) {
      const match = /^#?([0-9a-f]{6})$/i.exec(hex || "");
      if (!match) return "#e6eee4";
      const value = parseInt(match[1], 16);
      const mix = (channel) => Math.round(channel * ratio + 255 * (1 - ratio));
      return "rgb(" + mix((value >> 16) & 255) + ", " + mix((value >> 8) & 255) + ", " + mix(value & 255) + ")";
    }

    function isLight(hex) {
      const match = /^#?([0-9a-f]{6})$/i.exec(hex || "");
      if (!match) return true;
      const value = parseInt(match[1], 16);
      const luminance = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
      return luminance > 165;
    }

    const me = () => (view ? (view.players || []).find((player) => player.player_id === view.you) || null : null);
    const playerRow = (id) => (view ? (view.players || []).find((player) => player.player_id === id) || null : null);
    const playerName = (id) => {
      const row = playerRow(id);
      return row ? row.name : (id || "");
    };
    const planetOwner = () => me() || (view ? (view.players || []).find((player) => !player.virtual) || null : null);
    const can = (type) => Boolean(view && !inFlight && (view.legal_actions || []).includes(type));

    function cellKey(cell) {
      return cell[0] + "," + cell[1];
    }

    function cellBiome(r, c) {
      const value = info.layout[r] && info.layout[r][c];
      return !value || value === "rift" ? null : value;
    }

    function isNeighbour(first, second) {
      return Math.abs(first[0] - second[0]) + Math.abs(first[1] - second[1]) === 1;
    }

    function pendingKeys() {
      const keys = new Set();
      pending.sprouts.forEach((cell) => keys.add(cellKey(cell)));
      pending.grows.forEach((cell) => keys.add(cellKey(cell)));
      pending.cells.forEach((cell) => keys.add(cellKey(cell)));
      pending.lakes.forEach((lake) => {
        keys.add(cellKey(lake.cell));
        lake.grows.forEach((cell) => keys.add(cellKey(cell)));
      });
      return keys;
    }

    function pendingCount() {
      return pending.sprouts.length + pending.grows.length + pending.cells.length + pending.lakes.length;
    }

    function effectiveBoard() {
      const board = Object.assign({}, (me() && me().board) || {});
      const power = me() && me().options && me().options.power ? me().options.power.id : null;
      pending.sprouts.forEach((cell) => { board[cellKey(cell)] = "sprout"; });
      pending.grows.forEach((cell) => {
        const key = cellKey(cell);
        if (GROW_FROM[board[key]]) board[key] = GROW_FROM[board[key]];
      });
      if (power && POWER_PIECE[power]) {
        pending.cells.forEach((cell) => { board[cellKey(cell)] = POWER_PIECE[power]; });
      }
      pending.lakes.forEach((lake) => {
        board[cellKey(lake.cell)] = "lake";
        lake.grows.forEach((cell) => {
          const key = cellKey(cell);
          if (GROW_FROM[board[key]]) board[key] = GROW_FROM[board[key]];
        });
      });
      return board;
    }

    function targetKind(r, c) {
      const mine = me();
      if (!mode || !mine || !mine.card || !mine.options) return null;
      const value = info.layout[r] && info.layout[r][c];
      if (!value || value === "rift") return null;
      const key = r + "," + c;
      if (pendingKeys().has(key)) return null;
      const board = effectiveBoard();
      const piece = board[key] || null;
      if (mode.kind === "act") {
        const spec = info.actions.find((entry) => entry.id === mode.action) || { sprouts: 0, grows: 0 };
        const allowed = mode.action === "D" || mine.card.biome === "wild" ? null : mine.card.biome;
        if (allowed && value !== allowed) return null;
        if (mode.action === "A") return pending.sprouts.length < spec.sprouts && !piece ? "sprout" : null;
        if (mode.action === "B") return pending.grows.length < spec.grows && GROW_FROM[piece] ? "grow" : null;
        if (mode.action === "C") {
          if (!piece) return pending.sprouts.length < 1 ? "sprout" : null;
          return pending.grows.length < 1 && GROW_FROM[piece] ? "grow" : null;
        }
        if (pending.sprouts.length + pending.grows.length >= 1) return null;
        if (!piece) return "sprout";
        return GROW_FROM[piece] ? "grow" : null;
      }
      const power = mine.options.power;
      if (power.id === "bud") return null;
      if (power.id === "lake") {
        if (!piece) return pending.lakes.length < power.uses ? "lake" : null;
        const lake = pending.lakes.find((entry) => entry.grows.length < 2 && isNeighbour(entry.cell, [r, c]));
        return lake && GROW_FROM[piece] ? "lake-grow" : null;
      }
      if (pending.cells.length >= power.uses) return null;
      if (power.id === "sprout" || power.id === "bush") return piece ? null : "power-cell";
      if (power.id === "small") return piece === "sprout" ? "power-cell" : null;
      if (power.id === "big") return piece === "small" ? "power-cell" : null;
      return null;
    }

    function hasAnyTarget() {
      for (let r = 0; r < info.layout.length; r += 1) {
        for (let c = 0; c < info.layout[r].length; c += 1) {
          if (targetKind(r, c)) return true;
        }
      }
      return false;
    }

    function removePending(key) {
      const before = pendingCount();
      const match = (cell) => cellKey(cell) !== key;
      pending.sprouts = pending.sprouts.filter(match);
      pending.grows = pending.grows.filter(match);
      pending.cells = pending.cells.filter(match);
      pending.lakes = pending.lakes.filter((lake) => cellKey(lake.cell) !== key);
      pending.lakes.forEach((lake) => { lake.grows = lake.grows.filter(match); });
      return pendingCount() < before;
    }

    function whyNot(r, c) {
      const value = info.layout[r] && info.layout[r][c];
      if (!value) return t("这里不是星球的格子。", "That is outside your planet.");
      if (value === "rift") return t("裂隙格不能放任何东西。", "Nothing can be placed on a crevice.");
      if (pendingKeys().has(r + "," + c)) return "";
      const mine = me();
      if (mode && mode.kind === "act" && mode.action !== "D" && mine && mine.card.biome !== "wild" && value !== mine.card.biome) {
        return t("这张卡只能作用在" + biomeName(mine.card.biome) + "，想换地方请用行动 D。", "This card only works in " + biomeName(mine.card.biome) + ". Use action D to work elsewhere.");
      }
      return t("这一格现在不能这样放，或者次数已经用完。", "That space cannot take this piece now, or all uses are already chosen.");
    }

    function onCellClick(r, c) {
      const mine = me();
      if (!mode || !mine || inFlight) return;
      const key = r + "," + c;
      if (pendingKeys().has(key)) {
        removePending(key);
        render();
        return;
      }
      const kind = targetKind(r, c);
      if (!kind) {
        const reason = whyNot(r, c);
        if (reason) flash(reason);
        return;
      }
      if (kind === "sprout") pending.sprouts.push([r, c]);
      else if (kind === "grow") pending.grows.push([r, c]);
      else if (kind === "power-cell") pending.cells.push([r, c]);
      else if (kind === "lake") pending.lakes.push({ cell: [r, c], grows: [] });
      else if (kind === "lake-grow") {
        const lake = pending.lakes.find((entry) => entry.grows.length < 2 && isNeighbour(entry.cell, [r, c]));
        if (lake) lake.grows.push([r, c]);
      }
      flashText = null;
      render();
    }

    function ghostEmoji(key) {
      const board = (me() && me().board) || {};
      const mine = me();
      if (pending.sprouts.some((cell) => cellKey(cell) === key)) return pieceEmoji("sprout");
      if (pending.grows.some((cell) => cellKey(cell) === key)) return pieceEmoji(GROW_FROM[board[key]] || "small");
      if (pending.cells.some((cell) => cellKey(cell) === key)) {
        const power = mine && mine.options ? mine.options.power.id : null;
        return pieceEmoji(POWER_PIECE[power] || "sprout");
      }
      for (const lake of pending.lakes) {
        if (cellKey(lake.cell) === key) return pieceEmoji("lake");
        if (lake.grows.some((cell) => cellKey(cell) === key)) return pieceEmoji(GROW_FROM[board[key]] || "small");
      }
      return null;
    }

    function lightMap(board, sunIndex) {
      const sun = info.sun[sunIndex] || { dr: 1, dc: 0 };
      const out = {};
      Object.keys(board).forEach((key) => {
        const piece = board[key];
        if (!LIGHT[piece]) return;
        const parts = key.split(",");
        const r = Number(parts[0]);
        const c = Number(parts[1]);
        let dark = false;
        for (const distance of [1, 2]) {
          const source = board[(r - sun.dr * distance) + "," + (c - sun.dc * distance)];
          if (SHADOW[source] && distance <= SHADOW[source] && SHADOW[source] >= SHADOW[piece]) {
            dark = true;
            break;
          }
        }
        out[key] = dark ? 0 : LIGHT[piece];
      });
      return out;
    }

    // ---- widgets -----------------------------------------------------------
    const help = typeof window.obgCreateHelp === "function"
      ? window.obgCreateHelp(EVERGREEN_HELP)
      : { open() {}, close() {}, isOpen: () => false };
    const explain = typeof window.obgCreateExplain === "function"
      ? window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-ev-explain",
        explanations: explanations,
        button: byId("ExplainBtn"),
        root: () => panel,
        bypass: ["#evergreenHelpBtn", "#evergreenExplainBtn", "#evergreenHintBtn", ".obg-hint-dialog", ".obg-help-dialog"]
      })
      : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };

    function applyHintAction(type, data) {
      if (!view) return;
      if (type === "draft" && data.evHintUid) {
        highlightUid = data.evHintUid;
        render();
        byId("MarketSection")?.scrollIntoView({ block: "nearest" });
        clearTimeout(highlightTimer);
        highlightTimer = setTimeout(() => { highlightUid = null; if (view) render(); }, 5000);
      } else if (type === "act" && data.evHintAction) {
        selectAction(data.evHintAction);
        byId("BoardSection")?.scrollIntoView({ block: "nearest" });
      } else if (type === "power") {
        selectPower();
        byId("BoardSection")?.scrollIntoView({ block: "nearest" });
      } else if (type === "next_round" || type === "confirm_end") {
        openReview();
      }
    }

    const hintWidget = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "ev-hint-dialog",
        onOpen: () => { explain.exit(); help.close(); hideTip(); },
        onClick: (event, dialog) => {
          const node = event.target.closest ? event.target.closest("[data-ev-hint]") : null;
          if (!node) return;
          dialog.close();
          applyHintAction(node.dataset.evHintType, node.dataset);
        },
        render: (hintLang) => {
          const tools = window.evergreenHintTools;
          const advice = tools && tools.build ? tools.build(view, { inFlight: inFlight }, hintLang) : null;
          if (!advice) return "<p>Hints are not available right now.</p>";
          const pick = (chinese, english) => (hintLang === "zh" ? chinese : english);
          const items = advice.items.map((entry) => {
            const action = entry.action;
            const attrs = action
              ? ` data-ev-hint-type="` + esc(action.type) + `"`
                + (action.action ? ` data-ev-hint-action="` + esc(action.action) + `"` : "")
                + (action.uid ? ` data-ev-hint-uid="` + esc(action.uid) + `"` : "")
              : "";
            const jump = action
              ? `<p><button type="button" class="ev-btn" data-ev-hint="1"` + attrs + ">" + pick("带我去", "Show me") + "</button></p>"
              : "";
            return "<li><h4>" + esc(entry.title) + "</h4><p>" + esc(entry.reason) + "</p>" + jump + "</li>";
          }).join("");
          return `<p class="ev-hint-summary">` + esc(advice.summary) + `</p><ol class="ev-hint-list">` + items
            + `</ol><p class="ev-hint-caveat">` + esc(advice.caveat) + "</p>";
        }
      })
      : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    // ---- actions -----------------------------------------------------------
    function flash(text) {
      flashText = text;
      const node = byId("Status");
      if (node) {
        node.textContent = text;
        node.classList.add("is-alert");
      }
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; if (view) renderStatus(); }, 3200);
    }

    const STALE_REPLY = /no longer available/i;

    function armRequestTimeout() {
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; retryAction = null; if (view) render(); }, 5000);
    }

    function send(action) {
      if (!view || inFlight || !sock) return;
      inFlight = true;
      maskUid = null;
      hideTip();
      retryAction = { action: action, tries: 0 };
      sock.emit("game:action", { action: Object.assign({ step: view.step }, action) });
      render();
      armRequestTimeout();
    }

    // A bot can bump `step` between the click and the server reading it. The
    // server then rejects the decision as stale; resend it with the fresh step
    // instead of dropping what the player already chose.
    function retryStaleDecision() {
      if (!retryAction || retryAction.tries >= 2 || !view || !sock) return false;
      const action = retryAction.action;
      if (!(view.legal_actions || []).includes(action.type)) return false;
      inFlight = true;
      retryAction = { action: action, tries: retryAction.tries + 1 };
      sock.emit("game:action", { action: Object.assign({ step: view.step }, action) });
      render();
      armRequestTimeout();
      return true;
    }

    function makeButton(text, className, onClick, explainKey) {
      const node = document.createElement("button");
      node.type = "button";
      node.className = className;
      node.textContent = text;
      if (explainKey) node.setAttribute(EXPLAIN_ATTR, explainKey);
      node.addEventListener("click", onClick);
      return node;
    }

    function selectAction(id) {
      if (!can("act")) {
        flash(t("现在不能行动。", "You cannot act right now."));
        return;
      }
      if (mode && mode.kind === "act" && mode.action === id) {
        cancelMode();
        return;
      }
      mode = { kind: "act", action: id };
      pending = emptyPending();
      flashText = null;
      render();
    }

    function powerBlocked() {
      const mine = me();
      const power = mine && mine.options && mine.options.power;
      if (!power || power.id === "bud") return false;
      return Array.isArray(mine.options.power_targets) && mine.options.power_targets.length === 0;
    }

    function selectPower() {
      if (!can("power")) {
        flash(t("现在不能用能力。", "You cannot use a power right now."));
        return;
      }
      if (powerBlocked()) {
        flash(t("这个能力现在没有可用的目标。做完行动后再看，或在行动之后跳过它。",
          "This power has no valid target right now. Take your action first, then check again or skip it."));
        return;
      }
      if (mode && mode.kind === "power") {
        cancelMode();
        return;
      }
      mode = { kind: "power" };
      pending = emptyPending();
      flashText = null;
      render();
    }

    function cancelMode() {
      mode = null;
      pending = emptyPending();
      if (view) render();
    }

    function planReady() {
      if (!mode) return false;
      const mine = me();
      if (!mine || !mine.options) return false;
      if (mode.kind === "act") return pending.sprouts.length + pending.grows.length > 0 || !hasAnyTarget();
      const power = mine.options.power;
      if (power.id === "bud") return true;
      const count = power.id === "lake" ? pending.lakes.length : pending.cells.length;
      return count > 0;
    }

    function confirmPlan() {
      if (!mode || inFlight || !planReady()) return;
      const mine = me();
      if (mode.kind === "act") {
        send({ type: "act", action: mode.action, sprouts: pending.sprouts, grows: pending.grows });
        return;
      }
      const power = mine.options.power;
      if (power.id === "bud") send({ type: "power" });
      else if (power.id === "lake") send({ type: "power", lakes: pending.lakes.map((lake) => ({ cell: lake.cell, grows: lake.grows })) });
      else send({ type: "power", cells: pending.cells });
    }

    function planText() {
      const mine = me();
      if (mode.kind === "act") {
        const scope = mode.action === "D" || mine.card.biome === "wild" ? t("任意群系", "any biome") : biomeName(mine.card.biome);
        const parts = [];
        if (pending.sprouts.length) parts.push(t("发芽 ", "Sprout ") + pending.sprouts.length);
        if (pending.grows.length) parts.push(t("生长 ", "Growth ") + pending.grows.length);
        if (parts.length) {
          return t("已选：" + parts.join("，") + "。再点格子可以添加或取消，确认后落子。",
            "Selected: " + parts.join(", ") + ". Tap spaces to add or remove, then confirm.");
        }
        return t("行动 " + mode.action + "：在" + scope + "里点格子选择落点。", "Action " + mode.action + ": tap spaces in " + scope + ".");
      }
      const power = mine.options.power;
      if (power.id === "bud") {
        return t("萌芽能力：确认后立刻得到 " + power.uses + " 分。", "Bud power: confirm to gain " + power.uses + " points right now.");
      }
      if (power.id === "lake") {
        const grows = pending.lakes.reduce((total, lake) => total + lake.grows.length, 0);
        return t("湖泊 " + pending.lakes.length + "/" + power.uses + "，相邻生长 " + grows + " 格。先点空格放湖泊，再点它旁边能长的格子。",
          "Lakes " + pending.lakes.length + "/" + power.uses + ", adjacent growths " + grows + ". Tap an empty space for the lake, then tap growable spaces next to it.");
      }
      return t(powerName(power.id) + "：已选 " + pending.cells.length + "/" + power.uses + " 格。",
        powerName(power.id) + ": " + pending.cells.length + "/" + power.uses + " spaces chosen.");
    }

    function playAgain() {
      if (inFlight || !sock) return;
      inFlight = true;
      sock.emit("room:start", { config: {} });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
    }

    // ---- tooltip -----------------------------------------------------------
    function hideTip() {
      clearTimeout(tipTimer);
      if (tooltip) tooltip.classList.add("hidden");
    }

    // Interactive controls explain themselves through Explain; never cover them with a hover tip.
    function isInteractive(target) {
      return Boolean(target && target.closest && target.closest("button, [data-ev-card], [data-ev-cell], [role=\"button\"]"));
    }

    function showTip(node) {
      if (!tooltip || explain.isActive()) return;
      const entry = explanations[node.dataset.evTip];
      if (!entry) return;
      tooltip.textContent = entry[lang()] || entry.en;
      tooltip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - tooltip.offsetWidth - 8, rect.left + rect.width / 2 - tooltip.offsetWidth / 2));
      let top = rect.bottom + 6;
      if (top + tooltip.offsetHeight > window.innerHeight - 8) top = Math.max(8, rect.top - tooltip.offsetHeight - 6);
      tooltip.style.left = left + "px";
      tooltip.style.top = top + "px";
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 3000);
    }

    // ---- rendering ---------------------------------------------------------
    function statusText() {
      const mine = me();
      const who = view.draft_turn ? playerName(view.draft_turn) : "";
      if (view.game_over) return t("本局结束。", "Game over.");
      if (view.phase === "draft") {
        if (view.draft_turn === view.you) return t("轮到你选牌：点一张群系卡。", "Your pick: choose a biome card.");
        return t(who + " 正在选牌…", who + " is picking…");
      }
      if (view.phase === "action") {
        if (!mine || !mine.card) return t("轮抽进行中…", "Draft in progress…");
        if (mine.done) return t("你已做完本轮，正在等其他玩家。", "You are done this round. Waiting for the others.");
        return t("轮到你：做一个行动，并用掉卡上的能力。", "Your turn: take one action and use your card's power.");
      }
      if (view.phase === "round_end") {
        return mine && mine.ready
          ? t("已确认，等待其他玩家…", "Confirmed. Waiting for the others…")
          : t("本轮结束：看看小结，再点 Next Round。", "Round complete: read the recap, then press Next Round.");
      }
      if (view.phase === "final_review") {
        return mine && mine.ready
          ? t("已确认终局，等待其他玩家…", "Confirmed. Waiting for the others…")
          : t("终局得分出来了：核对后点 Confirm results。", "Final results are in: check them, then press Confirm results.");
      }
      return "";
    }

    function renderStatus() {
      const node = byId("Status");
      if (!node || !view) return;
      if (flashText) {
        node.textContent = flashText;
        node.classList.add("is-alert");
        return;
      }
      node.classList.remove("is-alert");
      node.textContent = statusText();
      const mine = me();
      const myTurn = Boolean(mine && !view.game_over && (
        (view.phase === "draft" && view.draft_turn === view.you)
        || (view.phase === "action" && !mine.done)
        || (view.phase === "round_end" && !mine.ready)
        || (view.phase === "final_review" && !mine.ready)));
      const host = node.parentElement;
      if (host) host.classList.toggle("is-me", myTurn);
    }

    function renderBoardHead() {
      const head = byId("BoardHead");
      const owner = planetOwner();
      const season = info.seasons[view.season];
      const sun = info.sun[view.sun];
      const chips = [];
      chips.push(`<span class="ev-chip is-now">` + esc(seasonName(season)) + " ×" + view.season_rounds + "</span>");
      chips.push(`<span class="ev-chip">` + t("第 ", "Round ") + view.round + "/" + view.season_rounds + " · " + view.round_number + "/14</span>");
      chips.push(`<span class="ev-chip">☀️ ` + esc(sunName(sun)) + "</span>");
      if (owner) {
        chips.push(`<span class="ev-chip">` + (owner.player_id === view.you ? t("你", "You") : esc(owner.name)) + " ☀️ " + owner.light_now + " 🌲 " + owner.forest_now + "</span>");
      }
      chips.push(`<span class="ev-chip">⭐ ` + esc(playerName(view.first_player)) + "</span>");
      head.innerHTML = chips.join("");
      const sunNode = byId("Sun");
      if (sunNode && sun) {
        sunNode.dataset.sun = sun.id;
        const arrow = SUN_ARROW[sun.id] || "";
        // East and West live in the side padding, so keep them narrow and stack the glyphs.
        sunNode.innerHTML = sun.id === "E" || sun.id === "W"
          ? `<span aria-hidden="true">☀️</span><span aria-hidden="true">` + arrow + "</span>"
          : `<span aria-hidden="true">☀️ ` + esc(sunName(sun)) + " " + arrow + "</span>";
      }
    }

    function renderBoard() {
      const host = byId("Board");
      const owner = planetOwner();
      const board = (owner && owner.board) || {};
      const lit = lightMap(board, view.sun);
      const interactive = Boolean(mode && me() && me().options && !inFlight);
      let html = "";
      for (let r = 0; r < info.layout.length; r += 1) {
        for (let c = 0; c < info.layout[r].length; c += 1) {
          const value = info.layout[r][c];
          if (!value) {
            html += `<span class="ev-cell ev-void" aria-hidden="true"></span>`;
            continue;
          }
          const key = r + "," + c;
          if (value === "rift") {
            html += `<span class="ev-cell ev-rift" data-ev-tip="rift" tabindex="0" aria-label="` + esc(t("裂隙", "Crevice")) + `"></span>`;
            continue;
          }
          const biome = biomeEntry(value);
          const piece = board[key] || null;
          const kind = interactive ? targetKind(r, c) : null;
          const ghost = ghostEmoji(key);
          const classes = ["ev-cell"];
          if (kind) {
            const style = kind === "grow" || kind === "lake-grow" ? "grow" : (kind === "lake" ? "lake" : "sprout");
            classes.push("is-clickable", "ev-target", "ev-target-" + style);
          }
          if (lit[key] === 0) classes.push("is-shaded");
          else if (lit[key]) classes.push("is-lit");
          let inner;
          if (ghost) inner = `<span class="ev-ghost">` + ghost + "</span>";
          else if (piece) inner = `<span class="ev-piece">` + pieceEmoji(piece) + "</span>";
          else inner = `<span class="ev-cell-biome">` + biome.emoji + "</span>";
          const label = biomeName(value) + (piece ? " " + pieceName(piece) : "");
          html += `<button type="button" class="` + classes.join(" ") + `" style="--ev-bg:` + tint(biome.color, 0.5)
            + `" data-ev-cell="` + key + `" aria-label="` + esc(label) + `">` + inner + "</button>";
        }
      }
      host.innerHTML = html;
    }

    function cardHtml(card, myPick) {
      const biome = biomeEntry(card.biome);
      const power = powerEntry(card.power);
      const taken = Boolean(card.taken_by) && card.taken_by !== "__leftover__";
      const leftover = card.taken_by === "__leftover__";
      const icons = card.icons || {};
      let iconHtml = "";
      if (icons.type === "fertility") iconHtml = "🌸×" + icons.count;
      else if (icons.type === "aridity") iconHtml = "💀";
      const classes = ["ev-card"];
      if (taken || leftover) classes.push("is-taken");
      if (highlightUid === card.uid) classes.push("is-highlight");
      let overlay = "";
      if (maskUid === card.uid && myPick) {
        overlay = `<div class="ev-mask"><button type="button" class="ev-btn ev-btn-primary" data-ev-take="` + esc(card.uid) + `" ` + EXPLAIN_ATTR + `="take_card">Take</button>`
          + `<button type="button" class="ev-btn" data-ev-cancel="1" ` + EXPLAIN_ATTR + `="mask_cancel">Cancel</button></div>`;
      } else if (taken) {
        overlay = `<div class="ev-card-taken">` + esc(playerName(card.taken_by)) + "</div>";
      } else if (leftover) {
        overlay = `<div class="ev-card-taken">` + t("剩下", "Leftover") + "</div>";
      }
      return `<div class="` + classes.join(" ") + `" role="button" tabindex="` + (myPick ? "0" : "-1") + `" data-ev-card="` + esc(card.uid)
        + `" style="--ev-card:` + biome.color + `" ` + EXPLAIN_ATTR + `="card" aria-label="` + esc(biomeName(card.biome) + " " + powerName(card.power)) + `">`
        + `<div class="ev-card-head` + (isLight(biome.color) ? " is-light" : "") + `"><span class="ev-card-icons">` + iconHtml + "</span>"
        + "<span>" + (card.token ? "⭐" : "") + "</span></div>"
        + `<div class="ev-card-body"><span class="ev-card-biome">` + biome.emoji + `</span><span class="ev-card-name">` + esc(biomeName(card.biome)) + "</span></div>"
        + `<div class="ev-card-foot">` + power.emoji + " " + esc(powerName(card.power)) + "</div>"
        + overlay + "</div>";
    }

    function renderMarket() {
      const host = byId("MarketSection");
      const isDraft = view.phase === "draft";
      const myPick = isDraft && can("draft");
      const picker = isDraft && view.draft_turn ? playerName(view.draft_turn) : "";
      let html = `<div class="ev-caption"><span>` + t("轮抽牌池", "Drafting pool") + "</span><span>"
        + t("牌库 ", "Deck ") + view.deck_count + " · " + t("弃牌 ", "Discard ") + view.discard_count + "</span></div>";
      html += `<div class="ev-card-row">` + (view.market || []).map((card) => cardHtml(card, myPick)).join("") + "</div>";
      if (isDraft) {
        html += `<p class="ev-note">` + (myPick
          ? t("轮到你：点一张卡，再点 Take 确认。", "Your pick: tap a card, then press Take.")
          : t(picker + " 正在选牌…", picker + " is picking…")) + "</p>";
      }
      host.innerHTML = html;
    }

    function actionButtonText(spec) {
      if (spec.id === "D") return t("D 任意 1 格", "D any 1");
      const parts = [];
      if (spec.sprouts) parts.push("🌱×" + spec.sprouts);
      if (spec.grows) parts.push("🌳×" + spec.grows);
      return spec.id + " " + parts.join(" ");
    }

    function renderActionBar() {
      const bar = byId("ActionBar");
      const mine = me();
      if (!view || view.phase !== "action" || !mine || !mine.card || !mine.options) {
        bar.classList.add("hidden");
        bar.replaceChildren();
        return;
      }
      bar.classList.remove("hidden");
      bar.replaceChildren();
      const row = document.createElement("div");
      row.className = "ev-action-row";
      info.actions.forEach((spec) => {
        const selected = Boolean(mode && mode.kind === "act" && mode.action === spec.id);
        const node = makeButton(actionButtonText(spec), "ev-btn" + (selected ? " is-selected" : ""), () => selectAction(spec.id), "action_" + spec.id);
        node.disabled = !can("act");
        row.appendChild(node);
      });
      bar.appendChild(row);

      const second = document.createElement("div");
      second.className = "ev-action-row is-secondary";
      const power = mine.options.power;
      const powerSelected = Boolean(mode && mode.kind === "power");
      const powerBtn = makeButton(powerEmoji(power.id) + " " + powerName(power.id) + " ×" + power.uses,
        "ev-btn" + (powerSelected ? " is-selected" : ""), selectPower, "power_" + power.id);
      powerBtn.disabled = !can("power") || powerBlocked();
      second.appendChild(powerBtn);
      if ((view.legal_actions || []).includes("skip_power")) {
        const skip = makeButton(t("跳过能力", "Skip power"), "ev-btn", () => send({ type: "skip_power" }), "skip_power");
        skip.disabled = !can("skip_power");
        second.appendChild(skip);
      }
      bar.appendChild(second);
      if (powerBlocked() && (view.legal_actions || []).includes("power")) {
        const note = document.createElement("div");
        note.className = "ev-power-note";
        note.textContent = t("这个能力现在没有可用的目标。做完行动后再看，或在行动之后跳过它。",
          "This power has no valid target right now. Take your action first, then check again or skip it.");
        bar.appendChild(note);
      }

      if (mode) {
        const plan = document.createElement("div");
        plan.className = "ev-plan";
        const text = document.createElement("div");
        text.className = "ev-plan-text";
        text.textContent = planText();
        const buttons = document.createElement("div");
        buttons.className = "ev-plan-buttons";
        const ok = makeButton(t("确认", "Confirm"), "ev-btn ev-btn-primary", confirmPlan, "confirm_plan");
        ok.disabled = inFlight || !planReady();
        const cancel = makeButton(t("取消", "Cancel"), "ev-btn", cancelMode, "cancel_plan");
        buttons.append(ok, cancel);
        plan.append(text, buttons);
        bar.appendChild(plan);
      } else if (mine.done) {
        const wait = document.createElement("div");
        wait.className = "ev-wait";
        wait.textContent = t("你这一轮已经做完，正在等其他玩家。", "You are done this round. Waiting for the others.");
        bar.appendChild(wait);
      }
    }

    function renderCardSection() {
      const host = byId("CardSection");
      const mine = me();
      let html = `<div class="ev-caption"><span>` + t("你的卡与能力轨", "Your card and power tracks") + "</span></div>";
      if (mine && mine.card) {
        html += `<div class="ev-mycard"><strong>` + biomeEmoji(mine.card.biome) + " " + esc(biomeName(mine.card.biome)) + "</strong>"
          + "<span>" + powerEmoji(mine.card.power) + " " + esc(powerName(mine.card.power)) + "</span></div>";
      } else {
        html += `<div class="ev-mycard"><span class="ev-muted">` + t("还没有选牌", "No card drafted yet") + "</span></div>";
      }
      html += `<div class="ev-track-grid">`;
      Object.keys(info.powers).forEach((id) => {
        const power = info.powers[id];
        const level = mine ? (mine.powers[id] || 0) : 0;
        const pips = power.levels.map((unused, index) => `<span class="ev-pip` + (index < level ? " is-on" : "") + `"></span>`).join("");
        const next = power.levels[Math.min(level, power.levels.length - 1)];
        html += `<div class="ev-track` + (mine && mine.card && mine.card.power === id ? " is-current" : "") + `">`
          + `<span class="ev-track-emoji">` + power.emoji + `</span><span class="ev-track-pips">` + pips + "</span>"
          + `<span class="ev-track-next">→` + next + "</span></div>";
      });
      html += "</div>";
      host.innerHTML = html;
    }

    function renderFertility() {
      const host = byId("FertilitySection");
      const mine = me();
      const bigCounts = {};
      if (mine) {
        Object.keys(mine.board || {}).forEach((key) => {
          if (mine.board[key] !== "big") return;
          const parts = key.split(",");
          const biome = cellBiome(Number(parts[0]), Number(parts[1]));
          if (biome) bigCounts[biome] = (bigCounts[biome] || 0) + 1;
        });
      }
      let html = `<div class="ev-caption"><span>` + t("肥力区", "Fertility zone") + "</span><span>" + t("终局：大树 × 肥力", "End game: Big Trees × fertility") + "</span></div>";
      info.boardBiomes.forEach((id) => {
        const biome = biomeEntry(id);
        const entry = (view.fertility && view.fertility[id]) || { value: 0, cards: [] };
        const big = bigCounts[id] || 0;
        html += `<div class="ev-fert-row"><span class="ev-fert-swatch" style="background:` + tint(biome.color, 0.55) + `">` + biome.emoji + "</span>"
          + `<span class="ev-fert-name">` + esc(biomeName(id)) + `</span><span class="ev-fert-value">🌸 ` + entry.value + "</span>";
        if (big > 0) {
          html += `<span class="ev-fert-note">` + t("你有 " + big + " 棵大树 → " + (big * entry.value) + " 分",
            big + " Big Trees of yours → " + (big * entry.value) + " pts") + "</span>";
        }
        html += "</div>";
      });
      host.innerHTML = html;
    }

    function playerStatus(player) {
      if (player.virtual) return t("只负责抽牌", "drafts only");
      if (view.phase === "draft") return view.draft_turn === player.player_id ? t("正在选牌", "picking") : "";
      if (view.phase === "action") return player.done ? t("已完成", "done") : t("行动中", "acting");
      if (view.phase === "round_end" || view.phase === "final_review") return player.ready ? t("已确认", "confirmed") : t("待确认", "to confirm");
      return "";
    }

    function marker(index) {
      return `<span class="ev-marker" style="color:` + MARKER_COLORS[index % MARKER_COLORS.length] + `">` + MARKERS[index % MARKERS.length] + "</span>";
    }

    function renderPlayers() {
      const host = byId("PlayersSection");
      let html = `<div class="ev-caption"><span>` + t("玩家", "Players") + "</span></div>";
      (view.players || []).forEach((player, index) => {
        const sub = [];
        if (player.is_first) sub.push("⭐ " + t("先手", "first"));
        if (player.card) sub.push(biomeEmoji(player.card.biome) + powerEmoji(player.card.power));
        const status = playerStatus(player);
        if (status) sub.push(status);
        if (!player.virtual) sub.push("☀️ " + player.light_now + " 🌲 " + player.forest_now);
        html += `<div class="ev-player-row` + (player.player_id === view.you ? " is-me" : "") + `">` + marker(index)
          + `<span class="ev-player-name">` + esc(player.name) + (player.is_bot && !player.virtual ? " 🤖" : "") + "</span>"
          + `<span class="ev-player-score">` + player.score + "</span>"
          + `<span class="ev-player-sub">` + sub.map((part) => "<span>" + esc(part) + "</span>").join("") + "</span></div>";
      });
      host.innerHTML = html;
    }

    function leftoverText(item) {
      const name = biomeName(item.biome);
      const icons = item.icons || {};
      if (icons.type === "fertility") {
        return t("剩下的是" + name + "卡：肥力(🌸) +" + icons.count + "。", "Leftover " + name + " card: fertility(🌸) +" + icons.count + ".");
      }
      if (icons.type === "aridity") {
        return item.flipped
          ? t("剩下的是" + name + "干旱卡(💀)：肥力区最上面一张被翻面作废。", "Leftover " + name + " aridity card(💀): the top fertility card was flipped face down.")
          : t("剩下的是" + name + "干旱卡(💀)。", "Leftover " + name + " aridity card(💀).");
      }
      return t("剩下的是" + name + "卡：进弃牌堆。", "Leftover " + name + " card: discarded.");
    }

    function logText(entry) {
      const who = entry.player_id ? playerName(entry.player_id) : "";
      if (entry.kind === "draft") {
        return who + " → " + biomeEmoji(entry.biome) + " " + biomeName(entry.biome) + " · " + powerEmoji(entry.power);
      }
      if (entry.kind === "act") {
        return who + " " + t("行动", "action") + " " + entry.action + " 🌱" + ((entry.sprouts || []).length) + " 🌳" + ((entry.grows || []).length);
      }
      if (entry.kind === "power") {
        return who + " " + powerEmoji(entry.power) + " " + powerName(entry.power) + " Lv." + entry.level;
      }
      if (entry.kind === "bud") return who + " 🌼 +" + entry.points;
      if (entry.kind === "leftover") return leftoverText(entry);
      if (entry.kind === "season") return seasonName(info.seasons[entry.season]) + " " + t("季末结算", "season scoring");
      if (entry.kind === "final") return t("终局结算", "final scoring");
      return entry.kind || "";
    }

    function renderLog() {
      const host = byId("Log");
      const entries = (view.log || []).slice(-40).reverse();
      host.innerHTML = entries.map((entry) => "<li>" + esc(logText(entry)) + "</li>").join("");
    }

    // ---- review dialog -----------------------------------------------------
    function recapHtml(summary) {
      let html = "";
      (summary.players || []).forEach((entry, index) => {
        const player = playerRow(entry.player_id);
        const name = player ? player.name : entry.player_id;
        const card = entry.card
          ? biomeEmoji(entry.card.biome) + " " + esc(biomeName(entry.card.biome)) + " · " + powerEmoji(entry.card.power) + " " + esc(powerName(entry.card.power))
          : "—";
        const parts = [];
        if (entry.action) parts.push(t("行动 ", "Action ") + entry.action);
        const sprouts = entry.effects && entry.effects.sprouts ? entry.effects.sprouts.length : 0;
        const grows = entry.effects && entry.effects.grows ? entry.effects.grows.length : 0;
        if (sprouts) parts.push("🌱×" + sprouts);
        if (grows) parts.push(t("生长×", "growth×") + grows);
        (entry.power || []).forEach((record) => {
          parts.push(powerEmoji(record.power) + " " + powerName(record.power) + " Lv." + record.level);
          if (record.points) parts.push("+" + record.points);
        });
        if (entry.bud_points) parts.push("🌼 +" + entry.bud_points);
        html += `<div class="ev-recap-row` + (entry.player_id === view.you ? " is-me" : "") + `"><strong>` + marker(index) + " " + esc(name) + "</strong>"
          + "<span>" + card + `</span><span class="ev-recap-detail">` + esc(parts.join(" · ")) + "</span></div>";
      });
      (summary.leftover || []).forEach((item) => { html += `<p class="ev-note">` + esc(leftoverText(item)) + "</p>"; });
      return html;
    }

    function seasonTable(report) {
      const rows = (view.players || []).filter((player) => !player.virtual).map((player, index) => {
        const entry = (report.players && report.players[player.player_id]) || {};
        const score = entry.score == null ? player.score : entry.score;
        return `<tr class="` + (player.player_id === view.you ? "is-me" : "") + `"><th>` + marker(index) + " " + esc(player.name) + "</th>"
          + `<td class="ev-num">` + (entry.light_points || 0) + `</td><td class="ev-num">` + (entry.forest_points || 0) + "</td>"
          + `<td class="ev-num">+` + (entry.gain || 0) + `</td><td class="ev-num"><strong>` + score + "</strong></td></tr>";
      }).join("");
      return "<h4>" + t("季末得分", "Season scoring") + `</h4><table class="ev-table"><thead><tr><th>` + t("玩家", "Player")
        + `</th><th class="ev-num">☀️</th><th class="ev-num">🌲</th><th class="ev-num">` + t("本季", "Gain")
        + `</th><th class="ev-num">` + t("总分", "Total") + "</th></tr></thead><tbody>" + rows + "</tbody></table>";
    }

    function finalHtml() {
      const winners = view.winners || [];
      const lines = [];
      if (winners.length) {
        lines.push(`<p class="ev-winner">🏆 ` + esc(winners.map((id) => playerName(id)).join(", ")) + "</p>");
      }
      (view.players || []).filter((player) => !player.virtual).forEach((player, index) => {
        const report = view.final_report && view.final_report[player.player_id];
        if (!report) return;
        const rows = ["<tr><th>" + t("起始顺位分", "Start points") + `</th><td class="ev-num">` + report.start_points + "</td></tr>"];
        (report.history || []).forEach((entry) => {
          rows.push("<tr><th>" + esc(seasonName(info.seasons[entry.season])) + `</th><td class="ev-num">☀️ ` + entry.light + " · 🌲 " + entry.forest + " · 🌼 " + entry.bud + "</td></tr>");
        });
        rows.push("<tr><th>" + t("终局肥力分", "Fertility points") + `</th><td class="ev-num">` + report.fertility_points + "</td></tr>");
        rows.push("<tr><th><strong>" + t("总分", "Total") + `</strong></th><td class="ev-num"><strong>` + report.total + "</strong></td></tr>");
        const detail = (report.biomes || []).filter((entry) => entry.points > 0)
          .map((entry) => biomeEmoji(entry.biome) + " " + entry.fertility + "×" + entry.big_trees + "=" + entry.points).join(" · ");
        const rank = report.rank
          ? `<p class="ev-note">` + t("单人段位", "Solo rank") + ": " + esc(report.rank.name[lang()] || report.rank.name.en) + "</p>"
          : "";
        lines.push("<h4>" + marker(index) + " " + esc(player.name) + (winners.includes(player.player_id) ? " 🏆" : "") + "</h4>"
          + `<table class="ev-table"><tbody>` + rows.join("") + "</tbody></table>"
          + (detail ? `<p class="ev-note">` + t("肥力明细", "Fertility detail") + ": " + detail + "</p>" : "") + rank);
      });
      return lines.join("");
    }

    function reviewContent() {
      const summary = view.summary;
      let title = "";
      let body = "";
      if (view.phase === "round_end" && summary) {
        const season = summary.season_report;
        title = season
          ? seasonName(info.seasons[summary.season]) + t("季末结算", " season scoring")
          : t("第 " + summary.round + " 轮小结", "Round " + summary.round + " recap");
        body += recapHtml(summary);
        if (season) body += seasonTable(season);
        body += `<p class="ev-note">⭐ ` + t("下一轮先手：", "First player next round: ") + esc(playerName(summary.next_first)) + "</p>";
      } else {
        title = t("终局得分", "Final results");
        body += finalHtml();
        if (summary) {
          body += "<details><summary>" + t("最后一轮小结", "Last round recap") + "</summary>" + recapHtml(summary)
            + (summary.season_report ? seasonTable(summary.season_report) : "") + "</details>";
        }
      }
      const real = (view.players || []).filter((player) => !player.virtual);
      const ready = real.filter((player) => player.ready).length;
      const progress = t("已确认 " + ready + "/" + real.length, ready + "/" + real.length + " confirmed");
      let buttons = "";
      if (view.phase === "round_end" && can("next_round")) {
        buttons = `<button type="button" class="ev-btn ev-btn-primary" data-ev-next="1" ` + EXPLAIN_ATTR + `="next_round">` + t("下一轮", "Next Round") + "</button>";
      } else if (view.phase === "final_review" && can("confirm_end")) {
        buttons = `<button type="button" class="ev-btn ev-btn-primary" data-ev-confirm="1" ` + EXPLAIN_ATTR + `="confirm_end">` + t("确认结果", "Confirm results") + "</button>";
      } else if (view.game_over) {
        buttons = `<button type="button" class="ev-btn ev-btn-primary" data-ev-again="1" ` + EXPLAIN_ATTR + `="play_again">` + t("再来一局", "Play Again") + "</button>";
      }
      return { title: title, body: body, progress: progress, buttons: buttons };
    }

    function renderReview(force) {
      const dialog = byId("Review");
      if (!dialog) return;
      if (!view || !REVIEW_PHASES.includes(view.phase)) {
        if (dialog.open) dialog.close();
        dialog.replaceChildren();
        reviewSignature = null;
        return;
      }
      const signature = [view.phase, view.step, (view.ready || []).length, view.game_over, lang()].join(":");
      if (!force && signature === reviewSignature) return;
      reviewSignature = signature;
      const content = reviewContent();
      dialog.innerHTML = `<div class="ev-review-head"><h3>` + esc(content.title) + `</h3><button type="button" class="ev-btn" data-ev-close-review="1" `
        + EXPLAIN_ATTR + `="close_review">Close</button></div><div class="ev-review-body">` + content.body + "</div>"
        + `<div class="ev-review-foot"><span class="ev-muted">` + esc(content.progress) + `</span><div class="ev-plan-buttons">` + content.buttons + "</div></div>";
    }

    function openReview() {
      const dialog = byId("Review");
      if (!dialog || !view || !REVIEW_PHASES.includes(view.phase)) return;
      renderReview(true);
      if (!dialog.open) dialog.showModal();
    }

    function updateTurnCue() {
      const needs = Boolean(view && !inFlight && !view.game_over && (view.legal_actions || []).length);
      const controls = document.getElementById("roomControlsPanel");
      if (controls) controls.classList.toggle("evergreen-turn", needs);
    }

    function render() {
      if (!view) return;
      syncInfo();
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Main").classList.toggle("is-action", view.phase !== "draft");
      byId("ResultsBtn").classList.toggle("hidden", !REVIEW_PHASES.includes(view.phase));
      renderStatus();
      renderBoardHead();
      renderBoard();
      renderMarket();
      renderActionBar();
      renderCardSection();
      renderFertility();
      renderPlayers();
      renderLog();
      renderReview(false);
      updateTurnCue();
      hintWidget.refresh();
      if (explain.refresh) explain.refresh();
    }

    // ---- state plumbing ----------------------------------------------------
    // Only the viewer's own choices invalidate a half-built plan. Other players
    // acting bumps `step` too, and that must not wipe the cells already picked.
    function ownSignature(incoming) {
      const mine = (incoming.players || []).find((player) => player.player_id === incoming.you) || null;
      return JSON.stringify({
        phase: incoming.phase,
        round: incoming.round,
        season: incoming.season,
        you: incoming.you,
        legal: incoming.legal_actions || [],
        done: mine ? mine.done : null,
        card: mine ? mine.card : null,
        options: mine ? mine.options : null
      });
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const incoming = data.view;
      const roomChanged = activeRoom !== data.room_id;
      const viewerChanged = Boolean(view && view.you !== incoming.you);
      const signature = ownSignature(incoming);
      const planChanged = signature !== planSignature;
      planSignature = signature;
      if (roomChanged || viewerChanged) hintWidget.close();
      if (roomChanged || viewerChanged || planChanged) {
        mode = null;
        pending = emptyPending();
        maskUid = null;
        highlightUid = null;
        retryAction = null;
      }
      activeRoom = data.room_id;
      view = incoming;
      inFlight = false;
      flashText = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTip();
      syncInfo();
      const phaseChanged = roomChanged || viewerChanged || lastPhase !== incoming.phase;
      lastPhase = incoming.phase;
      render();
      if (phaseChanged && REVIEW_PHASES.includes(incoming.phase)) openReview();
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
      mode = null;
      pending = emptyPending();
      maskUid = null;
      highlightUid = null;
      lastPhase = null;
      reviewSignature = null;
      planSignature = null;
      retryAction = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      clearTimeout(highlightTimer);
      const controls = document.getElementById("roomControlsPanel");
      if (controls) controls.classList.remove("evergreen-turn");
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
      ["Board", "BoardHead", "MarketSection", "ActionBar", "CardSection", "FertilitySection", "PlayersSection", "Log"].forEach((suffix) => {
        const node = byId(suffix);
        if (node) node.replaceChildren();
      });
    }

    function syncConfig(room) {
      if (!room || room.room_id === configRoom) return;
      configRoom = room.room_id;
      const config = room.game_config || {};
      const sun = document.getElementById("evergreenSunSelect");
      const seed = document.getElementById("evergreenSeedInput");
      if (sun && config.sun) sun.value = String(config.sun);
      if (seed) seed.value = config.seed == null ? "" : String(config.seed);
    }

    function updateConfigUI() {
      const box = document.getElementById("evergreenConfigBox");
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
    byId("MarketSection").addEventListener("click", (event) => {
      const take = event.target.closest("[data-ev-take]");
      if (take) {
        send({ type: "draft", card: take.dataset.evTake });
        return;
      }
      if (event.target.closest("[data-ev-cancel]")) {
        maskUid = null;
        render();
        return;
      }
      const card = event.target.closest("[data-ev-card]");
      if (!card) return;
      const item = (view && view.market ? view.market : []).find((entry) => entry.uid === card.dataset.evCard);
      if (!item || item.taken_by) return;
      if (!can("draft")) {
        flash(t("还没轮到你选牌。", "It is not your pick yet."));
        return;
      }
      maskUid = maskUid === item.uid ? null : item.uid;
      render();
    });
    byId("MarketSection").addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest("[data-ev-card]");
      if (!card || event.target.closest("button")) return;
      event.preventDefault();
      card.click();
    });

    byId("Board").addEventListener("click", (event) => {
      const cell = event.target.closest("[data-ev-cell]");
      if (!cell) return;
      const parts = cell.dataset.evCell.split(",");
      onCellClick(Number(parts[0]), Number(parts[1]));
    });

    const reviewDialog = byId("Review");
    reviewDialog.addEventListener("click", (event) => {
      if (event.target === reviewDialog || event.target.closest("[data-ev-close-review]")) {
        reviewDialog.close();
        return;
      }
      if (event.target.closest("[data-ev-next]")) send({ type: "next_round" });
      else if (event.target.closest("[data-ev-confirm]")) send({ type: "confirm_end" });
      else if (event.target.closest("[data-ev-again]")) playAgain();
    });
    byId("ResultsBtn").addEventListener("click", openReview);

    byId("HintBtn")?.addEventListener("click", () => hintWidget.open());
    byId("HelpBtn")?.addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn")?.addEventListener("click", () => { hintWidget.close(); hideTip(); explain.toggle(); });

    panel.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === "touch" };
      suppressClick = false;
    });
    document.addEventListener("pointermove", (event) => {
      if (gesture && gesture.id === event.pointerId
        && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved) {
        const node = event.target.closest ? event.target.closest("[data-ev-tip]") : null;
        if (node && panel.contains(node) && !isInteractive(event.target)) showTip(node);
        else if (isInteractive(event.target)) hideTip();
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture && gesture.moved); gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (mode && !event.target.closest("#evergreenBoard, #evergreenActionBar")) cancelMode();
      if (maskUid && !event.target.closest("#evergreenMarketSection")) {
        maskUid = null;
        render();
      }
    }, true);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest ? event.target.closest("[data-ev-tip]") : null;
      if (node && panel.contains(node) && !isInteractive(event.target)) showTip(node);
      else if (isInteractive(event.target)) hideTip();
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest ? event.target.closest("[data-ev-tip]") : null;
      if (node && panel.contains(node) && !isInteractive(event.target)) showTip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen() || help.isOpen() || (reviewDialog && reviewDialog.open)) return;
      hideTip();
      if (mode) cancelMode();
      else if (maskUid) {
        maskUid = null;
        render();
      }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);

    if (sock) {
      sock.on("room:state", syncRoom);
      sock.on("system:error", (payload) => {
        if (!inFlight && !retryAction) return;
        inFlight = false;
        clearTimeout(requestTimer);
        const message = payload && typeof payload === "object" ? payload.message : payload;
        if (retryAction && STALE_REPLY.test(String(message || "")) && retryAction.tries < 2) {
          // The state carrying the fresh step may still be on its way, so wait
          // a moment and resend with whatever step the view has by then.
          const pendingRetry = retryAction;
          setTimeout(() => {
            if (retryAction !== pendingRetry || inFlight || !view) return;
            if (!retryStaleDecision()) {
              retryAction = null;
              flash(String(message));
              render();
            }
          }, 500);
          return;
        }
        retryAction = null;
        if (message) flash(String(message));
        if (view) render();
      });
    }

    window.renderEvergreenGameState = renderState;
    window.showEvergreenHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      const shell = panel.closest(".game-panel");
      if (shell) shell.classList.toggle("ev-active", Boolean(visible));
      if (!visible) reset();
      updateConfigUI();
    };
    window.getEvergreenConfig = () => {
      const sun = document.getElementById("evergreenSunSelect");
      const seedInput = document.getElementById("evergreenSeedInput");
      const config = { sun: sun && sun.value ? sun.value : "N" };
      const seed = seedInput ? parseInt(seedInput.value, 10) : NaN;
      if (Number.isFinite(seed)) config.seed = seed;
      return config;
    };
    window.updateEvergreenConfigUI = updateConfigUI;
    window.evergreenDebug = {
      snapshot: () => ({
        step: view ? view.step : null,
        phase: view ? view.phase : null,
        season: view ? view.season : null,
        round: view ? view.round : null,
        you: view ? view.you : null,
        legal: view ? (view.legal_actions || []) : [],
        mode: mode ? { kind: mode.kind, action: mode.action || null } : null,
        pending: { sprouts: pending.sprouts.length, grows: pending.grows.length, cells: pending.cells.length, lakes: pending.lakes.length },
        maskUid: maskUid,
        inFlight: inFlight,
        reviewOpen: Boolean(reviewDialog && reviewDialog.open),
        gameOver: Boolean(view && view.game_over),
        winners: view ? (view.winners || []) : [],
        players: view ? (view.players || []).map((player) => ({ id: player.player_id, name: player.name, score: player.score, done: player.done, ready: player.ready, isBot: player.is_bot })) : []
      }),
      selectAction: selectAction,
      selectPower: selectPower,
      confirmPlan: confirmPlan,
      cancelMode: cancelMode,
      openReview: openReview,
      targetKind: targetKind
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
