function shouldSkipValidation() {
  return !!(skipValidationToggle && skipValidationToggle.checked);
}

function attachSkipValidation(payload) {
  if (skipValidationToggle) {
    payload.skip_validation = shouldSkipValidation();
  }
}

function sendAction(action) {
  if (!ensureRoomConnection()) return;
  const payload = { room_id: roomId, action };
  attachSkipValidation(payload);
  recordActionLog(payload);
  socket.emit("game:action", payload);
}

function emitSeatMove(direction) {
  sendRoomRequest("room:move_seat", { room_id: roomId, direction }, "Updating seat...");
}

function emitRoomStart() {
  if (!ensureRoomConnection()) return;
  if (typeof isGameAssetsLoaded === "function" && shouldLoadGameAssets(currentRoomState) && !isGameAssetsLoaded(currentGameType)) {
    setRoomFeedback("Game files are still loading. Please wait or use Retry if loading failed.");
    return;
  }
  if (currentGameType === "the_crew" && typeof openTheCrewMissionPicker === "function") {
    openTheCrewMissionPicker("start");
    return;
  }
  const payload = { room_id: roomId };
  attachSkipValidation(payload);
  if (currentGameType === "harmonies" && typeof window.getHarmoniesConfig === "function") {
    payload.config = window.getHarmoniesConfig();
  }
  if (currentGameType === "cascadia" && typeof window.getCascadiaConfig === "function") {
    payload.config = window.getCascadiaConfig();
  }
  if (currentGameType === "pergola" && typeof window.getPergolaConfig === "function") {
    payload.config = window.getPergolaConfig();
  }
  if (currentGameType === "ark_nova" && typeof getArkNovaConfig === "function") {
    payload.config = getArkNovaConfig();
  }
  if (currentGameType === "blokus" && typeof getBlokusRoomConfig === "function") {
    payload.config = getBlokusRoomConfig();
  } else if (currentGameType === "thats_life" && typeof getThatsLifeConfig === "function") {
    payload.config = getThatsLifeConfig();
  } else if (currentGameType === "machi_koro" && typeof getMachiKoroConfig === "function") {
    payload.config = getMachiKoroConfig();
  } else if (currentGameType === "heat" && typeof window.getHeatConfig === "function") {
    payload.config = window.getHeatConfig();
  } else if (currentGameType === "formula_d" && typeof window.getFormulaDConfig === "function") {
    payload.config = window.getFormulaDConfig();
  } else if (currentGameType === "balatro" && typeof window.getBalatroConfig === "function") {
    payload.config = window.getBalatroConfig();
  } else if (currentGameType === "for_northwood" && typeof getForNorthwoodConfig === "function") {
    payload.config = getForNorthwoodConfig();
  } else if (currentGameType === "pandemic" && typeof window.getPandemicConfig === "function") {
    payload.config = window.getPandemicConfig();
  } else if (currentGameType === "ticket_to_ride" && typeof getTicketToRideConfig === "function") {
    payload.config = getTicketToRideConfig();
  } else if (currentGameType === "rummikub" && typeof getRummikubConfig === "function") {
    payload.config = getRummikubConfig();
  } else if (currentGameType === "duanzhang_quyi" && typeof window.getDuanzhangQuyiConfig === "function") {
    payload.config = window.getDuanzhangQuyiConfig();
  } else if (currentGameType === "draw_guess") {
    payload.config = getDrawGuessConfig();
  } else if (currentGameType === "cyber_pictures") {
    const allowDuplicates = cyberPicturesDuplicateToggle ? cyberPicturesDuplicateToggle.checked : false;
    const disabledTools = Array.from(cyberPicturesDisabledTools);
    if (disabledTools.length >= CYBER_TOOL_KEYS.length) {
      log("Select at least one tool");
      return;
    }
    payload.config = {
      allow_duplicate_targets: allowDuplicates,
      disabled_tools: disabledTools,
    };
  } else if (currentGameType === "aidixit") {
    const decks = getSelectedAidixitDecks();
    if (!decks.length) {
      log("Select at least one deck");
      return;
    }
    payload.config = { selected_decks: decks };
  } else if (currentGameType === "decrypto") {
    const packs = getSelectedDecryptoPacks();
    if (!packs.length) {
      log("Select at least one word pack");
      return;
    }
    const config = { word_packs: packs };
    if (roomHasBots()) {
      const botStrategy = getSelectedDecryptoBotStrategy();
      const botClueDirectness = getSelectedDecryptoBotClueDirectness();
      config.bot_strategy = botStrategy;
      config.bot_clue_directness = botClueDirectness;
    }
    payload.config = config;
  } else if (currentGameType === "halli_galli") {
    const deckMode = halliDeckSelect ? halliDeckSelect.value || "base" : "base";
    payload.config = { deck_mode: deckMode };
  } else if (currentGameType === "yahtzee" && typeof getYahtzeeConfig === "function") {
    payload.config = getYahtzeeConfig();
  } else if (currentGameType === "gold_rush") {
    const mode = goldRushModeSelect ? goldRushModeSelect.value || "hand" : "hand";
    payload.config = { mode };
  } else if (currentGameType === "azul_sintra") {
    payload.config = { board_side: azulSintraSideSelect && azulSintraSideSelect.value === "B" ? "B" : "A" };
  } else if (currentGameType === "challengers" && typeof getChallengersConfig === "function") {
    payload.config = getChallengersConfig();
  } else if (currentGameType === "take_time") {
    payload.config = getTakeTimeConfig();
  } else if (currentGameType === "eternal_decks") {
    payload.config = getEternalDecksConfig();
  } else if (currentGameType === "startups" && typeof getStartupsConfig === "function") {
    payload.config = getStartupsConfig();
  } else if (currentGameType === "skull_king" && typeof getSkullKingConfig === "function") {
    payload.config = getSkullKingConfig();
  } else if (currentGameType === "mythical_dice" && typeof getMythicalDiceConfig === "function") {
    payload.config = getMythicalDiceConfig();
  } else if (currentGameType === "deception" && typeof getDeceptionConfig === "function") {
    payload.config = getDeceptionConfig();
  } else if (currentGameType === "mind_the_lines" && typeof getMindTheLinesConfig === "function") {
    payload.config = getMindTheLinesConfig();
  } else if (currentGameType === "power_grid" && typeof getPowerGridConfig === "function") {
    payload.config = getPowerGridConfig();
  } else if (currentGameType === "no_thanks" && typeof getNoThanksConfig === "function") {
    payload.config = getNoThanksConfig();
  } else if (currentGameType === "skyscraper" && typeof getSkyscraperConfig === "function") {
    payload.config = getSkyscraperConfig();
  } else if (currentGameType === "kariba" && typeof getKaribaConfig === "function") {
    payload.config = getKaribaConfig();
  } else if (currentGameType === "survive" && typeof window.getSurviveConfig === "function") {
    payload.config = window.getSurviveConfig();
  } else if (currentGameType === "stardew_valley" && typeof window.getStardewValleyConfig === "function") {
    payload.config = window.getStardewValleyConfig();
  } else if (currentGameType === "a_feast_for_odin" && typeof getOdinConfig === "function") {
    payload.config = getOdinConfig();
  } else if (currentGameType === "hive" && typeof getHiveConfig === "function") {
    payload.config = getHiveConfig();
  } else if (currentGameType === "ponzi_scheme") {
    payload.config = getPonziSchemeConfig();
  } else if (currentGameType === "cryptid") {
    payload.config = getCryptidConfig();
  } else if (currentGameType === "boomerang_australia") {
    payload.config = getBoomerangAustraliaConfig();
  } else if (currentGameType === "cat_sunday" && typeof getCatSundayConfig === "function") {
    payload.config = getCatSundayConfig();
  } else if (currentGameType === "in_a_grove") {
    payload.config = getInAGroveConfig();
  } else if (currentGameType === "word_sync") {
    payload.config = { mode: typeof getWordSyncMode === "function" ? getWordSyncMode() : "team" };
  } else if (currentGameType === "bomb_busters") {
    const missionSelect = document.getElementById("bombBustersMissionSelect");
    const missionId = missionSelect ? Number.parseInt(missionSelect.value, 10) : NaN;
    const practicePreset = bombBustersPresetSelect
      ? bombBustersPresetSelect.value || "standard_practice"
      : "standard_practice";
    payload.config = Number.isInteger(missionId) ? { mission_id: missionId } : { practice_preset: practicePreset };
  } else if (currentGameType === "citadels") {
    const rawSize = citadelsWinningCitySizeSelect ? Number.parseInt(citadelsWinningCitySizeSelect.value, 10) : NaN;
    const winningCitySize = rawSize === 7 ? 7 : 8;
    payload.config = { winning_city_size: winningCitySize };
  } else if (currentGameType === "hanabi") {
    const finalRoundCountdown = hanabiFinalRoundToggle ? hanabiFinalRoundToggle.checked : false;
    payload.config = { final_round_countdown: finalRoundCountdown };
  } else if (currentGameType === "texas_holdem") {
    const rawStarting = texasStartingChipsInput ? Number.parseInt(texasStartingChipsInput.value, 10) : NaN;
    const rawSmall = texasSmallBlindInput ? Number.parseInt(texasSmallBlindInput.value, 10) : NaN;
    const rawBig = texasBigBlindInput ? Number.parseInt(texasBigBlindInput.value, 10) : NaN;
    const startingChips = Number.isInteger(rawStarting) && rawStarting > 0 ? rawStarting : 1000;
    const smallBlind = Number.isInteger(rawSmall) && rawSmall > 0 ? rawSmall : 5;
    const bigBlind = Number.isInteger(rawBig) && rawBig > 0 ? rawBig : 10;
    if (smallBlind > bigBlind) {
      log("Small blind must be <= big blind");
      return;
    }
    payload.config = { starting_chips: startingChips, small_blind: smallBlind, big_blind: bigBlind };
  } else if (currentGameType === "perfect_mismatch") {
    const rawCount = mismatchSliderCount ? Number.parseInt(mismatchSliderCount.value, 10) : NaN;
    const sliderCount = Number.isInteger(rawCount) ? rawCount : 3;
    payload.config = { slider_count: sliderCount };
  } else if (currentGameType === "the_gang") {
    const mode = gangModeSelect ? gangModeSelect.value || "normal" : "normal";
    const rawLimit = gangTimeSelect ? Number.parseInt(gangTimeSelect.value, 10) : 0;
    const roundTimeLimit = Number.isInteger(rawLimit) ? rawLimit : 0;
    payload.config = { mode, round_time_limit_sec: roundTimeLimit };
  } else if (currentGameType === "impression_flower") {
    const allowReviewVotes = impressionVoteToggle ? impressionVoteToggle.checked : false;
    payload.config = { allow_review_votes: allowReviewVotes };
  } else if (currentGameType === "blitz_sketch") {
    const rawTime = blitzSketchDrawTimeSelect ? Number.parseFloat(blitzSketchDrawTimeSelect.value) : NaN;
    const drawTime = Number.isFinite(rawTime) && rawTime > 0 ? rawTime : 3;
    payload.config = { draw_time_sec: drawTime };
  } else if (currentGameType === "fake_artist") {
    const rawRounds = fakeArtistRoundsSelect ? Number.parseInt(fakeArtistRoundsSelect.value, 10) : NaN;
    const rounds = Number.isInteger(rawRounds) && rawRounds > 0 ? rawRounds : 2;
    const rawTime = fakeArtistTurnTimeSelect ? Number.parseInt(fakeArtistTurnTimeSelect.value, 10) : NaN;
    const turnTime = Number.isInteger(rawTime) && rawTime > 0 ? rawTime : 8;
    payload.config = { rounds, turn_time_sec: turnTime };
  } else if (currentGameType === "word_decode") {
    const rawLimit = wordDecodeGuessTimeSelect ? Number.parseInt(wordDecodeGuessTimeSelect.value, 10) : NaN;
    let guessTimeLimitSec = 0;
    if (rawLimit === 60 || rawLimit === 120) {
      guessTimeLimitSec = rawLimit;
    }
    payload.config = { guess_time_limit_sec: guessTimeLimitSec };
  } else if (currentGameType === "things_in_rings") {
    const rawCount = thingsInRingsRingCountSelect ? Number.parseInt(thingsInRingsRingCountSelect.value, 10) : NaN;
    const ringCount = Number.isInteger(rawCount) && rawCount >= 1 && rawCount <= 3 ? rawCount : 2;
    const selects = [thingsInRingsRingType1Select, thingsInRingsRingType2Select, thingsInRingsRingType3Select];
    const ringTypes = selects.slice(0, ringCount).map((select, index) => {
      if (!select || !select.value) {
        return index === 0 ? "word" : index === 1 ? "attribute" : "context";
      }
      return select.value;
    });
    if (new Set(ringTypes).size !== ringTypes.length) {
      log("Ring types must be unique");
      return;
    }
    const judgeSelect = document.getElementById("thingsInRingsJudgeSelect");
    const judgeMode = judgeSelect && judgeSelect.value === "agent" ? "agent" : "knower";
    payload.config = { ring_count: ringCount, ring_types: ringTypes, judge_mode: judgeMode };
  } else if (currentGameType === "turing_machine") {
    const mode = turingMachineModeSelect ? turingMachineModeSelect.value || "simple" : "simple";
    const scenarioSource = turingMachineSourceSelect ? turingMachineSourceSelect.value || "random" : "random";
    const difficulty = turingMachineDifficultySelect ? turingMachineDifficultySelect.value || "standard" : "standard";
    const presetId = turingMachinePresetSelect ? turingMachinePresetSelect.value || "relay-standard-01" : "relay-standard-01";
    const seed = turingMachineSeedInput ? (turingMachineSeedInput.value || "").trim() : "";
    payload.config = {
      mode,
      scenario_source: scenarioSource,
      difficulty,
      preset_id: presetId,
      seed,
    };
  } else if (currentGameType === "kronologic") {
    payload.config = typeof getKronologicRoomConfig === "function"
      ? getKronologicRoomConfig()
      : {
          language: "zh",
          case_source: "random",
          difficulty: "any",
          case_id: "sealed-score-01",
          seed: "",
        };
  } else if (currentGameType === "davinci_code") {
    const mode = davinciCodeModeSelect ? davinciCodeModeSelect.value || "standard" : "standard";
    payload.config = { mode };
  } else if (currentGameType === "lost_code") {
    const mode = lostCodeModeSelect ? lostCodeModeSelect.value || "standard" : "standard";
    const deadlyShortcut = lostCodeShortcutToggle ? lostCodeShortcutToggle.checked : false;
    const curseOfTemple = lostCodeCurseToggle ? lostCodeCurseToggle.checked : false;
    payload.config = {
      mode,
      deadly_shortcut: deadlyShortcut,
      curse_of_temple: curseOfTemple,
    };
  } else if (currentGameType === "criminal_dance") {
    payload.config = {
      enable_boy: criminalDanceBoyToggle ? criminalDanceBoyToggle.checked : true,
      enable_chief: criminalDanceChiefToggle ? criminalDanceChiefToggle.checked : false,
      detective_activation_rule: criminalDanceDetectiveRuleSelect ? criminalDanceDetectiveRuleSelect.value || "hand_leq_3" : "hand_leq_3",
      dog_fail_behavior: criminalDanceDogFailSelect ? criminalDanceDogFailSelect.value || "discard" : "discard",
      boy_visibility_mode: criminalDanceBoyVisibilitySelect ? criminalDanceBoyVisibilitySelect.value || "boy_knows_criminal" : "boy_knows_criminal",
      scoring_enabled: criminalDanceScoringToggle ? criminalDanceScoringToggle.checked : true,
    };
  } else if (currentGameType === "guandan") {
    payload.config = typeof getGuandanRoomConfig === "function" ? getGuandanRoomConfig() : {};
    if (!payload.config) return;
  } else if (currentGameType === "tacta") {
    const tactaConfig = typeof getTactaRoomConfig === "function" ? getTactaRoomConfig() : { mode: "standard" };
    if (!tactaConfig) {
      return;
    }
    payload.config = tactaConfig;
  } else if (currentGameType === "im_the_boss" && typeof window.getImTheBossConfig === "function") {
    payload.config = window.getImTheBossConfig();
  } else if (currentGameType === "subtext") {
    payload.config = typeof getSubtextRoomConfig === "function"
      ? getSubtextRoomConfig()
      : { word_column: 1 };
  }
  if (currentGameType === "las_vegas") {
    const neutralDice = document.getElementById("lasVegasNeutralDice");
    payload.config = typeof getLasVegasConfig === "function"
      ? getLasVegasConfig()
      : { neutral_dice: Boolean(neutralDice && neutralDice.checked) };
  }
  if (currentGameType === "semantic_guess" && typeof getSemanticGuessConfig === "function") {
    payload.config = getSemanticGuessConfig();
  }
  if (currentGameType === "dare_words" && typeof getDareWordsConfig === "function") {
    payload.config = getDareWordsConfig();
  }
  if (currentGameType === "black_stories" && typeof getBlackStoriesConfig === "function") {
    payload.config = getBlackStoriesConfig();
  }
  if (currentGameType === "blood_clocktower" && typeof window.getBloodClocktowerConfig === "function") {
    payload.config = window.getBloodClocktowerConfig();
  }
  if (currentGameType === "dnd_starter_set" && typeof window.getDndStarterSetConfig === "function") {
    payload.config = window.getDndStarterSetConfig();
  }
  if (currentGameType === "mysterum" && typeof window.getMysterumConfig === "function") {
    payload.config = window.getMysterumConfig();
  }
  if (currentGameType === "gloomhaven" && typeof window.getGloomhavenConfig === "function") {
    payload.config = window.getGloomhavenConfig();
  }
  if (currentGameType === "ace_of_spades" && typeof window.getAceOfSpadesConfig === "function") {
    payload.config = window.getAceOfSpadesConfig();
  }
  if (currentGameType === "turn_the_tide" && typeof window.getTurnTheTideConfig === "function") {
    payload.config = window.getTurnTheTideConfig();
  }
  if (currentGameType === "battleship" && typeof window.getBattleshipConfig === "function") {
    payload.config = window.getBattleshipConfig();
  }
  if (currentGameType === "get_on_board" && typeof window.getGetOnBoardConfig === "function") {
    payload.config = window.getGetOnBoardConfig();
  }
  if (currentGameType === "just_one" && typeof window.getJustOneConfig === "function") {
    payload.config = window.getJustOneConfig();
  }
  if (currentGameType === "cat_palette" && typeof window.getCatPaletteConfig === "function") {
    payload.config = window.getCatPaletteConfig();
  }
  if (currentGameType === "new_york_zoo" && typeof window.getNewYorkZooConfig === "function") {
    payload.config = window.getNewYorkZooConfig();
  }
  if (currentGameType === "bluff_in_zoo" && typeof window.getBluffInZooConfig === "function") {
    payload.config = window.getBluffInZooConfig();
  }
  if (currentGameType === "war_chest" && typeof window.getWarChestConfig === "function") {
    payload.config = window.getWarChestConfig();
  }
  if (currentGameType === "onitama" && typeof window.getOnitamaConfig === "function") {
    payload.config = window.getOnitamaConfig();
  }
  if (currentGameType === "evergreen" && typeof window.getEvergreenConfig === "function") {
    payload.config = window.getEvergreenConfig();
  }
  if (currentGameType === "fromage" && typeof window.getFromageConfig === "function") {
    payload.config = window.getFromageConfig();
  }
  if (currentGameType === "spire" && typeof window.getSpireConfig === "function") {
    payload.config = window.getSpireConfig();
  }
  if (currentGameType === "sky_team" && typeof window.getSkyTeamConfig === "function") {
    payload.config = window.getSkyTeamConfig();
  }
  if (currentGameType === "moon_adventure" && typeof window.getMoonAdventureConfig === "function") {
    payload.config = window.getMoonAdventureConfig();
  }
  if (currentGameType === "top_ten" && typeof window.getTopTenConfig === "function") {
    payload.config = window.getTopTenConfig();
  }
  if (currentGameType === "pack_stack" && typeof window.getPackStackConfig === "function") {
    payload.config = window.getPackStackConfig();
  }
  if (currentGameType === "spots" && typeof window.getSpotsConfig === "function") {
    payload.config = window.getSpotsConfig();
  }
  if (currentGameType === "tofu_shifu" && typeof window.getTofuShifuConfig === "function") {
    payload.config = window.getTofuShifuConfig();
  }
  if (currentGameType === "tower_tongues" && typeof window.getTowerTonguesConfig === "function") {
    payload.config = window.getTowerTonguesConfig();
  }
  if (currentGameType === "wingspan" && typeof window.getWingspanConfig === "function") {
    payload.config = window.getWingspanConfig();
  }
  sendRoomRequest("room:start", payload, "Starting game...");
}

function renderRoomState(state) {
  currentRoomState = state;
  createRoomPending = false;
  setCreateGameRowVisible(false);
  roomId = state.room_id;
  clearPendingSeatClaim(state.room_id);
  const previousGame = currentGameType;
  currentGameType = state.game_type || null;
  roomIdLabel.textContent = state.room_id;
  roomStatus.textContent = state.status;
  gameTypeLabel.textContent = state.game_type || "-";
  const showForestShuffleLanguage = state.game_type === "forest_shuffle";
  if (forestShuffleRoomLanguageRow) {
    forestShuffleRoomLanguageRow.classList.toggle("hidden", !showForestShuffleLanguage);
  }
  if (forestShuffleRoomLanguage) {
    const language = state.game_config && state.game_config.language === "zh" ? "zh" : "en";
    forestShuffleRoomLanguage.textContent = language === "zh" ? "中文" : "English";
    if (typeof setForestShuffleLanguage === "function") {
      setForestShuffleLanguage(language);
    }
  }
  const showCatanStarfarersSetup = state.game_type === "catan_starfarers";
  if (catanStarfarersRoomSetupRow) {
    catanStarfarersRoomSetupRow.classList.toggle("hidden", !showCatanStarfarersSetup);
  }
  if (catanStarfarersRoomSetup) {
    const mode = state.game_config && state.game_config.setup_mode
      ? state.game_config.setup_mode
      : "beginner";
    const language = state.game_config && state.game_config.language === "zh" ? "zh" : "en";
    const setupLabels = {
      beginner: { en: "beginner", zh: "新手" },
      strategic: { en: "strategic", zh: "战略" },
      explorer: { en: "explorer", zh: "探索" },
      wild_space: { en: "wild space", zh: "未知宇宙" },
    };
    catanStarfarersRoomSetup.textContent = setupLabels[mode]
      ? setupLabels[mode][language]
      : mode.replaceAll("_", " ");
    if (catanStarfarersRoomLanguage) {
      catanStarfarersRoomLanguage.textContent = language === "zh" ? "中文" : "English";
    }
    if (typeof setCatanStarfarersLanguage === "function") {
      setCatanStarfarersLanguage(language);
    }
  }
  updateRoomControlsForStatus(state.status);
  if (previousGame !== currentGameType) {
    if (typeof clearCastleComboState === "function") clearCastleComboState();
    if (typeof clearSelection === "function") clearSelection();
    if (typeof clearTargetSelection === "function") clearTargetSelection();
    if (typeof clearSkullSelection === "function") clearSkullSelection();
    if (typeof clearCaboState === "function") clearCaboState();
    if (typeof clearFlip7State === "function") clearFlip7State();
    if (typeof window.clearSpotsState === "function") window.clearSpotsState();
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
    if (typeof clearSkullState === "function") clearSkullState();
    if (typeof clearCatInBoxState === "function") clearCatInBoxState();
    if (typeof clearGangState === "function") clearGangState();
    if (typeof clearMismatchState === "function") clearMismatchState();
    if (typeof clearCitadelsState === "function") {
      clearCitadelsState();
    }
    if (typeof clearDecryptoState === "function") clearDecryptoState();
    if (typeof clearWordDecodeState === "function") clearWordDecodeState();
    if (typeof clearWavelengthState === "function") {
      clearWavelengthState();
    }
    if (typeof clearTagironState === "function") {
      clearTagironState();
    }
    if (typeof clearDaVinciCodeState === "function") {
      clearDaVinciCodeState();
    }
    if (typeof clearTuringMachineState === "function") {
      clearTuringMachineState();
    }
    if (typeof clearKronologicState === "function") {
      clearKronologicState();
    }
    if (typeof clearDrawGuessState === "function") clearDrawGuessState();
    if (typeof clearBlitzSketchState === "function") clearBlitzSketchState();
    if (typeof clearFakeArtistState === "function") clearFakeArtistState();
    if (typeof clearThingsInRingsState === "function") {
      clearThingsInRingsState();
    }
    if (typeof clearAidixitState === "function") clearAidixitState();
    if (typeof clearImpressionFlowerState === "function") clearImpressionFlowerState();
    if (typeof clearGizmosState === "function") {
      clearGizmosState();
    }
    if (typeof clearSplendorState === "function") clearSplendorState();
    if (typeof clearPokemonSplendorState === "function") clearPokemonSplendorState();
    if (typeof clearForestShuffleState === "function") {
      clearForestShuffleState();
    }
    if (typeof clearAbracaState === "function") clearAbracaState();
    if (typeof clearBlokusState === "function") clearBlokusState();
    if (typeof clearSkyeState === "function") {
      clearSkyeState();
    }
    if (typeof clearCarcassonneState === "function") clearCarcassonneState();
    if (typeof clearAzulState === "function") clearAzulState();
    if (typeof window.clearAzulSintraState === "function") window.clearAzulSintraState();
    if (typeof clearHalliState === "function") clearHalliState();
    if (typeof clearGoldRushState === "function") clearGoldRushState();
    if (typeof clearIncanGoldState === "function") clearIncanGoldState();
    if (typeof clearAgeOfWarState === "function") clearAgeOfWarState();
    if (typeof clearWanderingTowersState === "function") clearWanderingTowersState();
    if (typeof clearRaState === "function") {
      clearRaState();
    }
    if (typeof clearTucanoState === "function") {
      clearTucanoState();
    }
    if (typeof clearWitchsBrewState === "function") {
      clearWitchsBrewState();
    }
    if (typeof clearTactaState === "function") {
      clearTactaState();
    }
    if (typeof clearSubtextState === "function") {
      clearSubtextState();
    }
    if (typeof clearNineUpperState === "function") {
      clearNineUpperState();
    }
    if (typeof clearTakeTimeState === "function") clearTakeTimeState();
    if (typeof clearEternalDecksState === "function") clearEternalDecksState();
    if (typeof clearBombBustersState === "function") {
      clearBombBustersState();
    }
    if (typeof clearCatanStarfarersState === "function") {
      clearCatanStarfarersState();
    }
    if (typeof clearCenturyState === "function") {
      clearCenturyState();
    }
    if (typeof clearHanabiState === "function") clearHanabiState();
    if (typeof clearRebelPrincessState === "function") {
      clearRebelPrincessState();
    }
    if (typeof clearTexasHoldemState === "function") clearTexasHoldemState();
    if (typeof clearSixNimmtState === "function") clearSixNimmtState();
    if (typeof clearManilaState === "function") {
      clearManilaState();
    }
  }
  setGamePanelVisibility(currentGameType);
  if (typeof updateDrawGuessLanguageRow === "function") updateDrawGuessLanguageRow();
  if (typeof updateCyberPicturesConfigRow === "function") updateCyberPicturesConfigRow();
  if (typeof updateDecryptoPackRow === "function") updateDecryptoPackRow();
  if (typeof updateDecryptoBotRow === "function") updateDecryptoBotRow();
  if (typeof updateAidixitDeckRow === "function") updateAidixitDeckRow();
  if (typeof updateHalliConfigRow === "function") updateHalliConfigRow();
  updateGoldRushConfigRow();
  if (typeof updateAzulSintraConfigRow === "function") updateAzulSintraConfigRow();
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
  if (typeof window.updateMoonAdventureConfigUI === "function") window.updateMoonAdventureConfigUI();
  if (typeof window.updateJustOneConfigUI === "function") window.updateJustOneConfigUI();
  if (typeof window.updateDndStarterSetConfigUI === "function") window.updateDndStarterSetConfigUI();
  if (typeof window.updateMysterumConfigUI === "function") window.updateMysterumConfigUI();
  if (typeof updatePackStackConfigUI === "function") updatePackStackConfigUI();
  if (typeof window.updateSpotsConfigRow === "function") window.updateSpotsConfigRow();
  if (typeof updateCatPaletteConfigUI === "function") updateCatPaletteConfigUI();
  if (typeof window.updateNewYorkZooConfigUI === "function") window.updateNewYorkZooConfigUI();
  if (typeof window.updateImTheBossConfigRow === "function") window.updateImTheBossConfigRow();
  if (typeof window.updateBluffInZooConfigUI === "function") window.updateBluffInZooConfigUI();
  if (typeof updateWarChestConfigRow === "function") updateWarChestConfigRow();
  if (typeof window.updateOnitamaConfigRow === "function") window.updateOnitamaConfigRow();
  if (typeof window.updateWingspanConfigRow === "function") window.updateWingspanConfigRow();
  if (typeof updateEvergreenConfigUI === "function") updateEvergreenConfigUI();
  if (typeof window.updateFromageConfigUI === "function") window.updateFromageConfigUI();
  if (typeof updateInAGroveConfigRow === "function") updateInAGroveConfigRow();
  if (typeof updateWordSyncConfigRow === "function") updateWordSyncConfigRow();
  if (typeof updateYahtzeeConfigRow === "function") updateYahtzeeConfigRow();
  if (typeof updateArkNovaConfigRow === "function") updateArkNovaConfigRow();
  updateCitadelsConfigRow();
  if (typeof updateHanabiConfigRow === "function") updateHanabiConfigRow();
  updateTexasHoldemConfigRow();
  updateMismatchConfigRow();
  if (typeof updateGangConfigRow === "function") updateGangConfigRow();
  if (typeof updateWordDecodeConfigRow === "function") {
    updateWordDecodeConfigRow();
  }
  if (typeof updateImpressionConfigRow === "function") updateImpressionConfigRow();
  if (typeof updateBlitzSketchConfigRow === "function") updateBlitzSketchConfigRow();
  if (typeof updateFakeArtistConfigRow === "function") updateFakeArtistConfigRow();
  updateThingsInRingsConfigRow();
  if (typeof updateTuringMachineConfigRow === "function") {
    updateTuringMachineConfigRow();
  }
  if (typeof updateKronologicConfigRow === "function") {
    updateKronologicConfigRow();
  }
  if (typeof updateDavinciCodeConfigRow === "function") {
    updateDavinciCodeConfigRow();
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
  updateAutoSaveRow();
  updateReopenButton();
  playersList.innerHTML = "";
  const orderedPlayers = Array.isArray(state.players)
    ? [...state.players].sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0))
    : [];
  orderedPlayers.forEach((p, idx) => {
    const row = document.createElement("div");
    row.className = "player-row";
    const line = document.createElement("div");
    const tags = [];
    if (p.is_bot) tags.push("bot");
    if (p.ready) tags.push("ready");
    if (!p.connected) tags.push("offline");
    if (p.player_id === playerId) tags.push("you");
    line.textContent = `${p.seat + 1}. ${p.name} (${tags.join(", ") || "human"})`;
    row.appendChild(line);
    if (state.status === "lobby" && p.player_id === playerId) {
      const controls = document.createElement("div");
      controls.className = "player-controls";
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.textContent = "^";
      upBtn.title = "Move up";
      upBtn.disabled = idx === 0;
      upBtn.addEventListener("click", () => emitSeatMove("up"));
      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.textContent = "v";
      downBtn.title = "Move down";
      downBtn.disabled = idx === orderedPlayers.length - 1;
      downBtn.addEventListener("click", () => emitSeatMove("down"));
      controls.appendChild(upBtn);
      controls.appendChild(downBtn);
      row.appendChild(controls);
    }
    playersList.appendChild(row);
  });

  if (pendingReadyAfterJoin && pendingReadyRoomId === state.room_id) {
    pendingReadyAfterJoin = false;
    pendingReadyRoomId = null;
    if (state.status === "lobby") {
      const me = playerId ? state.players.find((p) => p.player_id === playerId) : null;
      if (!me || !me.ready) {
        socket.emit("room:ready", { room_id: state.room_id, ready: true });
      }
    }
  }
  updateGameReconnectButton();
  updateRoomActionButtons();
  const gameType = currentGameType;
  if (gameType && typeof ensureGameAssets === "function" && shouldLoadGameAssets(state) && !isGameAssetsLoaded(gameType)) {
    ensureGameAssets(gameType).then(() => {
      if (currentRoomState !== state || currentGameType !== gameType) return;
      renderRoomState(state);
      const gameState = lastGameStatePayload;
      if (gameState && gameState.room_id === state.room_id && gameState.game_type === gameType) {
        renderGameState(gameState);
      }
    }).catch(() => {
      // The asset loader displays the failure and its retry action.
    });
  }
}

function findPlayerName(view, playerId) {
  const player = view.players.find((p) => p.player_id === playerId);
  return player ? player.name : playerId;
}
