/* Moon Adventure (月面探险) — game script.
 * Depends on shared.js (sendAction) and shared_help.js (Help / Hint / Explain).
 * Every browser global exposed here carries the moonAdventure / MoonAdventure prefix.
 */
(function () {
  "use strict";

  const GAME_ID = "moon_adventure";
  const PREFIX = "moonAdventure";
  const EXPLAIN_ATTR = "data-ma-explain";

  const ROLE_NAMES = {
    veteran: ["老兵", "Veteran"], carrier: ["大力士", "Carrier"], mechanic: ["机械师", "Mechanic"],
    engineer: ["工程师", "Engineer"], inventor: ["发明家", "Inventor"], mood_maker: ["气氛担当", "Mood Maker"],
    athlete: ["运动员", "Athlete"], flight_surgeon: ["航天医生", "Flight Surgeon"],
    inspector: ["检查员", "Inspector"], rookie: ["新人", "Rookie"], tourist: ["游客", "Tourist"],
  };

  const ROLE_HELP = [
    ["engineer", "回合开始时把机器人移动 0-2 格。队员移动会跳过机器人，压在它下面的补给品不能收集。", "At the start of your turn move the robot 0-2 spaces. Crew jump over it and cannot gather the chip under it."],
    ["carrier", "容器有 6 个，其他人是 5 个。", "You have 6 containers instead of 5."],
    ["mood_maker", "掷骰后如果所有骰子点数相同，本回合额外获得 3 AP。", "If all dice show the same number, gain 3 extra AP this turn."],
    ["mechanic", "每回合一次，启动 OGS 只花 1 AP。", "Once per turn, activate an OGS for 1 AP instead of 3."],
    ["inspector", "每回合一次，花 1 AP 私下查看自己的一个补给品是否完好。", "Once per turn, pay 1 AP to check one of your own supply chips in private."],
    ["inventor", "每回合一次，修建捷径只花 1 AP。你也可以停在捷径格上。", "Once per turn, develop a route for 1 AP instead of 2. You may also land on a route chip."],
    ["veteran", "收集补给品只花 2 AP。", "Gathering supplies costs you 2 AP instead of 3."],
    ["flight_surgeon", "每回合一次，与相邻队员共享容器不花 AP。", "Once per turn, share containers with an adjacent crew member for 0 AP."],
    ["athlete", "回合开始时如果你站在完好的 OGS 上，获得 2 AP。", "At the start of your turn, if you stand on a working OGS, gain 2 AP."],
    ["rookie", "每回合一次，可以重掷全部骰子。", "Once per turn, reroll all of your dice."],
    ["tourist", "没有特殊能力。多名玩家可以同时选择。", "No ability. Several players may choose this role."],
  ];

  const ACTION_INFO = {
    move: { icon: "🚶", zh: "移动到这里", en: "Move here", cost: "move" },
    gather: { icon: "📦", zh: "收集这格补给品", en: "Gather this supply", cost: "gather" },
    activate_ogs: { icon: "⚙️", zh: "在这格前启动 OGS", en: "Activate an OGS before this chip", cost: "activate_ogs" },
    develop_route: { icon: "🟨", zh: "在这格上修建捷径", en: "Build a route on this chip", cost: "develop_route" },
    abandon: { icon: "↩️", zh: "把补给品丢在这格前", en: "Abandon a supply before this chip", cost: "abandon" },
  };

  const EXPLANATIONS = {
    status: {
      zh: "状态栏。这里显示当前轮次、轮到谁、任务需要的完好补给品数量，以及 OGS(⚙️)、捷径(🟨)、氧气牌堆和磁暴(⚡)风险。数字越紧，越要早点回头。",
      en: "Status bar. Shows the round, whose turn it is, how many intact supplies the mission needs, and the OGS (⚙️), route (🟨), oxygen deck and magnetic storm (⚡) risk counts.",
    },
    roles: {
      zh: "角色选择。每位队员在开局选一张角色卡，游客可以多人同选。点一张卡即选定，选完后任务开始。",
      en: "Role draft. Each crew member picks one role card before the mission starts. Tourist may be chosen by several players. Tap a card to take it.",
    },
    role_card: {
      zh: "角色卡。卡名是角色，下面是它的能力说明。灰色表示已被别人选走，金色边框表示你已选。",
      en: "Role card. The name is the role and the text is its ability. Greyed cards are already taken and a gold border marks your pick.",
    },
    board: {
      zh: "月面轨道。从基地(🚀)到月球车(🚙)排成一列。三角是区域 3，正方是区域 4，五边是区域 5。补给品(📦)背面朝上，只看得到区域号，区域越远完好率越高。点任意格子会弹出对它能做的操作。",
      en: "Lunar track. A line from the base (🚀) to the rover (🚙). Triangles are area 3, squares area 4, pentagons area 5. Supply chips (📦) stay face down showing only the area number. Farther areas hold more intact supplies. Tap a chip to see what you can do with it.",
    },
    node_base: {
      zh: "基地(🚀)。所有人从这里出发，回到这里就算安全返回。返回后不再消耗氧气，也不能再共享容器。",
      en: "Base (🚀). Everyone starts here and is safe once back. Returned crew no longer spend oxygen and cannot share containers.",
    },
    node_supply: {
      zh: "补给品(📦)。角上的数字是区域号 3、4、5。完好或损坏在任务结束前是隐藏的。相邻时花 3 AP 收集进容器，原位换成已收集标记。",
      en: "Supply chip (📦). The number is its area 3, 4 or 5. Whether it is intact or broken stays hidden until the end. From next to it you can gather it for 3 AP, leaving a collected chip in its place.",
    },
    node_moon: {
      zh: "已收集标记。补给品被拿走后在原位放下的空标记，不能再收集。",
      en: "Collected chip. Left behind where a supply was gathered. Nothing more can be taken from it.",
    },
    node_ogs: {
      zh: "OGS(⚙️) 氧气发生器。启动后在轨道上多出一格。回合结束时站在完好的 OGS 上可以补氧，直到容器装满或抽到磁暴(⚡)。",
      en: "OGS (⚙️) oxygen generator. Activating one inserts a new chip on the track. End your turn on a working OGS to replenish oxygen until your containers fill or a magnetic storm (⚡) appears.",
    },
    node_ogs_broken: {
      zh: "损坏的 OGS(⚡)。被磁暴击中后翻面，再也不能补氧，但仍是一格可以站立的位置。",
      en: "Broken OGS (⚡). A magnetic storm flipped it. It can no longer replenish oxygen but still works as a chip to stand on.",
    },
    node_rover: {
      zh: "月球车(🚙)。走到这里会立刻结束回合并上车。之后每 1 AP 可以移动 1 到 2 格，且不能再收集补给品、建捷径或启动 OGS。只能有一人乘坐。",
      en: "Rover (🚙). Reaching it ends your turn and puts you on board. Afterwards each AP moves 1 or 2 spaces, and you can no longer gather supplies, build routes or activate an OGS. Only one rider fits.",
    },
    node_empty: {
      zh: "空位。月球车离开后留下的轨道末端，只是一格普通落脚点。",
      en: "Empty chip. The end of the track left behind by the rover. It is just a place to stand.",
    },
    action_move: {
      zh: "移动。1 AP 走到相邻格，遇到其他队员、捷径(🟨)或机器人(🤖)会自动跳过。",
      en: "Move. 1 AP to the next chip. Other crew, routes (🟨) and the robot (🤖) are jumped over.",
    },
    action_gather: {
      zh: "收集补给品。通常 3 AP。把相邻的补给品(📦)背面朝上放进一个空容器，原位换成已收集标记。",
      en: "Gather supply. Usually 3 AP. Takes the adjacent supply chip (📦) face down into an empty container and leaves a collected chip in its place.",
    },
    action_ogs: {
      zh: "启动 OGS(⚙️)。通常 3 AP。在你和相邻格之间插入一台 OGS，轨道会变长一格，全队都可以来补氧。",
      en: "Activate OGS (⚙️). Usually 3 AP. Inserts an OGS between you and the adjacent chip. The track gets one chip longer and the whole crew can use it.",
    },
    action_route: {
      zh: "修建捷径(🟨)。通常 2 AP。在相邻格上放路标，之后所有队员移动时会跳过这一格，但这格上的补给品再也不能收集。",
      en: "Develop a route (🟨). Usually 2 AP. Marks the adjacent chip so everyone jumps over it, but its supply can never be gathered again.",
    },
    action_abandon: {
      zh: "丢弃补给品。1 AP。把自己容器里的一个补给品插回你和相邻格之间，腾出容器位置。",
      en: "Abandon a supply. 1 AP. Puts one of your supply chips back on the track between you and the adjacent chip, freeing a container.",
    },
    action_share: {
      zh: "共享容器。通常 1 AP。与相邻队员交换任意数量的氧气卡(💨)和补给品(📦)，接收方必须有空位。",
      en: "Share containers. Usually 1 AP. Exchange any number of oxygen cards (💨) and supply chips (📦) with an adjacent crew member who has room.",
    },
    action_inspect: {
      zh: "检查。每回合一次，1 AP。只有检查员能看自己的一个补给品是完好(✅)还是损坏(❌)，结果只有你自己看到。",
      en: "Inspect. Once per turn, 1 AP. Only the Inspector may check whether one of their own supplies is intact (✅) or broken (❌). Only you see the answer.",
    },
    action_consume: {
      zh: "消耗氧气卡(💨)。选一张 2xO2 掷 2 颗骰子，3xO2 掷 3 颗骰子，骰子只有 1、2、3 点，点数之和就是本回合的行动点。",
      en: "Consume an oxygen card (💨). A 2xO2 card rolls 2 dice and a 3xO2 card rolls 3 dice. The dice show 1, 2 or 3 and their sum is your action points.",
    },
    action_reroll: {
      zh: "重掷。新人每回合一次，可以重掷全部骰子并重新计算行动点。",
      en: "Reroll. Once per turn the Rookie may reroll all dice and recount action points.",
    },
    action_robot: {
      zh: "移动机器人(🤖)。工程师在回合开始时可以让机器人走 0 到 2 格。机器人占着的格子会被跳过，下面的补给品也不能收集。",
      en: "Move the robot (🤖). At the start of the turn the Engineer may move it 0 to 2 spaces. Crew jump over the robot and cannot gather a supply under it.",
    },
    action_end_turn: {
      zh: "结束回合。没花完的行动点不会保留。如果站在完好的 OGS(⚙️)上，会先进入补氧步骤。",
      en: "End turn. Unused action points are lost. If you stand on a working OGS (⚙️) you first get the replenish step.",
    },
    action_draw: {
      zh: "补氧。从氧气牌堆抽一张卡放进空容器。抽到磁暴(⚡)时脚下的 OGS(⚙️)立刻损坏，补氧结束。",
      en: "Draw oxygen. Take the top card into an empty container. A magnetic storm (⚡) breaks the OGS (⚙️) you stand on and ends the refill.",
    },
    action_stop: {
      zh: "停止补氧。保留现有氧气卡，把位置让给后面的队员，然后结束回合。",
      en: "Stop replenishing. Keep the oxygen cards you have, leave the generator for the others and end the turn.",
    },
    action_next_round: {
      zh: "下一轮。看完本轮小结后点击，所有队员都点了才继续。",
      en: "Next round. Click after reading the round summary. Play continues once everyone has clicked.",
    },
    action_confirm: {
      zh: "确认结果。确认你已看完结算表，所有队员确认后才会出现「再来一局」。",
      en: "Confirm results. Confirms you have read the final table. Play Again appears once every crew member has confirmed.",
    },
    action_play_again: {
      zh: "再来一局。用同样的队员和设置重新开始一轮任务。",
      en: "Play again. Start a fresh mission with the same crew and settings.",
    },
    crew: {
      zh: "你的回合区。上方是骰子、行动点和当前阶段按钮，下方是你的容器。",
      en: "Your turn area. Dice, action points and the buttons for the current step on top, your containers below.",
    },
    turn: {
      zh: "回合操作条。显示骰子(1 到 3 点)、剩余 AP 和当前阶段能点的按钮。",
      en: "Turn bar. Shows the dice (1 to 3 pips), AP left and the buttons available in the current step.",
    },
    containers: {
      zh: "容器。每格放一张氧气卡(💨)或一个补给品(📦)，共 5 格，大力士 6 格。氧气卡是公开的，补给品背面朝上。",
      en: "Containers. Each slot holds one oxygen card (💨) or one supply chip (📦). You have 5 slots, the Carrier has 6. Oxygen cards are public, supplies stay face down.",
    },
    container_oxygen: {
      zh: "氧气卡(💨)。2xO2 掷 2 颗骰子，3xO2 掷 3 颗骰子。氧气阶段点它来消耗并掷骰。",
      en: "Oxygen card (💨). 2xO2 rolls 2 dice, 3xO2 rolls 3 dice. Tap it in the oxygen step to consume it and roll.",
    },
    container_supply: {
      zh: "你带回的补给品(📦)。数字是区域号，完好或损坏默认隐藏。行动阶段点它可以丢弃，或让检查员查看。",
      en: "A supply chip (📦) you carry. The number is its area. Intact or broken is hidden by default. Tap it during actions to abandon it, or to inspect it as the Inspector.",
    },
    container_empty: {
      zh: "空容器。可以放一张氧气卡或一个补给品。",
      en: "Empty container. It can hold one oxygen card or one supply chip.",
    },
    roster: {
      zh: "队员列表。显示每位队员的位置、角色和容器占用。相邻且可共享时，旁边会出现「共享」按钮。",
      en: "Crew list. Shows each crew member's position, role and container use. A Share button appears when they are adjacent and a trade is legal.",
    },
    round_end: {
      zh: "轮次小结。列出这一轮每个人做了什么。所有队员点「下一轮」后任务继续。",
      en: "Round summary. Lists what everyone did this round. The mission continues once all crew click Next round.",
    },
    end_panel: {
      zh: "任务结算。逐人列出带回的补给品、完好(✅)与损坏(❌)数量，并与目标比较。所有人确认后才能再来一局。",
      en: "Mission result. Lists every crew member's supplies with intact (✅) and broken (❌) counts against the target. Everyone must confirm before playing again.",
    },
    log: {
      zh: "任务日志。可折叠滚动，记录每一步公开行动，方便回看谁做了什么。",
      en: "Mission log. Collapsible and scrollable. Records every public action so you can check who did what.",
    },
    share_dialog: {
      zh: "共享容器。左边选你要给出的，右边选你要拿的，然后确认。接收方容器必须放得下。",
      en: "Share containers. Pick what you give on the left and what you take on the right, then confirm. The receiver must have room.",
    },
    hint: {
      zh: "提示。根据当前局面列出你现在最该做的事和理由。",
      en: "Hint. Lists what you should do right now and why, based on the current situation.",
    },
    help: {
      zh: "帮助。打开完整规则讲解，可切换中英文。",
      en: "Help. Opens the full rules in Chinese or English.",
    },
    explain: {
      zh: "解释模式。打开后带虚线框的区域可以点一下看说明，按 Esc 退出。",
      en: "Explain mode. Dashed areas can be tapped for an explanation. Press Esc to leave.",
    },
  };

  function helpFigure(lang) {
    const en = lang === "en";
    const labels = en
      ? ["1 Status bar", "2 Lunar track: tap a chip", "3 Your turn bar and containers", "4 Crew list"]
      : ["1 状态栏", "2 月面轨道，点格子操作", "3 你的回合条和容器", "4 队员列表"];
    const parts = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 226" width="360" height="226" font-family="sans-serif">',
      '<rect width="360" height="226" rx="10" fill="#0b1220"/>',
      '<rect x="10" y="10" width="340" height="22" rx="6" fill="#1e293b"/>',
      '<text x="20" y="25" fill="#fde68a" font-size="10" font-weight="700">1</text>',
      '<text x="34" y="25" fill="#e5e7eb" font-size="10">' + labels[0] + '</text>',
      '<rect x="10" y="40" width="340" height="64" rx="8" fill="#111c33"/>',
      '<text x="20" y="56" fill="#fde68a" font-size="10" font-weight="700">2</text>',
      '<text x="34" y="56" fill="#e5e7eb" font-size="10">' + labels[1] + '</text>',
      '<circle cx="34" cy="84" r="13" fill="#1e3a8a" stroke="#93c5fd" stroke-width="2"/>',
      '<text x="34" y="88" text-anchor="middle" font-size="11">🚀</text>',
      '<polygon points="74,71 88,97 60,97" fill="#b45309" stroke="#fbbf24" stroke-width="2"/>',
      '<text x="74" y="93" text-anchor="middle" fill="#fffbeb" font-size="10" font-weight="700">3</text>',
      '<rect x="100" y="71" width="26" height="26" rx="5" fill="#0369a1" stroke="#7dd3fc" stroke-width="2"/>',
      '<text x="113" y="89" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="700">4</text>',
      '<polygon points="152,70 167,81 161,98 143,98 137,81" fill="#047857" stroke="#6ee7b7" stroke-width="2"/>',
      '<text x="152" y="91" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="700">5</text>',
      '<rect x="180" y="71" width="26" height="26" rx="5" fill="#0e7490" stroke="#67e8f9" stroke-width="2"/>',
      '<text x="193" y="89" text-anchor="middle" font-size="11">⚙️</text>',
      '<rect x="220" y="71" width="26" height="26" rx="6" fill="#1f2937" stroke="#94a3b8" stroke-width="2" stroke-dasharray="4 3"/>',
      '<text x="233" y="89" text-anchor="middle" font-size="11">🚙</text>',
      '<text x="262" y="88" fill="#cbd5e1" font-size="9">' + (en ? "tap a chip for actions" : "点格子弹出操作") + '</text>',
      '<rect x="10" y="112" width="340" height="62" rx="8" fill="#1e293b"/>',
      '<text x="20" y="127" fill="#fde68a" font-size="10" font-weight="700">3</text>',
      '<text x="34" y="127" fill="#e5e7eb" font-size="10">' + labels[2] + '</text>',
      '<rect x="20" y="136" width="26" height="32" rx="4" fill="#e2e8f0"/><text x="33" y="156" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="700">2xO2</text>',
      '<rect x="50" y="136" width="26" height="32" rx="4" fill="#bae6fd"/><text x="63" y="156" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="700">3xO2</text>',
      '<rect x="80" y="136" width="26" height="32" rx="4" fill="#78350f" stroke="#fbbf24"/><text x="93" y="156" text-anchor="middle" fill="#fffbeb" font-size="8" font-weight="700">📦4</text>',
      '<rect x="110" y="136" width="26" height="32" rx="4" fill="none" stroke="#64748b" stroke-dasharray="3 3"/>',
      '<rect x="140" y="136" width="26" height="32" rx="4" fill="none" stroke="#64748b" stroke-dasharray="3 3"/>',
      '<rect x="184" y="140" width="18" height="18" rx="4" fill="#f8fafc"/><text x="193" y="153" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="700">2</text>',
      '<rect x="206" y="140" width="18" height="18" rx="4" fill="#f8fafc"/><text x="215" y="153" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="700">3</text>',
      '<text x="232" y="153" fill="#fde68a" font-size="10" font-weight="700">AP 5</text>',
      '<rect x="276" y="138" width="62" height="22" rx="6" fill="#0284c7"/><text x="307" y="153" text-anchor="middle" fill="#f8fafc" font-size="9" font-weight="700">' + (en ? "End turn" : "结束回合") + '</text>',
      '<rect x="10" y="182" width="340" height="34" rx="8" fill="#1e293b"/>',
      '<text x="20" y="203" fill="#fde68a" font-size="10" font-weight="700">4</text>',
      '<text x="34" y="203" fill="#e5e7eb" font-size="10">' + labels[3] + '</text>',
      '<circle cx="250" cy="199" r="8" fill="#dc2626" stroke="#f8fafc"/><circle cx="268" cy="199" r="8" fill="#2563eb" stroke="#f8fafc"/><circle cx="286" cy="199" r="8" fill="#16a34a" stroke="#f8fafc"/>',
      '</svg>',
    ].join("");
    return '<figure class="ma-help-figure"><img alt="' + (en ? "Interface overview" : "界面速览")
      + '" src="data:image/svg+xml;utf8,' + encodeURIComponent(parts) + '"><figcaption>'
      + (en ? "Tap a chip on the track to open its actions, and tap a container slot to use or drop its card."
        : "点轨道上的格子弹出操作，点自己的容器格使用或丢弃卡牌。")
      + '</figcaption></figure>';
  }

  function roleTable(lang) {
    const en = lang === "en";
    const rows = ROLE_HELP.map(function (entry) {
      const name = ROLE_NAMES[entry[0]][en ? 1 : 0];
      return "<tr><td><strong>" + name + "</strong></td><td>" + (en ? entry[2] : entry[1]) + "</td></tr>";
    }).join("");
    return "<table><thead><tr><th>" + (en ? "Role" : "角色") + "</th><th>"
      + (en ? "Ability" : "能力") + "</th></tr></thead><tbody>" + rows + "</tbody></table>";
  }

  const HELP = {
    gameId: GAME_ID,
    title: { zh: "🌕 月面探险 · Moon Adventure", en: "🌕 Moon Adventure" },
    basic: {
      win: {
        zh: "全员回到基地(🚀)，并且带回的完好补给品(📦)达到人数对应的目标数量，任务才算成功。",
        en: "Everyone must be back at the base (🚀) with at least the required number of intact supplies (📦) for your crew size.",
      },
      turn: {
        zh: "每回合先弃一张氧气卡(💨)掷骰得到行动点，再用行动点移动、收集补给品(📦)、启动 OGS(⚙️)、修建捷径(🟨)或共享容器。",
        en: "Each turn discard one oxygen card (💨) and roll dice for action points, then spend them on moving, gathering supplies (📦), activating an OGS (⚙️), building routes (🟨) or sharing containers.",
      },
      key: {
        zh: "走得越远补给品越完好，但回家的路也越长。任何人在自己回合开始时没有氧气卡(💨)，任务立刻失败。",
        en: "Farther chips are more often intact, but the walk home is longer. If anyone starts a turn with no oxygen card (💨), the mission fails at once.",
      },
    },
    sections: [
      {
        label: { zh: "目标与准备", en: "Goal and setup" },
        html: {
          zh: "<h3>靠什么赢</h3><p>这是一款 2 到 5 人的全合作游戏。磁暴把补给品冲散在月面，所有人要一起把它们捡回来，并让每个人都活着回到基地(🚀)。</p><p>轨道上有 21 个补给品(📦)，区域 3、区域 4、区域 5 各 7 个。区域越远损坏的越少。补给品全程背面朝上，只有结算时才会翻开。</p><table><thead><tr><th>人数</th><th>2 人</th><th>3 人</th><th>4 人</th><th>5 人</th></tr></thead><tbody><tr><td>普通难度需要的完好补给品</td><td>4</td><td>5</td><td>6</td><td>7</td></tr><tr><td>专家难度需要的完好补给品</td><td>5</td><td>7</td><td>8</td><td>9</td></tr></tbody></table><p>开局每人 3 张氧气卡(💨)放在自己的 5 个容器里。氧气卡共 15 张，其中 2xO2 有 11 张，3xO2 有 4 张。磁暴卡(⚡)共 4 张，开局 1 张在弃牌堆底，另外 3 张备用。</p>",
          en: "<h3>How you win</h3><p>This is a fully cooperative game for 2 to 5 players. A magnetic storm scattered the supplies and the whole crew must recover them and walk everyone home to the base (🚀).</p><p>The track holds 21 supply chips (📦), seven each in areas 3, 4 and 5. Farther areas contain fewer broken chips. Supplies stay face down until the final count.</p><table><thead><tr><th>Players</th><th>2</th><th>3</th><th>4</th><th>5</th></tr></thead><tbody><tr><td>Intact supplies needed, normal</td><td>4</td><td>5</td><td>6</td><td>7</td></tr><tr><td>Intact supplies needed, expert</td><td>5</td><td>7</td><td>8</td><td>9</td></tr></tbody></table><p>Everyone starts with 3 oxygen cards (💨) in 5 containers. The deck has 15 oxygen cards, 11 of 2xO2 and 4 of 3xO2. There are 4 magnetic storm cards (⚡), one under the discard pile and three in reserve.</p>",
        },
      },
      {
        label: { zh: "回合流程", en: "Turn flow" },
        html: {
          zh: "<h3>每回合三步</h3><ol><li><strong>消耗氧气并掷骰。</strong>从容器里选一张氧气卡(💨)放进弃牌堆。2xO2 掷 2 颗骰子，3xO2 掷 3 颗骰子。骰子只有 1、2、3 点，点数之和就是本回合的行动点 AP。</li><li><strong>花行动点。</strong>按任意顺序执行行动，可以重复。没花完的 AP 不会留到下回合。</li><li><strong>补氧。</strong>回合结束时如果你站在完好的 OGS(⚙️)上，只要还有空容器，就可以一张一张地抽氧气卡，直到你喊停或抽到磁暴(⚡)。</li></ol><p>回到基地(🚀)的队员不再有回合，也不再消耗氧气，并且不能再共享容器。</p>",
          en: "<h3>Three steps each turn</h3><ol><li><strong>Consume oxygen and roll.</strong> Discard one oxygen card (💨) from your containers. A 2xO2 card rolls 2 dice and a 3xO2 card rolls 3 dice. The dice show 1, 2 or 3, and their sum is your action points (AP).</li><li><strong>Spend action points.</strong> Take actions in any order and repeat them freely. Unused AP are lost.</li><li><strong>Replenish.</strong> If you end the turn on a working OGS (⚙️) and have an empty container, draw oxygen cards one at a time until you stop or a magnetic storm (⚡) appears.</li></ol><p>Crew who are back at the base (🚀) take no more turns, spend no oxygen and cannot share containers.</p>",
        },
      },
      {
        label: { zh: "行动一览", en: "Actions" },
        html: {
          zh: "<h3>七种行动</h3><table><thead><tr><th>行动</th><th>AP</th><th>效果</th></tr></thead><tbody><tr><td>移动</td><td>1</td><td>走到相邻格，方向不限。其他队员、捷径(🟨)和机器人(🤖)所在的格子会被跳过。</td></tr><tr><td>收集补给品</td><td>3</td><td>拿相邻的补给品(📦)放进空容器，原位换成已收集标记。格子上有别人、捷径、机器人或月球车时不能收集。</td></tr><tr><td>启动 OGS</td><td>3</td><td>在你和相邻格之间插入一台 OGS(⚙️)。全场只有 5 台。</td></tr><tr><td>修建捷径</td><td>2</td><td>在相邻格上放路标(🟨)。之后所有人移动时会跳过这一格，但它的补给品不能再收集。路标共 10 个。</td></tr><tr><td>丢弃补给品</td><td>1</td><td>把容器里的一个补给品插回你和相邻格之间，用来腾出位置。</td></tr><tr><td>共享容器</td><td>1</td><td>与相邻队员互相给出或拿取任意数量的氧气卡(💨)和补给品(📦)，接收方要有空位。</td></tr><tr><td>角色能力</td><td>0 到 1</td><td>部分角色每回合一次的特殊行动，见角色表。</td></tr></tbody></table><p>启动 OGS 和丢弃补给品会让轨道变长，回家也更远。</p>",
          en: "<h3>Seven actions</h3><table><thead><tr><th>Action</th><th>AP</th><th>Effect</th></tr></thead><tbody><tr><td>Move</td><td>1</td><td>Go to the adjacent chip in either direction. Other crew, routes (🟨) and the robot (🤖) are jumped over.</td></tr><tr><td>Gather supplies</td><td>3</td><td>Take an adjacent supply chip (📦) into an empty container and leave a collected chip in its place. You cannot gather a chip holding another crew member, a route, the robot or the rover.</td></tr><tr><td>Activate OGS</td><td>3</td><td>Insert an OGS (⚙️) between you and the adjacent chip. Only 5 exist.</td></tr><tr><td>Develop a route</td><td>2</td><td>Place a route marker (🟨) on the adjacent chip. Everyone jumps over it afterwards, but its supply can never be gathered. There are 10 markers.</td></tr><tr><td>Abandon supplies</td><td>1</td><td>Put one of your supply chips back on the track between you and the adjacent chip to free a container.</td></tr><tr><td>Share containers</td><td>1</td><td>Give and take any number of oxygen cards (💨) and supply chips (📦) with an adjacent crew member who has room.</td></tr><tr><td>Role ability</td><td>0 to 1</td><td>Some roles have a once-per-turn action, see the role table.</td></tr></tbody></table><p>Activating an OGS or abandoning a supply lengthens the track, so the walk home gets longer too.</p>",
        },
      },
      {
        label: { zh: "氧气与磁暴", en: "Oxygen and storms" },
        html: {
          zh: "<h3>补氧是一场赌博</h3><p>牌库在开局时是空的。第一次有人需要补氧时，弃牌堆洗回牌库，然后再往弃牌堆里放一张新的磁暴卡(⚡)。以后每次牌库被抽空再重洗，都会再加入一张，直到 4 张磁暴卡全部进场。</p><p>抽到磁暴卡时，你脚下的 OGS(⚙️)立刻损坏，这张磁暴卡回到弃牌堆。损坏的 OGS 再也不能补氧。</p><ul><li>磁暴卡越多，补氧越危险。尽量等弃牌堆里攒够氧气卡再补氧。</li><li>手里至少留一张氧气卡再补氧。这样即使抽到磁暴，下回合也还有牌可打。</li><li>别人快没氧气时，用共享容器把氧气卡(💨)递过去。任何一人断氧任务就失败。</li></ul>",
          en: "<h3>Refilling is a gamble</h3><p>The draw pile starts empty. The first time someone needs oxygen the discard pile is shuffled into a new draw pile and a new magnetic storm card (⚡) is placed in the discard pile. Every later reshuffle adds another one, until all 4 storm cards are in play.</p><p>Drawing a storm card breaks the OGS (⚙️) you stand on and the storm card goes to the discard pile. A broken OGS never refills again.</p><ul><li>The more storm cards are in the deck, the riskier each refill. Wait until the discard pile holds plenty of oxygen cards.</li><li>Keep at least one oxygen card in hand while refilling, so a storm does not leave you stranded next turn.</li><li>When a crew mate runs low, hand over an oxygen card (💨) with container sharing. One empty tank ends the mission.</li></ul>",
        },
      },
      {
        label: { zh: "角色", en: "Roles" },
        html: {
          zh: "<h3>十一个角色</h3><p>开局时每位队员选一张角色卡。游客没有能力，可以多人同选，其他角色每人只能选一次。</p>" + roleTable("zh"),
          en: "<h3>Eleven roles</h3><p>Each crew member picks one role card at the start. Tourist has no ability and may be chosen by several players, every other role only once.</p>" + roleTable("en"),
        },
      },
      {
        label: { zh: "月球车与界面", en: "Rover and interface" },
        html: {
          zh: "<h3>月球车(🚙)</h3><p>月球车停在轨道最远端。走到月球车格会立刻结束回合并上车。之后每 1 AP 可以移动 1 到 2 格，但不能下车，也不能再收集补给品、建捷径或启动 OGS。只能有一人乘坐。</p><h3>界面速览</h3>" + helpFigure("zh"),
          en: "<h3>Rover (🚙)</h3><p>The rover waits at the far end of the track. Stepping onto it ends your turn and puts you on board. Afterwards each AP moves 1 or 2 spaces. You cannot get off, and you can no longer gather supplies, build routes or activate an OGS. Only one rider fits.</p><h3>Interface at a glance</h3>" + helpFigure("en"),
        },
      },
    ],
  };

  let view = null;
  let help = null;
  let hintWidget = null;
  let explain = null;
  let popover = null;
  let busy = false;
  let busyTimer = null;
  let flashText = "";
  let flashTimer = null;
  let lastVersion = "";
  let tipTimer = null;
  let pressPoint = null;
  let gameOverNotified = false;

  const byId = (suffix) => document.getElementById(PREFIX + suffix);
  const q = (id) => document.getElementById(id);
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const t = (zh, en) => (lang() === "en" ? en : zh);
  const esc = (value) => String(value == null ? "" : value)
    .replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  function player(pid) {
    return (view && view.players ? view.players : []).find((item) => item.player_id === pid) || null;
  }
  function me() { return view ? player(view.you) : null; }
  function seat(pid) { return Math.max(0, (view && view.order ? view.order : []).indexOf(pid)); }
  function nodeById(id) { return (view && view.track ? view.track : []).find((item) => item.id === id) || null; }
  function nodeIndex(id) { return (view && view.track ? view.track : []).findIndex((item) => item.id === id); }
  function myTurn() { return !!view && !view.game_over && view.phase === "play" && view.current === view.you; }
  function legal(type) { return !!view && (view.legal_actions || []).includes(type); }
  function targetsNow() { return myTurn() && view.targets ? view.targets : {}; }

  function roleName(id) {
    if (!id) return t("未选", "none");
    const found = (view && view.roles ? view.roles : []).find((item) => item.id === id);
    if (found && found.name) return found.name[lang()] || found.name.zh || id;
    return ROLE_NAMES[id] ? ROLE_NAMES[id][lang() === "en" ? 1 : 0] : id;
  }

  function shortName(name) {
    const text = String(name || "?").trim();
    return text.length > 2 ? text.slice(0, 2) : text;
  }

  function tokenHtml(pid, extra) {
    const item = player(pid);
    const label = item ? item.name : pid;
    const tip = item ? item.name + (item.role ? " · " + roleName(item.role) : "") : String(label);
    return '<span class="ma-token ' + (extra || "") + '" data-seat="' + seat(pid) + '" title="' + esc(tip)
      + '" data-ma-tip="' + esc(tip) + '"><span>' + esc(shortName(label)) + "</span></span>";
  }

  function nodeMeta(node) {
    if (node.kind === "base") return { icon: "🚀", cls: "ma-node-base", key: "node_base", name: t("基地", "Base") };
    if (node.kind === "supply") {
      return { icon: "📦", cls: "ma-node-supply ma-area-" + node.area, key: "node_supply", name: t("补给品 · 区域 ", "Supply · area ") + node.area };
    }
    if (node.kind === "moon") return { icon: "✕", cls: "ma-node-moon", key: "node_moon", name: t("已收集标记", "Collected chip") };
    if (node.kind === "ogs") {
      return node.broken
        ? { icon: "⚡", cls: "ma-node-ogs is-broken", key: "node_ogs_broken", name: t("损坏的 OGS", "Broken OGS") }
        : { icon: "⚙️", cls: "ma-node-ogs", key: "node_ogs", name: t("OGS 氧气发生器", "OGS") };
    }
    if (view && view.rover && view.rover.node === node.id) {
      return { icon: "🚙", cls: "ma-node-rover", key: "node_rover", name: t("月球车", "Rover") };
    }
    return { icon: "·", cls: "ma-node-empty", key: "node_empty", name: t("空位", "Empty chip") };
  }

  function flash(zh, en) {
    flashText = t(zh, en);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashText = ""; renderStatus(); }, 3200);
    renderStatus();
  }

  function send(action) {
    if (!view || busy) return false;
    busy = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => { busy = false; render(); }, 5000);
    if (typeof window.sendAction === "function") {
      window.sendAction(Object.assign({ step: view.step }, action));
    }
    closePopover();
    return true;
  }

  /* ---------------- popover ---------------- */

  function closePopover() {
    if (popover && popover.parentNode) popover.parentNode.removeChild(popover);
    popover = null;
  }

  function positionPopover(box, anchor) {
    const rect = anchor.getBoundingClientRect();
    const width = box.offsetWidth;
    const height = box.offsetHeight;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
    box.style.left = Math.round(left) + "px";
    box.style.top = Math.round(top) + "px";
  }

  function showPopover(anchor, title, items, note) {
    closePopover();
    const box = document.createElement("div");
    box.className = "ma-popover";
    box.setAttribute("role", "menu");
    let html = '<div class="ma-popover-title">' + esc(title) + "</div>";
    if (note) html += '<div class="ma-popover-title">' + esc(note) + "</div>";
    html += items.map((item) => '<button type="button" class="ma-act" data-ma-act="' + esc(item.act) + '"'
      + (item.node != null ? ' data-ma-node="' + esc(item.node) + '"' : "")
      + (item.slot != null ? ' data-ma-slot="' + esc(item.slot) + '"' : "")
      + (item.partner ? ' data-ma-partner="' + esc(item.partner) + '"' : "")
      + ' data-ma-explain="' + esc(item.explain || "action_move") + '"><span>' + esc(item.label) + "</span>"
      + (item.cost != null ? '<span class="ma-act-cost">' + esc(item.cost) + "</span>" : "") + "</button>").join("");
    box.innerHTML = html;
    document.body.appendChild(box);
    popover = box;
    positionPopover(box, anchor);
  }

  function nodeActions(nodeId) {
    const tg = targetsNow();
    const out = [];
    ["move", "gather", "activate_ogs", "develop_route"].forEach((name) => {
      if ((tg[name] || []).includes(nodeId)) out.push(name);
    });
    if ((tg.abandon || []).includes(nodeId) && (tg.abandon_slots || []).length) out.push("abandon");
    return out;
  }

  function costLabel(key) {
    const value = view && view.costs ? view.costs[key] : null;
    return value == null ? "" : value + " AP";
  }

  function openNodePopover(nodeId, anchor) {
    const node = nodeById(nodeId);
    if (!node) return;
    const meta = nodeMeta(node);
    const actions = nodeActions(nodeId);
    const items = actions.map((name) => {
      const info = ACTION_INFO[name];
      return {
        act: name === "abandon" ? "abandon_menu" : name,
        node: nodeId,
        label: info.icon + " " + t(info.zh, info.en),
        cost: costLabel(info.cost),
        explain: "action_" + (name === "activate_ogs" ? "ogs" : name === "develop_route" ? "route" : name),
      };
    });
    const tg = targetsNow();
    (tg.share || []).forEach((pid) => {
      const partner = player(pid);
      if (!partner) return;
      const pIndex = nodeIndex(partner.node);
      const here = nodeIndex(nodeId);
      if (Math.abs(pIndex - here) <= 1) {
        items.push({ act: "share", partner: pid, label: "🤝 " + t("与 ", "Share with ") + partner.name, cost: costLabel("share"), explain: "action_share" });
      }
    });
    showPopover(anchor, meta.name + " · #" + (nodeIndex(nodeId) + 1), items,
      items.length ? null : t("这格现在没有可执行的操作。", "Nothing you can do with this chip right now."));
  }

  function openAbandonMenu(nodeId, anchor) {
    const mine = me();
    if (!mine) return;
    const slots = targetsNow().abandon_slots || [];
    const items = slots.map((slot) => {
      const item = mine.containers[slot];
      return { act: "abandon", node: nodeId, slot, label: "📦 " + t("区域 ", "Area ") + item.area + " · " + t("容器 ", "slot ") + (slot + 1), cost: costLabel("abandon"), explain: "action_abandon" };
    });
    showPopover(anchor, t("丢弃哪一个补给品？", "Which supply do you drop?"), items);
  }

  function openSlotPopover(slot, anchor) {
    const mine = me();
    if (!mine) return;
    const item = mine.containers[slot];
    if (!item) return;
    const tg = targetsNow();
    if (item.kind === "oxygen" && legal("consume")) {
      showPopover(anchor, item.value + "xO₂", [{
        act: "consume", slot, label: "💨 " + t("消耗并掷 ", "Consume and roll ") + item.value + t(" 颗骰子", " dice"),
        explain: "action_consume",
      }]);
      return;
    }
    if (item.kind === "supply") {
      const items = [];
      (tg.abandon || []).forEach((nodeId) => {
        const node = nodeById(nodeId);
        items.push({
          act: "abandon", node: nodeId, slot,
          label: "↩️ " + t("丢在 ", "Drop before ") + nodeMeta(node).name + " #" + (nodeIndex(nodeId) + 1),
          cost: costLabel("abandon"), explain: "action_abandon",
        });
      });
      if ((tg.inspect || []).includes(slot)) {
        items.push({ act: "inspect", slot, label: "🔍 " + t("检查这个补给品", "Inspect this supply"), cost: "1 AP", explain: "action_inspect" });
      }
      showPopover(anchor, t("补给品 · 区域 ", "Supply · area ") + item.area, items,
        items.length ? null : t("现在没有可做的事。", "Nothing to do with it right now."));
    }
  }

  /* ---------------- share dialog ---------------- */

  function openShareDialog(partnerId) {
    const dialog = q("maShareDialog");
    const mine = me();
    const partner = player(partnerId);
    if (!dialog || !mine || !partner) return;
    const give = new Set();
    const take = new Set();
    const describe = (item) => {
      if (!item) return t("空", "empty");
      if (item.kind === "oxygen") return "💨 " + item.value + "xO₂";
      const known = typeof item.intact === "boolean" ? (item.intact ? " ✅" : " ❌") : "";
      return "📦 " + t("区域 ", "Area ") + item.area + known;
    };
    const draw = () => {
      const column = (items, chosen, side) => items.map((item, index) => item
        ? '<button type="button" class="ma-share-item' + (chosen.has(index) ? " is-on" : "") + '" data-ma-share-side="' + side + '" data-ma-share-slot="' + index + '">'
          + esc(describe(item)) + "</button>"
        : '<div class="ma-share-item" style="opacity:.45">' + esc(describe(item)) + "</div>").join("");
      dialog.innerHTML = '<div class="ma-actions-row" style="justify-content:space-between"><h4 style="margin:0">🤝 '
        + esc(t("与 ", "Share with ") + partner.name) + '</h4><button type="button" class="ma-btn" data-ma-share-close="1">'
        + esc(t("关闭", "Close")) + '</button></div><div class="ma-share-grid"><div class="ma-share-col"><h5>'
        + esc(t("你给出", "You give")) + '</h5><div class="ma-share-items">' + column(mine.containers, give, "give")
        + '</div></div><div class="ma-share-col"><h5>' + esc(t("你拿取", "You take"))
        + '</h5><div class="ma-share-items">' + column(partner.containers, take, "take") + "</div></div></div>"
        + '<div class="ma-actions-row"><button type="button" class="ma-btn ma-btn-primary" data-ma-share-confirm="1"'
        + ((!give.size && !take.size) ? " disabled" : "") + ">" + esc(t("确认共享", "Confirm share")) + " · "
        + esc(costLabel("share") || "1 AP") + "</button></div>";
    };
    draw();
    const onClick = (event) => {
      const pick = event.target.closest("[data-ma-share-side]");
      if (pick) {
        const set = pick.dataset.maShareSide === "give" ? give : take;
        const index = Number(pick.dataset.maShareSlot);
        if (set.has(index)) set.delete(index); else set.add(index);
        draw();
        return;
      }
      if (event.target.closest("[data-ma-share-confirm]")) {
        send({ type: "share", partner: partnerId, give: Array.from(give), take: Array.from(take) });
        dialog.close();
        return;
      }
      if (event.target.closest("[data-ma-share-close]")) dialog.close();
    };
    dialog.onclick = onClick;
    dialog.onclose = () => { dialog.onclick = null; dialog.onclose = null; };
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "open");
  }

  /* ---------------- rendering ---------------- */

  function renderStatus() {
    const box = q("maStatus");
    if (!box || !view) return;
    const pills = [];
    pills.push('<span class="ma-pill">' + esc(t("第 ", "Round ") + view.round + (lang() === "en" ? "" : " 轮")) + "</span>");
    if (view.game_over) {
      pills.push('<span class="ma-pill">' + esc(t("任务结束", "Mission over")) + "</span>");
    } else if (view.phase === "roles") {
      pills.push('<span class="ma-pill">' + esc(t("选择角色", "Role draft")) + "</span>");
    } else if (view.phase === "round_end") {
      pills.push('<span class="ma-pill">' + esc(t("轮次小结", "Round summary")) + "</span>");
    } else {
      const current = player(view.current);
      const who = current ? current.name : "";
      pills.push('<span class="ma-pill">' + esc(myTurn() ? t("你的回合", "Your turn") : t("等待 ", "Waiting for ") + who) + "</span>");
    }
    pills.push('<span class="ma-pill">' + esc(t("目标 ", "Target ") + view.threshold + t(" 个完好补给品", " intact")) + "</span>");
    pills.push('<span class="ma-pill" data-ma-tip="' + esc(t("还能启动的 OGS(⚙️) 和可用的捷径(🟨)。", "OGS (⚙️) and route (🟨) chips still available.")) + '">⚙️ '
      + view.supply_left.ogs + " · 🟨 " + view.supply_left.route + "</span>");
    const deck = view.deck || {};
    const risk = typeof deck.storm_chance === "number" ? Math.round(deck.storm_chance * 100) + "%" : "—";
    pills.push('<span class="ma-pill' + (typeof deck.storm_chance === "number" && deck.storm_chance > 0.3 ? " ma-pill-warn" : "")
      + '" data-ma-tip="' + esc(t("氧气牌堆、弃牌堆数量，以及下一张抽到磁暴(⚡)的概率。", "Oxygen draw pile, discard pile, and the chance that the next draw is a magnetic storm (⚡).")) + '">💨 '
      + deck.draw_count + " / " + (deck.discard || []).length + " · ⚡ " + risk + "</span>");
    if (flashText) pills.push('<span class="ma-pill ma-pill-warn">' + esc(flashText) + "</span>");
    box.innerHTML = pills.join("");
  }

  function renderRoles() {
    const box = q("maRoles");
    if (!box) return;
    if (!view || view.phase !== "roles") { box.classList.add("hidden"); box.innerHTML = ""; return; }
    box.classList.remove("hidden");
    const mine = me();
    const canPick = legal("choose_role");
    const head = canPick
      ? t("选一张角色卡。游客可以多人同选。", "Pick a role card. Tourist may be chosen by several players.")
      : t("等待其他队员选择角色…", "Waiting for the others to pick a role…");
    box.innerHTML = '<div class="ma-roles-head">' + esc(head) + "</div>" + (view.roles || []).map((role) => {
      const name = role.name[lang()] || role.name.zh;
      const text = role.text[lang()] || role.text.zh;
      const disabled = !canPick || !role.available;
      const mineRole = mine && mine.role === role.id;
      return '<button type="button" class="ma-role' + (mineRole ? " is-mine" : "") + '" data-ma-role="' + esc(role.id) + '"'
        + (disabled ? " disabled" : "") + ' data-ma-explain="role_card"><span class="ma-role-name">' + esc(name)
        + (role.multiple ? " ×" : "") + '</span><span class="ma-role-text">' + esc(text) + "</span></button>";
    }).join("");
  }

  function columnsFor(width) {
    if (width >= 1200) return 12;
    if (width >= 900) return 10;
    if (width >= 640) return 8;
    if (width >= 430) return 6;
    return 5;
  }

  function renderTrack() {
    const track = q("maTrack");
    if (!track || !view) return;
    const nodes = view.track || [];
    const board = q("maBoard");
    if (board) board.classList.toggle("hidden", !nodes.length);
    const width = (board && board.clientWidth) || window.innerWidth || 360;
    const cols = Math.max(1, Math.min(columnsFor(width), nodes.length || 1));
    const game = byId("Game");
    if (game) game.style.setProperty("--ma-cols", String(cols));
    const tg = targetsNow();
    const mine = me();
    track.innerHTML = nodes.map((node, index) => {
      const row = Math.floor(index / cols);
      const offset = index % cols;
      const col = row % 2 === 0 ? offset + 1 : cols - offset;
      const meta = nodeMeta(node);
      let arrow = "";
      if (index < nodes.length - 1) {
        const nextRow = Math.floor((index + 1) / cols);
        if (nextRow !== row) arrow = '<span class="ma-next ma-next-down" aria-hidden="true">▼</span>';
        else arrow = row % 2 === 0 ? '<span class="ma-next ma-next-right" aria-hidden="true">▶</span>' : '<span class="ma-next ma-next-left" aria-hidden="true">◀</span>';
      }
      const nodeClasses = ["ma-node"].concat(meta.cls.split(" "));
      if (mine && mine.node === node.id) nodeClasses.push("is-here");
      const chip = ["ma-chip"];
      if ((tg.move || []).includes(node.id)) chip.push("is-move");
      if ((tg.gather || []).includes(node.id)) chip.push("is-gather");
      if ((tg.activate_ogs || []).includes(node.id) || (tg.abandon || []).includes(node.id)) chip.push("is-insert");
      if (node.route) chip.push("is-route");
      if ((tg.develop_route || []).includes(node.id)) chip.push("is-route-target");
      if (node.kind === "supply" && typeof node.intact === "boolean") chip.push(node.intact ? "is-intact" : "is-broken-chip");
      const tokens = (node.players || []).map((pid) => tokenHtml(pid, pid === view.current ? "is-current" : "")).join("")
        + (node.robot ? '<span class="ma-token ma-token-robot" title="🤖" data-ma-tip="🤖">🤖</span>' : "")
        + (node.rover && node.kind !== "rover" ? '<span class="ma-token ma-token-rover" title="🚙" data-ma-tip="🚙">🚙</span>' : "");
      // The area badge sits beside the chip, not inside it: area 3 and 5 chips are
      // clipped to a shape and would cut the badge off.
      const areaBadge = node.kind === "supply" ? '<span class="ma-chip-area" aria-hidden="true">' + node.area + "</span>" : "";
      const routeBadge = node.route ? '<span class="ma-route" aria-hidden="true"></span>' : "";
      const label = meta.name + " #" + (index + 1) + (node.route ? " · " + t("捷径", "route") : "");
      return '<div class="' + nodeClasses.join(" ") + '" role="listitem" style="grid-row:' + (row + 1) + ";grid-column:" + col + '">'
        + '<button type="button" class="' + chip.join(" ") + '" data-ma-node="' + node.id + '" data-ma-explain="' + meta.key + '" aria-label="'
        + esc(label) + '"><span class="ma-chip-icon">' + meta.icon + "</span></button>" + areaBadge + routeBadge + arrow
        + '<div class="ma-tokens">' + tokens + "</div></div>";
    }).join("");
  }

  function diceHtml(dice) {
    return '<span class="ma-dice">' + (dice || []).map((face) => '<span class="ma-die">' + face + "</span>").join("") + "</span>";
  }

  function renderTurn() {
    const box = q("maTurn");
    if (!box || !view) return;
    const turn = view.turn || {};
    const parts = [];
    if (view.phase === "roles") {
      parts.push("<span>" + esc(t("选完角色后任务开始。", "The mission starts once everyone has a role.")) + "</span>");
    } else if (view.phase === "round_end") {
      parts.push("<span>" + esc(t("本轮结束，请查看轮次小结。", "The round is over. Read the round summary.")) + "</span>");
    } else if (view.game_over) {
      parts.push("<span>" + esc(t("任务结束，请查看结算。", "Mission over. See the result below.")) + "</span>");
    } else if (!myTurn()) {
      const current = player(view.current);
      parts.push("<span>" + esc(t("等待 ", "Waiting for ") + (current ? current.name : "…")) + "</span>");
    } else if (turn.stage === "robot") {
      parts.push("<span>" + esc(t("机器人移动：", "Move the robot:")) + "</span>");
      const options = view.robot_options || [];
      const seen = new Set();
      options.forEach((option) => {
        const key = option.steps === 0 ? "stay" : option.direction + option.steps;
        if (seen.has(key)) return;
        seen.add(key);
        const label = option.steps === 0
          ? t("原地不动", "Stay")
          : (option.direction === "out" ? t("向外 ", "Out ") : t("向内 ", "In ")) + option.steps;
        parts.push('<button type="button" class="ma-btn" data-ma-act="robot_move" data-ma-direction="' + option.direction + '" data-ma-steps="' + option.steps + '" data-ma-explain="action_robot">🤖 ' + esc(label) + "</button>");
      });
    } else if (turn.stage === "oxygen") {
      parts.push("<span>" + esc(t("点一张氧气卡(💨)消耗并掷骰。", "Tap an oxygen card (💨) to consume it and roll.")) + "</span>");
    } else if (turn.stage === "actions") {
      parts.push(diceHtml(turn.dice));
      parts.push('<span class="ma-ap">' + esc(t("剩余 ", "") + turn.ap + " AP" + (lang() === "en" ? " left" : "")) + "</span>");
      const bonus = turn.bonus || {};
      if (bonus.mood_maker) parts.push('<span class="ma-pill ma-pill-good">+' + bonus.mood_maker + " AP</span>");
      if (bonus.athlete) parts.push('<span class="ma-pill ma-pill-good">+' + bonus.athlete + " AP</span>");
      if (legal("reroll")) {
        parts.push('<button type="button" class="ma-btn" data-ma-act="reroll" data-ma-explain="action_reroll">🎲 ' + esc(t("重掷", "Reroll")) + "</button>");
      }
      parts.push('<button type="button" class="ma-btn ma-btn-primary" data-ma-act="end_turn" data-ma-explain="action_end_turn">' + esc(t("结束回合", "End turn")) + "</button>");
    } else if (turn.stage === "replenish") {
      const risk = typeof view.deck.storm_chance === "number" ? Math.round(view.deck.storm_chance * 100) : null;
      parts.push("<span>" + esc(t("在 OGS(⚙️)上补氧。", "Replenishing at the OGS (⚙️).")) + "</span>");
      if (risk != null) {
        parts.push('<span class="ma-pill' + (risk > 30 ? " ma-pill-warn" : "") + '">⚡ ' + risk + "%</span>");
      }
      parts.push('<button type="button" class="ma-btn ma-btn-primary" data-ma-act="draw_oxygen" data-ma-explain="action_draw">💨 ' + esc(t("抽一张氧气", "Draw oxygen")) + "</button>");
      parts.push('<button type="button" class="ma-btn" data-ma-act="stop_replenish" data-ma-explain="action_stop">' + esc(t("停止补氧", "Stop")) + "</button>");
    }
    box.innerHTML = parts.join("");
  }

  function renderContainers() {
    const box = q("maContainers");
    if (!box || !view) return;
    const mine = me();
    if (!mine) { box.innerHTML = ""; return; }
    const tg = targetsNow();
    box.innerHTML = mine.containers.map((item, index) => {
      if (!item) {
        return '<button type="button" class="ma-slot ma-slot-empty" disabled data-ma-explain="container_empty" aria-label="' + esc(t("空容器", "Empty container")) + '">·</button>';
      }
      if (item.kind === "oxygen") {
        const pickable = legal("consume");
        return '<button type="button" class="ma-slot ma-slot-oxygen' + (item.value === 3 ? " is-3" : "") + (pickable ? " is-pickable" : "")
          + '" data-ma-slot="' + index + '" data-ma-explain="container_oxygen" aria-label="' + esc(item.value + "xO2") + '"><span class="ma-slot-main">'
          + item.value + "xO₂</span><span class=\"ma-slot-sub\">💨</span></button>";
      }
      const known = typeof item.intact === "boolean";
      const knownClass = known ? (item.intact ? " is-known-ok" : " is-known-bad") : "";
      const pickable = (tg.abandon_slots || []).includes(index) || (tg.inspect || []).includes(index);
      return '<button type="button" class="ma-slot ma-slot-supply' + knownClass + (pickable ? " is-pickable" : "")
        + '" data-ma-slot="' + index + '" data-ma-explain="container_supply" aria-label="' + esc(t("补给品 区域 ", "Supply area ") + item.area) + '"><span class="ma-slot-main">📦'
        + item.area + '</span><span class="ma-slot-sub">' + (known ? (item.intact ? "✅" : "❌") : "?") + "</span></button>";
    }).join("");
  }

  function renderRoster() {
    const box = q("maRoster");
    if (!box || !view) return;
    const tg = targetsNow();
    box.innerHTML = (view.players || []).map((item) => {
      const index = nodeIndex(item.node);
      const status = item.returned ? t("已回基地", "back at base") : t("位置 #", "at #") + (index + 1);
      const meta = roleName(item.role) + " · " + status + " · 💨" + item.oxygen + " 📦" + item.supplies + " · " + t("空 ", "free ") + item.empty;
      const share = (tg.share || []).includes(item.player_id)
        ? '<button type="button" class="ma-btn ma-crew-share" data-ma-act="share" data-ma-partner="' + esc(item.player_id) + '" data-ma-explain="action_share">🤝 ' + esc(t("共享", "Share")) + "</button>"
        : "";
      return '<div class="ma-crew-card' + (item.player_id === view.current ? " is-current" : "") + (item.returned ? " is-returned" : "") + '">'
        + tokenHtml(item.player_id, "") + '<div class="ma-crew-body"><div class="ma-crew-name">' + esc(item.name)
        + (item.player_id === view.you ? " · " + t("你", "you") : "") + '</div><div class="ma-crew-meta">' + esc(meta) + "</div></div>" + share + "</div>";
    }).join("");
  }

  function renderRoundEnd() {
    const box = q("maRoundEnd");
    if (!box) return;
    if (!view || view.phase !== "round_end") { box.classList.add("hidden"); box.innerHTML = ""; return; }
    box.classList.remove("hidden");
    const summary = view.round_summary || { players: [], storms: 0 };
    const items = (summary.players || []).map((bucket) => {
      const item = player(bucket.player_id);
      const bits = [];
      if (bucket.gathered) bits.push(t("收集 ", "gathered ") + bucket.gathered);
      if (bucket.ogs) bits.push(t("启动 OGS ", "activated OGS ") + bucket.ogs);
      if (bucket.routes) bits.push(t("捷径 ", "routes ") + bucket.routes);
      if (bucket.replenished) bits.push(t("补氧 ", "refilled ") + bucket.replenished);
      if (bucket.storms) bits.push(t("遇到磁暴 ", "storms ") + bucket.storms);
      if (bucket.returned) bits.push(t("回到基地", "returned to base"));
      const text = bits.length ? bits.join(t("，", ", ")) : t("没有关键行动", "no key action");
      return '<li class="' + (bucket.player_id === view.you ? "is-me" : "") + '">' + esc((item ? item.name : bucket.player_id) + "：" + text) + "</li>";
    }).join("");
    const ready = view.ready || [];
    const mineReady = ready.includes(view.you);
    const canReady = legal("next_round");
    box.innerHTML = "<h4>" + esc(t("第 ", "Round ") + summary.round + t(" 轮小结", " summary")) + "</h4>"
      + '<ul class="ma-summary-list">' + items + "</ul>"
      + '<div class="ma-actions-row"><button type="button" class="ma-btn ma-btn-primary" data-ma-act="next_round" data-ma-explain="action_next_round"'
      + (canReady ? "" : " disabled") + ">" + esc(mineReady ? t("已确认，等待其他队员", "Ready, waiting for the crew") : t("下一轮", "Next round"))
      + '</button><span class="ma-pill">' + ready.length + " / " + (view.players || []).length + "</span></div>";
  }

  function outcomeText(outcome) {
    if (outcome === "success") return t("任务成功：完好补给品达标，全员安全返回。", "Mission accomplished: enough intact supplies and everyone made it home.");
    if (outcome === "rescue") return t("全员安全返回，但完好补给品没有达到目标，只能等待救援。", "Everyone made it home, but there are not enough intact supplies. You must wait for rescue.");
    return t("任务失败：有人在自己回合开始时没有氧气卡。", "Mission failed: someone started a turn without an oxygen card.");
  }

  function renderEnd() {
    const box = q("maEnd");
    if (!box) return;
    if (!view || !view.game_over || !view.result) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    box.classList.remove("hidden");
    const result = view.result;
    const rows = (result.players || []).map((item) => '<tr><td>' + esc(item.name) + "</td><td>" + esc(roleName(item.role))
      + "</td><td>" + item.supplies + "</td><td>" + item.intact + "</td><td>" + item.broken + "</td><td>"
      + item.oxygen_left + "</td><td>" + (item.returned ? "🚀" : "—") + "</td></tr>").join("");
    const confirmed = view.confirmed || [];
    const canConfirm = legal("confirm_end");
    const canAgain = legal("play_again");
    const actions = [];
    if (canConfirm) actions.push('<button type="button" class="ma-btn ma-btn-primary" data-ma-act="confirm_end" data-ma-explain="action_confirm">' + esc(t("确认结果", "Confirm results")) + "</button>");
    if (canAgain) actions.push('<button type="button" class="ma-btn ma-btn-primary" data-ma-act="play_again" data-ma-explain="action_play_again">' + esc(t("再来一局", "Play again")) + "</button>");
    actions.push('<span class="ma-pill">' + esc(t("已确认 ", "Confirmed ") + confirmed.length + " / " + (view.players || []).length) + "</span>");
    box.innerHTML = "<h4>" + esc(t("任务结算", "Mission result")) + '</h4><div class="ma-outcome ma-outcome-' + esc(result.outcome) + '">'
      + esc(outcomeText(result.outcome)) + '</div><div class="ma-pill" style="margin-bottom:6px">'
      + esc(t("完好补给品 ", "Intact supplies ") + result.intact_total + " / " + t("目标 ", "target ") + result.threshold
        + " · " + (result.difficulty === "expert" ? t("专家", "expert") : t("普通", "normal")))
      + '</div><table class="ma-table"><thead><tr><th>' + esc(t("队员", "Crew")) + "</th><th>" + esc(t("角色", "Role")) + "</th><th>📦</th><th>✅</th><th>❌</th><th>💨</th><th>🚀</th></tr></thead><tbody>"
      + rows + '</tbody></table><div class="ma-actions-row">' + actions.join("") + "</div>";
  }

  function logText(entry) {
    const item = entry.player ? player(entry.player) : null;
    const who = item ? item.name : "";
    const nodeName = entry.node != null && nodeById(entry.node) ? nodeMeta(nodeById(entry.node)).name : "";
    switch (entry.kind) {
      case "role_chosen": return who + t(" 选择了 ", " chose ") + roleName(entry.role);
      case "turn_start": return t("轮到 ", "Turn: ") + who;
      case "robot_move": return who + t(" 移动了机器人", " moved the robot");
      case "roll": return who + t(" 消耗 ", " used ") + entry.value + "xO₂ → " + (entry.dice || []).join("+") + " = " + entry.ap + " AP";
      case "reroll": return who + t(" 重掷 → ", " rerolled → ") + (entry.dice || []).join("+") + " = " + entry.ap + " AP";
      case "move": return who + t(" 移动到 ", " moved to ") + nodeName;
      case "gather": return who + t(" 收集了 ", " gathered ") + t("区域 ", "area ") + entry.area;
      case "activate_ogs": return who + t(" 启动了一台 OGS(⚙️)", " activated an OGS (⚙️)");
      case "develop_route": return who + t(" 修建了捷径(🟨)", " built a route (🟨)");
      case "abandon": return who + t(" 丢弃了区域 ", " abandoned an area ") + entry.area + t(" 补给品", " supply");
      case "share": return who + t(" 与 ", " shared with ") + (player(entry.partner) ? player(entry.partner).name : "") + t(" 共享容器", "");
      case "inspect": return who + t(" 检查了一个补给品", " inspected a supply");
      case "replenish": return who + t(" 补到一张 ", " drew ") + entry.value + "xO₂";
      case "storm": return who + t(" 抽到磁暴(⚡)，OGS 损坏", " drew a magnetic storm (⚡), the OGS broke");
      case "reshuffle": return t("弃牌堆洗回牌库", "Discard pile shuffled into the draw pile");
      case "board_rover": return who + t(" 坐上了月球车(🚙)", " boarded the rover (🚙)");
      case "returned": return who + t(" 回到了基地(🚀)", " returned to base (🚀)");
      case "end_turn": return who + t(" 结束回合", " ended the turn");
      case "confirm_end": return who + t(" 确认了结果", " confirmed the results");
      case "game_over": return outcomeText(entry.outcome);
      default: return entry.kind;
    }
  }

  function renderLog() {
    const list = q("maLogList");
    const summary = q("maLogSummary");
    if (!list || !view) return;
    if (summary) summary.textContent = t("任务日志", "Mission log");
    const entries = (view.log || []).slice(-MAX_LOG).reverse();
    list.innerHTML = entries.map((entry) => '<li class="' + (entry.player && entry.player === view.you ? "is-me" : "") + '">' + esc(logText(entry)) + "</li>").join("");
  }

  const MAX_LOG = 60;

  function syncTurnAttention() {
    const panel = document.getElementById("roomControlsPanel");
    if (!panel) return;
    const connected = typeof socket === "undefined" || !socket || socket.connected !== false;
    panel.classList.toggle("ma-your-turn", Boolean(myTurn() && connected));
  }

  function render() {
    if (!view) return;
    syncTurnAttention();
    renderStatus();
    renderRoles();
    renderTrack();
    renderTurn();
    renderContainers();
    renderRoster();
    renderRoundEnd();
    renderEnd();
    renderLog();
    if (hintWidget && hintWidget.isOpen()) hintWidget.refresh();
    if (explain && explain.isActive()) explain.refresh();
  }

  /* ---------------- hint ---------------- */

  function hintHtml() {
    if (!view) return "<p>" + t("等待任务开始。", "Waiting for the mission to start.") + "</p>";
    const items = [];
    const mine = me();
    const tg = targetsNow();
    if (view.game_over) {
      items.push([t("点「确认结果」", "Click Confirm results"), t("所有人确认后才会出现「再来一局」。", "Play Again appears after everyone confirms.")]);
      items.push([t("看结算表", "Read the result table"), t("它列出每个人带回的补给品和完好数量。", "It lists each crew member's supplies and intact count.")]);
    } else if (view.phase === "roles") {
      items.push([t("先选角色", "Pick a role first"), legal("choose_role")
        ? t("老兵和大力士最稳，机械师和发明家能让 OGS 和捷径更便宜。", "Veteran and Carrier are steady picks. Mechanic and Inventor make OGS and routes cheaper.")
        : t("等其他人选完就开始。", "The mission starts once everyone has chosen.")]);
    } else if (view.phase === "round_end") {
      items.push([t("看轮次小结，再点「下一轮」", "Read the round summary, then click Next round"), t("小结告诉你谁收集了补给品、谁补了氧、有没有磁暴。", "It shows who gathered supplies, who refilled and whether a storm hit.")]);
    } else if (!myTurn()) {
      const current = player(view.current);
      items.push([t("等 ", "Wait for ") + (current ? current.name : ""), t("趁这时看队友的氧气卡数量，快断氧的人要优先共享。", "Check the crew's oxygen counts. Anyone about to run out needs a share first.")]);
      items.push([t("规划回家路线", "Plan the walk home"), t("启动 OGS 和丢弃补给品会让轨道变长。", "Activating an OGS or abandoning a supply lengthens the track.")]);
    } else if (view.turn.stage === "robot") {
      items.push([t("先移动机器人", "Move the robot first"), t("别让机器人压住你准备收集的补给品。", "Keep the robot off a supply chip you plan to gather.")]);
    } else if (view.turn.stage === "oxygen") {
      const oxygen = mine ? mine.containers.filter((item) => item && item.kind === "oxygen") : [];
      const three = oxygen.find((item) => item.value === 3);
      const two = oxygen.find((item) => item.value === 2);
      items.push([t("选一张氧气卡", "Choose an oxygen card"), three && two
        ? t("要去远处或启动 OGS 就用 3xO2，只在附近收集就用 2xO2，把 3xO2 留给关键回合。", "Use 3xO2 when heading far out or activating an OGS. Use 2xO2 for a short turn and save the 3xO2.")
        : t("你只剩一种氧气卡可选，用它掷骰。", "Only one kind of card is left, so use it and roll.")]);
    } else if (view.turn.stage === "replenish") {
      const risk = typeof view.deck.storm_chance === "number" ? Math.round(view.deck.storm_chance * 100) : 0;
      items.push([t("决定抽不抽", "Decide whether to draw"), t("下一张抽到磁暴的概率约 ", "The chance of a magnetic storm on the next draw is about ") + risk + "%."
        + (risk > 30 ? t("风险偏高，抽一张就停。", " That is high, so take one card and stop.") : t("风险不高，可以抽到容器装满或够用为止。", " That is low, so draw until you have enough."))]);
      items.push([t("留一张备用", "Keep a spare card"), t("手里至少有一张氧气卡，抽到磁暴才不会断氧。", "With at least one card in hand a storm will not strand you.")]);
    } else {
      const home = mine ? nodeIndex(mine.node) : 0;
      const cards = mine ? mine.containers.filter((item) => item && item.kind === "oxygen") : [];
      if (!cards.length) {
        items.push([t("立刻补氧或回基地", "Refill now or get back to base"), t("你手里没有下一回合的氧气卡。站在 OGS 上补氧，或者直接走回基地。", "You have no oxygen card for next turn. End on an OGS to refill, or walk back to base.")]);
      }
      if ((tg.gather || []).length) {
        items.push([t("收集相邻的补给品", "Gather the adjacent supply"), t("原位换成空标记，区域越远完好率越高。", "It leaves a collected chip behind, and farther areas hold more intact supplies.")]);
      }
      if (cards.length <= 1 && (tg.activate_ogs || []).length) {
        items.push([t("启动一台 OGS", "Activate an OGS"), t("只剩一张氧气卡时，先把补氧点准备好再深入。", "With one card left, set up a refill point before going deeper.")]);
      }
      if ((tg.activate_ogs || []).length && cards.length > 1 && view.supply_left.ogs > 0 && home >= 2) {
        items.push([t("在回去的路上放 OGS", "Place an OGS on the way back"), t("全队都能用，但轨道会多一格。", "The whole crew can use it, though the track gets one chip longer.")]);
      }
      items.push([t("盯着回家的路", "Watch the walk home"), t("你在第 ", "You are at chip ") + (home + 1) + t(" 格，回家大约要 ", ", about ") + home + t(" 步。行动点不够回家时就往回走。", " moves from base. Head back when your AP no longer cover the trip.")]);
      if (view.rover && !view.rover.rider && mine && nodeIndex(mine.node) >= view.track.length - 4) {
        items.push([t("考虑坐月球车", "Consider the rover"), t("上车后每 1 AP 能走 2 格，回基地快一倍。", "On the rover each AP moves 2 chips, twice as fast.")]);
      }
    }
    return '<ol class="ma-hint-list">' + items.map((entry) => "<li><strong>" + esc(entry[0]) + "</strong>" + t("：", ": ") + esc(entry[1]) + "</li>").join("") + "</ol>";
  }

  /* ---------------- floating tips ---------------- */

  function showTip(text, anchor) {
    const tip = q("maTip");
    if (!tip || !text) return;
    tip.textContent = text;
    tip.classList.remove("hidden");
    const rect = anchor.getBoundingClientRect();
    const width = tip.offsetWidth;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.top - tip.offsetHeight - 6;
    if (top < 8) top = rect.bottom + 6;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
    clearTimeout(tipTimer);
    tipTimer = setTimeout(hideTip, 3000);
  }

  function hideTip() {
    const tip = q("maTip");
    if (tip) tip.classList.add("hidden");
    clearTimeout(tipTimer);
  }

  /* ---------------- state sync ---------------- */

  function showTable(on) {
    const lobby = byId("Lobby");
    const game = byId("Game");
    if (lobby) lobby.classList.toggle("hidden", on);
    if (game) game.classList.toggle("hidden", !on);
  }

  function resetState() {
    const panel = document.getElementById("roomControlsPanel");
    if (panel) panel.classList.remove("ma-your-turn");
    view = null;
    busy = false;
    flashText = "";
    lastVersion = "";
    closePopover();
    hideTip();
    if (help) help.close();
    if (explain) explain.exit();
    if (hintWidget) hintWidget.close();
    showTable(false);
  }

  function renderState(data) {
    if (!data || data.game_type !== GAME_ID || !data.view) return;
    if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
      && currentRoomState.room_id !== data.room_id) return;
    const versionKey = data.room_id + ":" + data.state_version;
    if (versionKey !== lastVersion) {
      lastVersion = versionKey;
      closePopover();
      hideTip();
    }
    view = data.view;
    busy = false;
    clearTimeout(busyTimer);
    showTable(true);
    render();
    if (view.game_over && !gameOverNotified) {
      gameOverNotified = true;
      if (typeof dismissRoomControlsSoon === "function") dismissRoomControlsSoon();
    } else if (!view.game_over) {
      gameOverNotified = false;
    }
  }

  function syncRoom(room) {
    const on = !!room && room.game_type === GAME_ID && room.status !== "lobby";
    if (!on) {
      closePopover();
      hideTip();
    }
    showTable(on);
    if (typeof window.updateMoonAdventureConfigUI === "function") window.updateMoonAdventureConfigUI();
  }

  /* ---------------- events ---------------- */

  function handleAction(node) {
    const act = node.dataset.maAct;
    if (act === "move" || act === "gather" || act === "activate_ogs" || act === "develop_route") {
      send({ type: act, target: Number(node.dataset.maNode) });
    } else if (act === "abandon_menu") {
      openAbandonMenu(Number(node.dataset.maNode), node);
    } else if (act === "abandon") {
      send({ type: "abandon", slot: Number(node.dataset.maSlot), target: Number(node.dataset.maNode) });
    } else if (act === "inspect") {
      send({ type: "inspect", slot: Number(node.dataset.maSlot) });
    } else if (act === "consume") {
      send({ type: "consume", slot: Number(node.dataset.maSlot) });
    } else if (act === "share") {
      closePopover();
      openShareDialog(node.dataset.maPartner);
    } else if (act === "robot_move") {
      send({ type: "robot_move", direction: node.dataset.maDirection, steps: Number(node.dataset.maSteps) });
    } else if (act === "reroll" || act === "end_turn" || act === "draw_oxygen" || act === "stop_replenish" || act === "next_round" || act === "confirm_end") {
      send({ type: act });
    } else if (act === "play_again") {
      if (typeof socket !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState) {
        socket.emit("room:start", { room_id: currentRoomState.room_id });
      }
    }
  }

  function onPanelClick(event) {
    const action = event.target.closest("[data-ma-act]");
    if (action) { handleAction(action); return; }
    const role = event.target.closest("[data-ma-role]");
    if (role && !role.disabled) { send({ type: "choose_role", role: role.dataset.maRole }); return; }
    const chip = event.target.closest("[data-ma-node]");
    if (chip) { openNodePopover(Number(chip.dataset.maNode), chip); return; }
    const slot = event.target.closest("[data-ma-slot]");
    if (slot && !slot.disabled) { openSlotPopover(Number(slot.dataset.maSlot), slot); return; }
  }

  function init() {
    const panel = byId("Panel");
    if (!panel) return;

    if (typeof window.obgCreateHelp === "function") help = window.obgCreateHelp(HELP);
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        title: { zh: "提示", en: "Hint" },
        render: () => hintHtml(),
      });
    }
    if (typeof window.obgCreateExplain === "function") {
      explain = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-ma-explain",
        button: byId("ExplainBtn"),
        explanations: EXPLANATIONS,
        bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "HintBtn", "#" + PREFIX + "ExplainBtn"],
        root: () => byId("Panel"),
      });
    }

    panel.addEventListener("pointerdown", (event) => {
      pressPoint = { x: event.clientX, y: event.clientY };
    }, true);

    panel.addEventListener("click", (event) => {
      if (pressPoint && Math.hypot(event.clientX - pressPoint.x, event.clientY - pressPoint.y) > 12) {
        pressPoint = null;
        return;
      }
      pressPoint = null;
      onPanelClick(event);
    });

    // The popover lives on document.body, so its buttons need their own listener.
    document.addEventListener("click", (event) => {
      const action = event.target.closest && event.target.closest(".ma-popover [data-ma-act]");
      if (action) handleAction(action);
    });

    document.addEventListener("pointerdown", (event) => {
      if (!popover) return;
      if (popover.contains(event.target)) return;
      if (event.target.closest && event.target.closest("[data-ma-node], [data-ma-slot]")) return;
      closePopover();
    }, true);

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && popover) closePopover();
    });

    document.addEventListener("obg:help-lang", () => { if (view) render(); });

    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType && event.pointerType !== "mouse") return;
      const target = event.target.closest("[data-ma-tip]");
      if (target && !target.closest("button")) showTip(target.dataset.maTip, target);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.pointerType && event.pointerType !== "mouse") return;
      hideTip();
    });
    panel.addEventListener("click", (event) => {
      const target = event.target.closest("[data-ma-tip]");
      if (target && !target.closest("button")) showTip(target.dataset.maTip, target);
    });

    const hintBtn = byId("HintBtn");
    const helpBtn = byId("HelpBtn");
    const explainBtn = byId("ExplainBtn");
    if (hintBtn) hintBtn.addEventListener("click", () => hintWidget && hintWidget.open());
    if (helpBtn) helpBtn.addEventListener("click", () => help && help.open());
    if (explainBtn) explainBtn.addEventListener("click", () => explain && explain.toggle());

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (view) { renderTrack(); closePopover(); } }, 120);
    });

    window.renderMoonAdventureGameState = renderState;
    window.showMoonAdventureHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      if (!visible) resetState();
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.getMoonAdventureConfig = () => {
      const difficulty = q("moonAdventureDifficulty");
      const roleMode = q("moonAdventureRoleMode");
      return {
        difficulty: difficulty ? difficulty.value : "normal",
        role_mode: roleMode ? roleMode.value : "draft",
      };
    };
    window.updateMoonAdventureConfigUI = () => {
      const box = q("moonAdventureConfigBox");
      if (!box) return;
      const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
      const show = !!room && typeof currentGameType !== "undefined" && currentGameType === GAME_ID && room.status === "lobby";
      box.classList.toggle("hidden", !show);
      box.setAttribute("aria-hidden", String(!show));
      const difficulty = q("moonAdventureDifficulty");
      const roleMode = q("moonAdventureRoleMode");
      const config = room && room.game_config ? room.game_config : {};
      if (show && difficulty && ["normal", "expert"].includes(config.difficulty)) difficulty.value = config.difficulty;
      if (show && roleMode && ["draft", "random"].includes(config.role_mode)) roleMode.value = config.role_mode;
    };

    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", () => {
        if (busy) {
          busy = false;
          clearTimeout(busyTimer);
          flash("操作未生效，请重试。", "That action did not go through. Try again.");
          render();
        }
      });
    }
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) {
      renderState(lastGameStatePayload);
    }
    window.updateMoonAdventureConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
