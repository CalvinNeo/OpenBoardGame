# Task 247: Pack & Stack（搬家达人）

## 目标与范围

在 OpenBoardGame 中实现《Pack & Stack》（中文版《搬家达人》，Bernd Eisenstein 设计，2008 年，3–6 人，30–45 分钟，BGG 权重 1.27）。`game_id` 为 `pack_stack`。

包含：

- 后端规则引擎 `game/pack_stack.py`（单文件：几何、回合流程、计分、公开视图、装车 AI、`SERVER_HOOKS`）。
- 数据 `game/assets/pack_stack/pieces.json`（骰面、木条供给、起始分、轮奖励）和 `game/assets/pack_stack/trucks.json`（30 张车卡）。
- 策略 AI（Select Game 中带 🤖 标记），能打完整局。
- 前端 `static/games/pack_stack.{html,css,js}`：选车、装车、结算面板、Help（中英双语、5 个 tab、流程段落内嵌带编号截图）、Hint（💡，位于 Help 左侧）、Explain（标注到具体元素）。
- Help 配图 `static/assets/pack_stack/help_{pick,load,review}_{desktop,mobile}.png`，由浏览器验收脚本生成。
- 单测 `tests/test_pack_stack.py`（27 项）和浏览器验收 `tests/pack_stack.browser.cjs`。
- 完整接线（见「服务端与前端接线」）。

不实现的范围：原版是实时抢车（同时翻开车卡后抢），线上无法公平复现，改为轮转先选（见「偏离与取舍」）。不提供其他变体规则。

## 规则实现摘要

- 起始分 75（原版规则）；本轮扣分最少的人得 10 分奖励，并列最少的人都能拿到。
- 每轮三步：
  1. **掷骰拿货**。五颗骰子分别对应长度 1–5 的木条，掷出的点数就是这种木条的数量，没掷到为 0。整盒 96 根（长度 1–5 依次为 30 / 24 / 18 / 12 / 12 根）。
  2. **选车**。3–4 人时每人面前发 2 张车卡，5–6 人时每人 1 张。只能从别人面前的车卡里拿一张，或从牌堆顶盲抽一张；不能拿自己面前的车卡；最后一个选车的人只能抽牌堆。牌堆摸空时把弃牌堆洗回。没人要的车卡进弃牌堆。先选的人每轮顺时针轮转一位。
  3. **装车**。所有人同时装车，装完点 Done loading。每列自底向上填充：Across 横放、Down 竖放的木条要求它覆盖的格子高度相同（不能悬空），Upright 立放的木条要求该列净空足够，任何木条都不能超出车厢层高。
- 计分：车厢每个空格扣 1 分；每根没装上车的木条按长度每格扣 2 分。本轮扣分 = 空位数 + 2 × 剩余木条格数。然后从各自分数里减去扣分、加上奖励，分数最低到 0 为止。
- 结束：有人分数降到 0 后，这一轮结算完进入终局确认；所有玩家确认后游戏才结束（`game_over`），分数最多的人获胜，并列的人共享胜利。
- 暂停：每轮结算后面板停留，所有玩家都点 Next Round 后才开始下一轮；终局面板列出每一轮的明细，所有玩家确认后才能 Play Again。

## 数据

- `pieces.json`：`starting_points` 75、`round_bonus` 10，以及五种木条的颜色、供给和骰面。
  - 白色（长度 1）与紫色（长度 5）骰面按实物。
  - 灰色（2）、橙色（3）、青绿色（4）骰面为重建：最大值保证 6 人局不会超过实物供给（24 / 18 / 12 根）。
- `trucks.json`：30 张车卡，3×5 掩码（`#` 为车厢格，其余为斜线格），层高 1 / 2 / 3 / 4 分别有 9 / 10 / 6 / 5 张，容量 5–45 格。层高分布与实物一致，具体形状为重建。

## 状态、动作与隐私

- 阶段 `phase`：`pick` → `load` → `round_end`（或 `final_review`）→ `game_over`。
- 动作（均带 `step`，服务端据此拒绝过期操作）：
  - `pick_truck {source: "offer"|"deck", owner?, truck?}`
  - `place {size,row,col,axis}`、`move {id,row,col,axis}`、`remove {id}`、`undo`、`clear`
  - `done_loading`、`next_round`、`confirm_end`
- `move` / `remove` 只用于刚放下的木条，服务端用 `columns_supported` 检查，保证拿走后其余木条不会悬空。
- 公开视图包含所有玩家的骰子、货物、车卡、车厢与装车进度（这些在原版都是公开信息），但**不包含**牌堆和弃牌堆的内容，也不包含 `seed`。房间配置回传时去掉 `seed`（`hide_config_seed`）。

## AI 设计

- **选车**：对每张可选车卡用贪心装车估算扣分（4 次尝试），牌堆按 5 张随机车卡的平均扣分估算，取估计扣分最小的一项。
- **装车**：按从长到短的顺序贪心放置，代价函数 = 表面起伏 × 3 + 凹坑 × 2 + 起始层高 × 2（越平、越低越好）；用 16 次随机扰动顺序的尝试，取装载体积最大的方案。方案按「轮次 + 玩家 + 车卡 + 货物」缓存，机器人每次只提交一步放置，放不下时提交 `done_loading`。
- 机器人动作对其他玩家只公开动作类型（`bot_action_visibility="type"`），不提前暴露它选了哪辆车。

## 前端

- 布局分区：状态条、结算面板、货物条、主区域（选车阶段是车卡与牌堆，装车阶段是自己的车厢，结算阶段是所有人的车厢）、玩家列表。桌面端两列，手机端单列；游戏主体直接实现在 Game 内，没有额外根容器框。
- 选车：点一张别人面前的车卡后出现原地蒙版确认（Take / Cancel），点空白处或按 Esc 取消；自己的车卡不可点。车卡显示车主、层高、容量和预估扣分。
- 装车：点木条选中，再点车厢里发绿光的格子放下；Across / Down / Upright 三个朝向按钮；刚放下的木条可以用方向按钮移动、用 Rotate 旋转（按几何中心换锚点），也可以 Undo 撤回或 Unload all 全部卸下；Done loading 需要点两次。
- 结算：轮末面板列出每人的空位、剩余货物、扣分、奖励和净变化；终局面板列出每轮明细和胜者。全员确认后才继续，Next Round 不做二次确认，终局确认后指向 Play Again。
- Help：5 个 tab（Basics / Flow / Trucks and loading / Scoring / Tips）。Flow 里按流程内嵌 3 组带编号的界面图（选车、装车、结算），按视口宽度切换桌面版或手机版。
- Hint：💡 按钮位于 Help 左侧，按当前阶段给出「现在可以做什么 / 当前局势 / 优先级（每条带理由）/ 建议」。
- Explain：`data-ps-explain` 标注到状态条、结算面板、货物条、每种木条、每个车厢格、每张车卡和每位玩家；Explain 模式下点击只解释，不改变对局。
- 顶栏：Reconnect 与 Help / Hint 按钮不换行，窄屏时压缩游戏标题。

## 服务端与前端接线

- 后端：`game/__init__.py`、`game/definitions.py`（名称 `Pack & Stack` / `搬家达人`，带动作与配置 schema）、`game/tags.py`（`filler` / `puzzle` / `abstract`）、`game/ai_metadata.py`（加入 `STRATEGIC_AI_GAME_IDS`），重跑 `scripts/gen_dev_order.py`。
- `SERVER_HOOKS`：`hide_config_seed=True`、`bot_action_visibility="type"`、`requires_confirmed_end_to_reopen=True`、`notify_confirmed_end=True`、`prepare_reopen_config`（Play Again 时去掉 `seed`，保证重新发车和掷骰）。没有改动 `app.py`。
- 前端：`static/game_assets.js`（脚本 / 样式 / 模板清单）、`static/index.html`（配置框、顶栏动作、面板空容器、资源版本号）、`static/app.js`（`renderGameState` 分发）、`static/room.js`（`GAME_WEIGHT` 与配置框刷新）、`static/games/shared.js`（`room:start` 发送配置）。
- 权重：`static/room.js` 中 `pack_stack: 1.27`；`scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 加入 BGG 页面。

## 配置

- `starting_points` 枚举 `[40, 75, 100]`，默认 75。Room Control 只暴露一个「Quick game: start with 40 points instead of 75」复选框。
- `seed` 只供测试与复现使用，不在界面暴露，也不回传给客户端。

## 测试与验收

- `python3 -m unittest tests.test_pack_stack`：27 项通过。
- `python3 -m unittest tests.test_server_hooks`：28 项通过。
- 合约测试 `tests.test_game_dev_order tests.test_ai_metadata tests.test_game_tags tests.test_game_updated_at tests.test_help_contract tests.test_frontend_style_assets`（其中 `test_game_tags` 有一条与本游戏无关的失败：`marrakech`、`azul_sintra` 缺标签，属于其他会话未提交的注册）。
- `node --check static/games/pack_stack.js`、`node scripts/smoke_load.cjs pack_stack` 通过。
- 浏览器验收 `tests/pack_stack.browser.cjs`（无头 Chrome + DevTools 协议，无需 Playwright）：覆盖 320 / 390 / 1024 / 1440 四种宽度的选车、装车、结算、终局四种状态，检查无整页横向滚动、无溢出、板块不重叠、格子与按钮尺寸、无内容出屏、顶栏 Reconnect 与 Help 同一行，以及 Room Controls 折叠条不覆盖任何板块。交互覆盖：选车蒙版确认与取消、点空白取消、放置、方向移动、旋转、拖动不误触、Undo、Unload all、Done loading 两次点击、Help 标签页与编号配图、Hint、Explain 不改变对局、轮末全员确认、终局确认与 Play Again 指引。Help 配图的编号标记由脚本自动寻找不遮挡文字的位置，并逐张检测「标记不覆盖任何文字」。方向移动与旋转两项检查会重试其他合法格子直到控件可用，最终一轮两项均实际执行并通过。最近一次运行：250 项通过，0 项失败（验收服务器端口 18796）。
- 目检：6 张 Help 配图（桌面 / 手机 × 选车 / 装车 / 结算）、320 / 390 / 1024 / 1440 的各阶段截图、Help 与 Hint 弹窗、终局结算面板。
- 验收服务器启动方式：`python3 -c "import tempfile, uvicorn, app; app.DATA_DIR=tempfile.mkdtemp(prefix='pack-stack-review-'); uvicorn.run(app.app,host='127.0.0.1',port=18796,log_level='warning')"`，然后 `ROOM_TEST_URL=http://127.0.0.1:18796 node tests/pack_stack.browser.cjs`。

## 偏离与取舍

1. **抢车方式**：原版是同时翻开各自的车卡后实时争抢，线上改为按轮转顺序轮流先选，牌堆顶保持隐藏。最后一个选车的人只能抽牌堆（与原版一致）。
2. **重建数据**：灰色、橙色、青绿色骰面和 30 张车卡的具体形状为重建，层高分布、供给数量、起始分和轮奖励与实物一致。
3. **起始分选项**：在原版 75 分之外增加 40 分（Quick game）和 100 分，方便控制局长。
4. **移动 / 取出动作**：为满足 `DEV_GUIDE.md` 对「方块放置类」要有移动、旋转按钮的要求，新增后端 `move` / `remove` 动作，并带支撑检查。
5. **Explain 按钮位置**：Room Control 收起或在手机端时，共享外壳会把 Explain 按钮停靠到 Room Control，这是共享行为，不是本游戏特有。

## 已知限制与未检查项

- 本机没有 Playwright，未运行 `tests/game_assets.browser.cjs`；本游戏自己的资源懒加载、布局与交互由 `tests/pack_stack.browser.cjs` 覆盖（脚本会先等 `isGameAssetsLoaded('pack_stack')` 再开始）。
- `tests.test_game_tags` 有一条与本游戏无关的失败（`azul_sintra`、`marrakech` 缺少标签，来自其他会话尚未提交的注册）。
- Room Controls 折叠条停靠在游戏面板左侧留白内（共享外壳行为）。验收脚本已加检查，确认它不覆盖状态条、结算面板、货物条、主区域和玩家列表中的任何一个板块。
- 骰面与车卡形状是重建数据，不是实物扫描件。
