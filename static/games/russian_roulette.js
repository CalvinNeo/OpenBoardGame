(function () {
  "use strict";

  const GAME_ID = "russian_roulette";
  const PREFIX = "russianRoulette";
  const byId = (suffix) => document.getElementById(PREFIX + suffix);
  const el = (id) => document.getElementById("rr" + id);
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));

  const SEATS = [
    { color: "#e5484d", mark: "◆", team: "Babushka" },
    { color: "#f5c451", mark: "▲", team: "Vengeance" },
    { color: "#4da3ff", mark: "●", team: "Sausagefingers" },
    { color: "#9b8afb", mark: "■", team: "Daryl" },
    { color: "#e667b0", mark: "✚", team: "Cashless" },
    { color: "#ff9b54", mark: "✦", team: "Triumph" }
  ];

  const PHASE_LABEL = {
    pocket: "1 · Pocket",
    spin: "2 · Spin",
    bid: "3 · Bid",
    challenge: "4 · Challenge",
    challenge_result: "4 · Challenge result",
    trigger: "5 · Trigger",
    round_end: "6 · Points",
    final_review: "Final scores",
    game_over: "Game over"
  };

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "赌命大赛", en: "World Championship Russian Roulette" },
    basic: {
      win: {
        zh: "先拿到 15 分并且分数严格高于其他所有人，或者成为唯一还有队长存活的队伍，就算获胜。",
        en: "You win by reaching 15 points with more points than anyone else, or by being the last team whose captain is still alive."
      },
      turn: {
        zh: "每一轮所有人同时行动，依次藏一张枪牌、洗牌、下注开几枪、质疑作弊者、逐枪翻牌，最后结算得分。",
        en: "Every round everyone acts at the same time: pocket one gun card, spin, bid your trigger pulls, challenge a suspected cheater, flip shot by shot, then score."
      },
      key: {
        zh: "活下来才有分，存活一轮的得分等于下注枪数加 1。藏起子弹能让你绝对安全，但被抓住就会立刻失去一名队员。",
        en: "Only survivors score, and a survived round is worth your bid plus 1. Pocketing the bullet keeps you safe, but getting caught costs you a teammate at once."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "一轮流程", en: "Round flow" },
        html: {
          zh: "<p>每位玩家有一支四人队伍（一名队长和三名队员）、七张枪牌（六张空响(⚪)和一张子弹(💥)）以及一张行动卡(🃏)。</p>"
            + "<ol><li>藏子弹：从七张枪牌里暗藏一张。藏空响是正常操作，藏子弹就是作弊。</li>"
            + "<li>转轮：把剩下的六张洗匀并扣好，表示已经就绪。</li>"
            + "<li>下注：秘密选择本轮要开几枪，范围是 0 到 5。所有人选好后同时公开。</li>"
            + "<li>质疑：下注公开后，每人可以对一名对手提出一次质疑。</li>"
            + "<li>开枪：按枪数逐枪同时翻牌，翻到子弹就失去一名队员并退出本轮。</li>"
            + "<li>得分：没有失去队员的人按下注枪数加 1 得分。</li></ol>",
          en: "<p>Each player commands a team of four (one captain and three teammates), owns seven gun cards (six CLICK(⚪) cards and one BULLET(💥) card) and starts with one action card(🃏).</p>"
            + "<ol><li>Pocket: hide one of your seven gun cards. Pocketing a CLICK is legal, pocketing the BULLET is cheating.</li>"
            + "<li>Spin: shuffle the other six cards face down to show you are ready.</li>"
            + "<li>Bid: secretly choose 0 to 5 trigger pulls. Everyone reveals at the same time.</li>"
            + "<li>Challenge: after the reveal each player may accuse one opponent once.</li>"
            + "<li>Trigger: everyone still pulling flips one card per shot. A BULLET kills a teammate and ends your round.</li>"
            + "<li>Points: players who lost nobody score their bid plus 1.</li></ol>"
        }
      },
      {
        id: "challenge",
        label: { zh: "质疑", en: "Challenges" },
        html: {
          zh: "<p>质疑时你指向被质疑的人，被质疑者必须亮出藏起来的那张枪牌。每人每轮只能质疑一次。</p>"
            + "<ul><li>亮出子弹(💥)：质疑成功。被质疑者立刻失去一名队员并退出本轮，质疑者抽三张行动卡(🃏)。</li>"
            + "<li>亮出空响(⚪)：质疑失败。被质疑者抽一张行动卡，质疑者把自己枪牌堆里的一张空响换成子弹并重新洗牌。这颗额外子弹会一直留着，直到你有队员阵亡。</li></ul>"
            + "<p>多人同时质疑同一个人时，每个人都按上面的结果各自结算。只要死的不是队长，本轮出局的人仍然可以质疑。</p>",
          en: "<p>When you challenge, the accused player must reveal the gun card in their pocket. Each player may challenge only once per round.</p>"
            + "<ul><li>BULLET(💥) revealed: the challenge succeeds. The caught cheater loses a teammate and leaves the round, and the challenger draws three action cards(🃏).</li>"
            + "<li>CLICK(⚪) revealed: the challenge fails. The accused draws one action card, and the challenger swaps a CLICK in their own gun deck for a BULLET and reshuffles. That extra bullet stays until one of their teammates dies.</li></ul>"
            + "<p>Simultaneous challenges on the same player resolve for each challenger. A player who is out of the round may still challenge as long as their captain is alive.</p>"
        }
      },
      {
        id: "trigger",
        label: { zh: "开枪", en: "Trigger" },
        html: {
          zh: "<p>开枪阶段按第 1 枪、第 2 枪依次进行，还在开枪的人同时翻开枪牌堆最上面一张。翻到空响(⚪)就继续下一枪，翻到子弹(💥)就失去一名队员并退出本轮。</p>"
            + "<p>每位玩家只开到自己下注的枪数为止。同一轮里一名玩家最多失去一名队员，已经出局的人不会再死第二次。</p>"
            + "<p>如果你用行动卡把枪口对准别人，你翻的是对方的枪牌，翻到子弹时死的是对方，你继续留在本轮。</p>",
          en: "<p>The Trigger Phase runs shot by shot. Everyone still pulling flips the top card of their gun deck at the same time. A CLICK(⚪) keeps you in for the next shot, a BULLET(💥) kills a teammate and ends your round.</p>"
            + "<p>You only pull as many times as you bid. A player loses at most one character per round, so someone already out cannot die again that round.</p>"
            + "<p>When an action card makes you aim at another player, you flip that player's gun card instead. A bullet kills them and you stay in the round.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "得分与终局", en: "Scoring and end" },
        html: {
          zh: "<p>每轮结束时，没有失去队员的玩家得下注枪数加 1 分。例如下注 0 并且存活得 1 分，下注 4 并且存活得 5 分。任何阶段失去队员的人本轮都不得分。</p>"
            + "<p>胜利点(⭐)银色代表 1 分，金色代表 5 分。</p>"
            + "<p>满足任意一个条件时游戏结束：某位玩家至少 15 分并且分数高于所有其他人，只剩一位队长存活，或者所有队长都阵亡而无人获胜。分数并列时游戏继续。</p>",
          en: "<p>At the end of a round every player who lost nobody scores their bid plus 1. Bidding 0 and surviving scores 1 point, bidding 4 and surviving scores 5. Anyone who lost a character in any phase scores nothing that round.</p>"
            + "<p>Victory points(⭐) come as silver tokens worth 1 and gold tokens worth 5.</p>"
            + "<p>The game ends when one player has at least 15 points and more than everyone else, when only one captain is left alive, or when every captain is dead and nobody wins. Ties keep the game going.</p>"
        }
      },
      {
        id: "death",
        label: { zh: "阵亡与重置", en: "Deaths and resets" },
        html: {
          zh: "<p>每次阵亡都要把一块角色板翻到阵亡面。队员先倒，队长最后。</p>"
            + "<ul><li>队员阵亡：立刻抽一张行动卡(🃏)，并把枪牌堆重置成六张空响(⚪)加一张子弹(💥)，之前因质疑失败多出来的子弹也会被换掉。</li>"
            + "<li>队长阵亡：整支队伍淘汰，之后不能再行动，也不能再得分。</li></ul>"
            + "<p>额外子弹会跨轮保留，只有队员阵亡触发重置时才会消失。</p>",
          en: "<p>Every death flips one character tile to its dead side. Teammates fall first and the captain goes last.</p>"
            + "<ul><li>Teammate dies: draw one action card(🃏) and reset your gun deck to six CLICK(⚪) cards and one BULLET(💥). Extra bullets from failed challenges are removed by this reset.</li>"
            + "<li>Captain dies: your whole team is eliminated and can no longer act or score.</li></ul>"
            + "<p>Extra bullets carry over between rounds and only disappear when a teammate's death resets the deck.</p>"
        }
      },
      {
        id: "cards",
        label: { zh: "行动卡", en: "Action cards" },
        html: {
          zh: "<p>行动卡(🃏)只能在卡面标明的阶段打出，用完弃掉。牌库摸空时把弃牌堆洗回去。本游戏收录了能核对到原文的六种行动卡。</p>"
            + "<ul><li>对天开枪(☁️)：开枪阶段打出，你下一次开枪不翻牌，安全度过。</li>"
            + "<li>我崩了你(🎯)：开枪阶段选一名玩家，你下一次开枪翻他的枪牌，翻到子弹时死的是他。</li>"
            + "<li>全员开火(🧨)：开枪阶段打出，下一次开枪时每位还在开枪的玩家都要选一名目标并翻他的枪牌，可以选自己。</li>"
            + "<li>偷看弹巢(👀)：转轮阶段选一名玩家，偷看他洗好的枪牌顺序。</li>"
            + "<li>先看三张(🔮)：转轮阶段偷看自己枪牌堆最上面的三张。</li>"
            + "<li>加注(📈)：质疑阶段选一名下注未满 5 的玩家，他的下注加 1。</li></ul>",
          en: "<p>Action cards(🃏) may only be played in the phase printed on the card and are discarded after use. When the draw deck runs out, the discard pile is shuffled back. This game includes the six cards whose text could be verified.</p>"
            + "<ul><li>Air Gun(☁️): play in the Trigger Phase. Your next pull flips no card, so you survive it.</li>"
            + "<li>I BANG YOU!(🎯): choose a player in the Trigger Phase. Your next pull flips their gun card and a bullet kills them.</li>"
            + "<li>Everyone Bang Someone!(🧨): play in the Trigger Phase. On the next shot every player still pulling chooses a target (including themselves) and flips that player's card.</li>"
            + "<li>PEEK THE BOO(👀): choose a player in the Spin Phase and peek at their shuffled gun deck order.</li>"
            + "<li>Top Three(🔮): look at the top three cards of your own gun deck in the Spin Phase.</li>"
            + "<li>Raise the Stakes(📈): choose a player whose bid is below 5 in the Challenge Phase. Their bid goes up by 1.</li></ul>"
        }
      },
      {
        id: "tips",
        label: { zh: "实战提示", en: "Table tips" },
        html: {
          zh: "<p>枪牌堆里有几颗子弹是公开信息，基础是一颗，质疑失败会再加一颗，所以下注前先看别人的牌堆标记。</p>"
            + "<p>下注越高越可疑，高注还能连续存活的人最值得质疑。</p>"
            + "<p>只剩队长时任何一颗子弹都会让你出局，这时下注 0 仍然能稳拿 1 分。</p>",
          en: "<p>The number of bullets in a gun is public: one at the start, plus one for every failed challenge, so read the deck markers before you bid.</p>"
            + "<p>A high bid is suspicious, and a player who keeps surviving high bids is the best challenge target.</p>"
            + "<p>With only your captain left any bullet ends your game, while a bid of 0 still scores 1 safe point.</p>"
        }
      }
    ]
  };

  const EXPLANATIONS = {
    lobby: {
      zh: "等待区。所有人准备后在 Room Control 里按 Start 才会开局，这局需要 2 到 6 名玩家。",
      en: "The waiting room. The game starts from Room Control once everyone is ready, and it needs 2 to 6 players."
    },
    status: {
      zh: "状态行显示当前是第几轮、处于哪个阶段、第几枪、获胜所需的分数，以及行动牌库还剩几张。",
      en: "The status line shows the round, the current phase, the shot number, the points needed to win and how many cards remain in the action deck."
    },
    action: {
      zh: "这里是当前阶段要做的事：藏枪牌、确认洗牌、下注、质疑、扣扳机或进入下一轮。只有轮到你行动时才会出现可点的按钮。",
      en: "This area holds the current step: pocketing a gun card, confirming the shuffle, bidding, challenging, pulling the trigger or starting the next round. Buttons appear only when you can act."
    },
    players: {
      zh: "每支队伍一张卡片，显示玩家全名、座位标记、分数、四名角色的存活状态、枪牌堆、藏牌、下注和本轮已翻开的枪牌。",
      en: "One card per team showing the player's full name, seat marker, score, which of the four characters are alive, the gun deck, the pocketed card, the bid and the cards flipped this round."
    },
    hand: {
      zh: "你的行动卡手牌。卡片上写明可以打出的阶段和效果，只有边框发亮的卡现在可以打出。",
      en: "Your action cards. Each card names the phase it can be played in and its effect, and only cards with a bright border can be played now."
    },
    log: {
      zh: "日志按时间记录每一轮的藏牌结果、质疑、阵亡、每枪翻牌和得分。",
      en: "The log records every round's spins, challenges, deaths, shots and points in order."
    },
    pocket_pick: {
      zh: "选择一张枪牌藏起来。藏空响(⚪)是正常操作，枪里会留着子弹。藏子弹(💥)就是作弊，枪里会少一颗子弹，但被质疑成功会立刻死一名队员。",
      en: "Choose one gun card to pocket. Pocketing a CLICK(⚪) is legal and leaves the bullet in your gun. Pocketing the BULLET(💥) is cheating: your gun has one fewer bullet, but a successful challenge kills a teammate at once."
    },
    ready: {
      zh: "确认你已经洗好牌。全员确认后才进入下注阶段。",
      en: "Confirm that your gun is shuffled. Bidding starts once everyone is ready."
    },
    respin: {
      zh: "要求另一名玩家重新洗他的枪牌堆。这不会改变牌的内容，只会让顺序重新随机。",
      en: "Demand that another player reshuffles their gun deck. It does not change the cards, only the order."
    },
    bid_pick: {
      zh: "下注本轮要开几枪，范围 0 到 5。活下来的得分等于下注数加 1，所以下注越高得分越多，中弹的风险也越大。每个骰子下面的百分比是你按当前枪牌堆算出的存活率。",
      en: "Bid how many trigger pulls you will take, from 0 to 5. Surviving scores your bid plus 1, so a higher bid scores more but risks a bullet. The percentage under each die is your survival chance from your current chamber."
    },
    challenge_pick: {
      zh: "质疑一名玩家藏了子弹。被质疑者亮出藏牌：是子弹就死一名队员并退出本轮，你抽三张行动卡；是空响你就多一颗子弹，对方抽一张行动卡。每人每轮只能质疑一次。",
      en: "Accuse a player of pocketing the bullet. They reveal their pocket card: a BULLET kills their teammate and you draw three action cards, while a CLICK gives you an extra bullet and them one action card. You may challenge only once per round."
    },
    pass: {
      zh: "不质疑任何人。你仍然留在本轮，之后按自己的下注开枪。",
      en: "Do not challenge anyone. You stay in the round and pull the trigger as you bid."
    },
    continue: {
      zh: "看完质疑结果后继续。全员确认后进入开枪阶段。",
      en: "Continue after reading the challenge results. The Trigger Phase starts once everyone continues."
    },
    pull: {
      zh: "扣扳机。所有还在开枪的人都按下后，大家同时翻开枪牌堆最上面一张。翻到子弹会失去一名队员并退出本轮。",
      en: "Pull the trigger. Once every shooter has pressed it, everyone flips the top card of their gun deck together. A bullet kills a teammate and ends your round."
    },
    aim_pick: {
      zh: "选择下一枪要瞄准谁。你会翻对方的枪牌，翻到子弹时死的是他而不是你。可以选自己，也可以选已经出局的玩家。",
      en: "Choose who to aim at on the next shot. You flip that player's gun card, so a bullet kills them instead of you. You may aim at yourself or at a player who is already out."
    },
    next_round: {
      zh: "进入下一轮。全员确认后才会重新藏牌。",
      en: "Start the next round. The new Pocket Phase begins once everyone confirms."
    },
    confirm_end: {
      zh: "确认最终得分。所有玩家都确认后，Room Control 才会开放 Play Again。",
      en: "Confirm the final scores. Room Control offers Play Again only after every player confirms."
    },
    action_card: {
      zh: "一张行动卡。卡片写明可打出的阶段和效果，打出后弃掉。",
      en: "An action card. The card names the phase it can be played in and its effect, and it is discarded after use."
    },
    round_end: {
      zh: "本轮结算：每位玩家的下注、是否存活、本轮得分和累计分数。失去队员的人本轮不得分。",
      en: "Round results: each player's bid, whether they survived, the points gained and the running total. Anyone who lost a character scores nothing."
    },
    final: {
      zh: "终局面板：获胜者、获胜原因、每位玩家的总分、每轮得分明细和整局统计。",
      en: "The final panel: the winner, why the game ended, each player's total, their points round by round and their game statistics."
    },
    peek: {
      zh: "偷看结果：按从上到下的顺序列出你看到的枪牌。空响(⚪)是安全牌，子弹(💥)会让开枪的人失去一名队员。",
      en: "Your peek result, listed from the top of the deck down. A CLICK(⚪) is safe and a BULLET(💥) kills a teammate of whoever pulls it."
    },
    shot_log: {
      zh: "上一枪的结果：谁翻了什么、瞄准了谁、有没有角色阵亡。",
      en: "The last shot: who flipped what, who they aimed at and whether a character died."
    },
    waiting: {
      zh: "现在不用你操作，列出还在行动的玩家。",
      en: "Nothing for you to do. This lists the players who still have to act."
    },
    banner: {
      zh: "最近打出的一张行动卡及其目标。",
      en: "The action card played most recently and who it targeted."
    },
    team: {
      zh: "四块角色板：三名队员和一名队长(★)。队员先阵亡，队长阵亡后整支队伍淘汰。",
      en: "The four character tiles: three teammates and one captain(★). Teammates die first, and losing the captain eliminates the whole team."
    },
    gun: {
      zh: "枪牌堆的张数，以及因质疑失败而多出来的子弹数。额外子弹会跨轮保留。",
      en: "The gun deck size and any extra bullets added by failed challenges. Extra bullets carry over between rounds."
    },
    pocket_info: {
      zh: "藏起来的那张枪牌。问号表示已经藏好但还没公开，只有被质疑时才会亮出来。",
      en: "The pocketed gun card. A question mark means a card is pocketed but still hidden, and it is only revealed by a challenge."
    },
    bid_info: {
      zh: "本轮下注的开枪次数。下注在所有人选好之后同时公开。",
      en: "The number of trigger pulls bid this round. Bids are revealed together once everyone has chosen."
    },
    shots: {
      zh: "本轮已经翻开的枪牌。空响(⚪)表示安全，子弹(💥)表示有人失去一名队员。",
      en: "The gun cards flipped this round. CLICK(⚪) is safe and BULLET(💥) means a character died."
    },
    score: {
      zh: "累计分数。先到 15 分并且分数高于所有其他人的玩家获胜。",
      en: "The running score. The first player to reach 15 points with more than everyone else wins."
    },
    hand_count: {
      zh: "你手里有几张行动卡。对手只能看到数量。",
      en: "How many action cards you hold. Opponents only see the count."
    },
    aim_state: {
      zh: "这张牌表示下一枪的去向：朝天开枪不会翻牌，瞄准别人时会翻对方的枪牌。",
      en: "This marks where the next shot goes: into the air no card is flipped, and when aiming at someone that player's card is flipped."
    }
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";

    let view = null;
    let activeRoom = null;
    let selection = null;
    let busy = false;
    let requestTimer = null;
    let tipTimer = null;
    let press = null;
    let moved = false;

    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-rr-explain",
      explanations: EXPLANATIONS,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn", ".obg-hint-dialog"]
    });
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      className: "rr-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (lang) => {
        const advice = window.russianRouletteHintTools.build(view, { inFlight: busy }, lang);
        return '<p class="rr-hint-summary">' + escape(advice.summary) + "</p>"
          + '<ol class="rr-hint-list">' + advice.items.map((suggestion) =>
            "<li><strong>" + escape(suggestion.title) + "</strong><span>" + escape(suggestion.reason) + "</span></li>").join("") + "</ol>"
          + '<p class="rr-hint-caveat">' + escape(advice.caveat) + "</p>";
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "zh" ? "zh" : "en");
    const me = () => (view ? view.players.find((player) => player.player_id === view.you) : null);
    const playerOf = (id) => (view ? view.players.find((player) => player.player_id === id) : null);
    const nameOf = (id) => {
      const player = playerOf(id);
      return player ? player.name : "Player";
    };
    const seatOf = (id) => {
      const index = view ? view.players.findIndex((player) => player.player_id === id) : -1;
      return SEATS[(index < 0 ? 0 : index) % SEATS.length];
    };
    const seatHTML = (id) => {
      const seat = seatOf(id);
      return '<span class="rr-seat" style="--seat-color:' + seat.color + '" data-rr-tip="' + escape("Team " + seat.team) + '" aria-hidden="true">' + seat.mark + "</span>";
    };
    const alivePlayers = () => (view ? view.players.filter((player) => !player.eliminated) : []);
    const cardMeta = (id) => ((view && view.catalog && view.catalog.action_cards) || []).find((card) => card.id === id) || null;
    const cardName = (card) => (card ? (lang() === "zh" ? card.name_zh : card.name) : "Action card");
    const cardText = (card) => (card ? (card.text[lang()] || card.text.en) : "");
    const cardLabel = (id) => cardName(cardMeta(id));
    const can = (kind) => !busy && !!view && (view.legal_actions || []).includes(kind);
    const cardOpt = (id) => (((view && view.options) || {}).action_cards || []).find((entry) => entry.id === id) || { playable: false, targets: [] };

    function pickHTML(kind, value, inner, extraClass) {
      const selected = selection && selection.kind === kind && String(selection.value) === String(value);
      return '<button type="button" class="rr-pick ' + (extraClass || "") + (selected ? " is-selected" : "")
        + '" data-rr-pick="' + escape(JSON.stringify({ kind, value })) + '">' + inner + "</button>";
    }

    function maskHTML(label) {
      return '<div class="rr-mask"><div class="rr-mask-box"><p>' + escape(label) + "</p>"
        + '<div class="rr-mask-actions"><button type="button" class="rr-primary" data-rr-commit>Confirm</button>'
        + '<button type="button" data-rr-cancel>Cancel</button></div></div></div>';
    }

    function actionButton(label, action, kind, primary, explainKey) {
      const disabled = can(kind) ? "" : " disabled";
      const extra = kind === "pull" ? " rr-pull" : "";
      return '<button type="button" class="rr-btn' + (primary ? " rr-primary" : "") + extra + '" data-rr-action=\''
        + escape(JSON.stringify(action)) + "'" + (explainKey ? ' data-rr-explain="' + explainKey + '"' : "") + disabled + ">" + escape(label) + "</button>";
    }

    function waitingHTML() {
      const pending = alivePlayers().filter((player) => !player.ready).map((player) => player.name);
      const text = pending.length ? "Waiting for " + pending.join(", ") + "…" : "Waiting for the table…";
      return '<p class="rr-prompt rr-sub" data-rr-explain="waiting">' + escape(text) + "</p>";
    }

    function peeksHTML() {
      const peeks = (view && view.peeks) || [];
      if (!peeks.length) return "";
      return peeks.map((peek) => {
        const cards = peek.cards.map((card) => (card === "bang" ? "💥" : "⚪")).join(" ");
        const owner = peek.target === view.you ? "your own gun deck" : nameOf(peek.target) + "'s gun deck";
        return '<div class="rr-peek" data-rr-explain="peek"><span>' + escape(cardLabel(peek.card)) + " — " + escape(owner)
          + " (top to bottom):</span><b>" + cards + "</b></div>";
      }).join("");
    }

    function bannerHTML() {
      if (!view.last_card) return "";
      const detail = view.last_card;
      const meta = cardMeta(detail.card);
      const target = detail.target && detail.target !== detail.player ? " on " + nameOf(detail.target) : "";
      return '<div class="rr-banner" data-rr-explain="banner">' + escape(nameOf(detail.player)) + " played "
        + (meta ? meta.icon + " " : "") + escape(cardName(meta)) + escape(target) + ".</div>";
    }

    function shotLogHTML() {
      const log = view.shot_log;
      if (!log || !log.entries.length) return "";
      const chips = log.entries.map((entry) => {
        const aimed = entry.target ? " → " + nameOf(entry.target) : "";
        const outcome = entry.air ? "☁️ air" : entry.card === "bang" ? "💥" : "⚪";
        const death = entry.death ? (entry.death.captain ? " · captain down" : " · teammate down") : "";
        return '<span class="rr-chip ' + (entry.card === "bang" ? "is-bad" : "is-ok") + '">' + escape(nameOf(entry.player) + aimed)
          + " " + outcome + escape(death) + "</span>";
      }).join("");
      return '<div class="rr-chips" data-rr-explain="shot_log"><span class="rr-sub">Shot ' + log.shot + ":</span>" + chips + "</div>";
    }

    function challengeResultsHTML() {
      const results = view.challenge_results || [];
      if (!results.length) return '<p class="rr-sub">Nobody was challenged this round.</p>';
      return results.map((result) => {
        const names = result.challengers.map(nameOf).join(", ");
        const card = result.card === "bang" ? "💥 BULLET" : "⚪ CLICK";
        const outcome = result.success
          ? nameOf(result.target) + (result.death && result.death.captain ? " lost the captain and is eliminated" : " lost a teammate and is out of the round")
            + ". " + names + " drew " + (result.challengers.length * 3) + " action card(s)."
          : nameOf(result.target) + " drew " + result.compensation + " action card(s). " + names + " took an extra bullet.";
        return '<div class="rr-chips"><span class="rr-chip ' + (result.success ? "is-ok" : "is-bad") + '">'
          + escape(names + " challenged " + nameOf(result.target)) + " · revealed " + card + "</span>"
          + '<span class="rr-sub">' + escape(outcome) + "</span></div>";
      }).join("");
    }

    function cardSelectionHTML() {
      const meta = cardMeta(selection.value);
      if (!meta) return "";
      const option = cardOpt(selection.value);
      const targets = option.targets || [];
      let html = '<div class="rr-pick-wrap has-selection"><p class="rr-prompt">Play ' + meta.icon + " " + escape(cardName(meta)) + "</p>"
        + '<p class="rr-sub">' + escape(cardText(meta)) + "</p>";
      if (meta.target === "none" || meta.target === "self") {
        html += maskHTML("Play " + cardName(meta) + "?");
      } else {
        html += '<div class="rr-picks">' + targets.map((id) => pickHTML("action_target", id,
          seatHTML(id) + "<span>" + escape(nameOf(id)) + "</span>")).join("") + "</div>";
        if (selection.target) html += maskHTML("Play " + cardName(meta) + " on " + nameOf(selection.target) + "?");
      }
      return html + "</div>";
    }

    function renderAction() {
      const parts = [bannerHTML()];
      const phase = view.phase;
      if (phase === "final_review" || phase === "game_over") return parts.join("") + finalHTML();
      if (phase === "round_end") return parts.join("") + roundEndHTML();
      if (selection && selection.kind === "action_card") parts.push(cardSelectionHTML());
      if (phase === "pocket") {
        const deck = (((view.options || {}).pocket || {}).deck) || { blank: 6, bang: 1 };
        parts.push('<p class="rr-prompt">Pocket one gun card face down.</p>');
        parts.push('<p class="rr-sub">Pocketing a CLICK is legal. Pocketing the BULLET is cheating.</p>');
        const picks = [];
        if (deck.blank > 0) picks.push(pickHTML("pocket", "blank", "<b>⚪ CLICK ×" + deck.blank + "</b><small>Keeps the bullet in your gun</small>"));
        if (deck.bang > 0) picks.push(pickHTML("pocket", "bang", "<b>💥 BULLET ×" + deck.bang + "</b><small>Cheat: removes one bullet</small>"));
        parts.push('<div class="rr-pick-wrap' + (selection && selection.kind === "pocket" ? " has-selection" : "") + '" data-rr-explain="pocket_pick"><div class="rr-picks">'
          + picks.join("") + "</div>" + (selection && selection.kind === "pocket" ? maskHTML("Pocket a " + (selection.value === "bang" ? "BULLET (cheat)" : "CLICK") + "?") : "") + "</div>");
      } else if (phase === "spin") {
        parts.push('<p class="rr-prompt">Guns are shuffled. Confirm when you are ready to bid.</p>');
        parts.push(peeksHTML());
        parts.push('<div class="rr-actions">' + actionButton("Ready", { type: "ready" }, "ready", true, "ready") + "</div>");
        const targets = ((view.options || {}).spin_targets) || [];
        if (targets.length) {
          parts.push('<p class="rr-sub">Or demand that someone spins their gun again:</p>');
          parts.push('<div class="rr-pick-wrap' + (selection && selection.kind === "spin_target" ? " has-selection" : "") + '" data-rr-explain="respin"><div class="rr-picks">'
            + targets.map((id) => pickHTML("spin_target", id, seatHTML(id) + "<span>" + escape(nameOf(id)) + "</span>")).join("") + "</div>"
            + (selection && selection.kind === "spin_target" ? maskHTML("Demand a re-spin of " + nameOf(selection.value) + "'s gun?") : "") + "</div>");
        }
      } else if (phase === "bid") {
        const survival = (me() && me().survival) || {};
        parts.push('<p class="rr-prompt">Bid how many trigger pulls you will survive (0–5).</p>');
        parts.push(peeksHTML());
        const dice = [0, 1, 2, 3, 4, 5].map((amount) => {
          const chance = survival[String(amount)];
          const note = chance == null ? "" : Math.round(chance * 100) + "% safe";
          return pickHTML("bid", amount, "<b>" + amount + "</b><small>" + escape(note) + "</small>", "rr-die");
        }).join("");
        parts.push('<div class="rr-pick-wrap' + (selection && selection.kind === "bid" ? " has-selection" : "") + '" data-rr-explain="bid_pick"><div class="rr-picks rr-dice">'
          + dice + "</div>" + (selection && selection.kind === "bid" ? maskHTML("Bid " + selection.value + " trigger pull(s)?") : "") + "</div>");
      } else if (phase === "challenge") {
        const targets = ((view.options || {}).targets) || [];
        parts.push('<p class="rr-prompt">Bids are revealed. Challenge one suspected cheater, or pass.</p>');
        const chips = targets.map((id) => {
          const player = playerOf(id);
          const extra = player && player.extra_bangs ? " · +" + player.extra_bangs + " bullet" : "";
          return pickHTML("challenge", id, seatHTML(id) + "<span>" + escape(nameOf(id) + " · bid " + (player && player.bid != null ? player.bid : "?") + extra) + "</span>");
        }).join("");
        parts.push('<div class="rr-pick-wrap' + (selection && selection.kind === "challenge" ? " has-selection" : "") + '" data-rr-explain="challenge_pick"><div class="rr-picks">'
          + chips + "</div>" + (selection && selection.kind === "challenge" ? maskHTML("Challenge " + nameOf(selection.value) + "?") : "") + "</div>");
        parts.push('<div class="rr-actions">' + actionButton("Pass (no challenge)", { type: "pass" }, "pass", false, "pass") + "</div>");
      } else if (phase === "challenge_result") {
        parts.push('<p class="rr-prompt">Challenge results</p>');
        parts.push(challengeResultsHTML());
        parts.push('<div class="rr-actions">' + actionButton("Continue", { type: "continue" }, "continue", true, "continue") + "</div>");
      } else if (phase === "trigger") {
        const prompt = view.aim_prompt;
        const mine = me();
        if (prompt && mine && mine.aim_pending) {
          const targets = ((view.options || {}).aim_targets) || [];
          parts.push('<p class="rr-prompt">' + escape(nameOf(prompt.owner)) + " played Everyone Bang Someone! Choose who to aim at on shot " + prompt.shot + ".</p>");
          parts.push('<div class="rr-pick-wrap' + (selection && selection.kind === "aim" ? " has-selection" : "") + '" data-rr-explain="aim_pick"><div class="rr-picks">'
            + targets.map((id) => pickHTML("aim", id, seatHTML(id) + "<span>" + escape(nameOf(id) + (id === view.you ? " (you)" : "")) + "</span>")).join("") + "</div>"
            + (selection && selection.kind === "aim" ? maskHTML("Aim at " + nameOf(selection.value) + "?") : "") + "</div>");
        } else if (prompt) {
          parts.push('<p class="rr-sub">' + escape(nameOf(prompt.owner)) + " made everyone choose a target for shot " + prompt.shot + ". Waiting for all shooters.</p>");
        } else if (can("pull")) {
          parts.push('<p class="rr-prompt">Shot ' + view.shot + " — pull when everyone is ready.</p>");
          parts.push('<div class="rr-actions">' + actionButton("PULL", { type: "pull" }, "pull", true, "pull") + "</div>");
        } else {
          parts.push('<p class="rr-prompt">Shot ' + view.shot + " — you are not pulling on this shot.</p>");
        }
        const shooters = (view.shooters || []).map((id) => {
          const pulled = (view.ready || []).includes(id);
          return '<span class="rr-chip ' + (pulled ? "is-ok" : "") + '">' + escape(nameOf(id)) + (pulled ? " ✓ pulled" : " …") + "</span>";
        }).join("");
        if (shooters) parts.push('<div class="rr-chips">' + shooters + "</div>");
        parts.push(shotLogHTML());
      }
      if (!(view.legal_actions || []).length && !(selection && selection.kind === "action_card")) parts.push(waitingHTML());
      return parts.join("");
    }

    function roundEndHTML() {
      const summary = view.round_summary || { round: view.round, rows: [] };
      const rows = summary.rows.map((row) => {
        const outcome = row.survived ? "survived" : "lost a teammate";
        return '<div class="rr-row"><span class="rr-name">' + seatHTML(row.player_id) + "<span>" + escape(nameOf(row.player_id)) + "</span></span>"
          + "<span>bid " + row.bid + "</span><span>" + escape(outcome) + "</span><b>+" + row.gain + " → " + row.score + " ⭐</b></div>";
      }).join("");
      let footer;
      if (can("next_round")) {
        footer = '<div class="rr-actions">' + actionButton("Next Round", { type: "next_round" }, "next_round", true, "next_round") + "</div>";
      } else if (me() && me().ready) {
        footer = '<p class="rr-sub">Waiting for the rest of the table to continue.</p>';
      } else {
        footer = '<p class="rr-sub">You are out of the game and are watching the remaining rounds.</p>';
      }
      return '<div class="rr-summary" data-rr-explain="round_end"><h3>Round ' + summary.round + " results</h3>"
        + '<p class="rr-sub">Survivors score their bid plus 1. Anyone who lost a teammate scores nothing.</p>'
        + '<div class="rr-rows">' + rows + "</div>" + footer + "</div>";
    }

    function finalHTML() {
      const summary = view.summary || { rows: [], history: [] };
      const winners = view.winners || [];
      const heading = winners.length
        ? winners.map(nameOf).join(" & ") + (winners.length > 1 ? " win" : " wins")
        : "Nobody wins";
      const reason = {
        points: "Reached " + view.win_points + " points with more than everyone else.",
        last_captain: "Last captain standing.",
        all_eliminated: "Every captain was eliminated."
      }[view.end_reason] || "";
      const history = summary.history || [];
      const rows = (summary.rows || []).map((row) => {
        const gains = history.map((round) => {
          const entry = (round.rows || []).find((item) => item.player_id === row.player_id);
          if (!entry) return "R" + round.round + " –";
          return "R" + round.round + " +" + entry.gain + (entry.survived ? "" : " (lost)");
        }).join(" · ");
        const stats = row.stats || {};
        const status = row.eliminated ? "eliminated" : row.characters_left + " alive";
        const winner = winners.includes(row.player_id);
        return '<div class="rr-row' + (winner ? " is-winner" : "") + '"><span class="rr-name">' + seatHTML(row.player_id)
          + "<span>" + escape(nameOf(row.player_id)) + (winner ? " 🏆" : "") + "</span></span>"
          + "<b>" + row.score + " ⭐</b><span>" + escape(status) + "</span><span>" + (winner ? "winner" : "") + "</span></div>"
          + '<p class="rr-statline">Points by round: ' + escape(gains || "no rounds scored") + "</p>"
          + '<p class="rr-statline">Rounds ' + (stats.rounds || 0) + " · pulls survived " + (stats.pulls_survived || 0)
          + " · teammates lost " + (stats.deaths || 0) + " · cheats " + (stats.cheats || 0)
          + " · challenges won " + (stats.challenges_won || 0) + "/" + (stats.challenges || 0) + "</p>";
      }).join("");
      let footer;
      if (view.game_over) {
        footer = "<p class=\"rr-sub\">All results confirmed. Use Play Again in Room Control.</p>";
      } else if (me() && me().ready) {
        footer = '<p class="rr-sub">Waiting for the rest of the table to confirm.</p>';
      } else {
        footer = '<div class="rr-actions">' + actionButton("Confirm final scores", { type: "confirm_end" }, "confirm_end", true, "confirm_end") + "</div>";
      }
      return '<div class="rr-summary" data-rr-explain="final"><h3>' + escape(heading) + "</h3>"
        + '<p class="rr-sub">' + escape(reason) + "</p>" + '<div class="rr-rows">' + rows + "</div>" + footer + "</div>";
    }

    function teamHTML(player) {
      return '<span class="rr-team" data-rr-explain="team">' + player.characters.map((alive, index) => {
        const captain = index === view.captain_index;
        const label = (captain ? "Captain" : "Teammate " + (index + 1)) + ": " + (alive ? "alive" : "dead");
        return '<span class="rr-tile' + (captain ? " is-captain" : "") + (alive ? "" : " is-dead") + '" data-rr-tip="' + escape(label) + '">'
          + (alive ? (captain ? "★" : "●") : "✕") + "</span>";
      }).join("") + "</span>";
    }

    function playersHTML() {
      return view.players.map((player, index) => {
        const seat = SEATS[index % SEATS.length];
        const isYou = player.player_id === view.you;
        const tags = [];
        if (isYou) tags.push('<span class="rr-tag is-you">You</span>');
        if (player.is_bot) tags.push('<span class="rr-tag">Bot</span>');
        if (player.eliminated) tags.push('<span class="rr-tag is-out">Eliminated</span>');
        else if (player.out) tags.push('<span class="rr-tag is-out">Out of round</span>');
        if (player.ready) tags.push('<span class="rr-tag">✓ ready</span>');
        let pocket;
        if (player.pocket) pocket = player.pocket === "bang" ? "💥 BULLET" : "⚪ CLICK";
        else if (player.pocket_revealed) pocket = (player.pocket_revealed === "bang" ? "💥 BULLET" : "⚪ CLICK") + " (revealed)";
        else pocket = player.pocketed ? "🂠 face down" : "not yet";
        const bid = player.bid == null ? (view.phase === "pocket" || view.phase === "spin" || view.phase === "bid" ? "🎲 ?" : "–") : "🎲 " + player.bid;
        const shots = player.shots.length
          ? player.shots.map((card) => '<span class="rr-shot' + (card === "bang" ? " is-bang" : "") + '" data-rr-tip="'
            + escape(card === "bang" ? "BULLET: a character died" : "CLICK: survived this pull") + '">' + (card === "bang" ? "💥" : "⚪") + "</span>").join("")
          : '<span class="rr-sub">none</span>';
        const aims = [];
        if (player.air_gun) aims.push("☁️ air");
        if (player.aim) aims.push("🎯 → " + escape(nameOf(player.aim)));
        return '<article class="rr-player' + (isYou ? " is-you" : "") + (player.eliminated ? " is-eliminated" : player.out ? " is-out" : "")
          + '" style="--seat-color:' + seat.color + '">'
          + '<header class="rr-player-head">' + seatHTML(player.player_id) + "<strong>" + escape(player.name) + "</strong>" + tags.join("") + "</header>"
          + '<div class="rr-player-row"><span class="rr-score" data-rr-explain="score">' + player.score + " / " + view.win_points + " ⭐</span>"
          + teamHTML(player) + "</div>"
          + '<div class="rr-player-row" data-rr-explain="gun"><span>Gun deck <b>' + player.deck_size + "</b></span>"
          + (player.extra_bangs ? "<span>extra bullets <b>+" + player.extra_bangs + "</b></span>" : "")
          + "<span>action cards <b>" + player.action_card_count + "</b></span></div>"
          + '<div class="rr-player-row" data-rr-explain="pocket_info"><span>Pocket <b>' + escape(pocket) + "</b></span>"
          + '<span data-rr-explain="bid_info">Bid <b>' + escape(bid) + "</b></span></div>"
          + '<div class="rr-player-row" data-rr-explain="shots"><span>Shots</span><span class="rr-shots">' + shots + "</span></div>"
          + (aims.length ? '<div class="rr-player-row" data-rr-explain="aim_state"><span>' + aims.join(" ") + "</span></div>" : "")
          + "</article>";
      }).join("");
    }

    function handHTML() {
      const player = me();
      if (!player) return "";
      const cards = player.action_cards || [];
      if (!cards.length) return '<p class="rr-empty">No action cards in hand.</p>';
      return cards.map((id) => {
        const meta = cardMeta(id);
        if (!meta) return "";
        const option = cardOpt(id);
        const playable = !!option.playable && !busy;
        const selected = selection && selection.kind === "action_card" && selection.value === id;
        const phases = (meta.phases || []).map((phase) => PHASE_LABEL[phase] || phase).join(", ");
        const pick = playable
          ? '<button type="button" class="rr-play" data-rr-pick="' + escape(JSON.stringify({ kind: "action_card", value: id })) + '">Play</button>'
          : "";
        return '<article class="rr-card' + (playable ? " is-playable" : "") + (selected ? " is-selected" : "") + '" data-rr-explain="action_card">'
          + "<header><span>" + meta.icon + "</span><strong>" + escape(cardName(meta)) + "</strong></header>"
          + "<p>" + escape(cardText(meta)) + "</p>"
          + "<footer><small>" + escape(phases) + "</small>" + pick + "</footer></article>";
      }).join("");
    }

    function logText(entry) {
      const who = entry.player ? nameOf(entry.player) : "";
      switch (entry.kind) {
        case "round_start": return "Round " + entry.round + " started.";
        case "spin": return "All guns were shuffled.";
        case "bids": return "Bids revealed: " + Object.entries(entry.bids || {}).map(([id, bid]) => nameOf(id) + " " + bid).join(", ") + ".";
        case "challenge_won": return who + " caught " + nameOf(entry.target) + " cheating and drew " + entry.reward + " action card(s).";
        case "challenge_failed": return who + " challenged " + nameOf(entry.target) + " wrongly and took an extra bullet.";
        case "death": return nameOf(entry.player) + (entry.captain ? " lost the captain and is eliminated." : " lost a teammate.");
        case "shot": return "Shot " + entry.shot + ": " + (entry.entries || []).map((item) =>
          nameOf(item.player) + (item.target ? " → " + nameOf(item.target) : "") + " " + (item.card === "bang" ? "💥" : "⚪")).join(", ");
        case "score": return "Points: " + (entry.rows || []).map((row) => nameOf(row.player) + " +" + row.gain).join(", ");
        case "action_card": return who + " played " + cardLabel(entry.card) + (entry.target && entry.target !== entry.player ? " on " + nameOf(entry.target) : "") + ".";
        case "demand_spin": return who + " demanded a re-spin of " + nameOf(entry.target) + "'s gun.";
        case "aims": return nameOf(entry.owner) + " made every shooter choose a target.";
        case "trigger_start": return "Trigger phase started.";
        case "finish": return "Game over: " + (entry.winners.length ? entry.winners.map(nameOf).join(" & ") + " won" : "nobody won") + ".";
        default: return entry.kind;
      }
    }

    function hideTip() {
      clearTimeout(tipTimer);
      el("Tip").classList.add("hidden");
    }

    function showTip(node) {
      const text = node.getAttribute("data-rr-tip");
      if (!text) return;
      const tip = el("Tip");
      tip.textContent = text;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const width = tip.offsetWidth;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2));
      const top = rect.top > 70 ? rect.top - tip.offsetHeight - 8 : rect.bottom + 8;
      tip.style.left = left + "px";
      tip.style.top = Math.max(8, top) + "px";
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, 3000);
    }

    function send(action) {
      if (busy || !view) return;
      busy = true;
      selection = null;
      socket.emit("game:action", { action });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
      render();
    }

    function commit() {
      if (!selection) return;
      if (selection.kind === "pocket") send({ type: "pocket", card: selection.value });
      else if (selection.kind === "bid") send({ type: "bid", amount: Number(selection.value) });
      else if (selection.kind === "challenge") send({ type: "challenge", target: selection.value });
      else if (selection.kind === "spin_target") send({ type: "demand_spin", target: selection.value });
      else if (selection.kind === "aim") send({ type: "choose_aim", target: selection.value });
      else if (selection.kind === "action_card") {
        const meta = cardMeta(selection.value);
        const action = { type: "play_action", action_card: selection.value };
        if (meta && meta.target === "self") action.target = view.you;
        else if (selection.target) action.target = selection.target;
        send(action);
      }
    }

    function render() {
      if (!view) return;
      el("Lobby").classList.add("hidden");
      el("Table").classList.remove("hidden");
      el("Round").textContent = view.round;
      el("Phase").textContent = PHASE_LABEL[view.phase] || view.phase;
      el("Shot").textContent = view.phase === "trigger" ? view.shot + " / 5" : "–";
      el("Target").textContent = view.win_points + " ⭐";
      el("Deck").textContent = view.action_deck_count;
      el("Action").innerHTML = renderAction();
      el("Players").innerHTML = playersHTML();
      const hand = me() ? (me().action_cards || []).length : 0;
      el("HandCount").textContent = hand ? "(" + hand + ")" : "";
      el("Hand").innerHTML = handHTML();
      el("Log").innerHTML = (view.log || []).slice(-40).map((entry) => "<li>" + escape(logText(entry)) + "</li>").join("") || "<li>No rounds yet.</li>";
      const dock = document.getElementById("roomControlsPanel");
      if (dock) dock.classList.toggle("rr-turn", Boolean((view.legal_actions || []).length) && !view.game_over);
      explain.refresh();
      hintWidget.refresh();
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step || view.you !== data.view.you) selection = null;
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
        selection = null;
        busy = false;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        const dock = document.getElementById("roomControlsPanel");
        if (dock) dock.classList.remove("rr-turn");
        el("Lobby").classList.remove("hidden");
        el("Table").classList.add("hidden");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true;
    });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-rr-cancel]")) { selection = null; render(); return; }
      if (event.target.closest("[data-rr-commit]")) { commit(); return; }
      const action = event.target.closest("[data-rr-action]");
      if (action) {
        if (!action.disabled) send(JSON.parse(action.dataset.rrAction));
        return;
      }
      const pick = event.target.closest("[data-rr-pick]");
      if (pick) {
        const parsed = JSON.parse(pick.dataset.rrPick);
        if (parsed.kind === "action_target") {
          if (selection && selection.kind === "action_card") selection.target = parsed.value;
        } else {
          const same = selection && selection.kind === parsed.kind && String(selection.value) === String(parsed.value);
          selection = same ? null : { kind: parsed.kind, value: parsed.value, target: null };
        }
        render();
        return;
      }
      if (selection && !event.target.closest(".rr-pick-wrap, .rr-mask, .rr-card")) { selection = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-rr-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-rr-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-rr-tip]")) showTip(event.target); });
    panel.addEventListener("click", (event) => {
      const node = event.target.closest("[data-rr-tip]");
      if (node && !node.closest("button") && node.getAttribute("data-rr-tip")) showTip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen() || help.isOpen()) return;
      hideTip();
      if (selection) { selection = null; render(); }
    }, true);
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); hideTip(); explain.toggle(); });

    window.showRussianRouletteHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        help.close();
        explain.exit();
        hideTip();
        hintWidget.close();
        const dock = document.getElementById("roomControlsPanel");
        if (dock) dock.classList.remove("rr-turn");
      }
    };
    window.renderRussianRouletteGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState
      && currentRoomState.status !== "lobby" && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
