(function () {
  "use strict";
  const GAME_ID = "formula_d";
  const TRACKS_URL = "/static/formula_d/tracks.json?v=2";
  const DEFAULT_TRACK = "riviera";
  const DEFAULT_LAPS = 1;
  const ORIGIN_WIDTH = 24;
  const MIN_WIDTH = 8;
  const WP = "🛠️";
  const COLORS = [
    { fill: "#d9483b", stroke: "#ffffff" },
    { fill: "#2f7ed8", stroke: "#ffffff" },
    { fill: "#2f9e5b", stroke: "#ffffff" },
    { fill: "#e3b505", stroke: "#1b1b1f" },
    { fill: "#2b2d33", stroke: "#ffffff" },
    { fill: "#c9d1d9", stroke: "#1b1b1f" },
    { fill: "#ea580c", stroke: "#ffffff" },
    { fill: "#8b5cf6", stroke: "#ffffff" },
    { fill: "#0d9488", stroke: "#ffffff" },
    { fill: "#ec4899", stroke: "#ffffff" }
  ];
  const SHAPES = ["circle", "square", "triangle", "diamond", "hexagon", "star", "pentagon", "cross", "ring", "hourglass"];
  const GEAR_INFO = {
    1: { die: "d4", min: 1, max: 2 },
    2: { die: "d6", min: 2, max: 4 },
    3: { die: "d8", min: 4, max: 8 },
    4: { die: "d12", min: 7, max: 12 },
    5: { die: "d20", min: 11, max: 20 },
    6: { die: "d30", min: 21, max: 30 }
  };
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  const FORMULA_D_HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "极限方程式 · Formula D", en: "Formula D" },
    basic: {
      win: { zh: "跑完规定的圈数后，最先冲过终点线的车获胜，其余名次按冲线先后排列。", en: "Finish the agreed number of laps first to win. Everyone else is ranked by the order in which they cross the line." },
      turn: { zh: "轮到你时先选挡位并掷对应的骰子，再沿赛道前进骰子点数相同的格数，可以换道或刹车。", en: "On your turn pick a gear and roll its die, then drive that many spaces along the track, changing lanes or braking when you need to." },
      key: { zh: "每个弯道都要求在弯内停够次数，停不够就冲出弯道并损失磨损点 WP(🛠️)，所以直道要快，弯前要慢。", en: "Every corner demands a number of stops inside it. Leaving early costs wear points WP(🛠️), so go fast on the straights and slow down before the corner." }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "回合流程", en: "Turn flow" },
        html: {
          zh: "<p>开局时每位车手掷一次黑骰 Black die(🎲) 决定发车位置，掷得最高的人拿到杆位。起步前再掷一次黑骰 Black die(🎲)。掷出 1 表示熄火，本轮不能动，下一轮直接用 1 挡起步。掷出 2 到 16 是正常起步，用 1 挡的骰子前进。掷出 17 到 20 是完美起步，立刻前进 4 格。</p><p>每轮按赛道上的位置从领先到落后依次行动，每个回合分两步：先选挡位 Gear(⚙️) 并掷骰，然后选一条车道前进。移动结束后如果停在别的车旁边或正后方，还要掷黑骰 Black die(🎲) 检查碰撞。每轮结束后所有人看过结算并点击 Next Round，下一轮才开始。</p>",
          en: "<p>At the start every driver rolls the black die Black die(🎲) for the grid, and the highest roll takes pole. Roll it again before moving off. A 1 is a stall, so the car waits a round and joins in first gear next round. A 2 to 16 is a normal start, and you roll the first-gear die. A 17 to 20 is a great start and the car moves 4 spaces at once.</p><p>Each round the cars act from the leader back. A turn has two steps: choose a gear Gear(⚙️) and roll, then drive along a lane. If you stop beside or right behind another car, both drivers roll the black die Black die(🎲) for a collision check. After every round the game pauses until everyone clicks Next Round.</p>"
        }
      },
      {
        id: "gears",
        label: { zh: "挡位与骰子", en: "Gears and dice" },
        html: {
          zh: "<p>挡位越高骰子越大，跑得越远，但弯前越难慢下来。升挡每次只能升一挡。降一挡免费，一次跨过多挡会磨损变速箱，每跨过一挡损失 1 点磨损点 WP(🛠️)。最多跨三挡，不能从 6 挡直接降到 1 挡。</p><table><thead><tr><th>挡位</th><th>骰子</th><th>前进格数</th></tr></thead><tbody><tr><td>1 挡</td><td>d4</td><td>1-2</td></tr><tr><td>2 挡</td><td>d6</td><td>2-4</td></tr><tr><td>3 挡</td><td>d8</td><td>4-8</td></tr><tr><td>4 挡</td><td>d12</td><td>7-12</td></tr><tr><td>5 挡</td><td>d20</td><td>11-20</td></tr><tr><td>6 挡</td><td>d30</td><td>21-30</td></tr></tbody></table><p>在 5 挡掷出 20 或在 6 挡掷出 30 会让引擎超负荷。移动结束后你和其他正在 5 挡或 6 挡的车手都要掷黑骰 Black die(🎲)，掷出 1 到 4 的车损失 1 点磨损点 WP(🛠️)。</p>",
          en: "<p>A higher gear throws a bigger die and covers more ground, but it is harder to slow down for the next corner. You may go up only one gear at a time. Dropping one gear is free, while skipping gears wears the gearbox and costs 1 wear point WP(🛠️) per skipped gear. You may skip at most three gears, and 6th gear cannot drop straight to 1st.</p><table><thead><tr><th>Gear</th><th>Die</th><th>Spaces</th></tr></thead><tbody><tr><td>1st</td><td>d4</td><td>1-2</td></tr><tr><td>2nd</td><td>d6</td><td>2-4</td></tr><tr><td>3rd</td><td>d8</td><td>4-8</td></tr><tr><td>4th</td><td>d12</td><td>7-12</td></tr><tr><td>5th</td><td>d20</td><td>11-20</td></tr><tr><td>6th</td><td>d30</td><td>21-30</td></tr></tbody></table><p>Rolling 20 in 5th gear or 30 in 6th gear strains the engine. After the move you and every other driver still in 5th or 6th gear roll the black die Black die(🎲), and a 1 to 4 costs that car 1 wear point WP(🛠️).</p>"
        }
      },
      {
        id: "corners",
        label: { zh: "弯道", en: "Corners" },
        html: {
          zh: "<p>赛道边的圆牌标出每个弯道的要求。红点 Stop dot(🔴) 的个数表示必须在弯内停下几次，下面的数字表示弯道从最短车道到最长车道一共有几格。移动结束时要停在弯道里才算一次停靠，停够次数之后，下一回合就可以直接开出去。</p><p>如果停靠次数不够就开出了弯道，就按开出弯道之后多走的格数损失磨损点 WP(🛠️)。要求停两次的弯道一次都没停，或者要求停三次的弯道只停了一次，这辆车直接出局。</p><p>弯道里不能换道，开出弯道的那一步也不能换道。弯内的格数按每条车道的弧长分配，内侧车道更短，但能停的位置也更少。同一回合里从一个弯道开进另一个弯道时，这次停靠不算在新的弯道上。</p>",
          en: "<p>The sign beside each corner shows what it demands. The number of red dots Stop dot(🔴) is how many times you must stop inside, and the numbers below give the corner length from the shortest lane to the longest. A stop only counts when your move ends inside the corner. Once you have enough stops, the next turn may leave without penalty.</p><p>Driving out with too few stops is an overshoot, and you lose wear points WP(🛠️) equal to the spaces you travelled past the exit. A car that makes no stop in a two-stop corner, or at most one stop in a three-stop corner, is out of the race.</p><p>You cannot change lanes inside a corner, nor on the step that leaves it. Corner spaces follow each lane's arc length, so the inside lane is shorter but offers fewer places to stop. If one move leaves one corner and ends in another, that stop does not count for the new corner.</p>"
        }
      },
      {
        id: "lanes",
        label: { zh: "车道、阻挡与碰撞", en: "Lanes, blocking and collisions" },
        html: {
          zh: "<p>赛道有三条车道，一格里只能有一辆车，不能从别的车上面开过去。直道上每走一格可以向相邻车道换一次道，一次移动最多换两次，而且只能朝同一个方向换。选车道决定了你在下一个弯道走几格，也决定了能不能绕开前车。</p><p>被前车挡住时必须刹车，少走的每一格都要支付 1 点磨损点 WP(🛠️)。你可以主动刹车来停在弯道里或者避开碰撞，代价同样是每少走一格支付 1 点磨损点 WP(🛠️)。</p><p>移动结束后，如果你的车停在别的车旁边或正后方，双方都要掷黑骰 Black die(🎲) 检查碰撞，掷出 1 到 4 的车损失 1 点磨损点 WP(🛠️)。</p>",
          en: "<p>The track has three lanes and a space holds only one car, so you can never drive through another car. On a straight you may move one lane sideways with each step, at most two lane changes per move, and only in one direction. Your lane decides how long the next corner is and whether you can get past the car ahead.</p><p>When another car blocks you, you must brake, and every space you give up costs 1 wear point WP(🛠️). You may also brake on purpose to stop inside a corner or to avoid a collision, at the same cost of 1 wear point WP(🛠️) per space.</p><p>If your move ends beside or directly behind another car, both drivers roll the black die Black die(🎲) for a collision check, and a 1 to 4 costs that car 1 wear point WP(🛠️).</p>"
        }
      },
      {
        id: "wear",
        label: { zh: "磨损点与淘汰", en: "Wear points and elimination" },
        html: {
          zh: "<p>每辆车开局有 18 点磨损点 WP(🛠️)。跨挡降挡、刹车、冲出弯道、碰撞和引擎超负荷都会消耗它，磨损点 WP(🛠️) 归零时这辆车出局。主动刹车和降挡都不能花掉最后一点，因为那样等于自己淘汰自己。</p><p>比赛在所有车冲线或出局后结束。终局面板会列出每辆车的名次、冲线轮次或出局原因、剩余磨损点 WP(🛠️) 以及各项损耗，每位玩家确认之后才能再来一局。</p>",
          en: "<p>Every car starts with 18 wear points WP(🛠️). Skipped gears, braking, overshooting, collisions and engine strain all spend them, and a car with none left is out of the race. Voluntary braking and downshifts can never spend your last point, because that would eliminate your own car.</p><p>The race ends when every car has finished or been eliminated. The final panel lists each car's place, finishing round or reason for elimination, remaining wear points WP(🛠️) and where the wear went, and every player confirms it before Play Again opens.</p>"
        }
      },
      {
        id: "icons",
        label: { zh: "图标", en: "Icons" },
        html: {
          zh: "<p>挡位 Gear(⚙️) 决定本回合用哪颗骰子。磨损点 WP(🛠️) 是车的耐久。骰子 Die(🎲) 显示本回合掷出的点数。终点旗 Finish(🏁) 表示这个落点会冲线。警示 Warning(⚠️) 表示这个落点会损失磨损点。</p><p>赛道图上的圆牌里，弯道名 Corner name(🔴) 旁边是弯道编号，红点 Stop dot(🔴) 的个数是需要停靠的次数，数字是弯道的格数范围。落点圈里绿色 Safe ring(🟢) 表示安全，黄色 Cost ring(🟡) 表示要付出磨损点，红色 Out ring(🔴) 表示会直接出局。</p>",
          en: "<p>Gear Gear(⚙️) decides which die you throw this turn. Wear points WP(🛠️) are your car's durability. The die Die(🎲) shows the roll for the turn. The flag Finish(🏁) marks a move that crosses the line. The warning sign Warning(⚠️) marks a destination that costs wear points.</p><p>On the track each sign shows the corner name Corner name(🔴), then red dots Stop dot(🔴) for the stops it demands, then its length range. Destination rings are green Safe ring(🟢) when the move is free, yellow Cost ring(🟡) when it costs wear points, and red Out ring(🔴) when it eliminates the car.</p>"
        }
      }
    ]
  };

  const FORMULA_D_EXPLAIN = {
    track: { zh: "选择赛道。每条赛道的弯道数量、要求和直道长度都不同。", en: "Choose the circuit. Each one has its own corners, stop requirements and straight lengths." },
    laps: { zh: "选择圈数。先冲过终点线的车获胜，其余名次按冲线顺序排列。", en: "Choose the number of laps. The first car across the line wins and the rest rank by crossing order." },
    corners: { zh: "按比赛顺序列出每个弯道的要求：名字、必须停靠的次数(🔴)和弯道格数范围。高亮的是你前方最近的弯道。", en: "Lists every corner in race order: its name, required stops(🔴) and length range. Your next corner is highlighted." },
    board: { zh: "赛道图。深灰色是路面，虚线分隔三条车道，红色区域是弯道，圆牌写着弯道的要求。黑白格线是起终点线。轮到你移动时，彩色圆圈是可以去的格子：绿色安全，黄色要付磨损点(🛠️)，红色会出局。", en: "The circuit. Dark grey is the road, dashed lines divide the three lanes, red zones are corners and the round signs show their demands. The chequered line is the start and finish. On your move the coloured rings are legal destinations: green is free, yellow costs wear points(🛠️) and red eliminates the car." },
    zoom_in: { zh: "放大地图。放大后可以在地图内拖动。", en: "Zoom in. Once zoomed in you can drag inside the map." },
    zoom_out: { zh: "缩小地图。", en: "Zoom out." },
    zoom_fit: { zh: "缩放到刚好显示整条赛道。此时地图内不能拖动，滑动地图会滚动页面。", en: "Fit the whole circuit on screen. The map cannot be dragged in this view, so swiping it scrolls the page." },
    zoom_origin: { zh: "按原大小显示地图，并以你的车为中心。", en: "Show the map at its original size, centred on your car." },
    zoom_me: { zh: "把地图中心移到你的车上。", en: "Centre the map on your car." },
    racers: { zh: "按当前名次排列的车手列表，显示圈数、挡位(⚙️)和磨损点(🛠️)。", en: "Drivers in current race order with lap, gear(⚙️) and wear points(🛠️)." },
    hint: { zh: "根据当前局面给出建议：现在可以做什么、优先做哪一步，以及这样做的理由。", en: "Advice for the current situation: what you can do now, which step comes first, and why." },
    log: { zh: "历轮记录：每轮每辆车用了什么挡位、掷出几点、前进几格以及损失了多少磨损点(🛠️)。", en: "Round history: each car's gear, roll, spaces moved and wear points(🛠️) lost." },
    gear: { zh: "选择本回合的挡位。挡位越高骰子越大。升挡每次只能升一挡，降一挡免费，跨挡降挡每跨一挡损失 1 点磨损点(🛠️)。", en: "Pick this turn's gear. Higher gears throw bigger dice. You may go up one gear at a time, down one gear for free, and each skipped gear on a downshift costs 1 wear point(🛠️)." },
    shift: { zh: "确认换到所选挡位并掷骰。掷出的点数就是本回合必须前进的格数，除非你付磨损点(🛠️)刹车。", en: "Confirm the chosen gear and roll. The roll is how many spaces you must move unless you pay wear points(🛠️) to brake." },
    move_option: { zh: "一个可选的落点。数字是前进的格数，下面是要付出的磨损点(🛠️)或得到的弯道停靠。点击后在地图上预览路线。", en: "One legal destination. The number is the spaces moved and the line below shows the wear points(🛠️) it costs or the corner stop it earns. Tap it to preview the route on the map." },
    move: { zh: "确认把车开到所选落点。少走的格数会按每格 1 点磨损点(🛠️)支付刹车费用。", en: "Confirm the move to the selected destination. Every space you give up costs 1 wear point(🛠️) in braking." },
    cancel: { zh: "取消这个选择，重新挑一个落点。", en: "Cancel this selection and pick another destination." },
    next_round: { zh: "确认看过本轮结算。全员点击后才会开始下一轮。", en: "Acknowledge this round. The next round starts only after every player clicks." },
    confirm_end: { zh: "确认最终排名。所有人确认后，Room Control 才会开放 Play Again。", en: "Confirm the final standings. Room Control enables Play Again only after everyone confirms." },
    dock_toggle: { zh: "收起或展开这块操作区，方便查看赛道。", en: "Collapse or expand this panel so the track stays visible." },
    sign: { zh: "弯道牌。上面的红点(🔴)个数表示必须在弯内停靠的次数，下面的数字是弯道从最短车道到最长车道的格数。", en: "Corner sign. The red dots(🔴) show how many stops the corner demands, and the numbers give its length from the shortest lane to the longest." },
    die: { zh: "本回合掷出的点数。挡位(⚙️)越高点数越大。", en: "The roll for this turn. Higher gears(⚙️) roll bigger numbers." }
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const byId = (suffix) => document.getElementById("formulaD" + suffix);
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
    let tracks = null;
    let tracksPromise = null;
    let boardError = "";
    let geo = null;
    let cam = { x: 0, y: 0, w: 40, h: 30, fitW: 40, fitH: 30, fit: true };
    let selectedGear = null;
    let selectedKey = null;
    let dockCollapsed = false;
    let drag = null;
    let pinch = null;
    let suppressClick = false;
    let anim = null;
    let animKey = "";
    let dieKey = "";
    const pointers = new Map();

    const help = window.obgCreateHelp(FORMULA_D_HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-formula-d-explain",
      explanations: FORMULA_D_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#formulaDHelpBtn", "#formulaDExplainBtn", "#formulaDHintBtn"]
    });

    const tr = (zh, en) => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? en : zh);
    const me = () => (view ? view.players.find((player) => player.player_id === view.you) : null);
    const playerById = (playerId) => (view ? view.players.find((player) => player.player_id === playerId) : null);
    const nameOf = (playerId) => playerById(playerId)?.name || "Driver";
    const can = (kind) => !busy && !!view && view.legal_actions.includes(kind);
    const indexOf = (player) => (view && player ? view.players.indexOf(player) : 0);
    const ordinal = (place) => place + (["th", "st", "nd", "rd"][place % 100 > 10 && place % 100 < 14 ? 0 : place % 10] || "th");
    const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function starPoints(outer, inner) {
      const points = [];
      for (let i = 0; i < 10; i++) {
        const radius = i % 2 ? inner : outer;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        points.push((Math.cos(angle) * radius).toFixed(2) + "," + (Math.sin(angle) * radius).toFixed(2));
      }
      return points.join(" ");
    }

    function regularPoints(radius, sides, rotation) {
      const points = [];
      for (let i = 0; i < sides; i++) {
        const angle = rotation + (i * 2 * Math.PI) / sides;
        points.push((Math.cos(angle) * radius).toFixed(2) + "," + (Math.sin(angle) * radius).toFixed(2));
      }
      return points.join(" ");
    }

    function shapeMarkup(shape, radius, color) {
      const attrs = 'fill="' + color.fill + '" stroke="' + color.stroke + '" stroke-width="' + Math.max(0.02, radius * 0.22).toFixed(3) + '" stroke-linejoin="round"';
      if (shape === "square") return '<rect x="' + (-radius * 0.86).toFixed(3) + '" y="' + (-radius * 0.86).toFixed(3) + '" width="' + (radius * 1.72).toFixed(3) + '" height="' + (radius * 1.72).toFixed(3) + '" rx="' + (radius * 0.22).toFixed(3) + '" ' + attrs + "/>";
      if (shape === "triangle") return '<polygon points="0,' + (-radius * 1.12).toFixed(3) + " " + (radius * 1.05).toFixed(3) + "," + (radius * 0.82).toFixed(3) + " " + (-radius * 1.05).toFixed(3) + "," + (radius * 0.82).toFixed(3) + '" ' + attrs + "/>";
      if (shape === "diamond") return '<polygon points="0,' + (-radius * 1.15).toFixed(3) + " " + (radius * 1.15).toFixed(3) + ",0 0," + (radius * 1.15).toFixed(3) + " " + (-radius * 1.15).toFixed(3) + ',0" ' + attrs + "/>";
      if (shape === "hexagon") return '<polygon points="' + regularPoints(radius * 1.08, 6, Math.PI / 6) + '" ' + attrs + "/>";
      if (shape === "pentagon") return '<polygon points="' + regularPoints(radius * 1.12, 5, -Math.PI / 2) + '" ' + attrs + "/>";
      if (shape === "star") return '<polygon points="' + starPoints(radius * 1.22, radius * 0.55) + '" ' + attrs + "/>";
      if (shape === "cross") {
        const a = radius * 0.36;
        const b = radius * 1.02;
        const pts = [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]];
        return '<polygon points="' + pts.map((pt) => pt[0].toFixed(3) + "," + pt[1].toFixed(3)).join(" ") + '" ' + attrs + "/>";
      }
      if (shape === "ring") return '<circle r="' + (radius * 0.92).toFixed(3) + '" ' + attrs + ' fill="none" stroke="' + color.fill + '" stroke-width="' + (radius * 0.5).toFixed(3) + '"/><circle r="' + (radius * 0.92).toFixed(3) + '" fill="none" stroke="' + color.stroke + '" stroke-width="' + (radius * 0.14).toFixed(3) + '"/>';
      if (shape === "hourglass") return '<polygon points="' + (-radius).toFixed(3) + "," + (-radius).toFixed(3) + " " + radius.toFixed(3) + "," + (-radius).toFixed(3) + " 0,0 " + radius.toFixed(3) + "," + radius.toFixed(3) + " " + (-radius).toFixed(3) + "," + radius.toFixed(3) + ' 0,0" ' + attrs + "/>";
      return '<circle r="' + radius.toFixed(3) + '" ' + attrs + "/>";
    }

    function marker(player, size) {
      const index = Math.max(0, indexOf(player));
      return '<svg class="fd-marker" viewBox="-12 -12 24 24" width="' + (size || 16) + '" height="' + (size || 16) + '" aria-hidden="true">' + shapeMarkup(SHAPES[index % SHAPES.length], 9, COLORS[index % COLORS.length]) + "</svg>";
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

    function raceOrder() {
      const rank = (player) => (player.finished ? 0 : player.eliminated ? 2 : 1);
      return view.players.slice().sort((a, b) => {
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        if (a.finished && b.finished) return (a.place || 99) - (b.place || 99);
        return b.dist - a.dist || a.grid - b.grid;
      });
    }

    function nextCornerFor(player) {
      if (!geo || !player || !player.on_track) return null;
      const p = geo.cells[player.cell].p;
      const corners = view.track.corners;
      for (let i = 0; i < corners.length; i++) {
        if (corners[i].p0 > p + 0.01) return corners[i];
      }
      return corners[0] || null;
    }

    function optionRisk(option) {
      if (option.eliminate) return "deadly";
      if (option.brake + option.overshoot > 0) return "wear";
      return "safe";
    }

    function optionCost(option) {
      const bits = [];
      if (option.brake) bits.push("brake -" + option.brake + " " + WP);
      if (option.overshoot) bits.push("overshoot -" + option.overshoot + " " + WP);
      if (option.eliminate) bits.push("⚠ out of race");
      if (option.stop) bits.push("stop " + option.stop.count + "/" + option.stop.need + " in " + option.stop.name);
      if (option.finish) bits.push("🏁 finish");
      return bits.join(" · ");
    }

    function selectedOption() {
      if (!view || !selectedKey) return null;
      return view.move_options.find((option) => option.cell + ":" + option.steps === selectedKey) || null;
    }

    function stateText() {
      if (!view) return "";
      const total = view.players.length;
      if (busy) return "Sending…";
      if (view.phase === "shift") return view.pending === view.you ? "Your turn: choose a gear" : nameOf(view.pending) + " is choosing a gear";
      if (view.phase === "move") return view.pending === view.you ? "Your turn: pick a destination" : nameOf(view.pending) + " is picking a destination";
      if (view.phase === "round_over") return "Round complete · " + view.ready.length + "/" + total + " ready";
      if (view.phase === "final_review") return "Race over · " + view.ready.length + "/" + total + " confirmed";
      if (view.phase === "game_over") return "Race over";
      return "";
    }

    function renderStatus() {
      const player = me();
      byId("Round").textContent = "ROUND " + view.round;
      byId("TrackName").textContent = view.track.name + " · " + view.track.laps + (view.track.laps === 1 ? " lap" : " laps");
      const next = player ? nextCornerFor(player) : null;
      byId("Corners").innerHTML = view.track.corners.map((corner) => {
        const banked = player && player.corner_stops ? player.corner_stops[String(corner.id)] || 0 : 0;
        const tip = corner.name + " · stop " + corner.stops + (corner.stops === 1 ? " time" : " times") + " inside · path " + corner.shortest + "-" + corner.longest + " spaces" + (banked ? " · you have " + banked + "/" + corner.stops : "");
        return '<span class="fd-corner-chip' + (next && next.id === corner.id ? " next" : "") + '" data-formula-d-tip="' + escape(tip) + '" tabindex="0">' + escape(corner.name) + " " + "●".repeat(corner.stops) + " " + corner.shortest + "-" + corner.longest + "</span>";
      }).join("");
      byId("State").textContent = stateText();
    }

    function racerStatus(player) {
      if (player.finished) return { icon: "🏁", text: ordinal(player.place || 1), done: true, out: false };
      if (player.eliminated) return { icon: "✕", text: "out", done: false, out: true };
      if (view.pending === player.player_id) return { icon: "⏳", text: "driving", done: false, out: false };
      if (view.phase === "round_over" || view.phase === "final_review") {
        return player.ready ? { icon: "✓", text: "ready", done: true, out: false } : { icon: "…", text: "reviewing", done: false, out: false };
      }
      return { icon: "", text: "", done: false, out: false };
    }

    function renderRacers() {
      const laps = view.track.laps;
      byId("Racers").innerHTML = raceOrder().map((player) => {
        const mine = player.player_id === view.you;
        const status = racerStatus(player);
        const tip = player.name + " · " + (player.finished ? "finished in round " + player.finish_round : player.eliminated ? "out of the race" : "lap " + player.lap + "/" + laps + " · " + player.to_go + " units to the finish") + " · gear " + player.gear + " · " + player.wp + " wear points";
        return '<div class="fd-racer' + (mine ? " fd-mine" : "") + (player.on_track ? "" : " fd-out") + '" data-formula-d-tip="' + escape(tip) + '" tabindex="0">'
          + marker(player, 14)
          + '<span class="fd-racer-name">' + escape(player.name) + (mine ? ' <span class="fd-racer-extra">(you)</span>' : "") + "</span>"
          + '<span class="fd-racer-meta"><span class="fd-racer-extra">' + (player.finished ? "finished" : "L" + player.lap + "/" + laps) + " · </span>⚙️<b>" + player.gear + "</b> · " + WP + "<b>" + player.wp + "</b></span>"
          + '<span class="fd-racer-status' + (status.done ? " done" : "") + (status.out ? " out" : "") + '">' + status.icon + (status.text ? '<span class="fd-status-text"> ' + status.text + "</span>" : "") + "</span></div>";
      }).join("");
    }

    function gearAdvice(gear) {
      const advice = view.advice;
      if (!advice || advice.phase !== "shift") return null;
      return advice.options.find((row) => row.gear === gear) || null;
    }

    function gearPreview(player, gear) {
      const info = GEAR_INFO[gear];
      const option = view.gear_options.find((row) => row.gear === gear);
      const cost = option && option.cost ? " Downshift cost " + option.cost + " " + WP + "." : " Free.";
      const advice = gearAdvice(gear);
      let risk = "";
      if (advice) {
        if (advice.risk === "eliminate") risk = ' <span class="fd-warn">⚠ some rolls eliminate this car.</span>';
        else if (advice.risk === "wear") risk = ' <span class="fd-warn">⚠ ' + advice.wear_faces + " of " + advice.faces + " rolls cost wear points (up to " + advice.worst_wear + " " + WP + ").</span>";
        else risk = " Every roll has a safe destination.";
      }
      return "Gear " + gear + " (" + info.die + ") rolls " + info.min + "-" + info.max + " spaces." + cost + risk;
    }

    function shiftHTML(player) {
      const options = view.gear_options;
      if (selectedGear === null || !options.some((row) => row.gear === selectedGear && row.allowed)) {
        selectedGear = options.some((row) => row.gear === player.gear && row.allowed) ? player.gear : (options.find((row) => row.allowed) || { gear: player.gear }).gear;
      }
      const gears = options.map((row) => {
        const info = GEAR_INFO[row.gear];
        const cost = row.gear === player.gear ? "stay" : row.cost === null ? "blocked" : row.cost ? "-" + row.cost + " " + WP : "free";
        const cls = "fd-gear" + (row.gear === player.gear ? " current" : "") + (row.gear === selectedGear ? " active" : "");
        return '<button type="button" class="' + cls + '" data-fd-gear="' + row.gear + '" data-formula-d-explain="gear" aria-pressed="' + (row.gear === selectedGear) + '"' + (row.allowed && !busy ? "" : " disabled") + ">" + row.gear
          + "<small>" + info.die + " · " + info.min + "-" + info.max + "</small><em>" + cost + "</em></button>";
      }).join("");
      const chosen = options.find((row) => row.gear === selectedGear);
      const ready = !!chosen && chosen.allowed && can("shift");
      return '<div class="fd-dock-head"><strong>Your turn</strong><span class="fd-muted">Gear ' + player.gear + " · " + WP + " " + player.wp + '</span></div>'
        + '<div class="fd-gears" role="group" aria-label="Gear">' + gears + "</div>"
        + '<p class="fd-preview">' + gearPreview(player, selectedGear) + "</p>"
        + '<div class="fd-actions"><button type="button" class="fd-primary" data-fd-commit="shift" data-formula-d-explain="shift"' + (ready ? "" : " disabled") + ">" + (busy ? "Sending…" : "🎲 Shift to gear " + selectedGear + " & roll") + "</button></div>";
    }

    function moveHTML() {
      const turn = view.turn;
      const die = '<div class="fd-die' + (dieKey !== turn.player_id + ":" + turn.round + ":" + turn.roll ? " fd-die-pop" : "") + '" data-formula-d-explain="die">🎲 ' + turn.roll + "<small>gear " + turn.gear + " · " + (turn.die || "great start") + "</small></div>";
      const options = view.move_options.slice().sort((a, b) => b.steps - a.steps || a.cell - b.cell);
      const chips = options.slice(0, 18).map((option) => {
        const risk = optionRisk(option);
        const cost = optionCost(option);
        const key = option.cell + ":" + option.steps;
        return '<button type="button" class="fd-opt ' + risk + (selectedKey === key ? " selected" : "") + '" data-fd-cell="' + option.cell + '" data-fd-steps="' + option.steps + '" data-formula-d-explain="move_option" aria-pressed="' + (selectedKey === key) + '">'
          + option.steps + (option.steps === 1 ? " space" : " spaces") + "<small>" + escape(cost || "free") + "</small></button>";
      }).join("");
      const chosen = selectedOption();
      const detail = chosen
        ? "Selected: " + chosen.steps + (chosen.steps === 1 ? " space" : " spaces") + (chosen.brake || chosen.overshoot ? " · costs " + (chosen.brake + chosen.overshoot) + " " + WP : "") + (chosen.stop ? " · banks stop " + chosen.stop.count + "/" + chosen.stop.need + " in " + chosen.stop.name : "")
        : "Tap a ring on the track or a chip below. Tap it again to confirm.";
      const player = me();
      return '<div class="fd-dock-head"><strong>Your move</strong><span class="fd-muted">' + WP + " " + (player ? player.wp : "") + '</span></div>'
        + die
        + '<p class="fd-preview">' + escape(detail) + "</p>"
        + '<div class="fd-options" role="group" aria-label="Destinations">' + chips + "</div>"
        + '<div class="fd-actions"><button type="button" class="fd-primary" data-fd-commit="move" data-formula-d-explain="move"' + (chosen && can("move") ? "" : " disabled") + ">" + (busy ? "Sending…" : "✓ Move " + (chosen ? chosen.steps + (chosen.steps === 1 ? " space" : " spaces") : "here")) + "</button></div>";
    }

    function waitingHTML() {
      const turn = view.turn;
      const who = escape(nameOf(view.pending));
      const head = '<div class="fd-dock-head"><strong>' + who + (view.phase === "shift" ? " is choosing a gear" : " is choosing a destination") + '</strong><span class="fd-muted">gear ' + (turn ? turn.gear : "") + "</span></div>";
      const die = turn && turn.roll ? '<div class="fd-die">🎲 ' + turn.roll + "<small>" + escape(nameOf(view.pending)) + " · gear " + turn.gear + "</small></div>" : "";
      return head + die + '<p class="fd-preview">Watch the board: the car moves as soon as the choice is made.</p>';
    }

    function entryBits(entry) {
      const bits = [];
      if (entry.start_kind === "stall") bits.push("<b>stalled at the start</b>");
      if (entry.start_kind === "great") bits.push("great start +4");
      if (entry.start_kind === "restart") bits.push("restarted in 1st");
      bits.push("gear " + entry.gear_from + "→" + entry.gear);
      if (entry.roll) bits.push("rolled " + entry.roll);
      if (entry.steps) bits.push("+" + entry.steps + " spaces");
      if (entry.shift_cost) bits.push("shift -" + entry.shift_cost + " " + WP);
      if (entry.brake) bits.push("brake -" + entry.brake + " " + WP);
      (entry.overshoots || []).forEach((item) => bits.push("<b>overshot " + escape(item.name) + " (" + item.have + "/" + item.need + " stops) -" + item.penalty + " " + WP + "</b>"));
      if (entry.stop) bits.push("stop " + entry.stop.count + "/" + entry.stop.need + " in " + escape(entry.stop.name));
      (entry.collisions || []).forEach((row) => {
        if (row.their_loss || row.my_loss) bits.push("collision with " + escape(nameOf(row.player_id)) + " (-" + (row.my_loss || 0) + "/" + (row.their_loss || 0) + " " + WP + ")");
      });
      if (entry.motor) bits.push("engine check" + (entry.motor.loss ? " <b>-" + entry.motor.loss + " " + WP + "</b>" : " ok"));
      if (entry.finished) bits.push("🏁 finished " + ordinal(entry.place || 1));
      if (entry.eliminated) bits.push("<b>out of the race</b>");
      return bits.join(" · ");
    }

    function entryHTML(entry) {
      const player = playerById(entry.player_id);
      return '<li class="' + (entry.player_id === view.you ? "fd-mine" : "") + '"><div class="fd-entry-head">' + marker(player) + escape(player ? player.name : "Driver") + '</div><div class="fd-entry-bits">' + entryBits(entry) + "</div></li>";
    }

    function standingsHTML() {
      const rows = view.standings.map((row) => {
        const player = playerById(row.player_id);
        const stats = row.stats || {};
        const result = row.status === "finished"
          ? "finished in round " + row.round
          : "out in round " + row.round + " · " + (row.reason === "overshoot" ? "overshot a corner" : "no wear points left");
        const bits = [
          WP + " " + row.wp + " left",
          "overshoot " + (stats.overshoot_wp || 0),
          "brake " + (stats.brake_wp || 0),
          "crash " + (stats.collision_wp || 0),
          "engine " + (stats.engine_wp || 0),
          "shift " + (stats.shift_wp || 0),
          "top ⚙️ " + (stats.top_gear || 1),
        ].join(" · ");
        return '<li class="' + (row.player_id === view.you ? "fd-mine" : "") + '"><div class="fd-entry-head"><span class="fd-place">' + ordinal(row.place) + "</span>" + marker(player) + escape(player ? player.name : "Driver") + '<span class="fd-entry-result">' + escape(result) + '</span></div><div class="fd-entry-bits">' + escape(bits) + "</div></li>";
      }).join("");
      return '<ul class="fd-review fd-standings" aria-label="Final standings">' + rows + "</ul>";
    }

    function reviewHTML(final) {
      const total = view.players.length;
      const player = me();
      if (final) {
        const action = view.phase === "game_over"
          ? '<span class="fd-muted">All results confirmed · use Play Again in Room Control.</span>'
          : '<button type="button" class="fd-primary" data-fd-commit="confirm_end" data-formula-d-explain="confirm_end"' + (can("confirm_end") ? "" : " disabled") + ">" + (player.ready ? "Waiting for " + (total - view.ready.length) + " driver(s)…" : "✓ Confirm results") + "</button>";
        return '<div class="fd-dock-head"><strong>🏁 ' + escape(view.winners.map(nameOf).join(" & ")) + ' wins</strong><span class="fd-muted">' + view.ready.length + "/" + total + ' confirmed</span></div>' + standingsHTML() + '<div class="fd-actions">' + action + "</div>";
      }
      const entries = view.round_entries.map(entryHTML).join("");
      return '<div class="fd-dock-head"><strong>Round ' + view.round + ' complete</strong><span class="fd-muted">' + view.ready.length + "/" + total + ' ready</span></div><ul class="fd-review">' + entries + '</ul><div class="fd-actions"><button type="button" class="fd-primary" data-fd-commit="next_round" data-formula-d-explain="next_round"' + (can("next_round") ? "" : " disabled") + ">" + (player.ready ? "Waiting for " + (total - view.ready.length) + " driver(s)…" : "Next Round") + "</button></div>";
    }

    function renderDock() {
      const dock = byId("Dock");
      const player = me();
      if (!player) {
        dock.innerHTML = "";
        return;
      }
      let body = "";
      if (view.phase === "shift") body = view.pending === view.you ? shiftHTML(player) : waitingHTML();
      else if (view.phase === "move") body = view.pending === view.you ? moveHTML() : waitingHTML();
      else if (view.phase === "round_over") body = reviewHTML(false);
      else body = reviewHTML(true);
      dock.className = "fd-dock" + (dockCollapsed ? " collapsed" : "");
      dock.innerHTML = '<button type="button" class="fd-dock-toggle" data-fd-dock-toggle data-formula-d-explain="dock_toggle" aria-expanded="' + !dockCollapsed + '">' + (dockCollapsed ? "▴ Show controls" : "▾ Hide controls") + '</button><div class="fd-dock-body">' + body + "</div>";
      byId("Table").style.setProperty("--fd-dock-h", dock.offsetHeight + 24 + "px");
      byId("Table").style.setProperty("--fd-racers-h", byId("Racers").offsetHeight + "px");
      if (view.turn && view.turn.roll) dieKey = view.turn.player_id + ":" + view.turn.round + ":" + view.turn.roll;
    }

    function renderLog() {
      const rounds = view.history.filter((round) => !(view.phase === "round_over" && round.round === view.round)).slice().reverse();
      byId("LogBody").innerHTML = rounds.map((round) => '<div class="fd-log-round">Round ' + round.round + "</div>" + round.entries.map((entry) => '<p class="fd-log-entry">' + escape(nameOf(entry.player_id)) + ": " + entryBits(entry) + "</p>").join("")).join("") || '<p class="fd-log-entry">No finished rounds yet.</p>';
    }

    function boardRect() {
      const svg = byId("Board");
      return svg ? svg.getBoundingClientRect() : { width: 640, height: 480, left: 0, top: 0 };
    }

    function applyCam(rerender) {
      const svg = byId("Board");
      if (!svg) return;
      svg.setAttribute("viewBox", (cam.x - cam.w / 2).toFixed(3) + " " + (cam.y - cam.h / 2).toFixed(3) + " " + cam.w.toFixed(3) + " " + cam.h.toFixed(3));
      svg.classList.toggle("fd-pannable", !cam.fit);
      if (rerender) {
        renderBoard();
      } else {
        renderConfirm();
      }
    }

    const isNarrow = () => window.innerWidth < 700;
    let narrowMode = isNarrow();

    function layoutBoard() {
      const svg = byId("Board");
      if (!svg || !geo) return;
      narrowMode = isNarrow();
      if (narrowMode) {
        svg.style.aspectRatio = "auto";
        svg.style.height = clamp(Math.round(window.innerHeight * 0.4), 240, 520) + "px";
      } else {
        svg.style.height = "";
        svg.style.aspectRatio = (geo.bounds[2] - geo.bounds[0]) + " / " + (geo.bounds[3] - geo.bounds[1]);
      }
    }

    function myCell() {
      const player = me();
      return player && geo && geo.cells[player.cell] ? geo.cells[player.cell] : null;
    }

    // Desktop starts fitted; phones start centred on the player's car at a
    // readable zoom, because the whole circuit is too small to tap there.
    function initialCam() {
      if (!geo) return;
      layoutBoard();
      fitCam();
      if (narrowMode) {
        const cell = myCell();
        zoomTo(ORIGIN_WIDTH, cell ? { x: cell.x, y: cell.y } : null);
        if (cell) centerOn(cell.x, cell.y);
      }
    }

    function keepMyCarVisible() {
      if (cam.fit || !geo) return;
      const cell = myCell();
      if (!cell) return;
      if (Math.abs(cell.x - cam.x) > cam.w * 0.32 || Math.abs(cell.y - cam.y) > cam.h * 0.32) centerOn(cell.x, cell.y);
    }

    function fitCam() {
      if (!geo) return;
      const rect = boardRect();
      const aspect = (rect.width || 640) / (rect.height || 480);
      const bw = geo.bounds[2] - geo.bounds[0];
      const bh = geo.bounds[3] - geo.bounds[1];
      let w = bw;
      let h = bh;
      if (w / h < aspect) w = h * aspect; else h = w / aspect;
      cam = { x: (geo.bounds[0] + geo.bounds[2]) / 2, y: (geo.bounds[1] + geo.bounds[3]) / 2, w: w, h: h, fitW: w, fitH: h, fit: true };
      applyCam(true);
    }

    function zoomTo(width, anchor) {
      if (!geo) return;
      const rect = boardRect();
      const aspect = (rect.width || 640) / (rect.height || 480);
      const target = clamp(width, MIN_WIDTH, cam.fitW);
      if (Math.abs(target - cam.w) < 1e-6) return;
      const ratio = target / cam.w;
      const ax = anchor ? anchor.x : cam.x;
      const ay = anchor ? anchor.y : cam.y;
      cam.x = ax + (cam.x - ax) * ratio;
      cam.y = ay + (cam.y - ay) * ratio;
      cam.w = target;
      cam.h = target / aspect;
      cam.fit = Math.abs(target - cam.fitW) < 1e-6;
      applyCam(true);
    }

    function centerOn(x, y) {
      cam.x = x;
      cam.y = y;
      applyCam(false);
    }

    function mapPoint(clientX, clientY) {
      const svg = byId("Board");
      const ctm = svg.getScreenCTM();
      if (!ctm) return null;
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      const mapped = point.matrixTransform(ctm.inverse());
      return { x: mapped.x, y: mapped.y };
    }

    function sampleAt(p) {
      const line = geo.centerline;
      for (let i = 1; i < line.length; i++) {
        if (line[i][2] >= p) {
          const a = line[i - 1];
          const b = line[i];
          const t = (p - a[2]) / Math.max(1e-6, b[2] - a[2]);
          return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[3] + (b[3] - a[3]) * t];
        }
      }
      const last = line[line.length - 1];
      return [last[0], last[1], last[3]];
    }

    function bandPoints(p0, p1) {
      const left = [];
      const right = [];
      geo.centerline.forEach((sample) => {
        if (sample[2] < p0 || sample[2] > p1) return;
        const nx = -Math.sin(sample[3]);
        const ny = Math.cos(sample[3]);
        left.push([sample[0] + geo.road_half * nx, sample[1] + geo.road_half * ny]);
        right.push([sample[0] - geo.road_half * nx, sample[1] - geo.road_half * ny]);
      });
      return { left: left, right: right };
    }

    function polyPath(points, close) {
      return "M" + points.map((point) => point[0].toFixed(2) + "," + point[1].toFixed(2)).join(" L") + (close ? " Z" : "");
    }

    function cellTip(cellId) {
      const cell = geo.cells[cellId];
      let text = "Lane " + (cell.lane + 1);
      if (cell.corner !== null && view) {
        const corner = view.track.corners.find((item) => item.id === cell.corner);
        if (corner) text += " · inside " + corner.name + " (stop " + corner.stops + "x)";
      }
      return text;
    }

    function renderBoard() {
      const svg = byId("Board");
      if (!svg) return;
      if (!geo || !view) {
        svg.setAttribute("viewBox", "0 0 600 400");
        svg.innerHTML = '<text x="300" y="200" text-anchor="middle" fill="#ffffff" font-size="18">' + escape(boardError || "Loading track…") + "</text>";
        return;
      }
      const rect = boardRect();
      const u = cam.w / Math.max(1, rect.width);
      const px = (value) => (value * u).toFixed(3);
      const parts = [];
      const road = polyPath(geo.left_edge.concat(geo.right_edge.slice().reverse()), true);
      parts.push('<path class="fd-road-shadow" d="' + road + '" transform="translate(0 0.25)"/>');
      parts.push('<path class="fd-road" d="' + road + '"/>');
      geo.corners.forEach((corner) => {
        const band = bandPoints(corner.p0, corner.p1);
        if (band.left.length < 2) return;
        parts.push('<path class="fd-corner-zone" d="' + polyPath(band.left.concat(band.right.slice().reverse()), true) + '"/>');
      });
      geo.lane_dividers.forEach((line) => parts.push('<path class="fd-lane-div" d="' + polyPath(line, false) + '"/>'));
      parts.push(geo.cells.map((cell) => '<line class="fd-cell-line" x1="' + cell.line[0] + '" y1="' + cell.line[1] + '" x2="' + cell.line[2] + '" y2="' + cell.line[3] + '"/>').join(""));
      geo.corners.forEach((corner) => {
        const band = bandPoints(corner.p0, corner.p1);
        if (band.left.length < 2) return;
        [band.left, band.right].forEach((edge) => {
          parts.push('<path class="fd-kerb" d="' + polyPath(edge, false) + '"/>');
          parts.push('<path class="fd-kerb-alt" d="' + polyPath(edge, false) + '"/>');
        });
        [corner.p0, corner.p1].forEach((p) => {
          const sample = sampleAt(p);
          const nx = -Math.sin(sample[2]);
          const ny = Math.cos(sample[2]);
          const x1 = (sample[0] + geo.road_half * nx).toFixed(2);
          const y1 = (sample[1] + geo.road_half * ny).toFixed(2);
          const x2 = (sample[0] - geo.road_half * nx).toFixed(2);
          const y2 = (sample[1] - geo.road_half * ny).toFixed(2);
          parts.push('<line class="fd-corner-line" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/><line class="fd-corner-line-alt" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>');
        });
      });
      const start = geo.start_line;
      parts.push('<line class="fd-start" x1="' + start[0] + '" y1="' + start[1] + '" x2="' + start[2] + '" y2="' + start[3] + '"/><line class="fd-start fd-start-alt" x1="' + start[0] + '" y1="' + start[1] + '" x2="' + start[2] + '" y2="' + start[3] + '"/>');
      geo.grid.slice(0, view.players.length).forEach((slot) => {
        const cell = geo.cells[slot.cell];
        parts.push('<text class="fd-grid-num" x="' + cell.x + '" y="' + cell.y + '" font-size="' + px(9) + '">' + (slot.slot + 1) + "</text>");
      });
      parts.push(geo.cells.map((cell) => '<circle class="fd-hit" cx="' + cell.x + '" cy="' + cell.y + '" r="' + px(13) + '" data-fd-cell="' + cell.id + '" data-formula-d-tip="' + escape(cellTip(cell.id)) + '"/>').join(""));

      if (view.phase === "move" && view.move_options.length) {
        const best = new Map();
        view.move_options.forEach((option) => {
          const current = best.get(option.cell);
          if (!current || option.brake + option.overshoot < current.brake + current.overshoot || (option.brake + option.overshoot === current.brake + current.overshoot && option.steps > current.steps)) {
            best.set(option.cell, option);
          }
        });
        const chosen = selectedOption();
        best.forEach((option, cellId) => {
          const cell = geo.cells[cellId];
          const selected = chosen && chosen.cell === cellId;
          const risk = optionRisk(option);
          parts.push('<circle class="fd-opt-ring ' + risk + (selected ? " selected" : "") + (can("move") ? "" : " locked") + '" cx="' + cell.x + '" cy="' + cell.y + '" r="' + px(12) + '" data-fd-cell="' + cellId + '" data-fd-steps="' + option.steps + '" data-formula-d-tip="' + escape(option.steps + " spaces · " + (optionCost(option) || "free")) + '"><title>' + escape(option.steps + " spaces") + "</title></circle>");
        });
        if (chosen) {
          const points = chosen.path.map((cellId) => [geo.cells[cellId].x, geo.cells[cellId].y]);
          if (points.length > 1) parts.push('<path class="fd-path" d="' + polyPath(points, false) + '"/>');
          const end = geo.cells[chosen.cell];
          parts.push('<circle class="fd-ghost" cx="' + end.x + '" cy="' + end.y + '" r="' + px(13) + '"/>');
        }
      }

      const player = me();
      const next = player ? nextCornerFor(player) : null;
      const signW = rect.width < 380 ? 40 : rect.width < 520 ? 46 : 56;
      const signScale = signW / 56;
      const signH = Math.round(signW * 0.8);
      geo.corners.forEach((corner) => {
        const banked = player && player.corner_stops ? player.corner_stops[String(corner.id)] || 0 : 0;
        const tip = corner.name + " · stop " + corner.stops + "x inside · path " + corner.shortest + "-" + corner.longest + " spaces" + (banked ? " · you have " + banked + "/" + corner.stops : "");
        const w = Number(px(signW));
        const h = Number(px(signH));
        // Keep the whole sign inside the fitted bounds so it never clips.
        const sx = clamp(corner.sign[0], geo.bounds[0] + w / 2, geo.bounds[2] - w / 2);
        const sy = clamp(corner.sign[1], geo.bounds[1] + h / 2, geo.bounds[3] - h / 2);
        parts.push('<g class="fd-sign" transform="translate(' + sx.toFixed(2) + ',' + sy.toFixed(2) + ')" data-formula-d-explain="sign" data-formula-d-tip="' + escape(tip) + '">'
          + '<rect class="fd-sign-bg' + (next && next.id === corner.id ? " next" : "") + '" x="' + (-w / 2).toFixed(3) + '" y="' + (-h / 2).toFixed(3) + '" width="' + w.toFixed(3) + '" height="' + h.toFixed(3) + '" rx="' + px(6 * signScale) + '"/>'
          + '<text class="fd-sign-name" x="0" y="' + px(-9 * signScale) + '" font-size="' + px(11 * signScale) + '">' + escape(corner.name) + "</text>"
          + '<text class="fd-sign-dots" x="0" y="' + px(3 * signScale) + '" font-size="' + px(11 * signScale) + '">' + "●".repeat(corner.stops) + "</text>"
          + '<text class="fd-sign-range" x="0" y="' + px(15 * signScale) + '" font-size="' + px(10 * signScale) + '">' + corner.shortest + "-" + corner.longest + "</text></g>");
      });
      parts.push('<g id="formulaDCars"></g>');
      svg.innerHTML = parts.join("");
      applyCam(false);
      renderCars(performance.now());
    }

    function renderCars(now) {
      const layer = byId("Cars");
      if (!layer || !geo || !view) return;
      const rect = boardRect();
      const u = cam.w / Math.max(1, rect.width);
      const radius = 9 * u;
      const parts = [];
      view.players.forEach((player) => {
        if (!player.on_track) return;
        let cell = geo.cells[player.cell];
        if (anim && anim.playerId === player.player_id && anim.path.length > 1) {
          const f = clamp((now - anim.start) / anim.duration, 0, 1);
          const k = anim.path.length - 1;
          const pos = f * k;
          const i = Math.min(k - 1, Math.floor(pos));
          const t = pos - i;
          const a = geo.cells[anim.path[i]];
          const b = geo.cells[anim.path[i + 1]];
          cell = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }
        const mine = player.player_id === view.you;
        const index = Math.max(0, indexOf(player));
        const size = mine ? radius * 1.18 : radius;
        const tip = player.name + " · lap " + player.lap + "/" + view.track.laps + " · gear " + player.gear + " · " + WP + " " + player.wp;
        parts.push('<g class="fd-car' + (mine ? " fd-car-mine" : "") + '" transform="translate(' + cell.x.toFixed(3) + "," + cell.y.toFixed(3) + ')" data-fd-car="' + escape(player.player_id) + '" data-formula-d-tip="' + escape(tip) + '">'
          + '<circle r="' + (size * 1.6).toFixed(3) + '" fill="transparent"/>'
          + (mine ? '<circle class="fd-car-pulse" r="' + (size * 1.5).toFixed(3) + '"/>' : "")
          + shapeMarkup(SHAPES[index % SHAPES.length], size, COLORS[index % COLORS.length]) + "</g>");
      });
      layer.innerHTML = parts.join("");
    }

    function startAnimation() {
      const last = view.last_move;
      if (!last || !geo || !last.path || last.path.length < 2) return;
      const key = last.player_id + ":" + last.round + ":" + last.path.join(",");
      if (key === animKey) return;
      animKey = key;
      if (reducedMotion()) return;
      anim = { playerId: last.player_id, path: last.path, start: performance.now(), duration: 720 };
      const step = (now) => {
        if (!anim || !view) return;
        renderCars(now);
        if (now - anim.start < anim.duration) {
          window.requestAnimationFrame(step);
        } else {
          anim = null;
          renderCars(performance.now());
        }
      };
      window.requestAnimationFrame(step);
    }

    function renderConfirm() {
      const box = byId("Confirm");
      const chosen = selectedOption();
      if (!chosen || !can("move") || !geo) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
      }
      const cell = geo.cells[chosen.cell];
      const svg = byId("Board");
      const wrap = byId("Map");
      const wrapRect = wrap.getBoundingClientRect();
      const ctm = svg.getScreenCTM();
      let x = wrapRect.width / 2;
      let y = wrapRect.height / 2;
      if (ctm) {
        const point = svg.createSVGPoint();
        point.x = cell.x;
        point.y = cell.y;
        const screen = point.matrixTransform(ctm);
        x = screen.x - wrapRect.left;
        y = screen.y - wrapRect.top;
      }
      const cost = optionCost(chosen);
      box.innerHTML = '<div class="fd-confirm-text"><b>Move ' + chosen.steps + (chosen.steps === 1 ? " space" : " spaces") + '</b><span>' + escape(cost || "free") + '</span></div>'
        + '<button type="button" class="fd-confirm-yes" data-fd-confirm="yes" data-formula-d-explain="move">✓ Move</button>'
        + '<button type="button" class="fd-confirm-no" data-fd-confirm="no" data-formula-d-explain="cancel" aria-label="Cancel">✕</button>';
      box.classList.remove("hidden");
      const bw = box.offsetWidth;
      const bh = box.offsetHeight;
      const left = clamp(x - bw / 2, 6, Math.max(6, wrapRect.width - bw - 6));
      let top = y - bh - 16;
      if (top < 38) top = Math.min(Math.max(38, wrapRect.height - bh - 6), y + 18);
      box.style.left = left + "px";
      box.style.top = Math.max(6, top) + "px";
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
      renderConfirm();
      explain.refresh();
      hintWidget.refresh();
    }

    function hintItems() {
      const player = me();
      if (!view || !player) return null;
      const wait = { now: tr(nameOf(view.pending) + " 正在行动。", nameOf(view.pending) + " is driving."), items: [{ rank: tr("等待", "Wait"), kind: "alt", title: tr("看对手的挡位和落点", "Watch their gear and destination"), why: [tr("轮到你时再点 Hint。", "Open Hint again when it is your turn.")] }] };
      if (view.phase === "shift") {
        if (view.pending !== view.you) return wait;
        const advice = view.advice;
        if (!advice || !advice.options.length) return { now: tr("选择本回合的挡位。", "Pick this turn's gear."), items: [] };
        const items = advice.options.slice(0, 3).map((row, index) => {
          const labels = [[tr("首选", "Best"), "best"], [tr("备选", "Alternative"), "alt"], [tr("再备选", "Second choice"), "alt"]];
          const bad = row.eliminate;
          const why = [
            tr("掷 " + row.die + "，范围 " + row.min + "-" + row.max + " 格，平均前进 " + row.avg_gain + " 格。", "Rolls " + row.die + " for " + row.min + "-" + row.max + " spaces, about " + row.avg_gain + " spaces on average."),
            row.eliminate ? tr("有些点数会让你冲出弯道并直接出局。", "Some rolls overshoot a corner and put the car out of the race.")
              : row.wear_faces ? tr(row.wear_faces + " 个点数（共 " + row.faces + " 个）会损失磨损点，最多 " + row.worst_wear + " " + WP + "。", row.wear_faces + " of " + row.faces + " rolls cost wear points, up to " + row.worst_wear + " " + WP + ".")
                : tr("每个点数都有不付磨损点的落点。", "Every roll has a destination that costs nothing."),
            row.cost ? tr("跨挡降挡要付 " + row.cost + " " + WP + "。", "Skipping gears costs " + row.cost + " " + WP + ".") : tr("换挡免费。", "The shift is free.")
          ];
          return { rank: bad ? tr("不建议", "Avoid") : labels[index][0], kind: bad ? "avoid" : labels[index][1], title: tr("换到 " + row.gear + " 挡", "Shift to gear " + row.gear), why: why };
        });
        const corner = nextCornerFor(player);
        if (corner) items.push({ rank: tr("局势", "Situation"), kind: "alt", title: tr("下一个弯道 " + corner.name + " 要停 " + corner.stops + " 次", "Next corner " + corner.name + " needs " + corner.stops + (corner.stops === 1 ? " stop" : " stops")), why: [tr("弯道长度 " + corner.shortest + "-" + corner.longest + " 格，你现在有 " + player.wp + " " + WP + "。", "It is " + corner.shortest + "-" + corner.longest + " spaces long and you have " + player.wp + " " + WP + ".")] });
        return { now: tr("决定本回合的挡位。", "Decide this turn's gear."), items: items };
      }
      if (view.phase === "move") {
        if (view.pending !== view.you) return wait;
        const advice = view.advice;
        if (!advice || !advice.options.length) return { now: tr("选一个落点。", "Pick a destination."), items: [] };
        const items = advice.options.slice(0, 3).map((row, index) => {
          const labels = [[tr("首选", "Best"), "best"], [tr("备选", "Alternative"), "alt"], [tr("再备选", "Second choice"), "alt"]];
          const bad = row.eliminate;
          const why = [];
          if (row.eliminate) why.push(tr("这个落点会冲出弯道并直接出局。", "This destination overshoots a corner and puts the car out."));
          if (row.brake || row.overshoot) why.push(tr("要付 " + (row.brake + row.overshoot) + " " + WP + "（刹车 " + row.brake + "，冲出弯道 " + row.overshoot + "）。", "Costs " + (row.brake + row.overshoot) + " " + WP + " (" + row.brake + " braking, " + row.overshoot + " overshoot)."));
          else why.push(tr("不付磨损点。", "Costs no wear points."));
          if (row.stop) why.push(tr("在 " + row.stop.name + " 里记下一次停靠（" + row.stop.count + "/" + row.stop.need + "）。", "Banks stop " + row.stop.count + "/" + row.stop.need + " in " + row.stop.name + "."));
          if (row.neighbors) why.push(tr("停在 " + row.neighbors + " 辆车旁边或后面，双方都要掷碰撞骰。", "Ends beside or behind " + row.neighbors + " car(s), so both sides roll for a collision."));
          if (row.finish) why.push(tr("直接冲过终点线。", "Crosses the finish line."));
          return { rank: bad ? tr("不建议", "Avoid") : labels[index][0], kind: bad ? "avoid" : labels[index][1], title: tr("前进 " + row.steps + " 格到 " + (row.lane + 1) + " 号车道", "Move " + row.steps + (row.steps === 1 ? " space" : " spaces") + " into lane " + (row.lane + 1)), why: why };
        });
        const deadly = advice.options.find((row) => row.eliminate);
        if (deadly && !items.some((item) => item.kind === "avoid")) items.push({ rank: tr("不建议", "Avoid"), kind: "avoid", title: tr("前进 " + deadly.steps + " 格的落点", "The " + deadly.steps + "-space destination"), why: [tr("停靠次数不够，会直接出局。", "Too few stops in the corner, so the car is eliminated.")] });
        items.push({ rank: tr("局势", "Situation"), kind: "alt", title: tr("你还有 " + player.wp + " " + WP, "You have " + player.wp + " " + WP + " left"), why: [tr("掷出了 " + view.turn.roll + " 点，少走的每一格要付 1 " + WP + "。", "You rolled " + view.turn.roll + ", and every space you give up costs 1 " + WP + ".")] });
        return { now: tr("选一个落点前进。", "Choose where to stop."), items: items };
      }
      if (view.phase === "round_over") {
        return { now: tr("本轮已结算。", "This round is done."), items: [{ rank: tr("首选", "Best"), kind: "best", title: tr("点 Next Round", "Click Next Round"), why: [tr("先看本轮结算，全员确认后进入下一轮。", "Check the results. The next round starts once everyone confirms.")] }] };
      }
      if (view.phase === "final_review") {
        return { now: tr("比赛结束，确认最终排名。", "The race is over. Confirm the final standings."), items: [{ rank: tr("首选", "Best"), kind: "best", title: tr("点确认结果", "Confirm the results"), why: [tr("全员确认后 Room Control 才开放 Play Again。", "Room Control opens Play Again once everyone confirms.")] }] };
      }
      return { now: tr("比赛已结束。", "The race is over."), items: [{ rank: tr("提示", "Note"), kind: "alt", title: tr("用 Room Control 的 Play Again 再来一局", "Use Play Again in Room Control"), why: [tr("也可以换一条赛道或圈数。", "You can also pick another circuit or lap count.")] }] };
    }

    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      title: { zh: "提示 · Formula D", en: "Hint · Formula D" },
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: () => {
        if (!view) return "";
        const data = hintItems();
        if (!data) return '<p class="fd-hint-now">' + escape(tr("暂时没有可提示的内容。", "No hint is available right now.")) + "</p>";
        return '<p class="fd-hint-now">' + escape(data.now) + '</p><ol class="fd-hint-list">' + data.items.map((item) => '<li class="' + item.kind + '"><div class="fd-hint-head"><span class="fd-hint-rank">' + escape(item.rank) + "</span><span>" + escape(item.title) + '</span></div><ul class="fd-hint-why">' + item.why.map((line) => "<li>" + escape(line) + "</li>").join("") + "</ul></li>").join("") + "</ol>";
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTip(node) {
      const text = node.dataset.formulaDTip;
      if (!text) return;
      hideTip();
      const tip = byId("Tooltip");
      tip.textContent = text;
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

    function clearSelection() {
      if (selectedKey === null && selectedGear === null) return;
      selectedKey = null;
      selectedGear = null;
      render();
    }

    function send(action) {
      if (busy || !view) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function selectOption(cellId, steps) {
      const option = view.move_options.find((item) => item.cell === cellId && item.steps === steps)
        || view.move_options.find((item) => item.cell === cellId);
      if (!option) return false;
      const key = option.cell + ":" + option.steps;
      if (selectedKey === key && can("move")) {
        send({ type: "move", cell: option.cell, steps: option.steps });
        return true;
      }
      selectedKey = key;
      render();
      return true;
    }

    function commit(kind) {
      if (kind === "shift") {
        if (!can("shift") || selectedGear === null) return;
        send({ type: "shift", gear: selectedGear });
      } else if (kind === "move") {
        const chosen = selectedOption();
        if (!chosen || !can("move")) return;
        send({ type: "move", cell: chosen.cell, steps: chosen.steps });
      } else if (can(kind)) {
        send({ type: kind });
      }
    }

    function zoomAction(kind) {
      if (!geo) return;
      if (kind === "fit") fitCam();
      else if (kind === "in") zoomTo(cam.w / 1.4);
      else if (kind === "out") zoomTo(cam.w * 1.4);
      else if (kind === "origin") {
        const player = me();
        const cell = player ? geo.cells[player.cell] : null;
        zoomTo(ORIGIN_WIDTH, cell ? { x: cell.x, y: cell.y } : null);
        if (cell) centerOn(cell.x, cell.y);
      } else if (kind === "me") {
        const player = me();
        if (!player) return;
        const cell = geo.cells[player.cell];
        if (cam.fit) zoomTo(ORIGIN_WIDTH, { x: cell.x, y: cell.y });
        centerOn(cell.x, cell.y);
      }
    }

    const boardWrap = byId("Map");
    boardWrap.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button")) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, camX: cam.x, camY: cam.y };
      } else if (pointers.size === 2) {
        drag = null;
        const pair = Array.from(pointers.values());
        pinch = { dist: Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y) || 1, w: cam.w };
      }
    });
    boardWrap.addEventListener("pointermove", (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch && pointers.size >= 2) {
        const pair = Array.from(pointers.values());
        const dist = Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y) || 1;
        const midpoint = mapPoint((pair[0].x + pair[1].x) / 2, (pair[0].y + pair[1].y) / 2);
        zoomTo(pinch.w * (pinch.dist / dist), midpoint);
        pinch.dist = dist;
        pinch.w = cam.w;
        return;
      }
      if (drag && drag.id === event.pointerId) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (Math.hypot(dx, dy) > 8) drag.moved = true;
        if (drag.moved && !cam.fit) {
          const rect = boardRect();
          cam.x = drag.camX - (dx * cam.w) / Math.max(1, rect.width);
          cam.y = drag.camY - (dy * cam.h) / Math.max(1, rect.height);
          applyCam(false);
        }
      }
    });
    function endPointer(event) {
      pointers.delete(event.pointerId);
      if (pinch && pointers.size < 2) {
        pinch = null;
        renderBoard();
      }
      if (drag && drag.id === event.pointerId) {
        if (drag.moved) suppressClick = true;
        drag = null;
      }
    }
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);
    boardWrap.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(event.deltaY < 0 ? cam.w / 1.18 : cam.w * 1.18, mapPoint(event.clientX, event.clientY));
    }, { passive: false });

    panel.addEventListener("click", (event) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (explain.isActive()) return;
      const target = event.target;
      const zoom = target.closest("[data-fd-zoom]");
      if (zoom && !zoom.disabled) { zoomAction(zoom.dataset.fdZoom); return; }
      const confirmButton = target.closest("[data-fd-confirm]");
      if (confirmButton) {
        if (confirmButton.dataset.fdConfirm === "yes") commit("move");
        else { selectedKey = null; render(); }
        return;
      }
      const commitButton = target.closest("[data-fd-commit]");
      if (commitButton && !commitButton.disabled) { commit(commitButton.dataset.fdCommit); return; }
      const gear = target.closest("[data-fd-gear]");
      if (gear && !gear.disabled) { selectedGear = Number(gear.dataset.fdGear); render(); return; }
      const cell = target.closest("[data-fd-cell]");
      if (cell) {
        const cellId = Number(cell.dataset.fdCell);
        const steps = cell.dataset.fdSteps ? Number(cell.dataset.fdSteps) : null;
        if (view && view.phase === "move" && can("move")) {
          if (steps !== null && selectOption(cellId, steps)) return;
          const option = view.move_options.find((item) => item.cell === cellId);
          if (option && selectOption(cellId, option.steps)) return;
        }
        showTip(cell);
        return;
      }
      if (target.closest("[data-fd-dock-toggle]")) { dockCollapsed = !dockCollapsed; renderDock(); explain.refresh(); return; }
      const car = target.closest("[data-fd-car]");
      if (car) { showTip(car); return; }
      const tip = target.closest("[data-formula-d-tip]");
      if (tip && !tip.closest("button")) { showTip(tip); return; }
      if (!target.closest("button, summary, details, a, select, label")) clearSelection();
    });
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest("[data-formula-d-tip]");
      if (node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-formula-d-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { const node = event.target.closest("[data-formula-d-tip]"); if (node) showTip(node); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (view) clearSelection();
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => {
      hideTip();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!view || !geo) return;
        if (isNarrow() !== narrowMode) initialCam();
        else if (cam.fit) { layoutBoard(); fitCam(); }
        else { layoutBoard(); applyCam(true); }
        renderDock();
      }, 150);
    });
    byId("Log").addEventListener("toggle", () => { if (view) explain.refresh(); });

    function syncRoom(room) {
      const lobby = !!room && room.game_type === GAME_ID && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      if (!room || room.game_type !== GAME_ID) { explain.exit(); help.close(); hintWidget.close(); hideTip(); return; }
      if (lobby) {
        activeRoom = room.room_id;
        view = null;
        geo = null;
        anim = null;
        animKey = "";
        selectedGear = null;
        selectedKey = null;
        busy = false;
        clearTimeout(requestTimer);
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
        if (lobbyRoom !== room.room_id) {
          lobbyRoom = room.room_id;
          byId("Track").value = (room.game_config && room.game_config.track) || DEFAULT_TRACK;
          byId("Laps").value = String((room.game_config && room.game_config.laps) || DEFAULT_LAPS);
        }
      }
      const host = room.players && room.players[0];
      const locked = !lobby || Boolean(host && host.player_id !== (typeof playerId !== "undefined" ? playerId : null));
      byId("Track").disabled = locked;
      byId("Laps").disabled = locked;
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const previous = view;
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      byId("ConfigBox").classList.add("hidden");
      byId("ConfigBox").setAttribute("aria-hidden", "true");
      const fresh = !previous || previous.phase !== view.phase || previous.step !== view.step || previous.pending !== view.pending;
      if (fresh) {
        selectedKey = null;
        if (view.phase === "shift") selectedGear = null;
      }
      if (selectedKey && !view.move_options.some((option) => option.cell + ":" + option.steps === selectedKey)) selectedKey = null;
      const trackChanged = !geo || !tracks || !tracks[view.track.id];
      if (trackChanged) {
        ensureTracks().then(() => {
          if (!view) return;
          if (tracks && tracks[view.track.id]) {
            geo = tracks[view.track.id];
            initialCam();
          }
          startAnimation();
          render();
        });
      }
      if (tracks && tracks[view.track.id] && geo !== tracks[view.track.id]) {
        geo = tracks[view.track.id];
        initialCam();
      }
      keepMyCarVisible();
      startAnimation();
      render();
    }

    window.getFormulaDConfig = () => ({ track: byId("Track").value, laps: Number(byId("Laps").value) });
    window.updateFormulaDConfigUI = () => { if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState); };
    window.showFormulaDHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      const gamePanel = panel.closest(".game-panel");
      if (gamePanel) gamePanel.classList.toggle("formula-d-game", !!visible);
      if (!visible) {
        byId("ConfigBox").classList.add("hidden");
        byId("ConfigBox").setAttribute("aria-hidden", "true");
        explain.exit();
        help.close();
        hintWidget.close();
        hideTip();
      }
    };
    window.renderFormulaDGameState = renderState;
    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    socket.on("room:state", syncRoom);
    socket.on("system:info", (data) => { if (data.player_id && data.room_id === (typeof currentRoomState !== "undefined" ? currentRoomState && currentRoomState.room_id : null)) syncRoom(currentRoomState); });
    socket.on("system:error", () => { if (busy) { clearTimeout(requestTimer); busy = false; if (view) render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID && lastGameStatePayload.room_id === activeRoom && currentRoomState && currentRoomState.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
