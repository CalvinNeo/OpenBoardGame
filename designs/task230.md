# Task 230: 卡坦岛（Catan）

## 目标与范围

在 OpenBoardGame 中实现 Klaus Teuber 的经典桌游《Catan》（卡坦岛）3–4 人基础版：后端规则与机器人、前端界面、Help / Explain / Hint、轮末暂停、终局确认与 Play Again、完整接线、单元测试与浏览器验收。

范围之外：5–6 人扩展、扩展包、友好强盗（Friendly Robber）变体、可变地图编辑器。

## 规则来源

- Klaus Teuber，《Catan》基础版说明书（1995，Kosmos / Mayfair）。
- BGG 条目：<https://boardgamegeek.com/boardgame/13/catan>。2026-12-15 用 `scripts/bgg_weight_scrape.py` 实测 averageweight = 2.2791，按仓库约定取 2.28 写入 `static/room.js` 的 `GAME_WEIGHT`。

## 数据（`game/assets/catan/rules.json`）

| 项目 | 数值 |
|---|---|
| 地形 | 森林 ×4（木材）、丘陵 ×3（砖块）、牧场 ×4（羊毛）、农田 ×4（小麦）、山脉 ×3（矿石）、沙漠 ×1（不产出，开局强盗在此） |
| 数字圆片 | 2、3、3、4、4、5、5、6、6、8、8、9、9、10、10、11、11、12（沙漠无圆片） |
| 港口 | 9 个：3:1 ×4，2:1 砖 / 木材 / 羊毛 / 小麦 / 矿石 各 1 |
| 银行 | 每种资源 19 张 |
| 发展卡堆 | 25 张：骑士 14、胜利点 5、道路建设 2、丰收之年 2、垄断 2 |
| 建筑上限 | 道路 15、村庄 5、城市 4 |
| 建造成本 | 路 = 砖 1 + 木 1；村庄 = 砖 1 + 木 1 + 羊毛 1 + 麦 1；城市 = 麦 2 + 矿 3；发展卡 = 羊毛 1 + 麦 1 + 矿 1 |
| 其他 | 胜利 10 分、手牌上限 7（掷出 7 时超过 7 张的人弃一半）、最长道路至少 5 段、最大骑士团至少 3 张 |

岛屿拓扑由 19 个六边形中心推导：54 个交点、72 条边、9 个港口，交点与边的编号由 `game/catan.py` 的 `_build_topology` 生成，不手写坐标。地图布局有 `random`（默认，地形与圆片洗混，港口随机分配到 9 个海岸位）和 `beginner`（官方固定开局图）两种，由后端配置 `layout` 选择。

## 规则实现

### 开局

- 蛇形摆子：按座位正序放一轮村庄 + 路，再按倒序放一轮（`setup.order = turn_order + turn_order[::-1]`）。
- 第二座村庄放下时，立即获得它相邻每块有产出地形各 1 张资源。
- 距离规则（相邻交点不能有建筑）从开局到终局一直生效。
- 开局路必须接在刚放下的村庄上。

### 回合

1. 掷骰子：数字相同的地块产出；强盗压住的地块不产出；村庄拿 1 张，城市拿 2 张。
2. 掷出 7：手牌超过 7 张的玩家各弃一半（向下取整）；然后掷骰者把强盗移到另一块地，并从相邻有建筑的对手手里随机偷 1 张（无人可偷则跳过）。
3. 主阶段可以任意组合：建路、建村庄、升级城市、买 / 打发展卡、银行 / 港口兑换、向其他玩家提议交易。
4. 结束回合。

### 建造与道路

- 道路必须接在自己已有的道路或建筑旁；对手的建筑会截断连通。
- 村庄必须建在自己道路的末端，且满足距离规则。
- 城市把已有村庄升级，村庄棋子回到供应堆。
- 建筑数量受每人上限约束。

### 发展卡

- 每回合最多打出 1 张；刚买到的牌当回合不能打。
- 骑士：移动强盗并偷 1 张；可以在掷骰子之前打出。
- 道路建设：免费修 2 段路（可以提前结束）。
- 丰收之年：从银行拿任意 2 张（银行没货的种类不能选）。
- 垄断：指定一种资源，其他所有人把该资源全部交出。
- 胜利点：不打出，自动计 1 分，对其他人隐藏。

### 港口与银行兑换

- 无港口 4:1；3:1 港口任意资源 3 张换 1 张；2:1 港口对应资源 2 张换 1 张。
- 银行里某种资源为 0 时不能换入。

### 玩家交易

- 只有当前回合玩家可以发起：给出资源组合（`give_bundle`）与想要资源组合（`want_bundle`）。
- 其他玩家各自选择接受或拒绝；提议者从已接受的玩家中选一人成交，或随时撤回（Withdraw）。
- 成交时双方资源必须仍然足够，否则拒绝成交。

### 最长道路与最大骑士团

- 最长道路：对自己的道路做 DFS 求最长简单路径，途中遇到对手建筑即截断；至少 5 段且严格超过当前持有者才易主，并列时原持有者保留；值 2 分。
- 最大骑士团：至少打出 3 张骑士且严格多于当前持有者才易主，并列时保留；值 2 分。

### 终局

当前回合玩家在自己回合内达到 10 分立刻获胜（`_check_win` 只检查当前玩家）。获胜后进入 `final_review`：显示每个人的得分来源（村庄、城市、胜利点卡、最长道路、最大骑士团），此时公开所有人的胜利点卡；所有人点 Confirm result 后才标记 `game_over` 并开放 Play Again。

## 规则取舍与解释性决定

1. **轮末暂停按「一整轮」实现**：每位玩家各行动一次算一轮，轮末进入 `round_review`，面板列出本轮发生的事，所有人点 Next Round 后才进入下一轮。单个回合结束不暂停，否则 3–4 人局会过于碎片化。
2. **终局先确认再置 `game_over`**：`app.py` 的机器人循环在 `state["game_over"]` 为真后不再行动。如果直接置 `game_over`，机器人永远不会确认，Play Again 永远出不来。因此先进入 `final_review`，全部确认后才置 `game_over`（与 castle_combo / azul_sintra 的做法一致）。
3. **银行资源不足时的产出**：当某次产出需要的资源超过银行库存时，从掷骰者开始按座位顺序逐张发放，发完为止。这是简化处理，官方规则里资源不足时该种资源不产出；本实现保证不会凭空造牌，也不会让先手饿死后手拿不到。
4. **机器人不主动发起玩家交易**，只对人类的提议作出回应。发起方必须等所有人回应，主动提议会让不回应的人类玩家卡住整局。
5. **地图布局默认随机**。后端配置 schema 支持 `layout`（random / beginner）和 `language`，但 Room Control 没有加配置控件；DEV_GUIDE 要求开局配置只能放在 Room Control 或开局前设置界面，本游戏默认随机布局、不暴露入口，属于已知限制。
6. **掷骰与抽卡全部在服务端完成**，前端只渲染结果；前端不做任何规则判定。
7. 不设回合时限；没有断线托管（断线重连后仍是同一座位）。

## 隐藏信息与公开视图

`get_public_view(state, viewer_id)` 对每位观众单独生成：

- 其他玩家只有手牌数、发展卡数、已打出骑士数、道路长度和公开分数；没有手牌内容、没有发展卡内容、没有胜利点卡数量。
- 自己的手牌、发展卡（含是否可打出）、港口汇率、可建位置和合法动作只发给本人。
- `final_scores` 与他人的胜利点卡只在 `final_review` / `game_over` 阶段公开。
- 机器人动作在 `app.py` 的 `_public_bot_action` 中只回传 `type`，不回传手牌相关的参数。

## 前端

- `static/games/catan.html`：两个 template 片段（头部 Hint / Help / Explain 按钮，游戏面板）。
- `static/games/catan.css`：`ct-` 前缀。桌面两栏（棋盘 + 320px 侧栏）；≤900px 单栏，并把「我的手牌与建造」提到对手信息和日志之前，玩家列表改双列；≤480px 进一步压缩。棋盘是整块 SVG，使用满可用宽度。
- `static/games/catan.js`：SVG 棋盘（地形、数字圆片与概率点、强盗、港口、道路、村庄 / 城市、玩家颜色 + 形状标记）、状态栏、提示条、玩家列表、手牌、建造按钮、发展卡、交易面板、轮末 / 终局面板、可折叠活动日志。
- `static/games/catan_hints.js`：按阶段给出 1–3 条带理由的优先级建议，中英双语。

### 交互

- 点建造按钮后棋盘高亮所有可建位置，点位置完成建造；点空白处或按 Esc 取消选择。没有 Clear Selection 按钮。
- 买发展卡在建造区原地弹出 Buy / Cancel 蒙版，不弹独立窗口。
- 交易面板默认收起，由 Turn 区的 Trade 按钮打开；发出提议后保持打开以显示每个人的回应和 Withdraw；收到别人的提议时自动展开。
- 信息类元素（地块、港口、道路、建筑、玩家行、手牌筹码、日志）电脑端悬停、手机端点击显示浮动说明，3 秒后消失；有交互的元素不弹说明。
- 棋盘上的触摸区分点击与滚动：位移超过 9px 视为滚动，不触发建造或选择；棋盘不拦截页面滚动（`touch-action: manipulation`）。
- 轮到我行动时，`body.ct-needs-action` 给折叠的 Room Control Dock 加红框。

### Help / Explain / Hint

- Help：6 个章节（岛屿与资源、回合流程、建造与费用、交易、强盗与发展卡、得分与终局），中英双语，Esc 关闭。
- Explain：所有区域带 `data-catan-explain`，地块 / 港口 / 建筑 / 道路 / 玩家 / 发展卡在渲染时生成针对具体对象的说明（含数字出现概率、港口汇率、建筑归属与相邻地形）。
- Hint：共享组件 `obgCreateHint`，位置在 Help 左边，图标 💡，给出当前阶段可做的事、优先级和理由，双语。

## 机器人设计

机器人是单步贪心策略（`_bot_move`），不做搜索，也不依赖前端：

1. **目标选择**（`_bot_goal`）：按 城市 → 村庄 → 道路 → 发展卡 的顺序挑下一个建造目标；前中期如果还没有可建村庄的位置且能靠修路到达新交点，则优先修路扩张。
2. **交点评分**（`_bot_vertex_score`）：相邻地块的概率点之和 + 资源种类数 ×0.6 + 港口加分（3:1 加 1.2，2:1 且产对应资源加 2.0，其余加 0.8）。开局摆子和建村都用这个分数选点。
3. **修路**（`_bot_next_road`）：从自己的建筑和道路端点做 BFS，找通往满足距离规则且评分合格的空交点的最短路径，沿路径修第一段；先找高分目标，找不到再放宽阈值。
4. **兑换**：离目标还缺资源时，用手里最多且扣除建造成本后仍够汇率的资源向银行 / 港口换缺少的资源。
5. **发展卡**：强盗压着自己的地、骑士数领先竞争最大骑士团或已打出 2 张以上时打骑士；有路可修时打道路建设；丰收之年按当前目标缺的资源拿牌；垄断指定自己手里最多的资源。
6. **强盗**：选权重（概率点 × 建筑大小）最高、且不压自己地的地块；压到公开分数领先者的建筑额外加分；偷牌优先公开分数高、手牌多的人。
7. **弃牌**：从数量最多的资源开始弃，保留离目标更近的组合。
8. **交易回应**：对方公开分数 ≥8 时一律拒绝；给出的资源能补上自己的目标缺口、且自己交出的资源在目标之外有余量时才接受。
9. **轮末 / 终局确认**：`confirm_review` / `confirm_end` 立即执行（200ms 延迟）；Play Again 由人类触发，机器人不自动重开。

## 接线清单

| 文件 | 改动 |
|---|---|
| `game/assets/catan/rules.json` | 新增，地形 / 圆片 / 港口 / 成本 / 发展卡堆 / 开局图等静态数据 |
| `game/catan.py` | 新增，规则 + 公开视图 + 序列化 + 机器人 |
| `game/definitions.py` | 注册 `CatanGame`（name "Catan"，name_zh "卡坦岛"，turn_mode "turn"） |
| `game/__init__.py` | 导出 `CatanGame` |
| `game/tags.py` | `catan` → ("euro",) |
| `game/ai_metadata.py` | `STRATEGIC_AI_GAME_IDS` 加 `catan`（Select Game 显示 🤖） |
| `game/dev_order.json` / `game/updated_at.json` | 运行 `scripts/gen_dev_order.py` 重新生成 |
| `app.py` | `_public_bot_action` 加 catan 分支；`notify_confirmed_end` 白名单加 `catan` |
| `scripts/bgg_weight_scrape.py` | `GAME_URLS` 加 Catan 的 BGG 地址 |
| `static/room.js` | `GAME_WEIGHT.catan = 2.28` |
| `static/game_assets.js` | `GAME_ASSETS.catan`（loadOnStart、脚本、样式、markup、panel、header） |
| `static/index.html` | `catanHeaderActions`、`catanPanel` 空容器、加载器版本号 |
| `static/app.js` | `renderGameState` 分发到 `window.renderCatanGameState` |
| `static/games/catan.html / .css / catan.js / catan_hints.js` | 新增 |
| `tests/test_catan_game.py` | 新增，27 项规则 / 交易 / 序列化 / 机器人测试 |
| `tests/catan.browser.cjs` | 新增，CDP 浏览器验收（无 Playwright 依赖） |
| `designs/task230.md` | 本文件 |

## 测试与验收

### 自动化测试

- `python3 -m unittest tests.test_catan_game`：拓扑、开局摆子与第二村发牌、产出、7 点弃牌 / 强盗 / 偷牌、建造与距离规则、发展卡、最长道路截断、最大骑士团、港口汇率、银行与玩家交易、隐藏信息、序列化、终局确认与 Play Again、机器人整局模拟。
- `python3 -m unittest tests.test_game_dev_order tests.test_ai_metadata tests.test_game_updated_at`：注册顺序与 AI 标记。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：资源清单与 Help 契约。
- `node --check static/games/catan.js static/games/catan_hints.js tests/catan.browser.cjs`：语法。
- `ROOM_TEST_URL=http://127.0.0.1:8793 node tests/catan.browser.cjs`：浏览器验收（见下）。

### UI 验收记录

见文末「UI 验收记录」一节（验收完成后填写）。
