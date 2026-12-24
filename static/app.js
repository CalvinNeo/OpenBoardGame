
const fangNiaoPanel = document.getElementById("fangNiaoPanel");
const arkNovaPanel = document.getElementById("arkNovaPanel");
const carcassonnePanel = document.getElementById("carcassonnePanel");
const azulPanel = document.getElementById("azulPanel");
const azulSintraConfigBox = document.getElementById("azulSintraConfigBox");
const azulSintraSideSelect = document.getElementById("azulSintraSideSelect");
const goldRushConfigBox = document.getElementById("goldRushConfigBox");
const goldRushModeRow = document.getElementById("goldRushModeRow");
const goldRushModeSelect = document.getElementById("goldRushModeSelect");
const wordSyncConfigBox = document.getElementById("wordSyncConfigBox");
const wordSyncModeSelect = document.getElementById("wordSyncModeSelect");
const citadelsConfigBox = document.getElementById("citadelsConfigBox");
const citadelsWinningCitySizeSelect = document.getElementById("citadelsWinningCitySizeSelect");
const texasHoldemConfigBox = document.getElementById("texasHoldemConfigBox");
const texasStartingChipsInput = document.getElementById("texasStartingChipsInput");
const texasSmallBlindInput = document.getElementById("texasSmallBlindInput");
const texasBigBlindInput = document.getElementById("texasBigBlindInput");
const mismatchConfigBox = document.getElementById("mismatchConfigBox");
const mismatchSliderCount = document.getElementById("mismatchSliderCount");
const caboPanel = document.getElementById("caboPanel");
const flip7Panel = document.getElementById("flip7Panel");
const hotStreakPanel = document.getElementById("hotStreakPanel");
const yahtzeePanel = document.getElementById("yahtzeePanel");
const acquirePanel = document.getElementById("acquirePanel");
const lostCodePanel = document.getElementById("lostCodePanel");
const criminalDancePanel = document.getElementById("criminalDancePanel");
const istanbulPanel = document.getElementById("istanbulPanel");
const goldRushPanel = document.getElementById("goldRushPanel");
const incanGoldPanel = document.getElementById("incanGoldPanel");
const celestiaPanel = document.getElementById("celestiaPanel");
const ageOfWarPanel = document.getElementById("ageOfWarPanel");
const kobayakawaPanel = document.getElementById("kobayakawaPanel");
const highSocietyPanel = document.getElementById("highSocietyPanel");
const poisonPanel = document.getElementById("poisonPanel");
const bohnanzaDicePanel = document.getElementById("bohnanzaDicePanel");
const emeraldSkullsPanel = document.getElementById("emeraldSkullsPanel");
const wriggleRoulettePanel = document.getElementById("wriggleRoulettePanel");
const catanStarfarersPanel = document.getElementById("catanStarfarersPanel");
const bombBustersPanel = document.getElementById("bombBustersPanel");
const takeTimePanel = document.getElementById("takeTimePanel");
const bombBustersConfigBox = document.getElementById("bombBustersConfigBox");
const bombBustersPresetSelect = document.getElementById("bombBustersPresetSelect");
const felixPanel = document.getElementById("felixPanel");
const tactaPanel = document.getElementById("tactaPanel");
const subtextPanel = document.getElementById("subtextPanel");
const tucanoPanel = document.getElementById("tucanoPanel");
const witchsBrewPanel = document.getElementById("witchsBrewPanel");
const raPanel = document.getElementById("raPanel");
const scoutPanel = document.getElementById("scoutPanel");
const manilaPanel = document.getElementById("manilaPanel");
const skullPanel = document.getElementById("skullPanel");
const rebelPrincessPanel = document.getElementById("rebelPrincessPanel");
const mismatchPanel = document.getElementById("mismatchPanel");
const compressPanel = document.getElementById("compressPanel");
const coyotePanel = document.getElementById("coyotePanel");
const inAGrovePanel = document.getElementById("inAGrovePanel");
const citadelsPanel = document.getElementById("citadelsPanel");
const tagironPanel = document.getElementById("tagironPanel");
const davinciCodePanel = document.getElementById("davinciCodePanel");
const turingMachinePanel = document.getElementById("turingMachinePanel");
const kronologicPanel = document.getElementById("kronologicPanel");
const texasHoldemPanel = document.getElementById("texasHoldemPanel");
const halliPanel = document.getElementById("halliPanel");
const drawGuessPanel = document.getElementById("drawGuessPanel");
const gizmosPanelEl = document.getElementById("gizmosPanel");
const centurySpiceRoadPanel = document.getElementById("centurySpiceRoadPanel");
const wordDecodePanel = document.getElementById("wordDecodePanel");
const wavelengthPanel = document.getElementById("wavelengthPanel");
const dumbQuestionsPanel = document.getElementById("dumbQuestionsPanel");
const nineUpperPanel = document.getElementById("nineUpperPanel");
const cyberPicturesPanel = document.getElementById("cyberPicturesPanel");
const fakeArtistPanel = document.getElementById("fakeArtistPanel");
const thingsInRingsPanel = document.getElementById("thingsInRingsPanel");
const guandanPanel = document.getElementById("guandanPanel");
const thingsInRingsConfigBox = document.getElementById("thingsInRingsConfigBox");
const thingsInRingsRingCountRow = document.getElementById("thingsInRingsRingCountRow");
const thingsInRingsRingCountSelect = document.getElementById("thingsInRingsRingCountSelect");
const thingsInRingsRingType1Row = document.getElementById("thingsInRingsRingType1Row");
const thingsInRingsRingType1Select = document.getElementById("thingsInRingsRingType1Select");
const thingsInRingsRingType2Row = document.getElementById("thingsInRingsRingType2Row");
const thingsInRingsRingType2Select = document.getElementById("thingsInRingsRingType2Select");
const thingsInRingsRingType3Row = document.getElementById("thingsInRingsRingType3Row");
const thingsInRingsRingType3Select = document.getElementById("thingsInRingsRingType3Select");

const abracaPanel = document.getElementById("abracaPanel");

const blokusPanel = document.getElementById("blokusPanel");
const wanderingTowersPanel = document.getElementById("wanderingTowersPanel");
const skyePanel = document.getElementById("skyePanel");

function setGamePanelVisibility(gameType) {
  const gamePanel = document.querySelector(".game-panel");
  const gameHeading = gamePanel?.querySelector(".game-panel-title h2");
  if (gamePanel?.dataset.gameTheme) {
    delete gamePanel.dataset.gameTheme;
    if (gameHeading) gameHeading.textContent = "Game";
  }
  Object.entries(GAME_ASSETS).forEach(([id, assets]) => {
    const visible = id === gameType && isGameAssetsLoaded(id);
    document.getElementById(assets.panel)?.classList.toggle("hidden", !visible);
    if (assets.header && typeof window[assets.header] === "function") {
      window[assets.header](visible);
    }
  });
  const panelTitle = isGameAssetsLoaded(gameType) && GAME_ASSETS[gameType]?.panelTitle;
  if (panelTitle && gamePanel && gameHeading) {
    gamePanel.dataset.gameTheme = gameType;
    gameHeading.textContent = panelTitle;
  }
  document.body.classList.toggle("trekking-active", gameType === "trekking_history");
  syncGameAssetsStatus(gameType);
  if (typeof syncRoomControlsExplainButton === "function") {
    syncRoomControlsExplainButton();
  }
}

function roomHasBots() {
  return (
    currentRoomState &&
    Array.isArray(currentRoomState.players) &&
    currentRoomState.players.some((player) => player && player.is_bot)
  );
}


function updateGoldRushConfigRow() {
  const showRow = currentRoomState && currentGameType === "gold_rush" && currentRoomState.status === "lobby";
  if (goldRushConfigBox) {
    goldRushConfigBox.classList.toggle("hidden", !showRow);
    goldRushConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (goldRushModeRow) {
    goldRushModeRow.classList.toggle("hidden", !showRow);
    goldRushModeRow.setAttribute("aria-hidden", (!showRow).toString());
  }
}

function updateAzulSintraConfigRow() {
  const showRow = currentRoomState && currentGameType === "azul_sintra" && currentRoomState.status === "lobby";
  if (azulSintraConfigBox) {
    azulSintraConfigBox.classList.toggle("hidden", !showRow);
    azulSintraConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
}

let onitamaConfigRoomId = null;

// Onitama loads its script only after the game starts, so the lobby reads the
// static config box in index.html from shared code.
window.getOnitamaConfig = function () {
  const difficulty = document.getElementById("onitamaDifficulty");
  const repetition = document.getElementById("onitamaRepetitionDraw");
  return {
    ai_difficulty: difficulty ? difficulty.value : "normal",
    repetition_draw: !repetition || repetition.value !== "continue",
  };
};

window.updateOnitamaConfigRow = function () {
  const box = document.getElementById("onitamaConfigBox");
  if (!box) return;
  const showRow = Boolean(currentRoomState) && currentGameType === "onitama" && currentRoomState.status === "lobby";
  box.classList.toggle("hidden", !showRow);
  box.setAttribute("aria-hidden", (!showRow).toString());
  if (!showRow) {
    onitamaConfigRoomId = null;
    return;
  }
  if (onitamaConfigRoomId === currentRoomState.room_id) return;
  onitamaConfigRoomId = currentRoomState.room_id;
  const config = currentRoomState.game_config || {};
  const difficulty = document.getElementById("onitamaDifficulty");
  const repetition = document.getElementById("onitamaRepetitionDraw");
  if (difficulty && ["easy", "normal", "hard"].includes(config.ai_difficulty)) difficulty.value = config.ai_difficulty;
  if (repetition) repetition.value = config.repetition_draw === false ? "continue" : "draw";
};

function getWordSyncMode() {
  return wordSyncModeSelect && wordSyncModeSelect.value === "free_for_all" ? "free_for_all" : "team";
}

let wordSyncConfigRoomId = null;

function updateWordSyncConfigRow() {
  const showRow = Boolean(currentRoomState) && currentGameType === "word_sync" && currentRoomState.status === "lobby";
  if (wordSyncConfigBox) {
    wordSyncConfigBox.classList.toggle("hidden", !showRow);
    wordSyncConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (!showRow || !wordSyncModeSelect) {
    wordSyncConfigRoomId = null;
    return;
  }
  const mode = currentRoomState.game_config ? currentRoomState.game_config.mode : null;
  // A new room starts from the default mode; the same room keeps the local
  // choice until the server reports the mode a started game actually uses.
  if (wordSyncConfigRoomId !== currentRoomState.room_id) {
    wordSyncConfigRoomId = currentRoomState.room_id;
    wordSyncModeSelect.value = mode === "free_for_all" ? "free_for_all" : "team";
    if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
  } else if (mode === "team" || mode === "free_for_all") {
    wordSyncModeSelect.value = mode;
  }
}

if (wordSyncModeSelect) {
  wordSyncModeSelect.addEventListener("change", () => {
    if (typeof updateRoomActionButtons === "function") updateRoomActionButtons();
  });
}

function updateBombBustersConfigRow() {
  const showRow = currentRoomState && currentGameType === "bomb_busters" && currentRoomState.status === "lobby";
  if (bombBustersConfigBox) {
    bombBustersConfigBox.classList.toggle("hidden", !showRow);
    bombBustersConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
}

function updateCitadelsConfigRow() {
  const showRow = currentRoomState && currentGameType === "citadels" && currentRoomState.status === "lobby";
  if (citadelsConfigBox) {
    citadelsConfigBox.classList.toggle("hidden", !showRow);
    citadelsConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
}


function updateTexasHoldemConfigRow() {
  const showRow = currentRoomState && currentGameType === "texas_holdem" && currentRoomState.status === "lobby";
  if (texasHoldemConfigBox) {
    texasHoldemConfigBox.classList.toggle("hidden", !showRow);
    texasHoldemConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
}

function updateMismatchConfigRow() {
  const showRow = currentRoomState && currentGameType === "perfect_mismatch" && currentRoomState.status === "lobby";
  if (mismatchConfigBox) {
    mismatchConfigBox.classList.toggle("hidden", !showRow);
    mismatchConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
}

let imTheBossConfigRoomId = null;

// I'm the Boss! loads its script only after the game starts, so the lobby
// reads the static config card in index.html from shared code.
window.getImTheBossConfig = function () {
  const read = (id) => {
    const node = document.getElementById(id);
    return node ? Boolean(node.checked) : false;
  };
  return {
    short_game: read("imTheBossShortGame"),
    fixed_turn_order: read("imTheBossFixedOrder"),
    must_deal_at_10: read("imTheBossMustDeal"),
  };
};

window.updateImTheBossConfigRow = function () {
  const box = document.getElementById("imTheBossConfigBox");
  if (!box) return;
  const showRow = Boolean(currentRoomState) && currentGameType === "im_the_boss" && currentRoomState.status === "lobby";
  box.classList.toggle("hidden", !showRow);
  box.setAttribute("aria-hidden", (!showRow).toString());
  if (!showRow) {
    imTheBossConfigRoomId = null;
    return;
  }
  if (imTheBossConfigRoomId === currentRoomState.room_id) return;
  imTheBossConfigRoomId = currentRoomState.room_id;
  const config = currentRoomState.game_config || {};
  ["ShortGame", "FixedOrder", "MustDeal"].forEach((suffix, index) => {
    const node = document.getElementById("imTheBoss" + suffix);
    const key = ["short_game", "fixed_turn_order", "must_deal_at_10"][index];
    if (node) node.checked = Boolean(config[key]);
  });
};

function updateThingsInRingsConfigRow() {
  const showRow = currentRoomState && currentGameType === "things_in_rings" && currentRoomState.status === "lobby";
  if (thingsInRingsConfigBox) {
    thingsInRingsConfigBox.classList.toggle("hidden", !showRow);
    thingsInRingsConfigBox.setAttribute("aria-hidden", (!showRow).toString());
  }
  if (thingsInRingsRingCountRow) {
    thingsInRingsRingCountRow.classList.toggle("hidden", !showRow);
    thingsInRingsRingCountRow.setAttribute("aria-hidden", (!showRow).toString());
  }
  const rawCount = thingsInRingsRingCountSelect ? Number.parseInt(thingsInRingsRingCountSelect.value, 10) : 2;
  const ringCount = Number.isInteger(rawCount) ? rawCount : 2;
  const rows = [thingsInRingsRingType1Row, thingsInRingsRingType2Row, thingsInRingsRingType3Row];
  rows.forEach((row, index) => {
    if (!row) {
      return;
    }
    const visible = showRow && index < ringCount;
    row.classList.toggle("hidden", !visible);
    row.setAttribute("aria-hidden", (!visible).toString());
  });
}

function logGameEvents(data) {
  if (!data.events || !data.events.length) {
    return;
  }
  data.events.forEach((evt) => {
    if (evt.type === "bot:action" || evt.type === "player:action") {
      const payload = evt.payload || {};
      const isBot = evt.type === "bot:action";
      const label = isBot ? "Bot" : "Player";
      const name = payload.name || label;
      log(`${label} ${name}: ${JSON.stringify(payload.action)}`);
    } else {
      log(`${evt.type}`);
    }
  });
}

function renderGameState(data) {
  const gameType = data.game_type || (currentRoomState && currentRoomState.game_type);
  if (!isGameAssetsLoaded(gameType)) {
    // room:state starts the load and replays the latest game:state once ready.
    return;
  }
  if (gameType === "tower_tongues") {
    if (typeof window.renderTowerTonguesGameState === "function") window.renderTowerTonguesGameState(data);
    return;
  }
  if (gameType === "top_ten") {
    if (typeof window.renderTopTenGameState === "function") window.renderTopTenGameState(data);
    return;
  }
  if (gameType === "blood_clocktower") {
    if (typeof window.renderBloodClocktowerGameState === "function") window.renderBloodClocktowerGameState(data);
    return;
  }
  if (gameType === "ctrl") {
    if (typeof window.renderCtrlGameState === "function") window.renderCtrlGameState(data);
    return;
  }
  if (gameType === "hanamikoji") {
    if (typeof window.renderHanamikojiGameState === "function") window.renderHanamikojiGameState(data);
    return;
  }
  if (gameType === "embalming_girl") {
    if (typeof window.renderEmbalmingGirlGameState === "function") window.renderEmbalmingGirlGameState(data);
    return;
  }
  if (gameType === "camel_up") {
    if (typeof window.renderCamelUpGameState === "function") window.renderCamelUpGameState(data);
    return;
  }
  if (gameType === "seti") {
    if (typeof window.renderSetiGameState === "function") window.renderSetiGameState(data);
    return;
  }
  if (gameType === "gamblers_game") {
    if (typeof window.renderGamblersGameState === "function") window.renderGamblersGameState(data);
    return;
  }
  if (gameType === "flower_fields") {
    if (typeof window.renderFlowerFieldsGameState === "function") window.renderFlowerFieldsGameState(data);
    return;
  }
  if (gameType === "sea_salt_paper") {
    if (typeof window.renderSeaSaltPaperGameState === "function") window.renderSeaSaltPaperGameState(data);
    return;
  }
  if (gameType === "dead_mans_draw") {
    if (typeof window.renderDeadMansDrawGameState === "function") window.renderDeadMansDrawGameState(data);
    return;
  }
  if (gameType === "coup") {
    if (typeof window.renderCoupGameState === "function") window.renderCoupGameState(data);
    return;
  }
  if (gameType === "faraway") {
    if (typeof window.renderFarawayGameState === "function") window.renderFarawayGameState(data);
    return;
  }
  if (gameType === "got_five") {
    if (typeof window.renderGotFiveGameState === "function") window.renderGotFiveGameState(data);
    return;
  }
  if (gameType === "isle_of_cats") {
    if (typeof window.renderIsleOfCatsGameState === "function") window.renderIsleOfCatsGameState(data);
    return;
  }
  if (gameType === "cat_palette") {
    if (typeof window.renderCatPaletteGameState === "function") window.renderCatPaletteGameState(data);
    return;
  }
  if (gameType === "new_york_zoo") {
    if (typeof window.renderNewYorkZooGameState === "function") window.renderNewYorkZooGameState(data);
    return;
  }
  if (gameType === "bluff_in_zoo") {
    if (typeof window.renderBluffInZooGameState === "function") window.renderBluffInZooGameState(data);
    return;
  }
  if (gameType === "war_chest") {
    if (typeof window.renderWarChestGameState === "function") window.renderWarChestGameState(data);
    return;
  }
  if (gameType === "onitama") {
    if (typeof window.renderOnitamaGameState === "function") window.renderOnitamaGameState(data);
    return;
  }
  if (gameType === "r_eco") {
    if (typeof window.renderREcoGameState === "function") window.renderREcoGameState(data);
    return;
  }
  if (gameType === "evergreen") {
    if (typeof window.renderEvergreenGameState === "function") window.renderEvergreenGameState(data);
    return;
  }
  if (gameType === "fromage") {
    if (typeof window.renderFromageGameState === "function") window.renderFromageGameState(data);
    return;
  }
  if (gameType === "spire") {
    if (typeof window.renderSpireGameState === "function") window.renderSpireGameState(data);
    return;
  }
  if (gameType === "everdell") {
    if (typeof window.renderEverdellGameState === "function") window.renderEverdellGameState(data);
    return;
  }
  if (gameType === "pack_stack") {
    if (typeof window.renderPackStackGameState === "function") window.renderPackStackGameState(data);
    return;
  }
  if (gameType === "turn_the_tide") {
    if (typeof window.renderTurnTheTideGameState === "function") window.renderTurnTheTideGameState(data);
    return;
  }
  if (gameType === "blueprints") {
    if (typeof window.renderBlueprintsGameState === "function") window.renderBlueprintsGameState(data);
    return;
  }
  if (gameType === "battleship") {
    if (typeof window.renderBattleshipGameState === "function") window.renderBattleshipGameState(data);
    return;
  }
  if (gameType === "get_on_board") {
    if (typeof window.renderGetOnBoardGameState === "function") window.renderGetOnBoardGameState(data);
    return;
  }
  if (gameType === "moon_adventure") {
    if (typeof window.renderMoonAdventureGameState === "function") window.renderMoonAdventureGameState(data);
    return;
  }
  if (gameType === "russian_roulette") {
    if (typeof window.renderRussianRouletteGameState === "function") window.renderRussianRouletteGameState(data);
    return;
  }
  if (gameType === "secret_hitler") {
    if (typeof window.renderSecretHitlerGameState === "function") window.renderSecretHitlerGameState(data);
    return;
  }
  if (gameType === "wingspan") {
    if (typeof window.renderWingspanGameState === "function") window.renderWingspanGameState(data);
    return;
  }
  if (gameType === "haitang_poetry_society") {
    if (typeof window.renderHaitangPoetrySocietyGameState === "function") window.renderHaitangPoetrySocietyGameState(data);
    return;
  }
  if (gameType === "just_one") {
    if (typeof window.renderJustOneGameState === "function") window.renderJustOneGameState(data);
    return;
  }
  if (gameType === "cat_sunday") {
    if (typeof window.renderCatSundayGameState === "function") window.renderCatSundayGameState(data);
    return;
  }
  if (gameType === "sky_team") {
    if (typeof window.renderSkyTeamGameState === "function") window.renderSkyTeamGameState(data);
    return;
  }
  if (gameType === "heat") {
    if (typeof window.renderHeatGameState === "function") window.renderHeatGameState(data);
    return;
  }
  if (gameType === "formula_d") {
    if (typeof window.renderFormulaDGameState === "function") window.renderFormulaDGameState(data);
    return;
  }
  if (gameType === "kingdomino") {
    if (typeof window.renderKingdominoGameState === "function") window.renderKingdominoGameState(data);
    return;
  }
  if (gameType === "harmonies") {
    if (typeof window.renderHarmoniesGameState === "function") window.renderHarmoniesGameState(data);
    return;
  }
  if (gameType === "pergola") {
    if (typeof window.renderPergolaGameState === "function") window.renderPergolaGameState(data);
    return;
  }
  if (gameType === "cascadia") {
    if (typeof window.renderCascadiaGameState === "function") window.renderCascadiaGameState(data);
    return;
  }
  if (gameType === "castle_combo") {
    if (typeof window.renderCastleComboGameState === "function") window.renderCastleComboGameState(data);
    return;
  }
  if (gameType === "pandemic") {
    if (typeof window.renderPandemicGameState === "function") window.renderPandemicGameState(data);
    return;
  }
  if (gameType === "codenames") {
    if (typeof renderCodenamesGameState === "function") renderCodenamesGameState(data);
    return;
  }
  if (gameType === "codenames_duet") {
    if (typeof window.renderCodenamesDuetGameState === "function") window.renderCodenamesDuetGameState(data);
    return;
  }
  if (gameType === "word_sync") {
    if (typeof renderWordSyncGameState === "function") renderWordSyncGameState(data);
    return;
  }
  if (gameType === "pokemon_adventure") {
    if (typeof renderPokemonAdventureGameState === "function") renderPokemonAdventureGameState(data);
    return;
  }
  if (gameType === "chromino") {
    if (typeof renderChrominoGameState === "function") renderChrominoGameState(data);
    return;
  }
  if (gameType === "kumata") {
    if (typeof window.renderKumataGameState === "function") window.renderKumataGameState(data);
    return;
  }
  if (gameType === "semantic_guess") {
    if (typeof renderSemanticGuessGameState === "function") renderSemanticGuessGameState(data);
    return;
  }
  if (gameType === "dare_words") {
    if (typeof renderDareWordsGameState === "function") renderDareWordsGameState(data);
    return;
  }
  if (gameType === "colt_express") {
    if (typeof renderColtExpressGameState === "function") renderColtExpressGameState(data);
    return;
  }
  if (gameType === "dnd_starter_set") {
    if (typeof renderDndStarterSetGameState === "function") renderDndStarterSetGameState(data);
    return;
  }
  if (gameType === "mysterum") {
    if (typeof window.renderMysterumGameState === "function") window.renderMysterumGameState(data);
    return;
  }
  if (gameType === "moshimo_yusha") {
    if (typeof renderMoshimoYushaGameState === "function") renderMoshimoYushaGameState(data);
    return;
  }
  if (gameType === "the_mind") {
    if (typeof renderTheMindGameState === "function") renderTheMindGameState(data);
    return;
  }
  if (gameType === "night_of_the_ninja") {
    if (typeof renderNightNinjaGameState === "function") renderNightNinjaGameState(data);
    return;
  }
  if (gameType === "werewolf") {
    if (typeof renderWerewolfGameState === "function") renderWerewolfGameState(data);
    return;
  }
  if (gameType === "avalon") {
    if (typeof renderAvalonGameState === "function") renderAvalonGameState(data);
    return;
  }
  if (gameType === "mall_of_horror") {
    if (typeof renderMallOfHorrorGameState === "function") renderMallOfHorrorGameState(data);
    return;
  }
  if (gameType === "exploding_kittens") {
    if (typeof renderExplodingKittensGameState === "function") renderExplodingKittensGameState(data);
    return;
  }
  if (gameType === "muffin_time") {
    if (typeof renderMuffinTimeGameState === "function") renderMuffinTimeGameState(data);
    return;
  }
  if (gameType === "gloomhaven") {
    if (typeof renderGloomhavenGameState === "function") renderGloomhavenGameState(data);
    return;
  }
  if (gameType === "the_crew") {
    if (typeof renderTheCrewGameState === "function") renderTheCrewGameState(data);
    return;
  }
  if (gameType === "maskmen") {
    if (typeof renderMaskmenGameState === "function") renderMaskmenGameState(data);
    return;
  }
  if (gameType === "startups") {
    if (typeof renderStartupsGameState === "function") renderStartupsGameState(data);
    return;
  }
  if (gameType === "natsumemo") {
    if (typeof renderNatsumemoGameState === "function") renderNatsumemoGameState(data);
    return;
  }
  if (gameType === "skull_king") {
    if (typeof renderSkullKingGameState === "function") renderSkullKingGameState(data);
    return;
  }
  if (gameType === "mythical_dice") {
    if (typeof renderMythicalDiceGameState === "function") renderMythicalDiceGameState(data);
    return;
  }
  if (gameType === "deception") {
    if (typeof renderDeceptionGameState === "function") renderDeceptionGameState(data);
    return;
  }
  if (gameType === "mind_the_lines") {
    if (typeof renderMindTheLinesGameState === "function") renderMindTheLinesGameState(data);
    return;
  }
  if (gameType === "power_grid") {
    if (typeof renderPowerGridGameState === "function") renderPowerGridGameState(data);
    return;
  }
  if (gameType === "ticket_to_ride") {
    if (typeof renderTicketToRideGameState === "function") renderTicketToRideGameState(data);
    return;
  }
  if (gameType === "twelve_rivers") {
    if (typeof renderTwelveRiversGameState === "function") renderTwelveRiversGameState(data);
    return;
  }
  if (gameType === "dice_throne") {
    if (typeof renderDiceThroneGameState === "function") renderDiceThroneGameState(data);
    return;
  }
  if (gameType === "ace_of_spades") {
    if (typeof window.renderAceOfSpadesGameState === "function") window.renderAceOfSpadesGameState(data);
    return;
  }
  if (gameType === "no_thanks") {
    if (typeof renderNoThanksGameState === "function") renderNoThanksGameState(data);
    return;
  }
  if (gameType === "skyscraper") {
    if (typeof window.renderSkyscraperGameState === "function") window.renderSkyscraperGameState(data);
    return;
  }
  if (gameType === "kariba") {
    if (typeof window.renderKaribaGameState === "function") window.renderKaribaGameState(data);
    return;
  }
  if (gameType === "double_seven") {
    if (typeof window.renderDoubleSevenGameState === "function") window.renderDoubleSevenGameState(data);
    return;
  }
  if (gameType === "im_the_boss") {
    if (typeof window.renderImTheBossGameState === "function") window.renderImTheBossGameState(data);
    return;
  }
  if (gameType === "survive") {
    if (typeof window.renderSurviveGameState === "function") window.renderSurviveGameState(data);
    return;
  }
  if (gameType === "stardew_valley") {
    if (typeof window.renderStardewValleyGameState === "function") window.renderStardewValleyGameState(data);
    return;
  }
  if (gameType === "gambler_gamble") {
    if (typeof window.renderGamblerGambleGameState === "function") window.renderGamblerGambleGameState(data);
    return;
  }
  if (gameType === "dnup") {
    if (typeof window.renderDnupGameState === "function") window.renderDnupGameState(data);
    return;
  }
  if (gameType === "bohnanza") {
    if (typeof renderBohnanzaGameState === "function") renderBohnanzaGameState(data);
    return;
  }
  if (gameType === "challengers") {
    if (typeof renderChallengersGameState === "function") renderChallengersGameState(data);
    return;
  }
  if (gameType === "las_vegas") {
    if (typeof renderLasVegasGameState === "function") renderLasVegasGameState(data);
    return;
  }
  if (gameType === "dune_imperium") {
    if (typeof renderDuneImperiumGameState === "function") renderDuneImperiumGameState(data);
    return;
  }
  if (gameType === "hive") {
    if (typeof renderHiveGameState === "function") renderHiveGameState(data);
    return;
  }
  if (gameType === "modern_art") {
    if (typeof renderModernArtGameState === "function") renderModernArtGameState(data);
    return;
  }
  if (gameType === "for_sale") {
    renderForSaleGameState(data);
    return;
  }
  if (gameType === "cv_life") {
    if (typeof window.renderCvLifeGameState === "function") window.renderCvLifeGameState(data);
    return;
  }
  if (gameType === "cheaty_mages") {
    if (typeof renderCheatyMagesGameState === "function") renderCheatyMagesGameState(data);
    return;
  }
  if (gameType === "love_letter") {
    renderLoveLetterGameState(data);
    return;
  }
  if (gameType === "terra_nova") {
    if (typeof renderTerraNovaGameState === "function") renderTerraNovaGameState(data);
    return;
  }
  if (gameType === "spirit_island") {
    renderSpiritIslandGameState(data);
    return;
  }
  if (gameType === "castles_of_burgundy") {
    renderBurgundyGameState(data);
    return;
  }
  if (gameType === "gaia_project") {
    renderGaiaProjectGameState(data);
    return;
  }
  if (gameType === "ark_nova") {
    renderArkNovaGameState(data);
    return;
  }
  if (gameType === "cabo") {
    renderCaboGameState(data);
    return;
  }
  if (gameType === "guandan") {
    renderGuandanGameState(data);
    return;
  }
  if (gameType === "spots") {
    if (typeof window.renderSpotsGameState === "function") window.renderSpotsGameState(data);
    return;
  }
  if (gameType === "flip7") {
    renderFlip7GameState(data);
    return;
  }
  if (gameType === "hot_streak") {
    renderHotStreakGameState(data);
    return;
  }
  if (gameType === "yahtzee") {
    renderYahtzeeGameState(data);
    return;
  }
  if (gameType === "acquire") {
    renderAcquireGameState(data);
    return;
  }
  if (gameType === "lost_code") {
    renderLostCodeGameState(data);
    return;
  }
  if (gameType === "criminal_dance") {
    renderCriminalDanceGameState(data);
    return;
  }
  if (gameType === "istanbul") {
    renderIstanbulGameState(data);
    return;
  }
  if (gameType === "gold_rush") {
    renderGoldRushGameState(data);
    return;
  }
  if (gameType === "incan_gold") {
    renderIncanGoldGameState(data);
    return;
  }
  if (gameType === "celestia") {
    renderCelestiaGameState(data);
    return;
  }
  if (gameType === "age_of_war") {
    renderAgeOfWarGameState(data);
    return;
  }
  if (gameType === "wandering_towers") {
    renderWanderingTowersGameState(data);
    return;
  }
  if (gameType === "kobayakawa") {
    renderKobayakawaGameState(data);
    return;
  }
  if (gameType === "high_society") {
    renderHighSocietyGameState(data);
    return;
  }
  if (gameType === "poison") {
    renderPoisonGameState(data);
    return;
  }
  if (gameType === "bohnanza_dice") {
    renderBohnanzaDiceGameState(data);
    return;
  }
  if (gameType === "emerald_skulls") {
    renderEmeraldSkullsGameState(data);
    return;
  }
  if (gameType === "wriggle_roulette") {
    renderWriggleRouletteGameState(data);
    return;
  }
  if (gameType === "catan") {
    if (typeof window.renderCatanGameState === "function") window.renderCatanGameState(data);
    return;
  }
  if (gameType === "catan_starfarers") {
    renderCatanStarfarersGameState(data);
    return;
  }
  if (gameType === "bomb_busters") {
    renderBombBustersGameState(data);
    return;
  }
  if (gameType === "take_time") {
    renderTakeTimeGameState(data);
    return;
  }
  if (gameType === "eternal_decks") {
    renderEternalDecksGameState(data);
    return;
  }
  if (gameType === "grand_austria_hotel") {
    if (typeof renderGrandAustriaGameState === "function") renderGrandAustriaGameState(data);
    return;
  }
  if (gameType === "a_feast_for_odin") {
    if (typeof renderOdinGameState === "function") renderOdinGameState(data);
    return;
  }
  if (gameType === "orloj") {
    if (typeof renderOrlojGameState === "function") renderOrlojGameState(data);
    return;
  }
  if (gameType === "ponzi_scheme") {
    renderPonziSchemeGameState(data);
    return;
  }
  if (gameType === "red_doors") {
    renderRedDoorsGameState(data);
    return;
  }
  if (gameType === "cryptid") {
    renderCryptidGameState(data);
    return;
  }
  if (gameType === "boomerang_australia") {
    renderBoomerangAustraliaGameState(data);
    return;
  }
  if (gameType === "witch_cauldron") {
    if (typeof renderWitchCauldronGameState === "function") renderWitchCauldronGameState(data);
    return;
  }
  if (gameType === "felix") {
    renderFelixGameState(data);
    return;
  }
  if (gameType === "tacta") {
    renderTactaGameState(data);
    return;
  }
  if (gameType === "subtext") {
    renderSubtextGameState(data);
    return;
  }
  if (gameType === "tucano") {
    renderTucanoGameState(data);
    return;
  }
  if (gameType === "witchs_brew") {
    renderWitchsBrewGameState(data);
    return;
  }
  if (gameType === "century_spice_road") {
    renderCenturyGameState(data);
    return;
  }
  if (gameType === "ra") {
    renderRaGameState(data);
    return;
  }
  if (gameType === "scout") {
    renderScoutGameState(data);
    return;
  }
  if (gameType === "manila") {
    renderManilaGameState(data);
    return;
  }
  if (gameType === "skull") {
    renderSkullGameState(data);
    return;
  }
  if (gameType === "rebel_princess") {
    renderRebelPrincessGameState(data);
    return;
  }
  if (gameType === "cat_in_box") {
    renderCatInBoxGameState(data);
    return;
  }
  if (gameType === "hanabi") {
    renderHanabiGameState(data);
    return;
  }
  if (gameType === "the_gang") {
    renderGangGameState(data);
    return;
  }
  if (gameType === "perfect_mismatch") {
    renderMismatchGameState(data);
    return;
  }
  if (gameType === "compress") {
    renderCompressGameState(data);
    return;
  }
  if (gameType === "bubble_shooter") {
    if (typeof renderBubbleShooterGameState === "function") renderBubbleShooterGameState(data);
    return;
  }
  if (gameType === "coyote") {
    renderCoyoteGameState(data);
    return;
  }
  if (gameType === "not_a_hat") {
    renderNotAHatGameState(data);
    return;
  }
  if (gameType === "give_me_or_him") {
    if (typeof renderGiveMeOrHimGameState === "function") renderGiveMeOrHimGameState(data);
    return;
  }
  if (gameType === "dadada") {
    if (typeof renderDadadaGameState === "function") renderDadadaGameState(data);
    return;
  }
  if (gameType === "rummikub") {
    if (typeof renderRummikubGameState === "function") renderRummikubGameState(data);
    return;
  }
  if (gameType === "trio") {
    if (typeof renderTrioGameState === "function") renderTrioGameState(data);
    return;
  }
  if (gameType === "entropy_cats") {
    if (typeof renderEntropyCatsGameState === "function") renderEntropyCatsGameState(data);
    return;
  }
  if (gameType === "mushroom_picking") {
    if (typeof renderMushroomPickingGameState === "function") renderMushroomPickingGameState(data);
    return;
  }
  if (gameType === "mushroom_fight") {
    if (typeof renderMushroomFightGameState === "function") renderMushroomFightGameState(data);
    return;
  }
  if (gameType === "find_diff") {
    if (typeof renderFindDiffGameState === "function") renderFindDiffGameState(data);
    return;
  }
  if (gameType === "in_a_grove") {
    renderInAGroveGameState(data);
    return;
  }
  if (gameType === "citadels") {
    renderCitadelsGameState(data);
    return;
  }
  if (gameType === "tagiron") {
    renderTagironGameState(data);
    return;
  }
  if (gameType === "davinci_code") {
    renderDaVinciCodeGameState(data);
    return;
  }
  if (gameType === "turing_machine") {
    renderTuringMachineGameState(data);
    return;
  }
  if (gameType === "kronologic") {
    renderKronologicGameState(data);
    return;
  }
  if (gameType === "texas_holdem") {
    renderTexasHoldemGameState(data);
    return;
  }
  if (gameType === "six_nimmt") {
    renderSixNimmtGameState(data);
    return;
  }
  if (gameType === "halli_galli") {
    renderHalliGameState(data);
    return;
  }
  if (gameType === "aidixit") {
    renderAidixitGameState(data);
    return;
  }
  if (gameType === "decrypto") {
    renderDecryptoGameState(data);
    return;
  }
  if (gameType === "word_decode") {
    renderWordDecodeGameState(data);
    return;
  }
  if (gameType === "wavelength") {
    renderWavelengthGameState(data);
    return;
  }
  if (gameType === "dumb_questions") {
    renderDumbQuestionsGameState(data);
    return;
  }
  if (gameType === "black_stories") {
    renderBlackStoriesGameState(data);
    return;
  }
  if (gameType === "nine_upper") {
    renderNineUpperGameState(data);
    return;
  }
  if (gameType === "draw_guess") {
    renderDrawGuessGameState(data);
    return;
  }
  if (gameType === "duanzhang_quyi") {
    if (typeof window.renderDuanzhangQuyiGameState === "function") window.renderDuanzhangQuyiGameState(data);
    return;
  }
  if (gameType === "gizmos") {
    renderGizmosGameState(data);
    return;
  }
  if (gameType === "blitz_sketch") {
    renderBlitzSketchGameState(data);
    return;
  }
  if (gameType === "fake_artist") {
    renderFakeArtistGameState(data);
    return;
  }
  if (gameType === "things_in_rings") {
    renderThingsInRingsGameState(data);
    return;
  }
  if (gameType === "cyber_pictures") {
    renderCyberPicturesGameState(data);
    return;
  }
  if (gameType === "impression_flower") {
    renderImpressionGameState(data);
    return;
  }
  if (gameType === "abraca_what") {
    renderAbracaGameState(data);
    return;
  }
  if (gameType === "forest_shuffle") {
    renderForestShuffleGameState(data);
    return;
  }
  if (gameType === "blokus") {
    renderBlokusGameState(data);
    return;
  }
  if (gameType === "patchwork") {
    renderPatchworkGameState(data);
    return;
  }
  if (gameType === "isle_of_skye") {
    renderSkyeGameState(data);
    return;
  }
  if (gameType === "project_l") {
    renderProjectLGameState(data);
    return;
  }
  if (gameType === "factory_funner") {
    if (typeof renderFactoryFunnerGameState === "function") renderFactoryFunnerGameState(data);
    return;
  }
  if (gameType === "thats_life") {
    if (typeof renderThatsLifeGameState === "function") renderThatsLifeGameState(data);
    return;
  }
  if (gameType === "bag_of_chips") {
    if (typeof renderBagOfChipsGameState === "function") renderBagOfChipsGameState(data);
    return;
  }
  if (gameType === "balatro") {
    if (typeof window.renderBalatroGameState === "function") window.renderBalatroGameState(data);
    return;
  }
  if (gameType === "for_northwood") {
    if (typeof renderForNorthwoodGameState === "function") renderForNorthwoodGameState(data);
    return;
  }
  if (gameType === "town77") {
    if (typeof renderTown77GameState === "function") renderTown77GameState(data);
    return;
  }
  if (gameType === "cockroach_poker") {
    if (typeof renderCockroachPokerGameState === "function") renderCockroachPokerGameState(data);
    return;
  }
  if (gameType === "machi_koro") {
    if (typeof renderMachiKoroGameState === "function") renderMachiKoroGameState(data);
    return;
  }
  if (gameType === "marrakech") {
    if (typeof renderMarrakechGameState === "function") renderMarrakechGameState(data);
    return;
  }
  if (gameType === "carcassonne") {
    renderCarcassonneGameState(data);
    return;
  }
  if (gameType === "azul") {
    renderAzulGameState(data);
    return;
  }
  if (gameType === "azul_sintra") {
    if (typeof window.renderAzulSintraGameState === "function") window.renderAzulSintraGameState(data);
    return;
  }
  if (gameType === "azul_summer_pavilion") {
    if (typeof window.renderAzulPavilionGameState === "function") window.renderAzulPavilionGameState(data);
    return;
  }
  if (gameType === "sagrada") {
    if (typeof renderSagradaGameState === "function") renderSagradaGameState(data);
    return;
  }
  if (gameType === "tofu_shifu") {
    if (typeof window.renderTofuShifuGameState === "function") window.renderTofuShifuGameState(data);
    return;
  }
  if (gameType === "fang_niao") {
    renderFangNiaoGameState(data);
    return;
  }
  if (gameType === "point_salad") {
    renderPointSaladGameState(data);
    return;
  }
  if (gameType === "trekking_history") {
    renderTrekkingGameState(data);
    return;
  }
  if (gameType === "splendor_pokemon") {
    renderPokemonSplendorGameState(data);
    return;
  }
  if (gameType === "splendor") {
    renderSplendorGameState(data);
  }
}
