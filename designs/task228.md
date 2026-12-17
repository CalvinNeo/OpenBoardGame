# Task 228: 花见小路（Hanamikoji）

## 目标与范围

在 OpenBoardGame 中实现 EmperorS4 / Takamagahara 的双人卡牌游戏《花見小路》（Hanamikoji，2013，设计师 Kota Nakayama）。两人轮流从牌堆抽牌并执行四个一次性行动，把道具牌摆到七位艺伎各自的面前争夺她们的欢心。范围包含后端规则、专用 AI、前端界面、Help / Explain / Hint、接线与测试。

- `game_id` `hanamikoji` · 固定 2 人 · `turn_mode="turn"` · 标签 `("filler", "abstract")` · BGG 权重 1.67
- 只实现官方双人标准规则，不含 3–4 人变体。

## 规则来源

- 官方规则书全文（UltraBoardGames 与 RulesPal 的逐字转录）：设置、四个行动、计分与更新、终局。
  - https://www.ultraboardgames.com/hanamikoji/game-rules.php
  - https://rulespal.com/hanamikoji/rulebook
- 2022 KS 版配件清单（七位艺伎的颜色、魅力值与对应道具）：https://puzzlegeek.com/wiki/page/thing:158600:moreinfo
- BGG 158600（`scripts/bgg_weight_scrape.py` 抓到的 averageweight 为 1.6706，已写入 `static/room.js` 的 `GAME_WEIGHT`）。
- 交叉核对：Theology of Games 的双人实录（按张数比较、标记跨轮保留）、Zatu 的教学文（11 点胜利条件与「四艺伎 vs 11 点」时后者获胜）。
- 中文译名取自繁体中文版规则书与多家开箱文的转述：四个行动是「密約、取舍、贈予、競爭」，道具里的三味线、油纸伞也是官方叫法。
  - https://www.punchboardgame.com/pages/花見小路
  - https://www.pttweb.cc/bbs/BoardGame/M.1458622609.A.FB6
  - https://bghut.pixnet.net/blog/post/42905747

## 组件与数据

`game/assets/hanamikoji/geishas.json`：七位艺伎，按桌面从左到右的顺序。

| id | 道具 | 颜色 | 魅力值 = 该道具牌张数 |
| --- | --- | --- | --- |
| flute | 笛 Flute | 紫 | 2 |
| fan | 扇子 Fan | 红 | 2 |
| scroll | 卷轴 Scroll | 黄 | 2 |
| strings | 三味线 Strings | 橙 | 3 |
| umbrella | 油纸伞 Umbrella | 蓝 | 3 |
| tea | 茶碗 Tea | 绿 | 4 |
| flowers | 花 Flowers | 粉 | 5 |

21 张道具牌：每种道具的张数等于对应艺伎的魅力值。道具牌面上的数字不参与任何结算（官方规则按**张数**比较），所以电子版不显示牌面数字，只显示道具与颜色。

## 规则实现

### 一轮的流程

1. **发牌**：洗匀 21 张道具牌，随机移除 1 张且双方都看不到；每人发 6 张手牌；剩余 8 张作为道具牌堆。
2. **行动**：从起始玩家开始轮流。每回合先从牌堆抽 1 张牌，再执行一个自己还没用过的行动，然后把该行动标记翻面。双方各行动 4 次后进入计分。
3. **计分与更新**：双方翻开各自的密约牌并放到对应艺伎面前；逐位比较两侧的道具牌**张数**，多的一方赢得该艺伎的欢心，平手或两侧都没有牌时欢心标记不动。计分后若有人达成胜利条件，游戏立即结束；否则收回全部道具牌（包括被移除的那张与取舍牌），欢心标记留在原位，行动标记翻回，**由另一位玩家**担任下一轮的起始玩家。

### 四个行动

| 行动 | 选牌 | 效果 |
| --- | --- | --- |
| 密约 Secret | 手牌 1 张 | 面朝下放在密约标记下，计分时翻开并计入自己这一侧。持有者随时可以查看。 |
| 取舍 Trade-off | 手牌 2 张 | 面朝下放在取舍标记下，本轮不计分。持有者随时可以查看。 |
| 赠予 Gift | 手牌 3 张 | 正面朝上展示，对手选 1 张放到自己一侧，其余 2 张归自己。 |
| 竞争 Competition | 手牌 4 张 | 正面朝上分成两组各 2 张，对手选一组放到自己一侧，另一组归自己。 |

四个行动每轮每人各用一次，顺序自选。手牌数量始终足够（6 张起，每回合 +1，四次共打出 10 张），牌堆 8 张正好被 8 个回合抽完。

### 胜利条件

- 赢得 **4 位**艺伎的欢心，或累计 **11 点以上**魅力值。
- 只有一方达成时，达成者获胜。
- 一方赢得 4 位艺伎而另一方达到 11 点以上时，**11 点的一方**获胜（官方规则书的例子）。

### 欢心标记

标记有三种位置：中间（无人）、某位玩家一侧。计分时只有严格多数才会移动标记，所以平手等于保住自己已有的欢心，这是跨轮的核心策略。

## 后端

`game/hanamikoji.py` 一个文件实现规则与 AI。

- 状态是纯嵌套 Dict：`turn_order`、`players[pid]`（`hand` / `table` / `secret` / `tradeoff` / `actions_used`）、`favor`、`deck`、`removed`、`pending`、`drawn`、`last_result`、`log`、`ready`、`revision` / `review_revision`、`phase`。
- `phase` 取值：`action`（当前玩家选行动）、`choose`（对手在赠予 / 竞争里做选择）、`round_end`（本轮结算，等待双方确认）、`final_review`（终局结算，等待双方确认）、`game_over`。
- 动作：
  - `act`：`action` ∈ 四个行动，`cards` 为手牌 id；竞争额外带 `groups`（两组各 2 张）。
  - `choose`：赠予选 1 张，竞争选 2 张（一组）。
  - `continue` / `confirm`：每轮结算 / 终局结算后各自确认，双方都确认才推进。
- 回合开始时由服务器自动抽牌（规则规定「先抽牌再行动」），`drawn` 记录抽到的牌，只有抽牌者能在视图里看到它的 id。
- `get_public_view` 只下发观看者自己的手牌、密约牌与取舍牌；对手的密约 / 取舍只给张数；被移除的牌与牌堆顺序不下发。卡牌 id 是随机十六进制，不含道具种类。
- 轮次结算在 `last_result` 里给出逐位艺伎的两侧张数、欢心归属、是否发生变化、双方艺伎数与魅力值，以及翻开的密约牌。
- 序列化用 `copy.deepcopy`。没有 `seed` 配置，随机性来自模块级 `random`。

## AI 设计

机器人只读取自己的授权视图（自己的手牌、自己的密约 / 取舍牌、公开的桌面与欢心标记），在 `game/hanamikoji.py` 内用「贪心估值 + 抽样模拟」做决策。

1. **估值** `_value(sim, pid)`：假设本轮此刻结束，逐位艺伎按「自己的张数（含自己的密约牌）vs 对手张数（含对手的密约牌）」判定欢心归属，平手沿用当前标记，然后

   `value = (我方魅力 − 对方魅力) + 1.6 × (我方艺伎数 − 对方艺伎数) + 9 × (goal(我) − goal(对方))`，其中 `goal(x) = max(魅力 / 11, 艺伎数 / 4)`。有人达成胜利条件时直接给 ±100 的胜负分，并按官方规则处理「4 艺伎 vs 11 点」。

2. **贪心行动** `_greedy(sim, pid)`：枚举该玩家所有未用行动与所有出牌组合（赠予 C(n,3)、竞争 C(n,4)×3 种分组），赠予 / 竞争里由对手按自己的估值挑走最好的一份，再对结果估值，加上「保留手牌潜力」（每种保留道具按边际收益 × 0.4）。行动顺序：自己所有选项先按这个即时分数排序，取前 K 个再做模拟。

3. **抽样模拟** `_play_out`：从「牌堆 + 对手手牌 + 对手密约 + 对手取舍 + 被移除牌」这个未知多重集合里抽样 S 份（对手手牌、牌堆顺序、对手已打出的密约牌），对每个候选行动把本轮剩余回合全部按贪心策略模拟到计分，取 S 份的平均估值，再加一个很小的随机扰动避免完全可预测。所有候选行动共用同一批抽样（共同随机数），否则抽样的运气会盖过行动之间的真实差距。

4. **对手做选择时**：把每个可选的牌 / 牌组都当作候选，用同样的模拟估值挑最高的。

5. 复杂度：每个贪心回合最多枚举约 170 个选项，单步决策实测平均约 15 ms、最慢不到 100 ms（`BOT_TOP_K = 6`、`BOT_SCENARIOS = 3`，并带 1.5 秒的时间上限）。不需要模型或额外依赖。
6. 强度：40 局对随机出牌约 85% 胜率，对只用第 2 步即时估值的版本约 62% 胜率。机器人只读自己的授权视图，测试里把对手手牌整体换掉后，同一种子下的出牌完全一致。

## 前端

`static/games/hanamikoji.html` / `.css` / `.js` / `_hints.js`。

- 布局自上而下：状态条 → 对手条（名字、手牌数、四个行动标记、密约 / 取舍暗牌）→ 七位艺伎（每列：对手张数 / 艺伎牌 / 自己张数，欢心标记在牌的上沿、中间或下沿）→ 赠予 / 竞争展示区 → 自己的四个行动标记 → 手牌 → 自己的密约 / 取舍牌 → 结算面板 → 可折叠的 History。
- 道具图标是七枚自绘 SVG（笛、扇、卷轴、三味线、油纸伞、茶碗、花），不依赖系统表情字体。
- 行动在牌面上完成：点选手牌 → 点对应的行动标记 → 手牌区蒙版上出现 Confirm / Cancel；竞争多一步「点两张作为第一组」。
- 轮到自己在赠予 / 竞争里做选择时：点展示区里的牌或牌组 → 蒙版上出现 Take / Cancel。
- 点空白处取消选择；没有 Clear Selection 按钮。
- 每轮结算与终局都暂停：结算面板列出逐位艺伎的两侧张数、欢心归属与变化、双方合计；所有玩家点 Next Round / Confirm results 后才继续，终局确认后才出现 Play Again。
- 轮到自己行动时给被 Hide 的 Room Control 加红色边框（`body.hm-needs-action`）。
- 结算阶段手牌已经打空，所以收起行动标记、手牌和暗牌区，只留结算表并自动滚到可见位置。
- 手机端按视口高度缩放艺伎牌、行动标记和手牌，320px 宽时手牌只显示图标，360px 以上显示道具名。
- Help（`obgCreateHelp`，中英双语、四个 tab）：三句基本规则加「怎么玩 / 四个行动 / 七位艺伎 / 怎么赢」四章，全部用短句和表格。界面按钮是英文，所以行动表里中文名和英文名并列（例如「取舍 Trade-off」）。
- Explain（`obgCreateExplain`）：每个板块、每张牌、每个行动标记各一两句，说明它是什么、现在是什么状态。
- Hint（`obgCreateHint` + `_hints.js`）：先说现在能做什么，再给最多三条不同行动的建议。每条只有两三句人话——谁拿到什么、哪位艺伎的欢心归谁——不再罗列双方总分。排序仍按即时估值加手牌潜力，先各取每个行动的最佳一条，再按分数排。

## 解释性决定

1. **首轮起始玩家随机。** 官方规则是「年纪较小的玩家先手」，线上无法判断年龄。
2. **回合开始自动抽牌。** 规则把抽牌写成回合的强制第一步，电子版由服务器在回合开始时自动执行，并在手牌上标出刚抽到的牌。
3. **竞争的四张牌全部明置。** 官方规则书写的是「正面朝上摆放并分成两组」，按此实现；个别零售页的教学文说只看得到每组最上面一张，与规则书不符，未采用。
4. **12 轮上限。** 官方规则下理论上存在「所有艺伎一直平手、欢心标记永不移动」的无限对局。实现里加了安全阀：第 12 轮结算后仍无人达成胜利条件时，按魅力值高者胜、再按艺伎数多者胜、仍相同则平局结束。这是官方规则之外唯一的新增规则。
5. **道具牌不显示牌面数字。** 官方道具牌印有 1…N 的数字，但结算只数张数，显示数字会误导。

## 测试与验收

- `tests/test_hanamikoji.py`：牌组构成、发牌、四个行动、选择权归属、逐位结算与标记保留、多轮换先手、两种胜利条件与「4 艺伎 vs 11 点」、隐私、非法动作原子性、重放保护、12 轮上限、机器人只用自己的视图、机器人对随机机器人胜率。
- `tests/hanamikoji_hints.cjs`：Hint 排序与文案。
- `tests/hanamikoji.browser.cjs`：无头 Chrome（CDP）覆盖 320 / 390 / 1024 / 1440 四档宽度、整局流程、Help / Explain / Hint、结算暂停与终局确认。

### 验收记录

- 修改文件：`game/hanamikoji.py`、`game/assets/hanamikoji/geishas.json`、`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`、`game/updated_at.json`、`app.py`、`static/games/hanamikoji.{html,css,js}`、`static/games/hanamikoji_hints.js`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`、`scripts/bgg_weight_scrape.py`、`tests/test_hanamikoji.py`、`tests/hanamikoji_hints.cjs`、`tests/hanamikoji.browser.cjs`、本文档。
- 检查宽度：320、390、1024、1440（无头 Chrome，CDP 驱动，截图在忽略目录 `tmp/hanamikoji/`）。四档都没有整页横向滚动、没有元素越出屏幕、没有文字溢出容器，艺伎列、手牌、行动标记互不重叠，棋盘、行动标记和手牌在同一屏内。
- 检查的交互：点选与取消选择、张数不对时的提示、行动确认蒙版与 Cancel、竞争的分组、赠予 / 竞争的 Take / Cancel、点空白处取消选择、被动元素的浮动提示与 3 秒自动消失、Help 的四个 tab 与中英切换、Explain、Hint、整局打到终局、每轮结算暂停、终局确认后 Play Again。
- 运行的检查：`python -m unittest tests.test_hanamikoji`（23 项）、`node tests/hanamikoji_hints.cjs`（15 项）、`node tests/hanamikoji.browser.cjs`（75 项）、`node scripts/smoke_load.cjs hanamikoji`、改动脚本的 `node --check`、`tests.test_ai_metadata` / `tests.test_game_dev_order` / `tests.test_frontend_style_assets` / `tests.test_help_contract` / `tests.test_game_catalog`、`git diff --check`。
- 完整套件 `python -m unittest`：6160 项、约 12.5 分钟，15 项失败、3 项跳过。失败全部在本次改动之外，单独重跑同样失败：`tests.test_ark_nova_integration` 5 项、`tests.test_ark_nova_maps` 1 项、`tests.test_bomb_busters_missions` 4 项、`tests.test_game_tags` 1 项、`tests.test_halli_galli` 4 项。
- 未检查项：实体 iOS / Android / Windows、两名真人联机与重连、观战视角的完整流程。

### Help 与 Hint 重写

第一版 Help 和 Hint 文字太长、术语太多，被要求重写。改动如下：

- 中文行动名改用官中「密约、取舍、赠予、竞争」，道具名改用「笛、扇子、卷轴、三味线、油纸伞、茶碗、花」。界面按钮是英文，所以中文说明里行动名和英文名并列。
- Help 缩成三句基本规则加四章短句：怎么玩（一轮四步）、四个行动（每条一句话）、七位艺伎（一张表）、怎么赢（三个要点）。
- Explain 每个元素压到一两句。
- Hint 只说三件事：现在能做什么、最多三条不同行动的建议、每条建议两三句人话（谁拿到什么、哪位艺伎的欢心归谁）。不再罗列双方总分和箭头符号。
- 验收：`tests/hanamikoji_hints.cjs` 16 项（含官中用词断言）、`tests/hanamikoji.browser.cjs` 82 项（含中文 Help / Hint 用词与 320px 下五个 tab 无横向溢出）、`tests.test_help_contract` 全部通过。
