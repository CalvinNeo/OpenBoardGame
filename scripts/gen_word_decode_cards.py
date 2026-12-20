#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成《猜字解底》(word_decode) 题库。

目标：题库里出现的每一个「底字+隐藏字」「隐藏字+提示字」都是普通玩家
一眼认得的常用二字词，不混入行业简称、财经黑话、专名或生僻书面词。

词表来源（体积较大，都不提交到仓库，下载到 tmp/ 后用参数指定）：
- 现代汉语常用词表（第2版 / 第1版草案）、义务教育常用词表（草案）
  https://github.com/zispace/hanzi-words-cycb
  教育部语用所的常用词表，带频序和专名分类：这是「是不是常用词」的硬门槛；
- 人名库、地名库 https://github.com/zispace/hanzi-words
  只用「县以上行政区划」和「外国地名」做自动剔除，其余只用于审计；
- jieba 词典 dict.txt https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt
  词条、词频与词性；
- webdict_with_freq.txt https://raw.githubusercontent.com/ling0322/webdict/master/webdict_with_freq
  网页语料词频；
- SUBTLEX-CH-WF（影视字幕词频）https://doi.org/10.1371/journal.pone.0010729.s002
  最接近日常口语，用来确认「确实有人在说」；
- CC-CEDICT https://www.mdbg.net/chindict/chindict.php?page=cc-cedict
- 新华词典 data/ci.json https://github.com/pwxcoo/chinese-xinhua
  两份词典只作辅助证据。

一个二字词要进题库，必须同时满足：
- jieba 与 webdict 都收录，jieba 词性在白名单内；
- 不在人工黑名单里（WORD_BLACKLIST / REVIEW_BLACKLIST，REVIEW_ALLOW 可覆盖）；
- 不是县级以上行政区划或外国地名（PLACE_CORE_ALLOW 与义务教育词表可豁免）；
- 被《现代汉语常用词表》收录且频序 <= CYCB_RANK_MAX、专名分类为空，
  或被《义务教育常用词表》收录（WRITTEN_COMMON 是人工放行清单）；
- 并且至少满足下面一条「确实在用」的证据：
  · 字幕语料 >= SUB_MIN 次；
  · 字幕 >= SUB_MID 次，且 webdict >= 300、jieba >= 30；
  · 字幕 >= SUB_LOW 次，且被 CC-CEDICT 或新华词典收录、webdict >= 300、jieba >= 30。

规则（与 designs/task41.md 一致）：
- 底字、隐藏字都是常用字，同一张卡内互不重复；
- 每个隐藏字都能与底字组成一个常用二字词（顺序不限）；
- bot 提示字同样必须能与隐藏字组成常用二字词；
- 每张卡至少 MIN_POOL 个隐藏字，不够的卡直接不进题库。

自动门槛挡不干净的词（专名、行业黑话、敏感词）靠人工复核后写进
WORD_BLACKLIST / REVIEW_BLACKLIST，所以改了黑名单要重新生成并复核。

用法（先把词表下载到 tmp/，tmp/ 不进版本库）：
    mkdir -p tmp/word_decode_dict && cd tmp/word_decode_dict
    git clone --depth 1 https://github.com/zispace/hanzi-words-cycb.git hz-cycb
    git clone --depth 1 https://github.com/zispace/hanzi-words.git hz-words
    curl -sL -o jieba_dict.txt \\
        https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt
    curl -sL -o webdict_with_freq.txt \\
        https://raw.githubusercontent.com/ling0322/webdict/master/webdict_with_freq.txt
    curl -sL -o subtlex_ch_wf.csv \\
        https://raw.githubusercontent.com/doubt72/chinese-study-data/master/SUBTLEX-CH-WF.csv
    curl -sL -o cedict_ts.u8 \\
        https://raw.githubusercontent.com/doubt72/chinese-study-data/master/cedict_ts.u8
    mkdir -p xinhua && curl -sL -o xinhua/data_ci.json \\
        https://raw.githubusercontent.com/pwxcoo/chinese-xinhua/master/data/ci.json
    cd ../..

    # 以一份旧题库为底重新生成（只保留仍合格的隐藏字，再补到 TARGET_HIDDEN 个）
    python3 scripts/gen_word_decode_cards.py --existing path/to/old_cards.json \\
        --out game/assets/word_decode_cards.json --report tmp/word_decode_review.txt
    # 只校验题库
    python3 scripts/gen_word_decode_cards.py --check
"""
import argparse
import collections
import csv
import json
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

DEFAULT_JIEBA = Path("tmp/word_decode_dict/jieba_dict.txt")
DEFAULT_WEBDICT = Path("tmp/word_decode_dict/webdict_with_freq.txt")
DEFAULT_SUBTLEX = Path("tmp/word_decode_dict/subtlex_ch_wf.csv")
DEFAULT_CEDICT = Path("tmp/word_decode_dict/cedict_ts.u8")
DEFAULT_XINHUA = Path("tmp/word_decode_dict/xinhua/data_ci.json")
DEFAULT_PLACES = Path("tmp/word_decode_dict/place_cores.txt")
DEFAULT_CYCB2 = Path("tmp/word_decode_dict/hz-cycb/现代汉语常用词表（第2版）.tsv")
DEFAULT_CYCB1 = Path("tmp/word_decode_dict/hz-cycb/现代汉语常用词表（第1版草案）.tsv")
DEFAULT_YWJY = Path("tmp/word_decode_dict/hz-cycb/义务教育常用词表（草案）.tsv")
DEFAULT_PERSON_DIR = Path("tmp/word_decode_dict/hz-words/person")
DEFAULT_LOCATION_DIR = Path("tmp/word_decode_dict/hz-words/location")
DEFAULT_ADMIN_PLACES = Path("tmp/word_decode_dict/hz-words/location/民政部-中华人民共和国县以上行政区划（2023年）.txt")
DEFAULT_FOREIGN_PLACES = Path("tmp/word_decode_dict/hz-words/location/国家地名信息库·外国地名.txt")
DEFAULT_OUT = Path("game/assets/word_decode_cards.json")

TARGET_HIDDEN = 16           # 每张卡的隐藏字上限
MIN_POOL = 8                 # 每张卡的隐藏字下限：6 人局每人一个之外还要有得挑
MIN_NEW_BASE_HIDDEN = 10     # 新底字需要的合格隐藏字数量
MIN_NEW_BASE_HIDDEN_BONUS = 8  # NEW_BASE_BONUS 里的具象字可放宽到这个数
MAX_HINTS = 4
MIN_HINTS = 2
SUB_MIN = 20                 # 字幕语料里出现这么多次，视为口语常见
SUB_MID = 5                  # 字幕语料里出现这么多次，视为口语里出现过
CYCB_RANK_MAX = 40000        # 《现代汉语常用词表》频序上限：更靠后的词书面/专业色彩明显
SUB_LOW = 3                  # 字幕语料里的最低出现次数
COMMON_CHAR_RANK = 3000
COMMON_CHAR_WORDS = 3

ALLOWED_POS = {"n", "v", "vn", "a", "ad", "an", "b", "z", "d", "g", "t", "s", "ns", "nr", "nz", "j", "f", "l", "i"}

# 纯语法功能字：不作为底字、隐藏字或提示字
FUNCTION_CHARS = set(
    "的了吗呢吧啊哦嗯呀嘛么什这那哪很更最太也都就而且或与和是在把被让给从往由及并却又再才只还之其此该各每某谁我你他她它们着"
    "不无没于为得以"
)
# 不适合出现在家庭向题库里的字
SENSITIVE_CHARS = set(
    "杀死尸毒赌淫妓奸娼嫖骗偷抢盗贼灾祸丧葬坟墓鬼魂妖魔尿屎屁粪裸射欲辱骂醉凶残暴虐秽枪"
)
# 人工挑选的新底字（主题尽量分散；全部要通过上面的常用词校验）
NEW_BASES = (
    "春冬冰寒温潮浪波岛岩沙田野林草树竹松"
    "叶豆粮盐糖茶酒油肉鱼鸟鸡马牛虫果鲜饭菜"
    "脸脚腰腿胸皮骨毛血"
    "衣布丝棉纸笔灯床箱包盘表刀牌球"
    "房楼屋墙桥路站馆园厂城乡村室宫店"
    "车船飞航铁信码算器"
    "医士兵农客记"
    "爱喜乐欢笑惊思念望"
    "走跑跳游舞读写画说听想送迎提放收取买"
    "小少短远近轻重快新旧老早晚明暗干软硬粗细深满真假强弱难"
    "年季周今"
    "书字词语诗歌音曲戏剧"
    "钱财价值股票费"
    "发开名流意相外起进回调转落交失好然解通受变见向对求称立集台感要"
)
# 具象但可组词略少的补充底字
NEW_BASE_BONUS = "夏秋瓜桃莲菜胆丝蛋墨"
# 人工排除的底字（虚词、数词、方向补语等）
BASE_EXCLUDE = set("一二三四五六七八九十百千万零两几上下入可去多将更")
# 人工排除的词条：词典里有，但不适合做题库
# - 色情/低俗/血腥/暴力/犯罪类；
# - 政治敏感类；
# - 品牌、译名、地名、人名等专名（jieba 把多数专名标成普通名词 n，只能人工列举）；
# - 少数短语型切分片段。
WORD_BLACKLIST = set(
    """
    春药 色情 性爱 性交 做爱 性感 性骚扰 性侵 性虐 爱抚 爱滋 自慰 遗精 高潮
    调情 挑逗 风骚 骚乱 调戏 勾引 亲热 房事 艳遇 风流 下流 私处 下体 风月 洞房
    脱衣 脱光 走光 桑拿 壮阳 催情 春宫 舞女 舞弊 戏子 老子 粗话 粗鄙 粗俗 弱智
    快感 混蛋 滚蛋 白痴 痴呆 流氓
    干掉 跳楼 跳河 上吊 割腕 自残 自焚 轻生 厌世 自尽 身亡 毙命 阵亡 病逝 遇难
    伤亡 亡命 殉职 遗体 遗书 棺木 棺材 火化 骨灰 遗骨 开膛 膛线 血腥 露骨 酷刑
    斩首 行刑 处决 囚禁 监狱 判刑 拘留 逮捕 审讯 绑架 绑匪 劫匪 匪徒 匪首 匪气
    刺客 歼灭 洗劫 斗殴 家暴 奴役 奴隶 命案 走私 洗钱 受贿 贿赂 行贿 贪污 腐败
    勒索 敲诈 拐卖 伪钞 赔率 彩票 酗酒 酒驾 炸药 弹药 氢弹 核弹 核武 军火 军售
    人流 小产 流产 堕胎 避孕 精子 卵巢 生殖 性腺 乳头 乳腺 乳房 隆胸 文胸 胸罩
    内衣 内裤 包皮 宫颈 子宫 阴道 阴茎 睾丸 肛门 阴部 月经 经期 处女 处男 小姐
    少妇 情妇 情夫 包养 二奶 小三 美色 情色 狗肉 艾滋
    政变 文革 传销 软禁 暗算 反帝 党性 党籍 党章 全党 入党 民盟 民建 计委 二炮
    土改 右派 独裁 专制 封建 霸权 殖民 法西斯 纳粹 中共 人大 政协 班禅 达赖 台独
    港独 藏独 疆独 靖国 示威 罢工 上访 信访 镇压 流亡 黑帮 黑社会 天朝
    谷歌 茅台 烟台 皇马 巴萨 拜仁 尤文 皇岗 房山 梦鸽 格力 波音 微软 思科 中铁
    空客 桥本 板桥 双桥 绿城 运城 包头 刚果 高棉 三毛 即墨 墨子 墨家 宝鸡 酒泉
    汾酒 松下 外电 专电 日方 俄方 水城 华为 百度 腾讯 阿里 京东 淘宝 微信 微博
    抖音 美团 海尔 联通 新浪 网易 搜狐 奔驰 宝马 奥迪 丰田 本田 福特 标致 奇瑞
    奥拓 捷达 日军 日经 利马 交趾 彰化 屈原 孔明 甘地 太郎 基辅 港澳 公孙 二环
    同济 创维 建行 加纳 约旦 平壤 冲绳 小张 突厥 毛泽东 邓小平
    全州 太白 大竹 石首 项城 城厢 仪征 信阳 光泽 兴国 商丘 奉节 孝感 左权 常熟
    平凉 恩施 文峰 新野 永新 灵台 焦作 米脂 营口 馆陶 高密 龙口 三水
    无尚 二来 一大 会上 大部 市县 领到 后市 报收 买好 买办 少阳 想像 深表 文说
    变态 台商 台资 土匪
    """.split()
)


# 2026-12-17 人工复核新增的黑名单（与 WORD_BLACKLIST 一起生效）
REVIEW_BLACKLIST = set(
    """
    # 地名、区域、机构、品牌、人名、书名
    新疆 宁夏 广西 香港 澳门 台湾 长江 黄河 金陵 武昌 峨眉 叶县 华县 韩江 洪武 左岸 北郊 西沙 中原
    永济 顺义 南宫 巫山 六合 永泰 怀柔 密云 延庆 江夏 仙桃 松江 江陵 乌苏 韩城 福田 白银 玉树 丹东
    兰州 长春 长沙 武汉 厦门 宁波 浦东 三亚 桂林 银川 温州 天津 杭州 重庆 沈阳 陕西 贵州 云南 江苏
    浙江 深圳 辽宁 甘肃 吉林 青海 福州 佛山 贵阳 义乌 泉州 柳州 镇江 绵阳 襄阳 济宁 廊坊 昆山 遵义
    淄博 咸阳 梅州 潮州 铜陵 聊城 益阳 十堰 巢湖 海南 福建 郑州 山东 山西 河南 河北 四川 江西 南沙
    福岛 诸葛 司马 李四 老李 麦可 木村 普京 雷锋 汪洋 葛优 乾隆 光绪 黄帝 唐僧 西施 奥丁 雷诺 雅阁
    雀巢 惠普 光大 万达 花旗 蒙牛 李宁 长虹 宝钢 华硕 中银 中信 汇丰 新华 央视 雅芳 农行 兴业 京华
    虹桥 红塔 博雅 司徒 夏侯 尚书 史记 左传
    # 政治、行政、军事、民族
    党史 市委 纪委 党组 党校 反腐 扶贫 医改 三农 抗日 满族 壮族 汉族 藏族 苗族 南疆 青藏 陕北 清末
    西夏 东吴 皇权 皇位 租界 搞活 友邦 维权 换届 常务 施政 政务 新政 政体 政局 民生 基层 国有 出台
    统筹 调控 宏观 专项 整改 立项 查处 惩治 二审 一审 户籍 省长 司长 阁员 递补 壮丁 高院 公署 州府
    巡抚 授勋 拜会 参拜 访华 廉政 政绩 袖章 军粮 军械 舰载 舰艇 母舰 现役 官兵 炮灰 俄军 北爱 两岸
    双边 内地 县委 妇联 沙俄 英烈 天宫 后宫 行宫 牛棚 游街 聚众 拘役 械斗 查抄 遭劫 央行
    # 金融、经济、行业黑话
    买断 汇兑 博彩 内需 股本 申购 小幅 通胀 偿债 兑付 牛市 熊市 产能 变现 产值 股民 现货 增幅 收盘
    利好 看涨 盈亏 币值 税种 首季 升幅 财长 参股 财税 顺差 涨跌 财年 降息 楼市 股指 增速 涨幅 同比
    年均 招商 药业 短线 停牌 港股 盘中 认购 涨停 回购 私募 估值 个股 跌幅 券商 招股 配售 质押 折旧
    决算 季报 扭亏 逆差 限价 损益 合规 业态 融通 集群 足额 县域 县级 省级 全省 开盘 下调 上调 量化
    净值 暴跌 回暖 挂牌 买入 注资 保值 总值 避险 回笼 炒股 倒挂 盈余 入股 倾销 边际 楼盘 评级 融资
    放贷 关税 疲软 汇率 紧缩 持平 高位 回升 新高 拉动 试点 绩效 基准 效益 增值 总计 糖业 派系 磋商
    # 医疗、技术、生理
    磷脂 叶酸 胆管 肌瘤 卵泡 精虫 梦遗 刮宫 腹胀 盆腔 胃癌 喉癌 脑瘫 脑膜 风疹 白喉 瓣膜 湿疹 狐臭
    染病 患儿 术后 润肺 滋阴 虫草 熊胆 透析 冠状 内膜 血脂 胃镜 粘膜 电泳 遥测 频谱 载荷 组胺 茶碱
    丁烷 熔融 增益 陆基 万向 纺锤 紫晶 软盘
    # 宗教、神话
    高僧 佛寺 坐禅 施主 剃度 乞食 八仙 夜叉 玉兔 祭司 僧众 念佛 比丘 参禅 三昧 观音 佛陀 禅师 念咒
    祈愿 祭拜 功德 蒲团 净土 蓬莱 昆仑
    # 低俗、暴力、负面
    腰斩 上床 云雨 妻妾 二房 赎身 寿衣 陵园 崩盘 敛财 侵吞 行乞 鼓噪 蛮子 网瘾 鱼翅 太岁 鸡头 浪人
    钱庄 粮票 函授 剖腹 享年
    # 短语片段、书面生僻、错字
    新店 东站 离岛 港区 买者 宫内 寺里 宫里 全县 设有 售完 今夏 据传 据悉 位居 荣登 巨资 骤降 买方
    补益 誓愿 挂职 跃居 挤占 万隆 路桥 垫付 西站 足协 介乎 动因 世系 胜似 沉吟 艳羡 妄言 轻慢 甘泉
    劲旅 割据 庞杂 青鸟 桃源 伊始 妄称 金叶 港人 自已 烦燥 菜鸟 育龄
    # 第二轮复核（2026-12-17）：v6 候选题库里仍不合格的词
    金鸡 等值 村上 厂里 农奴 箱内 胸椎 时值 秋田 羽田 宫中 西村 全村 犀鸟 有权 宝岛 皇朝 皇城 股利
    建厂 分站 股息 灰质 熏染 纤夫 须眉 洪堡 均势 周济 卵生 太婆 基隆 先烈 军港 协办 唐朝 近东 辉瑞
    新村 皇粮 入港 奴性 侍郎 幼体 十时 酱紫 缴付 禀赋 十佳 猛涨 承租 东华 东芝 西域 众院 昆布 追授
    肺泡 准绳 摊派 念诵 三菱 布施 加码 西宫 北角 摄食 丘疹 宗族 舰炮 视窗 净空 城建 货栈 磁化 扫盲
    绿党 九五 胃炎 跃进 工党 襟翼 铸币 喉舌 六时 停刊 九日 绝育 增殖 宣示 三宝 奴婢 有轨 萨博 联署
    腹膜 衰变 珠峰 南街 违纪 征募 香艳 秦朝 施乐 奈良 制衡 三陪 脑髓 六日 赋税 朝拜 喉管 劳役 革职
    权柄 希冀 匈奴 九州 美钞 陨星 三军 赔款 投诚 搜刮 合十 赔付
    # 国家、地区、组织名
    中国 美国 日本 英国 法国 德国 俄国 俄罗斯 韩国 印度 越南 缅甸 泰国 老挝 朝鲜 蒙古 新加坡
    马来西亚 印尼 菲律宾 加拿大 澳大利亚 巴西 墨西哥 埃及 以色列 伊朗 伊拉克 巴基斯坦 土耳其 希腊
    意大利 西班牙 荷兰 瑞典 瑞士 波兰 欧洲 亚洲 非洲 美洲 中东 东亚 东南亚 南亚 中亚 北美 南美 欧盟
    联合国 北约 苏联
    # 第三轮复核（2026-12-17）：v7 候选题库里新出现的词
    授衔 三性 三国 党魁 三鹿 野田 肾炎 邻邦 南欧 诵经 三洋 出港 东汉 朝外 七日 款额 节育 十日 八字
    东经 西贡 肖恩 上士 非礼 天庭 波恩 西亚 伯恩 荷马 地堡 东欧 党内 北纬 理赔
    # 第四轮复核（2026-12-17）：专名（人名、地名、品牌、译名）
    丹佛 伊娃 伯格 哈勃 哈迪 埃文 夏利 夏娃 卡帕 南希 南韩 华府 庞德 怀特 成龙 戴尔 斯诺 普尔 曹操
    杜威 林肯 柏林 格林 格雷 梅斯 梅林 梅森 毛利 汉森 汤姆 沃顿 沙林 沙特 沙皇 牛津 牛顿 田中 白宫
    科恩 科隆 米奇 索尼 纳西 罗斯 罗杰 罗素 耶鲁 莎拉 西德 赫尔 迪克 铃木 雷德 雷恩 韦伯 韦德 马丁
    马克 麦克 小泉 安娜 布朗 贝尔 雪梨 东京 中川 中村 丹麦 亚伯 关岛 加沙 加蓬 加里 华沙 古巴 台北
    哈利 孟买 山田 巴斯 巴里 巴黎 广岛 德川 德赛 德里 德鲁 挪威 捷克 智利 曼谷 欧拉 汉城 汉堡 江户
    波斯 波特 波罗 洛林 济州 满洲 澳洲 秘鲁 米兰 纽约 缅因 罗兰 罗马 费城 远东 迪拜 里根 长岛 三星
    全美 凯文 塞族 开罗 摩根 欧文 汉斯 犹太 红牛 耐克 辛迪 金星 沙俄 回族 维族 蒙族
    # 第四轮：政治、军事、宗教、法律、医疗、敏感
    王八 小便 阴蒂 贞操 黄泉 暴君 剑圣 左翼 右翼 罗汉 礼拜 阿门 朝圣 朝廷 佛教 佛祖 佛像 祭坛 祈福
    洗礼 护符 天皇 抗议 二战 刑讯 绝育 节育 剖腹 剖开 解剖 灌肠 胃炎 咽炎 肾炎 伤寒 风疹 丘疹 肺泡
    腹膜 脑髓 灰质 喉管 胆管 胸椎 血清 镇痛 非典 假币 囚室 囚车 窃案 持械 当庭 听证 嫌犯 缓刑 控告
    押送 收缴 遇刺 遇害 间谍 特工 警署 政党 政府 联邦 议长 领袖 总署 宣言 国歌 革命 政权 党委 干部
    主席 总理 总统 游行 动乱 暴动 军警 军港 中尉 中校 将领 军士 士官 下士 上士 中士 三军 陆军 海军
    空军 军人 军队 敌军 友军 德军 俄军 美军 日军 英军 法军 国军 舰炮 舰载 舰艇 敌舰 航母 鱼雷 地堡
    炮灰 核爆 征募 授衔 械斗 黑市 期货 借贷 离岸 配额 限额 股本 股息 股利 现钞 美钞 铸币 赔款 外遇
    三陪 牛郎 奴婢 奴性 农奴 劳役 壮丁 皇城 皇朝 遗嘱 甲醛 甲烷 教义 宗族 摊派 协办 城建 净空 磁化
    摄食 卵生 陆基 万向 纺锤 紫晶 软盘 昆布 视窗 货栈 入港 出港 停刊 宣示 联署 三性 三者 三宝 九五
    六时 九日 十时 十日 六日 七日 八字 建厂 厂里 宫中 寺里 宫里 箱内 全村 全县 全省 南街 朝外 北角
    团里 局里 馆里 村里 城里 屋内 山里 河里 车上 船上 院里 兜里 手中 墙上 树上 桥下 窗外 水中 春梦
    棒子 先烈 英烈 睾丸 肛门
    # 第五轮复核（2026-12-17）：以《现代汉语常用词表》为门槛后，对候选题库全量词表逐条复核
    # —— 专名（人名、地名、国名、机构、品牌、译名）
    丹尼 乔丹 巴库 汉口 汉江 江东 杨森 雷曼 祖鲁 鲁尔 汤加 精武 龙哥 依波 海格 松井 罗布 萨尔 贞德
    爱德 戈尔 大林 小林 德尔 鲁宾 博德 摩卡 贝斯 成田 塔林 侯爵 西点 马兰 雷公 法老 龙王 吉普 欧姆
    伦敦 拉美 成都 西安 广州 南京 湖南 西藏 硅谷 河内 仰光 不丹 南非 金边 海口 关东 南洋 京都 鲁班
    孔子 木兰 土司 局子 国宾 白面 红星
    # —— 政治、行政、法律
    专政 政委 政要 政客 政坛 政界 政见 督查 叛乱 叛变 叛徒 兵变 内战 内政 内阁 国会 国防 外交 主权
    领土 国旗 国籍 国土 立法 司法 执法 执政 制裁 宪法 法院 法庭 法官 法令 法案 法制 议案 议员 议程
    议题 议会 议院 选举 选民 选票 竞选 投票 当选 当局 委员 官员 官方 官僚 总督 部长 高官 专员 巡警
    警察 警方 警务 警官 办案 立案 起诉 诉讼 判决 判处 宣判 审讯 讯问 逼供 刑罚 徒刑 罪状 罪名 囚犯
    监狱 牢房 牢狱 监牢 监禁 拘留 逮捕 假释 减刑 缓刑 保释 冤狱 刑侦 搜捕 搜查 追捕 嫌犯 疑犯 原告
    证词 管辖 管制 豁免 侵权 违法 违章 违宪 走私 逃税 暴动 动乱 游行 示威 罢工 起义 造反 革命 政变
    政权 政府 政党 主席 总理 总统 首相 首脑 元首 人大 政协 党委 干部 行政 表决 施压 督导 督察 检举
    召见 官邸 公署 巡抚 审议 禁令 爱国 特区 建国 公安 时政 大法 文官 大兵 可汗 寡人 摄政 独裁 专制
    皇权 皇位 朝廷 官场 世袭 爵位 勋爵
    # —— 军事、战争
    军情 军营 兵营 军刀 军医 军衔 军旅 军团 军方 军官 军舰 军用 军需 士兵 司令 将军 元帅 大将 上将
    少将 少校 上校 中校 中尉 士官 兵力 兵役 参军 当兵 入伍 征兵 服役 退伍 前线 战区 战场 战士 战役
    战斗 战术 战略 战胜 战败 战马 战鼓 战果 战舰 战机 战争 战友 决战 开战 大战 讨伐 征召 巡逻 游击
    武装 兵器 武器 火器 炮兵 炮击 炮轰 炮台 开炮 炮弹 炸弹 爆炸 爆破 导弹 坦克 潜艇 航母 鱼雷 核弹
    核爆 空袭 防空 封锁 侵略 侵占 侵犯 入侵 反击 进攻 攻击 攻打 驻军 驻扎 哨兵 哨所 岗哨 伞兵 骑兵
    步兵 卫队 卫兵 警卫 将士 大军 大队 中队 连队 分队 舰队 铁骑 雄师 兵马 布雷 地雷 雷区 碉堡 堡垒
    营房 阵地 枪口 枪决 枪毙 军粮 军械 敌机 敌舰 敌军 友军 救兵 援军 兵权 兵法 出兵 撤兵
    # —— 宗教、迷信
    神父 教皇 主教 牧师 圣经 教徒 教会 教堂 寺院 宗教 祷告 烧香 香火 祭司 朝圣 礼拜 阿门 洗礼 圣洁
    神圣 圣水 圣城 圣灵 圣坛 神像 神女 神道 禅师 法师 修女 喇嘛 禅宗 轮回 投胎 算命 占卜 符咒 上帝
    地狱 基督 撒旦 活佛 高僧 僧众 佛陀 佛祖 观音 阎王 魂魄 显灵 祈福 祈愿 祭拜 祭坛 功德 施主 西天
    极乐 往生 超度 驱魔 附体 邪教 异端 教父
    # —— 医疗、生理
    直肠 胸骨 前臂 小脑 脊柱 脊椎 腰椎 颈椎 骨髓 骨骼 胸腔 腹腔 鼻腔 鼻翼 喉头 肝脏 肠胃 脾脏 胆囊
    胆汁 肾脏 血管 动脉 静脉 血浆 眼球 角膜 表皮 胎盘 胎儿 产妇 产后 产前 难产 乳腺 乳房 乳头 阴道
    阴茎 睾丸 肛门 阴部 包皮 子宫 宫颈 卵巢 精子 月经 处女 炎症 鼻炎 肠炎 肺炎 肝炎 贫血 癌症 肿瘤
    鼠疫 瘟疫 骨折 烧伤 血糖 血压 血脂 化验 化疗 输液 输血 接种 疫苗 免疫 麻醉 开刀 门诊 病房 病床
    病情 病历 病史 病例 病因 疗程 医嘱 药剂 胶囊 医师 医护 医务 医德 医术 医科 行医 法医 军医 临床
    内科 外科 儿科 骨科 眼科 妇科 灭菌 穿刺 乳罩 腋窝 鼻涕 脱水 患有 确诊 诊室 摘除 阳性 阴性 植入
    移植 胚胎 脐带 羊水 妊娠 分娩 更年期 后遗症 糖尿病 高血压 心脏病 耳鸣 乳糖 蔗糖
    # —— 性与低俗
    奶子 野鸡 妓女 嫖娼 卖淫 房事 手淫 梦遗 春药 壮阳 春心 春梦 云雨 私通 奸情 淫乱 猥亵 强奸 裸体
    裸照 艳遇 私处 下体 阴毛 三陪 牛郎 情妇 情夫 包养 二奶 小三 幽会 厮混 扯淡 杂种 婊子 贱人 蠢货
    # —— 犯罪、暴力
    杀人 凶手 命案 尸体 尸骨 血腥 斩首 处决 行刑 活埋 虐杀 屠杀 自杀 自尽 轻生 跳楼 跳河 上吊 割腕
    自残 自焚 放火 纵火 投毒 毒药 砒霜 绑架 劫持 劫匪 匪徒 盗贼 窃贼 抢劫 抢夺 诈骗 贩毒 吸毒 毒品
    赌债 赌博 赌场 暴力 殴打 械斗 群殴 凶器 手枪 步枪 机枪 弹药 军火 黑道 帮会 流氓 土匪 送命 中弹
    # —— 财经、行业黑话
    副总 署长 副官 总长 股东 股份 股市 股权 股价 控股 股票 债券 证券 信托 信贷 赤字 市值 拍品 财会
    财政 财经 金融 贬值 汇率 利率 关税 配额 期货 楼市 楼盘 融资 放贷 借贷 崩盘 牛市 熊市 涨停 跌停
    开盘 收盘 套牢 回购 私募 估值 个股 券商 招股 配售 质押 折旧 决算 季报 扭亏 逆差 顺差 量化 对冲
    杠杆 做空 增发 解禁 汇票 贴现 保证金 制药 军工 央企 国企 产值 产能 营收 财报 合规 绩效 试点
    立项 整改 统筹 调控 宏观 专项 业态 集群 森工 倒挂 倾销 边际 避险 回笼 炒股 入股 放款 空头 长线
    短线 套利 吸筹 洗盘 出货 追高 抄底 割肉 解套 派息 溢价 折价
    # —— 科技、专业术语
    解码 编码 校验 置信 并发 脚本 插件 绑定 主板 机箱 网卡 显卡 缓存 端口 带宽 频段 载波 波形 低频
    高频 脉冲 遥感 遥测 电磁 光谱 摩尔 安培 矩阵 向量 梯度 递归 遍历 哈希 加密 解密 密钥 注入 溢出
    核酸 激素 抗原 菌类 藻类 蓝藻 聚变 裂变 磷酸 硫酸 盐酸 硝酸 气旋 系数 磁场 吸附 模块 交互 并行
    串行 仿真 建模 渲染 编译 调试 运维
    # —— 短语片段、异形词、方言
    所里 馆内 镇里 林中 校内 市里 海里 乘务 附则 下同 决非 一斑 执著 精采 幻像 里弄 洋芋 铁窗 丹参
    盯梢 俯卧 音域 松香 问句 螺纹 限令 早产 入伙 骑警 厮混 怪胎 肿块 狂躁 胆寒 泼妇 垂青 消夏 恒久
    仁兄 消夏 恒久 消夏 螺栓 军刀 组曲 赋闲 包抄 炼丹 斗鸡 入土 制革 窝藏 旧约 母系 结社 政见 占卜
    洋芋 监牢 证词 矩阵 勾搭 征召 耀斑 灭菌 永别 开炮 吸食 鱼种 窃听 逃税 议院 衰减 妇科 罪孽 土人
    假释 幽会 颈椎 德政 软骨 暴徒 先知 骨质 少校 讯问 奶子 追悼 喉头 禅宗 鼻腔 鼠疫 神像 聚变 讨伐
    缴械 减刑 难产 轻骑 阵痛 炮击 磷酸 伟哥 族群 波段 叛军 抗原 示众 脊髓 遣返 诉状 遣送 气旋 杆菌
    骨科 入院 药剂 产前 教皇 牢房 浮肿 安息 汇票 掌权 潜逃 静脉 火器 获释 肾脏 纱布 坐牢 逼供 财神
    教派 上校 搜捕 西化 脉冲 营区 藻类 隔膜 法师 出庭 主教 便衣 增援 部族 卫队 婆娘 勒令 肌体 入狱
    违禁 财会 衰竭 战舰 卫兵 抗癌 眼科 计票 福音 烧香 植入 医科 战区 土著 庭审 监禁 阳性 哨兵 医术
    宪兵 产后 西汉 病因 叛乱 行医 药方 动脉 自首 西医 输血 盟友 罪状 临终 输液 军衔 拍品 骨骼 攻打
    诊疗 切除 统帅 政客 索赔 寺院 据点 已故 政坛 控诉 刺刀 光谱 杂种 刑侦 算命 官邸 囚犯 选区 医德
    药房 内科 棱镜 退伍 减税 悼念 游击 军旅 电磁 检举 军团 征兵 烧伤 调试 服役 政界 警卫 胎儿 圣经
    教徒 副官 硫酸 召见 肝炎 扫荡 少将 检阅 女兵 引渡 叛徒 昏迷 宣判 军校 刑罚 督察 兵器 新药 骨髓
    出血 款项 潜艇 激素 诊所 法令 炮弹 战机 连任 移送 步兵 开战 患病 炮兵 缴获 攻势 慢性 开庭 歧视
    歹徒 民主 民族 治安 法官 法庭 涉嫌 游击 潜艇 烈士 炮弹 炸弹 爆炸 爆破 特务 特权 申诉 疫苗 畸形
    监控 监视 看守 破产 破案 破获 确诊 神圣 祷告 福音 种族 移交 移植 突击 突围 站岗 竞选 管制 管辖
    索赔 统治 缴获 罪状 肝脏 肠胃 股东 股份 胚胎 胜仗 胶囊 腋窝 自首 血压 血管 行军 行政 表决 衰竭
    袭击 裁决 西医 角膜 警卫 警官 警察 讨伐 议员 议程 议题 讯问 诉讼 调试 豁免 财政 财经 败仗 贬值
    输血 辩护 进军 进攻 违法 违章 连任 迷信 追悼 追捕 选举 选民 逝世 造反 起义 起诉 部署 部队 金融
    门诊 阶级 领土 首相 首脑 驻扎 骨折 骨骼 骨髓 黑人 鼻涕 专政 举报 主权 主义 人权 人质 仲裁 任命
    侵占 侵犯 侵略 便衣 信贷 免疫 入侵 公务 兵力 内科 军事 军官 军用 军舰 军营 军衔 决裂 决议 冷战
    刑罚 判决 判处 制裁 前线 剥削 剥夺 动员 勾当 勾结 化验 占领 原告 参军 反击 受理 变异 变革 叛乱
    叛变 叛徒 司令 吊销 否决 呻吟 咒语 哀悼 哨兵 唾液 器官 囚犯 团伙 国土 国旗 国籍 国防 外交 外汇
    外科 地狱 坦克 垄断 堕落 堡垒 士兵 处分 处罚 处置 委员 嫌疑 子弹 学位 安息 宗教 官僚 官司 官员
    官方 审批 审查 审核 宣判 宣誓 宣读 宪法 寺院 导弹 封锁 将军 巡逻 开除 异议 当局 当选 征服 待命
    律师 恐吓 恐怖 恐惧 恐慌 悼念 悼词 情报 战争 战友 战场 战士 战役 战斗 战术 战略 战胜 打仗 执政
    执法 扩张 扫荡 抑制 抑郁 抓获 投票 投降 折磨 报复 报警 拥戴 拥护 指控 挑拨 损伤 掠夺 控诉 推翻
    搜查 撤离 撤退 操纵 攻击 攻打 放哨 政治 政策 教会 教堂 斗争 斗志 施压 族群 权利 权力 权势 权限
    条例 条款 条约
    # 第六轮（2026-12-17）：放开人名/村级地名库整库剔除后，对重新进入候选的词做人工复核
    # 军事、战争、武器
    交战 伏击 会师 全军 军区 军备 军属 军心 军服 军纪 军装 军训 军费 军部 军阀 冲锋 决胜 助阵 增兵 备战
    奇兵 奉命 奋战 实战 带兵 布阵 尖兵 尚武 战事 战俘 战后 战火 战犯 战线 护兵 援兵 扫雷 激战 标兵 精兵
    老兵 阅兵 重兵 逃兵 随军 归队 征战 反潜 参战 宣战 水兵 工兵 伤员 俘虏 俘获 攻占 撤军 突袭 阵线 壕沟
    装甲 勤务 应征 条令 参谋 埋伏 盟军 盟约 结盟
    # 政治、行政、法律、宗教
    党员 公社 参政 当政 政事 政敌 政法 政论 议定 议政 请示 训导 赦免 裁定 认罪 审问 查封 盘查 定罪 结案
    胜诉 败诉 撤诉 罪行 罪过 触犯 越权 全权 全票 夺权 大权 女权 权贵 官吏 首长 长官 幕僚 巡视 弹劾 全州
    国库 总行 议政 警员 警戒 讨债 逃犯 村长 伟人 白人 异族 弃权 敌对 敌意 敌视 教规 庙宇 信教 道士 积德
    禁闭 沙门
    # 医疗、生理、疾病
    五官 五脏 内脏 便秘 卵子 大肠 肠子 肠道 胃酸 失血 止血 造血 病菌 球菌 真菌 疫情 病症 发病 癫狂 疗养
    疗效 疗法 放疗 处方 产科 变性 受害 垂危
    # 犯罪、暴力、负面
    刑法 刑警 桃色 脏话 腥臭 臭气 臭虫 血泊 白骨 报仇 贪吃 贪图 贪官 贪恋 贪财 狂暴 纵容 起爆 火坑 买通
    收买 过激 极刑 服刑
    # 财经、行业黑话
    上市 买进 供需 经纪 缴税 漏税
    # 地名、区域、专名
    北京 东北 西南 泰山 卫视 特派
    # 第七轮（2026-12-17）：对 v14 全量词表做敏感字扫描后补漏
    # 军事、战争
    义军 军令 军力 军旗 军机 军民 军法 军礼 军车 守军 水军 红军 裁军 兵团 作战 停战 出战 应战 战乱 战况
    战前 战地 战壕 战备 战时 战绩 战车 混战 血战 野战 败将 败北 败绩 奔袭
    # 政治、法律、宗教
    市政 暴政 党派 国庆 上海 法律 法定 法规 非法 依法 伏法 戒律 私刑 越狱 巫师 师爷 教士 教区 教主
    # 财税、债务
    借债 债主 债权 债务 欠债 血债 负债 征税 税务 税收 税款 税率 税金 纳税 红旗
    # 血液、暴力、负面
    血液 血型 血统 血缘 血丝 血迹 鼻血 流血 献血 血肉 引爆 弹片 私奔 走狗 败类 复仇 长眠
    # 第八轮（2026-12-17）：对 v15 全量词表做第二轮敏感字扫描后补漏
    严刑 刑事 刑具 用刑 量刑 犯罪 罪恶 交警 特警 警力 警棍 警灯 投弹 委派 增派 传票 票据
    吸烟 戒烟 抽烟 烟丝 烟叶 烟灰 烟盒 烟草 烟酒 香烟 女巫 巫婆 巫术 祭祖
    怀孕 孕妇 乳汁 哺乳 母乳 肉体 肉身 肉麻 颅骨 锁骨 心脏 神经 手术
    充血 吐血 血栓 血样 血案 血洗 血肿 血泪 领导 群众 太监 资本 基金 分红 董事 总裁
    哑巴 骚扰 傻瓜 笨蛋 杂交 屠宰
    # 第九轮（2026-12-17）：逐轮删词后新冒出来的词（敏感字根已由 PATTERN_BAN_ALLOW 统一挡住）
    卷宗 分局 国务 地租 征收 佣金 佣人 女佣 五指 五代 后门 涉案 撤职 撤诉 抵抗 拘禁 提请 授意
    统制 贩卖 篡夺 阵势 防务 联队 马队 肉搏 铁血 骸骨 缺血 淋巴 理疗 针剂 胃病 病态 病痛
    宗派 社员 监察 监护 管区 阵地 阵营 袭击 偷袭 空袭 刺杀 行刺 地雷 农药 火药 毒药
    利润 亏损 贷款 借款 期货 利率 汇率 法律 宪法 法院 法官 法规 法定 非法 违法 依法 伏法
    司法 法制 诉讼 起诉 上诉 控诉 申诉 游行 腐败 贪污 贿赂 死亡 去世 逝世 病逝 遇难 身亡
    残疾 残废 残暴 残忍 残酷 阴谋 阴险 畸形 疯子 傻子 蠢货 武器 兵器 弹药 导弹 核弹 坦克
    匕首 刺刀 炸药 手榴弹 航母 战机 证券 股票 暴动 暴力 暴徒 暴利 恐吓 恐怖 恐慌
    # 第十轮（2026-12-17）：继续对重新冒出来的词补漏
    临产 五行 停职 后撤 守法 帮派 惩办 报案 探监 方阵 阴间 突入 早衰 明令
    间谍 国歌 国徽 和尚 尼姑 神父 牧师 教皇 主教 占卜 风水 寡妇 光棍
    肺炎 肝炎 肠炎 胃炎 咽炎 轰炸
    # 第十一轮（2026-12-17）：广谱敏感字扫描后补漏
    先令 公职 派别 寿险 投机 红利 财团 资产 集资 理财 退役 刀伤 打架 监听 监督 监管 流放 审判
    钢盔 镇长 幕府 统领 术士 喉结 脑浆 胸部 浪荡 情人 旧情 决斗 争斗 扭打 聋哑 整形 衰亡 逃亡
    麻醉 解剖
    # 第十二轮（2026-12-17）：继续对重新冒出来的词补漏（身体部位、疾病）
    导管 小腹 打斗 旧部 气管 脑瘤 腹泻 腹痛 腹部 责令 炎症 青春痘 湿疹 痔疮 瘫痪
    打针 排卵 受精 授精 造谣
    # 第十四轮（2026-12-17）：加入字对双向校验后新冒出来的词
    伪证 农会
    # 第十五轮（2026-12-17）：字对双向校验扩展到敏感字根词后新冒出来的词
    粉刺
    """.split()
)
# 黑名单块里夹了分组注释行，split 后会留下「#」「政治、行政…」这类碎片，剔掉
REVIEW_BLACKLIST = {
    token for token in REVIEW_BLACKLIST
    if not token.startswith("#") and "、" not in token and "（" not in token
}

# 第五轮全量复核时确认可以保留、覆盖上面黑名单的词
REVIEW_ALLOW = set(
    """
    盯梢 螺栓 胆寒 垂青 恒久 赋闲 包抄 炼丹 乘积 诊所 慢性 任命 学位 母系 永别
    """.split()
)

# 书面常见、玩家都认识，但字幕语料里几乎不出现的词：门槛外单独放行
WRITTEN_COMMON = set(
    """
    攀爬 粮库 暗恋 竹园 甜点 买下 寒潮 鼓楼 慢跑 半月 桂圆 墙面 抗洪 外墙 搞笑 钢厂
    扎堆 攻略 搞定 护肤 保湿 林业 红枣 低端 考研 精准 首付 凉茶 故宫 原创 校车 疑似 动漫 诉求 基建
    搜救 下周 上线 主板 网游 想要 商户 玩家 薪酬 房贷 调价 抗旱 医保 高铁 翻译 链接 短信 业内 业界
    听闻 城楼 喜人 桂花 戏曲 武侠 杨柳 岁末 银耳 沉香 玉器 乌龙 旱情 脾胃 港币 延展 华侨 院士 春运
    网民 外资 本周 高端 私企 一览 洪峰 师妹 雪夜 海港 河口
    月牙 木门 雨滴 光影 耳边 甜味 苦味
    """.split()
)

# 行政区划地名核里同时也是普通常用词的：只按普通词处理，不按地名剔除
PLACE_CORE_ALLOW = set(
    """
    合作 比如 前进 和平 友好 友谊 平安 资源 光明 解放 南部 凤凰 港口 安定 安宁 清新 温泉 延长 东方
    灯塔 丰满 大方 高明 富裕 平原 运河 平和 新星 太平 天桥 前锋 石棉 宏伟 莲花 长子 复兴 长寿 共和
    清水 钟楼 洞口 天涯 商城 博爱 芙蓉 青山 江山 武功 榆树 白水 麒麟 白云 新建 平房 江南 同仁 新田
    同心 新兴 开化 上街 来宾 威信
    古城 白杨 宝塔 山城 方正 安居 向阳 民乐 大田
    """.split()
)

# 第九轮（2026-12-17）：高敏感字根。词里只要出现这些字就剔除，只有白名单里的常用词例外。
# 逐词列黑名单容易漏（每删一批词，提示字会重新抽到没复核过的词），所以按字根统一挡。
PATTERN_BAN_ALLOW: Dict[str, Set[str]] = {
    ch: set(words.split())
    for ch, words in {
        "军": "冠军 亚军 季军 殿军",
        "兵": "",
        "战": "挑战 舌战 观战 迎战 寒战 苦战",
        "政": "邮政 家政",
        "党": "",
        "刑": "",
        "罪": "",
        "狱": "",
        "囚": "",
        "犯": "犯愁 犯困",
        "警": "警告 警惕 警报 警示 警觉 警钟 预警 警句",
        "税": "",
        "债": "",
        "股": "",
        "赌": "",
        "毒": "病毒 消毒",
        "淫": "",
        "妓": "",
        "奸": "",
        "贼": "",
        "盗": "",
        "匪": "",
        "杀": "杀菌 杀毒 杀青",
        "尸": "",
        "血": "心血 热血 血汗 血脉 血色 血红 血性 血气",
        "鬼": "",
        "魂": "",
        "魔": "",
        "妖": "",
        "巫": "",
        "祭": "",
        "坟": "",
        "墓": "",
        "葬": "",
        "庙": "",
        "僧": "",
        "佛": "",
        "枪": "",
        "炮": "",
        "舰": "",
        "艇": "",
        "奴": "",
        "妾": "",
        "婢": "",
        "娼": "",
        "嫖": "",
        "孕": "",
        "胎": "轮胎",
        "乳": "乳品 乳化 乳牛 乳酸",
        "肉": "烤肉 瘦肉 肥肉 鱼肉 鲜肉 肉类 肉饼 肉牛 肉眼 肌肉 骨肉 大肉 皮肉 果肉 肉质",
        "骨": "骨头 排骨 骨干 骨架 骨气 骨牌 龙骨 入骨 刺骨 筋骨",
        "脏": "",
        "肠": "",
        "胃": "",
        "肝": "",
        "肾": "",
        "肺": "",
        "官": "",
        "吏": "",
        "权": "权威 权衡 版权",
        "烟": "烟花 烟雾 浓烟 冒烟 烟云 烟火 烟尘 禁烟",
        "弹": "弹琴 弹性 反弹 弹跳 弹弓 弹奏",
        "盟": "",
        "俘": "",
        "宦": "",
        "衙": "",
        "霸": "霸气",
        "贪": "",
        "骗": "",
        "偷": "偷懒",
        "裸": "",
        "尿": "",
        "屎": "",
        "粪": "",
        "屁": "",
        "臀": "",
        "癌": "",
        "畸": "",
        "虐": "",
        "凶": "吉凶",
        "抢": "抢救 抢先 抢购 抢修 抢眼 抢手",
        "劫": "",
        "瘾": "",
        "瘤": "",
        "腹": "腹地",
        "脑": "电脑 大脑 脑子 脑袋 头脑 脑海 脑筋 脑力 脑壳 动脑",
        "胸": "胸口 胸怀 胸膛 胸襟",
        "喉": "喉咙 咽喉 喉痛",
        "谣": "歌谣 民谣 童谣",
    }.items()
}


# 反过来拼时命中敏感字根、但词本身是干净常用词的，放行（用于字对双向校验）
PATTERN_REVERSE_ALLOW = set("云烟 告警 牛乳 牛肉 示警 肉皮 酸乳".split())


def is_pattern_banned(word: str) -> bool:
    for ch in word:
        allow = PATTERN_BAN_ALLOW.get(ch)
        if allow is not None and word not in allow:
            return True
    return False


def is_cjk(ch: str) -> bool:
    return "\u4e00" <= ch <= "\u9fff"


def load_jieba(path: Path) -> Dict[str, Tuple[int, str]]:
    words: Dict[str, Tuple[int, str]] = {}
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            parts = line.rstrip("\n").split(" ")
            if len(parts) < 2:
                continue
            word = parts[0]
            if len(word) != 2 or not all(is_cjk(ch) for ch in word):
                continue
            try:
                freq = int(parts[1])
            except ValueError:
                continue
            pos = parts[2] if len(parts) > 2 else ""
            if word not in words or freq > words[word][0]:
                words[word] = (freq, pos)
    return words


def load_webdict(path: Path) -> Dict[str, int]:
    words: Dict[str, int] = {}
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            parts = line.rstrip("\n").split(" ")
            if len(parts) < 2:
                continue
            word = parts[0]
            if len(word) != 2 or not all(is_cjk(ch) for ch in word):
                continue
            try:
                freq = int(parts[1])
            except ValueError:
                continue
            if freq > words.get(word, 0):
                words[word] = freq
    return words


def load_subtlex(path: Path) -> Dict[str, int]:
    words: Dict[str, int] = {}
    with path.open("r", encoding="utf-8") as handle:
        for row in csv.reader(handle):
            if len(row) < 2:
                continue
            word = row[0].strip()
            if len(word) != 2 or not all(is_cjk(ch) for ch in word):
                continue
            try:
                count = int(row[1])
            except ValueError:
                continue
            if count > words.get(word, 0):
                words[word] = count
    return words


def load_cedict(path: Path) -> Set[str]:
    words: Set[str] = set()
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            if line.startswith("#") or not line.strip():
                continue
            parts = line.split(" ", 2)
            if len(parts) < 2:
                continue
            simp = parts[1].strip()
            if len(simp) == 2 and all(is_cjk(ch) for ch in simp):
                words.add(simp)
    return words


def load_xinhua(path: Path) -> Set[str]:
    words: Set[str] = set()
    for entry in json.loads(path.read_text(encoding="utf-8")):
        word = (entry.get("ci") or "").strip()
        if len(word) == 2 and all(is_cjk(ch) for ch in word):
            words.add(word)
    return words


def load_place_cores(path: Path) -> Set[str]:
    cores: Set[str] = set()
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            core = line.strip()
            if len(core) == 2 and all(is_cjk(ch) for ch in core):
                cores.add(core)
    return cores


def load_cycb(path: Path) -> Dict[str, Tuple[int, str]]:
    """《现代汉语常用词表》：返回 {二字词: (频序号, 专名分类)}。"""
    words: Dict[str, Tuple[int, str]] = {}
    if not path.exists():
        return words
    with path.open("r", encoding="utf-8") as handle:
        rows = list(csv.reader(handle, delimiter="\t"))
    for row in rows[1:]:
        if len(row) < 2:
            continue
        word = row[1].strip()
        if len(word) != 2 or not all(is_cjk(ch) for ch in word):
            continue
        try:
            rank = int(row[0])
        except ValueError:
            rank = 999999
        ner = row[3].strip() if len(row) > 3 else ""
        if word not in words or rank < words[word][0]:
            words[word] = (rank, ner)
    return words


def load_ywjy(path: Path) -> Set[str]:
    """《义务教育常用词表（草案）》：初中毕业就能认得的词。"""
    words: Set[str] = set()
    if not path.exists():
        return words
    with path.open("r", encoding="utf-8") as handle:
        rows = list(csv.reader(handle, delimiter="\t"))
    for row in rows[1:]:
        if not row:
            continue
        word = row[0].strip()
        if len(word) == 2 and all(is_cjk(ch) for ch in word):
            words.add(word)
    return words


def load_name_dir(dirpath: Path) -> Set[str]:
    """人名/地名库（zispace/hanzi-words）：每行第一列是专名，取其中的二字专名。"""
    names: Set[str] = set()
    if dirpath.exists():
        paths = sorted(dirpath.glob("*.txt"))
    elif dirpath.suffix == ".txt" and dirpath.exists():
        paths = [dirpath]
    else:
        paths = []
    for path in paths:
        with path.open("r", encoding="utf-8", errors="ignore") as handle:
            for line in handle:
                if not line.strip() or line.startswith("#"):
                    continue
                token = line.split("\t", 1)[0].strip().lstrip("﻿")
                if len(token) == 2 and all(is_cjk(ch) for ch in token):
                    names.add(token)
    return names


class Lexicon:
    """多份词表的交集与常见度评分。"""

    def __init__(
        self,
        jieba_path: Path,
        webdict_path: Path,
        subtlex_path: Path,
        cedict_path: Path,
        xinhua_path: Path,
        places_path: Path,
        cycb2_path: Path = DEFAULT_CYCB2,
        cycb1_path: Path = DEFAULT_CYCB1,
        ywjy_path: Path = DEFAULT_YWJY,
        person_dir: Path = DEFAULT_PERSON_DIR,
        location_dir: Path = DEFAULT_LOCATION_DIR,
        admin_places_path: Path = DEFAULT_ADMIN_PLACES,
        foreign_places_path: Path = DEFAULT_FOREIGN_PLACES,
    ) -> None:
        self.jieba = load_jieba(jieba_path)
        self.web = load_webdict(webdict_path)
        self.sub = load_subtlex(subtlex_path)
        self.cedict = load_cedict(cedict_path)
        self.xinhua = load_xinhua(xinhua_path)
        self.place_cores = load_place_cores(places_path)
        self.cycb = load_cycb(cycb2_path)
        for word, info in load_cycb(cycb1_path).items():
            if word not in self.cycb or info[0] < self.cycb[word][0]:
                self.cycb[word] = info
        self.ywjy = load_ywjy(ywjy_path)
        # 只用于审计脚本：村/街道级地名和人名库与常用词重合太多，不能自动剔除
        self.proper_names = load_name_dir(person_dir) | load_name_dir(location_dir)
        # 自动剔除用：县级以上行政区划 + 外国地名
        self.official_places = load_name_dir(admin_places_path) | load_name_dir(foreign_places_path)
        self.common = self._build_common_chars()
        self.common_words = {word for word in self.jieba if self.is_common_word(word)}
        self.blocked_words = (set(WORD_BLACKLIST) | set(REVIEW_BLACKLIST)) - set(REVIEW_ALLOW)
        # char -> {partner: (word, score)}
        self.index: Dict[str, Dict[str, Tuple[str, int]]] = collections.defaultdict(dict)
        for word in self.common_words:
            first, second = word[0], word[1]
            if first == second:
                continue
            # 题库只存字不存词，玩家可能把同一对字读成另一种字序：
            # 只要任一字序落在黑名单或地名库里，这一对字就整体不收
            if self.is_blocked_word(first + second) or self.is_blocked_word(second + first):
                continue
            entry = (word, self.score(word))
            for a, b in ((first, second), (second, first)):
                cur = self.index[a].get(b)
                if cur is None or entry[1] > cur[1]:
                    self.index[a][b] = entry

    def _build_common_chars(self) -> set:
        weighted = collections.Counter()
        doc_count = collections.Counter()
        for word, (freq, _pos) in self.jieba.items():
            for ch in word:
                weighted[ch] += freq
                if freq >= 30:
                    doc_count[ch] += 1
        ranked = [ch for ch, _ in weighted.most_common()]
        common = set(ranked[:COMMON_CHAR_RANK])
        for ch, count in doc_count.items():
            if count >= COMMON_CHAR_WORDS:
                common.add(ch)
        return common

    def is_blocked_word(self, word: str) -> bool:
        """词本身是否落在人工黑名单或地名库里（两种字序都要查）。"""
        if word in REVIEW_ALLOW:
            return False
        if word in self.blocked_words:
            return True
        if (
            (word in self.place_cores or word in self.official_places)
            and word not in PLACE_CORE_ALLOW
            and word not in self.ywjy
        ):
            return True
        if (
            word in self.jieba
            and word in self.web
            and is_pattern_banned(word)
            and word not in PATTERN_REVERSE_ALLOW
        ):
            return True
        return False

    def is_curated(self, word: str) -> bool:
        """是否被《现代汉语常用词表》或《义务教育常用词表》收录为常用词。"""
        if word in self.ywjy:
            return True
        info = self.cycb.get(word)
        if info is None:
            return False
        rank, ner = info
        if ner and word not in PLACE_CORE_ALLOW:
            return False
        return rank <= CYCB_RANK_MAX

    def is_common_word(self, word: str) -> bool:
        jieba_entry = self.jieba.get(word)
        web = self.web.get(word)
        if jieba_entry is None or web is None:
            return False
        if (
            (word in WORD_BLACKLIST or word in REVIEW_BLACKLIST)
            and word not in REVIEW_ALLOW
        ):
            return False
        if is_pattern_banned(word):
            return False
        freq, pos = jieba_entry
        if pos not in ALLOWED_POS:
            return False
        if word in WRITTEN_COMMON:
            return True
        if (
            (word in self.place_cores or word in self.official_places)
            and word not in PLACE_CORE_ALLOW
            and word not in self.ywjy
        ):
            return False
        if not self.is_curated(word):
            return False
        sub = self.sub.get(word, 0)
        in_dict = word in self.cedict or word in self.xinhua
        if sub >= SUB_MIN:
            return True
        if sub >= SUB_MID and web >= 300 and freq >= 30:
            return True
        if sub >= SUB_LOW and in_dict and web >= 300 and freq >= 30:
            return True
        return False

    def score(self, word: str) -> int:
        freq, _pos = self.jieba[word]
        web = self.web[word]
        sub = self.sub.get(word, 0)
        rank = self.cycb.get(word, (CYCB_RANK_MAX, ""))[0]
        rank_bonus = max(0, CYCB_RANK_MAX - rank) // 25
        ywjy_bonus = 400 if word in self.ywjy else 0
        return 4 * min(sub, 1000) + min(web, 200000) // 40 + min(freq, 20000) // 20 + rank_bonus + ywjy_bonus

    def tier(self, word: str) -> int:
        sub = self.sub.get(word, 0)
        if sub >= SUB_MIN:
            return 0
        if sub >= SUB_MID:
            return 1
        return 2

    def pair_word(self, a: str, b: str) -> Optional[str]:
        """返回 a、b 能组成的常用词；没有通过常见度门槛的词则返回 None。"""
        entry = self.index.get(a, {}).get(b)
        return entry[0] if entry is not None else None

    def is_allowed_char(self, ch: str) -> bool:
        return ch in self.common and ch not in FUNCTION_CHARS and ch not in SENSITIVE_CHARS

    def partners(self, char: str) -> List[Tuple[str, str, int]]:
        """返回 (搭配字, 组成的词, 常见度分数)，口语常见的排前面。"""
        out = []
        for other, (word, score) in self.index.get(char, {}).items():
            if not self.is_allowed_char(other):
                continue
            out.append((other, word, score))
        out.sort(key=lambda item: (self.tier(item[1]), -item[2], item[0]))
        return out

    def hint_count(self, hidden_word: str, base: str) -> int:
        return sum(
            1 for other, _word, _score in self.partners(hidden_word)
            if other != hidden_word and other != base
        )


def pick_hints(lex: Lexicon, hidden_word: str, base: str, pool: List[str]) -> List[str]:
    scored = []
    for partner, word, score in lex.partners(hidden_word):
        if partner == hidden_word or partner == base:
            continue
        # 与卡内其它隐藏字的搭配越少，提示越有区分度；同级里口语常见的优先
        specificity = 1 + sum(
            1 for other in pool if other != hidden_word and lex.pair_word(other, partner) is not None
        )
        scored.append((specificity, lex.tier(word), -score, partner))
    scored.sort()
    return [partner for _spec, _tier, _neg, partner in scored[:MAX_HINTS]]


def build_card(lex: Lexicon, base: str, existing: Optional[Dict]) -> Tuple[Dict, List[Tuple[str, str]]]:
    """返回 (卡片, 被剔除的原有隐藏字及原因)。"""
    existing = existing or {}
    hidden: List[str] = []
    seen = set()
    dropped: List[Tuple[str, str]] = []
    for word in existing.get("hidden") or []:
        if word == base or word in seen:
            continue
        seen.add(word)
        if lex.pair_word(base, word) is None:
            dropped.append((word, "base"))
            continue
        if lex.hint_count(word, base) < MIN_HINTS:
            dropped.append((word, "hints"))
            continue
        hidden.append(word)
    for partner, _word, _score in lex.partners(base):
        if len(hidden) >= TARGET_HIDDEN:
            break
        if partner == base or partner in seen:
            continue
        # 新增隐藏字必须能凑够 MIN_HINTS 个（不含底字的）提示字，否则不进卡
        if lex.hint_count(partner, base) < MIN_HINTS:
            continue
        hidden.append(partner)
        seen.add(partner)
    bot_hints = {word: pick_hints(lex, word, base, hidden) for word in hidden}
    return {"base": base, "hidden": hidden, "bot_hints": bot_hints}, dropped


def validate_cards(cards: List[Dict], lex: Lexicon) -> List[str]:
    problems: List[str] = []
    base_counts = collections.Counter(card.get("base") for card in cards)
    for base, count in base_counts.items():
        if count > 1:
            problems.append(f"{base}: duplicate base ({count})")
    for card in cards:
        base = card["base"]
        hidden = card["hidden"]
        if len(base) != 1 or not is_cjk(base):
            problems.append(f"{base}: base is not a single CJK char")
        if len(hidden) < MIN_POOL:
            problems.append(f"{base}: only {len(hidden)} hidden words")
        if len(set(hidden)) != len(hidden):
            problems.append(f"{base}: duplicate hidden chars")
        if base in hidden:
            problems.append(f"{base}: base appears in hidden")
        for word in hidden:
            if len(word) != 1 or not is_cjk(word):
                problems.append(f"{base}/{word}: hidden is not a single CJK char")
            if lex.pair_word(base, word) is None:
                problems.append(f"{base}+{word}: not a common word")
        hints_map = card.get("bot_hints") or {}
        if set(hints_map) != set(hidden):
            problems.append(f"{base}: bot_hints keys do not match hidden")
        for word, hints in hints_map.items():
            if len(hints) < MIN_HINTS:
                problems.append(f"{base}/{word}: only {len(hints)} hints")
            if len(set(hints)) != len(hints):
                problems.append(f"{base}/{word}: duplicate hints")
            for hint in hints:
                if hint == word or hint == base:
                    problems.append(f"{base}/{word}: bad hint {hint}")
                if lex.pair_word(word, hint) is None:
                    problems.append(f"{base}/{word}+{hint}: hint is not a common word")
    return problems


def count_low_subtitle_pairs(cards: List[Dict], lex: Lexicon) -> int:
    """统计字幕语料里出现 < SUB_MIN 次的「底字+隐藏字 / 隐藏字+提示字」组合数（需人工复核）。"""
    low = 0
    for card in cards:
        pairs = [(card["base"], word) for word in card["hidden"]]
        for word, hints in (card.get("bot_hints") or {}).items():
            pairs.extend((word, hint) for hint in hints)
        for a, b in pairs:
            word = lex.pair_word(a, b)
            if word is None or lex.sub.get(word, 0) < SUB_MIN:
                low += 1
    return low


def _pair_label(lex: Lexicon, a: str, b: str) -> str:
    word = lex.pair_word(a, b)
    if word is None:
        return f"{a}{b}[?]"
    freq, _pos = lex.jieba[word]
    return f"{word}[s{lex.sub.get(word, 0)}/w{lex.web.get(word, 0)}/j{freq}]"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--jieba", default=str(DEFAULT_JIEBA))
    parser.add_argument("--webdict", default=str(DEFAULT_WEBDICT))
    parser.add_argument("--subtlex", default=str(DEFAULT_SUBTLEX))
    parser.add_argument("--cedict", default=str(DEFAULT_CEDICT))
    parser.add_argument("--xinhua", default=str(DEFAULT_XINHUA))
    parser.add_argument("--places", default=str(DEFAULT_PLACES))
    parser.add_argument("--cycb2", default=str(DEFAULT_CYCB2))
    parser.add_argument("--cycb1", default=str(DEFAULT_CYCB1))
    parser.add_argument("--ywjy", default=str(DEFAULT_YWJY))
    parser.add_argument("--person-dir", default=str(DEFAULT_PERSON_DIR))
    parser.add_argument("--location-dir", default=str(DEFAULT_LOCATION_DIR))
    parser.add_argument("--admin-places", default=str(DEFAULT_ADMIN_PLACES))
    parser.add_argument("--foreign-places", default=str(DEFAULT_FOREIGN_PLACES))
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    parser.add_argument("--existing", default=None, help="已有题库路径；默认与 --out 相同（增量合并）")
    parser.add_argument("--report", default=None)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--check", action="store_true", help="只校验 --out 里的题库，不生成")
    args = parser.parse_args()

    out_path = Path(args.out)
    lex = Lexicon(
        Path(args.jieba),
        Path(args.webdict),
        Path(args.subtlex),
        Path(args.cedict),
        Path(args.xinhua),
        Path(args.places),
        Path(args.cycb2),
        Path(args.cycb1),
        Path(args.ywjy),
        Path(args.person_dir),
        Path(args.location_dir),
        Path(args.admin_places),
        Path(args.foreign_places),
    )

    if args.check:
        cards = json.loads(out_path.read_text(encoding="utf-8"))
        problems = validate_cards(cards, lex)
        low = count_low_subtitle_pairs(cards, lex)
        print(f"checked {len(cards)} cards, problems: {len(problems)}, low-subtitle pairs: {low}")
        for line in problems[:50]:
            print("  ", line)
        raise SystemExit(1 if problems else 0)

    existing_path = Path(args.existing) if args.existing else out_path
    existing_cards: List[Dict] = []
    if existing_path.exists():
        existing_cards = json.loads(existing_path.read_text(encoding="utf-8"))
    existing_bases = {c["base"] for c in existing_cards if isinstance(c, dict) and c.get("base")}

    cards: List[Dict] = []
    report_lines: List[str] = []
    dropped_all: List[Tuple[str, str, str]] = []

    def emit(base: str, existing: Optional[Dict], tag: str) -> None:
        card, dropped = build_card(lex, base, existing)
        cards.append(card)
        for word, reason in dropped:
            dropped_all.append((base, word, reason))
        pairs = " ".join(f"{w}[{_pair_label(lex, base, w)}]" for w in card["hidden"])
        hints = " ".join(
            f"{w}:{''.join(hs)}({'/'.join(_pair_label(lex, w, h) for h in hs)})"
            for w, hs in card["bot_hints"].items()
        )
        report_lines.append(f"[{tag}] {base} x{len(card['hidden'])}: {pairs}\n    hints: {hints}")

    for card in existing_cards:
        emit(card["base"], card, "old")

    skipped: List[Tuple[str, int]] = []
    wanted: List[Tuple[str, int]] = []
    seen_new = set()
    for base in NEW_BASES:
        if base not in seen_new and base not in existing_bases:
            seen_new.add(base)
            wanted.append((base, MIN_NEW_BASE_HIDDEN))
    for base in NEW_BASE_BONUS:
        if base not in seen_new and base not in existing_bases:
            seen_new.add(base)
            wanted.append((base, MIN_NEW_BASE_HIDDEN_BONUS))
    added = 0
    for base, minimum in wanted:
        if base in BASE_EXCLUDE or base in FUNCTION_CHARS or base in SENSITIVE_CHARS:
            skipped.append((base, -1))
            continue
        count = sum(1 for partner, _w, _s in lex.partners(base) if lex.hint_count(partner, base) >= MIN_HINTS)
        if count < minimum:
            skipped.append((base, count))
            continue
        emit(base, None, "new")
        added += 1

    # 隐藏字不足 MIN_POOL 的卡（6 人局抽不够）直接不进题库；加载器也会跳过它们
    thin = [c["base"] for c in cards if len(c["hidden"]) < MIN_POOL]
    if thin:
        print("dropped cards with too few hidden words:", thin)
        cards = [c for c in cards if len(c["hidden"]) >= MIN_POOL]

    stats = [len(c["hidden"]) for c in cards]
    problems = validate_cards(cards, lex)
    low = count_low_subtitle_pairs(cards, lex)
    print(f"cards: {len(cards)} (existing {len(existing_cards)}, new {added})")
    print(
        "hidden per card: min %d / avg %.1f / max %d"
        % (min(stats), sum(stats) / len(stats), max(stats))
    )
    if dropped_all:
        print(f"dropped existing hidden words ({len(dropped_all)}):", dropped_all)
    if skipped:
        print("skipped new bases (base, qualifying partners):", skipped)
    print(f"low-subtitle pairs needing review: {low}")
    print(f"validation problems: {len(problems)}")
    for line in problems[:30]:
        print("  ", line)

    if args.report:
        Path(args.report).write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    if not args.dry_run:
        lines = [json.dumps(card, ensure_ascii=False, separators=(",", ":")) for card in cards]
        out_path.write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")
        print("wrote", out_path)


if __name__ == "__main__":
    main()
