(() => {
  "use strict";
  const panel = document.getElementById("aceOfSpadesPanel");
  const header = document.getElementById("aceOfSpadesHeaderActions");
  const dialog = document.getElementById("aceOfSpadesDialog");
  const tooltip = document.getElementById("aceOfSpadesTooltip");
  const configBox = document.getElementById("aceOfSpadesConfigBox");
  const byId = suffix => document.getElementById(`aceOfSpades${suffix}`);
  let view = null;
  let selected = new Set();
  let handBonuses = new Set();
  let preview = null;
  let previewSeq = 0;
  let previewTimer = null;
  let pending = false;
  let pendingTimer = null;
  let tipTimer = null;
  let focusBeforeDialog = null;
  let configSignature = null;
  let renderSignature = null;

  const SUIT_ICON = { S: "♠️", H: "♥️", D: "♦️", C: "♣️" };
  const RANK_LABEL = { 11: "J", 12: "Q", 13: "K", 14: "A" };
  const COMBO_LABEL = {
    high_card: { zh: "高牌（无牌型）", en: "High card" },
    pair: { zh: "对子", en: "Pair" },
    two_pair: { zh: "两对", en: "Two Pair" },
    three_kind: { zh: "三条", en: "Three of a Kind" },
    straight: { zh: "顺子", en: "Straight" },
    flush: { zh: "同花", en: "Flush" },
    full_house: { zh: "葫芦", en: "Full House" },
    four_kind: { zh: "四条", en: "Four of a Kind" },
    straight_flush: { zh: "同花顺", en: "Straight Flush" },
    five_kind: { zh: "五条", en: "Five of a Kind" }
  };
  const TYPE_LABEL = { henchman: { zh: "小兵", en: "Henchman" }, villain: { zh: "恶徒", en: "Villain" }, boss: { zh: "首领", en: "Boss" } };
  const DIFFICULTY_LABEL = { easy: { zh: "简单", en: "Easy" }, normal: { zh: "普通", en: "Normal" }, hard: { zh: "困难", en: "Hard" }, nightmare: { zh: "噩梦", en: "Nightmare" } };

  const EXPLAIN = {
    round: {
      zh: "Duel（对决）：12 场连续对决，每场面对 1 个敌人。每 3 场为 1 个场景，场景决定子弹（🔫）与装填（🔄）的初始数值。",
      en: "Duel: twelve duels in a row, one enemy each. Every three duels form a scene, and the scene sets the starting Hands (🔫) and Discards (🔄)."
    },
    enemy: {
      zh: "Enemy（🧟）：当前对手。小兵给一次性奖励（⚡），恶徒有红色惩罚并给永久奖励（♾️），Lord Overkill 是最终首领。",
      en: "Enemy (🧟): the current opponent. Henchmen give a one-time bonus (⚡), Villains add a red penalty and give a permanent bonus (♾️), and Lord Overkill is the final boss."
    },
    life: {
      zh: "Life（❤️）：敌人剩余生命。伤害先扣生命，降到 0 即击败并翻开下一个敌人。",
      en: "Life (❤️): the enemy's remaining life. Damage reduces it, and at 0 the enemy is defeated and the next one is revealed."
    },
    hands: {
      zh: "Hands（🔫）：本场对决还能打出的牌型数。每打出一手牌减 1，归 0 时敌人还活着就输了。",
      en: "Hands (🔫): how many poker hands you may still play in this duel. Each hand costs 1, and if it reaches 0 while the enemy lives you lose."
    },
    discards: {
      zh: "Discards（🔄）：本场对决还能弃牌重抽或重整牌堆的次数。",
      en: "Discards (🔄): how many times you may still discard and draw or renew the deck in this duel."
    },
    queue: {
      zh: "Queue（💀）：后面还要面对的敌人数，最后一个是 Lord Overkill。",
      en: "Queue (💀): how many enemies are still waiting, with Lord Overkill last."
    },
    penalty: {
      zh: "Penalty（🚫）：恶徒的红色惩罚，只在这场对决里生效。",
      en: "Penalty (🚫): the Villain's red restriction, active only during this duel."
    },
    enemy_bonus: {
      zh: "Reward（🎁）：击败这个敌人后得到的奖励。⚡ 是一次性奖励，♾️ 是永久奖励。",
      en: "Reward (🎁): what defeating this enemy grants. ⚡ is a one-time bonus and ♾️ is a permanent bonus."
    },
    condition: {
      zh: "Boss condition（♠️）：Lord Overkill 的胜利条件，不满足时他不会被击败。",
      en: "Boss condition (♠️): Lord Overkill's victory condition. He is not defeated while it is unmet."
    },
    one_time: {
      zh: "One-time（⚡）：一次性奖励。点一下即可使用或加入当前这手牌，用掉后消失。",
      en: "One-time (⚡): single use bonuses. Tap one to use it or to add it to the hand you are about to play."
    },
    permanent: {
      zh: "Permanent（♾️）：永久奖励，击败恶徒后获得，之后每一手牌都自动生效。",
      en: "Permanent (♾️): bonuses gained from defeated Villains that apply automatically to every later hand."
    },
    deck: {
      zh: "Deck（🂠）：扑克牌堆剩余张数。牌堆抽空后必须用重整牌堆把弃牌堆洗回去。",
      en: "Deck (🂠): cards left in the poker deck. Once it runs out you need a renew to shuffle the discard pile back in."
    },
    discard_pile: {
      zh: "Discard pile（🗑）：已打出或弃掉的牌。简单与普通难度可以随时查看，困难与噩梦不能看。",
      en: "Discard pile (🗑): cards you played or discarded. You may inspect it on Easy and Normal, but not on Hard or Nightmare."
    },
    renew: {
      zh: "Renew deck（♻️）：消耗 1 次装填，把弃牌堆和剩余牌堆洗成新的牌堆。",
      en: "Renew deck (♻️): spend 1 Discard to shuffle the discard pile together with the remaining deck."
    },
    joker: {
      zh: "Joker（🃏）：小丑牌是万能牌，可以当作任意点数和花色，只有通过奖励才能加入牌局。",
      en: "Joker (🃏): a wild card that can be any value and suit. It only enters play through a bonus."
    },
    log: {
      zh: "Log：查看本局全部行动记录，包括每手牌的牌型、伤害与奖励的使用。",
      en: "Log: every action of this run, with the combination and damage of each hand and the bonuses used."
    },
    preview: {
      zh: "Preview：当前选牌能组成的最佳牌型与伤害。只有牌型组合里的牌才享受人头牌与 A 的额外伤害。",
      en: "Preview: the best combination and damage for your current selection. Only cards inside the combination earn the face card and Ace bonuses."
    },
    play: {
      zh: "Play Hand（🔫）：打出选中的牌并结算伤害，子弹减 1，然后补满手牌。",
      en: "Play Hand (🔫): play the selected cards, deal the damage, spend 1 Hand and draw back up."
    },
    discard: {
      zh: "Discard & Draw（🔄）：弃掉选中的牌并补满手牌，装填减 1。",
      en: "Discard & Draw (🔄): discard the selected cards, draw back up and spend 1 Discard."
    },
    next: {
      zh: "Next Duel：确认已看完上一场的结果。所有玩家都确认后才开始下一场对决。",
      en: "Next Duel: confirm that you have read the result of the last duel. The next duel starts once every player confirms."
    }
  };

  const HELP_CONFIG = {
    gameId: "ace_of_spades",
    title: { zh: "黑桃大牌客 · Ace of Spades", en: "Ace of Spades" },
    basic: {
      win: {
        zh: "用扑克牌型打出的伤害把 12 个敌人逐个击败，最后击倒 Lord Overkill 就赢。子弹（🔫）用完而敌人还活着就输。",
        en: "Defeat twelve enemies one by one with the damage of your poker hands, and you win when Lord Overkill falls. You lose if your Hands (🔫) run out while an enemy still lives."
      },
      turn: {
        zh: "轮到你时二选一：打出一手 5 张牌造成伤害并消耗 1 发子弹（🔫），或者弃牌重抽或重整牌堆并消耗 1 次装填（🔄）。",
        en: "On your turn you either play a five card hand that deals damage and spends 1 Hand (🔫), or discard and draw or renew the deck and spend 1 Discard (🔄)."
      },
      key: {
        zh: "每手牌必须打满 5 张，只有组成牌型的那几张牌才享受人头牌与 A 的额外伤害，所以留牌和算牌比硬凑大牌更重要。",
        en: "Every hand uses five cards while only the cards inside the combination earn the face card and Ace bonuses, so planning what to keep matters more than chasing one big hand."
      }
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标", en: "Goal" },
        html: {
          zh: "<p>1 人单人或 2 人合作。你扮演一名赌徒，用扑克牌型化作魔法，一路击败 12 个敌人，最后面对首领 Lord Overkill（50 点生命）。</p><p>每场对决都有固定的子弹（🔫）与装填（🔄）次数。子弹耗尽而敌人仍有生命时本局失败，击败 Lord Overkill 即获胜。</p>",
          en: "<p>Solo or 2 player co-op. You are a gambler who channels magic through poker hands, defeating twelve enemies in a row before facing the boss Lord Overkill with 50 life.</p><p>Each duel gives you a fixed number of Hands (🔫) and Discards (🔄). You lose when the Hands run out while the enemy still lives, and you win by defeating Lord Overkill.</p>"
        }
      },
      {
        id: "setup",
        label: { zh: "准备", en: "Setup" },
        html: {
          zh: "<p>敌人牌堆共 12 张：1 张没有编号的敌人（5 点生命）在最上面，编号 1 到 10 各随机抽 1 张，最下面是 Lord Overkill。生命值依次为 5、7、10、12、15、20、22、25、30、35、40、50。</p><p>编号 2、5、8 是恶徒，击败后进入新场景。四个场景的子弹与装填分别是 2/2、3/2、3/3、4/4。</p><p>扑克牌堆是 52 张牌，小丑牌（🃏）先放在一边。开局抽 8 张手牌。</p>",
          en: "<p>The enemy deck has twelve cards: one unnumbered enemy with 5 life on top, one random card of each number 1 to 10, and Lord Overkill at the bottom. Life values are 5, 7, 10, 12, 15, 20, 22, 25, 30, 35, 40 and 50.</p><p>Numbers 2, 5 and 8 are Villains, and defeating one starts a new scene. The four scenes give 2/2, 3/2, 3/3 and 4/4 Hands and Discards.</p><p>The poker deck is 52 cards with the Joker (🃏) set aside, and you start with a hand of 8 cards.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合行动", en: "Your turn" },
        html: {
          zh: "<p><strong>Play Hand（🔫）</strong> 从手牌里选 5 张打出，系统按最佳牌型结算伤害，子弹减 1，然后补满手牌。</p><p><strong>Discard and Draw（🔄）</strong> 弃掉任意张手牌并补满，装填减 1。</p><p><strong>Renew deck（♻️）</strong> 把弃牌堆和剩余牌堆洗成新牌堆，装填减 1。牌堆抽空后不会自动洗回。</p><p>击败敌人后所有人确认（Next Duel）才进入下一场。击败恶徒进入新场景时，手牌与牌堆全部重洗。</p>",
          en: "<p><strong>Play Hand (🔫)</strong> picks five cards from your hand, deals the damage of the best combination, spends 1 Hand and draws back up.</p><p><strong>Discard and Draw (🔄)</strong> throws away any number of cards and draws back up for 1 Discard.</p><p><strong>Renew deck (♻️)</strong> shuffles the discard pile into the remaining deck for 1 Discard. An empty deck never reshuffles by itself.</p><p>After an enemy falls everyone confirms with Next Duel. When a Villain falls a new scene begins and your hand and deck are reshuffled.</p>"
        }
      },
      {
        id: "hands",
        label: { zh: "牌型伤害", en: "Hand damage" },
        html: {
          zh: "<p>牌型基础伤害：对子 1、两对 2、三条 3、顺子 4、同花 5、葫芦 6、四条 8、同花顺 10、五条 12。</p><p>牌型组合里每张人头牌（J、Q、K）+1，每张 A +3。凑不满牌型时可以打出 0 伤害的废牌，但同样消耗 1 发子弹。</p><p>顺子可以是 10-J-Q-K-A 或 A-2-3-4-5，不能 K-A-2-3-4 这样绕回来。五条需要 4 张同点加小丑牌（🃏）。</p><p>你也可以把牌型报低，例如把葫芦只算作对子，奖励只按实际报出的牌型生效。</p>",
          en: "<p>Base damage: Pair 1, Two Pair 2, Three of a Kind 3, Straight 4, Flush 5, Full House 6, Four of a Kind 8, Straight Flush 10, Five of a Kind 12.</p><p>Each face card (J, Q, K) inside the combination adds 1 and each Ace adds 3. A hand with no combination still costs 1 Hand and deals 0.</p><p>A Straight may be 10-J-Q-K-A or A-2-3-4-5, but it can never wrap around as K-A-2-3-4. Five of a Kind needs four of a kind plus the Joker (🃏).</p><p>You may declare a lower combination, for example counting a Full House as a Pair, and bonuses follow the combination you declare.</p>"
        }
      },
      {
        id: "enemies",
        label: { zh: "敌人与奖励", en: "Enemies and bonuses" },
        html: {
          zh: "<p>小兵给一次性奖励（⚡），可以随时使用一次，部分奖励能改变当前这手牌的花色或点数。</p><p>恶徒在对决期间带有红色惩罚，击败后给永久奖励（♾️），之后每手牌都自动生效。奖励可以叠加。</p><p>Lord Overkill 的胜利条件写在卡面：普通难度要求你至少有一次牌型组合包含黑桃 A（♠️A），困难要求最后一手牌的牌型组合包含它，噩梦还要求必须是真正的黑桃 A。简单难度没有额外条件。</p>",
          en: "<p>Henchmen give a one-time bonus (⚡) that you may use once at any moment, and some of them change the suit or value of a card in the hand you are about to play.</p><p>Villains carry a red penalty during their duel and give a permanent bonus (♾️) that applies to every later hand. Bonuses stack.</p><p>Lord Overkill prints his own victory condition. Normal asks for at least one combination with the Ace of Spades (♠️A), Hard asks for it in the combination of the final hand, and Nightmare also demands the real card. Easy has no extra condition.</p>"
        }
      },
      {
        id: "difficulty",
        label: { zh: "难度", en: "Difficulty" },
        html: {
          zh: "<p>简单：可以只打出组成牌型所需的几张牌，其余手牌保留。</p><p>普通：没有变化。</p><p>困难：不能查看弃牌堆（🗑）。</p><p>噩梦：不能查看弃牌堆，并且每场对决的装填再减 1。</p>",
          en: "<p>Easy: you may play only the cards your combination needs and keep the rest.</p><p>Normal: no change.</p><p>Hard: you may not look at the discard pile (🗑).</p><p>Nightmare: no discard pile and 1 fewer Discard in every duel.</p>"
        }
      },
      {
        id: "coop",
        label: { zh: "合作模式", en: "Co-op" },
        html: {
          zh: "<p>2 人合作时每人 5 张手牌，桌面另有 3 张公共明牌（🤝），双方都能用公共牌组牌型，用掉后立即补新牌。</p><p>双方轮流行动，轮到的人必须打出一手牌，之前可以先做任意多次弃牌或重整。回合结束后换人，无论敌人是否被击败。</p><p>不能给对方看手牌，也不能报出具体牌面，只能给模糊提示。</p>",
          en: "<p>In 2 player co-op each player holds 5 cards and three shared cards (🤝) lie face up for both players, refilled as soon as they are used.</p><p>Players alternate. The active player must play a hand and may discard or renew as often as the Discards allow before it, then the turn passes on whether or not the enemy fell.</p><p>You may not show your hand or name exact cards, only give vague hints.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Online notes" },
        html: {
          zh: "<p>点手牌即可选中，上方预览会显示当前选牌的最佳牌型与伤害。手牌区底部常驻 Play Hand（🔫）和 Discard and Draw（🔄），选牌后可用。再点一次已选的牌或点击手牌以外的空白处即可取消。</p><p>一次性奖励（⚡）点一下就加入当前这手牌或立即使用，永久奖励（♾️）自动生效。</p><p>点击 Explain 再点任意板块即可查看解释，灰色按钮也可以解释。按 Esc 退出解释或关闭弹窗，电脑悬停可看提示，手机点击后的提示 3 秒后消失。</p><p>Hint 在问号左边。它按当前局势列出你现在可以做的事，按优先级排序并说明理由，点条目里的按钮可以直接选中建议的牌。提示只用你看得到的信息。</p>",
          en: "<p>Tap cards to select them and the preview above shows the best combination and its damage. The bar under the cards always offers Play Hand (🔫) and Discard and Draw (🔄), enabled once cards are picked. Tap a picked card again or tap empty space to clear the selection.</p><p>Tap a one-time bonus (⚡) to add it to the hand you are about to play or to use it at once, while permanent bonuses (♾️) apply on their own.</p><p>Press Explain and then tap any area to read it, greyed out buttons included. Esc leaves Explain or closes a dialog, hovering shows a tip on desktop, and a tip from a tap on a phone disappears after 3 seconds.</p><p>Hint sits left of the question mark. It lists what you can do now, ranked by priority with the reason for each item, and a button in an item selects the suggested cards for you. Hints use only what you can see.</p>"
        }
      }
    ]
  };

  let helpWidget = null;
  let explainWidget = null;

  function initHelpExplain() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: "ace_of_spades",
      attribute: "data-ace-of-spades-explain",
      explanations: EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#aceOfSpadesHintBtn", "#aceOfSpadesHelpBtn", "#aceOfSpadesExplainBtn", "#aceOfSpadesDialogClose"]
    });
    byId("HelpBtn")?.addEventListener("click", () => { explainWidget?.exit(); helpWidget.open(); });
    byId("ExplainBtn")?.addEventListener("click", () => explainWidget?.toggle());
  }

  function lang() { return typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh"; }
  function pick(value) {
    if (value == null) return "";
    if (typeof value === "string") return value;
    return value[lang()] ?? value.zh ?? value.en ?? "";
  }
  function text(suffix, value) { const node = byId(suffix); if (node) node.textContent = value; }
  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value != null) node.textContent = value;
    return node;
  }
  function tip(node, message, key) {
    node.dataset.aceOfSpadesTip = message;
    node.tabIndex = 0;
    if (key) node.dataset.aceOfSpadesExplain = key;
    return node;
  }
  function registerExplain(key, zh, en) { EXPLAIN[key] = { zh, en }; }
  function rankLabel(card) { return card.joker ? "JOKER" : (RANK_LABEL[card.rank] || String(card.rank)); }
  function prettyLabel(label) { return String(label).replace(/^([SHDC])/, match => SUIT_ICON[match] || match); }
  function cardName(card) { return card.joker ? "🃏" : `${SUIT_ICON[card.suit]}${rankLabel(card)}`; }
  function myTurn() { return Boolean(view && view.phase === "playing" && view.current_turn === view.you && socket.connected); }
  function ownHand() { return view?.players.find(player => player.player_id === view.you)?.hand || []; }
  function availableCards() { return ownHand().concat(view?.mode === "coop" ? view.shared : []); }
  function canAct(kind) { return !pending && view?.legal_actions.includes(kind) && socket.connected; }
  function playerName(id) { return view?.players.find(player => player.player_id === id)?.name || id || "—"; }
  function discardLimit() { return view?.config.difficulty === "easy" ? 1 : Math.min(5, availableCards().length); }

  function hideTip() { clearTimeout(tipTimer); tooltip.classList.add("hidden"); }
  function showTip(target, autoHide = false) {
    if (!target || explainWidget?.isActive() || helpWidget?.isOpen() || dialog.open) return;
    clearTimeout(tipTimer);
    tooltip.textContent = target.dataset.aceOfSpadesTip;
    tooltip.classList.remove("hidden");
    const rect = target.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, innerWidth - box.width - 12));
    const top = rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }

  function clearSelection() {
    if (!selected.size && !handBonuses.size) return;
    selected = new Set();
    handBonuses = new Set();
    preview = null;
    renderHand();
    renderOverlay();
  }

  function dispatch(action) {
    pending = true;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pending = false; renderActions(); }, 2500);
    selected = new Set();
    handBonuses = new Set();
    preview = null;
    renderActions();
    sendAction(action);
  }

  function requestPreview() {
    clearTimeout(previewTimer);
    previewSeq += 1;
    const seq = previewSeq;
    if (!myTurn() || !selected.size) { preview = null; renderHandHead(); renderOverlay(); return; }
    previewTimer = setTimeout(() => {
      if (typeof roomId === "undefined" || !socket.connected) return;
      socket.emit("game:preview", {
        room_id: roomId,
        request_id: seq,
        action: { type: "play_hand", cards: [...selected], bonuses: [...handBonuses] }
      });
    }, 90);
  }

  function cardNode(card, options = {}) {
    const node = element("button", "ace-of-spades-card");
    node.type = "button";
    node.dataset.cardId = String(card.id);
    if (card.joker) node.classList.add("is-joker");
    else node.classList.toggle("is-red", card.suit === "H" || card.suit === "D");
    node.append(element("span", "ace-of-spades-card-rank", rankLabel(card)));
    node.append(element("span", "ace-of-spades-card-suit", card.joker ? "🃏" : SUIT_ICON[card.suit]));
    const key = `card:${card.id}`;
    registerExplain(key,
      `${cardName(card)}：手牌中的一张牌。牌型组合里每张人头牌（J、Q、K）+1 伤害，每张 A +3 伤害。点击可选中或取消选中。`,
      `${cardName(card)}: one card in your hand. Each face card (J, Q, K) inside a combination adds 1 damage and each Ace adds 3. Tap to select or deselect it.`);
    tip(node, `${cardName(card)}`, key);
    if (options.shared) {
      node.classList.add("is-shared");
      node.append(element("span", "ace-of-spades-card-flag", "🤝"));
    }
    if (options.selectable) {
      const isSelected = selected.has(card.id);
      node.classList.toggle("is-selected", isSelected);
      node.classList.toggle("is-scoring", Boolean(preview?.ok && preview.scoring?.includes(card.id)));
      node.setAttribute("aria-pressed", String(isSelected));
      if (isSelected) node.append(element("span", "ace-of-spades-card-flag is-check", "✓"));
      node.addEventListener("click", event => { event.stopPropagation(); toggleCard(card.id); });
    } else {
      node.disabled = true;
    }
    return node;
  }

  function toggleCard(cardId) {
    if (!myTurn() || pending) return;
    if (selected.has(cardId)) selected.delete(cardId);
    else if (selected.size >= 5) return;
    else selected.add(cardId);
    preview = null;
    renderHand();
    renderOverlay();
    requestPreview();
  }

  function renderEnemy() {
    const enemy = view?.enemy;
    byId("Enemy").classList.toggle("hidden", !enemy);
    if (!enemy) return;
    const type = enemy.boss ? "boss" : enemy.villain ? "villain" : "henchman";
    text("EnemyIcon", type === "boss" ? "👹" : type === "villain" ? "😈" : "🧟");
    text("EnemyName", pick(enemy.name) || enemy.id);
    const badge = byId("EnemyType");
    badge.textContent = `${pick(TYPE_LABEL[type])} · ${enemy.life} ❤️`;
    badge.dataset.type = type;
    text("LifeValue", `${enemy.life} / ${enemy.max_life}`);
    const bar = byId("LifeBar");
    bar.style.width = `${Math.max(0, Math.min(100, (enemy.life / Math.max(1, enemy.max_life)) * 100))}%`;
    const penalty = byId("Penalty");
    penalty.classList.toggle("hidden", !enemy.penalty);
    if (enemy.penalty) penalty.textContent = `🚫 ${pick(enemy.penalty)}`;
    const bonus = byId("EnemyBonus");
    bonus.classList.toggle("hidden", !enemy.bonus);
    if (enemy.bonus) bonus.textContent = `${enemy.bonus_timing === "permanent" ? "♾️" : "⚡"} ${pick(enemy.bonus)}`;
    const condition = byId("Condition");
    condition.classList.toggle("hidden", !enemy.condition);
    if (enemy.condition) condition.textContent = `♠️ ${pick(enemy.condition)}`;
  }

  function renderBonuses() {
    const oneTime = byId("OneTime");
    oneTime.replaceChildren();
    byId("OneTimeRow").classList.toggle("is-empty", !view?.one_time.length);
    byId("PermanentRow").classList.toggle("is-empty", !view?.permanent.length);
    if (!view?.one_time.length) oneTime.append(element("span", "ace-of-spades-empty", lang() === "zh" ? "暂无" : "None"));
    for (const bonus of view?.one_time || []) {
      const handBonus = bonus.timing === "hand";
      const usable = handBonus ? myTurn() : bonus.usable && myTurn();
      const chip = element("button", "ace-of-spades-chip");
      chip.type = "button";
      chip.dataset.bonusId = bonus.id;
      chip.classList.toggle("is-on", handBonuses.has(bonus.id));
      chip.classList.toggle("is-instant", !handBonus);
      chip.disabled = !usable || pending;
      const label = `${handBonus ? "⚡" : "⚡"} ${pick(bonus.name)}`;
      chip.append(element("strong", "", label));
      const reason = bonus.reason === "joker_already" ? (lang() === "zh" ? "小丑牌已在牌局中" : "The Joker is already in play")
        : bonus.reason === "needs_bonus" ? (lang() === "zh" ? "需要另一张未使用的一次性奖励" : "Needs another unused one-time bonus")
        : bonus.reason === "empty_discard" ? (lang() === "zh" ? "弃牌堆是空的" : "The discard pile is empty")
        : bonus.reason === "empty_hand" ? (lang() === "zh" ? "没有可弃的手牌" : "No cards to discard")
        : "";
      const message = `${pick(bonus.text)}${reason ? ` (${reason})` : ""}`;
      registerExplain(`bonus:${bonus.id}`,
        `${pick(bonus.name)}（一次性奖励 ⚡）：${message}${handBonus ? "点击后加入当前这手牌，再点一次取消。" : "点击后立即使用。"}使用后这张奖励卡消失。`,
        `${pick(bonus.name)} (one-time bonus ⚡): ${message}${handBonus ? " Tap to add it to the hand you are about to play, tap again to remove it." : " Tap to use it at once."} The card is gone once used.`);
      tip(chip, message, `bonus:${bonus.id}`);
      chip.addEventListener("click", event => { event.stopPropagation(); onBonusClick(bonus); });
      oneTime.append(chip);
    }
    const permanent = byId("Permanent");
    permanent.replaceChildren();
    if (!view?.permanent.length) permanent.append(element("span", "ace-of-spades-empty", lang() === "zh" ? "暂无" : "None"));
    for (const bonus of view?.permanent || []) {
      const chip = element("span", "ace-of-spades-chip is-permanent");
      chip.append(element("strong", "", `♾️ ${pick(bonus.name)}`));
      registerExplain(`bonus:${bonus.id}`,
        `${pick(bonus.name)}（永久奖励 ♾️）：${pick(bonus.text)}这是击败恶徒后得到的奖励，之后每一手牌都自动生效。`,
        `${pick(bonus.name)} (permanent bonus ♾️): ${pick(bonus.text)} This bonus comes from a defeated Villain and applies to every later hand.`);
      tip(chip, pick(bonus.text), `bonus:${bonus.id}`);
      permanent.append(chip);
    }
  }

  function onBonusClick(bonus) {
    if (pending || !myTurn()) return;
    if (bonus.timing === "hand") {
      if (handBonuses.has(bonus.id)) handBonuses.delete(bonus.id);
      else handBonuses.add(bonus.id);
      preview = null;
      renderBonuses();
      renderHand();
      renderOverlay();
      requestPreview();
      return;
    }
    if (!bonus.usable) return;
    if (bonus.effect === "joker_to_deck") openJokerPicker(bonus);
    else if (["recover", "free_discard_draw"].includes(bonus.effect)) openCardPicker(bonus);
    else dispatch({ type: "use_bonus", bonus: bonus.id });
  }

  function renderTable() {
    text("Deck", `🂠 ${view?.deck_count ?? "—"}`);
    const discardBtn = byId("DiscardBtn");
    discardBtn.textContent = `🗑 ${view?.discard_count ?? 0}`;
    discardBtn.disabled = !view || !view.can_view_discard;
    discardBtn.dataset.aceOfSpadesTip = view && !view.can_view_discard
      ? (lang() === "zh" ? "困难与噩梦难度不能查看弃牌堆。" : "The discard pile is hidden on Hard and Nightmare.")
      : (lang() === "zh" ? "点击查看弃牌堆。" : "Tap to inspect the discard pile.");
    const renew = byId("RenewBtn");
    renew.disabled = !canAct("renew_deck");
    byId("Joker").classList.toggle("hidden", !view?.joker_in_play);
  }

  let previewText = "";
  function renderHandHead() {
    previewText = "";
    const head = byId("Preview");
    const own = ownHand();
    text("HandTitle", view?.mode === "coop"
      ? `${playerName(view.you)} · ${own.length} + 🤝 ${view.shared.length}`
      : `${lang() === "zh" ? "你的手牌" : "Your hand"} · ${own.length}`);
    if (!view) { head.textContent = "—"; return; }
    if (!selected.size) {
      head.textContent = lang() === "zh" ? "点牌选择" : "Tap cards to select";
      head.className = "ace-of-spades-preview";
      return;
    }
    if (preview?.ok) {
      const parts = preview.breakdown || {};
      const extras = [];
      if (parts.face) extras.push(`${lang() === "zh" ? "人头牌" : "Face"} +${parts.face}`);
      if (parts.ace) extras.push(`A +${parts.ace}`);
      if (parts.rank) extras.push(`${lang() === "zh" ? "点数" : "Rank"} +${parts.rank}`);
      if (parts.suit) extras.push(`${lang() === "zh" ? "花色" : "Suit"} +${parts.suit}`);
      if (parts.combo_bonus) extras.push(`${lang() === "zh" ? "牌型" : "Combo"} +${parts.combo_bonus}`);
      if (parts.flat) extras.push(`${lang() === "zh" ? "奖励" : "Bonus"} +${parts.flat}`);
      head.textContent = `${pick(COMBO_LABEL[preview.combo])} · ${preview.damage} ${lang() === "zh" ? "伤害" : "damage"}${extras.length ? ` (${extras.join(" · ")})` : ""}`;
      previewText = head.textContent.split(" (")[0];
      head.className = "ace-of-spades-preview is-ready";
    } else if (preview?.error) {
      head.textContent = lang() === "zh" ? "这组牌还不能打出" : "This selection cannot be played";
      head.className = "ace-of-spades-preview";
    } else {
      head.textContent = lang() === "zh" ? "计算中…" : "Calculating…";
      head.className = "ace-of-spades-preview";
    }
  }

  function renderHand() {
    const container = byId("Hand");
    container.replaceChildren();
    const shared = view?.mode === "coop" ? view.shared : [];
    for (const card of ownHand()) container.append(cardNode(card, { selectable: myTurn() }));
    for (const card of shared) container.append(cardNode(card, { selectable: myTurn(), shared: true }));
    const columns = window.innerWidth >= 600 ? 8 : 4;
    container.style.setProperty("--aos-rows", String(Math.max(1, Math.ceil((ownHand().length + shared.length) / columns))));
    renderHandHead();
  }

  function renderOverlay() {
    byId("Overlay").classList.remove("hidden");
    const turn = myTurn() && !pending;
    const need = discardLimit();
    const playable = turn && selected.size >= need && selected.size <= 5 && canAct("play_hand");
    const canDiscard = turn && selected.size > 0 && canAct("discard_draw");
    const zh = lang() === "zh";
    let label;
    if (!turn) label = zh ? "轮到你时点牌选择" : "Tap cards on your turn";
    else if (!selected.size) label = zh ? "选满 " + need + " 张打出一手牌" : "Pick " + need + " cards to play a hand";
    else if (selected.size < need) label = zh ? "已选 " + selected.size + " 张，再选 " + (need - selected.size) + " 张" : selected.size + " picked, " + (need - selected.size) + " more to play";
    else label = zh ? "已选 " + selected.size + " 张" : selected.size + " cards picked";
    if (previewText && selected.size >= need && window.innerWidth < 600) label = previewText;
    text("OverlayText", label);
    const play = byId("Play");
    play.disabled = !playable;
    play.textContent = preview?.ok
      ? "🔫 " + (zh ? "打出" : "Play") + " · " + preview.damage
      : "🔫 " + (zh ? "打出" : "Play");
    const discard = byId("Discard");
    discard.disabled = !canDiscard;
    discard.textContent = selected.size
      ? "🔄 " + (zh ? "弃牌重抽" : "Discard") + " (" + selected.size + ")"
      : "🔄 " + (zh ? "弃牌重抽" : "Discard");
  }

  function renderSummary() {
    const box = byId("Summary");
    const summary = view?.summary;
    box.classList.toggle("hidden", !summary);
    if (!summary) return;
    const title = byId("SummaryTitle");
    const body = byId("SummaryText");
    const next = byId("Next");
    if (view.phase === "game_over") {
      title.textContent = view.won
        ? (lang() === "zh" ? "🏆 胜利" : "🏆 Victory")
        : (lang() === "zh" ? "💀 失败" : "💀 Defeat");
      body.replaceChildren();
      const line = element("p", "", view.won
        ? (lang() === "zh" ? "Lord Overkill 倒下了。你用扑克牌赢下了这场复仇。" : "Lord Overkill is down. You won your revenge with a deck of cards.")
        : (lang() === "zh" ? `子弹用尽，${pick(summary.name)} 仍然站着。` : `Out of Hands, and ${pick(summary.name)} still stands.`));
      body.append(line);
      const table = element("ul", "ace-of-spades-records");
      view.records.forEach(record => {
        table.append(element("li", "", `${pick(record.name)} · ${record.life} ❤️ · ${lang() === "zh" ? "伤害" : "damage"} ${record.damage} · ${lang() === "zh" ? "子弹" : "hands"} ${record.hands}`));
      });
      if (!view.records.length) table.append(element("li", "", lang() === "zh" ? "没有击败任何敌人。" : "No enemy defeated."));
      body.append(table);
      const total = view.records.reduce((sum, record) => sum + record.damage, 0);
      body.append(element("p", "ace-of-spades-total", `${lang() === "zh" ? "击败" : "Defeated"} ${view.records.length} / ${view.total_rounds} · ${lang() === "zh" ? "总伤害" : "total damage"} ${total}`));
      next.classList.add("hidden");
      text("Ready", lang() === "zh" ? "用房间控制的 Reopen 再来一局。" : "Use Reopen in the room controls to play again.");
      return;
    }
    next.classList.remove("hidden");
    title.textContent = lang() === "zh" ? "对决胜利" : "Duel won";
    const nextEnemy = summary.next ? `${pick(summary.next.name)} (${summary.next.life} ❤️)` : "—";
    const bonusText = summary.bonus
      ? `${summary.bonus.timing === "permanent" ? "♾️" : "⚡"} ${pick(view.one_time.concat(view.permanent).find(entry => entry.id === summary.bonus.id)?.name)}`
      : (lang() === "zh" ? "无" : "none");
    body.textContent = `${lang() === "zh" ? "击败" : "Defeated"} ${pick(summary.name)} · ${lang() === "zh" ? "奖励" : "bonus"} ${bonusText} · ${lang() === "zh" ? "下一个" : "next"} ${nextEnemy}${summary.new_scene ? (lang() === "zh" ? " · 新场景，手牌与牌堆重洗" : " · new scene, hand and deck reshuffled") : ""}`;
    text("Ready", `${view.next_duel_ready.length} / ${view.players.length} ${lang() === "zh" ? "已确认" : "ready"}`);
    next.disabled = !canAct("next_duel");
    next.textContent = view.next_duel_ready.includes(view.you)
      ? (lang() === "zh" ? "已确认 ✓" : "Ready ✓")
      : (lang() === "zh" ? "下一场对决" : "Next Duel");
  }

  function renderLog() {
    text("LogBtn", `Log${view?.history.length ? ` (${view.history.length})` : ""}`);
  }

  function openLog() {
    openDialog("Log", body => {
    const log = element("ol", "ace-of-spades-log");
    const rows = [...(view?.history || [])].reverse();
    if (!rows.length) log.append(element("li", "", lang() === "zh" ? "还没有行动。" : "No actions yet."));
    rows.forEach(row => {
      let line = "";
      if (row.type === "hand") {
        line = `${playerName(row.player_id)}: ${row.cards.map(prettyLabel).join(" ")} → ${pick(COMBO_LABEL[row.combo])} · ${row.damage} ${lang() === "zh" ? "伤害" : "damage"}`;
        if (row.boss_blocked) line += lang() === "zh" ? "（未满足首领条件）" : " (boss condition unmet)";
      } else if (row.type === "discard") {
        line = `${playerName(row.player_id)}: ${lang() === "zh" ? "弃牌" : "discarded"} ${row.cards.map(prettyLabel).join(" ")}`;
      } else if (row.type === "renew") {
        line = `${playerName(row.player_id)}: ${lang() === "zh" ? "重整牌堆" : "renewed the deck"}`;
      } else if (row.type === "bonus") {
        const bonus = view.one_time.concat(view.permanent).find(entry => entry.id === row.bonus);
        line = `${playerName(row.player_id)}: ${lang() === "zh" ? "使用奖励" : "used bonus"} ${pick(bonus?.name) || row.bonus}`;
      }
      log.append(element("li", "", line));
    });
    body.append(log);
    });
  }

  function renderActions() {
    const turn = myTurn();
    document.getElementById("roomControlsPanel")?.classList.toggle("ace-of-spades-turn", Boolean(turn && socket.connected));
    panel.classList.toggle("is-your-turn", turn);
    if (!view) return;
    let status = lang() === "zh" ? "等待开始" : "Waiting to start";
    if (view.phase === "game_over") status = view.won ? (lang() === "zh" ? "已击败 Lord Overkill" : "Lord Overkill defeated") : (lang() === "zh" ? "本局结束" : "Game over");
    else if (view.phase === "summary") status = lang() === "zh" ? "等待确认下一场对决" : "Waiting for the next duel";
    else if (!socket.connected) status = lang() === "zh" ? "连接断开，请用 Reconnect 重连。" : "Connection lost. Use Reconnect to rejoin.";
    else if (pending) status = lang() === "zh" ? "正在发送…" : "Sending…";
    else if (turn) status = lang() === "zh" ? "轮到你行动" : "Your turn";
    else status = `${lang() === "zh" ? "等待" : "Waiting for"} ${playerName(view.current_turn)}`;
    text("Status", status);
    tip(byId("Status"), status);
    text("Round", `${lang() === "zh" ? "对决" : "Duel"} ${view.round_index} / ${view.total_rounds} · ${lang() === "zh" ? "场景" : "Scene"} ${view.scene} · ${pick(DIFFICULTY_LABEL[view.config.difficulty])}`);
    text("Hands", `🔫 ${view.hands_left}`);
    text("Discards", `🔄 ${view.discards_left}`);
    text("Queue", `💀 ${Math.max(0, view.enemies_left - 1)}`);
  }

  function syncViewport() {
    if (!panel.isConnected) return;
    const rect = panel.getBoundingClientRect();
    const shell = panel.closest(".container");
    const extra = shell ? Math.max(0, shell.getBoundingClientRect().bottom - rect.bottom) : 8;
    const available = Math.max(0, window.innerHeight - (rect.top + window.scrollY) - extra - 1);
    panel.style.setProperty("--aos-height", `${available}px`);
  }

  function render() {
    if (!view) return;
    syncViewport();
    renderEnemy();
    renderBonuses();
    renderTable();
    renderHand();
    renderOverlay();
    renderSummary();
    renderLog();
    renderActions();
  }

  function openDialog(title, build) {
    focusBeforeDialog = document.activeElement;
    text("DialogTitle", title);
    const body = byId("DialogBody");
    body.replaceChildren();
    build(body);
    if (!dialog.open) dialog.showModal();
  }

  function openDiscardViewer() {
    if (!view?.can_view_discard) return;
    openDialog(lang() === "zh" ? "弃牌堆" : "Discard pile", body => {
      const grid = element("div", "ace-of-spades-cards is-picker");
      if (!view.discard.length) body.append(element("p", "", lang() === "zh" ? "弃牌堆是空的。" : "The discard pile is empty."));
      view.discard.forEach(card => grid.append(cardNode(card)));
      body.append(grid);
    });
  }

  function openCardPicker(bonus) {
    const recover = bonus.effect === "recover";
    const limit = Number(bonus.params?.n || 1);
    const pool = recover ? view.discard : ownHand();
    const picks = new Set();
    openDialog(`${pick(bonus.name)} · ${pick(bonus.text)}`, body => {
      const grid = element("div", "ace-of-spades-cards is-picker");
      if (!pool.length) body.append(element("p", "", lang() === "zh" ? "没有可选的牌。" : "No cards to choose."));
      pool.forEach(card => {
        const node = cardNode(card);
        node.disabled = false;
        node.addEventListener("click", () => {
          if (picks.has(card.id)) picks.delete(card.id);
          else if (picks.size < limit) picks.add(card.id);
          grid.querySelectorAll(".ace-of-spades-card").forEach(item => item.classList.toggle("is-selected", picks.has(Number(item.dataset.cardId))));
          confirm.disabled = picks.size === 0;
        });
        grid.append(node);
      });
      body.append(grid);
      const confirm = element("button", "ace-of-spades-confirm", lang() === "zh" ? "确认" : "Confirm");
      confirm.type = "button";
      confirm.disabled = true;
      confirm.addEventListener("click", () => {
        dialog.close();
        dispatch({ type: "use_bonus", bonus: bonus.id, cards: [...picks] });
      });
      body.append(confirm);
    });
  }

  function openJokerPicker(bonus) {
    const options = view.one_time.filter(entry => entry.id !== bonus.id);
    let choice = null;
    openDialog(`${pick(bonus.name)} · ${pick(bonus.text)}`, body => {
      const list = element("div", "ace-of-spades-options");
      options.forEach(entry => {
        const button = element("button", "ace-of-spades-option", `⚡ ${pick(entry.name)} · ${pick(entry.text)}`);
        button.type = "button";
        button.addEventListener("click", () => {
          choice = entry.id;
          list.querySelectorAll(".ace-of-spades-option").forEach(item => item.classList.toggle("is-selected", item === button));
          confirm.disabled = false;
        });
        list.append(button);
      });
      body.append(list);
      const confirm = element("button", "ace-of-spades-confirm", lang() === "zh" ? "确认" : "Confirm");
      confirm.type = "button";
      confirm.disabled = true;
      confirm.addEventListener("click", () => {
        dialog.close();
        dispatch({ type: "use_bonus", bonus: bonus.id, discard_bonus: choice });
      });
      body.append(confirm);
    });
  }

  byId("Play").addEventListener("click", () => {
    if (!canAct("play_hand") || selected.size < discardLimit()) return;
    dispatch({ type: "play_hand", cards: [...selected], bonuses: [...handBonuses] });
  });
  byId("Discard").addEventListener("click", () => {
    if (!canAct("discard_draw") || !selected.size) return;
    dispatch({ type: "discard_draw", cards: [...selected] });
  });
  byId("RenewBtn").addEventListener("click", () => { if (canAct("renew_deck")) dispatch({ type: "renew_deck" }); });
  byId("DiscardBtn").addEventListener("click", openDiscardViewer);
  byId("LogBtn").addEventListener("click", openLog);
  byId("Next").addEventListener("click", () => { if (canAct("next_duel")) dispatch({ type: "next_duel" }); });
  byId("DialogClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  });
  dialog.addEventListener("close", () => { if (focusBeforeDialog?.isConnected) focusBeforeDialog.focus(); });
  panel.addEventListener("click", event => {
    if (event.target.closest("#aceOfSpadesHandSection, .ace-of-spades-chip, button, dialog")) return;
    clearSelection();
  });
  panel.addEventListener("pointerover", event => { if (event.pointerType === "mouse") showTip(event.target.closest("[data-ace-of-spades-tip]")); });
  panel.addEventListener("pointerout", event => { if (event.pointerType === "mouse") hideTip(); });
  panel.addEventListener("focusin", event => showTip(event.target.closest("[data-ace-of-spades-tip]")));
  panel.addEventListener("focusout", hideTip);
  panel.addEventListener("click", event => {
    const target = event.target.closest("[data-ace-of-spades-tip]");
    if (target) showTip(target, true); else hideTip();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.classList.contains("hidden")) { explainWidget?.exit(); hideTip(); }
  }, true);
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", () => { hideTip(); syncViewport(); render(); });
  window.addEventListener("blur", hideTip);
  document.addEventListener("obg:help-lang", () => render());

  function clearState() {
    view = null; pending = false; renderSignature = null;
    closeHint();
    selected = new Set(); handBonuses = new Set(); preview = null;
    clearTimeout(pendingTimer); clearTimeout(previewTimer);
    explainWidget?.exit(); hideTip();
    if (dialog.open) dialog.close();
    ["OneTime", "Permanent", "Hand"].forEach(suffix => byId(suffix).replaceChildren());
    byId("Summary").classList.add("hidden");
    byId("Enemy").classList.add("hidden");
    byId("Joker").classList.add("hidden");
    text("LogBtn", "Log");
    ["Round", "Hands", "Discards", "Queue", "Deck", "LifeValue", "Preview", "Ready"].forEach(suffix => text(suffix, "—"));
    byId("DiscardBtn").textContent = "🗑 —";
    text("Status", lang() === "zh" ? "等待开始" : "Waiting to start");
    renderActions();
  }

  function syncConfig(state) {
    const visible = state?.game_type === "ace_of_spades" && state.status === "lobby";
    configBox.classList.toggle("hidden", !visible);
    configBox.setAttribute("aria-hidden", String(!visible));
    if (state?.game_type !== "ace_of_spades") return;
    const signature = JSON.stringify([state.room_id, state.game_config]);
    if (signature !== configSignature) {
      byId("Difficulty").value = state.game_config?.difficulty || "normal";
      configSignature = signature;
    }
    if (visible && view) clearState();
  }

  window.getAceOfSpadesConfig = () => view && currentRoomState?.status !== "lobby"
    ? { ...view.config }
    : { difficulty: byId("Difficulty").value };
  window.renderAceOfSpadesGameState = data => {
    if (data?.view?.game_id !== "ace_of_spades" || currentGameType !== "ace_of_spades") return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const signature = JSON.stringify([data.room_id, data.view.round_index, data.view.hands_left, data.view.discards_left, data.view.deck_count, data.view.history.length, data.view.next_duel_ready, data.view.you, data.view.phase]);
    if (signature !== renderSignature) {
      pending = false;
      clearTimeout(pendingTimer);
      selected = new Set(); handBonuses = new Set(); preview = null;
      hideTip();
    }
    renderSignature = signature;
    view = data.view;
    render();
    if (hintDialog?.open) { requestHintData(); renderHint(); }
  };
  window.clearAceOfSpadesState = clearState;
  window.showAceOfSpadesHeaderActions = visible => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) { clearState(); configBox.classList.add("hidden"); configBox.setAttribute("aria-hidden", "true"); }
    else if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
  };

  function onPreview(data) {
    if (!data || (typeof roomId !== "undefined" && data.room_id !== roomId)) return;
    if (typeof data.request_id === "string" && data.request_id.indexOf("hint-") === 0) { onHint(data); return; }
    if (data.request_id !== previewSeq) return;
    preview = data.preview;
    renderHand();
    renderOverlay();
  }

  function sync() {
    socket.on("room:state", syncConfig);
    socket.on("game:preview", onPreview);
    socket.on("system:error", () => { pending = false; clearTimeout(pendingTimer); renderActions(); });
    socket.on("disconnect", () => { pending = false; clearTimeout(pendingTimer); renderActions(); hideTip(); });
    socket.on("connect", renderActions);
    if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "ace_of_spades") window.renderAceOfSpadesGameState(lastGameStatePayload);
  }

  // ---- Hint ---------------------------------------------------------------
  let hintDialog = null;
  let hintReturnFocus = null;
  let hintSeq = 0;
  let hintData = null;
  let hintWaiting = false;

  function escapeHtml(value) {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value == null ? "" : value).replace(/[&<>"']/g, ch => map[ch]);
  }
  function hintLabel(label) { return label === "Joker" ? "🃏" : prettyLabel(label); }
  function hintCards(option) { return option.labels.map(hintLabel).join(" "); }
  function hintCombo(option) { return pick(COMBO_LABEL[option.combo]) + " · " + option.damage; }
  function hintBonusName(id) {
    const entry = (view?.one_time || []).find(item => item.id === id);
    return "⚡ " + (entry ? pick(entry.name) : id);
  }
  function hintSection(title, body) {
    return '<section class="obg-help-section"><h3>' + escapeHtml(title) + "</h3>" + body + "</section>";
  }
  function hintSelectButton(cardIds, bonusIds, label) {
    if (!cardIds.length || !label) return "";
    return '<button type="button" class="ace-of-spades-hint-select" data-aos-hint-cards="'
      + escapeHtml(cardIds.join(",")) + '" data-aos-hint-bonuses="' + escapeHtml((bonusIds || []).join(","))
      + '">' + escapeHtml(label) + "</button>";
  }
  function hintDropCards() {
    const limit = discardLimit();
    return (hintData?.drop || []).slice(0, limit).map(entry => entry.id)
      .filter(id => availableCards().some(card => card.id === id));
  }
  function hintDropLabels(ids) {
    return ids.map(id => {
      const entry = (hintData?.drop || []).find(item => item.id === id);
      return entry ? hintLabel(entry.label) : "";
    }).filter(Boolean).join(" ");
  }
  function hintKeepLabels() {
    return (hintData?.keep || []).map(id => {
      const card = availableCards().find(item => item.id === id);
      return card ? cardName(card) : "";
    }).filter(Boolean).join(" ");
  }

  function hintNowSection() {
    const zh = lang() === "zh";
    let action;
    if (!view) {
      action = zh ? "游戏还没有开始。在 Room Control 里点 Start。" : "The game has not started yet. Use Start in Room Control.";
    } else if (view.phase === "game_over") {
      action = view.won
        ? (zh ? "你已经击败 Lord Overkill，本局结束。可以在 Room Control 里用 Reopen 再来一局。" : "You defeated Lord Overkill and the run is over. Use Reopen in Room Control to play again.")
        : (zh ? "子弹用尽，本局结束。可以在 Room Control 里用 Reopen 再来一局。" : "You ran out of Hands and the run is over. Use Reopen in Room Control to play again.");
    } else if (view.phase === "summary") {
      action = view.next_duel_ready.includes(view.you)
        ? (zh ? "你已经确认了结果，等其他玩家确认后开始下一场对决。" : "You confirmed the result. The next duel starts once the others confirm.")
        : (zh ? "点 Next Duel 确认上一场的结果，然后开始下一场对决。" : "Tap Next Duel to confirm the result of the last duel and start the next one.");
    } else if (view.current_turn !== view.you) {
      action = zh
        ? "现在轮到 " + playerName(view.current_turn) + " 行动。你可以先看局势，轮到你再出牌。"
        : "It is " + playerName(view.current_turn) + "'s turn. Read the table and play when it is your turn.";
    } else {
      const easy = view.config.difficulty === "easy";
      const parts = [zh
        ? "打出一手牌：选 " + (easy ? "1 到 5" : "5") + " 张，消耗 1 发子弹（🔫 还剩 " + view.hands_left + "）。"
        : "Play a hand: pick " + (easy ? "1 to 5" : "5") + " cards and spend 1 Hand (🔫 " + view.hands_left + " left)."];
      if (view.legal_actions.includes("discard_draw")) {
        parts.push(zh
          ? "弃牌重抽：弃掉最多 " + discardLimit() + " 张并补满手牌，消耗 1 次装填（🔄 还剩 " + view.discards_left + "）。"
          : "Discard & Draw: throw up to " + discardLimit() + " cards, draw back up and spend 1 Discard (🔄 " + view.discards_left + " left).");
      }
      if (view.legal_actions.includes("renew_deck")) {
        parts.push(zh
          ? "重整牌堆 ♻️：把弃牌堆洗回牌堆，消耗 1 次装填。"
          : "Renew deck ♻️: shuffle the discard pile back into the deck and spend 1 Discard.");
      }
      const usable = (view.one_time || []).filter(bonus => bonus.timing === "hand" || bonus.usable);
      if (usable.length) {
        parts.push(zh
          ? "一次性奖励 ⚡：" + usable.map(bonus => pick(bonus.name)).join("、") + "。"
          : "One-time bonuses ⚡: " + usable.map(bonus => pick(bonus.name)).join(", ") + ".");
      }
      action = parts.join(" ");
    }
    return hintSection(zh ? "现在可以做什么" : "What you can do now", "<p>" + escapeHtml(action) + "</p>");
  }

  function hintSituationSection() {
    const zh = lang() === "zh";
    if (!view || !view.enemy) return "";
    const enemy = view.enemy;
    const needPerHand = view.hands_left > 0 ? Math.ceil(enemy.life / view.hands_left) : enemy.life;
    const items = [];
    items.push(zh
      ? "敌人：" + pick(enemy.name) + "，生命 " + enemy.life + " / " + enemy.max_life + (enemy.penalty ? "，惩罚：" + pick(enemy.penalty) : "") + "。"
      : "Enemy: " + pick(enemy.name) + ", life " + enemy.life + " / " + enemy.max_life + (enemy.penalty ? ", penalty: " + pick(enemy.penalty) : "") + ".");
    items.push(zh
      ? "子弹 🔫 " + view.hands_left + "，装填 🔄 " + view.discards_left + "：平均每手要打 " + needPerHand + " 伤害才能打完。"
      : "Hands 🔫 " + view.hands_left + ", Discards 🔄 " + view.discards_left + ": you need about " + needPerHand + " damage per hand to finish it.");
    if (hintWaiting) {
      items.push(zh ? "正在计算你手里能打出的最强牌型…" : "Working out the best hands in your cards…");
    } else if (hintData?.best) {
      const best = hintData.best;
      items.push(zh
        ? "现在最强的一手：" + hintCombo(best) + "（" + hintCards(best) + "）" + (best.bonus_ids.length ? "，要先点亮 " + best.bonus_ids.map(hintBonusName).join(" + ") : "") + (best.finisher ? "，可以直接击败敌人。" : best.blocked ? "，但首领条件还没满足。" : "。")
        : "Best hand right now: " + hintCombo(best) + " (" + hintCards(best) + ")" + (best.bonus_ids.length ? ", after adding " + best.bonus_ids.map(hintBonusName).join(" + ") : "") + (best.finisher ? ", which defeats the enemy." : best.blocked ? ", but the boss condition is not met." : "."));
      if (best.bonus_ids.length && hintData.best_plain) {
        items.push(zh
          ? "不用奖励的话，最强只有 " + hintCombo(hintData.best_plain) + "。"
          : "Without a bonus the best hand is only " + hintCombo(hintData.best_plain) + ".");
      }
    }
    items.push(zh
      ? "牌堆 🂠 " + view.deck_count + " 张，弃牌堆 🗑 " + view.discard_count + " 张" + (view.can_view_discard ? "（可以点开查看）。" : "（这个难度不能查看）。")
      : "Deck 🂠 " + view.deck_count + " cards, discard pile 🗑 " + view.discard_count + (view.can_view_discard ? " (you may inspect it)." : " (hidden on this difficulty)."));
    if (enemy.condition) items.push(zh ? "首领条件 ♠️：" + pick(enemy.condition) : "Boss condition ♠️: " + pick(enemy.condition));
    if (enemy.bonus) {
      items.push(zh
        ? "击败后的奖励：" + (enemy.bonus_timing === "permanent" ? "♾️ " : "⚡ ") + pick(enemy.bonus)
        : "Reward for defeating it: " + (enemy.bonus_timing === "permanent" ? "♾️ " : "⚡ ") + pick(enemy.bonus));
    }
    return hintSection(zh ? "当前局势" : "Where you stand", "<ul>" + items.map(item => "<li>" + escapeHtml(item) + "</li>").join("") + "</ul>");
  }

  function hintPriorityList() {
    const zh = lang() === "zh";
    const list = [];
    const enemy = view.enemy;
    const life = enemy.life;
    const hands = view.hands_left;
    const discards = view.discards_left;
    const needPerHand = hands > 0 ? Math.ceil(life / hands) : life;
    const best = hintData?.best;
    const plain = hintData?.best_plain;
    const condition = hintData?.condition;
    const extras = hintData?.extras || {};
    const instant = (view.one_time || []).filter(bonus => bonus.timing === "instant" && bonus.usable);
    const playLabel = zh ? "选中这几张" : "Select these cards";
    const discardLabel = zh ? "选中要弃的牌" : "Select the discards";
    if (!best) return list;

    if (best.finisher) {
      list.push({
        title: zh ? "打出这一手，直接击败 " + pick(enemy.name) : "Play this hand and defeat " + pick(enemy.name),
        why: zh
          ? hintCombo(best) + "（" + hintCards(best) + "）" + (best.bonus_ids.length ? "，先点亮 " + best.bonus_ids.map(hintBonusName).join(" + ") : "") + "，伤害已经盖过它的 " + life + " 点生命，剩下的 " + hands + " 发子弹不用再花。"
          : hintCombo(best) + " (" + hintCards(best) + ")" + (best.bonus_ids.length ? " after adding " + best.bonus_ids.map(hintBonusName).join(" + ") : "") + " already covers its " + life + " life, so the other " + hands + " Hands stay unspent.",
        cards: best.cards,
        bonuses: best.bonus_ids,
        button: playLabel
      });
      const spare = instant.filter(bonus => ["hands_plus", "recharge_plus", "draw", "joker_to_hand"].includes(bonus.effect));
      if (spare.length) {
        list.push({
          title: zh ? "把 " + spare.map(bonus => "⚡ " + pick(bonus.name)).join("、") + " 留到下一场" : "Keep " + spare.map(bonus => "⚡ " + pick(bonus.name)).join(", ") + " for the next duel",
          why: zh ? "这一手已经能击败敌人，对决立刻结束，现在用掉它们就浪费了。" : "This hand already defeats the enemy and the duel ends at once, so using them now would waste them."
        });
      }
      return list;
    }

    if (condition && condition.kind === "ace_of_spades_once" && !condition.seen) {
      if (condition.best) {
        list.push({
          title: zh ? "先打出含 ♠️A 的牌型，解锁首领条件" : "Play a combination with ♠️A first to unlock the boss",
          why: zh
            ? "条件没满足之前，够击败他的伤害会被挡下（只结算到生命 1）。这一手含 ♠️A，" + hintCombo(condition.best) + "（" + hintCards(condition.best) + "），打完之后他就可以被击败。"
            : "Until the condition is met, damage that would defeat him is blocked and only lands down to 1 life. This hand contains ♠️A and deals " + hintCombo(condition.best) + " (" + hintCards(condition.best) + "), after which he can be defeated.",
          cards: condition.best.cards,
          bonuses: condition.best.bonus_ids,
          button: playLabel
        });
      } else {
        const dropIds = hintDropCards();
        list.push({
          title: zh ? "用装填换牌去找 ♠️A" : "Spend a Discard to dig for ♠️A",
          why: zh
            ? "首领条件要求至少有一手牌的牌型里含 ♠️A，你手里现在没有；条件没满足之前他不会被击败。"
            : "The boss only falls after one of your combinations contains ♠️A, and you do not hold it right now.",
          cards: dropIds,
          bonuses: [],
          button: discards > 0 && dropIds.length ? discardLabel : ""
        });
      }
    } else if (condition && condition.kind !== "ace_of_spades_once") {
      const natural = condition.kind === "ace_of_spades_final_natural";
      if (condition.ace_option) {
        list.push({
          title: zh ? "把生命压到 " + condition.ace_option.damage + " 以下，再用含 ♠️A 的那手收尾" : "Bring his life to " + condition.ace_option.damage + " or less, then finish with the ♠️A hand",
          why: zh
            ? "击败他的最后一手，牌型里必须有" + (natural ? "真正的 ♠️A" : " ♠️A（小丑牌可以代替）") + "。含 ♠️A 的最强一手是 " + hintCombo(condition.ace_option) + "，所以先把生命打到这个数以下，并且不要把 ♠️A 弃掉。"
            : "The hand that defeats him must contain " + (natural ? "the real ♠️A" : "♠️A (the Joker may stand in)") + ". Your best ♠️A hand deals " + hintCombo(condition.ace_option) + ", so bring his life below that first and never discard ♠️A."
        });
      } else {
        const dropIds = hintDropCards();
        list.push({
          title: zh ? "现在手里没有能收尾的 ♠️A" : "You hold no ♠️A to finish him with",
          why: zh
            ? "最后一手必须含" + (natural ? "真正的 ♠️A" : " ♠️A 或小丑牌") + "，而你现在没有；用装填换牌去找，同时把生命压低。"
            : "The finishing hand needs " + (natural ? "the real ♠️A" : "♠️A or the Joker") + " and you have neither, so spend Discards to dig for it while you keep his life low.",
          cards: dropIds,
          bonuses: [],
          button: discards > 0 && dropIds.length ? discardLabel : ""
        });
      }
    }

    const free = [];
    const optional = [];
    const needMore = best.damage < needPerHand;
    for (const bonus of instant) {
      const n = Number(bonus.params?.n || 1);
      const name = pick(bonus.name);
      if (bonus.effect === "hands_plus") {
        free.push({
          title: zh ? "先用 ⚡ " + name + "：子弹 +" + n : "Use ⚡ " + name + " first: Hands +" + n,
          why: zh
            ? "使用它没有任何代价。子弹从 " + hands + " 变成 " + (hands + n) + "，每手需要的伤害从 " + needPerHand + " 降到 " + Math.ceil(life / (hands + n)) + "。"
            : "It costs nothing. Your Hands go from " + hands + " to " + (hands + n) + ", so the damage you need per hand drops from " + needPerHand + " to " + Math.ceil(life / (hands + n)) + "."
        });
      } else if (bonus.effect === "recharge_plus" && discards === 0) {
        free.push({
          title: zh ? "先用 ⚡ " + name + "：装填 +" + n : "Use ⚡ " + name + " first: Discards +" + n,
          why: zh
            ? "你现在没有装填，弃不了牌；多 " + n + " 次装填就能换牌去找更大的牌型。"
            : "You have no Discards left, so you cannot dig. " + n + " more Discard lets you swap cards for a bigger hand."
        });
      } else if (bonus.effect === "draw") {
        (needMore ? free : optional).push({
          title: zh ? "可以先用 ⚡ " + name + "：多抽 " + n + " 张" : "You can use ⚡ " + name + " first: draw " + n + " more",
          why: zh
            ? "多拿 " + n + " 张牌只会多出牌型可选，不会让现在的牌变差。"
            : "Extra cards only add options, they never make the hand you hold worse."
        });
      } else if (bonus.effect === "joker_to_hand" && extras.joker_to_hand) {
        const joker = extras.joker_to_hand;
        (needMore || joker.finisher ? free : optional).push({
          title: zh ? "可以先用 ⚡ " + name + "：小丑牌到手" : "You can use ⚡ " + name + " first: take the Joker",
          why: zh
            ? "小丑牌是万能牌，最强一手从 " + (plain ? plain.damage : 0) + " 伤害变成 " + joker.damage + " 伤害" + (joker.finisher ? "，而且可以直接击败敌人。" : "。")
            : "The Joker is wild, so your best hand goes from " + (plain ? plain.damage : 0) + " to " + joker.damage + " damage" + (joker.finisher ? " and defeats the enemy." : ".")
        });
      } else if (bonus.effect === "recover" && extras.recover?.picks?.length) {
        const top = extras.recover.picks[0];
        (needMore || top.finisher ? free : optional).push({
          title: zh ? "用 ⚡ " + name + " 从弃牌堆拿回 " + hintLabel(top.label) : "Use ⚡ " + name + " to take " + hintLabel(top.label) + " back from the discard pile",
          why: zh
            ? "拿回它之后最强一手是 " + top.damage + " 伤害（现在是 " + (plain ? plain.damage : 0) + "）" + (top.finisher ? "，而且可以直接击败敌人。" : "。")
            : "With it back your best hand deals " + top.damage + " damage (now " + (plain ? plain.damage : 0) + ")" + (top.finisher ? " and defeats the enemy." : ".")
        });
      } else if (bonus.effect === "joker_to_deck") {
        optional.push({
          title: zh ? "可选：⚡ " + name + " 把小丑牌洗进牌堆" : "Optional: ⚡ " + name + " shuffles the Joker into the deck",
          why: zh
            ? "它要先弃掉你另一张一次性奖励，而且小丑牌不一定马上抽到；只有另一张奖励已经没用时才值得。"
            : "It discards another one-time bonus and the Joker may not show up soon, so only use it when the other bonus is dead weight."
        });
      }
    }
    list.push(...free);

    if (best.damage >= needPerHand) {
      list.push({
        title: zh ? "打出最强的一手：" + hintCombo(best) : "Play your best hand: " + hintCombo(best),
        why: zh
          ? "敌人还有 " + life + " 点生命、你只剩 " + hands + " 发子弹，平均每手要 " + needPerHand + " 伤害，这一手已经达标。" + (best.bonus_ids.length ? "出牌前先点亮 " + best.bonus_ids.map(hintBonusName).join(" + ") + "。" : "")
          : "The enemy has " + life + " life and you have " + hands + " Hands, so you need " + needPerHand + " damage per hand and this one reaches it." + (best.bonus_ids.length ? " Add " + best.bonus_ids.map(hintBonusName).join(" + ") + " before you play." : ""),
        cards: best.cards,
        bonuses: best.bonus_ids,
        button: playLabel
      });
    } else if (discards > 0 && view.deck_count > 0) {
      const dropIds = hintDropCards();
      list.push({
        title: zh ? "先弃牌换牌，别急着出牌" : "Discard and draw instead of playing now",
        why: zh
          ? "最强的一手只有 " + best.damage + " 伤害，而每手需要 " + needPerHand + "，照这样打不赢。弃掉不在牌型里的 " + dropIds.length + " 张（" + hintDropLabels(dropIds) + "），留下 " + hintKeepLabels() + "，再抽新的来凑更大的牌型。"
          : "Your best hand deals only " + best.damage + " while you need " + needPerHand + " per hand, so playing now loses. Throw the " + dropIds.length + " cards outside your combination (" + hintDropLabels(dropIds) + "), keep " + hintKeepLabels() + " and draw for something bigger.",
        cards: dropIds,
        bonuses: [],
        button: dropIds.length ? discardLabel : ""
      });
    } else if (discards > 0) {
      list.push({
        title: zh ? "先重整牌堆 ♻️" : "Renew the deck ♻️ first",
        why: zh
          ? "牌堆已经抽空，弃牌也补不到新牌；重整之后才有牌可抽。"
          : "The deck is empty, so discarding would not draw anything. Renew it first."
      });
    } else {
      list.push({
        title: zh ? "只能打出最强的一手" : "Play your best hand, there is no other option",
        why: zh
          ? "已经没有装填，换不了牌。打出 " + best.damage + " 伤害，把生命压到 " + Math.max(0, life - best.damage) + "。"
          : "You have no Discards left, so play: " + best.damage + " damage brings it down to " + Math.max(0, life - best.damage) + " life.",
        cards: best.cards,
        bonuses: best.bonus_ids,
        button: playLabel
      });
    }

    list.push(...optional);

    for (const entry of hintData.gains || []) {
      const name = hintBonusName(entry.id);
      if (entry.gain <= 0) {
        list.push({
          title: zh ? name + " 现在用不上" : name + " does nothing right now",
          why: zh
            ? "加上它最强的一手还是 " + entry.damage + " 伤害，留到它能放大牌型时再用。"
            : "Adding it still gives only " + entry.damage + " damage, so save it for a hand it can improve."
        });
      } else if (!best.bonus_ids.includes(entry.id)) {
        list.push({
          title: zh ? "可选：点亮 " + name + "，这一手多 " + entry.gain + " 伤害" : "Optional: add " + name + " for +" + entry.gain + " damage",
          why: zh
            ? "这一手从 " + (plain ? plain.damage : 0) + " 变成 " + entry.damage + " 伤害。它用掉就没了，只在能省下一手牌时才值得。"
            : "It turns this hand from " + (plain ? plain.damage : 0) + " into " + entry.damage + " damage. It is gone once used, so spend it when it saves a Hand."
        });
      }
    }
    return list;
  }

  function hintPrioritiesSection() {
    const zh = lang() === "zh";
    if (!view || view.phase !== "playing" || view.current_turn !== view.you || !view.enemy) return "";
    if (hintWaiting) {
      return hintSection(zh ? "优先级" : "Priorities", "<p>" + escapeHtml(zh ? "正在计算…" : "Calculating…") + "</p>");
    }
    const list = hintPriorityList();
    if (!list.length) {
      return hintSection(zh ? "优先级" : "Priorities", "<p>" + escapeHtml(zh ? "现在没有可以建议的行动。" : "No suggestion right now.") + "</p>");
    }
    const rows = list.map(item => {
      const button = hintSelectButton(item.cards || [], item.bonuses || [], item.button || "");
      return "<li><strong>" + escapeHtml(item.title) + "</strong><p>" + escapeHtml(item.why) + "</p>" + button + "</li>";
    });
    return hintSection(zh ? "优先级" : "Priorities", "<ol>" + rows.join("") + "</ol>");
  }

  function hintNotesSection() {
    const zh = lang() === "zh";
    const notes = [zh
      ? "提示只用你现在看得到的信息：你的手牌、公共牌、敌人和计数盘。它不会偷看牌堆，也不会替你出牌。"
      : "Hints use only what you can see: your hand, the shared cards, the enemy and the dials. They never peek at the deck and never play for you."];
    if (view && !view.can_view_discard) {
      notes.push(zh ? "这个难度不能查看弃牌堆，所以提示也不会用它。" : "The discard pile is hidden on this difficulty, so hints do not use it either.");
    }
    return hintSection(zh ? "说明" : "Notes", "<ul>" + notes.map(note => "<li>" + escapeHtml(note) + "</li>").join("") + "</ul>");
  }

  function hintContent() {
    return hintNowSection() + hintSituationSection() + hintPrioritiesSection() + hintNotesSection();
  }

  function renderHint() {
    if (!hintDialog) return;
    const language = lang();
    hintDialog.querySelector(".obg-help-body").innerHTML = hintContent();
    hintDialog.querySelector(".obg-help-body").lang = language === "zh" ? "zh-CN" : "en";
    hintDialog.querySelectorAll("[data-obg-help-lang]").forEach(button => {
      const on = button.dataset.obgHelpLang === language;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-pressed", String(on));
    });
  }

  function requestHintData() {
    hintSeq += 1;
    hintData = null;
    hintWaiting = false;
    if (!view || view.phase !== "playing" || view.current_turn !== view.you) return;
    if (typeof roomId === "undefined" || !socket.connected) return;
    hintWaiting = true;
    socket.emit("game:preview", { room_id: roomId, request_id: "hint-" + hintSeq, action: { type: "hint" } });
  }

  function onHint(data) {
    if (data.request_id !== "hint-" + hintSeq) return;
    hintWaiting = false;
    hintData = data.preview && data.preview.kind === "hint" ? data.preview : null;
    if (hintDialog?.open) renderHint();
  }

  function applyHintSelection(cardIds, bonusIds) {
    if (!myTurn() || pending) return;
    const available = new Set(availableCards().map(card => card.id));
    selected = new Set(cardIds.filter(id => available.has(id)).slice(0, 5));
    handBonuses = new Set((bonusIds || []).filter(id => (view.one_time || []).some(bonus => bonus.id === id && bonus.timing === "hand")));
    preview = null;
    renderBonuses();
    renderHand();
    renderOverlay();
    requestPreview();
  }

  function openHint() {
    hintReturnFocus = document.activeElement;
    if (!hintDialog) {
      hintDialog = document.createElement("dialog");
      hintDialog.className = "obg-help-dialog obg-help-compact ace-of-spades-hint-dialog";
      hintDialog.innerHTML = '<div class="obg-help-head"><strong class="obg-help-title">Hint</strong>'
        + '<div class="obg-help-lang" role="group" aria-label="Language"><button type="button" data-obg-help-lang="zh">中</button><button type="button" data-obg-help-lang="en">英</button></div>'
        + '<button type="button" class="obg-help-close">Close</button></div>'
        + '<div class="obg-help-content"><div class="obg-help-body"></div></div>';
      hintDialog.addEventListener("click", event => {
        if (event.target.closest(".obg-help-close")) { hintDialog.close(); return; }
        const language = event.target.closest("[data-obg-help-lang]");
        if (language && typeof window.obgHelpSetLang === "function") {
          window.obgHelpSetLang(language.dataset.obgHelpLang);
          renderHint();
          return;
        }
        const choose = event.target.closest("[data-aos-hint-cards]");
        if (choose) {
          const ids = (choose.dataset.aosHintCards || "").split(",").filter(Boolean).map(Number);
          const bonusIds = (choose.dataset.aosHintBonuses || "").split(",").filter(Boolean);
          hintDialog.close();
          applyHintSelection(ids, bonusIds);
          return;
        }
        if (event.target === hintDialog) {
          const box = hintDialog.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) hintDialog.close();
        }
      });
      hintDialog.addEventListener("close", () => { if (hintReturnFocus?.isConnected) hintReturnFocus.focus(); });
      document.body.appendChild(hintDialog);
      document.addEventListener("obg:help-lang", () => { if (hintDialog.open) renderHint(); });
    }
    requestHintData();
    renderHint();
    if (!hintDialog.open) hintDialog.showModal();
  }

  function closeHint() { if (hintDialog?.open) hintDialog.close(); }

  byId("HintBtn")?.addEventListener("click", () => { explainWidget?.exit(); hideTip(); openHint(); });

  initHelpExplain();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
