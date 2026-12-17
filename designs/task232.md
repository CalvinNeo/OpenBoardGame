# Task 232: 猫咪调色盘（Cat Palette）

## 目标与范围

在 OpenBoardGame 中实现国产原创桌游《猫咪调色盘》（摩点 2026 众筹，发起人「乘风游」）：拼图放置 + 颜色混合 + 猫咪图案 + 机会卡。包含后端规则模块、专用评估型 Bot、数据文件、前端界面（Help / Explain / Hint）、终局确认与 Play Again、完整接线、单元测试与浏览器验收。

范围之外：实体版附带的绘本水彩套装、扩展内容、跨局统计。

## 规则来源与重建说明

- 摩点项目页：<https://m.modian.com/project/154940.html>。用于确认项目存在、名称、桌游类别和众筹时间（2026-05 结束）。
- 公开规则介绍：<https://post.smzdm.com/p/ak86766k>。本实现的机制骨架全部来自这篇介绍，没有规则书可核对。
- 简介没有给出的数值、版图和卡牌内容全部是重建项，下表逐条标注。数据集中在 `game/assets/cat_palette/data.json`，拿到规则书后改数据即可对齐。
- BGG 没有收录这款桌游（搜索到的 Cat Palette: Merging Colorful Kittens 是同名手机合并游戏，不是本桌游），所以 `static/room.js` 的 `GAME_WEIGHT` 记为 `null`，没有可抓取的 averageweight。

### 来自公开简介的机制（已核对）

| 简介中的说法 | 本实现 |
| --- | --- |
| 2–4 人，从猫咪模型面向的方向选一块拼图拼到个人画板 | 前排 3 块拼图可选，放进自己的画板 |
| 放置的拼图与其他颜色拼图有 2 条以上边接触时，必须在连接处放对应的颜料标记 | 共享 ≥2 条边混 1 枚颜料，共享 1 条边不混 |
| 并非所有颜色都能组合，终局按颜料类型计分 | 6 种颜料按类型计分，混色表只覆盖 6 对颜色 |
| 拼出完整猫咪图案终局 +1 | 画板上 2×2 虚线框全部盖住，每幅 +1 |
| 用同色拼图盖住雨虎图标立即抽一张机会卡 | 4 个带颜色要求的图标格，同色盖住抽 1 张 |
| 回合结束后后方补到前方，再从抽堆补满后方 | 后排补前排、牌堆补后排 |
| 有玩家无法再放置拼图时游戏结束 | 无可放拼图时 Pass 结束本局 |
| 前三个拼完版图的玩家获得奖杯标记加分 | 画板填满拿奖杯，按完成顺序加分 |
| 总分 = 颜料分 − 控制数 + 猫咪图案分 + 奖杯分 | 同左，计分面板逐项列出 |
| 机会卡多数帮助拿到想要的拼图，嫉妒卡偷走颜料最多的玩家 1 枚颜料 | 6 种机会卡，含嫉妒卡 |
| 每集齐 4 枚颜料得到 1 张猫咪照片，可随时作为补丁 | 照片是 1 格百搭块 |
| 基础与进阶两种模式，进阶减少颜料数量，照片条件由 4 枚任意颜料改为 4 种不同颜料 | 两种模式，进阶库存更紧且要求 4 种不同颜料 |
| 每种颜色标注符号，方便色弱玩家 | 每种颜色同时有符号和 emoji |

### 重建内容（简介未给出）

| 项目 | 重建取值 |
| --- | --- |
| 画板 | 6×6，共 36 格 |
| 猫咪图案 | 3 个 2×2 框，位置 (0,0)、(2,3)、(4,1)，每幅 +1 |
| 雨虎图标 | 4 格：黄 (0,4)、红 (1,2)、蓝 (3,1)、紫 (5,4) |
| 控制格 | 4 格：(0,5)=2、(2,0)=1、(3,5)=2、(5,0)=3，未盖住按数字扣分 |
| 拼图形状 | I1、I2、I3、L3、O4、L4、T4、S4、I4 共 9 种，可旋转 90°、可左右翻转 |
| 牌堆配方 | 每种颜色 16 块（I1×2、I2×3、I3×2、L3×2、O4×2、L4×2、T4×1、S4×1、I4×1），6 色共 96 块 |
| 前排 / 后排 | 各 3 块 |
| 颜色 | 红 ♥、黄 ★、蓝 ●、橙 ◆、绿 ▲、紫 ■ |
| 混色表 | 红+黄=橙，蓝+黄=绿，蓝+红=紫，橙+绿=琥珀，橙+紫=玫红，绿+紫=青绿 |
| 颜料分值 | 橙 / 绿 / 紫每枚 2 分，琥珀 / 玫红 / 青绿每枚 3 分 |
| 全套奖励 | 集齐 6 种颜料额外 +4 |
| 颜料库存 | 基础 8/8/8/5/5/5，进阶 5/5/5/3/3/3 |
| 机会卡 | 换一批 ×4、调色 ×4、洗笔 ×4、嫉妒 ×2、灵感 ×3、补色 ×3，共 20 张 |
| 手牌与出牌 | 开局各抽 1 张，手牌上限 4，每回合最多出 1 张 |
| 奖杯 | 第 1 / 2 / 3 名分别 5 / 3 / 2 分 |
| 照片费用 | 基础模式 4 枚任意颜料，进阶模式 4 种不同颜料 |
| 平局 | 先比总分，再比颜料总数，再比完成的猫咪图案数，仍相同则共享胜利 |

### 重建的流程细节

1. 轮到自己时可以先出 1 张机会卡（可选），再放照片（可选），最后必须从前排选 1 块拼图放进画板，放下后回合结束。
2. 照片不占前排名额，同一回合可以先放照片再放拼图。如果放完照片后仍没有任何前排拼图放得下，这张照片就算本回合的放置，回合结束。
3. 拼图不能重叠、不能越界。如果这次摆放需要的颜料在公共颜料池里不够，这个位置不能放。
4. 轮到的玩家放不下任何前排拼图、也没有照片和可出的卡时，游戏结束。放不下但还有照片或卡时先继续用，用完仍放不下再 Pass 结束本局。
5. 所有玩家画板都填满时也结束本局。
6. 终局进入 `final_review`，面板列出每人的颜料分、全套奖励、猫咪图案、奖杯和控制格扣分，全体确认后才进入 `game_over` 并允许 Play Again。

## 配置

| 配置 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `mode` | `basic` / `advanced` | `basic` | 照片条件与颜料库存 |
| `seed` | 整数 | 无 | 固定洗牌结果，便于复现 |

配置控件放在 Room Control 的配置卡 `#catPaletteConfigBox`（Mode 下拉 + Seed 输入），开局后自动隐藏。

## 后端接口

- `game/cat_palette.py`：`CatPaletteGame`（`init_game` / `active_player` / `get_legal_actions` / `apply_action` / `get_public_view` / `bot_move` / `serialize` / `deserialize`）、`ACTION_SCHEMA`、`CONFIG_SCHEMA`。
- 数据：`game/assets/cat_palette/data.json`。
- 阶段：`playing → final_review → game_over`。
- 动作：`place`（slot / row / col / rotation / flip）、`place_photo`（row / col / color）、`play_card`（card / arg / target）、`pass`、`confirm_end`。
- 隐私：公开视图只给本人 `cards`；`slot_legal`、`photo_cells`、`card_options` 只在轮到本人时下发；对手只给 `card_count`。
- `app.py`：把 `cat_palette` 加入 seed 透传、`_public_bot_action`（Bot 动作只公开类型）、`notify_confirmed_end`、`room:reopen` 需确认四处的白名单。

## 前端

- `static/games/cat_palette.html`：配置卡、头部按钮（💡 Hint 在 Help 左边，再右边是 Explain）、主面板 template。
- `static/games/cat_palette.css`：独立 CSS，860px 以上双栏，420px 以下收紧拼图与颜料格。
- `static/games/cat_palette.js`：渲染、交互、Help / Explain / Hint。
- Help 分「流程 / 混色与颜料 / 画板上的图案 / 照片与机会卡 / 计分 / 技巧」六个 tab，中英双语，emoji 都以「名称（emoji）」出现。
- Explain 用 `data-cp-explain`，除静态的牌桌与 Hint 外，拼图、颜料、机会卡、玩家行的解释随当前局势动态生成。
- Hint 分「现在可以做什么 / 当前局势 / 优先级 / 建议这一步」，建议来自对全部合法摆法的评估，讲出理由。
- 放置交互：点选前排拼图 → 点画板格子或用 ▲◀▶▼ 移动 → ⟳ 旋转、⇋ 翻转 → Place。旋转和翻转以拼图包围盒的几何中心为重心。键盘支持方向键、R、F、Enter、Escape。
- 非法位置实时显示原因（重叠 / 越界 / 颜料库存不足），放下前就能看到会不会混出颜料。
- 终局面板逐项列出得分，全员确认后面板内才出现 Play Again，点击后用同样的设置重新开局。
- 日志默认折叠；非交互图标悬停或点击显示 3 秒浮动说明；触摸滑动超过 10px 不算点击。
- 接线：`static/game_assets.js`（不设 `loadOnStart`，大厅阶段即加载配置卡与面板）、`static/index.html`（三个挂载点与版本号）、`static/app.js`（`renderGameState` 分发）、`static/games/shared.js`（Start 配置收集与配置卡显隐）、`static/room.js`（`GAME_WEIGHT`）。

## AI 设计

Bot 是一步评估型（不做搜索），在 `game/cat_palette.py` 内实现：

1. 枚举前排 3 块拼图在全部朝向和全部落点下的合法摆法，逐个打分。
2. 打分项：混出的颜料分、首次拿到的颜料加分、照片进度、同色盖住雨虎图标 +3、完成猫咪图案 +1.5、盖住控制格 +0.7×数字、堵死空格 −1.2、与邻块未来的混色潜力、拼图格数微量加分。
3. 出牌：只有当估算收益超过阈值才出。嫉妒和洗笔优先拿高分或自己缺的颜料，调色只有在换色后的最佳摆法明显更好时才出，补色在手里没照片时出，灵感在手牌少时出，换一批只在当前摆法很差时出。
4. 照片：有前排可放时只在评估值 ≥2 时用，没有前排可放时强制用。
5. Bot 不读取任何隐藏信息，只用自己视角能看到的状态。该游戏已加入 `STRATEGIC_AI_GAME_IDS`，Select Game 标 🤖。

## 测试与验收

- `python3 -m unittest tests.test_cat_palette`：38 项，覆盖开局、形状变换、混色、库存、雨虎抽卡、照片进度（基础 / 进阶）、6 种机会卡、补给、奖杯、计分、终局确认、整局 Bot、隐私、序列化、房间集成。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：通过。
- `node --check` 全部改动的 JS、`node scripts/smoke_load.cjs cat_palette`、`git diff --check`：通过。
- 浏览器验收记录见下文「UI 验收记录」。

## UI 验收记录（2026-12-16）

环境：本地 uvicorn（127.0.0.1:8777）加无头 Chrome（playwright-core）。脚本和截图在忽略目录 `tmp/cat_palette_ui/`，日志在 `tmp/cat_palette_ui/run.log`。

复跑：同一工作区的其他会话后来把后端文件提交进了 HEAD（提交 `5ef4f468`）。提交后用当前代码重跑了全部定向测试、前端契约检查和本验收脚本，52 项仍全部通过，最新日志在 `tmp/cat_palette_ui/run2.log`。此时前端三件套和本文档仍在工作区未跟踪。

- 布局：检查 320 / 390 / 1024 / 1440 四档宽度的 lobby 配置卡和牌桌。四档都没有整页横向滚动，面板内容不超出面板边界，Reconnect / Hint / Help 始终同行且不重叠，标题按需省略，画板始终在视口内。
- 交互：配置卡的 Mode / Seed 标签与控件同行，开局后配置卡隐藏。Help 有 7 个 tab，支持中英切换和 Escape 关闭。Hint 含「现在可以做什么 / 当前局势 / 优先级 / 建议这一步」。Explain 高亮 22 个可解释元素，点击玩家行显示实时说明且不触发真实操作。点击颜料格显示 3 秒浮动说明。
- 放置：方向 / 旋转 / 翻转 / Place 控件跟随拼图出现。旋转 1×2 拼图后重心每轴偏移 0.52 格（这是网格取整的最小残差，重心在格线上时无法落在整格），翻转偏移 0 格。
- 照片：6 色选择加放置成功。
- 终局：自动打完一整局进入 `final_review`，计分面板逐项列出 3 名玩家得分。确认前不出现 Play Again，全员确认后出现，点击后新一局开始。
- 按需加载：进房前不请求任何 `cat_palette` 资源，进房后加载 html / css / js 三件并填入挂载点。
- 自动化检查：`python3 -m unittest tests.test_cat_palette tests.test_ai_metadata tests.test_game_dev_order tests.test_game_updated_at` 共 48 项通过。`tests.test_frontend_style_assets` 加 `tests.test_help_contract` 共 16 项通过。全部改动 JS 通过 `node --check`，`node scripts/smoke_load.cjs cat_palette` 通过，`git diff --check` 无输出。

验收中发现并修掉的问题：

1. `GAME_ASSETS` 条目误设 `loadOnStart: true`。这个字段的含义是「大厅阶段不加载、点 Start 才加载」，导致配置卡和游戏面板在大厅里不出现。已删除该字段。
2. 终局面板缺 Play Again 按钮。仓库约定由游戏面板自己发 `room:start` 重开，Room Control 没有这个按钮。已补上按钮和 `play_again` 说明。
3. 320px 下 Reconnect 和 Help 被拆成两行。加了本游戏作用域的 `cp-active` 样式强制单行，标题改为省略。
4. 桌面端配置卡的 Mode 标签被最长选项挤到上一行。已缩短选项文案，并给配置卡加同行 flex。

缺口：

- `tests/game_assets.browser.cjs` 在既有断言处失败（首页已加载 `shared_help.js` 和 `shared_effects.js`，与本游戏无关）。没有改这条无关断言，改用 `tmp/cat_palette_ui/lazy_check.cjs` 单独覆盖本游戏的按需加载。
- 浏览器里只自动打完一局（基础模式、seed 7、3 人），覆盖了照片和 Pass 路径，没有在浏览器里验证奖杯、机会卡打出和进阶模式。这些由后端单测覆盖。
- Explain 按钮在 Room Control 收起时会被挂到 RC dock 上（共享行为），头部只保留 Hint 和 Help。
- `tests.test_game_tags` 有一项失败，原因是仓库里既有的 `marrakech` 和 `azul_sintra` 缺标签，与本游戏无关，没有改。
## 已知差异与未验证

- 没有规则书核对，所有重建数值（画板、形状、分值、库存、卡牌、奖杯）都可能与实体版不同。
- BGG 权重为 `null`。
- 实体 iOS / Android 设备和 Windows 字体未实测。
