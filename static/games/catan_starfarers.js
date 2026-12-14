(() => {
  "use strict";

  const RESOURCE_META = {
    ore: { emoji: "🔴⛏️", label: "Ore", labelZh: "矿石", color: "#ef5b5b" },
    fuel: { emoji: "🟠⛽", label: "Fuel", labelZh: "燃料", color: "#f59f45" },
    carbon: { emoji: "🔵💠", label: "Carbon", labelZh: "碳素", color: "#50a8e8" },
    food: { emoji: "🟢🌿", label: "Food", labelZh: "食物", color: "#62c98b" },
    goods: { emoji: "🟣📦", label: "Goods", labelZh: "货物", color: "#b384df" },
  };
  const RESOURCE_IDS = Object.keys(RESOURCE_META);
  const PLAYER_COLORS = ["#64d8ff", "#ff8b75", "#9fe870", "#d9a4ff"];
  const PHASE_LABELS = {
    production: "Production",
    seven_discard: "Tribute",
    seven_steal: "Tribute",
    trade_build: "Trade & Build",
    encounter_reader: "Encounter",
    encounter_choice: "Encounter",
    encounter_reveal: "Encounter",
    flight: "Flight",
    friendship_choice: "Friendship",
    turn_review: "Turn Review",
    game_over: "Game Over",
  };
  const PHASE_LABELS_ZH = {
    production: "生产",
    seven_discard: "贡税",
    seven_steal: "贡税",
    trade_build: "交易与建造",
    encounter_reader: "遭遇",
    encounter_choice: "遭遇",
    encounter_reveal: "遭遇",
    flight: "飞行",
    friendship_choice: "友谊",
    turn_review: "回合检查",
    game_over: "游戏结束",
  };
  const SETUP_LABELS = {
    beginner: { en: "beginner", zh: "新手" },
    strategic: { en: "strategic", zh: "战略" },
    explorer: { en: "explorer", zh: "探索" },
    wild_space: { en: "wild space", zh: "未知宇宙" },
  };

  let view = null;
  let pending = false;
  let pendingTimer = null;
  let selectedShipId = null;
  let buildShipKind = null;
  let launchNodeId = null;
  let mapWidth = 0;
  let planetTipTimer = null;
  let explainMode = false;
  let suppressClickUntil = 0;
  let preferredLanguage = "en";
  let draftKey = "";
  let discardDraft = blankBundle();
  let offerGiveDraft = blankBundle();
  let offerWantDraft = blankBundle();

  const panel = document.getElementById("catanStarfarersPanel");
  const headerActions = document.getElementById("catanStarfarersHeaderActions");
  const helpBtn = document.getElementById("catanStarfarersHelpBtn");
  const explainBtn = document.getElementById("catanStarfarersExplainBtn");
  const helpModal = document.getElementById("catanStarfarersHelpModal");
  const explainModal = document.getElementById("catanStarfarersExplainModal");
  const helpCloseBtn = document.getElementById("catanStarfarersHelpCloseBtn");
  const explainCloseBtn = document.getElementById("catanStarfarersExplainCloseBtn");
  const helpContent = document.getElementById("catanStarfarersHelpContent");
  const explainContent = document.getElementById("catanStarfarersExplainContent");
  const turnLabelEl = document.getElementById("catanStarfarersTurnLabel");
  const phaseLabelEl = document.getElementById("catanStarfarersPhaseLabel");
  const setupLabelEl = document.getElementById("catanStarfarersSetupLabel");
  const turnEl = document.getElementById("catanStarfarersTurn");
  const phaseEl = document.getElementById("catanStarfarersPhase");
  const setupEl = document.getElementById("catanStarfarersSetup");
  const statusEl = document.getElementById("catanStarfarersStatus");
  const playersEl = document.getElementById("catanStarfarersPlayers");
  const mapEl = document.getElementById("catanStarfarersMap");
  const mapWrap = document.getElementById("catanStarfarersMapWrap");
  const launchEl = document.getElementById("catanStarfarersLaunch");
  const mapHintEl = document.getElementById("catanStarfarersMapHint");
  const mapKickerEl = document.getElementById("catanStarfarersMapKicker");
  const mapHeadingEl = document.getElementById("catanStarfarersMapHeading");
  const mothershipEl = document.getElementById("catanStarfarersMothership");
  const handEl = document.getElementById("catanStarfarersHand");
  const holdHeadingEl = document.getElementById("catanStarfarersHoldHeading");
  const reserveEl = document.getElementById("catanStarfarersReserveCount");
  const actionKickerEl = document.getElementById("catanStarfarersActionKicker");
  const actionHeadingEl = document.getElementById("catanStarfarersActionHeading");
  const actionHintEl = document.getElementById("catanStarfarersActionHint");
  const actionsEl = document.getElementById("catanStarfarersActions");
  const logHeadingEl = document.getElementById("catanStarfarersLogHeading");
  const logOrderEl = document.getElementById("catanStarfarersLogOrder");
  const logEl = document.getElementById("catanStarfarersLog");
  const liveEl = document.getElementById("catanStarfarersLiveRegion");
  const helpModalTitleEl = document.getElementById("catanStarfarersHelpModalTitle");
  const explainModalTitleEl = document.getElementById("catanStarfarersExplainModalTitle");

  const EXPLANATIONS = {
    en: {
      status: ["Turn Status", "The active captain and current server phase appear here. The server, not the browser, decides every random result and legal transition."],
      players: ["Captain Boards", "Each board shows public VP, total hand size, physical upgrades, Fame, friendship cards, active status, and review readiness. Exact opponent resources remain private."],
      map: ["Star Map", "Lines are legal movement edges. Select one of your ships, then choose a glowing adjacent node. Hidden sectors reveal only when reached in Explorer or Wild Space."],
      mothership: ["Mothership", "Two balls set flight speed: Blue 1, Yellow 2, Red 3. Black triggers an encounter and uses base speed 3. Boosters and Scientist abilities add speed."],
      resources: ["Your Hold", "Only you see the exact mix in your hold. Opponents see its total size. Resource cards are conserved between player holds, Earth Reserve, and the public supply."],
      actions: ["Command Console", "Only actions legal in the current phase are enabled. Costs and targets are rechecked by the server when you click."],
      production: ["Production", "Roll 2d6. Each Colony or Spaceport produces one card for each of its two adjacent planets that matches the roll. Earth then sends 2 cards at 4–7 VP, 1 at 8–9 VP, and none at 10+ VP."],
      tribute: ["A Roll of 7", "Players above their hand limit secretly discard half, the active captain steals one random card, other captains draw one reserve card, then the active captain takes normal reserve aid."],
      trade: ["Trading", "The active captain may open a structured offer, finalize one response, or trade with the public supply. Goods normally trade 2:1; other resources trade 3:1 unless a friendship card improves the rate."],
      build: ["Build", "Choose either free intersection next to one of your Spaceports. Each mothership holds at most 6 Boosters(🚀), 6 Cannons(💥), and 5 Freight Pods(📦)."],
      ships: ["Ships & Movement", "Move one edge at a time. Ships may pass through occupied intersections but cannot stop there or at another player's launch site. A colony ship that waits at a colony site must settle there or leave it on its next turn."],
      encounter: ["Encounter Reader", "The captain on the active player's left privately sees the full encounter. They read the prompt, the active player chooses, then the Reader reveals the server-defined result."],
      friendship: ["Trade Stations & Friendship", "A trade ship may stop at a docking point only by building a station. You need more Freight Pods(📦) than the total stations already there, including your own. Each outpost has five docks. Building grants one remaining Friendship Card."],
      review: ["Turn Review", "The board pauses after every flight. Every human and Bot seat must confirm before the next captain begins Production."],
      log: ["Flight Log", "The log contains only public outcomes. Hidden card types, unrevealed sectors, future random results, and private encounter branches never appear."],
    },
    zh: {
      status: ["回合状态", "这里显示当前舰长和服务器阶段。所有随机结果与合法流程都由服务器决定，而不是浏览器。"],
      players: ["舰长面板", "每块面板显示公开分数、手牌总数、实体升级、声望、友谊卡、行动状态和检查进度；对手的具体资源保持私密。"],
      map: ["星图", "连线代表合法移动路径。先选择自己的一艘飞船，再选择发光的相邻节点。探索或未知宇宙布局中的隐藏星区只会在抵达时揭示。"],
      mothership: ["母舰", "两颗球决定飞行速度：蓝球1、黄球2、红球3。黑球触发遭遇并提供3点基础速度；推进器和科学家能力可继续加速。"],
      resources: ["你的货舱", "只有你能看到货舱中的准确资源组合，对手只能看到总数。资源牌始终在玩家货舱、地球后备牌堆和公共供应区之间守恒。"],
      actions: ["指挥台", "只有当前阶段合法的操作会启用。点击后，服务器还会再次核对费用与目标。"],
      production: ["生产", "掷两颗六面骰。每座殖民地或空间港相邻的两颗行星，点数匹配的各生产1张牌；随后地球按分数提供后备牌：4–7分抽2张，8–9分抽1张，10分以上不抽。"],
      tribute: ["掷出7", "超过手牌上限的玩家秘密弃掉一半手牌；当前舰长随机拿走一张牌，其他舰长各抽一张后备牌，然后当前舰长照常获得地球援助。"],
      trade: ["交易", "当前舰长可以发布结构化交易、接受一份回应，或与公共供应区交易。货物通常按2:1交易，其他资源为3:1；友谊卡可改善比例。"],
      build: ["建造", "飞船只能从己方空间港旁的两个空闲交叉点之一发射。每艘母舰最多安装 6 个推进器(🚀)、6 门火炮(💥)和 5 个货舱环(📦)。"],
      ships: ["飞船与移动", "每次移动一条边。飞船可以经过已占用交叉点，但不能在那里停留，也不能停在他人的发射位。若殖民船在殖民点过夜，下回合必须在那里建殖民地或离开。"],
      encounter: ["遭遇朗读者", "当前玩家左侧的舰长会私下看到完整遭遇。他先读出情境，当前玩家作出选择，再由朗读者揭示服务器定义的结果。"],
      friendship: ["贸易站与友谊", "贸易船只能以建站结束在停靠点的移动。货舱环(📦)的数量必须大于前哨已有贸易站数，自己的也要算。每座前哨最多 5 站，建站后从该文明剩余友谊卡中选一张。"],
      review: ["回合检查", "每次飞行结束后棋盘会暂停。所有真人和机器人座位都确认后，下一位舰长才开始生产阶段。"],
      log: ["飞行日志", "日志只记录公开结果；隐藏牌型、未揭示星区、未来随机结果以及私密遭遇分支都不会出现。"],
    },
  };

  const HELP_HTML = {
    en: `
      <div class="catan-starfarers-rules">
        <p><strong>Reach 15 VP during your own turn.</strong> Expand from the Catanian home systems, explore the frontier, meet alien civilizations, and earn Fame.</p>
        <h3>Turn sequence</h3>
        <ol>
          <li><strong>Production:</strong> roll 2d6, resolve matching worlds, then draw from Earth Reserve according to your VP.</li>
          <li><strong>Trade &amp; Build:</strong> trade with the active captain or supply, build ships and Spaceports, and install upgrades.</li>
          <li><strong>Flight:</strong> shake the Mothership, resolve a Black-ball encounter, then move each ship up to the shared speed.</li>
          <li><strong>Turn Review:</strong> all seats inspect the final map and click <em>Next Turn</em>.</li>
        </ol>
        <h3>Resources &amp; costs</h3>
        <table><thead><tr><th>Build</th><th>Cost</th></tr></thead><tbody>
          <tr><td>🚀 Colony Ship</td><td>1 Ore + 1 Fuel + 1 Carbon + 1 Food</td></tr>
          <tr><td>🛸 Trade Ship</td><td>1 Ore + 1 Fuel + 2 Goods</td></tr>
          <tr><td>🛰️ Spaceport</td><td>3 Carbon + 2 Food</td></tr>
          <tr><td>🚀 Booster</td><td>2 Fuel</td></tr>
          <tr><td>💥 Cannon</td><td>2 Carbon</td></tr>
          <tr><td>📦 Freight Pod</td><td>2 Ore</td></tr>
        </tbody></table>
        <h3>Production and 7</h3>
        <p>Each Colony or Spaceport gets one resource from each adjacent planet matching the roll. Spaceports do not double production. If the supply cannot satisfy an entire resource type, nobody receives that type. On 7, every player above the limit secretly returns half their cards, then the active captain steals one random card.</p>
        <h3>Exploration</h3>
        <p>Reaching a hidden sector reveals its kind; reaching an unexplored system reveals its planet numbers. Pirate bases need effective Cannons(💥); ice worlds need physical Freight Pods(📦). Clearing either grants a permanent 1 VP medal.</p>
        <h3>Ships and destinations</h3>
        <p>Launch from either free site next to your Spaceport. Your mothership holds up to 6 Boosters(🚀), 6 Cannons(💥), and 5 Freight Pods(📦). Settle an empty colony site only when neither adjacent planet is blocked. A trade ship stopping on a docking point must build a station immediately. It needs more physical Freight Pods than the total number of stations already there, including your own. Each outpost has five docks.</p>
        <h3>Friendship &amp; scoring</h3>
        <p>Friendship cards are permanent public abilities. A civilization's Friendship Marker is worth 2 VP. Colonies are 1 VP, Spaceports 2 VP, Trade Stations 1 VP, permanent medals 1 VP, and each pair of Fame pieces 1 VP.</p>
        <h3>Privacy and digital rulings</h3>
        <p>The server keeps hands, reserve order, encounters, and hidden sectors private. Movement is submitted edge by edge. A disconnected Reader pauses an encounter until they return. General controls use English; game resources combine color, icon, and text.</p>
      </div>`,
    zh: `
      <div class="catan-starfarers-rules" lang="zh-CN">
        <p><strong>在自己的回合中率先达到15分。</strong>从卡坦人的家园星系向外扩张，探索边疆、结识外星文明并积累声望。</p>
        <h3>回合流程</h3>
        <ol>
          <li><strong>生产：</strong>掷两颗六面骰，结算点数匹配的星球，再按分数从地球后备牌堆抽牌。</li>
          <li><strong>交易与建造：</strong>与当前舰长或供应区交易，建造飞船和空间港，并安装升级。</li>
          <li><strong>飞行：</strong>摇动母舰，若出现黑球则结算遭遇，然后让每艘飞船在共享速度范围内移动。</li>
          <li><strong>回合检查：</strong>所有座位查看最终局面并点击“下一回合”。</li>
        </ol>
        <h3>资源与费用</h3>
        <table><thead><tr><th>建造</th><th>费用</th></tr></thead><tbody>
          <tr><td>🚀 殖民船</td><td>1矿石 + 1燃料 + 1碳素 + 1食物</td></tr>
          <tr><td>🛸 贸易船</td><td>1矿石 + 1燃料 + 2货物</td></tr>
          <tr><td>🛰️ 空间港</td><td>3碳素 + 2食物</td></tr>
          <tr><td>🚀 推进器</td><td>2燃料</td></tr>
          <tr><td>💥 火炮</td><td>2碳素</td></tr>
          <tr><td>📦 货舱环</td><td>2矿石</td></tr>
        </tbody></table>
        <h3>生产与掷出7</h3>
        <p>每座殖民地或空间港连着两颗行星；每颗点数匹配的行星各生产1份资源，空间港不翻倍。若供应区无法满足某一种资源的全部需求，则无人获得该资源。掷出7时，超过上限的玩家秘密归还一半手牌，随后当前舰长随机拿走一张牌。</p>
        <h3>探索</h3>
        <p>进入隐藏星区会发现它；进入尚未探索的星系会揭示其生产点数。海盗基地需要足够的有效火炮等级，冰封星球需要实体货舱环。清除任一障碍都会获得一枚永久1分勋章。</p>
        <h3>飞船与目的地</h3>
        <p>飞船从己方空间港旁的两个空位之一发射。母舰最多安装 6 个推进器(🚀)、6 门火炮(💥)和 5 个货舱环(📦)。只有相邻两颗行星都无障碍的空殖民点才能定居。贸易船停在停靠点必须立即建站，实体货舱环须多于前哨现有总站数，自己的也算；每座前哨最多 5 站。</p>
        <h3>友谊与计分</h3>
        <p>友谊卡提供永久公开能力。每个文明的友谊标记价值2分。殖民地1分、空间港2分、贸易站1分、永久勋章1分，每两枚声望标记计1分。</p>
        <h3>隐私与数字版裁定</h3>
        <p>服务器会隐藏手牌、后备牌顺序、遭遇以及未揭示星区。移动按每条边逐步提交；朗读者掉线时遭遇会暂停，等待其返回。通用导航控件保持英文，游戏资源同时用颜色、图标与文字区分。</p>
      </div>`,
  };

  function blankBundle() {
    return { ore: 0, fuel: 0, carbon: 0, food: 0, goods: 0 };
  }

  function currentLanguage() {
    if (view) return view.language === "zh" ? "zh" : "en";
    return preferredLanguage === "zh" ? "zh" : "en";
  }

  function isChinese() {
    return currentLanguage() === "zh";
  }

  function localized(english, chinese) {
    return isChinese() ? chinese : english;
  }

  function resourceLabel(resource) {
    const meta = RESOURCE_META[resource] || { label: resource, labelZh: resource };
    return isChinese() ? meta.labelZh : meta.label;
  }

  function phaseLabel(phase) {
    const labels = isChinese() ? PHASE_LABELS_ZH : PHASE_LABELS;
    return labels[phase] || phase || "-";
  }

  function setupName(mode) {
    const labels = SETUP_LABELS[mode];
    return labels ? labels[currentLanguage()] : String(mode || "beginner").replaceAll("_", " ");
  }

  function buildingKindLabel(kind) {
    const labels = {
      colony: localized("colony", "殖民地"),
      spaceport: localized("spaceport", "空间港"),
      trade_station: localized("trade station", "贸易站"),
    };
    return labels[kind] || String(kind || "").replaceAll("_", " ");
  }

  function applyStaticCopy() {
    if (turnLabelEl) turnLabelEl.textContent = localized("Turn", "回合");
    if (phaseLabelEl) phaseLabelEl.textContent = localized("Phase", "阶段");
    if (setupLabelEl) setupLabelEl.textContent = localized("Setup", "布局");
    if (mapKickerEl) mapKickerEl.textContent = localized("Public frontier", "公共边疆");
    if (mapHeadingEl) mapHeadingEl.textContent = localized("Star Map", "星图");
    if (holdHeadingEl) holdHeadingEl.textContent = localized("Your Hold", "你的货舱");
    if (actionKickerEl) actionKickerEl.textContent = localized("Command console", "指挥台");
    if (logHeadingEl) logHeadingEl.textContent = localized("Flight Log", "飞行日志");
    if (logOrderEl) logOrderEl.textContent = localized("Newest first", "最新在前");
    if (helpModalTitleEl) helpModalTitleEl.textContent = localized("CATAN: Starfarers Help", "星际卡坦帮助");
    if (explainModalTitleEl) explainModalTitleEl.textContent = localized("CATAN: Starfarers Explain", "星际卡坦说明");
    if (helpContent) helpContent.innerHTML = HELP_HTML[currentLanguage()];
    if (mapEl) mapEl.setAttribute("aria-label", localized("Interactive star map", "可交互星图"));
    const meta = panel && panel.querySelector(".catan-starfarers-meta");
    if (meta) meta.setAttribute("aria-label", localized("Turn status", "回合状态"));
  }

  function setLanguage(language) {
    preferredLanguage = language === "zh" ? "zh" : "en";
    applyStaticCopy();
    if (view) return;
    if (statusEl) statusEl.textContent = localized("Waiting for game state…", "等待游戏状态…");
    if (mothershipEl) mothershipEl.textContent = localized("No flight roll", "尚未进行飞行掷球");
    if (mapHintEl) mapHintEl.textContent = localized("Select one of your ships to plot its next edge.", "选择自己的一艘飞船规划下一段航线。");
    if (holdHeadingEl) holdHeadingEl.textContent = localized("Your Hold", "你的货舱");
    if (reserveEl) reserveEl.textContent = localized("Earth Reserve · -", "地球后备牌 · -");
    if (actionHeadingEl) actionHeadingEl.textContent = localized("Waiting", "等待中");
    if (logEl) logEl.textContent = localized("No actions yet.", "暂无行动。");
  }

  function hasAction(type) {
    return Boolean(view && (view.legal_actions || []).includes(type));
  }

  function playerById(playerId) {
    return (view && view.players || []).find((item) => item.player_id === playerId) || null;
  }

  function playerName(playerId) {
    const item = playerById(playerId);
    return item ? item.name || item.player_id : playerId || "-";
  }

  function playerColor(playerId) {
    const item = playerById(playerId);
    const seat = item && Number.isFinite(Number(item.seat)) ? Number(item.seat) : 0;
    return PLAYER_COLORS[((seat % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length];
  }

  function setModal(modal, visible, returnFocus = null) {
    if (!modal) return;
    modal.classList.toggle("hidden", !visible);
    modal.setAttribute("aria-hidden", visible ? "false" : "true");
    if (visible) {
      const close = modal.querySelector("button");
      if (close) window.setTimeout(() => close.focus(), 0);
    } else if (returnFocus && typeof returnFocus.focus === "function") {
      returnFocus.focus();
    }
  }

  function setExplainMode(enabled) {
    explainMode = Boolean(enabled);
    if (panel) panel.classList.toggle("is-explaining", explainMode);
    if (explainBtn) explainBtn.setAttribute("aria-pressed", explainMode ? "true" : "false");
  }

  function openExplanation(key) {
    const entry = EXPLANATIONS[currentLanguage()][key];
    if (!entry || !explainContent) return;
    const heading = document.createElement("h3");
    heading.textContent = entry[0];
    const copy = document.createElement("p");
    copy.textContent = entry[1];
    explainContent.replaceChildren(heading, copy);
    setExplainMode(false);
    setModal(explainModal, true);
  }

  function dispatch(action) {
    if (pending || !action) return;
    pending = true;
    if (pendingTimer) window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(() => {
      pending = false;
      pendingTimer = null;
      if (view) renderActions();
    }, 2600);
    if (typeof sendAction === "function") sendAction(action);
    renderActions();
  }

  function createButton(label, action, options = {}) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (options.className) button.className = options.className;
    if (options.explain) button.dataset.catanStarfarersExplain = options.explain;
    button.disabled = pending || options.disabled === true;
    if (options.title) button.title = options.title;
    if (action) button.addEventListener("click", () => dispatch(action));
    return button;
  }

  function bundleTotal(bundle) {
    return RESOURCE_IDS.reduce((sum, resource) => sum + Number(bundle[resource] || 0), 0);
  }

  function formatBundle(bundle) {
    const values = RESOURCE_IDS
      .filter((resource) => Number(bundle && bundle[resource] || 0) > 0)
      .map((resource) => `${RESOURCE_META[resource].emoji} ${Number(bundle[resource])}`);
    return values.join(" · ") || localized("nothing", "无");
  }

  function formatCost(cost) {
    return formatBundle(cost || {});
  }

  function canPay(cost) {
    return RESOURCE_IDS.every((resource) => (
      Number(view && view.your_hand && view.your_hand[resource] || 0)
        >= Number(cost && cost[resource] || 0)
    ));
  }

  function resetDraftsIfNeeded(nextView) {
    const key = `${nextView.game_index}:${nextView.turn_no}:${nextView.phase}:${nextView.production && nextView.production.pending_discard_count || 0}`;
    if (key === draftKey) return;
    draftKey = key;
    discardDraft = blankBundle();
    if (nextView.phase !== "trade_build") {
      offerGiveDraft = blankBundle();
      offerWantDraft = blankBundle();
    }
  }

  function renderStatus() {
    if (!view || !statusEl) return;
    const activeName = playerName(view.active_player_id);
    let copy = isChinese()
      ? `${activeName}正在处理${phaseLabel(view.phase)}阶段。`
      : `${activeName} is resolving ${phaseLabel(view.phase)}.`;
    statusEl.className = "catan-starfarers-status";
    if (view.game_over) {
      copy = isChinese()
        ? `${(view.winner_ids || []).map(playerName).join("、")}赢得了这片星际边疆。`
        : `${(view.winner_ids || []).map(playerName).join(" & ")} won the frontier.`;
    } else if (view.phase === "turn_review") {
      copy = isChinese()
        ? `飞行结束 · ${Number(view.review_progress.done || 0)} / ${Number(view.review_progress.total || 0)}个座位已准备。`
        : `Flight complete · ${Number(view.review_progress.done || 0)} / ${Number(view.review_progress.total || 0)} seats ready.`;
    } else if (view.phase === "seven_discard") {
      copy = view.production.pending_discard_count
        ? (isChinese()
          ? `需要缴纳贡税：秘密归还恰好${view.production.pending_discard_count}张牌。`
          : `Tribute due: secretly return exactly ${view.production.pending_discard_count} cards.`)
        : localized("Waiting for every affected captain to pay tribute.", "等待所有受影响的舰长缴纳贡税。");
      statusEl.classList.add("is-danger");
    } else if (view.active_player_id === view.you) {
      copy = isChinese() ? `你的回合 · ${phaseLabel(view.phase)}。` : `Your turn · ${phaseLabel(view.phase)}.`;
      statusEl.classList.add("is-your-turn");
    }
    statusEl.textContent = copy;
    if (turnEl) turnEl.textContent = String(view.turn_no || "-");
    if (phaseEl) phaseEl.textContent = phaseLabel(view.phase);
    if (setupEl) setupEl.textContent = setupName(view.setup_mode);
  }

  function renderPlayers() {
    if (!playersEl || !view) return;
    playersEl.innerHTML = "";
    (view.players || []).forEach((item) => {
      const card = document.createElement("article");
      card.className = "catan-starfarers-player";
      card.style.setProperty("--player-color", playerColor(item.player_id));
      card.classList.toggle("is-you", item.player_id === view.you);
      card.classList.toggle("is-active", item.player_id === view.active_player_id);

      const heading = document.createElement("div");
      heading.className = "catan-starfarers-player-heading";
      const name = document.createElement("strong");
      name.textContent = `${item.is_bot ? "🤖 " : ""}${item.name || item.player_id}${item.player_id === view.you ? localized(" · You", " · 你") : ""}`;
      name.title = item.name || item.player_id;
      const vp = document.createElement("span");
      vp.textContent = `⭐ ${Number(item.vp || 0)}`;
      heading.append(name, vp);

      const stats = document.createElement("div");
      stats.className = "catan-starfarers-player-stats";
      stats.innerHTML = `<span>🃏 ${Number(item.hand_count || 0)}</span><span>🏅 ${Number(item.fame_pieces || 0)}</span><span>🎖️ ${(item.permanent_medals || []).length}</span>${item.ready ? `<span>✓ ${localized("Ready", "已准备")}</span>` : ""}`;
      const upgrades = document.createElement("div");
      upgrades.className = "catan-starfarers-player-upgrades";
      upgrades.innerHTML = `<span>🚀 ${Number(item.upgrades && item.upgrades.booster || 0)}</span><span>💥 ${Number(item.upgrades && item.upgrades.cannon || 0)}</span><span>📦 ${Number(item.upgrades && item.upgrades.freight || 0)}</span>`;
      (item.friendship_cards || []).slice(0, 2).forEach((friendship) => {
        const chip = document.createElement("span");
        chip.textContent = `🤝 ${friendship.name}`;
        chip.title = friendship.description || friendship.name;
        upgrades.appendChild(chip);
      });
      card.append(heading, stats, upgrades);
      playersEl.appendChild(card);
    });
  }

  function svgElement(name, attrs = {}) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
    return element;
  }

  function nodeCopy(node, sector, isLaunch) {
    if (isLaunch) return { kind: "launch", label: localized("Launch site", "发射位") };
    if (node.kind === "dock") return { kind: "dock", icon: "🤝", label: sector.name, explain: "friendship" };
    if (node.kind === "home" || node.kind === "colony_site") {
      const planets = node.planet_indices.map(index => resourceLabel(sector.planets[index].resource)).join(" / ");
      return { kind: "colony-site", label: `${localized("Colony site", "殖民点")} · ${planets}`, explain: "production" };
    }
    if (sector?.kind === "hidden") return { kind: "hidden", icon: "?", label: localized("Unknown sector", "未知星区") };
    return { kind: "space", label: sector?.name || localized("Space intersection", "太空交叉点") };
  }

  function renderPlanets() {
    const layer = svgElement("g");
    const offsets = [[-29, -4], [29, -4], [0, 26]];
    const systems = [...(view.board.home_systems || []), ...(view.board.sectors || [])];
    systems.forEach(system => {
      if (!system.planets) return;
      system.planets.forEach((planet, index) => {
        const offset = offsets[index];
        const x = system.x * 1000 + offset[0];
        const y = system.y * 650 + offset[1];
        const number = planet.obstacle?.strength ?? planet.number ?? "?";
        const obstacle = planet.obstacle?.kind === "pirate" ? "☠" : planet.obstacle ? "❄" : "";
        const description = planet.obstacle
          ? `${resourceLabel(planet.resource)} · ${planet.obstacle.kind === "pirate" ? localized("Pirate base", "海盗基地") : localized("Ice planet", "冰冻行星")} ${number}`
          : `${resourceLabel(planet.resource)} · ${number}`;
        const group = svgElement("g", {
          class: "catan-starfarers-planet", role: "img", "aria-label": description,
          "data-catan-starfarers-explain": "production",
        });
        const title = svgElement("title");
        title.textContent = description;
        const numberLabel = svgElement("text", { x, y: y + 4 });
        numberLabel.textContent = `${obstacle}${number}`;
        group.append(title, svgElement("circle", { cx: x, cy: y, r: 14, fill: RESOURCE_META[planet.resource].color }), numberLabel);
        group.addEventListener("click", () => {
          if (!matchMedia("(pointer: coarse)").matches || !mapHintEl) return;
          window.clearTimeout(planetTipTimer);
          const original = mapHintEl.dataset.hint;
          mapHintEl.textContent = description;
          planetTipTimer = window.setTimeout(() => { mapHintEl.textContent = original; }, 3000);
        });
        layer.appendChild(group);
      });
    });
    mapEl.appendChild(layer);
  }

  function renderLaunchPicker() {
    if (!launchEl) return;
    const options = view.launch_options || [];
    launchEl.classList.toggle("hidden", !buildShipKind);
    launchEl.replaceChildren();
    if (!buildShipKind) return;
    const select = document.createElement("select");
    select.setAttribute("aria-label", localized("Launch site", "发射位"));
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = localized("Choose a launch site", "选择发射位");
    select.appendChild(placeholder);
    options.forEach((option, index) => {
      const choice = document.createElement("option");
      choice.value = option.node_id;
      choice.textContent = `${localized("Site", "发射位")} ${index + 1}`;
      select.appendChild(choice);
    });
    select.value = launchNodeId || "";
    select.addEventListener("change", () => {
      launchNodeId = select.value || null;
      selectLaunchSite();
      launchEl.querySelector("select")?.focus();
    });
    const selected = options.find(option => option.node_id === launchNodeId);
    const confirm = createButton(localized("Build", "建造"), selected && {
      type: "build_ship", ship_type: buildShipKind, spaceport_id: selected.spaceport_id, node_id: selected.node_id,
    }, { disabled: !selected, explain: "build" });
    confirm.id = "catanStarfarersConfirmLaunch";
    const cancel = createButton("Cancel", null, { explain: "build" });
    cancel.addEventListener("click", clearMapSelection);
    launchEl.append(select, confirm, cancel);
  }

  function selectLaunchSite() {
    renderMap();
    renderLaunchPicker();
  }

  function clearMapSelection() {
    selectedShipId = null;
    buildShipKind = null;
    launchNodeId = null;
    renderMap();
    renderLaunchPicker();
    renderActions();
  }

  function renderMap() {
    if (!mapEl || !view) return;
    mapEl.innerHTML = "";
    const nodes = new Map((view.board.nodes || []).map((node) => [node.id, node]));
    const sectors = new Map((view.board.sectors || []).map((sector) => [sector.node_id, sector]));
    const homes = new Map((view.board.home_systems || []).map(system => [system.id, system]));
    const launchLabels = new Map(buildShipKind ? (view.launch_options || []).map((option, index) => [option.node_id, index + 1]) : []);
    const legalTargets = new Set(selectedShipId && view.legal_move_targets
      ? view.legal_move_targets[selectedShipId] || []
      : []);
    if (selectedShipId && !(view.board.ships || []).some((ship) => ship.id === selectedShipId)) {
      selectedShipId = null;
      legalTargets.clear();
    }

    const edgeLayer = svgElement("g", { "aria-hidden": "true" });
    (view.board.edges || []).forEach(([firstId, secondId]) => {
      const first = nodes.get(firstId);
      const second = nodes.get(secondId);
      if (!first || !second) return;
      edgeLayer.appendChild(svgElement("line", {
        x1: first.x * 1000, y1: first.y * 650, x2: second.x * 1000, y2: second.y * 650,
        class: "catan-starfarers-edge",
      }));
    });
    mapEl.appendChild(edgeLayer);
    renderPlanets();

    const nodeLayer = svgElement("g");
    (view.board.nodes || []).forEach((node) => {
      const sector = homes.get(node.home_system) || sectors.get(node.slot_id || node.id);
      const launchNumber = launchLabels.get(node.id);
      const copy = nodeCopy(node, sector, launchNumber != null);
      const isTarget = legalTargets.has(node.id) || launchNumber != null;
      const x = node.x * 1000;
      const y = node.y * 650;
      const group = svgElement("g", {
        class: `catan-starfarers-node is-${copy.kind}${isTarget ? " is-target" : ""}${launchNodeId === node.id ? " is-picked" : ""}`,
        role: isTarget ? "button" : "img",
        tabindex: isTarget ? "0" : "-1",
        "aria-label": `${copy.label}${launchNumber ? ` ${launchNumber}` : ""}`,
        "data-catan-starfarers-node": node.id,
        "data-catan-starfarers-explain": copy.explain || "map",
      });
      const radius = ({ space: 5, "colony-site": 8, dock: 18, hidden: 15, launch: 12 })[copy.kind];
      group.appendChild(svgElement("circle", { cx: x, cy: y, r: radius, class: "catan-starfarers-node-core" }));
      const title = svgElement("title");
      title.textContent = copy.label;
      group.appendChild(title);
      if (isTarget) group.appendChild(svgElement("circle", { cx: x, cy: y, r: 19, class: "catan-starfarers-node-hit" }));
      if (copy.icon || launchNumber) {
        const icon = svgElement("text", { x, y: y + 5 });
        icon.textContent = copy.icon || String(launchNumber);
        group.appendChild(icon);
      }
      const move = event => {
        if (launchNumber) {
          event.stopPropagation();
          launchNodeId = node.id;
          selectLaunchSite();
          launchEl.querySelector("#catanStarfarersConfirmLaunch")?.focus({ preventScroll: true });
          return;
        }
        if (selectedShipId && legalTargets.has(node.id)) {
          event.stopPropagation();
          dispatch({ type: "move_ship_step", ship_id: selectedShipId, node_id: node.id });
        }
      };
      group.addEventListener("click", move);
      group.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          move(event);
        }
      });
      nodeLayer.appendChild(group);
    });
    mapEl.appendChild(nodeLayer);

    const pieceLayer = svgElement("g");
    const buildingOffsets = new Map();
    (view.board.buildings || []).forEach((building) => {
      const node = nodes.get(building.node_id);
      if (!node) return;
      const offset = buildingOffsets.get(building.node_id) || 0;
      buildingOffsets.set(building.node_id, offset + 1);
      const x = node.x * 1000 + (building.kind === "trade_station" ? (offset - 2) * 12 : 0);
      const y = node.y * 650 + (building.kind === "trade_station" ? 25 : 0);
      let shape;
      if (building.kind === "spaceport") {
        shape = svgElement("circle", { cx: x, cy: y, r: 9, fill: playerColor(building.player_id), class: "catan-starfarers-building" });
        shape.setAttribute("stroke-dasharray", "3 2");
      } else if (building.kind === "trade_station") {
        shape = svgElement("polygon", { points: `${x},${y - 10} ${x + 9},${y} ${x},${y + 10} ${x - 9},${y}`, fill: playerColor(building.player_id), class: "catan-starfarers-building" });
      } else {
        shape = svgElement("rect", { x: x - 7, y: y - 7, width: 14, height: 14, rx: 3, fill: playerColor(building.player_id), class: "catan-starfarers-building" });
      }
      const title = svgElement("title");
      title.textContent = `${playerName(building.player_id)} · ${buildingKindLabel(building.kind)}`;
      shape.appendChild(title);
      pieceLayer.appendChild(shape);
    });

    const shipOffsets = new Map();
    (view.board.ships || []).forEach((ship) => {
      const node = nodes.get(ship.node_id);
      if (!node) return;
      const offset = shipOffsets.get(ship.node_id) || 0;
      shipOffsets.set(ship.node_id, offset + 1);
      const x = node.x * 1000 + offset * 12;
      const y = node.y * 650 - (legalTargets.has(ship.node_id) || offset ? 16 : 0);
      const group = svgElement("g", {
        class: `catan-starfarers-ship${ship.id === selectedShipId ? " is-selected" : ""}`,
        role: "button",
        tabindex: ship.player_id === view.you ? "0" : "-1",
        "aria-label": isChinese()
          ? `${playerName(ship.player_id)}的${ship.kind === "colony" ? "殖民船" : "贸易船"}${ship.id === selectedShipId ? "，已选择" : ""}`
          : `${playerName(ship.player_id)} ${ship.kind} ship${ship.id === selectedShipId ? ", selected" : ""}`,
        "data-catan-starfarers-explain": "ships",
      });
      group.style.setProperty("--ship-color", playerColor(ship.player_id));
      group.appendChild(svgElement("circle", { cx: x, cy: y, r: 9 }));
      const label = svgElement("text", { x, y: y + 4 });
      label.textContent = ship.kind === "colony"
        ? localized("C", "殖")
        : localized("T", "贸");
      group.appendChild(label);
      const select = (event) => {
        if (event) event.stopPropagation();
        if (ship.player_id !== view.you || view.phase !== "flight" || (view.flight?.transiting_ship_id && view.flight.transiting_ship_id !== ship.id)) return;
        selectedShipId = selectedShipId === ship.id ? null : ship.id;
        renderMap();
        renderActions();
      };
      group.addEventListener("click", select);
      group.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select(event);
        }
      });
      pieceLayer.appendChild(group);
    });
    mapEl.appendChild(pieceLayer);
    if (mapHintEl) {
      window.clearTimeout(planetTipTimer);
      if (buildShipKind) {
        mapHintEl.textContent = localized("Choose a numbered launch site.", "选择标号的发射位。");
      } else if (selectedShipId) {
        const remaining = view.flight && view.flight.movement_remaining
          ? Number(view.flight.movement_remaining[selectedShipId] || 0)
          : 0;
        mapHintEl.textContent = isChinese()
          ? `剩余 ${remaining} 点移动力 · 选择高亮节点。`
          : `${remaining} movement remaining · choose a highlighted node.`;
      } else {
        mapHintEl.textContent = view.phase === "flight"
          ? localized("Select one of your ships to plot its next edge. Click blank space to cancel selection.", "选择自己的一艘飞船规划下一段航线；点击空白处可取消选择。")
          : localized("The map remains fully inspectable while other phases resolve.", "其他阶段结算时仍可完整查看星图。");
      }
      mapHintEl.dataset.hint = mapHintEl.textContent;
    }
  }

  function renderMothership() {
    if (!mothershipEl || !view) return;
    const flight = view.flight;
    if (!flight || !Array.isArray(flight.balls)) {
      mothershipEl.textContent = localized("No flight roll", "尚未进行飞行掷球");
      return;
    }
    const icon = { yellow: "🟡", blue: "🔵", red: "🔴", black: "⚫" };
    mothershipEl.textContent = `${flight.balls.map((ball) => icon[ball] || ball).join(" + ")} · ${localized("Speed", "速度")} ${Number(flight.speed || 0)}`;
  }

  function renderHand() {
    if (!handEl || !view) return;
    handEl.innerHTML = "";
    RESOURCE_IDS.forEach((resource) => {
      const item = document.createElement("div");
      item.className = "catan-starfarers-resource";
      item.style.borderColor = `${RESOURCE_META[resource].color}66`;
      const icon = document.createElement("span");
      icon.textContent = RESOURCE_META[resource].emoji;
      const count = document.createElement("strong");
      count.textContent = String(Number(view.your_hand && view.your_hand[resource] || 0));
      const label = document.createElement("small");
      label.textContent = resourceLabel(resource);
      item.append(icon, count, label);
      handEl.appendChild(item);
    });
    if (reserveEl) reserveEl.textContent = `${localized("Earth Reserve", "地球后备牌")} · ${Number(view.reserve_count || 0)}`;
  }

  function addSubheading(text) {
    const heading = document.createElement("div");
    heading.className = "catan-starfarers-subheading";
    heading.textContent = text;
    actionsEl.appendChild(heading);
    return heading;
  }

  function addStepperGrid(bundle, maximums, onChange, explain = "trade") {
    const grid = document.createElement("div");
    grid.className = "catan-starfarers-stepper-grid";
    RESOURCE_IDS.forEach((resource) => {
      const row = document.createElement("div");
      row.className = "catan-starfarers-stepper";
      row.dataset.catanStarfarersExplain = explain;
      const label = document.createElement("span");
      label.textContent = `${RESOURCE_META[resource].emoji} ${resourceLabel(resource)}`;
      const minus = createButton("−", null, { disabled: pending || Number(bundle[resource] || 0) <= 0, explain });
      const output = document.createElement("output");
      output.textContent = String(Number(bundle[resource] || 0));
      const plus = createButton("+", null, { disabled: pending || Number(bundle[resource] || 0) >= Number(maximums[resource] || 0), explain });
      minus.addEventListener("click", (event) => {
        event.stopImmediatePropagation();
        if (minus.disabled) return;
        bundle[resource] = Math.max(0, Number(bundle[resource] || 0) - 1);
        onChange();
      });
      plus.addEventListener("click", (event) => {
        event.stopImmediatePropagation();
        if (plus.disabled) return;
        bundle[resource] = Math.min(Number(maximums[resource] || 0), Number(bundle[resource] || 0) + 1);
        onChange();
      });
      row.append(label, minus, output, plus);
      grid.appendChild(row);
    });
    actionsEl.appendChild(grid);
  }

  function renderProductionActions() {
    actionHeadingEl.textContent = localized("Production", "生产");
    actionHintEl.textContent = hasAction("roll_production")
      ? localized("Roll two production dice. Earth Reserve aid follows automatically.", "掷两颗生产骰；随后会自动结算地球后备牌援助。")
      : (isChinese() ? `等待${playerName(view.active_player_id)}掷骰。` : `Waiting for ${playerName(view.active_player_id)} to roll.`);
    actionsEl.appendChild(createButton(localized("🎲 Roll Production", "🎲 掷生产骰"), { type: "roll_production" }, {
      className: "is-primary", disabled: !hasAction("roll_production"), explain: "production",
    }));
  }

  function renderTributeActions() {
    const needed = Number(view.production.pending_discard_count || 0);
    actionHeadingEl.textContent = localized("Tribute on 7", "掷出7：缴纳贡税");
    if (view.phase === "seven_discard") {
      actionHintEl.textContent = needed
        ? (isChinese() ? `请恰好归还${needed}张牌；你的选择保持私密。` : `Return exactly ${needed} cards. Your selection stays private.`)
        : localized("Waiting for affected captains to finish their private discards.", "等待受影响的舰长完成秘密弃牌。");
      if (!needed) return;
      addStepperGrid(discardDraft, view.your_hand || blankBundle(), renderActions, "tribute");
      const selected = bundleTotal(discardDraft);
      actionsEl.appendChild(createButton(`${localized("Return", "归还")} ${selected} / ${needed}`, {
        type: "discard_resources", resources: { ...discardDraft },
      }, { className: "is-danger", disabled: !hasAction("discard_resources") || selected !== needed, explain: "tribute" }));
      return;
    }
    actionHintEl.textContent = hasAction("choose_steal_target")
      ? localized("Choose one captain; the server takes one of their cards uniformly at random.", "选择一位舰长；服务器会从其手牌中等概率随机拿走一张。")
      : localized("Waiting for the active captain to complete tribute.", "等待当前舰长完成贡税结算。");
    const grid = document.createElement("div");
    grid.className = "catan-starfarers-button-grid";
    (view.production.steal_targets || []).forEach((playerId) => {
      grid.appendChild(createButton(`🃏 ${playerName(playerId)}`, {
        type: "choose_steal_target", target_player_id: playerId,
      }, { disabled: !hasAction("choose_steal_target"), explain: "tribute" }));
    });
    actionsEl.appendChild(grid);
  }

  function buildCard(label, detail, action, disabled = false, selectShip = null) {
    const card = document.createElement("div");
    card.className = "catan-starfarers-build-card";
    card.dataset.catanStarfarersExplain = "build";
    const strong = document.createElement("strong");
    strong.textContent = label;
    const small = document.createElement("small");
    small.textContent = detail;
    const button = createButton(localized("Build", "建造"), action, { disabled, explain: "build" });
    if (selectShip) button.addEventListener("click", () => {
      buildShipKind = selectShip;
      launchNodeId = null;
      selectLaunchSite();
      launchEl.querySelector("select")?.focus();
    });
    card.append(strong, small, button);
    return card;
  }

  function renderBuildGrid() {
    addSubheading(localized("Build", "建造"));
    const grid = document.createElement("div");
    grid.className = "catan-starfarers-build-grid";
    const hasLaunch = (view.launch_options || []).length > 0;
    const colony = (view.your_colonies || [])[0];
    const shipSupply = view.your_supply || {};
    const upgradeSupply = view.upgrade_supply || {};
    grid.appendChild(buildCard(localized("🚀 Colony Ship", "🚀 殖民船"), formatCost(view.build_costs.colony_ship), null,
      !hasLaunch || !canPay(view.build_costs.colony_ship)
      || Number(shipSupply.transports || 0) < 1 || Number(shipSupply.colonies || 0) < 1, "colony"));
    grid.appendChild(buildCard(localized("🛸 Trade Ship", "🛸 贸易船"), formatCost(view.build_costs.trade_ship), null,
      !hasLaunch || !canPay(view.build_costs.trade_ship)
      || Number(shipSupply.transports || 0) < 1 || Number(shipSupply.trade_stations || 0) < 1, "trade"));
    grid.appendChild(buildCard(localized("🛰️ Spaceport", "🛰️ 空间港"), formatCost(view.build_costs.spaceport), {
      type: "build_spaceport", colony_id: colony && colony.id,
    }, !hasAction("build_spaceport") || !colony || !canPay(view.build_costs.spaceport)
      || Number(shipSupply.shipyards || 0) < 1));
    [
      ["booster", localized("🚀 Booster", "🚀 推进器")],
      ["cannon", localized("💥 Cannon", "💥 火炮")],
      ["freight", localized("📦 Freight", "📦 货舱环")],
    ].forEach(([upgrade, label]) => {
      const installed = playerById(view.you)?.upgrades?.[upgrade] || 0;
      const limit = view.upgrade_limits[upgrade];
      grid.appendChild(buildCard(label, `${formatCost(view.build_costs[upgrade])} · ${installed}/${limit}`, {
        type: "build_upgrade", upgrade_type: upgrade,
      }, !hasAction("build_upgrade") || !canPay(view.build_costs[upgrade])
        || Number(upgradeSupply[upgrade] || 0) < 1 || installed >= limit));
    });
    actionsEl.appendChild(grid);
  }

  function renderSupplyTrade() {
    addSubheading(localized("Supply trade", "供应区交易"));
    const box = document.createElement("div");
    box.className = "catan-starfarers-trade-box";
    box.dataset.catanStarfarersExplain = "trade";
    const row = document.createElement("div");
    row.className = "catan-starfarers-trade-row";
    const give = document.createElement("select");
    const receive = document.createElement("select");
    RESOURCE_IDS.forEach((resource, index) => {
      const giveOption = document.createElement("option");
      giveOption.value = resource;
      giveOption.textContent = `${RESOURCE_META[resource].emoji} ${resourceLabel(resource)} ${view.bank_rates[resource]}:1`;
      give.appendChild(giveOption);
      const receiveOption = document.createElement("option");
      receiveOption.value = resource;
      receiveOption.textContent = `${RESOURCE_META[resource].emoji} ${resourceLabel(resource)}`;
      if (index === 1) receiveOption.selected = true;
      receive.appendChild(receiveOption);
    });
    const trade = createButton(localized("Trade", "交易"), null, { disabled: true, explain: "trade" });
    const syncTrade = () => {
      const rate = Number(view.bank_rates[give.value] || 0);
      trade.disabled = pending || !hasAction("trade_with_supply") || give.value === receive.value
        || Number(view.your_hand[give.value] || 0) < rate
        || Number(view.resource_supply[receive.value] || 0) < 1;
      trade.title = trade.disabled
        ? localized("Choose different resources and make sure your hold covers the displayed rate.", "请选择不同资源，并确认货舱能支付显示的比例。")
        : (isChinese()
          ? `用${rate}份${resourceLabel(give.value)}换取1份${resourceLabel(receive.value)}`
          : `Trade ${rate} ${give.value} for 1 ${receive.value}`);
    };
    trade.addEventListener("click", (event) => {
      event.stopImmediatePropagation();
      if (trade.disabled) return;
      dispatch({ type: "trade_with_supply", give_resource: give.value, receive_resource: receive.value });
    });
    give.addEventListener("change", syncTrade);
    receive.addEventListener("change", syncTrade);
    syncTrade();
    row.append(give, receive, trade);
    box.appendChild(row);
    actionsEl.appendChild(box);
  }

  function renderOpenOffer() {
    const offer = view.trade && view.trade.offer;
    addSubheading(localized("Captain trade", "舰长交易"));
    if (offer) {
      const summary = document.createElement("div");
      summary.className = "catan-starfarers-offer";
      summary.textContent = isChinese()
        ? `${playerName(offer.owner_id)}给出${formatBundle(offer.give)} · 希望获得${formatBundle(offer.want)}`
        : `${playerName(offer.owner_id)} gives ${formatBundle(offer.give)} · wants ${formatBundle(offer.want)}`;
      actionsEl.appendChild(summary);
      if (offer.owner_id === view.you) {
        Object.entries(view.trade.responses || {}).forEach(([playerId, response]) => {
          const terms = response.kind === "accept"
            ? localized("Accepts terms", "接受条件")
            : (isChinese()
              ? `给出${formatBundle(response.give)} · 希望获得${formatBundle(response.want)}`
              : `Gives ${formatBundle(response.give)} · wants ${formatBundle(response.want)}`);
          actionsEl.appendChild(createButton(`${localized("Finalize", "成交")} · ${playerName(playerId)} · ${terms}`, {
            type: "accept_trade_response", response_player_id: playerId,
          }, { disabled: !hasAction("accept_trade_response"), explain: "trade" }));
        });
        actionsEl.appendChild(createButton(localized("Cancel Offer", "取消报价"), { type: "cancel_trade_offer" }, {
          disabled: !hasAction("cancel_trade_offer"), explain: "trade",
        }));
      } else {
        actionsEl.appendChild(createButton(localized("Accept Terms", "接受条件"), { type: "submit_trade_response", response: "accept" }, {
          className: "is-primary",
          disabled: !hasAction("submit_trade_response") || !canPay(offer.want),
          explain: "trade",
          title: canPay(offer.want)
            ? localized("Accept the displayed terms.", "接受显示的交易条件。")
            : localized("Your hold cannot cover the requested resources.", "你的货舱无法支付对方要求的资源。"),
        }));
        if (hasAction("withdraw_trade_response")) {
          actionsEl.appendChild(createButton(localized("Withdraw Response", "撤回回应"), { type: "withdraw_trade_response" }, { explain: "trade" }));
        }
      }
      return;
    }
    if (view.active_player_id !== view.you) return;
    const maxGive = { ...view.your_hand };
    const maxWant = { ore: 20, fuel: 20, carbon: 20, food: 20, goods: 20 };
    addSubheading(localized("You give", "你给出"));
    addStepperGrid(offerGiveDraft, maxGive, renderActions, "trade");
    addSubheading(localized("You want", "你希望获得"));
    addStepperGrid(offerWantDraft, maxWant, renderActions, "trade");
    const valid = bundleTotal(offerGiveDraft) > 0 && bundleTotal(offerWantDraft) > 0;
    actionsEl.appendChild(createButton(localized("Open Offer", "发布报价"), {
      type: "open_trade_offer", give: { ...offerGiveDraft }, want: { ...offerWantDraft },
    }, { disabled: !hasAction("open_trade_offer") || !valid, explain: "trade" }));
  }

  function renderTradeBuildActions() {
    actionHeadingEl.textContent = localized("Trade & Build", "交易与建造");
    if (view.active_player_id !== view.you) {
      actionHintEl.textContent = view.trade && view.trade.offer
        ? localized("The active captain opened a structured offer.", "当前舰长发布了一项交易报价。")
        : (isChinese()
          ? `等待${playerName(view.active_player_id)}行动；若其发布报价，你可以回应。`
          : `Waiting for ${playerName(view.active_player_id)}. You may respond if an offer opens.`);
      renderOpenOffer();
      return;
    }
    actionHintEl.textContent = localized("Build any number of affordable items, trade, then launch Flight.", "你可以交易并建造任意数量可支付的项目，然后开始飞行。");
    renderBuildGrid();
    renderSupplyTrade();
    renderOpenOffer();
    addSubheading(localized("Depart", "启航"));
    actionsEl.appendChild(createButton(localized("🪐 Start Flight", "🪐 开始飞行"), { type: "start_flight" }, {
      className: "is-primary", disabled: !hasAction("start_flight"), explain: "mothership",
    }));
  }

  function renderEncounterActions() {
    actionHeadingEl.textContent = localized("Encounter", "遭遇");
    const encounter = view.encounter;
    if (!encounter) {
      actionHintEl.textContent = localized("Waiting for the encounter signal.", "等待遭遇信号。");
      return;
    }
    const reader = playerName(encounter.reader_id);
    if (view.phase === "encounter_reader") {
      actionHintEl.textContent = encounter.reader_id === view.you
        ? localized("You are the Reader. Review the private encounter, then read its public prompt.", "你是朗读者。请查看私密遭遇内容，然后读出公开情境。")
        : (isChinese() ? `${reader}正在私下阅读遭遇。` : `${reader} is privately reading the encounter.`);
      actionsEl.appendChild(createButton(localized("Read Prompt", "读出情境"), { type: "read_encounter_prompt" }, {
        className: "is-primary", disabled: !hasAction("read_encounter_prompt"), explain: "encounter",
      }));
      return;
    }
    const prompt = document.createElement("div");
    prompt.className = "catan-starfarers-offer";
    prompt.textContent = encounter.prompt || localized("Encounter prompt pending.", "等待遭遇情境。");
    actionsEl.appendChild(prompt);
    if (view.phase === "encounter_choice") {
      actionHintEl.textContent = view.active_player_id === view.you
        ? localized("Choose one available response. The hidden result is revealed by the Reader.", "选择一个可用回应；隐藏结果将由朗读者揭示。")
        : (isChinese()
          ? `${playerName(view.active_player_id)}正在选择回应。`
          : `${playerName(view.active_player_id)} is choosing a response.`);
      const grid = document.createElement("div");
      grid.className = "catan-starfarers-choice-grid";
      (encounter.options || []).forEach((option) => {
        const card = document.createElement("div");
        card.className = "catan-starfarers-choice-card";
        card.dataset.catanStarfarersExplain = "encounter";
        const strong = document.createElement("strong");
        strong.textContent = option.label;
        const small = document.createElement("small");
        small.textContent = option.result || (option.available
          ? localized("Requirements met", "满足条件")
          : localized("Requirements not met", "不满足条件"));
        const choose = createButton(localized("Choose", "选择"), { type: "choose_encounter", choice: option.id }, {
          disabled: !hasAction("choose_encounter") || !option.available, explain: "encounter",
        });
        card.append(strong, small, choose);
        grid.appendChild(card);
      });
      actionsEl.appendChild(grid);
      return;
    }
    actionHintEl.textContent = encounter.reader_id === view.you
      ? localized("Reveal the selected branch and apply its server-defined effects.", "揭示所选分支，并应用服务器定义的效果。")
      : (isChinese() ? `${reader}将揭示结果。` : `${reader} will reveal the result.`);
    actionsEl.appendChild(createButton(localized("Reveal Result", "揭示结果"), { type: "reveal_encounter_result" }, {
      className: "is-primary", disabled: !hasAction("reveal_encounter_result"), explain: "encounter",
    }));
  }

  function renderFlightActions() {
    actionHeadingEl.textContent = localized("Flight", "飞行");
    if (view.active_player_id !== view.you) {
      actionHintEl.textContent = isChinese()
        ? `${playerName(view.active_player_id)}正在规划飞船移动。`
        : `${playerName(view.active_player_id)} is plotting ship movement.`;
      return;
    }
    actionHintEl.textContent = localized("Select a ship on the map, move one edge at a time, then settle or finish it.", "在星图上选择一艘飞船，每次移动一条边，然后建立设施或结束该船移动。");
    const box = document.createElement("div");
    box.className = "catan-starfarers-flight-box";
    box.dataset.catanStarfarersExplain = "ships";
    const grid = document.createElement("div");
    grid.className = "catan-starfarers-button-grid";
    (view.board.ships || []).filter((ship) => ship.player_id === view.you).forEach((ship) => {
      const remaining = Number(view.flight && view.flight.movement_remaining && view.flight.movement_remaining[ship.id] || 0);
      const finished = Boolean(view.flight && (view.flight.finished_ship_ids || []).includes(ship.id));
      const label = `${ship.kind === "colony" ? localized("🚀 C", "🚀 殖") : localized("🛸 T", "🛸 贸")} · ${finished ? localized("Done", "完成") : (isChinese() ? `移动${remaining}` : `${remaining} move`)}`;
      const button = createButton(label, null, {
        disabled: finished || Boolean(view.flight?.transiting_ship_id && view.flight.transiting_ship_id !== ship.id), explain: "ships",
      });
      button.classList.toggle("is-primary", ship.id === selectedShipId);
      button.addEventListener("click", (event) => {
        event.stopImmediatePropagation();
        if (button.disabled) return;
        selectedShipId = selectedShipId === ship.id ? null : ship.id;
        renderMap();
        renderActions();
      });
      grid.appendChild(button);
    });
    box.appendChild(grid);
    actionsEl.appendChild(box);
    if (selectedShipId) {
      const actionGrid = document.createElement("div");
      actionGrid.className = "catan-starfarers-button-grid";
      actionGrid.appendChild(createButton(localized("🏠 Establish Colony", "🏠 建立殖民地"), { type: "establish_colony", ship_id: selectedShipId }, {
        disabled: !(view.settleable_ship_ids || []).includes(selectedShipId), explain: "ships",
      }));
      actionGrid.appendChild(createButton(localized("🤝 Establish Station", "🤝 建立贸易站"), { type: "establish_trade_station", ship_id: selectedShipId }, {
        disabled: !(view.stationable_ship_ids || []).includes(selectedShipId), explain: "friendship",
      }));
      actionGrid.appendChild(createButton(localized("Finish This Ship", "结束该船移动"), { type: "finish_ship_move", ship_id: selectedShipId }, {
        disabled: !(view.finishable_ship_ids || []).includes(selectedShipId), explain: "ships",
      }));
      actionsEl.appendChild(actionGrid);
    }
    actionsEl.appendChild(createButton(localized("End Flight", "结束飞行"), { type: "end_flight" }, {
      className: "is-primary", disabled: !hasAction("end_flight"), explain: "review",
    }));
  }

  function renderFriendshipActions() {
    actionHeadingEl.textContent = localized("Choose Friendship", "选择友谊卡");
    const pendingChoice = view.pending_friendship;
    actionHintEl.textContent = pendingChoice
      ? (isChinese()
        ? `从剩余的${pendingChoice.civilization_name || String(pendingChoice.civilization || "")}友谊卡中选择一张。`
        : `Choose one remaining ${pendingChoice.civilization_name || String(pendingChoice.civilization || "").replaceAll("_", " ")} card.`)
      : (isChinese()
        ? `等待${playerName(view.active_player_id)}选择友谊卡。`
        : `Waiting for ${playerName(view.active_player_id)} to choose a friendship card.`);
    if (!pendingChoice) return;
    const cards = view.friendship_available[pendingChoice.civilization] || [];
    const grid = document.createElement("div");
    grid.className = "catan-starfarers-choice-grid";
    cards.forEach((card) => {
      const item = document.createElement("div");
      item.className = "catan-starfarers-choice-card";
      item.dataset.catanStarfarersExplain = "friendship";
      const name = document.createElement("strong");
      name.textContent = `🤝 ${card.name}`;
      const detail = document.createElement("small");
      detail.textContent = card.description;
      const choose = createButton(localized("Choose", "选择"), { type: "choose_friendship_card", card_id: card.id }, {
        disabled: !hasAction("choose_friendship_card"), explain: "friendship",
      });
      item.append(name, detail, choose);
      grid.appendChild(item);
    });
    actionsEl.appendChild(grid);
  }

  function renderReviewActions() {
    actionHeadingEl.textContent = view.game_over
      ? localized("Frontier Complete", "边疆征程结束")
      : localized("Turn Review", "回合检查");
    const summary = document.createElement("div");
    summary.className = "catan-starfarers-offer";
    const lines = view.turn_summary || [];
    summary.textContent = lines.length
      ? lines.slice(-5).join(" · ")
      : localized("Review the current map and public player boards.", "请检查当前星图和公开的玩家面板。");
    actionsEl.appendChild(summary);
    actionHintEl.textContent = view.game_over
      ? (isChinese()
        ? `${(view.winner_ids || []).map(playerName).join("、")}达到${view.winning_vp}分；所有座位都可以确认再来一局。`
        : `${(view.winner_ids || []).map(playerName).join(" & ")} reached ${view.winning_vp} VP. Every seat may confirm a rematch.`)
      : (isChinese()
        ? `${Number(view.review_progress.done || 0)} / ${Number(view.review_progress.total || 0)}个座位已准备。`
        : `${Number(view.review_progress.done || 0)} / ${Number(view.review_progress.total || 0)} seats ready.`);
    const type = view.game_over ? "play_again" : "next_turn";
    const allowed = hasAction(type);
    const buttonLabel = allowed
      ? (view.game_over ? localized("Play Again", "再来一局") : localized("Next Turn", "下一回合"))
      : localized("Ready · Waiting for Others…", "已准备 · 等待其他玩家…");
    actionsEl.appendChild(createButton(buttonLabel, { type }, {
      className: "is-primary", disabled: !allowed, explain: "review",
    }));
  }

  function renderActions() {
    if (!actionsEl || !view) return;
    actionsEl.innerHTML = "";
    switch (view.phase) {
      case "production": renderProductionActions(); break;
      case "seven_discard":
      case "seven_steal": renderTributeActions(); break;
      case "trade_build": renderTradeBuildActions(); break;
      case "encounter_reader":
      case "encounter_choice":
      case "encounter_reveal": renderEncounterActions(); break;
      case "flight": renderFlightActions(); break;
      case "friendship_choice": renderFriendshipActions(); break;
      case "turn_review":
      case "game_over": renderReviewActions(); break;
      default:
        actionHeadingEl.textContent = localized("Waiting", "等待中");
        actionHintEl.textContent = localized("Waiting for the server to advance the game.", "等待服务器推进游戏。");
    }
  }

  function renderLog() {
    if (!logEl || !view) return;
    const activity = [...(view.activity || [])].reverse();
    if (!activity.length) {
      logEl.textContent = localized("No actions yet.", "暂无行动。");
      return;
    }
    logEl.innerHTML = "";
    activity.forEach((item) => {
      const row = document.createElement("div");
      row.className = "catan-starfarers-log-entry";
      row.textContent = item.message || item.type || localized("Frontier update", "边疆动态");
      logEl.appendChild(row);
    });
  }

  function render(payload) {
    view = payload && payload.view ? payload.view : payload;
    if (!view || view.game_id !== "catan_starfarers") return;
    preferredLanguage = view.language === "zh" ? "zh" : "en";
    pending = false;
    if (pendingTimer) window.clearTimeout(pendingTimer);
    pendingTimer = null;
    resetDraftsIfNeeded(view);
    if (view.phase !== "flight") selectedShipId = null;
    else if (view.flight?.transiting_ship_id) selectedShipId = view.flight.transiting_ship_id;
    if (view.phase !== "trade_build" || !(view.launch_options || []).length) buildShipKind = null;
    if (!buildShipKind || !view.launch_options.some(option => option.node_id === launchNodeId)) launchNodeId = null;
    applyStaticCopy();
    renderStatus();
    renderPlayers();
    renderMothership();
    renderLaunchPicker();
    renderMap();
    renderHand();
    renderActions();
    renderLog();
    if (liveEl) {
      const announcement = statusEl ? statusEl.textContent : localized("Game updated", "游戏已更新");
      if (liveEl.textContent !== announcement) liveEl.textContent = announcement;
    }
  }

  function showHeaderActions(visible) {
    if (headerActions) headerActions.style.display = visible ? "flex" : "none";
    if (!visible) {
      setExplainMode(false);
      setModal(helpModal, false);
      setModal(explainModal, false);
      selectedShipId = null;
    }
  }

  function clear() {
    view = null;
    pending = false;
    selectedShipId = null;
    buildShipKind = null;
    launchNodeId = null;
    setMapWidth(0);
    draftKey = "";
    discardDraft = blankBundle();
    offerGiveDraft = blankBundle();
    offerWantDraft = blankBundle();
    setExplainMode(false);
    setModal(helpModal, false);
    setModal(explainModal, false);
    if (mapEl) mapEl.innerHTML = "";
    if (launchEl) {
      launchEl.classList.add("hidden");
      launchEl.replaceChildren();
    }
    if (playersEl) playersEl.innerHTML = "";
    if (actionsEl) actionsEl.innerHTML = "";
    if (logEl) logEl.textContent = "No actions yet.";
  }

  applyStaticCopy();
  if (helpBtn) helpBtn.addEventListener("click", () => {
    applyStaticCopy();
    setExplainMode(false);
    window.obgOpenGameHelp("catan_starfarers");
  });
  if (helpCloseBtn) helpCloseBtn.addEventListener("click", () => setModal(helpModal, false, helpBtn));
  if (explainBtn) explainBtn.addEventListener("click", () => setExplainMode(!explainMode));
  if (explainCloseBtn) explainCloseBtn.addEventListener("click", () => setModal(explainModal, false, explainBtn));
  [helpModal, explainModal].forEach((modal) => {
    if (!modal) return;
    modal.addEventListener("click", (event) => {
      if (event.target === modal) setModal(modal, false);
    });
  });
  function setMapWidth(width) {
    if (!mapEl || !mapWrap) return;
    mapWidth = width;
    mapEl.style.width = width ? `${width}px` : "";
    mapEl.style.height = width ? `${width * 0.65}px` : "";
    mapWrap.classList.toggle("is-zoomed", width > 0);
    if (!width) mapWrap.scrollTo(0, 0);
  }

  function zoomMap(direction) {
    const current = mapWidth || Math.min(mapWrap.clientWidth, mapWrap.clientHeight / 0.65);
    const target = Math.min(1600, Math.round(current * (direction > 0 ? 1.4 : 1 / 1.4)));
    setMapWidth(target <= Math.min(mapWrap.clientWidth, mapWrap.clientHeight / 0.65) ? 0 : target);
  }

  if (mapEl && mapWrap) {
    let drag = null;
    let ignoreMapClick = false;
    document.getElementById("catanStarfarersMapFit")?.addEventListener("click", () => setMapWidth(0));
    document.getElementById("catanStarfarersMapOrigin")?.addEventListener("click", () => setMapWidth(1000));
    document.getElementById("catanStarfarersMapZoomOut")?.addEventListener("click", () => zoomMap(-1));
    document.getElementById("catanStarfarersMapZoomIn")?.addEventListener("click", () => zoomMap(1));
    mapWrap.addEventListener("pointerdown", event => {
      ignoreMapClick = false;
      if (event.pointerType === "mouse" && event.button === 0 && mapWidth > 0 &&
          (mapWrap.scrollWidth > mapWrap.clientWidth || mapWrap.scrollHeight > mapWrap.clientHeight)) {
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: mapWrap.scrollLeft, top: mapWrap.scrollTop };
      }
    });
    window.addEventListener("pointermove", event => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (ignoreMapClick || Math.hypot(dx, dy) > 5) {
        if (!ignoreMapClick) mapWrap.setPointerCapture(event.pointerId);
        ignoreMapClick = true;
        mapWrap.scrollLeft = drag.left - dx;
        mapWrap.scrollTop = drag.top - dy;
        event.preventDefault();
      }
    });
    const releaseMap = event => { if (drag?.id === event.pointerId) drag = null; };
    window.addEventListener("pointerup", releaseMap);
    window.addEventListener("pointercancel", releaseMap);
    mapWrap.addEventListener("click", event => {
      if (ignoreMapClick) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
    mapEl.addEventListener("click", (event) => {
      if ((selectedShipId || buildShipKind) && event.target === mapEl && !view.flight?.transiting_ship_id) clearMapSelection();
    });
  }

  document.addEventListener("pointerdown", (event) => {
    suppressClickUntil = 0;
    if (!explainMode) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (!hit) return;
    if (helpBtn?.contains(hit)) return;
    suppressClickUntil = performance.now() + 650;
    if (hit === explainBtn || explainBtn && explainBtn.contains(hit)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setExplainMode(false);
      return;
    }
    const target = hit.closest && hit.closest("[data-catan-starfarers-explain]");
    event.preventDefault();
    event.stopImmediatePropagation();
    if (target) openExplanation(target.dataset.catanStarfarersExplain);
  }, true);

  document.addEventListener("click", (event) => {
    if (!event.detail || performance.now() >= suppressClickUntil) return;
    suppressClickUntil = 0;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (explainMode) {
      event.preventDefault();
      setExplainMode(false);
      if (explainBtn) explainBtn.focus();
      return;
    }
    if (explainModal && !explainModal.classList.contains("hidden")) {
      event.preventDefault();
      setModal(explainModal, false, explainBtn);
      return;
    }
    if (helpModal && !helpModal.classList.contains("hidden")) {
      event.preventDefault();
      setModal(helpModal, false, helpBtn);
      return;
    }
    if (buildShipKind || (selectedShipId && !view.flight?.transiting_ship_id)) {
      event.preventDefault();
      clearMapSelection();
    }
  });

  window.CatanStarfarersUI = { render, showHeaderActions, clear, setLanguage };
})();

function renderCatanStarfarersGameState(data) {
  window.CatanStarfarersUI.render(data);
}

function showCatanStarfarersHeaderActions(visible) {
  window.CatanStarfarersUI.showHeaderActions(visible);
}

function clearCatanStarfarersState() {
  window.CatanStarfarersUI.clear();
}

function setCatanStarfarersLanguage(language) {
  window.CatanStarfarersUI.setLanguage(language);
}
