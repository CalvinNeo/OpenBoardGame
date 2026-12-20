# Task 243: 喵星人的星期天（Cat's Sunday）

## 目标与范围

在 OpenBoardGame 中实现骰写游戏《喵星人的星期天》（`game_id` = `cat_sunday`，2–8 人）。BGG 上没有同名条目，同一套设计的恐龙主题版是 T-Rex's Holiday（boardgame/289916），权重沿用它的 2.20。

包含：

- 后端规则引擎 `game/cat_sunday.py`（单文件）与记录纸数据 `game/assets/cat_sunday/sheet.json`。
- 专用策略 AI（Select Game 中带 🤖 标记），能打完整局并驱动 Hint。
- 前端 `static/games/cat_sunday.{html,css,js}`：Help（中英双语、8 个 tab、流程段落内嵌 3 组带编号的截图）、Explain（点选具体元素）、Hint（💡，位于 Help 左侧）。
- 单元测试 `tests/test_cat_sunday.py`（27 项）、浏览器验收 `tests/cat_sunday.browser.cjs`（106 项检查）、Help 配图脚本 `scripts/gen_cat_sunday_help_figures.cjs`。

开局配置：Room Control 的 Room 区域有一张 Cat's Sunday 配置卡，只有一个开关「Naughty rule (random signboards)」，对应 `CONFIG_SCHEMA` 的 `naughty_signs`（布尔，默认关闭＝印刷招牌）。配置卡只在开局前显示，游戏开始后隐藏。`CONFIG_SCHEMA` 另接受可选的整数 `seed`（测试与复现用），不在 Room Control 中暴露；`room:state` 也会把 `seed` 从 `game_config` 里去掉。规则书没有写的其他变体不实现。

## 规则实现摘要

每个回合掷三颗骰子：持骰子玩家藏起一颗当调皮骰子，另外两颗公开。所有人先填公开骰，再把调皮骰子填进它指定的区域。记录纸共 52 格，分四个区域。

### 回合流程（阶段机）

| 阶段 | 谁行动 | 动作 | 说明 |
| --- | --- | --- | --- |
| `roll` | 持骰子玩家 | `choose_naughty` | 三颗骰子只对持骰子玩家可见，选一颗藏起来 |
| `public` | 所有人（同时） | `place` / `give_up` | 填两颗公开骰；有点心时必须先 `erase` 或 `decline_treat` |
| `designate` | 持骰子玩家 | `choose_zone` | 调皮骰子的点数出现在两个招牌上时出现（标准局只有 5 或 6），由持骰子玩家在对应房间之间二选一 |
| `naughty` | 所有人（同时） | `place` | 调皮骰子必须填进指定房间；指定房间没有空格的人自动跳过 |
| `round_review` | 所有人 | `next_round` | 列出本回合每个人填了什么，全员确认后骰子传给左手边玩家 |
| `final_review` | 所有人 | `confirm_end` | 触发结束的回合结束后进入，逐人逐项列出得分 |
| `game_over` | — | — | 全员确认后公布获胜者，出现 Play Again |

### 四个区域

- 叠叠区 🌸：四座猫塔（规则书叫游乐设施；叠叠屋 3 格 +0、爬梯 4 格 +2、猫屋 4 格 +🐟、猫爬架 5 格 ×2）。骰子可以填进任意空格，没有顺序。一个设施的未涂改格子全部是同一个数字才算完成，完成后得「数字 + 修正」的分数；猫屋完成时立刻得到一条点心。
- 车车区 🚂：三列车，每列六格，必须从左到右填且后面的数字更大（相等也不行）。填进 6 会把后面的格子全部杠掉、立刻得到一条点心，这列车不能再填。调皮骰子造成的违规会让这列车暂停，直到用点心涂掉违规数字。计分取最后一个符合规则的位置下面的分值：0、1、3、6、10、15。
- 罐罐区 🥫：三组罐罐，每组两罐共四格。必须从最左边一组开始填，一组四格全部填上（或被点心涂掉）后才能填右边一组；同一组内的四格没有先后顺序。四格总和是 14 时三组分别得 5、7、10 分，总和是 15 时得 2 分，被涂掉的格子不计入总和。
- 鲤鱼旗 🎏：六面旗，必须从左到右填且后面的数字更小。第 1、3、5 面旗下面是空格，旗子合规填入时这个空格记入本回合调皮骰子的点数作为分数；第 2、4、6 面下面是点心，合规填入就立刻得到一条。调皮骰子违规时，对应旗子的分数或点心作废并让鲤鱼旗暂停，直到用点心涂掉违规数字；已经作废的分数不会恢复。

### 点心 🐟

得到后必须立刻用掉（可以放弃但不能留到以后）。它用来涂掉一个已经填好的数字，每个设施整局只能被涂一次（每个叠叠区设施、每列车、每组罐罐、每面旗各一次）。被 6 收尾的车不能再涂改。

### 结束条件与胜负

公开骰子阶段里，只要有人有一颗公开骰子没有合法空格，他就只能放弃这一颗；这一回合的调皮骰子阶段照常进行完，然后游戏结束并计分。调皮骰子自己填不下不会让游戏结束。四个区域的分数相加，总分最高者获胜；同分时共享胜利。

## 规则书核对

规则书核对在 2026-12-19 完成，素材是项目里留存的中文版规则书（`tmp/cat_sunday_rules/p2.jpg` 回合流程、点心功能与变体，`p3.jpg` 四个房间规则与结束条件，`p19.jpg` 计分示例）和记录纸实物照 `p5.jpg`。第三方帖子的说法与官方规则书矛盾时不采用（例如有帖子称只有持骰子玩家能填调皮骰子，规则书写的是全部玩家填指定房间）。

与规则书一致、已确认的点：

1. 调皮骰子与房间的对应关系：标准招牌是 1·2 → 叠叠区，3·4 → 车车区，5·6 → 持骰子玩家在罐罐区和鲤鱼旗之间二选一（数据在 `sheet.json` 的 `signboards`；标准局固定，开了调皮规则则开局重掷）。
2. 调皮骰子由所有玩家填进指定房间；指定房间没有空格的人跳过，不触发结束。结束条件是公开骰阶段有人无法合理填入，该回合结束后计分。
3. 记录纸对所有人公开，服务端只隐藏 `roll` 阶段的三颗骰子（只给持骰子玩家）和公开前的调皮骰子。
4. 点心（🐟）立即使用，可放弃不可保留，只能涂已有数字，每个设施整局一次，被 6 收尾的车不能再涂。
5. 鲤鱼旗下方空格记的是「本回合调皮骰子的点数」，包括用公开骰合规填入的旗子（在该回合调皮骰子公开时统一写入）。
6. 计分：规则书计分示例（`p19.jpg`）的四区得分是叠叠区 15、车车区 21、罐罐区 9、鲤鱼旗 4，总分 49。`score_sheet` 对同一张记录纸给出完全相同的分数，作为回归用例 `test_official_scoring_example_totals_49`。

核对后做的修正：

- 罐罐区的填写顺序。原实现是「组内先填满左罐再填右罐，三组可以同时填」；规则书写的是「罐罐必须从最左边开始填入数字，完成一个才能继续往右边的罐罐填入数字」，记录纸上的箭头也只画在组与组之间。现在改为：只能填最左边那组尚未填满的空格，同一组的四格没有先后顺序，一组填满（或被点心涂满）后下一组才打开。
- 中文术语对齐规则书：「点心」（原「小鱼干」，图标仍是 🐟）、「持骰子玩家」、「指定房间」。叠叠区的四个设施规则书没有专名，沿用按图面取的叠叠屋 / 爬梯 / 猫屋 / 猫爬架，Help 里同时写明规则书称「猫塔／游乐设施」。

### 调皮规则（开局配置项 `naughty_signs`）

规则书 `p2.jpg` 末段的原文大意是：游戏开始前，从招牌 1 开始掷骰，把招牌上的房间号替换掉，直到招牌数字互不重复；玩家可以约定全桌统一掷一次，也可以各自掷各自的。

这段原文有三处歧义，外部资料没能消除（官方英文规则 PDF 需要登录才能下载，BGG Rules 论坛只有 5 个帖子且没有变体讨论）：

1. 记录纸实物（`p5.jpg`）上是 4 个招牌、每个招牌 2 个灰色数字位（1·2 / 3·4 / 5·6 / 5·6），一共 8 个位置，而骰子只有 1–6，「互不重复」不可能按字面实现。
2. 没有写同一个招牌的两个数字位是都重掷，还是只重掷其中一位。
3. 没有写重复数字该怎么处理。

采用的解读（实现假设，不是规则书原文）：

- 4 个招牌的 8 个数字位全部重掷。
- 重掷要满足三条约束：同一招牌的两个数字不重复；1–6 每个点数至少出现一次；每个点数最多出现两次（所以恰好有两个点数各出现两次）。这样每个点数都能查到房间，调皮骰子不会因为查不到招牌而失效。
- 同一点数出现在两个招牌上时，沿用标准局的处理：由持骰子玩家在对应房间之间二选一（标准局里 5、6 就是这样在罐罐区和鲤鱼旗之间选的）。
- 只实现「全桌统一掷一次」：调皮骰子的指定房间是公开信息，如果每人一套招牌，同一回合会出现不同的指定房间。规则书允许各自掷，这里没有做。

行为细节：

- 开关关闭（默认）时使用印刷招牌 1·2 / 3·4 / 5·6 / 5·6。
- 开关打开时，`init_game` 用 `seed`（没有 seed 就用随机数）生成招牌并存进 `state["signboards"]`，再由它推导 `state["signs"]`（点数 → 房间列表）。同一 seed 得到同一套招牌，方便测试和复现。
- Play Again（`room:reopen`）会去掉 `seed` 重新掷，所以再开一局会得到新的招牌；同一局内招牌不变。
- 旧存档没有 `signboards` / `signs` 字段时，`_ensure_signs` 回退到印刷招牌。
- 视图向客户端下发 `naughty_signs` 和 `signboards`。记录纸区域角的招牌数字与提示气泡跟着这一局的数据走，骰子区的指定房间由服务端的 `signs` 决定；变体局的骰子区显示「Signs / 随机招牌」徽标，Help 和 Explain 说明这条规则。

## 后端架构

- 状态：`players[pid]` 保存记录纸（`pink` / `green` / `yellow` / `blue`、`pending_treats`、`erased`、`rewarded`）；顶层保存 `signboards`、`signs`（本局招牌与点数 → 房间映射）、`stage`、`step`、`holder`、`dice`、`naughty_index`、`public_dice`、`naughty_die`、`zone`、`zone_options`、`public_done`、`naughty_done`、`end_triggered`、`end_reason`、`ready`、`round_log`、`last_round_log`、`winners`、`game_over`。
- 动作（`ACTION_SCHEMA`）：`choose_naughty`、`place`、`give_up`、`choose_zone`、`erase`、`decline_treat`、`next_round`、`confirm_end`。每个动作都带 `step`，服务端用它拒绝过期的操作。
- 校验：`apply_action` 先校验 schema 和 `get_legal_actions`，再由 `legal_cells` / `erase_targets` 判断具体格子是否合法；调皮骰子用 `forced=True`，可以破坏车和旗的顺序，但必须落在指定房间的下一个空格。
- 视图：`get_public_view` 给每个玩家返回完整视图，包含所有人的记录纸、逐项得分（`breakdown`）、自己的合法目标格（`targets`）、可放弃的骰子（`give_ups`）、可涂改的格子（`erase_targets`）和服务端生成的 Hint。
- 存档：`serialize` / `deserialize` 用深拷贝，状态里没有需要脱敏后再落盘的内容。
- `app.py` 接线：`seed` 不下发给客户端；bot 动作广播只带 `type`；`cat_sunday` 加入「全员确认后才进入 game_over」与「全员确认后才能 room:reopen」两个白名单；`room:start` 把本局 config（含 `naughty_signs`）写回 `room.game_config` 供 `room:state` 回显，`room:reopen` 去掉 `seed` 让 Play Again 重新掷招牌。

## AI 设计

AI 与 Hint 共用同一套规划器，全部是确定性搜索加上基于种子的微小噪声（让同局面下的 bot 不至于走出完全一样的记录纸）。

- `sheet_value(sheet)`：启发式估值。等于当前总分 + 1.5 × 待用点心 + 各区域的「进度分」：叠叠区按设施里相同数字的占比给 0.3 × 完成分，车车区给未暂停列当前位置分值的 0.12 倍，罐罐区在剩余空格还能凑到 14（或 15）时给 0.35 × 目标分（15 分给 0.12 × 2），鲤鱼旗给未填旗子的期望分（空格位置 0.25 × 3.5，点心位置 0.8）。
- `plan_public`：对两颗待填的公开骰做顺序枚举。每一步只在 `sheet_value` 排名最高的 8 个合法格里展开，穷举「先填哪颗、后填哪颗」，同时比较两种顺序，避免第一颗把第二颗挤到无格可填。没有合法格的骰子进入 `give_ups`，每个放弃扣 2.0 分估值。
- `plan_forced`：调皮骰子在指定房间内的候选格，按 `sheet_value` 排序取前 3 个。
- `best_erase`：对每个可涂改的格子试涂一次，只有当估值提升超过 0.2 时才用点心，否则放弃。
- `choose_naughty` / `choose_zone`：枚举「藏哪颗骰子 × 指定哪个区域」的组合。每一组合先用 `plan_public` 模拟所有人填完公开骰，再算自己被强制填调皮骰子后的价值（`mine`）和其他玩家因此损失的合计（`harm`），按 `mine + 0.8 × harm` 选最高。也就是既不让自己难受，也尽量把对手逼进死角。
- `bot_move`：按合法动作分派到上面的规划器；公开阶段优先按计划填格，没有格可填时放弃，调皮骰子阶段填排名第一的格子。
- Hint：`_build_hint` 用同一套规划器生成标题、一句总结和排序后的建议（每条都带理由），随视图一起下发，前端只负责双语展示。

## 前端实现

- 布局：桌面上方是回合数、状态文字和骰子区，左侧是自己的记录纸，右侧是其他玩家记录纸的切换面板（点名字切换）；手机上单列堆叠，头部一行放下标题（超长省略）、Reconnect、💡 Hint、? Help。
- 骰子区：`roll` 阶段只有持骰子玩家看得到三颗骰子并能点选；之后显示公开的两颗和调皮骰子（公开前是问号），以及指定房间。
- 原地确认：点一个合法格（蓝色虚线）会在该格上盖一层半透明蒙版，里面是 Write N 和 Cancel；点周围空白或按 Esc 取消。没有 Clear Selection 按钮。
- 状态更新时保留仍然合法的选区（`keepSelection`），bot 同时行动不会冲掉玩家刚点开的蒙版。
- 轮末暂停：`round_review` 面板按玩家列出本回合填了什么，每个人都要点 Next Round 才进入下一回合。
- 终局：`final_review` / `game_over` 面板逐人逐项列出「填了什么 / 判定结果 / 分数」共 16 行，可点开任意玩家；全员确认后才出现 Play Again（发 `room:reopen` 沿用原座位重开）。
- Help：8 个 tab（基本规则、流程、叠叠区、车车区、罐罐与鲤鱼旗、点心、计分、技巧），中英切换；流程 tab 内嵌 3 组编号截图（牌桌全貌桌面版 + 手机上下两屏、原地确认蒙版、终局计分面板），图只带数字，图注在代码里双语维护。
- Explain：`data-cs-explain` 标在骰子区、记录纸、四个区域、其他玩家面板和各按钮上，点 Explain 再点选元素即可看解释，不会触发任何落子。
- 提示气泡：区域角标等非交互图标桌面端 hover、手机端点击显示，3 秒自动消失。
- 开局配置：Room Control 的 Room 区域有 `catSundayConfigBox` 配置卡（一个「Naughty rule」复选框 + 英文说明），游戏开始后隐藏；`static/games/shared.js` 的 `emitRoomStart` 收集 `getCatSundayConfig()` 并随 `room:start` 发出，`room:state` 到达时用 `updateCatSundayConfigUI` 回显。
- 招牌显示：记录纸四个区域角的招牌数字和提示气泡用本局下发的 `signboards`；变体局的骰子区显示「Signs / 随机招牌」徽标；Help 的 tips 和 Explain 的招牌词条都说明了调皮规则。
- 版本：游戏脚本、样式、模板都注册在 `static/game_assets.js` 的 `GAME_ASSETS` 里并带 `?v=`；改动后同步升级 `static/index.html` 里的加载器版本号（改了 `shared.js` / `room.js` 也要升它们在 `static/index.html` 里的版本）。

## 接线清单

- `game/cat_sunday.py`、`game/assets/cat_sunday/sheet.json`
- `game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`（`python3 scripts/gen_dev_order.py`）、`game/updated_at.json`
- `app.py`（seed 脱敏、bot 动作广播、confirmed_end、reopen）
- `static/games/cat_sunday.{html,css,js}`、`static/assets/cat_sunday/help_*.png`（5 张编号配图）
- `static/game_assets.js`（`cat_sunday` 条目）、`static/index.html`（头部按钮容器、面板占位、Room 区域的 `catSundayConfigBox`、加载器版本）、`static/app.js`（`renderGameState` 分发）、`static/room.js`（`GAME_WEIGHT`、配置卡刷新）、`static/games/shared.js`（`emitRoomStart` 收集配置、`renderRoomState` 回显）
- `scripts/bgg_weight_scrape.py`（BGG 链接）、`scripts/gen_cat_sunday_help_figures.cjs`
- `tests/test_cat_sunday.py`、`tests/test_room_session.py`（开局配置写回与 Play Again 重掷）、`tests/cat_sunday.browser.cjs`

## 测试与验收

- `python3 -m unittest tests.test_cat_sunday`：27 项，覆盖规则（含规则书计分示例与罐罐组顺序）、计分、隐私视图、存档往返、2–8 人开局、bot 整局，以及招牌数据一致性、调皮规则重掷约束、同 seed 可复现、变体视图标记、按重掷招牌指定房间。
- `python3 -m unittest tests.test_cat_sunday tests.test_game_dev_order tests.test_ai_metadata tests.test_game_updated_at tests.test_frontend_style_assets tests.test_help_contract tests.test_room_session`：111 项通过（6 项 skipped）。其中 `tests.test_room_session` 58 项，含「开局配置写回 room:state」与「Play Again 重新掷招牌」2 项。
- `node --check static/games/cat_sunday.js`、`node scripts/smoke_load.cjs cat_sunday`：通过。
- `ROOM_TEST_URL=... node tests/cat_sunday.browser.cjs`：106 项检查全部通过，覆盖 320 / 390 / 1024 / 1440 四种宽度（无横向滚动、无越界、区域与格子不重叠、头部按钮同一行）、原地确认蒙版、点空白取消、切换他人记录纸、Help 双语与配图、Explain、Hint、提示气泡 3 秒消失、掷骰可见性、轮末暂停、终局计分 16 行、Play Again、标准局保持印刷招牌、Help 说明调皮规则，以及变体局全流程（Room Control 配置卡可见且四个宽度都不溢出、开关进入开局载荷、招牌被重掷且可玩、记录纸显示新招牌、骰子区徽标、room:state 回显、开局后配置卡隐藏）。

## 已知限制与待确认

- 规则书已对照核对（见上面「规则书核对」）。「调皮规则」已实现为开局配置项，但规则书原文有歧义，采用的解读是实现假设（每个招牌两位都重掷、同招牌不重复、1–6 全覆盖、每个点数最多两次、重复点数由持骰子玩家二选一、全桌统一一套招牌），不是规则书原文；「各自掷各自的招牌」没有实现。
- 规则书没有写玩家人数上限和同分处理；人数沿用 2–8 人，同分共享胜利。
- 浏览器验收用无头 Chrome 驱动一名真人加两个 bot；多真人同屏、真实触摸设备和断线重连没有单独验收。
- BGG 权重取自 T-Rex's Holiday（5 人评分，2.20），票数很少，仅供参考。
