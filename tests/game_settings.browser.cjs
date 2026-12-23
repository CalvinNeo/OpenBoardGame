const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.ROOM_TEST_URL || 'http://127.0.0.1:8794';
const output = 'tmp/game-settings';
const settingsKey = 'openboardgame:game_settings';
const GAME = 'kariba';

async function openControls(page) {
  await page.evaluate(() => setRoomControlsCollapsed(false));
  await page.locator('#roomControlsBody').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
}

async function importBackup(page, backup) {
  await page.evaluate(text => navigator.clipboard.writeText(text), typeof backup === 'string' ? backup : JSON.stringify(backup));
  await page.locator('#favoriteGamesImportBtn').click();
  await page.waitForFunction(() => !favoriteGamesImportBtn.disabled);
}

async function readStoredSettings(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}'), settingsKey);
}

async function checkSettingsLayout(page, width, name) {
  await page.setViewportSize({ width, height: 900 });
  const result = await page.evaluate(() => {
    const content = document.querySelector('#settingsModal .modal-content');
    const bounds = content.getBoundingClientRect();
    const buttons = [...content.querySelectorAll('button')]
      .filter(button => !button.closest('.hidden') && button.getBoundingClientRect().width > 0)
      .map(button => button.getBoundingClientRect());
    const overlaps = buttons.some((first, index) => buttons.some((second, other) => other > index
      && first.left < second.right - 1 && second.left < first.right - 1
      && first.top < second.bottom - 1 && second.top < first.bottom - 1));
    return {
      fits: bounds.left >= 0 && bounds.right <= innerWidth + 1 && bounds.top >= 0 && bounds.bottom <= innerHeight + 1,
      pageFits: document.documentElement.scrollWidth <= innerWidth,
      buttonsInside: buttons.every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1),
      overlaps,
    };
  });
  assert.equal(result.fits, true, `${width}: settings dialog fits`);
  assert.equal(result.pageFits, true, `${width}: no page horizontal scroll`);
  assert.equal(result.buttonsInside, true, `${width}: buttons stay inside the dialog`);
  assert.equal(result.overlaps, false, `${width}: buttons do not overlap`);
  await page.screenshot({ path: `${output}/${name}-${width}.png` });
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    hasTouch: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  try {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected && cachedGameList);
    await page.evaluate(() => {
      playerName = 'Settings host';
      window.roomConfigEvents = [];
      socket.onAnyOutgoing((event, payload) => {
        if (event === 'room:create' || event === 'room:start') {
          window.roomConfigEvents.push({ event, payload: JSON.parse(JSON.stringify(payload)) });
        }
      });
    });

    // Starting a game stores the setup that was actually sent.
    await page.evaluate(gameId => createRoomForGame(gameId), GAME);
    await page.waitForFunction(gameId => roomSessionReady && currentGameType === gameId && isGameAssetsLoaded(gameId), GAME);
    await openControls(page);
    assert.equal(await page.locator('#karibaRoundsSelect').inputValue(), '1');
    assert.equal(await page.locator('#karibaOpenDraw').isChecked(), false);
    await page.evaluate(() => socket.emit('room:add_bot', { room_id: roomId }));
    await page.waitForFunction(() => currentRoomState.players.length === 2);
    await page.locator('#karibaRoundsSelect').selectOption('3');
    await page.locator('#karibaOpenDraw').check();
    await page.waitForFunction(() => !document.getElementById('startBtn').disabled);
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => currentRoomState.status === 'in_game');
    const startPayload = await page.evaluate(() => window.roomConfigEvents.filter(entry => entry.event === 'room:start').at(-1));
    assert.deepEqual(startPayload.payload.config, { rounds: 3, open_draw: true });
    const savedAfterStart = await readStoredSettings(page);
    assert.deepEqual(savedAfterStart[GAME].config, { rounds: 3, open_draw: true });
    assert.equal(savedAfterStart[GAME].seed, undefined);
    console.log('Saved setup choices after starting a game');

    // A new room of the same game is created with the stored setup and shows it.
    await page.evaluate(gameId => createRoomForGame(gameId), GAME);
    await page.waitForFunction(gameId => roomSessionReady && currentGameType === gameId && currentRoomState.status === 'lobby', GAME);
    const createPayload = await page.evaluate(() => window.roomConfigEvents.filter(entry => entry.event === 'room:create').at(-1));
    assert.deepEqual(createPayload.payload.config, { rounds: 3, open_draw: true });
    await page.waitForFunction(() => currentRoomState.game_config.rounds === 3 && currentRoomState.game_config.open_draw === true);
    await page.waitForFunction(() => document.getElementById('karibaRoundsSelect').value === '3'
      && document.getElementById('karibaOpenDraw').checked);
    console.log('Reused stored setup in a new room');

    // Controls that do not mirror room.game_config are still filled once per room.
    await page.evaluate(() => {
      document.getElementById('karibaRoundsSelect').value = '1';
      document.getElementById('karibaOpenDraw').checked = false;
      lobbySettingsRestore.attempts = 0;
      lobbySettingsRestore.done = false;
      scheduleLobbySettingsRestore(currentRoomState);
    });
    await page.waitForFunction(() => document.getElementById('karibaRoundsSelect').value === '3'
      && document.getElementById('karibaOpenDraw').checked);
    // After the player edits the card, the stored setup no longer overwrites it.
    await page.locator('#karibaRoundsSelect').selectOption('1');
    await page.locator('#karibaOpenDraw').uncheck();
    await page.evaluate(() => {
      lobbySettingsRestore.attempts = 0;
      lobbySettingsRestore.done = false;
      scheduleLobbySettingsRestore(currentRoomState);
    });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#karibaRoundsSelect').inputValue(), '1');
    assert.equal(await page.locator('#karibaOpenDraw').isChecked(), false);
    console.log('Control restore respects player edits');

    // A setup chosen in a create dialog wins over the stored one.
    await page.evaluate(() => rememberGameSettings('forest_shuffle', { language: 'zh' }));
    await page.evaluate(() => createRoomForGame('forest_shuffle', { language: 'en' }));
    await page.waitForFunction(() => roomSessionReady && currentGameType === 'forest_shuffle');
    assert.equal(await page.evaluate(() => currentRoomState.game_config.language), 'en');
    await page.evaluate(() => openCreateRoomModal());
    await page.waitForFunction(() => !createRoomModal.classList.contains('hidden') && cachedGameList);
    await page.evaluate(() => selectGameFromModal('forest_shuffle'));
    await page.waitForFunction(() => document.activeElement?.id === 'forestShuffleChineseBtn');
    await page.evaluate(() => closeCreateRoomModal());
    console.log('Explicit create setup wins; setup dialogs prefer the last used choice');

    // The Crew and Guandan setup steps also start from the last used choices.
    await page.evaluate(() => {
      rememberGameSettings('the_crew', { edition: 1 });
      rememberGameSettings('guandan', { bot_mode: 'heuristic', bot_think_time_ms: 9000 });
    });
    await page.evaluate(() => openCreateRoomModal());
    await page.waitForFunction(() => !createRoomModal.classList.contains('hidden') && cachedGameList);
    await page.evaluate(() => selectGameFromModal('the_crew'));
    await page.waitForFunction(() => document.querySelector('#theCrewSetupStep [data-the-crew-edition="1"]')?.getAttribute('aria-pressed') === 'true');
    assert.equal(await page.locator('#theCrewSetupStep [data-the-crew-edition="2"]').getAttribute('aria-pressed'), 'false');
    await page.locator('#theCrewSetupCreate').click();
    await page.waitForFunction(() => roomSessionReady && currentGameType === 'the_crew' && currentRoomState.game_config.edition === 1);
    await page.evaluate(() => openCreateRoomModal());
    await page.waitForFunction(() => !createRoomModal.classList.contains('hidden') && cachedGameList);
    await page.evaluate(() => selectGameFromModal('guandan'));
    await page.waitForFunction(() => !document.getElementById('guandanSetupStep').classList.contains('hidden'));
    assert.equal(await page.locator('#guandanBotModeSelect').inputValue(), 'heuristic');
    assert.equal(await page.locator('#guandanThinkTimeInput').inputValue(), '9');
    await page.locator('#guandanSetupCreateBtn').click();
    await page.waitForFunction(() => roomSessionReady && currentGameType === 'guandan'
      && currentRoomState.game_config.bot_mode === 'heuristic' && currentRoomState.game_config.bot_think_time_ms === 9000);
    await page.evaluate(() => closeCreateRoomModal());
    console.log('The Crew and Guandan setup steps prefer the last used choices');

    await page.evaluate(() => rememberGameSettings('catan_starfarers', { language: 'zh', setup_mode: 'explorer' }));
    await page.evaluate(() => openCreateRoomModal());
    await page.waitForFunction(() => !createRoomModal.classList.contains('hidden') && cachedGameList);
    await page.evaluate(() => selectGameFromModal('catan_starfarers'));
    await page.waitForFunction(() => !document.getElementById('catanStarfarersSetupStep').classList.contains('hidden'));
    assert.equal(await page.locator('[data-catan-starfarers-language="zh"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-catan-starfarers-setup="explorer"]').getAttribute('title'), 'Last used');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.catanStarfarersSetup), 'explorer');
    await page.evaluate(() => closeCreateRoomModal());
    console.log('CATAN: Starfarers setup step prefers the last used language and layout');

    // Backup and restore cover game settings and preferences.
    await page.locator('#settingsBtn').click();
    await page.waitForFunction(() => !settingsModal.classList.contains('hidden'));
    assert.match(await page.locator('#gameSettingsSummary').textContent(), /saved for 5 games/);
    await page.locator('#favoriteGamesExportBtn').click();
    await page.waitForFunction(() => !favoriteGamesExportBtn.disabled);
    const exported = await page.evaluate(async () => JSON.parse(await navigator.clipboard.readText()));
    assert.equal(exported.type, 'openboardgame:settings');
    assert.equal(exported.version, 1);
    assert.deepEqual(exported.game_settings[GAME].config, { rounds: 3, open_draw: true });
    assert.deepEqual(exported.game_settings.forest_shuffle.config, { language: 'zh' });
    assert.deepEqual(exported.game_settings.the_crew.config, { edition: 1 });
    assert.deepEqual(exported.game_settings.guandan.config, { bot_mode: 'heuristic', bot_think_time_ms: 9000 });
    assert.deepEqual(exported.game_settings.catan_starfarers.config, { language: 'zh', setup_mode: 'explorer' });
    assert.equal(typeof exported.preferences.disable_input_zoom, 'boolean');
    assert.equal(typeof exported.preferences.game_sort, 'string');
    console.log('Copy backup includes game settings and preferences');

    const backup = {
      type: 'openboardgame:settings',
      version: 1,
      game_ids: ['kariba'],
      preferences: {
        disable_double_tap_zoom: false,
        turn_sound: true,
        auto_ready: false,
        game_sort: 'weight',
        game_sort_reverse: true,
        game_filters: { players: '2', favorites_only: true, tag_ids: ['card'] },
      },
      game_settings: {
        kariba: { config: { rounds: 1, open_draw: false } },
        future_game: { config: { mode: 'x' } },
      },
    };
    await importBackup(page, backup);
    assert.match(await page.locator('#favoriteGamesStatus').textContent(), /Restored 2 game settings/);
    assert.match(await page.locator('#favoriteGamesStatus').textContent(), /Preferences updated/);
    const restored = await readStoredSettings(page);
    assert.deepEqual(restored.kariba.config, { rounds: 1, open_draw: false });
    assert.deepEqual(restored.future_game.config, { mode: 'x' });
    assert.equal(await page.locator('#turnSoundToggle').isChecked(), true);
    assert.equal(await page.locator('#disableDoubleTapZoomToggle').isChecked(), false);
    assert.equal(await page.locator('#autoReadyToggle').isChecked(), false);
    assert.equal(await page.evaluate(() => loadStoredGameSort()), 'weight');
    console.log('Paste & import restores game settings and preferences');

    const beforeInvalid = await readStoredSettings(page);
    for (const invalid of [
      { ...backup, version: 2 },
      { ...backup, game_settings: [] },
      { ...backup, game_settings: { 'Bad Id': { config: { a: 1 } } } },
      { ...backup, game_settings: { kariba: { config: 'nope' } } },
      { ...backup, preferences: { game_sort: 'nope' } },
      { ...backup, preferences: { turn_sound: 'yes' } },
      { ...backup, preferences: 'nope' },
    ]) {
      await importBackup(page, invalid);
      assert.match(await page.locator('#favoriteGamesStatus').textContent(), /Import failed:/);
      assert.deepEqual(await readStoredSettings(page), beforeInvalid);
    }
    // The older favorites-only backup still imports.
    await importBackup(page, { type: 'openboardgame:favorites', version: 1, game_ids: ['cabo'] });
    assert.match(await page.locator('#favoriteGamesStatus').textContent(), /Imported 1 new favorites/);
    console.log('Invalid backups are rejected; the favorites-only format still imports');

    // Seeds and credentials never enter the stored setup or a backup.
    const sanitized = await page.evaluate(() => {
      rememberGameSettings('kariba', { rounds: 3, open_draw: true, seed: 12345, api_key: 'sk-secret' });
      return getSavedGameConfig('kariba');
    });
    assert.deepEqual(sanitized, { rounds: 3, open_draw: true });
    console.log('Seeds and credentials are stripped');

    for (const width of [320, 390, 1024, 1440]) await checkSettingsLayout(page, width, 'settings');

    await page.locator('#gameSettingsClearBtn').click();
    assert.match(await page.locator('#gameSettingsClearBtn').textContent(), /Tap again to clear/);
    await page.locator('#gameSettingsClearBtn').click();
    assert.deepEqual(await readStoredSettings(page), {});
    assert.match(await page.locator('#gameSettingsSummary').textContent(), /saved here after you start it/);
    console.log('Clear game settings needs a second tap and empties storage');

    await page.evaluate(() => rememberGameSettings('kariba', { rounds: 3, open_draw: true }));
    await page.reload();
    await page.waitForFunction(() => typeof socket !== 'undefined' && socket.connected);
    assert.deepEqual(await page.evaluate(() => getSavedGameConfig('kariba')), { rounds: 3, open_draw: true });
    console.log('Stored setup survives a reload');
    assert.deepEqual(errors, [], 'Browser errors');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
