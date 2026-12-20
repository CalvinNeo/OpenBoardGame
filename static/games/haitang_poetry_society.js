(function () {
  "use strict";

  const GAME_ID = "haitang_poetry_society";
  const PREFIX = "haitangPoetrySociety";
  const ATTR = "data-hps-explain";
  const SEAT_COLORS = ["#c2413b", "#2f7fd1", "#2f9e62", "#d99a1c"];
  const RES = { coins: "💰", ink: "🖋️", nature: "🌿", human: "🏮", world: "🏙️" };
  const RES_KEYS = ["coins", "ink", "nature", "human", "world"];
  const INSP_KEYS = ["nature", "human", "world"];
  const STAGES = {
    setup: ["开局设置", "Setup"],
    visit: ["拜访", "Visit"],
    dispatch: ["游园派遣", "Dispatch"],
    gather: ["诗会", "Poetry gathering"],
    round_over: ["轮末结算", "Round review"],
    final_review: ["终局计分", "Final scoring"],
    game_over: ["游戏结束", "Game over"],
  };
  const HELP_FIGURES = {
    desktop: "/static/assets/haitang_poetry_society/help_desktop.png?v=3",
    mobile: "/static/assets/haitang_poetry_society/help_mobile.png?v=3",
    mobileCards: "/static/assets/haitang_poetry_society/help_mobile_cards.png?v=3",
    mobilePlayers: "/static/assets/haitang_poetry_society/help_mobile_players.png?v=3",
  };

  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const el = (id) => document.getElementById(id);
  const text = (zh, en) => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? en : zh);
  const figures = (alt) => `<figure class="hps-help-figure hps-help-desktop"><img src="${HELP_FIGURES.desktop}" alt="${escape(alt)}"></figure>`
    + `<div class="hps-help-mobile"><figure class="hps-help-figure"><img src="${HELP_FIGURES.mobile}" alt="${escape(alt)}"></figure>`
    + `<figure class="hps-help-figure"><img src="${HELP_FIGURES.mobileCards}" alt="${escape(alt)}"></figure>`
    + `<figure class="hps-help-figure"><img src="${HELP_FIGURES.mobilePlayers}" alt="${escape(alt)}"></figure></div>`;

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "红楼梦：海棠诗社", en: "Haitang Poetry Society" },
    basic: {
      win: {
        zh: "游戏共进行四轮，四轮结束后总分最高的人夺魁。分数来自完成诗词、诗会名次、交情 5 级的终局分、书籍卡的终局计分，以及剩余资源每 5 个换 1 分。",
        en: "The game lasts four rounds and the highest total wins. Points come from completed poems, poetry gathering ranks, level-5 friendships, endgame book cards, and one point per five leftover resources.",
      },
      turn: {
        zh: "轮到你时，先派一个棋子去一个地点并执行那里的效果，再做任意多个快速行动，比如买笔墨、换灵感、打书籍卡、作诗，最后结束回合。",
        en: "On your turn, dispatch one meeple to a location and take its effect, then take any number of quick actions such as buying ink, trading for inspiration, playing a book card or composing a poem, and end your turn.",
      },
      key: {
        zh: "交情到 3 级每轮准备阶段都有赠礼，到 5 级独占终局分。作诗要凑齐灵感和笔墨，诗会上只有切题的高品级诗词才能拿到好名次。",
        en: "Friendship level 3 pays a gift every prepare phase and level 5 takes exclusive endgame points. Composing needs the right inspirations and ink, and only on-theme, high-grade poems earn a good rank at the gathering.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>游戏共四轮，每轮依次进行准备、拜访、游园派遣和诗会四个阶段。</p><ol><li><strong>准备</strong>：每人抽 1 张书籍卡。交情达到 3 级的中立角色会在这个阶段送来赠礼。</li><li><strong>拜访</strong>：按顺位每人选 1 位本轮还没人拜访的中立角色，交情加 1，立刻拿到拜访奖励，并得到这位中立角色的立牌。没被选中的中立角色会去本轮对应的地点闲逛。</li><li><strong>游园派遣</strong>：轮流行动。轮到你时先派 1 个棋子去 1 个地点，再做任意多个快速行动，然后结束回合。</li><li><strong>诗会</strong>：按顺位每人可以提交 1 首已完成的诗词，然后按本轮主题排名并发放奖励。</li></ol><p>可以派遣的棋子包括本轮拜访到的中立角色立牌、你的主角和丫鬟。必须先把中立角色立牌全部派出去，才能派主角和丫鬟。每个棋子每轮只能派一次，全部派完并结束回合后，你这一轮就不再行动。</p>",
          en: "<p>The game lasts four rounds. Every round has four phases: prepare, visit, dispatch, and the poetry gathering.</p><ol><li><strong>Prepare</strong>: draw one book card. Every neutral at friendship 3 or higher sends a gift.</li><li><strong>Visit</strong>: in turn order, pick one neutral nobody has visited this round. Your friendship rises by 1, you take the visit bonus at once, and you take that neutral's standee. Neutrals nobody picked wander to the location assigned for the round.</li><li><strong>Dispatch</strong>: take turns. Dispatch one meeple to one location, take any number of quick actions, then end your turn.</li><li><strong>Poetry gathering</strong>: in turn order everyone may submit one completed poem, then the poems are ranked against the round's theme.</li></ol><p>Your meeples are the neutral standee you visited, your hero, and your maid. You must dispatch every neutral standee before the hero or a maid. Each meeple moves once per round. Once all your meeples are out and you end your turn, you are done for the round.</p>",
        },
      },
      {
        id: "locations",
        label: { zh: "地点", en: "Locations" },
        html: {
          zh: "<p>地图上有五个地点，每个地点的空格数有限，先到先得。棋子进到地点后立刻执行该地点的效果。</p><ul><li>海棠诗社（📖）：从展示区取 1 张诗词卡，按卡面左上角的铜钱价格付钱。展示区里的四张仙品诗词不能取走，只能在作诗时直接完成。</li><li>荣国府（🏮）：三选一。领月例得 3 铜钱（💰）。登门问候得 1 铜钱，并让自己交情最低的一位中立角色交情加 1。第 2 轮起可以花 7 铜钱解锁第二个丫鬟，解锁后当轮就能派遣。</li><li>大观园（🌿）：获得 2 个自然灵感（🌿），或者 1 个自然灵感加 1 笔墨（🖋️）。</li><li>宁国府（🎎）：获得 2 个人情往来灵感（🏮），或者 1 个人情往来灵感加 1 铜钱。</li><li>长街（🏙️）：付 2 铜钱得 2 个世俗灵感（🏙️），付 1 铜钱得 1 个世俗灵感，或者付 1 笔墨得 2 个世俗灵感。</li></ul>",
          en: "<p>There are five locations and each has a limited number of slots, first come first served. A meeple takes the location's effect as soon as it arrives.</p><ul><li>Haitang Poetry Society (📖): take one poem card from the display and pay the coin price printed at its top left. The four immortal-grade poems on display cannot be taken, they can only be completed while composing.</li><li>Rongguo Mansion (🏮): choose one. Collect the stipend for 3 coins (💰). Pay a visit for 1 coin and +1 friendship with your lowest-friendship neutral. From round 2 you may pay 7 coins to unlock your second maid, who can be dispatched right away.</li><li>Grand View Garden (🌿): gain 2 Nature inspiration (🌿), or 1 Nature inspiration plus 1 Ink (🖋️).</li><li>Ningguo Mansion (🎎): gain 2 Social inspiration (🏮), or 1 Social inspiration plus 1 Coin.</li><li>Long Street (🏙️): pay 2 coins for 2 Worldly inspiration (🏙️), pay 1 coin for 1 Worldly inspiration, or pay 1 Ink for 2 Worldly inspiration.</li></ul>",
        },
      },
      {
        id: "friendship",
        label: { zh: "交情", en: "Friendship" },
        html: {
          zh: "<p>五位中立角色是贾探春、妙玉、贾惜春、李纨和王熙凤。每位角色有一条 0 到 5 级的交情轨，每位玩家在每位角色上各有一条。开局时每人选 2 位中立角色各加 1 点交情，每轮拜访可以再加 1 点。</p><p>交情到 3 级后，每轮准备阶段都会收到这位角色的赠礼。5 级是独占的，一位角色的 5 级只会属于一位玩家，达成后立刻锁定，并在终局提供这位角色的终局分。</p><p>派丫鬟或主角去某个地点时，可以顺便和同一地点闲逛的中立角色交游，按当前交情等级拿这位角色的交游奖励。派主角时还可以和同一地点里其他玩家的主角交游，双方都得到主动方版图上的交游奖励，主动方额外得到当前轮次减 1 的分数。中立角色立牌本身不能交游。</p>",
          en: "<p>The five neutral characters are Jia Tanchun, Miaoyu, Jia Xichun, Li Wan, and Wang Xifeng. Each has a friendship track from 0 to 5, and every player has a position on each track. At setup you raise two different neutrals by 1, and every visit raises one more.</p><p>At friendship 3 a neutral sends a gift in every prepare phase. Level 5 is exclusive: only one player can hold it per neutral, it locks as soon as it is reached, and it pays that neutral's endgame points.</p><p>When you dispatch a maid or your hero, you may socialise with a neutral wandering at that location and take that neutral's reward for your current friendship tier. Your hero may instead socialise with another player's hero at the same location: both players take the initiator's printed reward, and the initiator also scores the current round number minus 1. Neutral standees never socialise.</p>",
        },
      },
      {
        id: "poems",
        label: { zh: "诗词", en: "Poems" },
        html: {
          zh: "<p>作诗是快速行动，每回合限一次。支付诗词卡上的灵感和笔墨后，这首诗进入你的诗册，你立刻得到卡面右上角的分数和卡面下方的奖励。仙品诗词也可以在作诗时直接完成，要求更高，而且整局每人只能完成一首仙品。</p><p>诗词有呆（🪨）、疯（🔥）、魔（⚡）、仙（🪷）四个品级，品级顺序是魔高于疯、疯高于呆。仙品不能参加诗会。每首诗属于咏物（🌺）、怀古（🏯）、抒情（💧）三类之一。</p><p>前三轮每轮有一个诗会主题，第四轮不设题。排名先看是否切题，不切题的诗词排在所有切题诗词之后，然后比品级，最后比卡面分数，仍然相同则顺位靠前的人优先。第一名得 4 分和 3 铜钱，第二名得 3 分和 2 铜钱，第三名得 2 分和 1 铜钱，第四名得 1 分。没有提交诗词的人没有名次。每首诗只能提交一次。</p>",
          en: "<p>Composing is a quick action, once per turn. Pay the inspirations and ink printed on the poem card and it enters your album. You immediately score the points at its top right and take the reward at the bottom. Immortal-grade poems on display can also be completed while composing: they cost more, and each player may complete only one per game.</p><p>Poems come in four grades: Dull (🪨), Wild (🔥), Devilish (⚡), and Immortal (🪷). Devilish beats Wild and Wild beats Dull. Immortal poems cannot be submitted to the gathering. Every poem belongs to one of three categories: Objects (🌺), History (🏯), or Lyric (💧).</p><p>Rounds 1 to 3 each have a theme, and round 4 has no theme. Ranking checks the theme first, so off-theme poems rank below every on-theme poem, then the grade, then the printed points, and ties go to the earlier seat. First place scores 4 points and 3 coins, second 3 points and 2 coins, third 2 points and 1 coin, fourth 1 point. Players who submit nothing get no rank. Each poem can be submitted once.</p>",
        },
      },
      {
        id: "books",
        label: { zh: "书籍与行动", en: "Books" },
        html: {
          zh: "<p>轮到自己时可以先做任意多个快速行动，再派遣或结束回合。</p><ul><li>买笔墨：付 3 铜钱得 1 笔墨，史湘云只需 2 铜钱。</li><li>换灵感：付 1 笔墨得任意 1 个灵感。</li><li>卖书：弃 1 张手牌里的书籍卡，得 1 铜钱。</li><li>打书籍卡：满足卡上的免费条件就不花笔墨，否则支付卡上的笔墨。打出后卡牌留在面前。</li><li>作诗：每回合一次。</li></ul><p>书籍卡分四类。立即类在打出时结算一次。持续类在之后的每轮准备阶段生效，或者持续减少作诗和取卡的费用。终局计分类在四轮结束后计分。四位主角各有一个小专长和自己的交游奖励，开局时按顺位补偿铜钱和笔墨。</p>",
          en: "<p>On your own turn you may take any number of quick actions before you dispatch or end the turn.</p><ul><li>Buy ink: pay 3 coins for 1 Ink. Shi Xiangyun pays 2 coins.</li><li>Trade for inspiration: pay 1 Ink for any 1 inspiration.</li><li>Sell a book: discard a book card from your hand for 1 coin.</li><li>Play a book card: free if you meet its condition, otherwise pay its ink cost. Played cards stay face up in front of you.</li><li>Compose a poem: once per turn.</li></ul><p>Book cards come in four kinds. Instant cards resolve once when played. Ongoing cards pay out in every later prepare phase or permanently reduce composing and card-taking costs. Endgame cards score after round four. Each hero has one small specialty and a socialising reward, and seats receive starting coins and ink by turn order.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "终局计分", en: "Scoring" },
        html: {
          zh: "<p>四轮结束后按下面四项相加，总分最高的人夺魁。</p><table><thead><tr><th>来源</th><th>分数</th></tr></thead><tbody><tr><td>游戏过程中</td><td>完成诗词的卡面分、诗会名次分、主角交游分、卡牌奖励分</td></tr><tr><td>交情 5 级</td><td>每位达成 5 级的中立角色给终局分，李纨 7 分，探春和妙玉 6 分，惜春和熙凤 5 分</td></tr><tr><td>书籍卡</td><td>打出的终局计分书籍卡</td></tr><tr><td>剩余资源</td><td>铜钱、笔墨和三种灵感合计，每 5 个换 1 分</td></tr></tbody></table>",
          en: "<p>After round four add the four rows below. The highest total wins.</p><table><thead><tr><th>Source</th><th>Points</th></tr></thead><tbody><tr><td>During play</td><td>Printed poem points, gathering ranks, hero socialising, card rewards</td></tr><tr><td>Friendship level 5</td><td>Each neutral at level 5 pays its endgame value: Li Wan 7, Tanchun and Miaoyu 6, Xichun and Xifeng 5</td></tr><tr><td>Book cards</td><td>Played endgame book cards</td></tr><tr><td>Leftover resources</td><td>Coins, ink, and all three inspirations combined, 1 point per 5</td></tr></tbody></table>",
        },
      },
      {
        id: "screen",
        label: { zh: "界面位置", en: "Screen" },
        html: {
          zh: `<p>下图里的编号对应下面的说明。电脑上所有区域在一张图里，手机上按棋盘、诗词、玩家三个区分成三张图。</p>${figures("界面各区域的编号图")}<ol class="hps-help-legend"><li>顶部状态条，显示轮次、阶段、本轮诗会主题和现在轮到谁。</li><li>阶段面板，开局设置、拜访、诗会、轮末结算和终局计分都出现在这里。</li><li>我的棋子，轮到你时先在这里选棋子，再去下面的地点选行动，右边是结束回合。</li><li>地点区，五个地点各自的空格、闲逛的中立角色和可以执行的地点行动。海棠诗社卡片里直接列出可以取的诗词。</li><li>诗词展示区，海棠诗社可以取走的诗词卡和四张仙品。</li><li>手牌与快速行动，手牌里的诗词卡和书籍卡，以及买笔墨、换灵感等按钮。</li><li>玩家区，每位玩家的资源、交情、诗册和得分。</li><li>记录，可以展开查看本局已经发生的事。</li><li>分区切换，只在手机上出现，用来在棋盘、诗词和玩家三块之间切换。电脑上三块同时显示，没有这一项。</li></ol>`,
          en: `<p>The numbers in the pictures below match this list. On a computer every area is in one picture. On a phone there are three pictures, one each for the Board, Poems, and Players sections.</p>${figures("Numbered map of the screen")}<ol class="hps-help-legend"><li>The status strip: round, phase, the round's theme, and whose turn it is.</li><li>The phase panel: setup, visiting, the gathering, round review, and final scoring all appear here.</li><li>Your meeples: pick a meeple here, then choose an action at a location below. End Turn sits on the right.</li><li>The locations: slots, wandering neutrals, and the actions you can take at each place. The Poetry Society card lists the poems you can take directly.</li><li>The poem display: cards you can take at the Poetry Society and the four immortal poems.</li><li>Your hand and quick actions: poem and book cards in hand, plus buttons such as buy ink and trade for inspiration.</li><li>The players area: resources, friendship, album, and score for everyone.</li><li>The log: expand it to read what has happened so far.</li><li>The section switch, shown on phones only: it moves between Board, Poems, and Players. On a computer all three are visible at once, so there is no item 9.</li></ol>`,
        },
      },
    ],
  };

  const explanations = {
    board: {
      zh: "牌桌。上方是状态条和阶段面板，左侧依次是你的棋子、五个地点、诗词展示区和手牌，右侧是所有玩家。手机上用分区按钮在这三块之间切换。",
      en: "The table. The status strip and phase panel sit on top. On the left are your meeples, the five locations, the poem display, and your hand. All players are listed on the right. On phones, the section buttons switch between those three blocks.",
    },
    tabs: {
      zh: "分区切换，只在手机上出现。棋盘放你的棋子和五个地点，诗词放展示区、仙品和手牌，玩家放所有人的状态。电脑上三块同时显示，不需要切换。",
      en: "Section switch, shown on phones only. Board holds your meeples and the five locations, Poems holds the display, the immortal poems, and your hand, and Players holds everyone's status. On a computer all three are visible at once.",
    },
    hint: {
      zh: "提示。告诉你现在可以做什么、当前局势下先做哪一步，以及这么做的理由。",
      en: "Hint. Shows what you can do now, which step matters most in the current situation, and why.",
    },
    top: {
      zh: "状态条。显示当前是第几轮、哪个阶段、本轮诗会的主题，以及现在轮到谁行动。",
      en: "The status strip. It shows the round, the phase, the round's gathering theme, and whose turn it is.",
    },
    theme: {
      zh: "本轮诗会的主题。提交切合主题的诗词会排在所有不切题的诗词之前。前三轮各有一个主题，第四轮不设题。",
      en: "This round's gathering theme. On-theme poems rank above every off-theme poem. Rounds 1 to 3 have a theme and round 4 has none.",
    },
    locations: {
      zh: "地点区。每个地点的空格有限，棋子进去后立刻执行这个地点的效果。必须先把中立角色立牌派出去，才能派主角和丫鬟。",
      en: "The locations. Each has limited slots and a meeple takes the location's effect on arrival. Every neutral standee must be dispatched before the hero or a maid.",
    },
    display: {
      zh: "诗词展示区。海棠诗社展示五张可以取走的诗词卡和四张仙品。取卡要付卡面左上角的铜钱，仙品不能取走，只能在作诗时完成。",
      en: "The poem display. The Poetry Society shows five poem cards you can take and four immortal poems. Taking a card costs the coins at its top left, and immortal poems cannot be taken, only completed while composing.",
    },
    xian: {
      zh: "仙品诗词。不能在海棠诗社取走，也不能参加诗会，只能在自己的回合作诗时直接完成。整局每人只能完成一首仙品。",
      en: "Immortal-grade poems. They cannot be taken at the Poetry Society or submitted to the gathering. You complete one while composing on your own turn, and only one per player per game.",
    },
    me: {
      zh: "你的棋子区。轮到你时先在这里选一个棋子，再去下面的地点选一个行动。右边是结束回合。",
      en: "Your meeples. On your turn pick a meeple here, then choose an action at a location below. End Turn sits on the right.",
    },
    hand: {
      zh: "你的手牌。上半是诗词卡，点开可以作诗；下半是书籍卡，点开可以打出或卖掉。下面是快速行动。",
      en: "Your hand. Poem cards are on top: tap one to compose it. Book cards are below: tap one to play or sell it. Quick actions sit underneath.",
    },
    meeple: {
      zh: "可以派遣的棋子。每个棋子每轮只能派一次。带勾的是已经派出去的，被灰掉的是现在还不能派的。",
      en: "Meeples you can dispatch. Each moves once per round. A check mark means it is already out, and greyed ones cannot move yet.",
    },
    quick: {
      zh: "快速行动。轮到你时可以不限次数地执行：买笔墨、用笔墨换灵感、打书籍卡、作诗。作诗每回合只能一次。",
      en: "Quick actions. On your turn you may use them as often as you like: buy ink, trade ink for inspiration, play a book card, or compose a poem. Composing is limited to once per turn.",
    },
    end_turn: {
      zh: "结束回合。每个回合要先派一个棋子才能结束。如果所有地点都满了、没有任何能派的行动，也可以直接结束。全部棋子派完后结束回合，你这一轮就不再行动。",
      en: "End Turn. You must dispatch one meeple before ending the turn. If every location is full and no dispatch is possible, you may end the turn directly. Once every meeple is out, ending the turn finishes your round.",
    },
    players: {
      zh: "玩家区。每位玩家依次显示名字、主角、资源、交情、诗册、已打出的书籍卡和当前得分。",
      en: "The players area. Each row shows the name, hero, resources, friendship, album, played book cards, and current score.",
    },
    log: {
      zh: "本局的公开记录。展开后可以看到拜访、派遣、作诗和诗会的结果。",
      en: "The public log. Expand it to read visits, dispatches, composed poems, and gathering results.",
    },
    setup: {
      zh: "开局设置。选一位还没有人选的主角，再选两位不同的中立角色各加 1 点交情。",
      en: "Setup. Pick a hero nobody has taken yet, then pick two different neutrals to raise by 1 friendship each.",
    },
    visit: {
      zh: "拜访阶段。按顺位每人选一位本轮还没人拜访的中立角色，交情加 1，立刻拿到拜访奖励，并得到这位中立角色的立牌。",
      en: "The visit phase. In turn order each player picks a neutral nobody has visited this round, gains 1 friendship, takes the visit bonus, and takes that neutral's standee.",
    },
    gather: {
      zh: "诗会阶段。可以提交一首已经完成、还没提交过的诗词，也可以不提交。仙品诗词不能提交。",
      en: "The poetry gathering. You may submit one completed poem that has not been submitted before, or pass. Immortal-grade poems cannot be submitted.",
    },
    review: {
      zh: "轮末结算。显示本轮诗会的排名和奖励，所有玩家确认后才会进入下一轮。",
      en: "The round review. It shows this round's gathering ranking and rewards. The game continues only after every player confirms.",
    },
    final: {
      zh: "终局计分。把游戏过程中的分数、交情 5 级的终局分、书籍卡终局分和剩余资源分相加，总分最高的人夺魁。所有玩家确认后可以在 Room Control 里 Play Again。",
      en: "Final scoring. Points during play, level-5 friendship, endgame book cards, and leftover resources are added up. The highest total wins. After everyone confirms, use Play Again in Room Control.",
    },
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function" || typeof window.obgCreateHint !== "function") return;
    if (typeof socket === "undefined") return;
    const panel = el(PREFIX + "Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let C = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let selectedMeeple = null;
    let selectedCard = null;
    let socialPick = {};
    let setupPick = { hero: null, neutrals: [] };
    let logOpen = false;
    let activeTab = "board";

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-hps-explain",
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: el(PREFIX + "ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });
    const hintWidget = window.obgCreateHint({
      gameId: GAME_ID,
      button: el(PREFIX + "HintBtn"),
      title: { zh: "提示", en: "Hint" },
      render: () => hintRender(),
    });

    // ------------------------------------------------------------- helpers
    const me = () => (view ? view.players.find((member) => member.player_id === view.you) || null : null);
    const playerById = (id) => (view ? view.players.find((member) => member.player_id === id) || null : null);
    const nameOf = (id) => (playerById(id) || {}).name || "Player";
    const can = (kind) => !busy && !!view && view.legal_actions.includes(kind);
    const dot = (seat) => `<span class="hps-dot" style="--hps-dot:${SEAT_COLORS[(seat || 0) % SEAT_COLORS.length]}" aria-hidden="true"></span>`;
    const stageLabel = () => text(STAGES[view.stage][0], STAGES[view.stage][1]);
    const isMyTurn = () => !!view && view.current === view.you;

    function indexCatalog(catalog) {
      const build = (list) => Object.fromEntries((list || []).map((item) => [item.id, item]));
      return {
        raw: catalog,
        poems: build(catalog.poems), books: build(catalog.books), neutrals: build(catalog.neutrals),
        heroes: build(catalog.heroes), locations: build(catalog.locations), grades: build(catalog.grades),
        categories: build(catalog.categories),
      };
    }

    function rewardTokens(reward) {
      const parts = [];
      RES_KEYS.forEach((key) => { if (reward[key]) parts.push(RES[key] + reward[key]); });
      if (reward.points) parts.push("★" + reward.points);
      if (reward.draw_book) parts.push(text("书籍卡×" + reward.draw_book, "book×" + reward.draw_book));
      if (reward.draw_poem) parts.push(text("诗词卡×" + reward.draw_poem, "poem×" + reward.draw_poem));
      return parts.join(" ");
    }

    function costTokens(cost) {
      const parts = [];
      INSP_KEYS.forEach((key) => { if (cost[key]) parts.push(RES[key] + cost[key]); });
      if (cost.ink) parts.push(RES.ink + cost.ink);
      return parts.join(" ") || "—";
    }

    function optionLabel(locationId, optionId) {
      const entry = C.raw.location_options.find((item) => item.location === locationId && item.id === optionId);
      return entry ? text(entry.name, entry.name_en) : optionId;
    }

    function optionEffect(locationId, optionId) {
      const key = locationId + ":" + optionId;
      const table = {
        "poetry:take": text("在下方选一张诗词卡", "pick a poem card below"),
        "rongguo:stipend": "+3💰",
        "rongguo:greet": text("+1💰 · 交情 +1", "+1💰 · friendship +1"),
        "rongguo:maid": text("−7💰 · 解锁第二个丫鬟", "−7💰 · unlock 2nd maid"),
        "garden:inspire": "+2🌿",
        "garden:ink": "+1🌿 +1🖋️",
        "ningguo:inspire": "+2🏮",
        "ningguo:coin": "+1🏮 +1💰",
        "street:inspire": "−2💰 +2🏙️",
        "street:single": "−1💰 +1🏙️",
        "street:ink": "−1🖋️ +2🏙️",
      };
      return table[key] || "";
    }

    function bookEffect(book) {
      const effect = book.effect;
      if (book.kind === "instant") return text("立即获得 ", "Gain ") + rewardTokens(effect);
      if (book.kind === "prepare") return text("每轮准备阶段 ", "Every prepare phase ") + rewardTokens(effect);
      if (book.kind === "compose_discount") return text("作诗笔墨 −" + effect.amount + "（持续）", "Composing costs " + effect.amount + " less ink (ongoing)");
      if (book.kind === "poetry_discount") return text("海棠诗社取卡少付 " + effect.amount + " 铜钱（持续）", "Poem cards cost " + effect.amount + " fewer coin (ongoing)");
      const n = effect.points;
      const table = {
        per_poem: ["终局：每首已完成诗词 " + n + " 分", "Endgame: " + n + " point per completed poem"],
        per_mid_poem: ["终局：每首疯品及以上诗词 " + n + " 分", "Endgame: " + n + " point per Wild or better poem"],
        per_high_poem: ["终局：每首魔品及以上诗词 " + n + " 分", "Endgame: " + n + " point per Devilish or better poem"],
        per_friend3: ["终局：每个交情 3 级以上的中立角色 " + n + " 分", "Endgame: " + n + " points per neutral at friendship 3+"],
        per_friend5: ["终局：每个交情 5 级的中立角色 " + n + " 分", "Endgame: " + n + " points per neutral at friendship 5"],
        all_inspirations: ["终局：三种灵感各有至少 1 个，得 " + n + " 分", "Endgame: " + n + " points if you hold all three inspirations"],
      };
      const pair = table[effect.type] || ["", ""];
      return text(pair[0], pair[1]);
    }

    function bookCondition(book) {
      const condition = book.condition;
      if (!condition) return "";
      const table = {
        friend3: ["任一交情达到 3 级", "any friendship at level 3"],
        poems2: ["已完成 2 首诗词", "2 completed poems"],
        poems3: ["已完成 3 首诗词", "3 completed poems"],
      };
      const pair = table[condition.type] || ["", ""];
      return text(pair[0], pair[1]);
    }

    function bookKind(book) {
      const entry = (C.raw.book_kinds || []).find((item) => item.id === book.kind);
      return entry ? text(entry.name, entry.name_en) : book.kind;
    }

    function bookCostText(book, cost) {
      const condition = bookCondition(book);
      if (condition) return cost === 0 ? text("免费（" + condition + "）", "free (" + condition + ")") : text("🖋️" + cost + "（" + condition + "可免费）", "🖋️" + cost + " (free with " + condition + ")");
      return cost === 0 ? text("免费", "free") : "🖋️" + cost;
    }

    function meepleLabel(meeple) {
      if (meeple.startsWith("neutral:")) {
        const neutral = C.neutrals[meeple.split(":")[1]];
        return text(neutral.name, neutral.name_en);
      }
      if (meeple === "hero") return text("主角", "Hero");
      return text("丫鬟 " + (Number(meeple.split(":")[1]) + 1), "Maid " + (Number(meeple.split(":")[1]) + 1));
    }

    const poemName = (id) => text(C.poems[id].name, C.poems[id].name_en);
    const gradeOf = (id) => C.grades[C.poems[id].grade];
    const onTheme = (poem) => !view.theme || !view.theme.category || view.theme.category === poem.category;
    const themeLabel = () => {
      if (!view.theme) return "—";
      if (!view.theme.category) return text("本轮不设题", "No theme this round");
      const category = C.categories[view.theme.category];
      return category.emoji + " " + text(category.name, category.name_en);
    };

    // -------------------------------------------------------- explanations
    function registerExplanations() {
      C.raw.poems.forEach((card) => {
        const grade = C.grades[card.grade];
        const category = C.categories[card.category];
        const themeNote = view.theme && view.theme.category
          ? text("本轮主题是" + C.categories[view.theme.category].name + "，这首诗" + (onTheme(card) ? "切题。" : "不切题，诗会时会排在切题诗词之后。"),
            "This round's theme is " + C.categories[view.theme.category].name_en + ", so this poem is " + (onTheme(card) ? "on theme." : "off theme and ranks below on-theme poems."))
          : "";
        const immortal = card.grade === "xian" ? text("这是仙品，不能取走也不能参加诗会，只能在作诗时完成，整局每人一次。", "This is an immortal poem: it cannot be taken or submitted, only completed while composing, once per player per game.") : "";
        const price = card.grade === "xian" ? "" : text("在海棠诗社取走它要付 " + card.coin + " 铜钱。", "Taking it at the Poetry Society costs " + card.coin + " coin. ");
        explanations["poem_" + card.id] = {
          zh: "诗词卡《" + card.name + "》。品级：" + grade.name + "（" + grade.emoji + "）。类别：" + category.name + "（" + category.emoji + "）。" + price + "作诗需要 " + costTokens(card.cost) + "，完成后得到 " + card.points + " 分和奖励 " + rewardTokens(card.reward) + "。" + immortal + themeNote,
          en: "Poem card " + card.name_en + ". Grade: " + grade.name_en + " (" + grade.emoji + "). Category: " + category.name_en + " (" + category.emoji + "). " + price + "Composing costs " + costTokens(card.cost) + " and gives " + card.points + " points plus " + rewardTokens(card.reward) + ". " + immortal + themeNote,
        };
      });
      C.raw.books.forEach((book) => {
        const condition = bookCondition(book);
        explanations["book_" + book.id] = {
          zh: "书籍卡《" + book.name + "》，" + bookKind(book) + "类。打出的费用：" + bookCostText(book, book.ink) + (condition ? "" : "。") + "效果：" + bookEffect(book) + "。不打出去也可以卖 1 铜钱。",
          en: "Book card " + book.name_en + " (" + bookKind(book) + "). Cost to play: " + bookCostText(book, book.ink) + ". Effect: " + bookEffect(book) + ". You can also sell it for 1 coin instead.",
        };
      });
      C.raw.neutrals.forEach((neutral) => {
        const ladder = [1, 2, 3].map((tier) => rewardTokens(neutral.ladder[String(tier)])).join(" / ");
        explanations["neutral_" + neutral.id] = {
          zh: neutral.name + "。拜访奖励：" + rewardTokens(neutral.visit) + "。交情 3 级起每轮准备阶段赠礼：" + rewardTokens(neutral.gift) + "。交游奖励按交情档位依次是：" + ladder + "。交情 5 级的终局分：" + neutral.endgame + " 分，5 级只属于一位玩家。",
          en: neutral.name_en + ". Visit bonus: " + rewardTokens(neutral.visit) + ". Gift each prepare phase from friendship 3: " + rewardTokens(neutral.gift) + ". Socialising rewards by friendship tier: " + ladder + ". Level 5 endgame value: " + neutral.endgame + " points, and only one player can hold level 5.",
        };
      });
      C.raw.heroes.forEach((hero) => {
        explanations["hero_" + hero.id] = {
          zh: "主角" + hero.name + "。专长：" + hero.ability.text + "与别人交游时双方各得：" + rewardTokens(hero.share) + "。开局额外获得：" + rewardTokens(hero.start) + "。",
          en: "Hero " + hero.name_en + ". Specialty: " + hero.ability.text_en + " Socialising reward for both players: " + rewardTokens(hero.share) + ". Extra at setup: " + rewardTokens(hero.start) + ".",
        };
      });
      C.raw.locations.forEach((location) => {
        const slots = view.locations[location.id] || [];
        explanations["location_" + location.id] = {
          zh: location.name + "（" + location.emoji + "）。" + location.text + "当前空格：" + slots.filter((slot) => !slot).length + " / " + slots.length + "。",
          en: location.name_en + " (" + location.emoji + "). " + location.text_en + " Free slots: " + slots.filter((slot) => !slot).length + " of " + slots.length + ".",
        };
      });
      view.players.forEach((player) => {
        const hero = player.hero ? C.heroes[player.hero] : null;
        const total = (player.score || 0);
        explanations["player_" + player.player_id] = {
          zh: player.name + (hero ? "，主角" + hero.name : "") + "。铜钱 " + player.coins + "，笔墨 " + player.ink + "，自然灵感 " + player.insp.nature + "，人情往来灵感 " + player.insp.human + "，世俗灵感 " + player.insp.world + "。已完成诗词 " + player.album.length + " 首，过程中得分 " + total + "。",
          en: player.name + (hero ? ", hero " + hero.name_en : "") + ". Coins " + player.coins + ", Ink " + player.ink + ", Nature " + player.insp.nature + ", Social " + player.insp.human + ", Worldly " + player.insp.world + ". Completed poems: " + player.album.length + ". Points during play: " + total + ".",
        };
      });
    }

    // -------------------------------------------------------------- tooltip
    function hideTip() {
      clearTimeout(tooltipTimer);
      el("hpsTooltip").classList.add("hidden");
    }
    function showTip(node) {
      hideTip();
      const target = el("hpsTooltip");
      target.textContent = node.dataset.hpsTip;
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      const below = rect.bottom + 6;
      const top = below + box.height + 12 > window.innerHeight ? Math.max(12, rect.top - box.height - 6) : below;
      target.style.left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left)) + "px";
      target.style.top = Math.min(Math.max(12, top), Math.max(12, window.innerHeight - box.height - 12)) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    // ---------------------------------------------------------------- cards
    function poemTip(card) {
      const grade = C.grades[card.grade];
      const category = C.categories[card.category];
      return text(
        "《" + card.name + "》 " + grade.name + "品 · " + category.name + " · " + card.points + " 分。作诗需要 " + costTokens(card.cost) + "，奖励 " + rewardTokens(card.reward) + "。",
        card.name_en + " · " + grade.name_en + " · " + category.name_en + " · " + card.points + " points. Compose for " + costTokens(card.cost) + ", reward " + rewardTokens(card.reward) + "."
      );
    }

    function composeEntry(poemId) {
      if (!view.quick) return null;
      return view.quick.compose.find((entry) => entry.id === poemId) || null;
    }

    function confirmOverlay(mode, id) {
      const button = (commit, label, primary, disabled) => `<button type="button" class="${primary ? "is-primary" : ""}" data-hps-commit="${commit}"${disabled ? " disabled" : ""}>${escape(label)}</button>`;
      let note = "";
      let buttons = "";
      if (mode === "visit") {
        const neutral = C.neutrals[id];
        note = text("拜访 " + neutral.name + "：交情 +1，奖励 " + rewardTokens(neutral.visit), "Visit " + neutral.name_en + ": friendship +1, bonus " + rewardTokens(neutral.visit));
        buttons = button("visit", "Visit", true, false) + button("cancel", "Cancel", false, false);
      } else if (mode === "display") {
        const cost = view.take_costs[id];
        const affordable = !!(view.dispatch && view.dispatch.locations.poetry.free && selectedMeeple) && cost <= (me() ? me().coins : 0);
        note = text("派 " + (selectedMeeple ? meepleLabel(selectedMeeple) : "棋子") + " 取《" + C.poems[id].name + "》，付 " + cost + " 铜钱", "Dispatch " + (selectedMeeple ? meepleLabel(selectedMeeple) : "a meeple") + " to take " + C.poems[id].name_en + " for " + cost + " coin");
        buttons = button("display", text("Take 💰" + cost, "Take 💰" + cost), true, !affordable) + button("cancel", "Cancel", false, false);
      } else if (mode === "xian" || mode === "hand") {
        const entry = composeEntry(id);
        const enabled = !!(entry && entry.enabled);
        const cost = (view.quick && view.quick.costs && view.quick.costs[id]) || C.poems[id].cost;
        note = text("作诗《" + C.poems[id].name + "》：支付 " + costTokens(cost) + "，得 " + C.poems[id].points + " 分和 " + rewardTokens(C.poems[id].reward), "Compose " + C.poems[id].name_en + ": pay " + costTokens(cost) + " for " + C.poems[id].points + " points and " + rewardTokens(C.poems[id].reward));
        buttons = button("compose", "Compose", true, !enabled) + button("cancel", "Cancel", false, false);
      } else if (mode === "book") {
        const entry = view.quick ? view.quick.books.find((item) => item.id === id) : null;
        const cost = entry ? entry.cost : C.books[id].ink;
        const enabled = !!(entry && entry.enabled);
        note = text("《" + C.books[id].name + "》：" + bookEffect(C.books[id]), C.books[id].name_en + ": " + bookEffect(C.books[id]));
        buttons = button("play_book", text("Play " + bookCostText(C.books[id], cost), "Play " + bookCostText(C.books[id], cost)), true, !enabled) + button("sell_book", "Sell +1💰", false, false) + button("cancel", "Cancel", false, false);
      } else if (mode === "gather") {
        const card = C.poems[id];
        note = text("提交《" + card.name + "》" + (onTheme(card) ? "（切题）" : "（不切题，会排在切题诗词之后）"), "Submit " + card.name_en + (onTheme(card) ? " (on theme)" : " (off theme, ranks below on-theme poems)"));
        buttons = button("gather", "Submit", true, false) + button("cancel", "Cancel", false, false);
      }
      return `<div class="hps-confirm" data-hps-confirm-box>${note ? `<small>${escape(note)}</small>` : ""}<div class="hps-confirm-row">${buttons}</div></div>`;
    }

    function poemCard(poemId, mode, interactive) {
      const card = C.poems[poemId];
      const grade = C.grades[card.grade];
      const category = C.categories[card.category];
      const isXian = card.grade === "xian";
      const selected = !!selectedCard && selectedCard.kind === mode && selectedCard.id === poemId;
      const cost = (view.quick && view.quick.costs && view.quick.costs[poemId]) || card.cost;
      let price = text("手牌", "Hand");
      if (mode === "display") price = "💰" + view.take_costs[poemId];
      else if (mode === "xian") price = text("仙品", "Immortal");
      else if (mode === "gather") price = onTheme(card) ? text("切题", "On theme") : text("不切题", "Off theme");
      const offTag = mode === "display" && !onTheme(card) ? `<span class="hps-offtag">${escape(text("不切题", "Off theme"))}</span>` : "";
      const body = `<div class="hps-poem-head"><span class="hps-price">${escape(price)}</span><strong>${escape(poemName(poemId))}</strong><span class="hps-pts">★${card.points}</span></div>`
        + `<div class="hps-tags"><span class="hps-grade" style="--hps-grade:${grade.color}">${escape(grade.emoji)} ${escape(text(grade.name, grade.name_en))}</span><span class="hps-cat">${escape(category.emoji)} ${escape(text(category.name, category.name_en))}</span>${offTag}</div>`
        + `<div class="hps-cost">${escape(text("作诗", "Compose"))}: ${escape(costTokens(cost))}</div>`
        + `<div class="hps-reward">${escape(text("奖励", "Reward"))}: ${escape(rewardTokens(card.reward))}</div>`;
      const classes = "hps-poem" + (isXian ? " is-xian" : "") + (mode === "display" && !onTheme(card) ? " is-off" : "") + (interactive ? " is-clickable" : "");
      const attrs = `${ATTR}="poem_${poemId}" data-hps-tip="${escape(poemTip(card))}"`;
      if (!interactive) return `<article class="${classes}" ${attrs}>${body}</article>`;
      return `<article class="${classes}" role="button" tabindex="0" data-hps-select="${mode}:${poemId}" ${attrs}>${body}${selected ? confirmOverlay(mode, poemId) : ""}</article>`;
    }

    function bookCard(bookId, interactive) {
      const book = C.books[bookId];
      const entry = view.quick ? view.quick.books.find((item) => item.id === bookId) : null;
      const cost = entry ? entry.cost : book.ink;
      const selected = !!selectedCard && selectedCard.kind === "book" && selectedCard.id === bookId;
      const body = `<div class="hps-book-head"><strong>${escape(text(book.name, book.name_en))}</strong><span class="hps-book-kind">${escape(bookKind(book))}</span></div>`
        + `<div class="hps-book-text">${escape(bookCostText(book, cost))}</div>`
        + `<div class="hps-reward">${escape(bookEffect(book))}</div>`;
      const attrs = `${ATTR}="book_${bookId}" data-hps-tip="${escape(text("《" + book.name + "》。" + bookEffect(book), book.name_en + ". " + bookEffect(book)))}"`;
      if (!interactive) return `<article class="hps-book" ${attrs}>${body}</article>`;
      return `<article class="hps-book is-clickable" role="button" tabindex="0" data-hps-select="book:${bookId}" ${attrs}>${body}${selected ? confirmOverlay("book", bookId) : ""}</article>`;
    }

    // --------------------------------------------------------------- panels
    function statusText() {
      if (busy) return "Sending…";
      if (view.stage === "game_over") return "Game over";
      if (view.stage === "final_review") return view.ready.includes(view.you) ? "Waiting for the table" : "Confirm the final scores";
      if (view.stage === "round_over") return view.ready.includes(view.you) ? "Waiting for the table" : "Review the round";
      if (isMyTurn()) {
        if (view.stage === "dispatch") return view.dispatch ? (view.dispatch.any_action ? "Your turn · pick a meeple, then a location" : "Your turn · no location can take a meeple, end your turn") : "Your turn · take quick actions or End Turn";
        return "Your turn";
      }
      return view.current_name ? "Waiting for " + view.current_name : "Watching the table";
    }

    function renderTop() {
      return `<div class="hps-round" ${ATTR}="top">${escape(text("第 " + view.round + " / " + view.rounds + " 轮", "Round " + view.round + " / " + view.rounds))} · ${escape(stageLabel())}</div>`
        + (view.theme ? `<div class="hps-theme" ${ATTR}="theme">${escape(text("诗会主题", "Theme"))}: ${escape(themeLabel())}</div>` : "")
        + `<div class="hps-status" aria-live="polite">${escape(statusText())}</div>`;
    }

    function renderSetup() {
      const myTurn = isMyTurn();
      if (!myTurn) {
        return `<section class="hps-phase" ${ATTR}="setup"><h3>${escape(text("开局设置", "Setup"))}</h3><p>${escape(text("等待 " + view.current_name + " 选择主角和两位中立角色。", "Waiting for " + view.current_name + " to pick a hero and two neutrals."))}</p></section>`;
      }
      const heroes = C.raw.heroes.map((hero) => {
        const taken = view.taken_heroes.includes(hero.id);
        return `<button type="button" class="hps-pick${setupPick.hero === hero.id ? " is-picked" : ""}" data-hps-pick-hero="${hero.id}"${taken ? " disabled" : ""} ${ATTR}="hero_${hero.id}"><strong>${escape(hero.emoji)} ${escape(text(hero.name, hero.name_en))}</strong><span>${escape(text(hero.ability.text, hero.ability.text_en))}</span><small>${escape(text("交游奖励（双方）", "Social reward (both)"))}: ${escape(rewardTokens(hero.share))}</small></button>`;
      }).join("");
      const neutrals = C.raw.neutrals.map((neutral) => {
        const picked = setupPick.neutrals.includes(neutral.id);
        return `<button type="button" class="hps-pick${picked ? " is-picked" : ""}" data-hps-pick-neutral="${neutral.id}" ${ATTR}="neutral_${neutral.id}"><strong>${escape(neutral.emoji)} ${escape(text(neutral.name, neutral.name_en))}</strong><span>${escape(text("3 级赠礼", "Gift at level 3"))}: ${escape(rewardTokens(neutral.gift))}</span><small>${escape(text("5 级终局", "Level 5 endgame"))}: ${neutral.endgame}</small></button>`;
      }).join("");
      const ready = !!setupPick.hero && setupPick.neutrals.length === 2;
      return `<section class="hps-phase" ${ATTR}="setup"><h3>${escape(text("开局设置", "Setup"))}</h3><p>${escape(text("选一位主角，再选两位不同的中立角色各加 1 点交情。", "Pick a hero, then pick two different neutrals to raise by 1 friendship each."))}</p>`
        + `<div class="hps-picks">${heroes}</div><div class="hps-picks">${neutrals}</div>`
        + `<div class="hps-phase-row"><button type="button" class="hps-primary" data-hps-setup${ready ? "" : " disabled"}>Confirm</button></div></section>`;
    }

    function renderVisit() {
      const mine = me();
      const myTurn = isMyTurn();
      const cards = C.raw.neutrals.map((neutral) => {
        const takenBy = view.visited[neutral.id];
        const level = mine ? mine.friendship[neutral.id] : 0;
        const selected = !!selectedCard && selectedCard.kind === "visit" && selectedCard.id === neutral.id;
        const interactive = myTurn && !takenBy;
        const classes = "hps-pick" + (selected ? " is-picked" : "") + (interactive ? " is-clickable" : "");
        const pick = interactive ? ` role="button" tabindex="0" data-hps-select="visit:${neutral.id}"` : "";
        const tip = neutral.name + ": visit bonus " + rewardTokens(neutral.visit) + ", gift at level 3 " + rewardTokens(neutral.gift) + ", level 5 endgame " + neutral.endgame;
        return `<article class="${classes}"${pick} ${ATTR}="neutral_${neutral.id}" data-hps-tip="${escape(tip)}"><strong>${escape(neutral.emoji)} ${escape(text(neutral.name, neutral.name_en))}</strong>`
          + `<span>${escape(text("交情", "Friendship"))} ${level}/5${takenBy ? " · " + escape(nameOf(takenBy)) : ""}</span>`
          + `<small>${escape(text("拜访奖励", "Visit bonus"))}: ${escape(rewardTokens(neutral.visit))}</small>${selected ? confirmOverlay("visit", neutral.id) : ""}</article>`;
      }).join("");
      return `<section class="hps-phase" ${ATTR}="visit"><h3>${escape(text("拜访阶段", "Visit phase"))}</h3>`
        + `<p>${escape(myTurn ? text("选一位本轮还没人拜访的中立角色，交情 +1，立刻拿到拜访奖励。", "Pick a neutral nobody has visited this round. Friendship +1 and you take the visit bonus now.") : text("等待 " + view.current_name + " 拜访。", "Waiting for " + view.current_name + " to visit."))}</p>`
        + `<div class="hps-picks">${cards}</div></section>`;
    }

    function renderGather() {
      const mine = me();
      const myTurn = isMyTurn();
      const available = mine ? mine.album.filter((entry) => !entry.submitted && C.poems[entry.id].grade !== "xian") : [];
      const cards = available.map((entry) => poemCard(entry.id, "gather", myTurn)).join("");
      const note = myTurn
        ? text("可以提交一首已经完成且没提交过的诗词，也可以不提交。切题的诗词会排在前面。", "You may submit one completed poem that has not been submitted before, or pass. On-theme poems rank higher.")
        : text("等待 " + view.current_name + " 决定是否提交。", "Waiting for " + view.current_name + " to submit or pass.");
      return `<section class="hps-phase" ${ATTR}="gather"><h3>${escape(text("诗会阶段", "Poetry gathering"))}</h3><p>${escape(note)}</p>`
        + `<div class="hps-cards">${cards || `<p class="hps-hint-line">${escape(text("你的诗册里没有可以提交的诗词。", "Your album has no poem you can submit."))}</p>`}</div>`
        + `<div class="hps-phase-row" style="margin-top:6px"><button type="button" class="hps-secondary" data-hps-action='{"type":"pass_poem"}'${myTurn ? "" : " disabled"}>Pass</button></div></section>`;
    }

    function renderRoundOver() {
      const result = view.gather_result;
      const ready = view.ready.includes(view.you);
      const head = [text("名次", "Rank"), text("诗词", "Poem"), text("品级", "Grade"), text("切题", "On theme"), text("卡面分", "Points"), text("奖励", "Reward")];
      const rows = result ? result.entries.map((entry) => {
        const grade = gradeOf(entry.poem);
        const cells = [
          `#${entry.rank} ${escape(nameOf(entry.player_id))}`,
          escape(poemName(entry.poem)),
          `${escape(grade.emoji)} ${escape(text(grade.name, grade.name_en))}`,
          entry.on_theme ? "✓" : "✗",
          `★${entry.points}`,
          escape(rewardTokens(entry.reward)),
        ];
        return `<tr>${cells.map((cell, index) => `<td data-label="${escape(head[index])}">${cell}</td>`).join("")}</tr>`;
      }).join("") : "";
      const skipped = result && result.skipped.length ? result.skipped.map(nameOf).join(", ") : "";
      return `<section class="hps-phase" ${ATTR}="review"><h3>${escape(text("第 " + view.round + " 轮诗会结果", "Round " + view.round + " gathering"))}</h3>`
        + `<p>${escape(text("主题", "Theme"))}: ${escape(themeLabel())}</p>`
        + `<div class="hps-table-wrap"><table class="hps-review"><thead><tr><th>${escape(text("名次", "Rank"))}</th><th>${escape(text("诗词", "Poem"))}</th><th>${escape(text("品级", "Grade"))}</th><th>${escape(text("切题", "On theme"))}</th><th>${escape(text("卡面分", "Points"))}</th><th>${escape(text("奖励", "Reward"))}</th></tr></thead><tbody>${rows || `<tr><td colspan="6">${escape(text("本轮没有人提交诗词。", "Nobody submitted a poem this round."))}</td></tr>`}</tbody></table></div>`
        + (skipped ? `<p>${escape(text("未提交", "No submission"))}: ${escape(skipped)}</p>` : "")
        + `<div class="hps-phase-row"><button type="button" class="hps-primary" data-hps-action='{"type":"next_round"}'${ready ? " disabled" : ""}>${ready ? "Waiting…" : "Next Round"}</button></div></section>`;
    }

    function renderFinal() {
      const final = view.final || {};
      const over = view.stage === "game_over";
      const ready = view.ready.includes(view.you);
      const head = [text("玩家", "Player"), text("过程分", "During play"), text("交情 5 级", "Level 5"), text("书籍卡", "Books"), text("剩余资源", "Resources"), text("总分", "Total")];
      const rows = view.players.map((player) => {
        const entry = final[player.player_id] || { play: 0, friendship: 0, books: 0, resources: 0, resource_points: 0, total: 0 };
        const winner = view.winners.includes(player.player_id);
        const cells = [
          `${dot(player.seat)} ${escape(player.name)}${winner ? " 🏆" : ""}`,
          entry.play,
          entry.friendship,
          entry.books,
          `${entry.resources} → ${entry.resource_points}`,
          `<strong>${entry.total}</strong>`,
        ];
        return `<tr class="${winner ? "is-winner" : ""}">${cells.map((cell, index) => `<td data-label="${escape(head[index])}">${cell}</td>`).join("")}</tr>`;
      }).join("");
      const winners = view.winners.map(nameOf).join(", ");
      return `<section class="hps-phase" ${ATTR}="final"><h3>${escape(text("终局计分", "Final scoring"))}</h3>`
        + `<div class="hps-table-wrap"><table class="hps-review"><thead><tr><th>${escape(text("玩家", "Player"))}</th><th>${escape(text("过程分", "During play"))}</th><th>${escape(text("交情 5 级", "Level 5"))}</th><th>${escape(text("书籍卡", "Books"))}</th><th>${escape(text("剩余资源", "Resources"))}</th><th>${escape(text("总分", "Total"))}</th></tr></thead><tbody>${rows}</tbody></table></div>`
        + (winners ? `<p class="hps-winner">🏆 ${escape(text("夺魁", "Winner"))}: ${escape(winners)}</p>` : "")
        + (over ? `<p>${escape(text("所有玩家已确认，可以在 Room Control 里 Play Again。", "Everyone has confirmed. Use Play Again in Room Control."))}</p>` : `<div class="hps-phase-row"><button type="button" class="hps-primary" data-hps-action='{"type":"confirm_end"}'${ready ? " disabled" : ""}>${ready ? "Waiting…" : "Confirm"}</button></div>`)
        + `</section>`;
    }

    function renderPhase() {
      if (view.stage === "setup") return renderSetup();
      if (view.stage === "visit") return renderVisit();
      if (view.stage === "gather") return renderGather();
      if (view.stage === "round_over") return renderRoundOver();
      if (view.stage === "final_review" || view.stage === "game_over") return renderFinal();
      return "";
    }

    function renderLocations() {
      const menu = view.dispatch;
      const cards = C.raw.locations.map((location) => {
        const slots = view.locations[location.id] || [];
        const info = menu ? menu.locations[location.id] : null;
        const wander = Object.keys(view.wandering).filter((neutralId) => view.wandering[neutralId] === location.id);
        const slotHtml = slots.map((occupant) => {
          if (!occupant) return `<span class="hps-slot">${escape(text("空", "free"))}</span>`;
          const player = playerById(occupant.player_id);
          return `<span class="hps-slot is-filled">${dot(player ? player.seat : 0)}${escape(meepleLabel(occupant.meeple))}</span>`;
        }).join("");
        const wanderHtml = wander.map((neutralId) => `<div class="hps-wander" ${ATTR}="neutral_${neutralId}">${escape(text("闲逛", "Wandering"))}: ${escape(text(C.neutrals[neutralId].name, C.neutrals[neutralId].name_en))}</div>`).join("");
        let actions = "";
        if (info && selectedMeeple) {
          const buttons = [];
          if (location.id === "poetry") {
            const coins = me() ? me().coins : 0;
            view.display.forEach((poemId) => {
              const cost = view.take_costs[poemId];
              const card = C.poems[poemId];
              const action = { type: "dispatch", meeple: selectedMeeple, location: "poetry", option: "take", card: poemId };
              buttons.push(`<button type="button" class="hps-opt" data-hps-action='${escape(JSON.stringify(action))}'${cost <= coins ? "" : " disabled"} ${ATTR}="poem_${poemId}">${escape(poemName(poemId))}<span>★${card.points} · 💰${cost}</span></button>`);
            });
          } else {
            info.options.forEach((option) => {
              if (option.option === "greet") {
                option.targets.forEach((target) => {
                  const neutral = C.neutrals[target];
                  buttons.push(`<button type="button" class="hps-opt" data-hps-action='${escape(JSON.stringify({ type: "dispatch", meeple: selectedMeeple, location: location.id, option: "greet", target }))}'>${escape(optionLabel(location.id, "greet") + " · " + text(neutral.name, neutral.name_en))}<span>${escape(optionEffect(location.id, "greet"))}</span></button>`);
                });
                if (!option.targets.length) buttons.push(`<button type="button" class="hps-opt" disabled>${escape(optionLabel(location.id, "greet"))}<span>${escape(text("没有可以提升的交情", "no friendship can rise"))}</span></button>`);
                return;
              }
              buttons.push(`<button type="button" class="hps-opt" data-hps-action='${escape(JSON.stringify({ type: "dispatch", meeple: selectedMeeple, location: location.id, option: option.option }))}'${option.enabled ? "" : " disabled"}>${escape(optionLabel(location.id, option.option))}<span>${escape(optionEffect(location.id, option.option))}</span></button>`);
            });
          }
          const socialize = info.socialize[selectedMeeple] || { neutral: [], hero: [] };
          const chips = [];
          socialize.neutral.forEach((neutralId) => {
            const picked = socialPick[location.id] && socialPick[location.id].kind === "neutral" && socialPick[location.id].id === neutralId;
            chips.push(`<button type="button" class="hps-chip${picked ? " is-on" : ""}" data-hps-soc="${location.id}:neutral:${neutralId}">${escape(text("交游 " + C.neutrals[neutralId].name, "Socialise " + C.neutrals[neutralId].name_en))}</button>`);
          });
          socialize.hero.forEach((otherId) => {
            const picked = socialPick[location.id] && socialPick[location.id].kind === "hero" && socialPick[location.id].id === otherId;
            chips.push(`<button type="button" class="hps-chip${picked ? " is-on" : ""}" data-hps-soc="${location.id}:hero:${otherId}">${escape(text("与 " + nameOf(otherId) + " 的主角交游", "Socialise with " + nameOf(otherId) + "'s hero"))}</button>`);
          });
          if (chips.length) buttons.push(`<div class="hps-soc">${chips.join("")}</div>`);
          if (!info.free) buttons.unshift(`<div class="hps-hint-line">${escape(text("这个地点已经满了。", "This location is full."))}</div>`);
          actions = `<div class="hps-opts">${buttons.join("")}</div>`;
        }
        const targeted = !!(info && info.free && selectedMeeple);
        return `<article class="hps-loc${targeted ? " is-target" : ""}" ${ATTR}="location_${location.id}">`
          + `<div class="hps-loc-head"><strong>${escape(location.emoji)} ${escape(text(location.name, location.name_en))}</strong><span>${slots.filter((slot) => !slot).length}/${slots.length}</span></div>`
          + `<div class="hps-slots">${slotHtml}</div>${wanderHtml}${actions}</article>`;
      }).join("");
      return `<section class="hps-section" ${ATTR}="locations"><div class="hps-caption"><h3>${escape(text("地点", "Locations"))}</h3><span>${escape(menu && selectedMeeple ? text("当前棋子：" + meepleLabel(selectedMeeple), "Meeple: " + meepleLabel(selectedMeeple)) : text("轮到你时在这里派遣棋子", "Dispatch your meeples here on your turn"))}</span></div><div class="hps-locations">${cards}</div></section>`;
    }

    function renderDisplay() {
      const menu = view.dispatch;
      const canTake = !!(menu && menu.locations.poetry.free && selectedMeeple);
      const cards = view.display.map((poemId) => poemCard(poemId, "display", canTake)).join("");
      const mine = me();
      const canXian = !!(view.quick && mine && !mine.composed_xian);
      const xian = view.xian.map((poemId) => poemCard(poemId, "xian", canXian)).join("");
      return `<section class="hps-section" ${ATTR}="display"><div class="hps-caption"><h3>${escape(text("诗词展示区", "Poem display"))}</h3><span>${escape(text("牌库剩余 " + view.poem_deck_count + " 张", view.poem_deck_count + " left in the deck"))}</span></div>`
        + `<div class="hps-cards">${cards}</div>`
        + `<div class="hps-caption" style="margin-top:6px" ${ATTR}="xian"><h3>${escape(text("仙品诗词", "Immortal poems"))}</h3><span>${escape(text("每人整局只能完成一首", "one per player per game"))}</span></div>`
        + `<div class="hps-cards">${xian}</div></section>`;
    }

    function renderMeeples() {
      const mine = me();
      if (!mine) return "";
      const myTurn = isMyTurn() && view.stage === "dispatch";
      const menu = view.dispatch;
      const usable = menu ? menu.usable : [];
      const meeples = mine.meeples.length
        ? mine.meeples.map((item) => {
          const used = mine.dispatched.includes(item);
          const usableNow = usable.includes(item);
          return `<button type="button" class="hps-meeple${selectedMeeple === item ? " is-selected" : ""}" data-hps-meeple="${item}"${usableNow ? "" : " disabled"} ${ATTR}="meeple">${escape(meepleLabel(item))}${used ? " ✓" : ""}</button>`;
        }).join("")
        : `<span class="hps-hint-line">${escape(text("本阶段没有可派遣的棋子。", "No meeples to dispatch right now."))}</span>`;
      const blocked = menu && !menu.any_action
        ? `<p class="hps-hint-line">${escape(text("现在没有可以派遣的地点，请结束回合。", "No location can take a meeple right now, so end your turn."))}</p>`
        : "";
      const canEnd = myTurn && !!view.can_end_turn;
      const summary = text("铜钱 " + mine.coins + " · 笔墨 " + mine.ink + " · 灵感 " + mine.insp.nature + "/" + mine.insp.human + "/" + mine.insp.world, "Coins " + mine.coins + " · Ink " + mine.ink + " · Inspiration " + mine.insp.nature + "/" + mine.insp.human + "/" + mine.insp.world);
      return `<section class="hps-me" ${ATTR}="me">`
        + `<div class="hps-caption"><h3>${escape(text("我的棋子", "My meeples"))}</h3><span>${escape(summary)}</span></div>`
        + `<div class="hps-me-row"><div class="hps-meeples">${meeples}</div>`
        + `<button type="button" class="hps-end" data-hps-action='{"type":"end_turn"}'${canEnd ? "" : " disabled"} ${ATTR}="end_turn">End Turn</button></div>${blocked}</section>`;
    }

    const TABS = [["board", "棋盘", "Board"], ["cards", "诗词", "Poems"], ["table", "玩家", "Players"]];
    function renderTabs() {
      return TABS.map(([id, zh, en]) => `<button type="button" role="tab" aria-selected="${activeTab === id}" class="hps-tab${activeTab === id ? " is-on" : ""}" data-hps-tab="${id}" ${ATTR}="tabs">${escape(text(zh, en))}</button>`).join("");
    }

    function renderHand() {
      const mine = me();
      if (!mine) return "";
      const myTurn = isMyTurn() && view.stage === "dispatch";
      const quick = view.quick;
      const quickHtml = quick
        ? `<button type="button" data-hps-action='{"type":"quick","quick":"buy_ink"}'${quick.can_buy_ink ? "" : " disabled"}>${quick.ink_price}💰 → 1🖋️</button>`
          + INSP_KEYS.map((key) => `<button type="button" data-hps-action='{"type":"quick","quick":"trade_insp","resource":"${key}"}'${quick.can_trade ? "" : " disabled"}>1🖋️ → 1${RES[key]}</button>`).join("")
        : "";
      const poems = mine.poems.map((poemId) => poemCard(poemId, "hand", myTurn)).join("");
      const books = mine.books.map((bookId) => bookCard(bookId, myTurn)).join("");
      return `<section class="hps-section" ${ATTR}="hand">`
        + `<div class="hps-caption"><h3>${escape(text("手牌诗词", "Poems in hand"))}</h3><span>${mine.poems.length}</span></div>`
        + `<div class="hps-cards">${poems || `<p class="hps-hint-line">${escape(text("没有诗词手牌。去海棠诗社取一张。", "No poem cards in hand. Take one at the Poetry Society."))}</p>`}</div>`
        + `<div class="hps-caption" style="margin-top:6px"><h3>${escape(text("手牌书籍卡", "Book cards"))}</h3><span>${mine.books.length}</span></div>`
        + `<div class="hps-cards">${books || `<p class="hps-hint-line">${escape(text("没有书籍卡。", "No book cards."))}</p>`}</div>`
        + `<div class="hps-caption" style="margin-top:6px"><h3>${escape(text("快速行动", "Quick actions"))}</h3></div>`
        + `<div class="hps-quick" ${ATTR}="quick">${quickHtml || `<span class="hps-hint-line">${escape(text("快速行动只在你的回合里可用。", "Quick actions are available on your turn."))}</span>`}</div></section>`;
    }

    function renderPlayers() {
      const cards = view.players.map((player) => {
        const hero = player.hero ? C.heroes[player.hero] : null;
        const friends = C.raw.neutrals.map((neutral) => {
          const level = player.friendship[neutral.id];
          return `<span class="hps-friend${level >= 3 ? " is-high" : ""}" data-hps-tip="${escape(text(neutral.name + " 交情 " + level + "/5", neutral.name_en + " friendship " + level + "/5"))}">${escape(text(neutral.name, neutral.name_en).replace(/^(贾|王)/, ""))}${level}</span>`;
        }).join("");
        const album = player.album.map((entry) => `<span class="${entry.submitted ? "is-used" : ""}" data-hps-tip="${escape(poemTip(C.poems[entry.id]))}">${escape(poemName(entry.id))}</span>`).join("");
        const books = player.played_books.map((bookId) => `<span data-hps-tip="${escape(text("《" + C.books[bookId].name + "》 " + bookEffect(C.books[bookId]), C.books[bookId].name_en + ": " + bookEffect(C.books[bookId])))}">${escape(text(C.books[bookId].name, C.books[bookId].name_en))}</span>`).join("");
        const current = view.current === player.player_id;
        return `<article class="hps-player${player.player_id === view.you ? " is-me" : ""}${current ? " is-current" : ""}" ${ATTR}="player_${player.player_id}">`
          + `<div class="hps-pname">${dot(player.seat)}<strong>${escape(player.name)}</strong>${player.is_bot ? "<em>Bot</em>" : ""}${player.player_id === view.you ? "<em>You</em>" : ""}${hero ? `<span class="hps-meta">${escape(text(hero.name, hero.name_en))}</span>` : ""}<span class="hps-meta" style="margin-left:auto">★${player.score}</span></div>`
          + `<div class="hps-pres" data-hps-tip="${escape(text("铜钱、笔墨、自然灵感、人情往来灵感、世俗灵感", "Coins, ink, nature, social, and worldly inspiration"))}">💰${player.coins} 🖋️${player.ink} 🌿${player.insp.nature} 🏮${player.insp.human} 🏙️${player.insp.world}</div>`
          + `<div class="hps-friends">${friends}</div>`
          + `<div class="hps-meta">${escape(text("诗册 " + player.album.length + " 首 · 手牌 " + player.poems_count + " 诗词 / " + player.books_count + " 书籍卡 · 丫鬟 " + player.maids, "Album " + player.album.length + " · hand " + player.poems_count + " poems / " + player.books_count + " books · maids " + player.maids))}</div>`
          + (album ? `<div class="hps-album">${album}</div>` : "")
          + (books ? `<div class="hps-album">${books}</div>` : "")
          + `</article>`;
      }).join("");
      return `<section class="hps-section" ${ATTR}="players"><div class="hps-caption"><h3>${escape(text("玩家", "Players"))}</h3><span>${escape(text("顺位", "Order"))}: ${escape(view.round_order.map(nameOf).join(" → "))}</span></div><div class="hps-players">${cards}</div></section>`;
    }

    function renderLog() {
      const lines = view.log.slice(-30).reverse().map((line) => `<p>${escape(line)}</p>`).join("");
      return `<details class="hps-log" ${ATTR}="log"${logOpen ? " open" : ""}><summary>Log</summary><div class="hps-log-body">${lines}</div></details>`;
    }

    function render() {
      if (!view) return;
      el("hpsLobby").classList.add("hidden");
      el("hpsTable").classList.remove("hidden");
      C = indexCatalog(view.catalog);
      registerExplanations();
      if (view.dispatch) {
        if (!view.dispatch.usable.includes(selectedMeeple)) {
          selectedMeeple = view.dispatch.usable[0] || null;
          socialPick = {};
        }
      } else {
        selectedMeeple = null;
        socialPick = {};
      }
      if (selectedCard) {
        const stillThere = selectedCard.kind === "book" ? (me() || {}).books && me().books.includes(selectedCard.id)
          : selectedCard.kind === "hand" ? (me() || {}).poems && me().poems.includes(selectedCard.id)
          : selectedCard.kind === "visit" ? !view.visited[selectedCard.id]
          : selectedCard.kind === "display" ? view.display.includes(selectedCard.id)
          : selectedCard.kind === "xian" ? view.xian.includes(selectedCard.id)
          : true;
        if (!stillThere) selectedCard = null;
      }
      el("hpsTop").innerHTML = renderTop();
      el("hpsMain").classList.toggle("hidden", view.stage === "setup");
      el("hpsTabs").classList.toggle("hidden", view.stage === "setup");
      el("hpsPhase").innerHTML = renderPhase();
      el("hpsTabs").innerHTML = renderTabs();
      const group = (name, body) => `<div class="hps-group${activeTab === name ? "" : " is-off"}" data-hps-group="${name}">${body}</div>`;
      el("hpsLeft").innerHTML = group("board", renderMeeples() + renderLocations()) + group("cards", renderDisplay() + renderHand());
      el("hpsRight").innerHTML = group("table", renderPlayers() + renderLog());
      explain.refresh();
      hintWidget.refresh();
    }

    // ----------------------------------------------------------------- hint
    function hintSection(title, body) {
      return `<div class="hps-hint-section"><h4>${escape(title)}</h4>${body}</div>`;
    }

    function hintNow() {
      const mine = me();
      if (view.stage === "setup") return isMyTurn() ? text("先选一位主角，再选两位不同的中立角色。", "Pick a hero, then two different neutrals.") : text("等待其他玩家完成开局设置。", "Wait for the others to finish setup.");
      if (view.stage === "visit") return isMyTurn() ? text("选一位本轮还没人拜访的中立角色。", "Pick a neutral nobody has visited this round.") : text("等其他玩家拜访时可以看看下一轮想写哪首诗。", "While others visit, decide which poem you want to write next.");
      if (view.stage === "dispatch") {
        if (!isMyTurn()) return text("不是你的回合。可以先看展示区里哪张诗词卡合算。", "Not your turn. Check the poem display for a card worth taking.");
        if (view.dispatch && !view.dispatch.any_action) return text("现在没有可以派遣的地点，直接结束回合。", "No location can take a meeple right now, so end your turn.");
        if (view.dispatch) return text("先在下面选一个棋子，再点一个地点里的行动。", "Pick a meeple below, then tap an action at a location.");
        return text("这个回合已经派遣过了。可以继续做快速行动，或者结束回合。", "You have dispatched this turn. Take quick actions or end your turn.");
      }
      if (view.stage === "gather") return isMyTurn() ? text("提交一首切题的诗词，或者不提交。", "Submit an on-theme poem, or pass.") : text("等其他玩家决定是否提交。", "Wait for the others to submit or pass.");
      if (view.stage === "round_over") return view.ready.includes(view.you) ? text("已经确认，等其他玩家点 Next Round。", "You confirmed. Wait for the others to press Next Round.") : text("看一下本轮诗会的排名，然后点 Next Round。", "Read this round's ranking, then press Next Round.");
      if (view.stage === "final_review") return view.ready.includes(view.you) ? text("已经确认终局得分。", "You confirmed the final scores.") : text("核对终局得分表，然后点 Confirm。", "Check the final score table, then press Confirm.");
      if (!mine) return text("观战中。", "Watching the table.");
      return text("游戏已经结束，可以在 Room Control 里 Play Again。", "The game is over. Use Play Again in Room Control.");
    }

    function missingFor(mine, card) {
      const cost = (view.quick && view.quick.costs && view.quick.costs[card.id]) || card.cost;
      const missing = [];
      INSP_KEYS.forEach((key) => { const gap = (cost[key] || 0) - mine.insp[key]; if (gap > 0) missing.push(RES[key] + gap); });
      const inkGap = (cost.ink || 0) - mine.ink;
      if (inkGap > 0) missing.push(RES.ink + inkGap);
      return missing;
    }

    function hintPriorities() {
      const items = [];
      const mine = me();
      if (!mine) return items;
      if (view.stage === "setup" && isMyTurn()) {
        items.push({ title: text("主角建议林黛玉或贾宝玉", "Consider Lin Daiyu or Jia Baoyu"), why: text("林黛玉取诗词卡少付 1 铜钱，贾宝玉作诗少花 1 笔墨，两人都能让作诗更省。", "Daiyu takes poem cards for 1 fewer coin and Baoyu composes for 1 less ink, so both make poems cheaper.") });
        items.push({ title: text("中立角色先选李纨和贾探春", "Start with Li Wan and Jia Tanchun"), why: text("李纨的 5 级终局分是 7 分，探春是 6 分，而且拜访就有铜钱或诗词卡。", "Li Wan's level 5 pays 7 points and Tanchun's pays 6, and their visit bonuses give coins or a poem card.") });
        return items;
      }
      if (view.stage === "visit" && isMyTurn()) {
        const free = C.raw.neutrals.filter((neutral) => !view.visited[neutral.id] && mine.friendship[neutral.id] < 5);
        free.sort((a, b) => mine.friendship[b.id] - mine.friendship[a.id] || b.endgame - a.endgame);
        if (free.length) {
          const best = free[0];
          const level = mine.friendship[best.id];
          items.push({
            title: text("拜访 " + best.name, "Visit " + best.name_en),
            why: text("交情现在是 " + level + " 级。" + (level === 2 ? "升到 3 级后每轮准备阶段都有赠礼。" : level === 4 ? "升到 5 级可以独占 " + best.endgame + " 分终局分。" : "继续往 3 级赠礼和 5 级终局分推进。"), "Friendship is " + level + ". " + (level === 2 ? "At level 3 this neutral sends a gift every round." : level === 4 ? "Level 5 locks in " + best.endgame + " exclusive endgame points." : "Keep pushing toward the level-3 gift and the level-5 endgame points.")),
          });
        }
        items.push({ title: text("也可以选拜访奖励最实用的角色", "Or take the most useful visit bonus"), why: text("缺铜钱选王熙凤，缺笔墨选妙玉，缺诗词卡选李纨。", "Pick Wang Xifeng for coins, Miaoyu for ink, or Li Wan for a poem card.") });
        return items;
      }
      if (view.stage === "dispatch" && isMyTurn()) {
        const quick = view.quick;
        if (quick) {
          const composable = quick.compose.filter((entry) => entry.enabled).map((entry) => C.poems[entry.id]);
          composable.sort((a, b) => b.points - a.points || (onTheme(b) ? 1 : 0) - (onTheme(a) ? 1 : 0));
          if (composable.length) {
            const card = composable[0];
            items.push({ title: text("先作诗《" + card.name + "》", "Compose " + card.name_en + " first"), why: text("完成后立刻得 " + card.points + " 分和奖励 " + rewardTokens(card.reward) + "。" + (onTheme(card) ? "它切合本轮主题。" : "它不切本轮主题，诗会排名会靠后。"), "It scores " + card.points + " points now plus " + rewardTokens(card.reward) + ". " + (onTheme(card) ? "It matches this round's theme." : "It is off theme and will rank low at the gathering.")) });
          }
          const freeBooks = quick.books.filter((book) => book.enabled && book.cost === 0);
          if (freeBooks.length) {
            items.push({ title: text("打出免费的书籍卡", "Play your free book cards"), why: text("有 " + freeBooks.length + " 张不需要花笔墨，不打就浪费了。", "You have " + freeBooks.length + " that cost no ink, so playing them is pure gain.") });
          }
          if (quick.can_buy_ink && mine.ink === 0) {
            items.push({ title: text("用铜钱买笔墨", "Buy ink with coins"), why: text("作诗几乎都要笔墨，手里有 " + mine.coins + " 铜钱。", "Almost every poem needs ink and you hold " + mine.coins + " coins.") });
          }
        }
        if (view.dispatch) {
          const rongguo = view.dispatch.locations.rongguo;
          const maid = rongguo.options.find((option) => option.option === "maid");
          const greet = rongguo.options.find((option) => option.option === "greet");
          if (maid && maid.enabled) {
            items.push({ title: text("去荣国府添置丫鬟", "Hire the second maid at Rongguo Mansion"), why: text("花 7 铜钱多一个棋子，之后每轮都能多行动一次。", "Pay 7 coins for one more meeple, which is an extra action every round from now on.") });
          }
          if (greet && greet.enabled) {
            items.push({ title: text("去荣国府登门问候", "Pay a visit at Rongguo Mansion"), why: text("给自己交情最低的中立角色加 1 级，离 3 级赠礼和 5 级终局分更近。", "Raise your lowest friendship by 1, getting closer to the level-3 gift and the level-5 endgame points.") });
          }
          const take = view.dispatch.locations.poetry.options.find((option) => option.option === "take");
          const affordable = take ? take.cards.filter((card) => card.enabled) : [];
          if (affordable.length) {
            const best = affordable.slice().sort((a, b) => C.poems[b.id].points - C.poems[a.id].points || a.coin - b.coin)[0];
            items.push({ title: text("去海棠诗社取《" + C.poems[best.id].name + "》", "Take " + C.poems[best.id].name_en + " at the Poetry Society"), why: text("付 " + best.coin + " 铜钱" + (onTheme(C.poems[best.id]) ? "，而且切合本轮主题。" : "。"), "It costs " + best.coin + " coin" + (onTheme(C.poems[best.id]) ? " and matches this round's theme." : ".")) });
          }
          if (mine.poems.length) {
            const target = mine.poems.slice().sort((a, b) => C.poems[b].points - C.poems[a].points)[0];
            const missing = missingFor(mine, C.poems[target]);
            if (missing.length) {
              const wants = C.poems[target].cost;
              const place = wants.nature > mine.insp.nature ? text("大观园", "the Grand View Garden") : wants.human > mine.insp.human ? text("宁国府", "Ningguo Mansion") : wants.world > mine.insp.world ? text("长街", "Long Street") : text("荣国府领月例", "Rongguo Mansion for the stipend");
              items.push({ title: text("去" + place + "补资源", "Gather resources at " + place), why: text("写《" + C.poems[target].name + "》还缺 " + missing.join(" ") + "。", "You still need " + missing.join(" ") + " to compose " + C.poems[target].name_en + ".") });
            }
          }
        } else {
          items.push({ title: text("结束回合", "End your turn"), why: text("剩下的快速行动都做完后，点 End Turn 让下一位玩家行动。", "Once you have taken the quick actions you want, press End Turn so the next player can move.") });
        }
        return items;
      }
      if (view.stage === "gather" && isMyTurn()) {
        const available = mine.album.filter((entry) => !entry.submitted && C.poems[entry.id].grade !== "xian").map((entry) => C.poems[entry.id]);
        available.sort((a, b) => (onTheme(b) ? 1 : 0) - (onTheme(a) ? 1 : 0) || C.grades[b.grade].rank - C.grades[a.grade].rank || b.points - a.points);
        if (available.length) {
          const card = available[0];
          items.push({ title: text("提交《" + card.name + "》", "Submit " + card.name_en), why: text((onTheme(card) ? "切题，" : "不切题，") + gradeOf(card.id).name + "品，卡面 " + card.points + " 分。名次越靠前奖励越高，第一名是 4 分和 3 铜钱。", (onTheme(card) ? "On theme, " : "Off theme, ") + gradeOf(card.id).name_en + " grade, " + card.points + " points. Better ranks pay more, and first place is worth 4 points and 3 coins.") });
        } else {
          items.push({ title: text("本轮不提交", "Pass this round"), why: text("诗册里没有能提交的诗词，保留到后面再用。", "Your album has no poem you can submit, so keep them for later.") });
        }
        return items;
      }
      if (view.stage === "round_over") {
        items.push({ title: text("点 Next Round 继续", "Press Next Round"), why: text("诗会奖励已经结算，看完排名后确认即可。所有玩家都确认后才进入下一轮。", "Gathering rewards are already applied. Confirm after reading the ranking. The next round starts once everyone confirms.") });
        return items;
      }
      if (view.stage === "final_review") {
        items.push({ title: text("点 Confirm 确认终局得分", "Press Confirm"), why: text("确认后可以在 Room Control 里 Play Again。", "After everyone confirms, you can use Play Again in Room Control.") });
        return items;
      }
      items.push({ title: text("提前想好下一首诗词", "Plan your next poem"), why: text("看看展示区里哪张诗词卡的花费是你凑得齐的，下回合直接去取。", "Check which poem card in the display you can afford, then take it on your next turn.") });
      return items;
    }

    function hintRender() {
      if (!view) return `<p>${escape(text("进入游戏后这里会显示当前可以做什么。", "Hints appear here once the game starts."))}</p>`;
      const priorities = hintPriorities();
      const blocks = [hintSection(text("现在", "Right now"), `<p>${escape(hintNow())}</p>`)];
      if (priorities.length) {
        blocks.push(hintSection(text("优先级", "Priorities"), `<ol>${priorities.slice(0, 5).map((item) => `<li><strong>${escape(item.title)}</strong><br>${escape(item.why)}</li>`).join("")}</ol>`));
      }
      blocks.push(`<p class="hps-hint-line">${escape(text("建议按本局能看到的牌面给出，不保证是最优解。", "Advice is based on the cards you can see and is not guaranteed to be optimal."))}</p>`);
      return blocks.join("");
    }

    // --------------------------------------------------------------- actions
    function send(action) {
      if (!can(action.type)) return;
      if (typeof roomSessionReady !== "undefined" && !roomSessionReady) return;
      busy = true;
      selectedCard = null;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function dispatchAction(base) {
      const socialize = socialPick[base.location];
      return socialize ? Object.assign({}, base, { socialize }) : base;
    }

    function commit(kind) {
      if (!selectedCard) return;
      const id = selectedCard.id;
      if (kind === "cancel") { selectedCard = null; render(); return; }
      if (kind === "visit") send({ type: "visit", neutral: id });
      else if (kind === "display") send(dispatchAction({ type: "dispatch", meeple: selectedMeeple, location: "poetry", option: "take", card: id }));
      else if (kind === "compose") send({ type: "quick", quick: "compose", poem: id });
      else if (kind === "play_book") send({ type: "quick", quick: "play_book", book: id });
      else if (kind === "sell_book") send({ type: "quick", quick: "sell_book", book: id });
      else if (kind === "gather") send({ type: "submit_poem", poem: id });
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step) {
        selectedCard = null;
        socialPick = {};
      }
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
    }

    function resetTable() {
      view = null;
      C = null;
      selectedCard = null;
      selectedMeeple = null;
      socialPick = {};
      setupPick = { hero: null, neutrals: [] };
      activeTab = "board";
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      help.close();
      explain.exit();
      hintWidget.close();
      el("hpsLobby").classList.remove("hidden");
      el("hpsTable").classList.add("hidden");
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) resetTable();
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      const commitButton = event.target.closest("[data-hps-commit]");
      if (commitButton) { if (!commitButton.disabled) commit(commitButton.dataset.hpsCommit); return; }
      if (event.target.closest("[data-hps-confirm-box]")) return;
      const tabButton = event.target.closest("[data-hps-tab]");
      if (tabButton) { activeTab = tabButton.dataset.hpsTab; render(); return; }
      const heroPick = event.target.closest("[data-hps-pick-hero]");
      if (heroPick && !heroPick.disabled) { setupPick.hero = heroPick.dataset.hpsPickHero; render(); return; }
      const neutralPick = event.target.closest("[data-hps-pick-neutral]");
      if (neutralPick && !neutralPick.disabled) {
        const id = neutralPick.dataset.hpsPickNeutral;
        if (setupPick.neutrals.includes(id)) setupPick.neutrals = setupPick.neutrals.filter((item) => item !== id);
        else if (setupPick.neutrals.length < 2) setupPick.neutrals = setupPick.neutrals.concat(id);
        render();
        return;
      }
      const setupButton = event.target.closest("[data-hps-setup]");
      if (setupButton && !setupButton.disabled && setupPick.hero && setupPick.neutrals.length === 2) {
        send({ type: "setup", hero: setupPick.hero, neutrals: setupPick.neutrals.slice() });
        return;
      }
      const meepleButton = event.target.closest("[data-hps-meeple]");
      if (meepleButton && !meepleButton.disabled) {
        selectedMeeple = meepleButton.dataset.hpsMeeple;
        socialPick = {};
        selectedCard = null;
        render();
        return;
      }
      const socialChip = event.target.closest("[data-hps-soc]");
      if (socialChip) {
        const parts = socialChip.dataset.hpsSoc.split(":");
        const currentPick = socialPick[parts[0]];
        socialPick[parts[0]] = currentPick && currentPick.kind === parts[1] && currentPick.id === parts.slice(2).join(":") ? null : { kind: parts[1], id: parts.slice(2).join(":") };
        render();
        return;
      }
      const actionButton = event.target.closest("[data-hps-action]");
      if (actionButton && !actionButton.disabled) {
        const action = JSON.parse(actionButton.dataset.hpsAction);
        send(action.type === "dispatch" ? dispatchAction(action) : action);
        return;
      }
      const card = event.target.closest("[data-hps-select]");
      if (card) {
        const parts = card.dataset.hpsSelect.split(":");
        const next = { kind: parts[0], id: parts.slice(1).join(":") };
        selectedCard = selectedCard && selectedCard.kind === next.kind && selectedCard.id === next.id ? null : next;
        render();
        return;
      }
      const logSummary = event.target.closest(".hps-log > summary");
      if (logSummary) { logOpen = !logOpen; return; }
      const tipNode = event.target.closest("[data-hps-tip]");
      if (tipNode && !tipNode.closest("[data-hps-select], [data-hps-action], [data-hps-meeple], [data-hps-soc]")) { showTip(tipNode); return; }
      if (selectedCard) { selectedCard = null; render(); }
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest("[data-hps-select]");
      if (!card || event.target.closest("[data-hps-confirm-box]")) return;
      event.preventDefault();
      card.click();
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-hps-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button, [data-hps-select]")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-hps-tip]")) hideTip(); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (selectedCard) { selectedCard = null; render(); }
    });
    document.addEventListener("obg:help-lang", () => { if (view) render(); });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);

    el(PREFIX + "HintBtn").addEventListener("click", () => hintWidget.open());
    el(PREFIX + "HelpBtn").addEventListener("click", () => help.open());
    el(PREFIX + "ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showHaitangPoetrySocietyHeaderActions = (visible) => {
      el(PREFIX + "HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { help.close(); explain.exit(); hideTip(); hintWidget.close(); }
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.renderHaitangPoetrySocietyGameState = renderState;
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
