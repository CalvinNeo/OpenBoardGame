/* Get on Board: New York (请上车：纽约) board UI.
 * Map, route builder, score sheet, Help / Explain / Hint. */
(() => {
  "use strict";

  const GAME_ID = "get_on_board";
  const PREFIX = "getOnBoard";
  const byId = (id) => document.getElementById(PREFIX + id);
  const panel = byId("Panel");
  if (!panel) return;

  const el = {
    status: byId("Status"),
    round: byId("Round"),
    mapWrap: byId("MapWrap"),
    map: byId("Map"),
    turn: byId("Turn"),
    sheet: byId("Sheet"),
    players: byId("Players"),
    final: byId("Final"),
    actions: byId("Actions"),
    tip: byId("Tip"),
    hintBtn: byId("HintBtn"),
    helpBtn: byId("HelpBtn"),
    explainBtn: byId("ExplainBtn"),
  };
  if (!el.map || !el.status) return;

  const MAP_W = 784;
  const MAP_H = 1240;
  const CELL_W = 118;
  const CELL_H = 96;
  const PAD_X = 44;
  const PAD_Y = 44;
  const PLAYER_COLORS = ["#d9534f", "#3b82c4", "#3f9a5a", "#d89a1e", "#8e5bb5"];
  const TURN_PENALTIES = [1, 2, 2, 2, 3];
  const TOURIST_PARKING = [2, 5, 9, 14];
  const BUSINESS_PARKING = [2, 4, 6];
  const BUSINESS_BONUS = ["👵", "📷", "🎓"];

  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESC[ch]);
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const t = (zh, en) => (lang() === "en" ? en : zh);

  const KINDS = {
    light: { glyph: "🚦", zh: "绿灯", en: "Green light" },
    senior: { bg: "#f08a4b", glyph: "👵", zh: "老年乘客", en: "Senior" },
    student: { bg: "#f4d35e", glyph: "🎓", zh: "学生", en: "Student" },
    tourist: { bg: "#6ec1c8", glyph: "📷", zh: "游客", en: "Tourist" },
    business: { bg: "#b98bd0", glyph: "💼", zh: "商务人士", en: "Professional" },
    yellow: { border: "#e0a81e", glyph: "🏫", zh: "大学", en: "University" },
    purple: { border: "#9a5bb5", glyph: "🏢", zh: "商务大厦", en: "Office tower" },
    blue: { border: "#3aa6c9", glyph: "⛵", zh: "浅蓝景点", en: "Light-blue spot" },
    dark: { border: "#4a5568", glyph: "🏛️", zh: "深色景点", en: "Dark spot" },
  };
  const NODE_EFFECT = {
    light: { zh: "本轮路线停在这里可以多放一段，停在下一个绿灯还能继续。", en: "Ending the round's route here lets you place one extra marker, and chains through further green lights." },
    senior: { zh: "划掉记录纸最上面一格老年位，格子上印的分数在终局相加。", en: "Cross off the top free senior space. Its printed value scores at the end." },
    student: { zh: "划掉学生区前两行的一格。终局得分是学生数乘大学数。", en: "Cross off a space in the first two student rows. Students score is students × universities." },
    tourist: { zh: "在游客区当前行从左往右划一格。", en: "Cross off the next space in the current tourist row." },
    business: { zh: "在商务区当前行从左往右划一格。", en: "Cross off the next space in the current professional row." },
    yellow: { zh: "划掉一格大学位。每多一所大学，学生区的乘数就多 1。", en: "Cross off a university space. Every university raises the student multiplier by one." },
    purple: { zh: "给商务区当前行停车（2/4/6 分），并按列多送一位乘客。", en: "Parks the current professional row (2/4/6 points) and grants the column's bonus passenger." },
    blue: { zh: "给游客区当前行停车（2/5/9/14 分），并记一次浅蓝景点到访。", en: "Parks the current tourist row (2/5/9/14 points) and records a light-blue visit." },
    dark: { zh: "给游客区当前行停车（2/5/9/14 分），并记一次深色景点到访。", en: "Parks the current tourist row (2/5/9/14 points) and records a dark visit." },
  };
  const STAR_NAMES = {
    Columbia: { zh: "哥伦比亚大学", en: "Columbia" },
    Guggenheim: { zh: "古根海姆美术馆", en: "Guggenheim" },
    "Times Square": { zh: "时代广场", en: "Times Square" },
    "Wall Street": { zh: "华尔街", en: "Wall Street" },
  };
  const nodeKey = (node) => (node.kind === "passenger" || node.kind === "place" ? node.subtype : "light");
  const shapeText = (shape) => ({
    S1: t("直线 1 段", "1 straight"),
    S2: t("直线 2 段", "2 straight"),
    S3: t("直线 3 段", "3 straight"),
    T1: t("1 个弯 · 2 段", "1 turn · 2 markers"),
    T2: t("2 个弯 · 3 段", "2 turns · 3 markers"),
  }[shape] || shape);

  const EXPLANATIONS = {
    map: {
      zh: "纽约版图（🗺️）：每个路口有乘客、地点或绿灯（🚦）。轮到你时，蓝色描边的路口是可以走的下一步。点路线末端可以撤回一段。深色道路永远拥堵。",
      en: "New York map (🗺️): every intersection holds a passenger, a place or a green light (🚦). On your turn the blue-ringed intersections are the legal next steps. Tap the end of your route to undo a marker. Dark roads are always jammed.",
    },
    ticket: {
      zh: "本轮车票（🎫）：颜色决定记录纸顶部可用的两格形状。同色的两格各只能用一次，第二次出现同色车票时只能用剩下的那格。",
      en: "Ticket this round (🎫): its colour selects the two boxes at the top of your sheet. Each box may be used once, so the second ticket of a colour forces the remaining box.",
    },
    shapes: {
      zh: "路线形状：决定本轮必须放几段、中间拐几个弯。上一轮末尾和本轮第一段之间的弯不算。",
      en: "Route shape: fixes how many markers you place and how many turns they make. The join with last round's route never counts as a turn.",
    },
    turn_adjust: {
      zh: "转弯调整（↪）：每按一次 ± 改一个弯，并划掉一格转弯格。整局最多 5 格，扣 1/2/2/2/3 分。段数不能改。",
      en: "Turn adjust (↪): each ± changes the turn count by one and crosses off a turn box. Five boxes per game, costing 1/2/2/2/3 points. The marker count never changes.",
    },
    draft_status: {
      zh: "路线进度：显示已放段数、已出现的弯数，以及这条路是否符合车票形状。",
      en: "Route progress: markers placed, turns made, and whether the route matches the ticket shape.",
    },
    start_pick: {
      zh: "出发点：二选一，出发棋子会放在对应编号的绿灯路口（🚦）。两个选择都合法，选离个人目标字母更近的更容易完成目标。",
      en: "Departure: pick one of two tickets. Your pawn goes on the green light (🚦) with that number. Both are legal. The one nearer your personal letters is easier to complete.",
    },
    confirm_route: {
      zh: "确认路线：提交本轮路线，提交后不能再改。经过的乘客、地点和拥堵会立刻结算。",
      en: "Confirm route: submit this round's route. It cannot be changed afterwards. Passengers, places and traffic are settled immediately.",
    },
    undo_route: {
      zh: "撤回：去掉路线的最后一段。直接点路线末端那个路口效果相同。",
      en: "Undo: removes the last marker. Tapping the end of the route does the same.",
    },
    skip_route: {
      zh: "跳过本轮：只有在本轮没有任何不重复经过路口的合法路线时才出现。跳过不会出局，但这一轮拿不到任何东西。",
      en: "Skip round: only offered when no route avoids revisiting your own intersections. Skipping keeps you in the game but scores nothing this round.",
    },
    next_round: {
      zh: "下一轮：所有玩家确认后，检查员（👮）顺时针轮换并翻开新车票。",
      en: "Next Round: once everyone confirms, the inspector (👮) passes clockwise and a new ticket is revealed.",
    },
    confirm_end: {
      zh: "确认终局：每位玩家确认一次，全员确认后房间才能再来一局。",
      en: "Confirm results: every player confirms once, then the room can start again.",
    },
    round_summary: {
      zh: "本轮小结（📋）：每个人这一轮铺了几段、接到了什么、停车多少、添了几格拥堵。和你有关的条目会加粗。",
      en: "Round summary (📋): markers placed, pickups, parked buses and traffic for each player. Your own entry is bold.",
    },
    final_panel: {
      zh: "终局计分（🏁）：逐项列出每位玩家的分数来源，方便核对。出局的玩家总分记 0。",
      en: "Final scoring (🏁): every category for each player, so you can check where the points came from. Eliminated players score 0.",
    },
    sheet: {
      zh: "记录纸（📝）：你已经接到的乘客、停车的巴士、观光地标、拥堵和转弯调整，以及按当前进度算出的分数。",
      en: "Score sheet (📝): passengers collected, parked buses, sightseeing spots, traffic and turn adjustments, plus the score you would have right now.",
    },
    seniors: {
      zh: "老年乘客（👵）：每接一位划掉最上面一格，格子上印的分数在终局相加（1/1/1/2/2/2/3/3）。",
      en: "Seniors (👵): each pickup crosses off the top free space. Printed values score at the end (1/1/1/2/2/2/3/3).",
    },
    students: {
      zh: "学生（🎓）与大学（🏫）：终局得分是学生数乘大学数，再加上黄色观光地标记下的数。虚线圈的实习生位只能靠商务停车奖励填写。",
      en: "Students (🎓) and universities (🏫): students × universities, plus the number written in the yellow star space. Dashed intern spaces only fill through the professional bonus.",
    },
    tourists: {
      zh: "游客（📷）与景点（⛵/🏛️）：到浅蓝或深色景点时，当前这一行游客停车，分数是这行最后一格下面的数（2/5/9/14），这一行剩下的格子作废。没有停车的行终局只拿一半（向下取整）。",
      en: "Tourists (📷) and spots (⛵/🏛️): reaching a light-blue or dark spot parks the current row for the value under its last crossed space (2/5/9/14) and voids the rest of the row. Unparked rows score half at the end, rounded down.",
    },
    business: {
      zh: "商务人士（💼）与商务大厦（🏢）：到紫色大厦时当前行停车（2/4/6 分），并按列多送一位乘客（👵/📷/🎓）。",
      en: "Professionals (💼) and office towers (🏢): reaching a purple tower parks the current row (2/4/6 points) and grants the column's bonus passenger (👵/📷/🎓).",
    },
    stars: {
      zh: "观光地标（★）：到达时在同色星格写下当时已有的同色乘客数，终局直接加分。两个游客星格（时代广场和古根海姆）只取较大的一个。",
      en: "Sightseeing spots (★): on arrival you write the matching passengers you already have. It scores at the end. The two tourist stars (Times Square and Guggenheim) only count the larger one.",
    },
    jam: {
      zh: "拥堵（🚗）：走别人走过的路，每有一个别人的标记划一格。黑色道路再多划一格。记录纸前 7 格里只有第 2、4、6 格扣 1 分，其余每格都扣 1 分。",
      en: "Traffic (🚗): each other player's marker on a road crosses off one jam space, and black roads cross off one more. In the first seven spaces only the 2nd, 4th and 6th cost a point. Every later space costs one.",
    },
    turn_boxes: {
      zh: "转弯调整格（↪）：每划一格可以多一个或少一个弯。整局 5 格，扣分依次是 1/2/2/2/3。",
      en: "Turn boxes (↪): each crossed box buys one more or one fewer turn. Five per game, costing 1/2/2/2/3 points.",
    },
    common: {
      zh: "公共目标（🎯）：开局随机翻出两张。轮末检查，本轮第一个完成的玩家拿 10 分，之后完成的拿 6 分。",
      en: "Common objectives (🎯): two are drawn at setup and checked at the end of each round. Completing one in the same round as its first completion scores 10, later completions score 6.",
    },
    personal: {
      zh: "个人目标（🔒）：连上卡上的 3 个字母路口得 10 分。字母路口在版图上用黑圈标出。",
      en: "Personal objective (🔒): connect all three lettered intersections on your card for 10 points. Letters appear in black circles on the map.",
    },
    players: {
      zh: "玩家列表：颜色标记、姓名、当前分数和状态。轮到谁一目了然。",
      en: "Players: colour, name, current score and status, so you can see whose turn it is.",
    },
  };

  const HELP_SECTIONS = {
    flow: {
      zh: `<p>每位玩家经营一条自己的公交线。12 轮里，每轮翻开一张车票，所有人按车票颜色在自己记录纸顶部选一格形状，然后从上一轮的终点接着往后铺。</p>
        <ol>
          <li>翻开车票，按颜色在记录纸顶部选一格形状。同色的两格形状可能不同，两格各只能用一次。</li>
          <li>从当前所在路口开始，沿道路连续放置标记，段数和弯数都要和形状一致。本轮第一段和上一轮最后一段之间的拐弯不算。</li>
          <li>如果停下的路口是绿灯（🚦），可以再放一段，停在下一个绿灯还能继续。</li>
          <li>铺完后按经过的顺序结算路口上的乘客和地点，再检查公共目标。</li>
          <li>轮末所有人确认后进入下一轮，检查员（👮）顺时针轮换。</li>
        </ol>`,
      en: `<p>You run your own bus line. Over 12 rounds a ticket is revealed, everyone picks a route shape from the matching colour at the top of their sheet, and you continue from where your line ended last round.</p>
        <ol>
          <li>Reveal a ticket and pick one box of that colour at the top of your sheet. The two boxes may show different shapes and each can be used only once.</li>
          <li>Starting at your current intersection, place markers along connected roads. The number of markers and the number of turns must match the shape. The join with last round's route never counts as a turn.</li>
          <li>If the route ends on a green light (🚦), you may place one extra marker, and it chains through further green lights.</li>
          <li>After plotting, passengers and places are settled in the order you reached them, then common objectives are checked.</li>
          <li>Once everyone confirms, the inspector (👮) passes clockwise and the next round begins.</li>
        </ol>`,
    },
    shapes: {
      zh: `<table class="obg-help-table">
          <thead><tr><th>形状</th><th>段数</th><th>弯数</th></tr></thead>
          <tbody>
            <tr><td>直线 1 段</td><td>1</td><td>0</td></tr>
            <tr><td>直线 2 段</td><td>2</td><td>0</td></tr>
            <tr><td>直线 3 段</td><td>3</td><td>0</td></tr>
            <tr><td>1 个弯</td><td>2</td><td>1</td></tr>
            <tr><td>2 个弯（U 形或 S 形）</td><td>3</td><td>2</td></tr>
          </tbody>
        </table>
        <p>形状不顺手时可以改弯数。每改一次要在记录纸右上角划掉一格转弯格（↪），整局最多 5 次，扣分依次是 1、2、2、2、3。段数不能改。</p>`,
      en: `<table class="obg-help-table">
          <thead><tr><th>Shape</th><th>Markers</th><th>Turns</th></tr></thead>
          <tbody>
            <tr><td>1 straight</td><td>1</td><td>0</td></tr>
            <tr><td>2 straight</td><td>2</td><td>0</td></tr>
            <tr><td>3 straight</td><td>3</td><td>0</td></tr>
            <tr><td>1 turn</td><td>2</td><td>1</td></tr>
            <tr><td>2 turns (U or S)</td><td>3</td><td>2</td></tr>
          </tbody>
        </table>
        <p>You may change the number of turns. Each change crosses off one turn box (↪) at the top right of your sheet. Five boxes per game, costing 1, 2, 2, 2 and 3 points. The number of markers cannot change.</p>`,
    },
    nodes: {
      zh: `<ul>
          <li>老年乘客（👵）：划掉最上面一格老年位，格子上印的分数在终局相加（1/1/1/2/2/2/3/3）。</li>
          <li>学生（🎓）和大学（🏫，黄框）：每接一位学生划一格学生位，每到一所大学划一格大学位。终局得分是学生数乘大学数，再加上黄色观光地标记下的数。</li>
          <li>游客（📷）和浅蓝景点（⛵）、深色景点（🏛️）：接一位游客就在游客区当前行从左往右划一格。到了浅蓝或深色景点，如果这一行已经有游客，这一行就停车，分数是这行最后一格下面的数（2/5/9/14），剩下的格子作废，下一位游客从下一行开始。</li>
          <li>商务人士（💼）和商务大厦（🏢，紫框）：规则和游客一样，停车分数是 2/4/6。商务行停车时还会按列多送一位乘客：2 分送老年乘客（👵），4 分送游客（📷），6 分送学生（🎓），这位学生只能填学生区第三行的实习生位。</li>
          <li>观光地标（★）：到达时在同色星格里写下你当时已有的同色乘客数。哥伦比亚大学（黄）记学生数，时代广场（浅蓝）和古根海姆美术馆（深色）各记游客数，华尔街（紫）记商务人士数。终局把星格里的数直接加分，两个游客星格只取较大的一个。</li>
        </ul>`,
      en: `<ul>
          <li>Senior (👵): cross off the top free senior space. Printed values score at the end (1/1/1/2/2/2/3/3).</li>
          <li>Student (🎓) and university (🏫, yellow frame): each student crosses a student space, each university crosses a university space. Students score is students × universities, plus the number in the yellow star space.</li>
          <li>Tourist (📷) and light-blue (⛵) or dark (🏛️) spots: each tourist crosses the next space in the current tourist row. Reaching a light-blue or dark spot parks that row if it holds at least one tourist. It scores the value under the last crossed space (2/5/9/14) and the rest of the row is void. The next tourist starts a new row.</li>
          <li>Professional (💼) and office tower (🏢, purple frame): same idea, parking for 2/4/6 points. Parking a professional row also grants a bonus passenger by column: 2 gives a senior (👵), 4 gives a tourist (📷), 6 gives a student (🎓). That student fills an intern space in the third student row.</li>
          <li>Sightseeing spot (★): on arrival, write the matching passengers you already have in the same-colour star space. Columbia (yellow) records students, Times Square (light blue) and Guggenheim (dark) record tourists, Wall Street (purple) records professionals. Star numbers score at the end, and the two tourist stars only count the larger one.</li>
        </ul>`,
    },
    goals: {
      zh: `<ul>
          <li>公共目标（🎯）：开局随机翻出两张，内容是接到 5 位同一种乘客，或者到访 3 个浅蓝景点或 3 个深色景点。轮末一起检查，本轮第一个完成的玩家拿 10 分，之后再完成的拿 6 分。</li>
          <li>个人目标（🔒）：每人一张暗牌，要用自己的公交线连上牌上的 3 个字母路口，全部连上得 10 分。</li>
        </ul>`,
      en: `<ul>
          <li>Common objectives (🎯): two are drawn at setup. Each asks for five passengers of one type, or visits to three light-blue or three dark spots. They are checked at the end of every round. Players who complete one in the same round as its first completion score 10, later completions score 6.</li>
          <li>Personal objective (🔒): your secret card names three lettered intersections. Connect all three with your line for 10 points.</li>
        </ul>`,
    },
    traffic: {
      zh: `<ul>
          <li>别的玩家走过的路你还能走，但那条路上每有一个别人的标记，就要在记录纸左下角划一格塞车（🚗）。纽约图上的深色道路永远拥堵，走一次多划一格。</li>
          <li>塞车格按顺序划。前 7 格里只有第 2、4、6 格扣 1 分，其余每格都扣 1 分。</li>
          <li>你不能走自己走过的路，也不能第二次到达自己去过的路口。一旦重复到达同一个路口，你立刻出局，已经放下的标记留在版图上继续给别人添堵，终局记 0 分。</li>
        </ul>`,
      en: `<ul>
          <li>You may drive on roads other players used, but each of their markers there crosses off one traffic space (🚗). The dark roads on the New York map are always jammed and cross off one extra space.</li>
          <li>Traffic spaces are crossed off in order. In the first seven spaces only the 2nd, 4th and 6th cost a point. Every later space costs one.</li>
          <li>You can never reuse your own road or reach an intersection you already visited. Reaching one a second time eliminates you at once. Your markers stay on the map and keep causing traffic, and you score 0.</li>
        </ul>`,
    },
    scoring: {
      zh: `<table class="obg-help-table">
          <thead><tr><th>项目</th><th>算法</th></tr></thead>
          <tbody>
            <tr><td>老年乘客</td><td>划掉的格子上印的分数相加</td></tr>
            <tr><td>学生</td><td>学生数 × 大学数 + 黄色星格</td></tr>
            <tr><td>游客</td><td>较大的游客星格 + 已停车各行 + 未停车各行的一半（向下取整）</td></tr>
            <tr><td>商务人士</td><td>紫色星格 + 已停车各行 + 未停车各行的一半（向下取整）</td></tr>
            <tr><td>公共目标</td><td>每张 10 分或 6 分</td></tr>
            <tr><td>个人目标</td><td>3 个字母路口全连上得 10 分</td></tr>
            <tr><td>转弯调整</td><td>划掉的格子扣 1/2/2/2/3 分</td></tr>
            <tr><td>拥堵</td><td>划掉的塞车格按格扣分</td></tr>
          </tbody>
        </table>
        <p>总分最高的人获胜，并列第一一起获胜。</p>`,
      en: `<table class="obg-help-table">
          <thead><tr><th>Category</th><th>How it scores</th></tr></thead>
          <tbody>
            <tr><td>Seniors</td><td>Sum of the printed values you crossed off</td></tr>
            <tr><td>Students</td><td>Students × universities + yellow star space</td></tr>
            <tr><td>Tourists</td><td>Larger tourist star + parked rows + half of each unparked row, rounded down</td></tr>
            <tr><td>Professionals</td><td>Purple star + parked rows + half of each unparked row, rounded down</td></tr>
            <tr><td>Common objectives</td><td>10 or 6 points each</td></tr>
            <tr><td>Personal objective</td><td>10 points when all three letters are connected</td></tr>
            <tr><td>Turn adjustments</td><td>Crossed boxes cost 1/2/2/2/3 points</td></tr>
            <tr><td>Traffic</td><td>Crossed traffic spaces cost points as printed</td></tr>
          </tbody>
        </table>
        <p>Highest total wins. Tied leaders share the win.</p>`,
    },
    online: {
      zh: `<ul>
          <li>原版纽约图建议 2 到 3 人。线上开放到 5 人，超过 3 人时出发点编号可能重复。</li>
          <li>如果本轮没有任何不重复经过路口的合法路线，可以选择跳过本轮，这是线上版补的规则。</li>
        </ul>`,
      en: `<ul>
          <li>The printed New York map suits 2 or 3 players. Online it is open to 5, so departure numbers may repeat above 3 players.</li>
          <li>If no route can avoid revisiting your own intersections, you may skip the round. This is an online-only rule.</li>
        </ul>`,
    },
  };

  const helpWidget = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp({
    gameId: GAME_ID,
    title: { zh: "请上车：纽约", en: "Get on Board: New York" },
    tabs: true,
    compact: true,
    basic: {
      win: {
        zh: "12 轮后总分最高的人获胜。分数来自记录纸上划掉的内容：老年乘客、学生乘大学数、游客和商务人士的停车分、观光地标、公共目标和个人目标。",
        en: "Highest total after 12 rounds wins. Points come from your sheet: seniors, students × universities, parked tourist and professional buses, sightseeing spots, common objectives and your personal objective.",
      },
      turn: {
        zh: "每轮按车票颜色在记录纸顶部选一格形状，从上一轮终点接着铺路线，段数和弯数都要和形状一致。",
        en: "Each round you pick a shape from the ticket's colour at the top of your sheet and extend your line from last round's end with that exact number of markers and turns.",
      },
      key: {
        zh: "路线不能回头。第二次到达自己去过的路口会立刻出局，所以每一步都要给后面留路，同时尽量避开别人走过和深色的拥堵道路。",
        en: "Your line can never double back. Reaching an intersection you already visited eliminates you, so leave yourself room and avoid roads others have used and the dark jammed roads.",
      },
    },
    sections: [
      { id: "flow", label: { zh: "流程", en: "Flow" }, html: HELP_SECTIONS.flow },
      { id: "shapes", label: { zh: "路线形状", en: "Shapes" }, html: HELP_SECTIONS.shapes },
      { id: "nodes", label: { zh: "乘客和地点", en: "Passengers and places" }, html: HELP_SECTIONS.nodes },
      { id: "goals", label: { zh: "目标卡", en: "Objectives" }, html: HELP_SECTIONS.goals },
      { id: "traffic", label: { zh: "拥堵和淘汰", en: "Traffic and elimination" }, html: HELP_SECTIONS.traffic },
      { id: "scoring", label: { zh: "终局计分", en: "Final scoring" }, html: HELP_SECTIONS.scoring },
      { id: "online", label: { zh: "线上版说明", en: "Online notes" }, html: HELP_SECTIONS.online },
    ],
  }) : null;

  const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
    gameId: GAME_ID,
    attribute: "data-gob-explain",
    root: () => panel,
    button: el.explainBtn,
    explanations: EXPLANATIONS,
    bypass: ["#getOnBoardHintBtn", "#getOnBoardHelpBtn", "#getOnBoardExplainBtn", ".obg-help-dialog", ".obg-hint-dialog"],
  }) : null;

  let view = null;
  let pending = null;
  let pendingTimer = null;
  let draftKey = null;
  let draft = { box: null, turnDelta: 0, path: [] };
  let graphCache = { sig: null, graph: null };
  let finalShown = false;
  let roundShownKey = null;
  let tipTimer = null;

  const own = () => (view?.players || []).find((p) => p.player_id === view.you) || null;
  const playerName = (pid) => (view?.players || []).find((p) => p.player_id === pid)?.name || "—";
  const colorOf = (pid) => {
    const player = (view?.players || []).find((p) => p.player_id === pid);
    return PLAYER_COLORS[(player?.color ?? 0) % PLAYER_COLORS.length];
  };
  const isMyTurn = () => !!view && view.phase === "plot" && view.current_turn === view.you && !own()?.eliminated;
  const connected = () => typeof socket !== "undefined" && socket.connected
    && (typeof roomSessionReady === "undefined" || roomSessionReady);
  const canAct = (action) => !pending && connected() && (view?.legal_actions || []).includes(action);

  function graph() {
    const sig = JSON.stringify(view?.map ? [view.map.id, view.map.nodes.length, view.map.edges.length] : null);
    if (graphCache.sig === sig && graphCache.graph) return graphCache.graph;
    const nodes = {};
    const adj = {};
    const edges = {};
    (view?.map?.nodes || []).forEach((node) => { nodes[node.id] = node; adj[node.id] = []; });
    (view?.map?.edges || []).forEach((edge) => {
      const id = edge.a < edge.b ? edge.a + "|" + edge.b : edge.b + "|" + edge.a;
      edges[id] = { id, a: edge.a, b: edge.b, black: !!edge.black };
      adj[edge.a].push(edge.b);
      adj[edge.b].push(edge.a);
    });
    graphCache = { sig, graph: { nodes, adj, edges } };
    return graphCache.graph;
  }
  const xy = (node) => ({ x: PAD_X + node.col * CELL_W, y: PAD_Y + node.row * CELL_H });
  const direction = (a, b) => {
    const g = graph();
    return [g.nodes[b].row - g.nodes[a].row, g.nodes[b].col - g.nodes[a].col];
  };
  const edgeBetween = (a, b) => graph().edges[a < b ? a + "|" + b : b + "|" + a] || null;

  function ownEdges() {
    const set = new Set();
    Object.entries(view?.board?.edges || {}).forEach(([id, owners]) => {
      if (owners.includes(view.you)) set.add(id);
    });
    return set;
  }

  function shapeSpec() {
    const options = view?.your?.box_options || [];
    if (!options.length) return null;
    const chosen = options.find((o) => o.box === draft.box) || options[0];
    const markers = chosen.fallback ? 1 : chosen.markers;
    const baseTurns = chosen.fallback ? 0 : chosen.turns;
    const turns = Math.max(0, Math.min(markers - 1, baseTurns + draft.turnDelta));
    return { box: chosen.box, shape: chosen.shape, markers, baseTurns, turns, fallback: !!chosen.fallback };
  }

  function ensureDraft() {
    const options = view?.your?.box_options || [];
    if (!options.length) {
      draft = { box: null, turnDelta: 0, path: [] };
      return;
    }
    if (!options.some((o) => o.box === draft.box)) {
      draft = { box: options[0].box, turnDelta: 0, path: [] };
    }
    const left = view?.your?.turn_boxes_left ?? 0;
    if (Math.abs(draft.turnDelta) > left) draft.turnDelta = Math.sign(draft.turnDelta) * left;
  }

  function analyseDraft() {
    const spec = shapeSpec();
    const me = own();
    if (!spec || !me) return null;
    const visited = new Set(me.visited || []);
    const used = ownEdges();
    const steps = [];
    let prev = me.pos;
    let fatal = false;
    for (const node of draft.path) {
      const edge = edgeBetween(prev, node);
      if (!edge) return { error: t("道路没有连上。", "Those roads do not connect.") };
      if (used.has(edge.id)) return { error: t("不能重复走同一条路。", "You cannot use the same road twice.") };
      used.add(edge.id);
      steps.push({ from: prev, to: node, dir: direction(prev, node) });
      if (visited.has(node)) { fatal = true; break; }
      visited.add(node);
      prev = node;
    }
    const required = steps.slice(0, spec.markers);
    let turns = 0;
    for (let i = 1; i < required.length; i += 1) {
      const a = required[i - 1].dir;
      const b = required[i].dir;
      if (a[0] !== b[0] || a[1] !== b[1]) turns += 1;
    }
    const complete = steps.length >= spec.markers && turns === spec.turns;
    const bonusOk = steps.slice(spec.markers).every((step) => graph().nodes[step.from].kind === "light");
    const tip = draft.path.length ? draft.path[draft.path.length - 1] : me.pos;
    const bonusAvailable = graph().nodes[tip]?.kind === "light" && (steps.length >= spec.markers || steps.length === 0);
    return { spec, steps, turns, complete: complete && bonusOk, fatal, bonusAvailable, tip };
  }

  function legalNext() {
    const analysis = analyseDraft();
    if (!analysis || analysis.error) return { nodes: [], analysis };
    const me = own();
    const g = graph();
    const { spec, steps } = analysis;
    const visited = new Set(me.visited || []);
    const used = ownEdges();
    steps.forEach((step) => { used.add(edgeBetween(step.from, step.to).id); });
    draft.path.forEach((node) => visited.add(node));
    const tip = analysis.tip;
    if (!tip || !g.adj[tip]) return { nodes: [], analysis };
    const inBonus = steps.length >= spec.markers;
    if (inBonus && g.nodes[tip].kind !== "light") return { nodes: [], analysis };
    const nodes = [];
    for (const next of g.adj[tip]) {
      if (visited.has(next)) continue;
      const edge = edgeBetween(tip, next);
      if (!edge || used.has(edge.id)) continue;
      if (!inBonus) {
        const extended = steps.concat([{ from: tip, to: next, dir: direction(tip, next) }]);
        const required = extended.slice(0, spec.markers);
        let turns = 0;
        for (let i = 1; i < required.length; i += 1) {
          const a = required[i - 1].dir;
          const b = required[i].dir;
          if (a[0] !== b[0] || a[1] !== b[1]) turns += 1;
        }
        const remaining = spec.markers - required.length;
        if (turns > spec.turns || turns + remaining < spec.turns) continue;
      }
      nodes.push(next);
    }
    return { nodes, analysis };
  }

  function nodeTip(node) {
    const kind = nodeKey(node);
    const style = KINDS[kind];
    const parts = [style.glyph + " " + t(style.zh, style.en), t(NODE_EFFECT[kind].zh, NODE_EFFECT[kind].en)];
    if (node.name && STAR_NAMES[node.name]) parts.push("★ " + t(STAR_NAMES[node.name].zh, STAR_NAMES[node.name].en));
    if (node.letter) parts.push(t("字母路口 " + node.letter, "Letter " + node.letter));
    if (node.start) parts.push(t("出发点 " + node.start, "Departure " + node.start));
    return parts.join(" · ");
  }

  function starName(node) {
    const entry = STAR_NAMES[node.name];
    return entry ? t(entry.zh, entry.en) : node.name;
  }

  function renderMap() {
    const g = graph();
    const me = own();
    const myTurn = isMyTurn();
    const next = myTurn ? legalNext() : { nodes: [], analysis: null };
    const legalSet = new Set(next.nodes);
    const draftSet = new Set(draft.path);
    const myVisited = new Set(me?.visited || []);
    const myColor = colorOf(view.you);

    let roads = "";
    Object.values(g.edges).forEach((edge) => {
      const a = xy(g.nodes[edge.a]);
      const b = xy(g.nodes[edge.b]);
      roads += `<line class="gob-road-halo" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`
        + `<line class="gob-road${edge.black ? " is-black" : ""}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
    });

    let markers = "";
    Object.entries(view.board?.edges || {}).forEach(([id, owners]) => {
      const edge = g.edges[id];
      if (!edge || !owners.length) return;
      const a = xy(g.nodes[edge.a]);
      const b = xy(g.nodes[edge.b]);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const horizontal = Math.abs(a.y - b.y) < 1;
      owners.forEach((pid, index) => {
        const offset = (index - (owners.length - 1) / 2) * 11;
        const width = horizontal ? 46 : 8;
        const height = horizontal ? 8 : 46;
        const x = mx - width / 2 + (horizontal ? 0 : offset);
        const y = my - height / 2 + (horizontal ? offset : 0);
        markers += `<rect class="gob-marker" x="${x}" y="${y}" width="${width}" height="${height}" rx="3" fill="${colorOf(pid)}"/>`;
      });
    });

    const tipNode = draft.path.length ? draft.path[draft.path.length - 1] : null;
    let nodes = "";
    Object.values(g.nodes).forEach((node) => {
      const point = xy(node);
      const kind = nodeKey(node);
      const style = KINDS[kind];
      const legal = legalSet.has(node.id);
      const interactive = legal || draftSet.has(node.id);
      nodes += `<g class="gob-node${legal ? " is-legal" : ""}${node.id === tipNode ? " is-tip" : ""}" data-gob-node="${node.id}" data-gob-tip="${esc(nodeTip(node))}" transform="translate(${point.x},${point.y})"${interactive ? ' role="button" tabindex="0"' : ""}>`;
      nodes += '<circle class="gob-hit" r="44"/>';
      if (kind === "light") {
        nodes += '<rect class="gob-light" x="-27" y="-21" width="54" height="42" rx="9"/>';
      } else if (node.kind === "passenger") {
        nodes += `<circle class="gob-pax" r="27" fill="${style.bg}"/>`;
      } else {
        nodes += `<rect class="gob-place" x="-29" y="-29" width="58" height="58" rx="12" style="stroke:${style.border}"/>`;
      }
      nodes += `<text class="gob-glyph" y="1">${style.glyph}</text>`;
      if (node.star) {
        nodes += '<text class="gob-star" x="0" y="-34">★</text>';
        nodes += `<text class="gob-name" y="47">${esc(starName(node))}</text>`;
      }
      if (node.letter) {
        nodes += `<g class="gob-badge gob-letter" transform="translate(31,-30)"><circle r="12"/><text y="1">${esc(node.letter)}</text></g>`;
      }
      if (node.start) {
        nodes += `<g class="gob-badge gob-start" transform="translate(-31,-30)"><circle r="12"/><text y="1">${node.start}</text></g>`;
      }
      if (myVisited.has(node.id) && node.id !== me?.pos) {
        nodes += `<circle r="34" fill="none" stroke="${myColor}" stroke-width="2.5" opacity=".5"/>`;
      }
      nodes += "</g>";
    });

    let draftLayer = "";
    if (myTurn && me && draft.path.length) {
      const points = [xy(g.nodes[me.pos])].concat(draft.path.map((id) => xy(g.nodes[id])));
      draftLayer += `<polyline class="gob-draft-line" points="${points.map((p) => p.x + "," + p.y).join(" ")}" style="stroke:${myColor}"/>`;
    }
    legalSet.forEach((id) => {
      const point = xy(g.nodes[id]);
      draftLayer += `<circle class="gob-legal-ring" cx="${point.x}" cy="${point.y}" r="39" style="stroke:${myColor}"/>`;
    });

    const byPos = {};
    view.players.forEach((player) => {
      if (!player.pos) return;
      (byPos[player.pos] = byPos[player.pos] || []).push(player);
    });
    let tokens = "";
    Object.entries(byPos).forEach(([pos, players]) => {
      const point = xy(g.nodes[pos]);
      players.forEach((player, index) => {
        const color = colorOf(player.player_id);
        const dx = (index - (players.length - 1) / 2) * 22;
        const initial = Array.from(player.name || "?")[0].toUpperCase();
        tokens += `<g class="gob-token${player.eliminated ? " is-out" : ""}" transform="translate(${point.x},${point.y})">`
          + `<circle r="35" fill="none" stroke="${color}" stroke-width="5"${player.eliminated ? ' stroke-dasharray="6 6"' : ""}/>`
          + `<g transform="translate(${dx},-41)"><rect x="-11" y="-10" width="22" height="20" rx="10" fill="${color}" stroke="#fff" stroke-width="1.5"/>`
          + `<text class="gob-token-label" y="1">${esc(initial)}</text></g></g>`;
      });
    });

    el.map.innerHTML = `<rect x="0" y="0" width="${MAP_W}" height="${MAP_H}" fill="transparent"/>`
      + `<g class="gob-roads">${roads}</g><g class="gob-markers">${markers}</g>`
      + `<g class="gob-nodes">${nodes}</g><g class="gob-draft">${draftLayer}</g><g class="gob-tokens">${tokens}</g>`;
  }

  function fitMap() {
    if (!el.mapWrap || !el.map) return;
    const available = el.mapWrap.clientWidth || 320;
    const wide = typeof window.matchMedia === "function" && window.matchMedia("(min-width: 900px)").matches;
    const maxHeight = wide
      ? Math.max(420, window.innerHeight - 150)
      : Math.max(360, Math.min(window.innerHeight * 0.92, 900));
    const scale = Math.min(available / MAP_W, maxHeight / MAP_H);
    el.map.style.width = Math.floor(MAP_W * scale) + "px";
    el.map.style.height = Math.floor(MAP_H * scale) + "px";
  }

  function shapeSvg(shape) {
    const rects = {
      S1: '<rect x="23" y="16" width="14" height="7" rx="2"/>',
      S2: '<rect x="12" y="16" width="14" height="7" rx="2"/><rect x="34" y="16" width="14" height="7" rx="2"/>',
      S3: '<rect x="4" y="16" width="13" height="7" rx="2"/><rect x="23" y="16" width="13" height="7" rx="2"/><rect x="42" y="16" width="13" height="7" rx="2"/>',
      T1: '<rect x="12" y="20" width="7" height="14" rx="2"/><rect x="24" y="10" width="14" height="7" rx="2"/>',
      T2: '<rect x="8" y="20" width="7" height="14" rx="2"/><rect x="20" y="10" width="14" height="7" rx="2"/><rect x="39" y="6" width="7" height="14" rx="2"/>',
    }[shape] || "";
    return `<svg class="gob-shape" viewBox="0 0 60 40" aria-hidden="true">${rects}</svg>`;
  }

  function draftStatusText(analysis) {
    if (!analysis) return { text: "", cls: "" };
    if (analysis.error) return { text: analysis.error, cls: "is-bad" };
    const spec = analysis.spec;
    const placed = analysis.steps.length;
    if (analysis.fatal) {
      return { text: t("这条路会第二次到达去过的路口，提交后立刻出局。", "This route revisits one of your intersections. Confirming it eliminates you."), cls: "is-bad" };
    }
    const shape = t(`${placed}/${spec.markers} 段，${analysis.turns}/${spec.turns} 个弯`, `${placed}/${spec.markers} markers, ${analysis.turns}/${spec.turns} turns`);
    if (analysis.complete) {
      const bonus = analysis.bonusAvailable
        ? t(" 停在绿灯上，可以再放一段。", " You stopped on a green light and may add one more marker.")
        : "";
      return { text: "✓ " + shape + "." + bonus, cls: "is-good" };
    }
    return { text: shape + t("。继续点亮的路口来铺路。", ". Tap a highlighted intersection to continue."), cls: "" };
  }

  function renderTurn() {
    const me = own();
    if (!view || !me) { el.turn.innerHTML = ""; return; }
    if (view.phase === "setup") {
      const chosen = me.start_ticket;
      const buttons = (view.your?.setup_tickets || []).map((number) => `
        <button type="button" class="gob-ticket" data-gob-start="${number}" data-gob-explain="start_pick"${chosen || !canAct("choose_start") ? " disabled" : ""}>
          <strong>🎫 #${number}</strong>
          <span>${t("在 " + number + " 号绿灯出发", "Depart from green light " + number)}</span>
        </button>`).join("");
      el.turn.innerHTML = `<h3>${t("选择出发点", "Choose your departure")}</h3>`
        + `<p>${chosen ? t("已选 " + chosen + " 号，等其他玩家选完就开始。", "You picked " + chosen + ". Waiting for everyone else.") : t("从两张车票里选一张。", "Pick one of your two tickets.")}</p>`
        + `<div class="gob-tickets">${buttons}</div>`;
      return;
    }
    if (view.phase !== "plot") { el.turn.innerHTML = ""; return; }
    const ticket = view.current_ticket;
    const spec = shapeSpec();
    const options = view.your?.box_options || [];
    const left = view.your?.turn_boxes_left ?? 0;
    const myTurn = isMyTurn();
    const boxes = options.map((option) => `
      <button type="button" class="gob-box${option.box === spec?.box ? " is-on" : ""}" data-gob-box="${option.box}" data-gob-explain="shapes"${myTurn ? "" : " disabled"}>
        ${shapeSvg(option.shape)}<span>#${option.box} · ${esc(option.fallback ? t("直线 1 段（形状放不下）", "1 straight (shape cannot fit)") : shapeText(option.shape))}</span>
      </button>`).join("");
    const status = draftStatusText(myTurn ? legalNext().analysis : null);
    el.turn.innerHTML = `<h3>${t("本轮路线", "This round's route")}
        <span class="gob-ticket-swatch" style="background:${view.ticket_colors[ticket.color]}" data-gob-explain="ticket">🎫 #${ticket.number}</span></h3>`
      + (myTurn ? `<div class="gob-boxes">${boxes}</div>`
        + `<div class="gob-adjust" data-gob-explain="turn_adjust">
            <button type="button" data-gob-delta="-1" aria-label="${t("少一个弯", "One fewer turn")}"${draft.turnDelta <= -left || spec && spec.turns <= 0 ? " disabled" : ""}>−</button>
            <strong>${spec ? t(`${spec.markers} 段 · ${spec.turns} 弯`, `${spec.markers} markers · ${spec.turns} turns`) : ""}</strong>
            <button type="button" data-gob-delta="1" aria-label="${t("多一个弯", "One more turn")}"${draft.turnDelta >= left || spec && spec.turns >= spec.markers - 1 ? " disabled" : ""}>+</button>
            <span class="gob-val">↪ ${t("剩 " + left + "/5", left + "/5 left")}</span>
          </div>`
        + `<div class="gob-draft-status ${status.cls}" data-gob-explain="draft_status">${esc(status.text)}</div>`
        : `<p>${t("轮到 " + playerName(view.current_turn) + " 铺路。", "Waiting for " + playerName(view.current_turn) + " to plot.")}</p>`);
  }

  function dotRow(count, filled, options = {}) {
    let html = '<span class="gob-dots">';
    for (let i = 0; i < count; i += 1) {
      html += `<span class="gob-dot-slot${i < filled ? " is-on" : ""}${options.square ? " is-square" : ""}${options.internFrom != null && i >= options.internFrom ? " is-intern" : ""}"></span>`;
    }
    return html + "</span>";
  }

  function rowSlots(row, cols, parking) {
    let html = '<span class="gob-dots">';
    for (let i = 0; i < cols; i += 1) {
      html += `<span class="gob-dot-slot${i < row.crossed ? (row.parked != null ? " is-parked" : " is-on") : ""}"></span>`;
    }
    html += "</span>";
    const value = row.parked != null ? "+" + row.parked : row.crossed > 0 ? "+" + Math.floor(parking[row.crossed - 1] / 2) : "";
    return html + `<span class="gob-val">${value}</span>`;
  }

  function objectiveLabel(objective) {
    const glyph = { senior: "👵", student: "🎓", tourist: "📷", business: "💼", blue: "⛵", dark: "🏛️" }[objective.subtype] || "";
    if (objective.kind === "place") {
      return t("到访 " + objective.target + " 个" + (objective.subtype === "blue" ? "浅蓝景点" : "深色景点") + " " + glyph,
        "Visit " + objective.target + " " + (objective.subtype === "blue" ? "light-blue" : "dark") + " spots " + glyph);
    }
    const name = { senior: ["位老年乘客", " seniors"], student: ["位学生", " students"], tourist: ["位游客", " tourists"], business: ["位商务人士", " professionals"] }[objective.subtype];
    return t("接到 " + objective.target + " " + name[0] + " " + glyph, "Pick up " + objective.target + name[1] + " " + glyph);
  }

  function commonProgress(objective, me) {
    if (objective.kind === "place") return me.places[objective.subtype] || 0;
    if (objective.subtype === "senior") return me.seniors;
    if (objective.subtype === "student") return me.students;
    if (objective.subtype === "tourist") return me.tourist_rows.reduce((sum, row) => sum + row.crossed, 0);
    return me.business_rows.reduce((sum, row) => sum + row.crossed, 0);
  }

  function renderSheet() {
    const me = own();
    if (!view || !me) { el.sheet.innerHTML = ""; return; }
    const score = me.score;
    const tip = (key) => esc(EXPLANATIONS[key][lang()] || EXPLANATIONS[key].zh);
    const touristRows = me.tourist_rows
      .map((row) => `<div class="gob-subrow">${rowSlots(row, TOURIST_PARKING.length, TOURIST_PARKING)}</div>`).join("");
    const businessRows = me.business_rows
      .map((row, index) => `<div class="gob-subrow">${rowSlots(row, BUSINESS_PARKING.length, BUSINESS_PARKING)}<span class="gob-val">${BUSINESS_BONUS[index]}</span></div>`).join("");
    const turnBoxes = TURN_PENALTIES.map((value, index) =>
      `<span class="gob-dot-slot is-square${index < me.turn_boxes ? " is-parked" : ""}">${value}</span>`).join("");
    const common = view.common.map((objective) => {
      const claimed = me.common_points[objective.id];
      return `<div class="gob-objective"><span class="gob-obj-tag ${objective.blue ? "is-blue" : "is-yellow"}">${objective.blue ? 6 : 10}</span>`
        + `<span>${esc(objectiveLabel(objective))} · ${commonProgress(objective, me)}/${objective.target}</span>`
        + (claimed ? `<span class="gob-val">✓ +${claimed}</span>` : "") + "</div>";
    }).join("");
    const letters = (view.your?.personal || []).map((letter) => {
      const node = (view.map.nodes || []).find((n) => n.letter === letter);
      const reached = node && (me.visited || []).includes(node.id);
      return `<span class="gob-obj-tag${reached ? " is-blue" : ""}">${reached ? "✓ " : ""}${letter}</span>`;
    }).join(" ");
    el.sheet.innerHTML = `<h3>${t("我的记录纸", "My sheet")}<span class="gob-val">${t("当前 ", "now ")}${me.live_score}</span></h3>`
      + `<div class="gob-row" data-gob-explain="seniors" data-gob-tip="${tip("seniors")}"><span class="gob-row-label">👵 ${t("老年", "Seniors")}</span>${dotRow(8, me.seniors)}<span class="gob-val">+${score.seniors}</span></div>`
      + `<div class="gob-row" data-gob-explain="students" data-gob-tip="${tip("students")}"><span class="gob-row-label">🎓 ${t("学生", "Students")}</span>${dotRow(9, me.students, { internFrom: 6 })}<span class="gob-val">+${score.student_product}</span></div>`
      + `<div class="gob-row" data-gob-explain="students" data-gob-tip="${tip("students")}"><span class="gob-row-label">🏫 ${t("大学", "Universities")}</span>${dotRow(4, me.universities, { square: true })}<span class="gob-val">×${me.universities}</span></div>`
      + `<div class="gob-row gob-multi" data-gob-explain="tourists" data-gob-tip="${tip("tourists")}"><span class="gob-row-label">📷 ${t("游客", "Tourists")}</span><div class="gob-subrows">${touristRows}</div><span class="gob-val">+${score.tourists}</span></div>`
      + `<div class="gob-row gob-multi" data-gob-explain="business" data-gob-tip="${tip("business")}"><span class="gob-row-label">💼 ${t("商务", "Pros")}</span><div class="gob-subrows">${businessRows}</div><span class="gob-val">+${score.business}</span></div>`
      + `<div class="gob-row" data-gob-explain="stars" data-gob-tip="${tip("stars")}"><span class="gob-row-label">★ ${t("地标", "Spots")}</span>`
      + `<span class="gob-val">🏫 ${me.yellow_star ?? "–"}</span><span class="gob-val">⛵ ${me.tourist_star.blue ?? "–"}</span>`
      + `<span class="gob-val">🏛️ ${me.tourist_star.dark ?? "–"}</span><span class="gob-val">🏢 ${me.purple_star ?? "–"}</span></div>`
      + `<div class="gob-row" data-gob-explain="jam" data-gob-tip="${tip("jam")}"><span class="gob-row-label">🚗 ${t("拥堵", "Traffic")}</span>${dotRow(20, me.jam)}<span class="gob-val gob-neg">${score.jam}</span></div>`
      + `<div class="gob-row" data-gob-explain="turn_boxes" data-gob-tip="${tip("turn_boxes")}"><span class="gob-row-label">↪ ${t("转弯", "Turns")}</span><span class="gob-dots">${turnBoxes}</span><span class="gob-val gob-neg">${score.turn_penalty}</span></div>`
      + `<div data-gob-explain="common" data-gob-tip="${tip("common")}">${common}</div>`
      + `<div class="gob-objective" data-gob-explain="personal" data-gob-tip="${tip("personal")}"><span>🔒 ${t("个人目标", "Personal")}</span>${letters}<span class="gob-val">+${score.personal}</span></div>`;
  }

  function renderPlayers() {
    if (!view) { el.players.innerHTML = ""; return; }
    const rows = view.players.map((player) => {
      let state = "";
      if (player.eliminated) state = t("出局", "Eliminated");
      else if (view.phase === "plot" && view.current_turn === player.player_id) state = t("铺路中", "Plotting");
      else if (view.phase === "round_end") state = view.ready.includes(player.player_id) ? t("已确认", "Ready") : t("查看小结", "Reviewing");
      else if (view.phase === "final_review") state = view.ready.includes(player.player_id) ? t("已确认", "Confirmed") : t("待确认", "To confirm");
      else if (view.phase === "setup") state = player.start_ticket ? t("已出发", "Ready") : t("选出发点", "Choosing");
      const you = player.player_id === view.you ? " · " + t("你", "You") : "";
      return `<div class="gob-player${view.current_turn === player.player_id && view.phase === "plot" ? " is-turn" : ""}${player.eliminated ? " is-out" : ""}">
        <span class="gob-dot" style="background:${colorOf(player.player_id)}"></span>
        <span class="gob-name">${esc(player.name)}${you}${view.inspector === player.player_id ? " 👮" : ""}</span>
        <span class="gob-state">${esc(state)} · ${player.live_score}</span>
      </div>`;
    }).join("");
    el.players.innerHTML = `<h3>${t("玩家", "Players")}</h3><div class="gob-players-list" data-gob-explain="players">${rows}</div>`;
  }

  function renderStatus() {
    if (!view) { el.status.innerHTML = ""; return; }
    const parts = [];
    parts.push(`<span class="gob-pill">${view.phase === "setup" ? t("准备", "Setup") : t("第 " + view.round + "/" + view.total_rounds + " 轮", "Round " + view.round + "/" + view.total_rounds)}</span>`);
    if (view.current_ticket) {
      parts.push(`<span class="gob-ticket-swatch" style="background:${view.ticket_colors[view.current_ticket.color]}">🎫 #${view.current_ticket.number}</span>`);
    }
    parts.push(`<span>${t("检查员", "Inspector")} <strong>${esc(playerName(view.inspector))}</strong> 👮</span>`);
    if (view.phase === "plot") {
      const mine = isMyTurn();
      parts.push(`<span class="gob-pill${mine ? " is-turn" : ""}">${mine ? t("轮到你铺路", "Your turn to plot") : t("轮到 " + playerName(view.current_turn), playerName(view.current_turn) + " is plotting")}</span>`);
    } else if (view.phase === "round_end") {
      parts.push(`<span class="gob-pill is-turn">${t("轮末小结，确认后继续", "Round summary, confirm to continue")}</span>`);
    } else if (view.phase === "final_review" || view.phase === "game_over") {
      parts.push(`<span class="gob-pill is-turn">${t("终局计分", "Final scoring")}</span>`);
    }
    parts.push(`<span>${t("牌堆剩 " + view.deck_remaining, view.deck_remaining + " tickets left")}</span>`);
    const actions = view.round_summary?.actions || [];
    if (actions.length) {
      const last = actions[actions.length - 1];
      const who = playerName(last.player_id);
      const text = last.skipped
        ? t(who + " 跳过了本轮", who + " skipped the round")
        : t(who + " 放了 " + (last.path?.length || 0) + " 段", who + " placed " + (last.path?.length || 0));
      parts.push(`<span>${esc(text)}${last.eliminated ? t("（出局）", " (eliminated)") : ""}</span>`);
    }
    el.status.innerHTML = parts.join("");
  }

  function renderActions() {
    if (!view) { el.actions.innerHTML = ""; return; }
    const me = own();
    if (!me) { el.actions.innerHTML = `<span class="gob-wait">${t("观战中", "Spectating")}</span>`; return; }
    const buttons = [];
    if (view.phase === "plot") {
      if (isMyTurn()) {
        const next = legalNext();
        const analysis = next.analysis;
        const valid = !!analysis && (analysis.complete || analysis.fatal) && !analysis.error;
        buttons.push(`<button type="button" data-gob-action="undo" data-gob-explain="undo_route"${draft.path.length && !pending ? "" : " disabled"}>${t("撤回", "Undo")}</button>`);
        buttons.push(`<button type="button" class="${analysis?.fatal ? "is-danger" : "is-primary"}" data-gob-action="confirm" data-gob-explain="confirm_route"${valid && canAct("plot_route") ? "" : " disabled"}>`
          + (analysis?.fatal ? t("仍然提交（会出局）", "Confirm anyway (eliminates you)") : t("确认路线", "Confirm route")) + "</button>");
        if (view.your?.can_skip) {
          buttons.push(`<button type="button" data-gob-action="skip" data-gob-explain="skip_route"${canAct("skip_route") ? "" : " disabled"}>${t("跳过本轮", "Skip round")}</button>`);
        }
      } else {
        buttons.push(`<span class="gob-wait">${t("等 " + playerName(view.current_turn) + " 铺完这一轮", "Waiting for " + playerName(view.current_turn))}</span>`);
      }
    } else if (view.phase === "round_end") {
      const ready = view.ready.includes(view.you);
      buttons.push(`<button type="button" class="is-primary" data-gob-action="next" data-gob-explain="next_round"${canAct("next_round") ? "" : " disabled"}>${ready ? t("已确认，等其他玩家", "Confirmed, waiting") : t("下一轮", "Next Round")}</button>`);
    } else if (view.phase === "final_review") {
      const ready = view.ready.includes(view.you);
      buttons.push(`<button type="button" class="is-primary" data-gob-action="confirm_end" data-gob-explain="confirm_end"${canAct("confirm_end") ? "" : " disabled"}>${ready ? t("已确认，等其他玩家", "Confirmed, waiting") : t("确认终局", "Confirm results")}</button>`);
    }
    el.actions.innerHTML = buttons.join("");
  }

  function renderRound() {
    const summary = view?.round_summary;
    if (!view || !summary || view.phase !== "round_end") { el.round.hidden = true; el.round.innerHTML = ""; return; }
    const items = (summary.actions || []).map((action) => {
      const who = playerName(action.player_id);
      if (action.skipped) return `<li><span class="gob-dot" style="background:${colorOf(action.player_id)}"></span>${esc(who)}：${t("跳过本轮", "skipped the round")}</li>`;
      const picked = { senior: 0, student: 0, tourist: 0, business: 0 };
      const parked = [];
      const stars = [];
      (action.effects || []).forEach((effect) => {
        if (effect.picked && picked[effect.picked.type] != null) picked[effect.picked.type] += 1;
        if (effect.parked) parked.push(effect.parked.value);
        if (effect.star) stars.push(effect.star.type);
      });
      const bits = [t("放了 " + (action.path?.length || 0) + " 段", "placed " + (action.path?.length || 0))];
      const got = Object.entries(picked).filter(([, count]) => count > 0)
        .map(([kind, count]) => KINDS[kind].glyph + "×" + count).join(" ");
      if (got) bits.push(t("接到 ", "picked up ") + got);
      if (parked.length) bits.push(t("停车 +", "parked +") + parked.join("/"));
      if (stars.length) bits.push("★ " + stars.length);
      if (action.jam) bits.push(t("拥堵 +" + action.jam + " 格", action.jam + " traffic"));
      if (action.eliminated) bits.push(t("出局", "eliminated"));
      return `<li class="${action.player_id === view.you ? "is-me" : ""}"><span class="gob-dot" style="background:${colorOf(action.player_id)}"></span><strong>${esc(who)}</strong>：${esc(bits.join(t("，", ", ")))}</li>`;
    }).join("");
    const awards = (summary.awards || []).map((award) =>
      `<li><strong>${esc(playerName(award.player_id))}</strong> ${t("完成公共目标 +" + award.points, "completed a common objective +" + award.points)}</li>`).join("");
    el.round.innerHTML = `<h3>${t("第 " + summary.round + " 轮小结", "Round " + summary.round + " summary")}
        <span class="gob-ticket-swatch" style="background:${view.ticket_colors[view.current_ticket?.color] || "#ddd"}">🎫 #${summary.ticket}</span></h3>`
      + `<ul data-gob-explain="round_summary">${items}</ul>${awards ? "<ul>" + awards + "</ul>" : ""}`;
    el.round.hidden = false;
    const key = String(summary.round);
    if (roundShownKey !== key) {
      roundShownKey = key;
      window.requestAnimationFrame(() => el.round.scrollIntoView({ block: "nearest" }));
    }
  }

  function renderFinal() {
    const scores = view?.scores;
    if (!view || !scores || (view.phase !== "final_review" && view.phase !== "game_over")) {
      el.final.hidden = true;
      el.final.innerHTML = "";
      finalShown = false;
      return;
    }
    const players = view.players;
    const rows = [
      ["seniors", t("老年乘客 👵", "Seniors 👵")],
      ["students", t("学生 🎓×🏫", "Students 🎓×🏫")],
      ["tourists", t("游客 📷", "Tourists 📷")],
      ["business", t("商务人士 💼", "Professionals 💼")],
      ["common", t("公共目标 🎯", "Common objectives 🎯")],
      ["personal", t("个人目标 🔒", "Personal objective 🔒")],
      ["turn_penalty", t("转弯调整 ↪", "Turn adjustments ↪")],
      ["jam", t("拥堵 🚗", "Traffic 🚗")],
      ["total", t("总分", "Total")],
    ];
    const head = players.map((player) => `<th><span class="gob-dot" style="background:${colorOf(player.player_id)}"></span> ${esc(player.name)}</th>`).join("");
    const body = rows.map(([key, label]) => {
      const cells = players.map((player) => {
        const value = scores[player.player_id][key];
        const win = key === "total" && view.winner_ids.includes(player.player_id);
        return `<td class="${win ? "is-win" : ""}${value < 0 ? " gob-neg" : ""}">${value > 0 && key !== "total" ? "+" : ""}${value}</td>`;
      }).join("");
      return `<tr class="${key === "total" ? "is-total" : ""}"><td>${label}</td>${cells}</tr>`;
    }).join("");
    const letters = players.map((player) => `<td>${(player.personal || []).map(esc).join(" ")}${player.eliminated ? " " + t("出局", "out") : ""}</td>`).join("");
    const winners = view.winner_ids.map(playerName).join(" / ");
    el.final.innerHTML = `<h3>${t("终局计分", "Final scoring")} · ${t("胜者：", "Winner: ")}${esc(winners)}</h3>`
      + `<table class="gob-score" data-gob-explain="final_panel"><thead><tr><th>${t("项目", "Category")}</th>${head}</tr></thead>`
      + `<tbody>${body}<tr><td>${t("个人目标字母", "Personal letters")}</td>${letters}</tr></tbody></table>`;
    el.final.hidden = false;
    if (!finalShown) {
      finalShown = true;
      window.requestAnimationFrame(() => el.final.scrollIntoView({ block: "nearest" }));
    }
  }

  function render() {
    if (!view) return;
    ensureDraft();
    renderStatus();
    renderRound();
    renderMap();
    renderTurn();
    renderSheet();
    renderPlayers();
    renderFinal();
    renderActions();
    fitMap();
    explain?.refresh();
  }

  function hintCard(option, index) {
    const spec = { S1: "S1", S2: "S2", S3: "S3", T1: "T1", T2: "T2" };
    const shape = (view.your?.box_options || []).find((o) => o.box === option.box)?.shape;
    const picked = Object.entries(option.picked || {}).filter(([, count]) => count > 0)
      .map(([kind, count]) => KINDS[kind].glyph + "×" + count).join(" ");
    const reasons = [];
    if (picked) reasons.push(t("接到 ", "picks up ") + picked);
    if (option.places?.length) reasons.push(t("到访地点 ", "visits ") + option.places.map((p) => p === "university" ? "🏫" : p === "place_blue" ? "⛵" : "🏛️").join(" "));
    if (option.parked?.length) reasons.push(t("停车 +", "parks +") + option.parked.join("/"));
    if (option.stars?.length) reasons.push(t("到达观光地标 ★", "reaches a sightseeing spot ★"));
    if (option.jam) reasons.push(t("添 " + option.jam + " 格拥堵", option.jam + " traffic marks"));
    if (option.turn_delta) reasons.push(t("用 " + Math.abs(option.turn_delta) + " 格转弯调整", "uses " + Math.abs(option.turn_delta) + " turn adjustment(s)"));
    if (!reasons.length) reasons.push(t("保持路线通畅，给后面留出空间。", "keeps the line open for later rounds."));
    return `<li><strong>${index + 1}. ${t("车票格", "Box")} #${option.box} · ${esc(shapeText(spec[shape] || shape))}</strong>`
      + ` <span class="gob-val">${t("估算 ", "est. ")}${option.score_delta >= 0 ? "+" : ""}${option.score_delta}</span>`
      + `<br>${esc(reasons.join(t("，", ", ")))}</li>`;
  }

  const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
    gameId: GAME_ID,
    button: el.hintBtn,
    title: { zh: "提示", en: "Hint" },
    render: () => {
      if (!view) return "";
      const me = own();
      if (!me) return `<p>${t("你不在这个房间里。", "You are not seated in this room.")}</p>`;
      if (view.phase === "setup") {
        return `<p>${t("从两张车票里选一张出发点。优先选离你个人目标字母更近的那个。", "Pick one of your two departure tickets. Prefer the one closer to your personal letters.")}</p>`;
      }
      if (view.phase === "round_end") return `<p>${t("看一眼本轮小结，然后点下一轮。", "Check the round summary, then press Next Round.")}</p>`;
      if (view.phase === "final_review" || view.phase === "game_over") {
        return `<p>${t("核对终局计分表，确认后房间才能再来一局。", "Check the final table. Confirm so the room can start again.")}</p>`;
      }
      if (!isMyTurn()) {
        return `<p>${t("现在轮到 " + playerName(view.current_turn) + "。趁等待时看看版图上谁的标记最多，下一轮绕开那些路。", "It is " + playerName(view.current_turn) + "'s turn. While you wait, look for roads that already carry markers and plan around them.")}</p>`;
      }
      const hints = view.your?.hint || [];
      if (!hints.length) {
        return `<p>${t("本轮没有不重复经过路口的合法路线，可以跳过本轮。", "No route avoids revisiting your own intersections this round. You may skip it.")}</p>`;
      }
      return `<p>${t("下面按当前局势排出的几条路线，估算分只作参考。第一条通常最值得走。", "These routes are ranked for the current board. The estimates are a guide. The first is usually the strongest.")}</p>`
        + `<ul>${hints.map(hintCard).join("")}</ul>`
        + `<p>${t("铺路时先保证不重复经过自己的路口，再去抢乘客和地标。", "First make sure the route never revisits your own intersections, then go for passengers and spots.")}</p>`;
    },
  }) : null;

  function send(action) {
    if (typeof sendAction !== "function" || !connected()) return;
    pending = action;
    window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(() => { pending = null; render(); }, 4000);
    sendAction(action);
    render();
  }

  function showTip(text, anchor, touch) {
    if (!text || !el.tip) return;
    window.clearTimeout(tipTimer);
    el.tip.textContent = text;
    el.tip.hidden = false;
    const box = anchor.getBoundingClientRect();
    const size = el.tip.getBoundingClientRect();
    const left = touch ? (window.innerWidth - size.width) / 2 : Math.max(8, Math.min(window.innerWidth - size.width - 8, box.left + box.width / 2 - size.width / 2));
    const top = box.top > size.height + 14 ? box.top - size.height - 8 : box.bottom + 8;
    el.tip.style.left = Math.max(8, left) + "px";
    el.tip.style.top = Math.max(8, Math.min(window.innerHeight - size.height - 8, top)) + "px";
    if (touch) tipTimer = window.setTimeout(hideTip, 3000);
  }
  function hideTip() {
    window.clearTimeout(tipTimer);
    if (el.tip) el.tip.hidden = true;
  }

  function onNodeTap(id, anchor) {
    hideTip();
    if (!view) return;
    if (!isMyTurn() || pending) { showTip(anchor.dataset.gobTip, anchor, true); return; }
    const last = draft.path.length ? draft.path[draft.path.length - 1] : null;
    if (last && id === last) { draft.path.pop(); render(); return; }
    const index = draft.path.indexOf(id);
    if (index >= 0) { draft.path = draft.path.slice(0, index + 1); render(); return; }
    const next = legalNext();
    if (next.nodes.includes(id)) { draft.path.push(id); render(); return; }
    showTip(anchor.dataset.gobTip, anchor, true);
  }

  panel.addEventListener("click", (event) => {
    const node = event.target.closest("[data-gob-node]");
    if (node) { onNodeTap(node.dataset.gobNode, node); return; }
    const box = event.target.closest("[data-gob-box]");
    if (box && isMyTurn() && !pending) { draft = { box: Number(box.dataset.gobBox), turnDelta: 0, path: [] }; render(); return; }
    const delta = event.target.closest("[data-gob-delta]");
    if (delta && isMyTurn() && !pending) {
      draft.turnDelta += Number(delta.dataset.gobDelta);
      draft.path = [];
      render();
      return;
    }
    const start = event.target.closest("[data-gob-start]");
    if (start && canAct("choose_start")) { send({ type: "choose_start", ticket: Number(start.dataset.gobStart) }); return; }
    const action = event.target.closest("[data-gob-action]");
    if (!action || action.disabled) return;
    const kind = action.dataset.gobAction;
    if (kind === "undo") { draft.path.pop(); render(); return; }
    if (kind === "confirm" && canAct("plot_route")) {
      const spec = shapeSpec();
      send({ type: "plot_route", box: spec.box, turn_delta: draft.turnDelta, path: draft.path.slice() });
      return;
    }
    if (kind === "skip" && canAct("skip_route")) { send({ type: "skip_route" }); return; }
    if (kind === "next" && canAct("next_round")) { send({ type: "next_round" }); return; }
    if (kind === "confirm_end" && canAct("confirm_end")) { send({ type: "confirm_end" }); }
  });

  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = event.target.closest("[data-gob-node]");
    if (!node) return;
    event.preventDefault();
    onNodeTap(node.dataset.gobNode, node);
  });

  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse" || document.body.classList.contains("obg-explaining")) return;
    const target = event.target.closest("[data-gob-tip]");
    if (target) showTip(target.dataset.gobTip, target, false);
  });
  panel.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });
  panel.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    const target = event.target.closest("[data-gob-tip]:not([data-gob-node])");
    if (target && !event.target.closest("button")) showTip(target.dataset.gobTip, target, true);
  });

  el.helpBtn?.addEventListener("click", () => helpWidget?.open());
  el.hintBtn?.addEventListener("click", () => hintWidget?.open());
  el.explainBtn?.addEventListener("click", () => explain?.toggle());
  document.addEventListener("obg:help-lang", () => { if (view) render(); });
  window.addEventListener("resize", () => { fitMap(); hideTip(); });
  window.addEventListener("scroll", hideTip, { passive: true, capture: true });

  function resetState() {
    window.clearTimeout(pendingTimer);
    pending = null;
    view = null;
    draftKey = null;
    draft = { box: null, turnDelta: 0, path: [] };
    finalShown = false;
    roundShownKey = null;
    el.status.innerHTML = "";
    el.round.hidden = true;
    el.round.innerHTML = "";
    el.turn.innerHTML = "";
    el.sheet.innerHTML = "";
    el.players.innerHTML = "";
    el.final.hidden = true;
    el.final.innerHTML = "";
    el.actions.innerHTML = "";
    el.map.innerHTML = "";
    hideTip();
    hintWidget?.close();
    helpWidget?.close();
    explain?.exit();
  }

  function renderState(data) {
    const next = data?.view || data;
    if (!next || next.game_id !== GAME_ID) return;
    if (typeof currentGameType !== "undefined" && currentGameType && currentGameType !== GAME_ID) return;
    if (data?.room_id && typeof currentRoomState !== "undefined" && currentRoomState?.room_id
      && currentRoomState.room_id !== data.room_id) return;
    view = next;
    pending = null;
    window.clearTimeout(pendingTimer);
    hideTip();
    const me = own();
    const key = JSON.stringify([data?.room_id, next.round, next.phase, next.current_ticket?.number, me?.pos, me?.markers]);
    if (key !== draftKey) {
      draftKey = key;
      draft = { box: null, turnDelta: 0, path: [] };
    }
    render();
    hintWidget?.refresh();
    if (typeof logGameEvents === "function") logGameEvents(data);
  }

  // The Room Control card seeds the switch from the room config once, then
  // leaves it alone so a player's own choice is never overwritten.
  let configRoomId = null;
  let configDirty = false;
  function updateConfigUI() {
    const box = document.getElementById("getOnBoardConfigBox");
    if (!box) return;
    const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
    const show = !!room && typeof currentGameType !== "undefined" && currentGameType === GAME_ID && room.status === "lobby";
    box.classList.toggle("hidden", !show);
    box.setAttribute("aria-hidden", String(!show));
    const checkbox = document.getElementById("getOnBoardOpenObjectives");
    if (show && room.room_id !== configRoomId) {
      configRoomId = room.room_id;
      configDirty = false;
    }
    if (show && checkbox && !configDirty) checkbox.checked = !!(room.game_config && room.game_config.open_objectives);
  }

  window.getOnBoardDebugState = () => ({
    pending: pending ? pending.type : null,
    draft: { box: draft.box, turnDelta: draft.turnDelta, path: draft.path.slice() },
    myTurn: isMyTurn(),
    legal: isMyTurn() ? legalNext().nodes : [],
    phase: view ? view.phase : null,
    currentTurn: view ? view.current_turn : null,
    you: view ? view.you : null,
  });
  window.renderGetOnBoardGameState = renderState;
  function renderLobbyNote() {
    if (view) return;
    el.status.innerHTML = `<span class="gob-pill">${t("等待房主开始游戏", "Waiting for the host to start the game")}</span>`;
  }

  window.showGetOnBoardHeaderActions = (visible) => {
    const header = byId("HeaderActions");
    if (header) header.style.display = visible ? "flex" : "none";
    if (!visible) resetState(); else renderLobbyNote();
    if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
  };
  window.clearGetOnBoardState = resetState;
  window.getGetOnBoardConfig = () => ({
    open_objectives: !!document.getElementById("getOnBoardOpenObjectives")?.checked,
  });
  window.updateGetOnBoardConfigUI = updateConfigUI;

  function init() {
    document.getElementById("getOnBoardOpenObjectives")?.addEventListener("change", () => { configDirty = true; });
    if (typeof socket !== "undefined") {
      socket.on("room:state", updateConfigUI);
      socket.on("system:error", () => { pending = null; window.clearTimeout(pendingTimer); render(); });
    }
    updateConfigUI();
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      renderState(lastGameStatePayload);
    } else {
      renderLobbyNote();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
