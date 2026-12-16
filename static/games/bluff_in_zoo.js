(function () {
  "use strict";

  const GAME_ID = "bluff_in_zoo";

  function init() {
    const byId = (suffix) => document.getElementById(`bluffInZoo${suffix}`);
    const panel = byId("Panel");
    if (!panel || panel.dataset.bizReady) return;
    panel.dataset.bizReady = "true";

    let view = null;
    let activeRoom = null;
    let selection = null;
    let inFlight = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let gesture = null;
    let suppressClick = false;

    const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
    const SHAPES = ["●", "▲", "■", "◆", "✦", "⬟"];
    const COLORS = ["#f0c36a", "#7fd1b9", "#f28b82", "#9cc4ff", "#d7a6ff", "#b6d97a"];

    const explanations = {
      status: {
        zh: "状态行显示第几轮、牌库剩余张数、罚牌上限，以及现在轮到谁。",
        en: "The status line shows the round, cards left in the deck, the penalty limit and whose decision it is."
      },
      limit: {
        zh: "罚牌上限：有人罚牌达到这个数量时游戏结束。牌库不够把所有人的手牌补满 5 张时也会结束。",
        en: "Penalty limit: the game ends when someone reaches this many penalty cards, or when the deck can no longer refill every hand to 5."
      },
      players: {
        zh: "所有玩家的公开信息：手牌张数、已收下的罚牌数、本轮起始玩家，以及谁已经确认。每位玩家用形状和颜色区分。",
        en: "Public information for every player: cards in hand, penalty cards collected, who starts this round and who has confirmed. Each player has a shape and colour."
      },
      pile: {
        zh: "目击牌堆：本轮所有背面朝上打出的牌。只有你自己打出的牌对你显示牌面，其他人看到的都是牌背。牌堆只在有人喊抓时才会翻开。",
        en: "The sightings pile: every card played face down this round. Only your own cards show their face to you. The pile is revealed only when somebody calls the claim."
      },
      trail: {
        zh: "本轮按顺序的全部声明。标注 bluff 的那次没有出牌。",
        en: "Every claim made this round, in order. A claim marked bluff added no card."
      },
      claim: {
        zh: "当前声明：最后一位吹牛者说牌堆里一共有几只某种动物。后面的声明必须比前一句更大，可以出牌加码，也可以不出牌只加码。",
        en: "The current claim: the last bluffer says how many of one animal the pile holds. Every new claim must beat the previous one, either by adding a card or by raising with no card."
      },
      hand: {
        zh: "你的私密手牌。点一张牌，再选数量和动物组成声明。动物卡的数字是它代表的只数，万用卡可以当作任何动物，功能卡和禁止卡会改变整堆的计数方式。",
        en: "Your private hand. Tap a card, then choose a quantity and an animal for your claim. Animal cards show how many they count as, wild cards count as any animal, and function or ban cards change how the whole pile is counted."
      },
      composer: {
        zh: "声明面板：用减号和加号选数量，点动物按钮选种类。声明不必和你打出的牌一致，但被抓到说谎时整堆牌都归你。",
        en: "Claim builder: use minus and plus to pick a quantity and tap an animal to name it. Your claim need not match the card you play, but a caught bluff costs you the whole pile."
      },
      quantity: {
        zh: "数量必须高于上一句，或者与上一句相同但动物更大。数量上限是牌堆张数的三倍，用尽后只能喊抓。",
        en: "The quantity must beat the previous claim, or keep it and name a bigger animal. It may not exceed three times the number of cards in the pile, after which the only option is to call."
      },
      play: {
        zh: "把选中的牌背面朝上放进牌堆，并公开这句声明。",
        en: "Place the selected card face down in the pile and announce this claim."
      },
      bluff: {
        zh: "不出牌，只把声明抬得更高。牌堆不会多牌，但你的声明更难成立。",
        en: "Add no card and only raise the claim. The pile does not grow, but the claim becomes harder to back up."
      },
      draw: {
        zh: "从牌库抽一张，只有你能看，然后必须立刻打出并声明。",
        en: "Draw one card from the deck, look at it privately, then play it immediately with a claim."
      },
      catch: {
        zh: "喊抓：质疑上一句声明。翻开后数最后声明的动物，不够数则吹牛者收下整堆，够数则你收下整堆。",
        en: "Call it: challenge the last claim. The pile is revealed and the claimed animal is counted. Too few means the bluffer takes the pile, enough means you take it."
      },
      cancel: {
        zh: "取消这次选择，牌留在手里。",
        en: "Cancel this choice and keep the card in hand."
      },
      drawn: {
        zh: "你刚从牌库抽到的牌，只有你能看见。你必须立刻打出它。",
        en: "The card you just drew from the deck. Only you can see it and you must play it now."
      },
      result: {
        zh: "抓牌后的翻牌结果：逐张显示每张牌算了几只，以及最后声明的动物总数。",
        en: "Reveal after a call: each card shows how many it counted as, plus the total of the claimed animal."
      },
      continue: {
        zh: "本轮结果会一直保留，所有玩家都点 Next Round 之后才开始下一轮。",
        en: "The reveal stays visible until every player chooses Next Round."
      },
      ready: {
        zh: "已经确认的玩家人数。机器人会自动确认。",
        en: "How many players have confirmed. Bots confirm automatically."
      },
      final: {
        zh: "终局结算：罚牌最少的玩家获胜，并列则共同获胜。所有玩家确认后才能 Play Again。",
        en: "Final standings: the player with the fewest penalty cards wins, and ties share the win. Play Again appears after every player confirms."
      },
      confirm: {
        zh: "确认已经看过最终结果。所有玩家确认前不会开放 Play Again。",
        en: "Confirm that you have seen the final results. Play Again stays closed until every player has confirmed."
      },
      play_again: {
        zh: "用相同的玩家和设置重新开一局。",
        en: "Start a new game with the same players and settings."
      },
      log: {
        zh: "之前各轮的抓牌记录：谁吹牛、谁抓、牌堆实际有几只。",
        en: "Earlier rounds: who bluffed, who called and how many were actually in the pile."
      }
    };

    const BLUFF_HELP = {
      gameId: GAME_ID,
      title: { zh: "动物园吹牛", en: "Bluff in Zoo" },
      basic: {
        win: {
          zh: "罚牌最少的玩家获胜，并列时共同获胜。",
          en: "The player with the fewest penalty cards wins, and ties share the win."
        },
        turn: {
          zh: "轮到你时，出牌并吹牛、不出牌只加码、或者喊抓，三选一。",
          en: "On your turn do one of three things: play a card and claim, raise the claim with no card, or call it."
        },
        key: {
          zh: "让自己的声明听起来可信，同时判断别人是不是在吹牛，因为被抓的一方要把整堆牌收走。",
          en: "Make your own claims believable while judging whether others are bluffing, because whoever is caught takes the whole pile."
        }
      },
      sections: [
        {
          id: "flow",
          label: { zh: "一轮怎么玩", en: "How a round works" },
          html: {
            zh: "<h3>牌与发牌</h3><p>完整牌组有 107 张。五种动物，每种动物都有 1 只、2 只、3 只三种牌面，每种牌面 5 张，一共 75 张。另有 12 张万用卡(⭐)、6 张变成1只(1️⃣)、6 张变成1种(🔄)和 8 张禁止卡(🚫)。基础牌组去掉后三种特殊牌，一共 87 张。每人发 5 张手牌，随机一位玩家先开始。</p><h3>你的回合</h3><p>轮到你时三选一。</p><ol><li><b>出牌并吹牛</b>：从手里打出一张背面朝上的牌，然后声明牌堆里一共有几只某种动物。你也可以先从牌库抽一张，只有你能看，然后必须立刻打出。</li><li><b>不出牌只加码</b>：不放牌，只把声明抬得更高。</li><li><b>喊抓</b>：质疑上一句声明，牌堆立刻翻开。</li></ol><p>起始玩家的第一句声明必须是 1 只某种动物。之后每一句声明都要比上一句更大。</p><h3>抓牌结算</h3><p>有人喊抓后，所有人一起数最后声明的那种动物一共有几只。如果少于声明的数量，最后吹牛的人说了谎，他收下整堆牌作为罚牌。如果够数，抓错的人收下整堆。牌堆清空后进入下一轮。</p>",
            en: "<h3>Cards and dealing</h3><p>The full deck has 107 cards. Each of the five animals comes as 1, 2 and 3 animals on the card, with five copies of each, which makes 75 animal cards. There are also 12 wild cards (⭐), 6 All become 1 cards (1️⃣), 6 All become one kind cards (🔄) and 8 Ban cards (🚫). The basic deck drops the last three kinds and has 87 cards. Everyone gets 5 cards and a random player starts.</p><h3>Your turn</h3><p>On your turn choose one of three actions.</p><ol><li><b>Play and claim</b>: put one hand card face down, then say how many of one animal the pile holds. You may instead draw one card from the deck, look at it alone, and play it right away.</li><li><b>Raise with no card</b>: add nothing and announce a bigger claim.</li><li><b>Call it</b>: challenge the last claim and reveal the pile.</li></ol><p>The starting player's first claim must be exactly 1 of some animal. Every later claim must beat the one before it.</p><h3>Resolving a call</h3><p>After a call everyone counts the claimed animal in the pile. If there are fewer than claimed, the last bluffer was lying and takes the whole pile as penalty cards. If there are enough, the caller takes the pile. The pile is then cleared for the next round.</p>"
          }
        },
        {
          id: "claims",
          label: { zh: "声明与计数", en: "Claims and counting" },
          html: {
            zh: "<h3>怎样才算更大</h3><p>一句声明由数量和动物组成。动物的大小顺序是大象(🐘)、狮子(🦁)、狐狸(🦊)、兔子(🐰)、老鼠(🐭)。新声明可以用更大的数量配任意动物，也可以保持数量不变但换成更大的动物。</p><h3>数牌堆</h3><p>抓牌后只数最后声明的那种动物。动物相同的牌按牌面数字计数，万用卡(⭐)算作声明的动物并按牌面数字计数，其他动物的牌不算。</p><h3>牌堆大小的意义</h3><p>被抓的一方要收走整堆牌，所以牌堆越大，赌注越高。声明的数量不能超过牌堆张数的三倍，这条限制保证每一轮一定会结束。</p>",
            en: "<h3>What counts as bigger</h3><p>A claim names a quantity and an animal. Animals rank Elephant (🐘), Lion (🦁), Fox (🦊), Rabbit (🐰), Mouse (🐭). A new claim may use a larger quantity with any animal, or keep the quantity and name a bigger animal.</p><h3>Counting the pile</h3><p>Only the animal of the last claim is counted. Matching animal cards count their printed number, and a wild card (⭐) counts as the claimed animal with its printed number. Other animals count nothing.</p><h3>Why pile size matters</h3><p>Whoever is caught takes the whole pile, so a bigger pile is a bigger bet. A claim may not exceed three times the number of cards in the pile, which guarantees that every round ends.</p>"
          }
        },
        {
          id: "cards",
          label: { zh: "特殊牌", en: "Special cards" },
          html: {
            zh: "<h3>功能卡</h3><p>完整牌组里有两种功能卡，各 6 张。<b>变成1种(🔄)</b>生效时，牌堆里所有动物卡和万用卡都当作最后声明的那种动物来数。<b>变成1只(1️⃣)</b>生效时，每张动物卡和万用卡都只算 1 只。两种功能卡同时生效时，每张牌都只算 1 只所声明的动物。同一种功能卡打出多张时，只有第一张生效。</p><h3>禁止卡</h3><p>禁止卡(🚫)共 8 张。牌堆里的禁止卡是奇数张时，两种功能卡全部失效。是偶数张时，禁止卡互相抵消，功能卡照常生效。</p><h3>基础牌组</h3><p>基础牌组没有功能卡和禁止卡，只比动物和万用卡，适合第一次玩。</p>",
            en: "<h3>Function cards</h3><p>The full deck has two function cards, six of each. While All become one kind (🔄) is active, every animal card and wild card counts as the claimed animal. While All become 1 (1️⃣) is active, each animal card and wild card counts as only 1. With both active, every card counts as 1 of the claimed animal. If several copies of the same function card are in the pile, only the first one works.</p><h3>Ban cards</h3><p>There are 8 Ban cards (🚫). An odd number of Ban cards in the pile switches both function cards off. An even number cancels out, so function cards work normally.</p><h3>Basic deck</h3><p>The basic deck has no function or Ban cards, so only animals and wild cards matter. It is a good first game.</p>"
          }
        },
        {
          id: "end",
          label: { zh: "轮末与终局", en: "Round end and game end" },
          html: {
            zh: "<h3>补牌与轮换</h3><p>一轮结束后，所有人把手牌补满 5 张，起始玩家按顺时针轮到下一位。被收走的罚牌不会回到牌库。</p><h3>游戏何时结束</h3><p>满足下面任意一条时游戏结束。</p><ul><li>有人的罚牌达到上限，默认 30 张，可以在房间里改成 20 或 40。</li><li>牌库剩下的牌不够把所有玩家都补满 5 张。</li></ul><p>结束时罚牌最少的玩家获胜，并列则共同获胜。</p><h3>轮末暂停与终局确认</h3><p>每次抓牌翻牌后，结果会保留在桌面上，所有玩家都点 Next Round 才进入下一轮。终局结算面板会列出每位玩家的罚牌数，所有玩家确认之后才会出现 Play Again。</p>",
            en: "<h3>Refill and rotation</h3><p>After a round everyone refills to 5 cards and the starting player moves one seat clockwise. Penalty cards taken from the pile never return to the deck.</p><h3>When the game ends</h3><p>The game ends as soon as either condition is met.</p><ul><li>Someone has reached the penalty limit, 30 cards by default, which can be set to 20 or 40 in the room.</li><li>The deck no longer holds enough cards to refill every hand to 5.</li></ul><p>The player with the fewest penalty cards wins, and ties share the win.</p><h3>Pauses and confirmation</h3><p>After each reveal the result stays on the table until every player chooses Next Round. The final panel lists every player's penalty count, and Play Again appears only after every player has confirmed.</p>"
          }
        },
        {
          id: "online",
          label: { zh: "线上操作", en: "Playing online" },
          html: {
            zh: "<h3>牌桌各位置</h3><p>下图是手机竖屏的牌桌，图上的编号对应下面的说明。</p><figure class='biz-help-figure'><img src='/static/assets/bluff_in_zoo/help_table_mobile.png?v=1' alt='手机竖屏牌桌，标出了状态行、玩家区、目击牌堆、当前声明和你的手牌'></figure><ol class='biz-help-legend'><li><b>状态行</b>：第几轮、牌库剩余、罚牌上限，以及现在轮到谁。</li><li><b>玩家区</b>：每位玩家的手牌数、罚牌数和确认状态，形状和颜色用来区分玩家。</li><li><b>目击牌堆</b>：本轮所有背面朝上的牌，你自己的牌会对你显示牌面。</li><li><b>当前声明</b>：最后一句声明的内容。</li><li><b>操作按钮</b>：喊抓、不出牌加码和抽牌。</li><li><b>你的手牌</b>：点一张牌开始声明。</li></ol><h3>怎么出牌和喊抓</h3><p>轮到你时点一张手牌，声明面板会出现在手牌上方。选好数量和动物后点 Play face down，牌就背面朝上进入牌堆。想加码但不出牌时点 Raise with no card，想从牌库抽牌时点 Draw a card，觉得上一句是假话时点 Call it。点牌桌空白处或按 Esc 可以取消选择。</p><figure class='biz-help-figure'><img src='/static/assets/bluff_in_zoo/help_turn_mobile.png?v=1' alt='轮到自己时的界面，标出了选中的手牌、声明面板、数量加减、动物按钮、Play 和 Cancel'></figure><ol class='biz-help-legend'><li><b>选中的手牌</b>：只有你能看见牌面。</li><li><b>数量</b>：用减号和加号调整，必须比上一句更大，或者同数配更大的动物。</li><li><b>动物</b>：五个按钮，当前不合法的会变灰。</li><li><b>Play face down</b>：确认出牌并公开声明。</li><li><b>Cancel</b>：放弃这次选择。</li></ol><h3>翻牌与终局</h3><p>有人喊抓后，牌堆会逐张翻开并标出每张牌算了几只。结果面板一直保留到所有人点 Next Round。终局面板会按罚牌从少到多列出所有人，确认后出现 Play Again。</p><figure class='biz-help-figure'><img src='/static/assets/bluff_in_zoo/help_result_mobile.png?v=1' alt='抓牌后的翻牌结果，标出了逐张计数、总数对比和 Next Round'></figure><ol class='biz-help-legend'><li><b>逐张计数</b>：每张牌下面写着它算了几只以及原因。</li><li><b>总数对比</b>：声明的数量和实际数量，以及谁收下整堆牌。</li><li><b>Next Round</b>：所有人确认后才进入下一轮。</li></ol>",
            en: "<h3>Where things are</h3><p>This picture shows the table on a phone in portrait. The numbers on the picture match the list below.</p><figure class='biz-help-figure'><img src='/static/assets/bluff_in_zoo/help_table_mobile.png?v=1' alt='Phone table with the status line, players, sightings pile, current claim and your hand marked'></figure><ol class='biz-help-legend'><li><b>Status line</b>: the round, cards left in the deck, the penalty limit and whose decision it is.</li><li><b>Players</b>: hand size, penalty count and confirmation for each player, with a shape and colour per player.</li><li><b>Sightings pile</b>: every face-down card this round. Your own cards show their face to you.</li><li><b>Current claim</b>: the last claim on the table.</li><li><b>Action buttons</b>: Call it, Raise with no card and Draw a card.</li><li><b>Your hand</b>: tap a card to start a claim.</li></ol><h3>Playing and calling</h3><p>On your turn tap a hand card and the claim builder appears above your hand. Pick a quantity and an animal, then press Play face down. Press Raise with no card to raise without adding a card, Draw a card to draw from the deck, or Call it when you think the last claim is false. Tap empty space on the table or press Esc to cancel a selection.</p><figure class='biz-help-figure'><img src='/static/assets/bluff_in_zoo/help_turn_mobile.png?v=1' alt='Your turn with the selected card, claim builder, quantity stepper, animal buttons, Play and Cancel marked'></figure><ol class='biz-help-legend'><li><b>Selected card</b>: only you can see its face.</li><li><b>Quantity</b>: use minus and plus. It must beat the previous claim or keep the number with a bigger animal.</li><li><b>Animals</b>: five buttons. Animals that are not legal right now are greyed out.</li><li><b>Play face down</b>: confirm the card and announce the claim.</li><li><b>Cancel</b>: drop this selection.</li></ol><h3>Reveal and final results</h3><p>After a call the pile is turned face up and every card shows how many it counted as. The result panel stays until everyone presses Next Round. The final panel ranks everyone by penalty cards, and Play Again appears after everyone confirms.</p><figure class='biz-help-figure'><img src='/static/assets/bluff_in_zoo/help_result_mobile.png?v=1' alt='Reveal after a call with per-card counts, the claim versus the count, and Next Round marked'></figure><ol class='biz-help-legend'><li><b>Per-card count</b>: how many each card counted as and why.</li><li><b>Claim versus count</b>: the claimed number, the real number and who takes the pile.</li><li><b>Next Round</b>: the next round starts once everyone has confirmed.</li></ol>"
          }
        }
      ]
    };

    // Card faces are narrow, so special cards carry a short label. The full
    // name stays in the aria-label and in Explain.
    const SHORT_KIND = { all_one: "All 1", all_kind: "One kind", ban: "Ban" };

    const NOTE_TEXT = {
      match: { short: "counts", zh: "它和声明的动物相同，按牌面数字计数", en: "it matches the claimed animal and counts its printed number" },
      wild: { short: "wild", zh: "万用卡算作声明的动物，按牌面数字计数", en: "a wild card counts as the claimed animal with its printed number" },
      converted: { short: "one kind", zh: "变成1种生效，其他动物也当作声明的动物", en: "All become one kind turns it into the claimed animal" },
      other: { short: "other animal", zh: "它不是声明的动物，不计数", en: "it is not the claimed animal and counts nothing" },
      function_active: { short: "function active", zh: "这是第一张同名功能卡，效果生效", en: "this is the first copy, so the function is active" },
      function_duplicate: { short: "no extra effect", zh: "同名功能卡只有第一张生效", en: "only the first copy of a function card works" },
      function_blocked: { short: "blocked", zh: "牌堆里有奇数张禁止卡，功能卡失效", en: "an odd number of Ban cards switches the function off" },
      ban_effective: { short: "Ban active", zh: "禁止卡是奇数张，功能卡失效", en: "an odd number of Ban cards cancels the function cards" },
      ban_cancelled: { short: "Bans cancel", zh: "禁止卡是偶数张，互相抵消", en: "an even number of Ban cards cancels out" }
    };

    const helpLang = () => (typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh");
    const help = typeof window.obgCreateHelp === "function"
      ? window.obgCreateHelp(BLUFF_HELP)
      : { open() {}, close() {}, isOpen: () => false };
    const explain = typeof window.obgCreateExplain === "function" ? window.obgCreateExplain({
      gameId: GAME_ID, attribute: "data-biz-explain", explanations: explanations,
      button: byId("ExplainBtn"), root: () => panel,
      bypass: ["#bluffInZooHelpBtn", "#bluffInZooExplainBtn", "#bluffInZooHintBtn", ".obg-hint-dialog", ".obg-help-dialog"]
    }) : { exit() {}, toggle() {}, isActive: () => false, refresh() {} };
    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      className: "biz-hint-dialog",
      onOpen: () => { explain.exit(); help.close(); hideTooltip(); },
      render: (lang) => {
        const advice = buildHint(lang);
        return '<p class="biz-hint-summary">' + esc(advice.summary) + "</p>"
          + '<ol class="biz-hint-list">' + advice.items.map((item, index) =>
            '<li data-biz-hint-action="' + esc(item.action) + '"><h4>' + (index + 1) + ". " + esc(item.title)
            + "</h4><p>" + esc(item.reason) + "</p></li>").join("") + "</ol>"
          + '<p class="biz-hint-caveat">' + esc(advice.caveat) + "</p>";
      }
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    const can = (type) => Boolean(view?.legal_actions?.includes(type) && !inFlight);
    const animal = (id) => (view?.animals || []).find((entry) => entry.id === id);
    const animalLabel = (id) => animal(id)?.en || id;
    const animalIcon = (id) => animal(id)?.icon || "❔";
    const player = (id) => view?.players?.find((entry) => entry.player_id === id);
    const playerName = (id) => player(id)?.name || "Guest";
    const takeVerb = (id) => (/^you$/i.test(playerName(id)) ? "take" : "takes");
    const seatIndex = (id) => Math.max(0, (view?.turn_order || []).indexOf(id));
    const marker = (id) => ({
      shape: SHAPES[seatIndex(id) % SHAPES.length],
      color: COLORS[seatIndex(id) % COLORS.length]
    });
    const kindInfo = (kind) => view?.card_kinds?.[kind] || { zh: kind, en: kind, icon: "🃏" };
    const isPlayer = () => Boolean(view?.players?.some((entry) => entry.is_you));

    function describe(node, key, text, passive = false) {
      explanations[key] = typeof text === "string" ? { zh: text, en: text } : text;
      node.setAttribute("data-biz-explain", key);
      if (passive) {
        node.dataset.bizTip = key;
        node.title = explanations[key].en;
        node.tabIndex = 0;
      }
    }

    function cardLabel(card) {
      if (!card) return "";
      if (card.kind === "animal") return `${card.quantity} ${animalIcon(card.animal)} ${animalLabel(card.animal)}`;
      if (card.kind === "wild") return `${card.quantity} ${kindInfo("wild").icon} Wild`;
      const info = kindInfo(card.kind);
      return `${info.icon} ${info.en}`;
    }

    function cardFaceHtml(card) {
      if (!card) return "";
      if (card.kind === "animal") {
        return `<span class="biz-card-qty">${card.quantity}</span>`
          + `<span class="biz-card-icon" aria-hidden="true">${esc(animalIcon(card.animal))}</span>`
          + `<span class="biz-card-name">${esc(animalLabel(card.animal))}</span>`;
      }
      if (card.kind === "wild") {
        const info = kindInfo("wild");
        return `<span class="biz-card-qty">${card.quantity}</span>`
          + `<span class="biz-card-icon" aria-hidden="true">${esc(info.icon)}</span>`
          + `<span class="biz-card-name">Wild</span>`;
      }
      const info = kindInfo(card.kind);
      return `<span class="biz-card-qty" aria-hidden="true">${esc(info.icon)}</span>`
        + `<span class="biz-card-icon" aria-hidden="true">${esc(info.icon)}</span>`
        + `<span class="biz-card-name">${esc(SHORT_KIND[card.kind] || info.en)}</span>`;
    }

    function cardExplain(card) {
      if (!card) return { zh: "", en: "" };
      if (card.kind === "animal") {
        const entry = animal(card.animal) || { zh: card.animal, en: card.animal, icon: "🐾" };
        return {
          zh: `${entry.zh}(${entry.icon})卡，牌面是 ${card.quantity} 只。声明${entry.zh}时它计入 ${card.quantity} 只，声明别的动物时不算。`,
          en: `${entry.en} card (${entry.icon}) worth ${card.quantity}. It adds ${card.quantity} when ${entry.en} is claimed and nothing for any other animal.`
        };
      }
      if (card.kind === "wild") {
        const info = kindInfo("wild");
        return {
          zh: `万用卡(${info.icon})，牌面是 ${card.quantity} 只。抓牌时它算作最后声明的动物，计入 ${card.quantity} 只。`,
          en: `Wild card (${info.icon}) worth ${card.quantity}. On a call it counts as the claimed animal for ${card.quantity}.`
        };
      }
      const info = kindInfo(card.kind);
      const zh = {
        all_one: `变成1只(${info.icon})：生效时，牌堆里每张动物卡和万用卡都只算 1 只。同名卡只有第一张生效，牌堆里有奇数张禁止卡时失效。`,
        all_kind: `变成1种(${info.icon})：生效时，牌堆里所有动物卡和万用卡都当作最后声明的动物。同名卡只有第一张生效，牌堆里有奇数张禁止卡时失效。`,
        ban: `禁止卡(${info.icon})：牌堆里禁止卡是奇数张时，两种功能卡都失效。是偶数张时互相抵消。`
      }[card.kind] || `${info.zh}(${info.icon})。`;
      const en = {
        all_one: `All become 1 (${info.icon}): while it is active, every animal card and wild card counts as only 1. Only the first copy works, and an odd number of Ban cards switches it off.`,
        all_kind: `All become one kind (${info.icon}): while it is active, every animal card and wild card counts as the claimed animal. Only the first copy works, and an odd number of Ban cards switches it off.`,
        ban: `Ban card (${info.icon}): an odd number of Ban cards in the pile switches both function cards off. An even number cancels out.`
      }[card.kind] || `${info.en} (${info.icon}).`;
      return { zh, en };
    }

    function contribution(card, animalId) {
      if (!card) return 0;
      if (card.kind === "wild") return Number(card.quantity) || 0;
      if (card.kind === "animal" && card.animal === animalId) return Number(card.quantity) || 0;
      if (card.kind === "all_one") return 1;
      if (card.kind === "all_kind") return 1.5;
      return 0;
    }

    function allowedAnimals(limits, quantity) {
      const all = (view?.animals || []).map((entry) => entry.id);
      const last = view?.last_claim;
      if (!limits || limits.first || !last || quantity > last.quantity) return all;
      return limits.same_quantity_animals || [];
    }

    function limitsFor(mode) {
      if (!view) return null;
      return mode === "bluff" ? view.claim_limits.bluff : view.claim_limits.play;
    }

    function actionTypeFor(mode) {
      return mode === "bluff" ? "bluff" : mode === "drawn" ? "play_drawn" : "play";
    }

    function defaultClaim(limits, card) {
      const all = (view?.animals || []).map((entry) => entry.id);
      const last = view?.last_claim;
      const quantity = limits.min;
      const choices = allowedAnimals(limits, quantity);
      const preferred = card && card.kind === "animal" ? card.animal : (last ? last.animal : all[0]);
      return { quantity, animal: choices.includes(preferred) ? preferred : (choices[0] || all[0]) };
    }

    function visibleEstimate(animalId) {
      let known = 0;
      (view?.pile_known || []).forEach((entry) => { known += contribution(entry.card, animalId); });
      const unknown = (view?.pile || []).filter((entry) => !entry.card).length;
      return { known, unknown, expected: known + unknown * 1.6 };
    }

    function buildHint(lang) {
      const zh = lang === "zh";
      const caveat = zh
        ? "提示只使用你能看到的信息，不会替你行动。"
        : "Hints use only what you can see and never act for you.";
      if (!view) return { summary: "", items: [], caveat };
      const legal = view.legal_actions || [];
      const last = view.last_claim;
      const items = [];
      if (legal.includes("confirm")) {
        return {
          summary: zh ? "终局结果已经列出，现在只差确认。" : "The final results are on screen and only need your confirmation.",
          items: [{
            action: "confirm",
            title: zh ? "确认结果" : "Confirm results",
            reason: zh ? "所有玩家确认后才会出现 Play Again。" : "Play Again appears after every player has confirmed."
          }],
          caveat
        };
      }
      if (legal.includes("continue")) {
        return {
          summary: zh ? "翻牌结果已经公开，看完后进入下一轮。" : "The reveal is on the table. Move on once you have read it.",
          items: [{
            action: "continue",
            title: zh ? "Next Round" : "Next Round",
            reason: zh ? "所有人确认后才会开始下一轮，机器人会自动确认。" : "The next round starts after everyone confirms, and bots confirm automatically."
          }],
          caveat
        };
      }
      if (legal.includes("play_drawn")) {
        const claim = defaultClaim(view.claim_limits.play, view.drawn);
        const entry = animal(claim.animal);
        const adds = contribution(view.drawn, claim.animal);
        return {
          summary: zh ? "你抽到的牌必须立刻打出。" : "The card you drew has to be played right away.",
          items: [{
            action: "play_drawn",
            title: zh ? `打出抽到的牌，声明 ${claim.quantity} 只${entry?.zh || ""}` : `Play the drawn card and claim ${claim.quantity} ${entry?.en || ""}`,
            reason: zh
              ? `${cardExplain(view.drawn).zh} 这是最小的合法声明${adds > 0 ? `，这张牌还能真实增加 ${adds} 只` : ""}。`
              : `${cardExplain(view.drawn).en} This is the smallest legal claim${adds > 0 ? ` and the card really adds ${adds}` : ""}.`
          }],
          caveat
        };
      }
      if (!legal.length) {
        const actor = playerName(view.active_player);
        const claimText = last
          ? (zh ? `${playerName(last.player_id)} 声明了 ${last.quantity} 只${animal(last.animal)?.zh || ""}` : `${playerName(last.player_id)} claimed ${last.quantity} ${animalLabel(last.animal)}`)
          : (zh ? "还没有人声明" : "nobody has claimed yet");
        return {
          summary: zh ? `等待 ${actor} 行动，目前${claimText}。` : `Waiting for ${actor}. So far ${claimText}.`,
          items: [{
            action: "wait",
            title: zh ? "先观察" : "Watch the table",
            reason: zh
              ? "留意每张暗牌是谁打的、声明的数量涨得多快，这些能帮你判断下一句可不可信。"
              : "Notice who played each face-down card and how fast the number climbs. Both help you judge the next claim."
          }],
          caveat
        };
      }

      const limits = view.claim_limits.play;
      const estimate = last ? visibleEstimate(last.animal) : null;
      const suspicious = Boolean(last && estimate && last.quantity > estimate.expected + 1);
      const catchReason = () => (suspicious
        ? (zh
          ? `${playerName(last.player_id)} 声明 ${last.quantity} 只${animal(last.animal)?.zh || ""}，但你看得见的牌堆大约只有 ${Math.round(estimate.expected)} 只，说谎的可能性很高。抓对的话对方收下 ${view.pile_count} 张罚牌。`
          : `${playerName(last.player_id)} claimed ${last.quantity} ${animalLabel(last.animal)}, but your visible pile supports about ${Math.round(estimate.expected)}. A bluff is likely, and a correct call gives them ${view.pile_count} penalty cards.`)
        : (zh
          ? `只有在你认为 ${playerName(last.player_id)} 的声明不成立时才喊抓。抓错的话你要收下 ${view.pile_count} 张罚牌。`
          : `Call only if you believe ${playerName(last.player_id)} is wrong. A wrong call costs you ${view.pile_count} penalty cards.`));
      const catchItem = () => ({
        action: "catch",
        title: zh ? "喊抓" : "Call it",
        reason: catchReason()
      });

      let bestPlay = null;
      if (legal.includes("play")) {
        view.hand.forEach((card) => {
          const claim = defaultClaim(limits, card);
          const adds = contribution(card, claim.animal);
          const score = adds + (card.kind === "animal" && card.animal === claim.animal ? 1 : 0);
          if (!bestPlay || score > bestPlay.score) bestPlay = { card, claim, adds, score };
        });
      }
      const playItem = () => {
        const entry = animal(bestPlay.claim.animal);
        const addsText = bestPlay.adds > 0
          ? (zh ? `这张牌真实增加 ${bestPlay.adds} 只，声明更可信。` : `The card really adds ${bestPlay.adds}, so the claim is easier to defend.`)
          : (zh ? "这张牌不增加所声明的动物，属于冒险出牌。" : "The card adds nothing to the claimed animal, so this is a risky play.");
        return {
          action: "play",
          title: zh
            ? `打出 ${cardLabel(bestPlay.card)}，声明 ${bestPlay.claim.quantity} 只${entry?.zh || ""}`
            : `Play ${cardLabel(bestPlay.card)} and claim ${bestPlay.claim.quantity} ${entry?.en || ""}`,
          reason: addsText
        };
      };
      const drawItem = () => ({
        action: "draw",
        title: zh ? "抽一张牌再打出" : "Draw a card and play it",
        reason: zh
          ? "手里没有能支撑可信声明的牌时，抽一张找机会。抽到的牌必须立刻打出。"
          : "Draw when no hand card backs a believable claim. The drawn card must be played at once."
      });
      const bluffItem = () => ({
        action: "bluff",
        title: zh ? "不出牌只加码" : "Raise with no card",
        reason: zh
          ? "不出牌不会让牌堆变大，但声明更难成立，被抓时整堆都归你。"
          : "Adding no card keeps the pile small, but the claim is harder to back up and a call costs you the whole pile."
      });

      if (suspicious && legal.includes("catch")) items.push(catchItem());
      if (bestPlay) items.push(playItem());
      if (!bestPlay && legal.includes("draw")) items.push(drawItem());
      if (legal.includes("bluff")) items.push(bluffItem());
      if (!suspicious && legal.includes("catch")) items.push(catchItem());
      if (!items.length && legal.includes("draw")) items.push(drawItem());

      const summary = !last
        ? (zh ? "本轮还没有声明，先出一张牌并声明 1 只动物。" : "No claim yet. Open with one card and a claim of 1 animal.")
        : suspicious
          ? (zh ? "上一句声明看起来偏高，喊抓的收益更大。" : "The last claim looks inflated, so calling it is worth more than raising.")
          : (zh ? "上一句声明看起来站得住，轮到你把它抬高。" : "The last claim looks plausible, so your job is to raise it.");
      return { summary, items: items.slice(0, 4), caveat };
    }

    function hideTooltip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }

    function showTooltip(node) {
      if (explain.isActive?.()) return;
      const text = explanations[node.dataset.bizTip];
      if (!text) return;
      const tooltip = byId("Tooltip");
      tooltip.textContent = text[helpLang()];
      tooltip.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      tooltip.style.left = `${Math.max(10, Math.min(innerWidth - tooltip.offsetWidth - 10, rect.left))}px`;
      tooltip.style.top = `${Math.max(8, Math.min(innerHeight - tooltip.offsetHeight - 10, rect.bottom + 7))}px`;
      clearTimeout(tooltipTimer);
      tooltipTimer = setTimeout(hideTooltip, 3000);
    }

    function send(type, fields = {}) {
      if (!can(type)) return;
      inFlight = true;
      selection = null;
      hideTooltip();
      socket.emit("game:action", { action: { type, revision: view.revision, ...fields } });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { inFlight = false; render(); }, 5000);
    }

    function button(text, type, fields = {}, className = "") {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = text;
      node.disabled = !can(type);
      if (className) node.className = className;
      if (explanations[type]) describe(node, type, explanations[type]);
      node.addEventListener("click", () => send(type, fields));
      return node;
    }

    function renderPlayers() {
      const host = byId("Players");
      host.replaceChildren();
      view.players.forEach((entry, index) => {
        const node = document.createElement("article");
        const active = view.phase === "playing" && view.active_player === entry.player_id;
        node.className = `biz-player${active ? " is-active" : ""}${entry.is_you ? " is-you" : ""}`;
        const mark = marker(entry.player_id);
        const ratio = Math.min(1, entry.penalty_count / view.penalty_limit);
        const danger = entry.penalty_count >= view.penalty_limit * 0.7;
        const tag = entry.is_you ? "You" : entry.is_bot ? "Bot" : "";
        const meta = [
          `✋ ${entry.hand_count}`,
          `⚠ ${entry.penalty_count}/${view.penalty_limit}`,
          entry.is_start ? "★ start" : "",
          entry.ready ? "✓" : ""
        ].filter(Boolean).join(" · ");
        node.innerHTML = `<span class="biz-marker" style="color:${mark.color}" aria-hidden="true">${mark.shape}</span>`
          + `<strong class="biz-player-name" title="${esc(entry.name)}">${esc(entry.name)}</strong>`
          + `<span class="biz-tag">${esc(tag)}</span>`
          + `<span class="biz-player-meta">${esc(meta)}</span>`
          + `<span class="biz-penalty-bar${danger ? " is-danger" : ""}"><i style="width:${Math.round(ratio * 100)}%"></i></span>`;
        describe(node, `player_${index}`, {
          zh: `${entry.name}${entry.is_bot ? "（机器人）" : ""}：手牌 ${entry.hand_count} 张，罚牌 ${entry.penalty_count}/${view.penalty_limit} 张。`
            + `${entry.is_start ? "本轮由这位玩家起始。" : ""}${entry.ready ? "已确认继续。" : ""}`,
          en: `${entry.name}${entry.is_bot ? " (bot)" : ""}: ${entry.hand_count} cards in hand, ${entry.penalty_count}/${view.penalty_limit} penalty cards.`
            + `${entry.is_start ? " This player starts the round." : ""}${entry.ready ? " Confirmed." : ""}`
        }, true);
        host.appendChild(node);
      });
    }

    function renderPile() {
      const host = byId("Pile");
      host.replaceChildren();
      byId("PileCount").textContent = `${view.pile_count} card${view.pile_count === 1 ? "" : "s"}`;
      if (!view.pile.length) {
        const empty = document.createElement("p");
        empty.className = "biz-empty";
        empty.textContent = "No sightings yet. The starting player opens the round.";
        host.appendChild(empty);
      }
      view.pile.forEach((entry, index) => {
        const node = document.createElement("div");
        const mine = entry.player_id === view.you && entry.card;
        const mark = marker(entry.player_id);
        node.className = `biz-card ${mine ? "is-face" : "is-back"}`;
        node.style.setProperty("--biz-owner", mark.color);
        const owner = playerName(entry.player_id);
        const source = entry.source === "deck" ? "deck" : "hand";
        if (mine) {
          node.innerHTML = cardFaceHtml(entry.card) + '<span class="biz-card-owner">yours</span>';
          const face = cardExplain(entry.card);
          describe(node, `pile_${index}`, {
            zh: `第 ${index + 1} 张：你${source === "deck" ? "从牌库抽到后打出" : "从手牌打出"}的牌。${face.zh}`,
            en: `Card ${index + 1}: you played this from the ${source}. ${face.en}`
          }, true);
        } else {
          node.innerHTML = `<span class="biz-card-icon" aria-hidden="true">${mark.shape}</span>`
            + `<span class="biz-card-name" title="${esc(owner)}">${esc(owner)}</span>`;
          describe(node, `pile_${index}`, {
            zh: `第 ${index + 1} 张：${owner} ${source === "deck" ? "从牌库抽到后打出" : "从手牌打出"}的暗牌，你看不到牌面。`,
            en: `Card ${index + 1}: a face-down card played by ${owner} from the ${source}. You cannot see its face.`
          }, true);
        }
        host.appendChild(node);
      });

      const trail = byId("Trail");
      trail.replaceChildren();
      (view.claims || []).forEach((claim) => {
        const chip = document.createElement("span");
        chip.className = "biz-chip";
        const mark = marker(claim.player_id);
        chip.innerHTML = `<span style="color:${mark.color}" aria-hidden="true">${mark.shape}</span> `
          + `${esc(playerName(claim.player_id))}: ${claim.quantity} ${esc(animalIcon(claim.animal))}`
          + (claim.source === "none" ? " <em>bluff</em>" : "");
        trail.appendChild(chip);
      });
    }

    function renderClaim() {
      const host = byId("Claim");
      host.replaceChildren();
      const last = view.last_claim;
      const main = document.createElement("div");
      main.className = "biz-claim-main";
      if (last) {
        main.innerHTML = `Current claim: <strong>${last.quantity} ${esc(animalIcon(last.animal))} ${esc(animalLabel(last.animal))}</strong> by ${esc(playerName(last.player_id))}`;
      } else {
        main.textContent = `No claim yet · ${playerName(view.active_player)} opens with exactly 1 animal`;
      }
      host.appendChild(main);
      if (view.phase !== "playing") return;

      const actions = document.createElement("div");
      actions.className = "biz-claim-actions";
      actions.appendChild(button("Call it!", "catch", {}, "biz-danger"));

      const bluffBtn = document.createElement("button");
      bluffBtn.type = "button";
      bluffBtn.textContent = "Raise with no card";
      bluffBtn.disabled = !can("bluff") || selection?.mode === "bluff";
      describe(bluffBtn, "bluff", explanations.bluff);
      bluffBtn.addEventListener("click", () => {
        selection = { mode: "bluff", ...defaultClaim(view.claim_limits.bluff, null) };
        renderHand();
        renderComposer();
        renderClaim();
      });
      actions.appendChild(bluffBtn);

      actions.appendChild(button("Draw a card", "draw"));
      host.appendChild(actions);
    }

    function renderHand() {
      const host = byId("Hand");
      host.replaceChildren();
      const you = isPlayer();
      byId("HandCount").textContent = you ? `${view.hand.length} card${view.hand.length === 1 ? "" : "s"} · private` : "Spectating";
      if (!you) {
        host.textContent = "Other players' hands are private.";
        return;
      }
      if (view.drawn && view.drawn_player === view.you) {
        const node = document.createElement("div");
        node.className = "biz-card is-face is-drawn";
        node.innerHTML = cardFaceHtml(view.drawn) + '<span class="biz-card-owner">drawn</span>';
        const face = cardExplain(view.drawn);
        describe(node, "drawn", {
          zh: `${explanations.drawn.zh} ${face.zh}`,
          en: `${explanations.drawn.en} ${face.en}`
        }, true);
        host.appendChild(node);
      }
      view.hand.forEach((card, index) => {
        const node = document.createElement("button");
        node.type = "button";
        node.className = "biz-card is-face biz-hand-card";
        node.disabled = !can("play");
        node.setAttribute("aria-pressed", String(selection?.mode === "play" && selection.cardId === card.id));
        node.setAttribute("aria-label", cardLabel(card));
        node.innerHTML = cardFaceHtml(card);
        describe(node, `hand_${index}`, cardExplain(card), !can("play"));
        node.addEventListener("click", () => {
          if (selection?.mode === "play" && selection.cardId === card.id) selection = null;
          else selection = { mode: "play", cardId: card.id, ...defaultClaim(view.claim_limits.play, card) };
          renderHand();
          renderComposer();
          renderClaim();
        });
        host.appendChild(node);
      });
      if (!view.hand.length && !view.drawn) host.textContent = "No cards in hand";
    }

    function renderComposer() {
      const host = byId("Composer");
      if (selection && !inFlight && !view?.legal_actions?.includes(actionTypeFor(selection.mode))) selection = null;
      const active = Boolean(selection) && !inFlight;
      host.classList.toggle("hidden", !active);
      if (!active) return;
      const limits = limitsFor(selection.mode);
      if (!limits || !limits.can_raise) {
        selection = null;
        host.classList.add("hidden");
        return;
      }
      const card = selection.mode === "play"
        ? view.hand.find((entry) => entry.id === selection.cardId)
        : selection.mode === "drawn" ? view.drawn : null;
      const allowed = allowedAnimals(limits, selection.quantity);
      host.replaceChildren();

      const head = document.createElement("div");
      head.className = "biz-composer-head";
      if (selection.mode === "bluff") {
        head.innerHTML = "<strong>Raise with no card</strong><span>Nothing enters the pile</span>";
      } else {
        head.innerHTML = `<strong>${selection.mode === "drawn" ? "Play the drawn card" : "Play from hand"}</strong>`
          + `<span>${esc(cardLabel(card))} · only you see it</span>`;
      }
      host.appendChild(head);

      const row = document.createElement("div");
      row.className = "biz-composer-row";
      const stepper = document.createElement("div");
      stepper.className = "biz-stepper";
      const minus = document.createElement("button");
      minus.type = "button";
      minus.textContent = "−";
      minus.dataset.bizStep = "-1";
      minus.disabled = selection.quantity <= limits.min;
      minus.setAttribute("aria-label", "Decrease quantity");
      const out = document.createElement("output");
      out.textContent = String(selection.quantity);
      const plus = document.createElement("button");
      plus.type = "button";
      plus.textContent = "+";
      plus.dataset.bizStep = "1";
      plus.disabled = selection.quantity >= limits.max;
      plus.setAttribute("aria-label", "Increase quantity");
      const range = document.createElement("span");
      range.className = "biz-range";
      range.textContent = `min ${limits.min} · max ${limits.max}`;
      stepper.append(minus, out, plus, range);
      describe(stepper, "quantity", explanations.quantity);
      row.appendChild(stepper);

      const animals = document.createElement("div");
      animals.className = "biz-animals";
      view.animals.forEach((entry) => {
        const node = document.createElement("button");
        node.type = "button";
        node.dataset.bizAnimal = entry.id;
        node.disabled = !allowed.includes(entry.id);
        node.setAttribute("aria-pressed", String(selection.animal === entry.id));
        node.innerHTML = `<span aria-hidden="true">${esc(entry.icon)}</span><span>${esc(entry.en)}</span>`;
        describe(node, `animal_${entry.id}`, {
          zh: `声明${entry.zh}(${entry.icon})。${node.disabled ? "保持上一句的数量时，只能选比上一句更大的动物。" : "抓牌时只数这种动物。"}`,
          en: `Claim ${entry.en} (${entry.icon}). ${node.disabled ? "Keeping the previous quantity only allows a bigger animal." : "Only this animal is counted on a call."}`
        });
        animals.appendChild(node);
      });
      row.appendChild(animals);
      host.appendChild(row);

      const foot = document.createElement("div");
      foot.className = "biz-composer-foot";
      const preview = document.createElement("span");
      preview.className = "biz-preview";
      preview.innerHTML = `Your claim: <strong>${selection.quantity} ${esc(animalIcon(selection.animal))} ${esc(animalLabel(selection.animal))}</strong>`;
      foot.appendChild(preview);
      const confirm = document.createElement("button");
      confirm.type = "button";
      confirm.className = "biz-primary";
      confirm.dataset.bizSubmit = "1";
      confirm.textContent = selection.mode === "bluff" ? "Raise claim" : "Play face down";
      describe(confirm, selection.mode === "bluff" ? "bluff" : "play", explanations[selection.mode === "bluff" ? "bluff" : "play"]);
      foot.appendChild(confirm);
      if (selection.mode !== "drawn") {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.dataset.bizCancel = "1";
        cancel.textContent = "Cancel";
        describe(cancel, "cancel", explanations.cancel);
        foot.appendChild(cancel);
      }
      host.appendChild(foot);
    }

    function renderResult() {
      const host = byId("Result");
      const result = view.last_result;
      const show = Boolean(result) && ["review", "final_review", "game_over"].includes(view.phase);
      host.classList.toggle("hidden", !show);
      if (!show) return;
      host.replaceChildren();
      const claimed = animal(result.claim.animal);
      const head = document.createElement("div");
      head.className = "biz-result-head";
      head.innerHTML = `<strong>${esc(playerName(result.catcher))}</strong> called <strong>${esc(playerName(result.bluffer))}</strong>: `
        + `${result.claim.quantity} ${esc(claimed?.icon || "")} ${esc(claimed?.en || result.claim.animal)} · counted <strong>${result.count}</strong> → `
        + `<span class="biz-verdict ${result.bluff_broken ? "is-broken" : "is-held"}">${result.bluff_broken ? "Bluff broken" : "Claim held"}</span>`;
      describe(head, "result_head", {
        zh: `${playerName(result.catcher)} 喊抓，质疑 ${playerName(result.bluffer)} 声明的 ${result.claim.quantity} 只${claimed?.zh || ""}。牌堆实际数出 ${result.count} 只，`
          + `${result.bluff_broken ? "数量不足，吹牛者说谎" : "数量足够，抓牌的人抓错"}，${playerName(result.loser)} 收下 ${result.taken} 张罚牌。`,
        en: `${playerName(result.catcher)} called ${playerName(result.bluffer)} on a claim of ${result.claim.quantity} ${claimed?.en || ""}. The pile counted ${result.count}, so `
          + `${result.bluff_broken ? "the claim was short and the bluff is broken" : "the claim held and the call was wrong"}. ${playerName(result.loser)} ${takeVerb(result.loser)} ${result.taken} penalty card${result.taken === 1 ? "" : "s"}.`
      }, true);
      host.appendChild(head);

      const cards = document.createElement("div");
      cards.className = "biz-reveal";
      result.cards.forEach((entry, index) => {
        const wrap = document.createElement("div");
        wrap.className = "biz-reveal-item";
        const note = NOTE_TEXT[entry.note] || { short: "", zh: "", en: "" };
        wrap.innerHTML = `<div class="biz-card is-face">${cardFaceHtml(entry.card)}</div>`
          + `<span class="biz-reveal-count">${entry.counted > 0 ? "+" + entry.counted : "0"}</span>`
          + `<span class="biz-reveal-note">${esc(note.short)}</span>`;
        const face = cardExplain(entry.card);
        describe(wrap, `reveal_${index}`, {
          zh: `${playerName(entry.player_id)} 打出的牌。${face.zh} 本次计入 ${entry.counted}，因为${note.zh}。`,
          en: `Played by ${playerName(entry.player_id)}. ${face.en} It counted ${entry.counted} here because ${note.en}.`
        }, true);
        cards.appendChild(wrap);
      });
      host.appendChild(cards);

      const foot = document.createElement("div");
      foot.className = "biz-result-foot";
      const who = document.createElement("span");
      who.innerHTML = `<strong>${esc(playerName(result.loser))}</strong> ${takeVerb(result.loser)} ${result.taken} penalty card${result.taken === 1 ? "" : "s"}.`;
      foot.appendChild(who);
      const actions = document.createElement("div");
      actions.className = "biz-decisions";
      if (view.legal_actions.includes("continue")) actions.appendChild(button("Next Round", "continue", {}, "biz-primary"));
      if (view.phase === "review") actions.appendChild(readyProgress());
      foot.appendChild(actions);
      host.appendChild(foot);
    }

    function readyProgress() {
      const progress = document.createElement("span");
      progress.className = "biz-muted";
      progress.textContent = `${view.ready.length} / ${view.players.length} confirmed`;
      describe(progress, "ready", explanations.ready, true);
      return progress;
    }

    function renderFinal() {
      const host = byId("Final");
      const show = ["final_review", "game_over"].includes(view.phase);
      host.classList.toggle("hidden", !show);
      if (!show) return;
      host.replaceChildren();
      const title = document.createElement("h3");
      title.textContent = "Final results";
      const reason = document.createElement("p");
      reason.textContent = view.end_reason === "penalty_limit"
        ? "Someone reached the penalty limit."
        : "The deck can no longer refill every hand.";
      host.append(title, reason);
      const rows = view.players.slice().sort((left, right) => left.penalty_count - right.penalty_count);
      rows.forEach((entry, index) => {
        const row = document.createElement("div");
        const won = view.winners.includes(entry.player_id);
        const heaviest = view.most_honest.includes(entry.player_id) && !won;
        row.className = `biz-final-row${won ? " is-winner" : ""}`;
        const mark = marker(entry.player_id);
        row.innerHTML = `<span class="biz-marker" style="color:${mark.color}" aria-hidden="true">${mark.shape}</span>`
          + `<span class="biz-final-name" title="${esc(entry.name)}">${esc(entry.name)}</span>`
          + `<span class="biz-final-count">⚠ ${entry.penalty_count}</span>`
          + `<span class="biz-final-tag">${won ? "Winner" : heaviest ? "Most penalties" : ""}</span>`;
        describe(row, `final_${index}`, {
          zh: `${entry.name}：罚牌 ${entry.penalty_count} 张${won ? "，获胜" : ""}。罚牌最少的玩家获胜。`,
          en: `${entry.name}: ${entry.penalty_count} penalty cards${won ? ", winner" : ""}. The fewest penalty cards wins.`
        }, true);
        host.appendChild(row);
      });
      const winners = document.createElement("p");
      winners.textContent = `Winner${view.winners.length === 1 ? "" : "s"}: ${view.winners.map(playerName).join(", ")}`;
      host.appendChild(winners);

      const actions = document.createElement("div");
      actions.className = "biz-decisions";
      if (view.legal_actions.includes("confirm")) actions.appendChild(button("Confirm results", "confirm", {}, "biz-primary"));
      if (view.phase === "final_review") actions.appendChild(readyProgress());
      if (view.game_over && isPlayer()) {
        const again = document.createElement("button");
        again.type = "button";
        again.className = "biz-primary";
        again.textContent = "Play Again";
        again.disabled = inFlight;
        describe(again, "play_again", explanations.play_again);
        again.addEventListener("click", () => {
          if (inFlight || !view?.game_over) return;
          inFlight = true;
          socket.emit("room:start", { room_id: activeRoom, config: { mode: view.mode, penalty_limit: view.penalty_limit } });
          renderFinal();
          clearTimeout(requestTimer);
          requestTimer = setTimeout(() => { inFlight = false; renderFinal(); }, 5000);
        });
        actions.appendChild(again);
      }
      host.appendChild(actions);
    }

    function renderLog() {
      const host = byId("Log");
      host.replaceChildren();
      (view.log || []).slice().reverse().forEach((entry) => {
        const node = document.createElement("li");
        node.textContent = `Round ${entry.round}: ${playerName(entry.bluffer)} claimed ${entry.claim.quantity} ${animalLabel(entry.claim.animal)}`
          + ` · ${playerName(entry.catcher)} called · counted ${entry.count} · ${playerName(entry.loser)} took ${entry.taken}`;
        host.appendChild(node);
      });
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      byId("Round").textContent = `Round ${view.round}`;
      byId("Deck").textContent = `Deck ${view.deck_count}`;
      const limit = byId("Limit");
      limit.textContent = `Penalty limit ${view.penalty_limit} · ${view.mode === "full" ? "Full deck" : "Basic deck"}`;
      limit.dataset.bizTip = "limit";
      limit.title = explanations.limit.en;
      let status;
      if (view.game_over) status = "Game over · final results below";
      else if (view.phase === "final_review") status = "Final results · everyone must confirm";
      else if (view.phase === "review") status = "Reveal · waiting for everyone";
      else if (view.legal_actions.length) status = "Your decision";
      else status = `Waiting for ${playerName(view.active_player)}`;
      byId("Status").textContent = status;
      renderPlayers();
      renderPile();
      renderClaim();
      renderHand();
      renderComposer();
      renderResult();
      renderFinal();
      renderLog();
      hintWidget.refresh();
      explain.refresh?.();
    }

    function renderState(data) {
      if (data?.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState?.room_id && currentRoomState.room_id !== data.room_id) return;
      const changed = activeRoom !== data.room_id || view?.you !== data.view.you || view?.revision !== data.view.revision;
      if (activeRoom !== data.room_id || (view && view.you !== data.view.you)) hintWidget.close();
      activeRoom = data.room_id;
      view = data.view;
      inFlight = false;
      clearTimeout(requestTimer);
      hideTooltip();
      if (changed) selection = null;
      if (view.legal_actions.includes("play_drawn") && selection?.mode !== "drawn") {
        selection = { mode: "drawn", ...defaultClaim(view.claim_limits.play, view.drawn) };
      }
      render();
    }

    function reset() {
      hintWidget.close();
      if (view || activeRoom) document.querySelectorAll("dialog.obg-explain-dialog[open]").forEach((dialog) => dialog.close());
      view = null;
      activeRoom = null;
      inFlight = false;
      selection = null;
      clearTimeout(requestTimer);
      hideTooltip();
      help.close();
      explain.exit();
      byId("Table").classList.add("hidden");
      byId("Lobby").classList.remove("hidden");
      ["Players", "Pile", "Trail", "Claim", "Composer", "Hand", "Result", "Final", "Log"].forEach((suffix) => byId(suffix).replaceChildren());
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || (activeRoom && activeRoom !== room.room_id)) reset();
    }

    function cancelSelection() {
      if (!selection || selection.mode === "drawn") return false;
      selection = null;
      renderHand();
      renderComposer();
      renderClaim();
      return true;
    }

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => { hintWidget.close(); explain.exit(); hideTooltip(); help.open(); });
    byId("ExplainBtn").addEventListener("click", () => { hintWidget.close(); hideTooltip(); explain.toggle(); });

    byId("Composer").addEventListener("click", (event) => {
      const target = event.target.closest("button");
      if (!target || !selection || target.disabled) return;
      if (target.dataset.bizStep) {
        const limits = limitsFor(selection.mode);
        const next = selection.quantity + Number(target.dataset.bizStep);
        if (next < limits.min || next > limits.max) return;
        selection.quantity = next;
        const allowed = allowedAnimals(limits, next);
        if (!allowed.includes(selection.animal)) selection.animal = allowed[0] || selection.animal;
        renderComposer();
      } else if (target.dataset.bizAnimal) {
        selection.animal = target.dataset.bizAnimal;
        renderComposer();
      } else if (target.dataset.bizSubmit) {
        const type = actionTypeFor(selection.mode);
        const fields = { quantity: selection.quantity, animal: selection.animal };
        if (selection.mode === "play") fields.card = selection.cardId;
        send(type, fields);
      } else if (target.dataset.bizCancel) {
        cancelSelection();
      }
    });

    panel.addEventListener("pointerdown", (event) => {
      gesture = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, touch: event.pointerType === "touch" };
      suppressClick = false;
    });
    document.addEventListener("pointermove", (event) => {
      if (gesture?.id === event.pointerId && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 9) gesture.moved = true;
    }, true);
    document.addEventListener("pointerup", (event) => {
      if (gesture?.id !== event.pointerId) return;
      suppressClick = gesture.moved;
      if (gesture.touch && !gesture.moved) {
        const node = event.target.closest("[data-biz-tip]");
        if (node && panel.contains(node)) showTooltip(node);
      }
      gesture = null;
    }, true);
    document.addEventListener("pointercancel", () => { suppressClick = Boolean(gesture?.moved); gesture = null; }, true);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("dialog")) return;
      if (suppressClick) {
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!event.target.closest("button, details, [data-biz-tip], .biz-composer")) {
        hideTooltip();
        cancelSelection();
      }
    }, true);
    panel.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = event.target.closest("[data-biz-tip]");
      if (node) showTooltip(node);
    });
    panel.addEventListener("focusin", (event) => {
      const node = event.target.closest("[data-biz-tip]");
      if (node) showTooltip(node);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || hintWidget.isOpen()) return;
      hideTooltip();
      if (cancelSelection() && view) render();
    });
    window.addEventListener("scroll", hideTooltip, true);

    socket.on("room:state", syncRoom);
    socket.on("system:error", () => {
      if (!inFlight) return;
      inFlight = false;
      clearTimeout(requestTimer);
      render();
    });

    window.renderBluffInZooGameState = renderState;
    window.showBluffInZooHeaderActions = (show) => {
      byId("HeaderActions").style.display = show ? "flex" : "none";
      if (!show) reset();
      if (typeof syncRoomControlsExplainButton === "function") syncRoomControlsExplainButton();
    };
    window.getBluffInZooConfig = () => {
      const mode = document.getElementById("bluffInZooMode");
      const limit = document.getElementById("bluffInZooPenalty");
      const seedInput = document.getElementById("bluffInZooSeed");
      const config = {
        mode: mode && mode.value === "basic" ? "basic" : "full",
        penalty_limit: limit ? Number(limit.value) || 30 : 30
      };
      const inLobby = typeof currentRoomState === "undefined" || !currentRoomState || currentRoomState.status === "lobby";
      const seed = seedInput ? parseInt(seedInput.value, 10) : NaN;
      // A seed fixes the shuffle, so it is only honoured for the first deal.
      if (inLobby && Number.isFinite(seed)) config.seed = seed;
      return config;
    };
    window.updateBluffInZooConfigUI = () => {
      const box = document.getElementById("bluffInZooConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      if (visible) {
        const config = currentRoomState.game_config || {};
        const mode = document.getElementById("bluffInZooMode");
        const limit = document.getElementById("bluffInZooPenalty");
        if (mode && (config.mode === "basic" || config.mode === "full")) mode.value = config.mode;
        if (limit && [20, 30, 40].includes(Number(config.penalty_limit))) limit.value = String(config.penalty_limit);
      }
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };

    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
        && lastGameStatePayload?.room_id === currentRoomState?.room_id && currentRoomState?.status !== "lobby") renderState(lastGameStatePayload);
    window.updateBluffInZooConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
