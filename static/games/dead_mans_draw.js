(function () {
  "use strict";
  const GAME_ID = "dead_mans_draw";
  const PREFIX = "deadMansDraw";
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const HOOK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4.2v8.6a4.6 4.6 0 1 1-9.2 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="3.4" r="1.7" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  const SUIT_COLORS = { anchor: "#2d6a8e", cannon: "#a33a2e", chest: "#8a6a1f", hook: "#5b5f6b", key: "#b98623", kraken: "#6a3d8f", map: "#2f7d4f", mermaid: "#1f8a8a", oracle: "#7a4b9c", sword: "#8c3b3b" };
  const SEAT_COLORS = ["#0e5a6d", "#b98623", "#7a4b9c", "#2f7d4f"];
  const SEAT_MARKS = ["🔵", "🟡", "🟣", "🟢"];
  const PHASE_LABEL = { draw: "Flip to start", decide: "Draw or bank", oracle: "Oracle peek", map: "Map choice", hook: "Hook choice", sword: "Sword choice", cannon: "Cannon choice", final_review: "Final scores", game_over: "Game over" };
  const SUIT_ABILITY = {
    anchor: "Protects every card played before it",
    cannon: "Sends the top card of an opponent stack to the discard pile",
    chest: "With a Key, banks extra cards from the discard pile",
    hook: "Plays the top card of one of your own stacks",
    key: "With a Chest, banks extra cards from the discard pile",
    kraken: "Forces two more cards before you may bank",
    map: "Reveals three discard cards and forces one into the Play Area",
    mermaid: "No ability, worth 4 to 9",
    oracle: "Peeks at the next card, then play it or bank",
    sword: "Steals the top card of an opponent stack you do not own"
  };
  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "亡者神抽", en: "Dead Man's Draw" },
    basic: {
      win: {
        zh: "抽牌堆抽完后，每种花色只算你收藏区里数字最大的那张牌，总分最高者获胜。",
        en: "After the draw pile runs out, each suit scores only your highest banked card and the highest total wins."
      },
      turn: {
        zh: "轮到你时翻开牌堆顶一张放进甲板区并结算花色能力，然后选择再翻一张，或者把甲板区全部收进收藏区。",
        en: "On your turn flip the top card into the Play Area and resolve its Suit Ability, then either flip again or bank everything in the Play Area."
      },
      key: {
        zh: "同一花色第二次进入甲板区就会爆炸并失去本回合的牌，所以要在贪心与见好就收之间权衡。",
        en: "A second card of the same suit busts the turn and sinks the Play Area, so weigh greed against banking early."
      }
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>开局时把每种花色数字最小的一张牌（九张 2 和一张 4 分美人鱼）洗匀后正面朝上放成弃牌堆，其余五十张洗匀成抽牌堆。起始玩家随机决定，之后按座位顺时针轮流。</p><p>轮到你时必须先翻一张牌。翻出的牌如果与甲板区已有牌花色相同，立即爆炸，甲板区所有牌连同这张牌一起进入弃牌堆，回合结束。牌不重复则放进甲板区并立即发动花色能力，能力结算完后你可以继续翻牌或收牌。</p><p>收牌时把甲板区所有牌移入收藏区，同花色叠成一叠并按数字从大到小排列，最大的一张在最上面。抽牌堆最后一张被抽出后，当前玩家照常完成回合，游戏随即结束。</p>",
          en: "<p>Setup removes the lowest card of every suit, nine 2s and the 4 Mermaid, shuffles them face up as the discard pile and shuffles the other fifty cards into the draw pile. The starting player is random and play moves clockwise by seat.</p><p>Your turn always starts with a flip. If the flipped card matches a suit already in the Play Area you bust at once, the Play Area and that card go to the discard pile and your turn ends. Otherwise the card enters the Play Area and its Suit Ability resolves, after which you may flip again or bank.</p><p>Banking moves every card in the Play Area into your Bank, where each suit forms one stack sorted with the highest card on top. After the last card of the draw pile is drawn the current player finishes the turn and the game ends.</p>"
        }
      },
      {
        id: "suits",
        label: { zh: "花色能力", en: "Suit abilities" },
        html: {
          zh: "<p>船锚(⚓)：它之前的牌受到保护，即使之后爆炸也能收进收藏区，锚本身和之后的牌照常弃置。</p><p>大炮(💣)：选一名对手收藏区任意一叠的最上面一张放进弃牌堆。</p><p>宝箱(🧠)与钥匙(🗝️)：两者同时在甲板区时收牌，可以从洗匀的弃牌堆再拿与本次入库张数相同的牌直接进收藏区。</p><p>钩子(🪝)：从自己收藏区选一叠的最上面一张放进甲板区并发动它的能力，即使会爆炸也必须执行。</p><p>海怪(🐙)：在允许收牌前，必须再让两张牌进入甲板区，由钩子、利剑或藏宝图带进来的牌也算。</p><p>藏宝图(🗺️)：洗匀弃牌堆并翻开三张，必须选一张放进甲板区，即使会爆炸也不能放弃。</p><p>美人鱼(🧜)：没有能力，但数字是 4 到 9，比其他花色的 2 到 7 更高。</p><p>水晶球(🔮)：查看抽牌堆顶的下一张，可以选择把它翻进甲板区，或者把它放回牌堆顶并改为收牌。</p><p>利剑(⚔️)：从对手收藏区夺取一叠的最上面一张放进甲板区，只能夺自己没有的花色，即使会爆炸也必须执行。</p><p>任何进入甲板区的牌都必须发动能力，只有宝箱和钥匙是例外，它们要等到一起收牌时才结算。弃牌堆为空时藏宝图无效，对手没有牌时大炮和利剑无效，自己没有牌时钩子无效，抽牌堆已空时水晶球无效。</p>",
          en: "<p>Anchor(⚓) protects every card played before it, so those cards are banked even if you later bust, while the Anchor itself and later cards are discarded.</p><p>Cannon(💣) sends the top card of any opponent stack to the discard pile.</p><p>Chest(🧠) and Key(🗜️) work together, because banking with both in the Play Area also takes from the shuffled discard pile as many cards as you just banked, straight into your Bank.</p><p>Hook(🪝) plays the top card of one of your own stacks into the Play Area and activates it, even when that busts you.</p><p>Kraken(🐙) forces two more cards into the Play Area before you may bank, and cards brought in by Hook, Sword or Map count.</p><p>Map(🗺️) shuffles the discard pile, reveals three cards and forces you to play one of them, even if it busts you.</p><p>Mermaid(🧜) has no ability but is worth 4 to 9 instead of 2 to 7.</p><p>Oracle(🔮) shows the next card of the draw pile, and you may either play it or put it back and bank instead.</p><p>Sword(⚔️) steals the top card of an opponent stack into the Play Area, and you may only take a suit you do not already own, even when it busts you.</p><p>Every card that enters the Play Area must activate its ability. Chest and Key are the only exception because they resolve when banked together. Map is nullified on an empty discard pile, Cannon and Sword need an opponent card, Hook needs your own card, and Oracle needs a card left in the draw pile.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<p>游戏结束时，每种花色只计算收藏区该叠最上面的一张牌，十种花色相加就是你的总分，同花色的其他牌不计分但可以作为钩子、大炮或利剑的目标。</p><p>总分相同则比较收藏区的牌张数，牌多者胜，仍然相同则共享胜利。</p>",
          en: "<p>At game end each suit scores only the top card of its stack, and the ten suits add up to your total. Extra cards of the same suit score nothing but stay available as Hook, Cannon and Sword targets.</p><p>Ties go to the player with more cards in the Bank, and a remaining tie shares the victory.</p>"
        }
      },
      {
        id: "tips",
        label: { zh: "实战提示", en: "Table tips" },
        html: {
          zh: "<p>弃牌堆正面朝上，收藏区也是公开的，所以牌堆里还剩哪些牌可以算出来，Hint 会给出下一张的爆炸概率。</p><p>美人鱼数字高但没有能力，收藏区里每多一种花色都能多算一份分数。</p><p>海怪在场时不能收牌，先算好接下来两张的风险再决定要不要继续。</p>",
          en: "<p>The discard pile is face up and every Bank is public, so the draw pile composition can be counted and Hint shows the bust chance of the next flip.</p><p>Mermaids are worth more but do nothing, and every new suit in your Bank adds another scoring stack.</p><p>While a Kraken is in the Play Area you cannot bank, so price the next two flips before you commit.</p>"
        }
      }
    ]
  };
  const explanations = {
    river: {
      zh: "甲板区是当前回合翻开的牌，每种花色只能出现一次。带盾牌标记的牌受船锚保护，爆炸时仍会入库。",
      en: "The Play Area holds the cards flipped this turn and each suit may appear only once. Cards marked with a shield are protected by an Anchor and are banked even if the turn busts."
    },
    bank: {
      zh: "收藏区公开显示每位玩家的花色叠，只有最上面的牌计分。叠旁的×n 表示该花色还有更小的牌。",
      en: "Banks show every player's suit stacks in public and only the top card of each stack scores. The x n label marks extra lower cards in that suit."
    },
    final: {
      zh: "终局面板列出每位玩家的总分、牌张数和各花色的计分牌，所有人确认后 Room Control 才会开放 Play Again。",
      en: "The final panel lists each player's total, card count and the scoring card of every suit. Room Control offers Play Again only after everyone confirms."
    },
    deck: {
      zh: "抽牌堆剩余张数与各花色构成都是公开信息，可以用来估算下一张的爆炸风险。",
      en: "The draw pile count and its suit composition are public information, so you can price the bust risk of the next flip."
    },
    discard: {
      zh: "弃牌堆正面朝上，爆炸的牌和被大炮弃置的牌都在这里，藏宝图和宝箱套牌也从这里取牌。",
      en: "The discard pile is face up. Busted cards and cards removed by a Cannon land here, and Map or the Key and Chest bonus take cards from here."
    },
    kraken: {
      zh: "海怪在场时必须再让两张牌进入甲板区才能收牌，由钩子、利剑或藏宝图带进来的牌也计数。",
      en: "While a Kraken is in the Play Area two more cards must enter it before you may bank, and cards brought in by Hook, Sword or Map count."
    },
    oracle: {
      zh: "水晶球让你看到抽牌堆顶的下一张，只有你自己能看到。你可以把它翻进甲板区，或者放回牌堆顶并收牌。",
      en: "The Oracle shows you the next card of the draw pile and only you can see it. You may play it into the Play Area or put it back and bank."
    },
    map: {
      zh: "藏宝图从洗匀的弃牌堆翻开三张，必须选一张放进甲板区，即使会爆炸也不能放弃。",
      en: "The Map reveals three cards from the shuffled discard pile and you must play one of them, even when it busts you."
    },
    hook: {
      zh: "钩子必须从自己收藏区选一叠，把最上面的牌放进甲板区并发动它的能力，即使会爆炸也不能退避。",
      en: "A Hook is mandatory. Choose one of your own stacks and play its top card into the Play Area, activating that card even when it busts you."
    },
    sword: {
      zh: "利剑必须从对手那里夺取一张你收藏区里没有的花色，最上面的牌进入甲板区并发动能力，即使会爆炸也不能退避。",
      en: "A Sword is mandatory. Steal the top card of an opponent stack whose suit you do not own, play it into the Play Area and activate it even when it busts you."
    },
    cannon: {
      zh: "大炮必须选一名对手的一叠，把最上面的牌放进弃牌堆，这张牌不会进你的收藏区。",
      en: "A Cannon is mandatory. Choose an opponent stack and send its top card to the discard pile. The card never reaches your Bank."
    },
    score: {
      zh: "分数是收藏区各花色最上面牌的数字之和，牌张数只在平分时用作比较。",
      en: "The score adds the top card of every suit stack. The card count only matters as a tie breaker."
    },
    draw: {
      zh: "翻开抽牌堆顶的一张牌。花色与甲板区重复就爆炸，否则放进甲板区并发动能力。",
      en: "Flip the top card of the draw pile. A suit already in the Play Area busts the turn, otherwise the card enters the Play Area and activates."
    },
    bank_action: {
      zh: "把甲板区的所有牌收进收藏区并结束回合，宝箱与钥匙同时在场时还会从弃牌堆补牌。",
      en: "Bank every card in the Play Area and end the turn. A Key and Chest pair in the Play Area also draws bonus cards from the discard pile."
    },
    log: {
      zh: "日志记录每个回合的翻牌、收牌、爆炸和大炮，帮你回忆刚才发生了什么。",
      en: "The log records every flip, bank, bust and Cannon so you can reconstruct what just happened."
    },
    bust: {
      zh: "爆炸弹窗展示这次是怎么炸的：甲板区原有的牌、导致爆炸的那张牌，以及沉入弃牌堆和被船锚保住的牌。只有炸掉的人点过之后，弹窗才会在其他人都点过或 3 秒后关闭。",
      en: "The bust dialog shows how the turn exploded: the cards already in the Play Area, the card that caused the bust, and what sank or stayed protected by an Anchor. It closes only after the player who busted acknowledges it, and then once everyone else acknowledges or 3 seconds pass."
    }
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    let view = null;
    let activeRoom = null;
    let selection = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let bustDismissedId = null;
    let bustTimer = null;
    let bustTimerId = null;
    let bustSuppressed = false;
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-dmd-explain",
      explanations: explanations,
      root: () => panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn", "#" + PREFIX + "HintBtn", ".obg-hint-dialog"]
    });
    // Shared Hint dialog (shared_help.js): chrome, language switch, Escape,
    // backdrop, focus return and aria-expanded all belong to the widget.
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      className: "dmd-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTip(); },
      render: (lang) => {
        const advice = window.deadMansDrawHintTools.build(view, { inFlight: busy }, lang);
        return '<p class="dmd-hint-summary">' + escape(advice.summary) + "</p>"
          + '<ol class="dmd-hint-list">' + advice.items.map((suggestion) =>
            "<li><strong>" + escape(suggestion.title) + "</strong><span>" + escape(suggestion.reason) + "</span></li>").join("") + "</ol>"
          + '<p class="dmd-hint-caveat">' + escape(advice.caveat) + "</p>";
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function me() {
      return view ? view.players.find((player) => player.player_id === view.you) : null;
    }

    function nameOf(playerId) {
      const player = view.players.find((entry) => entry.player_id === playerId);
      return player ? player.name : "Player";
    }

    function suitInfo(suitId) {
      const suit = ((view.catalog && view.catalog.suits) || []).find((entry) => entry.id === suitId);
      if (!suit) return { name: suitId, icon: "?", plain: "?" };
      return { name: suit.name, icon: suit.id === "hook" ? HOOK_SVG : suit.icon, plain: suit.icon };
    }

    function cardOf(id) {
      const suits = (view.catalog && view.catalog.suits) || [];
      const suit = suits[Math.floor(id / 6)];
      if (!suit) return { id: id, suit: "unknown", value: id, name: "Card", icon: "?", html: "?" };
      const icon = suit.id === "hook" ? HOOK_SVG : suit.icon;
      return { id: id, suit: suit.id, value: suit.values[id % 6], name: suit.name, icon: suit.icon, html: icon };
    }

    function can(kind) {
      return !busy && (view.legal_actions || []).includes(kind);
    }

    function actionButton(label, action, kind, primary) {
      const disabled = can(kind) ? "" : " disabled";
      return '<button type="button" class="' + (primary ? "dmd-primary" : "") + '" data-dmd-action=\'' + escape(JSON.stringify(action)) + "'" + disabled + ">" + escape(label) + "</button>";
    }

    function confirmHTML(text) {
      return '<div class="dmd-confirm" data-dmd-confirm><p>' + escape(text) + '</p><div><button type="button" class="dmd-primary" data-dmd-commit>Confirm</button><button type="button" data-dmd-cancel>Cancel</button></div></div>';
    }

    function cardHTML(id, options) {
      const opts = options || {};
      const card = cardOf(id);
      const classes = ["dmd-card"];
      if (opts.selectable) classes.push("is-selectable");
      if (opts.selected) classes.push("is-selected");
      const flag = opts.protected
        ? '<span class="dmd-card-flag" data-dmd-tip="' + escape("Protected by an Anchor, so this card is banked even if the turn busts.") + '">🛡️</span>'
        : "";
      const tip = 'data-dmd-tip="' + escape(card.name + " " + card.value + " - " + (SUIT_ABILITY[card.suit] || "")) + '"';
      const body = flag + '<span class="dmd-card-value">' + card.value + '</span><span class="dmd-card-icon">' + card.html + '</span><span class="dmd-card-name">' + escape(card.name) + "</span>";
      const style = 'style="--suit-color:' + (SUIT_COLORS[card.suit] || "#0e5a6d") + '"';
      if (opts.selectable) {
        return '<button type="button" class="' + classes.join(" ") + '" ' + style + ' data-protected="' + (opts.protected ? "true" : "false") + '" data-dmd-card="' + card.id + '" ' + tip + ">" + body + "</button>";
      }
      return '<div class="' + classes.join(" ") + '" ' + style + ' data-protected="' + (opts.protected ? "true" : "false") + '" ' + tip + ">" + body + "</div>";
    }

    function gainOf(bank, card) {
      const stack = bank[card.suit];
      return stack && stack.length ? Math.max(0, card.value - cardOf(stack[0]).value) : card.value;
    }

    function riverGain() {
      const bank = me() ? me().bank : {};
      return view.river.reduce((total, entry) => total + gainOf(bank, cardOf(entry.card)), 0);
    }

    function bustOdds() {
      const suits = new Set(view.river.map((entry) => cardOf(entry.card).suit));
      const total = view.deck_count;
      if (!total) return "The draw pile is empty, so bank now.";
      const bust = Object.entries(view.deck_suits || {}).reduce((sum, [suit, count]) => sum + (suits.has(suit) ? count : 0), 0);
      return (total - bust) + " of " + total + " cards in the draw pile are safe, so the next flip busts " + Math.round((bust / total) * 100) + "% of the time.";
    }

    function confirmText(choice) {
      if (choice.kind === "map") {
        const card = cardOf(choice.card);
        return "Play " + card.name + " " + card.value + " into the Play Area?";
      }
      const owner = choice.kind === "hook" ? me() : view.players.find((player) => player.player_id === choice.player);
      const stack = owner && owner.bank[choice.suit];
      const card = stack && stack.length ? cardOf(stack[0]) : { name: choice.suit, value: "" };
      if (choice.kind === "hook") return "Play your " + card.name + " " + card.value + " into the Play Area?";
      if (choice.kind === "sword") return "Steal " + card.name + " " + card.value + " from " + (owner ? owner.name : "them") + "?";
      return "Discard " + (owner ? owner.name + "'s " : "") + card.name + " " + card.value + "?";
    }

    function renderRiver() {
      if (!view.river.length) {
        return '<div class="dmd-empty">' + escape(view.phase === "draw" ? "The Play Area is empty. Flip the top card to start the turn." : "The Play Area is empty.") + "</div>";
      }
      return view.river.map((entry) => cardHTML(entry.card, { protected: entry.protected })).join("");
    }

    function renderPrompt() {
      const phase = view.phase;
      if (phase === "final_review" || phase === "game_over") return "";
      const legal = view.legal_actions || [];
      if (view.you !== view.active_player) {
        const active = view.active_player ? nameOf(view.active_player) : "The table";
        return '<p class="dmd-prompt-line">' + escape(active) + " is deciding.</p>";
      }
      const parts = [];
      if (view.kraken_needed > 0) {
        parts.push('<p class="dmd-prompt-line" data-dmd-explain="kraken">Kraken: ' + view.kraken_needed + " more card(s) must enter the Play Area before you may bank.</p>");
      }
      if (phase === "draw") {
        parts.push('<p class="dmd-prompt-line">Your turn. Flip the top card of the draw pile.</p>');
        parts.push('<div class="dmd-actions" data-dmd-explain="draw">' + actionButton("Flip card", { type: "draw" }, "draw", true) + "</div>");
      } else if (phase === "decide") {
        parts.push('<p class="dmd-prompt-line">' + escape(bustOdds()) + "</p>");
        parts.push('<div class="dmd-actions">' + (legal.includes("draw") ? actionButton("Flip another", { type: "draw" }, "draw", true) : "") + (legal.includes("bank") ? '<span data-dmd-explain="bank_action">' + actionButton("Bank +" + riverGain(), { type: "bank" }, "bank", false) + "</span>" : "") + "</div>");
      } else if (phase === "oracle") {
        const peek = view.oracle_card == null ? null : cardOf(view.oracle_card);
        parts.push('<p class="dmd-prompt-line" data-dmd-explain="oracle">' + escape(peek ? "Oracle shows " + peek.name + " " + peek.value + ". Play it, or put it back and bank." : "Oracle: waiting for the peek.") + "</p>");
        if (peek) {
          parts.push('<div class="dmd-peek">' + cardHTML(peek.id, {}) + '<div class="dmd-actions">' + actionButton("Play " + peek.name + " " + peek.value, { type: "oracle_play" }, "oracle_play", true) + (legal.includes("oracle_bank") ? actionButton("Bank instead", { type: "oracle_bank" }, "oracle_bank", false) : "") + "</div></div>");
        }
      } else if (phase === "map") {
        const options = view.options.cards || [];
        const cards = options.map((id) => cardHTML(id, { selectable: true, selected: !!selection && selection.kind === "map" && selection.card === id })).join("");
        const confirm = selection && selection.kind === "map" ? confirmHTML(confirmText(selection)) : "";
        parts.push('<p class="dmd-prompt-line" data-dmd-explain="map">Map reveals three discard cards. You must play one, even if it busts.</p>');
        parts.push('<div class="dmd-choice"><div class="dmd-options">' + cards + "</div>" + confirm + "</div>");
      } else if (phase === "hook") {
        parts.push('<p class="dmd-prompt-line" data-dmd-explain="hook">Hook is mandatory. Choose the top card of one of your own stacks below.</p>');
      } else if (phase === "sword") {
        parts.push('<p class="dmd-prompt-line" data-dmd-explain="sword">Sword is mandatory. Choose an opponent stack whose suit you do not own.</p>');
      } else if (phase === "cannon") {
        parts.push('<p class="dmd-prompt-line" data-dmd-explain="cannon">Cannon is mandatory. Choose an opponent stack to discard its top card.</p>');
      }
      return parts.join("");
    }

    function targetKinds(playerId) {
      const phase = view.phase;
      if (view.you !== view.active_player) return {};
      if (phase === "hook") {
        if (playerId !== view.you) return {};
        return (view.options.suits || []).reduce((map, suit) => { map[suit] = "hook"; return map; }, {});
      }
      if (phase === "sword" || phase === "cannon") {
        return (view.options.targets || []).reduce((map, target) => {
          if (target.target === playerId) map[target.suit] = phase;
          return map;
        }, {});
      }
      return {};
    }

    function renderPlayers() {
      return view.players.map((player, index) => {
        const kinds = targetKinds(player.player_id);
        const active = player.player_id === view.active_player;
        const suits = Object.keys(player.bank).filter((suit) => player.bank[suit].length);
        const stacks = suits.map((suit) => {
          const stack = player.bank[suit];
          const top = cardOf(stack[0]);
          const kind = kinds[suit];
          const selected = !!selection && selection.kind === kind && selection.player === player.player_id && selection.suit === suit;
          const inner = "<span>" + top.html + "</span><b>" + top.value + "</b>" + (stack.length > 1 ? "<small>x" + stack.length + "</small>" : "");
          const tip = 'data-dmd-tip="' + escape(top.name + " " + top.value + (stack.length > 1 ? " plus " + (stack.length - 1) + " lower card(s)" : "") + " - scores " + top.value) + '"';
          if (kind) {
            return '<button type="button" class="dmd-chip is-selectable' + (selected ? " is-selected" : "") + '" data-dmd-stack data-dmd-kind="' + kind + '" data-dmd-player="' + escape(player.player_id) + '" data-dmd-suit="' + suit + '" ' + tip + ">" + inner + "</button>";
          }
          return '<span class="dmd-chip" ' + tip + ">" + inner + "</span>";
        }).join("");
        const confirm = selection && selection.kind !== "map" && selection.player === player.player_id ? confirmHTML(confirmText(selection)) : "";
        return '<article class="dmd-player' + (active ? " is-active" : "") + '" style="--seat-color:' + SEAT_COLORS[index % SEAT_COLORS.length] + '">'
          + '<h4><span class="dmd-seat" aria-hidden="true">' + SEAT_MARKS[index % SEAT_MARKS.length] + "</span><strong>" + escape(player.name) + "</strong>"
          + (player.player_id === view.you ? "<span>You</span>" : "") + (active ? "<span>deciding</span>" : "") + "</h4>"
          + '<p data-dmd-explain="score">' + player.score + " points - " + player.cards + " card(s) - " + suits.length + "/10 suits</p>"
          + '<div class="dmd-stacks">' + (stacks || '<span class="dmd-chip is-empty">Empty bank</span>') + "</div>" + confirm + "</article>";
      }).join("");
    }

    function renderPiles() {
      const composition = Object.entries(view.deck_suits || {}).filter(([, count]) => count > 0)
        .map(([suit, count]) => suitInfo(suit).plain + " " + count).join("  ");
      byId("Deck").innerHTML = "<strong>" + view.deck_count + "</strong> cards in the draw pile"
        + '<small data-dmd-tip="' + escape("Draw pile composition: " + (composition || "empty")) + '">Composition ' + escape(composition || "empty") + "</small>";
      byId("DiscardCount").textContent = view.discard.length + " card(s), face up";
      byId("Discard").innerHTML = view.discard.length
        ? view.discard.map((id) => {
          const card = cardOf(id);
          return '<span class="dmd-chip" data-dmd-tip="' + escape(card.name + " " + card.value) + '"><span>' + card.html + "</span><b>" + card.value + "</b></span>";
        }).join("")
        : '<span class="dmd-chip is-empty">Empty</span>';
    }

    function renderResults() {
      const box = byId("Results");
      if (view.phase !== "final_review" && view.phase !== "game_over") {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
      }
      box.classList.remove("hidden");
      const winners = view.winners || [];
      const rows = ((view.summary && view.summary.rows) || []).map((row) => {
        const player = view.players.find((entry) => entry.player_id === row.player_id);
        const suits = Object.entries(row.suits || {}).map(([suit, value]) => {
          const info = suitInfo(suit);
          return '<span class="dmd-chip" data-dmd-tip="' + escape(info.name + " " + value) + '"><span>' + info.icon + "</span><b>" + value + "</b></span>";
        }).join("");
        const isWinner = winners.includes(row.player_id);
        return '<div class="dmd-result-row' + (isWinner ? " is-winner" : "") + '"><p><strong>' + escape(player ? player.name : row.player_id) + "</strong> - " + row.score + " points - " + row.cards + " card(s)" + (isWinner ? " - winner" : "") + '</p><div class="dmd-stacks">' + (suits || '<span class="dmd-chip is-empty">No cards banked</span>') + "</div></div>";
      }).join("");
      const heading = winners.length ? winners.map((id) => nameOf(id)).join(" & ") + " wins" : "Final scores";
      let footer;
      if (view.phase === "game_over") {
        footer = "<p>All results confirmed. Use Play Again in Room Control.</p>";
      } else if (me() && me().ready) {
        footer = "<p>Waiting for the rest of the table to confirm.</p>";
      } else {
        footer = '<div class="dmd-actions">' + actionButton("Confirm final scores", { type: "confirm_end" }, "confirm_end", true) + "</div>";
      }
      box.innerHTML = "<h3>" + escape(heading) + "</h3>" + rows + footer;
    }

    function logText(entry) {
      const who = nameOf(entry.player);
      if (entry.kind === "enter") {
        const card = cardOf(entry.card);
        const source = entry.source === "deck" ? "" : " via " + entry.source;
        return who + " played " + card.icon + " " + card.name + " " + card.value + source;
      }
      if (entry.kind === "bust") {
        const card = cardOf(entry.card);
        const kept = entry.kept && entry.kept.length ? " and kept " + entry.kept.length + " protected card(s)" : "";
        return who + " busted on " + card.icon + " " + card.name + " " + card.value + kept;
      }
      if (entry.kind === "bank") {
        const bonus = entry.bonus && entry.bonus.length ? " plus " + entry.bonus.length + " bonus card(s)" : "";
        return who + " banked " + entry.cards.length + " card(s)" + bonus;
      }
      if (entry.kind === "cannon") {
        const card = cardOf(entry.card);
        return who + "'s Cannon discarded " + nameOf(entry.target) + "'s " + card.icon + " " + card.name + " " + card.value;
      }
      return who + " acted";
    }

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTip(node) {
      const text = node.getAttribute("data-dmd-tip");
      if (!text) return;
      const tip = byId("Tooltip");
      tip.textContent = text;
      tip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const width = tip.offsetWidth;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2));
      const top = rect.top > 70 ? rect.top - tip.offsetHeight - 8 : rect.bottom + 8;
      tip.style.left = left + "px";
      tip.style.top = Math.max(8, top) + "px";
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function send(action) {
      if (busy || !view) return;
      busy = true;
      selection = null;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
      render();
    }

    function commit() {
      if (!selection) return;
      if (selection.kind === "map") {
        send({ type: "map_pick", card: selection.card });
        return;
      }
      const action = { type: selection.kind + "_pick", suit: selection.suit };
      if (selection.kind !== "hook") action.target = selection.player;
      send(action);
    }

    function closeBustDialog() {
      clearTimeout(bustTimer);
      bustTimer = null;
      bustTimerId = null;
      const dialog = byId("BustDialog");
      if (dialog.open) dialog.close();
    }

    function syncBustDialog() {
      const dialog = byId("BustDialog");
      const notice = view.bust_notice;
      if (!notice || notice.id === bustDismissedId || bustSuppressed) {
        closeBustDialog();
        return;
      }
      if (bustTimerId !== notice.id) {
        clearTimeout(bustTimer);
        bustTimer = null;
        bustTimerId = notice.id;
      }
      const card = cardOf(notice.card);
      const duplicate = notice.duplicate == null ? null : cardOf(notice.duplicate);
      const source = { deck: "the draw pile", map: "a Map pick", hook: "a Hook", sword: "a Sword steal", oracle: "the Oracle peek" }[notice.source] || notice.source;
      byId("BustTitle").textContent = nameOf(notice.player) + " busted";
      byId("BustDetail").textContent = duplicate
        ? card.name + " " + card.value + " came from " + source + " while " + duplicate.name + " " + duplicate.value + " was already in the Play Area, and two cards of one suit bust the turn."
        : card.name + " " + card.value + " came from " + source + " and repeated a suit already in the Play Area.";
      const river = notice.river.map((id) => (id === notice.duplicate
        ? '<span class="dmd-bust-dup">' + cardHTML(id, {}) + "</span>"
        : cardHTML(id, {}))).join("");
      byId("BustCards").innerHTML = river + '<span class="dmd-bust-plus">+</span><span class="dmd-bust-card">' + cardHTML(notice.card, {}) + "</span>";
      const kept = notice.kept.length ? " " + notice.kept.length + " Anchor-protected card(s) were still banked." : "";
      byId("BustOutcome").textContent = notice.lost.length + " card(s) sank into the discard pile." + kept;
      const button = byId("BustAckBtn");
      button.disabled = notice.acked;
      button.textContent = notice.acked ? "Acknowledged" : "OK";
      const busterAcked = notice.acks.includes(notice.player);
      byId("BustStatus").textContent = notice.is_buster
        ? (notice.acked ? "Waiting for everyone else or 3 seconds." : "You busted, so this closes only after you acknowledge it.")
        : (busterAcked ? "Waiting for everyone else or 3 seconds." : nameOf(notice.player) + " must acknowledge first.");
      if (!dialog.open) dialog.showModal();
      if (busterAcked && !bustTimer) {
        bustTimer = setTimeout(() => {
          bustDismissedId = notice.id;
          bustTimer = null;
          if (dialog.open) dialog.close();
          // The server resolves the dialog on its own timeout but pushes no
          // state, so ask for a fresh view to get the real actions back.
          send({ type: "ack_bust" });
          render();
        }, 3000);
      }
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      const active = view.active_player ? nameOf(view.active_player) : null;
      byId("Turn").textContent = "TURN " + view.turn + " - " + (PHASE_LABEL[view.phase] || view.phase);
      byId("State").textContent = busy ? "Sending..." : (view.legal_actions || []).length ? "Your decision" : active ? active + " is deciding" : "Waiting for the table";
      byId("RiverInfo").textContent = (view.river.length ? view.river.length + " card(s)" : "empty") + (view.kraken_needed > 0 ? " - Kraken needs " + view.kraken_needed + " more" : "");
      const discardOpen = byId("DiscardBox").open;
      byId("River").innerHTML = renderRiver();
      byId("Prompt").innerHTML = renderPrompt();
      renderPiles();
      byId("Players").innerHTML = renderPlayers();
      renderResults();
      byId("Log").innerHTML = (view.log || []).slice(-30).map((entry) => "<li>" + escape(logText(entry)) + "</li>").join("") || "<li>No turns yet.</li>";
      byId("DiscardBox").open = discardOpen;
      const dock = document.getElementById("roomControlsPanel");
      if (dock) dock.classList.toggle("dmd-turn", Boolean((view.legal_actions || []).length) && !view.game_over);
      syncBustDialog();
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
        bustDismissedId = null;
        bustSuppressed = false;
        closeBustDialog();
        const dock = document.getElementById("roomControlsPanel");
        if (dock) dock.classList.remove("dmd-turn");
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-dmd-cancel]")) { selection = null; render(); return; }
      if (event.target.closest("[data-dmd-commit]")) { commit(); return; }
      const action = event.target.closest("[data-dmd-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.dmdAction)); return; }
      const card = event.target.closest("[data-dmd-card]");
      if (card) { selection = { kind: "map", card: Number(card.dataset.dmdCard) }; render(); return; }
      const stack = event.target.closest("[data-dmd-stack]");
      if (stack) {
        selection = { kind: stack.dataset.dmdKind, player: stack.dataset.dmdPlayer, suit: stack.dataset.dmdSuit };
        render();
        return;
      }
      const tipNode = event.target.closest("[data-dmd-tip]");
      if (tipNode && !tipNode.closest("button")) { showTip(tipNode); return; }
      if (!event.target.closest("button, summary, details, [data-dmd-confirm]") && selection) { selection = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-dmd-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-dmd-tip]")) hideTip(); });
    panel.addEventListener("focusin", (event) => { if (event.target.matches("[data-dmd-tip]")) showTip(event.target); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen()) return;
      hideTip();
      // The bust dialog only closes through its own rules, and Chrome fires a
      // non-cancelable cancel event for Escape, so block the key itself.
      const bustDialog = byId("BustDialog");
      if (bustDialog.open && view && view.bust_notice && view.bust_notice.id !== bustDismissedId) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (selection) { selection = null; render(); }
    }, true);
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", hideTip);
    byId("BustDialog").addEventListener("cancel", (event) => event.preventDefault());
    byId("BustDialog").addEventListener("close", () => {
      if (bustSuppressed || !view || !view.bust_notice || view.bust_notice.id === bustDismissedId) return;
      const dialog = byId("BustDialog");
      if (!dialog.open) dialog.showModal();
    });
    byId("BustAckBtn").addEventListener("click", () => send({ type: "ack_bust" }));
    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); hideTip(); explain.toggle(); });
    window.showDeadMansDrawHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) {
        help.close();
        explain.exit();
        hideTip();
        hintWidget.close();
        bustSuppressed = true;
        closeBustDialog();
        const dock = document.getElementById("roomControlsPanel");
        if (dock) dock.classList.remove("dmd-turn");
      } else if (view) {
        bustSuppressed = false;
        syncBustDialog();
      }
    };
    window.renderDeadMansDrawGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.status !== "lobby" && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) {
      renderState(lastGameStatePayload);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
