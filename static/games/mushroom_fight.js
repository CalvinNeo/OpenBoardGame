// 菇菌奋战 / Mushroom Fight — browser client.
// Help, Explain and Hint follow designs/task40.md through the shared widgets.
// Rules source, inferences and UI notes: designs/task258.md
(function () {
  "use strict";

  const GAME_ID = "mushroom_fight";
  const EXPLAIN_ATTR = "data-mfight-explain";
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

  const panel = document.getElementById("mushroomFightPanel");
  const headerActions = document.getElementById("mushroomFightHeaderActions");
  const helpButton = document.getElementById("mushroomFightHelpBtn");
  const explainButton = document.getElementById("mushroomFightExplainBtn");
  const hintButton = document.getElementById("mushroomFightHintBtn");

  let view = null;
  let setupPick = { personal: null, pool: null };
  let tokenChoice = "normal";
  let pendingSlot = null;
  let focusedMaskSlot = null;
  let inFlight = false;
  let inFlightTimer = null;
  let lastSignature = "";
  let lastActionKey = "";
  let flashSlot = null;
  let flashTimer = null;
  let tipNode = null;
  let tipTimer = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;

  const MFIGHT_HELP_CONFIG = {
    gameId: "mushroom_fight",
    title: { zh: "菇菌奋战", en: "Mushroom Fight" },
    basic: {
      win: {
        zh: "四轮打完总分最高的人获胜。每一轮亮出五张牌比牌型，第一名和第二名按牌型表拿分。",
        en: "After four rounds the highest total wins. Every round you show five cards, and first and second place score the points listed in the hand table."
      },
      turn: {
        zh: "先从八张牌里留一张个人牌、放一张进公共区，其余六张从小到大暗摆在面前。之后轮到你时放一个蘑菇标记(🍄)到别人的牌上，一共放四次。",
        en: "First keep one personal card and send one card to the public pool, then lay the other six face down in ascending order. On your turn place one mushroom token (🍄) on somebody else's card, four times in total."
      },
      key: {
        zh: "别人面前的牌是按数字从小到大摆的，所以位置和已经翻开的牌会告诉你它大概是多少。挑最可能帮你凑成大牌型的牌下手。",
        en: "Cards in front of each player run from small to large, so position and flipped neighbours tell you roughly what a face-down card is. Take the cards most likely to build a strong hand."
      }
    },
    sections: [
      {
        id: "setup",
        label: { zh: "布阵", en: "Setup" },
        html: {
          zh: "<p>牌组一共 32 张，四种颜色各 1 到 8，每张牌只出现一次。颜色只决定牌背的样子，不影响牌型大小。</p>"
            + "<p>每轮开始时每人拿 8 张牌。你要从里面留 1 张做个人牌，再选 1 张暗置放进公共区，剩下 6 张按数字从小到大暗置摆在你面前，这六张就是前排。</p>"
            + "<p>前排的顺序是公开信息。左边的牌不会比右边的大，别人会靠这个顺序和牌背颜色(🔴🟣🟡🟢)来猜你的数字。</p>",
          en: "<p>The deck has 32 cards: four colours numbered 1 to 8, one copy of each. Colour only changes the back of a card and never affects the ranking.</p>"
            + "<p>Each round everybody gets 8 cards. Keep 1 as your personal card, send 1 face down to the public pool, and the other 6 are laid face down in front of you in ascending order. Those six are your front row.</p>"
            + "<p>The order of the front row is public. A card on the left is never higher than one on its right, and other players use that order plus the colour of the back (🔴🟣🟡🟢) to guess your numbers.</p>"
        }
      },
      {
        id: "tokens",
        label: { zh: "放标记", en: "Placing tokens" },
        html: {
          zh: "<p>布阵完成后，从持有起始标记(1️⃣)的玩家开始按座位轮流行动，每人每轮一共放 4 个蘑菇标记(🍄)。</p>"
            + "<ul><li>前三次只能放在别人面前还没有被拿走的牌上。</li>"
            + "<li>第四次除了别人的牌，也可以放在公共区里还没有被拿走的牌上。</li>"
            + "<li>每张牌只能放一个标记，自己的前排和自己的个人牌不能放。</li></ul>"
            + "<table class='mfight-help-table'><thead><tr><th>标记</th><th>数量</th><th>效果</th></tr></thead><tbody>"
            + "<tr><td>普通蘑菇标记(🍄)</td><td>3</td><td>拿走这张牌并把它翻开，所有人都看得到数字。</td></tr>"
            + "<tr><td>镂空蘑菇标记</td><td>1</td><td>拿走这张牌但保持暗置，连你自己也要到比牌才知道数字。</td></tr>"
            + "</tbody></table>"
            + "<p>四个标记正好用完四次行动，所以镂空标记什么时候用是每轮最重要的决定。</p>",
          en: "<p>Once everybody is set up, play starts with the player who holds the start marker (1️⃣) and goes around the table. Each player places 4 mushroom tokens (🍄) per round.</p>"
            + "<ul><li>Your first three placements must go on unclaimed cards in front of other players.</li>"
            + "<li>Your fourth placement may also go on an unclaimed card in the public pool.</li>"
            + "<li>Each card takes one token. Your own front row and every personal card are off limits.</li></ul>"
            + "<table class='mfight-help-table'><thead><tr><th>Token</th><th>Count</th><th>Effect</th></tr></thead><tbody>"
            + "<tr><td>Solid mushroom token (🍄)</td><td>3</td><td>Take the card and flip it face up for everybody to read.</td></tr>"
            + "<tr><td>Hollow mushroom token</td><td>1</td><td>Take the card face down. Even you only learn its number at the showdown.</td></tr>"
            + "</tbody></table>"
            + "<p>Four tokens fill exactly four placements, so when to spend the hollow one is the biggest decision of the round.</p>"
        }
      },
      {
        id: "showdown",
        label: { zh: "比牌计分", en: "Showdown and scoring" },
        html: {
          zh: "<p>四次标记放完后进入比牌。每人的五张牌是个人牌加自己拿到的四张牌，全部翻开，按下面的牌型表从高到低排名。第一名拿表格里的第一名分数，第二名拿第二名分数，其他人本轮不得分。</p>"
            + "<table class='mfight-help-table'><thead><tr><th>牌型</th><th>样子</th><th>第一名</th><th>第二名</th></tr></thead><tbody>"
            + "<tr><td>四张</td><td>1 1 1 1</td><td>5</td><td>4</td></tr>"
            + "<tr><td>葫芦</td><td>1 1 1 加 2 2</td><td>4</td><td>2</td></tr>"
            + "<tr><td>顺子</td><td>2 3 4 5 6</td><td>3</td><td>2</td></tr>"
            + "<tr><td>三条</td><td>1 1 1</td><td>3</td><td>2</td></tr>"
            + "<tr><td>两对</td><td>1 1 加 2 2</td><td>3</td><td>1</td></tr>"
            + "<tr><td>四连</td><td>4 5 6 7</td><td>3</td><td>1</td></tr>"
            + "<tr><td>一对</td><td>1 1</td><td>2</td><td>1</td></tr>"
            + "<tr><td>高牌</td><td>1</td><td>2</td><td>1</td></tr>"
            + "</tbody></table>"
            + "<p>同一档牌型比构成牌型的点数大小，例如三条 6 赢三条 3。凑成牌型以外的零散牌不参与比较。</p>"
            + "<p>两对和四连在同一档。两对先比大的一对再比小的一对，四连比最大的连号。</p>",
          en: "<p>After the fourth placement comes the showdown. Your five cards are your personal card plus the four you claimed, all flipped face up, and they rank from the top of the table down. First place takes the first-place points, second place takes the second-place points, and everybody else scores nothing that round.</p>"
            + "<table class='mfight-help-table'><thead><tr><th>Hand</th><th>Shape</th><th>First</th><th>Second</th></tr></thead><tbody>"
            + "<tr><td>Four of a Kind</td><td>1 1 1 1</td><td>5</td><td>4</td></tr>"
            + "<tr><td>Full House</td><td>1 1 1 plus 2 2</td><td>4</td><td>2</td></tr>"
            + "<tr><td>Straight</td><td>2 3 4 5 6</td><td>3</td><td>2</td></tr>"
            + "<tr><td>Three of a Kind</td><td>1 1 1</td><td>3</td><td>2</td></tr>"
            + "<tr><td>Two Pair</td><td>1 1 plus 2 2</td><td>3</td><td>1</td></tr>"
            + "<tr><td>Four in a Row</td><td>4 5 6 7</td><td>3</td><td>1</td></tr>"
            + "<tr><td>One Pair</td><td>1 1</td><td>2</td><td>1</td></tr>"
            + "<tr><td>High Card</td><td>1</td><td>2</td><td>1</td></tr>"
            + "</tbody></table>"
            + "<p>Hands in the same row compare by the numbers that build the pattern, so three 6s beat three 3s. Cards outside the pattern never break a tie.</p>"
            + "<p>Two Pair and Four in a Row share a row. Two Pair compares the higher pair and then the lower pair, and Four in a Row compares its highest number.</p>"
        }
      },
      {
        id: "star",
        label: { zh: "星星破平", en: "Star tie-break" },
        html: {
          zh: "<p>每人每轮开始时都有一枚正面朝上的星星标记(⭐)。如果两个人的牌型和构成点数完全相同，星星正面朝上的人排在前面。</p>"
            + "<p>用镂空蘑菇标记去拿公共区的牌时，你的星星标记要翻到背面，本轮就失去这个破平优势。</p>"
            + "<p>如果星星状态也一样，两个人并列同一名次，都拿这个名次的分数。</p>",
          en: "<p>Every player starts each round with a star token (⭐) face up. When two hands have the same pattern and the same numbers, the player whose star is still face up ranks ahead.</p>"
            + "<p>Taking a pool card with the hollow mushroom token flips your star face down, so you give up that tie-break for the round.</p>"
            + "<p>If the stars match too, the players share the place and both take that place's points.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Playing online" },
        html: {
          zh: "<p>布阵阶段所有人同时选择。点一张牌设为个人牌，再点另一张设为公共牌，出现 Confirm 后提交。别人只会看到你已经布好阵，看不到你选了什么。</p>"
            + "<p>放标记阶段轮到你时，先在上方选普通或镂空标记，再点亮起的牌，牌上会盖一层确认框，按 Take 才真的放下。点空白处或按 Esc 可以取消。</p>"
            + "<p>别人暗置的牌只显示颜色(🔴🟣🟡🟢)。你自己摆出去的牌你自己看得到数字，被普通标记翻开的牌所有人都看得到。</p>"
            + "<p>每轮结算后游戏会暂停，所有人按 Next Round 才进入下一轮。四轮结束后出现终局计分表，所有人按 Confirm Result 之后才算打完一局。</p>",
          en: "<p>Setup is simultaneous. Tap one card to keep and another card for the pool, then press Confirm. Other players only see that you are ready, never what you picked.</p>"
            + "<p>When it is your turn to place, choose the solid or hollow token in the banner, tap a highlighted card, and press Take in the confirm layer that covers the row. Tapping empty space or pressing Esc backs out.</p>"
            + "<p>Face-down cards only show their colour (🔴🟣🟡🟢). You always see the numbers on cards you laid yourself, and any card flipped by a solid token is public.</p>"
            + "<p>The game pauses after each round until everybody presses Next Round. After four rounds the final score table appears, and the game only ends once everybody presses Confirm Result.</p>"
        }
      },
      {
        id: "source",
        label: { zh: "规则来源", en: "Rules source" },
        html: {
          zh: "<p>这一版规则来自 B 站教学视频 BV1c5Cyz9Ey4 的逐帧整理，当时没有找到公开的官方说明书。视频没有演示到的细节按最保守的方式处理，例如同档牌型只比构成点数，以及两对和四连同档时先比最大的一对或最大的连号。完整来源和推断清单见设计文档 designs/task258.md。</p>",
          en: "<p>These rules were read frame by frame from the Bilibili tutorial BV1c5Cyz9Ey4, and no official rulebook was reachable online. Details the video never showed are handled conservatively, for example comparing only the numbers inside a pattern and ranking Two Pair against Four in a Row by the highest pair or highest run number. The full source list and every inference are in designs/task258.md.</p>"
        }
      }
    ]
  };

  const MFIGHT_EXPLAIN = {
    status: {
      zh: "状态栏。左边是第几轮和当前阶段，中间是轮到谁，右边是已经确认继续的人数。",
      en: "The status row. It shows the round and stage, whose turn it is, and how many players have confirmed."
    },
    banner: {
      zh: "当前提示。告诉你现在要做什么。轮到你放标记时，这里还会出现标记选择。",
      en: "The live prompt. It says what to do right now, and on your turn it also hosts the token selector."
    },
    pool: {
      zh: "公共区。每个人布阵时各放一张牌进来。只有你的第四次放置才可以从这里拿牌。",
      en: "The public pool. Everybody sends one card here during setup, and only your fourth placement may take a card from it."
    },
    players: {
      zh: "所有玩家的区域。每人一块，包含名字、星星标记(⭐)、总分、个人牌和六张前排牌。",
      en: "Every player's area. Each block holds the name, star token (⭐), total score, personal card and six front-row cards."
    },
    player_block: {
      zh: "一位玩家的区域。总分是已经拿到的分数，个人牌归自己，前排六张按数字从小到大暗摆，别人可以来拿。",
      en: "One player's block. The total is the score banked so far, the personal card is safe, and the six front-row cards run from small to large and are open to other players."
    },
    personal_card: {
      zh: "个人牌。你布阵时留给自己的那一张，没人能拿走它，比牌时它一定在你的五张牌里。",
      en: "The personal card you kept during setup. Nobody can claim it and it is always one of your five cards at the showdown."
    },
    front_row: {
      zh: "前排六张牌，按数字从小到大摆放。这个顺序是公开信息，左边的牌不会比右边的大。",
      en: "Six front-row cards laid in ascending order. The order is public, so a card on the left is never higher than one on its right."
    },
    front_card: {
      zh: "前排的一张牌。暗牌只显示颜色(🔴🟣🟡🟢)。普通标记(🍄)拿走后会翻开，镂空标记拿走后保持暗置直到比牌。",
      en: "One front-row card. Face down it shows only its colour (🔴🟣🟡🟢). A solid token (🍄) flips it, while a hollow token leaves it dark until the showdown."
    },
    hand: {
      zh: "你的八张起始牌。点一张设为个人牌，再点另一张设为公共牌，其余六张会自动从小到大摆成前排。",
      en: "Your eight starting cards. Tap one to keep, tap another for the pool, and the other six become your front row in ascending order."
    },
    hand_card: {
      zh: "一张起始牌。角上的数字是点数，颜色只决定牌背花色，不影响牌型大小。",
      en: "One starting card. The corner number is its value, and the colour only changes the back of the card, never the ranking."
    },
    actionbar: {
      zh: "确认栏。选好个人牌和公共牌后在这里按 Confirm 才会提交，按 Cancel 或点空白处可以重选。",
      en: "The confirm bar. Press Confirm to lock your personal and pool cards, or press Cancel or tap empty space to choose again."
    },
    token_normal: {
      zh: "普通蘑菇标记(🍄)，你有三个。放在哪张牌上就拿走哪张牌，并且把它翻开给所有人看。",
      en: "A solid mushroom token (🍄). You have three. It takes the card it lands on and flips it face up for everybody."
    },
    token_special: {
      zh: "镂空蘑菇标记，你只有一个。拿走的牌保持暗置，连你自己也要到比牌才知道数字。用它拿公共区的牌会把星星标记(⭐)翻到背面。",
      en: "The hollow mushroom token. You have one. The card it takes stays face down, even to you, until the showdown. Using it on a pool card flips your star token (⭐) face down."
    },
    take: {
      zh: "确认用当前选中的标记拿走这张牌。普通标记会翻开它，镂空标记让它保持暗置。",
      en: "Confirm taking this card with the selected token. A solid token flips it, a hollow one keeps it dark."
    },
    next_round: {
      zh: "进入下一轮。游戏会等所有人都按下这个按钮才继续。",
      en: "Move on to the next round. The game waits until every player has pressed this button."
    },
    confirm_end: {
      zh: "确认终局计分。所有人都确认之后本局才算结束，Room Controls 才会出现 Play Again。",
      en: "Confirm the final scores. The game ends only after everybody confirms, and Play Again appears in Room Controls."
    },
    star: {
      zh: "星星标记(⭐)。牌型完全相同时，星星正面朝上的人排在前面。用镂空标记拿公共区的牌会失去它。",
      en: "The star token (⭐). When two hands are exactly equal, the player whose star is face up ranks first. Taking a pool card with the hollow token gives it up."
    },
    score: {
      zh: "总分。每一轮的第一名和第二名按牌型表加分，四轮累加。",
      en: "The running total. First and second place add the points from the hand table every round, over four rounds."
    },
    tokens_left: {
      zh: "这位玩家还剩几个标记，以及已经拿了几张牌。每人每轮正好放四次。",
      en: "How many tokens this player has left and how many cards they have claimed. Everybody places exactly four times per round."
    },
    round_summary: {
      zh: "本轮结算。每个人的五张牌、牌型、名次和本轮得分都在这里，所有人按 Next Round 之后才进入下一轮。",
      en: "The round result. It lists every five-card hand, its pattern, the place and the points, and the game only continues once everybody presses Next Round."
    },
    final_panel: {
      zh: "终局计分。列出每一轮的牌型和得分，以及四轮总分。所有人确认之后本局才算结束。",
      en: "The final scores. It lists every round's pattern and points plus the four-round total, and the game ends only after everybody confirms."
    },
    log: {
      zh: "对局记录。记录谁在什么时候放了哪种标记以及本轮结算结果。",
      en: "The game log. It records who placed which token where, and how each round was scored."
    }
  };

  function colorName(code, language) {
    const color = (view.colors || []).find((entry) => entry.code === code);
    return color ? (language === "en" ? color.en : color.zh) : code;
  }

  // Explain has to describe the card that was pressed, not just the slot type,
  // so every visible card gets its own entry keyed by slot (designs/task40.md).
  function describeCardSlot(slot) {
    const owner = playerById(slot.owner);
    const ownerName = owner ? owner.name : "";
    const face = slot.card.number != null;
    const colorZh = colorName(slot.card.code, "zh");
    const colorEn = colorName(slot.card.code, "en");
    const claimer = slot.claimed_by ? playerById(slot.claimed_by) : null;
    const claimerName = claimer ? claimer.name : "";
    const zh = [];
    const en = [];
    if (slot.kind === "front") {
      zh.push(ownerName + " 前排的第 " + (slot.index + 1) + " 张牌。");
      en.push("Card " + (slot.index + 1) + " in the front row of " + ownerName + ".");
    } else if (slot.kind === "pool") {
      zh.push("公共区的第 " + (slot.index + 1) + " 张牌，由 " + ownerName + " 放入。");
      en.push("Pool card " + (slot.index + 1) + ", put there by " + ownerName + ".");
    } else {
      zh.push(ownerName + " 的个人牌。");
      en.push("The personal card of " + ownerName + ".");
    }
    if (face) {
      zh.push("它已经翻开，数字是 " + slot.card.number + "，牌背是" + colorZh + "。");
      en.push("It is face up and shows " + slot.card.number + " with a " + colorEn + " back.");
    } else {
      zh.push("它保持暗置，只看得到" + colorZh + "牌背。");
      en.push("It is face down and only its " + colorEn + " back is visible.");
      if (slot.kind === "front") {
        const range = slotRange(slot);
        if (range[0] === range[1]) {
          zh.push("按前排从小到大摆放，它只能是 " + range[0] + "。");
          en.push("By the ascending row it can only be " + range[0] + ".");
        } else {
          zh.push("按前排从小到大摆放，它只可能是 " + range[0] + " 到 " + range[1] + "。");
          en.push("By the ascending row it can only be " + range[0] + " to " + range[1] + ".");
        }
      }
    }
    if (slot.kind === "personal") {
      zh.push("个人牌不能被其他玩家拿走，比牌时一定在这个人的五张牌里。");
      en.push("A personal card cannot be claimed and always counts in that player's five-card hand.");
    }
    if (slot.kind === "pool") {
      zh.push("只有第四次放置才可以从公共区拿牌。");
      en.push("Only the fourth placement may take a card from the pool.");
    }
    if (claimer) {
      if (slot.token === "special") {
        zh.push(claimerName + " 已经用镂空蘑菇标记拿走了它，它会暗置到比牌。");
        en.push(claimerName + " took it with a hollow token, so it stays dark until the showdown.");
      } else {
        zh.push(claimerName + " 已经用普通蘑菇标记(🍄)拿走了它。");
        en.push(claimerName + " took it with a solid mushroom token (🍄).");
      }
    } else if ((view.legal_targets || []).includes(slot.slot)) {
      zh.push("现在轮到你，可以把标记放在它上面。");
      en.push("It is your turn, so you may put a token on it.");
    }
    return { zh: zh.join(""), en: en.join(" ") };
  }

  function describeHandCard(card) {
    return {
      zh: "你起始牌里的一张，数字是 " + card.number + "，牌背是" + colorName(card.code, "zh")
        + "。先点一张留给自己，再点另一张放进公共区。",
      en: "One of your starting cards. It shows " + card.number + " with a " + colorName(card.code, "en")
        + " back. Tap one card to keep and another one for the pool."
    };
  }

  function syncCardExplanations() {
    Object.keys(MFIGHT_EXPLAIN).forEach((key) => {
      if (key.indexOf("card:") === 0) delete MFIGHT_EXPLAIN[key];
    });
    view.players.forEach((player) => {
      if (player.personal) MFIGHT_EXPLAIN["card:" + player.personal.slot] = describeCardSlot(player.personal);
      player.front.forEach((slot) => {
        MFIGHT_EXPLAIN["card:" + slot.slot] = describeCardSlot(slot);
      });
    });
    view.pool.forEach((slot) => {
      MFIGHT_EXPLAIN["card:" + slot.slot] = describeCardSlot(slot);
    });
    const self = me();
    if (self) {
      self.hand.forEach((card) => {
        MFIGHT_EXPLAIN["card:hand:" + card.id] = describeHandCard(card);
      });
    }
  }

  const MFIGHT_TIPS = {
    star_on: { zh: "星星标记正面朝上，破平时优先。", en: "Star face up, so you win exact ties." },
    star_off: { zh: "星星标记已翻到背面，本轮没有破平优势。", en: "Star flipped face down, no tie-break this round." },
    score: { zh: "四轮累计总分。", en: "Running total across four rounds." },
    starter: { zh: "起始标记，本轮由这位玩家先放标记。", en: "Start marker: this player places first this round." },
    claim_normal: { zh: "普通标记拿走并翻开了这张牌。", en: "A solid token took and flipped this card." },
    claim_special: { zh: "镂空标记拿走了这张牌，它保持暗置直到比牌。", en: "A hollow token took this card. It stays dark until the showdown." },
    tokens_normal: { zh: "还剩的普通标记。", en: "Solid tokens left." },
    tokens_special: { zh: "还剩的镂空标记。", en: "Hollow tokens left." }
  };

  function lang() {
    return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
  }

  function t(zh, en) {
    return lang() === "en" ? en : zh;
  }

  function me() {
    return view ? view.players.find((player) => player.is_you) || null : null;
  }

  function playerById(playerId) {
    return view ? view.players.find((player) => player.player_id === playerId) || null : null;
  }

  function markerIndex(playerId) {
    const index = view ? view.players.findIndex((player) => player.player_id === playerId) : -1;
    return Math.max(0, index) % 4;
  }

  function markerClass(playerId) {
    return "mfight-mk-" + markerIndex(playerId);
  }

  function markerShape(playerId) {
    return "mfight-marker--" + markerIndex(playerId);
  }

  function cardFromId(cardId) {
    const code = cardId.slice(0, 1);
    const color = (view.colors || []).find((entry) => entry.code === code);
    return {
      id: cardId,
      code,
      color: color ? color.id : "red",
      number: parseInt(cardId.slice(1), 10)
    };
  }

  function cardLabel(card, language) {
    if (!card || card.number == null) return "—";
    const color = (view.colors || []).find((entry) => entry.code === card.code);
    const name = color ? (language === "en" ? color.en : color.zh) : card.color;
    return name + " " + card.number;
  }

  function claimHTML(claim) {
    return '<span class="mfight-claim mfight-claim--' + esc(claim.token) + " " + markerClass(claim.by)
      + '" data-mfight-tip="claim_' + esc(claim.token) + '" aria-hidden="true">🍄</span>';
  }

  function cardHTML(card, opts) {
    const options = opts || {};
    const face = card.number != null;
    const classes = ["mfight-card", "mfight-c-" + card.color, face ? "mfight-card--face" : "mfight-card--back"];
    if (options.extra) classes.push(options.extra);
    if (options.role) classes.push("is-" + options.role);
    if (options.target) classes.push("is-target");
    if (options.pending) classes.push("is-pending");
    if (options.fresh) classes.push("is-fresh");
    const attrs = [];
    if (options.explain) attrs.push(EXPLAIN_ATTR + '="' + esc(options.explain) + '"');
    if (options.slot) attrs.push('data-mfight-slot="' + esc(options.slot) + '"');
    if (options.handCard) attrs.push('data-mfight-hand-card="' + esc(options.handCard) + '"');
    if (options.aria) attrs.push('aria-label="' + esc(options.aria) + '"');
    const interactive = Boolean(options.target || options.handCard);
    if (interactive) attrs.push('type="button"');
    let inner = face
      ? '<span class="mfight-card-num mfight-card-num--tl">' + esc(card.number) + "</span>"
        + '<span class="mfight-card-suit" aria-hidden="true"></span>'
        + '<span class="mfight-card-art" aria-hidden="true">🍄</span>'
        + '<span class="mfight-card-num mfight-card-num--br">' + esc(card.number) + "</span>"
      : '<span class="mfight-card-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
    if (options.claim) inner += claimHTML(options.claim);
    if (options.badge) inner += '<span class="mfight-card-badge">' + esc(options.badge) + "</span>";
    const tag = interactive ? "button" : "div";
    return "<" + tag + ' class="' + classes.join(" ") + '"' + (attrs.length ? " " + attrs.join(" ") : "") + ">"
      + inner + "</" + tag + ">";
  }

  function maskHTML(slot) {
    const hollow = tokenChoice === "special";
    const tokenName = hollow ? t("镂空标记", "hollow token") : t("普通标记", "solid token");
    const text = t("用" + tokenName + "拿这张牌？", "Take this card with the " + tokenName + "?");
    const poolWarning = hollow && slot.indexOf("pool:") === 0
      ? '<p class="mfight-mask-note">' + esc(t("公共区的牌会让你失去星星破平。", "A pool card costs you the star tie-break.")) + "</p>"
      : "";
    return '<div class="mfight-mask" data-mfight-mask><div class="mfight-mask-box">'
      + '<p class="mfight-mask-text">' + esc(text) + "</p>" + poolWarning
      + '<button type="button" class="mfight-btn mfight-btn--primary" data-mfight-take="' + esc(slot) + '" '
      + EXPLAIN_ATTR + '="take">' + (hollow ? "Take (hidden)" : "Take") + "</button>"
      + '<button type="button" class="mfight-btn" data-mfight-cancel-take>Cancel</button>'
      + "</div></div>";
  }

  function normalizeTokenChoice() {
    const self = me();
    if (!self || view.stage !== "placing") return;
    const tokens = self.tokens || {};
    if (tokenChoice === "special" && !(tokens.special > 0)) tokenChoice = "normal";
    if (tokenChoice === "normal" && !(tokens.normal > 0) && tokens.special > 0) tokenChoice = "special";
  }

  function renderStatus() {
    const round = document.getElementById("mfightRound");
    const stage = document.getElementById("mfightStage");
    const turn = document.getElementById("mfightTurn");
    const ready = document.getElementById("mfightReady");
    if (round) round.textContent = "Round " + view.round + "/" + view.total_rounds;
    const stageLabels = {
      setup: t("布阵", "Setup"),
      placing: t("放标记", "Placing"),
      round_over: t("本轮结算", "Round results"),
      final_review: t("终局计分", "Final scores"),
      game_over: t("已结束", "Game over")
    };
    if (stage) stage.textContent = stageLabels[view.stage] || view.stage;
    if (turn) {
      if (view.stage === "placing" && view.active_player) {
        const active = playerById(view.active_player);
        const name = active ? active.name : "";
        const suffix = " · " + t("第 " + (view.placement + 1) + "/" + view.placements + " 次",
          "placement " + (view.placement + 1) + "/" + view.placements);
        turn.innerHTML = '<span class="mfight-chip-name">' + esc(name) + "</span>"
          + '<span class="mfight-chip-suffix">' + esc(suffix) + "</span>";
      } else {
        let text = "—";
        if (view.stage === "setup") {
          const done = view.players.filter((player) => player.submitted).length;
          text = done + "/" + view.player_count + " " + t("已布阵", "set up");
        }
        turn.textContent = text;
      }
    }
    if (ready) {
      const show = view.stage === "round_over" || view.stage === "final_review";
      ready.hidden = !show;
      if (show) ready.textContent = view.ready.length + "/" + view.player_count + " ready";
    }
  }

  function tokenBarHTML(self) {
    const counts = self.tokens || { normal: 0, special: 0 };
    const button = (kind, label, count) =>
      '<button type="button" class="mfight-token-btn' + (tokenChoice === kind ? " is-on" : "")
      + '" data-mfight-token="' + kind + '" ' + EXPLAIN_ATTR + '="token_' + kind + '"'
      + (count > 0 ? "" : " disabled") + ">"
      + '<span class="mfight-token mfight-token--' + kind + '" aria-hidden="true">🍄</span>'
      + "<span>" + esc(label) + " ×" + count + "</span></button>";
    return '<div class="mfight-tokenbar" role="group" aria-label="Token">'
      + button("normal", t("普通", "Solid"), counts.normal)
      + button("special", t("镂空", "Hollow"), counts.special)
      + "</div>";
  }

  function renderBanner() {
    const el = document.getElementById("mfightBanner");
    if (!el) return;
    const self = me();
    let text = "";
    let showTokens = false;
    if (view.stage === "setup") {
      if (self && !self.submitted) {
        text = t("从 8 张牌里选 1 张个人牌和 1 张公共牌。",
          "Pick 1 personal card and 1 pool card from your 8 cards.");
      } else {
        const left = view.players.filter((player) => !player.submitted).length;
        text = t("已布阵，等待另外 " + left + " 位玩家。", "Locked in. Waiting for " + left + " more player(s).");
      }
    } else if (view.stage === "placing") {
      if (view.active_player === view.you) {
        text = t("轮到你：选一个标记，再点一张亮起的牌。",
          "Your turn: pick a token, then tap a highlighted card.");
        showTokens = true;
      } else {
        const active = playerById(view.active_player);
        text = t((active ? active.name : "") + " 正在放第 " + (view.placement + 1) + " 个标记。",
          (active ? active.name : "") + " is placing token " + (view.placement + 1) + " of " + view.placements + ".");
      }
    } else if (view.stage === "round_over") {
      text = view.round >= view.total_rounds
        ? t("本轮结算完成，看完按 See Final Scores。", "Round scored. Review it, then press See Final Scores.")
        : t("本轮结算完成，看完按 Next Round。", "Round scored. Review it, then press Next Round.");
    } else if (view.stage === "final_review") {
      text = t("四轮结束。核对终局计分后按 Confirm Result。",
        "Four rounds done. Check the final scores, then press Confirm Result.");
    } else if (view.stage === "game_over") {
      text = t("本局结束。", "Game over.");
    }
    el.className = "mfight-banner" + (showTokens ? " is-turn" : "");
    el.innerHTML = '<span class="mfight-banner-text">' + esc(text) + "</span>"
      + (showTokens && self ? tokenBarHTML(self) : "");
  }

  function renderHand() {
    const block = document.getElementById("mfightHandBlock");
    if (!block) return;
    const self = me();
    const show = view.stage === "setup" && self && !self.submitted && self.hand.length > 0;
    block.hidden = !show;
    if (!show) {
      block.innerHTML = "";
      return;
    }
    const hand = self.hand;
    if (setupPick.personal && !hand.some((card) => card.id === setupPick.personal)) setupPick.personal = null;
    if (setupPick.pool && !hand.some((card) => card.id === setupPick.pool)) setupPick.pool = null;
    const cards = hand.map((card) => {
      const isPersonal = card.id === setupPick.personal;
      const isPool = card.id === setupPick.pool;
      return cardHTML(card, {
        handCard: card.id,
        explain: "card:hand:" + card.id,
        role: isPersonal ? "personal" : isPool ? "poolsel" : "",
        badge: isPersonal ? t("个人", "Keep") : isPool ? t("公共", "Pool") : "",
        aria: cardLabel(card, lang())
      });
    }).join("");
    const ready = Boolean(setupPick.personal && setupPick.pool);
    const rest = hand
      .filter((card) => card.id !== setupPick.personal && card.id !== setupPick.pool)
      .map((card) => card.number)
      .sort((a, b) => a - b);
    const pickLabel = (id) => {
      const card = hand.find((entry) => entry.id === id);
      return card ? cardLabel(card, lang()) : "—";
    };
    block.innerHTML = '<div class="mfight-block-head">'
      + '<span class="mfight-block-title">' + esc(t("你的 8 张牌", "Your 8 cards")) + "</span>"
      + '<span class="mfight-block-note">'
      + esc(t("先点一张留给自己，再点一张放进公共区", "Tap one to keep, then one for the pool"))
      + "</span></div>"
      + '<div class="mfight-cardrow mfight-cardrow--hand">' + cards + "</div>"
      + '<div class="mfight-actionbar" ' + EXPLAIN_ATTR + '="actionbar">'
      + '<span class="mfight-pick">' + esc(t("个人牌", "Personal")) + ": <b>" + esc(pickLabel(setupPick.personal)) + "</b></span>"
      + '<span class="mfight-pick">' + esc(t("公共牌", "Pool")) + ": <b>" + esc(pickLabel(setupPick.pool)) + "</b></span>"
      + '<span class="mfight-pick">' + esc(t("前排将是", "Front row")) + ": <b>" + esc(ready ? rest.join(" ") : "—") + "</b></span>"
      + '<button type="button" class="mfight-btn mfight-btn--primary" data-mfight-confirm-setup'
      + (ready && !inFlight ? "" : " disabled") + ">Confirm</button>"
      + '<button type="button" class="mfight-btn" data-mfight-cancel-setup'
      + (setupPick.personal || setupPick.pool ? "" : " disabled") + ">Cancel</button>"
      + "</div>";
  }

  function renderPool() {
    const block = document.getElementById("mfightPoolBlock");
    if (!block) return;
    const slots = view.pool || [];
    block.hidden = slots.length === 0;
    if (!slots.length) {
      block.innerHTML = "";
      return;
    }
    const targets = new Set(view.legal_targets || []);
    const reachable = view.stage === "placing" && view.placement === view.placements - 1;
    const note = reachable
      ? t("第四次放置可以拿这里的牌", "Reachable on your fourth placement")
      : t("第四次放置才开放", "Opens on the fourth placement");
    const cards = slots.map((slot) => cardHTML(slot.card, {
      slot: slot.slot,
      explain: "card:" + slot.slot,
      target: targets.has(slot.slot),
      pending: pendingSlot === slot.slot,
      fresh: flashSlot === slot.slot,
      claim: slot.claimed_by ? { by: slot.claimed_by, token: slot.token } : null
    })).join("");
    block.innerHTML = '<div class="mfight-block-head">'
      + '<span class="mfight-block-title">' + esc(t("公共区", "Public pool")) + "</span>"
      + '<span class="mfight-block-note">' + esc(note) + "</span></div>"
      + '<div class="mfight-cardrow">' + cards + "</div>"
      + (pendingSlot && pendingSlot.indexOf("pool:") === 0 ? maskHTML(pendingSlot) : "");
  }

  function playerHTML(player) {
    const classes = ["mfight-player", markerClass(player.player_id)];
    if (player.is_you) classes.push("is-you");
    if (player.is_active) classes.push("is-active");
    const targets = new Set(view.legal_targets || []);
    const personal = player.personal
      ? cardHTML(player.personal.card, { slot: player.personal.slot, explain: "card:" + player.personal.slot })
      : '<span class="mfight-empty-card">?</span>';
    const front = player.front.map((slot) => cardHTML(slot.card, {
      slot: slot.slot,
      explain: "card:" + slot.slot,
      target: targets.has(slot.slot),
      pending: pendingSlot === slot.slot,
      fresh: flashSlot === slot.slot,
      claim: slot.claimed_by ? { by: slot.claimed_by, token: slot.token } : null
    })).join("");
    const frontPrefix = "front:" + player.player_id + ":";
    const pendingHere = pendingSlot && pendingSlot.indexOf(frontPrefix) === 0 ? maskHTML(pendingSlot) : "";
    const waiting = view.stage === "setup"
      ? (player.submitted ? t("已布阵", "ready") : t("布阵中", "setting up"))
      : "";
    const foot = '<footer class="mfight-player-foot" ' + EXPLAIN_ATTR + '="tokens_left">'
      + '<span class="mfight-foot-item" data-mfight-tip="tokens_normal">'
      + '<span class="mfight-token mfight-token--normal" aria-hidden="true">🍄</span>×' + player.tokens.normal + "</span>"
      + '<span class="mfight-foot-item" data-mfight-tip="tokens_special">'
      + '<span class="mfight-token mfight-token--special" aria-hidden="true">🍄</span>×' + player.tokens.special + "</span>"
      + "<span>" + esc(t("已拿", "claimed")) + " " + player.claimed.length + "/" + view.placements + "</span>"
      + (waiting ? "<span>" + esc(waiting) + "</span>" : "")
      + (player.ready ? '<span class="mfight-ready">✓ ready</span>' : "")
      + "</footer>";
    return '<article class="' + classes.join(" ") + '" ' + EXPLAIN_ATTR + '="player_block">'
      + '<header class="mfight-player-head">'
      + '<span class="mfight-marker ' + markerShape(player.player_id) + " " + markerClass(player.player_id) + '" aria-hidden="true"></span>'
      + '<span class="mfight-player-name">' + esc(player.name) + (player.is_bot ? " 🤖" : "") + "</span>"
      + (player.is_starter ? '<span class="mfight-badge" data-mfight-tip="starter" aria-label="start marker">1️⃣</span>' : "")
      + '<span class="mfight-star ' + (player.star ? "is-on" : "is-off") + '" data-mfight-tip="' + (player.star ? "star_on" : "star_off") + '" '
      + EXPLAIN_ATTR + '="star" aria-label="star token">⭐</span>'
      + '<span class="mfight-score" data-mfight-tip="score" ' + EXPLAIN_ATTR + '="score">' + player.score + "</span>"
      + "</header>"
      + '<div class="mfight-player-body">'
      + '<div class="mfight-personal" ' + EXPLAIN_ATTR + '="personal_card">'
      + '<span class="mfight-slot-label">' + esc(t("个人牌", "Personal")) + "</span>" + personal + "</div>"
      + '<div class="mfight-front" ' + EXPLAIN_ATTR + '="front_row">'
      + '<span class="mfight-slot-label">' + esc(t("前排 · 从小到大", "Front row · ascending")) + "</span>"
      + '<div class="mfight-cardrow mfight-cardrow--front">' + front + "</div>" + pendingHere + "</div>"
      + "</div>" + foot + "</article>";
  }

  function renderPlayers() {
    const host = document.getElementById("mfightPlayers");
    if (!host) return;
    host.innerHTML = view.players.map(playerHTML).join("");
  }

  function renderRoundPanel() {
    const el = document.getElementById("mfightRoundPanel");
    if (!el) return;
    const result = view.stage === "round_over" ? view.round_result : null;
    el.hidden = !result;
    if (!result) {
      el.innerHTML = "";
      return;
    }
    const medals = ["🥇", "🥈", "🥉"];
    const rows = result.rows.map((row) => {
      const cards = [row.personal].concat((row.claimed || []).map((entry) => entry.card)).map(cardFromId);
      const owner = playerById(row.player_id);
      const category = lang() === "en" ? row.category_en : row.category_zh;
      return '<div class="mfight-round-row' + (owner && owner.is_you ? " is-you" : "") + '">'
        + '<span class="mfight-place">' + (medals[row.place - 1] || "#" + row.place) + "</span>"
        + '<span class="mfight-marker ' + markerShape(row.player_id) + " " + markerClass(row.player_id) + '" aria-hidden="true"></span>'
        + '<span class="mfight-round-name">' + esc(row.name) + "</span>"
        + '<span class="mfight-round-cards">' + cards.map((card) => cardHTML(card, {})).join("") + "</span>"
        + '<span class="mfight-cat">' + esc(category) + (row.primary ? " · " + row.primary : "")
        + (row.tied ? " " + esc(t("并列", "tied")) : "") + "</span>"
        + '<span class="mfight-pts">+' + row.points + "</span>"
        + '<span class="mfight-total">= ' + row.total + "</span>"
        + "</div>";
    }).join("");
    const canContinue = view.legal_actions.includes("next_round");
    const label = view.round >= view.total_rounds ? "See Final Scores" : "Next Round";
    el.innerHTML = '<div class="mfight-block-head">'
      + '<span class="mfight-block-title">' + esc(t("第 " + view.round + " 轮结算", "Round " + view.round + " results")) + "</span>"
      + '<span class="mfight-block-note">' + view.ready.length + "/" + view.player_count + " ready</span></div>"
      + '<div class="mfight-round-rows">' + rows + "</div>"
      + '<div class="mfight-panel-foot">'
      + '<button type="button" class="mfight-btn mfight-btn--primary" data-mfight-next ' + EXPLAIN_ATTR + '="next_round"'
      + (canContinue && !inFlight ? "" : " disabled") + ">" + label + "</button>"
      + '<span class="mfight-foot-note">'
      + esc(canContinue
        ? t("所有人确认后才继续。", "The game waits until everyone has confirmed.")
        : t("已确认，等待其他玩家。", "Confirmed. Waiting for the others."))
      + "</span></div>";
  }

  function renderFinalPanel() {
    const el = document.getElementById("mfightFinalPanel");
    if (!el) return;
    const final = view.final_scores;
    el.hidden = !final;
    if (!final) {
      el.innerHTML = "";
      return;
    }
    const winners = new Set(view.winners || []);
    const rounds = view.total_rounds;
    let head = "<tr><th>" + esc(t("玩家", "Player")) + "</th>";
    for (let index = 1; index <= rounds; index += 1) head += "<th>R" + index + "</th>";
    head += "<th>" + esc(t("总分", "Total")) + "</th></tr>";
    const body = view.players.map((player) => {
      const entry = final[player.player_id] || { total: player.score, rounds: [] };
      const cells = entry.rounds.map((round) => {
        const category = lang() === "en" ? round.category_en : round.category_zh;
        return "<td>" + esc(category) + "<br>+" + round.points + "</td>";
      }).join("");
      return '<tr class="' + (winners.has(player.player_id) ? "is-winner " : "") + (player.is_you ? "is-you" : "") + '">'
        + "<td>" + (winners.has(player.player_id) ? "🏆 " : "") + esc(player.name) + "</td>"
        + cells + "<td>" + entry.total + "</td></tr>";
    }).join("");
    const canConfirm = view.legal_actions.includes("confirm_end");
    const over = view.stage === "game_over";
    const foot = over
      ? '<span class="mfight-foot-note">' + esc(t("终局已确认，本局结束。", "Final result confirmed. Game over.")) + "</span>"
      : '<button type="button" class="mfight-btn mfight-btn--primary" data-mfight-confirm-end ' + EXPLAIN_ATTR + '="confirm_end"'
        + (canConfirm && !inFlight ? "" : " disabled") + ">Confirm Result</button>"
        + '<span class="mfight-foot-note">' + view.ready.length + "/" + view.player_count + " "
        + esc(t("已确认。所有人确认后本局结束。", "confirmed. The game ends once everyone confirms.")) + "</span>";
    el.innerHTML = '<div class="mfight-block-head">'
      + '<span class="mfight-block-title">' + esc(t("终局计分", "Final scores")) + "</span>"
      + '<span class="mfight-block-note">' + esc(t("每格是当轮牌型和得分", "Each cell shows that round's hand and points")) + "</span></div>"
      + '<table class="mfight-final-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table>"
      + '<div class="mfight-panel-foot">' + foot + "</div>";
  }

  function renderLog() {
    const el = document.getElementById("mfightLog");
    if (!el) return;
    el.innerHTML = (view.log || []).slice(-40).map((entry) =>
      '<div class="mfight-log-line">' + esc(lang() === "en" ? entry.en : entry.zh) + "</div>").join("");
  }

  function focusSlot(slotId) {
    if (!panel || !slotId) return;
    const node = panel.querySelector('button.mfight-card[data-mfight-slot="' + slotId.replace(/"/g, '\\"') + '"]');
    if (node) node.focus({ preventScroll: true });
  }

  // While the confirm layer is open the cards underneath must not be reachable
  // by keyboard, and the Take button takes focus so Enter confirms.
  function syncMask() {
    const mask = panel ? panel.querySelector("[data-mfight-mask]") : null;
    if (!mask) {
      focusedMaskSlot = null;
      return;
    }
    const row = mask.parentElement && mask.parentElement.querySelector(".mfight-cardrow");
    if (row) row.inert = true;
    if (focusedMaskSlot !== pendingSlot) {
      focusedMaskSlot = pendingSlot;
      const take = mask.querySelector("[data-mfight-take]");
      if (take) take.focus({ preventScroll: true });
    }
  }

  function render() {
    if (!panel || !view) return;
    normalizeTokenChoice();
    if (pendingSlot && !(view.legal_targets || []).includes(pendingSlot)) pendingSlot = null;
    syncCardExplanations();
    renderStatus();
    renderBanner();
    renderHand();
    renderPool();
    renderPlayers();
    renderRoundPanel();
    renderFinalPanel();
    renderLog();
    syncMask();
    if (explainWidget && typeof explainWidget.refresh === "function") explainWidget.refresh();
    if (hintWidget && typeof hintWidget.refresh === "function") hintWidget.refresh();
  }

  // --- Hint ---------------------------------------------------------------

  function findSlot(slotId) {
    const pooled = (view.pool || []).find((slot) => slot.slot === slotId);
    if (pooled) return pooled;
    for (const player of view.players) {
      const found = (player.front || []).find((slot) => slot.slot === slotId);
      if (found) return found;
    }
    return null;
  }

  function slotRange(slot) {
    if (slot.card.number != null) return [slot.card.number, slot.card.number];
    if (slot.kind !== "front") return [1, 8];
    const owner = playerById(slot.owner);
    const row = owner ? owner.front : [];
    let low = 1;
    let high = 8;
    for (let index = slot.index - 1; index >= 0; index -= 1) {
      if (row[index].card.number != null) {
        low = Math.max(low, row[index].card.number);
        break;
      }
    }
    for (let index = slot.index + 1; index < row.length; index += 1) {
      if (row[index].card.number != null) {
        high = Math.min(high, row[index].card.number);
        break;
      }
    }
    return [low, high];
  }

  function fitScore(known, number) {
    let score = 0.1 * number;
    known.forEach((value) => {
      if (value === number) score += 3;
      else if (Math.abs(value - number) === 1) score += 1;
      else if (Math.abs(value - number) === 2) score += 0.4;
    });
    return score;
  }

  function buildAdvice(language) {
    const L = language === "en" ? "en" : "zh";
    const tr = (zh, en) => (L === "en" ? en : zh);
    const items = [];
    let summary = "";
    if (!view) {
      summary = tr("尚未开局。", "The game has not started yet.");
      items.push({
        title: tr("先在 Room Controls 里按 Start", "Press Start in Room Controls"),
        reason: tr("开局之后这里会按当前局势列出先做什么、为什么。",
          "Once the game starts this panel ranks what to do next and why.")
      });
      items.push({
        title: tr("每轮先布阵，再放四次标记", "Set up first, then place four tokens"),
        reason: tr("布阵时留一张个人牌、放一张公共牌，其余六张暗摆成前排。之后轮到你时每次放一个蘑菇标记(🍄)。",
          "During setup you keep one personal card, send one card to the pool and lay the other six face down. After that you place one mushroom token (🍄) on each of your four turns.")
      });
      return { summary, items };
    }
    const self = me();

    if (view.stage === "setup") {
      if (self && !self.submitted && self.hand.length) {
        const counts = {};
        self.hand.forEach((card) => { counts[card.number] = (counts[card.number] || 0) + 1; });
        const ranked = self.hand.slice().sort((a, b) => (counts[b.number] - counts[a.number]) || (b.number - a.number));
        const keep = ranked[0];
        const pool = ranked.slice(1).sort((a, b) => (counts[a.number] - counts[b.number]) || (a.number - b.number))[0];
        summary = tr("布阵先定两张牌，这一步决定你这一轮的底子。",
          "Setup fixes two cards, and they set the floor for the whole round.");
        items.push({
          title: tr("留 " + cardLabel(keep, L) + " 做个人牌", "Keep " + cardLabel(keep, L) + " as your personal card"),
          reason: tr("你的 8 张牌里它和另外 " + (counts[keep.number] - 1) + " 张同点数呼应，之后从别人那里更容易凑成对子或三条。",
            "It matches " + (counts[keep.number] - 1) + " other card(s) of the same number in your hand, so it is the easiest one to build pairs or trips around.")
        });
        items.push({
          title: tr("把 " + cardLabel(pool, L) + " 放进公共区", "Send " + cardLabel(pool, L) + " to the pool"),
          reason: tr("它点数低又没有同点数的伙伴，对你帮助最小，放出去也不心疼。",
            "It is low and has no partner, so it helps you least and is the cheapest card to give up.")
        });
        items.push({
          title: tr("其余六张会自动从小到大摆成前排", "The other six become your front row"),
          reason: tr("这个顺序是公开信息，别人会靠它猜你的数字，所以前排里别留你舍不得的牌。",
            "That order is public and other players read it, so do not leave cards you care about in the front row.")
        });
      } else {
        summary = tr("你已经布好阵，等其他人提交。", "You are set up and waiting for the others.");
        items.push({
          title: tr("先看别人的牌背颜色", "Read the card backs"),
          reason: tr("前排按数字从小到大摆，颜色又是公开的，现在就可以猜每张牌大概落在哪一段。",
            "Front rows run from small to large and the colours are public, so you can already estimate where each card sits.")
        });
        items.push({
          title: tr("想好镂空标记什么时候用", "Plan when to spend the hollow token"),
          reason: tr("它能让一张牌保持暗置，但拿来公共区的牌会失去星星破平。",
            "It keeps one card dark, but spending it on a pool card gives up the star tie-break.")
        });
      }
    } else if (view.stage === "placing") {
      if (view.active_player === view.you && self) {
        const known = [];
        if (self.personal && self.personal.card.number != null) known.push(self.personal.card.number);
        (self.claimed || []).forEach((slot) => {
          if (slot.card.number != null) known.push(slot.card.number);
        });
        const seen = [0, 0, 0, 0, 0, 0, 0, 0, 0];
        view.players.forEach((player) => {
          if (player.personal && player.personal.card.number != null) seen[player.personal.card.number] += 1;
          player.front.forEach((slot) => {
            if (slot.card.number != null) seen[slot.card.number] += 1;
          });
        });
        view.pool.forEach((slot) => {
          if (slot.card.number != null) seen[slot.card.number] += 1;
        });
        const ranked = (view.legal_targets || []).map(findSlot).filter(Boolean).map((slot) => {
          const range = slotRange(slot);
          let total = 0;
          let weight = 0;
          for (let number = range[0]; number <= range[1]; number += 1) {
            const available = Math.max(0, 4 - seen[number]);
            if (!available) continue;
            weight += available;
            total += available * fitScore(known, number);
          }
          return { slot, range, score: weight ? total / weight : 0 };
        }).sort((a, b) => b.score - a.score);
        summary = tr("轮到你放第 " + (view.placement + 1) + " 个标记，按下面的顺序挑目标。",
          "You are placing token " + (view.placement + 1) + " of " + view.placements + ". Work down this list.");
        ranked.slice(0, 3).forEach((entry, index) => {
          const owner = playerById(entry.slot.owner);
          const where = entry.slot.kind === "pool"
            ? tr("公共区", "the public pool")
            : tr((owner ? owner.name : "") + " 的前排第 " + (entry.slot.index + 1) + " 张",
              "card " + (entry.slot.index + 1) + " in front of " + (owner ? owner.name : ""));
          let reason;
          if (entry.slot.card.number != null) {
            reason = tr("它已经翻开，是 " + entry.slot.card.number + "，数值确定。",
              "It is already flipped and shows " + entry.slot.card.number + ", so there is no guesswork.");
          } else if (entry.range[0] === entry.range[1]) {
            reason = tr("左右的已翻牌把它夹死，只可能是 " + entry.range[0] + "。",
              "Its flipped neighbours pin it down to exactly " + entry.range[0] + ".");
          } else {
            reason = tr("按前排顺序它只可能是 " + entry.range[0] + " 到 " + entry.range[1] + "。",
              "By the row order it can only be " + entry.range[0] + " to " + entry.range[1] + ".");
          }
          if (known.length) {
            reason += tr("你手上是 " + known.join("、") + "，优先拿能和它们配对或连上的数字。",
              " You hold " + known.join(", ") + ", so favour numbers that pair or connect with them.");
          }
          items.push({
            title: tr("第 " + (index + 1) + " 选择：" + where, "Option " + (index + 1) + ": " + where),
            reason
          });
        });
        items.push({
          title: tr("标记怎么选", "Which token to spend"),
          reason: tr("普通标记会把牌翻开，你也能确切知道拿到了什么。镂空标记适合拿范围很窄的暗牌，但别用它拿公共区的牌，那会丢掉星星破平。",
            "A solid token flips the card so you know exactly what you got. Save the hollow token for a dark card with a narrow range, and keep it off the pool unless the card is worth your star.")
        });
      } else {
        const active = playerById(view.active_player);
        summary = tr((active ? active.name : "") + " 正在行动。趁这个时间整理已知信息。",
          (active ? active.name : "") + " is acting. Use the time to read the table.");
        items.push({
          title: tr("盯住被翻开的牌", "Watch every flipped card"),
          reason: tr("每翻一张，它左右两张暗牌的范围就缩小一圈，下一次轮到你时更好下手。",
            "Each flip narrows the range of its hidden neighbours, which makes your next placement sharper.")
        });
        items.push({
          title: tr("数一数还缺什么", "Count what you still need"),
          reason: tr("每个数字只有四张，别人翻开的牌越多，剩下的数字分布就越清楚。",
            "There are only four copies of each number, so every revealed card makes the remaining numbers easier to read.")
        });
        items.push({
          title: tr("留意别人的星星", "Watch the stars"),
          reason: tr("牌型打平时星星正面朝上的人排前面，用镂空标记拿公共牌的玩家会失去它。",
            "Stars break exact ties, and a player who took a pool card with the hollow token has lost theirs.")
        });
      }
    } else if (view.stage === "round_over" && view.round_result) {
      const rows = view.round_result.rows;
      const mine = self ? rows.find((row) => row.player_id === self.player_id) : null;
      summary = tr("本轮已结算。先看清楚自己的牌型和得分，再按 Next Round。",
        "The round is scored. Read your pattern and points, then press Next Round.");
      if (mine) {
        items.push({
          title: tr("你本轮是" + mine.category_zh + "，第 " + mine.place + " 名，拿 " + mine.points + " 分",
            "You made " + mine.category_en + ", placed " + mine.place + ", and took " + mine.points),
          reason: tr("总分来到 " + mine.total + "。回去对照牌型表，看看下一轮最现实的目标牌型。",
            "Your total is now " + mine.total + ". Check the hand table and decide which pattern is realistic next round.")
        });
      }
      items.push({
        title: tr("看第一名和第二名的牌型", "Compare the top two hands"),
        reason: tr("只有前两名得分，知道大家本轮做到了什么，才能判断下一轮该抢哪一段数字。",
          "Only first and second score, so knowing what everybody made tells you which numbers to chase next round.")
      });
      items.push({
        title: tr("下一轮起始标记会换人", "The start marker moves on"),
        reason: tr("起始玩家每轮顺移一位，先手后手会影响你能不能抢到最好的暗牌。",
          "The starter rotates every round, and going early or late changes which dark cards are still available.")
      });
    } else if (view.final_scores) {
      const winners = (view.winners || []).map((id) => playerById(id)).filter(Boolean);
      const names = winners.map((player) => player.name).join(" / ");
      summary = tr("四轮结束。" + (names ? "目前最高分是 " + names + "。" : ""),
        "Four rounds are done. " + (names ? "Top of the table: " + names + "." : ""));
      items.push({
        title: tr("核对每一轮的得分", "Check every round"),
        reason: tr("每格写着当轮牌型和得分，加起来应该等于总分。",
          "Each cell shows that round's hand and points, and they should add up to the total.")
      });
      items.push({
        title: tr("所有人都确认后才结束", "Everybody must confirm"),
        reason: tr("确认之后本局结束，Room Controls 里会出现 Play Again。",
          "After the last confirmation the game ends and Play Again appears in Room Controls.")
      });
    }
    return { summary, items };
  }

  function hintHTML(language) {
    const advice = buildAdvice(language);
    return '<p class="mfight-hint-summary">' + esc(advice.summary) + "</p>"
      + '<ol class="mfight-hint-list">' + advice.items.map((item) =>
        "<li><h4>" + esc(item.title) + "</h4><p>" + esc(item.reason) + "</p></li>").join("") + "</ol>";
  }

  // --- Tooltip for non-interactive icons ------------------------------------

  function tipText(key) {
    const entry = MFIGHT_TIPS[key];
    return entry ? t(entry.zh, entry.en) : "";
  }

  function hideTip() {
    window.clearTimeout(tipTimer);
    if (tipNode) tipNode.hidden = true;
  }

  function showTip(node) {
    const text = tipText(node.getAttribute("data-mfight-tip"));
    if (!text) return;
    if (!tipNode) {
      tipNode = document.createElement("div");
      tipNode.className = "mfight-tip";
      document.body.appendChild(tipNode);
    }
    tipNode.textContent = text;
    tipNode.hidden = false;
    const box = node.getBoundingClientRect();
    const width = tipNode.offsetWidth;
    const height = tipNode.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
    let top = box.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, box.top - height - 6);
    tipNode.style.left = left + "px";
    tipNode.style.top = top + "px";
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(hideTip, 3000);
  }

  // --- Actions --------------------------------------------------------------

  function send(action) {
    if (typeof window.sendAction !== "function" || !view) return;
    inFlight = true;
    window.sendAction(action);
    window.clearTimeout(inFlightTimer);
    inFlightTimer = window.setTimeout(() => {
      inFlight = false;
      render();
    }, 4000);
  }

  function toggleHandCard(cardId) {
    if (inFlight) return;
    if (setupPick.personal === cardId) setupPick.personal = null;
    else if (setupPick.pool === cardId) setupPick.pool = null;
    else if (!setupPick.personal) setupPick.personal = cardId;
    else setupPick.pool = cardId;
    render();
  }

  function confirmSetup() {
    if (inFlight || !setupPick.personal || !setupPick.pool) return;
    send({ type: "setup", turn: view.turn, personal: setupPick.personal, pool: setupPick.pool });
  }

  function sendPlace(slot) {
    if (inFlight || !slot) return;
    pendingSlot = null;
    send({ type: "place", turn: view.turn, target: slot, token: tokenChoice });
    render();
  }

  function onPanelClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !view) return;
    const tip = target.closest("[data-mfight-tip]");
    if (tip && !(explainWidget && explainWidget.isActive())) showTip(tip);
    const handCard = target.closest("[data-mfight-hand-card]");
    if (handCard) {
      toggleHandCard(handCard.getAttribute("data-mfight-hand-card"));
      return;
    }
    if (target.closest("[data-mfight-confirm-setup]")) {
      confirmSetup();
      return;
    }
    if (target.closest("[data-mfight-cancel-setup]")) {
      setupPick = { personal: null, pool: null };
      render();
      return;
    }
    const token = target.closest("[data-mfight-token]");
    if (token) {
      if (!token.disabled) {
        tokenChoice = token.getAttribute("data-mfight-token");
        pendingSlot = null;
        render();
      }
      return;
    }
    const take = target.closest("[data-mfight-take]");
    if (take) {
      sendPlace(take.getAttribute("data-mfight-take"));
      return;
    }
    if (target.closest("[data-mfight-cancel-take]")) {
      const slot = pendingSlot;
      pendingSlot = null;
      render();
      focusSlot(slot);
      return;
    }
    const slot = target.closest("[data-mfight-slot]");
    if (slot && slot.classList.contains("is-target") && !inFlight) {
      pendingSlot = slot.getAttribute("data-mfight-slot");
      render();
      return;
    }
    if (target.closest("[data-mfight-next]")) {
      if (!inFlight) send({ type: "next_round", turn: view.turn });
      return;
    }
    if (target.closest("[data-mfight-confirm-end]")) {
      if (!inFlight) send({ type: "confirm_end", turn: view.turn });
      return;
    }
    if (pendingSlot || setupPick.personal || setupPick.pool) {
      const slot = pendingSlot;
      pendingSlot = null;
      setupPick = { personal: null, pool: null };
      render();
      focusSlot(slot);
    }
  }

  // --- Shared widgets ---------------------------------------------------------

  function ensureWidgets() {
    if (!helpWidget && typeof window.obgCreateHelp === "function") {
      helpWidget = window.obgCreateHelp(MFIGHT_HELP_CONFIG);
    }
    if (!explainWidget && typeof window.obgCreateExplain === "function") {
      explainWidget = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-mfight-explain",
        explanations: MFIGHT_EXPLAIN,
        button: explainButton,
        root: () => panel,
        bypass: ["#mushroomFightHelpBtn", "#mushroomFightExplainBtn", "#mushroomFightHintBtn",
          ".obg-hint-dialog", ".obg-help-dialog"]
      });
    }
    if (!hintWidget && typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: hintButton,
        onOpen: () => {
          if (explainWidget) explainWidget.exit();
          if (helpWidget && typeof helpWidget.close === "function") helpWidget.close();
          hideTip();
        },
        render: (language) => hintHTML(language)
      });
    }
  }

  helpButton?.addEventListener("click", () => {
    ensureWidgets();
    if (helpWidget) helpWidget.open();
  });
  explainButton?.addEventListener("click", () => {
    ensureWidgets();
    if (explainWidget) explainWidget.toggle();
  });
  hintButton?.addEventListener("click", () => {
    ensureWidgets();
    if (hintWidget) hintWidget.open();
  });

  panel?.addEventListener("click", onPanelClick);
  panel?.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const node = event.target instanceof Element ? event.target.closest("[data-mfight-tip]") : null;
    if (node && !(explainWidget && explainWidget.isActive())) showTip(node);
  });
  panel?.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });

  document.addEventListener("obg:help-lang", () => render());
  document.addEventListener("keydown", (event) => {
    if (!view || event.key !== "Escape") return;
    if (explainWidget && explainWidget.isActive()) return;
    if (document.querySelector("dialog[open]")) return;
    if (pendingSlot || setupPick.personal || setupPick.pool) {
      const slot = pendingSlot;
      pendingSlot = null;
      setupPick = { personal: null, pool: null };
      render();
      focusSlot(slot);
    }
  }, true);

  function reset() {
    view = null;
    setupPick = { personal: null, pool: null };
    tokenChoice = "normal";
    pendingSlot = null;
    focusedMaskSlot = null;
    inFlight = false;
    lastSignature = "";
    lastActionKey = "";
    flashSlot = null;
    window.clearTimeout(inFlightTimer);
    window.clearTimeout(flashTimer);
    hideTip();
    if (panel) panel.innerHTML = "";
  }

  window.renderMushroomFightGameState = (data) => {
    const next = data && data.view ? data.view : data;
    if (!next || next.game_id !== GAME_ID || !Array.isArray(next.players)) return;
    const signature = [next.round, next.stage, next.turn].join("|");
    if (signature !== lastSignature) {
      inFlight = false;
      window.clearTimeout(inFlightTimer);
      if (next.stage !== "setup") setupPick = { personal: null, pool: null };
      if (next.stage !== "placing") pendingSlot = null;
    }
    lastSignature = signature;
    const actionKey = JSON.stringify(next.last_action || null);
    if (actionKey !== lastActionKey) {
      lastActionKey = actionKey;
      const target = next.last_action && next.last_action.target;
      flashSlot = target || null;
      window.clearTimeout(flashTimer);
      if (flashSlot) {
        flashTimer = window.setTimeout(() => {
          flashSlot = null;
          render();
        }, 1300);
      }
    }
    view = next;
    ensureWidgets();
    render();
  };

  window.showMushroomFightHeaderActions = (visible) => {
    if (headerActions) headerActions.style.display = visible ? "flex" : "none";
    if (!visible) reset();
  };
  window.clearMushroomFightState = reset;

  function connect() {
    if (typeof socket !== "undefined" && socket && typeof socket.on === "function") {
      socket.on("system:error", () => {
        if (!inFlight) return;
        inFlight = false;
        window.clearTimeout(inFlightTimer);
        render();
      });
    }
    if (typeof currentRoomState !== "undefined" && currentRoomState) {
      window.renderMushroomFightGameState(currentRoomState);
    }
  }

  if (document.readyState === "loading" || typeof socket === "undefined") {
    window.addEventListener("DOMContentLoaded", connect, { once: true });
  } else {
    connect();
  }
})();
