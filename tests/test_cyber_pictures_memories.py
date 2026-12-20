"""Download Memories export for Cyber Pictures: compact photos and a safe endpoint."""

import base64
import io
import os
import random
import re
import sys
import threading
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

from PIL import Image

import app
from game import cyber_pictures as cp

_DATA_URL_RE = re.compile(r'src="data:([^;]+);base64,([^"]+)"')


def _noisy_image(size=(800, 600), seed=1, mode="RGB"):
    rng = random.Random(seed)
    payload = rng.randbytes(size[0] * size[1] * len(mode))
    return Image.frombytes(mode, size, payload)


def _write_jpeg(path, image, quality=95):
    image.convert("RGB").save(path, format="JPEG", quality=quality)
    return Path(path)


def _matrix(filenames):
    rows = ["A", "B", "C", "D"]
    cols = ["1", "2", "3", "4"]
    return [
        {"id": f"{rows[i // 4]}{cols[i % 4]}", "filename": name, "url": f"/static/cards/{name}"}
        for i, name in enumerate(filenames)
    ]


def _state(matrices):
    return {
        "turn_order": [],
        "player_meta": {},
        "players": {},
        "config": {},
        "phase": "scoring",
        "round_history": [
            {
                "round": index + 1,
                "matrix": matrix,
                "players": [],
                "submissions": {},
                "guesses": {},
                "reveal": [],
                "round_scores": [],
            }
            for index, matrix in enumerate(matrices)
        ],
    }


class CyberPicturesMemoriesPhotoTests(unittest.TestCase):
    def setUp(self):
        self._tmp = TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.image_dir = Path(self._tmp.name)
        self._dir_patch = mock.patch.object(cp, "_IMAGE_DIR", self.image_dir)
        self._dir_patch.start()
        self.addCleanup(self._dir_patch.stop)
        cp._memories_thumb_cache.clear()
        self.addCleanup(cp._memories_thumb_cache.clear)

    def _data_urls(self, html):
        return _DATA_URL_RE.findall(html)

    def test_target_photos_are_downscaled_in_the_export(self):
        names = []
        raw_bytes = 0
        for index in range(3):
            path = _write_jpeg(self.image_dir / f"photo-{index}.jpg", _noisy_image(seed=index))
            names.append(path.name)
            raw_bytes += path.stat().st_size
        matrix = _matrix([names[i % 3] for i in range(16)])
        html = cp.build_memories_html(_state([matrix, matrix]), "room-a")

        urls = self._data_urls(html)
        self.assertEqual(len(urls), 32)
        for mime, encoded in urls:
            self.assertEqual(mime, "image/jpeg")
            with Image.open(io.BytesIO(base64.b64decode(encoded))) as thumb:
                self.assertLessEqual(max(thumb.size), cp._MEMORIES_THUMB_MAX)
        # The same photo must produce the same compact data URL every time it appears.
        self.assertEqual(len({encoded for _, encoded in urls}), 3)
        # 32 embedded copies of the full-size photos would be ~11 MB of base64.
        full_size_export = len(urls) * (raw_bytes / 3) * 4 / 3
        self.assertLess(len(html.encode("utf-8")), full_size_export * 0.25)

    def test_each_photo_is_encoded_once_and_cached_across_exports(self):
        paths = [
            _write_jpeg(self.image_dir / f"photo-{index}.jpg", _noisy_image(seed=index))
            for index in range(3)
        ]
        matrix = _matrix([paths[i % 3].name for i in range(16)])
        state = _state([matrix, matrix])
        with mock.patch.object(cp, "_thumbnail_bytes", wraps=cp._thumbnail_bytes) as spy:
            first = cp.build_memories_html(state, "room-b")
            second = cp.build_memories_html(state, "room-b")
        self.assertEqual(spy.call_count, 3)
        self.assertEqual(self._data_urls(first), self._data_urls(second))
        self.assertLessEqual(len(cp._memories_thumb_cache), 3)

    def test_cache_is_invalidated_when_a_photo_changes(self):
        path = self.image_dir / "photo.jpg"
        _write_jpeg(path, _noisy_image(seed=1))
        first = cp._memories_image_src(path.name)
        _write_jpeg(path, _noisy_image(seed=2, size=(640, 480)))
        stamp = path.stat().st_mtime_ns + 10_000_000_000
        os.utime(path, ns=(stamp, stamp))
        second = cp._memories_image_src(path.name)
        self.assertIsNotNone(first)
        self.assertNotEqual(first, second)

    def test_export_falls_back_to_original_bytes_without_pillow(self):
        path = _write_jpeg(self.image_dir / "photo.jpg", _noisy_image(seed=3))
        raw = path.read_bytes()
        expected = "data:image/jpeg;base64," + base64.b64encode(raw).decode("ascii")
        with mock.patch.dict(sys.modules, {"PIL": None, "PIL.Image": None, "PIL.ImageOps": None}):
            self.assertEqual(cp._memories_image_src(path.name), expected)

    def test_small_photo_is_never_grown(self):
        path = _write_jpeg(self.image_dir / "tiny.jpg", _noisy_image(size=(32, 32), seed=4))
        src = cp._memories_image_src(path.name)
        self.assertIsNotNone(src)
        _, encoded = src.split(",", 1)
        self.assertLessEqual(len(base64.b64decode(encoded)), path.stat().st_size)

    def test_transparent_photo_is_flattened_to_jpeg(self):
        path = self.image_dir / "transparent.png"
        _noisy_image(size=(800, 600), seed=5, mode="RGBA").save(path, format="PNG")
        src = cp._memories_image_src(path.name)
        self.assertTrue(src.startswith("data:image/jpeg;base64,"))
        with Image.open(io.BytesIO(base64.b64decode(src.split(",", 1)[1]))) as thumb:
            self.assertEqual(thumb.mode, "RGB")
            self.assertLessEqual(max(thumb.size), cp._MEMORIES_THUMB_MAX)

    def test_missing_or_unsafe_filenames_render_a_placeholder(self):
        with TemporaryDirectory() as other_dir:
            _write_jpeg(Path(other_dir) / "outside.jpg", _noisy_image(seed=6))
            relative = os.path.relpath(Path(other_dir) / "outside.jpg", self.image_dir)
            matrix = _matrix([relative, "missing.jpg"] + [""] * 14)
        html = cp.build_memories_html(_state([matrix]), "room-c")
        html = cp.build_memories_html(_state([matrix]), "room-c")
        self.assertIn("No image", html)
        self.assertEqual(self._data_urls(html), [])
        self.assertIsNone(cp._memories_image_src("../outside.jpg"))


class MemoriesEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._original_rooms = dict(app.ROOMS)
        app.ROOMS.clear()

    async def asyncTearDown(self):
        app.ROOMS.clear()
        app.ROOMS.update(self._original_rooms)

    async def test_endpoint_builds_off_the_event_loop_from_a_snapshot(self):
        state = _state([_matrix([f"photo-{i}.jpg" for i in range(16)])])
        state["game_start_time"] = 1_700_000_000
        room = app.Room("mem-room", game_type="cyber_pictures", status="in_game", game_state=state)
        app.ROOMS[room.room_id] = room
        seen = {}

        def spy(builder_state, room_id=None):
            seen["thread"] = threading.current_thread()
            seen["state"] = builder_state
            seen["room_id"] = room_id
            return "<html>ok</html>"

        # The room server resolves the builder from the registered game class.
        with mock.patch.object(cp.CyberPicturesGame, "download_memories", staticmethod(spy)):
            response = await app.download_room_memories(room.room_id)

        self.assertEqual(response.body, b"<html>ok</html>")
        self.assertIsNot(seen["thread"], threading.main_thread())
        self.assertIsNot(seen["state"], room.game_state)
        self.assertEqual(seen["state"]["round_history"], state["round_history"])
        self.assertEqual(seen["room_id"], room.room_id)
        self.assertIn("cyber_pictures-", response.headers["content-disposition"])


class RoomDownloadContractTests(unittest.TestCase):
    def test_room_js_gives_download_bodies_their_own_longer_budget(self):
        source = (Path(__file__).resolve().parent.parent / "static" / "room.js").read_text(encoding="utf-8")
        request_timeout = re.search(r"const ROOM_REQUEST_TIMEOUT = (\d+);", source)
        download_timeout = re.search(r"const ROOM_DOWNLOAD_IDLE_TIMEOUT = (\d+);", source)
        self.assertIsNotNone(request_timeout)
        self.assertIsNotNone(download_timeout)
        self.assertGreater(int(download_timeout.group(1)), int(request_timeout.group(1)))
        body = source.split("async function downloadRoomFile", 1)[1].split("function parseDownloadFilename", 1)[0]
        self.assertIn("armTimeout(ROOM_DOWNLOAD_IDLE_TIMEOUT)", body)
        self.assertEqual(body.count("armTimeout(ROOM_DOWNLOAD_IDLE_TIMEOUT)"), 2)


if __name__ == "__main__":
    unittest.main()
