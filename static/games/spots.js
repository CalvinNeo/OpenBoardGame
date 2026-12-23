/* Spots (斑点狗) — game UI.
 * Help / Explain / Hint follow designs/task40.md. Every browser global defined
 * here carries the "spots" prefix.
 */
(() => {
  "use strict";

  const byId = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const send = (action) => {
    if (typeof sendAction === "function") sendAction(action);
  };

  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const TRICK_NAMES_FALLBACK = {
    howl: "Howl", roll_over: "Roll Over", walk: "Walk", dig: "Dig", retrieve: "Retrieve",
    track: "Track", trot: "Trot", guard: "Guard", scavenge: "Scavenge", search: "Search",
    hunt: "Hunt", fetch: "Fetch", run: "Run", bolt: "Bolt", dogpile: "Dogpile",
    chase: "Chase", sprint: "Sprint", beg: "Beg", stay: "Stay", gobble: "Gobble",
    play_dead: "Play Dead", chew: "Chew"
  };
  const COLOR_LABELS = {
    red: { zh: "红色 · 必选", en: "Red · always in play" },
    green: { zh: "绿色 · 拿零食", en: "Green · treats" },
    blue: { zh: "蓝色 · 挑骰子", en: "Blue · choose dice" },
    yellow: { zh: "黄色 · 少量掷骰", en: "Yellow · few dice" },
    purple: { zh: "紫色 · 反复掷骰", en: "Purple · repeat rolls" }
  };

  let view = null;
  let selectedDieId = null;
  let selectedTrick = null;
  let trotSource = null;
  let keepIds = new Set();
  let catalog = null;
  let lastAnnounceSeq = 0;
  let announceTimer = null;
  let tooltipTimer = null;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;
  let configRoomId = null;
  let panelTouch = null;

  /* ------------------------------------------------------------------ *
   * Help / Explain / Hint
   * ------------------------------------------------------------------ */

  const SPOTS_EXPLAIN = {
    status: {
      zh: "当前进度。轮到你时会写明可以做的事，例如选技巧牌、放骰子或决定要不要再掷。",
      en: "Current progress. On your turn it spells out what you can do, such as pick a trick, place dice, or decide whether to roll again."
    },
    deck: {
      zh: "狗狗牌库剩余张数。执行嚎叫(Howl)和计分补牌时从这里抽卡，狗狗卡总数永远不超过 6 张。",
      en: "Cards left in the dog deck. Howl and scoring refills draw from it, and you never hold more than 6 dog cards."
    },
    supply_dice: {
      zh: "公共骰子还剩多少颗。掷骰、放到狗狗卡上和埋进院子的骰子都来自这里。如果某回合开始时一颗都不剩，所有玩家同时爆掉并清空骰子。",
      en: "Dice left in the common supply. Every roll, placed die and buried die comes from here. If none are left when a turn starts, everyone busts and clears their dice."
    },
    supply_treats: {
      zh: "公共零食(🦴)还剩多少个。零食用来重掷，绿色技巧牌会让它减少。",
      en: "Treats(🦴) left in the common supply. Treats pay for rerolls, and green tricks draw them down."
    },
    goal: {
      zh: "获胜条件：率先把 6 只狗狗卡计分(翻到蓝色面)的玩家立刻获胜。",
      en: "Win condition: the first player to score 6 dog cards (flipped to the blue side) wins immediately."
    },
    announce: {
      zh: "刚刚发生的重要事件，例如有人爆掉、计分或技巧牌重置。",
      en: "An important event that just happened, such as a bust, a score, or the trick tiles resetting."
    },
    final: {
      zh: "终局计分：每位玩家的已计分狗狗、还在进行的狗狗、爆牌次数和放上的骰子数。所有真人确认后才会出现 Play Again。",
      en: "Final scoring: scored dogs, dogs still in progress, busts and dice placed for every player. Play Again appears once every human has confirmed."
    },
    tricks: {
      zh: "6 张技巧牌。每回合选 1 张正面朝上的，按牌面步骤执行后翻到背面。桌面只剩 1 张正面朝上时，下一回合开始前会在它上面放 1 个零食(🦴)并把所有牌翻回正面。",
      en: "The 6 trick tiles. Each turn you use one face-up tile, follow its steps, and it flips face down. When only 1 face-up tile is left, a treat(🦴) is placed on it and all tiles flip face up before the next turn."
    },
    tray: {
      zh: "当前掷出的骰子和要做的选择。放骰子时可以先点骰子再点目标，也可以直接点目标。",
      en: "The dice just rolled and the choice you owe. To place a die, tap the die and then its target, or tap the target directly."
    },
    actions: {
      zh: "当前步骤可用的按钮，例如重掷、继续掷骰、停手或确认选择。",
      en: "Buttons available for the current step, such as reroll, roll again, stop, or confirm a selection."
    },
    you: {
      zh: "你的狗狗卡、院子和零食。深色斑点是空位，点数写在斑点上，放上点数相同的骰子就算填满。",
      en: "Your dog cards, yard and treats. Dark spots are empty spaces showing their number. Cover a spot with a die of the same number to fill it."
    },
    yard: {
      zh: "你的院子。放不下的骰子必须埋在这里，合计超过 7 就爆掉(busted)：丢掉所有未计分狗狗卡上的骰子和院子里的骰子，本回合立刻结束。",
      en: "Your yard. Dice you cannot place are buried here. If the total goes over 7 you bust: every die on your unscored dogs and in your yard is discarded and your turn ends at once."
    },
    treats: {
      zh: "你的零食(🦴)。放骰子之前可以花 1 个零食把刚掷出的整组骰子重掷一次。",
      en: "Your treats(🦴). Before placing a roll you may spend 1 treat to reroll the whole group once."
    },
    players: {
      zh: "所有玩家的公开信息：已计分狗狗数(圆点)、零食(🦴)、院子合计，以及每只狗狗卡填了多少格。",
      en: "Public information for every player: scored dogs (pips), treats(🦴), yard total, and how many spots each dog card has filled."
    },
    player: {
      zh: "一位玩家。圆点表示已计分的狗狗数，圆点右侧是零食(🦴)和院子合计，下面的小卡是还没计分的狗狗。",
      en: "One player. Pips show scored dogs, followed by treats(🦴) and the yard total. The small chips below are unscored dogs."
    },
    log: {
      zh: "对局记录，按时间列出每个人掷了什么、放了什么、有没有爆牌。",
      en: "Move log listing, in order, who rolled what, what was placed, and who busted."
    },
    log_list: {
      zh: "对局记录的具体条目。",
      en: "The entries of the move log."
    },
    spot: {
      zh: "狗狗身上的一个斑点空格。深色带白点表示还空着，点数就是要放上来的骰子点数。白色骰子表示已经填好。",
      en: "One empty spot on a dog. Dark with light pips means it is still open, and the pips show the die number it needs. A white die means it is filled."
    },
    die: {
      zh: "一颗刚掷出的骰子。点它选中，再点一个高亮的斑点、你的院子或弃牌区。",
      en: "A die you just rolled. Tap it, then tap a highlighted spot, your yard, or the discard area."
    },
    score_dogs: {
      zh: "不给狗狗计分的替代行动：把你所有已填满的狗狗卡计分(翻到蓝色面)，每计分 1 只就补抽 1 张新卡，但总数不超过 6 张。计分要花掉整个回合。",
      en: "The alternative to a trick: score every dog card you have completed (flip to the blue side) and draw one new card per scored dog, up to 6 cards in total. Scoring costs your whole turn."
    },
    roll: {
      zh: "按技巧牌再掷一轮骰子。每多掷一轮都可能填上空位，也可能多埋几颗骰子。",
      en: "Roll again as the trick allows. Each extra roll can fill a spot, or bury more dice."
    },
    stop: {
      zh: "结束这张技巧牌剩下的可选掷骰，直接进入下一步或结束回合。",
      en: "Skip the remaining optional rolls of this trick and move on."
    },
    reroll: {
      zh: "花 1 个零食(🦴)重掷刚掷出的骰子。默认必须整组重掷，追踪(Track)可以只重掷一部分。",
      en: "Spend 1 treat(🦴) to reroll the dice you just rolled. Normally the whole roll must be rerolled. Track lets you reroll only some dice."
    },
    discard: {
      zh: "按技巧牌的规则弃掉一颗骰子，放回公共骰子堆，不进院子。",
      en: "Discard a die the trick allows you to drop. It returns to the common supply instead of your yard."
    },
    keep_dice: {
      zh: "按技巧牌的要求选出要保留的骰子，其余弃掉。",
      en: "Select the dice the trick asks you to keep. The rest are discarded."
    },
    choose_number: {
      zh: "选一个掷出的点数，只保留这个点数的骰子，其余弃掉。",
      en: "Pick one rolled number. Only dice showing that number are kept and the rest are discarded."
    },
    name_number: {
      zh: "先说一个点数。之后掷出的骰子里大于它的都会直接弃掉。",
      en: "Name a number first. Dice rolled above that number are discarded."
    },
    dig: {
      zh: "挖掘(Dig)：每个爪印(🐾)可以把任意一位玩家院子里的 1 颗骰子加 1 或减 1。把 1 减到 0 会弃掉这颗骰子，对手的院子超过 7 也会爆。",
      en: "Dig: each paw print(🐾) lets you raise or lower one buried die of any player by 1. Lowering a 1 discards it, and a rival whose yard passes 7 busts."
    },
    retrieve: {
      zh: "寻回(Retrieve)：拿 1 颗骰子，把它设成狗狗牌库顶那张卡上出现的任意点数，再放到狗狗卡上或埋进院子。",
      en: "Retrieve: take 1 die, set it to any number shown on the top card of the dog deck, then place it on a dog or bury it."
    },
    trot: {
      zh: "小跑(Trot)：可以把狗狗卡上的 1 颗骰子移到另一个空格，点数跟着新格子改变。",
      en: "Trot: you may move 1 die on your dogs to another empty spot, changing its number to match."
    },
    bolt_setup: {
      zh: "飞奔(Bolt)：先决定要一颗一颗掷多少颗骰子。爪印(🐾)数不少于还没掷的骰子数时才能提前停。",
      en: "Bolt: choose how many dice to roll one at a time. You may stop early only when your paw prints(🐾) at least match the dice left."
    },
    dogpile_pick: {
      zh: "叠罗汉(Dogpile)：从你的院子或狗狗卡上取 1 颗骰子，和 2 颗新骰子一起掷。",
      en: "Dogpile: take 1 die from your yard or your dogs and roll it together with 2 new dice."
    },
    confirm_end: {
      zh: "确认已经看完最终结果。所有真人都确认后才会解锁 Play Again。",
      en: "Confirm that you have read the final results. Play Again unlocks once every human has confirmed."
    },
    play_again: {
      zh: "用同样的玩家重新开一局。",
      en: "Start a fresh game with the same players."
    },
    trick_confirm: {
      zh: "已选中的技巧牌说明和确认按钮。确认后才会执行这张技巧牌，点 Cancel、空白处或按 Esc 取消。",
      en: "The selected trick's full text and its confirm buttons. The trick runs only after you confirm. Cancel, tap elsewhere, or press Esc to back out."
    }
  };

  const SPOTS_HELP_CONFIG = {
    gameId: "spots",
    title: { zh: "斑点狗 · Spots", en: "Spots" },
    basic: {
      win: {
        zh: "率先把 6 只狗狗卡计分(翻到蓝色面)的玩家立刻获胜。",
        en: "The first player to score 6 dog cards, flipping them to the blue side, wins immediately."
      },
      turn: {
        zh: "轮到你时二选一：执行一张正面朝上的技巧牌，按牌面步骤掷骰和放骰，或者改为给所有已经填满的狗狗卡计分。",
        en: "On your turn either use one face-up trick tile and follow its dice steps, or skip the tricks and score every dog card you have completed."
      },
      key: {
        zh: "骰子只能放到点数相同的空位上，放不下的必须埋进院子，院子合计超过 7 就爆掉并丢掉所有未计分狗狗卡上的骰子，所以每次多掷一轮都是在多填一格和多埋一颗之间下注。",
        en: "A die only fits an empty spot showing the same number, and anything that does not fit must be buried in your yard. A yard total over 7 busts you and wipes the dice on every unscored dog, so every extra roll bets one more spot against one more buried die."
      }
    },
    sections: [
      {
        id: "dogs",
        label: { zh: "狗狗卡与斑点", en: "Dogs and spots" },
        html: {
          zh: "<p>每张狗狗卡上有 3 到 6 个深色斑点，每个斑点就是一个骰子面，点数是 1 到 6。把一颗点数相同的骰子放上去，这个斑点就填好了。</p>"
            + "<p>一张狗狗卡的所有斑点都填满，这只狗狗才算完成，但完成不等于安全：只有计分(翻到蓝色面)之后它才不会再被爆牌影响。</p>"
            + "<p>部分狗狗卡带爪印(🐾)。爪印只对部分技巧牌起作用，例如乞食(Beg)按爪印数多拿零食，狩猎(Hunt)按爪印数多掷骰子。</p>"
            + "<p>你面前的狗狗卡总数(已计分加未计分)任何时候都不超过 6 张。</p>",
          en: "<p>Each dog card shows 3 to 6 dark spots, and every spot is a die face numbered 1 to 6. Place a die showing the same number on a spot to fill it.</p>"
            + "<p>A dog is complete once every spot is filled, but complete is not yet safe. Only a scored dog, flipped to its blue side, survives a later bust.</p>"
            + "<p>Some dog cards carry paw prints(🐾). They only matter for certain tricks, for example Beg gives one extra treat per paw print and Hunt rolls one extra die per paw print.</p>"
            + "<p>You never hold more than 6 dog cards at a time, counting scored and unscored cards together.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Your turn" },
        html: {
          zh: "<p>轮到你时先看桌面的技巧牌，选一张正面朝上的，牌上有零食(🦴)就先拿走，然后把它翻到背面并按牌面顺序执行步骤。</p>"
            + "<p>掷出的每一颗骰子都必须在下一次掷骰之前处理完：放到点数相同的空位上，或者埋进院子。少数技巧牌允许把骰子弃掉。</p>"
            + "<p>处理骰子之前可以花 1 个零食(🦴)把刚掷出的整组骰子重掷一次，同一组可以连续花多个零食重掷。</p>"
            + "<p>院子里的骰子点数合计超过 7 就爆掉(busted)。爆掉时立刻结束回合，丢掉你所有未计分狗狗卡上的骰子和院子里的全部骰子，已计分的狗狗不受影响。</p>"
            + "<p>桌面只剩 1 张正面朝上的技巧牌时，下一个回合开始前会在它上面放 1 个零食(🦴)，再把所有技巧牌翻回正面。</p>",
          en: "<p>On your turn pick one face-up trick tile, take any treats(🦴) lying on it, flip it face down, and follow its steps in order.</p>"
            + "<p>Every rolled die must be handled before the next roll: place it on a matching empty spot, or bury it in your yard. A few tricks let you discard dice instead.</p>"
            + "<p>Before handling a roll you may spend 1 treat(🦴) to reroll the whole group, and you may keep spending treats on that same roll.</p>"
            + "<p>You bust when the dice buried in your yard total more than 7. A bust ends your turn at once and discards every die on your unscored dogs and in your yard. Scored dogs are never affected.</p>"
            + "<p>When only 1 trick tile is still face up, a treat(🦴) is placed on it and every tile is flipped face up before the next turn.</p>"
        }
      },
      {
        id: "score",
        label: { zh: "计分与获胜", en: "Scoring and winning" },
        html: {
          zh: "<p>计分有两种方式。</p>"
            + "<ul><li><strong>稳妥计分：</strong>轮到你时不执行技巧牌，改为给所有已完成的狗狗卡计分。计分要花掉整个回合，但这些狗狗从此安全。</li>"
            + "<li><strong>即时计分：</strong>执行技巧牌时，如果你把所有未计分的狗狗卡都填满了，这一组骰子处理完且没有爆掉，就立刻全部计分，不用再花一个回合。</li></ul>"
            + "<p>每计分 1 只狗狗，从牌库补抽 1 张新狗狗卡，抽到总数满 6 张为止。</p>"
            + "<p>任何一位玩家计分满 6 只狗狗时，游戏立刻结束，这名玩家获胜。</p>",
          en: "<p>There are two ways to score.</p>"
            + "<ul><li><strong>Safe scoring:</strong> spend your whole turn scoring every completed dog card instead of using a trick. It costs a turn, but those dogs are safe from then on.</li>"
            + "<li><strong>Instant scoring:</strong> while performing a trick, fill every unscored dog card. Once that roll is fully handled and you have not busted, all of those dogs score at once without spending a turn.</li></ul>"
            + "<p>Each scored dog draws one new dog card, stopping once you hold 6 cards in total.</p>"
            + "<p>The moment any player has 6 scored dogs the game ends and that player wins.</p>"
        }
      },
      {
        id: "tricks",
        label: { zh: "技巧牌", en: "Trick tiles" },
        html: { zh: "<p>正在读取技巧牌…</p>", en: "<p>Loading trick tiles…</p>" }
      }
    ]
  };

  function trickEntryHtml(trick, language, inPlay) {
    const name = language === "en" ? trick.name.en + " " + trick.name.zh : trick.name.zh + " " + trick.name.en;
    const text = language === "en" ? trick.text.en : trick.text.zh;
    const color = COLOR_LABELS[trick.color] ? COLOR_LABELS[trick.color][language] : trick.color;
    const mark = inPlay ? (language === "en" ? " · in play" : " · 本局使用") : "";
    return '<li><strong>' + name + "</strong><small>" + color + mark + "</small><div>" + text + "</div></li>";
  }

  function refreshHelpTricks() {
    const section = SPOTS_HELP_CONFIG.sections.find((item) => item.id === "tricks");
    if (!section) return;
    const inPlay = new Set((view?.tricks || []).map((trick) => trick.id));
    const build = (language) => {
      const list = catalog?.tricks || (view?.tricks || []);
      const lead = language === "en"
        ? "<p>Every game uses 6 trick tiles. Howl and Roll Over are always in play, and the other four come one from each colour group. Beginner games use the six tiles marked in play below, and Random games pick a different tile from each colour.</p>"
        : "<p>每局使用 6 张技巧牌。嚎叫(Howl)和翻滚(Roll Over)每局必有，另外四张从绿、蓝、黄、紫四组里各取一张。基础局固定使用下面标了“本局使用”的六张，随机局会从每组换一张。</p>";
      const items = list.map((trick) => trickEntryHtml(trick, language, inPlay.has(trick.id))).join("");
      return lead + '<ul class="spots-trick-list">' + items + "</ul>";
    };
    section.html = { zh: build("zh"), en: build("en") };
  }

  function hintMarkup(language) {
    if (typeof window.getSpotsHints !== "function") return "";
    const model = window.getSpotsHints(view, language);
    const esc = (value) => String(value ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const items = model.items.map((item) =>
      '<li class="spots-hint-item"><h3>' + esc(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("") + "</li>").join("");
    return '<p class="spots-hint-summary">' + esc(model.summary) + "</p>"
      + (items ? '<ol class="spots-hint-list">' + items + "</ol>" : "")
      + model.notes.map((note) => '<p class="spots-hint-note">' + esc(note) + "</p>").join("");
  }

  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(SPOTS_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: "spots",
      attribute: "data-spots-explain",
      explanations: SPOTS_EXPLAIN,
      button: byId("spotsExplainBtn"),
      root: () => byId("spotsPanel"),
      bypass: ["#spotsHelpBtn", "#spotsExplainBtn", "#spotsHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: "spots",
        title: { zh: "提示", en: "Hint" },
        button: byId("spotsHintBtn"),
        className: "spots-hint-dialog",
        render: (language) => hintMarkup(language)
      });
    }
    byId("spotsHelpBtn")?.addEventListener("click", () => {
      hideTooltip();
      explainWidget?.exit();
      refreshHelpTricks();
      helpWidget.open();
    });
    byId("spotsExplainBtn")?.addEventListener("click", () => {
      hideTooltip();
      explainWidget?.toggle();
    });
    byId("spotsHintBtn")?.addEventListener("click", () => {
      hideTooltip();
      explainWidget?.exit();
      hintWidget?.open();
    });
  }

  function loadCatalog() {
    if (catalog || typeof fetch !== "function") return;
    fetch("/api/spots/catalog").then((response) => (response.ok ? response.json() : null)).then((data) => {
      if (!data || !Array.isArray(data.tricks)) return;
      catalog = data;
      refreshHelpTricks();
    }).catch(() => { /* Help falls back to the six tiles in play. */ });
  }

  /* ------------------------------------------------------------------ *
   * Small render helpers
   * ------------------------------------------------------------------ */

  function nameMap() {
    const names = {};
    (view?.players || []).forEach((player) => { names[player.player_id] = player.name || player.player_id; });
    return names;
  }

  function mePlayer() {
    return (view?.players || []).find((player) => player.player_id === view.you) || null;
  }

  function actorPlayer() {
    return (view?.players || []).find((player) => player.player_id === view.current_turn) || null;
  }

  function isMyAction() {
    return !!view && view.current_turn === view.you && (view.legal_actions || []).length > 0;
  }

  function legal(type) {
    return !!view && (view.legal_actions || []).includes(type);
  }

  function trickLabel(id) {
    const trick = (view?.tricks || []).find((item) => item.id === id);
    return trick ? trick.name.en : (TRICK_NAMES_FALLBACK[id] || id);
  }

  function dogLabel(cardId) {
    const dog = (view?.players || []).flatMap((player) => player.dogs).find((item) => item.card === cardId);
    return dog ? dog.name.en : cardId;
  }

  function dieNode(value, className) {
    const node = el("span", "spots-die" + (className ? " " + className : ""));
    const on = new Set(PIPS[value] || []);
    for (let index = 0; index < 9; index += 1) node.appendChild(el("i", on.has(index) ? "on" : ""));
    node.setAttribute("aria-label", "Die " + value);
    return node;
  }

  function spotNode(value, filled) {
    const node = el("span", "spots-spot" + (filled ? " is-filled" : ""));
    const on = new Set(PIPS[value] || []);
    for (let index = 0; index < 9; index += 1) node.appendChild(el("i", on.has(index) ? "on" : ""));
    return node;
  }

  function dogSvg(dog) {
    const coat = dog.coat;
    const accent = dog.accent;
    const stroke = 'stroke="#2b2622" stroke-width="1.3" stroke-linejoin="round"';
    let ears = "";
    if (dog.variant === "pointy") {
      ears = '<path d="M70 17 L73 3 L81 13 Z" fill="' + coat + '" ' + stroke + "/>"
        + '<path d="M82 13 L88 2 L92 16 Z" fill="' + coat + '" ' + stroke + "/>";
    } else if (dog.variant === "curly") {
      ears = '<circle cx="72" cy="13" r="6" fill="' + coat + '" ' + stroke + "/>"
        + '<circle cx="84" cy="10" r="6" fill="' + coat + '" ' + stroke + "/>";
    } else {
      ears = '<ellipse cx="70" cy="25" rx="5.5" ry="11" transform="rotate(12 70 25)" fill="' + coat + '" ' + stroke + "/>";
    }
    return '<svg viewBox="0 0 100 62" role="img" aria-label="' + dog.name.en.replace(/"/g, "") + '">'
      + '<path d="M16 33 C8 30 5 21 8 14" fill="none" stroke="#2b2622" stroke-width="4" stroke-linecap="round"/>'
      + '<rect x="22" y="44" width="7" height="15" rx="3" fill="' + coat + '" ' + stroke + "/>"
      + '<rect x="34" y="46" width="7" height="13" rx="3" fill="' + coat + '" ' + stroke + "/>"
      + '<rect x="58" y="46" width="7" height="13" rx="3" fill="' + coat + '" ' + stroke + "/>"
      + '<rect x="70" y="44" width="7" height="15" rx="3" fill="' + coat + '" ' + stroke + "/>"
      + '<ellipse cx="47" cy="36" rx="33" ry="15" fill="' + coat + '" ' + stroke + "/>"
      + '<ellipse cx="49" cy="43" rx="21" ry="6" fill="' + accent + '" opacity="0.55"/>'
      + ears
      + '<circle cx="80" cy="24" r="12" fill="' + coat + '" ' + stroke + "/>"
      + '<ellipse cx="91" cy="28" rx="7.5" ry="5.5" fill="' + accent + '" ' + stroke + "/>"
      + '<circle cx="84" cy="21" r="1.8" fill="#2b2622"/>'
      + '<circle cx="97" cy="26" r="2.2" fill="#2b2622"/>'
      + '<rect x="69" y="31" width="11" height="3.5" rx="1.5" fill="#e11d48"/>'
      + "</svg>";
  }

  function dogExplainKey(dog) {
    const key = "dog_" + dog.card;
    if (!SPOTS_EXPLAIN[key]) {
      const values = dog.spots.map((spot) => spot.value).join(", ");
      const paws = dog.paws ? " 🐾×" + dog.paws + "." : "";
      SPOTS_EXPLAIN[key] = {
        zh: dog.name.zh + "(" + dog.name.en + ")：这张狗狗卡有 " + dog.spots.length + " 个斑点，需要的点数是 " + values + "。" + (dog.paws ? "带 " + dog.paws + " 个爪印(🐾)。" : ""),
        en: dog.name.en + " (" + dog.name.zh + "): this dog has " + dog.spots.length + " spots needing " + values + "." + paws
      };
    }
    return key;
  }

  function trickExplainKey(trick) {
    const key = "trick_" + trick.id;
    if (!SPOTS_EXPLAIN[key]) {
      SPOTS_EXPLAIN[key] = { zh: trick.name.zh + "（" + trick.name.en + "）：" + trick.text.zh, en: trick.name.en + " (" + trick.name.zh + "): " + trick.text.en };
    }
    return key;
  }

  /* ------------------------------------------------------------------ *
   * Tooltips (hover on desktop, tap on touch, 3 s)
   * ------------------------------------------------------------------ */

  function showTooltip(node) {
    if (explainWidget?.isActive()) return;
    const tip = byId("spotsTooltip");
    const text = node?.dataset?.spotsTip;
    if (!tip || !text) return;
    clearTimeout(tooltipTimer);
    tip.textContent = text;
    tip.classList.remove("hidden");
    const box = node.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    tip.style.left = Math.max(12, Math.min(box.left, window.innerWidth - size.width - 12)) + "px";
    tip.style.top = Math.max(8, box.top - size.height - 8) + "px";
    tooltipTimer = setTimeout(hideTooltip, 3000);
  }

  function hideTooltip() {
    clearTimeout(tooltipTimer);
    byId("spotsTooltip")?.classList.add("hidden");
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */

  function statusText() {
    if (!view) return "Waiting to start";
    const names = nameMap();
    const actor = names[view.current_turn] || "—";
    if (view.game_over) {
      const winners = (view.winner_ids || []).map((id) => names[id] || id).join(", ");
      return "Game over · " + winners + " wins";
    }
    const mine = view.current_turn === view.you;
    const prompt = view.prompt;
    if (view.phase === "choose_action") {
      return mine ? "Your turn · pick a trick, or score your completed dogs" : actor + " is choosing a trick";
    }
    const trick = view.trick ? trickLabel(view.trick.id) : "";
    const steps = {
      assign: "placing dice", roll_or_stop: "roll again or stop", choose_number: "choosing a number",
      keep_dice: "choosing dice", name_number: "naming a number", dig: "adjusting buried dice",
      retrieve: "setting a die", trot: "moving a die", bolt_setup: "setting aside dice", dogpile_pick: "picking a die"
    };
    const doing = prompt ? (steps[prompt.kind] || "playing") : "playing";
    return (mine ? "Your turn" : actor) + " · " + trick + " · " + doing;
  }

  function renderStatus() {
    byId("spotsStatus").textContent = statusText();
    byId("spotsDeck").textContent = view ? view.deck_count : "—";
    byId("spotsDiceSupply").textContent = view ? view.supply.dice : "—";
    byId("spotsTreatSupply").textContent = view ? view.supply.treats : "—";
    byId("spotsGoal").textContent = view ? view.win_dogs : "6";
  }

  function renderTricks() {
    const box = byId("spotsTricks");
    box.replaceChildren();
    if (!view) return;
    const canChoose = legal("choose_trick");
    byId("spotsTrickHint").textContent = canChoose ? "Tap a tile, then confirm" : "";
    view.tricks.forEach((trick) => {
      const node = el("div", "spots-trick spots-trick-" + trick.color + (trick.face_up ? "" : " is-used") + (canChoose && trick.face_up ? " is-selectable" : ""));
      node.dataset.spotsExplain = trickExplainKey(trick);
      if (trick.face_up) node.dataset.spotsTip = trick.name.zh + " · " + trick.text.en;
      node.setAttribute("role", "button");
      node.setAttribute("aria-disabled", String(!(canChoose && trick.face_up)));
      node.tabIndex = canChoose && trick.face_up ? 0 : -1;
      const name = el("div", "spots-trick-name");
      name.appendChild(el("span", "", trick.name.en));
      name.appendChild(el("span", "spots-trick-zh", trick.name.zh));
      node.appendChild(name);
      if (trick.face_up) {
        node.appendChild(el("div", "spots-trick-text", trick.text.en));
        if (trick.treats) node.appendChild(el("span", "spots-trick-treats", "🦴×" + trick.treats));
      } else {
        node.appendChild(el("span", "spots-trick-used", "used"));
      }
      if (canChoose && trick.face_up) {
        const choose = () => {
          selectedTrick = trick.id;
          renderTricks();
        };
        node.addEventListener("click", choose);
        node.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(); }
        });
      }
      if (selectedTrick === trick.id && canChoose) node.classList.add("is-selected");
      box.appendChild(node);
    });
    const confirmBox = byId("spotsTrickConfirm");
    confirmBox.replaceChildren();
    const chosen = canChoose ? view.tricks.find((item) => item.id === selectedTrick && item.face_up) : null;
    if (!chosen) {
      selectedTrick = null;
      confirmBox.classList.add("hidden");
      return;
    }
    confirmBox.classList.remove("hidden");
    confirmBox.appendChild(el("div", "spots-trick-confirm-name", chosen.name.en + " · " + chosen.name.zh));
    confirmBox.appendChild(el("div", "spots-trick-confirm-text", chosen.text.en));
    const row = el("div", "spots-trick-confirm-actions");
    const yes = el("button", "spots-btn primary", "Do trick");
    yes.type = "button";
    yes.addEventListener("click", () => {
      selectedTrick = null;
      send({ type: "choose_trick", trick: chosen.id });
    });
    const no = el("button", "spots-btn", "Cancel");
    no.type = "button";
    no.addEventListener("click", () => {
      selectedTrick = null;
      renderTricks();
    });
    row.append(yes, no);
    confirmBox.appendChild(row);
  }

  function selectedDie() {
    const prompt = view?.prompt;
    if (!prompt || !Array.isArray(prompt.dice)) return null;
    return prompt.dice.find((die) => die.id === selectedDieId) || null;
  }

  function pipButton(spot, className, label, onClick) {
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = className;
    const on = new Set(PIPS[spot.value] || []);
    for (let cell = 0; cell < 9; cell += 1) slot.appendChild(el("i", on.has(cell) ? "on" : ""));
    slot.setAttribute("aria-label", label);
    slot.addEventListener("click", onClick);
    return slot;
  }

  function dogCard(dog, mode) {
    const node = el("article", "spots-dog" + (dog.scored ? " is-scored" : dog.complete ? " is-complete" : ""));
    node.dataset.spotsExplain = dogExplainKey(dog);
    node.dataset.spotsTip = dog.name.zh + " · " + dog.name.en;
    const head = el("div", "spots-dog-head");
    head.appendChild(el("span", "spots-dog-name", dog.name.en));
    head.appendChild(el("span", "spots-dog-tag", dog.scored ? "✓" : (dog.paws ? "🐾".repeat(dog.paws) : "")));
    node.appendChild(head);
    const art = el("div", "spots-dog-art");
    art.innerHTML = dogSvg(dog);
    if (dog.scored) {
      art.appendChild(el("span", "spots-dog-scored-badge", "✓ Scored"));
    } else {
      dog.spots.forEach((spot, index) => {
        const position = dog.layout[index] || [50, 40];
        let slot;
        if (mode === "assign" && !spot.filled && selectedDie()?.value === spot.value) {
          slot = pipButton(spot, "spots-spot is-target", "Place die " + spot.value + " on " + dog.name.en,
            () => assignToSpot(dog.uid, index, spot.value));
        } else if (mode === "trot" && spot.filled) {
          const isSource = trotSource && trotSource.dog === dog.uid && trotSource.spot === index;
          slot = pipButton(spot, "spots-spot is-filled is-trot" + (isSource ? " is-source" : ""),
            "Move this die from " + dog.name.en, () => {
              trotSource = { dog: dog.uid, spot: index };
              renderYou();
              renderTray();
            });
        } else if (mode === "trot" && !spot.filled && trotSource) {
          slot = pipButton(spot, "spots-spot is-target", "Move the die here as " + spot.value, () => {
            const from = trotSource;
            trotSource = null;
            send({ type: "trot_move", from_dog: from.dog, from_spot: from.spot, to_dog: dog.uid, to_spot: index });
          });
        } else {
          slot = spotNode(spot.value, spot.filled);
        }
        slot.dataset.spotsExplain = "spot";
        slot.style.left = position[0] + "%";
        slot.style.top = (position[1] / 62 * 100) + "%";
        art.appendChild(slot);
      });
    }
    node.appendChild(art);
    return node;
  }

  function assignToSpot(dogUid, spotIndex, value) {
    const prompt = view?.prompt;
    if (!prompt || prompt.kind !== "assign" || !isMyAction()) return;
    let die = selectedDie();
    if (!die || die.value !== value) die = prompt.dice.find((item) => item.value === value);
    if (!die) return;
    selectedDieId = null;
    send({ type: "assign_die", die_id: die.id, target: "spot", dog: dogUid, spot: spotIndex });
  }

  function renderYou() {
    const box = byId("spotsDogs");
    const yard = byId("spotsYard");
    const treats = byId("spotsTreats");
    box.replaceChildren();
    yard.replaceChildren();
    treats.replaceChildren();
    if (!view) return;
    const me = mePlayer();
    if (!me) {
      box.appendChild(el("p", "spots-head-note", "You are spectating."));
      return;
    }
    byId("spotsYouInfo").textContent = "Scored " + me.scored + "/" + view.win_dogs + " · " + me.unfilled + " open spots" + (me.paws ? " · 🐾" + me.paws : "");
    const promptKind = isMyAction() ? view.prompt?.kind : null;
    const mode = promptKind === "assign" || promptKind === "trot" ? promptKind : null;
    if (promptKind !== "trot") trotSource = null;
    const interactive = mode === "assign";
    me.dogs.forEach((dog) => box.appendChild(dogCard(dog, mode)));

    const prompt = view.prompt;
    const canBury = interactive && !!selectedDie();
    yard.classList.toggle("is-target", canBury);
    yard.classList.toggle("is-danger", me.yard_total >= view.bust_limit - 2);
    yard.appendChild(el("span", "", "Yard"));
    me.yard.forEach((value) => yard.appendChild(dieNode(value, "is-small")));
    if (!me.yard.length) yard.appendChild(el("span", "spots-head-note", "empty"));
    const meter = el("span", "spots-yard-meter");
    const fill = el("span");
    fill.style.width = Math.min(100, Math.round(me.yard_total / view.bust_limit * 100)) + "%";
    meter.appendChild(fill);
    yard.appendChild(meter);
    yard.appendChild(el("span", "", me.yard_total + "/" + view.bust_limit));
    if (canBury) {
      yard.setAttribute("role", "button");
      yard.tabIndex = 0;
      yard.onclick = () => {
        const die = selectedDie();
        if (!die) return;
        selectedDieId = null;
        send({ type: "assign_die", die_id: die.id, target: "yard" });
      };
    } else {
      yard.removeAttribute("role");
      yard.removeAttribute("tabindex");
      yard.onclick = null;
    }
    treats.appendChild(el("span", "", "Treats"));
    treats.appendChild(el("span", "", "🦴 ×" + me.treats));
    if (prompt?.kind === "assign" && prompt.reroll_allowed) {
      treats.appendChild(el("span", "spots-head-note", "Reroll costs 1 🦴"));
    }
  }

  function numberButton(value, onClick, useDie) {
    const node = useDie ? dieNode(value) : el("button", "spots-btn", String(value));
    if (useDie) node.classList.add("spots-num");
    node.setAttribute("role", "button");
    node.tabIndex = 0;
    if (node.tagName !== "BUTTON") node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onClick(); }
    });
    node.addEventListener("click", onClick);
    return node;
  }

  function renderTray() {
    const section = byId("spotsTraySection");
    const tray = byId("spotsTray");
    const actions = byId("spotsActions");
    tray.replaceChildren();
    actions.replaceChildren();
    if (!view) { section.classList.add("hidden"); return; }
    const prompt = view.prompt;
    const mine = isMyAction();
    if (!prompt) {
      if (mine && legal("score_dogs")) {
        section.classList.remove("hidden");
        byId("spotsTrayTitle").textContent = "Your move";
        byId("spotsTrayNote").textContent = "Pick a trick above, or score your completed dogs";
        const me = mePlayer();
        const score = el("button", "spots-btn primary", "Score " + (me?.completed_unscored || 0) + " completed dog" + ((me?.completed_unscored || 0) === 1 ? "" : "s"));
        score.type = "button";
        score.dataset.spotsExplain = "score_dogs";
        score.addEventListener("click", () => send({ type: "score_dogs" }));
        actions.appendChild(score);
      } else {
        section.classList.add("hidden");
      }
      return;
    }
    section.classList.remove("hidden");
    const titles = {
      assign: "Rolled dice · place or bury", keep_dice: "Choose dice to keep", choose_number: "Choose a number",
      roll_or_stop: "Roll again?", name_number: "Name a number", dig: "Adjust buried dice",
      retrieve: "Retrieve a die", trot: "Trot", bolt_setup: "Bolt · dice to set aside", dogpile_pick: "Pick one of your dice"
    };
    byId("spotsTrayTitle").textContent = titles[prompt.kind] || "Your move";
    byId("spotsTrayNote").textContent = mine ? "" : (nameMap()[view.current_turn] || "") + " is acting";
    const names = nameMap();

    if (prompt.kind === "assign") {
      if (prompt.dice.length === 1) selectedDieId = prompt.dice[0].id;
      if (!prompt.dice.some((die) => die.id === selectedDieId)) selectedDieId = null;
      prompt.dice.forEach((die) => {
        const node = dieNode(die.value);
        node.setAttribute("role", "button");
        node.tabIndex = 0;
        node.dataset.spotsExplain = "die";
        node.classList.toggle("is-selected", die.id === selectedDieId);
        if (mine) {
          const toggle = () => { selectedDieId = selectedDieId === die.id ? null : die.id; renderYou(); renderTray(); };
          node.addEventListener("click", toggle);
          node.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); }
          });
        }
        tray.appendChild(node);
      });
      if (mine) {
        const die = selectedDie();
        if (prompt.reroll_allowed) {
          const partial = prompt.partial_reroll && die;
          const reroll = el("button", "spots-btn", partial ? "Reroll selected (1 🦴)" : "Reroll all (1 🦴)");
          reroll.type = "button";
          reroll.dataset.spotsExplain = "reroll";
          reroll.addEventListener("click", () => send(partial ? { type: "reroll", dice_ids: [die.id] } : { type: "reroll" }));
          actions.appendChild(reroll);
        }
        if (die) {
          const me = mePlayer();
          (me?.dogs || []).forEach((dog) => {
            if (dog.scored) return;
            dog.spots.forEach((spot, index) => {
              if (spot.filled || spot.value !== die.value) return;
              const place = el("button", "spots-btn", "Place on " + dog.name.en);
              place.type = "button";
              place.dataset.spotsExplain = "spot";
              place.addEventListener("click", () => assignToSpot(dog.uid, index, spot.value));
              actions.appendChild(place);
            });
          });
          const bury = el("button", "spots-btn", "Bury " + die.value);
          bury.type = "button";
          bury.dataset.spotsExplain = "yard";
          bury.addEventListener("click", () => {
            selectedDieId = null;
            send({ type: "assign_die", die_id: die.id, target: "yard" });
          });
          actions.appendChild(bury);
          if (prompt.allow_discard && die.value < prompt.discard_below) {
            const discard = el("button", "spots-btn warn", "Discard " + die.value);
            discard.type = "button";
            discard.dataset.spotsExplain = "discard";
            discard.addEventListener("click", () => {
              selectedDieId = null;
              send({ type: "assign_die", die_id: die.id, target: "discard" });
            });
            actions.appendChild(discard);
          }
        }
        actions.appendChild(el("span", "spots-head-note", die ? "Pick a button, or tap a highlighted spot" : "Tap a die, then pick where it goes"));
      }
    } else if (prompt.kind === "keep_dice") {
      const validIds = new Set(prompt.dice.map((die) => die.id));
      keepIds = new Set([...keepIds].filter((id) => validIds.has(id)));
      prompt.dice.forEach((die) => {
        const node = dieNode(die.value);
        node.setAttribute("role", "button");
        node.tabIndex = 0;
        node.dataset.spotsExplain = "die";
        node.classList.toggle("is-kept", keepIds.has(die.id));
        node.setAttribute("aria-pressed", String(keepIds.has(die.id)));
        if (mine) {
          const toggle = () => {
            if (keepIds.has(die.id)) keepIds.delete(die.id); else keepIds.add(die.id);
            renderTray();
          };
          node.addEventListener("click", toggle);
          node.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); }
          });
        }
        tray.appendChild(node);
      });
      const total = prompt.dice.filter((die) => keepIds.has(die.id)).reduce((sum, die) => sum + die.value, 0);
      const ready = prompt.sum_target != null ? total === prompt.sum_target : keepIds.size === prompt.keep;
      const need = prompt.sum_target != null ? "Selected total " + total + " / " + prompt.sum_target : "Selected " + keepIds.size + " / " + prompt.keep;
      tray.appendChild(el("span", "spots-head-note", need));
      if (mine) {
        const confirm = el("button", "spots-btn primary", "Keep selected");
        confirm.type = "button";
        confirm.disabled = !ready;
        confirm.dataset.spotsExplain = "keep_dice";
        confirm.addEventListener("click", () => {
          const ids = [...keepIds];
          keepIds = new Set();
          send({ type: "keep_dice", dice_ids: ids });
        });
        actions.appendChild(confirm);
        if (prompt.reroll_allowed) {
          const reroll = el("button", "spots-btn", "Reroll all (1 🦴)");
          reroll.type = "button";
          reroll.dataset.spotsExplain = "reroll";
          reroll.addEventListener("click", () => { keepIds = new Set(); send({ type: "reroll" }); });
          actions.appendChild(reroll);
        }
      }
    } else if (prompt.kind === "choose_number") {
      prompt.dice.forEach((die) => tray.appendChild(dieNode(die.value)));
      if (mine) {
        const row = el("div", "spots-num-row");
        row.dataset.spotsExplain = "choose_number";
        prompt.options.forEach((value) => row.appendChild(numberButton(value, () => send({ type: "choose_number", value }), true)));
        actions.appendChild(row);
        if (prompt.reroll_allowed) {
          const reroll = el("button", "spots-btn", "Reroll all (1 🦴)");
          reroll.type = "button";
          reroll.dataset.spotsExplain = "reroll";
          reroll.addEventListener("click", () => send({ type: "reroll" }));
          actions.appendChild(reroll);
        }
      }
    } else if (prompt.kind === "roll_or_stop") {
      tray.appendChild(el("span", "spots-head-note", "Next roll: " + (prompt.next_count || 1) + " 🎲"));
      if (mine) {
        const roll = el("button", "spots-btn primary", "Roll " + (prompt.next_count || 1) + " 🎲");
        roll.type = "button";
        roll.dataset.spotsExplain = "roll";
        roll.addEventListener("click", () => send({ type: "roll" }));
        actions.appendChild(roll);
        if (prompt.stop_allowed) {
          const stop = el("button", "spots-btn", "Stop");
          stop.type = "button";
          stop.dataset.spotsExplain = "stop";
          stop.addEventListener("click", () => send({ type: "stop" }));
          actions.appendChild(stop);
        } else {
          actions.appendChild(el("span", "spots-head-note", "You cannot stop early yet"));
        }
      }
    } else if (prompt.kind === "name_number") {
      if (mine) {
        const row = el("div", "spots-num-row");
        row.dataset.spotsExplain = "name_number";
        prompt.options.forEach((value) => row.appendChild(numberButton(value, () => send({ type: "name_number", value }), true)));
        actions.appendChild(row);
      }
      tray.appendChild(el("span", "spots-head-note", "Dice above the named number are discarded"));
    } else if (prompt.kind === "dig") {
      const list = el("div", "spots-dig-list");
      list.dataset.spotsExplain = "dig";
      prompt.targets.forEach((target) => {
        const item = el("span", "spots-dig-item");
        item.appendChild(el("span", "", (names[target.player_id] || "") + " · "));
        item.appendChild(dieNode(target.value, "is-small"));
        if (mine) {
          const down = el("button", "", "−1");
          down.type = "button";
          down.disabled = target.value <= 0;
          down.addEventListener("click", () => send({ type: "dig_adjust", player_id: target.player_id, index: target.index, delta: -1 }));
          const up = el("button", "", "+1");
          up.type = "button";
          up.disabled = target.value >= 6;
          up.addEventListener("click", () => send({ type: "dig_adjust", player_id: target.player_id, index: target.index, delta: 1 }));
          item.append(down, up);
        }
        list.appendChild(item);
      });
      tray.appendChild(list);
      if (mine) {
        const done = el("button", "spots-btn", "Done");
        done.type = "button";
        done.dataset.spotsExplain = "dig";
        done.addEventListener("click", () => send({ type: "dig_done" }));
        actions.appendChild(done);
        actions.appendChild(el("span", "spots-head-note", prompt.remaining + " adjustment(s) left"));
      }
    } else if (prompt.kind === "retrieve") {
      if (prompt.card) tray.appendChild(el("span", "spots-head-note", "Top of deck: " + dogLabel(prompt.card)));
      if (mine) {
        const row = el("div", "spots-num-row");
        row.dataset.spotsExplain = "retrieve";
        prompt.options.forEach((value) => row.appendChild(numberButton(value, () => send({ type: "retrieve_choose", value }), true)));
        actions.appendChild(row);
      }
    } else if (prompt.kind === "trot") {
      tray.appendChild(el("span", "spots-head-note", trotSource ? "Now tap an empty spot for the die" : "Tap a filled spot on your dog, then an empty spot"));
      if (mine) {
        const skip = el("button", "spots-btn", "Skip");
        skip.type = "button";
        skip.dataset.spotsExplain = "trot";
        skip.addEventListener("click", () => { trotSource = null; send({ type: "trot_skip" }); });
        actions.appendChild(skip);
      }
    } else if (prompt.kind === "bolt_setup") {
      if (mine) {
        const row = el("div", "spots-num-row");
        row.dataset.spotsExplain = "bolt_setup";
        for (let count = prompt.min; count <= prompt.max; count += 1) {
          row.appendChild(numberButton(count, () => send({ type: "bolt_setup", count }), false));
        }
        actions.appendChild(row);
      }
    } else if (prompt.kind === "dogpile_pick") {
      prompt.options.forEach((option) => {
        const label = option.location === "yard" ? "Yard die" : "On a dog";
        const node = dieNode(option.value);
        node.setAttribute("role", "button");
        node.tabIndex = 0;
        node.dataset.spotsExplain = "dogpile_pick";
        node.addEventListener("click", () => {
          if (!mine) return;
          const action = option.location === "yard"
            ? { type: "dogpile_pick", location: "yard", index: option.index }
            : { type: "dogpile_pick", location: "dog", dog: option.dog, spot: option.spot };
          send(action);
        });
        tray.appendChild(node);
        tray.appendChild(el("span", "spots-head-note", label));
      });
    }
  }

  function renderPlayers() {
    const box = byId("spotsPlayers");
    box.replaceChildren();
    if (!view) return;
    const names = nameMap();
    byId("spotsTurnInfo").textContent = "Turn " + view.turn + " · " + (names[view.current_turn] || "");
    view.players.forEach((player) => {
      const row = el("div", "spots-player" + (player.player_id === view.current_turn ? " is-current" : ""));
      row.dataset.spotsExplain = "player";
      const head = el("div", "spots-player-head");
      head.appendChild(el("span", "spots-marker spots-marker-" + (player.color_index % 4)));
      const label = (player.name || player.player_id) + (player.player_id === view.you ? " · You" : "") + (player.is_bot ? " · Bot" : "");
      const name = el("span", "spots-player-name", label);
      name.title = label;
      head.appendChild(name);
      const stats = el("div", "spots-player-stats");
      const pips = el("span", "spots-score-pips");
      for (let index = 0; index < view.win_dogs; index += 1) pips.appendChild(el("i", index < player.scored ? "on" : ""));
      pips.dataset.spotsTip = "Scored dogs: " + player.scored + "/" + view.win_dogs;
      stats.appendChild(pips);
      stats.appendChild(el("span", "", "🦴" + player.treats));
      const yardText = el("span", "", "Yard " + player.yard_total + "/" + view.bust_limit);
      yardText.dataset.spotsTip = "Buried dice total " + player.yard_total + ", busts above " + view.bust_limit;
      stats.appendChild(yardText);
      row.append(head, stats);
      const minis = el("div", "spots-mini-dogs");
      player.dogs.forEach((dog) => {
        const chip = el("span", "spots-mini-dog" + (dog.scored ? " is-scored" : dog.complete ? " is-complete" : ""));
        chip.dataset.spotsTip = dog.name.zh + " · " + dog.name.en;
        chip.dataset.spotsExplain = dogExplainKey(dog);
        if (dog.scored) {
          chip.appendChild(el("span", "", "✓"));
        } else {
          const dots = el("span", "spots-mini-dots");
          dog.spots.forEach((spot) => dots.appendChild(el("i", spot.filled ? "on" : "")));
          chip.appendChild(dots);
          chip.appendChild(el("span", "", dog.spots.filter((spot) => spot.filled).length + "/" + dog.spots.length));
        }
        minis.appendChild(chip);
      });
      row.appendChild(minis);
      box.appendChild(row);
    });
  }

  function renderFinal() {
    const box = byId("spotsFinal");
    box.replaceChildren();
    if (!view || !view.game_over) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    const names = nameMap();
    const winners = (view.winner_ids || []).map((id) => names[id] || id);
    box.appendChild(el("h3", "", "Final scoring · " + winners.join(", ") + " wins"));
    const table = el("div", "spots-final-table");
    ["Player", "Scored", "Open", "Busts", "Placed"].forEach((label) => table.appendChild(el("div", "head", label)));
    view.players.forEach((player) => {
      const isWinner = (view.winner_ids || []).includes(player.player_id);
      table.appendChild(el("div", isWinner ? "winner" : "", (player.name || player.player_id) + (isWinner ? " 🏆" : "")));
      table.appendChild(el("div", "", player.scored + "/" + view.win_dogs));
      table.appendChild(el("div", "", String(player.dogs.filter((dog) => !dog.scored).length)));
      table.appendChild(el("div", "", String(player.stats.busts)));
      table.appendChild(el("div", "", String(player.stats.dice_placed)));
    });
    box.appendChild(table);
    const actions = el("div", "spots-final-actions");
    const humans = view.players.filter((player) => !player.is_bot).length;
    actions.appendChild(el("span", "spots-head-note", (view.ready || []).length + "/" + humans + " confirmed"));
    if (legal("confirm_end")) {
      const confirm = el("button", "spots-btn primary", "Confirm");
      confirm.type = "button";
      confirm.dataset.spotsExplain = "confirm_end";
      confirm.addEventListener("click", () => send({ type: "confirm_end" }));
      actions.appendChild(confirm);
    }
    if (legal("play_again")) {
      const again = el("button", "spots-btn primary", "Play Again");
      again.type = "button";
      again.dataset.spotsExplain = "play_again";
      again.addEventListener("click", () => send({ type: "play_again" }));
      actions.appendChild(again);
    }
    box.appendChild(actions);
  }

  function logText(entry, names) {
    const who = names[entry.player_id] || "";
    const data = entry.data || {};
    switch (entry.key) {
      case "setup": return "Setup · yards " + Object.entries(data.yards || {}).map(([pid, value]) => (names[pid] || pid) + " " + value).join(", ");
      case "turn_start": return "Turn " + data.turn + " · " + who;
      case "trick_reset": return "Trick tiles reset · treat placed on " + trickLabel(data.trick);
      case "trick_chosen": return who + " used " + trickLabel(data.trick) + (data.treats ? " (+" + data.treats + " 🦴)" : "");
      case "draw_dog": return who + " drew " + dogLabel(data.dog);
      case "roll": return who + " rolled " + (data.values || []).join(", ");
      case "reroll": return who + " rerolled → " + (data.values || []).join(", ");
      case "place": return who + " placed " + data.value + " on " + dogLabel(data.dog);
      case "bury": return who + " buried " + data.value + " (yard " + data.yard_total + ")";
      case "discard": return who + " discarded " + (data.values || []).join(", ");
      case "bust": return who + " busted! Lost " + data.dice_returned + " dice";
      case "all_bust": return "No dice left in the supply · everyone busts";
      case "score": return who + " scored " + data.count + " dog" + (data.count === 1 ? "" : "s");
      case "gain_treats": return who + " took " + data.amount + " 🦴";
      case "lose_treats": return who + " returned " + data.amount + " 🦴";
      case "double_treats": return who + " doubled treats (+" + data.amount + " 🦴)";
      case "name_number": return who + " named " + data.value;
      case "choose_number": return who + " kept every " + data.value;
      case "keep_dice": return who + " kept " + (data.values || []).join(", ");
      case "dig_adjust": return who + " changed a buried die " + data.old + " → " + data.new;
      case "dig_skip": return who + " had nothing to dig";
      case "retrieve": return who + " set a die to " + data.value;
      case "trot_move": return who + " moved a die onto " + dogLabel(data.to_dog);
      case "bolt_setup": return who + " set aside " + data.count + " dice";
      case "dogpile_pick": return who + " picked their own " + data.value + " to reroll";
      case "no_dice": return who + " had no dice to roll";
      case "stop": return who + " stopped rolling";
      case "win": return who + " wins!";
      case "confirm_end": return who + " confirmed the results";
      default: return entry.key;
    }
  }

  function renderLog() {
    const list = byId("spotsLog");
    list.replaceChildren();
    if (!view) { byId("spotsLogCount").textContent = ""; return; }
    const names = nameMap();
    const entries = view.log || [];
    byId("spotsLogCount").textContent = "(" + entries.length + ")";
    entries.slice(-40).forEach((entry) => list.appendChild(el("li", "", logText(entry, names))));
  }

  function renderAnnounce() {
    const box = byId("spotsAnnounce");
    if (!view) { box.classList.add("hidden"); return; }
    const names = nameMap();
    const entries = (view.log || []).filter((entry) => ["bust", "score", "win", "trick_reset", "all_bust"].includes(entry.key));
    const latest = entries[entries.length - 1];
    if (!latest || latest.seq <= lastAnnounceSeq) {
      if (!latest) lastAnnounceSeq = 0;
      return;
    }
    lastAnnounceSeq = latest.seq;
    box.textContent = logText(latest, names);
    box.classList.remove("hidden");
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => box.classList.add("hidden"), 4500);
  }

  function renderAll() {
    renderStatus();
    renderTricks();
    renderTray();
    renderYou();
    renderPlayers();
    renderFinal();
    renderLog();
    renderAnnounce();
    hintWidget?.refresh();
  }

  window.renderSpotsGameState = (data) => {
    const next = data?.view;
    if (!next || next.game_id !== "spots") return;
    const previousGame = view?.games_played;
    view = next;
    if (previousGame !== view.games_played) {
      lastAnnounceSeq = 0;
      keepIds = new Set();
    }
    if (typeof currentGameType !== "undefined" && currentGameType !== "spots") currentGameType = "spots";
    if (typeof setGamePanelVisibility === "function") setGamePanelVisibility("spots");
    hideTooltip();
    renderAll();
    if (typeof logGameEvents === "function") logGameEvents(data);
  };

  window.showSpotsHeaderActions = (show) => {
    const header = byId("spotsHeaderActions");
    if (header) header.style.display = show ? "flex" : "none";
    if (!show) {
      explainWidget?.exit();
      helpWidget?.close();
      hintWidget?.close();
      hideTooltip();
    }
  };

  window.clearSpotsState = () => {
    view = null;
    selectedDieId = null;
    selectedTrick = null;
    trotSource = null;
    keepIds = new Set();
    lastAnnounceSeq = 0;
    hideTooltip();
    byId("spotsTricks")?.replaceChildren();
    byId("spotsDogs")?.replaceChildren();
    byId("spotsPlayers")?.replaceChildren();
    byId("spotsLog")?.replaceChildren();
    byId("spotsFinal")?.classList.add("hidden");
    byId("spotsAnnounce")?.classList.add("hidden");
    byId("spotsTraySection")?.classList.add("hidden");
    if (byId("spotsStatus")) byId("spotsStatus").textContent = "Waiting to start";
  };

  /* ------------------------------------------------------------------ *
   * Room config (lives in Room Control, never on the board)
   * ------------------------------------------------------------------ */

  window.getSpotsConfig = () => {
    const select = byId("spotsTrickSet");
    return { trick_set: select && select.value === "random" ? "random" : "beginner" };
  };

  window.updateSpotsConfigRow = () => {
    const box = byId("spotsConfigBox");
    if (!box) return;
    const state = typeof currentRoomState === "undefined" ? null : currentRoomState;
    const show = !!state && state.game_type === "spots" && state.status === "lobby";
    box.classList.toggle("hidden", !show);
    box.setAttribute("aria-hidden", String(!show));
    if (!show) { configRoomId = null; return; }
    const select = byId("spotsTrickSet");
    if (!select || configRoomId === state.room_id) return;
    configRoomId = state.room_id;
    const configured = state.game_config && state.game_config.trick_set;
    select.value = configured === "random" ? "random" : "beginner";
  };

  /* ------------------------------------------------------------------ *
   * Wiring
   * ------------------------------------------------------------------ */

  function initSpots() {
    initHelpExplainHint();
    loadCatalog();
    const panel = byId("spotsPanel");
    panel?.addEventListener("pointerover", (event) => {
      if (event.pointerType !== "mouse") return;
      const node = event.target.closest("[data-spots-tip]");
      if (node) showTooltip(node); else hideTooltip();
    });
    panel?.addEventListener("pointerleave", hideTooltip);
    panel?.addEventListener("pointerdown", (event) => {
      panelTouch = event.pointerType === "touch" ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null;
    });
    panel?.addEventListener("pointermove", (event) => {
      if (panelTouch && Math.hypot(event.clientX - panelTouch.x, event.clientY - panelTouch.y) > 10) panelTouch = null;
    });
    panel?.addEventListener("pointercancel", () => { panelTouch = null; });
    panel?.addEventListener("pointerup", (event) => {
      const start = panelTouch;
      panelTouch = null;
      if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
      const node = event.target.closest("[data-spots-tip]");
      if (node && !event.target.closest("button, [role='button']")) showTooltip(node);
    });
    // Tapping empty space cancels a pending trick choice.
    panel?.addEventListener("click", (event) => {
      if (!selectedTrick) return;
      if (event.target.closest(".spots-trick") || event.target.closest("#spotsTrickConfirm")) return;
      selectedTrick = null;
      renderTricks();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (selectedTrick || selectedDieId) {
        selectedTrick = null;
        selectedDieId = null;
        renderTricks();
        renderTray();
        renderYou();
      }
      hideTooltip();
    });
    window.addEventListener("scroll", hideTooltip, true);
    document.addEventListener("obg:help-lang", () => { if (view) renderAll(); });

    if (typeof currentRoomState !== "undefined" && currentRoomState?.game_type === "spots") {
      window.showSpotsHeaderActions(true);
      window.updateSpotsConfigRow();
      if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "spots") {
        window.renderSpotsGameState(lastGameStatePayload);
      }
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initSpots);
  else initSpots();
})();
