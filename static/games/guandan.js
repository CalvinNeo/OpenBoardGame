let currentGuandanView = null;
let guandanSelected = [];
let guandanExplainMode = false;
let guandanPiles = [];
let guandanSfCursor = null;
let guandanHandLayout = "cascade";
let guandanCascadeLayoutFrame = null;
let guandanBotExplainPlayerId = null;
let guandanBotExplainHistoryIndex = -1;
let guandanBotProgressStatus = null;
let guandanBotProgressTimer = null;
const GUANDAN_DEFAULT_BOT_MODE = "auto";
const GUANDAN_BOT_MODES = ["auto", "heuristic", "nn", "agent"];
const GUANDAN_DEFAULT_NN_CHECKPOINT = "assets/guandan/checkpoints/guandan_nn.pt";

const guandanConfigBox = document.getElementById("guandanConfigBox");
const guandanBotModeRow = document.getElementById("guandanBotModeRow");
const guandanBotModeSelect = document.getElementById("guandanBotModeSelect");
const guandanNnCheckpointRow = document.getElementById("guandanNnCheckpointRow");
const guandanNnCheckpointSelect = document.getElementById("guandanNnCheckpointSelect");
const guandanThinkTimeInput = document.getElementById("guandanThinkTimeInput");
const guandanMctsMaxTimeInput = document.getElementById("guandanMctsMaxTimeInput");
const guandanMinimaxMaxTimeInput = document.getElementById("guandanMinimaxMaxTimeInput");
const guandanTimingRows = document.getElementById("guandanTimingRows");
const guandanAgentRow = document.getElementById("guandanAgentRow");
const guandanAgentHint = document.getElementById("guandanAgentHint");
const guandanAgentSettingsBtn = document.getElementById("guandanAgentSettingsBtn");
let guandanAgentEnablePending = false;
let guandanAgentEnableError = "";
let guandanAgentAttempt = "";
const guandanSearchTimeRows = document.getElementById("guandanSearchTimeRows");
const guandanSetupStep = document.getElementById("guandanSetupStep");
const guandanConfigHelpBtn = document.getElementById("guandanConfigHelpBtn");
const guandanConfigHome = document.createComment("Guandan settings home");
if (guandanConfigBox) guandanConfigBox.before(guandanConfigHome);
let guandanCreatingRoom = false;
let guandanConfigRoomId = null;
let guandanPreviousRoomConfig = null;
let guandanCheckpointOptions = [];
let guandanCheckpointOptionsLoaded = false;
let guandanCheckpointOptionsLoading = false;
let guandanCheckpointOptionsFailed = false;

const guandanPhaseLabel = document.getElementById("guandanPhase");
const guandanRoundLabel = document.getElementById("guandanRound");
const guandanTurnLabel = document.getElementById("guandanTurn");
const guandanDealerLabel = document.getElementById("guandanDealer");
const guandanLevelLabel = document.getElementById("guandanLevel");
const guandanBeatTargetEl = document.getElementById("guandanBeatTarget");
const guandanBeatRelationEl = document.getElementById("guandanBeatRelation");
const guandanBeatTitleEl = document.getElementById("guandanBeatTitle");
const guandanBeatOwnerEl = document.getElementById("guandanBeatOwner");
const guandanBeatCardsEl = document.getElementById("guandanBeatCards");
const guandanBeatHintEl = document.getElementById("guandanBeatHint");
const guandanTrickPlaysLabel = document.getElementById("guandanTrickPlays");
const guandanTributeLabel = document.getElementById("guandanTribute");
const guandanTributeStatus = document.getElementById("guandanTributeStatus");
const guandanTributeDetails = document.getElementById("guandanTributeDetails");
const guandanHandEl = document.getElementById("guandanHand");
const guandanPileEl = document.getElementById("guandanPile");
const guandanPlayersEl = document.getElementById("guandanPlayers");
const guandanPanelEl = document.getElementById("guandanPanel");
const guandanHeaderActions = document.getElementById("guandanHeaderActions");
const guandanHelpBtn = document.getElementById("guandanHelpBtn");
const guandanExplainBtn = document.getElementById("guandanExplainBtn");
const guandanHelpModal = document.getElementById("guandanHelpModal");
const guandanHelpModalCloseBtn = document.getElementById("guandanHelpModalCloseBtn");
const guandanExplainModal = document.getElementById("guandanExplainModal");
const guandanExplainModalCloseBtn = document.getElementById("guandanExplainModalCloseBtn");
const guandanExplainContent = document.getElementById("guandanExplainContent");
const guandanBotExplainModal = document.getElementById("guandanBotExplainModal");
const guandanBotExplainModalCloseBtn = document.getElementById("guandanBotExplainModalCloseBtn");
const guandanBotExplainContent = document.getElementById("guandanBotExplainContent");
const guandanPlayBtn = document.getElementById("guandanPlayBtn");
const guandanPassBtn = document.getElementById("guandanPassBtn");
const guandanHintBtn = document.getElementById("guandanHintBtn");
const guandanCascadeSelect = document.getElementById("guandanCascadeSelect");
const guandanFindSfBtn = document.getElementById("guandanFindSfBtn");
const guandanPileBtn = document.getElementById("guandanPileBtn");
const guandanTributeBtn = document.getElementById("guandanTributeBtn");
const guandanReturnBtn = document.getElementById("guandanReturnBtn");
const guandanNextRoundBtn = document.getElementById("guandanNextRoundBtn");
const guandanPlayAgainBtn = document.getElementById("guandanPlayAgainBtn");

if (guandanCascadeSelect) {
  guandanCascadeSelect.value = guandanHandLayout;
}

const guandanHintWidget = typeof window.obgCreateHint === "function" ? window.obgCreateHint({
  gameId: "guandan",
  button: guandanHintBtn,
  className: "guandan-hint-dialog",
  onOpen: () => { exitGuandanExplainMode(); },
  render: (language) => guandanHintDialogHtml(language === "en"),
  onClick: (event) => {
    const pick = event.target.closest?.("[data-guandan-hint-option]");
    if (!pick) {
      return;
    }
    const options = getGuandanHintOptions(currentGuandanView);
    const cards = options[Number(pick.dataset.guandanHintOption)];
    if (!cards) {
      return;
    }
    applyGuandanSelection(cards);
    guandanHintWidget.close();
  },
}) : { open() {}, close() {}, refresh() {}, isOpen: () => false };

function renderGuandanCheckpointOptions() {
  if (!guandanNnCheckpointSelect) {
    return;
  }
  const currentValue = guandanNnCheckpointSelect.value || GUANDAN_DEFAULT_NN_CHECKPOINT;
  guandanNnCheckpointSelect.innerHTML = "";
  if (guandanCheckpointOptionsLoading && !guandanCheckpointOptionsLoaded) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Loading checkpoints...";
    guandanNnCheckpointSelect.appendChild(option);
    guandanNnCheckpointSelect.disabled = true;
    return;
  }
  if (guandanCheckpointOptionsFailed) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Failed to load checkpoints";
    guandanNnCheckpointSelect.appendChild(option);
    guandanNnCheckpointSelect.disabled = true;
    return;
  }
  if (!guandanCheckpointOptions.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No checkpoints found";
    guandanNnCheckpointSelect.appendChild(option);
    guandanNnCheckpointSelect.disabled = true;
    return;
  }
  guandanCheckpointOptions.forEach((entry) => {
    const option = document.createElement("option");
    option.value = entry.path;
    option.textContent = entry.label || entry.path;
    guandanNnCheckpointSelect.appendChild(option);
  });
  const availableValues = new Set(guandanCheckpointOptions.map((entry) => entry.path));
  if (availableValues.has(currentValue)) {
    guandanNnCheckpointSelect.value = currentValue;
  } else if (availableValues.has(GUANDAN_DEFAULT_NN_CHECKPOINT)) {
    guandanNnCheckpointSelect.value = GUANDAN_DEFAULT_NN_CHECKPOINT;
  } else {
    guandanNnCheckpointSelect.value = guandanCheckpointOptions[0].path;
  }
  guandanNnCheckpointSelect.disabled = false;
}

function fetchGuandanCheckpointOptions() {
  if (!guandanNnCheckpointSelect || guandanCheckpointOptionsLoading) {
    return;
  }
  guandanCheckpointOptionsLoading = true;
  guandanCheckpointOptionsFailed = false;
  renderGuandanCheckpointOptions();
  fetch("/api/guandan/checkpoints")
    .then((response) => response.json())
    .then((data) => {
      guandanCheckpointOptions = Array.isArray(data.checkpoints) ? data.checkpoints : [];
      guandanCheckpointOptionsLoaded = true;
      guandanCheckpointOptionsLoading = false;
      guandanCheckpointOptionsFailed = false;
      renderGuandanCheckpointOptions();
    })
    .catch(() => {
      guandanCheckpointOptionsLoaded = false;
      guandanCheckpointOptionsLoading = false;
      guandanCheckpointOptionsFailed = true;
      renderGuandanCheckpointOptions();
    });
}

function guandanSelectedBotMode() {
  const raw = guandanBotModeSelect ? guandanBotModeSelect.value || GUANDAN_DEFAULT_BOT_MODE : GUANDAN_DEFAULT_BOT_MODE;
  return GUANDAN_BOT_MODES.includes(raw) ? raw : GUANDAN_DEFAULT_BOT_MODE;
}

function guandanWantsAgent() {
  return guandanSelectedBotMode() === "agent";
}

// Bot Mode "agent" drives the room's Agent switch both ways: picking Agent
// turns it on, picking a rule-based mode turns it off. room.js then sends this
// browser's credentials automatically once the Agent is enabled.
function syncGuandanAgent() {
  const api = window.obgRoomAgent;
  const state = typeof currentRoomState === "undefined" ? null : currentRoomState;
  const inLobby = Boolean(state && !guandanCreatingRoom && state.status === "lobby"
    && (state.game_type ? state.game_type === "guandan" : currentGameType === "guandan"));
  const agent = state?.agent || null;
  const wantsAgent = guandanWantsAgent();
  if (!inLobby || !api?.setEnabled) {
    renderGuandanAgentHint();
    return;
  }
  const attempt = `${state.room_id}:${wantsAgent}`;
  if (Boolean(agent?.enabled) === wantsAgent || guandanAgentEnablePending) {
    if (!guandanAgentEnablePending) guandanAgentEnableError = "";
    renderGuandanAgentHint();
    return;
  }
  if (wantsAgent && !api.hasLocalConfig?.()) {
    renderGuandanAgentHint();
    return;
  }
  if (guandanAgentAttempt === attempt && guandanAgentEnableError) {
    renderGuandanAgentHint();
    return;
  }
  guandanAgentAttempt = attempt;
  guandanAgentEnablePending = true;
  renderGuandanAgentHint();
  Promise.resolve(api.setEnabled(wantsAgent)).then((response) => {
    guandanAgentEnablePending = false;
    guandanAgentEnableError = response?.ok ? "" : (response?.message || "Could not update the room's Agent.");
    renderGuandanAgentHint();
  }).catch(() => {
    guandanAgentEnablePending = false;
    guandanAgentEnableError = "Could not update the room's Agent.";
    renderGuandanAgentHint();
  });
}

function renderGuandanAgentHint() {
  if (!guandanAgentHint || !guandanAgentSettingsBtn) return;
  const state = typeof currentRoomState === "undefined" ? null : currentRoomState;
  const inLobby = Boolean(state && !guandanCreatingRoom && state.status === "lobby"
    && (state.game_type ? state.game_type === "guandan" : currentGameType === "guandan"));
  const agent = state?.agent || null;
  const base = "All bots are driven by the room's Bot Agent, one agent per bot.";
  const cost = "The Agent settings' owner pays for the model; prompts include each bot's own hand.";
  let text = `${base} ${cost}`;
  let showSettings = false;
  let ready = false;
  if (inLobby) {
    const local = Boolean(window.obgRoomAgent?.hasLocalConfig?.());
    if (agent?.enabled && agent.configured) {
      text = `${base} Agent ready. ${cost}`;
      ready = true;
    } else if (!local) {
      text = `${base} Add Agent settings in Settings > Agent first.`;
      showSettings = true;
    } else if (!agent?.enabled) {
      text = guandanAgentEnableError || (guandanAgentEnablePending
        ? `${base} Turning the room's Agent on...`
        : `${base} The room's Agent must be on before the game starts.`);
    } else {
      text = `${base} Sending Agent settings to the room...`;
    }
  }
  guandanAgentHint.textContent = text;
  guandanAgentHint.classList.toggle("is-ready", ready);
  guandanAgentSettingsBtn.classList.toggle("hidden", !showSettings);
}

function updateGuandanConfigRow() {
  const inLobby = currentRoomState && currentGameType === "guandan" && currentRoomState.status === "lobby";
  if (!guandanCreatingRoom && inLobby && guandanConfigRoomId !== currentRoomState.room_id) {
    applyGuandanRoomConfig(currentRoomState.game_config || {});
    guandanConfigRoomId = currentRoomState.room_id;
  }
  const showRow = guandanCreatingRoom || inLobby;
  const mode = guandanSelectedBotMode();
  const showCheckpoint = showRow && mode === "nn";
  const showAgent = showRow && mode === "agent";
  if (guandanConfigBox) {
    guandanConfigBox.classList.toggle("hidden", !showRow);
    guandanConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (guandanBotModeRow) {
    guandanBotModeRow.classList.toggle("hidden", !showRow);
    guandanBotModeRow.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (guandanNnCheckpointRow) {
    guandanNnCheckpointRow.classList.toggle("hidden", !showCheckpoint);
    guandanNnCheckpointRow.setAttribute("aria-hidden", (!showCheckpoint).toString());
  }
  if (guandanAgentRow) {
    guandanAgentRow.classList.toggle("hidden", !showAgent);
    guandanAgentRow.setAttribute("aria-hidden", (!showAgent).toString());
  }
  if (guandanTimingRows) guandanTimingRows.classList.toggle("hidden", mode === "nn" || mode === "agent");
  if (guandanSearchTimeRows) guandanSearchTimeRows.classList.toggle("hidden", mode !== "auto");
  if (showCheckpoint && !guandanCheckpointOptionsLoaded && !guandanCheckpointOptionsLoading) {
    fetchGuandanCheckpointOptions();
  }
  syncGuandanAgent();
}

function getGuandanRoomConfig(validate = true) {
  const botMode = guandanSelectedBotMode();
  const checkpoint = guandanNnCheckpointSelect ? guandanNnCheckpointSelect.value || "" : "";
  const config = { bot_mode: botMode };
  const timeInputs = botMode === "auto"
    ? [guandanThinkTimeInput, guandanMctsMaxTimeInput, guandanMinimaxMaxTimeInput]
    : botMode === "heuristic" ? [guandanThinkTimeInput] : [];
  if (validate && timeInputs.some((input) => input && !input.reportValidity())) return null;
  if (botMode !== "nn" && botMode !== "agent") {
    config.bot_think_time_ms = Math.round(Number(guandanThinkTimeInput?.value || 6) * 1000);
    if (botMode === "auto") {
      config.bot_mcts_max_time_ms = guandanMctsMaxTimeInput?.value
        ? Math.round(Number(guandanMctsMaxTimeInput.value) * 1000) : null;
      config.bot_minimax_max_time_ms = guandanMinimaxMaxTimeInput?.value
        ? Math.round(Number(guandanMinimaxMaxTimeInput.value) * 1000) : null;
    }
  }
  if (checkpoint) {
    config.bot_nn_checkpoint = checkpoint;
  }
  return config;
}

function applyGuandanRoomConfig(config) {
  if (guandanBotModeSelect) {
    guandanBotModeSelect.value = config.bot_mode || GUANDAN_DEFAULT_BOT_MODE;
  }
  if (guandanNnCheckpointSelect) {
    guandanNnCheckpointSelect.value = config.bot_nn_checkpoint || GUANDAN_DEFAULT_NN_CHECKPOINT;
  }
  if (guandanThinkTimeInput) guandanThinkTimeInput.value = (config.bot_think_time_ms ?? 6000) / 1000;
  if (guandanMctsMaxTimeInput) guandanMctsMaxTimeInput.value = config.bot_mcts_max_time_ms == null ? "" : config.bot_mcts_max_time_ms / 1000;
  if (guandanMinimaxMaxTimeInput) guandanMinimaxMaxTimeInput.value = config.bot_minimax_max_time_ms == null ? "" : config.bot_minimax_max_time_ms / 1000;
  renderGuandanAgentHint();
}

function resetGuandanRoomConfig() {
  guandanConfigRoomId = null;
  applyGuandanRoomConfig({});
  renderGuandanCheckpointOptions();
  updateGuandanConfigRow();
}

function showGuandanSetup() {
  guandanPreviousRoomConfig = { roomId: currentRoomState?.room_id, config: getGuandanRoomConfig(false) };
  guandanCreatingRoom = true;
  applyGuandanRoomConfig(window.obgGameSettings?.get("guandan") || {});
  document.getElementById("guandanSetupSettings").appendChild(guandanConfigBox);
  document.getElementById("createRoomGameStep").classList.add("hidden");
  document.getElementById("createRoomGameStep").setAttribute("aria-hidden", "true");
  document.getElementById("createRoomModalTitle").textContent = "Guandan · Bot thinking";
  guandanSetupStep.classList.remove("hidden");
  guandanSetupStep.setAttribute("aria-hidden", "false");
  updateGuandanConfigRow();
  guandanBotModeSelect.focus();
}

function hideGuandanSetup() {
  if (!guandanCreatingRoom) return;
  guandanCreatingRoom = false;
  guandanSetupStep.classList.add("hidden");
  guandanSetupStep.setAttribute("aria-hidden", "true");
  guandanConfigHome.after(guandanConfigBox);
  if (currentRoomState?.room_id === guandanPreviousRoomConfig?.roomId) {
    applyGuandanRoomConfig(guandanPreviousRoomConfig?.config || {});
  } else {
    guandanConfigRoomId = null;
  }
  guandanPreviousRoomConfig = null;
  updateGuandanConfigRow();
}

function clearGuandanState() {
  currentGuandanView = null;
  guandanBotProgressStatus = null;
  stopGuandanBotProgressTimer();
  guandanSelected = [];
  guandanPiles = [];
  guandanSfCursor = null;
  guandanHandLayout = "cascade";
  if (guandanCascadeSelect) {
    guandanCascadeSelect.value = guandanHandLayout;
  }
  updateGuandanSelected();
  if (guandanTrickPlaysLabel) {
    guandanTrickPlaysLabel.textContent = "-";
  }
  if (guandanHandEl) {
    guandanHandEl.textContent = "-";
    guandanHandEl.classList.remove("guandan-cascade-hand");
  }
  if (guandanPileEl) {
    guandanPileEl.textContent = "-";
  }
  if (guandanPlayersEl) {
    guandanPlayersEl.textContent = "-";
  }
  renderGuandanBeatTarget(null);
}

function updateGuandanSelected() {
  return;
}

function scheduleGuandanCascadeLayout() {
  if (guandanHandLayout !== "compact" || !guandanHandEl) return;
  if (guandanCascadeLayoutFrame) {
    cancelAnimationFrame(guandanCascadeLayoutFrame);
  }
  guandanCascadeLayoutFrame = requestAnimationFrame(() => {
    guandanCascadeLayoutFrame = null;
    layoutGuandanCascade();
  });
}

function layoutGuandanCascade() {
  if (guandanHandLayout !== "compact" || !guandanHandEl) return;
  const cols = Array.from(guandanHandEl.querySelectorAll(".guandan-cascade-col"));
  if (!cols.length) return;
  const styles = window.getComputedStyle(guandanHandEl);
  const gap = parseFloat(styles.getPropertyValue("--guandan-cascade-gap")) || 12;
  const widthCandidates = cols.map((col) => Math.ceil(col.getBoundingClientRect().width)).filter((w) => w > 0);
  const fallbackSlot = guandanHandEl.querySelector(".slot") || guandanHandEl.querySelector(".guandan-cascade-select");
  if (fallbackSlot) {
    widthCandidates.push(Math.ceil(fallbackSlot.getBoundingClientRect().width));
  }
  const colWidth = Math.max(48, ...widthCandidates);
  const containerWidth = guandanHandEl.clientWidth;
  const lanes = Math.max(1, Math.floor((containerWidth + gap) / (colWidth + gap)));
  const heights = new Array(lanes).fill(0);
  cols.forEach((col) => {
    col.style.width = `${colWidth}px`;
    let colHeight = Math.ceil(col.getBoundingClientRect().height);
    if (!colHeight) {
      colHeight = Math.ceil(col.scrollHeight);
    }
    let targetLane = 0;
    for (let i = 1; i < lanes; i += 1) {
      if (heights[i] < heights[targetLane]) {
        targetLane = i;
      }
    }
    const left = targetLane * (colWidth + gap);
    const top = heights[targetLane];
    col.style.left = `${left}px`;
    col.style.top = `${top}px`;
    heights[targetLane] = top + colHeight + gap;
  });
  const maxHeight = heights.reduce((max, h) => (h > max ? h : max), 0);
  guandanHandEl.style.height = maxHeight ? `${maxHeight - gap}px` : "";
}

function guandanOptionKey(cards) {
  return [...cards].sort((a, b) => a - b).join("-");
}

function getGuandanSfEntryKey(entry) {
  if (entry && entry.key) return entry.key;
  return guandanOptionKey(entry && Array.isArray(entry.cards) ? entry.cards : []);
}

function getGuandanSfListKey(candidates) {
  return JSON.stringify(
    candidates.map((entry) => [getGuandanSfEntryKey(entry), entry.high_value ?? null])
  );
}

function getGuandanNextSfCursor(candidates, selectedKey, previousCursor) {
  if (!Array.isArray(candidates) || !candidates.length) return null;
  const listKey = getGuandanSfListKey(candidates);
  const cursorIsCurrent = Boolean(
    previousCursor
      && previousCursor.listKey === listKey
      && previousCursor.index >= 0
      && previousCursor.index < candidates.length
      && getGuandanSfEntryKey(candidates[previousCursor.index]) === previousCursor.key
  );
  let currentIndex = -1;
  if (cursorIsCurrent && (!selectedKey || selectedKey === previousCursor.key)) {
    currentIndex = previousCursor.index;
  } else if (selectedKey) {
    currentIndex = candidates.findIndex((entry) => getGuandanSfEntryKey(entry) === selectedKey);
  }
  if (currentIndex < 0 && cursorIsCurrent) {
    currentIndex = previousCursor.index;
  }
  const index = (currentIndex + 1) % candidates.length;
  return {
    listKey,
    index,
    key: getGuandanSfEntryKey(candidates[index]),
  };
}

function getGuandanHintOptions(view) {
  if (!view) return [];
  let options = [];
  if (Array.isArray(view.hint_options) && view.hint_options.length) {
    options = view.hint_options;
  } else if (Array.isArray(view.hint_cards) && view.hint_cards.length) {
    options = [view.hint_cards];
  }
  return options.filter((cards) => {
    const selectedIds = new Set(cards);
    return guandanPiles.every((pile) => {
      const selectedCount = pile.filter((cid) => selectedIds.has(cid)).length;
      return selectedCount === 0 || selectedCount === pile.length;
    });
  });
}

function guandanEscapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function guandanHintCardLabels(cardIds) {
  const view = currentGuandanView;
  const you = Array.isArray(view && view.players)
    ? view.players.find((player) => player.player_id === view.you)
    : null;
  const byId = new Map((you && Array.isArray(you.hand) ? you.hand : []).map((card) => [card.id, card]));
  return (cardIds || []).map((id) => {
    const card = byId.get(id);
    return card && card.label ? card.label : String(id);
  });
}

function guandanHintIdleText(view, english) {
  if (!view) {
    return english ? "No game yet." : "还没有牌局。";
  }
  const legal = Array.isArray(view.legal_actions) ? view.legal_actions : [];
  if (view.current_turn !== view.you) {
    const current = Array.isArray(view.players)
      ? view.players.find((player) => player.player_id === view.current_turn)
      : null;
    const name = current ? current.name || current.player_id : view.current_turn;
    return english ? `It is ${name}'s turn.` : `现在轮到 ${name}。`;
  }
  if (legal.includes("pass")) {
    return english ? "Nothing to play. You can pass." : "没有可出的牌型，可以 Pass。";
  }
  return english ? "Nothing to play right now." : "现在没有可出的牌型。";
}

function guandanHintDialogHtml(english) {
  const view = currentGuandanView;
  const options = getGuandanHintOptions(view);
  if (!options.length) {
    return `<p class="guandan-hint-empty">${guandanEscapeHtml(guandanHintIdleText(view, english))}</p>`;
  }
  const LIMIT = 12;
  const shown = options.slice(0, LIMIT);
  const summary = english
    ? `${options.length} combo${options.length === 1 ? "" : "s"} you can play${options.length > LIMIT ? ", showing the first " + LIMIT : ""}.`
    : `有 ${options.length} 个可出的牌型${options.length > LIMIT ? "，先列出前 " + LIMIT + " 个" : ""}。`;
  const note = english
    ? "Select only picks these cards in your hand; it never plays them. A pile is taken whole or not at all."
    : "点“选择”只会在手牌里选中这些牌，不会出牌。牌堆只能整堆选中或不选。";
  const items = shown.map((cards, index) => {
    const labels = guandanHintCardLabels(cards).map((label) => guandanEscapeHtml(label)).join(" ");
    return `<li class="guandan-hint-item"><div class="guandan-hint-head"><span class="guandan-hint-cards">${labels}</span></div><button type="button" class="guandan-hint-select" data-guandan-hint-option="${index}">${english ? "Select" : "选择"}</button></li>`;
  }).join("");
  return `<p class="guandan-hint-summary">${guandanEscapeHtml(summary)}</p><ol class="guandan-hint-list">${items}</ol><p class="guandan-hint-note">${guandanEscapeHtml(note)}</p>`;
}

function updateGuandanButtons() {
  if (!currentGuandanView) {
    [
      guandanPlayBtn,
      guandanPassBtn,
      guandanHintBtn,
      guandanCascadeSelect,
      guandanFindSfBtn,
      guandanPileBtn,
      guandanTributeBtn,
      guandanReturnBtn,
      guandanNextRoundBtn,
      guandanPlayAgainBtn,
    ].forEach((btn) => {
      if (btn) btn.disabled = true;
    });
    if (guandanTributeBtn) guandanTributeBtn.classList.add("hidden");
    if (guandanReturnBtn) guandanReturnBtn.classList.add("hidden");
    if (guandanPlayAgainBtn) guandanPlayAgainBtn.classList.add("hidden");
    return;
  }
  const legal = Array.isArray(currentGuandanView.legal_actions) ? currentGuandanView.legal_actions : [];
  const sfCandidates = Array.isArray(currentGuandanView.sf_candidates)
    ? currentGuandanView.sf_candidates
    : [];
  if (guandanPlayBtn) {
    guandanPlayBtn.disabled = !(legal.includes("play") && guandanSelected.length >= 1);
  }
  if (guandanPassBtn) {
    guandanPassBtn.disabled = !legal.includes("pass");
  }
  if (guandanHintBtn) {
    guandanHintBtn.disabled = false;
  }
  if (guandanCascadeSelect) {
    guandanCascadeSelect.disabled = false;
  }
  if (guandanFindSfBtn) {
    guandanFindSfBtn.disabled = !sfCandidates.length;
  }
  if (guandanPileBtn) {
    guandanPileBtn.disabled = guandanSelected.length < 1;
  }
  if (guandanTributeBtn) {
    const showTribute = legal.includes("tribute_select");
    guandanTributeBtn.disabled = !(showTribute && guandanSelected.length === 1);
    guandanTributeBtn.classList.toggle("hidden", !showTribute);
  }
  if (guandanReturnBtn) {
    const showReturn = legal.includes("return_select");
    guandanReturnBtn.disabled = !(showReturn && guandanSelected.length === 1);
    guandanReturnBtn.classList.toggle("hidden", !showReturn);
  }
  if (guandanNextRoundBtn) {
    guandanNextRoundBtn.disabled = !legal.includes("next_round");
  }
  if (guandanPlayAgainBtn) {
    const showPlayAgain = legal.includes("play_again");
    guandanPlayAgainBtn.disabled = !showPlayAgain;
    guandanPlayAgainBtn.classList.toggle("hidden", !showPlayAgain);
  }
}

function applyGuandanCardVisualClasses(element, card) {
  if (!element) return;
  const label = typeof card === "string" ? card : card && card.label;
  const safeLabel = label || "";
  if (safeLabel.startsWith("♥️") || safeLabel.startsWith("♦️")) {
    element.classList.add("guandan-card-red");
  }
  if ((card && typeof card === "object" && card.joker) || safeLabel.startsWith("🃏")) {
    element.classList.add("guandan-card-joker");
  }
}

function renderGuandanHand(view) {
  if (!guandanHandEl) return;
  guandanHandEl.innerHTML = "";
  const cascadeActive = guandanHandLayout !== "normal";
  guandanHandEl.classList.toggle("guandan-cascade-hand", cascadeActive);
  guandanHandEl.classList.toggle("guandan-compact-hand", guandanHandLayout === "compact");
  if (guandanHandLayout !== "compact") {
    guandanHandEl.style.height = "";
  }
  const you = Array.isArray(view.players) ? view.players.find((p) => p.player_id === view.you) : null;
  if (!you || !Array.isArray(you.hand)) {
    guandanHandEl.textContent = "-";
    return;
  }
  const handIds = new Set(you.hand.map((card) => card.id));
  guandanPiles = guandanPiles
    .map((row) => row.filter((cid) => handIds.has(cid)))
    .filter((row) => row.length);
  guandanSelected = guandanSelected.filter((cid) => handIds.has(cid));
  const piledIds = new Set(guandanPiles.flat());
  const available = you.hand.filter((card) => !piledIds.has(card.id));
  if (guandanHandLayout === "normal") {
    available.forEach((card) => {
      const div = document.createElement("div");
      div.className = "slot";
      if (card.is_wild) div.classList.add("wild-card");
      applyGuandanCardVisualClasses(div, card);
      if (guandanSelected.includes(card.id)) div.classList.add("selected");
      div.textContent = card.label;
      div.addEventListener("click", () => {
        if (guandanSelected.includes(card.id)) {
          guandanSelected = guandanSelected.filter((cid) => cid !== card.id);
        } else {
          guandanSelected.push(card.id);
        }
        updateGuandanSelected();
        updateGuandanButtons();
        renderGuandanHand(view);
      });
      guandanHandEl.appendChild(div);
    });
    return;
  }

  const groups = [];
  const groupMap = new Map();
  available.forEach((card) => {
    let key = "";
    if (card.joker) {
      key = `joker-${card.joker}`;
    } else if (card.rank != null) {
      key = `rank-${card.rank}`;
    } else {
      key = `label-${card.label}`;
    }
    let group = groupMap.get(key);
    if (!group) {
      group = { key, cards: [] };
      groupMap.set(key, group);
      groups.push(group);
    }
    group.cards.push(card);
  });
  groups.forEach((group) => {
    const col = document.createElement("div");
    col.className = "guandan-cascade-col";
    if (guandanHandLayout !== "compact") {
      col.style.left = "";
      col.style.top = "";
      col.style.width = "";
    }
    const selectBtn = document.createElement("button");
    selectBtn.type = "button";
    selectBtn.className = "guandan-cascade-select";
    selectBtn.textContent = "↓";
    selectBtn.addEventListener("click", () => {
      const addIds = group.cards.map((card) => card.id);
      const existing = new Set(guandanSelected);
      const allSelected = addIds.every((cid) => existing.has(cid));
      if (allSelected) {
        guandanSelected = guandanSelected.filter((cid) => !addIds.includes(cid));
      } else {
        const merged = [...guandanSelected];
        addIds.forEach((cid) => {
          if (!existing.has(cid)) {
            merged.push(cid);
          }
        });
        guandanSelected = merged;
      }
      updateGuandanSelected();
      updateGuandanButtons();
      renderGuandanHand(view);
    });
    col.appendChild(selectBtn);
    group.cards.forEach((card) => {
      const div = document.createElement("div");
      div.className = "slot";
      if (card.is_wild) div.classList.add("wild-card");
      applyGuandanCardVisualClasses(div, card);
      if (guandanSelected.includes(card.id)) div.classList.add("selected");
      div.textContent = card.label;
      div.addEventListener("click", () => {
        if (guandanSelected.includes(card.id)) {
          guandanSelected = guandanSelected.filter((cid) => cid !== card.id);
        } else {
          guandanSelected.push(card.id);
        }
        updateGuandanSelected();
        updateGuandanButtons();
        renderGuandanHand(view);
      });
      col.appendChild(div);
    });
    guandanHandEl.appendChild(col);
  });
  scheduleGuandanCascadeLayout();
}

function renderGuandanPile(view) {
  if (!guandanPileEl) return;
  guandanPileEl.innerHTML = "";
  const you = Array.isArray(view.players) ? view.players.find((p) => p.player_id === view.you) : null;
  if (!you || !Array.isArray(you.hand) || !guandanPiles.length) {
    guandanPileEl.textContent = "-";
    return;
  }
  const lookup = new Map(you.hand.map((card) => [card.id, card]));
  guandanPiles.forEach((row, rowIndex) => {
    const rowEl = document.createElement("div");
    rowEl.className = "guandan-pile-row";
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "guandan-pile-clear";
    clearBtn.textContent = "↑";
    clearBtn.addEventListener("click", () => {
      guandanPiles = guandanPiles.filter((_, idx) => idx !== rowIndex);
      updateGuandanSelected();
      updateGuandanButtons();
      renderGuandanHand(view);
      renderGuandanPile(view);
    });
    rowEl.appendChild(clearBtn);
    const selectBtn = document.createElement("button");
    selectBtn.type = "button";
    selectBtn.className = "guandan-pile-select";
    selectBtn.textContent = "A";
    selectBtn.addEventListener("click", () => {
      guandanSelected = [...row];
      updateGuandanSelected();
      updateGuandanButtons();
      renderGuandanHand(view);
      renderGuandanPile(view);
    });
    rowEl.appendChild(selectBtn);
    let added = 0;
    row.forEach((cid) => {
      const card = lookup.get(cid);
      if (!card) return;
      const div = document.createElement("div");
      div.className = "slot";
      if (card.is_wild) div.classList.add("wild-card");
      applyGuandanCardVisualClasses(div, card);
      if (guandanSelected.includes(card.id)) div.classList.add("selected");
      div.textContent = card.label;
      div.addEventListener("click", () => {
        guandanPiles = guandanPiles
          .map((pile, idx) => (idx === rowIndex ? pile.filter((pid) => pid !== card.id) : pile))
          .filter((pile) => pile.length);
        guandanSelected = guandanSelected.filter((pid) => pid !== card.id);
        updateGuandanSelected();
        updateGuandanButtons();
        renderGuandanHand(view);
        renderGuandanPile(view);
      });
      rowEl.appendChild(div);
      added += 1;
    });
    if (added) {
      guandanPileEl.appendChild(rowEl);
    }
  });
}

function renderGuandanPlayers(view) {
  if (!guandanPlayersEl) return;
  guandanPlayersEl.innerHTML = "";
  if (!Array.isArray(view.players)) {
    guandanPlayersEl.textContent = "-";
    return;
  }
  view.players.forEach((player) => {
    const relation = getGuandanTrickRelation(view, player.player_id);
    const isCurrent = player.player_id === view.current_turn;
    const playerName = player.name || player.player_id || "Player";
    const teamName = player.team || "-";
    const handCount = player.hand_count ?? "-";
    const div = document.createElement("div");
    div.className = `guandan-player guandan-player-card is-${relation}`;
    if (isCurrent) div.classList.add("is-current");
    if (player.finished) div.classList.add("is-finished");

    const top = document.createElement("div");
    top.className = "guandan-player-card-top";
    const name = document.createElement("strong");
    name.className = "guandan-player-card-name";
    name.textContent = playerName;
    top.appendChild(name);

    const tags = document.createElement("span");
    tags.className = "guandan-player-tags";
    if (player.is_bot) {
      const botTag = document.createElement("span");
      botTag.className = "guandan-player-tag";
      botTag.textContent = "BOT";
      tags.appendChild(botTag);
    }
    if (isCurrent) {
      const turnTag = document.createElement("span");
      turnTag.className = "guandan-player-tag guandan-player-tag--turn";
      turnTag.textContent = "TURN";
      tags.appendChild(turnTag);
    }
    top.appendChild(tags);

    const meta = document.createElement("div");
    meta.className = "guandan-player-card-meta";
    const team = document.createElement("span");
    team.className = "guandan-team-chip";
    team.textContent = `Team ${teamName}`;
    meta.appendChild(team);

    const cards = document.createElement("span");
    cards.className = "guandan-card-count";
    cards.textContent = `♠ ${handCount} ${handCount === 1 ? "card" : "cards"}`;
    meta.appendChild(cards);

    if (player.finished) {
      const rank = document.createElement("span");
      rank.className = "guandan-finish-chip";
      rank.textContent = `Finished #${player.finish_rank || "-"}`;
      meta.appendChild(rank);
    }

    div.appendChild(top);
    div.appendChild(meta);
    div.setAttribute(
      "aria-label",
      `${playerName}, Team ${teamName}, ${handCount} cards${isCurrent ? ", current turn" : ""}${
        player.finished ? `, finished ${player.finish_rank || ""}` : ""
      }`
    );
    guandanPlayersEl.appendChild(div);
  });
}

const GUANDAN_COMBO_LABELS = {
  single: "Single",
  pair: "Pair",
  three: "Triple",
  full_house: "Full House",
  straight: "Straight",
  three_pairs: "Three Consecutive Pairs",
  steel_plate: "Steel Plate",
  bomb: "Bomb",
  straight_flush: "Straight Flush",
  heavenly: "Heavenly Bomb",
};

function getGuandanComboLabel(trick) {
  if (!trick) return "Combo";
  if (trick.type === "bomb" && Number.isFinite(Number(trick.size))) {
    return `${trick.size}-Card Bomb`;
  }
  return GUANDAN_COMBO_LABELS[trick.type] || trick.type || "Combo";
}

function getGuandanTrickCardLabels(view) {
  if (!view || !view.current_trick) return [];
  if (Array.isArray(view.current_trick.card_labels) && view.current_trick.card_labels.length) {
    return view.current_trick.card_labels;
  }
  if (Array.isArray(view.trick_plays)) {
    const entry = view.trick_plays.find(
      (play) => play && play.player_id === view.current_trick.player_id
    );
    if (entry && Array.isArray(entry.cards)) {
      return entry.cards.filter((card) => card && card !== "Pass");
    }
  }
  return [];
}

function getGuandanTrickRelation(view, playerId) {
  const serverRelation = view && view.current_trick ? view.current_trick.relation_to_you : null;
  if (["you", "teammate", "opponent"].includes(serverRelation)) {
    return serverRelation;
  }
  if (!view || !Array.isArray(view.players)) return "player";
  if (playerId === view.you) return "you";
  const you = view.players.find((player) => player.player_id === view.you);
  const owner = view.players.find((player) => player.player_id === playerId);
  if (!you || !owner || !you.team || !owner.team) return "player";
  return you.team === owner.team ? "teammate" : "opponent";
}

function getGuandanTrickPlayer(view, playerId) {
  if (!view || !Array.isArray(view.players)) return null;
  return view.players.find((player) => player.player_id === playerId) || null;
}

function setGuandanBeatTargetTone(tone) {
  if (!guandanBeatTargetEl) return;
  ["is-open", "is-you", "is-teammate", "is-opponent"].forEach((className) => {
    guandanBeatTargetEl.classList.toggle(className, className === `is-${tone}`);
  });
}

function renderGuandanBeatTarget(view) {
  if (
    !guandanBeatTargetEl ||
    !guandanBeatRelationEl ||
    !guandanBeatTitleEl ||
    !guandanBeatOwnerEl ||
    !guandanBeatCardsEl ||
    !guandanBeatHintEl
  ) {
    return;
  }

  const trick = view && view.current_trick;
  if (!trick) {
    setGuandanBeatTargetTone("open");
    guandanBeatRelationEl.textContent = "Open trick";
    guandanBeatTargetEl.setAttribute("aria-label", "No active target to beat");
    guandanBeatCardsEl.innerHTML = "";
    const empty = document.createElement("span");
    empty.className = "guandan-beat-empty";
    empty.textContent = "Any combo";
    guandanBeatCardsEl.appendChild(empty);
    guandanBeatCardsEl.setAttribute("aria-label", "No target cards");

    if (!view) {
      guandanBeatTitleEl.textContent = "Lead any valid combo";
      guandanBeatOwnerEl.textContent = "No cards are on the table.";
      guandanBeatHintEl.textContent = "The lead player can play any valid combo.";
      return;
    }

    if (view.phase === "round_end") {
      guandanBeatRelationEl.textContent = "Round over";
      guandanBeatTitleEl.textContent = "Round complete";
      guandanBeatOwnerEl.textContent = "There is no active target.";
      guandanBeatHintEl.textContent = "Review the table, then get ready for the next round.";
      return;
    }
    if (view.game_over || view.phase === "game_over") {
      guandanBeatRelationEl.textContent = "Game over";
      guandanBeatTitleEl.textContent = "Game complete";
      guandanBeatOwnerEl.textContent = "There is no active target.";
      guandanBeatHintEl.textContent = "The final result is ready.";
      return;
    }
    if (view.phase === "tribute") {
      guandanBeatRelationEl.textContent = "Tribute";
      guandanBeatTitleEl.textContent = "Tribute in progress";
      guandanBeatOwnerEl.textContent = "Play resumes after the exchange.";
      guandanBeatHintEl.textContent = "Complete the required tribute or return action.";
      return;
    }

    const leader = getGuandanTrickPlayer(view, view.current_turn);
    const leaderName = leader ? leader.name || leader.player_id : view.current_turn;
    guandanBeatTitleEl.textContent = "Lead any valid combo";
    guandanBeatOwnerEl.textContent = "No cards are on the table.";
    guandanBeatHintEl.textContent =
      view.current_turn === view.you
        ? "You have the lead — play any valid combo."
        : `${leaderName || "The current player"} has the lead.`;
    return;
  }

  const owner = getGuandanTrickPlayer(view, trick.player_id);
  const ownerName =
    trick.player_name ||
    (owner ? owner.name || owner.player_id : trick.player_id) ||
    "Unknown player";
  const relation = getGuandanTrickRelation(view, trick.player_id);
  const relationLabels = {
    you: "You",
    teammate: "Teammate",
    opponent: "Opponent",
    player: "Player",
  };
  const relationDescriptions = {
    you: "you",
    teammate: "your teammate",
    opponent: "your opponent",
    player: "another player",
  };
  const comboLabel = getGuandanComboLabel(trick);
  const size = Number(trick.size);
  const sizeLabel = Number.isFinite(size) ? `${size} ${size === 1 ? "card" : "cards"}` : "";
  const cardLabels = getGuandanTrickCardLabels(view);

  setGuandanBeatTargetTone(relation);
  guandanBeatRelationEl.textContent = relationLabels[relation];
  guandanBeatTitleEl.textContent = sizeLabel ? `${comboLabel} · ${sizeLabel}` : comboLabel;
  guandanBeatOwnerEl.textContent =
    relation === "you" ? "Played by you." : `Played by ${ownerName}, ${relationDescriptions[relation]}.`;
  guandanBeatCardsEl.innerHTML = "";
  if (cardLabels.length) {
    cardLabels.forEach((label) => {
      const card = document.createElement("span");
      card.className = "guandan-beat-card";
      applyGuandanCardVisualClasses(card, label);
      if (label.startsWith("♥️") || label.startsWith("♦️")) card.classList.add("is-red");
      if (label.startsWith("🃏")) card.classList.add("is-joker");
      card.textContent = label;
      guandanBeatCardsEl.appendChild(card);
    });
    guandanBeatCardsEl.setAttribute("aria-label", `Target cards: ${cardLabels.join(" ")}`);
  } else {
    const empty = document.createElement("span");
    empty.className = "guandan-beat-empty";
    empty.textContent = comboLabel;
    guandanBeatCardsEl.appendChild(empty);
    guandanBeatCardsEl.setAttribute("aria-label", `Target combination: ${comboLabel}`);
  }

  const current = getGuandanTrickPlayer(view, view.current_turn);
  const currentName = current ? current.name || current.player_id : view.current_turn;
  guandanBeatHintEl.textContent =
    view.current_turn === view.you
      ? `Your turn — play a legal combination that beats this ${comboLabel}, or pass.`
      : `${currentName || "The current player"} is deciding whether to beat it.`;
  guandanBeatTargetEl.setAttribute(
    "aria-label",
    `${comboLabel} to beat, played by ${ownerName}, ${relationDescriptions[relation]}`
  );
}

function renderGuandanTrickPlays(view) {
  if (!guandanTrickPlaysLabel) return;
  if (!Array.isArray(view.players) || !view.players.length) {
    guandanTrickPlaysLabel.textContent = "-";
    return;
  }
  const playsById = new Map();
  if (Array.isArray(view.trick_plays)) {
    view.trick_plays.forEach((entry) => {
      if (!entry) return;
      playsById.set(entry.player_id, entry);
    });
  }
  const botExplain = view.bot_explain || {};
  const botExplainHistory = view.bot_explain_history || {};
  const rows = view.players
    .map((player) => {
      const entry = playsById.get(player.player_id);
      const cards = entry && Array.isArray(entry.cards) && entry.cards.length ? entry.cards.join(" ") : "-";
      const explain = botExplain[player.player_id];
      const history = Array.isArray(botExplainHistory[player.player_id]) ? botExplainHistory[player.player_id] : [];
      const hasExplain = !!explain || history.length > 0;
      const relation = getGuandanTrickRelation(view, player.player_id);
      const rowClasses = ["guandan-trick-player-row", `is-${relation}`];
      if (player.player_id === view.current_turn) rowClasses.push("guandan-current-turn-row");
      if (player.finished) rowClasses.push("is-finished");
      let playerCell = player.name || player.player_id;
      if (player.is_bot && hasExplain) {
        playerCell = `<button type="button" class="guandan-bot-explain-btn" data-player="${player.player_id}">${playerCell}</button>`;
      }
      const progress = getGuandanBotProgressMarkup(player.player_id);
      const playerCellContent = `
        <div class="guandan-player-cell">
          <span class="guandan-player-name">${playerCell}</span>
          ${progress}
        </div>
      `;
      let trickCell = cards;
      if (player.is_bot && explain && cards !== "-") {
        trickCell = `<button type="button" class="guandan-bot-explain-btn" data-player="${player.player_id}">${cards}</button>`;
      }
      return `
        <tr class="${rowClasses.join(" ")}">
          <td>${playerCellContent}</td>
          <td>${player.hand_count ?? "-"}</td>
          <td>${trickCell}</td>
        </tr>
      `;
    })
    .join("");
  guandanTrickPlaysLabel.innerHTML = `
    <table class="guandan-trick-plays-table">
      <thead>
        <tr>
          <th>Player</th>
          <th>Cards Left</th>
          <th>Trick</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
  const explainBtns = guandanTrickPlaysLabel.querySelectorAll(".guandan-bot-explain-btn");
  explainBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const playerId = btn.getAttribute("data-player");
      if (playerId) {
        showGuandanBotExplain(playerId);
      }
    });
  });
}

function stopGuandanBotProgressTimer() {
  if (guandanBotProgressTimer) {
    window.clearInterval(guandanBotProgressTimer);
    guandanBotProgressTimer = null;
  }
}

function getGuandanBotProgressValue() {
  const status = guandanBotProgressStatus;
  if (!status || !status.running || !status.player_id) {
    return null;
  }
  if (typeof status.progress === "number" && Number.isFinite(status.progress)) {
    return Math.max(0.0, Math.min(0.99, status.progress));
  }
  const startedAt = Number(status.started_at_ms || 0);
  const thinkBudget = Math.max(40, Number(status.think_budget_ms || 6000));
  if (!startedAt) {
    return 0.08;
  }
  const elapsed = Math.max(0, Date.now() - startedAt);
  const ratio = elapsed / thinkBudget;
  if (ratio <= 0) return 0.08;
  if (ratio < 0.85) return Math.max(0.08, ratio * 0.88);
  if (ratio < 1.4) return 0.75 + (ratio - 0.85) / 0.55 * 0.15;
  if (ratio < 2.5) return 0.9 + (ratio - 1.4) / 1.1 * 0.06;
  return 0.96;
}

function getGuandanBotProgressMarkup(playerId) {
  const status = guandanBotProgressStatus;
  if (!status || !status.running || status.player_id !== playerId) {
    return "";
  }
  const progress = getGuandanBotProgressValue();
  if (progress == null) {
    return "";
  }
  const percent = Math.max(1, Math.min(99, Math.round(progress * 100)));
  const isMcts = status.stage === "mcts";
  const stageClass = isMcts ? " guandan-bot-progress-mcts" : "";
  const label = isMcts ? "MCTS search" : "AI thinking";
  const title = [status.stage || "thinking", status.detail || "AI thinking"]
    .filter(Boolean)
    .join(": ");
  return `
    <span class="guandan-bot-progress${stageClass}" aria-label="${label} ${percent}%" title="${title}">
      <span class="guandan-bot-progress-bar">
        <span class="guandan-bot-progress-fill" style="width:${percent}%"></span>
      </span>
      <span class="guandan-bot-progress-text">${percent}%</span>
    </span>
  `;
}

function syncGuandanBotProgress(status) {
  guandanBotProgressStatus = status && status.running ? { ...status } : null;
  stopGuandanBotProgressTimer();
  if (!guandanBotProgressStatus || !currentGuandanView) {
    return;
  }
  guandanBotProgressTimer = window.setInterval(() => {
    if (!guandanBotProgressStatus || !currentGuandanView) {
      stopGuandanBotProgressTimer();
      return;
    }
    renderGuandanTrickPlays(currentGuandanView);
  }, 120);
}

function renderGuandanBotProgress(status) {
  syncGuandanBotProgress(status || null);
  if (currentGuandanView) {
    renderGuandanTrickPlays(currentGuandanView);
  }
}

function renderGuandanTribute(view) {
  if (!guandanTributeLabel) return;
  if (!view.tribute) {
    guandanTributeLabel.textContent = "-";
    if (guandanTributeDetails) guandanTributeDetails.textContent = "No tribute this round.";
    if (guandanTributeStatus) guandanTributeStatus.open = false;
    return;
  }
  const tribute = view.tribute;
  const parts = [];
  parts.push(`${tribute.stage} ${tribute.type}`);
  if (Array.isArray(tribute.payers) && tribute.payers.length) {
    parts.push(`payers: ${tribute.payers.join(", ")}`);
  }
  if (Array.isArray(tribute.receivers) && tribute.receivers.length) {
    parts.push(`receivers: ${tribute.receivers.join(", ")}`);
  }
  if (tribute.tribute_cards && typeof tribute.tribute_cards === "object") {
    const entries = Object.entries(tribute.tribute_cards);
    if (entries.length) {
      const labels = entries.map(([name, card]) => `${name}: ${card}`);
      parts.push(`tribute cards: ${labels.join(", ")}`);
    }
  }
  if (tribute.return_cards && typeof tribute.return_cards === "object") {
    const entries = Object.entries(tribute.return_cards);
    if (entries.length) {
      const labels = entries.map(([name, card]) => `${name}: ${card}`);
      parts.push(`return cards: ${labels.join(", ")}`);
    }
  }
  guandanTributeLabel.textContent = parts[0];
  if (guandanTributeDetails) guandanTributeDetails.textContent = parts.join(" | ");
}

function renderGuandanGameState(data) {
  const view = data.view;
  if (!view) return;
  currentGuandanView = view;
  syncGuandanBotProgress(data.bot_status || null);
  if (guandanPhaseLabel) guandanPhaseLabel.textContent = view.phase || "-";
  if (guandanRoundLabel) guandanRoundLabel.textContent = view.round_number || "-";
  if (guandanTurnLabel) {
    const current = Array.isArray(view.players)
      ? view.players.find((p) => p.player_id === view.current_turn)
      : null;
    guandanTurnLabel.textContent = current ? current.name : view.current_turn || "-";
  }
  if (guandanDealerLabel) guandanDealerLabel.textContent = view.dealer_team || "-";
  if (guandanLevelLabel) guandanLevelLabel.textContent = view.level_rank || "-";
  renderGuandanBeatTarget(view);
  renderGuandanTrickPlays(view);
  renderGuandanTribute(view);
  renderGuandanHand(view);
  renderGuandanPile(view);
  renderGuandanPlayers(view);
  updateGuandanSelected();
  updateGuandanButtons();
  guandanHintWidget.refresh();
}

const GUANDAN_HELP_TEXT = `
<h3>Overview</h3>
<p>Guandan is a 4-player partnership climbing game using two decks. You and your partner try to go out first and level up.</p>

<h3>Key Concepts</h3>
<ul>
  <li><strong>Level Rank</strong> (主牌): current rank that is stronger than normal ranks.</li>
  <li><strong>Wild Card</strong>: the level card in ♥️ can substitute for any non-joker card when forming combos.</li>
  <li><strong>Jokers</strong>: 🃏B (big) is highest, 🃏S (small) is next.</li>
</ul>

<h3>Common Combos</h3>
<ul>
  <li>Single, Pair, Three of a Kind</li>
  <li>Full House (3 + 2)</li>
  <li>Straight (5 cards), Three Consecutive Pairs, Steel Plate (two consecutive triples)</li>
  <li>Bombs (4+ of a kind), Straight Flush, Heavenly (🃏B🃏B🃏S🃏S)</li>
</ul>

<h3>Round Flow</h3>
<ul>
  <li>First round starts with the player who receives the marked visible card.</li>
  <li>Players take turns following the lead or passing.</li>
  <li>When three players pass, the last player to play leads the next trick.</li>
</ul>

<h3>Tribute</h3>
<ul>
  <li>Based on last round’s finishing order, losers may tribute their highest card (excluding ♥️ level card).</li>
  <li>Receivers return a card ≤ 10 if possible.</li>
  <li>Two 🃏B in hand cancels tribute.</li>
</ul>

<h3>Hand Organization</h3>
<p><strong>Pile (≡)</strong> groups selected cards. <strong>Hint (💡)</strong> opens a dialog that lists the playable combos for the current trick while keeping each pile intact: a pile is selected in full or not at all, so combos that would split a pile are not listed. Select only chooses those cards in your hand and never plays them. When no such combo is available the dialog explains why. Return cards from a pile to your hand to allow hints that use them separately.</p>

<h3>Bot Thinking</h3>
<p>Choose bot thinking times when creating a room, or adjust them in the lobby before starting. Times are in seconds.</p>
<ul>
  <li><strong>Overall target</strong>: defaults to 6 seconds for a move. Heuristic evaluation always completes its full comparison, even if it takes longer.</li>
  <li><strong>MCTS max</strong> and <strong>Endgame max</strong>: limit the time for each search, including its setup. Leave them blank for Auto, which uses the remaining overall time. An explicit maximum cannot exceed the time remaining for the move.</li>
  <li>To allow a longer search, increase the overall target as well as that search's maximum. A maximum is a limit, not a required wait; a search can finish earlier. Large-hand, many-branch MCTS remains disabled.</li>
</ul>
<p>The progress bar is blue during evaluation and purple during MCTS search. Hover over the bar for the current stage.</p>
`;

const GUANDAN_BUTTON_EXPLANATIONS = {
  guandanPlayBtn: {
    name: "Play",
    description: "Play the selected cards as a valid combo. The combo must beat the current trick if there is one.",
    cost: "Your Turn",
    costType: "free",
  },
  guandanPassBtn: {
    name: "Pass",
    description: "Skip your turn when you cannot or do not want to beat the current trick.",
    cost: "Your Turn",
    costType: "free",
  },
  guandanHintBtn: {
    name: "Hint",
    description: "Open the Hint dialog, which lists the playable combos for the current trick. Select chooses those cards in your hand, taking each pile in full or not at all, and never plays them.",
    cost: "Assist",
    costType: "free",
  },
  guandanFindSfBtn: {
    name: "Find SF",
    description: "Cycle through available straight flush selections in your hand.",
    cost: "Assist",
    costType: "free",
  },
  guandanPileBtn: {
    name: "Pile",
    description: "Move the selected cards into a personal pile to organize your hand.",
    cost: "Organize",
    costType: "free",
  },
  guandanTributeBtn: {
    name: "Tribute",
    description: "Give your highest eligible card to the winner (♥️ level card is protected).",
    cost: "Required",
    costType: "end",
  },
  guandanReturnBtn: {
    name: "Return",
    description: "Return a card (≤ 10 if possible) to the tribute payer.",
    cost: "Required",
    costType: "end",
  },
  guandanNextRoundBtn: {
    name: "Next Round",
    description: "Start the next round after the current round ends.",
    cost: "Start Round",
    costType: "free",
  },
  guandanPlayAgainBtn: {
    name: "Play Again",
    description: "Restart the match with the same players and configuration.",
    cost: "Restart",
    costType: "end",
  },
};

function showGuandanHeaderActions(show) {
  if (guandanHeaderActions) {
    guandanHeaderActions.style.display = show ? "flex" : "none";
  }
  if (!show) {
    guandanHintWidget?.close();
  }
}

function showGuandanHelpModal() {
  exitGuandanExplainMode();
  window.obgOpenGameHelp("guandan", { en: GUANDAN_HELP_TEXT });
}

function closeGuandanHelpModal() {
  if (guandanHelpModal) {
    setModalVisible(guandanHelpModal, false);
  }
}

function updateGuandanExplainClasses(enabled) {
  Object.keys(GUANDAN_BUTTON_EXPLANATIONS).forEach((buttonId) => {
    const btn = document.getElementById(buttonId);
    if (btn) {
      btn.classList.toggle("has-explanation", enabled);
    }
  });
}

function findGuandanButtonAtPoint(x, y) {
  for (const buttonId of Object.keys(GUANDAN_BUTTON_EXPLANATIONS)) {
    const btn = document.getElementById(buttonId);
    if (!btn) continue;
    const rect = btn.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      return buttonId;
    }
  }
  return null;
}

function toggleGuandanExplainMode() {
  guandanExplainMode = !guandanExplainMode;
  document.body.classList.toggle("guandan-explain-mode", guandanExplainMode);
  updateGuandanExplainClasses(guandanExplainMode);
  if (guandanExplainBtn) {
    guandanExplainBtn.classList.toggle("active", guandanExplainMode);
  }
}

function exitGuandanExplainMode() {
  if (!guandanExplainMode) return;
  guandanExplainMode = false;
  document.body.classList.remove("guandan-explain-mode");
  updateGuandanExplainClasses(false);
  if (guandanExplainBtn) {
    guandanExplainBtn.classList.remove("active");
  }
}

function showGuandanButtonExplanation(buttonId) {
  const explanation = GUANDAN_BUTTON_EXPLANATIONS[buttonId];
  if (!explanation || !guandanExplainContent || !guandanExplainModal) {
    return;
  }
  let costClass = "free";
  if (explanation.costType === "end") costClass = "end";
  guandanExplainContent.innerHTML = `
    <h4>${explanation.name}</h4>
    <p>${explanation.description}</p>
    <span class="explain-cost ${costClass}">${explanation.cost}</span>
  `;
  setModalVisible(guandanExplainModal, true);
}

function closeGuandanExplainModal() {
  if (guandanExplainModal) {
    setModalVisible(guandanExplainModal, false);
  }
}

const GUANDAN_BOT_COMPONENT_LABELS = {
  protect_teammate: "Protect teammate",
  hand_pressure: "Hand pressure",
  team_finish: "Team finish",
  play_cards: "Play size",
  shape_value: "Shape value",
  finish_bonus: "Finish bonus",
  bomb_bonus: "Bomb bonus",
  wild_penalty: "Wild penalty",
  opp_block: "Opp likely blocked",
  opp_risk: "Opp likely beats",
  avoid_overtrick: "Avoid overtrick",
  seize_tempo: "Seize tempo",
  pass_opportunity_cost: "Pass opportunity cost",
  lead_finish_bonus: "Lead finish",
  remaining_penalty: "Remaining penalty",
  mcts_avg: "MCTS avg",
  mcts_std: "MCTS std",
  mcts_win_rate: "MCTS win rate",
  mcts_min: "MCTS min",
  mcts_max: "MCTS max",
};

function formatGuandanBotComponents(components) {
  if (!components) return "-";
  const entries = Object.entries(components)
    .filter(([key, value]) => key.startsWith("mcts_") || Math.abs(value) > 0.001)
    .map(([key, value]) => {
      const label = GUANDAN_BOT_COMPONENT_LABELS[key] || key;
      if (key === "mcts_win_rate") {
        const percent = Math.round(value * 100);
        return `<span>${label}: ${percent}%</span>`;
      }
      const rounded = Math.round(value * 10) / 10;
      return `<span>${label}: ${rounded}</span>`;
    });
  if (!entries.length) return "-";
  return `<div class="guandan-bot-explain-components">${entries.join("")}</div>`;
}

function formatGuandanBotComponentsText(components) {
  if (!components) return "-";
  const entries = Object.entries(components)
    .filter(([key, value]) => key.startsWith("mcts_") || Math.abs(value) > 0.001)
    .map(([key, value]) => {
      if (key === "mcts_win_rate") {
        return `${key}=${Math.round(value * 100)}%`;
      }
      const rounded = Math.round(value * 10) / 10;
      return `${key}=${rounded}`;
    });
  return entries.length ? entries.join(", ") : "-";
}

const GUANDAN_BOT_STAGE_LABELS = {
  heuristic: "Heuristic",
  nn: "NN",
  minimax: "MiniMax",
  mcts: "MCTS",
  finalize: "Finalize",
};

function formatGuandanBotDuration(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  if (value >= 100) return `${Math.round(value)} ms`;
  return `${Math.round(value * 10) / 10} ms`;
}

function buildGuandanBotTimingHtml(timing) {
  if (!timing || typeof timing.total_ms !== "number") return "";
  const stages = timing.stages_ms && typeof timing.stages_ms === "object" ? timing.stages_ms : {};
  const stageItems = Object.entries(stages)
    .filter(([, value]) => typeof value === "number" && Number.isFinite(value))
    .map(([name, value]) => {
      const label = GUANDAN_BOT_STAGE_LABELS[name] || name;
      return `<span>${label} ${formatGuandanBotDuration(value)}</span>`;
    })
    .join("");
  const overBudget = typeof timing.over_budget_ms === "number" && timing.over_budget_ms > 0.05;
  const hardExceeded = Boolean(timing.hard_deadline_reached);
  const tone = hardExceeded ? "is-over-budget" : timing.deadline_limited || overBudget ? "is-warning" : "is-ok";
  const budget = typeof timing.budget_ms === "number" ? formatGuandanBotDuration(timing.budget_ms) : "-";
  const hardBudget = typeof timing.hard_budget_ms === "number"
    ? formatGuandanBotDuration(timing.hard_budget_ms)
    : null;
  const hardText = hardBudget ? ` · Hard limit ${hardBudget}` : "";
  const overText = overBudget ? ` · Over by ${formatGuandanBotDuration(timing.over_budget_ms)}` : "";
  const events = Array.isArray(timing.fallback_events) ? timing.fallback_events : [];
  const fallbackHtml = events
    .map((event) => {
      const route = event && event.from && event.to ? `${event.from} → ${event.to}` : "Deadline fallback";
      const reason = event && event.reason ? event.reason : "The allotted time was exhausted.";
      return `<div class="guandan-bot-timeout-warning"><strong>⚠️ Deadline fallback:</strong> ${route}<div>${reason}</div></div>`;
    })
    .join("");
  return `
    <div class="guandan-bot-timing-card ${tone}">
      <div><strong>⏱️ Actual:</strong> ${formatGuandanBotDuration(timing.total_ms)} / ${budget}${hardText}${overText}</div>
      ${stageItems ? `<div class="guandan-bot-timing-stages">${stageItems}</div>` : ""}
    </div>
    ${fallbackHtml}
  `;
}

function getGuandanPlayerName(view, playerId) {
  if (!view || !Array.isArray(view.players)) return playerId || "-";
  const player = view.players.find((entry) => entry.player_id === playerId);
  return player ? player.name || player.player_id : playerId || "-";
}

function getGuandanCurrentTrickCards(view) {
  if (!view || !view.current_trick) return "-";
  if (Array.isArray(view.trick_plays)) {
    const entry = view.trick_plays.find((play) => play && play.player_id === view.current_trick.player_id);
    if (entry && Array.isArray(entry.cards) && entry.cards.length) {
      return entry.cards.join(" ");
    }
  }
  return `${view.current_trick.type || "-"} (size ${view.current_trick.size ?? "-"})`;
}

function getGuandanBotExplainTargetText(view) {
  if (!view || !view.current_trick) return "Lead / no target";
  const comboType = view.current_trick.type || "-";
  const leader = getGuandanPlayerName(view, view.current_trick.player_id);
  const cards = getGuandanCurrentTrickCards(view);
  return `${comboType} by ${leader}: ${cards}`;
}

async function copyGuandanBotExplainToClipboard(text) {
  if (typeof copyTextToClipboard === "function") {
    return copyTextToClipboard(text);
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      return false;
    }
  }
  return false;
}

function buildGuandanRoundHistoryClipboardText(view) {
  if (!view || !Array.isArray(view.round_history) || !view.round_history.length) {
    return "";
  }
  const sections = [];
  view.round_history.forEach((roundEntry) => {
    const roundNumber = roundEntry && roundEntry.round_number != null ? roundEntry.round_number : "-";
    const headerBits = [`Round ${roundNumber}`];
    if (roundEntry && roundEntry.dealer_team) {
      headerBits.push(`dealer=${roundEntry.dealer_team}`);
    }
    if (roundEntry && roundEntry.level_rank != null) {
      headerBits.push(`level=${roundEntry.level_rank}`);
    }
    if (roundEntry && roundEntry.status) {
      headerBits.push(`status=${roundEntry.status}`);
    }
    sections.push(headerBits.join(" "));
    const tricks = Array.isArray(roundEntry && roundEntry.tricks) ? roundEntry.tricks : [];
    if (!tricks.length) {
      sections.push("No tricks yet.");
      return;
    }
    tricks.forEach((trick) => {
      const leader = getGuandanPlayerName(view, trick && trick.leader_id);
      const winner = getGuandanPlayerName(view, trick && trick.winner_id);
      sections.push(
        `Trick ${trick && trick.index != null ? trick.index : "-"} leader=${leader} winner=${winner} status=${(trick && trick.status) || "-"}`
      );
      const actions = Array.isArray(trick && trick.actions) ? trick.actions : [];
      if (!actions.length) {
        sections.push("  (no actions)");
        return;
      }
      actions.forEach((action, index) => {
        const actor = getGuandanPlayerName(view, action && action.player_id);
        if (action && action.type === "play") {
          const cards = Array.isArray(action.cards) && action.cards.length ? action.cards.join(" ") : "-";
          const notes = [];
          if (action.combo_type) {
            notes.push(`combo=${action.combo_type}`);
          }
          if (action.combo_size != null) {
            notes.push(`size=${action.combo_size}`);
          }
          if (action.hand_count_after != null) {
            notes.push(`left=${action.hand_count_after}`);
          }
          if (action.finished_rank != null) {
            notes.push(`finish#${action.finished_rank}`);
          }
          sections.push(`${index + 1}. ${actor}: ${cards}${notes.length ? ` (${notes.join(", ")})` : ""}`);
          return;
        }
        const notes = [];
        if (action && action.hand_count_after != null) {
          notes.push(`left=${action.hand_count_after}`);
        }
        if (action && action.finished_rank != null) {
          notes.push(`finish#${action.finished_rank}`);
        }
        sections.push(`${index + 1}. ${actor}: Pass${notes.length ? ` (${notes.join(", ")})` : ""}`);
      });
    });
  });
  return sections.join("\n");
}

function formatGuandanSearchValue(value) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : "-";
}

function escapeGuandanBotExplainText(text) {
  return String(text).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[character]));
}

function buildGuandanBotBlacklistText(policy) {
  if (!policy || typeof policy !== "object") return "";
  const scopes = {
    heuristic_points_uncalibrated: "Heuristic points (uncalibrated)",
    mcts_value_plus_normalized_prior: "MCTS search score",
    minimax_search: "Minimax search score",
    proven_terminal: "Proven terminal team value",
    sampled_terminal: "Sampled terminal team value",
    forced_action_no_comparison: "Only legal action (no score comparison)",
  };
  const scope = scopes[policy.scope] || policy.scope || "Decision score";
  const lines = [policy.scope === "quick_decision_only"
    ? `Quick decision ${formatGuandanSearchValue(policy.decision_score)}; value / penalty split unavailable.`
    : `${scope}: original value ${formatGuandanSearchValue(policy.value_score)} − finite penalty ${formatGuandanSearchValue(policy.penalty)} = decision ${formatGuandanSearchValue(policy.decision_score)}`];
  if (policy.scope !== "heuristic_points_uncalibrated" && policy.heuristic_penalty > 0) {
    lines.push(`Policy conversion: ${formatGuandanSearchValue(policy.heuristic_penalty)} heuristic points × ${formatGuandanSearchValue(policy.penalty_scale)} = ${formatGuandanSearchValue(policy.penalty)} search points.`);
  }
  const ruleNames = {
    response_material_prior: "Preserve response material",
    overbomb_prior: "Preserve a bomb",
  };
  for (const rule of Array.isArray(policy.rules) ? policy.rules : []) {
    const cost = rule.waived_penalty > 0
      ? `${formatGuandanSearchValue(rule.waived_penalty)} heuristic points waived`
      : `${formatGuandanSearchValue(rule.penalty)} heuristic points`;
    lines.push(`${ruleNames[rule.id] || rule.id || "Rule"}: ${cost}${rule.reason ? `. ${rule.reason}` : ""}`);
  }
  if (policy.exemption) {
    const exemptions = {
      common_public_runout_proven: "A common public runout proves the team result.",
      public_hands_determined: "Public card ownership determines the complete endgame.",
      maximal_team_finish_proven: "Finishing reaches the best possible team result.",
      team_value_already_settled: "The team result is already settled.",
    };
    lines.push(`Exemption: ${exemptions[policy.exemption] || policy.exemption}`);
  }
  if (policy.selection_reason) lines.push(policy.selection_reason);
  return lines.join("\n");
}

function buildGuandanBotBlacklistHtml(policy) {
  const text = buildGuandanBotBlacklistText(policy);
  if (!text) return "";
  const lines = text.split("\n").map(escapeGuandanBotExplainText);
  return `<div class="guandan-bot-policy"><div>${lines[0]}</div>${lines.length > 1
    ? `<details><summary>Policy rules and exemptions</summary>${lines.slice(1).map((line) => `<div>${line}</div>`).join("")}</details>`
    : ""}</div>`;
}

function buildGuandanBotSearchText(explain) {
  if (explain.method_details && explain.method_details.forced_action) {
    return "Only one legal action. Scoring and search were skipped.";
  }
  const search = explain.search;
  if (!search) return "";
  const decision = search.decision || {};
  const reasons = {
    agreement: "Search agrees with the heuristic plan.",
    search_preference: "Search selected an alternative without breaking a protected control plan.",
    supported_plan_change: "Consistent search gains justify changing the control plan.",
    preserve_control_plan: "Kept the control plan: sampled gains do not justify changing it.",
    incomplete_plan_comparison: "Kept the control plan: the comparison did not finish.",
    uncovered_retained_bomb: "Kept the control plan: the opponent's retained bomb is not covered.",
    no_proposal: "Search did not return an alternative.",
  };
  const lines = [reasons[decision.reason] || "Minimax comparison."];
  if (decision.reference) lines.push(`Heuristic plan: ${decision.reference.join(" ")}`);
  if (decision.proposal) lines.push(`Search proposal: ${decision.proposal.join(" ")}`);
  const risks = {
    wild_control_reserve: "wildcard control combinations",
    cash_unbeaten_group: "a complete group with no higher ordinary reply",
    keep_takeover: "taking the lead before a short opponent",
  };
  const protections = Object.keys(decision.plan_risks || {}).map((key) => risks[key] || key);
  if (protections.length) lines.push(`Protected: ${protections.join("; ")}`);
  if (typeof decision.paired_gain_lower === "number") {
    lines.push(`Paired gain: ${formatGuandanSearchValue(decision.paired_gain)}; conservative gain: ${formatGuandanSearchValue(decision.paired_gain_lower)}; required: ${formatGuandanSearchValue(decision.required_gain)}`);
  }
  lines.push(`Completed search depth: ${search.completed_depth ?? "-"}. Search values and heuristic scores are separate.`);
  for (const candidate of search.candidates || []) {
    lines.push(`${candidate.selected ? "Chosen: " : "Alternative: "}${candidate.cards.join(" ")} | search=${formatGuandanSearchValue(candidate.value)} mean=${formatGuandanSearchValue(candidate.mean)} std=${formatGuandanSearchValue(candidate.std)} samples=${candidate.samples} heuristic=${formatGuandanSearchValue(candidate.heuristic_score)}`);
    if (Object.prototype.hasOwnProperty.call(candidate, "decision_score")) {
      lines.push(buildGuandanBotBlacklistText({
        scope: "minimax_search", value_score: candidate.value_score,
        penalty: candidate.penalty, decision_score: candidate.decision_score,
        heuristic_penalty: candidate.blacklist_penalty, penalty_scale: candidate.penalty_scale,
      }));
    }
  }
  return lines.join("\n");
}

function buildGuandanBotSearchHtml(explain) {
  const text = buildGuandanBotSearchText(explain);
  if (!text) return "";
  const escaped = escapeGuandanBotExplainText(text);
  const lines = escaped.split("\n");
  return `<div><strong>Search decision:</strong> ${lines[0]}</div>${lines.length > 1
    ? `<details><summary>Search comparison and control plan</summary>${lines.slice(1).map((line) => `<div class="hint">${line}</div>`).join("")}</details>`
    : ""}`;
}

function buildGuandanBotExplainClipboardText(playerId, explain) {
  const view = currentGuandanView;
  if (!view || !explain) return "";
  const context = explain.decision || view;
  const chosen = explain.chosen || {};
  const chosenCards = Array.isArray(chosen.cards) ? chosen.cards : [];
  const remainingHand = Array.isArray(explain.hand) ? explain.hand : [];
  const handBeforeAction = Array.isArray(explain.hand_before) ? explain.hand_before : remainingHand;
  const players = Array.isArray(context.players) ? context.players : [];
  const trickPlays = Array.isArray(context.trick_plays) ? context.trick_plays : [];
  const top = Array.isArray(explain.top) ? explain.top : [];
  const methodDetails = explain.method_details || {};
  const timing = explain.timing || {};
  const playerLine = players
    .map((player) => {
      const tags = [];
      if (player.player_id === playerId) tags.push("bot");
      if (player.player_id === context.current_turn) tags.push("turn");
      if (player.finished) tags.push(`finish#${player.finish_rank ?? "-"}`);
      const suffix = tags.length ? `(${tags.join(",")})` : "";
      return `${player.name || player.player_id}[${player.team || "-"}]:${player.hand_count ?? "-"}${suffix}`;
    })
    .join(" | ");
  const countLine = players
    .map((player) => `${player.name || player.player_id}:${player.hand_count ?? "-"}`)
    .join(" | ");
  const trickLine = trickPlays.length
    ? trickPlays
        .map((entry) => `${entry.name || getGuandanPlayerName(context, entry.player_id)}:${(entry.cards || []).join(" ") || "-"}`)
        .join(" | ")
    : "-";
  const topLines = top.length
    ? top
        .map((entry, index) => {
          const cards = Array.isArray(entry.cards) ? entry.cards.join(" ") : "-";
          const score = typeof entry.score === "number" ? Math.round(entry.score * 10) / 10 : "-";
          const policyText = buildGuandanBotBlacklistText(entry.blacklist);
          return `${index + 1}) ${cards} @${score} :: ${formatGuandanBotComponentsText(entry.components)}${policyText ? `\n${policyText}` : ""}`;
        })
        .join("\n")
    : "-";
  const detailBits = [];
  if (typeof methodDetails.sims_per_action === "number") {
    detailBits.push(`sims=${methodDetails.sims_per_action}`);
  }
  if (typeof methodDetails.depth === "number") {
    detailBits.push(`depth=${methodDetails.depth}`);
  }
  if (typeof methodDetails.candidates === "number") {
    detailBits.push(`cand=${methodDetails.candidates}`);
  }
  if (typeof methodDetails.tree_ply === "number") {
    detailBits.push(`tree=${methodDetails.tree_ply}`);
  }
  if (typeof methodDetails.reply_width === "number") {
    detailBits.push(`reply=${methodDetails.reply_width}`);
  }
  if (typeof methodDetails.risk_lambda === "number") {
    detailBits.push(`risk=${methodDetails.risk_lambda}`);
  }
  const timingBits = [];
  if (typeof timing.total_ms === "number") {
    timingBits.push(`actual=${formatGuandanBotDuration(timing.total_ms)}`);
  }
  if (typeof timing.budget_ms === "number") {
    timingBits.push(`budget=${formatGuandanBotDuration(timing.budget_ms)}`);
  }
  const stageTimingText = Object.entries(timing.stages_ms || {})
    .filter(([, value]) => typeof value === "number" && Number.isFinite(value))
    .map(([stage, value]) => `${stage}=${formatGuandanBotDuration(value)}`)
    .join(" ");
  const fallbackText = (Array.isArray(timing.fallback_events) ? timing.fallback_events : [])
    .map((event) => `${event.from || "search"}->${event.to || "fallback"}: ${event.reason || "deadline reached"}`)
    .join(" | ");
  const trickSummary = context.current_trick
    ? `${context.current_trick.type || "-"}:${getGuandanPlayerName(context, context.current_trick.player_id)}:${getGuandanCurrentTrickCards(context)}`
    : "-";
  const targetSummary = getGuandanBotExplainTargetText(context);
  return [
    "guandan_bot_review",
    `bot=${getGuandanPlayerName(context, playerId)} method=${explain.method || "heuristic"} ${detailBits.join(" ")}`.trim(),
    `timing=${timingBits.join(" ") || "-"}${stageTimingText ? ` stages(${stageTimingText})` : ""}`,
    `deadline_fallback=${fallbackText || "none"}`,
    `phase=${context.phase || "-"} round=${context.round_number ?? "-"} dealer=${context.dealer_team ?? "-"} level=${context.level_rank ?? "-"} turn=${getGuandanPlayerName(context, context.current_turn)}`,
    `trick=${trickSummary}`,
    `target=${targetSummary}`,
    `players=${playerLine || "-"}`,
    `counts=${countLine || "-"}`,
    `trick_plays=${trickLine}`,
    `hand_before=${handBeforeAction.join(" ") || "-"}`,
    `hand_after=${remainingHand.join(" ") || "-"}`,
    `chosen=${chosenCards.join(" ") || "-"} score=${typeof chosen.score === "number" ? Math.round(chosen.score * 10) / 10 : "-"} comps=${formatGuandanBotComponentsText(chosen.components)}`,
    `score_model=${explain.score_model || "heuristic"}`,
    ...(chosen.blacklist ? [buildGuandanBotBlacklistText(chosen.blacklist)] : []),
    buildGuandanBotSearchText(explain),
    "top=",
    topLines,
  ].join("\n");
}

function buildGuandanBotExplainVerboseClipboardText(playerId, explain) {
  const base = buildGuandanBotExplainClipboardText(playerId, explain);
  const history = buildGuandanRoundHistoryClipboardText(currentGuandanView);
  if (!history) {
    return base;
  }
  return `${base}\n=====\n${history}`;
}

function getGuandanBotExplainEntries(playerId) {
  if (!currentGuandanView || !playerId) return [];
  const historyByBot = currentGuandanView.bot_explain_history || {};
  const entries = Array.isArray(historyByBot[playerId]) ? historyByBot[playerId].slice() : [];
  const latest = currentGuandanView.bot_explain ? currentGuandanView.bot_explain[playerId] : null;
  const latestChosen = Array.isArray(latest && latest.chosen && latest.chosen.cards)
    ? latest.chosen.cards.join("|")
    : "";
  const tail = entries.length ? entries[entries.length - 1] : null;
  const tailExplain = tail && tail.explain ? tail.explain : null;
  const tailChosen = Array.isArray(tailExplain && tailExplain.chosen && tailExplain.chosen.cards)
    ? tailExplain.chosen.cards.join("|")
    : "";
  const sameLatest =
    !!latest &&
    !!tailExplain &&
    tailChosen === latestChosen &&
    (tail.round_number ?? null) === (currentGuandanView.round_number ?? null) &&
    (tail.action_type || "") ===
      (Array.isArray(latest.chosen && latest.chosen.cards) && latest.chosen.cards[0] === "Pass" ? "pass" : "play");
  if (latest && !sameLatest) {
    entries.push({
      round_number: currentGuandanView.round_number,
      phase: currentGuandanView.phase,
      action_type: Array.isArray(latest.chosen && latest.chosen.cards) && latest.chosen.cards[0] === "Pass" ? "pass" : "play",
      card_ids: [],
      explain: latest,
    });
  }
  return entries;
}

function buildGuandanAgentExplainClipboardText(playerId, entry, explain) {
  const name = getGuandanPlayerName(currentGuandanView, playerId);
  const chosen = Array.isArray(explain.chosen && explain.chosen.cards) ? explain.chosen.cards.join(" ") : "-";
  const round = entry && entry.round_number != null ? entry.round_number : "-";
  const phase = entry && entry.phase ? entry.phase : "-";
  const actionType = entry && entry.action_type ? entry.action_type : "-";
  return [
    "guandan_agent_review",
    "bot=" + name + " method=agent round=" + round + " phase=" + phase + " action=" + actionType,
    "chosen=" + (chosen || "-"),
    "reason=" + (explain.reason || "-"),
  ].join("\n");
}

// Agent bots publish one public reason per play; show that instead of the
// rule-based score breakdown.
function renderGuandanAgentExplain(playerId, entry, explain, entries, safeIndex) {
  guandanBotExplainPlayerId = playerId;
  guandanBotExplainHistoryIndex = safeIndex;
  const chosenCards = Array.isArray(explain.chosen && explain.chosen.cards) && explain.chosen.cards.length
    ? explain.chosen.cards.join(" ")
    : "-";
  const reason = typeof explain.reason === "string" && explain.reason.trim()
    ? explain.reason.trim()
    : "No reason recorded.";
  const contextBits = [];
  if (entry && entry.round_number != null) contextBits.push("Round " + entry.round_number);
  if (entry && entry.phase) contextBits.push(entry.phase);
  if (entry && entry.action_type) contextBits.push(entry.action_type);
  const navButtons = entries.length > 1
    ? [
        '<button type="button" class="guandan-bot-explain-nav" data-dir="-1" ' + (safeIndex <= 0 ? "disabled" : "") + ">&lt;</button>",
        '<span class="hint">Action ' + (safeIndex + 1) + " / " + entries.length + "</span>",
        '<button type="button" class="guandan-bot-explain-nav" data-dir="1" ' + (safeIndex >= entries.length - 1 ? "disabled" : "") + ">&gt;</button>",
      ].join("")
    : "";
  const fallbackNote = explain.by_agent === false
    ? '<div class="hint">The Agent\'s own choice could not be played; a safe legal action was used.</div>'
    : "";
  const lines = [
    '<div class="guandan-bot-hand-row guandan-bot-explain-actions">',
    navButtons,
    '<button type="button" class="guandan-bot-explain-copy" data-player="' + escapeGuandanBotExplainText(playerId) + '">Copy</button>',
    '<span class="guandan-bot-copy-status" aria-live="polite"></span>',
    "</div>",
    "<div><strong>Method:</strong> Agent</div>",
    '<div class="hint">' + escapeGuandanBotExplainText(contextBits.join(" · ")) + "</div>",
    "<div><strong>Chosen:</strong> " + escapeGuandanBotExplainText(chosenCards) + "</div>",
    '<div class="guandan-agent-reason"><strong>Reason:</strong> ' + escapeGuandanBotExplainText(reason) + "</div>",
    fallbackNote,
  ];
  guandanBotExplainContent.innerHTML = lines.join("");
  guandanBotExplainContent.querySelectorAll(".guandan-bot-explain-nav").forEach((btn) => {
    btn.addEventListener("click", () => {
      const delta = Number(btn.getAttribute("data-dir") || "0");
      if (!delta || !guandanBotExplainPlayerId) return;
      showGuandanBotExplain(guandanBotExplainPlayerId, guandanBotExplainHistoryIndex + delta);
    });
  });
  const copyBtn = guandanBotExplainContent.querySelector(".guandan-bot-explain-copy");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const text = buildGuandanAgentExplainClipboardText(playerId, entry, explain);
      const ok = await copyGuandanBotExplainToClipboard(text);
      copyBtn.textContent = ok ? "Copied" : "Copy Failed";
      const status = guandanBotExplainContent.querySelector(".guandan-bot-copy-status");
      if (status) status.textContent = ok ? "Reason copied." : "Clipboard unavailable.";
      window.setTimeout(() => {
        copyBtn.textContent = "Copy";
        if (status) status.textContent = "";
      }, 1400);
    });
  }
  setModalVisible(guandanBotExplainModal, true);
}

function showGuandanBotExplain(playerId, historyIndex = null) {
  if (!guandanBotExplainModal || !guandanBotExplainContent || !currentGuandanView) return;
  const entries = getGuandanBotExplainEntries(playerId);
  const safeIndex =
    historyIndex == null ? entries.length - 1 : Math.max(0, Math.min(historyIndex, entries.length - 1));
  const entry = entries[safeIndex] || null;
  const explain = entry && entry.explain ? entry.explain : currentGuandanView.bot_explain ? currentGuandanView.bot_explain[playerId] : null;
  if (!explain) {
    guandanBotExplainContent.textContent = "No explanation available.";
    setModalVisible(guandanBotExplainModal, true);
    return;
  }
  if (explain.method === "agent") {
    renderGuandanAgentExplain(playerId, entry, explain, entries, safeIndex);
    return;
  }
  guandanBotExplainPlayerId = playerId;
  guandanBotExplainHistoryIndex = safeIndex;
  const method = explain.method || "heuristic";
  const methodDetails = explain.method_details || null;
  const context = explain.decision || currentGuandanView;
  const chosen = explain.chosen || {};
  const chosenCards = Array.isArray(chosen.cards) ? chosen.cards.join(" ") : "-";
  const chosenScore = typeof chosen.score === "number" ? Math.round(chosen.score * 10) / 10 : "-";
  const chosenComponents = formatGuandanBotComponents(chosen.components);
  const chosenPolicy = buildGuandanBotBlacklistHtml(chosen.blacklist);
  const timingHtml = buildGuandanBotTimingHtml(explain.timing || null);
  const searchHtml = buildGuandanBotSearchHtml(explain);
  const scoreLabel = explain.score_model === "heuristic" ? "Heuristic score" : "Score";
  const chosenScoreText = explain.score_model === "none" ? "only legal action" : `${scoreLabel.toLowerCase()} ${chosenScore}`;
  const targetSummary = getGuandanBotExplainTargetText(context);
  const hand = Array.isArray(explain.hand) ? explain.hand : [];
  const handItems = hand.map((card) => `<span class="guandan-bot-hand-card">${card}</span>`).join("");
  const navButtons =
    entries.length > 1
      ? `
      <button type="button" class="guandan-bot-explain-nav" data-dir="-1" ${safeIndex <= 0 ? "disabled" : ""}>&lt;</button>
      <span class="hint">Action ${safeIndex + 1} / ${entries.length}</span>
      <button type="button" class="guandan-bot-explain-nav" data-dir="1" ${safeIndex >= entries.length - 1 ? "disabled" : ""}>&gt;</button>
    `
      : "";
  const contextBits = [];
  if (entry && entry.round_number != null) {
    contextBits.push(`Round ${entry.round_number}`);
  }
  if (entry && entry.phase) {
    contextBits.push(entry.phase);
  }
  if (entry && entry.action_type) {
    contextBits.push(entry.action_type);
  }
  const actionsRow = `
    <div class="guandan-bot-hand-row guandan-bot-explain-actions">
      ${navButtons}
      <button type="button" class="guandan-bot-explain-copy" data-player="${playerId}">Copy</button>
      <button type="button" class="guandan-bot-explain-copy guandan-bot-explain-copy-verbose" data-player="${playerId}">Copy Verbose</button>
      ${hand.length ? `<button type="button" class="guandan-bot-hand-toggle">View Hand</button>` : ""}
      <span class="guandan-bot-copy-status" aria-live="polite"></span>
    </div>
  `;
  const handBlock = hand.length ? `<div class="guandan-bot-hand hidden">${handItems}</div>` : "";
  const top = Array.isArray(explain.top) ? explain.top : [];
  const rows = top
    .map((entry, index) => {
      const cards = Array.isArray(entry.cards) ? entry.cards.join(" ") : "-";
      const score = typeof entry.score === "number" ? Math.round(entry.score * 10) / 10 : "-";
      const comps = formatGuandanBotComponents(entry.components);
      return `
        <tr>
          <td>${index + 1}</td>
          <td>${cards}</td>
          <td>${score}</td>
          <td>${comps}${buildGuandanBotBlacklistHtml(entry.blacklist)}</td>
        </tr>
      `;
    })
    .join("");
  const detailParts = [];
  if (methodDetails && typeof methodDetails.sims_per_action === "number") {
    detailParts.push(`Rollouts/action ${methodDetails.sims_per_action}`);
  }
  if (methodDetails && typeof methodDetails.depth === "number") {
    detailParts.push(`Depth ${methodDetails.depth}`);
  }
  if (methodDetails && typeof methodDetails.candidates === "number") {
    detailParts.push(`Candidates ${methodDetails.candidates}`);
  }
  if (methodDetails && typeof methodDetails.heuristic_candidates_total === "number") {
    detailParts.push(
      `Heuristic detailed ${methodDetails.heuristic_candidates_evaluated || 0}/${methodDetails.heuristic_candidates_target || methodDetails.heuristic_candidates_total}`
    );
  }
  if (methodDetails && typeof methodDetails.minimax_candidates_total === "number") {
    detailParts.push(
      `MiniMax roots ${methodDetails.minimax_candidates_evaluated || 0}/${methodDetails.minimax_candidates_total}`
    );
  }
  if (methodDetails && typeof methodDetails.mcts_rollouts_target === "number") {
    detailParts.push(
      `MCTS rollouts ${methodDetails.mcts_rollouts_attempted || 0}/${methodDetails.mcts_rollouts_target}`
    );
  }
  const detailLine = detailParts.length ? `<div class="hint">${detailParts.join(" · ")}</div>` : "";
  const contextLine = contextBits.length ? `<div class="hint">${contextBits.join(" · ")}</div>` : "";
  const mctsLine =
    explain.score_model === "mcts"
      ? `<div class="hint">MCTS avg is the mean rollout score. Win rate is rollouts with positive score.</div>`
      : "";
  guandanBotExplainContent.innerHTML = `
    ${actionsRow}
    <div><strong>Method:</strong> ${method}</div>
    ${contextLine}
    ${detailLine}
    ${timingHtml}
    ${mctsLine}
    ${searchHtml}
    ${handBlock}
    <div><strong>Target:</strong> ${targetSummary}</div>
    <div><strong>Chosen:</strong> ${chosenCards} <span class="hint">(${chosenScoreText})</span></div>
    ${chosenPolicy}
    <div><strong>${scoreLabel} breakdown:</strong> ${chosenComponents}</div>
    <table class="guandan-bot-explain-table">
      <thead>
        <tr>
          <th>Rank</th>
          <th>Cards</th>
          <th>${scoreLabel}</th>
          <th>Components</th>
        </tr>
      </thead>
      <tbody>
        ${rows || ""}
      </tbody>
    </table>
  `;
  const copyBtn = guandanBotExplainContent.querySelector(".guandan-bot-explain-copy");
  const copyVerboseBtn = guandanBotExplainContent.querySelector(".guandan-bot-explain-copy-verbose");
  const copyStatus = guandanBotExplainContent.querySelector(".guandan-bot-copy-status");
  const navBtns = guandanBotExplainContent.querySelectorAll(".guandan-bot-explain-nav");
  navBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const delta = Number(btn.getAttribute("data-dir") || "0");
      if (!delta || !guandanBotExplainPlayerId) return;
      showGuandanBotExplain(guandanBotExplainPlayerId, guandanBotExplainHistoryIndex + delta);
    });
  });
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const text = buildGuandanBotExplainClipboardText(playerId, explain);
      const ok = await copyGuandanBotExplainToClipboard(text);
      copyBtn.textContent = ok ? "Copied" : "Copy Failed";
      if (copyStatus) {
        copyStatus.textContent = ok ? "Bot context copied." : "Clipboard unavailable.";
      }
      window.setTimeout(() => {
        copyBtn.textContent = "Copy";
        if (copyStatus) {
          copyStatus.textContent = "";
        }
      }, 1400);
    });
  }
  if (copyVerboseBtn) {
    copyVerboseBtn.addEventListener("click", async () => {
      const text = buildGuandanBotExplainVerboseClipboardText(playerId, explain);
      const ok = await copyGuandanBotExplainToClipboard(text);
      copyVerboseBtn.textContent = ok ? "Copied" : "Copy Failed";
      if (copyStatus) {
        copyStatus.textContent = ok ? "Verbose bot context copied." : "Clipboard unavailable.";
      }
      window.setTimeout(() => {
        copyVerboseBtn.textContent = "Copy Verbose";
        if (copyStatus) {
          copyStatus.textContent = "";
        }
      }, 1400);
    });
  }
  if (hand.length) {
    const toggleBtn = guandanBotExplainContent.querySelector(".guandan-bot-hand-toggle");
    const handContainer = guandanBotExplainContent.querySelector(".guandan-bot-hand");
    if (toggleBtn && handContainer) {
      toggleBtn.addEventListener("click", () => {
        const isHidden = handContainer.classList.toggle("hidden");
        toggleBtn.textContent = isHidden ? "View Hand" : "Hide Hand";
      });
    }
  }
  setModalVisible(guandanBotExplainModal, true);
}

function applyGuandanSelection(cardIds) {
  if (!Array.isArray(cardIds) || !cardIds.length || !currentGuandanView) {
    return;
  }
  guandanSelected = [...cardIds];
  updateGuandanSelected();
  renderGuandanHand(currentGuandanView);
  renderGuandanPile(currentGuandanView);
  updateGuandanButtons();
}

if (guandanPlayBtn) {
  guandanPlayBtn.addEventListener("click", () => {
    if (!guandanSelected.length) return;
    sendAction({ type: "play", card_ids: guandanSelected });
    guandanSelected = [];
    updateGuandanSelected();
    if (currentGuandanView) {
      renderGuandanHand(currentGuandanView);
      renderGuandanPile(currentGuandanView);
      updateGuandanButtons();
    }
  });
}

if (guandanPassBtn) {
  guandanPassBtn.addEventListener("click", () => {
    sendAction({ type: "pass" });
  });
}

if (guandanHintBtn) {
  guandanHintBtn.addEventListener("click", () => guandanHintWidget.open());
}

if (guandanCascadeSelect) {
  guandanCascadeSelect.addEventListener("change", () => {
    const value = guandanCascadeSelect.value;
    if (value === "normal" || value === "cascade" || value === "compact") {
      guandanHandLayout = value;
    } else {
      guandanHandLayout = "cascade";
      guandanCascadeSelect.value = guandanHandLayout;
    }
    if (currentGuandanView) {
      renderGuandanHand(currentGuandanView);
      updateGuandanButtons();
    }
  });
}

if (guandanBotModeSelect) {
  guandanBotModeSelect.addEventListener("change", () => {
    guandanAgentAttempt = "";
    updateGuandanConfigRow();
  });
}

guandanAgentSettingsBtn?.addEventListener("click", () => {
  window.obgRoomAgent?.openSettings?.();
});

window.obgOnAgentSettingsChanged = () => {
  guandanAgentAttempt = "";
  guandanAgentEnableError = "";
  if (guandanWantsAgent()) syncGuandanAgent();
  else renderGuandanAgentHint();
};

document.getElementById("guandanSetupBackBtn")?.addEventListener("click", showCreateRoomGameStep);
document.getElementById("guandanSetupCreateBtn")?.addEventListener("click", () => {
  const config = getGuandanRoomConfig();
  if (config) createRoomForGame("guandan", config);
});
guandanConfigHelpBtn?.addEventListener("click", showGuandanHelpModal);

window.addEventListener("resize", () => {
  if (guandanHandLayout === "compact") {
    scheduleGuandanCascadeLayout();
  }
});

if (guandanFindSfBtn) {
  guandanFindSfBtn.addEventListener("click", () => {
    if (!currentGuandanView) return;
    const list = Array.isArray(currentGuandanView.sf_candidates) ? currentGuandanView.sf_candidates : [];
    if (!list.length) return;
    const selectedKey = guandanSelected.length ? guandanOptionKey(guandanSelected) : "";
    guandanSfCursor = getGuandanNextSfCursor(list, selectedKey, guandanSfCursor);
    if (!guandanSfCursor) return;
    const chosen = list[guandanSfCursor.index];
    applyGuandanSelection(chosen.cards || []);
  });
}

if (guandanPileBtn) {
  guandanPileBtn.addEventListener("click", () => {
    if (!currentGuandanView || !guandanSelected.length) return;
    const newRow = [...guandanSelected];
    guandanPiles = guandanPiles
      .map((row) => row.filter((cid) => !newRow.includes(cid)))
      .filter((row) => row.length);
    guandanPiles.push(newRow);
    guandanSelected = [];
    updateGuandanSelected();
    renderGuandanHand(currentGuandanView);
    renderGuandanPile(currentGuandanView);
    updateGuandanButtons();
  });
}

if (guandanTributeBtn) {
  guandanTributeBtn.addEventListener("click", () => {
    if (guandanSelected.length !== 1) return;
    sendAction({ type: "tribute_select", card_id: guandanSelected[0] });
    guandanSelected = [];
    updateGuandanSelected();
    if (currentGuandanView) {
      renderGuandanHand(currentGuandanView);
      renderGuandanPile(currentGuandanView);
      updateGuandanButtons();
    }
  });
}

if (guandanReturnBtn) {
  guandanReturnBtn.addEventListener("click", () => {
    if (guandanSelected.length !== 1) return;
    sendAction({ type: "return_select", card_id: guandanSelected[0] });
    guandanSelected = [];
    updateGuandanSelected();
    if (currentGuandanView) {
      renderGuandanHand(currentGuandanView);
      renderGuandanPile(currentGuandanView);
      updateGuandanButtons();
    }
  });
}

if (guandanNextRoundBtn) {
  guandanNextRoundBtn.addEventListener("click", () => {
    sendAction({ type: "next_round" });
  });
}

if (guandanPlayAgainBtn) {
  guandanPlayAgainBtn.addEventListener("click", () => {
    sendAction({ type: "play_again" });
  });
}

if (guandanPanelEl) {
  guandanPanelEl.addEventListener("click", (e) => {
    if (guandanExplainMode) return;
    if (e.target.closest("button") || e.target.closest(".slot")) return;
    guandanSelected = [];
    updateGuandanSelected();
    if (currentGuandanView) {
      renderGuandanHand(currentGuandanView);
      renderGuandanPile(currentGuandanView);
      updateGuandanButtons();
    }
  });
}

if (guandanHelpBtn) {
  guandanHelpBtn.addEventListener("click", () => {
    showGuandanHelpModal();
  });
}

if (guandanHelpModalCloseBtn) {
  guandanHelpModalCloseBtn.addEventListener("click", closeGuandanHelpModal);
}

if (guandanExplainBtn) {
  guandanExplainBtn.addEventListener("click", () => {
    toggleGuandanExplainMode();
  });
}

if (guandanExplainModalCloseBtn) {
  guandanExplainModalCloseBtn.addEventListener("click", closeGuandanExplainModal);
}

if (guandanBotExplainModalCloseBtn) {
  guandanBotExplainModalCloseBtn.addEventListener("click", () => {
    if (guandanBotExplainModal) {
      setModalVisible(guandanBotExplainModal, false);
    }
  });
}

document.addEventListener("pointerdown", (e) => {
  if (guandanTributeStatus?.open && !guandanTributeStatus.contains(e.target)) {
    guandanTributeStatus.open = false;
  }
  if (!guandanExplainMode) return;

  const buttonId = findGuandanButtonAtPoint(e.clientX, e.clientY);
  if (buttonId) {
    e.preventDefault();
    e.stopPropagation();
    showGuandanButtonExplanation(buttonId);
    exitGuandanExplainMode();
    return;
  }

  const button = e.target.closest("button");
  if (button === guandanExplainBtn || button === guandanHelpBtn || button === guandanConfigHelpBtn) return;
  if (button === guandanHelpModalCloseBtn || button === guandanExplainModalCloseBtn) return;

  if (button) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

document.addEventListener("click", (e) => {
  if (!guandanExplainMode) return;
  const button = e.target.closest("button");
  if (!button) return;
  if (button === guandanExplainBtn || button === guandanHelpBtn || button === guandanConfigHelpBtn) return;
  if (button === guandanHelpModalCloseBtn || button === guandanExplainModalCloseBtn) return;
  e.preventDefault();
  e.stopPropagation();
}, true);

window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !guandanCreatingRoom || !guandanHelpModal
      || guandanHelpModal.classList.contains("hidden")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  closeGuandanHelpModal();
  guandanConfigHelpBtn?.focus();
}, true);

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (guandanTributeStatus?.open) {
    guandanTributeStatus.open = false;
    guandanTributeStatus.querySelector("summary")?.focus();
  }
  if (guandanExplainMode) exitGuandanExplainMode();
  if (guandanHelpModal && !guandanHelpModal.classList.contains("hidden")) {
    closeGuandanHelpModal();
  }
  if (guandanExplainModal && !guandanExplainModal.classList.contains("hidden")) {
    closeGuandanExplainModal();
  }
  if (guandanBotExplainModal && !guandanBotExplainModal.classList.contains("hidden")) {
    setModalVisible(guandanBotExplainModal, false);
  }
});
