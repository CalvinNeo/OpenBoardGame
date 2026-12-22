import heapq
import json
import logging
import math
import operator
import os
import re
import threading
import time
from array import array
from dataclasses import dataclass
from itertools import chain, permutations
from pathlib import Path
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple

try:
    import jieba
except Exception:  # pragma: no cover - optional dependency
    jieba = None

try:
    from opencc import OpenCC
except Exception:  # pragma: no cover - optional dependency
    OpenCC = None


_CJK_RE = re.compile(r"[\u4e00-\u9fff]")
_TOKEN_RE = re.compile(r"[a-zA-Z0-9]+")

_EMBEDDING_CONFIG_FILENAME = "decrypto_embeddings_config.json"
_DEFAULT_EMBEDDING_FILENAMES = (
    "decrypto_vectors.vec",
    "decrypto_vectors.txt",
    "decrypto_vectors.jsonl",
    "decrypto_vectors.json",
)
_EMBEDDING_PATH_KEYS = ("OPENBOARDGAME_DECRYPTO_EMBEDDINGS", "DECRYPTO_EMBEDDINGS")
_EMBEDDING_MAX_WORDS_KEYS = (
    "OPENBOARDGAME_DECRYPTO_EMBEDDINGS_MAX_WORDS",
    "DECRYPTO_EMBEDDINGS_MAX_WORDS",
)
_EMBEDDING_CJK_ONLY_KEYS = (
    "OPENBOARDGAME_DECRYPTO_EMBEDDINGS_CJK_ONLY",
    "DECRYPTO_EMBEDDINGS_CJK_ONLY",
)
_EMBEDDING_MAX_VECTOR_MB_KEYS = (
    "OPENBOARDGAME_DECRYPTO_EMBEDDINGS_MAX_VECTOR_MB",
    "DECRYPTO_EMBEDDINGS_MAX_VECTOR_MB",
)
_EMBEDDING_FILTER_TRADITIONAL_KEYS = (
    "OPENBOARDGAME_DECRYPTO_EMBEDDINGS_FILTER_TRADITIONAL",
    "DECRYPTO_EMBEDDINGS_FILTER_TRADITIONAL",
)
# The web server shares this process with every game. Even packed doubles at
# 240k x 300 need 550 MiB before dictionaries and search temporaries.
_DEFAULT_EMBEDDING_MAX_WORDS = 20000
_DEFAULT_EMBEDDING_MAX_VECTOR_MB = 64
# Scanning the rest of a large .vec file for keyword-pack words is optional
# work; bound it so a slow disk cannot stall the first bot move.
_PRIORITY_SCAN_SECONDS = 4.0
_MAX_TOP_CACHE_ENTRIES = 128

_CONFIDENCE_THRESHOLD = 0.1
DEFAULT_BOT_CLUE_DIRECTNESS = 0.5

# Clue selection. Candidates come from the target keyword's nearest neighbours;
# the directness knob decides how far down that list the bot may look.
_CLUE_POOL_ASSET_FILENAME = "decrypto_clue_words.json"
_CLUE_POOL_N = 600
_CLUE_POOL_RANK_FALLBACK = 16000
_CLUE_MIN_LEN = 2
_CLUE_MAX_LEN = 4
_CLUE_ANCHOR_COUNT = 5
_CLUE_FALLBACK_N = 60
_CLUE_WINDOW_LO = 140.0
_CLUE_WINDOW_WIDTH_BASE = 40
_CLUE_WINDOW_WIDTH = 450.0
_CLUE_WINDOW_POW = 1.5
_CLUE_MARGIN_WEIGHT = 2.2
_CLUE_MARGIN_FLOOR = 0.10
_CLUE_MARGIN_PENALTY = 3.0
_CLUE_OBVIOUS_WEIGHT = 2.4
_CLUE_HISTORY_BASE = 0.25
_CLUE_HISTORY_DIRECTNESS = 0.75
_CLUE_HISTORY_LIMIT = 4
_CLUE_COHERENCE_FLOOR = 0.28
_CLUE_COHERENCE_PENALTY = 3.0
_CLUE_COMMON_WEIGHT = 0.10
_CLUE_COMMON_COUNT_CAP = 5.0

_WORD_MODEL: Optional["BaseVectorModel"] = None
_MODEL_MODE: Optional[str] = None
_MODEL_LOCK = threading.Lock()

DEFAULT_BOT_STRATEGY_ID = "native"

_SLOW_OPERATION_SECONDS = 0.5
_SLOW_LOAD_SECONDS = 1.0

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class BotStrategy:
    strategy_id: str
    label: str
    description: str
    pick_encryptor_clues: Callable[
        [List[str], List[int], List[str], List[Dict], Optional[float]], Optional[List[str]]
    ]
    pick_decrypt_guess: Callable[[List[str], List[str], List[Dict]], Optional[List[int]]]
    pick_intercept_guess: Callable[[List[str], List[Dict]], Optional[List[int]]]


def _normalize_text(value: Optional[str]) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join(value.strip().casefold().split())


def _contains_cjk(text: str) -> bool:
    return bool(_CJK_RE.search(text or ""))


def _get_env_value(keys: Iterable[str]) -> Optional[str]:
    for key in keys:
        raw = os.environ.get(key)
        if isinstance(raw, str):
            cleaned = raw.strip()
            if cleaned:
                return cleaned
    return None


def _parse_int(value: Optional[object]) -> Optional[int]:
    if value is None:
        return None
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    if parsed <= 0:
        return None
    return parsed


def _parse_float(value: Optional[object]) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if math.isnan(parsed) or math.isinf(parsed):
        return None
    return parsed


def _parse_bool(value: Optional[object], default: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    if not isinstance(value, str):
        return default
    normalized = value.strip().lower()
    if normalized in ("1", "true", "yes", "on"):
        return True
    if normalized in ("0", "false", "no", "off"):
        return False
    return default


_T2S_CONVERTER: Optional[object] = None
_T2S_UNAVAILABLE = False
_T2S_LOCK = threading.Lock()
_SIMPLIFIED_KEYS: Dict[str, str] = {}


def _get_t2s_converter() -> Optional[object]:
    """Lazily build the traditional-to-simplified converter (None if unavailable)."""
    global _T2S_CONVERTER
    global _T2S_UNAVAILABLE
    if _T2S_CONVERTER is not None or _T2S_UNAVAILABLE:
        return _T2S_CONVERTER
    with _T2S_LOCK:
        if _T2S_CONVERTER is None and not _T2S_UNAVAILABLE:
            if OpenCC is None:
                _T2S_UNAVAILABLE = True
            else:
                try:
                    _T2S_CONVERTER = OpenCC("t2s")
                except Exception:
                    logger.warning("Decrypto OpenCC converter unavailable", exc_info=True)
                    _T2S_UNAVAILABLE = True
    return _T2S_CONVERTER


def to_simplified(text: str) -> str:
    if not isinstance(text, str) or not text:
        return ""
    converter = _get_t2s_converter()
    if converter is None:
        return text
    try:
        return converter.convert(text)
    except Exception:
        return text


def _is_traditional_word(word: str) -> bool:
    return to_simplified(word) != word


def _simplified_key(text: str) -> str:
    """Normalized, simplified form used to compare clues with keywords."""
    normalized = _normalize_text(text)
    cached = _SIMPLIFIED_KEYS.get(normalized)
    if cached is not None:
        return cached
    key = _normalize_text(to_simplified(normalized))
    if len(_SIMPLIFIED_KEYS) >= 60000:
        _SIMPLIFIED_KEYS.clear()
    _SIMPLIFIED_KEYS[normalized] = key
    return key


def _cjk_chars(texts: Iterable[str]) -> set:
    chars = set()
    for text in texts:
        if not isinstance(text, str):
            continue
        chars.update(ch for ch in to_simplified(text) if _CJK_RE.match(ch))
    return chars


def normalize_clue_directness(value: Optional[object]) -> float:
    parsed = _parse_float(value)
    if parsed is None:
        return DEFAULT_BOT_CLUE_DIRECTNESS
    if parsed < 0.0:
        return 0.0
    if parsed > 1.0:
        return 1.0
    return parsed


def _tokenize(text: str) -> List[str]:
    if not isinstance(text, str):
        return []
    cleaned = text.strip().casefold()
    if not cleaned:
        return []
    cjk_chars = [ch for ch in cleaned if _CJK_RE.match(ch)]
    if cjk_chars:
        bigrams = [cjk_chars[i] + cjk_chars[i + 1] for i in range(len(cjk_chars) - 1)]
        return cjk_chars + bigrams
    return _TOKEN_RE.findall(cleaned)


def _vectorize(tokens: Iterable[str]) -> Dict[str, float]:
    vec: Dict[str, float] = {}
    for token in tokens:
        if not token:
            continue
        vec[token] = vec.get(token, 0.0) + 1.0
    return vec


def _cosine(vec_a: Dict[str, float], vec_b: Dict[str, float]) -> float:
    if not vec_a or not vec_b:
        return 0.0
    dot = 0.0
    for key, val in vec_a.items():
        other = vec_b.get(key)
        if other:
            dot += val * other
    if dot <= 0.0:
        return 0.0
    norm_a = math.sqrt(sum(val * val for val in vec_a.values()))
    norm_b = math.sqrt(sum(val * val for val in vec_b.values()))
    if norm_a <= 0.0 or norm_b <= 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _cosine_dense(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    if not vec_a or not vec_b:
        return 0.0
    dot = 0.0
    for left, right in zip(vec_a, vec_b):
        dot += left * right
    if dot <= 0.0:
        return 0.0
    norm_a = math.sqrt(sum(val * val for val in vec_a))
    norm_b = math.sqrt(sum(val * val for val in vec_b))
    if norm_a <= 0.0 or norm_b <= 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _average_dense_vectors(vectors: List[Sequence[float]]) -> Optional[List[float]]:
    if not vectors:
        return None
    length = len(vectors[0])
    if length <= 0:
        return None
    avg = [0.0 for _ in range(length)]
    count = 0
    for vec in vectors:
        if not vec:
            continue
        count += 1
        for idx, val in enumerate(vec):
            avg[idx] += val
    if count <= 0:
        return None
    for idx in range(length):
        avg[idx] /= float(count)
    return avg


def _greedy_cjk_segment(text: str, vocab: set, max_len: int) -> List[str]:
    if not text:
        return []
    if not vocab or max_len <= 1:
        return [ch for ch in text if _CJK_RE.match(ch)]
    tokens: List[str] = []
    idx = 0
    length = len(text)
    while idx < length:
        char = text[idx]
        if char.isspace():
            idx += 1
            continue
        match = None
        upper = min(length, idx + max_len)
        for end in range(upper, idx, -1):
            candidate = text[idx:end]
            if candidate in vocab:
                match = candidate
                break
        if match:
            tokens.append(match)
            idx += len(match)
        else:
            if _CJK_RE.match(char):
                tokens.append(char)
            idx += 1
    return tokens


class BaseVectorModel:
    vocabulary: List[str]
    fallback_vocabulary: List[str]

    def vector(self, text: str) -> Optional[object]:
        raise NotImplementedError

    def similarity(self, text_a: str, text_b: str) -> float:
        raise NotImplementedError

    def top_similar(self, target: str, top_n: int) -> List[Tuple[float, str]]:
        raise NotImplementedError

    def average_vectors(self, vectors: List[object]) -> Optional[object]:
        raise NotImplementedError

    def cosine_vectors(self, vec_a: object, vec_b: object) -> float:
        raise NotImplementedError

    def zero_vector(self) -> Optional[object]:
        raise NotImplementedError


class WordVectorModel(BaseVectorModel):
    def __init__(self, vectors: Dict[str, Sequence[float]], fallback_vocabulary: Optional[List[str]] = None) -> None:
        self.vectors = dict(vectors)
        self.vocabulary = list(vectors.keys())
        self.fallback_vocabulary = list(fallback_vocabulary or [])
        self._norms: Dict[str, float] = {}
        for word, vec in vectors.items():
            self._norms[word] = math.sqrt(sum(val * val for val in vec))
        self._vector_cache: Dict[str, Tuple[Optional[Sequence[float]], float]] = {}
        self._top_cache: Dict[Tuple[str, int], List[Tuple[float, str]]] = {}
        # Concurrent rooms share a model; do not let CPU-bound scans pile up.
        self._search_lock = threading.Lock()
        self._cjk_vocab = {word for word in self.vectors if _contains_cjk(word)}
        self._max_cjk_len = max((len(word) for word in self._cjk_vocab), default=1)
        self._dim = len(next(iter(self.vectors.values()))) if self.vectors else 0
        self.word_rank = {word: index for index, word in enumerate(self.vocabulary)}
        self.clue_pool = _build_clue_pool(self.vocabulary, self.fallback_vocabulary, self.word_rank)

    def _segment_text(self, text: str) -> List[str]:
        cleaned = text.strip()
        if not cleaned:
            return []
        if _contains_cjk(cleaned):
            if jieba is not None:
                try:
                    tokens = [token.strip() for token in jieba.lcut(cleaned) if token.strip()]
                    if tokens:
                        return tokens
                except Exception:
                    pass
            return _greedy_cjk_segment(cleaned, self._cjk_vocab, self._max_cjk_len)
        return _TOKEN_RE.findall(cleaned.casefold())

    def _vector_with_norm(self, text: str) -> Tuple[Optional[Sequence[float]], float]:
        if not isinstance(text, str):
            return None, 0.0
        cleaned = text.strip()
        if not cleaned:
            return None, 0.0
        if cleaned in self.vectors:
            return self.vectors[cleaned], self._norms.get(cleaned, 0.0)
        cache_key = _normalize_text(cleaned)
        cached = self._vector_cache.get(cache_key)
        if cached is not None:
            return cached
        tokens = self._segment_text(cleaned)
        vectors = [self.vectors[token] for token in tokens if token in self.vectors]
        if not vectors:
            self._vector_cache[cache_key] = (None, 0.0)
            return None, 0.0
        avg = _average_dense_vectors(vectors)
        if not avg:
            self._vector_cache[cache_key] = (None, 0.0)
            return None, 0.0
        norm = math.sqrt(sum(val * val for val in avg))
        self._vector_cache[cache_key] = (avg, norm)
        return avg, norm

    def vector(self, text: str) -> Optional[Sequence[float]]:
        vec, _ = self._vector_with_norm(text)
        return vec

    def similarity(self, text_a: str, text_b: str) -> float:
        vec_a, norm_a = self._vector_with_norm(text_a)
        vec_b, norm_b = self._vector_with_norm(text_b)
        if not vec_a or not vec_b or norm_a <= 0.0 or norm_b <= 0.0:
            return 0.0
        dot = sum(map(operator.mul, vec_a, vec_b))
        return dot / (norm_a * norm_b)

    def top_similar(self, target: str, top_n: int) -> List[Tuple[float, str]]:
        if top_n <= 0:
            return []
        cache_key = (_normalize_text(target), top_n)
        with self._search_lock:
            cached = self._top_cache.get(cache_key)
            if cached is not None:
                return list(cached)
            target_vec, target_norm = self._vector_with_norm(target)
            if not target_vec or target_norm <= 0.0:
                return []
            # Keep only N scores, instead of allocating and sorting a tuple for
            # every word on every search. Preserve score/lexical tie ordering.
            scores = heapq.nsmallest(
                top_n,
                self._iter_similarities(target_vec, target_norm),
                key=lambda item: (-item[0], item[1]),
            )
            if len(self._top_cache) >= _MAX_TOP_CACHE_ENTRIES:
                del self._top_cache[next(iter(self._top_cache))]
            self._top_cache[cache_key] = scores
            return list(scores)

    def _iter_similarities(
        self, target_vec: Sequence[float], target_norm: float
    ) -> Iterable[Tuple[float, str]]:
        mul = operator.mul
        for word, vec in self.vectors.items():
            norm = self._norms.get(word, 0.0)
            if norm <= 0.0:
                continue
            score = sum(map(mul, target_vec, vec)) / (target_norm * norm)
            yield score, word

    def average_vectors(self, vectors: List[Sequence[float]]) -> Optional[List[float]]:
        return _average_dense_vectors(vectors)

    def cosine_vectors(self, vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
        return _cosine_dense(vec_a, vec_b)

    def zero_vector(self) -> Optional[List[float]]:
        if self._dim <= 0:
            return None
        return [0.0 for _ in range(self._dim)]


class NgramVectorModel(BaseVectorModel):
    def __init__(self, vocabulary: List[str]) -> None:
        self.vocabulary = list(vocabulary)
        self.fallback_vocabulary = list(self.vocabulary)
        self._vec_cache: Dict[str, Dict[str, float]] = {}
        for word in self.vocabulary:
            self._vec_cache[word] = _vectorize(_tokenize(word))
        self.word_rank = {word: index for index, word in enumerate(self.vocabulary)}
        self.clue_pool = _build_clue_pool(self.vocabulary, self.fallback_vocabulary, self.word_rank)

    def vector(self, text: str) -> Dict[str, float]:
        if text in self._vec_cache:
            return self._vec_cache[text]
        vec = _vectorize(_tokenize(text))
        self._vec_cache[text] = vec
        return vec

    def similarity(self, text_a: str, text_b: str) -> float:
        return _cosine(self.vector(text_a), self.vector(text_b))

    def top_similar(self, target: str, top_n: int) -> List[Tuple[float, str]]:
        scores: List[Tuple[float, str]] = []
        for word in self.vocabulary:
            scores.append((self.similarity(word, target), word))
        scores.sort(key=lambda item: (-item[0], item[1]))
        return scores[:top_n]

    def average_vectors(self, vectors: List[Dict[str, float]]) -> Optional[Dict[str, float]]:
        return _average_vectors(vectors)

    def cosine_vectors(self, vec_a: Dict[str, float], vec_b: Dict[str, float]) -> float:
        return _cosine(vec_a, vec_b)

    def zero_vector(self) -> Dict[str, float]:
        return {}


def _assets_dir() -> Path:
    return Path(__file__).resolve().parent / "assets"


_CLUE_POOL_ASSET_CACHE: Dict[str, Dict[str, float]] = {}
_CLUE_POOL_ASSET_LOCK = threading.Lock()


def _is_clean_clue_word(word: str) -> bool:
    """Clue words are short, all-CJK tokens (no digits, Latin, or punctuation)."""
    if not isinstance(word, str):
        return False
    if not (_CLUE_MIN_LEN <= len(word) <= _CLUE_MAX_LEN):
        return False
    return all(_CJK_RE.match(ch) for ch in word)


def _load_clue_pool_asset() -> Dict[str, float]:
    """Consensus counts for the clue vocabulary (see scripts/gen_decrypto_clue_words.py)."""
    path = _assets_dir() / _CLUE_POOL_ASSET_FILENAME
    cache_key = str(path)
    cached = _CLUE_POOL_ASSET_CACHE.get(cache_key)
    if cached is not None:
        return cached
    counts: Dict[str, float] = {}
    if path.exists():
        try:
            with path.open("r", encoding="utf-8") as handle:
                data = json.load(handle)
            words = data.get("words") if isinstance(data, dict) else None
            if isinstance(words, dict):
                for word, count in words.items():
                    if isinstance(word, str) and _is_clean_clue_word(word):
                        try:
                            counts[word] = float(count)
                        except (TypeError, ValueError):
                            continue
        except Exception:
            logger.warning("Failed to read decrypto clue pool asset at %s", path, exc_info=True)
            counts = {}
    with _CLUE_POOL_ASSET_LOCK:
        _CLUE_POOL_ASSET_CACHE[cache_key] = counts
    return counts


def _build_clue_pool(
    vocabulary: List[str],
    fallback_vocabulary: Optional[List[str]],
    word_rank: Dict[str, int],
) -> Dict[str, float]:
    """Map each word the bot may use as a clue to a commonness score in [0, 1]."""
    pool: Dict[str, float] = {}
    vocab_set = set(vocabulary)
    for word, count in _load_clue_pool_asset().items():
        if word in vocab_set:
            pool[word] = min(1.0, max(0.0, count / _CLUE_COMMON_COUNT_CAP))
    if len(pool) < 500:
        # No (or stale) asset: fall back to frequent words. They are common
        # enough, though the pool also contains names and corpus fragments.
        for word in vocabulary:
            rank = word_rank.get(word)
            if rank is None or rank > _CLUE_POOL_RANK_FALLBACK:
                continue
            if word not in pool and _is_clean_clue_word(word):
                pool[word] = 0.25 * max(0.0, 1.0 - rank / float(_CLUE_POOL_RANK_FALLBACK))
    for word in fallback_vocabulary or []:
        if word in vocab_set and _is_clean_clue_word(word):
            pool[word] = 1.0
    if not pool:
        pool = {word: 0.5 for word in vocabulary}
    return pool


def _load_embedding_config() -> Dict[str, object]:
    config: Dict[str, object] = {
        "path": None,
        "max_words": _DEFAULT_EMBEDDING_MAX_WORDS,
        "max_vector_mb": _DEFAULT_EMBEDDING_MAX_VECTOR_MB,
        "cjk_only": True,
        "filter_traditional": True,
    }
    config_path = _assets_dir() / _EMBEDDING_CONFIG_FILENAME
    if config_path.exists():
        try:
            with config_path.open("r", encoding="utf-8") as handle:
                data = json.load(handle)
            if isinstance(data, dict):
                raw_path = data.get("path")
                if isinstance(raw_path, str) and raw_path.strip():
                    config["path"] = raw_path.strip()
                config["max_words"] = _parse_int(data.get("max_words")) or _DEFAULT_EMBEDDING_MAX_WORDS
                config["max_vector_mb"] = (
                    _parse_int(data.get("max_vector_mb")) or _DEFAULT_EMBEDDING_MAX_VECTOR_MB
                )
                config["cjk_only"] = _parse_bool(data.get("cjk_only"), default=True)
                config["filter_traditional"] = _parse_bool(
                    data.get("filter_traditional"), default=True
                )
        except Exception:
            logger.warning(
                "Failed to read decrypto embedding config at %s", config_path, exc_info=True
            )

    env_path = _get_env_value(_EMBEDDING_PATH_KEYS)
    if env_path:
        config["path"] = env_path
    env_max_words = _get_env_value(_EMBEDDING_MAX_WORDS_KEYS)
    if env_max_words:
        config["max_words"] = _parse_int(env_max_words) or _DEFAULT_EMBEDDING_MAX_WORDS
    env_max_vector_mb = _get_env_value(_EMBEDDING_MAX_VECTOR_MB_KEYS)
    if env_max_vector_mb:
        config["max_vector_mb"] = _parse_int(env_max_vector_mb) or _DEFAULT_EMBEDDING_MAX_VECTOR_MB
    env_cjk_only = _get_env_value(_EMBEDDING_CJK_ONLY_KEYS)
    if env_cjk_only:
        config["cjk_only"] = _parse_bool(env_cjk_only, default=True)
    env_filter_traditional = _get_env_value(_EMBEDDING_FILTER_TRADITIONAL_KEYS)
    if env_filter_traditional:
        config["filter_traditional"] = _parse_bool(env_filter_traditional, default=True)

    if not config.get("path"):
        assets_dir = _assets_dir()
        for filename in _DEFAULT_EMBEDDING_FILENAMES:
            candidate = assets_dir / filename
            if candidate.exists():
                config["path"] = str(candidate)
                break

    raw_path = config.get("path")
    if isinstance(raw_path, str) and raw_path.strip():
        resolved = Path(raw_path)
        if not resolved.is_absolute():
            resolved = _assets_dir() / resolved
        config["path"] = resolved
    else:
        config["path"] = None
    return config


def _load_embeddings_text(
    path: Path,
    max_words: Optional[int],
    cjk_only: bool,
    max_vector_bytes: int = _DEFAULT_EMBEDDING_MAX_VECTOR_MB * 1024 * 1024,
    priority_words: Optional[Iterable[str]] = None,
    filter_traditional: bool = False,
) -> Dict[str, array]:
    """Load word vectors from a text .vec file.

    The main pool keeps the first ``max_words`` eligible words in file order.
    ``priority_words`` (the game's keyword packs) are collected wherever they
    appear, even past the word limit, so every keyword has its own vector
    instead of a character-average guess.
    """
    vectors: Dict[str, array] = {}
    max_words = _parse_int(max_words) or _DEFAULT_EMBEDDING_MAX_WORDS
    wanted = {word for word in (priority_words or ()) if isinstance(word, str) and word}
    pending: Dict[str, array] = {}
    vector_bytes = 0
    dim: Optional[int] = None
    pool_full = False
    pool_full_at: Optional[float] = None
    start = time.perf_counter()
    try:
        with path.open("r", encoding="utf-8", errors="ignore") as handle:
            first = handle.readline()
            first_parts = first.strip().split()
            if len(first_parts) == 2 and all(part.isdigit() for part in first_parts):
                lines = handle
            else:
                lines = chain([first], handle)
            for line in lines:
                if not isinstance(line, str):
                    continue
                if pool_full:
                    # Only priority words can still be added; skip the costly
                    # float parsing for every other line.
                    if (pool_full_at is not None
                            and time.perf_counter() - pool_full_at > _PRIORITY_SCAN_SECONDS):
                        logger.info(
                            "Decrypto priority-word scan stopped at its time budget "
                            "(%d extra words collected)",
                            len(pending),
                        )
                        break
                    head = line.split(" ", 1)[0].strip().lstrip("\ufeff")
                    if head not in wanted or head in vectors or head in pending:
                        continue
                    parts = line.strip().split()
                    if len(parts) < 3:
                        continue
                    is_priority = True
                else:
                    parts = line.strip().split()
                    if len(parts) < 3:
                        continue
                    head = parts[0].lstrip("\ufeff")
                    is_priority = head in wanted and head not in vectors and head not in pending
                    if not is_priority:
                        if cjk_only and not _contains_cjk(head):
                            continue
                        if head in vectors:
                            continue
                        if filter_traditional and _is_traditional_word(head):
                            continue
                try:
                    # Packed doubles retain the same precision without creating
                    # one Python float object per dimension (72M at 240k x 300).
                    vec = array("d", (float(val) for val in parts[1:]))
                except ValueError:
                    continue
                if dim is None:
                    dim = len(vec)
                if len(vec) != dim:
                    continue
                size = len(vec) * vec.itemsize
                if vector_bytes + size > max_vector_bytes:
                    logger.warning(
                        "Decrypto embedding vector budget reached (words=%d, bytes=%d, limit=%d)",
                        len(vectors) + len(pending), vector_bytes, max_vector_bytes,
                    )
                    break
                if is_priority:
                    pending[head] = vec
                else:
                    vectors[head] = vec
                vector_bytes += size
                if not pool_full and len(vectors) >= max_words:
                    pool_full = True
                    pool_full_at = time.perf_counter()
                    if not wanted:
                        break
            for word, vec in pending.items():
                vectors.setdefault(word, vec)
    except Exception:
        logger.exception("Failed to load decrypto embeddings (text) from %s", path)
        return {}
    duration = time.perf_counter() - start
    if duration >= _SLOW_LOAD_SECONDS:
        logger.warning(
            "Loaded decrypto embeddings (text) in %.3fs (words=%d, dim=%d, path=%s)",
            duration,
            len(vectors),
            dim or 0,
            path,
        )
    else:
        logger.info(
            "Loaded decrypto embeddings (text) in %.3fs (words=%d, dim=%d, path=%s)",
            duration,
            len(vectors),
            dim or 0,
            path,
        )
    return vectors


def _load_embeddings_json(
    path: Path,
    max_words: Optional[int],
    cjk_only: bool,
    max_vector_bytes: int = _DEFAULT_EMBEDDING_MAX_VECTOR_MB * 1024 * 1024,
    filter_traditional: bool = False,
) -> Dict[str, array]:
    vectors: Dict[str, array] = {}
    max_words = _parse_int(max_words) or _DEFAULT_EMBEDDING_MAX_WORDS
    vector_bytes = 0
    budget_exhausted = False
    dim: Optional[int] = None
    start = time.perf_counter()

    def _add_vector(word: str, vec: object) -> None:
        nonlocal dim, vector_bytes, budget_exhausted
        if not isinstance(word, str) or not word.strip():
            return
        word = word.lstrip("\ufeff")
        if cjk_only and not _contains_cjk(word):
            return
        if filter_traditional and _is_traditional_word(word):
            return
        if not isinstance(vec, list) or not vec:
            return
        try:
            cleaned = array("d", (float(val) for val in vec))
        except (TypeError, ValueError):
            return
        if dim is None:
            dim = len(cleaned)
        if len(cleaned) != dim:
            return
        if word in vectors:
            return
        size = len(cleaned) * cleaned.itemsize
        if vector_bytes + size > max_vector_bytes:
            budget_exhausted = True
            logger.warning(
                "Decrypto embedding vector budget reached (words=%d, bytes=%d, limit=%d)",
                len(vectors), vector_bytes, max_vector_bytes,
            )
            return
        vectors[word] = cleaned
        vector_bytes += size

    try:
        if path.suffix.lower() == ".jsonl":
            with path.open("r", encoding="utf-8", errors="ignore") as handle:
                for line in handle:
                    if budget_exhausted or len(vectors) >= max_words:
                        break
                    try:
                        data = json.loads(line)
                    except ValueError:
                        continue
                    if isinstance(data, dict):
                        _add_vector(data.get("word"), data.get("vector"))
        else:
            # json.load materializes every Python float before limits can be
            # applied. Large models must use one of the streaming formats.
            if path.stat().st_size > max_vector_bytes // 8:
                logger.warning(
                    "Decrypto JSON embeddings too large to load safely; use .vec or .jsonl (path=%s)",
                    path,
                )
                return {}
            with path.open("r", encoding="utf-8") as handle:
                data = json.load(handle)
            if isinstance(data, dict) and "vectors" in data and isinstance(data["vectors"], dict):
                data = data["vectors"]
            if isinstance(data, dict):
                for word, vec in data.items():
                    _add_vector(word, vec)
                    if budget_exhausted or len(vectors) >= max_words:
                        break
            elif isinstance(data, list):
                for entry in data:
                    if budget_exhausted or len(vectors) >= max_words:
                        break
                    if isinstance(entry, dict):
                        _add_vector(entry.get("word"), entry.get("vector"))
                    elif isinstance(entry, list) and len(entry) == 2:
                        _add_vector(entry[0], entry[1])
    except Exception:
        logger.exception("Failed to load decrypto embeddings (json) from %s", path)
        return {}
    duration = time.perf_counter() - start
    if duration >= _SLOW_LOAD_SECONDS:
        logger.warning(
            "Loaded decrypto embeddings (json) in %.3fs (words=%d, dim=%d, path=%s)",
            duration,
            len(vectors),
            dim or 0,
            path,
        )
    else:
        logger.info(
            "Loaded decrypto embeddings (json) in %.3fs (words=%d, dim=%d, path=%s)",
            duration,
            len(vectors),
            dim or 0,
            path,
        )
    return vectors


def _load_embeddings(
    priority_words: Optional[Iterable[str]] = None,
) -> Optional[Dict[str, array]]:
    config = _load_embedding_config()
    path = config.get("path")
    if not isinstance(path, Path) or not path.exists():
        logger.info("Decrypto embeddings not found (path=%s)", path)
        return None
    max_words = _parse_int(config.get("max_words")) or _DEFAULT_EMBEDDING_MAX_WORDS
    max_vector_mb = _parse_int(config.get("max_vector_mb")) or _DEFAULT_EMBEDDING_MAX_VECTOR_MB
    max_vector_bytes = max_vector_mb * 1024 * 1024
    cjk_only = _parse_bool(config.get("cjk_only"), default=True)
    filter_traditional = _parse_bool(config.get("filter_traditional"), default=True)
    logger.info(
        "Loading decrypto embeddings (path=%s, max_words=%s, max_vector_mb=%d, cjk_only=%s, "
        "filter_traditional=%s)",
        path,
        max_words,
        max_vector_mb,
        cjk_only,
        filter_traditional,
    )
    if path.suffix.lower() in (".json", ".jsonl"):
        vectors = _load_embeddings_json(
            path, max_words, cjk_only, max_vector_bytes, filter_traditional=filter_traditional
        )
    else:
        vectors = _load_embeddings_text(
            path,
            max_words,
            cjk_only,
            max_vector_bytes,
            priority_words=priority_words,
            filter_traditional=filter_traditional,
        )
    if not vectors:
        logger.warning("Decrypto embeddings empty or failed to load (path=%s)", path)
        return None
    return vectors


def _load_word_pack_index() -> List[Dict]:
    path = _assets_dir() / "decrypto_word_packs.json"
    if not path.exists():
        logger.warning("Decrypto word pack index missing for vocab load: %s", path)
        return []
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, list):
        logger.warning("Decrypto word pack index invalid for vocab load: %s", path)
        return []
    return [entry for entry in data if isinstance(entry, dict)]


def _load_words_from_pack(path: Path) -> List[str]:
    if not path.exists():
        logger.warning("Decrypto word pack file missing for vocab load: %s", path)
        return []
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if isinstance(data, dict):
        words = data.get("words", [])
    else:
        words = data
    if not isinstance(words, list):
        logger.warning("Decrypto word pack data invalid for vocab load: %s", path)
        return []
    result: List[str] = []
    for word in words:
        if not isinstance(word, str):
            continue
        cleaned = " ".join(word.strip().split())
        if cleaned:
            result.append(cleaned)
    return result


def _load_vocabulary() -> List[str]:
    start = time.perf_counter()
    packs = _load_word_pack_index()
    if not packs:
        return []
    vocab: List[str] = []
    base_dir = _assets_dir()
    for pack in packs:
        raw_path = pack.get("path")
        if not isinstance(raw_path, str) or not raw_path.strip():
            continue
        pack_path = Path(raw_path)
        if not pack_path.is_absolute():
            pack_path = base_dir / pack_path
        vocab.extend(_load_words_from_pack(pack_path))
    deduped: List[str] = []
    seen = set()
    for word in vocab:
        key = _normalize_text(word)
        if not key or key in seen:
            continue
        seen.add(key)
        deduped.append(word)
    duration = time.perf_counter() - start
    if duration >= _SLOW_LOAD_SECONDS:
        logger.warning(
            "Loaded decrypto vocabulary in %.3fs (words=%d, deduped=%d)",
            duration,
            len(vocab),
            len(deduped),
        )
    else:
        logger.info(
            "Loaded decrypto vocabulary in %.3fs (words=%d, deduped=%d)",
            duration,
            len(vocab),
            len(deduped),
        )
    return deduped


def _get_model() -> BaseVectorModel:
    if _WORD_MODEL is not None:
        return _WORD_MODEL
    # Bot searches run in worker threads. Serialize only first initialization;
    # multiple rooms must share a single copy of the embedding model.
    with _MODEL_LOCK:
        return _initialize_model()


def _initialize_model() -> BaseVectorModel:
    global _WORD_MODEL
    global _MODEL_MODE
    if _WORD_MODEL is None:
        start = time.perf_counter()
        vocab = _load_vocabulary()
        embeddings = _load_embeddings(priority_words=vocab)
        if embeddings:
            _WORD_MODEL = WordVectorModel(embeddings, fallback_vocabulary=vocab)
            _MODEL_MODE = "embeddings"
            duration = time.perf_counter() - start
            if duration >= _SLOW_LOAD_SECONDS:
                logger.warning(
                    "Initialized decrypto model (mode=embeddings, vectors=%d, fallback_vocab=%d, %.3fs)",
                    len(embeddings),
                    len(vocab),
                    duration,
                )
            else:
                logger.info(
                    "Initialized decrypto model (mode=embeddings, vectors=%d, fallback_vocab=%d, %.3fs)",
                    len(embeddings),
                    len(vocab),
                    duration,
                )
        else:
            _WORD_MODEL = NgramVectorModel(vocab)
            _MODEL_MODE = "fallback"
            duration = time.perf_counter() - start
            if duration >= _SLOW_LOAD_SECONDS:
                logger.warning(
                    "Initialized decrypto model (mode=fallback, vocab=%d, %.3fs)",
                    len(vocab),
                    duration,
                )
            else:
                logger.info(
                    "Initialized decrypto model (mode=fallback, vocab=%d, %.3fs)",
                    len(vocab),
                    duration,
                )
    return _WORD_MODEL


def get_model_mode(load: bool = True) -> str:
    if load and _WORD_MODEL is None:
        _get_model()
    return _MODEL_MODE or "not_loaded"


def _history_by_slot(history: List[Dict]) -> Dict[int, List[str]]:
    mapping: Dict[int, List[str]] = {1: [], 2: [], 3: [], 4: []}
    for entry in history:
        code = entry.get("code") or []
        clues = entry.get("clues") or []
        if not isinstance(code, list) or not isinstance(clues, list):
            continue
        for idx, number in enumerate(code):
            if idx >= len(clues):
                continue
            if number in mapping:
                clue = clues[idx]
                if isinstance(clue, str) and clue.strip():
                    mapping[number].append(clue)
    return mapping


def _average_vectors(vectors: List[Dict[str, float]]) -> Optional[Dict[str, float]]:
    if not vectors:
        return None
    avg: Dict[str, float] = {}
    for vec in vectors:
        for token, val in vec.items():
            avg[token] = avg.get(token, 0.0) + val
    count = float(len(vectors))
    for token in list(avg.keys()):
        avg[token] = avg[token] / count
    return avg


def _best_unique_assignment(scores: List[List[float]]) -> Optional[List[int]]:
    if len(scores) != 3 or any(len(row) != 4 for row in scores):
        return None
    best_perm: Optional[Tuple[int, int, int]] = None
    best_score = None
    for perm in permutations(range(4), 3):
        total = scores[0][perm[0]] + scores[1][perm[1]] + scores[2][perm[2]]
        if best_score is None or total > best_score:
            best_score = total
            best_perm = perm
    if best_perm is None:
        return None
    return [idx + 1 for idx in best_perm]


def _is_disallowed_clue(
    word: str,
    target: str,
    keywords: List[str],
    used: set,
    keyword_keys: Optional[set] = None,
    keyword_chars: Optional[set] = None,
) -> bool:
    """House rules: a clue may not reuse, spell, or share a character with a keyword."""
    if not isinstance(word, str):
        return True
    normalized = _normalize_text(word)
    if not normalized or normalized in used:
        return True
    key = _simplified_key(word)
    if not key or key in used:
        return True
    if keyword_keys is None:
        keyword_keys = {_simplified_key(kw) for kw in keywords if isinstance(kw, str)}
    if key in keyword_keys:
        return True
    if keyword_chars is None:
        keyword_chars = _cjk_chars(keywords)
    clue_chars = _cjk_chars([key])
    if clue_chars and keyword_chars and clue_chars.intersection(keyword_chars):
        return True
    target_key = _simplified_key(target)
    if target_key and (target_key in key or key in target_key):
        return True
    return False


def _clue_window(directness: float) -> Tuple[int, int]:
    """Half-open range of neighbour ranks the bot may draw a clue from."""
    span = max(0.0, 1.0 - directness)
    lo = int(round(_CLUE_WINDOW_LO * span * span))
    hi = lo + int(round(_CLUE_WINDOW_WIDTH_BASE + (_CLUE_WINDOW_WIDTH * (span ** _CLUE_WINDOW_POW))))
    return lo, hi


def _score_clue_candidate(
    model: BaseVectorModel,
    candidate: str,
    sim_target: float,
    other_keywords: List[str],
    history_clues: List[str],
    anchors: List[str],
    clue_pool: Dict[str, float],
    directness: float,
) -> float:
    """Score one candidate clue; higher is better.

    Margin over the other keywords keeps the clue decodable by the teammate.
    The directness term pushes the clue away from the target's nearest
    neighbours, and the history term keeps it out of the region the opponents
    have already seen for this keyword.
    """
    span = 1.0 - directness
    sim_other = max((model.similarity(candidate, other) for other in other_keywords), default=0.0)
    margin = sim_target - sim_other
    score = (_CLUE_MARGIN_WEIGHT * margin) - (_CLUE_OBVIOUS_WEIGHT * span * sim_target)
    if history_clues:
        sim_history = max(model.similarity(candidate, clue) for clue in history_clues)
        score -= (_CLUE_HISTORY_BASE + (_CLUE_HISTORY_DIRECTNESS * span)) * sim_history
    if anchors:
        coherence = sum(model.similarity(candidate, anchor) for anchor in anchors) / float(len(anchors))
        if coherence < _CLUE_COHERENCE_FLOOR:
            score -= _CLUE_COHERENCE_PENALTY * (_CLUE_COHERENCE_FLOOR - coherence)
    score += _CLUE_COMMON_WEIGHT * clue_pool.get(candidate, 0.5)
    if margin < _CLUE_MARGIN_FLOOR:
        score -= _CLUE_MARGIN_PENALTY * (_CLUE_MARGIN_FLOOR - margin)
    return score


def _pick_fallback_clue(
    model: BaseVectorModel,
    target: str,
    other_keywords: List[str],
    keywords: List[str],
    used: set,
    chosen: List[str],
    target_is_cjk: bool,
    keyword_keys: set,
    keyword_chars: set,
) -> Optional[str]:
    """Last resort when no neighbour qualifies: the pack word with the best margin."""
    fallback_vocab = (
        model.fallback_vocabulary if getattr(model, "fallback_vocabulary", None) else model.vocabulary
    )
    pool = [
        word
        for word in fallback_vocab
        if isinstance(word, str)
        and word.strip()
        and (not target_is_cjk or _contains_cjk(word))
        and word not in chosen
        and not _is_disallowed_clue(word, target, keywords, used, keyword_keys, keyword_chars)
    ]
    if not pool:
        return None
    if model.vector(target):
        best_word = None
        best_margin = None
        for word in pool:
            margin = model.similarity(word, target) - max(
                (model.similarity(word, other) for other in other_keywords), default=0.0
            )
            if best_margin is None or margin > best_margin:
                best_margin = margin
                best_word = word
        return best_word
    pool.sort()
    return pool[0]


def _native_pick_encryptor_clues(
    keywords: List[str],
    code: List[int],
    used_clues: List[str],
    history: List[Dict],
    clue_directness: Optional[float] = None,
) -> Optional[List[str]]:
    """Select clues for encryptor role using the native vector-space heuristic."""
    start = time.perf_counter()
    if not isinstance(keywords, list) or len(keywords) != 4:
        return None
    if not isinstance(code, list) or len(code) != 3:
        return None
    directness = normalize_clue_directness(clue_directness)
    model = _get_model()
    used = set()
    for item in used_clues or []:
        if isinstance(item, str):
            used.add(_normalize_text(item))
            used.add(_simplified_key(item))
    keyword_keys = {_simplified_key(kw) for kw in keywords if isinstance(kw, str)}
    keyword_chars = _cjk_chars(keywords)
    history_by_slot = _history_by_slot(history or [])
    clue_pool = getattr(model, "clue_pool", None) or {}
    window_lo, window_hi = _clue_window(directness)
    chosen: List[str] = []

    for number in code:
        if not isinstance(number, int) or number < 1 or number > 4:
            return None
        target = keywords[number - 1]
        if not isinstance(target, str) or not target.strip():
            return None
        target_is_cjk = _contains_cjk(target)
        other_keywords = [kw for idx, kw in enumerate(keywords) if idx != number - 1]
        candidates = model.top_similar(target, _CLUE_POOL_N) if model.vocabulary else []
        anchors = [
            word for _, word in candidates[: _CLUE_ANCHOR_COUNT * 3] if word != target
        ][:_CLUE_ANCHOR_COUNT]
        eligible: List[Tuple[int, float, str]] = []

        for rank, (sim_target, word) in enumerate(candidates):
            if not isinstance(word, str) or not word.strip():
                continue
            if clue_pool and word not in clue_pool:
                continue
            if target_is_cjk and not _contains_cjk(word):
                continue
            if word in chosen:
                continue
            if _is_disallowed_clue(word, target, keywords, used, keyword_keys, keyword_chars):
                continue
            if not isinstance(sim_target, (int, float)):
                sim_target = model.similarity(word, target)
            eligible.append((rank, float(sim_target), word))

        window = [item for item in eligible if window_lo <= item[0] < window_hi]
        if not window:
            window = eligible[-_CLUE_FALLBACK_N:] or eligible

        history_clues = history_by_slot.get(number, [])[-_CLUE_HISTORY_LIMIT:]
        best_word = None
        best_score = None

        for _, sim_target, word in window:
            score = _score_clue_candidate(
                model,
                word,
                sim_target,
                other_keywords,
                history_clues,
                anchors,
                clue_pool,
                directness,
            )
            if best_score is None or score > best_score:
                best_score = score
                best_word = word

        if best_word is None:
            best_word = _pick_fallback_clue(
                model,
                target,
                other_keywords,
                keywords,
                used,
                chosen,
                target_is_cjk,
                keyword_keys,
                keyword_chars,
            )
            if best_word is None:
                logger.error("Decrypto bot failed to find fallback clue (slot=%s)", number)
                return None
            logger.warning("Decrypto bot using fallback clue pool (slot=%s)", number)

        chosen.append(best_word)
        used.add(_normalize_text(best_word))
        used.add(_simplified_key(best_word))

    duration = time.perf_counter() - start
    if duration >= _SLOW_OPERATION_SECONDS:
        logger.warning(
            "Decrypto bot clue selection slow (slots=3, %.3fs)",
            duration,
        )
    return chosen


def _native_pick_decrypt_guess(
    clues: List[str],
    keywords: List[str],
    history: List[Dict],
) -> Optional[List[int]]:
    """Select decrypt guess for teammate role (native)."""
    start = time.perf_counter()
    if not isinstance(clues, list) or len(clues) != 3:
        return None
    if not isinstance(keywords, list) or len(keywords) != 4:
        return None
    model = _get_model()
    scores: List[List[float]] = []
    for clue in clues:
        if not isinstance(clue, str):
            return None
        row = [model.similarity(clue, kw) for kw in keywords]
        scores.append(row)

    guess = _best_unique_assignment(scores)
    if not guess:
        return None

    # Confidence check: if any clue is too ambiguous, keep deterministic but allow.
    for row in scores:
        ordered = sorted(row, reverse=True)
        if len(ordered) >= 2 and (ordered[0] - ordered[1]) < _CONFIDENCE_THRESHOLD:
            break

    duration = time.perf_counter() - start
    if duration >= _SLOW_OPERATION_SECONDS:
        logger.warning(
            "Decrypto bot decrypt guess slow (clues=%d, %.3fs)",
            len(clues),
            duration,
        )
    return guess


def is_all_zero_similarity(clues: List[str], keywords: List[str]) -> Optional[bool]:
    """Return True when every clue-keyword similarity score is exactly zero."""
    if not isinstance(clues, list) or len(clues) != 3:
        return None
    if not isinstance(keywords, list) or len(keywords) != 4:
        return None
    model = _get_model()
    for clue in clues:
        if not isinstance(clue, str):
            return None
        for keyword in keywords:
            if not isinstance(keyword, str):
                return None
            if model.similarity(clue, keyword) != 0.0:
                return False
    return True


def _native_pick_intercept_guess(
    clues: List[str],
    opponent_history: List[Dict],
) -> Optional[List[int]]:
    """Select intercept guess for opponent role using centroid clustering (native)."""
    start = time.perf_counter()
    if not isinstance(clues, list) or len(clues) != 3:
        return None
    model = _get_model()
    history_by_slot = _history_by_slot(opponent_history or [])

    centroid_vectors: Dict[int, Optional[object]] = {}
    all_vectors: List[object] = []
    for slot in range(1, 5):
        vectors: List[object] = []
        for clue in history_by_slot.get(slot, []):
            vec = model.vector(clue)
            if vec:
                vectors.append(vec)
        all_vectors.extend(vectors)
        centroid_vectors[slot] = model.average_vectors(vectors)

    global_centroid = model.average_vectors(all_vectors)
    for slot in range(1, 5):
        if centroid_vectors[slot] is None:
            centroid_vectors[slot] = global_centroid or model.zero_vector()

    scores: List[List[float]] = []
    for clue in clues:
        if not isinstance(clue, str):
            return None
        clue_vec = model.vector(clue)
        row: List[float] = []
        for slot in range(1, 5):
            centroid = centroid_vectors.get(slot)
            if centroid is None or not clue_vec:
                row.append(0.0)
            else:
                row.append(model.cosine_vectors(clue_vec, centroid))
        scores.append(row)

    guess = _best_unique_assignment(scores)
    if not guess:
        return None
    duration = time.perf_counter() - start
    if duration >= _SLOW_OPERATION_SECONDS:
        logger.warning(
            "Decrypto bot intercept guess slow (clues=%d, %.3fs)",
            len(clues),
            duration,
        )
    return guess


_BOT_STRATEGIES: Dict[str, BotStrategy] = {
    "native": BotStrategy(
        strategy_id="native",
        label="native",
        description=(
            "Vector-space model with offline embeddings (fallbacks to n-gram similarity when missing). "
            "Supports bot_clue_directness (0-1)."
        ),
        pick_encryptor_clues=_native_pick_encryptor_clues,
        pick_decrypt_guess=_native_pick_decrypt_guess,
        pick_intercept_guess=_native_pick_intercept_guess,
    )
}


def get_bot_strategies() -> List[Dict]:
    strategies = []
    for strategy in _BOT_STRATEGIES.values():
        strategies.append(
            {
                "strategy_id": strategy.strategy_id,
                "label": strategy.label,
                "description": strategy.description,
            }
        )
    strategies.sort(key=lambda item: item["strategy_id"])
    return strategies


def normalize_bot_strategy_id(strategy_id: Optional[str]) -> str:
    if isinstance(strategy_id, str):
        normalized = strategy_id.strip()
        if normalized in _BOT_STRATEGIES:
            return normalized
    return DEFAULT_BOT_STRATEGY_ID


def _resolve_strategy(strategy_id: Optional[str]) -> BotStrategy:
    resolved = normalize_bot_strategy_id(strategy_id)
    return _BOT_STRATEGIES[resolved]


def pick_encryptor_clues(
    keywords: List[str],
    code: List[int],
    used_clues: List[str],
    history: List[Dict],
    strategy_id: Optional[str] = None,
    clue_directness: Optional[float] = None,
) -> Optional[List[str]]:
    """Select clues for encryptor role using a chosen bot strategy."""
    strategy = _resolve_strategy(strategy_id)
    return strategy.pick_encryptor_clues(keywords, code, used_clues, history, clue_directness)


def pick_decrypt_guess(
    clues: List[str],
    keywords: List[str],
    history: List[Dict],
    strategy_id: Optional[str] = None,
) -> Optional[List[int]]:
    """Select decrypt guess for teammate role using a chosen bot strategy."""
    strategy = _resolve_strategy(strategy_id)
    return strategy.pick_decrypt_guess(clues, keywords, history)


def pick_intercept_guess(
    clues: List[str],
    opponent_history: List[Dict],
    strategy_id: Optional[str] = None,
) -> Optional[List[int]]:
    """Select intercept guess for opponent role using a chosen bot strategy."""
    strategy = _resolve_strategy(strategy_id)
    return strategy.pick_intercept_guess(clues, opponent_history)
