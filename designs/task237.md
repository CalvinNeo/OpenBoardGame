# Task 237: 苍翠之星（Evergreen）

## 目标与范围

在 OpenBoardGame 中实现 Hjalmar Hach 设计、Horrible Guild 2022 年出版的桌游《Evergreen》（中文名《苍翠之星》）：轮抽群系卡 → 在自己的星球上发芽或生长 → 用掉卡上的能力 → 季末按光照和最大森林计分 → 终局按群系肥力给大树加分。包含后端规则模块、数据文件、一步评估型 Bot、单人模式的抽牌 A.I.、前端界面（Help / Explain / Hint）、终局确认与 Play Again、完整接线、单元测试与浏览器验收。

范围之外：实体版的 3D 树木模型、规则书的进阶变体、跨局统计。

## 规则来源与重建说明

- 官方规则书 v2.3（Horrible Guild）。本机抽取的文本在 `tmp/evergreen/rulebook.txt`（忽略目录，只作核对来源）。
- BGG：<https://boardgamegeek.com/boardgame/363307/evergreen>。`static/room.js` 的 `GAME_WEIGHT` 记 2.14。这个值是用 web_search 读取 BGG 页面内容得到的；本机直接抓取 BGG 页面被 Cloudflare 拦截，`xmlapi2` 返回 Unauthorized，所以没有用 `scripts/bgg_weight_scrape.py` 复核过。
- 规则书给出流程、数值和术语，但没有逐张列出 42 张群系卡的卡面，也没有给出可机读的版图。卡面图标和版图逐格分布是重建项，见下表。

### 来自规则书的机制（已核对）

| 规则书 | 本实现 |
| --- | --- |
| 1–4 人，一局 14 轮，分春 5 / 夏 4 / 秋 3 / 冬 2 轮 | 同左 |
| 42 张群系卡，每种群系 6 张 | 42 张：6 种群系各 6 张，加百搭 6 张 |
| 每轮翻出「人数 + 1」张卡，按先手顺序轮抽 | 同左；单人固定翻 3 张 |
| 先手拿第一张后，把先手标记放到最左边剩下的卡上；拿到者下轮先手；没人拿则标记回到本轮先手 | 同左 |
| 轮抽剩下的一张：肥力进对应群系的肥力区；干旱把该群系肥力区最上面一张翻面后压上去（没有可翻的只放干旱卡）；无图标进弃牌堆 | 同左 |
| 行动 A 最多 3 次发芽；B 最多 2 次生长（不同格）；C 1 次发芽加 1 次生长（不同格）；D 任意 1 格发芽或生长且不限群系 | 同左；行动必须落在卡的群系上，百搭卡不受限 |
| 六种能力：发芽、长成小树、长成大树、种灌木、放湖泊、萌芽；每次先把能力轨升一级，再按新数值使用 1 到那么多次；可落在任意群系 | 同左；三级数值：发芽 2/3/4、小树 1/2/3、大树 1/1/2、灌木 1/1/2、湖泊 1/1/2、萌芽 1/2/4 |
| 能力可放在行动前或后，但整组必须一次用完；可作用在行动刚放过的同一格 | 同左 |
| 激活能力必须先用 1 次效果（规则书原文 1 or more times） | 至少用 1 次；当前没有合法目标时不能激活，只能在行动之后跳过 |
| 棋子：幼苗、小树、大树、灌木、湖泊；小树采光 1、影子 1 格；大树采光 2、影子 2 格；灌木和湖泊不采光也不挡光 | 同左 |
| 星球上有 4 个裂隙，不能放棋子，但算作影子长度 | 4 个裂隙 |
| 季末：光照分加最大森林（相邻的小树、大树、灌木的最大连通块）每格 1 分；弃掉本季用过的卡；太阳顺时针转 90° | 同左 |
| 终局：每个群系的肥力乘以你在该群系的大树数；平手按终局先手顺位 | 同左 |
| 开局按顺位得 0 / 1 / 2 / 3 分 | 同左 |
| 肥力区开局：翻牌直到出现至少 5 个肥力图标 | 同左 |
| 单人模式：A.I. 只抽牌不种树，优先级为百搭 → 肥力最多 → 干旱且该群系肥力最低 → 最左；终局按 9 档段位评级 | 同左 |

### 重建内容（规则书未逐项列出）

| 项目 | 重建取值 |
| --- | --- |
| 版图 | 10 行 × 9 列的星球轮廓，61 个可放格：沼泽 10、草地 10、花地 11、麦田 10、岩地 9、雪原 11；另有 4 个裂隙和 25 个轮廓外的空格。裂隙数量与规则书一致，逐格群系分布是重建的 |
| 42 张卡的卡面 | 每种群系（含百搭）6 张，分别印 6 种能力各 1 张。顶部图标按群系分配，例如沼泽与草地为发芽 3、小树 1、大树 2、灌木无、湖泊 2、萌芽干旱；花地、麦田、岩地、雪原各有不同；百搭卡 6 张都没有图标。全牌合计肥力 3 共 7 张、肥力 2 共 10 张、肥力 1 共 8 张、干旱 6 张、无图标 11 张 |
| 群系 emoji | 沼泽 🐸、草地 🍀、花地 🌷、麦田 🌾、岩地 ⛰️、雪原 ❄️、百搭 🌈 |
| 棋子与能力 emoji | 幼苗 🌱、小树 🌳、大树 🌲、灌木 🌿、湖泊 💧、萌芽 🌼 |
| 单人段位区间 | 西兰花 0–120、盆景 121–135、橄榄树 136–150、冬青 151–160、白桦 161–170、松树 171–180、橡树 181–190、猴面包树 191–200、传奇红杉 201 以上 |
| UI 素材 | 卡牌和棋盘用 CSS 加 emoji 绘制，没有商业素材 |

### 重建的流程细节

1. 轮抽按先手顺序轮流进行，服务端 `active_player` 只在 draft 阶段给出当前玩家；行动与能力阶段所有人同时进行，全部 `done` 后一起进入轮末。
2. 行动和能力是两次独立提交：先 `act` 再 `power` / `skip_power`，或先 `power` 再 `act`。先做行动时能力可以放弃；先用能力时行动必须做。
3. 干旱卡压到肥力区后自身 `active=False`，只起压住下面一张的作用。肥力值只统计 `active` 的肥力卡。
4. 牌库抽空时只把弃牌堆洗回牌库，肥力区的卡不回来。
5. 每轮结束进入 `round_end` 暂停，结算面板列出每人本轮的卡、行动、能力和剩卡去向。全员点 Next Round 才继续。季末在同一面板追加光照与森林得分。
6. 冬季结算后进入 `final_review`，面板列出每人的季末分、肥力分和总分。全员 Confirm 后进入 `game_over`，面板内出现 Play Again。

## 配置

| 配置 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `sun` | `N` / `E` / `S` / `W` / `random` | `N` | 第一季的太阳方位，每季顺时针转 90° |
| `seed` | 整数或空 | 空 | 固定洗牌结果，便于复现 |

配置控件放在 Room Control 的配置卡 `#evergreenConfigBox`（First sun 下拉加 Seed 输入），开局后自动隐藏。

## 后端接口

- `game/evergreen.py`：`EvergreenGame`（`init_game` / `active_player` / `get_legal_actions` / `apply_action` / `get_public_view` / `bot_move` / `serialize` / `deserialize`）、`ACTION_SCHEMA`、`CONFIG_SCHEMA`。
- 数据：`game/assets/evergreen/data.json`，键为 `biomes`、`board`、`powers`、`pieces`、`actions`、`seasons`、`sun_positions`、`cards`、`solo_ranks`、`turn_order_points`、`fertility_setup_target`。
- 阶段：`draft → action → round_end → … → final_review → game_over`。
- 动作：`draft{card}`、`act{action, sprouts, grows}`、`power{cells | lakes[{cell, grows}]}`、`skip_power`、`next_round`、`confirm_end`，全部带 `step`。
- 隐私：公开视图只给本人 `options`（可发芽格、可生长格、能力等级与次数、能力目标格）。牌库顺序、弃牌堆内容和其他玩家的 `options` 不下发。Bot 只用自己视角能看到的牌池、肥力区和自己的星球。
- `app.py`：把 `evergreen` 加入 seed 透传、`_public_bot_action`（Bot 动作只公开类型）、`notify_confirmed_end`、`room:reopen` 需确认四处白名单。
- 注册：`game/definitions.py`、`game/__init__.py`、`game/tags.py`（euro + abstract）、`game/ai_metadata.py`（`STRATEGIC_AI_GAME_IDS`）、`game/dev_order.json`、`game/updated_at.json`。

## 前端

- `static/games/evergreen.html`：配置卡、头部按钮（💡 Hint 在 Help 左边，再右边是 Explain）、主面板 template。
- `static/games/evergreen.css`：独立 CSS；900px 以上双栏，420px 以下收紧棋盘与卡片。
- `static/games/evergreen.js`：渲染、交互、Help / Explain / Hint。
- Help 分「一局怎么进行 / 轮抽与肥力 / 行动与能力 / 计分 / 界面怎么用 / 单人模式」六个 tab，中英双语，emoji 都以「名称(emoji)」出现。「界面怎么用」和「行动与能力」两段内嵌带编号的实拍截图（`static/assets/evergreen/overview.png`、`action.png`），用 `ev-help-figure` / `ev-help-legend` 约定。
- Explain 用 `data-ev-explain`，覆盖牌池、太阳、星球、能力轨、肥力区、玩家、历史、结算面板、裂隙、单张群系卡、Take / Cancel、四个行动按钮和六种能力按钮，共 13 类目标。
- Hint 由 `static/games/evergreen_hints.js` 按当前局势给建议：轮抽时按「行动收益 + 能力收益 + 先手标记」给前三张卡；行动时讲能力与行动的先后、推荐哪个行动、光照与森林现状、终局肥力。每条带理由，可点击的建议带「带我去」跳转按钮。
- 轮抽交互：点一张卡，原地出现 Take / Cancel 蒙版，再点一次才拿走。
- 行动与能力交互：先点按钮，再点星球上的格子，最后在棋盘下方工具条点 Confirm。点错格子可以再点一次取消。点空白处或按 Esc 退出这次选择。
- 结算用 `<dialog>`，进入 `round_end` / `final_review` 时自动打开，Esc 可关闭，关掉后用 Results 按钮重开。
- 太阳方位标记放在棋盘外框的留白里：南北向显示「☀️ 方位 箭头」，东西向只显示 ☀️ 和箭头并竖排，不压住格子。
- Help 配图流程：`tmp/evergreen_qa/figures.cjs` 截原图并记录目标矩形，`tmp/evergreen_qa/annotate.py` 再用 PIL 画编号，避免在页面里插元素后界面重排造成错位。
- 其他玩家的状态变化只更新显示，不会清掉本人正在选的格子（只在本人阶段、可选行动或 options 变化时才重置）。
- 同时行动时 Bot 的动作会把服务端 `step` 推高。如果点 Confirm 时带的 step 已经过期，服务端会拒绝这次提交；前端收到后等新状态到达，再用最新 step 自动重发一次（最多两次），不会丢掉已选的格子。
- 能力当前没有合法目标时，能力按钮置灰，并在下方说明「做完行动后再看，或在行动之后跳过它」。
- 接线：`static/game_assets.js`（不设 `loadOnStart`，大厅阶段即加载配置卡与面板）、`static/index.html`（三个挂载点与版本号）、`static/app.js`（`renderGameState` 分发）、`static/games/shared.js`（Start 配置收集与配置卡显隐）、`static/room.js`（`GAME_WEIGHT`）。

## AI 设计

Bot 是一步评估型（不做搜索），在 `game/evergreen.py` 内实现：

1. `_board_value(state, board)`：剩余季数 × 最大森林格数 + 未来各季按各自太阳方位算的光照分 + 每棵大树所在群系的当前肥力 + 小树 0.4 + 幼苗 0.2。
2. 行动：对 A / B / C / D 各自逐格贪心，每一步在允许的格子里挑「放下去后 board_value 增量最大」的那一格和方式，直到用完次数；四个行动里取增量最大者。
3. 能力：萌芽直接取轨道分；湖泊枚举空格，并为每个空格再贪心选最多 2 个相邻可生长格；其余能力逐次贪心选格。没有可用目标时跳过能力。
4. 顺序：萌芽和湖泊能力先于行动使用（湖泊先放可以给行动腾出可生长格）；其余先行动再用能力。
5. 选牌：对每张可选卡临时套到自己身上，算「最佳行动增量 + 能力增量」，带先手标记 +1.0、百搭 +0.5，取最高分；同分取靠左的一张。
6. Bot 不读取任何隐藏信息。该游戏已加入 `STRATEGIC_AI_GAME_IDS`，Select Game 标 🤖。
7. 单人 A.I. 没有星球，只按规则书的优先级抽牌，拿走的卡进弃牌堆。

## 测试与验收

- `python3 -m unittest tests.test_evergreen`：26 项，覆盖开局（牌池、肥力区、顺位分）、版图计数、轮抽与先手标记、剩卡去向（肥力 / 干旱 / 弃牌）、弃牌堆洗回、行动 A–D 与百搭、生长规则、六种能力与能力轨、湖泊相邻生长、萌芽计分、没有目标的能力必须跳过、`skip_power`、光照与影子方向、规则书的光照示例、最大森林、终局肥力乘大树、轮末暂停与全员确认、整局 Bot 打到 `final_review`、序列化往返、单人 3 张牌与 A.I. 优先级。
- `python3 -m unittest tests.test_help_contract tests.test_hint_contract tests.test_frontend_style_assets tests.test_evergreen`：47 项通过（4 项 skipped）。
- `node --check` 全部改动的 JS、`node scripts/smoke_load.cjs evergreen`、`git diff --check`、`git diff --cached --check`：通过。
- `python3 -m unittest tests.test_room_session`：56 项通过（`app.py` 白名单改动）。
- `python3 -m unittest tests.test_help_contract tests.test_hint_contract tests.test_frontend_style_assets tests.test_evergreen tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata`：57 项通过（4 项 skipped）。
- `python3 -m unittest`（完整套件）：6471 项，15 项失败、4 项跳过。失败都在其他游戏（ark_nova、bomb_busters、halli_galli）和 `tests.test_game_tags`（`marrakech` / `azul_sintra` 缺标签，其他会话在改），没有 evergreen 相关失败。
- 浏览器验收记录见下文。

## UI 验收记录（2026-12-16）

环境：无头 Chrome（Node v26 内置 WebSocket + CDP 驱动，本机没有 Playwright），本地服务 `python3 -m uvicorn app:app --host 127.0.0.1 --port 8791`。房间为 1 真人 + 2 Bot 的 3 人局，两局：一局跑满 14 轮到 `game_over`，一局用于配图、Help / Hint / 过期 step / tooltip。检查宽度：320×640、390×844、1024×900、1440×900。

- 整局：14 轮全部经 UI 完成（选牌 → 行动 Confirm → 能力或 Skip → 轮末小结 → Next Round），`final_review` 后 Confirm 进入 `game_over`。脚本错误 0，页面错误只有 `/favicon.ico` 404。
- 布局：四档宽度在轮抽、行动、终局三个阶段都没有整页横向滚动，也没有越界元素；90 个格子全部渲染；棋盘宽 254 / 324 / 492 / 568px，单格 27 / 35 / 53 / 61px。
- 轮末小结：自动打开，Esc 关闭后可用 Results 重开，Next Round 生效。
- 过期 step：第 2 轮注入过期 step，服务端返回 `This decision is no longer available`，前端等新状态到达后用最新 step 自动重发，行动生效（rejected: true，applied: true）。
- 无目标能力：按钮置灰并显示说明，点 Skip 后本轮正常结束。
- Help：6 个标签页、中英切换、Esc 关闭；390 和 320 下对话框完整落在视口内（380×521、310×602）；两张带编号配图以 `?v=3` 加载（832×2614、736×1133）。
- Hint：4 条建议、3 个跳转按钮；点击跳转后对话框关闭并高亮对应群系卡。
- Explain：13 个可解释目标；解释对话框可 Esc 关闭。
- tooltip：点非交互区（肥力区）显示说明，点卡牌后隐藏。
- Room Control：1024 / 1440 下展开为浮层，棋盘宽度不变（492 / 568px）。

一处测量瞬态：整局脚本在 `game_over` 阶段从 390 切到 1024 后 250ms 量到面板 614px、棋盘 156px（Room Control 在房间离开 `in_game` 时自动展开，视口又同时变化）。在同一个已结束房间里重新测量（+250ms、+1s、+2.5s，结算对话框开与关）都是面板 950px、棋盘 492px、无横向滚动。

## 已知差异与未验证

- 42 张卡的顶部图标分配、版图逐格群系分布是重建项，可能与实体版不同。数据集中在 `game/assets/evergreen/data.json`，拿到实体卡表后改数据即可对齐。
- BGG 权重 2.14 来自 web_search 读取的 BGG 页面，没有用 `scripts/bgg_weight_scrape.py` 复核。
- 实体 iOS / Android 设备和 Windows 字体未实测。
- 双栏网格按视口宽度（≥900px）切换，不是按面板宽度。共享外壳若在桌面把主区压到约 860px 以下，棋盘会被挤小；容器查询加固本次没做。
- 浏览器里只跑了 3 人局，自动点击只覆盖「第一个可用行动按钮 + 第一个可点格子」。A/B/C/D 与六种能力的逐项交互、单人模式和 2 / 4 人局只有后端单测覆盖。
- `tests/game_assets.browser.cjs` 未运行（本机无 Playwright）。
