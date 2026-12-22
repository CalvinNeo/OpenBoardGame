import json
import os
import sys
import threading
import tracemalloc
import unittest
from array import array
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from game import decrypto, decrypto_ai


class DecryptoModelLoadingTests(unittest.TestCase):
    def test_text_embeddings_keep_precision_with_compact_storage(self):
        values = [index / 301 for index in range(300)]
        with TemporaryDirectory() as directory:
            path = Path(directory) / "vectors.vec"
            path.write_text("2 300\n山 " + " ".join(map(str, values)) + "\n河 " +
                            " ".join(map(str, reversed(values))) + "\n", encoding="utf-8")
            vectors = decrypto_ai._load_embeddings_text(path, 2, True)
        self.assertIsInstance(vectors["山"], array)
        self.assertEqual(list(vectors["山"]), values)
        old_size = sys.getsizeof(values) + sum(sys.getsizeof(value) for value in values)
        self.assertLess(sys.getsizeof(vectors["山"]), old_size / 3)
        model = decrypto_ai.WordVectorModel(vectors)
        reference = decrypto_ai.WordVectorModel({word: list(vec) for word, vec in vectors.items()})
        self.assertEqual(model.top_similar("山", 2), reference.top_similar("山", 2))

    def test_json_embeddings_are_compact_and_respect_word_limit(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "vectors.jsonl"
            path.write_text("\n".join(json.dumps({"word": word, "vector": [0.1, 0.2]})
                                      for word in ["山", "河"]), encoding="utf-8")
            vectors = decrypto_ai._load_embeddings_json(path, 1, True)
        self.assertEqual(list(vectors), ["山"])
        self.assertIsInstance(vectors["山"], array)

    def test_missing_or_invalid_limits_keep_safe_defaults(self):
        with TemporaryDirectory() as directory, \
             patch.object(decrypto_ai, "_assets_dir", return_value=Path(directory)), \
             patch.dict(os.environ, {}, clear=True):
            for limits in ({}, {"max_words": 0, "max_vector_mb": "invalid"}):
                with self.subTest(limits=limits):
                    path = Path(directory) / "decrypto_embeddings_config.json"
                    path.write_text(json.dumps(limits), encoding="utf-8")
                    config = decrypto_ai._load_embedding_config()
                    self.assertEqual(config["max_words"], 20000)
                    self.assertEqual(config["max_vector_mb"], 64)
            with patch.dict(os.environ, {"DECRYPTO_EMBEDDINGS_MAX_WORDS": "-1",
                                         "DECRYPTO_EMBEDDINGS_MAX_VECTOR_MB": "0"}):
                config = decrypto_ai._load_embedding_config()
                self.assertEqual(config["max_words"], 20000)
                self.assertEqual(config["max_vector_mb"], 64)

    def test_environment_limits_reach_the_loader(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "vectors.vec"
            path.touch()
            settings = {
                "DECRYPTO_EMBEDDINGS": str(path),
                "DECRYPTO_EMBEDDINGS_MAX_WORDS": "123",
                "DECRYPTO_EMBEDDINGS_MAX_VECTOR_MB": "2",
                "DECRYPTO_EMBEDDINGS_CJK_ONLY": "false",
            }
            with patch.dict(os.environ, settings, clear=True), \
                 patch.object(decrypto_ai, "_load_embeddings_text", return_value={"山": [1, 0]}) as loader:
                decrypto_ai._load_embeddings()
            loader.assert_called_once_with(
                path, 123, False, 2 * 1024 * 1024,
                priority_words=None, filter_traditional=True,
            )

    def test_streaming_loaders_stop_at_vector_budget(self):
        # A legacy 240k-word config must still obey the independent byte limit.
        for suffix, content, loader in [
            (".vec", "4 2\n山 1 0\n山 1 0\n河 0 1\n海 1 1\n", decrypto_ai._load_embeddings_text),
            (".jsonl", "\n".join(json.dumps({"word": word, "vector": [1, 0]})
                                 for word in ["山", "山", "河", "海"]), decrypto_ai._load_embeddings_json),
        ]:
            with self.subTest(suffix=suffix), TemporaryDirectory() as directory:
                path = Path(directory) / ("vectors" + suffix)
                path.write_text(content, encoding="utf-8")
                vectors = loader(path, 240000, True, max_vector_bytes=32)
                self.assertEqual(list(vectors), ["山", "河"])
                self.assertEqual(sum(len(vec) * vec.itemsize for vec in vectors.values()), 32)

    def test_unspecified_word_limit_does_not_load_the_entire_file(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "vectors.vec"
            path.write_text("".join(f"词{index} 1 0\n" for index in range(20001)), encoding="utf-8")
            vectors = decrypto_ai._load_embeddings_text(path, None, True)
            self.assertEqual(len(vectors), 20000)

    def test_large_json_is_rejected_before_materializing_python_floats(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "vectors.json"
            path.write_text(json.dumps({"山": [0.1] * 100}), encoding="utf-8")
            with patch.object(decrypto_ai.json, "load") as loader:
                vectors = decrypto_ai._load_embeddings_json(path, 1, True, max_vector_bytes=1024)
            loader.assert_not_called()
            self.assertEqual(vectors, {})

    def test_small_json_formats_keep_their_word_limit(self):
        for content in [
            {"山": [1, 0], "河": [0, 1]},
            {"vectors": {"山": [1, 0], "河": [0, 1]}},
            [{"word": "山", "vector": [1, 0]}, {"word": "河", "vector": [0, 1]}],
            [["山", [1, 0]], ["河", [0, 1]]],
        ]:
            with self.subTest(content=content), TemporaryDirectory() as directory:
                path = Path(directory) / "vectors.json"
                path.write_text(json.dumps(content), encoding="utf-8")
                vectors = decrypto_ai._load_embeddings_json(path, 1, True)
                self.assertEqual(list(vectors), ["山"])

    def test_top_similar_preserves_ranking_and_expanding_requests(self):
        model = decrypto_ai.WordVectorModel({
            "b": [1, 0], "a": [1, 0], "c": [0.8, 0.6],
            "d": [0, 1], "e": [-1, 0], "zero": [0, 0],
        })
        expected = [(1.0, "a"), (1.0, "b"), (0.8, "c"), (0.0, "d"), (-1.0, "e")]
        self.assertEqual(model.top_similar("a", 0), [])
        self.assertEqual(model.top_similar("a", 1), expected[:1])
        self.assertEqual(model.top_similar("a", 5), expected)
        self.assertEqual(model.top_similar("a", 20), expected)
        self.assertEqual(model.top_similar("zero", 5), [])

    def test_top_similar_does_not_allocate_scores_for_the_entire_vocabulary(self):
        model = decrypto_ai.WordVectorModel({f"word{index}": [1, 0] for index in range(20000)})
        tracemalloc.start()
        try:
            results = model.top_similar("word0", 50)
            _, peak = tracemalloc.get_traced_memory()
        finally:
            tracemalloc.stop()
        self.assertEqual(len(results), 50)
        self.assertLess(peak, 256 * 1024)

    def test_search_cache_is_bounded_and_callers_cannot_modify_it(self):
        model = decrypto_ai.WordVectorModel({"a": [1, 0], "b": [0, 1], "c": [1, 1]})
        expected = model.top_similar("a", 2)
        with patch.object(decrypto_ai, "_MAX_TOP_CACHE_ENTRIES", 2):
            model.top_similar("b", 2)
            model.top_similar("c", 2)
            self.assertEqual(len(model._top_cache), 2)
            self.assertEqual(model.top_similar("a", 2), expected)
            model.top_similar("a", 2).clear()
            self.assertEqual(model.top_similar("a", 2), expected)

    def test_concurrent_rooms_share_the_same_search(self):
        model = decrypto_ai.WordVectorModel({"山": [1, 0], "河": [0, 1]})
        started = threading.Event()
        release = threading.Event()
        original = model._iter_similarities

        def scan(vector, norm):
            started.set()
            self.assertTrue(release.wait(2))
            yield from original(vector, norm)

        with patch.object(model, "_iter_similarities", side_effect=scan) as scanner, \
             ThreadPoolExecutor(max_workers=4) as pool:
            first = pool.submit(model.top_similar, "山", 2)
            self.assertTrue(started.wait(2))
            others = [pool.submit(model.top_similar, "山", 2) for _ in range(3)]
            release.set()
            expected = first.result(timeout=2)
            self.assertTrue(all(task.result(timeout=2) == expected for task in others))
            self.assertEqual(scanner.call_count, 1)

    def test_concurrent_bot_rooms_initialize_only_one_model(self):
        started = threading.Event()
        release = threading.Event()

        def load(*_args, **_kwargs):
            started.set()
            self.assertTrue(release.wait(2))
            return {"山": array("d", [0.1, 0.2])}

        with patch.object(decrypto_ai, "_WORD_MODEL", None), \
             patch.object(decrypto_ai, "_MODEL_MODE", None), \
             patch.object(decrypto_ai, "_load_embeddings", side_effect=load) as loader, \
             patch.object(decrypto_ai, "_load_vocabulary", return_value=[]), \
             ThreadPoolExecutor(max_workers=4) as pool:
            first = pool.submit(decrypto_ai._get_model)
            self.assertTrue(started.wait(2))
            others = [pool.submit(decrypto_ai._get_model) for _ in range(3)]
            release.set()
            model = first.result(timeout=2)
            self.assertTrue(all(task.result(timeout=2) is model for task in others))
            self.assertEqual(loader.call_count, 1)

    def test_round_resolution_does_not_initialize_a_model(self):
        players = [{"player_id": f"p{i}", "name": f"P{i}", "seat": i, "is_bot": i != 0}
                   for i in range(4)]
        state = decrypto.DecryptoGame.init_game({}, players)
        for team in decrypto.TEAM_IDS:
            data = state["round_data"][team]
            data.update(clues=["a", "b", "c"], decrypt_guess=[1, 2, 3], decrypt_by="p1")
        with patch.object(decrypto_ai, "_WORD_MODEL", None), \
             patch.object(decrypto_ai, "_get_model", side_effect=AssertionError("model on event loop")):
            decrypto._apply_round_results(state)
        self.assertEqual(state["last_round_summary"]["round"], 1)


_CLUE_NAME_CHARS = "甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥天地玄黄宇宙洪荒日月盈昃"


def _synthetic_vectors(neighbour_count=140):
    """Four keywords in an 8-D space, each with neighbours at decreasing similarity."""
    keywords = ["目标", "干扰", "反向", "无关"]
    vectors = {}
    for index, word in enumerate(keywords):
        vec = [0.0] * 8
        vec[index] = 1.0
        vectors[word] = vec
    names = [a + b for a in _CLUE_NAME_CHARS for b in _CLUE_NAME_CHARS]
    for index, word in enumerate(keywords):
        for rank in range(neighbour_count):
            vec = [0.0] * 8
            vec[index] = 1.0
            vec[4 + index] = 0.05 * (rank + 1)
            vectors[names[index * neighbour_count + rank]] = vec
    return keywords, vectors


class DecryptoClueSelectionTests(unittest.TestCase):
    def _clues(self, model, keywords, code, used, directness):
        with patch.object(decrypto_ai, "_get_model", return_value=model), \
             patch.object(decrypto_ai, "_load_clue_pool_asset", return_value={}):
            return decrypto_ai.pick_encryptor_clues(
                keywords, code, used, [], None, directness)

    def test_priority_words_are_loaded_past_the_word_limit(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "vectors.vec"
            path.write_text("3 2\n山 1 0\n河 0 1\n海 1 1\n", encoding="utf-8")
            vectors = decrypto_ai._load_embeddings_text(
                path, 1, True, priority_words=["海"])
        self.assertEqual(list(vectors), ["山", "海"])

    @unittest.skipUnless(decrypto_ai.OpenCC is not None, "opencc is required")
    def test_traditional_words_are_dropped_only_when_filtering_is_enabled(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "vectors.vec"
            path.write_text("3 2\n电脑 1 0\n電腦 1 0\n山 0 1\n", encoding="utf-8")
            filtered = decrypto_ai._load_embeddings_text(path, 10, True, filter_traditional=True)
            unfiltered = decrypto_ai._load_embeddings_text(path, 10, True)
        self.assertEqual(list(filtered), ["电脑", "山"])
        self.assertIn("電腦", unfiltered)

    @unittest.skipUnless(decrypto_ai.OpenCC is not None, "opencc is required")
    def test_traditional_spelling_of_a_keyword_is_never_a_clue(self):
        keywords = ["电脑", "红酒", "饺子", "盐"]
        self.assertTrue(decrypto_ai._is_disallowed_clue("電腦", "电脑", keywords, set()))
        self.assertTrue(decrypto_ai._is_disallowed_clue("脑", "电脑", keywords, set()))
        self.assertTrue(decrypto_ai._is_disallowed_clue("红酒", "红酒", keywords, set()))
        self.assertFalse(decrypto_ai._is_disallowed_clue("鼠标", "电脑", keywords, set()))

    def test_directness_widens_the_window_towards_farther_neighbours(self):
        subtle_lo, subtle_hi = decrypto_ai._clue_window(0.2)
        balanced_lo, balanced_hi = decrypto_ai._clue_window(0.5)
        obvious_lo, obvious_hi = decrypto_ai._clue_window(0.8)
        self.assertLess(obvious_lo, balanced_lo)
        self.assertLess(balanced_lo, subtle_lo)
        self.assertLess(obvious_hi - obvious_lo, subtle_hi - subtle_lo)

    def test_subtle_clues_are_further_from_the_keyword_than_obvious_ones(self):
        keywords, vectors = _synthetic_vectors()
        with patch.object(decrypto_ai, "_load_clue_pool_asset", return_value={}):
            model = decrypto_ai.WordVectorModel(vectors)
        obvious = self._clues(model, keywords, [1, 2, 3], [], 0.8)
        subtle = self._clues(model, keywords, [1, 2, 3], [], 0.2)
        self.assertEqual(len(obvious), 3)
        self.assertEqual(len(subtle), 3)
        keyword_chars = {ch for kw in keywords for ch in kw}
        for clue in obvious + subtle:
            self.assertFalse({ch for ch in clue} & keyword_chars, clue)
        self.assertLess(model.similarity(subtle[0], keywords[0]),
                        model.similarity(obvious[0], keywords[0]))
        with patch.object(decrypto_ai, "_get_model", return_value=model):
            self.assertEqual(decrypto_ai.pick_decrypt_guess(obvious, keywords, []), [1, 2, 3])
            self.assertEqual(decrypto_ai.pick_decrypt_guess(subtle, keywords, []), [1, 2, 3])

    def test_clues_avoid_used_clues_and_repeat_nothing(self):
        keywords, vectors = _synthetic_vectors(neighbour_count=40)
        with patch.object(decrypto_ai, "_load_clue_pool_asset", return_value={}):
            model = decrypto_ai.WordVectorModel(vectors)
        first = self._clues(model, keywords, [1, 2, 3], [], 0.5)
        self.assertEqual(len(set(first)), 3)
        second = self._clues(model, keywords, [1, 2, 3], first, 0.5)
        self.assertEqual(len(second), 3)
        self.assertFalse(set(first) & set(second))

    def test_fallback_clue_prefers_the_pack_word_with_the_best_margin(self):
        model = decrypto_ai.WordVectorModel(
            {"目标": [1.0, 0.0], "干扰": [0.0, 1.0],
             "候选甲": [0.9, 0.1], "候选乙": [0.1, 0.9], "候选丙": [-1.0, 0.0]},
            fallback_vocabulary=["候选甲", "候选乙", "候选丙"],
        )
        keywords = ["目标", "干扰", "反向", "无关"]
        clue = decrypto_ai._pick_fallback_clue(
            model, "目标", ["干扰", "反向", "无关"], keywords, set(), [], True,
            {decrypto_ai._simplified_key(kw) for kw in keywords},
            decrypto_ai._cjk_chars(keywords),
        )
        self.assertEqual(clue, "候选甲")

    def test_keyword_without_a_vector_still_gets_a_legal_clue(self):
        pack = ["候选甲", "候选乙", "候选丙", "候选丁"]
        model = decrypto_ai.WordVectorModel(
            {"干扰": [0.0, 1.0], "候选甲": [1.0, 0.0], "候选乙": [0.7, 0.7],
             "候选丙": [0.0, 1.0], "候选丁": [-1.0, 0.0]},
            fallback_vocabulary=pack,
        )
        keywords = ["目标", "干扰", "反向", "无关"]
        clues = self._clues(model, keywords, [1, 2, 3], [], 0.2)
        self.assertEqual(len(clues), 3)
        self.assertEqual(len(set(clues)), 3)
        keyword_chars = {ch for kw in keywords for ch in kw}
        for clue in clues:
            self.assertFalse({ch for ch in clue} & keyword_chars, clue)

    def test_clue_pool_asset_is_clean_and_loaded(self):
        asset = decrypto_ai._load_clue_pool_asset()
        self.assertGreater(len(asset), 1000)
        for word in asset:
            self.assertTrue(decrypto_ai._is_clean_clue_word(word), word)


if __name__ == "__main__":
    unittest.main()
