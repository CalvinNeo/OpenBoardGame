const socket = io();

let playerId = null;
let roomId = null;
let currentGameType = null;
let currentRoomState = null;
let lastGameStatePayload = null;
let actionLog = [];
const ACTION_LOG_MAX = 500;
const ACTION_LOG_TRUNCATE_AT = 500;
let roomControlsGameActive = false;
let roomControlsAutoCollapsed = false;
let roomControlsDockSide = "left";
let roomControlsDockPositions = null;
let roomControlsDragState = null;
let roomControlsSuppressClick = false;
let roomControlsExplainButton = null;
let roomControlsExplainAnchor = null;
let createRoomPending = false;
let pendingReadyAfterJoin = false;
let pendingReadyRoomId = null;
let cachedGameList = null;
let gameListFetchedAt = 0;
let gameListRequest = null;
let gameFilterRevision = 0;
let favoriteGamesStoragePending = false;
let pendingGameSetupSelection = null;
let roomSessionReady = false;
let pendingRoomRequest = null;
let roomFeedbackMessage = "";
let roomFeedbackIsError = false;
let roomFeedbackTooltipTimer = null;
const ROOM_REQUEST_TIMEOUT = 15000;
// Download bodies can be several MB on a slow link. Response headers still have to
// arrive within ROOM_REQUEST_TIMEOUT; after that every body chunk re-arms this budget,
// so a slow but progressing download is not aborted.
const ROOM_DOWNLOAD_IDLE_TIMEOUT = 180000;
const GAME_LIST_CACHE_TTL = 5 * 60 * 1000;
const roomStorageCache = new Map();
const roomConnectionLog = [];
let currentRoomList = [];
let roomListRequestSequence = 0;
const roomListRequests = new Map();
let pendingAccessKeyRecovery = null;
let pendingSeatClaimRoomId = null;
let pendingSeatClaimSourceId = null;
let pendingReopenRoomId = null;
let reopenConfirmReturnFocus = null;
let pendingLeaveRoomId = null;
let leaveConfirmReturnFocus = null;
let catanStarfarersSelectedLanguage = null;
let playerName = "";
let pendingPlayerNameAction = null;
let pendingPlayerNameRoomId = null;
let pendingJoinRequest = null;
let logoutCopyRequest = null;
let pendingLogoutRequest = null;
let roomLogoutRequested = false;
let logReturnFocus = null;
const roomEntryReturnFocus = new WeakMap();
const selectedGameTagIds = new Set();
const roomControlsDockQuery = window.matchMedia("(max-width: 900px)");
const ROOM_CONTROLS_DOCK_KEY = "openboardgame:room_controls_dock";
const ROOM_CONTROLS_DOCK_POSITION_KEY = "openboardgame:room_controls_dock_position";

const nameInput = document.getElementById("nameInput");
const playerNameModal = document.getElementById("playerNameModal");
const playerNameForm = document.getElementById("playerNameForm");
const playerNameError = document.getElementById("playerNameError");
const playerNameModeBtn = document.getElementById("playerNameModeBtn");
const playerAccessKeyModeBtn = document.getElementById("playerAccessKeyModeBtn");
const accessKeyInput = document.getElementById("accessKeyInput");
const joinRoomModal = document.getElementById("joinRoomModal");
const joinRoomForm = document.getElementById("joinRoomForm");
const roomIdInput = document.getElementById("roomIdInput");
const joinRoomError = document.getElementById("joinRoomError");
const connectionInfo = document.getElementById("connectionInfo");
const settingsBtn = document.getElementById("settingsBtn");
const settingsModal = document.getElementById("settingsModal");
const settingsCloseBtn = document.getElementById("settingsCloseBtn");
const disableDoubleTapZoomToggle = document.getElementById("disableDoubleTapZoomToggle");
const disableInputZoomToggle = document.getElementById("disableInputZoomToggle");
const turnSoundToggle = document.getElementById("turnSoundToggle");
const favoriteGamesExportBtn = document.getElementById("favoriteGamesExportBtn");
const favoriteGamesImportBtn = document.getElementById("favoriteGamesImportBtn");
const favoriteGamesPasteForm = document.getElementById("favoriteGamesPasteForm");
const favoriteGamesPasteInput = document.getElementById("favoriteGamesPasteInput");
const favoriteGamesPasteCancelBtn = document.getElementById("favoriteGamesPasteCancelBtn");
const favoriteGamesStatus = document.getElementById("favoriteGamesStatus");
const gameSettingsSummary = document.getElementById("gameSettingsSummary");
const gameSettingsClearBtn = document.getElementById("gameSettingsClearBtn");
const roomActionStatus = document.getElementById("roomActionStatus");
const roomFeedbackTooltip = document.getElementById("roomFeedbackTooltip");
const createRoomStatus = document.getElementById("createRoomStatus");
const gameListRetryBtn = document.getElementById("gameListRetryBtn");
const roomListEl = document.getElementById("roomList");
const autoReadyToggle = document.getElementById("autoReadyToggle");
const refreshRoomsBtn = document.getElementById("refreshRoomsBtn");
const cleanupEmptyRoomsBtn = document.getElementById("cleanupEmptyRoomsBtn");
const loadBtn = document.getElementById("loadBtn");
const roomIdLabel = document.getElementById("roomIdLabel");
const roomStatus = document.getElementById("roomStatus");
const gameTypeLabel = document.getElementById("gameTypeLabel");
const playersList = document.getElementById("playersList");
const gameSelect = document.getElementById("gameSelect");
const createBtn = document.getElementById("createBtn");
const createGameRow = document.getElementById("createGameRow");
const leaveBtn = document.getElementById("leaveBtn");
const reopenBtn = document.getElementById("reopenBtn");
const removeBotBtn = document.getElementById("removeBotBtn");
const logoutBtn = document.getElementById("logoutBtn");
const logoutModal = document.getElementById("logoutModal");
const logoutConfirmBtn = document.getElementById("logoutConfirmBtn");
const logoutCopyBtn = document.getElementById("logoutCopyBtn");
const logoutError = document.getElementById("logoutError");
const autoSaveRow = document.getElementById("autoSaveRow");
const autoSaveToggle = document.getElementById("autoSaveToggle");
const logEl = document.getElementById("log");
const logPanel = document.getElementById("logPanel");
const logCloseBtn = document.getElementById("logCloseBtn");
const logOpenBtn = document.getElementById("logOpenBtn");
const skipValidationToggle = document.getElementById("skipValidationToggle");
const copyStateBtn = document.getElementById("copyStateBtn");
const copyActLogBtn = document.getElementById("copyActLogBtn");
const loadModal = document.getElementById("loadModal");
const loadModalCloseBtn = document.getElementById("loadModalCloseBtn");
const loadList = document.getElementById("loadList");
const loadEmpty = document.getElementById("loadEmpty");
const loadAutoSaveToggle = document.getElementById("loadAutoSaveToggle");
const createRoomModal = document.getElementById("createRoomModal");
const createRoomModalTitle = document.getElementById("createRoomModalTitle");
const createRoomModalCloseBtn = document.getElementById("createRoomModalCloseBtn");
const reopenConfirmModal = document.getElementById("reopenConfirmModal");
const reopenConfirmCancelBtn = document.getElementById("reopenConfirmCancelBtn");
const reopenConfirmBtn = document.getElementById("reopenConfirmBtn");
const leaveConfirmModal = document.getElementById("leaveConfirmModal");
const leaveConfirmCancelBtn = document.getElementById("leaveConfirmCancelBtn");
const leaveConfirmBtn = document.getElementById("leaveConfirmBtn");
const createRoomGameStep = document.getElementById("createRoomGameStep");
const gameSearchInput = document.getElementById("gameSearchInput");
const playerCountFilter = document.getElementById("playerCountFilter");
const gameFilterDetails = document.getElementById("gameFilterDetails");
const gameFilterCount = document.getElementById("gameFilterCount");
const favoriteGamesFilter = document.getElementById("favoriteGamesFilter");
const gameSortSelect = document.getElementById("gameSortSelect");
const gameSortReverse = document.getElementById("gameSortReverse");
const gameTypeFilterSummary = document.getElementById("gameTypeFilterSummary");
const gameTypeFilters = document.getElementById("gameTypeFilters");
const gameListCount = document.getElementById("gameListCount");
const gameListEl = document.getElementById("gameList");
const gameListEmpty = document.getElementById("gameListEmpty");
const forestShuffleLanguageStep = document.getElementById("forestShuffleLanguageStep");
const forestShuffleLanguageBackBtn = document.getElementById("forestShuffleLanguageBackBtn");
const forestShuffleEnglishBtn = document.getElementById("forestShuffleEnglishBtn");
const forestShuffleChineseBtn = document.getElementById("forestShuffleChineseBtn");
const forestShuffleRoomLanguageRow = document.getElementById("forestShuffleRoomLanguageRow");
const forestShuffleRoomLanguage = document.getElementById("forestShuffleRoomLanguage");
const catanStarfarersSetupStep = document.getElementById("catanStarfarersSetupStep");
const catanStarfarersSetupBackBtn = document.getElementById("catanStarfarersSetupBackBtn");
const catanStarfarersLanguageButtons = document.querySelectorAll("[data-catan-starfarers-language]");
const catanStarfarersSetupButtons = document.querySelectorAll("[data-catan-starfarers-setup]");
const catanStarfarersRoomSetupRow = document.getElementById("catanStarfarersRoomSetupRow");
const catanStarfarersRoomSetup = document.getElementById("catanStarfarersRoomSetup");
const catanStarfarersRoomLanguage = document.getElementById("catanStarfarersRoomLanguage");
const seatClaimModal = document.getElementById("seatClaimModal");
const seatClaimCloseBtn = document.getElementById("seatClaimCloseBtn");
const seatClaimNameHint = document.getElementById("seatClaimNameHint");
const seatClaimRoomLabel = document.getElementById("seatClaimRoomLabel");
const seatClaimList = document.getElementById("seatClaimList");
const seatClaimEmpty = document.getElementById("seatClaimEmpty");
const roomControlsPanel = document.getElementById("roomControlsPanel");
const roomControlsToggleBtn = document.getElementById("roomControlsToggleBtn");
const roomControlsCollapseBtn = document.getElementById("roomControlsCollapseBtn");
const roomControlsBackdrop = document.getElementById("roomControlsBackdrop");
const roomControlsDragHandle = document.getElementById("roomControlsDragHandle");
const roomControlsMain = document.querySelector(".layout > .main");
const mobileExplainSlot = document.getElementById("mobileExplainSlot");
const gameReconnectBtn = document.getElementById("gameReconnectBtn");
const roomControlsLayer = document.createElement("div");
roomControlsLayer.className = "room-controls-layer";
const roomControlsLayerNodes = [
  roomControlsPanel, settingsModal, logPanel, playerNameModal, joinRoomModal,
  createRoomModal, loadModal, seatClaimModal, reopenConfirmModal, leaveConfirmModal, logoutModal,
].filter(Boolean).map((element) => {
  const anchor = document.createComment("Room controls layout anchor");
  element.before(anchor);
  return { element, anchor };
});
let roomControlsModalStack = [];

const ROOM_AUTH_KEY = "openboardgame:room_auth";
const NAME_STORAGE_KEY = "openboardgame:name";
const LAST_ROOM_ID_KEY = "openboardgame:last_room_id";
const GAME_SORT_KEY = "openboardgame:game_sort";
const GAME_SORT_REVERSE_KEY = "openboardgame:game_sort_reverse";
const GAME_FILTERS_KEY = "openboardgame:game_filters";
const RECENT_GAMES_KEY = "openboardgame:recent_games";
const FAVORITE_GAMES_KEY = "openboardgame:favorite_games";
const FAVORITE_GAMES_BACKUP_TYPE = "openboardgame:favorites";
const FAVORITE_GAMES_MAX_BYTES = 1048576;
const SETTINGS_BACKUP_TYPE = "openboardgame:settings";
const GAME_SETTINGS_KEY = "openboardgame:game_settings";
const GAME_SETTINGS_MAX_GAMES = 400;
const GAME_SETTINGS_MAX_CONFIG_BYTES = 16384;
const GAME_SETTINGS_VOLATILE_KEY = /^(seed|random_seed|rng_seed)$/i;
const GAME_SETTINGS_SECRET_KEY = /(api[_-]?key|token|secret|password|passwd|credential)/i;
const DISABLE_DOUBLE_TAP_ZOOM_KEY = "openboardgame:disable_double_tap_zoom";
const DISABLE_INPUT_ZOOM_KEY = "openboardgame:disable_input_zoom";
const TURN_SOUND_KEY = "openboardgame:turn_sound";
const AUTO_READY_KEY = "openboardgame:auto_ready";
const RECENT_GAMES_LIMIT = 50;
const PLAYER_ACCESS_KEY_MAX_LENGTH = 1048576;
const GAME_SORT_KEYS = new Set(["recent", "updated", "dev_order", "alpha", "weight"]);

// Private browsing or a storage quota must not interrupt a live room session.
function readRoomStorage(key) {
  try {
    const value = localStorage.getItem(key);
    if (value !== null) roomStorageCache.set(key, value);
    return value ?? roomStorageCache.get(key) ?? null;
  } catch {
    return roomStorageCache.get(key) ?? null;
  }
}

function writeRoomStorage(key, value) {
  roomStorageCache.set(key, value);
  try { localStorage.setItem(key, value); } catch {}
}

function removeRoomStorage(key) {
  roomStorageCache.delete(key);
  try { localStorage.removeItem(key); } catch {}
}

function applyDoubleTapZoomPreference(disabled) {
  document.documentElement.classList.toggle("disable-double-tap-zoom", disabled);
  disableDoubleTapZoomToggle.checked = disabled;
}

autoReadyToggle.checked = readRoomStorage(AUTO_READY_KEY) !== "false";
autoReadyToggle.addEventListener("change", () => {
  writeRoomStorage(AUTO_READY_KEY, autoReadyToggle.checked.toString());
});

applyDoubleTapZoomPreference(readRoomStorage(DISABLE_DOUBLE_TAP_ZOOM_KEY) !== "false");

disableDoubleTapZoomToggle.addEventListener("change", () => {
  const disabled = disableDoubleTapZoomToggle.checked;
  applyDoubleTapZoomPreference(disabled);
  writeRoomStorage(DISABLE_DOUBLE_TAP_ZOOM_KEY, String(disabled));
});

// iOS Safari zooms in on text fields whose computed font size is below 16px.
// Only the touched or focused field is enlarged, so idle game layouts stay compact.
const INPUT_ZOOM_MIN_FONT_SIZE = 16;
const INPUT_ZOOM_SKIP_TYPES = new Set([
  "button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit",
]);
const inputZoomGuardedFields = new Set();
let roomInputZoomDisabled = true;

function isInputZoomField(element) {
  if (!(element instanceof HTMLElement)) return false;
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  return element instanceof HTMLInputElement && !INPUT_ZOOM_SKIP_TYPES.has(element.type);
}

function releaseInputZoomField(element) {
  if (!inputZoomGuardedFields.delete(element)) return;
  element.classList.remove("input-zoom-guard");
}

function releaseIdleInputZoomFields(except) {
  for (const element of [...inputZoomGuardedFields]) {
    if (element !== except && document.activeElement !== element) releaseInputZoomField(element);
  }
}

function guardInputZoom(event) {
  if (!roomInputZoomDisabled) return;
  const element = event.target;
  releaseIdleInputZoomFields(element);
  if (!isInputZoomField(element) || inputZoomGuardedFields.has(element)) return;
  if (parseFloat(getComputedStyle(element).fontSize) >= INPUT_ZOOM_MIN_FONT_SIZE) return;
  inputZoomGuardedFields.add(element);
  element.classList.add("input-zoom-guard");
}

function applyInputZoomPreference(disabled) {
  roomInputZoomDisabled = disabled;
  document.documentElement.classList.toggle("disable-input-zoom", disabled);
  disableInputZoomToggle.checked = disabled;
  if (!disabled) releaseIdleInputZoomFields(null);
}

document.addEventListener("pointerdown", guardInputZoom, { capture: true, passive: true });
document.addEventListener("touchstart", guardInputZoom, { capture: true, passive: true });
document.addEventListener("focusin", guardInputZoom, { capture: true });
document.addEventListener("focusout", (event) => releaseInputZoomField(event.target), { capture: true });

applyInputZoomPreference(readRoomStorage(DISABLE_INPUT_ZOOM_KEY) !== "false");

disableInputZoomToggle.addEventListener("change", () => {
  const disabled = disableInputZoomToggle.checked;
  applyInputZoomPreference(disabled);
  writeRoomStorage(DISABLE_INPUT_ZOOM_KEY, String(disabled));
});

let roomTurnSoundEnabled = readRoomStorage(TURN_SOUND_KEY) === "true";
let roomTurnSoundContext = null;
let roomTurnSoundState = null;
let roomTurnSoundRequest = 0;
turnSoundToggle.checked = roomTurnSoundEnabled;

function resetRoomTurnSound() {
  roomTurnSoundState = null;
  roomTurnSoundRequest += 1;
}

// Create/resume audio during a user gesture, including after a saved preference is restored.
function unlockRoomTurnSound() {
  if (!roomTurnSoundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!roomTurnSoundContext || roomTurnSoundContext.state === "closed") {
      roomTurnSoundContext = new AudioContextClass();
    }
    if (roomTurnSoundContext.state !== "running") {
      roomTurnSoundContext.resume().catch(() => {});
    }
  } catch {
    // Audio support or autoplay restrictions must never interrupt play.
  }
}

turnSoundToggle.addEventListener("change", () => {
  roomTurnSoundEnabled = turnSoundToggle.checked;
  writeRoomStorage(TURN_SOUND_KEY, String(roomTurnSoundEnabled));
  roomTurnSoundRequest += 1;
  if (roomTurnSoundEnabled) unlockRoomTurnSound();
});
document.addEventListener("pointerdown", unlockRoomTurnSound, { capture: true, passive: true });
document.addEventListener("keydown", unlockRoomTurnSound, { capture: true });

async function playRoomTurnSound(request) {
  const context = roomTurnSoundContext;
  if (!context || !roomTurnSoundEnabled) return;
  try {
    if (context.state !== "running") await context.resume();
    // A delayed resume must not play an old turn after leaving, muting, or acting.
    if (context.state !== "running" || request !== roomTurnSoundRequest
        || !roomTurnSoundEnabled || !roomTurnSoundState?.canAct || !roomSessionReady || !socket.connected) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.012);
    gain.gain.linearRampToValueAtTime(0, now + 0.16);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(now);
    oscillator.stop(now + 0.17);
  } catch {
    // A missing device or a browser audio suspension is non-fatal.
  }
}

function getRoomTurnSoundActor(view) {
  // Acquire temporarily hands control to shareholders during a merger.
  const actor = view.pending?.current_player ?? view.pending_action?.player_id
    ?? view.current_turn ?? view.current_player ?? view.active_player_id;
  return actor && typeof actor === "object" ? (actor.player_id ?? actor.playerId ?? actor.id) : actor;
}

function canActForRoomTurnSound(view, gameType, viewer) {
  const actions = view.legal_actions ?? view.actions ?? view.options;
  if (Array.isArray(actions)) {
    // Optional communication and undo controls can remain available while waiting.
    return actions.some((action) => {
      const type = typeof action === "string" ? action : action?.action?.type ?? action?.type;
      return type && !["communicate", "unready", "undo_plan", "play_again"].includes(type);
    });
  }
  if (gameType === "aidixit") {
    const storyteller = view.storyteller_id === viewer;
    return (view.phase === "story" && storyteller && !view.submitted)
      || (view.phase === "submit" && !storyteller && !view.submitted)
      || (view.phase === "vote" && !storyteller && !view.voted);
  }
  if (gameType === "cyber_pictures") {
    return (view.phase === "crafting" && !view.submitted)
      || (view.phase === "guessing" && !view.guessed);
  }
  return getRoomTurnSoundActor(view) === viewer;
}

function updateRoomTurnSound(data) {
  if (!data || !roomSessionReady || !socket.connected || !roomId || data.room_id !== roomId
      || data.game_type !== currentGameType) return;
  const view = data.view;
  const viewer = view && (Object.hasOwn(view, "you") ? view.you : playerId);
  if (!viewer || viewer !== playerId || (data.room_status && data.room_status !== "in_game") || view.game_over) {
    resetRoomTurnSound();
    return;
  }
  const scope = `${roomId}:${currentGameType}:${viewer}`;
  const canAct = canActForRoomTurnSound(view, currentGameType, viewer);
  const ownsTurn = getRoomTurnSoundActor(view) === viewer;
  const previous = roomTurnSoundState;
  const newTurn = canAct && (previous?.scope !== scope || !previous.canAct || (ownsTurn && !previous.ownsTurn));
  roomTurnSoundState = { scope, canAct, ownsTurn };
  if (!canAct) roomTurnSoundRequest += 1;
  if (newTurn && roomTurnSoundEnabled) void playRoomTurnSound(++roomTurnSoundRequest);
}

const ROOM_CONTROLS_DOCK_SIDES = new Set(["left", "right", "top", "bottom"]);
const ROOM_CONTROLS_DOCK_POSITION_DEFAULTS = {
  left: 0.5,
  right: 0.5,
  top: 0.5,
  bottom: 0.5,
};

function normalizeRoomControlsDockSide(side) {
  return ROOM_CONTROLS_DOCK_SIDES.has(side) ? side : "left";
}

function readRoomControlsDockSide() {
  return normalizeRoomControlsDockSide(readRoomStorage(ROOM_CONTROLS_DOCK_KEY));
}

function normalizeRoomControlsDockPosition(position) {
  if (typeof position !== "number" || !Number.isFinite(position)) return 0.5;
  return Math.min(1, Math.max(0, position));
}

function readRoomControlsDockPositions() {
  const positions = { ...ROOM_CONTROLS_DOCK_POSITION_DEFAULTS };
  const raw = readRoomStorage(ROOM_CONTROLS_DOCK_POSITION_KEY);
  if (!raw) return positions;
  try {
    const parsed = JSON.parse(raw);
    for (const side of ROOM_CONTROLS_DOCK_SIDES) {
      if (parsed && Object.hasOwn(parsed, side)) {
        positions[side] = normalizeRoomControlsDockPosition(parsed[side]);
      }
    }
  } catch {
    // Ignore malformed position data and use centered docks.
  }
  return positions;
}

function writeRoomControlsDockPositions() {
  writeRoomStorage(ROOM_CONTROLS_DOCK_POSITION_KEY, JSON.stringify(roomControlsDockPositions));
}

function getRoomControlsDockPosition(side) {
  if (!roomControlsDockPositions) {
    roomControlsDockPositions = readRoomControlsDockPositions();
  }
  return normalizeRoomControlsDockPosition(roomControlsDockPositions[side]);
}

function applyRoomControlsDockPosition(side) {
  if (!roomControlsPanel || !isDesktopRoomControlsDock()) return;
  if (roomControlsDragState?.moved) return;
  const vertical = side === "left" || side === "right";
  const viewportSize = vertical ? document.documentElement.clientHeight : document.documentElement.clientWidth;
  const panelRect = roomControlsPanel.getBoundingClientRect();
  const panelSize = vertical ? panelRect.height : panelRect.width;
  const center = getRoomControlsDockPosition(side) * viewportSize;
  const maxStart = Math.max(0, viewportSize - panelSize);
  const start = Math.min(maxStart, Math.max(0, center - panelSize / 2));
  roomControlsPanel.style.setProperty("--room-controls-dock-edge-offset", `${start}px`);
}

function setRoomControlsDockPosition(side, position, persist = false) {
  const normalizedSide = normalizeRoomControlsDockSide(side);
  if (!roomControlsDockPositions) {
    roomControlsDockPositions = readRoomControlsDockPositions();
  }
  roomControlsDockPositions[normalizedSide] = normalizeRoomControlsDockPosition(position);
  applyRoomControlsDockPosition(normalizedSide);
  if (persist) writeRoomControlsDockPositions();
}

function isDesktopRoomControlsDock() {
  return !roomControlsDockQuery.matches;
}

function syncRoomControlsLayer(raise = false) {
  const floating = isDesktopRoomControlsDock();
  const focus = document.activeElement;
  const restoreFocus = roomControlsLayerNodes.some(({ element }) => element.contains(focus));
  if (floating) {
    roomControlsModalStack = roomControlsModalStack.filter((dialog) => dialog.isConnected && dialog.matches(":modal"));
    // A native modal makes the rest of the document inert. Keep the controls
    // inside that dialog, then promote their layer above it so they still work.
    const parent = roomControlsModalStack.at(-1) || document.body;
    if (roomControlsLayer.parentElement !== parent) parent.appendChild(roomControlsLayer);
    for (const { element } of roomControlsLayerNodes) {
      if (element.parentElement !== roomControlsLayer) roomControlsLayer.appendChild(element);
    }
    if (typeof roomControlsLayer.showPopover === "function") {
      roomControlsLayer.popover = "manual";
      if (raise && roomControlsLayer.matches(":popover-open")) roomControlsLayer.hidePopover();
      if (!roomControlsLayer.matches(":popover-open")) roomControlsLayer.showPopover();
    }
  } else {
    for (const { element, anchor } of roomControlsLayerNodes) {
      if (element.parentNode !== anchor.parentNode) anchor.after(element);
    }
    if (roomControlsLayer.matches(":popover-open")) roomControlsLayer.hidePopover();
    roomControlsLayer.remove();
  }
  if (restoreFocus && focus.isConnected && document.activeElement !== focus) focus.focus({ preventScroll: true });
}

function applyRoomControlsDockSide(side, persist = false) {
  roomControlsDockSide = normalizeRoomControlsDockSide(side);
  if (roomControlsPanel) roomControlsPanel.dataset.dockSide = roomControlsDockSide;
  document.body.classList.remove(
    "room-controls-dock-left",
    "room-controls-dock-right",
    "room-controls-dock-top",
    "room-controls-dock-bottom",
  );
  document.body.classList.add(`room-controls-dock-${roomControlsDockSide}`);
  applyRoomControlsDockPosition(roomControlsDockSide);
  if (persist) writeRoomStorage(ROOM_CONTROLS_DOCK_KEY, roomControlsDockSide);
}

function roomControlsDockSideAtPoint(clientX, clientY) {
  const distances = {
    left: Math.max(0, clientX),
    right: Math.max(0, document.documentElement.clientWidth - clientX),
    top: Math.max(0, clientY),
    bottom: Math.max(0, document.documentElement.clientHeight - clientY),
  };
  return Object.entries(distances).sort((a, b) => a[1] - b[1])[0][0];
}

function clearRoomControlsDragPreview() {
  if (!roomControlsPanel) return;
  roomControlsPanel.style.removeProperty("position");
  roomControlsPanel.style.removeProperty("left");
  roomControlsPanel.style.removeProperty("right");
  roomControlsPanel.style.removeProperty("top");
  roomControlsPanel.style.removeProperty("bottom");
  roomControlsPanel.style.removeProperty("transform");
}

function updateRoomControlsDragPreview(clientX, clientY) {
  if (!roomControlsPanel || !roomControlsDragState) return;
  const drag = roomControlsDragState;
  const rect = roomControlsPanel.getBoundingClientRect();
  const maxLeft = Math.max(0, document.documentElement.clientWidth - rect.width);
  const maxTop = Math.max(0, document.documentElement.clientHeight - rect.height);
  const left = Math.min(maxLeft, Math.max(0, clientX - drag.grabOffsetX));
  const top = Math.min(maxTop, Math.max(0, clientY - drag.grabOffsetY));
  // Preserve the grabbed point while moving, with the whole dock in view.
  roomControlsPanel.style.left = `${left}px`;
  roomControlsPanel.style.right = "auto";
  roomControlsPanel.style.top = `${top}px`;
  roomControlsPanel.style.bottom = "auto";
  roomControlsPanel.style.transform = "none";
}

function roomControlsDockPositionFromPointer(side, clientX, clientY, drag) {
  const vertical = side === "left" || side === "right";
  const viewportSize = vertical ? document.documentElement.clientHeight : document.documentElement.clientWidth;
  const rect = roomControlsPanel.getBoundingClientRect();
  const panelSize = vertical ? rect.height : rect.width;
  const grabRatio = vertical ? drag.grabOffsetY / drag.height : drag.grabOffsetX / drag.width;
  const pointer = vertical ? clientY : clientX;
  const start = Math.min(Math.max(0, viewportSize - panelSize), Math.max(0, pointer - grabRatio * panelSize));
  const center = start + panelSize / 2;
  return viewportSize ? center / viewportSize : 0.5;
}

function finishRoomControlsDrag(event, persist = true) {
  const drag = roomControlsDragState;
  if (!drag || (event && event.pointerId !== drag.pointerId)) return;
  roomControlsDragState = null;
  document.body.classList.remove("room-controls-dragging");
  roomControlsPanel?.classList.remove("is-dragging");
  if (roomControlsPanel?.hasPointerCapture?.(drag.pointerId)) {
    roomControlsPanel.releasePointerCapture(drag.pointerId);
  }
  const clientX = event?.clientX ?? drag.lastX;
  const clientY = event?.clientY ?? drag.lastY;
  const targetSide = persist && drag.moved ? roomControlsDockSideAtPoint(clientX, clientY) : drag.originSide;
  clearRoomControlsDragPreview();
  applyRoomControlsDockSide(targetSide, persist && drag.moved);
  if (persist && drag.moved) {
    const position = roomControlsDockPositionFromPointer(targetSide, clientX, clientY, drag);
    setRoomControlsDockPosition(targetSide, position, true);
  }
  if (drag.moved) {
    // Pointer movement over a button can otherwise trigger its click after the
    // dock has been moved. Suppress just that synthetic click.
    roomControlsSuppressClick = true;
    window.setTimeout(() => {
      roomControlsSuppressClick = false;
    }, 0);
    event?.preventDefault();
  }
}

function startRoomControlsDrag(event) {
  if (
    !isDesktopRoomControlsDock()
    || event.button !== 0
    || event.isPrimary === false
    || roomControlsDragState
    || !roomControlsPanel
    || !roomControlsPanel.classList.contains("collapsed")
  ) return;
  const rect = roomControlsPanel.getBoundingClientRect();
  roomControlsDragState = {
    pointerId: event.pointerId,
    originSide: roomControlsDockSide,
    startX: event.clientX,
    startY: event.clientY,
    grabOffsetX: event.clientX - rect.left,
    grabOffsetY: event.clientY - rect.top,
    width: rect.width,
    height: rect.height,
    lastX: event.clientX,
    lastY: event.clientY,
    moved: false,
  };
}

function moveRoomControlsDrag(event) {
  const drag = roomControlsDragState;
  if (!drag || event.pointerId !== drag.pointerId) return;
  const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
  if (!drag.moved && distance >= 5) {
    drag.moved = true;
    roomControlsPanel?.setPointerCapture?.(event.pointerId);
    roomControlsPanel?.classList.add("is-dragging");
    document.body.classList.add("room-controls-dragging");
  }
  if (!drag.moved) return;
  // Keep the compact dock's shape stable while it follows the pointer. The
  // side is applied only on release, so changing from a vertical to a
  // horizontal dock cannot make the grabbed point jump away from the cursor.
  drag.lastX = event.clientX;
  drag.lastY = event.clientY;
  updateRoomControlsDragPreview(event.clientX, event.clientY);
  event.preventDefault();
}

if (roomControlsPanel) {
  roomControlsDockSide = readRoomControlsDockSide();
  applyRoomControlsDockSide(roomControlsDockSide);
}

function openSettingsModal() {
  if (agentAutoSaveTimer) {
    clearTimeout(agentAutoSaveTimer);
    agentAutoSaveTimer = null;
  }
  writeAgentForm(loadAgentConfig());
  agentSettingsStatus.textContent = "";
  setModalVisible(settingsModal, true);
  settingsBtn.setAttribute("aria-expanded", "true");
  document.body.classList.add("settings-open");
  document.querySelector(".container").inert = !isDesktopRoomControlsDock();
  settingsCloseBtn.focus({ preventScroll: true });
}

function closeSettingsModal() {
  if (settingsModal.classList.contains("hidden")) return;
  flushAgentAutoSave();
  closeFavoriteGamesPasteForm();
  setModalVisible(settingsModal, false);
  settingsBtn.setAttribute("aria-expanded", "false");
  document.body.classList.remove("settings-open");
  document.querySelector(".container").inert = false;
  settingsBtn.focus({ preventScroll: true });
}

settingsBtn.addEventListener("click", openSettingsModal);
settingsCloseBtn.addEventListener("click", closeSettingsModal);
settingsModal.addEventListener("click", (event) => {
  if (event.target === settingsModal) closeSettingsModal();
});

function isFavoriteGameId(value) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,99}$/.test(value);
}

function loadFavoriteGames() {
  try {
    const stored = favoriteGamesStoragePending
      ? roomStorageCache.get(FAVORITE_GAMES_KEY) : readRoomStorage(FAVORITE_GAMES_KEY);
    const parsed = JSON.parse(stored || "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter(isFavoriteGameId) : []);
  } catch {
    return new Set();
  }
}

function saveFavoriteGames(favorites) {
  const serialized = JSON.stringify([...favorites].sort());
  writeRoomStorage(FAVORITE_GAMES_KEY, serialized);
  try {
    favoriteGamesStoragePending = localStorage.getItem(FAVORITE_GAMES_KEY) !== serialized;
  } catch {
    favoriteGamesStoragePending = true;
  }
  return !favoriteGamesStoragePending;
}

function syncFavoriteGameButton(button, favorites) {
  const isFavorite = favorites.has(button.dataset.favoriteGameId);
  button.textContent = isFavorite ? "★" : "☆";
  button.setAttribute("aria-pressed", String(isFavorite));
  button.title = `${isFavorite ? "Remove" : "Add"} ${button.dataset.gameName} ${isFavorite ? "from" : "to"} favorites`;
  button.setAttribute("aria-label", `${button.dataset.gameName} favorite`);
}

function toggleFavoriteGame(gameId, button) {
  const favorites = loadFavoriteGames();
  if (favorites.has(gameId)) {
    favorites.delete(gameId);
  } else {
    favorites.add(gameId);
  }
  const persisted = saveFavoriteGames(favorites);
  favoriteGamesStatus.textContent = persisted ? "" : "Favorites are saved for this tab only. Back up to keep them.";
  syncFavoriteGameButton(button, favorites);
  if (favoriteGamesFilter.checked) applyGameFilters();
}

// ---- Every game's setup choices are remembered in this browser ----
// Choices are captured from the room:create / room:start payloads this browser
// actually sends, so games need no per-game integration to be covered.
function isPlainSettingsObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isGameSettingsKey(key) {
  return typeof key === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(key);
}

function sanitizeGameConfigValue(value, depth = 0) {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") return value.length <= 2000 ? value : undefined;
  if (depth >= 4) return undefined;
  if (Array.isArray(value)) {
    if (value.length > 100) return undefined;
    const items = [];
    for (const item of value) {
      const clean = sanitizeGameConfigValue(item, depth + 1);
      if (clean === undefined) return undefined;
      items.push(clean);
    }
    return items;
  }
  if (isPlainSettingsObject(value)) {
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      if (!isGameSettingsKey(key)) continue;
      if (GAME_SETTINGS_VOLATILE_KEY.test(key) || GAME_SETTINGS_SECRET_KEY.test(key)) continue;
      const clean = sanitizeGameConfigValue(item, depth + 1);
      if (clean !== undefined) result[key] = clean;
    }
    return result;
  }
  return undefined;
}

// Seeds must stay fresh for every game, and credentials never belong in a
// plain-text backup.
function sanitizeGameConfig(raw) {
  if (!isPlainSettingsObject(raw)) return null;
  const config = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isGameSettingsKey(key)) continue;
    if (GAME_SETTINGS_VOLATILE_KEY.test(key) || GAME_SETTINGS_SECRET_KEY.test(key)) continue;
    const clean = sanitizeGameConfigValue(value);
    if (clean !== undefined) config[key] = clean;
  }
  if (!Object.keys(config).length) return null;
  if (JSON.stringify(config).length > GAME_SETTINGS_MAX_CONFIG_BYTES) return null;
  return config;
}

function parseGameSettingsMap(raw) {
  if (!isPlainSettingsObject(raw)) return null;
  const entries = Object.entries(raw);
  if (entries.length > GAME_SETTINGS_MAX_GAMES) return null;
  const settings = {};
  for (const [gameId, entry] of entries) {
    if (!isFavoriteGameId(gameId) || !isPlainSettingsObject(entry) || !isPlainSettingsObject(entry.config)) return null;
    const config = sanitizeGameConfig(entry.config);
    if (!config) continue;
    const normalized = { config };
    if (typeof entry.updated_at === "number" && Number.isFinite(entry.updated_at)) {
      normalized.updated_at = entry.updated_at;
    }
    settings[gameId] = normalized;
  }
  return settings;
}

function loadGameSettings() {
  try {
    return parseGameSettingsMap(JSON.parse(readRoomStorage(GAME_SETTINGS_KEY) || "{}")) || {};
  } catch {
    return {};
  }
}

function saveGameSettings(settings) {
  const kept = Object.entries(settings)
    .sort((left, right) => (right[1].updated_at || 0) - (left[1].updated_at || 0))
    .slice(0, GAME_SETTINGS_MAX_GAMES);
  const serialized = JSON.stringify(Object.fromEntries(kept));
  writeRoomStorage(GAME_SETTINGS_KEY, serialized);
  try {
    return localStorage.getItem(GAME_SETTINGS_KEY) === serialized;
  } catch {
    return false;
  }
}

function getSavedGameConfig(gameId) {
  if (!isFavoriteGameId(gameId)) return null;
  const entry = loadGameSettings()[gameId];
  return entry ? JSON.parse(JSON.stringify(entry.config)) : null;
}

function rememberGameSettings(gameId, config) {
  if (!isFavoriteGameId(gameId)) return false;
  const sanitized = sanitizeGameConfig(config);
  if (!sanitized) return false;
  const settings = loadGameSettings();
  settings[gameId] = { config: sanitized, updated_at: Date.now() };
  const persisted = saveGameSettings(settings);
  updateGameSettingsSummary();
  return persisted;
}

function forgetGameSettings(gameId) {
  const settings = loadGameSettings();
  if (!settings[gameId]) return;
  delete settings[gameId];
  saveGameSettings(settings);
  updateGameSettingsSummary();
}

function updateGameSettingsSummary() {
  if (!gameSettingsSummary) return;
  const count = Object.keys(loadGameSettings()).length;
  gameSettingsSummary.textContent = count
    ? `Setup choices are saved for ${count} ${count === 1 ? "game" : "games"} and reused in new rooms.`
    : "Each game's setup choices are saved here after you start it.";
  if (gameSettingsClearBtn) gameSettingsClearBtn.disabled = count === 0;
}

let gameSettingsClearTimer = null;

function disarmGameSettingsClear() {
  gameSettingsClearTimer = null;
  if (gameSettingsClearBtn) gameSettingsClearBtn.textContent = "Clear game settings";
}

if (gameSettingsClearBtn) {
  gameSettingsClearBtn.addEventListener("click", () => {
    if (gameSettingsClearTimer === null) {
      gameSettingsClearBtn.textContent = "Tap again to clear";
      gameSettingsClearTimer = window.setTimeout(disarmGameSettingsClear, 4000);
      return;
    }
    window.clearTimeout(gameSettingsClearTimer);
    disarmGameSettingsClear();
    removeRoomStorage(GAME_SETTINGS_KEY);
    updateGameSettingsSummary();
    favoriteGamesStatus.textContent = "Cleared all saved game settings.";
  });
}

function exportStoredPreferences() {
  const preferences = {
    disable_double_tap_zoom: readRoomStorage(DISABLE_DOUBLE_TAP_ZOOM_KEY) !== "false",
    disable_input_zoom: readRoomStorage(DISABLE_INPUT_ZOOM_KEY) !== "false",
    turn_sound: readRoomStorage(TURN_SOUND_KEY) === "true",
    auto_ready: readRoomStorage(AUTO_READY_KEY) !== "false",
    game_sort: loadStoredGameSort(),
    game_sort_reverse: loadStoredGameSortReverse(),
  };
  try {
    const filters = JSON.parse(readRoomStorage(GAME_FILTERS_KEY) || "null");
    if (isPlainSettingsObject(filters)) preferences.game_filters = filters;
  } catch {
    // Malformed stored filters are simply left out of the backup.
  }
  return preferences;
}

function normalizeImportedPreferences(raw) {
  if (raw === undefined || raw === null) return null;
  const invalid = () => new Error("Unsupported settings backup. Create one using Copy backup.");
  if (!isPlainSettingsObject(raw)) throw invalid();
  const preferences = {};
  for (const key of ["disable_double_tap_zoom", "disable_input_zoom", "turn_sound", "auto_ready", "game_sort_reverse"]) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== "boolean") throw invalid();
    preferences[key] = raw[key];
  }
  if (raw.game_sort !== undefined) {
    if (!GAME_SORT_KEYS.has(raw.game_sort)) throw invalid();
    preferences.game_sort = raw.game_sort;
  }
  if (raw.game_filters !== undefined) {
    const filters = raw.game_filters;
    if (!isPlainSettingsObject(filters)) throw invalid();
    if (filters.players !== undefined && typeof filters.players !== "string") throw invalid();
    if (filters.favorites_only !== undefined && typeof filters.favorites_only !== "boolean") throw invalid();
    if (filters.tag_ids !== undefined && (!Array.isArray(filters.tag_ids)
      || !filters.tag_ids.every((tagId) => typeof tagId === "string" && tagId.length <= 100))) throw invalid();
    preferences.game_filters = filters;
  }
  return preferences;
}

function applyImportedPreferences(preferences) {
  if (!preferences) return false;
  let applied = false;
  if (preferences.disable_double_tap_zoom !== undefined) {
    writeRoomStorage(DISABLE_DOUBLE_TAP_ZOOM_KEY, String(preferences.disable_double_tap_zoom));
    applyDoubleTapZoomPreference(preferences.disable_double_tap_zoom);
    applied = true;
  }
  if (preferences.disable_input_zoom !== undefined) {
    writeRoomStorage(DISABLE_INPUT_ZOOM_KEY, String(preferences.disable_input_zoom));
    applyInputZoomPreference(preferences.disable_input_zoom);
    applied = true;
  }
  if (preferences.turn_sound !== undefined) {
    writeRoomStorage(TURN_SOUND_KEY, String(preferences.turn_sound));
    roomTurnSoundEnabled = preferences.turn_sound;
    turnSoundToggle.checked = roomTurnSoundEnabled;
    roomTurnSoundRequest += 1;
    applied = true;
  }
  if (preferences.auto_ready !== undefined) {
    writeRoomStorage(AUTO_READY_KEY, String(preferences.auto_ready));
    autoReadyToggle.checked = preferences.auto_ready;
    applied = true;
  }
  if (preferences.game_sort !== undefined || preferences.game_sort_reverse !== undefined) {
    const sortKey = preferences.game_sort ?? loadStoredGameSort();
    const reverse = preferences.game_sort_reverse ?? loadStoredGameSortReverse();
    writeRoomStorage(GAME_SORT_KEY, sortKey);
    writeRoomStorage(GAME_SORT_REVERSE_KEY, String(reverse));
    if (gameSortSelect) gameSortSelect.value = sortKey;
    if (gameSortReverse) gameSortReverse.checked = reverse;
    applied = true;
  }
  if (preferences.game_filters !== undefined) {
    writeRoomStorage(GAME_FILTERS_KEY, JSON.stringify(preferences.game_filters));
    restoreStoredGameFilters();
    applied = true;
  }
  if (applied && !createRoomModal.classList.contains("hidden")) void applyGameFilters();
  return applied;
}

function buildSettingsBackup() {
  const backup = {
    type: SETTINGS_BACKUP_TYPE,
    version: 1,
    game_ids: [...loadFavoriteGames()].sort(),
    preferences: exportStoredPreferences(),
    game_settings: loadGameSettings(),
  };
  const agentConfig = loadAgentConfig();
  if (hasAgentConfig(agentConfig)) backup.agent = agentConfig;
  return backup;
}

favoriteGamesExportBtn.addEventListener("click", async () => {
  const backup = buildSettingsBackup();
  favoriteGamesExportBtn.disabled = true;
  try {
    if (!await copyTextToClipboard(JSON.stringify(backup, null, 2))) throw new Error("Clipboard unavailable");
    const gameSettingsCount = Object.keys(backup.game_settings).length;
    const parts = [
      `${backup.game_ids.length} favorite games`,
      `${gameSettingsCount} game settings`,
      "your preferences",
    ];
    if (backup.agent) parts.push("Agent settings (plain-text API key)");
    favoriteGamesStatus.textContent = `Copied ${parts.join(", ")} to clipboard.`;
  } catch {
    favoriteGamesStatus.textContent = "Backup failed: allow clipboard access and try again.";
  } finally {
    favoriteGamesExportBtn.disabled = false;
  }
});

function closeFavoriteGamesPasteForm() {
  favoriteGamesPasteForm.classList.add("hidden");
  favoriteGamesPasteInput.value = "";
}

// Accepts the current settings backup and the older favorites-only format.
function importSettingsBackup(text) {
  if (!text.trim()) throw new Error("Clipboard is empty. Copy a settings backup first.");
  if (new Blob([text]).size > FAVORITE_GAMES_MAX_BYTES) throw new Error("Backup must be 1 MB or smaller.");
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error("Clipboard does not contain a valid settings JSON backup.");
  }
  const knownType = backup && (backup.type === SETTINGS_BACKUP_TYPE || backup.type === FAVORITE_GAMES_BACKUP_TYPE);
  if (!knownType || backup.version !== 1
    || !Array.isArray(backup.game_ids) || backup.game_ids.length > 10000
    || !backup.game_ids.every(isFavoriteGameId)) {
    throw new Error("Unsupported settings backup. Create one using Copy backup.");
  }
  if (backup.agent !== undefined && backup.agent !== null && !isPlainSettingsObject(backup.agent)) {
    throw new Error("Unsupported settings backup. Create one using Copy backup.");
  }
  const importedPreferences = normalizeImportedPreferences(backup.preferences);
  let importedGameSettings = null;
  if (backup.game_settings !== undefined && backup.game_settings !== null) {
    importedGameSettings = parseGameSettingsMap(backup.game_settings);
    if (!importedGameSettings) throw new Error("Unsupported settings backup. Create one using Copy backup.");
  }
  const favorites = loadFavoriteGames();
  const previousCount = favorites.size;
  backup.game_ids.forEach((gameId) => favorites.add(gameId));
  const persisted = saveFavoriteGames(favorites);
  const notes = [];
  if (importedGameSettings) {
    saveGameSettings({ ...loadGameSettings(), ...importedGameSettings });
    updateGameSettingsSummary();
    notes.push(`Restored ${Object.keys(importedGameSettings).length} game settings.`);
  }
  if (applyImportedPreferences(importedPreferences)) notes.push("Preferences updated.");
  const importedAgent = normalizeAgentConfig(backup.agent);
  if (hasAgentConfig(importedAgent)) {
    saveAgentConfig(importedAgent);
    writeAgentForm(importedAgent);
    notes.push("Agent settings replaced.");
    applyAgentSettingsChange();
  }
  favoriteGamesStatus.textContent = `Imported ${favorites.size - previousCount} new favorites. ${favorites.size} total.`
    + (notes.length ? ` ${notes.join(" ")}` : "")
    + (persisted ? "" : " Saved for this tab only; browser storage is unavailable.");
  closeFavoriteGamesPasteForm();
  if (!createRoomModal.classList.contains("hidden")) void applyGameFilters();
}

favoriteGamesImportBtn.addEventListener("click", async () => {
  favoriteGamesImportBtn.disabled = true;
  try {
    let text;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      if (settingsModal.classList.contains("hidden")) return;
      favoriteGamesPasteForm.classList.remove("hidden");
      favoriteGamesStatus.textContent = "Paste your backup in the box above to import.";
      favoriteGamesPasteInput.focus();
      return;
    }
    if (settingsModal.classList.contains("hidden")) return;
    importSettingsBackup(text);
  } catch (error) {
    favoriteGamesStatus.textContent = `Import failed: ${error.message}`;
  } finally {
    favoriteGamesImportBtn.disabled = false;
  }
});

favoriteGamesPasteForm.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    importSettingsBackup(favoriteGamesPasteInput.value);
    favoriteGamesImportBtn.focus({ preventScroll: true });
  } catch (error) {
    favoriteGamesStatus.textContent = `Import failed: ${error.message}`;
  }
});

favoriteGamesPasteCancelBtn.addEventListener("click", () => {
  closeFavoriteGamesPasteForm();
  favoriteGamesStatus.textContent = "";
  favoriteGamesImportBtn.focus({ preventScroll: true });
});

updateGameSettingsSummary();

window.addEventListener("storage", (event) => {
  if (event.key === AGENT_CONFIG_KEY || event.key === null) {
    roomStorageCache.delete(AGENT_CONFIG_KEY);
    updateRoomAgentRow(currentRoomState);
  }
  if (event.key === GAME_SETTINGS_KEY || event.key === null) {
    roomStorageCache.delete(GAME_SETTINGS_KEY);
    updateGameSettingsSummary();
  }
  if (event.key !== FAVORITE_GAMES_KEY && event.key !== null) return;
  favoriteGamesStoragePending = false;
  roomStorageCache.delete(FAVORITE_GAMES_KEY);
  if (!createRoomModal.classList.contains("hidden")) applyGameFilters();
});

// Agent framework: per-browser settings, the in-room switch and the
// paused-agent mask. Games opt in through SERVER_HOOKS.agent_roles; rooms
// without agent roles never show it.
const AGENT_CONFIG_KEY = "openboardgame:agent_config";
const AGENT_RESTORE_TOKENS_KEY = "openboardgame:agent_restore_tokens";
const AGENT_EFFORT_LEVELS = ["", "minimal", "low", "medium", "high"];
const AGENT_LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];
const AGENT_LIMITS = { url: 512, api_key: 512, model: 128 };

const agentUrlInput = document.getElementById("agentUrlInput");
const agentApiKeyInput = document.getElementById("agentApiKeyInput");
const agentModelInput = document.getElementById("agentModelInput");
const agentEffortSelect = document.getElementById("agentEffortSelect");
const agentSettingsStatus = document.getElementById("agentSettingsStatus");
const roomAgentConfigBox = document.getElementById("roomAgentConfigBox");
const roomAgentToggle = document.getElementById("roomAgentToggle");
const roomAgentHint = document.getElementById("roomAgentHint");
const agentMask = document.getElementById("agentMask");
const agentMaskTitle = document.getElementById("agentMaskTitle");
const agentMaskMessage = document.getElementById("agentMaskMessage");
const agentMaskHint = document.getElementById("agentMaskHint");
const agentRetryBtn = document.getElementById("agentRetryBtn");
const agentRemoveBtn = document.getElementById("agentRemoveBtn");
const agentErrorModal = document.getElementById("agentErrorModal");
const agentErrorModalMessage = document.getElementById("agentErrorModalMessage");
const agentErrorModalCloseBtn = document.getElementById("agentErrorModalCloseBtn");

let agentUiState = null;
let agentConfigureAttempt = "";
let agentErrorReturnFocus = null;

function normalizeAgentConfig(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const effort = text(source.effort, 16).toLowerCase();
  // Older backups may still carry a model allowlist; it is ignored on purpose.
  return {
    url: text(source.url, AGENT_LIMITS.url),
    api_key: text(source.api_key, AGENT_LIMITS.api_key),
    model: text(source.model, AGENT_LIMITS.model),
    effort: AGENT_EFFORT_LEVELS.includes(effort) ? effort : "",
  };
}

function loadAgentConfig() {
  try {
    return normalizeAgentConfig(JSON.parse(readRoomStorage(AGENT_CONFIG_KEY) || "null"));
  } catch {
    return normalizeAgentConfig(null);
  }
}

function saveAgentConfig(config) {
  writeRoomStorage(AGENT_CONFIG_KEY, JSON.stringify(config));
}

function hasAgentConfig(config = loadAgentConfig()) {
  return Boolean(config.url && config.api_key && config.model);
}

function validateAgentConfig(config) {
  if (!config.url || !config.api_key || !config.model) {
    return "Endpoint URL, API key and model are all required.";
  }
  let parsed;
  try {
    parsed = new URL(config.url);
  } catch {
    return "Endpoint URL must be a full http(s) address.";
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return "Endpoint URL must be a full http(s) address.";
  }
  if (parsed.protocol === "http:" && !AGENT_LOCAL_HOSTS.includes(host)) {
    return "Endpoint URL must use https (http is allowed only for localhost).";
  }
  return "";
}

function writeAgentForm(config) {
  agentUrlInput.value = config.url;
  agentApiKeyInput.value = config.api_key;
  agentModelInput.value = config.model;
  agentEffortSelect.value = config.effort;
}

function readAgentForm() {
  return normalizeAgentConfig({
    url: agentUrlInput.value,
    api_key: agentApiKeyInput.value,
    model: agentModelInput.value,
    effort: agentEffortSelect.value,
  });
}

function loadAgentRestoreTokens() {
  try {
    const parsed = JSON.parse(readRoomStorage(AGENT_RESTORE_TOKENS_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function rememberAgentRestoreToken(targetRoomId, token) {
  if (!targetRoomId || typeof token !== "string" || !token) return;
  const tokens = loadAgentRestoreTokens();
  tokens[targetRoomId] = token;
  const kept = Object.entries(tokens).slice(-20);
  writeRoomStorage(AGENT_RESTORE_TOKENS_KEY, JSON.stringify(Object.fromEntries(kept)));
}

function agentRestoreToken(targetRoomId) {
  const token = loadAgentRestoreTokens()[targetRoomId];
  return typeof token === "string" ? token : "";
}

function agentConfigurePayload(targetRoomId, config) {
  const payload = { room_id: targetRoomId, config };
  const token = agentRestoreToken(targetRoomId);
  if (token) payload.restore_token = token;
  return payload;
}

function agentConfigSignature(config) {
  return JSON.stringify([config.url, config.api_key, config.model, config.effort]);
}

// A room can turn its Agent off and on again in the lobby, which drops the
// credentials held in memory. Bumping the generation makes the browser send
// its settings again after the Agent comes back.
let agentEnableGeneration = 0;
let agentEnabledRoomId = "";
let agentWasEnabled = false;

function trackAgentEnableGeneration(state) {
  const targetRoomId = state && state.room_id;
  if (!targetRoomId) return;
  const enabled = Boolean(state.agent && state.agent.enabled);
  if (agentEnabledRoomId !== targetRoomId) {
    agentEnabledRoomId = targetRoomId;
    agentWasEnabled = enabled;
  } else if (agentWasEnabled && !enabled) {
    agentEnableGeneration += 1;
    agentWasEnabled = false;
  } else if (enabled) {
    agentWasEnabled = true;
  }
}

function agentAttemptSignature(targetRoomId, config) {
  return `${targetRoomId}|${agentEnableGeneration}|${agentConfigSignature(config)}`;
}

// Games whose lobby already exposes an Agent control of their own (a switch
// row or a mode that turns the Agent on). The shared room row stays hidden for
// them so a room never shows two switches for the same thing.
const GAMES_WITH_OWN_AGENT_CONTROL = new Set([
  "black_stories",
  "blood_clocktower",
  "dare_words",
  "deception",
  "decrypto",
  "dnd_starter_set",
  "gloomhaven",
  "guandan",
  "just_one",
  "mysterum",
  "things_in_rings",
]);
let roomAgentEnablePending = false;
let roomAgentEnableError = "";

function updateRoomAgentRow(state) {
  if (!roomAgentConfigBox || !roomAgentToggle || !roomAgentHint) return;
  const agent = state && state.agent ? state.agent : null;
  const gameType = (state && state.game_type) || currentGameType;
  const show = Boolean(
    state
    && state.status === "lobby"
    && agent
    && agent.supported
    && !GAMES_WITH_OWN_AGENT_CONTROL.has(gameType)
  );
  roomAgentConfigBox.classList.toggle("hidden", !show);
  roomAgentConfigBox.setAttribute("aria-hidden", (!show).toString());
  if (!show) return;
  const local = hasAgentConfig();
  const enabled = Boolean(agent.enabled);
  roomAgentToggle.checked = enabled;
  roomAgentToggle.disabled = !local || roomAgentEnablePending;
  let text = "Turn on to let your Agent make the bot players' key decisions in this room.";
  if (enabled && agent.configured) {
    text = "Agent ready: your Agent makes the bot players' key decisions in this room.";
  } else if (enabled && !local) {
    text = "Agent is on in this room, but this browser has no Agent settings. The player who turned it on must finish setup.";
  } else if (enabled) {
    text = roomAgentEnableError || "Sending your Agent settings to the room...";
  } else if (!local) {
    text = "Add Agent settings under Settings > Agent before turning this on.";
  } else if (roomAgentEnableError) {
    text = roomAgentEnableError;
  }
  roomAgentHint.textContent = text;
}

function emitAgentEvent(event, payload) {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false, message: "Not connected to the server." });
      return;
    }
    socket.timeout(ROOM_REQUEST_TIMEOUT).emit(event, payload, (error, response) => {
      if (error || !response || typeof response !== "object") {
        resolve({ ok: false, message: "No response from the server." });
        return;
      }
      resolve({ ok: Boolean(response.ok), message: response.message ? String(response.message) : "" });
    });
  });
}

// Send this browser's credentials once per room and settings revision. The
// server keeps them in memory only and lets just the room's sponsor overwrite.
function maybeConfigureRoomAgent(state) {
  const agent = state && state.agent;
  if (!agent || !agent.enabled || agent.configured) return;
  if (!playerId || !socket.connected || state.room_id !== roomId) return;
  if (agent.sponsor_player_id && agent.sponsor_player_id !== playerId) return;
  if (agent.restore_locked && !agentRestoreToken(state.room_id)) return;
  const config = loadAgentConfig();
  if (!hasAgentConfig(config)) return;
  const signature = agentAttemptSignature(state.room_id, config);
  if (agentConfigureAttempt === signature) return;
  agentConfigureAttempt = signature;
  emitAgentEvent("agent:configure", agentConfigurePayload(state.room_id, config)).then((response) => {
    if (response.ok || !agentUiState || !agentUiState.blocked) return;
    agentMaskHint.textContent = response.message || "Could not send your Agent settings.";
  });
}

function agentMaskHintText(agent) {
  const blocked = agent.blocked || {};
  if (blocked.needs_config && !agent.configured) {
    if (agent.restore_locked && !agentRestoreToken(roomId)) {
      return "Only the player who restored this room can supply Agent settings.";
    }
    return hasAgentConfig()
      ? "Tap Retry to send your Agent settings and continue."
      : "Open Settings, add your Agent settings, then tap Retry.";
  }
  return "The game is paused on the Agent's move. Tap Retry to try again.";
}

function updateAgentRoomUi(state) {
  const agent = state && state.agent ? state.agent : null;
  agentUiState = agent;
  updateRoomAgentRow(state);
  trackAgentEnableGeneration(state);
  if (agent) maybeConfigureRoomAgent(state);
  const blocked = agent && agent.enabled ? agent.blocked : null;
  const masked = Boolean(blocked);
  const panel = document.querySelector(".game-panel");
  if (panel) panel.classList.toggle("agent-masked", masked);
  const body = document.querySelector(".game-panel > .panel-body");
  if (body) body.inert = masked;
  agentMask.classList.toggle("hidden", !masked);
  if (!masked) return;
  const needsConfig = Boolean(blocked.needs_config);
  agentMaskTitle.textContent = needsConfig ? "Agent needs your settings" : "Agent paused";
  agentMaskMessage.textContent = blocked.message || "The agent could not finish its move.";
  agentMaskHint.textContent = agentMaskHintText(agent);
  agentRemoveBtn.classList.toggle("hidden", !(agent.restored && needsConfig && agent.removable));
}

async function retryBlockedAgent() {
  const agent = agentUiState;
  if (!agent || !agent.blocked || !roomId) return;
  agentRetryBtn.disabled = true;
  try {
    if (!agent.configured) {
      if (agent.restore_locked && !agentRestoreToken(roomId)) {
        agentMaskHint.textContent = "Only the player who restored this room can supply Agent settings.";
        return;
      }
      const config = loadAgentConfig();
      if (!hasAgentConfig(config)) {
        agentMaskHint.textContent = "Open Settings and add your Agent settings first.";
        closeAgentErrorModal(false);
        openSettingsModal();
        return;
      }
      const configured = await emitAgentEvent("agent:configure", agentConfigurePayload(roomId, config));
      if (!configured.ok) {
        agentMaskHint.textContent = configured.message || "Could not send your Agent settings.";
        return;
      }
      agentConfigureAttempt = agentAttemptSignature(roomId, config);
    }
    const retried = await emitAgentEvent("agent:retry", { room_id: roomId });
    if (!retried.ok) agentMaskHint.textContent = retried.message || "Retry failed.";
  } finally {
    agentRetryBtn.disabled = false;
  }
}

async function removeRoomAgent() {
  if (!roomId) return;
  agentRemoveBtn.disabled = true;
  const response = await emitAgentEvent("agent:remove", { room_id: roomId });
  agentRemoveBtn.disabled = false;
  if (!response.ok) agentMaskHint.textContent = response.message || "Could not remove the Agent.";
}

async function setRoomAgentEnabled(enabled) {
  if (!roomId || !currentRoomState) return { ok: false, message: "Not in a room." };
  return emitAgentEvent("agent:enable", { room_id: roomId, enabled: Boolean(enabled) });
}

// Send this browser's Agent settings to the room and report the outcome, so a
// game can tell the player what is still missing before the game starts.
async function configureRoomAgent() {
  if (!roomId || !currentRoomState) return { ok: false, message: "Not in a room." };
  const agent = currentRoomState.agent || {};
  if (!agent.enabled) return { ok: false, message: "The Agent is not turned on for this room." };
  if (agent.configured) return { ok: true };
  if (agent.sponsor_player_id && agent.sponsor_player_id !== playerId) {
    return { ok: false, message: "This room already uses another player's Agent settings." };
  }
  if (agent.restore_locked && !agentRestoreToken(roomId)) {
    return { ok: false, message: "Only the player who restored this room can supply Agent settings." };
  }
  const config = loadAgentConfig();
  const issue = validateAgentConfig(config);
  if (issue) return { ok: false, message: issue };
  agentConfigureAttempt = agentAttemptSignature(roomId, config);
  const response = await emitAgentEvent("agent:configure", agentConfigurePayload(roomId, config));
  // A rejected attempt must stay retryable, for example after the player fixes
  // the endpoint or the room's Agent is turned on again.
  if (!response.ok) agentConfigureAttempt = "";
  return response;
}

// Games call this from their lobby settings when a player picks an Agent-based
// option, so a room created without an Agent can opt in before the game starts.
window.obgRoomAgent = {
  hasLocalConfig: () => hasAgentConfig(),
  localConfigIssue: () => validateAgentConfig(loadAgentConfig()),
  openSettings: () => openSettingsModal(),
  setEnabled: setRoomAgentEnabled,
  configure: configureRoomAgent,
};

// Lobby cards that offer an in-room judge option refresh their hint whenever
// the stored Agent settings change.
function notifyAgentSettingsChanged() {
  if (typeof window.obgOnAgentSettingsChanged === "function") window.obgOnAgentSettingsChanged();
}

function openAgentErrorModal(payload) {
  agentErrorReturnFocus = document.activeElement;
  agentErrorModalMessage.textContent = (payload && payload.message) || "The agent could not finish its move.";
  setModalVisible(agentErrorModal, true);
  agentErrorModalCloseBtn.focus({ preventScroll: true });
}

function closeAgentErrorModal(restoreFocus = true) {
  if (agentErrorModal.classList.contains("hidden")) return;
  setModalVisible(agentErrorModal, false);
  const target = restoreFocus
    ? (!agentMask.classList.contains("hidden")
      ? agentRetryBtn
      : (agentErrorReturnFocus && document.contains(agentErrorReturnFocus) ? agentErrorReturnFocus : null))
    : null;
  agentErrorReturnFocus = null;
  if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
}

// The Agent form has no Save or Clear button: edits are validated and stored
// as they are typed. An incomplete form keeps the last valid settings, and an
// empty form removes them.
let agentAutoSaveTimer = null;

function agentSettingsAreEmpty(config) {
  return !config.url && !config.api_key && !config.model && !config.effort;
}

function applyAgentSettingsChange() {
  agentConfigureAttempt = "";
  if (currentRoomState) {
    updateAgentRoomUi(currentRoomState);
  } else {
    updateRoomAgentRow(null);
  }
  notifyAgentSettingsChanged();
}

function persistAgentForm() {
  agentAutoSaveTimer = null;
  const config = readAgentForm();
  const stored = loadAgentConfig();
  if (agentSettingsAreEmpty(config)) {
    if (agentSettingsAreEmpty(stored)) {
      agentSettingsStatus.textContent = "";
      return;
    }
    removeRoomStorage(AGENT_CONFIG_KEY);
    agentSettingsStatus.textContent = "Agent settings removed from this browser.";
    applyAgentSettingsChange();
    return;
  }
  const error = validateAgentConfig(config);
  if (error) {
    agentSettingsStatus.textContent = `Not saved yet. ${error}`;
    return;
  }
  if (agentConfigSignature(config) !== agentConfigSignature(stored)) {
    saveAgentConfig(config);
    applyAgentSettingsChange();
  }
  agentSettingsStatus.textContent = "Agent settings saved in this browser.";
}

function scheduleAgentAutoSave() {
  if (agentAutoSaveTimer) clearTimeout(agentAutoSaveTimer);
  agentAutoSaveTimer = setTimeout(persistAgentForm, 350);
}

function flushAgentAutoSave() {
  if (!agentAutoSaveTimer) return;
  clearTimeout(agentAutoSaveTimer);
  persistAgentForm();
}

[agentUrlInput, agentApiKeyInput, agentModelInput, agentEffortSelect].forEach((field) => {
  field.addEventListener("input", scheduleAgentAutoSave);
  field.addEventListener("change", scheduleAgentAutoSave);
});

if (roomAgentToggle) {
  roomAgentToggle.addEventListener("change", async () => {
    const wantsAgent = roomAgentToggle.checked;
    roomAgentEnablePending = true;
    roomAgentEnableError = "";
    updateRoomAgentRow(currentRoomState);
    const response = await setRoomAgentEnabled(wantsAgent);
    roomAgentEnablePending = false;
    roomAgentEnableError = response && response.ok
      ? ""
      : (response && response.message) || "Could not update the room Agent.";
    updateRoomAgentRow(currentRoomState);
  });
}

agentRetryBtn.addEventListener("click", () => {
  void retryBlockedAgent();
});

agentRemoveBtn.addEventListener("click", () => {
  void removeRoomAgent();
});

agentErrorModalCloseBtn.addEventListener("click", () => closeAgentErrorModal());
agentErrorModal.addEventListener("click", (event) => {
  if (event.target === agentErrorModal) closeAgentErrorModal();
});

writeAgentForm(loadAgentConfig());
updateRoomAgentRow(currentRoomState);

function loadStoredName() {
  try {
    return readRoomStorage(NAME_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function saveStoredName(name) {
  const nextName = typeof name === "string" ? name.trim() : "";
  if (!nextName) {
    clearStoredName();
    return;
  }
  playerName = nextName;
  updateRoomControlsName();
  writeRoomStorage(NAME_STORAGE_KEY, nextName);
}

function clearStoredName() {
  playerName = "";
  updateRoomControlsName();
  removeRoomStorage(NAME_STORAGE_KEY);
}

function loadStoredGameSort() {
  const value = readRoomStorage(GAME_SORT_KEY);
  if (value === "difficulty_asc" || value === "difficulty_desc") return "weight";
  return GAME_SORT_KEYS.has(value) ? value : "alpha";
}

function loadStoredGameSortReverse() {
  const value = readRoomStorage(GAME_SORT_REVERSE_KEY);
  return value === null ? readRoomStorage(GAME_SORT_KEY) === "difficulty_desc" : value === "true";
}

function saveStoredGameSort(sortKey) {
  if (!GAME_SORT_KEYS.has(sortKey)) return;
  writeRoomStorage(GAME_SORT_KEY, sortKey);
  writeRoomStorage(GAME_SORT_REVERSE_KEY, String(Boolean(gameSortReverse && gameSortReverse.checked)));
}

function restoreStoredGameFilters() {
  let filters;
  try {
    filters = JSON.parse(readRoomStorage(GAME_FILTERS_KEY) || "null");
  } catch {
    return;
  }
  if (!filters || typeof filters !== "object" || Array.isArray(filters)) return;
  playerCountFilter.value = [...playerCountFilter.options].some((option) => option.value === filters.players)
    ? filters.players : "";
  favoriteGamesFilter.checked = filters.favorites_only === true;
  selectedGameTagIds.clear();
  if (Array.isArray(filters.tag_ids)) {
    filters.tag_ids.filter((tagId) => typeof tagId === "string" && tagId.length <= 100)
      .forEach((tagId) => selectedGameTagIds.add(tagId));
  }
  syncGameTypeFilterButtons();
  syncGameFilterCount();
}

function saveStoredGameFilters() {
  writeRoomStorage(GAME_FILTERS_KEY, JSON.stringify({
    players: playerCountFilter.value,
    favorites_only: favoriteGamesFilter.checked,
    tag_ids: [...selectedGameTagIds].sort(),
  }));
}

// Most recent first; a game appears at most once.
function loadRecentGames() {
  try {
    const parsed = JSON.parse(readRoomStorage(RECENT_GAMES_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string" && id) : [];
  } catch {
    return [];
  }
}

function recordRecentGame(gameId) {
  if (typeof gameId !== "string" || !gameId) return;
  const recent = loadRecentGames();
  if (recent[0] === gameId) return;
  const next = [gameId, ...recent.filter((id) => id !== gameId)].slice(0, RECENT_GAMES_LIMIT);
  writeRoomStorage(RECENT_GAMES_KEY, JSON.stringify(next));
}

function updateRoomControlsName() {
  const fullTitle = roomControlsPanel.querySelector(".room-controls-title-full");
  const shortTitle = roomControlsPanel.querySelector(".room-controls-title-short");
  fullTitle.textContent = playerName || "Room Controls";
  shortTitle.textContent = playerName || "RC";
  fullTitle.title = playerName;
  shortTitle.title = playerName;
}

function loadRoomAuthMap() {
  try {
    const raw = readRoomStorage(ROOM_AUTH_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveRoomAuthMap(map) {
  writeRoomStorage(ROOM_AUTH_KEY, JSON.stringify(map));
}

function setRoomAuth(roomId, auth) {
  if (!roomId || !auth) {
    return;
  }
  const map = loadRoomAuthMap();
  map[roomId] = auth;
  saveRoomAuthMap(map);
  if (auth.name) {
    saveStoredName(auth.name);
  }
  writeRoomStorage(LAST_ROOM_ID_KEY, roomId);
  updateGameReconnectButton();
}

function getRoomAuth(roomId) {
  const map = loadRoomAuthMap();
  return map[roomId] || null;
}

function normalizeRoomAccessAuth(rid, auth) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(rid) || ["__proto__", "constructor", "prototype"].includes(rid)
      || !auth || typeof auth !== "object" || Array.isArray(auth)
      || ![auth.player_id, auth.reconnect_token].every(value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value))
      || (auth.name !== undefined && typeof auth.name !== "string")) {
    return null;
  }
  return { player_id: auth.player_id, reconnect_token: auth.reconnect_token, ...(auth.name !== undefined ? { name: auth.name } : {}) };
}

function normalizeRoomAuthMap(value) {
  const rooms = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return rooms;
  for (const [rid, entry] of Object.entries(value)) {
    const auth = normalizeRoomAccessAuth(rid, entry);
    if (auth) rooms[rid] = auth;
  }
  return rooms;
}

function parsePlayerAccessKey(value) {
  if (typeof value !== "string" || value.length > PLAYER_ACCESS_KEY_MAX_LENGTH) return null;
  const key = value.trim();
  const legacy = /^obg1:([A-Za-z0-9_-]{1,64}):([A-Za-z0-9_-]{1,128}):([A-Za-z0-9_-]{1,128})$/.exec(key);
  if (legacy) {
    const auth = normalizeRoomAccessAuth(legacy[1], { player_id: legacy[2], reconnect_token: legacy[3] });
    return auth ? { rooms: { [legacy[1]]: auth }, last_room_id: legacy[1] } : null;
  }
  if (!/^obg2:[A-Za-z0-9_-]+$/.test(key)) return null;
  try {
    const bytes = Uint8Array.from(atob(key.slice(5).replace(/-/g, "+").replace(/_/g, "/")), character => character.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!payload || typeof payload !== "object" || !payload.rooms || typeof payload.rooms !== "object" || Array.isArray(payload.rooms)) return null;
    const rooms = {};
    for (const [rid, value] of Object.entries(payload.rooms)) {
      const auth = normalizeRoomAccessAuth(rid, value);
      if (!auth) return null;
      rooms[rid] = auth;
    }
    const roomIds = Object.keys(rooms);
    if (!roomIds.length || typeof payload.last_room_id !== "string" || !Object.hasOwn(rooms, payload.last_room_id)) return null;
    return { rooms, last_room_id: payload.last_room_id };
  } catch {
    return null;
  }
}

function buildPlayerAccessKey() {
  const rooms = {};
  for (const [rid, value] of Object.entries(loadRoomAuthMap()).sort(([left], [right]) => left.localeCompare(right))) {
    const auth = normalizeRoomAccessAuth(rid, value);
    if (auth) rooms[rid] = auth;
  }
  const roomIds = Object.keys(rooms);
  if (!roomIds.length) return null;
  const preferredRoomId = getQuickReconnectRoomId();
  const lastRoomId = Object.hasOwn(rooms, preferredRoomId) ? preferredRoomId : roomIds[roomIds.length - 1];
  const bytes = new TextEncoder().encode(JSON.stringify({ rooms, last_room_id: lastRoomId }));
  const encoded = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  const key = `obg2:${encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  return key.length <= PLAYER_ACCESS_KEY_MAX_LENGTH ? key : null;
}

function clearRoomAuth(roomId) {
  const map = loadRoomAuthMap();
  if (map[roomId]) {
    delete map[roomId];
    saveRoomAuthMap(map);
  }
}

function clearAllRoomAuth() {
  removeRoomStorage(ROOM_AUTH_KEY);
  removeRoomStorage(LAST_ROOM_ID_KEY);
  updateGameReconnectButton();
}

function getQuickReconnectRoomId() {
  if (roomId) {
    return roomId;
  }
  const authMap = loadRoomAuthMap();
  const storedRoomId = readRoomStorage(LAST_ROOM_ID_KEY);
  if (storedRoomId && authMap[storedRoomId]) {
    return storedRoomId;
  }
  const savedRoomIds = Object.keys(authMap);
  return savedRoomIds.length ? savedRoomIds[savedRoomIds.length - 1] : null;
}

function updateGameReconnectButton() {
  if (!gameReconnectBtn) {
    return;
  }
  const reconnectRoomId = getQuickReconnectRoomId();
  const auth = reconnectRoomId ? getRoomAuth(reconnectRoomId) : null;
  const canReconnect = Boolean(auth && auth.player_id && auth.reconnect_token
    && !pendingRoomRequest && !pendingLogoutRequest && !pendingAccessKeyRecovery);
  gameReconnectBtn.disabled = !canReconnect;
  gameReconnectBtn.title = canReconnect
    ? `Reconnect to room ${reconnectRoomId}`
    : "No saved reconnect information";
  gameReconnectBtn.setAttribute("aria-label", gameReconnectBtn.title);
}

function log(message) {
  const entry = document.createElement("div");
  entry.className = "log-entry";
  entry.textContent = message;
  logEl.prepend(entry);
}

function shouldRedactResource(value) {
  if (typeof value !== "string") {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  const lowered = trimmed.slice(0, 64).toLowerCase();
  if (lowered.startsWith("data:image/")) {
    return true;
  }
  if (lowered.startsWith("data:") && lowered.includes(";base64,")) {
    return true;
  }
  return false;
}

function redactResources(value) {
  const seen = new WeakMap();
  let picIndex = 0;

  function walk(node) {
    if (typeof node === "string") {
      if (shouldRedactResource(node)) {
        const placeholder = `<pic_${picIndex}>`;
        picIndex += 1;
        return placeholder;
      }
      return node;
    }
    if (!node || typeof node !== "object") {
      return node;
    }
    if (seen.has(node)) {
      return seen.get(node);
    }
    if (Array.isArray(node)) {
      const arr = [];
      seen.set(node, arr);
      node.forEach((item, index) => {
        arr[index] = walk(item);
      });
      return arr;
    }
    const obj = {};
    seen.set(node, obj);
    Object.entries(node).forEach(([key, val]) => {
      obj[key] = walk(val);
    });
    return obj;
  }

  return walk(value);
}

function buildGameStateSnapshot() {
  const meta = {
    generated_at: new Date().toISOString(),
    room_id:
      roomId ||
      (currentRoomState && currentRoomState.room_id) ||
      (lastGameStatePayload && lastGameStatePayload.room_id) ||
      null,
    player_id: playerId || null,
    game_type:
      currentGameType ||
      (currentRoomState && currentRoomState.game_type) ||
      (lastGameStatePayload && lastGameStatePayload.game_type) ||
      null,
    room_status:
      (currentRoomState && currentRoomState.status) ||
      (lastGameStatePayload && lastGameStatePayload.room_status) ||
      null,
    state_version: lastGameStatePayload ? lastGameStatePayload.state_version : null,
    skip_validation: shouldSkipValidation(),
  };

  const snapshot = {
    meta,
    connection: {
      connected: socket.connected,
      room_session_ready: roomSessionReady,
      transport: socket.io.engine?.transport?.name || null,
      events: [...roomConnectionLog],
    },
    room_state: currentRoomState,
    game_state: lastGameStatePayload,
  };

  return redactResources(snapshot);
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      // Fall back to execCommand below.
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  let success = false;
  try {
    success = document.execCommand("copy");
  } catch (error) {
    success = false;
  }
  document.body.removeChild(textarea);
  return success;
}

async function copyGameStateSnapshot() {
  const snapshot = buildGameStateSnapshot();
  const text = JSON.stringify(snapshot);
  const ok = await copyTextToClipboard(text);
  if (ok) {
    log("Game state copied to clipboard.");
  } else {
    log("Failed to copy game state.");
  }
}

function sanitizeActionLogValue(value) {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    if (value.length > ACTION_LOG_TRUNCATE_AT) {
      return `${value.slice(0, ACTION_LOG_TRUNCATE_AT)}...(truncated ${value.length} chars)`;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeActionLogValue(entry));
  }
  if (typeof value === "object") {
    const sanitized = {};
    Object.keys(value).forEach((key) => {
      sanitized[key] = sanitizeActionLogValue(value[key]);
    });
    return sanitized;
  }
  return value;
}

function recordActionLog(payload) {
  const timestamp = new Date().toISOString();
  const logPayload = {
    timestamp,
    room_id: payload ? payload.room_id : roomId,
    player_id: playerId || null,
    game_type: currentGameType || null,
    skip_validation: payload ? payload.skip_validation === true : shouldSkipValidation(),
    action: payload ? payload.action : null,
  };
  const sanitizedPayload = sanitizeActionLogValue(logPayload);
  const line = JSON.stringify(sanitizedPayload);
  actionLog.push(line);
  if (actionLog.length > ACTION_LOG_MAX) {
    actionLog.splice(0, actionLog.length - ACTION_LOG_MAX);
  }
}

async function copyActionLogSnapshot() {
  if (!actionLog.length) {
    log("No action log entries to copy.");
    return;
  }
  const text = actionLog.join("\n");
  const ok = await copyTextToClipboard(text);
  if (ok) {
    log(`Action log copied to clipboard (${actionLog.length} entries).`);
  } else {
    log("Failed to copy action log.");
  }
}

function describeBlockingPlayers(players) {
  if (!Array.isArray(players) || players.length === 0) {
    return "";
  }
  return players
    .map((player) => {
      if (typeof player === "string") {
        const trimmed = player.trim();
        return trimmed || "?";
      }
      if (!player || typeof player !== "object") {
        return "?";
      }
      const name = player.name ? String(player.name).trim() : "?";
      if (player.connected === false) {
        return `${name} (offline)`;
      }
      return name;
    })
    .filter(Boolean)
    .join(", ");
}

function findRoomListItem(roomId) {
  if (!roomListEl || !roomId) {
    return null;
  }
  return roomListEl.querySelector(`.room-item[data-room-id="${roomId}"]`);
}

function showRoomListBubble(wrapper, message) {
  if (!wrapper || !message) {
    return;
  }
  const existing = wrapper.querySelector(".room-bubble");
  if (existing) {
    existing.remove();
  }
  const bubble = document.createElement("div");
  bubble.className = "room-bubble";
  bubble.textContent = message;
  wrapper.appendChild(bubble);
  requestAnimationFrame(() => {
    bubble.classList.add("show");
  });
  window.setTimeout(() => {
    bubble.classList.remove("show");
    window.setTimeout(() => {
      bubble.remove();
    }, 200);
  }, 2200);
}

function setModalVisible(modalEl, visible) {
  if (!modalEl) {
    return;
  }
  modalEl.classList.toggle("hidden", !visible);
  modalEl.setAttribute("aria-hidden", (!visible).toString());
}

function openRoomEntryModal(modal, input, error) {
  roomEntryReturnFocus.set(modal, document.activeElement);
  error.textContent = "";
  error.classList.add("hidden");
  input.removeAttribute("aria-invalid");
  setModalVisible(modal, true);
  input.focus();
  input.select();
}

function closeRoomEntryModal(modal) {
  if (modal === logoutModal && pendingLogoutRequest) return;
  if (modal.classList.contains("hidden")) {
    return;
  }
  setModalVisible(modal, false);
  if (modal === playerNameModal) {
    pendingAccessKeyRecovery = null;
    updateRoomActionButtons();
    pendingPlayerNameAction = null;
    pendingPlayerNameRoomId = null;
    nameInput.value = "";
    accessKeyInput.value = "";
    if (pendingRoomRequest?.accessKeyEntry) {
      socket.disconnect();
      socket.connect();
    }
  }
  if (modal === logoutModal) {
    logoutCopyRequest = null;
  }
  const returnFocus = roomEntryReturnFocus.get(modal);
  if (returnFocus && returnFocus.isConnected) {
    returnFocus.focus();
  }
  roomEntryReturnFocus.delete(modal);
}

function requirePlayerName(action, message = "", targetRoomId = null) {
  if (getPlayerName() && !message) {
    action();
    return;
  }
  pendingPlayerNameAction = action;
  pendingPlayerNameRoomId = targetRoomId;
  setPlayerEntryMode(false);
  nameInput.value = getPlayerName();
  openRoomEntryModal(playerNameModal, nameInput, playerNameError);
  if (message) {
    showRoomEntryError(nameInput, playerNameError, message);
  }
}

function setPlayerEntryMode(useAccessKey) {
  playerNameModeBtn.setAttribute("aria-pressed", (!useAccessKey).toString());
  playerAccessKeyModeBtn.setAttribute("aria-pressed", useAccessKey.toString());
  document.getElementById("playerNameField").classList.toggle("hidden", useAccessKey);
  document.getElementById("playerAccessKeyField").classList.toggle("hidden", !useAccessKey);
  document.getElementById("playerAccessKeyHint").classList.toggle("hidden", !useAccessKey);
  document.getElementById("playerNameModalTitle").textContent = useAccessKey ? "Restore your rooms" : "Choose your name";
  playerNameForm.querySelector('button[type="submit"]').textContent = useAccessKey ? "Restore access" : "Continue";
  nameInput.disabled = useAccessKey;
  nameInput.required = !useAccessKey;
  accessKeyInput.disabled = !useAccessKey;
  accessKeyInput.required = useAccessKey;
  accessKeyInput.value = "";
  nameInput.removeAttribute("aria-invalid");
  accessKeyInput.removeAttribute("aria-invalid");
  playerNameError.textContent = "";
  playerNameError.classList.add("hidden");
  if (!playerNameModal.classList.contains("hidden")) {
    (useAccessKey ? accessKeyInput : nameInput).focus();
  }
}

async function reconnectWithAccessKey() {
  if (pendingAccessKeyRecovery || pendingRoomRequest) return;
  const credentials = parsePlayerAccessKey(accessKeyInput.value);
  if (!credentials) {
    showRoomEntryError(accessKeyInput, playerNameError, "Enter the complete access key copied when logging out.");
    return;
  }
  if (!socket.connected) {
    showRoomEntryError(accessKeyInput, playerNameError, "Connect to the server, then try again.");
    socket.connect();
    return;
  }
  const recovery = { targetRoomId: pendingPlayerNameRoomId };
  pendingAccessKeyRecovery = recovery;
  updateRoomActionButtons();
  const response = await requestRoomList(credentials.rooms);
  if (pendingAccessKeyRecovery !== recovery) return;
  pendingAccessKeyRecovery = null;
  updateRoomActionButtons();
  if (!response) {
    showRoomEntryError(accessKeyInput, playerNameError, "Could not check your saved rooms. Reconnect and try again.");
    return;
  }
  const rooms = { ...credentials.rooms, ...normalizeRoomAuthMap(response.room_auth) };
  if (recovery.targetRoomId && !Object.hasOwn(rooms, recovery.targetRoomId)) {
    showRoomEntryError(accessKeyInput, playerNameError, "This access key does not contain a seat in that room.");
    return;
  }
  const roomIds = recovery.targetRoomId ? [recovery.targetRoomId]
    : [...new Set([credentials.last_room_id, ...Object.keys(rooms).reverse()])];
  reconnectImportedRoom({ rooms, roomIds });
}

function reconnectImportedRoom(accessKeyEntry) {
  const rid = accessKeyEntry.roomIds.shift();
  const auth = accessKeyEntry.rooms[rid];
  if (sendRoomRequest("room:reconnect", { room_id: rid, player_id: auth.player_id, reconnect_token: auth.reconnect_token }, "Restoring access to your rooms...", false)) {
    pendingRoomRequest.accessKeyEntry = accessKeyEntry;
    pendingJoinRequest = null;
    playerNameError.textContent = "";
    playerNameError.classList.add("hidden");
    accessKeyInput.removeAttribute("aria-invalid");
    updateRoomActionButtons();
  }
}

function showRoomEntryError(input, error, message) {
  error.textContent = message;
  error.classList.remove("hidden");
  input.setAttribute("aria-invalid", "true");
  input.focus();
}

function markPendingSeatClaim(roomId, sourceRoomId) {
  pendingSeatClaimRoomId = roomId || null;
  pendingSeatClaimSourceId = sourceRoomId || null;
}

function clearPendingSeatClaim(roomId) {
  if (!pendingSeatClaimRoomId) {
    return;
  }
  if (roomId && pendingSeatClaimRoomId !== roomId) {
    return;
  }
  pendingSeatClaimRoomId = null;
  pendingSeatClaimSourceId = null;
}

function requestSeatClaim(roomId, sourceRoomId, openImmediately = true) {
  if (!roomId) {
    return;
  }
  if (openImmediately && !getPlayerName()) {
    requirePlayerName(() => requestSeatClaim(roomId, sourceRoomId, openImmediately));
    return;
  }
  markPendingSeatClaim(roomId, sourceRoomId);
  if (openImmediately) {
    if (seatClaimNameHint) {
      const name = getPlayerName();
      seatClaimNameHint.textContent = name ? `Using name: ${name}` : "Set your name to claim a seat.";
    }
    if (seatClaimRoomLabel) {
      const sourceLabel = sourceRoomId ? `Loaded from ${sourceRoomId}` : "Loaded room";
    seatClaimRoomLabel.textContent = `Room ${roomId} · ${sourceLabel}`;
    }
    if (seatClaimList) {
      seatClaimList.innerHTML = "";
    }
    if (seatClaimEmpty) {
      seatClaimEmpty.textContent = "Loading seats...";
      seatClaimEmpty.classList.remove("hidden");
    }
    setModalVisible(seatClaimModal, true);
  }
  socket.emit("room:seat_list", { room_id: roomId });
}

function openLoadModal() {
  setModalVisible(loadModal, true);
}

function closeLoadModal() {
  setModalVisible(loadModal, false);
}

function parseGameList(payload) {
  const games = Array.isArray(payload) ? payload : payload?.games;
  if (!Array.isArray(games) || !games.length || games.some((game) =>
    !game || typeof game.game_id !== "string" || typeof game.name !== "string")) {
    throw new Error("Invalid game list response");
  }
  const tagsById = new Map((Array.isArray(payload?.tags) ? payload.tags : [])
    .filter((tag) => tag && typeof tag.id === "string")
    .map((tag) => [tag.id, tag]));
  return games.map((game) => {
    const tags = (Array.isArray(game.tags) ? game.tags : [])
      .map((tag) => typeof tag === "string" ? tagsById.get(tag) : tag);
    if (tags.some((tag) => !tag || typeof tag.id !== "string")) {
      throw new Error("Invalid game tag response");
    }
    return { ...game, tags };
  });
}

async function fetchGameList(refresh = false) {
  if (cachedGameList && !refresh) {
    return cachedGameList;
  }
  if (gameListRequest) return gameListRequest;
  gameListRequest = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ROOM_REQUEST_TIMEOUT);
    try {
      const response = await fetch("/api/games?compact=true", {
        signal: controller.signal,
        cache: refresh ? "no-cache" : "default",
      });
      if (!response.ok) throw new Error(`Game list request failed (${response.status})`);
      const games = parseGameList(await response.json());
      cachedGameList = games;
      gameListFetchedAt = Date.now();
      if (gameTypeFilters) delete gameTypeFilters.dataset.ready;
      updateRoomActionButtons();
      return games;
    } finally {
      clearTimeout(timer);
      gameListRequest = null;
    }
  })();
  return gameListRequest;
}

function getGameTags(game) {
  return game && Array.isArray(game.tags)
    ? game.tags.filter((tag) => tag && typeof tag.id === "string")
    : [];
}

// "11+" asks for tables that still fit 11 or more players, not for exactly 11.
function parsePlayerCountFilter(rawValue) {
  const raw = typeof rawValue === "string" ? rawValue.trim() : "";
  if (!raw) return null;
  const isMinimum = raw.endsWith("+");
  const count = parseInt(isMinimum ? raw.slice(0, -1) : raw, 10);
  return Number.isFinite(count) && count > 0 ? { count, isMinimum } : null;
}

function getGamePlayerCounts(game) {
  if (game && Array.isArray(game.player_counts) && game.player_counts.length) {
    return game.player_counts.map(Number).filter((count) => Number.isFinite(count));
  }
  const min = Number(game && game.min_players);
  const max = Number(game && game.max_players);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return [];
  const counts = [];
  for (let count = min; count <= max && counts.length <= 100; count += 1) counts.push(count);
  return counts;
}

function matchesPlayerCountFilter(game, playerFilter) {
  if (!playerFilter) return true;
  const counts = getGamePlayerCounts(game);
  if (!counts.length) return false;
  return playerFilter.isMinimum
    ? counts.some((count) => count >= playerFilter.count)
    : counts.includes(playerFilter.count);
}

function filterGames(games, searchText, playerFilter, selectedTagIds = [], favoritesOnly = false) {
  const normalizedSearch = searchText.toLowerCase();
  const favorites = favoritesOnly ? loadFavoriteGames() : null;
  const selectedTags =
    selectedTagIds instanceof Set ? selectedTagIds : new Set(selectedTagIds || []);
  return games.filter((g) => {
    const tags = getGameTags(g);
    const tagSearchText = tags
      .map((tag) => `${tag.label || ""} ${tag.id}`)
      .join(" ")
      .toLowerCase();
    const matchesSearch =
      !searchText ||
      g.name.toLowerCase().includes(normalizedSearch) ||
      (g.name_zh || "").toLowerCase().includes(normalizedSearch) ||
      g.game_id.toLowerCase().includes(normalizedSearch) ||
      tagSearchText.includes(normalizedSearch);
    const matchesPlayers = matchesPlayerCountFilter(g, playerFilter);
    const matchesType = [...selectedTags].every((tagId) =>
      tags.some((tag) => tag.id === tagId)
    );
    const matchesFavorite = !favoritesOnly || favorites.has(g.game_id);
    return matchesSearch && matchesPlayers && matchesType && matchesFavorite;
  });
}

function collectGameTags(games) {
  const tagsById = new Map();
  games.forEach((game) => {
    getGameTags(game).forEach((tag) => {
      if (!tagsById.has(tag.id)) {
        tagsById.set(tag.id, tag);
      }
    });
  });
  return [...tagsById.values()].sort((a, b) => {
    const aOrder = Number.isFinite(Number(a.order)) ? Number(a.order) : Number.MAX_SAFE_INTEGER;
    const bOrder = Number.isFinite(Number(b.order)) ? Number(b.order) : Number.MAX_SAFE_INTEGER;
    return aOrder - bOrder || String(a.label || a.id).localeCompare(String(b.label || b.id));
  });
}

function syncGameTypeFilterButtons() {
  if (gameTypeFilterSummary) {
    gameTypeFilterSummary.textContent = selectedGameTagIds.size
      ? `${selectedGameTagIds.size} selected · Match all`
      : "Match all selected";
  }
  if (!gameTypeFilters) {
    return;
  }
  gameTypeFilters.querySelectorAll(".game-type-filter-chip").forEach((button) => {
    const isActive = selectedGameTagIds.has(button.dataset.tagId);
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", isActive.toString());
  });
}

function renderGameTypeFilters(games) {
  if (!gameTypeFilters) {
    return;
  }
  const tags = collectGameTags(games);
  const availableTagIds = new Set(tags.map((tag) => tag.id));
  let removedTag = false;
  selectedGameTagIds.forEach((tagId) => {
    if (!availableTagIds.has(tagId)) {
      selectedGameTagIds.delete(tagId);
      removedTag = true;
    }
  });
  if (removedTag) saveStoredGameFilters();
  syncGameFilterCount();
  gameTypeFilters.innerHTML = "";
  tags.forEach((tag) => {
    const count = games.filter((game) => getGameTags(game).some((item) => item.id === tag.id)).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "game-type-filter-chip";
    button.dataset.tagId = tag.id;
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", `${tag.label || tag.id}, ${count} games`);
    if (tag.description) {
      button.title = tag.description;
    }

    const label = document.createElement("span");
    label.className = "game-type-filter-label";
    const icon = document.createElement("span");
    icon.className = "game-type-filter-icon";
    icon.textContent = tag.emoji || "🏷️";
    icon.setAttribute("aria-hidden", "true");
    const labelText = document.createElement("span");
    labelText.className = "game-type-filter-text";
    labelText.textContent = tag.label || tag.id;
    label.appendChild(icon);
    label.appendChild(labelText);
    const countEl = document.createElement("span");
    countEl.className = "game-type-filter-count";
    countEl.textContent = String(count);
    countEl.setAttribute("aria-hidden", "true");
    button.appendChild(label);
    button.appendChild(countEl);
    button.addEventListener("click", () => {
      if (selectedGameTagIds.has(tag.id)) {
        selectedGameTagIds.delete(tag.id);
      } else {
        selectedGameTagIds.add(tag.id);
      }
      saveStoredGameFilters();
      syncGameTypeFilterButtons();
      applyGameFilters();
    });
    gameTypeFilters.appendChild(button);
  });
  gameTypeFilters.dataset.ready = "true";
  syncGameTypeFilterButtons();
}

const GAME_WEIGHT = {
  // BGG boardgame/179245, averageweight 1.3 over 30 votes (fetched 2026-12-23).
  russian_roulette: 1.30,
  // BGG boardgame/372559 (Spots), avgweight 1.2849 over 172 votes, fetched
  // 2026-12-23 from api.geekdo.com/api/dynamicinfo (python urllib hit an SSL
  // EOF on this host, curl worked).
  spots: 1.28,
  // BGG boardgame/330403 (Moon Adventure, Oink Games 2021), averageweight 2.2308 over 26 votes
  // (fetched 2026-12-23 from api.geekdo.com/api/dynamicinfo).
  moon_adventure: 2.23,
  // BGG boardgame/429661 (Tofu Shifu), averageweight 2.78.
  tofu_shifu: 2.78,
  // Project-original language decipherment game (designs/task274.md). It has no BGG entry, so the weight shows N/A.
  tower_tongues: null,
  avalon: 1.74,
  flower_fields: 2.00,
  heat: 2.20,
  // BGG videogame/412996 (Balatro is a video game; BGG files it under /videogame/),
  // averageweight 2.6667 over 6 votes, fetched 2026-12-16.
  balatro: 2.67,
  ace_of_spades: 2.2,
  sea_salt_paper: 1.50,
  dead_mans_draw: 1.32,
  coup: 1.41,
  faraway: 1.95,
  kingdomino: 1.24,
  harmonies: 2.01,
  // BGG boardgame/424573 (Pergola), averageweight 2.00 over 66 votes (fetched 2026-12-19).
  pergola: 2.00,
  // BGG boardgame/295947 (Cascadia), averageweight 1.8446 over 1679 votes.
  cascadia: 1.84,
  castle_combo: 1.74,
  town77: 1.77,
  cockroach_poker: 1.10,
  // No BGG entry exists for 动物园吹牛 (Bluff in Zoo, 陳柏光 2013), so the weight shows N/A.
  bluff_in_zoo: null,
  rummikub: 1.71,
  machi_koro: 1.52,
  thats_life: 1.32,
  // BGG boardgame/143986 (CV, Filip Miłuński / Granna 2013), averageweight 1.84.
  cv_life: 1.84,
  marrakech: 1.33,
  werewolf: 1.38,
  word_sync: null, // Project-original word game (designs/task183.md); no BGG entry (rechecked 2026-12-16).
  codenames: 1.25,
  codenames_duet: 1.36,
  // No BGG entry exists yet: 上山捡菌 is an unreleased Chinese original, still in
  // crowdfunding as of 2026-11-10. 1.40 follows the publisher's own 2/10
  // difficulty rating quoted in the Bilibili tutorial (designs/task193.md §2).
  mushroom_picking: 1.40,
  // No BGG entry was reachable for 菇菌奋战 (BGM Shanghai 2026-12 release). 1.50 is an
  // estimate from the recovered rules: light hand reading plus a four-placement
  // token order, about as heavy as a party poker game (designs/task258.md §9).
  mushroom_fight: 1.50,
  // No BGG entry: 大家来找茬 is a generated picture puzzle, not a published board game.
  find_diff: 1.00,
  // BGG boardgame/183284 (Factory Funner, Corné van Moorsel / Cwali).
  factory_funner: 2.40,
  for_northwood: 1.84,
  bag_of_chips: 1.11,
  pokemon_adventure: 1.17,
  chromino: 1.24,
  skull_king: 1.73,
  mythical_dice: 1.58, // BGG boardgame/191071 (Mythical Dice, IELLO / Manfred Reindl).
  exploding_kittens: 1.08,
  muffin_time: 1.03, // BGG boardgame/286735 (Muffin Time, Big Potato Games / TomSka).
  gloomhaven: 3.92,
  night_of_the_ninja: 1.84,
  the_mind: 1.07,
  moshimo_yusha: 2.00,
  dnd_starter_set: null, // BGG boardgame/439848 (Heroes of the Borderlands) has no weight votes as of 2026-12-16.
  colt_express: 1.83,
  mall_of_horror: 1.94,
  startups: 1.58,
  natsumemo: 1.33,
  orloj: 3.61,
  challengers: 1.79,
  las_vegas: 1.17,
  for_sale: 1.25,
  modern_art: 2.27,
  cheaty_mages: 1.61,
  love_letter: 1.18,
  spirit_island: 4.08,
  red_doors: null, // BGG boardgame/425634 (BLACK MAZE DEEP) has no weight votes as of 2026-12-16.
  cryptid: 2.26,
  eternal_decks: 2.83,
  take_time: 1.77,
  terra_nova: 2.87,
  boomerang_australia: 1.53,
  ponzi_scheme: 2.44,
  abraca_what: 1.64,
  age_of_war: 1.15,
  aidixit: 1.1924453280318092,
  ark_nova: 3.80,
  azul: 1.78,
  azul_sintra: 2.01,
  azul_summer_pavilion: 2.08,
  sagrada: 1.92,
  dice_throne: 1.97,
  blokus: 1.73,
  blitz_sketch: 1.0,
  bohnanza_dice: 1.17,
  emerald_skulls: 1.93,
  wriggle_roulette: 1.00,
  catan_starfarers: 2.60,
  catan: 2.28,
  castles_of_burgundy: 2.97,
  cabo: 1.4,
  carcassonne: 1.89,
  cat_in_box: 2.03,
  coyote: 1.3,
  cyber_pictures: 1.0340909090909092,
  decrypto: 1.82,
  draw_guess: 1.0698602794411178,
  // No BGG entry: 断章取义 is a Chinese original party game, so the weight shows N/A.
  duanzhang_quyi: null,
  semantic_guess: null, // Project-original word game; no BGG entry (rechecked 2026-12-16).
  dare_words: null, // Chinese original party game (designs/task184.md); no BGG entry (rechecked 2026-12-16).
  dumb_questions: 1.00,
  // BGG boardgame/18803 (Black Stories), averageweight 1.26 from the BGG page.
  black_stories: 1.26,
  nine_upper: 1.33,
  fang_niao: 1.3142857142857143,
  flip7: 1.028056112224449,
  gold_rush: 1.1839080459770115,
  gizmos: 2.05,
  gaia_project: 4.40,
  halli_galli: 1.02,
  hanabi: 1.69,
  hive: 2.31,
  hot_streak: 1.23,
  incan_gold: 1.11,
  istanbul: 2.58,
  grand_austria_hotel: 3.19,
  kobayakawa: 1.2,
  tucano: 1.09,
  perfect_mismatch: 1.0,
  compress: 1.10,
  point_salad: 1.15,
  project_l: 1.53,
  six_nimmt: 1.19,
  skull: 1.12,
  not_a_hat: 1.06,
  splendor: 1.78,
  splendor_pokemon: 1.851063829787234,
  texas_holdem: 2.430830039525692,
  the_gang: 1.58,
  the_crew: 1.97,
  trekking_history: 1.76,
  turing_machine: 2.41,
  // BGG boardgame/453526 (Got Five!), complexity 1.29-1.34 across public mirrors (checked 2026-12-23; BGG itself blocks scraping).
  got_five: 1.33,
  kronologic: 2.05,
  kumata: 1.75,
  wandering_towers: 1.59,
  yahtzee: 1.17,
  fake_artist: 1.09,
  manila: 2.04,
  maskmen: 1.78,
  impression_flower: 1.00,
  isle_of_skye: 2.25,
  tagiron: 1.71,
  citadels: 2.05,
  forest_shuffle: 2.21,
  things_in_rings: 1.33,
  patchwork: 1.60,
  scout: 1.39,
  davinci_code: 1.48,
  lost_code: 2.38,
  criminal_dance: 1.16,
  wavelength: 1.11,
  word_decode: null, // Chinese original (designs/task41.md); no BGG entry (rechecked 2026-12-16).
  guandan: 2.33,
  acquire: 2.49,
  ra: 2.31,
  rebel_princess: 1.86,
  in_a_grove: 1.42,
  celestia: 1.32,
  witchs_brew: 1.87,
  century_spice_road: 1.80,
  high_society: 1.48,
  poison: 1.19,
  bomb_busters: 2.01,
  felix: 1.40,
  tacta: 1.34,
  subtext: 1.29,
  a_feast_for_odin: 3.87,
  dune_imperium: 3.08,
  deception: 1.59,
  mind_the_lines: 1.10,
  no_thanks: 1.13,
  r_eco: 1.48,
  bohnanza: 1.67,
  power_grid: 3.25,
  // BGG averageweight for Pandemic (2013, 2nd edition).
  pandemic: 2.39,
  ticket_to_ride: 1.82,
  twelve_rivers: 2.00,
  // Chinese original (2026 Modian crowdfunding, designs/task188.md); no BoardGameGeek entry (rechecked 2026-12-16).
  witch_cauldron: null,
  // Chinese party game; rules reconstructed from Bilibili play-throughs, see designs/task190.md.
  // No BoardGameGeek entry (rechecked 2026-12-16).
  give_me_or_him: null,
  // BGG averageweight for Trio (2021, Cocktail Games reissue of nana).
  trio: 1.07,
  // No BoardGameGeek page exists for this Chinese original, so this is a manual
  // estimate from the rulebook. See designs/task215.md §7.
  entropy_cats: 1.60,
  dadada: 1.10,
  // BGG averageweight for dnup (2026, Space Cowboys / asmodee).
  dnup: 1.33,
  // BGG averageweight for Turn the Tide (1997, Stefan Dorra).
  turn_the_tide: 1.52,
  // BGG boardgame/140933 (Blueprints, 2013, Yves Tourigny, Z-Man Games),
  // averageweight 1.6912, fetched 2026-12-24.
  blueprints: 1.69,
  pack_stack: 1.27,
  ctrl: 1.64,
  // BGG boardgame/373106 (Sky Team), averageweight 2.0436 over 802 votes,
  // fetched 2026-12-16.
  sky_team: 2.04,
  isle_of_cats: 2.37,
  // 国产原创桌游（墨鱼工作室，designs/task225.md），BGG 无收录（2026-12-16 复查），没有 averageweight 可抓。
  gamblers_game: null,
  // BGG averageweight for Gambler x Gamble!! (2024 remake).
  gambler_gamble: 2.00,
  // BGG boardgame/158600 (Hanamikoji, Kota Nakayama / EmperorS4 2013), averageweight 1.6706.
  hanamikoji: 1.67,
  // BGG boardgame/326054 (冷たい彼女が目覚める前に / Embalming Girl, 2020), averageweight 1.64.
  // The value comes from the BGG page content through a search index. A direct scrape is
  // blocked by Cloudflare verification on this machine, so re-run scripts/bgg_weight_scrape.py
  // once the site is reachable to refresh it.
  embalming_girl: 1.64,
  // BGG boardgame/260605 (Camel Up (Second Edition), Steffen Bogen / eggertspiele 2018), averageweight 1.5122.
  camel_up: 1.51,
  // BGG boardgame/300905 (Top Ten, Aurélien Picolet / Cocktail Games 2020), averageweight 1.08.
  top_ten: 1.08,
  // BGG boardgame/452014 (红楼梦：海棠诗社, 徐晨鸥 / YOKA Games 2024), averageweight 3.50 over 11 ratings.
  // The value comes from the BGG page content through a search index; a direct scrape is blocked
  // by Cloudflare on this machine, so re-run scripts/bgg_weight_scrape.py once the site is reachable.
  haitang_poetry_society: 3.50,
  // 国产原创桌游（摩点 2026 众筹），BGG 无收录（2026-12-16 复查），规则按公开简介重建，见 designs/task232.md。
  cat_palette: null,
  // BGG boardgame/249259 (War Chest, Trevor Benjamin & David Thompson / AEG 2018), averageweight 2.32.
  war_chest: 2.32,
  // BGG boardgame/363307 (Evergreen, Hjalmar Hach / Horrible Guild 2022), averageweight 2.14（2026-12-16 经网页检索读取）。
  evergreen: 2.14,
  // BGG boardgame/199792 (Everdell, James A. Wilson / Starling Games 2018), averageweight 2.8351（2026-12-20 经 scripts/bgg_weight_scrape.py 读取）。
  everdell: 2.84,
  // 街机玩法，平台原创（designs/task195.md）；BGG 没有对应桌游条目。
  bubble_shooter: null,
  // BGG boardgame/300877 (New York Zoo, Uwe Rosenberg / Feuerland Spiele 2020), averageweight 1.96（2026-12-16 经网页检索读取；BGG 直连被 Cloudflare 拦截）。
  new_york_zoo: 1.96,
  // BGG boardgame/418059 (SETI: Search for Extraterrestrial Intelligence, Tomáš Holek / CGE 2024), averageweight 3.8461（2026-12-16 经 scripts/bgg_weight_scrape.py 读取）。
  seti: 3.85,
  // BGG boardgame/160477 (Onitama, Shimpei Sato / Arcane Wonders 2014), averageweight 1.6615（2026-12-17 经 api.geekdo.com dynamicinfo 读取）。
  onitama: 1.66,
  // BGG boardgame/289916 (T-Rex's Holiday, the same design as 喵星人的星期天), averageweight 2.2 over 5 votes（2026-12-19 经 api.geekdo.com dynamicinfo 读取）。
  cat_sunday: 2.20,
  // BGG boardgame/235252 (GoTown, Helvetiq 2017; Chinese edition 摩天大楼), averageweight 1.31.
  skyscraper: 1.31,
  just_one: 1.03, // BGG boardgame/254640 (Just One).
  // BGG boardgame/338960 (Slay the Spire: The Board Game), averageweight 2.9106 over 414 votes（2026-12-20 经 api.geekdo.com dynamicinfo 读取）。
  spire: 2.91,
  // BGG boardgame/84732 (Kariba, Reiner Knizia / Helvetiq 2019), averageweight 1.0638（2026-12-20 经 scripts/bgg_weight_scrape.py 读取）。
  kariba: 1.06,
  // BGG boardgame/332290 (Stardew Valley: The Board Game, Cole Medeiros / Stonemaier Games 2024), averageweight 2.7684 over 177 votes（2026-12-20 经 api.geekdo.com dynamicinfo 读取）。
  stardew_valley: 2.77,
  // BGG boardgame/142057 (Survive: Escape from Atlantis! 30th Anniversary Edition), averageweight 2.2632 over 38 votes（2026-12-20 经 api.geekdo.com dynamicinfo 读取）。
  survive: 2.26,
  // BGG boardgame/437939 (Double Seven, Michael Schacht / Tiki Editions 2025), averageweight 1.0909 over 11 votes（2026-12-21 经 scripts/bgg_weight_scrape.py 读取）。
  double_seven: 1.09,
  // BGG boardgame/115 (I'm the Boss!), fetched 2026-12-23 via scripts/bgg_weight_scrape.py.
  im_the_boss: 1.97,
  // BGG boardgame/240980 (Blood on the Clocktower, Steven Medway / The Pandemonium Institute 2022), averageweight 3.0098 over 407 votes（2026-12-21 经 api.geekdo.com dynamicinfo 读取）。
  blood_clocktower: 3.01,
  // BGG boardgame/181304 (Mysterium, Libellud 2015), averageweight 1.8888（2026-12-22 经 scripts/bgg_weight_scrape.py 读取）。
  mysterum: 1.89,
  // BGG boardgame/2425 (Battleship, Milton Bradley 1967), averageweight 1.1987（2026-12-23 经 scripts/bgg_weight_scrape.py 读取）.
  battleship: 1.20,
  // BGG boardgame/188834 (Secret Hitler, Goat, Wolf, & Cabbage 2016), averageweight 1.7344 over 719 votes（2026-12-23 经 scripts/bgg_weight_scrape.py 读取）。
  secret_hitler: 1.73,
  // BGG boardgame/37904 (Formula D, Eric Randall / Laurent Lavaur, Asmodee 2008), averageweight 1.968（2026-12-23 经 scripts/bgg_weight_scrape.py 读取）.
  formula_d: 1.97,
  // BGG boardgame/384213 (Fromage, Matthew O'Malley & Ben Rosset / R2i Games 2024),
  // averageweight 2.3675 over 234 votes（2026-12-23 经 api.geekdo.com dynamicinfo 读取）.
  fromage: 2.37,
  wingspan: 2.48,
  // BGG boardgame/347013 (Get on Board: New York & London, Saashi / iello 2022), averageweight 1.9178（2026-12-23 经 scripts/bgg_weight_scrape.py 读取）.
  get_on_board: 1.92,
};

function getGameWeight(gameId) {
  const weight = GAME_WEIGHT[gameId];
  return Number.isFinite(weight) ? weight : null;
}

function formatGameWeight(gameId) {
  const weight = getGameWeight(gameId);
  if (Number.isFinite(weight)) {
    return weight.toFixed(2);
  }
  return Object.prototype.hasOwnProperty.call(GAME_WEIGHT, gameId) ? "N/A" : "?";
}

// A contiguous run of supported counts reads as one range: 2-10, not 2 / 3 / ... / 10.
function formatPlayerCounts(counts) {
  if (!Array.isArray(counts) || !counts.length) return null;
  const first = counts[0];
  const last = counts[counts.length - 1];
  const contiguous = counts.length > 2 && counts.length === last - first + 1
    && counts.every((value, index) => value === first + index);
  return contiguous ? `${first}-${last}` : counts.join(" / ");
}

function getGameSortKey() {
  if (!gameSortSelect) {
    return "alpha";
  }
  return gameSortSelect.value || "alpha";
}

function getGameUpdatedAt(game) {
  const updatedAt = Number(game && game.updated_at);
  return Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : null;
}

function getGameDevOrder(game) {
  const order = Number(game && game.dev_order);
  return Number.isFinite(order) && order > 0 ? order : null;
}

function sortGames(games, sortKey, reverse = false) {
  const ordered = [...games];
  if (sortKey === "recent") {
    const recentRank = new Map(loadRecentGames().map((id, index) => [id, index]));
    ordered.sort((a, b) => {
      const aRank = recentRank.get(a.game_id);
      const bRank = recentRank.get(b.game_id);
      if (aRank !== undefined && bRank !== undefined) {
        return aRank - bRank;
      } else if (aRank !== undefined) {
        return -1;
      } else if (bRank !== undefined) {
        return 1;
      }
      return a.name.localeCompare(b.name);
    });
    return reverse ? ordered.reverse() : ordered;
  }
  if (sortKey === "updated") {
    ordered.sort((a, b) => {
      const aUpdated = getGameUpdatedAt(a);
      const bUpdated = getGameUpdatedAt(b);
      if (Number.isFinite(aUpdated) && Number.isFinite(bUpdated)) {
        const diff = aUpdated - bUpdated;
        if (diff !== 0) return diff;
      } else if (Number.isFinite(aUpdated)) {
        return -1;
      } else if (Number.isFinite(bUpdated)) {
        return 1;
      }
      return a.name.localeCompare(b.name);
    });
    return reverse ? ordered.reverse() : ordered;
  }
  if (sortKey === "dev_order") {
    ordered.sort((a, b) => {
      const aOrder = getGameDevOrder(a);
      const bOrder = getGameDevOrder(b);
      if (Number.isFinite(aOrder) && Number.isFinite(bOrder)) {
        const diff = aOrder - bOrder;
        if (diff !== 0) return diff;
      } else if (Number.isFinite(aOrder)) {
        return -1;
      } else if (Number.isFinite(bOrder)) {
        return 1;
      }
      return a.name.localeCompare(b.name);
    });
    return reverse ? ordered.reverse() : ordered;
  }
  if (sortKey === "weight") {
    ordered.sort((a, b) => {
      const aWeight = getGameWeight(a.game_id);
      const bWeight = getGameWeight(b.game_id);
      if (Number.isFinite(aWeight) && Number.isFinite(bWeight)) {
        const diff = aWeight - bWeight;
        if (diff !== 0) return diff;
      } else if (Number.isFinite(aWeight)) {
        return -1;
      } else if (Number.isFinite(bWeight)) {
        return 1;
      }
      return a.name.localeCompare(b.name);
    });
    return reverse ? ordered.reverse() : ordered;
  }
  ordered.sort((a, b) => a.name.localeCompare(b.name));
  return reverse ? ordered.reverse() : ordered;
}

function renderGameList(games) {
  if (!gameListEl || !gameListEmpty) {
    return;
  }
  const scrollTop = gameListEl.scrollTop;
  const focusedFavorite = document.activeElement?.closest(".game-favorite-btn");
  const focusedGameId = focusedFavorite?.dataset.favoriteGameId;
  const focusedIndex = [...gameListEl.querySelectorAll(".game-favorite-btn")].indexOf(focusedFavorite);
  const favorites = loadFavoriteGames();
  gameListEl.innerHTML = "";
  if (!games || !games.length) {
    gameListEl.classList.add("hidden");
    gameListEmpty.classList.remove("hidden");
    if (focusedGameId) gameFilterDetails.querySelector("summary").focus({ preventScroll: true });
    return;
  }
  gameListEl.classList.remove("hidden");
  gameListEmpty.classList.add("hidden");
  games.forEach((g) => {
    const entry = document.createElement("div");
    entry.className = "game-list-entry";
    const item = document.createElement("button");
    item.className = "game-item";
    item.type = "button";
    item.dataset.gameId = g.game_id;
    const weightLabel = formatGameWeight(g.game_id);
    const countsLabel = formatPlayerCounts(g.player_counts);
    const playerLabel = countsLabel
      ? `${countsLabel} players`
      : g.min_players === g.max_players
        ? `${g.min_players} ${g.min_players === 1 ? "player" : "players"}`
        : `${g.min_players}-${g.max_players} players`;
    const chineseName = typeof g.name_zh === "string" ? g.name_zh.trim() : "";
    const displayName = chineseName && chineseName !== g.name ? `${g.name} · ${chineseName}` : g.name;
    item.title = `${displayName} · BGG Weight: ${weightLabel} · ${playerLabel}`;
    if (g.has_strategic_ai) item.title += " · Strategic AI available";
    item.setAttribute("aria-label", item.title);
    const nameEl = document.createElement("span");
    nameEl.className = "game-item-name";
    const englishNameEl = document.createElement("span");
    englishNameEl.className = "game-item-name-en";
    const nameTextEl = document.createElement("span");
    nameTextEl.className = "game-item-name-text";
    nameTextEl.textContent = g.name;
    englishNameEl.appendChild(nameTextEl);
    if (g.has_strategic_ai) {
      const aiEl = document.createElement("span");
      aiEl.className = "game-item-ai";
      aiEl.textContent = "🤖";
      aiEl.setAttribute("aria-hidden", "true");
      englishNameEl.appendChild(aiEl);
    }
    nameEl.appendChild(englishNameEl);
    if (chineseName && chineseName !== g.name) {
      const chineseNameEl = document.createElement("span");
      chineseNameEl.className = "game-item-name-zh";
      chineseNameEl.lang = "zh-CN";
      chineseNameEl.textContent = chineseName;
      nameEl.appendChild(chineseNameEl);
    }
    const metaEl = document.createElement("span");
    metaEl.className = "game-item-meta";
    const weightEl = document.createElement("span");
    weightEl.className = "game-item-weight";
    weightEl.textContent = `⚖️ ${weightLabel}`;
    weightEl.setAttribute("aria-hidden", "true");
    const playersEl = document.createElement("span");
    playersEl.className = "game-item-players";
    playersEl.textContent = `👥 ${countsLabel
      || (g.min_players === g.max_players ? g.min_players : `${g.min_players}-${g.max_players}`)}`;
    playersEl.setAttribute("aria-hidden", "true");
    metaEl.appendChild(weightEl);
    metaEl.appendChild(playersEl);
    item.appendChild(nameEl);
    item.appendChild(metaEl);
    item.addEventListener("click", () => {
      selectGameFromModal(g.game_id);
    });
    const favoriteButton = document.createElement("button");
    favoriteButton.type = "button";
    favoriteButton.className = "game-favorite-btn";
    favoriteButton.dataset.favoriteGameId = g.game_id;
    favoriteButton.dataset.gameName = displayName;
    syncFavoriteGameButton(favoriteButton, favorites);
    favoriteButton.addEventListener("click", () => toggleFavoriteGame(g.game_id, favoriteButton));
    entry.append(item, favoriteButton);
    gameListEl.appendChild(entry);
  });
  gameListEl.scrollTop = scrollTop;
  if (focusedGameId) {
    const buttons = [...gameListEl.querySelectorAll(".game-favorite-btn")];
    const nextFocus = buttons.find((button) => button.dataset.favoriteGameId === focusedGameId)
      || buttons[Math.min(focusedIndex, buttons.length - 1)];
    nextFocus?.focus({ preventScroll: true });
  }
}

function updateGameListCount(count) {
  if (!gameListCount) {
    return;
  }
  const safeCount = Number.isFinite(count) && count >= 0 ? count : 0;
  const label = safeCount === 1 ? "game" : "games";
  gameListCount.textContent = `Showing ${safeCount} ${label}`;
}

function createRoomForGame(gameId, config = null) {
  const name = getPlayerName();
  if (!name) {
    closeCreateRoomModal();
    requirePlayerName(() => createRoomForGame(gameId, config));
    return;
  }
  const payload = { name, game_type: gameId };
  restoredCreateGameId = null;
  if (config && typeof config === "object") {
    payload.config = config;
  } else if (applySavedSettingsToCreatePayload(payload)) {
    restoredCreateGameId = gameId;
  }
  sendRoomRequest("room:create", payload, "Creating room...", false);
}

function showCreateRoomGameStep() {
  if (typeof hideGuandanSetup === "function") hideGuandanSetup();
  const theCrewSetup = document.getElementById("theCrewSetupStep");
  if (theCrewSetup) { theCrewSetup.classList.add("hidden"); theCrewSetup.setAttribute("aria-hidden", "true"); }
  if (pendingGameSetupSelection) {
    pendingGameSetupSelection = null;
    setRoomFeedback();
  }
  if (createRoomModalTitle) {
    createRoomModalTitle.textContent = "Select Game";
  }
  if (createRoomGameStep) {
    createRoomGameStep.classList.remove("hidden");
    createRoomGameStep.setAttribute("aria-hidden", "false");
  }
  if (forestShuffleLanguageStep) {
    forestShuffleLanguageStep.classList.add("hidden");
    forestShuffleLanguageStep.setAttribute("aria-hidden", "true");
  }
  if (catanStarfarersSetupStep) {
    catanStarfarersSetupStep.classList.add("hidden");
    catanStarfarersSetupStep.setAttribute("aria-hidden", "true");
  }
}

function showForestShuffleLanguageStep() {
  if (createRoomModalTitle) {
    createRoomModalTitle.textContent = "Forest Shuffle";
  }
  if (createRoomGameStep) {
    createRoomGameStep.classList.add("hidden");
    createRoomGameStep.setAttribute("aria-hidden", "true");
  }
  if (forestShuffleLanguageStep) {
    forestShuffleLanguageStep.classList.remove("hidden");
    forestShuffleLanguageStep.setAttribute("aria-hidden", "false");
  }
  if (catanStarfarersSetupStep) {
    catanStarfarersSetupStep.classList.add("hidden");
    catanStarfarersSetupStep.setAttribute("aria-hidden", "true");
  }
  const savedForestShuffleLanguage = getSavedGameConfig("forest_shuffle")?.language;
  const lastUsedLanguageButton = savedForestShuffleLanguage === "zh" ? forestShuffleChineseBtn : forestShuffleEnglishBtn;
  if (lastUsedLanguageButton) {
    lastUsedLanguageButton.title = "Last used";
    lastUsedLanguageButton.focus();
  }
}

function setCatanStarfarersSetupLanguage(language) {
  const nextLanguage = language === "zh" ? "zh" : language === "en" ? "en" : null;
  catanStarfarersSelectedLanguage = nextLanguage;
  catanStarfarersLanguageButtons.forEach((button) => {
    const selected = Boolean(nextLanguage && button.dataset.catanStarfarersLanguage === nextLanguage);
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  });
  const setupCopy = {
    beginner: {
      en: ["🌟 Beginner", "Fixed, fully revealed frontier"],
      zh: ["🌟 新手", "固定且完全公开的边疆"],
    },
    strategic: {
      en: ["🧭 Strategic", "Visible sectors, hidden production numbers"],
      zh: ["🧭 战略", "星区公开，生产点数隐藏"],
    },
    explorer: {
      en: ["🔭 Explorer", "Discover sectors while flying"],
      zh: ["🔭 探索", "在飞行途中发现星区"],
    },
    wild_space: {
      en: ["🌀 Wild Space", "Shuffled sectors and one unknown omission"],
      zh: ["🌀 未知宇宙", "随机星区，并移除一个未知星区"],
    },
  };
  catanStarfarersSetupButtons.forEach((button) => {
    button.disabled = !nextLanguage;
    button.title = nextLanguage ? "" : "Choose a language first.";
    const mode = button.dataset.catanStarfarersSetup || "beginner";
    const copy = setupCopy[mode] && setupCopy[mode][nextLanguage || "en"];
    if (!copy) return;
    const strong = button.querySelector("strong");
    const small = button.querySelector("small");
    if (strong) strong.textContent = copy[0];
    if (small) small.textContent = copy[1];
  });
  const setupHint = document.getElementById("catanStarfarersSetupHint");
  if (setupHint) {
    setupHint.textContent = nextLanguage === "zh" ? "2. 选择星域布局" : "2. Choose frontier setup";
  }
}

function showCatanStarfarersSetupStep() {
  if (createRoomModalTitle) {
    createRoomModalTitle.textContent = "CATAN: Starfarers";
  }
  if (createRoomGameStep) {
    createRoomGameStep.classList.add("hidden");
    createRoomGameStep.setAttribute("aria-hidden", "true");
  }
  if (forestShuffleLanguageStep) {
    forestShuffleLanguageStep.classList.add("hidden");
    forestShuffleLanguageStep.setAttribute("aria-hidden", "true");
  }
  if (catanStarfarersSetupStep) {
    catanStarfarersSetupStep.classList.remove("hidden");
    catanStarfarersSetupStep.setAttribute("aria-hidden", "false");
  }
  const savedStarfarers = getSavedGameConfig("catan_starfarers") || {};
  const savedStarfarersLanguage = savedStarfarers.language === "zh" || savedStarfarers.language === "en"
    ? savedStarfarers.language : null;
  setCatanStarfarersSetupLanguage(savedStarfarersLanguage);
  const lastUsedSetupButton = savedStarfarers.setup_mode
    ? [...catanStarfarersSetupButtons].find((button) => button.dataset.catanStarfarersSetup === savedStarfarers.setup_mode)
    : null;
  if (lastUsedSetupButton) lastUsedSetupButton.title = "Last used";
  const first = lastUsedSetupButton || (catanStarfarersLanguageButtons && catanStarfarersLanguageButtons[0]);
  if (first) first.focus();
}

async function selectGameFromModal(gameId) {
  pendingGameSetupSelection = null;
  setRoomFeedback();
  if (gameId === "guandan") {
    const selection = {};
    pendingGameSetupSelection = selection;
    setRoomFeedback("Loading game setup...");
    try {
      await ensureGameAssets("guandan");
    } catch {
      if (pendingGameSetupSelection !== selection || createRoomModal.classList.contains("hidden")) return;
      pendingGameSetupSelection = null;
      setRoomFeedback("Could not load game setup. Select Guandan to retry.", true);
      return;
    }
    if (pendingGameSetupSelection !== selection || createRoomModal.classList.contains("hidden")) return;
    pendingGameSetupSelection = null;
    setRoomFeedback();
    showGuandanSetup();
    return;
  }
  if (gameId === "the_crew") {
    const selection = {};
    pendingGameSetupSelection = selection;
    setRoomFeedback("Loading game setup...");
    try {
      await ensureGameAssets("the_crew");
    } catch {
      if (pendingGameSetupSelection !== selection || createRoomModal.classList.contains("hidden")) return;
      pendingGameSetupSelection = null;
      setRoomFeedback("Could not load game setup. Select The Crew to retry.", true);
      return;
    }
    if (pendingGameSetupSelection !== selection || createRoomModal.classList.contains("hidden")) return;
    pendingGameSetupSelection = null;
    setRoomFeedback();
    showTheCrewSetup();
    return;
  }
  if (gameId === "forest_shuffle" && forestShuffleLanguageStep) {
    showForestShuffleLanguageStep();
    return;
  }
  if (gameId === "catan_starfarers" && catanStarfarersSetupStep) {
    const selection = {};
    pendingGameSetupSelection = selection;
    setRoomFeedback("Loading game setup...");
    try {
      await Promise.all(GAME_ASSETS.catan_starfarers.styles.map((url) => loadGameResource(url, "style")));
    } catch {
      if (pendingGameSetupSelection !== selection || createRoomModal.classList.contains("hidden")) return;
      pendingGameSetupSelection = null;
      setRoomFeedback("Could not load game setup. Check your connection and select CATAN: Starfarers to retry.", true);
      return;
    }
    if (pendingGameSetupSelection !== selection || createRoomModal.classList.contains("hidden")) return;
    pendingGameSetupSelection = null;
    setRoomFeedback();
    showCatanStarfarersSetupStep();
    return;
  }
  createRoomForGame(gameId);
}

async function applyGameFilters() {
  syncGameFilterCount();
  const revision = ++gameFilterRevision;
  gameListRetryBtn.classList.add("hidden");
  if (!cachedGameList) {
    gameListCount.textContent = "Loading games...";
    gameListEl.classList.add("hidden");
    gameListEmpty.classList.add("hidden");
  }
  let games;
  try {
    games = await fetchGameList();
  } catch {
    if (revision !== gameFilterRevision) return;
    gameListCount.textContent = "Could not load games. Check your connection and retry.";
    gameListRetryBtn.classList.remove("hidden");
    return;
  }
  if (revision !== gameFilterRevision) return;
  if (gameTypeFilters && gameTypeFilters.dataset.ready !== "true") {
    renderGameTypeFilters(games);
  }
  const searchText = gameSearchInput ? gameSearchInput.value.trim() : "";
  const playerFilter = parsePlayerCountFilter(playerCountFilter ? playerCountFilter.value : "");
  const filtered = filterGames(games, searchText, playerFilter, selectedGameTagIds, favoriteGamesFilter.checked);
  const sortKey = getGameSortKey();
  const sorted = sortGames(filtered, sortKey, Boolean(gameSortReverse && gameSortReverse.checked));
  updateGameListCount(sorted.length);
  renderGameList(sorted);
}

async function openCreateRoomModal() {
  if (!createRoomModal) {
    return;
  }
  setRoomFeedback();
  if (gameSearchInput) {
    gameSearchInput.value = "";
  }
  gameFilterDetails.open = false;
  if (gameSortSelect) {
    gameSortSelect.value = loadStoredGameSort();
  }
  if (gameSortReverse) {
    gameSortReverse.checked = loadStoredGameSortReverse();
  }
  syncGameTypeFilterButtons();
  showCreateRoomGameStep();
  setModalVisible(createRoomModal, true);
  await applyGameFilters();
  if (cachedGameList && Date.now() - gameListFetchedAt >= GAME_LIST_CACHE_TTL) {
    fetchGameList(true).then(() => {
      if (!createRoomModal.classList.contains("hidden")) void applyGameFilters();
    }).catch(() => {});
  }
}

function closeCreateRoomModal() {
  createRoomPending = false;
  setModalVisible(createRoomModal, false);
  showCreateRoomGameStep();
}

function openSeatClaimModal(roomId, sourceRoomId) {
  requestSeatClaim(roomId, sourceRoomId, true);
}

function closeSeatClaimModal() {
  clearPendingSeatClaim();
  setModalVisible(seatClaimModal, false);
}

async function downloadSaveFile(sourceRoomId) {
  if (!sourceRoomId) {
    log("Missing source room id");
    return;
  }
  await downloadRoomFile(`/api/room/save?source_room_id=${encodeURIComponent(sourceRoomId)}`, "application/json");
}

async function readDownloadBlob(response, onProgress) {
  if (!response.body || typeof response.body.getReader !== "function") {
    return response.blob();
  }
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    received += value.byteLength;
    if (onProgress) onProgress(received);
  }
  return new Blob(chunks, { type: response.headers.get("Content-Type") || "application/octet-stream" });
}

async function downloadRoomFile(url, expectedType) {
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), ROOM_REQUEST_TIMEOUT);
  const armTimeout = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), ms);
  };
  const status = document.getElementById("loadDownloadStatus");
  status.textContent = "Preparing download...";
  try {
    const response = await fetch(url, { signal: controller.signal });
    armTimeout(ROOM_DOWNLOAD_IDLE_TIMEOUT);
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.detail || `Request failed (${response.status})`);
    }
    const filename = parseDownloadFilename(response.headers.get("Content-Disposition"));
    if (response.redirected || !filename || !response.headers.get("Content-Type")?.includes(expectedType)) {
      throw new Error("The server did not return a download file. Please try again.");
    }
    const blob = await readDownloadBlob(response, (receivedBytes) => {
      armTimeout(ROOM_DOWNLOAD_IDLE_TIMEOUT);
      // No percentage: the response is gzipped, so Content-Length is not the body size.
      status.textContent = `Downloading... ${(receivedBytes / 1048576).toFixed(1)} MB`;
    });
    if (expectedType === "application/json") {
      try {
        const save = JSON.parse(await blob.text());
        if (!save || typeof save !== "object") throw new Error("Invalid save");
      } catch {
        throw new Error("The server did not return a valid JSON save.");
      }
    }
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    // iOS may open a download instead; keep the live game in its original tab.
    link.target = "_blank";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    status.textContent = "Download ready.";
    setRoomFeedback("Download ready.");
  } catch (error) {
    const message = error.name === "AbortError" ? "Download timed out. Please try again." : `Download failed: ${error.message}`;
    status.textContent = message;
    setRoomFeedback(message, true);
  } finally {
    clearTimeout(timer);
  }
}

function parseDownloadFilename(headerValue) {
  if (!headerValue) {
    return null;
  }
  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1]).replace(/^\"|\"$/g, "");
    } catch {
      return utf8Match[1].replace(/^\"|\"$/g, "");
    }
  }
  const match = headerValue.match(/filename=([^;]+)/i);
  if (!match) {
    return null;
  }
  return match[1].trim().replace(/^\"|\"$/g, "");
}

async function downloadMemoriesFile(activeRoomId, button = null) {
  if (!activeRoomId) {
    log("Not in a room");
    return;
  }
  const url = `/api/room/memories?room_id=${encodeURIComponent(activeRoomId)}`;
  const originalLabel = button ? button.textContent : "";
  try {
    if (button) {
      button.disabled = true;
      button.textContent = "⏳";
    }
    await downloadRoomFile(url, "text/html");
  } finally {
    if (button && document.contains(button)) {
      button.textContent = originalLabel || "📜";
      button.disabled = false;
    }
  }
}

function renderLoadList(saves) {
  if (!loadList || !loadEmpty) {
    return;
  }
  loadList.innerHTML = "";
  if (!Array.isArray(saves) || saves.length === 0) {
    loadEmpty.textContent = "No saves found.";
    loadEmpty.classList.remove("hidden");
    return;
  }
  loadEmpty.classList.add("hidden");
  const ordered = [...saves].sort((a, b) => {
    const aTime = Number(a.saved_at) || 0;
    const bTime = Number(b.saved_at) || 0;
    return bTime - aTime;
  });
  ordered.forEach((save) => {
    const wrapper = document.createElement("div");
    wrapper.className = "load-item";

    const header = document.createElement("div");
    header.className = "load-item-header";
    const title = document.createElement("div");
    title.textContent = save.source_room_id || "-";
    const game = document.createElement("div");
    game.textContent = save.game_type || "-";
    header.appendChild(title);
    header.appendChild(game);

    const meta = document.createElement("div");
    meta.className = "load-item-meta";
    const savedAt = Number(save.saved_at);
    const timeValue = Number.isFinite(savedAt) ? new Date(savedAt * 1000).toLocaleString() : "-";
    const versionValue = Number(save.state_version);
    const version = Number.isFinite(versionValue) ? `v${versionValue}` : "v-";
    meta.textContent = `${timeValue} \\u00b7 ${version}`;

    const players = document.createElement("div");
    players.className = "load-item-meta";
    const names = (save.players || [])
      .map((player) => {
        if (!player) {
          return "?";
        }
        const name = player.name || "?";
        return player.is_bot ? `${name} (bot)` : name;
      })
      .join(", ");
    players.textContent = names ? `Players: ${names}` : "Players: -";

    const actions = document.createElement("div");
    actions.className = "load-item-actions";
    const loadButton = document.createElement("button");
    loadButton.type = "button";
    loadButton.textContent = "Load";
    loadButton.addEventListener("click", () => {
      if (!save.source_room_id) {
        log("Missing source room id");
        return;
      }
      const autoSave = loadAutoSaveToggle ? loadAutoSaveToggle.checked : false;
      socket.emit("room:load", { source_room_id: save.source_room_id, auto_save: autoSave });
    });
    actions.appendChild(loadButton);
    const downloadButton = document.createElement("button");
    downloadButton.type = "button";
    downloadButton.textContent = "Download";
    downloadButton.addEventListener("click", async () => {
      downloadButton.disabled = true;
      try {
        await downloadSaveFile(save.source_room_id);
      } finally {
        downloadButton.disabled = false;
      }
    });
    actions.appendChild(downloadButton);

    wrapper.appendChild(header);
    wrapper.appendChild(meta);
    wrapper.appendChild(players);
    wrapper.appendChild(actions);
    loadList.appendChild(wrapper);
  });
}

function renderSeatList(payload) {
  if (!seatClaimList || !seatClaimEmpty) {
    return;
  }
  seatClaimList.innerHTML = "";
  const seats = Array.isArray(payload.seats) ? payload.seats : [];
  const ordered = [...seats].sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0));
  let available = 0;
  ordered.forEach((seat) => {
    const wrapper = document.createElement("div");
    wrapper.className = "seat-item";

    const row = document.createElement("div");
    row.className = "seat-item-row";
    const label = document.createElement("div");
    const seatNumber = Number.isFinite(seat.seat) ? seat.seat + 1 : "-";
    const name = seat.name || "?";
    label.textContent = `${seatNumber}. ${name}`;
    const meta = document.createElement("div");
    meta.className = "seat-item-meta";
    const tags = [];
    const claimed = Boolean(seat.seat_claimed) || seat.connected;
    if (seat.is_bot) tags.push("bot");
    if (!seat.is_bot && claimed) tags.push("claimed");
    meta.textContent = tags.join(" \\u00b7 ") || "available";
    row.appendChild(label);
    row.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "seat-item-actions";
    const claimButton = document.createElement("button");
    claimButton.type = "button";
    claimButton.textContent = "Claim";
    const disabled = seat.is_bot || claimed;
    if (!disabled) {
      available += 1;
    }
    claimButton.disabled = disabled;
    claimButton.addEventListener("click", () => {
      requirePlayerName(() => {
        if (pendingLogoutRequest) return;
        roomLogoutRequested = false;
        pendingReadyAfterJoin = autoReadyToggle.checked;
        pendingReadyRoomId = pendingReadyAfterJoin ? payload.room_id : null;
        socket.emit("room:claim_seat", { room_id: payload.room_id, seat: seat.seat, name: getPlayerName() });
      });
    });
    actions.appendChild(claimButton);

    wrapper.appendChild(row);
    wrapper.appendChild(actions);
    seatClaimList.appendChild(wrapper);
  });
  if (available === 0) {
    seatClaimEmpty.textContent = "No seats available.";
    seatClaimEmpty.classList.remove("hidden");
  } else {
    seatClaimEmpty.classList.add("hidden");
  }
}

function openLogoutModal() {
  closeSettingsModal();
  roomEntryReturnFocus.set(logoutModal, document.activeElement);
  logoutError.textContent = "";
  logoutError.classList.add("hidden");
  logoutConfirmBtn.disabled = Boolean(pendingLogoutRequest);
  logoutCopyBtn.disabled = Boolean(pendingLogoutRequest) || !buildPlayerAccessKey();
  document.getElementById("logoutCancelBtn").disabled = Boolean(pendingLogoutRequest);
  document.getElementById("logoutKeyHint").textContent = logoutCopyBtn.disabled
    ? "No room credentials are available to copy."
    : "Includes all saved room credentials from this browser. Rooms and seats must still exist; this is not a permanent account.";
  setModalVisible(logoutModal, true);
  document.getElementById("logoutCancelBtn").focus();
}

async function copyAccessKeyAndLogout() {
  const key = buildPlayerAccessKey();
  if (!key || logoutCopyRequest) return;
  const request = {};
  logoutCopyRequest = request;
  logoutConfirmBtn.disabled = true;
  logoutCopyBtn.disabled = true;
  logoutError.classList.add("hidden");
  const copied = await copyTextToClipboard(key);
  if (logoutCopyRequest !== request) return;
  logoutCopyRequest = null;
  logoutConfirmBtn.disabled = false;
  logoutCopyBtn.disabled = false;
  if (!copied || key !== buildPlayerAccessKey()) {
    logoutError.textContent = !copied
      ? "Could not copy the access key. You are still logged in. Allow clipboard access and try again."
      : "Your room credentials changed while copying. Try again to copy the current access key.";
    logoutError.classList.remove("hidden");
    logoutCopyBtn.focus();
    return;
  }
  performLogout({ preserveSeat: true });
}

function performLogout({ preserveSeat = false } = {}) {
  if (pendingLogoutRequest) return;
  if (!socket.connected) {
    logoutError.textContent = "Connect to the server before logging out. Your room credentials have not been cleared.";
    logoutError.classList.remove("hidden");
    socket.connect();
    return;
  }
  const request = {};
  pendingLogoutRequest = request;
  roomLogoutRequested = true;
  cancelRoomListRequests();
  pendingAccessKeyRecovery = null;
  pendingJoinRequest = null;
  finishRoomRequest();
  logoutConfirmBtn.disabled = true;
  logoutCopyBtn.disabled = true;
  logoutConfirmBtn.textContent = "Logging out...";
  document.getElementById("logoutCancelBtn").disabled = true;
  logoutError.classList.add("hidden");
  setConnectionInfo("Logging out...");
  socket.timeout(ROOM_REQUEST_TIMEOUT).emit("room:logout", {
    room_id: roomId || readRoomStorage(LAST_ROOM_ID_KEY),
    rooms: loadRoomAuthMap(), preserve_seat: preserveSeat,
  }, (error, response) => {
    if (pendingLogoutRequest !== request) return;
    pendingLogoutRequest = null;
    logoutConfirmBtn.disabled = false;
    logoutCopyBtn.disabled = !buildPlayerAccessKey();
    logoutConfirmBtn.textContent = "Confirm";
    document.getElementById("logoutCancelBtn").disabled = false;
    if (error || response?.ok !== true) {
      socket.disconnect();
      socket.sendBuffer.length = 0;
      roomSessionReady = false;
      logoutError.textContent = "Logout was not confirmed. Your room credentials are kept. Reconnect and try again.";
      logoutError.classList.remove("hidden");
      setModalVisible(logoutModal, true);
      setConnectionInfo("Logout not confirmed");
      updateRoomActionButtons();
      socket.connect();
      return;
    }
    completeRoomLogout();
  });
}

function completeRoomLogout() {
  roomLogoutRequested = true;
  cancelRoomListRequests();
  pendingAccessKeyRecovery = null;
  pendingLogoutRequest = null;
  pendingRoomRequest = null;
  pendingJoinRequest = null;
  socket.disconnect();
  socket.sendBuffer.length = 0;
  logoutConfirmBtn.textContent = "Confirm";
  document.getElementById("logoutCancelBtn").disabled = false;
  closeRoomEntryModal(logoutModal);
  closeCreateRoomModal();
  closeLoadModal();
  closeSeatClaimModal();
  closeRoomEntryModal(joinRoomModal);
  closeRoomEntryModal(playerNameModal);
  clearAllRoomAuth();
  clearStoredName();
  playerId = null;
  resetRoomState();
  if (nameInput) {
    nameInput.value = "";
  }
  setConnectionInfo("logged out");
  renderRoomList(currentRoomList);
  socket.connect();
  log("Logged out");
}

window.addEventListener("storage", (event) => {
  if (event.key === ROOM_AUTH_KEY && event.newValue === null && !pendingLogoutRequest) completeRoomLogout();
});

function isTypingTarget(target) {
  if (!target) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function setLogPanelVisible(visible) {
  if (!logPanel) {
    return;
  }
  if (visible && logPanel.classList.contains("hidden")) {
    closeSettingsModal();
    logReturnFocus = document.activeElement;
  }
  logPanel.classList.toggle("hidden", !visible);
  logPanel.setAttribute("aria-hidden", (!visible).toString());
  document.body.classList.toggle("log-open", visible);
  if (visible) {
    logCloseBtn.focus({ preventScroll: true });
  } else if (logReturnFocus?.isConnected) {
    logReturnFocus.focus({ preventScroll: true });
    logReturnFocus = null;
  }
}

function toggleLogPanel() {
  if (!logPanel) {
    return;
  }
  setLogPanelVisible(logPanel.classList.contains("hidden"));
}

function setConnectionInfo(message) {
  connectionInfo.textContent = message;
}

function hasRoomGameStarted() {
  return ["in_game", "game_over"].includes(currentRoomState?.status);
}

function hideRoomFeedbackTooltip() {
  window.clearTimeout(roomFeedbackTooltipTimer);
  roomFeedbackTooltipTimer = null;
  roomFeedbackTooltip.hidePopover?.();
  roomFeedbackTooltip.hidden = true;
  roomFeedbackTooltip.textContent = "";
}

function showRoomFeedbackTooltip(message, isError) {
  hideRoomFeedbackTooltip();
  roomFeedbackTooltip.textContent = message;
  roomFeedbackTooltip.classList.toggle("room-feedback-tooltip-error", isError);
  roomFeedbackTooltip.hidden = false;
  roomFeedbackTooltip.showPopover?.();
  roomFeedbackTooltipTimer = window.setTimeout(hideRoomFeedbackTooltip, 1000);
}

function setRoomFeedback(message = "", isError = false) {
  const useTooltip = hasRoomGameStarted();
  // Gameplay feedback must not persist in, or open, Room Controls.
  roomFeedbackMessage = useTooltip ? "" : message;
  roomFeedbackIsError = !useTooltip && isError;
  setConnectionInfo(roomFeedbackMessage || (roomSessionReady && roomId ? `Connected to room ${roomId}.` : ""));
  updateRoomActionButtons();
  if (useTooltip && message) {
    showRoomFeedbackTooltip(message, isError);
  } else {
    hideRoomFeedbackTooltip();
  }
  if (isError) {
    log(message);
    if (!useTooltip) setRoomControlsCollapsed(false);
  }
}

function isSemanticRoomInitializing() {
  return currentRoomState?.game_type === "semantic_guess" && Boolean(currentRoomState.initialization);
}

function getRoomStartReason() {
  if (!currentRoomState) return "Create or join a room first.";
  if (!socket.connected) return "Connection lost. Reconnecting...";
  if (!roomSessionReady) return "Reconnect to the room before playing.";
  if (isSemanticRoomInitializing()) return "Preparing game. Progress is shown on the game board.";
  if (currentRoomState.status !== "lobby") return "Game already started.";
  if (currentRoomState.game_type === "the_crew" && currentRoomState.host_player_id !== playerId) {
    return "Waiting for the host to choose a mission.";
  }
  if (typeof isGameAssetsLoaded === "function" && shouldLoadGameAssets(currentRoomState) && !isGameAssetsLoaded(currentGameType)) {
    return "Loading game files...";
  }
  const players = currentRoomState.players || [];
  const gameMeta = cachedGameList?.find((game) => game.game_id === currentGameType);
  const minPlayers = currentRoomState.min_players ?? gameMeta?.min_players;
  const playerCounts = currentRoomState.player_counts ?? gameMeta?.player_counts;
  if (!Number.isFinite(minPlayers)) return "Loading room details...";
  if (players.length < minPlayers) return `Need at least ${minPlayers} players. Add a bot or invite a friend.`;
  if (Array.isArray(playerCounts) && !playerCounts.includes(players.length)) {
    return `This game needs ${formatPlayerCounts(playerCounts) || playerCounts.join(" or ")} players.`;
  }
  if (currentGameType === "word_sync" && players.length % 2 === 1
      && (typeof getWordSyncMode !== "function" || getWordSyncMode() === "team")) {
    return "Team mode needs 2 / 4 / 6 / 8 / 10 players. Switch to Free-for-all or add a player.";
  }
  if (players.some((player) => !player.is_bot && !player.ready)) return "All players must be ready.";
  // A game whose lobby settings need the room's Agent can hold Start back
  // until that Agent is on and configured, instead of failing at start.
  if (typeof window.obgRoomStartBlocker === "function") {
    const blocker = window.obgRoomStartBlocker(currentRoomState);
    if (blocker) return String(blocker);
  }
  return "";
}

function updateRoomCreateButtonLabel() {
  const creating = pendingRoomRequest?.event === "room:create";
  createBtn.textContent = creating ? "⏳" : "➕";
  const label = creating ? "Creating room..." : "Create room";
  createBtn.title = label;
  createBtn.setAttribute("aria-label", label);
}

function updateRoomActionButtons() {
  const initializing = isSemanticRoomInitializing();
  const busy = Boolean(pendingRoomRequest) || Boolean(pendingLogoutRequest) || Boolean(pendingAccessKeyRecovery) || initializing;
  const importingAccessKey = Boolean(pendingRoomRequest?.accessKeyEntry) || Boolean(pendingAccessKeyRecovery);
  playerNameModeBtn.disabled = importingAccessKey;
  playerAccessKeyModeBtn.disabled = importingAccessKey;
  accessKeyInput.readOnly = importingAccessKey;
  playerNameForm.querySelector('button[type="submit"]').disabled = importingAccessKey;
  logoutBtn.disabled = busy;
  const available = socket.connected && roomSessionReady && Boolean(roomId) && !busy;
  const inLobby = currentRoomState?.status === "lobby";
  const players = currentRoomState?.players || [];
  const gameMeta = cachedGameList?.find((game) => game.game_id === currentGameType);
  const maxPlayers = currentRoomState?.max_players ?? gameMeta?.max_players;
  const reason = getRoomStartReason();
  const startBtn = document.getElementById("startBtn");
  const starting = pendingRoomRequest?.event === "room:start" || initializing;
  startBtn.disabled = !available || Boolean(reason);
  startBtn.textContent = starting ? "⏳ Starting" : "▶️ Start";
  const startLabel = starting ? "Starting..." : reason || "Start Game";
  startBtn.title = startLabel;
  startBtn.setAttribute("aria-label", startLabel);
  const readyBtn = document.getElementById("readyBtn");
  const me = players.find((player) => player.player_id === playerId);
  const isReady = Boolean(me && me.ready);
  readyBtn.disabled = !available || !inLobby;
  readyBtn.classList.toggle("room-icon-btn-active", isReady);
  readyBtn.setAttribute("aria-pressed", isReady.toString());
  const readyLabel = pendingRoomRequest?.event === "room:ready" ? "Updating..." : isReady ? "Ready (click to unready)" : "Ready";
  readyBtn.title = readyLabel;
  readyBtn.setAttribute("aria-label", readyLabel);
  const addBotBtn = document.getElementById("addBotBtn");
  addBotBtn.disabled = !available || !inLobby || !Number.isFinite(maxPlayers) || players.length >= maxPlayers;
  addBotBtn.textContent = pendingRoomRequest?.event === "room:add_bot" ? "Adding..." : "Add Bot";
  removeBotBtn.disabled = !available || !inLobby || !players.some((player) => player.is_bot);
  leaveBtn.disabled = !roomId || busy;
  reopenBtn.disabled = !available || !["in_game", "game_over"].includes(currentRoomState?.status)
    || (currentRoomState?.game_type === "the_crew" && currentRoomState.host_player_id !== playerId);
  autoSaveToggle.disabled = !available || Boolean(currentRoomState?.auto_save);
  createBtn.disabled = busy;
  updateRoomCreateButtonLabel();
  document.querySelectorAll("#createRoomModal .game-item, #forestShuffleEnglishBtn, #forestShuffleChineseBtn, [data-catan-starfarers-setup], #theCrewSetupCreate, #guandanSetupCreateBtn")
    .forEach((button) => { button.disabled = busy; });
  roomActionStatus.textContent = hasRoomGameStarted() ? "" : roomFeedbackMessage || (inLobby ? reason || "Ready to start." : "");
  roomActionStatus.classList.toggle("room-feedback-error", !hasRoomGameStarted() && roomFeedbackIsError);
  createRoomStatus.textContent = roomFeedbackMessage;
  createRoomStatus.classList.toggle("room-feedback-error", roomFeedbackIsError);
  updateGameReconnectButton();
  if (typeof syncTheCrewRoomControls === "function") syncTheCrewRoomControls();
  // Configuration controls are room mutations too. Preserve their normal
  // disabled state and restore it after this room's preparation completes.
  document.querySelectorAll("#gameConfigSection input, #gameConfigSection select, #gameConfigSection button").forEach((control) => {
    if (initializing && control.dataset.semanticStartupDisabled == null) {
      control.dataset.semanticStartupDisabled = String(control.disabled);
      control.disabled = true;
    } else if (!initializing && control.dataset.semanticStartupDisabled != null) {
      control.disabled = control.dataset.semanticStartupDisabled === "true";
      delete control.dataset.semanticStartupDisabled;
    }
  });
  // Seat controls are rebuilt by room:state; retain their boundary-disabled
  // state while temporarily locking preparation for every connected player.
  playersList.querySelectorAll(".player-controls button").forEach((button) => {
    if (initializing && button.dataset.semanticStartupDisabled == null) {
      button.dataset.semanticStartupDisabled = String(button.disabled);
      button.disabled = true;
    } else if (!initializing && button.dataset.semanticStartupDisabled != null) {
      button.disabled = button.dataset.semanticStartupDisabled === "true";
      delete button.dataset.semanticStartupDisabled;
    }
  });
  if (typeof syncSemanticGuessInitialization === "function") syncSemanticGuessInitialization();
}

function ensureRoomConnection(requiresRoom = true) {
  if (pendingLogoutRequest || pendingAccessKeyRecovery) return false;
  if (!socket.connected) {
    setRoomFeedback("Connection lost. Reconnecting... Please try again when connected.", true);
    socket.connect();
    return false;
  }
  if (requiresRoom && (!roomId || !roomSessionReady)) {
    setRoomFeedback(roomId ? "Reconnect to the room before playing." : "Create or join a room first.", true);
    return false;
  }
  return !pendingRoomRequest;
}

function finishRoomRequest() {
  pendingRoomRequest = null;
  updateRoomActionButtons();
}

function sendRoomRequest(event, payload, message, requiresRoom = true) {
  if (!ensureRoomConnection(requiresRoom)) return false;
  if (["room:create", "room:join", "room:reconnect"].includes(event)) roomLogoutRequested = false;
  if (isSemanticRoomInitializing() && ["room:start", "room:reopen", "room:ready", "room:add_bot", "room:remove_bot", "room:move_seat"].includes(event)) return false;
  const request = { event, roomId: payload.room_id };
  pendingRoomRequest = request;
  setRoomFeedback(message);
  // Do not buffer room mutations while offline or replay them after reconnect.
  socket.timeout(ROOM_REQUEST_TIMEOUT).emit(event, payload, (error) => {
    if (pendingRoomRequest !== request) return;
    // Once the server has acknowledged preparation through progress, the
    // ordinary room request deadline must not interrupt a deliberately slow
    // start. Completion, error, or disconnect clears the request instead.
    if (error && ["room:start", "room:reopen"].includes(request.event) &&
        request.roomId === currentRoomState?.room_id && isSemanticRoomInitializing()) {
      setRoomFeedback("Preparing game. Progress is shown on the game board.");
      return;
    }
    finishRoomRequest();
    if (error) {
      roomSessionReady = false;
      setRoomFeedback("No response from the server. Reconnect to check the room before trying again.", true);
      if (request.accessKeyEntry && !playerNameModal.classList.contains("hidden")) {
        showRoomEntryError(accessKeyInput, playerNameError, "No response from the server. Try reconnecting again.");
      }
    } else {
      setRoomFeedback();
    }
  });
  return true;
}

function getPlayerName() {
  return playerName;
}

function setCreateGameRowVisible(visible) {
  if (!createGameRow) {
    return;
  }
  createGameRow.classList.toggle("hidden", !visible);
  createGameRow.setAttribute("aria-hidden", (!visible).toString());
}

function showCreateGamePicker() {
  if (!gameSelect || !createGameRow) {
    return;
  }
  setCreateGameRowVisible(true);
  gameSelect.value = "";
  requestAnimationFrame(() => {
    if (typeof gameSelect.showPicker === "function") {
      gameSelect.showPicker();
    } else {
      gameSelect.focus();
    }
  });
}

function updateAutoSaveRow() {
  const showRow =
    currentRoomState &&
    (currentRoomState.status === "lobby" ||
      currentRoomState.status === "in_game" ||
      currentRoomState.status === "game_over");
  if (autoSaveRow) {
    autoSaveRow.classList.toggle("hidden", !showRow);
    autoSaveRow.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (autoSaveToggle) {
    const autoSaveEnabled = Boolean(currentRoomState && currentRoomState.auto_save);
    autoSaveToggle.checked = autoSaveEnabled;
    autoSaveToggle.disabled = !showRow || autoSaveEnabled;
  }
}

function updateReopenButton() {
  if (!reopenBtn) {
    return;
  }
  const showButton =
    currentRoomState && (currentRoomState.status === "in_game" || currentRoomState.status === "game_over")
    && (!["sea_salt_paper", "coup", "faraway", "kingdomino", "castle_combo", "flower_fields", "harmonies", "dead_mans_draw", "cascadia", "pergola", "muffin_time", "russian_roulette"].includes(currentRoomState.game_type)
      || currentRoomState.status === "game_over");
  reopenBtn.classList.toggle("hidden", !showButton);
  reopenBtn.setAttribute("aria-hidden", (!showButton).toString());
  const theCrew = currentRoomState?.game_type === "the_crew";
  const reopenLabel = theCrew ? "Restart" : "Reopen";
  reopenBtn.textContent = theCrew ? "🔁" : "↩️";
  reopenBtn.title = reopenLabel;
  reopenBtn.setAttribute("aria-label", reopenLabel);
  reopenBtn.disabled = !showButton || (theCrew && currentRoomState.host_player_id !== playerId);
}

function closeLeaveConfirmModal(restoreFocus = true) {
  setModalVisible(leaveConfirmModal, false);
  const returnFocus = leaveConfirmReturnFocus;
  pendingLeaveRoomId = null;
  leaveConfirmReturnFocus = null;
  if (restoreFocus && returnFocus && typeof returnFocus.focus === "function") {
    returnFocus.focus();
  }
}

function openLeaveConfirmModal() {
  if (!roomId) return;
  pendingLeaveRoomId = roomId;
  leaveConfirmReturnFocus = document.activeElement;
  setModalVisible(leaveConfirmModal, true);
  leaveConfirmCancelBtn.focus();
}

function closeReopenConfirmModal(restoreFocus = true) {
  setModalVisible(reopenConfirmModal, false);
  const returnFocus = reopenConfirmReturnFocus;
  pendingReopenRoomId = null;
  reopenConfirmReturnFocus = null;
  if (restoreFocus && returnFocus && document.contains(returnFocus)) {
    returnFocus.focus();
  }
}

function openReopenConfirmModal(activeRoomId, returnFocus) {
  pendingReopenRoomId = activeRoomId;
  reopenConfirmReturnFocus = returnFocus || reopenBtn;
  setModalVisible(reopenConfirmModal, true);
  if (reopenConfirmBtn) {
    requestAnimationFrame(() => reopenConfirmBtn.focus());
  }
}

function emitRoomReopen(activeRoomId) {
  if (!activeRoomId) {
    log("Not in a room");
    return;
  }
  sendRoomRequest("room:reopen", { room_id: activeRoomId }, "Reopening room...");
}

function requestRoomReopen(event) {
  const activeRoomId = roomId || (currentRoomState && currentRoomState.room_id);
  if (!activeRoomId || !currentRoomState) {
    log("Not in a room");
    return;
  }
  if (currentRoomState.game_type === "the_crew") {
    if (typeof openTheCrewMissionPicker === "function") openTheCrewMissionPicker("restart");
    return;
  }
  if (currentRoomState.status === "game_over") {
    emitRoomReopen(activeRoomId);
    return;
  }
  openReopenConfirmModal(activeRoomId, event && event.currentTarget);
}

function updateRoomControlsDock() {
  if (!roomControlsPanel) {
    return;
  }
  const isCollapsed = roomControlsPanel.classList.contains("collapsed");
  const desktopDock = isDesktopRoomControlsDock();
  const drawerOpen = roomControlsDockQuery.matches && !isCollapsed;
  const desktopPopover = desktopDock && !isCollapsed;
  const shouldCloseDesktopDrawer = desktopDock && isCollapsed;
  document.body.classList.add("room-controls-docked");
  document.body.classList.toggle("room-controls-drawer-open", drawerOpen);
  document.body.classList.toggle("room-controls-drawer-closed", shouldCloseDesktopDrawer);
  document.body.classList.toggle("room-controls-desktop-popover", desktopPopover);
  syncRoomControlsLayer();
  if (desktopDock) applyRoomControlsDockPosition(roomControlsDockSide);
  if (document.body.classList.contains("settings-open")) document.querySelector(".container").inert = !desktopDock;
  roomControlsToggleBtn.setAttribute("aria-expanded", (!isCollapsed).toString());
  roomControlsToggleBtn.setAttribute("aria-label", isCollapsed ? "Open Room Controls" : "Hide Room Controls");
  roomControlsToggleBtn.title = isCollapsed ? "Open Room Controls" : "Hide Room Controls";
  roomControlsMain.inert = drawerOpen;
  if (drawerOpen || desktopPopover) {
    roomControlsPanel.setAttribute("role", "dialog");
    roomControlsPanel.setAttribute("aria-modal", "true");
    if (drawerOpen && (roomControlsMain.contains(document.activeElement) || document.activeElement === roomControlsToggleBtn)) {
      roomControlsCollapseBtn.focus({ preventScroll: true });
    }
  } else {
    roomControlsPanel.removeAttribute("role");
    roomControlsPanel.removeAttribute("aria-modal");
    if (document.activeElement === roomControlsCollapseBtn) {
      roomControlsToggleBtn.focus({ preventScroll: true });
    }
  }
  if (roomControlsDockQuery.matches) {
    // Reserve only the top bar, so opening the drawer never shifts the game.
    const header = roomControlsPanel.querySelector(":scope > .panel-header");
    const style = getComputedStyle(roomControlsPanel);
    const height = header.getBoundingClientRect().height +
      parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) +
      parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    document.documentElement.style.setProperty("--room-controls-bar-height", `${height}px`);
  } else {
    document.documentElement.style.removeProperty("--room-controls-bar-height");
  }
}

function restoreRoomControlsExplainButton() {
  if (!roomControlsExplainButton) {
    return;
  }
  roomControlsExplainButton.classList.remove("room-controls-mobile-explain");
  if (roomControlsExplainAnchor && roomControlsExplainAnchor.parentNode) {
    roomControlsExplainAnchor.parentNode.insertBefore(roomControlsExplainButton, roomControlsExplainAnchor);
    roomControlsExplainAnchor.remove();
  } else {
    roomControlsExplainButton.remove();
  }
  roomControlsExplainButton = null;
  roomControlsExplainAnchor = null;
}

function roomControlsExplainSourceIsVisible() {
  if (!roomControlsExplainButton || !roomControlsExplainAnchor) {
    return false;
  }
  const sourceContainer = roomControlsExplainAnchor.parentElement;
  return (
    sourceContainer &&
    sourceContainer.getClientRects().length > 0 &&
    !roomControlsExplainButton.hidden &&
    !roomControlsExplainButton.classList.contains("hidden")
  );
}

function syncRoomControlsExplainButton() {
  const shouldDockExplain = roomControlsDockQuery.matches ||
    roomControlsPanel?.classList.contains("collapsed") ||
    document.body.classList.contains("room-controls-desktop-popover");
  if (!mobileExplainSlot || !shouldDockExplain) {
    restoreRoomControlsExplainButton();
    updateRoomControlsDock();
    return;
  }
  if (roomControlsExplainSourceIsVisible()) {
    updateRoomControlsDock();
    return;
  }

  restoreRoomControlsExplainButton();
  const explainButton = Array.from(
    document.querySelectorAll('.game-panel button[id$="ExplainBtn"]')
  ).find((button) => (
    !button.hidden &&
    !button.classList.contains("hidden") &&
    button.getClientRects().length > 0
  ));
  if (explainButton && explainButton.parentNode) {
    if (!explainButton.getAttribute("aria-label")) explainButton.setAttribute("aria-label", "Explain");
    if (!explainButton.title) explainButton.title = "Explain";
    roomControlsExplainAnchor = document.createComment("mobile Explain button anchor");
    explainButton.parentNode.insertBefore(roomControlsExplainAnchor, explainButton);
    explainButton.classList.add("room-controls-mobile-explain");
    mobileExplainSlot.appendChild(explainButton);
    roomControlsExplainButton = explainButton;
  }
  updateRoomControlsDock();
}

function setRoomControlsCollapsed(collapsed, { auto = false } = {}) {
  if (!roomControlsPanel) {
    return;
  }
  const restoreFocus = collapsed && roomControlsPanel.contains(document.activeElement);
  roomControlsPanel.classList.toggle("collapsed", collapsed);
  if (roomControlsToggleBtn) {
    roomControlsToggleBtn.textContent = collapsed ? "Show RC" : "Hide";
    roomControlsToggleBtn.setAttribute("aria-expanded", (!collapsed).toString());
  }
  roomControlsAutoCollapsed = auto && collapsed;
  updateRoomControlsDock();
  syncRoomControlsExplainButton();
  if (restoreFocus) roomControlsToggleBtn.focus({ preventScroll: true });
}

function updateRoomControlsForStatus(status) {
  if (!["in_game", "game_over"].includes(status)) hideRoomFeedbackTooltip();
  if (!roomControlsPanel) {
    return;
  }
  const isInGame = status === "in_game";
  roomControlsPanel.classList.toggle("compact", isInGame);
  if (isInGame && !roomControlsGameActive) {
    setRoomFeedback();
    const wasCollapsed = roomControlsPanel.classList.contains("collapsed");
    if (!wasCollapsed) {
      setRoomControlsCollapsed(true, { auto: true });
    }
  }
  if (!isInGame && roomControlsGameActive) {
    if (roomControlsAutoCollapsed) {
      setRoomControlsCollapsed(false, { auto: true });
    }
    roomControlsAutoCollapsed = false;
  }
  roomControlsGameActive = isInGame;
  updateRoomControlsDock();
}

function requestRoomList(credentials = null) {
  if (!socket.connected) return Promise.resolve(null);
  const requestId = ++roomListRequestSequence;
  return new Promise(resolve => {
    const request = { socketId: socket.id, storeAuth: credentials === null };
    request.complete = data => {
      clearTimeout(request.timer);
      roomListRequests.delete(requestId);
      resolve(data);
    };
    request.timer = setTimeout(() => request.complete(null), ROOM_REQUEST_TIMEOUT);
    roomListRequests.set(requestId, request);
    socket.emit("room:list", {
      credentials: normalizeRoomAuthMap(credentials ?? (roomLogoutRequested ? {} : loadRoomAuthMap())),
      request_id: requestId,
    });
  });
}

function cancelRoomListRequests() {
  for (const request of roomListRequests.values()) request.complete(null);
}

function requestLoadList() {
  if (loadList) {
    loadList.innerHTML = "";
  }
  if (loadEmpty) {
    loadEmpty.textContent = "Loading saves...";
    loadEmpty.classList.remove("hidden");
  }
  if (loadAutoSaveToggle) {
    loadAutoSaveToggle.checked = false;
  }
  openLoadModal();
  socket.emit("room:load_list", {});
}

function getRoomSummary(roomId) {
  if (!roomId || !Array.isArray(currentRoomList)) {
    return null;
  }
  return currentRoomList.find((room) => room.room_id === roomId) || null;
}

function attemptJoinRoom(rid, options = { readyAfterJoin: autoReadyToggle.checked }) {
  const name = getPlayerName();
  if (!rid) {
    log("Room ID required");
    return;
  }
  const auth = getRoomAuth(rid);
  if (auth?.player_id && auth?.reconnect_token) {
    attemptReconnect(rid, auth, options);
    return;
  }
  if (!name) {
    requirePlayerName(() => attemptJoinRoom(rid, options), "", rid);
    return;
  }
  const summary = getRoomSummary(rid);
  const sourceRoomId =
    summary && typeof summary.source_room_id === "string" ? summary.source_room_id.trim() : "";
  if (summary && sourceRoomId) {
    requestSeatClaim(summary.room_id, sourceRoomId, true);
    return;
  }
  if (options.readyAfterJoin) {
    pendingReadyAfterJoin = true;
    pendingReadyRoomId = rid;
  } else {
    pendingReadyAfterJoin = false;
    pendingReadyRoomId = null;
  }
  markPendingSeatClaim(rid, null);
  pendingJoinRequest = { rid, options };
  sendRoomRequest("room:join", { name, room_id: rid }, "Joining room...", false);
}

function attemptReconnect(rid, auth, options = {}) {
  if (!rid || !auth) {
    log("Reconnect info missing");
    return;
  }
  if (roomSessionReady && socket.connected && rid === roomId) {
    if (options.readyAfterJoin && currentRoomState?.status === "lobby") {
      sendRoomRequest("room:ready", { room_id: rid, ready: true }, "Updating ready status...");
    } else {
      setRoomFeedback("Connected to room.");
    }
    return;
  }
  if (sendRoomRequest("room:reconnect", {
    room_id: rid,
    player_id: auth.player_id,
    reconnect_token: auth.reconnect_token,
  }, "Reconnecting to room...", false)) {
    pendingReadyAfterJoin = Boolean(options.readyAfterJoin);
    pendingReadyRoomId = pendingReadyAfterJoin ? rid : null;
  }
}

function startCreateRoomFlow() {
  const name = getPlayerName();
  if (!name) {
    requirePlayerName(startCreateRoomFlow);
    return;
  }
  if (createRoomModal) {
    createRoomPending = true;
    openCreateRoomModal();
    return;
  }
  if (!gameSelect || !createGameRow) {
    createRoomForGame("cabo");
    return;
  }
  createRoomPending = true;
  showCreateGamePicker();
}

function renderRoomList(rooms) {
  if (!roomListEl) {
    return;
  }
  currentRoomList = Array.isArray(rooms) ? rooms : [];
  roomListEl.innerHTML = "";
  if (!rooms || !rooms.length) {
    roomListEl.textContent = "No rooms";
    return;
  }
  rooms.forEach((room) => {
    const wrapper = document.createElement("div");
    wrapper.className = "room-item";
    wrapper.dataset.roomId = room.room_id || "";

    const header = document.createElement("div");
    header.className = "room-item-header";
    const title = document.createElement("div");
    title.textContent = room.room_id || "-";
    const meta = document.createElement("div");
    meta.className = "room-item-meta";
    const maxPlayers = Number.isFinite(room.max_players) ? room.max_players : null;
    const count = `${room.player_count || 0}/${maxPlayers !== null ? maxPlayers : "-"}`;
    meta.textContent = `${room.game_type || "-"} · ${count}`;
    const status = document.createElement("div");
    status.className = "room-pill";
    status.textContent = room.status || "-";
    header.appendChild(title);
    header.appendChild(meta);
    header.appendChild(status);

    const players = document.createElement("div");
    players.className = "room-item-players";
    (room.players || []).forEach((player) => {
      const pill = document.createElement("span");
      pill.className = "room-pill";
      if (!player.connected) {
        pill.classList.add("offline");
      }
      const suffix = player.is_bot ? " (bot)" : "";
      pill.textContent = `${player.name || "?"}${suffix}`;
      players.appendChild(pill);
    });

    const actions = document.createElement("div");
    actions.className = "room-item-actions";
    const auth = getRoomAuth(room.room_id);
    const isLoaded = Boolean(room.source_room_id);
    const canReconnect = auth && auth.player_id && auth.reconnect_token;
    const claimableSeats = (room.players || []).filter(
      (player) => !player.is_bot && !(player.seat_claimed || player.connected),
    );
    const joinDisabled = !canReconnect && (isLoaded
      ? claimableSeats.length === 0
      : room.status !== "lobby" || (maxPlayers !== null && (room.player_count || 0) >= maxPlayers));
    const joinBtn = document.createElement("button");
    joinBtn.type = "button";
    joinBtn.className = "room-enter-btn";
    joinBtn.textContent = "Enter";
    joinBtn.title = canReconnect ? "Reconnect to room" : isLoaded ? "Choose a seat in this room" : "Join room";
    joinBtn.disabled = joinDisabled;
    joinBtn.addEventListener("click", () => {
      attemptJoinRoom(room.room_id);
    });
    actions.appendChild(joinBtn);

    const memoriesBtn = document.createElement("button");
    memoriesBtn.type = "button";
    memoriesBtn.className = "room-memories-btn";
    memoriesBtn.textContent = "📜";
    const memoriesAvailable = Boolean(room.supports_memories) && room.status !== "lobby";
    const memoriesLabel = !room.supports_memories
      ? "Memories not supported for this game"
      : room.status === "lobby"
        ? "Memories available once the game starts"
        : "Download Memories";
    memoriesBtn.disabled = !memoriesAvailable;
    memoriesBtn.title = memoriesLabel;
    memoriesBtn.setAttribute("aria-label", memoriesLabel);
    memoriesBtn.addEventListener("click", () => {
      downloadMemoriesFile(room.room_id, memoriesBtn);
    });
    actions.appendChild(memoriesBtn);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "room-delete-btn";
    deleteBtn.textContent = "🗑️";
    deleteBtn.setAttribute("aria-label", "Delete room");
    deleteBtn.title = "Delete room";
    deleteBtn.addEventListener("click", () => {
      if (!room.room_id) {
        return;
      }
      const blockingPlayers = (room.players || []).filter((player) => !player.is_bot && player.connected);
      if (blockingPlayers.length) {
        const names = describeBlockingPlayers(blockingPlayers);
        const message = names ? `Still in room: ${names}` : "Room has human players";
        showRoomListBubble(wrapper, message);
        return;
      }
      socket.emit("room:delete", { room_id: room.room_id });
    });
    actions.appendChild(deleteBtn);

    wrapper.appendChild(header);
    if (isLoaded) {
      const source = document.createElement("div");
      source.className = "room-item-source";
      source.textContent = `Loaded from ${room.source_room_id}`;
      wrapper.appendChild(source);
    }
    if (players.childNodes.length) {
      wrapper.appendChild(players);
    }
    wrapper.appendChild(actions);
    roomListEl.appendChild(wrapper);
  });
}

function resetRoomState() {
  resetRoomTurnSound();
  hideRoomFeedbackTooltip();
  agentConfigureAttempt = "";
  closeAgentErrorModal(false);
  updateAgentRoomUi(null);
  roomSessionReady = false;
  pendingReadyAfterJoin = false;
  pendingReadyRoomId = null;
  closeLeaveConfirmModal(false);
  closeReopenConfirmModal(false);
  roomId = null;
  currentRoomState = null;
  currentGameType = null;
  lastGameStatePayload = null;
  roomIdLabel.textContent = "-";
  roomStatus.textContent = "-";
  gameTypeLabel.textContent = "-";
  if (forestShuffleRoomLanguageRow) {
    forestShuffleRoomLanguageRow.classList.add("hidden");
  }
  if (forestShuffleRoomLanguage) {
    forestShuffleRoomLanguage.textContent = "-";
  }
  if (catanStarfarersRoomSetupRow) {
    catanStarfarersRoomSetupRow.classList.add("hidden");
  }
  if (catanStarfarersRoomSetup) {
    catanStarfarersRoomSetup.textContent = "-";
  }
  if (catanStarfarersRoomLanguage) {
    catanStarfarersRoomLanguage.textContent = "-";
  }
  playersList.innerHTML = "";
  if (typeof clearArkNovaState === "function") {
    clearArkNovaState();
  }
  if (typeof clearMindTheLinesState === "function") clearMindTheLinesState();
  if (typeof window.clearGetOnBoardState === "function") window.clearGetOnBoardState();
  if (typeof clearCaboState === "function") clearCaboState();
  if (typeof clearCascadiaState === "function") clearCascadiaState();
  if (typeof clearFlip7State === "function") clearFlip7State();
  if (typeof clearHotStreakState === "function") {
    clearHotStreakState();
  }
  if (typeof clearPoisonState === "function") {
    clearPoisonState();
  }
  if (typeof clearBohnanzaDiceState === "function") {
    clearBohnanzaDiceState();
  }
  if (typeof clearWriggleRouletteState === "function") {
    clearWriggleRouletteState();
  }
  if (typeof clearCatanStarfarersState === "function") {
    clearCatanStarfarersState();
  }
  if (typeof clearTakeTimeState === "function") clearTakeTimeState();
  if (typeof clearEternalDecksState === "function") clearEternalDecksState();
  if (typeof clearPonziSchemeState === "function") clearPonziSchemeState();
  if (typeof clearRedDoorsState === "function") clearRedDoorsState();
  if (typeof clearCryptidState === "function") clearCryptidState();
  if (typeof clearSpiritIslandState === "function") clearSpiritIslandState();
  if (typeof clearTerraNovaState === "function") clearTerraNovaState();
  if (typeof clearBoomerangAustraliaState === "function") clearBoomerangAustraliaState();
  if (typeof clearBombBustersState === "function") {
    clearBombBustersState();
  }
  if (typeof clearYahtzeeState === "function") clearYahtzeeState();
  if (typeof clearAcquireState === "function") {
    clearAcquireState();
  }
  if (typeof clearLostCodeState === "function") {
    clearLostCodeState();
  }
  if (typeof clearCriminalDanceState === "function") {
    clearCriminalDanceState();
  }
  if (typeof clearIstanbulState === "function") clearIstanbulState();
  if (typeof clearGaiaProjectState === "function") {
    clearGaiaProjectState();
  }
  if (typeof clearGoldRushState === "function") clearGoldRushState();
  if (typeof clearIncanGoldState === "function") clearIncanGoldState();
  if (typeof clearCelestiaState === "function") {
    clearCelestiaState();
  }
  if (typeof clearKobayakawaState === "function") clearKobayakawaState();
  if (typeof clearTucanoState === "function") {
    clearTucanoState();
  }
  if (typeof clearRaState === "function") {
    clearRaState();
  }
  if (typeof clearCenturyState === "function") {
    clearCenturyState();
  }
  if (typeof clearSkullState === "function") clearSkullState();
  if (typeof clearCatInBoxState === "function") clearCatInBoxState();
  if (typeof clearGangState === "function") clearGangState();
  if (typeof clearMismatchState === "function") clearMismatchState();
  if (typeof clearCompressState === "function") clearCompressState();
  if (typeof clearCoyoteState === "function") clearCoyoteState();
  if (typeof clearInAGroveState === "function") {
    clearInAGroveState();
  }
  if (typeof clearTuringMachineState === "function") {
    clearTuringMachineState();
  }
  if (typeof clearKronologicState === "function") {
    clearKronologicState();
  }
  if (typeof clearTactaState === "function") {
    clearTactaState();
  }
  if (typeof clearSubtextState === "function") {
    clearSubtextState();
  }
  if (typeof clearTexasHoldemState === "function") clearTexasHoldemState();
  if (typeof clearSixNimmtState === "function") clearSixNimmtState();
  if (typeof clearHalliState === "function") clearHalliState();
  if (typeof clearDecryptoState === "function") clearDecryptoState();
  if (typeof clearWavelengthState === "function") {
    clearWavelengthState();
  }
  if (typeof clearDumbQuestionsState === "function") {
    clearDumbQuestionsState();
  }
  if (typeof clearDrawGuessState === "function") clearDrawGuessState();
  if (typeof window.clearDuanzhangQuyiState === "function") window.clearDuanzhangQuyiState();
  if (typeof clearBlitzSketchState === "function") clearBlitzSketchState();
  if (typeof clearCyberState === "function") clearCyberState();
  if (typeof clearAidixitState === "function") clearAidixitState();
  if (typeof clearImpressionFlowerState === "function") clearImpressionFlowerState();
  if (typeof clearSplendorState === "function") clearSplendorState();
  if (typeof clearPointSaladState === "function") clearPointSaladState();
  if (typeof clearTrekkingState === "function") clearTrekkingState();
  if (typeof clearAbracaState === "function") clearAbracaState();
  if (typeof clearBlokusState === "function") clearBlokusState();
  if (typeof clearPatchworkState === "function") {
    clearPatchworkState();
  }
  if (typeof clearProjectLState === "function") clearProjectLState();
  if (typeof clearCarcassonneState === "function") clearCarcassonneState();
  if (typeof clearFangNiaoState === "function") clearFangNiaoState();
  setGamePanelVisibility(null);
  if (typeof updateDrawGuessLanguageRow === "function") updateDrawGuessLanguageRow();
  if (typeof window.updateDuanzhangQuyiConfigRow === "function") window.updateDuanzhangQuyiConfigRow();
  if (typeof updateCyberPicturesConfigRow === "function") updateCyberPicturesConfigRow();
  if (typeof updateDecryptoPackRow === "function") updateDecryptoPackRow();
  if (typeof updateDecryptoBotRow === "function") updateDecryptoBotRow();
  if (typeof updateAidixitDeckRow === "function") updateAidixitDeckRow();
  if (typeof updateHalliConfigRow === "function") updateHalliConfigRow();
  updateGoldRushConfigRow();
  updateAzulSintraConfigRow();
  updateBombBustersConfigRow();
  if (typeof updateTakeTimeConfigRow === "function") updateTakeTimeConfigRow();
  if (typeof updateEternalDecksConfigRow === "function") updateEternalDecksConfigRow();
  if (typeof updateHiveConfigRow === "function") updateHiveConfigRow();
  if (typeof updatePonziSchemeConfigRow === "function") updatePonziSchemeConfigRow();
  if (typeof updateCryptidConfigRow === "function") updateCryptidConfigRow();
  if (typeof updateBoomerangAustraliaConfigUI === "function") updateBoomerangAustraliaConfigUI();
  if (typeof updateCatSundayConfigUI === "function") updateCatSundayConfigUI();
  if (typeof updateTurnTheTideConfigUI === "function") updateTurnTheTideConfigUI();
  if (typeof window.updateBattleshipConfigUI === "function") window.updateBattleshipConfigUI();
  if (typeof window.updateGetOnBoardConfigUI === "function") window.updateGetOnBoardConfigUI();
  if (typeof window.updateFormulaDConfigUI === "function") window.updateFormulaDConfigUI();
  if (typeof updatePackStackConfigUI === "function") updatePackStackConfigUI();
  if (typeof updateInAGroveConfigRow === "function") updateInAGroveConfigRow();
  if (typeof updateWordSyncConfigRow === "function") updateWordSyncConfigRow();
  if (typeof updateYahtzeeConfigRow === "function") updateYahtzeeConfigRow();
  if (typeof updateArkNovaConfigRow === "function") updateArkNovaConfigRow();
  if (typeof updateHanabiConfigRow === "function") updateHanabiConfigRow();
  updateTexasHoldemConfigRow();
  updateMismatchConfigRow();
  if (typeof updateGangConfigRow === "function") updateGangConfigRow();
  if (typeof updateWordDecodeConfigRow === "function") {
    updateWordDecodeConfigRow();
  }
  if (typeof updateImpressionConfigRow === "function") updateImpressionConfigRow();
  if (typeof updateBlitzSketchConfigRow === "function") updateBlitzSketchConfigRow();
  if (typeof updateTuringMachineConfigRow === "function") {
    updateTuringMachineConfigRow();
  }
  if (typeof updateKronologicConfigRow === "function") {
    updateKronologicConfigRow();
  }
  if (typeof updateLostCodeConfigRow === "function") {
    updateLostCodeConfigRow();
  }
  if (typeof updateCriminalDanceConfigRow === "function") {
    updateCriminalDanceConfigRow();
  }
  if (typeof updateGuandanConfigRow === "function") {
    updateGuandanConfigRow();
  }
  if (typeof updateTactaConfigRow === "function") {
    updateTactaConfigRow();
  }
  if (typeof updateSubtextConfigRow === "function") {
    updateSubtextConfigRow();
  }
  if (typeof updateWarChestConfigRow === "function") updateWarChestConfigRow();
  if (typeof window.updateOnitamaConfigRow === "function") window.updateOnitamaConfigRow();
  if (typeof updateEvergreenConfigUI === "function") updateEvergreenConfigUI();
  if (typeof window.updateFromageConfigUI === "function") window.updateFromageConfigUI();
  updateAutoSaveRow();
  updateReopenButton();
  if (typeof drawGuessLanguageSelect !== "undefined" && drawGuessLanguageSelect) {
    drawGuessLanguageSelect.value = "zh";
  }
  if (typeof drawGuessGuessMethodSelect !== "undefined" && drawGuessGuessMethodSelect) {
    drawGuessGuessMethodSelect.value = "normal";
  }
  if (typeof blitzSketchDrawTimeSelect !== "undefined" && blitzSketchDrawTimeSelect) {
    blitzSketchDrawTimeSelect.value = "3";
  }
  if (typeof drawGuessAnswerLengthToggle !== "undefined" && drawGuessAnswerLengthToggle) {
    drawGuessAnswerLengthToggle.checked = false;
  }
  if (typeof cyberPicturesDuplicateToggle !== "undefined" && cyberPicturesDuplicateToggle) {
    cyberPicturesDuplicateToggle.checked = false;
  }
  if (typeof cyberPicturesDisabledTools !== "undefined") cyberPicturesDisabledTools = new Set();
  if (typeof decryptoBotSelect !== "undefined" && decryptoBotSelect) {
    decryptoBotSelect.value = "native";
  }
  if (typeof decryptoBotStrategyId !== "undefined") decryptoBotStrategyId = "native";
  if (typeof decryptoBotClueSelect !== "undefined" && decryptoBotClueSelect) {
    decryptoBotClueSelect.value = "0.5";
  }
  if (typeof decryptoBotClueDirectness !== "undefined") decryptoBotClueDirectness = 0.5;
  if (typeof halliDeckSelect !== "undefined" && halliDeckSelect) {
    halliDeckSelect.value = "base";
  }
  if (goldRushModeSelect) {
    goldRushModeSelect.value = "hand";
  }
  if (bombBustersPresetSelect) {
    bombBustersPresetSelect.value = "standard_practice";
  }
  if (typeof hanabiFinalRoundToggle !== "undefined" && hanabiFinalRoundToggle) {
    hanabiFinalRoundToggle.checked = false;
  }
  if (mismatchSliderCount) {
    mismatchSliderCount.value = "3";
  }
  if (typeof gangModeSelect !== "undefined" && gangModeSelect) {
    gangModeSelect.value = "normal";
  }
  if (typeof gangTimeSelect !== "undefined" && gangTimeSelect) {
    gangTimeSelect.value = "0";
  }
  if (typeof wordDecodeGuessTimeSelect !== "undefined" && wordDecodeGuessTimeSelect) {
    wordDecodeGuessTimeSelect.value = "0";
  }
  if (typeof impressionVoteToggle !== "undefined" && impressionVoteToggle) {
    impressionVoteToggle.checked = false;
  }
  if (typeof turingMachineModeSelect !== "undefined" && turingMachineModeSelect) {
    turingMachineModeSelect.value = "simple";
  }
  if (typeof turingMachineSourceSelect !== "undefined" && turingMachineSourceSelect) {
    turingMachineSourceSelect.value = "random";
  }
  if (typeof turingMachineDifficultySelect !== "undefined" && turingMachineDifficultySelect) {
    turingMachineDifficultySelect.value = "standard";
  }
  if (typeof populateTuringMachinePresetSelect === "function") {
    populateTuringMachinePresetSelect();
  }
  if (typeof turingMachinePresetSelect !== "undefined" && turingMachinePresetSelect) {
    turingMachinePresetSelect.value = "relay-standard-01";
  }
  if (typeof turingMachineSeedInput !== "undefined" && turingMachineSeedInput) {
    turingMachineSeedInput.value = "";
  }
  if (typeof lostCodeModeSelect !== "undefined" && lostCodeModeSelect) {
    lostCodeModeSelect.value = "standard";
  }
  if (typeof lostCodeShortcutToggle !== "undefined" && lostCodeShortcutToggle) {
    lostCodeShortcutToggle.checked = false;
  }
  if (typeof lostCodeCurseToggle !== "undefined" && lostCodeCurseToggle) {
    lostCodeCurseToggle.checked = false;
  }
  if (typeof criminalDanceDetectiveRuleSelect !== "undefined" && criminalDanceDetectiveRuleSelect) {
    criminalDanceDetectiveRuleSelect.value = "hand_leq_3";
  }
  if (typeof criminalDanceDogFailSelect !== "undefined" && criminalDanceDogFailSelect) {
    criminalDanceDogFailSelect.value = "discard";
  }
  if (typeof criminalDanceBoyToggle !== "undefined" && criminalDanceBoyToggle) {
    criminalDanceBoyToggle.checked = true;
  }
  if (typeof criminalDanceChiefToggle !== "undefined" && criminalDanceChiefToggle) {
    criminalDanceChiefToggle.checked = false;
  }
  if (typeof criminalDanceScoringToggle !== "undefined" && criminalDanceScoringToggle) {
    criminalDanceScoringToggle.checked = true;
  }
  if (typeof criminalDanceBoyVisibilitySelect !== "undefined" && criminalDanceBoyVisibilitySelect) {
    criminalDanceBoyVisibilitySelect.value = "boy_knows_criminal";
  }
  if (typeof resetGuandanRoomConfig === "function") {
    resetGuandanRoomConfig();
  }
  if (typeof updateTuringMachineConfigRowsFromSource === "function") {
    updateTuringMachineConfigRowsFromSource();
  }
  if (typeof resetKronologicRoomConfig === "function") {
    resetKronologicRoomConfig();
  }
  createRoomPending = false;
  setCreateGameRowVisible(false);
  updateRoomControlsForStatus(null);
  updateGameReconnectButton();
  updateRoomActionButtons();
}

socket.on("connect", () => {
  recordRoomConnectionEvent("connected");
  roomSessionReady = false;
  finishRoomRequest();
  const connectionId = socket.id;
  const rid = roomId || readRoomStorage(LAST_ROOM_ID_KEY);
  requestRoomList().then(() => {
    if (roomLogoutRequested || socket.id !== connectionId || !socket.connected
        || roomSessionReady || pendingRoomRequest || pendingAccessKeyRecovery || (roomId && roomId !== rid)) return;
    const auth = rid ? getRoomAuth(rid) : null;
    if (auth?.player_id && auth?.reconnect_token) {
      attemptReconnect(rid, auth);
    } else {
      setRoomFeedback("Connected. Select a game to create a room.");
    }
  });
});

socket.on("connect_error", (error) => {
  recordRoomConnectionEvent("connect_error", error.message);
  roomSessionReady = false;
  finishRoomRequest();
  setRoomFeedback("Cannot connect to the server. Retrying...", true);
});

socket.on("system:info", (data) => {
  if (roomLogoutRequested) return;
  if (data.player_id) {
    playerId = data.player_id;
  }
  if (data.reconnect_token && data.room_id && data.player_id) {
    const importedAccessKey = pendingRoomRequest?.accessKeyEntry;
    if (importedAccessKey) {
      saveRoomAuthMap({ ...loadRoomAuthMap(), ...importedAccessKey.rooms });
    }
    roomSessionReady = true;
    pendingJoinRequest = null;
    const nameValue = data.name || getPlayerName();
    setRoomAuth(data.room_id, {
      player_id: data.player_id,
      reconnect_token: data.reconnect_token,
      name: nameValue,
    });
    closeCreateRoomModal();
    finishRoomRequest();
    if (importedAccessKey) {
      closeRoomEntryModal(playerNameModal);
      closeRoomEntryModal(joinRoomModal);
    }
    renderRoomList(currentRoomList);
    requestRoomList();
    setRoomFeedback();
    // The room snapshot arrives before identity, so refresh the player's controls.
    if (currentRoomState) renderRoomState(currentRoomState);
    if (currentRoomState) updateAgentRoomUi(currentRoomState);
    // Reconnect sends game:state before this identity event. Replay it now so an
    // enabled turn alert can announce the current turn after a mobile wake-up.
    if (lastGameStatePayload) updateRoomTurnSound(lastGameStatePayload);
  }
  if (data.message && data.message !== "connected") {
    setConnectionInfo(data.message);
    log(data.message);
  }
});

// ---- Capture and reuse every game's setup choices ----
let pendingCreateSettingsIntent = null;
let pendingStartSettingsIntent = null;
let restoredCreateGameId = null;
const createdRoomSettings = new Map();
const touchedConfigRooms = new Set();
const lobbySettingsRestore = { roomId: null, attempts: 0, done: false };
let lobbySettingsRestoreTimer = null;
const CONFIG_CONTROL_SUFFIX = /(select|toggle|input|checkbox|box|choice|option|dropdown|field|value|picker|switch|settings?)$/i;

function cloneSettingsPayload(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

function settingsValuesEqual(left, right) {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => settingsValuesEqual(item, right[index]));
  }
  if (isPlainSettingsObject(left) && isPlainSettingsObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return leftKeys.length === rightKeys.length && leftKeys.every((key) =>
      Object.prototype.hasOwnProperty.call(right, key) && settingsValuesEqual(left[key], right[key]));
  }
  return false;
}

// Rooms created from Select Game reuse the stored setup; a setup picked in a
// create dialog wins over the stored one.
function applySavedSettingsToCreatePayload(payload) {
  const gameId = payload && payload.game_type;
  if (!isFavoriteGameId(gameId)) return null;
  if (payload.config !== undefined && payload.config !== null) return null;
  const saved = getSavedGameConfig(gameId);
  if (!saved) return null;
  payload.config = saved;
  return saved;
}

function interceptRoomConfigEmit(event, payload) {
  if (!isPlainSettingsObject(payload)) return;
  if (event === "room:create") {
    const gameId = typeof payload.game_type === "string" ? payload.game_type : "";
    const restored = Boolean(gameId) && restoredCreateGameId === gameId;
    if (restored) restoredCreateGameId = null;
    pendingStartSettingsIntent = null;
    pendingCreateSettingsIntent = {
      gameId,
      config: isPlainSettingsObject(payload.config) ? cloneSettingsPayload(payload.config) : null,
      previousRoomId: roomId || null,
      restored,
    };
  } else if (isGameStartEvent(event)) {
    pendingStartSettingsIntent = {
      roomId: typeof payload.room_id === "string" && payload.room_id ? payload.room_id : (roomId || null),
      config: isPlainSettingsObject(payload.config) ? cloneSettingsPayload(payload.config) : null,
    };
  }
}

function isGameStartEvent(event) {
  return event === "room:start" || event === "the_crew:restart";
}

// Wrapping the instance covers socket.emit(...) and socket.timeout(...).emit(...).
const emitRoomEvent = socket.emit.bind(socket);
socket.emit = function (event, ...args) {
  if (event === "room:create" || isGameStartEvent(event)) interceptRoomConfigEmit(event, args[0]);
  return emitRoomEvent(event, ...args);
};

function commitRoomSettingsFromState(state) {
  if (!isPlainSettingsObject(state) || !state.room_id || !state.game_type) return;
  if (pendingCreateSettingsIntent && state.room_id !== pendingCreateSettingsIntent.previousRoomId
      && state.game_type === pendingCreateSettingsIntent.gameId) {
    createdRoomSettings.set(state.room_id, {
      gameId: state.game_type,
      config: pendingCreateSettingsIntent.config,
    });
    if (createdRoomSettings.size > 50) createdRoomSettings.delete(createdRoomSettings.keys().next().value);
    pendingCreateSettingsIntent = null;
  }
  if (state.status !== "in_game" || !pendingStartSettingsIntent) return;
  if (pendingStartSettingsIntent.roomId && pendingStartSettingsIntent.roomId !== state.room_id) return;
  const created = createdRoomSettings.get(state.room_id);
  rememberGameSettings(state.game_type, {
    ...(created && isPlainSettingsObject(created.config) ? created.config : {}),
    ...(isPlainSettingsObject(pendingStartSettingsIntent.config) ? pendingStartSettingsIntent.config : {}),
  });
  pendingStartSettingsIntent = null;
}

function retryRoomCreateWithoutSavedSettings(failedRequest, message) {
  const intent = pendingCreateSettingsIntent;
  if (failedRequest?.event !== "room:create" || !intent || !intent.restored) return false;
  if (!/^config(\.|)/i.test(String(message || ""))) return false;
  // The stored setup no longer matches this game's schema; drop it and retry once.
  forgetGameSettings(intent.gameId);
  pendingCreateSettingsIntent = null;
  createRoomForGame(intent.gameId);
  setRoomFeedback("Your saved setup for this game was out of date, so the room was created with defaults.");
  return true;
}

function normalizeSettingsToken(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getVisibleGameConfigControls() {
  const section = document.getElementById("gameConfigSection");
  if (!section) return [];
  return [...section.querySelectorAll("input, select, textarea")].filter((control) => {
    if (!control.id || ["hidden", "radio", "file", "button", "submit", "reset"].includes(control.type)) return false;
    if (control.closest("#roomAgentConfigBox")) return false;
    for (let node = control; node && node !== section; node = node.parentElement) {
      if (node.classList.contains("hidden") || node.getAttribute("aria-hidden") === "true") return false;
    }
    return true;
  });
}

function findConfigControlForKey(key, controls) {
  const keyToken = normalizeSettingsToken(key);
  if (keyToken.length < 3) return null;
  const matches = controls.filter((control) => {
    if (control.dataset.configKey) return control.dataset.configKey === key;
    let core = normalizeSettingsToken(control.id);
    if (!core) return false;
    for (let pass = 0; pass < 2; pass += 1) {
      const stripped = core.replace(CONFIG_CONTROL_SUFFIX, "");
      if (stripped === core) break;
      core = stripped;
    }
    return core === keyToken || core.endsWith(keyToken);
  });
  return matches.length === 1 ? matches[0] : null;
}

function resolveConfigControlPairs(config, controls) {
  const byControl = new Map();
  for (const [key, value] of Object.entries(config)) {
    const control = findConfigControlForKey(key, controls);
    if (!control) continue;
    byControl.set(control, byControl.has(control) ? null : { value });
  }
  return [...byControl.entries()].filter(([, pair]) => pair);
}

function applyConfigValueToControl(control, value) {
  if (control.disabled || control.readOnly) return false;
  if (control instanceof HTMLInputElement && control.type === "checkbox") {
    if (typeof value !== "boolean") return false;
    if (control.checked === value) return true;
    control.checked = value;
  } else if (control instanceof HTMLSelectElement) {
    const next = String(value);
    if (![...control.options].some((option) => option.value === next)) return false;
    if (control.value === next) return true;
    control.value = next;
  } else if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    if (typeof value !== "string" && typeof value !== "number") return false;
    const next = String(value);
    if (control.value === next) return true;
    control.value = next;
  } else {
    return false;
  }
  control.dispatchEvent(new Event("input", { bubbles: true }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

// Games whose config card does not mirror room.game_config still show the
// stored setup: unambiguous, enabled controls are filled once per room entry.
function restoreSavedSettingsIntoLobby(state) {
  if (!state || state.status !== "lobby" || !state.room_id || !state.game_type) return 0;
  if (touchedConfigRooms.has(state.room_id)) return 0;
  const saved = getSavedGameConfig(state.game_type);
  if (!saved) return 0;
  const roomConfig = isPlainSettingsObject(state.game_config) ? state.game_config : {};
  if (!Object.entries(saved).every(([key, value]) => settingsValuesEqual(roomConfig[key], value))) return 0;
  let applied = 0;
  for (const [control, { value }] of resolveConfigControlPairs(saved, getVisibleGameConfigControls())) {
    if (applyConfigValueToControl(control, value)) applied += 1;
  }
  return applied;
}

function scheduleLobbySettingsRestore(state) {
  if (!state || state.status !== "lobby" || !state.room_id) return;
  if (lobbySettingsRestore.roomId !== state.room_id) {
    lobbySettingsRestore.roomId = state.room_id;
    lobbySettingsRestore.attempts = 0;
    lobbySettingsRestore.done = false;
  }
  if (lobbySettingsRestore.done || lobbySettingsRestore.attempts >= 3) return;
  lobbySettingsRestore.attempts += 1;
  const targetRoomId = state.room_id;
  window.clearTimeout(lobbySettingsRestoreTimer);
  lobbySettingsRestoreTimer = window.setTimeout(() => {
    if (lobbySettingsRestore.roomId !== targetRoomId) return;
    const latest = currentRoomState && currentRoomState.room_id === targetRoomId ? currentRoomState : state;
    if (restoreSavedSettingsIntoLobby(latest) > 0) lobbySettingsRestore.done = true;
  }, 0);
}

function markRoomConfigTouched(event) {
  if (!event.isTrusted || !roomId) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const section = document.getElementById("gameConfigSection");
  if (!section || !section.contains(target) || !target.closest("input, select, textarea, button, label")) return;
  touchedConfigRooms.add(roomId);
  if (touchedConfigRooms.size > 50) touchedConfigRooms.delete(touchedConfigRooms.values().next().value);
}
document.addEventListener("pointerdown", markRoomConfigTouched, { capture: true, passive: true });
document.addEventListener("keydown", markRoomConfigTouched, { capture: true, passive: true });
document.addEventListener("input", markRoomConfigTouched, { capture: true, passive: true });
document.addEventListener("change", markRoomConfigTouched, { capture: true, passive: true });

if (typeof window.ensureGameAssets === "function") {
  const loadGameAssets = window.ensureGameAssets;
  window.ensureGameAssets = function (gameType) {
    const request = loadGameAssets(gameType);
    Promise.resolve(request).then(() => {
      if (currentRoomState && currentRoomState.game_type === gameType) scheduleLobbySettingsRestore(currentRoomState);
    }).catch(() => {});
    return request;
  };
}

window.obgGameSettings = {
  get: getSavedGameConfig,
  forget: forgetGameSettings,
};

socket.on("system:error", (data) => {
  if (roomLogoutRequested) return;
  const failedRequest = pendingRoomRequest;
  finishRoomRequest();
  if (retryRoomCreateWithoutSavedSettings(failedRequest, data.message)) return;
  if (failedRequest?.event === "room:create") pendingCreateSettingsIntent = null;
  if (failedRequest && isGameStartEvent(failedRequest.event)) pendingStartSettingsIntent = null;
  if (failedRequest?.accessKeyEntry) {
    if (["room not found", "player not found", "invalid reconnect token"].includes(data.message)) {
      delete failedRequest.accessKeyEntry.rooms[failedRequest.roomId];
      if (failedRequest.accessKeyEntry.roomIds.length) {
        reconnectImportedRoom(failedRequest.accessKeyEntry);
        return;
      }
    }
    const message = data.message === "room not found"
      ? "None of your saved rooms are available. A previous room no longer exists."
      : "Could not restore your saved seats. Check your access key and try again.";
    showRoomEntryError(accessKeyInput, playerNameError, message);
    setRoomFeedback(message, true);
    return;
  }
  if (failedRequest?.event === "room:reconnect" &&
      ["room not found", "player not found", "invalid reconnect token"].includes(data.message)) {
    clearRoomAuth(failedRequest.roomId);
    renderRoomList(currentRoomList);
    if (!roomId || roomId === failedRequest.roomId) {
      removeRoomStorage(LAST_ROOM_ID_KEY);
      resetRoomState();
    }
  }
  const joinRequest = pendingJoinRequest;
  pendingJoinRequest = null;
  if (joinRequest && ["name already in use", "player offline (use reconnect)"].includes(data.message)) {
    const auth = getRoomAuth(joinRequest.rid);
    if (data.message === "player offline (use reconnect)" && auth && auth.player_id && auth.reconnect_token) {
      attemptReconnect(joinRequest.rid, auth);
    } else {
      requirePlayerName(
        () => attemptJoinRoom(joinRequest.rid, joinRequest.options),
        "That name is already taken in this room. Choose another name.",
        joinRequest.rid,
      );
    }
  }
  setRoomFeedback(`Error: ${data.message}`, true);
});

socket.on("room:session_replaced", () => {
  resetRoomTurnSound();
  roomSessionReady = false;
  finishRoomRequest();
  setRoomFeedback("This room is open in another connection. Use Reconnect to return here.", true);
});

socket.on("room:logged_out", completeRoomLogout);

socket.on("room:state", (state) => {
  if (roomLogoutRequested) return;
  if (state.room_id !== roomId || state.game_type !== currentGameType || state.status !== "in_game") {
    resetRoomTurnSound();
  }
  const wasInitializing = state.room_id === currentRoomState?.room_id && isSemanticRoomInitializing();
  renderRoomState(state);
  commitRoomSettingsFromState(state);
  scheduleLobbySettingsRestore(state);
  updateAgentRoomUi(state);
  if (!wasInitializing && isSemanticRoomInitializing()) {
    setRoomControlsCollapsed(true, { auto: true });
  }
  if (state?.room_id && state.status === "in_game" && !state.initialization) {
    recordRecentGame(state.game_type);
  }
  if (pendingRoomRequest?.roomId === state.room_id &&
      ["room:start", "room:reopen"].includes(pendingRoomRequest.event) &&
      (state.status === "in_game" && !state.initialization || wasInitializing && !state.initialization)) {
    finishRoomRequest();
    setRoomFeedback();
  }
});

socket.on("agent:error", (data) => {
  if (!data || roomLogoutRequested) return;
  if (data.room_id && roomId && data.room_id !== roomId) return;
  openAgentErrorModal(data);
});

socket.on("game:initialization", (data) => {
  if (!currentRoomState || data?.game_type !== "semantic_guess" || data.room_id !== currentRoomState.room_id ||
      currentRoomState.game_type !== "semantic_guess") return;
  // Keep the same snapshot object: the game asset loader can still replay it
  // after loading, including the most recent progress received in the meantime.
  const wasInitializing = isSemanticRoomInitializing();
  currentRoomState.initialization = data.initialization || null;
  if (!wasInitializing && data.initialization) setRoomControlsCollapsed(true, { auto: true });
  if (!data.initialization && pendingRoomRequest?.roomId === data.room_id &&
      ["room:start", "room:reopen"].includes(pendingRoomRequest.event)) {
    finishRoomRequest();
    setRoomFeedback();
  } else {
    updateRoomActionButtons();
  }
});

socket.on("room:list", (data) => {
  if (data?.request_id != null) {
    const request = roomListRequests.get(data.request_id);
    if (!request) return;
    if (!socket.connected || request.socketId !== socket.id) {
      request.complete(null);
      return;
    }
    if (request.storeAuth && !roomLogoutRequested) {
      const recovered = normalizeRoomAuthMap(data.room_auth);
      if (Object.keys(recovered).length) saveRoomAuthMap({ ...loadRoomAuthMap(), ...recovered });
      updateGameReconnectButton();
    }
    request.complete(data);
  }
  renderRoomList((data || {}).rooms || []);
});

socket.on("room:list_update", (data) => {
  renderRoomList((data || {}).rooms || []);
  if (!roomLogoutRequested && (roomSessionReady || Object.keys(loadRoomAuthMap()).length)) requestRoomList();
});

socket.on("room:load_list", (data) => {
  renderLoadList((data || {}).saves || []);
  openLoadModal();
});

socket.on("room:load_result", (data) => {
  if (!data || !data.ok) {
    const message = data && data.message ? String(data.message) : "Load failed";
    log(message);
    return;
  }
  closeLoadModal();
  rememberAgentRestoreToken(data.room_id, data.agent_restore_token);
  log(`Loaded save into room: ${data.room_id}`);
});

socket.on("room:seat_list", (data) => {
  if (!data || !data.room_id) {
    return;
  }
  if (pendingSeatClaimRoomId && pendingSeatClaimRoomId !== data.room_id) {
    return;
  }
  if (!pendingSeatClaimRoomId) {
    return;
  }
  pendingSeatClaimRoomId = data.room_id;
  pendingSeatClaimSourceId = data.source_room_id || null;
  if (seatClaimNameHint) {
    const name = getPlayerName();
    seatClaimNameHint.textContent = name ? `Using name: ${name}` : "Set your name to claim a seat.";
  }
  if (seatClaimRoomLabel) {
    const sourceLabel = data.source_room_id ? `Loaded from ${data.source_room_id}` : "Loaded room";
    seatClaimRoomLabel.textContent = `Room ${data.room_id} · ${sourceLabel}`;
  }
  setModalVisible(seatClaimModal, true);
  renderSeatList(data);
});

socket.on("room:claim_result", (data) => {
  if (roomLogoutRequested) return;
  if (!data || !data.ok) {
    const message = data && data.message ? String(data.message) : "Seat claim failed";
    log(message);
    return;
  }
  if (data.player_id) {
    playerId = data.player_id;
  }
  closeSeatClaimModal();
});

socket.on("room:delete_result", (data) => {
  if (!data || data.ok) {
    return;
  }
  const messageFromServer = data.message ? String(data.message).trim() : "";
  const blocking = describeBlockingPlayers(data.blocking_players || []);
  const message = blocking
    ? `Still in room: ${blocking}`
    : messageFromServer || "Room could not be deleted";
  const wrapper = findRoomListItem(data.room_id);
  if (wrapper) {
    showRoomListBubble(wrapper, message);
  } else if (message) {
    log(message);
  }
});

socket.on("room:cleanup_empty_result", (data) => {
  cleanupEmptyRoomsBtn.disabled = false;
  const count = data && data.deleted_count;
  const message = data && data.ok
    ? (count ? `Cleared ${count} empty room${count === 1 ? "" : "s"}.` : "No empty rooms to clear.")
    : ((data && data.message) || "Could not clear empty rooms.");
  setConnectionInfo(message);
  log(message);
});

socket.on("game:state", (data) => {
  if (roomLogoutRequested) return;
  lastGameStatePayload = data;
  updateRoomTurnSound(data);
  renderGameState(data);
});

socket.on("game:bot_progress", (data) => {
  if (!data || !lastGameStatePayload) {
    return;
  }
  if (data.room_id !== lastGameStatePayload.room_id || data.game_type !== lastGameStatePayload.game_type) {
    return;
  }
  lastGameStatePayload.bot_status = data.bot_status || null;
  if (data.state_version != null) {
    lastGameStatePayload.state_version = data.state_version;
  }
  if (currentGameType === "guandan" && typeof renderGuandanBotProgress === "function") {
    renderGuandanBotProgress(data.bot_status || null);
  }
});

// UI actions

playerName = loadStoredName().trim();
updateRoomControlsName();
updateGameReconnectButton();
if (isDesktopRoomControlsDock() && roomControlsPanel && !roomControlsPanel.classList.contains("collapsed")) {
  roomControlsPanel.classList.add("collapsed");
  roomControlsToggleBtn.textContent = "Show RC";
}
updateRoomControlsDock();
syncRoomControlsExplainButton();

playerNameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!accessKeyInput.disabled) {
    reconnectWithAccessKey();
    return;
  }
  const name = nameInput.value.trim();
  if (!name) {
    showRoomEntryError(nameInput, playerNameError, "Enter your name to continue.");
    return;
  }
  const action = pendingPlayerNameAction;
  saveStoredName(name);
  closeRoomEntryModal(playerNameModal);
  if (action) {
    action();
  }
});

playerNameModeBtn.addEventListener("click", () => setPlayerEntryMode(false));
playerAccessKeyModeBtn.addEventListener("click", () => setPlayerEntryMode(true));

joinRoomForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const rid = roomIdInput.value.trim().toLowerCase();
  if (!rid) {
    showRoomEntryError(roomIdInput, joinRoomError, "Enter a room ID to continue.");
    return;
  }
  closeRoomEntryModal(joinRoomModal);
  attemptJoinRoom(rid);
});

[
  [joinRoomModal, "joinRoomCancelBtn"],
  [playerNameModal, "playerNameCancelBtn"],
  [logoutModal, "logoutCancelBtn"],
].forEach(([modal, cancelId]) => {
  document.getElementById(cancelId).addEventListener("click", () => closeRoomEntryModal(modal));
  modal.addEventListener("click", (event) => {
    if (event.target === modal) {
      closeRoomEntryModal(modal);
    }
  });
});

if (logoutBtn) {
  logoutBtn.addEventListener("click", openLogoutModal);
}

logoutConfirmBtn.addEventListener("click", () => performLogout());
logoutCopyBtn.addEventListener("click", copyAccessKeyAndLogout);

if (gameReconnectBtn) {
  gameReconnectBtn.addEventListener("click", () => {
    const reconnectRoomId = getQuickReconnectRoomId();
    const auth = reconnectRoomId ? getRoomAuth(reconnectRoomId) : null;
    attemptReconnect(reconnectRoomId, auth);
  });
}

if (createBtn) {
  createBtn.addEventListener("click", () => {
    startCreateRoomFlow();
  });
}

if (gameSelect) {
  gameSelect.addEventListener("change", () => {
    if (!createRoomPending) {
      return;
    }
    const gameType = gameSelect.value;
    if (!gameType) {
      return;
    }
    createRoomPending = false;
    setCreateGameRowVisible(false);
    createRoomForGame(gameType);
  });
}

document.getElementById("joinBtn").addEventListener("click", () => {
  openRoomEntryModal(joinRoomModal, roomIdInput, joinRoomError);
});

cleanupEmptyRoomsBtn.addEventListener("click", () => {
  if (!socket.connected) {
    setConnectionInfo("Connect to the server before clearing rooms.");
    return;
  }
  cleanupEmptyRoomsBtn.disabled = true;
  socket.emit("room:cleanup_empty", {});
});

socket.on("disconnect", (reason) => {
  cancelRoomListRequests();
  if ((pendingAccessKeyRecovery || pendingRoomRequest?.accessKeyEntry) && !playerNameModal.classList.contains("hidden")) {
    showRoomEntryError(accessKeyInput, playerNameError, "Connection lost. Try reconnecting when the server is available.");
  }
  pendingAccessKeyRecovery = null;
  resetRoomTurnSound();
  recordRoomConnectionEvent("disconnected", reason);
  roomSessionReady = false;
  finishRoomRequest();
  pendingJoinRequest = null;
  cleanupEmptyRoomsBtn.disabled = false;
  if (!roomLogoutRequested) setRoomFeedback("Connection lost. Reconnecting...");
});

function recordRoomConnectionEvent(event, reason = "") {
  const entry = {
    time: new Date().toISOString(), event, reason,
    transport: socket.io.engine?.transport?.name || null,
    visibility: document.visibilityState,
    online: navigator.onLine,
  };
  roomConnectionLog.push(entry);
  if (roomConnectionLog.length > 30) roomConnectionLog.shift();
  log(`Connection: ${event}${reason ? ` (${reason})` : ""} · ${entry.visibility} · ${entry.transport || "connecting"}`);
}

if (refreshRoomsBtn) {
  refreshRoomsBtn.addEventListener("click", () => {
    requestRoomList();
  });
}

if (loadBtn) {
  loadBtn.addEventListener("click", () => {
    requestLoadList();
  });
}

if (loadModalCloseBtn) {
  loadModalCloseBtn.addEventListener("click", () => {
    closeLoadModal();
  });
}

if (createRoomModalCloseBtn) {
  createRoomModalCloseBtn.addEventListener("click", () => {
    closeCreateRoomModal();
  });
}

if (forestShuffleLanguageBackBtn) {
  forestShuffleLanguageBackBtn.addEventListener("click", () => {
    showCreateRoomGameStep();
    const forestShuffleItem = gameListEl
      ? gameListEl.querySelector('[data-game-id="forest_shuffle"]')
      : null;
    if (forestShuffleItem) {
      forestShuffleItem.focus();
    }
  });
}

if (forestShuffleEnglishBtn) {
  forestShuffleEnglishBtn.addEventListener("click", () => {
    createRoomForGame("forest_shuffle", { language: "en" });
  });
}

if (forestShuffleChineseBtn) {
  forestShuffleChineseBtn.addEventListener("click", () => {
    createRoomForGame("forest_shuffle", { language: "zh" });
  });
}

if (catanStarfarersSetupBackBtn) {
  catanStarfarersSetupBackBtn.addEventListener("click", () => {
    showCreateRoomGameStep();
    const item = gameListEl ? gameListEl.querySelector('[data-game-id="catan_starfarers"]') : null;
    if (item) item.focus();
  });
}

catanStarfarersLanguageButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setCatanStarfarersSetupLanguage(button.dataset.catanStarfarersLanguage);
    const firstSetupButton = catanStarfarersSetupButtons && catanStarfarersSetupButtons[0];
    if (firstSetupButton) firstSetupButton.focus();
  });
});

catanStarfarersSetupButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (!catanStarfarersSelectedLanguage) return;
    const setupMode = button.dataset.catanStarfarersSetup || "beginner";
    createRoomForGame("catan_starfarers", {
      setup_mode: setupMode,
      language: catanStarfarersSelectedLanguage,
    });
  });
});

if (gameSearchInput) {
  gameSearchInput.addEventListener("input", () => {
    applyGameFilters();
  });
}

if (playerCountFilter) {
  playerCountFilter.addEventListener("change", () => {
    saveStoredGameFilters();
    applyGameFilters();
  });
}

function syncGameFilterCount() {
  const count = Number(Boolean(playerCountFilter.value)) + Number(favoriteGamesFilter.checked) + selectedGameTagIds.size;
  gameFilterCount.textContent = count ? String(count) : "";
  gameFilterCount.classList.toggle("hidden", !count);
  gameFilterDetails.querySelector("summary").setAttribute("aria-label", count ? `Filters, ${count} active` : "Filters");
}

favoriteGamesFilter.addEventListener("change", () => {
  saveStoredGameFilters();
  applyGameFilters();
});
document.addEventListener("click", (event) => {
  if (gameFilterDetails.open && !gameFilterDetails.contains(event.target)) gameFilterDetails.open = false;
});

if (gameSortSelect) {
  gameSortSelect.addEventListener("change", () => {
    saveStoredGameSort(gameSortSelect.value);
    applyGameFilters();
  });
}

if (gameSortReverse) {
  gameSortReverse.addEventListener("change", () => {
    saveStoredGameSort(getGameSortKey());
    applyGameFilters();
  });
}

if (seatClaimCloseBtn) {
  seatClaimCloseBtn.addEventListener("click", () => {
    closeSeatClaimModal();
  });
}

if (createRoomModal) {
  createRoomModal.addEventListener("click", (event) => {
    if (event.target === createRoomModal) {
      closeCreateRoomModal();
    }
  });
}

if (reopenConfirmCancelBtn) {
  reopenConfirmCancelBtn.addEventListener("click", () => {
    closeReopenConfirmModal();
  });
}

if (reopenConfirmBtn) {
  reopenConfirmBtn.addEventListener("click", () => {
    const targetRoomId = pendingReopenRoomId;
    const activeRoomId = roomId || (currentRoomState && currentRoomState.room_id);
    closeReopenConfirmModal(false);
    if (!targetRoomId || targetRoomId !== activeRoomId) {
      log("Room changed before reopen confirmation");
      return;
    }
    emitRoomReopen(targetRoomId);
  });
}

if (reopenConfirmModal) {
  reopenConfirmModal.addEventListener("click", (event) => {
    if (event.target === reopenConfirmModal) {
      closeReopenConfirmModal();
    }
  });
}

leaveConfirmCancelBtn.addEventListener("click", () => closeLeaveConfirmModal());
leaveConfirmModal.addEventListener("click", (event) => {
  if (event.target === leaveConfirmModal) closeLeaveConfirmModal();
});
leaveConfirmBtn.addEventListener("click", () => {
  const targetRoomId = pendingLeaveRoomId;
  closeLeaveConfirmModal(false);
  if (!targetRoomId || targetRoomId !== roomId) {
    log("Room changed before leave confirmation");
    return;
  }
  if (socket.connected) socket.emit("room:leave", { room_id: targetRoomId });
  removeRoomStorage(LAST_ROOM_ID_KEY);
  resetRoomState();
  setRoomFeedback("Left room.");
  closeSeatClaimModal();
  createBtn.focus();
  log("Left room");
});

document.addEventListener("keydown", (event) => {
  if (!agentErrorModal.classList.contains("hidden")) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeAgentErrorModal();
    } else if (event.key === "Tab") {
      event.preventDefault();
      agentErrorModalCloseBtn.focus();
    }
    return;
  }
  if (!leaveConfirmModal.classList.contains("hidden")) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeLeaveConfirmModal();
    } else if (event.key === "Tab") {
      event.preventDefault();
      const focusCancel = event.shiftKey
        ? document.activeElement !== leaveConfirmCancelBtn
        : document.activeElement === leaveConfirmBtn;
      (focusCancel ? leaveConfirmCancelBtn : leaveConfirmBtn).focus();
    }
    return;
  }
  if (!settingsModal.classList.contains("hidden")) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeSettingsModal();
    } else if (event.key === "Tab") {
      const controls = [...settingsModal.querySelectorAll("input:not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled)")]
        .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!settingsModal.contains(document.activeElement) || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    }
    return;
  }
  const entryModal = [logoutModal, playerNameModal, joinRoomModal].find((modal) => !modal.classList.contains("hidden"));
  if (entryModal) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeRoomEntryModal(entryModal);
    } else if (event.key === "Tab") {
      const controls = entryModal.querySelectorAll("input:not(:disabled), button:not(:disabled)");
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    return;
  }
  if (event.key !== "Escape") {
    return;
  }
  if (reopenConfirmModal && !reopenConfirmModal.classList.contains("hidden")) {
    event.preventDefault();
    event.stopImmediatePropagation();
    closeReopenConfirmModal();
    return;
  }
  if (!createRoomModal || createRoomModal.classList.contains("hidden")) {
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  if (gameFilterDetails.open) {
    gameFilterDetails.open = false;
    gameFilterDetails.querySelector("summary").focus({ preventScroll: true });
    return;
  }
  closeCreateRoomModal();
  if (createBtn) {
    createBtn.focus();
  }
}, true);

document.getElementById("readyBtn").addEventListener("click", () => {
  let nextReady = true;
  if (currentRoomState && playerId) {
    const me = currentRoomState.players.find((p) => p.player_id === playerId);
    if (me) {
      nextReady = !me.ready;
    }
  }
  sendRoomRequest("room:ready", { room_id: roomId, ready: nextReady }, "Updating ready status...");
});

document.getElementById("startBtn").addEventListener("click", () => {
  emitRoomStart();
});

if (reopenBtn) {
  reopenBtn.addEventListener("click", requestRoomReopen);
}

document.getElementById("addBotBtn").addEventListener("click", () => {
  sendRoomRequest("room:add_bot", { room_id: roomId }, "Adding bot...");
});

if (autoSaveToggle) {
  autoSaveToggle.addEventListener("change", () => {
    if (!roomId) {
      log("Not in a room");
      autoSaveToggle.checked = false;
      return;
    }
    sendRoomRequest("room:auto_save", { room_id: roomId, auto_save: autoSaveToggle.checked }, "Updating auto save...");
  });
}

if (removeBotBtn) {
  removeBotBtn.addEventListener("click", () => {
    if (!roomId) {
      log("Not in a room");
      return;
    }
    sendRoomRequest("room:remove_bot", { room_id: roomId }, "Removing bot...");
  });
}

if (leaveBtn) {
  leaveBtn.addEventListener("click", openLeaveConfirmModal);
}

// Game panels may be inserted after the room controls have initialized.
document.addEventListener("click", (event) => {
  const btn = event.target.closest?.(".collapse-btn");
  const panel = btn?.closest(".panel");
  if (!panel) return;
  if (panel === roomControlsPanel) {
    setRoomControlsCollapsed(!panel.classList.contains("collapsed"));
    return;
  }
  const collapsed = panel.classList.toggle("collapsed");
  btn.textContent = collapsed ? "Show" : "Hide";
  btn.setAttribute("aria-expanded", (!collapsed).toString());
});

if (roomControlsPanel) {
  roomControlsPanel.addEventListener("click", (event) => {
    if (!roomControlsSuppressClick) return;
    roomControlsSuppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

roomControlsBackdrop.addEventListener("click", () => {
  setRoomControlsCollapsed(true);
});

roomControlsCollapseBtn.addEventListener("click", () => {
  setRoomControlsCollapsed(true);
});

// Explain needs access to the game immediately, even when used from the drawer.
mobileExplainSlot.addEventListener("click", (event) => {
  if (roomControlsDockQuery.matches && event.target.closest("button")) {
    setRoomControlsCollapsed(true);
  }
});

document.addEventListener("keydown", (event) => {
  if (!document.body.classList.contains("room-controls-drawer-open") || event.defaultPrevented) return;
  const overlayOpen = Array.from(document.querySelectorAll('.modal, dialog[open], [role="dialog"], .log-panel'))
    .some((element) => element !== roomControlsPanel && element.getClientRects().length > 0);
  if (overlayOpen) return;
  if (event.key === "Escape") {
    event.preventDefault();
    setRoomControlsCollapsed(true);
  } else if (event.key === "Tab") {
    const controls = Array.from(roomControlsPanel.querySelectorAll('button, input, select, textarea, a[href], [tabindex]'))
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length > 0);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!roomControlsPanel.contains(document.activeElement) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      first?.focus();
    }
  }
});

gameListRetryBtn.addEventListener("click", applyGameFilters);
restoreStoredGameFilters();
updateRoomActionButtons();
// Start once at page load; filtering and opening the picker share this request.
fetchGameList().catch(() => {});

if (roomControlsPanel) {
  // The whole compact dock is the drag surface. Movement is observed on the
  // window until the threshold is crossed, so a simple button click keeps its
  // native target while a real drag can leave the tiny dock immediately.
  roomControlsPanel.addEventListener("pointerdown", startRoomControlsDrag);
}

window.addEventListener("pointermove", moveRoomControlsDrag);
window.addEventListener("pointerup", (event) => finishRoomControlsDrag(event));
window.addEventListener("pointercancel", (event) => finishRoomControlsDrag(event, false));

if (roomControlsDragHandle) {
  roomControlsDragHandle.addEventListener("click", () => {
    if (!isDesktopRoomControlsDock()) {
      setRoomControlsCollapsed(!roomControlsPanel.classList.contains("collapsed"));
    }
  });
  roomControlsDragHandle.addEventListener("keydown", (event) => {
    const sideByKey = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "top", ArrowDown: "bottom" };
    const side = sideByKey[event.key];
    if (!side) return;
    event.preventDefault();
    applyRoomControlsDockSide(side, true);
    updateRoomControlsDock();
  });
}

roomControlsDockQuery.addEventListener?.("change", () => {
  finishRoomControlsDrag(null, false);
  updateRoomControlsDock();
  syncRoomControlsExplainButton();
});

window.addEventListener("resize", () => {
  finishRoomControlsDrag(null, false);
  syncRoomControlsExplainButton();
});
window.addEventListener("blur", () => finishRoomControlsDrag(null, false));
const roomControlsResizeObserver = new ResizeObserver(updateRoomControlsDock);
roomControlsResizeObserver.observe(roomControlsPanel);
roomControlsResizeObserver.observe(roomControlsPanel.querySelector(":scope > .panel-header"));

new MutationObserver((records) => {
  let changed = roomControlsModalStack.some((dialog) => !dialog.isConnected || !dialog.matches(":modal"));
  for (const record of records) {
    if (record.type !== "attributes" || record.target.tagName !== "DIALOG") continue;
    const dialog = record.target;
    roomControlsModalStack = roomControlsModalStack.filter((element) => element !== dialog);
    if (dialog.matches(":modal")) roomControlsModalStack.push(dialog);
    changed = true;
  }
  if (changed && isDesktopRoomControlsDock()) {
    syncRoomControlsLayer(true);
    applyRoomControlsDockPosition(roomControlsDockSide);
  }
}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });

// Manual popovers such as game tooltips can enter the top layer after RC.
document.addEventListener("toggle", (event) => {
  if (event.target === roomControlsLayer || !event.target.hasAttribute?.("popover")) return;
  if (event.newState === "open" && isDesktopRoomControlsDock()) syncRoomControlsLayer(true);
}, true);

if (logCloseBtn) {
  logCloseBtn.addEventListener("click", () => {
    setLogPanelVisible(false);
  });
}

if (logOpenBtn) {
  logOpenBtn.addEventListener("click", () => {
    setLogPanelVisible(true);
  });
}

if (copyStateBtn) {
  copyStateBtn.addEventListener("click", () => {
    copyGameStateSnapshot();
  });
}

if (copyActLogBtn) {
  copyActLogBtn.addEventListener("click", () => {
    copyActionLogSnapshot();
  });
}

document.addEventListener("keydown", (event) => {
  if (!logPanel) {
    return;
  }
  if (event.key === "Escape") {
    if (!logPanel.classList.contains("hidden")) {
      event.preventDefault();
      setLogPanelVisible(false);
    }
    return;
  }
  if (event.key.toLowerCase() !== "l") {
    return;
  }
  if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }
  if (event.repeat || isTypingTarget(event.target)) {
    return;
  }
  toggleLogPanel();
});
