(function () {
  "use strict";
  const GAME_ID = "new_york_zoo";
  const PREFIX = "newYorkZoo";
  const ATTR = "data-nyz-explain";
  const SEAT_COLORS = ["#d9483b", "#2f6fd0", "#3a9a56", "#d99a1c", "#8a56c4"];
  const SEAT_SHAPES = ["circle", "square", "triangle", "diamond", "hexagon"];
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function escape(value) {
    const text = value === null || value === undefined ? "" : String(value);
    let out = "";
    for (let index = 0; index < text.length; index += 1) {
      const character = text.charAt(index);
      out += ESCAPES[character] || character;
    }
    return out;
  }

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "纽约动物园", en: "New York Zoo" },
    basic: {
      win: {
        zh: "最先用围栏板块和景点板块把建设区每一格都盖满的人获胜。主行动里盖满会立刻获胜，繁殖阶段有多人同时盖满时，动物更多的一方获胜。",
        en: "The first player to cover every cell of their construction area with enclosures and attractions wins. Filling it during a main action wins at once, and if several players fill it during breeding the one with more animals wins.",
      },
      turn: {
        zh: "轮到你时先把大象（🐘）顺时针走 1 到 4 步，3 人或 5 人局只能走 1 到 3 步。停在板块槽就拿围栏板块，停在蓝色动物格就拿 2 只动物或任选 1 只。",
        en: "On your turn move the elephant (🐘) 1 to 4 spaces clockwise, or 1 to 3 spaces in a 3 or 5 player game. Stop on a tile slot to take an enclosure, or on a blue animal space to take 2 animals or any 1 animal.",
      },
      key: {
        zh: "新围栏必须立刻放进 1 到 2 只同种动物。围栏被动物填满时动物全部退回，可以换一块景点（🎡）板块补上最后的洞。",
        en: "A new enclosure must immediately hold 1 or 2 animals of one species. When an enclosure is full its animals go back to the supply and you take an attraction (🎡) tile to plug the last gaps.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>所有玩家按座位轮流行动，每个回合分成三步。</p><ol><li>移动大象（🐘）。只能顺时针前进，不能原地不动。没有板块的空槽和繁殖线都不计步，也不能停在空格上。</li><li>主行动。停在板块槽就拿最上面那块围栏板块，停在蓝色动物格就拿格子上画的 2 只动物，或者任选 1 只。</li><li>繁殖。如果大象跨过了带物种图标的繁殖线，所有玩家依次让对应物种繁殖。</li></ol><p>行动条上有 15 个板块槽，每个槽叠着 3 块板块，从大到小往下拿，所以越到后面板块越小。</p><p>操作时主要看这几个位置，编号和下图一致。</p><figure class='nyz-help-figure'><img src='/static/assets/new_york_zoo/help-flow.png?v=2' width='780' height='1322' alt='手机版界面的六个位置：1 行动条，2 动物园建设区，3 小屋，4 浮动工具条，5 行动区，6 玩家栏。' loading='lazy'><figcaption>① 行动条：大象（🐘）在上面移动，停在哪个分区就做哪种行动。② 动物园：浅色格子是建设区，左上角斜纹是谷仓，放板块时要避开。③ 小屋：每间住 1 只动物，用来周转。④ 浮动工具条：选中分区或板块后出现在旁边，用来移动、旋转、翻转和确认。⑤ 行动区：只显示当前这一步需要做的决定。⑥ 玩家栏：显示每个人的空格数和动物数，点一下可以看别人的动物园。</figcaption></figure>",
          en: "<p>Players act in seat order and every turn has three steps.</p><ol><li>Move the elephant (🐘). It only moves clockwise and must move at least once. Empty tile slots and breeding lines do not count as spaces and you cannot stop on an empty slot.</li><li>Main action. Stop on a tile slot to take the top enclosure tile, or on a blue animal space to take the 2 animals shown there or any 1 animal instead.</li><li>Breeding. If the elephant crossed a breeding line with its animal icon, every player breeds that species in turn.</li></ol><p>The action strip has 15 tile slots with 3 tiles each. Big tiles sit on top, so tiles get smaller as the game goes on.</p><p>These are the places you use while playing. The numbers match the picture below.</p><figure class='nyz-help-figure'><img src='/static/assets/new_york_zoo/help-flow.png?v=2' width='780' height='1322' alt='Phone layout with six numbered areas: 1 action strip, 2 zoo construction area, 3 houses, 4 floating toolbar, 5 action area, 6 player bar.' loading='lazy'><figcaption>① Action strip: the elephant (🐘) moves here, and the zone it stops on decides your action. ② Zoo: light cells are the construction area and the hatched corner is the barn, which tiles must avoid. ③ Houses: each holds 1 animal for temporary storage. ④ Floating toolbar: appears next to the zone or tile you picked so you can move, rotate, flip and confirm. ⑤ Action area: shows only the decision for the current step. ⑥ Player bar: empty cells and animal totals, and a tap shows another player's zoo.</figcaption></figure>",
        },
      },
      {
        id: "animals",
        label: { zh: "动物", en: "Animals" },
        html: {
          zh: "<ul><li>每个围栏只能养一种动物，每格住 1 只。</li><li>每次行动里，单个围栏最多新增 2 只动物，这 2 只可以来自新围栏的初始放置、动物格、小屋补员或繁殖。</li><li>每往围栏里放 1 只动物，都可以再从自己的小屋（🏠）里补 1 只同种动物进同一个围栏，只要还有空位并且不超过上限。</li><li>新围栏的 1 到 2 只动物可以来自小屋，也可以来自别的围栏，但被拿走的围栏至少要留下 1 只。</li><li>没有任何可移动的动物时不能拿围栏板块，只能去动物格。</li></ul>",
          en: "<ul><li>Each enclosure holds one species, with 1 animal per cell.</li><li>During one action a single enclosure can gain at most 2 animals. That includes animals from a new enclosure, an animal space, a house and breeding.</li><li>Each time you put 1 animal into an enclosure you may add 1 more animal of the same species from your own house (🏠) into that enclosure, if there is room and the limit allows it.</li><li>The 1 or 2 animals for a new enclosure may come from houses or from other enclosures, but an enclosure you take from must keep at least 1 animal.</li><li>If you have no animal to move in, you cannot take an enclosure tile and must go to an animal space instead.</li></ul>",
        },
      },
      {
        id: "enclosures",
        label: { zh: "围栏与景点", en: "Enclosures and attractions" },
        html: {
          zh: "<p>围栏板块可以任意旋转和翻转，不用贴着已有板块放，但不能重叠，也不能伸到建设区外面。板块放好以后不能再移动。</p><p>围栏一旦被动物填满就立刻结算。围栏里的动物全部退回供应堆，如果小屋（🏠）有空位，可以留下 1 只放进小屋。然后从公共景点（🎡）堆里任选 1 块放进建设区。1 格景点不限量，其余尺寸用完就没有了。</p><p>景点不养动物，纯粹用来盖格子。大的景点很抢手，越早换到越划算。</p>",
          en: "<p>Enclosure tiles may be rotated and flipped freely. They do not have to touch existing tiles, but they may not overlap or stick out of the construction area. Once placed, a tile cannot move.</p><p>As soon as an enclosure is full of animals it scores. All animals in it return to the supply, and if a house (🏠) is free you may keep exactly 1 of them there. Then choose any 1 attraction (🎡) from the shared supply and place it in your construction area. One-cell attractions are unlimited, while the larger sizes are gone once taken.</p><p>Attractions hold no animals. They only cover cells, and the big ones are worth grabbing early.</p>",
        },
      },
      {
        id: "breeding",
        label: { zh: "繁殖", en: "Breeding" },
        html: {
          zh: "<p>大象跨过繁殖线后，先完成自己的主行动，再按顺时针顺序让所有玩家繁殖，起始玩家是触发繁殖的人。</p><ul><li>某个围栏里至少有 2 只对应物种并且还有空位，就可以在这个围栏里得到 1 只幼崽（🐣）。每次繁殖最多选 2 个围栏，也可以放弃。</li><li>每个有幼崽的围栏都可以再从小屋补 1 只同种动物。</li><li>2 人或 3 人局有奖励繁殖。只要这次至少拿到 1 只幼崽，就能在另一个围栏里再得 1 只幼崽，物种不限。</li><li>先结算正常繁殖并检查围栏是否填满，再结算奖励繁殖并再次检查。</li></ul>",
          en: "<p>After the elephant crosses a breeding line the active player finishes the main action first. Then every player breeds, clockwise, starting with the player who triggered it.</p><ul><li>An enclosure with at least 2 animals of that species and a free cell gains 1 offspring (🐣). You may breed in up to 2 enclosures, and you may also decline.</li><li>Each enclosure with offspring may also take 1 animal of the same species from one of your houses.</li><li>In a 2 or 3 player game there is a bonus breeding. If you received at least 1 offspring, you gain 1 more offspring in one other enclosure of any species.</li><li>Normal breeding and its full-enclosure check happen first, then bonus breeding and its own check.</li></ul>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<table><thead><tr><th>项目</th><th>说明</th></tr></thead><tbody><tr><td>盖满建设区</td><td>立刻获胜</td></tr><tr><td>繁殖阶段多人同时盖满</td><td>动物总数更多的一方获胜，平局并列</td></tr><tr><td>每个没盖的空格</td><td>记 1 分罚分，名次按空格从少到多排</td></tr><tr><td>空格相同时</td><td>动物总数更多的一方靠前</td></tr></tbody></table><p>动物总数是围栏里的动物加上小屋里的动物。终局面板会列出每个人的空格、已盖格数、景点数、围栏动物数和小屋动物数，所有人确认之后才能再来一局。</p>",
          en: "<table><thead><tr><th>Item</th><th>Effect</th></tr></thead><tbody><tr><td>Construction area fully covered</td><td>Wins immediately</td></tr><tr><td>Several players finish during breeding</td><td>Most animals wins, ties share the win</td></tr><tr><td>Each uncovered cell</td><td>1 penalty point, fewer empty cells rank higher</td></tr><tr><td>Same number of empty cells</td><td>More animals ranks higher</td></tr></tbody></table><p>Your animal count is the animals in enclosures plus the animals in houses. The final panel lists empty cells, covered cells, attractions, enclosure animals and house animals for every player, and everyone must confirm before a new game starts.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>大块围栏盖得快但填满慢，小围栏容易换到景点（🎡）。前期多拿大块，后期靠景点补洞。</p><p>把同种动物集中在大围栏里，一次繁殖就能推进很多格。</p><p>跨过繁殖线之前，先把对应物种凑到 2 只，这样所有玩家都能受益，你也不吃亏。</p><p>行动条上的板块只会越拿越小，早点规划边角，给 1 格景点留好位置。</p>",
          en: "<p>Big enclosures cover a lot but fill slowly, while small ones score attractions (🎡) quickly. Take big tiles early and rely on attractions for the last gaps.</p><p>Keep one species together in a big enclosure so a single breeding pushes it a long way.</p><p>Before the elephant crosses a breeding line, get 2 animals of that species together. Everyone breeds, so you lose nothing by being ready.</p><p>Tiles on the action strip only get smaller, so plan your corners early and leave room for one-cell attractions.</p>",
        },
      },
    ],
  };

  const explanations = {
    hint: {
      zh: "提示。告诉你现在能做什么、当前局势下先做什么，以及这样做的理由。",
      en: "Hint. Shows what you can do now, what to prioritise in this position and why.",
    },
    recap: {
      zh: "起始围栏摆放结果。快速变体开局时双方同时摆板块，摆完后这里列出每个人摆了几块、盖了多少格，自己那一行加粗。只在第一轮显示。",
      en: "Starting layout recap. In the fast variant both players place starting enclosures at the same time, and this line lists how many tiles and cells each player covered. Your own line is bold. It only shows during round 1.",
    },
    players: {
      zh: "玩家栏。每位玩家用颜色加形状的标记和全名区分，后面是剩余空格数和动物总数。点一个玩家可以查看他的动物园，再点一次回到自动跟随。",
      en: "Player bar. Each player has a colour and shape marker plus their full name, followed by empty cells and total animals. Tap a player to inspect their zoo, tap again to follow the active player.",
    },
    player_chip: {
      zh: "玩家。显示剩余空格数和动物总数。空格少的人离胜利更近，动物总数是繁殖阶段决胜和名次的依据。",
      en: "A player. Shows empty cells and total animals. Fewer empty cells means closer to winning, and total animals break ties in breeding and in the final ranking.",
    },
    strip: {
      zh: "行动条。大象在上面顺时针移动，停在哪个分区就做哪种行动。绿色分区是围栏板块槽，蓝色分区是动物格，槽和格之间的彩色竖条是繁殖线。",
      en: "Action strip. The elephant moves clockwise and the zone it stops on decides your action. Green zones are enclosure tile slots, blue zones are animal spaces, and the coloured bars between them are breeding lines.",
    },
    strip_title: {
      zh: "行动条。轮到你时点一个带步数徽标的高亮分区，大象就会停在那里。数字徽标是这一步要走几格。",
      en: "Action strip. On your turn tap a highlighted zone with a step badge to move the elephant there. The badge shows how many spaces that move takes.",
    },
    zone_patch: {
      zh: "围栏板块槽。停在这里就拿最上面那块围栏板块放进你的建设区。槽里的板块从大到小叠放，数字是还剩几块。",
      en: "Enclosure tile slot. Stop here to take the top enclosure tile and place it in your construction area. Tiles are stacked big to small and the number shows how many are left.",
    },
    zone_animal: {
      zh: "动物格。停在这里可以拿格子上画的 2 只动物，一只一只地放，或者改为任选 1 只任意物种的动物。",
      en: "Animal space. Stop here to take the 2 animals shown, placing them one at a time, or take any 1 animal of any species instead.",
    },
    zone_empty: {
      zh: "空槽。这里的板块已经拿完，大象经过时不计步，也不能停在这里。",
      en: "Empty slot. Its tiles are gone, so the elephant skips it without spending a step and cannot stop here.",
    },
    birth_line: {
      zh: "繁殖线。大象跨过这条线后，所有玩家在主行动结束时让对应物种繁殖。",
      en: "Breeding line. When the elephant crosses it, every player breeds that species after the main action.",
    },
    elephant: {
      zh: "大象。它标出当前行动的位置，2 人或 4 人局最多走 4 步，3 人或 5 人局最多走 3 步。",
      en: "The elephant. It marks the current position. It can move up to 4 spaces in a 2 or 4 player game and up to 3 spaces in a 3 or 5 player game.",
    },
    zoo: {
      zh: "动物园。浅色格子是还要盖住的建设区，绿色块是围栏，黄色块是景点，左上角的斜纹区是谷仓，不能放板块。标签写着围栏里的动物数和格数。",
      en: "The zoo. Light cells are the construction area you still need to cover, green blocks are enclosures, yellow blocks are attractions, and the hatched corner is the barn where tiles cannot go. Labels show animals and size for each enclosure.",
    },
    enclosure: {
      zh: "围栏。标签是物种和“动物数/格数”。围栏只能养一种动物，被填满时动物全部退回并换一块景点板块。",
      en: "An enclosure. The label shows the species and animals out of size. It holds one species only, and when it is full the animals leave and you take an attraction tile.",
    },
    empty_enclosure: {
      zh: "空围栏。还没有动物，或者刚被填满并清空。动物格拿到的任意动物都可以放进来。",
      en: "An empty enclosure. It has no animals yet or was just scored. Any animal from an animal space can go in.",
    },
    attraction: {
      zh: "景点。围栏填满后换来的板块，只用来盖格子，不养动物。",
      en: "An attraction. A tile taken after scoring a full enclosure. It only covers cells and never holds animals.",
    },
    barn: {
      zh: "小屋。每间小屋住 1 只动物，用来周转暂时放不进围栏的动物，也可以在围栏填满时留下 1 只。",
      en: "Houses. Each house holds 1 animal. They store animals that have no enclosure yet and can keep 1 animal when an enclosure scores.",
    },
    house: {
      zh: "小屋。一间住 1 只动物。把动物放进围栏后，可以再从小屋补 1 只同种动物进去。",
      en: "A house. It holds 1 animal. After putting an animal into an enclosure you may add 1 animal of the same species from a house.",
    },
    actions: {
      zh: "行动区。这里只显示当前阶段需要做的决定，比如选动物来源、选繁殖围栏、选景点板块。点周围空白处可以取消当前选择。",
      en: "Action area. It only shows the decision for the current phase, such as animal sources, breeding enclosures or attraction tiles. Tap empty space to clear the current selection.",
    },
    bar: {
      zh: "浮动工具条。放在刚选中的分区、板块或目标旁边，用来移动、旋转、翻转、确认或取消。",
      en: "Floating toolbar. It sits next to the zone, tile or target you picked and lets you move, rotate, flip, confirm or cancel.",
    },
    market: {
      zh: "景点供应。每张卡片是一块景点板块和它的格数，数字是还剩几块，1 格景点不限量。",
      en: "Attraction supply. Each card is an attraction tile with its size, and the number is how many are left. One-cell attractions are unlimited.",
    },
    sources: {
      zh: "动物来源。新围栏必须立刻放进 1 到 2 只同种动物，可以来自小屋或已有 2 只以上动物的围栏。",
      en: "Animal sources. A new enclosure must immediately hold 1 or 2 animals of one species, taken from houses or from enclosures with at least 2 animals.",
    },
    breed: {
      zh: "繁殖围栏。至少有 2 只对应物种且还有空位的围栏可以各得 1 只幼崽，最多选 2 个。",
      en: "Breeding enclosures. Enclosures with at least 2 animals of the species and a free cell each gain 1 offspring. Choose up to 2.",
    },
    bonus_breed: {
      zh: "奖励繁殖。2 人或 3 人局里，只要这次拿到过幼崽，就能在另一个围栏里再得 1 只幼崽，物种不限。",
      en: "Bonus breeding. In a 2 or 3 player game, if you received an offspring you gain 1 more in one other enclosure of any species.",
    },
    keep: {
      zh: "留动物。围栏填满后，如果小屋有空位，可以留下 1 只放进小屋。",
      en: "Keep an animal. When an enclosure scores you may keep exactly 1 of its animals in a free house.",
    },
    acquire: {
      zh: "取得的动物。点动物卡片，再点高亮的小屋或围栏作为去处。",
      en: "Animals you took. Tap an animal card, then tap a highlighted house or enclosure as its destination.",
    },
    any_animal: {
      zh: "任选 1 只。不拿格子上画的 2 只，改为从 5 种动物里任选 1 只。",
      en: "Any 1 animal. Instead of the 2 animals shown, pick any 1 of the 5 species.",
    },
    setup: {
      zh: "起始围栏。快速变体里每人先摆 6 块围栏，不用放动物，可以随时重置重摆。",
      en: "Starting enclosures. In the fast variant each player first places 6 enclosures with no animals. You can reset and rearrange them.",
    },
    log: {
      zh: "日志。按顺序记录每位玩家移动、放置、繁殖和结算的动作，默认收起。",
      en: "Log. A running list of moves, placements, breeding and scoring by every player. Collapsed by default.",
    },
    results: {
      zh: "终局计分。列出每位玩家的名次、已盖格数、剩余空格、罚分、围栏动物、小屋动物和景点数。所有玩家确认后才会出现 Play Again。",
      en: "Final scores. Shows rank, covered cells, empty cells, penalty, enclosure animals, house animals and attractions for every player. Play Again appears only after everyone confirms.",
    },
    score_table: {
      zh: "计分表。每个没盖住的空格记 1 分罚分，名次先比空格再比动物总数。",
      en: "Score table. Each uncovered cell is 1 penalty point, and ranks compare empty cells first and total animals second.",
    },
    confirm_end: {
      zh: "确认最终得分。所有玩家都确认之后才能开始下一局。",
      en: "Confirm final scores. Every player must confirm before a new game can start.",
    },
    play_again: {
      zh: "再来一局。用同样的房间设置重新开始。",
      en: "Play again. Starts a new game with the same room settings.",
    },
  };

  function shapeCells(base, rotation, flip) {
    let result = base.map(([row, col]) => (flip ? [row, -col] : [row, col]));
    const turns = ((rotation % 4) + 4) % 4;
    for (let index = 0; index < turns; index += 1) result = result.map(([row, col]) => [col, -row]);
    const minRow = Math.min(...result.map((cell) => cell[0]));
    const minCol = Math.min(...result.map((cell) => cell[1]));
    return result
      .map(([row, col]) => [row - minRow, col - minCol])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }

  function shapeBox(cells) {
    return {
      height: Math.max(...cells.map((cell) => cell[0])) + 1,
      width: Math.max(...cells.map((cell) => cell[1])) + 1,
    };
  }

  function bbox(cells) {
    const rows = cells.map((cell) => cell[0]);
    const cols = cells.map((cell) => cell[1]);
    return { minRow: Math.min(...rows), maxRow: Math.max(...rows), minCol: Math.min(...cols), maxCol: Math.max(...cols) };
  }

  function inArea(player, row, col) {
    if (row < 0 || row >= player.rows || col < 0 || col >= player.cols) return false;
    if (row < player.filler.length && col < player.filler[row]) return false;
    return !player.grid[row + "," + col];
  }

  function firstLegalSpot(player, base) {
    const seen = new Set();
    for (const flip of [false, true]) {
      for (let rotation = 0; rotation < 4; rotation += 1) {
        const shape = shapeCells(base, rotation, flip);
        const signature = JSON.stringify(shape);
        if (seen.has(signature)) continue;
        seen.add(signature);
        const box = shapeBox(shape);
        for (let row = 0; row <= player.rows - box.height; row += 1) {
          for (let col = 0; col <= player.cols - box.width; col += 1) {
            if (shape.every(([dr, dc]) => inArea(player, row + dr, col + dc))) {
              return { row: row, col: col, rotation: rotation, flip: flip };
            }
          }
        }
      }
    }
    return null;
  }

  function miniShape(cells, sizePx, color) {
    const maxRow = Math.max(...cells.map((cell) => cell[0]));
    const maxCol = Math.max(...cells.map((cell) => cell[1]));
    const on = new Set(cells.map((cell) => cell[0] + "," + cell[1]));
    let html = '<span class="nyz-mini" style="--nyz-mini-cols:' + (maxCol + 1) + ";--nyz-mini-cell:var(--nyz-mini-base," + sizePx + "px)"
      + (color ? ";--nyz-mini-color:" + color : "") + '">';
    for (let row = 0; row <= maxRow; row += 1) {
      for (let col = 0; col <= maxCol; col += 1) {
        html += '<i class="nyz-mini-cell' + (on.has(row + "," + col) ? " is-on" : "") + '"></i>';
      }
    }
    return html + "</span>";
  }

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
    let sel = null;
    let focus = null;
    let follow = true;
    let barActions = [];
    let barAnchor = null;
    let configSignature = null;

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-nyz-explain",
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      render: (language) => hintContent(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const lang = () => (typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh");
    const t = (zhText, enText) => (lang() === "en" ? enText : zhText);
    const sessionReady = () => !(typeof roomSessionReady !== "undefined" && !roomSessionReady);
    const statics = () => (view ? view.static : null);
    const me = () => (view ? view.players.find((member) => member.player_id === view.you) || null : null);
    const playerById = (id) => (view ? view.players.find((member) => member.player_id === id) || null : null);
    const nameOf = (id) => { const member = playerById(id); return member ? member.name : "Player"; };
    const can = (kind) => !busy && !!view && sessionReady() && view.legal_actions.includes(kind);
    const speciesInfo = (id) => {
      const list = statics() ? statics().species : [];
      return list.find((entry) => entry.id === id) || { id: id, emoji: "❔", color: "#888", shape: "circle", name_en: id, name_zh: id };
    };
    const speciesEmoji = (id) => speciesInfo(id).emoji;
    const speciesColor = (id) => speciesInfo(id).color;
    const speciesName = (id) => { const info = speciesInfo(id); return lang() === "en" ? info.name_en : info.name_zh; };
    const seatMark = (player) => '<span class="nyz-mark shape-' + SEAT_SHAPES[(player.seat - 1) % 5] + '" style="--nyz-mark:' + SEAT_COLORS[(player.seat - 1) % 5] + '" aria-hidden="true"></span>';

    function focusId() {
      if (!view) return null;
      if (view.you && view.active === view.you) return view.you;
      if (!follow && focus && playerById(focus)) return focus;
      return view.active || view.you || view.order[0];
    }

    function targetsFor(species) {
      const map = (view && view.options && view.options.targets) || {};
      return map[species] || [];
    }

    function sourceKey(source) {
      return source.kind + ":" + (source.kind === "house" ? source.index : source.uid);
    }

    function supplementHouses(species, uid) {
      const player = me();
      if (!player) return [];
      const record = player.enclosures[uid];
      if (!record) return [];
      const added = ((view.turn && view.turn.added) || {})[uid] || 0;
      if (added > 0 || record.count + 2 > record.size) return [];
      return player.houses.map((animal, index) => (animal === species ? index : -1)).filter((index) => index >= 0);
    }

    function highlights(player) {
      const out = {
        encTarget: new Set(), encChosen: null, encSource: new Set(), encPicked: new Set(), encBreed: new Set(),
        houseTarget: new Set(), houseChosen: null, houseSource: new Set(), housePicked: new Set(),
      };
      if (!sel || !view || player.player_id !== view.you) return out;
      if (sel.kind === "acquire" && sel.animal) {
        targetsFor(sel.animal).forEach((target) => {
          if (target.kind === "house") out.houseTarget.add(target.index);
          else out.encTarget.add(target.uid);
        });
        if (sel.target) {
          if (sel.target.kind === "house") out.houseChosen = sel.target.index;
          else out.encChosen = sel.target.uid;
        }
      } else if (sel.kind === "populate") {
        (view.options.sources || []).forEach((source) => {
          if (source.kind === "house") out.houseSource.add(source.index);
          else out.encSource.add(source.uid);
        });
        sel.sources.forEach((source) => {
          if (source.kind === "house") out.housePicked.add(source.index);
          else out.encPicked.add(source.uid);
        });
      } else if (sel.kind === "breed") {
        (view.options.targets || []).forEach((uid) => out.encBreed.add(uid));
        sel.picks.forEach((pick) => out.encPicked.add(pick.uid));
      } else if (sel.kind === "bonus") {
        (view.options.targets || []).forEach((uid) => out.encBreed.add(uid));
        if (sel.uid) out.encPicked.add(sel.uid);
      } else if (sel.kind === "keep") {
        (view.options.houses || []).forEach((index) => out.houseTarget.add(index));
        if (sel.house !== null && sel.house !== undefined) out.houseChosen = sel.house;
      }
      return out;
    }

    function ghostCells() {
      if (!sel || sel.kind !== "tile") return [];
      return shapeCells(sel.base, sel.rotation, sel.flip).map(([row, col]) => [row + sel.row, col + sel.col]);
    }

    function ghostValid(player, cells) {
      return cells.length > 0 && cells.every(([row, col]) => inArea(player, row, col));
    }

    function clampGhost() {
      if (!sel || sel.kind !== "tile") return;
      const player = me();
      if (!player) return;
      const box = shapeBox(shapeCells(sel.base, sel.rotation, sel.flip));
      sel.row = Math.max(0, Math.min(player.rows - box.height, sel.row));
      sel.col = Math.max(0, Math.min(player.cols - box.width, sel.col));
    }

    function startGhost(tileId, actionType, base) {
      const player = me();
      const spot = player ? firstLegalSpot(player, base) : null;
      const centre = player ? { row: Math.floor((player.rows - 1) / 2), col: Math.floor((player.cols - 1) / 2) } : { row: 0, col: 0 };
      sel = {
        kind: "tile",
        tileId: tileId,
        actionType: actionType,
        base: base,
        row: spot ? spot.row : centre.row,
        col: spot ? spot.col : centre.col,
        rotation: spot ? spot.rotation : 0,
        flip: spot ? spot.flip : false,
      };
    }

    function placeGhostAt(row, col) {
      if (!sel || sel.kind !== "tile") return;
      const box = shapeBox(shapeCells(sel.base, sel.rotation, sel.flip));
      sel.row = row - Math.floor((box.height - 1) / 2);
      sel.col = col - Math.floor((box.width - 1) / 2);
      clampGhost();
      render();
    }

    function nudgeGhost(rowStep, colStep) {
      if (!sel || sel.kind !== "tile") return;
      sel.row += rowStep;
      sel.col += colStep;
      clampGhost();
      render();
    }

    function recenterGhost(rotation, flip) {
      if (!sel || sel.kind !== "tile") return;
      const before = shapeBox(shapeCells(sel.base, sel.rotation, sel.flip));
      const centreRow = sel.row + (before.height - 1) / 2;
      const centreCol = sel.col + (before.width - 1) / 2;
      const after = shapeBox(shapeCells(sel.base, rotation, flip));
      sel.rotation = rotation;
      sel.flip = flip;
      sel.row = Math.round(centreRow - (after.height - 1) / 2);
      sel.col = Math.round(centreCol - (after.width - 1) / 2);
      clampGhost();
      render();
    }

    function commitGhost() {
      const player = me();
      const cells = ghostCells();
      if (!sel || sel.kind !== "tile" || !player || !ghostValid(player, cells)) return;
      const placement = { row: sel.row, col: sel.col, rotation: sel.rotation, flip: sel.flip };
      if (sel.actionType === "place_enclosure") send(Object.assign({ type: "place_enclosure" }, placement));
      else if (sel.actionType === "place_attraction") send(Object.assign({ type: "place_attraction", attraction: sel.tileId }, placement));
      else if (sel.actionType === "setup_place") send(Object.assign({ type: "setup_place", patch: sel.tileId }, placement));
    }

    function rectForCells(player, cells) {
      const board = byId("Board");
      const boardRect = board.getBoundingClientRect();
      const cellW = boardRect.width / player.cols;
      const cellH = boardRect.height / player.rows;
      const box = bbox(cells);
      return {
        left: boardRect.left + box.minCol * cellW,
        top: boardRect.top + box.minRow * cellH,
        right: boardRect.left + (box.maxCol + 1) * cellW,
        bottom: boardRect.top + (box.maxRow + 1) * cellH,
        width: (box.maxCol - box.minCol + 1) * cellW,
        height: (box.maxRow - box.minRow + 1) * cellH,
      };
    }

    function statusText() {
      if (busy) return t("发送中…", "Sending…");
      const phase = view.phase;
      if (phase === "game_over") return t("本局结束", "Game over");
      if (phase === "final_review") {
        return view.ready.includes(view.you)
          ? t("已确认，等待其他玩家", "Confirmed, waiting for the table")
          : t("请确认最终得分", "Confirm the final scores");
      }
      const player = me();
      if (phase === "setup") {
        if (player && player.setup_done) return t("等待对手摆完起始围栏", "Waiting for the other player to finish setup");
        return t("快速变体：把 6 块起始围栏摆进建设区", "Fast variant: place your 6 starting enclosures");
      }
      if (!player) return t("观战中", "Watching");
      if (view.active !== view.you) return t("等待 " + nameOf(view.active), "Waiting for " + nameOf(view.active));
      const messages = {
        move: t("移动大象：点行动条上高亮的分区", "Move the elephant: tap a highlighted zone"),
        place_enclosure: t("把围栏板块放进建设区", "Place the enclosure on your construction area"),
        populate: t("给新围栏放 1 到 2 只同种动物", "Put 1 or 2 animals of one species in the new enclosure"),
        acquire: t("放置取得的动物，或改为任选 1 只", "Place the animals you took, or take any 1 instead"),
        keep_animal: t("小屋有空位：可以留下 1 只动物", "A house is free: you may keep 1 animal"),
        place_attraction: t("选 1 块景点放进建设区", "Choose an attraction and place it"),
        breed: t("繁殖：最多选 2 个围栏", "Breeding: choose up to 2 enclosures"),
        bonus_breed: t("奖励繁殖：再选 1 个围栏", "Bonus breeding: choose 1 more enclosure"),
      };
      return messages[phase] || "";
    }

    function renderStatus() {
      const box = byId("Status");
      const variant = view.variant === "fast" ? t("快速变体", "Fast variant") : t("标准局", "Standard");
      const extra = t(" · 大象在分区 ", " · Elephant at zone ") + view.elephant + " · " + variant;
      box.innerHTML = "<span>" + escape(statusText()) + "</span><span>"
        + escape(t("第 ", "Round ") + view.round + t(" 轮", ""))
        + '<i class="nyz-status-extra">' + escape(extra) + "</i></span>";
    }

    function renderRecap() {
      const box = byId("Recap");
      if (!box) return;
      const recap = view.setup_recap || {};
      const ids = (view.order || []).filter((pid) => recap[pid]);
      if (!ids.length || view.round !== 1 || view.phase === "setup") {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
      }
      const parts = ids.map((pid) => {
        const item = recap[pid];
        const mine = pid === view.you;
        const name = nameOf(pid) + (mine ? t("（你）", " (you)") : "");
        const detail = t(item.enclosures + " 块 " + item.cells + " 格",
          item.enclosures + " enclosures, " + item.cells + " cells")
          + (item.left ? t("（" + item.left + " 块放不下）", " (" + item.left + " could not fit)") : "");
        return (mine ? "<b>" : "") + escape(name + " " + detail) + (mine ? "</b>" : "");
      });
      box.innerHTML = "<span>" + escape(t("起始围栏已摆完：", "Starting layout done: ")) + parts.join(" · ") + "</span>";
      box.classList.remove("hidden");
    }

    function renderPlayers() {
      const box = byId("Players");
      const current = focusId();
      box.innerHTML = view.players.map((player) => {
        const classes = ["nyz-chip"];
        if (player.player_id === view.active) classes.push("is-active");
        if (player.player_id === current) classes.push("is-focus");
        if (!follow && player.player_id === focus) classes.push("is-pinned");
        return '<button type="button" class="' + classes.join(" ") + '" data-nyz-player="' + escape(player.player_id) + '" ' + ATTR + '="player_chip">'
          + seatMark(player)
          + '<span class="nyz-chip-name">' + escape(player.name) + (player.player_id === view.you ? t("（你）", " (you)") : "") + "</span>"
          + '<span class="nyz-chip-stats">' + t("空 ", "Empty ") + player.empty + " · " + t("动物 ", "Animals ") + player.animals + "</span></button>";
      }).join("");
    }

    const MOBILE_STRIP_COLS = 9;
    let mobileStripCache = null;
    function mobileStripLayout() {
      if (mobileStripCache) return mobileStripCache;
      const zones = statics().zones.slice().sort((a, b) => a.zone - b.zone);
      const rowCount = Math.ceil(zones.length / MOBILE_STRIP_COLS);
      const map = {};
      for (let row = 1; row <= rowCount; row += 1) {
        const items = zones.slice((row - 1) * MOBILE_STRIP_COLS, row * MOBILE_STRIP_COLS);
        const base = Math.floor(MOBILE_STRIP_COLS / items.length);
        const extra = MOBILE_STRIP_COLS - base * items.length;
        let cursor = 1;
        items.forEach((zone, index) => {
          const span = base + (index >= items.length - extra ? 1 : 0);
          const col = row % 2 === 1 ? cursor : MOBILE_STRIP_COLS - cursor - span + 2;
          map[zone.zone] = { row: row, col: col, colspan: span, side: row % 2 === 1 ? "left" : "right" };
          cursor += span;
        });
      }
      mobileStripCache = map;
      return map;
    }

    function renderStrip() {
      const strip = byId("Strip");
      const info = byId("StripInfo");
      const mobile = mobileStripLayout();
      info.textContent = t("最多走 ", "Move up to ") + view.move_max + t(" 步", " spaces");
      const reach = {};
      (view.reach || []).forEach((item) => { reach[item.zone] = item; });
      const births = {};
      statics().birth_lines.forEach((line) => { births[line.zone] = line; });
      const movePhase = view.phase === "move" && view.active === view.you && !busy;
      strip.innerHTML = statics().zones.map((zone) => {
        const step = reach[zone.zone];
        const m = mobile[zone.zone];
        const classes = ["nyz-zone", zone.type === "animal" ? "is-animal" : "is-patch"];
        const stack = view.strip[String(zone.zone)] || { count: 0, top: null };
        let body = "";
        let key = "";
        let tip = "";
        if (zone.type === "animal") {
          body = '<span class="nyz-zone-animals">' + zone.animals.map((animal) => "<span>" + speciesEmoji(animal) + "</span>").join("") + "</span>";
          key = "zone_animal";
          tip = t("动物格：", "Animal space: ") + zone.animals.map((animal) => speciesName(animal)).join(" + ");
        } else if (stack.count) {
          const top = statics().enclosures[stack.top];
          body = '<span class="nyz-zone-tiles">' + miniShape(top.cells, 5, "#3f7d3f") + "<span>×" + stack.count + "</span></span>";
          key = "zone_patch";
          tip = t("板块槽：顶层 ", "Tile slot: top ") + top.size + t(" 格，还剩 ", " cells, ") + stack.count + t(" 块", " left");
        } else {
          classes.push("is-empty");
          body = '<span class="nyz-zone-tiles">—</span>';
          key = "zone_empty";
          tip = t("空槽：不计步", "Empty slot: not counted");
        }
        if (zone.start) body += '<span class="nyz-zone-start" data-nyz-tip="' + escape(t("起点", "Start")) + '"></span>';
        if (step) {
          classes.push(step.legal ? "is-reach" : "is-blocked");
          body += '<span class="nyz-zone-step">' + step.steps + "</span>";
        }
        if (sel && sel.kind === "zone" && sel.zone === zone.zone) classes.push("is-chosen");
        const birth = births[zone.zone];
        if (birth) {
          classes.push("has-birth");
          body += '<span class="nyz-birth side-' + birth.side + " m-side-" + m.side + '" style="--nyz-birth:' + speciesColor(birth.animal) + '" ' + ATTR + '="birth_line" data-nyz-tip="'
            + escape(t("繁殖线：", "Breeding line: ") + speciesName(birth.animal)) + '"><span class="nyz-birth-emoji">' + speciesEmoji(birth.animal) + "</span></span>";
        }
        if (view.elephant === zone.zone) {
          body += '<span class="nyz-elephant" ' + ATTR + '="elephant" data-nyz-tip="' + escape(t("大象在这里", "The elephant is here")) + '">🐘</span>';
        }
        const style = "--d-col:" + zone.col + ";--d-span:" + zone.colspan + ";--d-row:" + zone.row + ";--d-rowspan:" + zone.rowspan
          + ";--m-col:" + m.col + ";--m-span:" + m.colspan + ";--m-row:" + m.row + ";";
        const clickable = !!(step && step.legal && movePhase);
        const common = 'class="' + classes.join(" ") + '" style="' + style + '" ' + ATTR + '="' + key + '" data-nyz-zone="' + zone.zone + '" data-nyz-tip="' + escape(tip) + '"';
        return (clickable ? '<button type="button" ' + common + ">" : "<div " + common + ">")
          + '<span class="nyz-zone-no">' + zone.zone + "</span>" + body + (clickable ? "</button>" : "</div>");
      }).join("");
    }

    function renderBarn(player, hl, mine) {
      const barn = byId("Barn");
      let html = '<span class="nyz-barn-label">' + t("小屋", "Houses") + "</span>";
      player.houses.forEach((animal, index) => {
        const classes = ["nyz-house"];
        if (hl.houseTarget.has(index)) classes.push("is-target");
        if (hl.houseChosen === index) classes.push("is-chosen");
        if (hl.houseSource.has(index)) classes.push("is-source");
        if (hl.housePicked.has(index)) classes.push("is-picked");
        const tip = animal ? speciesName(animal) : t("空小屋", "Empty house");
        const body = animal
          ? speciesEmoji(animal) + '<i class="nyz-house-shape shape-' + speciesInfo(animal).shape + '" style="--nyz-color:' + speciesColor(animal) + '"></i>'
          : "";
        const common = 'class="' + classes.join(" ") + '" ' + ATTR + '="house" data-nyz-tip="' + escape(tip) + '"';
        html += mine && (hl.houseTarget.has(index) || hl.houseSource.has(index))
          ? '<button type="button" ' + common + ' data-nyz-house="' + index + '">' + body + "</button>"
          : "<span " + common + ">" + body + "</span>";
      });
      barn.innerHTML = html;
    }

    function renderZoo() {
      const player = playerById(focusId());
      const title = byId("ZooTitle");
      const info = byId("ZooInfo");
      const board = byId("Board");
      const barn = byId("Barn");
      if (!player) {
        board.innerHTML = "";
        barn.innerHTML = "";
        title.textContent = t("动物园", "Zoo");
        info.textContent = "";
        return;
      }
      const mine = player.player_id === view.you;
      title.textContent = mine ? t("你的动物园", "Your zoo") : nameOf(player.player_id);
      info.textContent = t("已盖 ", "Covered ") + (player.total_cells - player.empty) + "/" + player.total_cells
        + " · " + t("空格 ", "Empty ") + player.empty + " · " + t("动物 ", "Animals ") + player.animals;
      const hl = highlights(player);
      renderBarn(player, hl, mine);
      board.style.setProperty("--nyz-cols", player.cols);
      board.style.setProperty("--nyz-rows", player.rows);
      const ghost = mine && sel && sel.kind === "tile" ? ghostCells() : [];
      const ghostOk = ghost.length > 0 && ghostValid(player, ghost);
      const ghostSet = new Set(ghost.map((cell) => cell[0] + "," + cell[1]));
      const newUid = view.phase === "populate" && view.turn ? view.turn.new_uid : null;
      let html = "";
      for (let row = 0; row < player.rows; row += 1) {
        for (let col = 0; col < player.cols; col += 1) {
          const barnCell = row < player.filler.length && col < player.filler[row];
          const uid = player.grid[row + "," + col];
          const record = uid ? player.enclosures[uid] : null;
          const classes = ["nyz-cell"];
          let style = "grid-row:" + (row + 1) + ";grid-column:" + (col + 1) + ";";
          if (barnCell) classes.push("is-barn");
          else if (record) {
            classes.push(record.kind === "attraction" ? "is-attraction" : "is-enclosure");
            if (record.kind === "enclosure" && record.animal) style += "--nyz-fill:" + speciesColor(record.animal) + ";";
            if (hl.encTarget.has(uid)) classes.push("is-target");
            if (hl.encChosen === uid) classes.push("is-chosen");
            if (hl.encSource.has(uid)) classes.push("is-source");
            if (hl.encPicked.has(uid)) classes.push("is-picked");
            if (hl.encBreed.has(uid)) classes.push("is-breed");
            if (uid === newUid) classes.push("is-new");
          }
          if (ghostSet.has(row + "," + col)) classes.push(ghostOk ? "is-ghost" : "is-ghost-bad");
          html += '<div class="' + classes.join(" ") + '" style="' + style + '" data-nyz-cell="' + row + "," + col + '"></div>';
        }
      }
      Object.values(player.enclosures).forEach((record) => {
        const box = bbox(record.cells);
        const narrow = box.maxCol - box.minCol < 1 || box.maxRow - box.minRow < 1;
        let label = "";
        let key = "enclosure";
        if (record.kind === "attraction") {
          label = "🎡" + (narrow ? "" : record.size);
          key = "attraction";
        } else if (record.animal) {
          label = (narrow ? "" : speciesEmoji(record.animal) + " ") + record.count + "/" + record.size;
        } else {
          label = (narrow ? "" : t("空 ", "empty ")) + record.size;
          key = "empty_enclosure";
        }
        html += '<div class="nyz-enc" style="grid-row:' + (box.minRow + 1) + "/" + (box.maxRow + 2) + ";grid-column:"
          + (box.minCol + 1) + "/" + (box.maxCol + 2) + ';" ' + ATTR + '="' + key + '"><span class="nyz-enc-label'
          + (narrow ? " is-small" : "") + '">' + escape(label) + "</span></div>";
      });
      board.innerHTML = html;
    }

    function speciesCard(species, chosen, dataAttr, explainKey) {
      const info = speciesInfo(species);
      return '<button type="button" class="nyz-card' + (chosen ? " is-chosen" : "") + '" ' + dataAttr + " " + ATTR + '="' + explainKey + '">'
        + '<span class="nyz-card-emoji">' + info.emoji + '</span><span class="nyz-card-name">'
        + escape(lang() === "en" ? info.name_en : info.name_zh) + "</span></button>";
    }

    function note(text) {
      return '<p class="nyz-note">' + escape(text) + "</p>";
    }

    function renderActions() {
      const box = byId("Actions");
      const info = byId("ActionInfo");
      info.textContent = "";
      const player = me();
      const phase = view.phase;
      if (phase === "final_review" || phase === "game_over") {
        box.innerHTML = note(phase === "game_over"
          ? t("本局已结束，计分表在上方。", "The game is over. The score table is above.")
          : t("核对计分表后点 Confirm final scores。", "Check the score table, then press Confirm final scores."));
        return;
      }
      if (phase === "setup") {
        if (!player || player.setup_done) {
          box.innerHTML = note(t("你已经摆完起始围栏，等对手完成。", "You finished placing your starting enclosures. Wait for your opponent."));
          return;
        }
        const hand = (view.options && view.options.hand) || [];
        const anyFits = hand.some((tile) => firstLegalSpot(player, tile.cells));
        let html = '<div class="nyz-row" ' + ATTR + '="setup"><span class="nyz-row-label">'
          + t("起始围栏（点一块，再在网格上选位置）", "Starting enclosures (tap one, then pick a spot on the grid)") + "</span>";
        hand.forEach((tile) => {
          html += '<button type="button" class="nyz-card' + (sel && sel.kind === "tile" && sel.tileId === tile.id ? " is-chosen" : "")
            + '" data-nyz-hand="' + escape(tile.id) + '">' + miniShape(tile.cells, 8, "#3f7d3f")
            + '<span class="nyz-card-name">' + tile.size + "</span></button>";
        });
        html += "</div>";
        html += '<div class="nyz-row"><button type="button" class="nyz-btn" data-nyz-act="setup-reset"'
          + (view.legal_actions.includes("setup_reset") ? "" : " disabled") + ">" + t("重置已摆的板块", "Reset placements") + "</button>"
          + '<button type="button" class="nyz-btn" data-nyz-act="setup-done"' + (anyFits ? " disabled" : "") + ">"
          + t("完成摆放", "Done") + "</button></div>";
        box.innerHTML = html;
        return;
      }
      if (!player || view.active !== view.you) {
        box.innerHTML = note(t("现在由 " + nameOf(view.active) + " 操作，他的动物园会自动显示。", nameOf(view.active) + " is acting. Their zoo is shown automatically."));
        return;
      }
      const options = view.options || {};
      if (phase === "move") {
        box.innerHTML = note(t("点行动条上带步数的高亮分区。带动物图标的彩色竖条表示跨过它的繁殖线。",
          "Tap a highlighted zone with a step badge on the action strip. A coloured bar with an animal icon marks a crossed breeding line."));
        return;
      }
      if (phase === "place_enclosure") {
        const tile = options.tile;
        if (tile && !(sel && sel.kind === "tile" && sel.tileId === tile.id && sel.actionType === "place_enclosure")) {
          startGhost(tile.id, "place_enclosure", tile.cells);
        }
        let html = '<div class="nyz-row"><span class="nyz-row-label">' + t("围栏板块", "Enclosure tile") + " · " + (tile ? tile.size : "")
          + "</span>" + (tile ? miniShape(tile.cells, 9, "#3f7d3f") : "") + "</div>";
        html += note(t("在网格上点一个位置，用浮动按钮移动、旋转或翻转，然后点 Place。",
          "Tap a spot on the grid, use the floating buttons to move, rotate or flip, then press Place."));
        box.innerHTML = html;
        return;
      }
      if (phase === "populate") {
        if (!sel || sel.kind !== "populate") sel = { kind: "populate", sources: [] };
        const sources = options.sources || [];
        let html = '<div class="nyz-row" ' + ATTR + '="sources"><span class="nyz-row-label">'
          + t("选 1 到 2 只同种动物放进新围栏", "Pick 1 or 2 animals of one species for the new enclosure") + "</span>";
        sources.forEach((source) => {
          const key = sourceKey(source);
          const chosen = sel.sources.some((item) => sourceKey(item) === key);
          const where = source.kind === "house" ? t("小屋 ", "House ") + (source.index + 1) : t("围栏", "Enclosure");
          html += '<button type="button" class="nyz-card' + (chosen ? " is-chosen" : "") + '" data-nyz-source="' + escape(key) + '">'
            + '<span class="nyz-card-emoji">' + speciesEmoji(source.animal) + '</span><span class="nyz-card-name">' + escape(where) + "</span></button>";
        });
        html += "</div>";
        html += '<div class="nyz-row"><button type="button" class="nyz-btn primary" data-nyz-act="populate-confirm"'
          + (sel.sources.length ? "" : " disabled") + ">" + t("放进新围栏", "Place animals") + "</button></div>";
        box.innerHTML = html;
        return;
      }
      if (phase === "acquire") {
        if (!sel || sel.kind !== "acquire") {
          sel = { kind: "acquire", animal: (options.pending || [])[0] || null, anyMode: false, target: null, supplement: null };
        }
        const pending = options.pending || [];
        let html = '<div class="nyz-row" ' + ATTR + '="acquire"><span class="nyz-row-label">' + t("选择要放置的动物", "Choose an animal to place") + "</span>";
        pending.forEach((species) => {
          html += speciesCard(species, !sel.anyMode && sel.animal === species, 'data-nyz-acq="' + species + '"', "acquire");
        });
        if (options.any_open) {
          html += '<button type="button" class="nyz-card' + (sel.anyMode ? " is-chosen" : "") + '" data-nyz-any="1" ' + ATTR + '="any_animal">'
            + '<span class="nyz-card-emoji">🎯</span><span class="nyz-card-name">' + t("任选 1 只", "Any 1") + "</span></button>";
        }
        html += "</div>";
        if (sel.anyMode && !sel.animal) {
          html += '<div class="nyz-row"><span class="nyz-row-label">' + t("任选一种动物", "Pick any species") + "</span>";
          statics().species.forEach((entry) => {
            html += speciesCard(entry.id, false, 'data-nyz-anyspecies="' + entry.id + '"', "any_animal");
          });
          html += "</div>";
        } else if (sel.animal) {
          html += note(t("再点一个高亮的小屋或围栏作为去处。", "Now tap a highlighted house or enclosure as the destination."));
          if (sel.target && sel.target.kind === "enclosure") {
            const houses = supplementHouses(sel.animal, sel.target.uid);
            if (houses.length) {
              html += '<div class="nyz-row"><span class="nyz-row-label">' + t("顺带从小屋补 1 只（可选）", "Also add 1 from a house (optional)") + "</span>";
              houses.forEach((index) => {
                html += '<button type="button" class="nyz-toggle' + (sel.supplement === index ? " is-on" : "") + '" data-nyz-supp="' + index + '">'
                  + speciesEmoji(sel.animal) + " " + t("小屋 ", "House ") + (index + 1) + "</button>";
              });
              html += "</div>";
            }
          }
        }
        box.innerHTML = html;
        return;
      }
      if (phase === "keep_animal") {
        if (!sel || sel.kind !== "keep") sel = { kind: "keep", house: null };
        const species = options.species;
        box.innerHTML = '<p class="nyz-note" ' + ATTR + '="keep">' + escape(t("围栏填满了。小屋有空位，可以留下 1 只 " + speciesName(species) + "。点一间空小屋，或跳过。",
          "The enclosure is full. A house is free, so you may keep 1 " + speciesName(species) + ". Tap an empty house, or skip."))
          + '</p><div class="nyz-row"><button type="button" class="nyz-btn" data-nyz-act="keep-skip">' + t("跳过", "Skip") + "</button></div>";
        return;
      }
      if (phase === "place_attraction") {
        const market = (options.market || []).filter((entry) => entry.left === null || entry.left > 0);
        let html = '<div class="nyz-row" ' + ATTR + '="market"><span class="nyz-row-label">' + t("选 1 块景点放进建设区", "Choose an attraction to place") + "</span>";
        market.forEach((entry) => {
          const fits = !!firstLegalSpot(player, entry.cells);
          html += '<button type="button" class="nyz-card' + (sel && sel.kind === "tile" && sel.tileId === entry.id ? " is-chosen" : "")
            + '" data-nyz-market="' + escape(entry.id) + '"' + (fits ? "" : " disabled") + ">" + miniShape(entry.cells, 8, "#b7791f")
            + '<span class="nyz-card-name">' + entry.size + (entry.left === null ? "" : " · " + entry.left) + "</span></button>";
        });
        html += "</div>";
        box.innerHTML = html;
        return;
      }
      if (phase === "breed") {
        if (!sel || sel.kind !== "breed") sel = { kind: "breed", picks: [] };
        const targets = options.targets || [];
        const species = options.species;
        const houses = options.houses || [];
        let html = '<div class="nyz-row" ' + ATTR + '="breed"><span class="nyz-row-label">'
          + escape(t("繁殖 ", "Breeding ") + speciesName(species) + t("：最多选 2 个围栏", ": choose up to 2 enclosures")) + "</span>";
        targets.forEach((uid) => {
          const record = player.enclosures[uid];
          const picked = sel.picks.some((pick) => pick.uid === uid);
          html += '<button type="button" class="nyz-card' + (picked ? " is-chosen" : "") + '" data-nyz-breed="' + escape(uid) + '">'
            + '<span class="nyz-card-emoji">' + speciesEmoji(species) + '</span><span class="nyz-card-name">' + record.count + "/" + record.size + "</span></button>";
        });
        html += "</div>";
        sel.picks.forEach((pick) => {
          const record = player.enclosures[pick.uid];
          if (record.count + 2 > record.size) return;
          html += '<div class="nyz-row"><span class="nyz-row-label">' + escape(t("围栏 ", "Enclosure ") + record.count + "/" + record.size + t(" 从小屋补 1 只（可选）", " add 1 from a house (optional)")) + "</span>";
          houses.forEach((index) => {
            if (sel.picks.some((other) => other.uid !== pick.uid && other.house === index)) return;
            html += '<button type="button" class="nyz-toggle' + (pick.house === index ? " is-on" : "") + '" data-nyz-breed-supp="' + escape(pick.uid) + ":" + index + '">'
              + speciesEmoji(species) + " " + t("小屋 ", "House ") + (index + 1) + "</button>";
          });
          html += "</div>";
        });
        html += '<div class="nyz-row"><button type="button" class="nyz-btn primary" data-nyz-act="breed-confirm"'
          + (sel.picks.length ? "" : " disabled") + ">" + t("繁殖", "Breed")
          + '</button><button type="button" class="nyz-btn" data-nyz-act="breed-skip">' + t("放弃繁殖", "Skip") + "</button></div>";
        box.innerHTML = html;
        return;
      }
      if (phase === "bonus_breed") {
        if (!sel || sel.kind !== "bonus") sel = { kind: "bonus", uid: null, house: null };
        const targets = options.targets || [];
        let html = '<div class="nyz-row" ' + ATTR + '="bonus_breed"><span class="nyz-row-label">' + t("奖励繁殖：再选 1 个围栏", "Bonus breeding: choose 1 more enclosure") + "</span>";
        targets.forEach((uid) => {
          const record = player.enclosures[uid];
          html += '<button type="button" class="nyz-card' + (sel.uid === uid ? " is-chosen" : "") + '" data-nyz-bonus="' + escape(uid) + '">'
            + '<span class="nyz-card-emoji">' + speciesEmoji(record.animal) + '</span><span class="nyz-card-name">' + record.count + "/" + record.size + "</span></button>";
        });
        html += "</div>";
        if (sel.uid) {
          const record = player.enclosures[sel.uid];
          const houses = supplementHouses(record.animal, sel.uid);
          if (houses.length) {
            html += '<div class="nyz-row"><span class="nyz-row-label">' + t("顺带从小屋补 1 只（可选）", "Also add 1 from a house (optional)") + "</span>";
            houses.forEach((index) => {
              html += '<button type="button" class="nyz-toggle' + (sel.house === index ? " is-on" : "") + '" data-nyz-bonus-supp="' + index + '">'
                + speciesEmoji(record.animal) + " " + t("小屋 ", "House ") + (index + 1) + "</button>";
            });
            html += "</div>";
          }
        }
        html += '<div class="nyz-row"><button type="button" class="nyz-btn primary" data-nyz-act="bonus-confirm"'
          + (sel.uid ? "" : " disabled") + ">" + t("繁殖", "Breed")
          + '</button><button type="button" class="nyz-btn" data-nyz-act="bonus-skip">' + t("放弃繁殖", "Skip") + "</button></div>";
        box.innerHTML = html;
        return;
      }
      box.innerHTML = "";
    }

    function renderResults() {
      const box = byId("Results");
      if (view.phase !== "final_review" && view.phase !== "game_over") {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
      }
      const summary = view.summary || {};
      const rows = view.players.slice().sort((a, b) => ((summary[a.player_id] || {}).rank || 99) - ((summary[b.player_id] || {}).rank || 99));
      let html = "<h3>" + t("最终计分", "Final scores") + "</h3>";
      html += '<table class="nyz-results-table" ' + ATTR + '="score_table"><thead><tr><th>#</th><th>' + t("玩家", "Player") + "</th><th>"
        + t("已盖", "Covered") + "</th><th>" + t("空格", "Empty") + "</th><th>" + t("罚分", "Penalty") + "</th><th>"
        + t("围栏动物", "Enclosure animals") + "</th><th>" + t("小屋动物", "House animals") + "</th><th>" + t("景点", "Attractions") + "</th></tr></thead><tbody>";
      rows.forEach((player) => {
        const row = summary[player.player_id] || {};
        const winner = (view.winners || []).includes(player.player_id);
        html += '<tr class="' + (winner ? "is-winner" : "") + '"><td>' + (row.rank || "") + "</td><td>" + seatMark(player) + escape(player.name)
          + "</td><td>" + row.covered + "/" + row.total_cells + "</td><td>" + row.empty + "</td><td>" + row.penalty + "</td><td>"
          + row.enclosure_animals + "</td><td>" + row.house_animals + "</td><td>" + row.attractions + "</td></tr>";
      });
      html += "</tbody></table>";
      const pendingNames = view.players.filter((player) => !(view.ready || []).includes(player.player_id)).map((player) => player.name);
      if (view.phase === "final_review") {
        html += '<p class="nyz-results-note">' + escape(pendingNames.length
          ? t("还在等：" + pendingNames.join("、"), "Waiting for: " + pendingNames.join(", "))
          : t("所有人都已确认。", "Everyone has confirmed.")) + "</p>";
        const confirmed = (view.ready || []).includes(view.you);
        html += '<div class="nyz-row"><button type="button" class="nyz-btn primary" data-nyz-act="confirm" ' + ATTR + '="confirm_end"'
          + (confirmed || !can("confirm_end") ? " disabled" : "") + ">" + (confirmed ? t("已确认", "Confirmed") : "Confirm final scores") + "</button></div>";
      } else {
        html += '<div class="nyz-row"><button type="button" class="nyz-btn primary" data-nyz-act="play-again" ' + ATTR + '="play_again">Play Again</button></div>';
      }
      box.innerHTML = html;
      box.classList.remove("hidden");
    }

    function renderLog() {
      const box = byId("Log");
      const entries = (view.log || []).slice(-24).reverse();
      box.innerHTML = entries.length
        ? entries.map((entry) => {
          const who = entry.player_id ? nameOf(entry.player_id) : "";
          return "<div>" + (who ? "<b>" + escape(who) + "</b> " : "") + escape(entry.text) + "</div>";
        }).join("")
        : "<div>" + t("还没有记录", "Nothing logged yet") + "</div>";
    }

    function barSpec() {
      if (!view || busy || !sel) return null;
      if (sel.kind === "zone") {
        const zoneEl = byId("Strip").querySelector('[data-nyz-zone="' + sel.zone + '"]');
        if (!zoneEl) return null;
        return {
          anchor: () => zoneEl.getBoundingClientRect(),
          buttons: [
            { label: t("移到这里", "Move here"), primary: true, run: () => send({ type: "move", zone: sel.zone }) },
            { label: "✕", run: clearSelection },
          ],
        };
      }
      if (sel.kind === "tile") {
        const player = me();
        if (!player) return null;
        const cells = ghostCells();
        const valid = ghostValid(player, cells);
        return {
          anchor: () => rectForCells(player, cells),
          buttons: [
            { label: "←", run: () => nudgeGhost(0, -1) },
            { label: "↑", run: () => nudgeGhost(-1, 0) },
            { label: "↓", run: () => nudgeGhost(1, 0) },
            { label: "→", run: () => nudgeGhost(0, 1) },
            { label: "↻", run: () => recenterGhost((sel.rotation + 1) % 4, sel.flip) },
            { label: "⇋", run: () => recenterGhost(sel.rotation, !sel.flip) },
            { label: t("放置", "Place"), primary: true, disabled: !valid, run: commitGhost },
            { label: "✕", run: clearSelection },
          ],
        };
      }
      if (sel.kind === "acquire" && sel.target) {
        const player = me();
        if (!player) return null;
        const anchor = sel.target.kind === "house"
          ? () => { const node = byId("Barn").querySelector('[data-nyz-house="' + sel.target.index + '"]'); return node ? node.getBoundingClientRect() : null; }
          : () => { const record = player.enclosures[sel.target.uid]; return record ? rectForCells(player, record.cells) : null; };
        return {
          anchor: anchor,
          buttons: [
            {
              label: t("放置", "Place"),
              primary: true,
              run: () => {
                const payload = { type: sel.anyMode ? "acquire_any" : "acquire", animal: sel.animal, target: sel.target };
                if (sel.supplement !== null && sel.supplement !== undefined && sel.target.kind === "enclosure") payload.house = sel.supplement;
                send(payload);
              },
            },
            { label: "✕", run: () => { sel.target = null; sel.supplement = null; render(); } },
          ],
        };
      }
      if (sel.kind === "keep" && sel.house !== null && sel.house !== undefined) {
        const index = sel.house;
        return {
          anchor: () => { const node = byId("Barn").querySelector('[data-nyz-house="' + index + '"]'); return node ? node.getBoundingClientRect() : null; },
          buttons: [
            { label: t("留进小屋", "Keep"), primary: true, run: () => send({ type: "keep_animal", house: index }) },
            { label: "✕", run: () => { sel.house = null; render(); } },
          ],
        };
      }
      return null;
    }

    function positionBar() {
      const bar = byId("Bar");
      if (bar.classList.contains("hidden") || !barAnchor) return;
      const rect = barAnchor();
      if (!rect) return;
      const box = bar.getBoundingClientRect();
      let top = rect.bottom + 6;
      if (top + box.height > window.innerHeight - 8) top = Math.max(8, rect.top - box.height - 6);
      let left = rect.left + rect.width / 2 - box.width / 2;
      left = Math.max(8, Math.min(window.innerWidth - box.width - 8, left));
      bar.style.left = Math.round(left) + "px";
      bar.style.top = Math.round(top) + "px";
    }

    function renderBar() {
      const bar = byId("Bar");
      const spec = barSpec();
      barActions = [];
      barAnchor = null;
      if (!spec) {
        bar.classList.add("hidden");
        bar.innerHTML = "";
        return;
      }
      bar.innerHTML = spec.buttons.map((button, index) => '<button type="button" class="' + (button.primary ? "primary" : "")
        + '" data-nyz-bar="' + index + '"' + (button.disabled ? " disabled" : "") + ">" + escape(button.label) + "</button>").join("");
      barActions = spec.buttons.map((button) => button.run);
      barAnchor = spec.anchor;
      bar.classList.remove("hidden");
      positionBar();
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      renderStatus();
      renderRecap();
      renderPlayers();
      renderActions();
      renderStrip();
      renderZoo();
      renderResults();
      renderLog();
      renderBar();
      if (hintWidget.isOpen()) hintWidget.refresh();
    }

    function send(action) {
      if (!can(action.type)) return;
      busy = true;
      sel = null;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
      render();
    }

    function playAgain() {
      if (busy || !sessionReady() || !activeRoom) return;
      busy = true;
      socket.emit("room:start", { room_id: activeRoom });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function clearSelection() {
      if (!sel) return;
      sel = null;
      render();
    }

    function showTip(node, text) {
      const tip = byId("Tooltip");
      const content = text || (node && node.getAttribute ? node.getAttribute("data-nyz-tip") : "");
      if (!tip || !content) return;
      tip.textContent = content;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      let top = rect.bottom + 6;
      if (top + box.height > window.innerHeight - 8) top = Math.max(8, rect.top - box.height - 6);
      const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, rect.left + rect.width / 2 - box.width / 2));
      tip.style.left = Math.round(left) + "px";
      tip.style.top = Math.round(top) + "px";
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      const tip = byId("Tooltip");
      if (tip) tip.classList.add("hidden");
    }

    function toggleSource(source) {
      if (!sel || sel.kind !== "populate") return;
      const key = sourceKey(source);
      const existing = sel.sources.findIndex((item) => sourceKey(item) === key);
      if (existing >= 0) {
        sel.sources.splice(existing, 1);
        render();
        return;
      }
      const options = view.options.sources || [];
      const entry = options.find((item) => sourceKey(item) === key);
      if (!entry) return;
      const currentEntry = sel.sources.length ? options.find((item) => sourceKey(item) === sourceKey(sel.sources[0])) : null;
      if (currentEntry && currentEntry.animal !== entry.animal) sel.sources = [];
      if (sel.sources.length >= 2) return;
      sel.sources.push(source.kind === "house" ? { kind: "house", index: source.index } : { kind: "enclosure", uid: source.uid });
      render();
    }

    function toggleBreedPick(uid) {
      if (!sel || sel.kind !== "breed") return;
      if (!(view.options.targets || []).includes(uid)) return;
      const index = sel.picks.findIndex((pick) => pick.uid === uid);
      if (index >= 0) {
        sel.picks.splice(index, 1);
      } else if (sel.picks.length < 2) {
        const record = me().enclosures[uid];
        const houses = (view.options.houses || []).filter((houseIndex) => record.count + 2 <= record.size
          && !sel.picks.some((pick) => pick.house === houseIndex));
        sel.picks.push({ uid: uid, house: houses.length ? houses[0] : null });
      }
      render();
    }

    function toggleBonusPick(uid) {
      if (!sel || sel.kind !== "bonus") return;
      if (!(view.options.targets || []).includes(uid)) return;
      if (sel.uid === uid) {
        sel.uid = null;
        sel.house = null;
      } else {
        const record = me().enclosures[uid];
        const houses = supplementHouses(record.animal, uid);
        sel.uid = uid;
        sel.house = houses.length ? houses[0] : null;
      }
      render();
    }

    function pickAcquireTarget(target) {
      if (!sel || sel.kind !== "acquire") return;
      sel.target = target;
      sel.supplement = null;
      render();
    }

    function chooseAcquireAnimal(species, anyMode) {
      sel = { kind: "acquire", animal: species, anyMode: !!anyMode, target: null, supplement: null };
      render();
    }

    function onZoneClick(zone) {
      if (!view || view.phase !== "move" || view.active !== view.you || busy) return;
      const item = (view.reach || []).find((entry) => entry.zone === zone);
      if (!item) return;
      if (!item.legal) {
        const node = byId("Strip").querySelector('[data-nyz-zone="' + zone + '"]');
        showTip(node, t("这个分区现在不能用：板块放不下，或者没有动物可放。", "This zone is unavailable: the tile does not fit or you have no animal to place."));
        return;
      }
      sel = sel && sel.kind === "zone" && sel.zone === zone ? null : { kind: "zone", zone: zone };
      render();
    }

    function onPlayerClick(playerId) {
      if (!follow && focus === playerId) {
        follow = true;
        focus = null;
      } else {
        follow = false;
        focus = playerId;
      }
      render();
    }

    function onHouseClick(index) {
      const player = me();
      if (!player || focusId() !== view.you || !sel) return;
      if (sel.kind === "acquire") {
        if (targetsFor(sel.animal).some((target) => target.kind === "house" && target.index === index)) {
          pickAcquireTarget({ kind: "house", index: index });
        }
      } else if (sel.kind === "populate") {
        toggleSource({ kind: "house", index: index });
      } else if (sel.kind === "keep") {
        if ((view.options.houses || []).includes(index)) {
          sel.house = index;
          render();
        }
      }
    }

    function onCellClick(row, col) {
      const player = me();
      if (!player || focusId() !== view.you) return;
      if (sel && sel.kind === "tile") {
        placeGhostAt(row, col);
        return;
      }
      const uid = player.grid[row + "," + col];
      if (!uid || !player.enclosures[uid] || player.enclosures[uid].kind !== "enclosure") return;
      if (!sel) return;
      if (sel.kind === "acquire") {
        if (targetsFor(sel.animal).some((target) => target.kind === "enclosure" && target.uid === uid)) {
          pickAcquireTarget({ kind: "enclosure", uid: uid });
        }
      } else if (sel.kind === "populate") toggleSource({ kind: "enclosure", uid: uid });
      else if (sel.kind === "breed") toggleBreedPick(uid);
      else if (sel.kind === "bonus") toggleBonusPick(uid);
    }

    function onActionClick(name) {
      if (!view) return;
      if (name === "populate-confirm" && sel && sel.kind === "populate") send({ type: "populate", sources: sel.sources });
      else if (name === "keep-skip") send({ type: "keep_animal", house: null });
      else if (name === "breed-confirm" && sel && sel.kind === "breed") send({ type: "breed", picks: sel.picks });
      else if (name === "breed-skip") send({ type: "breed", picks: [] });
      else if (name === "bonus-confirm" && sel && sel.kind === "bonus") send({ type: "bonus_breed", uid: sel.uid, house: sel.house });
      else if (name === "bonus-skip") send({ type: "bonus_breed", uid: null });
      else if (name === "setup-reset") send({ type: "setup_reset" });
      else if (name === "setup-done") send({ type: "setup_done" });
      else if (name === "confirm") send({ type: "confirm_end" });
      else if (name === "play-again") playAgain();
    }

    function onClick(event) {
      const target = event.target;
      const barButton = target.closest("[data-nyz-bar]");
      if (barButton) {
        const action = barActions[Number(barButton.dataset.nyzBar)];
        if (action && !barButton.disabled) action();
        return;
      }
      const zone = target.closest("[data-nyz-zone]");
      if (zone) {
        if (!zone.disabled) onZoneClick(Number(zone.dataset.nyzZone));
        return;
      }
      const chip = target.closest("[data-nyz-player]");
      if (chip) {
        onPlayerClick(chip.dataset.nyzPlayer);
        return;
      }
      const house = target.closest("[data-nyz-house]");
      if (house) {
        if (!house.disabled) onHouseClick(Number(house.dataset.nyzHouse));
        return;
      }
      const cell = target.closest("[data-nyz-cell]");
      if (cell) {
        const parts = cell.dataset.nyzCell.split(",").map(Number);
        onCellClick(parts[0], parts[1]);
        return;
      }
      const hand = target.closest("[data-nyz-hand]");
      if (hand) {
        if (hand.disabled) return;
        const tile = (view.options.hand || []).find((entry) => entry.id === hand.dataset.nyzHand);
        if (tile) {
          startGhost(tile.id, "setup_place", tile.cells);
          render();
        }
        return;
      }
      const market = target.closest("[data-nyz-market]");
      if (market) {
        if (market.disabled) return;
        const entry = (view.options.market || []).find((item) => item.id === market.dataset.nyzMarket);
        if (entry) {
          startGhost(entry.id, "place_attraction", entry.cells);
          render();
        }
        return;
      }
      const source = target.closest("[data-nyz-source]");
      if (source) {
        const parts = source.dataset.nyzSource.split(":");
        toggleSource(parts[0] === "house" ? { kind: "house", index: Number(parts[1]) } : { kind: "enclosure", uid: parts[1] });
        return;
      }
      const acquire = target.closest("[data-nyz-acq]");
      if (acquire) {
        chooseAcquireAnimal(acquire.dataset.nyzAcq, false);
        return;
      }
      if (target.closest("[data-nyz-any]")) {
        chooseAcquireAnimal(null, true);
        return;
      }
      const anySpecies = target.closest("[data-nyz-anyspecies]");
      if (anySpecies) {
        chooseAcquireAnimal(anySpecies.dataset.nyzAnyspecies, true);
        return;
      }
      const supplement = target.closest("[data-nyz-supp]");
      if (supplement && sel && sel.kind === "acquire") {
        const index = Number(supplement.dataset.nyzSupp);
        sel.supplement = sel.supplement === index ? null : index;
        render();
        return;
      }
      const breed = target.closest("[data-nyz-breed]");
      if (breed) {
        toggleBreedPick(breed.dataset.nyzBreed);
        return;
      }
      const breedSupplement = target.closest("[data-nyz-breed-supp]");
      if (breedSupplement && sel && sel.kind === "breed") {
        const parts = breedSupplement.dataset.nyzBreedSupp.split(":");
        const pick = sel.picks.find((item) => item.uid === parts[0]);
        if (pick) {
          const index = Number(parts[1]);
          pick.house = pick.house === index ? null : index;
          render();
        }
        return;
      }
      const bonus = target.closest("[data-nyz-bonus]");
      if (bonus) {
        toggleBonusPick(bonus.dataset.nyzBonus);
        return;
      }
      const bonusSupplement = target.closest("[data-nyz-bonus-supp]");
      if (bonusSupplement && sel && sel.kind === "bonus") {
        const index = Number(bonusSupplement.dataset.nyzBonusSupp);
        sel.house = sel.house === index ? null : index;
        render();
        return;
      }
      const act = target.closest("[data-nyz-act]");
      if (act) {
        if (!act.disabled) onActionClick(act.dataset.nyzAct);
        return;
      }
      const tipNode = target.closest("[data-nyz-tip]");
      if (tipNode && !target.closest("button")) {
        showTip(tipNode);
        return;
      }
      if (!target.closest("button") && sel) clearSelection();
    }

    function hintSection(title, bodyHtml) {
      return '<section class="obg-help-section"><h3>' + escape(title) + "</h3>" + bodyHtml + "</section>";
    }

    function hintContent(language) {
      const zh = language !== "en";
      const text = (zhText, enText) => (zh ? zhText : enText);
      const speciesLabel = (id) => {
        const info = (view && view.static ? view.static.species : []).find((entry) => entry.id === id);
        return info ? (zh ? info.name_zh : info.name_en) : id;
      };
      if (!view) {
        return hintSection(text("现在可以做什么", "What you can do now"),
          "<p>" + escape(text("游戏还没开始。准备好之后在 Room Control 里点 Start。", "The game has not started yet. Ready up, then press Start in Room Control.")) + "</p>");
      }
      const player = me();
      const blocks = [];
      let now = "";
      if (view.phase === "game_over") {
        now = text("本局已经结束。点终局面板里的 Play Again 再来一局。", "The game is over. Press Play Again on the final scores panel for another game.");
      } else if (view.phase === "final_review") {
        now = (view.ready || []).includes(view.you)
          ? text("你已经确认，正在等其他人确认。", "You confirmed. Waiting for the other players.")
          : text("点 Confirm final scores 确认最终得分。", "Press Confirm final scores to confirm the final scores.");
      } else if (view.phase === "setup") {
        now = player && player.setup_done
          ? text("你已经摆完起始围栏，等对手完成。", "You finished placing. Wait for your opponent.")
          : text("从手里点一块起始围栏，在网格上选位置后确认。大块先放，边角留给以后。",
            "Tap a starting enclosure in your hand, pick a spot on the grid and confirm. Place big tiles first and keep corners free.");
      } else if (!player) {
        now = text("你在观战，不能操作。", "You are watching and cannot act.");
      } else if (view.active !== view.you) {
        now = text("现在轮到 " + nameOf(view.active) + "，等他操作完。", "It is " + nameOf(view.active) + "'s turn. Wait for them to finish.");
      } else {
        const messages = {
          move: text("点行动条上高亮的分区移动大象。带动物图标的彩色竖条表示跨过繁殖线。",
            "Tap a highlighted zone on the action strip to move the elephant. A coloured bar with an animal icon marks a crossed breeding line."),
          place_enclosure: text("把板块放进网格，用浮动按钮调整位置和朝向后点 Place。尽量贴着已有板块放，别留单格的小洞。",
            "Place the tile on the grid, adjust it with the floating buttons, then press Place. Keep it tight to existing tiles and avoid single-cell holes."),
          populate: text("从来源里选 1 到 2 只同种动物放进新围栏。优先用小屋里的动物，可以腾出小屋。",
            "Pick 1 or 2 animals of one species for the new enclosure. Prefer house animals so the house becomes free again."),
          acquire: text("点一只动物，再点高亮的小屋或围栏。放进围栏后可以顺带从小屋补 1 只同种动物。",
            "Tap an animal, then tap a highlighted house or enclosure. After placing into an enclosure you can also add 1 of the same species from a house."),
          keep_animal: text("小屋有空位时可以留下 1 只动物以后再用。不想留就点 Skip。",
            "If a house is free you may keep 1 animal for later. Press Skip if you do not want it."),
          place_attraction: text("从景点堆里选一块能放下的放进网格。优先选大的，1 格景点留到最后补洞。",
            "Pick an attraction that fits and place it. Take the big ones first and save one-cell attractions for the last gaps."),
          breed: text("在有 2 只以上该物种的围栏里各加 1 只幼崽，最多 2 个。快填满的围栏优先。",
            "Add 1 offspring to up to 2 enclosures that already hold 2 or more of that species. Favour enclosures that are nearly full."),
          bonus_breed: text("奖励繁殖：再选 1 个别的围栏加 1 只幼崽，物种不限。",
            "Bonus breeding: add 1 offspring in one other enclosure of any species."),
        };
        now = messages[view.phase] || "";
      }
      blocks.push(hintSection(text("现在可以做什么", "What you can do now"), "<p>" + escape(now) + "</p>"));
      if (player && view.phase !== "game_over" && view.phase !== "final_review") {
        const items = [];
        const rivals = view.players.filter((member) => member.player_id !== view.you);
        if (rivals.length) {
          const lead = Math.min(...rivals.map((member) => member.empty));
          if (player.empty < lead) {
            items.push(text("你只剩 " + player.empty + " 格空地，对手最少还有 " + lead + " 格。保持领先，优先拿能盖最多格子的板块。",
              "You have " + player.empty + " empty cells left and the closest rival has " + lead + ". Keep the lead by taking tiles that cover the most cells."));
          } else if (player.empty > lead + 6) {
            items.push(text("对手中最快的只剩 " + lead + " 格，你还有 " + player.empty + " 格。多拿大块围栏，景点也尽量选大的。",
              "The fastest rival has only " + lead + " empty cells and you have " + player.empty + ". Take big enclosures and the largest attractions you can."));
          } else {
            items.push(text("你还有 " + player.empty + " 格空地，对手最少 " + lead + " 格，差距不大。板块和动物要轮流拿，别只顾一边。",
              "You have " + player.empty + " empty cells and the closest rival has " + lead + ", so it is close. Balance tiles and animals instead of focusing on one."));
          }
        }
        const freeHouses = player.houses.filter((animal) => !animal).length;
        const fences = Object.values(player.enclosures).filter((record) => record.kind === "enclosure" && record.animal);
        if (!fences.length) {
          items.push(text("你还没有带动物的围栏。先拿板块建围栏，再把小屋里的动物放进去。",
            "You have no enclosure with animals yet. Take a tile first, then move animals from your houses into it."));
        }
        if (freeHouses === 0) {
          items.push(text("你的小屋全满了。去动物格之前，先把动物放进围栏或填满一个围栏腾出位置。",
            "All your houses are full. Before taking more animals, move them into enclosures or score one enclosure to free space."));
        }
        const nearly = fences.filter((record) => record.size - record.count === 1).length;
        if (nearly) {
          items.push(text("你有 " + nearly + " 个围栏只差 1 只就填满，往里放动物能换到景点板块。",
            "You have " + nearly + " enclosure(s) one animal short of full. Filling them earns attraction tiles."));
        }
        const ready = {};
        fences.forEach((record) => {
          if (record.count >= 2 && record.count < record.size) ready[record.animal] = (ready[record.animal] || 0) + 1;
        });
        const readyKeys = Object.keys(ready);
        if (readyKeys.length) {
          items.push(text("能繁殖的物种有 " + readyKeys.map(speciesLabel).join("、") + "。大象跨过对应繁殖线时你都会得幼崽。",
            "Species ready to breed: " + readyKeys.map(speciesLabel).join(", ") + ". You gain offspring whenever the elephant crosses their breeding line."));
        }
        if (!items.length) {
          items.push(text("留意行动条上板块槽的剩余数量，板块只会越拿越小。",
            "Watch the tile slots on the action strip: tiles only get smaller as the game goes on."));
        }
        blocks.push(hintSection(text("局势和优先级", "Position and priorities"),
          "<ul>" + items.slice(0, 4).map((item) => "<li>" + escape(item) + "</li>").join("") + "</ul>"));
      }
      return blocks.join("");
    }

    // Simultaneous setup: the other player's actions advance the shared step,
    // so keep my own draft unless my own setup progress changed.
    function keepSetupDraft(previous) {
      if (!sel) return;
      const player = me();
      const before = (previous && previous.options) || {};
      const now = (view && view.options) || {};
      if (!player || player.setup_done || (before.placed || 0) !== (now.placed || 0)) {
        sel = null;
        return;
      }
      if (sel.kind === "tile" && !(now.hand || []).some((entry) => entry.id === sel.tileId)) sel = null;
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const previous = view;
      const newRoom = !previous || data.room_id !== activeRoom;
      const stepChanged = newRoom || previous.step !== data.view.step;
      const sameSetup = !newRoom && previous.phase === "setup" && data.view.phase === "setup";
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      if (stepChanged && !sameSetup) sel = null;
      else if (sameSetup) keepSetupDraft(previous);
      if (focus && !playerById(focus)) {
        focus = null;
        follow = true;
      }
      hideTip();
      render();
    }

    function syncRoomConfig(state) {
      const select = document.getElementById("newYorkZooVariant");
      const seed = document.getElementById("newYorkZooSeed");
      if (!state || state.game_type !== GAME_ID || !select) return;
      const signature = JSON.stringify([state.room_id]);
      if (configSignature !== signature) {
        select.value = state.game_config && state.game_config.variant === "fast" ? "fast" : "standard";
        if (seed) seed.value = "";
        configSignature = signature;
      }
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        sel = null;
        busy = false;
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
      window.updateNewYorkZooConfigUI();
    }

    panel.addEventListener("click", onClick);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest("[data-nyz-tip]");
      if (node && !node.closest("button")) showTip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !view) return;
      if (document.querySelector("dialog[open]")) return;
      clearSelection();
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("resize", () => { if (view) { renderBar(); hideTip(); } });
    window.addEventListener("scroll", () => { if (view) { positionBar(); hideTip(); } }, true);

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showNewYorkZooHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      const shell = panel.closest(".game-panel");
      if (shell) shell.classList.toggle("nyz-active", Boolean(visible));
      if (!visible) {
        help.close();
        explain.exit();
        hintWidget.close();
        hideTip();
      }
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.getNewYorkZooConfig = () => {
      const select = document.getElementById("newYorkZooVariant");
      const seedInput = document.getElementById("newYorkZooSeed");
      const config = { variant: select && select.value === "fast" ? "fast" : "standard" };
      const seed = seedInput ? parseInt(seedInput.value, 10) : NaN;
      if (Number.isFinite(seed)) config.seed = seed;
      return config;
    };
    window.updateNewYorkZooConfigUI = () => {
      const box = document.getElementById("newYorkZooConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };
    window.renderNewYorkZooGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    window.updateNewYorkZooConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
