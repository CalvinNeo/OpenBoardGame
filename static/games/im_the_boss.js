(() => {
  "use strict";

  const GAME_ID = "im_the_boss";
  const COLORS = {
    red: { zh: "红·传媒", en: "Red Media", emoji: "📺" },
    yellow: { zh: "黄·金融", en: "Yellow Finance", emoji: "🏦" },
    blue: { zh: "蓝·科研", en: "Blue Research", emoji: "🔬" },
    orange: { zh: "橙·法律", en: "Orange Legal", emoji: "⚖️" },
    purple: { zh: "紫·政界", en: "Purple Politics", emoji: "🏛️" },
    green: { zh: "绿·科技", en: "Green Technology", emoji: "💻" }
  };
  const SEATS = [
    { shape: "●", color: "#0f766e" },
    { shape: "■", color: "#b45309" },
    { shape: "▲", color: "#1d4ed8" },
    { shape: "◆", color: "#7e22ce" },
    { shape: "★", color: "#be123c" },
    { shape: "✚", color: "#374151" }
  ];
  const KIND = {
    team: { zh: "团队牌", en: "Team card", emoji: "👥" },
    travel: { zh: "旅行牌", en: "Travel card", emoji: "✈️" },
    recruit: { zh: "招募牌", en: "Recruit card", emoji: "🤝" },
    boss: { zh: "老板牌", en: "Boss card", emoji: "👑" },
    stop: { zh: "STOP 牌", en: "STOP card", emoji: "🛑" }
  };
  const KIND_ORDER = { team: 0, travel: 1, recruit: 2, boss: 3, stop: 4 };

  const IM_THE_BOSS_EXPLAIN = {
    status: {
      zh: "状态：现在轮到谁，或者在等谁回应。轮到你行动时，收起的房间控制会显示红边。",
      en: "Status: whose turn it is or whose answer is pending. When you must act, the collapsed room controls show a red edge."
    },
    deal_info: {
      zh: "交易牌：当前是第几张交易牌，以及每份分红值多少钱。总收益等于分红份数乘以每份金额。",
      en: "Deal tile: the current deal number and the value of one dividend share. The deal's total is shares times value."
    },
    deck_info: {
      zh: "牌库与弃牌堆：还能抽多少张影响力牌，以及已经用掉多少张。牌库抽完时弃牌堆会洗回牌库。",
      en: "Deck and discard: how many influence cards can still be drawn and how many were used. The discard pile is reshuffled when the deck runs out."
    },
    announce: {
      zh: "最新动态：上一位玩家做了什么。和你有关的条目会高亮。",
      en: "Latest: what the last player just did. Entries that involve you are highlighted."
    },
    round: {
      zh: "本轮结算：一笔交易成交或失败后的结果。每位真人点击 Next Round 后才会进入下一回合。",
      en: "Round result: what happened after a deal closed or failed. The next turn starts once every human has clicked Next Round."
    },
    final: {
      zh: "终局明细：每位玩家每笔交易的收入和最终现金。所有真人确认后才会出现 Play Again。",
      en: "Final breakdown: every player's income per deal and final cash. Play Again appears once every human has confirmed."
    },
    board: {
      zh: "棋盘：16 个商机格。每格写着需要的团队和分红份数。棋子所在的格子是当前交易的位置，已成交的格子会被交易牌盖住。",
      en: "Board: 16 deal spaces. Each shows the teams it needs and its dividend shares. The pawn marks the current deal space, and completed spaces are covered by a deal tile."
    },
    pawn: {
      zh: "棋子：当前交易所在的格子。成交后棋子顺时针移到下一个空格，掷骰时会跳过已成交的格子。",
      en: "Pawn: the space of the current deal. After a deal closes the pawn moves clockwise to the next open space, and rolls skip covered spaces."
    },
    space: {
      zh: "商机格：左上角是编号，右上角是分红份数，彩色圆点是候选团队。实心粗边的颜色必须参加，细边的是候选。",
      en: "Deal space: the number is at top left, dividend shares at top right, and the coloured dots are candidate teams. Thick outlines must all take part, thin ones are choices."
    },
    players: {
      zh: "玩家区：每位玩家的投资人、公开的团队牌、手牌数、报价和现金。别人的现金在终局前隐藏。",
      en: "Players: each player's investors, face-up team cards, hand size, ask, and cash. Other players' cash stays hidden until the end."
    },
    player: {
      zh: "玩家：名字前的色块形状是座位标记。👑 表示当前老板，▶ 表示轮到行动，🃏 是手牌张数，💵 是现金。",
      en: "Player: the coloured shape is the seat marker. 👑 marks the current boss, ▶ marks whose turn it is, 🃏 is the hand size, and 💵 is cash."
    },
    deal: {
      zh: "本次交易：当前格需要的团队、总收益、老板、分红方案，以及你可以在这里执行的操作。",
      en: "Current deal: the teams this space needs, the total payout, the boss, the proposal, and the actions available here."
    },
    total: {
      zh: "总收益：分红份数乘以当前每份金额。这笔钱只能在本笔交易里分配，不能预付，也不能用以前的钱补贴。",
      en: "Total payout: dividend shares times the current share value. It can only be split inside this deal, with no advance payments and no cash from earlier deals."
    },
    requirements: {
      zh: "需求：每一组都要满足。组内标注全部的必须全部参加，标注选 N 的从候选里选满 N 个。每种颜色只能选一个具体代表。",
      en: "Requirements: every group must be satisfied. A group marked all needs every colour in it, and a group marked pick N needs N of its candidates. Each colour uses exactly one representative."
    },
    proposal: {
      zh: "分红方案：老板为每种颜色选定的代表，以及每个人能拿到的金额。老板自己拿剩余部分。代表持有者和收款的人必须确认。",
      en: "Proposal: the representative the boss picked for each colour and what each player receives. The boss keeps the remainder. Representative owners and anyone being paid must accept."
    },
    deal_actions: {
      zh: "可执行的操作：发起谈判、掷骰、补牌、接受或撤回分红、宣布成交、放弃交易、回应 STOP 或落槌，按当前阶段出现。",
      en: "Available actions: open a negotiation, roll, draw, accept or withdraw, declare closed, call off the deal, answer a STOP window, or finalise, depending on the phase."
    },
    hand: {
      zh: "你的手牌：只有你看得到。点一张牌会原地出现操作蒙版，可以打出、选目标或取消。",
      en: "Your hand: only you can see it. Tap a card to open an in-place mask where you can play it, pick a target, or cancel."
    },
    hand_limit: {
      zh: "手牌上限：最多 12 张。超过时必须弃牌，或者打出一组三张招募牌。",
      en: "Hand limit: at most 12 cards. Over the limit you must discard or play three Recruit cards."
    },
    log: {
      zh: "交易记录：按时间倒序列出本局的公开行动，和你有关的条目会高亮。",
      en: "Deal log: the public actions of this game, newest first. Entries that involve you are highlighted."
    },
    card_team: {
      zh: "团队牌：公开打出后代表牌面颜色，可以替代同色投资人。成交时用掉就弃置，没用上的在谈判结束后回手。",
      en: "Team card: once face up it represents its colour and can stand in for that investor. It is discarded if used in a closed deal, and returns to your hand if unused."
    },
    card_travel: {
      zh: "旅行牌：指定一个在场投资人，本轮谈判不能使用他，或者弃掉一张已经公开的团队牌。打出去后别人有机会用 STOP 取消。",
      en: "Travel card: send one investor present away for this negotiation, or discard a face-up team card. Other players get a chance to cancel it with STOP."
    },
    card_recruit: {
      zh: "招募牌：三张一起打出，取得一位投资人的所有权。只要还有公共投资人，就必须先招募公共的。成功后长期归你。",
      en: "Recruit card: play three together to take ownership of one investor. While public investors remain you must recruit one of those first. Ownership stays with you."
    },
    card_boss: {
      zh: "老板牌：接管当前谈判，由你当新老板并重新分配。原来的分红方案会作废，别人可以用 STOP 取消。",
      en: "Boss card: take over the negotiation as the new boss and set a new split. The old proposal is void, and anyone can cancel it with STOP."
    },
    card_stop: {
      zh: "STOP 牌：紧接旅行牌、老板牌或三张招募之后打出，取消那次出牌。不能取消另一张 STOP，也不能取消团队牌。",
      en: "STOP card: played right after a Travel, Boss, or three-card Recruit to cancel it. It cannot cancel another STOP or a team card."
    },
    builder: {
      zh: "方案编辑：点颜色圆点选择参加的代表，用加号和减号调整给每个人的分红。发送前其他人不会看到草稿。",
      en: "Proposal builder: tap colour dots to pick representatives and use plus and minus to adjust each payout. Nobody else sees the draft until you send it."
    },
    ask: {
      zh: "报价：你希望从整笔交易拿到的总额。报价只是谈判信号，不会自动成交，老板提案时会参考。",
      en: "Ask: the total you want from this deal. It is a negotiating signal, not a payment, and the boss sees it when proposing."
    }
  };

  const IM_THE_BOSS_HELP = {
    gameId: GAME_ID,
    title: { zh: "我是大老板", en: "I'm the Boss!" },
    basic: {
      win: {
        zh: "市场关闭时现金(💵)最多的人获胜，同额并列。",
        en: "Whoever holds the most cash (💵) when the market closes wins, and ties are shared."
      },
      turn: {
        zh: "轮到你时，在当前格发起谈判，或者掷骰移动后在新格谈判或抽 3 张牌。",
        en: "On your turn either open a negotiation on the current space, or roll the die and then negotiate on the new space or draw 3 cards."
      },
      key: {
        zh: "凑齐商机要求的团队，谈好每个人的分红，并在别人搅局之前落槌。",
        en: "Assemble the teams a deal needs, agree everyone's payout, and close before anyone wrecks it."
      }
    },
    sections: [
      {
        label: { zh: "目标与终局", en: "Goal and ending" },
        html: {
          zh: "<p>每个玩家都是投资人，靠谈成交易赚钱。一笔交易的总收益等于「分红份数 × 当前交易牌的每份金额」。</p>"
            + "<table><thead><tr><th>交易牌</th><th>每份分红</th><th>成交后的终局骰</th></tr></thead><tbody>"
            + "<tr><td>#1 到 #3</td><td>$2M</td><td>不掷</td></tr>"
            + "<tr><td>#4 到 #6</td><td>$3M</td><td>不掷</td></tr>"
            + "<tr><td>#7 到 #9</td><td>$4M</td><td>不掷</td></tr>"
            + "<tr><td>#10</td><td>$5M</td><td>掷出 1 结束</td></tr>"
            + "<tr><td>#11</td><td>$5M</td><td>掷出 1 或 2 结束</td></tr>"
            + "<tr><td>#12</td><td>$5M</td><td>掷出 1 到 3 结束</td></tr>"
            + "<tr><td>#13</td><td>$5M</td><td>掷出 1 到 4 结束</td></tr>"
            + "<tr><td>#14</td><td>$5M</td><td>掷出 1 到 5 结束</td></tr>"
            + "<tr><td>#15</td><td>$5M</td><td>成交即结束</td></tr>"
            + "</tbody></table>"
            + "<p>终局骰在钱结算之后才掷，所以最后一笔收入照常计入。补牌、谈判失败和抢老板都不会触发终局骰。</p>",
          en: "<p>Everyone is an investor trying to close deals for cash. A deal's total payout is its dividend shares multiplied by the value of one share on the current deal tile.</p>"
            + "<table><thead><tr><th>Deal tile</th><th>Share value</th><th>End die after closing</th></tr></thead><tbody>"
            + "<tr><td>#1 to #3</td><td>$2M</td><td>No roll</td></tr>"
            + "<tr><td>#4 to #6</td><td>$3M</td><td>No roll</td></tr>"
            + "<tr><td>#7 to #9</td><td>$4M</td><td>No roll</td></tr>"
            + "<tr><td>#10</td><td>$5M</td><td>Ends on 1</td></tr>"
            + "<tr><td>#11</td><td>$5M</td><td>Ends on 1 or 2</td></tr>"
            + "<tr><td>#12</td><td>$5M</td><td>Ends on 1 to 3</td></tr>"
            + "<tr><td>#13</td><td>$5M</td><td>Ends on 1 to 4</td></tr>"
            + "<tr><td>#14</td><td>$5M</td><td>Ends on 1 to 5</td></tr>"
            + "<tr><td>#15</td><td>$5M</td><td>Ends on closing</td></tr>"
            + "</tbody></table>"
            + "<p>The end die is rolled after the money is paid, so the last deal still counts. Drawing cards, failing a deal, and taking over as boss never trigger the end die.</p>"
        }
      },
      {
        label: { zh: "回合流程", en: "Your turn" },
        html: {
          zh: "<p>轮到你时只能二选一。</p><ul>"
            + "<li>在当前格发起谈判，你成为这笔交易的老板。</li>"
            + "<li>掷骰把棋子顺时针移动，已经成交的格子跳过不计步。移动后可以发起谈判，或者抽 3 张影响力牌并结束回合。</li></ul>"
            + "<p>不能站在原地直接补牌，也不能补牌后再谈判。下一回合从最终老板左手边开始。</p>",
          en: "<p>On your turn you choose one of two options.</p><ul>"
            + "<li>Open a negotiation on the current space, which makes you the boss of that deal.</li>"
            + "<li>Roll the die and move the pawn clockwise, skipping covered spaces. After moving you may open a negotiation, or draw 3 influence cards and end your turn.</li></ul>"
            + "<p>You cannot draw without moving, and you cannot draw and then negotiate. The next turn starts with the player to the final boss's left.</p>"
        }
      },
      {
        label: { zh: "谈判与分红", en: "Negotiation and payouts" },
        html: {
          zh: "<p>谈判一开始，所有玩家都可以随时行动，不必等自己的回合。</p><ul>"
            + "<li>报价：登记你希望从整笔交易拿到的总额，它只是谈判信号。</li>"
            + "<li>团队牌要先公开到桌面，才能作为代表谈条件。公开后在本次谈判结束前不能收回。</li>"
            + "<li>老板提案：为每个必需颜色选一个具体代表，再填写每个人的分红。老板自己拿剩余部分。</li>"
            + "<li>确认：代表持有者，以及方案里收款大于 0 的玩家必须确认。老板改方案或局面变化后，确认清空。</li>"
            + "<li>老板可以随时宣布失败，即使存在可行方案。</li></ul>"
            + "<p>每种颜色只能选一个代表，同色不能重复凑数。付款只能来自本笔交易的收入，不能预付，也不能用以前的钱补贴。</p>",
          en: "<p>Once a negotiation is open every player can act at any time, without waiting for their own turn.</p><ul>"
            + "<li>Ask: post the total you want from the deal. It is a signal, not a payment.</li>"
            + "<li>Team cards must be face up on the table before they can represent a team, and they stay there until the negotiation ends.</li>"
            + "<li>Proposal: the boss picks one representative for each required colour and fills in a payout per player. The boss keeps the remainder.</li>"
            + "<li>Acceptance: representative owners and anyone paid more than 0 must accept. A new proposal or a changed situation clears acceptances.</li>"
            + "<li>The boss may call off the negotiation at any time, even when a workable deal exists.</li></ul>"
            + "<p>Each colour uses exactly one representative. Payouts can only come from this deal's income, with no advance payments and no cash from earlier deals.</p>"
        }
      },
      {
        label: { zh: "五类影响力牌", en: "The five influence cards" },
        html: {
          zh: "<table><thead><tr><th>牌</th><th>数量</th><th>作用</th><th>结算</th></tr></thead><tbody>"
            + "<tr><td>团队牌(👥)</td><td>24</td><td>每色 4 张，公开后代表该颜色</td><td>成交用掉的弃置，没用的回手</td></tr>"
            + "<tr><td>旅行牌(✈️)</td><td>21</td><td>每色 3 张加 3 张万能，指定一个在场投资人或一张公开的团队牌</td><td>投资人本轮不可用，结束后恢复。团队牌与旅行牌一起弃置</td></tr>"
            + "<tr><td>招募牌(🤝)</td><td>33</td><td>三张一起打出，取得一位投资人的所有权</td><td>成功后长期归你，谈判失败也不撤销</td></tr>"
            + "<tr><td>老板牌(👑)</td><td>10</td><td>接管当前谈判</td><td>你成为新老板，原方案作废</td></tr>"
            + "<tr><td>STOP 牌(🛑)</td><td>10</td><td>取消刚打出的旅行牌、老板牌或三张招募</td><td>STOP 和被取消的牌一起弃置</td></tr>"
            + "</tbody></table>"
            + "<p>只要公共区还有投资人，就必须先招募公共投资人。同一笔交易里每种颜色仍然只选一个代表。</p>",
          en: "<table><thead><tr><th>Card</th><th>Count</th><th>Effect</th><th>Afterwards</th></tr></thead><tbody>"
            + "<tr><td>Team card (👥)</td><td>24</td><td>4 per colour, represents that colour once face up</td><td>Discarded if used in a closed deal, returned to hand if unused</td></tr>"
            + "<tr><td>Travel card (✈️)</td><td>21</td><td>3 per colour plus 3 wild, targets one investor present or one face-up team card</td><td>The investor sits out this negotiation and returns afterwards. A targeted team card is discarded with the travel card</td></tr>"
            + "<tr><td>Recruit card (🤝)</td><td>33</td><td>Play three together to take ownership of one investor</td><td>Ownership stays with you even if the negotiation fails</td></tr>"
            + "<tr><td>Boss card (👑)</td><td>10</td><td>Take over the current negotiation</td><td>You become the new boss and the old proposal is void</td></tr>"
            + "<tr><td>STOP card (🛑)</td><td>10</td><td>Cancels a Travel, Boss, or three-card Recruit play</td><td>STOP and the cancelled cards are discarded together</td></tr>"
            + "</tbody></table>"
            + "<p>While any public investor remains you must recruit a public one first. Each colour still uses a single representative per deal.</p>"
        }
      },
      {
        label: { zh: "STOP 窗口", en: "STOP windows" },
        html: {
          zh: "<p>有人打出旅行牌、老板牌或三张招募后，游戏进入响应窗口。其他玩家按座次逐一表态，可以打出 STOP，也可以放弃。全部放弃后，原出牌才生效。</p>"
            + "<p>STOP 可以用来保护别人的牌，只要你想让那笔交易继续。STOP 不能取消另一张 STOP，也不能取消团队牌。</p>",
          en: "<p>After a Travel, Boss, or three-card Recruit play the game opens a response window. Every other player is asked in seat order and may play a STOP or decline. The play takes effect only after everyone declines.</p>"
            + "<p>You may use a STOP to protect another player's card when you want that deal to go through. A STOP cannot cancel another STOP or a team card.</p>"
        }
      },
      {
        label: { zh: "成交与失败", en: "Closing and failing" },
        html: {
          zh: "<p>方案合法且必要参与方都确认后，老板宣布成交。其他玩家逐一确认不干预，然后老板落槌结算。有人干预就回到谈判。</p><ul>"
            + "<li>成交：银行按方案付款，用掉的团队牌弃置，其余团队牌回手，清除旅行状态，交易牌盖住该格，棋子移到下一个空格。</li>"
            + "<li>失败：没有收入，棋子不动，交易牌不消耗，桌上没被旅行送走的团队牌回手，已经成功的招募保留。</li></ul>"
            + "<p>每轮结算后游戏会暂停，所有真人点击 Next Round 才继续。</p>",
          en: "<p>Once the proposal is valid and every required party has accepted, the boss declares the deal closed. Each other player confirms no intervention, and then the boss finalises it. Any intervention returns the game to negotiation.</p><ul>"
            + "<li>Closed: the bank pays as proposed, used team cards are discarded, unused team cards return to hand, travel status clears, the deal tile covers the space, and the pawn moves to the next open space.</li>"
            + "<li>Failed: nobody is paid, the pawn stays, the deal tile is not used up, team cards still on the table return to hand, and completed recruits stay.</li></ul>"
            + "<p>The game pauses after every settled round, and it continues once every human has clicked Next Round.</p>"
        }
      },
      {
        label: { zh: "手牌上限", en: "Hand limit" },
        html: {
          zh: "<p>手牌上限是 12 张。抽牌或谈判结束返还团队牌后如果超限，必须立刻弃牌到 12 张，或者打出一组三张招募。超限整理时打出的招募同样可以被 STOP 取消。</p>",
          en: "<p>The hand limit is 12 cards. If drawing or returned team cards push you over it, you must discard down to 12 or play three Recruit cards. A recruit played while trimming can still be stopped.</p>"
        }
      },
      {
        label: { zh: "可选变体", en: "Variants" },
        html: {
          zh: "<p>开局配置在 Room Control 里，开局后不再改动。</p><ul>"
            + "<li>短局：只使用 #1 到 #9 交易牌，第 9 笔成交后直接结束。</li>"
            + "<li>固定回合顺序：下一回合仍从原回合玩家左手边开始，抢老板不改变顺序。</li>"
            + "<li>十张必须谈判：回合开始时手牌达到 10 张就必须谈判，可以先掷骰换格，但不能补牌。</li></ul>",
          en: "<p>Setup options live in Room Control and cannot change once the game starts.</p><ul>"
            + "<li>Short game: only deal tiles #1 to #9 are used, and the game ends after deal #9 closes.</li>"
            + "<li>Fixed turn order: the next turn still starts to the original player's left, so taking over as boss does not change the order.</li>"
            + "<li>Must deal at ten: with 10 or more cards at the start of your turn you must negotiate. You may still roll to move first, but you cannot draw.</li></ul>"
        }
      },
      {
        label: { zh: "电子版约定", en: "Digital conventions" },
        html: {
          zh: "<p>这些是电子版为了能在线操作而做的约定。</p><ul>"
            + "<li>金额以整数百万记录，别人的现金在终局前隐藏。</li>"
            + "<li>开局由起始玩家自己选择棋子起始格。</li>"
            + "<li>电脑不理解聊天文字，只响应报价、分红方案和卡牌。</li></ul>",
          en: "<p>These conventions make the table game playable online.</p><ul>"
            + "<li>Money is tracked in whole millions, and other players' cash is hidden until the end.</li>"
            + "<li>The first player places the pawn on the opening space themselves.</li>"
            + "<li>Bots do not read chat text. They respond to asks, proposals, and cards.</li></ul>"
        }
      }
    ]
  };

  const panel = document.getElementById("imTheBossPanel");
  const header = document.getElementById("imTheBossHeaderActions");
  const byId = (suffix) => document.getElementById("imTheBoss" + suffix);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const say = (zh, en) => (lang() === "en" ? en : zh);
  const colorLabel = (color) => (COLORS[color] ? say(COLORS[color].zh, COLORS[color].en) : String(color || ""));
  const colorEmoji = (color) => (COLORS[color] ? COLORS[color].emoji : "❔");
  const kindLabel = (kind) => (KIND[kind] ? say(KIND[kind].zh, KIND[kind].en) : String(kind || ""));
  const money = (amount) => "$" + amount + "M";
  const connected = () => typeof socket !== "undefined" && Boolean(socket && socket.connected);

  let view = null;
  let sending = false;
  let sendTimer = null;
  let selectedCard = null;
  let selectedTarget = null;
  let maskTargets = [];
  let pickSpace = null;
  let draft = null;
  let draftKey = "";
  let askDraft = null;
  let askKey = "";
  let tipTimer = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;

  const legal = (type) => Boolean(view && (view.legal_actions || []).includes(type));
  const playerName = (pid) => {
    const row = view && (view.players || []).find((player) => player.player_id === pid);
    return row ? row.name : String(pid || "");
  };
  const playerRow = (pid) => (view && (view.players || []).find((player) => player.player_id === pid)) || null;

  function awaitingMe() {
    if (!view || view.game_over) return legal("confirm_end") || legal("play_again");
    if (view.phase === "place_pawn" || view.phase === "turn_choice" || view.phase === "after_move") {
      return view.current_turn === view.you;
    }
    if (view.phase === "stop_window") return Boolean(view.pending && view.pending.polled === view.you);
    if (view.phase === "close_check") return Boolean(view.close_poll && view.close_poll.polled === view.you);
    if (view.phase === "gavel") return view.boss === view.you;
    if (view.phase === "hand_limit") return (view.hand_limit_queue || []).includes(view.you);
    if (view.phase === "round_end") return legal("next_round");
    if (view.phase === "negotiation") {
      if (view.boss === view.you) return true;
      const proposal = view.proposal;
      return Boolean(proposal && proposal.valid && (proposal.required || []).includes(view.you)
        && !(proposal.accepted || []).includes(view.you));
    }
    return false;
  }

  /* ------------------------------------------------------------------ *
   * Small builders
   * ------------------------------------------------------------------ */
  function button(label, action, options) {
    const opts = options || {};
    const node = el("button", "itb-btn"
      + (opts.primary ? " itb-btn-primary" : "")
      + (opts.good ? " itb-btn-good" : "")
      + (opts.warn ? " itb-btn-warn" : "")
      + (opts.small ? " itb-btn-small" : ""), label);
    node.type = "button";
    node.dataset.itbAction = action;
    if (opts.disabled) node.disabled = true;
    if (opts.tip) node.dataset.itbTip = opts.tip;
    return node;
  }

  function chip(color, options) {
    const opts = options || {};
    const node = el(opts.action ? "button" : "span", "itb-chip itb-c-" + color
      + (opts.required ? " is-required" : "")
      + (opts.chosen ? " is-chosen" : "")
      + (opts.out ? " is-out" : "")
      + (opts.action ? " itb-chip-btn" : ""));
    if (opts.action) {
      node.type = "button";
      node.dataset.itbColor = color;
    }
    node.append(el("span", null, colorEmoji(color)));
    if (opts.text) node.append(el("span", null, opts.text));
    if (opts.tip) node.dataset.itbTip = opts.tip;
    node.setAttribute("aria-label", colorLabel(color));
    return node;
  }

  function badge(text, className) {
    return el("span", "itb-badge" + (className ? " " + className : ""), text);
  }

  /* ------------------------------------------------------------------ *
   * Status and announcements
   * ------------------------------------------------------------------ */
  function statusText() {
    if (!view) return "Waiting to start";
    const me = view.you;
    const turnName = playerName(view.current_turn);
    const bossName = playerName(view.boss);
    switch (view.phase) {
      case "place_pawn":
        return view.current_turn === me
          ? say("选一个格子作为棋子起点", "Choose the opening deal space")
          : say(turnName + " 正在选择棋子起点", turnName + " is choosing the opening space");
      case "turn_choice":
        return view.current_turn === me
          ? say("轮到你：在当前格发起谈判，或掷骰移动", "Your turn: open a negotiation here, or roll and move")
          : say("轮到 " + turnName + " 选择行动", "It is " + turnName + "'s turn to choose");
      case "after_move":
        return view.current_turn === me
          ? say("移动完成：发起谈判，或抽 3 张牌", "Moved: open a negotiation, or draw 3 cards")
          : say(turnName + " 正在决定谈判还是补牌", turnName + " is deciding between negotiating and drawing");
      case "negotiation":
        return say("谈判中，老板是 " + bossName, "Negotiation open, boss: " + bossName);
      case "stop_window": {
        const polled = view.pending ? playerName(view.pending.polled) : "";
        return view.pending && view.pending.polled === me
          ? say("轮到你回应：是否使用 STOP", "Your answer: play STOP or decline")
          : say("等待 " + polled + " 回应 STOP 窗口", "Waiting for " + polled + " to answer the STOP window");
      }
      case "close_check": {
        const polled = view.close_poll ? playerName(view.close_poll.polled) : "";
        return view.close_poll && view.close_poll.polled === me
          ? say("老板宣布成交：你是否干预", "The boss declared the deal closed: intervene or pass")
          : say("等待 " + polled + " 确认不干预", "Waiting for " + polled + " to confirm no intervention");
      }
      case "gavel":
        return view.boss === me
          ? say("全员不干预：轮到你落槌", "Everyone passed: finalise the deal")
          : say("等待老板 " + bossName + " 落槌", "Waiting for boss " + bossName + " to finalise");
      case "hand_limit": {
        const queue = view.hand_limit_queue || [];
        return queue.includes(me)
          ? say("手牌超过 12 张：请弃牌或招募", "Your hand is over 12 cards: discard or recruit")
          : say("等待 " + playerName(queue[0]) + " 整理手牌", "Waiting for " + playerName(queue[0]) + " to trim their hand");
      }
      case "round_end":
        return say("本轮结算完成，等待 Next Round", "Round settled, waiting for Next Round");
      case "game_over":
        return say("游戏结束", "Game over");
      default:
        return String(view.phase || "");
    }
  }

  function describe(entry) {
    if (!entry) return "";
    const who = entry.player ? playerName(entry.player) : (entry.boss ? playerName(entry.boss) : "");
    switch (entry.kind) {
      case "pawn_placed":
        return who + say(" 把棋子放在第 " + entry.space + " 格", " placed the pawn on deal " + entry.space);
      case "moved":
        return who + say(" 掷出 " + entry.roll + "，移到第 " + entry.space + " 格",
          " rolled " + entry.roll + " and moved to deal " + entry.space);
      case "cards_drawn":
        return who + say(" 抽了 " + entry.count + " 张牌", " drew " + entry.count + " cards");
      case "negotiation_started":
        return who + say(" 在第 " + entry.space + " 格发起谈判，总收益 " + money(entry.total),
          " opened a negotiation on deal " + entry.space + " worth " + money(entry.total));
      case "team_played":
        return who + say(" 亮出 " + colorLabel(entry.color) + " 团队牌", " showed a " + colorLabel(entry.color) + " team card");
      case "ask_set":
        return who + say(" 报价 " + money(entry.amount), " asks for " + money(entry.amount));
      case "proposal":
        return who + say(" 提出分红方案，总额 " + money(entry.total), " proposed a split of " + money(entry.total));
      case "accepted":
        return who + say(" 接受了方案", " accepted the proposal");
      case "withdrawn":
        return who + say(" 撤回了同意", " withdrew their acceptance");
      case "travel_played":
        return who + say(" 打出旅行牌", " played a Travel card");
      case "recruit_played":
        return who + say(" 招募 " + colorLabel(entry.color) + " 投资人", " recruited the " + colorLabel(entry.color) + " investor");
      case "boss_played":
        return who + say(" 打出老板牌", " played a Boss card");
      case "stop_window":
        return say("STOP 响应窗口：" + playerName(entry.actor) + " 的出牌", "STOP window for " + playerName(entry.actor) + "'s play");
      case "stop_played":
        return who + say(" 用 STOP 取消了 " + playerName(entry.actor) + " 的出牌",
          " stopped " + playerName(entry.actor) + "'s play");
      case "play_resolved":
        return playerName(entry.actor) + say(" 的出牌生效", "'s play took effect");
      case "close_declared":
        return who + say(" 宣布成交", " declared the deal closed");
      case "gavel":
        return who + say(" 准备落槌", " is ready to finalise");
      case "deal_settled":
        return say("第 " + entry.deal_no + " 号交易成交，总额 " + money(entry.total),
          "Deal " + entry.deal_no + " closed for " + money(entry.total));
      case "deal_failed":
        return say("第 " + entry.deal_no + " 号交易失败", "Deal " + entry.deal_no + " failed");
      case "discarded":
        return who + say(" 弃掉一张" + kindLabel(entry.kind), " discarded a " + kindLabel(entry.kind));
      case "game_over":
        return say("游戏结束", "Game over");
      default:
        return String(entry.kind || "");
    }
  }

  const involvesMe = (entry) => Boolean(entry && view
    && (entry.player === view.you || entry.actor === view.you || entry.boss === view.you));

  function renderStatus() {
    byId("Status").textContent = statusText();
    if (!view) {
      byId("DealInfo").textContent = "Deal —";
      byId("DeckInfo").textContent = "Deck —";
      return;
    }
    byId("DealInfo").textContent = say("交易牌 #" + view.deal_no + "/" + view.deal_count + " · 每份 " + money(view.deal_value),
      "Deal #" + view.deal_no + "/" + view.deal_count + " · " + money(view.deal_value) + "/share");
    byId("DeckInfo").textContent = say("牌库 " + view.deck_count + " · 弃牌 " + view.discard_count,
      "Deck " + view.deck_count + " · Discard " + view.discard_count);
  }

  function renderAnnounce() {
    const node = byId("Announce");
    const log = view ? view.log || [] : [];
    const last = log.length ? log[log.length - 1] : null;
    if (!last) {
      node.classList.add("hidden");
      node.textContent = "";
      return;
    }
    node.textContent = describe(last);
    node.classList.toggle("is-mine", involvesMe(last));
    node.classList.remove("hidden");
  }

  /* ------------------------------------------------------------------ *
   * Board
   * ------------------------------------------------------------------ */
  function spaceTip(space) {
    const parts = space.groups.map((group) => {
      const names = group.colors.map(colorLabel).join(" / ");
      const need = group.count === group.colors.length
        ? say("全部", "all")
        : say("选 " + group.count, "pick " + group.count);
      return names + "（" + need + "）";
    });
    const worth = view ? money(space.dividend * view.deal_value) : "";
    return say("第 " + space.id + " 格：需要 " + parts.join("，") + " · " + space.teams + " 个团队 · "
      + space.dividend + " 份分红 · 当前值 " + worth,
    "Deal " + space.id + ": needs " + parts.join(", ") + " · " + space.teams + " teams · "
      + space.dividend + " shares · worth " + worth + " now");
  }

  function renderBoard() {
    const board = byId("Board");
    board.replaceChildren();
    byId("BoardTitle").textContent = say("棋盘", "Deal board");
    if (!view) {
      byId("PawnInfo").textContent = "";
      return;
    }
    const covered = view.covered || [];
    byId("PawnInfo").textContent = say("📍 第 " + (view.pawn + 1) + " 格 · 已成交 " + covered.length + " 格",
      "📍 Deal " + (view.pawn + 1) + " · " + covered.length + " closed");
    view.board.forEach((space) => {
      const tile = el("button", "itb-space");
      tile.type = "button";
      tile.dataset.itbSpace = String(space.index);
      const coverIndex = covered.indexOf(space.index);
      if (space.index === view.pawn) tile.classList.add("is-current");
      if (coverIndex >= 0) tile.classList.add("is-covered");
      if (pickSpace === space.index) tile.classList.add("is-pick");
      tile.setAttribute("data-im-the-boss-explain", "space");
      tile.dataset.itbTip = spaceTip(space);
      const top = el("span", "itb-space-top");
      top.append(el("span", "itb-space-id", String(space.id).padStart(2, "0")),
        el("span", "itb-space-shares", "💵×" + space.dividend));
      const groups = el("span", "itb-space-groups");
      space.groups.forEach((group, index) => {
        if (index) groups.append(el("span", "itb-group-sep"));
        group.colors.forEach((color) => {
          const required = group.count === group.colors.length;
          const dot = el("span", "itb-chip itb-c-" + color + (required ? " is-required" : ""), colorEmoji(color));
          groups.append(dot);
        });
      });
      const mark = el("span", "itb-space-mark");
      if (space.index === view.pawn) mark.append(el("span", null, "📍"));
      if (coverIndex >= 0) mark.append(el("span", null, "✔ #" + (coverIndex + 1)));
      tile.append(top, groups, mark);
      board.append(tile);
    });
  }

  /* ------------------------------------------------------------------ *
   * Players
   * ------------------------------------------------------------------ */
  function renderPlayers() {
    const host = byId("Players");
    host.replaceChildren();
    byId("PlayersTitle").textContent = say("玩家", "Players");
    if (!view) {
      byId("RoundInfo").textContent = "";
      return;
    }
    byId("RoundInfo").textContent = say("第 " + view.turn + " 回合", "Turn " + view.turn);
    view.players.forEach((player) => {
      const row = el("div", "itb-player");
      if (player.player_id === view.boss) row.classList.add("is-boss");
      if (player.player_id === view.current_turn) row.classList.add("is-turn");
      if (player.player_id === view.you) row.classList.add("is-me");
      row.setAttribute("data-im-the-boss-explain", "player");
      const name = el("div", "itb-player-name");
      const seat = el("span", "itb-seat", SEATS[(player.seat || 0) % SEATS.length].shape);
      seat.style.background = SEATS[(player.seat || 0) % SEATS.length].color;
      seat.dataset.itbTip = player.name;
      name.append(seat, document.createTextNode(player.name));
      if (player.is_bot) name.append(badge("🤖"));
      if (player.player_id === view.boss) name.append(badge("👑 " + say("老板", "boss"), "is-boss"));
      if (player.player_id === view.current_turn && !view.game_over) {
        name.append(badge("▶ " + say("行动中", "acting"), "is-turn"));
      }
      if (player.ready && (view.phase === "round_end" || view.game_over)) {
        name.append(badge("✓", "is-ok"));
      }
      const cash = el("div", "itb-player-money",
        player.money == null ? "💵 ?" : "💵 " + money(player.money));
      cash.dataset.itbTip = player.money == null
        ? say("别人的现金在终局前隐藏。", "Other players' cash is hidden until the end.")
        : money(player.money);
      row.append(name, cash);
      const details = el("div", "itb-player-row");
      (player.investors || []).forEach((color) => {
        details.append(chip(color, { tip: colorLabel(color) + say(" 投资人", " investor") }));
      });
      (player.table_cards || []).forEach((card) => {
        details.append(chip(card.color, { text: say("团队", "team"), tip: say("已公开的团队牌", "Face-up team card") }));
      });
      const handBadge = el("span", null, "🃏 " + player.hand_count);
      handBadge.dataset.itbTip = say("手牌张数", "Hand size");
      details.append(handBadge);
      if (player.ask != null) {
        const ask = el("span", null, say("要价 ", "ask ") + money(player.ask));
        ask.setAttribute("data-im-the-boss-explain", "ask");
        details.append(ask);
      }
      if (!(player.investors || []).length && !(player.table_cards || []).length) {
        details.append(el("span", null, say("暂无投资人", "no investor yet")));
      }
      row.append(details);
      host.append(row);
    });
  }

  /* ------------------------------------------------------------------ *
   * Deal panel
   * ------------------------------------------------------------------ */
  function availableReps(color) {
    const reps = [];
    if (!view) return reps;
    const investor = (view.investors || []).find((row) => row.color === color);
    if (investor && investor.owner !== "public" && !investor.travelling) {
      reps.push({ color: color, kind: "investor", owner: investor.owner, card: null });
    }
    (view.players || []).forEach((player) => {
      (player.table_cards || []).forEach((card) => {
        if (card.color === color) {
          reps.push({ color: color, kind: "team", owner: player.player_id, card: card.id });
        }
      });
    });
    return reps;
  }

  const sameRep = (a, b) => Boolean(a && b && a.kind === b.kind && a.owner === b.owner && a.color === b.color
    && (a.card || null) === (b.card || null));

  function repText(rep) {
    const owner = playerName(rep.owner);
    return rep.kind === "investor"
      ? owner + say(" 的投资人", "'s investor")
      : owner + say(" 的团队牌", "'s team card");
  }

  const ownScore = (reps) => (reps.some((rep) => rep.owner === view.you) ? 1 : 0);

  function resetDraft() {
    draft = { reps: {}, payouts: {} };
    if (!view) return;
    const proposal = view.proposal;
    if (proposal && proposal.valid) {
      proposal.reps.forEach((rep) => { draft.reps[rep.color] = rep; });
      Object.keys(proposal.payouts || {}).forEach((pid) => {
        if (pid !== view.you) draft.payouts[pid] = proposal.payouts[pid];
      });
      return;
    }
    view.space.groups.forEach((group) => {
      const options = group.colors
        .map((color) => ({ color: color, reps: availableReps(color) }))
        .filter((option) => option.reps.length)
        .sort((left, right) => ownScore(right.reps) - ownScore(left.reps));
      options.slice(0, group.count).forEach((option) => {
        const sorted = option.reps.slice().sort((left, right) => ownScore([right]) - ownScore([left]));
        draft.reps[option.color] = sorted[0];
      });
    });
    const counts = {};
    Object.values(draft.reps).forEach((rep) => {
      if (rep.owner !== view.you) counts[rep.owner] = (counts[rep.owner] || 0) + 1;
    });
    let budget = view.total;
    Object.keys(counts).forEach((pid) => {
      const ask = (view.asks || {})[pid];
      const fair = Math.max(1, Math.round(view.total * counts[pid] / (view.space.teams + 1)));
      const amount = Math.min(budget, ask != null ? ask : fair);
      draft.payouts[pid] = amount;
      budget -= amount;
    });
  }

  function draftState() {
    const groupsOk = view.space.groups.every((group) =>
      group.colors.filter((color) => draft.reps[color]).length === group.count);
    const repsOk = Object.keys(draft.reps).every((color) =>
      availableReps(color).some((rep) => sameRep(rep, draft.reps[color])));
    const paid = Object.values(draft.payouts).reduce((sum, amount) => sum + amount, 0);
    return { groupsOk: groupsOk, repsOk: repsOk, paid: paid, keep: view.total - paid, valid: groupsOk && repsOk && paid <= view.total };
  }

  function renderRequirements() {
    const host = byId("Requirements");
    host.replaceChildren();
    if (!view) return;
    const space = view.space;
    const intro = el("div", "itb-note", say("第 " + space.id + " 格需要 " + space.teams + " 个团队，共 " + space.dividend + " 份分红",
      "Deal " + space.id + " needs " + space.teams + " teams and pays " + space.dividend + " shares"));
    host.append(intro);
    space.groups.forEach((group) => {
      const row = el("div", "itb-req-group");
      const all = group.count === group.colors.length;
      row.append(el("span", "itb-req-label", all ? say("全部参加", "all of") : say("选 " + group.count + " 个", "pick " + group.count)));
      group.colors.forEach((color) => {
        const reps = availableReps(color);
        const investor = (view.investors || []).find((item) => item.color === color);
        let tip = colorLabel(color);
        if (!reps.length) tip += say("：目前没有可用代表", ": no representative available");
        else tip += "：" + reps.map(repText).join(" / ");
        if (investor && investor.travelling) tip += say("（旅行中）", " (travelling)");
        row.append(chip(color, { required: all, out: !reps.length, tip: tip }));
      });
      host.append(row);
    });
  }

  function renderProposal() {
    const host = byId("Proposal");
    host.replaceChildren();
    if (!view) return;
    const proposal = view.proposal;
    if (!proposal) {
      host.append(el("p", "itb-empty", say("还没有分红方案。", "No proposal yet.")));
      return;
    }
    const card = el("div", "itb-prop-card");
    const head = el("div", "itb-row-between");
    head.append(el("strong", null, say(playerName(proposal.by) + " 的方案", playerName(proposal.by) + "'s proposal")));
    head.append(el("span", "itb-note", proposal.valid
      ? say("有效", "valid")
      : say("已失效，需要重提", "no longer valid, propose again")));
    card.append(head);
    const reps = el("div", "itb-prop-reps");
    proposal.reps.forEach((rep) => {
      const node = el("span", "itb-rep");
      node.append(chip(rep.color), el("span", null, repText(rep)));
      reps.append(node);
    });
    card.append(reps);
    const grid = el("div", "itb-payouts");
    const accepted = proposal.accepted || [];
    const required = proposal.required || [];
    view.players.forEach((player) => {
      const amount = proposal.payouts[player.player_id] || 0;
      if (!amount && !required.includes(player.player_id)) return;
      const name = el("span", "itb-payout-name" + (player.player_id === view.you ? " is-me" : ""),
        player.name + (player.player_id === proposal.by ? " 👑" : ""));
      const value = el("span", "itb-payout-amount", money(amount));
      let state = "";
      if (player.player_id === proposal.by) state = say("老板", "boss");
      else if (accepted.includes(player.player_id)) state = "✓ " + say("已确认", "accepted");
      else if (required.includes(player.player_id)) state = "⏳ " + say("待确认", "waiting");
      grid.append(name, value, el("span", "itb-payout-state", state));
    });
    card.append(grid);
    host.append(card);
  }

  function renderBuilder(host) {
    const box = el("div", "itb-builder");
    box.setAttribute("data-im-the-boss-explain", "builder");
    box.append(el("strong", null, say("拟定分红方案", "Build a proposal")));
    view.space.groups.forEach((group) => {
      const row = el("div", "itb-req-group");
      const all = group.count === group.colors.length;
      row.append(el("span", "itb-req-label", all ? say("全部参加", "all of") : say("选 " + group.count + " 个", "pick " + group.count)));
      group.colors.forEach((color) => {
        const reps = availableReps(color);
        const chosen = Boolean(draft.reps[color]);
        const node = chip(color, {
          action: true,
          required: all,
          chosen: chosen,
          out: !reps.length,
          tip: reps.length ? reps.map(repText).join(" / ") : say("没有可用代表", "no representative available")
        });
        if (chosen) node.classList.add("is-on");
        if (!reps.length) node.disabled = true;
        row.append(node);
      });
      box.append(row);
    });
    const chosen = Object.keys(draft.reps);
    if (chosen.length) {
      const list = el("div", "itb-prop-reps");
      chosen.forEach((color) => {
        const rep = draft.reps[color];
        const reps = availableReps(color);
        const item = el("span", "itb-rep");
        item.append(chip(color), el("span", null, repText(rep)));
        if (reps.length > 1) {
          const cycle = el("button", "itb-btn itb-btn-small", "↻");
          cycle.type = "button";
          cycle.dataset.itbCycle = color;
          cycle.dataset.itbTip = say("换一个代表", "Pick another representative");
          item.append(cycle);
        }
        list.append(item);
      });
      box.append(list);
    }
    const grid = el("div", "itb-payouts");
    view.players.forEach((player) => {
      if (player.player_id === view.you) return;
      const amount = draft.payouts[player.player_id] || 0;
      const name = el("span", "itb-payout-name", player.name
        + (player.ask != null ? say("（要价 ", " (asks ") + money(player.ask) + "）" : ""));
      const stepper = el("span", "itb-stepper");
      const minus = el("button", null, "−");
      minus.type = "button";
      minus.dataset.itbStep = player.player_id + ":-1";
      minus.setAttribute("aria-label", say("减少 " + player.name + " 的分红", "Decrease " + player.name + "'s payout"));
      const out = el("output", null, money(amount));
      const plus = el("button", null, "+");
      plus.type = "button";
      plus.dataset.itbStep = player.player_id + ":1";
      plus.setAttribute("aria-label", say("增加 " + player.name + " 的分红", "Increase " + player.name + "'s payout"));
      stepper.append(minus, out, plus);
      grid.append(name, stepper, el("span", null, ""));
    });
    box.append(grid);
    const state = draftState();
    const keep = el("div", "itb-row-between");
    keep.append(el("span", "itb-note", say("你保留 ", "You keep ") + money(state.keep)));
    keep.append(button(say("发送分红方案", "Send proposal"), "send_proposal", {
      primary: true, small: true, disabled: !state.valid || sending,
      tip: say("方案会公开给所有人，必要参与方确认后才能宣布成交。",
        "The proposal is shown to everyone. Required parties must accept before you can declare it closed.")
    }));
    if (!state.valid) {
      keep.append(el("span", "itb-note", say("每组都要选满代表，分红合计不能超过总收益。",
        "Every group needs its representatives, and payouts cannot exceed the deal.")));
    }
    box.append(keep);
    host.append(box);
  }

  function renderAsk(host) {
    const me = playerRow(view.you);
    const row = el("div", "itb-row");
    row.setAttribute("data-im-the-boss-explain", "ask");
    row.append(el("span", "itb-note", say("我的报价", "My ask")));
    const stepper = el("span", "itb-stepper");
    const minus = el("button", null, "−");
    minus.type = "button";
    minus.dataset.itbAsk = "-1";
    minus.setAttribute("aria-label", say("减少报价", "Decrease ask"));
    const out = el("output", null, money(askDraft));
    const plus = el("button", null, "+");
    plus.type = "button";
    plus.dataset.itbAsk = "1";
    plus.setAttribute("aria-label", say("增加报价", "Increase ask"));
    stepper.append(minus, out, plus);
    row.append(stepper);
    row.append(button(say("登记报价", "Post ask"), "post_ask", { small: true, disabled: sending }));
    if (me && me.ask != null) {
      row.append(el("span", "itb-note", say("当前已登记 ", "Posted ") + money(me.ask)));
    }
    host.append(row);
  }

  function renderDealActions(host) {
    const phase = view.phase;
    const me = view.you;
    const prompt = (text) => host.append(el("p", "itb-prompt", text));
    if (phase === "place_pawn") {
      if (legal("place_pawn")) {
        const chosen = pickSpace == null ? view.pawn : pickSpace;
        prompt(say("点棋盘选一个起始格，然后确认。", "Tap a space on the board, then confirm."));
        host.append(button(say("从第 " + (chosen + 1) + " 格开始", "Start on deal " + (chosen + 1)),
          "place_pawn", { primary: true, disabled: sending }));
      } else {
        prompt(say("等待 " + playerName(view.current_turn) + " 选择起始格。",
          "Waiting for " + playerName(view.current_turn) + " to place the pawn."));
      }
      return;
    }
    if (phase === "turn_choice" && view.current_turn === me) {
      host.append(button(say("在此发起谈判", "Open negotiation here"), "start_deal", { primary: true, disabled: sending }));
      host.append(button(say("掷骰移动", "Roll and move"), "roll_move", { disabled: sending }));
      return;
    }
    if (phase === "after_move" && view.current_turn === me) {
      host.append(button(say("在此发起谈判", "Open negotiation here"), "start_deal", { primary: true, disabled: sending }));
      if (legal("draw_cards")) {
        host.append(button(say("抽 3 张牌", "Draw 3 cards"), "draw_cards", { disabled: sending }));
      }
      return;
    }
    if (phase === "stop_window") {
      const pending = view.pending || {};
      if (pending.polled === me) {
        prompt(say(playerName(pending.actor) + " 打出了" + playLabel(pending.kind) + "。你可以用 STOP 取消它。",
          playerName(pending.actor) + " played " + playLabel(pending.kind) + ". You may cancel it with a STOP."));
        if (legal("play_stop")) {
          const stopCard = (view.your_hand || []).find((card) => card.kind === "stop");
          host.append(button(say("使用 STOP", "Use STOP"), "quick_stop", {
            warn: true, disabled: sending || !stopCard, tip: say("取消刚才这次出牌。", "Cancel the play that was just made.")
          }));
        }
        host.append(button(say("不使用 STOP", "Decline STOP"), "pass_stop", { primary: true, disabled: sending }));
      } else {
        prompt(say("等待 " + playerName(pending.polled) + " 回应。", "Waiting for " + playerName(pending.polled) + " to answer."));
      }
      return;
    }
    if (phase === "close_check") {
      const poll = view.close_poll || {};
      if (poll.polled === me) {
        prompt(say("老板已宣布成交。你可以不干预，也可以点手牌出牌搅局。",
          "The boss declared the deal closed. You may pass, or tap a card in your hand to intervene."));
        host.append(button(say("不干预，继续成交", "No intervention"), "pass_close", { primary: true, disabled: sending }));
      } else {
        prompt(say("等待 " + playerName(poll.polled) + " 确认不干预。",
          "Waiting for " + playerName(poll.polled) + " to confirm no intervention."));
      }
      return;
    }
    if (phase === "gavel") {
      if (view.boss === me) {
        host.append(button(say("落槌成交", "Finalise deal"), "finalize_deal", { good: true, disabled: sending }));
        host.append(button(say("放弃交易", "Call off deal"), "declare_fail", { warn: true, disabled: sending }));
      } else {
        prompt(say("等待老板 " + playerName(view.boss) + " 落槌。", "Waiting for boss " + playerName(view.boss) + " to finalise."));
      }
      return;
    }
    if (phase === "negotiation") {
      if (view.boss === me) {
        if (legal("declare_close")) {
          host.append(button(say("宣布成交", "Declare closed"), "declare_close", { good: true, disabled: sending }));
        }
        host.append(button(say("放弃交易", "Call off deal"), "declare_fail", { warn: true, disabled: sending }));
        prompt(say("用上面的方案编辑器发出分红方案，必要参与方确认后再宣布成交。",
          "Send a proposal with the builder above. Once the required parties accept, declare the deal closed."));
        return;
      }
      const proposal = view.proposal;
      const required = proposal && proposal.valid ? proposal.required || [] : [];
      if (required.includes(me)) {
        const accepted = (proposal.accepted || []).includes(me);
        if (!accepted && legal("accept_deal")) {
          host.append(button(say("接受 " + money(proposal.payouts[me] || 0), "Accept " + money(proposal.payouts[me] || 0)),
            "accept_deal", { good: true, disabled: sending }));
        }
        if (accepted && legal("withdraw_accept")) {
          host.append(button(say("撤回同意", "Withdraw acceptance"), "withdraw_accept", { warn: true, disabled: sending }));
        }
        prompt(accepted ? say("你已确认这份方案。", "You accepted this proposal.") : say("老板在等你的确认。", "The boss is waiting for your answer."));
      } else {
        prompt(say("谈判进行中。你可以用手牌参与，或者登记报价。", "The negotiation is open. Play cards from your hand, or post an ask."));
      }
      return;
    }
    if (phase === "hand_limit" && (view.hand_limit_queue || []).includes(me)) {
      prompt(say("手牌超过 12 张。点一张手牌可以弃掉它。", "Your hand is over 12 cards. Tap a card to discard it."));
    }
  }

  const playLabel = (kind) => (kind === "travel" ? say("旅行牌", "a Travel card")
    : kind === "boss" ? say("老板牌", "a Boss card")
    : kind === "recruit" ? say("三张招募", "three Recruit cards") : String(kind || ""));

  function renderDeal() {
    const host = byId("DealActions");
    host.replaceChildren();
    byId("DealTitle").textContent = say("本次交易", "Current deal");
    byId("Total").textContent = view ? "💵 " + money(view.total) : "";
    if (!view) {
      byId("Requirements").replaceChildren();
      byId("Proposal").replaceChildren();
      return;
    }
    const key = String(view.negotiation_id || 0) + ":" + String(view.proposal_seq || 0);
    if (key !== draftKey) {
      draftKey = key;
      resetDraft();
    }
    const askKeyNow = String(view.negotiation_id || 0);
    if (askKeyNow !== askKey) {
      askKey = askKeyNow;
      const me = playerRow(view.you);
      askDraft = me && me.ask != null ? me.ask : Math.max(1, Math.round(view.total / (view.space.teams + 1)));
    }
    renderRequirements();
    renderProposal();
    if (legal("propose_deal") && view.phase === "negotiation") renderBuilder(host);
    if (legal("set_ask") && view.phase === "negotiation") renderAsk(host);
    renderDealActions(host);
  }

  /* ------------------------------------------------------------------ *
   * Hand
   * ------------------------------------------------------------------ */
  function cardTitle(card) {
    if (card.color) return kindLabel(card.kind) + " · " + colorLabel(card.color);
    return kindLabel(card.kind);
  }

  function cardText(card) {
    if (card.kind === "team") {
      return say("公开打出后代表「" + colorLabel(card.color) + "」参与当前谈判。成交用掉就弃置，没用上会回手。",
        "Once face up it represents " + colorLabel(card.color) + " in this negotiation. Discarded if used in a closed deal, returned to hand if unused.");
    }
    if (card.kind === "travel") {
      return card.color
        ? say("送走一位「" + colorLabel(card.color) + "」投资人或弃掉一张同色公开团队牌。",
          "Send away a " + colorLabel(card.color) + " investor, or discard a face-up team card of that colour.")
        : say("送走任意一位在场投资人，或弃掉任意一张公开团队牌。",
          "Send away any investor present, or discard any face-up team card.");
    }
    if (card.kind === "recruit") {
      return say("三张一起打出，取得一位投资人的所有权。还有公共投资人时必须先招募公共的。",
        "Play three together to take ownership of one investor. While public investors remain you must recruit one of those.");
    }
    if (card.kind === "boss") {
      return say("接管当前谈判，由你重新分配这笔钱。原分红方案会作废。",
        "Take over the negotiation and set a new split. The current proposal is void.");
    }
    return say("紧接旅行牌、老板牌或三张招募之后打出，取消那次出牌。",
      "Play right after a Travel, Boss, or three-card Recruit to cancel it.");
  }

  function targetsFor(card) {
    if (!view) return [];
    const targets = [];
    if (card.kind === "travel") {
      (view.investors || []).forEach((row) => {
        if (row.owner === "public" || row.travelling) return;
        if (card.color && row.color !== card.color) return;
        targets.push({
          label: colorLabel(row.color) + " · " + playerName(row.owner) + say(" 的投资人", "'s investor"),
          color: row.color,
          action: { type: "play_travel", card: card.id, target_kind: "investor", target_color: row.color }
        });
      });
      (view.players || []).forEach((player) => {
        (player.table_cards || []).forEach((tableCard) => {
          if (card.color && tableCard.color !== card.color) return;
          targets.push({
            label: colorLabel(tableCard.color) + " · " + player.name + say(" 的团队牌", "'s team card"),
            color: tableCard.color,
            action: { type: "play_travel", card: card.id, target_kind: "team", target_card: tableCard.id }
          });
        });
      });
    }
    if (card.kind === "recruit") {
      const publicColors = (view.investors || []).filter((row) => row.owner === "public");
      const rows = publicColors.length
        ? publicColors
        : (view.investors || []).filter((row) => row.owner !== "public" && row.owner !== view.you);
      rows.forEach((row) => {
        targets.push({
          label: colorLabel(row.color) + (row.owner === "public"
            ? say(" · 公共投资人", " · public investor")
            : " · " + playerName(row.owner) + say(" 的投资人", "'s investor")),
          color: row.color,
          action: { type: "play_recruit", color: row.color }
        });
      });
    }
    return targets;
  }

  function cardAction(card) {
    if (card.kind === "team") return { type: "play_team", card: card.id, legal: legal("play_team") };
    if (card.kind === "boss") return { type: "play_boss", card: card.id, legal: legal("play_boss") };
    if (card.kind === "stop") return { type: "play_stop", card: card.id, legal: legal("play_stop") };
    if (card.kind === "travel") return { type: "play_travel", legal: legal("play_travel") };
    if (card.kind === "recruit") return { type: "play_recruit", legal: legal("play_recruit") };
    return { type: "", legal: false };
  }

  function renderMask() {
    const mask = byId("HandMask");
    mask.replaceChildren();
    const card = view && selectedCard != null
      ? (view.your_hand || []).find((item) => item.id === selectedCard)
      : null;
    if (!card) {
      mask.classList.add("hidden");
      return;
    }
    mask.classList.remove("hidden");
    const box = el("div", "itb-mask-panel");
    box.append(el("div", "itb-mask-title", (KIND[card.kind] ? KIND[card.kind].emoji + " " : "") + cardTitle(card)));
    box.append(el("p", "itb-mask-text", cardText(card)));
    const action = cardAction(card);
    const needsTarget = card.kind === "travel" || card.kind === "recruit";
    if (card.kind === "recruit") {
      const have = (view.your_hand || []).filter((item) => item.kind === "recruit").length;
      box.append(el("p", "itb-mask-text", say("你手里有 " + have + " 张招募牌，需要 3 张。",
        "You hold " + have + " Recruit cards. Three are needed.")));
    }
    if (needsTarget) {
      maskTargets = targetsFor(card);
      if (!maskTargets.length) {
        box.append(el("p", "itb-mask-text", say("现在没有可选目标。", "There is no valid target right now.")));
      } else {
        const list = el("div", "itb-targets");
        maskTargets.forEach((target, index) => {
          const node = el("button", "itb-chip itb-c-" + target.color + " itb-chip-btn"
            + (selectedTarget === index ? " is-on is-chosen" : ""));
          node.type = "button";
          node.dataset.itbTarget = String(index);
          node.textContent = target.label;
          list.append(node);
        });
        box.append(list);
      }
    } else {
      maskTargets = [];
    }
    const row = el("div", "itb-actions");
    const canDiscard = view.phase === "hand_limit" && (view.hand_limit_queue || []).includes(view.you);
    if (canDiscard) {
      row.append(button(say("弃掉这张牌", "Discard this card"), "discard_card", { warn: true, disabled: sending }));
    }
    const targetChosen = !needsTarget || (selectedTarget != null && maskTargets[selectedTarget]);
    const ready = action.legal && targetChosen && !sending;
    row.append(button(say("打出", "Play"), "play_card", { primary: true, disabled: !ready }));
    row.append(button("Cancel", "cancel_card"));
    if (!action.legal) {
      row.append(el("span", "itb-note", say("现在不能打出这张牌。", "This card cannot be played right now.")));
    }
    box.append(row);
    mask.append(box);
  }

  function renderHand() {
    const host = byId("Hand");
    host.replaceChildren();
    byId("HandTitle").textContent = say("你的手牌", "Your hand");
    if (!view) {
      byId("HandInfo").textContent = "";
      renderMask();
      return;
    }
    const hand = (view.your_hand || []).slice().sort((left, right) =>
      (KIND_ORDER[left.kind] - KIND_ORDER[right.kind]) || (left.color || "").localeCompare(right.color || "")
      || (left.id - right.id));
    const limit = view.hand_limit || 12;
    byId("HandInfo").textContent = hand.length + " / " + limit;
    if (!hand.length) {
      host.append(el("p", "itb-empty", say("手里没有牌。", "Your hand is empty.")));
    }
    hand.forEach((card) => {
      const node = el("button", "itb-card itb-card-k-" + card.kind
        + (selectedCard === card.id ? " is-selected" : "")
        + (selectedCard != null && selectedCard !== card.id ? " is-dim" : ""));
      node.type = "button";
      node.dataset.itbCard = String(card.id);
      node.setAttribute("data-im-the-boss-explain", "card_" + card.kind);
      node.dataset.itbTip = cardTitle(card);
      node.append(el("span", "itb-card-icon", card.color ? colorEmoji(card.color) : KIND[card.kind].emoji));
      node.append(el("span", "itb-card-name", kindLabel(card.kind)));
      node.append(el("span", "itb-card-sub", card.color ? colorLabel(card.color) : (card.kind === "travel" ? say("万能", "wild") : "")));
      host.append(node);
    });
    renderMask();
  }

  /* ------------------------------------------------------------------ *
   * Round summary and final scoring
   * ------------------------------------------------------------------ */
  function renderRound() {
    const host = byId("Round");
    host.replaceChildren();
    const result = view && view.last_result;
    if (!view || view.phase !== "round_end" || !result) {
      host.classList.add("hidden");
      return;
    }
    host.classList.remove("hidden");
    host.classList.toggle("is-failed", result.outcome === "failed");
    const head = el("div", "itb-panel-head");
    head.append(el("h3", "itb-panel-title", result.outcome === "success"
      ? say("成交！第 " + result.deal_no + " 号交易", "Deal " + result.deal_no + " closed")
      : say("谈判失败：第 " + result.deal_no + " 号交易", "Deal " + result.deal_no + " failed")));
    head.append(el("span", "itb-note", say("第 " + result.space_id + " 格 · 总额 " + money(result.total),
      "Space " + result.space_id + " · worth " + money(result.total))));
    host.append(head);
    if (result.outcome === "success") {
      const table = el("table", "itb-table");
      const headRow = el("tr");
      headRow.append(el("th", null, say("玩家", "Player")), el("th", null, say("角色", "Role")),
        el("th", "is-num", say("收入", "Income")));
      const thead = el("thead");
      thead.append(headRow);
      const body = el("tbody");
      result.rows.forEach((row) => {
        const tr = el("tr", row.player_id === view.you ? "is-me" : "");
        tr.append(el("td", null, playerName(row.player_id)),
          el("td", null, row.role === "boss" ? say("老板", "boss") : say("合作", "partner")),
          el("td", "is-num", money(row.amount)));
        body.append(tr);
      });
      table.append(thead, body);
      host.append(table);
      if (result.end_roll) {
        host.append(el("p", "itb-note", say("终局骰掷出 " + result.end_roll.roll + "，需要 " + result.end_roll.threshold + " 或以下才结束，本局继续。",
          "The end die rolled " + result.end_roll.roll + ". The game ends on " + result.end_roll.threshold + " or less, so play continues.")));
      }
    } else {
      host.append(el("p", "itb-empty", say("没有人拿到钱。棋子不动，交易牌也不消耗。",
        "Nobody was paid. The pawn stays and the deal tile is not used up.")));
    }
    const foot = el("div", "itb-row-between");
    const waiting = (view.players || []).filter((player) => !player.ready).map((player) => player.name);
    foot.append(el("span", "itb-note", waiting.length
      ? say("还在等 " + waiting.join("、") + " 确认。", "Waiting for " + waiting.join(", ") + ".")
      : ""));
    if (legal("next_round")) foot.append(button("Next Round", "next_round", { primary: true, disabled: sending }));
    host.append(foot);
  }

  function renderFinal() {
    const host = byId("Final");
    host.replaceChildren();
    if (!view || !view.game_over || !view.result) {
      host.classList.add("hidden");
      return;
    }
    host.classList.remove("hidden");
    const result = view.result;
    const winners = (result.winners || []).map(playerName).join("、");
    const head = el("div", "itb-panel-head");
    head.append(el("h3", "itb-panel-title", "🏆 " + say("终局：" + winners + " 获胜", "Winner: " + (result.winners || []).map(playerName).join(", "))));
    head.append(el("span", "itb-note", say("共成交 " + result.deals_completed + " 笔", result.deals_completed + " deals closed")));
    host.append(head);
    const table = el("table", "itb-table");
    const headRow = el("tr");
    headRow.append(el("th", null, say("玩家", "Player")), el("th", "is-num", say("现金", "Cash")),
      el("th", null, say("收入明细", "Income breakdown")));
    const thead = el("thead");
    thead.append(headRow);
    const body = el("tbody");
    (result.rows || []).slice().sort((left, right) => right.money - left.money).forEach((row) => {
      const tr = el("tr", (result.winners || []).includes(row.player_id) ? "is-winner"
        : (row.player_id === view.you ? "is-me" : ""));
      const deals = el("ul", "itb-deals");
      (row.deals || []).forEach((deal) => {
        deals.append(el("li", null, "#" + deal.deal_no + " " + money(deal.amount)
          + (deal.role === "boss" ? " 👑" : "")));
      });
      if (!(row.deals || []).length) deals.append(el("li", null, say("没有成交收入", "no deal income")));
      const cell = el("td");
      cell.append(deals);
      tr.append(el("td", null, row.name), el("td", "is-num", "💵 " + money(row.money)), cell);
      body.append(tr);
    });
    table.append(thead, body);
    host.append(table);
    const foot = el("div", "itb-row-between");
    const waiting = (view.players || []).filter((player) => !player.ready && !player.is_bot).map((player) => player.name);
    foot.append(el("span", "itb-note", waiting.length
      ? say("还在等 " + waiting.join("、") + " 确认。", "Waiting for " + waiting.join(", ") + ".")
      : ""));
    const buttons = el("div", "itb-actions");
    if (legal("confirm_end")) buttons.append(button("Confirm", "confirm_end", { primary: true, disabled: sending }));
    if (legal("play_again")) buttons.append(button("Play Again", "play_again", { good: true, disabled: sending }));
    foot.append(buttons);
    host.append(foot);
  }

  /* ------------------------------------------------------------------ *
   * Log
   * ------------------------------------------------------------------ */
  function renderLog() {
    const host = byId("Log");
    host.replaceChildren();
    byId("LogTitle").textContent = say("交易记录", "Deal log");
    const log = view ? view.log || [] : [];
    byId("LogCount").textContent = log.length ? "(" + log.length + ")" : "";
    log.slice(-40).reverse().forEach((entry) => {
      const item = el("li", involvesMe(entry) ? "is-mine" : "", describe(entry));
      host.append(item);
    });
  }

  /* ------------------------------------------------------------------ *
   * Tooltip
   * ------------------------------------------------------------------ */
  function hideTip() {
    clearTimeout(tipTimer);
    const tip = byId("Tooltip");
    if (tip) tip.classList.add("hidden");
  }

  function showTip(node, sticky) {
    const text = node && node.dataset ? node.dataset.itbTip : "";
    if (!text) {
      hideTip();
      return;
    }
    const tip = byId("Tooltip");
    tip.textContent = text;
    tip.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - box.width / 2;
    left = Math.max(8, Math.min(window.innerWidth - box.width - 8, left));
    let top = rect.top - box.height - 8;
    if (top < 8) top = Math.min(window.innerHeight - box.height - 8, rect.bottom + 8);
    tip.style.left = left + "px";
    tip.style.top = Math.max(8, top) + "px";
    clearTimeout(tipTimer);
    if (sticky) tipTimer = setTimeout(hideTip, 3000);
  }

  /* ------------------------------------------------------------------ *
   * Actions
   * ------------------------------------------------------------------ */
  function emit(action) {
    if (typeof sendAction === "function") {
      sendAction(action);
      return;
    }
    if (typeof socket !== "undefined" && socket) socket.emit("game:action", { action: action });
  }

  function send(action) {
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      sending = false;
      render();
    }, 2500);
    selectedCard = null;
    selectedTarget = null;
    hideTip();
    render();
    emit(action);
  }

  function toggleDraftColor(color) {
    if (!view || !draft) return;
    const reps = availableReps(color);
    if (!reps.length) return;
    if (draft.reps[color]) {
      delete draft.reps[color];
      render();
      return;
    }
    const group = view.space.groups.find((item) => item.colors.includes(color));
    if (group) {
      const picked = group.colors.filter((item) => draft.reps[item]).length;
      if (picked >= group.count) return;
    }
    draft.reps[color] = reps.slice().sort((left, right) => ownScore([right]) - ownScore([left]))[0];
    if (!draft.payouts[draft.reps[color].owner] && draft.reps[color].owner !== view.you) {
      const ask = (view.asks || {})[draft.reps[color].owner];
      draft.payouts[draft.reps[color].owner] = ask != null ? ask : 1;
    }
    render();
  }

  function cycleRep(color) {
    const reps = availableReps(color);
    if (reps.length < 2 || !draft || !draft.reps[color]) return;
    const index = reps.findIndex((rep) => sameRep(rep, draft.reps[color]));
    draft.reps[color] = reps[(index + 1) % reps.length];
    render();
  }

  function stepPayout(token) {
    const parts = String(token || "").split(":");
    const pid = parts[0];
    const delta = Number(parts[1] || 0);
    if (!draft || !pid) return;
    const next = Math.max(0, (draft.payouts[pid] || 0) + delta);
    const others = Object.keys(draft.payouts).reduce((sum, key) => sum + (key === pid ? 0 : (draft.payouts[key] || 0)), 0);
    draft.payouts[pid] = Math.min(next, Math.max(0, view.total - others));
    render();
  }

  function stepAsk(delta) {
    askDraft = Math.max(0, Math.min(view.total, (askDraft || 0) + delta));
    render();
  }

  function handleAction(name) {
    if (!view) return;
    switch (name) {
      case "place_pawn":
        send({ type: "place_pawn", space: pickSpace == null ? view.pawn : pickSpace });
        break;
      case "start_deal":
      case "roll_move":
      case "draw_cards":
      case "declare_close":
      case "declare_fail":
      case "finalize_deal":
      case "accept_deal":
      case "withdraw_accept":
      case "pass_stop":
      case "pass_close":
      case "next_round":
      case "confirm_end":
      case "play_again":
        if (legal(name)) send({ type: name });
        break;
      case "quick_stop": {
        const stopCard = (view.your_hand || []).find((card) => card.kind === "stop");
        if (stopCard && legal("play_stop")) send({ type: "play_stop", card: stopCard.id });
        break;
      }
      case "post_ask":
        if (legal("set_ask")) send({ type: "set_ask", amount: askDraft || 0 });
        break;
      case "send_proposal": {
        if (!legal("propose_deal") || !draft || !draftState().valid) break;
        const reps = Object.keys(draft.reps).map((color) => {
          const rep = draft.reps[color];
          const out = { color: color, kind: rep.kind, owner: rep.owner };
          if (rep.kind === "team") out.card = rep.card;
          return out;
        });
        send({ type: "propose_deal", reps: reps, payouts: Object.assign({}, draft.payouts) });
        break;
      }
      case "play_card": {
        const card = (view.your_hand || []).find((item) => item.id === selectedCard);
        if (!card) break;
        if (card.kind === "travel" || card.kind === "recruit") {
          const target = selectedTarget != null ? maskTargets[selectedTarget] : null;
          if (!target) break;
          send(target.action);
        } else {
          const action = cardAction(card);
          if (action.legal) send({ type: action.type, card: card.id });
        }
        break;
      }
      case "discard_card":
        if (selectedCard != null && legal("discard")) send({ type: "discard", card: selectedCard });
        break;
      case "cancel_card":
        selectedCard = null;
        selectedTarget = null;
        render();
        break;
      default:
        break;
    }
  }

  function clickSpace(index, node) {
    if (!view) return;
    if (view.phase === "place_pawn" && legal("place_pawn")) {
      pickSpace = index;
      render();
      return;
    }
    showTip(node, true);
  }

  function clickCard(cardId) {
    if (!view) return;
    if (selectedCard === cardId) {
      selectedCard = null;
      selectedTarget = null;
    } else {
      selectedCard = cardId;
      selectedTarget = null;
    }
    hideTip();
    render();
  }

  function pruneSelection() {
    if (!view) {
      selectedCard = null;
      return;
    }
    if (selectedCard != null && !(view.your_hand || []).some((card) => card.id === selectedCard)) {
      selectedCard = null;
      selectedTarget = null;
    }
    if (view.phase !== "place_pawn") pickSpace = null;
    else if (pickSpace == null) pickSpace = view.pawn;
  }

  /* ------------------------------------------------------------------ *
   * Render
   * ------------------------------------------------------------------ */
  function render() {
    if (!panel) return;
    const mine = Boolean(view) && awaitingMe();
    panel.classList.toggle("is-your-turn", mine);
    const controls = document.getElementById("roomControlsPanel");
    if (controls) controls.classList.toggle("im-the-boss-turn", mine && connected());
    renderStatus();
    renderAnnounce();
    renderRound();
    renderFinal();
    renderBoard();
    renderPlayers();
    renderDeal();
    renderHand();
    renderLog();
    if (explainWidget) explainWidget.refresh();
  }

  function clearState() {
    view = null;
    sending = false;
    clearTimeout(sendTimer);
    selectedCard = null;
    selectedTarget = null;
    pickSpace = null;
    draft = null;
    draftKey = "";
    askKey = "";
    hideTip();
    ["Board", "Players", "Requirements", "Proposal", "DealActions", "Hand", "HandMask", "Log", "Round", "Final"].forEach((suffix) => {
      const node = byId(suffix);
      if (node) node.replaceChildren();
    });
    byId("Round").classList.add("hidden");
    byId("Final").classList.add("hidden");
    byId("Announce").classList.add("hidden");
    byId("HandMask").classList.add("hidden");
    panel.classList.remove("is-your-turn");
    const controls = document.getElementById("roomControlsPanel");
    if (controls) controls.classList.remove("im-the-boss-turn");
    if (explainWidget) explainWidget.exit();
    if (hintWidget) hintWidget.close();
    renderStatus();
  }

  /* ------------------------------------------------------------------ *
   * Help, Explain, Hint
   * ------------------------------------------------------------------ */
  function hintMarkup(language) {
    if (typeof window.getImTheBossHints !== "function") return "";
    const escape = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (character) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
    ));
    const model = window.getImTheBossHints(view, language);
    const items = model.items.map((item) =>
      '<li class="itb-hint-item"><span class="itb-hint-priority">' + escape(item.priority) + "</span>"
      + '<div class="itb-hint-content"><h3>' + escape(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + escape(reason) + "</p>").join("")
      + "</div></li>").join("");
    return '<p class="itb-hint-summary">' + escape(model.summary) + "</p>"
      + '<ol class="itb-hint-list">' + items + "</ol>"
      + model.notes.map((note) => '<p class="itb-hint-note">' + escape(note) + "</p>").join("");
  }

  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(IM_THE_BOSS_HELP);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-im-the-boss-explain",
      explanations: IM_THE_BOSS_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#imTheBossHelpBtn", "#imTheBossExplainBtn", "#imTheBossHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "itb-hint-dialog",
        onOpen: () => {
          if (explainWidget) explainWidget.exit();
          if (helpWidget) helpWidget.close();
          hideTip();
        },
        render: (language) => hintMarkup(language)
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
   * Events
   * ------------------------------------------------------------------ */
  if (panel) {
    panel.addEventListener("click", (event) => {
      const actionNode = event.target.closest("[data-itb-action]");
      if (actionNode) {
        handleAction(actionNode.dataset.itbAction);
        return;
      }
      const spaceNode = event.target.closest("[data-itb-space]");
      if (spaceNode) {
        clickSpace(Number(spaceNode.dataset.itbSpace), spaceNode);
        return;
      }
      const cardNode = event.target.closest("[data-itb-card]");
      if (cardNode) {
        clickCard(Number(cardNode.dataset.itbCard));
        return;
      }
      const colorNode = event.target.closest("[data-itb-color]");
      if (colorNode) {
        toggleDraftColor(colorNode.dataset.itbColor);
        return;
      }
      const cycleNode = event.target.closest("[data-itb-cycle]");
      if (cycleNode) {
        cycleRep(cycleNode.dataset.itbCycle);
        return;
      }
      const stepNode = event.target.closest("[data-itb-step]");
      if (stepNode) {
        stepPayout(stepNode.dataset.itbStep);
        return;
      }
      const askNode = event.target.closest("[data-itb-ask]");
      if (askNode) {
        stepAsk(Number(askNode.dataset.itbAsk));
        return;
      }
      const targetNode = event.target.closest("[data-itb-target]");
      if (targetNode) {
        selectedTarget = Number(targetNode.dataset.itbTarget);
        render();
        return;
      }
      if (event.target === byId("HandMask")) {
        selectedCard = null;
        selectedTarget = null;
        render();
        return;
      }
      const tipNode = event.target.closest("[data-itb-tip]");
      if (tipNode && event.pointerType !== "mouse") {
        showTip(tipNode, true);
        return;
      }
      hideTip();
    });
    // Hover tips need a real pointer move: a panel re-rendered under a resting
    // cursor must not pop a tooltip on its own.
    let lastPointer = null;
    panel.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const moved = !lastPointer
        || Math.abs(event.clientX - lastPointer.x) + Math.abs(event.clientY - lastPointer.y) >= 2;
      lastPointer = { x: event.clientX, y: event.clientY };
      if (moved) showTip(event.target.closest("[data-itb-tip]"), false);
    });
    panel.addEventListener("pointerleave", hideTip);
    panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-itb-tip]"), true));
    panel.addEventListener("focusout", hideTip);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !panel || panel.classList.contains("hidden")) return;
      if (explainWidget) explainWidget.exit();
      hideTip();
      if (selectedCard != null) {
        selectedCard = null;
        selectedTarget = null;
        render();
      }
    }, true);
    document.addEventListener("obg:help-lang", () => {
      if (view) render();
    });
    document.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    window.addEventListener("blur", hideTip);
  }

  window.renderImTheBossGameState = (data) => {
    if (!data || !data.view || data.view.game_id !== GAME_ID) return;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) return;
    if (data.room_id && typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id !== data.room_id) return;
    view = data.view;
    sending = false;
    clearTimeout(sendTimer);
    pruneSelection();
    render();
    if (hintWidget) hintWidget.refresh();
  };
  window.clearImTheBossState = clearState;
  window.showImTheBossHeaderActions = (visible) => {
    if (header) header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };

  function sync() {
    if (typeof socket !== "undefined" && socket) {
      socket.on("room:state", (state) => {
        if (state && state.game_type === GAME_ID && state.status === "lobby") clearState();
      });
      socket.on("system:error", () => {
        sending = false;
        clearTimeout(sendTimer);
        render();
      });
      socket.on("disconnect", () => {
        sending = false;
        clearTimeout(sendTimer);
        hideTip();
      });
      socket.on("connect", () => {
        if (view) render();
      });
    }
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload && lastGameStatePayload.game_type === GAME_ID) {
      window.renderImTheBossGameState(lastGameStatePayload);
    }
  }

  initHelpExplainHint();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
