(() => {
  "use strict";

  const GAME_ID = "skyscraper";
  const panel = document.getElementById("skyscraperPanel");
  const header = document.getElementById("skyscraperHeaderActions");
  const configBox = document.getElementById("skyscraperConfigBox");
  const byId = (suffix) => document.getElementById("skyscraper" + suffix);

  const KINDS = {
    floor: { label: "Floor", icon: "🧱" },
    wild: { label: "Wild", icon: "❓" },
    watchdog: { label: "Watchdog", icon: "🐶" },
    bone: { label: "Bone", icon: "🍖" },
    jackhammer: { label: "Jackhammer", icon: "🔨" },
    wrecking_ball: { label: "Wrecking Ball", icon: "💣" },
    milkshake: { label: "Milkshake", icon: "🍹" },
    donut: { label: "Donut Truck", icon: "🍩" },
    thief: { label: "Thief", icon: "🕵️" },
    master_thief: { label: "Master Thief", icon: "🎩" }
  };
  const KIND_ORDER = ["floor", "wild", "watchdog", "bone", "jackhammer", "wrecking_ball",
    "milkshake", "donut", "thief", "master_thief"];

  const SKYSCRAPER_EXPLAIN = {
    status: {
      zh: "Status · 状态：现在轮到谁，或者本局是否结束。轮到你时收起的房间控制会显示红边。",
      en: "Status: whose turn it is or whether the game is over. The collapsed room controls show a red edge on your turn."
    },
    target: {
      zh: "Target(🏗️) · 目标层数：先建到 4 层或 5 层的玩家立刻获胜，在房间配置里选择。",
      en: "Target (🏗️): the first player to finish 4 or 5 floors wins at once. It is chosen in the room configuration."
    },
    deck: {
      zh: "Deck(🂠) 与 Discard(♻️) · 牌堆和弃牌堆：回合开始和补牌都从牌堆抽。牌堆空了会把弃牌堆洗回去。",
      en: "Deck (🂠) and Discard (♻️): you draw from the deck at the start of your turn and when refilling. When the deck runs out, the discard pile is shuffled back in."
    },
    tower: {
      zh: "Tower · 玩家塔楼：显示名字、手牌张数(🃏)、已建层数和待跳过的标记。最上面一层是顶楼。",
      en: "Tower: a player's name, hand size (🃏), floors built and pending skip markers. The highest floor is the top floor."
    },
    floor: {
      zh: "Floor(🧱) · 楼层：每层由两张并排的牌组成，两张点数相加必须等于 9。顶楼会被偷牌和拆除牌攻击，较低的楼层是安全的。",
      en: "Floor (🧱): two cards side by side that must add up to 9. The top floor is exposed to steals and demolition, and lower floors are safe."
    },
    watchdog: {
      zh: "Watchdog(🐶) · 看门狗：保护这一层，不能被偷牌，也不能被凿岩锤拆。只有拆除球或骨头能对付它。",
      en: "Watchdog (🐶): protects this floor from steals and from the jackhammer. Only the wrecking ball or a bone gets past it."
    },
    card_floor: {
      zh: "Number card · 数字牌：1 到 8 各四张。打出两张相加等于 9 的数字牌就能建一层。",
      en: "Number card: values 1 to 8, four of each. Play two number cards that add up to 9 to build a floor."
    },
    card_wild: {
      zh: "Wild(❓) · 百搭牌：可以与任意一张数字牌组层，它代表的点数是 9 减去那张牌的点数。两张百搭牌不能组层，也不能先出百搭牌再去偷牌。",
      en: "Wild (❓): pairs with any one number card and stands for 9 minus that card. Two wilds cannot pair, and a wild cannot be the card you play to steal."
    },
    card_watchdog: {
      zh: "Watchdog(🐶) · 看门狗：放在你自己的一层楼旁，每层最多一只，防止这层被偷或被凿岩锤拆。",
      en: "Watchdog (🐶): place it on one of your own floors, one per floor. It blocks steals and the jackhammer."
    },
    card_bone: {
      zh: "Bone(🍖) · 骨头：引走任意一层楼旁的看门狗，骨头和看门狗一起弃置。",
      en: "Bone (🍖): lure away the watchdog on any floor. Both the bone and the watchdog are discarded."
    },
    card_jackhammer: {
      zh: "Jackhammer(🔨) · 凿岩锤：摧毁一位对手的顶楼，两张牌都弃置。不能拆有看门狗的楼层。",
      en: "Jackhammer (🔨): destroy an opponent's top floor and discard both cards. It cannot hit a floor with a watchdog."
    },
    card_wrecking_ball: {
      zh: "Wrecking Ball(💣) · 拆除球：摧毁一位对手的顶楼，有看门狗也照拆，看门狗一起弃置。",
      en: "Wrecking ball (💣): destroy an opponent's top floor even when a watchdog guards it. The watchdog is discarded too."
    },
    card_milkshake: {
      zh: "Milkshake(🍹) · 奶昔：放到一位对手面前，他下一回合只能弃掉奶昔，不抽牌也不补牌。",
      en: "Milkshake (🍹): place it in front of an opponent. Their next turn is spent discarding it, with no draw and no refill."
    },
    card_donut: {
      zh: "Donut Truck(🍩) · 甜甜圈小车：所有对手跳过下一回合，你完成当前回合后再进行一个完整回合。",
      en: "Donut truck (🍩): every opponent skips their next turn, and you take one extra full turn after this one."
    },
    card_thief: {
      zh: "Thief(🕵️) · 小偷：选一位对手，随机暗抽他 1 张手牌加入你的手牌。",
      en: "Thief (🕵️): choose an opponent and take one random card from their hand into yours."
    },
    card_master_thief: {
      zh: "Master Thief(🎩) · 神偷：从每位对手手里各偷 1 张牌，偷来的牌本回合可以打出，也可以留下。",
      en: "Master thief (🎩): take one random card from every opponent's hand. Stolen cards may be played this turn or kept."
    },
    hand: {
      zh: "Your hand · 你的手牌：点一张牌，合法目标会高亮，再点目标后在原地确认。点其他位置取消选择。",
      en: "Your hand: tap a card to highlight its legal targets, tap a target, then confirm in place. Tap anywhere else to cancel."
    },
    end_turn: {
      zh: "End turn · 结束回合：一个回合里可以先打出任意数量的牌。手牌少于 3 张时，回合结束会补到 3 张。",
      en: "End turn: you may play any number of cards before ending. A hand smaller than 3 cards is refilled to 3."
    },
    prompt: {
      zh: "Prompt · 操作提示：告诉你选中的牌可以去哪里，以及下一步该做什么。",
      en: "Prompt: tells you where the selected card can go and what to do next."
    },
    hand_count: {
      zh: "Hand size(🃏) · 手牌张数：对手的手牌内容是隐藏的，只显示张数。手牌达到 8 张时回合开始不抽牌。",
      en: "Hand size (🃏): opponents' cards are hidden, only the count is shown. A player holding 8 cards does not draw at the start of their turn."
    },
    milkshake_marker: {
      zh: "Milkshake marker(🍹) · 奶昔标记：这名玩家下一回合会被跳过。多个标记也只跳过一次回合。",
      en: "Milkshake marker (🍹): this player skips their next turn. Several markers still skip only one turn."
    },
    skip_marker: {
      zh: "Skip marker(⏭️) · 跳过标记：甜甜圈小车让这名玩家跳过下一回合。",
      en: "Skip marker (⏭️): the donut truck makes this player skip their next turn."
    },
    log: {
      zh: "Move log · 行动记录：按时间倒序列出本局的公开行动，涉及你的条目会高亮。",
      en: "Move log: the public actions of this game, newest first. Entries that involve you are highlighted."
    },
    final: {
      zh: "Final results · 终局面板：列出每位玩家的楼层数和各项统计，所有真人确认后才会出现 Play Again。",
      en: "Final results: every player's floors and statistics. Play Again appears once every human player has confirmed."
    },
    confirm: {
      zh: "Confirm · 确认：确认已经看完最终结果。所有真人玩家都确认后才会解锁 Play Again。",
      en: "Confirm: acknowledge the final results. Play Again unlocks once every human player has confirmed."
    },
    play_again: {
      zh: "Play Again · 再来一局：用同样的玩家和目标层数原地开一局新游戏。",
      en: "Play Again: start a fresh game in place with the same players and target floors."
    }
  };

  const SKYSCRAPER_HELP_CONFIG = {
    gameId: GAME_ID,
    title: { zh: "摩天大楼 · GoTown", en: "Skyscraper · GoTown" },
    basic: {
      win: {
        zh: "每一层由两张相加等于 9 的牌并排组成。先建到目标层数（标准局 5 层，短局 4 层）的玩家立刻获胜。",
        en: "Every floor is two cards side by side that add up to 9. The first player to finish the target floors (5 in the standard game, 4 in the short game) wins at once."
      },
      turn: {
        zh: "回合开始抽 1 张（手里已有 8 张时不抽），可以按任意顺序打出任意数量的牌，然后结束回合。手牌少于 3 张时补到 3 张。",
        en: "At the start of your turn draw 1 card (not if you already hold 8), play any number of cards in any order, then end your turn. A hand smaller than 3 cards is refilled to 3."
      },
      key: {
        zh: "凑 9 建层最快。手里没有对子时，用一张数字牌去偷对手顶楼的牌也能建层，还能让对手少一层。",
        en: "Building with a pair that makes 9 is the fastest route. With no pair in hand, steal a card from an opponent's top floor with a number card to build a floor and cost them one."
      }
    },
    sections: [
      {
        id: "goal",
        label: { zh: "目标与准备", en: "Goal and setup" },
        html: {
          zh: "<p>2 到 4 人。牌共 54 张：数字牌 1 到 8 各 4 张，百搭牌(❓) 4 张，特殊牌 18 张。开局每人 5 张，其余组成牌堆(🂠)，旁边是弃牌堆(♻️)。</p><p>随机决定起始玩家，按座位顺序轮流行动。先建到目标层数的玩家立刻获胜。</p>",
          en: "<p>For 2 to 4 players. The deck has 54 cards: four each of 1 to 8, four wilds (❓) and 18 special cards. Everyone starts with 5 cards, the rest forms the deck (🂠) with a discard pile (♻️) beside it.</p><p>The start player is random and turns follow seat order. The first player to reach the target floors wins immediately.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合流程", en: "Your turn" },
        html: {
          zh: "<p>1. 回合开始抽 1 张，手里已有 8 张时不抽。</p><p>2. 可以按任意顺序打出任意数量的牌，也可以一张都不打。</p><p>3. 结束回合时手牌少于 3 张就补到 3 张，3 张及以上不补。牌堆空了会把弃牌堆洗回去。</p>",
          en: "<p>1. Draw 1 card at the start of your turn, unless you already hold 8 cards.</p><p>2. Play any number of cards in any order, or none at all.</p><p>3. When you end your turn, refill your hand to 3 cards if it is smaller. If the deck is empty, the discard pile is shuffled back in.</p>"
        }
      },
      {
        id: "build",
        label: { zh: "建层与偷牌", en: "Build and steal" },
        html: {
          zh: "<p><strong>建层</strong>：打出两张相加等于 9 的数字牌，并排放在自己面前，可以叠在已有楼层上。</p><p><strong>百搭牌(❓)</strong>：可以与任意一张数字牌组层，它代表的点数是 9 减去那张牌的点数。两张百搭牌不能组层，也不能先出百搭牌再去偷牌。</p><p><strong>偷牌建层</strong>：打出一张数字牌，再选一位对手顶楼的一张牌，两张相加也要等于 9。偷来的牌立刻和你的牌组成新的一层，对手那一层剩下的牌弃置，这一层消失。只能偷顶楼，有看门狗(🐶)的楼层偷不到。偷到百搭牌时，它保留原来的代表点数。</p><p class='skyscraper-rule-example'>对手顶楼是 3 和 6：你出 6 偷走 3，6 + 3 = 9，你多一层，对手少一层。</p>",
          en: "<p><strong>Build</strong>: play two number cards that add up to 9 and place them side by side as a new floor on top of your tower.</p><p><strong>Wild (❓)</strong>: pairs with any one number card and stands for 9 minus that card. Two wilds cannot pair, and a wild cannot be the card you play to steal.</p><p><strong>Steal and build</strong>: play one number card and take one card from an opponent's top floor so the two add up to 9. The stolen card joins your card as a new floor at once, and the other card of that floor is discarded so the floor disappears. Only the top floor can be stolen, and never one with a watchdog (🐶). A stolen wild keeps the value it already stood for.</p><p class='skyscraper-rule-example'>Top floor 3 and 6: play 6 to steal the 3. 6 + 3 = 9, you gain a floor and the opponent loses one.</p>"
        }
      },
      {
        id: "attack",
        label: { zh: "拆除与防御", en: "Wreck and defend" },
        html: {
          zh: "<p><strong>看门狗(🐶)</strong>：放在你自己的一层楼旁，每层最多一只。有看门狗的楼层不能被偷，也不能被凿岩锤拆。</p><p><strong>骨头(🍖)</strong>：引走任意一层楼旁的看门狗，骨头和看门狗都弃置。</p><p><strong>凿岩锤(🔨)</strong>：摧毁一位对手的顶楼，两张牌都弃置，不能拆有看门狗的楼层。</p><p><strong>拆除球(💣)</strong>：摧毁一位对手的顶楼，有看门狗也照拆，看门狗一起弃置。</p>",
          en: "<p><strong>Watchdog (🐶)</strong>: place it on one of your own floors, one per floor. A floor with a watchdog cannot be stolen or hit by a jackhammer.</p><p><strong>Bone (🍖)</strong>: lure away the watchdog on any floor. Both the bone and the watchdog are discarded.</p><p><strong>Jackhammer (🔨)</strong>: destroy an opponent's top floor and discard both cards. It cannot hit a floor with a watchdog.</p><p><strong>Wrecking ball (💣)</strong>: destroy an opponent's top floor even with a watchdog on it. The watchdog is discarded too.</p>"
        }
      },
      {
        id: "specials",
        label: { zh: "偷手牌与跳过", en: "Hand theft and skips" },
        html: {
          zh: "<p><strong>小偷(🕵️)</strong>：选一位对手，随机暗抽他 1 张手牌加入你的手牌。</p><p><strong>神偷(🎩)</strong>：从每位对手手里各偷 1 张，偷来的牌本回合可以打出，也可以留下。</p><p><strong>奶昔(🍹)</strong>：放到一位对手面前，他下一回合只能弃掉这杯奶昔，不抽牌也不补牌。放多杯也只跳过一回合。</p><p><strong>甜甜圈小车(🍩)</strong>：所有对手跳过下一回合，你结束当前回合后再进行一个完整回合。</p>",
          en: "<p><strong>Thief (🕵️)</strong>: choose an opponent and take one random card from their hand into yours.</p><p><strong>Master thief (🎩)</strong>: take one random card from every opponent. Stolen cards may be played this turn or kept.</p><p><strong>Milkshake (🍹)</strong>: place it in front of an opponent. Their next turn is spent discarding it, with no draw and no refill. Several milkshakes still skip only one turn.</p><p><strong>Donut truck (🍩)</strong>: every opponent skips their next turn, and you take one extra full turn after this one.</p>"
        }
      },
      {
        id: "online",
        label: { zh: "线上操作", en: "Online notes" },
        html: {
          zh: "<p>点一张手牌，合法目标会高亮，再点目标后在原地按 Confirm 或 Cancel。点其他位置取消选择。End turn 结束回合。</p><p>对手的手牌内容是隐藏的，只显示张数。AI 只看自己的手牌和桌面上的公开信息，不会偷看暗牌。</p><p>终局面板会列出每位玩家的楼层和统计，所有真人确认后才会出现 Play Again。轮到你时收起的房间控制会显示红边。</p>",
          en: "<p>Tap a hand card to highlight its legal targets, tap a target, then press Confirm or Cancel in place. Tap anywhere else to clear the selection. End turn finishes your turn.</p><p>Opponents' hands are hidden and only their card counts are shown. The AI reads only its own hand and public table information.</p><p>The final panel lists every player's floors and statistics, and Play Again appears once all human players have confirmed. The collapsed room controls show a red edge on your turn.</p>"
        }
      }
    ]
  };

  let view = null;
  let selectedCardId = null;
  let pending = null;
  let targets = { hand: new Map(), floors: new Map(), towers: new Map() };
  let sending = false;
  let sendTimer = null;
  let tipTimer = null;
  let configDirty = false;
  let helpWidget = null;
  let explainWidget = null;
  let hintWidget = null;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value != null) node.textContent = value;
    return node;
  }
  function text(suffix, value) { byId(suffix).textContent = value; }
  function tip(node, message, key) {
    node.dataset.skyscraperTip = message;
    node.tabIndex = 0;
    if (key) node.dataset.skyscraperExplain = key;
    return node;
  }
  function playerRow(playerId) {
    return (view?.players || []).find((player) => player.player_id === playerId) || null;
  }
  function playerName(playerId) {
    return playerRow(playerId)?.name || playerId || "—";
  }
  function handCard(cardId) {
    return (view?.your_hand || []).find((card) => card.id === cardId) || null;
  }
  function kindInfo(kind) { return KINDS[kind] || { label: kind, icon: "🃏" }; }
  function can(kind) {
    return !sending && Boolean(view) && view.legal_actions.includes(kind) && socket.connected;
  }
  function yourTurn() {
    return Boolean(view) && view.phase === "playing" && view.current_turn === view.you;
  }
  function canAct() { return yourTurn() && !sending && socket.connected; }

  function cardText(card) {
    if (card.kind === "floor") return String(card.value);
    if (card.kind === "wild") return card.value == null ? "❓" : "❓=" + card.value;
    return kindInfo(card.kind).icon;
  }
  function cardsText(cards) { return (cards || []).map(cardText).join(" + "); }

  /* ---------------- tooltip ---------------- */
  function hideTip() {
    clearTimeout(tipTimer);
    byId("Tooltip")?.classList.add("hidden");
  }
  function showTip(target, autoHide) {
    if (!target || target.classList.contains("is-target") || target.closest("[data-sky-target]")
      || explainWidget?.isActive() || helpWidget?.isOpen() || hintWidget?.isOpen()) return;
    const message = target.dataset.skyscraperTip;
    if (!message) return;
    const tooltip = byId("Tooltip");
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

  /* ---------------- selection and targets ---------------- */
  function clearSelection() {
    selectedCardId = null;
    pending = null;
    targets = { hand: new Map(), floors: new Map(), towers: new Map() };
  }
  function computeTargets(cardId) {
    const result = { hand: new Map(), floors: new Map(), towers: new Map() };
    const card = handCard(cardId);
    const options = view?.options;
    if (!card || !options) return result;
    if (card.kind === "floor" || card.kind === "wild") {
      (options.build_pairs || []).forEach((pair) => {
        if (!pair.includes(cardId)) return;
        const other = pair[0] === cardId ? pair[1] : pair[0];
        result.hand.set(other, { action: { type: "build", cards: [cardId, other].sort((a, b) => a - b) }, anchor: "hand" });
      });
      (options.steal_builds || []).filter((item) => item.card_id === cardId).forEach((item) => {
        const victim = playerRow(item.target_player);
        if (!victim || !victim.floors.length) return;
        const floorIndex = victim.floors.length - 1;
        const stolen = victim.floors[floorIndex].cards.find((entry) => entry.id === item.target_card_id);
        result.floors.set("card:" + item.target_player + ":" + floorIndex + ":" + item.target_card_id, {
          action: { type: "steal_build", card_id: cardId, target_player: item.target_player, target_card_id: item.target_card_id },
          anchor: "tower:" + item.target_player,
          label: "Steal " + (stolen ? cardText(stolen) : "a card") + " from " + playerName(item.target_player) + " and build a floor."
        });
      });
    } else if (card.kind === "watchdog") {
      (options.watchdog || []).filter((item) => item.card_id === cardId).forEach((item) => {
        result.floors.set("floor:" + view.you + ":" + item.floor_index, {
          action: { type: "watchdog", card_id: cardId, floor_index: item.floor_index },
          anchor: "tower:" + view.you,
          label: "Put a watchdog 🐶 on your floor " + (item.floor_index + 1) + "."
        });
      });
    } else if (card.kind === "bone") {
      (options.bones || []).filter((item) => item.card_id === cardId).forEach((item) => {
        result.floors.set("floor:" + item.target_player + ":" + item.floor_index, {
          action: { type: "bone", card_id: cardId, target_player: item.target_player, floor_index: item.floor_index },
          anchor: "tower:" + item.target_player,
          label: "Lure away " + playerName(item.target_player) + "'s watchdog on floor " + (item.floor_index + 1) + "."
        });
      });
    } else if (card.kind === "jackhammer" || card.kind === "wrecking_ball") {
      (options.demolish || []).filter((item) => item.card_id === cardId).forEach((item) => {
        result.towers.set(item.target_player, {
          action: { type: "demolish", card_id: cardId, target_player: item.target_player },
          anchor: "tower:" + item.target_player,
          label: "Demolish " + playerName(item.target_player) + "'s top floor with the " + kindInfo(card.kind).label + " " + kindInfo(card.kind).icon + "."
        });
      });
    } else if (card.kind === "thief") {
      (options.thief || []).filter((item) => item.card_id === cardId && item.target_player).forEach((item) => {
        result.towers.set(item.target_player, {
          action: { type: "thief", card_id: cardId, target_player: item.target_player },
          anchor: "tower:" + item.target_player,
          label: "Steal one random card from " + playerName(item.target_player) + "'s hand."
        });
      });
    } else if (card.kind === "milkshake") {
      (options.milkshake || []).filter((item) => item.card_id === cardId).forEach((item) => {
        result.towers.set(item.target_player, {
          action: { type: "milkshake", card_id: cardId, target_player: item.target_player },
          anchor: "tower:" + item.target_player,
          label: "Send a milkshake 🍹 to " + playerName(item.target_player) + ". Their next turn is skipped."
        });
      });
    }
    return result;
  }
  function targetCount() { return targets.hand.size + targets.floors.size + targets.towers.size; }
  function targetForKey(key) {
    return targets.hand.get(Number(key.replace(/^hand:/, "")))
      || targets.floors.get(key) || targets.towers.get(key.replace(/^tower:/, "")) || null;
  }
  function describeBuild(pair) {
    const cards = pair.map(handCard).filter(Boolean);
    return "Build a floor with " + cardsText(cards) + ".";
  }
  function selectCard(cardId) {
    const card = handCard(cardId);
    if (!card) return;
    selectedCardId = cardId;
    pending = null;
    targets = computeTargets(cardId);
    if (card.kind === "donut") {
      pending = { action: { type: "donut", card_id: cardId }, anchor: "hand",
        label: "Send the donut truck 🍩: every opponent skips a turn and you take another turn." };
    } else if (card.kind === "master_thief") {
      pending = { action: { type: "thief", card_id: cardId }, anchor: "hand",
        label: "Steal one random card from every opponent's hand." };
    }
  }
  function send(action) {
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => { sending = false; render(); }, 2500);
    clearSelection();
    hideTip();
    render();
    sendAction(action);
  }
  function confirmPending() {
    if (!pending || !canAct()) return;
    send(pending.action);
  }

  /* ---------------- rendering ---------------- */
  function floorTile(card, playerId, floorIndex) {
    const node = element("div", "skyscraper-tile skyscraper-tile-" + card.kind);
    node.dataset.skyscraperExplain = "card_" + card.kind;
    if (card.kind === "floor") {
      node.dataset.value = String(card.value);
      node.append(element("strong", "skyscraper-tile-value", String(card.value)));
    } else if (card.kind === "wild") {
      node.append(element("strong", "skyscraper-tile-value", "?"),
        element("span", "skyscraper-tile-sub", card.value == null ? "wild" : "=" + card.value));
    } else {
      node.append(element("span", "skyscraper-tile-icon", kindInfo(card.kind).icon),
        element("span", "skyscraper-tile-sub", kindInfo(card.kind).label));
    }
    node.dataset.skyscraperTip = kindInfo(card.kind).label + " " + cardText(card);
    if (playerId != null) {
      const key = "card:" + playerId + ":" + floorIndex + ":" + card.id;
      node.dataset.skyAnchor = key;
      if (targets.floors.has(key)) {
        node.classList.add("is-target");
        node.dataset.skyTarget = key;
      }
    }
    return node;
  }
  function renderTower(player, seatIndex) {
    const target = view.config.target_floors;
    const tower = element("article", "skyscraper-tower skyscraper-seat-" + (seatIndex % 4));
    tower.dataset.skyAnchor = "tower:" + player.player_id;
    tower.dataset.skyscraperExplain = "tower";
    tower.dataset.skyscraperTip = player.name + ": " + player.floor_count + " / " + target
      + " floors, " + player.hand_count + " cards in hand.";
    tower.classList.toggle("is-current", view.phase === "playing" && player.player_id === view.current_turn);
    tower.classList.toggle("is-you", player.player_id === view.you);
    tower.classList.toggle("is-winner", view.winner_ids.includes(player.player_id));
    if (targets.towers.has(player.player_id)) {
      tower.classList.add("is-target");
      tower.dataset.skyTarget = "tower:" + player.player_id;
      tower.tabIndex = 0;
    }

    const heading = element("div", "skyscraper-tower-heading");
    heading.append(element("span", "skyscraper-marker"));
    heading.append(tip(element("strong", "skyscraper-name", player.name), player.name));
    const badges = element("div", "skyscraper-badges");
    if (player.player_id === view.you) badges.append(element("span", "skyscraper-badge-you", "You"));
    if (player.is_bot) badges.append(element("span", "", "Bot"));
    if (view.phase === "playing" && player.player_id === view.current_turn) {
      badges.append(element("span", "skyscraper-turn-badge", "Turn"));
    }
    if (view.winner_ids.includes(player.player_id)) badges.append(element("span", "", "🏆"));
    heading.append(badges);
    tower.append(heading);

    const meta = element("div", "skyscraper-tower-meta");
    meta.append(tip(element("span", "skyscraper-floor-count", "🏗️ " + player.floor_count + " / " + target),
      "Floors 🏗️: " + player.floor_count + " of " + target + " built.", "target"));
    meta.append(tip(element("span", "", "🃏 " + player.hand_count),
      "Hand size 🃏: only the count is visible.", "hand_count"));
    if (player.milkshakes) {
      meta.append(tip(element("span", "skyscraper-chip", "🍹" + (player.milkshakes > 1 ? "×" + player.milkshakes : "")),
        "Milkshake 🍹: this player's next turn is skipped.", "milkshake_marker"));
    }
    if (player.skip_turns) {
      meta.append(tip(element("span", "skyscraper-chip", "⏭️"),
        "Skip ⏭️: the donut truck makes this player skip the next turn.", "skip_marker"));
    }
    tower.append(meta);

    const floorsBox = element("div", "skyscraper-floors");
    if (!player.floors.length) floorsBox.append(element("div", "skyscraper-empty", "No floors yet"));
    for (let index = player.floors.length - 1; index >= 0; index -= 1) {
      const floor = player.floors[index];
      const isTop = index === player.floors.length - 1;
      const row = element("div", "skyscraper-floor" + (isTop ? " is-top" : ""));
      const rowKey = "floor:" + player.player_id + ":" + index;
      row.dataset.skyAnchor = rowKey;
      row.dataset.skyscraperExplain = "floor";
      row.dataset.skyscraperTip = "Floor " + (index + 1) + (isTop ? " (top)" : "") + ": "
        + cardsText(floor.cards) + (floor.watchdog ? " · guarded by a watchdog 🐶" : "");
      row.append(element("span", "skyscraper-floor-tag", isTop ? "Top" : "F" + (index + 1)));
      const cards = element("div", "skyscraper-floor-cards");
      floor.cards.forEach((card) => cards.append(floorTile(card, player.player_id, index)));
      row.append(cards);
      if (floor.watchdog) {
        row.append(tip(element("span", "skyscraper-dog", "🐶"),
          "Watchdog 🐶: blocks steals and the jackhammer on this floor.", "watchdog"));
      }
      if (targets.floors.has(rowKey)) {
        row.classList.add("is-target");
        row.dataset.skyTarget = rowKey;
        row.tabIndex = 0;
      }
      floorsBox.append(row);
    }
    tower.append(floorsBox);
    return tower;
  }
  function sortedHand(hand) {
    return (hand || []).slice().sort((first, second) => {
      const rank = (card) => KIND_ORDER.indexOf(card.kind);
      if (rank(first) !== rank(second)) return rank(first) - rank(second);
      if (first.kind === "floor") return first.value - second.value || first.id - second.id;
      return first.id - second.id;
    });
  }
  function renderHand() {
    const container = byId("Hand");
    container.replaceChildren();
    const hand = sortedHand(view.your_hand);
    if (!hand.length) {
      container.append(element("div", "skyscraper-empty", "No cards in hand"));
      return;
    }
    hand.forEach((card) => {
      const button = element("button", "skyscraper-hand-card skyscraper-tile-" + card.kind);
      button.type = "button";
      button.dataset.skyCard = String(card.id);
      button.dataset.skyscraperExplain = "card_" + card.kind;
      button.setAttribute("aria-label", kindInfo(card.kind).label + (card.kind === "floor" ? " " + card.value : ""));
      if (card.kind === "floor") {
        button.dataset.value = String(card.value);
        button.append(element("strong", "skyscraper-tile-value", String(card.value)));
        button.append(element("span", "skyscraper-tile-sub", "needs " + (9 - card.value)));
      } else if (card.kind === "wild") {
        button.append(element("strong", "skyscraper-tile-value", "?"));
        button.append(element("span", "skyscraper-tile-sub", "wild"));
      } else {
        button.append(element("span", "skyscraper-tile-icon", kindInfo(card.kind).icon));
        button.append(element("span", "skyscraper-tile-sub", kindInfo(card.kind).label));
      }
      button.disabled = !canAct();
      if (card.id === selectedCardId) button.classList.add("is-selected");
      if (targets.hand.has(card.id)) button.classList.add("is-target");
      container.append(button);
    });
  }
  function renderPending() {
    panel.querySelectorAll(".skyscraper-mask").forEach((node) => node.remove());
    if (!pending) return;
    const anchor = panel.querySelector('[data-sky-anchor="' + pending.anchor + '"]');
    if (!anchor) { pending = null; return; }
    const mask = element("div", "skyscraper-mask");
    mask.append(element("p", "", pending.label));
    const actions = element("div", "skyscraper-mask-actions");
    const confirm = element("button", "skyscraper-confirm", "Confirm");
    confirm.type = "button";
    confirm.dataset.skyMask = "confirm";
    confirm.disabled = !canAct();
    const cancel = element("button", "skyscraper-cancel", "Cancel");
    cancel.type = "button";
    cancel.dataset.skyMask = "cancel";
    actions.append(confirm, cancel);
    mask.append(actions);
    anchor.append(mask);
  }
  function describeLog(entry) {
    const name = playerName(entry.player_id);
    switch (entry.kind) {
      case "build":
        return name + " built floor " + (entry.floor_index + 1) + " with " + cardsText(entry.cards) + ".";
      case "steal_build":
        return name + " stole a card from " + playerName(entry.target_player)
          + " and built floor " + (entry.floor_index + 1) + " (" + cardsText(entry.cards) + ").";
      case "demolish":
        return name + " demolished " + playerName(entry.target_player) + "'s floor " + (entry.floor_index + 1)
          + " with the " + kindInfo(entry.tool).label + " " + kindInfo(entry.tool).icon + ".";
      case "watchdog":
        return name + " placed a watchdog 🐶 on floor " + (entry.floor_index + 1) + ".";
      case "bone":
        return name + " lured away " + playerName(entry.target_player) + "'s watchdog on floor " + (entry.floor_index + 1) + ".";
      case "thief":
        return entry.tool === "master_thief"
          ? name + " stole one card from every opponent 🎩."
          : name + " stole a card from " + playerName((entry.targets || [])[0]) + " 🕵️.";
      case "milkshake":
        return name + " sent a milkshake 🍹 to " + playerName(entry.target_player) + ".";
      case "donut":
        return name + " sent the donut truck 🍩. Everyone else skips a turn.";
      case "skip":
        return playerName(entry.player_id) + " skipped this turn"
          + (entry.milkshakes ? " (milkshake)" : "") + (entry.donut ? " (donut truck)" : "") + ".";
      case "reshuffle":
        return "Discard pile (" + entry.count + " cards) shuffled back into the deck.";
      case "game_over":
        return "Game over. " + entry.winner_ids.map(playerName).join(" & ") + " won.";
      default:
        return "";
    }
  }
  function involvesYou(entry) {
    return entry.player_id === view.you || entry.target_player === view.you
      || (entry.targets || []).includes(view.you) || (entry.skipped || []).includes(view.you);
  }
  function renderLog() {
    const entries = (view.log || []).filter((entry) => entry.kind !== "turn" && describeLog(entry));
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
      const item = element("li", involvesYou(entry) ? "is-mine" : "", describeLog(entry));
      log.append(item);
    });
    log.scrollTop = previousScroll;
  }
  function promptText() {
    if (!view) return "Waiting for the first deal.";
    if (view.game_over) return "Game over. Review the final results below.";
    if (!playerRow(view.you)) return "You are spectating this table.";
    if (view.current_turn !== view.you) return "Waiting for " + playerName(view.current_turn) + "…";
    if (!socket.connected) return "Connection lost. Use Reconnect to rejoin.";
    if (sending) return "Sending your move…";
    if (pending) return pending.label;
    if (selectedCardId != null) {
      return targetCount()
        ? "Tap a highlighted target, or tap anywhere else to cancel."
        : "This card has no legal target right now. Pick another card or end your turn.";
    }
    return "Your turn: tap a card to play it, or end your turn.";
  }
  function statRows(stats) {
    return [
      ["Floors built", stats.built],
      ["Lost to demolition", stats.lost_demolished],
      ["Lost to theft", stats.lost_stolen],
      ["Cards stolen", stats.cards_stolen],
      ["Skips caused", stats.skips_caused],
      ["Times skipped", stats.skipped],
      ["Watchdogs placed", stats.watchdogs]
    ];
  }
  function renderFinal() {
    const box = byId("Final");
    box.replaceChildren();
    const summary = view.summary;
    if (!summary) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    const winners = summary.rows.filter((row) => row.is_winner).map((row) => row.name).join(" & ");
    const headline = element("h3", "skyscraper-final-title",
      "🏆 " + winners + (summary.rows.filter((row) => row.is_winner).length > 1 ? " share the win" : " wins"));
    box.append(headline);
    box.append(element("p", "skyscraper-final-reason", summary.reason === "target"
      ? "First to finish " + summary.target_floors + " floors."
      : "No more floors could be built. The tallest tower wins."));
    const rows = element("div", "skyscraper-final-rows");
    summary.rows.forEach((row) => {
      const card = element("div", "skyscraper-final-row" + (row.is_winner ? " is-winner" : ""));
      const heading = element("div", "skyscraper-final-heading");
      heading.append(element("strong", "", (row.is_winner ? "🏆 " : "") + row.name));
      heading.append(element("span", "skyscraper-final-floors", "🏗️ " + row.floor_count + " / " + summary.target_floors));
      card.append(heading);
      const stats = element("dl", "skyscraper-final-stats");
      statRows(row.stats || {}).forEach(([label, value]) => {
        const item = element("div", "");
        item.append(element("dt", "", label), element("dd", "", String(value ?? 0)));
        stats.append(item);
      });
      card.append(stats);
      rows.append(card);
    });
    box.append(rows);
    const humans = view.players.filter((player) => !player.is_bot);
    const readyCount = humans.filter((player) => view.ready.includes(player.player_id)).length;
    const confirmRow = element("div", "skyscraper-final-actions");
    confirmRow.append(element("span", "skyscraper-final-ready",
      humans.length ? readyCount + " / " + humans.length + " confirmed" : "No human players"));
    const confirmButton = element("button", "skyscraper-final-confirm",
      view.ready.includes(view.you) ? "Confirmed ✓" : "Confirm");
    confirmButton.type = "button";
    confirmButton.dataset.skyscraperExplain = "confirm";
    confirmButton.disabled = !can("confirm_end");
    confirmButton.addEventListener("click", () => { if (can("confirm_end")) send({ type: "confirm_end" }); });
    confirmRow.append(confirmButton);
    const again = element("button", "skyscraper-final-again", "Play Again");
    again.type = "button";
    again.dataset.skyscraperExplain = "play_again";
    again.disabled = !can("play_again");
    again.addEventListener("click", () => { if (can("play_again")) send({ type: "play_again" }); });
    confirmRow.append(again);
    box.append(confirmRow);
  }
  function render() {
    if (!view) return;
    byId("Waiting")?.classList.add("hidden");
    const playing = view.phase === "playing";
    const mine = Boolean(playerRow(view.you));
    panel.classList.toggle("is-your-turn", yourTurn());
    panel.classList.toggle("is-playing", playing);
    panel.classList.toggle("is-ended", !playing);
    panel.classList.toggle("is-spectator", !mine);
    text("Status", view.game_over ? "Game over"
      : yourTurn() ? "Your turn" : "Waiting for " + playerName(view.current_turn));
    tip(byId("Status"), byId("Status").textContent);
    text("Target", "🏗️ Target " + view.config.target_floors);
    text("Deck", "🂠 " + view.deck_count);
    text("Discard", "♻️ " + view.discard_count);
    const towers = byId("Towers");
    const towerScroll = towers.scrollTop;
    towers.replaceChildren();
    view.players.forEach((player, index) => towers.append(renderTower(player, index)));
    towers.scrollTop = towerScroll;
    byId("HandSection").classList.toggle("hidden", !mine || !playing);
    if (mine && playing) {
      text("HandTitle", "Your hand · " + view.your_hand.length + (view.your_hand.length === 1 ? " card" : " cards"));
      renderHand();
      byId("EndTurn").disabled = !can("end_turn");
    }
    text("Prompt", promptText());
    tip(byId("Prompt"), byId("Prompt").textContent);
    renderFinal();
    renderLog();
    renderPending();
    document.getElementById("roomControlsPanel")?.classList.toggle(
      "skyscraper-turn", yourTurn() && socket.connected
    );
  }

  /* ---------------- help, explain, hint ---------------- */
  function hintMarkup(language) {
    if (typeof window.getSkyscraperHints !== "function") return "";
    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
    ));
    const model = window.getSkyscraperHints(view, language);
    const items = model.items.map((item) =>
      '<li class="skyscraper-hint-item"><span class="skyscraper-hint-priority">' + esc(item.priority) + "</span>"
      + '<div class="skyscraper-hint-content"><h3>' + esc(item.title) + "</h3>"
      + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
      + "</div></li>").join("");
    return '<p class="skyscraper-hint-summary">' + esc(model.summary) + "</p>"
      + '<ol class="skyscraper-hint-list">' + items + "</ol>"
      + model.notes.map((note) => '<p class="skyscraper-hint-note">' + esc(note) + "</p>").join("");
  }
  function initHelpExplainHint() {
    if (helpWidget || typeof window.obgCreateHelp !== "function") return;
    helpWidget = window.obgCreateHelp(SKYSCRAPER_HELP_CONFIG);
    explainWidget = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-skyscraper-explain",
      explanations: SKYSCRAPER_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#skyscraperHelpBtn", "#skyscraperExplainBtn", "#skyscraperHintBtn"]
    });
    if (typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: GAME_ID,
        button: byId("HintBtn"),
        className: "skyscraper-hint-dialog",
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
    const maskButton = event.target.closest("[data-sky-mask]");
    if (maskButton) {
      if (maskButton.dataset.skyMask === "confirm") confirmPending();
      else {
        // Cards that need no target leave nothing to pick, so Cancel drops the selection.
        const card = handCard(selectedCardId);
        pending = null;
        if (!card || card.kind === "donut" || card.kind === "master_thief") clearSelection();
        hideTip();
        render();
      }
      return;
    }
    if (pending) { clearSelection(); hideTip(); render(); return; }
    const targetNode = event.target.closest("[data-sky-target]");
    if (targetNode && canAct()) {
      const entry = targetForKey(targetNode.dataset.skyTarget);
      if (entry) {
        pending = { action: entry.action, anchor: entry.anchor, label: entry.label };
        hideTip();
        render();
        return;
      }
    }
    const cardNode = event.target.closest("[data-sky-card]");
    if (cardNode && canAct()) {
      const cardId = Number(cardNode.dataset.skyCard);
      if (selectedCardId != null && targets.hand.has(cardId)) {
        const pair = [selectedCardId, cardId].sort((a, b) => a - b);
        pending = { action: { type: "build", cards: pair }, anchor: "hand", label: describeBuild(pair) };
      } else if (selectedCardId === cardId) {
        clearSelection();
      } else {
        selectCard(cardId);
      }
      hideTip();
      render();
      return;
    }
    const tipNode = event.target.closest("[data-skyscraper-tip]");
    if (tipNode) showTip(tipNode, true);
    else hideTip();
    if (selectedCardId != null) { clearSelection(); render(); }
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const targetNode = event.target.closest("[data-sky-target]");
    if (targetNode && canAct()) {
      event.preventDefault();
      targetNode.click();
    }
  });
  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showTip(event.target.closest("[data-skyscraper-tip]"), false);
  });
  panel.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") hideTip();
  });
  panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-skyscraper-tip]"), false));
  panel.addEventListener("focusout", hideTip);
  byId("EndTurn").addEventListener("click", () => {
    if (!can("end_turn")) return;
    send({ type: "end_turn" });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.classList.contains("hidden")) return;
    explainWidget?.exit();
    hideTip();
    if (pending || selectedCardId != null) { clearSelection(); render(); }
  }, true);
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  function clearState() {
    view = null;
    sending = false;
    clearTimeout(sendTimer);
    clearSelection();
    explainWidget?.exit();
    hintWidget?.close();
    hideTip();
    byId("Towers")?.replaceChildren();
    byId("Hand")?.replaceChildren();
    byId("Log")?.replaceChildren();
    byId("Final")?.replaceChildren();
    byId("Final")?.classList.add("hidden");
    byId("Announce")?.classList.add("hidden");
    byId("Waiting")?.classList.remove("hidden");
    byId("HandSection")?.classList.add("hidden");
    panel.querySelectorAll(".skyscraper-mask").forEach((node) => node.remove());
    ["Status", "Prompt"].forEach((suffix) => text(suffix, "Waiting to start"));
    text("Target", "🏗️ Target —");
    text("Deck", "🂠 —");
    text("Discard", "♻️ —");
    text("LogCount", "");
    text("HandTitle", "Your hand");
    if (byId("LogDetails")) byId("LogDetails").open = false;
    panel.classList.remove("is-your-turn", "is-playing", "is-ended", "is-spectator");
    document.getElementById("roomControlsPanel")?.classList.remove("skyscraper-turn");
    if (byId("EndTurn")) byId("EndTurn").disabled = true;
  }
  function syncConfig(state) {
    const visible = state?.game_type === GAME_ID && state.status === "lobby";
    configBox.classList.toggle("hidden", !visible);
    configBox.setAttribute("aria-hidden", String(!visible));
    if (state?.game_type !== GAME_ID) return;
    // A room update must never overwrite a choice the host already made in the lobby.
    if (!visible) configDirty = false;
    if (!configDirty) byId("TargetSelect").value = String(state.game_config?.target_floors === 4 ? 4 : 5);
    if (visible && view) clearState();
  }
  window.getSkyscraperConfig = () => (
    view && currentRoomState?.status !== "lobby"
      ? { target_floors: view.config.target_floors }
      : { target_floors: Number(byId("TargetSelect").value) === 4 ? 4 : 5 }
  );
  window.renderSkyscraperGameState = (data) => {
    if (data?.view?.game_id !== GAME_ID || currentGameType !== GAME_ID) return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const previousTurn = view?.turn_number;
    const previousYou = view?.you;
    view = data.view;
    sending = false;
    clearTimeout(sendTimer);
    if (selectedCardId != null && !handCard(selectedCardId)) clearSelection();
    if (!yourTurn()) clearSelection();
    if (previousTurn !== view.turn_number || previousYou !== view.you) hideTip();
    render();
    hintWidget?.refresh();
  };
  window.clearSkyscraperState = clearState;
  window.showSkyscraperHeaderActions = (visible) => {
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
    byId("TargetSelect")?.addEventListener("change", () => { configDirty = true; });
    socket.on("room:state", syncConfig);
    socket.on("system:error", () => { sending = false; clearTimeout(sendTimer); render(); });
    socket.on("disconnect", () => { sending = false; clearTimeout(sendTimer); hideTip(); render(); });
    socket.on("connect", () => { if (view) render(); });
    if (typeof currentRoomState !== "undefined") syncConfig(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === GAME_ID) {
      window.renderSkyscraperGameState(lastGameStatePayload);
    }
  }
  initHelpExplainHint();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync, { once: true });
  else sync();
})();
