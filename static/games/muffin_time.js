(() => {
  "use strict";
  const GAME_ID = "muffin_time";
  const AUTOPASS_KEY = "openboardgame:muffin_time_autopass";
  const MARKS = [
    ["circle", "#dc2626"], ["square", "#2563eb"], ["diamond", "#16a34a"], ["triangle", "#d97706"],
    ["star", "#9333ea"], ["hex", "#0891b2"], ["pent", "#db2777"], ["oct", "#4b5563"], ["cross", "#65a30d"],
  ];
  const KIND = {
    action: { emoji: "🔵", zh: "行动牌", en: "Action" },
    trap: { emoji: "🔴", zh: "陷阱牌", en: "Trap" },
    counter: { emoji: "🟢", zh: "反击牌", en: "Counter" },
  };
  const HAND_CHOICE_KINDS = new Set(["discard", "discard_any", "give", "keep_one"]);
  const GAIN_OPS = new Set(["draw", "draw_bottom", "draw_bear", "level_up", "take_discard", "look_top", "steal", "steal_each", "steal_same", "steal_all", "barbershop", "peek_take", "mg_guess"]);
  const REDUCE_OPS = new Set(["discard", "discard_all", "everyone_discard", "level_down", "discard_self", "discard_choice", "keep_one", "give", "lemon_purge"]);

  const panel = document.getElementById("muffinTimePanel");
  const header = document.getElementById("muffinTimeHeaderActions");
  const dialog = document.getElementById("muffinTimeDialog");
  const $ = (suffix) => document.getElementById("mt" + suffix);
  const hintButton = document.getElementById("muffinTimeHintBtn");
  const helpButton = document.getElementById("muffinTimeHelpBtn");
  const explainButton = document.getElementById("muffinTimeExplainBtn");
  const tooltip = $("Tooltip");

  let view = null;
  let selected = null;
  let selectedTrap = null;
  let choicePicks = [];
  let choiceSeen = null;
  const options = {};
  let busy = false;
  let signature = null;
  let botStatus = null;
  let autoPass = true;
  let lastAutoPass = null;
  let busyTimer, tipTimer, autoTimer, focusBeforeDialog;
  let handGesture = null;
  let suppressHandClickUntil = 0;

  try {
    const stored = localStorage.getItem(AUTOPASS_KEY);
    if (stored !== null) autoPass = stored !== "0";
  } catch (error) {
    autoPass = true;
  }

  function lang() {
    return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
  }
  function el(tag, cls, content) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content != null) node.textContent = content;
    return node;
  }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  function text(id, content) {
    const node = $(id);
    if (node) node.textContent = content;
  }
  function show(id, visible) {
    const node = $(id);
    if (node) node.classList.toggle("hidden", !visible);
  }
  function cardOf(key) {
    return view?.cards?.[key] || null;
  }
  function cardLabel(key) {
    const card = cardOf(key);
    return card ? `${card.emoji} ${card.name} · ${card.name_zh}` : (key || "—");
  }
  function cardText(key) {
    const card = cardOf(key);
    if (!card) return "";
    return card.text[lang()] || card.text.en || "";
  }
  function kindText(kind) {
    const info = KIND[kind] || KIND.action;
    return `${info.emoji} ${lang() === "zh" ? info.zh : info.en}`;
  }
  function flagsOf(card) {
    const flags = [];
    if (card.minigame) flags.push("🎲 Mini-game");
    if (card.counterable === false) flags.push("🚫 Uncounterable");
    const trigger = card.trigger;
    if (trigger === "passive") flags.push("♾️ Passive");
    else if (trigger === "manual") flags.push("🖐 Manual");
    else if (trigger === "hand_empty") flags.push("🖐 Empty hand");
    else if (trigger) flags.push("⚡ Reaction");
    return flags;
  }
  function flagOf(card) {
    return flagsOf(card)[0] || "";
  }
  function nameOf(id) {
    return view?.players.find((player) => player.player_id === id)?.name || id || "—";
  }
  function me() {
    return view?.players.find((player) => player.player_id === view.you) || null;
  }
  function readyIds() {
    return view?.ready || [];
  }
  function leaderOf(list) {
    return list.slice().sort((a, b) => (Number(b.declared) - Number(a.declared)) || (b.hand_count - a.hand_count))[0] || null;
  }
  function can(kind) {
    return !!view && !busy && socket.connected && view.legal_actions.includes(kind);
  }
  function annotate(node, key, description) {
    node.dataset.mtExplain = key;
    if (description) node.dataset.mtTip = description;
    if (node.tagName !== "BUTTON") node.tabIndex = 0;
    return node;
  }
  function optionState(key) {
    if (!options[key]) options[key] = {};
    return options[key];
  }
  function isHandChoice() {
    return view?.phase === "choice" && !!view.choice?.your_turn && HAND_CHOICE_KINDS.has(view.choice.kind);
  }
  function choiceLimit() {
    const choice = view?.choice || {};
    if (choice.kind === "keep_one" || choice.kind === "look_top" || choice.kind === "peek_take" || choice.kind === "take_trap") {
      return { min: 1, max: 1 };
    }
    if (choice.kind === "discard") return { min: choice.count, max: choice.count };
    return { min: choice.min ?? 0, max: choice.max ?? 0 };
  }
  function useMode(key) {
    const playable = view?.playable || {};
    if ((playable.counter || []).includes(key)) return "counter";
    if ((playable.play || []).includes(key)) return "play";
    if ((playable.place_trap || []).includes(key)) return "place_trap";
    return null;
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tooltip?.classList.add("hidden");
  }
  function tip(target, autoHide = false) {
    if (!target || !target.dataset?.mtTip || mtExplain?.isActive() || mtHelp?.isOpen() || mtHint?.isOpen() || dialog?.open) return;
    hideTip();
    tooltip.textContent = target.dataset.mtTip;
    tooltip.classList.remove("hidden");
    const rect = target.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - box.width - 12))}px`;
    tooltip.style.top = `${rect.bottom + box.height + 15 < innerHeight ? rect.bottom + 6 : Math.max(12, rect.top - box.height - 6)}px`;
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }
  function openDialog(title, content) {
    hideTip();
    focusBeforeDialog = document.activeElement;
    text("DialogTitle", title);
    $("DialogBody").replaceChildren(typeof content === "string" ? el("p", "", content) : content);
    if (!dialog.open) dialog.showModal();
    $("DialogClose")?.focus();
  }
  function send(kind, fields = {}) {
    if (!can(kind)) return;
    busy = true;
    hideTip();
    clearTimeout(autoTimer);
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => { busy = false; render(); }, 4000);
    sendAction({ type: kind, game_token: view.game_token, window_id: view.window_id, ...fields });
  }

  /* ------------------------------------------------------------------ *
   * Help / Explain / Hint content
   * ------------------------------------------------------------------ */

  const MT_HELP = {
    gameId: "muffin_time",
    compact: true,
    title: { zh: "吸爆松饼 · Muffin Time", en: "Muffin Time" },
    basic: {
      win: {
        zh: "2 到 8 人玩。手牌恰好等于目标张数（默认 10 张）时喊出 It's Muffin Time!（🧁），并把张数保持到自己下个回合开始，就获胜。",
        en: "For 2 to 8 players. Hold exactly the target number of cards, 10 by default, shout It's Muffin Time! (🧁), and still hold that exact number when your next turn starts to win."
      },
      turn: {
        zh: "轮到你时可以先盖 1 张陷阱牌（🔴，面前最多 3 张），然后二选一：从抽牌堆（🂠）抽 1 张，或者打出 1 张行动牌（🔵）。",
        en: "On your turn you may first place 1 Trap card (🔴) face down, up to 3 in front of you, and then you either draw 1 card from the draw pile (🂠) or play 1 Action card (🔵)."
      },
      key: {
        zh: "张数太多就弃牌，太少就抽牌，接近目标时留好反击牌（🟢）保护自己，同时用偷牌和弃牌打乱喊过口号的人。",
        en: "Discard when you hold too many cards and draw when you hold too few, keep Counter cards (🟢) for protection near the target, and use steals and discards to break anyone who has shouted."
      }
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标与胜利", en: "Goal and winning" },
        html: {
          zh: "<p>每人开局 3 张牌，目标是让手牌恰好等于目标张数（🧁，默认 10）。张数正好时必须主动喊 It's Muffin Time!，喊完张数一变口号就作废，要重新喊。</p><p>喊过之后，你要撑到自己的下个回合开始仍然一张不多一张不少，才真正获胜。这段时间别人会来偷你的牌、逼你弃牌，而你的反击牌（🟢）和陷阱牌（🔴）就是护身符。</p><p>少数牌会改变规则：TIME OF DEATH 把目标张数改成 1 到 20 之间的任意数，HOLD YOUR HORSES 暂时禁止所有人获胜，THE END 和 ONE YEAR TO LIVE 会在出牌者下个回合开始时让牌最少或最多的人直接获胜，DRAW A BEAR 抽到 DESMOND 立即获胜。</p>",
          en: "<p>Everyone starts with 3 cards and wants to hold exactly the target number of cards (🧁, 10 by default). When your count is exact you must shout It's Muffin Time! yourself, and if your count changes the shout is lost and you must shout again.</p><p>After shouting you win only if you still hold exactly that number when your next turn starts. Until then other players will steal from you and force you to discard, so your Counter cards (🟢) and Trap cards (🔴) are your shield.</p><p>A few cards change the rules: TIME OF DEATH sets the target number to any value from 1 to 20, HOLD YOUR HORSES stops anyone from winning for a while, THE END and ONE YEAR TO LIVE make the player with the fewest or the most cards win when the next turn of their owner starts, and DRAW A BEAR wins at once if DESMOND is among the cards drawn.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Your turn" },
        html: {
          zh: "<p>轮到你时先决定要不要盖 1 张陷阱牌（🔴）。盖牌是免费的，但面前最多 3 张，满了就要选一张替换。之后二选一：点抽牌堆（🂠）抽 1 张，或者从手牌里打出 1 张行动牌（🔵）。</p><p>出牌后行动牌的效果不会立刻结算，而是先进入响应窗口，等其他人表态。全员放过之后效果才生效，然后回合交给下一位。MUFFIN FACTORY 这张牌让你本回合可以再打 2 张行动牌。</p><p>牌库抽完时会把弃牌堆洗回牌库。手里没有任何行动牌也抽不到牌时，回合会自动跳过。</p>",
          en: "<p>On your turn first decide whether to place 1 Trap card (🔴). Placing is free, but you can keep at most 3 in front of you and must choose one to replace when full. Then do exactly one of two things: tap the draw pile (🂠) to draw 1 card, or play 1 Action card (🔵) from your hand.</p><p>A played Action does not resolve at once. It opens a reaction window where the rest of the table answers, and the effect happens only after everyone has let it pass, after which the turn moves on. MUFFIN FACTORY lets you play 2 more Action cards this turn.</p><p>When the draw pile runs out the discard pile is shuffled back in. If you hold no Action card and nothing can be drawn, your turn is skipped automatically.</p>"
        }
      },
      {
        id: "cards",
        label: { zh: "三种牌", en: "The three card types" },
        html: {
          zh: "<p><strong>行动牌（🔵）</strong>在牌面上写明效果，常见的是抽牌、偷牌、逼人弃牌、交牌、交换手牌、跳过回合和改变规则。大部分行动牌可以被反击，小游戏牌（🎲）不能被反击。</p><p><strong>陷阱牌（🔴）</strong>盖在你面前，满足条件时翻开并生效。有的陷阱是被偷或被弃牌时自动触发，有的是被动常驻，有的要等手里没牌才能翻，还有一类是线下口头约定，线上改由你自己指定目标。</p><p><strong>反击牌（🟢）</strong>不在自己回合主动打出，而是在响应窗口里回应别人的牌。每张反击牌都写明能回应什么：取消、把牌退回、把牌拿走、改目标、一起承担或让效果加倍。牌面写明「This cannot be countered」的效果不能被反击。</p>",
          en: "<p><strong>Action cards (🔵)</strong> spell out their effect on the card. Common ones draw, steal, force discards, hand cards over, swap hands, skip turns and change the rules. Most Actions can be countered, while Mini-game cards (🎲) cannot.</p><p><strong>Trap cards (🔴)</strong> sit face down in front of you and flip when their condition is met. Some trigger when you are stolen from or forced to discard, some are always on, some flip only when your hand is empty, and the table-talk traps let you name the target yourself online.</p><p><strong>Counter cards (🟢)</strong> are never played on your own turn. You answer someone else's card inside a reaction window, and each Counter says what it answers: cancel it, return it, take it, redirect it, share it or double it. A card marked as unable to be countered cannot be answered.</p>"
        }
      },
      {
        id: "reaction",
        label: { zh: "响应窗口", en: "Reaction window" },
        html: {
          zh: "<p>任何可以被反击的牌打出后都会打开响应窗口。出牌者默认同意，其他所有人依次选择放过（Pass）或者出 1 张反击牌（🟢）、翻 1 张符合条件的陷阱牌（🔴）。</p><p>有人回应时窗口重新打开一次，等剩下的人表态。窗口里叠起来的牌从上往下结算：上面的反击牌先作用在它下面那张牌上，然后再结算最底下的原始牌。</p><p>如果你手里没有任何能回应的牌，可以打开自动放过，窗口轮到你时会自动发送 Pass。这个设置只影响你自己的界面。</p>",
          en: "<p>Any card that can be countered opens a reaction window. The player who played it is counted as agreed, and everyone else either passes or answers with 1 Counter card (🟢) or by flipping 1 Trap card (🔴) that fits.</p><p>Every answer reopens the window for the remaining players. Cards stacked in the window resolve from the top down, so a Counter acts on the card directly beneath it before the original card at the bottom resolves.</p><p>If you hold nothing that can answer, switch on auto-pass and the window will send Pass for you. The setting only affects your own screen.</p>"
        }
      },
      {
        id: "traps",
        label: { zh: "陷阱牌", en: "Traps" },
        html: {
          zh: "<p>陷阱牌（🔴）在你回合开始时可以盖下，面前最多 3 张，只有你自己看得见牌面。盖下的陷阱在合适时机翻开，翻开后本局作废并进入弃牌堆。</p><p>被偷或被逼弃牌时翻开的陷阱最直接：YOU FOOL 取消对方的弃牌效果，UPSIDE DOWN 把效果转给出牌的人，NEEDLES 取消偷牌并反过来偷对方 5 张。常驻陷阱 CARD SICK 让你一超过目标张数就自动弃到目标，SUPER GUY 让别人对你出的反击牌全部失效。</p><p>口头约定的陷阱在线上没有对应的触发动作，改由你在自己回合翻开并亲自指定目标。这是一种荣誉制，请按牌面描述的线下情境来用。</p>",
          en: "<p>You may place a Trap card (🔴) at the start of your turn, up to 3 in front of you, and only you can see their faces. A placed Trap is flipped at the right moment and then goes to the discard pile.</p><p>Traps that answer a steal or a forced discard are the most direct: YOU FOOL cancels the discard, UPSIDE DOWN sends the effect back to the player who played it, and NEEDLES cancels the steal and steals 5 cards from them instead. CARD SICK is always on and trims your hand down to the target number, and SUPER GUY makes every Counter played against you fizzle.</p><p>The table-talk traps have no online trigger, so you flip them on your own turn and name the target yourself. This is an honour system, so use them for the situation written on the card.</p>"
        }
      },
      {
        id: "minigames",
        label: { zh: "小游戏与选择", en: "Mini-games and choices" },
        html: {
          zh: "<p>小游戏牌（🎲）不能被反击，效果由出牌者指定。猜拳由双方各出一个手势，赢家抽牌。猜行动牌张数时猜中，就能把对方的行动牌全拿走。倒背字母表这类线下挑战，由被指定的人如实自报成功或失败。抛硬币由系统随机决定。</p><p>需要选牌的效果会弹出选择面板。被逼弃牌的人自己选要弃的牌，交牌的人自己选要交出的牌，ONLY ONE 让每个人自己选留哪一张。被偷的人手牌只给偷牌者看，牌库顶也只给查看的人看。</p>",
          en: "<p>Mini-game cards (🎲) cannot be countered, and the players decide the outcome. In rock-paper-scissors both players pick a hand and the winner draws. A correct guess at the number of Action cards takes all of them. Offline challenges such as saying the alphabet backwards are reported honestly by the chosen player. A coin flip is decided by the server.</p><p>Effects that need a selection open a choice panel. A player forced to discard picks the cards themselves, a player giving cards picks what to hand over, and ONLY ONE lets everyone keep the one card they want. A peeked hand is shown only to the player peeking, and the top of the deck is shown only to the player looking.</p>"
        }
      },
      {
        id: "rounds",
        label: { zh: "轮次、终局与隐私", en: "Rounds, ending and privacy" },
        html: {
          zh: "<p>每位玩家各行动一次算一轮。每轮结束牌桌会暂停并展示本轮小结，全员点击 Next Round 之后才进入下一轮。</p><p>有人获胜后进入终局面板，里面列出获胜原因、每个人亮出的手牌、面前的陷阱以及抽牌、出牌、反击、被针对次数等统计。全员点击 Confirm End 之后，房间才可以开始新的一局。</p><p>手牌（🔒）只有本人可见，牌堆顶和盖着的陷阱对别人隐藏。机器人（🤖）只使用自己的手牌和公开信息决策。</p>",
          en: "<p>One round is one turn for every player. At the end of each round the table pauses with a short summary, and the next round starts only after everyone presses Next Round.</p><p>When someone wins, the final panel lists the winning reason, every player's revealed hand, the traps in front of them, and statistics such as cards drawn, cards played, counters used and times targeted. The room can start a new game only after everyone presses Confirm End.</p><p>Your hand (🔒) is visible only to you, and the top of the deck and face-down traps are hidden from everyone else. Bots (🤖) decide from their own hand and public information only.</p>"
        }
      }
    ]
  };

  const MT_EXPLAIN = {
    ai: {
      zh: "AI opponent（🤖）：在 Room Control 里点 Add Bot 加入的机器人。它会自动出牌、回应、选牌、确认轮次和终局，只看自己的手牌和桌面公开信息，不会读取别人的手牌、盖着的陷阱或牌库顺序。Thinking 表示它正在行动。",
      en: "AI opponent (🤖): a bot added with Add Bot in Room Control. It plays cards, answers, makes choices and confirms rounds and the final results on its own, using only its own hand and public information, never other hands, face-down traps or the deck order. Thinking means it is acting."
    },
    round: {
      zh: "Round（🔁）：每位玩家各行动一次算一轮。每轮结束会暂停并展示小结，全员点 Next Round 后才继续。",
      en: "Round (🔁): one turn for every player. The table pauses at the end of each round with a summary until everyone presses Next Round."
    },
    goal: {
      zh: "Goal（🧁）：获胜需要的手牌张数，默认 10，TIME OF DEATH 可以把它改成 1 到 20。张数正好时喊出口号并保持到自己下个回合开始。",
      en: "Goal (🧁): the exact hand size needed to win, 10 by default, which TIME OF DEATH can change to any number from 1 to 20. Hold exactly that many cards, shout, and keep it until your next turn starts."
    },
    shout: {
      zh: "It's Muffin Time!（🧁）：手牌正好等于目标张数时点这里喊口号。喊完张数一变就作废，要重新喊。",
      en: "It's Muffin Time! (🧁): press this to shout when your hand is exactly the target size. If your count changes the shout is lost and you must shout again."
    },
    deck: {
      zh: "Draw pile（🂠）：牌面和顺序都隐藏，数字是剩余张数。轮到你时点这里抽 1 张并结束回合，抽牌堆抽完会把弃牌堆洗回来。",
      en: "Draw pile (🂠): faces and order are hidden and the number is how many cards remain. Tap it on your turn to draw 1 card and end the turn, and the discard pile is shuffled back when it runs out."
    },
    discard: {
      zh: "Discard pile：所有打出的牌、被取消的牌和翻开的陷阱都在这里，全部公开。点击查看完整弃牌堆。",
      en: "Discard pile: every played card, cancelled card and flipped trap lands here in public view. Tap to see the whole pile."
    },
    removed: {
      zh: "Removed（🚫）：被移出本局的牌，不会再回到牌库。例如被 NO ONE LIKES YOU 取消的行动牌。",
      en: "Removed (🚫): cards taken out of the game for good, such as an Action cancelled by NO ONE LIKES YOU."
    },
    reaction: {
      zh: "Reaction window：可以反击的牌打出后先停在这里，等其他人表态。出牌者默认同意，其他人选择 Pass、出反击牌（🟢）或翻陷阱牌（🔴）。叠起来的牌从上往下结算。",
      en: "Reaction window: a counterable card waits here for the table to answer. The player who played it is counted as agreed, and everyone else passes, plays a Counter (🟢) or flips a Trap (🔴). Stacked cards resolve from the top down."
    },
    pass: {
      zh: "Pass：表示你不回应这张牌。全员放过之后效果立刻结算。这不是结束你的回合。",
      en: "Pass: say you will not answer this card. Once everyone has passed the effect resolves at once. This does not end your turn."
    },
    autopass: {
      zh: "Auto-pass：勾选后，当你在响应窗口里没有任何可出的反击牌或可翻的陷阱时，会自动替你发送 Pass。只影响你自己的界面。",
      en: "Auto-pass: when ticked, the reaction window sends Pass for you whenever you hold no playable Counter and have no flippable Trap. It only affects your own screen."
    },
    choice: {
      zh: "Choice：当前需要有人做选择。提示文字说明要选几张、选什么，选好后点确认。被指定的人自己决定，不会替别人代选。",
      en: "Choice: someone has to decide. The prompt says how many cards or which option to pick, then press confirm. The chosen player decides for themselves."
    },
    review: {
      zh: "Round review：本轮小结。列出每位玩家当前的手牌张数、陷阱数量和是否喊过口号，以及本轮发生的事。全员点 Next Round 后继续。",
      en: "Round review: a summary of the round listing every player's hand size, trap count and shout status, plus what happened. Everyone presses Next Round to continue."
    },
    final: {
      zh: "Final results：获胜者、获胜原因和每位玩家的完整统计与亮出的手牌。每位玩家点 Confirm End 后，房间才能开始新的一局。",
      en: "Final results: the winner, the reason and every player's full statistics and revealed hand. The room can start a new game only after each player presses Confirm End."
    },
    hand: {
      zh: "Hand（🔒）：只有你能看到自己的牌面，其他人只看到张数。点一张牌会展开牌面全文和可用操作，再点一次或点 Cancel 收起。牌框颜色表示种类：行动牌（🔵）、陷阱牌（🔴）、反击牌（🟢）。",
      en: "Hand (🔒): only you see your cards while everyone else sees just the count. Tap a card to expand its full text and available actions, and tap again or press Cancel to close it. The border colour shows the type: Action (🔵), Trap (🔴) or Counter (🟢)."
    },
    traps: {
      zh: "Your placed traps：你盖在自己面前的陷阱牌（🔴），最多 3 张，只有你看得见牌面。亮起红框的陷阱现在可以翻开。",
      en: "Your placed traps: the Trap cards (🔴) face down in front of you, up to 3, and only you can see them. A trap with a red glow can be flipped right now."
    },
    log: {
      zh: "Recent moves：按时间倒序列出已经公开的动作。偷牌和抽牌只显示张数，不显示具体牌面。",
      en: "Recent moves: public actions in reverse order. Draws and steals show only counts, never the card faces."
    },
    dialog_close: {
      zh: "Close：关闭当前对话框回到牌桌，也可以按 Esc。",
      en: "Close: close this dialog and return to the table, or press Esc."
    },
    player: {
      zh: "Players：每位玩家的名字、公开手牌张数（🃏）和面前盖着的陷阱数量。Turn 表示正在行动的人，Muffin Time!（🧁）表示已经喊过口号，Skip 表示将跳过的回合数，You 和 AI（🤖）区分你自己和机器人。",
      en: "Players: each player's name, public hand count (🃏) and number of face-down traps. Turn marks who is acting, Muffin Time! (🧁) marks a player who has shouted, Skip is how many turns they will miss, and You and AI (🤖) tell you apart from bots."
    },
    card: {
      zh: "Card：一张具体的牌。上方色条和圆点表示种类（行动牌🔵、陷阱牌🔴、反击牌🟢），右上角标签表示触发方式（小游戏🎲、被动♾️、手动🖐、响应⚡）。展开后可以看到完整效果。",
      en: "Card: one specific card. The colour strip and dot show its type (Action 🔵, Trap 🔴, Counter 🟢), and the corner tag shows how it triggers (Mini-game 🎲, Passive ♾️, Manual 🖐, Reaction ⚡). Expand it to read the full effect."
    },
    use_play: {
      zh: "Play（🔵）：打出这张行动牌。效果会先进入响应窗口，等其他人表态后才结算。",
      en: "Play (🔵): play this Action card. It enters the reaction window first and resolves only after the table answers."
    },
    use_place_trap: {
      zh: "Place Trap（🔴）：把这张陷阱牌盖在自己面前。它不结束回合，你盖完还可以抽牌或出牌。",
      en: "Place Trap (🔴): put this Trap face down in front of you. It does not end your turn, so you can still draw or play afterwards."
    },
    use_counter: {
      zh: "Play Counter（🟢）：在响应窗口里用这张反击牌回应桌上的牌。具体效果见牌面全文。",
      en: "Play Counter (🟢): answer the card on the table with this Counter inside the reaction window. Its exact effect is in the full card text."
    },
    use_flip: {
      zh: "Flip Trap（🔴）：翻开面前这张符合条件的陷阱牌并立刻生效。",
      en: "Flip Trap (🔴): turn over this Trap in front of you now that its condition is met, and apply it at once."
    },
    trap_slot: {
      zh: "Trap slot（🔴）：别人面前盖着的陷阱。你只能看到有几张，看不到牌面。",
      en: "Trap slot (🔴): a face-down trap in front of another player. You can see how many there are but not their faces."
    },
    choice_card: {
      zh: "Choice card：这次选择里可以挑选的牌。点一下选中，再点确认提交。",
      en: "Choice card: one of the cards you may pick in this choice. Tap to select it, then confirm."
    }
  };

  let mtHelp = null;
  let mtExplain = null;
  let mtHint = null;

  function extendCardExplanations() {
    if (!view?.cards) return;
    for (const [key, card] of Object.entries(view.cards)) {
      const id = "card:" + key;
      if (MT_EXPLAIN[id]) continue;
      MT_EXPLAIN[id] = {
        zh: `${card.name_zh}（${card.emoji}）：${kindTextZh(card.kind)}。${card.text.zh}`,
        en: `${card.name} (${card.emoji}): ${kindTextEn(card.kind)}. ${card.text.en}`
      };
    }
  }
  function kindTextZh(kind) {
    return (KIND[kind] || KIND.action).zh;
  }
  function kindTextEn(kind) {
    return (KIND[kind] || KIND.action).en;
  }

  /* ------------------------------------------------------------------ *
   * Hint
   * ------------------------------------------------------------------ */

  function estimateDelta(key) {
    const card = cardOf(key);
    if (!card) return 0;
    const effect = card.effect || {};
    const op = effect.op;
    const n = Number(effect.n ?? 1);
    if (op === "draw" || op === "draw_bottom" || op === "draw_bear" || op === "take_discard") return n;
    if (op === "level_up") return Number(effect.self_n || 0);
    if (op === "steal" || op === "steal_each" || op === "steal_same" || op === "barbershop") return n;
    if (op === "steal_all") return 6;
    if (op === "discard" || op === "everyone_discard" || op === "give") return -n;
    if (op === "level_down") return -Number(effect.self_n || 0);
    if (op === "discard_all") return -(view.hand.length - 1);
    if (op === "keep_one") return -(view.hand.length - 2);
    if (op === "discard_choice") return -(effect.n ?? Math.max(0, view.hand.length - view.target_number));
    return 0;
  }

  function hintAdvice(hintLang) {
    const zh = hintLang === "zh";
    const out = [];
    const own = me();
    const size = view.hand.length;
    const goal = view.target_number;
    const legal = view.legal_actions;
    const others = view.players.filter((player) => player.player_id !== view.you);
    const leader = leaderOf(others);
    const short = (key) => {
      const card = cardOf(key);
      return card ? `${card.emoji} ${zh ? card.name_zh : card.name}` : key;
    };
    if (view.phase === "final_review" || view.phase === "game_over") {
      if (legal.includes("confirm_end")) {
        out.push({
          title: zh ? "点 Confirm End 确认终局" : "Press Confirm End",
          why: zh ? "全员确认之后房间才能开始新的一局，机器人会自动确认。" : "The room can start a new game only after everyone confirms, and bots confirm on their own."
        });
      } else {
        out.push({
          title: zh ? "等其他人确认" : "Wait for the others",
          why: zh ? "你已经确认过了，可以先看终局统计。" : "You already confirmed, so take a look at the final statistics."
        });
      }
      return out;
    }
    if (view.phase === "round_review") {
      out.push({
        title: legal.includes("next_round") ? (zh ? "点 Next Round 继续" : "Press Next Round") : (zh ? "等其他人确认" : "Wait for the others"),
        why: zh ? "本轮已经结束，全员确认后才会开始下一轮。" : "The round is over and the next one starts once everyone confirms."
      });
      return out;
    }
    if (legal.includes("shout")) {
      out.push({
        title: zh ? "马上喊 It's Muffin Time!" : "Shout It's Muffin Time! now",
        why: zh ? `你现在正好 ${goal} 张。喊完只要撑到下个回合开始还是这个张数就赢。` : `You hold exactly ${goal} cards. Shout now and keep that count until your next turn starts to win.`
      });
    }
    if (view.phase === "choice" && view.choice?.your_turn) {
      const kind = view.choice.kind;
      const advice = {
        discard: zh ? "选你最不想留的牌弃掉，优先弃掉用不上的陷阱牌（🔴）。" : "Discard the cards you need least, starting with Traps (🔴) you cannot trigger.",
        discard_any: zh ? "弃牌张数不限。离目标还远就少弃几张，超过了就多弃几张。" : "Discard as many as you like. Drop fewer when you are far from the target and more when you are over it.",
        give: zh ? "挑对对方帮助最小的牌交出去，别把反击牌送人。" : "Hand over the cards that help the other player least and keep your Counters.",
        keep_one: zh ? "只留 1 张，留一张最灵活的反击牌（🟢）或者能抽牌的行动牌（🔵）。" : "Keep 1 card only, ideally a flexible Counter (🟢) or an Action (🔵) that draws.",
        look_top: zh ? "从牌库顶挑一张最接近目标张数的牌。" : "Take the card from the top of the deck that moves you closest to the target.",
        peek_take: zh ? "拿走对方的反击牌（🟢）或者对你最有用的一张。" : "Take one of their Counter cards (🟢) or the card that helps you most.",
        take_trap: zh ? "拿走对你威胁最大的陷阱牌（🔴）。" : "Take the Trap (🔴) that threatens you most.",
        rps: zh ? "任意出一个手势，猜拳没有稳赢的选法。" : "Pick any hand, there is no safe choice in rock-paper-scissors.",
        option: zh ? "按实际结果如实选择，线上小游戏靠荣誉制。" : "Answer honestly, online mini-games run on the honour system."
      };
      out.push({
        title: zh ? "完成这次选择" : "Finish this choice",
        why: advice[kind] || (zh ? "按提示选好后点确认。" : "Follow the prompt and confirm.")
      });
      return out;
    }
    if (view.phase === "reaction") {
      const entry = view.pending?.entry;
      const hurtsMe = !!entry && entry.victims.includes(view.you);
      const flippable = view.playable.flip_trap || [];
      const counters = view.playable.counter || [];
      if (flippable.length) {
        const key = own?.traps.find((trap) => trap.index === flippable[0])?.key;
        out.push({
          title: zh ? `翻开陷阱 ${short(key)}` : `Flip your trap ${short(key)}`,
          why: zh ? "这张陷阱现在正好触发，翻开不用付出手牌。" : "This trap has just triggered, so flipping it costs you no cards from hand."
        });
      }
      if (counters.length) {
        const key = counters[0];
        if (hurtsMe) {
          out.push({
            title: zh ? `用 ${short(key)} 回应` : `Answer with ${short(key)}`,
            why: zh ? "这张牌正在针对你，回应能保住手牌张数。" : "This card targets you, so answering protects your hand size."
          });
        } else {
          out.push({
            title: zh ? "可以放过，把反击牌留给更危险的时候" : "You can pass and save the Counter for a real threat",
            why: zh ? "这张牌没有直接伤害你，反击牌（🟢）留到别人快赢或轮到你被偷时再用更划算。" : "This card does not hurt you directly, and a Counter (🟢) is worth more when someone is about to win or when you are being stolen from."
          });
        }
      } else if (!flippable.length) {
        out.push({
          title: zh ? "点 Pass 放过" : "Press Pass",
          why: zh ? "你现在没有可出的反击牌或可翻的陷阱，放过不会损失任何东西。" : "You have no playable Counter and no flippable Trap, so passing costs nothing."
        });
      }
      return out;
    }
    if (view.phase === "playing" && view.current_turn === view.you) {
      if (leader?.declared) {
        out.push({
          title: zh ? `优先拆掉 ${leader.name} 的手牌` : `Break ${leader.name}'s hand first`,
          why: zh ? "对方已经喊过口号，只要撑到下个回合开始就赢。用偷牌或弃牌让他凑不齐目标张数。" : "They already shouted and win if their count survives, so steal from them or force a discard."
        });
      }
      if ((view.playable.place_trap || []).length && !view.turn_state.trap_placed) {
        out.push({
          title: zh ? `先盖陷阱 ${short(view.playable.place_trap[0])}` : `Place your trap ${short(view.playable.place_trap[0])} first`,
          why: zh ? "盖陷阱不花手牌也不结束回合，盖完照样可以抽牌或出牌。" : "Placing a trap costs no cards and does not end your turn, so you still draw or play afterwards."
        });
      }
      const playable = (view.playable.play || []).map((key) => {
        const delta = estimateDelta(key);
        return { key, delta, gap: Math.abs(size - 1 + delta - goal) };
      }).sort((a, b) => a.gap - b.gap);
      const drawGap = Math.abs(size + 1 - goal);
      const best = playable[0];
      if (best && best.gap < drawGap) {
        const direction = best.delta > 0 ? (zh ? "增加" : "gain") : (zh ? "减少" : "drop");
        out.push({
          title: zh ? `打出 ${short(best.key)}` : `Play ${short(best.key)}`,
          why: zh ? `这张牌会让手牌${direction}，离 ${goal} 张更近，比直接抽牌更好。` : `It makes your hand ${direction} cards and lands closer to ${goal} than drawing would.`
        });
      } else if (legal.includes("draw")) {
        if (size + 1 === goal) {
          out.push({
            title: zh ? "抽 1 张牌" : "Draw 1 card",
            why: zh ? `抽完正好 ${goal} 张，然后立刻喊口号。` : `That brings you to exactly ${goal} cards, so shout right after.`
          });
        } else if (size > goal) {
          out.push({
            title: zh ? "出一张能弃牌或交牌的行动牌" : "Play an Action that discards or gives cards",
            why: zh ? `你比目标多了 ${size - goal} 张，直接抽牌只会更远。` : `You are ${size - goal} cards over the target, and drawing moves you further away.`
          });
        } else {
          out.push({
            title: zh ? "抽 1 张牌" : "Draw 1 card",
            why: zh ? `你现在 ${size} 张，离 ${goal} 张还差 ${goal - size} 张。` : `You hold ${size} cards and need ${goal - size} more to reach ${goal}.`
          });
        }
      }
      if (size >= goal - 1 && (view.playable.counter || []).length === 0) {
        out.push({
          title: zh ? "留意别人的反击牌和陷阱" : "Watch for Counters and Traps from others",
          why: zh ? "你离目标只差一张，别人会来偷牌或逼你弃牌，喊口号前先确认自己护得住。" : "You are one card from the target, so others will steal or force discards. Make sure you can defend before shouting."
        });
      }
      return out;
    }
    if (view.phase === "playing") {
      if (leader?.declared) {
        out.push({
          title: zh ? `准备应对 ${leader.name}` : `Get ready to stop ${leader.name}`,
          why: zh ? "对方已经喊过口号。轮到你时用偷牌或弃牌拆掉他的手牌，有合适的陷阱也可以翻。" : "They already shouted. Steal from them or force a discard on your turn, and flip a trap if one fits."
        });
      }
      out.push({
        title: zh ? "留好反击牌和陷阱" : "Hold on to your Counters and Traps",
        why: zh ? `现在轮到 ${nameOf(view.current_turn)}。反击牌（🟢）只能在响应窗口用，陷阱牌（🔴）在自己回合盖下。` : `It is ${nameOf(view.current_turn)}'s turn. Counters (🟢) only work inside a reaction window and Traps (🔴) are placed on your own turn.`
      });
      if (size === goal && legal.includes("shout")) {
        out.push({
          title: zh ? "喊出口号" : "Shout",
          why: zh ? "张数正好，喊了才有机会获胜。" : "Your count is exact, and you must shout to be able to win."
        });
      }
    }
    return out;
  }

  function buildHint(hintLang) {
    if (!view) return hintLang === "zh" ? "<p>游戏开始后这里会给出当前建议。</p>" : "<p>Advice appears here once the game starts.</p>";
    const items = hintAdvice(hintLang);
    if (!items.length) return hintLang === "zh" ? "<p>现在没有特别建议，先看牌桌。</p>" : "<p>No specific advice right now, just watch the table.</p>";
    return '<ol class="mt-hint-list">' + items.map((item) =>
      `<li><strong>${esc(item.title)}</strong><span>${esc(item.why)}</span></li>`).join("") + "</ol>";
  }

  function initWidgets() {
    if (mtHelp || typeof window.obgCreateHelp !== "function") return;
    mtHelp = window.obgCreateHelp(MT_HELP);
    if (typeof window.obgCreateExplain === "function") {
      mtExplain = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-mt-explain",
        explanations: MT_EXPLAIN,
        button: explainButton,
        root: () => panel,
        bypass: ["#muffinTimeHintBtn", "#muffinTimeHelpBtn", "#muffinTimeExplainBtn", "#mtDialogClose"]
      });
    }
    if (typeof window.obgCreateHint === "function") {
      mtHint = window.obgCreateHint({
        gameId: GAME_ID,
        button: hintButton,
        className: "mt-hint-dialog",
        title: { zh: "提示 · Muffin Time", en: "Hint · Muffin Time" },
        onOpen: () => { mtExplain?.exit(); mtHelp?.close(); hideTip(); },
        render: (hintLang) => buildHint(hintLang)
      });
    }
    helpButton?.addEventListener("click", () => { mtExplain?.exit(); mtHint?.close(); mtHelp.open(); });
    explainButton?.addEventListener("click", () => mtExplain?.toggle());
    hintButton?.addEventListener("click", () => {
      if (!mtHint) return;
      if (mtHint.isOpen()) mtHint.close(); else mtHint.open();
    });
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */

  function logText(row) {
    const who = nameOf(row.player_id);
    const bot = view.players.find((player) => player.player_id === row.player_id)?.is_bot ? "🤖 " : "";
    const actor = `${bot}${who}`;
    const card = (key) => cardLabel(key);
    switch (row.type) {
      case "start": return `Game started · target ${row.target} cards`;
      case "turn": return `${actor}'s turn.`;
      case "draw": return `${actor} drew a card.`;
      case "gain": return `${actor} took ${row.count} card${row.count === 1 ? "" : "s"}.`;
      case "lose": return `${actor} discarded ${row.count} card${row.count === 1 ? "" : "s"}.`;
      case "steal": return `${actor} stole ${row.count} card${row.count === 1 ? "" : "s"} from ${nameOf(row.target_id)}.`;
      case "play": return `${actor} played ${card(row.card)}${row.target_id ? " → " + nameOf(row.target_id) : ""}.`;
      case "flip_trap": return `${actor} flipped ${card(row.card)}${row.target_id ? " → " + nameOf(row.target_id) : ""}.`;
      case "counter": return `${actor} answered with ${card(row.card)}.`;
      case "counter_cancel": return `${actor}'s ${card(row.card)} cancelled ${card(row.against)}.`;
      case "counter_mod": return `${actor}'s ${card(row.card)} changed who receives the effect.`;
      case "counter_ignored": return `${actor}'s ${card(row.card)} was ignored by SUPER GUY.`;
      case "counter_fizzle": return `${actor}'s ${card(row.card)} had nothing left to cancel.`;
      case "cancelled": return `${actor}'s ${card(row.card)} was cancelled.`;
      case "resolved": return `${actor}'s ${card(row.card)} resolved.`;
      case "from_discard": return `${actor} took ${row.count} card${row.count === 1 ? "" : "s"} from the discard pile.`;
      case "give": return `${actor} gave ${row.count} card${row.count === 1 ? "" : "s"} to ${nameOf(row.target_id)}.`;
      case "swap": return `${actor} swapped hands with ${nameOf(row.target_id)}.`;
      case "rotate_hands": return "Every hand moved to the next player.";
      case "redistribute": return "All hands were collected and dealt out again.";
      case "skip_next": return `${nameOf(row.target_id)} will skip a turn.`;
      case "skip": return `${actor} skipped their turn.`;
      case "no_action": return `${actor} had nothing to do and passed.`;
      case "reverse": return "Play direction reversed.";
      case "extra_actions": return `${actor} may play ${row.count} more Action cards this turn.`;
      case "target_number": return `Winning hand size is now ${row.number}.`;
      case "no_win": return `${actor} blocked every win until their next turn.`;
      case "no_counters": return `${actor} blocked Counter cards until their next turn.`;
      case "end_condition": return `${actor} set a new end condition.`;
      case "end_condition_tie": return "The end condition ended in a tie, so nobody wins from it.";
      case "reset": return `${actor} restarted the game.`;
      case "traps_discarded": return "Every placed trap was discarded.";
      case "traps_returned": return `${nameOf(row.target_id)} took their traps back into hand.`;
      case "trap_taken": return `${actor} took a trap from ${nameOf(row.target_id)}.`;
      case "minigame": return `${actor} · ${card(row.card)}${row.target_id ? " with " + nameOf(row.target_id) : ""} · ${row.result}.`;
      case "round_end": return `Round ${row.round} complete.`;
      case "win": return `🏆 ${actor} wins (${row.reason}).`;
      case "win_blocked": return `${actor}'s win was blocked.`;
      case "declared_lost": return `${actor} no longer holds the winning number.`;
      case "card_sick": return `${actor} was trimmed down to the winning number.`;
      case "shout": return `${actor} shouted "It's Muffin Time!"`;
      case "reshuffle": return "The discard pile was shuffled into the draw pile.";
      case "nothing": return `${actor} · POINTLESS · nothing happened.`;
      default: return `${actor}`;
    }
  }

  function renderStatus() {
    const mine = view.current_turn === view.you;
    let status = "Waiting for the table.";
    if (view.game_over || view.phase === "game_over") status = "Game complete";
    else if (view.phase === "final_review") status = "Final results · everyone must confirm";
    else if (view.phase === "round_review") status = `Round ${view.round_summary?.round ?? view.round} complete · waiting for everyone`;
    else if (view.phase === "reaction") status = "Reaction window · pass or answer";
    else if (view.phase === "choice") status = view.choice?.your_turn ? "Your choice" : `Waiting for ${nameOf(choicePlayer())} to choose`;
    else if (view.phase === "playing") status = mine ? "Your turn" : `Waiting for ${nameOf(view.current_turn)}`;
    text("Status", status);
    text("Round", `🔁 Round ${view.round}`);
    text("Goal", `🧁 Win at ${view.target_number}`);
    text("Turn", `Turn ${view.turn_number}`);
    show("Shout", view.legal_actions.includes("shout"));
    $("Shout").disabled = !can("shout");
    const bot = botStatus?.running && view.players.find((player) => player.player_id === botStatus.player_id && player.is_bot);
    show("BotStatus", !!bot && socket.connected && !view.game_over);
    if (bot) text("BotStatus", `🤖 ${bot.name} · Thinking…`);
    panel.dataset.phase = view.phase;
    document.body.classList.toggle("mt-needs-action", view.legal_actions.some((kind) => can(kind)));
  }

  function choicePlayer() {
    const choice = view?.choice;
    if (!choice) return null;
    if (choice.kind === "rps") return (choice.players || []).find((id) => id !== view.you) || choice.players?.[0];
    return choice.player_id;
  }

  function renderPlayers() {
    const container = $("Players");
    container.replaceChildren();
    view.players.forEach((player, index) => {
      const tipText = `${player.name} · 🃏 ${player.hand_count}${player.declared ? " · 🧁 Muffin Time!" : ""}${player.is_bot ? " · AI（🤖）" : ""}`;
      const item = annotate(el("article", "mt-player"), "player", tipText);
      item.dataset.playerId = player.player_id;
      item.classList.toggle("is-current", player.player_id === view.current_turn && view.phase === "playing");
      item.classList.toggle("is-declared", !!player.declared);
      const head = el("div", "mt-player-head");
      const mark = el("span", `mt-mark mt-mark-${MARKS[index % MARKS.length][0]}`);
      mark.style.background = MARKS[index % MARKS.length][1];
      head.append(mark, el("strong", "mt-player-name", player.name));
      item.append(head);
      const meta = el("div", "mt-player-meta");
      meta.append(el("span", "mt-badge mt-badge-count", `🃏 ${player.hand_count}`));
      if (player.player_id === view.you) meta.append(el("span", "mt-badge mt-badge-you", "You"));
      else if (player.is_bot) meta.append(el("span", "mt-badge", "🤖 AI"));
      if (player.declared) meta.append(el("span", "mt-badge mt-badge-hot", "🧁 Muffin Time!"));
      if (player.player_id === view.current_turn && view.phase === "playing") meta.append(el("span", "mt-badge", "Turn"));
      if (player.skip_turns > 0) meta.append(el("span", "mt-badge", `⏭️ Skip ${player.skip_turns}`));
      if (readyIds().includes(player.player_id)) meta.append(el("span", "mt-badge", "Ready ✓"));
      item.append(meta);
      const slots = el("div", "mt-trap-slots");
      if (!player.traps.length) slots.append(el("span", "", "No traps"));
      for (const trap of player.traps) {
        if (trap.key) {
          const card = cardOf(trap.key);
          slots.append(el("span", "mt-trap-slot is-mine", card ? `${card.emoji} ${card.name}` : "Trap"));
        } else {
          slots.append(annotate(el("span", "mt-trap-slot"), "trap_slot", "Placed trap（🔴）：盖着的陷阱，看不到牌面。"));
        }
      }
      item.append(slots);
      container.append(item);
    });
  }

  function renderTable() {
    text("DeckCount", String(view.deck_count));
    text("DeckHint", view.legal_actions.includes("draw") ? "Tap to draw" : `${view.deck_count} card${view.deck_count === 1 ? "" : "s"}`);
    $("Deck").disabled = !can("draw");
    $("Deck").classList.toggle("is-ready", can("draw"));
    const topKey = view.discard[view.discard.length - 1];
    const top = topKey && cardOf(topKey);
    text("DiscardIcon", top ? top.emoji : "—");
    text("DiscardName", top ? top.name : "No cards yet");
    text("DiscardCount", `${view.discard.length} card${view.discard.length === 1 ? "" : "s"} · View all`);
    text("RemovedCount", String(view.removed_count));
    const scroll = $("Log").scrollTop;
    $("Log").replaceChildren(...[...view.history].reverse().slice(0, 60).map((row) => el("li", "", logText(row))));
    if (!view.history.length) $("Log").append(el("li", "", "No moves yet."));
    $("Log").scrollTop = scroll;
  }

  function renderReaction() {
    const pending = view.pending;
    const active = view.phase === "reaction" && !!pending;
    show("Reaction", active);
    if (!active) return;
    const entry = pending.entry;
    text("ReactionTitle", `REACTION · ${nameOf(entry.actor)}`);
    text("ReactionState", `${pending.passed.length}/${view.players.length} agreed`);
    $("Stack").replaceChildren(...pending.stack.map((item, index) => {
      const row = el("li", index === pending.index ? "is-top" : "", `${nameOf(item.actor)} · ${cardLabel(item.key)}${item.target_id ? " → " + nameOf(item.target_id) : ""}${item.cancelled ? " · cancelled" : ""}`);
      if (item.cancelled) row.classList.add("is-cancelled");
      return row;
    }));
    const answers = (view.playable.counter || []).length + (view.playable.flip_trap || []).length;
    text("Waiting", pending.waiting.length
      ? `Waiting for: ${pending.waiting.map(nameOf).join(", ")}${answers ? " · You can answer with a card from your hand or flip a trap." : ""}`
      : "Resolving…");
    $("Pass").disabled = !can("pass");
    $("AutoPass").checked = autoPass;
  }

  function maybeAutoPass() {
    clearTimeout(autoTimer);
    if (!autoPass || !view || view.phase !== "reaction" || !view.pending) return;
    if (!can("pass")) return;
    if ((view.playable.counter || []).length || (view.playable.flip_trap || []).length) return;
    const key = `${view.game_token}:${view.window_id}:${view.pending.index}`;
    if (key === lastAutoPass) return;
    lastAutoPass = key;
    autoTimer = setTimeout(() => {
      if (view?.phase === "reaction" && `${view.game_token}:${view.window_id}:${view.pending?.index}` === key) send("pass");
    }, 700);
  }

  function buildOptions(box, stateKey, card, mode) {
    const needs = card.needs || {};
    const opts = optionState(stateKey);
    const others = view.players.filter((player) => player.player_id !== view.you);
    if (needs.mode) {
      const field = el("label", "mt-field");
      field.append(el("span", "", "Effect"));
      const select = document.createElement("select");
      for (const value of needs.mode) {
        select.append(new Option(value === "target" ? "Take from a player" : "Draw from the deck", value));
      }
      if (!needs.mode.includes(opts.mode)) opts.mode = needs.mode[0];
      select.value = opts.mode;
      select.addEventListener("change", () => { opts.mode = select.value; render(); });
      field.append(select);
      box.append(field);
    }
    const needTarget = (needs.target && !needs.targets)
      || (needs.target_when && opts.mode === needs.target_when.mode);
    if (needTarget) {
      const list = needs.target === "any" ? view.players : others;
      const field = el("label", "mt-field");
      field.append(el("span", "", "Target"));
      const select = document.createElement("select");
      for (const player of list) {
        select.append(new Option(`${player.name} · 🃏 ${player.hand_count}${player.declared ? " · 🧁" : ""}`, player.player_id));
      }
      if (!list.some((player) => player.player_id === opts.target_id)) {
        opts.target_id = (leaderOf(list.filter((player) => player.player_id !== view.you)) || list[0])?.player_id;
      }
      if (opts.target_id) select.value = opts.target_id;
      select.addEventListener("change", () => { opts.target_id = select.value; });
      field.append(select);
      box.append(field);
    }
    if (needs.targets) {
      const field = el("div", "mt-field");
      field.append(el("span", "", `Targets (${needs.targets.min}–${needs.targets.max})`));
      const chips = el("div", "mt-targets");
      if (!Array.isArray(opts.target_ids)) opts.target_ids = [];
      opts.target_ids = opts.target_ids.filter((id) => others.some((player) => player.player_id === id));
      for (const player of others) {
        const on = opts.target_ids.includes(player.player_id);
        const chip = el("button", on ? "is-on" : "", `${player.name} · 🃏 ${player.hand_count}`);
        chip.type = "button";
        chip.addEventListener("click", () => {
          if (opts.target_ids.includes(player.player_id)) {
            opts.target_ids = opts.target_ids.filter((id) => id !== player.player_id);
          } else if (opts.target_ids.length < needs.targets.max) {
            opts.target_ids = [...opts.target_ids, player.player_id];
          }
          render();
        });
        chips.append(chip);
      }
      field.append(chips);
      box.append(field);
    }
    if (needs.number) {
      const field = el("label", "mt-field");
      field.append(el("span", "", "Number"));
      const select = document.createElement("select");
      for (let value = needs.number.min; value <= needs.number.max; value += 1) {
        select.append(new Option(String(value), String(value)));
      }
      if (typeof opts.number !== "number" || opts.number < needs.number.min || opts.number > needs.number.max) {
        opts.number = Math.min(needs.number.max, Math.max(needs.number.min, view.target_number));
      }
      select.value = String(opts.number);
      select.addEventListener("change", () => { opts.number = Number(select.value); });
      field.append(select);
      box.append(field);
    }
    if (mode === "place_trap" && me() && me().traps.length >= 3) {
      const field = el("label", "mt-field");
      field.append(el("span", "", "Replace"));
      const select = document.createElement("select");
      me().traps.forEach((trap, index) => {
        const card = cardOf(trap.key);
        select.append(new Option(card ? `${card.emoji} ${card.name}` : `Trap ${index + 1}`, String(index)));
      });
      if (typeof opts.replace_index !== "number" || opts.replace_index >= me().traps.length) opts.replace_index = 0;
      select.value = String(opts.replace_index);
      select.addEventListener("change", () => { opts.replace_index = Number(select.value); });
      field.append(select);
      box.append(field);
    }
  }

  function useFields(stateKey, card, mode) {
    const needs = card.needs || {};
    const opts = optionState(stateKey);
    const fields = {};
    if (needs.mode) fields.mode = opts.mode;
    const needTarget = (needs.target && !needs.targets)
      || (needs.target_when && opts.mode === needs.target_when.mode);
    if (needTarget) {
      if (!opts.target_id) return null;
      fields.target_id = opts.target_id;
    }
    if (needs.targets) {
      if (!Array.isArray(opts.target_ids) || opts.target_ids.length < needs.targets.min) return null;
      fields.target_ids = [...opts.target_ids];
    }
    if (needs.number) {
      if (typeof opts.number !== "number") return null;
      fields.number = opts.number;
    }
    if (mode === "place_trap" && me() && me().traps.length >= 3) {
      fields.replace_index = optionState(stateKey).replace_index ?? 0;
    }
    return fields;
  }

  function sendUse(key) {
    const card = cardOf(key);
    const mode = useMode(key);
    if (!card || !mode) return;
    const fields = useFields(key, card, mode);
    if (!fields) return;
    send(mode, { card_id: key, ...fields });
  }

  function sendFlip(index) {
    const trap = me()?.traps.find((item) => item.index === index);
    const card = trap && cardOf(trap.key);
    if (!card) return;
    const fields = useFields("trap:" + index, card, null);
    if (!fields) return;
    send("flip_trap", { trap_index: index, ...fields });
  }

  function whyNotUsable(card) {
    if (card.kind === "counter") return "Counter cards (🟢) are answered inside a reaction window when their trigger matches.";
    if (card.kind === "trap") return "Traps (🔴) are placed face down on your own turn, then flipped when their trigger happens.";
    if (view.phase === "playing" && view.current_turn !== view.you) return "Action cards (🔵) are played on your own turn.";
    if (view.phase === "playing" && view.turn_state.action_taken) return "You already drew or played a card this turn.";
    return "This card cannot be used right now.";
  }

  function buildFocusCard(key, card) {
    const node = el("div", `mt-card is-selected mt-kind-${card.kind}`);
    node.dataset.cardKey = key;
    node.append(el("span", "mt-card-kind", KIND[card.kind].emoji));
    const flag = flagOf(card);
    if (flag) node.append(el("span", "mt-card-flag", flag));
    const focus = el("div", "mt-focus");
    const head = el("div", "mt-focus-head");
    head.append(el("span", "mt-card-emoji", card.emoji), el("strong", "mt-focus-title", `${card.name} · ${card.name_zh}`));
    const tags = el("div", "mt-focus-tags");
    tags.append(el("span", "mt-focus-tag", kindText(card.kind)));
    for (const item of flagsOf(card).slice(1)) tags.append(el("span", "mt-focus-tag", item));
    head.append(tags);
    focus.append(head, el("p", "mt-focus-text", cardText(key)));
    const mode = useMode(key);
    const optsBox = el("div", "mt-focus-options");
    if (mode) buildOptions(optsBox, key, card, mode);
    if (optsBox.childElementCount) focus.append(optsBox);
    const actions = el("div", "mt-focus-actions");
    if (mode) {
      const labels = { counter: "Play Counter（🟢）", play: "Play（🔵）", place_trap: "Place Trap（🔴）" };
      const explainKeys = { counter: "use_counter", play: "use_play", place_trap: "use_place_trap" };
      const go = annotate(el("button", "mt-primary", labels[mode]), explainKeys[mode]);
      go.type = "button";
      go.addEventListener("click", () => sendUse(key));
      actions.append(go);
    } else {
      actions.append(el("span", "mt-focus-note", whyNotUsable(card)));
    }
    const cancel = el("button", "", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", () => { selected = null; render(); });
    actions.append(cancel);
    focus.append(actions);
    node.append(focus);
    return node;
  }

  function buildTrapFocus(index, card) {
    const focus = el("div", "mt-focus");
    focus.append(el("p", "mt-focus-text", `${card.emoji} ${card.name} · ${card.name_zh} — ${card.text[lang()] || card.text.en}`));
    const optsBox = el("div", "mt-focus-options");
    buildOptions(optsBox, "trap:" + index, card, null);
    if (optsBox.childElementCount) focus.append(optsBox);
    const actions = el("div", "mt-focus-actions");
    const go = annotate(el("button", "mt-primary", "Flip Trap（🔴）"), "use_flip");
    go.type = "button";
    go.addEventListener("click", () => sendFlip(index));
    const cancel = el("button", "", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", () => { selectedTrap = null; render(); });
    actions.append(go, cancel);
    focus.append(actions);
    return focus;
  }

  function renderTraps() {
    const container = $("Traps");
    container.replaceChildren();
    const own = me();
    if (!own) return;
    if (!own.traps.length) {
      container.append(el("span", "mt-trap-empty", "No traps placed. You may place 1 Trap (🔴) at the start of your turn."));
      return;
    }
    const flippable = view.playable.flip_trap || [];
    for (const trap of own.traps) {
      const card = cardOf(trap.key);
      const ready = flippable.includes(trap.index);
      const button = el("button", `mt-trap-btn${ready ? " is-ready" : ""}${selectedTrap === trap.index ? " is-selected" : ""}`,
        card ? `${card.emoji} ${card.name}` : "Trap");
      button.type = "button";
      button.dataset.trapIndex = String(trap.index);
      annotate(button, "traps", card ? `${cardLabel(trap.key)}：${cardText(trap.key)}` : "Placed trap（🔴）");
      button.disabled = !ready;
      button.addEventListener("click", () => { selectedTrap = selectedTrap === trap.index ? null : trap.index; selected = null; render(); });
      container.append(button);
    }
    const chosen = own.traps.find((trap) => trap.index === selectedTrap);
    if (chosen && cardOf(chosen.key)) container.append(buildTrapFocus(chosen.index, cardOf(chosen.key)));
  }

  function renderHand() {
    const container = $("Hand");
    const scrollTop = container.scrollTop;
    const focusedKey = document.activeElement?.dataset?.cardKey;
    container.replaceChildren();
    const own = me();
    text("HandTitle", own ? `YOUR HAND · ${view.hand.length}` : "SPECTATING");
    if (!view.hand.length) {
      container.append(el("div", "mt-empty", own ? "Your hand is empty." : "Private hands are hidden."));
      return;
    }
    const choiceMode = isHandChoice();
    for (const key of view.hand) {
      const card = cardOf(key);
      if (!card) continue;
      if (selected === key && !choiceMode) {
        container.append(buildFocusCard(key, card));
        continue;
      }
      const picked = choiceMode && choicePicks.includes(key);
      const button = el("button", `mt-card mt-kind-${card.kind}${picked ? " is-picked" : ""}${!choiceMode && useMode(key) ? " is-playable" : ""}`);
      button.type = "button";
      button.dataset.cardKey = key;
      button.setAttribute("aria-label", cardLabel(key));
      button.setAttribute("aria-pressed", String(picked));
      annotate(button, "card:" + key, `${cardLabel(key)}：${cardText(key)}`);
      const flag = flagOf(card);
      button.append(el("span", "mt-card-kind", KIND[card.kind].emoji));
      if (flag) button.append(el("span", "mt-card-flag", flag));
      button.append(el("span", "mt-card-emoji", card.emoji), el("strong", "mt-card-name", card.name),
        el("span", "mt-card-zh", card.name_zh), el("span", "mt-card-text", cardText(key)));
      button.addEventListener("click", () => selectCard(key));
      container.append(button);
    }
    if (focusedKey) {
      [...container.children].find((node) => node.dataset.cardKey === focusedKey)?.focus({ preventScroll: true });
    }
    container.scrollTop = scrollTop;
  }

  function selectCard(key) {
    if (isHandChoice()) {
      const limit = choiceLimit();
      if (choicePicks.includes(key)) choicePicks = choicePicks.filter((item) => item !== key);
      else if (limit.max === 1) choicePicks = [key];
      else if (choicePicks.length < limit.max) choicePicks = [...choicePicks, key];
      render();
      return;
    }
    selected = selected === key ? null : key;
    selectedTrap = null;
    render();
  }

  function renderChoice() {
    const choice = view.choice;
    const active = view.phase === "choice" && !!choice;
    show("Choice", active);
    if (!active) return;
    if (choiceSeen !== choice.id) {
      choiceSeen = choice.id;
      choicePicks = [];
      selected = null;
    }
    const container = $("Choice");
    container.replaceChildren(el("p", "mt-choice-prompt", choice.prompt?.[lang()] || choice.prompt?.en || "Make a choice."));
    const actions = el("div", "mt-choice-actions");
    if (!choice.your_turn) {
      container.append(el("p", "mt-choice-note", `${nameOf(choicePlayer())} is choosing.`));
      return;
    }
    if (choice.kind === "rps" || choice.kind === "option") {
      const labels = choice.kind === "rps"
        ? { rock: "✊ Rock", paper: "✋ Paper", scissors: "✌️ Scissors" }
        : { success: "✅ Success", fail: "❌ Fail" };
      const submitted = (choice.submitted || []).includes(view.you);
      for (const value of choice.options || []) {
        const button = el("button", "", labels[value] || value);
        button.type = "button";
        button.disabled = submitted || busy;
        button.addEventListener("click", () => send("choose", { choice_id: choice.id, option: value }));
        actions.append(button);
      }
      if (submitted) actions.append(el("span", "mt-choice-note", "Waiting for the other player."));
      container.append(actions);
      return;
    }
    const limit = choiceLimit();
    if (!HAND_CHOICE_KINDS.has(choice.kind)) {
      const cards = el("div", "mt-choice-cards");
      for (const key of choice.cards || []) {
        const card = cardOf(key);
        if (!card) continue;
        const picked = choicePicks.includes(key);
        const tile = el("button", `mt-card mt-kind-${card.kind}${picked ? " is-picked" : ""}`);
        tile.type = "button";
        annotate(tile, "choice_card", `${cardLabel(key)}：${cardText(key)}`);
        tile.append(el("span", "mt-card-kind", KIND[card.kind].emoji), el("span", "mt-card-emoji", card.emoji),
          el("strong", "mt-card-name", card.name), el("span", "mt-card-zh", card.name_zh),
          el("span", "mt-card-text", cardText(key)));
        tile.addEventListener("click", () => {
          choicePicks = picked ? [] : [key];
          render();
        });
        cards.append(tile);
      }
      container.append(cards);
    } else {
      container.append(el("p", "mt-choice-note", "Pick the cards in your hand below, then confirm here."));
    }
    const confirm = el("button", "mt-primary", `Confirm (${choicePicks.length}/${limit.max})`);
    confirm.type = "button";
    confirm.disabled = busy || choicePicks.length < limit.min || choicePicks.length > limit.max;
    confirm.addEventListener("click", () => send("choose", { choice_id: choice.id, card_ids: [...choicePicks] }));
    actions.append(confirm, el("span", "mt-choice-note", `Pick ${limit.min === limit.max ? limit.min : limit.min + "–" + limit.max} card${limit.max === 1 ? "" : "s"}.`));
    container.append(actions);
  }

  function renderReview() {
    const active = view.phase === "round_review";
    show("Review", active);
    if (!active) return;
    const summary = view.round_summary || {};
    const container = $("Review");
    container.replaceChildren();
    container.append(el("p", "mt-review-title", `Round ${summary.round ?? view.round} complete`));
    container.append(el("p", "mt-review-sub", `Next up: ${nameOf(summary.next_player)} · ${readyIds().length}/${view.players.length} ready`));
    const table = el("table", "mt-standings mt-review-table");
    const head = el("thead");
    const headRow = el("tr");
    for (const label of ["Player", "Cards（🃏）", "Traps（🔴）", "Shout（🧁）"]) headRow.append(el("th", "", label));
    head.append(headRow);
    table.append(head);
    const body = el("tbody");
    for (const row of summary.standings || []) {
      const tr = el("tr", row.player_id === view.you ? "is-me" : "");
      const cells = [
        [null, nameOf(row.player_id)],
        ["Cards（🃏）", String(row.hand_count)],
        ["Traps（🔴）", String(row.traps)],
        ["Shout（🧁）", row.declared ? "🧁 Yes" : "—"],
      ];
      for (const [label, value] of cells) {
        const cell = el("td", "", value);
        if (label) cell.dataset.label = label;
        tr.append(cell);
      }
      body.append(tr);
    }
    table.append(body);
    container.append(table);
    const events = el("ol", "mt-review-events");
    for (const row of (summary.events || []).slice(-12).reverse()) events.append(el("li", "", logText(row)));
    if (!events.childElementCount) events.append(el("li", "", "A quiet round."));
    container.append(events);
    const actions = el("div", "mt-choice-actions");
    const ready = readyIds().includes(view.you);
    const next = annotate(el("button", "mt-primary", ready ? "Ready ✓" : "Next Round"), "review");
    next.type = "button";
    next.disabled = !can("next_round");
    next.addEventListener("click", () => send("next_round"));
    actions.append(next, el("span", "mt-choice-note", ready ? "Waiting for everyone else." : "Everyone must confirm before the next round."));
    container.append(actions);
  }

  function reasonText(reason) {
    const goal = view.target_number;
    const map = {
      muffin_time: `Started the turn with exactly ${goal} cards after shouting`,
      "end_condition:most": "ONE YEAR TO LIVE · the most cards wins",
      "end_condition:fewest": "THE END · the fewest cards wins",
      draw_a_bear: "DRAW A BEAR revealed DESMOND",
      round_limit: "Round limit reached · the biggest hand wins",
      no_actions: "Nobody could take a turn · the biggest hand wins",
    };
    return map[reason] || reason || "";
  }

  function renderFinal() {
    const active = view.phase === "final_review" || view.phase === "game_over" || !!view.game_over;
    show("Final", active);
    if (!active) return;
    const summary = view.final_summary || {};
    const container = $("Final");
    container.replaceChildren();
    const winners = (view.winner_ids || []).map(nameOf).join(" & ");
    container.append(el("p", "mt-final-title", `🏆 ${winners || "Game over"}`));
    container.append(el("p", "mt-review-sub", `${reasonText(view.win_reason)} · Round ${summary.round ?? view.round} · Turn ${summary.turn_number ?? view.turn_number} · Target ${summary.target_number ?? view.target_number}`));
    const table = el("table", "mt-standings mt-final-table");
    const head = el("thead");
    const headRow = el("tr");
    for (const label of ["Player", "Hand", "Traps（🔴）", "Stats"]) headRow.append(el("th", "", label));
    head.append(headRow);
    table.append(head);
    const body = el("tbody");
    for (const row of summary.players || []) {
      const tr = el("tr", row.player_id === view.you ? "is-me" : "");
      const chips = el("div", "mt-card-chips");
      for (const key of row.hand || []) {
        const card = cardOf(key);
        chips.append(el("span", `mt-card-chip mt-kind-${card?.kind || "action"}`, card ? `${card.emoji} ${card.name}` : key));
      }
      if (!chips.childElementCount) chips.append(el("span", "", "—"));
      const handCell = el("td", "mt-cell-hand");
      handCell.dataset.label = "Hand";
      handCell.append(chips);
      const stats = row.stats || {};
      const trapCell = el("td", "mt-cell-traps", String((row.traps || []).length));
      trapCell.dataset.label = "Traps（🔴）";
      const statsCell = el("td", "mt-cell-stats", `🃏 ${row.hand_count} · drawn ${stats.drawn ?? 0} · played ${stats.played ?? 0} · counters ${stats.counters ?? 0} · lost ${stats.lost ?? 0} · targeted ${stats.times_targeted ?? 0}`);
      statsCell.dataset.label = "Stats";
      tr.append(el("td", "mt-cell-player", nameOf(row.player_id)), handCell, trapCell, statsCell);
      body.append(tr);
    }
    table.append(body);
    container.append(table);
    const actions = el("div", "mt-choice-actions");
    if (view.game_over || view.phase === "game_over") {
      actions.append(el("span", "mt-choice-note", "Everyone confirmed. Start a new game from Room Control."));
    } else {
      const ready = readyIds().includes(view.you);
      const confirm = annotate(el("button", "mt-primary", ready ? "Confirmed ✓" : "Confirm End"), "final");
      confirm.type = "button";
      confirm.disabled = !can("confirm_end");
      confirm.addEventListener("click", () => send("confirm_end"));
      actions.append(confirm, el("span", "mt-choice-note", `${readyIds().length}/${view.players.length} confirmed · everyone must confirm before Play Again.`));
    }
    container.append(actions);
  }

  function renderDecision() {
    const titles = {
      playing: "YOUR MOVE",
      reaction: "ANSWER THE TABLE",
      choice: "MAKE A CHOICE",
      round_review: "ROUND REVIEW",
      final_review: "FINAL RESULTS",
      game_over: "FINAL RESULTS",
    };
    text("DecisionTitle", titles[view.phase] || "YOUR MOVE");
    text("Phase", view.phase.replace("_", " "));
    let prompt = "Waiting for the table.";
    if (view.game_over || view.phase === "game_over") prompt = "The game is complete. Start a new game from Room Control.";
    else if (view.phase === "final_review") prompt = readyIds().includes(view.you) ? "You confirmed. Waiting for everyone else." : "Read the final results, then press Confirm End.";
    else if (view.phase === "round_review") prompt = "The table is paused. Press Next Round when you have read the round summary.";
    else if (view.phase === "choice") prompt = view.choice?.your_turn ? (view.choice.prompt?.[lang()] || "Make your choice.") : `${nameOf(choicePlayer())} is choosing.`;
    else if (view.phase === "reaction") {
      const answers = (view.playable.counter || []).length + (view.playable.flip_trap || []).length;
      prompt = view.legal_actions.includes("pass")
        ? (answers ? "Answer with a Counter (🟢) or flip a Trap (🔴), or press Pass." : "You have no answer for this card. Press Pass.")
        : "You answered. Waiting for the rest of the table.";
    } else if (view.phase === "playing") {
      prompt = view.current_turn === view.you
        ? (view.turn_state.trap_placed ? "Trap placed. Now draw 1 card or play 1 Action card (🔵)." : "You may place 1 Trap (🔴) first, then draw 1 card or play 1 Action card (🔵).")
        : `${nameOf(view.current_turn)} is taking their turn.`;
    }
    text("Prompt", prompt);
    renderChoice();
    renderReview();
    renderFinal();
  }

  function render() {
    if (!view) return;
    extendCardExplanations();
    renderStatus();
    renderPlayers();
    renderTable();
    renderReaction();
    renderDecision();
    renderTraps();
    renderHand();
    renderBotHighlight();
    mtHint?.refresh();
    maybeAutoPass();
  }

  function renderBotHighlight() {
    const bot = botStatus?.running && view?.players.find((player) => player.player_id === botStatus.player_id && player.is_bot);
    for (const node of $("Players").children) {
      node.classList.toggle("is-thinking", !!bot && node.dataset.playerId === bot.player_id);
    }
  }

  function clearState() {
    view = null;
    selected = null;
    selectedTrap = null;
    choicePicks = [];
    choiceSeen = null;
    busy = false;
    signature = null;
    botStatus = null;
    lastAutoPass = null;
    clearTimeout(busyTimer);
    clearTimeout(autoTimer);
    mtExplain?.exit();
    mtHint?.close();
    hideTip();
    if (dialog?.open) dialog.close();
    for (const id of ["Players", "Traps", "Hand", "Log", "Stack", "Choice", "Review", "Final", "Waiting"]) $(id)?.replaceChildren();
    for (const id of ["Reaction", "Choice", "Review", "Final", "Shout", "BotStatus"]) show(id, false);
    text("Status", "Waiting to start");
    text("Prompt", "Waiting for the table.");
    text("DeckCount", "—");
    text("DeckHint", "Draw 1 card");
    text("DiscardIcon", "—");
    text("DiscardName", "No cards yet");
    text("DiscardCount", "View all");
    text("RemovedCount", "0");
    text("Round", "Round —");
    text("Goal", "🧁 —");
    text("Turn", "Turn —");
    text("HandTitle", "YOUR HAND");
    delete panel.dataset.phase;
    document.body.classList.remove("mt-needs-action");
  }

  window.renderMuffinTimeGameState = (data) => {
    if (data?.view?.game_id !== GAME_ID || currentGameType !== GAME_ID) return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const next = `${data.room_id}:${data.view.game_token}:${data.view.window_id}:${data.view.you}`;
    if (next !== signature) {
      selected = null;
      selectedTrap = null;
      choicePicks = [];
      hideTip();
    }
    if (next !== signature || view?.revision !== data.view.revision) {
      busy = false;
      clearTimeout(busyTimer);
    }
    signature = next;
    view = data.view;
    botStatus = data.bot_status || null;
    if (selected && !view.hand.includes(selected)) selected = null;
    choicePicks = choicePicks.filter((key) => view.hand.includes(key) || (view.choice?.cards || []).includes(key));
    render();
  };

  window.showMuffinTimeHeaderActions = (visible) => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
  };

  function syncRoom(state) {
    if (state?.game_type !== GAME_ID || state.status === "lobby") clearState();
  }

  function sync() {
    socket.on("room:state", syncRoom);
    socket.on("game:bot_progress", (data) => {
      if (!view || currentGameType !== GAME_ID || data?.game_type !== GAME_ID || data.room_id !== currentRoomState?.room_id) return;
      botStatus = data.bot_status || null;
      renderBotHighlight();
    });
    socket.on("system:error", () => { busy = false; clearTimeout(busyTimer); render(); });
    socket.on("disconnect", () => { busy = false; botStatus = null; clearTimeout(busyTimer); hideTip(); render(); });
    socket.on("connect", () => render());
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderMuffinTimeGameState(lastGameStatePayload);
    }
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */

  $("Shout")?.addEventListener("click", () => send("shout"));
  $("Deck")?.addEventListener("click", () => send("draw"));
  $("Pass")?.addEventListener("click", () => send("pass"));
  $("Discard")?.addEventListener("click", () => {
    const list = el("div", "mt-dialog-list");
    for (const key of [...(view?.discard || [])].reverse()) list.append(el("div", "mt-dialog-row", cardLabel(key)));
    if (!list.childElementCount) list.append(el("p", "", "No discarded cards yet."));
    openDialog("Discard pile · newest first", list);
  });
  $("AutoPass")?.addEventListener("change", (event) => {
    autoPass = !!event.target.checked;
    lastAutoPass = null;
    try {
      localStorage.setItem(AUTOPASS_KEY, autoPass ? "1" : "0");
    } catch (error) {
      /* keep the in-memory setting */
    }
    maybeAutoPass();
  });
  $("DialogClose")?.addEventListener("click", () => dialog.close());
  dialog?.addEventListener("close", () => { if (focusBeforeDialog?.isConnected) focusBeforeDialog.focus({ preventScroll: true }); });
  dialog?.addEventListener("click", (event) => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  });
  document.addEventListener("keydown", (event) => {
    if (panel.classList.contains("hidden")) return;
    if (event.key !== "Escape") return;
    mtExplain?.exit();
    mtHint?.close();
    hideTip();
    if (selected || selectedTrap || choicePicks.length) {
      selected = null;
      selectedTrap = null;
      choicePicks = [];
      render();
    }
  }, true);
  panel.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") tip(event.target.closest("[data-mt-tip]")); });
  panel.addEventListener("pointerout", (event) => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("focusin", (event) => tip(event.target.closest("[data-mt-tip]")));
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("click", (event) => {
    const target = event.target.closest("[data-mt-tip]");
    if (target && !target.closest("button, select, input, label")) tip(target, true);
    else hideTip();
  });
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  // A touch scroll over the hand must not select a card.
  $("Hand")?.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    handGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    suppressHandClickUntil = 0;
  });
  document.addEventListener("pointermove", (event) => {
    if (handGesture?.id === event.pointerId && Math.hypot(event.clientX - handGesture.x, event.clientY - handGesture.y) > 8) handGesture.moved = true;
  }, { passive: true });
  for (const kind of ["pointerup", "pointercancel"]) {
    document.addEventListener(kind, (event) => {
      if (handGesture?.id !== event.pointerId) return;
      if (handGesture.moved || kind === "pointercancel") suppressHandClickUntil = performance.now() + 500;
      handGesture = null;
    }, { passive: true });
  }
  $("Hand")?.addEventListener("scroll", () => { if (handGesture) handGesture.moved = true; }, { passive: true });
  $("Hand")?.addEventListener("click", (event) => {
    if (performance.now() >= suppressHandClickUntil) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressHandClickUntil = 0;
  }, true);

  initWidgets();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
