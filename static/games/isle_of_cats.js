(function () {
  "use strict";

  function init() {
    const GAME_ID = "isle_of_cats";
    const ATTRIBUTE = "data-ioc-explain";
    const byId = (suffix) => document.getElementById("isleOfCats" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.iocReady) return;
    panel.dataset.iocReady = "true";

    let view = null;
    let activeRoom = null;
    let inFlight = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let zoomed = false;
    let portrait = null;
    let lastLayout = { mode: "row", cell: 30 };
    let sel = { draft: [], buy: [], declare: [], placing: null, takes: null, choice: null };

    const MARKERS = [
      { css: "#d1495b", shape: "circle" },
      { css: "#2e86ab", shape: "square" },
      { css: "#f2a541", shape: "diamond" },
      { css: "#5b8c5a", shape: "circle" },
    ];
    const PLAYER_MARKERS = {};
    const TILE_COLORS = { oshax: "#8d86c9", rare: "#d9a520", common: "#b0743a" };
    const PHASES = {
      explore_draft: { zh: "探索 · 选 2 张牌", en: "Explore · pick 2 cards" },
      explore_buy: { zh: "探索 · 购买卡牌", en: "Explore · buy cards" },
      lessons: { zh: "阅读课程", en: "Read lessons" },
      rescue_declare: { zh: "营救 · 声明救援卡", en: "Rescue · declare cards" },
      rescue: { zh: "营救猫咪", en: "Rescue cats" },
      rare_finds: { zh: "稀有发现", en: "Rare finds" },
      day_end: { zh: "当天结束", en: "Day over" },
      final_review: { zh: "终局计分", en: "Final scoring" },
      game_over: { zh: "游戏结束", en: "Game over" },
    };
    const KIND_LABELS = {
      rescue: { zh: "救援卡", en: "Rescue" },
      anytime: { zh: "即时卡", en: "Anytime" },
      treasure: { zh: "宝藏卡", en: "Treasure" },
      oshax: { zh: "奥沙克斯卡", en: "Oshax" },
      lesson: { zh: "课程卡", en: "Lesson" },
      public_lesson: { zh: "公共课程", en: "Public lesson" },
    };

    const explanations = {
      day: {
        zh: "游戏共进行 5 天（轮）。每天结束维什之船前进 1 格，第 5 天结束后进入终局计分。",
        en: "The game lasts five days. Vesh's boat advances one space each day and scoring starts after day five.",
      },
      phase: {
        zh: "每天依次进行五个阶段：捕鱼（自动）、探索（轮抽与购买）、阅读课程、营救猫咪、稀有发现。",
        en: "Each day runs five phases: fishing (automatic), explore (draft and buy), read lessons, rescue cats, rare finds.",
      },
      order: {
        zh: "顺位轨道决定行动顺序。营救阶段开始时按救援卡的速度总和重排；每天结束首位玩家移到末尾。",
        en: "The turn order track sets who acts first. Rescue speeds reorder it at the start of each rescue phase and the first player moves to the back each day.",
      },
      fish: {
        zh: "鱼(🐟)是货币：买卡牌、营救猫咪（左 3 条、右 5 条）都要花鱼。每天捕鱼阶段自动获得 20 条。",
        en: "Fish (🐟) pay for cards and for rescuing cats (3 on the left field, 5 on the right). Everyone gains 20 fish each day.",
      },
      boat: {
        zh: "你的船板共 142 格、7 个房间、19 只老鼠(🐀)和 5 张藏宝地图(🗺)。第一块板块可放在任意位置，之后每块必须与已有板块正交相邻。",
        en: "Your boat has 142 squares, seven rooms, 19 rats (🐀) and five treasure maps (🗺). The first tile goes anywhere; every later tile must touch an existing tile.",
      },
      "boat-grid": {
        zh: "底色表示房间，房间图标在房间的第一格。老鼠(🐀)每只终局 −1 分，房间未填满每个 −5 分。",
        en: "Background colours mark rooms and the room icon sits on the room's first square. Each visible rat (🐀) costs 1 point and each unfilled room costs 5.",
      },
      island: {
        zh: "岛屿左侧的猫咪每只 3 条鱼，右侧每只 5 条。下方是普通宝藏、稀有宝藏和奥沙克斯供应。",
        en: "Cats on the left of the island cost 3 fish, cats on the right cost 5. Common treasures, rare treasures and Oshax wait below.",
      },
      rivals: {
        zh: "对手的船板、鱼、篮子、手牌数和课程卡数都是公开信息；他们的手牌与个人课程内容是保密的。",
        en: "Rival boats, fish, baskets, hand sizes and lesson counts are public; their hands and private lessons stay secret.",
      },
      cards: {
        zh: "这里显示当前阶段需要你处理的牌，以及你手上的牌。绿色救援卡提供篮子与速度，紫色即时卡随时可打，黄色宝藏卡与棕色奥沙克斯卡在稀有发现阶段打出。",
        en: "This area shows the cards the current phase asks you to handle plus your hand. Green rescue cards give baskets and speed, purple anytime cards can be played any time, yellow treasure and brown Oshax cards are played in rare finds.",
      },
    };

    const HELP = {
      gameId: GAME_ID,
      title: { zh: "猫岛奇缘 · The Isle of Cats", en: "The Isle of Cats" },
      basic: {
        win: {
          zh: "五天里尽量多救猫并把它们塞进船板。终局按猫咪家族、稀有宝藏和课程得分，再扣除可见老鼠与未填满的房间，最高分获胜。",
          en: "Rescue as many cats as you can in five days and fit them on your boat. You score cat families, rare treasures and lessons, then lose points for visible rats and unfilled rooms. The highest score wins.",
        },
        turn: {
          zh: "每天自动获得 20 条鱼(🐟)，然后轮抽 7 张牌并付费保留想用的牌，接着按顺位营救猫咪，最后打出宝藏卡与奥沙克斯卡。",
          en: "Each day you gain 20 fish (🐟), draft seven cards and pay for the ones you keep, rescue cats in turn order, then play treasure and Oshax cards.",
        },
        key: {
          zh: "鱼既用来买牌也用来救猫，同色猫咪连成 3 只以上的家族才有分，留心房间填满与老鼠覆盖。",
          en: "Fish pay for both cards and cats, families of three or more touching same-colour cats score, and filling rooms while covering rats matters.",
        },
      },
      sections: [
        {
          id: "flow",
          label: { zh: "每日流程", en: "Daily flow" },
          html: {
            zh: "<h3>五个阶段</h3><p><strong>捕鱼</strong>：每人获得 20 条鱼(🐟)。<strong>探索</strong>：每人发 7 张牌，每次选 2 张保留并把其余传给下家（第 1、3、5 天向左，第 2、4 天向右），三轮之后收到最后 1 张。接着按牌左上角的费用付费保留想用的牌，其余进入弃牌堆。<strong>阅读课程</strong>：手牌中的课程卡必须在这个阶段打出，个人课程背面朝上，公共课程正面朝上并由打出者指定颜色。<strong>营救猫咪</strong>：按顺位背面声明救援卡，全部翻开后按速度总和重排顺位，再轮流营救。<strong>稀有发现</strong>：轮流打出宝藏卡或奥沙克斯卡。</p><h3>屏幕上有什么</h3><p>手机竖屏默认把整块船板旋转 90° 显示，船头朝上。下面这张是手机竖屏的上半部分。</p><figure class='ioc-help-figure ioc-help-figure-tall'><img src='/static/games/isle_of_cats_help_phone_top.png?v=1' alt='手机竖屏上半部分，标出了状态栏、船板、图例、横版按钮、Hint 和问号'></figure><ol class='ioc-help-legend'><li><b>状态栏</b>：第几天、当前阶段、顺位、你的鱼(🐟)和篮子。</li><li><b>船板</b>：你的船，板块要放进去的地方。</li><li><b>图例</b>：七个房间的颜色对照。</li><li><b>横版按钮</b>：在竖版和横版之间切换船板方向。</li><li><b>Hint</b>：列出你现在能做的事，并按优先级说明理由。</li><li><b>问号</b>：打开这份 Help。</li></ol><p>手机竖屏的下半部分。</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_phone_bottom.png?v=1' alt='手机竖屏下半部分，标出了岛屿、对手和 Log'></figure><ol class='ioc-help-legend'><li><b>岛屿</b>：左右两块场地里的猫、供应区的宝藏和奥沙克斯、永久篮子。</li><li><b>对手</b>：每位对手的船板缩略图和公开信息。</li><li><b>Log</b>：本局的行动记录。</li></ol><p>电脑或宽屏上船板横着显示，卡牌区在船板下方，岛屿和对手在右侧。</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_desktop.png?v=1' alt='宽屏界面，标出了状态栏、船板、图例、放大按钮、卡牌区、岛屿、对手、Hint 和问号'></figure><ol class='ioc-help-legend'><li><b>状态栏</b>：第几天、当前阶段、顺位、你的鱼(🐟)和篮子。</li><li><b>船板</b>：你的船，板块要放进去的地方。</li><li><b>图例</b>：七个房间的颜色对照。</li><li><b>放大</b>：把船板格子放大，放大后可以横向滚动。</li><li><b>卡牌区</b>：当前阶段要处理的牌和你的手牌。</li><li><b>岛屿</b>：左右两块场地里的猫、供应区的宝藏和奥沙克斯、永久篮子。</li><li><b>对手</b>：每位对手的船板缩略图和公开信息。</li><li><b>Hint</b>：列出你现在能做的事，并按优先级说明理由。</li><li><b>问号</b>：打开这份 Help。</li></ol><h3>轮抽、购买与声明</h3><p>轮抽时在卡牌区点选 2 张牌再点「保留」，购买时点选想买的牌再点「购买」，声明时点选救援卡再点「声明」。</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_cards.png?v=1' alt='轮抽时的卡牌区，标出了可选的牌和保留按钮'></figure><ol class='ioc-help-legend'><li><b>可选的牌</b>：点一下选中，再点一下取消。</li><li><b>保留按钮</b>：选满 2 张后点它确认。</li></ol><h3>每天结束</h3><p>未获救的猫咪移出游戏，未领取的宝藏保留，维什之船前进 1 格，首位玩家移到顺位末尾，永久篮子翻回可用面。所有玩家确认后进入下一天。</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_dayend.png?v=1' alt='当天结束面板，标出了查看船板、当日状态和下一天'></figure><ol class='ioc-help-legend'><li><b>查看船板</b>：暂时收起面板去看船板，状态栏会出现「查看结算」把它叫回来。</li><li><b>当日状态</b>：每位玩家救了几只猫、还剩多少鱼和手牌。</li><li><b>下一天</b>：所有玩家都确认后才进入下一天。</li></ol>",
            en: "<h3>Five phases</h3><p><strong>Fishing</strong> gives everyone 20 fish (🐟). <strong>Explore</strong> deals seven cards, and you keep two and pass the rest (left on days 1, 3 and 5, right on days 2 and 4) three times before keeping the last card. You then pay the cost printed in the corner for the cards you want and discard the rest. <strong>Read lessons</strong> is the only moment lesson cards can be played, with private lessons face down and public lessons face up with a colour chosen by the player who played them. <strong>Rescue cats</strong> starts with everyone declaring rescue cards face down in turn order, revealing them together, reordering by total speed and then rescuing in turn. <strong>Rare finds</strong> lets you take turns playing treasure or Oshax cards.</p><h3>What is on the screen</h3><p>On a phone in portrait the whole boat is rotated 90 degrees with the bow at the top. This first picture is the upper part of the phone layout.</p><figure class='ioc-help-figure ioc-help-figure-tall'><img src='/static/games/isle_of_cats_help_phone_top.png?v=1' alt='The upper part of the phone layout with the status bar, boat, legend, landscape button, Hint and question mark marked'></figure><ol class='ioc-help-legend'><li><b>Status bar</b>: the day, the current phase, the turn order, your fish (🐟) and your baskets.</li><li><b>Boat</b>: your boat, where every tile has to fit.</li><li><b>Legend</b>: the colour key for the seven rooms.</li><li><b>Landscape button</b>: switches the boat between portrait and landscape.</li><li><b>Hint</b>: lists what you can do now with priorities and reasons.</li><li><b>Question mark</b>: opens this Help.</li></ol><p>This is the lower part of the phone layout.</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_phone_bottom.png?v=1' alt='The lower part of the phone layout with the island, rivals and Log marked'></figure><ol class='ioc-help-legend'><li><b>Island</b>: the cats in the left and right fields, the treasure and Oshax supply and the permanent baskets.</li><li><b>Rivals</b>: a thumbnail boat and the public information of every rival.</li><li><b>Log</b>: the action log of this game.</li></ol><p>On a computer or a wide screen the boat stays horizontal, the card area sits under the boat and the island and rivals are on the right.</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_desktop.png?v=1' alt='The wide layout with the status bar, boat, legend, zoom button, card area, island, rivals, Hint and question mark marked'></figure><ol class='ioc-help-legend'><li><b>Status bar</b>: the day, the current phase, the turn order, your fish (🐟) and your baskets.</li><li><b>Boat</b>: your boat, where every tile has to fit.</li><li><b>Legend</b>: the colour key for the seven rooms.</li><li><b>Zoom</b>: enlarges the boat squares and allows sideways scrolling.</li><li><b>Card area</b>: the cards the current phase asks you to handle plus your hand.</li><li><b>Island</b>: the cats in the left and right fields, the treasure and Oshax supply and the permanent baskets.</li><li><b>Rivals</b>: a thumbnail boat and the public information of every rival.</li><li><b>Hint</b>: lists what you can do now with priorities and reasons.</li><li><b>Question mark</b>: opens this Help.</li></ol><h3>Draft, buy and declare</h3><p>While drafting you tap two cards in the card area and press Keep, while buying you tap the cards you want and press Buy, and while declaring you tap rescue cards and press Declare.</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_cards.png?v=1' alt='The card area during a draft with the selectable cards and the keep button marked'></figure><ol class='ioc-help-legend'><li><b>Selectable cards</b>: tap once to select and tap again to deselect.</li><li><b>Keep button</b>: press it once two cards are selected.</li></ol><h3>End of day</h3><p>Unrescued cats leave the game, unclaimed treasures stay below the island, Vesh's boat advances one space, the first player moves to the back of the turn order and permanent baskets flip back. The next day starts once everyone has confirmed.</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_dayend.png?v=1' alt='The end of day panel with the view board button, the daily status and Next day marked'></figure><ol class='ioc-help-legend'><li><b>View board</b>: docks the panel so you can study the boat, and a chip in the status bar brings the summary back.</li><li><b>Daily status</b>: how many cats each player rescued and how many fish and cards they hold.</li><li><b>Next day</b>: the next day starts only after every player has confirmed.</li></ol>",
          },
        },
        {
          id: "rescue",
          label: { zh: "营救与放置", en: "Rescue & placement" },
          html: {
            zh: "<h3>篮子</h3><p>每救 1 只猫需要 1 个篮子和对应的鱼，左侧区域 3 条，右侧区域 5 条。永久篮子每天可用 1 次，普通篮子只能用一次，2 个损坏篮子可以合成 1 个普通篮子。营救阶段结束时，本轮声明的救援卡无论是否使用都会弃置。</p><h3>放置</h3><p>第一块板块可以放在船内任意位置，之后每块必须至少与一块已有板块正交相邻，斜角不算相邻。板块可以旋转和翻转，不能重叠、不能越出船体、必须整块放下。放不下就不能营救这只猫。</p><h3>放置时界面长什么样</h3><p>点选岛屿上的一只猫后，船板上会出现预览板块，屏幕底部出现放置条。</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_rescue.png?v=1' alt='放置时的界面，标出了预览板块、放置条、旋转、翻转、放置和取消'></figure><ol class='ioc-help-legend'><li><b>预览板块</b>：绿色虚线表示这个位置合法，红色表示放不下。点船板任意一格可以把板块移过去。</li><li><b>放置条</b>：固定在屏幕底部，船板再长也不会被滚走。</li><li><b>旋转</b>：把板块转 90°，键盘按 R 也可以。</li><li><b>翻转</b>：把板块左右翻转，键盘按 F 也可以。</li><li><b>放置</b>：确认放到预览位置。</li><li><b>取消</b>：放弃这次放置，猫留在场上。</li></ol><h3>藏宝地图</h3><p>猫咪颜色与藏宝地图(🗺)颜色相同并覆盖该格时，立即获得 1 块普通宝藏并必须立刻放置。每张地图只能触发一次。</p><h3>稀有发现</h3><p>宝藏卡让你从供应区取稀有宝藏或普通宝藏。奥沙克斯卡让你取 1 只奥沙克斯，放置时必须立即指定它加入哪个颜色的家族。</p>",
            en: "<h3>Baskets</h3><p>Every cat needs one basket plus fish, three for the left field and five for the right. Permanent baskets work once a day, regular baskets work once, and two broken baskets combine into one regular basket. Every rescue card declared this round is discarded when the phase ends, whether it was used or not.</p><h3>Placement</h3><p>The first tile goes anywhere on the boat and every later tile must touch an existing tile orthogonally, since diagonals never count. Tiles may be rotated and flipped, cannot overlap, cannot leave the hull and must be placed whole. If a tile does not fit you cannot rescue that cat.</p><h3>What placing looks like</h3><p>After you tap a cat on the island a preview tile appears on the boat and the place bar appears at the bottom of the screen.</p><figure class='ioc-help-figure'><img src='/static/games/isle_of_cats_help_rescue.png?v=1' alt='The screen while placing, with the preview tile, place bar, rotate, flip, place and cancel marked'></figure><ol class='ioc-help-legend'><li><b>Preview tile</b>: a green dashed outline means the spot is legal and red means the tile does not fit. Tap any square of the boat to move the tile there.</li><li><b>Place bar</b>: it stays pinned at the bottom of the screen even when the boat is taller than the screen.</li><li><b>Rotate</b>: turns the tile 90 degrees, and the R key does the same.</li><li><b>Flip</b>: flips the tile left to right, and the F key does the same.</li><li><b>Place</b>: confirms the preview position.</li><li><b>Cancel</b>: abandons this placement and leaves the cat on the island.</li></ol><h3>Treasure maps</h3><p>Covering a treasure map (🗺) with a cat of the same colour immediately gives one common treasure that must be placed at once. Each map triggers only once.</p><h3>Rare finds</h3><p>Treasure cards take rare or common treasures from the supply. An Oshax card takes one Oshax, and you choose which cat family it joins when you place it.</p>",
          },
        },
        {
          id: "scoring",
          label: { zh: "计分", en: "Scoring" },
          html: {
            zh: "<h3>得分</h3><p><strong>猫咪家族</strong>：同色且正交相连的猫咪板块从 3 只起算，3 只 8 分，4 只 11 分，5 只 15 分，6 只 20 分，7 只 25 分，8 只 30 分，9 只 35 分，10 只 40 分，超过 10 只每多 1 只再加 5 分。<strong>稀有宝藏</strong>：每块 3 分，普通宝藏不加分。<strong>课程</strong>：完成的个人课程与公共课程按牌面计分。</p><h3>扣分</h3><p>每只可见的老鼠(🐀)扣 1 分，每个未填满的房间扣 5 分。房间必须所有格子都被覆盖才算填满。</p><h3>平局</h3><p>总分相同比剩余鱼，鱼仍然相同则共享胜利。</p>",
            en: "<h3>Points</h3><p><strong>Cat families</strong> need three or more touching cats of one colour and score 8 for three, 11 for four, 15 for five, 20 for six, 25 for seven, 30 for eight, 35 for nine and 40 for ten, plus 5 for every extra cat. <strong>Rare treasures</strong> are worth 3 points each and common treasures score nothing. <strong>Lessons</strong> score as printed when you complete them.</p><h3>Penalties</h3><p>Each visible rat (🐀) costs 1 point and each room that is not completely covered costs 5.</p><h3>Ties</h3><p>A tie goes to the player with the most fish, and players who still tie share the win.</p>",
          },
        },
        {
          id: "cards",
          label: { zh: "卡牌类型", en: "Card types" },
          html: {
            zh: "<h3>五种卡牌</h3><p><strong>救援卡</strong>（绿色）提供篮子与速度。<strong>即时卡</strong>（紫色）一天内任何时候都能打出。<strong>宝藏卡</strong>（黄色）与<strong>奥沙克斯卡</strong>（棕色）在稀有发现阶段打出。<strong>课程卡</strong>（蓝色）只能在阅读课程阶段打出，其中公共课程对所有玩家计分。</p><h3>即时卡举例</h3><p>即时卡可以让你获得鱼、获得永久篮子、抽牌、从布袋抽板块放到船上或岛屿上、下一次营救可以救 2 只，或者让下一块板块不受相邻限制。</p>",
            en: "<h3>Five card types</h3><p><strong>Rescue</strong> cards (green) give baskets and speed. <strong>Anytime</strong> cards (purple) can be played at any moment of a day. <strong>Treasure</strong> cards (yellow) and <strong>Oshax</strong> cards (brown) are played during rare finds. <strong>Lesson</strong> cards (blue) are played in the lesson phase, and public lessons score for every player.</p><h3>Anytime examples</h3><p>An anytime card can give you fish, a permanent basket or extra cards, take tiles from the bag for your boat or the island, let you rescue two cats at once, or let your next tile ignore the touching rule.</p>",
          },
        },
      ],
    };

    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(HELP) : null;
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: ATTRIBUTE,
      explanations: explanations,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#isleOfCatsHintBtn", ".obg-hint-dialog", "#isleOfCatsHelpBtn", "#isleOfCatsExplainBtn"],
    }) : null;

    const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const pickIn = (pair, language) => (pair ? (pair[language] ?? pair.zh ?? pair.en ?? "") : "");
    const pick = (pair) => pickIn(pair, lang());
    const colourLabel = (colour, language) => {
      const info = (view && view.board.colours[colour]) || {};
      return (language || lang()) === "en" ? (info.name || colour) : (info.name_zh || colour);
    };
    const can = (type) => Boolean(view?.legal_actions?.includes(type) && !inFlight);
    const me = () => view.players[view.you];

    function marker(playerId) {
      if (!PLAYER_MARKERS[playerId]) {
        const index = Object.keys(view.players).indexOf(playerId);
        PLAYER_MARKERS[playerId] = MARKERS[index % MARKERS.length];
      }
      return PLAYER_MARKERS[playerId];
    }

    function markerNode(playerId) {
      const info = marker(playerId);
      const node = document.createElement("span");
      node.className = "ioc-marker" + (info.shape === "square" ? " ioc-marker-square" : info.shape === "diamond" ? " ioc-marker-diamond" : "");
      node.style.background = info.css;
      return node;
    }

    function describe(node, key, content, tip) {
      explanations[key] = content;
      node.setAttribute(ATTRIBUTE, key);
      if (tip) {
        node.dataset.iocTip = key;
        node.tabIndex = 0;
      }
    }

    // ---------------------------------------------------------------- board

    const hull = () => view.board.cells;
    const roomFirst = () => {
      const first = {};
      for (const [col, row, room] of hull()) {
        const current = first[room];
        if (!current || row < current[1] || (row === current[1] && col < current[0])) first[room] = [col, row];
      }
      return first;
    };
    const ratKeys = () => new Set(view.board.rats.map(([col, row]) => col + "," + row));
    const mapColors = () => new Map(view.board.maps.map(([col, row, colour]) => [col + "," + row, colour]));

    function tileColor(tile) {
      if (tile.kind === "cat") return view.board.colours[tile.colour].css;
      return TILE_COLORS[tile.kind] || "#888";
    }

    function tileEmoji(tile) {
      if (tile.kind === "cat") return "🐈";
      if (tile.kind === "oshax") return "🐱";
      if (tile.kind === "rare") return "💎";
      return "🪙";
    }

    function miniTile(tile, cellSize) {
      const cells = tile.cells;
      const width = Math.max(...cells.map((cell) => cell[0])) + 1;
      const height = Math.max(...cells.map((cell) => cell[1])) + 1;
      const grid = document.createElement("div");
      grid.className = "ioc-mini";
      grid.style.gridTemplateColumns = "repeat(" + width + ", " + (cellSize || 13) + "px)";
      const filled = new Set(cells.map((cell) => cell[0] + "," + cell[1]));
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const cell = document.createElement("div");
          cell.className = "ioc-mini-cell" + (filled.has(x + "," + y) ? "" : " ioc-mini-cell-empty");
          if (filled.has(x + "," + y)) cell.style.background = tileColor(tile);
          grid.appendChild(cell);
        }
      }
      return grid;
    }

    // ------------------------------------------------------------- placement

    function rotateCells(cells) {
      return cells.map(([x, y]) => [-y, x]);
    }

    function flipCells(cells) {
      return cells.map(([x, y]) => [-x, y]);
    }

    function normalise(cells) {
      const minX = Math.min(...cells.map((cell) => cell[0]));
      const minY = Math.min(...cells.map((cell) => cell[1]));
      return cells.map(([x, y]) => [x - minX, y - minY]);
    }

    function startPlacing(tile, source, extra) {
      sel.placing = {
        tileId: tile.id,
        kind: tile.kind,
        colour: tile.colour,
        cells: normalise(tile.cells.map((cell) => [cell[0], cell[1]])),
        anchor: { col: 10, row: 4 },
        source: source,
        extra: extra || null,
        fresh: true,
      };
    }

    function placingStillValid(placing) {
      if (!placing || !view) return false;
      const pending = view.pending;
      const legal = (type) => Boolean(view.legal_actions?.includes(type));
      if (placing.source === "rescue") {
        const inField = view.fields.left.concat(view.fields.right).includes(placing.tileId);
        return inField && view.current === view.you && legal("rescue");
      }
      if (placing.source === "bag") {
        return Boolean(pending && pending.player === view.you && pending.kind === "place_tile" && pending.tile === placing.tileId);
      }
      if (placing.source === "map") {
        return Boolean(pending && pending.player === view.you && pending.kind === "map_bonus" && (view.common_pool[placing.extra.shape] || 0) > 0);
      }
      if (placing.source === "take") {
        return Boolean(sel.takes && view.hand.includes(sel.takes.card) && legal("play_card"));
      }
      return false;
    }

    function ghostCells() {
      if (!sel.placing) return [];
      const cells = sel.placing.cells;
      const width = Math.max(...cells.map((cell) => cell[0])) + 1;
      const height = Math.max(...cells.map((cell) => cell[1])) + 1;
      const col = sel.placing.anchor.col - Math.floor((width - 1) / 2);
      const row = sel.placing.anchor.row - Math.floor((height - 1) / 2);
      return cells.map(([x, y]) => [col + x, row + y]);
    }

    function placementProblem(cells) {
      const boat = me().boat;
      const hullKeys = new Set(hull().map(([col, row]) => col + "," + row));
      const blocked = new Set(sel.takes ? sel.takes.takes.flatMap((take) => take.cells.map((cell) => cell[0] + "," + cell[1])) : []);
      let touches = Object.keys(boat).length === 0;
      for (const [col, row] of cells) {
        const key = col + "," + row;
        if (!hullKeys.has(key)) return { zh: "板块必须完整位于船体内。", en: "Tiles must stay inside the boat." };
        if (boat[key]) return { zh: "板块不能与已有板块重叠。", en: "Tiles cannot overlap." };
        if (blocked.has(key)) return { zh: "这块宝藏不能和同一张卡取的其他宝藏重叠。", en: "This treasure cannot overlap another treasure from the same card." };
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (boat[(col + dx) + "," + (row + dy)]) touches = true;
        }
      }
      if (!touches && !me().free_placement) {
        return { zh: "第一块之后的板块必须与已有板块正交相邻。", en: "Every tile after the first must touch an existing tile." };
      }
      return null;
    }

    // --------------------------------------------------------------- render

    function renderStatus() {
      const status = byId("Status");
      status.replaceChildren();
      const day = document.createElement("span");
      day.className = "ioc-chip";
      day.textContent = (lang() === "en" ? "Day " : "第 ") + view.day + (lang() === "en" ? " / 5" : " 天 / 共 5 天");
      describe(day, "day", explanations.day, true);
      const phase = document.createElement("span");
      phase.className = "ioc-phase";
      phase.textContent = pick(PHASES[view.phase]);
      describe(phase, "phase", explanations.phase, true);
      const order = document.createElement("span");
      order.className = "ioc-order";
      order.style.display = "inline-flex";
      order.style.flexWrap = "wrap";
      order.style.gap = "4px";
      view.order.forEach((playerId) => {
        const chip = document.createElement("span");
        chip.className = "ioc-chip" + (view.current === playerId ? " ioc-chip-current" : "");
        chip.appendChild(markerNode(playerId));
        const name = document.createElement("span");
        name.textContent = view.players[playerId].name + (view.passed.includes(playerId) ? (lang() === "en" ? " (passed)" : "（已放弃）") : "");
        chip.appendChild(name);
        order.appendChild(chip);
      });
      describe(order, "order", explanations.order, true);
      const fish = document.createElement("span");
      fish.className = "ioc-fish";
      fish.textContent = "🐟 " + me().fish;
      describe(fish, "fish", explanations.fish, true);
      const baskets = document.createElement("span");
      baskets.className = "ioc-chip";
      baskets.textContent = "🧺 " + (me().permanent_baskets - me().baskets_used) + "/" + me().permanent_baskets
        + (me().regular_baskets ? " +" + me().regular_baskets : "")
        + (me().broken_baskets ? " +" + me().broken_baskets + "½" : "");
      describe(baskets, "baskets", {
        zh: "篮子：永久篮子每天 1 次（已用/总数），普通篮子一次性，2 个损坏篮子合成 1 个普通篮子。",
        en: "Baskets: permanent baskets work once a day (used/total), regular baskets once, and two broken baskets make one regular basket.",
      }, true);
      status.append(day, phase, order, fish, baskets);
    }

    const HALF_COLS = 11;
    const SHORT_PLACE = { "船尾": "尾", "左舷": "左", "船中": "中", "右舷": "右", "船首": "首", "船头": "头" };
    const STACK_QUERY = "(max-width: 720px)";
    const RAT_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
      + '<g fill="#3b434b"><ellipse cx="10.5" cy="14.5" rx="7.2" ry="5.2"/><circle cx="17.2" cy="13" r="4"/><circle cx="14.6" cy="8.6" r="2.7"/><circle cx="19.4" cy="9.6" r="2.2"/></g>'
      + '<path d="M3.6 15.4C1.6 15.4.6 13.8 1 11.6" stroke="#3b434b" stroke-width="1.7" fill="none" stroke-linecap="round"/>'
      + '<circle cx="18.6" cy="12.4" r=".95" fill="#fff"/></svg>';
    const MAP_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
      + '<path d="M2.5 6.2 8.8 4l6.4 2.2L21.5 4v13.8l-6.3 2.2-6.4-2.2-6.3 2.2z" fill="currentColor" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>'
      + '<path d="M8.8 4v13.8M15.2 6.2V20" stroke="rgba(0,0,0,.35)" stroke-width="1.1"/>'
      + '<path d="M10.4 10.6l3.2 3.2M13.6 10.6l-3.2 3.2" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/></svg>';

    function markNode(markup) {
      const node = document.createElement("span");
      node.className = "ioc-cell-mark";
      node.innerHTML = markup;
      return node;
    }

    function boatLayout() {
      const wrap = byId("BoatWrap");
      const inner = Math.max(120, (wrap ? wrap.clientWidth : 320) - 12);
      const narrow = typeof window.matchMedia === "function" && window.matchMedia(STACK_QUERY).matches;
      if (!narrow) {
        const fit = Math.floor(inner / 22);
        return { mode: "row", cell: zoomed ? Math.max(40, fit + 6) : Math.max(16, Math.min(44, fit)) };
      }
      const usePortrait = portrait === null ? window.innerWidth <= 560 : portrait;
      if (usePortrait) return { mode: "portrait", cell: Math.max(22, Math.min(40, Math.floor(inner / 9))) };
      return { mode: "split", cell: Math.max(20, Math.min(34, Math.floor(inner / HALF_COLS))) };
    }

    function nudge(dx, dy) {
      if (!sel.placing) return;
      if (lastLayout.mode === "portrait") {
        sel.placing.anchor.row += dx;
        sel.placing.anchor.col -= dy;
      } else {
        sel.placing.anchor.col += dx;
        sel.placing.anchor.row += dy;
      }
      render();
    }

    function revealGhost() {
      if (!sel.placing || lastLayout.mode !== "portrait") return;
      const key = sel.placing.anchor.col + "," + sel.placing.anchor.row;
      const cell = document.querySelector('#isleOfCatsBoat [data-ioc-cell="' + key + '"]');
      if (cell) cell.scrollIntoView({ block: "center", behavior: "smooth" });
    }

    function renderBoat() {
      const boat = byId("Boat");
      boat.replaceChildren();
      const layout = boatLayout();
      lastLayout = layout;
      boat.style.setProperty("--ioc-cell", layout.cell + "px");
      boat.classList.toggle("ioc-boat-zoomed", zoomed);
      boat.classList.toggle("ioc-boat-stacked", layout.mode === "split");
      boat.classList.toggle("ioc-boat-portrait", layout.mode === "portrait");
      const mine = me();
      const ghost = sel.placing ? ghostCells() : [];
      const ghostKeys = new Map(ghost.map(([col, row]) => [col + "," + row, true]));
      const problem = sel.placing ? placementProblem(ghost) : null;
      const firstCell = {};
      for (const key of Object.keys(mine.boat)) {
        const tileId = mine.boat[key];
        const [col, row] = key.split(",").map(Number);
        const current = firstCell[tileId];
        if (!current || row < current[1] || (row === current[1] && col < current[0])) firstCell[tileId] = [col, row];
      }
      const firsts = roomFirst();
      const rats = ratKeys();
      const maps = mapColors();
      const roomAt = new Map(hull().map(([col, row, room]) => [col + "," + row, room]));
      const tileAt = (col, row) => mine.boat[col + "," + row] || null;
      const sides = [[1, 0, "Right"], [-1, 0, "Left"], [0, 1, "Bottom"], [0, -1, "Top"]];
      const halves = [0, 1].map((index) => {
        const half = document.createElement("div");
        half.className = "ioc-boat-half";
        half.dataset.half = String(index);
        half.dataset.label = lang() === "en"
          ? (index === 0 ? "Left half of the boat" : "Right half of the boat")
          : (index === 0 ? "左半船板（船尾一侧）" : "右半船板（船头一侧）");
        return half;
      });
      for (const [col, row, room] of hull()) {
        const key = col + "," + row;
        const cell = document.createElement("div");
        cell.className = "ioc-cell";
        cell.dataset.iocCell = key;
        cell.style.setProperty("--c", String(col));
        cell.style.setProperty("--hc", String(col % HALF_COLS));
        cell.style.setProperty("--r", String(row));
        cell.style.setProperty("--pc", String(row));
        cell.style.setProperty("--pr", String(view.board.cols - 1 - col));
        const tileId = mine.boat[key];
        if (tileId && view.tiles[tileId]) {
          const tile = view.tiles[tileId];
          cell.classList.add("ioc-cell-tile");
          cell.style.background = tileColor(tile);
          sides.forEach(([dx, dy, side]) => {
            if (tileAt(col + dx, row + dy) !== tileId) cell.style["border" + side] = "2px solid rgba(0, 0, 0, .45)";
          });
          const first = firstCell[tileId];
          if (first && first[0] === col && first[1] === row) {
            cell.textContent = tileEmoji(tile);
            cell.classList.add("ioc-cell-emoji");
          }
        } else {
          cell.classList.add("ioc-cell-room");
          cell.style.background = view.board.rooms[room].css;
          sides.forEach(([dx, dy, side]) => {
            const neighbour = roomAt.get((col + dx) + "," + (row + dy));
            if (neighbour === undefined) cell.style["border" + side] = "2px solid rgba(0, 0, 0, .42)";
            else if (neighbour !== room) cell.style["border" + side] = "2px solid rgba(0, 0, 0, .26)";
          });
          const first = firsts[room];
          if (first && first[0] === col && first[1] === row && view.board.rooms[room].icon) {
            cell.textContent = view.board.rooms[room].icon;
            cell.classList.add("ioc-cell-room-icon");
          }
          const mapColour = maps.get(key);
          if (mapColour) {
            cell.style.color = view.board.colours[mapColour].css;
            cell.classList.add("ioc-cell-map");
            cell.appendChild(markNode(MAP_MARK));
            describe(cell, "map_" + mapColour, {
              zh: "藏宝图（" + view.board.colours[mapColour].name_zh + "）：用同色猫咪覆盖它，立即获得 1 块普通宝藏并必须马上放置。每张地图只触发一次。",
              en: "Treasure map (" + view.board.colours[mapColour].name + "): cover it with a cat of the same colour to take one common treasure that must be placed at once. Each map triggers once.",
            }, true);
          } else if (rats.has(key)) {
            cell.classList.add("ioc-cell-rat");
            cell.appendChild(markNode(RAT_MARK));
            describe(cell, "rat", {
              zh: "老鼠：终局时每只仍然可见的老鼠扣 1 分，用板块盖住它就不扣分。",
              en: "Rat: every rat still visible at the end costs 1 point. Cover it with a tile to avoid the penalty.",
            }, true);
          }
          if (ghostKeys.has(key)) cell.classList.add(problem ? "ioc-cell-ghost-bad" : "ioc-cell-ghost-ok");
          if (sel.placing) cell.classList.add("ioc-cell-selectable");
        }
        halves[col >= HALF_COLS ? 1 : 0].appendChild(cell);
      }
      boat.append(halves[0], halves[1]);
      byId("BoatInfo").textContent = (lang() === "en" ? "Rooms " : "房间 ") + view.board.room_order.length
        + " · " + (lang() === "en" ? "Rats " : "老鼠 ") + view.board.rats.length
        + " · " + (lang() === "en" ? "Maps " : "藏宝图 ") + view.board.maps.length;
      let zoomButton = document.getElementById("isleOfCatsZoomBtn");
      if (!zoomButton) {
        zoomButton = document.createElement("button");
        zoomButton.type = "button";
        zoomButton.id = "isleOfCatsZoomBtn";
        zoomButton.className = "ioc-chip";
        zoomButton.style.marginLeft = "6px";
        zoomButton.addEventListener("click", () => {
          if (lastLayout.mode === "portrait") { portrait = false; render(); return; }
          if (lastLayout.mode === "split") { portrait = true; render(); return; }
          zoomed = !zoomed;
          render();
        });
        byId("BoatInfo").after(zoomButton);
      }
      if (layout.mode === "portrait") {
        zoomButton.textContent = lang() === "en" ? "Landscape" : "横版";
        zoomButton.setAttribute("aria-pressed", "true");
      } else if (layout.mode === "split") {
        zoomButton.textContent = lang() === "en" ? "Portrait" : "竖版";
        zoomButton.setAttribute("aria-pressed", "false");
      } else {
        zoomButton.textContent = zoomed ? (lang() === "en" ? "Fit" : "适应") : (lang() === "en" ? "Zoom" : "放大");
        zoomButton.setAttribute("aria-pressed", zoomed ? "true" : "false");
      }
    }

    function renderLegend() {
      const legend = byId("Legend");
      if (!legend) return;
      legend.replaceChildren();
      (view.board.room_order || []).forEach((roomId) => {
        const room = view.board.rooms[roomId];
        if (!room) return;
        const item = document.createElement("span");
        item.className = "ioc-legend-item";
        const swatch = document.createElement("span");
        swatch.className = "ioc-legend-swatch";
        swatch.style.background = room.css;
        const label = document.createElement("span");
        const name = lang() === "en" ? room.name : room.name_zh;
        const place = lang() === "en" ? room.location : (SHORT_PLACE[room.location_zh] || room.location_zh);
        label.textContent = (room.icon ? room.icon + " " : "") + name + (place ? " · " + place : "");
        item.append(swatch, label);
        describe(item, "room_" + roomId, {
          zh: room.name_zh + "（" + room.location_zh + "）。终局时这个房间没有被板块完全填满要扣 5 分。",
          en: room.name + " (" + room.location + "). A room that is not completely filled costs 5 points at the end.",
        }, true);
        legend.appendChild(item);
      });
    }

    function renderPlaceBar() {
      const bar = byId("PlaceBar");
      if (!sel.placing) {
        bar.classList.add("hidden");
        bar.replaceChildren();
        return;
      }
      bar.classList.remove("hidden");
      bar.replaceChildren();
      const status = document.createElement("span");
      status.className = "ioc-place-status";
      const ghost = ghostCells();
      const problem = placementProblem(ghost);
      status.textContent = problem ? pick(problem) : (lang() === "en" ? "Tap a square to move the tile, then place it." : "点击船板移动板块，然后确认放置。");
      if (problem) status.classList.add("ioc-place-status-bad");
      bar.appendChild(status);
      const add = (label, handler, cls, key, content) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        if (cls) button.className = cls;
        if (key) {
          button.setAttribute("aria-label", pick(content));
          describe(button, key, content, true);
        }
        button.addEventListener("click", handler);
        bar.appendChild(button);
        return button;
      };
      add("⟲", () => { sel.placing.cells = normalise(rotateCells(sel.placing.cells)); render(); }, "", "place_rotate", { zh: "把板块旋转 90°。", en: "Rotate the tile 90°." });
      add("⇋", () => { sel.placing.cells = normalise(flipCells(sel.placing.cells)); render(); }, "", "place_flip", { zh: "把板块左右翻转。", en: "Flip the tile left to right." });
      add("←", () => nudge(-1, 0), "", "place_left", { zh: "把板块向左移动一格。", en: "Move the tile one square left." });
      add("↑", () => nudge(0, -1), "", "place_up", { zh: "把板块向上移动一格。", en: "Move the tile one square up." });
      add("↓", () => nudge(0, 1), "", "place_down", { zh: "把板块向下移动一格。", en: "Move the tile one square down." });
      add("→", () => nudge(1, 0), "", "place_right", { zh: "把板块向右移动一格。", en: "Move the tile one square right." });
      const place = add(lang() === "en" ? "Place" : "放置", confirmPlacement, "ioc-primary");
      place.disabled = Boolean(problem) || inFlight;
      add(lang() === "en" ? "Cancel" : "取消", () => { sel.placing = null; render(); }, "ioc-cancel");
      if (sel.placing.fresh) {
        sel.placing.fresh = false;
        revealGhost();
      }
    }

    function renderIsland() {
      const island = byId("Island");
      island.replaceChildren();
      const fields = document.createElement("div");
      fields.className = "ioc-fields";
      const picking = can("rescue") && view.current === view.you;
      [["left", 3], ["right", 5]].forEach(([side, cost]) => {
        const box = document.createElement("div");
        box.className = "ioc-field";
        const title = document.createElement("div");
        title.className = "ioc-field-title";
        const label = document.createElement("span");
        label.textContent = lang() === "en" ? (side === "left" ? "Left field" : "Right field") : (side === "left" ? "左侧区域" : "右侧区域");
        const price = document.createElement("span");
        price.textContent = cost + " 🐟";
        title.append(label, price);
        const tiles = document.createElement("div");
        tiles.className = "ioc-field-tiles";
        view.fields[side].forEach((tileId) => {
          const tile = view.tiles[tileId];
          const button = document.createElement("button");
          button.type = "button";
          button.className = "ioc-mini-button";
          button.appendChild(miniTile(tile));
          button.disabled = !picking || inFlight;
          button.setAttribute("aria-label", (lang() === "en" ? "Rescue " : "营救 ") + colourLabel(tile.colour) + (lang() === "en" ? " cat" : "猫咪") + " " + cost + " 🐟");
          describe(button, "field_" + tileId, {
            zh: "营救这只" + colourLabel(tile.colour) + "猫咪需要 1 个篮子和 " + cost + " 条鱼。选中后在船板上选择位置并确认。",
            en: "Rescuing this " + colourLabel(tile.colour) + " cat needs one basket and " + cost + " fish. Select it, then choose a position on your boat.",
          }, true);
          button.addEventListener("click", () => {
            if (!picking) return;
            startPlacing(tile, "rescue", { tileId: tileId });
            render();
          });
          tiles.appendChild(button);
        });
        if (!view.fields[side].length) {
          const empty = document.createElement("span");
          empty.className = "ioc-muted";
          empty.textContent = lang() === "en" ? "Empty" : "已空";
          tiles.appendChild(empty);
        }
        box.append(title, tiles);
        fields.appendChild(box);
      });
      island.appendChild(fields);

      const supply = document.createElement("div");
      supply.className = "ioc-supply";
      const group = (label, nodes) => {
        const box = document.createElement("div");
        box.className = "ioc-supply-group";
        const name = document.createElement("span");
        name.className = "ioc-supply-label";
        name.textContent = label;
        box.appendChild(name);
        nodes.forEach((node) => box.appendChild(node));
        supply.appendChild(box);
      };
      const commonNodes = Object.keys(view.board.common_shapes).map((shape) => {
        const count = view.common_pool[shape] || 0;
        const tile = { id: "preview_" + shape, kind: "common", colour: null, cells: view.board.common_shapes[shape] };
        const wrap = document.createElement("span");
        wrap.style.display = "inline-flex";
        wrap.style.alignItems = "center";
        wrap.style.gap = "2px";
        wrap.appendChild(miniTile(tile, 10));
        const text = document.createElement("span");
        text.textContent = "×" + count;
        wrap.appendChild(text);
        describe(wrap, "common_" + shape, {
          zh: "普通宝藏：" + count + " 块。不计分，但能填补空隙、覆盖老鼠并帮助房间填满。",
          en: "Common treasure: " + count + " left. It scores nothing but fills gaps, covers rats and helps complete rooms.",
        }, true);
        return wrap;
      });
      group(lang() === "en" ? "Common" : "普通宝藏", commonNodes);
      const rareNodes = Object.keys(view.rare_pool).filter((shape) => view.rare_pool[shape].length).map((shape) => {
        const pool = view.rare_pool[shape];
        const wrap = document.createElement("span");
        wrap.style.display = "inline-flex";
        wrap.style.alignItems = "center";
        wrap.style.gap = "2px";
        wrap.appendChild(miniTile(view.tiles[pool[0]], 10));
        const text = document.createElement("span");
        text.textContent = "×" + pool.length;
        wrap.appendChild(text);
        describe(wrap, "rare_" + shape, {
          zh: "稀有宝藏：" + pool.length + " 块，终局每块 3 分。",
          en: "Rare treasure: " + pool.length + " left, worth 3 points each at the end.",
        }, true);
        return wrap;
      });
      group(lang() === "en" ? "Rare" : "稀有宝藏", rareNodes.length ? rareNodes : [document.createElement("span")]);
      const oshaxNodes = view.oshax_pool.map((tileId) => {
        const wrap = document.createElement("span");
        wrap.appendChild(miniTile(view.tiles[tileId], 9));
        describe(wrap, "oshax_" + tileId, {
          zh: "奥沙克斯猫：打出奥沙克斯卡即可获得，放置时指定它加入的颜色家族。",
          en: "Oshax cat: play an Oshax card to take it and choose its cat family when you place it.",
        }, true);
        return wrap;
      });
      group("Oshax", oshaxNodes.length ? oshaxNodes : [document.createElement("span")]);
      const baskets = document.createElement("span");
      baskets.textContent = "🧺 ×" + view.basket_supply;
      describe(baskets, "basket_supply", {
        zh: "供应区剩余的永久篮子标记数量。",
        en: "Permanent basket tokens left in the supply.",
      }, true);
      group(lang() === "en" ? "Baskets" : "永久篮子", [baskets]);
      island.appendChild(supply);
      byId("IslandInfo").textContent = (lang() === "en" ? "Bag " : "布袋 ") + view.bag_count
        + " · " + (lang() === "en" ? "Deck " : "牌堆 ") + view.deck_count;
    }

    function renderRivals() {
      const box = byId("Rivals");
      box.replaceChildren();
      view.order.filter((playerId) => playerId !== view.you).forEach((playerId) => {
        const player = view.players[playerId];
        const card = document.createElement("div");
        card.className = "ioc-rival";
        const head = document.createElement("div");
        head.className = "ioc-rival-head";
        const name = document.createElement("span");
        name.className = "ioc-rival-name";
        name.appendChild(markerNode(playerId));
        const label = document.createElement("span");
        label.textContent = " " + player.name;
        name.appendChild(label);
        const state = document.createElement("span");
        state.textContent = view.current === playerId ? (lang() === "en" ? "acting" : "行动中") : (view.passed.includes(playerId) ? (lang() === "en" ? "passed" : "已放弃") : "");
        head.append(name, state);
        const boat = document.createElement("div");
        boat.className = "ioc-boat";
        const firstCell = {};
        for (const key of Object.keys(player.boat)) {
          const tileId = player.boat[key];
          const [col, row] = key.split(",").map(Number);
          const current = firstCell[tileId];
          if (!current || row < current[1] || (row === current[1] && col < current[0])) firstCell[tileId] = [col, row];
        }
        const rats = ratKeys();
        const maps = mapColors();
        for (const [col, row, room] of hull()) {
          const key = col + "," + row;
          const cell = document.createElement("div");
          cell.className = "ioc-cell";
          const tileId = player.boat[key];
          if (tileId && view.tiles[tileId]) {
            cell.classList.add("ioc-cell-tile");
            cell.style.background = tileColor(view.tiles[tileId]);
          } else {
            cell.style.background = view.board.rooms[room].css;
            const mapColour = maps.get(key);
            if (rats.has(key)) cell.appendChild(markNode(RAT_MARK));
            else if (mapColour) {
              cell.style.color = view.board.colours[mapColour].css;
              cell.appendChild(markNode(MAP_MARK));
            }
          }
          boat.appendChild(cell);
        }
        const stats = document.createElement("div");
        stats.className = "ioc-rival-stats";
        const add = (text, key, text2) => {
          const item = document.createElement("span");
          item.textContent = text;
          describe(item, key, { zh: text2.zh, en: text2.en }, true);
          stats.appendChild(item);
        };
        add("🐟 " + player.fish, "rival_fish_" + playerId, { zh: "对手的鱼。", en: "Rival fish." });
        add("🧺 " + (player.permanent_baskets - player.baskets_used) + "/" + player.permanent_baskets, "rival_baskets_" + playerId, { zh: "对手的永久篮子（今日可用/总数）。", en: "Rival permanent baskets (available today / total)." });
        add("✋ " + player.hand_count, "rival_hand_" + playerId, { zh: "对手的手牌数。", en: "Rival hand size." });
        add("📘 " + player.lesson_count, "rival_lessons_" + playerId, { zh: "对手的个人课程卡数。", en: "Rival private lesson cards." });
        add("🐈 " + player.placed.length, "rival_tiles_" + playerId, { zh: "对手船上的板块数。", en: "Tiles on the rival's boat." });
        card.append(head, boat, stats);
        box.appendChild(card);
      });
      byId("RivalInfo").textContent = view.order.length - 1 + (lang() === "en" ? " rivals" : " 位对手");
    }

    function cardNode(cardId, options) {
      const card = view.cards[cardId];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ioc-card ioc-card-" + (card.kind === "public_lesson" ? "public" : card.kind);
      button.disabled = Boolean(options.disabled);
      button.setAttribute("aria-pressed", options.selected ? "true" : "false");
      const head = document.createElement("div");
      head.className = "ioc-card-head";
      const kind = document.createElement("span");
      kind.className = "ioc-card-kind";
      kind.textContent = pick(KIND_LABELS[card.kind]);
      const cost = document.createElement("span");
      cost.className = "ioc-card-cost";
      cost.textContent = card.cost + " 🐟";
      head.append(kind, cost);
      const name = document.createElement("div");
      name.className = "ioc-card-name";
      name.textContent = card.name;
      const text = document.createElement("div");
      text.className = "ioc-card-text";
      text.textContent = pick(card.text);
      button.append(head, name, text);
      describe(button, "card_" + cardId, {
        zh: pick(KIND_LABELS[card.kind]) + "「" + card.name + "」，费用 " + card.cost + " 条鱼。效果：" + card.text.zh,
        en: pick(KIND_LABELS[card.kind]) + ' "' + card.name + '", cost ' + card.cost + " fish. Effect: " + card.text.en,
      }, true);
      if (options.onClick) button.addEventListener("click", options.onClick);
      return button;
    }

    function actionButton(label, handler, primary) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (primary) button.className = "ioc-primary";
      button.disabled = inFlight;
      button.addEventListener("click", handler);
      return button;
    }

    function renderCards() {
      const title = byId("CardsTitle");
      const hint = byId("CardsHint");
      const box = byId("Cards");
      box.replaceChildren();
      let actions = document.getElementById("isleOfCatsActions");
      if (!actions) {
        actions = document.createElement("div");
        actions.id = "isleOfCatsActions";
        actions.className = "ioc-actions";
        box.after(actions);
      }
      actions.replaceChildren();
      const mine = me();
      const phase = view.phase;

      if (phase === "explore_draft" && !view.draft.finished) {
        title.textContent = lang() === "en" ? "Draft" : "轮抽";
        hint.textContent = lang() === "en" ? "Pick 2 cards, the rest are passed on." : "选 2 张牌保留，其余传给下家。";
        const hand = view.draft.my_hand;
        const done = view.draft.done[view.you];
        hand.forEach((cardId) => {
          const selected = sel.draft.includes(cardId);
          box.appendChild(cardNode(cardId, {
            selected: selected,
            disabled: done || inFlight,
            onClick: () => {
              if (sel.draft.includes(cardId)) sel.draft = sel.draft.filter((id) => id !== cardId);
              else if (sel.draft.length < 2) sel.draft = sel.draft.concat(cardId);
              render();
            },
          }));
        });
        if (!done && can("draft_pick")) {
          actions.appendChild(actionButton(
            (lang() === "en" ? "Keep " : "保留 ") + sel.draft.length + "/2",
            () => send("draft_pick", { cards: sel.draft.slice() }),
            true,
          ));
        } else if (done) {
          const note = document.createElement("span");
          note.className = "ioc-hint";
          note.textContent = lang() === "en" ? "Waiting for the other players." : "等待其他玩家选择。";
          actions.appendChild(note);
        }
      } else if (phase === "explore_buy" && !mine.bought) {
        title.textContent = lang() === "en" ? "Buy cards" : "购买卡牌";
        hint.textContent = lang() === "en" ? "Tap the cards you want to keep." : "点击想保留的牌，再确认购买。";
        const picks = view.draft.my_picks;
        picks.forEach((cardId) => {
          const selected = sel.buy.includes(cardId);
          box.appendChild(cardNode(cardId, {
            selected: selected,
            disabled: inFlight,
            onClick: () => {
              if (sel.buy.includes(cardId)) sel.buy = sel.buy.filter((id) => id !== cardId);
              else sel.buy = sel.buy.concat(cardId);
              render();
            },
          }));
        });
        const cost = sel.buy.reduce((total, cardId) => total + view.cards[cardId].cost, 0);
        if (can("buy_cards")) {
          const buy = actionButton(
            (lang() === "en" ? "Buy " : "购买 ") + sel.buy.length + (lang() === "en" ? " for " : " 张，共 ") + cost + " 🐟",
            () => send("buy_cards", { cards: sel.buy.slice() }),
            true,
          );
          buy.disabled = inFlight || cost > mine.fish;
          actions.appendChild(buy);
        }
      } else if (phase === "rescue_declare" && view.current === view.you) {
        title.textContent = lang() === "en" ? "Declare rescue cards" : "声明救援卡";
        hint.textContent = lang() === "en" ? "Rescue cards give baskets and speed." : "救援卡提供篮子与速度。";
        const rescueCards = view.hand.filter((cardId) => view.cards[cardId].kind === "rescue");
        rescueCards.forEach((cardId) => {
          const selected = sel.declare.includes(cardId);
          box.appendChild(cardNode(cardId, {
            selected: selected,
            disabled: inFlight,
            onClick: () => {
              if (sel.declare.includes(cardId)) sel.declare = sel.declare.filter((id) => id !== cardId);
              else sel.declare = sel.declare.concat(cardId);
              render();
            },
          }));
        });
        if (can("declare_rescue")) {
          actions.appendChild(actionButton(
            (lang() === "en" ? "Declare " : "声明 ") + sel.declare.length + (lang() === "en" ? " card(s)" : " 张"),
            () => send("declare_rescue", { cards: sel.declare.slice() }),
            true,
          ));
        }
      } else {
        title.textContent = lang() === "en" ? "Your cards" : "你的手牌";
        hint.textContent = lang() === "en" ? "Anytime cards can be played at any time." : "紫色即时卡可以随时打出。";
        if (!view.hand.length) {
          const empty = document.createElement("span");
          empty.className = "ioc-muted";
          empty.textContent = lang() === "en" ? "No cards in hand." : "手牌为空。";
          box.appendChild(empty);
        }
        view.hand.forEach((cardId) => {
          const card = view.cards[cardId];
          const playable = card.kind === "anytime" && can("play_anytime")
            || (card.kind === "treasure" || card.kind === "oshax") && can("play_card") && view.current === view.you;
          box.appendChild(cardNode(cardId, {
            selected: sel.takes && sel.takes.card === cardId,
            disabled: !playable,
            onClick: () => onHandCard(cardId, card),
          }));
        });
        if (view.lessons.length) {
          const label = document.createElement("div");
          label.className = "ioc-hint";
          label.textContent = (lang() === "en" ? "Your private lessons: " : "你的个人课程：") + view.lessons.length;
          box.appendChild(label);
        }
        if (phase === "rescue" && view.current === view.you && can("pass_rescue") && !sel.placing) {
          actions.appendChild(actionButton(lang() === "en" ? "Pass" : "放弃营救", () => send("pass_rescue"), false));
        }
        if (phase === "rare_finds" && view.current === view.you && can("pass_rare_finds") && !sel.takes) {
          actions.appendChild(actionButton(lang() === "en" ? "Pass" : "放弃", () => send("pass_rare_finds"), false));
        }
      }
      if (view.pending && view.pending.player === view.you && view.pending.kind === "map_bonus") {
        const note = document.createElement("span");
        note.className = "ioc-hint";
        note.textContent = lang() === "en"
          ? "Your cat covered a matching treasure map: take a common treasure or skip."
          : "你的猫咪覆盖了同色藏宝地图：可以取 1 块普通宝藏，或跳过。";
        actions.appendChild(note);
        Object.keys(view.board.common_shapes).forEach((shape) => {
          if (!(view.common_pool[shape] > 0)) return;
          const button = document.createElement("button");
          button.type = "button";
          button.className = "ioc-mini-button";
          button.appendChild(miniTile({ id: "map_" + shape, kind: "common", colour: null, cells: view.board.common_shapes[shape] }, 12));
          button.disabled = inFlight || Boolean(sel.placing);
          button.addEventListener("click", () => {
            startPlacing({ id: "map_" + shape, kind: "common", colour: null, cells: view.board.common_shapes[shape] }, "map", { shape: shape });
            render();
          });
          actions.appendChild(button);
        });
        if (can("skip_map_treasure")) {
          actions.appendChild(actionButton(lang() === "en" ? "Skip" : "跳过", () => send("skip_map_treasure"), false));
        }
      }
    }

    function renderLog() {
      const log = byId("Log");
      log.replaceChildren();
      (view.log || []).slice(-40).forEach((entry) => {
        const item = document.createElement("li");
        item.textContent = "D" + entry.day + " · " + entry.text;
        log.appendChild(item);
      });
      byId("LogCount").textContent = "(" + (view.log || []).length + ")";
    }

    function render() {
      if (!view) return;
      if (view.phase === "lessons" && !sel.choice && can("choose_public_colour")) {
        const entry = (view.public_lessons || []).find(
          (item) => item.owner === view.you && item.needs_colour && item.colour === null,
        );
        if (entry) {
          openChoice(
            (lang() === "en" ? "Choose a colour for " : "为公共课程选择颜色：") + view.cards[entry.card].name,
            Object.keys(view.board.colours).map((colour) => ({ label: colourLabel(colour), value: colour })),
            (colour) => { sel.choice = null; send("choose_public_colour", { card: entry.card, colour: colour }); },
          );
          return;
        }
      }
      const pending = view.pending;
      if (pending && pending.player === view.you && pending.kind === "place_tile" && !sel.placing && view.tiles[pending.tile]) {
        startPlacing(view.tiles[pending.tile], "bag", null);
      }
      renderStatus();
      renderBoat();
      renderLegend();
      renderPlaceBar();
      renderIsland();
      renderRivals();
      renderCards();
      renderLog();
      renderOverlay();
      hintWidget.refresh();
      panel.querySelectorAll("[" + ATTRIBUTE + "][tabindex]").forEach((node) => { node.dataset.iocTip = node.getAttribute(ATTRIBUTE); });
    }

    // -------------------------------------------------------------- actions

    function resetSelection() {
      sel = { draft: [], buy: [], declare: [], placing: null, takes: null, choice: null };
    }

    function send(type, fields) {
      if (!can(type)) return;
      hideTooltip();
      inFlight = true;
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 6000);
      sendAction(Object.assign({ type: type, step: view.step }, fields || {}));
      resetSelection();
      render();
    }

    function supplyChoices(source, shapes) {
      if (source === "rare") {
        return Object.keys(view.rare_pool).filter((shape) => view.rare_pool[shape].length)
          .map((shape) => ({
            label: (lang() === "en" ? "Rare treasure" : "稀有宝藏") + " ×" + view.rare_pool[shape].length,
            value: { source: "rare", shape: shape },
            tile: view.tiles[view.rare_pool[shape][0]],
          }));
      }
      if (source === "oshax") {
        return view.oshax_pool.map((tileId) => ({
          label: "Oshax",
          value: { source: "oshax", shape: tileId },
          tile: view.tiles[tileId],
        }));
      }
      const allowed = shapes || Object.keys(view.board.common_shapes);
      return allowed.filter((shape) => (view.common_pool[shape] || 0) > 0).map((shape) => ({
        label: (lang() === "en" ? "Common treasure" : "普通宝藏") + " ×" + view.common_pool[shape],
        value: { source: "common", shape: shape },
        tile: { id: "preview_" + shape, kind: "common", colour: null, cells: view.board.common_shapes[shape] },
      }));
    }

    const TREASURE_OPTIONS = {
      take_rare: [{ label: { zh: "获得 1 块稀有宝藏", en: "Take 1 rare treasure" }, source: "rare", need: 1, pay: 0 }],
      take_rare_or_2common: [
        { label: { zh: "获得 1 块稀有宝藏", en: "Take 1 rare treasure" }, source: "rare", need: 1, pay: 0 },
        { label: { zh: "获得 2 块普通宝藏", en: "Take 2 common treasures" }, source: "common", need: 2, pay: 0 },
      ],
      take_2_common: [{ label: { zh: "获得 2 块普通宝藏", en: "Take 2 common treasures" }, source: "common", need: 2, pay: 0 }],
      take_2_small_or_pay_2common: [
        { label: { zh: "获得 2 块小型宝藏", en: "Take 2 small treasures" }, source: "common", need: 2, pay: 0, shapes: ["common_1", "common_2"] },
        { label: { zh: "支付 1 条鱼获得 2 块普通宝藏", en: "Pay 1 fish for 2 common treasures" }, source: "common", need: 2, pay: 1 },
      ],
      take_3_common: [{ label: { zh: "获得 3 块普通宝藏", en: "Take 3 common treasures" }, source: "common", need: 3, pay: 0 }],
      take_small: [{ label: { zh: "获得 1 块小型宝藏", en: "Take 1 small treasure" }, source: "common", need: 1, pay: 0, shapes: ["common_1", "common_2"] }],
    };

    function openChoice(title, items, onPick, options) {
      sel.choice = Object.assign({ title: title, items: items, onPick: onPick, selected: [] }, options || {});
      render();
    }

    function beginTake(cardId, option) {
      sel.takes = { card: cardId, need: option.need, pay: option.pay, source: option.source, shapes: option.shapes || null, takes: [] };
      promptTakeTile();
    }

    function promptTakeTile() {
      const takes = sel.takes;
      const items = supplyChoices(takes.source, takes.shapes);
      if (!items.length) {
        openChoice(
          lang() === "en" ? "Nothing left to take" : "没有可取的宝藏",
          [{ label: lang() === "en" ? "Cancel" : "取消", value: null }],
          () => { sel.takes = null; render(); },
        );
        return;
      }
      openChoice(
        (lang() === "en" ? "Choose a tile (" : "选择板块（") + takes.takes.length + "/" + takes.need + "）",
        items,
        (value) => {
          sel.choice = null;
          if (!value) { sel.takes = null; render(); return; }
          if (value.source === "oshax") {
            openChoice(
              lang() === "en" ? "Which family does the Oshax join?" : "奥沙克斯加入哪个家族？",
              Object.keys(view.board.colours).map((colour) => ({
                label: colourLabel(colour),
                value: colour,
              })),
              (colour) => {
                sel.choice = null;
                const tile = view.tiles[value.shape];
                startPlacing(tile, "take", { source: "oshax", shape: value.shape, colour: colour });
                render();
              },
            );
            return;
          }
          const tile = value.source === "rare"
            ? view.tiles[view.rare_pool[value.shape][0]]
            : { id: "preview_" + value.shape, kind: "common", colour: null, cells: view.board.common_shapes[value.shape] };
          startPlacing(tile, "take", { source: value.source, shape: value.shape });
          render();
        },
      );
    }

    function confirmPlacement() {
      const placing = sel.placing;
      if (!placing) return;
      const cells = ghostCells();
      if (placementProblem(cells)) return;
      const payload = cells.map(([col, row]) => [col, row]);
      if (placing.source === "rescue") {
        send("rescue", { tile: placing.extra.tileId, cells: payload });
      } else if (placing.source === "map") {
        send("take_map_treasure", { shape: placing.extra.shape, cells: payload });
      } else if (placing.source === "bag") {
        send("place_pending", { cells: payload });
      } else if (placing.source === "take") {
        sel.takes.takes.push({
          source: placing.extra.source,
          shape: placing.extra.shape,
          colour: placing.extra.colour,
          cells: payload,
        });
        sel.placing = null;
        if (sel.takes.takes.length >= sel.takes.need) {
          const takes = sel.takes;
          const body = { card: takes.card, takes: takes.takes.map((take) => {
            const entry = { source: take.source, shape: take.shape, cells: take.cells };
            if (take.colour) entry.colour = take.colour;
            return entry;
          }) };
          if (takes.pay) body.pay = takes.pay;
          send("play_card", body);
        } else {
          promptTakeTile();
          render();
        }
      }
    }

    function onHandCard(cardId, card) {
      if (card.kind === "anytime") {
        openAnytime(cardId, card);
        return;
      }
      if (card.kind === "oshax") {
        beginTake(cardId, { source: "oshax", need: 1, pay: 0 });
        return;
      }
      if (card.kind === "treasure") {
        const options = TREASURE_OPTIONS[card.effect] || [];
        openChoice(
          (lang() === "en" ? "Play " : "打出 ") + card.name,
          options.map((option) => ({ label: pick(option.label), value: option })),
          (option) => { sel.choice = null; beginTake(cardId, option); },
        );
      }
    }

    function openAnytime(cardId, card) {
      const effect = card.effect;
      if (effect === "fish_per_cat_colour") {
        openChoice(
          lang() === "en" ? "Pick a colour" : "选择颜色",
          Object.keys(view.board.colours).map((colour) => ({ label: colourLabel(colour), value: colour })),
          (colour) => { sel.choice = null; send("play_anytime", { card: cardId, colour: colour }); },
        );
        return;
      }
      if (effect === "move_cats") {
        const items = view.fields.left.concat(view.fields.right).map((tileId) => ({
          label: pick(view.board.colours[view.tiles[tileId].colour]),
          value: tileId,
          tile: view.tiles[tileId],
        }));
        openChoice(
          lang() === "en" ? "Move up to 3 cats to the other field" : "选择最多 3 只猫咪移到另一侧",
          items,
          (values) => { sel.choice = null; send("play_anytime", { card: cardId, tiles: values }); },
          { multi: 3, confirmLabel: { zh: "移动", en: "Move" } },
        );
        return;
      }
      if (effect === "lessons_for_basket") {
        const items = view.lessons.map((lessonId) => ({ label: view.cards[lessonId].name, value: lessonId }));
        openChoice(
          lang() === "en" ? "Discard 2 lesson cards" : "弃掉 2 张课程卡",
          items,
          (values) => { sel.choice = null; send("play_anytime", { card: cardId, cards: values }); },
          { multi: 2, confirmLabel: { zh: "弃掉", en: "Discard" } },
        );
        return;
      }
      if (effect === "treasures_for_basket") {
        const items = me().placed.filter((tileId) => ["rare", "common"].includes(view.tiles[tileId].kind))
          .map((tileId) => ({ label: view.tiles[tileId].kind === "rare" ? (lang() === "en" ? "Rare treasure" : "稀有宝藏") : (lang() === "en" ? "Common treasure" : "普通宝藏"), value: tileId, tile: view.tiles[tileId] }));
        openChoice(
          lang() === "en" ? "Discard 2 treasures from your boat" : "弃掉船上的 2 块宝藏",
          items,
          (values) => { sel.choice = null; send("play_anytime", { card: cardId, tiles: values }); },
          { multi: 2, confirmLabel: { zh: "弃掉", en: "Discard" } },
        );
        return;
      }
      openChoice(
        (lang() === "en" ? "Play " : "打出 ") + card.name + "？",
        [{ label: lang() === "en" ? "Play" : "打出", value: true }],
        () => { sel.choice = null; send("play_anytime", { card: cardId }); },
      );
    }

    // -------------------------------------------------------------- overlay

    let overlayCollapsed = false;

    function closeOverlay() {
      sel.choice = null;
      render();
    }

    function renderChoice(overlay) {
      const choice = sel.choice;
      const dialog = document.createElement("div");
      dialog.className = "ioc-dialog";
      const head = document.createElement("div");
      head.className = "ioc-dialog-head";
      const title = document.createElement("h3");
      title.textContent = choice.title;
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = lang() === "en" ? "Close" : "关闭";
      close.addEventListener("click", closeOverlay);
      head.append(title, close);
      dialog.appendChild(head);
      const list = document.createElement("div");
      list.className = "ioc-choice-list";
      choice.items.forEach((item) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ioc-choice";
        const selected = choice.selected.includes(item.value);
        button.setAttribute("aria-pressed", selected ? "true" : "false");
        if (item.tile) button.appendChild(miniTile(item.tile, 12));
        const label = document.createElement("span");
        label.textContent = " " + item.label;
        button.appendChild(label);
        button.addEventListener("click", () => {
          if (choice.multi) {
            if (choice.selected.includes(item.value)) choice.selected = choice.selected.filter((value) => value !== item.value);
            else if (choice.selected.length < choice.multi) choice.selected = choice.selected.concat([item.value]);
            render();
          } else {
            choice.onPick(item.value);
          }
        });
        list.appendChild(button);
      });
      dialog.appendChild(list);
      if (choice.multi) {
        const confirm = actionButton(pick(choice.confirmLabel) + " " + choice.selected.length + "/" + choice.multi, () => choice.onPick(choice.selected.slice()), true);
        confirm.disabled = inFlight || choice.selected.length === 0;
        dialog.appendChild(confirm);
      }
      overlay.replaceChildren(dialog);
      overlay.classList.remove("hidden");
    }

    function lessonLabel(cardId) {
      const card = view.cards[cardId];
      if (!card) return String(cardId);
      return pick(card.text) || card.name;
    }

    function scoreRows(entry) {
      const rows = [];
      rows.push([lang() === "en" ? "Cat families" : "猫咪家族", entry.family_points]);
      entry.families.forEach((family) => {
        rows.push([colourLabel(family.colour) + " ×" + family.size, family.points, true]);
      });
      rows.push([(lang() === "en" ? "Rare treasures ×" : "稀有宝藏 ×") + entry.rare, entry.rare_points]);
      rows.push([lang() === "en" ? "Private lessons" : "个人课程", entry.lesson_points]);
      entry.lessons.forEach((lesson) => {
        rows.push([lessonLabel(lesson.card), lesson.points, true]);
      });
      rows.push([lang() === "en" ? "Public lessons" : "公共课程", entry.public_points]);
      entry.public_lessons.forEach((lesson) => {
        rows.push([lessonLabel(lesson.card), lesson.points, true]);
      });
      rows.push([(lang() === "en" ? "Visible rats ×" : "可见老鼠 ×") + entry.visible_rats, -entry.rat_penalty]);
      rows.push([(lang() === "en" ? "Unfilled rooms ×" : "未填满房间 ×") + entry.unfilled_rooms.length, -entry.room_penalty]);
      return rows;
    }

    function renderDayEnd(overlay) {
      const summary = view.day_summary;
      if (!summary) return;
      const dialog = document.createElement("div");
      dialog.className = "ioc-dialog";
      const head = document.createElement("div");
      head.className = "ioc-dialog-head";
      const title = document.createElement("h3");
      title.textContent = (lang() === "en" ? "Day " : "第 ") + summary.day + (lang() === "en" ? " is over" : " 天结束");
      const hide = document.createElement("button");
      hide.type = "button";
      hide.textContent = lang() === "en" ? "View board" : "查看船板";
      hide.addEventListener("click", dockOverlay);
      head.append(title, hide);
      dialog.appendChild(head);
      const note = document.createElement("p");
      note.textContent = (lang() === "en" ? "Cats left on the island: " : "留在岛上的猫咪：") + summary.cats_left;
      dialog.appendChild(note);
      const rows = document.createElement("div");
      rows.className = "ioc-day-rows";
      view.order.forEach((playerId) => {
        const info = summary.players[playerId];
        const row = document.createElement("div");
        row.className = "ioc-day-row";
        const name = document.createElement("span");
        name.appendChild(markerNode(playerId));
        const label = document.createElement("span");
        label.textContent = " " + info.name + (view.players[playerId].ready ? (lang() === "en" ? " ✓" : " ✓") : "");
        name.appendChild(label);
        const stats = document.createElement("span");
        stats.textContent = "🐈 " + info.rescued + " · 🐟 " + info.fish + " · ✋ " + info.hand;
        row.append(name, stats);
        rows.appendChild(row);
      });
      dialog.appendChild(rows);
      if (can("next_day")) {
        dialog.appendChild(actionButton(lang() === "en" ? "Next day" : "下一天", () => send("next_day"), true));
      } else {
        const waiting = document.createElement("p");
        waiting.className = "ioc-score-note";
        waiting.textContent = lang() === "en" ? "Waiting for every player to continue." : "等待所有玩家确认。";
        dialog.appendChild(waiting);
      }
      overlay.replaceChildren(dialog);
      overlay.classList.remove("hidden");
    }

    function renderFinal(overlay) {
      const dialog = document.createElement("div");
      dialog.className = "ioc-dialog";
      const head = document.createElement("div");
      head.className = "ioc-dialog-head";
      const title = document.createElement("h3");
      title.textContent = lang() === "en" ? "Final scoring" : "终局计分";
      const hide = document.createElement("button");
      hide.type = "button";
      hide.textContent = lang() === "en" ? "View board" : "查看船板";
      hide.addEventListener("click", dockOverlay);
      head.append(title, hide);
      dialog.appendChild(head);
      const grid = document.createElement("div");
      grid.className = "ioc-score-grid";
      view.order.slice().sort((a, b) => view.scores[b].total - view.scores[a].total).forEach((playerId) => {
        const entry = view.scores[playerId];
        const card = document.createElement("div");
        card.className = "ioc-score-card";
        const name = document.createElement("h4");
        name.appendChild(markerNode(playerId));
        const label = document.createElement("span");
        label.textContent = view.players[playerId].name + (view.winners.includes(playerId) ? (lang() === "en" ? " — winner" : " — 获胜") : "");
        name.appendChild(label);
        card.appendChild(name);
        const rows = document.createElement("div");
        rows.className = "ioc-score-rows";
        scoreRows(entry).forEach(([label2, value, sub]) => {
          const left = document.createElement("span");
          left.textContent = label2;
          if (sub) left.className = "ioc-score-sub";
          const right = document.createElement("span");
          right.textContent = String(value);
          rows.append(left, right);
        });
        const totalLeft = document.createElement("span");
        totalLeft.className = "ioc-score-total";
        totalLeft.textContent = (lang() === "en" ? "Total" : "总分") + " · 🐟 " + entry.fish;
        const totalRight = document.createElement("span");
        totalRight.className = "ioc-score-total";
        totalRight.textContent = String(entry.total);
        rows.append(totalLeft, totalRight);
        card.appendChild(rows);
        grid.appendChild(card);
      });
      dialog.appendChild(grid);
      if (view.phase === "final_review" && can("confirm_end")) {
        dialog.appendChild(actionButton(lang() === "en" ? "Confirm" : "确认", () => send("confirm_end"), true));
      } else if (view.phase === "final_review") {
        const waiting = document.createElement("p");
        waiting.className = "ioc-score-note";
        waiting.textContent = lang() === "en" ? "Waiting for every player to confirm." : "等待所有玩家确认。";
        dialog.appendChild(waiting);
      }
      overlay.replaceChildren(dialog);
      overlay.classList.remove("hidden");
    }

    function renderOverlay() {
      const overlay = byId("Overlay");
      if (sel.choice) {
        renderChoice(overlay);
        return;
      }
      if (overlayCollapsed) {
        overlay.classList.add("hidden");
        overlay.replaceChildren();
        return;
      }
      if (view.phase === "day_end") {
        renderDayEnd(overlay);
        return;
      }
      if (view.phase === "final_review" || view.phase === "game_over") {
        renderFinal(overlay);
        return;
      }
      overlay.classList.add("hidden");
      overlay.replaceChildren();
    }

    function reopenButton() {
      if (!overlayCollapsed) return null;
      if (!(view.phase === "day_end" || view.phase === "final_review" || view.phase === "game_over")) return null;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ioc-chip";
      button.textContent = lang() === "en" ? "Summary" : "查看结算";
      button.addEventListener("click", () => { overlayCollapsed = false; render(); });
      return button;
    }

    function appendReopen() {
      const reopen = reopenButton();
      if (reopen) byId("Status").appendChild(reopen);
    }

    function dockOverlay() {
      overlayCollapsed = true;
      render();
      appendReopen();
    }

    // ------------------------------------------------------------------ hints
    let roomCellsCache = null;

    const HINT_LEVELS = {
      first: { zh: "优先", en: "Do first" },
      next: { zh: "建议", en: "Recommended" },
      optional: { zh: "可选", en: "Optional" },
      watch: { zh: "注意", en: "Watch out" },
    };

    function sentence(text, language) {
      const trimmed = String(text || "").trim().replace(/[。.]$/, "");
      return trimmed ? trimmed + (language === "en" ? "." : "。") : "";
    }

    function familyPoints(size) {
      if (size < 3) return 0;
      const table = view.board.family_scores || {};
      if (table[String(size)]) return table[String(size)];
      return 40 + 5 * (size - 10);
    }

    function roomCells() {
      if (!roomCellsCache || roomCellsCache.view !== view) {
        const map = {};
        hull().forEach(([col, row, room]) => {
          if (!map[room]) map[room] = [];
          map[room].push([col, row]);
        });
        roomCellsCache = { view: view, map: map };
      }
      return roomCellsCache.map;
    }

    function evaluateBoat(boat) {
      const unique = [...new Set(Object.keys(boat).map((key) => boat[key]))];
      const neighbours = {};
      unique.forEach((tileId) => { neighbours[tileId] = new Set(); });
      Object.keys(boat).forEach((key) => {
        const [col, row] = key.split(",").map(Number);
        const tileId = boat[key];
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
          const other = boat[(col + dx) + "," + (row + dy)];
          if (other && other !== tileId) neighbours[tileId].add(other);
        });
      });
      const colourOf = {};
      let rare = 0;
      unique.forEach((tileId) => {
        const tile = view.tiles[tileId];
        if (!tile) return;
        if (tile.kind === "rare") rare += 1;
        if (tile.kind === "cat" || tile.kind === "oshax") colourOf[tileId] = tile.colour;
      });
      const seen = new Set();
      const families = {};
      let familyTotal = 0;
      Object.keys(colourOf).forEach((tileId) => {
        if (seen.has(tileId)) return;
        const colour = colourOf[tileId];
        const stack = [tileId];
        seen.add(tileId);
        let size = 0;
        while (stack.length) {
          const current = stack.pop();
          size += 1;
          neighbours[current].forEach((other) => {
            if (seen.has(other) || colourOf[other] !== colour) return;
            seen.add(other);
            stack.push(other);
          });
        }
        families[colour] = Math.max(families[colour] || 0, size);
        familyTotal += familyPoints(size);
      });
      let rats = 0;
      view.board.rats.forEach(([col, row]) => { if (!boat[col + "," + row]) rats += 1; });
      const cells = roomCells();
      const unfilled = [];
      (view.board.room_order || []).forEach((roomId) => {
        const missing = (cells[roomId] || []).filter(([col, row]) => !boat[col + "," + row]).length;
        if (missing) unfilled.push({ roomId: roomId, missing: missing });
      });
      return {
        families: families,
        familyTotal: familyTotal,
        rare: rare,
        rats: rats,
        unfilled: unfilled,
        total: familyTotal + 3 * rare - rats - 5 * unfilled.length,
      };
    }

    function orientations(cells) {
      const seen = new Set();
      const result = [];
      let current = normalise(cells);
      for (let flip = 0; flip < 2; flip += 1) {
        let rotated = current;
        for (let turn = 0; turn < 4; turn += 1) {
          const key = rotated.map((cell) => cell.join(",")).sort().join("|");
          if (!seen.has(key)) { seen.add(key); result.push(rotated); }
          rotated = normalise(rotateCells(rotated));
        }
        current = normalise(flipCells(current));
      }
      return result;
    }

    function withTile(boat, tile, cells) {
      const next = Object.assign({}, boat);
      cells.forEach(([col, row]) => { next[col + "," + row] = tile.id; });
      return next;
    }

    function bestPlacement(tile) {
      const boat = me().boat;
      const before = evaluateBoat(boat);
      const anchors = hull();
      let best = null;
      orientations(tile.cells.map((cell) => [cell[0], cell[1]])).forEach((shape) => {
        anchors.forEach(([col, row]) => {
          const cells = shape.map(([x, y]) => [col + x, row + y]);
          if (placementProblem(cells)) return;
          const after = evaluateBoat(withTile(boat, tile, cells));
          const gain = after.total - before.total;
          if (!best || gain > best.gain) best = { tile: tile, cells: cells, gain: gain, before: before, after: after };
        });
      });
      return best;
    }

    function placementReason(option, language) {
      const en = language === "en";
      const parts = [];
      const before = option.before;
      const after = option.after;
      const colour = option.tile.colour;
      const name = colourLabel(colour, language);
      if (colour && after.familyTotal > before.familyTotal) {
        const size = after.families[colour] || 0;
        const grown = before.families[colour] || 0;
        const points = after.familyTotal - before.familyTotal;
        parts.push({ points: points, text: size >= 3 && grown < 3
          ? (en
            ? "Starts a family of " + size + " " + name + " cats, +" + points + " points"
            : "新凑成 " + size + " 只" + name + "家族，+" + points + " 分")
          : (en
            ? "Grows your " + name + " family to " + size + " cats, +" + points + " points"
            : "把" + name + "家族扩到 " + size + " 只，+" + points + " 分") });
      }
      if (after.rare > before.rare) {
        const gained = 3 * (after.rare - before.rare);
        parts.push({ points: gained, text: en ? "Rare treasure, +" + gained + " points" : "稀有宝藏 +" + gained + " 分" });
      }
      if (after.rats < before.rats) {
        const covered = before.rats - after.rats;
        parts.push({ points: covered, text: en
          ? "Covers " + covered + " rat(s) and saves " + covered + " point(s)"
          : "盖住 " + covered + " 只老鼠，少扣 " + covered + " 分" });
      }
      if (after.unfilled.length < before.unfilled.length) {
        const filled = before.unfilled.length - after.unfilled.length;
        parts.push({ points: 5 * filled, text: en
          ? "Fills " + filled + " room(s) and saves 5 points each"
          : "填满 " + filled + " 个房间，每个少扣 5 分" });
      }
      const maps = mapColors();
      option.cells.forEach(([col, row]) => {
        const mapColour = maps.get(col + "," + row);
        if (mapColour && colour && mapColour === colour) {
          parts.push({ points: 1, text: en
            ? "Covers a matching treasure map for one common treasure now"
            : "盖住同色藏宝图，马上得 1 块普通宝藏" });
        }
      });
      if (!parts.length) {
        return sentence(en ? "It fits, but scores nothing yet" : "放得下，但暂时不加分", language);
      }
      parts.sort((first, second) => second.points - first.points);
      return sentence(parts[0].text, language);
    }

    function basketValue(card) {
      return (card.baskets || []).reduce((total, basket) => total + (basket.type === "broken" ? basket.count / 2 : basket.count), 0);
    }

    function scoreCard(cardId, language) {
      const en = language === "en";
      const card = view.cards[cardId];
      const fish = me().fish;
      const text = sentence(pickIn(card.text, language), language);
      let value = 0;
      let reason = "";
      if (card.kind === "rescue") {
        const baskets = basketValue(card);
        value = 3 * baskets + 0.4 * (card.speed || 0) - 0.3 * card.cost;
        reason = en
          ? baskets + " more basket(s) and speed " + (card.speed || 0) + "."
          : "多 " + baskets + " 个篮子，速度 " + (card.speed || 0) + "。";
      } else if (card.kind === "lesson" || card.kind === "public_lesson") {
        value = 4 - 0.2 * card.cost;
        reason = (en ? "Scores at the end: " : "终局计分：") + text;
      } else if (card.kind === "treasure" || card.kind === "oshax") {
        value = 3 - 0.2 * card.cost;
        reason = (en ? "Play during rare finds: " : "稀有发现时打出：") + text;
      } else {
        value = 2.5 - 0.2 * card.cost;
        reason = (en ? "Play any time: " : "随时可以打出：") + text;
      }
      if (card.cost > fish) {
        value -= 5;
        reason = en
          ? "It costs " + card.cost + " 🐟 and you have " + fish + " 🐟, so you cannot afford it."
          : "它要 " + card.cost + " 🐟，你只有 " + fish + " 🐟，买不起。";
      }
      return {
        id: cardId,
        name: pickIn({ zh: card.name_zh || card.name, en: card.name }, language),
        kind: card.kind,
        label: pickIn(KIND_LABELS[card.kind], language) || "",
        cost: card.cost,
        value: value,
        reason: reason,
      };
    }

    function freeBaskets(player) {
      return player.permanent_baskets - player.baskets_used + player.regular_baskets + Math.floor(player.broken_baskets / 2);
    }

    function buildHints(language) {
      const en = language === "en";
      const items = [];
      const tips = [];
      const add = (level, title, reason) => { if (title) items.push({ level: level, title: title, reason: reason || "" }); };
      const quote = (text) => (en ? "“" + text + "”" : "「" + text + "」");
      const cardName = (card) => (en ? card.label + " card " + quote(card.name) : card.label + quote(card.name));
      const score = (cardId) => scoreCard(cardId, language);
      const mine = me();
      const fish = mine.fish;
      const baskets = freeBaskets(mine);
      const now = evaluateBoat(mine.boat);
      const phase = view.phase;
      const myTurn = view.current === view.you && !view.passed.includes(view.you);
      const pending = view.pending && view.pending.player === view.you ? view.pending : null;

      if (pending && pending.kind === "map_bonus") {
        let best = null;
        Object.keys(view.board.common_shapes).forEach((shape) => {
          if (!((view.common_pool[shape] || 0) > 0)) return;
          const tile = { id: "map_" + shape, kind: "common", colour: null, cells: view.board.common_shapes[shape] };
          const found = bestPlacement(tile);
          if (found && (!best || found.gain > best.gain)) best = Object.assign({ shape: shape }, found);
        });
        if (best && best.gain > 0) {
          add("first", en ? "Take a common treasure and place it on your boat" : "取一块普通宝藏放到船上", placementReason(best, language));
        } else {
          add("next", en ? "Tap Skip" : "点「跳过」", en
            ? "It would not cover a rat or fill a room."
            : "拿它既盖不住老鼠，也填不满房间。");
        }
      } else if (pending && pending.kind === "place_tile") {
        const tile = view.tiles[pending.tile];
        const best = tile ? bestPlacement(tile) : null;
        if (best) {
          add("first", en ? "Place the drawn tile on your boat" : "把抽到的板块放到船上", placementReason(best, language));
        } else {
          add("first", en ? "Tap Return to box" : "点「放回盒子」", en
            ? "This tile does not fit, and returning it to the box costs nothing."
            : "这块板块放不下，放回盒子不会扣分。");
        }
      } else if (phase === "explore_draft" && can("draft_pick")) {
        const scored = view.draft.my_hand.map(score).sort((a, b) => b.value - a.value);
        scored.slice(0, 2).forEach((card) => add("first", (en ? "Keep the " : "保留") + cardName(card), card.reason));
        scored.slice(2, 4).forEach((card) => add("optional", (en ? "You could also keep the " : "也可以保留") + cardName(card), card.reason));
        if (!scored.some((card) => card.kind === "rescue")) {
          add("watch", en ? "No rescue card in this hand" : "这手牌没有救援卡", en
            ? "Without baskets you cannot rescue cats."
            : "没有篮子就救不了猫。");
        }
      } else if (phase === "explore_buy" && can("buy_cards")) {
        const reserve = Math.min(baskets, 2) * 3;
        let budget = fish - reserve;
        const affordable = view.draft.my_picks.map(score).filter((card) => card.cost <= fish).sort((a, b) => b.value - a.value);
        const chosen = [];
        affordable.forEach((card) => {
          if (chosen.length < 3 && card.cost <= budget) { chosen.push(card); budget -= card.cost; }
        });
        if (chosen.length) {
          chosen.forEach((card, index) => add(index === 0 ? "first" : "next",
            (en ? "Buy the " : "购买") + cardName(card) + (en ? " (" + card.cost + " 🐟)" : "（" + card.cost + " 🐟）"),
            card.reason));
        } else {
          add("next", en ? "You can skip buying cards this round" : "这一轮可以不买牌", en
            ? "Save your fish: each cat costs 3–5 🐟."
            : "留鱼给营救，每只猫要 3–5 🐟。");
        }
        view.draft.my_picks.map(score).filter((card) => !chosen.includes(card)).forEach((card) => {
          add("optional", (en ? "Pass on the " : "放弃") + cardName(card), card.reason);
        });
      } else if (phase === "lessons") {
        const entry = (view.public_lessons || []).find((item) => item.owner === view.you && item.needs_colour && !item.colour);
        if (entry) {
          const counts = {};
          Object.keys(mine.boat).forEach((key) => {
            const tile = view.tiles[mine.boat[key]];
            if (tile && tile.kind === "cat") counts[tile.colour] = (counts[tile.colour] || 0) + 1;
          });
          const best = Object.keys(view.board.colours).map((colour) => ({ colour: colour, count: counts[colour] || 0 }))
            .sort((a, b) => b.count - a.count)[0];
          const colour = colourLabel(best.colour, language);
          const condition = sentence(pickIn(view.cards[entry.card].text, language), language);
          add("first",
            en ? "Pick " + colour + " for the public lesson" : "给公共课程选" + colour,
            en
              ? "You have the most " + colour + " cats (" + best.count + "), so you are most likely to score: " + condition
              : "你的" + colour + "猫最多（" + best.count + " 只），最可能满足：" + condition);
        } else {
          add("next", en ? "Nothing to do in the lesson phase" : "课程阶段不用操作", en
            ? "Lesson cards are played automatically."
            : "课程卡会自动打出。");
        }
      } else if (phase === "rescue_declare" && myTurn && can("declare_rescue")) {
        const cats = view.fields.left.length + view.fields.right.length;
        const affordable = Math.min(Math.floor(fish / 3), cats);
        const need = Math.max(0, affordable - baskets);
        const rescueCards = view.hand.filter((id) => view.cards[id].kind === "rescue").map(score).sort((a, b) => b.value - a.value);
        const declare = rescueCards.slice(0, need);
        if (declare.length) {
          declare.forEach((card, index) => add(index === 0 ? "first" : "next",
            (en ? "Declare the " : "声明") + cardName(card),
            en
              ? "You can rescue at most " + affordable + " cat(s) this round and still need " + need + " basket(s)."
              : "本轮最多救 " + affordable + " 只猫，还差 " + need + " 个篮子。"));
        } else {
          add("next", en ? "You can declare no rescue card" : "可以不声明救援卡", en
            ? "You already have " + baskets + " basket(s), enough to rescue " + Math.min(baskets, affordable) + " cat(s)."
            : "你现有 " + baskets + " 个篮子，够救 " + Math.min(baskets, affordable) + " 只猫。");
        }
        add("watch", en ? "Every declared card is discarded when the round ends" : "声明的牌本轮结束都会弃置", en
          ? "Declare only what you need; unused cards are discarded too."
          : "只声明够用的数量，没用到的也会弃。");
      } else if (phase === "rescue" && myTurn) {
        if (sel.placing) {
          const problem = placementProblem(ghostCells());
          if (problem) {
            add("watch", en ? "The current spot does not fit" : "当前位置放不下", en
              ? "Tap the boat for another spot, or rotate or flip the tile."
              : "点船板换个位置，或旋转、翻转板块。");
          } else {
            add("first", en ? "Tap Place to confirm" : "点「放置」确认", en
              ? "The previewed spot is legal."
              : "预览位置合法。");
          }
        } else {
          const options = [];
          [["left", 3], ["right", 5]].forEach(([side, cost]) => {
            if (fish < cost || baskets < 1) return;
            view.fields[side].forEach((tileId) => {
              const tile = view.tiles[tileId];
              const best = tile ? bestPlacement(tile) : null;
              if (best) options.push({ side: side, cost: cost, tile: tile, best: best });
            });
          });
          options.sort((a, b) => (b.best.gain - a.best.gain) || (a.cost - b.cost));
          options.slice(0, 3).forEach((option, index) => {
            add(index === 0 ? "first" : "next",
              en
                ? "Rescue the " + colourLabel(option.tile.colour, language) + " cat from the " + (option.side === "left" ? "left" : "right") + " field (" + option.cost + " 🐟, " + option.tile.cells.length + " squares)"
                : "营救" + (option.side === "left" ? "左侧" : "右侧") + "区域的" + colourLabel(option.tile.colour, language) + "猫（" + option.cost + " 🐟，" + option.tile.cells.length + " 格）",
              placementReason(option.best, language));
          });
          if (!options.length) {
            const why = baskets < 1
              ? (en ? "You have no usable basket." : "你没有可用篮子。")
              : fish < 3
                ? (en ? "You only have " + fish + " 🐟, not enough to rescue a cat." : "你只有 " + fish + " 🐟，不够救猫。")
                : (en ? "No cat on the fields fits your boat." : "场上没有能放下的猫。");
            add("first", en ? "Tap Pass to end your rescues this round" : "点「放弃」结束本轮营救", why);
          } else {
            add("optional", en ? "Tap Pass once you have rescued enough" : "救够就点「放弃」", en
              ? "Each turn allows " + view.turn_allowed + " rescue(s), so wait for your turn."
              : "每次行动只能救 " + view.turn_allowed + " 只，轮到你时再救。");
          }
        }
      } else if (phase === "rare_finds" && myTurn) {
        const playable = view.hand.filter((id) => ["treasure", "oshax"].includes(view.cards[id].kind));
        if (playable.length) {
          playable.forEach((cardId) => {
            const card = view.cards[cardId];
            add("next",
              en
                ? "Play the " + pickIn(KIND_LABELS[card.kind], language) + " card " + quote(card.name)
                : "打出" + pickIn(KIND_LABELS[card.kind], language) + "「" + card.name + "」",
              sentence(pickIn(card.text, language), language));
          });
          add("optional", en ? "Or tap Pass" : "或者点「放弃」", en
            ? "Pass if no treasure is worth taking."
            : "没有值得拿的宝藏就放弃。");
        } else {
          add("first", en ? "Tap Pass" : "点「放弃」", en
            ? "You hold no treasure or Oshax card."
            : "你手里没有宝藏卡或奥沙克斯卡。");
        }
      } else if (phase === "day_end") {
        add("first", en ? "Tap Next day" : "点「下一天」", en
          ? "The next day starts once everyone confirms."
          : "全员确认后才进入下一天。");
      } else if (phase === "final_review" || phase === "game_over") {
        add("first", en ? "Tap Confirm" : "点「确认」", en
          ? "Final scoring starts once everyone has confirmed."
          : "全员确认后进入终局计分。");
      } else {
        add("next", en ? "Waiting for the other players" : "等待其他玩家", en
          ? "There is nothing for you to do right now."
          : "现在没有需要你操作的行动。");
      }

      if (can("play_anytime")) {
        view.hand.filter((id) => view.cards[id].kind === "anytime").slice(0, 2).forEach((cardId) => {
          add("optional",
            en ? "Play the anytime card " + quote(view.cards[cardId].name) : "打出即时卡「" + view.cards[cardId].name + "」",
            sentence(pickIn(view.cards[cardId].text, language), language));
        });
      }

      const largest = Math.max(0, ...Object.values(now.families));
      if (largest > 0 && largest < 3) {
        tips.push(en
          ? "Place cats next to the same colour; a family needs 3."
          : "贴着同色猫放，凑够 3 只才有家族分。");
      }
      if (now.rats >= 3) {
        tips.push(en
          ? now.rats + " rats are still visible, and each costs 1 point."
          : "还有 " + now.rats + " 只老鼠没盖住，每只扣 1 分。");
      }
      const nearly = now.unfilled.filter((room) => room.missing <= 2);
      if (nearly.length) {
        const room = view.board.rooms[nearly[0].roomId];
        const roomName = en ? room.name : room.name_zh;
        tips.push(en
          ? "“" + roomName + "” is " + nearly[0].missing + " square(s) from full, which saves 5 points."
          : "「" + roomName + "」只差 " + nearly[0].missing + " 格填满，填满少扣 5 分。");
      }
      if (view.day < 5 && fish >= 15) {
        tips.push(en
          ? "Fish left over go to waste: every 3–5 fish rescues one cat."
          : "鱼留太多会浪费，每 3–5 条鱼就能救 1 只猫。");
      }
      return { now: now, items: items, tips: tips };
    }

    function hintSummary(now, language) {
      const en = language === "en";
      const mine = me();
      const lines = [];
      lines.push(en
        ? "Day " + view.day + " of 5 · " + pickIn(PHASES[view.phase], language)
        : "第 " + view.day + " 天 / 共 5 天 · " + pickIn(PHASES[view.phase], language));
      lines.push(en
        ? "You have 🐟 " + mine.fish + " and " + freeBaskets(mine) + " usable basket(s)"
        : "你有 🐟 " + mine.fish + "，可用篮子 " + freeBaskets(mine) + " 个");
      const familyText = Object.keys(now.families).map((colour) => colourLabel(colour, language) + " " + now.families[colour]).join(en ? ", " : "、") || (en ? "no cats yet" : "还没有猫");
      lines.push(en
        ? "On the boat: " + familyText + " · rats " + now.rats + " · unfilled rooms " + now.unfilled.length + " · rare treasures " + now.rare
        : "船上：" + familyText + " · 老鼠 " + now.rats + " · 未填满房间 " + now.unfilled.length + " · 稀有宝藏 " + now.rare);
      return lines;
    }

    // The shared Hint dialog supplies the chrome; this only builds the body.
    function hintHtml(language) {
      if (!view) {
        return "<p>" + esc(language === "en" ? "Waiting for the game state…" : "正在等待游戏状态…") + "</p>";
      }
      const data = buildHints(language);
      const summary = hintSummary(data.now, language).map((line) => "<li>" + esc(line) + "</li>").join("");
      const items = data.items.map((entry) => {
        const level = HINT_LEVELS[entry.level] || HINT_LEVELS.optional;
        return '<li class="ioc-hint-item ioc-hint-' + esc(entry.level) + '">'
          + '<span class="ioc-hint-level">' + esc(pickIn(level, language)) + "</span>"
          + "<strong>" + esc(entry.title) + "</strong>"
          + (entry.reason ? "<p>" + esc(entry.reason) + "</p>" : "")
          + "</li>";
      }).join("");
      const tips = data.tips.length
        ? '<ul class="ioc-hint-tips">' + data.tips.map((line) => "<li>" + esc(line) + "</li>").join("") + "</ul>"
        : "";
      return '<ul class="ioc-hint-summary">' + summary + "</ul>"
        + '<ol class="ioc-hint-list">' + items + "</ol>"
        + tips;
    }

    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      onOpen: () => { explain?.exit(); help?.close(); hideTooltip(); },
      render: (language) => hintHtml(language === "en" ? "en" : "zh"),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    // -------------------------------------------------------------- tooltip

    function hideTooltip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTooltip(node) {
      const text = explanations[node?.dataset.iocTip]?.[lang()];
      if (!text || explain?.isActive()) return;
      const tooltip = byId("Tooltip");
      tooltip.textContent = text;
      tooltip.classList.remove("hidden");
      const bounds = node.getBoundingClientRect();
      const box = tooltip.getBoundingClientRect();
      tooltip.style.left = Math.max(10, Math.min(window.innerWidth - box.width - 10, bounds.left)) + "px";
      tooltip.style.top = Math.max(10, Math.min(window.innerHeight - box.height - 10, bounds.bottom + 6)) + "px";
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }

    // ---------------------------------------------------------------- wiring

    function syncRoom(room) {
      if (room?.game_type !== GAME_ID) {
        explain?.exit();
        help?.close();
        hintWidget.close();
        hideTooltip();
        return;
      }
      if (room.room_id !== activeRoom || room.status === "lobby") {
        activeRoom = room.room_id;
        view = null;
        inFlight = false;
        overlayCollapsed = false;
        resetSelection();
        byId("Lobby").classList.toggle("hidden", room.status !== "lobby");
        byId("Table").classList.toggle("hidden", room.status === "lobby");
      }
    }

    function renderState(data) {
      if (!data?.view || data.game_type !== GAME_ID) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && data.room_id !== currentRoomState.room_id) return;
      activeRoom = data.room_id;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      clearTimeout(requestTimer);
      inFlight = false;
      hideTooltip();
      const previousStep = view?.step;
      view = data.view;
      if (previousStep !== view.step) {
        const placing = placingStillValid(sel.placing) ? sel.placing : null;
        const takes = placing && placing.source === "take" ? sel.takes : null;
        resetSelection();
        sel.placing = placing;
        sel.takes = takes;
      }
      if (view.phase !== "day_end" && view.phase !== "final_review" && view.phase !== "game_over") overlayCollapsed = false;
      render();
      appendReopen();
    }

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain?.exit(); hideTooltip(); help?.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hideTooltip(); explain?.toggle(); });
    byId("Boat").addEventListener("click", (event) => {
      const cell = event.target.closest("[data-ioc-cell]");
      if (!cell || !sel.placing) return;
      const [col, row] = cell.dataset.iocCell.split(",").map(Number);
      sel.placing.anchor = { col: col, row: row };
      render();
    });
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest("[data-ioc-tip]");
      if (node && !node.contains(event.relatedTarget)) showTooltip(node);
    });
    panel.addEventListener("pointerout", (event) => {
      const node = event.target.closest("[data-ioc-tip]");
      if (node && !node.contains(event.relatedTarget)) hideTooltip();
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest("[data-ioc-tip]");
      if (node) showTooltip(node);
    });
    panel.addEventListener("focusout", hideTooltip);
    document.addEventListener("pointerdown", (event) => {
      if (!panel.contains(event.target) || explain?.isActive()) return;
      suppressClick = false;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, touch: event.pointerType === "touch" };
    }, true);
    document.addEventListener("pointermove", (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (gesture?.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (!gesture.moved && gesture.touch) {
        const node = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-ioc-tip]");
        if (node && panel.contains(node)) showTooltip(node);
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    document.addEventListener("click", (event) => {
      if (!suppressClick || !panel.contains(event.target)) return;
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (document.querySelector("dialog[open]")) return;
        hideTooltip();
        if (sel.choice) { closeOverlay(); return; }
        if (sel.placing) { sel.placing = null; render(); return; }
        if (view && !overlayCollapsed && (view.phase === "day_end" || view.phase === "final_review" || view.phase === "game_over")) {
          dockOverlay();
        }
        return;
      }
      if (!sel.placing) return;
      const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (moves[event.key]) {
        event.preventDefault();
        nudge(moves[event.key][0], moves[event.key][1]);
      } else if (event.key === "r" || event.key === "R") {
        sel.placing.cells = normalise(rotateCells(sel.placing.cells));
        render();
      } else if (event.key === "f" || event.key === "F") {
        sel.placing.cells = normalise(flipCells(sel.placing.cells));
        render();
      } else if (event.key === "Enter") {
        confirmPlacement();
      }
    });
    window.addEventListener("scroll", hideTooltip, true);
    window.addEventListener("resize", () => { if (view) { renderBoat(); renderLegend(); } });
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => {
      if (!inFlight) return;
      clearTimeout(requestTimer);
      inFlight = false;
      render();
    });
    window.renderIsleOfCatsGameState = renderState;
    window.showIsleOfCatsHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) {
        explain?.exit();
        help?.close();
        hintWidget.close();
        hideTooltip();
        overlayCollapsed = false;
        resetSelection();
        byId("Overlay").classList.add("hidden");
      }
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== "lobby") {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
