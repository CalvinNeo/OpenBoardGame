/* Forest Shuffle (森森不息) table UI.
 *
 * In-place play: tap a hand card to open its tray, tap other hand cards to pay,
 * tap clearing cards or the deck to build a draw. Every action is confirmed
 * next to the card it applies to, so there is no separate action console.
 */
(function () {
  "use strict";

  var GAME_ID = "forest_shuffle";
  var SIDES = ["top", "right", "bottom", "left"];
  var SIDE_ICON = { top: "⬆️", right: "➡️", bottom: "⬇️", left: "⬅️" };
  var TAG_ICON = {
    tree: "🌳", bird: "🐦", butterfly: "🦋", bat: "🦇", pawed: "🐾", deer: "🦌",
    cloven: "🦌", hare: "🐇", insect: "🐞", plant: "🌿", mushroom: "🍄", amphibian: "🐸"
  };
  var TREE_ICON = {
    beech: "🌳", birch: "🍃", douglas_fir: "🌲", horse_chestnut: "🌰",
    linden_tree: "🌿", oak: "🍂", silver_fir: "🎄", sycamore: "🍁"
  };
  var MARKERS = ["●", "▲", "■", "◆", "★"];
  var PLAYER_COLORS = ["#2f6b3c", "#b45309", "#1d4ed8", "#9333ea", "#be123c"];

  var NAME_EN = {
    beech: "Beech", birch: "Birch", douglas_fir: "Douglas Fir", horse_chestnut: "Horse Chestnut",
    linden_tree: "Linden Tree", oak: "Oak", silver_fir: "Silver Fir", sycamore: "Sycamore",
    camberwell_beauty: "Camberwell Beauty", large_tortoiseshell: "Large Tortoiseshell",
    peacock_butterfly: "Peacock Butterfly", purple_emperor: "Purple Emperor",
    silver_washed_fritillary: "Silver-Washed Fritillary", bullfinch: "Bullfinch", chaffinch: "Chaffinch",
    eurasian_jay: "Eurasian Jay", goshawk: "Goshawk", great_spotted_woodpecker: "Great Spotted Woodpecker",
    red_squirrel: "Red Squirrel", tawny_owl: "Tawny Owl", chanterelle: "Chanterelle",
    fly_agaric: "Fly Agaric", parasol_mushroom: "Parasol Mushroom", penny_bun: "Penny Bun",
    common_toad: "Common Toad", blackberries: "Blackberries", fireflies: "Fireflies",
    fire_salamander: "Fire Salamander", hedgehog: "Hedgehog", mole: "Mole", moss: "Moss",
    pond_turtle: "Pond Turtle", stag_beetle: "Stag Beetle", tree_ferns: "Tree Ferns",
    tree_frog: "Tree Frog", wild_strawberries: "Wild Strawberries", wood_ant: "Wood Ant",
    barbastelle_bat: "Barbastelle Bat", bechsteins_bat: "Bechstein\u0027s Bat",
    brown_long_eared_bat: "Brown Long-Eared Bat", greater_horseshoe_bat: "Greater Horseshoe Bat",
    european_hare: "European Hare", beech_marten: "Beech Marten", brown_bear: "Brown Bear",
    european_badger: "European Badger", european_fat_dormouse: "European Fat Dormouse",
    fallow_deer: "Fallow Deer", gnat: "Gnat", lynx: "Lynx", raccoon: "Raccoon", red_deer: "Red Deer",
    red_fox: "Red Fox", roe_deer: "Roe Deer", squeaker: "Squeaker",
    violet_carpenter_bee: "Violet Carpenter Bee", wild_boar: "Wild Boar", wolf: "Wolf",
    sapling: "Tree Sapling", cave: "Cave"
  };

  var NAME_ZH = {
    beech: "山毛榉", birch: "桦树", douglas_fir: "花旗松", horse_chestnut: "七叶树",
    linden_tree: "椴树", oak: "橡树", silver_fir: "银冷杉", sycamore: "悬铃木",
    camberwell_beauty: "黄缘蛱蝶", large_tortoiseshell: "大蛱蝶", peacock_butterfly: "孔雀蛱蝶",
    purple_emperor: "紫闪蛱蝶", silver_washed_fritillary: "银洗豹蛱蝶", bullfinch: "红腹灰雀",
    chaffinch: "苍头燕雀", eurasian_jay: "松鸦", goshawk: "苍鹰", great_spotted_woodpecker: "大斑啄木鸟",
    red_squirrel: "红松鼠", tawny_owl: "灰林鸮", chanterelle: "鸡油菌", fly_agaric: "毒蝇伞",
    parasol_mushroom: "高大环柄菇", penny_bun: "牛肝菌", common_toad: "普通蟾蜍", blackberries: "黑莓",
    fireflies: "萤火虫", fire_salamander: "火蝾螈", hedgehog: "刺猬", mole: "鼹鼠", moss: "苔藓",
    pond_turtle: "泽龟", stag_beetle: "锹形虫", tree_ferns: "树蕨", tree_frog: "树蛙",
    wild_strawberries: "野草莓", wood_ant: "木蚁", barbastelle_bat: "宽耳蝠", bechsteins_bat: "贝希斯坦蝙蝠",
    brown_long_eared_bat: "褐大耳蝠", greater_horseshoe_bat: "大菊头蝠", european_hare: "欧洲野兔",
    beech_marten: "石貂", brown_bear: "棕熊", european_badger: "欧洲獾", european_fat_dormouse: "欧洲睡鼠",
    fallow_deer: "黇鹿", gnat: "蚋", lynx: "猞猁", raccoon: "浣熊", red_deer: "马鹿", red_fox: "赤狐",
    roe_deer: "狍", squeaker: "小野猪", violet_carpenter_bee: "紫木蜂", wild_boar: "野猪", wolf: "狼",
    sapling: "树苗", cave: "洞穴"
  };

  var TAG_LABEL = {
    en: {
      tree: "tree", bird: "bird", butterfly: "butterfly", bat: "bat", pawed: "pawed animal",
      deer: "deer", cloven: "cloven-hoofed", hare: "hare", insect: "insect", plant: "plant",
      mushroom: "mushroom", amphibian: "amphibian"
    },
    zh: {
      tree: "树木", bird: "鸟类", butterfly: "蝴蝶", bat: "蝙蝠", pawed: "有爪动物",
      deer: "鹿类", cloven: "偶蹄动物", hare: "野兔", insect: "昆虫", plant: "植物",
      mushroom: "蘑菇", amphibian: "两栖动物"
    }
  };

  var SIDE_LABEL = {
    en: { top: "Top", right: "Right", bottom: "Bottom", left: "Left" },
    zh: { top: "上", right: "右", bottom: "下", left: "左" }
  };

  var SIDE_PLACE = {
    en: {
      top: "goes on top of a tree", bottom: "goes under a tree",
      left: "goes on the left side of a tree", right: "goes on the right side of a tree"
    },
    zh: {
      top: "放在树的上方位置", bottom: "放在树的下方位置",
      left: "放在树的左侧位置", right: "放在树的右侧位置"
    }
  };

  var COPY = {
    en: {
      forest: "Forest", clearing: "Clearing", hand: "Your hand", you: "You", players: "players",
      yourTurn: "Your turn", waitingTurn: "{name} is playing", gameOver: "Game over", turnNo: "Turn",
      promptChoose: "Draw {n} card(s) or play 1 card.",
      promptFull: "Your hand is full (10). Play a card.",
      promptWait: "Waiting for {name}.",
      promptFree: "Free play: place a matching card or finish.",
      promptRaccoon: "Raccoon: tap cards to tuck under your cave, then confirm.",
      promptOver: "Confirm the results when everyone is ready.",
      draw: "Draw", take: "Take", paying: "Paying", playing: "Playing", tucked: "In cave",
      finish: "Finish", confirmCave: "Confirm cave", cost: "Cost", paid: "paid", freePlay: "Free play",
      half: "Half", slot: "Slot", noSlot: "No legal slot yet. Plant a tree or play a sapling first.",
      noPay: "Not enough other hand cards to pay this cost.",
      tapPay: "Tap other hand cards to add payment.",
      bonusOn: "Bonus active", bonusOff: "Bonus needs every payment card to carry this tree symbol",
      bonusNone: "This card has no bonus",
      play: "Play", asSapling: "As sapling", cancel: "Cancel",
      noCards: "No cards in hand.", noTrees: "No trees yet.", sapling: "Sapling", cards: "cards",
      drawProgress: "chosen", results: "Final scoring", winner: "Winner", confirm: "Confirm result",
      confirmed: "Confirmed", close: "Close", showResults: "Results", total: "Total",
      waitingConfirm: "Waiting for"
    },
    zh: {
      forest: "森林", clearing: "林间空地", hand: "你的手牌", you: "你", players: "位玩家",
      yourTurn: "轮到你", waitingTurn: "{name} 行动中", gameOver: "游戏结束", turnNo: "回合",
      promptChoose: "抽 {n} 张牌，或打出 1 张牌。",
      promptFull: "手牌已满（10 张），只能出牌。",
      promptWait: "等待 {name}。",
      promptFree: "免费出牌：打出一张符合的牌，或结束。",
      promptRaccoon: "浣熊：点手牌放入洞穴，然后确认。",
      promptOver: "所有人看完后请确认结算。",
      draw: "抽牌", take: "拿取", paying: "支付中", playing: "打出", tucked: "放入洞穴",
      finish: "结束", confirmCave: "确认洞穴", cost: "费用", paid: "已付", freePlay: "免费出牌",
      half: "选择半边", slot: "目标位置", noSlot: "还没有合法位置，请先种树或打树苗。",
      noPay: "手牌不够支付这个费用。",
      tapPay: "点其他手牌加入支付。",
      bonusOn: "奖励生效", bonusOff: "奖励需要每张支付牌都带这个树符号",
      bonusNone: "这张牌没有奖励",
      play: "打出", asSapling: "作为树苗", cancel: "取消",
      noCards: "手里没有牌。", noTrees: "还没有树。", sapling: "树苗", cards: "张",
      drawProgress: "已选", results: "终局计分", winner: "获胜", confirm: "确认结算",
      confirmed: "已确认", close: "关闭", showResults: "结算", total: "合计",
      waitingConfirm: "等待"
    }
  };

  var TIPS = {
    en: {
      winter: "Winter cards revealed. The third winter ends the game.",
      deck: "Cards left in the face-down deck.",
      hand: "Cards in hand (limit 10).",
      turn: "Turn number.",
      cave: "Cards under this cave. Each one scores 1 point at the end.",
      score: "Score preview from the visible cards in the forest.",
      cost: "Cost: this many hand cards go to the clearing when you play the card.",
      side: "Tree side where this half can be placed.",
      effect: "Immediate effect when the card is placed.",
      bonus: "Bonus when every payment card carries the printed tree symbol.",
      scoring: "End-game scoring.",
      treeSymbol: "Printed tree symbol. Used by bonuses and some scoring.",
      tag: "Card type: {tag}. Used by bonuses and scoring."
    },
    zh: {
      winter: "已翻开的冬季牌。第三张冬季牌出现时游戏结束。",
      deck: "暗置牌库剩余张数。",
      hand: "手牌张数（上限 10）。",
      turn: "回合序号。",
      cave: "洞穴下压着的牌，终局每张 1 分。",
      score: "按森林中可见牌计算的分数预览。",
      cost: "费用：打出时需要弃到林间空地的手牌张数。",
      side: "这一半可以放置的树位置。",
      effect: "卡牌放置后立即结算的效果。",
      bonus: "每张支付牌都带相同树符号时触发的奖励。",
      scoring: "终局计分。",
      treeSymbol: "印刷的树符号，用于奖励和部分计分。",
      tag: "卡牌类型：{tag}，用于奖励和计分。"
    }
  };

  var EXPLAIN = {
    en: {
      status: "Status bar: whose turn it is, winter progress, cards left in the deck, your hand size and what you can do right now.",
      ticker: "Recent table actions. Open it to read what other players did.",
      hand: "Your hand. On your turn, tap a card to open its tray, then tap other hand cards to pay its cost.",
      tray: "Action tray for the selected card: pick the half and the tree slot, check payment and bonus, then press Play.",
      forest: "Every player's forest. Each tree has top, right, bottom and left slots showing the cards placed there.",
      clearing: "Clearing: cards used for payment and cards revealed from the deck. When you draw, you may take face-up cards from here.",
      deck: "Face-down deck. When you draw, tap it to take a card blind.",
      player: "Player: the colour and shape mark the player, followed by the full name, hand size, cave size and score preview.",
      tree: "One tree or sapling with its four slots.",
      slot: "One slot of a tree. An em dash means the slot is empty.",
      results: "Final scoring with every point listed by species. Every human player confirms before Play Again appears."
    },
    zh: {
      status: "状态栏：当前轮到谁、冬季进度、牌库剩余张数、你的手牌数，以及现在可以做什么。",
      ticker: "最近的桌面操作。展开可以查看其他玩家做了什么。",
      hand: "你的手牌。轮到你时点一张牌打开操作托盘，再点其他手牌支付费用。",
      tray: "所选卡牌的操作托盘：选择半边和树木位置，核对支付与奖励，然后点打出。",
      forest: "所有玩家的森林。每棵树有上、右、下、左四个位置，显示已放置的牌。",
      clearing: "林间空地：用于支付和从牌库翻出的牌。抽牌时可以从这里拿明牌。",
      deck: "暗置牌库。抽牌时点它表示从牌库暗抽。",
      player: "玩家：颜色和形状标记对应玩家，后面是全名、手牌数、洞穴牌数和分数预览。",
      tree: "一棵树或树苗，以及它的四个位置。",
      slot: "树上的一个位置。显示 — 表示空位。",
      results: "终局计分，按物种列出每一分。所有真人玩家确认后才会出现 Play Again。"
    }
  };

  var panel = null;
  var headerActions = null;
  var explainEntries = {};
  var explainWidget = null;
  var hintWidget = null;
  var tooltipTimer = null;
  var view = null;
  var preferredLanguage = "en";
  var events = [];
  var tab = "forest";
  var tickerOpen = false;
  var resultsDismissed = false;
  var resultsKey = null;
  var helpLangTouched = false;
  var syncingHelpLang = false;
  var sel = { cardId: null, half: null, treeId: null, pay: {}, deck: 0, clearing: {}, raccoon: {} };

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function button(text, cls, onClick) {
    var node = el("button", cls, text);
    node.type = "button";
    node.addEventListener("click", function (event) {
      event.stopPropagation();
      onClick(event);
    });
    return node;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function esc(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/\u0027/g, "&#39;");
  }

  function lang() {
    if (view && (view.language === "en" || view.language === "zh")) return view.language;
    return preferredLanguage;
  }

  function copy() {
    return COPY[lang()] || COPY.en;
  }

  function nameOf(species, fallback, l) {
    var use = l || lang();
    if (use === "zh" && NAME_ZH[species]) return NAME_ZH[species];
    if (use !== "zh" && fallback) return fallback;
    return NAME_EN[species] || fallback || species || "?";
  }

  function tagLabel(tag) {
    var labels = TAG_LABEL[lang()] || TAG_LABEL.en;
    return labels[tag] || tag;
  }

  function sideLabel(side, l) {
    var labels = SIDE_LABEL[l || lang()] || SIDE_LABEL.en;
    return labels[side] || String(side || "").toUpperCase();
  }

  function reference() {
    return window.FOREST_SHUFFLE_REFERENCE ? window.FOREST_SHUFFLE_REFERENCE.species || null : null;
  }

  function refField(species, field, l) {
    var ref = reference();
    var entry = ref && ref[species];
    var value = entry && entry[field];
    if (!value) return "";
    return value[l || lang()] || value.en || value.zh || "";
  }

  function speciesIcon(species, tags) {
    if (species === "sapling") return "🌱";
    if (species === "cave") return "🕳️";
    if (TREE_ICON[species]) return TREE_ICON[species];
    var list = tags || [];
    for (var i = 0; i < list.length; i += 1) {
      if (TAG_ICON[list[i]]) return TAG_ICON[list[i]];
    }
    return "🍃";
  }

  function playerById(playerId) {
    if (!view) return null;
    var list = view.players || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].player_id === playerId) return list[i];
    }
    return null;
  }

  function playerName(playerId) {
    var player = playerById(playerId);
    return player ? player.name : playerId || "-";
  }

  function you() {
    return view ? playerById(view.you) : null;
  }

  function hand() {
    var me = you();
    return me && me.hand ? me.hand : [];
  }

  function handCard(cardId) {
    var cards = hand();
    for (var i = 0; i < cards.length; i += 1) {
      if (cards[i].id === cardId) return cards[i];
    }
    return null;
  }

  function pending() {
    return view && view.pending_action ? view.pending_action : null;
  }

  function currentActor() {
    var pend = pending();
    return pend ? pend.player_id : view ? view.current_turn : null;
  }

  function isYourTurn() {
    if (!view || view.game_over) return false;
    return currentActor() === view.you;
  }

  function requiredDraws() {
    return Math.max(0, Math.min(2, 10 - hand().length));
  }

  function selectedCard() {
    return sel.cardId ? handCard(sel.cardId) : null;
  }

  function selectedHalf() {
    var card = selectedCard();
    if (!card || card.kind !== "split" || !card.halves) return null;
    return card.halves[sel.half] || null;
  }

  function cardCost(card, half) {
    if (!card) return 0;
    return card.kind === "split" ? (half ? Number(half.cost) || 0 : 0) : Number(card.cost) || 0;
  }

  function cardTitle(card, l) {
    if (!card) return "?";
    if (card.kind === "split" && card.halves) {
      return card.halves.map(function (half) { return nameOf(half.species, half.name, l); }).join(" / ");
    }
    return nameOf(card.species, card.name, l);
  }

  function canStack(cards, species, side) {
    if (!cards.length) return true;
    if (species === "common_toad" && side === "bottom") {
      return cards.length < 2 && cards.every(function (card) { return card.species === "common_toad"; });
    }
    if (species === "european_hare" && (side === "left" || side === "right")) {
      return cards.every(function (card) { return card.species === "european_hare"; });
    }
    return false;
  }

  function legalTargets(half) {
    var out = [];
    var me = you();
    var trees = me && me.forest ? me.forest.trees || [] : [];
    if (!half) return out;
    trees.forEach(function (tree) {
      var cards = (tree.slots || {})[half.slot] || [];
      if (canStack(cards, half.species, half.slot)) out.push(tree);
    });
    return out;
  }

  function freePlayCardMatches(card) {
    var pend = pending();
    if (!pend || pend.type !== "free_play") return true;
    var tags = pend.tags || [];
    if (card.kind === "tree") return tags.indexOf("tree") >= 0;
    return (card.halves || []).some(function (half) {
      return (half.tags || []).some(function (tag) { return tags.indexOf(tag) >= 0; });
    });
  }

  function halfAllowed(card, index) {
    var pend = pending();
    if (!pend || pend.type !== "free_play") return true;
    if (card.kind === "tree") return freePlayCardMatches(card);
    var half = (card.halves || [])[index];
    if (!half) return false;
    var tags = pend.tags || [];
    return (half.tags || []).some(function (tag) { return tags.indexOf(tag) >= 0; });
  }

  function bonusActive(card, half, payIds) {
    var need = card.kind === "tree" ? card.tree_species : half ? half.symbol : null;
    var cost = cardCost(card, half);
    if (!need || cost <= 0 || payIds.length !== cost) return false;
    return payIds.every(function (id) {
      var other = handCard(id);
      return other && (other.payment_symbols || []).indexOf(need) >= 0;
    });
  }

  function hasSelection() {
    return !!(sel.cardId || Object.keys(sel.pay).length || sel.deck || Object.keys(sel.clearing).length || Object.keys(sel.raccoon).length);
  }

  function clearSelection() {
    sel = { cardId: null, half: null, treeId: null, pay: {}, deck: 0, clearing: {}, raccoon: {} };
  }

  function ensureTarget() {
    var half = selectedHalf();
    var targets = legalTargets(half);
    var stillLegal = targets.some(function (tree) { return tree.id === sel.treeId; });
    if (!stillLegal) sel.treeId = targets.length ? targets[0].id : null;
  }

  function sanitize() {
    var ids = {};
    hand().forEach(function (card) { ids[card.id] = true; });
    if (sel.cardId && !ids[sel.cardId]) {
      sel.cardId = null;
      sel.half = null;
      sel.treeId = null;
      sel.pay = {};
    }
    Object.keys(sel.pay).forEach(function (id) { if (!ids[id] || id === sel.cardId) delete sel.pay[id]; });
    var pend = pending();
    var eligible = pend && pend.type === "raccoon" ? pend.eligible_card_ids || [] : [];
    Object.keys(sel.raccoon).forEach(function (id) { if (eligible.indexOf(id) < 0) delete sel.raccoon[id]; });
    var clearingIds = {};
    (view.clearing || []).forEach(function (card) { clearingIds[card.id] = true; });
    Object.keys(sel.clearing).forEach(function (id) { if (!clearingIds[id]) delete sel.clearing[id]; });
    if (pend) {
      sel.deck = 0;
      sel.clearing = {};
    }
    if (sel.cardId) ensureTarget();
  }

  function act(action) {
    if (typeof sendAction === "function") sendAction(action);
  }

  function statChip(icon, text, tipKey) {
    var chip = el("span", "fs-stat");
    if (tipKey) chip.setAttribute("data-fs-tip", tipKey);
    chip.appendChild(el("span", null, icon));
    chip.appendChild(el("span", null, text));
    return chip;
  }

  function iconChip(icon, tipKey) {
    var chip = el("span", "fs-icon", icon);
    chip.setAttribute("data-fs-tip", tipKey);
    return chip;
  }

  function faceNode(species, name, cost, slot, tags, symbol) {
    var face = el("div", "fs-face");
    var showSymbol = !!(symbol && symbol !== species);
    var stripItems = [["effect", "⚡", "effect"], ["bonus", "🎁", "bonus"], ["short", "⭐", "scoring"]]
      .map(function (item) {
        return {
          icon: item[1],
          tip: item[2],
          text: refField(species, item[0]) || (item[0] === "short" ? refField(species, "score") : "")
        };
      })
      .filter(function (item) { return !!item.text; });

    // Row 1: cost on the left, placement side on the right.
    var row = el("div", "fs-face-row");
    var costNode = el("span", "fs-cost", "💳" + cost);
    costNode.setAttribute("data-fs-tip", "cost");
    row.appendChild(costNode);
    if (slot) {
      var sideNode = el("span", "fs-side", SIDE_ICON[slot] || "");
      sideNode.setAttribute("data-fs-tip", "side");
      row.appendChild(sideNode);
    }
    face.appendChild(row);
    face.appendChild(el("div", "fs-name", name));

    // Reference cards on desktop keep the labelled symbol, types, effect, bonus and scoring.
    var facts = el("div", "fs-facts");
    if (showSymbol) {
      var sym = el("span", "fs-chip");
      sym.setAttribute("data-fs-tip", "treeSymbol");
      sym.appendChild(el("span", null, TREE_ICON[symbol] || "🌳"));
      sym.appendChild(el("span", "fs-chip-label", nameOf(symbol)));
      facts.appendChild(sym);
    }
    (tags || []).forEach(function (tag) {
      var chip = el("span", "fs-chip");
      chip.setAttribute("data-fs-tip", "tag:" + tag);
      chip.appendChild(el("span", null, TAG_ICON[tag] || "•"));
      chip.appendChild(el("span", "fs-chip-label", tagLabel(tag)));
      facts.appendChild(chip);
    });
    if (facts.childNodes.length) face.appendChild(facts);

    var strip = el("div", "fs-strip");
    stripItems.forEach(function (item) {
      var fact = el("span", "fs-fact");
      fact.setAttribute("data-fs-tip", item.tip);
      fact.appendChild(el("span", "fs-fact-icon", item.icon));
      fact.appendChild(el("span", "fs-fact-text", item.text));
      strip.appendChild(fact);
    });
    if (strip.childNodes.length) face.appendChild(strip);

    // Compact footer: requirement icons on the left, effect/bonus/score on the right.
    var foot = el("div", "fs-foot");
    var icons = el("span", "fs-icons");
    if (showSymbol) icons.appendChild(iconChip(TREE_ICON[symbol] || "🌳", "treeSymbol"));
    (tags || []).forEach(function (tag) { icons.appendChild(iconChip(TAG_ICON[tag] || "•", "tag:" + tag)); });
    if (icons.childNodes.length) foot.appendChild(icons);
    var badges = el("span", "fs-badges");
    stripItems.forEach(function (item) { badges.appendChild(iconChip(item.icon, item.tip)); });
    if (badges.childNodes.length) foot.appendChild(badges);
    if (foot.childNodes.length) face.appendChild(foot);
    return face;
  }

  function cardNode(card, opts) {
    var node = el("article", "fs-card");
    node.setAttribute("data-fs-card", card.id);
    node.setAttribute("data-fs-kind", card.kind || "");
    node.setAttribute("data-fs-interactive", "true");
    if (opts.selectable) node.classList.add("is-selectable");
    if (opts.selected) node.classList.add("is-selected");
    if (opts.dim) node.classList.add("is-dim");
    if (opts.compact) node.classList.add("fs-card--compact");
    if (card.kind !== "split" || !card.halves) node.classList.add("fs-card--single");
    // Explain covers the whole card, so a tap anywhere on it describes every half.
    node.setAttribute("data-forest-shuffle-explain", "card:" + card.id);
    if (card.kind === "tree") {
      var treeFace = faceNode(card.species, nameOf(card.species, card.name), card.cost, null, ["tree"], card.tree_species);
      node.appendChild(treeFace);
    } else if (card.kind === "split" && card.halves) {
      card.halves.forEach(function (half, index) {
        var face = faceNode(half.species, nameOf(half.species, half.name), half.cost, half.slot, half.tags, half.symbol);
        face.setAttribute("data-fs-half", String(index));
        node.appendChild(face);
      });
    } else {
      var other = el("div", "fs-face");
      other.appendChild(el("div", "fs-name", "❄️ " + (card.name || "Winter")));
      node.appendChild(other);
    }
    return node;
  }

  function maskNode(label, buttons) {
    var mask = el("div", "fs-mask");
    mask.appendChild(el("div", "fs-mask-label", label));
    var row = el("div", "fs-mask-actions");
    buttons.forEach(function (node) { row.appendChild(node); });
    mask.appendChild(row);
    return mask;
  }

  function makeActivatable(node, onActivate) {
    node.tabIndex = 0;
    node.setAttribute("role", "button");
    node.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onActivate();
      }
    });
  }

  function selectCard(card, halfIndex) {
    sel.cardId = card.id;
    sel.pay = {};
    sel.treeId = null;
    sel.half = null;
    if (card.kind === "split" && card.halves) {
      var halves = card.halves;
      var chosen = null;
      if (halfIndex !== null && halfAllowed(card, halfIndex)) chosen = halfIndex;
      if (chosen === null) {
        for (var i = 0; i < halves.length; i += 1) {
          if (halfAllowed(card, i) && legalTargets(halves[i]).length) { chosen = i; break; }
        }
      }
      if (chosen === null) {
        for (var j = 0; j < halves.length; j += 1) {
          if (halfAllowed(card, j)) { chosen = j; break; }
        }
      }
      sel.half = chosen === null ? 0 : chosen;
      ensureTarget();
    }
  }

  function onHandCardClick(card, face) {
    var pend = pending();
    var halfIndex = face && face.hasAttribute("data-fs-half") ? Number(face.getAttribute("data-fs-half")) : null;
    if (pend && pend.type === "raccoon") {
      if ((pend.eligible_card_ids || []).indexOf(card.id) < 0) return;
      if (sel.raccoon[card.id]) delete sel.raccoon[card.id];
      else sel.raccoon[card.id] = true;
      render();
      return;
    }
    if (sel.cardId === card.id) {
      if (halfIndex !== null && halfIndex !== sel.half && halfAllowed(card, halfIndex)) {
        sel.half = halfIndex;
        ensureTarget();
        render();
      }
      return;
    }
    if (sel.cardId && !pend) {
      var target = selectedCard();
      var cost = cardCost(target, selectedHalf());
      if (sel.pay[card.id]) {
        delete sel.pay[card.id];
        render();
        return;
      }
      if (Object.keys(sel.pay).length < cost) {
        sel.pay[card.id] = true;
        render();
        return;
      }
    }
    if (!isYourTurn()) return;
    if (pend && pend.type === "free_play" && !freePlayCardMatches(card)) return;
    selectCard(card, halfIndex);
    render();
  }

  function handCardNode(card) {
    var c = copy();
    var pend = pending();
    var mine = isYourTurn();
    var raccoon = !!(mine && pend && pend.type === "raccoon");
    var freePlay = !!(mine && pend && pend.type === "free_play");
    var normal = mine && !pend;
    var eligible = true;
    if (raccoon) eligible = (pend.eligible_card_ids || []).indexOf(card.id) >= 0;
    if (freePlay) eligible = freePlayCardMatches(card);
    var selectable = (raccoon && eligible) || (freePlay && eligible) || normal;
    var isSel = sel.cardId === card.id;
    var node = cardNode(card, {
      selectable: selectable,
      selected: isSel || !!sel.pay[card.id] || !!sel.raccoon[card.id],
      dim: freePlay && !eligible,
      compact: true
    });
    if (selectable) {
      var activate = function (event) {
        if (event.target.closest("button")) return;
        onHandCardClick(card, event.target.closest(".fs-face"));
      };
      node.addEventListener("click", activate);
      makeActivatable(node, function () { onHandCardClick(card, null); });
    }
    if (isSel) {
      node.appendChild(maskNode("✓ " + c.playing, [button("✕", "", function () { clearSelection(); render(); })]));
    } else if (sel.pay[card.id]) {
      node.appendChild(maskNode("💳 " + c.paying, [button("✕", "", function () { delete sel.pay[card.id]; render(); })]));
    } else if (sel.raccoon[card.id]) {
      node.appendChild(maskNode("🕳️ " + c.tucked, [button("✕", "", function () { delete sel.raccoon[card.id]; render(); })]));
    }
    return node;
  }

  function fillTray(trayEl) {
    clearNode(trayEl);
    var card = selectedCard();
    if (!card || !isYourTurn()) {
      trayEl.hidden = true;
      return;
    }
    var pend = pending();
    var freePlay = !!(pend && pend.type === "free_play");
    var c = copy();
    var half = selectedHalf();
    var cost = cardCost(card, half);
    var payIds = Object.keys(sel.pay);
    var paid = payIds.length;
    var afford = hand().length - 1 >= cost;
    trayEl.hidden = false;

    var title = el("div", "fs-tray-title");
    title.appendChild(el("strong", null, cardTitle(card)));
    title.appendChild(el("span", null, freePlay ? c.freePlay : "💳 " + c.cost + " " + cost + " · " + c.paid + " " + paid + "/" + cost));
    trayEl.appendChild(title);

    if (card.kind === "split") {
      var halfRow = el("div", "fs-tray-row");
      halfRow.appendChild(el("span", "fs-tray-label", c.half));
      (card.halves || []).forEach(function (entry, index) {
        var chip = button((SIDE_ICON[entry.slot] || "") + " " + nameOf(entry.species, entry.name) + " · 💳" + entry.cost,
          sel.half === index ? "is-active" : "", function () {
            sel.half = index;
            ensureTarget();
            render();
          });
        chip.disabled = !halfAllowed(card, index);
        halfRow.appendChild(chip);
      });
      trayEl.appendChild(halfRow);

      var slotRow = el("div", "fs-tray-row");
      slotRow.appendChild(el("span", "fs-tray-label", c.slot));
      var targets = legalTargets(half);
      if (!targets.length) {
        slotRow.appendChild(el("span", "fs-tray-note", c.noSlot));
      } else {
        targets.forEach(function (tree) {
          var isSapling = tree.kind === "sapling";
          var label = (isSapling ? "🌱" : (TREE_ICON[tree.species] || "🌳")) + " "
            + (isSapling ? c.sapling : nameOf(tree.species, tree.name)) + " " + (SIDE_ICON[half.slot] || "");
          slotRow.appendChild(button(label, sel.treeId === tree.id ? "is-active" : "", function () {
            sel.treeId = tree.id;
            render();
          }));
        });
      }
      trayEl.appendChild(slotRow);
    }

    if (!freePlay) {
      var payRow = el("div", "fs-tray-row");
      if (!afford) payRow.appendChild(el("span", "fs-tray-note", c.noPay));
      else if (cost > 0) payRow.appendChild(el("span", "fs-tray-note", c.tapPay));
      var bonusSpecies = card.kind === "tree" ? card.species : (half ? half.species : "");
      if (cost > 0 && refField(bonusSpecies, "bonus")) {
        var on = bonusActive(card, half, payIds);
        payRow.appendChild(el("span", on ? "fs-bonus-on" : "fs-bonus-off", "🎁 " + (on ? c.bonusOn : c.bonusOff)));
      }
      if (payRow.childNodes.length) trayEl.appendChild(payRow);
    }

    var detailSpecies = card.kind === "tree" ? card.species : (half ? half.species : "");
    var detail = detailSpecies ? refField(detailSpecies, "detail") : "";
    if (detail) trayEl.appendChild(el("p", "fs-tray-detail", detail));

    var canPlay = false;
    if (freePlay) {
      canPlay = card.kind === "tree" ? freePlayCardMatches(card) : (!!half && !!sel.treeId && halfAllowed(card, sel.half));
    } else {
      var payOk = afford && paid === cost;
      canPlay = card.kind === "tree" ? payOk : (payOk && !!half && !!sel.treeId);
    }
    var actions = el("div", "fs-tray-row");
    var playBtn = button(c.play, "fs-primary", function () { doPlay(false); });
    playBtn.disabled = !canPlay;
    actions.appendChild(playBtn);
    if (!pend) actions.appendChild(button(c.asSapling, "", function () { doPlay(true); }));
    actions.appendChild(button(c.cancel, "", function () { clearSelection(); render(); }));
    trayEl.appendChild(actions);
  }

  function doPlay(asSapling) {
    var card = selectedCard();
    if (!card) return;
    var pend = pending();
    var action = { type: "play_card", card_id: card.id };
    if (asSapling) {
      action.play_as = "sapling";
    } else {
      if (!pend) action.pay_card_ids = Object.keys(sel.pay);
      if (card.kind === "split") {
        action.half_index = sel.half;
        action.target_tree_id = sel.treeId;
      }
    }
    act(action);
    clearSelection();
    render();
  }

  function doDraw() {
    var need = requiredDraws();
    var sources = [];
    for (var i = 0; i < sel.deck; i += 1) sources.push({ zone: "deck" });
    Object.keys(sel.clearing).forEach(function (id) { sources.push({ zone: "clearing", card_id: id }); });
    if (sources.length !== need) return;
    act({ type: "draw_cards", sources: sources });
    clearSelection();
    render();
  }

  function renderHand() {
    var titleEl = $("forestShuffleHandTitle");
    var metaEl = $("forestShuffleHandMeta");
    var actionsEl = $("forestShuffleHandActions");
    var trayEl = $("forestShuffleTray");
    var listEl = $("forestShuffleHand");
    if (!listEl) return;
    var c = copy();
    var cards = hand();
    var pend = pending();
    var mine = isYourTurn();
    if (titleEl) titleEl.textContent = c.hand;
    if (metaEl) metaEl.textContent = cards.length + "/10";
    clearNode(actionsEl);
    if (mine && pend && pend.type === "free_play") {
      actionsEl.appendChild(button(c.finish, "fs-inline-btn", function () {
        act({ type: "finish_pending" });
        clearSelection();
        render();
      }));
    }
    if (mine && pend && pend.type === "raccoon") {
      var count = Object.keys(sel.raccoon).length;
      actionsEl.appendChild(button(c.confirmCave + (count ? " (" + count + ")" : ""), "fs-inline-btn fs-primary", function () {
        act({ type: "resolve_raccoon", card_ids: Object.keys(sel.raccoon) });
        clearSelection();
        render();
      }));
    }
    if (trayEl) fillTray(trayEl);
    clearNode(listEl);
    if (!cards.length) {
      listEl.appendChild(el("div", "fs-empty", c.noCards));
      return;
    }
    cards.forEach(function (card) { listEl.appendChild(handCardNode(card)); });
  }

  function deckNode(active, chosen, need) {
    var c = copy();
    var node = el("div", "fs-deck");
    node.setAttribute("data-fs-interactive", "true");
    node.setAttribute("data-forest-shuffle-explain", "deck");
    node.appendChild(el("span", "fs-deck-icon", "🂠"));
    node.appendChild(el("span", "fs-deck-name", c.deck));
    node.appendChild(el("span", "fs-deck-count", String(view.deck_count)));
    var canAdd = active && chosen < need;
    if (!active) node.setAttribute("aria-disabled", "true");
    var add = function () {
      if (!canAdd) return;
      sel.deck += 1;
      render();
    };
    node.addEventListener("click", function (event) {
      if (event.target.closest("button")) return;
      add();
    });
    makeActivatable(node, add);
    if (sel.deck > 0) {
      node.appendChild(maskNode("✓ ×" + sel.deck, [button("✕", "", function () { sel.deck = 0; render(); })]));
    }
    return node;
  }

  function clearingCardNode(card, active, chosen, need) {
    var c = copy();
    var isChosen = !!sel.clearing[card.id];
    var node = cardNode(card, { selectable: active, selected: isChosen });
    var toggle = function () {
      if (!active) return;
      if (isChosen) delete sel.clearing[card.id];
      else if (sel.deck + Object.keys(sel.clearing).length < need) sel.clearing[card.id] = true;
      else return;
      render();
    };
    node.addEventListener("click", function (event) {
      if (event.target.closest("button")) return;
      toggle();
    });
    if (active) makeActivatable(node, toggle);
    if (isChosen) {
      node.appendChild(maskNode("✓ " + c.take, [button("✕", "", function () { delete sel.clearing[card.id]; render(); })]));
    }
    return node;
  }

  function renderClearing() {
    var c = copy();
    var titleEl = $("forestShuffleClearingTitle");
    var metaEl = $("forestShuffleClearingMeta");
    var actionsEl = $("forestShuffleClearingActions");
    var listEl = $("forestShuffleClearing");
    if (!listEl || !view) return;
    var cards = view.clearing || [];
    var mine = isYourTurn();
    var pend = pending();
    var need = requiredDraws();
    var active = mine && !pend && need > 0;
    var chosen = sel.deck + Object.keys(sel.clearing).length;
    if (titleEl) titleEl.textContent = c.clearing;
    if (metaEl) {
      metaEl.textContent = cards.length + " " + c.cards
        + (active ? " · " + c.drawProgress + " " + chosen + "/" + need : "");
    }
    clearNode(actionsEl);
    if (active) {
      var drawBtn = button(c.draw + " " + need, "fs-inline-btn fs-primary", doDraw);
      drawBtn.disabled = chosen !== need;
      actionsEl.appendChild(drawBtn);
    }
    clearNode(listEl);
    listEl.appendChild(deckNode(active, chosen, need));
    if (!cards.length) {
      listEl.appendChild(el("div", "fs-empty", "—"));
      return;
    }
    cards.forEach(function (card) { listEl.appendChild(clearingCardNode(card, active, chosen, need)); });
  }

  function placedChip(placed) {
    var chip = el("span", "fs-chip");
    chip.setAttribute("data-fs-tip", "species:" + placed.species);
    chip.setAttribute("data-forest-shuffle-explain", "species:" + placed.species);
    chip.appendChild(el("span", null, speciesIcon(placed.species, placed.tags)));
    chip.appendChild(el("span", null, nameOf(placed.species, placed.name)));
    return chip;
  }

  function treeNode(player, tree) {
    var c = copy();
    var node = el("article", "fs-tree");
    node.setAttribute("data-forest-shuffle-explain", "tree");
    var head = el("header", "fs-tree-head");
    var isSapling = tree.kind === "sapling";
    head.appendChild(el("span", null, isSapling ? "🌱" : (TREE_ICON[tree.species] || "🌳")));
    head.appendChild(el("span", null, isSapling ? c.sapling : nameOf(tree.species, tree.name)));
    if (tree.tree_species && tree.tree_species !== tree.species) {
      var chip = el("span", "fs-chip");
      chip.setAttribute("data-fs-tip", "treeSymbol");
      chip.appendChild(el("span", null, TREE_ICON[tree.tree_species] || "🌳"));
      chip.appendChild(el("span", "fs-chip-label", nameOf(tree.tree_species)));
      head.appendChild(chip);
    }
    node.appendChild(head);
    var list = el("ul", "fs-slots");
    var chosen = isYourTurn() && sel.cardId ? selectedHalf() : null;
    SIDES.forEach(function (side) {
      var cards = (tree.slots || {})[side] || [];
      var item = el("li", "fs-slot");
      item.setAttribute("data-forest-shuffle-explain", "slot");
      item.appendChild(el("span", "fs-slot-side", SIDE_ICON[side]));
      var box = el("span", "fs-slot-cards");
      if (!cards.length) {
        item.classList.add("is-empty");
        box.appendChild(el("span", null, "—"));
      } else {
        cards.forEach(function (placed) { box.appendChild(placedChip(placed)); });
      }
      item.appendChild(box);
      if (chosen && player.player_id === view.you && chosen.slot === side && canStack(cards, chosen.species, side)) {
        var pick = function () {
          sel.treeId = tree.id;
          render();
        };
        item.classList.add("is-target");
        if (sel.treeId === tree.id) item.classList.add("is-chosen");
        item.setAttribute("data-fs-interactive", "true");
        item.addEventListener("click", pick);
        makeActivatable(item, pick);
      }
      list.appendChild(item);
    });
    node.appendChild(list);
    return node;
  }

  function playerNode(player, index) {
    var c = copy();
    var block = el("section", "fs-player");
    block.style.setProperty("--fs-player", PLAYER_COLORS[index % PLAYER_COLORS.length]);
    block.setAttribute("data-forest-shuffle-explain", "player");
    if (!view.game_over && player.player_id === currentActor()) block.classList.add("is-current");
    var head = el("header", "fs-player-head");
    head.appendChild(el("span", "fs-marker", MARKERS[index % MARKERS.length]));
    head.appendChild(el("span", "fs-player-name", player.name));
    if (player.player_id === view.you) head.appendChild(el("span", "fs-player-you", "(" + c.you + ")"));
    var stats = el("div", "fs-player-stats");
    stats.appendChild(statChip("🃏", String(player.hand_count), "hand"));
    stats.appendChild(statChip("🕳️", String(player.forest.cave_count), "cave"));
    stats.appendChild(statChip("⭐", String(player.score), "score"));
    head.appendChild(stats);
    block.appendChild(head);
    var trees = el("div", "fs-trees");
    var list = player.forest.trees || [];
    if (!list.length) {
      trees.appendChild(el("div", "fs-empty", c.noTrees));
    } else {
      list.forEach(function (tree) { trees.appendChild(treeNode(player, tree)); });
    }
    block.appendChild(trees);
    return block;
  }

  function renderForest() {
    var c = copy();
    var titleEl = $("forestShuffleForestTitle");
    var metaEl = $("forestShuffleForestMeta");
    var listEl = $("forestShufflePlayers");
    if (!listEl || !view) return;
    var players = view.players || [];
    if (titleEl) titleEl.textContent = c.forest;
    if (metaEl) metaEl.textContent = players.length + " " + c.players;
    clearNode(listEl);
    players.forEach(function (player, index) { listEl.appendChild(playerNode(player, index)); });
  }

  function promptText() {
    var c = copy();
    var pend = pending();
    if (view.game_over) return c.promptOver;
    if (!isYourTurn()) return c.promptWait.replace("{name}", playerName(currentActor()));
    if (pend && pend.type === "raccoon") return c.promptRaccoon;
    if (pend && pend.type === "free_play") {
      return c.promptFree + " (" + (pend.tags || []).map(tagLabel).join(", ") + ")";
    }
    var need = requiredDraws();
    if (need <= 0) return c.promptFull;
    return c.promptChoose.replace("{n}", String(need));
  }

  function renderStatus() {
    var node = $("forestShuffleStatus");
    if (!node || !view) return;
    var c = copy();
    clearNode(node);
    var mine = isYourTurn();
    node.classList.toggle("is-your-turn", mine);
    var turnText = view.game_over ? c.gameOver
      : (mine ? c.yourTurn : c.waitingTurn.replace("{name}", playerName(currentActor())));
    node.appendChild(el("span", "fs-turn", turnText));
    node.appendChild(statChip("❄️", view.winter_count + "/3", "winter"));
    node.appendChild(statChip("🂠", String(view.deck_count), "deck"));
    node.appendChild(statChip("🃏", hand().length + "/10", "hand"));
    node.appendChild(statChip("⏱️", c.turnNo + " " + view.turn_number, "turn"));
    node.appendChild(el("span", "fs-prompt", promptText()));
    if (view.game_over) {
      node.appendChild(button(c.showResults, "fs-inline-btn", function () {
        resultsDismissed = false;
        renderResults();
      }));
    }
  }

  function renderTicker() {
    var node = $("forestShuffleTicker");
    if (!node) return;
    clearNode(node);
    if (!events.length) {
      node.hidden = true;
      return;
    }
    node.hidden = false;
    var box = el("details", "fs-ticker-box");
    box.open = tickerOpen;
    box.addEventListener("toggle", function () { tickerOpen = box.open; });
    var summary = el("summary", null, events[events.length - 1]);
    summary.appendChild(el("span", "fs-ticker-count", " · " + events.length));
    box.appendChild(summary);
    var list = el("ul", "fs-ticker-list");
    events.slice().reverse().forEach(function (text) { list.appendChild(el("li", null, text)); });
    box.appendChild(list);
    node.appendChild(box);
  }

  function breakdownTable(player) {
    var c = copy();
    var table = el("table", "fs-breakdown");
    var body = el("tbody");
    var groups = {};
    var order = [];
    (player.score_breakdown || []).forEach(function (item) {
      var key = item.species || item.name;
      if (!groups[key]) {
        groups[key] = { species: item.species, name: item.name, points: 0, count: 0 };
        order.push(key);
      }
      groups[key].points += Number(item.points) || 0;
      groups[key].count += 1;
    });
    order.sort(function (a, b) { return groups[b].points - groups[a].points; });
    order.forEach(function (key) {
      var group = groups[key];
      var row = el("tr");
      row.appendChild(el("td", null, speciesIcon(group.species, []) + " " + nameOf(group.species, group.name) + (group.count > 1 ? " ×" + group.count : "")));
      row.appendChild(el("td", null, String(group.points)));
      body.appendChild(row);
    });
    var total = el("tr", "fs-breakdown-total");
    total.appendChild(el("td", null, c.total));
    total.appendChild(el("td", null, String(player.score)));
    body.appendChild(total);
    table.appendChild(body);
    return table;
  }

  function renderResults() {
    var dialog = $("forestShuffleResults");
    if (!dialog) return;
    if (!view || !view.game_over) {
      if (dialog.open) dialog.close();
      resultsDismissed = false;
      resultsKey = null;
      return;
    }
    var c = copy();
    var confirmedIds = view.end_confirmations || [];
    var key = view.turn_number + ":" + confirmedIds.join(",") + ":" + (view.can_play_again ? "1" : "0");
    if (key !== resultsKey) {
      resultsKey = key;
      resultsDismissed = false;
    }
    clearNode(dialog);
    dialog.setAttribute("data-forest-shuffle-explain", "results");

    var head = el("div", "fs-results-head");
    var title = el("h3", null, c.results);
    title.id = "forestShuffleResultsTitle";
    head.appendChild(title);
    var closeBtn = button(c.close, "fs-inline-btn", function () { dialog.close(); });
    closeBtn.id = "forestShuffleResultsCloseBtn";
    head.appendChild(closeBtn);
    dialog.appendChild(head);

    var body = el("div", "fs-results-body");
    var winners = (view.winner || []).map(playerName).join(", ");
    body.appendChild(el("p", "fs-results-winner", "🏆 " + (winners ? c.winner + ": " + winners : c.gameOver)));
    (view.players || []).forEach(function (player, index) {
      var block = el("section", "fs-result-player");
      block.style.setProperty("--fs-player", PLAYER_COLORS[index % PLAYER_COLORS.length]);
      var row = el("div", "fs-result-head");
      row.appendChild(el("span", "fs-marker", MARKERS[index % MARKERS.length]));
      row.appendChild(el("span", "fs-player-name", player.name));
      if (confirmedIds.indexOf(player.player_id) >= 0) row.appendChild(el("span", "fs-player-you", "✓ " + c.confirmed));
      row.appendChild(el("span", "fs-result-score", "⭐ " + player.score));
      block.appendChild(row);
      block.appendChild(breakdownTable(player));
      body.appendChild(block);
    });
    dialog.appendChild(body);

    var foot = el("div", "fs-results-foot");
    var humans = (view.players || []).filter(function (player) { return !player.is_bot; });
    var waiting = humans.filter(function (player) { return confirmedIds.indexOf(player.player_id) < 0; });
    var progress = (humans.length - waiting.length) + "/" + humans.length + " " + c.confirmed;
    if (waiting.length) progress += " · " + c.waitingConfirm + " " + waiting.map(function (player) { return player.name; }).join(", ");
    foot.appendChild(el("span", "fs-results-progress", progress));
    if (confirmedIds.indexOf(view.you) < 0) {
      var confirmBtn = button(c.confirm, "fs-inline-btn fs-primary", function () { act({ type: "confirm_end" }); });
      confirmBtn.id = "forestShuffleConfirmEndBtn";
      foot.appendChild(confirmBtn);
    }
    if (view.can_play_again) {
      var againBtn = button("Play Again", "fs-inline-btn fs-primary", function () { act({ type: "play_again" }); });
      againBtn.id = "forestShufflePlayAgainBtn";
      foot.appendChild(againBtn);
    }
    dialog.appendChild(foot);

    if (!resultsDismissed && !dialog.open && typeof dialog.showModal === "function") dialog.showModal();
  }

  function eventText(evt) {
    if (!evt || typeof evt.type !== "string" || evt.type.indexOf("forest_shuffle:") !== 0) return "";
    var p = evt.payload || {};
    var zh = lang() === "zh";
    var who = p.player_id ? playerName(p.player_id) : "";
    switch (evt.type.slice(15)) {
      case "play_tree":
        return zh ? who + " 种下了 " + nameOf(p.species) : who + " planted " + nameOf(p.species);
      case "play_sapling":
        return zh ? who + " 打出了树苗" : who + " played a sapling";
      case "play_card":
        return zh ? who + " 放置了 " + nameOf(p.species) + "（" + sideLabel(p.side) + "）"
          : who + " placed " + nameOf(p.species) + " (" + sideLabel(p.side) + ")";
      case "take_clearing":
        return zh ? who + " 从林间空地拿了一张牌" : who + " took a card from the clearing";
      case "draw":
        if (p.target === "hand" && who) return zh ? who + " 抽了一张牌" : who + " drew a card";
        return zh ? "一张牌被翻到林间空地" : "A card was revealed to the clearing";
      case "winter":
        return "❄️ " + (zh ? "冬季牌 " + p.count + "/3 被翻开" : "Winter " + p.count + "/3 revealed");
      case "clear_clearing":
        return zh ? "林间空地被清空（" + p.count + " 张）" : "Clearing cleared (" + p.count + " cards)";
      case "brown_bear":
        return zh ? who + " 的棕熊把 " + p.moved + " 张牌移入洞穴"
          : who + "\u0027s Brown Bear moved " + p.moved + " cards into the cave";
      case "raccoon":
        return zh ? who + " 把 " + p.moved + " 张手牌放入洞穴" : who + " tucked " + p.moved + " cards into the cave";
      case "extra_turn":
        return zh ? who + " 获得额外回合" : who + " takes an extra turn";
      case "mole_note":
        return zh ? "鼹鼠的额外效果尚未实现" : "Mole\u0027s extra effect is not implemented";
      case "confirm_end":
        return zh ? who + " 确认了结算" : who + " confirmed the results";
      case "play_again":
        return zh ? "新的一局开始了" : "A new game started";
      case "game_over":
        return zh ? "游戏结束" : "Game over";
      default:
        return "";
    }
  }

  function pushEvents(list) {
    (list || []).forEach(function (evt) {
      var text = eventText(evt);
      if (text) events.push(text);
    });
    if (events.length > 40) events = events.slice(events.length - 40);
  }

  function faceExplainText(card, face, l) {
    var zh = l === "zh";
    var species = face.species;
    var name = nameOf(species, face.name, l);
    var cost = Number(face.cost) || 0;
    var where = face.slot
      ? (zh ? sideLabel(face.slot, l) + "半边" : sideLabel(face.slot, l) + " half")
      : (zh ? "树木牌" : "Tree card");
    var place = face.slot
      ? (SIDE_PLACE[l] || SIDE_PLACE.en)[face.slot]
      : (zh ? "打出后在森林里新增一棵树" : "adds a tree to your forest");
    var facts = [(zh ? "费用 " : "cost ") + cost];
    if (place) facts.push(place);
    var detail = refField(species, "detail", l);
    if (!detail) {
      var bits = [refField(species, "effect", l), refField(species, "bonus", l), refField(species, "score", l)]
        .filter(function (value) { return !!value; });
      detail = bits.length
        ? bits.join(zh ? "；" : "; ") + "."
        : (zh ? "没有额外效果。" : "No extra effect.");
    }
    return where + " — " + name + " (" + facts.join(zh ? "，" : ", ") + "). " + detail;
  }

  // Explain text for one whole card: every half with its cost, slot and effect.
  function cardExplainText(card, l) {
    var zh = l === "zh";
    var title = cardTitle(card, l);
    var out = [];
    if (card.kind === "split" && card.halves && card.halves.length) {
      out.push(title + (zh
        ? "。分割牌：选择一半打出，另一半压在树下，不再参与任何规则。"
        : ". Split card: choose one half to play; the other half stays under the tree and no longer counts."));
      card.halves.forEach(function (half) { out.push(faceExplainText(card, half, l)); });
    } else if (card.kind === "tree") {
      out.push(faceExplainText(card, { species: card.species, name: card.name, cost: card.cost }, l));
    } else {
      out.push(title + (zh ? "。这张牌没有印刷效果。" : ". This card has no printed effect."));
    }
    out.push(zh
      ? "任何手牌也可以作为树苗背面朝上打出（免费）。"
      : "Any hand card can also be played face-down as a sapling (free).");
    return out.join(" ");
  }

  function buildExplainEntries() {
    Object.keys(explainEntries).forEach(function (key) { delete explainEntries[key]; });
    Object.keys(EXPLAIN.en).forEach(function (key) {
      explainEntries[key] = { en: EXPLAIN.en[key], zh: EXPLAIN.zh[key] || EXPLAIN.en[key] };
    });
    var ref = reference();
    if (!ref) return;
    Object.keys(ref).forEach(function (species) {
      var detail = ref[species].detail || {};
      explainEntries["species:" + species] = {
        en: (NAME_EN[species] || species) + ". " + (detail.en || ""),
        zh: (NAME_ZH[species] || species) + "。" + (detail.zh || "")
      };
    });
    // Every card on the table (hand and clearing) gets a whole-card explanation.
    hand().concat(view && view.clearing ? view.clearing : []).forEach(function (card) {
      if (!card || !card.id) return;
      explainEntries["card:" + card.id] = {
        en: cardExplainText(card, "en"),
        zh: cardExplainText(card, "zh")
      };
    });
  }

  function helpReferences(l) {
    var ref = reference();
    if (!ref) return "";
    var rows = Object.keys(ref).map(function (species) {
      var entry = ref[species];
      var pick = function (value) { return value ? (value[l] || value.en || value.zh || "") : "—"; };
      return "<tr><td>" + esc(nameOf(species, null, l)) + "</td><td>" + esc(pick(entry.effect))
        + "</td><td>" + esc(pick(entry.bonus)) + "</td><td>" + esc(pick(entry.score)) + "</td></tr>";
    }).join("");
    var head = l === "zh" ? ["物种", "效果", "奖励", "计分"] : ["Species", "Effect", "Bonus", "Scoring"];
    return "<h3>" + (l === "zh" ? "物种速查" : "Species reference") + "</h3>"
      + "<table><thead><tr>" + head.map(function (label) { return "<th>" + label + "</th>"; }).join("")
      + "</tr></thead><tbody>" + rows + "</tbody></table>";
  }

  function ensureWidgets() {
    if (!explainWidget && panel && typeof window.obgCreateExplain === "function") {
      explainWidget = window.obgCreateExplain({
        gameId: GAME_ID,
        attribute: "data-forest-shuffle-explain",
        explanations: explainEntries,
        root: function () { return panel; },
        button: $("forestShuffleExplainBtn"),
        bypass: ["#forestShuffleHintBtn", "#forestShuffleHelpBtn", "#forestShuffleExplainBtn",
          ".obg-help-dialog", ".obg-hint-dialog", ".fs-results"]
      });
    }
    if (!hintWidget && typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: $("forestShuffleHintBtn"),
        title: { zh: "提示", en: "Hint" },
        render: function (l) { return hintHtml(l); }
      });
    }
  }

  function playableOptions() {
    var out = [];
    var me = you();
    var trees = me && me.forest ? me.forest.trees || [] : [];
    hand().forEach(function (card) {
      if (card.kind !== "split" || !card.halves) return;
      card.halves.forEach(function (half, index) {
        trees.forEach(function (tree) {
          if (canStack((tree.slots || {})[half.slot] || [], half.species, half.slot)) {
            out.push({ card: card, halfIndex: index, half: half, tree: tree, cost: Number(half.cost) || 0 });
          }
        });
      });
    });
    return out;
  }

  function bonusChance() {
    var cards = hand();
    var spare = cards.length - 1;
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var faces = card.kind === "tree"
        ? [{ species: card.species, cost: card.cost, symbol: card.tree_species }]
        : (card.halves || []);
      for (var j = 0; j < faces.length; j += 1) {
        var face = faces[j];
        var symbol = face.symbol;
        var cost = Number(face.cost) || 0;
        if (!symbol || cost <= 0 || cost > spare || !refField(face.species, "bonus")) continue;
        var have = cards.filter(function (other) {
          return other.id !== card.id && (other.payment_symbols || []).indexOf(symbol) >= 0;
        }).length;
        if (have >= cost) return { species: face.species, symbol: symbol, have: have, cost: cost };
      }
    }
    return null;
  }

  function wantedClearingCards() {
    var out = [];
    (view.clearing || []).forEach(function (card) {
      if (out.length >= 2) return;
      if (card.kind === "tree") out.push(nameOf(card.species, card.name));
    });
    return out;
  }

  function hintItems(l) {
    var items = [];
    if (!view) return items;
    var zh = l === "zh";
    var nm = function (species) { return nameOf(species, null, l); };
    var me = you();
    var cards = hand();
    var trees = me && me.forest ? me.forest.trees || [] : [];
    var pend = pending();
    if (view.game_over) {
      items.push({
        title: zh ? "确认结算" : "Confirm the results",
        body: zh ? "在结算面板里看每位玩家的得分来源，然后点 Confirm result。所有人确认后才会出现 Play Again。"
          : "Read where every point came from in the results panel, then press Confirm result. Play Again appears once everyone has confirmed."
      });
      return items;
    }
    if (!isYourTurn()) {
      items.push({
        title: zh ? "等待 " + playerName(currentActor()) : "Wait for " + playerName(currentActor()),
        body: zh ? "先看手牌：哪些能放进空位，哪些带有和其他牌相同的树符号，可以留作支付。"
          : "Plan ahead: look for cards that fit your open slots and for cards sharing tree symbols that you can keep for payment."
      });
      return items;
    }
    if (pend && pend.type === "raccoon") {
      items.push({
        title: zh ? "先挑不要的手牌" : "Tuck the cards you do not need",
        body: zh ? "点手牌把它们放进洞穴，再点 Confirm cave。每放一张就抽回一张。"
          : "Tap hand cards to tuck them under your cave, then press Confirm cave. You draw one card for each card tucked."
      });
      return items;
    }
    if (pend && pend.type === "free_play") {
      var freeOptions = playableOptions().filter(function (option) {
        return halfAllowed(option.card, option.halfIndex);
      });
      if (freeOptions.length) {
        items.push({
          title: zh ? "免费打出 " + nm(freeOptions[0].half.species) : "Play " + nm(freeOptions[0].half.species) + " for free",
          body: zh ? "你有符合条件并且有合法位置的牌。免费牌不用支付，但不会触发它自己的效果和奖励。"
            : "You hold a matching card with a legal slot. A free card costs nothing but skips its own effect and bonus."
        });
      }
      items.push({
        title: zh ? "或者结束免费出牌" : "Or finish the free play",
        body: zh ? "没有合适的牌时点 Finish，回到正常回合。" : "If nothing fits, press Finish to return to your normal turn."
      });
      return items;
    }

    var spare = cards.length - 1;
    var treeCards = cards.filter(function (card) { return card.kind === "tree" && (Number(card.cost) || 0) <= spare; });
    var options = playableOptions().filter(function (option) { return option.cost <= spare; });
    var openSlots = 0;
    trees.forEach(function (tree) {
      SIDES.forEach(function (side) { if (!((tree.slots || {})[side] || []).length) openSlots += 1; });
    });
    if (view.winter_count >= 2) {
      items.push({
        title: zh ? "第三张冬季牌随时结束游戏" : "The third winter can end the game",
        body: zh ? "优先拿确定的分数，不要再为长远组合投入。" : "Take sure points now instead of setting up slow combinations."
      });
    }
    if (cards.length >= 9) {
      items.push({
        title: zh ? "手牌快满了" : "Your hand is almost full",
        body: zh ? "先打出一张牌。手里有 9 张时只能抽 1 张，10 张时不能抽牌。"
          : "Play a card first. With 9 cards you can draw only 1, and with 10 you cannot draw."
      });
    }
    if (!trees.length) {
      if (treeCards.length) {
        treeCards.sort(function (a, b) { return (Number(a.cost) || 0) - (Number(b.cost) || 0); });
        items.push({
          title: zh ? "先种 " + nm(treeCards[0].species) : "Plant " + nm(treeCards[0].species) + " first",
          body: zh ? "你还没有树，动物和植物没有位置可放。种一棵树会开出四个位置。"
            : "You have no tree yet, so animals and plants have nowhere to go. A tree opens four slots."
        });
      } else {
        items.push({
          title: zh ? "先打一张树苗" : "Play a sapling first",
          body: zh ? "任意手牌都能免费当作树苗，同样提供四个位置。" : "Any hand card can become a sapling for free and gives you four slots."
        });
      }
    } else if (openSlots === 0 && treeCards.length) {
      items.push({
        title: zh ? "再种一棵树" : "Plant another tree",
        body: zh ? "现有树的位置都满了，新树会再开四个位置。" : "Every slot on your trees is taken. A new tree opens four more."
      });
    }
    if (options.length) {
      options.sort(function (a, b) { return a.cost - b.cost; });
      var best = options[0];
      items.push({
        title: zh ? "打出 " + nm(best.half.species) : "Play " + nm(best.half.species),
        body: best.cost === 0
          ? (zh ? "费用为 0，不花手牌就能得分。" : "It costs 0, so it scores without spending hand cards.")
          : (zh ? "费用 " + best.cost + "，你有合法位置可以放。" : "It costs " + best.cost + " and you have a legal slot for it.")
      });
    }
    var bonus = bonusChance();
    if (bonus) {
      items.push({
        title: zh ? "可以触发奖励" : "A bonus is within reach",
        body: zh ? nm(bonus.species) + " 的奖励要求全部用带 " + nm(bonus.symbol) + " 符号的牌支付，你手里有 " + bonus.have + " 张。"
          : nm(bonus.species) + " needs every payment card to carry the " + nm(bonus.symbol) + " symbol. You hold " + bonus.have + " such cards."
      });
    }
    if (!treeCards.length && !options.length) {
      var wanted = wantedClearingCards();
      items.push({
        title: zh ? "抽牌补充手牌" : "Draw to refill",
        body: wanted.length
          ? (zh ? "林间空地里有 " + wanted.join("、") + "，值得优先拿。" : "The clearing offers " + wanted.join(", ") + ", which is worth taking.")
          : (zh ? "没有能打的牌，抽两张，优先拿林间空地里有用的明牌。" : "Nothing is playable, so draw two and prefer useful face-up cards from the clearing.")
      });
    }
    return items.slice(0, 4);
  }

  function hintHtml(l) {
    var items = hintItems(l);
    if (!items.length) return "";
    return '<ol class="fs-hint-list">' + items.map(function (item) {
      return "<li><strong>" + esc(item.title) + "</strong><span>" + esc(item.body) + "</span></li>";
    }).join("") + "</ol>";
  }

  function tipText(key) {
    var c = TIPS[lang()] || TIPS.en;
    if (key.indexOf("species:") === 0) {
      var species = key.slice(8);
      var detail = refField(species, "detail");
      return detail ? nameOf(species) + " — " + detail : nameOf(species);
    }
    if (key.indexOf("tag:") === 0) return c.tag.replace("{tag}", tagLabel(key.slice(4)));
    return c[key] || "";
  }

  function tipTarget(node) {
    if (!node || !node.closest) return null;
    var target = node.closest("[data-fs-tip]");
    return target && panel && panel.contains(target) ? target : null;
  }

  function hideTip() {
    var tip = $("forestShuffleTooltip");
    if (tip) tip.hidden = true;
    if (tooltipTimer) {
      clearTimeout(tooltipTimer);
      tooltipTimer = null;
    }
  }

  function showTip(target, sticky) {
    var tip = $("forestShuffleTooltip");
    var text = tipText(target.getAttribute("data-fs-tip"));
    if (!tip || !text) return;
    tip.textContent = text;
    tip.hidden = false;
    var box = target.getBoundingClientRect();
    var width = tip.offsetWidth;
    var height = tip.offsetHeight;
    var left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
    var top = box.top - height - 6;
    if (top < 8) top = box.bottom + 6;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
    if (tooltipTimer) clearTimeout(tooltipTimer);
    tooltipTimer = sticky ? setTimeout(hideTip, 3000) : null;
  }

  function syncTabs() {
    var board = $("forestShuffleBoard");
    if (board) board.setAttribute("data-tab", tab);
    var tabsEl = $("forestShuffleTabs");
    if (tabsEl) {
      Array.prototype.forEach.call(tabsEl.querySelectorAll("[data-fs-tab]"), function (node) {
        node.setAttribute("aria-selected", String(node.getAttribute("data-fs-tab") === tab));
      });
    }
    var c = copy();
    var forestTab = $("forestShuffleTabForest");
    var clearingTab = $("forestShuffleTabClearing");
    if (forestTab) forestTab.textContent = "🌳 " + c.forest;
    if (clearingTab) clearingTab.textContent = "🍂 " + c.clearing + " (" + (view && view.clearing ? view.clearing.length : 0) + ")";
  }

  function syncHelpLanguage() {
    if (helpLangTouched || typeof window.obgHelpSetLang !== "function") return;
    var wanted = lang();
    if (typeof window.obgHelpLang === "function" && window.obgHelpLang() === wanted) return;
    syncingHelpLang = true;
    window.obgHelpSetLang(wanted);
    syncingHelpLang = false;
  }

  function render() {
    if (!panel) return;
    ensureWidgets();
    buildExplainEntries();
    if (!view) return;
    renderStatus();
    renderTicker();
    renderHand();
    renderClearing();
    renderForest();
    renderResults();
    syncTabs();
    var rc = $("roomControlsPanel");
    if (rc) rc.classList.toggle("fs-turn", isYourTurn());
    if (explainWidget) explainWidget.refresh();
    if (hintWidget) hintWidget.refresh();
  }

  function renderGameState(data) {
    if (!data || !data.view) return;
    view = data.view;
    if (typeof currentGameType !== "undefined" && currentGameType !== GAME_ID) {
      currentGameType = GAME_ID;
      if (typeof setGamePanelVisibility === "function") setGamePanelVisibility(GAME_ID);
    }
    preferredLanguage = lang();
    syncHelpLanguage();
    sanitize();
    pushEvents(data.events);
    render();
    if (typeof logGameEvents === "function") logGameEvents(data);
  }

  function clearState() {
    view = null;
    events = [];
    tickerOpen = false;
    resultsDismissed = false;
    clearSelection();
    hideTip();
    var dialog = $("forestShuffleResults");
    if (dialog && dialog.open) dialog.close();
    ["forestShuffleStatus", "forestShuffleTicker", "forestShuffleHand", "forestShuffleClearing",
      "forestShufflePlayers", "forestShuffleTray", "forestShuffleHandActions", "forestShuffleClearingActions"]
      .forEach(function (id) { clearNode($(id)); });
    var rc = $("roomControlsPanel");
    if (rc) rc.classList.remove("fs-turn");
  }

  function showHeaderActions(show) {
    if (headerActions) headerActions.style.display = show ? "flex" : "none";
    if (!show) {
      if (explainWidget) explainWidget.exit();
      if (hintWidget) hintWidget.close();
      hideTip();
      clearSelection();
    }
  }

  function setLanguage(language) {
    preferredLanguage = language === "zh" ? "zh" : "en";
    if (view) render();
  }

  function bind() {
    var helpBtn = $("forestShuffleHelpBtn");
    var explainBtn = $("forestShuffleExplainBtn");
    var hintBtn = $("forestShuffleHintBtn");
    var tabsEl = $("forestShuffleTabs");
    var dialog = $("forestShuffleResults");
    var tray = $("forestShuffleTray");
    if (tray) tray.setAttribute("data-fs-interactive", "true");
    if (helpBtn) {
      helpBtn.addEventListener("click", function () {
        if (explainWidget) explainWidget.exit();
        if (typeof window.obgOpenGameHelp === "function") {
          window.obgOpenGameHelp(GAME_ID, {
            references: { zh: helpReferences("zh"), en: helpReferences("en") }
          });
        }
      });
    }
    if (explainBtn) explainBtn.addEventListener("click", function () { if (explainWidget) explainWidget.toggle(); });
    if (hintBtn) hintBtn.addEventListener("click", function () { if (hintWidget) hintWidget.open(); });
    if (tabsEl) {
      tabsEl.addEventListener("click", function (event) {
        var node = event.target.closest("[data-fs-tab]");
        if (!node) return;
        tab = node.getAttribute("data-fs-tab") === "clearing" ? "clearing" : "forest";
        syncTabs();
      });
    }
    if (panel) {
      panel.addEventListener("click", function (event) {
        if (event.target.closest("[data-fs-interactive], button, dialog, [data-fs-tip]")) return;
        if (hasSelection()) {
          clearSelection();
          render();
        }
      });
    }
    if (dialog) dialog.addEventListener("close", function () { resultsDismissed = true; });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (hasSelection()) {
        clearSelection();
        render();
      }
    });
    document.addEventListener("obg:help-lang", function () {
      if (!syncingHelpLang) helpLangTouched = true;
    });
    document.addEventListener("pointerover", function (event) {
      if (event.pointerType === "touch") return;
      var target = tipTarget(event.target);
      if (target) showTip(target, false);
    });
    document.addEventListener("pointerout", function (event) {
      if (event.pointerType === "touch") return;
      if (tipTarget(event.target)) hideTip();
    });
    document.addEventListener("click", function (event) {
      var target = tipTarget(event.target);
      if (!target || event.target.closest("[data-fs-interactive], button")) return;
      showTip(target, true);
    }, true);
    window.addEventListener("scroll", hideTip, true);
  }

  function init() {
    panel = $("forestShufflePanel");
    headerActions = $("forestShuffleHeaderActions");
    buildExplainEntries();
    ensureWidgets();
    bind();
  }

  init();

  window.renderForestShuffleGameState = renderGameState;
  window.clearForestShuffleState = clearState;
  window.showForestShuffleHeaderActions = showHeaderActions;
  window.setForestShuffleLanguage = setLanguage;
})();
