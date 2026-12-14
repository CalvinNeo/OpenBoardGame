(() => {
  "use strict";
  const panel = document.getElementById("dnupPanel");
  const header = document.getElementById("dnupHeaderActions");
  const tooltip = document.getElementById("dnupTooltip");
  const byId = (suffix) => document.getElementById("dnup" + suffix);
  const TOKEN_LETTERS = ["d", "n", "u", "p"];

  let view = null;
  let selected = [];
  let mask = null;
  let pending = false;
  let pendingTimer = null;
  let tipTimer = null;
  let renderSignature = null;
  let dnupHelpWidget = null;
  let dnupExplainWidget = null;
  let dnupHintWidget = null;

  const DNUP_HELP_CONFIG = {
    gameId: "dnup",
    title: { zh: "dnup · 翻转牌组", en: "dnup" },
    basic: {
      win: {
        zh: "先把手牌打光的人得分，3 到 5 人时第一名拿 2 枚字母标记(🔤)、第二名拿 1 枚，先攒到 4 枚的人获胜，2 人时每轮胜者拿 1 枚，先赢 2 轮的人获胜。",
        en: "Empty your hand first to score: with 3 to 5 players the first finisher takes 2 letter tokens (🔤) and the second takes 1, and the first to reach 4 wins, while with 2 players the round winner takes 1 token and the first to win 2 rounds wins."
      },
      turn: {
        zh: "轮到你时先弃掉自己面前上一回合打出的牌组，然后只做一件事：打出一组牌、给对手的牌组加 1 张牌、拿走对手的一整组牌，或者把整手牌旋转 180 度。",
        en: "On your turn you first discard the set you played last turn, then do exactly one thing: play a set, add 1 card to an opponent's set, take an opponent's whole set, or rotate your entire hand 180 degrees."
      },
      key: {
        zh: "任何从桌面回到手里的牌都会被旋转，所以每张牌的两个点数要一起看，出牌前先想好它翻回来会变成什么。",
        en: "Any card that comes back from the table to a hand is rotated, so read both values on every card and think about what it becomes when it returns."
      }
    },
    sections: [
      {
        id: "setup",
        label: { zh: "准备", en: "Setup" },
        html: {
          zh: "<p>牌组共 40 张牌，每张牌上下两端各印一个点数，一端是当前可用的有效点数，另一端是无效点数。</p>"
            + "<p>按人数移除带符号的牌：5 人用全部 40 张，4 人移除 5 点符号的牌，3 人再移除 4 点符号的牌，2 人再移除 3 点符号的牌。</p>"
            + "<p>每轮洗牌后把牌平均发给所有人，5 人和 4 人每人 8 张，3 人和 2 人每人 10 张。持有带星号(⭐)的 1/5 牌的人先手，之后按座位顺序轮流。</p>"
            + "<p>手牌可以随时重新排序，但单张牌不能自己翻转，只有规则允许时才会旋转。</p>",
          en: "<p>The deck has 40 cards and every card prints one value at each end: the active value you can use now and the inactive value on the other half.</p>"
            + "<p>Remove cards by player count: 5 players use all 40 cards, 4 players remove the cards with the five-dot symbol, 3 players also remove the four-dot symbol, and 2 players also remove the three-dot symbol.</p>"
            + "<p>Each round the deck is shuffled and dealt out evenly, so 5 and 4 players hold 8 cards while 3 and 2 players hold 10. The player holding the starred (⭐) 1/5 card starts and play then follows the seat order.</p>"
            + "<p>You may reorder your hand at any time, but a single card can never be flipped on its own.</p>"
        }
      },
      {
        id: "turn",
        label: { zh: "回合", en: "Your turn" },
        html: {
          zh: "<p>每个回合固定两步。第一步，把你上一回合打在自己面前的牌组弃掉，放进公共弃牌堆。</p>"
            + "<p>第二步，从四种行动里选一种并且只做一种，做完就轮到下一个人。</p>",
          en: "<p>Every turn has two steps. First you discard the set you played in front of you last turn into the common discard pile.</p>"
            + "<p>Then you choose exactly one of the four actions, and the turn passes to the next player.</p>"
        }
      },
      {
        id: "actions",
        label: { zh: "四种行动", en: "Four actions" },
        html: {
          zh: "<p><strong>打出一组牌</strong>：从手牌里选 1 张或多张相同有效点数的牌，放到自己面前。一组牌的点数就是它的有效点数，大小就是它的张数。</p>"
            + "<p><strong>加 1 张牌</strong>：把手里 1 张牌加到对手面前的牌组里，这张牌的点数必须和该牌组相同，加完之后这个牌组会变大。</p>"
            + "<p><strong>拿走牌组</strong>：把对手面前的一整组牌拿回自己手里，每张牌都要旋转 180 度。</p>"
            + "<p><strong>旋转手牌</strong>：把自己所有手牌一起旋转 180 度，所有牌的有效点数和无效点数互换。</p>",
          en: "<p><strong>Play a set</strong>: put one or more cards of the same active value from your hand in front of you. The value of a set is that active value and its size is the number of cards.</p>"
            + "<p><strong>Add 1 card</strong>: add one card from your hand to a set in front of an opponent, and the card must show the same value as that set, so the set becomes bigger.</p>"
            + "<p><strong>Take a set</strong>: take a whole set from in front of an opponent into your hand, rotating every card 180 degrees.</p>"
            + "<p><strong>Rotate your hand</strong>: turn every card in your hand 180 degrees at once so all active and inactive values swap.</p>"
        }
      },
      {
        id: "beating",
        label: { zh: "压制与翻转", en: "Beating and flipping" },
        html: {
          zh: "<p>新打出的牌组必须比桌面上所有同样大小的牌组点数更高，否则这一手不合法。不同大小的牌组互不影响。</p>"
            + "<p>被压制的牌组要立刻回到主人手里，并且每张牌都旋转 180 度，所以它的点数会变成另一面。</p>"
            + "<p>加牌后如果牌组的大小和别的牌组相同，也要比对方高，规则完全一样。</p>",
          en: "<p>A new set must be higher than every other set of the same size on the table, otherwise the move is not allowed. Sets of different sizes never affect each other.</p>"
            + "<p>A beaten set returns to its owner at once and every card is rotated 180 degrees, so it now shows its other value.</p>"
            + "<p>Adding a card follows the same rule: if the grown set now matches another set in size, it must be the higher one.</p>"
        }
      },
      {
        id: "scoring",
        label: { zh: "计分与结束", en: "Scoring and ending" },
        html: {
          zh: "<p>3 到 5 人时，第一个打光手牌的人立刻得到 2 枚字母标记(🔤)并且本轮不再行动。他面前的牌组会留到他的下一个回合才被弃掉，在此期间如果被更高的牌组压制，这些牌直接进弃牌堆。</p>"
            + "<p>第二个打光手牌的人得到 1 枚字母标记，这一轮立刻结束。</p>"
            + "<p>任何人攒到 4 枚字母标记(🔤)就立刻获胜。</p>",
          en: "<p>With 3 to 5 players the first player to empty their hand takes 2 letter tokens (🔤) at once and takes no more turns this round. Their set stays on the table until their next turn would come, and if a higher set beats it in the meantime those cards go straight to the discard pile.</p>"
            + "<p>The second player to empty their hand takes 1 letter token and the round ends immediately.</p>"
            + "<p>The first player to reach 4 letter tokens (🔤) wins at once.</p>"
        }
      },
      {
        id: "two_player",
        label: { zh: "双人规则", en: "Two players" },
        html: {
          zh: "<p>2 人时每人面前有两个牌区，每回合连续行动两次，先在牌区 1 行动一次，再在牌区 2 行动一次。</p>"
            + "<p>每次行动前只弃掉对应牌区里的牌组，然后做一个行动。你自己的两个牌区也会互相压制。</p>"
            + "<p>持有星号(⭐)牌的人第一回合只在牌区 2 行动一次。</p>"
            + "<p>有人打光手牌时这一轮立刻结束，先赢 2 轮的人获胜。</p>",
          en: "<p>With 2 players each player has two play areas and takes two consecutive turns: one for Play Area 1 and then another for Play Area 2.</p>"
            + "<p>Each of those turns discards only the set in that area before performing one action. Your own two areas can beat each other.</p>"
            + "<p>The player holding the starred (⭐) card starts the round with a single turn in Play Area 2.</p>"
            + "<p>As soon as someone empties their hand the round ends, and the first player to win 2 rounds wins the game.</p>"
        }
      }
    ]
  };

  const DNUP_EXPLAIN = {
    status: {
      zh: "当前状态：轮到谁行动，以及最近一步发生了什么。轮到你时这一行会变成红色。",
      en: "Current status: whose turn it is and what just happened. The line turns red when it is your turn."
    },
    round: {
      zh: "第几轮，以及获胜需要的字母标记(🔤)数量。3 到 5 人需要 4 枚，2 人需要 2 枚。",
      en: "Which round this is and how many letter tokens (🔤) win the game: 4 with 3 to 5 players and 2 with 2 players."
    },
    summary: {
      zh: "本轮结算或终局结算。每一轮结束后所有人确认才会发下一轮，整局结束后所有人确认才能再来一局。",
      en: "The round result or the final result. Every player must confirm before the next round is dealt, and everyone must confirm before a rematch."
    },
    tokens: {
      zh: "字母标记(🔤)：本轮第一个打光手牌的人拿 2 枚，第二个拿 1 枚。攒满目标数量的人立刻获胜。",
      en: "Letter tokens (🔤): the first player to empty their hand takes 2 and the second takes 1. Reaching the target wins at once."
    },
    hand_count: {
      zh: "这名玩家手里还剩多少张牌。别人的手牌内容对你保密。",
      en: "How many cards this player still holds. The cards themselves stay hidden from you."
    },
    area: {
      zh: "牌区：每位玩家面前可以放一组牌，2 人时每人有牌区 1 和牌区 2 两个牌区。",
      en: "A play area: each player may have one set in front of them, and with 2 players everyone has Play Area 1 and Play Area 2."
    },
    set: {
      zh: "桌面上的一组牌：大号数字是有效点数，也就是这组牌的点数，叠在一起的张数就是它的大小。每张牌左下角的小数字是它翻回来会变成的点数。",
      en: "A set on the table: the large number is the active value, which is the value of the set, and the number of stacked cards is its size. The small number in the bottom-left corner of each card is what that card becomes when it comes back."
    },
    hand: {
      zh: "你的手牌：大号数字是有效点数，左下角的小数字是这张牌被旋转后变成的点数。点选同点数的牌可以组成一组牌。",
      en: "Your hand: the large number is the active value and the small number in the bottom-left corner is what the card becomes once it is rotated. Tap cards of one value to build a set."
    },
    play: {
      zh: "把选中的牌作为一组牌打到自己面前。这一组必须比桌面上同样大小的牌组点数更高，否则按钮不可用。",
      en: "Play the selected cards as a set in front of you. The set must be higher than every set of the same size on the table, otherwise the button stays disabled."
    },
    rotate: {
      zh: "把整手牌旋转 180 度，所有牌的有效点数和无效点数互换。这会消耗你这一回合的行动。",
      en: "Rotate your whole hand 180 degrees so every active and inactive value swaps. This uses your action for the turn."
    },
    add: {
      zh: "把手里 1 张点数相同的牌加到对手的这组牌上。先在手牌里点选你要给出去的那一张，再点 Add 1。加完之后这组牌变大，并且必须比桌面上同样大小的牌组更高。",
      en: "Add one card of the same value from your hand to this opponent set. Tap the exact card you want to give away in your hand first, then tap Add 1. The set grows and must then be higher than every set of its new size."
    },
    take: {
      zh: "把对手的这整组牌拿回自己手里，每张牌都会旋转 180 度，所以点数会变成右下角的小数字。",
      en: "Take this whole opponent set into your hand. Every card is rotated 180 degrees, so each one now shows the small number in its corner."
    },
    next_round: {
      zh: "确认你已经看完本轮结算。所有玩家都确认之后才会重新洗牌发牌。",
      en: "Confirm that you have read the round result. The next round is dealt only after every player confirms."
    },
    confirm: {
      zh: "确认你已经看完终局结算。所有真人都确认之后才会出现再来一局的按钮。",
      en: "Confirm that you have read the final result. Play Again appears only after every human player confirms."
    },
    play_again: {
      zh: "用同样的座位和人数重新开一局，牌组会重新洗牌。",
      en: "Start a new game with the same seats and player count, using a freshly shuffled deck."
    },
    log: {
      zh: "最近几步行动的记录，按时间倒序排列。",
      en: "A log of the latest moves, newest first."
    }
  };

  const DNUP_TIPS = {
    status: {
      zh: "Status：轮到谁行动。",
      en: "Status: whose turn it is."
    },
    round: {
      zh: "Round：本轮编号与获胜所需的字母标记(🔤)数量。",
      en: "Round: the round number and the letter tokens (🔤) needed to win."
    },
    tokens: {
      zh: "字母标记(🔤)：本轮已获得的标记，攒满目标数量立刻获胜。",
      en: "Letter tokens (🔤): tokens earned so far, and reaching the target wins at once."
    },
    hand_count: {
      zh: "手牌张数：别人手牌的内容对你保密。",
      en: "Hand size: the cards in other hands stay hidden."
    },
    set: {
      zh: "牌组：大号数字是点数，叠放张数是大小，每张牌左下角的小数字是它翻回来后的点数。",
      en: "Set: the large number is its value, the stack size is its size, and the small number in each card's bottom-left corner is what that card becomes when it returns."
    }
  };

  function helpLang() {
    return typeof window.obgHelpLang === "function" ? window.obgHelpLang() : "zh";
  }
  function pick(entry) {
    if (!entry) return "";
    return entry[helpLang()] || entry.zh || entry.en || "";
  }
  function text(suffix, value) {
    const node = byId(suffix);
    if (node) node.textContent = value;
  }
  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value != null) node.textContent = value;
    return node;
  }
  function tip(node, key) {
    node.dataset.dnupTipKey = key;
    node.dataset.dnupTip = pick(DNUP_TIPS[key]);
    node.tabIndex = 0;
    return node;
  }
  function playerName(id) {
    const player = view?.players.find((entry) => entry.player_id === id);
    return player ? player.name : id || "—";
  }
  function isMyTurn() {
    return Boolean(view && view.phase === "playing" && view.current_turn === view.you);
  }
  function can(kind) {
    return Boolean(view && !pending && view.legal_actions.includes(kind) && socket.connected);
  }
  function selectedCards() {
    if (!view) return [];
    return view.your_hand.filter((card) => selected.includes(card.id));
  }

  function cardNode(card) {
    const node = element("div", "dnup-card");
    node.dataset.v = String(card.value);
    node.dataset.o = String(card.other);
    node.append(element("strong", "dnup-card-value", String(card.value)));
    node.append(element("span", "dnup-card-other", String(card.other)));
    if (card.star) node.append(element("span", "dnup-card-star", "★"));
    return node;
  }

  function tokenNode(count) {
    const wrap = element("span", "dnup-tokens");
    wrap.dataset.dnupExplain = "tokens";
    tip(wrap, "tokens");
    for (let index = 0; index < view.target_tokens; index += 1) {
      wrap.append(element("span", "dnup-token" + (index < count ? "" : " is-empty"),
        TOKEN_LETTERS[index % TOKEN_LETTERS.length]));
    }
    return wrap;
  }

  function handCountNode(player) {
    const wrap = element("span", "dnup-area-hand");
    wrap.append(element("span", "dnup-back"));
    wrap.append(document.createTextNode(String(player.hand_count)));
    return tip(wrap, "hand_count");
  }

  function describe(row) {
    const who = playerName(row.player_id);
    switch (row.type) {
      case "round_start":
        return "Round " + row.round + ": " + who + " starts.";
      case "play":
        return who + " played " + row.count + "×" + row.value + ".";
      case "add":
        return who + " added a " + row.value + " to " + playerName(row.target_player) + " (now " + row.count + ").";
      case "take":
        return who + " took " + row.count + " card" + (row.count === 1 ? "" : "s") + " from " + playerName(row.target_player) + ".";
      case "rotate":
        return who + " rotated " + row.count + " card" + (row.count === 1 ? "" : "s") + ".";
      case "beaten":
        return row.discarded
          ? who + "'s set of " + row.count + "×" + row.value + " was beaten and discarded."
          : who + "'s set of " + row.count + "×" + row.value + " was beaten and returned rotated.";
      case "discard":
        return row.reason === "out"
          ? who + " is out, so their set was discarded."
          : who + " discarded their set.";
      case "finished":
        return who + " emptied their hand (" + (row.rank === 1 ? "1st" : "2nd") + ", +" + row.tokens + ").";
      default:
        return row.type;
    }
  }

  function renderTable() {
    const box = byId("Table");
    box.replaceChildren();
    if (!view) return;
    view.players.forEach((player) => {
      for (let area = 1; area <= view.areas_per_player; area += 1) {
        const set = view.table.find((entry) => entry.owner === player.player_id && entry.area === area);
        const tile = element("div", "dnup-area");
        tile.dataset.owner = player.player_id;
        tile.dataset.area = String(area);
        tile.dataset.dnupExplain = "area";
        if (view.phase === "playing" && view.current_turn === player.player_id && view.current_area === area) {
          tile.classList.add("is-current");
        }
        if (player.finished) tile.classList.add("is-out");
        const head = element("div", "dnup-area-head");
        head.append(element("span", "dnup-area-name", player.name));
        if (view.areas_per_player > 1) head.append(element("span", "dnup-area-tag", "Area " + area));
        if (player.is_bot) head.append(element("span", "dnup-area-tag", "bot"));
        head.append(tokenNode(player.tokens));
        head.append(handCountNode(player));
        tile.append(head);
        const setBox = element("div", "dnup-area-set");
        if (set) {
          setBox.classList.add("dnup-set");
          setBox.dataset.dnupExplain = "set";
          tip(setBox, "set");
          set.cards.forEach((card) => setBox.append(cardNode(card)));
        } else {
          setBox.append(element("span", "dnup-area-empty", player.finished ? "Out of cards" : "No set"));
        }
        tile.append(setBox);
        const targetable = isMyTurn() && !pending && set && player.player_id !== view.you && !player.finished;
        if (targetable) {
          tile.classList.add("is-target");
          tile.tabIndex = 0;
          tile.setAttribute("role", "button");
        }
        if (mask && mask.owner === player.player_id && mask.area === area && set) {
          const overlay = element("div", "dnup-mask");
          const options = maskOptions();
          const selection = selectedCards();
          // The player picks the exact card in their hand, so Add 1 only acts on that card.
          const chosen = selection.length === 1
            ? options.find((entry) => entry.card === selection[0].id)
            : null;
          const addButton = element("button", "dnup-btn dnup-btn-primary", "Add 1");
          addButton.type = "button";
          addButton.dataset.dnupMask = "add";
          addButton.dataset.owner = player.player_id;
          addButton.dataset.area = String(area);
          addButton.dataset.card = chosen ? String(chosen.card) : "";
          addButton.dataset.dnupExplain = "add";
          addButton.disabled = !chosen;
          const takeButton = element("button", "dnup-btn", "Take set");
          takeButton.type = "button";
          takeButton.dataset.dnupMask = "take";
          takeButton.dataset.owner = player.player_id;
          takeButton.dataset.area = String(area);
          takeButton.dataset.dnupExplain = "take";
          const row = element("div", "dnup-mask-row");
          row.append(addButton, takeButton);
          overlay.append(row);
          tile.append(overlay);
        }
        box.append(tile);
      }
    });
  }

  function maskOptions() {
    if (!mask || !view) return [];
    return (view.legal_adds || [])
      .filter((entry) => entry.target_player === mask.owner && entry.area === mask.area);
  }

  function addableIds() {
    return new Set(maskOptions().map((entry) => entry.card));
  }

  // The mask only holds the two buttons, so the guidance lives next to the hand.
  function maskHint() {
    const options = maskOptions();
    const selection = selectedCards();
    if (!options.length) return "No card in your hand matches this set. You can take the set instead.";
    if (selection.length > 1) return "Select one card to add to this set.";
    if (selection.length === 1) {
      return options.some((entry) => entry.card === selection[0].id)
        ? "Add 1 gives this card to the set."
        : "That card does not match this set.";
    }
    return "Select a card in your hand to add to this set.";
  }

  function renderHand() {
    const box = byId("Hand");
    box.replaceChildren();
    if (!view) return;
    const hand = view.your_hand || [];
    text("HandCount", "· " + hand.length);
    if (!hand.length) {
      box.append(element("span", "dnup-area-empty", "No cards left"));
      return;
    }
    const addable = addableIds();
    hand.forEach((card) => {
      const node = cardNode(card);
      node.dataset.id = String(card.id);
      node.tabIndex = 0;
      node.setAttribute("role", "button");
      const isSelected = selected.includes(card.id);
      node.classList.toggle("is-selected", isSelected);
      node.classList.toggle("is-addable", addable.has(card.id));
      node.setAttribute("aria-pressed", String(isSelected));
      box.append(node);
    });
  }

  function historyTable() {
    const wrap = element("div", "dnup-summary-table");
    const table = element("table");
    const head = element("tr");
    head.append(element("th", "", "Player"));
    view.score_history.forEach((round) => head.append(element("th", "", "R" + round.round_number)));
    head.append(element("th", "", "Total"));
    table.append(head);
    view.players.forEach((player) => {
      const row = element("tr");
      if (view.winner_ids.includes(player.player_id)) row.classList.add("is-winner");
      row.append(element("td", "", player.name));
      view.score_history.forEach((round) => {
        const award = round.awards.find((entry) => entry.player_id === player.player_id);
        row.append(element("td", "", award ? "+" + award.tokens : "—"));
      });
      row.append(element("td", "is-total", String(player.tokens)));
      table.append(row);
    });
    wrap.append(table);
    return wrap;
  }

  function renderSummary() {
    const box = byId("Summary");
    box.replaceChildren();
    if (!view || view.phase === "playing") {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");
    const actions = element("div", "dnup-summary-actions");
    if (view.phase === "round_summary") {
      const summary = view.round_summary;
      box.append(element("h3", "", "Round " + summary.round_number + " complete"));
      summary.awards.forEach((award) => {
        box.append(element("p", "",
          (award.rank === 1 ? "1st" : "2nd") + ": " + playerName(award.player_id)
          + " +" + award.tokens + " token" + (award.tokens === 1 ? "" : "s")));
      });
      box.append(historyTable());
      const next = element("button", "dnup-btn dnup-btn-primary", "Next Round");
      next.type = "button";
      next.dataset.dnupExplain = "next_round";
      next.disabled = !can("next_round");
      next.addEventListener("click", () => send({ type: "next_round" }));
      actions.append(next, element("span", "dnup-summary-ready",
        view.next_round_ready.length + " / " + view.players.length + " ready"));
    } else {
      box.append(element("h3", "", "Game over"));
      box.append(element("p", "", "Winner: " + view.winner_ids.map(playerName).join(" & ")));
      box.append(historyTable());
      if (can("confirm_results")) {
        const confirm = element("button", "dnup-btn dnup-btn-primary", "Confirm Results");
        confirm.type = "button";
        confirm.dataset.dnupExplain = "confirm";
        confirm.addEventListener("click", () => send({ type: "confirm_results" }));
        actions.append(confirm);
      }
      if (can("play_again")) {
        const again = element("button", "dnup-btn dnup-btn-primary", "Play Again");
        again.type = "button";
        again.dataset.dnupExplain = "play_again";
        again.addEventListener("click", () => send({ type: "play_again" }));
        actions.append(again);
      }
      const humans = view.players.filter((player) => !player.is_bot).length;
      actions.append(element("span", "dnup-summary-ready",
        view.confirm_ready.length + " / " + humans + " confirmed"));
    }
    box.append(actions);
  }

  function renderLog() {
    const log = byId("Log");
    const previous = log.scrollTop;
    log.replaceChildren();
    const rows = [...(view?.history || [])].reverse();
    text("LogCount", rows.length ? "(" + rows.length + ")" : "");
    if (!rows.length) log.append(element("li", "", "No moves yet."));
    rows.forEach((row) => log.append(element("li", "", describe(row))));
    log.scrollTop = previous;
  }

  function renderActions() {
    const play = byId("PlayBtn");
    const rotate = byId("RotateBtn");
    if (!view) {
      play.disabled = true;
      rotate.disabled = true;
      text("Hint", "");
      return;
    }
    const selection = selectedCards();
    let playable = false;
    let label = "Play";
    if (selection.length) {
      const entry = (view.legal_plays || []).find((play) => play.value === selection[0].value);
      playable = Boolean(entry && entry.sizes.includes(selection.length));
      label = "Play " + selection.length + "×" + selection[0].value;
    }
    play.textContent = label;
    play.disabled = !can("play") || !playable;
    rotate.disabled = !can("rotate");
    let hint;
    if (!socket.connected) {
      hint = "Connection lost. Use Reconnect to rejoin.";
    } else if (view.phase !== "playing") {
      hint = "";
    } else if (!isMyTurn()) {
      const last = view.history[view.history.length - 1];
      hint = "Waiting for " + playerName(view.current_turn) + "." + (last ? " " + describe(last) : "");
    } else if (pending) {
      hint = "Sending your move…";
    } else if (mask) {
      hint = maskHint();
    } else if (!selection.length) {
      hint = "Tap cards of one value to build a set, or tap an opponent's set to add or take it.";
    } else if (!playable) {
      hint = "That set does not beat the set of the same size already on the table.";
    } else {
      hint = "Play " + selection.length + "×" + selection[0].value + ", or tap an opponent's set instead.";
    }
    text("Hint", hint);
    const yourTurn = isMyTurn() && socket.connected;
    panel.classList.toggle("is-your-turn", yourTurn);
    panel.classList.toggle("is-waiting", !isMyTurn());
    document.getElementById("roomControlsPanel")?.classList.toggle("dnup-turn", yourTurn);
  }

  function render() {
    if (!view) return;
    const spectator = !view.players.some((player) => player.player_id === view.you);
    panel.classList.toggle("is-spectator", spectator);
    text("StatusText", statusText());
    text("RoundInfo", "Round " + view.round_number + " · first to " + view.target_tokens + " tokens");
    renderSummary();
    renderTable();
    renderHand();
    renderLog();
    renderActions();
    dnupHintWidget?.refresh();
  }

  function statusText() {
    if (!view) return "Waiting to start";
    if (view.phase === "game_over") return "Game over";
    if (view.phase === "round_summary") return "Round " + view.round_number + " complete";
    const area = view.areas_per_player > 1 ? " · Area " + view.current_area : "";
    return view.current_turn === view.you
      ? "Your turn" + area
      : "Waiting for " + playerName(view.current_turn) + area;
  }

  function pruneSelection() {
    const hand = view?.your_hand || [];
    selected = selected.filter((id) => hand.some((card) => card.id === id));
    const values = new Set(selectedCards().map((card) => card.value));
    if (values.size > 1) selected = [];
    if (mask) {
      const set = view.table.find((entry) => entry.owner === mask.owner && entry.area === mask.area);
      const owner = view.players.find((player) => player.player_id === mask.owner);
      if (!set || !owner || owner.finished || owner.player_id === view.you) mask = null;
    }
  }

  function toggleCard(card) {
    if (!isMyTurn() || pending) return;
    // With a set mask open, tapping a card that fits that set picks exactly that card.
    const fitsMask = Boolean(mask) && addableIds().has(card.id);
    if (selected.includes(card.id)) {
      selected = selected.filter((id) => id !== card.id);
    } else if (fitsMask) {
      selected = [card.id];
    } else {
      const value = selectedCards()[0]?.value;
      selected = value === undefined || value === card.value ? [...selected, card.id] : [card.id];
    }
    renderHand();
    renderTable();
    renderActions();
  }

  function send(action) {
    if (pending) return;
    pending = true;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { pending = false; renderActions(); }, 2500);
    selected = [];
    mask = null;
    renderHand();
    renderTable();
    renderActions();
    sendAction(action);
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tooltip.classList.add("hidden");
  }
  function showTip(target, autoHide) {
    if (!target || !target.dataset.dnupTip) return;
    if (dnupExplainWidget?.isActive() || dnupHelpWidget?.isOpen()) return;
    clearTimeout(tipTimer);
    tooltip.textContent = target.dataset.dnupTip;
    tooltip.classList.remove("hidden");
    const rect = target.getBoundingClientRect();
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, innerWidth - box.width - 12));
    const top = rect.bottom + box.height + 18 < innerHeight ? rect.bottom + 7 : Math.max(12, rect.top - box.height - 7);
    tooltip.style.left = left + "px";
    tooltip.style.top = top + "px";
    if (autoHide) tipTimer = setTimeout(hideTip, 3000);
  }
  function refreshTips() {
    panel.querySelectorAll("[data-dnup-tip-key]").forEach((node) => {
      node.dataset.dnupTip = pick(DNUP_TIPS[node.dataset.dnupTipKey]);
    });
    hideTip();
  }

  function clearState() {
    view = null;
    pending = false;
    selected = [];
    mask = null;
    renderSignature = null;
    clearTimeout(pendingTimer);
    hideTip();
    dnupHintWidget?.close();
    dnupExplainWidget?.exit();
    ["Table", "Hand", "Log", "Summary"].forEach((suffix) => byId(suffix).replaceChildren());
    byId("Summary").classList.add("hidden");
    text("StatusText", "Waiting to start");
    text("RoundInfo", "Round —");
    text("HandCount", "");
    text("LogCount", "");
    byId("LogBox").open = false;
    panel.classList.remove("is-your-turn", "is-waiting", "is-spectator");
    document.getElementById("roomControlsPanel")?.classList.remove("dnup-turn");
    renderActions();
  }

  function initDnupHelpExplain() {
    if (dnupHelpWidget || typeof window.obgCreateHelp !== "function") return;
    dnupHelpWidget = window.obgCreateHelp(DNUP_HELP_CONFIG);
    dnupExplainWidget = window.obgCreateExplain({
      gameId: "dnup",
      attribute: "data-dnup-explain",
      explanations: DNUP_EXPLAIN,
      button: byId("ExplainBtn"),
      root: () => panel,
      bypass: ["#dnupHelpBtn", "#dnupExplainBtn", "#dnupHintBtn", ".obg-hint-dialog"]
    });
    function hintMarkup(language) {
      if (typeof window.getDnupHints !== "function") return "";
      const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
      const model = window.getDnupHints(view, language);
      const items = model.items.map((item) =>
        '<li class="dnup-hint-item"><span class="dnup-hint-priority">' + esc(item.priority) + "</span>"
        + '<div class="dnup-hint-content"><h3>' + esc(item.title) + "</h3>"
        + item.reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("")
        + "</div></li>").join("");
      return '<p class="dnup-hint-summary">' + esc(model.summary) + "</p>"
        + '<ol class="dnup-hint-list">' + items + "</ol>"
        + model.notes.map((note) => '<p class="dnup-hint-note">' + esc(note) + "</p>").join("");
    }
    if (typeof window.obgCreateHint === "function") {
      dnupHintWidget = window.obgCreateHint({
        gameId: "dnup",
        button: byId("HintBtn"),
        className: "dnup-hint-dialog",
        onOpen: () => { dnupExplainWidget?.exit(); dnupHelpWidget?.close(); hideTip(); },
        render: (language) => hintMarkup(language),
      });
    }
    byId("HintBtn")?.addEventListener("click", () => dnupHintWidget?.open());
    byId("HelpBtn")?.addEventListener("click", () => {
      dnupHintWidget?.close();
      dnupExplainWidget?.exit();
      dnupHelpWidget.open();
    });
    byId("ExplainBtn")?.addEventListener("click", () => dnupExplainWidget?.toggle());
    document.addEventListener("obg:help-lang", refreshTips);
  }

  byId("PlayBtn").addEventListener("click", () => {
    const selection = selectedCards();
    if (!selection.length || !can("play")) return;
    send({ type: "play", cards: selection.map((card) => card.id) });
  });
  byId("RotateBtn").addEventListener("click", () => {
    if (can("rotate")) send({ type: "rotate" });
  });
  byId("Hand").addEventListener("click", (event) => {
    const node = event.target.closest(".dnup-card[data-id]");
    if (!node) return;
    event.stopPropagation();
    const card = (view?.your_hand || []).find((entry) => entry.id === Number(node.dataset.id));
    if (card) toggleCard(card);
  });
  byId("Hand").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = event.target.closest(".dnup-card[data-id]");
    if (!node) return;
    event.preventDefault();
    const card = (view?.your_hand || []).find((entry) => entry.id === Number(node.dataset.id));
    if (card) toggleCard(card);
  });
  byId("Table").addEventListener("click", (event) => {
    const maskButton = event.target.closest("[data-dnup-mask]");
    if (maskButton) {
      event.stopPropagation();
      const owner = maskButton.dataset.owner;
      const area = Number(maskButton.dataset.area);
      if (maskButton.dataset.dnupMask === "take") {
        if (can("take")) send({ type: "take", target_player: owner, area });
        return;
      }
      const cardId = Number(maskButton.dataset.card);
      const add = (view.legal_adds || []).find(
        (entry) => entry.card === cardId && entry.target_player === owner && entry.area === area);
      if (add && can("add")) {
        send({ type: "add", card: add.card, target_player: add.target_player, area: add.area });
      }
      return;
    }
    const tile = event.target.closest(".dnup-area.is-target");
    if (!tile) return;
    event.stopPropagation();
    const owner = tile.dataset.owner;
    const area = Number(tile.dataset.area);
    mask = mask && mask.owner === owner && mask.area === area ? null : { owner, area };
    // The hand highlights the cards that fit the open set, so it must be redrawn too.
    renderHand();
    renderTable();
    renderActions();
  });
  byId("Table").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const tile = event.target.closest(".dnup-area.is-target");
    if (!tile || event.target.closest("button")) return;
    event.preventDefault();
    const owner = tile.dataset.owner;
    const area = Number(tile.dataset.area);
    mask = mask && mask.owner === owner && mask.area === area ? null : { owner, area };
    // The hand highlights the cards that fit the open set, so it must be redrawn too.
    renderHand();
    renderTable();
    renderActions();
  });
  panel.addEventListener("click", (event) => {
    const tipTarget = event.target.closest("[data-dnup-tip]");
    if (tipTarget) {
      showTip(tipTarget, true);
      return;
    }
    if (event.target.closest("button, .dnup-card, .dnup-area.is-target, summary, details")) return;
    if (selected.length || mask) {
      selected = [];
      mask = null;
      renderHand();
      renderTable();
      renderActions();
    }
  });
  panel.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showTip(event.target.closest("[data-dnup-tip]"));
  });
  panel.addEventListener("pointerout", hideTip);
  panel.addEventListener("focusin", (event) => showTip(event.target.closest("[data-dnup-tip]")));
  panel.addEventListener("focusout", hideTip);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.classList.contains("hidden")) {
      dnupExplainWidget?.exit();
      hideTip();
      if (selected.length || mask) {
        selected = [];
        mask = null;
        renderHand();
        renderTable();
        renderActions();
      }
    }
  }, true);
  document.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  window.addEventListener("blur", hideTip);

  window.renderDnupGameState = (data) => {
    if (data?.view?.game_id !== "dnup" || currentGameType !== "dnup") return;
    if (data.room_id && currentRoomState?.room_id !== data.room_id) return;
    const signature = JSON.stringify([
      data.room_id, data.view.round_number, data.view.turn_number, data.view.phase,
      data.view.next_round_ready, data.view.confirm_ready, data.view.rematch_ready, data.view.you
    ]);
    if (signature !== renderSignature) {
      pending = false;
      clearTimeout(pendingTimer);
      hideTip();
    }
    renderSignature = signature;
    view = data.view;
    pruneSelection();
    render();
  };
  window.clearDnupState = clearState;
  window.showDnupHeaderActions = (visible) => {
    header.style.display = visible ? "flex" : "none";
    if (!visible) clearState();
    if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
  };

  function sync() {
    socket.on("room:state", (state) => {
      if (state?.game_type === "dnup" && state.status === "lobby") clearState();
    });
    socket.on("system:error", () => {
      pending = false;
      clearTimeout(pendingTimer);
      renderActions();
    });
    socket.on("disconnect", () => {
      pending = false;
      clearTimeout(pendingTimer);
      renderActions();
      hideTip();
    });
    socket.on("connect", renderActions);
    if (typeof lastGameStatePayload !== "undefined" && lastGameStatePayload?.game_type === "dnup") {
      window.renderDnupGameState(lastGameStatePayload);
    }
  }

  initDnupHelpExplain();
  refreshTips();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", sync, { once: true });
  } else {
    sync();
  }
})();
