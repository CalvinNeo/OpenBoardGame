(function () {
  "use strict";
  const GAME_ID = "heat";
  const TRACKS_URL = "/static/heat/tracks.json?v=3";
  const DEFAULT_LAPS = { usa: 2, france: 2, great_britain: 2, italy: 3 };
  const COLORS = [
    { fill: "#d9483b", stroke: "#ffffff" },
    { fill: "#2f7ed8", stroke: "#ffffff" },
    { fill: "#2f9e5b", stroke: "#ffffff" },
    { fill: "#e3b505", stroke: "#1b1b1f" },
    { fill: "#2b2d33", stroke: "#ffffff" },
    { fill: "#c9d1d9", stroke: "#1b1b1f" },
  ];
  const SHAPES = ["circle", "square", "triangle", "diamond", "hexagon", "star"];
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  const HEAT_HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "热力狂飙 · HEAT", en: "HEAT: Pedal to the Metal" },
    basic: {
      win: { zh: "跑完赛道规定的圈数后，最先冲过终点线的车获胜。同一轮冲线时，冲得最远的车名次靠前。", en: "Finish the printed number of laps first to win. When several cars finish in the same round, the one furthest past the line ranks higher." },
      turn: { zh: "每轮所有人同时换挡并打出与挡位相同数量的牌，然后按名次从领先到落后逐辆翻牌、移动并检查弯道。", en: "Each round everyone shifts gears and plays as many cards as their gear at the same time, then cars reveal, move and check corners one by one from the leader back." },
      key: { zh: "速度越快越容易在弯道超速，必须用引擎里的 Heat(🔥) 支付差额，付不起就会打滑，所以要在直道冲刺和弯道控温之间取舍。", en: "More speed means more Heat(🔥) owed in corners, and a car that cannot pay spins out, so balance straight-line speed against engine temperature." },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "回合流程", en: "Round flow" },
        html: {
          zh: "<p>每轮所有车手同时完成两步。第一步是换挡，可以保持不变，或者免费上下调一挡，跨两挡要立刻支付 1 张 Heat(🔥)。第二步是出牌，挡位是几就打几张，Heat(🔥) 牌不能打出。</p><p>所有人都提交后，按当前名次从领先到落后逐辆结算。翻牌后把数值相加得到速度 Speed(🏎️)，车前进同样格数，并优先停在靠近赛车线的车位。Stress(⚠️) 牌没有数值，每打出一张就从牌堆顶翻牌，直到翻出基础牌为止，这张基础牌加入出牌区并计入速度，翻出的其他牌直接进入弃牌堆。</p><p>本轮最后一名（开局五辆车以上时是最后两名）获得 Adrenaline(⚡)，可以多走 1 格并让速度加 1，同时多获得 1 次 Cooldown(❄️)。反应时可以自行排序并逐个使用 Cooldown(❄️)、Boost(🚀) 和 Adrenaline(⚡)，看到翻牌结果后再决定剩余效果。结束反应后选择 Slipstream(💨)，检查弯道，决定弃牌，最后把出牌区放进弃牌堆并补满 7 张。</p><p>所有车结算完后本轮暂停，全员点击 Next Round 才进入下一轮。</p>",
          en: "<p>Every round all drivers take two steps at the same time. First shift gears: stay, or move one step up or down for free, or jump two steps by paying 1 Heat(🔥) right away. Then play cards: your gear sets how many, and Heat(🔥) cards cannot be played.</p><p>Once everyone has submitted, cars resolve from the leader back. Add the revealed numbers to get your Speed(🏎️) and move that many spaces, taking the spot closest to the race line when it is free. A Stress(⚠️) card has no value. Each one you play flips cards from your deck until a Basic card shows, that card joins your play area and adds to your speed, and everything else flipped goes to the discard pile.</p><p>The last car to move (the last two when five or more cars started) gets Adrenaline(⚡): 1 extra space with 1 added to its speed, plus 1 extra Cooldown(❄️). Use Cooldown(❄️), Boost(🚀) and Adrenaline(⚡) one at a time in any order, deciding on later effects after seeing a flip. Then choose Slipstream(💨), check corners, decide which cards to discard, discard the play area, and draw up to 7.</p><p>When every car has resolved, the round pauses until all players click Next Round.</p>",
        },
      },
      {
        id: "cards",
        label: { zh: "卡牌与 Heat", en: "Cards and Heat" },
        html: {
          zh: "<p>每辆车开局有 12 张基础牌（1 到 4 各三张）、一张 0 和一张 5 的升级牌、3 张 Stress(⚠️) 和 1 张额外的 Heat(🔥)。基础牌和升级牌按牌面数值计入速度。升级牌被翻牌效果翻出时会直接弃置，不会计入速度。</p><p>引擎里放着 6 张 Heat(🔥)。每次支付 Heat(🔥) 都从引擎移入弃牌堆，之后会重新洗回牌堆并抽到手牌里。Heat(🔥) 牌不能打出也不能弃掉，只会占用手牌位置。Cooldown(❄️) 是把它们从手牌送回引擎的唯一途径，一挡可以送回 3 张，二挡 1 张，三挡和四挡没有。</p><p>手牌里可以出的牌不够挡位要求时视为手牌拥堵：把能出的牌和 Heat(🔥) 一起打出，本轮不移动，挡位直接降到一挡，然后补牌。</p><p>每回合检查弯道后、补牌之前，可以一次选择弃掉不需要的基础牌或升级牌。必须先决定所有弃牌，再补满 7 张，不能看过补牌后继续弃牌，也不能在规划阶段换手牌。Stress(⚠️) 和 Heat(🔥) 永远不能弃。</p>",
          en: "<p>Every car starts with 12 Basic cards (three each of 1 to 4), a 0 and a 5 Upgrade, 3 Stress(⚠️) cards and 1 extra Heat(🔥). Basic and Upgrade cards add their number to your speed. An Upgrade card flipped for a flip effect is discarded instead of counting.</p><p>The engine holds 6 Heat(🔥). Every payment moves Heat(🔥) from the engine to your discard pile, and it is later shuffled back into your deck and drawn into your hand. Heat(🔥) cards can never be played or discarded, so they only clog your hand. Cooldown(❄️) is the only way to send them back to the engine: 3 cards in first gear, 1 in second, none in third or fourth.</p><p>When your hand has fewer playable cards than your gear, the hand is cluttered: play every playable card and cover the rest with Heat(🔥), the car does not move, the gear drops to first, and the hand is refilled.</p><p>After checking corners and before drawing, make one decision about unwanted Basic or Upgrade cards. Choose all discards before drawing up to 7. You cannot discard again after seeing the new cards, or exchange cards during planning. Stress(⚠️) and Heat(🔥) can never be discarded.</p>",
        },
      },
      {
        id: "corners",
        label: { zh: "弯道与打滑", en: "Corners and spin-outs" },
        html: {
          zh: "<p>赛道上的红色弯道线旁标有限速数字。本轮只要越过任何一条弯道线，就要用本轮总速度 Speed(🏎️) 与该弯道的限速比较，每超出 1 点支付 1 张 Heat(🔥)。一步越过多个弯道时按先后顺序逐个支付。</p><p>引擎里的 Heat(🔥) 不够支付时就会打滑：付掉引擎里所有的 Heat(🔥)，把车放回造成打滑的那条弯道线之前的第一个空位，挡位降到一挡，并从公共储备拿 1 张 Stress(⚠️) 加入手牌（三挡或四挡时拿 2 张）。</p><p>冲过终点线之后的弯道不再检查限速。Slipstream(💨) 不能用来冲线，也不能在冲线之后使用。</p><p>车不会互相阻挡通行，但如果要停的那一格两个车位都被占，就退到后面第一个有空位的格子。Slipstream(💨) 是移动结束后停在别的车旁边或正后方时，可以再前进 2 格，它不增加速度。</p><p>赛道图上每个弯道线之前的四格标为黄色刹车区，点击任意格子可以查看它离下一个弯道还有几步。</p>",
          en: "<p>Each red corner line on the track shows a speed limit. If you crossed any corner line this round, compare your total Speed(🏎️) with that limit and pay 1 Heat(🔥) for every point above it. When one move crosses several corners, pay for them in the order you crossed them.</p><p>If the engine does not hold enough Heat(🔥), you spin out: pay all the Heat(🔥) you have, put the car back on the first free space before the corner line that caused it, drop to first gear, and take 1 Stress(⚠️) from the reserve into your hand (2 in third or fourth gear).</p><p>Corners after the finish line are ignored. Slipstream(💨) can never cross the finish line and cannot be used after you have finished.</p><p>Cars never block your way, but if both spots of the space where you would stop are taken, you stop on the first free space behind them. Slipstream(💨) lets you move 2 extra spaces when you end next to or right behind another car, and it does not add to your speed.</p><p>On the track the four spaces before each corner line are tinted as the braking zone, and tapping a space shows how many steps it is from the next corner.</p>",
        },
      },
      {
        id: "icons",
        label: { zh: "图标", en: "Icons" },
        html: {
          zh: "<p>Gear(⚙️) 是当前挡位，决定本轮要打几张牌。Heat(🔥) 是引擎里的热量，也是手牌里的废牌。Stress(⚠️) 必须打出并带来随机速度。Cooldown(❄️) 把手牌里的 Heat(🔥) 送回引擎。Boost(🚀) 支付 1 张 Heat(🔥) 后翻牌追加速度。Slipstream(💨) 借前车尾流前进 2 格。Adrenaline(⚡) 是给最后一名车手的补偿。Speed(🏎️) 是本轮打出的数值总和。弯道限速(🚦) 是红色弯道线旁圆牌上的数字。</p><p>赛车线是赛道边缘较粗的白色实线，中央虚线仅分隔两个车位。同格时，靠近赛车线的车更靠前，这也决定结算顺序和冲线时的同格排名。</p>",
          en: "<p>Gear(⚙️) is your current gear and sets how many cards you play. Heat(🔥) is engine heat and also the junk card in your hand. Stress(⚠️) must be played and gives a random speed. Cooldown(❄️) sends Heat(🔥) from your hand back to the engine. Boost(🚀) pays 1 Heat(🔥) and flips for extra speed. Slipstream(💨) moves you 2 spaces in another car's draft. Adrenaline(⚡) is the compensation for the last car. Speed(🏎️) is the total of the values you played. Corner limit(🚦) is the number on the round sign beside a red corner line.</p><p>The thick solid white line along the track edge is the race line. The dashed center line only divides the spots. Within a space, the car closer to the race line leads for turn order and finish ties.</p>",
        },
      },
    ],
  };

  const HEAT_EXPLAIN = {
    track: { zh: "选择赛道。赛道决定格数、弯道位置和限速，以及棋盘上印的圈数。", en: "Choose the track. It sets the number of spaces, the corner positions and speed limits, and the laps printed on the board." },
    laps: { zh: "选择圈数。默认是棋盘上印的圈数，新手可以只跑一圈。", en: "Choose the number of laps. The default is the number printed on the board, and beginners can race a single lap." },
    corners: { zh: "按比赛顺序列出每个弯道的限速(🚦)。高亮的是你前方最近的弯道。", en: "Lists every corner speed limit(🚦) in race order. The next corner on your way is highlighted." },
    gear: { zh: "选择本轮挡位。挡位是几就要打出几张牌。上下调一挡免费，跨两挡要支付 1 张 Heat(🔥)。", en: "Pick this round's gear. The gear sets how many cards you must play. One step up or down is free, and two steps cost 1 Heat(🔥)." },
    card_basic: { zh: "基础牌。打出后按牌面数值计入速度 Speed(🏎️)。", en: "A Basic card. Its number adds to your Speed(🏎️) when played." },
    card_upgrade: { zh: "升级牌。打出后按牌面数值计入速度，但被 Stress(⚠️) 或 Boost(🚀) 翻出时会直接弃置。", en: "An Upgrade card. Its number adds to your Speed(🏎️) when played, but it is discarded when flipped for Stress(⚠️) or Boost(🚀)." },
    card_stress: { zh: "Stress(⚠️) 牌。没有数值，打出后从牌堆顶翻到一张基础牌为止，用它决定速度。", en: "A Stress(⚠️) card. It has no value. Playing it flips cards until a Basic card shows, and that card sets the speed." },
    card_heat: { zh: "Heat(🔥) 牌。不能打出也不能弃掉，只能用 Cooldown(❄️) 送回引擎。", en: "A Heat(🔥) card. It cannot be played or discarded. Cooldown(❄️) is the only way to send it back to the engine." },
    commit: { zh: "确认本轮计划：提交所选挡位和手牌。所有人都提交后才会一起翻牌。", en: "Confirm this round's plan: the chosen gear and cards. Nothing is revealed until everyone has submitted." },
    discard_commit: { zh: "弃掉选中的基础牌和升级牌，把出牌区移入弃牌堆，然后补满 7 张。也可以不选牌直接补牌。每回合只能在此时弃牌一次，Stress(⚠️) 和 Heat(🔥) 不可弃。", en: "Discard the selected Basic and Upgrade cards, discard the play area, then draw up to 7. Select nothing to keep your hand. This is the only discard decision this turn. Stress(⚠️) and Heat(🔥) cannot be discarded." },
    commit_react: { zh: "结束反应，不再使用剩余效果。之后可以选择 Slipstream(💨)，再检查弯道，最后在补牌前选择弃牌。", en: "Finish reacting without using more effects. Next choose Slipstream(💨) when available, check corners, then discard before refilling." },
    boost: { zh: "Boost(🚀)。支付 1 张 Heat(🔥)，从牌堆顶翻到一张基础牌为止，把它加入速度并前进同样格数。每轮一次。", en: "Boost(🚀). Pay 1 Heat(🔥), flip until a Basic card shows, add it to your speed and move that many spaces. Once per round." },
    adrenaline_move: { zh: "Adrenaline(⚡)。本轮最后移动的车可以多走 1 格，同时速度加 1。", en: "Adrenaline(⚡). The last car to move this round may move 1 extra space and adds 1 to its speed." },
    cooldown: { zh: "Cooldown(❄️)。按挡位把手牌里的 Heat(🔥) 送回引擎。一挡最多 3 张，二挡最多 1 张。此挡位效果每回合用一次，可以在 Boost(🚀) 前或后使用。默认选到上限，用减号调低，再点击冷却按钮执行。", en: "Cooldown(❄️). First gear returns up to 3 Heat(🔥) from your hand to the engine, second gear up to 1. Use this gear effect once per turn, before or after Boost(🚀). The amount starts at the maximum. Lower it with minus, then click Cool to apply it." },
    adrenaline_cooldown: { zh: "Adrenaline(⚡) 额外提供一次 Cooldown(❄️)，把 1 张手牌 Heat(🔥) 送回引擎。这与挡位冷却、额外移动相互独立，可以自行决定先后。", en: "Adrenaline(⚡) gives a separate Cooldown(❄️) effect: return 1 Heat(🔥) from your hand to the engine. Use it independently of gear cooldown and extra movement, in any order." },
    cooldown_minus: { zh: "少送回 1 张 Heat(🔥)。", en: "Send back 1 fewer Heat(🔥)." },
    cooldown_plus: { zh: "多送回 1 张 Heat(🔥)。", en: "Send back 1 more Heat(🔥)." },
    slipstream: { zh: "Slipstream(💨)。停在别的车旁边或正后方时，可以再前进 2 格，不增加速度，也不能用来冲线。", en: "Slipstream(💨). When you stop next to or right behind another car, move 2 extra spaces. It adds no speed and cannot cross the finish line." },
    slipstream_yes: { zh: "接受这次 Slipstream(💨)，前进 2 格。", en: "Take this Slipstream(💨) and move 2 spaces." },
    slipstream_no: { zh: "放弃这次 Slipstream(💨)，停在原地。", en: "Skip this Slipstream(💨) and stay put." },
    next_round: { zh: "确认看过本轮结算。全员点击后才会开始下一轮。", en: "Acknowledge this round. The next round starts only after every player clicks." },
    confirm_end: { zh: "确认最终排名。所有人确认后，Room Control 才会开放 Play Again。", en: "Confirm the final standings. Room Control enables Play Again only after everyone confirms." },
    dock_toggle: { zh: "收起或展开这块操作区，方便查看赛道。", en: "Collapse or expand this panel so the track stays visible." },
    board: { zh: "赛道图。路边较粗的白色实线是赛车线，同格时靠近它的车更靠前。中央虚线只分隔两个车位。红色线是弯道线，旁边圆牌是限速(🚦)，弯道线前四格是黄色刹车区，格子旗是起终点线。点击格子可查看到下一个弯道的距离。", en: "The thick solid white line along the track edge is the race line. The car closer to it leads within a space. The dashed center line only divides the spots. Red corner lines carry speed limits(🚦), yellow spaces mark braking zones, and the chequered band is the finish. Tap a space for its distance to the next corner." },
    log: { zh: "历轮记录：每轮每辆车的速度、前进格数以及是否打滑或完赛。", en: "Round history: each car's speed, spaces moved, spin-outs and finishes." },
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const byId = (suffix) => document.getElementById("heat" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let lobbyRoom = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let resizeTimer = null;
    let selected = [];
    let discardSel = [];
    let gearChoice = null;
    let cooldownChoice = 0;
    let tracks = null;
    let tracksPromise = null;
    let boardError = "";
    let geo = null;
    let dockCollapsed = false;
    let press = null;
    let moved = false;

    const help = window.obgCreateHelp(HEAT_HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-heat-explain",
      explanations: HEAT_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#heatHelpBtn", "#heatExplainBtn"],
    });

    const me = () => (view ? view.players.find((player) => player.player_id === view.you) : null);
    const nameOf = (playerId) => (view ? view.players.find((player) => player.player_id === playerId)?.name || "Driver" : "Driver");
    const can = (kind) => !busy && !!view && view.legal_actions.includes(kind);
    const indexOf = (player) => (view ? view.players.indexOf(player) : 0);
    const ordinal = (place) => place + (["th", "st", "nd", "rd"][place % 100 > 10 && place % 100 < 14 ? 0 : place % 10] || "th");
    const face = (card) => (card.kind === "heat" ? "🔥" : card.kind === "stress" ? "?" : String(card.value));
    const label = (card) => (card.kind === "heat" ? "Heat" : card.kind === "stress" ? "Stress" : card.kind === "upgrade" ? "Upgrade" : "Speed");

    function raceOrder() {
      return view.players.slice().sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.finished) return (a.place || 99) - (b.place || 99);
        return a.to_go - b.to_go || a.spot - b.spot || a.grid - b.grid;
      });
    }

    function starPoints(outer, inner) {
      const points = [];
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 ? inner : outer;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        points.push((Math.cos(angle) * radius).toFixed(2) + "," + (Math.sin(angle) * radius).toFixed(2));
      }
      return points.join(" ");
    }

    function hexPoints(radius) {
      const points = [];
      for (let i = 0; i < 6; i++) {
        const angle = Math.PI / 6 + (i * Math.PI) / 3;
        points.push((Math.cos(angle) * radius).toFixed(2) + "," + (Math.sin(angle) * radius).toFixed(2));
      }
      return points.join(" ");
    }

    function shapeMarkup(shape, radius, color) {
      const attrs = 'fill="' + color.fill + '" stroke="' + color.stroke + '" stroke-width="' + Math.max(1.6, radius * 0.22).toFixed(2) + '" stroke-linejoin="round"';
      if (shape === "square") return '<rect x="' + (-radius * 0.86).toFixed(2) + '" y="' + (-radius * 0.86).toFixed(2) + '" width="' + (radius * 1.72).toFixed(2) + '" height="' + (radius * 1.72).toFixed(2) + '" rx="' + (radius * 0.22).toFixed(2) + '" ' + attrs + "/>";
      if (shape === "triangle") return '<polygon points="0,' + (-radius * 1.12).toFixed(2) + " " + (radius * 1.05).toFixed(2) + "," + (radius * 0.82).toFixed(2) + " " + (-radius * 1.05).toFixed(2) + "," + (radius * 0.82).toFixed(2) + '" ' + attrs + "/>";
      if (shape === "diamond") return '<polygon points="0,' + (-radius * 1.15).toFixed(2) + " " + (radius * 1.15).toFixed(2) + ",0 0," + (radius * 1.15).toFixed(2) + " " + (-radius * 1.15).toFixed(2) + ',0" ' + attrs + "/>";
      if (shape === "hexagon") return '<polygon points="' + hexPoints(radius * 1.08) + '" ' + attrs + "/>";
      if (shape === "star") return '<polygon points="' + starPoints(radius * 1.22, radius * 0.55) + '" ' + attrs + "/>";
      return '<circle r="' + radius.toFixed(2) + '" ' + attrs + "/>";
    }

    function marker(player, size) {
      const index = Math.max(0, indexOf(player));
      return '<svg class="heat-marker" viewBox="-12 -12 24 24" width="' + (size || 16) + '" height="' + (size || 16) + '" aria-hidden="true">' + shapeMarkup(SHAPES[index % SHAPES.length], 9, COLORS[index % COLORS.length]) + "</svg>";
    }

    function miniCard(card) {
      return '<span class="heat-mini heat-mini-' + card.kind + '">' + face(card) + "</span>";
    }

    function staticCard(card) {
      return '<span class="heat-card heat-card-' + card.kind + '"><span class="heat-card-value">' + face(card) + '</span><span class="heat-card-kind">' + label(card) + "</span></span>";
    }

    function handCard(card, state) {
      return '<button type="button" class="heat-card heat-card-' + card.kind + (state.selected ? " selected" : "") + '" data-heat-card="' + card.id + '" data-heat-explain="card_' + card.kind + '" aria-pressed="' + !!state.selected + '"' + (state.disabled ? " disabled" : "") + ' aria-label="' + label(card) + " " + face(card) + '"><span class="heat-card-value">' + face(card) + '</span><span class="heat-card-kind">' + label(card) + "</span></button>";
    }

    function centroid(points) {
      const sum = points.reduce((total, point) => [total[0] + point[0], total[1] + point[1]], [0, 0]);
      return [sum[0] / points.length, sum[1] / points.length];
    }

    function pathOf(points) {
      return points.map((point, index) => (index ? "L" : "M") + point[0].toFixed(1) + "," + point[1].toFixed(1)).join(" ") + "Z";
    }

    function resetSelection() {
      selected = [];
      discardSel = [];
      gearChoice = null;
      cooldownChoice = 0;
    }

    function clearSelection() {
      if (!selected.length && !discardSel.length) return;
      selected = [];
      discardSel = [];
      render();
    }

    function ensureTracks() {
      if (tracks) return Promise.resolve();
      if (!tracksPromise) {
        tracksPromise = fetch(TRACKS_URL)
          .then((response) => {
            if (!response.ok) throw new Error("HTTP " + response.status);
            return response.json();
          })
          .then((data) => { tracks = data.tracks; boardError = ""; })
          .catch((error) => { tracksPromise = null; boardError = "Track map unavailable (" + error.message + ")."; });
      }
      return tracksPromise;
    }

    function buildGeometry() {
      const data = tracks[view.track.id];
      const lines = data.lines;
      const count = view.track.space_count;
      const spaces = [];
      let sumX = 0;
      let sumY = 0;
      for (let i = 0; i < count; i++) {
        const [ax, ay, bx, by] = lines[i];
        const [dx, dy, cx, cy] = lines[(i + 1) % count];
        const first = [(ax + bx) / 2, (ay + by) / 2];
        const second = [(dx + cx) / 2, (dy + cy) / 2];
        const sideA = [[ax, ay], first, second, [dx, dy]];
        const sideB = [first, [bx, by], [cx, cy], second];
        const onA = view.track.raceline[i] === "a";
        const center = centroid([[ax, ay], [bx, by], [cx, cy], [dx, dy]]);
        sumX += center[0];
        sumY += center[1];
        spaces.push({ quad: [[ax, ay], [bx, by], [cx, cy], [dx, dy]], line: [[ax, ay], [bx, by]], raceLine: onA ? [[ax, ay], [dx, dy]] : [[bx, by], [cx, cy]], spots: onA ? [sideA, sideB] : [sideB, sideA], center });
      }
      return { id: view.track.id, spaces, center: [sumX / count, sumY / count], bounds: data.bounds };
    }

    function currentPlan() {
      const player = me();
      if (!player || !player.on_track || view.phase !== "plan" || player.submitted || !player.hand) return null;
      const gear = gearChoice ?? player.gear;
      const playable = player.hand.filter((card) => card.kind !== "heat");
      if (playable.length < gear) {
        const heat = player.hand.filter((card) => card.kind === "heat").slice(0, gear - playable.length);
        return { gear, ids: playable.concat(heat).map((card) => card.id), cluttered: true, ready: true };
      }
      const ids = selected.filter((id) => playable.some((card) => card.id === id)).slice(0, gear);
      return { gear, ids, cluttered: false, ready: ids.length === gear };
    }

    function simulate(player, steps) {
      const count = view.track.space_count;
      const cornerAfter = new Map(view.track.corners.map((corner) => [corner.after, corner.limit]));
      let space = player.space;
      let left = player.to_go;
      const crossed = [];
      for (let i = 0; i < steps; i++) {
        const before = space;
        space = (space + 1) % count;
        left -= 1;
        if (left > 0 && cornerAfter.has(before)) crossed.push(cornerAfter.get(before));
      }
      return { space, crossed, finished: left <= 0 };
    }

    function previewPlan(player, plan) {
      const cards = player.hand.filter((card) => plan.ids.includes(card.id));
      const known = cards.reduce((total, card) => total + (card.kind === "basic" || card.kind === "upgrade" ? card.value : 0), 0);
      const stress = cards.filter((card) => card.kind === "stress").length;
      const shift = Math.abs(plan.gear - player.gear) === 2 ? 1 : 0;
      const engine = player.engine - shift;
      const path = simulate(player, known);
      const need = path.crossed.reduce((total, limit) => total + Math.max(0, known - limit), 0);
      const worst = path.crossed.reduce((total, limit) => total + Math.max(0, known + 4 * stress - limit), 0);
      return { known, stress, engine, path, need, worst, spin: worst > engine };
    }

    function canSlipstream(player) {
      if (!player.on_track || player.to_go <= 2) return false;
      const ahead = (player.space + 1) % view.track.space_count;
      return view.players.some((other) => other.player_id !== player.player_id && other.on_track && (other.space === ahead || other.space === player.space));
    }

    function reactOptions(player) {
      const turn = view.turn;
      if (view.react_options) return {
        boost: view.react_options.boost,
        adrenaline: view.react_options.adrenaline,
        cooldownMax: view.react_options.cooldown_max,
        adrenalineCooldown: view.react_options.adrenaline_cooldown_max > 0,
        heatInHand: view.react_options.heat_in_hand,
      };
      const heatInHand = (player.hand || []).filter((card) => card.kind === "heat").length;
      const base = { 1: 3, 2: 1, 3: 0, 4: 0 }[player.gear] || 0;
      return {
        boost: player.engine >= 1 && !turn?.boost,
        adrenaline: !!(turn?.adrenaline_available && !turn.adrenaline_move),
        cooldownMax: turn?.gear_cooldown_used ? 0 : Math.min(base, heatInHand),
        adrenalineCooldown: !!(turn?.adrenaline_available && !turn.adrenaline_cooldown_used && heatInHand),
        heatInHand,
        slipstream: canSlipstream(player),
      };
    }

    function nextCorner(player) {
      const count = view.track.space_count;
      let best = null;
      let bestDistance = Infinity;
      view.track.corners.forEach((corner) => {
        const distance = (corner.after - player.space + count) % count;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = corner;
        }
      });
      return best;
    }

    function stateText() {
      const total = view.players.length;
      if (busy) return "Sending…";
      if (view.phase === "plan") {
        if (view.legal_actions.includes("plan")) return "Your plan: pick a gear and cards";
        const waiting = view.players.filter((player) => player.on_track).length - view.submitted.length;
        return "Waiting for " + waiting + " driver" + (waiting === 1 ? "" : "s");
      }
      if (["react", "slipstream", "discard"].includes(view.phase)) {
        return view.pending === view.you ? "Your decision" : nameOf(view.pending) + " is deciding";
      }
      if (view.phase === "round_over") return "Round complete · " + view.ready.length + "/" + total + " ready";
      if (view.phase === "final_review") return "Race over · " + view.ready.length + "/" + total + " confirmed";
      if (view.phase === "game_over") return "Race over";
      return "";
    }

    function renderStatus() {
      const player = me();
      const track = view.track;
      byId("Round").textContent = "ROUND " + view.round;
      byId("TrackName").textContent = track.name + " · " + track.laps + (track.laps === 1 ? " lap" : " laps");
      const next = player && !player.finished ? nextCorner(player) : null;
      byId("Corners").innerHTML = track.corners.map((corner) => '<span class="heat-corner-chip' + (next === corner ? " next" : "") + '">🚦' + corner.limit + "</span>").join("");
      byId("State").textContent = stateText();
    }

    function spaceTip(index) {
      const count = view.track.space_count;
      let best = null;
      let bestDistance = Infinity;
      view.track.corners.forEach((corner) => {
        const distance = (corner.after - index + count) % count;
        if (distance < bestDistance) { bestDistance = distance; best = corner; }
      });
      let text = "Space " + (index + 1) + " of " + count;
      if (best) {
        text += bestDistance === 0 ? " · last space before 🚦" + best.limit : " · " + (bestDistance + 1) + " steps to cross 🚦" + best.limit;
        if (bestDistance < 4) text += " · braking zone";
      }
      return text;
    }

    function renderBoard() {
      const svg = byId("Board");
      if (!svg) return;
      if (!geo || geo.id !== view.track.id) {
        svg.setAttribute("viewBox", "0 0 600 400");
        svg.innerHTML = '<rect class="heat-board-bg" x="0" y="0" width="600" height="400" rx="18"/><text x="300" y="200" class="heat-sign-text" font-size="18">' + escape(boardError || "Loading track…") + "</text>";
        return;
      }
      const track = view.track;
      const count = track.space_count;
      const [x0, y0, x1, y1] = geo.bounds;
      const pad = 62;
      const box = [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2];
      const scale = (svg.clientWidth || 640) / box[2];
      const carRadius = clamp(9 / scale, 13, 30);
      const signRadius = clamp(12 / scale, 24, 58);
      const player = me();
      const plan = currentPlan();
      const preview = plan && !plan.cluttered && plan.ids.length ? previewPlan(player, plan) : null;
      const next = player && !player.finished ? nextCorner(player) : null;
      const lineAttrs = (line) => 'x1="' + line[0][0] + '" y1="' + line[0][1] + '" x2="' + line[1][0] + '" y2="' + line[1][1] + '"';
      const surface = geo.spaces.map((space) => pathOf(space.quad)).join(" ");
      const parts = [];
      // The grass is painted on the container in CSS so it also covers the letterbox area.
      parts.push('<defs><linearGradient id="heatAsphalt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4b515a"/><stop offset="1" stop-color="#393e46"/></linearGradient></defs>');
      parts.push('<path class="heat-track-shadow" d="' + surface + '" transform="translate(0 7)"/>');
      parts.push('<path class="heat-track" d="' + surface + '"/>');
      track.corners.forEach((corner) => {
        for (let back = 0; back < 4; back += 1) {
          parts.push('<path class="heat-brake" d="' + pathOf(geo.spaces[(corner.after - back + count) % count].quad) + '"/>');
        }
      });
      parts.push(geo.spaces.map((space) => '<line class="heat-sep" ' + lineAttrs(space.line) + "/>").join(""));
      parts.push(geo.spaces.map((space) => '<line class="heat-raceline" ' + lineAttrs(space.raceLine) + "/>").join(""));
      parts.push('<path class="heat-midline" d="' + geo.spaces.map((space, index) => (index ? "L" : "M") + space.center[0].toFixed(1) + "," + space.center[1].toFixed(1)).join(" ") + 'Z"/>');
      [0, 1].forEach((index) => {
        const space = geo.spaces[index];
        const ahead = geo.spaces[(index + 1) % count].center;
        const angle = Math.atan2(ahead[1] - space.center[1], ahead[0] - space.center[0]) * 180 / Math.PI;
        const size = carRadius * 0.8;
        parts.push('<path class="heat-arrow" d="M' + (-size * 0.5).toFixed(1) + "," + (-size).toFixed(1) + " L" + (size * 0.5).toFixed(1) + ",0 L" + (-size * 0.5).toFixed(1) + "," + size.toFixed(1) + '" transform="translate(' + space.center[0].toFixed(1) + "," + space.center[1].toFixed(1) + ") rotate(" + angle.toFixed(1) + ')"/>');
      });
      const finish = geo.spaces[0].line;
      const from = geo.spaces[count - 1].center;
      const to = geo.spaces[0].center;
      const run = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      const ox = ((to[0] - from[0]) / run) * 5;
      const oy = ((to[1] - from[1]) / run) * 5;
      const band = (dx, dy, cls) => '<line class="heat-finish ' + cls + '" x1="' + (finish[0][0] + dx).toFixed(1) + '" y1="' + (finish[0][1] + dy).toFixed(1) + '" x2="' + (finish[1][0] + dx).toFixed(1) + '" y2="' + (finish[1][1] + dy).toFixed(1) + '"/>';
      parts.push(band(-ox, -oy, "") + band(ox, oy, "heat-finish-alt"));
      track.corners.forEach((corner) => {
        const line = geo.spaces[(corner.after + 1) % count].line;
        const mid = [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2];
        const length = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) || 1;
        let nx = -(line[1][1] - line[0][1]) / length;
        let ny = (line[1][0] - line[0][0]) / length;
        const away = Math.hypot(mid[0] + nx * 20 - geo.center[0], mid[1] + ny * 20 - geo.center[1]) >= Math.hypot(mid[0] - nx * 20 - geo.center[0], mid[1] - ny * 20 - geo.center[1]) ? 1 : -1;
        nx *= away;
        ny *= away;
        const offset = length / 2 + signRadius + 10;
        const cx = (mid[0] + nx * offset).toFixed(1);
        const cy = (mid[1] + ny * offset).toFixed(1);
        const warn = preview && preview.spin && preview.path.crossed.includes(corner.limit);
        parts.push('<line class="heat-corner" ' + lineAttrs(line) + '/><line class="heat-corner-dash" ' + lineAttrs(line) + "/>");
        parts.push('<g class="' + (warn ? "heat-sign-warn" : "heat-sign-ok") + '">' + (next === corner ? '<circle class="heat-sign-ring" cx="' + cx + '" cy="' + cy + '" r="' + (signRadius * 1.45).toFixed(1) + '"/>' : "") + '<circle class="heat-sign" cx="' + cx + '" cy="' + cy + '" r="' + signRadius.toFixed(1) + '"/><text class="heat-sign-text" x="' + cx + '" y="' + cy + '" font-size="' + (signRadius * 1.15).toFixed(1) + '">' + corner.limit + "</text></g>");
      });
      track.grid.forEach(([space, spot], index) => {
        const center = centroid(geo.spaces[space].spots[spot]);
        parts.push('<text class="heat-grid" x="' + center[0].toFixed(1) + '" y="' + center[1].toFixed(1) + '" font-size="' + (carRadius * 0.9).toFixed(1) + '">' + (index + 1) + "</text>");
      });
      if (preview && preview.known > 0) {
        const points = [];
        const origin = centroid(geo.spaces[player.space].spots[player.spot]);
        points.push(origin[0].toFixed(1) + "," + origin[1].toFixed(1));
        const steps = Math.min(preview.known, Math.max(player.to_go, 0));
        for (let stepIndex = 1; stepIndex <= steps; stepIndex += 1) {
          const center = geo.spaces[(player.space + stepIndex) % count].center;
          points.push(center[0].toFixed(1) + "," + center[1].toFixed(1));
        }
        if (points.length > 1) parts.push('<polyline class="heat-path" points="' + points.join(" ") + '"/>');
        if (preview.stress === 0 && !preview.path.finished) {
          const center = centroid(geo.spaces[preview.path.space].spots[0]);
          parts.push('<circle class="heat-ghost" cx="' + center[0].toFixed(1) + '" cy="' + center[1].toFixed(1) + '" r="' + carRadius.toFixed(1) + '"/>');
        }
      }
      parts.push(geo.spaces.map((space, index) => '<path class="heat-space" d="' + pathOf(space.quad) + '" data-heat-space="' + index + '" data-heat-space-tip="' + escape(spaceTip(index)) + '"/>').join(""));
      view.players.forEach((entry, index) => {
        if (!entry.on_track) return;
        const center = centroid(geo.spaces[entry.space].spots[entry.spot]);
        const mine = entry.player_id === view.you;
        const radius = mine ? carRadius * 1.18 : carRadius;
        const tip = entry.name + " · " + (entry.finished ? "finished" : "lap " + entry.lap + "/" + track.laps) + " · gear " + entry.gear + " · engine 🔥" + entry.engine;
        parts.push('<g class="heat-car' + (mine ? " heat-car-mine" : "") + (entry.finished ? " heat-car-done" : "") + '" transform="translate(' + center[0].toFixed(1) + "," + center[1].toFixed(1) + ')" data-heat-car="' + escape(entry.player_id) + '" data-heat-tip="' + escape(tip) + '"><circle r="' + (radius * 1.7).toFixed(1) + '" fill="transparent"/>' + (mine ? '<circle class="heat-car-pulse" r="' + (radius * 1.5).toFixed(1) + '"/>' : "") + shapeMarkup(SHAPES[index % SHAPES.length], radius, COLORS[index % COLORS.length]) + "</g>");
      });
      svg.setAttribute("viewBox", box.join(" "));
      svg.innerHTML = parts.join("");
    }

    function racerStatus(player) {
      if (player.finished) return { icon: "🏁", text: ordinal(player.place || 1), done: true };
      if (["react", "slipstream", "discard"].includes(view.phase)) {
        return player.player_id === view.pending ? { icon: "⏳", text: "deciding", done: false } : { icon: "", text: "", done: false };
      }
      if (view.phase === "plan") {
        return player.submitted ? { icon: "✓", text: "planned", done: true } : { icon: "…", text: "planning", done: false };
      }
      if (view.phase === "round_over" || view.phase === "final_review") {
        return player.ready ? { icon: "✓", text: "ready", done: true } : { icon: "…", text: "reviewing", done: false };
      }
      return { icon: "", text: "", done: false };
    }

    function renderRacers() {
      const laps = view.track.laps;
      byId("Racers").innerHTML = raceOrder().map((player) => {
        const mine = player.player_id === view.you;
        const status = racerStatus(player);
        const tip = player.name + " · " + (player.finished ? "finished in round " + player.finish_round : "lap " + player.lap + "/" + laps + " · " + player.to_go + " spaces to the finish") + " · gear " + player.gear + " · engine 🔥" + player.engine + " · " + player.hand_count + " cards · deck " + player.deck_count + (status.text ? " · " + status.text : "");
        return '<div class="heat-racer' + (mine ? " heat-mine" : "") + '" data-heat-tip="' + escape(tip) + '" tabindex="0">' + marker(player, 14) + '<span class="heat-racer-name">' + escape(player.name) + (mine ? '<span class="heat-you"> (you)</span>' : "") + '</span><span class="heat-racer-meta"><span class="heat-racer-extra">' + (player.finished ? "finished" : "L" + player.lap + "/" + laps) + " · </span>⚙️" + player.gear + " · 🔥" + player.engine + '<span class="heat-racer-extra"> · 🃏' + player.hand_count + '</span></span><span class="heat-racer-status' + (status.done ? " done" : "") + '">' + status.icon + (status.text ? '<span class="heat-status-text"> ' + status.text + "</span>" : "") + "</span></div>";
      }).join("");
    }

    function planHTML(player) {
      const plan = currentPlan();
      const hand = player.hand.map((card) => {
        if (plan.cluttered) return handCard(card, { selected: plan.ids.includes(card.id), disabled: true });
        return handCard(card, { selected: plan.ids.includes(card.id), disabled: card.kind === "heat" || busy });
      }).join("");
      const gears = [1, 2, 3, 4].map((gear) => {
        const diff = Math.abs(gear - player.gear);
        const allowed = diff <= 2 && (diff < 2 || player.engine >= 1);
        const cost = diff === 2 ? "🔥1" : diff === 1 ? "free" : diff === 0 ? "stay" : "—";
        return '<button type="button" class="heat-gear' + (gear === plan.gear ? " active" : "") + '" data-heat-gear="' + gear + '" data-heat-explain="gear" aria-pressed="' + (gear === plan.gear) + '"' + (allowed && !busy ? "" : " disabled") + ">" + gear + "<small>" + cost + "</small></button>";
      }).join("");
      let preview = "";
      if (plan.cluttered) {
        preview = '<p class="heat-preview heat-warn">Cluttered hand: not enough playable cards for this gear. The car stays put and drops to 1st gear.</p>';
      } else if (plan.ids.length) {
        const info = previewPlan(player, plan);
        let text = "Speed(🏎️) " + info.known + (info.stress ? " + ? × " + info.stress : "") + " · moves " + info.known + (info.known === 1 ? " space" : " spaces");
        if (info.path.finished) text += " · 🏁 crosses the finish line";
        if (info.path.crossed.length) {
          text += " · crosses " + info.path.crossed.map((limit) => "🚦" + limit).join(" ");
          if (info.need) text += " → pay 🔥" + info.need;
          if (info.spin) text += ' <span class="heat-warn">⚠ spin-out risk (engine 🔥' + info.engine + ")</span>";
          else if (info.stress && info.worst > info.need) text += " (up to 🔥" + info.worst + " with Stress)";
        }
        preview = '<p class="heat-preview">' + text + "</p>";
      } else {
        preview = '<p class="heat-preview">Select ' + plan.gear + " card" + (plan.gear === 1 ? "" : "s") + ". Tap empty space to clear the selection.</p>";
      }
      const top = player.discard_top;
      const counts = '<span class="heat-counts">'
        + '<span data-heat-tip="Heat cards in your engine. Paying Heat moves them to your discard pile.">🔥 <span class="heat-count-label">Engine </span>' + player.engine + "</span>"
        + '<span data-heat-tip="Cards left in your draw deck.">🃏 <span class="heat-count-label">Deck </span>' + player.deck_count + "</span>"
        + '<span data-heat-tip="Your discard pile. Only the top card is public.">♻️ <span class="heat-count-label">Discard </span>' + player.discard_count + (top ? '<span class="heat-count-extra"> (' + face(top) + ")</span>" : "") + "</span>"
        + '<span data-heat-tip="Shared Stress reserve handed out on spin-outs.">⚠️ <span class="heat-count-label">Reserve </span>' + view.stress_reserve + "</span></span>";
      const actions = '<button type="button" class="heat-primary" data-heat-commit="plan" data-heat-explain="commit"' + (plan.ready && can("plan") ? "" : " disabled") + ">" + (busy ? "Sending…" : plan.cluttered ? "✓ Play cluttered hand" : "✓ Play " + plan.gear + " card" + (plan.gear === 1 ? "" : "s")) + "</button>";
      return '<div class="heat-dock-head"><strong>Your plan</strong><span class="heat-muted heat-hint">Shift gears, then play one card per gear.</span>' + counts + "</div>"
        + '<div class="heat-gears" role="group" aria-label="Gear">' + gears + "</div>"
        + '<div class="heat-hand">' + hand + "</div>" + preview + '<div class="heat-actions">' + actions + "</div>";
    }

    function lockedHTML(player) {
      const waiting = view.players.filter((driver) => driver.on_track).length - view.submitted.length;
      const cards = (player.plan ? player.plan.cards : []).map((id) => player.hand.find((card) => card.id === id)).filter(Boolean).map(miniCard).join("");
      return '<div class="heat-dock-head"><strong>Plan locked</strong><span class="heat-muted">Gear ' + (player.plan ? player.plan.gear : player.gear) + " · waiting for " + waiting + " driver" + (waiting === 1 ? "" : "s") + '</span></div><div class="heat-reveal">' + cards + "</div>";
    }

    function discardHTML(player) {
      const hand = player.hand.map((card) => handCard(card, {
        selected: discardSel.includes(card.id),
        disabled: busy || (card.kind !== "basic" && card.kind !== "upgrade"),
      })).join("");
      const text = discardSel.length ? "🗑 Discard " + discardSel.length + " & draw" : "✓ Keep hand & draw";
      return '<div class="heat-dock-head"><strong>Discard before drawing</strong><span class="heat-muted">Choose unwanted cards, or keep your hand.</span></div>'
        + '<div class="heat-hand">' + hand + '</div><div class="heat-actions"><button type="button" class="heat-primary" data-heat-commit="discard" data-heat-explain="discard_commit"' + (can("discard") ? "" : " disabled") + ">" + (busy ? "Sending…" : text) + "</button></div>";
    }

    function revealHTML(turn) {
      const cards = (turn.cards || []).map(staticCard).join("");
      const flips = (turn.flips || []).map(miniCard).join("");
      return '<div class="heat-reveal">' + (cards || '<span class="heat-muted">No cards revealed yet.</span>') + (flips ? '<span class="heat-muted">flipped away ' + flips + "</span>" : "") + "</div>";
    }

    function cooldownHTML(options, cool) {
      const off = (blocked) => (blocked || busy ? " disabled" : "");
      const note = options.cooldownMax ? "max " + options.cooldownMax + " · 🔥" + options.heatInHand + " in hand" : "no Heat in hand";
      return '<div class="heat-cool' + (options.cooldownMax ? "" : " off") + '" data-heat-explain="cooldown">'
        + "<span>❄️ Cooldown</span>"
        + '<button type="button" data-heat-cool="-1" data-heat-explain="cooldown_minus"' + off(cool <= 0) + ">−</button>"
        + "<b>" + cool + "</b>"
        + '<button type="button" data-heat-cool="1" data-heat-explain="cooldown_plus"' + off(cool >= options.cooldownMax) + ">+</button>"
        + "<small>" + note + '</small><button type="button" class="heat-cool-apply" data-heat-effect="cooldown" data-heat-explain="cooldown"' + off(cool <= 0) + ">Cool " + cool + "</button></div>";
    }

    function reactHTML(player) {
      const turn = view.turn;
      const slipPhase = view.phase === "slipstream";
      const options = reactOptions(player);
      const head = '<div class="heat-dock-head"><strong>' + (slipPhase ? "Slipstream(💨) available" : "Your move") + '</strong><span class="heat-muted">gear ' + turn.gear + " · speed " + turn.speed + " · moved " + (turn.to_go_from - player.to_go) + "</span></div>";
      if (slipPhase) {
        return head + revealHTML(turn)
          + '<p class="heat-preview">Your move opened a slipstream. Move 2 more spaces?</p>'
          + '<div class="heat-actions"><button type="button" class="heat-primary" data-heat-slip="yes" data-heat-explain="slipstream_yes"' + (busy ? " disabled" : "") + '>💨 Slipstream +2</button><button type="button" class="heat-secondary" data-heat-slip="no" data-heat-explain="slipstream_no"' + (busy ? " disabled" : "") + ">No thanks</button></div>";
      }
      const option = (key, icon, title, sub, enabled) => '<button type="button" class="heat-opt" data-heat-effect="' + key + '" data-heat-explain="' + key + '"' + (enabled && !busy ? "" : " disabled") + ">" + icon + " " + title + "<small>" + sub + "</small></button>";
      const cool = clamp(cooldownChoice, 0, options.cooldownMax);
      return head + revealHTML(turn)
        + '<p class="heat-preview">Use effects one at a time, in any order.</p>'
        + '<div class="heat-options">'
        + option("boost", "🚀", "Boost", "pay 🔥1 · flip for extra speed", options.boost)
        + option("adrenaline_move", "⚡", "Adrenaline", "+1 space · +1 speed", options.adrenaline)
        + cooldownHTML(options, cool)
        + option("adrenaline_cooldown", "⚡❄️", "Adrenaline cool", "return 1 Heat to the engine", options.adrenalineCooldown)
        + '</div><div class="heat-actions"><button type="button" class="heat-primary" data-heat-commit="react" data-heat-explain="commit_react"' + (can("react") ? "" : " disabled") + ">" + (busy ? "Sending…" : "✓ Finish reacting") + "</button></div>";
    }

    function waitingHTML() {
      const turn = view.turn;
      if (!turn) return '<div class="heat-dock-head"><strong>Resolving…</strong></div>';
      return '<div class="heat-dock-head"><strong>' + escape(nameOf(turn.player_id)) + ' is moving</strong><span class="heat-muted">gear ' + turn.gear + " · speed " + turn.speed + '</span></div>' + revealHTML(turn) + '<p class="heat-preview">Waiting for their decision.</p>';
    }

    function entryHTML(entry) {
      const player = view.players.find((candidate) => candidate.player_id === entry.player_id);
      const bits = [];
      if (entry.cluttered) bits.push("cluttered hand");
      bits.push("gear " + entry.gear_from + "→" + entry.gear);
      bits.push("speed " + entry.speed);
      bits.push((entry.moved >= 0 ? "+" : "") + entry.moved + " spaces");
      if (entry.shift_heat) bits.push("shift 🔥" + entry.shift_heat);
      if (entry.boost) bits.push("boost +" + entry.boost.value + " (🔥1)");
      if (entry.adrenaline_move) bits.push("adrenaline +1");
      if (entry.cooldown) bits.push("cooldown ❄️" + entry.cooldown);
      if (entry.discarded?.length) bits.push("discarded " + entry.discarded.length);
      if (entry.slipstream) bits.push("slipstream +2");
      (entry.corners || []).forEach((corner) => {
        if (corner.spin) bits.push("<b>🚦" + corner.limit + " spin-out (🔥" + corner.paid + ")</b>");
        else if (corner.excess) bits.push("🚦" + corner.limit + " 🔥" + corner.paid);
        else bits.push("🚦" + corner.limit + " ok");
      });
      if (entry.stress_gained) bits.push("+" + entry.stress_gained + " Stress");
      if (entry.finished) bits.push("🏁 finished");
      const cards = (entry.cards || []).map(miniCard).join("");
      return '<li class="' + (entry.player_id === view.you ? "heat-mine" : "") + '"><div class="heat-entry-head">' + marker(player) + escape(player ? player.name : "Driver") + '<span class="heat-entry-cards">' + cards + '</span></div><div class="heat-entry-bits">' + bits.join(" · ") + "</div></li>";
    }

    function reviewHTML(final) {
      const total = view.players.length;
      const player = me();
      if (final) {
        const rows = view.standings.map((row) => {
          const entry = view.players.find((candidate) => candidate.player_id === row.player_id);
          return '<tr class="' + (row.player_id === view.you ? "heat-mine" : "") + '"><td>' + ordinal(row.place) + "</td><td>" + marker(entry) + escape(entry ? entry.name : "Driver") + "</td><td>round " + row.round + "</td><td>" + row.stats.spinouts + "</td><td>" + row.stats.heat_paid + "</td><td>" + row.stats.top_speed + "</td></tr>";
        }).join("");
        const action = view.phase === "game_over"
          ? '<span class="heat-muted">All results confirmed · use Play Again in Room Control.</span>'
          : '<button type="button" class="heat-primary" data-heat-commit="confirm_end" data-heat-explain="confirm_end"' + (can("confirm_end") ? "" : " disabled") + ">" + (player.ready ? "Waiting for " + (total - view.ready.length) + " driver(s)…" : "✓ Confirm results") + "</button>";
        return '<div class="heat-dock-head"><strong>🏁 ' + escape(view.winners.map(nameOf).join(" & ")) + ' wins</strong></div><table class="heat-final"><thead><tr><th>Place</th><th>Driver</th><th>Finished</th><th>Spin-outs</th><th>Heat paid</th><th>Top speed</th></tr></thead><tbody>' + rows + '</tbody></table><div class="heat-actions">' + action + "</div>";
      }
      const entries = view.round_entries.map(entryHTML).join("");
      return '<div class="heat-dock-head"><strong>Round ' + view.round + ' complete</strong><span class="heat-muted">' + view.ready.length + "/" + total + ' ready</span></div><ul class="heat-review">' + entries + '</ul><div class="heat-actions"><button type="button" class="heat-primary" data-heat-commit="next_round" data-heat-explain="next_round"' + (can("next_round") ? "" : " disabled") + ">" + (player.ready ? "Waiting for " + (total - view.ready.length) + " driver(s)…" : "Next Round") + "</button></div>";
    }

    function renderDock() {
      const dock = byId("Dock");
      const player = me();
      if (!player) {
        dock.innerHTML = "";
        return;
      }
      let body = "";
      if (view.phase === "plan") body = !player.on_track
        ? '<div class="heat-dock-head"><strong>🏁 You have finished</strong><span class="heat-muted">Waiting for the remaining drivers.</span></div>'
        : player.submitted ? lockedHTML(player) : planHTML(player);
      else if (view.phase === "react" || view.phase === "slipstream") body = view.pending === view.you ? reactHTML(player) : waitingHTML();
      else if (view.phase === "discard") body = view.pending === view.you ? discardHTML(player) : waitingHTML();
      else if (view.phase === "round_over") body = reviewHTML(false);
      else body = reviewHTML(true);
      dock.className = "heat-dock" + (dockCollapsed ? " collapsed" : "");
      dock.innerHTML = '<button type="button" class="heat-dock-toggle" data-heat-dock-toggle data-heat-explain="dock_toggle" aria-expanded="' + !dockCollapsed + '">' + (dockCollapsed ? "▴ Show controls" : "▾ Hide controls") + '</button><div class="heat-dock-body">' + body + "</div>";
      byId("Table").style.setProperty("--heat-dock-h", dock.offsetHeight + 24 + "px");
      byId("Table").style.setProperty("--heat-racers-h", byId("Racers").offsetHeight + "px");
    }

    function renderLog() {
      const rounds = view.history.filter((round) => !(view.phase === "round_over" && round.round === view.round)).slice().reverse();
      byId("LogBody").innerHTML = rounds.map((round) => '<div class="heat-log-round">Round ' + round.round + "</div>" + round.entries.map((entry) => '<p class="heat-log-entry">' + escape(nameOf(entry.player_id)) + ": " + (entry.cluttered ? "cluttered hand" : "speed " + entry.speed + ", " + (entry.moved >= 0 ? "+" : "") + entry.moved + " spaces") + (entry.spin_out ? ", spin-out" : "") + (entry.finished ? ", finished" : "") + "</p>").join("")).join("") || '<p class="heat-log-entry">No finished rounds yet.</p>';
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      renderStatus();
      renderBoard();
      renderRacers();
      renderDock();
      renderLog();
      explain.refresh();
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTip(node) {
      hideTip();
      const tip = byId("Tooltip");
      tip.textContent = node.dataset.heatTip || node.dataset.heatSpaceTip;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, rect.left));
      const below = rect.bottom + 6;
      const top = below + box.height > window.innerHeight - 8 ? Math.max(8, rect.top - box.height - 6) : below;
      tip.style.left = left + "px";
      tip.style.top = top + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function send(action) {
      if (busy || !view) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      socket.emit("game:action", { action: { ...action, step: view.step } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function commitAction(kind) {
      const player = me();
      if (!player) return;
      if (kind === "plan") {
        const plan = currentPlan();
        if (!plan || !plan.ready || !can("plan")) return;
        send({ type: "plan", gear: plan.gear, cards: plan.ids });
      } else if (kind === "discard") {
        if (!can("discard")) return;
        const cards = discardSel.slice();
        discardSel = [];
        send({ type: "discard", cards });
      } else if (kind === "react") {
        if (!can("react")) return;
        send({ type: "react" });
      } else if (can(kind)) {
        send({ type: kind });
      }
    }

    function toggleCard(id) {
      if (view.phase === "discard") {
        discardSel = discardSel.includes(id) ? discardSel.filter((value) => value !== id) : discardSel.concat(id);
      } else {
        const plan = currentPlan();
        if (!plan || plan.cluttered) return;
        if (selected.includes(id)) selected = selected.filter((value) => value !== id);
        else selected = selected.length < plan.gear ? selected.concat(id) : selected.slice(1).concat(id);
      }
      render();
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (explain.isActive()) return;
      const target = event.target;
      const commit = target.closest("[data-heat-commit]");
      if (commit && !commit.disabled) { commitAction(commit.dataset.heatCommit); return; }
      const gear = target.closest("[data-heat-gear]");
      if (gear && !gear.disabled) {
        gearChoice = Number(gear.dataset.heatGear);
        discardSel = [];
        selected = selected.slice(0, gearChoice);
        render();
        return;
      }
      const card = target.closest("[data-heat-card]");
      if (card && !card.disabled) { toggleCard(Number(card.dataset.heatCard)); return; }
      const effect = target.closest("[data-heat-effect]");
      if (effect && !effect.disabled && can("react")) {
        const action = { type: "react", effect: effect.dataset.heatEffect };
        if (action.effect === "cooldown") action.cooldown = cooldownChoice;
        send(action);
        return;
      }
      const cool = target.closest("[data-heat-cool]");
      if (cool && !cool.disabled) {
        const player = me();
        cooldownChoice = clamp(cooldownChoice + Number(cool.dataset.heatCool), 0, reactOptions(player).cooldownMax);
        render();
        return;
      }
      const slip = target.closest("[data-heat-slip]");
      if (slip && !slip.disabled) { send({ type: "slipstream", slipstream: slip.dataset.heatSlip === "yes" }); return; }
      if (target.closest("[data-heat-dock-toggle]")) { dockCollapsed = !dockCollapsed; renderDock(); explain.refresh(); return; }
      const car = target.closest("[data-heat-car]");
      if (car) { showTip(car); return; }
      const space = target.closest("[data-heat-space]");
      if (space) { showTip(space); clearSelection(); return; }
      const tip = target.closest("[data-heat-tip]");
      if (tip && !tip.closest("button")) { showTip(tip); return; }
      if (!target.closest("button, summary, details, a, select, label")) clearSelection();
    });
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest("[data-heat-tip]");
      if (node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-heat-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { const node = event.target.closest("[data-heat-tip]"); if (node) showTip(node); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (view) clearSelection();
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => {
      hideTip();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (view) { renderBoard(); renderDock(); } }, 150);
    });
    byId("Log").addEventListener("toggle", () => { if (view) explain.refresh(); });

    function syncRoom(room) {
      const lobby = !!room && room.game_type === GAME_ID && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      if (!room || room.game_type !== GAME_ID) { explain.exit(); help.close(); hideTip(); return; }
      if (lobby) {
        activeRoom = room.room_id;
        view = null;
        geo = null;
        resetSelection();
        busy = false;
        clearTimeout(requestTimer);
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
        if (lobbyRoom !== room.room_id) {
          lobbyRoom = room.room_id;
          byId("Track").value = room.game_config?.track || "usa";
          byId("Laps").value = String(room.game_config?.laps || DEFAULT_LAPS[byId("Track").value] || 2);
        }
      }
      const host = room.players?.[0];
      const locked = !lobby || Boolean(host && host.player_id !== (typeof playerId !== "undefined" ? playerId : null));
      byId("Track").disabled = locked;
      byId("Laps").disabled = locked;
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const previous = view;
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      byId("ConfigBox").classList.add("hidden");
      byId("ConfigBox").setAttribute("aria-hidden", "true");
      const fresh = !previous || previous.phase !== view.phase || previous.round !== view.round || previous.pending !== view.pending;
      if (fresh) resetSelection();
      const player = me();
      const handIds = new Set((player && player.hand ? player.hand : []).map((card) => card.id));
      selected = selected.filter((id) => handIds.has(id));
      discardSel = discardSel.filter((id) => handIds.has(id));
      if (gearChoice && player && Math.abs(gearChoice - player.gear) > 2) gearChoice = null;
      if (view.phase === "react" || view.phase === "slipstream") {
        const options = reactOptions(player);
        cooldownChoice = fresh ? options.cooldownMax : clamp(cooldownChoice, 0, options.cooldownMax);
      }
      if (!tracks || !geo || geo.id !== view.track.id) {
        render();
        ensureTracks().then(() => {
          if (!view) return;
          if (tracks && tracks[view.track.id]) geo = buildGeometry();
          render();
        });
        return;
      }
      render();
    }

    byId("Track").addEventListener("change", () => { byId("Laps").value = String(DEFAULT_LAPS[byId("Track").value] || 2); });
    window.getHeatConfig = () => ({ track: byId("Track").value, laps: Number(byId("Laps").value) });
    window.showHeatHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        byId("ConfigBox").classList.add("hidden");
        byId("ConfigBox").setAttribute("aria-hidden", "true");
        explain.exit();
        help.close();
        hideTip();
      }
    };
    window.renderHeatGameState = renderState;
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    socket.on("room:state", syncRoom);
    socket.on("system:info", (data) => { if (data.player_id && data.room_id === currentRoomState?.room_id) syncRoom(currentRoomState); });
    socket.on("system:error", () => { if (busy) { clearTimeout(requestTimer); busy = false; if (view) render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID && lastGameStatePayload.room_id === activeRoom && currentRoomState?.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
