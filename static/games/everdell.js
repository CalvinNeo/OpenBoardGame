/* Everdell (仙境幽谷) — board UI.
 * Reads the public view from the server and renders the valley, meadow, hand,
 * cities, the pending-choice sheet and the final scores. Every decision is
 * made in place: tap a target, then confirm on the mask that covers it.
 */
(function () {
  "use strict";

  const GAME_ID = "everdell";
  const EXPLAIN_ATTR = "data-edl-explain";
  const TIP_ATTR = "data-edl-tip";
  const RES = ["twig", "resin", "pebble", "berry"];
  const RES_ICON = { twig: "🌿", resin: "🔶", pebble: "⚪", berry: "🍇" };
  const SEASON_ICON = { winter: "❄️", spring: "🌱", summer: "☀️", autumn: "🍂" };
  const SEASON_TEXT = {
    winter: { zh: "冬", en: "Winter" },
    spring: { zh: "春", en: "Spring" },
    summer: { zh: "夏", en: "Summer" },
    autumn: { zh: "秋", en: "Autumn" }
  };
  const KIND_ICON = { critter: "🐾", construction: "🏠" };
  const MARKERS = ["●", "◆", "▲", "■"];
  const MARKER_COLORS = ["#2f6fd0", "#c2410c", "#2f9e5b", "#8b4fc9"];
  const GROUP_TEXT = {
    basic: { zh: "基础地点", en: "Basic locations" },
    forest: { zh: "森林", en: "Forest" },
    haven: { zh: "避风港", en: "Haven" },
    journey: { zh: "旅程", en: "Journeys" }
  };
  const I18N = {
    valley: { zh: "河谷", en: "Valley" },
    meadow: { zh: "草地", en: "Meadow" },
    hand: { zh: "手牌", en: "Hand" },
    city: { zh: "我的城市", en: "My city" },
    others: { zh: "对手的开放目的地", en: "Open destinations" },
    log: { zh: "日志", en: "History" }
  };
  const VISIT_REASON = {
    no_workers: { zh: "没有可用工人", en: "No workers available" },
    not_in_game: { zh: "本局没有这个地点", en: "Not in this game" },
    autumn_only: { zh: "旅程只在秋季可用", en: "Journeys are available in Autumn only" },
    occupied: { zh: "这里已经有工人了", en: "Already occupied" },
    already_visited: { zh: "你已经派过工人来这里", en: "You already have a worker here" },
    already_achieved: { zh: "这个事件已经被达成", en: "This Event has already been achieved" },
    requirements_not_met: { zh: "还没有满足达成条件", en: "Requirements not met yet" },
    not_found: { zh: "找不到这个地点", en: "Location not found" },
    not_a_destination: { zh: "这不是可以派工人的目的地", en: "Not a destination" },
    not_open: { zh: "这个目的地不对对手开放", en: "Not open to opponents" },
    not_enough_cards: { zh: "手牌不够", en: "Not enough cards in hand" },
    city_empty: { zh: "城市里没有其他可以弃掉的牌", en: "No other card in the city to discard" },
    no_cards: { zh: "牌库和弃牌堆都是空的", en: "No cards to reveal" },
    not_enough_resources: { zh: "资源不够", en: "Not enough resources" },
    store_empty: { zh: "仓库里没有资源", en: "Nothing stored in the Storehouse" },
    bad_target: { zh: "不能派工人到这里", en: "Cannot place a worker here" }
  };
  const PLAY_REASON = {
    city: { zh: "城市放不下：已满 15 格，或已经有这张唯一牌", en: "No room in your city, or you already have this unique card" },
    cost: { zh: "资源不够支付费用", en: "Not enough resources to pay the cost" }
  };

  const EVERDELL_HELP = {
    gameId: GAME_ID,
    title: { zh: "仙境幽谷", en: "Everdell" },
    basic: {
      win: {
        zh: "一年打完、所有人都结束后，总分最高的人获胜。分数来自城市里的牌、分数指示物(⭐)、繁荣牌的加分、旅程和事件。",
        en: "When everyone has finished the year, the highest total wins. Points come from the cards in your city, point tokens(⭐), Prosperity bonuses, Journeys and Events."
      },
      turn: {
        zh: "轮到你时只做一件事：派 1 个工人去地点或事件、打出 1 张牌，或者在本季工人全部派出后准备换季。秋季可以随时结束本局。",
        en: "On your turn do exactly one thing: place 1 worker on a location or Event, play 1 card, or Prepare for Season once all your workers are used. In Autumn you may finish at any time."
      },
      key: {
        zh: "全年只有 6 个工人，所以每一季要先想清楚要拿什么资源、打什么牌，再决定工人去哪里。",
        en: "You only get 6 workers all year, so decide what resources and cards you need this season before placing anyone."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "一局怎么进行", en: "How a game runs" },
        html: {
          zh: "<h3>四季</h3><p>一局从冬季开始，依次经过冬、春、夏、秋。每位玩家轮流行动，轮到自己时做一件事。</p><table><thead><tr><th>季节</th><th>新工人</th><th>换季奖励</th></tr></thead><tbody><tr><th>冬(❄️)</th><td>开局 2 个</td><td>无</td></tr><tr><th>春(🌱)</th><td>+1</td><td>激活全部生产牌</td></tr><tr><th>夏(☀️)</th><td>+1</td><td>可从草地拿最多 2 张牌</td></tr><tr><th>秋(🍂)</th><td>+2</td><td>激活全部生产牌</td></tr></tbody></table><h3>换季</h3><p>本季工人全部派出后才能换季。换季时收回所有工人，但旅程、墓地、修道院上的工人永久留下。</p><h3>结束</h3><p>秋季可以随时宣布结束本局。等所有人都结束后进入终局计分。</p>",
          en: "<h3>Four seasons</h3><p>A game starts in Winter and runs through Spring, Summer and Autumn. Players take turns, and each turn is one action.</p><table><thead><tr><th>Season</th><th>New workers</th><th>Season bonus</th></tr></thead><tbody><tr><th>Winter(❄️)</th><td>2 at the start</td><td>None</td></tr><tr><th>Spring(🌱)</th><td>+1</td><td>Activate all Production cards</td></tr><tr><th>Summer(☀️)</th><td>+1</td><td>Take up to 2 Meadow cards</td></tr><tr><th>Autumn(🍂)</th><td>+2</td><td>Activate all Production cards</td></tr></tbody></table><h3>Changing seasons</h3><p>You may Prepare for Season only after every worker has been placed. All workers come back, except those on Journeys, the Cemetery and the Monastery, which stay for good.</p><h3>Ending the game</h3><p>In Autumn you may finish at any time. Final scoring begins once everyone has finished.</p>"
        }
      },
      {
        id: "actions",
        label: { zh: "每回合的行动", en: "Actions" },
        html: {
          zh: "<h3>派工人</h3><p>把 1 个工人放到河谷的基础地点、森林地点、事件、旅程，或城市里的目的地上，立刻执行那里的效果。</p><ul><li>独占地点同时只能有 1 个工人。</li><li>共享地点可以放任意多个工人，同一个人也可以重复派。</li><li>森林地点在 2 到 3 人局只有 1 格，4 人局有 2 格，同一个人不能占 2 格。</li></ul><h3>打牌</h3><p>从手牌或草地打出 1 张牌放进自己的城市，支付左上角的费用，并立刻结算「打出时」的效果。</p><h3>准备换季</h3><p>只有本季工人用完后才能选。换季后拿到新工人和季节奖励。</p>",
          en: "<h3>Place a worker</h3><p>Put 1 worker on a basic location, a Forest location, an Event, a Journey, or a destination in a city, then resolve that place at once.</p><ul><li>An exclusive location holds only 1 worker at a time.</li><li>A shared location holds any number of workers, even several from the same player.</li><li>A Forest location has 1 spot in 2 to 3 player games and 2 spots in 4 player games, and one player may not take both.</li></ul><h3>Play a card</h3><p>Play 1 card from your hand or the Meadow into your city, pay the cost at the top left, and resolve its When Played effect.</p><h3>Prepare for Season</h3><p>Available only when all your workers are placed. You gain new workers and the season bonus.</p>"
        }
      },
      {
        id: "cards",
        label: { zh: "卡牌与城市", en: "Cards and your city" },
        html: {
          zh: "<h3>卡面分区</h3><ul><li>左上角是费用：树枝(🌿)、树脂(🔶)、鹅卵石(⚪)、浆果(🍇)，或免费。</li><li>右上角是基础分(⭐)。</li><li>顶部色带表示类型：旅行者(绿色)、生产(棕色)、目的地(红色)、治理(蓝色)、繁荣(紫色)。</li><li>底部图标表示类别：小动物(🐾)或建造物(🏠)，旁边会标出「唯一」或「开放」。</li></ul><h3>城市</h3><p>城市最多 15 格。唯一牌每种只能有 1 张。漫游者不占格位，丈夫和妻子共用一格。</p><h3>配对免费</h3><p>每张小动物都有对应的建造物。城市里已经有那张建造物时，打出这只小动物免费，但那张建造物会被占用一次。</p><h3>草地</h3><p>草地始终有 8 张明牌，任何人都可以从中打出牌。</p>",
          en: "<h3>Reading a card</h3><ul><li>Top left is the cost: twig(🌿), resin(🔶), pebble(⚪), berry(🍇), or free.</li><li>Top right is the base points(⭐).</li><li>The colour band shows the type: Traveler(green), Production(brown), Destination(red), Governance(blue), Prosperity(purple).</li><li>The bottom icon shows Critter(🐾) or Construction(🏠), with tags for Unique and Open.</li></ul><h3>Your city</h3><p>Your city has at most 15 spaces. You may have only one copy of a unique card. The Wanderer takes no space, and Husband and Wife share one.</p><h3>Free pairings</h3><p>Every Critter has a matching Construction. If that Construction is in your city, the Critter is free to play, but the Construction becomes occupied.</p><h3>The Meadow</h3><p>The Meadow always holds 8 face-up cards that anyone may play.</p>"
        }
      },
      {
        id: "valley",
        label: { zh: "河谷与旅程", en: "Valley and Journeys" },
        html: {
          zh: "<h3>基础地点</h3><p>拿资源、抽牌或得分，例如 3 树枝、1 鹅卵石、2 牌加 1 分。</p><h3>森林地点</h3><p>每局随机抽 3 到 4 张，效果通常更强，例如复制地点或获得任意资源。</p><h3>避风港</h3><p>可弃任意数量的手牌，每弃 2 张获得 1 个任意资源。</p><h3>旅程</h3><p>只在秋季可用。派工人去旅程要弃掉与旅程点数相同数量的手牌，工人永久留在那里，终局得到对应分数。5、4、3 分的旅程是独占的，2 分的旅程是共享的。</p><h3>目的地</h3><p>城市里的目的地牌可以派工人去。客栈和邮局是开放的，对手来访时主人得 1 分。</p>",
          en: "<h3>Basic locations</h3><p>Gain resources, cards or points, such as 3 twigs, 1 pebble, or 2 cards plus 1 point.</p><h3>Forest locations</h3><p>3 or 4 random cards each game with stronger effects, such as copying a location or gaining any resources.</p><h3>Haven</h3><p>Discard any number of cards from your hand and gain 1 of any resource for every 2 cards discarded.</p><h3>Journeys</h3><p>Available in Autumn only. A Journey costs that many cards from your hand, the worker stays there for good, and you score those points at the end. The 5, 4 and 3 point Journeys are exclusive, and the 2 point Journey is shared.</p><h3>Destinations</h3><p>Destination cards in a city can be visited. The Inn and the Post Office are open, and their owner gains 1 point when an opponent visits.</p>"
        }
      },
      {
        id: "events",
        label: { zh: "事件", en: "Events" },
        html: {
          zh: "<h3>基础事件</h3><p>城市里某一类型的牌达到要求的数量即可达成，终局 3 分。</p><h3>特殊事件</h3><p>每局随机抽 4 张，条件是城市里同时拥有指定的两张牌。达成时派工人去事件格并立刻结算效果，例如把资源放到事件下面换分。</p><p>事件一旦被某人达成，其他人就不能再达成同一个事件。</p>",
          en: "<h3>Basic Events</h3><p>Reach the required number of cards of one type in your city. Worth 3 points at the end.</p><h3>Special Events</h3><p>4 random cards each game. Each needs two specific cards in your city. Place a worker on the Event and resolve its effect at once, such as placing resources beneath it for points.</p><p>Once an Event is achieved, nobody else can achieve it.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<h3>总分</h3><p>总分 = 城市卡牌基础分 + 分数指示物(⭐) + 繁荣牌加分 + 旅程分 + 事件分。</p><h3>繁荣牌加分</h3><table><thead><tr><th>牌</th><th>加分</th></tr></thead><tbody><tr><th>建筑师</th><td>剩余树脂和鹅卵石之和，最多 6 分</td></tr><tr><th>城堡</th><td>城市里每张非唯一建造物 1 分</td></tr><tr><th>永恒之树</th><td>城市里每张繁荣牌 1 分</td></tr><tr><th>国王</th><td>每张基础事件 1 分，每张特殊事件 2 分</td></tr><tr><th>宫殿</th><td>城市里每张唯一建造物 1 分</td></tr><tr><th>学校</th><td>城市里每张非唯一小动物 1 分</td></tr><tr><th>剧院</th><td>城市里每张唯一小动物 1 分</td></tr><tr><th>妻子</th><td>与丈夫配对时 3 分</td></tr></tbody></table><h3>平局</h3><p>先比谁达成的事件多，再比谁剩下的资源多，仍相同则共享胜利。</p>",
          en: "<h3>Total score</h3><p>Total = base points of city cards + point tokens(⭐) + Prosperity bonuses + Journey points + Event points.</p><h3>Prosperity bonuses</h3><table><thead><tr><th>Card</th><th>Bonus</th></tr></thead><tbody><tr><th>Architect</th><td>Resin plus pebbles left, up to 6</td></tr><tr><th>Castle</th><td>1 per non-unique Construction</td></tr><tr><th>Ever Tree</th><td>1 per Prosperity card</td></tr><tr><th>King</th><td>1 per basic Event, 2 per special Event</td></tr><tr><th>Palace</th><td>1 per unique Construction</td></tr><tr><th>School</th><td>1 per non-unique Critter</td></tr><tr><th>Theatre</th><td>1 per unique Critter</td></tr><tr><th>Wife</th><td>3 when paired with a Husband</td></tr></tbody></table><h3>Ties</h3><p>Most Events achieved wins, then most resources left. If still tied, the victory is shared.</p>"
        }
      },
      {
        id: "ui",
        label: { zh: "界面操作", en: "Using the screen" },
        html: {
          zh: "<h3>派工人与打牌</h3><p>轮到你时，可以去的地方和可以打的牌会高亮。点一下会出现确认蒙版，选好后点「派工人」或「打出」。点空白处或按 Esc 取消。</p><h3>选择窗口</h3><p>卡牌效果需要你做选择时会弹出窗口。可以先点「收起」去看牌桌，再点「展开」回来确认。</p><h3>手机版</h3><p>顶部有三个页签：河谷、牌、城市。桌面端会同时显示全部区域。</p><h3>提示与解释</h3><p>点 Hint(💡) 看当前最值得做的事和理由。点 Explain 后再点任意元素，可以看它的说明。</p>",
          en: "<h3>Placing and playing</h3><p>On your turn the places you can visit and the cards you can play are highlighted. Tap one to cover it with a confirmation mask, then press Place or Play. Tap empty space or press Esc to cancel.</p><h3>Choice window</h3><p>Card effects that need a decision open a window. Press Dock to look at the board, then Expand to come back and confirm.</p><h3>Phones</h3><p>There are three tabs at the top: Valley, Cards, City. On desktop every area is shown at once.</p><h3>Hints and explanations</h3><p>Press Hint(💡) for what to do now and why. Press Explain, then tap any element to read what it does.</p>"
        }
      }
    ]
  };

  const EDL_EXPLANATIONS = {
    status: {
      zh: "状态条：显示轮到谁、当前季节和你的可用工人。右边是换季、结束本局和终局得分按钮。",
      en: "Status bar: whose turn it is, the current season and your available workers. The buttons on the right are Prepare, Finish and Scores."
    },
    prepare_btn: {
      zh: "准备换季：本季工人全部派出后可用。收回工人、进入下一季并获得季节奖励。",
      en: "Prepare for Season: available once every worker is placed. Bring workers back, advance a season and gain its bonus."
    },
    finish_btn: {
      zh: "结束本局：秋季可以随时结束。所有人结束后进入终局计分。",
      en: "Finish: end your game in Autumn. Final scoring starts once everyone has finished."
    },
    results_btn: {
      zh: "终局得分：打开计分表，查看每位玩家每一项的得分。",
      en: "Scores: open the final table with every player's scoring lines."
    },
    players: {
      zh: "玩家条：每位玩家的季节(❄️冬 🌱春 ☀️夏 🍂秋)、可用工人(🐾)、手牌数(🃏)、当前得分(⭐)和四种资源。",
      en: "Players: each player's season(❄️Winter 🌱Spring ☀️Summer 🍂Autumn), available workers(🐾), cards in hand(🃏), current score(⭐) and resources."
    },
    player: {
      zh: "一位玩家的公开信息：标记和名字、所在季节、可用工人与总工人数、手牌数、当前得分，以及持有的资源。",
      en: "One player's public information: marker and name, season, available and total workers, cards in hand, current score and resources."
    },
    tabs: {
      zh: "页签：手机版在河谷、牌、城市之间切换。桌面端会同时显示全部区域。",
      en: "Tabs: on phones switch between Valley, Cards and City. Desktop shows everything at once."
    },
    valley: {
      zh: "河谷：所有可以派工人去的地方，包括基础地点、森林、避风港、旅程和事件。绿色边框表示现在可以派工人。",
      en: "The valley: every place a worker can go, including basic locations, the Forest, the Haven, Journeys and Events. A green border means you can place a worker there now."
    },
    meadow: {
      zh: "草地：8 张明牌，任何人都可以支付费用打出。",
      en: "The Meadow: 8 face-up cards that anyone may pay to play."
    },
    hand: {
      zh: "你的手牌：只有你能看到。手牌上限 8 张。",
      en: "Your hand: only you can see it. The hand limit is 8 cards."
    },
    city: {
      zh: "你的城市：打出的牌放在这里，最多 15 格。目的地牌可以派工人去。",
      en: "Your city: played cards live here, up to 15 spaces. Destination cards can be visited by workers."
    },
    others: {
      zh: "对手的开放目的地：只有标有「开放」的牌（客栈、邮局）允许你派工人去，主人会得到 1 分。",
      en: "Open destinations: only cards marked Open (Inn, Post Office) let you visit another player's city, and the owner gains 1 point."
    },
    log: {
      zh: "日志：按时间倒序列出每个人做过的事。",
      en: "History: what each player did, newest first."
    },
    choice: {
      zh: "选择窗口：卡牌效果需要你做决定时出现。可以收起去看牌桌，再展开确认。",
      en: "Choice window: appears when a card effect needs a decision. Dock it to inspect the board, then expand to confirm."
    },
    final: {
      zh: "终局计分表：每位玩家的基础分、分数指示物、繁荣加分、旅程、事件和总分。所有玩家确认后才能重开。",
      en: "Final scores: each player's base points, point tokens, Prosperity bonuses, Journeys, Events and total. Everyone must confirm before a new game."
    }
  };

  function init() {
    const byId = (suffix) => document.getElementById("everdell" + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.edlReady) return;
    panel.dataset.edlReady = "true";
    const sock = typeof socket !== "undefined" ? socket : null;
    const tip = byId("Tip");
    if (tip && tip.parentElement !== document.body) document.body.appendChild(tip);

    let view = null;
    let activeRoom = null;
    let inFlight = false;
    let selection = null;
    let choiceSig = null;
    let draft = null;
    let docked = false;
    let choiceScroll = 0;
    let tab = "valley";
    let flashText = null;
    let flashTimer = null;
    let requestTimer = null;
    let tipTimer = null;
    let focusTimer = null;
    let finishTimer = null;
    let finishArmed = false;
    let finalSig = null;
    let gesture = null;
    let suppressClick = false;
    const info = { cards: {}, locations: {}, events: {}, players: {}, resLabels: {}, typeLabels: {}, kindLabels: {} };

    const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (character) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
    ));
    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const t = (chinese, english) => (lang() === "zh" ? chinese : english);
    const label = (pair) => {
      if (!pair) return "";
      if (typeof pair === "string") return pair;
      return (lang() === "zh" ? (pair.zh || pair.en) : (pair.en || pair.zh)) || "";
    };
    const resLabel = (res) => label(info.resLabels[res]) || res;
    const typeLabel = (type) => label(info.typeLabels[type]) || type;
    const kindLabel = (kind) => label(info.kindLabels[kind]) || kind;

    function playerRow(pid) {
      return (view && (view.players || []).find((player) => player.player_id === pid)) || null;
    }
    function playerName(pid) {
      const row = playerRow(pid);
      return row ? row.name : (pid || "");
    }
    function me() {
      return view ? playerRow(view.you) : null;
    }
    function myTurn() {
      return Boolean(view && view.phase === "play" && view.current === view.you && !view.pending);
    }
    function orderIndex(pid) {
      const index = view ? (view.order || []).indexOf(pid) : -1;
      return index < 0 ? 0 : index;
    }
    function markerHTML(pid) {
      const index = orderIndex(pid);
      return '<span class="edl-marker" style="color:' + MARKER_COLORS[index % MARKER_COLORS.length] + '" ' + TIP_ATTR + '="' + esc(playerName(pid)) + '">' + MARKERS[index % MARKERS.length] + "</span>";
    }
    function workersHTML(pids) {
      return (pids || []).map((pid) => '<span class="edl-worker" ' + TIP_ATTR + '="' + esc(playerName(pid)) + '">🐾' + markerHTML(pid) + "</span>").join("");
    }

    // ---- static data & dynamic explanations -------------------------------
    function costText(cost, language) {
      const names = info.resLabels;
      const parts = RES.filter((res) => cost && cost[res]).map((res) => {
        const name = names[res] ? (names[res][language] || names[res].zh) : res;
        return name + "×" + cost[res];
      });
      if (!parts.length) return language === "zh" ? "免费" : "free";
      return parts.join(language === "zh" ? " " : ", ");
    }
    function requirementText(ev, language) {
      const req = ev.requires || {};
      const parts = [];
      if (req.cards) {
        parts.push(req.cards.map((id) => (info.cards[id] ? info.cards[id].name[language] : id)).join(" + "));
      }
      if (req.types) {
        parts.push(Object.keys(req.types).map((type) => {
          const name = info.typeLabels[type] ? info.typeLabels[type][language] : type;
          return name + "≥" + req.types[type];
        }).join(language === "zh" ? "、" : ", "));
      }
      return parts.join(language === "zh" ? "；" : "; ");
    }
    function syncInfo() {
      const stat = view.static || {};
      info.cards = {};
      (stat.cards || []).forEach((card) => { info.cards[card.id] = card; });
      info.locations = {};
      (stat.locations || []).forEach((loc) => { info.locations[loc.id] = loc; });
      info.events = {};
      (stat.events || []).forEach((event) => { info.events[event.id] = event; });
      info.resLabels = stat.resource_labels || {};
      info.typeLabels = stat.type_labels || {};
      info.kindLabels = stat.kind_labels || {};
      info.players = {};
      (view.players || []).forEach((player) => { info.players[player.player_id] = player; });

      Object.keys(info.cards).forEach((id) => {
        const card = info.cards[id];
        const typeZh = (info.typeLabels[card.type] || {}).zh || card.type;
        const typeEn = (info.typeLabels[card.type] || {}).en || card.type;
        const kindZh = (info.kindLabels[card.kind] || {}).zh || card.kind;
        const kindEn = (info.kindLabels[card.kind] || {}).en || card.kind;
        const flagsZh = [];
        const flagsEn = [];
        if (card.unique) { flagsZh.push("唯一"); flagsEn.push("unique"); }
        if (card.open) { flagsZh.push("开放"); flagsEn.push("open"); }
        if (card.spots) { flagsZh.push(card.spots + " 个工位"); flagsEn.push(card.spots + " worker spots"); }
        EDL_EXPLANATIONS["card:" + id] = {
          zh: card.name.zh + "（" + typeZh + "类" + kindZh + "，牌库 " + card.copies + " 张）费用 " + costText(card.cost, "zh") + "，基础分 " + card.vp + "。" + card.text.zh + (flagsZh.length ? "（" + flagsZh.join("、") + "）" : ""),
          en: card.name.en + " (" + typeEn + " " + kindEn + ", " + card.copies + " copies). Cost " + costText(card.cost, "en") + ", base points " + card.vp + ". " + card.text.en + (flagsEn.length ? " (" + flagsEn.join(", ") + ")" : "")
        };
      });
      Object.keys(info.locations).forEach((id) => {
        const loc = info.locations[id];
        const groupZh = GROUP_TEXT[loc.group] ? GROUP_TEXT[loc.group].zh : loc.group;
        const groupEn = GROUP_TEXT[loc.group] ? GROUP_TEXT[loc.group].en : loc.group;
        EDL_EXPLANATIONS["loc:" + id] = {
          zh: loc.name.zh + "（" + groupZh + "，" + (loc.shared ? "共享" : "独占") + "）" + loc.text.zh,
          en: loc.name.en + " (" + groupEn + ", " + (loc.shared ? "shared" : "exclusive") + "). " + loc.text.en
        };
      });
      Object.keys(info.events).forEach((id) => {
        const ev = info.events[id];
        const needZh = requirementText(ev, "zh");
        const needEn = requirementText(ev, "en");
        EDL_EXPLANATIONS["event:" + id] = {
          zh: ev.name.zh + "（" + (ev.kind === "basic" ? "基础事件" : "特殊事件") + "）" + (needZh ? "条件：" + needZh + "。" : "") + "基础分 " + ev.vp + "。" + ev.text.zh,
          en: ev.name.en + " (" + (ev.kind === "basic" ? "basic Event" : "special Event") + "). " + (needEn ? "Needs " + needEn + ". " : "") + "Base points " + ev.vp + ". " + ev.text.en
        };
      });
    }

    // ---- tips & flashes ---------------------------------------------------
    function hideTip() {
      clearTimeout(tipTimer);
      if (tip) tip.classList.add("hidden");
    }
    function showTipFor(node, override) {
      const text = override || (node && node.getAttribute ? node.getAttribute(TIP_ATTR) : "");
      if (!text || !tip) return;
      tip.textContent = text;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      let left = rect.left + rect.width / 2 - box.width / 2;
      let top = rect.top - box.height - 8;
      if (top < 8) top = rect.bottom + 8;
      left = Math.max(8, Math.min(left, window.innerWidth - box.width - 8));
      tip.style.left = Math.round(left) + "px";
      tip.style.top = Math.round(top) + "px";
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 3000);
    }
    function flash(text) {
      flashText = text;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; if (view) renderStatus(); }, 3600);
    }

    // ---- actions -----------------------------------------------------------
    function send(action) {
      if (!view || inFlight) return;
      inFlight = true;
      selection = null;
      hideTip();
      const payload = Object.assign({ step: view.step }, action);
      if (typeof sendAction === "function") sendAction(payload);
      else if (sock) sock.emit("game:action", { action: payload });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
      render();
    }
    function sendChoice(extra) {
      send(Object.assign({ type: "choose" }, extra));
    }

    // ---- shared HTML builders ---------------------------------------------
    function updateI18n() {
      panel.querySelectorAll("[data-edl-i18n]").forEach((node) => {
        const pair = I18N[node.dataset.edlI18n];
        if (pair) node.textContent = label(pair);
      });
    }
    function costIcons(cost) {
      const parts = RES.filter((res) => cost && cost[res]).map((res) =>
        '<span class="edl-cost-item" ' + TIP_ATTR + '="' + esc(resLabel(res)) + '">' + RES_ICON[res] + "<b>" + cost[res] + "</b></span>");
      return parts.length ? parts.join("") : '<span class="edl-cost-free">' + t("免费", "Free") + "</span>";
    }
    function cardHTML(cardId, opts) {
      const card = info.cards[cardId];
      if (!card) return "";
      const options = opts || {};
      const cls = ["edl-card", "t-" + card.type];
      if (options.playable) cls.push("is-playable");
      if (options.blocked) cls.push("is-blocked");
      if (options.selected) cls.push("is-selected");
      if (options.picked) cls.push("is-picked");
      const attrs = ['class="' + cls.join(" ") + '"', EXPLAIN_ATTR + '="card:' + esc(card.id) + '"'];
      if (options.key) attrs.push('data-edl-key="' + esc(options.key) + '"');
      if (options.interactive) {
        attrs.push('data-edl-act="' + esc(options.act) + '"');
        if (options.source) attrs.push('data-edl-source="' + esc(options.source) + '"');
        if (options.index != null) attrs.push('data-edl-index="' + options.index + '"');
        if (options.target) {
          attrs.push('data-edl-tkind="' + esc(options.target.kind) + '"', 'data-edl-tid="' + esc(options.target.id) + '"');
          if (options.target.owner) attrs.push('data-edl-towner="' + esc(options.target.owner) + '"');
        }
        attrs.push('role="button"', 'tabindex="0"');
      }
      const flags = [];
      if (card.unique) flags.push('<span class="edl-flag" ' + TIP_ATTR + '="' + t("唯一牌：城市里只能有 1 张", "Unique: only one copy in your city") + '">' + t("唯一", "Unique") + "</span>");
      if (card.open) flags.push('<span class="edl-flag is-open" ' + TIP_ATTR + '="' + t("开放：对手也可以派工人来", "Open: opponents may visit") + '">' + t("开放", "Open") + "</span>");
      const foot = '<span ' + TIP_ATTR + '="' + esc(typeLabel(card.type) + " · " + kindLabel(card.kind)) + '">' + (KIND_ICON[card.kind] || "") + "</span>" + flags.join("") + (options.extra || "");
      return "<div " + attrs.join(" ") + ">"
        + '<div class="edl-card-band"></div>'
        + '<div class="edl-card-head"><span class="edl-card-cost">' + costIcons(card.cost) + '</span><span class="edl-card-vp" ' + TIP_ATTR + '="' + t("基础分", "Base points") + '">⭐' + card.vp + "</span></div>"
        + '<div class="edl-card-name">' + esc(options.name || label(card.name)) + "</div>"
        + '<div class="edl-card-text">' + esc(label(card.text)) + "</div>"
        + '<div class="edl-card-foot">' + foot + "</div>"
        + (options.mask || "")
        + "</div>";
    }
    function discountText(discount) {
      if (!discount) return t("全额", "Full price");
      const via = discount.via && info.cards[discount.via] ? label(info.cards[discount.via].name) : "";
      switch (discount.kind) {
        case "chain": return t("免费 · 占用 " + via, "Free · uses " + via);
        case "crane": return t("起重机 -3", "Crane -3");
        case "dungeon": return t("地牢 -3", "Dungeon -3");
        case "innkeeper": return t("客栈老板 -3 浆果", "Innkeeper -3 berries");
        case "judge": return t("法官替换 1 个", "Judge: swap 1");
        case "inn": return t("客栈 -3", "Inn -3");
        case "forest": return t("森林 -1", "Forest -1");
        case "free": return t("免费", "Free");
        default: return String(discount.kind);
      }
    }
    function paymentText(payment) {
      const parts = RES.filter((res) => payment && payment[res]).map((res) => RES_ICON[res] + (payment[res] > 1 ? payment[res] : ""));
      return parts.length ? parts.join(" ") : t("不花钱", "No payment");
    }
    function optionLabel(option) {
      return discountText(option.discount) + " · " + paymentText(option.payment);
    }
    function cardMaskHTML(cardId, options, chosen, confirmAct) {
      const card = info.cards[cardId];
      const list = options || [];
      const body = list.length > 1
        ? '<div class="edl-mask-options">' + list.map((option, index) =>
          '<button type="button" class="edl-opt' + (index === chosen ? " is-on" : "") + '" data-edl-act="pick-option" data-edl-option="' + index + '">' + esc(optionLabel(option)) + "</button>").join("") + "</div>"
        : '<div class="edl-mask-note">' + esc(list[0] ? optionLabel(list[0]) : "") + "</div>";
      return '<div class="edl-mask"><div class="edl-mask-title">' + esc(label(card.name)) + "</div>" + body
        + '<div class="edl-mask-actions"><button type="button" class="edl-btn edl-btn-go" data-edl-act="' + confirmAct + '">' + t("打出", "Play") + '</button><button type="button" class="edl-btn" data-edl-act="cancel">' + t("取消", "Cancel") + "</button></div></div>";
    }
    function targetMask(name, text) {
      return '<div class="edl-mask"><div class="edl-mask-title">🐾 ' + esc(name) + '</div><div class="edl-mask-note">' + esc(text) + "</div>"
        + '<div class="edl-mask-actions"><button type="button" class="edl-btn edl-btn-go" data-edl-act="confirm-target">' + t("派工人", "Place") + '</button><button type="button" class="edl-btn" data-edl-act="cancel">' + t("取消", "Cancel") + "</button></div></div>";
    }
    function visitFor(target) {
      if (!myTurn()) return null;
      const owner = target.owner || view.you;
      return (view.visits || []).find((visit) => visit.target && visit.target.kind === target.kind
        && String(visit.target.id) === String(target.id) && (visit.target.owner || view.you) === owner) || null;
    }
    function gainHTML(loc) {
      const gain = loc.gain || {};
      const parts = [];
      RES.forEach((res) => {
        if (gain[res]) parts.push('<span class="edl-gain" ' + TIP_ATTR + '="' + esc(resLabel(res)) + '">' + RES_ICON[res] + "<b>" + gain[res] + "</b></span>");
      });
      if (gain.cards) parts.push('<span class="edl-gain" ' + TIP_ATTR + '="' + t("抽牌", "Draw cards") + '">🃏<b>' + gain.cards + "</b></span>");
      if (gain.points) parts.push('<span class="edl-gain" ' + TIP_ATTR + '="' + t("得分", "Points") + '">⭐<b>' + gain.points + "</b></span>");
      return parts.join("");
    }
    function playableCardHTML(row, index, source) {
      const playable = Boolean(row && row.playable);
      const key = source + ":" + index;
      const selected = Boolean(selection && selection.kind === "card" && selection.key === key);
      return cardHTML(row.card, {
        key,
        playable: myTurn() && playable,
        blocked: myTurn() && !playable,
        selected,
        interactive: myTurn(),
        act: "card",
        source,
        index,
        mask: selected ? cardMaskHTML(row.card, row.options, selection.option, "confirm-card") : ""
      });
    }

    // ---- sections ----------------------------------------------------------
    function statusText() {
      if (flashText) return flashText;
      const pending = view.pending;
      if (view.phase === "game_over") return t("本局已结束", "Game over");
      if (view.phase === "final_review") return t("终局计分：核对得分后点确认", "Final scoring: review the table and confirm");
      if (pending) {
        const title = label(pending.title);
        if (pending.for_you) return t("请完成选择：" + title, "Your choice: " + title);
        return t(playerName(pending.player) + " 正在选择：" + title, playerName(pending.player) + " is choosing: " + title);
      }
      const mine = me();
      const season = mine ? label(SEASON_TEXT[mine.season]) : "";
      if (view.current === view.you && mine) {
        return t("轮到你 · " + season + "季 · 可用工人 " + mine.workers_available + "/" + mine.workers_total,
          "Your turn · " + season + " · workers " + mine.workers_available + "/" + mine.workers_total);
      }
      return t("等待 " + playerName(view.current) + " 行动", "Waiting for " + playerName(view.current));
    }
    function renderStatus() {
      const node = byId("Status");
      const box = node.parentElement;
      node.textContent = statusText();
      box.classList.toggle("is-me", myTurn());
      box.classList.toggle("is-alert", Boolean(flashText));
      const legal = view.legal_actions || [];
      const prepare = byId("PrepareBtn");
      const finish = byId("FinishBtn");
      const results = byId("ResultsBtn");
      prepare.classList.toggle("hidden", !legal.includes("prepare"));
      finish.classList.toggle("hidden", !legal.includes("finish"));
      results.classList.toggle("hidden", !view.final);
      prepare.textContent = t("准备换季", "Prepare");
      finish.textContent = finishArmed ? t("再点一次确认", "Tap again to confirm") : t("结束本局", "Finish");
      finish.classList.toggle("edl-btn-go", finishArmed);
      results.textContent = t("终局得分", "Scores");
    }
    function renderPlayers() {
      byId("Players").innerHTML = (view.players || []).map((player) => {
        const isMe = player.player_id === view.you;
        const isTurn = player.player_id === view.current && view.phase === "play";
        const season = SEASON_TEXT[player.season] || { zh: player.season, en: player.season };
        const resources = RES.map((res) => '<span class="edl-res" ' + TIP_ATTR + '="' + esc(resLabel(res)) + '">' + RES_ICON[res] + (player.resources[res] || 0) + "</span>").join("");
        return '<div class="edl-player' + (isMe ? " is-me" : "") + (isTurn ? " is-turn" : "") + '" ' + EXPLAIN_ATTR + '="player">'
          + '<div class="edl-player-head">' + markerHTML(player.player_id)
          + '<span class="edl-player-name">' + esc(player.name) + (isMe ? t("（你）", " (you)") : "") + "</span>"
          + '<span class="edl-season" ' + TIP_ATTR + '="' + esc(label(season)) + '">' + (SEASON_ICON[player.season] || "") + "</span>"
          + (player.finished ? '<span class="edl-flag">' + t("已结束", "Done") + "</span>" : "")
          + "</div>"
          + '<div class="edl-player-stats">'
          + '<span ' + TIP_ATTR + '="' + t("可用工人 / 总工人", "Workers available / total") + '">🐾' + player.workers_available + "/" + player.workers_total + "</span>"
          + '<span ' + TIP_ATTR + '="' + t("手牌数", "Cards in hand") + '">🃏' + player.hand_count + "</span>"
          + '<span ' + TIP_ATTR + '="' + t("当前得分", "Current score") + '">⭐' + player.score_now + "</span>"
          + "</div>"
          + '<div class="edl-player-res">' + resources + "</div>"
          + "</div>";
      }).join("");
    }
    function renderTabs() {
      const tabs = [
        { id: "valley", label: t("河谷", "Valley") },
        { id: "cards", label: t("牌", "Cards") },
        { id: "city", label: t("城市", "City") }
      ];
      byId("Tabs").innerHTML = tabs.map((entry) =>
        '<button type="button" role="tab" class="edl-tab' + (tab === entry.id ? " is-active" : "") + '" aria-selected="' + (tab === entry.id) + '" data-edl-act="tab" data-edl-tab-value="' + entry.id + '">' + esc(entry.label) + "</button>").join("");
      panel.querySelectorAll("[data-edl-tab]").forEach((node) => node.classList.toggle("is-active", node.dataset.edlTab === tab));
    }
    function locHTML(loc, state) {
      const target = { kind: "location", id: loc.id };
      const visit = visitFor(target);
      const key = "loc:" + loc.id;
      const selected = Boolean(selection && selection.kind === "target" && selection.key === key);
      const cls = ["edl-loc", "g-" + loc.group];
      if (visit && visit.ok) cls.push("is-playable");
      if (visit && !visit.ok) cls.push("is-blocked");
      if (selected) cls.push("is-selected");
      const workers = (state && state.workers) || [];
      const spots = state ? state.spots : (loc.spots || 1);
      const badge = loc.shared
        ? '<span class="edl-badge is-shared" ' + TIP_ATTR + '="' + t("共享：任意多个工人，同一人也可以重复派", "Shared: any number of workers, even from one player") + '">' + t("共享", "Shared") + "</span>"
        : '<span class="edl-badge" ' + TIP_ATTR + '="' + t("独占：同时只能有 1 个工人", "Exclusive: one worker at a time") + '">' + t("独占", "Exclusive") + "</span>";
      const gain = gainHTML(loc);
      const body = gain || '<span class="edl-loc-text">' + esc(label(loc.text)) + "</span>";
      const spotsText = loc.shared ? "∞" : workers.length + "/" + spots;
      const attrs = ['class="' + cls.join(" ") + '"', 'data-edl-key="' + esc(key) + '"', EXPLAIN_ATTR + '="loc:' + esc(loc.id) + '"'];
      if (visit) attrs.push('data-edl-act="target"', 'data-edl-tkind="location"', 'data-edl-tid="' + esc(loc.id) + '"', 'role="button"', 'tabindex="0"');
      return "<div " + attrs.join(" ") + ">"
        + '<div class="edl-loc-head"><span class="edl-loc-name">' + esc(label(loc.name)) + "</span>" + badge + "</div>"
        + '<div class="edl-loc-body">' + body + "</div>"
        + '<div class="edl-loc-foot"><span class="edl-workers">' + workersHTML(workers) + "</span><span>" + spotsText + "</span></div>"
        + (selected ? targetMask(label(loc.name), label(loc.text)) : "")
        + "</div>";
    }
    function eventHTML(ev, state) {
      if (!ev) return "";
      const target = { kind: "event", id: ev.id };
      const visit = visitFor(target);
      const key = "event:" + ev.id;
      const selected = Boolean(selection && selection.kind === "target" && selection.key === key);
      const cls = ["edl-loc", "is-event"];
      if (visit && visit.ok) cls.push("is-playable");
      if (visit && !visit.ok) cls.push("is-blocked");
      if (selected) cls.push("is-selected");
      const owner = state && state.owner;
      const stash = (state && state.stashed) || { resources: {}, cards: [] };
      const stashParts = [];
      RES.forEach((res) => { if (stash.resources && stash.resources[res]) stashParts.push(RES_ICON[res] + stash.resources[res]); });
      if (stash.cards && stash.cards.length) stashParts.push("🃏" + stash.cards.length);
      const attrs = ['class="' + cls.join(" ") + '"', 'data-edl-key="' + esc(key) + '"', EXPLAIN_ATTR + '="event:' + esc(ev.id) + '"'];
      if (visit) attrs.push('data-edl-act="target"', 'data-edl-tkind="event"', 'data-edl-tid="' + esc(ev.id) + '"', 'role="button"', 'tabindex="0"');
      const foot = owner
        ? "<span>" + markerHTML(owner) + " " + esc(playerName(owner)) + "</span>"
        : '<span class="edl-badge">' + t("未达成", "Open") + "</span>";
      return "<div " + attrs.join(" ") + ">"
        + '<div class="edl-loc-head"><span class="edl-loc-name">' + esc(label(ev.name)) + '</span><span class="edl-badge">⭐' + ev.vp + "</span></div>"
        + '<div class="edl-loc-body"><span class="edl-loc-text">' + esc(label(ev.text)) + "</span></div>"
        + '<div class="edl-loc-foot">' + foot + (stashParts.length ? '<span class="edl-stash">' + stashParts.join(" ") + "</span>" : "") + "</div>"
        + (selected ? targetMask(label(ev.name), label(ev.text)) : "")
        + "</div>";
    }
    function renderValley() {
      const states = {};
      (view.locations || []).forEach((entry) => { states[entry.id] = entry; });
      const groups = { basic: [], forest: [], haven: [], journey: [] };
      (view.locations || []).forEach((entry) => {
        const loc = info.locations[entry.id];
        if (loc && groups[loc.group]) groups[loc.group].push(loc);
      });
      let html = "";
      ["basic", "forest", "haven", "journey"].forEach((group) => {
        if (!groups[group].length) return;
        html += '<div class="edl-subcaption">' + esc(label(GROUP_TEXT[group])) + '</div><div class="edl-locs">'
          + groups[group].map((loc) => locHTML(loc, states[loc.id])).join("") + "</div>";
      });
      const events = (view.events || []).map((entry) => eventHTML(info.events[entry.id], entry)).join("");
      if (events) html += '<div class="edl-subcaption">' + t("事件", "Events") + '</div><div class="edl-locs">' + events + "</div>";
      byId("Valley").innerHTML = html;
      const mine = me();
      byId("ValleyMeta").textContent = myTurn() && mine ? t("可用工人 " + mine.workers_available, "Workers available " + mine.workers_available) : "";
    }
    function renderMeadow() {
      byId("Meadow").innerHTML = (view.meadow || []).map((cardId, index) => {
        const row = (view.meadow_info || [])[index] || { card: cardId, source: "meadow", playable: false, options: [] };
        return playableCardHTML(row, index, "meadow");
      }).join("");
      byId("MeadowMeta").textContent = t("牌库 " + view.deck_count + " · 弃牌堆 " + view.discard_count, "Deck " + view.deck_count + " · Discard " + view.discard_count);
    }
    function renderHand() {
      const mine = me();
      const node = byId("Hand");
      const limit = (view.static || {}).hand_limit || 8;
      if (!mine || !Array.isArray(mine.hand)) {
        node.innerHTML = '<p class="edl-muted">' + t("观战中，看不到任何人的手牌。", "Spectating: no hand is visible.") + "</p>";
        byId("HandMeta").textContent = "";
        return;
      }
      node.innerHTML = mine.hand.map((cardId, index) => {
        const row = (view.hand_info || [])[index] || { card: cardId, source: "hand", playable: false, options: [] };
        return playableCardHTML(row, index, "hand");
      }).join("");
      byId("HandMeta").textContent = mine.hand.length + "/" + limit;
    }
    function destinationWorkers(ownerId, uid) {
      const out = [];
      (view.players || []).forEach((player) => {
        (player.deployed || []).forEach((entry) => {
          if (entry.kind === "destination" && entry.owner === ownerId && String(entry.id) === String(uid)) out.push(player.player_id);
        });
      });
      return out;
    }
    function destinationSpots(ownerRow, card) {
      const base = Number(card.spots || 1);
      if (base < 2) return 1;
      const unlock = card.id === "cemetery" ? "undertaker" : (card.id === "monastery" ? "monk" : null);
      if (!unlock) return base;
      return (ownerRow.city || []).some((slot) => slot.cards.includes(unlock)) ? base : 1;
    }
    function slotTileHTML(ownerRow, slot, withOwner) {
      const cards = (slot.cards || []).map((id) => info.cards[id]).filter(Boolean);
      if (!cards.length) return "";
      const main = cards[0];
      const isDest = slot.cards.length === 1 && (main.type === "destination" || main.id === "storehouse");
      const target = isDest ? { kind: "destination", id: String(slot.uid), owner: ownerRow.player_id } : null;
      const visit = target ? visitFor(target) : null;
      const key = isDest ? "dest:" + ownerRow.player_id + ":" + slot.uid : "slot:" + ownerRow.player_id + ":" + slot.uid;
      const selected = Boolean(selection && selection.kind === "target" && selection.key === key);
      const extras = [];
      if (slot.tokens) extras.push('<span class="edl-extra" ' + TIP_ATTR + '="' + t("这张牌上的分数", "Points on this card") + '">⭐' + slot.tokens + "</span>");
      const store = slot.store || {};
      RES.forEach((res) => {
        if (store[res]) extras.push('<span class="edl-extra" ' + TIP_ATTR + '="' + esc(resLabel(res)) + '">' + RES_ICON[res] + store[res] + "</span>");
      });
      if (slot.prisoners && slot.prisoners.length) extras.push('<span class="edl-flag">' + t("囚犯 ", "Prisoners ") + slot.prisoners.length + "</span>");
      if (slot.occupied) extras.push('<span class="edl-flag is-used" ' + TIP_ATTR + '="' + t("已被占用：这张建造物本季不能再用来免费配对", "Occupied: cannot be used for a free pairing again this season") + '">' + t("已占用", "Used") + "</span>");
      if (cards.length > 1) extras.push('<span class="edl-flag">' + esc(label(cards[1].name)) + "</span>");
      if (isDest) {
        const workers = destinationWorkers(ownerRow.player_id, slot.uid);
        extras.push('<span class="edl-extra" ' + TIP_ATTR + '="' + t("工位", "Worker spots") + '">🐾' + workers.length + "/" + destinationSpots(ownerRow, main) + "</span>");
      }
      if (withOwner) extras.push('<span class="edl-extra">' + markerHTML(ownerRow.player_id) + " " + esc(ownerRow.name) + "</span>");
      const name = cards.map((card) => label(card.name)).join(" + ");
      return cardHTML(main.id, {
        key,
        name,
        playable: Boolean(visit && visit.ok),
        blocked: Boolean(visit && !visit.ok),
        selected,
        interactive: Boolean(visit),
        act: "target",
        source: "dest",
        index: slot.uid,
        target,
        extra: extras.join(""),
        mask: selected ? targetMask(name, label(main.text)) : ""
      });
    }
    function renderCity() {
      const mine = me();
      const node = byId("City");
      const limit = (view.static || {}).city_limit || 15;
      if (!mine) {
        node.innerHTML = '<p class="edl-muted">' + t("你在观战。", "You are spectating.") + "</p>";
        byId("CityMeta").textContent = "";
        return;
      }
      const tiles = (mine.city || []).map((slot) => slotTileHTML(mine, slot, false)).join("");
      node.innerHTML = tiles || '<p class="edl-muted">' + t("城市还是空的。打出的牌会放在这里。", "Your city is empty. Played cards appear here.") + "</p>";
      byId("CityMeta").textContent = mine.spaces + "/" + limit + " " + t("格", "spaces");
    }
    function renderOthers() {
      const node = byId("Others");
      const tiles = [];
      (view.players || []).forEach((player) => {
        if (player.player_id === view.you) return;
        (player.city || []).forEach((slot) => {
          if (slot.cards.length !== 1) return;
          const card = info.cards[slot.cards[0]];
          if (card && card.open) tiles.push(slotTileHTML(player, slot, true));
        });
      });
      node.innerHTML = tiles.length ? tiles.join("") : '<p class="edl-muted">' + t("暂时没有对手的开放目的地。", "No open destinations from opponents yet.") + "</p>";
      const section = node.closest(".edl-section");
      if (section) section.classList.toggle("hidden", !tiles.length);
    }
    function renderLog() {
      const entries = (view.log || []).slice(-40).reverse();
      byId("Log").innerHTML = entries.map((entry) => {
        const text = lang() === "zh" ? entry.zh : entry.en;
        const who = entry.player ? "<b>" + markerHTML(entry.player) + " " + esc(playerName(entry.player)) + "</b> " : "";
        return "<li>" + who + esc(text) + "</li>";
      }).join("");
    }
    function targetLabel(target) {
      if (!target) return "";
      if (target.kind === "location" || target.kind === "journey") {
        const loc = info.locations[target.id];
        return loc ? label(loc.name) : String(target.id);
      }
      if (target.kind === "event") {
        const ev = info.events[target.id];
        return ev ? label(ev.name) : String(target.id);
      }
      const owner = playerRow(target.owner || view.you);
      const slot = owner && (owner.city || []).find((entry) => String(entry.uid) === String(target.id));
      const card = slot ? info.cards[slot.cards[0]] : null;
      return (card ? label(card.name) : String(target.id)) + (owner ? " · " + owner.name : "");
    }
    function targetNote(target) {
      if (!target) return "";
      if (target.kind === "location") {
        const loc = info.locations[target.id];
        return loc ? label(loc.text) : "";
      }
      if (target.kind === "event") {
        const ev = info.events[target.id];
        return ev ? label(ev.text) : "";
      }
      const owner = playerRow(target.owner || view.you);
      const slot = owner && (owner.city || []).find((entry) => String(entry.uid) === String(target.id));
      const card = slot ? info.cards[slot.cards[0]] : null;
      return card ? label(card.text) : "";
    }

    // ---- pending choice sheet ---------------------------------------------
    function pendingFingerprint(pending) {
      const rows = pending.items || pending.options || [];
      return JSON.stringify(rows.map((entry) => {
        if (!entry || typeof entry !== "object") return entry;
        return [entry.card || null, entry.uid || null, entry.id || null, entry.owner || null, entry.kind || null, entry.source || null];
      }));
    }
    function ensureDraft() {
      const pending = view && view.pending;
      const signature = pending
        ? JSON.stringify([pending.kind, pending.player, pending.title, pending.min, pending.max, pending.source,
          pending.items_hidden, pending.to_spend || false, pending.optional === false, pending.resources || null, pendingFingerprint(pending)])
        : null;
      if (signature === choiceSig) return;
      choiceSig = signature;
      docked = false;
      // A new choice starts at the top; the DOM node still carries the old scroll.
      choiceScroll = 0;
      const node = byId("Choice");
      if (node) node.scrollTop = 0;
      draft = pending ? { resources: { twig: 0, resin: 0, pebble: 0, berry: 0 }, picks: [], option: 0 } : null;
    }
    function countText(count, min, max) {
      const range = min === max ? String(min) : min + "–" + max;
      return t("已选 " + count + " / " + range, "Selected " + count + " / " + range);
    }
    function choiceBody(pending) {
      const mine = me();
      switch (pending.kind) {
        case "resources": {
          const allowed = pending.resources || RES;
          const total = RES.reduce((sum, res) => sum + (draft.resources[res] || 0), 0);
          const rows = allowed.map((res) => {
            const current = draft.resources[res] || 0;
            const cap = pending.to_spend ? Math.min(pending.max, (mine.resources[res] || 0)) : pending.max;
            return '<div class="edl-step-row"><span class="edl-step-label">' + RES_ICON[res] + " " + esc(resLabel(res)) + "</span>"
              + '<span class="edl-stepper"><button type="button" class="edl-btn edl-btn-small" data-edl-act="choice-res" data-edl-res="' + res + '" data-edl-delta="-1"' + (current <= 0 ? " disabled" : "") + ">−</button>"
              + '<b class="edl-step-val">' + current + "</b>"
              + '<button type="button" class="edl-btn edl-btn-small" data-edl-act="choice-res" data-edl-res="' + res + '" data-edl-delta="1"' + (current >= cap || total >= pending.max ? " disabled" : "") + ">+</button></span>"
              + (pending.to_spend ? '<span class="edl-step-have">' + t("持有 ", "Have ") + (mine.resources[res] || 0) + "</span>" : "")
              + "</div>";
          }).join("");
          const ok = total >= pending.min && total <= pending.max;
          return rows + '<div class="edl-choice-foot"><span class="edl-choice-count">' + countText(total, pending.min, pending.max) + "</span>"
            + '<button type="button" class="edl-btn edl-btn-go" data-edl-act="choice-confirm"' + (ok ? "" : " disabled") + ">" + t("确认", "Confirm") + "</button></div>";
        }
        case "cards": {
          const items = pending.items || [];
          const tiles = items.map((item, index) => {
            const picked = draft.picks.includes(index);
            return cardHTML(item.card, {
              key: "choice:" + index,
              picked,
              interactive: true,
              act: "choice-pick",
              index,
              extra: '<span class="edl-pick-tag">' + (picked ? "✓ " + t("已选", "Picked") : "") + "</span>"
            });
          }).join("");
          const count = draft.picks.length;
          const ok = count >= pending.min && count <= pending.max;
          return '<div class="edl-choice-list">' + tiles + "</div>"
            + '<div class="edl-choice-foot"><span class="edl-choice-count">' + countText(count, pending.min, pending.max) + "</span>"
            + '<button type="button" class="edl-btn edl-btn-go" data-edl-act="choice-confirm"' + (ok ? "" : " disabled") + ">" + t("确认", "Confirm") + "</button></div>";
        }
        case "option":
          return '<div class="edl-choice-list">' + (pending.options || []).map((option) =>
            '<button type="button" class="edl-choice-btn" data-edl-act="choice-option" data-edl-option="' + esc(option.id) + '"><strong>' + esc(label(option.label)) + "</strong></button>").join("") + "</div>";
        case "player":
          return '<div class="edl-choice-list">' + (pending.options || []).map((pid) =>
            '<button type="button" class="edl-choice-btn" data-edl-act="choice-player" data-edl-player="' + esc(pid) + '"><strong>' + markerHTML(pid) + " " + esc(playerName(pid)) + "</strong></button>").join("") + "</div>";
        case "location":
          return '<div class="edl-choice-list">' + (pending.options || []).map((locId) => {
            const loc = info.locations[locId];
            return '<button type="button" class="edl-choice-btn" data-edl-act="choice-location" data-edl-location="' + esc(locId) + '"><strong>' + esc(loc ? label(loc.name) : locId) + "</strong><span>" + esc(loc ? label(loc.text) : "") + "</span></button>";
          }).join("") + "</div>";
        case "production":
          return '<div class="edl-choice-list">' + (pending.options || []).map((option) => {
            const card = info.cards[option.card];
            return '<button type="button" class="edl-choice-btn" data-edl-act="choice-production" data-edl-owner="' + esc(option.owner) + '" data-edl-card="' + esc(option.card) + '"><strong>' + esc(card ? label(card.name) : option.card) + "</strong><span>" + esc(playerName(option.owner)) + "</span></button>";
          }).join("") + "</div>";
        case "worker":
          return '<div class="edl-choice-list">' + (pending.items || []).map((entry) =>
            '<button type="button" class="edl-choice-btn" data-edl-act="choice-worker" data-edl-worker="' + entry.uid + '"><strong>🐾 ' + esc(targetLabel(entry)) + "</strong><span>" + (entry.permanent ? t("永久停留", "Stays for good") : "") + "</span></button>").join("") + "</div>";
        case "target":
          return '<div class="edl-choice-list">' + (pending.items || []).map((target) => {
            const attrs = 'data-edl-act="choice-target" data-edl-tkind="' + esc(target.kind) + '" data-edl-tid="' + esc(target.id) + '"' + (target.owner ? ' data-edl-towner="' + esc(target.owner) + '"' : "");
            return '<button type="button" class="edl-choice-btn" ' + attrs + '><strong>🐾 ' + esc(targetLabel(target)) + "</strong><span>" + esc(targetNote(target)) + "</span></button>";
          }).join("") + "</div>";
        case "play": {
          const items = pending.items || [];
          const tiles = items.map((item, index) => {
            const selected = Boolean(selection && selection.kind === "choicePlay" && selection.key === "play:" + index);
            return cardHTML(item.card, {
              key: "play:" + index,
              selected,
              interactive: true,
              act: "choice-card",
              index,
              mask: selected ? cardMaskHTML(item.card, item.options, selection.option, "choice-play-confirm") : ""
            });
          }).join("");
          const skip = pending.optional === false ? "" : '<button type="button" class="edl-btn" data-edl-act="choice-skip">' + t("跳过", "Skip") + "</button>";
          return '<div class="edl-choice-list">' + tiles + '</div><div class="edl-choice-foot"><span class="edl-choice-count">' + t("点一张牌查看费用，再点「打出」", "Tap a card to see its price, then press Play") + "</span>" + skip + "</div>";
        }
        default:
          return '<p class="edl-muted">' + esc(label(pending.title)) + "</p>";
      }
    }
    // The sheet re-renders its innerHTML on every pick, so remember where the
    // player scrolled it and which control had focus: a long multi-select list
    // must not jump back to the top after a tap (DEV_GUIDE).
    function choiceFocusKey(node) {
      if (!node || !node.closest || !node.closest("#everdellChoice") || !node.dataset) return null;
      const d = node.dataset;
      return [d.edlAct || "", d.edlIndex || "", d.edlRes || "", d.edlDelta || "", d.edlOption || ""].join("|");
    }
    function renderChoice() {
      const node = byId("Choice");
      const pending = view.pending;
      if (!pending) {
        node.classList.add("hidden");
        node.innerHTML = "";
        node.scrollTop = 0;
        choiceScroll = 0;
        return;
      }
      if (!docked && node.scrollTop) choiceScroll = node.scrollTop;
      const focusKey = choiceFocusKey(document.activeElement);
      node.classList.remove("hidden");
      node.classList.toggle("is-docked", docked);
      const head = '<div class="edl-choice-head"><strong>' + esc(label(pending.title)) + "</strong>"
        + (pending.for_you ? "" : '<span class="edl-choice-who">' + esc(playerName(pending.player)) + "</span>")
        + '<button type="button" class="edl-btn edl-btn-small" data-edl-act="choice-dock">' + (docked ? t("展开", "Expand") : t("收起", "Dock")) + "</button></div>";
      if (docked) {
        node.innerHTML = head;
        return;
      }
      const body = pending.for_you ? choiceBody(pending)
        : '<p class="edl-muted">' + t("等待 " + playerName(pending.player) + " 做选择…", "Waiting for " + playerName(pending.player) + "…") + "</p>";
      node.innerHTML = head + '<div class="edl-choice-body">' + body + "</div>";
      if (choiceScroll) node.scrollTop = Math.min(choiceScroll, Math.max(0, node.scrollHeight - node.clientHeight));
      if (focusKey) {
        const match = [...node.querySelectorAll("[data-edl-act]")].find((entry) => choiceFocusKey(entry) === focusKey);
        if (match && !match.disabled && typeof match.focus === "function") match.focus({ preventScroll: true });
      }
    }

    // ---- final scores ------------------------------------------------------
    function finalHTML() {
      const final = view.final;
      if (!final) return "";
      const scores = final.scores || [];
      const rows = scores.map((row) => {
        const winner = (final.winners || []).includes(row.player_id);
        const details = [];
        (row.prosperity_lines || []).forEach((line) => {
          const card = info.cards[line.card];
          details.push((card ? label(card.name) : line.card) + " +" + line.points);
        });
        (row.event_lines || []).forEach((line) => {
          const ev = info.events[line.event];
          details.push((ev ? label(ev.name) : line.event) + " +" + line.points);
        });
        return '<tr class="' + (winner ? "is-winner" : "") + '"><td>' + row.rank + "</td>"
          + "<td>" + markerHTML(row.player_id) + " " + esc(row.name) + (winner ? " 🏆" : "") + "</td>"
          + "<td>" + row.base + "</td><td>" + row.tokens + "</td><td>" + row.prosperity + "</td><td>" + row.journey + "</td><td>" + row.events + "</td><td><b>" + row.total + "</b></td></tr>"
          + '<tr class="edl-final-detail"><td></td><td colspan="7">' + (details.length ? esc(details.join(" · ")) : "—") + "</td></tr>";
      }).join("");
      const total = (view.players || []).length;
      const ready = (view.ready || []).length;
      let foot;
      if (view.phase === "final_review") {
        const confirmed = (view.ready || []).includes(view.you);
        foot = '<span class="edl-choice-count">' + t("已确认 " + ready + "/" + total, "Confirmed " + ready + "/" + total) + "</span>"
          + '<button type="button" class="edl-btn edl-btn-go" data-edl-act="confirm-end"' + (confirmed ? " disabled" : "") + ">" + (confirmed ? t("已确认", "Confirmed") : t("确认结果", "Confirm results")) + "</button>";
      } else {
        foot = '<span class="edl-choice-count">' + t("所有人已确认，可以在 Room Control 开始新一局。", "Everyone confirmed. Start a new game from Room Control.") + "</span>";
      }
      const winners = scores.filter((row) => (final.winners || []).includes(row.player_id)).map((row) => row.name).join(lang() === "zh" ? "、" : ", ");
      return '<div class="edl-final-head"><h3>' + t("终局得分", "Final scores") + '</h3><button type="button" class="edl-btn edl-btn-small" data-edl-act="close-final">' + t("看牌桌", "View table") + "</button></div>"
        + (winners ? '<p class="edl-muted">' + esc(t("获胜：" + winners, "Winner: " + winners)) + "</p>" : "")
        + '<div class="edl-final-table-wrap"><table><thead><tr><th>#</th><th>' + t("玩家", "Player") + "</th><th>" + t("基础分", "Base") + "</th><th>" + t("指示物", "Tokens") + "</th><th>" + t("繁荣", "Prosperity") + "</th><th>" + t("旅程", "Journey") + "</th><th>" + t("事件", "Events") + "</th><th>" + t("总分", "Total") + "</th></tr></thead><tbody>" + rows + "</tbody></table></div>"
        + '<div class="edl-final-foot">' + foot + "</div>";
    }
    function openFinal() {
      const dialog = byId("Final");
      if (!dialog || !view || !view.final) return;
      dialog.innerHTML = finalHTML();
      if (!dialog.open && typeof dialog.showModal === "function") dialog.showModal();
    }
    function refreshFinal() {
      const dialog = byId("Final");
      if (dialog && dialog.open && view && view.final) dialog.innerHTML = finalHTML();
    }

    // ---- help / explain / hint --------------------------------------------
    function renderHint(hintLang) {
      const tools = window.everdellHintTools;
      const advice = tools && tools.build ? tools.build(view, { inFlight }, hintLang) : null;
      if (!advice) return "<p>Hints are not available right now.</p>";
      const pick = (chinese, english) => (hintLang === "zh" ? chinese : english);
      const items = (advice.items || []).map((entry) => {
        const jump = entry.focus
          ? '<p><button type="button" class="edl-btn edl-btn-small" data-edl-hint="1" data-edl-hint-key="' + esc(entry.focus) + '">' + pick("带我去", "Show me") + "</button></p>"
          : "";
        return "<li><h4>" + esc(entry.title) + "</h4><p>" + esc(entry.reason) + "</p>" + jump + "</li>";
      }).join("");
      return '<p class="edl-hint-summary">' + esc(advice.summary) + '</p><ol class="edl-hint-list">' + items + '</ol><p class="edl-hint-caveat">' + esc(advice.caveat) + "</p>";
    }
    function focusKey(key) {
      if (!key) return;
      const node = panel.querySelector('[data-edl-key="' + key.replace(/"/g, '\\"') + '"]');
      if (!node) return;
      const section = node.closest("[data-edl-tab]");
      if (section && section.dataset.edlTab !== tab) {
        tab = section.dataset.edlTab;
        renderTabs();
      }
      if (typeof node.scrollIntoView === "function") node.scrollIntoView({ block: "center", behavior: "smooth" });
      node.classList.add("edl-hint-focus");
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => node.classList.remove("edl-hint-focus"), 2600);
    }
    const help = typeof window.obgCreateHelp === "function"
      ? window.obgCreateHelp(EVERDELL_HELP)
      : { open() {}, close() {}, isOpen: () => false };
    const explain = typeof window.obgCreateExplain === "function"
      ? window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: EXPLAIN_ATTR,
        explanations: EDL_EXPLANATIONS,
        button: byId("ExplainBtn"),
        root: () => panel,
        bypass: ["#everdellHelpBtn", "#everdellExplainBtn", "#everdellHintBtn", ".obg-hint-dialog", ".obg-help-dialog"]
      })
      : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };
    const hintWidget = typeof window.obgCreateHint === "function"
      ? window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "edl-hint-dialog",
        onOpen: () => { explain.exit(); help.close(); hideTip(); },
        onClick: (event, dialog) => {
          const node = event.target.closest ? event.target.closest("[data-edl-hint]") : null;
          if (!node) return;
          dialog.close();
          focusKey(node.dataset.edlHintKey);
        },
        render: renderHint
      })
      : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    // ---- click handlers ----------------------------------------------------
    function readTarget(node) {
      const kind = node.dataset.edlTkind;
      const id = node.dataset.edlTid;
      if (!kind || !id) return null;
      const target = { kind, id };
      if (node.dataset.edlTowner) target.owner = node.dataset.edlTowner;
      return target;
    }
    function playRow(source, index) {
      const rows = source === "meadow" ? view.meadow_info : view.hand_info;
      const list = source === "meadow" ? view.meadow : (me() && me().hand);
      const fallback = list && list[index] ? { card: list[index], playable: false, options: [] } : null;
      return (rows || [])[index] || fallback;
    }
    function onTargetClick(node) {
      const target = readTarget(node);
      if (!target) return;
      const visit = visitFor(target);
      if (!visit) return;
      if (!visit.ok) {
        const reason = VISIT_REASON[visit.reason] || { zh: String(visit.reason || ""), en: String(visit.reason || "") };
        showTipFor(node, label(reason));
        return;
      }
      const key = target.kind === "location" ? "loc:" + target.id
        : (target.kind === "event" ? "event:" + target.id : "dest:" + (target.owner || view.you) + ":" + target.id);
      selection = (selection && selection.kind === "target" && selection.key === key) ? null : { kind: "target", key, target };
      render();
    }
    function onCardClick(node) {
      const source = node.dataset.edlSource;
      const index = Number(node.dataset.edlIndex);
      const row = playRow(source, index);
      if (!row) return;
      if (!row.playable || !row.options || !row.options.length) {
        const reason = PLAY_REASON[row.reason] || { zh: "现在不能打出这张牌", en: "This card cannot be played now" };
        showTipFor(node, label(reason));
        return;
      }
      const key = source + ":" + index;
      selection = (selection && selection.kind === "card" && selection.key === key)
        ? null
        : { kind: "card", key, source, index, options: row.options, option: 0 };
      render();
    }
    function confirmCard() {
      if (!selection || selection.kind !== "card") return;
      const option = (selection.options || [])[selection.option] || (selection.options || [])[0];
      const row = playRow(selection.source, selection.index);
      if (!option || !row) return;
      send({ type: "play_card", source: selection.source, card: row.card, payment: { resources: option.payment || {}, discount: option.discount || null } });
    }
    function onChoiceCard(node) {
      const pending = view.pending;
      const index = Number(node.dataset.edlIndex);
      const item = pending && (pending.items || [])[index];
      if (!item) return;
      const key = "play:" + index;
      if (selection && selection.kind === "choicePlay" && selection.key === key) selection = null;
      else if (item.options && item.options.length) selection = { kind: "choicePlay", key, index, options: item.options, option: 0 };
      render();
    }
    function confirmChoicePlay() {
      if (!selection || selection.kind !== "choicePlay") return;
      const item = (view.pending && (view.pending.items || []))[selection.index];
      const option = (selection.options || [])[selection.option] || (selection.options || [])[0];
      if (!item || !option) return;
      sendChoice({ choice: "play", card: item.card, source: item.source, payment: { resources: option.payment || {}, discount: option.discount || null } });
    }
    function stepResource(node) {
      const pending = view.pending;
      const res = node.dataset.edlRes;
      const delta = Number(node.dataset.edlDelta);
      const mine = me();
      if (!pending || !res || !draft || !mine) return;
      const total = RES.reduce((sum, key) => sum + (draft.resources[key] || 0), 0);
      const cap = pending.to_spend ? Math.min(pending.max, mine.resources[res] || 0) : pending.max;
      if (delta > 0 && total >= pending.max) return;
      draft.resources[res] = Math.max(0, Math.min(cap, (draft.resources[res] || 0) + delta));
      renderChoice();
    }
    function togglePick(node) {
      const pending = view.pending;
      const index = Number(node.dataset.edlIndex);
      if (!pending || !draft) return;
      const at = draft.picks.indexOf(index);
      if (at >= 0) draft.picks.splice(at, 1);
      else if (draft.picks.length < pending.max) draft.picks.push(index);
      renderChoice();
    }
    function confirmChoice() {
      const pending = view.pending;
      if (!pending || !draft) return;
      if (pending.kind === "resources") {
        const total = RES.reduce((sum, key) => sum + (draft.resources[key] || 0), 0);
        if (total < pending.min || total > pending.max) return;
        sendChoice({ choice: "resources", resources: Object.assign({}, draft.resources) });
      } else if (pending.kind === "cards") {
        if (draft.picks.length < pending.min || draft.picks.length > pending.max) return;
        const items = pending.items || [];
        if (pending.source === "city") sendChoice({ choice: "cards", uids: draft.picks.map((index) => items[index].uid) });
        else sendChoice({ choice: "cards", cards: draft.picks.map((index) => items[index].card) });
      }
    }
    function handleAction(node) {
      switch (node.dataset.edlAct) {
        case "tab": tab = node.dataset.edlTabValue; renderTabs(); return;
        case "prepare": send({ type: "prepare" }); return;
        case "finish":
          if (!finishArmed) {
            finishArmed = true;
            clearTimeout(finishTimer);
            finishTimer = setTimeout(() => { finishArmed = false; if (view) renderStatus(); }, 3000);
            renderStatus();
            return;
          }
          finishArmed = false;
          clearTimeout(finishTimer);
          send({ type: "finish" });
          return;
        case "results": openFinal(); return;
        case "close-final": { const dialog = byId("Final"); if (dialog && dialog.open) dialog.close(); return; }
        case "confirm-end": send({ type: "confirm_end" }); return;
        case "cancel": selection = null; render(); return;
        case "target": onTargetClick(node); return;
        case "confirm-target": if (selection && selection.kind === "target") send({ type: "place_worker", target: selection.target }); return;
        case "card": onCardClick(node); return;
        case "pick-option": if (selection) { selection.option = Number(node.dataset.edlOption) || 0; render(); } return;
        case "confirm-card": confirmCard(); return;
        case "choice-dock": docked = !docked; renderChoice(); return;
        case "choice-res": stepResource(node); return;
        case "choice-pick": togglePick(node); return;
        case "choice-confirm": confirmChoice(); return;
        case "choice-skip": sendChoice({ choice: "skip" }); return;
        case "choice-option": sendChoice({ choice: "option", option: node.dataset.edlOption }); return;
        case "choice-player": sendChoice({ choice: "player", player: node.dataset.edlPlayer }); return;
        case "choice-location": sendChoice({ choice: "location", location: node.dataset.edlLocation }); return;
        case "choice-production": sendChoice({ choice: "production", owner: node.dataset.edlOwner, card: node.dataset.edlCard }); return;
        case "choice-worker": sendChoice({ choice: "worker", worker: Number(node.dataset.edlWorker) }); return;
        case "choice-target": { const target = readTarget(node); if (target) sendChoice({ choice: "target", target }); return; }
        case "choice-card": onChoiceCard(node); return;
        case "choice-play-confirm": confirmChoicePlay(); return;
        default: return;
      }
    }

    // ---- input plumbing ----------------------------------------------------
    panel.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === "touch" };
      suppressClick = false;
    });
    document.addEventListener("pointermove", (event) => {
      if (gesture && gesture.id === event.pointerId
        && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (!gesture || gesture.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved && event.target && event.target.closest) {
        const node = event.target.closest("[" + TIP_ATTR + "]");
        if (node && panel.contains(node) && !event.target.closest("[data-edl-act], button")) showTipFor(node);
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture && gesture.moved); gesture = null; }, true);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse" || !event.target || !event.target.closest) return;
      const node = event.target.closest("[" + TIP_ATTR + "]");
      if (node && !event.target.closest("[data-edl-act], button")) showTipFor(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.pointerType === "mouse") hideTip(); });
    panel.addEventListener("click", (event) => {
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const node = event.target && event.target.closest ? event.target.closest("[data-edl-act]") : null;
      if (node && panel.contains(node)) {
        handleAction(node);
        return;
      }
      if (selection && !(event.target.closest && event.target.closest(".edl-mask"))) {
        selection = null;
        render();
      }
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const node = event.target && event.target.closest ? event.target.closest("[data-edl-act]") : null;
      if (node && node.tagName !== "BUTTON") {
        event.preventDefault();
        handleAction(node);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (event.target && event.target.closest && event.target.closest("dialog[open]")) return;
      if (selection) {
        selection = null;
        render();
      } else if (view && view.pending && !docked) {
        docked = true;
        renderChoice();
      }
    });

    // ---- render & state ----------------------------------------------------
    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      updateI18n();
      renderStatus();
      renderPlayers();
      renderTabs();
      renderValley();
      renderMeadow();
      renderHand();
      renderCity();
      renderOthers();
      renderLog();
      ensureDraft();
      renderChoice();
      refreshFinal();
    }
    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      const incoming = data.view;
      const roomChanged = activeRoom !== data.room_id;
      const viewerChanged = Boolean(view && view.you !== incoming.you);
      if (roomChanged || viewerChanged || !view || view.step !== incoming.step) selection = null;
      if (roomChanged || viewerChanged) {
        hintWidget.close();
        finalSig = null;
      }
      activeRoom = data.room_id;
      view = incoming;
      inFlight = false;
      flashText = null;
      finishArmed = false;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      clearTimeout(finishTimer);
      hideTip();
      syncInfo();
      ensureDraft();
      render();
      const finalPhase = incoming.phase === "final_review" || incoming.phase === "game_over";
      const dialog = byId("Final");
      if (!incoming.final || !finalPhase) {
        // A new game (or any non-final state) must never leave the scores dialog modal on the board.
        finalSig = null;
        if (dialog && dialog.open) dialog.close();
      } else {
        const sig = JSON.stringify((incoming.final.scores || []).map((row) => [row.player_id, row.total]));
        if (sig !== finalSig) {
          finalSig = sig;
          openFinal();
        }
      }
      hintWidget.refresh();
    }
    function reset() {
      hintWidget.close();
      help.close();
      explain.exit();
      hideTip();
      const dialog = byId("Final");
      if (dialog && dialog.open) dialog.close();
      view = null;
      activeRoom = null;
      inFlight = false;
      selection = null;
      draft = null;
      choiceSig = null;
      docked = false;
      flashText = null;
      finalSig = null;
      finishArmed = false;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      clearTimeout(finishTimer);
      clearTimeout(focusTimer);
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
      const choice = byId("Choice");
      choice.classList.add("hidden");
      choice.innerHTML = "";
      ["Players", "Tabs", "Valley", "Meadow", "Hand", "City", "Others", "Log"].forEach((suffix) => {
        const node = byId(suffix);
        if (node) node.replaceChildren();
      });
    }

    window.renderEverdellGameState = renderState;
    window.showEverdellHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      const shell = panel.closest(".game-panel");
      if (shell) shell.classList.toggle("edl-active", Boolean(visible));
      if (!visible) reset();
    };
    window.everdellDebug = {
      snapshot: () => ({
        step: view ? view.step : null,
        phase: view ? view.phase : null,
        you: view ? view.you : null,
        current: view ? view.current : null,
        tab,
        selection: selection ? selection.kind + ":" + selection.key : null,
        pending: view && view.pending ? view.pending.kind : null,
        docked,
        inFlight
      })
    };

    byId("HintBtn")?.addEventListener("click", () => hintWidget.open());
    byId("HelpBtn")?.addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn")?.addEventListener("click", () => { hintWidget.close(); hideTip(); explain.toggle(); });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);
    if (sock) {
      sock.on("system:error", (payload) => {
        if (!inFlight) return;
        inFlight = false;
        clearTimeout(requestTimer);
        const message = payload && typeof payload === "object" ? payload.message : payload;
        if (message) flash(String(message));
        if (view) render();
      });
    }
  }

  function boot() {
    init();
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && typeof window.renderEverdellGameState === "function") {
      window.renderEverdellGameState(lastGameStatePayload);
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
