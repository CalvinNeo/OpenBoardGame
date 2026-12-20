# Task 241: Azul: Summer Pavilion（花砖物语：夏日行宫）

## 目标与范围

在 OpenBoardGame 中实现《花砖物语：夏日行宫》（Azul: Summer Pavilion，2–4 人），整体结构仿照已有的《花砖物语：琉璃之光》（`azul_sintra`）。包含：

- 后端规则引擎 `game/azul_summer_pavilion.py`（单文件）与版图数据 `game/assets/azul_summer_pavilion/board.json`。
- 策略 AI（Select Game 中带 🤖 标记），能打完整局。
- 前端 `static/games/azul_summer_pavilion.{html,css,js}` 与 `azul_summer_pavilion_hints.js`：Help（中英双语、8 个 tab、流程页内嵌 3 张带编号的手机实拍截图）、Explain（点选具体元素）、Hint（💡，位于 Help 左侧）。
- 完整接线、单元测试 `tests/test_azul_summer_pavilion.py`（41 项）、浏览器验收脚本 `tests/azul_summer_pavilion.browser.cjs`（126 项检查）、Help 截图生成脚本 `scripts/gen_azul_summer_pavilion_help_figures.cjs`。

不实现的范围：玩家版图背面的单色变体面。该面使用另一套格子数字，无法从权威来源逐格核对，所以不做「未核对/占位」数据。无房间配置项（`CONFIG_SCHEMA` 为空对象）。

## 规则实现摘要

- 2–4 人，6 轮。每轮两个阶段：先轮流从工厂或中央拿砖（drafting），工厂和中央都空了就进入放砖（placing）。
- 配件：6 种颜色各 22 块砖；工厂数按人数 5 / 7 / 9，每厂 4 块；奖励补给 10 位；起始分 5，分数下限 1；四角 4 个槽位。
- 万能色顺序（每轮一种）：紫、绿、橙、黄、蓝、红。
- 拿砖：从一个工厂拿走某种颜色的全部砖，其余滑到中央；从中央拿某种颜色的全部砖。若该处混有本轮万能色砖，必须一起拿走；若该处只剩万能色砖，只能拿 1 块。
- 起始标记：每轮第一个从中央拿砖的人同时拿走起始标记，按本次所拿砖数每块 −1 分（最低 1 分），并在下一轮先手、放砖阶段也先手。标记被拿走之后，其他人从中央拿砖不扣分。
- 放砖：每回合放 1 块或过牌。格子上写着几就要花掉几块砖（1 块落到格子里，其余进塔）。彩色星的格子只能放同色砖；中心星 6 格可以放任意颜色，但 6 格颜色必须互不相同。
- 花费：落到格子里的那块必须是该格颜色自己的砖；其余要付的砖可以是同色，也可以是本轮万能色。万能色砖只能作为它自己的颜色放到同色格里，不能当别的颜色落子。
- 得分：1 分 + 同一颗星上已填好的相邻格子数。
- 柱子 / 雕像 / 窗户：把标记周围的格子全部填满，就能从补给里挑奖励砖（柱子 4 格给 1 块、雕像 4 格给 2 块、窗户 2 格给 3 块）。奖励必须拿，数量固定，由玩家自己从 10 个补给位里挑；补给位在下一位玩家行动前补满。
- 过牌：最多保留 4 块砖到四角（下一轮回到手里），其余每块 −1 分；过牌后本轮不能再放砖。第 6 轮保留的角砖终局每块 −1 分。
- 放砖阶段自动跳过手里没有砖的玩家；手里有砖但没有任何格子可放时只有 `pass_turn` 合法。
- 终局加分：整颗星填满（中心 12、红 14、蓝 15、黄 16、橙 17、绿 18、紫 20）；同一数字的 7 格全部填满（1 得 4 分、2 得 8 分、3 得 12 分、4 得 16 分）。总分最高者胜，同分共享胜利。

### 规则解释（与规则书文字的对应）

| 项目 | 本实现的解释 |
| --- | --- |
| 起始标记扣分 | 只对本轮第一个从中央拿砖的人，按本次所拿砖数每块 −1（下限 1）；之后从中央拿砖不扣分 |
| 万能色落子 | 万能色砖只能作为自身颜色放到同色格；付其他格时至少要有 1 块该色砖，其余用同色或本轮万能色 |
| 数字奖励 | 必须覆盖 7 颗星上该数字的全部 7 格（含中心星） |
| 奖励砖 | 必须拿、数量固定、补给位在下一位玩家行动前补满 |
| 过牌扣分 | 未保留的砖每块 −1；第 6 轮保留的角砖终局每块 −1 |
| 分数下限 | 计分轨起点 5，所有扣分都不低于 1 |
| 平局 | 同分共享胜利 |
| 混合万能色 | 拿砖处混有万能色时必须一起拿走；该处只剩万能色时只能拿 1 块 |

## 数据来源

- 规则：官方规则书（Azul: Summer Pavilion，Next Move Games / Plan B Games，2019），文字对照转录页 <https://cdn.ultraboardgames.com/azul/summer-pavilion.php>。
- 版图：每颗星 6 格的数字、柱子/雕像/窗户的位置与奖励数、星终局分值，全部按玩家版图照片逐格核对后写入 `game/assets/azul_summer_pavilion/board.json`；该文件用 `source` 字段记录来源。
- 几何坐标由后端 `_build_geometry()` 从 `board.json` 推导（1 格边长 = 1 个单位，y 轴向上），前端只消费下发结果，不自带版图数据。
- BGG 条目：<https://boardgamegeek.com/boardgame/287954/azul-summer-pavilion>，`avgweight = 2.0829`（434 票）→ `static/room.js` 中 `GAME_WEIGHT.azul_summer_pavilion = 2.08`。

## 状态、动作与视图

状态是纯嵌套字典，模块内不设随机种子（测试在外部 `random.seed`）。主要字段：`round`、`phase`（`drafting` / `placing` / `bonus_pick` / `round_end` / `final_review` / `game_over`）、`factories`、`center`、`supply`、`start_token_in_center`、`current_turn`、`start_player`、`next_start_player`、`placing_order`、`turn_order`、`players[pid]`（`board` 42 格、`hand`、`corners`、`score`、`score_breakdown`、`features_taken`、`round_stats`）、`pending`、`ready`、`round_summary`、`final`、`winner`、`log`。

动作 schema（`additionalProperties: False`）：

| 动作 | 字段 | 说明 |
| --- | --- | --- |
| `take_tiles` | `source`（factory/center）、`source_index`、`color` | 只能拿 `legal_take_colors` 允许的颜色 |
| `place_tile` | `space`（0–41）、`color`、`wild`（可选） | 校验星色、中心星不重色、费用与万能色数量 |
| `pass_turn` | `keep`（颜色数组，≤4） | 逐块校验手里确实有这些砖 |
| `pick_bonus` | `indices`（补给位索引） | 数量必须等于 `pending.count`，索引不重复且非空 |
| `next_round` / `confirm_end` | 无 | 轮末与终局的逐人确认；bot 自动确认 |

公共视图（`get_public_view`）对每位观看者单独生成：除 `legal_actions` 只给本人外，手牌、棋盘都是公开信息。视图包含 `board`（7 颗星的格子坐标、标记坐标、星奖励、四角）、`wild_order`、`round_summary`、`final`、`log`（最近 40 条）。

空格索引 = `star_index * 6 + cell_index`；星序 center、purple、green、yellow、blue、red、orange；格序 NE、SE、S、SW、NW、N。

## Bot 设计

策略 AI 直接在 `bot_move` 里实现，候选全部来自合法动作集合：

- **拿砖**：对每个「来源 × 颜色」模拟拿砖后的局面，调用 `_bot_plan_value`：把能放的砖贪心放完（`_bot_greedy_finish`），再按过牌保留最多 4 块，估算本轮结束时的得分、棋盘终局价值（`_bot_board_value`：整星奖励按已填比例平方计、数字奖励按已填比例立方计）和保留砖的价值。起始标记扣分计入，并给持有起始标记 +0.8。
- **放砖**：对每个可放格与每种合法的万能色付法各算一次 `_bot_plan_value`，再加 0.2 偏向落子；与直接过牌比较，过牌更优才过牌。
- **过牌保留**：按各颜色「棋盘还需要的砖数」降序取前 4 块。
- **挑奖励砖**：按每块补给砖加入手牌后的 `_bot_hand_value` 增量排序，取前 N 块。
- **聚焦星**：`_bot_focus_star` 给最接近填满的一颗星 +2 的落子倾向，避免平均用力。

## 前端设计

- **全局名**：`azulPavilion*`（`renderAzulPavilionGameState`、`clearAzulPavilionState`、`showAzulPavilionHeaderActions`、`azulPavilionDebug`、`getAzulPavilionHints`）；CSS 前缀 `pav-`；Explain 属性 `data-azul-pavilion-explain`；主脚本包在 IIFE 里。
- **DOM id**：`azulPavilion{Root,Status,Layout,Market,Factories,Center,Supply,Stage,Action,Hand,BoardBody,Numbers,Side,Opponents,LogBtn,LogBox,Log,Dock,Tip,HintBtn,HelpBtn,ExplainBtn,HeaderActions,Panel}`。
- **布局**：不套额外根容器。手机自上而下：状态栏 → 工厂 / 中央 / 奖励补给 → 行动条 → 手牌 → 星图 → 数字奖励 → 对手行 + Log。桌面（≥1000px）左栏是工厂/中央/补给 + 对手卡片 + Log，右栏是行动条/手牌/星图/数字奖励。
- **一屏模式**：`applyLayout()` 按真实可用空间计算星图边长（`--board-size`）。手机在格子仍 ≥ 24px（`MIN_FIT_UNIT`）时给 `.game-panel` 加 `.pav-fit`，整局压在一屏内；更矮的视口回退为纵向滚动，格子下限 25px（`MIN_UNIT`），始终没有页面级横向滚动。
- **星图尽量大**：`boardBox()` 把 SVG viewBox 收到实际内容边界（窗户标记外扩 0.3、四角槽位外扩 0.44，再留 0.14 边距，`box.size` 由 10.5 收到 9.88），手机端 `.pav-board-body` 再用 `margin-inline: -6px` 借面板内边距；格子数字、标记数字与徽章字号同步放大。390×844 下星图 380px（占满面板宽）、单格 38.46px，比调整前（368px / 35.05px）大约 9.7%。
- **拿砖**：点工厂或中央的一种颜色 → 行动条写清拿几块、是否带万能色、是否拿起始标记与扣分 → 点 Confirm；Cancel、点空白处或 Escape 取消。
- **放砖**：点手牌颜色 → 星图上可放格亮起（蓝框）→ 点格子 → 行动条写清花费与得分（目标格绿框、相邻计分格绿虚线）→ Confirm。万能色可付数量不止一种时，行动条里有步进器。
- **过牌 / 奖励砖**：都在行动条原地确认；过牌时点手牌挑要留在四角的砖，奖励砖时点补给里的砖。
- **星图**：SVG 渲染 42 格、18 个柱子/雕像/窗户标记、星奖励徽章、四角槽位；每块砖有自己的图案（十字、方块、星形、三角、菱形、圆点），不依赖颜色区分。
- **Dock**：轮末小结、终局计分表、对手星图、Log 都用同一个底部面板；`View board / Show` 可收起查看主星图，`Close` 关闭手动打开的面板。
- **Help**：共享 `obgCreateHelp`，8 个 tab（基本规则 + 流程/拿砖/放砖/奖励砖/过牌/终局/操作）。流程页内嵌 3 张带编号标注的手机实拍截图（`static/games/azul_summer_pavilion_help_{market,board,players}.png?v=3`），编号与图下的有序列表一一对应，中英共用同一组图。
- **Explain**：共享 `obgCreateExplain`，23 个解释项，覆盖状态栏、工厂、中央、补给、行动条、手牌、星图、单个格子、标记、星奖励、四角、数字奖励、对手、Log、Dock、砖、Pass 按钮等具体元素。
- **Hint**：共享 `obgCreateHint`，`azul_summer_pavilion_hints.js` 读公开视图给出带优先级和理由的建议（拿砖 / 放砖 / 奖励砖 / 过牌 / 轮末 / 终局 / 等待），中英双语，文案简短。
- **文案**：非游戏 UI（按钮、状态、Log、Dock 表头）用英文；Help、Explain、Hint 中英双语。

## 接线清单

后端与元数据：

- `game/azul_summer_pavilion.py`、`game/assets/azul_summer_pavilion/board.json`
- `game/definitions.py`（`register_game`：`turn_mode="turn"`、空 `CONFIG_SCHEMA`）、`game/__init__.py`（导出 `AzulSummerPavilionGame`）
- `game/tags.py`（`euro`、`abstract`）、`game/ai_metadata.py`（`STRATEGIC_AI_GAME_IDS`）、`game/dev_order.json`（`scripts/gen_dev_order.py` 重新生成）
- `app.py`：`notify_confirmed_end` 白名单加 `azul_summer_pavilion`
- `scripts/bgg_weight_scrape.py`（`GAME_URLS`）

前端：

- `static/games/azul_summer_pavilion.{html,css,js}`、`azul_summer_pavilion_hints.js`
- `static/games/azul_summer_pavilion_help_{market,board,players}.png`
- `static/game_assets.js`（`GAME_ASSETS.azul_summer_pavilion`：`scripts` / `styles` / `markup` / `panel` / `panelTitle` / `header`，资源版本 JS `?v=4`、CSS `?v=4`、markup `?v=1`）
- `static/index.html`（`azulPavilionHeaderActions`、`azulPavilionPanel` 容器、加载器 `game_assets.js?v=575`）
- `static/app.js`（`renderGameState` 分发）、`static/room.js`（`GAME_WEIGHT.azul_summer_pavilion = 2.08`）

测试与脚本：`tests/test_azul_summer_pavilion.py`、`tests/azul_summer_pavilion.browser.cjs`、`scripts/gen_azul_summer_pavilion_help_figures.cjs`。

## 测试与 UI 验收记录

- `python3 -m unittest tests.test_azul_summer_pavilion`：41 项通过（规则、计分、奖励砖、过牌、序列化、隐私、bot 自对局 2/3/4 人局各打完 6 轮）。
- `python3 -m unittest tests.test_game_dev_order tests.test_ai_metadata tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_help_contract tests.test_hint_contract`：与本游戏一起跑共 69 项通过（4 项为其它游戏相关的既有跳过）。
- `node --check static/games/azul_summer_pavilion.js`、`node --check static/games/azul_summer_pavilion_hints.js`、`node scripts/smoke_load.cjs azul_summer_pavilion`：通过。
- 浏览器验收 `ROOM_TEST_URL=http://127.0.0.1:8791 node tests/azul_summer_pavilion.browser.cjs`（自写 CDP + 无头 Chrome，本机无 Playwright）：126/126 通过，无页面错误。检查的视口：320×568、360×640、375×667、390×844（触摸）、390×844（鼠标）、1024×768、1440×900。
  - 布局：每个视口无页面级横向滚动、所有区域在视口宽度内、无文字截断、Hint 在 Help 左侧、Help 与 Reconnect 同一行；390×844 一屏放下整局（星图 380px、单格 38.46px）；320–375 为纵向滚动布局（单格 31 / 35 / 36px）。
  - 交互：拿砖选择/取消/确认、放砖选择/取消/确认、点空白取消、tooltip、对手面板、Log、等待条、Hint 中英、Help 8 个 tab 与 3 张截图加载、Explain、轮末小结与收起/展开、终局表。
  - 整局：用触摸打完整局（1 真人 + 2 bot，6 轮，60 个动作，含 5 次奖励砖与 5 次过牌），房间状态到 `game_over`。
- Help 截图由 `scripts/gen_azul_summer_pavilion_help_figures.cjs` 在 390×844 下实拍并叠加编号后生成。

## 已知限制与未检查项

- 只实现标准面（彩色星）；单色变体面未做。
- 320×568 / 360×640 / 375×667 这类较矮的手机视口是纵向滚动布局；一屏模式从 390×844 开始生效。原因是共享外壳的标题区已占约 120px，正方形星图要保持每格 ≥ 24px。
- 未在实体手机上做触摸实测，用桌面 Chrome 的手机视口 + 触摸事件模拟。
- 多人真人的轮末/终局逐人确认未在浏览器里跑（脚本里是 1 真人 + bot）。
- `node tests/game_assets.browser.cjs` 未跑（需要 Playwright），懒加载由上面的 CDP 验收脚本和 `smoke_load.cjs` 覆盖。
- BGG 权重取自 `api.geekdo.com` 的统计接口（`boardgamegeek.com` 页面被 Cloudflare 拦截，无法直接抓取页面）。
