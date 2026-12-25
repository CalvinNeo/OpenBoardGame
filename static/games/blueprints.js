(function () {
  "use strict";
  const GAME_ID = "blueprints";
  const PREFIX = "blueprints";
  const CLASS = "bp";
  const ATTR = "data-bp-explain";
  const SEAT_COLORS = ["#e0524c", "#2f7fd1", "#2f9e62", "#d99a1c"];
  const SEAT_SHAPES = ["circle", "square", "diamond", "triangle"];
  const MATERIAL_ORDER = ["wood", "recycled", "stone", "glass"];
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const helpLang = () => (typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh");
  const text = (zh, en) => (helpLang() === "en" ? en : zh);

  const MATERIALS = {
    wood: {
      emoji: "🟧",
      zh: "木材",
      en: "Wood",
      rule: { zh: "每颗木材骰按与它共面的骰子数计分，每颗相邻骰 2 分。", en: "Each wood die scores 2 points for every die that shares a face with it." },
    },
    stone: {
      emoji: "⬛",
      zh: "石材",
      en: "Stone",
      rule: { zh: "每颗石材骰按所在层数计分，第 1、2、3、4 层及以上分别得 2、3、5、8 分。", en: "Each stone die scores by its level: 2, 3, 5 and 8 points on levels 1, 2, 3 and 4 or higher." },
    },
    glass: {
      emoji: "⬜",
      zh: "玻璃",
      en: "Glass",
      rule: { zh: "每颗玻璃骰按自己的点数计分，被压在下面也照算。", en: "Each glass die scores its own face value, even when another die sits on top of it." },
    },
    recycled: {
      emoji: "🟩",
      zh: "再生材料",
      en: "Recycled",
      rule: { zh: "按整栋建筑里再生材料骰的总数计分，1 到 6 颗分别得 2、5、10、15、20、30 分。", en: "Scored once on the number of recycled dice in the building: 2, 5, 10, 15, 20 and 30 points for one to six." },
    },
  };
  const MEDALS = {
    gold: { emoji: "🥇", zh: "金奖", en: "Gold" },
    silver: { emoji: "🥈", zh: "银奖", en: "Silver" },
    bronze: { emoji: "🥉", zh: "铜奖", en: "Bronze" },
  };
  const PRIZES = {
    skyscraper: {
      emoji: "🏙️",
      zh: "摩天楼奖",
      en: "Skyscraper",
      rule: { zh: "建筑最高的一摞达到 5 层或更高。", en: "The tallest stack reaches level 5 or higher." },
    },
    integrity: {
      emoji: "🧱",
      zh: "结构稳固奖",
      en: "Structural Integrity",
      rule: { zh: "建筑里有 4 颗或更多点数相同的骰子。", en: "The building holds four or more dice showing the same value." },
    },
    geometer: {
      emoji: "📐",
      zh: "测量师奖",
      en: "Geometer",
      rule: { zh: "建筑里 1 到 6 每种点数都有。", en: "The building holds every value from 1 to 6." },
    },
    materials: {
      emoji: "🎨",
      zh: "材料奖",
      en: "Materials",
      rule: { zh: "建筑里有 5 颗或更多同色骰子。", en: "The building holds five or more dice of one material." },
    },
  };
  const TAG_WHY = {
    blueprint: { zh: "向蓝图奖励靠近", en: "moves you closer to the blueprint bonus" },
    wood: { zh: "增加木材分", en: "adds wood points" },
    stone: { zh: "增加石材分", en: "adds stone points" },
    glass: { zh: "增加玻璃分", en: "adds glass points" },
    recycled: { zh: "增加再生材料分", en: "adds recycled points" },
    skyscraper: { zh: "推进摩天楼奖", en: "pushes toward the Skyscraper prize" },
    integrity: { zh: "推进结构稳固奖", en: "pushes toward the Structural Integrity prize" },
    geometer: { zh: "推进测量师奖", en: "pushes toward the Geometer prize" },
    materials: { zh: "推进材料奖", en: "pushes toward the Materials prize" },
    waste: { zh: "这颗骰子没有合法位置，只能移出游戏", en: "this die has no legal space and would be removed from play" },
  };

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "蓝图 Blueprints", en: "Blueprints" },
    basic: {
      win: {
        zh: "三轮结束后，手里奖项卡和奖品卡总分最高的人获胜。建筑得分只用来决定每轮的金奖、银奖和铜奖，不是胜利分。",
        en: "After three rounds the highest total on award and prize cards wins. Building points only decide who gets Gold, Silver and Bronze each round, they are not victory points.",
      },
      turn: {
        zh: "轮到你时从公共骰池拿一颗骰子，放到蓝图的一个空格上，或者叠在一颗点数不大于它的骰子上。",
        en: "On your turn take one die from the shared pool and place it on an open space of your blueprint, or on top of a die showing an equal or lower value.",
      },
      key: {
        zh: "别人的建筑在结算前看不见。每轮只有六颗骰子，是照蓝图拿 6 分，还是为了奖品卡偏离蓝图，要早点决定。",
        en: "Other buildings stay hidden until scoring. You only get six dice per round, so decide early whether you chase the 6-point blueprint bonus or bend the plan for a prize card.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>下图标出了牌桌上各个区域的位置，图上的编号对应下面的说明。</p><figure class='bp-help-figure bp-help-desktop'><img src='/static/assets/blueprints/help_desktop.png?v=2' alt='电脑端牌桌各区域的编号图'></figure><figure class='bp-help-figure bp-help-mobile'><img src='/static/assets/blueprints/help_mobile.png?v=2' alt='手机端牌桌各区域的编号图'></figure><ol class='bp-help-legend'><li>轮次和你本轮已经拿了几颗骰子，每人每轮一共拿 6 颗。</li><li>公共骰池，轮到你时从这里拿一颗骰子。</li><li>你的蓝图，角落里的数字是这一格的目标高度，斜线格不能放骰子。</li><li>其他玩家，他们的建筑在结算前保密。</li><li>本轮的两种紧俏材料，结算平局时用来比较。</li><li>计分速查和本轮记录，默认收起。</li></ol><p>游戏共三轮。每轮开始时每人拿到一张蓝图，并从袋子里抽出公共骰池。轮到你时先点骰池里的一颗骰子，再点蓝图上亮起的格子，最后在格子上点 Place 确认。骰子放下后不能移动，也不能改点数。</p><p>每人拿满 6 颗骰子后本轮结束，所有建筑同时公开并计分，按得分高低发金奖、银奖和铜奖，再按条件发四种奖品卡。所有玩家确认结算后才进入下一轮。</p>",
          en: "<p>The numbered picture shows where everything sits on the table, and the list explains each number.</p><figure class='bp-help-figure bp-help-desktop'><img src='/static/assets/blueprints/help_desktop.png?v=2' alt='Numbered map of the table on a desktop screen'></figure><figure class='bp-help-figure bp-help-mobile'><img src='/static/assets/blueprints/help_mobile.png?v=2' alt='Numbered map of the table on a phone'></figure><ol class='bp-help-legend'><li>The round counter and how many dice you have taken, six per player each round.</li><li>The shared dice pool, where you take one die on your turn.</li><li>Your blueprint. The number in a corner is the target height of that space, and hatched spaces stay closed.</li><li>The other players. Their buildings stay hidden until scoring.</li><li>The two in-demand materials, used to break ties at scoring.</li><li>The scoring reference and the round log, both collapsed by default.</li></ol><p>The game lasts three rounds. Every round deals a blueprint to each player and fills a shared pool from the bag. On your turn tap a pool die, tap a highlighted space on your blueprint, then tap Place on that space. A placed die cannot move and its value cannot change.</p><p>The round ends once everyone has taken six dice. All buildings are revealed and scored, Gold, Silver and Bronze are handed out by score, and the four prize cards go to whoever meets their condition. The next round starts after every player confirms.</p>",
        },
      },
      {
        id: "placing",
        label: { zh: "摆放", en: "Placing" },
        html: {
          zh: "<p>骰子只能放在蓝图上没有斜线的格子里，或者叠在另一颗骰子上面。叠放时新骰子的点数必须大于或等于下面那颗的点数，所以一颗 3 可以叠在 1、2 或 3 上面，不能叠在 4 上面。</p><p>蓝图上的数字是这一格的目标高度。你可以把一摞骰子叠得比蓝图更高，也可以不按数字摆放，代价是失去 6 分的蓝图奖励。斜线格永远不能放骰子。</p><p>如果你拿的那颗骰子没有任何合法位置，它会被移出本轮游戏，这一手你仍然算拿了一颗骰子。两个人玩时，每人每手还要从骰池里再弃掉一颗骰子，然后补两颗新骰子。</p>",
          en: "<p>A die goes on an open space of your blueprint, or on top of another die. A die may only be stacked on a die showing an equal or lower value, so a 3 fits on a 1, a 2 or another 3 but not on a 4.</p><p>The blueprint number is the target height of that space. You may build a stack taller than the blueprint or ignore the numbers altogether, and the price is the 6-point blueprint bonus. Hatched spaces never take a die.</p><p>If a die you take has no legal space, it is removed from play for the round and it still counts as one of your six dice. In a two-player game you also discard one pool die each turn and draw two replacements.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "材料计分", en: "Materials" },
        html: {
          zh: "<p>每轮结束时所有建筑公开计分。建筑得分只用来决定本轮的金奖、银奖和铜奖，不是胜利分，三轮结束后会清零。</p><table class='bp-help-table'><thead><tr><th>项目</th><th>计分方式</th></tr></thead><tbody><tr><td>蓝图奖励</td><td>每一格的实际高度都和蓝图数字完全一样时得 6 分。</td></tr><tr><td>木材 Wood (🟧)</td><td>每颗木材骰单独计分，与它共面的每一颗骰子算 2 分，上下左右和压在上面的骰子都算相邻。</td></tr><tr><td>再生材料 Recycled (🟩)</td><td>按整栋建筑里再生材料骰的总数一次计分，1 到 6 颗分别得 2、5、10、15、20、30 分。</td></tr><tr><td>石材 Stone (⬛)</td><td>每颗石材骰单独计分，按它所在的层数得 2、3、5、8 分，第 4 层及以上都算 8 分。</td></tr><tr><td>玻璃 Glass (⬜)</td><td>每颗玻璃骰单独计分，分数等于它的点数，被别的骰子压住也照算。</td></tr></tbody></table>",
          en: "<p>Every building is revealed and scored when the round ends. Building points only decide the Gold, Silver and Bronze awards of that round, they are not victory points and they reset every round.</p><table class='bp-help-table'><thead><tr><th>Item</th><th>How it scores</th></tr></thead><tbody><tr><td>Blueprint bonus</td><td>6 points when every space matches its blueprint height exactly.</td></tr><tr><td>Wood (🟧)</td><td>Each wood die scores 2 points for every die sharing a face with it, including the die above and the dice beside it.</td></tr><tr><td>Recycled (🟩)</td><td>Scored once on the total number of recycled dice in the building: 2, 5, 10, 15, 20 and 30 points for one to six.</td></tr><tr><td>Stone (⬛)</td><td>Each stone die scores by its level: 2, 3, 5 and 8 points, and every level from the fourth up counts as 8.</td></tr><tr><td>Glass (⬜)</td><td>Each glass die scores its own face value, even when another die covers it.</td></tr></tbody></table>",
        },
      },
      {
        id: "awards",
        label: { zh: "奖项与奖品", en: "Awards and prizes" },
        html: {
          zh: "<p>本轮建筑得分最高的人拿金奖 (🥇) 3 分，第二拿银奖 (🥈) 2 分，第三拿铜奖 (🥉) 1 分。两个人玩时只发银奖给得分最高的人，三个人玩时发金奖和银奖。</p><p>得分相同时先比第一种紧俏材料的数量，再比第二种，仍然相同就由本轮最后行动的人得奖。</p><table class='bp-help-table'><thead><tr><th>奖品卡</th><th>条件</th><th>分数</th></tr></thead><tbody><tr><td>摩天楼奖 Skyscraper (🏙️)</td><td>最高的一摞达到 5 层或更高。</td><td>2</td></tr><tr><td>结构稳固奖 Structural Integrity (🧱)</td><td>有 4 颗或更多点数相同的骰子。</td><td>2</td></tr><tr><td>测量师奖 Geometer (📐)</td><td>1 到 6 每种点数都有。</td><td>2</td></tr><tr><td>材料奖 Materials (🎨)</td><td>有 5 颗或更多同色骰子。</td><td>2</td></tr></tbody></table><p>每种奖品每轮最多发出一张，同一栋建筑可以同时拿多张。多人满足同一种奖品时，同样先比两种紧俏材料的数量，仍然相同就由本轮最后行动的人拿到。</p><p>三轮结束后把拿到的奖项卡和奖品卡分数相加，总分最高的人获胜。总分相同时依次比奖品卡数量、金奖数量、银奖数量、铜奖数量，仍然相同就一起获胜。</p>",
          en: "<p>The highest building score of the round takes Gold (🥇) for 3 points, the second takes Silver (🥈) for 2 and the third takes Bronze (🥉) for 1. A two-player game only hands Silver to the highest score, and a three-player game hands out Gold and Silver.</p><p>Ties go first to whoever holds more of the first in-demand material, then the second, and a tie that still holds goes to the player who acted last that round.</p><table class='bp-help-table'><thead><tr><th>Prize card</th><th>Condition</th><th>Points</th></tr></thead><tbody><tr><td>Skyscraper (🏙️)</td><td>The tallest stack reaches level 5 or higher.</td><td>2</td></tr><tr><td>Structural Integrity (🧱)</td><td>Four or more dice show the same value.</td><td>2</td></tr><tr><td>Geometer (📐)</td><td>The building holds every value from 1 to 6.</td><td>2</td></tr><tr><td>Materials (🎨)</td><td>Five or more dice share one material.</td><td>2</td></tr></tbody></table><p>Only one card of each prize is given per round, and one building may win several. When several buildings qualify for the same prize, the in-demand materials decide, and a remaining tie again goes to the player who acted last.</p><p>After three rounds add up the award and prize cards. The highest total wins, ties go to the most prize cards, then the most Gold, Silver and Bronze awards, and players still tied share the win.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>前几手先看骰池里有没有能帮你凑齐蓝图的点数。蓝图奖励 6 分相当于好几颗好骰子，但只有每一格都完全对上才拿得到。</p><p>点数大的骰子更容易叠上去，玻璃骰的点数本身就是分数。紧俏材料既影响平局，也常常是对手想要的颜色。</p><p>再生材料只看数量，六颗就是 30 分，是单栋建筑里最高的单项。木材骰要挤在一起才值钱，孤零零一颗木材骰是 0 分。</p>",
          en: "<p>In the first turns look for values that let you finish your blueprint. The 6-point bonus is worth several good dice, but only an exact match earns it.</p><p>High values stack easily, and a glass die scores its own value. The in-demand materials matter for ties and are often the colours your rivals want.</p><p>Recycled dice only care about the count, and six of them are worth 30 points, the biggest single score in a building. Wood needs neighbours, and a lone wood die scores nothing.</p>",
        },
      },
    ],
  };

  const explanations = {
    board: {
      zh: "牌桌。上方是公共骰池，中间是你的蓝图，旁边是其他玩家和计分速查。",
      en: "The table. The dice pool is at the top, your blueprint in the middle, other players and the scoring reference on the side.",
    },
    hint: {
      zh: "提示。告诉你现在可以做什么、当前局势下先做什么，以及理由。",
      en: "Hint. Shows what you can do now, what to prioritise in the current situation and why.",
    },
    pool: {
      zh: "公共骰池。轮到你时从这里拿一颗骰子，拿走后从袋子里补一颗新的。骰子的颜色是材料，点数不能更改。",
      en: "The shared dice pool. On your turn take one die and a replacement is drawn from the bag. The colour is the material and the value never changes.",
    },
    blueprint: {
      zh: "你的蓝图，只有你能看到。每格角落的数字是目标高度，斜线格不能放骰子。建筑完全符合蓝图时得 6 分。",
      en: "Your blueprint, visible only to you. The number in a corner is the target height and hatched spaces stay closed. An exact match scores 6 points.",
    },
    hatched: {
      zh: "斜线格。蓝图上的斜线格永远不能放骰子。",
      en: "A hatched space. Hatched spaces on a blueprint never take a die.",
    },
    players: {
      zh: "所有玩家。每行依次是名字、本轮已经拿了几颗骰子、上一手拿走的骰子和总分。别人的建筑在本轮结算前保密。",
      en: "All players. Each row shows the name, dice taken this round, the last die taken and the total. Other buildings stay hidden until the round is scored.",
    },
    in_demand: {
      zh: "本轮的两种紧俏材料。结算时如果得分相同，先比建筑里第一种材料的数量，再比第二种。",
      en: "The two in-demand materials this round. Ties are broken by counting the first, then the second, in each tied building.",
    },
    scoring: {
      zh: "计分速查。四种材料各有自己的计分方式，另有蓝图奖励、奖项和奖品。",
      en: "Scoring reference. Each of the four materials scores differently, plus the blueprint bonus, awards and prizes.",
    },
    log: {
      zh: "本轮记录。列出每个人拿走的骰子和弃掉的骰子。",
      en: "Round log. Lists every die taken or discarded this round.",
    },
    review: {
      zh: "结算面板。每栋建筑都已公开，面板列出蓝图奖励、四种材料得分、拿到的奖项和奖品。所有玩家确认后游戏才继续。",
      en: "Scoring panel. Every building is revealed and the panel lists the blueprint bonus, material scores, awards and prizes. The game continues only after every player confirms.",
    },
    next_round: {
      zh: "确认本轮结算。所有玩家都确认后开始下一轮，上一轮建筑得分最低的人先手。",
      en: "Confirm this round. The next round starts once everyone confirms, and the lowest-scoring building of this round goes first.",
    },
    confirm_end: {
      zh: "确认最终得分。所有玩家确认后可以在 Room Control 里 Play Again。",
      en: "Confirm the final scores. After everyone confirms, use Play Again in Room Control.",
    },
    commit_place: {
      zh: "把选中的骰子放到这一格。放下后不能移动，也不能改点数。",
      en: "Place the selected die on this space. Once placed it cannot move and its value cannot change.",
    },
    commit_remove: {
      zh: "这颗骰子没有任何合法位置，把它移出本轮游戏。这一手仍然算你拿了一颗骰子。",
      en: "This die has no legal space, so it is removed from play for this round. It still counts as one of your six dice.",
    },
    commit_discard: {
      zh: "两个人玩时每手要弃掉一颗骰子，让骰池换得更快。",
      en: "In a two-player game you discard one pool die each turn so the pool turns over faster.",
    },
    cancel: {
      zh: "取消这次选择，可以重新挑骰子或格子。",
      en: "Cancel this choice and pick another die or space.",
    },
  };

  const hintSection = (title, html) => `<section><h3>${escape(title)}</h3>${html}</section>`;

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    if (typeof socket === "undefined") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let selectedDie = null;
    let selectedCell = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let refOpen = false;
    let logOpen = false;

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: ATTR,
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });
    const hintWidget = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        title: { zh: "提示 · 蓝图", en: "Hint · Blueprints" },
        render: renderHint,
      })
      : { open() {}, close() {}, refresh() {} };

    const me = () => (view ? view.players.find((member) => member.player_id === view.you) || null : null);
    const playerOf = (playerId) => (view ? view.players.find((member) => member.player_id === playerId) || null : null);
    const nameOf = (playerId) => (playerOf(playerId) || {}).name || "Player";
    const myTurn = () => !!view && view.stage === "building" && view.current === view.you && !!me();
    const mark = (player) => {
      const seat = player.seat || 0;
      return `<span class="${CLASS}-mark ${CLASS}-mark-${SEAT_SHAPES[seat % SEAT_SHAPES.length]}" style="--bp-seat:${SEAT_COLORS[seat % SEAT_COLORS.length]}" aria-hidden="true"></span>`;
    };
    const materialTag = (material) => {
      const info = MATERIALS[material];
      return `<span class="${CLASS}-mat-tag ${CLASS}-mat-${material}">${info.emoji} ${escape(text(info.zh, info.en))}</span>`;
    };
    const dieChip = (die) => `<span class="${CLASS}-chip ${CLASS}-mat-${die.material}"><span class="${CLASS}-chip-emoji" aria-hidden="true">${MATERIALS[die.material].emoji}</span>${die.value}</span>`;

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function showTip(node) {
      hideTip();
      const target = byId("Tooltip");
      target.textContent = node.dataset.bpTip;
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      const below = rect.bottom + 6;
      const top = below + box.height + 12 > window.innerHeight ? Math.max(12, rect.top - box.height - 6) : below;
      target.style.left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left)) + "px";
      target.style.top = Math.min(Math.max(12, top), Math.max(12, window.innerHeight - box.height - 12)) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function describeDie(die, cells) {
      const info = MATERIALS[die.material];
      const where = cells === null
        ? { zh: "", en: "" }
        : cells.length
          ? { zh: `现在可以放在 ${cells.length} 个位置。`, en: `It can go on ${cells.length} ${cells.length === 1 ? "space" : "spaces"} right now.` }
          : { zh: "现在没有合法位置，只能移出本轮游戏。", en: "It has no legal space right now and must be removed from play." };
      return {
        zh: `${info.zh} ${info.en} (${info.emoji}) 骰，点数 ${die.value}。${info.rule.zh}${where.zh}`,
        en: `${info.en} (${info.emoji}) die showing ${die.value}. ${info.rule.en} ${where.en}`,
      };
    }

    function describeCell(key, target, stack) {
      const parts = key.split(",").map(Number);
      const top = stack.length ? stack[stack.length - 1].value : null;
      const tail = top === null
        ? { zh: "空格可以放任何点数的骰子。", en: "An empty space takes any value." }
        : { zh: `最上面是 ${top} 点，只有 ${top} 点或更大的骰子能叠上去。`, en: `The top die shows ${top}, so only a ${top} or higher may go on it.` };
      return {
        zh: `蓝图第 ${parts[0] + 1} 行第 ${parts[1] + 1} 列，目标高度 ${target}，现在有 ${stack.length} 颗骰子。${tail.zh}`,
        en: `Blueprint row ${parts[0] + 1}, column ${parts[1] + 1}, target height ${target}, ${stack.length} ${stack.length === 1 ? "die" : "dice"} placed. ${tail.en}`,
      };
    }

    function selectionMode() {
      if (!myTurn()) return null;
      if (view.pending_discard) return "discard";
      const player = me();
      const cells = player && player.legal && selectedDie !== null ? player.legal[String(selectedDie)] || [] : [];
      if (selectedDie !== null && !cells.length) return "remove";
      return "place";
    }

    function send(action) {
      if (busy || !view || !view.legal_actions.includes(action.type)) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function clearSelection() {
      selectedDie = null;
      selectedCell = null;
      render();
    }

    function commit() {
      if (selectedDie === null) return;
      const mode = selectionMode();
      if (mode === "discard") {
        const die = selectedDie;
        clearSelection();
        send({ type: "discard", die: die });
      } else if (mode === "remove") {
        const die = selectedDie;
        clearSelection();
        send({ type: "draft", die: die });
      } else if (mode === "place" && selectedCell) {
        const die = selectedDie;
        const cell = selectedCell;
        clearSelection();
        send({ type: "draft", die: die, cell: cell });
      }
    }

    function statusText() {
      if (!view) return "";
      if (busy) return "Sending…";
      if (view.stage === "game_over") return "Game over";
      if (view.stage === "final_review") return view.ready.includes(view.you) ? "Waiting for the table" : "Confirm the final scores";
      if (view.stage === "round_over") return view.ready.includes(view.you) ? "Waiting for the table" : "Review the round";
      if (myTurn()) {
        const mode = selectionMode();
        if (mode === "discard") return "Your turn · discard one pool die";
        if (mode === "remove") return "No legal space · remove it from play";
        if (mode === "place" && selectedDie !== null) return "Your turn · choose a space";
        return "Your turn · take a pool die";
      }
      if (view.current) return nameOf(view.current) + " is building…";
      return "Waiting for the table";
    }

    function confirmOverlay(label, explainKey, extra) {
      return `<div class="${CLASS}-confirm" data-bp-confirm>${extra || ""}<button type="button" class="primary" data-bp-commit ${ATTR}="${explainKey}" ${busy ? "disabled" : ""}>${escape(label)}</button><button type="button" data-bp-cancel ${ATTR}="cancel">Cancel</button></div>`;
    }

    function renderPool() {
      const player = me();
      const turn = myTurn();
      const mode = selectionMode();
      const legal = (player && player.legal) || {};
      // The rulebook keeps the pool sorted by value.
      const pool = view.pool.slice().sort((a, b) => a.value - b.value || a.id - b.id);
      const dice = pool.map((die) => {
        const info = MATERIALS[die.material];
        const cells = turn && !view.pending_discard ? legal[String(die.id)] || [] : null;
        const detail = describeDie(die, cells);
        explanations["die" + die.id] = detail;
        const stuck = cells !== null && !cells.length;
        const body = `<span class="${CLASS}-die-emoji" aria-hidden="true">${info.emoji}</span><strong class="${CLASS}-die-value">${die.value}</strong>`;
        const classes = `${CLASS}-die ${CLASS}-mat-${die.material}${selectedDie === die.id ? " is-selected" : ""}${stuck ? " is-stuck" : ""}`;
        if (turn) {
          return `<button type="button" class="${classes}" data-bp-die="${die.id}" ${ATTR}="die${die.id}" aria-pressed="${selectedDie === die.id}" aria-label="${escape(info.en + " " + die.value)}">${body}</button>`;
        }
        return `<div class="${classes}" ${ATTR}="die${die.id}" data-bp-tip="${escape(text(detail.zh, detail.en))}">${body}</div>`;
      }).join("");
      let overlay = "";
      if (selectedDie !== null && (mode === "discard" || mode === "remove")) {
        const die = view.pool.find((item) => item.id === selectedDie);
        const label = die ? `${MATERIALS[die.material].emoji} ${die.value}` : "";
        overlay = `<div class="${CLASS}-confirm ${CLASS}-confirm-pool" data-bp-confirm><span>${mode === "discard" ? "Discard" : "Remove from play"} ${label}?</span><button type="button" class="primary" data-bp-commit ${ATTR}="${mode === "discard" ? "commit_discard" : "commit_remove"}" ${busy ? "disabled" : ""}>${mode === "discard" ? "Discard" : "Remove from play"}</button><button type="button" data-bp-cancel ${ATTR}="cancel">Cancel</button></div>`;
      }
      return `<section class="${CLASS}-pool" ${ATTR}="pool">
        <div class="${CLASS}-caption"><h3>DICE POOL</h3><span>${view.bag_count} ${text("颗在袋中", "in bag")}</span></div>
        <div class="${CLASS}-pool-row">${dice || `<span class="${CLASS}-pool-empty">${text("骰池已空", "The pool is empty")}</span>`}${overlay}</div>
      </section>`;
    }

    function renderCell(row, col, target, stack, isLegal) {
      const key = row + "," + col;
      if (target <= 0) {
        return `<div class="${CLASS}-cell is-hatched" ${ATTR}="hatched" data-bp-tip="${escape(text("斜线格不能放骰子。", "Hatched spaces stay closed."))}"><span class="${CLASS}-hatch-mark" aria-hidden="true">✕</span></div>`;
      }
      const detail = describeCell(key, target, stack);
      explanations["cell" + key] = detail;
      const chosen = selectedCell === key;
      const blocked = selectedDie !== null && !isLegal;
      const classes = `${CLASS}-cell${isLegal ? " is-legal" : ""}${blocked ? " is-blocked" : ""}${stack.length === target ? " is-match" : ""}${stack.length > target ? " is-short" : ""}${chosen ? " is-selected" : ""}`;
      return `<div class="${classes}" data-bp-cell="${key}" ${ATTR}="cell${key}" data-bp-tip="${escape(text(detail.zh, detail.en))}" tabindex="0" role="button" aria-label="${escape(detail.en)}">
        <span class="${CLASS}-target">${target}</span>
        <div class="${CLASS}-stack">${stack.map(dieChip).join("")}</div>
        ${chosen ? confirmOverlay("Place", "commit_place") : ""}
      </div>`;
    }

    function renderBlueprint() {
      const player = me();
      if (!player || !player.building) return "";
      const grid = view.catalog.blueprints[player.blueprint];
      const legal = player.legal && selectedDie !== null ? player.legal[String(selectedDie)] || [] : [];
      let tallest = 3;
      const cells = [];
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          const stack = player.building[row][col];
          tallest = Math.max(tallest, stack.length);
          cells.push(renderCell(row, col, grid[row][col], stack, legal.includes(row + "," + col)));
        }
      }
      const preview = player.preview || {};
      const status = player.blueprint_status || { matches: 0, cells: 0, exact: false, possible: true };
      const counts = preview.counts || {};
      return `<section class="${CLASS}-blueprint" ${ATTR}="blueprint">
        <div class="${CLASS}-caption"><h3>MY BLUEPRINT</h3><span>${text("完全吻合 +6 分", "Exact match +6")}</span></div>
        <div class="${CLASS}-grid" style="--bp-stack:${tallest}">${cells.join("")}</div>
        <div class="${CLASS}-preview">
          <span class="${CLASS}-stat${status.exact ? " is-good" : ""}">${text("蓝图", "Blueprint")} <strong>${status.matches}/${status.cells}</strong></span>
          <span class="${CLASS}-stat">${text("现在得分", "Score now")} <strong>${preview.total || 0}</strong></span>
          ${MATERIAL_ORDER.map((material) => `<span class="${CLASS}-stat">${MATERIALS[material].emoji} <strong>${counts[material] || 0}</strong></span>`).join("")}
        </div>
      </section>`;
    }

    function renderPlayers() {
      const rows = view.round_order.map((playerId) => {
        const player = playerOf(playerId);
        if (!player) return "";
        const isMe = player.player_id === view.you;
        const isCurrent = view.current === player.player_id;
        const summary = `${player.name} · ${player.drafted}/${view.picks_total} ${text("颗骰子", "dice")} · ${player.vp} VP`;
        explanations["player" + player.player_id] = {
          zh: `${player.name}。本轮已拿 ${player.drafted} / ${view.picks_total} 颗骰子，总分 ${player.vp}。建筑在结算前保密。`,
          en: `${player.name}. ${player.drafted} of ${view.picks_total} dice taken this round, ${player.vp} victory points. The building stays hidden until scoring.`,
        };
        const pips = Array.from({ length: view.picks_total }, (_unused, index) => `<span class="${CLASS}-pip${index < player.drafted ? " is-on" : ""}"></span>`).join("");
        const last = player.last_draft
          ? `<span class="${CLASS}-mini ${CLASS}-mat-${player.last_draft.material}" data-bp-tip="${escape(player.name + " · " + text("上一手拿走", "last took") + " " + MATERIALS[player.last_draft.material].en + " " + player.last_draft.value)}">${MATERIALS[player.last_draft.material].emoji} ${player.last_draft.value}</span>`
          : `<span class="${CLASS}-none">—</span>`;
        return `<article class="${CLASS}-player${isMe ? " is-me" : ""}${isCurrent ? " is-current" : ""}" ${ATTR}="player${player.player_id}">
          <div class="${CLASS}-pname" data-bp-tip="${escape(summary)}">${mark(player)}<strong>${escape(player.name)}</strong>${isMe ? "<em>You</em>" : ""}${player.is_bot ? "<em>Bot</em>" : ""}</div>
          <div class="${CLASS}-picks" data-bp-tip="${escape(player.name + " · " + player.drafted + "/" + view.picks_total + " " + text("颗骰子", "dice"))}"><span class="${CLASS}-picks-text">${player.drafted}/${view.picks_total}</span><span class="${CLASS}-pips">${pips}</span></div>
          <div class="${CLASS}-plast">${last}</div>
          <div class="${CLASS}-pvp" data-bp-tip="${escape(player.name + " · " + player.vp + " VP")}">${player.vp}</div>
        </article>`;
      }).join("");
      return `<section class="${CLASS}-players" ${ATTR}="players">
        <div class="${CLASS}-caption"><h3>PLAYERS</h3><span>${text("本轮顺序", "turn order")}</span></div>
        ${rows}
      </section>`;
    }

    function renderDemand() {
      const chips = view.in_demand.map((material, index) => `<span class="${CLASS}-demand-rank">${index + 1}.</span>${materialTag(material)}`).join(" ");
      return `<section ${ATTR}="in_demand">
        <div class="${CLASS}-caption"><h3>IN-DEMAND</h3><span>${text("平局时先比数量", "breaks ties")}</span></div>
        <div class="${CLASS}-demand-row" data-bp-tip="${escape(text("结算得分相同时，先比建筑里第 1 种材料的数量，再比第 2 种。", "Ties are broken by the number of the first material, then the second."))}">${chips}</div>
      </section>`;
    }

    function renderReference() {
      return `<details class="${CLASS}-ref" ${refOpen ? "open" : ""} ${ATTR}="scoring">
        <summary>${text("计分速查", "Scoring")}</summary>
        <table class="${CLASS}-ref-table"><tbody>
          <tr><td>${materialTag("wood")}</td><td>${text("每颗相邻骰 2 分", "2 pts per adjacent die")}</td></tr>
          <tr><td>${materialTag("recycled")}</td><td>${text("1–6 颗 = 2 / 5 / 10 / 15 / 20 / 30", "1–6 dice = 2 / 5 / 10 / 15 / 20 / 30")}</td></tr>
          <tr><td>${materialTag("stone")}</td><td>${text("第 1–4 层 = 2 / 3 / 5 / 8", "levels 1–4 = 2 / 3 / 5 / 8")}</td></tr>
          <tr><td>${materialTag("glass")}</td><td>${text("等于点数", "face value")}</td></tr>
          <tr><td>📐</td><td>${text("蓝图完全吻合 +6", "exact blueprint +6")}</td></tr>
          <tr><td>🥇🥈🥉</td><td>3 / 2 / 1</td></tr>
          <tr><td>🏙️🧱📐🎨</td><td>${text("每张奖品卡 2 分", "2 pts per prize card")}</td></tr>
        </tbody></table>
      </details>`;
    }

    function renderLog() {
      const rows = view.log.map((entry) => {
        const who = escape(nameOf(entry.player_id));
        if (entry.type === "discard") return `<li>${who} ${text("弃掉", "discarded")} ${materialTag(entry.material)} ${entry.value}</li>`;
        return `<li>${who} ${text("拿走", "took")} ${materialTag(entry.material)} ${entry.value}${entry.placed ? "" : " " + text("（移出游戏）", "(removed from play)")}</li>`;
      }).join("");
      return `<details class="${CLASS}-log" ${logOpen ? "open" : ""} ${ATTR}="log">
        <summary>${text("本轮记录", "Round log")} (${view.log.length})</summary>
        <ul class="${CLASS}-log-list">${rows || `<li>${text("本轮还没有人行动。", "No turns yet.")}</li>`}</ul>
      </details>`;
    }

    function miniBuilding(building, grid) {
      const cells = [];
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 3; col += 1) {
          const stack = building[row][col];
          const hatched = !grid || grid[row][col] <= 0;
          const bars = stack.map((die) => `<span class="${CLASS}-bar ${CLASS}-mat-${die.material}" title="${escape(MATERIALS[die.material].en + " " + die.value)}"></span>`).join("");
          cells.push(`<div class="${CLASS}-mini-cell${hatched ? " is-hatched" : ""}">${bars}</div>`);
        }
      }
      return `<div class="${CLASS}-mini-grid" aria-hidden="true">${cells.join("")}</div>`;
    }

    function winChips(score, awardPoints, prizePoints) {
      return score.awards.map((medal) => `<span class="${CLASS}-win">${MEDALS[medal].emoji} ${escape(text(MEDALS[medal].zh, MEDALS[medal].en))} +${awardPoints[medal]}</span>`)
        .concat(score.prizes.map((prize) => `<span class="${CLASS}-win">${PRIZES[prize].emoji} ${escape(text(PRIZES[prize].zh, PRIZES[prize].en))} +${prizePoints[prize]}</span>`))
        .join("");
    }

    function reviewCard(playerId, result, finalStage) {
      const player = playerOf(playerId);
      const score = result.scores[playerId];
      const grid = view.catalog.blueprints[result.blueprints[playerId]];
      const awardPoints = view.catalog.awards;
      const prizePoints = {};
      view.catalog.prizes.forEach((prize) => { prizePoints[prize.id] = prize.points; });
      const chips = [`<span class="${CLASS}-score-chip">${text("蓝图", "Blueprint")} <b>+${score.blueprint_bonus}</b></span>`]
        .concat(MATERIAL_ORDER.map((material) => `<span class="${CLASS}-score-chip">${MATERIALS[material].emoji} <b>${score[material]}</b></span>`))
        .join("");
      let wins;
      let extra;
      if (finalStage) {
        wins = player
          ? player.awards.map((item) => `<span class="${CLASS}-win">${MEDALS[item.medal].emoji} ${escape(text(MEDALS[item.medal].zh, MEDALS[item.medal].en))} +${awardPoints[item.medal]}</span>`)
            .concat(player.prizes.map((item) => `<span class="${CLASS}-win">${PRIZES[item.prize].emoji} ${escape(text(PRIZES[item.prize].zh, PRIZES[item.prize].en))} +${prizePoints[item.prize]}</span>`))
            .join("")
          : "";
        const perRound = view.round_results.map((round) => {
          const roundScore = round.scores[playerId];
          const icons = roundScore.awards.map((medal) => MEDALS[medal].emoji).concat(roundScore.prizes.map((prize) => PRIZES[prize].emoji)).join("");
          return `R${round.round} ${icons || "—"} +${roundScore.vp_gained}`;
        }).join(" · ");
        extra = `<div class="${CLASS}-rounds">${text(`第 ${result.round} 轮建筑得分`, `Round ${result.round} building score`)} ${score.total}</div><div class="${CLASS}-rounds">${perRound}</div>`;
      } else {
        wins = winChips(score, awardPoints, prizePoints);
        extra = `<div class="${CLASS}-rounds">${text("本轮获得", "This round")} +${score.vp_gained} VP · ${text("累计", "total")} ${player ? player.vp : 0} VP</div>`;
      }
      const headline = finalStage
        ? `<span class="${CLASS}-review-score"><b>${player ? player.vp : 0}</b><small>VP</small></span>`
        : `<span class="${CLASS}-review-score"><b>${score.total}</b><small>${escape(text("建筑分", "building"))}</small></span>`;
      return `<article class="${CLASS}-review-card${finalStage && view.winners.includes(playerId) ? " is-winner" : ""}">
        <div class="${CLASS}-review-name">${player ? mark(player) : ""}<strong>${escape(player ? player.name : playerId)}</strong>${headline}</div>
        <div class="${CLASS}-review-body">${miniBuilding(result.buildings[playerId], grid)}<div class="${CLASS}-chips">${chips}</div></div>
        <div class="${CLASS}-wins">${wins || `<span class="${CLASS}-none">${text("本轮没有拿到卡", "no cards this round")}</span>`}</div>
        ${extra}
      </article>`;
    }

    function renderReview() {
      const result = view.round_result;
      if (!result) return "";
      const finalStage = view.stage === "final_review" || view.stage === "game_over";
      const title = finalStage ? text("最终结算", "Final scores") : text(`第 ${result.round} 轮结算`, `Round ${result.round} results`);
      const demand = result.in_demand.map((material, index) => `<span class="${CLASS}-demand-item"><span class="${CLASS}-demand-rank">${index + 1}.</span>${materialTag(material)}</span>`).join("");
      const order = finalStage
        ? view.players.slice().sort((a, b) => (view.winners.includes(b.player_id) - view.winners.includes(a.player_id)) || (b.vp - a.vp) || (a.seat - b.seat)).map((player) => player.player_id)
        : result.ranking;
      const cards = order.map((playerId) => reviewCard(playerId, result, finalStage)).join("");
      let banner = "";
      if (finalStage) {
        const names = view.winners.map((playerId) => escape(nameOf(playerId))).join(" · ");
        banner = `<p class="${CLASS}-winner-banner">🏆 ${view.winners.length > 1 ? text("并列获胜", "Shared win") : text("获胜", "Winner")}: ${names}</p>`;
      }
      let footer = "";
      if (view.stage === "round_over" || view.stage === "final_review") {
        const kind = view.stage === "round_over" ? "next_round" : "confirm_end";
        const label = view.stage === "round_over" ? "Next Round" : "Confirm Final Scores";
        const ready = view.ready.includes(view.you);
        const waiting = view.players.length - view.ready.length;
        footer = `<div class="${CLASS}-review-foot">
          <button type="button" class="primary" data-bp-action='${JSON.stringify({ type: kind })}' ${ATTR}="${kind}" ${ready || busy ? "disabled" : ""}>${label}</button>
          <span>${ready ? text(`已确认，等另外 ${waiting} 位玩家`, `Confirmed, waiting for ${waiting} more`) : text(`还有 ${waiting} 位玩家需要确认`, `${waiting} to confirm`)}</span>
        </div>`;
      } else {
        footer = `<div class="${CLASS}-review-foot"><span>${text("本局已结束，可以在 Room Control 里 Play Again。", "This game is over. Use Play Again in Room Control.")}</span></div>`;
      }
      return `<section class="${CLASS}-review" ${ATTR}="review">
        <div class="${CLASS}-review-head"><h3>${escape(title)}</h3><div class="${CLASS}-review-demand"><span>${text("紧俏材料", "In-demand")}</span>${demand}</div></div>
        ${banner}
        <div class="${CLASS}-review-grid">${cards}</div>
        ${footer}
      </section>`;
    }

    function renderHint(lang) {
      const t = (zh, en) => (lang === "en" ? en : zh);
      if (!view) return `<p>${t("游戏还没开始。", "The game has not started yet.")}</p>`;
      const blocks = [hintSection(t("现在可以做什么", "What you can do now"), `<p>${escape(hintNow(t))}</p>`)];
      const priorities = hintPriorities(t);
      if (priorities.length) {
        blocks.push(hintSection(t("优先级", "Priorities"), `<ol>${priorities.map((item) => `<li><strong>${escape(item.title)}</strong><br>${escape(item.why)}</li>`).join("")}</ol>`));
      }
      const advice = view.advice;
      if (advice && advice.options && advice.options.length) {
        blocks.push(hintSection(t("建议", "Suggested moves"), hintOptions(t, advice)));
      }
      return blocks.join("");
    }

    function hintNow(t) {
      if (view.stage === "game_over") return t("本局已经结束，可以在 Room Control 里 Play Again。", "This game is over. Use Play Again in Room Control.");
      if (view.stage === "final_review") {
        return view.ready.includes(view.you)
          ? t("你已经确认了最终得分，等其他玩家确认。", "You confirmed the final scores. Waiting for the others.")
          : t("看完每位玩家的得分明细后点 Confirm Final Scores。", "Read the score breakdown, then tap Confirm Final Scores.");
      }
      if (view.stage === "round_over") {
        return view.ready.includes(view.you)
          ? t("你已经确认了本轮结算，等其他玩家确认。", "You confirmed this round. Waiting for the others.")
          : t("看本轮公开的建筑和得分，然后点 Next Round。", "Look at the revealed buildings and scores, then tap Next Round.");
      }
      if (!myTurn()) {
        return t(`${nameOf(view.current)} 正在建造，你可以从记录里看到他拿走了哪颗骰子。`, `${nameOf(view.current)} is building. The round log shows which die was taken.`);
      }
      if (view.pending_discard) return t("两个人玩时每手要弃掉骰池里的一颗骰子。点一颗骰子，再点 Discard。", "In a two-player game you discard one pool die each turn. Tap a die, then Discard.");
      return t("从骰池点一颗骰子，再点蓝图上亮起的格子，最后点 Place。", "Tap a pool die, tap a highlighted space on your blueprint, then tap Place.");
    }

    function hintPriorities(t) {
      const advice = view.advice;
      if (!advice) {
        if (view.stage === "building") {
          return [
            { title: t("看对手拿走了什么", "Watch what the others take"), why: t("高点数和紧俏材料通常最抢手，别人拿走哪颗会影响你下一手的计划。", "High values and in-demand materials go fast, and what they take shapes your next pick.") },
            { title: t("记住紧俏材料", "Remember the in-demand materials"), why: t("本轮平局先比这两种材料的数量，差一颗就可能丢掉奖项。", "Ties this round are broken by counting these two materials, and one die can decide an award.") },
          ];
        }
        return [];
      }
      const progress = advice.progress;
      const current = advice.current;
      const left = advice.picks_left;
      const items = [];
      if (progress.blueprint_possible) {
        items.push({
          title: t("照蓝图摆", "Follow the blueprint"),
          why: t(`现在 ${progress.blueprint_matches} / ${progress.blueprint_cells} 格与蓝图一致，完全吻合可以多拿 6 分，你还有 ${left} 手。`, `${progress.blueprint_matches} of ${progress.blueprint_cells} spaces already match. An exact match is worth 6 more points and you have ${left} picks left.`),
        });
      } else {
        items.push({
          title: t("蓝图奖励已经拿不到", "The blueprint bonus is gone"),
          why: t("至少有一格已经和蓝图不同，把剩下的骰子用在材料分和奖品上。", "At least one space no longer matches, so spend your dice on material points and prizes instead."),
        });
      }
      if (progress.height === 4) items.push({ title: t("冲摩天楼奖", "Go for the Skyscraper prize"), why: t("再叠一层就达到 5 层，奖品卡值 2 分。", "One more level reaches height 5, and the prize card is worth 2 points.") });
      if (progress.same_value === 3) items.push({ title: t("冲结构稳固奖", "Go for the Structural Integrity prize"), why: t("再拿一颗相同点数就有 4 颗相同，奖品卡值 2 分。", "One more matching value makes four of a kind, and the prize card is worth 2 points.") });
      if (progress.distinct_values === 5) items.push({ title: t("冲测量师奖", "Go for the Geometer prize"), why: t("还差一种点数就能凑齐 1 到 6，奖品卡值 2 分。", "One more different value completes 1 to 6, and the prize card is worth 2 points.") });
      if (progress.same_material === 4) items.push({ title: t("冲材料奖", "Go for the Materials prize"), why: t("再来一颗同色骰子就有 5 颗同色，奖品卡值 2 分。", "One more die of that material makes five of a colour, and the prize card is worth 2 points.") });
      if (current.counts.recycled >= 2 && current.counts.recycled < 6) {
        items.push({
          title: t("再生材料越多越值钱", "Recycled dice grow in value"),
          why: t(`你现在有 ${current.counts.recycled} 颗再生材料，下一颗会让这一项多拿不少分。`, `You hold ${current.counts.recycled} recycled dice, and the next one adds a lot to that score.`),
        });
      }
      items.push({
        title: t("留意紧俏材料", "Watch the in-demand materials"),
        why: t("本轮平局先比这两种材料的数量，差一颗就可能丢掉奖项。", "Ties this round are broken by counting these two materials, and one die can decide an award."),
      });
      return items.slice(0, 5);
    }

    function describeSpace(key) {
      const player = me();
      if (!player || !player.building) return key;
      const parts = key.split(",").map(Number);
      const grid = view.catalog.blueprints[player.blueprint];
      const stack = player.building[parts[0]][parts[1]];
      const where = stack.length
        ? text(`第 ${parts[0] + 1} 行第 ${parts[1] + 1} 列的 ${stack.length} 层上`, `on the ${stack.length}-high stack at row ${parts[0] + 1}, column ${parts[1] + 1}`)
        : text(`第 ${parts[0] + 1} 行第 ${parts[1] + 1} 列的空格`, `the empty space at row ${parts[0] + 1}, column ${parts[1] + 1}`);
      return `${where} (${text("目标高度", "target")} ${grid[parts[0]][parts[1]]})`;
    }

    function hintOptions(t, advice) {
      const lines = [];
      if (advice.mode === "discard") {
        advice.options.slice(0, 2).forEach((option, index) => {
          const info = MATERIALS[option.material];
          lines.push(`<p>${index === 0 ? `<strong>${t("优先弃掉", "Discard first")}</strong> ` : t("备选 ", "Alternative: ")}${info.emoji} ${option.value}。${t("它对你现在的建筑帮助最小，弃掉最不心疼。", "It helps your building the least right now.")}</p>`);
        });
        return lines.join("");
      }
      advice.options.slice(0, 3).forEach((option, index) => {
        const info = MATERIALS[option.material];
        const reasons = option.tags.map((tag) => text(TAG_WHY[tag].zh, TAG_WHY[tag].en)).join(text("、", ", "));
        const move = option.cell
          ? `${t("放到", "place on")} ${describeSpace(option.cell)}`
          : t("没有合法位置，只能移出游戏", "no legal space, so it leaves play");
        const head = index === 0 ? `<strong>${t("建议", "Try")}: </strong>` : t("备选: ", "Alternative: ");
        const why = reasons ? escape(t("这一步" + reasons + "。", "This move " + reasons + ".")) : "";
        lines.push(`<p>${head}${info.emoji} ${option.value} → ${escape(move)}. ${why} ${t("这一手之后本轮得分约", "Round score after this pick is about")} ${option.projected_total}.</p>`);
      });
      lines.push(`<p class="${CLASS}-hint-note">${t("建议只根据你看得到的骰池和蓝图计算。", "Advice only uses the pool and the blueprint you can see.")}</p>`);
      return lines.join("");
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Status").classList.remove("hidden");
      panel.classList.add("is-live");
      const player = me();
      const reviewing = view.stage !== "building";
      refOpen = !!panel.querySelector("." + CLASS + "-ref")?.open;
      logOpen = !!panel.querySelector("." + CLASS + "-log")?.open;
      if (selectedDie !== null && !view.pool.some((die) => die.id === selectedDie)) {
        selectedDie = null;
        selectedCell = null;
      }
      if (!myTurn()) {
        selectedDie = null;
        selectedCell = null;
      }
      const picks = player ? `${text("已拿", "dice")} ${player.drafted}/${view.picks_total}` : text("旁观", "watching");
      byId("Round").textContent = `ROUND ${view.round} / ${view.rounds}` + (reviewing ? "" : ` · ${picks}`);
      byId("State").textContent = statusText();
      byId("Results").innerHTML = reviewing ? renderReview() : "";
      byId("Board").classList.toggle("hidden", reviewing);
      byId("Board").innerHTML = reviewing ? "" : `<div class="${CLASS}-main">${renderPool()}${renderBlueprint()}</div><aside class="${CLASS}-side">${renderPlayers()}${renderDemand()}${renderReference()}${renderLog()}</aside>`;
      const needsAction = myTurn() || (reviewing && view.stage !== "game_over" && !view.ready.includes(view.you));
      const dock = document.getElementById("roomControlsPanel");
      if (dock) dock.classList.toggle("bp-turn", needsAction);
      explain.refresh();
      hintWidget.refresh();
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step) {
        selectedDie = null;
        selectedCell = null;
      }
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selectedDie = null;
        selectedCell = null;
        busy = false;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        byId("Lobby").classList.remove("hidden");
        byId("Status").classList.add("hidden");
        byId("Board").classList.add("hidden");
        byId("Board").innerHTML = "";
        byId("Results").innerHTML = "";
        panel.classList.remove("is-live");
        const dock = document.getElementById("roomControlsPanel");
        if (dock) dock.classList.remove("bp-turn");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-bp-cancel]")) { clearSelection(); return; }
      if (event.target.closest("[data-bp-commit]")) { commit(); return; }
      const action = event.target.closest("[data-bp-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.bpAction)); return; }
      const die = event.target.closest("[data-bp-die]");
      if (die) {
        const id = Number(die.dataset.bpDie);
        selectedDie = selectedDie === id ? null : id;
        selectedCell = null;
        render();
        return;
      }
      const cell = event.target.closest("[data-bp-cell]");
      if (cell && cell.classList.contains("is-legal")) {
        const key = cell.dataset.bpCell;
        selectedCell = selectedCell === key ? null : key;
        render();
        return;
      }
      const node = event.target.closest("[data-bp-tip]");
      if (node && !node.closest("button")) { showTip(node); return; }
      if ((selectedDie !== null || selectedCell !== null) && !event.target.closest("button, summary, details, [data-bp-confirm]")) clearSelection();
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const cell = event.target.closest("[data-bp-cell].is-legal");
      if (!cell) return;
      event.preventDefault();
      selectedCell = cell.dataset.bpCell;
      render();
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-bp-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-bp-tip]")) hideTip(); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (selectedDie !== null || selectedCell !== null) clearSelection();
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showBlueprintsHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { help.close(); explain.exit(); hideTip(); hintWidget.close(); }
    };
    window.renderBlueprintsGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
