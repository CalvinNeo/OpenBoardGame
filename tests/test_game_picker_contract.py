"""Check that Select Game filter and sort options stay wired to the shared client."""
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class GamePickerContractTests(unittest.TestCase):
    @staticmethod
    def _read(relative_path: str) -> str:
        return (ROOT / relative_path).read_text(encoding="utf-8")

    def setUp(self):
        self.index = self._read("static/index.html")
        self.room = self._read("static/room.js")

    def _select_values(self, select_id: str) -> list:
        block = re.search(rf'<select id="{select_id}">(.*?)</select>', self.index, re.S)
        self.assertIsNotNone(block, f"static/index.html has no select #{select_id}")
        return re.findall(r'<option value="([^"]*)"', block.group(1))

    def _sort_keys(self) -> set:
        keys = re.search(r"const GAME_SORT_KEYS = new Set\(\[(.*?)\]\);", self.room, re.S)
        self.assertIsNotNone(keys, "static/room.js has no GAME_SORT_KEYS set")
        return set(re.findall(r'"([^"]+)"', keys.group(1)))

    def test_player_filter_offers_eleven_or_more(self):
        self.assertIn("11+", self._select_values("playerCountFilter"))

    def test_sort_offers_updated(self):
        self.assertIn("updated", self._select_values("gameSortSelect"))

    def test_every_sort_option_is_a_known_sort_key(self):
        offered = {value for value in self._select_values("gameSortSelect") if value}
        self.assertEqual(offered, self._sort_keys())

    def test_sort_offers_only_requested_options_in_order(self):
        self.assertEqual(self._select_values("gameSortSelect"), ["recent", "updated", "dev_order", "alpha", "weight"])
        block = re.search(r'<select id="gameSortSelect">(.*?)</select>', self.index, re.S)
        self.assertEqual(re.findall(r'<option[^>]*>([^<]*)</option>', block.group(1)),
                         ["Played", "Updated", "Development", "Alphabet", "Weight"])

    def test_reverse_checkbox_shares_the_sort_caption(self):
        caption = re.search(r'<div class="game-sort-caption">(.*?)</div>', self.index, re.S)
        self.assertIsNotNone(caption)
        self.assertIn('<label for="gameSortSelect">Sort</label>', caption.group(1))
        self.assertIn('<input id="gameSortReverse" type="checkbox"', caption.group(1))
        self.assertIn('for="gameSortReverse"', caption.group(1))

    def test_reverse_selection_is_saved_and_restored(self):
        self.assertIn('const GAME_SORT_REVERSE_KEY = "openboardgame:game_sort_reverse";', self.room)
        self.assertIn('gameSortReverse.addEventListener("change"', self.room)
        self.assertIn('gameSortReverse.checked = loadStoredGameSortReverse();', self.room)

    def test_player_filter_reads_open_ended_counts(self):
        self.assertIn('raw.endsWith("+")', self.room)
        self.assertIn("count >= playerFilter.count", self.room)

    def test_played_sorts_most_recent_first(self):
        self.assertIn('if (sortKey === "recent")', self.room)
        self.assertIn("return aRank - bRank;", self.room)

    def test_played_records_only_confirmed_active_games(self):
        creating = self.room.split("function createRoomForGame(", 1)[1].split("function showCreateRoomGameStep()", 1)[0]
        self.assertNotIn("recordRecentGame(", creating)
        self.assertIn('if (state?.room_id && state.status === "in_game" && !state.initialization)', self.room)

    def test_updated_sorts_oldest_first(self):
        self.assertIn('if (sortKey === "updated")', self.room)
        self.assertIn("const diff = aUpdated - bUpdated;", self.room)

    def test_game_list_rows_do_not_stretch_when_filtered(self):
        styles = self._read("static/style.css")
        game_list = re.search(r"^\.game-list\s*\{([^}]+)\}", styles, re.M)
        self.assertIsNotNone(game_list, "static/style.css has no .game-list rule")
        self.assertRegex(game_list.group(1), r"\balign-content:\s*start\s*;")

    def test_filter_menu_contains_player_favorite_and_type_controls(self):
        menu = re.search(r'<details id="gameFilterDetails".*?</details>', self.index, re.S)
        self.assertIsNotNone(menu)
        self.assertIn('id="playerCountFilter"', menu.group())
        self.assertIn('id="favoriteGamesFilter"', menu.group())
        self.assertIn('id="gameTypeFilters"', menu.group())
        self.assertNotIn('id="gameTypeFilterDetails"', self.index)

    def test_settings_offer_favorites_backup_and_import(self):
        settings = re.search(r'<section id="settingsModal".*?</section>', self.index, re.S)
        self.assertIsNotNone(settings)
        for control_id in ("favoriteGamesExportBtn", "favoriteGamesImportBtn"):
            self.assertIn(f'id="{control_id}"', settings.group())
        self.assertNotIn('id="favoriteGamesImportInput"', settings.group())
        self.assertIn("navigator.clipboard.readText()", self.room)
        self.assertIn("copyTextToClipboard(JSON.stringify(backup, null, 2))", self.room)

    def test_settings_backup_covers_game_settings_and_preferences(self):
        settings = re.search(r'<section id="settingsModal".*?</section>', self.index, re.S)
        self.assertIsNotNone(settings)
        for control_id in ("gameSettingsSummary", "gameSettingsClearBtn"):
            self.assertIn(f'id="{control_id}"', settings.group())
        self.assertIn('const SETTINGS_BACKUP_TYPE = "openboardgame:settings";', self.room)
        self.assertIn('const GAME_SETTINGS_KEY = "openboardgame:game_settings";', self.room)
        self.assertIn("function buildSettingsBackup()", self.room)
        self.assertIn("function importSettingsBackup(text)", self.room)
        self.assertIn("function rememberGameSettings(gameId, config)", self.room)
        self.assertIn("function restoreSavedSettingsIntoLobby(state)", self.room)
        self.assertIn("window.obgGameSettings = {", self.room)
        # The older favorites-only backup must still import.
        self.assertIn("backup.type === FAVORITE_GAMES_BACKUP_TYPE", self.room)

    def test_settings_offer_input_zoom_toggle_enabled_by_default(self):
        settings = re.search(r'<section id="settingsModal".*?</section>', self.index, re.S)
        self.assertIsNotNone(settings)
        self.assertIn('id="disableInputZoomToggle" type="checkbox" checked', settings.group())
        self.assertIn('const DISABLE_INPUT_ZOOM_KEY = "openboardgame:disable_input_zoom";', self.room)
        self.assertIn('applyInputZoomPreference(readRoomStorage(DISABLE_INPUT_ZOOM_KEY) !== "false")', self.room)
        self.assertIn("html.disable-input-zoom .input-zoom-guard", self._read("static/style.css"))

    def test_filter_selections_are_saved_and_restored(self):
        self.assertIn('const GAME_FILTERS_KEY = "openboardgame:game_filters";', self.room)
        self.assertIn("function restoreStoredGameFilters()", self.room)
        self.assertIn("function saveStoredGameFilters()", self.room)
        self.assertIn("restoreStoredGameFilters();", self.room)
        opening = self.room.split("async function openCreateRoomModal()", 1)[1].split("function closeCreateRoomModal()", 1)[0]
        self.assertNotIn("selectedGameTagIds.clear()", opening)
        self.assertNotIn("favoriteGamesFilter.checked = false", opening)
        self.assertNotIn('playerCountFilter.value = ""', opening)

    def test_favorites_import_offers_manual_paste_when_clipboard_is_unavailable(self):
        for control_id in ("favoriteGamesPasteForm", "favoriteGamesPasteInput", "favoriteGamesPasteCancelBtn"):
            self.assertIn(f'id="{control_id}"', self.index)
        self.assertIn('favoriteGamesPasteForm.addEventListener("submit"', self.room)
        self.assertIn('favoriteGamesPasteForm.classList.remove("hidden")', self.room)
        self.assertNotIn("Clipboard access requires HTTPS", self.room)

    def test_game_list_preload_and_fetch_use_the_same_compact_catalog(self):
        self.assertIn('href="/api/games?compact=true" as="fetch"', self.index)
        self.assertIn('fetch("/api/games?compact=true", {', self.room)
        self.assertIn('cache: refresh ? "no-cache" : "default"', self.room)

    def test_opening_game_picker_preserves_the_cached_list(self):
        opening = self.room.split("async function openCreateRoomModal()", 1)[1].split("function closeCreateRoomModal()", 1)[0]
        self.assertNotIn("cachedGameList = null", opening)
        self.assertIn("await applyGameFilters();", opening)
        self.assertIn("gameListFetchedAt >= GAME_LIST_CACHE_TTL", opening)
        self.assertIn("fetchGameList(true).then", opening)


if __name__ == "__main__":
    unittest.main()
