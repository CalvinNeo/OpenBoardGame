#!/usr/bin/env python3
"""Build the Just One (独家暗语) word cards and the bot association table.

Cards: 110 cards x 5 Chinese words. The words come from the repo's own vetted
word packs (game/assets/ext2words.json plus a checked list taken from
basicwords.json / ext1words.json). Nothing is invented or left as a placeholder.

Associations: nearest neighbours from the local Decrypto word-vector file
(.decrypto/decrypto_vectors.vec) when it is present. They drive the bot clue
writer and the bot guesser. Candidates are filtered so a clue never repeats a
character of its target word, never uses a traditional-script variant, and is
never a homophone of the target. Without that file the existing
associations.json is left untouched, so the committed asset stays usable on
machines without vectors.

Usage:
  python scripts/gen_just_one_assets.py               # cards + associations
  python scripts/gen_just_one_assets.py --cards-only  # rebuild cards only
"""
import argparse
import json
import random
import re
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "game" / "assets"
OUT_DIR = ASSETS / "just_one"
CARDS_PATH = OUT_DIR / "cards.json"
ASSOC_PATH = OUT_DIR / "associations.json"
VECTOR_PATH = ROOT / ".decrypto" / "decrypto_vectors.vec"

CARD_COUNT = 110
WORDS_PER_CARD = 5
NEIGHBOURS = 20
MIN_SCORE = 0.30

# Extra words from basicwords.json / ext1words.json, checked by hand so the deck
# reaches 110 cards. "非州" in basicwords.json is a typo and is excluded.
EXTRA_WORDS = [
    "飞机", "外星人", "救护车", "蚂蚁", "苹果", "水族馆", "气球", "竹子", "香蕉", "蝙蝠",
    "蜜蜂", "啤酒", "自行车", "鸟", "生日", "饼干", "船", "书", "瓶子", "猫",
    "相机", "糖果", "汽车", "城堡", "咖啡", "奶酪", "樱桃", "巧克力", "教堂", "时钟",
    "小丑", "电脑", "音乐会", "螃蟹", "王冠", "水晶", "骰子", "恐龙", "医生", "狗",
    "海豚", "鼓", "鸭子", "耳朵", "地球", "沙漠", "钻石", "大象", "电影", "火山",
    "火箭", "机器人", "消防车", "蜘蛛", "橙子", "博物馆", "画家", "音乐", "降落伞", "芒果",
    "火锅", "足球", "猫头鹰", "沙发", "滑板", "鹰", "婚礼", "薯片", "骨头", "潜艇",
    "杂志", "杯子", "网球", "面条", "隧道", "梳子", "云朵", "犀牛", "工厂", "火车",
    "蜻蜓", "披萨", "斑马", "收音机", "口香糖", "卡车", "信封", "宫殿", "兔子", "峡谷",
    "豆腐", "草莓", "围棋", "寺庙", "魔术", "村庄", "手表", "钞票", "歌剧", "服务员",
    "海盗", "龙虾", "扑克", "护士", "狐狸", "鲸鱼", "窗户", "凤凰", "西装", "钢琴",
    "鼻子", "月球", "海啸", "端午节", "长颈鹿", "珍珠", "瀑布", "孔雀", "警察", "爆竹",
    "虾", "玫瑰", "萨克斯", "蚊子", "草原", "蟾蜍", "生姜", "吸血鬼", "奖杯", "墨镜",
    "围巾", "订书机", "小提琴", "扳手", "码头", "雪", "酸奶", "瓢虫", "卫星", "珊瑚",
    "考拉", "密码", "餐厅", "叉子", "武士", "温室", "楼梯", "法官", "明信片", "书店",
    "阴影", "雷鸣", "豹子", "牙齿", "企鹅", "金字塔", "雪人", "忍者", "章鱼", "公主",
    "王子", "南瓜", "浣熊", "彩虹", "铁路", "雨", "老鼠", "剃刀", "河流", "道路",
    "岩石", "帆船", "沙拉", "盐", "沙丘", "三明治", "锯子", "学校", "剪刀", "蝎子",
    "屏幕", "雕塑", "海洋", "海豹", "鲨鱼", "绵羊", "衬衫", "鞋子", "商店", "骷髅",
    "天空", "蛇", "袜子", "士兵", "声音", "汤", "太空",
]

# Deck words that have no row in the local vector file. They are replaced by
# extra words so every card word can drive the bot clue writer and guesser.
NO_VECTOR_WORDS = {
    "成语接龙", "搜索引擎", "水晶鞋", "灯神", "牛魔王", "筋斗云", "表情包", "视频通话",
}

# Clues that are too generic to point at any single target word.
STOP_WORDS = {
    "我们", "你们", "他们", "她们", "它们", "自己", "大家", "别人", "什么", "怎么",
    "为什么", "因为", "所以", "但是", "如果", "就是", "可以", "没有", "已经", "这个",
    "那个", "这些", "那些", "一个", "一些", "一种", "一样", "一般", "一直", "一定",
    "非常", "特别", "比较", "很多", "所有", "其他", "其中", "以及", "或者", "而且",
    "然后", "之后", "之前", "现在", "当时", "时候", "地方", "东西", "事情", "问题",
    "方面", "情况", "结果", "开始", "最后", "需要", "进行", "使用", "通过", "不同",
    "相同", "重要", "主要", "部分", "整个", "成为", "出现", "存在", "知道", "觉得",
    "看到", "发现", "发生", "认为", "表示", "具有", "出来", "起来", "下去", "上去",
    "一样", "一起", "一直", "不要", "不能", "不会", "这样", "那样", "怎么", "多少",
}

WORD_RE = re.compile(r"^[\u4e00-\u9fff]{2,4}$")


def load_word_pool():
    ext2 = json.loads((ASSETS / "ext2words.json").read_text(encoding="utf-8"))
    pool, seen = [], set()
    for word in ext2["words"] + EXTRA_WORDS:
        word = word.strip()
        if not WORD_RE.match(word) or word in seen or word in NO_VECTOR_WORDS:
            continue
        seen.add(word)
        pool.append(word)
    expected = CARD_COUNT * WORDS_PER_CARD
    if len(pool) < expected:
        raise SystemExit(f"need {expected} unique words, got {len(pool)}")
    # Keep the category-balanced pack first, then extras in the curated order.
    return pool[:expected]


def load_vetted_clues():
    """Common words from the repo's own word packs: preferred bot clues."""
    vetted, seen = [], set()
    sources = [
        (ASSETS / "ext2words.json", "words"),
        (ASSETS / "basicwords.json", "words"),
        (ASSETS / "ext1words.json", "words"),
        (ASSETS / "duanzhang_quyi" / "words.json", "cards"),
    ]
    for path, key in sources:
        data = json.loads(path.read_text(encoding="utf-8"))
        rows = data[key]
        for row in rows:
            for word in (row if isinstance(row, list) else [row]):
                word = str(word).strip()
                if WORD_RE.match(word) and word not in seen and word != "非州":
                    seen.add(word)
                    vetted.append(word)
    for entry in json.loads((ASSETS / "codenames" / "words.json").read_text(encoding="utf-8")):
        word = str(entry.get("zh", "")).strip()
        if WORD_RE.match(word) and word not in seen:
            seen.add(word)
            vetted.append(word)
    return sorted(vetted)


def build_cards(pool):
    rng = random.Random(20261112)
    shuffled = list(pool)
    rng.shuffle(shuffled)
    return [shuffled[i:i + WORDS_PER_CARD] for i in range(0, len(shuffled), WORDS_PER_CARD)]


def write_cards(cards):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "version": 1,
        "source": "OpenBoardGame word packs: game/assets/ext2words.json (495) + 55 checked words from basicwords.json / ext1words.json",
        "card_count": len(cards),
        "words_per_card": WORDS_PER_CARD,
        "cards": cards,
    }
    CARDS_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(cards)} cards to {CARDS_PATH.relative_to(ROOT)}")


def load_vectors():
    """Load every Chinese 2-4 character word vector from the local vec file."""
    words, rows = [], []
    with VECTOR_PATH.open("rb") as handle:
        header = handle.readline().decode("utf-8").strip().split()
        dimension = int(header[1])
        for raw in handle:
            cut = raw.find(b" ")
            if cut <= 0:
                continue
            try:
                word = raw[:cut].decode("utf-8")
            except UnicodeDecodeError:
                continue
            if not WORD_RE.match(word):
                continue
            values = np.fromstring(raw[cut + 1:], dtype=np.float32, sep=" ")
            if values.size != dimension:
                continue
            words.append(word)
            rows.append(values)
    matrix = np.vstack(rows)
    # A handful of rows in the source file hold non-finite values.
    finite = np.isfinite(matrix).all(axis=1)
    norms = np.linalg.norm(matrix, axis=1)
    keep = finite & np.isfinite(norms) & (norms > 0)
    matrix = (matrix[keep] / norms[keep, None]).astype(np.float32)
    words = [word for word, flag in zip(words, keep) if flag]
    return words, matrix


def build_associations(pool):
    from opencc import OpenCC
    from pypinyin import lazy_pinyin

    to_simplified = OpenCC("t2s").convert
    targets = sorted(pool)
    vetted = load_vetted_clues()
    vetted_set = set(vetted)
    words, matrix = load_vectors()
    index = {word: position for position, word in enumerate(words)}
    missing = [word for word in targets if word not in index]
    print(f"vector vocabulary: {len(words)} words, targets covered: {len(targets) - len(missing)}/{len(targets)}")

    # Simplified-only candidates: a traditional-script variant is the same word.
    candidates, candidate_rows = [], []
    for position, word in enumerate(words):
        if to_simplified(word) != word or word in STOP_WORDS:
            continue
        candidates.append(word)
        candidate_rows.append(position)
    candidate_matrix = matrix[candidate_rows]
    print(f"simplified candidates: {len(candidates)}, vetted clue words: {len(vetted)}")

    associations = {}
    short = []
    for target in targets:
        if target not in index:
            continue
        with np.errstate(all="ignore"):
            scores = candidate_matrix @ matrix[index[target]]
        scores = np.nan_to_num(scores, nan=-1.0, posinf=1.0, neginf=-1.0)
        width = min(len(candidates), NEIGHBOURS * 6)
        top = np.argpartition(scores, -width)[-width:]
        top = top[np.argsort(-scores[top])]
        target_pinyin = "".join(lazy_pinyin(target))
        target_chars = set(target)
        picked = []
        for position in top:
            clue = candidates[position]
            score = float(scores[position])
            if score < MIN_SCORE:
                break
            # Same word family / variant: never reuse a character of the target.
            if target_chars & set(clue):
                continue
            if "".join(lazy_pinyin(clue)) == target_pinyin:
                continue
            picked.append([clue, round(score, 3)])
            if len(picked) >= NEIGHBOURS:
                break
        associations[target] = picked
        if len(picked) < 8:
            short.append((target, len(picked)))

    payload = {
        "version": 2,
        "source": "nearest neighbours from .decrypto/decrypto_vectors.vec (300d Chinese word vectors), simplified, no shared characters with the target, no target homophones",
        "neighbours": NEIGHBOURS,
        "min_score": MIN_SCORE,
        "vetted": vetted,
        "associations": associations,
    }
    ASSOC_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"wrote associations for {len(associations)} targets to {ASSOC_PATH.relative_to(ROOT)}")
    if short:
        print("targets with fewer than 8 clues:", short)
    return missing


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cards-only", action="store_true", help="rebuild cards.json and keep associations.json")
    args = parser.parse_args()
    pool = load_word_pool()
    write_cards(build_cards(pool))
    if args.cards_only:
        return
    if not VECTOR_PATH.is_file():
        print(f"{VECTOR_PATH} not found; keeping the existing {ASSOC_PATH.relative_to(ROOT)}")
        return
    missing = build_associations(pool)
    if missing:
        raise SystemExit("some deck words have no vector: " + " ".join(missing))


if __name__ == "__main__":
    main()
