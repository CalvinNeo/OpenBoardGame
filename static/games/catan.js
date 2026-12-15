(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const RES = ["brick", "lumber", "wool", "grain", "ore"];
  const COLORS = ["#d6453a", "#2b6cb0", "#d9822b", "#7b4bb3"];
  const SHAPES = ["circle", "square", "triangle", "diamond"];
  const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  const TERRAIN = {
    forest: { color: "#3f7d4c", res: "lumber", zh: "森林", en: "Forest" },
    hills: { color: "#b9603a", res: "brick", zh: "丘陵", en: "Hills" },
    pasture: { color: "#8fc46a", res: "wool", zh: "牧场", en: "Pasture" },
    fields: { color: "#e3c14e", res: "grain", zh: "农田", en: "Fields" },
    mountains: { color: "#8b97a6", res: "ore", zh: "山脉", en: "Mountains" },
    desert: { color: "#e7d5a6", res: null, zh: "沙漠", en: "Desert" },
  };
  const RES_LABEL = {
    brick: { zh: "砖块", en: "Brick" },
    lumber: { zh: "木材", en: "Lumber" },
    wool: { zh: "羊毛", en: "Wool" },
    grain: { zh: "小麦", en: "Grain" },
    ore: { zh: "矿石", en: "Ore" },
  };
  const DEV_LABEL = {
    knight: { zh: "骑士", en: "Knight" },
    road_building: { zh: "道路建设", en: "Road Building" },
    year_of_plenty: { zh: "丰收之年", en: "Year of Plenty" },
    monopoly: { zh: "垄断", en: "Monopoly" },
    victory_point: { zh: "胜利点", en: "Victory Point" },
  };
  const BUILD_LABEL = {
    road: { zh: "道路", en: "Road" },
    settlement: { zh: "村庄", en: "Settlement" },
    city: { zh: "城市", en: "City" },
    dev_card: { zh: "发展卡", en: "Dev card" },
  };
  const ICONS = {
    brick: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2" fill="#b8502f"/><path d="M2 12h20M9 6v6M15 12v6" stroke="#f6e7d2" stroke-width="1.5"/></svg>',
    lumber: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#8a5a2b"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#d9b382" stroke-width="1.6"/><circle cx="12" cy="12" r="2" fill="#d9b382"/></svg>',
    wool: '<svg viewBox="0 0 24 24"><path d="M6 16a4 4 0 1 1 1.2-7.8A4.5 4.5 0 0 1 15.6 8 4 4 0 1 1 17 16z" fill="#fbfbf6" stroke="#7d7d74" stroke-width="1.4"/><circle cx="16" cy="11" r="1" fill="#2b2b28"/></svg>',
    grain: '<svg viewBox="0 0 24 24"><path d="M12 21V7" stroke="#a67c12" stroke-width="1.6"/><ellipse cx="9" cy="9" rx="2" ry="3.4" fill="#e8b93a"/><ellipse cx="15" cy="9" rx="2" ry="3.4" fill="#e8b93a"/><ellipse cx="9" cy="14" rx="2" ry="3.4" fill="#e8b93a"/><ellipse cx="15" cy="14" rx="2" ry="3.4" fill="#e8b93a"/><ellipse cx="12" cy="5" rx="2" ry="3" fill="#e8b93a"/></svg>',
    ore: '<svg viewBox="0 0 24 24"><path d="M3 18l4-9 5 3 3-5 6 11z" fill="#7f8b99" stroke="#4c5561" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  };
  const TERRAIN_GLYPH = {
    forest: '<g fill="#1f4d2c"><path d="M-0.3 0.04 L-0.14 -0.3 L0.02 0.04 Z"/><rect x="-0.17" y="0.02" width="0.06" height="0.1"/><path d="M0.04 0.06 L0.2 -0.3 L0.36 0.06 Z"/><rect x="0.17" y="0.04" width="0.06" height="0.08"/></g>',
    hills: '<g fill="#7c3a22"><rect x="-0.34" y="-0.08" width="0.3" height="0.14" rx="0.02"/><rect x="0.02" y="-0.08" width="0.3" height="0.14" rx="0.02"/><rect x="-0.16" y="-0.24" width="0.3" height="0.14" rx="0.02"/></g>',
    pasture: '<g><ellipse cx="-0.03" cy="-0.06" rx="0.24" ry="0.15" fill="#fbfbf5" stroke="#6f6f66" stroke-width="0.03"/><circle cx="0.2" cy="-0.12" r="0.085" fill="#3b3b36"/><circle cx="0.23" cy="-0.14" r="0.016" fill="#fff"/><path d="M-0.14 0.08v0.08M0.06 0.08v0.08" stroke="#3b3b36" stroke-width="0.035"/></g>',
    fields: '<g stroke="#9a7412" stroke-width="0.035" fill="#f6dc7c"><path d="M-0.2 0.1V-0.2M0 0.1V-0.26M0.2 0.1V-0.2"/><ellipse cx="-0.2" cy="-0.16" rx="0.05" ry="0.09"/><ellipse cx="0" cy="-0.22" rx="0.05" ry="0.09"/><ellipse cx="0.2" cy="-0.16" rx="0.05" ry="0.09"/></g>',
    mountains: '<g fill="#5d6773"><path d="M-0.38 0.1 L-0.14 -0.3 L0.08 0.1 Z"/><path d="M-0.06 0.1 L0.18 -0.22 L0.4 0.1 Z" fill="#737e8b"/><path d="M-0.2 -0.18 L-0.14 -0.3 L-0.08 -0.18 Z" fill="#e9eef3"/></g>',
    desert: '<g fill="#7c8f43"><rect x="-0.045" y="-0.28" width="0.09" height="0.38" rx="0.045"/><rect x="-0.19" y="-0.14" width="0.16" height="0.07" rx="0.035"/><rect x="-0.19" y="-0.14" width="0.07" height="0.17" rx="0.035"/><rect x="0.03" y="-0.2" width="0.16" height="0.07" rx="0.035"/><rect x="0.12" y="-0.2" width="0.07" height="0.15" rx="0.035"/></g>',
  };
  const ROBBER_GLYPH = '<g><circle cx="0" cy="-0.11" r="0.095" fill="#1d1d1f" stroke="#fff" stroke-width="0.028"/><path d="M-0.14 0.17C-0.14 -0.03 0.14 -0.03 0.14 0.17Z" fill="#1d1d1f" stroke="#fff" stroke-width="0.028"/></g>';
  const DIE_DOTS = {
    1: [[12, 12]],
    2: [[7, 7], [17, 17]],
    3: [[7, 7], [12, 12], [17, 17]],
    4: [[7, 7], [17, 7], [7, 17], [17, 17]],
    5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
    6: [[7, 6], [17, 6], [7, 12], [17, 12], [7, 18], [17, 18]],
  };

  const CATAN_HELP = {
    gameId: "catan",
    title: { zh: "卡坦岛", en: "Catan" },
    basic: {
      win: {
        zh: "第一个在自己回合达到 10 分的玩家立刻获胜。",
        en: "The first player to reach 10 points on their own turn wins at once."
      },
      turn: {
        zh: "每回合先掷骰子让数字相同的地块产出资源，然后在交易、建造和发展卡之间自由安排，最后结束回合。",
        en: "Every turn you roll the dice so hexes with that number produce, then trade, build and play development cards in any order before you end the turn."
      },
      key: {
        zh: "开局抢数字好的交点，中期用道路连出新村庄并把村庄升级成城市，同时管住强盗和对手的分数。",
        en: "Claim corners with good numbers early, then use roads to reach new settlements and upgrade settlements to cities, while keeping the robber and rival scores in check."
      }
    },
    sections: [
      {
        id: "board",
        label: { zh: "岛屿与资源", en: "The island" },
        html: {
          zh: "<h3>19 块地形</h3><p>岛屿由 19 块六边形拼成，每块地形对应一种资源：森林产木材 Lumber（圆木图标），丘陵产砖块 Brick（红砖图标），牧场产羊毛 Wool（绵羊图标），农田产小麦 Grain（麦穗图标），山脉产矿石 Ore（岩石图标），沙漠不产出任何资源。</p><h3>数字圆片</h3><p>每块有数字的地形中央有一个圆片。两颗骰子掷出的点数等于圆片数字时，这块地就产出：相邻的每座村庄拿 1 张，每座城市拿 2 张。数字下面的圆点是概率，6 和 8 出现得最多，所以红色的 6 和 8 最抢手。</p><h3>港口</h3><p>海岸上有 9 个港口。建在港口两个交点之一上的村庄或城市可以享受更便宜的银行兑换：写着 3:1 的港口可以任意三种相同资源换一张任意资源，写着 2:1 的港口只能用对应的资源换。</p>",
          en: "<h3>19 terrain hexes</h3><p>The island is 19 hexes. Each terrain makes one resource: Forest makes Lumber (log icon), Hills make Brick (red brick icon), Pasture makes Wool (sheep icon), Fields make Grain (wheat icon), Mountains make Ore (rock icon), and the Desert makes nothing.</p><h3>Number tokens</h3><p>Every producing hex carries a number token. When the two dice total that number, the hex produces: each adjacent settlement takes 1 resource and each adjacent city takes 2. The dots under the number show how often it comes up. 6 and 8 are the most frequent, which is why they are printed in red.</p><h3>Ports</h3><p>Nine ports sit on the coast. A settlement or city on either corner of a port trades with the bank more cheaply: a 3:1 port swaps any three identical resources for any one resource, and a 2:1 port does the same with its own resource.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Your turn" },
        html: {
          zh: "<h3>开局摆子</h3><p>开局时每人按座位顺序放一座村庄和一段路，然后倒序再来一次。第二座村庄放下的瞬间，你会拿到它相邻每块地形各 1 张资源。</p><h3>掷骰子与产出</h3><p>轮到你时先掷骰子，数字相同的地块产出资源，强盗所在的地块不产出。掷出 7 时所有产出停止。</p><h3>建造与交易</h3><p>掷完以后可以任意组合下面这些事：建路、建村庄、升级城市、买发展卡、和银行或港口兑换、向其他玩家提出交易并等他们回应。做完想做的事就结束回合。</p><h3>轮末暂停</h3><p>一轮（每位玩家各行动一次）结束后游戏会暂停，右侧会列出这一轮发生的事，所有人都点 Next Round 之后才进入下一轮。</p>",
          en: "<h3>Setup</h3><p>At the start, everyone places one settlement and one road in seat order, then again in reverse order. Your second settlement pays 1 resource from each of its adjacent hexes as soon as it is placed.</p><h3>Roll and produce</h3><p>On your turn you roll first. Hexes with that number produce, except the hex where the robber stands. A roll of 7 stops all production.</p><h3>Build and trade</h3><p>After rolling you may freely mix these actions: build roads, build settlements, upgrade cities, buy development cards, trade with the bank or a port, and offer trades to other players. End the turn when you are done.</p><h3>Round pause</h3><p>After a full round, one turn for every player, the game pauses and lists what happened. The next round begins only after every player chooses Next Round.</p>"
        }
      },
      {
        id: "build",
        label: { zh: "建造与费用", en: "Building" },
        html: {
          zh: "<table><thead><tr><th>建筑</th><th>费用</th><th>规则与得分</th></tr></thead><tbody><tr><th>道路 Road</th><td>1 砖块 + 1 木材</td><td>必须接在自己已有的道路或建筑旁边，对手的建筑会挡住去路。每人最多 15 段。</td></tr><tr><th>村庄 Settlement</th><td>1 砖块 + 1 木材 + 1 羊毛 + 1 小麦</td><td>必须建在自己道路的末端，而且相邻交点上不能有任何建筑，这条距离规则从开局到结束一直生效。每个相邻地块产出 1 张，值 1 分。每人最多 5 座。</td></tr><tr><th>城市 City</th><td>2 小麦 + 3 矿石</td><td>把自己的村庄升级成城市。城市每个相邻地块产出 2 张，值 2 分，升级后村庄棋子回到手里。每人最多 4 座。</td></tr><tr><th>发展卡 Dev card</th><td>1 羊毛 + 1 小麦 + 1 矿石</td><td>从 25 张的牌堆顶摸一张，只有自己能看。每回合最多买多少张不限。</td></tr></tbody></table><p>点击建筑按钮后，棋盘上会出现高亮的可建位置，点其中一个位置就完成建造，点空白处取消。</p>",
          en: "<table><thead><tr><th>Piece</th><th>Cost</th><th>Rules and points</th></tr></thead><tbody><tr><th>Road</th><td>1 Brick + 1 Lumber</td><td>Must touch one of your own roads or buildings, and an opponent's building blocks the way. 15 per player.</td></tr><tr><th>Settlement</th><td>1 Brick + 1 Lumber + 1 Wool + 1 Grain</td><td>Must sit at the end of your own road, and no building may stand on an adjacent corner. This distance rule applies from setup to the end. Takes 1 resource from each adjacent hex and is worth 1 point. 5 per player.</td></tr><tr><th>City</th><td>2 Grain + 3 Ore</td><td>Upgrades one of your settlements. A city takes 2 resources from each adjacent hex and is worth 2 points. The settlement piece returns to your supply. 4 per player.</td></tr><tr><th>Development card</th><td>1 Wool + 1 Grain + 1 Ore</td><td>Draw the top card of the 25-card deck. Only you see it. You may buy as many as you can pay for.</td></tr></tbody></table><p>Tap a build button to highlight every legal spot on the board, tap one to build, or tap empty space to cancel.</p>"
        }
      },
      {
        id: "trade",
        label: { zh: "交易", en: "Trading" },
        html: {
          zh: "<h3>银行与港口</h3><p>没有港口时，四张相同资源可以向银行换任意一张。有 3:1 港口时降到三张，有对应资源的 2:1 港口时只需要两张。银行里每种资源各有 19 张，换完就没有了。</p><h3>玩家之间的交易</h3><p>只有轮到的玩家可以发起交易。在 Trade 面板里点选你要给出的资源和想换回的资源，再点 Propose。其他人会看到提议并选择接受或拒绝，有人接受后由你决定和谁成交。任何时候都可以点 Withdraw 撤回提议。</p><h3>什么时候交易</h3><p>交易的意义在于把手里的偏科资源换成下一步建筑真正缺的那一种。给别人他刚好能建城市的那张牌之前，先看看他的分数。</p>",
          en: "<h3>Bank and ports</h3><p>Without a port, four identical resources buy any one resource from the bank. A 3:1 port lowers that to three, and a 2:1 port lowers it to two of its own resource. The bank holds 19 of each resource, so a sold-out resource cannot be bought.</p><h3>Player trades</h3><p>Only the active player may propose a trade. In the Trade panel, tap the resources you give and the resources you want, then tap Propose. Everyone else sees the offer and accepts or declines, and you choose which accepting player to trade with. Tap Withdraw to pull the offer back.</p><h3>When to trade</h3><p>Trading turns surplus cards into the one resource your next building needs. Before handing someone the card that completes their city, check their score first.</p>"
        }
      },
      {
        id: "robber",
        label: { zh: "强盗与发展卡", en: "Robber and cards" },
        html: {
          zh: "<h3>掷出 7</h3><p>掷出 7 时，手里超过 7 张牌的玩家必须弃掉一半（向下取整）。然后掷骰子的玩家把强盗移到另一块地上，那块地停止产出，并从相邻有建筑的对手手里随机偷走 1 张资源。</p><h3>发展卡的四种用法</h3><table><thead><tr><th>卡牌</th><th>效果</th></tr></thead><tbody><tr><th>骑士 Knight</th><td>移动强盗并偷 1 张资源。打出的骑士会累计，三名以上且最多的人拿到最大骑士团的 2 分。</td></tr><tr><th>道路建设 Road Building</th><td>免费修 2 段路。</td></tr><tr><th>丰收之年 Year of Plenty</th><td>从银行直接拿任意 2 张资源。</td></tr><tr><th>垄断 Monopoly</th><td>指定一种资源，其他所有人把手里这种资源全部交给你。</td></tr><tr><th>胜利点 Victory Point</th><td>不用打出，直接算 1 分，其他人看不到。</td></tr></tbody></table><p>每回合最多打出一张发展卡，而且刚买到的牌要等到下一回合才能打。骑士卡可以在掷骰子之前打出。</p>",
          en: "<h3>Rolling a 7</h3><p>When a 7 comes up, every player holding more than 7 cards discards half, rounded down. The roller then moves the robber to a different hex. That hex stops producing, and the roller steals 1 random resource from an opponent with a building next to it.</p><h3>The development cards</h3><table><thead><tr><th>Card</th><th>Effect</th></tr></thead><tbody><tr><th>Knight</th><td>Move the robber and steal 1 resource. Played knights are counted, and three or more with the highest count earns the 2 points from Largest Army.</td></tr><tr><th>Road Building</th><td>Place 2 roads for free.</td></tr><tr><th>Year of Plenty</th><td>Take any 2 resources straight from the bank.</td></tr><tr><th>Monopoly</th><td>Name a resource and every other player hands you all of theirs.</td></tr><tr><th>Victory Point</th><td>Never played. It simply counts as 1 point and stays hidden from everyone else.</td></tr></tbody></table><p>You may play at most one development card per turn, and a card bought this turn cannot be played until the next one. A Knight may be played before you roll.</p>"
        }
      },
      {
        id: "score",
        label: { zh: "得分与终局", en: "Scoring" },
        html: {
          zh: "<table><thead><tr><th>来源</th><th>分数</th><th>条件</th></tr></thead><tbody><tr><th>村庄</th><td>1 分</td><td>每座村庄 1 分。</td></tr><tr><th>城市</th><td>2 分</td><td>每座城市 2 分。</td></tr><tr><th>最长道路</th><td>2 分</td><td>连续道路至少 5 段且全场最长。对手在你道路中间建了村庄会把路截断。</td></tr><tr><th>最大骑士团</th><td>2 分</td><td>至少打出 3 张骑士且全场最多。有人追平时原持有者保留。</td></tr><tr><th>胜利点卡</th><td>1 分</td><td>每张 1 分，对其他人隐藏。</td></tr></tbody></table><p>玩家列表里显示的是公开分数，不含隐藏的胜利点卡。轮到自己时如果总分达到 10 分，游戏立刻结束。终局面板会列出每个人的得分来源，所有人确认之后才能点 Play Again。</p>",
          en: "<table><thead><tr><th>Source</th><th>Points</th><th>Condition</th></tr></thead><tbody><tr><th>Settlement</th><td>1</td><td>1 point each.</td></tr><tr><th>City</th><td>2</td><td>2 points each.</td></tr><tr><th>Longest Road</th><td>2</td><td>A continuous road of at least 5 segments that is the longest in play. An opponent's settlement in the middle breaks your road.</td></tr><tr><th>Largest Army</th><td>2</td><td>At least 3 knights played and the highest count in play. A tie keeps the title with the current holder.</td></tr><tr><th>Victory Point card</th><td>1</td><td>1 point each, hidden from other players.</td></tr></tbody></table><p>The player list shows public points, without hidden Victory Point cards. If your own total reaches 10 on your turn, the game ends immediately. The final panel lists where every point came from, and Play Again opens only after everyone confirms.</p>"
        }
      }
    ]
  };

  function init() {
    const byId = (suffix) => document.getElementById("catan" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.ctReady) return;
    panel.dataset.ctReady = "true";

    let view = null;
    let activeRoom = null;
    let inFlight = false;
    let mode = null;
    let armedBuy = false;
    let tradeOpen = false;
    let discardPick = {};
    let picks = [];
    let bankGive = null;
    let bankGet = null;
    let offerGive = {};
    let offerWant = {};
    let flashText = null;
    let gesture = null;
    let suppressClick = false;
    let tooltipTimer = null;
    let requestTimer = null;
    let flashTimer = null;

    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const t = (zh, en) => (lang() === "en" ? en : zh);
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    };
    const svgEl = (tag, attrs) => {
      const node = document.createElementNS(SVG_NS, tag);
      Object.entries(attrs || {}).forEach(([key, value]) => node.setAttribute(key, String(value)));
      return node;
    };
    const iconHtml = (res, cls) => '<span class="' + cls + '" aria-hidden="true">' + (ICONS[res] || "") + "</span>";
    const colorOf = (playerId) => {
      const index = view ? view.players.findIndex((player) => player.player_id === playerId) : -1;
      return COLORS[(index < 0 ? 0 : index) % COLORS.length];
    };
    const shapeOf = (playerId) => {
      const index = view ? view.players.findIndex((player) => player.player_id === playerId) : 0;
      return SHAPES[(index < 0 ? 0 : index) % SHAPES.length];
    };
    const nameOf = (playerId) => view?.players.find((player) => player.player_id === playerId)?.name || "Player";
    const resName = (res) => (RES_LABEL[res] ? RES_LABEL[res][lang()] : res);
    const can = (type) => Boolean(view?.legal_actions?.includes(type) && !inFlight);
    const myTurn = () => Boolean(view && view.active_player_id === view.you);

    function markerHtml(playerId) {
      const shape = shapeOf(playerId);
      const body = shape === "circle" ? '<circle cx="8" cy="8" r="6"/>'
        : shape === "square" ? '<rect x="2" y="2" width="12" height="12" rx="2"/>'
        : shape === "triangle" ? '<path d="M8 1.5 15 14H1z"/>'
        : '<path d="M8 1 15 8 8 15 1 8z"/>';
      return '<svg class="ct-marker" viewBox="0 0 16 16" aria-hidden="true"><g fill="' + colorOf(playerId) + '" stroke="#fff" stroke-width="1">' + body + "</g></svg>";
    }

    function shapeGlyph(playerId) {
      const shape = shapeOf(playerId);
      const attrs = { fill: "#fff" };
      if (shape === "circle") return svgEl("circle", { ...attrs, r: 0.075 });
      if (shape === "square") return svgEl("rect", { ...attrs, x: -0.07, y: -0.07, width: 0.14, height: 0.14, rx: 0.02 });
      if (shape === "triangle") return svgEl("path", { ...attrs, d: "M0 -0.085 L0.085 0.07 L-0.085 0.07 Z" });
      return svgEl("path", { ...attrs, d: "M0 -0.095 L0.095 0 L0 0.095 L-0.095 0 Z" });
    }

    const help = typeof window.obgCreateHelp === "function" ? window.obgCreateHelp(CATAN_HELP) : { open() {}, close() {} };
    const explanations = {
      status: {
        zh: "当前阶段和轮到谁行动。其他玩家行动时这里会写明他们在做什么。",
        en: "The current phase and whose turn it is. While someone else acts, this line says what they are doing."
      },
      dice: {
        zh: "本回合掷出的两颗骰子和总和。总和决定哪些地块产出资源，7 会触发强盗。",
        en: "The two dice rolled this turn and their total. The total decides which hexes produce, and a 7 triggers the robber."
      },
      prompt: {
        zh: "当前必须完成的动作提示，例如掷骰子、移动强盗、弃牌或选择资源。黄色提示条出现时，轮到你操作。",
        en: "Instructions for the action you must take now, such as rolling, moving the robber, discarding or picking resources. A yellow bar means it is your move."
      },
      board: {
        zh: "卡坦岛棋盘。每块六边形是一种地形，中央的数字是产出所需的骰子点数。圆点是概率，6 和 8 最常见。道路画在两个交点之间，村庄和城市画在交点上，海岸边的小牌子是港口。",
        en: "The island board. Each hexagon is one terrain and its centre number is the dice total needed to produce. The dots show probability, with 6 and 8 the most common. Roads run between two corners, settlements and cities sit on corners, and the small badges on the coast are ports."
      },
      review: {
        zh: "本轮或终局的结算。轮末会列出这一轮发生的事，所有人都点 Next Round 才继续。终局会列出每个人的得分来源。",
        en: "The round or final result. At the end of a round this lists what happened, and everyone must choose Next Round to continue. At the end of the game it lists where each score came from."
      },
      players: {
        zh: "所有玩家的公开信息：颜色和形状标记、名字、公开分数、手牌数量、发展卡数量、打出的骑士数和最长道路长度。分数不含隐藏的胜利点卡。",
        en: "Public information for every player: colour and shape marker, name, public points, hand size, development cards, knights played and longest road. Hidden Victory Point cards are not included in the score."
      },
      hand: {
        zh: "你的资源手牌，只有你能看到具体数量。五种资源分别是砖块、木材、羊毛、小麦和矿石。掷出 7 或打出发展卡时，点这些牌来选择要弃掉或拿取的资源。",
        en: "Your resource hand. Only you see these counts. The five resources are Brick, Lumber, Wool, Grain and Ore. When a 7 is rolled or a development card asks for resources, tap these chips to choose."
      },
      builds: {
        zh: "建造按钮。每个按钮下面是需要付的资源。点击后棋盘会高亮所有可建位置，再点位置完成建造。灰色表示现在资源不够或没有合法位置。",
        en: "Build buttons. The icons under each button are its cost. Tap a button to highlight every legal spot on the board, then tap a spot to build. A greyed button means you lack resources or a legal spot."
      },
      devs: {
        zh: "你买过的发展卡。刚买到的牌本回合不能打，只有可打的牌才是按钮。每回合最多打出一张。胜利点卡不用打，自动计分。",
        en: "The development cards you own. A card bought this turn cannot be played yet, and only playable cards are buttons. You may play one card per turn. Victory Point cards are never played, they simply score."
      },
      trade: {
        zh: "交易面板。上半部分是和银行或港口兑换，下半部分是向其他玩家提议交易。只有轮到你时才能发起交易。",
        en: "The trade panel. The top part trades with the bank or a port, and the bottom part offers a trade to other players. Only the active player may propose a trade."
      },
      log: {
        zh: "按时间倒序的活动记录，包括掷骰子、产出、建造、交易和强盗移动。与你有关的条目会加粗。",
        en: "Activity in reverse order, including rolls, production, building, trades and robber moves. Entries about you are bold."
      },
      build_road: {
        zh: "道路：1 砖块 + 1 木材。必须接在自己已有的路或建筑旁边，每个相邻地块不会有额外产出，但道路决定了下一步能在哪里建村庄。",
        en: "Road: 1 Brick + 1 Lumber. It must touch one of your own roads or buildings. Roads produce nothing by themselves, but they decide where your next settlement can go."
      },
      build_settlement: {
        zh: "村庄：1 砖块 + 1 木材 + 1 羊毛 + 1 小麦。必须建在自己道路的末端，相邻交点上不能有任何建筑。村庄每个相邻地块产出 1 张，值 1 分。",
        en: "Settlement: 1 Brick + 1 Lumber + 1 Wool + 1 Grain. It must sit at the end of your road with no building on any adjacent corner. It takes 1 resource from each adjacent hex and is worth 1 point."
      },
      build_city: {
        zh: "城市：2 小麦 + 3 矿石。把自己的村庄升级成城市，每个相邻地块产出 2 张，值 2 分。",
        en: "City: 2 Grain + 3 Ore. Upgrades one of your settlements so that it takes 2 resources from each adjacent hex and is worth 2 points."
      },
      build_dev: {
        zh: "发展卡：1 羊毛 + 1 小麦 + 1 矿石。随机摸一张，只有你能看到。牌堆里主要是骑士，另有免费道路、免费资源、垄断和 5 张胜利点。",
        en: "Development card: 1 Wool + 1 Grain + 1 Ore. Draw one at random, visible only to you. The deck is mostly Knights, plus free roads, free resources, Monopoly and 5 Victory Points."
      },
      buy_confirm: {
        zh: "确认购买这张发展卡。买下的牌要等到下一回合才能打出。",
        en: "Confirm the purchase. A card bought now cannot be played until your next turn."
      },
      buy_cancel: {
        zh: "取消购买，资源留在手里。",
        en: "Cancel the purchase and keep your resources."
      },
      end_turn: {
        zh: "结束你的回合，轮到下一位玩家。结束前先确认没有想做的建造或交易。",
        en: "End your turn and pass to the next player. Make sure you have finished building and trading first."
      },
      roll: {
        zh: "掷两颗骰子。点数等于某个地块的数字时，那块地就产出资源。",
        en: "Roll both dice. Every hex whose number matches the total produces resources."
      },
      trade_toggle: {
        zh: "打开或收起交易面板。",
        en: "Open or close the trade panel."
      },
      respond_trade: {
        zh: "有人向你提出了交易，打开交易面板查看详情并回应。",
        en: "Someone proposed a trade to you. Open the trade panel to see the details and answer."
      },
      discard_confirm: {
        zh: "按当前选择弃牌。掷出 7 时手里超过 7 张必须弃掉一半。",
        en: "Discard the selected cards. After a 7, anyone holding more than 7 cards must discard half."
      },
      skip_road: {
        zh: "放弃剩下的免费道路，回到正常回合。",
        en: "Skip the remaining free roads and return to your turn."
      },
      take_picks: {
        zh: "从银行拿走选中的资源。",
        en: "Take the selected resources from the bank."
      },
      clear_picks: {
        zh: "清空刚才的选择。",
        en: "Clear the current selection."
      },
      name_resource: {
        zh: "确认指定的资源，所有其他玩家都要把手里的这种资源交给你。",
        en: "Confirm the named resource. Every other player hands you all of theirs."
      },
      steal: {
        zh: "从这名玩家手里随机偷走 1 张资源。",
        en: "Steal 1 random resource from this player."
      },
      cancel_mode: {
        zh: "取消当前选择，回到自由行动。",
        en: "Cancel the current selection and return to free actions."
      },
      next_round: {
        zh: "确认已看过本轮结算。所有人确认后进入下一轮。",
        en: "Confirm that you have read the round summary. The next round starts after everyone confirms."
      },
      confirm_end: {
        zh: "确认已看过终局得分明细。所有人确认后才会开放 Play Again。",
        en: "Confirm that you have read the final score breakdown. Play Again opens once everyone has confirmed."
      },
      play_again: {
        zh: "用相同的玩家和设置重新开一局。",
        en: "Start a new game with the same players and settings."
      },
      score_card: {
        zh: "一名玩家的得分来源：村庄、城市、最长道路、最大骑士团和胜利点卡。最下面一行是合计。",
        en: "Where one player's points come from: settlements, cities, Longest Road, Largest Army and Victory Point cards. The total is at the end."
      },
      bank_section: {
        zh: "银行兑换：先点要给出的资源，再点想换回的资源。没有港口时四张换一张，有港口时更便宜。",
        en: "Bank trade: tap the resource you give, then the resource you want. Four cards buy one without a port, and ports make it cheaper."
      },
      bank_submit: {
        zh: "按当前选择和银行完成兑换。",
        en: "Complete the trade with the bank using the current selection."
      },
      offer_section: {
        zh: "向其他玩家提议交易：点选要给出的资源和想换回的资源，再发出提议。",
        en: "Offer a trade to the other players: tap the resources you give and the ones you want, then propose."
      },
      offer_submit: {
        zh: "发出交易提议，等待其他人回应。",
        en: "Send the trade offer and wait for the others to answer."
      },
      offer_accept: {
        zh: "接受这笔交易，等对方确认成交。",
        en: "Accept this offer and wait for the proposer to confirm."
      },
      offer_decline: {
        zh: "拒绝这笔交易。",
        en: "Decline this offer."
      },
      offer_confirm: {
        zh: "和这名玩家成交，交换双方选定的资源。",
        en: "Complete the trade with this player and swap the chosen resources."
      },
      offer_cancel: {
        zh: "撤回交易提议。",
        en: "Withdraw the trade offer."
      },
      trade_chip: {
        zh: "点一下增加数量，数量到达上限后再点会清零。",
        en: "Tap to add one, and tap again after the maximum to reset to zero."
      },
      dev_card: {
        zh: "一张发展卡。只有可打的牌才是按钮，每回合最多打出一张。",
        en: "One development card. Only playable cards are buttons, and you may play one card per turn."
      }
    };
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
      gameId: "catan",
      attribute: "data-catan-explain",
      explanations: explanations,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#catanHelpBtn", "#catanExplainBtn", "#catanHintBtn", ".obg-hint-dialog"]
    }) : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: "catan",
      button: byId("HintBtn"),
      className: "ct-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      render: (language) => {
        const advice = window.catanHintTools.build(view, { mode: mode, inFlight: inFlight }, language);
        return '<p class="ct-hint-summary">' + esc(advice.summary) + "</p>"
          + '<ol class="ct-hint-list">' + advice.items.map((item, index) =>
            "<li><h4>" + (index + 1) + ". " + esc(item.title) + "</h4><p>" + esc(item.reason) + "</p></li>").join("") + "</ol>"
          + (advice.caveat ? '<p class="ct-hint-caveat">' + esc(advice.caveat) + "</p>" : "");
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function describe(node, key, text, tip) {
      explanations[key] = typeof text === "string" ? { zh: text, en: text } : text;
      node.setAttribute("data-catan-explain", key);
      if (tip) {
        node.dataset.ctTip = key;
        node.setAttribute("title", explanations[key].en);
        node.setAttribute("tabindex", "0");
      }
      return node;
    }

    function hideTooltip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function showTooltip(node) {
      if (explain.isActive?.()) return;
      const text = explanations[node.dataset.ctTip];
      if (!text) return;
      const tooltip = byId("Tooltip");
      tooltip.textContent = text[lang()];
      tooltip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      tooltip.style.left = Math.max(10, Math.min(innerWidth - tooltip.offsetWidth - 10, rect.left)) + "px";
      tooltip.style.top = Math.max(8, Math.min(innerHeight - tooltip.offsetHeight - 10, rect.bottom + 7)) + "px";
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }

    function flash(text) {
      flashText = text;
      renderStatus();
      byId("Status").classList.add("ct-alert");
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; renderStatus(); }, 3200);
    }

    function hasSelection() {
      return Boolean(mode || armedBuy || picks.length || pickedCount() || bankGive || bankGet
        || Object.keys(offerGive).length || Object.keys(offerWant).length);
    }

    function clearSelections() {
      mode = null;
      armedBuy = false;
      discardPick = {};
      picks = [];
      bankGive = null;
      bankGet = null;
      offerGive = {};
      offerWant = {};
    }

    function send(action) {
      if (!view || inFlight) return;
      inFlight = true;
      hideTooltip();
      socket.emit("game:action", { action: action });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 5000);
    }

    function button(label, className, onClick, explainKey, disabled) {
      const node = el("button", "ct-btn " + (className || ""));
      node.type = "button";
      node.textContent = label;
      if (disabled) node.disabled = true;
      if (explainKey) node.setAttribute("data-catan-explain", explainKey);
      node.addEventListener("click", onClick);
      return node;
    }

    // ------------------------------------------------------------------ //
    // Board
    // ------------------------------------------------------------------ //

    function hexExplanation(hex) {
      const terrain = TERRAIN[hex.terrain];
      const label = terrain[lang()];
      if (!hex.number) {
        return {
          zh: "沙漠：不产出任何资源。开局时强盗停在这里。",
          en: "Desert: produces nothing. The robber starts here."
        };
      }
      const res = RES_LABEL[terrain.res];
      const robber = hex.robber
        ? t("强盗现在压在这块地上，它暂时不产出。", "The robber is here right now, so it does not produce.")
        : "";
      return {
        zh: label + "：产出" + res.zh + "。两颗骰子掷出 " + hex.number + " 时产出，36 次里有 " + PIPS[hex.number] + " 次会出现这个点数。" + robber,
        en: label + ": produces " + res.en + ". It produces when the two dice total " + hex.number + ", which happens on " + PIPS[hex.number] + " of 36 rolls. " + robber
      };
    }

    function portExplanation(port) {
      if (port.kind === "3:1") {
        return {
          zh: "3:1 港口：建在相连两个交点之一上的建筑，可以向银行用任意 3 张相同资源换 1 张任意资源。",
          en: "3:1 port: a building on either connected corner may trade any 3 identical resources for any 1 resource with the bank."
        };
      }
      const res = RES_LABEL[port.resource];
      return {
        zh: "2:1 " + res.zh + "港口：建在相连两个交点之一上的建筑，可以向银行用 2 张" + res.zh + "换 1 张任意资源。",
        en: "2:1 " + res.en + " port: a building on either connected corner may trade 2 " + res.en + " for any 1 resource with the bank."
      };
    }

    function buildingExplanation(vertex) {
      const building = vertex.building;
      const owner = nameOf(building.owner);
      const kind = building.kind === "city"
        ? t("城市：每个相邻地块产出 2 张，值 2 分。", "city: it takes 2 resources from each adjacent hex and is worth 2 points.")
        : t("村庄：每个相邻地块产出 1 张，值 1 分。", "settlement: it takes 1 resource from each adjacent hex and is worth 1 point.");
      return {
        zh: owner + " 的" + kind + "它相邻的地块是 " + vertex.hexes.map((id) => view.board.hexes.find((hex) => hex.id === id)?.terrain).filter(Boolean).map((terrain) => TERRAIN[terrain].zh).join("、") + "。",
        en: owner + "'s " + kind + " Its adjacent hexes are " + vertex.hexes.map((id) => view.board.hexes.find((hex) => hex.id === id)?.terrain).filter(Boolean).map((terrain) => TERRAIN[terrain].en).join(", ") + "."
      };
    }

    function activeVertexTargets() {
      const map = new Map();
      const targets = view?.targets || {};
      if (view?.phase === "setup_settlement") {
        (targets.setup_settlement || []).forEach((id) => map.set(id, { type: "place_setup_settlement", vertex_id: id }));
      } else if (view?.phase === "main" && mode === "settlement") {
        (targets.settlement || []).forEach((id) => map.set(id, { type: "build_settlement", vertex_id: id }));
      } else if (view?.phase === "main" && mode === "city") {
        (targets.city || []).forEach((id) => map.set(id, { type: "build_city", vertex_id: id }));
      }
      return map;
    }

    function activeEdgeTargets() {
      const map = new Map();
      const targets = view?.targets || {};
      if (view?.phase === "setup_road") {
        (targets.setup_road || []).forEach((id) => map.set(id, { type: "place_setup_road", edge_id: id }));
      } else if (view?.phase === "road_building") {
        (targets.free_road || []).forEach((id) => map.set(id, { type: "place_free_road", edge_id: id }));
      } else if (view?.phase === "main" && mode === "road") {
        (targets.road || []).forEach((id) => map.set(id, { type: "build_road", edge_id: id }));
      }
      return map;
    }

    function renderBoard() {
      const svg = byId("Board");
      svg.replaceChildren();
      if (!view?.board) return;
      const board = view.board;
      const vmap = {};
      board.vertices.forEach((vertex) => { vmap[vertex.id] = vertex; });
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      board.vertices.concat(board.ports).forEach((point) => {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
      });
      const pad = 0.62;
      svg.setAttribute("viewBox", [minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2].map((value) => value.toFixed(3)).join(" "));
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");

      const robberTargets = new Set(view.phase === "robber_move" ? (view.targets?.robber_hexes || []) : []);
      board.hexes.forEach((hex) => {
        const group = svgEl("g", { class: robberTargets.has(hex.id) ? "ct-hex ct-target" : "ct-hex", "data-ct-hex": hex.id });
        group.appendChild(svgEl("polygon", {
          points: hex.vertices.map((id) => vmap[id].x + "," + vmap[id].y).join(" "),
          fill: TERRAIN[hex.terrain].color,
          stroke: robberTargets.has(hex.id) ? "#ffcf33" : "#f3e6c4",
          "stroke-width": robberTargets.has(hex.id) ? 0.12 : 0.07,
          "stroke-linejoin": "round",
        }));
        group.insertAdjacentHTML("beforeend", '<g transform="translate(' + hex.x + " " + (hex.y - 0.3) + ')">' + TERRAIN_GLYPH[hex.terrain] + "</g>");
        if (hex.number) {
          const red = hex.number === 6 || hex.number === 8;
          const token = svgEl("g", { transform: "translate(" + hex.x + " " + (hex.y + 0.22) + ")" });
          token.appendChild(svgEl("circle", { r: 0.3, fill: "#fbf5e3", stroke: "#b8a572", "stroke-width": 0.03 }));
          const text = svgEl("text", {
            "text-anchor": "middle",
            "dominant-baseline": "central",
            "font-size": 0.34,
            "font-weight": 700,
            fill: red ? "#c0392b" : "#2b2118",
            y: -0.04,
          });
          text.textContent = String(hex.number);
          token.appendChild(text);
          const dots = PIPS[hex.number] || 0;
          const startX = -((dots - 1) * 0.09) / 2;
          for (let index = 0; index < dots; index += 1) {
            token.appendChild(svgEl("circle", { cx: startX + index * 0.09, cy: 0.18, r: 0.03, fill: red ? "#c0392b" : "#2b2118" }));
          }
          group.appendChild(token);
        }
        if (hex.robber) {
          group.insertAdjacentHTML("beforeend", '<g transform="translate(' + (hex.x + 0.44) + " " + (hex.y - 0.4) + ')">' + ROBBER_GLYPH + "</g>");
        }
        describe(group, "hex_" + hex.id, hexExplanation(hex), true);
        if (robberTargets.has(hex.id)) {
          const choose = () => send({ type: "move_robber", hex_id: hex.id });
          group.addEventListener("click", choose);
          group.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(); } });
          group.setAttribute("tabindex", "0");
        }
        svg.appendChild(group);
      });

      board.ports.forEach((port) => {
        const group = svgEl("g", { class: "ct-port" });
        [vmap[port.vertices[0]], vmap[port.vertices[1]]].forEach((vertex) => {
          group.appendChild(svgEl("line", {
            x1: vertex.x, y1: vertex.y, x2: port.x, y2: port.y,
            stroke: "#6b5a3e", "stroke-width": 0.05, "stroke-dasharray": "0.1 0.08",
          }));
        });
        const badge = svgEl("g", { transform: "translate(" + port.x + " " + port.y + ")" });
        badge.appendChild(svgEl("rect", { x: -0.47, y: -0.2, width: 0.94, height: 0.4, rx: 0.12, fill: "#fff8e1", stroke: "#6b5a3e", "stroke-width": 0.035 }));
        const text = svgEl("text", { "text-anchor": "middle", "dominant-baseline": "central", "font-size": 0.22, "font-weight": 700, fill: "#2b2118", x: port.resource ? -0.1 : 0, y: 0.01 });
        text.textContent = port.kind;
        badge.appendChild(text);
        if (port.resource) {
          badge.insertAdjacentHTML("beforeend", '<g transform="translate(0.28 -0.11) scale(0.0095)">' + ICONS[port.resource].replace('<svg viewBox="0 0 24 24">', "").replace("</svg>", "") + "</g>");
        }
        group.appendChild(badge);
        describe(group, "port_" + port.id, portExplanation(port), true);
        svg.appendChild(group);
      });

      const edgeTargets = activeEdgeTargets();
      board.edges.forEach((edge) => {
        const a = vmap[edge.a];
        const b = vmap[edge.b];
        svg.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#5b4d3c", "stroke-opacity": 0.22, "stroke-width": 0.07, "stroke-linecap": "round" }));
      });
      board.edges.forEach((edge) => {
        const a = vmap[edge.a];
        const b = vmap[edge.b];
        if (edge.owner) {
          const group = svgEl("g", { class: "ct-road" });
          group.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#fff", "stroke-width": 0.26, "stroke-linecap": "round" }));
          group.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: colorOf(edge.owner), "stroke-width": 0.18, "stroke-linecap": "round" }));
          describe(group, "road_" + edge.id, {
            zh: nameOf(edge.owner) + " 的道路。道路连接交点，决定下一个村庄能建在哪里，连续 5 段以上且最长可以拿 2 分。",
            en: "A road of " + nameOf(edge.owner) + ". Roads connect corners and decide where the next settlement can go. Five or more in a row that are the longest on the table earn 2 points."
          }, true);
          svg.appendChild(group);
        } else if (edgeTargets.has(edge.id)) {
          const group = svgEl("g", { class: "ct-target", "data-ct-edge": edge.id });
          group.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#ffcf33", "stroke-width": 0.22, "stroke-linecap": "round", "stroke-opacity": 0.9 }));
          group.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "transparent", "stroke-width": 0.44, "stroke-linecap": "round" }));
          const choose = () => send(edgeTargets.get(edge.id));
          group.addEventListener("click", choose);
          group.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(); } });
          group.setAttribute("tabindex", "0");
          svg.appendChild(group);
        }
      });

      const vertexTargets = activeVertexTargets();
      board.vertices.forEach((vertex) => {
        const building = vertex.building;
        if (building) {
          const group = svgEl("g", { transform: "translate(" + vertex.x + " " + vertex.y + ")" });
          const fill = colorOf(building.owner);
          if (building.kind === "city") {
            group.appendChild(svgEl("path", {
              d: "M-0.32 0.24V-0.02L-0.14 -0.24 0.04 -0.02V0.24ZM0.02 0.24V-0.16H0.3V0.24Z",
              fill: fill, stroke: "#fff", "stroke-width": 0.045, "stroke-linejoin": "round",
            }));
          } else {
            group.appendChild(svgEl("path", {
              d: "M-0.2 0.2V-0.02L0 -0.22 0.2 -0.02V0.2Z",
              fill: fill, stroke: "#fff", "stroke-width": 0.045, "stroke-linejoin": "round",
            }));
          }
          group.appendChild(shapeGlyph(building.owner));
          describe(group, "building_" + vertex.id, buildingExplanation(vertex), true);
          svg.appendChild(group);
        }
        if (vertexTargets.has(vertex.id)) {
          const group = svgEl("g", { class: "ct-target", "data-ct-vertex": vertex.id, transform: "translate(" + vertex.x + " " + vertex.y + ")" });
          group.appendChild(svgEl("circle", { r: 0.25, fill: "rgba(255,207,51,0.45)", stroke: "#ffcf33", "stroke-width": 0.06 }));
          group.appendChild(svgEl("circle", { r: 0.42, fill: "transparent" }));
          const choose = () => send(vertexTargets.get(vertex.id));
          group.addEventListener("click", choose);
          group.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(); } });
          group.setAttribute("tabindex", "0");
          svg.appendChild(group);
        }
      });
    }

    // ------------------------------------------------------------------ //
    // Panels
    // ------------------------------------------------------------------ //

    function statusText() {
      if (flashText) return flashText;
      const who = nameOf(view.active_player_id);
      const setup = view.setup;
      switch (view.phase) {
        case "setup_settlement":
          return t("开局 " + (setup.index + 1) + "/" + setup.total + "：" + who + " 放村庄", "Setup " + (setup.index + 1) + "/" + setup.total + ": " + who + " places a settlement");
        case "setup_road":
          return t("开局 " + (setup.index + 1) + "/" + setup.total + "：" + who + " 修路", "Setup " + (setup.index + 1) + "/" + setup.total + ": " + who + " places a road");
        case "roll":
          return t("第 " + view.round_no + " 轮 · " + who + " 的回合：掷骰子", "Round " + view.round_no + " · " + who + "'s turn: roll the dice");
        case "discard":
          return t("掷出 7 · 等待 " + Object.keys(view.pending_discards).length + " 人弃牌", "Rolled 7 · waiting for " + Object.keys(view.pending_discards).length + " player(s) to discard");
        case "robber_move":
          return t("第 " + view.round_no + " 轮 · " + who + " 移动强盗", "Round " + view.round_no + " · " + who + " moves the robber");
        case "robber_steal":
          return t("第 " + view.round_no + " 轮 · " + who + " 选择偷谁", "Round " + view.round_no + " · " + who + " chooses a victim");
        case "road_building":
          return t("第 " + view.round_no + " 轮 · " + who + " 修免费道路", "Round " + view.round_no + " · " + who + " places free roads");
        case "year_of_plenty":
          return t("第 " + view.round_no + " 轮 · " + who + " 选择 2 张资源", "Round " + view.round_no + " · " + who + " picks 2 resources");
        case "monopoly":
          return t("第 " + view.round_no + " 轮 · " + who + " 指定一种资源", "Round " + view.round_no + " · " + who + " names a resource");
        case "main":
          return t("第 " + view.round_no + " 轮 · " + who + " 的回合：建造与交易", "Round " + view.round_no + " · " + who + "'s turn: build and trade");
        case "final_review":
          return t("终局结算 · 已确认 " + view.end_ready.length + "/" + view.players.length, "Final result · confirmed " + view.end_ready.length + "/" + view.players.length);
        case "round_review":
          return t("第 " + view.round_no + " 轮结束 · 已确认 " + view.review_ready.length + "/" + view.players.length, "Round " + view.round_no + " complete · confirmed " + view.review_ready.length + "/" + view.players.length);
        case "game_over":
          return t(nameOf(view.winner_ids[0]) + " 获胜！", nameOf(view.winner_ids[0]) + " wins!");
        default:
          return "";
      }
    }

    function renderStatus() {
      const box = byId("Status");
      if (!view) return;
      box.textContent = statusText();
    }

    function dieSvg(value) {
      const wrapper = el("span", "ct-die");
      const dots = (DIE_DOTS[value] || []).map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="2.1" fill="#2b2118"/>').join("");
      wrapper.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="4" fill="#fffdf6" stroke="#b8a572" stroke-width="1.5"/>' + dots + "</svg>";
      return wrapper;
    }

    function renderDice() {
      const box = byId("Dice");
      box.replaceChildren();
      if (!view) return;
      if (!view.dice) {
        const idle = el("span", "ct-muted", t("尚未掷骰", "No roll yet"));
        box.appendChild(idle);
        return;
      }
      view.dice.values.forEach((value) => box.appendChild(dieSvg(value)));
      box.appendChild(el("span", "ct-total", String(view.dice.total)));
    }

    function pickedCount() {
      return RES.reduce((sum, res) => sum + (discardPick[res] || 0), 0);
    }

    function renderPrompt() {
      const box = byId("Prompt");
      box.replaceChildren();
      box.classList.add("hidden");
      if (!view || view.game_over || view.phase === "round_review" || view.phase === "final_review") return;
      const add = (text) => {
        const span = el("span", "ct-prompt-text", text);
        box.appendChild(span);
        box.classList.remove("hidden");
      };
      const legal = view.legal_actions || [];
      if (view.phase === "discard") {
        const need = view.pending_discards[view.you] || 0;
        if (need) {
          add(t("掷出 7：点手牌选择要弃掉的牌（" + pickedCount() + " / " + need + "）", "A 7 was rolled. Tap hand cards to discard (" + pickedCount() + " / " + need + ")."));
          const bundle = {};
          RES.forEach((res) => { if (discardPick[res]) bundle[res] = discardPick[res]; });
          box.appendChild(button("Discard " + need, "ct-primary", () => send({ type: "discard", bundle: bundle }), "discard_confirm", pickedCount() !== need || inFlight));
        } else {
          add(t("等待其他玩家弃牌。", "Waiting for other players to discard."));
        }
        return;
      }
      if (!myTurn()) {
        if (legal.includes("respond_trade")) {
          add(t("有交易提议等待你回应。", "A trade offer is waiting for your answer."));
        }
        return;
      }
      switch (view.phase) {
        case "setup_settlement":
          add(t("点一个高亮的交点放下村庄。", "Tap a highlighted corner to place your settlement."));
          break;
        case "setup_road":
          add(t("点一段高亮的边修路。", "Tap a highlighted edge to place your road."));
          break;
        case "roll":
          add(t("轮到你：先掷骰子。", "Your turn: roll the dice first."));
          box.appendChild(button("Roll Dice", "ct-primary", () => send({ type: "roll_dice" }), "roll", !can("roll_dice")));
          break;
        case "robber_move":
          add(t("点一个高亮的地块把强盗移过去。", "Tap a highlighted hex to move the robber there."));
          break;
        case "robber_steal":
          add(t("选一个人偷走 1 张资源。", "Choose who to rob for 1 resource."));
          (view.targets?.steal_targets || []).forEach((playerId) => {
            box.appendChild(button(t("偷 " + nameOf(playerId), "Rob " + nameOf(playerId)), "ct-secondary", () => send({ type: "choose_steal_target", target_player_id: playerId }), "steal", !can("choose_steal_target")));
          });
          break;
        case "road_building":
          add(t("道路建设：点高亮的边免费修路，还剩 " + (view.pending_dev?.left || 0) + " 段。", "Road Building: tap a highlighted edge. " + (view.pending_dev?.left || 0) + " left."));
          box.appendChild(button("Skip", "ct-secondary", () => send({ type: "skip_free_road" }), "skip_road", !can("skip_free_road")));
          break;
        case "year_of_plenty":
          add(t("丰收之年：点手牌位置选择 2 张资源（" + picks.length + " / 2）。", "Year of Plenty: tap hand chips to pick 2 resources (" + picks.length + " / 2)."));
          box.appendChild(button("Take 2", "ct-primary", () => send({ type: "choose_year_of_plenty", resources: picks.slice(0, 2) }), "take_picks", picks.length !== 2 || !can("choose_year_of_plenty")));
          break;
        case "monopoly":
          add(t("垄断：点手牌位置指定一种资源。", "Monopoly: tap a hand chip to name a resource."));
          box.appendChild(button("Name it", "ct-primary", () => send({ type: "choose_monopoly", resource: picks[0] }), "name_resource", picks.length !== 1 || !can("choose_monopoly")));
          break;
        case "main":
          if (mode) {
            add(mode === "road"
              ? t("点一段高亮的边修路。", "Tap a highlighted edge to build a road.")
              : mode === "settlement"
                ? t("点一个高亮的交点建村庄。", "Tap a highlighted corner to build a settlement.")
                : t("点自己的村庄把它升级成城市。", "Tap one of your settlements to upgrade it."));
            box.appendChild(button("Cancel", "ct-secondary", () => { mode = null; render(); }, "cancel_mode"));
          }
          break;
        default:
          break;
      }
    }

    function renderPlayers() {
      const box = byId("Players");
      box.replaceChildren();
      if (!view) return;
      view.players.forEach((player) => {
        const row = el("div", "ct-player" + (player.player_id === view.active_player_id ? " ct-active" : "") + (player.player_id === view.you ? " ct-mine" : ""));
        const marker = el("span", "");
        marker.innerHTML = markerHtml(player.player_id);
        row.appendChild(marker.firstChild);
        const label = player.name + (player.is_bot ? " · Bot" : "") + (player.player_id === view.you ? t("（你）", " (you)") : "");
        row.appendChild(el("div", "ct-player-name", label));
        row.appendChild(el("div", "ct-player-vp", player.vp + " VP"));
        const stats = el("div", "ct-player-stats");
        [
          t("手牌 " + player.hand_count, "Cards " + player.hand_count),
          t("发展卡 " + player.dev_card_count, "Dev " + player.dev_card_count),
          t("骑士 " + player.knights_played, "Knights " + player.knights_played),
          t("最长路 " + player.road_length, "Road " + player.road_length),
        ].forEach((text) => stats.appendChild(el("span", "", text)));
        if (player.has_longest_road) stats.appendChild(el("span", "ct-badge", t("最长道路", "Longest Road")));
        if (player.has_largest_army) stats.appendChild(el("span", "ct-badge", t("最大骑士团", "Largest Army")));
        row.appendChild(stats);
        describe(row, "player_" + player.player_id, {
          zh: player.name + "：公开分数 " + player.public_vp + " 分，手牌 " + player.hand_count + " 张，发展卡 " + player.dev_card_count + " 张，已打出 " + player.knights_played + " 张骑士，最长连续道路 " + player.road_length + " 段。胜利点卡对其他人隐藏。",
          en: player.name + ": " + player.public_vp + " public points, " + player.hand_count + " resource cards, " + player.dev_card_count + " development cards, " + player.knights_played + " knights played and a longest road of " + player.road_length + ". Victory Point cards stay hidden from everyone else."
        }, true);
        box.appendChild(row);
      });
    }

    function renderHand() {
      const box = byId("Hand");
      box.replaceChildren();
      if (!view) return;
      const discarding = view.phase === "discard" && (view.pending_discards[view.you] || 0) > 0;
      const picking = view.phase === "year_of_plenty" || view.phase === "monopoly";
      RES.forEach((res) => {
        const count = view.your_hand[res] || 0;
        const interactive = discarding || picking;
        const node = el(interactive ? "button" : "div", "ct-chip" + (count ? "" : " ct-chip-zero"));
        node.dataset.ctRes = res;
        node.dataset.ctHand = "1";
        if (interactive) node.type = "button";
        node.innerHTML = iconHtml(res, "ct-chip-icon") + '<span class="ct-chip-count">' + count + "</span>";
        const picked = discarding ? (discardPick[res] || 0) : picks.filter((item) => item === res).length;
        if (picked) node.appendChild(el("span", "ct-badge", "-" + picked));
        if (discarding) {
          node.disabled = !count;
          node.addEventListener("click", () => {
            const need = view.pending_discards[view.you];
            const current = discardPick[res] || 0;
            const total = pickedCount();
            if (current >= count || total >= need) delete discardPick[res];
            else discardPick[res] = current + 1;
            render();
          });
        } else if (picking) {
          node.classList.remove("ct-chip-zero");
          node.addEventListener("click", () => {
            if (view.phase === "monopoly") picks = picks[0] === res ? [] : [res];
            else if (picks.length === 2 && picks[1] === res) picks = picks.slice(0, 1);
            else if (picks.length < 2) picks = picks.concat(res);
            else picks = [picks[0], res];
            render();
          });
        } else {
          describe(node, "hand_" + res, {
            zh: resName(res) + "：你手里有 " + count + " 张。",
            en: resName(res) + ": you hold " + count + "."
          }, true);
        }
        box.appendChild(node);
      });
    }

    function costHtml(cost) {
      return '<span class="ct-cost">' + Object.entries(cost).map(([res, amount]) =>
        '<span class="ct-cost-item">' + iconHtml(res, "ct-cost-icon") + amount + "</span>").join("") + "</span>";
    }

    function renderBuilds() {
      const box = byId("Builds");
      box.replaceChildren();
      if (!view) return;
      const pieces = view.piece_limits || {};
      const specs = [
        ["road", "build_road", can("build_road"), t("剩 " + (view.players.find((p) => p.player_id === view.you)?.roads_left ?? pieces.road), "left " + (view.players.find((p) => p.player_id === view.you)?.roads_left ?? pieces.road))],
        ["settlement", "build_settlement", can("build_settlement"), ""],
        ["city", "build_city", can("build_city"), ""],
        ["dev_card", "build_dev", can("buy_dev_card"), ""],
      ];
      specs.forEach(([kind, key, enabled, note]) => {
        const node = el("button", "ct-build" + (mode === kind ? " ct-selected" : ""));
        node.type = "button";
        node.disabled = !enabled;
        node.setAttribute("data-catan-explain", key);
        node.dataset.ctBuild = kind;
        const title = el("span", "ct-build-title");
        title.textContent = BUILD_LABEL[kind][lang()] + (note ? " · " + note : "");
        node.appendChild(title);
        node.insertAdjacentHTML("beforeend", costHtml(view.costs[kind]));
        node.addEventListener("click", () => {
          if (!enabled) return;
          armedBuy = false;
          if (kind === "dev_card") {
            armedBuy = true;
          } else {
            mode = mode === kind ? null : kind;
          }
          render();
        });
        box.appendChild(node);
      });
      if (armedBuy) {
        const mask = el("div", "ct-buy-mask");
        mask.appendChild(el("span", "", t("买一张发展卡？", "Buy a development card?")));
        const actions = el("span", "ct-turn");
        actions.appendChild(button("Buy", "ct-primary", () => { armedBuy = false; send({ type: "buy_dev_card" }); }, "buy_confirm", !can("buy_dev_card")));
        actions.appendChild(button("Cancel", "ct-secondary", () => { armedBuy = false; render(); }, "buy_cancel"));
        mask.appendChild(actions);
        box.appendChild(mask);
      }
    }

    function renderDevs() {
      const box = byId("Devs");
      box.replaceChildren();
      if (!view) return;
      const cards = view.your_dev_cards || [];
      if (!cards.length) {
        box.appendChild(el("span", "ct-empty", t("还没有发展卡。", "No development cards yet.")));
        return;
      }
      cards.forEach((card) => {
        const playable = card.playable && can("play_dev_card");
        const node = el(playable ? "button" : "div", "ct-dev");
        if (playable) node.type = "button";
        const label = DEV_LABEL[card.kind] ? DEV_LABEL[card.kind][lang()] : card.kind;
        node.textContent = label;
        node.dataset.ctDev = card.kind;
        const tag = card.kind === "victory_point" ? "+1 VP" : card.played ? t("已用", "used") : card.bought_turn >= view.turn_no ? t("新", "new") : "";
        if (tag) node.appendChild(el("span", "ct-dev-tag", tag));
        if (playable) {
          node.addEventListener("click", () => send({ type: "play_dev_card", kind: card.kind }));
        }
        describe(node, "dev_" + card.id, {
          zh: label + "发展卡。" + (card.kind === "victory_point" ? "自动计 1 分，不用打出。" : playable ? "现在可以打出。" : "现在不能打：每回合只能打一张，刚买到的牌要等下一回合。"),
          en: label + " development card. " + (card.kind === "victory_point" ? "It scores 1 point automatically and is never played." : playable ? "It can be played now." : "It cannot be played now: one card per turn, and cards bought this turn wait until next turn.")
        }, !playable);
        box.appendChild(node);
      });
    }

    function renderTurn() {
      const box = byId("Turn");
      box.replaceChildren();
      if (!view || view.game_over || view.phase === "final_review") return;
      const legal = view.legal_actions || [];
      if (legal.includes("end_turn")) {
        box.appendChild(button("End Turn", "ct-primary ct-grow", () => { mode = null; send({ type: "end_turn" }); }, "end_turn", !can("end_turn")));
      }
      if (view.phase === "main" && myTurn()) {
        box.appendChild(button(tradeOpen ? t("收起交易", "Hide trade") : t("交易", "Trade"), "ct-secondary", () => { tradeOpen = !tradeOpen; render(); }, "trade_toggle"));
      } else if (legal.includes("respond_trade")) {
        box.appendChild(button(t("查看交易", "View trade"), "ct-primary", () => { tradeOpen = true; render(); }, "respond_trade"));
      }
    }

    function bundleLine(bundle) {
      const parts = RES.filter((res) => bundle[res]).map((res) => bundle[res] + " " + resName(res));
      return parts.length ? parts.join(" + ") : t("无", "none");
    }

    function tradeChip(res, count, max, onClick, disabled, slot, picked) {
      const node = el("button", "ct-chip" + (picked ? " ct-picked" : "") + (max ? "" : " ct-chip-zero"));
      node.type = "button";
      node.disabled = disabled;
      node.dataset.ctRes = res;
      node.dataset.ctTrade = slot;
      node.innerHTML = iconHtml(res, "ct-chip-icon") + '<span class="ct-chip-count">' + count + "</span>";
      node.setAttribute("data-catan-explain", "trade_chip");
      node.addEventListener("click", onClick);
      return node;
    }

    function renderTrade() {
      const box = byId("Trade");
      const visible = Boolean(view && tradeOpen && !view.game_over && view.phase !== "final_review");
      box.classList.toggle("hidden", !visible);
      box.replaceChildren();
      if (!visible) return;
      const legal = view.legal_actions || [];
      const offer = view.trade?.offer || null;
      const hand = view.your_hand || {};

      if (legal.includes("bank_trade") || (myTurn() && view.phase === "main")) {
        const section = el("div", "ct-trade-row");
        const heading = el("h4", "", t("银行 / 港口兑换", "Bank / port trade"));
        describe(heading, "bank_section", explanations.bank_section);
        section.appendChild(heading);
        box.appendChild(section);
        const rates = view.your_rates || {};
        box.appendChild(el("div", "ct-trade-label", t("给出（汇率见数字）", "You give (rate shown)")));
        const giveRow = el("div", "ct-trade-row");
        RES.forEach((res) => {
          const rate = rates[res] || 4;
          giveRow.appendChild(tradeChip(res, rate, hand[res] || 0, () => { bankGive = bankGive === res ? null : res; if (bankGet === bankGive) bankGet = null; render(); }, (hand[res] || 0) < rate, "bank-give", bankGive === res));
        });
        box.appendChild(giveRow);
        box.appendChild(el("div", "ct-trade-label", t("换回", "You get")));
        const getRow = el("div", "ct-trade-row");
        RES.forEach((res) => {
          getRow.appendChild(tradeChip(res, 1, view.bank[res] || 0, () => { bankGet = bankGet === res ? null : res; render(); }, (view.bank[res] || 0) < 1 || res === bankGive, "bank-get", bankGet === res));
        });
        box.appendChild(getRow);
        box.appendChild(button("Trade with bank", "ct-primary", () => {
          const action = { type: "bank_trade", give_resource: bankGive, get_resource: bankGet };
          bankGive = null;
          bankGet = null;
          send(action);
        }, "bank_submit", !bankGive || !bankGet || !can("bank_trade")));
      }

      const offerHeading = el("h4", "", t("玩家交易", "Player trade"));
      describe(offerHeading, "offer_section", explanations.offer_section);
      box.appendChild(offerHeading);
      if (offer) {
        const card = el("div", "ct-offer");
        card.appendChild(el("div", "ct-offer-line", nameOf(offer.from) + t(" 给出 ", " offers ") + bundleLine(offer.give) + t("，想要 ", " for ") + bundleLine(offer.want)));
        const responses = view.trade?.responses || {};
        view.players.filter((player) => player.player_id !== offer.from).forEach((player) => {
          const status = responses[player.player_id];
          card.appendChild(el("div", "ct-offer-line", player.name + ": " + (status === "accept" ? t("接受", "accepted") : status === "decline" ? t("拒绝", "declined") : t("等待回应", "waiting"))));
        });
        const actions = el("div", "ct-offer-actions");
        if (offer.from === view.you) {
          Object.entries(responses).filter(([, value]) => value === "accept").forEach(([playerId]) => {
            actions.appendChild(button(t("和 " + nameOf(playerId) + " 成交", "Trade with " + nameOf(playerId)), "ct-primary", () => send({ type: "confirm_trade", target_player_id: playerId }), "offer_confirm", !can("confirm_trade")));
          });
          actions.appendChild(button("Withdraw", "ct-danger", () => send({ type: "cancel_trade" }), "offer_cancel", !can("cancel_trade")));
        } else if (legal.includes("respond_trade")) {
          const affordable = Object.entries(offer.want).every(([res, amount]) => (hand[res] || 0) >= amount);
          actions.appendChild(button("Accept", "ct-primary", () => send({ type: "respond_trade", response: "accept" }), "offer_accept", !affordable || !can("respond_trade")));
          actions.appendChild(button("Decline", "ct-secondary", () => send({ type: "respond_trade", response: "decline" }), "offer_decline", !can("respond_trade")));
        }
        card.appendChild(actions);
        box.appendChild(card);
      } else if (legal.includes("propose_trade")) {
        box.appendChild(el("div", "ct-trade-label", t("你给出", "You give")));
        const giveRow = el("div", "ct-trade-row");
        RES.forEach((res) => {
          const max = hand[res] || 0;
          const count = offerGive[res] || 0;
          giveRow.appendChild(tradeChip(res, count, max, () => {
            const next = count >= max ? 0 : count + 1;
            if (next) { offerGive[res] = next; delete offerWant[res]; } else delete offerGive[res];
            render();
          }, !max, "offer-give", count > 0));
        });
        box.appendChild(giveRow);
        box.appendChild(el("div", "ct-trade-label", t("你想换回", "You want")));
        const wantRow = el("div", "ct-trade-row");
        RES.forEach((res) => {
          const count = offerWant[res] || 0;
          wantRow.appendChild(tradeChip(res, count, 9, () => {
            const next = count >= 9 ? 0 : count + 1;
            if (next) { offerWant[res] = next; delete offerGive[res]; } else delete offerWant[res];
            render();
          }, false, "offer-want", count > 0));
        });
        box.appendChild(wantRow);
        const ready = Object.keys(offerGive).length > 0 && Object.keys(offerWant).length > 0;
        box.appendChild(button("Propose trade", "ct-primary", () => {
          const action = { type: "propose_trade", give_bundle: { ...offerGive }, want_bundle: { ...offerWant } };
          offerGive = {};
          offerWant = {};
          send(action);
        }, "offer_submit", !ready || !can("propose_trade")));
      } else {
        box.appendChild(el("div", "ct-empty", t("现在不能发起交易。", "You cannot propose a trade right now.")));
      }
    }

    function renderReview() {
      const box = byId("Review");
      box.replaceChildren();
      const show = Boolean(view && (view.phase === "round_review" || view.phase === "final_review" || view.game_over));
      box.classList.toggle("hidden", !show);
      if (!show) return;
      const legal = view.legal_actions || [];
      if (view.game_over || view.phase === "final_review") {
        const winner = nameOf(view.winner_ids[0]);
        box.appendChild(el("h3", "", t(winner + " 获胜！", winner + " wins!")));
        const scores = view.final_scores || {};
        view.players.forEach((player) => {
          const score = scores[player.player_id] || {};
          const card = el("div", "ct-score" + (view.winner_ids.includes(player.player_id) ? " ct-winner" : ""));
          const head = el("div", "ct-score-head");
          const left = el("div", "ct-score-name");
          left.innerHTML = markerHtml(player.player_id);
          left.appendChild(el("span", "", player.name));
          head.appendChild(left);
          head.appendChild(el("div", "ct-score-total", (score.total ?? player.vp) + " VP"));
          card.appendChild(head);
          const parts = el("div", "ct-score-parts");
          [
            t("村庄 " + (score.settlements || 0) + " → " + (score.settlements || 0) + " 分", "Settlements " + (score.settlements || 0) + " → " + (score.settlements || 0)),
            t("城市 " + (score.cities || 0) + " → " + (score.cities || 0) * 2 + " 分", "Cities " + (score.cities || 0) + " → " + (score.cities || 0) * 2),
            t("胜利点卡 " + (score.vp_cards || 0), "VP cards " + (score.vp_cards || 0)),
            t("最长道路 " + (score.longest_road ? "+2（" + (score.road_length || 0) + " 段）" : "0"), "Longest Road " + (score.longest_road ? "+2 (" + (score.road_length || 0) + ")" : "0")),
            t("最大骑士团 " + (score.largest_army ? "+2（" + (score.knights || 0) + " 骑士）" : "0"), "Largest Army " + (score.largest_army ? "+2 (" + (score.knights || 0) + " knights)" : "0")),
          ].forEach((text) => parts.appendChild(el("span", "", text)));
          card.appendChild(parts);
          describe(card, "score_" + player.player_id, explanations.score_card);
          box.appendChild(card);
        });
        const actions = el("div", "ct-review-actions");
        if (legal.includes("confirm_end")) {
          actions.appendChild(button("Confirm result", "ct-primary", () => send({ type: "confirm_end" }), "confirm_end", !can("confirm_end")));
        }
        if (legal.includes("play_again")) {
          actions.appendChild(button("Play Again", "ct-primary", () => send({ type: "play_again" }), "play_again", !can("play_again")));
        }
        actions.appendChild(el("span", "ct-muted", t("已确认 " + view.end_ready.length + " / " + view.players.length, view.end_ready.length + " / " + view.players.length + " confirmed")));
        box.appendChild(actions);
        return;
      }
      box.appendChild(el("h3", "", t("第 " + view.round_no + " 轮结束", "Round " + view.round_no + " complete")));
      const list = el("ul");
      (view.last_round_summary || []).slice().reverse().forEach((entry) => {
        list.appendChild(el("li", entry.player_id === view.you ? "ct-log-mine" : "", entry[lang()] || entry.en));
      });
      box.appendChild(list);
      const actions = el("div", "ct-review-actions");
      if (legal.includes("confirm_review")) {
        actions.appendChild(button("Next Round", "ct-primary", () => send({ type: "confirm_review" }), "next_round", !can("confirm_review")));
      }
      actions.appendChild(el("span", "ct-muted", t("已确认 " + view.review_ready.length + " / " + view.players.length, view.review_ready.length + " / " + view.players.length + " confirmed")));
      box.appendChild(actions);
    }

    function renderLog() {
      const list = byId("Log");
      list.replaceChildren();
      if (!view) return;
      (view.activity || []).slice().reverse().forEach((entry) => {
        list.appendChild(el("li", entry.player_id === view.you ? "ct-log-mine" : "", entry[lang()] || entry.en));
      });
    }

    function needsAction() {
      return Boolean(view && !view.game_over && view.legal_actions?.length);
    }

    function render() {
      if (!view) return;
      renderStatus();
      renderDice();
      renderPrompt();
      renderBoard();
      renderPlayers();
      renderHand();
      renderBuilds();
      renderDevs();
      renderTurn();
      renderTrade();
      renderReview();
      renderLog();
      document.body.classList.toggle("ct-needs-action", needsAction());
      hintWidget.refresh();
      explain.refresh?.();
    }

    function renderState(data) {
      if (data?.game_type !== "catan" || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      if (activeRoom !== data.room_id || (view && view.you !== data.view.you)) hintWidget.close();
      const previous = view;
      const changed = activeRoom !== data.room_id || !previous || previous.revision !== data.view.revision || previous.you !== data.view.you;
      activeRoom = data.room_id;
      view = data.view;
      inFlight = false;
      flashText = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      if (changed) {
        clearSelections();
        // Keep my own trade panel open while an offer is live; close it only
        // when the turn or phase moves on, and pop it open for rival offers.
        const turnChanged = !previous || previous.phase !== view.phase || previous.active_player_id !== view.active_player_id;
        if (turnChanged) tradeOpen = false;
        if (view.trade?.offer && view.trade.offer.from !== view.you) tradeOpen = true;
      }
      render();
    }

    function reset() {
      hintWidget.close();
      view = null;
      activeRoom = null;
      inFlight = false;
      tradeOpen = false;
      flashText = null;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      clearSelections();
      hideTooltip();
      help.close();
      explain.exit();
      document.body.classList.remove("ct-needs-action");
      ["Board", "Players", "Hand", "Builds", "Devs", "Turn", "Trade", "Review", "Log", "Prompt", "Dice"].forEach((suffix) => byId(suffix).replaceChildren());
      byId("Status").textContent = "";
    }

    function syncRoom(room) {
      if (!room || room.game_type !== "catan" || room.status === "lobby" || (activeRoom && activeRoom !== room.room_id)) reset();
    }

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTooltip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); hideTooltip(); explain.toggle(); });

    panel.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === "touch" };
      suppressClick = false;
    });
    document.addEventListener("pointermove", (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (gesture?.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved) {
        const node = event.target.closest?.("[data-ct-tip]");
        if (node && panel.contains(node)) showTooltip(node);
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!event.target.closest("button, details, [data-ct-tip], .ct-target, .ct-offer") && hasSelection()) {
        // Tapping empty space is the only way to drop a selection.
        clearSelections();
        render();
      }
    }, true);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest?.("[data-ct-tip]");
      if (node) showTooltip(node);
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest?.("[data-ct-tip]");
      if (node) showTooltip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen()) return;
      hideTooltip();
      if (hasSelection()) {
        clearSelections();
        render();
      }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTooltip, true);

    socket.on("room:state", syncRoom);
    socket.on("system:error", (payload) => {
      if (!inFlight) return;
      inFlight = false;
      clearTimeout(requestTimer);
      flash(payload?.message || t("操作失败，请重试。", "That action failed. Try again."));
      render();
    });

    window.renderCatanGameState = renderState;
    window.showCatanHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) reset();
    };
    window.catanDebug = {
      snapshot: () => ({
        revision: view?.revision ?? 0,
        phase: view?.phase || null,
        round: view?.round_no || 0,
        turn: view?.turn_no || 0,
        active: view?.active_player_id || null,
        you: view?.you || null,
        legal: view?.legal_actions || [],
        mode: mode,
        tradeOpen: tradeOpen,
        hand: view?.your_hand || {},
        targets: view?.targets || {},
        dice: view?.dice || null,
        players: (view?.players || []).map((player) => ({ id: player.player_id, name: player.name, vp: player.vp, cards: player.hand_count, isBot: player.is_bot })),
        reviewReady: view?.review_ready || [],
        endReady: view?.end_ready || [],
        gameOver: Boolean(view?.game_over),
        winner: view?.winner_ids || [],
      }),
      view: () => view,
    };

    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== "lobby") renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
