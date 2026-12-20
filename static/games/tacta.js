/* TACTA — board rendering, placement flow, scoring overlays, Help / Hint / Explain. */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const COLOR_VALUES = {
    blue: "#3b82f6",
    green: "#22c55e",
    orange: "#f97316",
    pink: "#ec4899",
    purple: "#a855f7",
    red: "#ef4444",
  };
  const COLOR_NAMES = {
    blue: "Blue",
    green: "Green",
    orange: "Orange",
    pink: "Pink",
    purple: "Purple",
    red: "Red",
  };
  const SUIT_SYMBOLS = { circle: "○", square: "□", triangle: "△", start: "✦" };
  const MODE_LABELS = {
    standard: "Standard",
    quick: "Quick Round",
    limited_space: "Limited Space",
    sabotage: "Sabotage",
  };
  const MIN_VIEW_WIDTH = 150;
  const TAP_SLOP = 6;
  const TARGET_TAP_RADIUS = 26;
  const TIP_MS = 3000;

  const TACTA_HELP_FIGURE =
    '<figure class="tacta-help-figure">'
    + '<svg viewBox="0 0 100 150" width="110" height="165" role="img" aria-label="TACTA card">'
    + '<rect x="1" y="1" width="98" height="148" rx="3" fill="#0b1220" stroke="#3b82f6" stroke-width="2.5"/>'
    + '<polygon points="0,0 30,0 30,30 0,30" fill="#3b82f6" fill-opacity="0.12" stroke="#3b82f6" stroke-width="1.6"/>'
    + '<polygon points="76,120 100,120 100,150 76,150" fill="#3b82f6" fill-opacity="0.35" stroke="#3b82f6" stroke-width="1.6"/>'
    + '<polygon points="0,50 24,50 24,100 0,100" fill="#3b82f6" fill-opacity="0.35" stroke="#3b82f6" stroke-width="1.6"/>'
    + '<polygon points="32,0 68,0 50,31.2" fill="#3b82f6" fill-opacity="0.12" stroke="#3b82f6" stroke-width="1.6"/>'
    + '<circle cx="88" cy="130" r="3.1" fill="#3b82f6" stroke="#f8fafc" stroke-width="0.6"/>'
    + '<circle cx="88" cy="140" r="3.1" fill="#3b82f6" stroke="#f8fafc" stroke-width="0.6"/>'
    + '<circle cx="12" cy="62" r="3.1" fill="#3b82f6" stroke="#f8fafc" stroke-width="0.6"/>'
    + '<text x="50" y="78" text-anchor="middle" fill="#f8fafc" font-size="17" font-weight="700">○ 4</text>'
    + "</svg></figure>";

  const TACTA_HELP = {
    gameId: "tacta",
    title: { zh: "塔克塔 TACTA", en: "TACTA" },
    basic: {
      win: {
        zh: "牌全部打完后，自己颜色仍看得见的圆点(●)最多的人获胜。",
        en: "When every deck is empty, the player with the most visible dots(●) in their own colour wins.",
      },
      turn: {
        zh: "打出牌堆顶或底的一张牌，翻面或旋转后，盖住棋盘上一个轮廓相同的接口。",
        en: "Play the top or bottom card of your deck, flip or rotate it, and cover one board shape that has the identical outline.",
      },
      key: {
        zh: "每回合只连一张牌。盖住对手的圆点(●)，同时别让人轻易盖住你的。",
        en: "Connect to one card per turn. Cover your opponents' dots(●) and keep your own out of reach.",
      },
    },
    sections: [
      {
        id: "cards",
        label: { zh: "卡牌", en: "Cards" },
        html: {
          zh:
            "<p>每人一副 18 张的牌，牌面印的颜色决定这张牌的圆点(●)归谁计分。牌背是牌面的镜像，翻面后左右两边的接口会互换。</p>"
            + "<p>牌边有四种接口图形：方块(□)、竖长方形、横长方形、三角形(△)。带圆点(●)的接口画成实心，空心接口没有圆点。</p>"
            + "<p>两个接口只要轮廓相同就能盖，圆点多少不用管。牌中央的数字和花色记号只用来认牌，不影响连接。</p>"
            + TACTA_HELP_FIGURE,
          en:
            "<p>Each player owns an 18-card deck. The colour printed on a card decides who scores its dots(●). The back is a mirror image of the front, so flipping swaps the left and right edge shapes.</p>"
            + "<p>Four edge shapes appear on the cards: square(□), tall rectangle, wide rectangle and triangle(△). A shape that carries dots(●) is drawn solid, an empty shape is hollow.</p>"
            + "<p>Two shapes connect whenever their outlines match. Their dot counts do not matter. The number and suit mark in the middle only identify the card.</p>"
            + TACTA_HELP_FIGURE,
        },
      },
      {
        id: "placing",
        label: { zh: "怎么落牌", en: "Placing a card" },
        html: {
          zh:
            "<ol><li>点牌堆顶牌或底牌，棋盘上会亮出这张牌能盖的接口。</li>"
            + "<li>点一个亮起的接口，半透明预览牌会落在那里。</li>"
            + "<li>用换姿态(↻)试别的转法，用翻面(⇋)换另一面，满意后点落牌(✓)。</li></ol>"
            + "<p>新牌必须把目标接口完整盖住，让下面那张牌的边线连成一体。每回合只能连一张牌。牌边可以轻轻相碰，但不能压到别的接口或圆点(●)。</p>"
            + "<p>如果顶牌和底牌都接不上任何接口，可以把牌放到棋盘外圈的空位上，单独开一组。</p>",
          en:
            "<ol><li>Tap the top or bottom card of your deck. Every board shape it can cover lights up.</li>"
            + "<li>Tap a lit shape and a translucent preview card snaps onto it.</li>"
            + "<li>Try other poses with Pose(↻), switch sides with Flip(⇋), then press Place(✓).</li></ol>"
            + "<p>The new card must cover the target shape completely so the outline of the card underneath keeps going. You connect to one card per turn. Card edges may touch a little, but they must never cover another shape or its dots(●).</p>"
            + "<p>If neither outer card can connect anywhere, place one on a free spot around the board instead.</p>",
        },
      },
      {
        id: "scoring",
        label: { zh: "计分", en: "Scoring" },
        html: {
          zh:
            "<p>牌全部打完就结束并计分。每个还看得见的圆点(●)算 1 分，归牌面印的颜色所有。被后打的牌压在下面的圆点(●)不算。</p>"
            + "<p>终局面板会列出每张牌还剩几个圆点(●)可见。所有人确认后才能再来一局。并列第一的人共享胜利。</p>",
          en:
            "<p>The game ends when every deck is empty. Each dot(●) that is still visible scores 1 point for the colour printed on its card. A dot(●) hidden under a later card does not count.</p>"
            + "<p>The final panel lists every card with its visible dots(●). Everyone confirms before Play Again unlocks. Tied leaders share the win.</p>",
        },
      },
      {
        id: "modes",
        label: { zh: "模式", en: "Modes" },
        html: {
          zh:
            "<table><thead><tr><th>模式</th><th>每人牌数</th><th>特点</th></tr></thead><tbody>"
            + "<tr><td>Standard</td><td>18 张</td><td>三套花色全部使用</td></tr>"
            + "<tr><td>Quick Round</td><td>6 或 12 张</td><td>只用一或两套花色，节奏更快</td></tr>"
            + "<tr><td>Limited Space</td><td>每轮 6 张</td><td>三轮各用一套花色，分数累计</td></tr>"
            + "<tr><td>Sabotage</td><td>12 张</td><td>两套花色，秘密选一套传给左手边，分数仍归印色</td></tr>"
            + "</tbody></table>",
          en:
            "<table><thead><tr><th>Mode</th><th>Cards each</th><th>Twist</th></tr></thead><tbody>"
            + "<tr><td>Standard</td><td>18</td><td>All three suits</td></tr>"
            + "<tr><td>Quick Round</td><td>6 or 12</td><td>Only one or two suits</td></tr>"
            + "<tr><td>Limited Space</td><td>6 per round</td><td>Three rounds, one suit each, scores add up</td></tr>"
            + "<tr><td>Sabotage</td><td>12</td><td>Two suits, secretly pass one suit left, dots still score for the printed colour</td></tr>"
            + "</tbody></table>",
        },
      },
    ],
  };

  const TACTA_EXPLANATIONS = {
    turn: {
      zh: "回合标记：显示现在轮到谁。轮到你时会变成绿色并写着 Your turn。",
      en: "Turn badge: shows whose turn it is. It turns green and says Your turn when you may act.",
    },
    mode: {
      zh: "模式标记：显示当前模式、轮次和本局用到的花色。Limited Space 共三轮，每轮换一套花色。",
      en: "Mode badge: shows the mode, the round and the suits in play. Limited Space runs three rounds with one suit each.",
    },
    board: {
      zh: "棋盘：所有打出的牌。彩色描边是牌面印色，牌边的图形是接口，实心接口上的圆点(●)是分数。",
      en: "Board: every card played so far. The coloured frame is the printed colour, the edge shapes are connectors, and the dots(●) on solid shapes are points.",
    },
    zoom: {
      zh: "缩放：加号和减号放大缩小，Fit 显示全图，1:1 按原始大小显示。放大后可以在棋盘内拖动。",
      en: "Zoom: plus and minus scale the board, Fit shows everything, 1:1 shows original size. Drag inside the board once it is zoomed in.",
    },
    place_bar: {
      zh: "落牌控件：对半透明预览牌做最后调整，或者确认落牌。",
      en: "Placement controls: adjust the translucent preview card or commit it.",
    },
    pose: {
      zh: "换姿态：同一个目标接口可能有多种旋转或接口组合，按一次换一种预览。",
      en: "Next pose: one target shape may accept several rotations or edge shapes. Press to cycle the preview.",
    },
    flip: {
      zh: "翻面：牌背是牌面的镜像，翻面后用另一组接口去匹配。",
      en: "Flip: the back mirrors the front, so the other face offers a different set of edge shapes.",
    },
    place: {
      zh: "落牌：把预览牌正式打到棋盘上。落牌后不能移动。",
      en: "Place: commit the preview card to the board. A placed card cannot be moved.",
    },
    cancel: {
      zh: "取消：放弃这次预览。点棋盘空白处或按 Esc 也能取消。",
      en: "Cancel: drop this preview. Tapping empty board space or pressing Esc does the same.",
    },
    overlay: {
      zh: "结算面板：显示本轮或终局得分。点 Dock 可以暂时收起，回到棋盘查看牌局。",
      en: "Results panel: shows round or final scores. Press Dock to tuck it away and inspect the board.",
    },
    hand: {
      zh: "可打的牌：你只能打牌堆最外面的两张牌之一，牌堆中间的顺序看不到。",
      en: "Playable cards: you may only play one of the two outermost cards. The order inside the deck stays hidden.",
    },
    hand_top: {
      zh: "牌堆顶牌：轮到你时点它，棋盘上会亮出它能盖的接口。",
      en: "Top of deck: tap it on your turn and the board lights up every shape it can cover.",
    },
    hand_bottom: {
      zh: "牌堆底牌：轮到你时点它，棋盘上会亮出它能盖的接口。只剩一张牌时底牌不显示。",
      en: "Bottom of deck: tap it on your turn and the board lights up every shape it can cover. It is hidden when one card is left.",
    },
    players: {
      zh: "玩家：颜色加形状符号用来区分玩家。分数是当前仍看得见的本色圆点(●)数，牌堆是剩余张数。",
      en: "Players: colour plus symbol identifies each player. Score counts visible dots(●) of that colour, deck is the cards left.",
    },
    log: {
      zh: "日志：按顺序记录每次落牌、盖住了谁的几个圆点(●)。",
      en: "Log: a running list of placements and how many dots(●) each one covered.",
    },
  };

  const els = {};
  let currentTactaView = null;
  let selection = null;
  let currentGroups = [];
  let zoomMode = "fit";
  let fitBox = null;
  let viewBox = null;
  let gesture = null;
  let suppressClick = false;
  let overlayDocked = false;
  let passSuit = null;
  let tipTimer = null;
  let lastRevisionKey = null;
  let panelShown = false;
  let submitting = false;
  let helpWidget = null;
  let hintWidget = null;
  let explainWidget = null;
  const dynamicExplainKeys = new Set();

  /* ------------------------------------------------------------ helpers */

  function byId(id) {
    return document.getElementById(id);
  }

  function collect() {
    [
      "tactaPanel", "tactaBoardWrap", "tactaBoardSvg", "tactaZoomBar",
      "tactaZoomInBtn", "tactaZoomOutBtn", "tactaFitBtn", "tactaOriginBtn",
      "tactaPlaceBar", "tactaPoseBtn", "tactaFlipBtn", "tactaPlaceBtn", "tactaCancelBtn",
      "tactaOverlay", "tactaOverlayTitle", "tactaOverlayDockBtn", "tactaOverlayBody",
      "tactaOverlayReady", "tactaOverlayActionBtn", "tactaOverlayCancelBtn",
      "tactaTurnBadge", "tactaModeBadge", "tactaHand", "tactaTopCardBtn", "tactaBottomCardBtn",
      "tactaHandHint", "tactaPlayers", "tactaLog", "tactaLogCount", "tactaLogList", "tactaTooltip",
      "tactaHeaderActions", "tactaHintBtn", "tactaHelpBtn", "tactaExplainBtn",
      "tactaConfigBox", "tactaModeSelect", "tactaSuitFieldset", "tactaConfigHint",
    ].forEach((id) => {
      els[id] = byId(id);
    });
    els.suitToggles = Array.from(document.querySelectorAll(".tacta-suit-toggle"));
  }

  function esc(value) {
    const table = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => table[ch]);
  }

  function span(className, text) {
    const node = document.createElement("span");
    node.className = className;
    node.textContent = text;
    return node;
  }

  function svgEl(tag, attributes) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attributes || {}).forEach((key) => node.setAttribute(key, String(attributes[key])));
    return node;
  }

  function capitalize(value) {
    const text = String(value || "");
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
  }

  function cardWidth(view) {
    return Number((view.card_size || {}).width || 100);
  }

  function cardHeight(view) {
    return Number((view.card_size || {}).height || 150);
  }

  function facePoint(view, point, face) {
    const x = Number(point[0]);
    const y = Number(point[1]);
    return face === "back" ? [cardWidth(view) - x, y] : [x, y];
  }

  function applyMatrix(matrix, point) {
    const a = Number(matrix[0]);
    const b = Number(matrix[1]);
    const c = Number(matrix[2]);
    const d = Number(matrix[3]);
    const tx = Number(matrix[4]);
    const ty = Number(matrix[5]);
    return [a * point[0] + c * point[1] + tx, b * point[0] + d * point[1] + ty];
  }

  function matrixAttr(matrix) {
    const values = (matrix || [1, 0, 0, 1, 0, 0]).map((value) => Number(value).toFixed(6));
    return "matrix(" + values.join(" ") + ")";
  }

  function pointsAttr(points) {
    return points.map((point) => Number(point[0]).toFixed(2) + "," + Number(point[1]).toFixed(2)).join(" ");
  }

  function cardCorners(view, matrix) {
    const w = cardWidth(view);
    const h = cardHeight(view);
    return [[0, 0], [w, 0], [w, h], [0, h]].map((point) => applyMatrix(matrix, point));
  }

  function boundsOf(points) {
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    return { minX: Math.min.apply(null, xs), minY: Math.min.apply(null, ys), maxX: Math.max.apply(null, xs), maxY: Math.max.apply(null, ys) };
  }

  function polygonCenter(points) {
    const sum = points.reduce((acc, point) => [acc[0] + point[0], acc[1] + point[1]], [0, 0]);
    return [sum[0] / points.length, sum[1] / points.length];
  }

  function playerById(view, playerId) {
    return (view.players || []).find((player) => player.player_id === playerId) || null;
  }

  function playerName(view, playerId) {
    const player = playerById(view, playerId);
    return player ? player.name || player.player_id : playerId || "-";
  }

  function templateById(view, templateId) {
    return (view.templates || []).find((item) => item.template_id === templateId) || null;
  }

  function placedById(view, cardId) {
    return (view.placed_cards || []).find((card) => card.card_id === cardId) || null;
  }

  function connectorOf(template, connectorId) {
    if (!template) return null;
    return (template.connectors || []).find((item) => item.connector_id === connectorId) || null;
  }

  function worldConnectorPolygon(view, card, connector) {
    const slot = (view.slots || {})[connector.slot];
    if (!slot) return [];
    return (slot.polygon || []).map((point) => applyMatrix(card.matrix, facePoint(view, point, card.face)));
  }

  function outerCard(view, deckEnd) {
    return (view.outer_cards || []).find((card) => card.deck_end === deckEnd) || null;
  }

  function isMyTurn() {
    const view = currentTactaView;
    return !!(view && view.phase === "playing" && view.current_turn === view.you);
  }

  function canAct(actionType) {
    const view = currentTactaView;
    return !!(view && (view.legal_actions || []).includes(actionType));
  }

  function canIsolate() {
    return canAct("place_isolated");
  }

  function sendGameAction(action) {
    if (typeof sendAction === "function") sendAction(action);
  }

  function resetDynamicExplanations() {
    dynamicExplainKeys.forEach((key) => {
      delete TACTA_EXPLANATIONS[key];
    });
    dynamicExplainKeys.clear();
  }

  function setDynamicExplanation(key, value) {
    TACTA_EXPLANATIONS[key] = value;
    dynamicExplainKeys.add(key);
  }

  /* ------------------------------------------------- room config (RC) */

  function updateTactaConfigControls() {
    collect();
    const mode = els.tactaModeSelect ? els.tactaModeSelect.value || "standard" : "standard";
    const needsSuits = mode === "quick" || mode === "sabotage";
    if (els.tactaSuitFieldset) els.tactaSuitFieldset.classList.toggle("hidden", !needsSuits);
    if (!els.tactaConfigHint) return;
    const selected = (els.suitToggles || []).filter((toggle) => toggle.checked).length;
    if (mode === "quick") {
      els.tactaConfigHint.textContent = "Choose 1 or 2 suits · " + selected * 6 + " cards per player.";
    } else if (mode === "sabotage") {
      els.tactaConfigHint.textContent = "Choose exactly 2 suits · each player secretly passes one full suit left.";
    } else if (mode === "limited_space") {
      els.tactaConfigHint.textContent = "Three rounds · one suit per round · 6 cards each.";
    } else {
      els.tactaConfigHint.textContent = "Each player uses all 18 cards.";
    }
  }

  function updateTactaConfigRow() {
    collect();
    const visible = !!(typeof currentRoomState !== "undefined" && currentRoomState && currentGameType === "tacta" && currentRoomState.status === "lobby");
    if (els.tactaConfigBox) {
      els.tactaConfigBox.classList.toggle("hidden", !visible);
      els.tactaConfigBox.setAttribute("aria-hidden", (!visible).toString());
    }
    updateTactaConfigControls();
    if (!currentTactaView) renderLobby();
  }

  function getTactaRoomConfig() {
    collect();
    const mode = els.tactaModeSelect ? els.tactaModeSelect.value || "standard" : "standard";
    const config = { mode: mode };
    if (mode === "quick" || mode === "sabotage") {
      const activeSuits = (els.suitToggles || []).filter((toggle) => toggle.checked).map((toggle) => toggle.value);
      const valid = mode === "quick" ? activeSuits.length === 1 || activeSuits.length === 2 : activeSuits.length === 2;
      if (!valid) {
        if (typeof log === "function") {
          log(mode === "quick" ? "TACTA Quick Round needs 1 or 2 suits" : "TACTA Sabotage needs exactly 2 suits");
        }
        return null;
      }
      config.active_suits = activeSuits;
    }
    return config;
  }

  /* ------------------------------------------------------- lobby state */

  function lobbyModeText() {
    const mode = els.tactaModeSelect ? els.tactaModeSelect.value || "standard" : "standard";
    let detail = "";
    if (mode === "quick" || mode === "sabotage") {
      const suits = (els.suitToggles || []).filter((toggle) => toggle.checked).map((toggle) => SUIT_SYMBOLS[toggle.value] || toggle.value);
      detail = suits.length ? " · " + suits.join(" + ") : "";
    }
    return (MODE_LABELS[mode] || "Standard") + detail;
  }

  // The shared shell shows the game panel while the room is still in the lobby,
  // so paint a calm waiting state instead of an empty board with placeholders.
  function renderLobby() {
    collect();
    if (currentTactaView) return;
    if (els.tactaTurnBadge) {
      els.tactaTurnBadge.textContent = "Lobby";
      els.tactaTurnBadge.classList.remove("is-you");
    }
    if (els.tactaModeBadge) els.tactaModeBadge.textContent = lobbyModeText();
    if (els.tactaHand) els.tactaHand.classList.add("hidden");
    if (els.tactaLog) els.tactaLog.classList.add("hidden");
    if (els.tactaZoomBar) els.tactaZoomBar.classList.add("hidden");
    if (els.tactaPlaceBar) els.tactaPlaceBar.classList.add("hidden");
    if (els.tactaOverlay) els.tactaOverlay.classList.add("hidden");
    if (els.tactaPlayers) els.tactaPlayers.replaceChildren();
    if (els.tactaHandHint) {
      els.tactaHandHint.textContent = "Waiting for the game to start. Add players and press Start in Room Control.";
      els.tactaHandHint.classList.remove("is-alert");
    }
    const svg = els.tactaBoardSvg;
    if (!svg) return;
    svg.replaceChildren();
    svg.classList.remove("is-zoomed");
    svg.setAttribute("viewBox", "-150 -90 300 180");
    const title = svgEl("text", { x: 0, y: -6, "text-anchor": "middle", class: "tacta-lobby-title" });
    title.textContent = "Waiting for the game to start";
    const sub = svgEl("text", { x: 0, y: 16, "text-anchor": "middle", class: "tacta-lobby-sub" });
    sub.textContent = "Choose the mode in Room Control, then press Start.";
    svg.append(title, sub);
  }

  /* ----------------------------------------------------- selection model */

  function candidatesFor(deckEnd, face) {
    return ((currentTactaView || {}).legal_placements || []).filter(
      (candidate) => candidate.deck_end === deckEnd && candidate.face === face
    );
  }

  function facesWithMoves(deckEnd) {
    return ["front", "back"].filter((face) => candidatesFor(deckEnd, face).length > 0);
  }

  function computeGroups() {
    const view = currentTactaView;
    const sel = selection;
    if (!view || !sel || !sel.deckEnd) return [];
    const map = new Map();
    candidatesFor(sel.deckEnd, sel.face).forEach((candidate) => {
      const key = candidate.target_card_id + "::" + candidate.target_connector_id;
      let group = map.get(key);
      if (!group) {
        group = { key: key, cardId: candidate.target_card_id, connectorId: candidate.target_connector_id, candidates: [], polygon: [], center: null, dots: 0 };
        map.set(key, group);
      }
      group.candidates.push(candidate);
    });
    const groups = Array.from(map.values());
    groups.forEach((group) => {
      group.candidates.sort((first, second) =>
        String(first.source_connector_id).localeCompare(String(second.source_connector_id))
        || Number(first.symmetry_index) - Number(second.symmetry_index));
      const card = placedById(view, group.cardId);
      const connector = connectorOf(card ? templateById(view, card.template_id) : null, group.connectorId);
      group.polygon = card && connector ? worldConnectorPolygon(view, card, connector) : [];
      group.center = group.polygon.length ? polygonCenter(group.polygon) : null;
      group.dots = Number(group.candidates[0].covered_dots || 0);
    });
    return groups.filter((group) => group.polygon.length && group.center);
  }

  function currentGhost() {
    const view = currentTactaView;
    const sel = selection;
    if (!view || !sel || !sel.deckEnd) return null;
    if (sel.targetKey) {
      const group = currentGroups.find((item) => item.key === sel.targetKey);
      if (!group || !group.candidates.length) return null;
      return group.candidates[sel.pose % group.candidates.length];
    }
    if (sel.slotId) {
      const slot = (view.isolated_slots || []).find((item) => item.isolated_slot_id === sel.slotId);
      if (!slot) return null;
      return { isolated: true, deck_end: sel.deckEnd, face: sel.face, matrix: slot.matrix, isolated_slot_id: slot.isolated_slot_id };
    }
    return null;
  }

  function syncSelection() {
    if (!selection || !currentTactaView || !isMyTurn()) {
      if (!isMyTurn()) selection = null;
    }
    currentGroups = computeGroups();
    if (selection && selection.targetKey && !currentGroups.some((group) => group.key === selection.targetKey)) {
      selection.targetKey = null;
      selection.pose = 0;
    }
  }

  function selectCard(deckEnd) {
    if (!isMyTurn() || !outerCard(currentTactaView, deckEnd)) return;
    if (selection && selection.deckEnd === deckEnd) {
      clearSelection();
      return;
    }
    const faces = facesWithMoves(deckEnd);
    selection = {
      deckEnd: deckEnd,
      face: faces.includes("front") ? "front" : faces[0] || "front",
      targetKey: null,
      pose: 0,
      slotId: null,
    };
    currentGroups = computeGroups();
    focusOnTargets();
    renderHand();
    renderBoard();
  }

  function clearSelection() {
    if (!selection) return;
    selection = null;
    currentGroups = [];
    renderHand();
    renderBoard();
  }

  function selectTarget(key) {
    if (!isMyTurn() || !selection || !selection.deckEnd) return;
    selection.targetKey = key;
    selection.slotId = null;
    selection.pose = 0;
    currentGroups = computeGroups();
    focusOnGhost();
    renderBoard();
    updateHandHint();
  }

  function selectSlot(slotId) {
    if (!isMyTurn() || !selection || !selection.deckEnd || !canIsolate()) return;
    selection.slotId = slotId;
    selection.targetKey = null;
    currentGroups = computeGroups();
    focusOnGhost();
    renderBoard();
    updateHandHint();
  }

  function cyclePose() {
    if (!selection || !selection.targetKey) return;
    const group = currentGroups.find((item) => item.key === selection.targetKey);
    if (!group || group.candidates.length < 2) return;
    selection.pose = (selection.pose + 1) % group.candidates.length;
    focusOnGhost();
    renderBoard();
  }

  function flipSelection() {
    if (!selection || !selection.deckEnd) return;
    const previousKey = selection.targetKey;
    selection.face = selection.face === "front" ? "back" : "front";
    selection.pose = 0;
    currentGroups = computeGroups();
    if (!previousKey || !currentGroups.some((group) => group.key === previousKey)) selection.targetKey = null;
    focusOnGhost();
    renderHand();
    renderBoard();
    updateHandHint();
  }

  function submitPlacement() {
    const view = currentTactaView;
    const ghost = currentGhost();
    if (!view || !ghost || submitting) return;
    submitting = true;
    if (ghost.isolated) {
      sendGameAction({
        type: "place_isolated",
        deck_end: ghost.deck_end,
        face: ghost.face,
        isolated_slot_id: ghost.isolated_slot_id,
        board_revision: view.board_revision,
      });
    } else {
      sendGameAction({
        type: "place_card",
        deck_end: ghost.deck_end,
        face: ghost.face,
        source_connector_id: ghost.source_connector_id,
        target_card_id: ghost.target_card_id,
        target_connector_id: ghost.target_connector_id,
        symmetry_index: ghost.symmetry_index,
        board_revision: view.board_revision,
      });
    }
    renderBoard();
  }

  /* ------------------------------------------------------------- board */

  function cardTipText(view, card) {
    if (card.template_id === "start") return "Starting card · no dots";
    const owner = COLOR_NAMES[card.owner_color] || "Neutral";
    const visible = Number(card.visible_dots || 0);
    const total = Number(card.total_dots || 0);
    return owner + " " + (SUIT_SYMBOLS[card.suit] || "") + card.value + " · " + visible + "/" + total + " dots visible";
  }

  function cardExplainText(view, card) {
    if (card.template_id === "start") {
      return {
        zh: "起始牌：所有牌都从这张牌周围的接口开始连接。它没有圆点(●)，不参与计分。",
        en: "Starting card: every first placement connects to one of its shapes. It carries no dots(●) and scores nothing.",
      };
    }
    const owner = COLOR_NAMES[card.owner_color] || "Neutral";
    const visible = Number(card.visible_dots || 0);
    const total = Number(card.total_dots || 0);
    const hidden = total - visible;
    const by = playerName(view, card.played_by);
    return {
      zh: owner + " 色的 " + (SUIT_SYMBOLS[card.suit] || "") + card.value + "：牌面共 " + total + " 个圆点(●)，现在看得见 " + visible + " 个"
        + (hidden > 0 ? "，被盖住 " + hidden + " 个" : "") + "。由 " + by + " 打出。",
      en: owner + " " + (SUIT_SYMBOLS[card.suit] || "") + card.value + ": " + total + " dots(●) printed, " + visible + " still visible"
        + (hidden > 0 ? ", " + hidden + " covered" : "") + ". Played by " + by + ".",
    };
  }

  function buildCardGroup(view, card, options) {
    const opts = options || {};
    const template = templateById(view, card.template_id);
    const width = cardWidth(view);
    const height = cardHeight(view);
    const isStart = card.template_id === "start";
    const color = isStart ? "#e2e8f0" : COLOR_VALUES[card.owner_color] || "#cbd5e1";
    const group = svgEl("g", {
      class: "tacta-card" + (opts.ghost ? " is-ghost" : "") + (opts.last ? " is-last" : "") + (isStart ? " is-start" : ""),
      transform: matrixAttr(card.matrix),
    });
    if (!opts.ghost && !opts.mini && card.card_id) {
      group.setAttribute("data-tacta-card", card.card_id);
      group.setAttribute("data-tacta-tip", cardTipText(view, card));
      const key = "card:" + card.card_id;
      group.setAttribute("data-tacta-explain", key);
      setDynamicExplanation(key, cardExplainText(view, card));
    }
    group.appendChild(svgEl("rect", {
      class: "tacta-card-body",
      x: 0,
      y: 0,
      width: width,
      height: height,
      rx: 2,
      fill: isStart ? "#1e293b" : "#0b1220",
      stroke: color,
      "stroke-width": isStart ? 2.5 : 2.2,
    }));
    (template ? template.connectors : []).forEach((connector) => {
      const slot = (view.slots || {})[connector.slot];
      if (!slot) return;
      const covered = !!(card.covered_connectors && card.covered_connectors[connector.connector_id]);
      const polygon = (slot.polygon || []).map((point) => facePoint(view, point, card.face));
      group.appendChild(svgEl("polygon", {
        class: "tacta-shape" + (covered ? " is-covered" : ""),
        points: pointsAttr(polygon),
        fill: color,
        "fill-opacity": Number(connector.dots || 0) > 0 ? 0.34 : 0.1,
        stroke: color,
        "stroke-width": 1.6,
      }));
      (slot.dot_positions || []).slice(0, Number(connector.dots || 0)).forEach((point) => {
        const dot = facePoint(view, point, card.face);
        group.appendChild(svgEl("circle", {
          class: "tacta-dot",
          cx: dot[0].toFixed(2),
          cy: dot[1].toFixed(2),
          r: 3.1,
          fill: color,
          stroke: "#f8fafc",
          "stroke-width": 0.6,
        }));
      });
    });
    const label = svgEl("text", {
      class: "tacta-card-label" + (isStart ? " is-start" : ""),
      x: width / 2,
      y: height / 2,
      "text-anchor": "middle",
      "dominant-baseline": "central",
    });
    label.textContent = isStart ? "START" : (SUIT_SYMBOLS[template ? template.suit : ""] || "") + String(template ? template.value : "");
    group.appendChild(label);
    if (!opts.mini) {
      group.appendChild(svgEl("rect", { class: "tacta-explain-ring", x: -3, y: -3, width: width + 6, height: height + 6 }));
    }
    return group;
  }

  function buildTarget(view, group) {
    const selected = !!(selection && selection.targetKey === group.key);
    const node = svgEl("polygon", {
      class: "tacta-target" + (selected ? " is-selected" : ""),
      points: pointsAttr(group.polygon),
      "data-tacta-target": group.key,
      "data-tacta-explain": "target:" + group.key,
      tabindex: 0,
      role: "button",
      "aria-label": "Target shape, covers " + group.dots + " dots",
    });
    setDynamicExplanation("target:" + group.key, {
      zh: "目标接口：把选中的牌完整盖在这个接口上，会遮住这里的 " + group.dots + " 个圆点(●)。",
      en: "Target shape: cover it completely with the selected card. This hides " + group.dots + " dots(●) here.",
    });
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectTarget(group.key);
      }
    });
    return node;
  }

  function buildSlot(view, slot) {
    const corners = cardCorners(view, slot.matrix);
    const selected = !!(selection && selection.slotId === slot.isolated_slot_id);
    const node = svgEl("polygon", {
      class: "tacta-slot" + (selected ? " is-selected" : ""),
      points: pointsAttr(corners),
      "data-tacta-slot": slot.isolated_slot_id,
      "data-tacta-explain": "slot",
      tabindex: 0,
      role: "button",
      "aria-label": "Free spot away from every card",
    });
    TACTA_EXPLANATIONS.slot = {
      zh: "空位：顶牌和底牌都接不上任何接口时，可以把牌单独放在这里，不能碰到别的牌。",
      en: "Free spot: when neither outer card can connect, place a card here without touching any other card.",
    };
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectSlot(slot.isolated_slot_id);
      }
    });
    return node;
  }

  function renderBoard() {
    const view = currentTactaView;
    const svg = els.tactaBoardSvg;
    if (!svg) return;
    svg.replaceChildren();
    if (!view) {
      hidePlaceBar();
      return;
    }
    currentGroups = computeGroups();
    const cardsLayer = svgEl("g", { class: "tacta-layer-cards" });
    const targetsLayer = svgEl("g", { class: "tacta-layer-targets" });
    const ghostLayer = svgEl("g", { class: "tacta-layer-ghost" });
    const placed = (view.placed_cards || []).slice().sort((first, second) => Number(first.z_index || 0) - Number(second.z_index || 0));
    const lastCard = placed.length ? placed[placed.length - 1] : null;
    placed.forEach((card) => {
      cardsLayer.appendChild(buildCardGroup(view, card, { last: !!(lastCard && lastCard.card_id === card.card_id) }));
    });
    if (canIsolate() && selection && selection.deckEnd) {
      (view.isolated_slots || []).forEach((slot) => targetsLayer.appendChild(buildSlot(view, slot)));
    }
    currentGroups.forEach((group) => targetsLayer.appendChild(buildTarget(view, group)));
    const ghost = currentGhost();
    if (ghost) {
      const outer = outerCard(view, ghost.deck_end);
      if (outer) {
        ghostLayer.appendChild(buildCardGroup(
          view,
          Object.assign({}, outer, { face: ghost.face, matrix: ghost.matrix, covered_connectors: {}, card_id: null }),
          { ghost: true }
        ));
      }
    }
    svg.appendChild(cardsLayer);
    svg.appendChild(targetsLayer);
    svg.appendChild(ghostLayer);
    updateViewBox();
    positionPlaceBar();
  }

  function computeFitBox() {
    const view = currentTactaView;
    const points = [];
    (view.placed_cards || []).forEach((card) => points.push.apply(points, cardCorners(view, card.matrix)));
    if (canIsolate() && selection && selection.deckEnd) {
      (view.isolated_slots || []).forEach((slot) => points.push.apply(points, cardCorners(view, slot.matrix)));
    }
    const ghost = currentGhost();
    if (ghost) points.push.apply(points, cardCorners(view, ghost.matrix));
    const svg = els.tactaBoardSvg;
    const rect = svg ? svg.getBoundingClientRect() : { width: 0, height: 0 };
    const aspect = rect.height > 0 ? rect.width / rect.height : 1.5;
    if (!points.length) return [-150 * aspect, -200, 300 * aspect, 400];
    const bounds = boundsOf(points);
    const pad = 34;
    let x = bounds.minX - pad;
    let y = bounds.minY - pad;
    let w = bounds.maxX - bounds.minX + pad * 2;
    let h = bounds.maxY - bounds.minY + pad * 2;
    if (w / h < aspect) {
      const nextW = h * aspect;
      x -= (nextW - w) / 2;
      w = nextW;
    } else {
      const nextH = w / aspect;
      y -= (nextH - h) / 2;
      h = nextH;
    }
    // Keep a band free at the top so shapes never sit under the zoom bar.
    const scale = rect.width > 0 ? rect.width / w : 1;
    const band = 46 / (scale || 1);
    return [x, y - band, w, h + band];
  }

  function updateViewBox() {
    fitBox = computeFitBox();
    if (zoomMode === "fit" || !viewBox) viewBox = fitBox.slice();
    applyViewBox();
  }

  function applyViewBox() {
    const svg = els.tactaBoardSvg;
    if (!svg || !viewBox) return;
    svg.setAttribute("viewBox", viewBox.map((value) => Number(value).toFixed(2)).join(" "));
    svg.classList.toggle("is-zoomed", isZoomed());
  }

  function isZoomed() {
    return !!(zoomMode === "manual" && viewBox && fitBox && viewBox[2] < fitBox[2] * 0.985);
  }

  function currentScale() {
    const svg = els.tactaBoardSvg;
    const rect = svg ? svg.getBoundingClientRect() : { width: 0, height: 0 };
    if (!rect.width || !rect.height || !viewBox) return 1;
    return Math.min(rect.width / viewBox[2], rect.height / viewBox[3]);
  }

  function clientToWorld(clientX, clientY) {
    const svg = els.tactaBoardSvg;
    const ctm = svg ? svg.getScreenCTM() : null;
    if (!ctm) return null;
    const inverse = ctm.inverse();
    return [inverse.a * clientX + inverse.c * clientY + inverse.e, inverse.b * clientX + inverse.d * clientY + inverse.f];
  }

  function worldToScreen(point) {
    const svg = els.tactaBoardSvg;
    const ctm = svg ? svg.getScreenCTM() : null;
    if (!ctm) return null;
    return { x: ctm.a * point[0] + ctm.c * point[1] + ctm.e, y: ctm.b * point[0] + ctm.d * point[1] + ctm.f };
  }

  function zoomAt(factor, clientX, clientY) {
    const base = viewBox || fitBox;
    const svg = els.tactaBoardSvg;
    if (!base || !svg) return;
    const world = clientToWorld(clientX, clientY) || [base[0] + base[2] / 2, base[1] + base[3] / 2];
    const ratioX = (world[0] - base[0]) / base[2];
    const ratioY = (world[1] - base[1]) / base[3];
    const maxWidth = (fitBox ? fitBox[2] : base[2]) * 1.5;
    const nextW = Math.min(maxWidth, Math.max(MIN_VIEW_WIDTH, base[2] * factor));
    const nextH = nextW * (base[3] / base[2]);
    viewBox = [world[0] - nextW * ratioX, world[1] - nextH * ratioY, nextW, nextH];
    zoomMode = "manual";
    applyViewBox();
    positionPlaceBar();
  }

  function zoomFromCenter(factor) {
    const svg = els.tactaBoardSvg;
    const rect = svg ? svg.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
    zoomAt(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  function setFitView() {
    zoomMode = "fit";
    viewBox = null;
    updateViewBox();
    positionPlaceBar();
  }

  function setOriginView() {
    const svg = els.tactaBoardSvg;
    const base = viewBox || fitBox;
    const rect = svg ? svg.getBoundingClientRect() : { width: 0, height: 0 };
    if (!base || !rect.width || !rect.height) return;
    const w = Math.max(MIN_VIEW_WIDTH, rect.width);
    const h = w * (rect.height / rect.width);
    const cx = base[0] + base[2] / 2;
    const cy = base[1] + base[3] / 2;
    viewBox = [cx - w / 2, cy - h / 2, w, h];
    zoomMode = "manual";
    applyViewBox();
    positionPlaceBar();
  }

  function focusOnGhost() {
    const ghost = currentGhost();
    const svg = els.tactaBoardSvg;
    if (!ghost || !svg || !currentTactaView) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const wantH = cardHeight(currentTactaView) * 2.6;
    if (currentScale() >= (rect.height / wantH) * 0.98) return;
    const bounds = boundsOf(cardCorners(currentTactaView, ghost.matrix));
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const h = wantH;
    const w = h * (rect.width / rect.height);
    viewBox = [cx - w / 2, cy - h / 2, w, h];
    zoomMode = "manual";
    applyViewBox();
  }

  function focusOnTargets() {
    const svg = els.tactaBoardSvg;
    if (!svg || !currentGroups.length) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (currentScale() >= 0.42) return;
    const bounds = boundsOf(currentGroups.map((group) => group.center));
    const pad = 75;
    const aspect = rect.width / rect.height;
    let w = bounds.maxX - bounds.minX + pad * 2;
    let h = bounds.maxY - bounds.minY + pad * 2;
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    w = Math.max(w, MIN_VIEW_WIDTH);
    h = w / aspect;
    if (fitBox && w >= fitBox[2] * 0.97) return;
    const band = 46 / ((rect.width / w) || 1);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    viewBox = [cx - w / 2, cy - h / 2 - band, w, h + band];
    zoomMode = "manual";
    applyViewBox();
  }

  function hidePlaceBar() {
    if (els.tactaPlaceBar) els.tactaPlaceBar.classList.add("hidden");
  }

  function positionPlaceBar() {
    const bar = els.tactaPlaceBar;
    const wrap = els.tactaBoardWrap;
    const ghost = currentGhost();
    if (!bar || !wrap) return;
    const group = selection && selection.targetKey ? currentGroups.find((item) => item.key === selection.targetKey) : null;
    if (els.tactaPoseBtn) {
      const count = group ? group.candidates.length : 0;
      els.tactaPoseBtn.classList.toggle("hidden", count < 2);
      if (count > 1) {
        const index = (selection.pose % count) + 1;
        els.tactaPoseBtn.textContent = "↻ " + index + "/" + count;
        els.tactaPoseBtn.setAttribute("aria-label", "Next pose (" + index + " of " + count + ")");
      }
    }
    if (els.tactaPlaceBtn) els.tactaPlaceBtn.disabled = submitting;
    if (!ghost || !currentTactaView) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const wrapRect = wrap.getBoundingClientRect();
    const points = cardCorners(currentTactaView, ghost.matrix).map(worldToScreen).filter(Boolean);
    if (!points.length || !wrapRect.width) return;
    const minX = Math.min.apply(null, points.map((point) => point.x));
    const maxX = Math.max.apply(null, points.map((point) => point.x));
    const minY = Math.min.apply(null, points.map((point) => point.y));
    const maxY = Math.max.apply(null, points.map((point) => point.y));
    const barW = bar.offsetWidth || 170;
    const barH = bar.offsetHeight || 40;
    let left = (minX + maxX) / 2 - wrapRect.left;
    let top = maxY - wrapRect.top + 8;
    if (top + barH > wrapRect.height - 4) top = minY - wrapRect.top - barH - 8;
    left = Math.min(Math.max(left, barW / 2 + 4), Math.max(barW / 2 + 4, wrapRect.width - barW / 2 - 4));
    top = Math.min(Math.max(top, 4), Math.max(4, wrapRect.height - barH - 4));
    bar.style.left = left.toFixed(1) + "px";
    bar.style.top = top.toFixed(1) + "px";
  }

  /* ------------------------------------------------- taps, drag, wheel */

  function nearestGroupAt(clientX, clientY) {
    let best = null;
    let bestDistance = TARGET_TAP_RADIUS;
    currentGroups.forEach((group) => {
      const screen = worldToScreen(group.center);
      if (!screen) return;
      const distance = Math.hypot(screen.x - clientX, screen.y - clientY);
      if (distance < bestDistance) {
        best = group;
        bestDistance = distance;
      }
    });
    return best;
  }

  function nearestSlotAt(clientX, clientY) {
    const view = currentTactaView;
    if (!view || !canIsolate() || !selection || !selection.deckEnd) return null;
    let best = null;
    let bestDistance = TARGET_TAP_RADIUS;
    (view.isolated_slots || []).forEach((slot) => {
      const screen = worldToScreen(polygonCenter(cardCorners(view, slot.matrix)));
      if (!screen) return;
      const distance = Math.hypot(screen.x - clientX, screen.y - clientY);
      if (distance < bestDistance) {
        best = slot;
        bestDistance = distance;
      }
    });
    return best;
  }

  function handleBoardTap(event, downTarget) {
    if (!currentTactaView) return;
    const origin = downTarget && downTarget.closest ? downTarget : event.target;
    const directTarget = origin && origin.closest ? origin.closest("[data-tacta-target]") : null;
    if (directTarget) {
      selectTarget(directTarget.getAttribute("data-tacta-target"));
      return;
    }
    const directSlot = origin && origin.closest ? origin.closest("[data-tacta-slot]") : null;
    if (directSlot) {
      selectSlot(directSlot.getAttribute("data-tacta-slot"));
      return;
    }
    const group = nearestGroupAt(event.clientX, event.clientY);
    if (group) {
      selectTarget(group.key);
      return;
    }
    const slot = nearestSlotAt(event.clientX, event.clientY);
    if (slot) {
      selectSlot(slot.isolated_slot_id);
      return;
    }
    const cardNode = origin && origin.closest ? origin.closest("[data-tacta-card]") : null;
    if (cardNode) {
      showTipForNode(cardNode, TIP_MS);
      return;
    }
    clearSelection();
  }

  function onBoardPointerDown(event) {
    if (!event.isPrimary || (event.button !== undefined && event.button !== 0)) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, pan: null, downTarget: event.target };
    if (isZoomed()) {
      gesture.pan = { start: viewBox.slice() };
      try {
        els.tactaBoardSvg.setPointerCapture(event.pointerId);
      } catch (error) {
        /* capture is best effort */
      }
    }
  }

  function onBoardPointerMove(event) {
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) > TAP_SLOP) gesture.moved = true;
    if (gesture.pan && gesture.moved) {
      const svg = els.tactaBoardSvg;
      const rect = svg.getBoundingClientRect();
      const start = gesture.pan.start;
      const scaleX = start[2] / (rect.width || 1);
      const scaleY = start[3] / (rect.height || 1);
      viewBox = [start[0] - dx * scaleX, start[1] - dy * scaleY, start[2], start[3]];
      svg.classList.add("is-panning");
      applyViewBox();
    }
  }

  function endBoardGesture(event, outside) {
    if (!gesture) return;
    const active = gesture;
    gesture = null;
    const svg = els.tactaBoardSvg;
    if (svg) {
      svg.classList.remove("is-panning");
      if (active.pan) {
        try {
          svg.releasePointerCapture(active.id);
        } catch (error) {
          /* already released */
        }
      }
    }
    if (outside || !event || event.type !== "pointerup") return;
    if (active.moved) {
      suppressClick = true;
      return;
    }
    handleBoardTap(event, active.downTarget);
  }

  /* ----------------------------------------------------------- tooltip */

  function hideTip() {
    if (tipTimer) {
      clearTimeout(tipTimer);
      tipTimer = null;
    }
    if (els.tactaTooltip) els.tactaTooltip.classList.add("hidden");
  }

  function showTipForNode(node, duration) {
    const tip = els.tactaTooltip;
    const text = node ? node.getAttribute("data-tacta-tip") : "";
    if (!tip || !text) return;
    tip.textContent = text;
    tip.classList.remove("hidden");
    const rect = node.getBoundingClientRect();
    const width = tip.offsetWidth || 180;
    const height = tip.offsetHeight || 30;
    let left = rect.left + rect.width / 2 - width / 2;
    let top = rect.top - height - 8;
    if (top < 4) top = rect.bottom + 8;
    left = Math.min(Math.max(left, 4), Math.max(4, window.innerWidth - width - 4));
    tip.style.left = left.toFixed(1) + "px";
    tip.style.top = top.toFixed(1) + "px";
    if (tipTimer) clearTimeout(tipTimer);
    if (duration) tipTimer = setTimeout(hideTip, duration);
  }

  function tipNodeFrom(event) {
    const node = event.target && event.target.closest ? event.target.closest("[data-tacta-tip]") : null;
    if (!node || !els.tactaPanel || !els.tactaPanel.contains(node)) return null;
    return node;
  }

  /* -------------------------------------------------------- hand, side */

  function handExplainText(view, card, deckEnd) {
    const position = deckEnd === "top" ? { zh: "牌堆顶牌", en: "Top of deck" } : { zh: "牌堆底牌", en: "Bottom of deck" };
    const owner = COLOR_NAMES[card.owner_color] || "Neutral";
    return {
      zh: position.zh + "：" + owner + " 色 " + (SUIT_SYMBOLS[card.suit] || "") + card.value + "，牌面共 " + card.value + " 个圆点(●)。轮到你时点它，棋盘上会亮出它能盖的接口。",
      en: position.en + ": " + owner + " " + (SUIT_SYMBOLS[card.suit] || "") + card.value + " with " + card.value + " dots(●). Tap it on your turn to light up every shape it can cover.",
    };
  }

  function renderHand() {
    const view = currentTactaView;
    if (!view || !els.tactaTopCardBtn) return;
    const myTurn = isMyTurn();
    [["top", els.tactaTopCardBtn], ["bottom", els.tactaBottomCardBtn]].forEach((entry) => {
      const deckEnd = entry[0];
      const button = entry[1];
      const card = outerCard(view, deckEnd);
      button.classList.toggle("hidden", !card);
      if (!card) {
        button.replaceChildren();
        return;
      }
      const selected = !!(selection && selection.deckEnd === deckEnd);
      const face = selected ? selection.face : "front";
      button.disabled = !myTurn;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", selected ? "true" : "false");
      button.style.setProperty("--tacta-card-color", COLOR_VALUES[card.owner_color] || "#94a3b8");
      const mini = svgEl("svg", {
        class: "tacta-outer-svg",
        viewBox: "0 0 " + cardWidth(view) + " " + cardHeight(view),
        preserveAspectRatio: "xMidYMid meet",
        "aria-hidden": "true",
        focusable: "false",
      });
      mini.appendChild(buildCardGroup(
        view,
        Object.assign({}, card, { face: face, matrix: [1, 0, 0, 1, 0, 0], covered_connectors: {}, card_id: null }),
        { mini: true }
      ));
      button.replaceChildren(
        mini,
        span("tacta-outer-label", deckEnd === "top" ? "Top of deck" : "Bottom of deck"),
        span("tacta-outer-id", (SUIT_SYMBOLS[card.suit] || "") + " " + card.value),
        span("tacta-outer-meta", "● " + card.value + (selected ? " · " + face : ""))
      );
      button.setAttribute(
        "aria-label",
        (deckEnd === "top" ? "Top" : "Bottom") + " of deck: " + card.suit + " " + card.value + ", " + card.value + " dots"
      );
      TACTA_EXPLANATIONS[deckEnd === "top" ? "hand_top" : "hand_bottom"] = handExplainText(view, card, deckEnd);
    });
    updateHandHint();
  }

  function updateHandHint() {
    const view = currentTactaView;
    const hint = els.tactaHandHint;
    if (!hint || !view) return;
    let text = "";
    let alert = false;
    if (view.phase === "sabotage_choose") {
      text = view.your_pass_suit ? "Waiting for the other players to choose." : "Choose a suit to pass left.";
    } else if (view.phase === "round_summary") {
      text = "Review the round, then press Next Round.";
    } else if (view.phase === "final_review") {
      text = "Check the scoring panel and confirm.";
    } else if (view.phase === "game_over") {
      text = "Game over. Use Play Again in Room Control.";
    } else if (!isMyTurn()) {
      text = "Waiting for " + playerName(view, view.current_turn) + ".";
    } else if (!selection || !selection.deckEnd) {
      text = "Your turn: tap the top or bottom card of your deck.";
    } else if (canIsolate() && !currentGroups.length) {
      text = selection.slotId ? "Check the preview, then press Place." : "No connection is possible. Tap a dashed spot around the board.";
    } else if (!currentGroups.length) {
      text = "No legal shape for this card. Try the other end of the deck.";
      alert = true;
    } else if (!selection.targetKey) {
      text = "Tap a glowing shape on the board.";
    } else {
      text = "Check the preview, then press Place.";
    }
    hint.textContent = text;
    hint.classList.toggle("is-alert", alert);
  }

  function renderPlayers() {
    const view = currentTactaView;
    const box = els.tactaPlayers;
    if (!view || !box) return;
    const chips = (view.players || []).map((player) => {
      const chip = document.createElement("div");
      chip.className = "tacta-player"
        + (player.player_id === view.current_turn && view.phase === "playing" ? " is-current" : "")
        + (player.player_id === view.you ? " is-self" : "");
      chip.style.setProperty("--tacta-player-color", COLOR_VALUES[player.color] || "#94a3b8");
      chip.setAttribute("data-tacta-explain", "player:" + player.player_id);
      const scoreText = view.mode === "limited_space"
        ? "round " + player.score + " · total " + player.cumulative_score
        : "● " + player.score;
      chip.setAttribute("data-tacta-tip", (player.name || player.player_id) + " · " + scoreText + " · deck " + player.deck_count);
      const swatch = span("tacta-player-swatch", player.symbol || "");
      swatch.setAttribute("aria-hidden", "true");
      const name = span("tacta-player-name", (player.name || player.player_id) + (player.player_id === view.you ? " (you)" : ""));
      const meta = span("tacta-player-meta", scoreText + " · deck " + player.deck_count);
      chip.append(swatch, name, meta);
      setDynamicExplanation("player:" + player.player_id, {
        zh: (player.name || player.player_id) + "：颜色 " + (COLOR_NAMES[player.color] || player.color) + "，符号 " + (player.symbol || "") + "。当前可见圆点(●) " + player.score + " 分，牌堆还剩 " + player.deck_count + " 张。",
        en: (player.name || player.player_id) + ": colour " + (COLOR_NAMES[player.color] || player.color) + ", symbol " + (player.symbol || "") + ". " + player.score + " visible dots(●) now, " + player.deck_count + " cards left.",
      });
      return chip;
    });
    box.replaceChildren.apply(box, chips);
  }

  function logLine(view, entry) {
    const who = playerName(view, entry.player_id);
    const card = (SUIT_SYMBOLS[entry.suit] || "") + entry.value;
    if (entry.isolated) return who + " placed " + card + " away from the board";
    const target = entry.target_owner_color ? COLOR_NAMES[entry.target_owner_color] || entry.target_owner_color : "the start card";
    const dots = Number(entry.covered_dots || 0);
    return who + " played " + card + " on " + target + (dots ? ", covering " + dots + " dot" + (dots === 1 ? "" : "s") : "");
  }

  function renderLog() {
    const view = currentTactaView;
    if (!view || !els.tactaLogList) return;
    const entries = (view.log || []).slice(-40).reverse();
    if (els.tactaLogCount) els.tactaLogCount.textContent = (view.log || []).length ? "(" + (view.log || []).length + ")" : "";
    const items = entries.map((entry) => {
      const item = document.createElement("li");
      item.textContent = logLine(view, entry);
      return item;
    });
    els.tactaLogList.replaceChildren.apply(els.tactaLogList, items);
  }

  function renderStatus() {
    const view = currentTactaView;
    if (!view) return;
    const you = view.phase === "playing" && view.current_turn === view.you;
    let text = "";
    if (view.phase === "sabotage_choose") {
      text = view.your_pass_suit ? "Suit chosen · waiting for others" : "Choose a suit to pass left";
    } else if (view.phase === "round_summary") {
      text = "Round complete";
    } else if (view.phase === "final_review") {
      text = "Final scoring · confirm your result";
    } else if (view.phase === "game_over") {
      text = "Game over";
    } else if (you) {
      text = "Your turn";
    } else {
      text = "Waiting for " + playerName(view, view.current_turn);
    }
    if (els.tactaTurnBadge) {
      els.tactaTurnBadge.textContent = text;
      els.tactaTurnBadge.classList.toggle("is-you", you);
    }
    if (els.tactaModeBadge) {
      let detail = "";
      if (view.mode === "limited_space") {
        detail = "Round " + view.round + "/3 · " + (view.suit_schedule || []).map((suit) => SUIT_SYMBOLS[suit] || suit).join(" → ");
      } else if (view.mode === "quick" || view.mode === "sabotage") {
        detail = (view.active_suits || []).map((suit) => SUIT_SYMBOLS[suit] || suit).join(" + ");
      }
      els.tactaModeBadge.textContent = (MODE_LABELS[view.mode] || view.mode) + (detail ? " · " + detail : "");
    }
  }

  /* ---------------------------------------------------------- overlays */

  function roundSummaryHtml(view) {
    const summary = view.last_round_summary || {};
    const rows = (view.players || []).map((player) => {
      const round = (summary.scores || {})[player.player_id] != null ? summary.scores[player.player_id] : player.score;
      const total = (summary.cumulative_scores || {})[player.player_id] != null ? summary.cumulative_scores[player.player_id] : player.cumulative_score;
      return "<tr><td>" + esc((player.symbol || "") + " " + (player.name || player.player_id)) + "</td><td class=\"num\">"
        + esc(round) + "</td><td class=\"num\"><b>" + esc(total) + "</b></td></tr>";
    }).join("");
    return "<table class=\"tacta-standings\"><thead><tr><th>Player</th><th class=\"num\">This round</th><th class=\"num\">Total</th></tr></thead><tbody>"
      + rows + "</tbody></table>"
      + "<p>Only visible dots count. The board clears when everyone presses Next Round.</p>";
  }

  function finalHtml(view) {
    const results = view.final_results;
    if (!results) return "";
    const rounds = results.rounds || [];
    const head = "<tr><th>#</th><th>Player</th>"
      + rounds.map((round) => "<th class=\"num\">R" + esc(round.round) + "</th>").join("")
      + "<th class=\"num\">Total</th></tr>";
    const rows = (results.standings || []).map((standing) =>
      "<tr><td>" + esc(standing.rank) + "</td><td>" + esc((standing.symbol || "") + " " + standing.name) + "</td>"
      + (standing.round_scores || []).map((score) => "<td class=\"num\">" + esc(score) + "</td>").join("")
      + "<td class=\"num\"><b>" + esc(standing.score) + "</b></td></tr>").join("");
    const details = (results.standings || []).map((standing) => {
      const cards = (standing.cards || []).map((card) =>
        "<li class=\"" + (card.visible < card.total ? "has-hidden" : "") + "\">"
        + esc((SUIT_SYMBOLS[card.suit] || "") + card.value + " " + card.visible + "/" + card.total) + "</li>").join("");
      return "<details class=\"tacta-player-details\" data-player=\"" + esc(standing.player_id) + "\""
        + (standing.rank === 1 ? " open" : "") + "><summary>"
        + esc((standing.symbol || "") + " " + standing.name + " — " + standing.score + " pts from " + (standing.cards || []).length + " cards")
        + "</summary><ul class=\"tacta-card-report\">" + cards + "</ul></details>";
    }).join("");
    const winners = (results.winner || []).map((playerId) => playerName(view, playerId)).join(", ");
    return "<p class=\"tacta-winner\">Winner: <b>" + esc(winners || "-") + "</b></p>"
      + "<table class=\"tacta-standings\"><thead>" + head + "</thead><tbody>" + rows + "</tbody></table>"
      + "<p>Each chip below is one card with its visible dots out of its printed dots.</p>" + details;
  }

  function sabotageHtml(view) {
    if (view.your_pass_suit) {
      return "<p>You passed " + esc((SUIT_SYMBOLS[view.your_pass_suit] || "") + " " + view.your_pass_suit)
        + ". The round starts when everyone has chosen.</p>";
    }
    const buttons = (view.active_suits || []).map((suit) => {
      const key = "sabotage:" + suit;
      setDynamicExplanation(key, {
        zh: "把整套 " + (SUIT_SYMBOLS[suit] || "") + " " + suit + " 花色的牌传给左手边玩家。你留下的那套由你自己打。",
        en: "Pass every " + (SUIT_SYMBOLS[suit] || "") + " " + suit + " card to the player on your left. You keep the other suit.",
      });
      return "<button type=\"button\" class=\"tacta-suit-choice" + (passSuit === suit ? " is-selected" : "")
        + "\" data-tacta-suit=\"" + esc(suit) + "\" data-tacta-explain=\"" + esc(key) + "\" aria-pressed=\""
        + (passSuit === suit ? "true" : "false") + "\">" + esc((SUIT_SYMBOLS[suit] || "") + " " + capitalize(suit)) + "</button>";
    }).join("");
    return "<p>Choose one suit to pass to the player on your left. You keep the other suit and receive one suit from your right. Points still follow the printed colour.</p>"
      + "<div class=\"tacta-suit-choices\">" + buttons + "</div>";
  }

  function renderOverlay() {
    const view = currentTactaView;
    const overlay = els.tactaOverlay;
    if (!overlay || !view) return;
    const phase = view.phase;
    let show = false;
    let title = "";
    let body = "";
    let action = "";
    let ready = "";
    let cancel = false;
    let actionEnabled = false;
    const total = (view.players || []).length;
    if (phase === "sabotage_choose") {
      show = true;
      title = "Sabotage · pass one suit left";
      body = sabotageHtml(view);
      if (view.your_pass_suit) {
        ready = "Locked: " + (SUIT_SYMBOLS[view.your_pass_suit] || "") + " " + view.your_pass_suit;
      } else {
        action = passSuit ? "Pass " + (SUIT_SYMBOLS[passSuit] || "") + " " + capitalize(passSuit) : "Pass a suit";
        actionEnabled = !!passSuit && canAct("choose_pass_suit");
        cancel = !!passSuit;
        ready = "Pick a suit, then confirm.";
      }
    } else if (phase === "round_summary") {
      show = true;
      const summary = view.last_round_summary || {};
      title = "Round " + (summary.round || view.round) + " complete";
      body = roundSummaryHtml(view);
      action = "Next Round";
      actionEnabled = canAct("next_round");
      ready = actionEnabled ? "Ready " + (view.next_ready || []).length + "/" + total : "Waiting for the other players (" + (view.next_ready || []).length + "/" + total + ").";
    } else if (phase === "final_review" || phase === "game_over") {
      show = true;
      title = "Final scoring";
      body = finalHtml(view);
      if (phase === "game_over") {
        ready = "All results confirmed · use Play Again in Room Control.";
      } else {
        action = "Confirm Results";
        actionEnabled = canAct("confirm_end");
        ready = actionEnabled
          ? "Confirmed " + (view.end_ready || []).length + "/" + total
          : "Waiting for the other players (" + (view.end_ready || []).length + "/" + total + ").";
      }
    }
    overlay.classList.toggle("hidden", !show);
    if (!show) return;
    if (els.tactaOverlayTitle) els.tactaOverlayTitle.textContent = title;
    const key = [phase, view.round, view.board_revision, (view.next_ready || []).join(","), (view.end_ready || []).join(","), passSuit || ""].join("|");
    if (els.tactaOverlayBody && els.tactaOverlayBody.getAttribute("data-key") !== key) {
      const bodyNode = els.tactaOverlayBody;
      const openPlayers = new Set(Array.from(bodyNode.querySelectorAll("details[data-player][open]")).map((node) => node.getAttribute("data-player")));
      const scroll = bodyNode.scrollTop;
      bodyNode.innerHTML = body;
      bodyNode.setAttribute("data-key", key);
      Array.from(bodyNode.querySelectorAll("details[data-player]")).forEach((node) => {
        if (openPlayers.has(node.getAttribute("data-player"))) node.open = true;
      });
      bodyNode.scrollTop = scroll;
    }
    if (els.tactaOverlayReady) els.tactaOverlayReady.textContent = ready;
    if (els.tactaOverlayActionBtn) {
      els.tactaOverlayActionBtn.classList.toggle("hidden", !action);
      els.tactaOverlayActionBtn.textContent = action;
      els.tactaOverlayActionBtn.disabled = !actionEnabled;
    }
    if (els.tactaOverlayCancelBtn) els.tactaOverlayCancelBtn.classList.toggle("hidden", !cancel);
    overlay.classList.toggle("is-docked", overlayDocked);
    if (els.tactaOverlayDockBtn) {
      els.tactaOverlayDockBtn.textContent = overlayDocked ? "Show" : "Dock";
      els.tactaOverlayDockBtn.setAttribute("aria-expanded", overlayDocked ? "false" : "true");
    }
  }

  function onOverlayAction() {
    const view = currentTactaView;
    if (!view) return;
    if (view.phase === "sabotage_choose") {
      if (passSuit && canAct("choose_pass_suit")) {
        sendGameAction({ type: "choose_pass_suit", suit: passSuit });
        passSuit = null;
      }
    } else if (view.phase === "round_summary") {
      if (canAct("next_round")) sendGameAction({ type: "next_round" });
    } else if (view.phase === "final_review") {
      if (canAct("confirm_end")) sendGameAction({ type: "confirm_end" });
    }
  }

  /* -------------------------------------------------------------- hint */

  function scoreCandidate(view, candidate) {
    const me = playerById(view, view.you);
    const own = me ? me.color : null;
    const template = templateById(view, candidate.template_id);
    const value = template ? Number(template.value) : 0;
    const covered = Number(candidate.covered_dots || 0);
    const attack = candidate.target_owner_color && candidate.target_owner_color !== own ? covered : 0;
    const selfLoss = candidate.target_owner_color === own ? covered : 0;
    const cardGain = candidate.owner_color === own ? value : -value;
    return {
      score: 4 * attack - 4 * selfLoss + cardGain + 0.1 * Number(candidate.source_dots || 0),
      attack: attack,
      selfLoss: selfLoss,
      value: value,
    };
  }

  function rankedOptions(view) {
    const best = new Map();
    (view.legal_placements || []).forEach((candidate) => {
      const key = [candidate.deck_end, candidate.face, candidate.target_card_id, candidate.target_connector_id].join("|");
      const scored = scoreCandidate(view, candidate);
      const previous = best.get(key);
      if (!previous || scored.score > previous.score) {
        best.set(key, Object.assign({ candidate: candidate }, scored));
      }
    });
    return Array.from(best.values()).sort((first, second) => second.score - first.score);
  }

  function exposedOwnDottedShapes(view) {
    const me = playerById(view, view.you);
    if (!me) return 0;
    let count = 0;
    (view.placed_cards || []).forEach((card) => {
      if (card.owner_color !== me.color) return;
      const template = templateById(view, card.template_id);
      (template ? template.connectors : []).forEach((connector) => {
        if (Number(connector.dots || 0) > 0 && !(card.covered_connectors || {})[connector.connector_id]) count += 1;
      });
    });
    return count;
  }

  function optionText(option, view, zh) {
    const candidate = option.candidate;
    const card = outerCard(view, candidate.deck_end);
    const cardId = card ? (SUIT_SYMBOLS[card.suit] || "") + card.value : "";
    const end = candidate.deck_end === "top" ? (zh ? "牌堆顶" : "top") : (zh ? "牌堆底" : "bottom");
    const face = zh ? (candidate.face === "back" ? "背面" : "正面") : candidate.face + " face";
    const targetOwner = candidate.target_owner_color ? COLOR_NAMES[candidate.target_owner_color] || candidate.target_owner_color : (zh ? "起始牌" : "the start card");
    let why = "";
    if (option.attack > 0 && option.selfLoss === 0) {
      why = zh ? "盖掉 " + targetOwner + " 的 " + option.attack + " 个圆点(●)，自己不掉分" : "covers " + option.attack + " " + targetOwner + " dots(●) and costs you nothing";
    } else if (option.attack > 0) {
      why = zh ? "盖掉 " + targetOwner + " 的 " + option.attack + " 个圆点(●)" : "covers " + option.attack + " " + targetOwner + " dots(●)";
    } else if (option.selfLoss > 0) {
      why = zh ? "会盖掉自己 " + option.selfLoss + " 个圆点(●)，只在没有更好选择时用" : "hides " + option.selfLoss + " of your own dots(●), use it only as a last resort";
    } else {
      why = zh ? "不盖任何圆点(●)，安全地把牌接上去" : "connects safely without hiding any dots(●)";
    }
    return zh
      ? "用" + end + "的 " + cardId + "（" + face + "），" + why + "。"
      : "Play the " + end + " card " + cardId + " (" + face + "): " + why + ".";
  }

  function buildHintHtml(lang) {
    const view = currentTactaView;
    const zh = lang !== "en";
    if (!view) {
      return zh
        ? "<p>对局还没开始。开局后这里会给出当前局面下最值得考虑的一步。</p>"
        : "<p>The game has not started yet. Once it does, this shows the best move to consider right now.</p>";
    }
    const lines = [];
    let lead = "";
    if (view.phase === "sabotage_choose") {
      lead = zh ? "破坏模式：选一套花色传给左手边玩家。" : "Sabotage: pass one suit to the player on your left.";
      if (view.your_pass_suit) {
        lines.push(zh ? "你已经选好，等其他玩家选完就开局。" : "Your choice is locked. The round starts once everyone has chosen.");
      } else {
        lines.push(zh ? "两套花色的总分相同，差别在于你更想亲自打哪一套。留下接口更好接的那一套。" : "Both suits carry the same total, so keep the suit whose shapes you would rather place yourself.");
        lines.push(zh ? "传出去的牌仍按你的颜色计分，但由邻居来打。" : "Cards you pass still score for your colour, but your neighbour places them.");
      }
    } else if (view.phase === "round_summary") {
      lead = zh ? "本轮结束，点 Next Round 继续。" : "Round finished. Press Next Round to continue.";
      lines.push(zh ? "轮次之间会清桌并换一套花色，三轮分数相加。" : "The board clears between rounds and the scores add up over three rounds.");
    } else if (view.phase === "final_review" || view.phase === "game_over") {
      lead = zh ? "终局计分。" : "Final scoring.";
      lines.push(view.phase === "game_over"
        ? (zh ? "所有人都已确认，可以在 Room Control 里点 Play Again。" : "Everyone confirmed. Use Play Again in Room Control.")
        : (zh ? "展开每位玩家的明细，可以看到每张牌还剩几个圆点(●)。确认后等所有人确认，就能 Play Again。" : "Open a player to see every card and its visible dots(●). Confirm, and Play Again unlocks after everyone confirms."));
    } else if (view.current_turn === view.you) {
      lead = zh ? "轮到你：先选一张外侧牌，再点一个目标接口。" : "Your turn: pick one of your two outer cards, then a target shape.";
      const options = rankedOptions(view);
      if (!options.length) {
        lines.push(zh ? "两张牌都接不上任何接口，只能单独放置。选点数较小的一张，把高分牌留到后面。" : "Neither card can connect, so place one away from the board. Play the lower value card and keep the stronger one.");
      } else {
        const ranks = zh ? ["首选", "其次", "备选"] : ["Best", "Next", "Backup"];
        options.slice(0, 3).forEach((option, index) => {
          lines.push((ranks[index] || "") + (zh ? "：" : ": ") + optionText(option, view, zh));
        });
        const exposed = exposedOwnDottedShapes(view);
        if (exposed > 0) {
          lines.push(zh ? "注意：你有 " + exposed + " 个带圆点(●)的接口还露在外面，尽量别把牌盖在它们旁边。" : "Watch out: " + exposed + " of your own dotted shapes are exposed. Try not to place next to them.");
        }
      }
    } else {
      lead = zh ? "现在是 " + playerName(view, view.current_turn) + " 的回合。" : "It is " + playerName(view, view.current_turn) + "'s turn.";
      const exposed = exposedOwnDottedShapes(view);
      lines.push(exposed > 0
        ? (zh ? "你有 " + exposed + " 个带圆点(●)的接口露在外面，下回合可能被盖住。先想好怎么保护它们。" : "You have " + exposed + " dotted shapes exposed. Think about how to protect them.")
        : (zh ? "你的带点接口暂时都被盖住了，等轮到你再进攻。" : "Your dotted shapes are covered for now. Wait for your turn to attack."));
    }
    return "<p class=\"tacta-hint-lead\">" + esc(lead) + "</p><ul class=\"tacta-hint-list\">"
      + lines.map((line) => "<li>" + esc(line) + "</li>").join("") + "</ul>";
  }

  /* ------------------------------------------------- shared UI widgets */

  function ensureWidgets() {
    collect();
    if (!helpWidget && typeof window.obgCreateHelp === "function") {
      helpWidget = window.obgCreateHelp(TACTA_HELP);
    }
    if (!hintWidget && typeof window.obgCreateHint === "function") {
      hintWidget = window.obgCreateHint({
        gameId: "tacta",
        button: els.tactaHintBtn,
        title: { zh: "提示", en: "Hint" },
        render: (lang) => buildHintHtml(lang),
      });
    }
    if (!explainWidget && typeof window.obgCreateExplain === "function") {
      explainWidget = window.obgCreateExplain({
        gameId: "tacta",
        button: els.tactaExplainBtn,
        attribute: "data-tacta-explain",
        explanations: TACTA_EXPLANATIONS,
        bypass: ["#tactaHelpBtn", "#tactaHintBtn"],
        root: () => els.tactaPanel || document,
      });
    }
  }

  function syncExplainPressed() {
    const button = els.tactaExplainBtn;
    if (button) button.setAttribute("aria-pressed", String(!!(explainWidget && explainWidget.isActive())));
  }

  function showTactaHeaderActions(show) {
    collect();
    if (els.tactaHeaderActions) els.tactaHeaderActions.style.display = show ? "flex" : "none";
    if (!show) {
      if (explainWidget) explainWidget.exit();
      syncExplainPressed();
      if (helpWidget) helpWidget.close();
      if (hintWidget) hintWidget.close();
      hideTip();
    }
  }

  /* --------------------------------------------------------- lifecycle */

  function renderTactaGameState(data) {
    const view = data && data.view;
    if (!view) return;
    ensureWidgets();
    currentTactaView = view;
    [els.tactaHand, els.tactaLog, els.tactaZoomBar].forEach((node) => {
      if (node) node.classList.remove("hidden");
    });
    submitting = false;
    if (!panelShown) {
      panelShown = true;
      if (typeof setGamePanelVisibility === "function") setGamePanelVisibility("tacta");
    }
    const revisionKey = [view.round, view.board_revision, view.phase].join(":");
    if (revisionKey !== lastRevisionKey) {
      lastRevisionKey = revisionKey;
      selection = null;
      passSuit = null;
      zoomMode = "fit";
      viewBox = null;
    }
    resetDynamicExplanations();
    syncSelection();
    renderStatus();
    renderHand();
    renderPlayers();
    renderBoard();
    renderOverlay();
    renderLog();
    document.body.classList.toggle("tacta-your-turn", isMyTurn());
    if (typeof logGameEvents === "function") logGameEvents(data);
    if (hintWidget && hintWidget.refresh) hintWidget.refresh();
    if (explainWidget && explainWidget.refresh) explainWidget.refresh();
  }

  function clearTactaState() {
    currentTactaView = null;
    selection = null;
    currentGroups = [];
    passSuit = null;
    zoomMode = "fit";
    viewBox = null;
    fitBox = null;
    lastRevisionKey = null;
    overlayDocked = false;
    submitting = false;
    panelShown = false;
    hideTip();
    document.body.classList.remove("tacta-your-turn");
    if (explainWidget) explainWidget.exit();
    syncExplainPressed();
    if (helpWidget) helpWidget.close();
    if (hintWidget) hintWidget.close();
    if (els.tactaBoardSvg) els.tactaBoardSvg.replaceChildren();
    if (els.tactaPlayers) els.tactaPlayers.replaceChildren();
    if (els.tactaLogList) els.tactaLogList.replaceChildren();
    if (els.tactaOverlay) els.tactaOverlay.classList.add("hidden");
    hidePlaceBar();
    renderLobby();
  }

  function bind() {
    if (els.tactaModeSelect) els.tactaModeSelect.addEventListener("change", updateTactaConfigControls);
    (els.suitToggles || []).forEach((toggle) => toggle.addEventListener("change", updateTactaConfigControls));
    if (els.tactaTopCardBtn) els.tactaTopCardBtn.addEventListener("click", () => selectCard("top"));
    if (els.tactaBottomCardBtn) els.tactaBottomCardBtn.addEventListener("click", () => selectCard("bottom"));
    if (els.tactaPoseBtn) els.tactaPoseBtn.addEventListener("click", cyclePose);
    if (els.tactaFlipBtn) els.tactaFlipBtn.addEventListener("click", flipSelection);
    if (els.tactaPlaceBtn) els.tactaPlaceBtn.addEventListener("click", submitPlacement);
    if (els.tactaCancelBtn) els.tactaCancelBtn.addEventListener("click", clearSelection);
    if (els.tactaZoomInBtn) els.tactaZoomInBtn.addEventListener("click", () => zoomFromCenter(0.8));
    if (els.tactaZoomOutBtn) els.tactaZoomOutBtn.addEventListener("click", () => zoomFromCenter(1.25));
    if (els.tactaFitBtn) els.tactaFitBtn.addEventListener("click", setFitView);
    if (els.tactaOriginBtn) els.tactaOriginBtn.addEventListener("click", setOriginView);
    if (els.tactaOverlayActionBtn) els.tactaOverlayActionBtn.addEventListener("click", onOverlayAction);
    if (els.tactaOverlayCancelBtn) els.tactaOverlayCancelBtn.addEventListener("click", () => {
      passSuit = null;
      renderOverlay();
    });
    if (els.tactaOverlayDockBtn) els.tactaOverlayDockBtn.addEventListener("click", () => {
      overlayDocked = !overlayDocked;
      renderOverlay();
      positionPlaceBar();
    });
    if (els.tactaOverlayBody) {
      els.tactaOverlayBody.addEventListener("click", (event) => {
        const suitButton = event.target.closest ? event.target.closest("[data-tacta-suit]") : null;
        if (!suitButton) return;
        passSuit = suitButton.getAttribute("data-tacta-suit");
        renderOverlay();
      });
    }
    if (els.tactaHelpBtn) els.tactaHelpBtn.addEventListener("click", () => {
      ensureWidgets();
      if (explainWidget) explainWidget.exit();
      if (helpWidget) helpWidget.open();
    });
    if (els.tactaHintBtn) els.tactaHintBtn.addEventListener("click", () => {
      ensureWidgets();
      if (hintWidget) hintWidget.open();
    });
    if (els.tactaExplainBtn) els.tactaExplainBtn.addEventListener("click", () => {
      ensureWidgets();
      if (!explainWidget) return;
      explainWidget.toggle();
      syncExplainPressed();
    });

    const svg = els.tactaBoardSvg;
    if (svg) {
      svg.addEventListener("pointerdown", onBoardPointerDown);
      svg.addEventListener("pointermove", onBoardPointerMove);
      svg.addEventListener("pointerup", (event) => endBoardGesture(event, false));
      svg.addEventListener("pointercancel", (event) => endBoardGesture(event, false));
      svg.addEventListener("wheel", (event) => {
        if (!viewBox) return;
        event.preventDefault();
        zoomAt(event.deltaY > 0 ? 1.12 : 0.89, event.clientX, event.clientY);
      }, { passive: false });
    }
    window.addEventListener("pointerup", (event) => {
      if (gesture && (!svg || !svg.contains(event.target))) endBoardGesture(event, true);
    });
    window.addEventListener("pointercancel", (event) => endBoardGesture(event, true));
    window.addEventListener("blur", () => endBoardGesture(null, true));
    window.addEventListener("resize", () => {
      if (!currentTactaView) return;
      updateViewBox();
      positionPlaceBar();
    });

    document.addEventListener("pointerover", (event) => {
      if (event.pointerType === "touch") return;
      const node = tipNodeFrom(event);
      if (node) showTipForNode(node, 0);
    });
    document.addEventListener("pointerout", (event) => {
      if (event.pointerType === "touch") return;
      const node = tipNodeFrom(event);
      if (node && event.relatedTarget && node.contains(event.relatedTarget)) return;
      hideTip();
    });
    document.addEventListener("click", (event) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      const node = tipNodeFrom(event);
      if (node) showTipForNode(node, TIP_MS);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !currentTactaView) return;
      if (!els.tactaPanel || els.tactaPanel.classList.contains("hidden")) return;
      if (event.target && event.target.closest && event.target.closest("dialog[open]")) return;
      clearSelection();
    });
  }

  function init() {
    collect();
    ensureWidgets();
    bind();
    updateTactaConfigControls();
    renderLobby();
  }

  window.updateTactaConfigRow = updateTactaConfigRow;
  window.getTactaRoomConfig = getTactaRoomConfig;
  window.showTactaHeaderActions = showTactaHeaderActions;
  window.renderTactaGameState = renderTactaGameState;
  window.clearTactaState = clearTactaState;
  // Read-only snapshot for browser tests and diagnostics.
  window.getTactaDebugState = function () {
    return {
      view: currentTactaView,
      selection: selection ? Object.assign({}, selection) : null,
      groups: currentGroups.length,
      zoomMode: zoomMode,
      viewBox: viewBox ? viewBox.slice() : null,
      fitBox: fitBox ? fitBox.slice() : null,
      submitting: submitting,
      overlayDocked: overlayDocked,
    };
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
