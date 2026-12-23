# task260 · 红楼梦：海棠诗社（Dream of the Red Chamber: Haitang Poetry Society）

## 1. 游戏身份

- 实体桌游：《红楼梦：海棠诗社》，2024 年，设计师徐晨鸥（二宽），发行 YOKA Games（游卡原创桌游工作室）。2–4 人，单局约 60–90 分钟，工人放置 + 资源转换 + 诗词竞评。
- 英文名：Dream of the Red Chamber: Haitang Poetry Society。
- BGG：`https://boardgamegeek.com/boardgame/452014/dream-of-the-red-chamber-haitang-poetry-society`，averageweight **3.50**（11 人评分）。取值说明：本机直连 BGG 被 Cloudflare 拦截，3.50 来自搜索索引中的 BGG 页面内容；已写入 `static/room.js` 的 `GAME_WEIGHT.haitang_poetry_society`，URL 已登记到 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS`，站点可达时应重跑一次脚本复核。
- 平台登记：`game_id = "haitang_poetry_society"`，name "Dream of the Red Chamber: Haitang Poetry Society"，name_zh "红楼梦：海棠诗社"，`min_players = 2`，`max_players = 4`，`turn_mode = "turn"`，配置项只有可选 `seed`（`hide_config_seed=True`，不回传浏览器）。
- 战略 AI 标记：`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS` 已含本游戏，Select Game 中名字后带 🤖。
- `SERVER_HOOKS`：`hide_config_seed=True`、`requires_confirmed_end_to_reopen=True`、`notify_confirmed_end=True`、`bot_delay_ms=350`。`app.py` 中没有本游戏的分支。

## 2. 规则来源与重建说明

### 2.1 来源

1. B 站讲解视频 `https://www.bilibili.com/video/BV1FcQoYcEVu/`（用户指定）。
2. 机核文章《“秋爽斋偶结海棠社，大观园诗词作游戏”，细说〈红楼梦〉桌游什么样》 `https://www.gcores.com/articles/193915`（规则概览 + 设计师访谈）。
3. BGG 条目 452014 与 BoardGameMatcher 条目（发行信息、人数、时长、复杂度）。

**官方说明书全文没有取得**：BGG 与 boardgamematcher 的规则文件页在本机均被 Cloudflare 验证页拦截。因此下面的规则分两类：有机核文章或视频直接对应的记为“有来源”，其余数值与细节是本项目的重建，不能当作官方原文。

### 2.2 有来源的规则骨架

- 玩家扮演贾宝玉、林黛玉、薛宝钗、史湘云之一，在贾府行动、结交、积累灵感、读诗作诗，目标是在海棠诗社的诗会上夺魁。
- 共四轮，每轮四个阶段：准备（得书籍卡与交情赠礼）→ 拜访（轮流拜访中立角色，攀交情得奖励）→ 游园（派遣角色到各地点触发效果，可执行快速行动）→ 诗会（轮流提交诗词卡，按比拼条件排名发奖）。四轮后终局计分，总分最高者胜。
- 交情轨：交情达到 3 级才能在准备阶段得到该角色的赠礼；四位主角之外的人物以奖励体现原作定位（王熙凤给铜钱、李纨给诗词卡等）。
- 本轮没有被任何玩家拜访的中立角色会自己到大观园闲逛，供玩家在派遣时交游。
- 派遣阶段可以派主角、中立角色立牌或丫鬟；丫鬟/主角与同一地点的中立角色交游按交情等级拿奖励；主角可以与同一地点的其他玩家主角交游。
- 作诗是快速行动，每回合一次，消耗诗词卡所需灵感与笔墨，完成后得奖励并收入诗册。也可以不完成手牌，而去完成选诗版图上的仙品诗词卡。
- 诗词品级分呆、疯、魔、仙四档；类别分怀古、咏物、抒情三类。
- 诗会阶段提交诗词卡并按当时的比拼条件排出名次结算奖励。

### 2.3 重建项（缺官方说明书，数值与细节均为本项目重建）

- 准备阶段的具体抽牌数（每人每轮抽 1 张书籍卡）。
- 开局设置：选主角 + 选 2 位中立角色各加 1 交情；顺位补偿 1/2/3/2 铜钱（第 4 位再 +1 笔墨）；每人起始 3 张书籍卡、1 个丫鬟。
- 五个地点的效果与空格数、荣国府“添置丫鬟”的 7 铜钱与第 2 轮起可用、快速行动“买笔墨 3 铜钱（史湘云 2）”“1 笔墨换 1 灵感”“卖书 1 铜钱”。
- 交情奖励阶梯（0–2 级 / 3–4 级 / 5 级三档）、拜访奖励、赠礼内容、5 级独占终局分（5–7 分）。
- 主角的交游奖励与专长、开局资源。
- 诗词卡 28 张（24 张普通 + 4 张仙品）、书籍卡 22 种的具体费用/奖励/分数，以及牌库构成（普通诗词 24 张 + 呆品副本 10 张 = 34 张；书籍卡每种 2 份 = 44 张）。
- 诗会细则：前三轮各有 1 个主题、第四轮不设题；排名依次比较切题、品级（魔 > 疯 > 呆）、卡面分、顺位；名次奖励 4/3/2/1 分 + 3/2/1/0 铜钱；仙品不能参加诗会、整局每人只能完成 1 首。
- 终局计分 = 过程分 + 5 级交情终局分 + 书籍卡终局分 + 剩余资源每 5 个 1 分。
- 必须先派完中立角色立牌才能派主角/丫鬟；闲逛地点的轮转规则；每轮顺位轮转一位。

### 2.4 已知偏差与未实现

- **诗册品级空位上限未实现**：机核文章提到完成诗词时要放入诗册版图对应品级的空位，没有空位时只拿奖励。官方各品级的空位数量没有取得，所以当前实现诗册不设容量上限，只保留“仙品整局每人 1 首”的限制。拿到说明书后应补上。
- 上面 2.3 列出的全部数值都可能与官方不同，后续应以官方说明书校正 `game/assets/haitang_poetry_society/cards.json`。

## 3. 文件与接线

| 文件 | 作用 |
| --- | --- |
| `game/haitang_poetry_society.py` | 后端规则、公开视图、Bot、`SERVER_HOOKS` |
| `game/assets/haitang_poetry_society/cards.json` | 地点、中立角色、主角、诗词卡、书籍卡、奖励等全部数据 |
| `tests/test_haitang_poetry_society.py` | 规则与视图测试（7 个测试类，19 项） |
| `static/games/haitang_poetry_society.html` | 顶部动作与主面板模板片段 |
| `static/games/haitang_poetry_society.js` | 前端渲染、交互、Help/Explain/Hint |
| `static/games/haitang_poetry_society.css` | 独立样式（通过 `styles` 注册） |
| `static/assets/haitang_poetry_society/help_*.png` | Help“界面位置”配图 4 张 |
| `scripts/gen_haitang_poetry_society_help_figures.cjs` | 重新生成上述 4 张配图（无头 Chrome + CDP） |
| `designs/task260.md` | 本文档 |

接线点：`game/definitions.py`（注册 `GameDefinition`）、`game/__init__.py`（导出）、`game/tags.py`（`("euro",)`）、`game/ai_metadata.py`（战略 AI 名单）、`game/dev_order.json` 与 `game/updated_at.json`（`scripts/gen_dev_order.py` 生成）、`static/game_assets.js`（`GAME_ASSETS` 条目，js/css/html `?v=2`）、`static/index.html`（空面板容器、顶部动作容器、加载器版本 `game_assets.js?v=722`）、`static/app.js`（渲染分发）、`static/room.js`（`GAME_WEIGHT`）、`scripts/bgg_weight_scrape.py`（`GAME_URLS`）。

## 4. 规则实现

### 4.1 阶段与动作

- `setup`：选一位没人选的主角，再选两位不同的中立角色各 +1 交情。
- `visit`：按顺位选一位本轮还没被拜访的中立角色，交情 +1，拿拜访奖励，并得到该中立角色的立牌。全部拜访完后，未被选中的中立角色按 `(index + round - 1) % 5` 去对应地点闲逛。
- `dispatch`：轮流行动。每回合最多 1 次派遣 + 任意多个快速行动，然后 `end_turn`。棋子 = 本轮拜访到的中立角色立牌 + 主角 + 丫鬟（解锁后 2 个）。必须先把中立角色立牌派出去才能派主角和丫鬟。全部棋子派完并结束回合后，该玩家本轮不再行动。
- `gather`：按顺位每人可提交 1 首已完成且未提交过的非仙品诗词，或 `pass_poem`。
- `round_over` / `final_review`：所有玩家确认后才继续（轮末暂停；终局确认后才进入 `game_over` 才能 Play Again）。

快速行动：`buy_ink`（3 铜钱 → 1 笔墨，史湘云 2 铜钱）、`trade_insp`（1 笔墨 → 任意 1 灵感）、`sell_book`（弃 1 张书籍卡 → 1 铜钱）、`play_book`（满足免费条件不花笔墨，否则付卡面笔墨）、`compose`（每回合 1 次）。

### 4.2 数值表（全部在 `cards.json`）

地点（空格数按 2/3/4 人）：

| 地点 | 空格 | 行动 |
| --- | --- | --- |
| 海棠诗社 📖 | 2/3/4 | 从展示区取 1 张诗词卡，付卡面铜钱（仙品不可取） |
| 荣国府 🏮 | 2/3/4 | 领月例 +3💰；登门问候 +1💰 且交情最低的中立角色 +1；第 2 轮起 7💰 添置第二个丫鬟 |
| 大观园 🌿 | 3/3/4 | 采风 +2🌿；研墨 +1🌿 +1🖋️ |
| 宁国府 🎎 | 3/3/4 | 采风 +2🏮；领赏 +1🏮 +1💰 |
| 长街 🏙️ | 3/3/4 | 采买 −2💰 +2🏙️；零买 −1💰 +1🏙️；以墨换灵感 −1🖋️ +2🏙️ |

中立角色（拜访奖励 / 3 级赠礼 / 5 级终局分 / 交游阶梯）：

| 角色 | 拜访 | 赠礼 | 终局 | 阶梯 1（0–2 级） | 阶梯 2（3–4 级） | 阶梯 3（5 级） |
| --- | --- | --- | --- | --- | --- | --- |
| 贾探春 📜 | +2💰 | +1💰 | 6 | +1💰 | +2💰 | +3💰 +1★ |
| 妙玉 🍵 | +1🖋️ | +1🌿 | 6 | +1🌿 | +1🌿 +1🖋️ | +2🌿 +1★ |
| 贾惜春 🖼️ | +1🌿 +1💰 | +1🖋️ | 5 | +1🖋️ | +2🖋️ | +2🖋️ +1★ |
| 李纨 🧵 | 抽 1 张诗词卡 | 抽 1 张书籍卡 | 7 | +1🏮 | +1🏮 +1💰 | +2🏮 +1★ |
| 王熙凤 🧮 | +3💰 | +2💰 | 5 | +2💰 | +3💰 | +4💰 +1★ |

主角（交游奖励 / 开局 / 专长）：

| 主角 | 交游奖励 | 开局 | 专长 |
| --- | --- | --- | --- |
| 贾宝玉 | +1🏮 | +1💰 | 作诗笔墨消耗 −1（最低 0） |
| 林黛玉 | +1🌿 | +1🌿 | 在海棠诗社取诗词卡少付 1 铜钱 |
| 薛宝钗 | +1💰 | +1🖋️ | 每轮准备阶段额外 +1 铜钱 |
| 史湘云 | +1🏙️ | +1🏙️ | 买笔墨只要 2 铜钱 |

- 主角与其他玩家主角交游：双方都得主动方的交游奖励，主动方额外得“当前轮次 − 1”分。
- 诗词卡：28 张（呆 10 / 疯 8 / 魔 6 / 仙 4）。卡面分 呆 1 / 疯 2 / 魔 3 / 仙 5；取卡价 呆 1 / 疯 2 / 魔 3 / 仙不可取。
- 书籍卡：22 种，每种 2 份。类型：立即、持续（每轮准备阶段生效 / 作诗减费 / 取卡减价）、终局计分。免费条件：`friend3`、`poems2`、`poems3`。
- 诗会奖励：第 1–4 名依次 4★+3💰、3★+2💰、2★+1💰、1★。
- 开局顺位补偿：1 / 2 / 3 / 2 铜钱（第 4 位再 +1 笔墨）。
- 终局 = 过程分 + 5 级交情分 + 书籍卡终局分 + ⌊剩余资源总数 / 5⌋。

### 4.3 安全阀

- `_has_legal_dispatch` / `_can_end_turn`：所有地点都满，或没有任何可执行（付得起）的地点行动时，允许直接结束回合，避免卡死；结束回合后若没有剩余棋子或没有合法派遣，把该玩家标记为本轮已行动完（`done`）。
- `get_public_view` 额外返回 `can_end_turn` 与 `dispatch.any_action`，前端 End Turn 按钮和提示文案以它们为准。
- `_hero_ability` 在 `player["hero"]` 为 `None`（setup 阶段）时返回空能力，保证 setup 阶段的公开视图不抛异常。

## 5. AI 设计

启发式策略，实现在 `game/haitang_poetry_society.py` 的 `_bot_action`（设计行数远小于 200 行，按 DEV_GUIDE 写入本文档，不另建文件）。

- 通用估值 `_reward_value`：铜钱 ×1.0，笔墨 ×1.4，灵感 ×(0.8 + 0.6·need)，分数 ×2.6，抽书籍卡 ×1.5，抽诗词卡 ×1.8。`need` 取手牌诗词对该灵感的最大需求（上限 2.0），没有手牌诗词时取 0.5。
- 诗词估值 `_poem_value`：卡面分 ×2.6 + 品级 rank ×1.5 + 切题 +2.0 + 奖励估值。
- `setup`：按座位轮流挑没人选的主角；中立角色按终局分排序后按座位轮转取前 2 位，避免各家挤同一条交情轨。
- `visit`：对每个未被拜访的中立角色打分 = 拜访奖励估值 + 终局分 ×0.35 ×(当前交情/5) + 可加交情 2.0（升到 3 级再 +3.5，升到 5 级再 +终局分×1.2），不能加交情则 −1.5，取最高。
- `dispatch` 回合内的顺序：
  1. 能作诗就先作诗（取 `_poem_value` 最高的可作诗词，含仙品）。
  2. 若离目标诗词只差 1 份资源，用快速行动补齐（缺笔墨且有铜钱就买笔墨；否则用笔墨换缺的灵感）。
  3. 打出免费或付得起的书籍卡（留 1 笔墨余量）。
  4. 枚举所有合法派遣（棋子 × 地点 × 行动 × 可选卡牌/目标 × 可选交游），用 `_score_dispatch` 打分取最高。地点分：取卡按诗词估值减买价，可立即完成再 +2.5；荣国府月例 3.0（铜钱 <4 再 +0.6）、问候 3.0 并按交情进度加分、添置丫鬟前 3 轮 5.0 之后 2.0；大观园/宁国府/长街按灵感单位价值与花费计算；交游按对应阶梯/主角奖励估值，主角与主角交游再加 (轮次−1)×2.6。
  5. 否则 `end_turn`。
- `gather`：在诗册里未提交的非仙品诗词中取 `_poem_value` 最高的一首；没有则 `pass_poem`。
- `round_over` / `final_review`：直接确认。
- 没有任何合法派遣时走安全阀结束回合。

## 6. 前端设计

- 入口：`static/games/haitang_poetry_society.js`（IIFE）。浏览器全局只有 `renderHaitangPoetrySocietyGameState` 与 `showHaitangPoetrySocietyHeaderActions`，其余全部封装在 IIFE 内；CSS/属性前缀 `hps-` / `data-hps-*`。
- 结构：状态条（轮次、阶段、本轮主题、轮到谁）→ 阶段面板（setup / visit / gather / round review / final scoring）→ 分区标签（手机）→ 主区。桌面 ≥1024px 为主区 2fr + 侧栏 1fr：左侧依次是“我的棋子 + End Turn”、五个地点、诗词展示区（含仙品）、手牌与快速行动；右侧是玩家区与 Log。
- 手机（≤1023px）：显示“棋盘 / 诗词 / 玩家”三个分区标签，一次只展开一个分区，避免整页过长。海棠诗社地点卡片内联列出可取的诗词卡，取卡不用来回翻分区。
- 原地确认：取卡、作诗、打/卖书籍卡、拜访、提交诗词都采用“点选后卡面出现半透明蒙版 + 确认/取消”；点周围空白取消选择。触摸拖动不触发选中。
- 桌面 hover、手机点击显示 `data-hps-tip` 浮动提示（3 秒自动消失）；有交互的元素不再弹提示。
- 轮末与终局：诗会结果和终局计分在阶段面板内展示，所有玩家确认后才继续；终局面板逐项列出过程分、交情 5 级、书籍卡、剩余资源与总分。
- 非游戏内容 UI 用英文（End Turn、Log、Hint、Help、Explain、Bot、You）。

## 7. Help / Explain / Hint

- Help：紧凑型双语对话框，7 个标签（流程、地点、交情、诗词、书籍与行动、终局计分、界面位置），Esc 关闭。“界面位置”一节内嵌 4 张带编号的配图（桌面整页 1 张 + 手机三个分区各 1 张），图例 1–9 与图上编号一一对应。
- Explain：`data-hps-explain` 属性字面量注册，键包括 `board tabs hint top theme locations display xian me hand meeple quick end_turn players log setup visit gather review final`，以及动态键 `poem_*`、`book_*`、`neutral_*`、`player_*`、`location_poetry` 等。
- Hint：按钮 `💡 Hint` 位于 Help 左侧，内容分“现在 / 优先级”，结合当前局势给出建议和理由（可作诗、免费书籍卡、买笔墨、添置丫鬟、登门问候、取卡、补资源、提交哪首诗等），中英双语。

## 8. UI 验收记录

验收脚本：`tmp/hps_acceptance.cjs`（无头 Chrome + DevTools 协议，本机无 Playwright）。流程：建房 → 加 3 个 bot → 开局 → setup / visit / dispatch 交互 → 分区切换 → 蒙版确认与取消 → 点空白取消 → 触摸拖动不选中 → Help / 英文切换 / Esc → Hint → Explain → 自动打到 game_over，并在 320 / 390 / 1024 / 1440px 四个宽度审计横向溢出、元素重叠、文字截断、表格内部滚动与顶栏对齐。

**运行结果（2026-12-21）**

- `tmp/hps_acceptance.cjs`：**256/256 通过，0 失败，无页面错误**。覆盖：
  - 交互：开局设置（选主角 + 两位中立角色后才能确认）、拜访、派遣、End Turn 可用性、分区切换、取卡/作诗/打书的蒙版确认与取消、点空白取消选择、触摸拖动不触发选中、Help 打开与英文切换、Esc 关闭、Hint 给出优先级、Explain 解释具体元素且不误触行动、整局自动打到 `game_over`、终局表列出所有玩家。
  - 布局：320 / 390 / 1024 / 1440px 四个宽度，在 setup、dispatch、round-over、game-over 四个阶段分别审计页面横向滚动、元素溢出/出屏、兄弟元素重叠、文字截断、表格内部滚动、顶栏按钮单行；手机显示分区标签、桌面隐藏标签并同屏显示三个分区。
- Help 配图加载（`tmp/hps_help_figs.cjs`）：4 张图均返回 HTTP 200、无加载失败；桌面宽度只显示桌面图，手机宽度只显示 3 张手机图，图片都在对话框内，英文版一致，图例 9 条。
- 人工目视复核：验收截图 `tmp/hps_ui/` 与 4 张 Help 配图（桌面 2061×1863；手机 752×2394 / 752×2164 / 752×1348）。
- 配图由 `scripts/gen_haitang_poetry_society_help_figures.cjs` 生成（自动打到第 3 轮派遣阶段后截图，徽章内联到小标题，9 号徽章内联到当前分区按钮）。

**未检查或例外**

- 本机没有 Playwright，仓库的 `tests/game_assets.browser.cjs` 未运行；按需加载改由上面的 CDP 验收覆盖（进入游戏后才请求 js/css/html，首页不加载游戏资源）。
- 只在无头 Chrome 里验证，没有在真实 iOS / Android 设备上跑。
- BGG 与规则文件站点直连被 Cloudflare 拦截，官方数值与 BGG 权重未能在线复核（见第 1、2 节）。

## 9. 测试与检查

- `python3 -m unittest tests.test_haitang_poetry_society tests.test_game_tags tests.test_game_dev_order tests.test_ai_metadata tests.test_server_hooks tests.test_frontend_style_assets tests.test_help_contract tests.test_hint_contract` —— 78 项通过（其中 9 项跳过属于其他游戏使用默认 explain 属性的检查）。
- `node --check static/games/haitang_poetry_society.js`、`node --check scripts/gen_haitang_poetry_society_help_figures.cjs`、`node scripts/smoke_load.cjs haitang_poetry_society`。
- 浏览器验收与 Help 配图加载检查见第 8 节。
- `git diff --check` 无空白错误。

## 10. 待确认项

- 官方说明书全文与官方数值（地点、交情阶梯、卡牌、诗会奖励、终局计分）。
- 诗册各品级空位数量及“无空位只拿奖励”的具体处理。
- BGG 权重待站点可达后用 `scripts/bgg_weight_scrape.py` 复核。
