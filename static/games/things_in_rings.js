let currentThingsInRingsView = null;
let thingsInRingsSelectedHandIndex = null;
let thingsInRingsSelectedZoneId = null;
let thingsInRingsSelectedSeedIndex = null;
let thingsInRingsDecisionMemberships = [];
let thingsInRingsDecisionContextKey = null;
let thingsInRingsExplainMode = false;
let thingsInRingsExpandedZoneId = null;
let thingsInRingsAgentEnablePending = false;
let thingsInRingsAgentEnableError = "";
let thingsInRingsConfigRoom = null;
let thingsInRingsJudgeTouched = false;
let thingsInRingsGiveUpReturnFocus = null;
let thingsInRingsAgentReportAutoKey = null;
let thingsInRingsAgentReportReturnFocus = null;

const thingsInRingsPhaseLabel = document.getElementById("thingsInRingsPhase");
const thingsInRingsTurnLabel = document.getElementById("thingsInRingsTurn");
const thingsInRingsKnowerLabel = document.getElementById("thingsInRingsKnower");
const thingsInRingsDeckLabel = document.getElementById("thingsInRingsDeck");
const thingsInRingsRoleLabel = document.getElementById("thingsInRingsRole");
const thingsInRingsCluesLeftLabel = document.getElementById("thingsInRingsCluesLeft");
const thingsInRingsWinnerLabel = document.getElementById("thingsInRingsWinner");
const thingsInRingsStatusBody = document.getElementById("thingsInRingsStatusBody");
const thingsInRingsRingSummary = document.getElementById("thingsInRingsRingSummary");
const thingsInRingsRingsSection = document.getElementById("thingsInRingsRingsSection");
const thingsInRingsPlayArea = document.getElementById("thingsInRingsPlayArea");
const thingsInRingsHand = document.getElementById("thingsInRingsHand");
const thingsInRingsConfirmMask = document.getElementById("thingsInRingsConfirmMask");
const thingsInRingsConfirmText = document.getElementById("thingsInRingsConfirmText");
const thingsInRingsConfirmBtn = document.getElementById("thingsInRingsConfirmBtn");
const thingsInRingsCancelBtn = document.getElementById("thingsInRingsCancelBtn");
const thingsInRingsKnowerArea = document.getElementById("thingsInRingsKnowerArea");
const thingsInRingsKnowerTitle = document.getElementById("thingsInRingsKnowerTitle");
const thingsInRingsKnowerPrompt = document.getElementById("thingsInRingsKnowerPrompt");
const thingsInRingsKnowerCards = document.getElementById("thingsInRingsKnowerCards");
const thingsInRingsDecisionCard = document.getElementById("thingsInRingsDecisionCard");
const thingsInRingsDecisionRings = document.getElementById("thingsInRingsDecisionRings");
const thingsInRingsJudgeConfirmBtn = document.getElementById("thingsInRingsJudgeConfirmBtn");
const thingsInRingsBoard = document.getElementById("thingsInRingsBoard");
const thingsInRingsLastResolution = document.getElementById("thingsInRingsLastResolution");
const thingsInRingsLastResolutionBody = document.getElementById("thingsInRingsLastResolutionBody");
const thingsInRingsPlayers = document.getElementById("thingsInRingsPlayers");
const thingsInRingsPlayAgainBtn = document.getElementById("thingsInRingsPlayAgainBtn");
const thingsInRingsAgentNote = document.getElementById("thingsInRingsAgentNote");
const thingsInRingsKnowerCaption = document.getElementById("thingsInRingsKnowerCaption");

const thingsInRingsHelpBtn = document.getElementById("thingsInRingsHelpBtn");
const thingsInRingsExplainBtn = document.getElementById("thingsInRingsExplainBtn");
const thingsInRingsHelpModal = document.getElementById("thingsInRingsHelpModal");
const thingsInRingsHelpModalCloseBtn = document.getElementById("thingsInRingsHelpModalCloseBtn");
const thingsInRingsExplainModal = document.getElementById("thingsInRingsExplainModal");
const thingsInRingsExplainModalCloseBtn = document.getElementById("thingsInRingsExplainModalCloseBtn");
const thingsInRingsHelpContent = document.getElementById("thingsInRingsHelpContent");
const thingsInRingsExplainContent = document.getElementById("thingsInRingsExplainContent");
const thingsInRingsZoneModal = document.getElementById("thingsInRingsZoneModal");
const thingsInRingsZoneModalCloseBtn = document.getElementById("thingsInRingsZoneModalCloseBtn");
const thingsInRingsZoneModalTitle = document.getElementById("thingsInRingsZoneModalTitle");
const thingsInRingsZoneModalSubtitle = document.getElementById("thingsInRingsZoneModalSubtitle");
const thingsInRingsZoneModalList = document.getElementById("thingsInRingsZoneModalList");
const thingsInRingsGiveUpBtn = document.getElementById("thingsInRingsGiveUpBtn");
const thingsInRingsGiveUpNotice = document.getElementById("thingsInRingsGiveUpNotice");
const thingsInRingsGiveUpNoticeBody = document.getElementById("thingsInRingsGiveUpNoticeBody");
const thingsInRingsGiveUpModal = document.getElementById("thingsInRingsGiveUpModal");
const thingsInRingsGiveUpCloseBtn = document.getElementById("thingsInRingsGiveUpCloseBtn");
const thingsInRingsGiveUpConfirmBtn = document.getElementById("thingsInRingsGiveUpConfirmBtn");
const thingsInRingsAgentReportRow = document.getElementById("thingsInRingsAgentReportRow");
const thingsInRingsAgentReportBtn = document.getElementById("thingsInRingsAgentReportBtn");
const thingsInRingsAgentReportModal = document.getElementById("thingsInRingsAgentReportModal");
const thingsInRingsAgentReportCloseBtn = document.getElementById("thingsInRingsAgentReportCloseBtn");
const thingsInRingsAgentReportBody = document.getElementById("thingsInRingsAgentReportBody");

const THINGS_IN_RINGS_RING_THEMES = {
  word: "word",
  attribute: "attribute",
  context: "context",
};

const THINGS_IN_RINGS_CIRCLE_LAYOUTS = {
  1: [
    { left: 23.55, top: 10.55, size: 52.9, labelLeft: 50, labelTop: 9 },
  ],
  2: [
    { left: 4, top: 12.25, size: 57.5, labelLeft: 24, labelTop: 10 },
    { left: 38.5, top: 12.25, size: 57.5, labelLeft: 76, labelTop: 10 },
  ],
  3: [
    { left: 7.2, top: 2.8, size: 60.95, labelLeft: 20, labelTop: 6 },
    { left: 36.0, top: 2.8, size: 60.95, labelLeft: 80, labelTop: 6 },
    { left: 19.9, top: 31.5, size: 60.95, labelLeft: 50, labelTop: 92 },
  ],
};

const THINGS_IN_RINGS_ZONE_LAYOUTS = {
  1: {
    "1": { x: 50, y: 44, w: 32, h: 24, previewLimit: 5 },
  },
  2: {
    "10": { x: 25, y: 42, w: 26, h: 20, previewLimit: 4 },
    "11": { x: 50, y: 42, w: 26, h: 22, previewLimit: 5 },
    "01": { x: 75, y: 42, w: 26, h: 20, previewLimit: 4 },
  },
  3: {
    "100": { x: 24, y: 32, w: 22, h: 16, previewLimit: 3 },
    "110": { x: 50, y: 18.5, w: 20, h: 14, previewLimit: 6 },
    "010": { x: 76, y: 32, w: 22, h: 16, previewLimit: 3 },
    "101": { x: 30.5, y: 58.5, w: 19, h: 14, previewLimit: 6 },
    "111": { x: 50, y: 41, w: 22, h: 17, previewLimit: 4 },
    "011": { x: 69.5, y: 58.5, w: 19, h: 14, previewLimit: 6 },
    "001": { x: 50, y: 69, w: 24, h: 16, previewLimit: 4 },
  },
};

const THINGS_IN_RINGS_OUTSIDE_PREVIEW_LIMIT = {
  1: 8,
  2: 8,
  3: 10,
};

const THINGS_IN_RINGS_ZONE_SCAN_STEP = 6;
const THINGS_IN_RINGS_ZONE_SVG_NS = "http://www.w3.org/2000/svg";
// Word packing inside the rings. Every chip is placed with exact circle
// geometry, so the words fill curved zones tightly without crossing a ring.
const THINGS_IN_RINGS_PACK_PROFILES = {
  compact: { fontSizes: [10, 9, 8, 7], gapX: 2, gapY: 2, margin: 3, stagePad: 4, obstaclePad: 2 },
  regular: { fontSizes: [13, 12, 11, 10, 9, 8], gapX: 4, gapY: 3, margin: 4, stagePad: 5, obstaclePad: 3 },
};
const THINGS_IN_RINGS_PACK_COMPACT_WIDTH = 600;
const THINGS_IN_RINGS_PACK_OFFSET_DIVISIONS = 6;
const THINGS_IN_RINGS_PACK_MAX_SPREAD = 2;
const thingsInRingsPackedSizeCache = new Map();
const thingsInRingsPackLayoutCache = new Map();

const THINGS_IN_RINGS_HELP_TEXT = `
  <p><strong>Things in Rings</strong> is a hidden-rule deduction game. One player is the <strong>Knower</strong>; everyone else tries to place item cards into the correct ring zones.</p>
  <h3>Flow</h3>
  <ul>
    <li>The room chooses 1-3 ring types: <strong>Word</strong>, <strong>Attribute</strong>, and <strong>Context</strong>.</li>
    <li>The Knower gets one hidden rule for each ring, then places 3 public clue cards.</li>
    <li>On your turn, choose one hand card, tap a zone on the board, then press <strong>Confirm</strong> on the board mask. Press <strong>Cancel</strong> or Escape to pick a different zone. If you are correct, keep going. If you are wrong, the card is moved to the correct zone, you draw 1 replacement card, and your turn ends.</li>
    <li><strong>Word</strong> rings are judged automatically by the system.</li>
    <li><strong>Attribute</strong> and <strong>Context</strong> rings are decided by the Knower.</li>
    <li><strong>Agent mode</strong> (room setting): there is no Knower. Everyone is a Finder, and the Agent places the opening clues and judges Attribute and Context rings.</li>
  </ul>
  <h3>Agent Mode</h3>
  <ul>
    <li>Agent mode needs only 2 players; Knower mode needs at least 3.</li>
    <li>Turn on and configure the room's Agent before starting.</li>
    <li>Hidden rules stay hidden from every player until the round ends.</li>
    <li>The Agent's reasons are shown only after the round ends, so they cannot give the rules away early.</li>
    <li>When the round ends, the <strong>Agent report</strong> opens and lists every judged word with the Agent's reason, the hidden rules, and the words still in hand.</li>
    <li>Hands are dealt once the Agent has placed the opening clues, and the starting seat rotates each round.</li>
  </ul>
  <h3>Give Up</h3>
  <ul>
    <li>During play a Finder can press <strong>Give up</strong> (top right of Your Hand) to drop out. It asks for confirmation first.</li>
    <li>That Finder loses the round and skips all remaining turns. The other players keep playing.</li>
    <li>If only one Finder is left, that Finder wins.</li>
  </ul>
  <h3>Win</h3>
  <ul>
    <li>The first Finder who empties their hand with a correct placement wins immediately.</li>
  </ul>
`;

const THINGS_IN_RINGS_EXPLANATIONS = {
  thingsInRingsConfirmBtn: {
    name: "Confirm",
    description: "Play the selected hand card into the selected board zone. A correct placement lets you keep playing, while a wrong one moves the card to its real zone and ends your turn.",
    cost: "Turn Action",
  },
  thingsInRingsCancelBtn: {
    name: "Cancel",
    description: "Close this confirmation without playing anything. Your hand card stays selected so you can pick another zone.",
    cost: "No Action",
  },
  thingsInRingsGiveUpBtn: {
    name: "Give up",
    description: "Drop out of this round. You lose and skip all remaining turns while the other players keep playing. Opens a confirmation step first.",
    cost: "Leaves the Round",
  },
  thingsInRingsGiveUpConfirmBtn: {
    name: "Give up (confirm)",
    description: "Confirms that you are leaving this round. Use Keep playing or press Escape to stay in.",
    cost: "Confirmation",
  },
  thingsInRingsJudgeConfirmBtn: {
    name: "Confirm Placement",
    description: "As the Knower, confirm clue placement or judge a played card for non-word rings.",
    cost: "Knower Decision",
  },
  thingsInRingsPlayAgainBtn: {
    name: "Play Again",
    description: "Start a new round and rotate the Knower to the next seat.",
    cost: "New Round",
  },
  thingsInRingsStatus: {
    name: "Your Next Step",
    description: "Tells you what to do now, who is placing a card, or when the Agent is setting clues or judging.",
    cost: "Status",
  },
  thingsInRingsAgentReportBtn: {
    name: "Agent report",
    description: "Opens the end-of-round report in Agent mode. It lists every judged word with the Agent's reason, the hidden rules, and the words still in hand.",
    cost: "Round Summary",
  },
  thingsInRingsAgentNote: {
    name: "Agent Working",
    description: "The Agent holds the Knower seat in this mode. It appears while the Agent chooses the opening clues or judges a placement, and after the round ends it shows the Agent's reason for the opening clues.",
    cost: "Agent Mode",
  },
  thingsRingsChipPlaced: {
    name: "White Card Chip",
    description: "A white chip is a resolved board card. Its zone has already been confirmed by the system, the Knower, or the Agent.",
    cost: "Board Meaning",
    swatchClass: "plain",
    swatchLabel: "White = resolved card",
  },
  thingsRingsChipClue: {
    name: "Yellow Card Chip",
    description: "A yellow chip is an opening clue card placed by the Knower or the Agent. It starts on the board already placed correctly.",
    cost: "Board Meaning",
    swatchClass: "clue",
    swatchLabel: "Yellow = opening clue",
  },
  thingsRingsChipPending: {
    name: "Purple Card Chip",
    description: "A purple chip is still under judgement. The card was proposed for this zone, but the Knower or the Agent has not confirmed the final result yet.",
    cost: "Board Meaning",
    swatchClass: "pending",
    swatchLabel: "Purple = pending judgement",
  },
};

function showThingsInRingsHeaderActions(show) {
  const header = document.getElementById("thingsInRingsHeaderActions");
  if (header) {
    header.style.display = show ? "flex" : "none";
  }
}

function thingsInRingsActions() {
  return currentThingsInRingsView ? currentThingsInRingsView.legal_actions || [] : [];
}

function isThingsInRingsActionAvailable(action) {
  return thingsInRingsActions().includes(action);
}

function clearThingsInRingsState() {
  currentThingsInRingsView = null;
  thingsInRingsSelectedHandIndex = null;
  thingsInRingsSelectedZoneId = null;
  thingsInRingsSelectedSeedIndex = null;
  thingsInRingsDecisionMemberships = [];
  thingsInRingsDecisionContextKey = null;
  thingsInRingsExpandedZoneId = null;
  if (thingsInRingsPhaseLabel) thingsInRingsPhaseLabel.textContent = "-";
  if (thingsInRingsTurnLabel) thingsInRingsTurnLabel.textContent = "-";
  if (thingsInRingsKnowerLabel) thingsInRingsKnowerLabel.textContent = "-";
  if (thingsInRingsDeckLabel) thingsInRingsDeckLabel.textContent = "-";
  if (thingsInRingsRoleLabel) thingsInRingsRoleLabel.textContent = "-";
  if (thingsInRingsCluesLeftLabel) thingsInRingsCluesLeftLabel.textContent = "-";
  if (thingsInRingsWinnerLabel) thingsInRingsWinnerLabel.textContent = "-";
  if (thingsInRingsStatusBody) thingsInRingsStatusBody.textContent = "-";
  if (thingsInRingsAgentNote) {
    thingsInRingsAgentNote.textContent = "";
    thingsInRingsAgentNote.classList.add("hidden");
    thingsInRingsAgentNote.setAttribute("aria-hidden", "true");
  }
  if (thingsInRingsKnowerCaption) thingsInRingsKnowerCaption.textContent = "Knower:";
  if (thingsInRingsRingSummary) thingsInRingsRingSummary.innerHTML = "";
  if (thingsInRingsRingsSection) {
    thingsInRingsRingsSection.classList.remove("hidden");
    thingsInRingsRingsSection.setAttribute("aria-hidden", "false");
  }
  if (thingsInRingsHand) thingsInRingsHand.innerHTML = "";
  if (thingsInRingsKnowerCards) thingsInRingsKnowerCards.innerHTML = "";
  if (thingsInRingsDecisionCard) {
    thingsInRingsDecisionCard.textContent = "";
    thingsInRingsDecisionCard.classList.add("hidden");
    thingsInRingsDecisionCard.setAttribute("aria-hidden", "true");
  }
  if (thingsInRingsDecisionRings) thingsInRingsDecisionRings.innerHTML = "";
  if (thingsInRingsBoard) thingsInRingsBoard.innerHTML = "";
  if (thingsInRingsPlayers) thingsInRingsPlayers.innerHTML = "";
  if (thingsInRingsLastResolutionBody) thingsInRingsLastResolutionBody.textContent = "-";
  if (thingsInRingsLastResolution) {
    thingsInRingsLastResolution.classList.add("hidden");
    thingsInRingsLastResolution.setAttribute("aria-hidden", "true");
  }
  if (thingsInRingsPlayArea) thingsInRingsPlayArea.classList.remove("hidden");
  if (thingsInRingsKnowerArea) {
    thingsInRingsKnowerArea.classList.add("hidden");
    thingsInRingsKnowerArea.setAttribute("aria-hidden", "true");
  }
  if (thingsInRingsConfirmMask) {
    thingsInRingsConfirmMask.classList.add("hidden");
    thingsInRingsConfirmMask.setAttribute("aria-hidden", "true");
  }
  if (thingsInRingsGiveUpBtn) thingsInRingsGiveUpBtn.disabled = true;
  if (thingsInRingsGiveUpNoticeBody) thingsInRingsGiveUpNoticeBody.textContent = "-";
  if (thingsInRingsGiveUpNotice) {
    thingsInRingsGiveUpNotice.classList.add("hidden");
    thingsInRingsGiveUpNotice.setAttribute("aria-hidden", "true");
  }
  if (thingsInRingsJudgeConfirmBtn) thingsInRingsJudgeConfirmBtn.disabled = true;
  if (thingsInRingsPlayAgainBtn) thingsInRingsPlayAgainBtn.disabled = true;
  if (thingsInRingsHelpModal) setModalVisible(thingsInRingsHelpModal, false);
  if (thingsInRingsExplainModal) setModalVisible(thingsInRingsExplainModal, false);
  if (thingsInRingsZoneModal) setModalVisible(thingsInRingsZoneModal, false);
  if (thingsInRingsGiveUpModal) setModalVisible(thingsInRingsGiveUpModal, false);
  if (thingsInRingsAgentReportModal) setModalVisible(thingsInRingsAgentReportModal, false);
  thingsInRingsAgentReportAutoKey = null;
  thingsInRingsAgentReportReturnFocus = null;
  if (thingsInRingsAgentReportRow) {
    thingsInRingsAgentReportRow.classList.add("hidden");
    thingsInRingsAgentReportRow.setAttribute("aria-hidden", "true");
  }
  thingsInRingsGiveUpReturnFocus = null;
  exitThingsInRingsExplainMode();
}

function getThingsInRingsPhaseLabel(phase, agentMode) {
  if (phase === "agent_seed") return "Agent Setup";
  if (phase === "seed_clues") return "Seed Clues";
  if (phase === "play") return "Finder Turn";
  if (phase === "judge") return agentMode ? "Agent Judge" : "Knower Judge";
  if (phase === "game_over") return "Game Over";
  return phase || "-";
}

function getThingsInRingsRoleLabel(role) {
  if (role === "knower") return "Knower";
  if (role === "finder") return "Finder";
  return "-";
}

function renderThingsInRingsStatus(view) {
  if (!thingsInRingsStatusBody) {
    return;
  }
  if (view.game_over) {
    if (view.winner_reason === "last_finder_standing" && view.winner_name) {
      thingsInRingsStatusBody.textContent = `${view.winner_name} wins: every other Finder gave up.`;
    } else if (view.winner_reason === "all_gave_up") {
      thingsInRingsStatusBody.textContent = "Everyone gave up. The round ended with no winner.";
    } else if (view.winner_name) {
      thingsInRingsStatusBody.textContent = `${view.winner_name} emptied their hand and won the round.`;
    } else {
      thingsInRingsStatusBody.textContent = "The round ended with no active Finders left.";
    }
    return;
  }
  if (view.you_gave_up) {
    thingsInRingsStatusBody.textContent = view.current_turn_name
      ? `You gave up this round. ${view.current_turn_name} keeps playing.`
      : "You gave up this round. The other players keep playing.";
    return;
  }
  if (view.phase === "agent_seed") {
    thingsInRingsStatusBody.textContent = "The Agent is choosing the opening clues. Hands are dealt once they are on the board.";
    return;
  }
  if (view.phase === "judge" && view.agent_mode) {
    const playerName = view.pending_judgement && view.pending_judgement.player_name ? view.pending_judgement.player_name : "another player";
    thingsInRingsStatusBody.textContent = "The Agent is judging " + playerName + "'s placement.";
    return;
  }
  if (view.phase === "seed_clues") {
    thingsInRingsStatusBody.textContent =
      view.your_role === "knower"
        ? "Choose three clue cards. Word rings are locked automatically; decide the other rings yourself."
        : "Waiting for the Knower to seed the opening clues.";
    return;
  }
  if (view.phase === "judge") {
    if (view.your_role === "knower" && view.pending_judgement) {
      thingsInRingsStatusBody.textContent = `Judge ${view.pending_judgement.thing_card.name} for the non-word rings.`;
    } else {
      const playerName = view.pending_judgement && view.pending_judgement.player_name ? view.pending_judgement.player_name : "another player";
      thingsInRingsStatusBody.textContent = `Waiting for the Knower to judge ${playerName}'s placement.`;
    }
    return;
  }
  if (view.phase === "play") {
    if (view.current_turn === view.you) {
      thingsInRingsStatusBody.textContent = "Pick one hand card, tap a zone on the board, then press Confirm.";
    } else if (view.current_turn_name) {
      thingsInRingsStatusBody.textContent = `Waiting for ${view.current_turn_name} to place a card.`;
    } else {
      thingsInRingsStatusBody.textContent = "Waiting for the next Finder turn.";
    }
    return;
  }
  thingsInRingsStatusBody.textContent = "-";
}

function shouldShowThingsInRingsRingsSection(view) {
  // In Agent mode nobody knows the hidden rules until the round ends, and the
  // board already labels every ring's type, so the rule cards carry no information.
  return !view.agent_mode || Boolean(view.game_over);
}

function renderThingsInRingsRings(view) {
  if (!thingsInRingsRingSummary) {
    return;
  }
  const showSection = !thingsInRingsRingsSection || shouldShowThingsInRingsRingsSection(view);
  if (thingsInRingsRingsSection) {
    thingsInRingsRingsSection.classList.toggle("hidden", !showSection);
    thingsInRingsRingsSection.setAttribute("aria-hidden", showSection ? "false" : "true");
  }
  thingsInRingsRingSummary.innerHTML = "";
  if (!showSection) {
    return;
  }
  const rings = Array.isArray(view.rings) ? view.rings : [];
  rings.forEach((ring) => {
    const card = document.createElement("div");
    const theme = THINGS_IN_RINGS_RING_THEMES[ring.type] || "generic";
    card.className = `things-rings-rule-card ${theme}`;

    const top = document.createElement("div");
    top.className = "things-rings-rule-top";
    top.textContent = `${ring.label} Ring`;

    const body = document.createElement("div");
    body.className = "things-rings-rule-body";
    body.textContent = ring.rule_text || "Hidden Rule";

    const mode = document.createElement("div");
    mode.className = "things-rings-rule-mode";
    mode.textContent = ring.evaluation_mode === "auto"
      ? "Auto Judge"
      : view.agent_mode ? "Agent Judge" : "Knower Judge";

    card.appendChild(top);
    card.appendChild(body);
    card.appendChild(mode);
    thingsInRingsRingSummary.appendChild(card);
  });
}

function getThingsInRingsZoneCards(zone, view) {
  const cards = Array.isArray(zone.cards) ? [...zone.cards] : [];
  if (view.pending_judgement && view.pending_judgement.proposed_zone_id === zone.zone_id) {
    cards.push({
      thing_name: view.pending_judgement.thing_card ? view.pending_judgement.thing_card.name : "?",
      source: "pending",
    });
  }
  return cards;
}

function decorateThingsInRingsExplainTarget(element, key) {
  if (!element || !key) {
    return;
  }
  element.dataset.thingsRingsExplainKey = key;
  element.classList.add("has-explanation");
}

function findThingsInRingsZone(view, zoneId) {
  return (view && Array.isArray(view.zones) ? view.zones : []).find((zone) => zone.zone_id === zoneId) || null;
}

function formatThingsInRingsZoneLabel(view, zoneId) {
  if (!zoneId) {
    return "-";
  }
  const zone = findThingsInRingsZone(view, zoneId);
  if (!zone) {
    return zoneId;
  }
  return zone.subtitle ? `${zone.title} · ${zone.subtitle}` : zone.title;
}

function appendThingsInRingsCardChip(container, card) {
  const chip = document.createElement("div");
  chip.className = "things-rings-zone-card";
  let explainKey = "thingsRingsChipPlaced";
  if (card.source === "clue") {
    chip.classList.add("clue");
    explainKey = "thingsRingsChipClue";
  }
  if (card.source === "pending") {
    chip.classList.add("pending");
    explainKey = "thingsRingsChipPending";
  }
  decorateThingsInRingsExplainTarget(chip, explainKey);
  chip.textContent = card.thing_name || "?";
  container.appendChild(chip);
}

function getThingsInRingsZoneLayout(ringCount, zoneId) {
  const layouts = THINGS_IN_RINGS_ZONE_LAYOUTS[ringCount] || {};
  return layouts[zoneId] || null;
}

function getThingsInRingsBoardLiftPx(stage) {
  if (!stage) {
    return 0;
  }
  const raw = window.getComputedStyle(stage).getPropertyValue("--things-rings-board-lift");
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : 0;
}

function getThingsInRingsCircleGeometry(stage, ringCount) {
  if (!stage) {
    return [];
  }
  const layouts = THINGS_IN_RINGS_CIRCLE_LAYOUTS[ringCount] || [];
  const rect = stage.getBoundingClientRect();
  const lift = getThingsInRingsBoardLiftPx(stage);
  return layouts.map((layout) => {
    const diameter = rect.width * (layout.size / 100);
    const radius = diameter / 2;
    return {
      cx: rect.width * (layout.left / 100) + radius,
      cy: rect.height * (layout.top / 100) + lift + radius,
      radius,
    };
  });
}

function getThingsInRingsZoneIdAtPoint(circles, x, y) {
  if (!circles.length) {
    return "";
  }
  return circles.map((circle) => ((x - circle.cx) ** 2 + (y - circle.cy) ** 2 <= circle.radius ** 2 ? "1" : "0")).join("");
}

function getThingsInRingsZoneScanData(stage, ringCount, zoneId) {
  const rect = stage.getBoundingClientRect();
  const circles = getThingsInRingsCircleGeometry(stage, ringCount);
  const step = Math.max(4, rect.width <= 720 ? THINGS_IN_RINGS_ZONE_SCAN_STEP - 1 : THINGS_IN_RINGS_ZONE_SCAN_STEP);
  const rows = [];
  let area = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = rect.width;
  let maxX = 0;
  let minY = rect.height;
  let maxY = 0;

  for (let centerY = step / 2; centerY < rect.height; centerY += step) {
    const yTop = Math.max(0, centerY - step / 2);
    const yBottom = Math.min(rect.height, centerY + step / 2);
    const xStops = [0, rect.width];

    circles.forEach((circle) => {
      const deltaY = centerY - circle.cy;
      const rest = circle.radius ** 2 - deltaY ** 2;
      if (rest <= 0) {
        return;
      }
      const offset = Math.sqrt(rest);
      xStops.push(Math.max(0, circle.cx - offset), Math.min(rect.width, circle.cx + offset));
    });

    xStops.sort((a, b) => a - b);
    const intervals = [];
    for (let index = 0; index < xStops.length - 1; index += 1) {
      const start = xStops[index];
      const end = xStops[index + 1];
      if (end - start < 1) {
        continue;
      }
      const middle = (start + end) / 2;
      if (getThingsInRingsZoneIdAtPoint(circles, middle, centerY) !== zoneId) {
        continue;
      }
      intervals.push([start, end]);
      const sliceArea = (end - start) * (yBottom - yTop);
      const sliceCenterX = (start + end) / 2;
      const sliceCenterY = (yTop + yBottom) / 2;
      area += sliceArea;
      sumX += sliceCenterX * sliceArea;
      sumY += sliceCenterY * sliceArea;
      minX = Math.min(minX, start);
      maxX = Math.max(maxX, end);
      minY = Math.min(minY, yTop);
      maxY = Math.max(maxY, yBottom);
    }
    if (intervals.length) {
      rows.push({ yTop, yBottom, intervals });
    }
  }

  if (!area || !rows.length) {
    return null;
  }

  const path = rows
    .map((row) =>
      row.intervals
        .map(
          ([start, end]) =>
            `M ${start.toFixed(2)} ${row.yTop.toFixed(2)} L ${end.toFixed(2)} ${row.yTop.toFixed(2)} L ${end.toFixed(2)} ${row.yBottom.toFixed(2)} L ${start.toFixed(2)} ${row.yBottom.toFixed(2)} Z`
        )
        .join(" ")
    )
    .join(" ");

  return {
    area,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
    center: {
      x: sumX / area,
      y: sumY / area,
    },
    path,
  };
}

function getThingsInRingsZoneGeometry(stage, ringCount, zoneId) {
  const scanData = getThingsInRingsZoneScanData(stage, ringCount, zoneId);
  if (scanData) {
    return scanData;
  }
  const fallback = getThingsInRingsZoneLayout(ringCount, zoneId);
  const rect = stage.getBoundingClientRect();
  if (!fallback) {
    return null;
  }
  const width = (fallback.w / 100) * rect.width;
  const height = (fallback.h / 100) * rect.height;
  const centerX = (fallback.x / 100) * rect.width;
  const centerY = (fallback.y / 100) * rect.height + getThingsInRingsBoardLiftPx(stage);
  return {
    area: width * height * 0.7,
    bounds: {
      minX: centerX - width / 2,
      maxX: centerX + width / 2,
      minY: centerY - height / 2,
      maxY: centerY + height / 2,
      width,
      height,
    },
    center: {
      x: centerX,
      y: centerY,
    },
    path: `M ${(centerX - width / 2).toFixed(2)} ${(centerY - height / 2).toFixed(2)} L ${(centerX + width / 2).toFixed(2)} ${(centerY - height / 2).toFixed(2)} L ${(centerX + width / 2).toFixed(2)} ${(centerY + height / 2).toFixed(2)} L ${(centerX - width / 2).toFixed(2)} ${(centerY + height / 2).toFixed(2)} Z`,
  };
}

function selectThingsInRingsZone(zoneId, view) {
  thingsInRingsSelectedZoneId = thingsInRingsSelectedZoneId === zoneId ? null : zoneId;
  renderThingsInRingsBoard(view);
  updateThingsInRingsButtons(view);
}

// --- Word packing -----------------------------------------------------------
// A zone is the set of points inside its "1" rings and outside its "0" rings.
// Chips are laid out in rows that follow that shape: for every row band the
// free x-intervals are derived from the circle equations, so a chip is placed
// only where its whole rectangle is legal. The font size is the largest one
// that shows every card; anything that still does not fit collapses into a
// "+N" chip that opens the full list.

function getThingsInRingsZonePackItems(cards) {
  return cards.map((card, index) => {
    const source = card.source === "clue" || card.source === "pending" ? card.source : "play";
    const text = card.thing_name || "?";
    return {
      key: `${source}|${text}`,
      text,
      kind: source,
      explainKey:
        source === "clue"
          ? "thingsRingsChipClue"
          : source === "pending"
            ? "thingsRingsChipPending"
            : "thingsRingsChipPlaced",
      card,
      index,
    };
  });
}

function createThingsInRingsMorePackItem(hiddenCount, totalCount) {
  return {
    key: `more|+${hiddenCount}`,
    text: `+${hiddenCount}`,
    kind: "more",
    label: `View all (${totalCount})`,
    hiddenCount,
  };
}

function createThingsInRingsPackedItemElement(item, fontSize) {
  let node;
  if (item.kind === "more") {
    node = document.createElement("button");
    node.type = "button";
    node.className = "things-rings-zone-more-btn packed";
    node.textContent = item.text;
    node.title = item.label;
    node.setAttribute("aria-label", item.label);
  } else {
    node = document.createElement("div");
    node.className = "things-rings-zone-card packed";
    if (item.kind === "clue") {
      node.classList.add("clue");
    }
    if (item.kind === "pending") {
      node.classList.add("pending");
    }
    decorateThingsInRingsExplainTarget(node, item.explainKey);
    node.textContent = item.text;
  }
  node.style.fontSize = `${fontSize}px`;
  return node;
}

// Chip sizes come from the real DOM (padding, border and font included) and
// are cached per text and font size.
function measureThingsInRingsPackItems(stage, items, fontSize) {
  const missing = [];
  const seen = new Set();
  items.forEach((item) => {
    const key = `${fontSize}|${item.key}`;
    if (thingsInRingsPackedSizeCache.has(key) || seen.has(key)) {
      return;
    }
    seen.add(key);
    missing.push({ key, item });
  });
  if (missing.length) {
    const probe = document.createElement("div");
    probe.className = "things-rings-pack-probe";
    probe.setAttribute("aria-hidden", "true");
    missing.forEach(({ item }) => probe.appendChild(createThingsInRingsPackedItemElement(item, fontSize)));
    stage.appendChild(probe);
    Array.from(probe.children).forEach((node, index) => {
      const rect = node.getBoundingClientRect();
      thingsInRingsPackedSizeCache.set(missing[index].key, { width: rect.width, height: rect.height });
    });
    probe.remove();
  }
  return items.map((item) => {
    const size = thingsInRingsPackedSizeCache.get(`${fontSize}|${item.key}`);
    return { ...item, width: size.width, height: size.height };
  });
}

function getThingsInRingsPackShape(stage, ringCount, zoneId, center) {
  const rect = stage.getBoundingClientRect();
  const circles = getThingsInRingsCircleGeometry(stage, ringCount);
  const inside = zoneId.split("").map((char) => char === "1");
  let top = 0;
  let bottom = rect.height;
  circles.forEach((circle, index) => {
    if (!inside[index]) {
      return;
    }
    top = Math.max(top, circle.cy - circle.radius);
    bottom = Math.min(bottom, circle.cy + circle.radius);
  });
  const obstacles = Array.from(stage.querySelectorAll(".things-rings-circle-label")).map((node) => {
    const labelRect = node.getBoundingClientRect();
    return {
      left: labelRect.left - rect.left,
      top: labelRect.top - rect.top,
      right: labelRect.right - rect.left,
      bottom: labelRect.bottom - rect.top,
    };
  });
  return { width: rect.width, height: rect.height, circles, inside, obstacles, top, bottom, center };
}

function intersectThingsInRingsIntervals(intervals, low, high) {
  const result = [];
  intervals.forEach(([start, end]) => {
    const nextStart = Math.max(start, low);
    const nextEnd = Math.min(end, high);
    if (nextEnd - nextStart >= 1) {
      result.push([nextStart, nextEnd]);
    }
  });
  return result;
}

function subtractThingsInRingsIntervals(intervals, low, high) {
  const result = [];
  intervals.forEach(([start, end]) => {
    if (high <= start || low >= end) {
      result.push([start, end]);
      return;
    }
    if (low - start >= 1) {
      result.push([start, low]);
    }
    if (end - high >= 1) {
      result.push([high, end]);
    }
  });
  return result;
}

// x-intervals where a full-height chip may sit in the band [yTop, yBottom].
// Inside rings: both band edges must stay within the (shrunk) circle. Outside
// rings: the chip must not touch the (grown) circle anywhere in the band.
function getThingsInRingsBandFreeIntervals(shape, yTop, yBottom, profile) {
  if (yTop < profile.stagePad || yBottom > shape.height - profile.stagePad) {
    return [];
  }
  let intervals = [[profile.stagePad, shape.width - profile.stagePad]];
  for (let index = 0; index < shape.circles.length; index += 1) {
    const circle = shape.circles[index];
    if (shape.inside[index]) {
      const radius = circle.radius - profile.margin;
      const far = Math.max(Math.abs(yTop - circle.cy), Math.abs(yBottom - circle.cy));
      if (far >= radius) {
        return [];
      }
      const half = Math.sqrt(radius * radius - far * far);
      intervals = intersectThingsInRingsIntervals(intervals, circle.cx - half, circle.cx + half);
    } else {
      const radius = circle.radius + profile.margin;
      const dyTop = yTop - circle.cy;
      const dyBottom = yBottom - circle.cy;
      const near = dyTop > 0 ? dyTop : dyBottom < 0 ? -dyBottom : 0;
      if (near >= radius) {
        continue;
      }
      const half = Math.sqrt(radius * radius - near * near);
      intervals = subtractThingsInRingsIntervals(intervals, circle.cx - half, circle.cx + half);
    }
    if (!intervals.length) {
      return [];
    }
  }
  shape.obstacles.forEach((obstacle) => {
    if (yTop < obstacle.bottom + profile.obstaclePad && yBottom > obstacle.top - profile.obstaclePad) {
      intervals = subtractThingsInRingsIntervals(
        intervals,
        obstacle.left - profile.obstaclePad,
        obstacle.right + profile.obstaclePad
      );
    }
  });
  return intervals;
}

// Fills row bands from startY downwards, left to right, then centres each run
// of chips inside the interval it occupies.
function packThingsInRingsRows(shape, items, profile, startY, rowHeight) {
  const placements = [];
  const pitch = rowHeight + profile.gapY;
  let index = 0;
  let top = startY;
  while (index < items.length && top + rowHeight <= shape.bottom + 0.01) {
    const free = getThingsInRingsBandFreeIntervals(shape, top, top + rowHeight, profile);
    const runs = [];
    let run = null;
    let slot = 0;
    let cursor = free.length ? free[0][0] : 0;
    while (index < items.length && slot < free.length) {
      const item = items[index];
      const left = Math.max(cursor, free[slot][0]);
      if (left + item.width <= free[slot][1] + 0.01) {
        if (!run || run.slot !== slot) {
          run = { slot, items: [] };
          runs.push(run);
        }
        run.items.push({ item, left });
        cursor = left + item.width + profile.gapX;
        index += 1;
      } else {
        slot += 1;
        if (slot < free.length) {
          cursor = free[slot][0];
        }
      }
    }
    runs.forEach((entry) => {
      const [low, high] = free[entry.slot];
      const first = entry.items[0];
      const last = entry.items[entry.items.length - 1];
      const usedRight = last.left + last.item.width;
      const shift = Math.max(0, Math.min((low + high - first.left - usedRight) / 2, high - usedRight));
      entry.items.forEach((placed) => {
        placements.push({ item: placed.item, left: placed.left + shift, top });
      });
    });
    top += pitch;
  }
  return { placements, placedCount: index };
}

// Tries row offsets starting from the one that centres the block on the zone,
// nearest first, and keeps the first that shows every item. When nothing shows
// everything it keeps the offset that shows the most.
function getThingsInRingsBestPack(shape, items, profile, fontSize) {
  const empty = { fontSize, placements: [], placedCount: 0, score: 0 };
  const rowHeight = items.reduce((max, item) => Math.max(max, item.height), 0);
  if (!items.length || !(rowHeight > 0)) {
    return empty;
  }
  const pitch = rowHeight + profile.gapY;
  const firstStart = Math.max(shape.top + profile.margin, profile.stagePad);
  const lastStart = shape.bottom - rowHeight;
  if (lastStart < firstStart) {
    return empty;
  }
  const step = Math.max(1, pitch / THINGS_IN_RINGS_PACK_OFFSET_DIVISIONS);
  const topPack = packThingsInRingsRows(shape, items, profile, firstStart, rowHeight);
  const blockHeight = topPack.placements.length
    ? topPack.placements[topPack.placements.length - 1].top + rowHeight - topPack.placements[0].top
    : rowHeight;
  const idealStart = Math.min(lastStart, Math.max(firstStart, shape.center.y - blockHeight / 2));
  const candidates = [];
  for (let start = firstStart; start <= lastStart + 0.01; start += step) {
    candidates.push({ start, distance: Math.abs(start - idealStart) });
  }
  candidates.sort((a, b) => a.distance - b.distance);
  let best = empty;
  candidates.forEach((candidate) => {
    if (best.placedCount === items.length) {
      return;
    }
    const packed = packThingsInRingsRows(shape, items, profile, candidate.start, rowHeight);
    const score = packed.placedCount * 1000 - candidate.distance;
    if (!best.placements.length || score > best.score) {
      best = { fontSize, placements: packed.placements, placedCount: packed.placedCount, score };
    }
  });
  return best;
}

// Point of the zone that is furthest from every boundary, used only when a
// single "+N" chip has to stand alone.
function getThingsInRingsZoneAnchor(shape) {
  const step = 4;
  let best = null;
  for (let y = step / 2; y < shape.height; y += step) {
    for (let x = step / 2; x < shape.width; x += step) {
      let clearance = Math.min(x, shape.width - x, y, shape.height - y);
      for (let index = 0; index < shape.circles.length && clearance > 0; index += 1) {
        const circle = shape.circles[index];
        const distance = Math.hypot(x - circle.cx, y - circle.cy);
        clearance = Math.min(clearance, shape.inside[index] ? circle.radius - distance : distance - circle.radius);
      }
      if (clearance > 0 && (!best || clearance > best.clearance)) {
        best = { x, y, clearance };
      }
    }
  }
  return best;
}

// Lays out one zone. fontSizes defaults to the profile's ladder; a single-size
// ladder with allowOverflow = false is used to test whether a larger size still
// shows every card.
function layoutThingsInRingsZonePack(stage, shape, zone, cards, profile, fontSizes, allowOverflow = true) {
  const sizes = fontSizes && fontSizes.length ? fontSizes : profile.fontSizes;
  const signature = [
    sizes.join(","),
    shape.width.toFixed(1),
    shape.height.toFixed(1),
    zone.zone_id,
    cards.map((card) => `${card.source}:${card.thing_name}`).join(","),
  ].join("|");
  if (thingsInRingsPackLayoutCache.has(signature)) {
    return thingsInRingsPackLayoutCache.get(signature);
  }
  const items = getThingsInRingsZonePackItems(cards);
  const smallest = sizes[sizes.length - 1];
  let layout = { fontSize: smallest, placements: [], placedCount: 0, showsAll: false };
  sizes.forEach((fontSize) => {
    if (layout.showsAll) {
      return;
    }
    const measured = measureThingsInRingsPackItems(stage, items, fontSize);
    const attempt = getThingsInRingsBestPack(shape, measured, profile, fontSize);
    layout = { ...attempt, showsAll: attempt.placedCount === items.length };
  });
  if (!layout.showsAll && allowOverflow) {
    // Even the smallest size cannot show every card: keep the words that fit
    // and add a "+N" chip that opens the full list.
    const moreItems = [];
    for (let hidden = 1; hidden < cards.length; hidden += 1) {
      moreItems.push(createThingsInRingsMorePackItem(hidden, cards.length));
    }
    const moreSizes = measureThingsInRingsPackItems(stage, moreItems, smallest);
    let shown = layout.placedCount;
    let resolved = null;
    while (shown > 0 && !resolved) {
      const withMore = measureThingsInRingsPackItems(stage, items.slice(0, shown), smallest).concat(
        moreSizes[cards.length - shown - 1]
      );
      const attempt = getThingsInRingsBestPack(shape, withMore, profile, smallest);
      if (attempt.placedCount === withMore.length) {
        resolved = attempt;
      } else {
        shown = Math.min(shown - 1, attempt.placedCount - 1);
      }
    }
    if (!resolved && moreSizes.length) {
      const more = moreSizes[moreSizes.length - 1];
      const anchor = getThingsInRingsZoneAnchor(shape);
      if (anchor && Math.hypot(more.width, more.height) / 2 <= anchor.clearance) {
        resolved = {
          fontSize: smallest,
          placedCount: 0,
          placements: [{ item: more, left: anchor.x - more.width / 2, top: anchor.y - more.height / 2 }],
        };
      }
    }
    layout = { ...(resolved || { fontSize: smallest, placements: [], placedCount: 0 }), showsAll: false };
  }
  if (thingsInRingsPackLayoutCache.size > 400) {
    thingsInRingsPackLayoutCache.clear();
  }
  thingsInRingsPackLayoutCache.set(signature, layout);
  return layout;
}

// Packs every zone of the board. Neighbouring zones read better when their
// words are within two font steps, so a zone that chose a smaller size is
// raised to that size whenever every card still fits.
function appendThingsInRingsZoneClouds(zoneLayer, stage, entries, view, ringCount) {
  const stageWidth = stage.getBoundingClientRect().width;
  if (!stageWidth) {
    return;
  }
  const profile =
    stageWidth < THINGS_IN_RINGS_PACK_COMPACT_WIDTH
      ? THINGS_IN_RINGS_PACK_PROFILES.compact
      : THINGS_IN_RINGS_PACK_PROFILES.regular;
  const packed = entries
    .map((entry) => {
      const cards = getThingsInRingsZoneCards(entry.zone, view);
      if (!cards.length) {
        return null;
      }
      const shape = getThingsInRingsPackShape(stage, ringCount, entry.zone.zone_id, entry.geometry.center);
      return { zone: entry.zone, cards, shape, layout: layoutThingsInRingsZonePack(stage, shape, entry.zone, cards, profile) };
    })
    .filter(Boolean);
  const largest = packed.reduce((max, entry) => Math.max(max, entry.layout.fontSize), 0);
  const cap = largest - THINGS_IN_RINGS_PACK_MAX_SPREAD;
  packed.forEach((entry) => {
    if (entry.layout.fontSize >= cap) {
      return;
    }
    const raised = layoutThingsInRingsZonePack(stage, entry.shape, entry.zone, entry.cards, profile, [cap], false);
    if (raised.showsAll) {
      entry.layout = raised;
    }
  });

  packed.forEach((entry) => {
    const cloud = document.createElement("div");
    cloud.className = "things-rings-zone-cloud";
    cloud.dataset.zoneId = entry.zone.zone_id;
    entry.layout.placements.forEach((placement) => {
      const node = createThingsInRingsPackedItemElement(placement.item, entry.layout.fontSize);
      node.style.left = `${placement.left.toFixed(1)}px`;
      node.style.top = `${placement.top.toFixed(1)}px`;
      if (placement.item.kind === "more") {
        node.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          openThingsInRingsZoneModal(entry.zone.zone_id);
        });
      }
      cloud.appendChild(node);
    });
    zoneLayer.appendChild(cloud);
  });
}

function buildThingsInRingsZoneMap(zoneLayer, stage, zones, view, ringCount) {
  const rect = stage.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    return;
  }
  const canPlace = isThingsInRingsActionAvailable("submit_play");
  const svg = document.createElementNS(THINGS_IN_RINGS_ZONE_SVG_NS, "svg");
  svg.classList.add("things-rings-zone-map");
  svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  zoneLayer.appendChild(svg);

  const entries = [];
  zones.forEach((zone) => {
    const geometry = getThingsInRingsZoneGeometry(stage, ringCount, zone.zone_id);
    if (!geometry) {
      return;
    }
    const path = document.createElementNS(THINGS_IN_RINGS_ZONE_SVG_NS, "path");
    path.setAttribute("d", geometry.path);
    path.classList.add("things-rings-zone-shape");
    path.classList.add(`inside-count-${zone.zone_id.split("").filter((char) => char === "1").length}`);
    if (thingsInRingsSelectedZoneId === zone.zone_id && canPlace) {
      path.classList.add("selected");
    }
    path.setAttribute("aria-label", `${zone.title || zone.zone_id}${zone.subtitle ? `. ${zone.subtitle}` : ""}`);
    if (canPlace) {
      path.classList.add("clickable");
      path.setAttribute("tabindex", "0");
      path.setAttribute("role", "button");
      path.addEventListener("click", () => {
        selectThingsInRingsZone(zone.zone_id, view);
      });
      path.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectThingsInRingsZone(zone.zone_id, view);
        }
      });
    }
    svg.appendChild(path);
    entries.push({ zone, geometry });
  });
  appendThingsInRingsZoneClouds(zoneLayer, stage, entries, view, ringCount);
}

function getThingsInRingsOutsideZoneId(ringCount) {
  return "0".repeat(Math.max(1, ringCount));
}

function openThingsInRingsZoneModal(zoneId) {
  thingsInRingsExpandedZoneId = zoneId;
  renderThingsInRingsZoneModal(currentThingsInRingsView);
}

function closeThingsInRingsZoneModal() {
  thingsInRingsExpandedZoneId = null;
  if (thingsInRingsZoneModal) {
    setModalVisible(thingsInRingsZoneModal, false);
  }
}

function renderThingsInRingsZoneModal(view) {
  if (!thingsInRingsZoneModal || !thingsInRingsZoneModalList || !thingsInRingsExpandedZoneId) {
    return;
  }
  const zones = Array.isArray(view && view.zones) ? view.zones : [];
  const zone = zones.find((entry) => entry.zone_id === thingsInRingsExpandedZoneId);
  if (!zone) {
    closeThingsInRingsZoneModal();
    return;
  }
  const cards = getThingsInRingsZoneCards(zone, view || {});
  if (thingsInRingsZoneModalTitle) {
    thingsInRingsZoneModalTitle.textContent = zone.title || zone.zone_id;
  }
  if (thingsInRingsZoneModalSubtitle) {
    const subtitle = zone.subtitle || "";
    thingsInRingsZoneModalSubtitle.textContent = subtitle ? `${subtitle} · ${cards.length} cards` : `${cards.length} cards`;
  }
  thingsInRingsZoneModalList.innerHTML = "";
  if (!cards.length) {
    const empty = document.createElement("div");
    empty.className = "things-rings-zone-empty";
    empty.textContent = "No cards in this zone yet.";
    thingsInRingsZoneModalList.appendChild(empty);
  } else {
    cards.forEach((card) => {
      const row = document.createElement("div");
      row.className = "things-rings-zone-modal-item";
      appendThingsInRingsCardChip(row, card);
      if (card.source === "clue" || card.source === "pending") {
        const badge = document.createElement("span");
        badge.className = `things-rings-zone-modal-badge ${card.source}`;
        badge.textContent = card.source === "clue" ? "Clue" : "Pending";
        row.appendChild(badge);
      }
      thingsInRingsZoneModalList.appendChild(row);
    });
  }
  setModalVisible(thingsInRingsZoneModal, true);
}

function createThingsInRingsZoneRegion(zone, view, ringCount, layout, options = {}) {
  if (!options.outside) {
    return document.createDocumentFragment();
  }

  const canPlace = isThingsInRingsActionAvailable("submit_play");
  const cards = getThingsInRingsZoneCards(zone, view);
  const previewLimit = options.previewLimit || layout.previewLimit || 4;
  const region = document.createElement("div");
  region.className = "things-rings-zone";
  region.style.setProperty("--zone-x", `${layout.x}%`);
  region.style.setProperty("--zone-y", `${layout.y}%`);
  region.style.setProperty("--zone-w", `${layout.w}%`);
  region.style.setProperty("--zone-h", `${layout.h}%`);
  if (options.outside) {
    region.classList.add("outside");
  }
  if (thingsInRingsSelectedZoneId === zone.zone_id && canPlace) {
    region.classList.add("selected");
  }
  if (canPlace) {
    region.classList.add("clickable");
    region.setAttribute("role", "button");
    region.setAttribute("tabindex", "0");
    region.setAttribute("aria-pressed", (thingsInRingsSelectedZoneId === zone.zone_id).toString());
    const selectZone = () => {
      thingsInRingsSelectedZoneId = thingsInRingsSelectedZoneId === zone.zone_id ? null : zone.zone_id;
      renderThingsInRingsBoard(view);
      updateThingsInRingsButtons(view);
    };
    region.addEventListener("click", selectZone);
    region.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectZone();
      }
    });
  }
  region.setAttribute("aria-label", `${zone.title || zone.zone_id}${zone.subtitle ? `. ${zone.subtitle}` : ""}`);

  if (options.outside) {
    const titleRow = document.createElement("div");
    titleRow.className = "things-rings-zone-title-row";

    const title = document.createElement("div");
    title.className = "things-rings-zone-title";
    title.textContent = zone.title || zone.zone_id;
    titleRow.appendChild(title);

    const count = document.createElement("span");
    count.className = "things-rings-zone-count";
    count.textContent = String(cards.length);
    titleRow.appendChild(count);
    region.appendChild(titleRow);

    const subtitle = document.createElement("div");
    subtitle.className = "things-rings-zone-subtitle";
    subtitle.textContent = zone.subtitle || "";
    region.appendChild(subtitle);
  }

  const list = document.createElement("div");
  list.className = "things-rings-zone-cards";
  const previewCards = cards.slice(0, previewLimit);
  previewCards.forEach((card) => appendThingsInRingsCardChip(list, card));
  if (!previewCards.length && options.outside) {
    const empty = document.createElement("div");
    empty.className = "things-rings-zone-empty";
    empty.textContent = options.outside ? "Nothing outside yet." : "Empty";
    list.appendChild(empty);
  }
  region.appendChild(list);

  const footer = document.createElement("div");
  footer.className = "things-rings-zone-footer";
  if (cards.length > previewLimit) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "things-rings-zone-more-btn";
    moreBtn.textContent = `View all (${cards.length})`;
    moreBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openThingsInRingsZoneModal(zone.zone_id);
    });
    footer.appendChild(moreBtn);
  }
  region.appendChild(footer);
  return region;
}

function renderThingsInRingsHand(view) {
  if (!thingsInRingsHand) {
    return;
  }
  thingsInRingsHand.innerHTML = "";
  const hand = Array.isArray(view.your_hand) ? view.your_hand : [];
  const canPlace = isThingsInRingsActionAvailable("submit_play");
  if (!hand.length) {
    const empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = view.you_gave_up
      ? "You gave up this round."
      : view.phase === "agent_seed"
        ? "Your hand arrives once the Agent has placed the opening clues."
        : view.your_role === "knower" ? "The Knower has no public hand." : "Your hand is empty.";
    thingsInRingsHand.appendChild(empty);
    return;
  }
  hand.forEach((card, index) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "things-rings-card";
    if (thingsInRingsSelectedHandIndex === index) {
      btn.classList.add("selected");
    }
    btn.disabled = !canPlace;
    btn.textContent = card.name || "?";
    btn.addEventListener("click", () => {
      thingsInRingsSelectedHandIndex = thingsInRingsSelectedHandIndex === index ? null : index;
      renderThingsInRingsHand(view);
      renderThingsInRingsBoard(view);
      updateThingsInRingsButtons(view);
    });
    thingsInRingsHand.appendChild(btn);
  });
}

function renderThingsInRingsBoard(view) {
  if (!thingsInRingsBoard) {
    return;
  }
  thingsInRingsBoard.innerHTML = "";
  const zones = Array.isArray(view.zones) ? view.zones : [];
  const rings = Array.isArray(view.rings) ? view.rings : [];
  const ringCount = rings.length;
  const outsideZoneId = getThingsInRingsOutsideZoneId(ringCount);
  const outsideZone = zones.find((zone) => zone.zone_id === outsideZoneId) || null;
  const shell = document.createElement("div");
  shell.className = `things-rings-board-shell ring-count-${ringCount}`;

  const stage = document.createElement("div");
  stage.className = `things-rings-board-stage ring-count-${ringCount}`;
  shell.appendChild(stage);

  const circleLayouts = THINGS_IN_RINGS_CIRCLE_LAYOUTS[ringCount] || [];
  rings.forEach((ring, index) => {
    const layout = circleLayouts[index];
    if (!layout) {
      return;
    }
    const circle = document.createElement("div");
    const theme = THINGS_IN_RINGS_RING_THEMES[ring.type] || "generic";
    circle.className = `things-rings-circle ${theme}`;
    circle.style.setProperty("--circle-left", `${layout.left}%`);
    circle.style.setProperty("--circle-top", `${layout.top}%`);
    circle.style.setProperty("--circle-size", `${layout.size}%`);
    stage.appendChild(circle);

    const label = document.createElement("div");
    label.className = `things-rings-circle-label ${theme}`;
    label.style.setProperty("--circle-label-left", `${layout.labelLeft}%`);
    label.style.setProperty("--circle-label-top", `${layout.labelTop}%`);
    label.textContent = ring.label || ring.type || "?";
    stage.appendChild(label);
  });

  const zoneLayer = document.createElement("div");
  zoneLayer.className = "things-rings-zone-layer";
  stage.appendChild(zoneLayer);

  if (outsideZone) {
    const outsideWrap = document.createElement("div");
    outsideWrap.className = "things-rings-outside-wrap";
    outsideWrap.appendChild(
      createThingsInRingsZoneRegion(outsideZone, view, ringCount, { x: 50, y: 50, w: 100, h: 100 }, {
        outside: true,
        previewLimit: THINGS_IN_RINGS_OUTSIDE_PREVIEW_LIMIT[ringCount] || 8,
      })
    );
    shell.appendChild(outsideWrap);
  }

  thingsInRingsBoard.appendChild(shell);
  buildThingsInRingsZoneMap(
    zoneLayer,
    stage,
    zones.filter((zone) => zone.zone_id !== outsideZoneId),
    view,
    ringCount
  );

  if (thingsInRingsExpandedZoneId) {
    renderThingsInRingsZoneModal(view);
  }
}

function resetThingsInRingsDecision(autoMemberships) {
  const next = Array.isArray(autoMemberships) ? autoMemberships : [];
  thingsInRingsDecisionMemberships = next.map((value) => (typeof value === "boolean" ? value : null));
}

function getThingsInRingsDecisionContext(view) {
  if (view.phase === "judge" && view.pending_judgement) {
    return {
      key: `judge:${view.pending_judgement.thing_card ? view.pending_judgement.thing_card.id : "?"}:${view.pending_judgement.proposed_zone_id}`,
      autoMemberships: view.pending_judgement.auto_memberships || [],
      cardName: view.pending_judgement.thing_card ? view.pending_judgement.thing_card.name : "?",
      mode: "judge",
      playerName: view.pending_judgement.player_name || "Unknown player",
      proposedZoneId: view.pending_judgement.proposed_zone_id || "",
    };
  }
  if (view.phase === "seed_clues" && view.your_role === "knower") {
    const seedHand = Array.isArray(view.seed_hand) ? view.seed_hand : [];
    const selected = seedHand[thingsInRingsSelectedSeedIndex];
    if (selected) {
      return {
        key: `seed:${selected.id}`,
        autoMemberships: selected.auto_memberships || [],
        cardName: selected.name || "?",
        mode: "seed",
      };
    }
  }
  return null;
}

function getThingsInRingsJudgeOutcome(view, context) {
  if (!context || context.mode !== "judge") {
    return null;
  }
  if (
    !Array.isArray(thingsInRingsDecisionMemberships) ||
    thingsInRingsDecisionMemberships.length !== (view.rings || []).length ||
    !thingsInRingsDecisionMemberships.every((value) => typeof value === "boolean")
  ) {
    return null;
  }
  const proposedZoneId = context.proposedZoneId || "";
  const actualZoneId = thingsInRingsDecisionMemberships.map((value) => (value ? "1" : "0")).join("");
  const mismatches = [];
  const rings = Array.isArray(view.rings) ? view.rings : [];
  for (let index = 0; index < actualZoneId.length; index += 1) {
    const proposedFits = proposedZoneId[index] === "1";
    const actualFits = actualZoneId[index] === "1";
    if (proposedFits === actualFits) {
      continue;
    }
    const ringLabel = rings[index] && rings[index].label ? rings[index].label : `Ring ${index + 1}`;
    mismatches.push(`${ringLabel} ring guessed ${proposedFits ? "Fits" : "Not Fit"}, actual is ${actualFits ? "Fits" : "Not Fit"}`);
  }
  return {
    correct: proposedZoneId === actualZoneId,
    actualZoneId,
    mismatches,
  };
}

function renderThingsInRingsKnowerArea(view) {
  if (!thingsInRingsKnowerArea || !thingsInRingsKnowerCards || !thingsInRingsDecisionRings) {
    return;
  }
  const isKnower = view.your_role === "knower";
  const showArea = isKnower && (view.phase === "seed_clues" || view.phase === "judge");
  thingsInRingsKnowerArea.classList.toggle("hidden", !showArea);
  thingsInRingsKnowerArea.setAttribute("aria-hidden", (!showArea).toString());
  if (!showArea) {
    thingsInRingsKnowerCards.innerHTML = "";
    thingsInRingsDecisionRings.innerHTML = "";
    if (thingsInRingsDecisionCard) {
      thingsInRingsDecisionCard.textContent = "";
      thingsInRingsDecisionCard.classList.add("hidden");
      thingsInRingsDecisionCard.setAttribute("aria-hidden", "true");
    }
    return;
  }

  const isSeed = view.phase === "seed_clues";
  if (thingsInRingsKnowerTitle) {
    thingsInRingsKnowerTitle.textContent = isSeed ? "Clue Setup" : "Judge Placement";
  }
  if (thingsInRingsKnowerPrompt) {
    thingsInRingsKnowerPrompt.textContent = isSeed
      ? "Pick one clue card and decide the non-word rings."
      : "Confirm whether the played card fits each non-word ring.";
  }

  thingsInRingsKnowerCards.innerHTML = "";
  if (isSeed) {
    const seedHand = Array.isArray(view.seed_hand) ? view.seed_hand : [];
    if (thingsInRingsSelectedSeedIndex !== null && !seedHand[thingsInRingsSelectedSeedIndex]) {
      thingsInRingsSelectedSeedIndex = null;
    }
    seedHand.forEach((card, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "things-rings-card";
      if (thingsInRingsSelectedSeedIndex === index) {
        btn.classList.add("selected");
      }
      btn.textContent = card.name || "?";
      btn.addEventListener("click", () => {
        const same = thingsInRingsSelectedSeedIndex === index;
        thingsInRingsSelectedSeedIndex = same ? null : index;
        thingsInRingsDecisionContextKey = null;
        renderThingsInRingsKnowerArea(view);
      });
      thingsInRingsKnowerCards.appendChild(btn);
    });
  }

  const context = getThingsInRingsDecisionContext(view);
  if (!context) {
    thingsInRingsDecisionRings.innerHTML = "";
    if (thingsInRingsDecisionCard) {
      thingsInRingsDecisionCard.textContent = "";
      thingsInRingsDecisionCard.classList.add("hidden");
      thingsInRingsDecisionCard.setAttribute("aria-hidden", "true");
    }
    updateThingsInRingsButtons(view);
    return;
  }

  if (thingsInRingsDecisionContextKey !== context.key) {
    resetThingsInRingsDecision(context.autoMemberships);
    thingsInRingsDecisionContextKey = context.key;
  }

  if (thingsInRingsDecisionCard) {
    thingsInRingsDecisionCard.innerHTML = "";
    const name = document.createElement("div");
    name.className = "things-rings-decision-card-name";
    name.textContent = context.cardName;
    thingsInRingsDecisionCard.appendChild(name);

    if (context.mode === "judge") {
      const proposedZoneLabel = formatThingsInRingsZoneLabel(view, context.proposedZoneId);
      const meta = document.createElement("div");
      meta.className = "things-rings-decision-card-meta";

      const playerChip = document.createElement("span");
      playerChip.className = "things-rings-decision-meta-chip";
      playerChip.textContent = `Played by: ${context.playerName}`;
      meta.appendChild(playerChip);

      const zoneChip = document.createElement("span");
      zoneChip.className = "things-rings-decision-meta-chip";
      zoneChip.textContent = `Initial zone: ${proposedZoneLabel}`;
      meta.appendChild(zoneChip);

      const outcome = getThingsInRingsJudgeOutcome(view, context);
      if (outcome) {
        const outcomeChip = document.createElement("span");
        outcomeChip.className = "things-rings-decision-meta-chip";
        outcomeChip.textContent = outcome.correct ? "Judgement: Correct guess" : "Judgement: Wrong guess";
        meta.appendChild(outcomeChip);

        if (!outcome.correct) {
          const actualZoneLabel = formatThingsInRingsZoneLabel(view, outcome.actualZoneId);
          const reasonChip = document.createElement("span");
          reasonChip.className = "things-rings-decision-meta-chip subtle";
          reasonChip.textContent = outcome.mismatches.length
            ? `Mismatch: ${outcome.mismatches.join("; ")}`
            : `Mismatch: guessed ${proposedZoneLabel}, actual is ${actualZoneLabel}`;
          meta.appendChild(reasonChip);
        }
      }

      thingsInRingsDecisionCard.appendChild(meta);
    }
    thingsInRingsDecisionCard.classList.remove("hidden");
    thingsInRingsDecisionCard.setAttribute("aria-hidden", "false");
  }

  thingsInRingsDecisionRings.innerHTML = "";
  const rings = Array.isArray(view.rings) ? view.rings : [];
  rings.forEach((ring, index) => {
    const row = document.createElement("div");
    row.className = "things-rings-decision-row";

    const header = document.createElement("div");
    header.className = "things-rings-decision-header";
    header.textContent = `${ring.label} Ring`;

    const rule = document.createElement("div");
    rule.className = "things-rings-decision-rule";
    rule.textContent = ring.rule_text || "Hidden Rule";

    const actions = document.createElement("div");
    actions.className = "things-rings-decision-actions";
    const autoValue = Array.isArray(context.autoMemberships) ? context.autoMemberships[index] : null;
    if (typeof autoValue === "boolean") {
      const chip = document.createElement("span");
      chip.className = `things-rings-auto-chip ${autoValue ? "yes" : "no"}`;
      chip.textContent = autoValue ? "Auto: Fits" : "Auto: Not Fit";
      actions.appendChild(chip);
      thingsInRingsDecisionMemberships[index] = autoValue;
    } else {
      const yesBtn = document.createElement("button");
      yesBtn.type = "button";
      yesBtn.className = "things-rings-decision-btn";
      yesBtn.textContent = "Fits";
      yesBtn.classList.toggle("selected", thingsInRingsDecisionMemberships[index] === true);
      yesBtn.addEventListener("click", () => {
        thingsInRingsDecisionMemberships[index] = true;
        renderThingsInRingsKnowerArea(view);
      });
      const noBtn = document.createElement("button");
      noBtn.type = "button";
      noBtn.className = "things-rings-decision-btn";
      noBtn.textContent = "Not Fit";
      noBtn.classList.toggle("selected", thingsInRingsDecisionMemberships[index] === false);
      noBtn.addEventListener("click", () => {
        thingsInRingsDecisionMemberships[index] = false;
        renderThingsInRingsKnowerArea(view);
      });
      actions.appendChild(yesBtn);
      actions.appendChild(noBtn);
    }

    row.appendChild(header);
    row.appendChild(rule);
    row.appendChild(actions);
    thingsInRingsDecisionRings.appendChild(row);
  });
  updateThingsInRingsButtons(view);
}

function renderThingsInRingsPlayers(view) {
  if (!thingsInRingsPlayers) {
    return;
  }
  thingsInRingsPlayers.innerHTML = "";
  (view.players || []).forEach((player) => {
    const row = document.createElement("div");
    row.className = "player-row";
    const tags = [player.role === "knower" ? "knower" : "finder"];
    if (player.gave_up) {
      tags.push("gave up");
    } else {
      tags.push(`${player.cards_left} cards`);
    }
    tags.push(`${player.wins} wins`);
    if (player.is_current) {
      tags.push("turn");
    }
    const suffix = tags.length ? ` (${tags.join(", ")})` : "";
    row.textContent = `${(player.seat ?? 0) + 1}. ${player.name || "Player"}${suffix}`;
    thingsInRingsPlayers.appendChild(row);
  });
}

function renderThingsInRingsLastResolution(view) {
  if (!thingsInRingsLastResolution || !thingsInRingsLastResolutionBody) {
    return;
  }
  const resolution = view.last_resolution;
  if (!resolution) {
    thingsInRingsLastResolution.classList.add("hidden");
    thingsInRingsLastResolution.setAttribute("aria-hidden", "true");
    thingsInRingsLastResolutionBody.textContent = "-";
    return;
  }
  const playerName = findPlayerName(view, resolution.player_id);
  const result = resolution.correct ? "Correct" : "Wrong";
  const replacement = resolution.drew_replacement ? " Drew 1 replacement card." : "";
  thingsInRingsLastResolutionBody.textContent = `${playerName} placed ${resolution.thing_name} into ${resolution.proposed_zone_id}. Actual zone: ${resolution.actual_zone_id}. ${result}.${replacement}`;
  if (resolution.judge_source === "agent" || resolution.agent_reason) {
    // The reason may quote a hidden rule, so the server only sends it once the round is over.
    const note = document.createElement("div");
    note.className = "things-rings-resolution-agent";
    note.textContent = "🤖 Judged by the Agent." + (resolution.agent_reason ? " Reason: " + resolution.agent_reason : "");
    thingsInRingsLastResolutionBody.appendChild(note);
  }
  thingsInRingsLastResolution.classList.remove("hidden");
  thingsInRingsLastResolution.setAttribute("aria-hidden", "false");
}

function renderThingsInRingsGiveUpNotice(view) {
  if (!thingsInRingsGiveUpNotice || !thingsInRingsGiveUpNoticeBody) {
    return;
  }
  const last = view.last_give_up;
  if (!last || !last.player_id) {
    thingsInRingsGiveUpNotice.classList.add("hidden");
    thingsInRingsGiveUpNotice.setAttribute("aria-hidden", "true");
    thingsInRingsGiveUpNoticeBody.textContent = "-";
    return;
  }
  const playerName = last.player_name || findPlayerName(view, last.player_id);
  thingsInRingsGiveUpNoticeBody.textContent = `${playerName} gave up and is out of this round.`;
  thingsInRingsGiveUpNotice.classList.remove("hidden");
  thingsInRingsGiveUpNotice.setAttribute("aria-hidden", "false");
}

function isThingsInRingsPlacementReady(view) {
  if (!view || !isThingsInRingsActionAvailable("submit_play")) {
    return false;
  }
  if (thingsInRingsSelectedHandIndex === null || typeof thingsInRingsSelectedZoneId !== "string") {
    return false;
  }
  return Boolean(Array.isArray(view.your_hand) && view.your_hand[thingsInRingsSelectedHandIndex]);
}

// Once a hand card and a board zone are both chosen, the board goes under a
// translucent mask and the placement is confirmed in place.
function updateThingsInRingsConfirmMask(view) {
  if (!thingsInRingsConfirmMask) {
    return;
  }
  const wasVisible = !thingsInRingsConfirmMask.classList.contains("hidden");
  const ready = isThingsInRingsPlacementReady(view);
  thingsInRingsConfirmMask.classList.toggle("hidden", !ready);
  thingsInRingsConfirmMask.setAttribute("aria-hidden", (!ready).toString());
  if (!ready) {
    return;
  }
  const card = view.your_hand[thingsInRingsSelectedHandIndex];
  const cardName = card && card.name ? card.name : "?";
  const zoneLabel = formatThingsInRingsZoneLabel(view, thingsInRingsSelectedZoneId);
  if (thingsInRingsConfirmText) {
    thingsInRingsConfirmText.textContent = `Place "${cardName}" in ${zoneLabel}?`;
  }
  placeThingsInRingsConfirmPanel();
  if (wasVisible) {
    return;
  }
  const panel = thingsInRingsConfirmMask.querySelector(".things-rings-confirm-panel");
  if (panel && typeof panel.scrollIntoView === "function") {
    const rect = panel.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }
  if (thingsInRingsConfirmBtn) {
    thingsInRingsConfirmBtn.focus({ preventScroll: true });
  }
}

// Keep the panel off the zone being confirmed: it sits at the top of the mask
// when the chosen zone is in the lower half of the board, and at the bottom
// otherwise.
function placeThingsInRingsConfirmPanel() {
  if (!thingsInRingsConfirmMask) {
    return;
  }
  const maskRect = thingsInRingsConfirmMask.getBoundingClientRect();
  const node = thingsInRingsBoard
    ? thingsInRingsBoard.querySelector(".things-rings-zone-shape.selected, .things-rings-zone.outside.selected")
    : null;
  let placement = "bottom";
  if (node && maskRect.height > 0) {
    const rect = node.getBoundingClientRect();
    const centerY = rect.top + rect.height / 2 - maskRect.top;
    placement = centerY > maskRect.height / 2 ? "top" : "bottom";
  }
  thingsInRingsConfirmMask.dataset.placement = placement;
}

function cancelThingsInRingsPlacement() {
  const view = currentThingsInRingsView;
  if (!view || typeof thingsInRingsSelectedZoneId !== "string") {
    return;
  }
  thingsInRingsSelectedZoneId = null;
  renderThingsInRingsBoard(view);
  updateThingsInRingsButtons(view);
  const cardButtons = thingsInRingsHand ? thingsInRingsHand.querySelectorAll(".things-rings-card") : [];
  const cardButton = thingsInRingsSelectedHandIndex !== null ? cardButtons[thingsInRingsSelectedHandIndex] : null;
  if (cardButton && !cardButton.disabled) {
    cardButton.focus({ preventScroll: true });
  }
}

function updateThingsInRingsButtons(view) {
  updateThingsInRingsConfirmMask(view);
  if (thingsInRingsGiveUpBtn) {
    thingsInRingsGiveUpBtn.disabled = !isThingsInRingsActionAvailable("give_up");
  }
  if (thingsInRingsJudgeConfirmBtn) {
    const context = getThingsInRingsDecisionContext(view);
    const ready =
      context &&
      Array.isArray(thingsInRingsDecisionMemberships) &&
      thingsInRingsDecisionMemberships.length === (view.rings || []).length &&
      thingsInRingsDecisionMemberships.every((value) => typeof value === "boolean") &&
      (isThingsInRingsActionAvailable("submit_seed_clue") || isThingsInRingsActionAvailable("judge_play"));
    thingsInRingsJudgeConfirmBtn.disabled = !ready;
    thingsInRingsJudgeConfirmBtn.textContent = view.phase === "seed_clues" ? "Place Clue" : "Confirm Judgement";
  }
  if (thingsInRingsPlayAgainBtn) {
    thingsInRingsPlayAgainBtn.disabled = !isThingsInRingsActionAvailable("play_again");
  }
}

function submitThingsInRingsPlacement() {
  const view = currentThingsInRingsView;
  if (!isThingsInRingsPlacementReady(view)) {
    return;
  }
  sendAction({
    type: "submit_play",
    hand_index: thingsInRingsSelectedHandIndex,
    zone_id: thingsInRingsSelectedZoneId,
  });
  // Clear the pending choice right away so the mask closes and the next card
  // starts from a clean selection.
  thingsInRingsSelectedHandIndex = null;
  thingsInRingsSelectedZoneId = null;
  renderThingsInRingsHand(view);
  renderThingsInRingsBoard(view);
  updateThingsInRingsButtons(view);
}

function submitThingsInRingsDecision() {
  if (!currentThingsInRingsView) {
    return;
  }
  const memberships = Array.isArray(thingsInRingsDecisionMemberships)
    ? thingsInRingsDecisionMemberships.map((value) => value === true)
    : [];
  if (memberships.length !== (currentThingsInRingsView.rings || []).length) {
    return;
  }
  if (currentThingsInRingsView.phase === "seed_clues" && isThingsInRingsActionAvailable("submit_seed_clue")) {
    if (thingsInRingsSelectedSeedIndex === null) {
      return;
    }
    sendAction({
      type: "submit_seed_clue",
      hand_index: thingsInRingsSelectedSeedIndex,
      memberships,
    });
    thingsInRingsSelectedSeedIndex = null;
    thingsInRingsDecisionContextKey = null;
    return;
  }
  if (currentThingsInRingsView.phase === "judge" && isThingsInRingsActionAvailable("judge_play")) {
    sendAction({ type: "judge_play", memberships });
    thingsInRingsDecisionContextKey = null;
  }
}

// Giving up takes two clicks: the button opens a confirmation step first.
function openThingsInRingsGiveUpModal() {
  if (!thingsInRingsGiveUpModal || !isThingsInRingsActionAvailable("give_up")) {
    return;
  }
  thingsInRingsGiveUpReturnFocus = document.activeElement;
  setModalVisible(thingsInRingsGiveUpModal, true);
  if (thingsInRingsGiveUpCloseBtn) {
    thingsInRingsGiveUpCloseBtn.focus();
  }
}

function closeThingsInRingsGiveUpModal() {
  if (!thingsInRingsGiveUpModal || thingsInRingsGiveUpModal.classList.contains("hidden")) {
    return;
  }
  setModalVisible(thingsInRingsGiveUpModal, false);
  const target = thingsInRingsGiveUpReturnFocus && document.contains(thingsInRingsGiveUpReturnFocus)
    ? thingsInRingsGiveUpReturnFocus
    : thingsInRingsGiveUpBtn;
  thingsInRingsGiveUpReturnFocus = null;
  if (target && typeof target.focus === "function" && !target.disabled) {
    target.focus();
  }
}

function confirmThingsInRingsGiveUp() {
  const available = isThingsInRingsActionAvailable("give_up");
  closeThingsInRingsGiveUpModal();
  if (available) {
    sendAction({ type: "give_up" });
  }
}

function renderThingsInRingsAgentNote(view) {
  if (!thingsInRingsAgentNote) {
    return;
  }
  const pending = !!view.agent_pending && !view.game_over;
  const reveal = !!(view.game_over && view.agent_seed_reason);
  const show = pending || reveal;
  thingsInRingsAgentNote.classList.toggle("hidden", !show);
  thingsInRingsAgentNote.setAttribute("aria-hidden", (!show).toString());
  thingsInRingsAgentNote.innerHTML = "";
  if (!show) {
    return;
  }
  const icon = document.createElement("span");
  icon.className = "things-rings-agent-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "🤖";
  const body = document.createElement("span");
  body.className = "things-rings-agent-text";
  if (reveal) {
    body.textContent = "Agent on the opening clues: " + view.agent_seed_reason;
  } else if (view.phase === "agent_seed") {
    body.textContent = "The Agent is choosing the opening clues.";
  } else {
    body.textContent = "The Agent is judging this placement.";
  }
  thingsInRingsAgentNote.appendChild(icon);
  thingsInRingsAgentNote.appendChild(body);
}

function isThingsInRingsAgentReportOpen() {
  return Boolean(thingsInRingsAgentReportModal && !thingsInRingsAgentReportModal.classList.contains("hidden"));
}

function appendThingsInRingsReportSection(container, key, title) {
  const section = document.createElement("section");
  section.className = "things-rings-report-section";
  section.dataset.thingsRingsReportSection = key;
  const heading = document.createElement("h3");
  heading.className = "things-rings-report-heading";
  heading.textContent = title;
  section.appendChild(heading);
  container.appendChild(section);
  return section;
}

function appendThingsInRingsReportRingChips(container, view, zoneId) {
  const rings = Array.isArray(view.rings) ? view.rings : [];
  const bits = String(zoneId || "");
  const row = document.createElement("div");
  row.className = "things-rings-report-rings";
  rings.forEach((ring, index) => {
    const inside = bits[index] === "1";
    const chip = document.createElement("span");
    chip.className = `things-rings-report-ring ${inside ? "inside" : "outside"}`;
    chip.textContent = `${ring.label}: ${inside ? "in" : "out"}`;
    row.appendChild(chip);
  });
  container.appendChild(row);
}

function appendThingsInRingsReportReason(container, reason, fallback) {
  const note = document.createElement("div");
  note.className = "things-rings-report-reason";
  note.dataset.thingsRingsReportReason = reason ? "1" : "0";
  note.textContent = reason ? "🤖 " + reason : fallback;
  container.appendChild(note);
}

function appendThingsInRingsReportEntry(container, entry, view, showReason) {
  const item = document.createElement("div");
  item.className = "things-rings-report-entry";
  item.dataset.thingsRingsReportWord = entry.thing_name || "?";

  const top = document.createElement("div");
  top.className = "things-rings-report-entry-top";
  const word = document.createElement("span");
  word.className = "things-rings-report-word";
  word.textContent = entry.thing_name || "?";
  top.appendChild(word);

  const badge = document.createElement("span");
  if (entry.source === "clue") {
    badge.className = "things-rings-report-badge clue";
    badge.textContent = "Opening clue";
  } else if (entry.correct) {
    badge.className = "things-rings-report-badge correct";
    badge.textContent = "Correct";
  } else {
    badge.className = "things-rings-report-badge wrong";
    badge.textContent = "Wrong";
  }
  top.appendChild(badge);

  if (entry.source !== "clue" && entry.placed_by_name) {
    const who = document.createElement("span");
    who.className = "things-rings-report-meta";
    who.textContent = "by " + entry.placed_by_name;
    top.appendChild(who);
  }
  item.appendChild(top);

  const zone = document.createElement("div");
  zone.className = "things-rings-report-meta";
  const actual = formatThingsInRingsZoneLabel(view, entry.zone_id);
  zone.textContent = entry.source === "clue"
    ? "Placed in: " + actual
    : "Guessed: " + formatThingsInRingsZoneLabel(view, entry.proposed_zone_id) + " · Placed in: " + actual;
  item.appendChild(zone);

  appendThingsInRingsReportRingChips(item, view, entry.zone_id);
  if (showReason) {
    appendThingsInRingsReportReason(item, entry.agent_reason, "No Agent reason was recorded for this word.");
  }
  container.appendChild(item);
}

function renderThingsInRingsAgentReportBody(view) {
  if (!thingsInRingsAgentReportBody) {
    return;
  }
  const report = view.agent_report;
  thingsInRingsAgentReportBody.innerHTML = "";
  if (!report) {
    return;
  }

  const intro = document.createElement("p");
  intro.className = "things-rings-report-intro";
  intro.textContent = report.used_agent
    ? "Every word the Agent judged this round, with the reason behind each decision."
    : "This round used Word rings only, so the server judged every card automatically.";
  thingsInRingsAgentReportBody.appendChild(intro);

  const rulesSection = appendThingsInRingsReportSection(thingsInRingsAgentReportBody, "rules", "Hidden rules");
  (Array.isArray(view.rings) ? view.rings : []).forEach((ring) => {
    const row = document.createElement("div");
    row.className = "things-rings-report-rule";
    row.textContent = `${ring.label} Ring: ${ring.rule_text || "Hidden Rule"}`;
    rulesSection.appendChild(row);
  });

  const entries = Array.isArray(report.entries) ? report.entries : [];
  const clues = entries.filter((entry) => entry && entry.source === "clue");
  const plays = entries.filter((entry) => entry && entry.source !== "clue");

  if (clues.length) {
    const section = appendThingsInRingsReportSection(thingsInRingsAgentReportBody, "clues", `Opening clues (${clues.length})`);
    clues.forEach((entry) => appendThingsInRingsReportEntry(section, entry, view, false));
    const uniqueReasons = Array.from(new Set(clues.map((entry) => entry.agent_reason).filter(Boolean)));
    if (uniqueReasons.length) {
      uniqueReasons.forEach((reason) => appendThingsInRingsReportReason(section, reason, ""));
    } else {
      appendThingsInRingsReportReason(section, "", "No Agent reason was recorded for the opening clues.");
    }
  }

  if (plays.length) {
    const section = appendThingsInRingsReportSection(thingsInRingsAgentReportBody, "plays", `Played words (${plays.length})`);
    plays.forEach((entry) => appendThingsInRingsReportEntry(section, entry, view, true));
  }

  const hands = Array.isArray(report.hands) ? report.hands : [];
  const handSection = appendThingsInRingsReportSection(thingsInRingsAgentReportBody, "hands", "Words still in hand");
  if (!hands.length) {
    const empty = document.createElement("div");
    empty.className = "things-rings-report-meta";
    empty.textContent = "No cards were left in hand.";
    handSection.appendChild(empty);
  }
  hands.forEach((hand) => {
    const row = document.createElement("div");
    row.className = "things-rings-report-hand";
    const who = document.createElement("div");
    who.className = "things-rings-report-meta";
    who.textContent = hand.name || "Player";
    row.appendChild(who);
    const chips = document.createElement("div");
    chips.className = "things-rings-report-chips";
    (Array.isArray(hand.cards) ? hand.cards : []).forEach((name) => {
      const chip = document.createElement("span");
      chip.className = "things-rings-report-chip";
      chip.textContent = name;
      chips.appendChild(chip);
    });
    row.appendChild(chips);
    handSection.appendChild(row);
  });
}

function openThingsInRingsAgentReportModal() {
  if (!thingsInRingsAgentReportModal || !currentThingsInRingsView || !currentThingsInRingsView.agent_report) {
    return;
  }
  exitThingsInRingsExplainMode();
  renderThingsInRingsAgentReportBody(currentThingsInRingsView);
  if (!isThingsInRingsAgentReportOpen()) {
    thingsInRingsAgentReportReturnFocus = document.activeElement;
  }
  setModalVisible(thingsInRingsAgentReportModal, true);
  if (thingsInRingsAgentReportCloseBtn) {
    thingsInRingsAgentReportCloseBtn.focus();
  }
}

function closeThingsInRingsAgentReportModal(skipFocus) {
  if (!isThingsInRingsAgentReportOpen()) {
    return;
  }
  setModalVisible(thingsInRingsAgentReportModal, false);
  const remembered = thingsInRingsAgentReportReturnFocus;
  thingsInRingsAgentReportReturnFocus = null;
  if (skipFocus) {
    return;
  }
  const target = [thingsInRingsAgentReportBtn, remembered].find(
    (element) =>
      element &&
      typeof element.focus === "function" &&
      !element.disabled &&
      element.getClientRects().length > 0
  );
  if (target) {
    target.focus();
  }
}

// The report only exists once an Agent-judged round is over. It opens by
// itself once per round and stays available through the Agent report button.
function renderThingsInRingsAgentReport(view) {
  const available = !!(view.agent_mode && view.game_over && view.agent_report);
  if (thingsInRingsAgentReportRow) {
    thingsInRingsAgentReportRow.classList.toggle("hidden", !available);
    thingsInRingsAgentReportRow.setAttribute("aria-hidden", (!available).toString());
  }
  if (!available) {
    closeThingsInRingsAgentReportModal(true);
    thingsInRingsAgentReportAutoKey = null;
    return;
  }
  if (isThingsInRingsAgentReportOpen()) {
    renderThingsInRingsAgentReportBody(view);
  }
  const entries = Array.isArray(view.agent_report.entries) ? view.agent_report.entries : [];
  const key = `${view.game_index ?? "?"}|${entries.length}`;
  if (thingsInRingsAgentReportAutoKey !== key) {
    thingsInRingsAgentReportAutoKey = key;
    openThingsInRingsAgentReportModal();
  }
}

function getThingsInRingsJudgeMode() {
  const select = document.getElementById("thingsInRingsJudgeSelect");
  return select && select.value === "agent" ? "agent" : "knower";
}

// The judge hint doubles as the Agent readiness line for the lobby: it says
// whether the room's Agent is on, configured, or still waiting on settings.
function renderThingsInRingsJudgeHint(room) {
  const hint = document.getElementById("thingsInRingsJudgeHint");
  const settings = document.getElementById("thingsInRingsJudgeSettingsBtn");
  if (!hint) {
    return;
  }
  const mode = getThingsInRingsJudgeMode();
  const agent = room && room.agent ? room.agent : null;
  const lobby = !!room && room.status === "lobby";
  let text = mode === "agent"
    ? "The Agent replaces the Knower: it places the opening clues and judges Attribute and Context rings. Two players are enough."
    : "One player is the Knower, places the opening clues, and judges Attribute and Context rings. Needs at least 3 players.";
  let showSettings = false;
  let ready = false;
  if (mode === "agent" && lobby) {
    const local = Boolean(window.obgRoomAgent && window.obgRoomAgent.hasLocalConfig && window.obgRoomAgent.hasLocalConfig());
    if (agent && agent.enabled && agent.configured) {
      text += " Agent ready ✓";
      ready = true;
    } else if (!local) {
      text = "Save Agent settings in Settings → Agent first.";
      showSettings = true;
    } else if (!(agent && agent.enabled)) {
      text = thingsInRingsAgentEnableError || (thingsInRingsAgentEnablePending
        ? "Turning on the room's Agent…"
        : "The room's Agent must be turned on before the game starts.");
    } else {
      text = "Sending Agent settings to the room…";
    }
  }
  hint.textContent = text;
  hint.classList.toggle("is-ready", ready);
  if (settings) {
    settings.hidden = !showSettings;
  }
}

// The judge select drives the room's Agent switch both ways: picking Agent
// judging turns it on, picking the Knower turns it off.
function syncThingsInRingsJudgeAgent() {
  const api = window.obgRoomAgent;
  const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
  const agent = room && room.agent ? room.agent : null;
  thingsInRingsAgentEnableError = "";
  if (!room || room.status !== "lobby" || !api || typeof api.setEnabled !== "function") {
    renderThingsInRingsJudgeHint(room);
    return;
  }
  const wantsAgent = getThingsInRingsJudgeMode() === "agent";
  const local = Boolean(api.hasLocalConfig && api.hasLocalConfig());
  if (Boolean(agent && agent.enabled) === wantsAgent || thingsInRingsAgentEnablePending) {
    renderThingsInRingsJudgeHint(room);
    return;
  }
  if (wantsAgent && !local) {
    // Nothing to send yet: point the player at the settings dialog instead.
    renderThingsInRingsJudgeHint(room);
    return;
  }
  thingsInRingsAgentEnablePending = true;
  renderThingsInRingsJudgeHint(room);
  api.setEnabled(wantsAgent).then((response) => {
    thingsInRingsAgentEnablePending = false;
    thingsInRingsAgentEnableError = response && response.ok
      ? ""
      : ((response && response.message) || (wantsAgent ? "Could not turn on the Agent." : "Could not turn off the Agent."));
    renderThingsInRingsJudgeHint(typeof currentRoomState === "undefined" ? null : currentRoomState);
  });
}

function syncThingsInRingsRoomConfig(room) {
  const select = document.getElementById("thingsInRingsJudgeSelect");
  const hint = document.getElementById("thingsInRingsJudgeHint");
  if (!select || !hint) {
    return;
  }
  if (!room || room.game_type !== "things_in_rings") {
    renderThingsInRingsJudgeHint(null);
    return;
  }
  const lobby = room.status === "lobby";
  if (thingsInRingsConfigRoom !== room.room_id) {
    thingsInRingsConfigRoom = room.room_id;
    thingsInRingsJudgeTouched = false;
  }
  // In the lobby the judge mode is the room's Agent switch, so every player
  // sees the same choice. While a player's own choice is still being applied
  // the room state has not caught up and must not overwrite the select.
  const judgeValue = lobby
    ? (room.agent && room.agent.enabled ? "agent" : "knower")
    : ((room.game_config && room.game_config.judge_mode) === "agent" ? "agent" : "knower");
  if (!thingsInRingsJudgeTouched && select.value !== judgeValue) {
    select.value = judgeValue;
  }
  if (select.value === judgeValue) {
    thingsInRingsJudgeTouched = false;
  }
  select.disabled = !lobby;
  renderThingsInRingsJudgeHint(room);
}

function renderThingsInRingsGameState(data) {
  if (!data || !data.view) {
    return;
  }
  if (currentGameType !== "things_in_rings") {
    currentGameType = "things_in_rings";
    setGamePanelVisibility("things_in_rings");
  }
  currentThingsInRingsView = data.view;
  const view = currentThingsInRingsView;

  if (thingsInRingsSelectedHandIndex !== null && !view.your_hand[thingsInRingsSelectedHandIndex]) {
    thingsInRingsSelectedHandIndex = null;
  }
  if (!isThingsInRingsActionAvailable("submit_play")) {
    thingsInRingsSelectedZoneId = null;
  }
  if (thingsInRingsPhaseLabel) {
    thingsInRingsPhaseLabel.textContent = getThingsInRingsPhaseLabel(view.phase, view.agent_mode);
  }
  if (thingsInRingsKnowerCaption) {
    thingsInRingsKnowerCaption.textContent = view.agent_mode ? "Judge:" : "Knower:";
  }
  if (thingsInRingsTurnLabel) {
    thingsInRingsTurnLabel.textContent = view.current_turn_name || "-";
  }
  if (thingsInRingsKnowerLabel) thingsInRingsKnowerLabel.textContent = view.knower_name || "-";
  if (thingsInRingsDeckLabel) thingsInRingsDeckLabel.textContent = view.deck_count ?? "-";
  if (thingsInRingsRoleLabel) thingsInRingsRoleLabel.textContent = getThingsInRingsRoleLabel(view.your_role);
  if (thingsInRingsCluesLeftLabel) {
    thingsInRingsCluesLeftLabel.textContent =
      view.phase === "seed_clues" || view.phase === "agent_seed" ? view.seed_clues_remaining ?? "-" : "-";
  }
  if (thingsInRingsWinnerLabel) {
    thingsInRingsWinnerLabel.textContent = view.winner_name || (view.game_over ? "No Winner" : "-");
  }
  if (thingsInRingsPlayArea) {
    const showPlayArea = view.your_role === "finder";
    thingsInRingsPlayArea.classList.toggle("hidden", !showPlayArea);
  }

  renderThingsInRingsStatus(view);
  renderThingsInRingsAgentNote(view);
  renderThingsInRingsAgentReport(view);
  renderThingsInRingsRings(view);
  renderThingsInRingsHand(view);
  renderThingsInRingsKnowerArea(view);
  renderThingsInRingsBoard(view);
  renderThingsInRingsLastResolution(view);
  renderThingsInRingsGiveUpNotice(view);
  renderThingsInRingsPlayers(view);
  updateThingsInRingsButtons(view);
  if (
    thingsInRingsGiveUpModal &&
    !thingsInRingsGiveUpModal.classList.contains("hidden") &&
    !isThingsInRingsActionAvailable("give_up")
  ) {
    closeThingsInRingsGiveUpModal();
  }
  logGameEvents(data);
}

if (thingsInRingsConfirmBtn) {
  thingsInRingsConfirmBtn.addEventListener("click", submitThingsInRingsPlacement);
}

if (thingsInRingsCancelBtn) {
  thingsInRingsCancelBtn.addEventListener("click", cancelThingsInRingsPlacement);
}

if (thingsInRingsConfirmMask) {
  // Tapping the dimmed area around the panel backs out of the placement.
  thingsInRingsConfirmMask.addEventListener("click", (event) => {
    if (event.target === thingsInRingsConfirmMask) {
      cancelThingsInRingsPlacement();
    }
  });
}

if (thingsInRingsJudgeConfirmBtn) {
  thingsInRingsJudgeConfirmBtn.addEventListener("click", submitThingsInRingsDecision);
}

if (thingsInRingsPlayAgainBtn) {
  thingsInRingsPlayAgainBtn.addEventListener("click", () => {
    if (!isThingsInRingsActionAvailable("play_again")) {
      return;
    }
    sendAction({ type: "play_again" });
  });
}

if (thingsInRingsGiveUpBtn) {
  thingsInRingsGiveUpBtn.addEventListener("click", openThingsInRingsGiveUpModal);
}

if (thingsInRingsGiveUpCloseBtn) {
  thingsInRingsGiveUpCloseBtn.addEventListener("click", closeThingsInRingsGiveUpModal);
}

if (thingsInRingsGiveUpConfirmBtn) {
  thingsInRingsGiveUpConfirmBtn.addEventListener("click", confirmThingsInRingsGiveUp);
}

if (typeof thingsInRingsRingCountSelect !== "undefined" && thingsInRingsRingCountSelect) {
  thingsInRingsRingCountSelect.addEventListener("change", () => {
    if (typeof updateThingsInRingsConfigRow === "function") {
      updateThingsInRingsConfigRow();
    }
  });
}

function showThingsInRingsHelpModal() {
  exitThingsInRingsExplainMode();
  window.obgOpenGameHelp("things_in_rings", { en: THINGS_IN_RINGS_HELP_TEXT });
}

function closeThingsInRingsHelpModal() {
  if (thingsInRingsHelpModal) {
    setModalVisible(thingsInRingsHelpModal, false);
  }
}

function updateThingsInRingsExplainModeClasses(enabled) {
  Object.keys(THINGS_IN_RINGS_EXPLANATIONS).forEach((key) => {
    const btn = document.getElementById(key);
    if (btn) {
      decorateThingsInRingsExplainTarget(btn, key);
      btn.classList.toggle("has-explanation", enabled);
    }
  });
  document.querySelectorAll("[data-things-rings-explain-key]").forEach((element) => {
    element.classList.toggle("has-explanation", enabled);
  });
}

function findThingsInRingsExplainKey(target) {
  const explainTarget = target && target.closest ? target.closest("[data-things-rings-explain-key]") : null;
  return explainTarget ? explainTarget.dataset.thingsRingsExplainKey || null : null;
}

function toggleThingsInRingsExplainMode() {
  thingsInRingsExplainMode = !thingsInRingsExplainMode;
  document.body.classList.toggle("things-rings-explain-mode", thingsInRingsExplainMode);
  updateThingsInRingsExplainModeClasses(thingsInRingsExplainMode);
  if (thingsInRingsExplainBtn) {
    thingsInRingsExplainBtn.classList.toggle("active", thingsInRingsExplainMode);
  }
}

function exitThingsInRingsExplainMode() {
  if (!thingsInRingsExplainMode) {
    return;
  }
  thingsInRingsExplainMode = false;
  document.body.classList.remove("things-rings-explain-mode");
  updateThingsInRingsExplainModeClasses(false);
  if (thingsInRingsExplainBtn) {
    thingsInRingsExplainBtn.classList.remove("active");
  }
}

function showThingsInRingsExplanation(explainKey) {
  const explanation = THINGS_IN_RINGS_EXPLANATIONS[explainKey];
  if (!explanation || !thingsInRingsExplainContent || !thingsInRingsExplainModal) {
    return;
  }
  const swatchHtml =
    explanation.swatchClass && explanation.swatchLabel
      ? `
        <div class="things-rings-explain-swatch-row">
          <span class="things-rings-zone-card ${explanation.swatchClass} explain-swatch">${explanation.swatchLabel}</span>
        </div>
      `
      : "";
  thingsInRingsExplainContent.innerHTML = `
    <h4>${explanation.name}</h4>
    <p>${explanation.description}</p>
    ${swatchHtml}
    <span class="explain-cost end">${explanation.cost}</span>
  `;
  setModalVisible(thingsInRingsExplainModal, true);
}

function closeThingsInRingsExplainModal() {
  if (thingsInRingsExplainModal) {
    setModalVisible(thingsInRingsExplainModal, false);
  }
}

if (thingsInRingsHelpBtn) {
  thingsInRingsHelpBtn.addEventListener("click", showThingsInRingsHelpModal);
}

if (thingsInRingsHelpModalCloseBtn) {
  thingsInRingsHelpModalCloseBtn.addEventListener("click", closeThingsInRingsHelpModal);
}

if (thingsInRingsExplainBtn) {
  thingsInRingsExplainBtn.addEventListener("click", toggleThingsInRingsExplainMode);
}

if (thingsInRingsExplainModalCloseBtn) {
  thingsInRingsExplainModalCloseBtn.addEventListener("click", closeThingsInRingsExplainModal);
}

if (thingsInRingsZoneModalCloseBtn) {
  thingsInRingsZoneModalCloseBtn.addEventListener("click", closeThingsInRingsZoneModal);
}

if (thingsInRingsAgentReportBtn) {
  thingsInRingsAgentReportBtn.addEventListener("click", openThingsInRingsAgentReportModal);
}

if (thingsInRingsAgentReportCloseBtn) {
  thingsInRingsAgentReportCloseBtn.addEventListener("click", () => closeThingsInRingsAgentReportModal(false));
}

window.addEventListener("resize", () => {
  if (!currentThingsInRingsView || currentGameType !== "things_in_rings") {
    return;
  }
  renderThingsInRingsBoard(currentThingsInRingsView);
});

// Web fonts can change chip widths after the first layout, so measure again.
if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
  document.fonts.ready.then(() => {
    thingsInRingsPackedSizeCache.clear();
    thingsInRingsPackLayoutCache.clear();
    if (currentThingsInRingsView && currentGameType === "things_in_rings") {
      renderThingsInRingsBoard(currentThingsInRingsView);
    }
  });
}

document.addEventListener(
  "pointerdown",
  (event) => {
    if (!thingsInRingsExplainMode) return;
    const explainKey = findThingsInRingsExplainKey(event.target);
    if (explainKey) {
      event.preventDefault();
      event.stopPropagation();
      showThingsInRingsExplanation(explainKey);
      exitThingsInRingsExplainMode();
      return;
    }
    const button = event.target.closest("button");
    if (button === thingsInRingsExplainBtn || button === thingsInRingsHelpBtn) return;
    if (button === thingsInRingsHelpModalCloseBtn || button === thingsInRingsExplainModalCloseBtn) return;
    if (button === thingsInRingsAgentReportCloseBtn) return;
    if (button) {
      event.preventDefault();
      event.stopPropagation();
    }
  },
  true
);

document.addEventListener(
  "click",
  (event) => {
    if (!thingsInRingsExplainMode) return;
    const button = event.target.closest("button");
    if (!button) return;
    if (button === thingsInRingsExplainBtn || button === thingsInRingsHelpBtn) return;
    if (button === thingsInRingsHelpModalCloseBtn || button === thingsInRingsExplainModalCloseBtn) return;
    if (button === thingsInRingsAgentReportCloseBtn) return;
    event.preventDefault();
    event.stopPropagation();
  },
  true
);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && thingsInRingsGiveUpModal && !thingsInRingsGiveUpModal.classList.contains("hidden")) {
    closeThingsInRingsGiveUpModal();
    return;
  }
  if (event.key === "Escape" && isThingsInRingsAgentReportOpen()) {
    closeThingsInRingsAgentReportModal(false);
    return;
  }
  if (event.key === "Escape" && thingsInRingsZoneModal && !thingsInRingsZoneModal.classList.contains("hidden")) {
    closeThingsInRingsZoneModal();
    return;
  }
  if (event.key === "Escape" && thingsInRingsConfirmMask && !thingsInRingsConfirmMask.classList.contains("hidden")) {
    cancelThingsInRingsPlacement();
    return;
  }
  if (event.key === "Escape" && thingsInRingsExplainMode) {
    exitThingsInRingsExplainMode();
  }
});

document.addEventListener("change", (event) => {
  if (!event.target || event.target.id !== "thingsInRingsJudgeSelect") {
    return;
  }
  thingsInRingsJudgeTouched = true;
  if (typeof updateRoomActionButtons === "function") {
    updateRoomActionButtons();
  }
  syncThingsInRingsJudgeAgent();
});

document.addEventListener("click", (event) => {
  const target = event.target && event.target.closest ? event.target.closest("#thingsInRingsJudgeSettingsBtn") : null;
  if (target && window.obgRoomAgent && window.obgRoomAgent.openSettings) {
    window.obgRoomAgent.openSettings();
  }
});

const previousThingsInRingsAgentSettingsHandler = window.obgOnAgentSettingsChanged;
window.obgOnAgentSettingsChanged = function () {
  if (typeof previousThingsInRingsAgentSettingsHandler === "function") {
    previousThingsInRingsAgentSettingsHandler();
  }
  const room = typeof currentRoomState === "undefined" ? null : currentRoomState;
  if (!room || room.game_type !== "things_in_rings") {
    return;
  }
  if (getThingsInRingsJudgeMode() === "agent") {
    syncThingsInRingsJudgeAgent();
  } else {
    renderThingsInRingsJudgeHint(room);
  }
};

if (typeof socket !== "undefined" && socket && typeof socket.on === "function") {
  socket.on("room:state", syncThingsInRingsRoomConfig);
}
if (typeof currentRoomState !== "undefined" && currentRoomState) {
  syncThingsInRingsRoomConfig(currentRoomState);
}

window.renderThingsInRingsGameState = renderThingsInRingsGameState;
window.clearThingsInRingsState = clearThingsInRingsState;
window.showThingsInRingsHeaderActions = showThingsInRingsHeaderActions;
