(function () {
  "use strict";

  const GAME_ID = "pandemic";
  const byId = (suffix) => document.getElementById("pandemic" + suffix);
  const SVG_NS = "http://www.w3.org/2000/svg";
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const WORLD = window.PANDEMIC_WORLD || { width: 1000, height: 387, land: [], cities: [], links: [], colors: {}, roles: [], events: [] };
  const CITY = {};
  const ROLE = {};
  const EVENT = {};
  WORLD.cities.forEach((city) => { CITY[city.id] = city; });
  WORLD.roles.forEach((role) => { ROLE[role.id] = role; });
  WORLD.events.forEach((event) => { EVENT[event.id] = event; });
  const COLORS = ["blue", "yellow", "black", "red"];
  const SHAPES = ["◆", "●", "▲", "■"];
  const MIN_VIEW_WIDTH = 220;
  const MOBILE_WIDTH = 900;

  let lang = "zh";
  const L = (value) => (typeof value === "string" ? value : value?.[lang] ?? value?.zh ?? value?.en ?? "");
  const hex = (color) => WORLD.colors[color]?.hex || "#777";
  const cityName = (id) => (lang === "en" ? CITY[id].name : CITY[id].name_zh);
  const cityOther = (id) => (lang === "en" ? CITY[id].name_zh : CITY[id].name);
  const colorName = (color) => (lang === "en" ? WORLD.colors[color].name : WORLD.colors[color].name_zh);
  const roleName = (id) => (lang === "en" ? ROLE[id].name : ROLE[id].name_zh);
  const eventName = (id) => (lang === "en" ? EVENT[id].name : EVENT[id].name_zh);
  const cardName = (id) => (CITY[id] ? cityName(id) : EVENT[id] ? eventName(id) : id);

  function rolesHelp(chinese) {
    return WORLD.roles.map((role) => "<p><b>" + esc(chinese ? role.name_zh : role.name) + "</b>：" + esc(chinese ? role.ability_zh : role.ability) + "</p>").join("");
  }

  function eventsHelp(chinese) {
    const rows = WORLD.events.map((event) => "<p><b>" + esc(chinese ? event.name_zh : event.name) + "</b>：" + esc(chinese ? event.text_zh : event.text) + "</p>").join("");
    return rows + (chinese
      ? "<p>事件牌(⚡)可以由持有者在任意玩家的行动阶段打出，包括别人的回合，打出后进入玩家弃牌堆。预测会公开感染牌堆顶的 6 张牌并由你重新排序。应急规划师可以把弃牌堆里的事件牌存到角色卡上，再当作手牌打出。</p>"
      : "<p>Event cards(⚡) may be played by their holder during any player's action phase, including someone else's turn, and then go to the Player Discard Pile. Forecast reveals the top 6 infection cards for you to rearrange. The Contingency Planner may store a discarded Event card on his role card and play it as if it were in his hand.</p>");
  }

  const helpFigure = (name, alt, zh, en) => ({
    zh: "<figure class=\"pd-help-figure\"><img src=\"/static/games/pandemic_help_" + name + ".png?v=1\" alt=\"" + alt[0] + "\"></figure><ol class=\"pd-help-legend\">" + zh + "</ol>",
    en: "<figure class=\"pd-help-figure\"><img src=\"/static/games/pandemic_help_" + name + ".png?v=1\" alt=\"" + alt[1] + "\"></figure><ol class=\"pd-help-legend\">" + en + "</ol>",
  });
  const helpFlows = (...figures) => ({ zh: figures.map((item) => item.zh).join(""), en: figures.map((item) => item.en).join("") });
  const FLOWS = {
    turn: helpFlows(
      helpFigure("turn", ["顶部状态条：当前行动者、剩余行动和 End Turn", "Status bar: whose turn, actions left and End Turn"],
        "<li><b>当前回合</b>：轮到谁、还剩几个行动，实心点是剩余、空心点是已用。</li><li><b>End Turn</b>：提前结束行动阶段，接着抽牌和感染。</li>",
        "<li><b>Turn chip</b>: whose turn it is and how many actions remain. Filled dots are left, hollow dots are spent.</li><li><b>End Turn</b>: ends the action phase early, then draws and infects.</li>"),
      helpFigure("review", ["回合回顾窗口：Next Round 和 View board", "Turn review window: Next Round and View board"],
        "<li><b>Next Round</b>：所有玩家都点过才进入下一回合。</li><li><b>View board</b>：只是暂时收起窗口，不会确认。</li>",
        "<li><b>Next Round</b>: the next turn starts only after every player has clicked it.</li><li><b>View board</b>: hides the window for now without confirming.</li>"),
      helpFigure("discard", ["手牌区：弃牌提示、选中的牌和 Confirm", "Hand panel: discard prompt, selected card and Confirm"],
        "<li><b>弃牌提示</b>：要弃几张、已选几张。</li><li><b>选中的牌</b>：点手牌选中或取消。</li><li><b>Confirm</b>：选够数量后确认。</li>",
        "<li><b>Discard prompt</b>: how many cards to discard and how many are picked.</li><li><b>Selected card</b>: tap a hand card to pick or unpick it.</li><li><b>Confirm</b>: confirms once enough cards are picked.</li>")),
    actions: helpFlows(
      helpFigure("move", ["地图上的城市和它弹出的行动菜单", "A city on the map and the action menu it opens"],
        "<li><b>目标城市</b>：点击地图上的城市。</li><li><b>行动按钮</b>：在弹出的菜单里点要做的行动，这里是乘车或渡船。</li>",
        "<li><b>Target city</b>: tap the city on the map.</li><li><b>Action button</b>: tap the action you want in the menu, here Drive or Ferry.</li>"),
      helpFigure("treat", ["所在城市的菜单：治疗", "Menu of your own city: Treat"],
        "<li><b>Treat</b>：治疗所在城市的疾病，括号里是移除的方块数。</li>",
        "<li><b>Treat</b>: treats the disease in your city. The number in brackets is how many cubes it removes.</li>"),
      helpFigure("cure", ["手牌区：研发解药的选牌", "Hand panel: picking cards for a cure"],
        "<li><b>选牌提示</b>：要选几张、已选几张。</li><li><b>选中的牌</b>：点同色城市牌选中。</li><li><b>Confirm</b>：选够后确认研发。</li>",
        "<li><b>Pick prompt</b>: how many cards are needed and how many are picked.</li><li><b>Selected card</b>: tap same-color City cards to pick them.</li><li><b>Confirm</b>: discovers the cure once enough cards are picked.</li>")),
    roles: helpFlows(
      helpFigure("dispatcher", ["小队栏里的一位玩家和 Move 按钮", "A player row in the Team panel and its Move button"],
        "<li><b>Move</b>：调度员点它来选择要移动谁的棋子，再点一次取消。</li>",
        "<li><b>Move</b>: the Dispatcher taps it to choose whose pawn to move, and taps again to cancel.</li>")),
    events: helpFlows(
      helpFigure("event_card", ["手牌里的一张事件牌", "An Event card in the hand"],
        "<li><b>事件牌</b>：点击手牌里的事件牌，打开它的窗口。</li>",
        "<li><b>Event card</b>: tap the Event card in your hand to open its window.</li>"),
      helpFigure("event_play", ["预测事件窗口：排序和 Play", "Forecast window: reordering and Play"],
        "<li><b>上下箭头</b>：调整这张感染牌的顺序。</li><li><b>Play</b>：按当前顺序放回牌堆顶并打出事件牌。</li>",
        "<li><b>Arrows</b>: move this infection card up or down.</li><li><b>Play</b>: puts the cards back on top of the deck in this order and plays the Event.</li>")),
    stations: helpFlows(
      helpFigure("build", ["所在城市的菜单：建造研究站", "Menu of your own city: Build station"],
        "<li><b>Build station</b>：弃掉所在城市的城市牌，在这里建造研究站。</li>",
        "<li><b>Build station</b>: discards the City card of your current city and builds a research station here.</li>")),
    icons: helpFlows(
      helpFigure("map", ["放大后的地图：城市、方块、研究站、棋子和城市名", "Zoomed map: city, cubes, station, pawn and city name"],
        "<li><b>城市圆点</b>：这座城的感染牌会放哪种颜色的方块。</li><li><b>感染方块</b>：城里已有的方块，三个同色时再添一个就爆发。</li><li><b>研究站</b>：城市左侧的小屋。</li><li><b>棋子</b>：在城市名下方，用颜色和形状分辨角色。</li><li><b>城市名</b>：缩放够大时显示，点城市也能在菜单里看到。</li>",
        "<li><b>City dot</b>: the color its infection card adds.</li><li><b>Cubes</b>: the cubes already in the city. A fourth cube of one color outbreaks.</li><li><b>Research station</b>: the small house left of the city.</li><li><b>Pawn</b>: below the city name. Color and shape tell the roles apart.</li><li><b>City name</b>: shown when zoomed in, and always listed in the city menu.</li>"),
      helpFigure("zoom", ["地图右上角的缩放按钮", "Zoom buttons at the top right of the map"],
        "<li><b>缩放按钮</b>：减号和加号放大缩小，Fit 显示全图，1:1 按原始大小显示。</li>",
        "<li><b>Zoom buttons</b>: minus and plus zoom, Fit shows the whole board and 1:1 shows native size.</li>"),
      helpFigure("hint", ["面板右上角的 Hint 按钮和状态条下方的提示条", "The Hint button in the panel header and the hint bar under the status bar"],
        "<li><b>Hint</b>：点开完整的排序建议和理由。</li><li><b>详情</b>：提示条收起后，点这里重新展开。</li>",
        "<li><b>Hint</b>: opens the full ranked suggestions with reasons.</li><li><b>Details</b>: reopens the hint after the bar was collapsed.</li>"),
      helpFigure("mobile", ["手机底部的手牌、小队、日志页签和收起按钮", "Phone tabs for Hand, Team and Log plus the collapse button"],
        "<li><b>Hand / Team / Log</b>：切换底部面板。</li><li><b>收起</b>：把底部面板收起来，把空间留给地图。</li>",
        "<li><b>Hand / Team / Log</b>: switch the bottom panels.</li><li><b>Collapse</b>: hides the bottom panels to give the map more room.</li>")),
  };

  const HELP = {
    gameId: GAME_ID,
    title: { zh: "瘟疫危机 · Pandemic", en: "Pandemic" },
    basic: {
      win: {
        zh: "小队必须在爆发(☣)达到 8 次、放不出所需的疾病方块或抽不满两张玩家牌之前，研发出四种解药(💊)才能获胜。",
        en: "Discover all four cures (💊) to win together before the eighth outbreak (☣) or the first time you cannot place a required disease cube or draw two player cards."
      },
      turn: {
        zh: "每回合做 4 个行动，然后抽 2 张玩家牌，最后按感染率翻开感染牌。",
        en: "Take 4 actions, then draw 2 player cards, then flip infection cards equal to the infection rate."
      },
      key: {
        zh: "一边治疗高危城市，一边尽快把 5 张同色城市牌带到研究站(🏥)研发解药(💊)。",
        en: "Treat dangerous cities while racing to bring 5 same-color City cards to a research station(🏥) and discover each cure(💊)."
      }
    },
    sections: [
      { id: "turn", label: { zh: "回合", en: "Turns" }, html: {
        zh: "<p>所有棋子从亚特兰大出发。玩家按座位轮流行动：先做 4 个行动，再抽 2 张玩家牌，最后翻开感染牌。回合结束时游戏暂停，所有玩家点击 Next Round 之后才轮到下一位。</p><p>手牌上限是 7 张。抽牌后或从队友手里拿到牌后超过 7 张，就必须立刻弃牌或打出事件牌(⚡)。所有手牌都是公开的，方便小队一起讨论。</p><p>开局时玩家牌堆按瘟疫牌数量分成几堆，每堆洗入 1 张瘟疫牌，最小的一堆放在最上面，所以第一张瘟疫牌会来得比较早。</p>" + FLOWS.turn.zh,
        en: "<p>Every pawn starts in Atlanta. Players act in seat order: take 4 actions, draw 2 player cards, then flip infection cards. The game pauses at the end of each turn until every player clicks Next Round.</p><p>The hand limit is 7 cards. If you exceed it after drawing or after receiving a card from a teammate, discard or play Event cards(⚡) immediately. All hands are open so the team can plan together.</p><p>At setup the player deck is split into equal piles, one Epidemic card is shuffled into each pile, and the smallest pile goes on top, so the first epidemic arrives fairly early.</p>" + FLOWS.turn.en
      } },
      { id: "actions", label: { zh: "行动", en: "Actions" }, html: {
        zh: "<p>点击地图上的城市，会弹出该城市当前可用的行动。移动类行动包括乘车或渡船前往相邻城市、弃掉目的地城市牌直飞(✈️)、弃掉所在城市牌包机飞往任意城市(🛫)，以及在两座研究站之间乘穿梭航班。</p><p>其他行动包括治疗疾病(🧪)移除 1 个方块，疾病已治愈时移除该颜色全部方块。建造研究站需要弃掉所在城市的牌。分享知识(🤝)是与同城队友交换城市牌。研发解药是在研究站弃掉 5 张同色城市牌。</p><p>规则要求每回合用完 4 个行动。本实现允许用 End Turn 提前结束并放弃剩余行动。调度员还可以移动其他玩家的棋子。</p>" + FLOWS.actions.zh,
        en: "<p>Tap a city on the map to see the actions available there. Movement actions are driving or ferrying to a connected city, a Direct Flight(✈️) that discards the destination card, a Charter Flight(🛫) that discards the card of your current city to fly anywhere, and a Shuttle Flight between two research stations.</p><p>Other actions are Treat Disease(🧪) to remove 1 cube, or all cubes of that color once the disease is cured. Build a Research Station by discarding the card of your current city. Share Knowledge(🤝) exchanges a City card with a teammate in the same city. Discover a Cure by discarding 5 same-color City cards at a research station.</p><p>The rules ask you to use all 4 actions. This implementation lets you press End Turn to give up the remaining actions. The Dispatcher may also move other players' pawns.</p>" + FLOWS.actions.en
      } },
      { id: "infection", label: { zh: "感染与瘟疫", en: "Infection" }, html: {
        zh: "<p>感染阶段按感染率翻牌，每张牌在城市里放 1 个该牌颜色的方块。已有 3 个同色方块时再次放置该色就发生爆发(☣)：爆发计数加 1，所有相连城市各放 1 个爆发颜色的方块，可能跨城连锁。一座城市可以同时有不同颜色的方块。爆发计数到 8 即失败。</p><p>抽到瘟疫牌时，感染率前进一格。然后从感染牌堆底抽 1 张牌，在该城市尝试放 3 个该牌颜色的方块；已有同色方块则补足到 3 个并爆发。最后把感染弃牌堆洗好放回牌堆顶（加剧），不再抽牌。</p><p>感染弃牌堆里的城市会在下次瘟疫后重新出现，值得优先处理。感染牌堆抽空时，弃牌堆会被洗成新牌堆。某种疾病被治愈且全地图没有该颜色方块时即被根除，之后该颜色的感染牌不再放方块。</p>",
        en: "<p>During the infection step, flip as many cards as the infection rate and place 1 cube matching each card's color. Trying to add a fourth cube of one color causes an outbreak (☣) instead. Each connected city receives one cube of the outbreak color, which can cause a chain reaction. A city may have several colors at once. The eighth outbreak loses the game.</p><p>An Epidemic advances the infection rate, then draws the bottom infection card and tries to add 3 cubes matching that card's color. If any are already present, fill to 3 and outbreak. Finally, Intensify shuffles the infection discard pile onto the top of the deck without drawing another card.</p><p>Cities in the Infection Discard Pile will return after the next epidemic, so treat them early. If the Infection Deck runs out, the discard pile is reshuffled into a new deck. A cured disease with no cubes of its color anywhere on the board is eradicated, and its infection cards then place nothing.</p>"
      } },
      { id: "roles", label: { zh: "角色", en: "Roles" }, html: { zh: rolesHelp(true) + "<p>角色由系统随机分配，每局每人一个。</p>" + FLOWS.roles.zh, en: rolesHelp(false) + "<p>Roles are assigned at random, one per player.</p>" + FLOWS.roles.en } },
      { id: "events", label: { zh: "事件牌", en: "Events" }, html: { zh: eventsHelp(true) + FLOWS.events.zh, en: eventsHelp(false) + FLOWS.events.en } },
      { id: "stations", label: { zh: "研究站", en: "Stations" }, html: {
        zh: "<p>研究站(🏥)是研发解药的地点。只有站在研究站上，才能弃掉 5 张同色城市牌研发解药(💊)。任意两座研究站之间可以乘穿梭航班，花 1 个行动直接飞过去，所以研究站也是快速移动的枢纽。</p><p>建造研究站要弃掉所在城市的城市牌，花 1 个行动。运营专家不用弃牌。版图上最多同时有 6 座，全部用完后，再建站时要从版图上搬一座过来。开局时亚特兰大已经有 1 座，另外几座放在起手牌对应的城市。</p><p>政府拨款(⚡)可以免费在任意城市建一座。研究站不会被感染或爆发影响，也没有其他行动能移除它。地图上城市左侧的小屋就是研究站，顶部状态条显示已放置的数量。</p>" + FLOWS.stations.zh,
        en: "<p>A research station(🏥) is where cures are discovered. Only while standing on a research station can you discard 5 same-color City cards to discover a cure(💊). Any two stations are joined by Shuttle Flights for 1 action, so stations are also travel hubs.</p><p>Build a station by discarding the City card of your current city for 1 action. The Operations Expert builds without discarding a card. At most 6 stations stand on the board at once, and once all 6 are placed, building means moving an existing station. Atlanta starts with one station and the other starting stations sit in cities shown on the dealt cards.</p><p>Government Grant(⚡) builds a station in any city for free. Stations are never affected by infection or outbreaks, and no other action removes them. The small house to the left of a city is its station, and the status bar shows how many are placed.</p>" + FLOWS.stations.en
      } },
      { id: "icons", label: { zh: "读懂地图", en: "Reading the map" }, html: {
        zh: "<ul><li>城市圆点表示感染牌会在这座城放哪种疾病方块：蓝色(🟦)、黄色(🟨)、黑色(⬛)或红色(🟥)。</li><li>圆点右上方的小方块表示城里已有的感染。城市已有三个同色方块时，再添一个就会爆发(☣)。</li><li>研究站(🏥)在城市圆点左侧，棋子在城市名称下方。用棋子的颜色和形状分辨各角色。</li></ul>" + FLOWS.icons.zh,
        en: "<ul><li>A city dot tells you which disease its infection card adds: blue (🟦), yellow (🟨), black (⬛), or red (🟥).</li><li>The small squares above and to the right of the dot show the cubes already in the city. Adding a cube when three of that color are already there causes an outbreak (☣).</li><li>Research stations (🏥) sit to the left of city dots, and pawns sit below city names. Use pawn colors and shapes to tell the roles apart.</li></ul>" + FLOWS.icons.en
      } }
    ]
  };

  const explanations = {
    config: { zh: "难度决定洗入玩家牌堆的瘟疫牌数量：入门 4 张、标准 5 张、英雄 6 张。只在开局前可改。", en: "Difficulty sets how many Epidemic cards go into the player deck: 4 for Introductory, 5 for Standard, 6 for Heroic. Changeable only before the game starts." },
    zoom: { zh: "放大或缩小地图。也可以在地图上滚动鼠标滚轮，或在手机上双指捏合。", en: "Zoom the map in or out. You can also use the mouse wheel over the map or pinch on a phone." },
    fit: { zh: "显示整张世界地图。处于全图状态时拖动不会移动地图。", en: "Show the whole world map. Dragging does not move the map while the full board is visible." },
    origin: { zh: "按原始大小显示地图，1 个地图单位等于 1 个像素。", en: "Show the map at native size, where 1 map unit equals 1 pixel." },
    tabs: { zh: "切换底部面板：手牌、小队、日志。", en: "Switch the bottom panels between Hand, Team and Log." },
    dock_toggle: { zh: "折叠或展开底部面板，把更多空间留给地图。", en: "Collapse or expand the bottom panels to give the map more room." },
    review: { zh: "回合结束时所有玩家都要确认。View board 只是暂时收起窗口，不会跳过确认。", en: "Every player must confirm at the end of a turn. View board only hides the window and does not confirm." },
    map: { zh: "世界地图上有 48 座城市，用连线相连。点击城市查看可用的行动。", en: "The world map shows 48 cities joined by connections. Tap a city to see the actions available there." },
    city: { zh: "城市。圆点颜色是它的疾病颜色，右上方的小方块是感染程度，左侧的小房子是研究站，下方是棋子。点击查看可用的行动。", en: "A city. The dot color is its disease color, the small squares to its upper right are its cubes, the house on the left is a research station and the markers below are pawns. Tap it for available actions." },
    turn: { zh: "当前行动者和剩余行动数。实心圆是剩余行动，空心圆是已用行动。", en: "Whose turn it is and how many actions remain. Filled dots are remaining actions and hollow dots are spent ones." },
    cures: { zh: "四种疾病的解药状态和方块库存。绿色内框表示已研发出解药，黑色内框表示已根除，数字是供应里剩余的方块数。", en: "Cure status and cube supply for the four diseases. A green inner frame means cured, a black one means eradicated, and the number is how many cubes remain in the supply." },
    outbreaks: { zh: "爆发计数。达到 8 次时全员失败。", en: "Outbreak count. The team loses when it reaches 8." },
    rate: { zh: "感染率。每发生一次瘟疫就前进一格，决定每次感染阶段翻几张感染牌。", en: "Infection rate. It advances with every epidemic and sets how many infection cards are flipped each infection step." },
    decks: { zh: "玩家牌堆和感染牌堆的剩余张数。玩家牌堆少于 2 张时需要抽牌即失败。", en: "Cards left in the player deck and the infection deck. Needing to draw with fewer than 2 player cards left loses the game." },
    end_turn: { zh: "放弃剩余行动并结束回合，接着抽 2 张牌并进入感染阶段。", en: "Give up the remaining actions and end the turn, then draw 2 cards and run the infection step." },
    hand: { zh: "你的手牌。城市牌按颜色排列，用于直飞、包机、建站、分享和研发解药。事件牌可以随时打出。所有人的手牌都是公开的。", en: "Your hand. City cards are color-coded and pay for flights, stations, sharing and cures. Event cards can be played at any time. Every hand is open." },
    team: { zh: "小队成员、角色、所在城市和手牌。", en: "Team members with their role, location and hand." },
    log: { zh: "按时间顺序记录的行动、抽牌和感染。", en: "A chronological record of actions, draws and infections." },
    move_drive: { zh: "乘车或渡船移动到与所在城市相连的城市，花费 1 个行动。", en: "Drive or ferry to a connected city for 1 action." },
    move_shuttle: { zh: "穿梭航班：从一座研究站飞到另一座研究站，花费 1 个行动，不受城市距离限制。起点和终点都必须有研究站(🏥)。", en: "Shuttle Flight: fly from one research station to another for 1 action, regardless of distance. Both the origin and the destination must have a research station(🏥)." },
    move_direct: { zh: "直飞：弃掉目的地城市牌，飞到该城市，花费 1 个行动。", en: "Direct Flight: discard the destination's City card and fly there for 1 action." },
    move_charter: { zh: "包机：弃掉所在城市的城市牌，飞到任意城市，花费 1 个行动。", en: "Charter Flight: discard the City card of your current city and fly to any city for 1 action." },
    move_join: { zh: "调度员专属：把任意棋子移动到有其他棋子的城市，花费 1 个行动。", en: "Dispatcher only: move any pawn to a city that contains another pawn for 1 action." },
    move_ops: { zh: "运营专家专属：每回合一次，在研究站弃掉任意一张城市牌，飞到任意城市。", en: "Operations Expert only: once per turn, discard any City card at a research station to fly to any city." },
    treat: { zh: "治疗疾病：移除所在城市所选颜色的方块。括号里是这次移除的数量。", en: "Treat Disease: remove cubes of the chosen color from your city. The number in brackets is how many this removes." },
    build: { zh: "建造研究站(🏥)：弃掉所在城市的城市牌，花费 1 个行动，运营专家不用弃牌。研究站用于研发解药和穿梭航班。6 座都用完时，这里会让你选择从哪座城市搬过来。", en: "Build a Research Station(🏥): discard the City card of your current city for 1 action, or nothing as the Operations Expert. Stations are needed to discover cures and to take Shuttle Flights. When all 6 are placed, this asks which city to move one from." },
    station: { zh: "研究站(🏥)。只有站在研究站上才能研发解药，任意两座研究站之间可以乘穿梭航班，花费 1 个行动。建造要弃掉所在城市的城市牌，运营专家不用弃牌。最多同时有 6 座，全部用完后再建站要搬一座过来。", en: "A research station(🏥). Cures can only be discovered while standing on a station, and any two stations are joined by a Shuttle Flight for 1 action. Building one discards the City card of your current city, except for the Operations Expert. At most 6 stations exist, so once all are placed a new one means moving an existing station." },
    stations: { zh: "版图上已放置的研究站(🏥)数量，上限 6 座。全部用完后再建站，要从版图上搬一座过来。", en: "Research stations(🏥) placed on the board, out of 6. Once all are placed, building another means moving an existing one." },
    share: { zh: "分享知识：与同城的队友交换一张城市牌。", en: "Share Knowledge: exchange a City card with a teammate in the same city." },
    cure: { zh: "研发解药：站在研究站(🏥)上，弃掉 5 张同色城市牌，科学家只需 4 张。第 4 种解药研发成功即获胜。", en: "Discover a Cure: while standing on a research station(🏥), discard 5 same-color City cards, or 4 for the Scientist. The fourth cure wins the game." },
    contingency: { zh: "应急规划师专属：从玩家弃牌堆取一张事件牌存到角色卡上。", en: "Contingency Planner only: take an Event card from the Player Discard Pile onto your role card." },
    pawn_select: { zh: "调度员可以选择要移动谁的棋子。再次点击取消，回到自己的棋子。", en: "The Dispatcher can choose whose pawn to move. Tap again to go back to your own pawn." },
    pick_confirm: { zh: "确认所选的牌并发送行动。", en: "Confirm the selected cards and send the action." },
    pick_cancel: { zh: "取消选牌。", en: "Cancel the card selection." },
    event_play: { zh: "打出这张事件牌。", en: "Play this Event card." },
    event_forecast: { zh: "按当前顺序把 6 张牌放回感染牌堆顶。最上面的牌最先被翻开。", en: "Put the 6 cards back on top of the Infection Deck in this order. The top card is flipped first." },
    event_airlift: { zh: "把所选棋子空运到这座城市。", en: "Airlift the chosen pawn to this city." },
    event_grant: { zh: "政府拨款：免费在所选城市建造一座研究站(🏥)。6 座都用完时改为搬一座过来。", en: "Government Grant: build a research station(🏥) in the chosen city for free. When all 6 are placed, move one here instead." },
    station_source: { zh: "六座研究站都已用完，选择把哪一座搬过来。", en: "All six research stations are placed, so choose which one to move here." },
    discard: { zh: "手牌超过 7 张，必须弃掉多余的牌。", en: "Your hand exceeds 7 cards, so discard the extra ones." },
    hint: { zh: "Hint 按当前局势列出你现在可以做的事，按优先级排序并说明理由。关闭面板后，最优先的一条会留在提示条里。点击带 Show 的条目可以直接跳到对应城市、事件牌或回顾面板。提示只使用公开信息。", en: "Hint lists what you can do now, ranked by priority with the reason for each suggestion. After closing the panel the top item stays in the hint bar. Tap an item marked Show to jump to that city, Event card or review panel. Hints use public information only." },
    hint_item: { zh: "一条建议：序号和颜色表示优先级，标题是要做的事，下面是理由。", en: "One suggestion: the number and color show its priority, the title is what to do and the text below is why." }
  };

  function init() {
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    if (typeof window.obgHelpLang === "function") lang = window.obgHelpLang();

    let view = null;
    let activeRoom = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let reviewKey = null;
    let forecastKey = null;
    let selectedCity = null;
    let menuPinned = false;
    let pick = null;
    let eventMode = null;
    let eventDraft = null;
    let movePawn = null;
    let highlightCity = null;
    let dockTab = "hand";
    let dockCollapsed = false;
    let logOpen = false;
    let hintVisible = false;
    let hintExplaining = false;
    let configDirty = false;
    let cameraTouched = false;
    let drag = null;
    let pinch = null;
    let moved = false;
    const pointers = new Map();
    const camera = { x: 0, y: 0, w: WORLD.width, h: WORLD.height };
    const menuActions = new Map();

    // The shared widgets load with the page. If they are missing the game still runs without Help and Explain.
    const sharedHelp = typeof window.obgCreateHelp === "function" && typeof window.obgCreateExplain === "function";
    const help = sharedHelp ? window.obgCreateHelp(HELP) : { open() {}, close() {} };
    const explain = sharedHelp ? window.obgCreateExplain({
      gameId: GAME_ID, attribute: "data-pd-explain", explanations: explanations,
      root: () => panel, button: byId("ExplainBtn"),
      bypass: ["#pandemicHelpBtn", "#pandemicHintBtn", "#pandemicExplainBtn", "#pandemicReviewClose", "#pandemicEventClose", ".obg-hint-dialog"]
    }) : { enter() {}, exit() {}, toggle() {}, isActive: () => false, refresh() {} };

    const me = () => view?.players.find((player) => player.player_id === view.you);
    const member = (id) => view?.players.find((player) => player.player_id === id);
    const playerName = (id) => member(id)?.name || "Spectator";
    const can = (kind) => !busy && Boolean(view?.legal_actions.includes(kind));
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    const svgEl = (tag, attrs, text) => {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, value);
      if (text != null) node.textContent = text;
      return node;
    };

    function send(action) {
      if (busy || !view || (typeof roomSessionReady !== "undefined" && !roomSessionReady)) return;
      busy = true;
      hideTip();
      socket.emit("game:action", { action: { ...action, step: view.step } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    // ------------------------------------------------------------------ camera
    function isFit() { return camera.w >= WORLD.width - 0.5; }
    function mapScale() {
      const rect = byId("Map").getBoundingClientRect();
      return Math.min(rect.width / camera.w, rect.height / camera.h) || 1;
    }
    function applyCamera() {
      const svg = byId("Map");
      svg.setAttribute("viewBox", camera.x + " " + camera.y + " " + camera.w + " " + camera.h);
      svg.classList.toggle("pd-pannable", !isFit());
      svg.classList.toggle("pd-far", mapScale() < (lang === "en" ? 0.7 : 0.6));
      byId("Fit").setAttribute("aria-pressed", String(isFit()));
      if (selectedCity) positionMenu();
    }
    function setCamera(x, y, width) {
      camera.w = clamp(width, MIN_VIEW_WIDTH, WORLD.width);
      camera.h = camera.w * WORLD.height / WORLD.width;
      camera.x = clamp(x, 0, WORLD.width - camera.w);
      camera.y = clamp(y, 0, WORLD.height - camera.h);
      cameraTouched = true;
      applyCamera();
    }
    function fitMap() { setCamera(0, 0, WORLD.width); }
    function originMap() {
      const width = clamp(byId("Map").getBoundingClientRect().width, MIN_VIEW_WIDTH, WORLD.width);
      setCamera(camera.x + (camera.w - width) / 2, camera.y + (camera.h - width * WORLD.height / WORLD.width) / 2, width);
    }
    function zoomBy(factor, cx, cy) {
      const width = clamp(camera.w * factor, MIN_VIEW_WIDTH, WORLD.width);
      const ratio = width / camera.w;
      setCamera(cx - (cx - camera.x) * ratio, cy - (cy - camera.y) * ratio, width);
    }
    function centerOn(cityId) {
      const city = CITY[cityId];
      if (city) setCamera(city.x - camera.w / 2, city.y - camera.h / 2, camera.w);
    }
    function defaultCamera() {
      if (window.innerWidth > MOBILE_WIDTH) { fitMap(); return; }
      // Phones start at a readable zoom around the active player instead of a tiny world overview.
      const width = clamp((byId("MapWrap").clientWidth || 390) / 0.75, MIN_VIEW_WIDTH, WORLD.width);
      const focus = CITY[member(view.active_player)?.location] || CITY.atlanta || WORLD.cities[0];
      camera.w = width;
      camera.h = width * WORLD.height / WORLD.width;
      camera.x = clamp(focus.x - width / 2, 0, WORLD.width - camera.w);
      camera.y = clamp(focus.y - camera.h / 2, 0, WORLD.height - camera.h);
      applyCamera();
    }
    function toMap(clientX, clientY) {
      const svg = byId("Map");
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      const matrix = svg.getScreenCTM();
      return matrix ? point.matrixTransform(matrix.inverse()) : { x: 0, y: 0 };
    }
    function cityToWrap(city) {
      const svg = byId("Map");
      const point = svg.createSVGPoint();
      point.x = city.x;
      point.y = city.y;
      const matrix = svg.getScreenCTM();
      const wrap = byId("MapWrap").getBoundingClientRect();
      const screen = matrix ? point.matrixTransform(matrix) : { x: wrap.left, y: wrap.top };
      return { x: screen.x - wrap.left, y: screen.y - wrap.top };
    }
    function syncHeight() {
      const table = byId("Table");
      if (window.innerWidth > MOBILE_WIDTH) { table.style.removeProperty("--pd-height"); return; }
      const top = table.getBoundingClientRect().top + window.scrollY;
      table.style.setProperty("--pd-height", Math.max(380, window.innerHeight - top - 20) + "px");
    }

    // ------------------------------------------------------------------ map
    function buildStaticMap() {
      const svg = byId("Map");
      const land = svgEl("path", { class: "pd-land", d: WORLD.land.map((ring) => "M" + ring.map((point) => point.join(",")).join("L") + "Z").join("") });
      const links = svgEl("g", { class: "pd-links" });
      for (const link of WORLD.links) {
        if (link.wrap) {
          links.append(svgEl("line", { class: "pd-link pd-wrap", x1: link.west.x, y1: link.west.y, x2: link.west.exit[0], y2: link.west.exit[1], stroke: hex(CITY[link.a].color) }));
          links.append(svgEl("line", { class: "pd-link pd-wrap", x1: link.east.exit[0], y1: link.east.exit[1], x2: link.east.x, y2: link.east.y, stroke: hex(CITY[link.b].color) }));
        } else {
          const a = CITY[link.a];
          const b = CITY[link.b];
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          links.append(svgEl("line", { class: "pd-link", x1: a.x, y1: a.y, x2: mx, y2: my, stroke: hex(a.color) }));
          links.append(svgEl("line", { class: "pd-link", x1: mx, y1: my, x2: b.x, y2: b.y, stroke: hex(b.color) }));
        }
      }
      svg.append(land, links, svgEl("g", { id: "pandemicCities" }), svgEl("g", { id: "pandemicPieces" }), svgEl("g", { id: "pandemicMarks" }));
      svg.dataset.built = "true";
    }

    function currentPawn() {
      if (!view) return null;
      if (movePawn && view.legal.moves[movePawn]) return movePawn;
      return view.you;
    }
    function legalDestinations() {
      const moves = view.legal.moves[currentPawn()] || {};
      return new Set(Object.keys(moves));
    }

    function renderMap() {
      const svg = byId("Map");
      if (!svg.dataset.built) buildStaticMap();
      const cities = byId("Cities");
      const pieces = byId("Pieces");
      const marks = byId("Marks");
      cities.replaceChildren();
      pieces.replaceChildren();
      marks.replaceChildren();
      const targets = eventMode ? null : legalDestinations();
      for (const city of WORLD.cities) {
        const group = svgEl("g", { class: "pd-city", "data-pd-city": city.id, "data-pd-explain": "city" });
        group.append(svgEl("circle", { class: "pd-node", cx: city.x, cy: city.y, r: 6.5, fill: hex(city.color) }));
        group.append(svgEl("text", { class: "pd-label", x: city.x, y: city.y + 18 }, cityName(city.id)));
        cities.append(group);
        if (eventMode) marks.append(svgEl("circle", { class: "pd-alltarget", cx: city.x, cy: city.y, r: 10 }));
        else if (targets.has(city.id)) marks.append(svgEl("circle", { class: "pd-target", cx: city.x, cy: city.y, r: 11 }));
      }
      for (const station of view.stations) {
        const city = CITY[station];
        if (!city) continue;
        const group = svgEl("g", { class: "pd-station-g", "data-pd-explain": "station" });
        group.append(svgEl("rect", { class: "pd-station-hit", x: city.x - 20, y: city.y - 10, width: 16, height: 20 }));
        group.append(svgEl("path", { class: "pd-station", d: "M" + (city.x - 17) + "," + (city.y - 1) + " l5,-5 l5,5 v7 h-10 z" }));
        group.append(svgEl("path", { class: "pd-station-cross", d: "M" + (city.x - 12) + "," + (city.y - 1) + " v5 M" + (city.x - 14.5) + "," + (city.y + 1.5) + " h5" }));
        pieces.append(group);
      }
      for (const city of WORLD.cities) {
        const stacks = cityCubeStacks(city.id);
        stacks.forEach(([color, count], row) => {
          for (let index = 0; index < count; index += 1) {
            pieces.append(svgEl("rect", { class: "pd-cube", "data-pd-cube-city": city.id, "data-pd-cube-color": color,
              x: city.x + 8 + index * 6.2, y: city.y - 13 - row * 6.2, width: 5.4, height: 5.4, rx: 1, fill: hex(color) }));
          }
        });
      }
      const byCity = {};
      view.players.forEach((player) => { (byCity[player.location] = byCity[player.location] || []).push(player); });
      for (const [cityId, list] of Object.entries(byCity)) {
        const city = CITY[cityId];
        if (!city) continue;
        list.forEach((player, index) => {
          const seat = view.players.indexOf(player);
          const x = city.x - (list.length - 1) * 5.5 + index * 11;
          const y = city.y + 27;
          const group = svgEl("g", { class: "pd-pawn" + (player.player_id === view.active_player ? " pd-active" : "") });
          group.append(svgEl("circle", { cx: x, cy: y, r: 5.2, fill: ROLE[player.role]?.color || "#555" }));
          group.append(svgEl("text", { x, y: y + 0.3 }, SHAPES[seat % SHAPES.length]));
          pieces.append(group);
        });
      }
      if (selectedCity && CITY[selectedCity]) marks.append(svgEl("circle", { class: "pd-selected", cx: CITY[selectedCity].x, cy: CITY[selectedCity].y, r: 13 }));
      if (highlightCity && CITY[highlightCity]) marks.append(svgEl("circle", { class: "pd-pulse", cx: CITY[highlightCity].x, cy: CITY[highlightCity].y, r: 14 }));
    }

    function onMapTap(clientX, clientY, pointerType) {
      if (!view) return;
      const spot = toMap(clientX, clientY);
      const scale = mapScale();
      const limit = pointerType === "mouse" ? 16 : 26;
      let best = null;
      let bestDistance = limit;
      for (const city of WORLD.cities) {
        const distance = Math.hypot(city.x - spot.x, city.y - spot.y) * scale;
        if (distance < bestDistance) { bestDistance = distance; best = city.id; }
      }
      if (best) { selectedCity = best; highlightCity = null; render(); return; }
      if (!menuPinned && selectedCity) { selectedCity = null; render(); }
    }

    // ------------------------------------------------------------------ city menu
    function cityCubeStacks(cityId) {
      const cubes = view.cubes_by_color?.[cityId] ?? { [CITY[cityId].color]: view.cubes?.[cityId] || 0 };
      return COLORS.filter((color) => cubes[color]).map((color) => [color, cubes[color]]);
    }

    function infectionCubes(cityId) {
      return cityCubeStacks(cityId).find(([color]) => color === CITY[cityId].color)?.[1] || 0;
    }

    function cityActions(cityId) {
      const actions = [];
      const player = me();
      if (!player) return actions;
      if (eventMode) {
        if (eventMode.card === "airlift" && eventMode.pawn) {
          actions.push({ explain: "event_airlift", label: "✈️ Airlift " + esc(playerName(eventMode.pawn)) + " here", run: () => send({ type: "event", card: "airlift", pawn: eventMode.pawn, city: cityId }) });
        }
        if (eventMode.card === "government_grant") {
          if (view.stations.includes(cityId)) {
            actions.push({ explain: "event_grant", label: "🏥 Station already here", disabled: true, run: () => {} });
          } else if (view.station_supply <= 0) {
            actions.push({ explain: "event_grant", label: "🏥 Move a station here", sources: view.stations.filter((station) => station !== cityId), run: (source) => send({ type: "event", card: "government_grant", city: cityId, source }) });
          } else {
            actions.push({ explain: "event_grant", label: "🏥 Build a station here (free)", run: () => send({ type: "event", card: "government_grant", city: cityId }) });
          }
        }
        return actions;
      }
      if (view.phase !== "actions" || view.active_player !== view.you) return actions;
      const pawn = currentPawn();
      const modes = view.legal.moves[pawn] || {};
      const origin = member(pawn)?.location;
      const who = pawn === view.you ? "" : esc(playerName(pawn)) + " ";
      const move = (mode, label, extra) => ({ explain: "move_" + mode, label, run: () => send({ type: "move", pawn, mode, city: cityId, ...extra }) });
      for (const mode of modes[cityId] || []) {
        if (mode === "drive") actions.push(move("drive", "🚗 " + who + "Drive here"));
        else if (mode === "shuttle") actions.push(move("shuttle", "🚄 " + who + "Shuttle flight"));
        else if (mode === "join") actions.push(move("join", "🤝 Bring " + who.trim() + " here"));
        else if (mode === "direct") actions.push(move("direct", "✈️ " + who + "Direct flight · discard " + esc(cityName(cityId)), { card: cityId }));
        else if (mode === "charter") actions.push(move("charter", "🛫 " + who + "Charter flight · discard " + esc(cityName(origin)), { card: origin }));
        else if (mode === "ops") {
          const cityCards = player.hand.filter((card) => CITY[card]);
          if (cityCards.length === 1) actions.push(move("ops", "🛫 Station flight · discard " + esc(cityName(cityCards[0])), { card: cityCards[0] }));
          else actions.push({ explain: "move_ops", label: "🛫 Station flight · choose a card", run: () => startPick({ kind: "ops", need: 1, city: cityId }) });
        }
      }
      if (pawn !== view.you || player.location !== cityId) return actions;
      for (const [color, amount] of Object.entries(view.legal.treat)) {
        actions.push({ explain: "treat", label: "🧪 Treat " + esc(colorName(color)) + " (−" + amount + ")", run: () => send({ type: "treat", color }) });
      }
      const build = view.legal.build;
      if (build) {
        const label = "🏥 Build station" + (build.free ? " (free)" : " · discard " + esc(cityName(build.card)));
        if (build.needs_from) actions.push({ explain: "build", label, sources: build.sources, run: (source) => send({ type: "build", city: cityId, source }) });
        else actions.push({ explain: "build", label, run: () => send({ type: "build", city: cityId }) });
      }
      for (const option of view.legal.share) {
        const give = option.from === view.you;
        const other = playerName(give ? option.to : option.from);
        actions.push({ explain: "share", label: "🤝 " + (give ? "Give " : "Take ") + esc(cityName(option.card)) + (give ? " to " : " from ") + esc(other), run: () => send({ type: "share", from: option.from, to: option.to, card: option.card }) });
      }
      for (const [color, need] of Object.entries(view.legal.cure)) {
        actions.push({ explain: "cure", label: "💊 Discover the " + esc(colorName(color)) + " cure", run: () => startPick({ kind: "cure", need, color }) });
      }
      for (const card of view.legal.contingency) {
        actions.push({ explain: "contingency", label: "🗂️ Store " + esc(eventName(card)), run: () => send({ type: "contingency", card }) });
      }
      return actions;
    }

    function renderMenu() {
      const menu = byId("Menu");
      menuActions.clear();
      if (!view || !selectedCity || !CITY[selectedCity]) { menu.classList.add("hidden"); menu.innerHTML = ""; return; }
      const city = CITY[selectedCity];
      const cubes = cityCubeStacks(selectedCity).map(([color, amount]) =>
        "<span aria-label=\"" + esc(colorName(color)) + "\" class=\"pd-swatch\" style=\"background:" + hex(color) + "\"></span> ×" + amount).join(" · ");
      const here = view.players.filter((player) => player.location === selectedCity);
      const actions = cityActions(selectedCity);
      let html = "<div class=\"pd-menu-head\"><span class=\"pd-swatch\" style=\"background:" + hex(city.color) + "\"></span><strong>" + esc(cityName(selectedCity)) + "</strong><small>" + esc(cityOther(selectedCity)) + "</small>"
        + "<span class=\"pd-menu-tools\"><button type=\"button\" data-pd-pin aria-pressed=\"" + menuPinned + "\" aria-label=\"Pin menu\" title=\"Pin\">📌</button><button type=\"button\" data-pd-close aria-label=\"Close menu\" title=\"Close\">×</button></span></div>";
      html += "<div class=\"pd-menu-info\">" + (cubes || (lang === "en" ? "No cubes" : "无方块"))
        + (view.stations.includes(selectedCity) ? " · <span data-pd-explain=\"station\">🏥</span>" : "") + (here.length ? " · " + here.map((player) => esc(player.name)).join(", ") : "") + "</div>";
      actions.forEach((action, index) => {
        menuActions.set(String(index), action);
        html += "<button type=\"button\" class=\"pd-menu-action" + (action.explain === "treat" || action.explain === "cure" ? " pd-primary" : "") + "\" data-pd-action=\"" + index + "\" data-pd-explain=\"" + action.explain + "\"" + (action.disabled ? " disabled" : "") + ">" + action.label + "</button>";
        if (action.sources) {
          html += "<select data-pd-source=\"" + index + "\" data-pd-explain=\"station_source\" aria-label=\"Station to move\">" + action.sources.map((station) => "<option value=\"" + esc(station) + "\">" + esc(cityName(station)) + "</option>").join("") + "</select>";
        }
      });
      if (!actions.length) {
        const waiting = lang === "en" ? "Waiting for " + esc(playerName(view.active_player)) + "." : "等待 " + esc(playerName(view.active_player)) + "。";
        html += "<div class=\"pd-menu-empty\">" + (eventMode ? (lang === "en" ? "Choose another city." : "请选择另一座城市。") : view.active_player === view.you ? (lang === "en" ? "No action available here." : "这里没有可用的行动。") : waiting) + "</div>";
      }
      menu.innerHTML = html;
      menu.classList.remove("hidden");
      positionMenu();
    }

    function positionMenu() {
      const menu = byId("Menu");
      const wrap = byId("MapWrap");
      if (!view || !selectedCity || menu.classList.contains("hidden")) return;
      const spot = cityToWrap(CITY[selectedCity]);
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      let left = spot.x + 16;
      let top = spot.y + 12;
      if (left + width > wrap.clientWidth - 6) left = spot.x - width - 16;
      if (top + height > wrap.clientHeight - 6) top = spot.y - height - 12;
      if (menuPinned) { left = 6; top = 6; }
      menu.style.left = clamp(left, 6, Math.max(6, wrap.clientWidth - width - 6)) + "px";
      menu.style.top = clamp(top, 6, Math.max(6, wrap.clientHeight - height - 6)) + "px";
    }

    function runMenuAction(id) {
      const action = menuActions.get(id);
      if (!action || action.disabled) return;
      const select = byId("Menu").querySelector("[data-pd-source=\"" + id + "\"]");
      action.run(select ? select.value : undefined);
    }

    // ------------------------------------------------------------------ picking cards
    function effectivePick() {
      if (!view) return null;
      if (pick) return pick;
      if (view.phase === "discard" && view.legal.discard > 0 && view.active_player === view.you) {
        return { kind: "discard", need: view.legal.discard, selected: [], auto: true };
      }
      return null;
    }
    function startPick(options) {
      pick = { ...options, selected: [] };
      selectedCity = null;
      render();
    }
    function pickEligible(active, card) {
      if (active.kind === "cure") return CITY[card]?.color === active.color;
      if (active.kind === "ops") return Boolean(CITY[card]);
      return true;
    }
    function pickLabel(active) {
      if (active.kind === "discard") return (lang === "en" ? "Discard down to " : "弃牌至 ") + view.hand_limit;
      if (active.kind === "cure") return (lang === "en" ? "Select " : "选择 ") + active.need + " " + colorName(active.color) + (lang === "en" ? " cards for the cure" : "牌研发解药");
      return lang === "en" ? "Select a City card for the flight" : "选择一张城市牌用于飞行";
    }
    function onCardClick(card) {
      if (!view) return;
      const active = effectivePick();
      if (active) {
        if (!pickEligible(active, card)) return;
        if (!pick || pick.kind !== active.kind) pick = { kind: active.kind, need: active.need, color: active.color, city: active.city, selected: [] };
        if (pick.selected.includes(card)) pick.selected = pick.selected.filter((entry) => entry !== card);
        else if (pick.selected.length < pick.need) pick.selected = [...pick.selected, card];
        render();
        return;
      }
      if (EVENT[card] && view.legal.events[card]) { openEventDialog(card, false); return; }
      if (CITY[card]) { highlightCity = card; selectedCity = card; render(); }
    }
    function confirmPick() {
      const active = effectivePick();
      if (!active || active.selected.length !== active.need) return;
      if (active.kind === "discard") send({ type: "discard", cards: active.selected });
      else if (active.kind === "cure") send({ type: "cure", cards: active.selected });
      else if (active.kind === "ops") send({ type: "move", pawn: view.you, mode: "ops", city: active.city, card: active.selected[0] });
      pick = null;
    }

    // ------------------------------------------------------------------ events
    function openEventDialog(card, arranging) {
      eventDraft = { card, infection: null, order: arranging ? [...view.legal.forecast.cards] : null };
      renderEventDialog();
      const dialog = byId("Event");
      if (!dialog.open) dialog.showModal();
    }
    function closeEventDialog() {
      eventDraft = null;
      byId("Event").close();
    }
    function renderEventDialog() {
      if (!eventDraft || !view) return;
      const card = eventDraft.card;
      const info = EVENT[card];
      byId("EventTitle").textContent = eventName(card) + " · " + (lang === "en" ? info.name_zh : info.name);
      const body = byId("EventBody");
      const actions = byId("EventActions");
      const text = "<p>" + esc(lang === "en" ? info.text : info.text_zh) + "</p>";
      if (card === "forecast") {
        body.innerHTML = text + "<div class=\"pd-event-list\">" + eventDraft.order.map((cityId, index) => (
          "<div class=\"pd-event-row\"><span class=\"pd-swatch\" style=\"background:" + hex(CITY[cityId].color) + "\"></span><span class=\"pd-grow\">" + esc(cityName(cityId)) + " <small>" + infectionCubes(cityId) + " × " + esc(colorName(CITY[cityId].color)) + "</small></span>"
          + "<button type=\"button\" data-pd-event=\"up\" data-index=\"" + index + "\" aria-label=\"Move up\"" + (index === 0 ? " disabled" : "") + ">↑</button>"
          + "<button type=\"button\" data-pd-event=\"down\" data-index=\"" + index + "\" aria-label=\"Move down\"" + (index === eventDraft.order.length - 1 ? " disabled" : "") + ">↓</button></div>"
        )).join("") + "</div><p class=\"pd-muted\">" + (lang === "en" ? "The top card is flipped first." : "最上面的牌最先被翻开。") + "</p>";
        actions.innerHTML = "<span class=\"pd-spacer\"></span><button type=\"button\" class=\"pd-primary\" data-pd-event=\"play\" data-pd-explain=\"event_forecast\">" + (lang === "en" ? "Play" : "打出") + "</button>";
      } else if (card === "resilient_population") {
        const rows = view.infection_discard.map((cityId) => (
          "<button type=\"button\" class=\"pd-event-row" + (eventDraft.infection === cityId ? " pd-picked" : "") + "\" data-pd-event=\"infection\" data-city=\"" + esc(cityId) + "\"><span class=\"pd-swatch\" style=\"background:" + hex(CITY[cityId].color) + "\"></span><span class=\"pd-grow\">" + esc(cityName(cityId)) + "</span><small>" + infectionCubes(cityId) + " × " + esc(colorName(CITY[cityId].color)) + "</small></button>"
        )).join("");
        body.innerHTML = text + "<div class=\"pd-event-list\">" + (rows || "<p class=\"pd-muted\">The infection discard pile is empty.</p>") + "</div>";
        actions.innerHTML = "<span class=\"pd-spacer\"></span><button type=\"button\" class=\"pd-primary\" data-pd-event=\"play\" data-pd-explain=\"event_play\"" + (eventDraft.infection ? "" : " disabled") + ">" + (lang === "en" ? "Play" : "打出") + "</button>";
      } else if (card === "airlift") {
        body.innerHTML = text + "<div class=\"pd-event-list\">" + view.players.map((player, index) => (
          "<button type=\"button\" class=\"pd-event-row\" data-pd-event=\"pawn\" data-pawn=\"" + esc(player.player_id) + "\"><span class=\"pd-seat\" style=\"background:" + (ROLE[player.role]?.color || "#555") + "\">" + SHAPES[index % SHAPES.length] + "</span><span class=\"pd-grow\">" + esc(player.name) + "</span><small>" + esc(cityName(player.location)) + "</small></button>"
        )).join("") + "</div><p class=\"pd-muted\">" + (lang === "en" ? "Pick a pawn, then tap a city on the map." : "先选棋子，再点击地图上的城市。") + "</p>";
        actions.innerHTML = "";
      } else if (card === "government_grant") {
        body.innerHTML = text + "<p class=\"pd-muted\">" + (lang === "en" ? "Close this window, then tap a city on the map." : "关闭此窗口后，点击地图上的城市。") + "</p>";
        actions.innerHTML = "<span class=\"pd-spacer\"></span><button type=\"button\" class=\"pd-primary\" data-pd-event=\"play\" data-pd-explain=\"event_play\">" + (lang === "en" ? "Choose a city" : "选择城市") + "</button>";
      } else {
        body.innerHTML = text;
        actions.innerHTML = "<span class=\"pd-spacer\"></span><button type=\"button\" class=\"pd-primary\" data-pd-event=\"play\" data-pd-explain=\"event_play\">" + (lang === "en" ? "Play" : "打出") + "</button>";
      }
    }
    function onEventDialogClick(button) {
      const kind = button.dataset.pdEvent;
      if (kind === "up" || kind === "down") {
        const index = Number(button.dataset.index);
        const other = kind === "up" ? index - 1 : index + 1;
        const order = eventDraft.order;
        if (other < 0 || other >= order.length) return;
        [order[index], order[other]] = [order[other], order[index]];
        renderEventDialog();
      } else if (kind === "infection") {
        eventDraft.infection = button.dataset.city;
        renderEventDialog();
      } else if (kind === "pawn") {
        eventMode = { card: "airlift", pawn: button.dataset.pawn };
        closeEventDialog();
        render();
      } else if (kind === "play") {
        const card = eventDraft.card;
        if (card === "forecast") {
          const order = eventDraft.order;
          closeEventDialog();
          send(order ? { type: "event", card, order } : { type: "event", card });
        } else if (card === "resilient_population") {
          const infectionCard = eventDraft.infection;
          closeEventDialog();
          send({ type: "event", card, infection_card: infectionCard });
        } else if (card === "government_grant") {
          eventMode = { card };
          closeEventDialog();
          render();
        } else {
          closeEventDialog();
          send({ type: "event", card });
        }
      }
    }
    function renderBanner() {
      const hint = byId("Banner");
      let text = "";
      if (eventMode) {
        text = eventMode.card === "airlift"
          ? (lang === "en" ? "✈️ Airlift: tap a city for " : "✈️ 空运：点击城市，把 ") + esc(playerName(eventMode.pawn)) + (lang === "en" ? "" : " 送过去")
          : (lang === "en" ? "🏥 Government Grant: tap a city" : "🏥 政府拨款：点击一座城市");
      } else if (view.legal.forecast && view.legal.forecast.player !== view.you) {
        text = esc(playerName(view.legal.forecast.player)) + (lang === "en" ? " is arranging Forecast" : " 正在排列预测");
      }
      if (!text) { hint.classList.add("hidden"); hint.innerHTML = ""; return; }
      hint.classList.remove("hidden");
      hint.innerHTML = "<span>" + text + "</span>" + (eventMode ? "<button type=\"button\" data-pd-event-cancel>" + (lang === "en" ? "Cancel" : "取消") + "</button>" : "");
    }

    // ------------------------------------------------------------------ panels
    function renderStatus() {
      const active = view.active_player;
      const mine = active && active === view.you;
      const pips = "●".repeat(Math.max(0, view.actions_left)) + "○".repeat(Math.max(0, 4 - view.actions_left));
      let html = "";
      if (view.phase === "review") html += "<span class=\"pd-chip pd-wait\" data-pd-explain=\"review\">" + (lang === "en" ? "Turn " : "第 ") + view.review.turn + (lang === "en" ? " review" : " 回合回顾") + "</span>";
      else if (view.phase === "final" || view.phase === "game_over") html += "<span class=\"pd-chip pd-wait\">" + (view.result?.won ? "🏆 " + (lang === "en" ? "Victory" : "胜利") : "☣ " + (lang === "en" ? "Defeat" : "失败")) + "</span>";
      else html += "<span class=\"pd-chip " + (mine ? "pd-turn" : "pd-wait") + "\" data-pd-explain=\"turn\" data-pd-tip=\"" + (lang === "en" ? "Whose turn it is and how many actions remain." : "当前行动者和剩余行动数。") + "\">" + (mine ? (lang === "en" ? "Your turn" : "你的回合") : esc(playerName(active)) + (lang === "en" ? "'s turn" : " 的回合")) + " <span class=\"pd-pips\">" + pips + "</span></span>";
      html += "<span class=\"pd-chip" + (view.outbreaks >= 6 ? " pd-danger" : "") + "\" data-pd-explain=\"outbreaks\" data-pd-tip=\"" + (lang === "en" ? "Outbreaks so far. The team loses at 8." : "已发生的爆发次数，达到 8 次全员失败。") + "\">☣ <strong>" + view.outbreaks + "</strong>/" + view.max_outbreaks + "</span>";
      html += "<span class=\"pd-chip\" data-pd-explain=\"rate\" data-pd-tip=\"" + (lang === "en" ? "Infection rate track. It advances with each epidemic." : "感染率轨道，每次瘟疫前进一格。") + "\"><span class=\"pd-rate\">" + view.infection_rate_track.map((rate, index) => "<span class=\"" + (index === Math.min(view.epidemics, view.infection_rate_track.length - 1) ? "pd-on" : "") + "\">" + rate + "</span>").join("") + "</span></span>";
      html += "<span class=\"pd-chip\" data-pd-explain=\"cures\" data-pd-tip=\"" + (lang === "en" ? "Cure status and cubes left for each disease." : "四种疾病的解药状态与剩余方块数。") + "\">" + COLORS.map((color) => {
        const state = view.eradicated[color] ? " pd-eradicated" : view.cures[color] ? " pd-cured" : "";
        return "<span class=\"pd-swatch" + state + "\" style=\"background:" + hex(color) + "\"></span>" + (view.eradicated[color] ? "✗" : view.cures[color] ? "✓" : "") + "<small>" + view.supply[color] + "</small>";
      }).join(" ") + "</span>";
      html += "<span class=\"pd-chip\" data-pd-explain=\"stations\" data-pd-tip=\"" + (lang === "en" ? "Research stations placed, out of 6." : "已放置的研究站数量，上限 6 座。") + "\">🏥 <strong>" + (view.max_stations - view.station_supply) + "</strong>/" + view.max_stations + "</span>";
      html += "<span class=\"pd-chip\" data-pd-explain=\"decks\" data-pd-tip=\"" + (lang === "en" ? "Player deck and infection deck sizes." : "玩家牌堆与感染牌堆剩余张数。") + "\">🃏 <strong>" + view.player_deck_count + "</strong> · 🦠 <strong>" + view.infection_deck_count + "</strong></span>";
      if (view.quiet_night) html += "<span class=\"pd-chip\" data-pd-tip=\"" + (lang === "en" ? "The next infection step will be skipped." : "下一次感染阶段将被跳过。") + "\">🌙</span>";
      if (mine && view.phase === "actions" && view.legal_actions.includes("end_turn")) {
        html += "<button type=\"button\" class=\"pd-chip pd-endturn\" data-pd-end-turn data-pd-explain=\"end_turn\"" + (can("end_turn") ? "" : " disabled") + ">" + (busy ? "Sending…" : "End Turn") + "</button>";
      }
      byId("Status").innerHTML = html;
    }

    function cardHTML(card, options) {
      const active = options.pick;
      const selected = active && active.selected.includes(card);
      const eligible = !active || pickEligible(active, card);
      const playable = !active && Boolean(EVENT[card] && view.legal.events[card]);
      if (EVENT[card]) {
        const info = EVENT[card];
        explanations["card_" + card] = { zh: "事件牌 " + info.name_zh + "：" + info.text_zh, en: "Event card " + info.name + ": " + info.text };
        return "<button type=\"button\" class=\"pd-card pd-event" + (options.stored ? " pd-stored" : "") + (selected ? "" : eligible ? "" : " pd-dim") + (playable ? " pd-playable" : "") + "\" data-pd-card=\"" + esc(card) + "\" data-pd-explain=\"card_" + esc(card) + "\" aria-pressed=\"" + Boolean(selected) + "\"><span class=\"pd-card-name\">" + esc(eventName(card)) + "</span><span class=\"pd-card-sub\">" + esc(lang === "en" ? info.name_zh : info.name) + "</span></button>";
      }
      const city = CITY[card];
      explanations["card_" + card] = {
        zh: city.name_zh + "（" + city.name + "）城市牌，" + WORLD.colors[city.color].name_zh + "。可用于直飞、包机、建站、分享，或集齐同色牌研发解药。",
        en: city.name + " City card, " + WORLD.colors[city.color].name + ". Use it for a Direct Flight, a Charter Flight, a research station, sharing, or a set of same-color cards for a cure."
      };
      return "<button type=\"button\" class=\"pd-card" + (selected ? "" : eligible ? "" : " pd-dim") + "\" data-pd-card=\"" + esc(card) + "\" data-pd-explain=\"card_" + esc(card) + "\" aria-pressed=\"" + Boolean(selected) + "\" style=\"--pd-color:" + hex(city.color) + "\"><span class=\"pd-card-bar\"></span><span class=\"pd-card-name\">" + esc(cityName(card)) + "</span><span class=\"pd-card-sub\">" + esc(cityOther(card)) + "</span></button>";
    }

    function renderHand() {
      const pane = byId("HandPane");
      const player = me();
      if (!player) { pane.innerHTML = "<p class=\"pd-muted\">Spectating.</p>"; return; }
      const active = effectivePick();
      let html = "<div class=\"pd-pane-head\"><h3>🃏 " + (lang === "en" ? "Your hand" : "你的手牌") + " <span class=\"pd-count\">" + player.hand.length + "/" + view.hand_limit + "</span></h3></div>";
      if (active) {
        html += "<div class=\"pd-pick\" data-pd-explain=\"" + (active.kind === "discard" ? "discard" : "pick_confirm") + "\"><span>" + esc(pickLabel(active)) + " · " + active.selected.length + "/" + active.need + "</span>"
          + "<button type=\"button\" class=\"pd-primary\" data-pd-pick-confirm" + (active.selected.length === active.need ? "" : " disabled") + ">" + (lang === "en" ? "Confirm" : "确认") + "</button>"
          + (active.auto ? "" : "<button type=\"button\" data-pd-pick-cancel>" + (lang === "en" ? "Cancel" : "取消") + "</button>") + "</div>";
      }
      html += "<div class=\"pd-cards\">" + player.hand.map((card) => cardHTML(card, { pick: active })).join("") + (player.stored ? cardHTML(player.stored, { pick: null, stored: true }) : "") + "</div>";
      if (!player.hand.length && !player.stored) html += "<p class=\"pd-muted\">" + (lang === "en" ? "No cards yet." : "还没有手牌。") + "</p>";
      pane.innerHTML = html;
    }

    function miniHTML(card, stored) {
      if (EVENT[card]) return "<span class=\"pd-mini pd-event" + (stored ? " pd-stored" : "") + "\" data-pd-tip=\"" + esc(eventName(card)) + (stored ? " (stored)" : "") + "\">⚡ " + esc(eventName(card)) + "</span>";
      return "<span class=\"pd-mini\" data-pd-tip=\"" + esc(cityName(card) + " · " + colorName(CITY[card].color)) + "\"><span class=\"pd-swatch\" style=\"background:" + hex(CITY[card].color) + "\"></span>" + esc(cityName(card)) + "</span>";
    }

    function renderTeam() {
      const pane = byId("TeamPane");
      const player = me();
      const dispatcher = player && view.phase === "actions" && view.active_player === view.you && player.role === "dispatcher";
      let html = "<div class=\"pd-pane-head\"><h3>👥 " + (lang === "en" ? "Team" : "小队") + "</h3></div><div class=\"pd-team\">";
      view.players.forEach((entry, index) => {
        const role = ROLE[entry.role];
        explanations["pawn_" + entry.player_id] = {
          zh: entry.name + "，角色是" + role.name_zh + "。" + role.ability_zh + " 所在城市：" + cityName(entry.location) + "。",
          en: entry.name + " plays the " + role.name + ". " + role.ability + " Location: " + cityName(entry.location) + "."
        };
        html += "<div class=\"pd-member" + (entry.player_id === view.active_player ? " pd-active" : "") + "\" data-pd-explain=\"pawn_" + esc(entry.player_id) + "\"><div class=\"pd-member-head\">"
          + "<span class=\"pd-seat\" style=\"background:" + (role?.color || "#555") + "\">" + SHAPES[index % SHAPES.length] + "</span>"
          + "<span class=\"pd-member-name\">" + esc(entry.name) + (entry.player_id === view.you ? (lang === "en" ? " (you)" : "（你）") : "") + "</span>"
          + "<span class=\"pd-member-role\">" + esc(roleName(entry.role)) + "</span>"
          + "<span class=\"pd-member-loc\">📍 " + esc(cityName(entry.location)) + "</span>"
          + (dispatcher ? "<span class=\"pd-member-tools\"><button type=\"button\" data-pd-pawn=\"" + esc(entry.player_id) + "\" aria-pressed=\"" + (movePawn === entry.player_id) + "\" data-pd-explain=\"pawn_select\">" + (movePawn === entry.player_id ? (lang === "en" ? "Moving" : "移动中") : (lang === "en" ? "Move" : "移动")) + "</button></span>" : "")
          + "</div><div class=\"pd-minis\">" + (entry.hand.map((card) => miniHTML(card, false)).join("") || "<span class=\"pd-muted\">" + (lang === "en" ? "No cards" : "无手牌") + "</span>") + (entry.stored ? miniHTML(entry.stored, true) : "") + "</div></div>";
      });
      pane.innerHTML = html + "</div>";
    }

    function renderLog() {
      const pane = byId("LogPane");
      const items = view.log.slice(-40).reverse().map((entry) => "<li>" + (entry.player ? "<b>" + esc(playerName(entry.player)) + "</b> " : "") + esc(lang === "en" ? entry.text : entry.text_zh) + "</li>").join("");
      pane.innerHTML = "<details class=\"pd-log\"" + (logOpen ? " open" : "") + " data-pd-explain=\"log\"><summary>📜 " + (lang === "en" ? "Activity log" : "行动日志") + " · " + view.log.length + "</summary><ol>" + (items || "<li>" + (lang === "en" ? "Nothing yet." : "暂无记录。") + "</li>") + "</ol></details>";
      const details = pane.querySelector("details");
      if (details) details.addEventListener("toggle", () => { logOpen = details.open; });
    }

    function renderDock() {
      panel.querySelectorAll("[data-pd-tab]").forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.pdTab === dockTab)));
      byId("HandPane").classList.toggle("pd-active", dockTab === "hand");
      byId("TeamPane").classList.toggle("pd-active", dockTab === "team");
      byId("LogPane").classList.toggle("pd-active", dockTab === "log");
      byId("Dock").classList.toggle("pd-collapsed", dockCollapsed);
      byId("DockToggle").textContent = dockCollapsed ? "▴" : "▾";
    }

    function chipHTML(card) {
      if (EVENT[card]) return "<span class=\"pd-mini pd-event\">⚡ " + esc(eventName(card)) + "</span>";
      return "<span class=\"pd-mini\"><span class=\"pd-swatch\" style=\"background:" + hex(CITY[card].color) + "\"></span>" + esc(cityName(card)) + "</span>";
    }

    function reviewBodyHTML() {
      if (view.phase === "review") {
        const rows = view.review.events.map((event) => {
          if (event.type === "draw") return "<li>🃏 " + (lang === "en" ? "Drew" : "抽到") + " " + event.cards.map(chipHTML).join(" ") + "</li>";
          if (event.type === "epidemic") return "<li>☣ " + (lang === "en" ? "Epidemic in" : "瘟疫") + " " + chipHTML(event.city) + (event.outbreaks ? " · " + event.outbreaks + " outbreak(s)" : "") + "</li>";
          if (event.type === "infect") return "<li>🦠 " + chipHTML(event.city) + (event.outbreaks ? " · " + event.outbreaks + " outbreak(s)" : "") + "</li>";
          if (event.type === "quiet_night") return "<li>🌙 " + (lang === "en" ? "One Quiet Night: the infection step was skipped." : "宁静一夜：跳过了感染阶段。") + "</li>";
          return "";
        }).join("");
        return "<p><strong>" + esc(playerName(view.review.player)) + "</strong> " + (lang === "en" ? "finished the turn. Check the board, then continue." : "结束了回合。先看看版图，再继续。") + "</p><ul>" + (rows || "<li>" + (lang === "en" ? "No infection this turn." : "本回合没有感染。") + "</li>") + "</ul><p class=\"pd-muted\">☣ " + view.outbreaks + "/" + view.max_outbreaks + " · 🃏 " + view.player_deck_count + " · 🦠 " + view.infection_deck_count + "</p>";
      }
      const result = view.result || { won: false, reason: "cures" };
      const reasons = {
        cures: ["All four cures were discovered.", "四种解药全部研发成功。"],
        outbreaks: ["Eight outbreaks caused a worldwide panic.", "爆发达到 8 次，全球恐慌。"],
        cubes: ["A disease ran out of cubes.", "某种疾病的方块用完了。"],
        time: ["The player deck ran out.", "玩家牌堆耗尽。"]
      };
      const reason = L({ zh: reasons[result.reason][1], en: reasons[result.reason][0] });
      const stats = view.players.map((player) => "<tr><td>" + esc(player.name) + "</td><td>" + esc(roleName(player.role)) + "</td><td>" + player.stats.treated + "</td><td>" + player.stats.cures + "</td><td>" + player.stats.stations + "</td><td>" + player.stats.flights + "</td><td>" + player.stats.shared + "</td><td>" + player.stats.events + "</td></tr>").join("");
      return "<div class=\"pd-result " + (result.won ? "pd-win" : "pd-lose") + "\">" + (result.won ? "🏆 " : "☣ ") + esc(reason) + "</div>"
        + "<p>" + (lang === "en" ? "Turns" : "回合") + " " + view.turn_number + " · ☣ " + view.outbreaks + "/" + view.max_outbreaks + " · " + (lang === "en" ? "Cures" : "解药") + " " + COLORS.filter((color) => view.cures[color]).length + "/4</p>"
        + "<table class=\"pd-stats\"><thead><tr><th>" + (lang === "en" ? "Player" : "玩家") + "</th><th>" + (lang === "en" ? "Role" : "角色") + "</th><th>🧪</th><th>💊</th><th>🏥</th><th>✈️</th><th>🤝</th><th>⚡</th></tr></thead><tbody>" + stats + "</tbody></table>"
        + "<p class=\"pd-muted\">" + (lang === "en" ? "Columns: cubes treated, cures discovered, stations built, flights, cards shared, events played." : "各列依次为：治疗方块数、研发解药数、建造研究站数、航班数、分享牌数、打出事件牌数。") + "</p>";
    }

    function dockReview() {
      byId("Review").close();
      const opener = byId("ReviewDock").querySelector("[data-pd-review-open]");
      if (opener) opener.focus({ preventScroll: true });
    }
    function openReview() {
      const dialog = byId("Review");
      if (dialog.open) return;
      hideTip();
      const scroll = window.scrollY;
      dialog.showModal();
      window.scrollTo(0, scroll);
    }
    function renderReview() {
      const dialog = byId("Review");
      const dock = byId("ReviewDock");
      if (!["review", "final", "game_over"].includes(view.phase)) {
        if (dialog.open) dialog.close();
        reviewKey = null;
        dock.classList.add("hidden");
        dock.innerHTML = "";
        return;
      }
      const final = view.phase !== "review";
      const title = view.phase === "game_over" ? (view.result.won ? (lang === "en" ? "Victory" : "胜利") : (lang === "en" ? "Defeat" : "失败"))
        : final ? (view.result.won ? (lang === "en" ? "The team wins!" : "小队获胜！") : (lang === "en" ? "The team loses" : "小队失败"))
          : (lang === "en" ? "Turn " + view.review.turn + " complete" : "第 " + view.review.turn + " 回合结束");
      byId("ReviewTitle").textContent = title;
      const body = byId("ReviewBody");
      const scroll = body.scrollTop;
      body.innerHTML = reviewBodyHTML();
      body.scrollTop = scroll;
      const kind = final ? "confirm_end" : "next_round";
      const player = me();
      byId("ReviewActions").innerHTML = "<span>" + view.ready.length + "/" + view.players.length + (lang === "en" ? " confirmed" : " 已确认") + "</span><span class=\"pd-spacer\"></span>"
        + (view.phase === "game_over" ? "<span>" + (lang === "en" ? "All confirmed · use Play Again in Room Control." : "全员已确认，可在 Room Control 重新开始。") + "</span>"
          : player ? "<button type=\"button\" class=\"pd-primary\" data-pd-review-confirm=\"" + kind + "\" data-pd-explain=\"review\"" + (can(kind) ? "" : " disabled") + ">" + (player.ready ? (lang === "en" ? "Waiting for table…" : "等待其他人…") : busy ? "Sending…" : final ? (lang === "en" ? "Confirm result" : "确认结果") : "Next Round") + "</button>"
            : "<span>" + (lang === "en" ? "Spectating" : "观战中") + "</span>");
      dock.classList.remove("hidden");
      dock.innerHTML = "<span>" + esc(title) + " · " + view.ready.length + "/" + view.players.length + "</span><button type=\"button\" data-pd-review-open data-pd-explain=\"review\">" + (lang === "en" ? "Review" : "查看") + "</button>";
      const key = activeRoom + ":" + view.phase + ":" + (final ? "final" : view.review.turn);
      if (reviewKey !== key) { reviewKey = key; openReview(); }
    }

    // The shared Hint dialog renders for the language it passes in, not for the board language.
    const hintText = (value, language) => (typeof value === "string" ? value : value?.[language] ?? value?.zh ?? value?.en ?? "");
    function hintItemsHTML(items, language) {
      return items.map((item) => {
        const city = item.target === "city" ? item.city : "";
        const card = item.target === "event" ? item.action?.card || "" : "";
        const jump = Boolean(city || card || item.target === "review");
        const attrs = jump ? " data-pd-hint=\"" + item.target + "\" data-city=\"" + esc(city) + "\" data-card=\"" + esc(card) + "\" role=\"button\" tabindex=\"0\"" : "";
        return "<div class=\"pd-hint-item pd-" + item.level + "\"" + attrs + " data-pd-explain=\"hint_item\"><span class=\"pd-hint-rank\">" + item.rank + "</span><div class=\"pd-hint-text\"><strong>" + esc(hintText(item.title, language)) + "</strong><p>" + esc(hintText(item.reason, language)) + "</p></div>" + (jump ? "<span class=\"pd-hint-go\">Show</span>" : "") + "</div>";
      }).join("");
    }
    function hintBodyHTML(language) {
      const en = language === "en";
      // Opened from Explain mode: the dialog explains what Hint does instead of listing advice.
      if (hintExplaining) return "<p>" + esc(hintText(explanations.hint, language)) + "</p>";
      const hint = view?.hint;
      if (!hint) return "";
      let html = "<p class=\"pd-hint-head\">" + esc(hintText(hint.headline, language)) + "</p>";
      if (hint.items.length) html += "<div class=\"pd-hint-list\">" + hintItemsHTML(hint.items, language) + "</div>";
      else if (hint.kind === "waiting") html += "<p class=\"pd-muted\">" + (en ? "You have no Event card to play right now." : "你现在没有可以打出的事件牌。") + "</p>";
      if (hint.team.length) html += "<p class=\"pd-hint-sub\">" + (en ? "What the active player should consider" : "当前行动者可以做的事") + "</p><div class=\"pd-hint-list\">" + hintItemsHTML(hint.team, language) + "</div>";
      if (hint.notes.length) html += "<p class=\"pd-hint-sub\">" + (en ? "Situation" : "当前局势") + "</p><ul class=\"pd-hint-notes\">" + hint.notes.slice(0, 3).map((note) => "<li>" + esc(hintText(note, language)) + "</li>").join("") + "</ul>";
      return html;
    }
    // Shared Hint dialog (designs/task226.md): the dock bar stays game-specific.
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      onOpen: () => { explain.exit(); help.close(); hideTip(); renderHint(); },
      onClick: (event) => { const node = event.target.closest("[data-pd-hint]"); if (node) onHintItem(node); },
      onClose: () => { hintExplaining = false; },
      render: (language) => hintBodyHTML(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };
    function openHint() {
      if (!view) return;
      hintVisible = true;
      hintExplaining = false;
      hintWidget.open();
    }
    function showHintExplanation() {
      if (!view) return;
      hintVisible = false;
      hintExplaining = true;
      hintWidget.open();
    }
    function onHintItem(node) {
      const kind = node.dataset.pdHint;
      const city = node.dataset.city;
      const card = node.dataset.card;
      hintWidget.close();
      if (kind === "city" && CITY[city]) { selectedCity = city; highlightCity = null; centerOn(city); render(); return; }
      if (kind === "event" && EVENT[card] && view.legal.events[card]) { openEventDialog(card, false); return; }
      if (kind === "review") openReview();
    }
    function renderHint() {
      const dock = byId("HintDock");
      const hint = view?.hint;
      if (!hint || !hintVisible) {
        dock.classList.add("hidden");
        dock.innerHTML = "";
        hintWidget.close();
        return;
      }
      const top = hint.items[0];
      dock.classList.remove("hidden");
      dock.innerHTML = "<span aria-hidden=\"true\">💡</span><span class=\"pd-hint-summary\"><strong>" + esc(L(hint.headline)) + "</strong>" + (top ? "<small>" + esc(L(top.title)) + "</small>" : "") + "</span>"
        + "<button type=\"button\" data-pd-hint-open data-pd-explain=\"hint\">" + (lang === "en" ? "Details" : "详情") + "</button><button type=\"button\" data-pd-hint-hide aria-label=\"Hide hint\">×</button>";
      hintWidget.refresh();
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      if (!cameraTouched) defaultCamera();
      syncHeight();
      renderStatus();
      renderMap();
      renderMenu();
      renderBanner();
      renderHand();
      renderTeam();
      renderLog();
      renderDock();
      renderReview();
      renderHint();
      if (view.legal.forecast && view.legal.forecast.player === view.you && forecastKey !== view.step) {
        forecastKey = view.step;
        openEventDialog("forecast", true);
      }
      explain.refresh();
    }

    // ------------------------------------------------------------------ tooltips
    function showTip(node) {
      const tooltip = byId("Tooltip");
      clearTimeout(tooltipTimer);
      tooltip.textContent = node.dataset.pdTip;
      tooltip.classList.remove("hidden");
      const anchor = node.getBoundingClientRect();
      const box = tooltip.getBoundingClientRect();
      tooltip.style.left = clamp(anchor.left, 8, window.innerWidth - box.width - 8) + "px";
      tooltip.style.top = clamp(anchor.bottom + 6, 8, window.innerHeight - box.height - 8) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }
    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    // ------------------------------------------------------------------ state
    function resetState() {
      view = null;
      activeRoom = null;
      busy = false;
      pick = null;
      eventMode = null;
      eventDraft = null;
      selectedCity = null;
      menuPinned = false;
      movePawn = null;
      highlightCity = null;
      reviewKey = null;
      forecastKey = null;
      cameraTouched = false;
      hintVisible = false;
      clearTimeout(requestTimer);
      hideTip();
      byId("Review").close();
      byId("Event").close();
      hintWidget.close();
      help.close();
      explain.exit();
      byId("Lobby").classList.remove("hidden");
      byId("Table").classList.add("hidden");
    }
    function syncRoom(room) {
      const lobby = room?.game_type === GAME_ID && room.status === "lobby";
      byId("ConfigBox").classList.toggle("hidden", !lobby);
      byId("ConfigBox").setAttribute("aria-hidden", String(!lobby));
      if (room?.game_type !== GAME_ID) { configDirty = false; help.close(); explain.exit(); hideTip(); byId("Review").close(); byId("Event").close(); hintWidget.close(); return; }
      if (room.room_id !== activeRoom || room.status === "lobby") {
        // A late room state must not overwrite a difficulty the player already picked for this room.
        if (room.room_id !== activeRoom) {
          if (!configDirty) byId("Epidemics").value = String(room.game_config?.epidemics || 5);
          configDirty = false;
        }
        resetState();
        activeRoom = room.room_id;
      }
    }
    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const different = !view || activeRoom !== data.room_id || view.you !== data.view.you;
      const next = data.view;
      if (different || view.step !== next.step) { pick = null; eventMode = null; highlightCity = null; }
      if (different) { selectedCity = null; menuPinned = false; movePawn = null; reviewKey = null; cameraTouched = false; }
      if (movePawn && !next.legal.moves[movePawn]) movePawn = null;
      const arranging = eventDraft && eventDraft.card === "forecast" && eventDraft.order && next.legal.forecast;
      if (eventDraft && !arranging && !next.legal.events[eventDraft.card]) closeEventDialog();
      activeRoom = data.room_id;
      view = next;
      configDirty = false;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
    }

    // ------------------------------------------------------------------ input
    const svg = byId("Map");
    svg.addEventListener("pointerdown", (event) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      try { svg.setPointerCapture(event.pointerId); } catch (error) { /* capture is best effort */ }
      if (pointers.size === 1) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) };
        drag = null;
      }
    });
    svg.addEventListener("pointermove", (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const middle = toMap((a.x + b.x) / 2, (a.y + b.y) / 2);
        if (pinch.distance > 0 && distance > 0) zoomBy(pinch.distance / distance, middle.x, middle.y);
        pinch.distance = distance;
        moved = true;
        return;
      }
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) { drag.moved = true; moved = true; svg.classList.add("pd-dragging"); }
      if (!isFit()) {
        const scale = mapScale();
        setCamera(camera.x - dx / scale, camera.y - dy / scale, camera.w);
      }
      drag.x = event.clientX;
      drag.y = event.clientY;
    });
    function endPointer(event) {
      const known = pointers.delete(event.pointerId);
      if (pinch) { if (pointers.size < 2) pinch = null; if (known) return; }
      if (!drag || drag.id !== event.pointerId) return;
      const wasMoved = drag.moved;
      drag = null;
      svg.classList.remove("pd-dragging");
      if (!wasMoved && event.type === "pointerup") onMapTap(event.clientX, event.clientY, event.pointerType);
    }
    svg.addEventListener("pointerup", endPointer);
    svg.addEventListener("pointercancel", endPointer);
    svg.addEventListener("wheel", (event) => {
      if (!view) return;
      event.preventDefault();
      const spot = toMap(event.clientX, event.clientY);
      zoomBy(event.deltaY > 0 ? 1.15 : 0.87, spot.x, spot.y);
    }, { passive: false });
    byId("ZoomIn").addEventListener("click", () => zoomBy(0.75, camera.x + camera.w / 2, camera.y + camera.h / 2));
    byId("ZoomOut").addEventListener("click", () => zoomBy(1.33, camera.x + camera.w / 2, camera.y + camera.h / 2));
    byId("Fit").addEventListener("click", fitMap);
    byId("Origin").addEventListener("click", originMap);

    panel.addEventListener("pointerdown", () => { moved = false; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      const target = event.target;
      if (target.closest("[data-pd-review-open]")) { openReview(); return; }
      const reviewConfirm = target.closest("[data-pd-review-confirm]");
      if (reviewConfirm && !reviewConfirm.disabled) { send({ type: reviewConfirm.dataset.pdReviewConfirm }); return; }
      if (target.closest("#pandemicReviewClose")) { dockReview(); return; }
      if (target.closest("[data-pd-hint-open]")) { openHint(); return; }
      if (target.closest("[data-pd-hint-hide]")) { hintVisible = false; renderHint(); return; }
      const hintItem = target.closest("[data-pd-hint]");
      if (hintItem) { onHintItem(hintItem); return; }
      if (target.closest("#pandemicEventClose")) { closeEventDialog(); return; }
      if (target.closest("[data-pd-event-cancel]")) { eventMode = null; render(); return; }
      if (target.closest("[data-pd-pin]")) { menuPinned = !menuPinned; renderMenu(); return; }
      if (target.closest("[data-pd-close]")) { selectedCity = null; menuPinned = false; render(); return; }
      const menuAction = target.closest("[data-pd-action]");
      if (menuAction) { if (!menuAction.disabled) runMenuAction(menuAction.dataset.pdAction); return; }
      if (target.closest(".pd-mapwrap")) return;
      const tab = target.closest("[data-pd-tab]");
      if (tab) { dockTab = tab.dataset.pdTab; dockCollapsed = false; render(); return; }
      if (target.closest("#pandemicDockToggle")) { dockCollapsed = !dockCollapsed; render(); return; }
      if (target.closest("[data-pd-end-turn]")) { if (can("end_turn")) send({ type: "end_turn" }); return; }
      if (target.closest("[data-pd-pick-confirm]")) { confirmPick(); return; }
      if (target.closest("[data-pd-pick-cancel]")) { pick = null; render(); return; }
      const card = target.closest("[data-pd-card]");
      if (card) { onCardClick(card.dataset.pdCard); return; }
      const pawn = target.closest("[data-pd-pawn]");
      if (pawn) { movePawn = movePawn === pawn.dataset.pdPawn ? null : pawn.dataset.pdPawn; render(); return; }
      const eventButton = target.closest("[data-pd-event]");
      if (eventButton && eventDraft) { if (!eventButton.disabled) onEventDialogClick(eventButton); return; }
      const tip = target.closest("[data-pd-tip]");
      if (tip && !tip.closest("button")) { showTip(tip); return; }
      if (!menuPinned && selectedCity && !target.closest("button, select, summary, details, dialog, .pd-menu")) { selectedCity = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-pd-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-pd-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-pd-tip]")) showTip(event.target); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !view) return;
      hideTip();
      if (eventMode || pick || (selectedCity && !menuPinned)) { eventMode = null; pick = null; selectedCity = null; render(); }
    });
    document.addEventListener("obg:help-lang", (event) => { lang = event.detail?.lang === "en" ? "en" : "zh"; if (view) render(); });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => { hideTip(); if (view) { syncHeight(); applyCamera(); } });
    byId("Review").addEventListener("cancel", (event) => { event.preventDefault(); dockReview(); });
    byId("Epidemics").addEventListener("change", () => { configDirty = true; });
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    byId("HintBtn").addEventListener("click", () => {
      if (document.body.classList.contains("obg-explaining")) { explain.exit(); showHintExplanation(); return; }
      openHint();
    });
    document.addEventListener("keydown", (event) => {
      if ((event.key !== "Enter" && event.key !== " ") || !event.target.matches?.(".obg-hint-dialog [data-pd-hint]")) return;
      event.preventDefault();
      onHintItem(event.target);
    });

    window.showPandemicHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        byId("ConfigBox").classList.add("hidden");
        byId("ConfigBox").setAttribute("aria-hidden", "true");
        help.close();
        explain.exit();
        hideTip();
        byId("Review").close();
        byId("Event").close();
        hintWidget.close();
      }
    };
    window.getPandemicConfig = () => ({ epidemics: Number(byId("Epidemics").value) });
    window.clearPandemicState = resetState;
    window.renderPandemicGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState?.status !== "lobby" && lastGameStatePayload?.room_id === currentRoomState?.room_id) renderState(lastGameStatePayload);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
