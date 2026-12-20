"""Generate the Duanzhang Quyi (断章取义) word-card bank.

Every card holds four two-character words. The bank is built so a round stays
guessable from two single-character drawings:

- a card never holds two words from the same theme;
- a card never repeats a character across its four words, so one drawing can
  never fit two words on the same card;
- inside a theme a character appears in at most PER_THEME_CHAR_USE words, and
  BANNED_PAIRS keeps near-synonyms and look-alikes (计算 / 算计, 外套 / 大衣,
  信箱 / 邮筒, 台灯 / 吊灯) from sharing the bank at all;
- bank-wide there are no duplicate, reversed (AB/BA) or homophone pairs;
- every word is a common, concrete word that can be drawn; each theme list is
  ordered best-first and each theme has a quota, so the bank is made of
  familiar words instead of whatever happens to fit.

Run: python scripts/gen_duanzhang_quyi_words.py
Writes: game/assets/duanzhang_quyi/words.json
"""
import json
import random
from collections import Counter
from pathlib import Path

CARD_COUNT = 100
WORDS_PER_CARD = 4
PER_THEME_CHAR_USE = 2
MAX_CHAR_USE = 7
# Suffix characters carry no picture of their own, so they may repeat more
# often (狮子 / 猴子 / 兔子) than root characters.
SUFFIX_CHARS = "子头"
PER_THEME_SUFFIX_USE = 4
MAX_SUFFIX_USE = 40
SEED = 246

# Words are grouped by fine theme so look-alike items never share a card.
# Theme order is priority order (it decides which word of a banned pair wins a
# scarce character), and the order inside each theme is preference order:
# most familiar and drawable first.
THEMES = {
    "food": "饺子 包子 面条 米饭 蛋糕 面包 月饼 汤圆 粽子 糖果 咖啡 可乐 果汁 汽水 牛奶 豆浆 酱油 火锅 烧烤 炒菜 煎蛋 薯条 汉堡 披萨 寿司 烤鸭 香肠 酸奶 雪糕 鸡腿 布丁 沙拉 牛排 油条 煎饼 饼干 冰棍 馒头 烤肉 拉面 奶茶 烧饼 春卷 年糕 果酱 白糖 香油 炒饭 薯片 鱼丸 虾仁",
    "mammal": "老虎 狮子 大象 熊猫 猴子 兔子 小狗 狐狸 斑马 袋鼠 骆驼 山羊 野猪 老鼠 刺猬 蝙蝠 猎豹 考拉 海豹 绵羊 小猫 狗熊 驯鹿 松鼠 犀牛 水獭 羚羊 野狼 仓鼠 牦牛 麋鹿 棕熊 海狮 河马 海象",
    "fruit": "苹果 香蕉 西瓜 草莓 葡萄 柠檬 芒果 桃子 菠萝 椰子 荔枝 红枣 榴莲 柿子 梨子 甘蔗 山楂 蓝莓 樱桃 石榴 杏子 柚子 枇杷 杨梅 桂圆 桑葚 橄榄",
    "vegetable": "白菜 萝卜 土豆 番茄 黄瓜 茄子 辣椒 蘑菇 玉米 花生 大蒜 生姜 洋葱 南瓜 莲藕 竹笋 木耳 核桃 板栗 豌豆 红薯 芋头 山药 豆角 豆芽 海带 紫菜 韭菜 芹菜 菠菜 青菜 冬瓜 苦瓜 丝瓜 花椒",
    "vehicle": "火车 汽车 飞机 轮船 地铁 火箭 飞船 卫星 潜艇 坦克 雪橇 摩托 电梯 游艇 竹筏 油轮 卡车 马车 帆船 渔船 缆车 吊车 警车 轿车 货车 客车 跑车 木筏 板车 铲车 渡船",
    "tool": "锤子 剪刀 菜刀 斧头 绳子 扫帚 拖把 抹布 水桶 鱼竿 渔网 弓箭 盾牌 宝剑 蜡烛 灯笼 电池 灯泡 开关 钳子 扳手 插座 电线 钉子 螺丝 铲子 锄头 镰刀 铁链 镊子 鱼钩 弹弓 匕首 长矛 大刀 火把 火炬 针线 钻头 砂纸 麻袋 扁担 箩筐 竹篮 木桶 梯子 刷子",
    "bird": "企鹅 孔雀 老鹰 燕子 麻雀 乌鸦 鸽子 天鹅 鹦鹉 海鸥 鸵鸟 喜鹊 鸭子 公鸡 白鹭 山鸡 野鸭 大雁 翠鸟 鹌鹑",
    "water_creature": "金鱼 鲨鱼 海豚 螃蟹 乌龟 蜗牛 青蛙 蜥蜴 恐龙 蝌蚪 水母 海星 贝壳 珊瑚 龙虾 河豚 鳄鱼 鲸鱼 章鱼 泥鳅 对虾 鱿鱼 海马 河蚌 鲤鱼",
    "insect": "蚂蚁 蜜蜂 蝴蝶 蜻蜓 螳螂 蜘蛛 蚯蚓 蚊子 苍蝇 蟑螂 瓢虫 蚱蜢 知了 蝎子 蜈蚣",
    "household": "牙刷 牙膏 毛巾 肥皂 脸盆 浴缸 马桶 水井 枕头 钥匙 门铃 窗户 楼梯 阳台 屋顶 烟囱 信箱 衣架 梳子 浴巾 蚊帐 草席 竹席 碗柜 橱柜 水塔",
    "clothing": "帽子 鞋子 袜子 手套 围巾 毛衣 衬衫 裤子 背心 拖鞋 围裙 领带 腰带 纽扣 拉链 口袋 短袖 大衣 手帕 外套 裙子 短裤 靴子 雨衣 雨鞋 泳衣 睡衣",
    "sky": "太阳 月亮 星星 彩虹 云朵 闪电 台风 暴雨 大雪 冰雹 洪水 火山 地震 晚霞 极光 狂风 海浪 火苗 大雾 干旱 露珠 霜花 雪花 冰块 烟雾 灰烬 潮汐 乌云 细雨 星空",
    "landscape": "沙漠 草原 森林 湖泊 高山 峡谷 河流 海洋 岛屿 瀑布 小溪 池塘 石头 稻田 花园 竹林 悬崖 洞穴 泉水 雪山 沙滩 果园 冰川 泥土 田野 沼泽 绿洲 岩石 麦田 河岸 湖面 山峰 山谷 沙子",
    "building": "银行 车站 码头 公园 广场 寺庙 城堡 宫殿 长城 灯塔 桥梁 风车 书店 药店 帐篷 菜场 旅馆 茅屋 粮仓 茶馆 铁塔 水车 木屋 饭馆 牧场 农场 温室 鸟巢 鸡舍 狗窝 蚁穴 蛛网 鱼塘 操场 泳池 球场 舞台 楼阁 牌坊 城墙 城门 水库 大坝 电站 油井 矿井 石桥 木桥 吊桥",
    "accessory": "眼镜 口罩 耳机 扇子 雨伞 头盔 皇冠 项链 戒指 耳环 手镯 发卡 钱包 拐杖 背包 行李 铠甲 墨镜",
    "stationery": "铅笔 钢笔 毛笔 蜡笔 橡皮 尺子 书包 黑板 粉笔 图钉 胶水 画笔 画框 信封 书签 画册 纸船 纸鹤 纸杯 纸箱",
    "furniture": "桌子 椅子 沙发 床垫 窗帘 地毯 镜子 衣柜 书架 床铺 摇篮 屏风 茶几 藤椅",
    "tableware": "茶杯 酒杯 饭碗 盘子 筷子 勺子 叉子 锅盖 菜板 茶壶 奶瓶 吸管 砂锅 瓶子 汤勺 铁锅 水壶 瓦罐 陶罐",
    "body": "鼻子 嘴巴 耳朵 牙齿 舌头 头发 眉毛 胡子 脖子 肩膀 胳膊 手指 拳头 肚子 屁股 大腿 脚趾 心脏 骨头 皮肤 眼泪 口水 指纹",
    "ball_sport": "足球 篮球 排球 网球 乒乓 冰球 棒球 台球 铅球 皮球 泳圈 哑铃",
    "sport_action": "跑步 游泳 跳舞 唱歌 骑马 划船 爬山 滑雪 跳绳 拔河 骑车 洗衣 浇花 遛狗 野餐 露营 砍柴 钓鱼 射箭 踢球 打球 跳水 潜水 做饭 扫地 挑水 搬砖 挖土 播种 收割 喂鸡 牧羊 捕鱼 滑冰 滑板 冲浪 攀岩 体操 拳击 赛跑 跳高 举重 跨栏 击剑 蹦极 秋千",
    "plant": "松树 柳树 梧桐 银杏 樱花 玫瑰 牡丹 百合 芦苇 竹子 藤蔓 青苔 盆栽 落叶 种子 棉花 麦穗 树苗 枫树 大豆 高粱 小麦 水稻 油菜 盆景 枯叶 稻穗 烟叶",
    "toy_game": "风筝 陀螺 气球 弹珠 积木 拼图 魔方 扑克 骰子 麻将 象棋 棋盘 木马 滑梯 沙包 围棋",
    "appliance": "冰箱 闹钟 台灯 手表 沙漏 电视 空调 相机 烤箱 电脑 风扇 吊灯 挂钟 路灯 怀表 电灯",
    "music": "钢琴 吉他 笛子 二胡 琵琶 铜锣 口琴 喇叭 古筝 大鼓 唢呐 扬琴 木琴 竖琴 腰鼓",
    "celebration": "烟花 爆竹 彩带 奖杯 金牌 礼物 红包 春联 横幅 面具 银牌 鞭炮 礼花",
    "mineral": "宝石 黄金 白银 珍珠 煤炭 石油 铁矿 铜矿 钻石 水晶 玛瑙 翡翠",
    "city": "喷泉 雕像 钟楼 鼓楼 邮筒 胡同 天桥 花坛 草坪",
}

# How many words each theme contributes. They sum to 400.
QUOTAS = {
    "food": 30,
    "mammal": 20,
    "fruit": 18,
    "vegetable": 18,
    "vehicle": 16,
    "tool": 21,
    "bird": 14,
    "water_creature": 15,
    "insect": 11,
    "household": 16,
    "clothing": 17,
    "sky": 18,
    "landscape": 18,
    "building": 16,
    "accessory": 14,
    "stationery": 12,
    "furniture": 10,
    "tableware": 12,
    "body": 13,
    "ball_sport": 5,
    "sport_action": 17,
    "plant": 17,
    "toy_game": 15,
    "appliance": 8,
    "music": 10,
    "celebration": 8,
    "mineral": 6,
    "city": 5,
}

# Near-synonyms, look-alikes and reversed pairs. Only one word of a pair may
# enter the bank; the earlier word in theme order is the one that survives.
BANNED_PAIRS = [
    # reversed pairs and homophones
    ("计算", "算计"),
    ("代替", "替代"),
    ("故事", "事故"),
    ("喜欢", "欢喜"),
    ("感情", "情感"),
    ("语言", "言语"),
    ("嫉妒", "妒忌"),
    ("互相", "相互"),
    ("觉察", "察觉"),
    ("权利", "权力"),
    ("必须", "必需"),
    ("反应", "反映"),
    ("眼镜", "眼睛"),
    ("琵琶", "枇杷"),
    ("蜜蜂", "蜂蜜"),
    ("奶牛", "牛奶"),
    # near-synonyms and look-alikes
    ("扫把", "扫帚"),
    ("灯笼", "花灯"),
    ("蜡烛", "红烛"),
    ("糖果", "喜糖"),
    ("包子", "馒头"),
    ("米饭", "炒饭"),
    ("铅笔", "钢笔"),
    ("毛巾", "浴巾"),
    ("裤子", "短裤"),
    ("鞋子", "雨鞋"),
    ("眼镜", "墨镜"),
    ("暴雨", "细雨"),
    ("云朵", "乌云"),
    ("星星", "星空"),
    ("石头", "岩石"),
    ("湖泊", "湖面"),
    ("稻田", "麦田"),
    ("河流", "河岸"),
    ("草原", "草坪"),
    ("花园", "花坛"),
    ("樱花", "梅花"),
    ("樱花", "桃花"),
    ("落叶", "枯叶"),
    ("麦穗", "稻穗"),
    ("盆栽", "盆景"),
    ("铁矿", "铜矿"),
    ("宝石", "钻石"),
    ("大鼓", "腰鼓"),
    ("瓦罐", "陶罐"),
    ("勺子", "汤勺"),
    ("水壶", "茶壶"),
    ("手表", "怀表"),
    ("床垫", "床铺"),
    ("椅子", "藤椅"),
    ("碗柜", "橱柜"),
    ("草席", "竹席"),
    ("竹筏", "木筏"),
    ("水桶", "木桶"),
    ("火把", "火炬"),
    ("跳水", "潜水"),
    ("象棋", "围棋"),
    ("爆竹", "鞭炮"),
    ("茅屋", "木屋"),
    ("油井", "矿井"),
    ("桥梁", "石桥"),
    ("长城", "城墙"),
    ("弓箭", "射箭"),
    ("鱼竿", "钓鱼"),
    ("足球", "踢球"),
    ("踢球", "打球"),
    ("台风", "狂风"),
    ("沙漠", "沙滩"),
    ("果园", "花园"),
    ("灯塔", "铁塔"),
    ("烧烤", "烤肉"),
    ("篮球", "打球"),
    ("炒菜", "做饭"),
    ("扫地", "扫帚"),
    ("台灯", "吊灯"),
    ("闹钟", "挂钟"),
    ("滑雪", "滑冰"),
    ("金牌", "银牌"),
    ("书包", "背包"),
    ("面具", "口罩"),
    ("唢呐", "喇叭"),
    ("外套", "大衣"),
    ("信箱", "邮筒"),
    ("喷泉", "泉水"),
    ("雪糕", "冰棍"),
    ("春联", "横幅"),
    ("刷子", "牙刷"),
    ("扇子", "风扇"),
    ("梯子", "楼梯"),
    ("榴莲", "石榴"),
    ("樱桃", "樱花"),
    ("熊猫", "小猫"),
    ("轮船", "油轮"),
    ("月饼", "饼干"),
    ("毛衣", "大衣"),
]


def is_cjk(char):
    return 0x4E00 <= ord(char) <= 0x9FFF


def pinyin_key(word):
    """Pinyin with tones, so 鞋子 and 蝎子 stay distinct; None without pypinyin."""
    try:
        from pypinyin import Style, lazy_pinyin
    except ImportError:
        return None
    return tuple(lazy_pinyin(word, style=Style.TONE3, neutral_tone_with_five=True))


def banned_index():
    index = {}
    for left, right in BANNED_PAIRS:
        index.setdefault(left, set()).add(right)
        index.setdefault(right, set()).add(left)
    return index


def theme_limit(char):
    return PER_THEME_SUFFIX_USE if char in SUFFIX_CHARS else PER_THEME_CHAR_USE


def bank_limit(char):
    return MAX_SUFFIX_USE if char in SUFFIX_CHARS else MAX_CHAR_USE


def parse_pool():
    """Return {theme: [word, ...]} in preference order, rejecting malformed words."""
    pool = {}
    seen = {}
    for theme, line in THEMES.items():
        words = []
        for word in line.split():
            if len(word) != 2 or not all(is_cjk(ch) for ch in word):
                raise ValueError("not a two-character CJK word: %r (%s)" % (word, theme))
            if word in seen:
                raise ValueError("duplicate word %r in themes %s and %s" % (word, seen[word], theme))
            seen[word] = theme
            words.append(word)
        pool[theme] = words
    if sum(QUOTAS.values()) != CARD_COUNT * WORDS_PER_CARD:
        raise ValueError("quotas sum to %d, expected %d" % (sum(QUOTAS.values()), CARD_COUNT * WORDS_PER_CARD))
    if set(QUOTAS) != set(pool):
        raise ValueError("every theme needs a quota")
    return pool


def select_words(pool):
    """Pick 400 words: each theme up to its quota in preference order, then
    leftovers in theme order until the bank is full.

    Every constraint is checked against the words actually chosen, so a word
    that is skipped for clashing with an earlier one never uses up the theme's
    character budget for the word that comes after it."""
    total_target = CARD_COUNT * WORDS_PER_CARD
    banned = banned_index()
    bank_use = Counter()
    theme_use = {theme: Counter() for theme in pool}
    chosen = {theme: [] for theme in pool}
    chosen_words = set()
    chosen_keys = {}

    def fits(theme, word):
        if word in chosen_words:
            return False
        if word[::-1] in chosen_words or (banned.get(word, set()) & chosen_words):
            return False
        key = pinyin_key(word)
        if key is not None and key in chosen_keys:
            return False
        if any(theme_use[theme][ch] >= theme_limit(ch) for ch in word):
            return False
        return all(bank_use[ch] < bank_limit(ch) for ch in word)

    def take(theme, word):
        chosen[theme].append(word)
        chosen_words.add(word)
        key = pinyin_key(word)
        if key is not None:
            chosen_keys[key] = word
        for ch in word:
            theme_use[theme][ch] += 1
            bank_use[ch] += 1

    for theme, words in pool.items():
        quota = QUOTAS[theme]
        for word in words:
            if len(chosen[theme]) >= quota:
                break
            if fits(theme, word):
                take(theme, word)
    total = len(chosen_words)
    for theme, words in pool.items():
        if total >= total_target:
            break
        for word in words:
            if total >= total_target:
                break
            if fits(theme, word):
                take(theme, word)
                total += 1
    if total != total_target:
        raise RuntimeError("selected %d words, expected %d" % (total, total_target))
    return chosen


def try_group(selected, seed):
    """Deal the selected words into cards of four themes with no shared character."""
    rng = random.Random(seed)
    by_theme = {theme: list(words) for theme, words in selected.items() if words}
    for words in by_theme.values():
        rng.shuffle(words)
    cards = []
    while any(by_theme.values()):
        themes = sorted((theme for theme, words in by_theme.items() if words), key=lambda theme: -len(by_theme[theme]))
        if len(themes) < WORDS_PER_CARD:
            return None
        start_theme = themes[0]
        card = [by_theme[start_theme].pop(0)]
        card_chars = set(card[0])
        for theme in themes[1:]:
            if len(card) == WORDS_PER_CARD:
                break
            for index, word in enumerate(by_theme[theme]):
                if set(word) & card_chars:
                    continue
                card.append(word)
                card_chars |= set(word)
                by_theme[theme].pop(index)
                break
        if len(card) < WORDS_PER_CARD:
            return None
        cards.append(card)
    return cards


def build_cards(pool):
    selected = select_words(pool)
    for attempt in range(400):
        cards = try_group(selected, SEED + attempt)
        if cards is not None:
            return cards, selected, SEED + attempt
    raise RuntimeError("could not deal the selected words into %d cards" % CARD_COUNT)


def validate(cards, selected):
    theme_of = {}
    for theme, words in selected.items():
        for word in words:
            theme_of[word] = theme
    if len(cards) != CARD_COUNT:
        raise ValueError("expected %d cards, got %d" % (CARD_COUNT, len(cards)))
    words = [word for card in cards for word in card]
    if len(words) != CARD_COUNT * WORDS_PER_CARD or len(set(words)) != len(words):
        raise ValueError("cards do not hold %d unique words" % (CARD_COUNT * WORDS_PER_CARD))
    char_use = Counter()
    theme_char_use = {}
    for index, card in enumerate(cards):
        if len(card) != WORDS_PER_CARD:
            raise ValueError("card %d does not hold four words: %r" % (index, card))
        card_chars = set()
        themes = []
        for word in card:
            if word not in theme_of:
                raise ValueError("card %d holds a word outside the selection: %r" % (index, word))
            if set(word) & card_chars:
                raise ValueError("card %d repeats a character: %r" % (index, card))
            card_chars |= set(word)
            themes.append(theme_of[word])
            counts = theme_char_use.setdefault(theme_of[word], Counter())
            for ch in word:
                char_use[ch] += 1
                counts[ch] += 1
        if len(set(themes)) != len(themes):
            raise ValueError("card %d repeats a theme: %r" % (index, card))
    for theme, counts in theme_char_use.items():
        over = [(ch, count) for ch, count in counts.items() if count > theme_limit(ch)]
        if over:
            raise ValueError("theme %s overuses a character: %r" % (theme, sorted(over)))
    over = [(ch, count) for ch, count in char_use.items() if count > bank_limit(ch)]
    if over:
        raise ValueError("characters used too often: %r" % sorted(over))
    word_set = set(words)
    reversed_pairs = sorted(word for word in word_set if word[::-1] in word_set and word < word[::-1])
    if reversed_pairs:
        raise ValueError("reversed pairs: %r" % reversed_pairs)
    banned = sorted(pair for pair in BANNED_PAIRS if pair[0] in word_set and pair[1] in word_set)
    if banned:
        raise ValueError("banned near-synonym pairs: %r" % banned)
    keys = {}
    checked = True
    for word in words:
        key = pinyin_key(word)
        if key is None:
            checked = False
            continue
        if key in keys:
            raise ValueError("homophone pair: %r and %r" % (keys[key], word))
        keys[key] = word
    return {
        "cards": len(cards),
        "words": len(words),
        "distinct_chars": len(char_use),
        "max_char_use": max(char_use.values()),
        "shared_char_pairs": sum(count * (count - 1) // 2 for ch, count in char_use.items() if ch not in SUFFIX_CHARS),
        "suffix_words": sum(1 for word in words if word[1] in SUFFIX_CHARS),
        "homophones_checked": checked,
    }


def main():
    pool = parse_pool()
    cards, selected, seed = build_cards(pool)
    stats = validate(cards, selected)
    out = Path(__file__).resolve().parents[1] / "game" / "assets" / "duanzhang_quyi" / "words.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "version": 2,
        "note": "100 four-word cards (400 two-character words) for Duanzhang Quyi / 断章取义; "
                "no card mixes themes or repeats a character",
        "cards": cards,
    }
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + chr(10), encoding="utf-8")
    print("wrote %s cards=%d words=%d seed=%d" % (out, stats["cards"], stats["words"], seed))
    print("distinct_chars=%d max_char_use=%d shared_char_pairs=%d suffix_words=%d homophones_checked=%s" % (
        stats["distinct_chars"], stats["max_char_use"], stats["shared_char_pairs"],
        stats["suffix_words"], stats["homophones_checked"]))


if __name__ == "__main__":
    main()
