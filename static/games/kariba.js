(() => {
  "use strict";

  const GAME_ID = "kariba";
  const CHASE_THRESHOLD = 3;
  const panel = document.getElementById("karibaPanel");
  const header = document.getElementById("karibaHeaderActions");
  const configBox = document.getElementById("karibaConfigBox");
  const byId = (suffix) => document.getElementById("kariba" + suffix);

  const ANIMALS = {
    1: { zh: "老鼠", en: "Mouse", emoji: "🐭" },
    2: { zh: "狐獴", en: "Meerkat", emoji: "" },
    3: { zh: "斑马", en: "Zebra", emoji: "🦓" },
    4: { zh: "长颈鹿", en: "Giraffe", emoji: "🦒" },
    5: { zh: "鸵鸟", en: "Ostrich", emoji: "" },
    6: { zh: "猎豹", en: "Cheetah", emoji: "🐆" },
    7: { zh: "犀牛", en: "Rhino", emoji: "🦏" },
    8: { zh: "大象", en: "Elephant", emoji: "🐘" }
  };

  // Emoji cover six of the eight animals. The meerkat and the ostrich have no
  // cross-platform emoji, so they are drawn here instead.
  const SVG_ICONS = {
    2: '<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">'
      + '<path d="M12 27 C7 27 4 25 3 21" fill="none" stroke="#8a5522" stroke-width="2.4" stroke-linecap="round"/>'
      + '<path d="M12 28 C10 24 10 18 12 14 C13 11 13 9 13 8 C13 5 15 3 18 3 C21 3 23 5 23 8 C23 10 21 11 21 13 C23 17 23 24 20 28 Z" fill="#b9772f"/>'
      + '<path d="M15 28 C14 24 14 19 16 15 C17 13 19 13 20 15 C21 19 21 24 19 28 Z" fill="#f1d3a6"/>'
      + '<circle cx="15" cy="4.6" r="2" fill="#8a5522"/>'
      + '<circle cx="21.6" cy="4.6" r="2" fill="#8a5522"/>'
      + '<path d="M21 7 C25 7 27.5 8.5 27.5 10 C27.5 11.6 25 12.2 22 12.2 Z" fill="#b9772f"/>'
      + '<circle cx="26.8" cy="9.7" r="1.2" fill="#2b1c10"/>'
      + '<circle cx="20" cy="7.6" r="1.1" fill="#2b1c10"/>'
      + '<ellipse cx="14" cy="28.6" rx="3" ry="1.3" fill="#8a5522"/>'
      + '<ellipse cx="20" cy="28.6" rx="3" ry="1.3" fill="#8a5522"/>'
      + "</svg>",
    5: '<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">'
      + '<path d="M13 22 L12 30 M17 22 L18 30" fill="none" stroke="#d9915b" stroke-width="1.8" stroke-linecap="round"/>'
      + '<path d="M10 30 h4 M16 30 h4" fill="none" stroke="#d9915b" stroke-width="1.6" stroke-linecap="round"/>'
      + '<path d="M7 15 C4 13 3 16 5 18 C3 18 4 21 8 20 Z" fill="#f4eee6"/>'
      + '<ellipse cx="14" cy="18" rx="8" ry="6" fill="#3b3540"/>'
      + '<ellipse cx="13" cy="16" rx="5" ry="2.8" fill="#5a5363"/>'
      + '<path d="M20 15 C22 12 22 8 23 5.5" fill="none" stroke="#e8b7a0" stroke-width="2.6" stroke-linecap="round"/>'
      + '<circle cx="23.6" cy="4.6" r="2.6" fill="#e8b7a0"/>'
      + '<path d="M25.6 3.9 L30 5 L25.6 6.3 Z" fill="#e39a3b"/>'
      + '<circle cx="24.3" cy="4.1" r="0.8" fill="#2b1c10"/>'
      + "</svg>"
  };

  const KARIBA_EXPLAIN = {
    status: {
      zh: "Status · 状态：现在轮到谁，或者这一局是否结束。轮到你时，收起的房间控制会显示红边。",
      en: "Status: whose turn it is or whether the round is over. The collapsed room controls show a red edge on your turn."
    },
    round: {
      zh: "Round · 局数：当前是第几局。选 3 局时每局的得分会累计成总分。",
      en: "Round: which round you are in. With three rounds, every round's score adds to the total."
    },
    deck: {
      zh: "Deck(🎴) · 牌堆：还能抽的牌数。牌堆摸空后不再补牌，谁先打空手牌并结束回合，这一局就结束。",
      en: "Deck (🎴): cards left to draw. Once it is empty nobody draws, and the round ends when a player plays their last card and finishes the turn."
    },
    announce: {
      zh: "Announcement · 最新行动：上一位玩家做了什么。和你有关的条目会高亮。",
      en: "Announcement: what the last player did. Entries that involve you are highlighted."
    },
    lake: {
      zh: "Watering hole · 水潭：8 个编号位置围成一圈，编号越大越强。每种动物只待在自己编号的位置。中间显示牌堆(🎴)剩余张数。",
      en: "Watering hole: eight numbered spots in a ring, where a higher number is stronger. Each animal stays on its own number. The centre shows the deck (🎴)."
    },
    open_cards: {
      zh: "Open cards · 明牌：进阶模式下牌堆旁有 3 张明牌。补牌时可以拿明牌，也可以抽牌堆。",
      en: "Open cards: in the experienced mode three cards lie face up beside the deck. You may take them instead of drawing blind."
    },
    hand: {
      zh: "Your hand · 你的手牌：同种动物合并成一叠。点一叠，选择张数后在原地确认。点空白处取消选择。",
      en: "Your hand: matching animals are grouped. Tap a group, choose how many to play, then confirm in place. Tap empty space to cancel."
    },
    prompt: {
      zh: "Prompt · 操作提示：告诉你现在能做什么。",
      en: "Prompt: tells you what you can do right now."
    },
    final: {
      zh: "Results · 结算：每位玩家这一局收到的牌、按动物分的明细和总分。所有真人确认后才会出现 Play Again。",
      en: "Results: the cards each player collected this round, broken down by animal, plus totals. Play Again appears once every human has confirmed."
    },
    log: {
      zh: "Move log · 行动记录：按时间倒序列出本局的公开行动，和你有关的条目会高亮。",
      en: "Move log: the public actions of this round, newest first. Entries that involve you are highlighted."
    },
    player: {
      zh: "Player · 玩家：名字、手牌张数(🃏)和计分堆(🏆)张数。计分堆里的牌面朝下，别人只看得到张数。",
      en: "Player: name, cards in hand (🃏) and cards in the scoring pile (🏆). The pile is face down, so rivals only see the count."
    },
    hand_card: {
      zh: "Hand group · 手牌叠：点一下选择这种动物，再选张数。一次打多张更容易凑到 3 张，但会花掉更多手牌。",
      en: "Hand group: tap to choose this animal, then pick how many to play. Playing several at once makes three cards easier to reach but spends more of your hand."
    },
    draw_deck: {
      zh: "Deck(🎴) · 从牌堆补牌：点一下把还缺的牌一次补满。",
      en: "Deck (🎴): tap to fill the rest of your hand from the deck."
    },
    draw_open: {
      zh: "Open card · 明牌：补牌阶段可以拿走任意一张明牌。回合结束时这个位置会补上新牌。",
      en: "Open card: during your draw step you may take any open card. A new card replaces it at the end of your turn."
    },
    confirm_play: {
      zh: "Play · 确认出牌：把选中的动物牌放到对应位置。这里达到 3 张就会赶走最近的更弱动物。",
      en: "Play: place the chosen cards on their spot. Three cards there chase away the nearest weaker animal."
    },
    cancel_play: {
      zh: "Cancel · 取消：放弃这次选择，不出牌。",
      en: "Cancel: drop this selection without playing."
    },
    stepper: {
      zh: "Count · 张数：调整一次打出几张同种动物。多打可以一次凑到 3 张，少打可以留牌等下一次机会。",
      en: "Count: choose how many matching cards to play. More cards reach three at once, fewer keep a card for the next chance."
    },
    next_round: {
      zh: "Next Round · 下一局：所有真人都按过之后开始下一局，起始玩家顺延一位。",
      en: "Next Round: the next round starts once every human has pressed it, and the start player rotates."
    },
    confirm_end: {
      zh: "Confirm · 确认：确认已经看完最终结果。所有真人确认后才会解锁 Play Again。",
      en: "Confirm: acknowledge the final results. Play Again unlocks once every human has confirmed."
    },
    play_again: {
      zh: "Play Again · 再来一局：用同样的玩家和设置原地开始新比赛。",
      en: "Play Again: start a fresh match in place with the same players and settings."
    },
    spot_1: { zh: "1 号位 · 老鼠(🐭)：老鼠只能赶大象(🐘)。", en: "Spot 1 · Mouse: mice chase only the elephant." },
    spot_2: { zh: "2 号位 · 狐獴：这里凑到 3 张会赶走最近的更弱动物。", en: "Spot 2 · Meerkat: three cards here chase the nearest weaker animal." },
    spot_3: { zh: "3 号位 · 斑马(🦓)：这里凑到 3 张会赶走最近的更弱动物。", en: "Spot 3 · Zebra: three cards here chase the nearest weaker animal." },
    spot_4: { zh: "4 号位 · 长颈鹿(🦒)：这里凑到 3 张会赶走最近的更弱动物。", en: "Spot 4 · Giraffe: three cards here chase the nearest weaker animal." },
    spot_5: { zh: "5 号位 · 鸵鸟：这里凑到 3 张会赶走最近的更弱动物。", en: "Spot 5 · Ostrich: three cards here chase the nearest weaker animal." },
    spot_6: { zh: "6 号位 · 猎豹(🐆)：这里凑到 3 张会赶走最近的更弱动物。", en: "Spot 6 · Cheetah: three cards here chase the nearest weaker animal." },
    spot_7: { zh: "7 号位 · 犀牛(🦏)：这里凑到 3 张会赶走最近的更弱动物。", en: "Spot 7 · Rhino: three cards here chase the nearest weaker animal." },
    spot_8: { zh: "8 号位 · 大象(🐘)：大象只能被老鼠赶走。", en: "Spot 8 · Elephant: only mice can chase the elephant." },
    hand_1: { zh: "老鼠(🐭)：只能赶大象(🐘)。没有大象时先留在手里。", en: "Mouse: chases only the elephant. Keep it until elephants are at the lake." },
    hand_2: { zh: "狐獴：能赶走编号更小的动物。", en: "Meerkat: chases animals with a lower number." },
    hand_3: { zh: "斑马(🦓)：能赶走编号更小的动物。", en: "Zebra: chases animals with a lower number." },
    hand_4: { zh: "长颈鹿(🦒)：能赶走编号更小的动物。", en: "Giraffe: chases animals with a lower number." },
    hand_5: { zh: "鸵鸟：能赶走编号更小的动物。", en: "Ostrich: chases animals with a lower number." },
    hand_6: { zh: "猎豹(🐆)：能赶走编号更小的动物。", en: "Cheetah: chases animals with a lower number." },
    hand_7: { zh: "犀牛(🦏)：能赶走编号更小的动物。", en: "Rhino: chases animals with a lower number." },
    hand_8: { zh: "大象(🐘)：能赶走编号更小的动物，但会被老鼠赶走。", en: "Elephant: chases animals with a lower number, but mice chase it." }
  };

  const KARIBA_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "卡里巴湖 · Kariba", en: "Kariba" },
    basic: {
      win: {
        zh: "水潭边同一种动物凑到 3 张，就会赶走最近的更弱动物，并把那一堆牌收进你的计分堆(🏆)。一局结束时计分堆里牌最多的人获胜。",
        en: "When one animal reaches 3 cards at the watering hole, it chases away the nearest weaker animal and you take that whole herd into your pile (🏆). Whoever has the most cards in their pile when the round ends wins."
      },
      turn: {
        zh: "轮到你时，打出 1 张或多张同种动物牌，放到它的编号位置，然后把手里补到 5 张。",
        en: "On your turn, play 1 or more cards of a single animal onto its numbered spot, then refill your hand to 5 cards."
      },
      key: {
        zh: "先看哪一堆最值钱，再决定什么时候凑第 3 张。别随手把第 2 张放在大堆上面，那通常是在替下一个人攒分。",
        en: "Look at which herd is worth taking before you commit your third card. Dropping a second card above a big herd usually scores for the next player instead."
      }
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标与准备", en: "Goal and setup" },
        html: {
          zh: "<p>2 到 4 人。牌共 64 张，8 种动物各 8 张，编号 1 到 8，编号越大越强。</p>"
            + "<table class='kariba-help-table'><thead><tr><th>编号</th><th>动物</th><th>能赶走谁</th></tr></thead><tbody>"
            + "<tr><td>1</td><td>老鼠(🐭)</td><td>只能赶大象(🐘)</td></tr>"
            + "<tr><td>2</td><td>狐獴</td><td>编号更小的动物</td></tr>"
            + "<tr><td>3</td><td>斑马(🦓)</td><td>编号更小的动物</td></tr>"
            + "<tr><td>4</td><td>长颈鹿(🦒)</td><td>编号更小的动物</td></tr>"
            + "<tr><td>5</td><td>鸵鸟</td><td>编号更小的动物</td></tr>"
            + "<tr><td>6</td><td>猎豹(🐆)</td><td>编号更小的动物</td></tr>"
            + "<tr><td>7</td><td>犀牛(🦏)</td><td>编号更小的动物</td></tr>"
            + "<tr><td>8</td><td>大象(🐘)</td><td>编号更小的动物</td></tr></tbody></table>"
            + "<p>狐獴和鸵鸟没有通用的表情符号，游戏里用自绘的小图标表示。</p>"
            + "<p>开局每人 5 张手牌，其余组成牌堆(🎴)放在水潭中央。按座位顺序轮流行动。</p>",
          en: "<p>For 2 to 4 players. The deck has 64 cards: eight each of eight animals, numbered 1 to 8, where a higher number is stronger.</p>"
            + "<table class='kariba-help-table'><thead><tr><th>No.</th><th>Animal</th><th>Chases</th></tr></thead><tbody>"
            + "<tr><td>1</td><td>Mouse(🐭)</td><td>Only the elephant(🐘)</td></tr>"
            + "<tr><td>2</td><td>Meerkat</td><td>Any lower number</td></tr>"
            + "<tr><td>3</td><td>Zebra(🦓)</td><td>Any lower number</td></tr>"
            + "<tr><td>4</td><td>Giraffe(🦒)</td><td>Any lower number</td></tr>"
            + "<tr><td>5</td><td>Ostrich</td><td>Any lower number</td></tr>"
            + "<tr><td>6</td><td>Cheetah(🐆)</td><td>Any lower number</td></tr>"
            + "<tr><td>7</td><td>Rhino(🦏)</td><td>Any lower number</td></tr>"
            + "<tr><td>8</td><td>Elephant(🐘)</td><td>Any lower number</td></tr></tbody></table>"
            + "<p>The meerkat and the ostrich have no cross-platform emoji, so the game draws its own small icons for them.</p>"
            + "<p>Everyone starts with 5 cards and the rest forms the deck(🎴) in the middle of the lake. Turns follow seat order.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Your turn" },
        html: {
          zh: "<p>1. 从手里打出 1 张或多张同种动物牌，放到对应编号的位置。</p>"
            + "<p>2. 如果这个位置现在有 3 张或更多，这种动物会赶走最近的更弱动物，你把那一堆牌全部收进计分堆(🏆)。</p>"
            + "<p>3. 从牌堆(🎴)补牌到手牌回到 5 张，然后轮到下一位。</p>"
            + "<p>一个回合只打一种动物，可以一次打多张。一次打多张能稳稳凑到 3 张，分开打则可能被对手抢先触发。</p>",
          en: "<p>1. Play 1 or more cards of one animal from your hand onto its numbered spot.</p>"
            + "<p>2. If that spot now holds 3 or more cards, the herd chases the nearest weaker animal and you take all of those cards into your pile(🏆).</p>"
            + "<p>3. Draw from the deck(🎴) until your hand is back to 5 cards, then play passes on.</p>"
            + "<p>You play only one animal per turn, but you may play several of it. Several at once reach three safely, while splitting them lets a rival trigger first.</p>"
        }
      },
      {
        id: "chase",
        label: { zh: "驱逐规则", en: "Chasing" },
        html: {
          zh: "<p><strong>最近的更弱动物</strong>是指编号比你小、离你最近、并且有牌的位置。中间的位置空着也没关系，会一直往下找。</p>"
            + "<p class='kariba-rule-example'>例：7 号位有 2 张犀牛(🦏)，你再打 2 张凑到 4 张。6 号和 5 号是空的，4 号位有 2 张长颈鹿(🦒)，你就收走这 2 张长颈鹿。</p>"
            + "<p><strong>老鼠(🐭)例外</strong>：老鼠只能赶大象(🐘)，赶不了别的动物。大象也只能被老鼠赶走。</p>"
            + "<p><strong>已经 3 张以上</strong>的位置，再补 1 张同种动物同样会触发驱逐，赶走当时最近的更弱动物。</p>"
            + "<p>如果下面没有任何更弱的动物，这次驱逐什么也拿不到。赶走动物的那一堆会留在原位，它自己也可能成为别人的目标。</p>",
          en: "<p><strong>The nearest weaker animal</strong> is the closest occupied spot with a lower number. Empty spots in between are skipped.</p>"
            + "<p class='kariba-rule-example'>Example: spot 7 holds 2 rhino(🦏) and you add 2 more for 4. Spots 6 and 5 are empty and spot 4 holds 2 giraffe(🦒), so you take those 2 giraffes.</p>"
            + "<p><strong>The mouse(🐭) is the exception</strong>: it chases only the elephant(🐘) and nothing else. The elephant can only be chased by mice.</p>"
            + "<p>A spot that already holds <strong>3 or more</strong> still triggers when you add another card of the same animal. It chases whichever weaker herd is nearest at that moment.</p>"
            + "<p>If no weaker animal is present, the chase takes nothing. The chasing herd stays on its spot, where it can become a target itself.</p>"
        }
      },
      {
        id: "ending",
        label: { zh: "结束与计分", en: "End and scoring" },
        html: {
          zh: "<p>牌堆(🎴)摸空后照常出牌，只是不再补牌。当有玩家打出最后一张手牌并结束回合时，这一局立刻结束。</p>"
            + "<p>每人计分堆(🏆)里有几张牌就得几分，留在手里和水潭边的牌都不算。最多的人获胜，平手则并列获胜。</p>"
            + "<p>规则建议打 3 局并把每局得分相加。开局前可以在 Room Control 里把 Rounds 设为 3。</p>",
          en: "<p>When the deck(🎴) is empty, play continues without drawing. The round ends the moment a player plays their last card and finishes their turn.</p>"
            + "<p>Each card in your pile(🏆) scores one point. Cards left in hands or at the lake score nothing. The most cards wins, and a tie is shared.</p>"
            + "<p>The rulebook suggests three rounds with the scores added up. Set Rounds to 3 in Room Control before starting.</p>"
        }
      },
      {
        id: "variant",
        label: { zh: "进阶变体", en: "Experienced mode" },
        html: {
          zh: "<p>在 Room Control 勾选 Experienced mode 后，牌堆旁会翻开 3 张明牌。</p>"
            + "<p>出完牌进入补牌阶段时，你可以从牌堆(🎴)抽，也可以点明牌拿走。拿走的明牌会在回合结束时补上新牌。</p>"
            + "<p>明牌让你更有把握凑齐想要的那一种动物，其余规则都不变。</p>",
          en: "<p>Tick Experienced mode in Room Control to reveal 3 open cards beside the deck.</p>"
            + "<p>After you play, your draw step lets you take from the deck(🎴) or tap an open card. Any open card you take is replaced at the end of your turn.</p>"
            + "<p>Open cards make it easier to find the animal you need. Every other rule stays the same.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Online notes" },
        html: {
          zh: "<p>点手牌里的一叠动物，在弹出的蒙版里用加减号选张数，看清效果后按 Play 确认，按 Cancel 或点空白处取消。</p>"
            + "<p>也可以直接点水潭上有手牌的位置来选择。轮到你时，收起的房间控制会显示红边。</p>"
            + "<p>对手的手牌内容是隐藏的，只显示张数。AI 只看自己的手牌和桌面上的公开信息。</p>",
          en: "<p>Tap an animal group in your hand, pick how many to play in the overlay, check the effect, then press Play. Press Cancel or tap empty space to back out.</p>"
            + "<p>You can also tap a spot on the lake that matches a card you hold. The collapsed room controls show a red edge on your turn.</p>"
            + "<p>Opponents' hands are hidden and only their card counts are shown. The AI reads only its own hand and public table information.</p>"
        }
      }
    ]
  };

  let view = null;
  let pending = null;
  let sending = false;
  let sendTimer = null;
  let tipTimer = null;
  let configSignature = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value != null) node.textContent = value;
    return node;
  }
  function text(suffix, value) {
    const node = byId(suffix);
    if (node) node.textContent = value;
  }
  // Titles stay on one line: shrink the font until the label fits, then let
  // the CSS ellipsis trim whatever is still too long.
  function fitLabel(node, minPx = 10.5) {
    if (!node || !node.clientWidth) return; // hidden: nothing to measure yet
    node.style.fontSize = "";
    let size = parseFloat(getComputedStyle(node).fontSize) || 13;
    node.style.fontSize = size + "px";
    while (size > minPx && node.scrollWidth > node.clientWidth + 1) {
      size -= 0.5;
      node.style.fontSize = size + "px";
    }
  }
  function fitTitles() {
    panel.querySelectorAll(".kariba-name, .kariba-final-heading strong").forEach((node) => fitLabel(node));
    const heading = panel.closest(".game-panel")?.querySelector(".game-panel-title h2");
    if (heading) fitLabel(heading, 14);
  }
  let fitFrame = 0;
  function scheduleFit() {
    if (fitFrame || typeof requestAnimationFrame !== "function") return;
    fitFrame = requestAnimationFrame(() => { fitFrame = 0; fitTitles(); });
  }
  function lang() {
    try {
      return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
    } catch (error) {
      return "zh";
    }
  }
  const say = (zh, en) => (lang() === "en" ? en : zh);
  function connected() {
    return typeof socket !== "undefined" && Boolean(socket && socket.connected);
  }
  function animalName(animal) {
    return ANIMALS[animal] ? ANIMALS[animal].en : "Animal " + animal;
  }
  function animalZh(animal) {
    return ANIMALS[animal] ? ANIMALS[animal].zh : String(animal);
  }
  function animalText(animal) {
    const info = ANIMALS[animal] || {};
    return (info.en || String(animal)) + (info.emoji ? " " + info.emoji : "");
  }
  function animalLabel(animal) {
    if (lang() === "en") return animalText(animal);
    const info = ANIMALS[animal] || {};
    return (info.zh || String(animal)) + (info.emoji ? " " + info.emoji : "");
  }
  function iconNode(animal, className) {
    const info = ANIMALS[animal] || {};
    if (info.emoji) return element("span", className, info.emoji);
    const node = element("span", className + " kariba-svg");
    node.setAttribute("aria-hidden", "true");
    node.innerHTML = SVG_ICONS[animal] || "";
    return node;
  }
  function spotOf(animal) {
    return (view?.stacks || []).find((spot) => spot.animal === animal) || { animal, count: 0, target: null };
  }
  function playerRow(playerId) {
    return (view?.players || []).find((player) => player.player_id === playerId) || null;
  }
  function playerName(playerId) {
    return playerRow(playerId)?.name || playerId || "—";
  }
  function handGroups() {
    const counts = new Map();
    (view?.your_hand || []).forEach((card) => counts.set(card.animal, (counts.get(card.animal) || 0) + 1));
    return Array.from(counts.entries())
      .sort((first, second) => first[0] - second[0])
      .map(([animal, count]) => ({ animal, count }));
  }
  function heldCount(animal) {
    return handGroups().find((group) => group.animal === animal)?.count || 0;
  }
  function playOption(animal) {
    return (view?.options?.plays || []).find((entry) => entry.animal === animal) || null;
  }
  function previewFor(animal, count) {
    const option = playOption(animal);
    return option ? option.previews.find((entry) => entry.count === count) || null : null;
  }
  function can(kind) {
    return !sending && Boolean(view) && view.legal_actions.includes(kind) && connected();
  }
  function yourTurn() {
    return Boolean(view) && view.phase === "playing" && view.current_turn === view.you;
  }
  function canAct() {
    return yourTurn() && !sending && connected();
  }
  function inDrawStep() {
    return yourTurn() && view.turn_step === "draw";
  }
  function withTip(node, message, key) {
    node.dataset.karibaTip = message;
    node.tabIndex = 0;
    if (key) node.dataset.karibaExplain = key;
    return node;
  }

  /* ---------------- tooltip ---------------- */
  function hideTip() {
    clearTimeout(tipTimer);
    byId("Tooltip")?.classList.add("hidden");
  }
  function showTip(target, autoHide) {
    if (!target || explainWidget?.isActive() || helpWidget?.isOpen() || hintWidget?.isOpen()) return;
    const message = target.dataset.karibaTip;
    if (!message) return;
    const tooltip = byId("Tooltip");
    if (!tooltip) return;
    clearTimeout(tipTimer);
    tooltip.textContent = message;
    tooltip.classList.remove("hidden");
    const rect = target.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, innerWidth - box.width - 12));
    const top = rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7);
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }

  /* ---------------- actions ---------------- */
  function send(action) {
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => { sending = false; render(); }, 2500);
    pending = null;
    hideTip();
    render();
    sendAction(action);
  }
  function defaultCount(animal) {
    const option = playOption(animal);
    if (!option) return 1;
    const trigger = option.previews.find((entry) => entry.triggers);
    return trigger ? trigger.count : 1;
  }
  function selectAnimal(animal) {
    if (!canAct() || !playOption(animal)) return;
    pending = { animal, count: defaultCount(animal) };
    hideTip();
    render();
  }
  function stepCount(delta) {
    if (!pending) return;
    const option = playOption(pending.animal);
    if (!option) return;
    pending.count = Math.max(1, Math.min(option.held, pending.count + delta));
    render();
  }
  function confirmPending() {
    if (!pending || !canAct()) return;
    send({ type: "play", animal: pending.animal, count: pending.count });
  }
  function previewText(animal, count) {
    const option = playOption(animal);
    const preview = previewFor(animal, count);
    if (!option || !preview) return "";
    let line = "Spot " + animal + ": " + option.stack + " + " + count + " = " + preview.stack_after + " cards. ";
    if (!preview.triggers) {
      line += (CHASE_THRESHOLD - preview.stack_after) + " more to chase.";
    } else if (preview.target == null) {
      line += animal === 1 ? "No elephant to chase." : "No weaker animal at the lake.";
    } else {
      line += "Chases " + animalText(preview.target) + " and takes " + preview.gain
        + (preview.gain === 1 ? " card." : " cards.");
    }
    return line;
  }

  /* ---------------- explain text that follows the table ---------------- */
  function spotExplanation(spot) {
    const animal = spot.animal;
    const ruleZh = animal === 1
      ? "老鼠(🐭)只能赶大象(🐘)，赶不了别的动物。"
      : "这里凑到 3 张就会赶走最近的更弱动物，也就是编号更小、离这里最近、并且有牌的位置。";
    const ruleEn = animal === 1
      ? "Mice chase only the elephant and nothing else."
      : "Three cards here chase the nearest weaker animal: the closest occupied spot with a lower number.";
    let stateZh = "现在有 " + spot.count + " 张。";
    let stateEn = "It now holds " + spot.count + (spot.count === 1 ? " card." : " cards.");
    if (spot.count >= CHASE_THRESHOLD - 1 && spot.target != null) {
      const victim = spotOf(spot.target);
      stateZh += "再凑到 3 张会赶走 " + animalZh(spot.target) + "（" + victim.count + " 张）。";
      stateEn += " Reaching three chases the " + animalName(spot.target) + " (" + victim.count + ").";
    } else if (spot.count >= CHASE_THRESHOLD) {
      stateZh += animal === 1 ? "现在没有大象可赶。" : "现在下面没有更弱的动物可赶。";
      stateEn += animal === 1 ? "No elephant is present to chase." : "No weaker animal is present to chase.";
    }
    return {
      zh: spot.animal + " 号位 · " + animalZh(animal) + "：" + ruleZh + stateZh,
      en: "Spot " + animal + " · " + animalName(animal) + ": " + ruleEn + " " + stateEn
    };
  }
  function handExplanation(group) {
    const option = playOption(group.animal);
    const base = KARIBA_EXPLAIN["hand_" + group.animal];
    const fallback = { zh: "手牌：" + animalZh(group.animal) + "。", en: "Hand: " + animalName(group.animal) + "." };
    const text = base || fallback;
    if (!option) return text;
    const best = option.previews[option.previews.length - 1];
    return {
      zh: text.zh + " 你手里有 " + group.count + " 张，位置已有 " + option.stack + " 张。一次全打会变成 "
        + best.stack_after + " 张" + (best.triggers ? "并触发驱逐。" : "，还不到 3 张。"),
      en: text.en + " You hold " + group.count + " and the spot has " + option.stack + ". Playing them all makes "
        + best.stack_after + (best.triggers ? " and triggers a chase." : ", still short of three.")
    };
  }
  function refreshExplain() {
    if (!view) return;
    (view.stacks || []).forEach((spot) => { KARIBA_EXPLAIN["spot_" + spot.animal] = spotExplanation(spot); });
    handGroups().forEach((group) => { KARIBA_EXPLAIN["hand_" + group.animal] = handExplanation(group); });
    explainWidget?.refresh();
  }

  /* ---------------- rendering ---------------- */
  function spotState(spot) {
    if (spot.count === 0) return "Empty";
    if (spot.count === 1) return "";
    if (spot.count === CHASE_THRESHOLD - 1) return "1 more to chase";
    return spot.target == null ? "No target" : "Chases " + animalName(spot.target);
  }
  function spotTip(spot) {
    const name = animalLabel(spot.animal);
    const count = spot.count;
    if (spot.animal === 1) {
      return say(
        "1 号位 " + name + "：现在 " + count + " 张。老鼠只能赶大象(🐘)，凑到 3 张才触发。",
        "Spot 1 " + name + ": " + count + " card" + (count === 1 ? "" : "s") + " here. Mice chase only the elephant, and need three cards."
      );
    }
    let line = say(
      spot.animal + " 号位 " + name + "：现在 " + count + " 张。凑到 3 张会赶走最近的更弱动物。",
      "Spot " + spot.animal + " " + name + ": " + count + " card" + (count === 1 ? "" : "s") + " here. Three cards chase the nearest weaker animal."
    );
    if (count >= CHASE_THRESHOLD - 1 && spot.target != null) {
      line += " " + say(
        "现在触发会赶走 " + animalLabel(spot.target) + "（" + spotOf(spot.target).count + " 张）。",
        "A chase now would take the " + animalLabel(spot.target) + " (" + spotOf(spot.target).count + ")."
      );
    }
    return line;
  }
  function renderSpot(spot) {
    const animal = spot.animal;
    const node = element("button", "kariba-spot kariba-a" + animal);
    node.type = "button";
    node.dataset.karibaAnimal = String(animal);
    node.dataset.karibaExplain = "spot_" + animal;
    node.dataset.karibaTip = spotTip(spot);
    node.style.gridArea = "s" + animal;
    node.classList.toggle("is-empty", spot.count === 0);
    node.classList.toggle("is-close", spot.count === CHASE_THRESHOLD - 1);
    node.classList.toggle("is-herd", spot.count >= CHASE_THRESHOLD);
    const playable = canAct() && heldCount(animal) > 0;
    node.classList.toggle("is-playable", playable);
    node.setAttribute("aria-disabled", String(!playable));
    node.setAttribute("aria-label", "Spot " + animal + " " + animalName(animal) + " " + spot.count);
    if (pending && pending.animal === animal) node.classList.add("is-chaser");
    if (pending) {
      const preview = previewFor(pending.animal, pending.count);
      if (preview && preview.target === animal) {
        node.classList.add("is-target");
        node.append(element("span", "kariba-spot-gain", "−" + preview.gain));
      }
    }
    node.append(element("span", "kariba-spot-num", String(animal)));
    node.append(element("span", "kariba-spot-count", "×" + spot.count));
    node.append(iconNode(animal, "kariba-spot-icon"));
    node.append(element("span", "kariba-spot-name", animalName(animal)));
    const pips = element("span", "kariba-pips");
    for (let index = 0; index < Math.min(spot.count, 8); index += 1) pips.append(element("span", "kariba-pip"));
    node.append(pips);
    node.append(element("span", "kariba-spot-state", spotState(spot)));
    return node;
  }
  function renderLake() {
    const lake = element("div", "kariba-lake");
    lake.append(element("span", "kariba-lake-deck", "🎴 " + view.deck_count));
    lake.append(element("span", "", "deck"));
    lake.append(element("span", "kariba-lake-rule", "3+ chases the nearest lower"));
    return lake;
  }
  function renderRing() {
    const ring = byId("Ring");
    const scrollTop = ring.scrollTop;
    ring.replaceChildren();
    (view.stacks || []).forEach((spot) => ring.append(renderSpot(spot)));
    ring.append(renderLake());
    ring.scrollTop = scrollTop;
  }
  function drawTip(animal) {
    return say(
      "明牌 " + animalLabel(animal) + "：补牌阶段点它就能拿到手。",
      "Open card " + animalLabel(animal) + ": tap it during your draw step to take it."
    );
  }
  function renderDraw() {
    const section = byId("DrawSection");
    const enabled = Boolean(view.config.open_draw) && view.phase === "playing";
    section.classList.toggle("hidden", !enabled);
    section.replaceChildren();
    if (!enabled) return;
    const active = inDrawStep();
    section.classList.toggle("is-active", active);
    const heading = element("div", "kariba-section-heading");
    heading.append(element("h3", "", active ? "Draw up to 5" : "Open cards"));
    heading.append(element("span", "kariba-spot-state", active ? "Tap an open card or the deck" : "Available on your draw step"));
    section.append(heading);
    const row = element("div", "kariba-draw-row");
    (view.open_cards || []).forEach((card, slot) => {
      if (!card) {
        const empty = element("button", "kariba-draw-card is-taken", "Taken");
        empty.type = "button";
        empty.disabled = true;
        row.append(empty);
        return;
      }
      const button = element("button", "kariba-draw-card kariba-a" + card.animal);
      button.type = "button";
      button.dataset.karibaOpen = String(slot);
      button.dataset.karibaExplain = "draw_open";
      button.dataset.karibaTip = drawTip(card.animal);
      button.setAttribute("aria-disabled", String(!can("draw_open")));
      button.append(element("span", "kariba-draw-num", String(card.animal)));
      button.append(iconNode(card.animal, "kariba-draw-icon"));
      button.append(element("span", "kariba-draw-name", animalName(card.animal)));
      row.append(button);
    });
    const deck = element("button", "kariba-draw-deck");
    deck.type = "button";
    deck.dataset.karibaDeck = "1";
    deck.dataset.karibaExplain = "draw_deck";
    deck.dataset.karibaTip = say(
      "牌堆(🎴)：还剩 " + view.deck_count + " 张。补牌阶段点它，把缺的牌一次补满。",
      "Deck(🎴): " + view.deck_count + " left. Tap it during your draw step to fill the rest of your hand."
    );
    deck.setAttribute("aria-disabled", String(!can("draw_deck")));
    deck.append(element("span", "kariba-draw-deck-label", "🎴"));
    deck.append(element("span", "kariba-draw-name", "Deck " + view.deck_count));
    row.append(deck);
    section.append(row);
  }
  function statChip(icon, value, tipText) {
    const chip = element("span", "kariba-stat");
    chip.append(element("span", "", icon), element("strong", "", String(value)));
    chip.dataset.karibaTip = tipText;
    chip.tabIndex = 0;
    return chip;
  }
  function renderPlayers() {
    const box = byId("Players");
    box.replaceChildren();
    (view.players || []).forEach((player, seatIndex) => {
      const node = element("article", "kariba-player kariba-seat-" + (seatIndex % 4));
      node.dataset.karibaExplain = "player";
      node.dataset.karibaTip = player.name + ": " + player.pile_count + " collected, " + player.hand_count + " in hand";
      node.classList.toggle("is-current", view.phase === "playing" && player.player_id === view.current_turn);
      node.classList.toggle("is-you", player.player_id === view.you);
      const heading = element("div", "kariba-player-heading");
      heading.append(element("span", "kariba-marker"));
      heading.append(element("strong", "kariba-name", player.name));
      const badges = element("div", "kariba-badges");
      if (player.player_id === view.you) badges.append(element("span", "kariba-badge-you", "You"));
      if (player.is_bot) badges.append(element("span", "", "Bot"));
      if (view.phase === "playing" && player.player_id === view.current_turn) {
        badges.append(element("span", "kariba-turn-badge", "Turn"));
      }
      if (view.winner_ids.includes(player.player_id)) badges.append(element("span", "", "🏆"));
      heading.append(badges);
      node.append(heading);
      const stats = element("div", "kariba-player-stats");
      stats.append(statChip("🏆", player.pile_count, "Scoring pile 🏆: cards chased away this round. Face down, so only the count is public."));
      stats.append(statChip("🃏", player.hand_count, "Hand size 🃏: opponents' cards are hidden."));
      if (view.config.rounds > 1) {
        stats.append(statChip("Σ", player.total_score, "Total across finished rounds."));
      }
      node.append(stats);
      box.append(node);
    });
    // Fit only after every card is in the grid: auto-fit collapses empty
    // tracks, so the first card spans the whole row until siblings exist.
    fitTitles();
  }
  function renderHand() {
    const box = byId("Hand");
    box.replaceChildren();
    const groups = handGroups();
    if (!groups.length) {
      box.append(element("div", "kariba-pile-empty", "No cards in hand"));
      return;
    }
    groups.forEach(({ animal, count }) => {
      const button = element("button", "kariba-hand-card kariba-a" + animal);
      button.type = "button";
      button.dataset.karibaHand = String(animal);
      button.dataset.karibaExplain = "hand_" + animal;
      button.setAttribute("aria-label", animalText(animal) + " ×" + count);
      button.disabled = !canAct();
      if (pending && pending.animal === animal) button.classList.add("is-selected");
      button.append(element("span", "kariba-hand-num", String(animal)));
      button.append(element("span", "kariba-hand-count", "×" + count));
      button.append(iconNode(animal, "kariba-hand-icon"));
      button.append(element("span", "kariba-hand-name", animalName(animal)));
      box.append(button);
    });
  }
  function renderPending() {
    panel.querySelectorAll(".kariba-mask").forEach((node) => node.remove());
    if (!pending || !canAct()) return;
    const option = playOption(pending.animal);
    const section = byId("HandSection");
    if (!option || !section) { pending = null; return; }
    pending.count = Math.max(1, Math.min(pending.count, option.held));
    const mask = element("div", "kariba-mask");
    mask.append(element("p", "kariba-mask-title", "Play " + animalText(pending.animal) + " ×" + pending.count));
    if (option.held > 1) {
      const stepper = element("div", "kariba-stepper");
      stepper.dataset.karibaExplain = "stepper";
      const minus = element("button", "", "−");
      minus.type = "button";
      minus.dataset.karibaStep = "-1";
      minus.disabled = pending.count <= 1;
      const plus = element("button", "", "+");
      plus.type = "button";
      plus.dataset.karibaStep = "1";
      plus.disabled = pending.count >= option.held;
      stepper.append(minus, element("span", "kariba-stepper-value", String(pending.count)), plus);
      mask.append(stepper);
    }
    mask.append(element("p", "kariba-mask-effect", previewText(pending.animal, pending.count)));
    const actions = element("div", "kariba-mask-actions");
    const confirm = element("button", "kariba-confirm", "Play");
    confirm.type = "button";
    confirm.dataset.karibaMask = "confirm";
    confirm.dataset.karibaExplain = "confirm_play";
    const cancel = element("button", "kariba-cancel", "Cancel");
    cancel.type = "button";
    cancel.dataset.karibaMask = "cancel";
    cancel.dataset.karibaExplain = "cancel_play";
    actions.append(confirm, cancel);
    mask.append(actions);
    section.append(mask);
  }
  function describeLog(entry) {
    const name = playerName(entry.player_id);
    switch (entry.kind) {
      case "play": {
        let line = name + " played " + entry.count + " × " + animalText(entry.animal);
        if (entry.scare) {
          line += " and chased " + animalText(entry.scare.target) + " for " + entry.scare.taken
            + (entry.scare.taken === 1 ? " card." : " cards.");
        } else {
          line += ".";
        }
        return line;
      }
      case "draw":
        return entry.source === "open"
          ? name + " took the open " + animalText(entry.animal) + "."
          : name + " drew " + entry.count + " from the deck.";
      case "round_over":
        return "Round " + entry.round + " is over.";
      case "next_round":
        return "Round " + entry.round + " starts with " + playerName(entry.starter) + ".";
      case "game_over":
        return "Game over. " + (entry.winner_ids || []).map(playerName).join(" & ") + " won.";
      default:
        return "";
    }
  }
  function involvesYou(entry) {
    return entry.player_id === view.you || entry.starter === view.you
      || (entry.winner_ids || []).includes(view.you);
  }
  function renderLog() {
    const entries = (view.log || []).filter((entry) => describeLog(entry));
    const announce = byId("Announce");
    const latest = entries[entries.length - 1];
    announce.textContent = latest ? describeLog(latest) : "";
    announce.classList.toggle("hidden", !latest);
    announce.classList.toggle("is-mine", Boolean(latest && involvesYou(latest)));
    const log = byId("Log");
    const previousScroll = log.scrollTop;
    log.replaceChildren();
    text("LogCount", entries.length ? "(" + entries.length + ")" : "");
    if (!entries.length) log.append(element("li", "", "No moves yet."));
    entries.slice().reverse().forEach((entry) => {
      log.append(element("li", involvesYou(entry) ? "is-mine" : "", describeLog(entry)));
    });
    log.scrollTop = previousScroll;
  }
  function promptText() {
    if (!view) return "Waiting for the first deal.";
    if (view.phase === "game_over") return "Game over. Review the final results below.";
    if (view.phase === "round_over") return "Round over. Press Next Round when everyone is ready.";
    if (!playerRow(view.you)) return "You are spectating this table.";
    if (!yourTurn()) return "Waiting for " + playerName(view.current_turn) + "…";
    if (!connected()) return "Connection lost. Use Reconnect to rejoin.";
    if (sending) return "Sending your move…";
    if (view.turn_step === "draw") {
      const need = view.options?.need || 0;
      return "Draw " + need + " more: tap an open card or the deck.";
    }
    if (pending) return previewText(pending.animal, pending.count) + " Press Play to confirm.";
    return "Your turn: tap an animal to play one or more of its cards.";
  }
  function addStat(list, label, value) {
    const item = element("div", "");
    item.append(element("dt", "", label), element("dd", "", value));
    list.append(item);
  }
  function renderFinal() {
    const box = byId("Final");
    box.replaceChildren();
    const summary = view.summary;
    if (!summary) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    const roundOver = summary.phase === "round_over";
    const winners = summary.rows.filter((row) => row.is_winner).map((row) => row.name);
    box.append(element("h3", "kariba-final-title", roundOver
      ? "Round " + summary.round + " results"
      : "🏆 " + (winners.length > 1 ? winners.join(" & ") + " share the win" : winners[0] + " wins")));
    box.append(element("p", "kariba-final-reason", roundOver
      ? "The next round starts once every human player presses Next Round."
      : (summary.rounds > 1 ? "Final totals across " + summary.rounds + " rounds." : "Final results.")));
    const rows = element("div", "kariba-final-rows");
    summary.rows.forEach((row) => {
      const card = element("div", "kariba-final-row" + (row.is_winner ? " is-winner" : ""));
      const heading = element("div", "kariba-final-heading");
      heading.append(element("strong", "", (row.is_winner ? "🏆 " : "") + row.name));
      heading.append(element("span", "kariba-final-score", row.pile_count + (row.pile_count === 1 ? " card" : " cards")));
      card.append(heading);
      const pile = element("div", "kariba-final-pile");
      const entries = Object.entries(row.pile || {}).sort((first, second) => Number(first[0]) - Number(second[0]));
      if (!entries.length) pile.append(element("span", "kariba-pile-empty", "Nothing collected this round"));
      entries.forEach(([animal, count]) => {
        const chip = element("span", "kariba-pile-chip kariba-a" + animal);
        chip.append(iconNode(Number(animal), "kariba-chip-icon"), element("span", "", "×" + count));
        pile.append(chip);
      });
      card.append(pile);
      const stats = element("dl", "kariba-final-stats");
      if (summary.rounds > 1) addStat(stats, "Round scores", (row.round_scores || []).join(" + "));
      addStat(stats, summary.rounds > 1 ? "Total" : "Score", String(row.total));
      addStat(stats, "Cards played", String(row.stats?.cards_played ?? 0));
      addStat(stats, "Chases", String(row.stats?.captures ?? 0));
      card.append(stats);
      rows.append(card);
    });
    box.append(rows);
    const humans = (view.players || []).filter((player) => !player.is_bot);
    const readyCount = humans.filter((player) => view.ready.includes(player.player_id)).length;
    const actions = element("div", "kariba-final-actions");
    if (roundOver) {
      actions.append(element("span", "kariba-final-ready",
        humans.length ? readyCount + " / " + humans.length + " ready" : "Starting the next round…"));
      const next = element("button", "kariba-final-go", view.ready.includes(view.you) ? "Ready ✓" : "Next Round");
      next.type = "button";
      next.dataset.karibaExplain = "next_round";
      next.dataset.karibaAction = "next_round";
      next.disabled = !can("next_round");
      actions.append(next);
    } else {
      actions.append(element("span", "kariba-final-ready",
        humans.length ? readyCount + " / " + humans.length + " confirmed" : "No human players"));
      const confirm = element("button", "", view.ready.includes(view.you) ? "Confirmed ✓" : "Confirm");
      confirm.type = "button";
      confirm.dataset.karibaExplain = "confirm_end";
      confirm.dataset.karibaAction = "confirm_end";
      confirm.disabled = !can("confirm_end");
      const again = element("button", "kariba-final-go", "Play Again");
      again.type = "button";
      again.dataset.karibaExplain = "play_again";
      again.dataset.karibaAction = "play_again";
      again.disabled = !can("play_again");
      actions.append(confirm, again);
    }
    box.append(actions);
    box.querySelectorAll(".kariba-final-heading strong").forEach((node) => fitLabel(node));
  }
  function render() {
    if (!view) return;
    const playing = view.phase === "playing";
    const mine = Boolean(playerRow(view.you));
    panel.classList.toggle("is-your-turn", yourTurn());
    panel.classList.toggle("is-playing", playing);
    panel.classList.toggle("is-ended", !playing);
    panel.classList.toggle("is-spectator", !mine);
    text("Status", view.game_over ? "Game over"
      : view.phase === "round_over" ? "Round " + view.round + " over"
      : yourTurn() ? "Your turn" : "Waiting for " + playerName(view.current_turn));
    const roundNode = byId("Round");
    roundNode.textContent = "Round " + view.round + " / " + view.config.rounds;
    roundNode.dataset.karibaTip = "Round " + view.round + " of " + view.config.rounds
      + (view.config.rounds > 1 ? ". Scores from every round add up." : ".");
    const deckNode = byId("Deck");
    deckNode.textContent = "🎴 " + view.deck_count;
    deckNode.dataset.karibaTip = "Deck: " + view.deck_count + " cards left. Once it is empty nobody draws.";
    renderRing();
    renderDraw();
    renderPlayers();
    byId("HandSection").classList.toggle("hidden", !mine || !playing);
    if (mine && playing) {
      text("HandTitle", "Your hand · " + view.your_hand.length + (view.your_hand.length === 1 ? " card" : " cards"));
      renderHand();
    }
    text("Prompt", promptText());
    renderFinal();
    renderLog();
    renderPending();
    refreshExplain();
    document.getElementById("roomControlsPanel")?.classList.toggle("kariba-turn", yourTurn() && connected());
    scheduleFit();
  }

  /* ---------------- help, explain, hint ---------------- */
  function hintMarkup(language) {
    if (typeof window.getKaribaHints !== "function") return "";
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
    ));
    const model = window.getKaribaHints(view, language);
    const items = model.items.map((item) =>
      '<li class="kariba-hint-item"><span class="kariba-hint-priority">' + esc(item.priority) + "</span>"
      + '<div class="kariba-hint-content"><h3>' + esc(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
      + "</div></li>").join("");
    return '<p class="kariba-hint-summary">' + esc(model.summary) + "</p>"
      + '<ol class="kariba-hint-list">' + items + "</ol>"
      + model.notes.map((note) => '<p class="kariba-hint-note">' + esc(note) + "</p>").join("");
  }
  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(KARIBA_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-kariba-explain",
      explanations: KARIBA_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#karibaHelpBtn", "#karibaExplainBtn", "#karibaHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "kariba-hint-dialog",
        onOpen: () => { explainWidget?.exit(); helpWidget?.close(); hideTip(); },
        render: (language) => hintMarkup(language)
      });
    }
    byId("HintBtn")?.addEventListener("click", () => hintWidget?.open());
    byId("HelpBtn")?.addEventListener("click", () => {
      hintWidget?.close();
      explainWidget?.exit();
      helpWidget.open();
    });
    byId("ExplainBtn")?.addEventListener("click", () => explainWidget?.toggle());
  }

  /* ---------------- events ---------------- */
  panel.addEventListener("click", (event) => {
    const maskButton = event.target.closest("[data-kariba-mask]");
    if (maskButton) {
      if (maskButton.dataset.karibaMask === "confirm") confirmPending();
      else { pending = null; hideTip(); render(); }
      return;
    }
    const stepButton = event.target.closest("[data-kariba-step]");
    if (stepButton) {
      stepCount(Number(stepButton.dataset.karibaStep));
      return;
    }
    const actionButton = event.target.closest("[data-kariba-action]");
    if (actionButton) {
      const kind = actionButton.dataset.karibaAction;
      if (can(kind)) send({ type: kind });
      return;
    }
    const handButton = event.target.closest("[data-kariba-hand]");
    if (handButton) {
      if (canAct()) selectAnimal(Number(handButton.dataset.karibaHand));
      return;
    }
    const spotButton = event.target.closest("[data-kariba-animal]");
    if (spotButton) {
      const animal = Number(spotButton.dataset.karibaAnimal);
      if (canAct() && heldCount(animal) > 0) { selectAnimal(animal); return; }
      showTip(spotButton, true);
      return;
    }
    const openButton = event.target.closest("[data-kariba-open]");
    if (openButton) {
      if (can("draw_open")) send({ type: "draw_open", slot: Number(openButton.dataset.karibaOpen) });
      else showTip(openButton, true);
      return;
    }
    const deckButton = event.target.closest("[data-kariba-deck]");
    if (deckButton) {
      if (can("draw_deck")) send({ type: "draw_deck", count: Math.max(1, view.options?.need || 1) });
      else showTip(deckButton, true);
      return;
    }
    const tipNode = event.target.closest("[data-kariba-tip]");
    if (tipNode) { showTip(tipNode, true); return; }
    hideTip();
    if (pending) { pending = null; render(); }
  });
  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showTip(event.target.closest("[data-kariba-tip]"), false);
  });
  panel.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });
  panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-kariba-tip]"), false));
  panel.addEventListener("focusout", hideTip);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.classList.contains("hidden")) return;
    explainWidget?.exit();
    hideTip();
    if (pending) { pending = null; render(); }
  }, true);
  document.addEventListener("obg:help-lang", () => { if (view) render(); });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  function clearState() {
    view = null;
    sending = false;
    pending = null;
    clearTimeout(sendTimer);
    explainWidget?.exit();
    hintWidget?.close();
    hideTip();
    byId("Ring")?.replaceChildren();
    byId("Players")?.replaceChildren();
    byId("Hand")?.replaceChildren();
    byId("Log")?.replaceChildren();
    byId("Final")?.replaceChildren();
    byId("Final")?.classList.add("hidden");
    byId("DrawSection")?.replaceChildren();
    byId("DrawSection")?.classList.add("hidden");
    byId("Announce")?.classList.add("hidden");
    panel.querySelectorAll(".kariba-mask").forEach((node) => node.remove());
    text("Status", "Waiting to start");
    text("Prompt", "Waiting for the first deal.");
    text("Round", "Round —");
    text("Deck", "🎴 —");
    text("LogCount", "");
    text("HandTitle", "Your hand");
    if (byId("LogDetails")) byId("LogDetails").open = false;
    panel.classList.remove("is-your-turn", "is-playing", "is-ended", "is-spectator");
    document.getElementById("roomControlsPanel")?.classList.remove("kariba-turn");
  }
  function syncConfig(state) {
    const visible = state?.game_type === GAME_ID && state.status === "lobby";
    configBox.classList.toggle("hidden", !visible);
    configBox.setAttribute("aria-hidden", String(!visible));
    if (state?.game_type !== GAME_ID) return;
    const signature = JSON.stringify([state.room_id, state.game_config]);
    if (signature !== configSignature) {
      byId("RoundsSelect").value = String(state.game_config?.rounds === 3 ? 3 : 1);
      byId("OpenDraw").checked = Boolean(state.game_config?.open_draw);
      configSignature = signature;
    }
    if (visible && view) clearState();
  }
  window.getKaribaConfig = () => (
    view && currentRoomState?.status !== "lobby"
      ? { rounds: view.config.rounds, open_draw: view.config.open_draw }
      : {
        rounds: Number(byId("RoundsSelect").value) === 3 ? 3 : 1,
        open_draw: Boolean(byId("OpenDraw").checked)
      }
  );
  window.renderKaribaGameState = (data) => {
    if (data?.view?.game_id !== GAME_ID || currentGameType !== GAME_ID) return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const previousTurn = view?.turn_number;
    const previousRound = view?.round;
    view = data.view;
    sending = false;
    clearTimeout(sendTimer);
    if (pending && !playOption(pending.animal)) pending = null;
    if (!canAct()) pending = null;
    if (previousTurn !== view.turn_number || previousRound !== view.round) hideTip();
    render();
    hintWidget?.refresh();
  };
  window.clearKaribaState = clearState;
  window.showKaribaHeaderActions = (visible) => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) {
      clearState();
      configBox.classList.add("hidden");
      configBox.setAttribute("aria-hidden", "true");
    } else if (typeof currentRoomState !== "undefined") {
      syncConfig(currentRoomState);
    }
  };
  function sync() {
    socket.on("room:state", syncConfig);
    socket.on("system:error", () => { sending = false; clearTimeout(sendTimer); render(); });
    socket.on("disconnect", () => { sending = false; clearTimeout(sendTimer); hideTip(); render(); });
    socket.on("connect", () => { if (view) render(); });
    if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderKaribaGameState(lastGameStatePayload);
    }
  }
  initHelpExplainHint();
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => scheduleFit());
    if (panel) observer.observe(panel);
    if (byId("Players")) observer.observe(byId("Players"));
    const titleRow = panel?.closest(".game-panel")?.querySelector(".game-panel-title");
    if (titleRow) observer.observe(titleRow);
  }
  window.addEventListener("resize", scheduleFit);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
