"""Original Chinese text and compact online encounters for the D&D starter game.

Two adventures ship with the game: Heroes of the Borderlands (the default) and
Lost Mine of Phandelver. Both are explicitly labelled adaptations, not
transcriptions of the published books: every scene summary, DM prompt and map
here is written for this project. General mechanics follow the 2024 free rules.
"""

ABILITIES = {"str": "力量", "dex": "敏捷", "con": "体质", "int": "智力", "wis": "感知", "cha": "魅力"}
SKILLS = {
    "athletics": ("运动", "str"), "acrobatics": ("体操", "dex"),
    "sleight": ("巧手", "dex"), "stealth": ("隐匿", "dex"),
    "arcana": ("奥秘", "int"), "history": ("历史", "int"),
    "investigation": ("调查", "int"), "nature": ("自然", "int"),
    "religion": ("宗教", "int"), "animal": ("驯兽", "wis"),
    "insight": ("洞悉", "wis"), "medicine": ("医药", "wis"),
    "perception": ("察觉", "wis"), "survival": ("求生", "wis"),
    "deception": ("欺瞒", "cha"), "intimidation": ("威吓", "cha"),
    "performance": ("表演", "cha"), "persuasion": ("游说", "cha"),
}
CLASSES = {
    "fighter": {"name": "战士", "emoji": "⚔️", "role": "前线 · 武器与防护", "hp": 12, "hit_die": 10, "ac": 18,
                "mods": {"str": 3, "dex": 1, "con": 2, "int": 0, "wis": 1, "cha": -1},
                "skills": ["athletics", "perception"], "saves": ["str", "con"],
                "weapons": ["longsword", "light_crossbow"], "spells": [],
                "description": "剑盾守住前线，回气恢复生命；2 级获得动作如潮。"},
    "cleric": {"name": "牧师", "emoji": "☀️", "role": "支援 · 治疗与神术", "hp": 10, "hit_die": 8, "ac": 18,
               "mods": {"str": 2, "dex": 0, "con": 2, "int": -1, "wis": 3, "cha": 1},
               "skills": ["insight", "medicine"], "saves": ["wis", "cha"],
               "weapons": ["mace", "light_crossbow"],
               "spells": ["sacred_flame", "cure_wounds", "healing_word", "guiding_bolt", "bless", "hold_person"],
               "description": "以神术治疗伙伴，也可以用圣火打击敌人。"},
    "rogue": {"name": "游荡者", "emoji": "🗡️", "role": "灵巧 · 侦察与偷袭", "hp": 10, "hit_die": 8, "ac": 14,
              "mods": {"str": -1, "dex": 3, "con": 2, "int": 1, "wis": 1, "cha": 0},
              "skills": ["stealth", "sleight", "investigation", "acrobatics"], "saves": ["dex", "int"],
              "weapons": ["shortsword", "shortbow"], "spells": [],
              "description": "每回合一次偷袭；2 级可用附赠动作疾走或撤离。隐匿由 DM 判定。"},
    "wizard": {"name": "法师", "emoji": "🔮", "role": "奥术 · 远程与控制", "hp": 8, "hit_die": 6, "ac": 12,
               "mods": {"str": -1, "dex": 2, "con": 2, "int": 3, "wis": 1, "cha": 0},
               "skills": ["arcana", "history"], "saves": ["int", "wis"],
               "weapons": ["dagger"],
               "spells": ["fire_bolt", "magic_missile", "sleep", "mage_armor", "scorching_ray", "web"],
               "description": "戏法不消耗法术位；复杂控制法术由 DM 配合裁定。"},
}
SPECIES = {
    "human": {"name": "人类", "emoji": "🧑", "text": "多才多艺的边陲旅人。资源与额外专长由 DM 按所用角色板裁定。"},
    "dwarf": {"name": "矮人", "emoji": "⛏️", "text": "坚韧：每级额外 1 点生命。毒素抗性与感官特性由 DM 裁定。"},
    "elf": {"name": "精灵", "emoji": "🍃", "text": "敏锐感官：熟练察觉。血统法术、魅惑抗性与冥想由 DM 裁定。"},
    "halfling": {"name": "半身人", "emoji": "🍀", "text": "幸运：d20 测试掷出 1 时重掷一次。其他族裔特性由 DM 裁定。"},
}
BACKGROUNDS = {
    "soldier": {"name": "士兵", "emoji": "🎖️", "skills": ["athletics", "intimidation"], "text": "曾在边境守卫商道。"},
    "acolyte": {"name": "侍僧", "emoji": "🕯️", "skills": ["insight", "religion"], "text": "为信仰和需要援助的人远行。"},
    "criminal": {"name": "罪犯", "emoji": "🗝️", "skills": ["sleight", "stealth"], "text": "熟悉暗巷，渴望重新书写自己的故事。"},
    "sage": {"name": "贤者", "emoji": "📚", "skills": ["arcana", "history"], "text": "寻找被遗忘的传说与危险的知识。"},
}
WEAPONS = {
    "longsword": {"name": "长剑", "emoji": "⚔️", "ability": "str", "dice": [1, 8], "range": 1, "long": 1},
    "mace": {"name": "硬头锤", "emoji": "🔨", "ability": "str", "dice": [1, 6], "range": 1, "long": 1},
    "shortsword": {"name": "短剑", "emoji": "🗡️", "ability": "dex", "dice": [1, 6], "range": 1, "long": 1},
    "dagger": {"name": "匕首", "emoji": "🗡️", "ability": "dex", "dice": [1, 4], "range": 1, "long": 1},
    "shortbow": {"name": "短弓", "emoji": "🏹", "ability": "dex", "dice": [1, 6], "range": 16, "long": 64},
    "light_crossbow": {"name": "轻弩", "emoji": "🏹", "ability": "dex", "dice": [1, 8], "range": 16, "long": 64},
}
SPELLS = {
    "fire_bolt": {"name": "火焰箭", "emoji": "🔥", "level": 0, "range": 24, "kind": "attack", "dice": [1, 10], "text": "远程法术攻击；命中造成 1d10 火焰伤害。"},
    "sacred_flame": {"name": "圣火术", "emoji": "✨", "level": 0, "range": 12, "kind": "save", "save": "dex", "dice": [1, 8], "text": "目标敏捷豁免；失败受到 1d8 光耀伤害。"},
    "magic_missile": {"name": "魔法飞弹", "emoji": "💫", "level": 1, "range": 24, "kind": "missile", "text": "三枚飞弹各造成 1d4+1 力场伤害。本界面集中攻击一个目标；每升一环增加一枚。"},
    "cure_wounds": {"name": "治疗伤势", "emoji": "💚", "level": 1, "range": 1, "kind": "heal", "dice": [2, 8], "text": "接触友方，恢复 2d8+感知调整值生命，每升一环增加 2d8（2024）。"},
    "healing_word": {"name": "治愈真言", "emoji": "💖", "level": 1, "range": 12, "kind": "heal", "dice": [2, 4], "bonus": True, "text": "附赠动作：恢复 2d4+感知调整值生命，每升一环增加 2d4（2024）。"},
    "guiding_bolt": {"name": "曳光弹", "emoji": "🌠", "level": 1, "range": 24, "kind": "attack", "dice": [4, 6], "text": "命中造成 4d6 光耀伤害，每升一环增加 1d6；下一次对目标的攻击有优势，至施法者下一回合结束。"},
    "scorching_ray": {"name": "灼热射线", "emoji": "☄️", "level": 2, "range": 24, "kind": "rays", "text": "三次独立法术攻击，各造成 2d6 火焰伤害。本界面集中攻击一个目标。"},
    "mage_armor": {"name": "法师护甲", "emoji": "🔷", "level": 1, "range": 0, "kind": "armor", "text": "自身护甲等级改为 13+敏捷调整值，至下次长休（线上时长适配）。"},
    "bless": {"name": "祝福术", "emoji": "🙏", "level": 1, "range": 6, "kind": "manual", "concentration": True, "text": "需要 DM 裁定：至多三名生物的攻击和豁免加 1d4，专注至多 1 分钟。这里只扣除资源并记录专注。"},
    "sleep": {"name": "睡眠术", "emoji": "💤", "level": 1, "range": 12, "kind": "manual", "concentration": True, "text": "需要 DM 裁定：2024 版小范围感知豁免、失能与第二次豁免后的昏迷；并非 2014 版的生命总量骰池。这里只记录资源与专注。"},
    "hold_person": {"name": "人类定身术", "emoji": "🕸️", "level": 2, "range": 12, "kind": "manual", "concentration": True, "text": "需要 DM 裁定：类人生物感知豁免失败则麻痹，每回合结束可再次豁免；专注至多 1 分钟。"},
    "web": {"name": "蛛网术", "emoji": "🕷️", "level": 2, "range": 12, "kind": "manual", "concentration": True, "text": "需要 DM 裁定：区域困难地形、敏捷豁免与束缚、挣脱检定；专注至多 1 小时。"},
}
# Compact enemy profiles; special abilities are deliberately left to the DM.
MONSTERS = {
    "goblin": {"name": "地精", "emoji": "👺", "hp": 7, "ac": 15, "attack": 4, "damage": [1, 6, 2], "speed": 6, "dex": 2, "range": 16},
    "wolf": {"name": "狼", "emoji": "🐺", "hp": 11, "ac": 13, "attack": 4, "damage": [2, 4, 2], "speed": 8, "dex": 2, "range": 1},
    "bandit": {"name": "强盗", "emoji": "🥷", "hp": 11, "ac": 12, "attack": 3, "damage": [1, 6, 1], "speed": 6, "dex": 1, "range": 16},
    "skeleton": {"name": "骷髅", "emoji": "💀", "hp": 13, "ac": 13, "attack": 4, "damage": [1, 6, 2], "speed": 6, "dex": 2, "range": 16},
    "hobgoblin": {"name": "大地精", "emoji": "🪖", "hp": 11, "ac": 18, "attack": 3, "damage": [1, 8, 1], "speed": 6, "dex": 1, "range": 1},
    "bugbear": {"name": "熊地精", "emoji": "👹", "hp": 27, "ac": 16, "attack": 4, "damage": [2, 8, 2], "speed": 6, "dex": 2, "range": 1},
    "ogre": {"name": "食人魔", "emoji": "🧌", "hp": 59, "ac": 11, "attack": 6, "damage": [2, 8, 4], "speed": 8, "dex": -1, "range": 1},
    "cultist": {"name": "邪教徒", "emoji": "🕯️", "hp": 9, "ac": 12, "attack": 3, "damage": [1, 6, 1], "speed": 6, "dex": 1, "range": 1},
    # Lost Mine of Phandelver cast. Compact profiles only; every special ability stays with the DM.
    "redbrand": {"name": "红帮打手", "emoji": "🧣", "hp": 11, "ac": 13, "attack": 3, "damage": [1, 6, 1], "speed": 6, "dex": 1, "range": 16},
    "glasstaff": {"name": "玻璃杖·亚尔诺", "emoji": "🪄", "hp": 22, "ac": 15, "attack": 5, "damage": [1, 10, 3], "speed": 6, "dex": 2, "range": 12},
    "orc": {"name": "兽人", "emoji": "🐗", "hp": 15, "ac": 13, "attack": 5, "damage": [1, 8, 3], "speed": 6, "dex": 1, "range": 1},
    "goblin_boss": {"name": "地精头目", "emoji": "🗡️", "hp": 21, "ac": 17, "attack": 4, "damage": [1, 6, 2], "speed": 6, "dex": 2, "range": 1},
    "bugbear_chief": {"name": "熊地精首领·格罗尔", "emoji": "👑", "hp": 52, "ac": 16, "attack": 6, "damage": [2, 8, 3], "speed": 6, "dex": 2, "range": 1},
    "owlbear": {"name": "枭熊", "emoji": "🦉", "hp": 52, "ac": 13, "attack": 7, "damage": [2, 8, 4], "speed": 7, "dex": 1, "range": 1},
    "giant_spider": {"name": "巨蜘蛛", "emoji": "🕷️", "hp": 26, "ac": 14, "attack": 5, "damage": [1, 8, 3], "speed": 6, "dex": 3, "range": 1},
    "zombie": {"name": "僵尸", "emoji": "🧟", "hp": 22, "ac": 8, "attack": 3, "damage": [1, 6, 1], "speed": 4, "dex": -2, "range": 1},
    "ghoul": {"name": "食尸鬼", "emoji": "🦴", "hp": 22, "ac": 12, "attack": 4, "damage": [1, 6, 2], "speed": 6, "dex": 2, "range": 1},
    "spectator": {"name": "旁观者", "emoji": "👁️", "hp": 39, "ac": 14, "attack": 4, "damage": [2, 6, 2], "speed": 4, "dex": 1, "range": 8},
    "flameskull": {"name": "焰骷髅", "emoji": "🔥", "hp": 40, "ac": 13, "attack": 5, "damage": [1, 10, 3], "speed": 4, "dex": 2, "range": 12},
    "wraith": {"name": "缚灵", "emoji": "👻", "hp": 45, "ac": 13, "attack": 6, "damage": [1, 8, 3], "speed": 6, "dex": 2, "range": 1},
    "drow": {"name": "卓尔", "emoji": "🌑", "hp": 13, "ac": 14, "attack": 4, "damage": [1, 8, 2], "speed": 6, "dex": 3, "range": 16},
    "nezznar": {"name": "黑蜘蛛·奈兹纳", "emoji": "🕸️", "hp": 45, "ac": 15, "attack": 7, "damage": [1, 10, 4], "speed": 6, "dex": 3, "range": 12},
    "green_dragon": {"name": "青年绿龙·毒牙", "emoji": "🐉", "hp": 110, "ac": 16, "attack": 8, "damage": [2, 8, 4], "speed": 8, "dex": 1, "range": 6},
}

# Plot objects the text talks about. "terms" are the words narration may use for
# the same thing; "hint" says where the party can obtain it. An entry without an
# adventure applies to both modules. "derived" marks content the engine creates
# from another item (see _derive_items).
ITEM_CATALOG = [
    {"id": "cargo_manifest", "name": "贡德伦的货单", "terms": ["贡德伦的货单", "货单"], "adventure": "phandelver",
     "hint": "在伏击现场翻找货车：货箱底层的扁木匣里。"},
    {"id": "family_letter", "name": "贡德伦的家书", "terms": ["贡德伦的家书", "家书", "短信"], "adventure": "phandelver",
     "hint": "在伏击现场打开货箱底层的扁木匣，和货单放在一起。"},
    {"id": "letter_back_map", "name": "家书背面的地图", "terms": ["家书背面的地图", "信纸背面", "背面画着", "背面的路线", "粗略路线"],
     "adventure": "phandelver", "derived": True, "art": "letter_back_map",
     "hint": "拿到贡德伦的家书后翻到背面；家书在伏击现场货箱底层的扁木匣里。"},
    {"id": "mine_map", "name": "贡德伦的矿洞地图", "terms": ["矿洞的图", "矿洞地图", "贡德伦的地图", "回声矿洞的图"],
     "adventure": "phandelver", "art": "mine_map",
     "hint": "在克拉格茅城堡，从熊地精首领·格罗尔手里夺回。"},
    {"id": "flat_box", "name": "扁木匣", "terms": ["扁木匣", "木匣"], "adventure": "phandelver",
     "hint": "在伏击现场撬开货箱底层即可找到，里面是货单和家书。"},
    {"id": "cellar_map", "name": "地窖简图", "terms": ["地窖简图"], "adventure": "borderlands", "art": "cellar_map",
     "hint": "在要塞广场向酒馆里的旅人打听消息，望风者会把它交给队伍。"},
    {"id": "potion", "name": "治疗药水", "terms": ["治疗药水", "红色药水", "药水"], "adventure": None,
     "hint": "在补给点花 50 金币购买，或由 DM 作为战利品发放；数量显示在角色卡上。"},
    {"id": "ledger", "name": "账簿", "terms": ["账簿"], "adventure": None,
     "hint": "目前没有登记。让 DM 把它交给队伍，或在 DM 面板的「物品与线索」里登记。"},
    {"id": "book_of_arrows", "name": "箭之书", "terms": ["箭之书"], "adventure": "phandelver",
     "hint": "向范达林镇的加蕾尔修女打听，再到康尼贝里废墟找女妖阿加莎。"},
    {"id": "lair_map", "name": "克拉格茅巢穴地图", "terms": ["炭笔巢穴地图", "巢穴地图", "克拉格茅巢穴地图"],
     "adventure": "phandelver", "art": "lair_map",
     "hint": "在伏击现场击败地精后从怀里搜出，或在克拉格茅巢穴里找到。"},
]
# Item words that may appear in narration without a catalog entry. They are
# linked as well, with a generic hint.
GENERIC_ITEM_NOUNS = [
    "地图", "家书", "书信", "信件", "短信", "货单", "清单", "账簿", "日记", "手札", "卷轴",
    "钥匙", "铜钥匙", "铁钥匙", "宝石", "水晶", "项链", "戒指", "护符", "徽章", "信物", "印章",
    "令牌", "旗帜", "披巾", "包裹", "木匣", "盒子", "匕首", "长剑", "短剑", "战斧", "法杖",
    "魔杖", "盾牌", "火把", "提灯", "绳索", "药剂", "瓶子",
]
# Drawn maps for map items: (word in the item name, art key). The catalog entry
# that matches an item wins; a map with no keyword uses the generic sketch.
ITEM_ART_KEYWORDS = [
    ("炭笔巢穴", "lair_map"), ("巢穴", "lair_map"), ("矿洞", "mine_map"),
    ("地窖", "cellar_map"), ("背面", "letter_back_map"),
]
ITEM_ART_GENERIC_MAP = "generic_map"
GENERIC_ITEM_HINTS = {
    "治疗药水": "在补给点花 50 金币购买，或由 DM 作为战利品发放；数量显示在角色卡上。",
    "药水": "在补给点花 50 金币购买，或由 DM 作为战利品发放；数量显示在角色卡上。",
    "地图": "目前没有这张地图。让 DM 把它登记到物品栏，或按主线推进到对应地点。",
    "钥匙": "目前没有这把钥匙。让 DM 在场景里放置它，或在 DM 面板的「物品与线索」里登记。",
    "铜钥匙": "目前没有这把钥匙。让 DM 在场景里放置它，或在 DM 面板的「物品与线索」里登记。",
    "铁钥匙": "目前没有这把钥匙。让 DM 在场景里放置它，或在 DM 面板的「物品与线索」里登记。",
}
BORDERLANDS_REGIONS = {
    "keep": {"name": "边陲要塞", "emoji": "🏰", "tag": "交涉与补给"},
    "wild": {"name": "荒野", "emoji": "🌲", "tag": "发现与探索"},
    "caves": {"name": "混沌洞窟", "emoji": "⛰️", "tag": "危险与抉择"},
}


def _scene(name, region, emoji, text, dm, exits, enemies=(), reward=0, safe=False, terrain="field"):
    return {"name": name, "region": region, "emoji": emoji, "text": text, "dm": dm, "exits": exits,
            "enemies": list(enemies), "reward": reward, "safe": safe, "terrain": terrain}


BORDERLANDS_SCENES = {
    "keep": _scene("要塞广场", "keep", "🏰", "晨钟越过城墙，炊烟从面包房的烟囱升起。商队、巡逻兵和寻求冒险的人挤满广场，荒野的风卷着尘土吹过城门。**这里可以安心休整**，也能去**酒馆**打听委托、到**集市**补给，或直接踏上**荒野**。",
                   "先请每位玩家介绍角色。可在酒馆获得线索，在集市补给，或直接选择荒野与洞窟。不要强制战斗；接受玩家提出的其他行动。",
                   ["tavern", "market", "trail", "caves"], safe=True, terrain="keep"),
    "tavern": _scene("酒馆里的委托", "keep", "🍺", "炉火噼啪作响，麦酒和炖肉的气味混在一起。旅人压低声音交换消息：**商货在荒野道路上失窃**，**林地里传来奇怪的嚎叫**，**山谷中的火光一夜比一夜多**。也许有人愿意出钱请你们去看看。",
                     "这里是原创引导场景。用游说／洞悉 DC10 了解一条路线，失败也给予线索但附带代价。选择和平交涉即可解决此任务。",
                     ["keep", "trail"], reward=10, safe=True, terrain="keep"),
    "market": _scene("集市与补给站", "keep", "💰", "药剂师把一排排**红色治疗药水**摆上木架，铁匠敲着马蹄铁招呼远行者检查武器。城墙内很安全，**一瓶治疗药水 50 金币**，赶路前值得把行囊补满。",
                     "补给使用队伍金币。每瓶治疗药水 50 金币。其他交易、道具与报酬用叙述裁定；不要隐瞒购买价格。",
                     ["keep"], safe=True, terrain="keep"),
    "trail": _scene("荒野道路", "wild", "🛤️", "车辙在泥泞中拐弯，雨水顺着路边的草叶滴落。一辆**无人看守的货车**停在前方，帆布被风吹得鼓起，草丛深处偶尔传来**金属碰撞的轻响**。",
                    "原创遭遇：地精想抢夺货物。察觉 DC12 可发现埋伏；交涉、付出少量物资或战斗都可以解决。两名冒险者时建议减少敌人数。",
                    ["keep", "woods", "tamarack", "fens", "caves"], ["goblin", "goblin"], 20),
    "woods": _scene("林地", "wild", "🌳", "破碎的树枝指向林间一处空地，落叶在脚下沙沙作响。**两只狼**正围着一头受困的小兽低吼，队伍可以**绕行、安抚，或冒险接近**。",
                    "原创遭遇：驯兽 DC12 配合食物能驱散狼群。求生 DC12 可找到安全通路。不要让所有解决方式都要求杀死动物。",
                    ["trail", "tamarack"], ["wolf", "wolf"], 15, terrain="woods"),
    "tamarack": _scene("落叶松林", "wild", "🍂", "金色针叶铺满地面，踩上去像踩在薄冰上。**烟雾**在倒木之间升起，林子深处有人**急切地呼救**，声音时断时续。",
                       "原创遭遇：强盗守着掠来的行囊。可用威吓／游说 DC13 让他们交还物品，或展开战斗；调查 DC12 找到隐蔽补给。",
                       ["trail", "woods", "fens"], ["bandit", "bandit"], 25, terrain="woods"),
    "fens": _scene("迷雾沼泽", "wild", "🌫️", "灰白的雾贴着水面缓缓流动，脚下每一步都带着吸力。**旧石道**断断续续通向一块倾斜的墓碑，水面忽然泛起涟漪——**雾里有东西正在靠近**。",
                   "原创遭遇：骷髅在遗迹附近游荡。宗教 DC12 可找到封印线索，求生 DC13 可绕过危险。泥地每格消耗双倍移动。",
                   ["trail", "tamarack", "caves"], ["skeleton", "skeleton"], 25, terrain="marsh"),
    "caves": _scene("洞窟谷口", "caves", "⛰️", "峡谷两侧张着**一排幽深的洞口**，风从洞里灌出来，带着烟味和潮湿的土腥。地上有**凌乱的脚印**，远处隐约传来争吵声；**每一条洞道都通向不同的住民**。",
                    "这里是选择点。先描述各洞口的线索，再让队伍决定。下面的洞窟是线上紧凑适配，不对应官方逐房间地图。可先从地精洞窟入门。",
                    ["trail", "keep", "cave_goblin", "cave_hobgoblin", "cave_ogre", "cave_bugbear", "cave_shrine"], terrain="cave"),
    "cave_goblin": _scene("地精洞窟", "caves", "👺", "简陋的木障拦在洞口，火把的烟熏得人睁不开眼。里面传来**紧张的争吵**，几双发亮的眼睛从木缝后警惕地盯着你们。",
                          "原创紧凑遭遇：可谈判换回失窃货物。地精担心邻近的大地精，提供帮助可以换取情报。战斗由三名地精组成。",
                          ["caves"], ["goblin", "goblin", "goblin"], 35, terrain="cave"),
    "cave_hobgoblin": _scene("大地精岗哨", "caves", "🪖", "火盆把岩壁照得通红，**武器架排得整整齐齐**。岗哨后的住民沉默地注视着你们，手始终没有离开刀柄——他们**比外面的劫匪更有纪律**。",
                             "原创紧凑遭遇：两名大地精守卫通道，可用其他洞窟的情报交涉。AC 较高，提醒玩家考虑法术与地形。",
                             ["caves"], ["hobgoblin", "hobgoblin"], 40, terrain="cave"),
    "cave_ogre": _scene("食人魔岩厅", "caves", "🧌", "沉重的脚步震得碎石从洞顶落下。巨大的身影把**一只空木桶**举到眼前翻来覆去地看，喉咙里发出不满的咕哝——它似乎**正在为晚餐发愁**。",
                         "原创紧凑遭遇：食物、交易与绕行都比正面攻击更安全。食人魔对低等级队伍非常危险；不强迫交战。",
                         ["caves"], ["ogre"], 50, terrain="cave"),
    "cave_bugbear": _scene("熊地精藏身处", "caves", "👹", "厚重的兽皮遮住了入口，掀开一角，**一盏油灯**照亮满地被翻开的包裹。岩壁后传来**低沉而缓慢的呼吸**，空气里弥漫着血腥味。",
                           "原创紧凑遭遇：熊地精与一名地精守着赃物。可以交换情报或解救俘虏。特殊伏击效果需 DM 根据队伍检定另行裁定。",
                           ["caves"], ["bugbear", "goblin"], 45, terrain="cave"),
    "cave_shrine": _scene("幽暗祭坛", "caves", "🕯️", "一圈**烛火**围着裂开的石坛摇曳，把你们的影子拉得很长。**低语**在洞中回荡，地上的记号仍散发着不祥的微光。",
                          "原创紧凑遭遇：两名邪教徒与一具骷髅守护仪式。宗教／奥秘 DC14 可破坏仪式或说服追随者离开。解决后可回要塞结束冒险。",
                          ["caves"], ["cultist", "cultist", "skeleton"], 60, terrain="cave"),
}
CONDITIONS = {"poisoned": "中毒", "restrained": "束缚", "prone": "倒地", "stunned": "震慑"}

# --- Lost Mine of Phandelver: a compact four-part adaptation -----------------
# Scene summaries and DM prompts are written for this project. The graph keeps
# the published story's spine: the ambush, the goblin hideout, Phandalin and
# the Redbrands, the wilderness leads, Cragmaw Castle, and Wave Echo Cave.
PHANDELVER_REGIONS = {
    "road": {"name": "崔博尔小径", "emoji": "🛤️", "tag": "伏击与追踪"},
    "town": {"name": "范达林镇", "emoji": "🏘️", "tag": "委托与补给"},
    "wilds": {"name": "荒野线索", "emoji": "🌲", "tag": "蜘蛛之网"},
    "mine": {"name": "回声矿洞", "emoji": "⛏️", "tag": "终局"},
}

PHANDELVER_SCENES = {
    "ambush": _scene("伏击现场", "road", "🏹",
                     "两匹拉车的马倒在路边，**箭杆在晨光里微微发亮**。货车还完好，帆布上落满露水，草丛深处却传来**细碎的脚步声**。",
                     "第一幕起点。矮人贡德伦·石寻者雇队伍把补给送到范达林镇，自己先行一步。两名地精伏击；察觉 DC12 可先发制人。"
                     "可战斗、可交涉（地精贪财），也可只追踪。解决后线索指向克拉格茅巢穴，希尔达被押往那里。",
                     ["hideout", "phandalin"], ["goblin", "goblin"], 10, terrain="field"),
    "hideout": _scene("克拉格茅巢穴", "road", "🕳️",
                      "溪流后的岩缝里透出**火光**，木栅后传来地精的喧哗和**铁链的响动**。潮湿的岩壁上爬满苔藓，空气里有一股兽栏的骚味。",
                      "紧凑巢穴：洞口哨兵、犬舍里的狼、头目克拉格（熊地精）。潜行、谈判或强攻皆可；地精畏惧“黑蜘蛛”，提到他可令其动摇。"
                      "救出希尔达·冬厅可获得克拉格茅城堡的线索，并可在此升 2 级。",
                      ["ambush", "phandalin"], ["goblin_boss", "goblin", "bugbear"], 25, terrain="cave"),
    "phandalin": _scene("范达林镇广场", "town", "🏘️",
                        "粗糙的木屋围着一口石井，矿工与商贩在泥泞的街上往来，讨价还价声此起彼伏。几个**系着红披巾的人**靠在墙边，一言不发地打量你们。",
                        "安全据点与线索中心。介绍希尔达、石丘旅店、巴森补给店与镇上势力：红帮的骚扰、镇长哈宾·韦斯特的软弱、"
                        "加蕾尔修女想找女妖阿加莎打听“箭之书”、矿工交易所的哈莉娅。红帮会挑衅，但镇内不要直接开战，"
                        "让玩家决定何时清剿崔森德庄园。",
                        ["market", "manor", "conyberry", "owl_well", "wyvern_tor", "thundertree", "cragmaw_castle", "hideout", "ambush"],
                        safe=True, terrain="town"),
    "market": _scene("巴森补给店", "town", "💰",
                     "货架上摆满干粮、绳索和**成排的红色药水**，油灯把柜台照得发亮。店主**巴森**正低头清点账本，货物送到他手上就能领到报酬。",
                     "补给点：每瓶治疗药水 50 金币。把货车货物交付给巴森即可领取报酬（和平解决即结算）。其他交易与报酬由 DM 叙述裁定，不要隐瞒价格。",
                     ["phandalin"], reward=10, safe=True, terrain="town"),
    "manor": _scene("崔森德庄园", "town", "🏚️",
                    "废弃庄园的窗棂歪斜，尘土覆盖着空荡的大厅，壁炉里只剩冷灰。**地板下隐约传来笑声**，有什么东西在下面走动。",
                    "红帮据点上层：两名打手看守。可潜行、谈判或交战。酒窖暗门通往地下据点。",
                    ["phandalin", "lair"], ["redbrand", "redbrand"], 20, terrain="ruins"),
    "lair": _scene("红帮地窖", "town", "🕯️",
                   "石阶尽头是一间潮湿的地窖，墙上挂着**红披巾**，火把的光在石壁上跳动。**牢笼**旁堆着抢来的包裹，角落里有人蜷缩着。",
                   "红帮地下据点：打手、囚犯与法师“玻璃杖”亚尔诺。玻璃杖欺软怕硬，见势不妙会逃；若被抓住，可供出黑蜘蛛与克拉格茅城堡。"
                   "救出囚犯可获得奖励，并可在此升 2 级。",
                   ["manor"], ["glasstaff", "redbrand", "redbrand"], 40, terrain="cave"),
    "conyberry": _scene("康尼贝里废墟", "wilds", "🪦",
                        "三猪小径穿过倾颓的村落废墟，野草从倒塌的墙根长出来。枝条编成的**穹顶巢穴**里传来幽冷的低语，风一吹就停了。",
                        "女妖阿加莎的巢穴。非战斗优先：宗教／游说 DC14 可与她交谈，她厌恶喧哗与谎言。"
                        "回答她的疑问可换到黑蜘蛛与矿洞的情报；战斗是下策。",
                        ["phandalin", "owl_well"], reward=20, terrain="ruins"),
    "owl_well": _scene("老猫头鹰井", "wilds", "🧙",
                       "半塌的石塔围着一口**干涸的古井**，井口飘着腐朽的气息。地上有**新鲜的脚印**一直通向井沿，井底似乎还有微光。",
                       "一名红袍法师在井底研究亡灵，替黑蜘蛛寻找矿洞位置。可交涉、可破坏仪式、也可战斗。亡灵的弱点（光耀、钝击）由 DM 提示。",
                       ["phandalin", "conyberry", "wyvern_tor"], ["skeleton", "skeleton", "zombie"], 30, terrain="ruins"),
    "wyvern_tor": _scene("双足飞龙崖", "wilds", "🦅",
                         "山脊下的峡谷洞口飘着**兽皮旗**，风一吹就猎猎作响。巨石后有**放哨的兽人**，洞内营地的篝火尚未熄灭。",
                         "兽人小队受雇于黑蜘蛛看守山道。兽人只认力量与利益：可谈判、可驱赶、可战斗。洞口的哨兵能指认矿洞所在的山谷。",
                         ["phandalin", "owl_well", "thundertree"], ["orc", "orc"], 30, terrain="field"),
    "thundertree": _scene("雷击镇废墟", "wilds", "🌩️",
                          "烧焦的屋梁横在荒草间，**蛛网**在残破的窗框上闪着银光。远处高塔的阴影里盘踞着什么，偶尔传来一声低沉的震动。",
                          "废墟里有巨蜘蛛与灰烬僵尸。高塔上盘踞青年绿龙“毒牙”：正面对抗对低级队伍极其危险，务必让玩家知道可以绕行或交易。"
                          "飞龙也在找矿洞，可作为情报来源。",
                          ["phandalin", "wyvern_tor", "dragon_tower"], ["giant_spider", "zombie", "zombie"], 35, terrain="ruins"),
    "dragon_tower": _scene("龙之塔", "wilds", "🐉",
                           "塔顶堆满**骸骨与闪亮的杂物**，一条**绿龙**半阖着眼，毒雾在齿间翻涌。空气里带着刺鼻的酸味，连风都绕着塔顶走。",
                           "可选高难遭遇。毒牙傲慢且贪婪：可用财宝、情报或承诺换取通行；生命降到一半以下会弃巢飞走。"
                           "不要强迫决战；龙的线索指向矿洞。",
                           ["thundertree"], ["green_dragon"], 60, terrain="ruins"),
    "cragmaw_castle": _scene("克拉格茅城堡", "wilds", "🏰",
                             "残破的石墙后竖着**地精旗**，塔楼里隐约有争吵声。正厅透出**摇曳的火光**，城门边的吊桥只剩半截。",
                             "克拉格茅部族要塞：格罗尔王（熊地精首领）、大地精卫兵与地精。目标是夺回贡德伦的地图——它指向回声矿洞。"
                             "可潜入、可挑拨、可强攻。塔楼里可能关着一头枭熊（DM 可选加戏）。夺回地图后可升 3 级。",
                             ["phandalin", "cave_entrance"], ["bugbear_chief", "hobgoblin", "hobgoblin", "goblin"], 50, terrain="keep"),
    "cave_entrance": _scene("回声矿洞入口", "mine", "⛏️",
                            "石笋林立的洞口深处透出**微光**，寻岩者的营地还留着**余烬**。东北角的岩顶塌出一个露天陷坑，冷风从矿道深处灌出来。",
                            "矿洞入口：僵尸在矿道游荡。矿洞内有多个分支：真菌洞窟、冶炼洞窟、杜马松神殿与最深处的法术工厂。"
                            "提醒玩家保存体力并留好退路。",
                            ["cragmaw_castle", "fungal_cavern", "smelter"], ["zombie", "zombie"], 20, terrain="cave"),
    "fungal_cavern": _scene("真菌洞窟", "mine", "🍄",
                            "**发光的真菌**铺满洞顶，孢子在细小的光束中缓缓浮动。一座**石门**后传来低沉的嗡鸣，门缝里渗出微弱的蓝光。",
                            "可选支线：石门后有一只旁观者（眼魔近亲），守着矮人留下的财宝。可交涉、可绕过、可战斗。孢子与麻痹射线由 DM 裁定。",
                            ["cave_entrance", "temple"], ["spectator"], 35, terrain="cave"),
    "smelter": _scene("冶炼洞窟", "mine", "🔥",
                      "废弃的熔炉仍有余温，坩埚旁散落着矿工的工具。**一团火焰悬在半空咯咯作响**，把周围照得忽明忽暗。",
                      "焰骷髅与食尸鬼占据旧冶炼区。焰骷髅会飞、会用火焰射线；水池与熔炉可作掩体。击败后可找到通往神殿与法术工厂的路标。",
                      ["cave_entrance", "temple", "forge"], ["ghoul", "ghoul", "flameskull"], 45, terrain="cave"),
    "temple": _scene("杜马松神殿", "mine", "🗿",
                     "石柱环绕的祭坛上刻着**矮人神祇的徽记**，冷雾贴着地面流动。雾中有一个**透明的身影**缓缓转过身来。",
                     "缚灵与骷髅守卫神殿。缚灵难以被普通武器所伤（DM 裁定：法术与魔法武器有效）；它记得矿工之誓，可用宗教／历史 DC15 令其安息。",
                     ["fungal_cavern", "smelter", "forge"], ["wraith", "skeleton", "skeleton"], 45, terrain="cave"),
    # The last edge (forge -> phandalin) is a deliberate one-way shortcut home.
    "forge": _scene("法术工厂", "mine", "✨",
                    "巨大的石厅中央是一座**沉寂的魔法熔炉**，符文在炉壁上明灭。**卓尔法师**站在炉前，脚边躺着被囚的矮人。",
                    "终局。黑蜘蛛奈兹纳（卓尔法师）与两名卓尔、一名熊地精护卫。他的法术由 DM 裁定；可利用熔炉的残余魔力反制。"
                    "击败或逼退他、救出南德罗·石寻者，再回范达林镇结算冒险。",
                    ["smelter", "temple", "phandalin"], ["nezznar", "drow", "drow", "bugbear"], 80, terrain="cave"),
}

# --- Original floor plans ----------------------------------------------------
# One hand-drawn plan per scene of the adaptation, rebuilt from the rooms and
# passages of the published adventure with our own geometry. "#" is wall or
# rock, "." is floor, "~" is difficult terrain, "+" is a door, "H" is a party
# entry square, "M" is a monster start and "o" is an obstacle that blocks
# movement but not line of sight. Rooms and props only add labels and markers.
# Grid sizes vary by scene; the PNG art matches each plan's own aspect ratio.
def _plan(rows, rooms=(), props=()):
    return {"rows": list(rows),
            "rooms": [{"id": r[0], "name": r[1], "x": r[2], "y": r[3], "w": r[4], "h": r[5]} for r in rooms],
            "props": [{"x": p[0], "y": p[1], "emoji": p[2], "label": p[3]} for p in props]}


PHANDELVER_PLANS = {
    "ambush": _plan([
        "#........#",
        "#~~~..~~~#",
        "#~~~..~~~#",
        "#M~~..~~~#",
        "#~~~..~M~#",
        "#~~~..~~~#",
        "#~~~..HH.#",
        "#....HH..#",
    ],       [("A", "崔博尔小径", 4, 0, 2, 8), ("B", "西侧灌木丛", 1, 1, 3, 6), ("C", "东侧灌木丛", 6, 1, 3, 6),
        ("D", "地精踪迹", 1, 0, 3, 1)],
       [(4, 2, "🐴", "死马"), (5, 3, "🐴", "死马"), (5, 1, "🛒", "货车"),
        (1, 0, "👣", "通往西北的地精踪迹"), (2, 5, "🪨", "巨石"), (7, 2, "🪨", "巨石")]),
    "hideout": _plan([
        "#####oo..+..#",
        "#####..oo#M.#",
        "######+####..",
        "##+......#...",
        "#...#~.#####.",
        "#...#~.#...#.",
        "#..M#~.+...#.",
        "####.~.#.M.+.",
        "#~~M.~H#...#.",
        "####HHH######",
    ],       [("1", "洞口", 4, 7, 3, 2), ("2", "地精暗哨", 1, 8, 3, 1), ("3", "犬舍", 8, 5, 3, 4),
        ("4", "陡峭的通道", 5, 4, 2, 4), ("5", "天桥", 3, 3, 6, 1), ("6", "地精休息室", 1, 4, 3, 3),
        ("7", "双子池", 5, 0, 4, 2), ("8", "克拉格的洞穴", 10, 0, 2, 4), ("S", "天然竖井", 12, 2, 1, 7)],
       [(5, 0, "💧", "北池"), (8, 1, "💧", "南池"), (6, 1, "🧱", "石坝"),
        (8, 0, "🌊", "瀑布"), (5, 5, "💧", "溪流"), (6, 3, "🌉", "绳桥"),
        (1, 4, "🔥", "炊火"), (1, 6, "⛓️", "被囚的希尔达"), (10, 3, "🔥", "火坑"),
        (11, 1, "📦", "赃物箱"), (9, 6, "🐺", "拴着的狼"), (12, 5, "🕳️", "天然竖井"),
        (2, 5, "🪨", "十尺岩架")]),
    "phandalin": _plan([
        "~~~~.##.####",
        "~~~~.##.####",
        "~~~~.+...+..",
        "HHHH........",
        ".###+..+###.",
        ".###....###.",
        "....+..+....",
        ".##+##.####.",
        ".##.##.####.",
        "........~~~~",
    ],       [("A", "镇广场", 4, 3, 4, 4), ("B", "石丘旅店", 7, 3, 4, 3), ("C", "镇长大厅", 8, 2, 4, 1),
        ("D", "巴森补给", 1, 3, 3, 3), ("E", "矿工交易所", 1, 6, 3, 3), ("F", "埃德玛果园", 0, 0, 4, 3),
        ("G", "狮盾小贩", 4, 6, 2, 3), ("H", "沉睡的巨人", 7, 6, 4, 3), ("I", "阿德里夫农场", 8, 9, 4, 1),
        ("J", "幸运神殿", 5, 2, 2, 1)],
       [(9, 2, "🏛️", "镇长大厅"), (8, 6, "🍺", "石丘旅馆"), (2, 6, "💰", "巴森补给"),
        (3, 8, "⚒️", "矿工兑换所"), (6, 7, "📦", "狮盾小贩"), (9, 6, "🍻", "沉睡的巨人"),
        (6, 2, "🍀", "幸运神殿"), (9, 9, "🌾", "阿德里夫农场"), (1, 1, "🌳", "埃德玛果园"),
        (5, 4, "⛲", "镇中石井"), (11, 5, "🏚️", "通往崔森德庄园")]),
    "market": _plan([
        "..########",
        "..#......#",
        "H.+......#",
        "H.#......#",
        "..###+####",
        "H.#......#",
        "H.#......#",
        "..########",
    ],       [("A", "店面", 3, 1, 6, 3), ("B", "库房", 3, 5, 6, 2), ("C", "门前货场", 0, 0, 2, 8)],
       [(4, 1, "🧪", "药水货架"), (7, 2, "🧮", "柜台"), (4, 5, "📦", "货箱"),
        (8, 6, "📜", "账本"), (0, 4, "🛒", "货车")]),
    "manor": _plan([
        "~########~",
        "..#....#..",
        "H.+....#..",
        "H.#..M.+.M",
        "..##+####.",
        "H.#....#..",
        "H.#.M..#..",
        "~########~",
    ],       [("A", "庄园外林地", 0, 1, 2, 6), ("B", "残破大厅", 3, 1, 4, 3), ("C", "厨房废墟", 3, 5, 4, 2),
        ("D", "东侧守卫厅", 8, 1, 2, 6)],
       [(6, 6, "🕳️", "通往地窖的暗门"), (4, 1, "🕯️", "残破壁炉"), (9, 6, "🛢️", "空酒桶")]),
    "lair": _plan([
        "##############",
        "#oH#o.#..#.M.#",
        "#HHH..+.M+...#",
        "####+######+##",
        "#..#..#..#...#",
        "#..+..+..+...#",
        "###########+##",
        "#..#..#..#...#",
        "#..+.M+..+.o.#",
        "#..#..#..#o..#",
        "#..#..#..#...#",
    ],       [("1", "地窖", 1, 1, 2, 2), ("3", "陷阱走廊", 4, 1, 2, 2), ("2", "营房", 7, 1, 2, 2),
        ("12", "玻璃手杖的居所", 10, 1, 3, 2), ("5", "奴隶围栏", 1, 4, 2, 2), ("4", "崔森德墓室", 4, 4, 2, 2),
        ("6", "军械库", 7, 4, 2, 2), ("7", "储藏室和工作间", 10, 4, 3, 2), ("11", "法师的工作坊", 1, 7, 2, 4),
        ("10", "公共休息室", 4, 7, 2, 4), ("9", "警卫营房", 7, 7, 2, 4), ("8", "裂隙", 10, 7, 3, 4)],
       [(1, 1, "💧", "蓄水池"), (2, 1, "🪜", "通往庄园的石阶"), (4, 1, "🕳️", "陷坑陷阱"),
        (3, 2, "🚪", "铜包双扇门"), (4, 4, "⚰️", "石棺"), (5, 5, "⚰️", "石棺"),
        (1, 5, "⛓️", "奴隶围栏"), (7, 4, "🗡️", "武器架"), (10, 4, "📦", "货桶"),
        (12, 5, "🛠️", "工作台"), (11, 7, "🌉", "北桥"), (11, 10, "🌉", "南桥"),
        (10, 9, "👁️", "诺斯怪"), (7, 9, "🛏️", "草铺"), (4, 9, "🎲", "赌桌"),
        (1, 8, "⚗️", "炼金台"), (12, 1, "📜", "黑蜘蛛的信"), (12, 2, "🛏️", "玻璃杖的床")]),
    "conyberry": _plan([
        "~~....####",
        "~..##.#..#",
        "...##.+..#",
        "......####",
        "HHHH......",
        "..........",
        ".##..##...",
        ".#....#...",
    ],       [("A", "三猪小径", 0, 4, 10, 2), ("B", "村落废墟", 0, 6, 6, 2), ("C", "阿加莎的巢穴", 7, 1, 2, 2),
        ("D", "西北旧道", 0, 0, 2, 2)],
       [(7, 1, "🕯️", "精灵古桌"), (8, 2, "📦", "旧箱子"), (2, 1, "🧱", "残墙"),
        (4, 6, "🧱", "残墙"), (0, 1, "👣", "通往森林的旧道"), (8, 1, "🛋️", "斜躺沙发")]),
    "owl_well": _plan([
        "..########",
        "..#...####",
        "..+M..+..#",
        "H.#.o.#.M#",
        "H.#..M#..#",
        "..#...####",
        "..##+###..",
        "HH........",
    ],       [("A", "庭院", 3, 1, 3, 5), ("B", "古井", 4, 3, 1, 1), ("C", "瞭望塔残基", 7, 2, 2, 3),
        ("D", "塔外坡地", 0, 1, 2, 7)],
       [(4, 3, "🕳️", "古井"), (4, 5, "⛺", "红袍法师的营地"), (7, 4, "💀", "潜伏的亡灵"),
        (1, 6, "👣", "旧道")]),
    "wyvern_tor": _plan([
        "##########",
        "#....#...#",
        "#.Mo.#.M.#",
        "H....+...#",
        "H....#...#",
        "..~~.#####",
        "H..~~.....",
        "H.........",
    ],       [("A", "山脊小径", 0, 5, 5, 3), ("B", "洞口哨位", 1, 1, 4, 2), ("C", "兽人洞穴", 7, 1, 2, 4)],
       [(3, 2, "🪨", "巨石"), (8, 1, "📦", "宝箱"), (8, 3, "🔥", "篝火"),
        (7, 4, "🚩", "兽皮旗")]),
    "thundertree": _plan([
        "####.~##~.####",
        "#~~#.~##~.#..#",
        "#~~+.~..~.+..#",
        "####......####",
        "#~~~.~~#......",
        "#..~.~M+...o..",
        ".HHHH.........",
        ".#+###+.+##+#.",
        "..M.#....M#...",
        ".####~~.#####.",
        "+..##~~+..#..+",
    ],       [("1", "最西边的小屋", 1, 1, 2, 2), ("2", "枯萎的小屋", 1, 4, 3, 2), ("3", "棕马酒馆", 1, 8, 3, 1),
        ("4", "德鲁伊哨点", 1, 10, 2, 1), ("5", "枯萎的农舍", 5, 8, 2, 1), ("6", "商店废墟", 5, 4, 2, 2),
        ("7", "龙之塔", 5, 1, 4, 2), ("8", "旧铁匠铺", 8, 8, 2, 1), ("9", "草药店", 11, 8, 2, 1),
        ("10", "城镇广场", 8, 4, 6, 2), ("11", "旧卫戍营", 11, 1, 2, 2), ("12", "织布工小屋", 8, 10, 2, 1),
        ("13", "龙之邪教徒", 11, 10, 2, 1)],
       [(11, 5, "🗿", "战士雕像"), (5, 5, "🕸️", "蛛网"), (9, 2, "🕷️", "巨蜘蛛尸体"),
        (5, 9, "🌾", "荒废的田地"), (1, 10, "🧙", "雷多斯的哨点"), (12, 10, "🐉", "龙之邪教徒"),
        (6, 2, "🗼", "龙之塔")]),
    "dragon_tower": _plan([
        "...#######",
        "...#~..#.#",
        "H..#.M.#.#",
        "H..+...+.#",
        "...#..~#.#",
        "...#######",
        "H.........",
        "H.........",
    ],       [("A", "塔内大厅", 4, 1, 3, 4), ("B", "小屋", 8, 1, 1, 4), ("C", "山顶小径", 0, 1, 3, 7)],
       [(5, 4, "💰", "被砸开的宝箱"), (8, 2, "🪑", "积灰的家具"), (2, 5, "🕷️", "巨蜘蛛尸体"),
        (6, 1, "🦴", "骸骨")]),
    "cragmaw_castle": _plan([
        "##+###########",
        "#..#..#..#..M#",
        "#..+..#..#...#",
        "##+####++##+##",
        "#..#M.#...+..#",
        "#..+..#...#.M#",
        "#####+##+#####",
        "#~~#.....#...#",
        "#..+M....+...#",
        "####.#..#.##+#",
        "####..HH.HH..#",
    ],       [("1", "城堡入口", 5, 10, 4, 1), ("2", "陷阱大厅", 4, 7, 5, 2), ("3", "弓箭手岗哨", 4, 9, 1, 1),
        ("3b", "弓箭手岗哨", 9, 9, 1, 1), ("4", "营房废墟", 1, 7, 2, 2), ("5", "储藏室", 1, 4, 2, 2),
        ("6", "大地精营房", 4, 4, 2, 2), ("7", "宴会厅", 10, 7, 3, 2), ("8", "黑暗大厅", 7, 4, 3, 2),
        ("9", "地精圣坛", 7, 1, 2, 2), ("10", "后门", 12, 9, 1, 2), ("11", "塔楼废墟", 1, 1, 2, 2),
        ("12", "警卫营房", 11, 4, 2, 2), ("13", "枭熊塔楼", 4, 1, 2, 2), ("14", "王之居所", 10, 1, 3, 2)],
       [(8, 7, "🪤", "绊线陷阱"), (12, 2, "👑", "王座"), (1, 7, "🪨", "瓦砾"),
        (2, 0, "🎪", "帆布暗门"), (11, 8, "🍖", "宴会桌"), (8, 4, "⛪", "天使雕像"),
        (7, 1, "🗡️", "祭坛"), (2, 4, "🛢️", "腌肉桶"), (11, 5, "🔥", "火盆"),
        (4, 2, "🦉", "枭熊"), (6, 9, "🚪", "倒塌的大门"), (12, 9, "🚪", "铁门"),
        (2, 2, "📦", "旧木桶")]),
    "cave_entrance": _plan([
        "#.#.#.#.#..#",
        "#.#.#.#.#..#",
        "#.......~#.#",
        "###.....~~.#",
        "#...o...##.#",
        "#.....o.#..#",
        "#.M...M.#..#",
        "####...##..#",
        "####HH.#...#",
        "####HH##...#",
    ],       [("1", "洞穴入口", 3, 3, 5, 5), ("2", "矿道", 1, 0, 7, 3), ("3", "旧入口", 9, 0, 2, 10),
        ("P", "露天陷坑", 8, 3, 2, 1)],
       [(1, 4, "🛏️", "寻岩者营地"), (2, 4, "💀", "塔登的遗体"), (8, 3, "🪢", "垂入陷坑的麻绳"),
        (4, 4, "🪨", "石笋"), (6, 5, "🪨", "石笋"), (10, 1, "🏮", "黄铜灯笼"),
        (9, 8, "🦴", "古战场遗骸"), (1, 1, "⛏️", "半掘岩面"), (3, 6, "📦", "补给品")]),
    "fungal_cavern": _plan([
        "####HHHH##",
        "#..o.....#",
        "#.~~.o.~.#",
        "#.~.....~#",
        "#..o.~~..#",
        "#.~~...o.#",
        "####.###+#",
        "####.##M.#",
    ],       [("8", "真菌洞窟", 1, 1, 8, 5), ("V", "矮人金库", 7, 7, 2, 1), ("N", "北侧通道", 4, 0, 4, 1)],
       [(2, 2, "🍄", "发光马勃菌"), (7, 4, "🍄", "磷光真菌"), (3, 1, "🪨", "石笋"),
        (8, 6, "🚪", "石门"), (8, 7, "💎", "矮人财宝"), (5, 3, "☠️", "毒气")]),
    "smelter": _plan([
        "#####...####",
        "#..##......#",
        "#..##...o..#",
        "#.M......M.#",
        "#~~~~~~~~~..",
        "#.....M....#",
        "#...o..o...#",
        "#..........#",
        "####HH##...#",
        "####HH######",
    ],       [("12", "冶炼洞窟", 1, 1, 10, 7), ("N", "北侧干渠", 5, 0, 3, 1), ("S", "南侧通道", 4, 7, 3, 3)],
       [(5, 1, "🔥", "高炉"), (6, 4, "⚙️", "水车与风箱"), (2, 2, "🪨", "煤堆"),
        (2, 3, "🛒", "矿石车"), (9, 5, "💀", "矮人遗骸"), (10, 2, "💀", "兽人遗骸"),
        (5, 6, "🦴", "散落的遗骸")]),
    "temple": _plan([
        "############",
        "#...oo...###",
        "#....M...###",
        "#o......o#..",
        "#........+..",
        "#o......o#..",
        "#.M....M.#..",
        "#o......o###",
        "#........###",
        "###HHHH#####",
    ],       [("19", "杜马松神殿", 1, 1, 8, 8), ("20", "祭司的居所", 10, 3, 2, 4)],
       [(4, 1, "🗿", "杜马松雕像"), (5, 4, "🔥", "火坑"), (6, 3, "🛏️", "营铺"),
        (2, 4, "🪑", "木桌"), (1, 3, "🏛️", "大理石柱"), (10, 5, "🔒", "上锁的囚室")]),
    "forge": _plan([
        "#..........#",
        "#.####+###.#",
        "#.#..#...#.#",
        "#.#M.+.M.#.#",
        "#.+...o..#.#",
        "#.#M..M..#.#",
        "#.########.#",
        "#...#......#",
        "#...+......#",
        "#####HHHH###",
    ],       [("15", "法术工厂", 3, 2, 6, 4), ("15b", "北边房间", 3, 2, 2, 2), ("13", "明亮的洞窟", 5, 7, 6, 2),
        ("14", "法师的居所", 1, 7, 3, 2)],
       [(6, 4, "🔥", "绿焰火盆"), (8, 2, "🛠️", "烧焦的工作台"), (4, 5, "🛠️", "烧焦的工作台"),
        (8, 5, "💎", "光明使者与龙之守护"), (3, 2, "🧴", "抛光上漆台"), (2, 7, "📖", "墨梅斯克的居所")]),
}
# Rendered map art: original PNGs generated for this project from the plans above.
PHANDELVER_MAP_ART = "/static/assets/dnd_starter_set/maps"
for _scene_id, _scene_plan in PHANDELVER_PLANS.items():
    _scene_plan["art"] = f"{PHANDELVER_MAP_ART}/dnd_{_scene_id}.png?v=6"
    PHANDELVER_SCENES[_scene_id]["plan"] = _scene_plan

ADVENTURES = {
    "borderlands": {
        "name": "边陲英雄", "emoji": "🐉", "en": "Heroes of the Borderlands",
        "start": "keep", "shop": "market", "haven": "keep",
        "regions": BORDERLANDS_REGIONS, "scenes": BORDERLANDS_SCENES,
        "opening": "冒险开始：边陲要塞。请向 DM 描述你想做的事。",
        "goal": "在边陲要塞、荒野与洞窟之间解决至少一个任务，再回据点结算冒险。",
        "brief": "《边陲英雄》线上适配：要塞是安全据点，酒馆与集市提供线索和补给，荒野与洞窟有多个可自由选择的紧凑遭遇。",
    },
    "phandelver": {
        "name": "范戴尔的失落矿坑", "emoji": "⛏️", "en": "Lost Mine of Phandelver",
        "start": "ambush", "shop": "market", "haven": "phandalin",
        "regions": PHANDELVER_REGIONS, "scenes": PHANDELVER_SCENES,
        "opening": "冒险开始：崔博尔小径。运货马车还停在路中央——先看看四周，再决定去向。",
        "goal": "把补给送到范达林镇，查出贡德伦·石寻者与失落矿洞的下落。",
        "brief": ("《范戴尔的失落矿坑》四幕紧凑改编：①小径伏击与克拉格茅巢穴（救出希尔达）；"
                  "②范达林镇：补给、收集红帮与黑蜘蛛的情报，清剿崔森德庄园下的红帮地窖（玻璃杖）；"
                  "③蜘蛛之网：康尼贝里女妖、老猫头鹰井的红袍法师、双足飞龙崖的兽人、雷击镇废墟与龙之塔（可选高难）、"
                  "克拉格茅城堡的格罗尔王——夺回贡德伦的地图；"
                  "④回声矿洞：亡灵、旁观者、焰骷髅、缚灵，终局在法术工厂对抗黑蜘蛛奈兹纳，救出南德罗后回范达林镇结算。"
                  "里程碑：解决巢穴或红帮地窖后升 2 级，夺回地图后升 3 级（本引擎上限 3 级）。"),
    },
}
DEFAULT_ADVENTURE = "borderlands"

# Legacy names kept for tests and tools that import the default adventure.
REGIONS = BORDERLANDS_REGIONS
SCENES = BORDERLANDS_SCENES
