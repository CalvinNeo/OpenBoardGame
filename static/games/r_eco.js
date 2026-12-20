/* R-Eco (废物利用) table UI.
 *
 * The server sends the full public view plus this viewer's legal actions, so
 * this file never decides rules. The player taps same-material hand cards,
 * confirms in place, and the exact action object is sent back.
 */
(function () {
  "use strict";

  const GAME_ID = "r_eco";
  const PREFIX = "rEco";
  const EXPLAIN_ATTR = "data-r-eco-explain";
  const TIP_ATTR = "data-r-eco-tip";
  const MOVE_TOLERANCE = 10;
  const SEATS = 5;
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  const HELP_SHOTS = {
    board: "/static/games/r_eco_help_board.png?v=1",
    deliver: "/static/games/r_eco_help_deliver.png?v=1",
    end: "/static/games/r_eco_help_end.png?v=1",
  };

  function escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
  }

  function byId(suffix) {
    return document.getElementById(PREFIX + suffix);
  }

  function helpLang() {
    return typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh";
  }

  function say(zh, en) {
    return helpLang() === "en" ? en : zh;
  }

  function fmt(value) {
    return value > 0 ? "+" + value : String(value).replace("-", "−");
  }

  function cardValue(value) {
    return String(value).replace("-", "−");
  }

  const EXPLANATIONS = {
    hint: {
      zh: "提示按钮。打开后结合当前局面，告诉你现在能做什么、先做哪一步以及理由。",
      en: "Hint. It looks at the current position and tells you what you can do, what to do first and why.",
    },
    status: {
      zh: "状态栏。显示现在轮到谁、你这一步要点什么，以及对手正在做什么。",
      en: "Status bar. Shows whose turn it is, what to tap next, and what the other players are doing.",
    },
    factories: {
      zh: "四座回收工厂，每种材料一座。每座工厂都有回收区、倾倒站和一堆奖励牌。",
      en: "The four recycling factories, one per material. Each has a recycle area, a dump site and a stack of reward cards.",
    },
    factory: {
      zh: "一座工厂。出牌时只能把牌送到与牌面材料相同的工厂。边框加粗表示你当前选中的牌会送到这里。",
      en: "One factory. Cards can only be delivered to the factory that matches their material. A thick border means your selected cards go here.",
    },
    rewards: {
      zh: "奖励牌堆。从左到右是从上到下的顺序，最左边亮起的那张是下一次凑满回收区时拿走的牌。",
      en: "Reward stack, top to bottom from left to right. The highlighted card on the left is the one you take the next time this recycle area completes.",
    },
    reward: {
      zh: "一张奖励牌，数字是分值。同一座工厂的奖励牌要凑够 2 张才计分，单张不计分，−2 也算这一组的一张。",
      en: "A reward card. The number is its value. A factory's reward set only scores once you hold at least 2 of its cards. A single card scores nothing, and the −2 card still counts toward the set.",
    },
    recycle: {
      zh: "回收区。出到这里的是同一种材料的牌，圆点表示图标数。凑满 4 个就拿走最上面的奖励牌并清空这里，不足 4 个时牌会留到后面的回合。",
      en: "Recycle area. Same-material cards are delivered here and the dots count their icons. At 4 icons you take the top reward card and this area is cleared. Below 4, the cards stay for later turns.",
    },
    dump: {
      zh: "倾倒站。轮到你往这座工厂出牌时，你要把这里的牌全部收进手里。回合结束时会从牌堆补牌。",
      en: "Dump site. When you deliver to this factory, you collect every card here into your hand. It is refilled from the draw pile at the end of the turn.",
    },
    card: {
      zh: "一张垃圾牌。牌面图标表示材料，右下角的 ×2 表示这张牌有 2 个回收图标，没有角标的是 1 个。",
      en: "A waste card. The icon shows its material. A ×2 badge means 2 recycling icons, and no badge means 1.",
    },
    hand: {
      zh: "你的手牌，手牌上限是 5 张。轮到你的出牌阶段时，点选同一种材料的牌，再在弹出的蒙版上确认。",
      en: "Your hand, with a limit of 5 cards. On your turn, tap cards of one material and confirm on the mask that appears.",
    },
    hand_card: {
      zh: "一张手牌。点击可以选中或取消，出牌阶段只能同时选中同一种材料的牌。",
      en: "A hand card. Tap to select or deselect it. While delivering you can only select cards of one material at a time.",
    },
    confirm: {
      zh: "原地确认。蒙版写明这一步的结果：回收区会到几个图标、是否拿奖励牌、从倾倒站收几张牌、手牌会不会超上限。点确认后才会真正出牌。",
      en: "In-place confirmation. The mask spells out the result: recycle icons after the delivery, whether a reward card is taken, how many cards come back from the dump site, and whether your hand overflows.",
    },
    pass: {
      zh: "轮空。只有手里一张牌都没有时才能跳过这一回合。",
      en: "Pass. You can only skip your turn when your hand is empty.",
    },
    players: {
      zh: "玩家面板。列出每个人的手牌数、各材料奖励牌、非法倾倒数，以及是否还保持清洁。",
      en: "Player panel. Lists each player's hand size, reward cards per material, illegal dumps, and whether they are still clean.",
    },
    player: {
      zh: "一位玩家。左边的彩色形状是座位标记，带 BOT 标签的座位由电脑控制。当前回合的玩家有高亮边框。",
      en: "One player. The coloured shape is the seat marker, and a BOT tag means the seat is played by the computer. The player whose turn it is gets a highlighted border.",
    },
    player_rewards: {
      zh: "这位玩家在各工厂拿到的奖励牌。数字是分值，同一种材料满 2 张才计分。",
      en: "Reward cards this player has taken from each factory. Numbers are values, and a material only scores from 2 cards upward.",
    },
    deck: {
      zh: "牌堆信息。抽牌堆用来补倾倒站，抽空后会把回收弃牌堆洗回来重新用。最下面一行是最近一个回合的摘要。",
      en: "Pile counts. The draw pile refills dump sites, and the recycle discard is shuffled back in when it runs out. The last line summarises the most recent turn.",
    },
    log: {
      zh: "回合记录。按顺序列出每次出牌的图标数、是否拿到奖励、收了几张牌、扔了几张以及补了几张。",
      en: "Turn log. Lists each delivery in order: icons played, reward taken, cards collected, cards dumped and dump site refills.",
    },
    end: {
      zh: "终局计分。逐人列出四种材料奖励牌的明细、非法倾倒扣分和清洁奖励，最后是总分。",
      en: "Final scoring. Shows each player's reward cards per material, illegal dump penalties and clean bonus, then the total.",
    },
    confirm_end: {
      zh: "确认终局结果。每位玩家都要点一次，所有人都确认之后才会出现 Play Again。",
      en: "Confirm the final result. Every player confirms once, and Play Again appears only after everyone has confirmed.",
    },
    play_again: {
      zh: "所有人确认后出现。用原来的座位和设置再开一局。",
      en: "Appears after everyone has confirmed. Starts another game with the same seats and settings.",
    },
  };

  function shotHtml(src, alt, caption) {
    return '<figure class="r-eco-shot"><img src="' + escape(src) + '" alt="' + escape(alt) + '" loading="lazy">'
      + "<figcaption>" + escape(caption) + "</figcaption></figure>";
  }

  function turnHtml(zh) {
    const lead = zh
      ? "每一回合只在一座工厂完成。一个回合按下面五步走完，最后一步由系统自动完成。"
      : "Each turn happens at a single factory. Follow these five steps, the last one is automatic.";
    const steps = zh ? [
      "出牌。选 1 张或多张同一种材料的牌，放进对应工厂的回收区。每张牌有 1 个或 2 个回收图标，带 ×2 角标的是 2 个。",
      "拿奖励。回收区的图标合计达到 4 个时，你拿走这座工厂奖励堆最上面的一张牌，回收区随即清空。不足 4 个时牌留在回收区，这一回合没有奖励。",
      "收垃圾。把这座工厂倾倒站里的牌全部拿回手里。",
      "守住手牌上限。手牌最多 5 张，超出几张就必须盖着扔掉几张，这叫非法倾倒，每张扣 1 分。",
      "补牌。倾倒站从牌堆补牌，张数等于回收区剩下的图标数加 1，回收区被清空时只补 1 张。",
    ] : [
      "Deliver. Pick one or more cards of a single material and put them in that factory's recycle area. Each card shows 1 or 2 recycling icons, and a ×2 badge means 2.",
      "Take the reward. When the recycle area reaches 4 icons, you take the top reward card of that factory and the recycle area is cleared. Below 4, the cards stay and there is no reward.",
      "Collect. Take every card from this factory's dump site into your hand.",
      "Respect the hand limit. You may hold at most 5 cards. Any extra cards must be dumped face down as illegal waste, costing 1 point each.",
      "Refill. The dump site is refilled from the draw pile with the number of icons left in the recycle area plus 1. A cleared recycle area refills 1 card.",
    ];
    const after = zh
      ? "轮到你时先点手牌，可以多选。选中后手牌区会罩上一层半透明蒙版，手牌仍然可以继续点选。蒙版上写清楚这一步的图标数、奖励牌、收回的牌数和手牌会不会超上限，点 Deliver 才真正出牌。点周围的空白处或按 Esc 可以取消。"
      : "On your turn, tap hand cards to select them. The hand area then gets a translucent mask, and the cards stay tappable so you can adjust the selection. The mask spells out the exact outcome: icons, reward card, cards collected and whether your hand overflows. Press Deliver to commit, or tap empty space or press Esc to cancel.";
    return "<p>" + lead + "</p><ol class=\"r-eco-steps\">"
      + steps.map((line) => "<li>" + line + "</li>").join("")
      + "</ol>"
      + shotHtml(HELP_SHOTS.deliver,
        zh ? "手牌区与确认蒙版" : "The hand area with the confirmation mask",
        zh ? "① 选中的手牌　② 确认蒙版：结果预览、Deliver、Cancel" : "① Selected hand cards  ② Confirmation mask with the outcome preview, Deliver and Cancel")
      + "<p>" + after + "</p>";
  }

  function materialsHtml(zh) {
    const intro = zh
      ? "牌库里一共有 88 张垃圾牌，四种材料各 22 张，其中 19 张是 1 个图标，3 张是 2 个图标。每种材料对应一座回收工厂，工厂的颜色和牌面一致。"
      : "The deck has 88 waste cards: 22 per material, 19 with 1 icon and 3 with 2 icons. Each material has its own factory, and the factory colour matches the cards.";
    const rows = [
      [zh ? "金属罐（🥫）" : "Cans (🥫)", zh ? "蓝色" : "Blue"],
      [zh ? "玻璃瓶（🍾）" : "Glass (🍾)", zh ? "绿色" : "Green"],
      [zh ? "塑料（🧴）" : "Plastic (🧴)", zh ? "红色" : "Red"],
      [zh ? "纸类（📄）" : "Paper (📄)", zh ? "黄色" : "Yellow"],
    ];
    const head = zh
      ? "<tr><th>材料</th><th>工厂颜色</th></tr>"
      : "<tr><th>Material</th><th>Factory colour</th></tr>";
    return "<p>" + intro + "</p>"
      + '<table class="r-eco-help-table"><thead>' + head + "</thead><tbody>"
      + rows.map((row) => "<tr><td>" + row[0] + "</td><td>" + row[1] + "</td></tr>").join("")
      + "</tbody></table>"
      + shotHtml(HELP_SHOTS.board,
        zh ? "牌桌全貌" : "The whole table",
        zh ? "① 回收区　② 倾倒站　③ 奖励牌堆（最左亮起的是下一张）" : "① Recycle area  ② Dump site  ③ Reward stack (the highlighted card is next)");
  }

  function scoringHtml(zh) {
    const rules = zh ? [
      "同一座工厂的奖励牌要凑够 2 张才计分。只拿 1 张时这张牌不算分，但 0 分牌和 −2 分牌也计入张数。",
      "非法倾倒每张扣 1 分。",
      "清洁奖励只发给一张非法倾倒都没有的玩家。",
      "总分最高的人赢。同分时非法倾倒少的人赢，仍然同分则共享胜利。",
    ] : [
      "A factory's reward cards only score once you hold at least 2 of them. A single card scores nothing, but the 0 card and the −2 card still count toward that set.",
      "Every illegally dumped card costs 1 point.",
      "The clean collector bonus only goes to players who have not dumped a single card illegally.",
      "The highest total wins. Ties go to the player with fewer illegal dumps, and a remaining tie is a shared win.",
    ];
    const orderHead = zh
      ? "<tr><th>玩家人数</th><th>奖励牌从上到下</th></tr>"
      : "<tr><th>Players</th><th>Reward cards, top to bottom</th></tr>";
    const orderRows = [
      ["2", "0, 1, 2, −2, 4, 5"],
      ["3 – 4", "0, 1, 2, 3, −2, 4, 5"],
      ["5", "0, 1, 2, 3, 3, −2, 4, 5"],
    ];
    const bonusHead = zh
      ? "<tr><th>玩家人数</th><th>清洁奖励</th></tr>"
      : "<tr><th>Players</th><th>Clean collector bonus</th></tr>";
    const bonusRows = zh ? [
      ["2", "清洁的玩家得 4 分"],
      ["3", "每一个有过非法倾倒的玩家，让清洁玩家得 2 分"],
      ["4 – 5", "每一个有过非法倾倒的玩家，让清洁玩家得 1 分"],
    ] : [
      ["2", "A clean player scores 4 points"],
      ["3", "2 points for each player who has dumped illegally"],
      ["4 – 5", "1 point for each player who has dumped illegally"],
    ];
    const orderTitle = zh ? "每座工厂的奖励牌堆按人数决定：" : "Each factory's reward stack depends on the player count:";
    const bonusTitle = zh ? "清洁奖励：" : "Clean collector bonus:";
    return '<ul class="r-eco-help-list">' + rules.map((line) => "<li>" + line + "</li>").join("") + "</ul>"
      + "<p>" + orderTitle + "</p>"
      + '<table class="r-eco-help-table"><thead>' + orderHead + "</thead><tbody>"
      + orderRows.map((row) => "<tr><td>" + row[0] + "</td><td>" + row[1] + "</td></tr>").join("")
      + "</tbody></table>"
      + "<p>" + bonusTitle + "</p>"
      + '<table class="r-eco-help-table"><thead>' + bonusHead + "</thead><tbody>"
      + bonusRows.map((row) => "<tr><td>" + row[0] + "</td><td>" + row[1] + "</td></tr>").join("")
      + "</tbody></table>";
  }

  function endHtml(zh) {
    const rules = zh ? [
      "任何一座工厂的奖励堆被拿空时游戏结束。拿走最后一张奖励牌的玩家仍然要照常收走这座工厂的倾倒站并处理手牌上限，这一次不再补牌。",
      "如果所有玩家连续轮空，轮空次数达到人数时游戏也结束。",
      "终局面板会逐人列出四种材料的奖励牌明细、非法倾倒扣分、清洁奖励和总分。每位玩家点一次 Confirm result，所有人都确认之后才会出现 Play Again。",
    ] : [
      "The game ends when any factory's reward stack is emptied. The player who takes the last card still collects that factory's dump site and resolves the hand limit, and no refill happens on that final turn.",
      "The game also ends if every player passes in a row.",
      "The final panel lists each player's reward cards per material, illegal dump penalties, clean bonus and total. Every player presses Confirm result once, and Play Again appears only after everyone has confirmed.",
    ];
    return '<ul class="r-eco-help-list">' + rules.map((line) => "<li>" + line + "</li>").join("") + "</ul>"
      + shotHtml(HELP_SHOTS.end,
        zh ? "终局计分面板" : "The final scoring panel",
        zh ? "① 每位玩家的得分明细　② Confirm result" : "① Score breakdown per player  ② Confirm result");
  }

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "废物利用", en: "R-Eco" },
    basic: {
      win: {
        zh: "把奖励牌上的分数加总，扣掉非法倾倒的罚分，分最高的人赢。",
        en: "Add up your reward cards, subtract one point per illegal dump, and the highest score wins.",
      },
      turn: {
        zh: "每回合把同一种材料的牌出到对应工厂，然后收走这个工厂倾倒站里的牌。",
        en: "Each turn deliver cards of one material to its factory, then collect everything in that factory's dump site.",
      },
      key: {
        zh: "回收区凑满 4 个图标才能拿奖励牌，而同一种奖励牌要 2 张以上才计分。手牌超过 5 张就要扣分。",
        en: "Four recycling icons earn a reward card, and a reward set only scores with two or more cards. More than five hand cards costs points.",
      },
    },
    sections: [
      { id: "turn", label: { zh: "一回合", en: "A turn" }, html: { zh: turnHtml(true), en: turnHtml(false) } },
      { id: "materials", label: { zh: "材料与工厂", en: "Materials" }, html: { zh: materialsHtml(true), en: materialsHtml(false) } },
      { id: "scoring", label: { zh: "奖励与计分", en: "Scoring" }, html: { zh: scoringHtml(true), en: scoringHtml(false) } },
      { id: "end", label: { zh: "终局", en: "End of game" }, html: { zh: endHtml(true), en: endHtml(false) } },
    ],
  };

  let view = null;
  let activeRoom = null;
  let selected = [];
  let busy = false;
  let busyTimer = null;
  let lastVersion = null;
  let botStatus = null;
  let help = null;
  let hintWidget = null;
  let explain = null;
  let tipEl = null;
  let tipTimer = null;
  let gameOverNotified = false;
  let drawerDismissToken = 0;

  function sessionReady() {
    return !(typeof roomSessionReady !== "undefined" && !roomSessionReady);
  }

  function mat(id) {
    return ((view && view.materials) || []).find((item) => item.id === id)
      || { id, name_en: id, name_zh: id, emoji: "♻️", color: "#52606d", tint: "#f1f5f9" };
  }

  function factoryOf(id) {
    return ((view && view.factories) || []).find((item) => item.material === id) || null;
  }

  function playerOf(id) {
    return ((view && view.players) || []).find((item) => item.player_id === id) || null;
  }

  function legalTypes() {
    return ((view && view.legal_actions) || []).map((action) => action.type);
  }

  function isMyTurn() {
    return !!view && !view.game_over && view.current_turn === view.you && (view.legal_actions || []).length > 0;
  }

  function isDiscardPhase() {
    return !!view && view.phase === "discard" && !!view.pending;
  }

  function selectedCards() {
    const picked = new Set(selected);
    return ((view && view.your_hand) || []).filter((card) => picked.has(card.id));
  }

  function deliverySummary() {
    const cards = selectedCards();
    if (!cards.length) return null;
    const material = cards[0].material;
    const factory = factoryOf(material);
    const icons = cards.reduce((sum, card) => sum + card.icons, 0);
    const threshold = (view && view.recycle_threshold) || 4;
    const reached = (factory ? factory.recycle_icons : 0) + icons;
    const completes = reached >= threshold;
    const rewards = factory ? factory.rewards || [] : [];
    const reward = completes && rewards.length ? rewards[0] : null;
    const collect = factory ? (factory.dump || []).length : 0;
    const handAfter = (view.your_hand || []).length - cards.length + collect;
    const overflow = Math.max(0, handAfter - ((view && view.hand_limit) || 5));
    return { material, count: cards.length, icons, reached, threshold, completes, reward, collect, handAfter, overflow };
  }

  function toggleCard(cardId) {
    if (!isMyTurn() || busy) return;
    const card = ((view && view.your_hand) || []).find((item) => item.id === cardId);
    if (!card) return;
    if (selected.includes(cardId)) {
      selected = selected.filter((id) => id !== cardId);
      render();
      return;
    }
    if (isDiscardPhase()) {
      // Keep the newest picks when the quota is already full.
      if (selected.length >= view.pending.discard_count) selected = selected.slice(1);
      selected = selected.concat(cardId);
    } else {
      const picked = selectedCards();
      if (picked.length && picked[0].material !== card.material) selected = [];
      selected = selected.concat(cardId);
    }
    render();
  }

  function cancelSelection() {
    if (!selected.length) return;
    selected = [];
    render();
  }

  function confirmSelection() {
    if (!isMyTurn() || busy) return;
    const cards = selectedCards();
    if (!cards.length) return;
    if (isDiscardPhase()) {
      if (cards.length !== view.pending.discard_count) return;
      send({ type: "discard", cards: cards.map((card) => card.id) });
      return;
    }
    const materials = ((view && view.legal_actions) || [])
      .filter((action) => action.type === "deliver")
      .map((action) => action.material);
    if (!materials.includes(cards[0].material)) return;
    send({ type: "deliver", material: cards[0].material, cards: cards.map((card) => card.id) });
  }

  function send(action) {
    if (!view || busy || !sessionReady()) return;
    busy = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => {
      busy = false;
      render();
    }, 6000);
    selected = [];
    render();
    if (typeof window.sendAction === "function") window.sendAction(action);
  }

  function handleAction(name) {
    if (name === "confirm") {
      confirmSelection();
    } else if (name === "cancel") {
      cancelSelection();
    } else if (name === "pass") {
      if (isMyTurn() && legalTypes().includes("pass")) send({ type: "pass" });
    } else if (name === "confirm_end") {
      if (view && !busy && legalTypes().includes("confirm_end")) send({ type: "confirm_end" });
    } else if (name === "play_again") {
      if (typeof socket !== "undefined" && activeRoom) socket.emit("room:start", { room_id: activeRoom });
    }
  }

  /* ---- tooltips for non-interactive icons ---- */

  function hideTip() {
    clearTimeout(tipTimer);
    if (tipEl) tipEl.classList.add("hidden");
  }

  function showTip(target, temporary) {
    if (!tipEl || !target || !target.closest) return;
    if (explain && explain.isActive()) return;
    if (target.closest("button, summary, a")) return;
    const node = target.closest("[" + TIP_ATTR + "]");
    if (!node) return;
    clearTimeout(tipTimer);
    tipEl.textContent = node.getAttribute(TIP_ATTR);
    tipEl.classList.remove("hidden");
    const box = node.getBoundingClientRect();
    const width = tipEl.offsetWidth;
    const height = tipEl.offsetHeight;
    let left = box.left + box.width / 2 - width / 2;
    left = Math.max(6, Math.min(window.innerWidth - width - 6, left));
    let top = box.top - height - 6;
    if (top < 6) top = box.bottom + 6;
    tipEl.style.left = Math.round(left) + "px";
    tipEl.style.top = Math.round(Math.min(top, window.innerHeight - height - 6)) + "px";
    if (temporary) tipTimer = setTimeout(hideTip, 3000);
  }

  /* ---- rendering ---- */

  function chipHtml(card) {
    const material = mat(card.material);
    const tip = say(
      material.name_zh + "牌，" + card.icons + " 个回收图标",
      material.name_en + " card, " + card.icons + " recycling icon(s)"
    );
    return '<span class="r-eco-chip' + (card.icons > 1 ? " is-double" : "") + '" style="--mat:' + escape(material.color) + ";--tint:" + escape(material.tint) + '" '
      + EXPLAIN_ATTR + '="card" ' + TIP_ATTR + '="' + escape(tip) + '">'
      + '<span class="r-eco-chip-icon" aria-hidden="true">' + escape(material.emoji) + "</span>"
      + (card.icons > 1 ? '<i class="r-eco-chip-x">×2</i>' : "")
      + "</span>";
  }

  function rewardChipHtml(value, isTop) {
    const classes = "r-eco-reward" + (isTop ? " is-top" : "") + (value < 0 ? " is-neg" : value === 0 ? " is-zero" : "");
    const tip = say(
      "奖励牌 " + fmt(value) + (isTop ? "，下一次凑满这座工厂时拿走" : ""),
      "Reward card " + fmt(value) + (isTop ? ", taken the next time this factory completes" : "")
    );
    return '<span class="' + classes + '" ' + EXPLAIN_ATTR + '="reward" ' + TIP_ATTR + '="' + escape(tip) + '">'
      + escape(cardValue(value)) + "</span>";
  }

  function factoryHtml(factory) {
    const material = mat(factory.material);
    const threshold = (view && view.recycle_threshold) || 4;
    const picked = selectedCards();
    const targeted = !!picked.length && picked[0].material === factory.material;
    let completing = false;
    if (targeted) {
      const summary = deliverySummary();
      completing = !!(summary && summary.completes);
    }
    const rewards = factory.rewards || [];
    const rewardChips = rewards.length
      ? rewards.map((value, index) => rewardChipHtml(value, index === 0)).join("")
      : '<span class="r-eco-empty">Empty</span>';
    const rewardTip = say(
      "奖励牌堆还剩 " + rewards.length + " 张，从左到右是从上到下的顺序",
      rewards.length + " reward card(s) left, top to bottom from left to right"
    );
    const pips = Array.from({ length: threshold }, (_, index) =>
      '<span class="r-eco-pip' + (index < factory.recycle_icons ? " is-on" : "") + '"></span>').join("");
    const recycleTip = say(
      "回收区已有 " + factory.recycle_icons + " 个图标，凑满 " + threshold + " 个就能拿奖励牌",
      factory.recycle_icons + " of " + threshold + " icons collected, " + threshold + " earns the reward card"
    );
    const dumpTip = say(
      "倾倒站有 " + (factory.dump || []).length + " 张牌，往这座工厂出牌时全部收走",
      (factory.dump || []).length + " card(s) here, all collected when you deliver to this factory"
    );
    const recycleCards = (factory.recycle || []).length
      ? factory.recycle.map(chipHtml).join("")
      : '<span class="r-eco-empty">Empty</span>';
    const dumpCards = (factory.dump || []).length
      ? factory.dump.map(chipHtml).join("")
      : '<span class="r-eco-empty">Empty</span>';
    return '<section class="r-eco-factory' + (targeted ? " is-target" : "") + (completing ? " is-completing" : "")
      + '" style="--mat:' + escape(material.color) + ";--tint:" + escape(material.tint) + '" ' + EXPLAIN_ATTR + '="factory">'
      + '<header class="r-eco-factory-head">'
      + '<span class="r-eco-factory-name"><span class="r-eco-factory-emoji" aria-hidden="true">' + escape(material.emoji) + "</span>"
      + escape(material.name_en) + "</span>"
      + '<span class="r-eco-rewards" ' + EXPLAIN_ATTR + '="rewards" ' + TIP_ATTR + '="' + escape(rewardTip) + '">' + rewardChips + "</span>"
      + "</header>"
      + '<div class="r-eco-zone r-eco-recycle" ' + EXPLAIN_ATTR + '="recycle">'
      + '<div class="r-eco-zone-head"><span>Recycle</span><span class="r-eco-pips" ' + TIP_ATTR + '="' + escape(recycleTip) + '">'
      + pips + '<b class="r-eco-pip-count">' + factory.recycle_icons + "/" + threshold + "</b></span></div>"
      + '<div class="r-eco-cards">' + recycleCards + "</div></div>"
      + '<div class="r-eco-zone r-eco-dump" ' + EXPLAIN_ATTR + '="dump" ' + TIP_ATTR + '="' + escape(dumpTip) + '">'
      + '<div class="r-eco-zone-head"><span>Dump site</span><b>' + (factory.dump || []).length + "</b></div>"
      + '<div class="r-eco-cards">' + dumpCards + "</div></div>"
      + "</section>";
  }

  function renderFactories() {
    const box = byId("Factories");
    if (!box || !view) return;
    box.innerHTML = (view.factories || []).map(factoryHtml).join("");
  }

  function handCardHtml(card, enabled) {
    const material = mat(card.material);
    const picked = selected.includes(card.id);
    const label = material.name_en + (card.icons > 1 ? " ×2" : "");
    return '<button type="button" class="r-eco-card' + (picked ? " is-selected" : "") + '" data-r-eco-card="' + card.id + '" '
      + EXPLAIN_ATTR + '="hand_card" aria-pressed="' + String(picked) + '" aria-label="' + escape(label) + '" '
      + 'style="--mat:' + escape(material.color) + ";--tint:" + escape(material.tint) + '"' + (enabled ? "" : " disabled") + ">"
      + '<span class="r-eco-card-icon" aria-hidden="true">' + escape(material.emoji) + "</span>"
      + '<span class="r-eco-card-icons">×' + card.icons + "</span>"
      + "</button>";
  }

  function confirmOverlayHtml() {
    if (!isMyTurn() || busy) return "";
    const cards = selectedCards();
    if (!cards.length) return "";
    let title = "";
    let sub = "";
    let label = "";
    let style = "primary";
    let ready = true;
    if (isDiscardPhase()) {
      const need = view.pending.discard_count;
      const me = playerOf(view.you);
      ready = cards.length === need;
      title = "Dump " + need + " card(s) as illegal waste (−" + need + ")";
      sub = ready
        ? (me && me.clean ? "You also lose the clean collector bonus." : "Illegal dumps cost 1 point each.")
        : "Pick " + (need - cards.length) + " more.";
      label = "Dump";
      style = "danger";
    } else {
      const summary = deliverySummary();
      if (!summary) return "";
      const material = mat(summary.material);
      title = "Deliver " + summary.count + " " + material.name_en + " card(s) · " + summary.icons + " icon(s)";
      const first = summary.completes
        ? "Recycle reaches " + summary.reached + "/" + summary.threshold + " → "
          + (summary.reward === null ? "no reward card left" : "reward " + fmt(summary.reward))
        : "Recycle will hold " + summary.reached + "/" + summary.threshold + " icons";
      const second = "Collect " + summary.collect + " card(s) → hand " + summary.handAfter + "/" + ((view && view.hand_limit) || 5)
        + (summary.overflow ? " · dump " + summary.overflow + " (−" + summary.overflow + ")" : "");
      sub = first + " · " + second;
      label = "Deliver";
    }
    return '<div class="r-eco-confirm" ' + EXPLAIN_ATTR + '="confirm">'
      + '<div class="r-eco-confirm-text">' + escape(title) + "</div>"
      + '<div class="r-eco-confirm-sub">' + escape(sub) + "</div>"
      + '<div class="r-eco-confirm-btns">'
      + '<button type="button" class="r-eco-btn r-eco-btn-' + style + '" data-r-eco-action="confirm"' + (ready ? "" : " disabled") + ">" + label + "</button>"
      + '<button type="button" class="r-eco-btn" data-r-eco-action="cancel">Cancel</button>'
      + "</div></div>";
  }

  function renderHand() {
    const box = byId("Hand");
    if (!box || !view) return;
    const hand = view.your_hand || [];
    const limit = view.hand_limit || 5;
    const mine = isMyTurn() && !busy;
    let note = "";
    if (mine && isDiscardPhase()) note = "Pick " + view.pending.discard_count + " to dump";
    else if (mine && legalTypes().includes("pass")) note = "Empty hand";
    else if (mine) note = "Pick cards of one material";
    const head = '<div class="r-eco-hand-head"><span>Your hand · ' + hand.length + " / " + limit
      + (hand.length > limit ? " — over the limit" : "") + '</span><span class="r-eco-hand-note">' + escape(note) + "</span></div>";
    let body;
    if (!hand.length) body = '<div class="r-eco-empty">No cards in hand.</div>';
    else body = '<div class="r-eco-hand-cards">' + hand.map((card) => handCardHtml(card, mine)).join("") + "</div>";
    // In-place confirmation: the picked cards stay tappable inside a translucent
    // mask, and the mask itself carries the outcome preview plus Confirm/Cancel.
    const confirm = confirmOverlayHtml();
    if (confirm) body = '<div class="r-eco-mask">' + body + confirm + "</div>";
    let pass = "";
    if (mine && legalTypes().includes("pass")) {
      pass = '<button type="button" class="r-eco-btn r-eco-pass" data-r-eco-action="pass" ' + EXPLAIN_ATTR + '="pass">Pass (empty hand)</button>';
    }
    box.innerHTML = head + body + pass;
  }

  function renderPlayers() {
    const box = byId("Players");
    if (!box || !view) return;
    box.innerHTML = (view.players || []).map((player, index) => {
      const current = !view.game_over && player.player_id === view.current_turn;
      const me = player.player_id === view.you;
      const groups = (view.materials || []).map((material) => {
        const values = (player.rewards && player.rewards[material.id]) || [];
        let tip = material.name_en + " rewards: " + (values.length ? values.map(cardValue).join(", ") : "none yet");
        if (values.length >= 2) tip += ", counted";
        else if (values.length === 1) tip += ", scores from 2 cards";
        const tipText = say(
          material.name_zh + "奖励牌：" + (values.length ? values.map(cardValue).join("、") : "还没有")
            + (values.length >= 2 ? "，已计分" : values.length === 1 ? "，满 2 张才计分" : ""),
          tip
        );
        return '<span class="r-eco-reward-group' + (values.length ? "" : " is-empty") + '" style="--mat:' + escape(material.color)
          + ";--tint:" + escape(material.tint) + '" ' + TIP_ATTR + '="' + escape(tipText) + '">'
          + '<span aria-hidden="true">' + escape(material.emoji) + '</span><span class="r-eco-rg-vals">'
          + (values.length ? values.map(cardValue).join("·") : "–") + "</span></span>";
      }).join("");
      const handTip = say(player.name + " 手里有 " + player.hand_count + " 张牌", player.name + " holds " + player.hand_count + " card(s)");
      const dumpTip = player.clean
        ? say(player.name + " 还没有非法倾倒，仍能拿清洁奖励", player.name + " has no illegal dumps and can still earn the clean bonus")
        : say(player.name + " 非法倾倒了 " + player.illegal_count + " 张，扣 " + player.illegal_count + " 分",
          player.name + " has dumped " + player.illegal_count + " card(s) illegally for −" + player.illegal_count);
      return '<div class="r-eco-player' + (current ? " is-current" : "") + (me ? " is-me" : "") + '" ' + EXPLAIN_ATTR + '="player">'
        + '<div class="r-eco-player-top">'
        + '<span class="r-eco-seat r-eco-seat-' + (index % SEATS) + '" aria-hidden="true"></span>'
        + '<span class="r-eco-player-name">' + escape(player.name) + (me ? " (you)" : "") + "</span>"
        + (player.is_bot ? '<span class="r-eco-bot">BOT</span>' : "")
        + '<span class="r-eco-player-stat" ' + TIP_ATTR + '="' + escape(handTip) + '">Hand ' + player.hand_count + "</span>"
        + '<span class="r-eco-player-stat ' + (player.clean ? "is-good" : "is-bad") + '" ' + TIP_ATTR + '="' + escape(dumpTip) + '">'
        + (player.clean ? "Clean" : "Dumped " + player.illegal_count) + "</span>"
        + "</div>"
        + '<div class="r-eco-reward-groups" ' + EXPLAIN_ATTR + '="player_rewards">' + groups + "</div>"
        + "</div>";
    }).join("");
  }

  function logLine(entry) {
    const player = playerOf(entry.player_id);
    const who = player ? player.name : entry.player_id;
    if (entry.type === "pass") return "#" + entry.turn + " " + who + " passed (empty hand)";
    const material = mat(entry.material);
    let line = "#" + entry.turn + " " + who + " → " + material.name_en + " +" + entry.icons_played + " icon(s)";
    if (entry.completed) {
      line += entry.reward === null ? ", recycle cleared" : ", reward " + fmt(entry.reward);
    } else {
      line += " (" + entry.icons_left + " left)";
    }
    line += ", collected " + (entry.collected || []).length;
    if (entry.dumped_count) line += ", dumped " + entry.dumped_count;
    if (entry.refilled) line += ", refilled " + entry.refilled;
    return line;
  }

  function renderDeck() {
    const box = byId("Deck");
    if (!box || !view) return;
    const drawTip = say(
      "抽牌堆用来补倾倒站，抽空后会把回收弃牌堆洗回来",
      "The draw pile refills dump sites, and the recycle discard is shuffled back in when it runs out"
    );
    const discardTip = say(
      "回收弃牌堆放着回收区清空后的牌",
      "The recycle discard holds the cards from cleared recycle areas"
    );
    const last = view.last_turn ? logLine(view.last_turn) : "No turns yet.";
    box.innerHTML = '<div class="r-eco-deck-row" ' + TIP_ATTR + '="' + escape(drawTip) + '"><span>Draw pile</span><b>' + view.deck_count + "</b></div>"
      + '<div class="r-eco-deck-row" ' + TIP_ATTR + '="' + escape(discardTip) + '"><span>Recycle discard</span><b>' + view.discard_count + "</b></div>"
      + '<div class="r-eco-deck-row"><span>Turn</span><b>' + view.turn_number + "</b></div>"
      + '<div class="r-eco-last">' + escape("Last: " + last) + "</div>";
  }

  function renderLog() {
    const entries = ((view && view.history) || []).slice(-40).reverse();
    const summary = byId("LogSummary");
    if (summary) summary.textContent = "Turn log (" + entries.length + ")";
    const list = byId("LogList");
    if (!list) return;
    list.innerHTML = entries.length
      ? entries.map((entry) => "<li>" + escape(logLine(entry)) + "</li>").join("")
      : "<li>No turns yet.</li>";
  }

  function headline() {
    const winners = (view && view.winner) || [];
    const names = winners.map((id) => {
      const player = playerOf(id);
      return player ? player.name : id;
    });
    if (!names.length) return "Game over";
    if (names.length === 1) return winners[0] === view.you ? "You win!" : names[0] + " wins";
    return "Shared win: " + names.join(", ");
  }

  function endCardHtml(player, index, entry, isWinner) {
    const materials = entry.materials || {};
    const rows = (view.materials || []).map((material) => {
      const cell = materials[material.id] || { values: [], counted: false, points: 0 };
      const values = cell.values.length ? cell.values.map(cardValue).join(", ") : "–";
      let note;
      if (cell.counted) note = (cell.points >= 0 ? "+" : "−") + Math.abs(cell.points);
      else if (cell.values.length) note = "not counted";
      else note = "0";
      return '<tr class="' + (cell.counted ? "is-counted" : "") + '"><td>' + escape(material.emoji) + " " + escape(material.name_en)
        + "</td><td>" + escape(values) + "</td><td>" + escape(note) + "</td></tr>";
    }).join("");
    const penalty = entry.penalty || 0;
    const bonus = entry.clean_bonus || 0;
    return '<article class="r-eco-end-card' + (isWinner ? " is-winner" : "") + '">'
      + '<header class="r-eco-end-head"><span class="r-eco-seat r-eco-seat-' + (index % SEATS) + '" aria-hidden="true"></span>'
      + '<b class="r-eco-end-name">' + escape(player.name) + '</b><span class="r-eco-end-total">' + (entry.total ?? 0) + " pts</span></header>"
      + '<table class="r-eco-end-table"><tbody>' + rows
      + '<tr><td>Illegal dumps</td><td>' + (entry.illegal || 0) + ' card(s)</td><td class="' + (penalty ? "is-neg" : "") + '">'
      + (penalty ? "−" + Math.abs(penalty) : "0") + "</td></tr>"
      + '<tr class="' + (bonus ? "is-counted" : "") + '"><td>Clean bonus</td><td>' + (entry.clean ? "clean" : "dumped") + "</td><td>"
      + (bonus ? "+" + bonus : "0") + "</td></tr>"
      + "</tbody></table></article>";
  }

  function renderEnd() {
    const box = byId("End");
    if (!box || !view) return;
    if (!view.game_over) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.classList.remove("hidden");
    const confirmed = view.confirmed || [];
    const players = view.players || [];
    const winners = view.winner || [];
    const final = view.final || {};
    const allConfirmed = players.length > 0 && players.every((player) => confirmed.includes(player.player_id));
    const canConfirm = legalTypes().includes("confirm_end") && !busy && sessionReady();
    const cards = players.map((player, index) =>
      endCardHtml(player, index, final[player.player_id] || {}, winners.includes(player.player_id))).join("");
    const actions = [];
    if (allConfirmed) {
      actions.push('<button type="button" class="r-eco-btn r-eco-btn-primary" data-r-eco-action="play_again" '
        + EXPLAIN_ATTR + '="play_again">Play Again</button>');
    } else {
      if (canConfirm) {
        actions.push('<button type="button" class="r-eco-btn r-eco-btn-primary" data-r-eco-action="confirm_end" '
          + EXPLAIN_ATTR + '="confirm_end">Confirm result</button>');
      } else if (confirmed.includes(view.you)) {
        actions.push('<span class="r-eco-end-waiting">You confirmed. Waiting for the others.</span>');
      }
      const waiting = players.filter((player) => !confirmed.includes(player.player_id)).map((player) => player.name);
      if (waiting.length) {
        actions.push('<span class="r-eco-end-waiting">Not confirmed yet: ' + escape(waiting.join(", ")) + "</span>");
      }
    }
    const reason = view.end_reason === "stalled"
      ? "Everyone passed in a row."
      : "A factory's reward stack ran out.";
    // The confirm button sits above the breakdown so it stays visible without
    // scrolling past every player's score card.
    box.innerHTML = "<h3>" + escape(headline()) + "</h3>"
      + '<p class="r-eco-end-reason">' + escape(reason) + "</p>"
      + '<div class="r-eco-end-actions">' + actions.join("") + "</div>"
      + '<div class="r-eco-end-cards">' + cards + "</div>";
  }

  function renderStatus() {
    const box = byId("Status");
    if (!box || !view) return;
    let message = "";
    let tone = "wait";
    if (view.game_over) {
      message = headline();
      tone = "over";
    } else if (isMyTurn()) {
      tone = "mine";
      if (busy) {
        message = "Sending your move…";
      } else if (isDiscardPhase()) {
        message = "Hand over the limit: pick " + view.pending.discard_count + " card(s) to dump (−1 each).";
      } else if (legalTypes().includes("pass")) {
        message = "Your hand is empty. Press Pass.";
      } else if (!selected.length) {
        message = "Your turn: tap cards of one material, then confirm.";
      } else {
        const cards = selectedCards();
        const icons = cards.reduce((sum, card) => sum + card.icons, 0);
        message = cards.length + " card(s) selected · " + icons + " icon(s). Confirm on the hand mask, or tap empty space to cancel.";
      }
    } else {
      const current = playerOf(view.current_turn);
      const name = current ? current.name : "";
      message = botStatus && botStatus.running ? name + " is thinking…" : "Waiting for " + name + ".";
    }
    box.textContent = message;
    box.className = "r-eco-status r-eco-status-" + tone;
  }

  function syncTurnBorder() {
    const panel = document.getElementById("roomControlsPanel");
    if (!panel) return;
    const connected = typeof socket === "undefined" || !!socket.connected;
    panel.classList.toggle("r-eco-turn", !!view && isMyTurn() && connected);
  }

  function render() {
    if (!view) return;
    hideTip();
    renderStatus();
    renderFactories();
    renderHand();
    renderPlayers();
    renderDeck();
    renderLog();
    renderEnd();
    const table = byId("Table");
    if (table) table.classList.toggle("r-eco-over", !!view.game_over);
    syncTurnBorder();
    if (hintWidget) hintWidget.refresh();
  }

  function hintHtml() {
    const model = typeof window.getREcoHints === "function" ? window.getREcoHints(view, helpLang()) : null;
    if (!model) return "<p>Advice appears here once the game starts.</p>";
    let html = "<p>" + escape(model.summary || "") + "</p>";
    if (model.items && model.items.length) {
      html += '<ol class="r-eco-hint-list">' + model.items.map((item) =>
        "<li><strong>" + escape(item.title) + "</strong>"
        + (item.reasons && item.reasons.length
          ? "<ul>" + item.reasons.map((reason) => "<li>" + escape(reason) + "</li>").join("") + "</ul>"
          : "")
        + "</li>").join("") + "</ol>";
    }
    if (model.notes && model.notes.length) {
      html += '<ul class="r-eco-hint-notes">' + model.notes.map((note) => "<li>" + escape(note) + "</li>").join("") + "</ul>";
    }
    return html;
  }

  function showTable(onTable) {
    const lobby = byId("Lobby");
    const table = byId("Table");
    if (lobby) lobby.classList.toggle("hidden", onTable);
    if (table) table.classList.toggle("hidden", !onTable);
  }

  function resetState() {
    view = null;
    botStatus = null;
    selected = [];
    busy = false;
    lastVersion = null;
    gameOverNotified = false;
    drawerDismissToken += 1;
    clearTimeout(busyTimer);
    hideTip();
    if (help) help.close();
    if (explain) explain.exit();
    if (hintWidget) hintWidget.close();
    const panel = document.getElementById("roomControlsPanel");
    if (panel) panel.classList.remove("r-eco-turn");
    showTable(false);
  }

  function renderState(data) {
    if (!data || data.game_type !== GAME_ID || !data.view) return;
    if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id
      && currentRoomState.room_id !== data.room_id) return;
    const versionKey = data.room_id + ":" + data.state_version;
    if (versionKey !== lastVersion) {
      selected = [];
      lastVersion = versionKey;
    }
    activeRoom = data.room_id;
    view = data.view;
    botStatus = data.bot_status || null;
    busy = false;
    clearTimeout(busyTimer);
    showTable(true);
    render();
    if (view.game_over && !gameOverNotified) {
      gameOverNotified = true;
      dismissRoomControlsSoon();
    } else if (!view.game_over) {
      gameOverNotified = false;
    }
  }

  // The shared shell re-opens Room Controls when a game ends. The end panel
  // lives in the game panel and still has to be confirmed, so fold Room
  // Controls back while that is true.
  function dismissRoomControlsSoon() {
    const token = ++drawerDismissToken;
    [0, 150, 400, 800, 1400, 2000].forEach((delay) => {
      setTimeout(() => {
        if (token !== drawerDismissToken || !view || !view.game_over) return;
        const drawerOpen = document.body.classList.contains("room-controls-drawer-open");
        const popoverOpen = document.body.classList.contains("room-controls-desktop-popover");
        if (!drawerOpen && !popoverOpen) return;
        const button = document.querySelector(drawerOpen ? "#roomControlsCollapseBtn" : "#roomControlsToggleBtn");
        if (button && typeof button.click === "function") button.click();
      }, delay);
    });
  }

  function syncRoom(room) {
    const inGame = !!room && room.game_type === GAME_ID && room.status !== "lobby" && activeRoom === room.room_id;
    if (!inGame) resetState();
    activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
  }

  function init() {
    const panel = byId("Panel");
    if (!panel) return;

    tipEl = document.createElement("div");
    tipEl.id = "rEcoTip";
    tipEl.className = "r-eco-tip hidden";
    tipEl.setAttribute("role", "status");
    document.body.appendChild(tipEl);

    if (typeof window.obgCreateHelp === "function") help = window.obgCreateHelp(HELP);
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        title: { zh: "提示", en: "Hint" },
        render: hintHtml,
      });
    }
    if (typeof window.obgCreateExplain === "function") {
      explain = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-r-eco-explain",
        button: byId("ExplainBtn"),
        explanations: EXPLANATIONS,
      });
    }

    let press = null;
    let moved = false;
    panel.addEventListener("pointerdown", (event) => {
      press = { x: event.clientX, y: event.clientY, type: event.pointerType, id: event.pointerId };
      moved = false;
    }, true);
    const track = (event) => {
      if (press && press.id === event.pointerId
        && Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE) moved = true;
    };
    panel.addEventListener("pointermove", track, true);
    panel.addEventListener("pointerup", track, true);
    panel.addEventListener("pointercancel", () => { moved = true; }, true);

    panel.addEventListener("click", (event) => {
      if (moved) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const touch = (press && press.type !== "mouse") || event.pointerType === "touch";
      const actionNode = event.target.closest("[data-r-eco-action]");
      if (actionNode && panel.contains(actionNode)) {
        if (!actionNode.disabled) handleAction(actionNode.dataset.rEcoAction);
        return;
      }
      const cardNode = event.target.closest("[data-r-eco-card]");
      if (cardNode && panel.contains(cardNode)) {
        if (!cardNode.disabled) toggleCard(Number(cardNode.dataset.rEcoCard));
        return;
      }
      if (selected.length) {
        cancelSelection();
        return;
      }
      if (touch) showTip(event.target, true);
    });

    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "mouse") showTip(event.target, false);
    });
    panel.addEventListener("pointerout", (event) => {
      if (event.pointerType === "mouse") hideTip();
    });
    window.addEventListener("scroll", hideTip, { passive: true, capture: true });
    window.addEventListener("resize", hideTip);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (explain && explain.isActive()) return;
      hideTip();
      cancelSelection();
    });
    document.addEventListener("obg:help-lang", () => {
      if (view) render();
    });

    const hintBtn = byId("HintBtn");
    const helpBtn = byId("HelpBtn");
    const explainBtn = byId("ExplainBtn");
    if (hintBtn) hintBtn.addEventListener("click", () => hintWidget && hintWidget.open());
    if (helpBtn) helpBtn.addEventListener("click", () => help && help.open());
    if (explainBtn) explainBtn.addEventListener("click", () => explain && explain.toggle());

    window.renderREcoGameState = renderState;
    window.showREcoHeaderActions = (visible) => {
      const header = byId("HeaderActions");
      if (header) header.style.display = visible ? "flex" : "none";
      if (!visible) resetState();
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };

    if (typeof socket !== "undefined") {
      socket.on("room:state", syncRoom);
      socket.on("system:error", () => {
        if (busy) {
          busy = false;
          clearTimeout(busyTimer);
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
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
