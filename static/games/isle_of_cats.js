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
            zh: "<h3>五个阶段</h3><p><strong>捕鱼</strong>：每人获得 20 条鱼(🐟)。<strong>探索</strong>：每人发 7 张牌，每次选 2 张保留并把其余传给下家（第 1、3、5 天向左，第 2、4 天向右），三轮之后收到最后 1 张。接着按牌左上角的费用付费保留想用的牌，其余进入弃牌堆。<strong>阅读课程</strong>：手牌中的课程卡必须在这个阶段打出，个人课程背面朝上，公共课程正面朝上并由打出者指定颜色。<strong>营救猫咪</strong>：按顺位背面声明救援卡，全部翻开后按速度总和重排顺位，再轮流营救。<strong>稀有发现</strong>：轮流打出宝藏卡或奥沙克斯卡。</p><h3>每天结束</h3><p>未获救的猫咪移出游戏，未领取的宝藏保留，维什之船前进 1 格，首位玩家移到顺位末尾，永久篮子翻回可用面。所有玩家确认后进入下一天。</p>",
            en: "<h3>Five phases</h3><p><strong>Fishing</strong> gives everyone 20 fish (🐟). <strong>Explore</strong> deals seven cards, and you keep two and pass the rest (left on days 1, 3 and 5, right on days 2 and 4) three times before keeping the last card. You then pay the cost printed in the corner for the cards you want and discard the rest. <strong>Read lessons</strong> is the only moment lesson cards can be played, with private lessons face down and public lessons face up with a colour chosen by the player who played them. <strong>Rescue cats</strong> starts with everyone declaring rescue cards face down in turn order, revealing them together, reordering by total speed and then rescuing in turn. <strong>Rare finds</strong> lets you take turns playing treasure or Oshax cards.</p><h3>End of day</h3><p>Unrescued cats leave the game, unclaimed treasures stay below the island, Vesh's boat advances one space, the first player moves to the back of the turn order and permanent baskets flip back. The next day starts once everyone has confirmed.</p>",
          },
        },
        {
          id: "rescue",
          label: { zh: "营救与放置", en: "Rescue & placement" },
          html: {
            zh: "<h3>篮子</h3><p>每救 1 只猫需要 1 个篮子和对应的鱼，左侧区域 3 条，右侧区域 5 条。永久篮子每天可用 1 次，普通篮子只能用一次，2 个损坏篮子可以合成 1 个普通篮子。营救阶段结束时，本轮声明的救援卡无论是否使用都会弃置。</p><h3>放置</h3><p>第一块板块可以放在船内任意位置，之后每块必须至少与一块已有板块正交相邻，斜角不算相邻。板块可以旋转和翻转，不能重叠、不能越出船体、必须整块放下。放不下就不能营救这只猫。</p><h3>藏宝地图</h3><p>猫咪颜色与藏宝地图(🗺)颜色相同并覆盖该格时，立即获得 1 块普通宝藏并必须立刻放置。每张地图只能触发一次。</p><h3>稀有发现</h3><p>宝藏卡让你从供应区取稀有宝藏或普通宝藏。奥沙克斯卡让你取 1 只奥沙克斯，放置时必须立即指定它加入哪个颜色的家族。</p>",
            en: "<h3>Baskets</h3><p>Every cat needs one basket plus fish, three for the left field and five for the right. Permanent baskets work once a day, regular baskets work once, and two broken baskets combine into one regular basket. Every rescue card declared this round is discarded when the phase ends, whether it was used or not.</p><h3>Placement</h3><p>The first tile goes anywhere on the boat and every later tile must touch an existing tile orthogonally, since diagonals never count. Tiles may be rotated and flipped, cannot overlap, cannot leave the hull and must be placed whole. If a tile does not fit you cannot rescue that cat.</p><h3>Treasure maps</h3><p>Covering a treasure map (🗺) with a cat of the same colour immediately gives one common treasure that must be placed at once. Each map triggers only once.</p><h3>Rare finds</h3><p>Treasure cards take rare or common treasures from the supply. An Oshax card takes one Oshax, and you choose which cat family it joins when you place it.</p>",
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
      bypass: ["#isleOfCatsHelpBtn", "#isleOfCatsExplainBtn"],
    }) : null;

    const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const pick = (pair) => (pair ? (pair[lang()] ?? pair.zh ?? pair.en ?? "") : "");
    const colourLabel = (colour) => {
      const info = (view && view.board.colours[colour]) || {};
      return lang() === "en" ? (info.name || colour) : (info.name_zh || colour);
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

    function renderBoat() {
      const boat = byId("Boat");
      boat.replaceChildren();
      boat.classList.toggle("ioc-boat-zoomed", zoomed);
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
      for (const [col, row, room] of hull()) {
        const key = col + "," + row;
        const cell = document.createElement("div");
        cell.className = "ioc-cell";
        cell.dataset.iocCell = key;
        const tileId = mine.boat[key];
        if (tileId && view.tiles[tileId]) {
          const tile = view.tiles[tileId];
          cell.classList.add("ioc-cell-tile");
          cell.style.background = tileColor(tile);
          const right = mine.boat[(col + 1) + "," + row];
          const down = mine.boat[col + "," + (row + 1)];
          if (right !== tileId || down !== tileId) cell.classList.add("ioc-cell-tile-edge");
          const first = firstCell[tileId];
          if (first && first[0] === col && first[1] === row) {
            cell.textContent = tileEmoji(tile);
            cell.classList.add("ioc-cell-emoji");
          }
        } else {
          cell.classList.add("ioc-cell-room");
          cell.style.background = view.board.rooms[room].css;
          const first = firsts[room];
          if (first && first[0] === col && first[1] === row && view.board.rooms[room].icon) {
            cell.textContent = view.board.rooms[room].icon;
            cell.classList.add("ioc-cell-room-icon");
          }
          if (rats.has(key)) {
            cell.textContent = "🐀";
            cell.classList.add("ioc-cell-rat");
          }
          const mapColour = maps.get(key);
          if (mapColour) {
            cell.textContent = "🗺";
            cell.style.color = view.board.colours[mapColour].css;
            cell.classList.add("ioc-cell-map");
          }
          if (ghostKeys.has(key)) cell.classList.add(problem ? "ioc-cell-ghost-bad" : "ioc-cell-ghost-ok");
          if (sel.placing) cell.classList.add("ioc-cell-selectable");
        }
        boat.appendChild(cell);
      }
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
        zoomButton.addEventListener("click", () => { zoomed = !zoomed; render(); });
        byId("BoatInfo").after(zoomButton);
      }
      zoomButton.textContent = zoomed ? (lang() === "en" ? "Fit" : "适应") : (lang() === "en" ? "Zoom" : "放大");
      zoomButton.setAttribute("aria-pressed", zoomed ? "true" : "false");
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
      add("←", () => { sel.placing.anchor.col -= 1; render(); }, "", "place_left", { zh: "把板块向左移动一格。", en: "Move the tile one square left." });
      add("↑", () => { sel.placing.anchor.row -= 1; render(); }, "", "place_up", { zh: "把板块向上移动一格。", en: "Move the tile one square up." });
      add("↓", () => { sel.placing.anchor.row += 1; render(); }, "", "place_down", { zh: "把板块向下移动一格。", en: "Move the tile one square down." });
      add("→", () => { sel.placing.anchor.col += 1; render(); }, "", "place_right", { zh: "把板块向右移动一格。", en: "Move the tile one square right." });
      const place = add(lang() === "en" ? "Place" : "放置", confirmPlacement, "ioc-primary");
      place.disabled = Boolean(problem) || inFlight;
      add(lang() === "en" ? "Cancel" : "取消", () => { sel.placing = null; render(); }, "ioc-cancel");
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
        const firsts = roomFirst();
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
            if (rats.has(key)) cell.textContent = "🐀";
            else if (maps.has(key)) cell.textContent = "🗺";
            else if (firsts[room] && firsts[room][0] === col && firsts[room][1] === row) cell.textContent = view.board.rooms[room].icon;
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
      renderPlaceBar();
      renderIsland();
      renderRivals();
      renderCards();
      renderLog();
      renderOverlay();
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

    byId("HelpBtn").addEventListener("click", () => { explain?.exit(); hideTooltip(); help?.open(); });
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
        sel.placing.anchor.col += moves[event.key][0];
        sel.placing.anchor.row += moves[event.key][1];
        event.preventDefault();
        render();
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
