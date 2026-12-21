(() => {
  "use strict";

  const GAME_ID = "survive";
  const panel = document.getElementById("survivePanel");
  const header = document.getElementById("surviveHeaderActions");
  const configBox = document.getElementById("surviveConfigBox");
  const byId = (suffix) => document.getElementById("survive" + suffix);

  const SVG_NS = "http://www.w3.org/2000/svg";
  const HEX_R = 20;
  const HEX_W = Math.sqrt(3) * HEX_R;
  const BOARD_W = 13.5 * HEX_W;
  const BOARD_H = 17 * HEX_R;
  // Breathing room around the board so the corner safe islands are never clipped.
  const PAD = 14;
  const VIEW_W = BOARD_W + PAD * 2;
  const VIEW_H = BOARD_H + PAD * 2;
  const ZOOMS = [1, 1.5, 2, 3];

  const PLAYER_COLORS = ["#d9534f", "#3b82c4", "#3fa55c", "#e0a52b"];
  const MONSTER_EMOJI = { serpent: "🐉", shark: "🦈", whale: "🐋" };
  const MONSTER_LABEL = { serpent: "sea serpent", shark: "shark", whale: "whale" };
  const TERRAIN_LABEL = { sea: "Sea", lagoon: "Lagoon", beach: "Beach", forest: "Forest", mountain: "Mountain", safe: "Safe island" };
  const TERRAIN_MARK = { beach: "B", forest: "F", mountain: "M" };

  const EFFECTS = {
    shark: { emoji: "🦈", name: "Shark", kind: "immediate", text: "A shark appears in this space and eats every swimmer there." },
    whale: { emoji: "🐋", name: "Whale", kind: "immediate", text: "A whale appears in this space and waits to capsize boats." },
    boat: { emoji: "⛵", name: "Boat", kind: "immediate", text: "A boat appears in this space and takes up to three swimmers aboard." },
    vortex: { emoji: "🌀", name: "Whirlpool", kind: "immediate", text: "Clears swimmers, creatures, boats and explorers in this space and every space next to it." },
    volcano: { emoji: "🌋", name: "Volcano", kind: "immediate", text: "The island sinks and the game ends at once." },
    dolphin: { emoji: "🐬", name: "Dolphin", kind: "start", text: "Move one of your swimmers 1 to 3 sea spaces." },
    wind: { emoji: "🌬️", name: "Favorable wind", kind: "start", text: "Move a boat you control 1 to 3 sea spaces." },
    move_serpent: { emoji: "🐉", name: "Move sea serpent", kind: "start", text: "Move any sea serpent to any sea space." },
    move_shark: { emoji: "🦈", name: "Move shark", kind: "start", text: "Move any shark to any sea space." },
    move_whale: { emoji: "🐋", name: "Move whale", kind: "start", text: "Move any whale to any sea space." },
    shark_defense: { emoji: "🛡️", name: "Shark defense", kind: "defense", text: "When another player moves a shark onto a space with your swimmer, remove that shark." },
    whale_defense: { emoji: "🛡️", name: "Whale defense", kind: "defense", text: "When another player moves a whale onto a space with a boat you control, remove that whale." }
  };

  const SURVIVE_EXPLAIN = {
    status: {
      zh: "Status · 状态：现在轮到谁，或者游戏是否结束。轮到你时，收起的房间控制会显示红边。",
      en: "Status: whose turn it is or whether the game is over. The collapsed room controls show a red edge on your turn."
    },
    tiles_left: {
      zh: "Tiles left(🏝️) · 剩余地块：岛上还没被移除的地块数量。地块越少，离火山(🌋)越近。",
      en: "Tiles left (🏝️): island tiles still standing. The fewer remain, the closer the volcano (🌋)."
    },
    moves: {
      zh: "Moves(👣) · 剩余步数：每回合 3 步，可以自由分给探险家、落水者和船。",
      en: "Moves (👣): you get 3 steps per turn and may split them freely among explorers, swimmers and boats."
    },
    die: {
      zh: "Die(🎲) · 怪物骰：移除地块后掷骰，并移动一只对应怪物。海怪(🐉)走 1 格，鲨鱼(🦈)走 1 到 2 格，鲸鱼(🐋)走 1 到 3 格。",
      en: "Die (🎲): after removing a tile you roll and move one matching creature. A sea serpent (🐉) moves 1 space, a shark (🦈) 1 to 2, a whale (🐋) 1 to 3."
    },
    announce: {
      zh: "Announcement · 最新行动：上一位玩家的公开行动。和你有关的条目会高亮。",
      en: "Announcement: the last public action. Entries that involve you are highlighted."
    },
    map: {
      zh: "Map · 地图：中央是正在下沉的岛，四角是安全岛(🏝️)。点亮你的探险家、船或怪物，再点亮起的格子完成行动。点空白处取消选择。",
      en: "Map: the sinking island in the middle and the four corner safe islands (🏝️). Tap one of your explorers, boats or creatures, then tap a highlighted space. Tap empty space to cancel."
    },
    zoom: {
      zh: "Zoom · 缩放：放大、缩小或 Fit 显示全图。放大后可以在地图内拖动。",
      en: "Zoom: zoom in, zoom out, or Fit to show the whole map. Once zoomed in you can drag inside the map."
    },
    legend: {
      zh: "Legend · 图例：地形、探险家、船和三种怪物的颜色与符号。",
      en: "Legend: the colours and symbols for terrain, explorers, boats and the three creatures."
    },
    cell_sea: {
      zh: "Sea · 海格：船和落水者在这里。落水者游进有鲨鱼(🦈)或海怪(🐉)的海格会立刻被吃掉。",
      en: "Sea: boats and swimmers live here. A swimmer that enters a space with a shark (🦈) or sea serpent (🐉) is eaten at once."
    },
    cell_lagoon: {
      zh: "Lagoon · 潟湖：开局时每座潟湖里有一只海怪(🐉)，周围的板块被移除后它才能游出来。",
      en: "Lagoon: each lagoon starts with a sea serpent (🐉) that can only leave once the tiles around it are gone."
    },
    cell_beach: {
      zh: "Beach(🏖️) · 海滩：最先被移除的地块，背面翻出后立刻生效或进入手牌。",
      en: "Beach (🏖️): removed first. Its hidden back resolves at once or goes to your hand."
    },
    cell_forest: {
      zh: "Forest(🌲) · 森林：海滩全部移除后才轮到森林。",
      en: "Forest (🌲): removed only after every beach tile is gone."
    },
    cell_mountain: {
      zh: "Mountain(⛰️) · 山地：最后被移除。火山(🌋)只会藏在森林或山地里。",
      en: "Mountain (⛰️): removed last. The volcano (🌋) is always hidden under a forest or mountain tile."
    },
    cell_safe: {
      zh: "Safe island(🏝️) · 安全岛：四角的安全岛。探险家从这里上岸才算获救并计分。旁边带锚(⚓)标记的海格是登陆点。",
      en: "Safe island (🏝️): the four corners. Explorers score only when they step ashore here. Sea spaces marked with an anchor (⚓) are the landing spaces."
    },
    explorer: {
      zh: "Explorer · 探险家：圆点是探险家，颜色属于它的玩家，数字是分值。对手的分值在游戏结束前是隐藏的。",
      en: "Explorer: each dot is one explorer in its owner's colour. The number is its value. Rival values stay hidden until the game ends."
    },
    boat: {
      zh: "Boat(⛵) · 船：每艘最多载 3 人，每个海格最多 1 艘。空船谁都能开，载人船由船上人数最多的玩家控制。",
      en: "Boat (⛵): holds up to 3 explorers, one boat per sea space. Anyone may move an empty boat. A loaded boat is controlled by the player with the most explorers aboard."
    },
    monster_serpent: {
      zh: "Sea serpent(🐉) · 海怪：移动 1 格。进入有载人船的海格会毁掉船和船上所有人，并吃掉这一格的落水者。",
      en: "Sea serpent (🐉): moves 1 space. Entering a space with a loaded boat destroys the boat and everyone aboard and eats every swimmer there."
    },
    monster_shark: {
      zh: "Shark(🦈) · 鲨鱼：移动 1 到 2 格。进入有落水者的海格就停下并吃掉他们，不影响船。",
      en: "Shark (🦈): moves 1 to 2 spaces. It stops as soon as it enters a space with swimmers and eats them. Boats are safe."
    },
    monster_whale: {
      zh: "Whale(🐋) · 鲸鱼：移动 1 到 3 格。进入有载人船的海格就停下并撞沉它，乘客落水。",
      en: "Whale (🐋): moves 1 to 3 spaces. It stops in a space with a loaded boat and capsizes it. The passengers become swimmers."
    },
    players: {
      zh: "Players · 玩家：每位玩家的颜色、名字，以及已获救(🏝️)、已损失(💀)、手牌(🃏)和还在场上的探险家数量。",
      en: "Players: each player's colour and name, plus explorers saved (🏝️), lost (💀), tiles in hand (🃏) and explorers still on the board."
    },
    player: {
      zh: "Player · 玩家：色点对应地图上的探险家和船。轮到的玩家有橙色边框。",
      en: "Player: the colour dot matches explorers and boats on the map. The player on turn has an orange border."
    },
    hand: {
      zh: "Your tiles · 你的板块：翻出的红色板块会进这里。回合开始时可以打出一张，防御板块在别人移动怪物时使用。",
      en: "Your tiles: revealed red tiles come here. You may play one start-of-turn tile on your turn. Defense tiles are used when another player moves a creature."
    },
    start_tile: {
      zh: "Start-of-turn tile · 回合开始板块：轮到你时点一张，再在地图上选目标。用过的板块会被丢弃。",
      en: "Start-of-turn tile: on your turn tap one, then pick its target on the map. Played tiles are discarded."
    },
    defense_tile: {
      zh: "Defense tile(🛡️) · 防御板块：只能在别人的回合使用。别人把鲨鱼(🦈)或鲸鱼(🐋)移到你的单位所在海格时，系统会问你是否打出。",
      en: "Defense tile (🛡️): used only on another player's turn. When a rival moves a shark (🦈) or whale (🐋) onto your unit, the game asks whether to play it."
    },
    prompt: {
      zh: "Prompt · 操作提示：告诉你这一步要做什么。",
      en: "Prompt: what you can do in the current step."
    },
    skip_tile: {
      zh: "Skip tile · 跳过板块：不打出回合开始板块，直接进入移动。",
      en: "Skip tile: play no start-of-turn tile and go straight to movement."
    },
    end_move: {
      zh: "End movement · 结束移动：不再花剩余步数，直接进入移除地块。",
      en: "End movement: stop spending steps and go straight to removing a tile."
    },
    auto_setup: {
      zh: "Auto-place remaining · 随机摆完：让系统把你剩下的探险家或船随机放到合法位置。",
      en: "Auto-place remaining: let the game place the rest of your explorers or boats on random legal spaces."
    },
    remove_confirm: {
      zh: "Remove tile · 确认移除：选定地块后按这里才会移除。地块上的探险家会落水。",
      en: "Remove tile: confirms the highlighted tile. Explorers standing on it fall into the water."
    },
    board_confirm: {
      zh: "Confirm boarding · 确认上船：选好最多 3 名落水者后确认。",
      en: "Confirm boarding: confirm after choosing up to three swimmers."
    },
    defend_use: {
      zh: "Play defense(🛡️) · 打出防御：移除这只怪物，救下你的落水者或船。",
      en: "Play defense (🛡️): remove this creature and save your swimmer or boat."
    },
    defend_decline: {
      zh: "Decline · 不防御：保留板块，承受这次攻击。",
      en: "Decline: keep the tile and take the attack."
    },
    final: {
      zh: "Results · 结算：每位玩家获救探险家的分值明细和总分。所有真人确认后才能 Play Again。",
      en: "Results: each player's saved explorer values and total. Play Again unlocks once every human has confirmed."
    },
    confirm_end: {
      zh: "Confirm · 确认：确认已经看完最终结果。",
      en: "Confirm: acknowledge the final results."
    },
    play_again: {
      zh: "Play Again · 再来一局：用同样的玩家和设置原地开始新游戏。",
      en: "Play Again: start a fresh game in place with the same players and settings."
    },
    log: {
      zh: "Move log · 行动记录：按时间倒序列出本局的公开行动，和你有关的条目会高亮。",
      en: "Move log: the public actions of this game, newest first. Entries that involve you are highlighted."
    }
  };

  const SURVIVE_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "逃离亚特兰蒂斯 · Survive", en: "Survive: Escape from Atlantis!" },
    basic: {
      win: {
        zh: "把探险家送上四角的安全岛(🏝️)。翻出火山(🌋)板块时游戏立刻结束，那时安全岛上探险家总分最高的人获胜。",
        en: "Get your explorers onto the four corner safe islands (🏝️). The game ends the moment the volcano (🌋) tile is revealed, and the highest total among the explorers you saved wins."
      },
      turn: {
        zh: "轮到你时按顺序做四件事。可以先打出一张回合开始板块，然后花 3 步移动探险家或船，再移除一块地块，最后掷骰(🎲)并移动一只怪物。",
        en: "On your turn do four things in order. Optionally play one start-of-turn tile, spend 3 steps moving explorers and boats, remove one island tile, then roll the die (🎲) and move one creature."
      },
      key: {
        zh: "地块按海滩、森林、山地的顺序被移除，上面的探险家会落水。分值高的探险家要早点上船(⛵)，别在鲨鱼(🦈)或海怪(🐉)旁边游泳。",
        en: "Tiles sink in order, beach, forest, then mountain, and explorers on them fall into the water. Get your high-value explorers onto boats (⛵) early and never swim beside a shark (🦈) or a sea serpent (🐉)."
      }
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标与准备", en: "Goal and setup" },
        html: {
          zh: "<p>2 到 4 人。岛上有 40 块地块，分别是 16 块海滩、16 块森林和 8 块山地，中间 5 座潟湖各有一只海怪(🐉)。</p>"
            + "<p>开局轮流把 10 个探险家放到没有探险家的地块上，每块只放 1 个。然后轮流把 2 艘船(⛵)放到与地块相邻的海格，那里不能有船，也不能有海怪。</p>"
            + "<p>探险家的分值是隐藏的，只在最后翻开。打开 Memory aid 时，界面上会显示你自己探险家的分值。</p>",
          en: "<p>For 2 to 4 players. The island has 40 tiles, 16 beach, 16 forest and 8 mountain, and each of the five lagoons holds a sea serpent (🐉).</p>"
            + "<p>Take turns placing your 10 explorers, one per tile, on tiles without an explorer. Then take turns placing 2 boats (⛵) on sea spaces next to a tile that hold no boat and no sea serpent.</p>"
            + "<p>Explorer values stay hidden until the end. With Memory aid on, the game shows the values of your own explorers.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Your turn" },
        html: {
          zh: "<p>1. 回合开始板块：可以打出一张手里的红色板块，也可以跳过。</p>"
            + "<p>2. 移动：一共 3 步，自由分给探险家和船。</p>"
            + "<p>3. 移除地块：必须选与海相邻的地块，顺序是先海滩、再森林、最后山地。地块上的探险家会落水，然后翻看背面的效果。</p>"
            + "<p>4. 掷骰(🎲)：掷出哪种怪物，就移动盘上的一只这种怪物。海怪(🐉)走 1 格，鲨鱼(🦈)走 1 到 2 格，鲸鱼(🐋)走 1 到 3 格。</p>",
          en: "<p>1. Start-of-turn tile: you may play one red tile from your hand or skip.</p>"
            + "<p>2. Movement: spend 3 steps freely among explorers and boats.</p>"
            + "<p>3. Remove a tile: it must touch the sea, and tiles go in the order beach, forest, mountain. Explorers on it fall into the water and the effect on its back is resolved.</p>"
            + "<p>4. Roll the die (🎲) and move one creature of that type. A sea serpent (🐉) moves 1 space, a shark (🦈) 1 to 2, a whale (🐋) 1 to 3.</p>"
        }
      },
      {
        id: "move",
        label: { zh: "移动规则", en: "Movement" },
        html: {
          zh: "<p>在陆地上，探险家一步走到相邻的地块，可以和别人叠在一起。</p>"
            + "<p>从陆地可以走进相邻的海格，那里有空位就上船(⛵)，否则下水。下水或上船之后不能再回到岛上。</p>"
            + "<p>落水者每回合只能游 1 格，从陆地或船下水也算这一次。落水者只能登上同一格里的船。</p>"
            + "<p>每艘船最多坐 3 人，每个海格最多停 1 艘船。空船谁都能开，载人船由船上人数最多的玩家控制，人数相同时共同控制。</p>"
            + "<p>船停进安全岛(🏝️)旁的登陆海格后，每名探险家花 1 步下船上岸。落水者从相邻海格游上安全岛也花 1 步。</p>",
          en: "<p>On land an explorer moves one step to an adjacent tile and may share it with others.</p>"
            + "<p>From land an explorer may enter an adjacent sea space, boarding a boat (⛵) there if it has room, otherwise swimming. Once in the sea an explorer cannot return to the island.</p>"
            + "<p>A swimmer may swim only 1 space per turn, and entering the water from land or a boat uses that swim. A swimmer boards only a boat in the same space.</p>"
            + "<p>A boat holds at most 3 explorers and each sea space holds one boat. Anyone may move an empty boat. A loaded boat is controlled by the player with the most explorers aboard, or jointly on a tie.</p>"
            + "<p>When a boat sits in a landing space beside a safe island (🏝️), each explorer pays 1 step to go ashore. A swimmer pays 1 step to swim from an adjacent space onto the safe island.</p>"
        }
      },
      {
        id: "tiles",
        label: { zh: "地块背面", en: "Tile effects" },
        html: {
          zh: "<p>绿色框的地块翻出后立刻生效。鲨鱼(🦈)出现在这个海格并吃掉落水者。鲸鱼(🐋)出现并等着撞船。船(⛵)出现并最多接走 3 名落水者。漩涡(🌀)清空这个海格和相邻海格里的落水者、怪物、船和探险家。火山(🌋)直接结束游戏。</p>"
            + "<p>红色框的地块翻出后进你的手牌。轮到你时可以打出一张。海豚(🐬)让你的一名落水者游 1 到 3 格，顺风(🌬️)让你控制的船走 1 到 3 格，另有三种板块能把任意一只海怪(🐉)、鲨鱼(🦈)或鲸鱼(🐋)移到任意海格。</p>"
            + "<p>防御板块(🛡️)只能在别人的回合使用。别人把鲨鱼(🦈)移到你落水者所在的海格时，可以打出防鲨鱼移除那只鲨鱼。别人把鲸鱼(🐋)移到你控制的船所在的海格时，可以打出防鲸鱼移除那只鲸鱼。</p>",
          en: "<p>Green tiles resolve at once. A shark (🦈) appears in that space and eats the swimmers. A whale (🐋) appears and waits to capsize boats. A boat (⛵) appears and takes up to three swimmers aboard. A whirlpool (🌀) clears swimmers, creatures, boats and explorers in that space and every space next to it. The volcano (🌋) ends the game.</p>"
            + "<p>Red tiles go to your hand, and you may play one at the start of your turn. Dolphin (🐬) moves one of your swimmers 1 to 3 spaces, favorable wind (🌬️) moves a boat you control 1 to 3 spaces, and three more tiles move any sea serpent (🐉), shark (🦈) or whale (🐋) to any sea space.</p>"
            + "<p>Defense tiles (🛡️) are used only on another player's turn. When a rival moves a shark (🦈) onto a space with your swimmer, shark defense removes that shark. When a rival moves a whale (🐋) onto a space with a boat you control, whale defense removes that whale.</p>"
        }
      },
      {
        id: "creatures",
        label: { zh: "怪物袭击", en: "Creature attacks" },
        html: {
          zh: "<p>海怪(🐉)进入有载人船的海格，会毁掉船和船上所有人，并吃掉这一格的落水者。空船不受影响。</p>"
            + "<p>鲨鱼(🦈)进入有落水者的海格就停下，吃掉这一格所有落水者，不影响船。</p>"
            + "<p>鲸鱼(🐋)进入有载人船的海格就停下，撞沉船，乘客落水。如果那一格还有鲨鱼(🦈)或海怪(🐉)，落水者也会被吃掉。</p>"
            + "<p>落水者游进有鲨鱼(🦈)或海怪(🐉)的海格会立刻被吃掉。载人的船驶进有海怪(🐉)或鲸鱼(🐋)的海格会沉没。</p>",
          en: "<p>A sea serpent (🐉) that enters a space with a loaded boat destroys the boat and everyone aboard and eats every swimmer there. Empty boats are safe.</p>"
            + "<p>A shark (🦈) stops as soon as it enters a space with swimmers and eats them all. Boats are safe.</p>"
            + "<p>A whale (🐋) stops in a space with a loaded boat and capsizes it. The passengers become swimmers, and a shark (🦈) or sea serpent (🐉) in that space eats them.</p>"
            + "<p>A swimmer that enters a space with a shark (🦈) or sea serpent (🐉) is eaten at once. A loaded boat that sails into a space with a sea serpent (🐉) or whale (🐋) sinks.</p>"
        }
      },
      {
        id: "ending",
        label: { zh: "结束与计分", en: "End and scoring" },
        html: {
          zh: "<p>火山(🌋)板块被翻出时，剩下的岛屿和所有还没到安全岛(🏝️)的探险家全部消失，游戏结束。把到达安全岛的探险家翻面求和，总分最高的人获胜，平手并列。</p>"
            + "<p>如果盘面上已经没有任何探险家，游戏也会立刻结束。</p>",
          en: "<p>When the volcano (🌋) tile is revealed, the rest of the island and every explorer not on a safe island (🏝️) are destroyed and the game ends. Reveal the explorers you saved and add their values. The highest total wins, and a tie is shared.</p>"
            + "<p>The game also ends at once when no explorer is left on the board.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Online notes" },
        html: {
          zh: "<p>点地图上的探险家、船或怪物，再点亮起的格子完成行动。点空白处取消选择。地图下方可以放大、缩小和 Fit 显示全图。</p>"
            + "<p>移除地块这一步先点地块，再按 Remove tile 确认。摆放阶段可以按 Auto-place remaining 让系统随机摆完你剩下的单位。</p>"
            + "<p>对手的探险家分值、手牌和未翻开的板块背面都是隐藏的。AI 只使用公开信息和自己的分值。</p>",
          en: "<p>Tap an explorer, boat or creature on the map, then tap a highlighted space. Tap empty space to cancel. Zoom in, zoom out and Fit sit below the map.</p>"
            + "<p>To remove a tile, tap it and then press Remove tile. During setup you can press Auto-place remaining to place the rest of your units at random.</p>"
            + "<p>Rival explorer values, hands and unrevealed tile backs are hidden. The AI uses only public information and its own values.</p>"
        }
      }
    ]
  };

  const LEGEND = [
    { swatch: "#ecd9a0", label: "Beach", tip: "Beach (🏖️): removed first.", explain: "cell_beach" },
    { swatch: "#6fae62", label: "Forest", tip: "Forest (🌲): removed after the beaches.", explain: "cell_forest" },
    { swatch: "#9aa0aa", label: "Mountain", tip: "Mountain (⛰️): removed last.", explain: "cell_mountain" },
    { swatch: "#f6c85f", label: "Safe island", tip: "Safe island (🏝️): explorers score only here.", explain: "cell_safe" },
    { swatch: "#1d5c86", label: "Lagoon", tip: "Lagoon: starts with a sea serpent (🐉).", explain: "cell_lagoon" },
    { swatch: "#2c7aa8", label: "Sea", tip: "Sea: boats and swimmers.", explain: "cell_sea" },
    { emoji: "●", label: "Explorer", tip: "Explorer: colour is the owner, number is the value.", explain: "explorer" },
    { emoji: "⛵", label: "Boat", tip: "Boat (⛵): up to 3 explorers.", explain: "boat" },
    { emoji: "🐉", label: "Serpent", tip: "Sea serpent (🐉): destroys loaded boats and eats swimmers.", explain: "monster_serpent" },
    { emoji: "🦈", label: "Shark", tip: "Shark (🦈): eats swimmers.", explain: "monster_shark" },
    { emoji: "🐋", label: "Whale", tip: "Whale (🐋): capsizes loaded boats.", explain: "monster_whale" }
  ];

  let view = null;
  let model = null;
  let selection = null;
  let boardChoice = [];
  let sending = false;
  let sendTimer = null;
  let tipTimer = null;
  let configSignature = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;
  let zoomIndex = 0;
  let panX = BOARD_W / 2;
  let panY = BOARD_H / 2;
  let drag = null;
  let fitFrame = 0;

  /* ---------------- helpers ---------------- */
  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value != null) node.textContent = value;
    return node;
  }
  function svgEl(tag, attrs, value) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs || {}).forEach(([key, val]) => node.setAttribute(key, String(val)));
    if (value != null) node.textContent = value;
    return node;
  }
  function text(suffix, value) {
    const node = byId(suffix);
    if (node) node.textContent = value;
  }
  function lang() {
    try {
      return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
    } catch (error) {
      return "zh";
    }
  }
  const say = (zh, en) => (lang() === "en" ? en : zh);
  function connected() {
    return typeof socket !== "undefined" && Boolean(socket && socket.connected);
  }
  function playerRow(playerId) {
    return (view?.players || []).find((player) => player.player_id === playerId) || null;
  }
  function playerName(playerId) {
    return playerRow(playerId)?.name || playerId || "—";
  }
  function playerColor(playerId) {
    const row = playerRow(playerId);
    return PLAYER_COLORS[(row ? row.color : 0) % PLAYER_COLORS.length];
  }
  function playerInitial(playerId) {
    const name = String(playerName(playerId) || "?").trim();
    return (Array.from(name)[0] || "?").toUpperCase();
  }
  function legal(kind) {
    return Boolean(view) && (view.legal_actions || []).includes(kind);
  }
  function can(kind) {
    return !sending && legal(kind) && connected();
  }
  function actor() {
    if (!view || view.game_over) return null;
    const pending = view.pending;
    if (pending?.type === "defense") return pending.defender;
    if (pending?.type === "board_select") return pending.player;
    return view.current_turn;
  }
  function yourTurn() {
    return Boolean(view) && actor() === view.you;
  }
  function canAct() {
    return yourTurn() && !sending && connected();
  }
  function push(map, key, value) {
    if (key == null) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  }
  function fitLabel(node, minPx = 10.5) {
    if (!node || !node.clientWidth) return;
    node.style.fontSize = "";
    let size = parseFloat(getComputedStyle(node).fontSize) || 13;
    node.style.fontSize = size + "px";
    while (size > minPx && node.scrollWidth > node.clientWidth + 1) {
      size -= 0.5;
      node.style.fontSize = size + "px";
    }
  }
  function scheduleFit() {
    if (fitFrame || typeof requestAnimationFrame !== "function") return;
    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      panel.querySelectorAll(".survive-name, .survive-final-heading strong").forEach((node) => fitLabel(node));
      const heading = panel.closest(".game-panel")?.querySelector(".game-panel-title h2");
      if (heading) fitLabel(heading, 14);
    });
  }

  /* ---------------- geometry ---------------- */
  function cellCenter(row, col) {
    return { x: (col + (row % 2) * 0.5 + 0.5) * HEX_W, y: (row * 1.5 + 1) * HEX_R };
  }
  function hexPoints(cx, cy, radius = HEX_R) {
    const points = [];
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI / 180) * (60 * index - 30);
      points.push((cx + radius * Math.cos(angle)).toFixed(2) + "," + (cy + radius * Math.sin(angle)).toFixed(2));
    }
    return points.join(" ");
  }

  /* ---------------- board model ---------------- */
  function buildModel() {
    const cells = view.board.cells || [];
    const cellById = new Map(cells.map((cell) => [cell.id, cell]));
    const boatsById = new Map((view.board.boats || []).map((boat) => [boat.id, boat]));
    const explorersById = new Map();
    const landByCell = new Map();
    const seaByCell = new Map();
    (view.board.explorers || []).forEach((explorer) => {
      explorersById.set(explorer.id, explorer);
      if (explorer.location === "land") push(landByCell, explorer.cell, explorer);
      else if (explorer.location === "sea") push(seaByCell, explorer.cell, explorer);
    });
    const boatByCell = new Map((view.board.boats || []).map((boat) => [boat.cell, boat]));
    const monstersById = new Map();
    const monstersByCell = new Map();
    (view.board.monsters || []).forEach((monster) => {
      monstersById.set(monster.id, monster);
      push(monstersByCell, monster.cell, monster);
    });
    const danger = new Set();
    const sink = new Set();
    monstersByCell.forEach((list, cellId) => {
      list.forEach((monster) => {
        if (monster.type === "serpent" || monster.type === "shark") danger.add(cellId);
        if (monster.type === "serpent" || monster.type === "whale") sink.add(cellId);
      });
    });
    return {
      cells, cellById, boatsById, explorersById, landByCell, seaByCell,
      boatByCell, monstersById, monstersByCell, danger, sink,
      landing: new Set(view.board.landing_cells || []),
      safe: new Set(view.board.safe_cells || [])
    };
  }
  function explorerCell(explorer) {
    if (!explorer) return null;
    if (explorer.location === "boat") return model.boatsById.get(explorer.boat)?.cell ?? null;
    return explorer.cell;
  }

  /* ---------------- selection and targets ---------------- */
  function unitsAt(cellId) {
    const out = [];
    const options = view.options || {};
    const tileId = selection?.type === "tile" ? selection.tileId : selection?.tile;
    if (tileId) {
      const opts = options.tiles?.[tileId] || {};
      const effect = selection.effect;
      if (opts.explorers) {
        Object.keys(opts.explorers).forEach((eid) => {
          const explorer = model.explorersById.get(eid);
          if (explorer && explorer.cell === cellId) out.push({ type: "unit", kind: "explorer", id: eid, cell: cellId, tile: tileId, effect });
        });
      }
      if (opts.boats) {
        Object.keys(opts.boats).forEach((bid) => {
          const boat = model.boatsById.get(bid);
          if (boat && boat.cell === cellId) out.push({ type: "unit", kind: "boat", id: bid, cell: cellId, tile: tileId, effect });
        });
      }
      if (opts.monsters) {
        Object.keys(opts.monsters).forEach((mid) => {
          const monster = model.monstersById.get(mid);
          if (monster && monster.cell === cellId) out.push({ type: "unit", kind: "monster", id: mid, cell: cellId, tile: tileId, effect });
        });
      }
      return out;
    }
    if (view.turn_step === "move") {
      Object.keys(options.moves || {}).forEach((eid) => {
        const explorer = model.explorersById.get(eid);
        if (explorer && explorerCell(explorer) === cellId) out.push({ type: "unit", kind: "explorer", id: eid, cell: cellId });
      });
      Object.keys(options.boat_moves || {}).forEach((bid) => {
        const boat = model.boatsById.get(bid);
        if (boat && boat.cell === cellId) out.push({ type: "unit", kind: "boat", id: bid, cell: cellId });
      });
    } else if (view.turn_step === "monster") {
      Object.keys(options.monster_moves || {}).forEach((mid) => {
        const monster = model.monstersById.get(mid);
        if (monster && monster.cell === cellId) out.push({ type: "unit", kind: "monster", id: mid, cell: cellId });
      });
    }
    return out;
  }
  function destinationsFor(sel) {
    const options = view.options || {};
    if (!sel || sel.type !== "unit") return [];
    if (sel.tile) {
      const opts = options.tiles?.[sel.tile] || {};
      if (sel.kind === "explorer") return (opts.explorers?.[sel.id] || []).map((to) => ({ to, kind: "tile" }));
      if (sel.kind === "boat") return (opts.boats?.[sel.id] || []).map((to) => ({ to, kind: "tile" }));
      if (sel.kind === "monster") return (opts.monsters?.[sel.id] || []).map((to) => ({ to, kind: "tile" }));
      return [];
    }
    if (sel.kind === "explorer") return (options.moves?.[sel.id] || []).map((entry) => ({ to: entry.to, kind: entry.kind }));
    if (sel.kind === "boat") return (options.boat_moves?.[sel.id] || []).map((entry) => ({ to: entry.to, kind: entry.kind }));
    if (sel.kind === "monster") return (options.monster_moves?.[sel.id] || []).map((to) => ({ to, kind: "monster" }));
    return [];
  }
  function targetMap() {
    const targets = new Map();
    if (!view || !model) return targets;
    const options = view.options || {};
    const add = (cellId, removable) => {
      if (cellId == null) return;
      targets.set(cellId, { danger: model.danger.has(cellId) || model.sink.has(cellId), removable: Boolean(removable) });
    };
    if (!canAct()) return targets;
    if (view.phase === "setup_explorers") (options.place_explorer || []).forEach((cellId) => add(cellId));
    else if (view.phase === "setup_boats") (options.place_boat || []).forEach((cellId) => add(cellId));
    else if (options.board_select) {
      (options.board_select.candidates || []).forEach((eid) => add(model.explorersById.get(eid)?.cell));
    } else if (selection?.type === "unit") {
      destinationsFor(selection).forEach((entry) => add(entry.to));
    } else if (selection?.type === "remove") {
      add(selection.cell, true);
    } else if (view.turn_step === "remove_tile") {
      (options.removable || []).forEach((cellId) => add(cellId, true));
    }
    return targets;
  }

  /* ---------------- tooltip ---------------- */
  function hideTip() {
    clearTimeout(tipTimer);
    byId("Tooltip")?.classList.add("hidden");
  }
  function showTipAt(rect, message, autoHide) {
    if (!message || explainWidget?.isActive() || helpWidget?.isOpen() || hintWidget?.isOpen()) return;
    const tooltip = byId("Tooltip");
    if (!tooltip || !rect) return;
    clearTimeout(tipTimer);
    tooltip.textContent = message;
    tooltip.classList.remove("hidden");
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, innerWidth - box.width - 12));
    const top = rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7);
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }
  function showTip(target, autoHide) {
    showTipAt(target?.getBoundingClientRect(), target?.dataset?.surviveTip, autoHide);
  }
  function cellTip(cellId) {
    const cell = model.cellById.get(cellId);
    if (!cell) return "";
    const parts = [TERRAIN_LABEL[cell.terrain === "sea" && cell.lagoon ? "lagoon" : cell.terrain]];
    if (cell.tile) parts.push("tile still standing");
    const land = model.landByCell.get(cellId) || [];
    const sea = model.seaByCell.get(cellId) || [];
    const boat = model.boatByCell.get(cellId);
    if (land.length) parts.push(land.length + " explorer" + (land.length === 1 ? "" : "s") + " on land");
    if (sea.length) parts.push(sea.length + " swimmer" + (sea.length === 1 ? "" : "s"));
    if (boat) parts.push("boat with " + boat.explorers.length + "/3");
    const monsters = model.monstersByCell.get(cellId) || [];
    if (monsters.length) parts.push(monsters.map((monster) => MONSTER_LABEL[monster.type]).join(", "));
    if (model.landing.has(cellId)) parts.push("landing space next to a safe island");
    return parts.join(" · ");
  }

  /* ---------------- actions ---------------- */
  function send(action) {
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => { sending = false; render(); }, 2500);
    selection = null;
    hideTip();
    render();
    sendAction(action);
  }
  function performMove(sel, dest) {
    if (sel.tile) {
      const action = { type: "play_tile", tile: sel.tile, to: dest.to };
      if (sel.kind === "explorer") action.explorer_id = sel.id;
      if (sel.kind === "boat") action.boat_id = sel.id;
      if (sel.kind === "monster") action.monster_id = sel.id;
      send(action);
      return;
    }
    if (sel.kind === "explorer") {
      send({ type: "move_explorer", explorer_id: sel.id, to: dest.to, kind: dest.kind });
    } else if (sel.kind === "boat") {
      send({ type: "move_boat", boat_id: sel.id, to: dest.to });
    } else if (sel.kind === "monster") {
      send({ type: "move_monster", monster_id: sel.id, to: dest.to });
    }
  }
  function toggleCandidate(eid) {
    if (boardChoice.includes(eid)) boardChoice = boardChoice.filter((id) => id !== eid);
    else if (boardChoice.length < 3) boardChoice = [...boardChoice, eid];
    render();
  }
  function onCellTap(cellId, anchor) {
    if (!view || !model) return;
    if (!canAct()) { showTipAt(anchor, cellTip(cellId), true); return; }
    const options = view.options || {};
    if (options.defense) return;
    if (options.board_select) {
      const candidates = (options.board_select.candidates || []).filter((eid) => model.explorersById.get(eid)?.cell === cellId);
      if (candidates.length) {
        const next = candidates.find((eid) => !boardChoice.includes(eid)) || candidates[0];
        toggleCandidate(next);
        return;
      }
      showTipAt(anchor, cellTip(cellId), true);
      return;
    }
    if (view.phase === "setup_explorers") {
      if ((options.place_explorer || []).includes(cellId)) send({ type: "place_explorer", cell: cellId });
      else showTipAt(anchor, cellTip(cellId), true);
      return;
    }
    if (view.phase === "setup_boats") {
      if ((options.place_boat || []).includes(cellId)) send({ type: "place_boat", cell: cellId });
      else showTipAt(anchor, cellTip(cellId), true);
      return;
    }
    if (selection?.type === "unit") {
      const dest = destinationsFor(selection).find((entry) => entry.to === cellId && entry.to !== selection.cell);
      if (dest) { performMove(selection, dest); return; }
    }
    const candidates = unitsAt(cellId);
    if (candidates.length) {
      let next = candidates[0];
      if (selection?.type === "unit" && selection.cell === cellId) {
        const index = candidates.findIndex((entry) => entry.id === selection.id && entry.kind === selection.kind);
        next = candidates[(index + 1) % candidates.length];
      }
      selection = next;
      hideTip();
      render();
      return;
    }
    if (view.turn_step === "remove_tile" && (options.removable || []).includes(cellId)) {
      selection = { type: "remove", cell: cellId };
      render();
      return;
    }
    if (selection) { selection = null; render(); return; }
    showTipAt(anchor, cellTip(cellId), true);
  }

  /* ---------------- zoom and pan ---------------- */
  function viewBox() {
    const zoom = ZOOMS[zoomIndex];
    const width = VIEW_W / zoom;
    const height = VIEW_H / zoom;
    const x = Math.max(-PAD, Math.min(BOARD_W + PAD - width, panX - width / 2));
    const y = Math.max(-PAD, Math.min(BOARD_H + PAD - height, panY - height / 2));
    return { x, y, width, height, zoom };
  }
  function applyViewBox() {
    const box = viewBox();
    const svg = byId("Map")?.querySelector("svg");
    if (svg) svg.setAttribute("viewBox", [box.x.toFixed(2), box.y.toFixed(2), box.width.toFixed(2), box.height.toFixed(2)].join(" "));
    byId("Map")?.classList.toggle("is-zoomed", box.zoom > 1);
    const zoomIn = byId("ZoomIn");
    const zoomOut = byId("ZoomOut");
    if (zoomIn) zoomIn.disabled = zoomIndex >= ZOOMS.length - 1;
    if (zoomOut) zoomOut.disabled = zoomIndex <= 0;
  }
  function zoomBy(delta) {
    const box = viewBox();
    panX = box.x + box.width / 2;
    panY = box.y + box.height / 2;
    zoomIndex = Math.max(0, Math.min(ZOOMS.length - 1, zoomIndex + delta));
    if (zoomIndex === 0) { panX = BOARD_W / 2; panY = BOARD_H / 2; }
    applyViewBox();
  }
  function zoomFit() {
    zoomIndex = 0;
    panX = BOARD_W / 2;
    panY = BOARD_H / 2;
    applyViewBox();
  }

  /* ---------------- map rendering ---------------- */
  function tokenPositions(count, cx, cy) {
    if (count <= 0) return [];
    if (count === 1) return [[cx, cy]];
    if (count === 2) return [[cx - 6.5, cy], [cx + 6.5, cy]];
    return [[cx - 9, cy + 2], [cx, cy - 5], [cx + 9, cy + 2]];
  }
  function drawToken(parent, x, y, explorer, selected) {
    const color = playerColor(explorer.owner);
    if (explorer.location === "sea") parent.append(svgEl("circle", { class: "survive-swim-ring", cx: x, cy: y, r: 7 }));
    const own = explorer.owner === view.you;
    parent.append(svgEl("circle", {
      class: "survive-token" + (own ? " is-own" : "") + (selected ? " is-selected" : ""),
      cx: x, cy: y, r: 5.2, fill: color
    }));
    const label = explorer.value != null ? String(explorer.value) : playerInitial(explorer.owner);
    parent.append(svgEl("text", { class: "survive-token-text", x, y: y + 0.3 }, label));
  }
  function renderMap() {
    const mapEl = byId("Map");
    const box = viewBox();
    const svg = svgEl("svg", {
      class: "survive-svg",
      viewBox: [box.x.toFixed(2), box.y.toFixed(2), box.width.toFixed(2), box.height.toFixed(2)].join(" "),
      preserveAspectRatio: "xMidYMid meet",
      role: "img",
      "aria-label": "Survive board"
    });
    const targets = targetMap();
    const chosen = new Set(boardChoice);
    model.cells.forEach((cell) => {
      const { x, y } = cellCenter(cell.row, cell.col);
      const group = svgEl("g", { "data-survive-cell": String(cell.id) });
      const terrainKey = cell.terrain === "sea" && cell.lagoon ? "lagoon" : cell.terrain;
      group.append(svgEl("polygon", { class: "survive-hex t-" + terrainKey, points: hexPoints(x, y) }));
      if (cell.terrain === "safe") {
        group.append(svgEl("text", { class: "survive-safe-label", x, y: y + 1 }, "🏝️"));
      } else if (cell.tile) {
        group.append(svgEl("text", { class: "survive-hex-mark", x, y: y - 11 }, TERRAIN_MARK[cell.terrain] || ""));
      }
      if (model.landing.has(cell.id)) group.append(svgEl("text", { class: "survive-landing-mark", x: x + 9, y: y + 12 }, "⚓"));
      const target = targets.get(cell.id);
      const selected = (selection?.type === "unit" && selection.cell === cell.id)
        || (selection?.type === "remove" && selection.cell === cell.id);
      if (selected) group.append(svgEl("polygon", { class: "survive-hl is-selected", points: hexPoints(x, y, HEX_R - 2) }));
      else if (target) {
        group.append(svgEl("polygon", {
          class: "survive-hl" + (target.removable ? " is-removable" : "") + (target.danger ? " is-danger" : ""),
          points: hexPoints(x, y, HEX_R - 2)
        }));
      }
      const boat = model.boatByCell.get(cell.id);
      const monsters = model.monstersByCell.get(cell.id) || [];
      const land = model.landByCell.get(cell.id) || [];
      const sea = model.seaByCell.get(cell.id) || [];
      const swimmers = sea.slice().sort((first, second) => Number(chosen.has(second.id)) - Number(chosen.has(first.id)));
      const show = (land.length ? land : swimmers).slice(0, 3);
      const extra = (land.length ? land.length : swimmers.length) - show.length;
      const tokenY = boat ? y - 4 : y + 1;
      tokenPositions(show.length, x, tokenY).forEach(([tx, ty], index) => {
        const explorer = show[index];
        const isSelected = (selection?.type === "unit" && selection.kind === "explorer" && selection.id === explorer.id)
          || (options_boardSelect() && chosen.has(explorer.id));
        drawToken(group, tx, ty, explorer, isSelected);
      });
      if (extra > 0) group.append(svgEl("text", { class: "survive-count", x: x + 11, y: y + 4 }, "+" + extra));
      if (boat) {
        const owner = boat.owner ? playerColor(boat.owner) : "#c9d1d9";
        group.append(svgEl("path", {
          class: "survive-boat",
          d: "M" + (x - 11) + "," + (y + 4) + " L" + (x + 11) + "," + (y + 4)
            + " L" + (x + 7) + "," + (y + 11) + " L" + (x - 7) + "," + (y + 11) + " Z",
          fill: owner
        }));
        group.append(svgEl("text", { class: "survive-count", x, y: y + 10.5 }, boat.explorers.length + "/3"));
      }
      monsters.slice(0, 3).forEach((monster, index) => {
        const mx = x - 9 + index * 9;
        const node = svgEl("text", {
          class: "survive-monster" + (selection?.type === "unit" && selection.kind === "monster" && selection.id === monster.id ? " is-selected" : ""),
          x: monsters.length === 1 ? x : mx,
          y: y - 9
        }, MONSTER_EMOJI[monster.type]);
        group.append(node);
      });
      svg.append(group);
    });
    mapEl.replaceChildren(svg);
    applyViewBox();
  }
  function options_boardSelect() {
    return Boolean(view?.options?.board_select);
  }
  function renderLegend() {
    const box = byId("Legend");
    if (box.childElementCount) return;
    LEGEND.forEach((item) => {
      const node = element("span", "survive-legend-item");
      node.tabIndex = 0;
      node.dataset.surviveTip = item.tip;
      node.dataset.surviveExplain = item.explain;
      if (item.swatch) {
        const swatch = element("span", "survive-swatch");
        swatch.style.background = item.swatch;
        node.append(swatch);
      } else {
        node.append(element("span", "", item.emoji));
      }
      node.append(element("span", "", item.label));
      box.append(node);
    });
  }

  /* ---------------- side panels ---------------- */
  function renderPlayers() {
    const box = byId("Players");
    box.replaceChildren();
    (view.players || []).forEach((player) => {
      const node = element("article", "survive-player");
      node.dataset.surviveExplain = "player";
      const current = !view.game_over && actor() === player.player_id;
      node.classList.toggle("is-current", current);
      const heading = element("div", "survive-player-heading");
      const marker = element("span", "survive-marker");
      marker.style.background = PLAYER_COLORS[player.color % PLAYER_COLORS.length];
      heading.append(marker, element("strong", "survive-name", player.name));
      const badges = element("div", "survive-badges");
      if (player.player_id === view.you) badges.append(element("span", "", "You"));
      if (player.is_bot) badges.append(element("span", "", "Bot"));
      if (current) badges.append(element("span", "survive-turn-badge", "Turn"));
      if ((view.winner_ids || []).includes(player.player_id)) badges.append(element("span", "", "🏆"));
      heading.append(badges);
      node.append(heading);
      const stats = element("div", "survive-player-stats");
      const stat = (icon, value, tipText) => {
        const chip = element("span", "survive-stat", icon + " " + value);
        chip.dataset.surviveTip = tipText;
        chip.tabIndex = 0;
        stats.append(chip);
      };
      stat("🏝️", player.saved_count, player.name + ": explorers saved on safe islands.");
      stat("💀", player.lost_count, player.name + ": explorers lost.");
      stat("🧭", player.board_count, player.name + ": explorers still on the board.");
      stat("🃏", player.hand_count, player.name + ": tiles in hand. Hands are hidden.");
      node.append(stats);
      box.append(node);
    });
    scheduleFit();
  }
  function renderHand() {
    const box = byId("Hand");
    box.replaceChildren();
    const hand = view.your_hand || [];
    text("HandTitle", "Your tiles · " + hand.length);
    if (!hand.length) {
      box.append(element("div", "survive-pile-empty", "No tiles yet. Revealed red tiles come to your hand."));
      return;
    }
    const playableTiles = (view.options?.tiles) || {};
    hand.forEach((tile) => {
      const info = EFFECTS[tile.effect] || { emoji: "🃏", name: tile.effect, kind: "start", text: "" };
      const playable = canAct() && view.turn_step === "start_tile" && Boolean(playableTiles[tile.id]);
      const button = element("button", "survive-tile" + (playable ? " is-playable" : " is-idle"));
      button.type = "button";
      button.dataset.surviveTile = tile.id;
      button.dataset.surviveTip = info.name + ": " + info.text;
      button.dataset.surviveExplain = info.kind === "defense" ? "defense_tile" : "start_tile";
      button.setAttribute("aria-disabled", String(!playable));
      if (selection?.type === "tile" && selection.tileId === tile.id) button.classList.add("is-selected");
      button.append(element("span", "survive-tile-emoji", info.emoji), element("span", "survive-tile-name", info.name));
      box.append(button);
    });
  }
  function actionButton(label, action, explainKey, primary) {
    const button = element("button", primary ? "is-primary" : "", label);
    button.type = "button";
    button.dataset.surviveAction = JSON.stringify(action);
    if (explainKey) button.dataset.surviveExplain = explainKey;
    return button;
  }
  function renderTrivial() {
    const box = byId("Trivial");
    box.replaceChildren();
    if (!canAct()) return;
    if (view.phase === "setup_explorers" || view.phase === "setup_boats") {
      box.append(actionButton("Auto-place remaining", { type: "auto_setup" }, "auto_setup", false));
    } else if (view.turn_step === "start_tile" && legal("skip_tile")) {
      box.append(actionButton("Skip tile", { type: "skip_tile" }, "skip_tile", false));
    } else if (view.turn_step === "move" && legal("end_move")) {
      box.append(actionButton("End movement", { type: "end_move" }, "end_move", false));
    }
  }
  function renderSelection() {
    const box = byId("Selection");
    box.replaceChildren();
    const options = view.options || {};
    if (canAct() && options.defense) {
      box.classList.remove("hidden");
      const mover = playerName(options.defense.mover);
      const creature = MONSTER_LABEL[options.defense.kind] || "creature";
      box.append(element("span", "survive-selection-text",
        mover + " moved a " + creature + " into your space. Play your defense tile?"));
      box.append(actionButton("Play defense 🛡️", { type: "defend", use: true }, "defend_use", true));
      box.append(actionButton("Decline", { type: "defend", use: false }, "defend_decline", false));
      return;
    }
    if (canAct() && options.board_select) {
      box.classList.remove("hidden");
      box.append(element("span", "survive-selection-text",
        "Choose up to 3 swimmers to board (" + boardChoice.length + "/3):"));
      (options.board_select.candidates || []).forEach((eid) => {
        const explorer = model.explorersById.get(eid);
        if (!explorer) return;
        const owner = playerName(explorer.owner);
        const value = explorer.value != null ? " · " + explorer.value : "";
        const chip = element("button", boardChoice.includes(eid) ? "is-primary" : "", owner + value);
        chip.type = "button";
        chip.dataset.surviveCandidate = eid;
        box.append(chip);
      });
      const confirm = actionButton("Confirm boarding", { type: "board_select", explorer_ids: boardChoice.slice() }, "board_confirm", true);
      confirm.dataset.surviveBoard = "1";
      confirm.disabled = boardChoice.length === 0;
      box.append(confirm);
      return;
    }
    if (!canAct() || !selection) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    if (selection.type === "remove") {
      const cell = model.cellById.get(selection.cell);
      const riders = (model.landByCell.get(selection.cell) || []).length;
      box.append(element("span", "survive-selection-text",
        "Remove this " + (cell ? cell.terrain : "island") + " tile?"
        + (riders ? " " + riders + " explorer" + (riders === 1 ? "" : "s") + " will fall into the water." : "")));
      box.append(actionButton("Remove tile", { type: "remove_tile", cell: selection.cell }, "remove_confirm", true));
      const cancel = element("button", "", "Cancel");
      cancel.type = "button";
      cancel.dataset.surviveCancel = "1";
      box.append(cancel);
      return;
    }
    if (selection.type === "tile") {
      const info = EFFECTS[selection.effect] || { name: "tile", text: "" };
      box.append(element("span", "survive-selection-text", info.name + ": " + info.text + " Pick a highlighted unit on the map."));
      return;
    }
    if (selection.type === "unit") {
      const tilePrefix = selection.tile && EFFECTS[selection.effect]
        ? EFFECTS[selection.effect].name + " · "
        : "";
      if (selection.kind === "explorer") {
        const explorer = model.explorersById.get(selection.id);
        const label = tilePrefix + playerName(explorer?.owner) + "'s explorer"
          + (explorer?.value != null ? " · value " + explorer.value : "");
        box.append(element("span", "survive-selection-text", label + ". Tap a highlighted space."));
        if (!selection.tile) {
          const board = destinationsFor(selection).find((entry) => entry.kind === "board" && entry.to === selection.cell);
          if (board) {
            const button = element("button", "is-primary", "Board boat ⛵");
            button.type = "button";
            button.dataset.surviveBoardHere = JSON.stringify({ type: "move_explorer", explorer_id: selection.id, to: board.to, kind: "board" });
            box.append(button);
          }
        }
      } else if (selection.kind === "boat") {
        const boat = model.boatsById.get(selection.id);
        box.append(element("span", "survive-selection-text",
          tilePrefix + "Boat with " + (boat ? boat.explorers.length : 0) + "/3 aboard. Tap a highlighted sea space."));
      } else {
        const monster = model.monstersById.get(selection.id);
        box.append(element("span", "survive-selection-text",
          tilePrefix + "Moving a " + (monster ? MONSTER_LABEL[monster.type] : "creature") + ". Tap a highlighted sea space."));
      }
    }
  }
  function promptText() {
    if (!view) return "Waiting to start.";
    if (view.game_over) return "Game over. Review the final results.";
    if (!playerRow(view.you)) return "You are watching this table.";
    if (!connected()) return "Connection lost. Use Reconnect to rejoin.";
    if (sending) return "Sending your move…";
    const me = playerRow(view.you);
    if (view.phase === "setup_explorers") {
      return yourTurn()
        ? "Place an explorer" + (me?.next_value != null ? " (value " + me.next_value + ")" : "") + " on a free tile."
        : "Waiting for " + playerName(view.current_turn) + " to place an explorer.";
    }
    if (view.phase === "setup_boats") {
      return yourTurn()
        ? "Place a boat on a sea space next to a tile."
        : "Waiting for " + playerName(view.current_turn) + " to place a boat.";
    }
    const options = view.options || {};
    if (options.defense) {
      return yourTurn() ? "A creature threatens your unit." : "Waiting for " + playerName(options.defense.defender ?? view.pending?.defender) + " to answer the defense prompt.";
    }
    if (options.board_select) {
      return yourTurn() ? "Choose who boards the new boat." : "Waiting for " + playerName(view.pending?.player) + " to choose who boards.";
    }
    if (!yourTurn()) return "Waiting for " + playerName(view.current_turn) + "…";
    if (view.turn_step === "start_tile") {
      return (view.your_hand || []).some((tile) => options.tiles?.[tile.id])
        ? "Play a start-of-turn tile or skip."
        : "No start-of-turn tile to play.";
    }
    if (view.turn_step === "move") return "Spend " + view.moves_left + " step" + (view.moves_left === 1 ? "" : "s") + ": tap an explorer or a boat, then a highlighted space.";
    if (view.turn_step === "remove_tile") return "Tap a highlighted tile to remove, then confirm.";
    if (view.turn_step === "monster") return "Rolled " + (MONSTER_LABEL[view.die_result] || "a creature") + ": tap it, then tap a sea space.";
    return "Waiting…";
  }
  function renderFinal() {
    const box = byId("Final");
    box.replaceChildren();
    const summary = view.summary;
    if (!summary) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    const winners = summary.rows.filter((row) => row.is_winner).map((row) => row.name);
    box.append(element("h3", "survive-final-title",
      "🏆 " + (winners.length > 1 ? winners.join(" & ") + " share the win" : winners[0] + " wins")));
    const reasons = {
      volcano: "The volcano erupted and the island sank.",
      all_resolved: "No explorer is left on the board.",
      island_sunk: "The last island tile is gone."
    };
    box.append(element("p", "survive-final-reason", reasons[summary.reason] || "Final results."));
    const rows = element("div", "survive-final-rows");
    summary.rows.forEach((row) => {
      const card = element("div", "survive-final-row" + (row.is_winner ? " is-winner" : ""));
      const heading = element("div", "survive-final-heading");
      heading.append(element("strong", "", (row.is_winner ? "🏆 " : "") + row.name));
      heading.append(element("span", "survive-final-score", row.total + " pt" + (row.total === 1 ? "" : "s")));
      card.append(heading);
      const values = element("div", "survive-final-values");
      if (!row.saved_values.length) values.append(element("span", "survive-pile-empty", "No explorer reached a safe island"));
      row.saved_values.forEach((value) => values.append(element("span", "survive-value-chip", "Explorer " + value)));
      card.append(values);
      const stats = element("dl", "survive-final-stats");
      stats.append(element("span", "", "Saved " + row.saved_count + " · Lost " + row.lost_count));
      card.append(stats);
      rows.append(card);
    });
    box.append(rows);
    const humans = (view.players || []).filter((player) => !player.is_bot);
    const readyCount = humans.filter((player) => (view.ready || []).includes(player.player_id)).length;
    const actions = element("div", "survive-final-actions");
    actions.append(element("span", "survive-final-ready",
      humans.length ? readyCount + " / " + humans.length + " confirmed" : "No human players"));
    const confirm = actionButton((view.ready || []).includes(view.you) ? "Confirmed ✓" : "Confirm", { type: "confirm_end" }, "confirm_end", false);
    confirm.disabled = !can("confirm_end");
    const again = actionButton("Play Again", { type: "play_again" }, "play_again", true);
    again.disabled = !can("play_again");
    actions.append(confirm, again);
    box.append(actions);
  }
  function involvesYou(entry) {
    return entry.player_id === view.you || (entry.winner_ids || []).includes(view.you);
  }
  function renderLog() {
    const entries = view.log || [];
    const announce = byId("Announce");
    const latest = entries[entries.length - 1];
    announce.textContent = latest ? latest.text : "";
    announce.classList.toggle("hidden", !latest);
    announce.classList.toggle("is-mine", Boolean(latest && involvesYou(latest)));
    const log = byId("Log");
    const previousScroll = log.scrollTop;
    log.replaceChildren();
    text("LogCount", entries.length ? "(" + entries.length + ")" : "");
    if (!entries.length) log.append(element("li", "", "No moves yet."));
    entries.slice().reverse().forEach((entry) => {
      log.append(element("li", involvesYou(entry) ? "is-mine" : "", entry.text));
    });
    log.scrollTop = previousScroll;
  }
  function render() {
    if (!view) return;
    model = buildModel();
    if (selection?.type === "unit" && !unitsAt(selection.cell).some((entry) => entry.id === selection.id && entry.kind === selection.kind)) {
      selection = null;
    }
    if (selection?.type === "remove" && !(view.options?.removable || []).includes(selection.cell)) selection = null;
    const pendingKey = view.pending ? view.pending.type + ":" + (view.pending.cell ?? "") : "";
    if (!options_boardSelect()) boardChoice = [];
    else if (boardChoice.length && view.pending?.candidates) {
      boardChoice = boardChoice.filter((eid) => view.pending.candidates.includes(eid));
    }
    void pendingKey;
    const mine = Boolean(playerRow(view.you));
    panel.classList.toggle("is-your-turn", yourTurn());
    panel.classList.toggle("is-spectator", !mine);
    panel.classList.toggle("is-over", Boolean(view.game_over));
    text("Status", view.game_over ? "Game over"
      : yourTurn() ? "Your turn"
      : "Waiting for " + playerName(actor()));
    const tilesNode = byId("Tiles");
    tilesNode.textContent = "🏝️ " + view.tiles_left;
    tilesNode.dataset.surviveTip = "Island tiles still standing: " + view.tiles_left + " of 40.";
    const movesNode = byId("Moves");
    movesNode.textContent = "👣 " + view.moves_left + "/3";
    movesNode.dataset.surviveTip = "Movement points left this turn. You get 3 each turn.";
    const dieNode = byId("Die");
    dieNode.textContent = "🎲 " + (view.die_result ? MONSTER_EMOJI[view.die_result] : "—");
    dieNode.dataset.surviveTip = view.die_result
      ? "Last roll: " + MONSTER_LABEL[view.die_result] + "."
      : "The creature die is rolled after you remove a tile.";
    renderMap();
    renderPlayers();
    byId("HandSection").classList.toggle("hidden", !mine || view.game_over);
    if (mine) renderHand();
    renderTrivial();
    renderSelection();
    text("Prompt", promptText());
    renderFinal();
    renderLog();
    document.getElementById("roomControlsPanel")?.classList.toggle("survive-turn", yourTurn() && connected());
    scheduleFit();
  }

  /* ---------------- help, explain, hint ---------------- */
  function hintMarkup(language) {
    if (typeof window.getSurviveHints !== "function") return "";
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
    ));
    const hints = window.getSurviveHints(view, language);
    const items = hints.items.map((item) =>
      '<li class="survive-hint-item"><span class="survive-hint-priority">' + esc(item.priority) + "</span>"
      + '<div class="survive-hint-content"><h3>' + esc(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
      + "</div></li>").join("");
    return '<p class="survive-hint-summary">' + esc(hints.summary) + "</p>"
      + '<ol class="survive-hint-list">' + items + "</ol>"
      + hints.notes.map((note) => '<p class="survive-hint-note">' + esc(note) + "</p>").join("");
  }
  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(SURVIVE_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-survive-explain",
      explanations: SURVIVE_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#surviveHelpBtn", "#surviveExplainBtn", "#surviveHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "survive-hint-dialog",
        onOpen: () => { explainWidget?.exit(); helpWidget?.close(); hideTip(); },
        render: (language) => hintMarkup(language)
      });
    }
    byId("HintBtn")?.addEventListener("click", () => hintWidget?.open());
    byId("HelpBtn")?.addEventListener("click", () => {
      hintWidget?.close();
      explainWidget?.exit();
      helpWidget.open();
    });
    byId("ExplainBtn")?.addEventListener("click", () => explainWidget?.toggle());
  }

  /* ---------------- events ---------------- */
  panel.addEventListener("click", (event) => {
    const actionButtonNode = event.target.closest("[data-survive-action]");
    if (actionButtonNode && !actionButtonNode.disabled) {
      let action = null;
      try { action = JSON.parse(actionButtonNode.dataset.surviveAction); } catch (error) { action = null; }
      if (action && can(action.type)) send(action);
      return;
    }
    const boardHere = event.target.closest("[data-survive-board-here]");
    if (boardHere && can("move_explorer")) {
      try { send(JSON.parse(boardHere.dataset.surviveBoardHere)); } catch (error) { /* ignore */ }
      return;
    }
    const candidate = event.target.closest("[data-survive-candidate]");
    if (candidate) { toggleCandidate(candidate.dataset.surviveCandidate); return; }
    const cancel = event.target.closest("[data-survive-cancel]");
    if (cancel) { selection = null; render(); return; }
    const tileButton = event.target.closest("[data-survive-tile]");
    if (tileButton) {
      const tileId = tileButton.dataset.surviveTile;
      const tile = (view?.your_hand || []).find((entry) => entry.id === tileId);
      const playable = canAct() && view?.turn_step === "start_tile" && Boolean(view?.options?.tiles?.[tileId]);
      if (playable && tile) {
        selection = selection?.type === "tile" && selection.tileId === tileId ? null : { type: "tile", tileId, effect: tile.effect };
        hideTip();
        render();
      } else {
        showTip(tileButton, true);
      }
      return;
    }
    const tipNode = event.target.closest("[data-survive-tip]");
    if (tipNode && !tipNode.closest("[data-survive-tile]")) { showTip(tipNode, true); return; }
    hideTip();
  });
  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showTip(event.target.closest("[data-survive-tip]"), false);
  });
  panel.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });
  panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-survive-tip]"), false));
  panel.addEventListener("focusout", hideTip);

  const mapEl = byId("Map");
  mapEl.addEventListener("pointerdown", (event) => {
    if (event.button != null && event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, panX, panY, moved: false, target: event.target };
    if (ZOOMS[zoomIndex] > 1 && mapEl.setPointerCapture) mapEl.setPointerCapture(event.pointerId);
  });
  mapEl.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (ZOOMS[zoomIndex] > 1 && drag.moved) {
      const rect = mapEl.getBoundingClientRect();
      const box = viewBox();
      const scale = Math.min(rect.width / box.width, rect.height / box.height) || 1;
      panX = Math.max(0, Math.min(BOARD_W, drag.panX - dx / scale));
      panY = Math.max(0, Math.min(BOARD_H, drag.panY - dy / scale));
      applyViewBox();
      mapEl.classList.add("is-dragging");
      event.preventDefault();
    }
  });
  mapEl.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const finished = drag;
    drag = null;
    mapEl.classList.remove("is-dragging");
    if (finished.moved) return;
    const cellNode = finished.target?.closest?.("[data-survive-cell]");
    if (cellNode) {
      onCellTap(Number(cellNode.dataset.surviveCell), cellNode.getBoundingClientRect());
      return;
    }
    if (selection) { selection = null; render(); }
  });
  mapEl.addEventListener("pointercancel", () => { drag = null; mapEl.classList.remove("is-dragging"); });
  byId("ZoomIn")?.addEventListener("click", () => zoomBy(1));
  byId("ZoomOut")?.addEventListener("click", () => zoomBy(-1));
  byId("ZoomFit")?.addEventListener("click", zoomFit);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.classList.contains("hidden")) return;
    explainWidget?.exit();
    hideTip();
    if (selection) { selection = null; render(); }
  }, true);
  document.addEventListener("obg:help-lang", () => { if (view) render(); });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  function clearState() {
    view = null;
    model = null;
    selection = null;
    boardChoice = [];
    sending = false;
    clearTimeout(sendTimer);
    explainWidget?.exit();
    hintWidget?.close();
    hideTip();
    byId("Map")?.replaceChildren();
    byId("Players")?.replaceChildren();
    byId("Hand")?.replaceChildren();
    byId("Trivial")?.replaceChildren();
    byId("Selection")?.replaceChildren();
    byId("Selection")?.classList.add("hidden");
    byId("Log")?.replaceChildren();
    byId("Final")?.replaceChildren();
    byId("Final")?.classList.add("hidden");
    byId("Announce")?.classList.add("hidden");
    text("Status", "Waiting to start");
    text("Prompt", "Waiting to start.");
    text("Tiles", "🏝️ —");
    text("Moves", "👣 —");
    text("Die", "🎲 —");
    text("LogCount", "");
    text("HandTitle", "Your tiles");
    if (byId("LogDetails")) byId("LogDetails").open = false;
    panel.classList.remove("is-your-turn", "is-spectator", "is-over");
    document.getElementById("roomControlsPanel")?.classList.remove("survive-turn");
  }
  function syncConfig(state) {
    const visible = state?.game_type === GAME_ID && state.status === "lobby";
    configBox.classList.toggle("hidden", !visible);
    configBox.setAttribute("aria-hidden", String(!visible));
    if (state?.game_type !== GAME_ID) return;
    const signature = JSON.stringify([state.room_id, state.game_config]);
    if (signature !== configSignature) {
      byId("MemoryAid").checked = state.game_config?.memory_aid !== false;
      configSignature = signature;
    }
    if (visible && view) clearState();
  }
  window.getSurviveConfig = () => (
    view && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby"
      ? { memory_aid: view.config.memory_aid }
      : { memory_aid: Boolean(byId("MemoryAid").checked) }
  );
  window.renderSurviveGameState = (data) => {
    if (data?.view?.game_id !== GAME_ID || currentGameType !== GAME_ID) return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const previousTurn = view?.turn_number;
    view = data.view;
    sending = false;
    clearTimeout(sendTimer);
    if (previousTurn !== view.turn_number) hideTip();
    render();
    hintWidget?.refresh();
  };
  window.clearSurviveState = clearState;
  window.showSurviveHeaderActions = (visible) => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) {
      clearState();
      configBox.classList.add("hidden");
      configBox.setAttribute("aria-hidden", "true");
    } else if (typeof currentRoomState !== "undefined") {
      syncConfig(currentRoomState);
    }
  };
  function sync() {
    socket.on("room:state", syncConfig);
    socket.on("system:error", () => { sending = false; clearTimeout(sendTimer); render(); });
    socket.on("disconnect", () => { sending = false; clearTimeout(sendTimer); hideTip(); render(); });
    socket.on("connect", () => { if (view) render(); });
    if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderSurviveGameState(lastGameStatePayload);
    }
  }

  renderLegend();
  initHelpExplainHint();
  if (typeof ResizeObserver === "function" && panel) {
    const observer = new ResizeObserver(() => scheduleFit());
    observer.observe(panel);
  }
  window.addEventListener("resize", scheduleFit);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
