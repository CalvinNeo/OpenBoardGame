(() => {
  "use strict";

  const GAME_ID = "stardew_valley";
  const panel = document.getElementById("stardewValleyPanel");
  const header = document.getElementById("stardewValleyHeaderActions");
  const configBox = document.getElementById("stardewValleyConfigBox");
  const byId = (suffix) => document.getElementById("stardewValley" + suffix);
  if (!panel) return;

  const SEASON_INFO = {
    spring: { icon: "🌱", zh: "春", en: "Spring" },
    summer: { icon: "☀️", zh: "夏", en: "Summer" },
    fall: { icon: "🍂", zh: "秋", en: "Fall" },
    winter: { icon: "❄️", zh: "冬", en: "Winter" }
  };

  const CARD_ICONS = {
    quality: { icon: "✨", zh: "优质作物", en: "Quality crop", tipZh: "起始玩家把一株作物翻成优质。", tipEn: "The start player flips one crop to quality." },
    rain: { icon: "🌧️", zh: "下雨", en: "Rain", tipZh: "田里的作物全部前进 1 格。", tipEn: "Every crop in the field advances 1 slot." },
    fish_move: { icon: "🐟", zh: "鱼群迁徙", en: "Fish move", tipZh: "鱼道上的鱼换一批。", tipEn: "The fish on the track are replaced." },
    gift: { icon: "🎁", zh: "村民礼物", en: "Villager gift", tipZh: "本轮每位玩家可以触发一次朋友的重逢礼物。", tipEn: "This round every player may use one friend's gift once." },
    shipping: { icon: "📦", zh: "出货箱", en: "Shipping bin", tipZh: "本轮每位玩家可以出货一次，把资源换成金币(💰)。", tipEn: "This round every player may ship once and turn resources into gold(💰)." },
    pet: { icon: "🐾", zh: "宠物游荡", en: "Pet wanders", tipZh: "起始玩家顺延到下一位。", tipEn: "The start player passes to the next player." },
    crow_green: { icon: "🐦", zh: "绿乌鸦", en: "Green crow", tipZh: "起始玩家在绿色田格里失去一株作物。", tipEn: "The start player loses one crop on the green field slots." },
    crow_red: { icon: "🐦", zh: "红乌鸦", en: "Red crow", tipZh: "起始玩家在红色田格里失去一株作物。", tipEn: "The start player loses one crop on the red field slots." },
    event: { icon: "❓", zh: "事件", en: "Event", tipZh: "起始玩家抽一张事件卡。", tipEn: "The start player draws an event card." },
    joja: { icon: "🏢", zh: "Joja 进驻", en: "Joja moves in", tipZh: "放置一块 Joja 板块，封住一个行动。", tipEn: "Place a Joja tile that blocks one action." }
  };

  const CAT_INFO = {
    wood: { icon: "🪵", zh: "木材", en: "Wood" },
    stone: { icon: "🪨", zh: "石头", en: "Stone" },
    forage: { icon: "🌿", zh: "采集品", en: "Forage" },
    crop: { icon: "🥕", zh: "作物", en: "Crop" },
    fish: { icon: "🐟", zh: "鱼", en: "Fish" },
    crab: { icon: "🦀", zh: "甲壳类", en: "Crab" },
    legendary: { icon: "🌟", zh: "传说之鱼", en: "Legendary fish" },
    animal: { icon: "🥚", zh: "动物产品", en: "Animal product" },
    artifact: { icon: "🪆", zh: "古物", en: "Artifact" },
    mineral: { icon: "💎", zh: "矿物", en: "Mineral" },
    ore: { icon: "⛏️", zh: "矿石", en: "Ore" },
    geode: { icon: "🔮", zh: "晶球", en: "Geode" },
    bug: { icon: "🐛", zh: "虫肉", en: "Bug meat" },
    gold: { icon: "💰", zh: "金币", en: "Gold" }
  };

  const LOCATION_ORDER = ["mountain", "forge", "forest", "farm", "town", "beach", "ranch"];

  const ACTION_NOTES = {
    water: { zh: "让田里的作物向右前进，移到最右格时收获。作物是食品储藏室包裹和金币的来源。", en: "Move crops one slot to the right and harvest whatever leaves the last slot. Crops feed the pantry bundles and your gold." },
    collect_animals: { zh: "掷动物骰，按掷出的动物面孔获得对应产品。开心的动物给出优质产品。", en: "Roll the animal dice and gain the product of each face you roll. Happy animals give quality products." },
    community: { zh: "花爱心翻开房间、替换难做的包裹，或把自己背包里的资源捐进包裹。完成包裹会得到物品。", en: "Spend hearts to reveal a room, replace a hard bundle, or donate resources from your own backpack. A finished bundle gives an item." },
    shop: { zh: "花 1 金币买当季种子并立刻种下，或者把背包里的资源卖掉换金币。", en: "Pay 1 gold for a seasonal seed that is planted at once, or sell resources from your backpack for gold." },
    friend: { zh: "翻一位村民，送礼成为朋友并得到爱心。送对方喜欢的类别得 2 颗爱心，当季生日再加 1 颗。", en: "Meet a villager and give a gift to become friends for hearts. A loved category gives 2 hearts and a birthday in this season adds 1." },
    mine: { zh: "掷骰后在矿井网格上选一个交叉格，拿走那里的奖励。楼梯会让你下到更深一层。", en: "Roll dice and pick one crossing on the mine grid to take its reward. Stairs take you one level deeper." },
    building: { zh: "花木材、石材和金币建一座建筑。鸡舍和畜棚解锁动物，其他建筑给持续的好处。", en: "Spend wood, stone and gold on a building. The coop and barn unlock animals and the others give lasting perks." },
    fish_lake: { zh: "掷钓鱼骰，掷出湖面就钓走鱼道上最值钱的一条湖鱼。", en: "Roll the fishing dice. Each lake face catches the most valuable lake fish on the track." },
    fish_river: { zh: "掷钓鱼骰，掷出河流就钓走鱼道上最值钱的一条河鱼。", en: "Roll the fishing dice. Each river face catches the most valuable river fish on the track." },
    fish_ocean: { zh: "掷钓鱼骰，掷出海洋就钓走鱼道上最值钱的一条海鱼。", en: "Roll the fishing dice. Each ocean face catches the most valuable ocean fish on the track." },
    buy_animals: { zh: "花金币买动物。需要先建好对应的鸡舍或畜棚。动物越多，采集动物产品越划算。", en: "Buy animals for gold. The matching coop or barn must be built first. More animals make collecting products worthwhile." },
    geode: { zh: "打开背包里所有的晶球，按掷出的面孔得到古物、矿石、金币或虫肉。", en: "Open every geode in your backpack. The rolled face gives an artifact, ore, gold or bug meat." },
    museum: { zh: "捐出古物或矿物，每件得 1 颗爱心。填满一整列会得到一件史诗物品。", en: "Donate artifacts or minerals for 1 heart each. Filling a whole column gives an epic item." }
  };

  const STARDEW_EXPLAIN = {
    status: {
      zh: "状态：现在轮到谁、处于哪个阶段。轮到你时这里会写明。",
      en: "Status: whose turn it is and which phase the round is in."
    },
    round: {
      zh: "轮次：当前是第几轮，以及这一局一共有多少轮。标准局 16 轮，短局 8 轮。季节牌用完时游戏结束。",
      en: "Round: the current round out of the total. A standard game has 16 rounds and a short game 8. The game ends when the season deck runs out."
    },
    season: {
      zh: "季节：春夏秋冬轮流。每季有自己的种子和采集品。",
      en: "Season: spring, summer, fall and winter rotate. Each season has its own seeds and forage."
    },
    gold: {
      zh: "金币(💰)：全队共享。用来买种子、动物和建筑，也能捐给金库包裹或完成攒钱遗愿。",
      en: "Gold(💰): shared by the team. It pays for seeds, animals and buildings, and it can be donated to the vault bundle or counted by the gold goal."
    },
    hearts: {
      zh: "爱心(❤️)：全队共享。翻面或替换一个社区中心房间要花等于玩家人数的爱心。",
      en: "Hearts(❤️): shared by the team. Revealing or replacing a Community Center room costs one heart per player."
    },
    mine_level: {
      zh: "矿井层数：越深给的矿石越好。第 1 到 4 层出铜矿石，第 5 到 8 层出铁矿石，第 9 层起出金矿石。",
      en: "Mine level: deeper levels give better ore. Levels 1 to 4 give copper, 5 to 8 iron, and 9 onward gold ore."
    },
    prompt: {
      zh: "操作提示：告诉你现在能做什么。",
      en: "Prompt: what you can do right now."
    },
    actions: {
      zh: "回合按钮：结束回合、回合结束效果（楼梯、安抚动物、移除 Joja、升级工具）、出货箱和朋友礼物都在这里。",
      en: "Turn buttons: End Turn, turn-end effects (staircase, pet an animal, remove Joja, upgrade a tool), the shipping bin and friend gifts."
    },
    goals: {
      zh: "爷爷遗愿：完成全部遗愿才算赢。数字已经按玩家人数缩放。",
      en: "Grandpa's Goals: complete all of them to win. Targets already scale with the player count."
    },
    bag: {
      zh: "你的背包：身上的资源条目。每人 6 格，有背包物品时 8 格。捐包裹、送礼、卖钱都用这里的东西。",
      en: "Your backpack: the resource entries you carry. Each player has 6 slots, or 8 with the Backpack item. Donations, gifts and sales all come from here."
    },
    season_card: {
      zh: "季节卡：每轮翻开一张，按图标从上到下结算。图标含义见每个图标自己的解释。",
      en: "Season card: one is revealed each round and resolved icon by icon from top to bottom."
    },
    tab_valley: {
      zh: "山谷：七个地点和它们的行动。点行动按钮做事，点移动按钮走到相邻地点。",
      en: "Valley: the seven locations and their actions. Press an action to act, or Move to walk to a neighbouring location."
    },
    tab_bundles: {
      zh: "包裹：六个社区中心房间的需求和进度。实际捐赠在小镇的社区中心行动里完成。",
      en: "Bundles: the six Community Center rooms, their needs and progress. Donations happen in the Town's Community Center action."
    },
    tab_yard: {
      zh: "农场与矿井：田地、动物、建筑、鱼道、博物馆和矿井网格。",
      en: "Farm and mine: the field, animals, buildings, fish track, museum and mine grid."
    },
    tab_players: {
      zh: "玩家：每个人的职业、工具、背包、物品、升级和朋友。",
      en: "Players: everyone's profession, tool, backpack, items, upgrades and friends."
    },
    final: {
      zh: "终局：胜负、遗愿和包裹的完成情况，以及每位玩家的统计。所有真人确认后才会出现 Play Again。",
      en: "Final results: win or loss, goals and bundles, and each player's stats. Play Again appears once every human has confirmed."
    },
    log: {
      zh: "行动记录：按时间倒序列出本局的公开行动，和你有关的条目会高亮。",
      en: "Move log: the public actions of this game, newest first. Entries that involve you are highlighted."
    },
    resource: {
      zh: "资源条目：括号里是这个东西能卖的金币数和类别。带星号的是优质，售价更高。",
      en: "Resource entry: its category and sale value. A star marks a quality item that sells for more."
    },
    edge: {
      zh: "路径：两个相邻地点之间的采集点和树木。移动经过时可以顺手捡，问号表示内容还没翻开。",
      en: "Path: forage and tree tiles between two neighbouring locations. You may pick them up while moving. A question mark means the tile is still hidden."
    },
    field: {
      zh: "田地：五个格子。种子种在指定的格子，浇水让作物向右移动，走出最右格就被收获。",
      en: "Field: five slots. Seeds are planted in their own slot, watering moves crops to the right, and a crop leaving the last slot is harvested."
    },
    animals: {
      zh: "动物：标了开心的动物在采集时给出优质产品。花 1 颗爱心安抚一只不开心的动物。",
      en: "Animals: a happy animal gives quality products when you collect. Spend 1 heart to pet an unhappy one."
    },
    buildings: {
      zh: "建筑：鸡舍和畜棚解锁动物，其余建筑给持续的好处。",
      en: "Buildings: the coop and barn unlock animals, and the others give lasting perks."
    },
    fish_track: {
      zh: "鱼道：五条明鱼。钓到的永远是对应水域里最值钱的一条。",
      en: "Fish track: five face-up fish. Fishing always takes the most valuable fish of the matching water."
    },
    museum: {
      zh: "博物馆：两列四行，共 8 格。每捐一件得 1 颗爱心，填满一列得 1 件史诗物品。",
      en: "Museum: two columns of four slots. Each donation gives 1 heart, and a full column gives 1 epic item."
    },
    mine_grid: {
      zh: "矿井网格：行和列各对应一个骰面。探索时掷出的骰面会标亮可以选的交叉格。",
      en: "Mine grid: each row and column matches one die face. Exploring highlights the crossings your dice allow."
    },
    joja: {
      zh: "Joja 板块：封住一个行动，直到有人花 1 颗爱心或 5 金币把它移除。工匠难度要求结束时场上没有 Joja。",
      en: "Joja tile: blocks one action until someone spends 1 heart or 5 gold to remove it. Artisan difficulty needs no Joja tiles left."
    },
    setup: {
      zh: "开局选择：职业决定你的专长，工具决定你升级后得到什么。选好后按 Confirm。",
      en: "Setup: your profession is your specialty and your tool decides what upgrades improve. Press Confirm when ready."
    },
    end_turn: {
      zh: "End Turn：结束你的回合，把行动权交给下一位玩家。行动没用完也可以提前结束。",
      en: "End Turn: pass the turn to the next player. You may end early even with actions left."
    },
    next_round: {
      zh: "Next Round：看完这一轮的结果后继续。所有真人都按过之后才会开始下一轮。",
      en: "Next Round: continue after reading the round result. The next round starts once every human has pressed it."
    },
    confirm_end: {
      zh: "Confirm：确认已经看完终局面板。所有真人确认后才会解锁 Play Again。",
      en: "Confirm: acknowledge the final results. Play Again unlocks once every human has confirmed."
    },
    play_again: {
      zh: "Play Again：用同样的玩家和设置原地开始新的一局。",
      en: "Play Again: start a fresh game in place with the same players and settings."
    },
    ship: {
      zh: "出货箱：季节卡出现出货图标时，本轮可以把背包里的资源按售价换成金币，每回合一次。",
      en: "Shipping bin: when the season card shows the shipping icon you may sell backpack resources for their value once this turn."
    },
    gift_friend: {
      zh: "朋友礼物：季节卡出现礼物图标时，本轮可以触发一位已认识朋友的回礼，每回合一次。",
      en: "Friend gift: when the season card shows the gift icon you may trigger the gift of one friend once this turn."
    },
    end_staircase: {
      zh: "楼梯：弃掉等于玩家人数的石头，让矿井下降一层。",
      en: "Staircase: discard one stone per player to descend one mine level."
    },
    end_pet: {
      zh: "安抚动物：花 1 颗爱心让一只动物变开心，它之后给出优质产品。",
      en: "Pet an animal: spend 1 heart to make it happy so it gives quality products."
    },
    end_joja: {
      zh: "移除 Joja：花 1 颗爱心或 5 金币，把一块 Joja 板块拿走，重新开放被封住的行动。",
      en: "Remove Joja: spend 1 heart or 5 gold to take a Joja tile away and reopen the blocked action."
    },
    end_upgrade: {
      zh: "升级工具：交 1 个对应矿石和金币，让你的起始工具升 1 级，最多 3 级。",
      en: "Upgrade tool: spend 1 matching ore and gold to raise your starting tool by 1 level, up to level 3."
    },
    modal_confirm: {
      zh: "Confirm：按当前选择执行。",
      en: "Confirm: carry out the current selection."
    },
    modal_cancel: {
      zh: "Cancel：关掉这个窗口，不做任何事。",
      en: "Cancel: close this window without doing anything."
    }
  };

  const STARDEW_VALLEY_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "星露谷物语 · Stardew Valley", en: "Stardew Valley: The Board Game" },
    basic: {
      win: {
        zh: "在季节牌用完之前完成 4 张爷爷遗愿。幼苗难度只看遗愿，诚实农夫还要修好 6 个社区中心房间，工匠再要求场上没有 Joja(🏢) 板块。",
        en: "Finish all four Grandpa's Goals before the season deck runs out. Seedling checks only the goals, Honest Farmer also needs all six Community Center rooms, and Artisan adds no Joja(🏢) tiles left."
      },
      turn: {
        zh: "每回合做 2 个行动。可以先在一个地点行动，再移动 1 次到相邻地点，路上顺手捡一个采集或树木版块，然后做第 2 个行动。",
        en: "Take 2 actions each turn. You may act once, move once to a neighbouring location while picking up a forage or tree tile, and then act again."
      },
      key: {
        zh: "爱心(❤️)决定你能翻开几个社区中心房间，遗愿决定你要攒什么。先看清这局缺哪几类资源，再决定去哪。",
        en: "Hearts(❤️) decide how many Community Center rooms you can reveal, and the goals decide what you must collect. Work out which resources the valley still lacks before choosing a location."
      }
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标与难度", en: "Goal and difficulty" },
        html: {
          zh: "<p>这是一局合作游戏，所有人一起赢或一起输。</p>"
            + "<p>标准局每季 4 轮，四季共 16 轮，用 4 张遗愿和 6 个房间。短局每季 2 轮，共 8 轮，只用 2 张遗愿和 3 个房间。</p>"
            + "<table class='sv-help-table'><thead><tr><th>难度</th><th>获胜条件</th></tr></thead><tbody>"
            + "<tr><td>幼苗</td><td>完成全部爷爷遗愿。</td></tr>"
            + "<tr><td>诚实农夫</td><td>完成全部遗愿和 6 个社区中心包裹。</td></tr>"
            + "<tr><td>工匠</td><td>再加上结束时场上没有 Joja(🏢) 板块。</td></tr>"
            + "</tbody></table>"
            + "<p>金币(💰)和爱心(❤️)全队共享。背包是每人自己的，初始 6 格，拿到背包(🎒)物品后变成 8 格。</p>",
          en: "<p>This is a cooperative game. Everyone wins together or loses together.</p>"
            + "<p>A standard game runs four rounds per season for 16 rounds, with four goals and six rooms. A short game runs two rounds per season for 8 rounds, with two goals and three rooms.</p>"
            + "<table class='sv-help-table'><thead><tr><th>Difficulty</th><th>How you win</th></tr></thead><tbody>"
            + "<tr><td>Seedling</td><td>Complete every Grandpa's Goal.</td></tr>"
            + "<tr><td>Honest Farmer</td><td>Complete every goal and all six Community Center bundles.</td></tr>"
            + "<tr><td>Artisan</td><td>Also finish with no Joja(🏢) tiles on the board.</td></tr>"
            + "</tbody></table>"
            + "<p>Gold(💰) and hearts(❤️) are shared. Backpacks are personal: 6 slots at first and 8 once you own the Backpack(🎒) item.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合与移动", en: "Turn and movement" },
        html: {
          zh: "<p>每轮先翻开一张季节卡，按图标从上到下结算，然后从起始玩家开始轮流行动。</p>"
            + "<ol><li>回合开始时你还没有位置，点任意一个地点卡开始第 1 个行动。</li>"
            + "<li>两个行动之间可以移动 1 次，只能去相邻地点。移动不花行动，路上可以捡最多 1 个采集或树木版块。</li>"
            + "<li>行动做完后可以用回合结束效果，不占行动次数，然后用 End Turn 结束回合。</li></ol>"
            + "<p>四种回合结束效果：</p>"
            + "<ul><li>楼梯(🪜)：弃掉等于玩家人数的石头(🪨)，矿井下降一层。</li>"
            + "<li>安抚动物(🐾)：花 1 颗爱心让一只动物变开心。</li>"
            + "<li>移除 Joja(🏢)：花 1 颗爱心或 5 金币拿走一块 Joja 板块。</li>"
            + "<li>升级工具(🔧)：交 1 个对应矿石和金币，让起始工具升 1 级，最多 3 级。</li></ul>",
          en: "<p>Each round reveals a season card and resolves its icons from top to bottom, then players take turns starting with the start player.</p>"
            + "<ol><li>You start your turn without a location. Press any location card to take your first action there.</li>"
            + "<li>Between your two actions you may move once to a neighbouring location. Moving is free and you may pick up one forage or tree tile on the way.</li>"
            + "<li>After your actions you may use turn-end effects for free, then press End Turn.</li></ol>"
            + "<p>The four turn-end effects:</p>"
            + "<ul><li>Staircase(🪜): discard one stone(🪨) per player to descend one mine level.</li>"
            + "<li>Pet an animal(🐾): spend 1 heart to make one animal happy.</li>"
            + "<li>Remove Joja(🏢): spend 1 heart or 5 gold to take a Joja tile away.</li>"
            + "<li>Upgrade tool(🔧): spend 1 matching ore and gold to raise your starting tool by one level, up to level 3.</li></ul>"
        }
      },
      {
        id: "locations",
        label: { zh: "地点与行动", en: "Locations and actions" },
        html: {
          zh: "<table class='sv-help-table'><thead><tr><th>地点</th><th>行动</th><th>能得到什么</th></tr></thead><tbody>"
            + "<tr><td>农场(🏡)</td><td>浇水(💧)、采集动物产品(🥛)</td><td>作物和动物产品。</td></tr>"
            + "<tr><td>小镇(🏘️)</td><td>社区中心(🏛️)、杂货店(🏪)、交朋友(🤝)</td><td>修房间、买种子卖资源、爱心和朋友。</td></tr>"
            + "<tr><td>深山(⛰️)</td><td>探索矿井(⛏️)、建造(🔨)、湖钓(🏞️)</td><td>矿石、古物、晶球、建筑、湖鱼。</td></tr>"
            + "<tr><td>森林(🌲)</td><td>河钓(🌿)</td><td>河鱼。</td></tr>"
            + "<tr><td>海滩(🏖️)</td><td>海钓(🌊)</td><td>海鱼和甲壳类。</td></tr>"
            + "<tr><td>牧场(🐄)</td><td>买动物(🐔)</td><td>需要先有鸡舍或畜棚。</td></tr>"
            + "<tr><td>铁匠铺与博物馆(⚒️)</td><td>打磨晶球(🔮)、捐赠博物馆(🏺)</td><td>打开晶球，捐古物和矿物换爱心。</td></tr>"
            + "</tbody></table>"
            + "<p>钓鱼时每掷出一个对应水域的骰面，就钓走鱼道上那个水域最值钱的一条鱼。手上有虫肉(🐛)时可以当饵，专门钓甲壳类。</p>",
          en: "<table class='sv-help-table'><thead><tr><th>Location</th><th>Actions</th><th>What you get</th></tr></thead><tbody>"
            + "<tr><td>Farm(🏡)</td><td>Water crops(💧), collect products(🥛)</td><td>Crops and animal products.</td></tr>"
            + "<tr><td>Town(🏘️)</td><td>Community Center(🏛️), store(🏪), make a friend(🤝)</td><td>Restore rooms, buy seeds, sell resources, earn hearts and friends.</td></tr>"
            + "<tr><td>Mountain(⛰️)</td><td>Mine(⛏️), build(🔨), lake fishing(🏞️)</td><td>Ore, artifacts, geodes, buildings and lake fish.</td></tr>"
            + "<tr><td>Forest(🌲)</td><td>River fishing(🌿)</td><td>River fish.</td></tr>"
            + "<tr><td>Beach(🏖️)</td><td>Ocean fishing(🌊)</td><td>Ocean fish and crabs.</td></tr>"
            + "<tr><td>Ranch(🐄)</td><td>Buy animals(🐔)</td><td>Needs a coop or barn first.</td></tr>"
            + "<tr><td>Forge and Museum(⚒️)</td><td>Open geodes(🔮), donate(🏺)</td><td>Crack geodes and trade artifacts and minerals for hearts.</td></tr>"
            + "</tbody></table>"
            + "<p>When you fish, every matching water face catches the most valuable fish of that water on the track. Bug meat(🐛) can be used as bait to catch crabs instead.</p>"
        }
      },
      {
        id: "goals",
        label: { zh: "爷爷遗愿", en: "Grandpa's Goals" },
        html: {
          zh: "<p>每局随机抽 4 张（短局 2 张）。带乘号的数字要乘以玩家人数。</p>"
            + "<table class='sv-help-table'><thead><tr><th>遗愿</th><th>目标</th></tr></thead><tbody>"
            + "<tr><td>攒下金币(💰)</td><td>结束时共有 10 × 人数 金币。</td></tr>"
            + "<tr><td>重建博物馆(🏺)</td><td>累计捐 2 × 人数 件古物或矿物。</td></tr>"
            + "<tr><td>到达矿井底层(⛏️)</td><td>到达第 12 层，人数不影响。</td></tr>"
            + "<tr><td>饲养牲畜(🐄)</td><td>拥有 2 × 人数 只动物。</td></tr>"
            + "<tr><td>钓起传说之鱼(🐟)</td><td>累计钓起 1 × 人数 条传说之鱼。</td></tr>"
            + "<tr><td>广交朋友(🤝)</td><td>全队累计 3 × 人数 位朋友。</td></tr>"
            + "<tr><td>建造建筑(🏠)</td><td>建成 1 × 人数 座建筑。</td></tr>"
            + "<tr><td>升级工具(🔧)</td><td>全队累计升级 2 × 人数 次。</td></tr>"
            + "</tbody></table>",
          en: "<p>Four goals are drawn each game (two in a short game). Targets marked per player are multiplied by the player count.</p>"
            + "<table class='sv-help-table'><thead><tr><th>Goal</th><th>Target</th></tr></thead><tbody>"
            + "<tr><td>Save gold(💰)</td><td>Hold 10 gold per player at the end.</td></tr>"
            + "<tr><td>Restore the museum(🏺)</td><td>Donate 2 artifacts or minerals per player.</td></tr>"
            + "<tr><td>Reach the mine bottom(⛏️)</td><td>Reach level 12, regardless of player count.</td></tr>"
            + "<tr><td>Raise animals(🐄)</td><td>Own 2 animals per player.</td></tr>"
            + "<tr><td>Catch legendary fish(🐟)</td><td>Catch 1 legendary fish per player.</td></tr>"
            + "<tr><td>Make friends(🤝)</td><td>3 friends per player across the team.</td></tr>"
            + "<tr><td>Build buildings(🏠)</td><td>Build 1 building per player.</td></tr>"
            + "<tr><td>Upgrade tools(🔧)</td><td>2 tool upgrades per player across the team.</td></tr>"
            + "</tbody></table>"
        }
      },
      {
        id: "bundles",
        label: { zh: "包裹与爱心", en: "Bundles and hearts" },
        html: {
          zh: "<p>六个社区中心房间开局都是背面朝上。翻面或替换一个房间要花等于玩家人数的爱心(❤️)。</p>"
            + "<p>翻开后能看到包裹需要哪几类资源，每类需求也要乘以玩家人数。只能捐自己背包里的东西，金库包裹可以直接捐金币(💰)。</p>"
            + "<p>完成一个包裹立刻得到 1 件物品，六个房间全部完成再得 1 件史诗物品。包裹太难做时可以花爱心换成同一房间的另一张。</p>"
            + "<p>爱心来自四个地方：</p>"
            + "<ul><li>博物馆每捐 1 件古物或矿物得 1 颗。</li>"
            + "<li>交朋友送普通礼物得 1 颗，送对方喜欢的类别得 2 颗，对方生日在本季再加 1 颗。</li>"
            + "<li>季节卡事件和村民回礼有时会给爱心。</li>"
            + "<li>朋友的回礼效果里可能带爱心。</li></ul>",
          en: "<p>All six Community Center rooms start face down. Revealing or replacing a room costs one heart(❤️) per player.</p>"
            + "<p>A revealed bundle lists the categories it needs, and each need is multiplied by the player count. You may only donate from your own backpack, and the vault bundle also accepts gold(💰).</p>"
            + "<p>A finished bundle gives 1 item at once, and completing all six rooms gives 1 epic item. A bundle that is too hard can be swapped for another card of the same room for hearts.</p>"
            + "<p>Hearts come from four places:</p>"
            + "<ul><li>1 heart for every artifact or mineral donated to the museum.</li>"
            + "<li>1 heart for a normal gift when you make a friend, 2 for a loved category, and 1 more when it is the villager's birthday season.</li>"
            + "<li>Season card events and villager gifts sometimes give hearts.</li>"
            + "<li>A friend's return gift may include hearts.</li></ul>"
        }
      },
      {
        id: "valley",
        label: { zh: "矿井、农场与动物", en: "Mine, farm and animals" },
        html: {
          zh: "<p>矿井(⛏️)每层是一张 6 × 6 的网格，行和列对应六个骰面。探索时掷 2 颗骰子，行列交叉的格子就是可选项，你挑一个拿走奖励：石头(🪨)、矿石(⛏️)、晶球(🔮)、虫肉(🐛)、古物或矿物(💎)、宝箱(🧰)、下层楼梯(🪜)、怪物(💀)或矿井事件(❓)。</p>"
            + "<p>矿石分三档：第 1 到 4 层出铜矿石(🟠)，第 5 到 8 层出铁矿石，第 9 层起出金矿石。工具升级依次需要铜、铁、金矿石和 2、3、4 金币。</p>"
            + "<p>农场有 5 个田格。种子在杂货店买下后立刻种进指定田格，浇水(💧)让作物向右移动，走出最右格就收获。冬天没有种子可买，除非建了温室(🌿)。</p>"
            + "<p>动物要先建鸡舍(🏠)或畜棚(🏚️)再在牧场买。采集动物产品时掷动物骰，掷到哪种动物就得到它的产品。开心的动物给优质产品，售价更高。</p>",
          en: "<p>Each mine(⛏️) level is a 6 × 6 grid whose rows and columns match the six die faces. Exploring rolls 2 dice and every crossing of a rolled row and column is an option. Pick one reward: stone(🪨), ore(⛏️), geode(🔮), bug meat(🐛), an artifact or mineral(💎), a chest(🧰), stairs down(🪜), a monster(💀) or a mine event(❓).</p>"
            + "<p>Ore comes in three tiers: copper(🟠) on levels 1 to 4, iron on levels 5 to 8, and gold ore from level 9. Tool upgrades need copper, iron and gold ore with 2, 3 and 4 gold.</p>"
            + "<p>The farm has 5 field slots. A seed bought at the store is planted in its own slot at once, watering(💧) moves crops to the right, and a crop leaving the last slot is harvested. No seeds are sold in winter unless you built the greenhouse(🌿).</p>"
            + "<p>Animals need a coop(🏠) or barn(🏚️) and are bought at the ranch. Collecting products rolls the animal dice, and each face gives that animal's product. Happy animals give quality products that sell for more.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Playing online" },
        html: {
          zh: "<p>Valley 标签里是七个地点卡。点地点卡上的行动按钮做事，需要选择时会弹出窗口，选完按 Confirm。</p>"
            + "<p>左边是你的背包、遗愿进度和本轮按钮。行动做完后，End Turn 和回合结束效果出现在左边的按钮区。</p>"
            + "<p>Bundles 标签看包裹需求，Farm and mine 标签看田地、动物、博物馆和矿井，Players 标签看所有人的背包和物品。</p>"
            + "<p>每轮结束会暂停，所有真人按过 Next Round 才继续。游戏结束后先看终局面板并按 Confirm，所有真人确认后才会出现 Play Again。</p>",
          en: "<p>The Valley tab holds the seven location cards. Press an action on a card to act. Actions that need a choice open a window where you select and press Confirm.</p>"
            + "<p>The left column shows your backpack, goal progress and the turn buttons. End Turn and the turn-end effects appear there once your actions are done.</p>"
            + "<p>The Bundles tab shows bundle needs, the Farm and mine tab shows the field, animals, museum and mine, and the Players tab shows everyone's backpack and items.</p>"
            + "<p>Each round pauses until every human presses Next Round. After the game ends, read the final panel and press Confirm. Play Again appears once every human has confirmed.</p>"
        }
      }
    ]
  };

  /* ---------------- state ---------------- */
  let view = null;
  let sending = false;
  let sendTimer = null;
  let tipTimer = null;
  let modalState = null;
  let activeTab = "valley";
  let roleDraft = { profession: null, tool: null };
  let configSignature = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;

  /* ---------------- helpers ---------------- */
  function el(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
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
  function say(zh, en) {
    return lang() === "en" ? en : zh;
  }
  function fill(template, values) {
    return Object.keys(values).reduce((out, key) => out.split("{" + key + "}").join(String(values[key])), template);
  }
  function connected() {
    return typeof socket !== "undefined" && Boolean(socket && socket.connected);
  }
  function nameOf(meta) {
    if (!meta) return "";
    return lang() === "en" ? (meta.en || meta.zh || "") : (meta.zh || meta.en || "");
  }
  function base(entry) {
    return String(entry || "").replace(/\+$/, "");
  }
  function resMeta(entry) {
    return (view?.catalog?.resources || {})[base(entry)] || { icon: "❔", zh: base(entry), en: base(entry), cat: "unknown", value: 0 };
  }
  function entryCats(entry) {
    const meta = resMeta(entry);
    if (meta.cat === "fish") {
      const cats = [];
      if (meta.water === "crab") cats.push("crab");
      if (meta.legendary) cats.push("legendary");
      cats.push("fish");
      return cats;
    }
    return [meta.cat];
  }
  function catInfo(cat) {
    return CAT_INFO[cat] || { icon: "❔", zh: cat, en: cat };
  }
  function me() {
    return (view?.players || []).find((player) => player.player_id === view.you) || null;
  }
  function playerRow(playerId) {
    return (view?.players || []).find((player) => player.player_id === playerId) || null;
  }
  function playerName(playerId) {
    return playerRow(playerId)?.name || playerId || "—";
  }
  function can(kind) {
    return !sending && Boolean(view) && (view.legal_actions || []).includes(kind) && connected();
  }
  function myTurn() {
    return Boolean(view) && view.phase === "action" && view.current_turn === view.you && !view.pending && !(view.overflow || {})[view.you]?.length;
  }
  function awaitingMe() {
    if (!view || view.game_over) return false;
    if ((view.overflow || {})[view.you]?.length) return true;
    if (view.pending && view.pending.player === view.you) return true;
    return myTurn();
  }
  function canAct() {
    return myTurn() && can("act");
  }
  function canMove() {
    return myTurn() && can("move") && Boolean(view.turn?.can_move);
  }
  function countEntry(entry) {
    return (me()?.inventory || []).filter((item) => base(item) === entry).length;
  }
  function button(label, className, onClick, explainKey) {
    const node = el("button", className, label);
    node.type = "button";
    if (explainKey) node.dataset.stardewValleyExplain = explainKey;
    if (onClick) node.addEventListener("click", onClick);
    return node;
  }
  function withTip(node, message, explainKey) {
    node.dataset.svTip = message;
    node.tabIndex = 0;
    if (explainKey) node.dataset.stardewValleyExplain = explainKey;
    return node;
  }
  function resTip(entry) {
    const meta = resMeta(entry);
    const value = Number(meta.value || 0) + (String(entry).endsWith("+") ? 2 : 0);
    const cat = catInfo(meta.cat);
    return nameOf(meta) + (String(entry).endsWith("+") ? " ✨" : "")
      + " · " + nameOf(cat) + " · " + say("售价 ", "sells for ") + value + "💰";
  }
  function resChip(entry, className) {
    const meta = resMeta(entry);
    const node = el("span", "sv-chip sv-res" + (className ? " " + className : ""));
    node.append(el("span", "sv-chip-icon", meta.icon), el("span", "sv-chip-name", nameOf(meta) + (String(entry).endsWith("+") ? " ✨" : "")));
    return withTip(node, resTip(entry), "resource");
  }
  function catChip(cat, label, className) {
    const info = catInfo(cat);
    const node = el("span", "sv-chip" + (className ? " " + className : ""));
    node.append(el("span", "sv-chip-icon", info.icon), el("span", "sv-chip-name", label || nameOf(info)));
    return node;
  }
  function effectText(code) {
    const match = String(code || "").match(/^([a-z_]+)(\d*)$/);
    const head = match ? match[1] : String(code || "");
    const amount = match && match[2] ? Number(match[2]) : 1;
    const map = {
      gold: () => "+" + amount + " 💰",
      heart: () => "+" + amount + " ❤️",
      wood: () => "+" + amount + " 🪵",
      stone: () => "+" + amount + " 🪨",
      bug: () => "+" + amount + " 🐛",
      geode: () => "+" + amount + " 🔮",
      ore: () => "+1 " + say("矿石(⛏️)", "ore(⛏️)"),
      gem: () => "+1 " + say("古物或矿物(💎)", "artifact or mineral(💎)"),
      item: () => "🧰 " + say("抽 1 件物品", "draw 1 item"),
      rain: () => "🌧️ " + say("作物前进 1 格", "crops advance 1 slot"),
      crop_advance: () => "🌧️ " + say("作物前进 1 格", "crops advance 1 slot"),
      quality: () => "✨ " + say("1 株作物变优质", "1 crop becomes quality"),
      fish_refill: () => "🐟 " + say("鱼道换新", "fish track refreshes"),
      upgrade_tool: () => "🔧 " + say("工具升 1 级", "tool +1 level"),
      remove_joja: () => "🚫 " + say("移除 1 块 Joja", "remove 1 Joja tile")
    };
    return map[head] ? map[head]() : String(code || "");
  }
  function seasonInfo(season) {
    return SEASON_INFO[season] || { icon: "🗓️", zh: season, en: season };
  }
  function cardIconInfo(icon) {
    return CARD_ICONS[icon] || { icon: "❔", zh: icon, en: icon, tipZh: "", tipEn: "" };
  }
  function seedOptions() {
    const seeds = view?.catalog?.seeds || {};
    if (!view) return [];
    if (view.season !== "winter") return seeds[view.season] || [];
    if ((view.buildings?.built || []).includes("greenhouse")) {
      return [].concat(seeds.spring || [], seeds.summer || [], seeds.fall || []);
    }
    return [];
  }
  function freeMuseumSlots() {
    return (view?.museum?.slots || []).filter((slot) => slot == null).length;
  }
  function adjacentOf(loc) {
    const out = [];
    (view?.catalog?.edges || []).forEach((edge) => {
      if (edge.a === loc && !out.includes(edge.b)) out.push(edge.b);
      if (edge.b === loc && !out.includes(edge.a)) out.push(edge.a);
    });
    return out;
  }
  function edgeSpots(from, to) {
    const ids = [];
    (view?.catalog?.edges || []).forEach((edge) => {
      if ((edge.a === from && edge.b === to) || (edge.a === to && edge.b === from)) {
        ids.push(...(edge.forage || []), ...(edge.trees || []));
      }
    });
    return ids.map((id) => (view.forage || []).find((spot) => spot.id === id)).filter(Boolean);
  }
  function bundleById(room) {
    return (view?.bundles || []).find((bundle) => bundle.room === room) || null;
  }
  function actionBlockReason(loc, act) {
    if (!canAct()) return say("现在轮不到你行动。", "It is not your turn to act.");
    const player = me();
    if (player?.location && player.location !== loc) return say("你不在这个地点。", "You are not at this location.");
    if (!(view.location_actions?.[loc] || []).includes(act)) return say("Joja 板块封住了这个行动。", "A Joja tile blocks this action.");
    const inventory = player?.inventory || [];
    if (act === "collect_animals" && !(view.animals || []).length) return say("农场还没有动物。", "The farm has no animals yet.");
    if (act === "geode" && !inventory.some((entry) => base(entry) === "geode")) return say("你没有晶球(🔮)。", "You have no geodes(🔮).");
    if (act === "museum" && !inventory.some((entry) => ["artifact", "mineral"].includes(resMeta(entry).cat))) {
      return say("身上没有古物或矿物。", "You carry no artifacts or minerals.");
    }
    if (act === "museum" && freeMuseumSlots() < 1) return say("博物馆已经摆满。", "The museum is full.");
    if (act === "building" && !(view.buildings?.available || []).some((id) => !(view.buildings?.built || []).includes(id))) {
      return say("没有可建的建筑。", "Nothing left to build.");
    }
    if (act === "buy_animals" && !(view.buildings?.built || []).some((id) => id === "coop" || id === "barn")) {
      return say("先建鸡舍或畜棚。", "Build a coop or barn first.");
    }
    return "";
  }

  /* ---------------- actions ---------------- */
  function send(action) {
    if (typeof sendAction !== "function") return;
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => { sending = false; render(); }, 2500);
    closeModal();
    hideTip();
    render();
    sendAction(action);
  }
  function onAction(loc, act) {
    if (actionBlockReason(loc, act)) return;
    if (act === "community") openModal("community", { rooms: {} });
    else if (act === "shop") openModal("shop", { buy: [], sell: [] });
    else if (act === "museum") openModal("museum", { items: [] });
    else if (act === "building") openModal("building", { building: null });
    else if (act === "buy_animals") openModal("animals", { animals: [] });
    else if (act === "fish_lake" || act === "fish_river" || act === "fish_ocean") {
      if (countEntry("bug_meat") > 0) openModal("fish", { bug: 0, location: loc, act });
      else send({ type: "act", location: loc, act });
    } else {
      send({ type: "act", location: loc, act });
    }
  }
  function onMove(to) {
    if (!canMove() || !(view.turn?.adjacent || []).includes(to)) return;
    openModal("move", { to, forage: [] });
  }
  function onEndEffect(kind) {
    if (!can("end_effect")) return;
    const effects = view.turn?.end_effects || {};
    if (kind === "staircase") send({ type: "end_effect", kind: "staircase" });
    else if (kind === "upgrade_tool") send({ type: "end_effect", kind: "upgrade_tool" });
    else if (kind === "pet") {
      const pets = effects.pet || [];
      if (pets.length === 1) send({ type: "end_effect", kind: "pet", animal: pets[0] });
      else openModal("end_pet", { animal: pets[0] ?? null });
    } else if (kind === "remove_joja") {
      openModal("end_joja", { tile: (effects.remove_joja || [])[0] || null, pay: null });
    }
  }

  /* ---------------- tooltip ---------------- */
  function hideTip() {
    clearTimeout(tipTimer);
    byId("Tooltip")?.classList.add("hidden");
  }
  function showTip(target, autoHide) {
    if (!target || explainWidget?.isActive() || helpWidget?.isOpen() || hintWidget?.isOpen()) return;
    const message = target.dataset?.svTip;
    if (!message) return;
    const tooltip = byId("Tooltip");
    if (!tooltip) return;
    clearTimeout(tipTimer);
    tooltip.textContent = message;
    tooltip.classList.remove("hidden");
    const rect = target.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, innerWidth - box.width - 12));
    const top = rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7);
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }

  /* ---------------- explain text that follows the board ---------------- */
  const PLAYER_COLORS = ["#c2410c", "#1d4ed8", "#15803d", "#7e22ce"];
  function playerMark(player) {
    const node = el("span", "sv-pmark");
    const seat = (view.players || []).findIndex((row) => row.player_id === player.player_id);
    node.style.setProperty("--sv-pcolor", PLAYER_COLORS[(seat < 0 ? 0 : seat) % PLAYER_COLORS.length]);
    node.append(el("span", "sv-pdot"), el("span", "sv-pname", player.name + (player.player_id === view.you ? say("（你）", " (you)") : "")));
    return node;
  }
  function goalText(goal) {
    const meta = view.catalog.goals[goal.id];
    const desc = lang() === "en" ? meta.desc_en : meta.desc_zh;
    return (desc || "").split("{n}").join(String(goal.target)) + " " + say("现在 ", "Now ") + goal.current + " / " + goal.target + ".";
  }
  function refreshExplain() {
    if (!view) return;
    const E = STARDEW_EXPLAIN;
    const catalog = view.catalog;
    Object.keys(catalog.locations || {}).forEach((loc) => {
      const info = catalog.locations[loc];
      const blocked = view.joja.filter((id) => catalog.joja[id]?.location === loc).map((id) => nameOf(catalog.joja[id]));
      const actions = (view.location_actions[loc] || []).map((act) => nameOf(catalog.actions[act])).join("、");
      E["loc_" + loc] = {
        zh: info.icon + " " + info.zh + "：这里的行动有 " + actions + "。" + (blocked.length ? "被 Joja 封住：" + blocked.join("、") + "。" : ""),
        en: info.icon + " " + info.en + ": actions here are " + actions + "." + (blocked.length ? " Blocked by Joja: " + blocked.join(", ") + "." : "")
      };
      E["move_" + loc] = {
        zh: "移动到" + info.zh + "：不花行动，路上可以捡最多 " + (view.turn?.forage_limit || 1) + " 个采集或树木版块。",
        en: "Move to " + info.en + ": costs no action and you may pick up to " + (view.turn?.forage_limit || 1) + " forage or tree tile(s) on the way."
      };
    });
    Object.keys(catalog.actions || {}).forEach((act) => {
      const note = ACTION_NOTES[act] || { zh: "", en: "" };
      E["act_" + act] = { zh: (catalog.actions[act].zh || "") + "：" + note.zh, en: (catalog.actions[act].en || "") + ": " + note.en };
    });
    Object.keys(catalog.goals || {}).forEach((id) => {
      const goal = (view.goals || []).find((entry) => entry.id === id);
      if (!goal) return;
      E["goal_" + id] = { zh: catalog.goals[id].zh + "：" + goalText(goal), en: catalog.goals[id].en + ": " + goalText(goal) };
    });
    (view.bundles || []).forEach((bundle) => {
      const room = catalog.rooms[bundle.room];
      let zh = room.icon + " " + room.zh + "：";
      let en = room.icon + " " + room.en + ": ";
      if (bundle.done) {
        zh += "已经修好了。";
        en += "already restored.";
      } else if (!bundle.revealed) {
        zh += "还没翻面，翻面要花 " + view.players.length + " 颗爱心。";
        en += "still face down. Revealing costs " + view.players.length + " heart(s).";
      } else {
        const reqs = (bundle.req || []).map((req) => nameOf(catInfo(req.cat)) + " " + req.got + "/" + req.need).join("、");
        zh += nameOf(bundle.card) + "，需要 " + reqs + "。只能捐自己背包里的东西。";
        en += nameOf(bundle.card) + ", needs " + reqs + ". You can only donate from your own backpack.";
      }
      E["bundle_" + bundle.room] = { zh, en };
    });
    Object.keys(catalog.professions || {}).forEach((id) => {
      const meta = catalog.professions[id];
      E["profession_" + id] = { zh: meta.zh + "：" + (meta.desc_zh || ""), en: meta.en + ": " + (meta.desc_en || "") };
    });
    Object.keys(catalog.tools || {}).forEach((id) => {
      const meta = catalog.tools[id];
      E["tool_" + id] = { zh: meta.zh + "：" + (meta.desc_zh || ""), en: meta.en + ": " + (meta.desc_en || "") };
    });
    Object.keys(CARD_ICONS).forEach((icon) => {
      E["card_" + icon] = { zh: CARD_ICONS[icon].zh + "：" + CARD_ICONS[icon].tipZh, en: CARD_ICONS[icon].en + ": " + CARD_ICONS[icon].tipEn };
    });
    (view.players || []).forEach((player) => {
      const role = player.profession ? nameOf(catalog.professions[player.profession]) : say("还没选职业", "no profession yet");
      const tool = player.tool ? nameOf(catalog.tools[player.tool]) + " " + (player.tool_level || 0) : "";
      const where = player.location ? nameOf(catalog.locations[player.location]) : say("还没落子", "not placed yet");
      E["player_" + player.player_id] = {
        zh: player.name + "：" + role + (tool ? "，" + tool : "") + "，现在在" + where + "。背包 " + player.inventory.length + "/" + player.capacity + "，朋友 " + player.friends.length + " 位。",
        en: player.name + ": " + role + (tool ? ", " + tool : "") + ", at " + where + ". Backpack " + player.inventory.length + "/" + player.capacity + ", " + player.friends.length + " friend(s)."
      };
    });
    explainWidget?.refresh();
  }

  /* ---------------- status & prompt ---------------- */
  function statusText() {
    if (!view) return say("等待开始", "Waiting to start");
    if (view.game_over) return say("游戏结束", "Game over");
    if (view.phase === "setup") return say("开局准备", "Setup");
    if (view.phase === "round_end") return fill(say("第 {r} 轮结束", "Round {r} complete"), { r: view.round });
    if (myTurn()) return say("你的回合", "Your turn");
    if (awaitingMe()) return say("等你选择", "Your choice");
    const actor = view.pending?.player || view.actor || view.current_turn;
    return actor ? fill(say("等待 {name}", "Waiting for {name}"), { name: playerName(actor) }) : say("结算中…", "Resolving…");
  }
  function pendingTitle(pending) {
    if (!pending) return "";
    if (pending.kind === "quality") return say("选一株作物翻成优质", "choose a crop to flip to quality");
    if (pending.kind === "crow") return say("选一株被乌鸦吃掉的作物", "choose the crop the crow eats");
    if (pending.kind === "upgrade") return say("选一张职业升级", "choose a profession upgrade");
    if (pending.kind === "mine") return say("选一个矿井格子", "choose a mine tile");
    if (pending.kind === "friend") return fill(say("给 {name} 选礼物", "choose a gift for {name}"), { name: nameOf(view.catalog.villagers[pending.villager]) });
    return pending.kind;
  }
  function promptText() {
    if (!view) return say("等待开始。", "Waiting to start.");
    if (view.game_over) return say("游戏结束了，请看终局面板。", "The game is over. Read the final panel.");
    if (view.phase === "setup") {
      const waiting = view.setup_waiting || [];
      if (waiting.includes(view.you)) return say("选择你的职业和起始工具，然后按 Confirm。", "Choose your profession and starting tool, then press Confirm.");
      return fill(say("等待其他人选职业：{names}。", "Waiting for {names} to choose."), { names: waiting.map(playerName).join("、") });
    }
    if (view.pending && view.pending.player === view.you) return fill(say("请做出选择：{title}。", "Make a choice: {title}."), { title: pendingTitle(view.pending) });
    if ((view.overflow || {})[view.you]?.length) return say("背包满了，先选要保留的东西。", "Your backpack is full. Choose what to keep first.");
    if (view.phase === "round_end") {
      if ((view.round_ready || []).includes(view.you)) return say("已经准备好了，等其他人按 Next Round。", "You are ready. Waiting for the others to press Next Round.");
      return fill(say("第 {r} 轮结束，看一下进度再按 Next Round。", "Round {r} is complete. Review the board, then press Next Round."), { r: view.round });
    }
    if (myTurn()) {
      const turn = view.turn || {};
      if (turn.stage === "end") return say("行动用完了。可以用回合结束效果，或者按 End Turn。", "No actions left. Use a turn-end effect or press End Turn.");
      if (!me()?.location) return fill(say("点一个地点开始行动（还剩 {n} 个行动）。", "Press a location to start ({n} action(s) left)."), { n: turn.actions_left });
      return fill(say("在当前地点行动，或者移动到相邻地点（还剩 {n} 个行动）。", "Act where you are or move to a neighbouring location ({n} action(s) left)."), { n: turn.actions_left });
    }
    const actor = view.pending?.player || view.actor || view.current_turn;
    if (actor) return fill(say("等待 {name}。", "Waiting for {name}."), { name: playerName(actor) });
    return say("结算中…", "Resolving…");
  }

  /* ---------------- renderers ---------------- */
  function renderLabels() {
    text("GoalsTitle", say("爷爷遗愿", "Grandpa's Goals"));
    text("BagTitle", say("背包", "Backpack"));
    const tabs = {
      TabValley: say("山谷", "Valley"),
      TabBundles: say("包裹", "Bundles"),
      TabYard: say("农场与矿井", "Farm and mine"),
      TabPlayers: say("玩家", "Players")
    };
    Object.keys(tabs).forEach((suffix) => text(suffix, tabs[suffix]));
  }
  function renderStatus() {
    text("Status", statusText());
    const season = seasonInfo(view.season);
    const final = view.final_round ? " · " + say("最后一轮", "final") : "";
    text("Round", "🗓️ " + view.round + "/" + view.total_rounds);
    text("Season", season.icon + " " + nameOf(season) + final);
    text("Gold", "💰 " + view.shared.gold);
    text("Hearts", "❤️ " + view.shared.hearts);
    text("Mine", "⛏️ " + view.mine.level + "/" + view.mine.bottom);
    withTip(byId("Round"), say("当前轮次 / 总轮次。季节牌用完时游戏结束。", "Current round out of the total. The game ends when the season deck runs out."));
    withTip(byId("Season"), say("当前季节。", "The current season."));
    withTip(byId("Gold"), say("全队共享的金币。", "Gold shared by the whole team."));
    withTip(byId("Hearts"), say("全队共享的爱心。翻面或替换一个房间要花等于玩家人数的爱心。", "Hearts shared by the whole team. Revealing or replacing a room costs one heart per player."));
    withTip(byId("Mine"), say("矿井层数。越深矿石越好。", "Mine level. Deeper levels give better ore."));
  }
  function effectButton(label, kind) {
    const node = button(label, "sv-btn", () => onEndEffect(kind), "end_" + kind);
    node.disabled = !can("end_effect");
    return node;
  }
  function renderActions() {
    const box = byId("Actions");
    if (!box) return;
    box.replaceChildren();
    if (!view) return;
    const legal = view.legal_actions || [];
    const effects = view.turn?.end_effects || {};
    const count = view.players.length;
    if (legal.includes("end_turn")) {
      const end = button("End Turn", "sv-btn sv-btn-primary", () => can("end_turn") && send({ type: "end_turn" }), "end_turn");
      end.disabled = !can("end_turn");
      box.append(end);
    }
    if (legal.includes("end_effect")) {
      if (effects.staircase) box.append(effectButton(fill(say("🪜 楼梯 (-{n}🪨)", "🪜 Staircase (-{n}🪨)"), { n: count }), "staircase"));
      if ((effects.pet || []).length) box.append(effectButton(say("🐾 安抚动物 (-1❤️)", "🐾 Pet animal (-1❤️)"), "pet"));
      if ((effects.remove_joja || []).length) box.append(effectButton(say("🚫 移除 Joja", "🚫 Remove Joja"), "remove_joja"));
      if (effects.upgrade_tool) {
        const cost = effects.upgrade_tool;
        box.append(effectButton(fill(say("🔧 升级工具 (-1 {ore} -{g}💰)", "🔧 Upgrade tool (-1 {ore} -{g}💰)"), { ore: nameOf(resMeta(cost.res)), g: cost.gold }), "upgrade_tool"));
      }
    }
    if (legal.includes("ship")) {
      const ship = button("📦 " + say("出货箱", "Shipping bin"), "sv-btn", () => can("ship") && openModal("ship", { items: [] }), "ship");
      ship.disabled = !can("ship");
      box.append(ship);
    }
    if (legal.includes("gift_friend")) {
      const gift = button("🎁 " + say("朋友礼物", "Friend gift"), "sv-btn", () => can("gift_friend") && openModal("gift_friend", { friend: null }), "gift_friend");
      gift.disabled = !can("gift_friend");
      box.append(gift);
    }
    if (legal.includes("next_round")) {
      const next = button("Next Round", "sv-btn sv-btn-primary", () => can("next_round") && send({ type: "next_round" }), "next_round");
      next.disabled = !can("next_round");
      box.append(next);
      const humans = (view.players || []).filter((player) => !player.is_bot).length;
      const ready = (view.round_ready || []).filter((pid) => !playerRow(pid)?.is_bot).length;
      box.append(el("span", "sv-ready", fill(say("已准备 {r}/{h}", "{r}/{h} ready"), { r: ready, h: humans })));
    }
    // At game over Confirm / Play Again live in the final panel; keep one pair of buttons only.
    if (!view.game_over) {
      if (legal.includes("confirm_end")) {
        const confirm = button("Confirm", "sv-btn sv-btn-primary", () => can("confirm_end") && send({ type: "confirm_end" }), "confirm_end");
        confirm.disabled = !can("confirm_end");
        box.append(confirm);
      }
      if (legal.includes("play_again")) {
        const again = button("Play Again", "sv-btn sv-btn-primary", () => can("play_again") && send({ type: "play_again" }), "play_again");
        again.disabled = !can("play_again");
        box.append(again);
      }
    }
    const actionSection = box.closest(".sv-side-block--actions");
    if (actionSection) actionSection.style.display = view.game_over ? "none" : "";
  }
  function renderGoals() {
    const box = byId("Goals");
    if (!box) return;
    box.replaceChildren();
    (view.goals || []).forEach((goal) => {
      const meta = view.catalog.goals[goal.id];
      const chip = el("div", "sv-goal" + (goal.done ? " is-done" : ""));
      chip.append(el("span", "sv-goal-icon", meta.icon), el("span", "sv-goal-name", nameOf(meta)), el("span", "sv-goal-count", goal.current + "/" + goal.target + (goal.done ? " ✓" : "")));
      withTip(chip, goalText(goal), "goal_" + goal.id);
      box.append(chip);
    });
  }
  function itemChip(meta, explainKey) {
    const node = el("span", "sv-chip");
    node.append(el("span", "sv-chip-icon", meta.icon), el("span", "sv-chip-name", nameOf(meta)));
    return withTip(node, nameOf(meta) + " · " + (lang() === "en" ? meta.desc_en : meta.desc_zh), explainKey);
  }
  function renderBag() {
    const box = byId("Bag");
    if (!box) return;
    box.replaceChildren();
    const player = me();
    if (!player) {
      text("BagCount", "");
      return;
    }
    text("BagCount", player.inventory.length + " / " + player.capacity);
    if (!player.inventory.length) box.append(el("span", "sv-empty", say("空的", "Empty")));
    player.inventory.forEach((entry) => box.append(resChip(entry)));
    const extras = el("div", "sv-bag-extras");
    player.items.forEach((id) => {
      const meta = view.catalog.items[id] || view.catalog.epic_items[id];
      if (meta) extras.append(itemChip(meta, "bag"));
    });
    player.upgrades.forEach((id) => {
      const meta = view.catalog.upgrades[id];
      if (meta) extras.append(itemChip(meta, "bag"));
    });
    if (player.friends.length) {
      const names = player.friends.map((id) => nameOf(view.catalog.villagers[id])).join("、");
      const chip = el("span", "sv-chip", "🤝 " + names);
      extras.append(withTip(chip, say("朋友：", "Friends: ") + names, "bag"));
    }
    if (extras.childElementCount) box.append(extras);
  }
  function renderSeasonCard() {
    const box = byId("SeasonCard");
    if (!box) return;
    box.replaceChildren();
    const card = view.season_card;
    if (!card) return;
    const season = seasonInfo(card.season);
    box.append(el("div", "sv-season-head", season.icon + " " + nameOf(season) + " · " + say("本轮季节卡", "season card")));
    const row = el("div", "sv-season-icons");
    (card.icons || []).forEach((icon) => {
      const info = cardIconInfo(icon);
      const chip = el("span", "sv-chip");
      chip.append(el("span", "sv-chip-icon", info.icon), el("span", "sv-chip-name", nameOf(info)));
      withTip(chip, say(info.tipZh, info.tipEn), "card_" + icon);
      row.append(chip);
    });
    box.append(row);
    const flags = [];
    if (view.round_flags?.shipping) flags.push("📦 " + say("本轮可出货", "shipping open"));
    if (view.round_flags?.gift) flags.push("🎁 " + say("本轮可用朋友礼物", "friend gift open"));
    if (flags.length) box.append(el("div", "sv-season-flags", flags.join(" · ")));
  }
  function renderTabs() {
    panel.querySelectorAll("[data-sv-tab]").forEach((tab) => {
      const on = tab.dataset.svTab === activeTab;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", String(on));
    });
  }
  function renderSetup() {
    const box = el("div", "sv-setup");
    box.dataset.stardewValleyExplain = "setup";
    const waiting = view.setup_waiting || [];
    const mineToChoose = waiting.includes(view.you) && (view.legal_actions || []).includes("choose_role");
    box.append(el("p", "sv-note", say("职业决定你的专长，工具决定升级后强化什么。", "Your profession is your specialty and your tool decides what upgrades improve.")));
    box.append(el("h3", "sv-h3", say("职业", "Profession")));
    const professions = el("div", "sv-option-grid");
    Object.keys(view.catalog.professions || {}).forEach((id) => {
      const meta = view.catalog.professions[id];
      const option = button("", "sv-option" + (roleDraft.profession === id ? " is-on" : ""), () => { roleDraft.profession = id; render(); }, "profession_" + id);
      option.append(el("span", "sv-option-title", meta.icon + " " + nameOf(meta)), el("span", "sv-option-desc", lang() === "en" ? meta.desc_en : meta.desc_zh));
      option.disabled = !mineToChoose;
      professions.append(option);
    });
    box.append(professions);
    box.append(el("h3", "sv-h3", say("起始工具", "Starting tool")));
    const tools = el("div", "sv-option-grid");
    Object.keys(view.catalog.tools || {}).forEach((id) => {
      const meta = view.catalog.tools[id];
      const option = button("", "sv-option" + (roleDraft.tool === id ? " is-on" : ""), () => { roleDraft.tool = id; render(); }, "tool_" + id);
      option.append(el("span", "sv-option-title", meta.icon + " " + nameOf(meta)), el("span", "sv-option-desc", lang() === "en" ? meta.desc_en : meta.desc_zh));
      option.disabled = !mineToChoose;
      tools.append(option);
    });
    box.append(tools);
    const row = el("div", "sv-setup-row");
    const confirm = button("Confirm", "sv-btn sv-btn-primary", () => {
      if (can("choose_role") && roleDraft.profession && roleDraft.tool) {
        send({ type: "choose_role", profession: roleDraft.profession, tool: roleDraft.tool });
      }
    });
    confirm.disabled = !(mineToChoose && roleDraft.profession && roleDraft.tool);
    row.append(confirm);
    if (waiting.length) row.append(el("span", "sv-ready", fill(say("还没选：{names}", "Still choosing: {names}"), { names: waiting.map(playerName).join("、") })));
    box.append(row);
    return box;
  }
  function spotChip(spot) {
    if (spot.taken) {
      const node = resChip(spot.res || "wood");
      node.classList.add("is-taken");
      return node;
    }
    if (spot.kind === "tree") {
      const node = el("span", "sv-chip sv-spot", "🪵 " + say("树", "tree"));
      return withTip(node, say("树木版块：移动经过时捡起，获得木材(🪵)。", "Tree tile: pick it up while moving to gain wood(🪵)."), "edge");
    }
    const node = el("span", "sv-chip sv-spot", "🌿 ?");
    return withTip(node, say("采集版块：内容还没翻开，移动经过时可以捡起。", "Forage tile: still hidden. Pick it up while moving past it."), "edge");
  }
  function renderLocation(loc) {
    const info = view.catalog.locations[loc];
    const card = el("section", "sv-loc");
    card.dataset.stardewValleyExplain = "loc_" + loc;
    const head = el("div", "sv-loc-head");
    head.append(el("span", "sv-loc-icon", info.icon), el("strong", "sv-loc-name", nameOf(info)));
    card.append(head);
    const here = (view.players || []).filter((player) => player.location === loc);
    if (here.length) {
      const marks = el("div", "sv-loc-marks");
      here.forEach((player) => marks.append(playerMark(player)));
      card.append(marks);
    }
    (view.joja || []).map((id) => view.catalog.joja[id]).filter((tile) => tile && tile.location === loc).forEach((tile) => {
      const line = el("div", "sv-joja", "🏢 " + nameOf(tile));
      card.append(withTip(line, say("Joja 板块封住了这个行动。花 1 颗爱心或 5 金币可以移除。", "A Joja tile blocks this action. Spend 1 heart or 5 gold to remove it."), "joja"));
    });
    const acts = el("div", "sv-loc-actions");
    (view.location_actions?.[loc] || []).forEach((act) => {
      const meta = view.catalog.actions[act];
      const reason = actionBlockReason(loc, act);
      const node = button(meta.icon + " " + nameOf(meta), "sv-act", () => onAction(loc, act), "act_" + act);
      node.disabled = Boolean(reason);
      node.setAttribute("aria-disabled", String(Boolean(reason)));
      if (reason) node.title = reason;
      acts.append(node);
    });
    if (!acts.childElementCount) acts.append(el("span", "sv-empty", say("所有行动都被封住了", "Every action is blocked")));
    card.append(acts);
    if (canMove() && (view.turn?.adjacent || []).includes(loc)) {
      card.append(button("🚶 " + say("移动到这里", "Move here"), "sv-btn sv-move", () => onMove(loc), "move_" + loc));
    }
    const edges = el("div", "sv-edges");
    adjacentOf(loc).forEach((other) => {
      const otherInfo = view.catalog.locations[other];
      const row = el("div", "sv-edge");
      row.append(el("span", "sv-edge-to", "↔ " + otherInfo.icon + " " + nameOf(otherInfo)));
      const spots = edgeSpots(loc, other);
      spots.forEach((spot) => row.append(spotChip(spot)));
      edges.append(row);
    });
    card.append(edges);
    return card;
  }
  function renderValley() {
    const wrap = el("div", "sv-valley");
    if (myTurn()) {
      const turn = view.turn || {};
      const where = me()?.location ? nameOf(view.catalog.locations[me().location]) : say("还没选地点", "no location yet");
      wrap.append(el("p", "sv-turnline", fill(say("你在 {where} · 剩余行动 {left}/{total} · 可移动 {moves} 次", "At {where} · actions left {left}/{total} · moves left {moves}"), { where, left: turn.actions_left, total: turn.actions_total, moves: turn.moves_left })));
    }
    const grid = el("div", "sv-locs");
    LOCATION_ORDER.filter((loc) => view.catalog.locations[loc]).forEach((loc) => grid.append(renderLocation(loc)));
    wrap.append(grid);
    return wrap;
  }
  function reqChips(bundle) {
    const row = el("div", "sv-reqs");
    (bundle.req || []).forEach((req) => {
      const info = catInfo(req.cat);
      const chip = catChip(req.cat, nameOf(info) + " " + req.got + "/" + req.need, req.remaining === 0 ? "is-done" : "");
      row.append(withTip(chip, fill(say("{cat}：已捐 {got}，共需 {need}，还差 {left}。", "{cat}: {got} donated, {need} needed, {left} left."), { cat: nameOf(info), got: req.got, need: req.need, left: req.remaining })));
    });
    return row;
  }
  function renderBundles() {
    const wrap = el("div", "sv-bundles");
    wrap.append(el("p", "sv-note", fill(say("翻面或替换一个房间需要 {n} 颗爱心(❤️)。捐东西在小镇的社区中心行动里完成。", "Revealing or replacing a room costs {n} heart(s)(❤️). Donations happen in the Town's Community Center action."), { n: view.players.length })));
    (view.bundles || []).forEach((bundle) => {
      const room = view.catalog.rooms[bundle.room];
      const card = el("div", "sv-room");
      card.dataset.stardewValleyExplain = "bundle_" + bundle.room;
      const head = el("div", "sv-room-head");
      head.append(el("span", "sv-room-icon", room.icon), el("strong", null, nameOf(room)));
      if (bundle.done) head.append(el("span", "sv-done", "✓ " + say("完成", "Done")));
      card.append(head);
      if (!bundle.revealed && !bundle.done) {
        card.append(el("p", "sv-facedown", say("未翻面", "Face down")));
      } else {
        card.append(el("div", "sv-room-card", nameOf(bundle.card)));
        card.append(reqChips(bundle));
        if (!bundle.done && bundle.alternatives > 0) card.append(el("p", "sv-note", fill(say("还能替换 {n} 次", "{n} replacement(s) available"), { n: bundle.alternatives })));
      }
      wrap.append(card);
    });
    return wrap;
  }
  function mineGridNode(options, selectedIndex, onPick) {
    const faces = view.catalog.die_faces || [];
    const icons = view.catalog.face_icons || {};
    const rewards = view.catalog.mine_rewards || {};
    const grid = el("div", "sv-mine-grid" + ((options || []).length ? " has-options" : ""));
    grid.dataset.stardewValleyExplain = "mine_grid";
    grid.append(el("span", "sv-mine-corner", ""));
    faces.forEach((face) => grid.append(withTip(el("span", "sv-mine-head", icons[face] || face), say("列骰面：", "Column face: ") + face)));
    const optionMap = new Map((options || []).map((opt, index) => [opt.row + ":" + opt.col, index]));
    faces.forEach((rowFace, rowIndex) => {
      grid.append(withTip(el("span", "sv-mine-head", icons[rowFace] || rowFace), say("行骰面：", "Row face: ") + rowFace));
      faces.forEach((colFace, colIndex) => {
        const reward = (view.mine.grid[rowIndex] || [])[colIndex];
        const meta = rewards[reward] || { icon: "❔", zh: reward, en: reward };
        const optionIndex = optionMap.has(rowIndex + ":" + colIndex) ? optionMap.get(rowIndex + ":" + colIndex) : null;
        if (optionIndex != null) {
          const cell = button(meta.icon, "sv-mine-cell is-option" + (selectedIndex === optionIndex ? " is-on" : ""), () => onPick(optionIndex));
          cell.title = nameOf(meta);
          cell.setAttribute("aria-label", nameOf(meta));
          grid.append(cell);
        } else {
          grid.append(withTip(el("span", "sv-mine-cell", meta.icon), nameOf(meta)));
        }
      });
    });
    return grid;
  }
  function costText(cost) {
    const parts = [];
    if (cost.wood) parts.push(cost.wood + "🪵");
    if (cost.stone) parts.push(cost.stone + "🪨");
    if (cost.gold) parts.push(cost.gold + "💰");
    return parts.join(" ");
  }
  function renderYard() {
    const wrap = el("div", "sv-yard");
    const field = el("section", "sv-sub");
    field.dataset.stardewValleyExplain = "field";
    field.append(el("h3", "sv-h3", say("田地", "Field")));
    const slots = el("div", "sv-field");
    (view.field || []).forEach((crop, index) => {
      const slot = el("div", "sv-field-slot");
      slot.append(el("span", "sv-slot-no", String(index + 1)));
      if (crop) slot.append(resChip(crop.res + (crop.quality ? "+" : "")));
      else slot.append(el("span", "sv-empty", say("空", "Empty")));
      slots.append(slot);
    });
    field.append(slots);
    wrap.append(field);

    const animals = el("section", "sv-sub");
    animals.dataset.stardewValleyExplain = "animals";
    animals.append(el("h3", "sv-h3", say("动物", "Animals")));
    const animalRow = el("div", "sv-chip-row");
    if (!(view.animals || []).length) animalRow.append(el("span", "sv-empty", say("还没有动物。建好鸡舍或畜棚后在牧场买。", "No animals yet. Build a coop or barn, then buy some at the ranch.")));
    (view.animals || []).forEach((animal) => {
      const meta = view.catalog.animals[animal.id];
      const chip = el("span", "sv-chip", meta.icon + " " + nameOf(meta) + (animal.happy ? " 💚" : ""));
      animalRow.append(withTip(chip, nameOf(meta) + " · " + say("产品：", "product: ") + nameOf(resMeta(meta.product)) + (animal.happy ? say("（开心，给优质产品）", " (happy, gives quality products)") : say("（不开心）", " (not happy)"))));
    });
    animals.append(animalRow);
    wrap.append(animals);

    const buildings = el("section", "sv-sub");
    buildings.dataset.stardewValleyExplain = "buildings";
    buildings.append(el("h3", "sv-h3", say("建筑", "Buildings")));
    const buildingRow = el("div", "sv-chip-row");
    (view.buildings?.available || []).forEach((id) => {
      const meta = view.catalog.buildings[id];
      const built = (view.buildings?.built || []).includes(id);
      const chip = el("span", "sv-chip" + (built ? " is-done" : ""), meta.icon + " " + nameOf(meta) + (built ? " ✓" : " · " + costText(meta.cost)));
      buildingRow.append(withTip(chip, nameOf(meta) + " · " + (lang() === "en" ? meta.effect_en : meta.effect_zh)));
    });
    buildings.append(buildingRow);
    wrap.append(buildings);

    const fish = el("section", "sv-sub");
    fish.dataset.stardewValleyExplain = "fish_track";
    fish.append(el("h3", "sv-h3", say("鱼道", "Fish track") + " · " + fill(say("鱼袋还剩 {n} 条", "{n} left in the bag"), { n: view.fish_bag_count })));
    const fishRow = el("div", "sv-chip-row");
    (view.fish_track || []).forEach((entry) => fishRow.append(resChip(entry)));
    fish.append(fishRow);
    wrap.append(fish);

    const museum = el("section", "sv-sub");
    museum.dataset.stardewValleyExplain = "museum";
    museum.append(el("h3", "sv-h3", say("博物馆", "Museum") + " · " + fill(say("已捐 {n} 件", "{n} donated"), { n: view.museum.donated })));
    const museumGrid = el("div", "sv-museum");
    (view.museum.slots || []).forEach((entry) => {
      const slot = el("div", "sv-museum-slot");
      if (entry) slot.append(resChip(entry)); else slot.append(el("span", "sv-empty", "·"));
      museumGrid.append(slot);
    });
    museum.append(museumGrid);
    wrap.append(museum);

    const mine = el("section", "sv-sub");
    mine.append(el("h3", "sv-h3", "⛏️ " + fill(say("矿井 第 {l}/{b} 层", "Mine level {l}/{b}"), { l: view.mine.level, b: view.mine.bottom })));
    mine.append(mineGridNode([], null, null));
    wrap.append(mine);

    if ((view.joja || []).length) {
      const joja = el("section", "sv-sub");
      joja.dataset.stardewValleyExplain = "joja";
      joja.append(el("h3", "sv-h3", "🏢 Joja"));
      const row = el("div", "sv-chip-row");
      view.joja.forEach((id) => {
        const tile = view.catalog.joja[id];
        const chip = el("span", "sv-chip", nameOf(view.catalog.locations[tile.location]) + " · " + nameOf(tile));
        row.append(withTip(chip, say("移除要花 1 颗爱心或 5 金币。", "Removing it costs 1 heart or 5 gold.")));
      });
      joja.append(row);
      wrap.append(joja);
    }
    return wrap;
  }
  function renderPlayers() {
    const wrap = el("div", "sv-players");
    (view.players || []).forEach((player) => {
      const card = el("section", "sv-player" + (player.player_id === view.you ? " is-you" : ""));
      card.dataset.stardewValleyExplain = "player_" + player.player_id;
      const head = el("div", "sv-player-head");
      head.append(playerMark(player));
      if (player.profession) head.append(el("span", "sv-chip", nameOf(view.catalog.professions[player.profession])));
      if (player.tool) head.append(el("span", "sv-chip", view.catalog.tools[player.tool].icon + " " + nameOf(view.catalog.tools[player.tool]) + " " + (player.tool_level || 0)));
      if (player.location) head.append(el("span", "sv-chip", view.catalog.locations[player.location].icon + " " + nameOf(view.catalog.locations[player.location])));
      card.append(head);
      card.append(el("div", "sv-player-sub", fill(say("背包 {n}/{c}", "Backpack {n}/{c}"), { n: player.inventory.length, c: player.capacity })));
      const bag = el("div", "sv-chip-row");
      if (!player.inventory.length) bag.append(el("span", "sv-empty", say("空的", "Empty")));
      player.inventory.forEach((entry) => bag.append(resChip(entry)));
      card.append(bag);
      const extras = el("div", "sv-chip-row");
      player.items.forEach((id) => {
        const meta = view.catalog.items[id] || view.catalog.epic_items[id];
        if (meta) extras.append(itemChip(meta, "bag"));
      });
      player.upgrades.forEach((id) => {
        const meta = view.catalog.upgrades[id];
        if (meta) extras.append(itemChip(meta, "bag"));
      });
      if (player.friends.length) {
        const names = player.friends.map((id) => nameOf(view.catalog.villagers[id])).join("、");
        extras.append(withTip(el("span", "sv-chip", "🤝 " + names), say("朋友：", "Friends: ") + names));
      }
      if (player.spouse) extras.append(el("span", "sv-chip", "💍 " + nameOf(view.catalog.villagers[player.spouse])));
      if (extras.childElementCount) card.append(extras);
      const stats = player.stats || {};
      card.append(el("p", "sv-player-stats", fill(say("行动 {a} · 赚取金币 {g} · 钓鱼 {f} · 收获作物 {c} · 捐赠 {d}", "Actions {a} · gold earned {g} · fish {f} · crops {c} · donations {d}"), { a: stats.actions || 0, g: stats.gold_earned || 0, f: stats.fish_caught || 0, c: stats.crops_harvested || 0, d: stats.donations || 0 })));
      wrap.append(card);
    });
    return wrap;
  }
  function logText(entry) {
    const who = entry.player ? playerName(entry.player) : "";
    const loc = (id) => (id && view.catalog.locations[id] ? nameOf(view.catalog.locations[id]) : id);
    const res = (id) => (id ? resMeta(id).icon + nameOf(resMeta(id)) : "");
    switch (entry.kind) {
      case "setup": return say("开局：遗愿已抽好。", "Setup: goals drawn.");
      case "role": return fill(say("{p} 选择了 {prof} 和 {tool}。", "{p} chose {prof} with {tool}."), { p: who, prof: nameOf(view.catalog.professions[entry.profession]), tool: nameOf(view.catalog.tools[entry.tool]) });
      case "round_start": return fill(say("第 {r} 轮开始。", "Round {r} starts."), { r: entry.round });
      case "season_card": return fill(say("季节卡：{icons}", "Season card: {icons}"), { icons: (entry.icons || []).map((icon) => cardIconInfo(icon).icon + nameOf(cardIconInfo(icon))).join(" ") });
      case "season_icon": return fill(say("季节图标：{icon}", "Season icon: {icon}"), { icon: cardIconInfo(entry.icon).icon + nameOf(cardIconInfo(entry.icon)) });
      case "start_player": return fill(say("起始玩家变为 {p}。", "Start player is now {p}."), { p: who });
      case "joja_placed": return fill(say("Joja 板块放到 {loc}：{tile}。", "Joja tile placed at {loc}: {tile}."), { loc: loc(view.catalog.joja[entry.tile]?.location), tile: nameOf(view.catalog.joja[entry.tile]) });
      case "joja_removed": return fill(say("Joja 板块被移除：{tile}。", "Joja tile removed: {tile}."), { tile: nameOf(view.catalog.joja[entry.tile]) });
      case "season_start": return fill(say("{season} 到了。", "{season} begins."), { season: nameOf(seasonInfo(entry.season)) });
      case "season_end": return fill(say("{season} 结束。", "{season} ends."), { season: entry.season });
      case "final_round": return say("最后一轮。", "Final round.");
      case "turn": return fill(say("轮到 {p}。", "{p}'s turn."), { p: who });
      case "end_turn": return fill(say("{p} 结束回合。", "{p} ends the turn."), { p: who });
      case "place": return fill(say("{p} 来到 {loc}。", "{p} arrives at {loc}."), { p: who, loc: loc(entry.location) });
      case "move": return fill(say("{p} 从 {a} 移动到 {b}。", "{p} moves from {a} to {b}."), { p: who, a: loc(entry.from), b: loc(entry.to) });
      case "forage": return fill(say("{p} 捡到 {res}。", "{p} picks up {res}."), { p: who, res: res(entry.res) });
      case "harvest": return fill(say("{p} 收获了 {items}。", "{p} harvested {items}."), { p: who, items: (entry.items || []).map(res).join(" ") });
      case "fish": return fill(say("{p} 在 {water} 钓鱼：{caught}", "{p} fishes at the {water}: {caught}"), { p: who, water: entry.water, caught: (entry.caught || []).length ? (entry.caught || []).map(res).join(" ") : say("没钓到", "nothing") });
      case "mine_roll": return fill(say("{p} 在矿井掷出 {dice}。", "{p} rolls {dice} in the mine."), { p: who, dice: (entry.dice || []).map((face) => view.catalog.face_icons[face] || face).join(" ") });
      case "mine_reward": return fill(say("{p} 在第 {l} 层拿到 {reward}。", "{p} takes {reward} on level {l}."), { p: who, l: entry.level, reward: nameOf(view.catalog.mine_rewards[entry.reward]) });
      case "villager": return fill(say("{p} 遇到了 {v}。", "{p} meets {v}."), { p: who, v: nameOf(view.catalog.villagers[entry.villager]) });
      case "friend": return fill(say("{p} 和 {v} 成为朋友，+{h} ❤️。", "{p} befriends {v} for +{h} ❤️."), { p: who, v: nameOf(view.catalog.villagers[entry.villager]), h: entry.hearts });
      case "friend_declined": return fill(say("{p} 没有送礼。", "{p} gives no gift."), { p: who });
      case "museum": return fill(say("{p} 向博物馆捐了 {n} 件。", "{p} donates {n} item(s) to the museum."), { p: who, n: entry.count });
      case "plant": return fill(say("{p} 种下 {crops}。", "{p} plants {crops}."), { p: who, crops: (entry.crops || []).map(res).join(" ") });
      case "sell": return fill(say("{p} 卖出 {n} 件资源，+{g} 💰。", "{p} sells {n} resource(s) for +{g} 💰."), { p: who, n: entry.count, g: entry.gold });
      case "bundle_reveal": return fill(say("{p} 翻开了 {room}。", "{p} reveals the {room}."), { p: who, room: nameOf(view.catalog.rooms[entry.room]) });
      case "bundle_replace": return fill(say("{p} 替换了 {room} 的包裹。", "{p} replaces the bundle in the {room}."), { p: who, room: nameOf(view.catalog.rooms[entry.room]) });
      case "bundle_donate": return fill(say("{p} 向 {room} 捐了 {n} 件。", "{p} donates {n} item(s) to the {room}."), { p: who, room: nameOf(view.catalog.rooms[entry.room]), n: entry.count });
      case "bundle_done": return fill(say("{room} 修好了。", "The {room} is restored."), { room: nameOf(view.catalog.rooms[entry.room]) });
      case "building": return fill(say("{p} 建成了 {b}。", "{p} builds the {b}."), { p: who, b: nameOf(view.catalog.buildings[entry.building]) });
      case "buy_animal": return fill(say("{p} 买了 {a}。", "{p} buys a {a}."), { p: who, a: nameOf(view.catalog.animals[entry.animal]) });
      case "animals": return fill(say("{p} 采集到 {items}。", "{p} collects {items}."), { p: who, items: (entry.gained || []).length ? (entry.gained || []).map(res).join(" ") : say("没有产品", "no products") });
      case "geode": return fill(say("{p} 打开了晶球。", "{p} opens geodes."), { p: who });
      case "discard": return fill(say("{p} 丢弃了 {n} 件资源。", "{p} discards {n} resource(s)."), { p: who, n: entry.count });
      case "quality": return fill(say("{res} 变成优质。", "{res} becomes quality."), { res: res(entry.res) });
      case "crow": return fill(say("乌鸦吃掉了 {res}。", "The crow eats {res}."), { res: res(entry.res) });
      case "upgrade": return fill(say("{p} 选择了升级 {c}。", "{p} takes the upgrade {c}."), { p: who, c: nameOf(view.catalog.upgrades[entry.card]) });
      case "pet": return fill(say("{p} 安抚了 {a}。", "{p} pets the {a}."), { p: who, a: nameOf(view.catalog.animals[entry.animal]) });
      case "tool_upgrade": return fill(say("{p} 的工具升到 {l} 级。", "{p}'s tool reaches level {l}."), { p: who, l: entry.level });
      case "event": return fill(say("事件：{c}。", "Event: {c}."), { c: entry.card });
      case "mine_event": return fill(say("矿井事件：{c}。", "Mine event: {c}."), { c: entry.card });
      case "effect": return fill(say("{p} 得到 {e}。", "{p} gains {e}."), { p: who, e: effectText(entry.effect) });
      case "gift_friend": return fill(say("{p} 收到 {v} 的回礼。", "{p} receives {v}'s gift."), { p: who, v: nameOf(view.catalog.villagers[entry.villager]) });
      case "round_end": return fill(say("第 {r} 轮结束。", "Round {r} ends."), { r: entry.round });
      case "game_over": return fill(say("游戏结束：{win}。", "Game over: {win}."), { win: entry.win ? say("胜利", "victory") : say("失败", "defeat") });
      default: return entry.kind || "";
    }
  }
  function renderLog() {
    const box = byId("Log");
    if (!box) return;
    box.replaceChildren();
    const entries = (view.log || []).slice(-40).reverse();
    text("LogCount", "(" + (view.log || []).length + ")");
    entries.forEach((entry) => {
      const item = el("li", "sv-log-item" + (entry.player && entry.player === view.you ? " is-mine" : ""));
      item.textContent = logText(entry);
      box.append(item);
    });
  }
  function renderFinal() {
    const box = byId("Final");
    if (!box) return;
    const show = Boolean(view && view.game_over);
    const wasHidden = box.classList.contains("hidden");
    box.classList.toggle("hidden", !show);
    box.replaceChildren();
    if (!show) return;
    const summary = view.summary || {};
    const win = Boolean(summary.win);
    const banner = el("div", "sv-final-banner " + (win ? "is-win" : "is-loss"));
    banner.append(el("strong", null, win ? say("胜利！山谷复苏了", "Victory! The valley thrives") : say("时间到了，山谷还没恢复", "Time ran out before the valley recovered")));
    banner.append(el("p", null, win ? say("全部目标都完成了。", "Every objective was completed.") : say("季节牌用完了，目标没有全部完成。", "The season deck ran out before every objective was completed.")));
    box.append(banner);

    const goals = el("div", "sv-final-block");
    goals.append(el("h3", "sv-h3", say("爷爷遗愿", "Grandpa's Goals")));
    const goalList = el("div", "sv-final-list");
    (summary.goals || view.goals || []).forEach((goal) => {
      const meta = view.catalog.goals[goal.id];
      const row = el("div", "sv-final-row" + (goal.done ? " is-done" : ""));
      row.append(el("span", null, meta.icon + " " + nameOf(meta)), el("span", null, goal.current + " / " + goal.target + (goal.done ? " ✓" : " ✗")));
      goalList.append(row);
    });
    goals.append(goalList);
    box.append(goals);

    const bundles = el("div", "sv-final-block");
    bundles.append(el("h3", "sv-h3", say("社区中心", "Community Center")));
    const bundleList = el("div", "sv-final-list");
    (summary.bundles || view.bundles || []).forEach((bundle) => {
      const room = view.catalog.rooms[bundle.room];
      const row = el("div", "sv-final-row" + (bundle.done ? " is-done" : ""));
      const detail = bundle.done ? say("完成", "completed") : bundle.revealed ? nameOf(bundle.card) : say("未翻面", "not revealed");
      row.append(el("span", null, room.icon + " " + nameOf(room)), el("span", null, detail + (bundle.done ? " ✓" : " ✗")));
      bundleList.append(row);
    });
    bundles.append(bundleList);
    box.append(bundles);

    const shared = el("div", "sv-final-block");
    shared.append(el("h3", "sv-h3", say("山谷", "The valley")));
    shared.append(el("p", "sv-note", fill(say("金币(💰) {g} · 爱心(❤️) {h} · 矿井(⛏️) 第 {m}/{b} 层 · 博物馆 {d} 件 · 动物 {a} 只 · Joja {j} 块", "Gold(💰) {g} · hearts(❤️) {h} · mine(⛏️) level {m}/{b} · museum {d} · animals {a} · Joja {j}"), { g: view.shared.gold, h: view.shared.hearts, m: view.mine.level, b: view.mine.bottom, d: view.museum.donated, a: (view.animals || []).length, j: (view.joja || []).length })));
    box.append(shared);

    const players = el("div", "sv-final-block");
    players.append(el("h3", "sv-h3", say("玩家统计", "Player stats")));
    const playerGrid = el("div", "sv-final-players");
    (summary.players || []).forEach((row) => {
      const player = playerRow(row.player_id);
      const card = el("div", "sv-final-player");
      card.append(el("strong", null, row.name));
      const role = player?.profession ? nameOf(view.catalog.professions[player.profession]) : "—";
      const tool = player?.tool ? nameOf(view.catalog.tools[player.tool]) + " " + (player.tool_level || 0) : "—";
      card.append(el("p", "sv-note", role + " · " + tool));
      const stats = row.stats || {};
      const list = el("div", "sv-final-list");
      [[say("行动", "Actions"), stats.actions || 0], [say("赚取金币", "Gold earned"), stats.gold_earned || 0], [say("钓鱼", "Fish caught"), stats.fish_caught || 0], [say("收获作物", "Crops harvested"), stats.crops_harvested || 0], [say("博物馆捐赠", "Donations"), stats.donations || 0], [say("朋友", "Friends"), row.friends || 0]].forEach((pair) => {
        const line = el("div", "sv-final-row");
        line.append(el("span", null, pair[0]), el("span", null, String(pair[1])));
        list.append(line);
      });
      card.append(list);
      const extras = el("div", "sv-chip-row");
      (row.items || []).forEach((id) => {
        const meta = view.catalog.items[id] || view.catalog.epic_items[id];
        if (meta) extras.append(itemChip(meta, "bag"));
      });
      (row.upgrades || []).forEach((id) => {
        const meta = view.catalog.upgrades[id];
        if (meta) extras.append(itemChip(meta, "bag"));
      });
      if (extras.childElementCount) card.append(extras);
      playerGrid.append(card);
    });
    players.append(playerGrid);
    box.append(players);

    const actions = el("div", "sv-final-actions");
    const humans = (view.players || []).filter((player) => !player.is_bot);
    const ready = (view.ready || []).filter((pid) => !playerRow(pid)?.is_bot).length;
    actions.append(el("span", "sv-ready", fill(say("已确认 {r}/{h}", "{r}/{h} confirmed"), { r: ready, h: humans.length })));
    const legal = view.legal_actions || [];
    if (legal.includes("confirm_end")) {
      const confirm = button("Confirm", "sv-btn sv-btn-primary", () => can("confirm_end") && send({ type: "confirm_end" }), "confirm_end");
      confirm.disabled = !can("confirm_end");
      actions.append(confirm);
    }
    if (legal.includes("play_again")) {
      const again = button("Play Again", "sv-btn sv-btn-primary", () => can("play_again") && send({ type: "play_again" }), "play_again");
      again.disabled = !can("play_again");
      actions.append(again);
    }
    box.append(actions);
    if (wasHidden && typeof box.scrollIntoView === "function") box.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function renderMain() {
    const box = byId("TabBody");
    if (!box) return;
    box.replaceChildren();
    if (view.phase === "setup") {
      box.append(renderSetup());
      return;
    }
    if (activeTab === "bundles") box.append(renderBundles());
    else if (activeTab === "yard") box.append(renderYard());
    else if (activeTab === "players") box.append(renderPlayers());
    else box.append(renderValley());
  }
  function render() {
    if (!view) {
      text("Status", say("等待开始", "Waiting to start"));
      text("Prompt", say("等待开始。", "Waiting to start."));
      return;
    }
    renderLabels();
    renderStatus();
    renderActions();
    renderGoals();
    renderBag();
    renderSeasonCard();
    renderTabs();
    renderMain();
    renderFinal();
    renderLog();
    text("Prompt", promptText());
    refreshExplain();
    syncModal();
    panel.classList.toggle("is-your-turn", awaitingMe());
    document.getElementById("roomControlsPanel")?.classList.toggle("stardew-valley-turn", awaitingMe() && connected());
  }

  /* ---------------- modals ---------------- */
  function requiredPrompt() {
    if (!view || view.game_over) return null;
    const overflow = (view.overflow || {})[view.you] || [];
    if (overflow.length) return { kind: "overflow", stamp: "overflow:" + view.round + ":" + overflow.join(",") };
    const pending = view.pending;
    if (pending && pending.player === view.you) return { kind: "resolve_" + pending.kind, stamp: JSON.stringify(pending) };
    return null;
  }
  function initialSelection(kind) {
    if (kind === "resolve_quality" || kind === "resolve_crow") return { slot: null };
    if (kind === "resolve_upgrade") return { card: null };
    if (kind === "resolve_mine") return { option: null };
    if (kind === "resolve_friend") return { giftIndex: null, decline: false, marry: false };
    if (kind === "overflow") {
      const player = me();
      const capacity = player?.capacity || 6;
      const keep = [];
      (player?.inventory || []).forEach((entry, index) => { if (keep.length < capacity) keep.push(index); });
      return { keep };
    }
    return {};
  }
  function modalStillValid() {
    if (!view || !modalState) return false;
    if (modalState.kind === "ship") return can("ship");
    if (modalState.kind === "gift_friend") return can("gift_friend");
    if (modalState.kind === "end_pet" || modalState.kind === "end_joja") return can("end_effect");
    if (modalState.kind === "move") return can("move");
    return can("act");
  }
  function syncModal() {
    const prompt = requiredPrompt();
    if (prompt) {
      if (!modalState || !modalState.required || modalState.kind !== prompt.kind || modalState.stamp !== prompt.stamp) {
        openModal(prompt.kind, initialSelection(prompt.kind), true, prompt.stamp);
      }
    } else if (modalState && (modalState.required || !modalStillValid())) {
      closeModal();
    }
  }
  function openModal(kind, sel, required, stamp) {
    modalState = { kind, sel: sel || {}, required: Boolean(required), stamp: stamp || null };
    renderModal();
  }
  function closeModal() {
    modalState = null;
    const dialog = byId("Dialog");
    if (!dialog) return;
    if (dialog.open && typeof dialog.close === "function") dialog.close();
    dialog.querySelector(":scope > .sv-dialog-inner")?.remove();
  }
  function pickChip(label, selected, enabled, onClick, title) {
    const node = button(label, "sv-pick" + (selected ? " is-on" : ""), onClick);
    node.disabled = !enabled;
    node.setAttribute("aria-pressed", String(Boolean(selected)));
    if (title) node.title = title;
    return node;
  }
  function stepper(value, min, max, onChange) {
    const box = el("span", "sv-stepper");
    const minus = button("−", "sv-step", () => onChange(Math.max(min, value - 1)));
    minus.disabled = value <= min;
    minus.setAttribute("aria-label", "Less");
    const plus = button("+", "sv-step", () => onChange(Math.min(max, value + 1)));
    plus.disabled = value >= max;
    plus.setAttribute("aria-label", "More");
    box.append(minus, el("span", "sv-step-value", String(value)), plus);
    return box;
  }
  function saleValue(entry) {
    const meta = resMeta(entry);
    let value = Number(meta.value || 0) + (String(entry).endsWith("+") ? 2 : 0);
    const player = me();
    const upgrades = player?.upgrades || [];
    const items = player?.items || [];
    const built = view.buildings?.built || [];
    if (meta.cat === "crop" && upgrades.includes("harvest_moon")) value += 1;
    if (meta.cat === "fish" && upgrades.includes("fish_monger")) value += 1;
    if (meta.cat === "animal" && built.includes("silo")) value += 1;
    if ((meta.cat === "crop" || meta.cat === "fish") && items.includes("ancient_fruit")) value += 2;
    return value;
  }
  function donateCounts(bundle, roomSel, extraEntry) {
    const remaining = {};
    (bundle.req || []).forEach((req) => { remaining[req.cat] = req.remaining; });
    const counts = {};
    const inventory = me()?.inventory || [];
    const entries = roomSel.items.map((index) => inventory[index]);
    if (extraEntry) entries.push(extraEntry);
    let ok = true;
    entries.forEach((entry) => {
      const cat = entryCats(entry).find((name) => (remaining[name] || 0) - (counts[name] || 0) > 0);
      if (!cat) { ok = false; return; }
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return ok;
  }
  function communitySpec(state) {
    const body = el("div", "sv-modal-stack");
    const count = view.players.length;
    const sel = state.sel.rooms;
    const inventory = me()?.inventory || [];
    const used = new Set();
    Object.keys(sel).forEach((room) => (sel[room].items || []).forEach((index) => used.add(index)));
    let heartCost = 0;
    let opsCount = 0;
    body.append(el("p", "sv-note", fill(say("翻面或替换一个房间要花 {n} 颗爱心(❤️)，现在有 {h} 颗。只能捐自己背包里的东西。", "Revealing or replacing a room costs {n} heart(s)(❤️) and you have {h}. You can only donate from your own backpack."), { n: count, h: view.shared.hearts })));
    (view.bundles || []).forEach((bundle) => {
      const roomSel = sel[bundle.room] || { reveal: false, replace: false, items: [], gold: 0 };
      sel[bundle.room] = roomSel;
      const room = view.catalog.rooms[bundle.room];
      const card = el("div", "sv-room");
      const head = el("div", "sv-room-head");
      head.append(el("span", "sv-room-icon", room.icon), el("strong", null, nameOf(room)));
      card.append(head);
      if (bundle.done) {
        card.append(el("p", "sv-done", "✓ " + say("已完成", "Completed")));
      } else if (!bundle.revealed) {
        card.append(pickChip("✨ " + fill(say("翻面 (-{n} ❤️)", "Reveal (-{n} ❤️)"), { n: count }), roomSel.reveal, true, () => {
          roomSel.reveal = !roomSel.reveal;
          renderModal();
        }));
        if (roomSel.reveal) { heartCost += count; opsCount += 1; }
      } else {
        card.append(el("div", "sv-room-card", nameOf(bundle.card)));
        card.append(reqChips(bundle));
        if (bundle.alternatives > 0) {
          card.append(pickChip("🔄 " + fill(say("换成另一张 (-{n} ❤️)", "Swap for another card (-{n} ❤️)"), { n: count }), roomSel.replace, true, () => {
            roomSel.replace = !roomSel.replace;
            roomSel.items = [];
            roomSel.gold = 0;
            renderModal();
          }));
          if (roomSel.replace) { heartCost += count; opsCount += 1; }
        }
        if (!roomSel.replace) {
          const picks = el("div", "sv-pick-list");
          inventory.forEach((entry, index) => {
            const selected = roomSel.items.includes(index);
            if (!selected && used.has(index)) return;
            if (!selected && !donateCounts(bundle, roomSel, entry)) return;
            const meta = resMeta(entry);
            picks.append(pickChip(meta.icon + " " + nameOf(meta) + (String(entry).endsWith("+") ? " ✨" : ""), selected, true, () => {
              roomSel.items = selected ? roomSel.items.filter((item) => item !== index) : roomSel.items.concat(index);
              renderModal();
            }));
          });
          if (picks.childElementCount) {
            card.append(el("div", "sv-pick-label", say("点选要捐的资源", "Tap resources to donate")));
            card.append(picks);
          }
          const goldReq = (bundle.req || []).find((req) => req.cat === "gold" && req.remaining > 0);
          if (goldReq) {
            const row = el("div", "sv-step-row");
            row.append(el("span", null, "💰 " + fill(say("捐金币（还差 {n}）", "Donate gold ({n} still needed)"), { n: goldReq.remaining })));
            row.append(stepper(roomSel.gold, 0, Math.min(goldReq.remaining, view.shared.gold), (value) => {
              roomSel.gold = value;
              renderModal();
            }));
            card.append(row);
          }
          if (roomSel.items.length || roomSel.gold) opsCount += 1;
        }
      }
      body.append(card);
    });
    const heartsOk = heartCost <= view.shared.hearts;
    return {
      title: "🏛️ " + say("社区中心", "Community Center"),
      body,
      confirmEnabled: opsCount > 0 && heartsOk,
      note: heartsOk ? null : say("爱心不够完成这些操作。", "You do not have enough hearts for these operations."),
      onConfirm: () => {
        const ops = [];
        Object.keys(sel).forEach((room) => {
          const roomSel = sel[room];
          if (roomSel.reveal) ops.push({ op: "reveal", room });
          if (roomSel.replace) ops.push({ op: "replace", room });
          if (!roomSel.replace && (roomSel.items.length || roomSel.gold)) {
            ops.push({ op: "donate", room, items: roomSel.items.map((index) => inventory[index]), gold: roomSel.gold });
          }
        });
        send({ type: "act", location: "town", act: "community", ops });
      }
    };
  }
  function shopSpec(state) {
    const body = el("div", "sv-modal-stack");
    const inventory = me()?.inventory || [];
    const sel = state.sel;
    const options = seedOptions();
    body.append(el("h4", "sv-h4", say("买种子（每份 1 💰，买下立刻种下）", "Buy seeds (1 💰 each, planted at once)")));
    const seedList = el("div", "sv-pick-list");
    if (!options.length) seedList.append(el("span", "sv-empty", say("这个季节没有种子卖。", "No seeds are sold this season.")));
    options.forEach((crop) => {
      const meta = resMeta(crop);
      const slot = Number(meta.field) - 1;
      const occupied = view.field[slot] != null;
      const selected = sel.buy.includes(crop);
      const clash = sel.buy.some((other) => Number(resMeta(other).field) - 1 === slot);
      const enabled = selected || (!occupied && !clash);
      seedList.append(pickChip(meta.icon + " " + nameOf(meta) + " · " + say("田格 ", "slot ") + (slot + 1), selected, enabled, () => {
        sel.buy = selected ? sel.buy.filter((id) => id !== crop) : sel.buy.concat(crop);
        renderModal();
      }, occupied ? say("这个田格已经有作物。", "That field slot is already planted.") : ""));
    });
    body.append(seedList);
    body.append(el("h4", "sv-h4", say("卖资源", "Sell resources")));
    const sellList = el("div", "sv-pick-list");
    let total = 0;
    if (!inventory.length) sellList.append(el("span", "sv-empty", say("背包是空的。", "Your backpack is empty.")));
    inventory.forEach((entry, index) => {
      const meta = resMeta(entry);
      const selected = sel.sell.includes(index);
      const value = saleValue(entry);
      if (selected) total += value;
      sellList.append(pickChip(meta.icon + " " + nameOf(meta) + " +" + value + "💰", selected, true, () => {
        sel.sell = selected ? sel.sell.filter((item) => item !== index) : sel.sell.concat(index);
        renderModal();
      }));
    });
    body.append(sellList);
    const free = (me()?.items || []).includes("seed_satchel") ? 1 : 0;
    const cost = Math.max(0, sel.buy.length - free);
    const goldOk = cost <= view.shared.gold;
    body.append(el("p", "sv-note", fill(say("买种子花 {c} 💰，卖资源得 {g} 💰。", "Seeds cost {c} 💰 and the sale pays {g} 💰."), { c: cost, g: total })));
    return {
      title: "🏪 " + say("皮埃尔杂货店", "Pierre's store"),
      body,
      confirmEnabled: (sel.buy.length > 0 || sel.sell.length > 0) && goldOk,
      note: goldOk ? null : say("金币不够买这些种子。", "You do not have enough gold for these seeds."),
      onConfirm: () => send({ type: "act", location: "town", act: "shop", buy: sel.buy, sell: sel.sell.map((index) => inventory[index]) })
    };
  }
  function museumSpec(state) {
    const body = el("div", "sv-modal-stack");
    const inventory = me()?.inventory || [];
    const sel = state.sel;
    const free = freeMuseumSlots();
    const list = el("div", "sv-pick-list");
    let found = 0;
    inventory.forEach((entry, index) => {
      const meta = resMeta(entry);
      if (!["artifact", "mineral"].includes(meta.cat)) return;
      found += 1;
      const selected = sel.items.includes(index);
      list.append(pickChip(meta.icon + " " + nameOf(meta), selected, selected || sel.items.length < free, () => {
        sel.items = selected ? sel.items.filter((item) => item !== index) : sel.items.concat(index);
        renderModal();
      }, sel.items.length >= free && !selected ? say("博物馆没有空位了。", "The museum has no free slot.") : ""));
    });
    if (!found) list.append(el("span", "sv-empty", say("背包里没有古物或矿物。", "No artifacts or minerals in your backpack.")));
    body.append(list);
    body.append(el("p", "sv-note", fill(say("博物馆还有 {n} 个空位。每捐 1 件得 1 颗爱心(❤️)。", "The museum has {n} free slot(s). Every donation gives 1 heart(❤️)."), { n: free })));
    return {
      title: "🏺 " + say("捐赠博物馆", "Donate to the museum"),
      body,
      confirmEnabled: sel.items.length > 0 && sel.items.length <= free,
      onConfirm: () => send({ type: "act", location: "forge", act: "museum", items: sel.items.map((index) => inventory[index]) })
    };
  }
  function buildingSpec(state) {
    const body = el("div", "sv-modal-stack");
    const sel = state.sel;
    const available = (view.buildings?.available || []).filter((id) => !(view.buildings?.built || []).includes(id));
    const list = el("div", "sv-option-grid");
    available.forEach((id) => {
      const meta = view.catalog.buildings[id];
      const option = button("", "sv-option" + (sel.building === id ? " is-on" : ""), () => { sel.building = id; renderModal(); });
      option.append(el("span", "sv-option-title", meta.icon + " " + nameOf(meta) + " · " + costText(meta.cost)), el("span", "sv-option-desc", lang() === "en" ? meta.effect_en : meta.effect_zh));
      list.append(option);
    });
    if (!available.length) list.append(el("span", "sv-empty", say("没有可建的建筑。", "Nothing left to build.")));
    body.append(list);
    const meta = sel.building ? view.catalog.buildings[sel.building] : null;
    const player = me();
    const inventory = player?.inventory || [];
    const enough = meta && (view.shared.gold >= (meta.cost.gold || 0))
      && inventory.filter((entry) => base(entry) === "wood").length >= (meta.cost.wood || 0)
      && inventory.filter((entry) => base(entry) === "stone").length >= (meta.cost.stone || 0);
    return {
      title: "🔨 " + say("建造", "Build"),
      body,
      confirmEnabled: Boolean(sel.building) && Boolean(enough),
      note: sel.building && !enough ? say("你背包里的木材、石材或共享金币不够。", "You lack the wood, stone or shared gold for this building.") : null,
      onConfirm: () => send({ type: "act", location: "mountain", act: "building", building: sel.building })
    };
  }
  function animalsSpec(state) {
    const body = el("div", "sv-modal-stack");
    const sel = state.sel;
    const built = view.buildings?.built || [];
    const list = el("div", "sv-option-grid");
    let total = 0;
    Object.keys(view.catalog.animals || {}).forEach((id) => {
      const meta = view.catalog.animals[id];
      const selected = sel.animals.includes(id);
      if (selected) total += meta.cost;
      const ready = built.includes(meta.building);
      const building = view.catalog.buildings[meta.building];
      const option = button("", "sv-option" + (selected ? " is-on" : ""), () => {
        sel.animals = selected ? sel.animals.filter((item) => item !== id) : sel.animals.concat(id);
        renderModal();
      });
      option.disabled = !ready;
      option.append(el("span", "sv-option-title", meta.icon + " " + nameOf(meta) + " · " + meta.cost + "💰"), el("span", "sv-option-desc", ready ? say("产品：", "Product: ") + nameOf(resMeta(meta.product)) : fill(say("需要先建 {b}", "Needs the {b} first"), { b: nameOf(building) })));
      list.append(option);
    });
    body.append(list);
    const goldOk = total <= view.shared.gold;
    body.append(el("p", "sv-note", fill(say("合计 {n} 💰，共享金币有 {g} 💰。", "Total {n} 💰 and the team has {g} 💰."), { n: total, g: view.shared.gold })));
    return {
      title: "🐔 " + say("购买动物", "Buy animals"),
      body,
      confirmEnabled: sel.animals.length > 0 && goldOk,
      note: goldOk ? null : say("共享金币不够。", "The team does not have enough gold."),
      onConfirm: () => send({ type: "act", location: "ranch", act: "buy_animals", animals: sel.animals })
    };
  }
  function fishSpec(state) {
    const sel = state.sel;
    const body = el("div", "sv-modal-stack");
    const bugs = countEntry("bug_meat");
    const water = sel.act === "fish_lake" ? say("湖", "lake") : sel.act === "fish_river" ? say("河", "river") : say("海", "ocean");
    body.append(el("p", "sv-note", fill(say("在{water}钓鱼会掷骰，每个对应水域的骰面钓走鱼道上最值钱的一条{water}鱼。", "Fishing at the {water} rolls dice. Each matching face catches the most valuable {water} fish on the track."), { water })));
    if (bugs > 0) {
      const row = el("div", "sv-step-row");
      row.append(el("span", null, "🐛 " + fill(say("用虫肉当饵（你有 {n} 个）", "Use bug meat as bait (you have {n})"), { n: bugs })));
      row.append(stepper(sel.bug, 0, Math.min(3, bugs), (value) => { sel.bug = value; renderModal(); }));
      body.append(row);
      body.append(el("p", "sv-note", say("每个虫肉可以直接钓走一条甲壳类(🦀)。", "Each bug meat catches one crab(🦀) directly.")));
    }
    return {
      title: "🎣 " + nameOf(view.catalog.actions[sel.act]),
      body,
      confirmEnabled: true,
      onConfirm: () => send({ type: "act", location: sel.location, act: sel.act, bug: sel.bug })
    };
  }
  function moveSpec(state) {
    const sel = state.sel;
    const body = el("div", "sv-modal-stack");
    const from = me()?.location;
    const dest = view.catalog.locations[sel.to];
    const limit = view.turn?.forage_limit || 1;
    body.append(el("p", "sv-note", fill(say("移动到 {dest} 不花行动。路上最多捡 {n} 个版块。", "Moving to {dest} costs no action. Pick up to {n} tile(s) on the way."), { dest: nameOf(dest), n: limit })));
    const spots = edgeSpots(from, sel.to);
    const list = el("div", "sv-pick-list");
    let available = 0;
    spots.forEach((spot) => {
      if (spot.taken) return;
      available += 1;
      const selected = sel.forage.includes(spot.id);
      const label = spot.kind === "tree" ? "🪵 " + say("树", "tree") : "🌿 " + say("采集版块", "forage tile");
      list.append(pickChip(label, selected, selected || sel.forage.length < limit, () => {
        sel.forage = selected ? sel.forage.filter((id) => id !== spot.id) : sel.forage.concat(spot.id);
        renderModal();
      }, sel.forage.length >= limit && !selected ? say("已经选满了。", "You already picked the maximum.") : ""));
    });
    if (!available) list.append(el("span", "sv-empty", say("这条路上没有可捡的版块。", "Nothing left to pick up on this path.")));
    body.append(list);
    return {
      title: "🚶 " + fill(say("移动到 {dest}", "Move to {dest}"), { dest: nameOf(dest) }),
      body,
      confirmEnabled: true,
      onConfirm: () => send({ type: "move", to: sel.to, forage: sel.forage })
    };
  }
  function shipSpec(state) {
    const sel = state.sel;
    const inventory = me()?.inventory || [];
    const body = el("div", "sv-modal-stack");
    const list = el("div", "sv-pick-list");
    let total = 0;
    if (!inventory.length) list.append(el("span", "sv-empty", say("背包是空的。", "Your backpack is empty.")));
    inventory.forEach((entry, index) => {
      const meta = resMeta(entry);
      const selected = sel.items.includes(index);
      const value = saleValue(entry);
      if (selected) total += value;
      list.append(pickChip(meta.icon + " " + nameOf(meta) + " +" + value + "💰", selected, true, () => {
        sel.items = selected ? sel.items.filter((item) => item !== index) : sel.items.concat(index);
        renderModal();
      }));
    });
    body.append(list);
    body.append(el("p", "sv-note", fill(say("出货一共得到 {g} 💰。每回合只能出货一次。", "Shipping pays {g} 💰 in total. You may ship only once per turn."), { g: total })));
    return {
      title: "📦 " + say("出货箱", "Shipping bin"),
      body,
      confirmEnabled: sel.items.length > 0,
      onConfirm: () => send({ type: "ship", items: sel.items.map((index) => inventory[index]) })
    };
  }
  function giftFriendSpec(state) {
    const sel = state.sel;
    const body = el("div", "sv-modal-stack");
    const friends = me()?.friends || [];
    const list = el("div", "sv-option-grid");
    friends.forEach((id) => {
      const villager = view.catalog.villagers[id];
      const option = button("", "sv-option" + (sel.friend === id ? " is-on" : ""), () => { sel.friend = id; renderModal(); });
      option.append(el("span", "sv-option-title", "🤝 " + nameOf(villager)), el("span", "sv-option-desc", effectText(villager.gift)));
      list.append(option);
    });
    if (!friends.length) list.append(el("span", "sv-empty", say("你还没有朋友。", "You have no friends yet.")));
    body.append(list);
    return {
      title: "🎁 " + say("朋友礼物", "Friend gift"),
      body,
      confirmEnabled: Boolean(sel.friend),
      onConfirm: () => send({ type: "gift_friend", friend: sel.friend })
    };
  }
  function endPetSpec(state) {
    const sel = state.sel;
    const body = el("div", "sv-modal-stack");
    const pets = view.turn?.end_effects?.pet || [];
    const list = el("div", "sv-pick-list");
    pets.forEach((index) => {
      const animal = view.animals[index];
      const meta = view.catalog.animals[animal.id];
      list.append(pickChip(meta.icon + " " + nameOf(meta), sel.animal === index, true, () => { sel.animal = index; renderModal(); }));
    });
    body.append(list);
    body.append(el("p", "sv-note", say("花 1 颗爱心(❤️)让一只动物变开心，它之后给出优质产品。", "Spend 1 heart(❤️) to make one animal happy so it gives quality products.")));
    return {
      title: "🐾 " + say("安抚动物", "Pet an animal"),
      body,
      confirmEnabled: sel.animal != null,
      onConfirm: () => send({ type: "end_effect", kind: "pet", animal: sel.animal })
    };
  }
  function endJojaSpec(state) {
    const sel = state.sel;
    const body = el("div", "sv-modal-stack");
    const tiles = view.turn?.end_effects?.remove_joja || [];
    const list = el("div", "sv-pick-list");
    tiles.forEach((id) => {
      const tile = view.catalog.joja[id];
      list.append(pickChip(view.catalog.locations[tile.location].icon + " " + nameOf(tile), sel.tile === id, true, () => { sel.tile = id; renderModal(); }));
    });
    body.append(list);
    const pay = el("div", "sv-pick-list");
    if (view.shared.hearts >= 1) pay.append(pickChip("❤️ " + say("花 1 颗爱心", "Pay 1 heart"), sel.pay === "heart", true, () => { sel.pay = "heart"; renderModal(); }));
    if (view.shared.gold >= 5) pay.append(pickChip("💰 " + say("花 5 金币", "Pay 5 gold"), sel.pay === "gold", true, () => { sel.pay = "gold"; renderModal(); }));
    body.append(pay);
    return {
      title: "🚫 " + say("移除 Joja 板块", "Remove a Joja tile"),
      body,
      confirmEnabled: Boolean(sel.tile) && Boolean(sel.pay),
      onConfirm: () => send({ type: "end_effect", kind: "remove_joja", tile: sel.tile, pay: sel.pay })
    };
  }
  function resolveCropSpec(state, kind) {
    const sel = state.sel;
    const pending = view.pending || { slots: [] };
    const body = el("div", "sv-modal-stack");
    const list = el("div", "sv-pick-list");
    pending.slots.forEach((slot) => {
      const crop = view.field[slot];
      const meta = resMeta(crop.res);
      list.append(pickChip(meta.icon + " " + nameOf(meta) + " · " + say("田格 ", "slot ") + (slot + 1), sel.slot === slot, true, () => { sel.slot = slot; renderModal(); }));
    });
    body.append(list);
    body.append(el("p", "sv-note", kind === "quality" ? say("选一株作物翻成优质，售价更高。", "Flip one crop to quality so it sells for more.") : say("乌鸦会吃掉你选的那株作物。", "The crow eats the crop you choose.")));
    return {
      title: kind === "quality" ? "✨ " + say("优质作物", "Quality crop") : "🐦 " + say("乌鸦", "Crow"),
      body,
      confirmEnabled: sel.slot != null,
      onConfirm: () => send({ type: "resolve", kind, slot: sel.slot })
    };
  }
  function resolveUpgradeSpec(state) {
    const sel = state.sel;
    const pending = view.pending || { cards: [] };
    const body = el("div", "sv-modal-stack");
    const list = el("div", "sv-option-grid");
    pending.cards.forEach((id) => {
      const meta = view.catalog.upgrades[id];
      const option = button("", "sv-option" + (sel.card === id ? " is-on" : ""), () => { sel.card = id; renderModal(); });
      option.append(el("span", "sv-option-title", meta.icon + " " + nameOf(meta)), el("span", "sv-option-desc", lang() === "en" ? meta.desc_en : meta.desc_zh));
      list.append(option);
    });
    body.append(list);
    return {
      title: "🌟 " + say("职业升级", "Profession upgrade"),
      body,
      confirmEnabled: Boolean(sel.card),
      onConfirm: () => send({ type: "resolve", kind: "upgrade", card: sel.card })
    };
  }
  function resolveMineSpec(state) {
    const sel = state.sel;
    const pending = view.pending || { options: [], dice: [] };
    const body = el("div", "sv-modal-stack");
    const dice = (pending.dice || []).map((face) => view.catalog.face_icons[face] || face).join(" ");
    body.append(el("p", "sv-note", fill(say("掷出 {dice}。点亮的格子是行列交叉点，点一个再按 Confirm。", "You rolled {dice}. The highlighted cells are the crossings of those faces. Pick one and press Confirm."), { dice })));
    body.append(mineGridNode(pending.options || [], sel.option, (index) => { sel.option = index; renderModal(); }));
    return {
      title: "⛏️ " + fill(say("矿井 第 {l} 层", "Mine level {l}"), { l: view.mine.level }),
      body,
      confirmEnabled: sel.option != null,
      onConfirm: () => send({ type: "resolve", kind: "mine", option: sel.option })
    };
  }
  function resolveFriendSpec(state) {
    const sel = state.sel;
    const pending = view.pending || { giftable: [], loved: [], villager: null, marry_ok: false };
    const villager = view.catalog.villagers[pending.villager] || {};
    const body = el("div", "sv-modal-stack");
    body.append(el("p", "sv-note", fill(say("喜欢 {loves}，不喜欢 {hates}，生日在{season}。", "Loves {loves}, hates {hates}, birthday in {season}."), { loves: nameOf(catInfo(villager.loves)), hates: nameOf(catInfo(villager.hates)), season: nameOf(seasonInfo(villager.birthday)) })));
    body.append(el("p", "sv-note", say("送普通礼物得 1 颗爱心(❤️)，送喜欢的类别得 2 颗，生日在本季再加 1 颗。", "A normal gift gives 1 heart(❤️), a loved category gives 2, and a birthday in this season adds 1.")));
    const list = el("div", "sv-pick-list");
    (pending.giftable || []).forEach((entry, index) => {
      const meta = resMeta(entry);
      const loved = (pending.loved || []).includes(entry);
      list.append(pickChip(meta.icon + " " + nameOf(meta) + (loved ? " 💚" : ""), sel.giftIndex === index && !sel.decline, true, () => {
        sel.giftIndex = index;
        sel.decline = false;
        renderModal();
      }));
    });
    if (!(pending.giftable || []).length) list.append(el("span", "sv-empty", say("背包里没有能送的礼物。", "You carry nothing this villager would accept.")));
    list.append(pickChip("✋ " + say("不送礼", "No gift"), sel.decline, true, () => {
      sel.decline = !sel.decline;
      sel.giftIndex = null;
      renderModal();
    }));
    body.append(list);
    if (pending.marry_ok) {
      const row = el("label", "sv-check-row");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = Boolean(sel.marry);
      box.addEventListener("change", () => { sel.marry = box.checked; });
      row.append(box, el("span", null, "💍 " + say("向这位朋友求婚（每回合 +1 行动）", "Propose marriage (+1 action every turn)")));
      body.append(row);
    }
    return {
      title: "🤝 " + nameOf(villager),
      body,
      confirmEnabled: sel.decline || sel.giftIndex != null,
      onConfirm: () => {
        const gift = sel.decline || sel.giftIndex == null ? null : pending.giftable[sel.giftIndex];
        const action = { type: "resolve", kind: "friend", gift };
        if (sel.marry && pending.marry_ok) action.marry = true;
        send(action);
      }
    };
  }
  function overflowSpec(state) {
    const sel = state.sel;
    const player = me();
    const combined = (player?.inventory || []).concat((view.overflow || {})[view.you] || []);
    const capacity = player?.capacity || 6;
    const body = el("div", "sv-modal-stack");
    body.append(el("p", "sv-note", fill(say("背包最多留 {c} 件，现在有 {n} 件。点选要保留的，其余会丢掉。", "Your backpack holds {c} items and you have {n}. Tap what to keep and the rest is discarded."), { c: capacity, n: combined.length })));
    const list = el("div", "sv-pick-list");
    combined.forEach((entry, index) => {
      const meta = resMeta(entry);
      const selected = sel.keep.includes(index);
      list.append(pickChip(meta.icon + " " + nameOf(meta) + (String(entry).endsWith("+") ? " ✨" : ""), selected, selected || sel.keep.length < capacity, () => {
        sel.keep = selected ? sel.keep.filter((item) => item !== index) : sel.keep.concat(index);
        renderModal();
      }));
    });
    body.append(list);
    body.append(el("p", "sv-note", fill(say("已选 {n}/{c}", "Selected {n}/{c}"), { n: sel.keep.length, c: capacity })));
    return {
      title: "🎒 " + say("背包满了", "Backpack full"),
      body,
      confirmEnabled: sel.keep.length <= capacity,
      onConfirm: () => send({ type: "overflow", keep: sel.keep.map((index) => combined[index]) })
    };
  }
  function modalSpec(state) {
    switch (state.kind) {
      case "community": return communitySpec(state);
      case "shop": return shopSpec(state);
      case "museum": return museumSpec(state);
      case "building": return buildingSpec(state);
      case "animals": return animalsSpec(state);
      case "fish": return fishSpec(state);
      case "move": return moveSpec(state);
      case "ship": return shipSpec(state);
      case "gift_friend": return giftFriendSpec(state);
      case "end_pet": return endPetSpec(state);
      case "end_joja": return endJojaSpec(state);
      case "resolve_quality": return resolveCropSpec(state, "quality");
      case "resolve_crow": return resolveCropSpec(state, "crow");
      case "resolve_upgrade": return resolveUpgradeSpec(state);
      case "resolve_mine": return resolveMineSpec(state);
      case "resolve_friend": return resolveFriendSpec(state);
      case "overflow": return overflowSpec(state);
      default: return { title: state.kind, body: el("div"), confirmEnabled: false, onConfirm: () => {} };
    }
  }
  function renderModal() {
    const dialog = byId("Dialog");
    if (!dialog) return;
    if (!modalState) {
      if (dialog.open && typeof dialog.close === "function") dialog.close();
      dialog.querySelector(":scope > .sv-dialog-inner")?.remove();
      return;
    }
    const spec = modalSpec(modalState);
    let inner = dialog.querySelector(":scope > .sv-dialog-inner");
    if (!inner) {
      inner = el("div", "sv-dialog-inner");
      dialog.prepend(inner);
    }
    inner.replaceChildren();
    const head = el("div", "sv-dialog-head");
    head.append(el("strong", "sv-dialog-title", spec.title));
    if (!modalState.required) {
      const close = button("✕", "sv-dialog-close", closeModal);
      close.setAttribute("aria-label", "Close");
      head.append(close);
    }
    const body = el("div", "sv-dialog-body");
    body.append(spec.body);
    if (spec.note) body.append(el("p", "sv-note sv-dialog-note", spec.note));
    const foot = el("div", "sv-dialog-foot");
    if (!modalState.required) foot.append(button("Cancel", "sv-btn", closeModal, "modal_cancel"));
    const confirm = button("Confirm", "sv-btn sv-btn-primary", () => { if (spec.confirmEnabled) spec.onConfirm(); }, "modal_confirm");
    confirm.disabled = !spec.confirmEnabled;
    foot.append(confirm);
    inner.append(head, body, foot);
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
  }

  /* ---------------- help, explain, hint ---------------- */
  function hintMarkup(language) {
    if (typeof window.getStardewValleyHints !== "function") return "";
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
    ));
    const model = window.getStardewValleyHints(view, language);
    const items = model.items.map((item) =>
      '<li class="sv-hint-item"><span class="sv-hint-priority">' + esc(item.priority) + "</span>"
      + '<div class="sv-hint-content"><h3>' + esc(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
      + "</div></li>").join("");
    return '<p class="sv-hint-summary">' + esc(model.summary) + "</p>"
      + '<ol class="sv-hint-list">' + items + "</ol>"
      + model.notes.map((note) => '<p class="sv-hint-note">' + esc(note) + "</p>").join("");
  }
  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(STARDEW_VALLEY_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-stardew-valley-explain",
      explanations: STARDEW_EXPLAIN,
      button: byId("ExplainBtn"),
      bypass: ["#stardewValleyHelpBtn", "#stardewValleyExplainBtn", "#stardewValleyHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "sv-hint-dialog",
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
    const tab = event.target.closest("[data-sv-tab]");
    if (tab) {
      activeTab = tab.dataset.svTab;
      hideTip();
      render();
      return;
    }
    const tipNode = event.target.closest("[data-sv-tip]");
    if (tipNode && !event.target.closest("button")) {
      showTip(tipNode, true);
      return;
    }
    hideTip();
  });
  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showTip(event.target.closest("[data-sv-tip]"), false);
  });
  panel.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });
  panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-sv-tip]"), false));
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const tipNode = event.target.closest?.("[data-sv-tip]");
    if (tipNode && !event.target.closest("button")) {
      event.preventDefault();
      showTip(tipNode, true);
    }
  });
  byId("Dialog")?.addEventListener("cancel", (event) => {
    if (modalState?.required) event.preventDefault();
  });
  byId("Dialog")?.addEventListener("close", () => {
    if (modalState && !modalState.required) modalState = null;
  });
  byId("Dialog")?.addEventListener("click", (event) => {
    if (event.target === event.currentTarget && !modalState?.required) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.classList.contains("hidden")) return;
    explainWidget?.exit();
    hideTip();
  }, true);
  document.addEventListener("obg:help-lang", () => { if (view) render(); });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  /* ---------------- room wiring ---------------- */
  function clearState() {
    view = null;
    renderLabels();
    sending = false;
    modalState = null;
    roleDraft = { profession: null, tool: null };
    clearTimeout(sendTimer);
    explainWidget?.exit();
    hintWidget?.close();
    hideTip();
    closeModal();
    ["Goals", "Bag", "SeasonCard", "TabBody", "Final", "Log", "Actions"].forEach((suffix) => byId(suffix)?.replaceChildren());
    byId("Final")?.classList.add("hidden");
    text("Status", say("等待开始", "Waiting to start"));
    text("Prompt", say("等待开始。", "Waiting to start."));
    text("Round", "🗓️ —");
    text("Season", "—");
    text("Gold", "💰 —");
    text("Hearts", "❤️ —");
    text("Mine", "⛏️ —");
    text("BagCount", "");
    text("LogCount", "");
    if (byId("LogDetails")) byId("LogDetails").open = false;
    panel.classList.remove("is-your-turn");
    document.getElementById("roomControlsPanel")?.classList.remove("stardew-valley-turn");
  }
  function syncConfig(state) {
    const visible = state?.game_type === GAME_ID && state.status === "lobby";
    if (configBox) {
      configBox.classList.toggle("hidden", !visible);
      configBox.setAttribute("aria-hidden", String(!visible));
    }
    if (state?.game_type !== GAME_ID) return;
    const signature = JSON.stringify([state.room_id, state.game_config]);
    if (signature !== configSignature) {
      const length = byId("LengthSelect");
      const difficulty = byId("DifficultySelect");
      if (length) length.value = state.game_config?.length === "short" ? "short" : "standard";
      if (difficulty) difficulty.value = ["sprout", "honest", "artisan"].includes(state.game_config?.difficulty) ? state.game_config.difficulty : "sprout";
      configSignature = signature;
    }
    if (visible && view) clearState();
  }
  window.getStardewValleyConfig = () => {
    const length = byId("LengthSelect")?.value === "short" ? "short" : "standard";
    const difficulty = ["sprout", "honest", "artisan"].includes(byId("DifficultySelect")?.value) ? byId("DifficultySelect").value : "sprout";
    return { length, difficulty };
  };
  window.renderStardewValleyGameState = (data) => {
    if (data?.view?.game_id !== GAME_ID || currentGameType !== GAME_ID) return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    view = data.view;
    sending = false;
    clearTimeout(sendTimer);
    render();
    hintWidget?.refresh();
  };
  window.clearStardewValleyState = clearState;
  window.showStardewValleyHeaderActions = (visible) => {
    if (header) header.style.display = visible ? "flex" : "none";
    if (!visible) {
      clearState();
      if (configBox) {
        configBox.classList.add("hidden");
        configBox.setAttribute("aria-hidden", "true");
      }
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
      window.renderStardewValleyGameState(lastGameStatePayload);
    }
  }
  initHelpExplainHint();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
