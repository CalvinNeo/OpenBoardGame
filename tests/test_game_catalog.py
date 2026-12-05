import json
import unittest

from fastapi.responses import Response

from app import api_list_games


class GameCatalogTests(unittest.IsolatedAsyncioTestCase):
    async def test_default_catalog_keeps_existing_format(self):
        games = await api_list_games()
        self.assertIsInstance(games, list)
        self.assertTrue(games)
        for game in games:
            self.assertNotIn("action_schema", game)
            self.assertNotIn("config_schema", game)
            self.assertTrue(all(isinstance(tag, dict) for tag in game["tags"]))

    async def test_compact_catalog_round_trips_all_picker_metadata(self):
        games = await api_list_games()
        compact = await api_list_games(compact=True)
        tags = {tag["id"]: tag for tag in compact["tags"]}
        expanded = [
            {**game, "tags": [tags[tag_id] for tag_id in game["tags"]]}
            for game in compact["games"]
        ]
        self.assertEqual(expanded, games)
        self.assertEqual(len(tags), len(compact["tags"]))
        self.assertEqual(set(tags), {tag_id for game in compact["games"] for tag_id in game["tags"]})
        self.assertEqual(compact["tags"], sorted(compact["tags"], key=lambda tag: tag["order"]))

    async def test_compact_catalog_avoids_repeated_tag_metadata(self):
        games = await api_list_games()
        compact = await api_list_games(compact=True)
        full_size = len(json.dumps(games, ensure_ascii=False).encode("utf-8"))
        compact_size = len(json.dumps(compact, ensure_ascii=False).encode("utf-8"))
        self.assertLess(compact_size, full_size * 0.7)
        for game in compact["games"]:
            self.assertTrue(all(isinstance(tag_id, str) for tag_id in game["tags"]))

    async def test_compact_catalog_is_cacheable_for_five_minutes(self):
        response = Response()
        await api_list_games(compact=True, response=response)
        self.assertEqual(response.headers["Cache-Control"], "public, max-age=300")


if __name__ == "__main__":
    unittest.main()
