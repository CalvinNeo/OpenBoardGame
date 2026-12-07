(function () {
  "use strict";

  const GAME_ID = "harmonies";
  const ATTRIBUTE = "data-harmonies-explain";
  const MARKERS = [["●", "#5a8260"], ["◆", "#b77e44"], ["▲", "#537c9b"], ["■", "#a86f84"]];
  const DIRECTIONS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const STACKS = {
    W: ["💧", "Water", "水域", "blue"], F: ["🌾", "Field", "田野", "yellow"],
    L1: ["🟤", "Trunk 1", "一层树干", "brown"], L2: ["🟤", "Trunk 2", "两层树干", "brown"],
    T1: ["🌿", "Tree 1", "一层树木", "green"], T2: ["🌿", "Tree 2", "两层树木", "green"], T3: ["🌿", "Tree 3", "三层树木", "green"],
    M1: ["⛰️", "Mountain 1", "一层山峰", "gray"], M2: ["⛰️", "Mountain 2", "两层山峰", "gray"], M3: ["⛰️", "Mountain 3", "三层山峰", "gray"],
    R: ["🏠", "Unfinished building", "未完成建筑", "red"], B: ["🏠", "Building 2", "完整建筑", "red"],
  };
  const HELP = {
    gameId: GAME_ID, compact: true, title: { zh: "自然和弦 · 基础版", en: "Harmonies · Base game" },
    basic: {
      win: { zh: "终局比较地形、动物与已激活自然之灵的总分，同分时动物方块较多者获胜。", en: "Score the most points from landscapes, animals and activated Nature's Spirits, breaking ties with animal cubes placed." },
      turn: { zh: "每回合选一组并逐枚放完三枚板块，可以在过程中领取一张动物卡并放置任意多个合法动物方块。", en: "Take one group of three tokens and place every token, optionally taking one Animal card and placing any number of animal cubes in between." },
      key: { zh: "让相同板块同时服务地形计分和多个栖息地，注意动物落点会永久锁住该格的堆叠。", en: "Reuse landscapes across several habitats while scoring terrain, remembering that each animal permanently prevents further stacking on its space." },
    },
    sections: [
      { id: "turn", label: { zh: "回合", en: "Turns" }, html: {
        zh: "<p>必做动作是从市场取一整组三枚板块，然后按任意顺序逐枚放完。每回合可额外领取至多一张动物卡，也可在取板块之前、放置之间或放完之后完成动物栖息地。点击 End turn 结束回合，只有板块全部放完才能结束。</p><p>市场的板块和卡牌在回合结束时补满。未完成的卡最多四张，完成的卡移至 Completed habitats 并释放名额。已领取的卡不能主动弃掉。所有人的地图、已选卡和摆放过程都是公开信息。</p><p>点选物品后原地确认，点击空白或 Escape 取消。地图始终完整显示，滑动用于滚动页面而不会落子。手机可用 Habitats 打开或收起卡牌浮窗，选中卡后浮窗自动收起以便查看地图。</p>",
        en: "<p>Take one entire group of three tokens and place them one at a time in any order. You may take at most one Animal card and settle animals before taking tokens, between token placements or afterwards. End turn becomes available only after all three tokens are placed.</p><p>Refill tokens and cards at the end of the turn. Keep at most four unfinished cards. Completed cards move aside and free a slot. You cannot discard an owned card. Landscapes, selected cards and each placement are public.</p><p>Select an item and confirm in place. Click empty space or press Escape to cancel. The entire map fits its container, so swiping scrolls the page without placing anything. On phones, Habitats opens a card dock. Selecting a card closes the dock so you can inspect the landscape.</p>" } },
      { id: "stack", label: { zh: "地形与堆叠", en: "Landscapes" }, html: {
        zh: "<p>六种板块是水域(💧)、岩石(⛰️)、树干(🟤)、树冠(🌿)、田野(🌾)和建筑(🏠)。任何颜色都能放在空格，但不能插入已有板块下面。岩石最多三层，树干最多两层，树冠可放在零至两层树干上。建筑可放在单枚树干、岩石或建筑上，形成两层完整建筑。水域和田野只能一层。已有动物方块的格子不能再加板块。</p><p>树木按一、二、三层分别得 1、3、7 分，纯树干零分。山峰同样得 1、3、7 分，但必须相邻至少另一座山峰。每片至少两格连通田野得 5 分，四格田野仍只是一片。完整建筑相邻格顶层至少有三种不同颜色才得 5 分，红色也算一种。</p><p>A 面只计算最佳河流。沿水域两点间的最短路计数，取所有最短路的最大长度，支流和闭环不能绕远。长度 1 至 6 依次得 0、2、5、8、11、15 分，之后每格加 4 分。B 面每座岛得 5 分，水域隔开的所有非水域格都属于岛，包括空格。没有水时也有一座岛。</p>",
        en: "<p>The six tokens are Water (💧), Rock (⛰️), Wood (🟤), Foliage (🌿), Field (🌾) and Building (🏠). Any color may occupy an empty space, never underneath an existing token. Stack at most three rocks or two wood tokens. Foliage may top zero, one or two wood tokens. Red may top one wood, rock or red token to make a two-token building. Water and fields never stack. A cube permanently blocks further stacking.</p><p>Trees of heights 1, 2 and 3 score 1, 3 and 7 points. Bare wood scores zero. Mountains score the same, but only beside another mountain. Each connected field of at least two tokens scores 5, regardless of its size. A complete building scores 5 only beside at least three different top-token colors, including red.</p><p>Side A scores only the best river. Use the longest of the shortest water paths between two spaces. Branches and loops cannot inflate the length. Lengths 1–6 score 0, 2, 5, 8, 11 and 15, then add 4 per extra space. Side B scores 5 per island. Every connected non-water area, including empty spaces, is an island. Without water there is one island.</p>" } },
      { id: "animals", label: { zh: "动物图案", en: "Habitats" }, html: {
        zh: "<p>动物(🐾)的栖息地显示在卡牌下方，金色小方块标记动物的实际落点，堆叠层数写在每格中。必须精确匹配所有格的颜色、高度与相对位置，可旋转六个方向。完整建筑的底层可为树干、岩石或建筑，效果相同。</p><p>选择自己的动物卡，再选地图上的合法落点，用 Rotate 调整方向。箭头能把图案移动到邻格。图案可以共用任何板块，包括已有其他动物的辅助格，但新动物自己的落点必须没有方块。动物一经放下永久保留，即使以后辅助格的地形改变也不移除。</p><p>每放一只动物，卡牌得分推进一格，显示的是累计分数而不是逐格相加。没有放动物得零分，未完成也没有扣分。最后一只动物放下后释放未完成卡名额。方块供应不受实体盒的 75 个限制。</p>",
        en: "<p>Each animal (🐾) card shows an exact habitat. A golden cube marks the space receiving the animal, and each terrain hex shows its required height. Match every color, height and relative position, rotating in six directions. Buildings accept any legal bottom token.</p><p>Select an owned card and a legal anchor on the map. Rotate changes orientation and the arrows move to neighboring spaces. Habitats may share every supporting token, even tokens holding other animals, but the new animal's anchor must have no cube. Placed animals stay forever, even if supporting landscapes change later.</p><p>Each placement advances the card's cumulative score. Do not add all track numbers. An untouched card scores zero and incomplete cards have no penalty. Finishing a card frees an unfinished-card slot. The cube supply is effectively unlimited.</p>" } },
      { id: "spirits", label: { zh: "自然之灵", en: "Spirits" }, html: {
        zh: "<p>自然之灵是基础盒内的可选进阶规则，默认关闭，不是 DLC。开启后每人私下获得两张，在自己的第一回合先选一张。未完成的自然之灵占四卡名额之一，但选择它不消耗本回合领取动物卡的机会。</p><p>匹配卡上的精确图案并放置自然之灵方块后，卡片完成并释放名额。只有放下方块才能取得它的额外加分，分数依据终局地图，而不是放下瞬间的地图计算。</p><p>狮子：每片 1 或 2 格田野加 2 分，至少 3 格加 10 分。蝴蝶：每片田野加 5 分。麋鹿：每棵二、三层树木加 4 分。猫头鹰：一、二、三层树木分别加 3、3、1 分。猫：每片完整建筑群加 4 分。鹳鸟：每片至少两栋完整建筑的群组加 6 分。公羊：每座二、三层山峰加 4 分。河狸：一、二、三层山峰分别加 3、3、1 分。蜻蜓：每片至少两格水域加 7 分。陆龟：每格水域加 2 分。自然之灵的山峰加分包括孤立山峰。</p>",
        en: "<p>Nature's Spirits are optional advanced rules from the base box, off by default, not DLC. Receive two private cards and choose one at the start of your first turn. An unfinished Spirit uses one of your four slots. Choosing it does not consume your optional Animal card.</p><p>Match its exact habitat and place its cube to complete the card and free the slot. A Spirit scores only after its cube is placed. Its bonus depends on the final landscape, not the landscape when activated.</p><p>Lion: 2 per field group of size 1 or 2, 10 per larger group. Butterfly: 5 per field group. Elk: 4 per height-2 or height-3 tree. Owl: 3, 3 or 1 per tree of height 1, 2 or 3. Cat: 4 per building group. Stork: 6 per building group of at least two. Ram: 4 per height-2 or height-3 mountain. Beaver: 3, 3 or 1 per mountain of height 1, 2 or 3. Dragonfly: 7 per water group of at least two. Tortoise: 2 per water token. Mountain Spirit bonuses include isolated mountains.</p>" } },
      { id: "end", label: { zh: "终局与单人", en: "End & solo" }, html: {
        zh: "<p>回合结束时若有玩家只剩最多两个空格，或需要补充板块但袋中不足，就触发最后一轮。继续到所有人回合数相同。每轮结束暂停，所有人点击 Next Round 才继续。终局列出每人各项地形、每张动物卡和自然之灵分数，所有人确认后 Room Control 才能 Play Again。总分同分比较已放动物方块数，自然之灵方块不算，再同分共同获胜。</p><p>单人市场只有三组板块和三张动物卡。每回合结束把未选六枚板块移出游戏，再从袋中补九枚。若本回合没领取动物卡，可在放完三枚板块后轮换一张市场卡，但轮换后本回合不能再领卡。</p><p>单人太阳(☀️)的分数门槛为 40、70、90、110、130、140、150、160，分别对应一至八颗。使用 A 面加一颗。未启用自然之灵加两颗，启用群组计分的自然之灵加一颗，按高度或数量计分的不加。界面会列出基础太阳和修正值。</p><p>仅含 2024 基础盒内容，不含 Pulse、Crescendo、促销卡或其他 DLC。</p>",
        en: "<p>Trigger the final round when a player ends a turn with at most two empty spaces or the bag cannot refill the market. Finish the round so everyone has equal turns. Every round pauses until all players select Next Round. Final results itemize landscapes, every Animal card and Spirits. Everyone must confirm before Room Control enables Play Again. Break tied totals by animal cubes placed, excluding Spirit cubes, then share victory.</p><p>Solo uses three token groups and three Animal cards. Discard the unchosen six tokens after every turn and draw nine new tokens. If you took no Animal card, you may cycle one market card after placing all three tokens. Cycling prevents taking a card later that turn.</p><p>Solo suns (☀️) use score thresholds 40, 70, 90, 110, 130, 140, 150 and 160 for one through eight suns. Add one for side A. Add two without Spirits, one with a group-scoring Spirit, or zero with a height/count Spirit. The result lists base suns and modifiers.</p><p>Only the 2024 base box is included. Pulse, Crescendo, promos and all other DLC are excluded.</p>" } },
    ],
  };

  function init() {
    const byId = (suffix) => document.getElementById("harmonies" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    panel.dataset.initialized = "true";
    const local = (zh, en) => window.obgHelpLang?.() === "en" ? en : zh;
    const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    let view = null;
    let activeRoom = null;
    let boardPlayer = null;
    let selected = null;
    let chosen = null;
    let rotation = 0;
    let rotationCenter = null;
    let offer = null;
    let inFlight = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let signature = null;
    let hintView = null;
    let hintLanguage = null;
    let hintModel = null;
    const explanations = {
      supply: { zh: "剩余板块数量和动物牌库张数。只显示数量，不公开袋内或牌库的未来顺序。市场在回合结束补充。", en: "Counts of tokens in the bag and Animal cards in the deck, never their future order. Refill the market at turn end." },
      landscape: { zh: "地图的空格能放任意颜色。树木和山峰最多三层，建筑恰好两层。动物或自然之灵方块会永久锁住落点。A 面计最佳河流，B 面计所有岛。", en: "Any color fits an empty space. Trees and mountains reach three tokens, buildings exactly two. Animal or Spirit cubes permanently block stacking. Side A scores the best river, side B all islands." },
      capacity: { zh: "最多同时持有四张未完成卡，包括未完成的自然之灵。完成一张就释放一个名额。手机点击 Habitats 查看浮动卡牌，选择卡牌后浮窗收起，不遮挡摆放。", en: "Keep at most four unfinished cards, including your unfinished Spirit. Completion frees a slot. On phones, Habitats opens a floating card dock. Selecting a card closes it for placement." },
      market: { zh: "每回合必须选取一整组三枚板块，不能混选不同组。然后按任意顺序逐枚放到自己的地图，期间可以完成动物。", en: "Once per turn, take all three tokens from a single group, never mixing groups. Place them in any order, optionally settling animals in between." },
      take_card: { zh: "每回合最多领取一张动物卡，未完成卡最多四张。可在取板块前或摆放之间领取。市场空位只在回合结束时补充。", en: "Take at most one Animal card each turn, keeping at most four unfinished cards. Take it before or between token placements. Refill the slot only at turn end." },
      end_turn: { zh: "先取并放完三枚板块才能结束。结束前可以继续领取本回合唯一一张动物卡或放置更多动物。市场会补满，若触发终局则完成这一轮。", en: "Take and place all three tokens before ending. You may still take your one Animal card or settle more animals first. Refill the market, finishing the current round if the end was triggered." },
      confirm: { zh: "确认当前预览后立即执行，不能撤回。点空白、Cancel 或 Escape 取消尚未执行的选择。", en: "Commit this preview immediately. Committed moves cannot be undone. Click empty space, Cancel or Escape to cancel an uncommitted choice." },
      rotate: { zh: "栖息地图案围绕几何中心旋转六十度，并吸附到最近的六角格。金色方块标记动物落点，每格地形与层数都必须精确匹配。单格板块不需要旋转。", en: "Rotate the habitat 60 degrees around its geometric center, snapping to the nearest hex. The golden cube marks the animal's anchor. Match every terrain and height exactly. Single tokens need no rotation." },
      move: { zh: "沿六角地图把当前预览移动到相邻格。只有所有条件满足才允许确认。", en: "Move the current preview to a neighboring hex. Confirmation is enabled only when every placement condition is satisfied." },
      review: { zh: "检查本轮每位玩家得分和变化。所有人确认后才继续，终局则需要所有人确认详细分数后才能 Play Again。", en: "Inspect each player's score and change this round. Everyone must acknowledge to continue, or confirm the final breakdown before Play Again." },
      cycle: { zh: "单人模式在放完三枚板块且本回合没有领动物卡时，可换掉一张市场卡。该动作每回合最多一次，之后不能再领取动物卡。", en: "In solo, after placing all three tokens without taking an Animal card, replace one market card once. You cannot take a card afterwards this turn." },
    };
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({ gameId: GAME_ID, attribute: "data-harmonies-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"), bypass: ["#harmoniesHintBtn", "#harmoniesHintDialog", "#harmoniesHelpBtn", "#harmoniesExplainBtn", "#harmoniesHabitatDockClose"] });
    const can = (kind) => Boolean(view?.legal_actions.includes(kind) && !inFlight);
    const cardName = (card) => local(card.zh, card.name);
    const playerById = (identity) => view?.players.find((player) => player.player_id === identity);
    const inspected = () => playerById(boardPlayer) || playerById(view?.you) || view?.players[0];

    function closeHint() {
      if (byId("HintDialog").open) byId("HintDialog").close();
      byId("HintBtn").setAttribute("aria-expanded", "false");
    }
    function renderHint() {
      const language = window.obgHelpLang?.() || "zh";
      if (!hintModel || hintView !== view || hintLanguage !== language) {
        hintModel = window.getHarmoniesHints(view, language);
        hintView = view;
        hintLanguage = language;
      }
      const body = byId("HintBody");
      const scroll = body.scrollTop;
      const paragraph = (content, className = "") => {
        const node = document.createElement("p");
        node.className = className;
        node.textContent = content;
        return node;
      };
      body.lang = language === "en" ? "en" : "zh-CN";
      body.replaceChildren(paragraph(hintModel.summary, "harmonies-hint-summary"));
      if (!socket.connected || inFlight) body.append(paragraph(local(
        !socket.connected ? "连接已断开，建议基于最后收到的状态，请重连后再行动。" : "行动正在确认，收到最新状态后会自动更新建议。",
        !socket.connected ? "Disconnected. Advice uses the last received state. Reconnect before acting." : "Your action is being confirmed. Advice refreshes when the new state arrives."), "harmonies-hint-notice"));
      if (hintModel.situation) body.append(paragraph(hintModel.situation, "harmonies-hint-situation"));
      if (hintModel.available.length) body.append(paragraph(local("现在可以做：", "Available now: ") + hintModel.available.join(" · "), "harmonies-hint-available"));
      if (hintModel.items.length) {
        const heading = document.createElement("h3");
        heading.textContent = local("建议优先级", "Suggested priorities");
        body.append(heading);
        const list = document.createElement("ol");
        list.className = "harmonies-hint-list";
        for (const item of hintModel.items) {
          const row = document.createElement("li");
          row.dataset.harmoniesHintType = item.action.type;
          const title = document.createElement("h4");
          title.textContent = item.title;
          row.append(title, ...item.reasons.map(reason => paragraph(reason)));
          list.append(row);
        }
        body.append(list);
      }
      body.append(...hintModel.notes.map(note => paragraph(note, "harmonies-hint-note")));
      byId("HintDialog").querySelectorAll("[data-harmonies-hint-lang]").forEach(control => {
        const active = control.dataset.harmoniesHintLang === language;
        control.setAttribute("aria-pressed", String(active));
        control.classList.toggle("is-active", active);
      });
      body.scrollTop = scroll;
    }
    function openHint() {
      explain.exit();
      help.close();
      hideTip();
      renderHint();
      if (!byId("HintDialog").open) byId("HintDialog").showModal();
      byId("HintBody").scrollTop = 0;
      byId("HintBtn").setAttribute("aria-expanded", "true");
    }

    function describe(node, key, text, tip = false) {
      if (text) explanations[key] = text;
      node.setAttribute(ATTRIBUTE, key);
      if (tip) {
        node.dataset.harmoniesTip = key;
        node.tabIndex = 0;
      }
      return node;
    }
    function button(text, callback, key = "confirm") {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = text;
      node.disabled = inFlight;
      describe(node, key);
      node.addEventListener("click", callback);
      return node;
    }
    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function clearSelection() {
      selected = null;
      chosen = null;
      offer = null;
      rotation = 0;
      rotationCenter = null;
    }
    function dock(open) {
      panel.querySelector(".harmonies-habitats").classList.toggle("is-docked", open);
      byId("HabitatDockBtn").setAttribute("aria-expanded", String(open));
    }
    function send(action) {
      if (!can(action.type)) return;
      inFlight = true;
      hideTip();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 8000);
      const payload = { room_id: activeRoom, action: { ...action, step: view.step } };
      if (typeof attachSkipValidation === "function") attachSkipValidation(payload);
      if (typeof recordActionLog === "function") recordActionLog(payload);
      socket.emit("game:action", payload);
      render();
    }
    function profile(stack) {
      const top = stack.at(-1);
      if (!top) return null;
      if (top === "green") return "T" + stack.length;
      if (top === "gray") return "M" + stack.length;
      if (top === "brown") return "L" + stack.length;
      if (top === "red") return stack.length === 2 ? "B" : "R";
      return top === "blue" ? "W" : "F";
    }
    function terrainText(kind) {
      const entry = STACKS[kind];
      return entry ? local(entry[2], entry[1]) + " (" + entry[0] + ")" : local("空格", "Empty space");
    }
    function colorFor(kind) {
      return view.catalog.tokens[STACKS[kind][3]].color;
    }
    function tokenNode(token, interactive = false) {
      const entry = view.catalog.tokens[token];
      const node = document.createElement(interactive ? "button" : "span");
      node.className = "harmonies-token";
      node.style.setProperty("--token-color", entry.color);
      node.textContent = entry.icon;
      node.setAttribute("aria-label", entry.name);
      describe(node, "token-" + token, { zh: entry.zh + " (" + entry.icon + ")。选择手中板块后点击地图上标记的合法格，再确认放置。", en: entry.name + " (" + entry.icon + "). Select a token in hand, choose a highlighted legal space and confirm." }, !interactive);
      if (interactive) {
        node.type = "button";
        node.disabled = !can("place_token") || !view.token_targets[token]?.length;
        node.setAttribute("aria-pressed", String(selected?.token === token));
        node.addEventListener("click", () => {
          boardPlayer = view.you;
          selected = selected?.token === token ? null : { token };
          chosen = null;
          offer = null;
          render();
        });
      }
      return node;
    }

    function patternSvg(card) {
      const sideB = view.config.side === "B";
      const points = card.pattern.map(([column, row, kind], index) => ({
        x: sideB ? 31.18 * (row + column / 2) : 27 * column,
        y: sideB ? 27 * column : 31.18 * (row + column / 2), kind, index }));
      const minX = Math.min(...points.map((point) => point.x)) - 20;
      const minY = Math.min(...points.map((point) => point.y)) - 20;
      const width = Math.max(...points.map((point) => point.x)) - minX + 20;
      const height = Math.max(...points.map((point) => point.y)) - minY + 20;
      return `<svg class="harmonies-pattern" viewBox="${minX} ${minY} ${width} ${height}" role="img" aria-label="${escape(card.pattern.map((entry) => terrainText(entry[2])).join(", "))}">${points.map(({ x: column, y: row, kind, index }) => {
        const entry = STACKS[kind];
        const hex = Array.from({ length: 6 }, (unused, corner) => {
          const angle = corner * Math.PI / 3 + (sideB ? Math.PI / 6 : 0);
          return `${column + 17 * Math.cos(angle)},${row + 17 * Math.sin(angle)}`;
        }).join(" ");
        const heightLabel = kind === "B" ? "2" : /[123]$/.test(kind) ? kind.at(-1) : "1";
        return `<polygon points="${hex}" fill="${colorFor(kind)}" fill-opacity=".24" stroke="${colorFor(kind)}" stroke-width="1.1"/><text x="${column}" y="${row - 1}" text-anchor="middle" font-size="13">${escape(entry[0])}</text><text x="${column}" y="${row + 11}" text-anchor="middle" fill="#294b40" font-size="8">${heightLabel}</text>${index === 0 ? `<rect x="${column + 7}" y="${row - 14}" width="8" height="8" rx="1.5" fill="#e5bd69" stroke="#8d672e" stroke-width="1.1"/>` : ""}`;
      }).join("")}</svg>`;
    }
    function cardDescription(card) {
      const habitat = card.pattern.map((entry, index) => (index === 0 ? local("动物落点：", "Cube anchor: ") : "") + terrainText(entry[2])).join(" → ");
      const rewards = card.spirit ? local(card.text_zh, card.en) : local("累计得分：", "Cumulative scores: ") + card.scores.join(" / ");
      return cardName(card) + " (" + card.icon + "). " + habitat + ". " + rewards + " " + local("图案可旋转六个方向，层数必须精确，金色方块标记落点。", "Rotate in six directions, match heights exactly. The golden cube marks the anchor.");
    }
    function cardNode(cardId, owned, callback, disabled = false) {
      const card = view.catalog.cards[cardId];
      const node = callback ? button("", callback, "card-" + cardId) : document.createElement("div");
      node.className = "harmonies-card";
      node.style.setProperty("--card-accent", colorFor(card.pattern[0][2]));
      const progress = owned?.placed || 0;
      const scores = card.spirit ? ["✧"] : card.scores;
      node.innerHTML = `<span class="harmonies-card-head"><span>${escape(cardName(card))}</span><span class="harmonies-card-animal" aria-hidden="true">${escape(card.icon)}</span></span>${patternSvg(card)}<span class="harmonies-card-track">${scores.map((score, index) => `<span class="${index < progress ? "is-scored" : ""}">${score}</span>`).join("")}</span><span class="harmonies-card-note">${card.spirit ? escape(local(card.text_zh, card.en)) : progress ? `${progress} / ${scores.length} · ${card.scores[progress - 1]} pts` : local("金色方块为动物落点", "Golden cube = anchor")}</span>`;
      describe(node, "card-" + cardId, cardDescription(card), !callback);
      if (callback) {
        node.disabled = disabled || inFlight;
        node.setAttribute("aria-pressed", String(selected?.card === cardId || offer?.card === cardId));
      }
      return node;
    }

    function boardGeometry() {
      const sideB = view.config.side === "B";
      const centers = view.coordinates.map(([column, row]) => sideB
        ? [Math.sqrt(3) * (row + column / 2), 1.5 * column]
        : [1.5 * column, Math.sqrt(3) * (row + column / 2)]);
      const radiusX = sideB ? Math.sqrt(3) / 2 : 1;
      const radiusY = sideB ? 1 : Math.sqrt(3) / 2;
      const left = Math.min(...centers.map((point) => point[0])) - radiusX - .07;
      const top = Math.min(...centers.map((point) => point[1])) - radiusY - .07;
      const width = Math.max(...centers.map((point) => point[0])) + radiusX + .07 - left;
      const height = Math.max(...centers.map((point) => point[1])) + radiusY + .07 - top;
      return { centers, radiusX, radiusY, left, top, width, height };
    }
    function chosenHabitat() {
      if (!selected?.card || chosen === null) return null;
      return view.habitats[selected.card]?.find((move) => move.cell === chosen && move.rotation === rotation) || null;
    }
    function previewPattern() {
      if (!selected?.card || chosen === null) return [];
      const [column, row] = view.coordinates[chosen];
      return view.catalog.cards[selected.card].pattern.map(([offsetColumn, offsetRow, kind]) => {
        let rotatedColumn = offsetColumn;
        let rotatedRow = offsetRow;
        for (let turn = 0; turn < rotation; turn += 1) [rotatedColumn, rotatedRow] = [-rotatedRow, rotatedColumn + rotatedRow];
        const cell = view.coordinates.findIndex((coordinate) => coordinate[0] === column + rotatedColumn && coordinate[1] === row + rotatedRow);
        return { cell, kind };
      });
    }
    function rotateHabitat(direction) {
      if (!selected?.card || chosen === null) return;
      const pattern = view.catalog.cards[selected.card].pattern;
      const offsets = (angle) => pattern.map(([column, row]) => {
        for (let turn = 0; turn < angle; turn += 1) [column, row] = [-row, column + row];
        return [column, row];
      });
      const centerOf = (points) => [0, 1].map((axis) => points.reduce((total, point) => total + point[axis], 0) / points.length);
      if (!rotationCenter) {
        const current = centerOf(offsets(rotation));
        rotationCenter = view.coordinates[chosen].map((coordinate, axis) => coordinate + current[axis]);
      }
      rotation = (rotation + direction + 6) % 6;
      const center = centerOf(offsets(rotation));
      const target = rotationCenter.map((coordinate, axis) => coordinate - center[axis]);
      let distance = Infinity;
      view.coordinates.forEach(([column, row], index) => {
        const deltaColumn = column - target[0];
        const deltaRow = row - target[1];
        const candidate = deltaColumn * deltaColumn + deltaRow * deltaRow + deltaColumn * deltaRow;
        if (candidate < distance - 0.000001) {
          distance = candidate;
          chosen = index;
        }
      });
      renderBoard();
      renderPlacement();
    }
    function validChoice() {
      if (chosen === null || !selected) return false;
      return selected.token ? view.token_targets[selected.token]?.includes(chosen) : Boolean(chosenHabitat());
    }
    function selectCell(cell) {
      if (!selected || inFlight || inspected()?.player_id !== view.you) return;
      chosen = cell;
      rotationCenter = null;
      if (selected.card) {
        const choices = view.habitats[selected.card]?.filter((move) => move.cell === cell) || [];
        if (!choices.some((move) => move.rotation === rotation) && choices.length) rotation = choices[0].rotation;
      }
      renderBoard();
      renderPlacement();
    }
    function renderBoard() {
      const owner = inspected();
      if (!owner) return;
      const board = byId("Board");
      const geometry = boardGeometry();
      board.classList.toggle("side-b", view.config.side === "B");
      board.style.aspectRatio = `${geometry.width} / ${geometry.height}`;
      byId("BoardTitle").textContent = owner.player_id === view.you ? "Your landscape" : owner.name + " · landscape";
      byId("BoardInfo").textContent = `Side ${view.config.side} · ${owner.empty} empty`;
      const own = owner.player_id === view.you;
      const targets = new Set(own && selected?.token ? view.token_targets[selected.token] || [] : own && selected?.card ? (view.habitats[selected.card] || []).map((move) => move.cell) : []);
      const pattern = new Map(previewPattern().map((entry) => [entry.cell, entry.kind]));
      board.replaceChildren(...owner.board.map((cell, index) => {
        const interactive = Boolean(selected && own);
        const node = interactive ? button("", () => selectCell(index), "cell-" + index) : document.createElement("div");
        node.className = "harmonies-cell";
        node.dataset.harmoniesCell = index;
        node.style.left = `${100 * (geometry.centers[index][0] - geometry.radiusX - geometry.left) / geometry.width}%`;
        node.style.top = `${100 * (geometry.centers[index][1] - geometry.radiusY - geometry.top) / geometry.height}%`;
        node.style.width = `${200 * geometry.radiusX / geometry.width}%`;
        node.style.height = `${200 * geometry.radiusY / geometry.height}%`;
        const ghost = own && selected?.token && chosen === index && targets.has(index);
        const shownStack = ghost ? [...cell.stack, selected.token] : cell.stack;
        const kind = profile(shownStack);
        node.classList.toggle("is-empty", !kind);
        node.classList.toggle("is-target", targets.has(index));
        node.classList.toggle("is-chosen", own && chosen === index);
        node.classList.toggle("is-pattern", own && pattern.has(index));
        node.classList.toggle("is-invalid", own && pattern.has(index) && profile(cell.stack) !== pattern.get(index));
        node.classList.toggle("is-ghost", Boolean(ghost));
        node.classList.toggle("is-recent", view.last_move?.player_id === owner.player_id && view.last_move.cell === index);
        if (kind) node.style.setProperty("--cell-color", colorFor(kind) + "4a");
        const animal = cell.animal ? view.catalog.cards[cell.animal] : null;
        const tip = terrainText(kind) + (animal ? " · " + cardName(animal) + local("。已有方块，不能再叠放。", ". Cube present: no further stacking.") : "");
        describe(node, "cell-" + index, tip, !selected || !own);
        node.setAttribute("aria-label", `Space ${index + 1}: ${tip}${targets.has(index) ? ", legal target" : ""}`);
        node.innerHTML = `<span class="harmonies-hex"></span>${kind ? `<span class="harmonies-cell-content">${animal ? `<span class="harmonies-cube">${escape(animal.icon)}</span>` : `<span class="harmonies-stack-symbol">${escape(STACKS[kind][0])}</span>`}<span class="harmonies-stack-levels">${shownStack.map((token) => `<span style="--level-color:${view.catalog.tokens[token].color}"></span>`).join("")}</span></span>` : ""}`;
        return node;
      }));
      byId("Score").replaceChildren(...[["🌿", "trees", "Trees"], ["⛰️", "mountains", "Mountains"], ["🌾", "fields", "Fields"], ["🏠", "buildings", "Buildings"], ["💧", "water", view.config.side === "A" ? "River" : "Islands"], ["🐾", "animals", "Animals"]].map(([icon, key, title]) => {
        const node = document.createElement("div");
        node.className = "harmonies-scoreitem";
        node.innerHTML = `<span>${icon}</span><strong>${owner.score[key]}</strong>`;
        const rules = {
          trees: { zh: "一、二、三层树木分别得 1、3、7 分。纯树干不得分。", en: "Trees of heights 1, 2 and 3 score 1, 3 and 7 points. Bare wood scores zero." },
          mountains: { zh: "一、二、三层山峰分别得 1、3、7 分，但必须相邻另一座山峰，孤立山峰零分。", en: "Mountains of heights 1, 2 and 3 score 1, 3 and 7, but only beside another mountain. Isolated mountains score zero." },
          fields: { zh: "每片至少两格相邻田野得 5 分，不按格数重复计算。", en: "Each connected field group of at least two tokens scores 5, regardless of size." },
          buildings: { zh: "完整的两层建筑相邻格顶层至少有三种颜色才得 5 分，红色也算。", en: "A complete two-token building scores 5 only beside at least three different top-token colors, including red." },
          water: view.config.side === "A"
            ? { zh: "只计最佳河流。沿两点间最短路计算长度，长度 1–6 得 0、2、5、8、11、15 分，之后每格加 4 分。当前长度：" + owner.score.river_length, en: "Score only the best river, using the longest shortest water path. Lengths 1–6 score 0, 2, 5, 8, 11 and 15, then 4 per extra space. Current length: " + owner.score.river_length }
            : { zh: "每座被水域分隔的岛得 5 分，空格也属于岛。当前岛数：" + owner.score.islands, en: "Each non-water island scores 5, including empty spaces. Current islands: " + owner.score.islands },
          animals: { zh: "每张动物卡按已放方块数取累计分，不累加分数轨。未放方块的卡零分，不含自然之灵。", en: "Each Animal card scores its current cumulative track value, not the sum of all values. Untouched cards score zero. Spirits are separate." },
        };
        describe(node, "score-" + key, `${title} (${icon}): ${owner.score[key]} points. ` + local(rules[key].zh, rules[key].en), true);
        return node;
      }));
    }

    function renderPlacement() {
      const container = byId("Placement");
      container.replaceChildren();
      container.classList.toggle("hidden", !selected);
      if (!selected) return;
      const label = document.createElement("span");
      label.textContent = (selected.token ? view.catalog.tokens[selected.token].name : cardName(view.catalog.cards[selected.card]))
        + (chosen === null ? " · Choose a highlighted space" : ` · Space ${chosen + 1} · ${validChoice() ? "Ready" : "No matching habitat here"}`);
      container.append(label);
      if (chosen !== null) {
        const arrows = view.config.side === "B" ? ["↘", "↙", "←", "↖", "↗", "→"] : ["↘", "↗", "↑", "↖", "↙", "↓"];
        DIRECTIONS.forEach(([deltaColumn, deltaRow], index) => {
          const [column, row] = view.coordinates[chosen];
          const target = view.coordinates.findIndex((coordinate) => coordinate[0] === column + deltaColumn && coordinate[1] === row + deltaRow);
          const move = button(arrows[index], () => selectCell(target), "move");
          move.setAttribute("aria-label", "Move " + arrows[index]);
          move.disabled = target < 0 || inFlight;
          container.append(move);
        });
        if (selected.card) container.append(button("↺ Rotate", () => rotateHabitat(-1), "rotate"), button("↻ Rotate", () => rotateHabitat(1), "rotate"));
      }
      const commit = button(selected.token ? "Place token" : "Settle animal", () => {
        if (!validChoice()) return;
        send(selected.token ? { type: "place_token", token: selected.token, cell: chosen }
          : { type: "place_animal", card: selected.card, cell: chosen, rotation });
      });
      commit.className = "harmonies-primary";
      commit.disabled = !validChoice() || inFlight;
      container.append(commit, button("Cancel", () => { clearSelection(); render(); }));
      explain.refresh();
    }
    function renderHand() {
      const hand = byId("Hand");
      const ownTurn = view.current_turn === view.you;
      byId("HandLabel").textContent = ownTurn ? "In hand" : "Current hand";
      hand.replaceChildren(...view.turn.hand.map((token) => tokenNode(token, ownTurn)));
      if (!view.turn.hand.length) {
        const text = document.createElement("span");
        text.className = "harmonies-hand-empty";
        text.textContent = view.turn.tokens_taken ? "All tokens placed" : "Choose a market group";
        hand.append(text);
      }
    }
    function renderPlayers() {
      byId("Players").replaceChildren(...view.players.map((player) => {
        const marker = MARKERS[player.marker % MARKERS.length];
        const node = button("", () => { boardPlayer = player.player_id; clearSelection(); render(); }, "player-" + player.player_id);
        node.className = "harmonies-player";
        node.setAttribute("aria-pressed", String(inspected()?.player_id === player.player_id));
        node.innerHTML = `<span class="harmonies-marker" style="--marker-color:${marker[1]}">${marker[0]}</span><span class="harmonies-player-name">${escape(player.name)}${player.player_id === view.you ? " · you" : ""}</span><span class="harmonies-player-score">${player.score.total}</span>${player.player_id === view.current_turn ? "<span aria-label=\"Current turn\">•</span>" : ""}`;
        node.title = player.name;
        describe(node, "player-" + player.player_id, `${player.name}. ${player.score.total} points, ${player.score.animal_count} animals, ${player.empty} empty spaces. Select to inspect this public landscape.`);
        return node;
      }));
    }
    function renderOwned() {
      const owner = inspected();
      const active = [], completed = [];
      for (const owned of owner.cards) {
        const card = view.catalog.cards[owned.id];
        const complete = owned.placed >= (card.spirit ? 1 : card.scores.length);
        const callback = complete ? null : () => {
          if (owner.player_id !== view.you || !can("place_animal")) return;
          selected = selected?.card === owned.id ? null : { card: owned.id };
          chosen = null;
          offer = null;
          rotation = 0;
          rotationCenter = null;
          dock(false);
          render();
          byId("Board").scrollIntoView({ block: "nearest", behavior: "auto" });
        };
        const node = cardNode(owned.id, owned, callback, owner.player_id !== view.you || !can("place_animal") || !view.habitats[owned.id]?.length);
        (complete ? completed : active).push(node);
      }
      byId("Owned").replaceChildren(...active);
      byId("CompletedCards").replaceChildren(...completed);
      byId("CompletedCount").textContent = completed.length;
      byId("Completed").classList.toggle("hidden", !completed.length);
      byId("Capacity").textContent = `${owner.active_cards} / 4`;
      byId("HabitatDockBtn").textContent = `Habitats ${owner.active_cards}/4`;
      byId("HabitatTitle").textContent = owner.player_id === view.you ? "Your habitats" : owner.name + " · habitats";
      if (!active.length) byId("Owned").innerHTML = '<div class="harmonies-empty-note">A place for life.<br>Take an Animal card from the trail.</div>';
    }

    function confirmOverlay(container, confirmText, callback, key = "confirm") {
      const overlay = document.createElement("div");
      overlay.className = "harmonies-confirm-inline";
      overlay.append(button(confirmText, callback, key), button("Cancel", () => { offer = null; render(); }));
      container.append(overlay);
    }
    function renderMarkets() {
      const market = byId("Market");
      market.style.gridTemplateColumns = `repeat(${view.market.length},minmax(0,1fr))`;
      market.replaceChildren(...view.market.map((group, slot) => {
        const container = document.createElement("div");
        container.className = "harmonies-card-slot";
        const node = button("", () => { clearSelection(); offer = { type: "tokens", slot }; renderMarkets(); renderPlacement(); renderBoard(); }, "market-" + slot);
        node.className = "harmonies-group";
        node.style.width = "100%";
        node.disabled = !can("take_tokens") || group.length !== 3;
        node.setAttribute("aria-label", `Token group ${slot + 1}: ${group.map((token) => view.catalog.tokens[token].name).join(", ") || "Taken"}`);
        node.setAttribute("aria-pressed", String(offer?.type === "tokens" && offer.slot === slot));
        if (group.length) node.append(...group.map((token) => {
          const visual = tokenNode(token);
          visual.removeAttribute(ATTRIBUTE);
          visual.removeAttribute("data-harmonies-tip");
          visual.removeAttribute("tabindex");
          return visual;
        }));
        else node.textContent = "—";
        describe(node, "market-" + slot, group.length ? local("整组取得：", "Take this entire group: ") + group.map((token) => view.catalog.tokens[token].name + " (" + view.catalog.tokens[token].icon + ")").join(", ") + local("。随后三枚都必须放完。", ". All three must then be placed.") : local("已被取走，回合结束时补充。", "Already taken. Refilled at turn end."));
        container.append(node);
        if (offer?.type === "tokens" && offer.slot === slot) confirmOverlay(container, "Take", () => send({ type: "take_tokens", slot }));
        return container;
      }));
      const cards = byId("CardMarket");
      if (view.card_market.length === 3) cards.style.gridTemplateColumns = "repeat(3,minmax(0,1fr))";
      else cards.style.removeProperty("grid-template-columns");
      cards.replaceChildren(...view.card_market.map((cardId, slot) => {
        const container = document.createElement("div");
        container.className = "harmonies-card-slot";
        if (!cardId) {
          container.innerHTML = '<div class="harmonies-empty-note">Taken</div>';
          return container;
        }
        const node = cardNode(cardId, null, () => {
          clearSelection();
          offer = { type: "card", card: cardId, slot };
          renderMarkets();
          renderPlacement();
          renderBoard();
        }, !can("take_card") && !can("cycle_card"));
        container.append(node);
        if (offer?.type === "card" && offer.slot === slot) {
          const overlay = document.createElement("div");
          overlay.className = "harmonies-confirm-inline";
          if (can("take_card")) overlay.append(button("Take card", () => send({ type: "take_card", slot })));
          if (can("cycle_card")) overlay.append(button("Cycle", () => send({ type: "cycle_card", slot }), "cycle"));
          overlay.append(button("Cancel", () => { offer = null; renderMarkets(); }));
          container.append(overlay);
        }
        return container;
      }));
      explain.refresh();
    }
    function renderSpiritChoice() {
      byId("SpiritChoice").classList.toggle("hidden", !view.spirit_choices.length || !can("choose_spirit"));
      byId("SpiritOffers").replaceChildren(...view.spirit_choices.map((cardId) => {
        const container = document.createElement("div");
        container.className = "harmonies-card-slot";
        container.append(cardNode(cardId, null, () => { offer = { type: "spirit", card: cardId }; renderSpiritChoice(); }, !can("choose_spirit")));
        if (offer?.type === "spirit" && offer.card === cardId) confirmOverlay(container, "Choose", () => send({ type: "choose_spirit", card: cardId }));
        return container;
      }));
    }
    function renderReview() {
      const review = byId("Review");
      const final = ["final_review", "game_over"].includes(view.stage);
      const visible = final || view.stage === "round_review";
      review.classList.toggle("hidden", !visible);
      if (!visible) return;
      review.replaceChildren();
      const title = document.createElement("h3");
      title.textContent = final ? "A world in harmony" : `Round ${view.round} · a moment to look back`;
      review.append(title);
      if (final) {
        const winner = document.createElement("p");
        winner.textContent = (view.players.length > 1 ? "Winner: " : "Landscape complete: ") + view.winner.map((identity) => playerById(identity)?.name).join(" & ");
        review.append(winner);
        if (view.solo) {
          const suns = document.createElement("p");
          suns.textContent = `☀️ ${view.solo.suns} suns · ${view.solo.base_suns} from score + ${view.solo.modifier} configuration bonus`;
          describe(suns, "solo", { zh: "太阳(☀️)门槛为 40、70、90、110、130、140、150、160 分。A 面加一，无自然之灵加二，群组计分自然之灵加一。", en: "Sun (☀️) thresholds are 40, 70, 90, 110, 130, 140, 150 and 160 points. Add one for side A, two without Spirits, or one with a group-scoring Spirit." }, true);
          review.append(suns);
        }
      }
      const controls = document.createElement("div");
      controls.className = "harmonies-review-controls";
      const next = button(final ? "Confirm results" : "Next Round", () => send({ type: final ? "confirm_end" : "next_round" }), "review");
      next.disabled = !can(final ? "confirm_end" : "next_round");
      if (view.game_over) next.textContent = "Results confirmed";
      else if (view.review_ready.includes(view.you)) next.textContent = "Waiting for others";
      const count = document.createElement("span");
      count.textContent = `${view.review_ready.length} / ${view.players.length} confirmed`;
      controls.append(next, count);
      review.append(controls);
      const results = document.createElement("div");
      results.className = "harmonies-results";
      for (const player of view.players) {
        const score = view.scores?.[player.player_id] || player.score;
        const article = document.createElement("article");
        article.className = "harmonies-result";
        const summary = view.round_summary.find((entry) => entry.player_id === player.player_id);
        article.innerHTML = `<h4><span>${escape(MARKERS[player.marker][0] + " " + player.name)}</span><strong>${score.total} pts${!final && summary ? ` (${summary.delta >= 0 ? "+" : ""}${summary.delta})` : ""}</strong></h4><dl>${[["Trees 🌿", score.trees], ["Mountains ⛰️", score.mountains], ["Fields 🌾", score.fields], ["Buildings 🏠", score.buildings], [view.config.side === "A" ? `River 💧 · length ${score.river_length}` : `Islands 💧 · ${score.islands}`, score.water], ["Animals 🐾", score.animals], ["Nature's Spirit", score.spirits], ["Animal cubes placed", score.animal_count]].map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("")}</dl>`;
        if (final) {
          const details = document.createElement("details");
          const lines = [];
          for (const [category, entries] of Object.entries(score.details)) {
            for (const entry of entries) lines.push(`${category}: ${entry.cell !== undefined ? `space ${entry.cell + 1}` : entry.cells ? `spaces ${entry.cells.map((cell) => cell + 1).join(", ")}` : `length ${entry.length}`} · ${entry.points} pts`);
          }
          for (const entry of [...score.animal_cards, ...score.spirit_cards]) lines.push(`${cardName(view.catalog.cards[entry.id])} · ${entry.placed} placed · ${entry.points} pts`);
          details.innerHTML = `<summary>Every scoring item</summary><ul>${lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>`;
          article.append(details);
        }
        results.append(article);
      }
      review.append(results);
    }
    function renderLog() {
      byId("Log").replaceChildren(...view.history.slice(-60).map((entry) => {
        const node = document.createElement("li");
        const name = playerById(entry.player_id)?.name || "Player";
        const card = entry.card && view.catalog.cards[entry.card];
        const extra = card ? ` · ${cardName(card)}` : entry.token ? ` · ${view.catalog.tokens[entry.token].name}` : "";
        node.textContent = `${name}: ${entry.type.replaceAll("_", " ")}${extra}${entry.cell !== undefined ? ` · space ${entry.cell + 1}` : ""}`;
        return node;
      }));
    }
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Round").textContent = `Round ${view.round} · ${view.players.length === 1 ? "Solo" : view.players.length + " players"}`;
      byId("Supply").textContent = `${view.bag_count} tokens · ${view.deck_count} cards`;
      const actor = playerById(view.current_turn);
      byId("Status").textContent = view.stage === "playing"
        ? (actor?.player_id === view.you ? "Your turn" : `${actor?.name || "Player"}'s turn`)
          + (view.spirit_choices.length && actor?.player_id === view.you ? " · Choose a Spirit" : ` · ${view.turn.hand.length ? "Place " + view.turn.hand.length + " tokens" : view.turn.tokens_taken ? "Settle animals or end turn" : "Take a group of three"}`)
        : view.stage === "round_review" ? "Round complete · review together" : view.game_over ? "Results confirmed · Play Again in Room Control" : "Final results · everyone must confirm";
      if (view.end_trigger && view.stage === "playing") byId("Status").textContent += " · Final round";
      document.body.classList.toggle("harmonies-turn-attention", Boolean(view.legal_actions.length && !view.game_over));
      byId("EndTurnBtn").disabled = !can("end_turn");
      renderPlayers();
      renderBoard();
      renderPlacement();
      renderHand();
      renderOwned();
      renderMarkets();
      renderSpiritChoice();
      renderReview();
      renderLog();
      byId("Legend").replaceChildren(...Object.entries(view.catalog.tokens).map(([token, entry]) => {
        const node = document.createElement("span");
        node.textContent = `${entry.icon} ${entry.name}`;
        return describe(node, "legend-" + token, { zh: entry.zh + " (" + entry.icon + ")。完整堆叠和计分规则见 Help。", en: entry.name + " (" + entry.icon + "). See Help for stacking and scoring." }, true);
      }));
      if (typeof updateRoomControlsTurnIndicator === "function") updateRoomControlsTurnIndicator();
      explain.refresh();
      if (byId("HintDialog").open) renderHint();
    }

    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view || data.room_id !== currentRoomState?.room_id || currentRoomState.game_type !== GAME_ID) return;
      const nextSignature = JSON.stringify([data.room_id, data.view.you, data.view.step, data.view.review_ready]);
      if (nextSignature !== signature) {
        clearSelection();
        hideTip();
      }
      signature = nextSignature;
      activeRoom = data.room_id;
      view = data.view;
      if (!playerById(boardPlayer)) boardPlayer = view.you || view.players[0]?.player_id;
      inFlight = false;
      clearTimeout(requestTimer);
      byId("ConfigBox").classList.add("hidden");
      byId("ConfigBox").setAttribute("aria-hidden", "true");
      byId("Side").value = view.config.side;
      byId("Spirits").checked = view.config.nature_spirits;
      render();
    }
    function syncRoom(room) {
      const active = room?.game_type === GAME_ID;
      const lobby = active && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      byId("Side").disabled = !lobby;
      byId("Spirits").disabled = !lobby;
      if (!active || activeRoom !== room.room_id || lobby) {
        if (active && activeRoom !== room.room_id) {
          byId("Side").value = room.game_config?.side || "A";
          byId("Spirits").checked = Boolean(room.game_config?.nature_spirits);
        }
        activeRoom = active ? room.room_id : null;
        view = null;
        boardPlayer = null;
        signature = null;
        inFlight = false;
        clearTimeout(requestTimer);
        clearSelection();
        hideTip();
        dock(false);
        help.close();
        explain.exit();
        closeHint();
        hintModel = null;
        document.body.classList.remove("harmonies-turn-attention");
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
    }
    function showTip(node) {
      if (!node || explain.isActive() || node.closest("button")) return;
      const entry = explanations[node.dataset.harmoniesTip];
      if (!entry) return;
      const tip = byId("Tooltip");
      tip.textContent = typeof entry === "string" ? entry : local(entry.zh, entry.en);
      tip.classList.remove("hidden");
      const box = node.getBoundingClientRect();
      const bounds = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(10, Math.min(window.innerWidth - bounds.width - 10, box.left + box.width / 2 - bounds.width / 2))}px`;
      tip.style.top = `${Math.max(10, Math.min(window.innerHeight - bounds.height - 10, box.bottom + 6))}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTip, 3000);
    }
    byId("HintBtn").addEventListener("click", openHint);
    byId("HintClose").addEventListener("click", closeHint);
    byId("HintDialog").addEventListener("cancel", event => { event.preventDefault(); closeHint(); });
    byId("HintDialog").addEventListener("close", () => {
      const open = byId("HintDialog").open;
      byId("HintBtn").setAttribute("aria-expanded", String(open));
      if (!open && byId("HintBtn").checkVisibility()) byId("HintBtn").focus({ preventScroll: true });
    });
    byId("HintDialog").addEventListener("click", event => {
      const language = event.target.closest("[data-harmonies-hint-lang]");
      if (language) { window.obgHelpSetLang(language.dataset.harmoniesHintLang); return; }
      if (event.target === byId("HintDialog")) {
        const bounds = byId("HintDialog").getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeHint();
      }
    });
    byId("HelpBtn").addEventListener("click", () => { closeHint(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hideTip(); explain.toggle(); });
    byId("EndTurnBtn").addEventListener("click", () => send({ type: "end_turn" }));
    byId("HabitatDockBtn").addEventListener("click", () => dock(!panel.querySelector(".harmonies-habitats").classList.contains("is-docked")));
    byId("HabitatDockClose").addEventListener("click", () => dock(false));
    panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-harmonies-tip]")); });
    panel.addEventListener("pointerout", () => hideTip());
    panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-harmonies-tip]")));
    document.addEventListener("pointerdown", (event) => {
      if (!panel.contains(event.target)) return;
      suppressClick = false;
      gesture = { id: event.pointerId, column: event.clientX, row: event.clientY, touch: event.pointerType === "touch", moved: false };
    }, true);
    document.addEventListener("pointermove", (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.column, event.clientY - gesture.row) > 10) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      suppressClick = gesture.moved;
      if (!gesture.moved && gesture.touch) showTip(event.target.closest("[data-harmonies-tip]"));
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = true; gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (explain.isActive() || event.target.closest("button, summary, details, [data-harmonies-tip], .harmonies-placement, .harmonies-confirm-inline")) return;
      if (selected || offer) { clearSelection(); render(); }
    }, true);
    document.addEventListener("keydown", (event) => {
      if (currentGameType !== GAME_ID) return;
      if (byId("HintDialog").open) return;
      if (event.key === "Escape") { clearSelection(); hideTip(); dock(false); if (view) render(); }
      if (event.target.closest?.("input, select, textarea, dialog") || explain.isActive()) return;
      if (event.key.toLowerCase() === "r" && selected?.card) {
        event.preventDefault();
        rotateHabitat(event.shiftKey ? -1 : 1);
      }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); else if (byId("HintDialog").open) renderHint(); });
    window.addEventListener("scroll", hideTip, true);
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (inFlight) { inFlight = false; clearTimeout(requestTimer); render(); } });
    socket.on("disconnect", () => { inFlight = false; clearTimeout(requestTimer); clearSelection(); hideTip(); if (view) render(); });
    window.getHarmoniesConfig = () => ({ side: byId("Side").value, nature_spirits: byId("Spirits").checked });
    window.renderHarmoniesGameState = renderState;
    window.showHarmoniesHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) {
        byId("ConfigBox").classList.add("hidden");
        byId("ConfigBox").setAttribute("aria-hidden", "true");
        hideTip();
        dock(false);
        help.close();
        explain.exit();
        closeHint();
        hintModel = null;
        document.body.classList.remove("harmonies-turn-attention");
      }
    };
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && currentRoomState?.game_type === GAME_ID && currentRoomState.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
