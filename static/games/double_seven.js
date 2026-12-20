(() => {
  "use strict";

  const GAME_ID = "double_seven";
  const CLOVER = "clover";
  const SPECIES = {
    rabbit: { zh: "兔子", en: "Rabbit", emoji: "🐇" },
    butterfly: { zh: "蝴蝶", en: "Butterfly", emoji: "🦋" },
    frog: { zh: "青蛙", en: "Frog", emoji: "🐸" },
    swan: { zh: "天鹅", en: "Swan", emoji: "🦢" },
    owl: { zh: "猫头鹰", en: "Owl", emoji: "🦉" },
    squirrel: { zh: "松鼠", en: "Squirrel", emoji: "🐿️" },
    bird: { zh: "小鸟", en: "Bird", emoji: "🐦" },
    hedgehog: { zh: "刺猬", en: "Hedgehog", emoji: "🦔" },
    clover: { zh: "四叶草", en: "Clover", emoji: "☘️" }
  };
  const SEATS = [
    { shape: "●", color: "#c2410c" },
    { shape: "■", color: "#1d4ed8" },
    { shape: "▲", color: "#15803d" },
    { shape: "◆", color: "#7e22ce" }
  ];

  const panel = document.getElementById("doubleSevenPanel");
  const header = document.getElementById("doubleSevenHeaderActions");
  const byId = (suffix) => document.getElementById("doubleSeven" + suffix);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const lang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
  const say = (zh, en) => (lang() === "en" ? en : zh);
  const speciesLabel = (key) => (SPECIES[key] ? say(SPECIES[key].zh, SPECIES[key].en) : String(key || ""));
  const speciesEmoji = (key) => (SPECIES[key] ? SPECIES[key].emoji : "❔");
  const connected = () => typeof socket !== "undefined" && Boolean(socket && socket.connected);

  /* ------------------------------------------------------------------ *
   * Explain map
   * ------------------------------------------------------------------ */
  const DOUBLE_SEVEN_EXPLAIN = {
    status: {
      zh: "状态：现在轮到谁，或者这一局是否结束。轮到你时，收起的房间控制会显示红边。",
      en: "Status: whose turn it is, or whether the game is over. The collapsed room controls show a red edge on your turn."
    },
    pool_count: {
      zh: "桌中央板块数：中央还剩多少块。拿走最后一块会触发游戏结束。",
      en: "Centre count: tiles left in the middle. Taking the last one triggers the end of the game."
    },
    tokens: {
      zh: "标记：场上还剩多少个 7 标记。每个 7 标记值 1 分，77 标记值 2 分。",
      en: "Tokens: seven tokens left in the box. Each 7 token is worth 1 point and the 77 token is worth 2."
    },
    announce: {
      zh: "最新行动：上一位玩家做了什么。和你有关的条目会高亮。",
      en: "Announcement: what the last player just did. Entries that involve you are highlighted."
    },
    final: {
      zh: "终局计分：每位玩家的家族、7 标记、77 标记和总分。所有真人确认后才会出现 Play Again。",
      en: "Final scoring: every player's families, 7 tokens, 77 token, and total. Play Again appears once every human has confirmed."
    },
    final_row: {
      zh: "计分明细：家族里每块板块 1 分，每个 7 标记 1 分，77 标记 2 分，牌架上的板块 0 分。",
      en: "Score breakdown: 1 point per tile in your families, 1 per 7 token, 2 for the 77 token, and 0 for tiles left on the rack."
    },
    pool: {
      zh: "桌中央：所有板块背面朝上散放在这里。拿牌时可以选明牌，也可以选暗牌。",
      en: "Table centre: every tile lies here face down. When you take tiles you may choose face-up or face-down ones."
    },
    draw_info: {
      zh: "拿牌进度：这一回合还需要从中央拿几块，以及已经选了几块。",
      en: "Draw progress: how many tiles you must take from the centre this turn and how many you have picked."
    },
    rack: {
      zh: "你的牌架：只有你看得到牌面。回合结束时这里有 6 块或更多，就必须移除 1 块。",
      en: "Your rack: only you see the faces. At the end of your turn, 6 or more tiles here means you must remove one."
    },
    prompt: {
      zh: "操作提示：告诉你现在能做什么。",
      en: "Prompt: tells you what you can do right now."
    },
    actions: {
      zh: "行动按钮：根据当前选择出现可用动作。做完所有想做的动作后按 Pass。",
      en: "Action buttons: the plays available for your current selection. Press Pass when you have done everything you want."
    },
    players: {
      zh: "玩家区：每位玩家面前的种群、7 标记和当前得分。",
      en: "Players: the families in front of each player, their 7 tokens, and current scores."
    },
    player: {
      zh: "玩家：名字、得分、牌架张数，以及面前每个种群的张数。带 7 的种群已经拿过 7 标记。",
      en: "Player: name, score, rack size, and the size of each family in front of them. A family marked 7 has already earned its token."
    },
    log: {
      zh: "行动记录：按时间倒序列出本局的公开行动，和你有关的条目会高亮。",
      en: "Move log: the public actions of this game, newest first. Entries that involve you are highlighted."
    },
    hidden_stack: {
      zh: "暗牌堆：中央背面朝上的板块。拿牌时点它可以盲拿，盲拿不会向别人暴露你拿到了什么。",
      en: "Face-down stack: centre tiles that are still face down. Tap it to take a blind tile, which reveals nothing to rivals."
    },
    back_tile: {
      zh: "对手牌架上的板块：别人只看得到张数。亮出来的是对方喊彩虹后公开过的牌。",
      en: "A tile on a rival rack: others only see the count. Tiles shown face up were revealed by that player's Rainbow."
    },
    confirm: {
      zh: "Confirm：确认这一步。",
      en: "Confirm: carry out this step."
    },
    cancel: {
      zh: "Cancel：放弃这一步，重新选择。",
      en: "Cancel: drop this step and choose again."
    },
    draw: {
      zh: "Take tiles：把选中的板块从中央拿到牌架，必须拿满本回合要求的数量。",
      en: "Take tiles: move the selected tiles from the centre onto your rack. You must take the full required number."
    },
    rainbow: {
      zh: "Rainbow(🌈)：牌架上有 5 种不同动物时，向所有人亮出牌架，再多拿 1 块。每回合 1 次，只能在刚拿完牌时用。",
      en: "Rainbow (🌈): with 5 different animals on your rack, show the rack to everyone and take 1 extra tile. Once per turn, right after taking tiles."
    },
    create: {
      zh: "New family：把选中的至少 2 块相同动物摆成新种群，每块算 1 分。自己已经有这种动物的种群时不能再建。",
      en: "New family: lay at least 2 matching animals as a new family, worth 1 point per tile. Not allowed for an animal you already have in front of you."
    },
    extend: {
      zh: "Add to family：把 1 块同种动物或四叶草(☘️)加到自己面前的种群上，多 1 块多 1 分。凑到 7 块能拿 7 标记。",
      en: "Add to family: put 1 matching animal or a clover (☘️) onto one of your own families, worth 1 point. Reaching 7 tiles earns a 7 token."
    },
    grab: {
      zh: "Grab clover(☘️)：用一个匹配动物换走任何已摆出种群里的四叶草(☘️)。种群大小不变，四叶草回到牌架后可以马上再打出去。",
      en: "Grab clover (☘️): trade a matching animal for a clover in any laid-out family. The family keeps its size and the clover returns to your rack for immediate reuse."
    },
    swap: {
      zh: "Swap：把自己面前的一个种群和别人的同张数种群整组交换。分数不变，但能抢到更接近 7 块的家族。",
      en: "Swap: trade one of your families for a rival family of the same size. No point change, but you can take a family that is closer to 7."
    },
    two_for_one: {
      zh: "Two for one：把选中的 2 块牌正面朝上放回中央，再从中央拿 1 块别的牌。每回合 1 次。",
      en: "Two for one: put 2 selected rack tiles face up in the centre and take 1 other tile from there. Once per turn."
    },
    pass: {
      zh: "Pass：结束行动阶段。牌架上有 6 块或更多时还要先移除 1 块。",
      en: "Pass: end your action phase. With 6 or more tiles on your rack you must then remove one."
    },
    discard: {
      zh: "Remove：把选中的 1 块牌移出游戏。它会公开，但不会回到中央。",
      en: "Remove: take the selected tile out of the game. It is shown to everyone and does not return to the centre."
    },
    confirm_end: {
      zh: "Confirm：确认已经看完最终结果。所有真人确认后才会解锁 Play Again。",
      en: "Confirm: acknowledge the final results. Play Again unlocks once every human has confirmed."
    },
    play_again: {
      zh: "Play Again：用同样的玩家重新洗牌开一局。",
      en: "Play Again: start a fresh game with the same players."
    },
    group_seven: {
      zh: "已经拿到 7 标记的种群：它达到 7 块时给持有者加了 1 分。之后可以继续扩张，也可以拿去交换，但不会再发标记。",
      en: "A family that already earned its 7 token: it scored 1 extra point when it reached 7 tiles. It can still grow or be swapped, but it never awards a second token."
    },
    tile_clover: {
      zh: "四叶草(☘️)：万能牌，可以当作任何动物使用。创建新家族时至少还要有 1 块真动物。",
      en: "Clover (☘️): a wild tile that stands in for any animal. A new family still needs at least one real animal."
    }
  };
  Object.keys(SPECIES).forEach((key) => {
    if (key === CLOVER) return;
    const info = SPECIES[key];
    const lower = info.en.toLowerCase();
    DOUBLE_SEVEN_EXPLAIN["tile_" + key] = {
      zh: info.zh + "(" + info.emoji + ")：一块" + info.zh + "牌。摆进" + info.zh + "家族算 1 分，两块一起也能开新家族。",
      en: info.en + " (" + info.emoji + "): one " + lower + " tile. It scores 1 point inside a " + lower + " family, and two of them can start a new family."
    };
    DOUBLE_SEVEN_EXPLAIN["group_" + key] = {
      zh: info.zh + "家族(" + info.emoji + ")：这里每块板块都算 1 分。把它扩到 7 块能拿 1 个 7 标记，也可以整组拿去和别人交换。",
      en: "A " + lower + " family (" + info.emoji + "): every tile here scores 1 point. Grow it to 7 tiles for a 7 token, or trade the whole family."
    };
  });

  /* ------------------------------------------------------------------ *
   * Help content (pure data: no statements inside this object)
   * ------------------------------------------------------------------ */
  const ANIMALS_ZH = "<table class='ds-help-table'><thead><tr><th>动物</th><th>数量</th></tr></thead><tbody>"
    + "<tr><td>兔子(🐇)</td><td>11</td></tr>"
    + "<tr><td>蝴蝶(🦋)</td><td>11</td></tr>"
    + "<tr><td>青蛙(🐸)</td><td>11</td></tr>"
    + "<tr><td>天鹅(🦢)</td><td>11</td></tr>"
    + "<tr><td>猫头鹰(🦉)</td><td>11</td></tr>"
    + "<tr><td>松鼠(🐿️)</td><td>11</td></tr>"
    + "<tr><td>小鸟(🐦)</td><td>11</td></tr>"
    + "<tr><td>刺猬(🦔)</td><td>11</td></tr>"
    + "<tr><td>四叶草(☘️)</td><td>3</td></tr></tbody></table>";
  const ANIMALS_EN = "<table class='ds-help-table'><thead><tr><th>Animal</th><th>Tiles</th></tr></thead><tbody>"
    + "<tr><td>Rabbit (🐇)</td><td>11</td></tr>"
    + "<tr><td>Butterfly (🦋)</td><td>11</td></tr>"
    + "<tr><td>Frog (🐸)</td><td>11</td></tr>"
    + "<tr><td>Swan (🦢)</td><td>11</td></tr>"
    + "<tr><td>Owl (🦉)</td><td>11</td></tr>"
    + "<tr><td>Squirrel (🐿️)</td><td>11</td></tr>"
    + "<tr><td>Bird (🐦)</td><td>11</td></tr>"
    + "<tr><td>Hedgehog (🦔)</td><td>11</td></tr>"
    + "<tr><td>Clover (☘️)</td><td>3</td></tr></tbody></table>";

  const DOUBLE_SEVEN_HELP = {
    gameId: GAME_ID,
    title: { zh: "七开得胜 · Double Seven", en: "Double Seven" },
    basic: {
      win: {
        zh: "你面前每个种群里的板块都算 1 分，每个 7 标记再得 1 分，77 标记得 2 分，牌架上的板块不算分。游戏结束时总分最高的人获胜。",
        en: "Every tile in the families in front of you scores 1 point, each 7 token scores 1 more, and the 77 token scores 2. Tiles left on your rack score nothing. The highest total wins when the game ends."
      },
      turn: {
        zh: "轮到你时先从桌中央拿 2 块板块到牌架，明牌暗牌都可以，牌架是空的就可以拿 3 块。然后按任意顺序做任意多次行动，做完按 Pass。",
        en: "On your turn, first take 2 tiles from the centre onto your rack, face up or face down, or 3 tiles if your rack was empty. Then take as many actions as you like in any order, and press Pass when you are done."
      },
      key: {
        zh: "想尽办法让自己面前的某个种群达到 7 块，这样能拿 1 个 7 标记。第二个达到 7 块的种群还会让你拿到 77 标记并结束游戏，所以要盯紧别人接近 7 块的种群。",
        en: "Find a way to grow one of your own families to 7 tiles, which earns a 7 token. A second 7-tile family also takes the 77 token and ends the game, so watch every rival family that is close to 7."
      }
    },
    sections: [
      {
        id: "setup",
        label: { zh: "目标与准备", en: "Goal and setup" },
        html: {
          zh: "<p>2 到 4 人。板块一共 91 块：8 种动物各 11 块，再加 3 块四叶草(☘️)。四叶草(☘️)是万能牌，可以当作任何动物使用。</p>"
            + ANIMALS_ZH
            + "<p>开局时所有板块背面朝上散放在桌中央，每人拿 1 个牌架和 3 块随机板块。起始玩家随机决定，之后按座位顺序轮流行动。</p>"
            + "<p>摆在自己面前的同种动物叫一个种群。游戏结束时，面前每块板块 1 分，每个 7 标记 1 分，77 标记 2 分。</p>",
          en: "<p>For 2 to 4 players. There are 91 tiles: eight animals with 11 tiles each, plus 3 clovers (☘️). A clover (☘️) is a wild tile that can stand in for any animal.</p>"
            + ANIMALS_EN
            + "<p>At the start every tile lies face down in the middle of the table. Each player takes a rack with 3 random tiles. The start player is chosen at random and turns follow seat order.</p>"
            + "<p>Matching animals laid out in front of you form a family. At the end of the game each tile in front of you is 1 point, each 7 token is 1 point, and the 77 token is 2 points.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Turn flow" },
        html: {
          zh: "<p>1. 回合开始前，如果桌中央没有明牌，当前玩家翻开任意 1 块暗牌。</p>"
            + "<p>2. 拿牌：从桌中央拿 2 块到牌架，每块都可以选明牌或暗牌。牌架是空的就拿 3 块。</p>"
            + "<p>3. 彩虹(🌈)：刚拿完牌时，如果牌架上至少有 5 种不同动物（四叶草(☘️)不算），可以喊彩虹，向所有人展示牌架，再多拿 1 块。每回合只能 1 次，而且必须紧接着拿牌。</p>"
            + "<p>4. 行动：任意顺序、任意次数，五种行动都可以做。</p>"
            + "<p>5. 回合结束：按 Pass。如果牌架上有 6 块或更多，必须移除 1 块，这块会公开并移出游戏，不会回到中央。</p>"
            + "<p>如果你把牌架清空了，下回合可以拿 3 块而不是 2 块。</p>",
          en: "<p>1. Before a turn starts, if no face-up tile lies in the centre, the active player turns any 1 tile face up.</p>"
            + "<p>2. Take tiles: take 2 tiles from the centre onto your rack, each one face up or face down as you choose. If your rack was empty, take 3 instead.</p>"
            + "<p>3. Rainbow (🌈): right after taking tiles, if your rack holds at least 5 different animals (clovers (☘️) do not count), you may call Rainbow, show your rack to everyone, and take 1 more tile. This works once per turn and only directly after taking tiles.</p>"
            + "<p>4. Actions: take any of the five actions, as many times as you like, in any order.</p>"
            + "<p>5. End of turn: press Pass. If your rack holds 6 or more tiles, you must remove 1 tile. It is shown to everyone, leaves the game, and does not go back to the centre.</p>"
            + "<p>If you emptied your rack, you may take 3 tiles instead of 2 on your next turn.</p>"
        }
      },
      {
        id: "actions",
        label: { zh: "五种行动", en: "The five actions" },
        html: {
          zh: "<table class='ds-help-table'><thead><tr><th>行动</th><th>规则</th></tr></thead><tbody>"
            + "<tr><td>创建种群</td><td>从牌架打出至少 2 块相同动物，摆成自己面前的一个新种群。四叶草(☘️)可以顶替动物，但至少要有 1 块真动物。自己面前已经有这种动物的种群时不能再建。</td></tr>"
            + "<tr><td>扩张</td><td>从牌架打出 1 块同种动物或四叶草(☘️)，加入自己面前已有的一个种群。</td></tr>"
            + "<tr><td>交换种群</td><td>把自己面前的一个种群和另一名玩家面前的一个种群整组交换，两边张数必须相同。种群不能拆分也不能合并。交换后可能同时持有同种动物的两个种群，它们必须分开摆放。</td></tr>"
            + "<tr><td>抓四叶草</td><td>任何一个已摆出的种群里有四叶草(☘️)，而你牌架上有这个种群对应的动物，就可以用那块动物把四叶草(☘️)换回自己牌架。换回来的四叶草(☘️)可以马上再用。</td></tr>"
            + "<tr><td>二换一</td><td>每回合 1 次。把牌架上 2 块板块正面朝上放回桌中央，再从中央拿 1 块别的板块，明牌暗牌都可以。</td></tr>"
            + "</tbody></table>",
          en: "<table class='ds-help-table'><thead><tr><th>Action</th><th>Rule</th></tr></thead><tbody>"
            + "<tr><td>New family</td><td>Lay at least 2 matching animals from your rack as a new family in front of you. Clovers (☘️) may stand in for animals, but at least 1 real animal is required. You cannot start a family of an animal you already have in front of you.</td></tr>"
            + "<tr><td>Add to family</td><td>Lay 1 matching animal or a clover (☘️) from your rack onto one of your own families.</td></tr>"
            + "<tr><td>Swap family</td><td>Trade one of your families for a family in front of another player. Both families must have the same number of tiles. Families are never split or merged. After a swap you may hold two families of the same animal, and they stay separate.</td></tr>"
            + "<tr><td>Grab clover</td><td>If any laid-out family contains a clover (☘️) and your rack holds that family's animal, swap your animal for the clover (☘️). The clover (☘️) goes onto your rack and may be used again right away.</td></tr>"
            + "<tr><td>Two for one</td><td>Once per turn. Put 2 tiles from your rack face up into the centre, then take 1 other tile from the centre, face up or face down.</td></tr>"
            + "</tbody></table>"
        }
      },
      {
        id: "sevens",
        label: { zh: "7 与 77", en: "Sevens and 77" },
        html: {
          zh: "<p>当你通过创建或扩张，让一个自己持有的种群达到至少 7 块时，拿 1 个 7 标记。每个种群只会发 1 次。</p>"
            + "<p>交换来的大种群不会补发 7 标记，因为标记只发给让它达到 7 块的人。</p>"
            + "<p>同一个人的第二个种群达到 7 块时，除了再拿 1 个 7 标记，还额外拿 77 标记，并立刻触发游戏结束。</p>"
            + "<p>种群达到 7 块之后，你仍然可以继续扩张它，也可以拿它去和别人交换。</p>",
          en: "<p>When you grow a family you hold to at least 7 tiles by creating or extending it, take 1 seven token. Each family awards its token only once.</p>"
            + "<p>Swapping for a large family never awards a token, because the token belongs to whoever made that family reach 7 tiles.</p>"
            + "<p>When the same player grows a second family to 7 tiles, that player takes another seven token plus the 77 token, and the game ends at once.</p>"
            + "<p>After a family reaches 7 tiles you may keep extending it, and you may still swap it away.</p>"
        }
      },
      {
        id: "ending",
        label: { zh: "结束与计分", en: "End and scoring" },
        html: {
          zh: "<p>游戏结束有两个触发条件：有人拿到 77 标记，或者有人拿走桌中央最后一块板块。</p>"
            + "<p>触发的人照常打完自己的回合。之后其余每位玩家各再打 1 个回合，然后计分。最后一轮如果中央已经没有板块可拿，就跳过拿牌步骤。</p>"
            + "<table class='ds-help-table'><thead><tr><th>项目</th><th>得分</th></tr></thead><tbody>"
            + "<tr><td>面前每块板块</td><td>1 分</td></tr>"
            + "<tr><td>每个 7 标记</td><td>1 分</td></tr>"
            + "<tr><td>77 标记</td><td>2 分</td></tr>"
            + "<tr><td>牌架上的板块</td><td>0 分</td></tr></tbody></table>"
            + "<p>总分最高的人获胜。平分时，平分的人里持有 77 标记的获胜。如果没有人持有，平分者共享胜利。</p>",
          en: "<p>The game ends when someone takes the 77 token, or when someone takes the last tile from the centre.</p>"
            + "<p>The player who triggered the end finishes their turn as usual. Every other player then gets exactly 1 more turn, and then scoring happens. If no tiles are left to take in that last round, skip the take step.</p>"
            + "<table class='ds-help-table'><thead><tr><th>Item</th><th>Points</th></tr></thead><tbody>"
            + "<tr><td>Each tile in front of you</td><td>1</td></tr>"
            + "<tr><td>Each 7 token</td><td>1</td></tr>"
            + "<tr><td>The 77 token</td><td>2</td></tr>"
            + "<tr><td>Tiles left on your rack</td><td>0</td></tr></tbody></table>"
            + "<p>The highest total wins. In a tie, the tied player who holds the 77 token wins. If nobody holds it, the tied players share the victory.</p>"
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
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;
  const sel = { rack: [], pool: [], hidden: 0 };
  let logUserToggled = false;

  function syncLogDetails() {
    const details = byId("LogDetails");
    if (!details || logUserToggled) return;
    const wanted = window.innerWidth >= 861;
    if (details.open !== wanted) details.open = wanted;
  }
  let mode = null;
  let swapSource = null;
  let pending = null;

  const me = () => (view ? view.players.find((player) => player.player_id === view.you) || null : null);
  const playerById = (pid) => (view ? view.players.find((player) => player.player_id === pid) || null : null);
  const nameOf = (pid) => (playerById(pid) ? playerById(pid).name : "?");
  const seatOf = (pid) => Math.max(0, view ? view.turn_order.indexOf(pid) : 0);
  const legal = (type) => Boolean(view && Array.isArray(view.legal_actions) && view.legal_actions.includes(type));
  const myTurn = () => Boolean(view && !view.game_over && view.current_turn === view.you);
  const rackTiles = () => (view && view.your_rack) || [];
  const tileById = (id) => rackTiles().find((tile) => tile.id === id) || null;
  const ownGroups = () => (me() ? me().groups : []) || [];
  const allGroups = () => (view ? view.players.flatMap((player) =>
    (player.groups || []).map((group) => ({ ...group, owner: player.player_id }))) : []);
  const groupById = (id) => allGroups().find((group) => group.id === id) || null;

  function resetSelection() {
    sel.rack = [];
    sel.pool = [];
    sel.hidden = 0;
    mode = null;
    swapSource = null;
    pending = null;
  }

  function pruneSelection() {
    if (!view || !myTurn()) {
      resetSelection();
      return;
    }
    const rackIds = new Set(rackTiles().map((tile) => tile.id));
    sel.rack = sel.rack.filter((id) => rackIds.has(id));
    const poolIds = new Set((view.pool.face_up || []).map((tile) => tile.id));
    sel.pool = sel.pool.filter((id) => poolIds.has(id));
    sel.hidden = Math.max(0, Math.min(sel.hidden, (view.pool.hidden || []).length, Math.max(0, (view.draw_need || 0) - sel.pool.length)));
    if (mode === "rainbow" && !legal("rainbow")) mode = null;
    if (mode === "two_for_one" && !legal("two_for_one")) mode = null;
    if (mode === "extend" && !extendTargets().length) mode = null;
    if (mode === "grab" && !grabTargets().length) mode = null;
    if (mode === "swap" && !swapPairs().length) mode = null;
    if (mode === "swap" && swapSource != null && !groupById(swapSource)) swapSource = null;
    if (pending && (pending.type === "extend" || pending.type === "grab_clover")
        && (!groupById(pending.group) || !tileById(pending.tile))) pending = null;
    if (pending && pending.type === "swap" && (!groupById(pending.group) || !groupById(pending.other))) pending = null;
  }

  /* ------------------------------------------------------------------ *
   * Selection helpers
   * ------------------------------------------------------------------ */
  function createCheck() {
    const tiles = sel.rack.map(tileById).filter(Boolean);
    if (tiles.length < 2 || tiles.length !== sel.rack.length) return null;
    const animals = tiles.filter((tile) => tile.species !== CLOVER);
    if (!animals.length) return null;
    const species = animals[0].species;
    if (animals.some((tile) => tile.species !== species)) return null;
    if (ownGroups().some((group) => group.species === species)) return null;
    return { species, tiles };
  }

  function extendTargets() {
    if (sel.rack.length !== 1) return [];
    const tile = tileById(sel.rack[0]);
    if (!tile) return [];
    return ownGroups().filter((group) => tile.species === CLOVER || group.species === tile.species);
  }

  function grabTargets() {
    if (sel.rack.length !== 1) return [];
    const tile = tileById(sel.rack[0]);
    if (!tile || tile.species === CLOVER) return [];
    return allGroups().filter((group) => group.species === tile.species && group.clovers > 0);
  }

  function swapPairs() {
    const theirs = allGroups().filter((group) => group.owner !== view.you);
    return ownGroups().flatMap((own) => theirs
      .filter((other) => other.size === own.size)
      .map((other) => ({ own, other })));
  }

  function randomHidden() {
    const hidden = (view.pool.hidden || []).filter((id) => !sel.pool.includes(id));
    if (!hidden.length) return null;
    return hidden[Math.floor(Math.random() * hidden.length)];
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
    const text = node && node.dataset ? node.dataset.dsTip : "";
    const tip = byId("Tooltip");
    if (!text || !tip || !panel) {
      hideTip();
      return;
    }
    tip.textContent = text;
    tip.classList.remove("hidden");
    tip.style.left = "0px";
    tip.style.top = "0px";
    const rect = node.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    let left = rect.left - box.left + rect.width / 2 - size.width / 2;
    left = Math.max(4, Math.min(left, box.width - size.width - 4));
    let top = rect.top - box.top - size.height - 6;
    if (top < 0) top = rect.bottom - box.top + 6;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
    clearTimeout(tipTimer);
    if (sticky) tipTimer = setTimeout(hideTip, 3000);
  }

  /* ------------------------------------------------------------------ *
   * Log text
   * ------------------------------------------------------------------ */
  function describe(entry) {
    const en = lang() === "en";
    const who = nameOf(entry.pid);
    const sp = (key) => speciesLabel(key);
    const tileName = (tile) => (tile ? sp(tile.species) : say("暗牌", "a face-down tile"));
    const list = (items) => items.join(en ? ", " : "、");
    switch (entry.kind) {
      case "turn_start": {
        let text = en ? who + " starts a turn" : who + " 开始回合";
        if (entry.flipped) text += en ? ", turned over " + sp(entry.flipped.species) : "，翻开了 " + sp(entry.flipped.species);
        return text + (en ? "." : "。");
      }
      case "draw": {
        const parts = [];
        if (entry.face_up && entry.face_up.length) {
          parts.push((en ? "face up: " : "明牌 ") + list(entry.face_up.map((tile) => sp(tile.species))));
        }
        if (entry.hidden) parts.push(en ? entry.hidden + " face down" : entry.hidden + " 块暗牌");
        return en
          ? who + " took " + entry.count + " tile(s)" + (parts.length ? " (" + parts.join(", ") + ")" : "") + "."
          : who + " 拿了 " + entry.count + " 块板块" + (parts.length ? "（" + parts.join("，") + "）" : "") + "。";
      }
      case "rainbow":
        return en
          ? who + " called Rainbow, showed " + entry.rack.length + " tiles, and took 1 more."
          : who + " 喊了彩虹，亮出 " + entry.rack.length + " 块牌，又多拿 1 块。";
      case "create_group":
        return en
          ? who + " started a " + sp(entry.species) + " family of " + entry.size + "."
          : who + " 摆出了 " + entry.size + " 块的" + sp(entry.species) + "家族。";
      case "extend":
        return en
          ? who + " added " + sp(entry.tile.species) + " to a family (now " + entry.size + ")."
          : who + " 往家族里加了 " + sp(entry.tile.species) + "（现在 " + entry.size + " 块）。";
      case "swap":
        return en
          ? who + " swapped a " + sp(entry.species) + " family of " + entry.size + " for " + nameOf(entry.other_pid) + "'s " + sp(entry.other_species) + " family."
          : who + " 用 " + entry.size + " 块的" + sp(entry.species) + "家族换了 " + nameOf(entry.other_pid) + " 的" + sp(entry.other_species) + "家族。";
      case "grab_clover":
        return en
          ? who + " grabbed a clover from " + (entry.owner === entry.pid ? "their own" : nameOf(entry.owner) + "'s") + " " + sp(entry.species) + " family."
          : who + " 从" + (entry.owner === entry.pid ? "自己的" : nameOf(entry.owner) + " 的") + sp(entry.species) + "家族抓走了四叶草。";
      case "two_for_one":
        return en
          ? who + " put 2 tiles in the centre and took 1 back."
          : who + " 把 2 块牌放回中央，换回 1 块。";
      case "seven":
        return en
          ? who + " reached 7 tiles and took a 7 token."
          : who + " 的种群达到 7 块，拿了 1 个 7 标记。";
      case "double_seven":
        return en ? who + " took the 77 token." : who + " 拿到了 77 标记。";
      case "end_triggered":
        return entry.reason === "double_seven"
          ? (en ? who + " triggered the end with the 77 token. Final round." : who + " 拿到 77 标记，游戏进入最后一轮。")
          : (en ? who + " took the last centre tile. Final round." : who + " 拿走中央最后一块板块，游戏进入最后一轮。");
      case "pass":
        return en ? who + " passed." : who + " 选择了 Pass。";
      case "discard":
        return en ? who + " removed " + tileName(entry.tile) + " from the game." : who + " 把 " + tileName(entry.tile) + " 移出了游戏。";
      case "empty_rack":
        return en ? who + " emptied the rack and may take 3 tiles next turn." : who + " 清空了牌架，下回合可以拿 3 块。";
      case "game_over":
        return en ? "Game over." : "游戏结束。";
      default:
        return entry.kind;
    }
  }

  const involvesMe = (entry) => Boolean(view && (entry.pid === view.you || entry.other_pid === view.you || entry.owner === view.you));

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */
  function seatMark(index) {
    const seat = SEATS[index % SEATS.length];
    const node = el("span", "ds-seat", seat.shape);
    node.style.color = seat.color;
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  function tileButton(species, className) {
    const node = el("button", "ds-tile ds-sp-" + species + (className ? " " + className : ""), speciesEmoji(species));
    node.type = "button";
    return node;
  }

  function renderStatus() {
    const status = byId("Status");
    const poolCount = byId("PoolCount");
    const tokens = byId("Tokens");
    const round = byId("RoundInfo");
    if (!view) {
      status.textContent = "Waiting to start";
      poolCount.textContent = "Centre —";
      tokens.textContent = "7 tokens —";
      round.textContent = "";
      return;
    }
    let text = view.game_over ? "Game over"
      : myTurn() ? "Your turn"
      : "Waiting for " + nameOf(view.current_turn);
    if (view.end_trigger && !view.game_over) {
      text += " · " + say("最后一轮，剩 " + view.final_turns.length + " 个回合", "final round, " + view.final_turns.length + " turn(s) left");
    }
    status.textContent = text;
    poolCount.textContent = say("中央 " + view.pool.count + " 块", "Centre " + view.pool.count);
    tokens.textContent = say("7 标记剩 " + view.sevens_left + " 个", "7 tokens left: " + view.sevens_left);
    poolCount.dataset.dsTip = say("拿走中央最后一块板块会触发游戏结束。", "Taking the last centre tile triggers the end of the game.");
    tokens.dataset.dsTip = say("7 标记值 1 分，77 标记值 2 分。", "A 7 token is worth 1 point and the 77 token is worth 2.");
    round.textContent = say("第 " + view.turn + " 回合", "Turn " + view.turn);
  }

  function renderPool() {
    const box = byId("Pool");
    const info = byId("DrawInfo");
    box.replaceChildren();
    if (!view) {
      info.textContent = "";
      return;
    }
    const pool = view.pool;
    const picking = myTurn() && (legal("draw") || mode === "rainbow" || mode === "two_for_one");
    pool.face_up.forEach((tile) => {
      const node = tileButton(tile.species);
      node.dataset.dsPool = String(tile.id);
      node.dataset.doubleSevenExplain = "tile_" + tile.species;
      node.dataset.dsTip = say("明牌：", "Face up: ") + speciesLabel(tile.species);
      if (sel.pool.includes(tile.id)) node.classList.add("is-selected");
      if (!picking) node.classList.add("is-static");
      box.append(node);
    });
    if (pool.hidden.length) {
      const stack = el("button", "ds-tile ds-back ds-stack");
      stack.type = "button";
      stack.dataset.dsHidden = "1";
      stack.dataset.doubleSevenExplain = "hidden_stack";
      stack.dataset.dsTip = say("暗牌 ×" + pool.hidden.length + "。拿牌时点它可以盲拿。",
        "Face down ×" + pool.hidden.length + ". Tap to take a blind tile.");
      stack.append(el("span", "ds-stack-count", "×" + pool.hidden.length));
      if (sel.hidden > 0) {
        stack.classList.add("is-selected");
        stack.append(el("span", "ds-stack-pick", "+" + sel.hidden));
      }
      if (!picking) stack.classList.add("is-static");
      box.append(stack);
    }
    if (!pool.count) box.append(el("p", "ds-empty", say("中央已经空了。", "The centre is empty.")));
    if (legal("draw") && myTurn()) {
      info.textContent = say("还需拿 " + view.draw_need + " 块，已选 " + (sel.pool.length + sel.hidden),
        "Take " + view.draw_need + " · picked " + (sel.pool.length + sel.hidden));
    } else {
      info.textContent = pool.count
        ? say("明牌 " + pool.face_up.length + " · 暗牌 " + pool.hidden.length,
          pool.face_up.length + " face up · " + pool.hidden.length + " face down")
        : "";
    }
  }

  function groupNode(group, targets, sourceId) {
    const node = el("button", "ds-group");
    node.type = "button";
    node.dataset.dsGroup = String(group.id);
    node.dataset.doubleSevenExplain = group.seven ? "group_seven" : "group_" + group.species;
    node.append(el("span", "ds-mini ds-sp-" + group.species, speciesEmoji(group.species)));
    node.append(el("span", "ds-group-count", "×" + group.size));
    if (group.clovers) node.append(el("span", "ds-group-clover", "☘️" + group.clovers));
    if (group.seven) node.append(el("span", "ds-group-seven", "7"));
    node.dataset.dsTip = speciesLabel(group.species) + " ×" + group.size
      + (group.clovers ? " · " + say("四叶草 ", "clover ") + group.clovers : "")
      + (group.seven ? " · 7" : "");
    if (targets.has(group.id)) node.classList.add("is-target");
    if (sourceId === group.id) node.classList.add("is-source");
    if (pending && (pending.focus === group.id || pending.group === group.id)) node.classList.add("is-pending");
    return node;
  }

  function maskNode() {
    const mask = el("div", "ds-mask");
    mask.append(el("span", "ds-mask-text", pendingLabel()));
    const yes = el("button", "ds-mask-btn ds-mask-yes", "Confirm");
    yes.type = "button";
    yes.dataset.dsMask = "confirm";
    yes.dataset.doubleSevenExplain = "confirm";
    const no = el("button", "ds-mask-btn ds-mask-no", "Cancel");
    no.type = "button";
    no.dataset.dsMask = "cancel";
    no.dataset.doubleSevenExplain = "cancel";
    mask.append(yes, no);
    return mask;
  }

  function pendingLabel() {
    if (!pending) return "";
    if (pending.type === "extend") {
      const group = groupById(pending.group);
      const tile = tileById(pending.tile);
      if (!group || !tile) return "";
      return say("把 " + speciesLabel(tile.species) + " 加入" + speciesLabel(group.species) + "家族（" + group.size + " → " + (group.size + 1) + "）？",
        "Add " + speciesLabel(tile.species) + " to the " + speciesLabel(group.species) + " family (" + group.size + " → " + (group.size + 1) + ")?");
    }
    if (pending.type === "grab_clover") {
      const group = groupById(pending.group);
      const tile = tileById(pending.tile);
      if (!group || !tile) return "";
      return say("用 " + speciesLabel(tile.species) + " 换走" + (group.owner === view.you ? "自己" : nameOf(group.owner) + " 的")
        + speciesLabel(group.species) + "家族里的四叶草？",
        "Swap " + speciesLabel(tile.species) + " for the clover in " + (group.owner === view.you ? "your own " : nameOf(group.owner) + "'s ")
        + speciesLabel(group.species) + " family?");
    }
    if (pending.type === "swap") {
      const own = groupById(pending.group);
      const other = groupById(pending.other);
      if (!own || !other) return "";
      return say("用你的" + speciesLabel(own.species) + " ×" + own.size + " 换 " + nameOf(other.owner) + " 的" + speciesLabel(other.species) + " ×" + other.size + "？",
        "Trade your " + speciesLabel(own.species) + " ×" + own.size + " for " + nameOf(other.owner) + "'s " + speciesLabel(other.species) + " ×" + other.size + "?");
    }
    return "";
  }

  function renderPlayers() {
    const box = byId("Players");
    box.replaceChildren();
    if (!view) return;
    const targets = new Set();
    if (myTurn() && mode === "extend") extendTargets().forEach((group) => targets.add(group.id));
    if (myTurn() && mode === "grab") grabTargets().forEach((group) => targets.add(group.id));
    let sourceId = null;
    if (myTurn() && mode === "swap") {
      if (swapSource == null) {
        swapPairs().forEach((pair) => targets.add(pair.own.id));
      } else {
        sourceId = swapSource;
        const own = groupById(swapSource);
        allGroups().filter((group) => group.owner !== view.you && own && group.size === own.size)
          .forEach((group) => targets.add(group.id));
      }
    }
    view.players.forEach((player) => {
      const card = el("div", "ds-player");
      card.dataset.dsPlayer = player.player_id;
      card.dataset.doubleSevenExplain = "player";
      if (player.player_id === view.current_turn && !view.game_over) card.classList.add("is-current");
      if (player.player_id === view.you) card.classList.add("is-you");
      if (player.is_winner) card.classList.add("is-winner");

      const head = el("div", "ds-player-head");
      head.append(seatMark(seatOf(player.player_id)));
      head.append(el("span", "ds-player-name", player.name + (player.player_id === view.you ? " (you)" : "")));
      const badges = el("span", "ds-badges");
      badges.append(el("span", "ds-badge ds-score", player.score + " pts"));
      if (player.sevens) badges.append(el("span", "ds-badge ds-seven", "7×" + player.sevens));
      if (player.double_seven) badges.append(el("span", "ds-badge ds-double", "77"));
      badges.append(el("span", "ds-badge ds-rackcount", say("牌架 " + player.rack_count, "rack " + player.rack_count)));
      head.append(badges);
      card.append(head);

      const groups = el("div", "ds-groups");
      if (!player.groups.length) groups.append(el("span", "ds-empty", say("还没有种群", "No families yet")));
      player.groups.forEach((group) => groups.append(groupNode(group, targets, sourceId)));
      card.append(groups);

      if (player.player_id !== view.you) {
        const rack = el("div", "ds-rack-mini");
        const known = player.rack_known || [];
        const hiddenCount = Math.max(0, player.rack_count - known.length);
        known.forEach((tile) => {
          const mini = el("span", "ds-mini ds-sp-" + tile.species, speciesEmoji(tile.species));
          mini.dataset.doubleSevenExplain = "tile_" + tile.species;
          mini.dataset.dsTip = say("公开过的牌：", "Revealed tile: ") + speciesLabel(tile.species);
          rack.append(mini);
        });
        for (let index = 0; index < Math.min(hiddenCount, 8); index += 1) {
          const back = el("span", "ds-mini ds-back");
          back.dataset.doubleSevenExplain = "back_tile";
          back.dataset.dsTip = say("对手牌架上的板块，只看得到张数。", "A tile on a rival rack. Only the count is visible.");
          rack.append(back);
        }
        if (hiddenCount > 8) rack.append(el("span", "ds-mini-more", "+" + (hiddenCount - 8)));
        card.append(rack);
      }

      if (pending && pending.maskOwner === player.player_id) card.append(maskNode());
      box.append(card);
    });
  }

  function renderRack() {
    const section = byId("HandSection");
    const box = byId("Rack");
    const title = byId("RackTitle");
    const info = byId("RackInfo");
    const prompt = byId("Prompt");
    box.replaceChildren();
    const mine = me();
    section.classList.toggle("hidden", !mine || !view);
    if (!view || !mine) {
      prompt.textContent = view ? say("你在观战。", "You are spectating.") : "Waiting for the first deal.";
      info.textContent = "";
      return;
    }
    const tiles = rackTiles();
    title.textContent = say("你的牌架", "Your rack") + " · " + tiles.length;
    info.textContent = say(view.rack_species + " 种动物" + (view.rack_species >= 5 ? "（可喊彩虹）" : "，彩虹需要 5 种"),
      view.rack_species + " animal kind(s)" + (view.rack_species >= 5 ? " (Rainbow ready)" : ", Rainbow needs 5"));
    const selectable = myTurn() && (view.phase === "actions" || view.phase === "discard");
    tiles.forEach((tile) => {
      const node = tileButton(tile.species);
      node.dataset.dsRack = String(tile.id);
      node.dataset.doubleSevenExplain = "tile_" + tile.species;
      node.dataset.dsTip = speciesLabel(tile.species);
      if (sel.rack.includes(tile.id)) node.classList.add("is-selected");
      if (!selectable) node.classList.add("is-static");
      box.append(node);
    });
    if (!tiles.length) box.append(el("p", "ds-empty", say("牌架是空的，下回合可以拿 3 块。", "Your rack is empty, so you may take 3 tiles next turn.")));
    prompt.textContent = promptText();
  }

  function promptText() {
    if (!view) return "Waiting for the first deal.";
    if (view.game_over) return say("这一局已经结束，请看计分面板。", "The game is over. See the scoring panel.");
    if (!myTurn()) return say("等待 " + nameOf(view.current_turn) + " 行动。", "Waiting for " + nameOf(view.current_turn) + ".");
    if (legal("draw")) {
      return say("从桌中央选 " + view.draw_need + " 块板块。点明牌逐块选，点暗牌堆补满剩余数量。",
        "Pick " + view.draw_need + " tiles from the centre. Tap face-up tiles one by one, or tap the face-down stack to fill the rest.");
    }
    if (legal("discard")) {
      return say("牌架上有 6 块或更多。先点 1 块牌，再按 Remove 把它移出游戏。",
        "Your rack has 6 or more tiles. Tap 1 tile, then press Remove to take it out of the game.");
    }
    if (mode === "rainbow") return say("彩虹：点中央的 1 块板块（明牌或暗牌）拿走。", "Rainbow: tap 1 tile in the centre to take it.");
    if (mode === "two_for_one") return say("二换一：点中央的 1 块板块换回来。", "Two for one: tap 1 tile in the centre to take back.");
    if (mode === "extend") return say("点一个高亮的自己的种群，把选中的牌加进去。", "Tap one of your highlighted families to add the selected tile.");
    if (mode === "grab") return say("点一个高亮的种群，用选中的动物换走里面的四叶草。", "Tap a highlighted family to swap your animal for its clover.");
    if (mode === "swap") {
      return swapSource == null
        ? say("先点一个自己的种群，作为要换出去的那一组。", "First tap one of your own families to trade away.")
        : say("再点一个高亮的对方种群，两边张数必须相同。", "Now tap a highlighted rival family of the same size.");
    }
    if (pending) return pendingLabel();
    return say("点牌架上的牌进行选择，然后选一个行动。做完想做的事后按 Pass。",
      "Tap tiles on your rack to select them, then choose an action. Press Pass when you are done.");
  }

  function actionButton(key, label, enabled, explainKey) {
    const node = el("button", "ds-action" + (key === "pass" || key === "play_again" ? " ds-action-primary" : ""), label);
    node.type = "button";
    node.dataset.dsAction = key;
    node.dataset.doubleSevenExplain = explainKey;
    node.disabled = !enabled || sending;
    return node;
  }

  function renderActions() {
    const box = byId("Actions");
    box.replaceChildren();
    if (!view || !me()) return;
    // Confirm / Play Again live in the final scoring panel, not here.
    if (view.game_over) return;
    if (!myTurn()) return;
    if (legal("draw")) {
      const picked = sel.pool.length + sel.hidden;
      box.append(actionButton("draw", "Take tiles (" + picked + "/" + view.draw_need + ")", picked === view.draw_need, "draw"));
      if (legal("rainbow")) box.append(actionButton("rainbow", "🌈 Rainbow", mode !== "rainbow", "rainbow"));
      return;
    }
    if (legal("discard")) {
      box.append(actionButton("discard", "Remove selected", sel.rack.length === 1, "discard"));
      return;
    }
    if (legal("rainbow")) box.append(actionButton("rainbow", "🌈 Rainbow", mode !== "rainbow", "rainbow"));
    const check = createCheck();
    box.append(actionButton("create", "New family", Boolean(check), "create"));
    box.append(actionButton("extend", "Add to family", extendTargets().length > 0, "extend"));
    box.append(actionButton("grab", "Grab clover ☘️", grabTargets().length > 0, "grab"));
    box.append(actionButton("swap", "Swap family", swapPairs().length > 0, "swap"));
    box.append(actionButton("two_for_one", "Two for one", legal("two_for_one") && sel.rack.length === 2, "two_for_one"));
    box.append(actionButton("pass", "Pass", legal("pass"), "pass"));
  }

  function finalLine(label, points) {
    const item = el("li");
    item.append(el("span", "ds-final-label", label));
    item.append(el("span", "ds-final-points", "+" + points));
    return item;
  }

  function renderFinal() {
    const box = byId("Final");
    const result = view && view.result;
    box.classList.toggle("hidden", !result);
    box.replaceChildren();
    if (!result) return;
    const head = el("div", "ds-final-head");
    head.append(el("h3", "", say("终局计分", "Final scoring")));
    const reason = result.reason === "double_seven"
      ? say(nameOf(result.by) + " 拿到了 77 标记，游戏结束。", nameOf(result.by) + " took the 77 token and ended the game.")
      : say(nameOf(result.by) + " 拿走了中央最后一块板块。", nameOf(result.by) + " took the last tile from the centre.");
    head.append(el("p", "ds-final-reason", reason));
    box.append(head);

    const rows = el("div", "ds-final-rows");
    result.rows.slice().sort((a, b) => b.total - a.total).forEach((row) => {
      const card = el("div", "ds-final-row" + (row.is_winner ? " is-winner" : ""));
      card.dataset.doubleSevenExplain = "final_row";
      const top = el("div", "ds-final-top");
      top.append(seatMark(seatOf(row.player_id)));
      top.append(el("span", "ds-final-name", row.name + (row.player_id === view.you ? " (you)" : "") + (row.is_winner ? " 🏆" : "")));
      top.append(el("span", "ds-final-total", row.total + (lang() === "en" ? " pts" : " 分")));
      card.append(top);
      const lines = el("ul", "ds-final-lines");
      const families = row.groups.map((group) => speciesEmoji(group.species) + "×" + group.size).join("  ") || say("无", "none");
      lines.append(finalLine(say("家族：", "Families: ") + families, row.table_points));
      lines.append(finalLine(say("7 标记 ×", "7 tokens ×") + row.sevens, row.sevens));
      lines.append(finalLine(say("77 标记", "77 token"), row.double_seven ? 2 : 0));
      lines.append(finalLine(say("牌架上 ", "Rack ") + row.rack_count, 0));
      card.append(lines);
      rows.append(card);
    });
    box.append(rows);

    const humans = view.players.filter((player) => !player.is_bot);
    const confirmed = humans.filter((player) => view.ready.includes(player.player_id)).length;
    const footer = el("div", "ds-final-actions");
    footer.append(el("span", "ds-final-ready", humans.length
      ? confirmed + " / " + humans.length + say(" 已确认", " confirmed")
      : say("没有真人玩家", "No human players")));
    const confirm = actionButton("confirm_end", view.ready.includes(view.you) ? "Confirmed ✓" : "Confirm", legal("confirm_end"), "confirm_end");
    const again = actionButton("play_again", "Play Again", legal("play_again"), "play_again");
    footer.append(confirm, again);
    box.append(footer);
  }

  function renderLog() {
    const list = byId("Log");
    const count = byId("LogCount");
    const announce = byId("Announce");
    list.replaceChildren();
    syncLogDetails();
    if (!view) {
      count.textContent = "";
      announce.classList.add("hidden");
      return;
    }
    const entries = view.log || [];
    count.textContent = entries.length ? "(" + entries.length + ")" : "";
    entries.slice(-40).reverse().forEach((entry) => {
      const item = el("li", "ds-log-item" + (involvesMe(entry) ? " is-mine" : ""), describe(entry));
      list.append(item);
    });
    const latest = entries[entries.length - 1];
    announce.classList.toggle("hidden", !latest);
    if (latest) {
      announce.textContent = describe(latest);
      announce.classList.toggle("is-mine", involvesMe(latest));
    }
  }

  function render() {
    if (!panel) return;
    panel.classList.toggle("is-your-turn", myTurn());
    panel.classList.toggle("is-ended", Boolean(view && view.game_over));
    renderStatus();
    renderPool();
    renderPlayers();
    renderRack();
    renderActions();
    renderFinal();
    renderLog();
    const controls = document.getElementById("roomControlsPanel");
    if (controls) controls.classList.toggle("double-seven-turn", myTurn() && connected());
    if (explainWidget) explainWidget.refresh();
  }

  /* ------------------------------------------------------------------ *
   * Actions
   * ------------------------------------------------------------------ */
  function send(action) {
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      sending = false;
      render();
    }, 2500);
    mode = null;
    swapSource = null;
    pending = null;
    hideTip();
    render();
    if (typeof sendAction === "function") sendAction(action);
  }

  function setMode(next) {
    mode = mode === next ? null : next;
    swapSource = null;
    pending = null;
    hideTip();
    render();
  }

  function toggleRack(id, node) {
    if (!myTurn() || sending || (view.phase !== "actions" && view.phase !== "discard")) {
      showTip(node, true);
      return;
    }
    mode = null;
    swapSource = null;
    pending = null;
    const index = sel.rack.indexOf(id);
    if (index >= 0) sel.rack.splice(index, 1);
    else if (view.phase === "discard") sel.rack = [id];
    else sel.rack.push(id);
    hideTip();
    render();
  }

  function togglePool(id, node) {
    if (!myTurn() || sending) {
      showTip(node, true);
      return;
    }
    if (mode === "rainbow") {
      send({ type: "rainbow", tile: id });
      return;
    }
    if (mode === "two_for_one") {
      send({ type: "two_for_one", tiles: sel.rack.slice(), take: id });
      return;
    }
    if (legal("draw")) {
      const need = view.draw_need;
      const index = sel.pool.indexOf(id);
      if (index >= 0) sel.pool.splice(index, 1);
      else if (sel.pool.length < need) sel.pool.push(id);
      sel.hidden = Math.max(0, Math.min(sel.hidden, need - sel.pool.length));
      hideTip();
      render();
      return;
    }
    showTip(node, true);
  }

  function clickHidden(node) {
    if (!myTurn() || sending) {
      showTip(node, true);
      return;
    }
    if (mode === "rainbow") {
      const id = randomHidden();
      if (id != null) send({ type: "rainbow", tile: id });
      return;
    }
    if (mode === "two_for_one") {
      const id = randomHidden();
      if (id != null) send({ type: "two_for_one", tiles: sel.rack.slice(), take: id });
      return;
    }
    if (legal("draw")) {
      const need = view.draw_need;
      const rest = Math.max(0, need - sel.pool.length);
      sel.hidden = sel.hidden > 0 ? 0 : Math.min(rest, view.pool.hidden.length);
      hideTip();
      render();
      return;
    }
    showTip(node, true);
  }

  function clickGroup(id, node) {
    const group = groupById(id);
    if (!myTurn() || sending || !group) {
      showTip(node, true);
      return;
    }
    if (mode === "extend" && extendTargets().some((item) => item.id === id)) {
      pending = { type: "extend", group: id, tile: sel.rack[0], focus: id, maskOwner: group.owner };
    } else if (mode === "grab" && grabTargets().some((item) => item.id === id)) {
      pending = { type: "grab_clover", group: id, tile: sel.rack[0], focus: id, maskOwner: group.owner };
    } else if (mode === "swap") {
      if (group.owner === view.you) {
        swapSource = id;
        pending = null;
      } else if (swapSource != null) {
        const own = groupById(swapSource);
        if (own && own.size === group.size) {
          pending = { type: "swap", group: swapSource, other: id, focus: id, maskOwner: group.owner };
        }
      }
    } else {
      showTip(node, true);
      return;
    }
    hideTip();
    render();
  }

  function confirmPending() {
    if (!pending || sending) return;
    const action = { type: pending.type };
    if (pending.type === "extend" || pending.type === "grab_clover") {
      action.group = pending.group;
      action.tile = pending.tile;
    } else if (pending.type === "swap") {
      action.group = pending.group;
      action.other = pending.other;
    }
    send(action);
  }

  function handleAction(key) {
    if (sending || !view) return;
    if (key === "draw") {
      const need = view.draw_need;
      const ids = sel.pool.slice();
      const hidden = (view.pool.hidden || []).filter((id) => !ids.includes(id));
      for (let index = 0; index < sel.hidden && ids.length < need; index += 1) ids.push(hidden[index]);
      if (ids.length === need) send({ type: "draw", tiles: ids });
      return;
    }
    if (key === "rainbow") {
      if (legal("rainbow")) setMode("rainbow");
      return;
    }
    if (key === "create") {
      if (createCheck()) send({ type: "create_group", tiles: sel.rack.slice() });
      return;
    }
    if (key === "extend") {
      if (extendTargets().length) setMode("extend");
      return;
    }
    if (key === "grab") {
      if (grabTargets().length) setMode("grab");
      return;
    }
    if (key === "swap") {
      if (swapPairs().length) setMode("swap");
      return;
    }
    if (key === "two_for_one") {
      if (legal("two_for_one") && sel.rack.length === 2) setMode("two_for_one");
      return;
    }
    if (key === "pass") {
      if (legal("pass")) send({ type: "pass" });
      return;
    }
    if (key === "discard") {
      if (legal("discard") && sel.rack.length === 1) send({ type: "discard", tile: sel.rack[0] });
      return;
    }
    if (key === "confirm_end") {
      if (legal("confirm_end")) send({ type: "confirm_end" });
      return;
    }
    if (key === "play_again") {
      if (legal("play_again")) send({ type: "play_again" });
    }
  }

  /* ------------------------------------------------------------------ *
   * Help, Explain, Hint
   * ------------------------------------------------------------------ */
  function hintMarkup(language) {
    if (typeof window.getDoubleSevenHints !== "function") return "";
    const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (character) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
    ));
    const model = window.getDoubleSevenHints(view, language);
    const items = model.items.map((item) =>
      '<li class="ds-hint-item"><span class="ds-hint-priority">' + esc(item.priority) + "</span>"
      + '<div class="ds-hint-content"><h3>' + esc(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
      + "</div></li>").join("");
    return '<p class="ds-hint-summary">' + esc(model.summary) + "</p>"
      + '<ol class="ds-hint-list">' + items + "</ol>"
      + model.notes.map((note) => '<p class="ds-hint-note">' + esc(note) + "</p>").join("");
  }

  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(DOUBLE_SEVEN_HELP);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-double-seven-explain",
      explanations: DOUBLE_SEVEN_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#doubleSevenHelpBtn", "#doubleSevenExplainBtn", "#doubleSevenHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "ds-hint-dialog",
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
  function clearState() {
    view = null;
    sending = false;
    clearTimeout(sendTimer);
    resetSelection();
    if (explainWidget) explainWidget.exit();
    if (hintWidget) hintWidget.close();
    hideTip();
    ["Pool", "Players", "Rack", "Actions", "Log", "Final"].forEach((suffix) => {
      const node = byId(suffix);
      if (node) node.replaceChildren();
    });
    byId("Final").classList.add("hidden");
    byId("Announce").classList.add("hidden");
    byId("HandSection").classList.remove("hidden");
    byId("Prompt").textContent = "Waiting for the first deal.";
    byId("RackTitle").textContent = say("你的牌架", "Your rack");
    byId("RackInfo").textContent = "";
    byId("DrawInfo").textContent = "";
    byId("LogCount").textContent = "";
    panel.classList.remove("is-your-turn", "is-ended");
    const controls = document.getElementById("roomControlsPanel");
    if (controls) controls.classList.remove("double-seven-turn");
    renderStatus();
  }

  const logDetails = byId("LogDetails");
  if (logDetails) {
    logDetails.addEventListener("click", (event) => {
      if (event.target.closest("summary")) logUserToggled = true;
    });
  }
  panel.addEventListener("click", (event) => {
    const maskButton = event.target.closest("[data-ds-mask]");
    if (maskButton) {
      if (maskButton.dataset.dsMask === "confirm") confirmPending();
      else {
        pending = null;
        render();
      }
      return;
    }
    const actionButtonNode = event.target.closest("[data-ds-action]");
    if (actionButtonNode) {
      handleAction(actionButtonNode.dataset.dsAction);
      return;
    }
    const rackNode = event.target.closest("[data-ds-rack]");
    if (rackNode) {
      toggleRack(Number(rackNode.dataset.dsRack), rackNode);
      return;
    }
    const poolNode = event.target.closest("[data-ds-pool]");
    if (poolNode) {
      togglePool(Number(poolNode.dataset.dsPool), poolNode);
      return;
    }
    const hiddenNode = event.target.closest("[data-ds-hidden]");
    if (hiddenNode) {
      clickHidden(hiddenNode);
      return;
    }
    const groupButton = event.target.closest("[data-ds-group]");
    if (groupButton) {
      clickGroup(Number(groupButton.dataset.dsGroup), groupButton);
      return;
    }
    const tipNode = event.target.closest("[data-ds-tip]");
    if (tipNode) {
      showTip(tipNode, true);
      return;
    }
    hideTip();
  });
  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showTip(event.target.closest("[data-ds-tip]"), false);
  });
  panel.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });
  panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-ds-tip]"), false));
  panel.addEventListener("focusout", hideTip);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !panel || panel.classList.contains("hidden")) return;
    if (explainWidget) explainWidget.exit();
    hideTip();
    if (pending || mode) {
      pending = null;
      mode = null;
      swapSource = null;
      render();
    }
  }, true);
  document.addEventListener("obg:help-lang", () => {
    if (view) render();
  });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", () => {
    hideTip();
    syncLogDetails();
  });
  window.addEventListener("blur", hideTip);

  window.renderDoubleSevenGameState = (data) => {
    if (!data || !data.view || data.view.game_id !== GAME_ID) return;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) return;
    if (data.room_id && typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id !== data.room_id) return;
    const previousTurn = view ? view.turn : null;
    view = data.view;
    sending = false;
    clearTimeout(sendTimer);
    pruneSelection();
    if (previousTurn !== view.turn) hideTip();
    render();
    if (hintWidget) hintWidget.refresh();
  };
  window.clearDoubleSevenState = clearState;
  window.showDoubleSevenHeaderActions = (visible) => {
    if (header) header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };

  function sync() {
    if (typeof socket !== "undefined") {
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
      window.renderDoubleSevenGameState(lastGameStatePayload);
    }
  }

  initHelpExplainHint();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
