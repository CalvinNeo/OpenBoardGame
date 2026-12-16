# Task 211: 小丑牌 Balatro

## 实现范围

单人扑克构筑闯关的 **Core edition**。不是商业游戏的完整复刻，不使用商业图片、字体、音效或 UI 素材。游戏名为 `Balatro · 小丑牌`，标识为 `balatro`。

包含两种起始牌组、标准 52 张扑克牌、9 种牌型、24 种小丑、9 种 Boss、行星升级、商店、利息、8 个底注共 24 场盲注、逐手计分明细、结算暂停、终局确认、机器人、存档和重连。

**未包含**跳过盲注和标签、塔罗、幻灵、增强牌、蜡封、特殊版本、补充包、优惠券、收藏解锁、额外牌组、多赌注难度及无尽模式。商店供应和行星使用方式是本版明确简化，不应把此实现称为完整版 Balatro。上述范围在大厅、配置标题和双语 Help 的 Edition 章节公开。

这是电子游戏核心机制的本地实现，没有采用桌游改编版的 BGG 条目。权重取自 BGG 的电子游戏条目 `https://boardgamegeek.com/videogame/412996/balatro`（`averageweight` 2.6667，6 票，2026-12-16 抓取），`GAME_WEIGHT.balatro = 2.67`；样本很小，不把同名桌游的平均权重冒充本游戏数据。

## 规则

### 准备与盲注

- 人数严格为 1。所有决策、预览都检查本人身份。
- 仅在 Room Control 的 Room 区域选择起始牌组。红牌组每场额外 1 次弃牌，蓝牌组每场额外 1 次出牌。开局后隐藏配置。
- 初始金钱 4，普通盲注 8 张手牌、4 次出牌、3 次弃牌。
- 每个底注依次为小盲注、大盲注、Boss。小盲注目标依次是 300、800、2000、5000、11000、20000、35000、50000，大盲注为 1.5 倍，通常 Boss 为 2 倍。
- 每场从全部 52 张牌重新洗牌。出牌或弃牌后补至手牌上限，牌库耗尽时不回收弃牌。
- 一次出牌或弃牌选择 1–5 张。出牌后立即检测过关，达到目标不必耗尽所有出牌。
- 同一底注的 Boss 提前公开。后续底注 Boss 和牌库顺序不公开。

### 扑克牌型和计分

牌型依次为高牌、对子、两对、三条、顺子、同花、葫芦、四条、同花顺。

- 高牌只计最大一张，对子、两对、三条、四条只计组成牌型的牌，其他牌型计全部五张。
- A2345 和 10JQKA 都是顺子，QKA23 不是，四张连续不构成顺子。
- 卡牌筹码为点数，J/Q/K 为 10，A 为 11。
- 从牌型等级对应的基础筹码、倍率开始，按选牌顺序结算计分卡的筹码和卡牌触发奖励，再从左到右结算独立小丑效果，最终得分为筹码 × 倍率。
- 失效牌仍组成牌型，但不提供卡牌筹码和卡牌触发。弃掉的杂牌不触发奖励。
- `score_hand` 和 `preview_action` 都不修改状态。预览携带序号，忽略切房或改变选择后迟到的响应。
- 本局每种牌型的等级、基础筹码/倍率和使用次数可在折叠参考表查看。每手保留卡牌、总分及逐步累积值。

### 小丑

最多 5 张，不出现重复购买。卡面价格、效果和图标分区，卡片点击后在原地提供出售、左移、右移与取消。

24 种为 Joker、Greedy、Lusty、Wrathful、Gluttonous、Jolly、Zany、Mad、Crazy、Droll、Sly、Wily、Clever、Devious、Crafty、Half、Banner、Mystic Summit、Abstract、Blackboard、Fibonacci、Even Steven、Odd Todd、Ride the Bus。

具体数值、中英文完整说明在 `game/assets/balatro/catalog.json`，Help 根据同一份服务端数据生成全部效果列表。Fibonacci、花色和奇偶奖励只针对有效计分卡。Ride the Bus 在不含计分人头牌时加 1，出现有效计分人头牌时在本手计分前归零。Blackboard 检查出牌后、补牌前剩余手牌，空手也满足全黑条件。

### Boss

- Club/Goad/Head/Window：对应花色失效。
- Water：没有弃牌次数。
- Needle：仅一次出牌，目标降为小盲注。
- Manacle：手牌上限减 1。
- Psychic：必须出 5 张，客户端和服务端都阻止不足五张的出牌，不浪费次数。如果牌库耗尽且再也组不出五张，立即进入失败结算，避免卡死。这是明确的交互改编。
- Wall：目标为小盲注 4 倍。

### 收入、商店与结算

- 过关收入为盲注奖励（3/4/5）、每次剩余出牌 1 元和利息。
- 利息按结算前持有的钱计算，每 5 元得 1 元，上限 5 元。失败不给收入。
- 每场结束停在结算，保留本手和收入明细。本人点击 Open Shop 后才进入商店。
- 商店固定两张未持有的小丑和一张随机行星。行星 3 元，立即让对应牌型升一级。没有消耗品库存。
- 点商品后原地确认购买，不足钱或小丑满额时禁止确认。出售所得为原价一半向下取整，最低 1 元。
- 刷新起价 5 元，同店每次加 1，下一商店恢复 5 元。
- Next Blind 直接离店，Select Blind 开始下一盲注，不追加确认弹窗。
- 失败或第 8 底注 Boss 过关进入 `end_review`，展示分数、过关数、最佳一手、金钱、收入和逐场历史。本人确认后才将 `game_over` 置为真，再显示 Play Again。重玩保留身份、姓名和牌组配置。

## 架构与资源

- `game/balatro.py`：牌型评估、计分、生命周期、服务器校验、私有视图、预览、AI 和序列化，均集中在一个后端文件。
- `game/assets/balatro/catalog.json`：牌型、升级幅度、小丑、Boss 与目标数值。
- `static/games/balatro.html`：header/config/panel 的懒加载模板。
- `static/games/balatro.css`：独立主题与响应式样式，不修改公共 CSS。
- `static/games/balatro.js`：IIFE 私有状态，只导出带前缀的配置、渲染及 header 钩子。
- 注册与接线：`game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`、`static/games/shared.js`。
- 首页只留空挂载点。HTML 和 CSS 先加载，JS 后初始化，并同步已有 room/game state。更新清单和对应首页版本。
- JSON 存档完整保留手牌、牌库、商店、等级、计数器和流程。公共视图不泄露牌库顺序、未来 Boss 或旁观者手牌。
- 不增加依赖，不需要模型、翻译模型或外部服务。

## 机器人

枚举当前手牌所有 1–5 张组合，通过实际计分函数选择最高即时得分。若低于剩余目标的平均每手需求且可弃牌，保留最佳组合中的计分牌，换掉其余最多五张。商店优先购买可负担的小丑或常用牌型行星，无合适商品直接继续。只查看自己手牌和已公开信息，不查看牌库顺序。

这是针对游戏的组合评估策略，已加入 `STRATEGIC_AI_GAME_IDS`，目录显示机器人标记。不是强度保证，也没有对全 8 底注胜率作承诺。

## UI 验收记录（2026-12-01）

### 已验证

- Chrome headless 实际浏览器，320/390/1024/1440px，1000px 视窗高度，检查盲注选择、出牌、满五张小丑、商店、普通结算、终局和中英文 Help 的全部章节。
- 自动检查页面横向溢出、可见元素溢出、手牌/小丑/商店/统计/按钮间重叠，以及 Help/Reconnect 同行。截图保存在忽略目录 `tmp/balatro-ui/`，不进入补丁。
- 手工目视复核手机和桌面截图。游戏主体直接使用 Game 外层主题，不再套一层桌面面板。手机小丑压缩成五列，详细效果在选中后原地展开，手牌四列两行，不用狭小的内部滚动窗口。
- 实际 Socket.IO 开房、蓝牌组 Start 载荷、选盲注、选牌、服务端预览、出牌、弃牌、刷新重连。
- Rank/Suit 排序保留选择，Escape 清除选择并关闭对话框，滚动手势不选牌，触摸状态提示 3 秒消失。
- Disabled Play 的 Explain 可打开且不触发出牌，商店 Explain 显示当前商品具体效果，进入其他游戏隐藏配置和 header。
- 商店原地购买/取消、满槽购买禁用、小丑排序载荷、终局确认和重玩载荷。完整规则流程另有 Python 集成回归。
- 使用共享双语 Help/Explain，固定章节标签、紧凑标题栏，非游戏 UI 为英文。未使用商业素材。
- `tests/test_balatro.py` 的 31 项测试覆盖规则、Boss、全部小丑分值、商店、非法操作原子性、预览隐私、完整 24 场生命周期、逐轮/终局暂停、机器人、JSON 和真实房间存档及 Socket.IO 集成。

### 验证命令与限制

- `python3 -m unittest tests.test_balatro tests.test_frontend_style_assets tests.test_help_contract tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata`：54 项通过（游戏自身 31 项）。
- `node --check static/games/balatro.js`、公共接线 JS 语法检查、`node scripts/smoke_load.cjs balatro` 和 `git diff --check`。
- `ROOM_TEST_URL=http://127.0.0.1:8778 PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core node tests/balatro.browser.cjs`。
- 测试服务将运行存档指向 `tmp/balatro-ui/data`，不改现有 `.data`。
- 公共 `tests.test_game_tags` 发现工作区既有 `marrakech` 缺少标签，不属于本次游戏，未顺手修改。
- 公共 `tests/game_assets.browser.cjs` 在首页脚本清单断言处失败，因为它仍只允许 `shared.js`，而现有首页已经加载 `shared_help.js` 与 `shared_effects.js`。未为本次功能修改无关基线。
- 全量 Python 回归完成：`python3 -m unittest discover`，5349 项，15 项失败，耗时约 12 分钟。失败分布为 Ark Nova integration 5 项、Ark Nova map5a 1 项、Bomb Busters mission 45 及组合数量 4 项、Marrakech 缺标签 1 项、Halli Galli 4 项。失败均在本次未修改的游戏规则、数据或既有前端契约，未修改无关功能。全量回归启动时游戏自身为 27 项，随后补入的 4 项边界/数值/存档回归均在最终 54 项定向检查中通过。
- 未在 iOS Safari、Windows 或实体触摸设备运行，未做完整 8 底注人工实玩或机器人胜率测试。
- **DEV_GUIDE 合规声明**：已针对适用规范实现并完成上述四档布局与交互检查，但公共基线仍有失败以及未覆盖的平台，不宣称全仓零例外或所有验证均通过。

## 2026-12-06 小丑持有区空态说明

- 原 `Your next combination starts in the shop` 是没有持有小丑时的固定占位，并非组合预览或资源加载。它没有说明展示对象与获取时机，且大块虚线框容易让玩家误认为内容未加载。
- 持有区标题改为 `Your Jokers`，无小丑时显示紧凑的 `No Jokers owned`，分别在出牌、过关结算、商店与终局提示下一步。没有小丑时隐藏没有意义的 `Left → right` 顺序标记，不渲染空卡槽大框。
- 过关按钮由 `Next Round` 改为 `Open Shop`，仍发送原 `next_round` 行动，保留轮末暂停，不改变规则、收入或商店开启条件。双语 Help 和 Explain 同步说明“这是已持有的小丑，不是扑克牌型预览”，买入后立即展示，售空后恢复提示。
- 修改文件：`static/games/balatro.html`、`static/games/balatro.css`、`static/games/balatro.js`、`static/game_assets.js`、`static/index.html`、`tests/balatro.browser.cjs`、本文件。资源版本升级为 v2，首页加载器随之升级；保留共享文件中其他游戏正在进行的改动。
- 验收：Chrome 320/390/1024/1440px 检查无小丑与满持有的出牌、商店、普通结算和终局，中英文 Help、Explain、排序、购买载荷与展示、售空恢复、Escape、触摸、刷新重连和切房返回。空态四档截图目视复核，检查无横向溢出或牌面重叠，Help/Reconnect 同行。截图在忽略目录 `tmp/balatro-ui/empty-*.png`。
- 检查：前端样式与 Help 合约 13 项，`node --check`、`smoke_load balatro`、Balatro 浏览器回归与 `git diff --check`。UI-only 不运行游戏逻辑或全量套件。
- 本次修改适用的 DEV_GUIDE 布局与交互要求通过。未实测实体 iOS/Android/Windows，不代表全部游戏验收完成；未提交或部署，不修改线上服务。

## 2026-12-06 商店效果中英同显

- Shop 商品卡直接分行显示中文与英文效果，无需进入 Help 或切换语言。24 种小丑复用目录中的 `text_zh` / `en`，9 种行星显示对应牌型、筹码与倍率升级量、当前等级到下一级。使用语言标签并转义文字，价格与效果保持分区，购买/取消等非游戏 UI 继续为英文。
- 修改文件：`static/games/balatro.js`、`static/game_assets.js`、`static/index.html`、`tests/balatro.browser.cjs`、本文件。脚本版本升至 v3，同步首页清单缓存版本；无后端、规则或购买流程变更，保留工作区其他改动。
- Chrome 桌面 / 触摸上下文检查 320、390、1024、1440px，逐批覆盖全部 33 种商品的双语文本、行星等级 3 → 4 和无溢出/重叠，人工复核四档截图（包括较长的小丑效果和行星效果）。沿用原响应式网格，无需新增样式。截图在忽略目录 `tmp/balatro-ui/bilingual-shop-*.png`。
- 检查：13 项前端样式 / Help 合约、脚本语法、`smoke_load balatro`、Balatro 浏览器回归与本次文件的 `git diff --check`。浏览器另验证小丑/行星中英文 Explain 和价格、原地购买/取消、满槽禁用、Help、Escape、触摸、排序和刷新重连。UI-only 不运行游戏逻辑或全量测试。
- 本次适用的 DEV_GUIDE 布局与交互验收通过，无新增 UI 例外。收尾时全仓差异检查发现并发改动的 `static/games/cv_life.js:199` 存在末尾多余空行，未修改无关文件。未实测实体 iOS / Android / Windows，不代表全项目验收；未提交或部署。
