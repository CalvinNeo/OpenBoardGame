(function () {
  "use strict";
  const GAME_ID = "turn_the_tide";
  const PREFIX = "turnTheTide";
  const CLASS = "ttt";
  const ATTR = "data-ttt-explain";
  const SEAT_COLORS = ["#e0524c", "#2f7fd1", "#2f9e62", "#d99a1c", "#8b55c9"];
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));

  const HELP = {
    gameId: GAME_ID,
    compact: true,
    title: { zh: "洪水警报", en: "Turn the Tide" },
    basic: {
      win: {
        zh: "每轮结束时每个还正面朝上的救生圈得 1 分，全部轮次结束后总分最高的人获胜。",
        en: "Every life preserver still face up scores 1 point when a round ends, and the highest total after all rounds wins.",
      },
      turn: {
        zh: "每个小回合所有人同时暗出一张天气牌，数字最大的人拿走较小的水位牌，第二大的人拿走较大的水位牌。",
        en: "Each hand everyone secretly plays one weather card, the highest number takes the lower tide card and the second highest takes the higher one.",
      },
      key: {
        zh: "新水位牌只盖住旧牌，面前水位最高的人要翻掉一个救生圈，所以要省着出大牌。",
        en: "A new tide card only covers the old one and whoever shows the highest tide level loses a life preserver, so save your high cards.",
      },
    },
    sections: [
      {
        id: "flow",
        label: { zh: "流程", en: "Flow" },
        html: {
          zh: "<p>牌桌各位置见下图，图上的编号对应下面的说明。</p><figure class='ttt-help-figure ttt-help-desktop'><img src='/static/assets/turn_the_tide/help_desktop.png?v=1' alt='电脑端牌桌各位置的编号图'></figure><figure class='ttt-help-figure ttt-help-mobile'><img src='/static/assets/turn_the_tide/help_mobile.png?v=1' alt='手机端牌桌各位置的编号图'></figure><ol class='ttt-help-legend'><li>回合与小回合计数，右边是当前状态。</li><li>Hint、Help（问号）和 Explain（放大镜）。Explain 停在 Room Control 条里。</li><li>本小回合翻开的两张水位牌，较小的一张归数字最大的玩家。</li><li>玩家行，从左到右是名字、救生圈、当前水位、上一小回合打出的牌、本小回合放下的牌、总分。</li><li>你的手牌，牌左上角是数字，右上角是救生圈图案。</li><li>点一张手牌后出现的 Play 与 Cancel 蒙版，点 Play 才真正出牌，见下图。</li><li>轮末与终局的结算面板，所有玩家确认后才会继续，见下图。</li></ol><p>60 张天气牌洗匀后每人发 12 张，剩下的牌这一局不再使用。每张天气牌顶部中央印着救生圈图案，25 到 36 号是整圈，13 到 24 号和 37 到 48 号是半圈，1 到 12 号和 49 到 60 号没有图案。把手里 12 张牌的图案相加，两个半圈算一个，剩下半个舍去，就是这一手牌的初始救生圈数。</p><p>游戏共进行与玩家人数相同的轮数，每轮 12 个小回合。每个小回合先翻开两张水位牌（③），所有人暗出一张天气牌：点 ⑤ 里的一张牌，再点 ⑥ 蒙版上的 Play。全部人放好后同时亮牌，数字最大的人拿走较小的水位牌，第二大的人拿走较大的水位牌，其他人不拿牌。拿到的水位牌盖在面前旧牌的上面，只有最上面那张算当前水位，显示在 ④ 的水位那一列。</p><figure class='ttt-help-figure ttt-help-desktop'><img src='/static/assets/turn_the_tide/help_confirm_desktop.png?v=1' alt='电脑端出牌确认蒙版'></figure><figure class='ttt-help-figure ttt-help-mobile'><img src='/static/assets/turn_the_tide/help_confirm_mobile.png?v=1' alt='手机端出牌确认蒙版'></figure><p>一轮结束后 ⑦ 会出现结算面板，所有玩家确认后把这一手 12 张天气牌连同救生圈一起传给左手边的玩家，水位牌重新洗匀再开始下一轮，所以每个人都会用到每一手牌。</p><figure class='ttt-help-figure ttt-help-desktop'><img src='/static/assets/turn_the_tide/help_review_desktop.png?v=1' alt='电脑端结算面板'></figure><figure class='ttt-help-figure ttt-help-mobile'><img src='/static/assets/turn_the_tide/help_review_mobile.png?v=1' alt='手机端结算面板'></figure>",
          en: "<p>The numbered map below shows where everything is on the table, and the list explains each number.</p><figure class='ttt-help-figure ttt-help-desktop'><img src='/static/assets/turn_the_tide/help_desktop.png?v=1' alt='Numbered map of the table on a desktop screen'></figure><figure class='ttt-help-figure ttt-help-mobile'><img src='/static/assets/turn_the_tide/help_mobile.png?v=1' alt='Numbered map of the table on a phone'></figure><ol class='ttt-help-legend'><li>Round and hand counter, with the current status on the right.</li><li>Hint, Help (question mark) and Explain (magnifier). Explain sits in the Room Control bar.</li><li>The two tide cards revealed this hand. The lower one goes to the highest weather card.</li><li>Player rows, from left to right: name, rings, tide level, the card played in the previous hand, the card placed this hand and the total score.</li><li>Your hand. Each card shows its number top-left and its life preserver symbol top-right.</li><li>The Play and Cancel overlay that appears on the card you tap. The card is only played when you tap Play, see below.</li><li>The scoring panel at the end of a round and at the end of the game. The game continues only after every player confirms, see below.</li></ol><p>Shuffle the 60 weather cards and deal 12 to each player, the rest stays in the box for the whole game. Every weather card shows a life preserver symbol at the top centre, cards 25 to 36 show a whole ring, cards 13 to 24 and 37 to 48 show half a ring, and cards 1 to 12 and 49 to 60 show none. Add up the symbols on your 12 cards, two halves make one and a remaining half is dropped, and that is the number of life preservers for this hand.</p><p>The game lasts as many rounds as there are players and each round has 12 hands. Every hand reveals two tide cards (3), and everyone secretly plays one weather card by tapping a card in 5 and then Play on the overlay 6. All cards are turned face up together. The highest number takes the lower tide card, the second highest takes the higher one and everybody else takes nothing. A new tide card is placed on top of the old one, so only the top card is your current tide level, shown in the tide column of 4.</p><figure class='ttt-help-figure ttt-help-desktop'><img src='/static/assets/turn_the_tide/help_confirm_desktop.png?v=1' alt='Play and Cancel overlay on a desktop screen'></figure><figure class='ttt-help-figure ttt-help-mobile'><img src='/static/assets/turn_the_tide/help_confirm_mobile.png?v=1' alt='Play and Cancel overlay on a phone'></figure><p>After a round the scoring panel 7 appears. Once every player confirms, you pass your 12 weather cards and their life preservers to the player on your left, the tide cards are reshuffled and the next round begins, so everyone ends up playing every hand.</p><figure class='ttt-help-figure ttt-help-desktop'><img src='/static/assets/turn_the_tide/help_review_desktop.png?v=1' alt='Scoring panel on a desktop screen'></figure><figure class='ttt-help-figure ttt-help-mobile'><img src='/static/assets/turn_the_tide/help_review_mobile.png?v=1' alt='Scoring panel on a phone'></figure>",
        },
      },
      {
        id: "tide",
        label: { zh: "水位与救生圈", en: "Tide and rings" },
        html: {
          zh: "<p>每个小回合分完水位牌后，比较 ④ 里所有仍在场玩家面前最上面的水位牌，数值最高的人翻掉一个救生圈，并列最高的人都要翻。翻掉最后一个救生圈的人还能留在场上，再输一次才被淘汰。淘汰的人把天气牌和水位牌全部翻面，本轮不再出牌，也不再参与水位比较。</p><p>一轮在所有人打完 12 张牌时结束，场上只剩两名玩家时也立即结束。水位牌堆共 24 张，1 到 12 各两张，正好够 12 个小回合使用。</p>",
          en: "<p>After the tide cards are handed out, compare the top tide card of every player still in the round (4). Whoever shows the highest level turns one life preserver face down, and everyone tied for the highest does the same. Turning over your last preserver does not remove you, you are only eliminated when you must turn another one and have none left. An eliminated player turns all cards face down and takes no further part in the round.</p><p>A round ends when all 12 cards have been played, or at once when only two players remain. The tide deck holds 24 cards, two each of 1 to 12, exactly enough for 12 hands.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<p>每轮结束时（⑦），每个还正面朝上的救生圈得 1 分。没有救生圈但没有被淘汰的人得 0 分，被淘汰的人得 -1 分。面前水位最低的玩家额外得 1 分，并列最低的人各得 1 分，面前没有水位牌的玩家视为水位最低，被淘汰的人不参与这个奖励。</p><p>最后一轮结束后把所有轮次的分数相加，总分最高的人获胜，并列的人一起获胜。</p>",
          en: "<p>When a round ends (7) you score 1 point for every life preserver still face up. A player with no preservers who was not eliminated scores 0, and an eliminated player scores -1. The player with the lowest tide level showing gains 1 extra point, ties each gain it, a player with no tide card counts as the lowest, and eliminated players are left out of this bonus.</p><p>After the last round add every round together, the highest total wins and tied players share the win.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>中等大小的牌最难受，它们既赢不到低水位，又容易变成第二高而拿到高水位。救生圈多的那手牌，数字大多集中在 13 到 48 号之间。</p><p>如果你面前的水位（④）已经是全场最高，下一个小回合必须抢到更低的水位牌才能脱身，这时才值得打出最大的牌。手里最小的牌适合在安全的时候先打掉。</p><p>每轮结束后手牌会传给左手边的玩家，尽量记住你刚用过的那手牌，下一轮它会回到你手里。</p>",
          en: "<p>Middle numbers are the awkward ones because they rarely win the low tide card and easily finish second and take the high one. A hand with many preservers usually holds most of its cards between 13 and 48.</p><p>If your tide level (4) is already the highest at the table, you must win a lower tide card next hand to get out of danger, and that is when your highest card is worth spending. Your smallest cards are best played while you are safe.</p><p>Hands pass to the left after every round, so remember the hand you just played because it comes back to you in the next round.</p>",
        },
      },
    ],
  };

  const explanations = {
    board: {
      zh: "牌桌。上方是本小回合翻开的两张水位牌，中间是所有玩家，下方是你自己的天气牌。",
      en: "The table. The top shows the two tide cards revealed for this hand, the middle lists every player and the bottom is your own weather hand.",
    },
    hint: {
      zh: "提示。告诉你现在可以做什么、当前局势下该优先做什么，以及这么做的理由。",
      en: "Hint. Shows what you can do now, what to prioritise in the current situation and why.",
    },
    tide: {
      zh: "本小回合翻开的两张水位牌。打出最大天气牌的人拿走较小的一张，第二大的人拿走较大的一张。",
      en: "The two tide cards revealed for this hand. The highest weather card takes the lower one and the second highest takes the higher one.",
    },
    tide_low: {
      zh: "较小的水位牌，归本小回合打出最大天气牌的玩家。",
      en: "The lower tide card. It goes to the player who played the highest weather card this hand.",
    },
    tide_high: {
      zh: "较大的水位牌，归本小回合打出第二大天气牌的玩家。",
      en: "The higher tide card. It goes to the player who played the second highest weather card this hand.",
    },
    players: {
      zh: "所有玩家。每行依次是名字、救生圈、当前水位、上一小回合打出的天气牌、本小回合放下的牌和总分。",
      en: "All players. Each row shows the name, life preservers, current tide level, the weather card played in the previous hand, the card placed this hand and the total score.",
    },
    rings: {
      zh: "救生圈。实心的是还正面朝上的，灰色的是已经翻掉的。翻掉最后一个之后还能再输一次才被淘汰。",
      en: "Life preservers. Solid ones are still face up and grey ones are turned over. After losing the last one you survive one more loss before elimination.",
    },
    level: {
      zh: "当前水位。只看这位玩家面前最上面的那张水位牌，数值最高的人要翻掉一个救生圈。",
      en: "Current tide level. Only the top tide card counts, and whoever shows the highest level loses a life preserver.",
    },
    last: {
      zh: "上一小回合这位玩家打出的天气牌。旁边红色的 -1 表示他因此翻掉了一个救生圈。",
      en: "The weather card this player played in the previous hand. A red -1 next to it means a life preserver was turned over.",
    },
    played: {
      zh: "这位玩家本小回合已经暗放了一张天气牌，全部人放好之后才同时亮牌。",
      en: "This player has placed a weather card face down for this hand. All cards are revealed together.",
    },
    score: {
      zh: "总分，所有已经结束的轮次得分之和。",
      en: "Total score across every finished round.",
    },
    hand: {
      zh: "你的天气牌。每个小回合暗出一张，全部人放好之后同时亮牌。",
      en: "Your weather cards. Play one face down each hand and all cards are revealed together.",
    },
    review: {
      zh: "结算面板。每位玩家都确认之后游戏才会继续。",
      en: "The scoring panel. Every player must confirm before the game continues.",
    },
    next_round: {
      zh: "确认本轮结算。所有玩家都确认后，手牌传给左手边的玩家并开始下一轮。",
      en: "Confirm this round. Once everyone confirms, hands pass to the left and the next round starts.",
    },
    confirm_end: {
      zh: "确认最终得分。所有玩家确认后可以在 Room Control 里 Play Again。",
      en: "Confirm the final scores. After everyone confirms, use Play Again in Room Control.",
    },
    commit: {
      zh: "打出这张天气牌。其他人放好牌之前不会看到它。",
      en: "Play this weather card. Nobody sees it until every player has placed a card.",
    },
    cancel: {
      zh: "取消这次选择，可以重新挑一张牌。",
      en: "Cancel this choice and pick another card.",
    },
    log: {
      zh: "本轮已经打过的所有牌。默认隐藏，在房间选项里打开后显示。",
      en: "Every card played this round. Hidden by default and shown when the room option is on.",
    },
  };

  function init() {
    if (typeof window.obgCreateHelp !== "function" || typeof window.obgCreateExplain !== "function") return;
    if (typeof socket === "undefined") return;
    const byId = (suffix) => document.getElementById(PREFIX + suffix);
    const panel = byId("Panel");
    if (!panel || panel.dataset.initialized) return;
    panel.dataset.initialized = "true";
    let view = null;
    let activeRoom = null;
    let selected = null;
    let busy = false;
    let requestTimer = null;
    let tooltipTimer = null;
    let press = null;
    let moved = false;
    let configSignature = null;
    const help = window.obgCreateHelp(HELP);
    const explain = window.obgCreateExplain({
      gameId: GAME_ID,
      attribute: "data-ttt-explain",
      explanations: explanations,
      root: () => panel.closest(".game-panel") || panel,
      button: byId("ExplainBtn"),
      bypass: ["#" + PREFIX + "HelpBtn", "#" + PREFIX + "ExplainBtn"],
    });

    const me = () => (view ? view.players.find((member) => member.player_id === view.you) || null : null);
    const nameOf = (playerId) => (view ? (view.players.find((member) => member.player_id === playerId) || {}).name || "Player" : "Player");
    const can = (kind) => !busy && !!view && view.legal_actions.includes(kind);
    const dot = (seat) => `<span class="${CLASS}-dot" style="--ttt-dot:${SEAT_COLORS[(seat || 0) % SEAT_COLORS.length]}" aria-hidden="true"></span>`;
    const ring = (kind) => `<span class="${CLASS}-ring ${CLASS}-ring-${kind}" aria-hidden="true"></span>`;
    const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");
    const lastPlay = (playerId) => (view && view.last_hand ? view.last_hand.plays.find((play) => play.player_id === playerId) || null : null);

    function hideTip() {
      clearTimeout(tooltipTimer);
      byId("Tooltip").classList.add("hidden");
    }
    function showTip(node) {
      hideTip();
      const target = byId("Tooltip");
      target.textContent = node.dataset.tttTip;
      target.classList.remove("hidden");
      const rect = node.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      const below = rect.bottom + 6;
      const top = below + box.height + 12 > window.innerHeight ? Math.max(12, rect.top - box.height - 6) : below;
      target.style.left = Math.max(12, Math.min(window.innerWidth - box.width - 12, rect.left)) + "px";
      target.style.top = Math.min(Math.max(12, top), Math.max(12, window.innerHeight - box.height - 12)) + "px";
      tooltipTimer = setTimeout(hideTip, 3000);
    }

    function send(action) {
      if (!can(action.type) || (typeof roomSessionReady !== "undefined" && !roomSessionReady)) return;
      busy = true;
      socket.emit("game:action", { action: Object.assign({}, action, { step: view.step }) });
      render();
      clearTimeout(requestTimer);
      requestTimer = setTimeout(() => { busy = false; render(); }, 8000);
    }

    function statusText() {
      if (busy) return "Sending…";
      const player = me();
      if (view.stage === "game_over") return "Game over";
      if (view.stage === "final_review") return view.ready.includes(view.you) ? "Waiting for the table" : "Confirm the final scores";
      if (view.stage === "round_over") return view.ready.includes(view.you) ? "Waiting for the table" : "Review the round";
      if (!player) return "Watching the table";
      if (player.eliminated) return "You are out of this round";
      if (player.submitted) return "Card placed · waiting for the table";
      return "Choose a weather card";
    }

    function ringsMarkup(left, total) {
      if (total > 8) return `<span class="${CLASS}-ring-text">${left}/${total}</span>`;
      let html = "";
      for (let index = 0; index < total; index += 1) html += ring(index < left ? "full" : "lost");
      return html || `<span class="${CLASS}-none">—</span>`;
    }

    function cardDetail(card) {
      const symbol = card.preserver === 1
        ? { zh: "牌顶印着一个整圈救生圈，这手牌的初始救生圈数就是把这些图案相加后向下取整。", en: "It shows one whole life preserver, and the starting preservers of a hand are these symbols added up and rounded down." }
        : card.preserver === 0.5
          ? { zh: "牌顶印着半个救生圈，两个半圈算一个。", en: "It shows half a life preserver, and two halves make one." }
          : { zh: "牌顶没有救生圈图案。", en: "It shows no life preserver symbol." };
      return {
        zh: "天气牌 " + card.value + "。" + symbol.zh,
        en: "Weather card " + card.value + ". " + symbol.en,
      };
    }

    function playerRow(player) {
      const isMe = player.player_id === view.you;
      const level = player.eliminated ? null : player.tide;
      const last = lastPlay(player.player_id);
      explanations["player" + player.player_id] = {
        zh: player.name + "。救生圈 " + player.preservers + "/" + player.max_preservers + "，当前水位 " + (level === null ? "无" : level) + "，总分 " + player.score + "。",
        en: player.name + ". Life preservers " + player.preservers + "/" + player.max_preservers + ", current tide level " + (level === null ? "none" : level) + ", total score " + player.score + ".",
      };
      explanations["last" + player.player_id] = {
        zh: player.name + "。" + explanations.last.zh,
        en: player.name + ". " + explanations.last.en,
      };
      let slot = `<span class="${CLASS}-slot"></span>`;
      if (player.eliminated) {
        slot = `<span class="${CLASS}-slot ${CLASS}-slot-out">OUT</span>`;
      } else if (view.stage === "playing") {
        slot = player.submitted
          ? `<span class="${CLASS}-slot ${CLASS}-slot-back" data-ttt-tip="${escape(player.name + ": " + explanations.played.en)}"></span>`
          : `<span class="${CLASS}-slot">…</span>`;
      }
      const lastTip = last
        ? player.name + ": played " + last.card + " last hand and " + (last.took === null ? "took no tide card" : "took tide " + last.took) + (last.eliminated ? ", then was eliminated" : last.lost ? ", then lost a ring" : "") + "."
        : player.name + ": no card played yet this round.";
      const summary = player.name + " · " + plural(player.preservers, "ring") + " · tide " + (level === null ? "none" : level) + " · " + plural(player.score, "point");
      return `<article class="${CLASS}-player${isMe ? " is-me" : ""}${player.eliminated ? " is-out" : ""}" ${ATTR}="player${player.player_id}">
        <div class="${CLASS}-pname" title="${escape(summary)}" data-ttt-tip="${escape(summary)}">${dot(player.seat)}<strong>${escape(player.name)}</strong>${isMe ? "<em>You</em>" : ""}${player.is_bot ? "<em>Bot</em>" : ""}</div>
        <div class="${CLASS}-prings" data-ttt-tip="${escape(player.name + ": " + plural(player.preservers, "ring") + " left of " + player.max_preservers + ". " + explanations.rings.en)}">${ringsMarkup(player.preservers, player.max_preservers)}${last && last.lost ? `<span class="${CLASS}-minus">−1</span>` : ""}</div>
        <div class="${CLASS}-plevel" data-ttt-tip="${escape(player.name + ": tide level " + (level === null ? "none" : level) + ". " + explanations.level.en)}">${level === null ? `<span class="${CLASS}-none">—</span>` : `<span class="${CLASS}-mini-tide">${level}</span>`}</div>
        <div class="${CLASS}-plast" ${ATTR}="last${player.player_id}" data-ttt-tip="${escape(lastTip)}">${last ? `<span class="${CLASS}-mini-card ${CLASS}-tone-${last.tone}">${last.card}</span>` : `<span class="${CLASS}-none">—</span>`}</div>
        <div class="${CLASS}-pslot">${slot}</div>
        <div class="${CLASS}-pscore" data-ttt-tip="${escape(player.name + ": " + plural(player.score, "point") + " in total")}">${player.score}</div>
      </article>`;
    }

    function tideCard(value, label, key) {
      return `<div class="${CLASS}-tide-card" ${ATTR}="${key}" data-ttt-tip="${escape(explanations[key].en)}"><small>${escape(label)}</small><strong>${value}</strong></div>`;
    }

    function renderTide() {
      if (view.stage !== "playing") return "";
      const low = view.tide_cards[0];
      const high = view.tide_cards[1];
      return `<section class="${CLASS}-tide" ${ATTR}="tide">
        <div class="${CLASS}-caption"><h3>TIDE</h3><span>${view.tide_left} left<span class="${CLASS}-long"> in the deck</span></span></div>
        <div class="${CLASS}-tide-cards">${tideCard(low, "1st takes", "tide_low")}${tideCard(high, "2nd takes", "tide_high")}</div>
      </section>`;
    }

    function renderPlayers() {
      const last = view.last_hand;
      const note = last ? "last hand: tide " + last.tide[0] + " and " + last.tide[1] : "first hand of the round";
      return `<section class="${CLASS}-players" aria-label="Players" ${ATTR}="players">
        <div class="${CLASS}-caption"><h3>PLAYERS</h3><span>${note}</span></div>
        ${view.players.map(playerRow).join("")}
      </section>`;
    }

    function confirmMarkup(value) {
      return `<div class="${CLASS}-confirm" data-ttt-confirm><button type="button" class="primary" data-ttt-commit ${ATTR}="commit" ${busy ? "disabled" : ""}>Play ${value}</button><button type="button" data-ttt-cancel ${ATTR}="cancel">Cancel</button></div>`;
    }

    function cardNode(card, selectable) {
      const key = "card" + card.value;
      explanations[key] = cardDetail(card);
      const symbol = card.preserver === 1 ? ring("full") : card.preserver === 0.5 ? ring("half") : "";
      const body = `<span class="${CLASS}-card-top"><span class="${CLASS}-card-num">${card.value}</span>${symbol}</span><span class="${CLASS}-card-num ${CLASS}-card-num-b">${card.value}</span>`;
      if (!selectable) return `<div class="${CLASS}-card ${CLASS}-tone-${card.tone}" ${ATTR}="${key}">${body}</div>`;
      const chosen = selected === card.value;
      return `<button type="button" class="${CLASS}-card ${CLASS}-tone-${card.tone}${chosen ? " is-chosen" : ""}" data-ttt-select="${card.value}" ${ATTR}="${key}" aria-pressed="${chosen}">${body}</button>${chosen ? confirmMarkup(card.value) : ""}`;
    }

    function renderHand() {
      const player = me();
      if (!player) return `<section class="${CLASS}-hand" ${ATTR}="hand"><div class="${CLASS}-caption"><h3>YOUR HAND</h3><span>you are watching this table</span></div></section>`;
      const selectable = can("play");
      const cards = player.hand.map((card) => cardNode(card, selectable)).join("");
      const status = player.eliminated ? "out of this round" : player.submitted ? "card placed" : selectable ? "choose one" : "waiting";
      return `<section class="${CLASS}-hand" ${ATTR}="hand">
        <div class="${CLASS}-caption"><h3>YOUR HAND</h3><span>${plural(player.hand.length, "card")} · rings ${player.preservers}/${player.max_preservers} · tide ${player.tide === null ? "none" : player.tide} · ${status}</span></div>
        <div class="${CLASS}-cards" id="${PREFIX}Cards">${cards || `<p class="${CLASS}-empty">No cards left this round.</p>`}</div>
      </section>`;
    }

    function renderLog() {
      if (!view.config || !view.config.show_history) return "";
      const lines = view.history.slice().reverse().map((entry) => {
        const plays = entry.plays.map((play) => {
          const took = play.took === null ? "" : "→" + play.took;
          const note = play.eliminated ? " out" : play.lost ? " −1" : "";
          return escape(nameOf(play.player_id)) + " " + play.card + took + note;
        }).join(" · ");
        return `<p><b>Hand ${entry.hand}</b> tide ${entry.tide[0]}/${entry.tide[1]} · ${plays}</p>`;
      }).join("");
      return `<details class="${CLASS}-log" ${ATTR}="log"><summary>Played cards this round <small>${view.history.length}</small></summary><div class="${CLASS}-log-body">${lines || "<p>No hand played yet.</p>"}</div></details>`;
    }

    function chipText(row) {
      if (!row) return "";
      if (row.eliminated) return "out";
      return plural(row.preservers, "ring") + (row.bonus ? " +1" : "");
    }

    function renderTotals() {
      const results = view.round_results || [];
      return view.players.map((player) => {
        const winner = view.winners.includes(player.player_id);
        const chips = player.round_scores.map((points, index) => {
          const row = results[index] ? results[index][player.player_id] : null;
          const detail = row ? chipText(row) + " = " + points : String(points);
          return `<span class="${CLASS}-chip" data-ttt-tip="${escape("Round " + (index + 1) + ": " + detail)}"><b>R${index + 1}</b><strong>${points}</strong><small>${escape(chipText(row))}</small></span>`;
        }).join("");
        return `<div class="${CLASS}-total-row${winner ? " is-winner" : ""}">
          <span class="${CLASS}-total-name">${dot(player.seat)}<strong>${escape(player.name)}</strong>${winner ? "<em>Winner</em>" : ""}</span>
          <span class="${CLASS}-total-score">${player.score}</span>
          <span class="${CLASS}-chips">${chips}</span>
        </div>`;
      }).join("");
    }

    function actionButton(label, kind, enabled) {
      return `<button type="button" class="primary" data-ttt-action="${escape(JSON.stringify({ type: kind }))}" ${ATTR}="${kind}" ${enabled ? "" : "disabled"}>${escape(label)}</button>`;
    }

    function renderReview() {
      if (!["round_over", "final_review", "game_over"].includes(view.stage)) return "";
      const final = view.stage !== "round_over";
      const waiting = view.players.filter((player) => !view.ready.includes(player.player_id)).map((player) => player.name);
      const heading = view.stage === "game_over"
        ? escape(view.winners.map(nameOf).join(" & ")) + " wins"
        : final ? "Final scores" : "Round " + view.round + " complete";
      let action = "<span>All results confirmed · use Play Again in Room Control.</span>";
      if (view.stage !== "game_over") {
        const kind = final ? "confirm_end" : "next_round";
        const mine = view.ready.includes(view.you);
        const label = mine ? "Waiting for the table…" : final ? "Confirm final scores" : "Next Round";
        action = actionButton(label, kind, !mine && can(kind)) + `<span>${waiting.length ? "Waiting for " + escape(waiting.join(", ")) : ""}</span>`;
      }
      return `<section class="${CLASS}-review" ${ATTR}="review">
        <h3>${heading}</h3>
        <p class="${CLASS}-review-note">Each ring still face up scores 1 · the lowest tide level scores 1 more · an eliminated player scores −1</p>
        <div class="${CLASS}-totals">${renderTotals()}</div>
        <div class="${CLASS}-inline">${action}</div>
      </section>`;
    }

    const hintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
      gameId: GAME_ID,
      button: byId("HintBtn"),
      render: (language) => hintContent(language),
    }) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

    function hintRng(seed) {
      let state = seed >>> 0;
      return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      };
    }

    function evaluateCards(player) {
      const others = view.players.filter((member) => !member.eliminated && member.player_id !== view.you);
      const known = new Set(player.hand.map((card) => card.value));
      (view.last_hand ? view.last_hand.plays : []).forEach((play) => known.add(play.card));
      const unknown = [];
      for (let value = 1; value <= 60; value += 1) if (!known.has(value)) unknown.push(value);
      const low = view.tide_cards[0];
      const high = view.tide_cards[1];
      const active = view.players.filter((member) => !member.eliminated);
      const levels = {};
      active.forEach((member) => { levels[member.player_id] = member.tide === null ? 0 : member.tide; });
      const top = Math.max.apply(null, active.map((member) => levels[member.player_id]));
      const finalHand = view.hand >= view.hands;
      const rng = hintRng(view.step * 7919 + player.hand.length * 31 + low * 13 + high);
      const trials = 40;
      return player.hand.map((card) => {
        let loss = 0;
        let bonus = 0;
        let wins = 0;
        let seconds = 0;
        for (let trial = 0; trial < trials; trial += 1) {
          const pool = unknown.slice();
          for (let index = pool.length - 1; index > 0; index -= 1) {
            const swap = Math.floor(rng() * (index + 1));
            const held = pool[index];
            pool[index] = pool[swap];
            pool[swap] = held;
          }
          const plays = [{ id: view.you, card: card.value }];
          let offset = 0;
          others.forEach((member) => {
            const hand = pool.slice(offset, offset + member.hand_count).sort((a, b) => a - b);
            offset += member.hand_count;
            if (!hand.length) return;
            const danger = levels[member.player_id] >= top;
            const bias = rng();
            let pick;
            if (danger) {
              const strong = hand.slice(Math.floor(hand.length * 2 / 3));
              pick = bias < 0.8 && strong.length ? strong[Math.floor(rng() * strong.length)] : hand[Math.floor(rng() * hand.length)];
            } else {
              const weak = hand.slice(0, Math.max(1, Math.floor(hand.length * 3 / 5)));
              pick = bias < 0.7 ? weak[Math.floor(rng() * weak.length)] : hand[Math.floor(rng() * hand.length)];
            }
            plays.push({ id: member.player_id, card: pick });
          });
          if (plays.length < 2) continue;
          plays.sort((a, b) => b.card - a.card);
          const after = Object.assign({}, levels);
          after[plays[0].id] = low;
          after[plays[1].id] = high;
          let highest = 0;
          let lowest = 99;
          active.forEach((member) => {
            const value = after[member.player_id];
            if (value > highest) highest = value;
            if (value < lowest) lowest = value;
          });
          if (after[view.you] === highest) loss += 1;
          if (finalHand && after[view.you] === lowest) bonus += 1;
          if (plays[0].id === view.you) wins += 1;
          else if (plays[1].id === view.you) seconds += 1;
        }
        return { card: card, loss: loss / trials, bonus: bonus / trials, wins: wins / trials, seconds: seconds / trials, out: 1 - (wins + seconds) / trials };
      }).sort((a, b) => (a.loss - a.bonus) - (b.loss - b.bonus) || a.card.value - b.card.value);
    }

    function hintSection(title, body) {
      return `<section class="obg-help-section"><h3>${escape(title)}</h3>${body}</section>`;
    }

    function hintContent(language) {
      const zh = language !== "en";
      const text = (zhText, enText) => (zh ? zhText : enText);
      if (!view) {
        return hintSection(text("现在可以做什么", "What you can do now"), `<p>${text("游戏还没开始。准备好之后在 Room Control 里点 Start。", "The game has not started yet. Ready up, then press Start in Room Control.")}</p>`);
      }
      const player = me();
      const stage = view.stage;
      const low = view.tide_cards[0];
      const high = view.tide_cards[1];
      const active = view.players.filter((member) => !member.eliminated);
      const levelOf = (member) => (member.eliminated || member.tide === null ? 0 : member.tide);
      const top = active.length ? Math.max.apply(null, active.map(levelOf)) : 0;
      const myLevel = player ? levelOf(player) : 0;
      const finalHand = view.hand >= view.hands;
      const canPlay = stage === "playing" && !!player && !player.eliminated && !player.submitted;
      const blocks = [];

      let action;
      if (stage === "game_over") {
        action = text("本局已经结束，可以在 Room Control 里点 Play Again。", "The game is over. Press Play Again in Room Control.");
      } else if (stage === "final_review") {
        action = text("点 Confirm final scores 确认最终得分。", "Press Confirm final scores to confirm the final scores.");
      } else if (stage === "round_over") {
        action = text("点 Next Round 确认本轮结算。", "Press Next Round to confirm this round.");
      } else if (!player) {
        action = text("你在观战，不能出牌。", "You are watching and cannot play.");
      } else if (player.eliminated) {
        action = text("你本轮已被淘汰，下一轮会拿到新的手牌。", "You are out for this round and get a new hand next round.");
      } else if (player.submitted) {
        action = text("你的牌已经放好，等其他人放牌。", "Your card is down. Wait for the others.");
      } else {
        action = text(`打出一张天气牌，手里还有 ${player.hand.length} 张。`, `Play one weather card. You hold ${player.hand.length}.`);
      }
      blocks.push(hintSection(text("现在可以做什么", "What you can do now"), `<p>${escape(action)}</p>`));

      const items = [];
      const playing = stage === "playing" && !!player && !player.eliminated;
      if (player) {
        const rings = text(`救生圈 ${player.preservers}/${player.max_preservers}`, `${player.preservers} of ${player.max_preservers} rings`);
        if (myLevel && myLevel === top) {
          items.push(text(`你：${rings}，水位 ${myLevel} 全场最高${playing ? "，这回合结束还是最高就要翻一个救生圈" : ""}。`, `You: ${rings}, tide level ${myLevel} is the highest${playing ? ", and staying there costs a ring" : ""}.`));
        } else if (myLevel) {
          items.push(text(`你：${rings}，水位 ${myLevel}，不是全场最高。`, `You: ${rings}, tide level ${myLevel}, not the highest.`));
        } else {
          items.push(text(`你：${rings}，还没有水位牌。`, `You: ${rings} and no tide card yet.`));
        }
      }
      if (playing) {
        const others = [];
        active.forEach((member) => {
          if (member.player_id === view.you) return;
          const level = levelOf(member);
          if (level && level === top) {
            others.push(text(`${member.name} 的水位 ${level} 也是全场最高，剩 ${member.preservers} 个救生圈。`, `${member.name} is also highest at ${level}, with ${member.preservers} rings left.`));
          } else if (member.preservers === 0) {
            others.push(text(`${member.name} 没有救生圈了，再输一次就淘汰。`, `${member.name} has no rings left and is out on the next loss.`));
          }
        });
        items.push(...others.slice(0, 1));
        if (finalHand) {
          items.push(text("这是本轮最后一手，结束时最低水位多 1 分。", "Last hand of the round: the lowest tide level scores 1 extra point."));
        }
      }
      const row = player && view.round_result ? view.round_result[view.you] : null;
      if (row && stage !== "playing") {
        const reason = row.eliminated
          ? text("被淘汰", "eliminated")
          : text(`${row.preservers} 个救生圈${row.bonus ? "，最低水位 +1" : ""}`, `${row.preservers} rings${row.bonus ? ", +1 lowest tide" : ""}`);
        items.push(text(`本轮你得到 ${row.points} 分（${reason}），总分 ${row.total}。`, `This round you scored ${row.points} (${reason}), total ${row.total}.`));
      }
      if (items.length) {
        blocks.push(hintSection(text("当前局势", "Where you stand"), `<ul>${items.slice(0, 3).map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`));
      }

      if (canPlay) {
        const priorities = [];
        const inDanger = myLevel > 0 && myLevel === top;
        if (inDanger) {
          priorities.push({
            title: text(`先脱身：抢到水位 ${low}`, `Get out of danger: win tide ${low}`),
            why: low === high
              ? text(`两张水位牌都是 ${low}，抢到后可能还是全场最高。`, `Both tide cards are ${low}, so you may still end up the highest.`)
              : text("这回合结束还是全场最高，就要翻掉一个救生圈。", "Ending this hand as the highest costs you a ring."),
          });
        } else {
          priorities.push({
            title: text(`别当第二高：远离水位 ${high}`, `Do not finish second: stay away from tide ${high}`),
            why: high > myLevel
              ? text(`拿到它你的水位变成 ${high}，很可能成为全场最高。`, `Taking it puts you at ${high}, likely the highest at the table.`)
              : text(`它不比你的水位 ${myLevel} 高，拿到也不会变成最高。`, `It is not above your level ${myLevel}, so it cannot make you the highest.`),
          });
        }
        if (player.preservers <= 1) {
          priorities.push({
            title: text("保住救生圈", "Protect your rings"),
            why: player.preservers === 0
              ? text("你没有救生圈了，再翻一次就被淘汰。", "You have no rings left, so one more loss eliminates you.")
              : text("只剩 1 个救生圈，再翻掉就只剩最后一次机会。", "Only one ring is left, and losing it leaves you on your last chance."),
          });
        }
        if (low < myLevel || (myLevel === 0 && low <= 6)) {
          priorities.push({
            title: text(`可选：抢到水位 ${low}`, `Optional: win tide ${low}`),
            why: finalHand
              ? text(`这回合最大的人拿走 ${low}，轮末最低水位多 1 分。`, `The highest card takes ${low}, and the lowest tide scores 1 extra point at the end of the round.`)
              : text(`这回合最大的人拿走 ${low}，水位越低越不容易变成最高。`, `The highest card takes ${low}, and a lower tide keeps you away from the top.`),
          });
        }
        if (finalHand) {
          const othersLow = Math.min.apply(null, active.filter((member) => member.player_id !== view.you).map(levelOf));
          priorities.push({
            title: text("争取轮末的最低水位", "Go for the lowest tide level at the end of the round"),
            why: myLevel <= othersLow
              ? text(`你现在就是全场最低，别拿比 ${othersLow} 更高的牌。`, `You already hold the lowest level, so do not take a card above ${othersLow}.`)
              : text(`你现在是 ${myLevel}，要降到比 ${othersLow} 更低才能多拿 1 分。`, `You are at ${myLevel} and need to get below ${othersLow} to earn that extra point.`),
          });
        }
        blocks.push(hintSection(text("优先级", "Priorities"), `<ol>${priorities.map((item) => `<li><strong>${escape(item.title)}</strong><br>${escape(item.why)}</li>`).join("")}</ol>`));

        const ranked = evaluateCards(player);
        if (ranked.length) {
          const best = ranked[0];
          const percent = (value) => Math.round(value * 100);
          let why;
          if (best.wins >= best.out && best.wins >= best.seconds) {
            why = text(`它最可能抢到水位 ${low}。`, `It is the most likely to win tide ${low}.`);
          } else if (best.out >= best.seconds) {
            why = text("它最可能不拿任何水位牌。", "It is the most likely to take no tide card.");
          } else {
            why = text(`它最可能成为第二高，拿走水位 ${high}。`, `It is the most likely to finish second and take tide ${high}.`);
          }
          const risk = text(`翻掉救生圈的风险约 ${percent(best.loss)}%。`, `Risk of losing a ring: about ${percent(best.loss)}%.`);
          const lines = [`<p><strong>${escape(text(`打出 ${best.card.value}。`, `Play ${best.card.value}.`))}</strong> ${escape(why)} ${escape(risk)}</p>`];
          if (ranked.length > 1) {
            lines.push(`<p>${escape(text(`备选 ${ranked[1].card.value}，风险约 ${percent(ranked[1].loss)}%。`, `Alternative: ${ranked[1].card.value}, risk about ${percent(ranked[1].loss)}%.`))}</p>`);
          }
          if (ranked.length > 2) {
            const worst = ranked[ranked.length - 1];
            lines.push(`<p>${escape(text(`最危险的是 ${worst.card.value}，风险约 ${percent(worst.loss)}%。`, `Riskiest: ${worst.card.value}, risk about ${percent(worst.loss)}%.`))}</p>`);
          }
          lines.push(`<p class="${CLASS}-hint-note">${escape(text("风险只按你现在看得到的牌来算。", "The risk is worked out from the cards you can see."))}</p>`);
          blocks.push(hintSection(text("建议出的牌", "Suggested card"), lines.join("")));
        }
      }
      return blocks.join("");
    }

    function placeOverlay() {
      const wrap = byId("Cards");
      if (!wrap) return;
      const overlay = wrap.querySelector("." + CLASS + "-confirm");
      const card = wrap.querySelector('[data-ttt-select="' + selected + '"]');
      if (!overlay || !card) return;
      const wrapBox = wrap.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      const width = Math.min(wrapBox.width, Math.max(cardBox.width, 148));
      const left = Math.max(0, Math.min(cardBox.left - wrapBox.left + (cardBox.width - width) / 2, wrapBox.width - width));
      overlay.style.width = width + "px";
      overlay.style.left = left + "px";
      overlay.style.top = cardBox.top - wrapBox.top + "px";
      overlay.style.height = cardBox.height + "px";
    }

    function render() {
      if (!view) return;
      byId("Lobby").classList.add("hidden");
      byId("Table").classList.remove("hidden");
      const hand = Math.min(view.hand, view.hands);
      byId("Round").innerHTML = `<span class="${CLASS}-long">ROUND ${view.round} / ${view.rounds} · HAND ${hand} / ${view.hands}</span><span class="${CLASS}-short">R${view.round}/${view.rounds} · H${hand}/${view.hands}</span>`;
      byId("State").textContent = statusText();
      byId("Results").innerHTML = renderReview();
      byId("Board").innerHTML = `<div class="${CLASS}-left">${renderTide()}${renderPlayers()}</div><div class="${CLASS}-right">${renderHand()}${renderLog()}</div>`;
      byId("Board").classList.toggle("is-review", view.stage !== "playing");
      placeOverlay();
      explain.refresh();
      hintWidget.refresh();
    }

    function renderState(data) {
      if (!data || data.game_type !== GAME_ID || !data.view) return;
      if (typeof currentRoomState !== "undefined" && currentRoomState && currentRoomState.room_id && currentRoomState.room_id !== data.room_id) return;
      if (!view || data.room_id !== activeRoom || view.step !== data.view.step) selected = null;
      activeRoom = data.room_id;
      view = data.view;
      busy = false;
      clearTimeout(requestTimer);
      hideTip();
      render();
    }

    function syncRoomConfig(state) {
      const checkbox = document.getElementById("turnTheTideShowHistory");
      if (!state || state.game_type !== GAME_ID || !checkbox) return;
      const signature = JSON.stringify([state.room_id, !!(state.game_config && state.game_config.show_history)]);
      if (configSignature !== signature) checkbox.checked = !!(state.game_config && state.game_config.show_history);
      configSignature = signature;
    }

    function syncRoom(room) {
      if (!room || room.game_type !== GAME_ID || room.status === "lobby" || activeRoom !== room.room_id) {
        view = null;
        selected = null;
        busy = false;
        clearTimeout(requestTimer);
        hideTip();
        help.close();
        explain.exit();
        hintWidget.close();
        byId("Lobby").classList.remove("hidden");
        byId("Table").classList.add("hidden");
      }
      activeRoom = room && room.game_type === GAME_ID ? room.room_id : null;
      syncRoomConfig(room);
    }

    panel.addEventListener("pointerdown", (event) => { press = { x: event.clientX, y: event.clientY }; moved = false; });
    panel.addEventListener("pointermove", (event) => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) moved = true; });
    panel.addEventListener("pointercancel", () => { moved = true; press = null; });
    panel.addEventListener("click", (event) => {
      if (moved) { moved = false; return; }
      if (event.target.closest("[data-ttt-cancel]")) { selected = null; render(); return; }
      if (event.target.closest("[data-ttt-commit]")) { if (selected !== null) send({ type: "play", card: selected }); return; }
      const action = event.target.closest("[data-ttt-action]");
      if (action && !action.disabled) { send(JSON.parse(action.dataset.tttAction)); return; }
      const card = event.target.closest("[data-ttt-select]");
      if (card) {
        const value = Number(card.dataset.tttSelect);
        selected = selected === value ? null : value;
        render();
        return;
      }
      const node = event.target.closest("[data-ttt-tip]");
      if (node && !node.closest("button")) { showTip(node); return; }
      if (selected !== null && !event.target.closest("button, summary, details, [data-ttt-confirm]")) { selected = null; render(); }
    });
    panel.addEventListener("pointerover", (event) => {
      const node = event.target.closest("[data-ttt-tip]");
      if (event.pointerType === "mouse" && node && !node.closest("button")) showTip(node);
    });
    panel.addEventListener("pointerout", (event) => { if (event.target.closest("[data-ttt-tip]")) hideTip(); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      hideTip();
      if (selected !== null) { selected = null; render(); }
    });
    window.addEventListener("scroll", hideTip, true);
    window.addEventListener("resize", () => { hideTip(); placeOverlay(); });

    byId("HintBtn").addEventListener("click", () => hintWidget.open());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showTurnTheTideHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { help.close(); explain.exit(); hideTip(); hintWidget.close(); }
    };
    window.getTurnTheTideConfig = () => ({ show_history: !!(document.getElementById("turnTheTideShowHistory") || {}).checked });
    window.updateTurnTheTideConfigUI = () => {
      const box = document.getElementById("turnTheTideConfigBox");
      if (!box) return;
      const visible = typeof currentGameType !== "undefined" && currentGameType === GAME_ID
        && typeof currentRoomState !== "undefined" && !!currentRoomState && currentRoomState.status === "lobby";
      box.classList.toggle("hidden", !visible);
      box.setAttribute("aria-hidden", String(!visible));
    };
    window.renderTurnTheTideGameState = renderState;
    socket.on("room:state", syncRoom);
    socket.on("system:error", () => { if (busy) { busy = false; clearTimeout(requestTimer); render(); } });
    if (typeof currentRoomState !== "undefined") syncRoom(currentRoomState);
    if (typeof lastGameStatePayload !== "undefined" && typeof currentRoomState !== "undefined"
      && currentRoomState && currentRoomState.status !== "lobby"
      && lastGameStatePayload && lastGameStatePayload.room_id === currentRoomState.room_id) renderState(lastGameStatePayload);
    window.updateTurnTheTideConfigUI();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
