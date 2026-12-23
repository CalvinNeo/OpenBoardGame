(() => {
  "use strict";

  const GAME_ID = "tofu_shifu";
  const HATS = ["chef", "waiter", "cashier", "master"];
  const DISHES = ["soymilk", "silken", "tofu", "dried"];
  const SPACE_ORDER = ["upgrade", "produce", "seat", "serve", "checkout", "hire", "set_objective", "copy", "rest"];
  const SEAT_COLORS = ["#c2410c", "#1d4ed8", "#15803d", "#7e22ce"];

  const DISH_INFO = {
    soymilk: { zh: "豆浆", en: "Soymilk", icon: "🥛", price: 1 },
    silken: { zh: "豆花", en: "Silken tofu", icon: "🍮", price: 2 },
    tofu: { zh: "豆腐", en: "Tofu", icon: "", price: 3 },
    dried: { zh: "豆干", en: "Dried tofu", icon: "🍘", price: 4 }
  };
  const HAT_INFO = {
    chef: { zh: "厨师帽", en: "Chef hat", icon: "🍳" },
    waiter: { zh: "跑堂帽", en: "Waiter hat", icon: "🍽️" },
    cashier: { zh: "账房帽", en: "Cashier hat", icon: "💰" },
    master: { zh: "大师帽", en: "Master hat", icon: "🎓" },
    apprentice: { zh: "学徒帽", en: "Apprentice hat", icon: "🎩" }
  };
  const SPACE_INFO = {
    upgrade: { zh: "铁锅 · 升级", en: "Iron Wok · Upgrade", icon: "🍲" },
    produce: { zh: "石磨 · 生产", en: "Stone Mill · Produce", icon: "⚙️" },
    seat: { zh: "碗筷 · 接客", en: "Chopsticks · Seat", icon: "👥" },
    serve: { zh: "扁担 · 上菜", en: "Carrying Pole · Serve", icon: "🍜" },
    checkout: { zh: "算盘 · 结账", en: "Abacus · Checkout", icon: "📜" },
    hire: { zh: "告示 · 招聘", en: "Hiring Fair · Hire", icon: "🙋" },
    set_objective: { zh: "牌匾 · 立目标", en: "Plaque · Set Objective", icon: "📋" },
    copy: { zh: "蒲扇 · 复制", en: "Leaf Fan · Copy", icon: "🍃" },
    rest: { zh: "凉茶 · 休息", en: "Herbal Tea · Rest", icon: "🍵" }
  };

  const panel = document.getElementById("tofuShifuPanel");
  const header = document.getElementById("tofuShifuHeaderActions");
  if (!panel) return;
  const byId = (suffix) => document.getElementById("tofuShifu" + suffix);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const say = (zh, en) => (lang() === "en" ? en : zh);
  const connected = () => typeof socket !== "undefined" && Boolean(socket && socket.connected);
  const dishName = (dish) => (DISH_INFO[dish] ? say(DISH_INFO[dish].zh, DISH_INFO[dish].en) : dish);
  const hatName = (hat) => (HAT_INFO[hat] ? say(HAT_INFO[hat].zh, HAT_INFO[hat].en) : hat);
  const spaceName = (space) => (SPACE_INFO[space] ? say(SPACE_INFO[space].zh, SPACE_INFO[space].en) : space);
  const tip = (node, text) => { if (text) node.dataset.tsTip = text; return node; };
  const explain = (node, key) => { node.dataset.tofuShifuExplain = key; return node; };

  /* ------------------------------------------------------------------ *
   * Explain map
   * ------------------------------------------------------------------ */
  const TOFU_SHIFU_EXPLAIN = {
    status: {
      zh: "状态：现在轮到谁，或者本局是否结束。轮到你时，收起的房间控制会显示红边。",
      en: "Status: whose turn it is, or whether the game is over. The collapsed room controls show a red edge on your turn."
    },
    round: {
      zh: "轮数与终局目标：显示当前轮数和触发游戏结束所需的目标牌数量。有人达到这个数量后，所有人补齐相同数量的回合，本局就结束。",
      en: "Round and target: the current round and how many Objectives end the game. Once someone reaches that number, everyone finishes the same number of turns and the game ends."
    },
    prompt: {
      zh: "操作提示：告诉你现在可以做什么。每一步完成后都会更新。",
      en: "Prompt: what you can do right now. It updates after every step."
    },
    tabs: {
      zh: "页签：手机版把内容分成城镇地图、你的店铺和其他玩家三页，方便在窄屏上查看。",
      en: "Tabs: on phones the board is split into Town map, Your shop and Other players so everything fits a narrow screen."
    },
    board: {
      zh: "城镇地图：九个行动格、市场和城镇目标都在这里。轮到你移动师傅时，可进入的行动格会高亮。",
      en: "Town map: the nine action spaces, the market and the Town Objectives. Legal spaces for your Shifu are highlighted on your turn."
    },
    bag: {
      zh: "顾客袋：袋里剩下的顾客板块数量。接客时从这里盲抽，放不下的板块会退回袋中。",
      en: "Customer bag: tiles left in the bag. The Seat action draws blind from here, and any tile you cannot seat goes back."
    },
    deck: {
      zh: "生产牌堆：还没翻开的牌数。招聘和休息买牌都会从这里补进市场。",
      en: "Production deck: cards not yet revealed. Hire and Rest refill the market from here."
    },
    market: {
      zh: "市场：五张面朝上的生产牌，价格从左到右是 5、4、3、2、1 枚铜钱。买走或招走一张后，右边的牌会向左补位，新牌补到最左边。",
      en: "Market: five face-up Production cards costing 5, 4, 3, 2 and 1 coin from left to right. When a card leaves, the row shifts and a new card fills the leftmost slot."
    },
    market_slot: {
      zh: "市场牌：休息时可以按标价买下，招聘时可以免费拿走一张。每张牌都能当帽子付费用、当升级安装，或立成招牌目标。",
      en: "Market card: buy it for its price during Rest, or take one for free with Hire. Every card can pay a hat cost, be installed as an upgrade, or become a Restaurant Objective."
    },
    town: {
      zh: "城镇目标：所有玩家共享的面朝上目标。满足条件时可以在自己的回合完成，每回合最多完成一张，完成后得到牌上的奖励。",
      en: "Town Objectives: shared face-up goals. Complete one during your turn when you meet it, at most one per turn, to score it and gain its bonus."
    },
    town_objective: {
      zh: "城镇目标牌：上半部分是完成条件（拥有指定升级，或支付铜钱），下半部分是完成后的持续奖励。绿色描边表示你现在可以完成它。",
      en: "Town Objective card: the top shows the requirement (own specific upgrades or pay coins) and the bottom shows the ongoing bonus. A green edge means you can complete it now."
    },
    town_stack: {
      zh: "铜钱目标叠：四张只需付铜钱的城镇目标，按 16、18、20、22 从上到下叠放。每当一张面朝上的城镇目标被完成后，叠顶那张会补进空位。",
      en: "Coin stack: four coin-only Town Objectives worth 16, 18, 20 and 22 coins. Each time a face-up Town Objective is completed, the top card of this stack takes its place."
    },
    shop: {
      zh: "你的店铺：豆品旗、帽子旗、灯笼、餐桌、目标牌都在这里。上菜、结账和安排顾客入座也在这块操作。",
      en: "Your shop: dish flags, hat flags, lanterns, tables and Objective cards. Serving, checkout and seating customers all happen here."
    },
    hand: {
      zh: "你的手牌：只有你看得到牌面。每张生产牌左上角是它能当的帽子，右上是升级费用和效果，底部是立成招牌目标后需要的菜品。",
      en: "Your hand: only you see the faces. Each Production card shows the hat it can pay with at the top left, its upgrade cost and effect at the top right, and its Objective requirement at the bottom."
    },
    card: {
      zh: "生产牌一卡三用。左上角的帽子表示弃掉这张牌可以付哪种帽子费用。右上角是升级费用（帽子、铜钱或豆品）以及装进店铺后的效果。底部是把它立成招牌目标后，一桌需要上过的菜品。",
      en: "A Production card has three uses. The hat at the top left is what it can pay when discarded. The top right shows the upgrade cost (hats, coins or dishes) and what it adds to your shop. The bottom lists the dishes a table must be served to complete it as a Restaurant Objective."
    },
    rest_zone: {
      zh: "休息区：付帽子费用弃掉的牌、招聘和买来的牌都先放在这里。下次休息时全部拿回手牌，超过 6 张的部分要弃回休息区。",
      en: "Rest zone: cards discarded to pay hats, hired or bought wait here. Your next Rest returns them all to your hand, and anything over 6 cards goes back to the Rest zone."
    },
    players: {
      zh: "其他玩家：显示每位对手的铜钱、标记数量、店铺规模、师傅所在行动格和已完成的目标数。",
      en: "Other players: each rival's coins, tokens, shop size, Shifu position and completed Objective count."
    },
    log: {
      zh: "行动记录：按时间顺序列出本局的公开行动，和你有关的条目会加粗。",
      en: "Move log: the public actions of this game in order. Entries that involve you are highlighted."
    },
    tray: {
      zh: "行动面板：当前步骤需要的选择和确认都在这里。点“看主板”可以把它收起，方便查看地图和店铺。",
      en: "Action tray: every choice and confirmation for the current step appears here. Use Peek board to collapse it while you inspect the map or your shop."
    },
    final: {
      zh: "终局结算：每位玩家完成的目标牌数量、铜钱和剩余标记。所有真人确认后才能再开一局。",
      en: "Final scoring: each player's completed Objectives, coins and leftover tokens. Play Again unlocks once every human has confirmed."
    },
    space_upgrade: {
      zh: "铁锅(🍲) · 升级：从手牌打出一张生产牌，支付牌上的升级费用，放进对应的升级区。青色旗增加豆品产量，棕色旗增加帽子，深蓝旗解锁一张新餐桌。",
      en: "Iron Wok (🍲) · Upgrade: play a Production card from your hand and pay its upgrade cost. A cyan flag adds dish production, a brown flag adds a hat, and a deep blue flag unlocks another table."
    },
    space_produce: {
      zh: "石磨(⚙️) · 生产：把店铺里每个空的豆品旗补上一枚对应的豆品标记。已经有标记的旗不会重复生产。",
      en: "Stone Mill (⚙️) · Produce: refill every empty dish flag in your shop with one token of its dish. Flags that still hold a token produce nothing extra."
    },
    space_seat: {
      zh: "碗筷(👥) · 接客：从袋中抽 2 个顾客板块放进已解锁餐桌的空座位。每多付 1 顶跑堂帽(🍽️)多抽 2 个，最多多付 3 顶。放不下的板块退回袋中。",
      en: "Chopsticks (👥) · Seat: draw 2 customer tiles from the bag and place them on free seats of unlocked tables. Each extra Waiter hat (🍽️) draws 2 more, up to 3 extra hats. Unplaced tiles go back to the bag."
    },
    space_serve: {
      zh: "扁担(🍜) · 上菜：把豆品标记卖给在座的顾客，每位顾客每种想吃的菜品只收一份。按豆品价格立刻收铜钱。另外可以多卖 1 枚任意豆品给市场。",
      en: "Carrying Pole (🍜) · Serve: sell dish tokens to seated customers, one of each dish they order. You earn coins right away at dish prices, and you may sell 1 extra dish of any kind to the market."
    },
    space_checkout: {
      zh: "算盘(📜) · 结账：清理任意数量的餐桌，顾客板块退回袋中，桌上的豆品标记退回供应堆。带铜钱符号的顾客离开时各给 1 枚小费。清理某桌时如果上过的菜品满足一张招牌目标，就完成它。",
      en: "Abacus (📜) · Checkout: clear any number of tables, returning customers to the bag and served dishes to the supply. Each customer with a coin symbol tips 1 coin on leaving. If a cleared table was served the dishes a Restaurant Objective needs, complete that Objective."
    },
    space_hire: {
      zh: "告示(🙋) · 招聘：从市场免费拿走一张生产牌，放进休息区。招聘不花铜钱，但进入这个行动格要付帽子费用。",
      en: "Hiring Fair (🙋) · Hire: take one Production card from the market for free into your Rest zone. The card is free, but entering this space still costs hats."
    },
    space_set_objective: {
      zh: "牌匾(📋) · 立目标：从手牌打出一张生产牌，正面朝上放进招牌目标区。之后在算盘结账时，上过对应菜品的那一桌可以完成它。",
      en: "Plaque (📋) · Set Objective: play a Production card from your hand face up as a Restaurant Objective. During Checkout, a table served its required dishes completes it."
    },
    space_copy: {
      zh: "蒲扇(🍃) · 复制：执行一个已经有其他玩家师傅占据的行动格，不用再付那个格的帽子费用，但行动本身要付的费用照付。这里只能容纳一位师傅。",
      en: "Leaf Fan (🍃) · Copy: resolve an action space already occupied by another player's Shifu without paying that space's hat cost. Costs inside the copied action still apply. Only one Shifu fits here."
    },
    space_rest: {
      zh: "凉茶(🍵) · 休息：按顺序做三件事。帽子标记补满，按标价购买任意数量的市场牌，休息区的牌全部回到手牌并弃到 6 张以内。这个行动格在自己的店铺版图上，只有你自己的师傅能来，而且免费。",
      en: "Herbal Tea (🍵) · Rest: do three things in order. Refill hat tokens, buy any number of market cards at their prices, then return all Rest zone cards to your hand and discard down to 6. This space sits on your own shop board, is free, and only your Shifu can use it."
    },
    dish_flag: {
      zh: "豆品旗：每个旗代表一份产量。石磨生产时，空着的旗会补上一枚对应豆品标记。标记用来上菜、卖钱，或支付某些升级费用。",
      en: "Dish flag: each flag is one production slot. Produce refills an empty flag with one token of its dish. Tokens are spent to serve customers, sell to the market, or pay some upgrade costs."
    },
    hat_flag: {
      zh: "帽子旗：每个旗代表一顶可以在休息时补满的帽子。深色表示旗上还有没花掉的帽子标记。",
      en: "Hat flag: each flag is one hat that Rest can refill. A filled slot means an unspent hat token is still there."
    },
    table: {
      zh: "餐桌：每桌两个座位。开局只有第一桌可用，每装一个灯笼(🏮)多解锁一桌，最多四桌。结账时每桌最多完成一张招牌目标。",
      en: "Table: two seats per table. Only the first table starts unlocked, and each Lantern (🏮) upgrade opens another, up to four. At Checkout each table can complete at most one Restaurant Objective."
    },
    customer: {
      zh: "顾客：板块上的小图标是这位顾客想吃的菜品，打勾表示已经上过。带铜钱符号的顾客结账离开时给 1 枚小费。顾客入座后不能换位，只能在结账时离开。",
      en: "Customer: the small icons are the dishes this customer orders, and a tick marks what has been served. A customer with a coin symbol tips 1 coin when they leave at Checkout. Seated customers cannot be moved and only leave at Checkout."
    },
    player_objective: {
      zh: "个人目标：每位玩家开局都有同样的四张，条件写在牌上（拥有指定升级，或支付铜钱）。满足后在自己的回合随时可以完成，不占行动。",
      en: "Player Objective: everyone starts with the same four. The requirement is printed on the card (own specific upgrades, or pay coins). Complete it any time during your turn without spending your action."
    },
    restaurant_objective: {
      zh: "招牌目标：用牌匾行动立下的生产牌。结账清理餐桌时，如果那一桌上过的菜品包含牌上要求的全部种类，就完成它。",
      en: "Restaurant Objective: a Production card set with the Plaque action. When Checkout clears a table that was served every dish listed on the card, it is completed."
    },
    pay: {
      zh: "支付帽子：点选帽子标记或手牌来凑齐费用。大师帽(🎓)可以当任何帽子用，厨师帽(🍳)、跑堂帽(🍽️)、账房帽(💰)只能付自己或学徒帽(🎩)的费用。用掉的标记回到供应堆，用掉的牌进入休息区。",
      en: "Pay hats: tap hat tokens or hand cards to cover the cost. A Master hat (🎓) pays any hat, while Chef (🍳), Waiter (🍽️) and Cashier (💰) hats pay only their own type or an Apprentice (🎩) cost. Spent tokens return to the supply and spent cards go to your Rest zone."
    },
    confirm: {
      zh: "确认：执行当前选择。",
      en: "Confirm: carry out the current choice."
    },
    cancel: {
      zh: "取消：放弃这次选择，重新挑。",
      en: "Cancel: drop this choice and pick again."
    },
    end_turn: {
      zh: "结束回合：把行动权交给下一位玩家。结束前别忘了完成已经满足条件的目标牌。",
      en: "End turn: pass play to the next player. Before you do, complete any Objective cards you have already met."
    }
  };

  /* ------------------------------------------------------------------ *
   * Help content (pure data)
   * ------------------------------------------------------------------ */
  const ACTIONS_ZH = "<table class='ts-help-table'><thead><tr><th>行动格</th><th>费用</th><th>效果</th></tr></thead><tbody>"
    + "<tr><td>铁锅(🍲) 升级</td><td>厨师帽(🍳)</td><td>打出一张生产牌并支付牌上的升级费用，放进豆品区、帽子区或灯笼区。</td></tr>"
    + "<tr><td>石磨(⚙️) 生产</td><td>厨师帽(🍳)</td><td>把每个空的豆品旗补上一枚豆品标记。</td></tr>"
    + "<tr><td>碗筷(👥) 接客</td><td>跑堂帽(🍽️)</td><td>从袋中抽 2 个顾客放进空座位。每多付 1 顶跑堂帽(🍽️)多抽 2 个，最多多付 3 顶。</td></tr>"
    + "<tr><td>扁担(🍜) 上菜</td><td>跑堂帽(🍽️)</td><td>把豆品卖给在座顾客并立刻收铜钱，另外可以多卖 1 枚豆品给市场。</td></tr>"
    + "<tr><td>算盘(📜) 结账</td><td>账房帽(💰)</td><td>清理任意数量的餐桌，收取小费，并完成上菜符合要求的招牌目标。</td></tr>"
    + "<tr><td>告示(🙋) 招聘</td><td>账房帽(💰)</td><td>从市场免费拿一张生产牌放进休息区。</td></tr>"
    + "<tr><td>牌匾(📋) 立目标</td><td>大师帽(🎓)</td><td>从手牌打出一张生产牌，立成招牌目标。</td></tr>"
    + "<tr><td>蒲扇(🍃) 复制</td><td>学徒帽(🎩) ×2</td><td>执行一个已有其他师傅占据的行动格，不用再付那个格的费用。</td></tr>"
    + "<tr><td>凉茶(🍵) 休息</td><td>免费</td><td>补满帽子、买市场牌、把手牌补回到 6 张以内。</td></tr>"
    + "</tbody></table>";
  const ACTIONS_EN = "<table class='ts-help-table'><thead><tr><th>Space</th><th>Cost</th><th>Effect</th></tr></thead><tbody>"
    + "<tr><td>Iron Wok (🍲) Upgrade</td><td>Chef hat (🍳)</td><td>Play a Production card and pay its upgrade cost into the dish, hat or lantern area.</td></tr>"
    + "<tr><td>Stone Mill (⚙️) Produce</td><td>Chef hat (🍳)</td><td>Refill every empty dish flag with one dish token.</td></tr>"
    + "<tr><td>Chopsticks (👥) Seat</td><td>Waiter hat (🍽️)</td><td>Draw 2 customers into free seats. Each extra Waiter hat (🍽️) draws 2 more, up to 3 extra hats.</td></tr>"
    + "<tr><td>Carrying Pole (🍜) Serve</td><td>Waiter hat (🍽️)</td><td>Sell dishes to seated customers for coins right away, plus 1 extra dish to the market.</td></tr>"
    + "<tr><td>Abacus (📜) Checkout</td><td>Cashier hat (💰)</td><td>Clear any number of tables, collect tips, and complete Restaurant Objectives the table satisfied.</td></tr>"
    + "<tr><td>Hiring Fair (🙋) Hire</td><td>Cashier hat (💰)</td><td>Take one market card for free into your Rest zone.</td></tr>"
    + "<tr><td>Plaque (📋) Set Objective</td><td>Master hat (🎓)</td><td>Play a Production card face up as a Restaurant Objective.</td></tr>"
    + "<tr><td>Leaf Fan (🍃) Copy</td><td>Apprentice hat (🎩) ×2</td><td>Resolve an action space occupied by another Shifu without paying that space.</td></tr>"
    + "<tr><td>Herbal Tea (🍵) Rest</td><td>Free</td><td>Refill hats, buy market cards, and refill your hand to at most 6 cards.</td></tr>"
    + "</tbody></table>";

  const TOFU_SHIFU_HELP = {
    gameId: GAME_ID,
    title: { zh: "豆腐大师 · Tofu Shifu", en: "Tofu Shifu" },
    basic: {
      win: {
        zh: "完成目标牌最多的人获胜。有人完成规定数量的目标（默认 8 张）后，等所有人打完相同数量的回合，本局就结束。",
        en: "The player who completed the most Objective cards wins. Once someone reaches the set number of Objectives (8 by default), the game ends after everyone has had the same number of turns."
      },
      turn: {
        zh: "轮到你时，必须把师傅标记移到一个和上次不同的行动格，付清帽子费用，再执行那个行动格的行动。回合里你随时可以完成已经满足条件的目标牌。",
        en: "On your turn you must move your Shifu marker to a different action space than last time, pay its hat cost, and resolve that space. At any point in your turn you may complete Objective cards whose requirement you meet."
      },
      key: {
        zh: "生产牌一卡三用，既能当帽子付费用，也能装进店铺当升级，还能立成招牌目标。先想好要完成哪些目标，再安排接客、生产、上菜和结账的顺序。",
        en: "Every Production card has three uses: spend it as a hat, install it as an upgrade, or set it as a Restaurant Objective. Decide which Objectives you are chasing first, then line up seating, producing, serving and checkout in that order."
      }
    },
    sections: [
      {
        id: "setup",
        label: { zh: "目标与准备", en: "Goal and setup" },
        html: {
          zh: "<p>2 到 4 人。每位玩家经营一家豆腐店，师傅标记一开始停在自己店铺版图的凉茶(🍵)休息格上，所以第一回合必须先去城镇地图上的行动格。</p>"
            + "<p>每人开局有 4 张生产牌、1 顶大师帽(🎓)、1 枚豆浆(🥛)和 1 枚豆花(🍮)，以及四张个人目标牌。按座次拿 1、2、2、3 枚铜钱。</p>"
            + "<p>店铺里每个豆品旗和帽子旗就是一个产量格。石磨生产会把空的豆品旗补满，凉茶休息会把空的帽子旗补满。</p>"
            + "<p>城镇目标分两部分：四张只需付铜钱的目标叠成一叠（16、18、20、22 枚），另外按人数翻开同样数量的随机城镇目标。</p>",
          en: "<p>For 2 to 4 players. Everyone runs a tofu shop. Your Shifu marker starts on the Herbal Tea (🍵) Rest space of your own shop board, so on your first turn you must visit a Town map space.</p>"
            + "<p>You start with 4 Production cards, 1 Master hat (🎓), 1 Soymilk (🥛), 1 Silken tofu (🍮) and four Player Objective cards. Seats receive 1, 2, 2 and 3 coins in turn order.</p>"
            + "<p>Each dish flag and hat flag in your shop is one production slot. Produce refills empty dish flags, and Rest refills empty hat flags.</p>"
            + "<p>Town Objectives come in two parts: a stack of four coin-only cards (16, 18, 20 and 22 coins) and a face-up row of random cards equal to the player count.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Turn flow" },
        html: {
          zh: "<p>1. 移动师傅：把师傅标记移到一个和上次不同的行动格。每个城镇行动格最多容纳两位师傅，第一位付基础费用，第二位要多付 1 顶学徒帽(🎩)。蒲扇(🍃)复制格只能容纳一位。</p>"
            + "<p>2. 支付帽子：可以用店铺里的帽子标记，也可以弃掉手牌里带对应帽子图标的牌。大师帽(🎓)能付任何帽子费用，厨师帽(🍳)、跑堂帽(🍽️)、账房帽(💰)只能付自己或学徒帽(🎩)的费用。</p>"
            + "<p>3. 执行行动：完成该行动格的效果。复杂的行动（升级、接客、上菜、结账、休息）在行动面板里分步完成。</p>"
            + "<p>4. 完成目标：满足条件的个人目标和城镇目标可以在回合内任意时刻完成，每回合最多完成一张城镇目标。</p>"
            + "<p>5. 结束回合：点“结束回合”交给下一位玩家。</p>",
          en: "<p>1. Move your Shifu to an action space different from where it stands. Each Town space holds two Shifu: the first pays the base cost and the second pays 1 extra Apprentice hat (🎩). The Leaf Fan (🍃) Copy space holds only one.</p>"
            + "<p>2. Pay the hat cost with hat tokens from your shop or by discarding hand cards that show the right hat. A Master hat (🎓) pays any cost, while Chef (🍳), Waiter (🍽️) and Cashier (💰) hats pay only their own type or an Apprentice (🎩) cost.</p>"
            + "<p>3. Resolve the action. Longer actions (Upgrade, Seat, Serve, Checkout, Rest) are completed step by step in the action tray.</p>"
            + "<p>4. Complete Objectives whenever you meet them. You may complete at most one Town Objective per turn.</p>"
            + "<p>5. Press End turn to pass play.</p>"
        }
      },
      {
        id: "actions",
        label: { zh: "九个行动格", en: "The nine action spaces" },
        html: { zh: ACTIONS_ZH, en: ACTIONS_EN }
      },
      {
        id: "cards",
        label: { zh: "生产牌与帽子", en: "Production cards and hats" },
        html: {
          zh: "<p>生产牌一卡三用。</p><ul>"
            + "<li>当帽子：左上角的帽子图标表示弃掉这张牌能付哪种帽子费用。弃掉的牌进入休息区，下次休息时回到手牌。</li>"
            + "<li>当升级：支付右上角的费用（帽子、铜钱或豆品标记），把牌装进店铺。青色旗增加一种豆品产量，棕色旗增加一顶帽子，深蓝旗增加一个灯笼(🏮)。</li>"
            + "<li>当招牌目标：支付大师帽(🎓)去牌匾(📋)把它立出来，之后用算盘(📜)结账完成。</li></ul>"
            + "<p>豆品价格固定：豆浆(🥛) 1 枚、豆花(🍮) 2 枚、豆腐 3 枚、豆干(🍘) 4 枚铜钱。</p>"
            + "<p>市场有五个牌位，价格从左到右是 5、4、3、2、1 枚铜钱。牌被拿走后右边的牌向左补位，新牌补到最左边。</p>",
          en: "<p>Every Production card has three uses.</p><ul>"
            + "<li>As a hat: the hat icon at the top left shows which hat cost it can pay when discarded. Discarded cards wait in your Rest zone and return to your hand when you Rest.</li>"
            + "<li>As an upgrade: pay the cost at the top right (hats, coins or dish tokens) to install it. A cyan flag adds a dish, a brown flag adds a hat, and a deep blue flag adds a Lantern (🏮).</li>"
            + "<li>As a Restaurant Objective: pay a Master hat (🎓) at the Plaque (📋) to set it, then complete it with Checkout (📜).</li></ul>"
            + "<p>Dish prices are fixed: Soymilk (🥛) 1 coin, Silken tofu (🍮) 2 coins, Tofu 3 coins, Dried tofu (🍘) 4 coins.</p>"
            + "<p>The market has five slots priced 5, 4, 3, 2 and 1 coin from left to right. When a card leaves, the row shifts and a new card fills the leftmost slot.</p>"
        }
      },
      {
        id: "objectives",
        label: { zh: "目标牌", en: "Objective cards" },
        html: {
          zh: "<p>完成任何一张目标牌都算 1 分。目标牌有三种。</p><ul>"
            + "<li>个人目标：每人四张，条件是拥有指定的升级（豆品旗、帽子旗或灯笼(🏮)）或支付铜钱。开局的基础旗不算升级。</li>"
            + "<li>城镇目标：所有玩家共享，谁先完成谁拿走。完成时立刻得到牌上的奖励，奖励大多是持续效果。</li>"
            + "<li>招牌目标：自己用牌匾(📋)立下的生产牌。算盘(📜)结账清理一桌时，那一桌上过的菜品包含牌上全部种类，就完成它。每桌最多完成一张。</li></ul>"
            + "<p>顾客只收自己点过的菜品，每种收一份。上菜得到的豆品标记会留在顾客板块上，直到结账。</p>",
          en: "<p>Every completed Objective card scores 1 point. There are three kinds.</p><ul>"
            + "<li>Player Objectives: four per player, requiring specific upgrades (dish flags, hat flags or Lanterns (🏮)) or a coin payment. Your starting base flags do not count as upgrades.</li>"
            + "<li>Town Objectives: shared cards claimed by whoever completes them first. Completing one grants its bonus, usually an ongoing effect.</li>"
            + "<li>Restaurant Objectives: Production cards you set with the Plaque (📋). When Checkout (📜) clears a table that was served every dish on the card, it is completed. Each table completes at most one.</li></ul>"
            + "<p>Customers accept only the dishes they order, one of each. Served dish tokens stay on the customer tile until Checkout.</p>"
        }
      },
      {
        id: "ending",
        label: { zh: "结束与胜负", en: "End and scoring" },
        html: {
          zh: "<p>当任何一位玩家完成的目标牌达到规定数量（默认 8 张），游戏会在起始玩家的下一回合开始前结束，所以所有人都会打完相同数量的回合。</p>"
            + "<p>完成目标牌最多的人获胜。平分时比剩余铜钱，再比剩余的豆品标记和帽子标记数量，仍然相同则共享胜利。</p>"
            + "<p>终局面板会列出每位玩家的城镇目标、个人目标和招牌目标数量。所有人确认后可以再来一局。</p>",
          en: "<p>When any player has completed the set number of Objectives (8 by default), the game ends just before the start player's next turn, so everyone has played the same number of turns.</p>"
            + "<p>Most completed Objectives wins. Ties go to the most remaining coins, then to the most remaining dish and hat tokens, and a still-tied result is shared.</p>"
            + "<p>The final panel lists each player's Town, Player and Restaurant Objectives. Play Again unlocks after everyone confirms.</p>"
        }
      }
    ]
  };

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  let view = null;
  let sending = false;
  let sendTimer = null;
  let tipTimer = null;
  let sel = null;
  let tab = "town";
  let trayCollapsed = false;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;
  let lastStageKey = "";

  const me = () => (view ? view.players.find((player) => player.player_id === view.you) || null : null);
  const playerById = (pid) => (view ? view.players.find((player) => player.player_id === pid) || null : null);
  const nameOf = (pid) => { const player = playerById(pid); return player ? player.name : "?"; };
  const seatColor = (pid) => SEAT_COLORS[Math.max(0, view ? view.players.findIndex((player) => player.player_id === pid) : 0) % SEAT_COLORS.length];
  const myTurn = () => Boolean(view && !view.game_over && view.current_turn === view.you);
  const canAct = () => myTurn() && !sending && connected();
  const initials = (name) => String(name || "?").trim().slice(0, 2).toUpperCase();

  function cardInfo(cardId) {
    if (!view) return null;
    const own = me();
    if (own && own.hand) {
      const hit = own.hand.find((card) => card.id === cardId);
      if (hit) return hit;
    }
    const market = view.market.find((slot) => slot.card.id === cardId);
    if (market) return market.card;
    for (const player of view.players) {
      const up = (player.upgrades || []).find((card) => card.id === cardId);
      if (up) return up;
      const obj = (player.objectives || []).find((item) => item.card === cardId);
      if (obj && obj.detail) return obj.detail;
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * Hat payment helpers (mirror the server rules)
   * ------------------------------------------------------------------ */
  function hatAccepts(required, offered) {
    if (required === "apprentice") return HATS.includes(offered);
    if (required === "master") return offered === "master";
    return offered === required || offered === "master";
  }

  function hatPriority(hat) {
    if (hat === "master") return 0;
    if (hat === "apprentice") return 2;
    return 1;
  }

  function matchHats(requirements, sources) {
    if (sources.length < requirements.length) return null;
    const order = requirements.map((_, index) => index).sort((a, b) => hatPriority(requirements[a]) - hatPriority(requirements[b]));
    const used = new Array(sources.length).fill(false);
    const assigned = new Array(requirements.length).fill(-1);
    const backtrack = (position) => {
      if (position === order.length) return true;
      const reqIndex = order[position];
      for (let index = 0; index < sources.length; index += 1) {
        if (used[index] || !hatAccepts(requirements[reqIndex], sources[index].hat)) continue;
        used[index] = true;
        assigned[reqIndex] = index;
        if (backtrack(position + 1)) return true;
        used[index] = false;
        assigned[reqIndex] = -1;
      }
      return false;
    };
    return backtrack(0) ? assigned : null;
  }

  function hatSources(player, excludeCards) {
    const out = [];
    HATS.forEach((hat) => {
      for (let i = 0; i < (player.hats[hat] || 0); i += 1) out.push({ kind: "token", hat });
      for (let i = 0; i < ((player.bonus_hats || {})[hat] || 0); i += 1) out.push({ kind: "bonus", hat });
    });
    (player.hand || []).forEach((card) => {
      if (!(excludeCards || []).includes(card.id)) out.push({ kind: "card", hat: card.hat, card: card.id });
    });
    return out;
  }

  function autoSelect(requirements, sources) {
    const assigned = matchHats(requirements, sources);
    return assigned ? Array.from(new Set(assigned)) : [];
  }

  function payFromSelection(sources, indices) {
    const pay = { tokens: {}, bonus: {}, cards: [] };
    indices.forEach((index) => {
      const source = sources[index];
      if (!source) return;
      if (source.kind === "token") pay.tokens[source.hat] = (pay.tokens[source.hat] || 0) + 1;
      else if (source.kind === "bonus") pay.bonus[source.hat] = (pay.bonus[source.hat] || 0) + 1;
      else pay.cards.push(source.card);
    });
    return pay;
  }

  /* ------------------------------------------------------------------ *
   * Node builders
   * ------------------------------------------------------------------ */
  function hatNode(hat, count) {
    const info = HAT_INFO[hat] || { icon: "🎩", zh: hat, en: hat };
    const node = el("span", "ts-hat ts-hat-" + hat);
    node.append(el("span", "", info.icon));
    if (count != null && count !== 1) node.append(el("span", "ts-count", "×" + count));
    return tip(node, hatName(hat));
  }

  function dishNode(dish, count) {
    const info = DISH_INFO[dish] || { icon: "", zh: dish, en: dish };
    const node = el("span", "ts-dish ts-dish-" + dish + (count != null && count !== 1 ? " is-wide" : ""));
    if (info.icon) node.append(el("span", "", info.icon));
    if (count != null && count !== 1) node.append(el("span", "ts-count", "×" + count));
    return tip(node, dishName(dish));
  }

  function coinsNode(amount) {
    const node = el("span", "ts-coins");
    if (amount <= 3) {
      for (let i = 0; i < amount; i += 1) node.append(el("span", "ts-coin"));
    } else {
      node.append(el("span", "ts-coin"));
      node.append(el("span", "ts-coin-n", "×" + amount));
    }
    return tip(node, say(amount + " 枚铜钱", amount + " coin" + (amount === 1 ? "" : "s")));
  }

  function flagNode(upgrade) {
    const node = el("span", "ts-flag ts-flag-" + upgrade.kind);
    if (upgrade.kind === "dish") node.append(dishNode(upgrade.effect));
    else if (upgrade.kind === "hat") node.append(hatNode(upgrade.effect));
    else node.append(el("span", "", "🏮"));
    return node;
  }

  function costText(cost) {
    const parts = [];
    Object.entries(cost.hats || {}).forEach(([hat, count]) => parts.push(hatName(hat) + "×" + count));
    Object.entries(cost.dishes || {}).forEach(([dish, count]) => parts.push(dishName(dish) + "×" + count));
    if (cost.coins) parts.push(say(cost.coins + " 铜钱", cost.coins + " coin" + (cost.coins === 1 ? "" : "s")));
    return parts.length ? parts.join(" + ") : say("免费", "free");
  }

  function cardTip(card) {
    const upgrade = card.upgrade;
    const effect = upgrade.kind === "dish" ? dishName(upgrade.effect)
      : upgrade.kind === "hat" ? hatName(upgrade.effect) : say("灯笼", "Lantern");
    return say(
      "帽子：" + hatName(card.hat) + "。升级：" + costText(upgrade.cost) + " → " + effect
        + "。招牌目标：一桌上过 " + card.objective.map(dishName).join(" + ") + "。",
      "Hat: " + hatName(card.hat) + ". Upgrade: " + costText(upgrade.cost) + " → " + effect
        + ". Objective: serve " + card.objective.map(dishName).join(" + ") + " at one table."
    );
  }

  function upgradeNode(upgrade) {
    const wrap = el("div", "ts-card-up");
    const cost = upgrade.cost || {};
    Object.entries(cost.hats || {}).forEach(([hat, count]) => wrap.append(hatNode(hat, count)));
    Object.entries(cost.dishes || {}).forEach(([dish, count]) => wrap.append(dishNode(dish, count)));
    if (cost.coins) wrap.append(coinsNode(cost.coins));
    wrap.append(el("span", "ts-arrow", "→"));
    wrap.append(flagNode(upgrade));
    return wrap;
  }

  function cardNode(card, options) {
    const opts = options || {};
    const node = el(opts.tag || "article", "ts-card ts-hat-" + card.hat);
    node.dataset.cardId = String(card.id);
    explain(node, "card");
    tip(node, cardTip(card));
    node.tabIndex = 0;
    const head = el("div", "ts-card-head");
    head.append(hatNode(card.hat));
    head.append(upgradeNode(card.upgrade));
    node.append(head);
    const req = el("div", "ts-card-req");
    req.append(el("span", "", say("目标", "Objective")));
    card.objective.forEach((dish) => req.append(dishNode(dish)));
    node.append(req);
    if (opts.price != null) {
      node.classList.add("has-price");
      const price = el("span", "ts-card-price");
      price.append(coinsNode(opts.price));
      node.append(price);
    }
    if (opts.done) node.classList.add("is-done");
    return node;
  }

  function maskNode(text, confirmLabel, confirmAction, cancelLabel) {
    const mask = el("div", "ts-mask");
    mask.append(el("div", "ts-mask-text", text));
    const actions = el("div", "ts-mask-actions");
    const confirm = el("button", "ts-btn is-primary", confirmLabel);
    confirm.type = "button";
    confirm.dataset.tsAction = confirmAction;
    explain(confirm, "confirm");
    const cancel = el("button", "ts-btn", cancelLabel || say("取消", "Cancel"));
    cancel.type = "button";
    cancel.dataset.tsAction = "cancel-select";
    explain(cancel, "cancel");
    actions.append(confirm, cancel);
    mask.append(actions);
    return mask;
  }

  function requiresNode(requires, coins) {
    const wrap = el("div", "ts-town-req");
    Object.entries((requires && requires.dish_upgrades) || {}).forEach(([dish, count]) => wrap.append(dishNode(dish, count)));
    Object.entries((requires && requires.hat_upgrades) || {}).forEach(([hat, count]) => wrap.append(hatNode(hat, count)));
    if (requires && requires.lantern_upgrades) {
      const flag = el("span", "ts-flag ts-flag-lantern");
      flag.append(el("span", "", "🏮×" + requires.lantern_upgrades));
      wrap.append(flag);
    }
    if (requires && requires.same_hat_pair) {
      wrap.append(el("span", "ts-tag", say("同种帽子升级×" + requires.same_hat_pair, "same hat upgrade ×" + requires.same_hat_pair)));
    }
    if (coins) wrap.append(coinsNode(coins));
    return wrap;
  }

  function bonusText(bonus) {
    if (!bonus || !bonus.type) return say("无额外奖励", "No extra bonus");
    const count = bonus.count || 2;
    switch (bonus.type) {
      case "gain_master_hats":
        return say("立刻获得 " + count + " 顶大师帽(🎓)，放在此牌上。", "Gain " + count + " Master hats (🎓) now, kept on this card.");
      case "silken_as_tofu":
        return say("生产豆花(🍮)时可以改成得豆腐。", "When you produce Silken tofu (🍮) you may take Tofu instead.");
      case "pair_tip":
        return say("每次有一对顾客结账离开，获得 1 枚铜钱。", "Each time a pair of guests leaves at Checkout, gain 1 coin.");
      case "apprentice_discount":
        return say("师傅行动的帽子费用少付 1 顶。", "Shifu actions cost 1 hat less.");
      case "extra_silken":
        return say("每张有顾客的餐桌可以多上 1 份豆花(🍮)。", "Each table with customers may be served 1 extra Silken tofu (🍮).");
      case "table_bonus_coin":
        return say("每次上菜时，每张卖出豆品的餐桌多收 1 枚铜钱。", "During Serve, each table that sells a dish earns 1 extra coin.");
      case "produce_extra":
        return say("石磨生产时，额外得到 1 份豆腐或豆花(🍮)。", "When you Produce, gain 1 extra Tofu or Silken tofu (🍮).");
      case "extra_turn":
        return say("完成时立刻多行动一回合。", "Take an extra turn immediately.");
      case "gain_coins":
        return say("立刻获得 " + count + " 枚铜钱。", "Gain " + count + " coins now.");
      case "hire_coin":
        return say("每次招聘时获得 1 枚铜钱。", "Gain 1 coin whenever you Hire.");
      default:
        return bonus.type;
    }
  }

  function townNode(town) {
    const node = el("div", "ts-town-card" + (town.kind === "coin" ? " is-coin" : ""));
    node.append(el("div", "ts-town-name", say(town.name_zh, town.name_en)));
    node.append(requiresNode(town.requires, town.coins));
    node.append(el("div", "ts-town-bonus", bonusText(town.bonus)));
    return node;
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */
  function playersAt(space) {
    if (!view) return [];
    if (space === "rest") return view.players.filter((player) => player.shifu === "rest").map((player) => player.player_id);
    return view.spaces[space] || [];
  }

  function expandCost(cost) {
    const out = [];
    Object.entries(cost || {}).forEach(([hat, count]) => {
      for (let i = 0; i < count; i += 1) out.push(hat);
    });
    return out;
  }

  function renderStatus() {
    const status = byId("Status");
    const round = byId("Round");
    if (!view) {
      status.textContent = say("等待开局", "Waiting to start");
      round.textContent = "";
      return;
    }
    if (view.game_over) status.textContent = say("本局结束", "Game over");
    else if (myTurn()) status.textContent = say("轮到你行动", "Your turn");
    else status.textContent = say("等待 " + nameOf(view.current_turn), "Waiting for " + nameOf(view.current_turn));
    round.textContent = say("第 " + view.round + " 轮 · 终局目标 " + view.config.objectives_to_win + " 张",
      "Round " + view.round + " · " + view.config.objectives_to_win + " Objectives to end");
  }

  function promptText() {
    if (!view) return say("等待开局。", "Waiting for the first deal.");
    if (view.game_over) return say("本局已结束，请查看结算。", "The game is over. Review the final scoring.");
    if (!myTurn()) {
      return say("等待 " + nameOf(view.current_turn) + " 行动。你可以先看看地图和目标。",
        "Waiting for " + nameOf(view.current_turn) + ". You can review the map and Objectives meanwhile.");
    }
    switch (view.stage) {
      case "move": return say("第 1 步：点一个行动格移动师傅，并付清帽子费用。", "Step 1: tap an action space to move your Shifu and pay its hat cost.");
      case "upgrade": return say("升级：点一张手牌，支付它的升级费用。", "Upgrade: tap a hand card and pay its upgrade cost.");
      case "produce": return say("生产：确认要补满的豆品旗。", "Produce: confirm which dish flags to refill.");
      case "seat_draw": return say("接客：选择额外多抽几组顾客，然后抽牌。", "Seat: choose how many extra draws to pay for, then draw.");
      case "seat_place": return say("接客：把抽到的顾客放进空座位，放不下的会退回袋中。", "Seat: place the drawn customers on free seats. Unplaced tiles return to the bag.");
      case "serve": return say("上菜：选择要卖给顾客的豆品，以及是否多卖 1 份给市场。", "Serve: choose dishes to sell to customers and whether to sell 1 extra dish to the market.");
      case "checkout": return say("结账：选择要清理的餐桌，以及每桌要完成的招牌目标。", "Checkout: choose tables to clear and the Restaurant Objective to complete at each one.");
      case "hire": return say("招聘：点一张市场牌，免费拿进休息区。", "Hire: tap a market card to take it for free into your Rest zone.");
      case "set_objective": return say("立目标：点一张手牌，立成招牌目标。", "Set Objective: tap a hand card to make it a Restaurant Objective.");
      case "copy": return say("复制：选择一个有其他师傅占据的行动格来执行。", "Copy: choose an action space occupied by another Shifu to resolve.");
      case "rest_buy": return say("休息：选择要买的市场牌，然后确认。", "Rest: choose market cards to buy, then confirm.");
      case "rest_discard": return say("休息：手牌超过 6 张，选择要弃回休息区的牌。", "Rest: your hand is over 6 cards. Choose which to return to the Rest zone.");
      case "after_action": return say("行动完成。完成已满足的目标牌，然后结束回合。", "Action complete. Complete any Objectives you have met, then end your turn.");
      default: return "";
    }
  }

  function renderTabs() {
    const main = byId("Main");
    if (main) main.dataset.tsTab = tab;
    panel.querySelectorAll(".ts-tabs button[data-ts-tab]").forEach((button) => {
      button.setAttribute("aria-selected", button.dataset.tsTab === tab ? "true" : "false");
    });
  }

  function syncTab() {
    if (!myTurn()) return;
    const key = view.turn_number + ":" + view.stage;
    if (key === lastStageKey) return;
    if (["upgrade", "set_objective", "produce", "seat_place", "serve", "checkout", "rest_discard"].includes(view.stage)) tab = "shop";
    else if (["move", "hire", "rest_buy", "copy", "seat_draw"].includes(view.stage)) tab = "town";
  }

  function renderSpaces() {
    const box = byId("Spaces");
    box.replaceChildren();
    const options = new Map((view.move_options || []).map((option) => [option.space, option]));
    SPACE_ORDER.forEach((space) => {
      const info = SPACE_INFO[space];
      const option = options.get(space) || { space, cost: {}, occupants: [], capacity: 1, legal: false, reason: "" };
      const node = el("button", "ts-space");
      node.type = "button";
      node.dataset.tsSpace = space;
      explain(node, "space_" + space);
      const occupants = playersAt(space);
      const legal = view.stage === "move" && option.legal && myTurn();
      if (legal) node.classList.add("is-legal");
      if (sel && sel.space === space) node.classList.add("is-selected");
      if (occupants.includes(view.you)) node.classList.add("is-mine");
      node.setAttribute("aria-disabled", legal ? "false" : "true");
      const costLabel = Object.entries(option.cost || {}).map(([hat, count]) => hatName(hat) + "×" + count).join(" + ") || say("免费", "free");
      tip(node, spaceName(space) + " · " + say("费用 ", "cost ") + costLabel + (option.reason ? " · " + option.reason : ""));
      const top = el("div", "ts-space-top");
      top.append(el("span", "ts-space-icon", info.icon));
      top.append(el("span", "ts-space-name", say(info.zh, info.en)));
      node.append(top);
      const cost = el("div", "ts-space-cost");
      const entries = Object.entries(option.cost || {});
      if (!entries.length) cost.append(el("span", "ts-space-note", say("免费", "Free")));
      entries.forEach(([hat, count]) => cost.append(hatNode(hat, count)));
      node.append(cost);
      const markers = el("div", "ts-space-markers");
      if (!occupants.length) markers.append(el("span", "ts-marker is-empty", say("空", "open")));
      occupants.forEach((pid) => {
        const marker = el("span", "ts-marker", initials(nameOf(pid)));
        marker.style.background = seatColor(pid);
        tip(marker, nameOf(pid));
        markers.append(marker);
      });
      node.append(markers);
      box.append(node);
    });
    byId("Bag").textContent = say("顾客袋 " + view.bag_count, "Customer bag " + view.bag_count);
  }

  function renderMarket() {
    const box = byId("Market");
    box.replaceChildren();
    byId("Deck").textContent = say("牌堆 " + view.deck_count, "Deck " + view.deck_count);
    if (!view.market.length) {
      box.append(el("p", "ts-empty", say("市场已空。", "The market is empty.")));
      return;
    }
    view.market.forEach((slot, index) => {
      const node = cardNode(slot.card, { price: slot.price });
      node.dataset.tsMarket = String(index);
      node.dataset.tofuShifuExplain = "market_slot";
      if (myTurn() && view.stage === "hire") {
        node.classList.add("is-clickable");
        if (sel && sel.marketIndex === index) {
          node.classList.add("is-selected");
          node.append(maskNode(say("免费招进休息区？", "Hire for free into your Rest zone?"), say("招聘", "Hire"), "confirm-hire"));
        }
      }
      if (myTurn() && view.stage === "rest_buy") {
        node.classList.add("is-clickable");
        if (sel && sel.buy.includes(index)) node.classList.add("is-selected");
      }
      box.append(node);
    });
  }

  function renderTown() {
    const box = byId("Town");
    box.replaceChildren();
    const eligible = new Set((view.available_objectives || []).filter((item) => item.kind === "town").map((item) => item.id));
    (view.town_face_up || []).forEach((town) => {
      const node = townNode(town);
      node.dataset.tsTown = town.id;
      explain(node, "town_objective");
      node.tabIndex = 0;
      tip(node, say("城镇目标：" + town.name_zh + "。完成后获得它并得到奖励。", "Town Objective: " + town.name_en + ". Complete it to score it and gain its bonus."));
      if (myTurn() && eligible.has(town.id)) {
        node.classList.add("is-eligible");
        node.append(maskNode(
          say("完成这张城镇目标" + (town.coins ? "并支付 " + town.coins + " 枚铜钱" : "") + "？",
            "Complete this Town Objective" + (town.coins ? " and pay " + town.coins + " coins" : "") + "?"),
          say("完成", "Complete"), "confirm-town:" + town.id));
      }
      box.append(node);
    });
    const stack = (view.town_stack || []).map((item) => item.coins);
    byId("Stack").textContent = stack.length
      ? say("铜钱目标叠 " + stack.join(" / "), "Coin stack " + stack.join(" / "))
      : say("铜钱目标叠已用完", "Coin stack empty");
  }

  function renderMe() {
    const box = byId("Me");
    box.replaceChildren();
    const player = me();
    if (!player) return;
    const eligible = new Set((view.available_objectives || []).filter((item) => item.kind === "player").map((item) => item.id));

    const res = el("div", "ts-sub");
    res.append(el("h3", "", say("你的店铺", "Your shop")));
    const row = el("div", "ts-res");
    const coins = el("span", "ts-res-item");
    coins.append(coinsNode(player.coins));
    row.append(coins);
    row.append(el("span", "ts-res-item", say("目标 " + player.score + " / " + view.config.objectives_to_win, "Objectives " + player.score + " / " + view.config.objectives_to_win)));
    row.append(el("span", "ts-res-item", say("休息区 " + player.rest_count + " 张", "Rest zone " + player.rest_count)));
    res.append(row);

    const dishRow = el("div", "ts-flags");
    player.dish_flags.forEach((flag) => {
      const slot = el("span", "ts-flag-slot" + (flag.token ? " has-token" : ""));
      slot.append(dishNode(flag.dish));
      if (flag.token) slot.append(dishNode(flag.token));
      explain(slot, "dish_flag");
      tip(slot, say("豆品旗：" + dishName(flag.dish) + (flag.token ? "（现有 " + dishName(flag.token) + " 标记）" : "（空）"),
        "Dish flag: " + dishName(flag.dish) + (flag.token ? " (holding a " + dishName(flag.token) + " token)" : " (empty)")));
      dishRow.append(slot);
    });
    res.append(dishRow);

    const hatRow = el("div", "ts-flags");
    const left = Object.assign({}, player.hats);
    player.hat_flags.forEach((hat) => {
      const filled = (left[hat] || 0) > 0;
      if (filled) left[hat] -= 1;
      const slot = el("span", "ts-flag-slot" + (filled ? " has-token" : ""));
      slot.append(hatNode(hat));
      explain(slot, "hat_flag");
      tip(slot, hatName(hat) + (filled ? say("（有标记）", " (token ready)") : say("（空）", " (empty)")));
      hatRow.append(slot);
    });
    const bonusMaster = (player.bonus_hats || {}).master || 0;
    for (let i = 0; i < bonusMaster; i += 1) {
      const slot = el("span", "ts-flag-slot has-token");
      slot.append(hatNode("master"));
      tip(slot, say("目标奖励的大师帽", "Master hat from an Objective bonus"));
      hatRow.append(slot);
    }
    const lanterns = el("span", "ts-flag-slot has-token");
    lanterns.append(el("span", "", "🏮"));
    lanterns.append(el("span", "", "×" + player.lanterns));
    tip(lanterns, say("灯笼：解锁新餐桌", "Lanterns: unlock tables"));
    hatRow.append(lanterns);
    res.append(hatRow);
    box.append(res);

    const tablesWrap = el("div", "ts-sub");
    tablesWrap.append(el("h3", "", say("餐桌", "Tables")));
    const tables = el("div", "ts-tables");
    player.tables.forEach((table) => {
      const node = el("div", "ts-table" + (table.unlocked ? "" : " is-locked"));
      node.dataset.tsTable = String(table.index);
      explain(node, "table");
      const head = el("div", "ts-table-head");
      head.append(el("span", "", say("桌 " + (table.index + 1), "Table " + (table.index + 1))));
      if (!table.unlocked) head.append(el("span", "", say("需要灯笼 🏮", "needs Lantern 🏮")));
      node.append(head);
      const seats = el("div", "ts-seats");
      table.seats.forEach((seat, seatIndex) => {
        const seatNode = el("div", "ts-seat" + (seat ? "" : " is-empty"));
        seatNode.dataset.tsSeat = table.index + ":" + seatIndex;
        if (seat) {
          explain(seatNode, "customer");
          tip(seatNode, say("顾客想吃：" + seat.order.map(dishName).join("、") + (seat.tip ? "。结账时给小费。" : "。"),
            "Customer orders: " + seat.order.map(dishName).join(", ") + (seat.tip ? ". Tips at Checkout." : ".")));
          const orders = el("div", "ts-seat-orders");
          seat.order.forEach((dish) => {
            const item = el("span", "ts-seat-order" + (seat.served.includes(dish) ? " is-served" : ""));
            item.append(dishNode(dish));
            if (seat.served.includes(dish)) item.append(el("span", "", "✓"));
            orders.append(item);
          });
          seatNode.append(orders);
          if (seat.tip) {
            const tipRow = el("div", "ts-seat-orders");
            tipRow.append(coinsNode(1));
            seatNode.append(tipRow);
          }
        } else {
          seatNode.append(el("span", "", table.unlocked ? say("空座", "Free seat") : say("未解锁", "Locked")));
          if (table.unlocked && myTurn() && view.stage === "seat_place") {
            seatNode.classList.add("is-clickable");
            seatNode.tabIndex = 0;
          }
        }
        seats.append(seatNode);
      });
      node.append(seats);
      if (table.extra && table.extra.length) {
        const extraRow = el("div", "ts-seat-orders");
        extraRow.append(el("span", "", say("额外 ", "extra ")));
        table.extra.forEach((dish) => extraRow.append(dishNode(dish)));
        node.append(extraRow);
      }
      tables.append(node);
    });
    tablesWrap.append(tables);
    box.append(tablesWrap);

    const objWrap = el("div", "ts-sub");
    objWrap.append(el("h3", "", say("目标牌", "Objective cards")));
    const objs = el("div", "ts-objs");
    (view.player_objectives || []).forEach((spec) => {
      const mine = (player.player_objectives || []).find((item) => item.id === spec.id);
      const done = Boolean(mine && mine.done);
      const node = el("div", "ts-obj" + (done ? " is-done" : ""));
      node.dataset.tsPlayerObj = spec.id;
      explain(node, "player_objective");
      node.append(el("div", "ts-obj-name", say(spec.name_zh, spec.name_en) + (done ? " ✓" : "")));
      node.append(requiresNode(spec.requires, spec.coins));
      if (!done && myTurn() && eligible.has(spec.id)) {
        node.classList.add("is-eligible");
        node.append(maskNode(
          say("完成这张个人目标" + (spec.coins ? "并支付 " + spec.coins + " 枚铜钱" : "") + "？",
            "Complete this Player Objective" + (spec.coins ? " and pay " + spec.coins + " coins" : "") + "?"),
          say("完成", "Complete"), "confirm-player:" + spec.id));
      }
      objs.append(node);
    });
    (player.objectives || []).forEach((item) => {
      const node = el("div", "ts-obj" + (item.done ? " is-done" : ""));
      explain(node, "restaurant_objective");
      node.append(el("div", "ts-obj-name", say("招牌目标", "Restaurant Objective") + (item.done ? " ✓" : "")));
      const req = el("div", "ts-obj-req");
      item.requirement.forEach((dish) => req.append(dishNode(dish)));
      node.append(req);
      objs.append(node);
    });
    objWrap.append(objs);
    const townNames = (player.town_done || []).map((id) => {
      const found = (view.town_catalog || []).find((item) => item.id === id);
      return found ? say(found.name_zh, found.name_en) : id;
    });
    objWrap.append(el("p", "ts-empty", say("已完成的城镇目标：" + (townNames.join("、") || "无"),
      "Completed Town Objectives: " + (townNames.join(", ") || "none"))));
    box.append(objWrap);
  }

  function renderHand() {
    const box = byId("Hand");
    box.replaceChildren();
    const player = me();
    byId("HandInfo").textContent = player
      ? say("手牌 " + (player.hand || []).length + " / 6 · 休息区 " + player.rest_count + " 张",
        "Hand " + (player.hand || []).length + " / 6 · Rest zone " + player.rest_count)
      : "";
    if (!player || !player.hand || !player.hand.length) {
      box.append(el("p", "ts-empty", say("没有手牌。", "No cards in hand.")));
      return;
    }
    player.hand.forEach((card) => {
      const node = cardNode(card);
      if (!myTurn()) { box.append(node); return; }
      if (["upgrade", "set_objective", "rest_discard"].includes(view.stage)) {
        node.classList.add("is-clickable");
        node.dataset.tsHand = String(card.id);
      }
      if (view.stage === "rest_discard" && sel && sel.discard.includes(card.id)) node.classList.add("is-selected");
      if (view.stage === "upgrade" && sel && sel.card === card.id) {
        node.classList.add("is-selected");
        node.append(maskNode(say("安装这张升级？费用显示在行动面板里。", "Install this upgrade? Its cost is shown in the action tray."),
          say("安装", "Install"), "confirm-upgrade"));
      }
      if (view.stage === "set_objective" && sel && sel.card === card.id) {
        node.classList.add("is-selected");
        node.append(maskNode(say("立成招牌目标？结账时一桌要上过 ", "Set as a Restaurant Objective? At Checkout a table must be served ")
          + card.objective.map(dishName).join(" + "), say("立为目标", "Set Objective"), "confirm-set-objective"));
      }
      box.append(node);
    });
  }

  function renderPlayers() {
    const box = byId("Players");
    box.replaceChildren();
    const others = (view.players || []).filter((player) => player.player_id !== view.you);
    others.forEach((player) => {
      const node = el("div", "ts-player" + (player.player_id === view.current_turn ? " is-current" : "")
        + (view.winner_ids.includes(player.player_id) ? " is-winner" : ""));
      explain(node, "players");
      const head = el("div", "ts-player-head");
      head.append(el("span", "ts-player-name", player.name + (player.is_bot ? " 🤖" : "")));
      head.append(el("span", "ts-player-score", player.score + " / " + view.config.objectives_to_win));
      node.append(head);
      const row = el("div", "ts-player-row");
      row.append(coinsNode(player.coins));
      row.append(el("span", "", say("手牌 " + player.hand_count, "hand " + player.hand_count)));
      row.append(el("span", "", say("休息区 " + player.rest_count, "rest " + player.rest_count)));
      row.append(el("span", "", "🏮×" + player.lanterns));
      const where = SPACE_INFO[player.shifu] ? SPACE_INFO[player.shifu].icon + " " + spaceName(player.shifu) : player.shifu;
      row.append(el("span", "", where));
      node.append(row);
      const tokens = el("div", "ts-player-row");
      const dishCount = {};
      player.dish_flags.forEach((flag) => { if (flag.token) dishCount[flag.token] = (dishCount[flag.token] || 0) + 1; });
      DISHES.forEach((dish) => { if (dishCount[dish]) tokens.append(dishNode(dish, dishCount[dish])); });
      HATS.forEach((hat) => { if (player.hats[hat]) tokens.append(hatNode(hat, player.hats[hat])); });
      node.append(tokens);
      box.append(node);
    });
    if (!others.length) box.append(el("p", "ts-empty", say("没有其他玩家。", "No other players.")));
  }

  function logText(entry) {
    const who = nameOf(entry.pid);
    switch (entry.kind) {
      case "turn_start": return who + " · " + say("回合开始", "turn starts");
      case "move": return who + " → " + spaceName(entry.space);
      case "refill_hats": return who + " " + say("补满了帽子", "refilled hats");
      case "upgrade": return who + " " + say("安装了升级", "installed an upgrade");
      case "produce": return who + " " + say("生产了 " + (entry.produced || []).length + " 份豆品", "produced " + (entry.produced || []).length + " dish token(s)");
      case "seat_draw": return who + " " + say("抽了 " + entry.drawn + " 位顾客", "drew " + entry.drawn + " customer(s)");
      case "seat_place": return who + " " + say("安排 " + entry.placed + " 位顾客入座", "seated " + entry.placed + " customer(s)");
      case "serve": return who + " " + say("上菜收入 " + entry.coins + " 枚铜钱", "served dishes for " + entry.coins + " coin(s)");
      case "checkout": return who + " " + say("结账清理 " + (entry.tables || []).length + " 桌，收入 " + entry.coins + " 枚铜钱",
        "cleared " + (entry.tables || []).length + " table(s) for " + entry.coins + " coin(s)");
      case "hire": return who + " " + say("招聘了 1 张生产牌", "hired a Production card");
      case "set_objective": return who + " " + say("立了一张招牌目标", "set a Restaurant Objective");
      case "copy": return who + " " + say("复制了 ", "copied ") + spaceName(entry.space);
      case "rest_buy": return who + " " + say("休息并买了 " + (entry.bought || []).length + " 张牌", "rested and bought " + (entry.bought || []).length + " card(s)");
      case "rest_discard": return who + " " + say("弃了 " + (entry.discarded || []).length + " 张手牌", "discarded " + (entry.discarded || []).length + " card(s)");
      case "objective": return who + " " + say("完成了" + (entry.kind === "town" ? "城镇" : "个人") + "目标", "completed a " + (entry.kind === "town" ? "Town" : "Player") + " Objective");
      case "skip_action": return who + " " + say("跳过了行动", "skipped the action");
      case "end_turn": return who + " " + say("结束回合", "ended the turn");
      case "game_over": return say("本局结束", "Game over");
      default: return entry.kind;
    }
  }

  function renderLog() {
    const list = byId("Log");
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 6;
    const previous = list.scrollTop;
    list.replaceChildren();
    const entries = (view.log || []).slice(-40);
    byId("LogCount").textContent = entries.length ? "(" + entries.length + ")" : "";
    entries.forEach((entry) => {
      const item = el("li", entry.pid === view.you ? "is-mine" : "", logText(entry));
      list.append(item);
    });
    // Keep the reader where they were; a list that was at the bottom stays pinned to the newest entry.
    list.scrollTop = atBottom ? list.scrollHeight : previous;
  }

  function renderFinal() {
    const box = byId("Final");
    if (!view.game_over || !view.result) {
      box.classList.add("hidden");
      box.replaceChildren();
      return;
    }
    box.classList.remove("hidden");
    box.replaceChildren();
    box.append(el("h3", "", say("终局结算", "Final scoring")));
    const table = el("table", "ts-final-table");
    const head = el("thead");
    const headRow = el("tr");
    [say("玩家", "Player"), say("目标牌", "Objectives"), say("城镇", "Town"), say("个人", "Player obj."), say("招牌", "Restaurant"),
      say("铜钱", "Coins"), say("标记", "Tokens")].forEach((label) => headRow.append(el("th", "", label)));
    head.append(headRow);
    table.append(head);
    const body = el("tbody");
    (view.result.rows || []).forEach((row) => {
      const tr = el("tr", row.is_winner ? "is-winner" : "");
      [row.name + (row.is_bot ? " 🤖" : "") + (row.is_winner ? " 🏆" : ""), row.objectives, row.town_objectives,
        row.player_objectives, row.restaurant_objectives, row.coins, row.tokens].forEach((value) => tr.append(el("td", "", String(value))));
      body.append(tr);
    });
    table.append(body);
    box.append(table);
    const ready = view.ready || [];
    const meReady = ready.includes(view.you);
    const actions = el("div", "ts-final-actions");
    if (!meReady) {
      const confirm = el("button", "ts-btn is-primary", say("确认结算", "Confirm results"));
      confirm.type = "button";
      confirm.dataset.tsAction = "confirm-end";
      explain(confirm, "confirm");
      actions.append(confirm);
    }
    const humans = view.players.filter((player) => !player.is_bot).map((player) => player.player_id);
    const allReady = humans.every((pid) => ready.includes(pid));
    const again = el("button", "ts-btn is-ok", say("再来一局", "Play Again"));
    again.type = "button";
    again.dataset.tsAction = "play-again";
    again.disabled = !allReady;
    explain(again, "final");
    actions.append(again);
    box.append(actions);
    box.append(el("p", "ts-final-note", allReady
      ? say("所有人已确认，可以再来一局。", "Everyone has confirmed. You can play again.")
      : say("等待所有真人玩家确认结算（" + ready.length + " / " + humans.length + "）。", "Waiting for every human to confirm (" + ready.length + " / " + humans.length + ").")));
  }

  /* ------------------------------------------------------------------ *
   * Action tray
   * ------------------------------------------------------------------ */
  function trayTitle() {
    const map = {
      move: say("移动师傅", "Move your Shifu"),
      upgrade: say("升级", "Upgrade"),
      produce: say("生产", "Produce"),
      seat_draw: say("接客 · 抽牌", "Seat · draw"),
      seat_place: say("接客 · 入座", "Seat · place"),
      serve: say("上菜", "Serve"),
      checkout: say("结账", "Checkout"),
      hire: say("招聘", "Hire"),
      set_objective: say("立招牌目标", "Set Objective"),
      copy: say("复制行动", "Copy an action"),
      rest_buy: say("休息 · 买牌", "Rest · buy"),
      rest_discard: say("休息 · 弃牌", "Rest · discard"),
      after_action: say("回合结束", "End of turn")
    };
    return map[view.stage] || "";
  }

  function trayConfirm(action, label, enabled) {
    const row = el("div", "ts-tray-actions");
    const hint = el("span", "ts-tray-cancel-hint", say("点空白处可取消", "Tap empty space to cancel"));
    explain(hint, "cancel");
    const confirm = el("button", "ts-btn is-primary", label);
    confirm.type = "button";
    confirm.dataset.tsAction = action;
    confirm.disabled = !enabled;
    explain(confirm, "confirm");
    row.append(hint, confirm);
    return row;
  }

  function paySection(requirements, sources) {
    const wrap = el("div", "ts-tray-body");
    const need = el("div", "ts-pay-row");
    need.append(el("span", "ts-pay-label", say("需要支付", "Pay")));
    if (!requirements.length) need.append(el("span", "", say("免费", "Free")));
    requirements.forEach((hat) => need.append(hatNode(hat)));
    wrap.append(need);
    if (!requirements.length) return wrap;
    const have = el("div", "ts-pay-row");
    have.append(el("span", "ts-pay-label", say("选择支付", "Use")));
    if (!sources.length) have.append(el("span", "ts-empty", say("没有可用的帽子标记或手牌。", "No hat tokens or hand cards available.")));
    sources.forEach((source, index) => {
      const chip = el("button", "ts-pay-chip");
      chip.type = "button";
      chip.dataset.tsPay = String(index);
      chip.setAttribute("aria-pressed", sel.src.includes(index) ? "true" : "false");
      chip.append(hatNode(source.hat));
      if (source.kind === "card") chip.append(el("span", "", say("手牌", "card")));
      if (source.kind === "bonus") chip.append(el("span", "", say("奖励", "bonus")));
      explain(chip, "pay");
      have.append(chip);
    });
    wrap.append(have);
    return wrap;
  }

  function payValid(requirements, sources) {
    if (!sel) return false;
    if (sel.src.length !== requirements.length) return false;
    const chosen = sel.src.map((index) => sources[index]).filter(Boolean);
    return Boolean(matchHats(requirements, chosen));
  }

  function dishTokens(player) {
    const counts = { soymilk: 0, silken: 0, tofu: 0, dried: 0 };
    player.dish_flags.forEach((flag) => { if (flag.token && counts[flag.token] != null) counts[flag.token] += 1; });
    return counts;
  }

  function tableServed(table) {
    const served = new Set(table.extra || []);
    table.seats.forEach((seat) => { if (seat) seat.served.forEach((dish) => served.add(dish)); });
    return served;
  }

  function renderTray() {
    const tray = byId("Tray");
    if (!view || view.game_over || !myTurn() || !sel) {
      tray.classList.add("hidden");
      tray.replaceChildren();
      return;
    }
    tray.classList.remove("hidden");
    tray.classList.toggle("is-collapsed", trayCollapsed);
    tray.replaceChildren();
    const head = el("div", "ts-tray-head");
    head.append(el("strong", "", trayTitle()));
    const toggle = el("button", "ts-tray-toggle", trayCollapsed ? say("展开", "Expand") : say("看主板", "Peek board"));
    toggle.type = "button";
    toggle.dataset.tsAction = "tray-toggle";
    head.append(toggle);
    tray.append(head);
    if (trayCollapsed) return;

    const body = el("div", "ts-tray-body");
    const player = me();
    const stage = view.stage;
    if (stage === "move") {
      if (!sel.space) {
        body.append(el("p", "ts-tray-note", say("点城镇地图上的行动格来移动师傅。橙色描边的是可以进入的格子。",
          "Tap an action space on the Town map. Spaces with an orange edge are legal.")));
      } else {
        const option = (view.move_options || []).find((item) => item.space === sel.space);
        const requirements = expandCost(option ? option.cost : {});
        body.append(el("p", "ts-tray-note", spaceName(sel.space)));
        body.append(paySection(requirements, sel.sources));
        body.append(trayConfirm("confirm-move", say("支付并移动", "Pay and move"), payValid(requirements, sel.sources)));
      }
    } else if (stage === "upgrade") {
      const card = sel.card != null ? cardInfo(sel.card) : null;
      if (!card) {
        body.append(el("p", "ts-tray-note", say("点一张手牌来安装升级。", "Tap a hand card to install as an upgrade.")));
      } else {
        const requirements = expandCost(card.upgrade.cost.hats || {});
        body.append(el("p", "ts-tray-note", say("升级费用：", "Upgrade cost: ") + costText(card.upgrade.cost)));
        body.append(paySection(requirements, sel.sources));
        const extra = el("div", "ts-pay-row");
        if (card.upgrade.cost.coins) { extra.append(el("span", "ts-pay-label", say("铜钱", "Coins"))); extra.append(coinsNode(card.upgrade.cost.coins)); }
        Object.entries(card.upgrade.cost.dishes || {}).forEach(([dish, count]) => { extra.append(el("span", "ts-pay-label", say("豆品", "Dish"))); extra.append(dishNode(dish, count)); });
        if (extra.childElementCount) body.append(extra);
        body.append(trayConfirm("confirm-upgrade", say("支付并安装", "Pay and install"), payValid(requirements, sel.sources)));
      }
    } else if (stage === "produce") {
      const produced = player.dish_flags.filter((flag) => !flag.token).map((flag) => flag.dish);
      const line = el("div", "ts-pay-row");
      line.append(el("span", "ts-pay-label", say("将生产", "Will produce")));
      if (!produced.length) line.append(el("span", "", say("所有豆品旗都已有标记。", "Every dish flag already holds a token.")));
      produced.forEach((dish) => line.append(dishNode(dish)));
      body.append(line);
      if (player.bonuses.silken_as_tofu) {
        const swap = el("button", "ts-btn is-toggle", say("豆花改得豆腐", "Take Tofu instead of Silken tofu"));
        swap.type = "button";
        swap.dataset.tsAction = "produce-swap";
        swap.setAttribute("aria-pressed", sel.swap ? "true" : "false");
        body.append(swap);
      }
      if (player.bonuses.produce_extra) {
        const row = el("div", "ts-pay-row");
        row.append(el("span", "ts-pay-label", say("额外 1 份", "Extra dish")));
        [["", say("不要", "None")], ["tofu", say("豆腐", "Tofu")], ["silken", say("豆花", "Silken tofu")]].forEach(([value, label]) => {
          const button = el("button", "ts-btn is-toggle", label);
          button.type = "button";
          button.dataset.tsAction = "produce-extra:" + value;
          button.setAttribute("aria-pressed", (sel.extraDish || "") === value ? "true" : "false");
          row.append(button);
        });
        body.append(row);
      }
      body.append(trayConfirm("confirm-produce", say("生产", "Produce"), true));
    } else if (stage === "seat_draw") {
      const row = el("div", "ts-pay-row");
      row.append(el("span", "ts-pay-label", say("额外抽牌", "Extra draws")));
      [0, 1, 2, 3].forEach((count) => {
        const button = el("button", "ts-btn is-toggle", "+" + (count * 2) + say(" 位顾客", " customers"));
        button.type = "button";
        button.dataset.tsAction = "seat-extra:" + count;
        button.setAttribute("aria-pressed", sel.extra === count ? "true" : "false");
        row.append(button);
      });
      body.append(row);
      const requirements = new Array(sel.extra).fill("waiter");
      body.append(paySection(requirements, sel.sources));
      body.append(trayConfirm("confirm-seat-draw", say("抽顾客", "Draw customers"), payValid(requirements, sel.sources)));
    } else if (stage === "seat_place") {
      const row = el("div", "ts-pay-row");
      (view.pending_tiles || []).forEach((tile) => {
        const placed = sel.placements.find((item) => item.tile === tile.id);
        const chip = el("button", "ts-tile-chip" + (placed ? " is-placed" : ""));
        chip.type = "button";
        chip.dataset.tsTile = String(tile.id);
        chip.setAttribute("aria-pressed", sel.pendingTile === tile.id ? "true" : "false");
        const orders = el("span", "ts-seat-orders");
        tile.order.forEach((dish) => orders.append(dishNode(dish)));
        chip.append(orders);
        if (tile.tip) chip.append(coinsNode(1));
        if (placed) chip.append(el("span", "", say("已放桌 " + (placed.table + 1), "on table " + (placed.table + 1))));
        tip(chip, say("顾客想吃：" + tile.order.map(dishName).join("、"), "Customer orders: " + tile.order.map(dishName).join(", ")));
        row.append(chip);
      });
      body.append(row);
      body.append(el("p", "ts-tray-note", say("先点一位顾客，再点餐桌上的空座。点已放置的顾客可以撤回。",
        "Tap a customer, then tap a free seat on a table. Tap a placed customer to take it back.")));
      const actions = el("div", "ts-tray-actions");
      const placeAll = el("button", "ts-btn", say("自动入座", "Seat all"));
      placeAll.type = "button";
      placeAll.dataset.tsAction = "place-all";
      const confirm = el("button", "ts-btn is-primary", say("确认入座", "Confirm seating"));
      confirm.type = "button";
      confirm.dataset.tsAction = "confirm-seat-place";
      explain(confirm, "confirm");
      actions.append(placeAll, confirm);
      body.append(actions);
    } else if (stage === "serve") {
      const tokens = dishTokens(player);
      const used = {};
      sel.serve.forEach((item) => { used[item.dish] = (used[item.dish] || 0) + 1; });
      player.tables.forEach((table) => {
        if (!table.unlocked) return;
        table.seats.forEach((seat, seatIndex) => {
          if (!seat) return;
          const row = el("div", "ts-serve-row");
          row.append(el("span", "ts-serve-name", say("桌 " + (table.index + 1) + " 座 " + (seatIndex + 1), "T" + (table.index + 1) + " S" + (seatIndex + 1))));
          seat.order.forEach((dish) => {
            const already = seat.served.includes(dish);
            const chosen = sel.serve.some((item) => item.table === table.index && item.seat === seatIndex && item.dish === dish);
            const button = el("button", "ts-btn is-toggle", dishName(dish) + (already ? " ✓" : ""));
            button.type = "button";
            button.dataset.tsServe = table.index + ":" + seatIndex + ":" + dish;
            button.setAttribute("aria-pressed", chosen ? "true" : "false");
            button.disabled = already || (!chosen && (used[dish] || 0) >= (tokens[dish] || 0));
            row.append(button);
          });
          body.append(row);
        });
      });
      if (player.bonuses.extra_silken) {
        const row = el("div", "ts-serve-row");
        row.append(el("span", "ts-serve-name", say("额外豆花", "Extra Silken")));
        player.tables.forEach((table) => {
          if (!table.unlocked || !table.seats.some(Boolean)) return;
          const button = el("button", "ts-btn is-toggle", say("桌 " + (table.index + 1), "Table " + (table.index + 1)));
          button.type = "button";
          button.dataset.tsExtraSilken = String(table.index);
          button.setAttribute("aria-pressed", sel.extraSilken.includes(table.index) ? "true" : "false");
          row.append(button);
        });
        body.append(row);
      }
      const marketRow = el("div", "ts-serve-row");
      marketRow.append(el("span", "ts-serve-name", say("卖给市场", "Sell to market")));
      DISHES.forEach((dish) => {
        const button = el("button", "ts-btn is-toggle", dishName(dish) + " +" + DISH_INFO[dish].price);
        button.type = "button";
        button.dataset.tsMarketDish = dish;
        button.setAttribute("aria-pressed", sel.market === dish ? "true" : "false");
        button.disabled = (tokens[dish] || 0) - (used[dish] || 0) - (dish === "silken" ? sel.extraSilken.length : 0) <= 0;
        marketRow.append(button);
      });
      body.append(marketRow);
      let coins = 0;
      sel.serve.forEach((item) => { coins += DISH_INFO[item.dish].price; });
      sel.extraSilken.forEach(() => { coins += DISH_INFO.silken.price; });
      if (sel.market) coins += DISH_INFO[sel.market].price;
      if (player.bonuses.table_bonus_coin) {
        const tables = new Set(sel.serve.map((item) => item.table).concat(sel.extraSilken));
        coins += tables.size;
      }
      body.append(el("div", "ts-serve-total", say("本次收入 " + coins + " 枚铜钱", "You will earn " + coins + " coin(s)")));
      body.append(trayConfirm("confirm-serve", say("上菜", "Serve"), true));
    } else if (stage === "checkout") {
      player.tables.forEach((table) => {
        if (!table.unlocked) return;
        const guests = table.seats.filter(Boolean);
        if (!guests.length) return;
        const row = el("div", "ts-serve-row");
        const state = sel.checkout[table.index] || { clean: false, objective: null };
        const clean = el("button", "ts-btn is-toggle", say("清理桌 " + (table.index + 1), "Clear table " + (table.index + 1)));
        clean.type = "button";
        clean.dataset.tsClean = String(table.index);
        clean.setAttribute("aria-pressed", state.clean ? "true" : "false");
        row.append(clean);
        const tips = guests.filter((seat) => seat.tip).length;
        if (tips) row.append(coinsNode(tips));
        const served = tableServed(table);
        const options = (player.objectives || []).filter((item) => !item.done
          && item.requirement.every((dish) => served.has(dish)));
        if (state.clean && options.length) {
          const select = el("select", "ts-btn");
          select.dataset.tsObjective = String(table.index);
          select.append(new Option(say("不完成目标", "No Objective"), ""));
          options.forEach((item) => select.append(new Option(
            say("完成：" + item.requirement.map(dishName).join("+"), "Complete: " + item.requirement.map(dishName).join("+")), String(item.card))));
          select.value = state.objective != null ? String(state.objective) : "";
          row.append(select);
        }
        body.append(row);
      });
      body.append(el("p", "ts-tray-note", say("清理餐桌会把顾客退回袋中，并收取小费。每桌最多完成一张招牌目标。",
        "Clearing a table returns its customers to the bag and collects tips. Each table completes at most one Restaurant Objective.")));
      body.append(trayConfirm("confirm-checkout", say("结账", "Checkout"), true));
    } else if (stage === "hire") {
      body.append(el("p", "ts-tray-note", say("点一张市场牌，免费招进休息区。", "Tap a market card to hire it for free into your Rest zone.")));
      if (view.skip_available) body.append(skipButton());
    } else if (stage === "set_objective") {
      body.append(el("p", "ts-tray-note", say("点一张手牌，立成招牌目标。", "Tap a hand card to set it as a Restaurant Objective.")));
      if (view.skip_available) body.append(skipButton());
    } else if (stage === "copy") {
      const row = el("div", "ts-pay-row");
      row.append(el("span", "ts-pay-label", say("复制哪个行动格", "Copy which space")));
      (view.copy_targets || []).forEach((space) => {
        const button = el("button", "ts-btn is-toggle", SPACE_INFO[space].icon + " " + spaceName(space));
        button.type = "button";
        button.dataset.tsCopy = space;
        button.setAttribute("aria-pressed", sel.copySpace === space ? "true" : "false");
        row.append(button);
      });
      body.append(row);
      if ((view.copy_targets || []).length) body.append(trayConfirm("confirm-copy", say("复制", "Copy"), Boolean(sel.copySpace)));
      else body.append(skipButton());
    } else if (stage === "rest_buy") {
      const cost = sel.buy.reduce((sum, index) => sum + (view.market[index] ? view.market[index].price : 0), 0);
      const row = el("div", "ts-pay-row");
      row.append(el("span", "ts-pay-label", say("已选 " + sel.buy.length + " 张", "Selected " + sel.buy.length)));
      row.append(coinsNode(cost));
      row.append(el("span", "", say("你有 " + player.coins + " 枚铜钱", "You have " + player.coins + " coin(s)")));
      body.append(row);
      body.append(el("p", "ts-tray-note", say("点市场牌选择要买的牌，再确认。买来的牌先放进休息区。",
        "Tap market cards to select them, then confirm. Bought cards go to your Rest zone.")));
      body.append(trayConfirm("confirm-rest-buy", say("确认购买", "Confirm purchase"), cost <= player.coins));
    } else if (stage === "rest_discard") {
      const excess = Math.max(0, (player.hand || []).length - 6);
      body.append(el("p", "ts-tray-note", say("点手牌选择要弃回休息区的牌，需要弃 " + excess + " 张。",
        "Tap hand cards to return them to the Rest zone. Discard " + excess + " card(s).")));
      body.append(trayConfirm("confirm-rest-discard", say("弃牌", "Discard"), sel.discard.length === excess));
    } else if (stage === "after_action") {
      const actions = el("div", "ts-tray-actions");
      const end = el("button", "ts-btn is-primary", say("结束回合", "End turn"));
      end.type = "button";
      end.dataset.tsAction = "end-turn";
      explain(end, "end_turn");
      actions.append(end);
      body.append(actions);
    }
    tray.append(body);
  }

  function skipButton() {
    const row = el("div", "ts-tray-actions");
    const skip = el("button", "ts-btn", say("跳过这个行动", "Skip this action"));
    skip.type = "button";
    skip.dataset.tsAction = "skip-action";
    explain(skip, "confirm");
    row.append(skip);
    return row;
  }

  /* ------------------------------------------------------------------ *
   * Selection helpers
   * ------------------------------------------------------------------ */
  function preselectServe() {
    const player = me();
    if (!player) return;
    const tokens = dishTokens(player);
    const used = {};
    player.tables.forEach((table) => {
      if (!table.unlocked) return;
      table.seats.forEach((seat, seatIndex) => {
        if (!seat) return;
        seat.order.forEach((dish) => {
          if (seat.served.includes(dish)) return;
          if ((used[dish] || 0) < (tokens[dish] || 0)) {
            used[dish] = (used[dish] || 0) + 1;
            sel.serve.push({ table: table.index, seat: seatIndex, dish });
          }
        });
      });
    });
  }

  function preselectCheckout() {
    const player = me();
    if (!player) return;
    const used = new Set();
    player.tables.forEach((table) => {
      if (!table.unlocked) return;
      const guests = table.seats.filter(Boolean);
      if (!guests.length) return;
      const served = tableServed(table);
      const match = (player.objectives || []).find((item) => !item.done && !used.has(item.card)
        && item.requirement.every((dish) => served.has(dish)));
      if (match) used.add(match.card);
      sel.checkout[table.index] = { clean: true, objective: match ? match.card : null };
    });
  }

  function ensureSelection() {
    if (!view || !myTurn()) { sel = null; lastStageKey = ""; return; }
    const key = view.turn_number + ":" + view.stage;
    if (key === lastStageKey && sel) return;
    lastStageKey = key;
    sel = {
      space: null, sources: [], src: [], card: null, marketIndex: null, extra: 0, pendingTile: null,
      placements: [], serve: [], market: null, extraSilken: [], checkout: {}, buy: [], discard: [],
      swap: false, extraDish: null, copySpace: null
    };
    const player = me();
    if (view.stage === "serve") preselectServe();
    if (view.stage === "checkout") preselectCheckout();
    if (view.stage === "seat_draw") sel.sources = hatSources(player, []);
  }

  function selectSpace(space) {
    const option = (view.move_options || []).find((item) => item.space === space);
    if (!option || !option.legal) {
      const node = panel.querySelector('[data-ts-space="' + space + '"]');
      if (node && option && option.reason) showTipText(node, option.reason, true);
      return;
    }
    sel.space = space;
    sel.sources = hatSources(me(), []);
    sel.src = autoSelect(expandCost(option.cost), sel.sources);
    render();
  }

  function selectHandCard(cardId) {
    if (!sel) return;
    if (view.stage === "rest_discard") {
      const index = sel.discard.indexOf(cardId);
      if (index >= 0) sel.discard.splice(index, 1); else sel.discard.push(cardId);
      render();
      return;
    }
    if (view.stage === "set_objective") {
      sel.card = cardId;
      render();
      return;
    }
    if (view.stage === "upgrade") {
      const card = cardInfo(cardId);
      if (!card) return;
      sel.card = cardId;
      sel.sources = hatSources(me(), [cardId]);
      sel.src = autoSelect(expandCost(card.upgrade.cost.hats || {}), sel.sources);
      render();
    }
  }

  function clickSeat(seatKey) {
    if (!sel || view.stage !== "seat_place") return;
    const [table, seat] = seatKey.split(":").map(Number);
    const player = me();
    const tableInfo = player.tables[table];
    if (!tableInfo || !tableInfo.unlocked || tableInfo.seats[seat]) return;
    const existing = sel.placements.findIndex((item) => item.table === table && item.seat === seat);
    if (existing >= 0) { sel.placements.splice(existing, 1); render(); return; }
    if (sel.pendingTile == null) return;
    sel.placements = sel.placements.filter((item) => item.tile !== sel.pendingTile);
    sel.placements.push({ tile: sel.pendingTile, table, seat });
    sel.pendingTile = null;
    render();
  }

  function placeAll() {
    const player = me();
    const free = [];
    player.tables.forEach((table) => {
      if (!table.unlocked) return;
      table.seats.forEach((seat, seatIndex) => {
        if (!seat && !sel.placements.some((item) => item.table === table.index && item.seat === seatIndex)) {
          free.push({ table: table.index, seat: seatIndex });
        }
      });
    });
    (view.pending_tiles || []).forEach((tile) => {
      if (sel.placements.some((item) => item.tile === tile.id)) return;
      const spot = free.shift();
      if (spot) sel.placements.push({ tile: tile.id, table: spot.table, seat: spot.seat });
    });
    sel.pendingTile = null;
    render();
  }

  /* ------------------------------------------------------------------ *
   * Actions
   * ------------------------------------------------------------------ */
  function send(action) {
    if (sending) return;
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => { sending = false; render(); }, 2500);
    sel = null;
    lastStageKey = "";
    render();
    if (typeof sendAction === "function") sendAction(action);
  }

  function handleAction(name, node) {
    if (!view) return;
    if (name === "tray-toggle") { trayCollapsed = !trayCollapsed; render(); return; }
    if (name === "cancel-select") { if (sel) { sel.card = null; sel.space = null; sel.marketIndex = null; sel.copySpace = null; } render(); return; }
    if (name === "confirm-end") { send({ type: "confirm_end" }); return; }
    if (name === "play-again") { send({ type: "play_again" }); return; }
    if (name === "end-turn") { if (canAct()) send({ type: "end_turn" }); return; }
    if (name === "skip-action") { if (canAct()) send({ type: "skip_action" }); return; }
    if (name.startsWith("confirm-town:")) { if (canAct()) send({ type: "complete_objective", kind: "town", id: name.split(":")[1] }); return; }
    if (name.startsWith("confirm-player:")) { if (canAct()) send({ type: "complete_objective", kind: "player", id: name.split(":")[1] }); return; }
    if (!canAct() || !sel) return;
    if (name === "confirm-move" && sel.space) {
      const option = (view.move_options || []).find((item) => item.space === sel.space);
      const requirements = expandCost(option ? option.cost : {});
      if (!payValid(requirements, sel.sources)) return;
      send({ type: "move", space: sel.space, pay: payFromSelection(sel.sources, sel.src) });
    } else if (name === "confirm-upgrade" && sel.card != null) {
      const card = cardInfo(sel.card);
      if (!card) return;
      const requirements = expandCost(card.upgrade.cost.hats || {});
      if (!payValid(requirements, sel.sources)) return;
      const pay = payFromSelection(sel.sources, sel.src);
      pay.coins = card.upgrade.cost.coins || 0;
      pay.dishes = Object.assign({}, card.upgrade.cost.dishes || {});
      send({ type: "upgrade", card: sel.card, pay });
    } else if (name === "confirm-set-objective" && sel.card != null) {
      send({ type: "set_objective", card: sel.card });
    } else if (name === "confirm-hire" && sel.marketIndex != null) {
      send({ type: "hire", index: sel.marketIndex });
    } else if (name === "produce-swap") {
      sel.swap = !sel.swap; render();
    } else if (name.startsWith("produce-extra:")) {
      const value = name.split(":")[1];
      sel.extraDish = value || null; render();
    } else if (name === "confirm-produce") {
      send({ type: "produce", silken_as_tofu: Boolean(sel.swap), extra_dish: sel.extraDish });
    } else if (name.startsWith("seat-extra:")) {
      sel.extra = Number(name.split(":")[1]);
      sel.src = autoSelect(new Array(sel.extra).fill("waiter"), sel.sources);
      render();
    } else if (name === "confirm-seat-draw") {
      const requirements = new Array(sel.extra).fill("waiter");
      if (!payValid(requirements, sel.sources)) return;
      send({ type: "seat_draw", extra: sel.extra, pay: payFromSelection(sel.sources, sel.src) });
    } else if (name === "place-all") {
      placeAll();
    } else if (name === "confirm-seat-place") {
      send({ type: "seat_place", placements: sel.placements.map((item) => ({ tile: item.tile, table: item.table, seat: item.seat })) });
    } else if (name === "confirm-serve") {
      send({ type: "serve", items: sel.serve, market: sel.market, extra_silken: sel.extraSilken });
    } else if (name === "confirm-checkout") {
      const tables = Object.entries(sel.checkout).filter(([, value]) => value.clean)
        .map(([index, value]) => ({ index: Number(index), objective: value.objective != null ? value.objective : null }));
      send({ type: "checkout", tables });
    } else if (name === "confirm-copy" && sel.copySpace) {
      send({ type: "copy", space: sel.copySpace });
    } else if (name === "confirm-rest-buy") {
      send({ type: "rest_buy", buy: sel.buy.slice() });
    } else if (name === "confirm-rest-discard") {
      send({ type: "rest_discard", discard: sel.discard.slice() });
    }
  }

  /* ------------------------------------------------------------------ *
   * Tooltip
   * ------------------------------------------------------------------ */
  function hideTip() {
    const box = byId("Tooltip");
    if (box) box.classList.add("hidden");
    clearTimeout(tipTimer);
  }

  function showTipText(node, text, sticky) {
    const box = byId("Tooltip");
    if (!box || !text) return;
    box.textContent = text;
    box.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - boxRect.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - boxRect.width - 8));
    let top = rect.top - boxRect.height - 6;
    if (top < 8) top = rect.bottom + 6;
    box.style.left = left + "px";
    box.style.top = top + "px";
    clearTimeout(tipTimer);
    if (sticky) tipTimer = setTimeout(hideTip, 3000);
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */
  let lastTrayKey = "";
  let lastPointerType = "mouse";
  let downPoint = null;
  panel.addEventListener("pointerdown", (event) => {
    lastPointerType = event.pointerType || "mouse";
    downPoint = { x: event.clientX, y: event.clientY };
  }, true);
  // A touch that turned into a scroll or drag must not select or confirm anything.
  panel.addEventListener("click", (event) => {
    const moved = !!downPoint && event.detail > 0
      && Math.hypot(event.clientX - downPoint.x, event.clientY - downPoint.y) > 12;
    downPoint = null;
    if (moved) { event.stopPropagation(); event.preventDefault(); }
  }, true);
  panel.addEventListener("click", (event) => {
    const action = event.target.closest("[data-ts-action]");
    if (action) { handleAction(action.dataset.tsAction, action); return; }
    const tabButton = event.target.closest(".ts-tabs button[data-ts-tab]");
    if (tabButton) { tab = tabButton.dataset.tsTab; renderTabs(); return; }
    const payChip = event.target.closest("[data-ts-pay]");
    if (payChip && sel) {
      const index = Number(payChip.dataset.tsPay);
      const at = sel.src.indexOf(index);
      if (at >= 0) sel.src.splice(at, 1); else sel.src.push(index);
      render();
      return;
    }
    const space = event.target.closest("[data-ts-space]");
    if (space) {
      if (myTurn() && view.stage === "move") selectSpace(space.dataset.tsSpace);
      else showTipText(space, space.dataset.tsTip || "", true);
      return;
    }
    const hand = event.target.closest("[data-ts-hand]");
    if (hand) { selectHandCard(Number(hand.dataset.tsHand)); return; }
    const market = event.target.closest("[data-ts-market]");
    if (market && sel) {
      const index = Number(market.dataset.tsMarket);
      if (view.stage === "hire") { sel.marketIndex = index; render(); }
      else if (view.stage === "rest_buy") {
        const at = sel.buy.indexOf(index);
        if (at >= 0) sel.buy.splice(at, 1); else sel.buy.push(index);
        render();
      } else showTipText(market, market.dataset.tsTip || "", true);
      return;
    }
    const seat = event.target.closest("[data-ts-seat]");
    if (seat && seat.classList.contains("is-clickable")) { clickSeat(seat.dataset.tsSeat); return; }
    const tileChip = event.target.closest("[data-ts-tile]");
    if (tileChip && sel) {
      const tileId = Number(tileChip.dataset.tsTile);
      const placed = sel.placements.findIndex((item) => item.tile === tileId);
      if (placed >= 0) sel.placements.splice(placed, 1);
      sel.pendingTile = sel.pendingTile === tileId ? null : tileId;
      render();
      return;
    }
    const serveToggle = event.target.closest("[data-ts-serve]");
    if (serveToggle && sel) {
      const [table, seatIndex, dish] = serveToggle.dataset.tsServe.split(":");
      const entry = { table: Number(table), seat: Number(seatIndex), dish };
      const at = sel.serve.findIndex((item) => item.table === entry.table && item.seat === entry.seat && item.dish === dish);
      if (at >= 0) sel.serve.splice(at, 1); else sel.serve.push(entry);
      render();
      return;
    }
    const marketDish = event.target.closest("[data-ts-market-dish]");
    if (marketDish && sel) {
      sel.market = sel.market === marketDish.dataset.tsMarketDish ? null : marketDish.dataset.tsMarketDish;
      render();
      return;
    }
    const extraSilken = event.target.closest("[data-ts-extra-silken]");
    if (extraSilken && sel) {
      const index = Number(extraSilken.dataset.tsExtraSilken);
      const at = sel.extraSilken.indexOf(index);
      if (at >= 0) sel.extraSilken.splice(at, 1); else sel.extraSilken.push(index);
      render();
      return;
    }
    const cleanToggle = event.target.closest("[data-ts-clean]");
    if (cleanToggle && sel) {
      const index = Number(cleanToggle.dataset.tsClean);
      const current = sel.checkout[index] || { clean: false, objective: null };
      sel.checkout[index] = { clean: !current.clean, objective: current.objective };
      render();
      return;
    }
    const copyTarget = event.target.closest("[data-ts-copy]");
    if (copyTarget && sel) { sel.copySpace = copyTarget.dataset.tsCopy; render(); return; }
    const tipNode = event.target.closest("[data-ts-tip]");
    if (tipNode) {
      if (lastPointerType !== "mouse") showTipText(tipNode, tipNode.dataset.tsTip, true);
      return;
    }
    if (sel && !event.target.closest(".ts-tray") && !event.target.closest(".ts-mask")) {
      sel.card = null;
      sel.space = null;
      sel.marketIndex = null;
      sel.copySpace = null;
      render();
    }
  });
  panel.addEventListener("change", (event) => {
    const select = event.target.closest("[data-ts-objective]");
    if (!select || !sel) return;
    const index = Number(select.dataset.tsObjective);
    const current = sel.checkout[index] || { clean: true, objective: null };
    sel.checkout[index] = { clean: true, objective: select.value ? Number(select.value) : null };
    render();
  });
  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const node = event.target.closest("[data-ts-tip]");
    if (node) showTipText(node, node.dataset.tsTip, false);
  });
  panel.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.classList.contains("hidden")) return;
    if (explainWidget) explainWidget.exit();
    hideTip();
    if (sel) { sel.card = null; sel.space = null; sel.marketIndex = null; sel.copySpace = null; render(); }
  }, true);
  document.addEventListener("obg:help-lang", () => { if (view) render(); });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  /* ------------------------------------------------------------------ *
   * Hint
   * ------------------------------------------------------------------ */
  function hintModel() {
    const items = [];
    const notes = [];
    if (!view) return { summary: say("等待开局。", "Waiting for the first deal."), items, notes };
    if (view.game_over) {
      return {
        summary: say("本局已结束。", "The game is over."),
        items: [{ priority: 1, title: say("查看终局结算", "Review the final scoring"),
          reasons: [say("先看自己和其他人的目标牌明细，再点确认结算。", "Check each player's Objective breakdown, then confirm the results.")] }],
        notes
      };
    }
    if (!myTurn()) {
      return {
        summary: say("现在轮到 " + nameOf(view.current_turn) + "。", "It is " + nameOf(view.current_turn) + "'s turn."),
        items: [
          { priority: 1, title: say("先看城镇目标", "Check the Town Objectives"),
            reasons: [say("看看自己离哪一张最近，下回合朝那个方向升级。", "See which one you are closest to and plan upgrades toward it.")] },
          { priority: 2, title: say("整理手牌用途", "Plan your hand"),
            reasons: [say("每张牌都能当帽子、升级或招牌目标，先想好哪些牌要留下来完成目标。", "Each card can be a hat, an upgrade or an Objective. Decide which cards you need for your goals.")] }
        ],
        notes
      };
    }
    const player = me();
    if ((view.available_objectives || []).length) {
      items.push({ priority: 1, title: say("先完成已满足的目标牌", "Complete the Objectives you already meet"),
        reasons: [say("完成目标不花行动，现在就把它翻面拿分。", "Completing an Objective does not cost your action, so score it now.")] });
    }
    if (view.stage === "move") {
      const plan = planSpace();
      items.push({ priority: items.length + 1, title: say("建议去：" + spaceName(plan), "Suggested space: " + spaceName(plan)),
        reasons: [planReason(plan)] });
      items.push({ priority: items.length + 1, title: say("付帽子时先看手牌", "Check your hand before paying"),
        reasons: [say("用帽子标记付钱更划算，手牌留着立目标和升级。只有大师帽能付任何费用。",
          "Paying with hat tokens is usually better because cards are worth more as upgrades or Objectives. Only a Master hat pays any cost.")] });
    } else {
      items.push({ priority: items.length + 1, title: trayTitle(), reasons: [promptText()] });
    }
    if (player && (player.hand || []).length === 0) {
      notes.push(say("手里没有牌了，去招聘或休息买牌。", "Your hand is empty. Hire or buy cards during Rest."));
    }
    return { summary: say("下面按优先级列出你现在该做的事。", "Here is what to do now, in priority order."), items, notes };
  }

  function planSpace() {
    const player = me();
    if (!player) return "rest";
    const reqs = (player.objectives || []).filter((item) => !item.done).map((item) => item.requirement);
    const unlocked = player.tables.filter((table) => table.unlocked);
    for (const table of unlocked) {
      const served = tableServed(table);
      if (reqs.some((req) => req.every((dish) => served.has(dish)))) return "checkout";
    }
    const tokens = dishTokens(player);
    for (const table of unlocked) {
      const reach = tableServed(table);
      table.seats.forEach((seat) => { if (seat) seat.order.forEach((dish) => reach.add(dish)); });
      for (const req of reqs) {
        if (req.every((dish) => reach.has(dish))) {
          const missing = req.filter((dish) => !tableServed(table).has(dish));
          if (missing.every((dish) => (tokens[dish] || 0) > 0)) return "serve";
          if (player.dish_flags.some((flag) => !flag.token)) return "produce";
        }
      }
    }
    if (!reqs.length && (player.hand || []).length) return "set_objective";
    const freeSeats = unlocked.some((table) => table.seats.some((seat) => !seat));
    if (freeSeats) return "seat";
    if (unlocked.some((table) => table.seats.some(Boolean))) return "checkout";
    if (player.dish_flags.some((flag) => !flag.token)) return "produce";
    return "rest";
  }

  function planReason(plan) {
    const reasons = {
      checkout: say("有餐桌已经上够了目标需要的菜品，结账就能完成招牌目标并收小费。", "A table has already been served the dishes an Objective needs. Checkout completes it and collects tips."),
      serve: say("有顾客点了目标需要的菜品，而且你手里有对应豆品，上菜后就能结账拿分。", "A seated customer ordered what your Objective needs and you hold the dish. Serve, then check out to score."),
      produce: say("豆品旗空着，先把豆品补满，才有东西上菜。", "Your dish flags are empty. Refill them so you have dishes to serve."),
      seat: say("餐桌还有空座，先接客才能上菜。没有合适的顾客时可以先结账换一批。", "You have free seats. Seat customers so you can serve. If the orders are wrong, check out to cycle them."),
      set_objective: say("你还没有招牌目标。立一张条件能生产出来的牌，之后围绕它接客上菜。", "You have no Restaurant Objective yet. Set a card whose dishes you can produce, then seat and serve toward it."),
      upgrade: say("手牌里有付得起的升级，先把店铺做起来。", "You can afford an upgrade in hand. Grow your shop first."),
      rest: say("帽子或手牌快用完了。休息会补满帽子、买牌并把手牌补回 6 张以内。", "You are low on hats or cards. Rest refills hats, lets you buy cards and returns your hand to 6 cards."),
      hire: say("市场里有你需要的牌，招聘可以免费拿一张。", "The market has a card you want. Hire takes one for free."),
      copy: say("别的玩家占着你想要的行动格，用蒲扇复制它。", "Another player occupies the space you want. Copy it with the Leaf Fan.")
    };
    return reasons[plan] || say("按当前局势，这是最直接的一步。", "Given the current board, this is the most direct step.");
  }

  function hintMarkup() {
    const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (character) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
    ));
    const model = hintModel();
    const items = model.items.map((item) =>
      '<li class="ts-hint-item"><span class="ts-hint-priority">' + esc(item.priority) + "</span>"
      + '<div class="ts-hint-content"><h3>' + esc(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
      + "</div></li>").join("");
    return '<p class="ts-hint-summary">' + esc(model.summary) + "</p>"
      + '<ol class="ts-hint-list">' + items + "</ol>"
      + model.notes.map((note) => '<p class="ts-hint-note">' + esc(note) + "</p>").join("");
  }

  /* ------------------------------------------------------------------ *
   * Help, Explain, Hint
   * ------------------------------------------------------------------ */
  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(TOFU_SHIFU_HELP);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-tofu-shifu-explain",
      explanations: TOFU_SHIFU_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#tofuShifuHelpBtn", "#tofuShifuExplainBtn", "#tofuShifuHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "ts-hint-dialog",
        onOpen: () => {
          if (explainWidget) explainWidget.exit();
          if (helpWidget) helpWidget.close();
          hideTip();
        },
        render: () => hintMarkup()
      });
    }
    const hintButton = byId("HintBtn");
    if (hintButton) hintButton.addEventListener("click", () => hintWidget && hintWidget.open());
    const helpButton = byId("HelpBtn");
    if (helpButton) helpButton.addEventListener("click", () => {
      if (hintWidget) hintWidget.close();
      if (explainWidget) explainWidget.exit();
      helpWidget.open();
    });
    const explainButton = byId("ExplainBtn");
    if (explainButton) explainButton.addEventListener("click", () => explainWidget && explainWidget.toggle());
  }

  /* ------------------------------------------------------------------ *
   * Main render and socket wiring
   * ------------------------------------------------------------------ */
  function render() {
    if (!byId("Status")) return;
    ensureSelection();
    renderStatus();
    byId("Prompt").textContent = promptText();
    panel.classList.toggle("is-your-turn", Boolean(view && myTurn() && !view.game_over));
    const controls = document.getElementById("roomControlsPanel");
    if (controls) controls.classList.toggle("tofu-shifu-turn", Boolean(view && myTurn() && connected() && !view.game_over));
    if (!view) return;
    syncTab();
    renderTabs();
    renderSpaces();
    renderMarket();
    renderTown();
    renderMe();
    renderHand();
    renderPlayers();
    renderLog();
    renderFinal();
    // Picking an item must not scroll the tray's choice list back to the top.
    const tray = byId("Tray");
    const trayKey = view.turn_number + ":" + view.stage + ":" + (trayCollapsed ? "closed" : "open");
    const trayScroll = trayKey === lastTrayKey ? tray.scrollTop : 0;
    renderTray();
    if (trayScroll) tray.scrollTop = trayScroll;
    lastTrayKey = trayKey;
    if (explainWidget) explainWidget.refresh();
  }

  function clearState() {
    view = null;
    sending = false;
    sel = null;
    lastStageKey = "";
    lastTrayKey = "";
    clearTimeout(sendTimer);
    if (explainWidget) explainWidget.exit();
    if (hintWidget) hintWidget.close();
    hideTip();
    ["Spaces", "Market", "Town", "Me", "Hand", "Players", "Log", "Final", "Tray"].forEach((suffix) => {
      const node = byId(suffix);
      if (node) node.replaceChildren();
    });
    byId("Final").classList.add("hidden");
    byId("Tray").classList.add("hidden");
    panel.classList.remove("is-your-turn");
    const controls = document.getElementById("roomControlsPanel");
    if (controls) controls.classList.remove("tofu-shifu-turn");
    renderStatus();
    byId("Prompt").textContent = promptText();
  }

  window.renderTofuShifuGameState = (data) => {
    if (!data || !data.view || data.view.game_id !== GAME_ID) return;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) return;
    if (data.room_id && typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id !== data.room_id) return;
    const previousStage = view ? view.turn_number + ":" + view.stage : "";
    view = data.view;
    sending = false;
    clearTimeout(sendTimer);
    if (previousStage !== view.turn_number + ":" + view.stage) { sel = null; lastStageKey = ""; }
    hideTip();
    render();
    if (hintWidget) hintWidget.refresh();
  };
  window.clearTofuShifuState = clearState;
  window.showTofuShifuHeaderActions = (visible) => {
    if (header) header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };

  window.getTofuShifuConfig = () => {
    const select = document.getElementById("tofuShifuTarget");
    const value = Number(select && select.value);
    return { objectives_to_win: Number.isFinite(value) && value >= 5 && value <= 12 ? value : 8 };
  };

  function syncConfigBox() {
    const box = document.getElementById("tofuShifuConfigBox");
    if (!box) return;
    const show = Boolean(typeof currentRoomState !== "undefined" && currentRoomState
      && typeof currentGameType !== "undefined" && currentGameType === GAME_ID
      && currentRoomState.status === "lobby");
    box.classList.toggle("hidden", !show);
    box.setAttribute("aria-hidden", (!show).toString());
  }

  function sync() {
    if (typeof socket !== "undefined") {
      socket.on("room:state", (state) => {
        if (state && state.game_type === GAME_ID && state.status === "lobby") clearState();
        syncConfigBox();
      });
      socket.on("system:error", () => {
        sending = false;
        clearTimeout(sendTimer);
        render();
      });
      socket.on("disconnect", () => {
        sending = false;
        hideTip();
      });
      socket.on("connect", () => { if (view) render(); });
    }
    syncConfigBox();
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID) {
      window.renderTofuShifuGameState(lastGameStatePayload);
    }
  }

  initHelpExplainHint();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();

