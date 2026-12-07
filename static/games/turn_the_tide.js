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
          zh: "<p>60 张天气牌洗匀后每人发 12 张，剩下的牌这一局不再使用。每张天气牌顶部中央印着救生圈图案，25 到 36 号是整圈，13 到 24 号和 37 到 48 号是半圈，1 到 12 号和 49 到 60 号没有图案。把手里 12 张牌的图案相加，两个半圈算一个，剩下半个舍去，就是这一手牌的初始救生圈数。</p><p>游戏共进行与玩家人数相同的轮数，每轮 12 个小回合。每个小回合先翻开两张水位牌，所有人暗出一张天气牌后同时亮牌，数字最大的人拿走较小的水位牌，第二大的人拿走较大的水位牌，其他人不拿牌。拿到的水位牌盖在面前旧牌的上面，只有最上面那张算当前水位。</p><p>一轮结束后把这一手 12 张天气牌连同救生圈一起传给左手边的玩家，水位牌重新洗匀再开始下一轮，所以每个人都会用到每一手牌。</p>",
          en: "<p>Shuffle the 60 weather cards and deal 12 to each player, the rest stays in the box for the whole game. Every weather card shows a life preserver symbol at the top centre, cards 25 to 36 show a whole ring, cards 13 to 24 and 37 to 48 show half a ring, and cards 1 to 12 and 49 to 60 show none. Add up the symbols on your 12 cards, two halves make one and a remaining half is dropped, and that is the number of life preservers for this hand.</p><p>The game lasts as many rounds as there are players and each round has 12 hands. Every hand reveals two tide cards, everyone secretly plays one weather card and all cards are turned face up together. The highest number takes the lower tide card, the second highest takes the higher one and everybody else takes nothing. A new tide card is placed on top of the old one, so only the top card is your current tide level.</p><p>After a round you pass your 12 weather cards and their life preservers to the player on your left, the tide cards are reshuffled and the next round begins, so everyone ends up playing every hand.</p>",
        },
      },
      {
        id: "tide",
        label: { zh: "水位与救生圈", en: "Tide and rings" },
        html: {
          zh: "<p>每个小回合分完水位牌后，比较所有仍在场玩家面前最上面的水位牌，数值最高的人翻掉一个救生圈，并列最高的人都要翻。翻掉最后一个救生圈的人还能留在场上，再输一次才被淘汰。淘汰的人把天气牌和水位牌全部翻面，本轮不再出牌，也不再参与水位比较。</p><p>一轮在所有人打完 12 张牌时结束，场上只剩两名玩家时也立即结束。水位牌堆共 24 张，1 到 12 各两张，正好够 12 个小回合使用。</p>",
          en: "<p>After the tide cards are handed out, compare the top tide card of every player still in the round. Whoever shows the highest level turns one life preserver face down, and everyone tied for the highest does the same. Turning over your last preserver does not remove you, you are only eliminated when you must turn another one and have none left. An eliminated player turns all cards face down and takes no further part in the round.</p><p>A round ends when all 12 cards have been played, or at once when only two players remain. The tide deck holds 24 cards, two each of 1 to 12, exactly enough for 12 hands.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh: "<p>每轮结束时，每个还正面朝上的救生圈得 1 分。没有救生圈但没有被淘汰的人得 0 分，被淘汰的人得 -1 分。面前水位最低的玩家额外得 1 分，并列最低的人各得 1 分，面前没有水位牌的玩家视为水位最低，被淘汰的人不参与这个奖励。</p><p>最后一轮结束后把所有轮次的分数相加，总分最高的人获胜，并列的人一起获胜。</p>",
          en: "<p>When a round ends you score 1 point for every life preserver still face up. A player with no preservers who was not eliminated scores 0, and an eliminated player scores -1. The player with the lowest tide level showing gains 1 extra point, ties each gain it, a player with no tide card counts as the lowest, and eliminated players are left out of this bonus.</p><p>After the last round add every round together, the highest total wins and tied players share the win.</p>",
        },
      },
      {
        id: "tips",
        label: { zh: "技巧", en: "Tips" },
        html: {
          zh: "<p>中等大小的牌最难受，它们既赢不到低水位，又容易变成第二高而拿到高水位。救生圈多的那手牌，数字大多集中在 13 到 48 号之间。</p><p>如果你面前的水位已经是全场最高，下一个小回合必须抢到更低的水位牌才能脱身，这时才值得打出最大的牌。手里最小的牌适合在安全的时候先打掉。</p><p>每轮结束后手牌会传给左手边的玩家，尽量记住你刚用过的那手牌，下一轮它会回到你手里。</p>",
          en: "<p>Middle numbers are the awkward ones because they rarely win the low tide card and easily finish second and take the high one. A hand with many preservers usually holds most of its cards between 13 and 48.</p><p>If your tide level is already the highest at the table, you must win a lower tide card next hand to get out of danger, and that is when your highest card is worth spending. Your smallest cards are best played while you are safe.</p><p>Hands pass to the left after every round, so remember the hand you just played because it comes back to you in the next round.</p>",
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

    let hintDialog = null;
    let hintReturnFocus = null;

    function hintLang() {
      return typeof window.obgHelpLang === "function" && window.obgHelpLang() === "en" ? "en" : "zh";
    }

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

    function hintContent() {
      const zh = hintLang() !== "en";
      const text = (zhText, enText) => (zh ? zhText : enText);
      if (!view) {
        return hintSection(text("现在可以做什么", "What you can do now"), `<p>${text("游戏还没有开始。准备好之后在 Room Control 里点 Start。", "The game has not started yet. Ready up and use Start in Room Control.")}</p>`);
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
        action = text("本局已经结束。可以在 Room Control 里点 Play Again 再来一局。", "The game is over. Use Play Again in Room Control.");
      } else if (stage === "final_review") {
        action = text("点 Confirm final scores 确认最终得分。所有玩家都确认之后，Room Control 才会出现 Play Again。", "Click Confirm final scores. Play Again appears in Room Control only after every player confirms.");
      } else if (stage === "round_over") {
        action = text("点 Next Round 确认本轮结算。所有玩家都确认之后，手牌传给左手边的玩家并开始下一轮。", "Click Next Round to confirm the round. Once everyone confirms, hands pass to the left and the next round starts.");
      } else if (!player) {
        action = text("你正在观战，不能出牌。", "You are watching this table and cannot play.");
      } else if (player.eliminated) {
        action = text("你已经被淘汰，本轮不能再出牌，本轮记 -1 分。下一轮你会拿到右手边玩家传过来的手牌。", "You are eliminated for this round and score -1. Next round you receive the hand passed from your right.");
      } else if (player.submitted) {
        action = text("你已经放好了一张天气牌，现在等其他人放牌。全部人放好后会同时亮牌，结果会显示在每位玩家那一行。", "You have placed a card. Wait for the others, and when everyone is ready the cards are revealed in each player's row.");
      } else {
        action = text(`出一张天气牌（你还有 ${player.hand.length} 张）。所有人放好后会同时亮牌：数字最大的拿走水位 ${low}，第二大的拿走水位 ${high}，其他人什么都不拿。然后面前水位最高的人翻掉一个救生圈。`, `Play one weather card (you hold ${player.hand.length}). All cards are revealed together: the highest takes tide ${low}, the second highest takes tide ${high} and everyone else takes nothing. Then whoever shows the highest tide level turns one ring.`);
      }
      blocks.push(hintSection(text("现在可以做什么", "What you can do now"), `<p>${escape(action)}</p>`));

      const items = [];
      if (player) {
        items.push(text(`你：救生圈 ${player.preservers}/${player.max_preservers}，当前水位 ${myLevel ? myLevel : "无"}，总分 ${player.score}。`, `You: ${player.preservers} of ${player.max_preservers} rings, tide level ${myLevel || "none"}, total score ${player.score}.`));
      }
      if (stage === "playing" && player && !player.eliminated) {
        if (myLevel && myLevel === top) {
          items.push(text(`你的水位 ${myLevel} 是全场最高。这回合结束后如果还是最高，你就要翻掉一个救生圈。`, `Your tide level ${myLevel} is the highest at the table. If it is still the highest after this hand you turn a ring.`));
        } else if (myLevel) {
          items.push(text(`你的水位 ${myLevel} 不是全场最高，暂时安全。`, `Your tide level ${myLevel} is not the highest, so you are safe for now.`));
        } else {
          items.push(text("你面前还没有水位牌。", "You have no tide card in front of you."));
        }
        active.forEach((member) => {
          if (member.player_id === view.you) return;
          const level = levelOf(member);
          if (level && level === top) {
            items.push(text(`${member.name} 的水位 ${level} 也是全场最高（剩 ${member.preservers} 个救生圈）。`, `${member.name} is also at the highest level ${level} (${member.preservers} rings left).`));
          } else if (member.preservers === 0) {
            items.push(text(`${member.name} 已经没有救生圈，再输一次就会被淘汰。`, `${member.name} has no rings left and is eliminated on the next loss.`));
          }
        });
        if (finalHand) {
          items.push(text("这是本轮最后一个小回合，结束后面前水位最低的人额外得 1 分。", "This is the last hand of the round, and the lowest tide level scores 1 extra point."));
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
        blocks.push(hintSection(text("当前局势", "Where you stand"), `<ul>${items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`));
      }

      if (canPlay) {
        const priorities = [];
        const inDanger = myLevel > 0 && myLevel === top;
        if (inDanger) {
          priorities.push({
            title: text(`先脱身：抢到比 ${top} 低的水位牌`, `Get out of danger first: take a tide card below ${top}`),
            why: text(`只要这回合结束后你的水位还是全场最高，就要翻掉一个救生圈。打出较大的牌去抢水位 ${low}，你的水位就会变成 ${low}。`, `If your level is still the highest after this hand you turn a ring. Play a stronger card to win tide ${low} and drop to ${low}.`)
              + (low === high ? text(` 两张水位牌都是 ${low}，抢到后如果它仍是全场最高，你还是要翻。`, ` Both tide cards are ${low}, so you still turn a ring if that stays the highest.`) : ""),
          });
        } else {
          priorities.push({
            title: text(`别当第二高：不要拿走水位 ${high}`, `Do not finish second: keep away from tide ${high}`),
            why: text(`第二大的牌一定会拿走较高的水位牌 ${high}。`, `The second highest card always takes the higher tide card ${high}. `)
              + (high > myLevel
                ? text(`你的水位会变成 ${high}，很可能变成全场最高。`, `Your level would become ${high}, likely the highest at the table.`)
                : text(`它不比你的水位 ${myLevel} 高，拿到也不会让你变成最高。`, `It is not above your level ${myLevel}, so taking it would not make you the highest.`))
              + text(" 把大牌留到被逼成全场最高时再用。", " Keep your strong cards for the hands where you are forced to act."),
          });
        }
        if (player.preservers <= 1) {
          priorities.push({
            title: text("保住救生圈", "Protect your rings"),
            why: player.preservers === 0
              ? text("你现在没有救生圈，再翻一次就被淘汰，本轮记 -1 分。这一回合的翻圈风险要压到最低。", "You have no rings left, so one more loss eliminates you and scores -1 this round. Keep the risk of turning a ring as low as possible.")
              : text("只剩 1 个救生圈，再翻掉就进入最后一次机会。每个救生圈在轮末值 1 分。", "Only one ring is left, and losing it leaves you on your last chance. Every ring is worth 1 point when the round ends."),
          });
        }
        if (low < myLevel || (myLevel === 0 && low <= 6)) {
          priorities.push({
            title: text(`可选：抢到水位 ${low}，把水位压到 ${low}`, `Optional: win tide ${low} and drop to ${low}`),
            why: text(`这回合数字最大的人拿走 ${low}。`, `The highest card this hand takes ${low}. `)
              + (finalHand ? text("本轮结束时最低水位还能多得 1 分。", "The lowest level also scores 1 extra point when the round ends.") : text("水位越低，以后越不容易变成全场最高。", "A lower level makes it harder to become the highest later.")),
          });
        }
        if (finalHand) {
          const othersLow = Math.min.apply(null, active.filter((member) => member.player_id !== view.you).map(levelOf));
          priorities.push({
            title: text("争取轮末的最低水位 +1", "Go for the lowest tide level at the end of the round"),
            why: myLevel <= othersLow
              ? text(`你现在就是全场最低（${myLevel ? myLevel : "无水位牌"}），别让新拿的牌高过其他人的最低水位 ${othersLow}。`, `You already hold the lowest level (${myLevel || "no tide card"}), so do not take a card above the lowest other level ${othersLow}.`)
              : text(`你现在是 ${myLevel}，需要把水位降到比 ${othersLow} 更低才能拿到这 1 分。`, `You are at ${myLevel} and need to get below ${othersLow} to earn that point.`),
          });
        }
        blocks.push(hintSection(text("优先级", "Priorities"), `<ol>${priorities.map((item) => `<li><strong>${escape(item.title)}</strong><br>${escape(item.why)}</li>`).join("")}</ol>`));

        const ranked = evaluateCards(player);
        if (ranked.length) {
          const best = ranked[0];
          const percent = (value) => Math.round(value * 100);
          let why;
          if (best.wins >= best.out && best.wins >= best.seconds) {
            why = text(`按估算它有 ${percent(best.wins)}% 的机会抢到水位 ${low}，你的水位会变成 ${low}。`, `It wins tide ${low} in about ${percent(best.wins)}% of sampled deals, which puts you at ${low}.`);
          } else if (best.out >= best.seconds) {
            why = text(`按估算它有 ${percent(best.out)}% 的机会不拿任何水位牌，水位保持不变，大牌可以留到以后。`, `It takes no tide card in about ${percent(best.out)}% of sampled deals, so your level stays and your strong cards are saved.`);
          } else {
            why = text(`按估算它有 ${percent(best.seconds)}% 的机会成为第二高并拿走水位 ${high}。`, `It finishes second in about ${percent(best.seconds)}% of sampled deals and takes tide ${high}.`);
          }
          const risk = text(`翻掉救生圈的风险约 ${percent(best.loss)}%。`, `Risk of turning a ring: about ${percent(best.loss)}%.`);
          const lines = [`<p><strong>${escape(text(`建议打出 ${best.card.value}。`, `Play ${best.card.value}.`))}</strong> ${escape(why)} ${escape(risk)}</p>`];
          if (ranked.length > 1) {
            lines.push(`<p>${escape(text(`备选 ${ranked[1].card.value}（风险约 ${percent(ranked[1].loss)}%）。`, `Alternative: ${ranked[1].card.value} (risk about ${percent(ranked[1].loss)}%).`))}</p>`);
          }
          if (ranked.length > 2) {
            const worst = ranked[ranked.length - 1];
            lines.push(`<p>${escape(text(`最危险的是 ${worst.card.value}（风险约 ${percent(worst.loss)}%）。`, `Riskiest: ${worst.card.value} (risk about ${percent(worst.loss)}%).`))}</p>`);
          }
          lines.push(`<p class="${CLASS}-hint-note">${escape(text("估算只用当前看得到的信息（你的手牌、上一小回合亮过的牌、每个人的水位和剩余手牌数），对其他人的手牌随机发 40 次。", "The estimate uses only what is visible now (your hand, the cards revealed in the previous hand, every tide level and remaining hand size) and deals the other hands at random 40 times."))}</p>`);
          blocks.push(hintSection(text("建议出的牌", "Suggested card"), lines.join("")));
        }
      }
      return blocks.join("");
    }

    function renderHint() {
      if (!hintDialog) return;
      const language = hintLang();
      hintDialog.querySelector(".obg-help-body").innerHTML = hintContent();
      hintDialog.querySelector(".obg-help-body").lang = language === "zh" ? "zh-CN" : "en";
      hintDialog.querySelectorAll("[data-obg-help-lang]").forEach((button) => {
        const on = button.dataset.obgHelpLang === language;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-pressed", String(on));
      });
    }

    function openHint() {
      hintReturnFocus = document.activeElement;
      if (!hintDialog) {
        hintDialog = document.createElement("dialog");
        hintDialog.className = "obg-help-dialog obg-help-compact " + CLASS + "-hint-dialog";
        hintDialog.innerHTML = '<div class="obg-help-head"><strong class="obg-help-title">Hint</strong>'
          + '<div class="obg-help-lang" role="group" aria-label="Language"><button type="button" data-obg-help-lang="zh">中</button><button type="button" data-obg-help-lang="en">英</button></div>'
          + '<button type="button" class="obg-help-close">Close</button></div>'
          + '<div class="obg-help-content"><div class="obg-help-body"></div></div>';
        hintDialog.addEventListener("click", (event) => {
          if (event.target.closest(".obg-help-close")) { hintDialog.close(); return; }
          const language = event.target.closest("[data-obg-help-lang]");
          if (language && typeof window.obgHelpSetLang === "function") {
            window.obgHelpSetLang(language.dataset.obgHelpLang);
            renderHint();
            return;
          }
          if (event.target === hintDialog) {
            const bounds = hintDialog.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) hintDialog.close();
          }
        });
        hintDialog.addEventListener("close", () => { if (hintReturnFocus && hintReturnFocus.isConnected) hintReturnFocus.focus(); });
        document.body.appendChild(hintDialog);
        document.addEventListener("obg:help-lang", () => { if (hintDialog && hintDialog.open) renderHint(); });
      }
      renderHint();
      if (!hintDialog.open) hintDialog.showModal();
    }

    function closeHint() {
      if (hintDialog && hintDialog.open) hintDialog.close();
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
      if (hintDialog && hintDialog.open) renderHint();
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
        closeHint();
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

    byId("HintBtn").addEventListener("click", () => openHint());
    byId("HelpBtn").addEventListener("click", () => help.open());
    byId("ExplainBtn").addEventListener("click", () => explain.toggle());
    window.showTurnTheTideHeaderActions = (visible) => {
      byId("HeaderActions").style.display = visible ? "flex" : "none";
      if (!visible) { help.close(); explain.exit(); hideTip(); closeHint(); }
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
