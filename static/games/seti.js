(function () {
  "use strict";

  const RES = {
    credits: { icon: "💰", zh: "信用点", en: "Credits" },
    energy: { icon: "⚡", zh: "能量", en: "Energy" },
    publicity: { icon: "📣", zh: "声望", en: "Publicity" },
    data: { icon: "📊", zh: "数据", en: "Data" },
    moves: { icon: "🛸", zh: "移动力", en: "Movement" },
    score: { icon: "🏆", zh: "得分", en: "Points" },
    cards: { icon: "🃏", zh: "手牌", en: "Cards" }
  };
  const MARKS = [
    { color: "#2f6fd0", shape: "●" },
    { color: "#b23a48", shape: "◆" },
    { color: "#2f9e5b", shape: "▲" },
    { color: "#8b4fc9", shape: "■" }
  ];
  const TRACE = {
    signal: { icon: "📡", zh: "信号", en: "Signal" },
    planet: { icon: "🌍", zh: "行星", en: "Planet" },
    data: { icon: "📊", zh: "数据", en: "Data" },
    overflow: { icon: "➕", zh: "溢出", en: "Overflow" }
  };
  const PLANET_CODE = { mercury: "Me", venus: "Ve", mars: "Ma", ceres: "Ce", jupiter: "Ju", saturn: "Sa", uranus: "Ur", neptune: "Ne" };
  const PLANET_COLOR = { mercury: "#9ca3af", venus: "#e0a100", mars: "#d6453d", ceres: "#6b7280", jupiter: "#d9772b", saturn: "#c9a227", uranus: "#17bebb", neptune: "#2e86ab" };
  const RING_LABEL = ["I", "II", "III"];
  const TABS = [
    { id: "board", zh: "太阳系", en: "System" },
    { id: "cards", zh: "卡牌", en: "Cards" },
    { id: "lab", zh: "研究", en: "Lab" },
    { id: "players", zh: "玩家", en: "Players" }
  ];

  const SETI_EXPLAIN = {
    status: {
      zh: "状态栏告诉你现在该做什么。Round x/5 是当前轮次。“Your turn: take 1 main action”表示你还欠 1 个主行动。“free actions, then End Turn”表示主行动已经做完，可以做自由行动再点 End Turn。“Waiting for …”表示在等别人行动。“Your choice: …”表示有一个必须先处理的选择。",
      en: "The status bar says what to do now. Round x/5 is the current round. 'Your turn: take 1 main action' means you still owe one main action. 'free actions, then End Turn' means your main action is done. 'Waiting for …' means another player is acting. 'Your choice: …' means a choice must be resolved first."
    },
    board: {
      zh: "太阳系：3 层圆盘（I、II、III），每层 8 格，和上方的 8 个扇区表头对齐。左边的 I/II/III 是圆盘编号，表头的恒星名是这一列对应的扇区。格子里的 Me/Ve/Ma 等是行星代码，灰点是行星，带 📣 的格子进入时得 1 声望(📣)，斜纹是缺口，彩色小标记是探测器或已入轨、着陆的棋子。右上角的 Rotation 是本轮已经旋转的次数。每次旋转内层先转，探测器跟着所在圆盘移动。",
      en: "The solar system: 3 discs (I, II, III) of 8 spaces, aligned with the 8 sector headers above. I/II/III on the left are disc numbers and each header names the star of that column. Me/Ve/Ma… are planet codes, grey dots are planets, a 📣 space gives 1 Publicity(📣) when entered, hatching marks a gap, and coloured pips are probes or orbiters and landers. Rotation in the corner counts how many times the discs turned this round. Each rotation turns the inner discs first and carries probes along."
    },
    probes: {
      zh: "你在太空中的探测器：标记后面的 I/2 表示它在第 I 盘第 2 格。Launch 是主行动，把新探测器从地球格发射出去。Buy movement 是自由行动，用 1 能量(⚡)换 1 点移动力(🛸)。“剩余棋子”是你还没用掉的探测器、轨道器和着陆器总数。",
      en: "Your probes in space: I/2 after a marker means disc I, space 2. Launch is a main action that sends a new probe to Earth's space. Buy movement is a free action that turns 1 Energy(⚡) into 1 Movement(🛸). 'Figures left' counts the probes, orbiters and landers you have not used yet."
    },
    scan: {
      zh: "Scan（主行动）：花 1 信用点(💰) 和 2 能量(⚡)。先在地球所在扇区标 1 个信号(📡)并拿 1 个数据(📊)，再从牌列弃掉 1 张牌，在那张牌印的扇区之一再标 1 个信号。意义：拿数据、争扇区多数、凑信号生命痕迹。代价：会少一张牌列的牌，并占用主行动。",
      en: "Scan (main action): pay 1 Credits(💰) and 2 Energy(⚡). Mark 1 signal(📡) in Earth's sector and take 1 Data(📊), then discard 1 card from the row to mark a second signal in one of that card's sectors. Use it for data, sector majority and signal life traces. The cost is losing a row card and your main action."
    },
    sectors: {
      zh: "扇区列表：每个扇区对应一颗恒星。每张扇区卡从上到下是：恒星名、3 个信号格（虚线空、实心已放，后面的数字是这个扇区还剩多少数据(📊)）、放满时的奖励、已经结算过的获胜者。每标 1 个信号拿 1 个数据，第 2 个信号额外得 2 分(🏆)。放满时信号最多的人拿奖励，平手时后放的人赢，第二名保留 1 个信号，所有贡献者得 1 声望(📣)。",
      en: "Sector list: each sector is one star. A sector card shows, top to bottom: the star name, 3 signal slots (dashed = empty, solid = placed, the number after them is the Data(📊) left in this sector), the reward for filling it, and past winners. Each signal gives 1 Data, and the second signal in a sector scores 2 extra Points(🏆). When it fills, most signals wins the reward, ties go to the later arrival, the runner-up keeps 1 signal, and every contributor gains 1 Publicity(📣)."
    },
    planets: {
      zh: "行星列表：每张行星卡从上到下是：行星名和所在圆盘、Orbit 行的入轨奖励和已有轨道器、Land 行的着陆奖励和着陆位占用、卫星行（名字、奖励、是否已被着陆）。入轨花 1 信用点(💰) 和 1 能量(⚡)。着陆花 3 能量(⚡)，该行星已有轨道器时只花 2。首个轨道器多得 3 分(🏆)，首个着陆多得 1 个数据(📊)。",
      en: "Planet list: each card shows, top to bottom: planet name and disc, the Orbit row (reward and current orbiters), the Land row (reward and landing spaces used), and moon rows (name, reward, who landed). Orbit costs 1 Credits(💰) and 1 Energy(⚡). Landing costs 3 Energy(⚡), or 2 if the planet already has an orbiter. The first orbiter scores 3 extra Points(🏆) and the first lander takes 1 extra Data(📊)."
    },
    row: {
      zh: "牌列：3 张所有人都看得到的牌。每张牌右上角是打出费用，中间是效果，下方左边是印的扇区，右边是收入和自由行动。花 3 声望(📣)可以买 1 张进手牌（自由行动）。Scan 时要弃掉其中 1 张来标第二个信号。右上角的 Deck、Discard、EoR 分别是牌库、弃牌堆和轮末牌堆的剩余张数。",
      en: "Card row: 3 face-up cards everyone can see. On each card the top-right number is the play cost, the middle is the effect, the bottom-left chips are its sectors, and the bottom-right shows income and the free action. For 3 Publicity(📣) you may buy 1 into your hand (free action). Scanning discards one of them to mark a second signal. Deck, Discard and EoR in the corner count the cards left in the deck, discard pile and end-of-round pile."
    },
    resources: {
      zh: "你的资源条：信用点(💰)用于发射、入轨、扫描。能量(⚡)用于着陆、扫描、分析、买移动力。声望(📣)用于研究科技(6)和买牌(3)。数据池(📊)最多存 6 个，再放进计算机换奖励。移动力(🛸)用来移动探测器。手牌(🃏)在 pass 时最多留 4 张。Exchange 是自由行动，按 2 换 1 兑换。",
      en: "Your resource bar: Credits(💰) pay for launching, orbiting and scanning. Energy(⚡) pays for landing, scanning, analysing and buying movement. Publicity(📣) pays for research (6) and cards (3). The Data(📊) pool holds at most 6 before you place it on the computer for rewards. Movement(🛸) moves probes. You keep at most 4 cards(🃏) when you pass. Exchange is a free 2-for-1 trade."
    },
    hand: {
      zh: "你的手牌。每张牌右上角是费用，中间是效果，下面左边是扇区，右下角是收入和自由行动。Play 是主行动：付费用、执行效果。Free 是自由行动：弃掉这张牌换右下角的资源，不占用主行动。带 Mission 或 End-game 的牌打出后留在场上。手牌条右边的 “keep N on pass” 是 pass 时最多能留几张。",
      en: "Your hand. On each card the top-right number is the cost, the middle is the effect, the bottom-left chips are sectors, and the bottom-right shows income and the free action. Play is a main action: pay and resolve. Free is a free action: discard the card for its resource without spending your main action. Cards with a Mission or End-game stay in play. 'keep N on pass' is the hand limit when you pass."
    },
    computer: {
      zh: "你的计算机：每列有上下两格，格子里印的是把 1 个数据(📊)放进去时立刻得到的奖励。带 📊 的格子表示已经放了数据。Place data 是自由行动，把数据从数据池放进空格。上排全部填满后可以做 Analyze（主行动，花 1 能量(⚡)）：清空全部数据并标 1 个数据生命痕迹。",
      en: "Your computer: each column has a top and a bottom slot printing the reward you get when 1 Data(📊) is placed there. A slot showing 📊 already holds data. Place data is a free action that moves data from your pool into an empty slot. When the whole top row is full you may Analyze (main action, 1 Energy(⚡)): empty all data and mark 1 data life trace."
    },
    techs: {
      zh: "科技区：12 项科技。每张科技卡上有名字、类型徽章（probe 探测器、telescope 望远镜、computer 计算机）、效果说明、“N left”是还剩几块、下一个研究者的额外奖励，以及已经拿到的人。Research 是主行动：花 6 声望(📣)，先旋转太阳系，再拿 1 块。首个研究者多得 2 分(🏆)，每人每项科技只能拿 1 块。",
      en: "Technologies: 12 tiles. Each card shows its name, type badge (probe, telescope or computer), effect text, 'N left' tiles, the bonus for the next researcher, and who already owns one. Research is a main action: pay 6 Publicity(📣), rotate the solar system, then take 1 tile. The first researcher scores 2 extra Points(🏆) and each player may hold only 1 tile per technology."
    },
    aliens: {
      zh: "外星物种板：每块板上第一行是 3 个发现格（📡 信号、🌍 行星、📊 数据），格子里是已经标记的玩家。第二行是揭示后开放的研究格（痕迹类型、奖励、标记）。3 个发现格都填满时揭示物种，贡献者按标记数抽物种牌，物种特性对所有人生效。所有格都满后可以标溢出格，得 3 分(🏆)。",
      en: "Alien species boards: the first row is the 3 discovery spaces (📡 signal, 🌍 planet, 📊 data) with the player who marked each. The second row is the research spaces that open after the reveal (trace type, reward, mark). Filling all 3 discovery spaces reveals the species, contributors draw species cards per mark, and the perk applies to everyone. When every space is full you may use an overflow space for 3 Points(🏆)."
    },
    gold: {
      zh: "金色计分板：4 块，每块印着自己的计分条件和三个分值。分数达到 25、50、70 分(🏆) 时各标 1 块，越早标分值越高。卡片下方的标记是已经标过的人和拿到的分值。终局得分等于标记的分值乘以你完成的套数。",
      en: "Gold scoring tiles: 4 tiles, each printing its own scoring condition and three values. You mark 1 tile at 25, 50 and 70 Points(🏆). Earlier marks are worth more, and the marks under a tile show who took it and at what value. Final points are the value of your mark multiplied by the sets you completed."
    },
    players: {
      zh: "玩家区：每名玩家一块公开面板。第一行是标记、名字和总分。接着是 6 种资源。然后是轨道器、着陆器、扇区胜利、剩余棋子数，以及收入牌、生命痕迹、科技、任务和终局计分牌。颜色和形状对应太阳系上的探测器。轮到你时 Room Control 的 dock 会加红框提醒。",
      en: "Players: one public panel per player. The first row is marker, name and score. Then come the 6 resources. Below that are orbiters, landers, sector wins, figures left, income cards, life traces, technologies, missions and end-game cards. The colour and shape match that player's probes. On your turn the Room Control dock gets a red border."
    },
    log: {
      zh: "对局记录：按时间倒序显示最近发生的事（轮次、谁做了什么）。点 History 标题可以折叠或展开。",
      en: "Game history: newest first (round, who did what). Use the History header to fold or expand it."
    },
    review: {
      zh: "结算面板。轮末时表格的 Income collected 列是下一轮开始时每人实际拿到的资源，Score 列是当前总分。所有玩家点 Next Round 后才进入下一轮。终局时列出每名玩家的对局得分、每张终局牌和每块金板的得分明细，全部确认后才出现 Play Again。",
      en: "Results panel. After a round, 'Income collected' is what each player receives at the start of the next round and 'Score' is the running total. The next round starts only after every player presses Next Round. At the end it lists each player's play points plus every end-game card and gold tile, and Play Again appears only after everyone confirms."
    },
    tip_credits: { zh: "信用点(💰)：发射、入轨、扫描要花。每轮开始 +1。", en: "Credits(💰): spent on launching, orbiting and scanning. You gain 1 at the start of each round." },
    tip_energy: { zh: "能量(⚡)：着陆、扫描、分析、买移动力要花。每轮开始 +1。", en: "Energy(⚡): spent on landing, scanning, analysing and buying movement. You gain 1 at the start of each round." },
    tip_publicity: { zh: "声望(📣)：研究科技要 6 点，买牌要 3 点，上限 10。", en: "Publicity(📣): 6 for research and 3 for a card. Maximum 10." },
    tip_data: { zh: "数据(📊)：标信号时得到，先存进数据池（最多 6 个），再放进计算机换奖励。", en: "Data(📊): gained from marking signals, stored in your pool (max 6), then placed on the computer for rewards." },
    tip_moves: { zh: "移动力(🛸)：移动探测器每格 1 点，离开小行星格 2 点。", en: "Movement(🛸): 1 per step, 2 when leaving an asteroid space." },
    tip_score: { zh: "得分(🏆)：对局中的总分。达到 25、50、70 时标记金色计分板。", en: "Points(🏆): your running score. At 25, 50 and 70 you mark a gold tile." },
    tip_cards: { zh: "手牌(🃏)：pass 时最多保留 4 张，多余的要弃掉。", en: "Cards(🃏) in hand: you keep at most 4 when you pass and discard the rest." },
    tip_cost: { zh: "这张牌的打出费用：打出时从你的资源里支付。0 表示免费打出。", en: "Play cost of this card: paid from your resources when you play it. 0 means it is free." },
    tip_card_sectors: { zh: "牌面印的扇区：Scan 弃掉这张牌时，在其中一个扇区标信号(📡)。", en: "Sectors printed on this card: a Scan discard marks a signal(📡) in one of them." },
    tip_slot: { zh: "扇区的信号格：虚线是空位，实心是已经放的信号（颜色和形状是放的人）。每标 1 个信号拿 1 个数据(📊)，第 2 个信号额外得 2 分(🏆)。", en: "Signal slots of this sector: dashed slots are empty, solid ones hold a signal (colour and shape show who placed it). Each signal gives 1 Data(📊) and the second signal in a sector scores 2 extra Points(🏆)." },
    tip_mark: { zh: "玩家标记：颜色加形状，和这名玩家的探测器与棋子对应。", en: "Player marker: colour plus shape, matching that player's probes and figures." }
  };

  const SETI_ACTIONS = {
    launch: {
      zh: "Launch（主行动）：花 2 信用点(💰)，从地球格发射 1 个新探测器。意义：探测器是一切太空行动的前提，入轨、着陆、移动都要靠它。副作用：占用你这回合唯一的主行动，并消耗 1 个棋子。",
      en: "Launch (main action): pay 2 Credits(💰) to send 1 new probe from Earth's space. Why: probes are the basis of every space action, since orbiting, landing and moving all need one. Side effect: it uses your only main action this turn and one figure."
    },
    buy_move: {
      zh: "Buy movement（自由行动）：花 1 能量(⚡)换 1 点移动力(🛸)。意义：能量富余时，把能量换成探测器能走的步数。不占用主行动。",
      en: "Buy movement (free action): pay 1 Energy(⚡) for 1 Movement(🛸). Why: when you have spare Energy, turn it into steps for your probes. It does not use your main action."
    },
    move: {
      zh: "Move a probe（自由行动）：把探测器移到相邻格，每格花 1 点移动力(🛸)，离开小行星格花 2 点。意义：移动到行星格才能入轨或着陆。进入带 📣 的格子立刻得 1 声望(📣)。",
      en: "Move a probe (free action): step to a neighbouring space for 1 Movement(🛸), or 2 when leaving an asteroid. Why: a probe must reach a planet space before you can orbit or land. Entering a 📣 space gives 1 Publicity(📣) at once."
    },
    orbit: {
      zh: "Orbit（主行动）：花 1 信用点(💰) 和 1 能量(⚡)，让探测器所在的行星入轨并拿轨道奖励。意义：稳定的分数和资源来源，也是之后便宜着陆的前提。首个轨道器多得 3 分(🏆)。副作用：占用主行动和 1 个轨道器棋子。",
      en: "Orbit (main action): pay 1 Credits(💰) and 1 Energy(⚡) to enter orbit at the planet your probe is on and take its orbit reward. Why: a steady source of points and resources and a prerequisite for cheaper landing. The first orbiter scores 3 extra Points(🏆). Side effect: it uses your main action and one orbiter figure."
    },
    land: {
      zh: "Land（主行动）：花 3 能量(⚡)，该行星已有轨道器时只花 2，在探测器所在的行星或卫星着陆并拿奖励。意义：着陆奖励通常比入轨更好，也和金色计分板的着陆器套有关。首个着陆多得 1 个数据(📊)。副作用：着陆位有限，占用主行动和 1 个着陆器棋子。",
      en: "Land (main action): pay 3 Energy(⚡), or 2 if the planet already has an orbiter, to land where your probe is and take the reward. Why: landing rewards are usually stronger than orbit rewards and feed gold-tile lander sets. The first lander takes 1 extra Data(📊). Side effects: landing spaces are limited, and it uses your main action and one lander figure."
    },
    analyze: {
      zh: "Analyze（主行动）：花 1 能量(⚡)，需要计算机上排 4 格全部填满。效果：清空计算机上的全部数据，并标 1 个数据生命痕迹(📊)。意义：数据生命痕迹用来填外星物种板的发现格（得 5 分(🏆) 和 1 声望(📣)）或研究格。副作用：清空后要重新攒数据。",
      en: "Analyze (main action): pay 1 Energy(⚡). All 4 top computer slots must be full. Effect: empty every data slot on your computer and mark 1 data life trace(📊). Why: data life traces fill an alien board's discovery space (5 Points(🏆) and 1 Publicity(📣)) or research space. Side effect: you must rebuild your data afterwards."
    },
    play_card: {
      zh: "Play（主行动）：支付牌右上角的费用并执行牌面效果。意义：卡牌能补资源、得分、标信号或放探测器，是主行动里最灵活的一个。副作用：这张牌离开手牌。带任务或终局计分的牌会留在场上。",
      en: "Play (main action): pay the cost at the top right of the card and resolve its effect. Why: cards give resources, points, signals or probes, making this the most flexible main action. Side effect: the card leaves your hand. Mission and end-game cards stay in play."
    },
    research: {
      zh: "Research（主行动）：花 6 声望(📣)，先旋转太阳系，再拿 1 块科技。意义：科技给你持续的好处，也和金色计分板的科技套有关。首个研究者多得 2 分(🏆)。副作用：旋转会改变所有探测器的位置和地球所在的扇区，可能打乱你的计划。",
      en: "Research (main action): pay 6 Publicity(📣), rotate the solar system, then take 1 technology tile. Why: technologies give lasting benefits and feed gold-tile tech sets. The first researcher scores 2 extra Points(🏆). Side effect: the rotation moves every probe and changes Earth's sector, which may disrupt your plan."
    },
    pass: {
      zh: "Pass（主行动）：结束你本轮的行动。第一个 pass 的人会让太阳系旋转一次。每个 pass 的人要弃到 4 张手牌，并从轮末牌里拿 1 张。意义：当你这轮没什么可做，或想早点拿轮末牌时使用。副作用：本轮不能再行动。",
      en: "Pass (main action): end your actions for this round. The first player to pass rotates the solar system once. Everyone who passes discards down to 4 cards and takes 1 end-of-round card. Why: use it when you have nothing useful left or want the end-of-round card early. Side effect: you cannot act again this round."
    },
    end_turn: {
      zh: "End Turn：结束你的回合，轮到下一位玩家。每回合要先做 1 个主行动（或 Pass），再做任意多个自由行动，最后点 End Turn。",
      en: "End Turn: finish your turn and hand over to the next player. Each turn you take 1 main action (or Pass), then as many free actions as you like, then press End Turn."
    },
    buy_card: {
      zh: "Buy a card（自由行动）：花 3 声望(📣)，从牌列或牌库顶拿 1 张牌进手牌。意义：用富余的声望换更多手牌选择。副作用：手牌变多，pass 时要弃到 4 张。",
      en: "Buy a card (free action): pay 3 Publicity(📣) to take 1 card from the row or the top of the deck into your hand. Why: turn spare Publicity into more options. Side effect: a bigger hand means more discards when you pass."
    },
    discard_card: {
      zh: "Free（自由行动）：弃掉这张牌，换它右下角印的资源，不占用主行动。意义：把暂时用不上的牌换成现在缺的资源。副作用：牌进弃牌堆。",
      en: "Free (free action): discard this card for the resource printed at its bottom right, without using your main action. Why: turn a card you cannot use into a resource you need. Side effect: the card goes to the discard pile."
    },
    exchange: {
      zh: "Exchange（自由行动）：2 换 1。用 2 点信用点(💰)或能量(⚡)换 1 点另一种，或用 2 张手牌换 1 点资源。意义：补上差一点的花费。副作用：换出去的东西就没了。",
      en: "Exchange (free action): a 2-for-1 trade. Pay 2 Credits(💰) or Energy(⚡) for 1 of another kind, or discard 2 hand cards for 1 resource. Why: top up a cost you are one short of. Side effect: whatever you trade away is gone."
    },
    place_data: {
      zh: "Place data（自由行动）：把 1 个数据(📊)从数据池放进计算机的空格，立刻得到该格奖励。意义：把存着的数据变成实际收益，并为 Analyze 做准备（需要填满上排）。",
      en: "Place data (free action): move 1 Data(📊) from your pool into an empty computer slot and take its reward at once. Why: turn stored data into real gains and prepare for Analyze, which needs a full top row."
    },
    claim: {
      zh: "Claim（自由行动）：任务条件已经满足，领取任务奖励。任务牌打出后一直留在场上，可以以后再领。",
      en: "Claim (free action): the mission condition is met, so collect its reward. Mission cards stay in play after you play them, so you can claim later."
    },
    choose: {
      zh: "这是当前必须处理的选择里的一个选项：点它会打开原地确认框（Confirm / Cancel）。选错可以 Cancel，什么都不会发生。",
      en: "This is one option of the choice you must resolve now: pressing it opens an in-place confirm box (Confirm / Cancel). You can Cancel without anything happening."
    },
    skip: {
      zh: "Skip：跳过这次可选的选择，什么都不做。",
      en: "Skip: decline this optional choice and do nothing."
    }
  };

  const SETI_TABS_EXPLAIN = {
    board: {
      zh: "System 标签：太阳系盘面、你的探测器、8 个扇区和行星列表。入轨、着陆、扫描、移动探测器都在这里完成。",
      en: "System tab: the solar system board, your probes, the 8 sectors and the planet list. Orbiting, landing, scanning and moving probes all happen here."
    },
    cards: {
      zh: "Cards 标签：牌列、轮末牌、你的资源条和手牌。打牌、买牌、tuck、弃牌和兑换都在这里完成。",
      en: "Cards tab: the card row, end-of-round cards, your resource bar and your hand. Playing, buying, tucking, discarding and exchanging happen here."
    },
    lab: {
      zh: "Lab 标签：你的计算机、科技、外星物种板和金色计分板。放数据、分析、研究和标记生命痕迹都在这里完成。",
      en: "Lab tab: your computer, technologies, alien species boards and gold scoring tiles. Placing data, analysing, researching and marking life traces happen here."
    },
    players: {
      zh: "Players 标签：每名玩家的公开面板（分数、资源、收入、痕迹、科技、任务、终局牌）和对局记录。",
      en: "Players tab: every player's public panel (score, resources, income, traces, technologies, missions, end-game cards) and the game history."
    }
  };

  const SETI_COLUMNS = {
    player: {
      zh: "玩家列：颜色和形状是这名玩家的标记，后面是玩家全名。",
      en: "Player column: the colour and shape are this player's marker, followed by the full name."
    },
    income: {
      zh: "Income collected：本轮结算时收集、下一轮开始时实际拿到手的资源（每轮基础的 1 信用点(💰) 和 1 能量(⚡)，加上 tuck 进收入区的牌）。",
      en: "Income collected: the resources gathered at this round's end and handed out at the start of the next round (the basic 1 Credits(💰) and 1 Energy(⚡) plus every tucked income card)."
    },
    score: {
      zh: "Score：当前总分，也就是对局中已经得到的分数。",
      en: "Score: the running total of points scored so far."
    },
    play: {
      zh: "Play points：对局中的得分。5 轮里通过入轨、着陆、扇区结算、生命痕迹、率先研究科技和卡牌效果得到的分数总和。",
      en: "Play points: points scored during the game. The total from orbits, landings, sector scoring, life traces, first research and card effects over the 5 rounds."
    },
    endgame: {
      zh: "End-game cards and gold tiles：终局加分的来源明细。每一行是一项终局计分牌或金色计分板，灰色小字是计算过程（分值 × 套数），粗体 +N 是这一项实际加的分数。",
      en: "End-game cards and gold tiles: every source of end-game points. Each line is one end-game card or gold tile, the grey text shows the calculation (value × sets) and the bold +N is the points it adds."
    },
    total: {
      zh: "Total：总分，等于 Play points（对局得分）加上 End-game cards and gold tiles（终局加分）。最高者获胜。",
      en: "Total: Play points plus end-game cards and gold tiles. The highest total wins."
    }
  };

  const SETI_HELP = {
    gameId: "seti",
    title: { zh: "SETI · 搜寻地外文明", en: "SETI · Search for Extraterrestrial Intelligence" },
    basic: {
      win: {
        zh: "5 轮结束后总分最高的人获胜。分数来自入轨和着陆、扇区奖励、生命痕迹、率先研究科技、金色计分板和终局计分牌。",
        en: "After 5 rounds the highest total wins. Points come from orbits and landings, sector rewards, life traces, first research, gold scoring tiles and end-game cards."
      },
      turn: {
        zh: "每回合先做 1 个主行动，再做任意多个自由行动，最后点 End Turn。全员 pass 后本轮结束。",
        en: "Each turn take 1 main action, then any number of free actions, then press End Turn. The round ends once everyone has passed."
      },
      key: {
        zh: "太阳系会旋转，扇区放满会结算，集齐三种生命痕迹会揭示外星物种。资源很紧，先想好再动手。",
        en: "The solar system rotates, sectors score when they fill up, and an alien species is revealed once all three life traces are marked. Resources are tight, so plan before you act."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "一局怎么进行", en: "How a game runs" },
        html: {
          zh: "<h3>开局</h3><p>每人发 5 张牌，先把 1 张牌 tuck 到自己的收入区，并立刻得到该牌的收入类型 1 点。之后每轮开始时每人拿 1 点 Credits(💰) 和 1 点 Energy(⚡)，外加所有 tuck 牌的收入。</p><h3>回合</h3><p>从起始玩家开始顺时针轮流。轮到你时先做 1 个主行动，然后可以做任意多个自由行动，最后点 End Turn。已经 pass 的玩家本轮不再行动。</p><h3>Pass 与轮末</h3><p>主行动可以选 Pass。第一个 pass 的人会让太阳系旋转。每个 pass 的人弃到 4 张手牌，并从本轮的轮末牌里拿 1 张。全员 pass 后出现结算面板，所有人点 Next Round 才开始下一轮。</p><h3>结束</h3><p>第 5 轮结束后进行终局计分。所有玩家确认结果之后才能 Play Again。</p>",
          en: "<h3>Setup</h3><p>Everyone draws 5 cards and tucks 1 of them into their income area, gaining 1 of that card's income type at once. At the start of every later round each player gains 1 Credits(💰), 1 Energy(⚡) and every tucked income card.</p><h3>Turns</h3><p>Starting with the start player, play goes clockwise. On your turn take 1 main action, then as many free actions as you like, then press End Turn. Players who have passed are skipped for the rest of the round.</p><h3>Passing</h3><p>Pass is a main action. The first player to pass rotates the solar system. Every player who passes discards down to 4 cards and takes 1 end-of-round card. When everyone has passed a results panel appears, and the next round starts only after every player presses Next Round.</p><h3>End</h3><p>After round 5 the final scoring is shown. Play Again appears only after every player has confirmed the results.</p>"
        }
      },
      {
        id: "main",
        label: { zh: "主行动", en: "Main actions" },
        html: {
          zh: "<h3>八个主行动，每回合选一个</h3><table><thead><tr><th>行动</th><th>花费</th><th>效果</th></tr></thead><tbody><tr><th>Launch</th><td>2 Credits(💰)</td><td>从地球发射一个探测器到太空</td></tr><tr><th>Orbit</th><td>1 Credits(💰) 和 1 Energy(⚡)</td><td>让探测器所在的行星入轨并拿轨道奖励，首个轨道器多得 3 Points(🏆)</td></tr><tr><th>Land</th><td>3 Energy(⚡)，该行星已有轨道器时 2</td><td>在探测器所在的行星或卫星着陆并拿奖励，首个着陆多得 1 Data(📊)</td></tr><tr><th>Scan</th><td>1 Credits(💰) 和 2 Energy(⚡)</td><td>在地球所在扇区标 1 个信号，再弃 1 张牌列的牌，在那张牌的扇区再标 1 个</td></tr><tr><th>Analyze</th><td>1 Energy(⚡)</td><td>计算机上排填满后清空全部数据，标 1 个数据生命痕迹</td></tr><tr><th>Play a card</th><td>牌右上角的花费</td><td>支付费用并执行效果。任务牌和终局计分牌会留在场上</td></tr><tr><th>Research</th><td>6 Publicity(📣)</td><td>先旋转太阳系再拿 1 块科技，首个研究者多得 2 Points(🏆)</td></tr><tr><th>Pass</th><td>无</td><td>结束你本轮的行动，拿 1 张轮末牌</td></tr></tbody></table>",
          en: "<h3>Eight main actions, pick one per turn</h3><table><thead><tr><th>Action</th><th>Cost</th><th>Effect</th></tr></thead><tbody><tr><th>Launch</th><td>2 Credits(💰)</td><td>Send a probe from Earth into space</td></tr><tr><th>Orbit</th><td>1 Credits(💰) and 1 Energy(⚡)</td><td>Enter orbit at the planet your probe is on and take the orbit reward. The first orbiter scores 3 extra Points(🏆)</td></tr><tr><th>Land</th><td>3 Energy(⚡), or 2 if the planet already has an orbiter</td><td>Land on the planet or moon your probe is on and take the reward. The first lander takes 1 extra Data(📊)</td></tr><tr><th>Scan</th><td>1 Credits(💰) and 2 Energy(⚡)</td><td>Mark 1 signal in Earth's sector, then discard 1 card from the row to mark 1 more in one of that card's sectors</td></tr><tr><th>Analyze</th><td>1 Energy(⚡)</td><td>When the top row of your computer is full, empty it and mark 1 data life trace</td></tr><tr><th>Play a card</th><td>The cost at the top of the card</td><td>Pay and resolve the effect. Mission and end-game cards stay in play</td></tr><tr><th>Research</th><td>6 Publicity(📣)</td><td>Rotate the solar system and take 1 technology tile. The first researcher scores 2 Points(🏆)</td></tr><tr><th>Pass</th><td>Free</td><td>End your round and take 1 end-of-round card</td></tr></tbody></table>"
        }
      },
      {
        id: "free",
        label: { zh: "自由行动", en: "Free actions" },
        html: {
          zh: "<h3>自由行动每回合可以做任意多个</h3><table><thead><tr><th>行动</th><th>花费</th><th>效果</th></tr></thead><tbody><tr><th>Place data</th><td>无</td><td>把 1 个 Data(📊) 从数据池放进计算机的空格，立刻拿该格奖励</td></tr><tr><th>Move a probe</th><td>1 Movement(🛸)</td><td>移到相邻格，离开小行星格要 2 点。进入带声望的格立刻得 1 Publicity(📣)</td></tr><tr><th>Buy movement</th><td>1 Energy(⚡)</td><td>换 1 点 Movement(🛸)</td></tr><tr><th>Card free action</th><td>弃掉这张牌</td><td>得到牌面下方的资源</td></tr><tr><th>Exchange</th><td>2 换 1</td><td>用 2 点 Credits(💰) 或 Energy(⚡) 换 1 点另一种，或用 2 张手牌换 1 点资源</td></tr><tr><th>Buy a card</th><td>3 Publicity(📣)</td><td>从牌列或牌库顶拿 1 张牌</td></tr><tr><th>Complete a mission</th><td>无</td><td>任务条件满足时领取奖励</td></tr></tbody></table>",
          en: "<h3>Free actions, as many as you like each turn</h3><table><thead><tr><th>Action</th><th>Cost</th><th>Effect</th></tr></thead><tbody><tr><th>Place data</th><td>Free</td><td>Move 1 Data(📊) from your pool onto a free computer slot and take its reward</td></tr><tr><th>Move a probe</th><td>1 Movement(🛸)</td><td>Step to a neighbouring space, 2 when leaving an asteroid. Entering a space with a publicity icon gives 1 Publicity(📣)</td></tr><tr><th>Buy movement</th><td>1 Energy(⚡)</td><td>Gain 1 Movement(🛸)</td></tr><tr><th>Card free action</th><td>Discard the card</td><td>Gain the resource printed at the bottom of the card</td></tr><tr><th>Exchange</th><td>2 for 1</td><td>Trade 2 Credits(💰) or Energy(⚡) for 1 of another kind, or 2 hand cards for 1 resource</td></tr><tr><th>Buy a card</th><td>3 Publicity(📣)</td><td>Take 1 card from the row or the top of the deck</td></tr><tr><th>Complete a mission</th><td>Free</td><td>Claim the reward once the mission condition is met</td></tr></tbody></table>"
        }
      },
      {
        id: "board",
        label: { zh: "太阳系与信号", en: "Solar system and signals" },
        html: {
          zh: "<h3>三层圆盘</h3><p>太阳系有 3 层圆盘，每层 8 格。每次旋转时内层先转，再转中层，最后转外层，探测器跟着所在圆盘移动。斜纹格是缺口，探测器停在缺口上时会被外层带着走。</p><h3>扇区与信号</h3><p>8 个扇区对应 8 颗恒星，开局随机排布。每个扇区能放 3 个信号。每标 1 个信号拿 1 个 Data(📊)，第二个信号额外得 2 Points(🏆)。放满 3 个时结算：信号最多的人拿扇区奖励，平手时后放的人赢，第二名保留 1 个信号，所有贡献者各得 1 Publicity(📣)。</p><h3>行星与卫星</h3><p>探测器必须先移动到行星格才能入轨或着陆。着陆卫星需要月面着陆舱科技或奥陌陌特性。每颗行星的着陆位有限。</p>",
          en: "<h3>Three discs</h3><p>The solar system has 3 discs of 8 spaces. Each rotation turns the inner disc first, then the middle, then the outer one, carrying probes along. Hatched spaces are gaps: a probe resting on a gap is carried by the next disc out.</p><h3>Sectors and signals</h3><p>The 8 sectors are 8 stars, placed at random. Each sector holds 3 signals. A signal gives 1 Data(📊) and the second signal in a sector scores 2 Points(🏆). When the third signal arrives the sector scores: most signals wins the sector reward, ties go to the later arrival, the runner-up keeps 1 signal, and every contributor gains 1 Publicity(📣).</p><h3>Planets and moons</h3><p>A probe must reach a planet's space before it can orbit or land. Landing on a moon needs the Lunar Lander Module technology or the 'Oumuamua perk. Each planet has limited landing spaces.</p>"
        }
      },
      {
        id: "life",
        label: { zh: "生命痕迹与外星物种", en: "Life traces and alien species" },
        html: {
          zh: "<h3>三种生命痕迹</h3><p>生命痕迹分信号(📡)、行星(🌍)、数据(📊) 三种。标在未揭示物种板的发现格上立刻得 5 Points(🏆) 和 1 Publicity(📣)，标在已揭示物种板的研究格上得该格奖励，所有格都满时标溢出格得 3 Points(🏆)。</p><h3>发现外星物种</h3><p>一块物种板的 3 个发现格全部填满时该物种被揭示。每名贡献者按自己的标记数从该物种牌堆抽牌。物种揭示后，它的特性对所有玩家生效，并开放 3 个研究格。</p><h3>数据与计算机</h3><p>Data(📊) 先进入你的数据池，最多存 6 个，再用 Place data 放进计算机。计算机上排填满后才能 Analyze。</p>",
          en: "<h3>Three life traces</h3><p>Life traces come in signal(📡), planet(🌍) and data(📊). Marking one on an unrevealed species board's discovery space scores 5 Points(🏆) and 1 Publicity(📣). On a revealed board you mark a research space for its reward. When everything is full you use an overflow space for 3 Points(🏆).</p><h3>Discovering a species</h3><p>When all 3 discovery spaces of a board are filled the species is revealed. Every contributor draws that many species cards. The revealed perk applies to all players and 3 research spaces open.</p><h3>Data and the computer</h3><p>Data(📊) goes to your pool, which holds at most 6, and is moved onto the computer with Place data. You can Analyze only when the top row is full.</p>"
        }
      },
      {
        id: "score",
        label: { zh: "金色计分板与终局", en: "Gold tiles and final scoring" },
        html: {
          zh: "<h3>金色计分板</h3><p>分数达到 25、50、70 Points(🏆) 时各标 1 块金色计分板，越早标记分值越高。终局时用标记的分值乘以你完成的套数。</p><h3>中立里程碑</h3><p>2 人局有 2 组竞争机构标记，3 人局 1 组，4 人局没有。任何玩家达到 20 或 30 分时，竞争机构会占掉一个发现格。</p><h3>终局计分</h3><p>终局分数等于对局中的得分加上终局计分牌和金色计分板。终局面板会列出每个人的每一项得分来源，所有人确认后游戏才结束。</p>",
          en: "<h3>Gold scoring tiles</h3><p>You mark 1 gold tile each time your score reaches 25, 50 and 70 Points(🏆), and earlier marks carry higher values. At the end your mark's value is multiplied by the sets you completed.</p><h3>Neutral milestones</h3><p>A 2-player game has 2 rival-institute marks, a 3-player game has 1, and a 4-player game has none. When any player reaches 20 or 30 points a rival institute takes one discovery space.</p><h3>Final scoring</h3><p>Your final score is your running score plus end-game cards and gold tiles. The final panel lists every source of points for every player, and the game ends after everyone confirms.</p>"
        }
      }
    ]
  };

  function init() {
    const byId = (suffix) => document.getElementById('seti' + suffix);
    const panel = byId('Panel');
    if (!panel || panel.dataset.setiReady) return;
    panel.dataset.setiReady = 'true';
    const sock = typeof socket !== 'undefined' ? socket : null;
    const tooltip = byId('Tooltip');
    if (tooltip && tooltip.parentElement !== document.body) document.body.appendChild(tooltip);

    let view = null;
    let activeRoom = null;
    let mask = null;
    let inFlight = false;
    let flashText = null;
    let flashTimer = null;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;
    let activeTab = 'board';
    let lastStage = null;
    let lastPendingKey = null;
    let lastReviewRevision = null;
    let dismissedReview = null;

    const DQ = String.fromCharCode(34);
    const SQ = String.fromCharCode(39);
    const esc = (value) => String(value ?? '')
      .split('&').join('&amp;')
      .split('<').join('&lt;')
      .split('>').join('&gt;')
      .split(DQ).join('&quot;')
      .split(SQ).join('&#39;');
    const lang = () => (typeof window.obgHelpLang === 'function' && window.obgHelpLang() === 'en' ? 'en' : 'zh');
    const bi = (en, zh) => (lang() === 'en' ? en : zh);
    const tr = (pair) => {
      if (pair == null) return '';
      if (typeof pair === 'string') return pair;
      return pair[lang()] ?? pair.en ?? pair.zh ?? '';
    };
    const other = (pair) => {
      if (!pair || typeof pair === 'string') return '';
      const rest = lang() === 'en' ? pair.zh : pair.en;
      const main = tr(pair);
      return rest && rest !== main ? rest : '';
    };

    const help = typeof window.obgCreateHelp === 'function' ? window.obgCreateHelp(SETI_HELP) : { open() {}, close() {}, isOpen: () => false };
    const explain = typeof window.obgCreateExplain === 'function' ? window.obgCreateExplain({
      gameId: 'seti',
      attribute: "data-seti-explain",
      explanations: SETI_EXPLAIN,
      button: byId('ExplainBtn'),
      root: () => panel,
      bypass: ['#setiHelpBtn', '#setiExplainBtn', '#setiHintBtn', '.obg-hint-dialog', '.obg-help-dialog']
    }) : { enter() {}, exit() {}, toggle() {}, isActive: () => false, refresh() {} };

    Object.assign(SETI_EXPLAIN, {
      mask: {
        zh: '原地确认框：在你点过的板块上直接确认这次行动，或取消。',
        en: 'In-place confirmation: confirm this action right on the section you tapped, or cancel.'
      },
      mask_cancel: { zh: '取消这次选择，什么都不会发生。', en: 'Cancel this choice. Nothing happens.' },
      dock: {
        zh: '提醒条：告诉你现在需要做什么选择。Show me 会跳到对应的板块。',
        en: 'Reminder bar: it tells you which choice is open. Show me jumps to the section that needs it.'
      },
      review_next: {
        zh: '确认已经看过本轮结算。所有玩家都点过之后下一轮才开始。',
        en: 'Confirm that you have read this round summary. The next round starts once every player has pressed it.'
      },
      review_confirm: {
        zh: '确认已经看过终局计分。所有玩家都确认之后才会出现 Play Again。',
        en: 'Confirm that you have read the final scoring. Play Again appears only after every player has confirmed.'
      },
      play_again: {
        zh: '所有玩家都已确认结果。用同样的玩家重新开一局。',
        en: 'Everyone has confirmed the results. Start a new game with the same players.'
      },
      launch: {
        zh: '发射：花 2 信用点(💰)把一个新探测器放到地球格。这是主行动。',
        en: 'Launch: pay 2 Credits(💰) to put a new probe on Earth space. This is a main action.'
      },
      buy_move: {
        zh: '买移动力：花 1 能量(⚡)换 1 点移动力(🛸)。这是自由行动。',
        en: 'Buy movement: pay 1 Energy(⚡) for 1 Movement(🛸) point. This is a free action.'
      },
      place_data: {
        zh: '放置数据：把 1 个数据(📊)从数据池放进计算机最靠前的空格，立刻拿该格奖励。',
        en: 'Place data: move 1 Data(📊) from your pool onto the first free computer slot and take that slot reward.'
      },
      analyze: {
        zh: '分析：花 1 能量(⚡)清空计算机上的全部数据，并标 1 个数据生命痕迹。这是主行动。',
        en: 'Analyze: pay 1 Energy(⚡) to empty your computer and mark 1 data life trace. This is a main action.'
      },
      exchange: {
        zh: '兑换：用 2 点信用点(💰)或能量(⚡)换 1 点另一种，或用 2 张手牌换 1 点资源。',
        en: 'Exchange: trade 2 Credits(💰) or Energy(⚡) for 1 of another kind, or 2 hand cards for 1 resource.'
      },
      pass: {
        zh: 'Pass：结束你本轮的行动。第一个 pass 的人会让太阳系旋转，所有人都要弃到 4 张手牌并拿 1 张轮末牌。',
        en: 'Pass: end your round. The first player to pass rotates the solar system, and everyone discards down to 4 cards and takes 1 end-of-round card.'
      },
      end_turn: {
        zh: 'End Turn：结束你的回合，轮到下一位玩家。',
        en: 'End Turn: finish your turn and hand over to the next player.'
      }
    });
    Object.assign(SETI_EXPLAIN, SETI_ACTIONS);

    function describe(node, key, text, passive = false) {
      if (!node) return;
      SETI_EXPLAIN[key] = typeof text === 'string' ? { zh: text, en: text } : text;
      node.setAttribute('data-seti-explain', key);
      if (passive) {
        node.dataset.setiTip = key;
        if (node.tabIndex < 0) node.tabIndex = 0;
      } else {
        delete node.dataset.setiTip;
      }
    }
    function hideTooltip() {
      clearTimeout(tooltipTimer);
      if (tooltip) tooltip.classList.add('hidden');
    }
    function showTooltip(node) {
      if (explain.isActive?.() || !tooltip || !node) return;
      const entry = SETI_EXPLAIN[node.dataset.setiTip];
      const text = entry ? tr(entry) : '';
      if (!text) return;
      tooltip.textContent = text;
      tooltip.classList.remove('hidden');
      const rect = node.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - tooltip.offsetWidth - 8, rect.left + rect.width / 2 - tooltip.offsetWidth / 2));
      let top = rect.bottom + 6;
      if (top + tooltip.offsetHeight > window.innerHeight - 8) top = Math.max(8, rect.top - tooltip.offsetHeight - 6);
      tooltip.style.left = left + 'px';
      tooltip.style.top = top + 'px';
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }
    function flash(text) {
      flashText = text;
      const node = byId('Status');
      if (node) {
        node.textContent = text;
        node.classList.add('seti-alert');
      }
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flashText = null; if (view) renderStatus(); }, 3200);
    }
    function send(action) {
      if (!view || inFlight || !sock) return;
      inFlight = true;
      mask = null;
      hideTooltip();
      sock.emit('game:action', { action: { revision: view.revision, ...action } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
    }
    function btn(label, className, onClick) {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = className;
      node.textContent = label;
      if (onClick) node.addEventListener('click', onClick);
      return node;
    }
    const btnHtml = (label, act, attrs = '', className = 'seti-mini-btn') =>
      `<button type="button" class="${className}" data-seti-act="${act}" ${attrs}>${label}</button>`;

    const players = () => (view?.players || []);
    const player = (id) => players().find((entry) => entry.player_id === id) || null;
    const nameOf = (id) => player(id)?.name || 'Player';
    const own = () => (view ? player(view.you) : null);
    const markOf = (id) => MARKS[Math.max(0, (view?.order || []).indexOf(id)) % MARKS.length];
    const markHtml = (id) => {
      const mark = markOf(id);
      return `<span class="seti-mark" style="--seti-color:${mark.color}" data-seti-tip="tip_mark">${mark.shape}</span>`;
    };
    const pipHtml = (id) => {
      const mark = markOf(id);
      return `<span class="seti-pip" style="--seti-color:${mark.color}" data-seti-tip="tip_mark">${mark.shape}</span>`;
    };
    const can = (type) => Boolean(view && !inFlight && (view.legal_actions || []).includes(type));
    const turnOpts = () => view?.options || {};
    const starting = () => view?.static?.starting || {};
    const myTurn = () => Boolean(view && view.active_player === view.you);
    const pendingOptions = (kind) => (view?.pending?.mine && view.pending.kind === kind ? (view.pending.options || []) : []);
    const tabFor = (kind) => {
      if (kind === 'sector') return 'board';
      if (['row_card', 'take_row', 'tuck', 'discard', 'exchange_pick', 'hand_for_signal', 'eor_card'].includes(kind)) return 'cards';
      if (['tech', 'trace', 'gold_tile'].includes(kind)) return 'lab';
      return 'board';
    };

    const RES_ORDER = ['credits', 'energy', 'publicity', 'data', 'moves', 'cards', 'score'];
    const RES_WORD = {
      credits: { zh: '信用点', en: 'credits' }, energy: { zh: '能量', en: 'energy' },
      publicity: { zh: '声望', en: 'publicity' }, data: { zh: '数据', en: 'data' },
      score: { zh: '分', en: 'points' }, cards: { zh: '张牌', en: 'cards' },
      moves: { zh: '移动力', en: 'movement' }
    };
    function rewardText(reward) {
      if (!reward) return '';
      if (Array.isArray(reward)) return reward.map(rewardText).filter(Boolean).join(' ');
      const parts = [];
      RES_ORDER.forEach((key) => { if (reward[key]) parts.push(`${reward[key]}${RES[key].icon}`); });
      if (reward.tuck) parts.push(`${reward.tuck}📥`);
      if (reward.trace) parts.push(TRACE[reward.trace]?.icon || '🧬');
      return parts.join(' ');
    }
    const rewardHtml = (reward) => rewardText(reward).split(' ').filter(Boolean)
      .map((part) => `<span class="seti-chip">${part}</span>`).join(' ');
    function rewardWords(reward, l) {
      if (!reward) return '';
      if (Array.isArray(reward)) return reward.map((item) => rewardWords(item, l)).filter(Boolean).join(l === 'zh' ? '，' : ', ');
      const parts = [];
      Object.keys(reward).forEach((key) => {
        const amount = reward[key];
        if (!amount) return;
        if (key === 'trace') { parts.push(l === 'zh' ? '1 个生命痕迹' : '1 life trace'); return; }
        if (key === 'tuck') { parts.push(l === 'zh' ? `tuck ${amount} 张牌` : `tuck ${amount} card(s)`); return; }
        parts.push(`${amount} ${RES_WORD[key]?.[l] || key}`);
      });
      return parts.join(l === 'zh' ? '，' : ', ');
    }
    const rewardSay = (reward) => rewardWords(reward, lang());
    const sectorById = (id) => (view?.sectors || []).find((entry) => entry.id === Number(id)) || null;
    const sectorChip = (id) => {
      const sector = sectorById(id);
      if (!sector) return '';
      return `<span class="seti-sector-chip" style="--seti-color:${sector.color}"><span class="seti-star"></span>${esc(tr(sector.star))}</span>`;
    };
    const planetById = (id) => (view?.planets || []).find((entry) => entry.id === id) || null;
    const techById = (id) => (view?.techs || []).find((entry) => entry.id === id) || null;

    const pair = (zh, en) => ({ zh, en });
    const listText = (items, l) => items.filter(Boolean).join(l === 'zh' ? '、' : ', ');
    const TECH_TYPE = {
      probe: { zh: '探测器类：改变探测器的发射、移动或数量', en: 'Probe type: changes how probes launch, move or how many you keep' },
      telescope: { zh: '望远镜类：改变扫描和信号', en: 'Telescope type: changes scanning and signals' },
      computer: { zh: '计算机类：改变数据和你的计算机', en: 'Computer type: changes data and your computer' }
    };

    function cardExplain(card, where = 'hand') {
      const uid = card.uid;
      const turn = turnOpts();
      const pending = view?.pending;
      const pickable = pending?.mine && (pending.options || []).some((entry) => entry.uid === uid);
      const make = (l) => {
        const text = card.text?.[l] || card.text?.en || {};
        const name = card.name?.[l] || card.name?.en || '';
        const out = [];
        if (where === 'row') {
          out.push(l === 'zh'
            ? `牌列里的公开牌「${name}」，所有人都能看到。牌列的作用是提供可买的牌和 Scan 时要弃的牌：花 3 声望(📣)可以买 1 张进手牌（自由行动），Scan 时要从这里弃掉 1 张来标第二个信号。`
            : `A face-up card in the row: ${name}. Everyone can see it. The row supplies cards to buy and the card Scan discards: for 3 Publicity(📣) you may buy 1 into your hand (free action), and Scan discards one row card to mark your second signal.`);
        } else if (where === 'eor') {
          out.push(l === 'zh'
            ? `本轮的轮末牌「${name}」。你 pass 时要从轮末牌里拿 1 张进手牌，每轮都会换一批新的。`
            : `An end-of-round card: ${name}. When you pass you take 1 of these into your hand, and a fresh set appears every round.`);
        } else {
          out.push(l === 'zh'
            ? `你的手牌「${name}」。Play 是主行动（每回合只能做 1 个）：支付费用并执行效果。Free 是自由行动：弃掉这张牌换右下角的资源，不占用主行动。开局或卡牌效果也会要求你把牌 tuck 进收入区。`
            : `A card in your hand: ${name}. Play is a main action (only one per turn): pay the cost and resolve the effect. Free is a free action: discard this card for the resource at its bottom right without spending your main action. Setup and card effects can also ask you to tuck a card for income.`);
        }
        const content = [];
        if (text.cost) content.push(l === 'zh' ? `花费：${text.cost}（打出时从你的资源里支付）。` : `Cost: ${text.cost} (paid from your resources when played).`);
        if (text.effect) content.push(l === 'zh' ? `效果：${text.effect}。` : `Effect: ${text.effect}.`);
        if (text.free) content.push(l === 'zh' ? `自由行动：${text.free}（不占主行动）。` : `Free action: ${text.free} (does not use your main action).`);
        if (text.mission) content.push(l === 'zh' ? `任务：${text.mission}。打出后牌留在场上，条件满足时点 Claim 领奖励。` : `Mission: ${text.mission}. It stays in play after you play it; press Claim when the condition is met.`);
        if (text.endgame) content.push(l === 'zh' ? `终局计分：${text.endgame}。第 5 轮结束后才计分。` : `End-game scoring: ${text.endgame}. It only scores after round 5.`);
        if (text.income) content.push(l === 'zh' ? `收入：${text.income}。tuck 进收入区后，每轮开始都会得到。` : `Income: ${text.income}. Once tucked, you gain it at the start of every round.`);
        const sectors = listText((card.sectors || []).map((id) => sectorById(id)?.star?.[l]), l);
        if (sectors) content.push(l === 'zh' ? `牌面扇区：${sectors}（Scan 弃掉这张牌时，在其中一个扇区标信号）。` : `Sectors on the card: ${sectors} (a Scan discard marks a signal in one of them).`);
        if (card.species) content.push(l === 'zh' ? '这是物种牌：揭示对应的外星物种后才会出现。' : 'This is a species card: it only appears after that alien species is revealed.');
        if (content.length) out.push(content.join(' '));
        const state = [];
        if (where === 'hand') {
          if ((turn.play_cards || []).includes(uid)) state.push(l === 'zh' ? '你现在可以打出这张牌。' : 'You can play this card right now.');
          if ((turn.free_discards || []).includes(uid)) state.push(l === 'zh' ? '你现在可以用它的自由行动。' : 'You can use its free action right now.');
          if (pickable) state.push(l === 'zh' ? `当前的选择「${pending.label?.zh || ''}」可以选这张牌。` : `The current choice '${pending.label?.en || ''}' can use this card.`);
          if (!state.length) state.push(l === 'zh' ? '现在还不能对它做任何事：要么不是你的回合，要么资源不够。' : 'Nothing can be done with it right now: it is not your turn or you cannot afford it.');
        } else if (where === 'row') {
          if ((turn.buy_cards || []).includes(uid)) state.push(l === 'zh' ? '你现在可以买下它。' : 'You can buy it right now.');
          else state.push(l === 'zh' ? '你现在不能买它（声望不够或不是你的回合）。' : 'You cannot buy it right now (not enough Publicity or not your turn).');
          if (pickable) state.push(l === 'zh' ? `当前的选择「${pending.label?.zh || ''}」可以选这张牌。` : `The current choice '${pending.label?.en || ''}' can use this card.`);
        }
        if (state.length) out.push(state.join(' '));
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function sectorExplain(sector) {
      const earthPos = earthPosition();
      const make = (l) => {
        const star = sector.star?.[l] || '';
        const out = [];
        out.push(l === 'zh'
          ? `扇区「${star}」：这颗恒星对应太阳系外圈的一列格子。Scan 和卡牌效果会把信号(📡)标在扇区里，标满 ${sector.capacity} 个就立刻结算。`
          : `Sector ${star}: this star is one column of the outer ring. Scan and card effects mark signals(📡) here, and the sector scores as soon as it holds ${sector.capacity} signals.`);
        const counts = {};
        (sector.markers || []).forEach((pid) => { if (pid) counts[pid] = (counts[pid] || 0) + 1; });
        const placed = (sector.markers || []).filter(Boolean).length;
        const holders = listText(Object.keys(counts).map((pid) => `${nameOf(pid)}×${counts[pid]}`), l);
        out.push(l === 'zh'
          ? `当前状态：已放 ${placed}/${sector.capacity} 个信号${holders ? '（' + holders + '）' : ''}，还剩 ${sector.free} 个数据(📊)可拿。每标 1 个信号先拿 1 个数据，同一扇区的第 2 个信号额外得 2 分(🏆)。`
          : `Now: ${placed}/${sector.capacity} signals placed${holders ? ' (' + holders + ')' : ''}, ${sector.free} Data(📊) still available. Each signal gives 1 Data, and the second signal in the same sector scores 2 extra Points(🏆).`);
        const reward = sector.reward_text?.[l] || rewardWords(sector.reward, l);
        out.push(l === 'zh'
          ? `放满时的奖励：${reward}，归信号最多的人。平手时后放的人赢，第二名保留 1 个信号，所有贡献者各得 1 声望(📣)。`
          : `Reward when full: ${reward}, for the player with the most signals. Ties go to the later arrival, the runner-up keeps 1 signal, and every contributor gains 1 Publicity(📣).`);
        if (sector.wins?.length) out.push(l === 'zh' ? `这个扇区已经结算过，获胜者：${listText(sector.wins.map(nameOf), l)}。` : `This sector has already scored. Won by ${listText(sector.wins.map(nameOf), l)}.`);
        if (sector.position === earthPos) out.push(l === 'zh' ? '地球现在位于这个扇区：Scan 的第一个信号就标在这里。' : "Earth is currently in this sector, so Scan's first signal goes here.");
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function planetExplain(planet) {
      const make = (l) => {
        const name = planet.name?.[l] || planet.id;
        const out = [];
        out.push(l === 'zh'
          ? `行星「${name}」（第 ${RING_LABEL[planet.ring]} 盘）。探测器必须先移动到这颗行星的格子，才能花代价入轨（Orbit）或着陆（Land）并拿到奖励。`
          : `Planet ${name} (disc ${RING_LABEL[planet.ring]}). A probe must first move onto this planet's space before you can Orbit or Land here for the rewards.`);
        out.push(l === 'zh'
          ? `入轨奖励：${rewardWords(planet.orbit, l)}。首个轨道器额外得 3 分(🏆)${planet.first_orbit ? '（已被 ' + nameOf(planet.first_orbit) + ' 拿走）' : '（还没人拿到）'}。当前轨道器：${listText(planet.orbiters.map(nameOf), l) || '无'}。`
          : `Orbit reward: ${rewardWords(planet.orbit, l)}. The first orbiter scores 3 extra Points(🏆)${planet.first_orbit ? ' (already taken by ' + nameOf(planet.first_orbit) + ')' : ' (still available)'}. Orbiters now: ${listText(planet.orbiters.map(nameOf), l) || 'none'}.`);
        out.push(l === 'zh'
          ? `着陆奖励：${rewardWords(planet.land, l)}。着陆要花 3 能量(⚡)，这颗行星已有轨道器时只花 2。首个着陆额外得 1 个数据(📊)${planet.first_land ? '（已被 ' + nameOf(planet.first_land) + ' 拿走）' : '（还没人拿到）'}。着陆位 ${planet.landers.length}/${planet.land_spaces}，满位后不能再着陆。`
          : `Land reward: ${rewardWords(planet.land, l)}. Landing costs 3 Energy(⚡), or 2 if this planet already has an orbiter. The first lander takes 1 extra Data(📊)${planet.first_land ? ' (already taken by ' + nameOf(planet.first_land) + ')' : ' (still available)'}. Landing spaces ${planet.landers.length}/${planet.land_spaces}; once full nobody else can land.`);
        const moons = listText((planet.moon_defs || []).map((moon) => {
          const owner = planet.moons?.[moon.id];
          const who = owner ? (l === 'zh' ? `已被 ${nameOf(owner)} 着陆` : `landed by ${nameOf(owner)}`) : (l === 'zh' ? '还空着' : 'still free');
          return `${moon.name?.[l] || moon.id}（${rewardWords(moon.reward, l)}，${who}）`;
        }), l);
        if (moons) out.push(l === 'zh' ? `卫星：${moons}。着陆卫星需要月面着陆舱科技或奥陌陌特性。` : `Moons: ${moons}. Landing on a moon needs the Lunar Lander Module technology or the 'Oumuamua perk.`);
        const mine = (view?.board?.probes || []).some((probe) => probe.owner === view.you && probe.ring === planet.ring && probe.sector === planet.position);
        out.push(l === 'zh'
          ? (mine ? '你的探测器现在在这颗行星上，可以直接入轨或着陆。' : '你的探测器不在这颗行星上，要先移动过来。')
          : (mine ? 'Your probe is on this planet right now, so you can orbit or land immediately.' : 'Your probe is not on this planet yet; move it here first.'));
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function cellExplain(cell, ringIndex) {
      const ringName = RING_LABEL[ringIndex];
      const here = (view?.board?.probes || []).filter((probe) => probe.ring === ringIndex && probe.sector === cell.position);
      const moves = (turnOpts().moves || []).filter((entry) => entry.ring === ringIndex && entry.sector === cell.position);
      const make = (l) => {
        const out = [];
        out.push(l === 'zh'
          ? `第 ${ringName} 盘的一个格子。探测器沿相邻格移动（每格 1 点移动力(🛸)，离开小行星格 2 点）。太阳系旋转时，探测器跟着所在圆盘一起转，所以位置会变。`
          : `A space on disc ${ringName}. Probes step between neighbouring spaces (1 Movement(🛸) per step, 2 when leaving an asteroid). When the discs rotate every probe turns with its disc, so positions change.`);
        if (cell.kind === 'earth') out.push(l === 'zh' ? '这是地球格：发射的新探测器从这里出发。' : 'This is Earth space: a launched probe starts here.');
        else if (cell.kind === 'planet' && cell.planet) {
          const planet = planetById(cell.planet);
          const name = planet?.name?.[l] || cell.planet;
          out.push(l === 'zh' ? `这里是行星「${name}」：探测器停在这里才能入轨或着陆。` : `This is the planet ${name}: a probe must stop here before it can orbit or land.`);
          if (planet) {
            out.push(l === 'zh'
              ? `入轨奖励 ${rewardWords(planet.orbit, l)}，着陆奖励 ${rewardWords(planet.land, l)}。已有轨道器 ${planet.orbiters.length} 个，着陆器 ${planet.landers.length}/${planet.land_spaces}。`
              : `Orbit reward ${rewardWords(planet.orbit, l)}, land reward ${rewardWords(planet.land, l)}. ${planet.orbiters.length} orbiter(s) and ${planet.landers.length}/${planet.land_spaces} lander(s) here.`);
          }
        } else if (cell.kind === 'asteroid') out.push(l === 'zh' ? '这是小行星格：探测器离开这里要花 2 点移动力(🛸)，所以它会拖慢移动。' : 'This is an asteroid space: leaving it costs 2 Movement(🛸), so it slows probes down.');
        else if (cell.kind === 'comet') out.push(l === 'zh' ? '这是彗星格：经过这里没有额外奖励，但旋转会改变它的位置。' : 'This is a comet space: no extra reward, but rotation changes where it sits.');
        else out.push(l === 'zh' ? '这是一个普通空格：探测器可以停留或穿过。' : 'This is a plain space: probes may stop or pass through.');
        if (cell.gap) out.push(l === 'zh' ? '斜纹表示这是缺口：停在上面的探测器会在旋转时被外层带着走。' : 'The hatching marks a gap: a probe resting here is carried by the next disc out when the discs rotate.');
        if (cell.publicity) out.push(l === 'zh' ? '带 📣：探测器进入这一格立刻得 1 声望(📣)。' : 'The 📣 means a probe entering this space gains 1 Publicity(📣).');
        if (here.length) out.push(l === 'zh' ? `这里的探测器：${listText(here.map((probe) => nameOf(probe.owner)), l)}。` : `Probes here: ${listText(here.map((probe) => nameOf(probe.owner)), l)}.`);
        if (moves.length) out.push(l === 'zh' ? `虚线高亮表示你现在可以花 ${moves[0].cost} 点移动力(🛸)把探测器移到这里。` : `The dashed highlight means you may move a probe here right now for ${moves[0].cost} Movement(🛸).`);
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function techExplain(tech) {
      const owners = Object.keys(tech.taken || {});
      const make = (l) => {
        const out = [];
        out.push(l === 'zh'
          ? `科技「${tech.name.zh}」（${TECH_TYPE[tech.type]?.zh || tech.type}）。Research 是主行动：花 6 声望(📣)，先旋转太阳系，再从 12 项科技里拿 1 块。首个研究者额外得 2 分(🏆)，每人每项科技只能拿 1 块。`
          : `Technology ${tech.name.en} (${TECH_TYPE[tech.type]?.en || tech.type}). Research is a main action: pay 6 Publicity(📣), rotate the solar system, then take 1 tile from the 12 technologies. The first researcher scores 2 extra Points(🏆) and each player may hold only 1 tile per technology.`);
        out.push(l === 'zh'
          ? `牌面效果：${tech.desc.zh} 这项科技还剩 ${tech.tiles_left} 块，下一个拿的人额外得到 ${rewardWords(tech.next_bonus, l) || '无额外奖励'}。`
          : `Effect: ${tech.desc.en} ${tech.tiles_left} tile(s) left. The next researcher also gets ${rewardWords(tech.next_bonus, l) || 'no extra bonus'}.`);
        out.push(owners.length
          ? (l === 'zh' ? `已经拿到的人：${listText(owners.map(nameOf), l)}${owners.includes(view.you) ? '（包括你，你不能再拿）' : ''}。` : `Already taken by ${listText(owners.map(nameOf), l)}${owners.includes(view.you) ? ' (including you, so you cannot take it again)' : ''}.`)
          : (l === 'zh' ? '还没有人研究过，首研的 2 分还在。' : 'Nobody has researched it yet, so the first-research bonus is still available.'));
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function alienExplain(alien) {
      const make = (l) => {
        const name = alien.name?.[l] || (l === 'zh' ? '未揭示的物种' : 'Unrevealed species');
        const out = [];
        out.push(l === 'zh'
          ? `外星物种板「${name}」。把信号(📡)、行星(🌍)、数据(📊) 三种生命痕迹标到板上：3 个发现格全部填满时揭示这个物种，贡献者按自己的标记数从物种牌堆抽牌。`
          : `Alien species board: ${name}. Mark signal(📡), planet(🌍) and data(📊) life traces here. Filling all 3 discovery spaces reveals the species, and contributors draw that many cards from its species deck.`);
        const disc = ['signal', 'planet', 'data'].map((type) => {
          const owner = alien.discovery?.[type];
          const who = owner === 'neutral'
            ? (l === 'zh' ? '竞争机构' : 'rival institute')
            : (owner ? nameOf(owner) : (l === 'zh' ? '空' : 'empty'));
          return `${TRACE[type].icon}${who}`;
        }).join(l === 'zh' ? '、' : ', ');
        out.push(l === 'zh'
          ? `发现格：${disc}。在未揭示的板上每标 1 个发现格立刻得 5 分(🏆) 和 1 声望(📣)。`
          : `Discovery spaces: ${disc}. On an unrevealed board each discovery mark scores 5 Points(🏆) and 1 Publicity(📣) at once.`);
        if (!alien.revealed) {
          out.push(l === 'zh'
            ? '这个物种还没揭示：它的特性和研究格要等 3 个发现格都填满才对所有人生效。'
            : 'This species is not revealed yet: its perk and research spaces apply to everyone only after all 3 discovery spaces are filled.');
        } else {
          const research = listText((alien.research || []).map((space) => {
            const who = space.owner ? (l === 'zh' ? `，${nameOf(space.owner)} 已标` : `, marked by ${nameOf(space.owner)}`) : (l === 'zh' ? '，空' : ', empty');
            return `${TRACE[space.trace]?.icon || ''} ${rewardWords(space.reward, l)}${who}`;
          }), l);
          out.push(l === 'zh'
            ? `已揭示。特性（对所有人生效）：${alien.perk.zh}。研究格：${research || '无'}。物种牌堆还剩 ${alien.deck_left} 张。所有格都满后可以标溢出格，得 3 分(🏆)。`
            : `Revealed. Perk (applies to everyone): ${alien.perk.en}. Research spaces: ${research || 'none'}. ${alien.deck_left} species card(s) left. When every space is full you may use an overflow space for 3 Points(🏆).`);
        }
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function goldExplain(tile) {
      const marks = tile.marks || [];
      const make = (l) => {
        const out = [];
        out.push(l === 'zh'
          ? `金色计分板「${tile.name[l]}」。你的分数每达到 25、50、70 分(🏆)，就可以选 1 块还没被选走的金板标上自己的标记。越早标，拿到的分值越高。终局得分等于标记的分值乘以你完成的套数。`
          : `Gold scoring tile ${tile.name[l]}. Each time your score reaches 25, 50 and 70 Points(🏆) you mark 1 tile nobody has taken yet. Earlier marks are worth more. Final points are the value of your mark multiplied by the sets you completed.`);
        out.push(l === 'zh'
          ? `牌面含义：${tile.desc[l]} 三个标记的分值依次是 ${tile.values.join(' / ')}。`
          : `What it counts: ${tile.desc[l]} The three marks are worth ${tile.values.join(' / ')} in order.`);
        out.push(marks.length
          ? (l === 'zh' ? `已标记：${listText(marks.map((mark) => `${nameOf(mark.owner)}（分值 ${mark.value}）`), l)}。` : `Marked by ${listText(marks.map((mark) => `${nameOf(mark.owner)} (value ${mark.value})`), l)}.`)
          : (l === 'zh' ? '还没有人标记这块金板。' : 'Nobody has marked this tile yet.'));
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function playerExplain(entry) {
      const traces = entry.traces || {};
      const make = (l) => {
        const out = [];
        out.push(l === 'zh'
          ? `${entry.name} 的公开面板：这里显示所有人的资源和进度，用来判断谁领先、别人下一步可能做什么。`
          : `${entry.name}'s public panel: it shows everyone's resources and progress so you can judge who leads and what others may do next.`);
        out.push(l === 'zh'
          ? `得分(🏆) ${entry.score}：对局中已经拿到的分数，达到 25、50、70 时标记金色计分板。信用点(💰) ${entry.credits} 用于发射、入轨、扫描。能量(⚡) ${entry.energy} 用于着陆、扫描、分析、买移动力。声望(📣) ${entry.publicity}/10 用于研究(6)和买牌(3)。数据池(📊) ${entry.data_pool} 个，放进计算机换奖励。移动力(🛸) ${entry.moves} 用于移动探测器。手牌(🃏) ${entry.hand_count} 张。`
          : `${entry.score} Points(🏆): the running score. At 25, 50 and 70 this player marks a gold tile. ${entry.credits} Credits(💰) pay for launching, orbiting and scanning. ${entry.energy} Energy(⚡) pays for landing, scanning, analysing and buying movement. ${entry.publicity}/10 Publicity(📣) pays for research (6) and cards (3). ${entry.data_pool} Data(📊) in the pool go onto the computer for rewards. ${entry.moves} Movement(🛸) moves probes. ${entry.hand_count} card(s)(🃏) in hand.`);
        out.push(l === 'zh'
          ? `进度：轨道器 ${entry.orbiters} 个、着陆器 ${entry.landers} 个、扇区胜利 ${entry.sector_wins} 个、剩余棋子 ${entry.figures_left} 个。生命痕迹 📡${traces.signal ?? 0} 🌍${traces.planet ?? 0} 📊${traces.data ?? 0}。收入牌 tuck 后每轮开始都会给资源，任务牌在条件满足后领奖励，终局计分牌在第 5 轮结束后才计分。`
          : `Progress: ${entry.orbiters} orbiter(s), ${entry.landers} lander(s), ${entry.sector_wins} sector win(s), ${entry.figures_left} figure(s) left. Life traces 📡${traces.signal ?? 0} 🌍${traces.planet ?? 0} 📊${traces.data ?? 0}. Tucked income cards pay out at the start of every round, missions pay when their condition is met, and end-game cards score only after round 5.`);
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function missionExplain(mission) {
      const make = (l) => {
        const name = mission.name?.[l] || '';
        const text = mission.text?.[l] || '';
        const progress = mission.type === 'trigger'
          ? (l === 'zh' ? `当前进度 ${mission.marks}/${mission.times}。` : `Progress: ${mission.marks}/${mission.times}. `)
          : '';
        return l === 'zh'
          ? `任务牌「${name}」：${text} ${progress}条件满足后点 Claim 领取奖励（自由行动）。任务牌打出后一直留在场上，可以以后再领。`
          : `Mission card ${name}: ${text} ${progress}Press Claim once the condition is met (free action). Mission cards stay in play after you play them, so you can claim later.`;
      };
      return pair(make('zh'), make('en'));
    }

    function computerExplain(col, index, which) {
      const filled = Boolean(which === 'top' ? col.top : col.bottom);
      const reward = which === 'top' ? col.top_reward : col.bottom_reward;
      const make = (l) => {
        const out = [];
        out.push(l === 'zh'
          ? `计算机第 ${index + 1} 列的${which === 'top' ? '上' : '下'}格。Place data（自由行动）把 1 个数据(📊)从数据池放进空格，立刻得到这一格显示的奖励。`
          : `${which === 'top' ? 'Top' : 'Bottom'} slot of computer column ${index + 1}. Place data (free action) moves 1 Data(📊) from your pool into an empty slot and pays the reward shown on it at once.`);
        out.push(l === 'zh'
          ? (reward ? `这一格的奖励：${rewardWords(reward, l)}。` : '这一格没有奖励。')
          : (reward ? `Reward for this slot: ${rewardWords(reward, l)}.` : 'This slot gives no reward.'));
        out.push(l === 'zh'
          ? (filled ? '这一格已经放了数据。' : '这一格是空的，可以放数据。')
          : (filled ? 'This slot already holds data.' : 'This slot is empty and can take data.'));
        out.push(l === 'zh'
          ? '上排 4 格全部填满后可以做 Analyze（主行动，花 1 能量(⚡)）：清空计算机上的全部数据，并标 1 个数据生命痕迹。'
          : 'Once all 4 top slots are full you may Analyze (main action, 1 Energy(⚡)): empty the whole computer and mark 1 data life trace.');
        return out.join(' ');
      };
      return pair(make('zh'), make('en'));
    }

    function resourceExplain(key) {
      const me = own();
      const poolMax = starting().data_pool_max || 6;
      const n = (field) => (me ? me[field] ?? 0 : 0);
      const make = (l) => {
        if (key === 'credits') return l === 'zh'
          ? `信用点(💰)：发射、入轨、扫描要花。你现在有 ${n('credits')} 点。每轮开始 +1，其他靠卡牌和奖励。`
          : `Credits(💰): spent on launching, orbiting and scanning. You have ${n('credits')}. You gain 1 at the start of each round plus card and board rewards.`;
        if (key === 'energy') return l === 'zh'
          ? `能量(⚡)：着陆、扫描、分析、买移动力要花。你现在有 ${n('energy')} 点。每轮开始 +1。`
          : `Energy(⚡): spent on landing, scanning, analysing and buying movement. You have ${n('energy')}. You gain 1 at the start of each round.`;
        if (key === 'publicity') return l === 'zh'
          ? `声望(📣)：研究科技要 6 点，买牌要 3 点，上限 10。你现在有 ${n('publicity')} 点。靠扇区贡献、外星发现格和卡牌获得。`
          : `Publicity(📣): 6 for research and 3 for a card, maximum 10. You have ${n('publicity')}. It comes from sector contributions, alien discovery marks and cards.`;
        if (key === 'data') return l === 'zh'
          ? `数据池(📊)：${n('data_pool')}/${poolMax}。标信号时得到数据，先存在这里，再用 Place data 放进计算机换奖励。上排填满后才能 Analyze。超过上限的数据会浪费。`
          : `Data pool(📊): ${n('data_pool')}/${poolMax}. Data comes from marking signals, waits here, and is moved onto the computer with Place data for rewards. A full top row unlocks Analyze. Data beyond the limit is wasted.`;
        if (key === 'moves') return l === 'zh'
          ? `移动力(🛸)：移动探测器每格 1 点，离开小行星格 2 点。你现在有 ${n('moves')} 点。可以用 1 能量买 1 点。`
          : `Movement(🛸): 1 per step, 2 when leaving an asteroid space. You have ${n('moves')}. Buy 1 more for 1 Energy.`;
        if (key === 'cards') return l === 'zh'
          ? `手牌(🃏)：你现在有 ${n('hand_count')} 张。pass 时最多保留 ${starting().pass_hand_limit || 4} 张，多余的要弃掉。`
          : `Cards(🃏) in hand: ${n('hand_count')}. You keep at most ${starting().pass_hand_limit || 4} when you pass and must discard the rest.`;
        if (key === 'score') return l === 'zh'
          ? `得分(🏆)：你现在 ${n('score')} 分。达到 25、50、70 分时各标 1 块金色计分板，终局时再加终局牌和金板的分数。`
          : `Points(🏆): you have ${n('score')}. At 25, 50 and 70 you mark a gold tile, and end-game cards and gold tiles add to this at the end.`;
        return l === 'zh' ? `${RES[key]?.zh || key}` : `${RES[key]?.en || key}`;
      };
      return pair(make('zh'), make('en'));
    }

    const CONTEXT_KEY = /^(card|planet|sector|tech|alien|gold|mission|cell|computer):/;
    function actionText(act) {
      if (act === 'scan') return SETI_EXPLAIN.scan;
      return SETI_ACTIONS[act] || null;
    }
    function describeActions(root) {
      if (!root) return;
      root.querySelectorAll('[data-seti-act]').forEach((node) => {
        const act = node.dataset.setiAct;
        if (act === 'tab') {
          const entry = SETI_TABS_EXPLAIN[node.dataset.setiTabId];
          if (entry) describe(node, `tab:${node.dataset.setiTabId}`, entry);
          return;
        }
        const base = actionText(act);
        if (!base) return;
        const hostNode = node.parentElement?.closest?.('[data-seti-explain]');
        const hostKey = hostNode ? hostNode.getAttribute('data-seti-explain') : '';
        const hostEntry = hostKey && CONTEXT_KEY.test(hostKey) ? SETI_EXPLAIN[hostKey] : null;
        const pending = view?.pending?.mine ? view.pending.label : null;
        const off = node.getAttribute('aria-disabled') === 'true';
        const make = (l) => {
          const parts = [];
          if (act === 'choose' && pending) parts.push(l === 'zh' ? `当前需要你选择：${pending.zh || ''}。` : `You are choosing: ${pending.en || ''}.`);
          parts.push(base[l]);
          if (off) parts.push(l === 'zh' ? '现在不能点：条件还不满足（通常是资源不够、探测器不在这里，或不是你的回合）。' : 'You cannot press this now: the conditions are not met (usually missing resources, no probe here, or not your turn).');
          if (hostEntry) parts.push(l === 'zh' ? `作用对象：${hostEntry.zh}` : `Applies to: ${hostEntry.en}`);
          return parts.filter(Boolean).join(' ');
        };
        const key = hostKey && CONTEXT_KEY.test(hostKey) ? `act:${act}@${hostKey}` : `act:${act}`;
        SETI_EXPLAIN[key] = pair(make('zh'), make('en'));
        node.setAttribute('data-seti-explain', key);
        delete node.dataset.setiTip;
      });
    }

    function cardHtml(card, actionsHtml = '') {
      const text = card.text?.[lang()] || card.text?.en || {};
      const alt = other(card.name);
      const sectors = (card.sectors || []).map(sectorChip).join('');
      const cost = rewardText(card.cost) || '0';
      return `<article class="seti-card${card.species ? ' seti-species' : ''}" data-seti-host="card:${card.uid}" data-seti-card="${card.uid}">`
        + `<div class="seti-card-head"><div class="seti-card-name">${esc(tr(card.name))}${alt ? `<span class="seti-card-alt">${esc(alt)}</span>` : ''}</div>`
        + `<span class="seti-card-cost" data-seti-tip="tip_cost">${cost}</span></div>`
        + `<div class="seti-card-effect">${esc(text.effect || '')}</div>`
        + (text.mission ? `<div class="seti-card-mission">${esc(text.mission)}</div>` : '')
        + (text.endgame ? `<div class="seti-card-endgame">${esc(text.endgame)}</div>` : '')
        + `<div class="seti-card-foot"><span class="seti-card-sectors" data-seti-tip="tip_card_sectors">${sectors}</span>`
        + `<span class="seti-card-income">${esc(text.income || '')}</span>`
        + `<span class="seti-card-free">${esc(text.free || '')}</span></div>`
        + (actionsHtml ? `<div class="seti-card-actions">${actionsHtml}</div>` : '')
        + '</article>';
    }

    function closeMask() {
      if (!mask) return;
      mask = null;
      render();
    }
    function openMask(selector, spec) {
      mask = { selector, spec };
      render();
      const host = panel.querySelector(selector);
      host?.scrollIntoView?.({ block: 'nearest' });
    }
    function confirmMask(selector, title, body, action, confirmLabel = 'Confirm') {
      openMask(selector, {
        title,
        body,
        actions: [
          { label: confirmLabel, className: 'seti-primary', onClick: () => send(action) },
          { label: 'Cancel', onClick: closeMask }
        ]
      });
    }
    function applyMask() {
      panel.querySelectorAll('.seti-mask').forEach((node) => node.remove());
      if (!mask) return;
      const host = panel.querySelector(mask.selector);
      if (!host) { mask = null; return; }
      const node = document.createElement('div');
      node.className = 'seti-mask';
      node.setAttribute('role', 'group');
      node.setAttribute('aria-label', 'Confirm your choice');
      node.setAttribute('data-seti-explain', 'mask');
      const spec = mask.spec;
      const title = document.createElement('div');
      title.className = 'seti-mask-title';
      title.textContent = spec.title;
      node.appendChild(title);
      if (spec.body) {
        const body = document.createElement('div');
        body.className = 'seti-mask-body';
        body.textContent = spec.body;
        node.appendChild(body);
      }
      const actions = document.createElement('div');
      actions.className = 'seti-mask-actions';
      (spec.actions || []).forEach((entry) => {
        const actionNode = btn(entry.label, 'seti-btn ' + (entry.className || ''), (event) => {
          event.stopPropagation();
          entry.onClick();
        });
        if (entry.key) actionNode.setAttribute('data-seti-explain', entry.key);
        actions.appendChild(actionNode);
      });
      node.appendChild(actions);
      host.appendChild(node);
    }

    function reviewing() {
      return Boolean(view && (view.stage === 'round_end' || view.stage === 'final_review' || view.game_over));
    }
    function statusText() {
      if (!view) return '';
      const total = players().length;
      const ready = (view.ready || []).length;
      if (view.game_over) return 'Game over · final results';
      if (view.stage === 'round_end') return `Round ${view.round} complete · ${ready}/${total} ready`;
      if (view.stage === 'final_review') return `Final scoring · ${ready}/${total} confirmed`;
      if (view.pending) {
        const label = view.pending.label?.en || 'Choose';
        return view.pending.mine ? `Your choice: ${label}` : `${nameOf(view.pending.player_id)} is choosing: ${label}`;
      }
      const round = `Round ${view.round}/${view.rounds}`;
      if (view.stage === 'setup') return `${round} · Setup: tuck one card for income`;
      if (myTurn()) return view.turn_main_done ? `${round} · Your turn: free actions, then End Turn` : `${round} · Your turn: take 1 main action`;
      return `${round} · Waiting for ${nameOf(view.active_player)}`;
    }
    function renderStatus() {
      const node = byId('Status');
      if (node) {
        node.textContent = flashText || statusText();
        node.classList.toggle('seti-alert', Boolean(flashText));
      }
      const host = byId('TurnActions');
      if (!host) return;
      host.replaceChildren();
      if (!view) return;
      if (reviewing()) host.appendChild(btn('Results', 'seti-btn', openReview));
      if (can('pass')) {
        const pass = btn('Pass', 'seti-btn seti-warn', () => send({ type: 'pass' }));
        pass.setAttribute('data-seti-explain', 'pass');
        host.appendChild(pass);
      }
      if (can('end_turn')) {
        const end = btn('End Turn', 'seti-btn seti-primary', () => send({ type: 'end_turn' }));
        end.setAttribute('data-seti-explain', 'end_turn');
        host.appendChild(end);
      }
    }
    function renderTabs() {
      const host = byId('Tabs');
      if (host) {
        const alertTab = view?.pending?.mine ? tabFor(view.pending.kind) : null;
        host.replaceChildren(...TABS.map((tab) => {
          const node = btn(tab.en, 'seti-tab' + (tab.id === alertTab ? ' seti-tab-alert' : ''), null);
          node.setAttribute('role', 'tab');
          node.setAttribute('aria-selected', String(tab.id === activeTab));
          node.dataset.setiAct = 'tab';
          node.dataset.setiTabId = tab.id;
          return node;
        }));
      }
      panel.querySelectorAll('[data-seti-tab]').forEach((section) => {
        section.hidden = section.dataset.setiTab !== activeTab;
      });
    }

    function earthPosition() {
      const cell = (view?.board?.rings?.[0] || []).find((entry) => entry.kind === 'earth');
      return cell ? cell.position : -1;
    }
    function cellHtml(cell, ringIndex, moves, probes) {
      const key = `${ringIndex}:${cell.position}`;
      const legal = moves.get(key) || [];
      const classes = ['seti-cell', 'seti-' + cell.kind];
      if (cell.gap) classes.push('seti-gap');
      if (legal.length) classes.push('seti-move');
      const here = probes.filter((probe) => probe.ring === ringIndex && probe.sector === cell.position);
      if (here.some((probe) => probe.owner === view.you)) classes.push('seti-here');
      let body = '';
      if (cell.kind === 'earth') body += '<span class="seti-code">🌍</span>';
      else if (cell.kind === 'planet' && cell.planet) {
        body += `<span class="seti-code" style="color:${PLANET_COLOR[cell.planet] || '#e2e8f0'}">${PLANET_CODE[cell.planet] || ''}</span>`;
        const planet = planetById(cell.planet);
        const figures = [...(planet?.orbiters || []), ...(planet?.landers || [])];
        if (figures.length) body += `<div class="seti-pips">${figures.slice(0, 4).map(pipHtml).join('')}${figures.length > 4 ? `<span class="seti-pip seti-more">+${figures.length - 4}</span>` : ''}</div>`;
      } else if (cell.kind === 'asteroid') body += '<span class="seti-rock-dot"></span>';
      else if (cell.kind === 'comet') body += '<span class="seti-code">☄️</span>';
      if (cell.publicity) body += '<span class="seti-pub">📣</span>';
      if (here.length) body += `<div class="seti-pips">${here.map((probe) => pipHtml(probe.owner)).join('')}</div>`;
      const attrs = legal.length ? ` data-seti-act="move" data-seti-ring="${ringIndex}" data-seti-sector="${cell.position}"` : '';
      return `<div class="${classes.join(' ')}" data-seti-cell="${key}"${attrs}>${body}</div>`;
    }
    function renderBoard() {
      const host = byId('Board');
      if (!host || !view?.board) return;
      const board = view.board;
      const moves = new Map();
      (turnOpts().moves || []).forEach((entry) => {
        const key = `${entry.ring}:${entry.sector}`;
        if (!moves.has(key)) moves.set(key, []);
        moves.get(key).push(entry);
      });
      const sectors = (view.sectors || []).slice().sort((a, b) => a.position - b.position);
      const earthPos = earthPosition();
      let html = '<div class="seti-ring-label"></div>';
      sectors.forEach((sector) => {
        html += `<div class="seti-sec-head${sector.position === earthPos ? ' seti-earth-sector' : ''}" style="--seti-color:${sector.color}" data-seti-sec="${sector.id}"><span class="seti-star"></span><span class="seti-sec-name">${esc(tr(sector.star))}</span></div>`;
      });
      board.rings.forEach((cells, ringIndex) => {
        html += `<div class="seti-ring-label">${RING_LABEL[ringIndex]}</div>`;
        cells.slice().sort((a, b) => a.position - b.position).forEach((cell) => { html += cellHtml(cell, ringIndex, moves, board.probes || []); });
      });
      host.innerHTML = html;
      host.querySelectorAll('[data-seti-cell]').forEach((node) => {
        const [ringIndex, position] = node.dataset.setiCell.split(':').map(Number);
        const cell = (board.rings[ringIndex] || []).find((entry) => entry.position === position);
        if (cell) describe(node, `cell:${ringIndex}:${position}`, cellExplain(cell, ringIndex), !node.dataset.setiAct);
      });
      host.querySelectorAll('[data-seti-sec]').forEach((node) => {
        const sector = sectorById(node.dataset.setiSec);
        if (sector) describe(node, `sector:${sector.id}`, sectorExplain(sector), true);
      });
      const rotation = byId('Rotation');
      if (rotation) rotation.textContent = `Rotation ${board.rotation_step}`;
    }
    function renderProbes() {
      const host = byId('Probes');
      if (!host || !view) return;
      const me = own();
      const mine = (view.board?.probes || []).filter((probe) => probe.owner === view.you);
      let html = '';
      if (!mine.length) html += `<span class="seti-muted">${esc(bi('No probe in space yet.', '太空中还没有探测器。'))}</span>`;
      mine.forEach((probe, index) => {
        html += `<span class="seti-probe-chip">${markHtml(view.you)} ${esc(bi('Probe', '探测器'))} ${index + 1} · ${RING_LABEL[probe.ring]}/${probe.sector + 1}</span>`;
      });
      if (me) html += `<span class="seti-muted">${esc(bi('Figures left', '剩余棋子'))} ${me.figures_left}</span>`;
      if (turnOpts().launch) html += btnHtml(`🚀 Launch ${rewardText(starting().launch_cost)}`, 'launch');
      if (turnOpts().buy_move) html += btnHtml('🛸 Buy movement 1⚡', 'buy_move');
      host.innerHTML = html;
      host.querySelectorAll('[data-seti-act]').forEach((node) => node.setAttribute('data-seti-explain', node.dataset.setiAct));
    }

    function renderSectors() {
      const host = byId('Sectors');
      if (!host || !view) return;
      const earthPos = earthPosition();
      const picks = pendingOptions('sector');
      const skip = picks.find((entry) => entry.skip);
      let html = '';
      (view.sectors || []).forEach((sector) => {
        const slots = [];
        for (let index = 0; index < sector.capacity; index += 1) {
          const owner = sector.markers[index];
          slots.push(owner
            ? `<span class="seti-slot seti-filled" style="--seti-color:${markOf(owner).color}" data-seti-tip="tip_mark">${markOf(owner).shape}</span>`
            : '<span class="seti-slot" data-seti-tip="tip_slot"></span>');
        }
        const pick = picks.find((entry) => entry.sector === sector.id);
        html += `<div class="seti-sector${sector.position === earthPos ? ' seti-earth-sector' : ''}" data-seti-host="sector:${sector.id}">`
          + `<div class="seti-sector-head"><span class="seti-star" style="--seti-color:${sector.color}"></span><span class="seti-sector-name">${esc(tr(sector.star))}</span>${sector.position === earthPos ? '<span class="seti-badge">🌍</span>' : ''}</div>`
          + `<div class="seti-sector-slots">${slots.join('')}<span>${sector.free}📊</span></div>`
          + `<div class="seti-sector-reward">${rewardHtml(sector.reward)}</div>`
          + (sector.wins.length ? `<div class="seti-sector-reward">${esc(bi('Won by', '获胜'))} ${sector.wins.map(markHtml).join('')}</div>` : '')
          + (pick ? `<div class="seti-planet-actions">${btnHtml('📡 Mark signal', 'choose', `data-seti-option="${pick.id}"`)}</div>` : '')
          + '</div>';
      });
      if (skip) html += `<div class="seti-skip">${btnHtml('Skip', 'skip', `data-seti-option="${skip.id}"`)}</div>`;
      host.innerHTML = html;
      host.querySelectorAll('[data-seti-host]').forEach((node) => {
        const sector = sectorById(node.dataset.setiHost.split(':')[1]);
        if (sector) describe(node, `sector:${sector.id}`, sectorExplain(sector), !node.querySelector('[data-seti-act]'));
      });
    }
    function renderPlanets() {
      const host = byId('Planets');
      if (!host || !view) return;
      const turn = turnOpts();
      let html = '';
      (view.planets || []).forEach((planet) => {
        const moons = (planet.moon_defs || []).map((moon) => {
          const owner = planet.moons?.[moon.id];
          return `<div class="seti-planet-row"><span>${esc(tr(moon.name))}</span><span>${rewardHtml(moon.reward)}</span><span>${owner ? markHtml(owner) : esc(bi('free', '空'))}</span></div>`;
        }).join('');
        const actions = [];
        if ((turn.orbit || []).includes(planet.id)) actions.push(btnHtml(`Orbit ${rewardText(starting().orbit_cost)}`, 'orbit', `data-seti-planet="${planet.id}"`));
        (turn.land || []).filter((entry) => entry.planet === planet.id).forEach((entry) => {
          const moon = entry.moon ? (planet.moon_defs || []).find((item) => item.id === entry.moon) : null;
          const label = `${moon ? 'Land ' + tr(moon.name) : 'Land'} ${entry.cost}⚡`;
          const attrs = `data-seti-planet="${planet.id}"` + (entry.moon ? ` data-seti-moon="${entry.moon}"` : '') + (entry.ok ? '' : ' aria-disabled="true"');
          actions.push(btnHtml(label, 'land', attrs, 'seti-mini-btn' + (entry.ok ? '' : ' seti-off')));
        });
        html += `<div class="seti-planet" data-seti-host="planet:${planet.id}">`
          + `<div class="seti-planet-head"><span class="seti-star" style="--seti-color:${PLANET_COLOR[planet.id] || '#888'}"></span><span>${esc(tr(planet.name))}</span><span class="seti-cap-note">${RING_LABEL[planet.ring]}</span></div>`
          + `<div class="seti-planet-row"><span>Orbit ${rewardHtml(planet.orbit)}</span><span>${planet.orbiters.map(markHtml).join('') || '—'}</span></div>`
          + `<div class="seti-planet-row"><span>Land ${rewardHtml(planet.land)}</span><span>${planet.landers.length}/${planet.land_spaces} ${planet.landers.map(markHtml).join('')}</span></div>`
          + moons
          + (actions.length ? `<div class="seti-planet-actions">${actions.join('')}</div>` : '')
          + '</div>';
      });
      host.innerHTML = html;
      host.querySelectorAll('[data-seti-host]').forEach((node) => {
        const planet = planetById(node.dataset.setiHost.split(':')[1]);
        if (planet) describe(node, `planet:${planet.id}`, planetExplain(planet), !node.querySelector('[data-seti-act]'));
      });
    }
    function findCard(uid) {
      const all = [...(view?.card_row || []), ...(view?.hand || [])];
      (view?.pending?.options || []).forEach((entry) => { if (entry.card_data) all.push(entry.card_data); });
      return all.find((card) => card.uid === Number(uid)) || null;
    }
    function describeCards(host, where = 'hand') {
      host.querySelectorAll('[data-seti-card]').forEach((node) => {
        const card = findCard(node.dataset.setiCard);
        if (card) describe(node, `card:${card.uid}`, cardExplain(card, where), !node.querySelector('[data-seti-act]'));
      });
    }
    function pendingVerb(kind) {
      if (kind === 'tuck') return 'Tuck';
      if (kind === 'take_row' || kind === 'eor_card') return 'Take';
      return 'Discard';
    }
    function renderRow() {
      const host = byId('Row');
      if (!host || !view) return;
      const turn = turnOpts();
      const picks = [...pendingOptions('row_card'), ...pendingOptions('take_row')];
      const cards = view.card_row || [];
      host.innerHTML = cards.length ? cards.map((card) => {
        const actions = [];
        if ((turn.buy_cards || []).includes(card.uid)) actions.push(btnHtml(`Buy ${rewardText(starting().buy_card_cost)}`, 'buy_card', `data-seti-uid="${card.uid}" data-seti-from="row"`));
        const pick = picks.find((entry) => entry.uid === card.uid);
        if (pick) actions.push(btnHtml(pendingVerb(view.pending.kind), 'choose', `data-seti-option="${pick.id}"`));
        return cardHtml(card, actions.join(''));
      }).join('') : `<p class="seti-muted">${esc(bi('No cards in the row.', '牌列没有牌。'))}</p>`;
      describeCards(host, 'row');
      const info = byId('DeckInfo');
      if (info) {
        info.innerHTML = `<span>Deck ${view.deck_count} · Discard ${view.discard_count} · EoR ${view.eor_count}</span>`
          + (turn.buy_deck ? btnHtml(`Buy from deck ${rewardText(starting().buy_card_cost)}`, 'buy_card', 'data-seti-from="deck"') : '');
      }
    }
    function renderEor() {
      const host = byId('Eor');
      if (!host || !view) return;
      const picks = pendingOptions('eor_card').filter((entry) => entry.card_data);
      const wrap = host.closest('[data-seti-eor]');
      if (!picks.length) {
        host.replaceChildren();
        if (wrap) wrap.hidden = true;
        return;
      }
      if (wrap) wrap.hidden = false;
      host.innerHTML = picks.map((entry) => cardHtml(entry.card_data, btnHtml('Take', 'choose', `data-seti-option="${entry.id}"`))).join('');
      describeCards(host, 'eor');
    }
    function renderResources() {
      const host = byId('Resources');
      if (!host || !view) return;
      const me = own();
      if (!me) { host.replaceChildren(); return; }
      const poolMax = starting().data_pool_max || 6;
      const items = [
        ['credits', me.credits], ['energy', me.energy], ['publicity', me.publicity],
        ['data', `${me.data_pool}/${poolMax}`], ['moves', me.moves], ['cards', me.hand_count]
      ];
      let html = items.map(([key, value]) => `<span class="seti-res" data-seti-res="${key}">${RES[key].icon} ${value}</span>`).join('');
      if ((turnOpts().exchange || []).length) html += btnHtml('⇄ Exchange', 'exchange');
      host.innerHTML = html;
      host.querySelectorAll('[data-seti-res]').forEach((node) => describe(node, `res:${node.dataset.setiRes}`, resourceExplain(node.dataset.setiRes), true));
      const exchange = host.querySelector('[data-seti-act="exchange"]');
      if (exchange) exchange.setAttribute('data-seti-explain', 'exchange');
      const info = byId('HandInfo');
      if (info) info.textContent = `${me.hand_count} cards · keep ${starting().pass_hand_limit || 4} on pass`;
    }
    function renderHand() {
      const host = byId('Hand');
      if (!host || !view) return;
      const turn = turnOpts();
      const picks = ['tuck', 'discard', 'exchange_pick', 'hand_for_signal'].map((kind) => pendingOptions(kind)).flat();
      const cards = view.hand || [];
      host.innerHTML = cards.length ? cards.map((card) => {
        const actions = [];
        const pick = picks.find((entry) => entry.uid === card.uid);
        if (pick) actions.push(btnHtml(pendingVerb(view.pending.kind), 'choose', `data-seti-option="${pick.id}"`));
        if ((turn.play_cards || []).includes(card.uid)) actions.push(btnHtml('Play', 'play_card', `data-seti-uid="${card.uid}"`));
        if ((turn.free_discards || []).includes(card.uid)) actions.push(btnHtml('Free', 'discard_card', `data-seti-uid="${card.uid}"`));
        return cardHtml(card, actions.join(''));
      }).join('') : `<p class="seti-muted">${esc(bi('Your hand is empty.', '你的手牌是空的。'))}</p>`;
      describeCards(host, 'hand');
    }

    function renderComputer() {
      const host = byId('Computer');
      if (!host || !view) return;
      const me = own();
      const cols = (me?.computer || []).map((col, index) => (
        '<div class="seti-comp-col">'
        + `<div class="seti-slot-cell${col.top ? ' seti-on' : ''}" data-seti-comp="${index}:top">${col.top ? '📊 ' : ''}${rewardHtml(col.top_reward)}</div>`
        + `<div class="seti-slot-cell${col.bottom ? ' seti-on' : ''}" data-seti-comp="${index}:bottom">${col.bottom ? '📊 ' : ''}${col.bottom_reward ? rewardHtml(col.bottom_reward) : '—'}</div>`
        + '</div>'
      )).join('');
      const actions = [];
      if (turnOpts().place_data) actions.push(btnHtml('📊 Place data', 'place_data'));
      if (turnOpts().analyze) actions.push(btnHtml(`🔬 Analyze ${rewardText(starting().analyze_cost)}`, 'analyze'));
      host.innerHTML = `<div class="seti-comp-grid">${cols}</div>` + (actions.length ? `<div class="seti-comp-actions">${actions.join('')}</div>` : '');
      host.querySelectorAll('[data-seti-comp]').forEach((node) => {
        const [index, which] = node.dataset.setiComp.split(':');
        const col = (me?.computer || [])[Number(index)];
        if (col) describe(node, `computer:${index}:${which}`, computerExplain(col, Number(index), which), true);
      });
      host.querySelectorAll('[data-seti-act]').forEach((node) => node.setAttribute('data-seti-explain', node.dataset.setiAct));
      const info = byId('DataInfo');
      if (info) info.textContent = `Data pool ${me?.data_pool ?? 0}/${starting().data_pool_max || 6}`;
    }
    function renderTechs() {
      const host = byId('Techs');
      if (!host || !view) return;
      const turn = turnOpts();
      const picks = pendingOptions('tech');
      host.innerHTML = (view.techs || []).map((tech) => {
        const owners = Object.keys(tech.taken || {}).map(markHtml).join('');
        const actions = [];
        if ((turn.research || []).includes(tech.id)) actions.push(btnHtml(`Research ${rewardText(starting().research_cost)}`, 'research', `data-seti-tech="${tech.id}"`));
        const pick = picks.find((entry) => entry.tech === tech.id);
        if (pick) actions.push(btnHtml('Take', 'choose', `data-seti-option="${pick.id}"`));
        return `<div class="seti-tech" data-seti-host="tech:${tech.id}">`
          + `<div class="seti-tech-head"><span>${esc(tr(tech.name))}</span><span class="seti-tech-type seti-type-${tech.type}">${tech.type}</span></div>`
          + `<div class="seti-tech-desc">${esc(tr(tech.desc))}</div>`
          + `<div class="seti-tech-meta"><span>${tech.tiles_left} left · ${rewardHtml(tech.next_bonus) || '—'}</span><span>${owners}</span></div>`
          + (actions.length ? `<div class="seti-planet-actions">${actions.join('')}</div>` : '')
          + '</div>';
      }).join('');
      host.querySelectorAll('[data-seti-host]').forEach((node) => {
        const tech = techById(node.dataset.setiHost.split(':')[1]);
        if (tech) describe(node, `tech:${tech.id}`, techExplain(tech), !node.querySelector('[data-seti-act]'));
      });
    }
    const optionBoard = (id) => Number(String(id).split(':')[1]);
    const traceVerb = (id) => (String(id).startsWith('research:') ? 'Mark research' : String(id).startsWith('overflow:') ? 'Mark overflow' : 'Mark discovery');
    function renderAliens() {
      const host = byId('Aliens');
      if (!host || !view) return;
      const picks = pendingOptions('trace');
      host.innerHTML = (view.aliens || []).map((alien) => {
        const discovery = ['signal', 'planet', 'data'].map((type) => {
          const owner = alien.discovery?.[type];
          const mark = owner === 'neutral' ? '<span class="seti-mark seti-neutral" data-seti-tip="tip_mark">🏛</span>' : (owner ? markHtml(owner) : '·');
          return `<span class="seti-trace">${TRACE[type].icon} ${mark}</span>`;
        }).join('');
        const research = (alien.research || []).map((space) => `<span class="seti-trace">${TRACE[space.trace]?.icon || ''} ${rewardHtml(space.reward)} ${space.owner ? markHtml(space.owner) : ''}</span>`).join('');
        const actions = picks.filter((entry) => optionBoard(entry.id) === alien.index)
          .map((entry) => btnHtml(traceVerb(entry.id), 'choose', `data-seti-option="${entry.id}"`));
        return `<div class="seti-alien${alien.revealed ? ' seti-revealed' : ''}" data-seti-host="alien:${alien.index}">`
          + `<div class="seti-tech-head"><span>${esc(tr(alien.name))}</span><span class="seti-cap-note">${esc(bi('Board', '板'))} ${alien.board}</span></div>`
          + `<div class="seti-tech-desc">${esc(tr(alien.blurb))}</div>`
          + (alien.revealed ? `<div class="seti-tech-desc">${esc(bi('Perk', '特性'))}: ${esc(tr(alien.perk))}</div>` : '')
          + `<div class="seti-trace-row">${discovery}</div>`
          + (research ? `<div class="seti-trace-row">${research}</div>` : '')
          + (actions.length ? `<div class="seti-planet-actions">${actions.join('')}</div>` : '')
          + '</div>';
      }).join('');
      host.querySelectorAll('[data-seti-host]').forEach((node) => {
        const alien = (view.aliens || [])[Number(node.dataset.setiHost.split(':')[1])];
        if (alien) describe(node, `alien:${alien.index}`, alienExplain(alien), !node.querySelector('[data-seti-act]'));
      });
    }
    function renderGold() {
      const host = byId('Gold');
      if (!host || !view) return;
      const picks = pendingOptions('gold_tile');
      host.innerHTML = (view.gold || []).map((tile) => {
        const pick = picks.find((entry) => entry.tile === tile.id);
        const marks = (tile.marks || []).map((mark) => `<span class="seti-trace">${markHtml(mark.owner)} ${mark.value}</span>`).join('');
        const next = tile.next_value != null ? `Next ${tile.next_value}` : 'Full';
        return `<div class="seti-gold-tile" data-seti-host="gold:${tile.id}">`
          + `<div class="seti-tech-head"><span>${esc(tr(tile.name))}</span><span class="seti-cap-note">${tile.values.join(' / ')}</span></div>`
          + `<div class="seti-tech-desc">${esc(tr(tile.desc))}</div>`
          + `<div class="seti-trace-row">${marks || `<span class="seti-muted">${next}</span>`}</div>`
          + (pick ? `<div class="seti-planet-actions">${btnHtml(`Mark (${pick.value})`, 'choose', `data-seti-option="${pick.id}"`)}</div>` : '')
          + '</div>';
      }).join('');
      host.querySelectorAll('[data-seti-host]').forEach((node) => {
        const tile = (view.gold || []).find((entry) => entry.id === node.dataset.setiHost.split(':')[1]);
        if (tile) describe(node, `gold:${tile.id}`, goldExplain(tile), !node.querySelector('[data-seti-act]'));
      });
    }
    function missionHtml(entry, canClaim) {
      const progress = entry.type === 'trigger' ? ` (${entry.marks}/${entry.times})` : '';
      return `<div class="seti-mission${entry.done ? ' seti-done' : ''}" data-seti-host="mission:${entry.uid}">`
        + `<span>${esc(tr(entry.name))}${progress}</span>`
        + `<span>${esc(tr(entry.text))}</span>`
        + (canClaim ? btnHtml('Claim', 'claim', `data-seti-uid="${entry.uid}"`) : '')
        + '</div>';
    }
    function renderPlayers() {
      const host = byId('Players');
      if (!host || !view) return;
      const turn = turnOpts();
      host.innerHTML = players().map((entry) => {
        const income = (entry.income || []).map((card) => `<span class="seti-chip">${esc(card.name ? tr(card.name) : card.type)} ${RES[card.type]?.icon || ''}</span>`).join(' ');
        const traces = Object.keys(TRACE).map((type) => `<span class="seti-chip">${TRACE[type].icon}${entry.traces?.[type] ?? 0}</span>`).join(' ');
        const techs = (entry.techs || []).map((item) => `<span class="seti-chip">${esc(tr(techById(item.id)?.name) || item.id)}</span>`).join(' ');
        const missions = (entry.missions || []).map((mission) => missionHtml(mission, entry.is_you && (turn.missions || []).includes(mission.uid))).join('');
        const endgame = (entry.endgame || []).map((card) => `<div class="seti-mission seti-done"><span>${esc(tr(card.name))}</span><span>${esc(tr(card.text))}</span></div>`).join('');
        return `<div class="seti-player${entry.active ? ' seti-active' : ''}${entry.is_you ? ' seti-you' : ''}" data-seti-host="player:${entry.player_id}">`
          + `<div class="seti-player-head"><span class="seti-player-name">${markHtml(entry.player_id)} ${esc(entry.name)}${entry.is_you ? ' (You)' : ''}${entry.is_bot ? ' 🤖' : ''}${entry.passed ? ' · ' + esc(bi('passed', '已 pass')) : ''}</span><span class="seti-player-score">🏆 ${entry.score}</span></div>`
          + `<div class="seti-player-stats">💰 ${entry.credits} ⚡ ${entry.energy} 📣 ${entry.publicity} 📊 ${entry.data_pool} 🛸 ${entry.moves} 🃏 ${entry.hand_count}</div>`
          + `<div class="seti-player-stats">${esc(bi('Orbiters', '轨道器'))} ${entry.orbiters} · ${esc(bi('Landers', '着陆器'))} ${entry.landers} · ${esc(bi('Sector wins', '扇区胜利'))} ${entry.sector_wins} · ${esc(bi('Figures left', '剩余棋子'))} ${entry.figures_left}</div>`
          + (income ? `<div class="seti-player-stats">${esc(bi('Income', '收入'))} ${income}</div>` : '')
          + `<div class="seti-player-stats">${esc(bi('Traces', '生命痕迹'))} ${traces}</div>`
          + (techs ? `<div class="seti-player-stats">${esc(bi('Techs', '科技'))} ${techs}</div>` : '')
          + missions + endgame
          + '</div>';
      }).join('');
      host.querySelectorAll('[data-seti-host]').forEach((node) => {
        const key = node.dataset.setiHost;
        if (key.startsWith('player:')) {
          const entry = player(key.slice(7));
          if (entry) describe(node, `player:${entry.player_id}`, playerExplain(entry), !node.querySelector('[data-seti-act]'));
        } else if (key.startsWith('mission:')) {
          const uid = Number(key.slice(8));
          const mission = (own()?.missions || []).find((entry) => entry.uid === uid);
          if (mission) describe(node, `mission:${uid}`, missionExplain(mission), !node.querySelector('[data-seti-act]'));
        }
      });
    }
    function renderLog() {
      const host = byId('Log');
      if (!host || !view) return;
      host.replaceChildren(...(view.log || []).slice().reverse().map((entry) => {
        const item = document.createElement('li');
        if (entry.player_id === view.you) item.className = 'seti-mine';
        item.textContent = `R${entry.round} · ${entry.player_id ? nameOf(entry.player_id) + ': ' : ''}${tr({ en: entry.en, zh: entry.zh })}`;
        return item;
      }));
    }

    function optionHost(option) {
      if (!option || option.skip) return null;
      if (option.uid != null) return `[data-seti-host='card:${option.uid}']`;
      if (option.sector != null) return `[data-seti-host='sector:${option.sector}']`;
      if (option.tech) return `[data-seti-host='tech:${option.tech}']`;
      if (option.tile) return `[data-seti-host='gold:${option.tile}']`;
      if (/^(discovery|research|overflow):/.test(String(option.id))) return `[data-seti-host='alien:${optionBoard(option.id)}']`;
      return null;
    }
    function focusPending() {
      const pending = view?.pending;
      if (!pending) return;
      const first = (pending.options || []).find((entry) => !entry.skip) || (pending.options || [])[0];
      const host = first ? optionHost(first) : null;
      if (host && panel.querySelector(host)) {
        panel.querySelector(host)?.scrollIntoView?.({ block: 'center' });
        return;
      }
      const fallback = {
        sector: '#setiSectors', row_card: '#setiRow', take_row: '#setiRow', tuck: '#setiHand', discard: '#setiHand',
        exchange_pick: '#setiHand', hand_for_signal: '#setiHand', eor_card: '#setiEor', tech: '#setiTechs',
        trace: '#setiAliens', gold_tile: '#setiGold'
      }[pending.kind];
      if (fallback) panel.querySelector(fallback)?.scrollIntoView?.({ block: 'center' });
    }
    function renderDock() {
      const dock = byId('Dock');
      if (!dock || !view) return;
      const pending = view.pending;
      const review = reviewing() && !view.game_over;
      if (!pending && !review) {
        dock.classList.add('hidden');
        dock.replaceChildren();
        return;
      }
      dock.classList.remove('hidden');
      dock.classList.add('seti-min');
      dock.replaceChildren();
      const head = document.createElement('div');
      head.className = 'seti-dock-head';
      if (review) {
        head.textContent = reviewProgressText();
        dock.appendChild(head);
        dock.appendChild(btn('View results', 'seti-btn', openReview));
      } else {
        const label = pending.label?.en || 'Choose';
        head.textContent = pending.mine ? `Your choice: ${label}` : `${nameOf(pending.player_id)}: ${label}`;
        dock.appendChild(head);
        if (pending.mine) {
          dock.appendChild(btn('Show me', 'seti-btn seti-primary', () => {
            activeTab = tabFor(pending.kind);
            render();
            focusPending();
          }));
        }
      }
      dock.setAttribute('data-seti-explain', 'dock');
    }

    function reviewTitle() {
      if (!view) return 'Results';
      if (view.game_over || view.stage === 'final_review') {
        const winners = view.winners || [];
        if (winners.length === 1) return `${nameOf(winners[0])} wins`;
        if (winners.length > 1) return `Shared win: ${winners.map(nameOf).join(', ')}`;
        return 'Final scoring';
      }
      return `Round ${view.round} results`;
    }
    function reviewProgressText() {
      if (!view) return 'Results';
      const total = players().length;
      const ready = (view.ready || []).length;
      if (view.stage === 'round_end') return `Round ${view.round} complete · ${ready}/${total} ready`;
      if (view.stage === 'final_review') return `Final scoring · ${ready}/${total} confirmed`;
      return 'Results';
    }
    function tableNode(head, rows, numeric = [], colKeys = []) {
      const table = document.createElement('table');
      table.className = 'seti-grid';
      table.innerHTML = `<thead><tr>${head.map((cell, index) => `<th${numeric.includes(index) ? ' class="seti-num"' : ''}>${esc(cell)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody>`;
      table.querySelectorAll('thead th').forEach((node, index) => {
        const entry = SETI_COLUMNS[colKeys[index]];
        if (entry) describe(node, `col:${colKeys[index]}`, entry, true);
      });
      return table;
    }
    function roundBody() {
      const fragment = document.createDocumentFragment();
      const summary = view.round_summary;
      const note = document.createElement('p');
      note.textContent = `Round ${view.round} is over. Income for the next round has been collected. The next round starts after every player presses Next Round.`;
      fragment.appendChild(note);
      const rows = players().map((entry) => {
        const income = summary?.income?.[entry.player_id] || {};
        const gains = Object.keys(income).filter((key) => income[key]).map((key) => `${income[key]}${RES[key]?.icon || ''}`).join(' ') || '—';
        return `<tr><th class="seti-player-cell"><span class="seti-nowrap">${markHtml(entry.player_id)} ${esc(entry.name)}</span></th><td>${gains}</td><td class="seti-num">${entry.score}</td></tr>`;
      });
      fragment.appendChild(tableNode(['Player', 'Income collected', 'Score'], rows, [2], ['player', 'income', 'score']));
      return fragment;
    }
    function finalBody() {
      const fragment = document.createDocumentFragment();
      const result = view.final_result;
      const winners = new Set(result?.winners || view.winners || []);
      const note = document.createElement('p');
      note.textContent = 'Final score = points scored during play + end-game cards + gold scoring tiles. Every source is listed below.';
      fragment.appendChild(note);
      const rows = (result?.rows || []).map((row) => {
        const items = (row.items || []).map((item) => `<div>${esc(tr({ en: item.en, zh: item.zh }))} <span class="seti-muted">${esc(item.detail || '')}</span> <strong>+${item.points}</strong></div>`).join('') || '—';
        return `<tr class="${winners.has(row.player_id) ? 'seti-win' : ''}"><th class="seti-player-cell"><span class="seti-nowrap">${markHtml(row.player_id)} ${esc(nameOf(row.player_id))}${winners.has(row.player_id) ? ' 🏆' : ''}</span></th>`
          + `<td class="seti-num">${row.play_points}</td><td>${items}</td><td class="seti-num">${row.total}</td></tr>`;
      });
      fragment.appendChild(tableNode(['Player', 'Play points', 'End-game cards and gold tiles', 'Total'], rows, [1, 3], ['player', 'play', 'endgame', 'total']));
      (result?.rows || []).forEach((row) => {
        const details = document.createElement('details');
        details.className = 'seti-history';
        const summary = document.createElement('summary');
        summary.textContent = `How ${nameOf(row.player_id)} scored during play (${row.play_points} points)`;
        const list = document.createElement('ol');
        list.innerHTML = (row.score_log || []).map((entry) => `<li>R${entry.round} · ${esc(tr({ en: entry.en, zh: entry.zh }))} <strong>+${entry.points}</strong></li>`).join('');
        details.append(summary, list);
        fragment.appendChild(details);
      });
      return fragment;
    }
    function renderReview() {
      const dialog = byId('Review');
      if (!dialog) return;
      if (!reviewing()) {
        if (dialog.open) dialog.close();
        return;
      }
      const previous = dialog.querySelector('.seti-review-body');
      const scroll = previous ? previous.scrollTop : 0;
      const head = document.createElement('div');
      head.className = 'seti-review-head';
      const title = document.createElement('h3');
      title.textContent = reviewTitle();
      head.append(title, btn('Close', 'seti-btn', () => dialog.close()));
      const body = document.createElement('div');
      body.className = 'seti-review-body';
      body.appendChild(view.stage === 'round_end' ? roundBody() : finalBody());
      const foot = document.createElement('div');
      foot.className = 'seti-review-foot';
      const progress = document.createElement('span');
      progress.className = 'seti-progress';
      progress.textContent = reviewProgressText();
      foot.appendChild(progress);
      if (can('continue')) {
        const next = btn('Next Round', 'seti-btn seti-primary', () => send({ type: 'continue' }));
        next.setAttribute('data-seti-explain', 'review_next');
        foot.appendChild(next);
      } else if (can('confirm_end')) {
        const confirm = btn('Confirm results', 'seti-btn seti-primary', () => send({ type: 'confirm_end' }));
        confirm.setAttribute('data-seti-explain', 'review_confirm');
        foot.appendChild(confirm);
      } else if (view.game_over) {
        const again = btn('Play Again', 'seti-btn seti-primary', playAgain);
        again.setAttribute('data-seti-explain', 'play_again');
        foot.appendChild(again);
      } else {
        const waiting = document.createElement('span');
        waiting.className = 'seti-progress';
        waiting.textContent = own() ? 'Waiting for the other players…' : 'Spectating';
        foot.appendChild(waiting);
      }
      dialog.replaceChildren(head, body, foot);
      body.scrollTop = scroll;
    }
    function openReview() {
      const dialog = byId('Review');
      if (!dialog || !reviewing()) return;
      renderReview();
      if (dialog.open) return;
      try {
        dialog.showModal();
      } catch (error) {
        dialog.setAttribute('open', 'open');
      }
    }
    function playAgain() {
      if (inFlight || !sock) return;
      inFlight = true;
      sock.emit('room:start', { config: {} });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; if (view) render(); }, 5000);
    }

    function hintExtras(l) {
      const me = own();
      if (!me) return '';
      const milestones = starting().gold_milestones || [25, 50, 70];
      const next = milestones.find((value) => me.score < value);
      const lines = [];
      lines.push(next != null
        ? (l === 'zh' ? `你现在 ${me.score} 分，下一块金色计分板在 ${next} 分。` : `You have ${me.score} points. The next gold tile unlocks at ${next}.`)
        : (l === 'zh' ? `你已经达到全部分数里程碑（${me.score} 分）。` : `You have passed every score milestone (${me.score} points).`));
      lines.push(l === 'zh' ? `手牌 ${me.hand_count} 张，pass 时最多留 ${starting().pass_hand_limit || 4} 张。` : `You hold ${me.hand_count} cards and keep at most ${starting().pass_hand_limit || 4} when you pass.`);
      lines.push(l === 'zh' ? `数据池 ${me.data_pool} 个，探测器 ${me.figures_left} 个未用。` : `Data pool: ${me.data_pool}. Figures left: ${me.figures_left}.`);
      return `<ul class="seti-hint-list">${lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`;
    }
    function renderHint(hintLang) {
      const l = hintLang === 'en' ? 'en' : 'zh';
      if (!view) return `<p>${l === 'zh' ? '还没有对局状态。' : 'No game state yet.'}</p>`;
      const hint = view.hint;
      if (!hint) return `<p>${l === 'zh' ? '现在没有提示。' : 'No hint right now.'}</p>`;
      const words = {
        high: { zh: '优先做', en: 'Do this first' },
        medium: { zh: '可以做', en: 'Worth doing' },
        low: { zh: '可以先等', en: 'You can wait' }
      };
      const priority = (words[hint.priority] || words.medium)[l];
      const text = hint[l] || hint.en || hint.zh || '';
      const jump = hint.action
        ? `<p><button type="button" class="seti-btn seti-primary" data-seti-hint="${esc(JSON.stringify(hint.action))}">${l === 'zh' ? '带我去做' : 'Show me'}</button></p>`
        : '';
      return `<p class="seti-hint-priority">${esc(priority)}</p><p class="seti-hint-text">${esc(text)}</p>${jump}${hintExtras(l)}`;
    }
    const hintWidget = typeof window.obgCreateHint === 'function' ? window.obgCreateHint({
      gameId: 'seti',
      button: byId('HintBtn'),
      className: 'seti-hint-dialog',
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      onClick: (event, dialog) => {
        const node = event.target.closest?.('[data-seti-hint]');
        if (!node) return;
        dialog.close();
        try {
          focusAction(JSON.parse(node.dataset.setiHint));
        } catch (error) {
          /* a stale hint simply does nothing */
        }
      },
      render: (hintLang) => renderHint(hintLang)
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function chooseOption(option) {
      if (!option) return;
      if (option.skip) { send({ type: 'choose', option: option.id }); return; }
      const host = optionHost(option);
      if (!host) return;
      if (view.pending) activeTab = tabFor(view.pending.kind);
      confirmMask(host, tr({ en: option.en, zh: option.zh }), tr(SETI_EXPLAIN.mask), { type: 'choose', option: option.id }, 'Confirm');
    }
    const TAB_OF = {
      launch: 'board', buy_move: 'board', move: 'board', orbit: 'board', land: 'board', scan: 'board',
      play_card: 'cards', discard_card: 'cards', buy_card: 'cards', exchange: 'cards',
      analyze: 'lab', place_data: 'lab', research: 'lab', claim: 'players'
    };
    function handleAct(kind, data = {}) {
      if (!view) return;
      const planetId = data.setiPlanet;
      const moonId = data.setiMoon;
      if (kind === 'tab') {
        activeTab = data.setiTabId || activeTab;
        render();
        return;
      }
      if (kind === 'launch') {
        confirmMask('#setiProbes',
          bi('Launch a probe from Earth?', '从地球发射探测器？'),
          bi(`Main action. Costs ${rewardSay(starting().launch_cost)}. The probe starts on Earth space.`, `主行动。花费 ${rewardSay(starting().launch_cost)}。探测器从地球格出发。`),
          { type: 'launch' }, 'Launch');
        return;
      }
      if (kind === 'buy_move') {
        confirmMask('#setiProbes',
          bi('Buy 1 movement point?', '买 1 点移动力？'),
          bi('Free action. Pay 1 Energy(⚡) for 1 Movement(🛸).', '自由行动。花 1 能量(⚡)换 1 点移动力(🛸)。'),
          { type: 'buy_move' }, 'Buy');
        return;
      }
      if (kind === 'move') {
        const ring = Number(data.setiRing);
        const sector = Number(data.setiSector);
        const moves = (turnOpts().moves || []).filter((entry) => entry.ring === ring && entry.sector === sector);
        if (!moves.length) return;
        const actions = moves.map((entry, index) => ({
          label: `${bi('Move probe', '移动探测器')} ${index + 1} (${entry.cost}🛸)`,
          className: 'seti-primary',
          onClick: () => send({ type: 'move_probe', probe: entry.probe, ring: entry.ring, sector: entry.sector })
        }));
        actions.push({ label: 'Cancel', onClick: closeMask, key: 'mask_cancel' });
        openMask('#setiBoard', {
          title: bi(`Move to disc ${RING_LABEL[ring]}, sector ${sector + 1}?`, `移动到第 ${RING_LABEL[ring]} 盘第 ${sector + 1} 格？`),
          body: bi('Free action. Movement(🛸) is spent per step, 2 when leaving an asteroid.', '自由行动。每格花 1 点移动力(🛸)，离开小行星格花 2 点。'),
          actions
        });
        return;
      }
      if (kind === 'orbit') {
        const planet = planetById(planetId);
        if (!planet) return;
        confirmMask(`[data-seti-host='planet:${planetId}']`,
          bi(`Enter orbit at ${tr(planet.name)}?`, `进入${tr(planet.name)}轨道？`),
          bi(`Main action. Costs ${rewardSay(starting().orbit_cost)}. Reward: ${rewardSay(planet.orbit)}.${planet.first_orbit == null ? ' First orbiter scores 3 extra points.' : ''}`,
            `主行动。花费 ${rewardSay(starting().orbit_cost)}。奖励：${rewardSay(planet.orbit)}。${planet.first_orbit == null ? '首个轨道器多得 3 分。' : ''}`),
          { type: 'orbit', planet: planetId }, 'Orbit');
        return;
      }
      if (kind === 'land') {
        const planet = planetById(planetId);
        const target = (turnOpts().land || []).find((entry) => entry.planet === planetId && (entry.moon || null) === (moonId || null));
        if (!planet || !target) return;
        if (!target.ok) { flash(bi('Not enough Energy(⚡) to land there.', '能量(⚡)不够，无法在那里着陆。')); return; }
        const moon = moonId ? (planet.moon_defs || []).find((entry) => entry.id === moonId) : null;
        const where = moon ? tr(moon.name) : tr(planet.name);
        const reward = moon ? moon.reward : planet.land;
        const action = moonId ? { type: 'land', planet: planetId, moon: moonId } : { type: 'land', planet: planetId };
        confirmMask(`[data-seti-host='planet:${planetId}']`,
          bi(`Land on ${where}?`, `在${where}着陆？`),
          bi(`Main action. Costs ${target.cost} Energy(⚡). Reward: ${rewardSay(reward)}.`, `主行动。花费 ${target.cost} 能量(⚡)。奖励：${rewardSay(reward)}。`),
          action, 'Land');
        return;
      }
      if (kind === 'scan') {
        if (!turnOpts().scan) { flash(bi('Scan is not available right now.', '现在不能扫描。')); return; }
        confirmMask('#setiSectors',
          bi('Scan nearby stars?', '扫描邻近恒星？'),
          bi(`Main action. Costs ${rewardSay(starting().scan_cost)}. Mark 1 signal in Earth sector, then discard 1 row card to mark 1 more signal in one of its sectors.`,
            `主行动。花费 ${rewardSay(starting().scan_cost)}。先在地球所在扇区标 1 个信号，再弃 1 张牌列的牌，在它的扇区再标 1 个。`),
          { type: 'scan' }, 'Scan');
        return;
      }
      if (kind === 'analyze') {
        confirmMask('#setiComputer',
          bi('Analyze your computer data?', '分析计算机中的数据？'),
          bi(`Main action. Costs ${rewardSay(starting().analyze_cost)}. Empty the computer and mark 1 data life trace.`,
            `主行动。花费 ${rewardSay(starting().analyze_cost)}。清空计算机并标 1 个数据生命痕迹。`),
          { type: 'analyze' }, 'Analyze');
        return;
      }
      if (kind === 'place_data') {
        confirmMask('#setiComputer',
          bi('Place 1 data on the computer?', '把 1 个数据放进计算机？'),
          bi('Free action. Move 1 Data(📊) from your pool onto the first free slot and take its reward.', '自由行动。把 1 个数据(📊)从数据池放进最靠前的空格并拿该格奖励。'),
          { type: 'place_data' }, 'Place');
        return;
      }
      if (kind === 'research') {
        const tech = techById(data.setiTech);
        if (!tech) return;
        confirmMask(`[data-seti-host='tech:${tech.id}']`,
          bi(`Research ${tr(tech.name)}?`, `研究${tr(tech.name)}？`),
          bi(`Main action. Costs ${rewardSay(starting().research_cost)} and rotates the solar system first. ${tr(tech.desc)}`,
            `主行动。花费 ${rewardSay(starting().research_cost)}，先旋转太阳系。${tr(tech.desc)}`),
          { type: 'research', tech: tech.id }, 'Research');
        return;
      }
      if (kind === 'play_card') {
        const card = findCard(data.setiUid);
        if (!card) return;
        const text = card.text?.[lang()] || card.text?.en || {};
        confirmMask(`[data-seti-host='card:${card.uid}']`,
          bi(`Play ${tr(card.name)}?`, `打出${tr(card.name)}？`),
          [text.cost, text.effect].filter(Boolean).join(' · '),
          { type: 'play_card', uid: card.uid }, 'Play');
        return;
      }
      if (kind === 'discard_card') {
        const card = findCard(data.setiUid);
        if (!card) return;
        const text = card.text?.[lang()] || card.text?.en || {};
        confirmMask(`[data-seti-host='card:${card.uid}']`,
          bi(`Use the free action of ${tr(card.name)}?`, `使用${tr(card.name)}的自由行动？`),
          text.free || '',
          { type: 'discard_card', uid: card.uid }, 'Discard');
        return;
      }
      if (kind === 'buy_card') {
        const cost = rewardSay(starting().buy_card_cost);
        if (data.setiFrom === 'deck') {
          confirmMask('#setiRow',
            bi('Buy the top card of the deck?', '买牌库顶的牌？'),
            bi(`Free action. Costs ${cost}.`, `自由行动。花费 ${cost}。`),
            { type: 'buy_card', from: 'deck' }, 'Buy');
          return;
        }
        const card = findCard(data.setiUid);
        if (!card) return;
        confirmMask(`[data-seti-host='card:${card.uid}']`,
          bi(`Buy ${tr(card.name)}?`, `买下${tr(card.name)}？`),
          bi(`Free action. Costs ${cost}.`, `自由行动。花费 ${cost}。`),
          { type: 'buy_card', from: 'row', uid: card.uid }, 'Buy');
        return;
      }
      if (kind === 'exchange') {
        const actions = (turnOpts().exchange || []).map((entry) => ({
          label: `2${RES[entry.give]?.icon || ''} → 1${RES[entry.get]?.icon || ''}`,
          className: 'seti-primary',
          onClick: () => send({ type: 'exchange', give: entry.give, get: entry.get })
        }));
        if (!actions.length) return;
        actions.push({ label: 'Cancel', onClick: closeMask, key: 'mask_cancel' });
        openMask('#setiResources', {
          title: bi('Exchange 2 for 1', '2 换 1 兑换'),
          body: bi('Free action. Give 2 of one resource and gain 1 of another. Cards count as a resource.', '自由行动。交出 2 点一种资源，换 1 点另一种。手牌也算一种资源。'),
          actions
        });
        return;
      }
      if (kind === 'claim') {
        const uid = Number(data.setiUid);
        const mission = (own()?.missions || []).find((entry) => entry.uid === uid);
        if (!mission) return;
        confirmMask(`[data-seti-host='mission:${uid}']`,
          bi(`Claim ${tr(mission.name)}?`, `领取${tr(mission.name)}的奖励？`),
          tr(mission.text),
          { type: 'complete_mission', uid }, 'Claim');
        return;
      }
      if (kind === 'choose') {
        chooseOption((view.pending?.options || []).find((entry) => entry.id === data.setiOption));
        return;
      }
      if (kind === 'skip') {
        send({ type: 'choose', option: data.setiOption });
      }
    }
    function focusAction(action) {
      if (!view || !action) return;
      if (['pass', 'end_turn', 'continue', 'confirm_end'].includes(action.type)) { send(action); return; }
      if (action.type === 'choose') {
        chooseOption((view.pending?.options || []).find((entry) => entry.id === action.option));
        return;
      }
      const kind = action.type === 'move_probe' ? 'move' : action.type;
      activeTab = TAB_OF[kind] || activeTab;
      handleAct(kind, {
        setiPlanet: action.planet, setiMoon: action.moon, setiRing: action.ring, setiSector: action.sector,
        setiTech: action.tech, setiUid: action.uid, setiGive: action.give, setiGet: action.get, setiFrom: action.from
      });
    }

    function render() {
      if (!view) return;
      byId('Lobby')?.classList.add('hidden');
      byId('Table')?.classList.remove('hidden');
      renderStatus();
      renderTabs();
      renderBoard();
      renderProbes();
      renderSectors();
      renderPlanets();
      renderRow();
      renderEor();
      renderResources();
      renderHand();
      renderComputer();
      renderTechs();
      renderAliens();
      renderGold();
      renderPlayers();
      renderLog();
      renderDock();
      describeActions(panel);
      panel.querySelectorAll('[data-seti-tip]').forEach((node) => {
        if (!node.hasAttribute('data-seti-explain') && SETI_EXPLAIN[node.dataset.setiTip]) node.setAttribute('data-seti-explain', node.dataset.setiTip);
      });
      applyMask();
      renderReview();
      const needs = Boolean((view.legal_actions || []).length) && !view.game_over;
      document.body.classList.toggle('seti-needs-action', needs);
      hintWidget.refresh();
      explain.refresh?.();
    }
    function renderState(data) {
      if (data?.game_type !== 'seti' || !data.view) return;
      if (typeof currentRoomState !== 'undefined' && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const incoming = data.view;
      const roomChanged = activeRoom !== data.room_id;
      const viewerChanged = Boolean(view && view.you !== incoming.you);
      const changed = roomChanged || viewerChanged || view?.revision !== incoming.revision;
      const stageChanged = roomChanged || viewerChanged || lastStage !== incoming.stage;
      const pendingKey = incoming.pending ? `${incoming.pending.kind}:${incoming.pending.player_id}` : null;
      const pendingChanged = pendingKey !== lastPendingKey;
      const reviewChanged = incoming.review_revision != null && incoming.review_revision !== lastReviewRevision;
      if (roomChanged || viewerChanged) hintWidget.close();
      if (roomChanged) dismissedReview = null;
      activeRoom = data.room_id;
      view = incoming;
      inFlight = false;
      flashText = null;
      lastStage = incoming.stage;
      lastPendingKey = pendingKey;
      lastReviewRevision = incoming.review_revision;
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      if (changed) mask = null;
      if (pendingChanged && incoming.pending?.mine) activeTab = tabFor(incoming.pending.kind);
      render();
      if ((stageChanged || reviewChanged) && reviewing() && dismissedReview !== incoming.review_revision) openReview();
    }
    function reset() {
      hintWidget.close();
      help.close();
      explain.exit();
      const dialog = byId('Review');
      if (dialog?.open) dialog.close();
      view = null;
      activeRoom = null;
      inFlight = false;
      flashText = null;
      mask = null;
      lastStage = null;
      lastPendingKey = null;
      lastReviewRevision = null;
      dismissedReview = null;
      activeTab = 'board';
      clearTimeout(requestTimer);
      clearTimeout(flashTimer);
      hideTooltip();
      document.body.classList.remove('seti-needs-action');
      byId('Table')?.classList.add('hidden');
      byId('Lobby')?.classList.remove('hidden');
      byId('Dock')?.classList.add('hidden');
      ['Board', 'Probes', 'Sectors', 'Planets', 'Row', 'Eor', 'Resources', 'Hand', 'Computer', 'Techs', 'Aliens', 'Gold', 'Players', 'Log', 'TurnActions']
        .forEach((suffix) => byId(suffix)?.replaceChildren());
    }
    function syncRoom(room) {
      if (!room || room.game_type !== 'seti' || room.status === 'lobby' || (activeRoom && activeRoom !== room.room_id)) reset();
    }

    byId('HintBtn')?.addEventListener('click', () => hintWidget.open());
    byId('HelpBtn')?.addEventListener('click', () => { hintWidget.close(); explain.exit(); hideTooltip(); help.open(); });
    byId('ExplainBtn')?.addEventListener('click', () => { hintWidget.close(); hideTooltip(); explain.toggle(); });
    const reviewDialog = byId('Review');
    reviewDialog?.addEventListener('click', (event) => { if (event.target === reviewDialog) reviewDialog.close(); });
    reviewDialog?.addEventListener('close', () => { dismissedReview = view?.review_revision ?? null; });

    panel.addEventListener('click', (event) => {
      if (event.target.closest?.('dialog')) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const node = event.target.closest?.('[data-seti-act]');
      if (node && panel.contains(node)) {
        handleAct(node.dataset.setiAct, node.dataset);
        return;
      }
      if (mask && !event.target.closest?.('.seti-mask')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeMask();
      }
    }, true);
    panel.addEventListener('pointerdown', (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === 'touch' };
      suppressClick = false;
    });
    document.addEventListener('pointermove', (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener('pointerup', (event) => {
      if (gesture?.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved) {
        const node = event.target.closest?.('[data-seti-tip]');
        if (node && panel.contains(node) && !node.closest('button, [data-seti-act]')) showTooltip(node);
      }
      gesture = null;
    }, true);
    document.addEventListener('pointercancel', () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    panel.addEventListener('pointerover', (event) => {
      if (event.pointerType === 'touch') return;
      const node = event.target.closest?.('[data-seti-tip]');
      if (node && panel.contains(node)) showTooltip(node);
    });
    panel.addEventListener('focusin', (event) => {
      const node = event.target.closest?.('[data-seti-tip]');
      if (node && panel.contains(node)) showTooltip(node);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      hideTooltip();
      if (hintWidget.isOpen() || help.isOpen?.() || byId('Review')?.open) return;
      if (mask) closeMask();
    });
    window.addEventListener('scroll', hideTooltip, true);
    document.addEventListener('obg:help-lang', () => { if (view) render(); });

    if (sock) {
      sock.on('room:state', syncRoom);
      sock.on('system:error', () => {
        if (!inFlight) return;
        inFlight = false;
        clearTimeout(requestTimer);
        if (view) render();
      });
    }
    window.renderSetiGameState = renderState;
    window.showSetiHeaderActions = (show) => {
      const header = byId('HeaderActions');
      if (header) header.style.display = show ? 'flex' : 'none';
      if (!show) reset();
    };
    window.setiDebug = {
      openReview,
      closeReview: () => byId('Review')?.close(),
      snapshot: () => ({
        revision: view?.revision ?? 0,
        stage: view?.stage ?? null,
        round: view?.round ?? 0,
        activePlayer: view?.active_player ?? null,
        you: view?.you ?? null,
        legal: view?.legal_actions || [],
        pending: view?.pending ? { kind: view.pending.kind, mine: view.pending.mine } : null,
        mask: mask ? { selector: mask.selector } : null,
        inFlight,
        gameOver: Boolean(view?.game_over),
        winners: view?.winners || [],
        ready: view?.ready || [],
        reviewOpen: Boolean(byId('Review')?.open),
        tab: activeTab,
        players: players().map((entry) => ({ id: entry.player_id, name: entry.name, score: entry.score, isBot: entry.is_bot }))
      })
    };
    if (typeof currentRoomState !== 'undefined') syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== 'undefined' && typeof currentRoomState !== 'undefined'
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== 'lobby') {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
