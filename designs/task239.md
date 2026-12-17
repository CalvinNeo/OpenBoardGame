# Task 239: SETI（搜寻地外文明）

## 目标与范围

在 OpenBoardGame 中实现 Czech Games Edition 2024 年的桌游《SETI: Search for Extraterrestrial Intelligence》（中文名《搜寻地外文明》）**基础版，2–4 人**。包含：

- 后端规则引擎 `game/seti.py`（状态为纯嵌套 Dict、JSON 可序列化）与数据资产 `game/assets/seti/`。
- 专用启发式 Bot（Select Game 中带 🤖 标记）与面向玩家的 Hint。
- 前端 `static/games/seti.{html,css,js}`：Help（中英双语 + 顶部 tab）、Explain（点选具体元素）、Hint（💡，位于 Help 左侧）、浮动提示、原地确认蒙版、轮末暂停与终局计分面板。
- 完整接线、单元测试 `tests/test_seti.py` 与浏览器验收 `tests/seti.browser.cjs`。

不实现的范围：单人模式与 Rival（竞争机构）AI、Space Agencies 扩展、5 人局。

## 规则实现摘要

一局 5 轮。开局每人 5 张手牌、4 信用点(💰)、3 能量(⚡)、4 声望(📣)，并先把 1 张手牌 tuck 成收入（立刻得到该牌的收入类型 1 点）。之后每轮开始每人得 1💰 + 1⚡ 以及全部 tuck 牌的收入。

每回合做 **1 个主行动**，然后做任意多个**自由行动**，最后显式点 End Turn。

| 主行动 | 花费 | 效果 |
| --- | --- | --- |
| Launch | 2💰 | 从地球发射一个探测器到地球格（太空探测器上限 1，科技可提高到 2） |
| Orbit | 1💰 1⚡ | 探测器所在行星入轨，拿轨道奖励；首个轨道器 +3 分 |
| Land | 3⚡（该行星已有轨道器时 2⚡） | 在探测器所在行星或卫星着陆，拿奖励；首个着陆 +1 数据 |
| Scan | 1💰 2⚡ | 在地球所在扇区标 1 个信号并拿 1 个数据，再弃牌列 1 张牌，在该牌对应的扇区再标 1 个信号 |
| Analyze | 1⚡ | 计算机上排填满后清空全部数据，标 1 个数据生命痕迹 |
| Play a card | 牌面右上角 | 支付费用并执行效果；任务牌 / 终局计分牌留在场上 |
| Research | 6📣 | 先旋转太阳系，再拿 1 块科技；首个研究者 +2 分 |
| Pass | 无 | 结束本轮行动；首位 pass 者使太阳系旋转；弃到 4 张手牌并从本轮轮末牌中拿 1 张 |

自由行动：Place data（数据池 → 计算机空格，立刻拿奖励）、Move a probe（每格 1 移动力，离开小行星格 2）、Buy movement（1⚡ → 1🛸）、Card free action（弃牌换右下角资源）、Exchange（2 换 1，可用手牌换）、Buy a card（3📣，牌列或牌库顶）、Complete a mission。

扇区：8 个扇区对应 8 颗恒星，每扇区容量 3 个信号。每标 1 个信号拿 1 个数据（该扇区剩余数据有限），第 2 个信号额外 +2 分。放满时结算：信号最多者拿扇区奖励，平手时后放者胜，第二名保留 1 个信号，所有贡献者 +1📣。

生命痕迹与外星物种：痕迹分信号(📡)、行星(🌍)、数据(📊) 三种。每局随机选 2 个物种板。标在未揭示板的发现格上立刻 +5 分 +1📣；三个发现格填满时揭示物种，贡献者按标记数从该物种牌堆抽牌；揭示后特性对所有人生效并开放 3 个研究格；所有格都满时走溢出格 +3 分。

金色计分板：4 块，随机取 a/b 面。分数达到 25 / 50 / 70 时各标 1 块，越早标分值越高；终局按标记分值 × 完成的套数计分（科技套、科技对、任务数、任务+终局牌对数、收入牌套、收入牌最多、三种痕迹套、扇区胜利+探测器）。

中立里程碑：2 人局 20/30 分各 2 个竞争机构标记，3 人局各 1 个，4 人局无。任一玩家达到阈值时，竞争机构占掉一个发现格。

轮末与终局：全员 pass 后进入 `round_end` 阶段，结算面板展示本轮收入，所有玩家点 Next Round 才开始下一轮。第 5 轮结束后进入 `final_review`，面板列出每名玩家的对局得分、每张终局牌和每块金板的得分明细，以及对局中的逐笔得分记录；所有玩家确认后游戏才结束并出现 Play Again。

## 数据资产

- `game/assets/seti/board.json`：起始资源与花费、三层圆盘 24 格、8 颗行星（含卫星）、8 个扇区、基础计算机列、12 项科技、4 块金板、5 个外星物种。
- `game/assets/seti/cards.json`：153 张牌（123 张主牌 + 30 张物种牌）。每张牌含花费、效果 op 列表、自由行动、两个扇区、收入类型、任务 / 终局字段，以及中英双语文案。
- `scripts/gen_seti_cards.py` 生成 `cards.json`。牌面结构与实体牌一致（花费、主效果、自由行动角、扇区符号、收入、任务 / 终局计分），**但牌张内容是按该结构重建的原创牌组**，使用真实的探测任务与仪器名称，不是对印刷牌组的逐张转写。

## 状态、动作与视图

状态字段（`SetiGame.init_game`）：`stage`（setup / playing / round_end / final_review / finished）、`round`、`order`、`start_index`、`current_index`、`turn_main_done`、`passed`、`ready`、`pending` 队列、`deck`/`discard`/`card_row`/`eor`、`rings.offsets`、`probes`、`sector_positions`、`sectors`、`planets`、`techs`、`gold`、`aliens`、`neutral`、`players`、`log`、`revision`、`review_revision`。

动作 schema 只允许：`launch, orbit, land, scan, analyze, play_card, research, pass, buy_move, move_probe, place_data, discard_card, exchange, buy_card, complete_mission, end_turn, choose, continue, confirm_end`（加上 `revision` 与各自的 uid/planet/moon/probe/ring/sector/tech/give/get/from/option）。服务端校验所有动作与 `revision`；`continue`/`confirm_end` 允许使用 `review_revision..revision` 区间内的版本号，避免结算面板因机器人先确认而失效。

需要选择的事情统一进入 `pending` 队列（tuck、弃牌、轮末牌、扇区、牌列牌、科技、痕迹、金板、兑换选牌），由 `choose` 动作按 option id 解决；每个卡牌类选项都带完整 `card_data`，前端直接渲染牌面。

公共视图隐藏他人手牌与未揭示物种身份；`hint` 字段由后端给出（`{action, priority, en, zh}`）。

## Bot 与 Hint 设计

Bot 与 Hint 共用同一套评估（`game/seti.py` 中约 130 行，属于简单 AI，设计直接写在本文件）：

1. **资源估值**：`_op_value` / `_reward_value` 给信用点、能量、声望、数据、移动力、分数、手牌、tuck、痕迹定权重；`_cost_value` 扣掉花费。
2. **主行动候选**：对 launch / orbit / land / scan / analyze / play_card / research / pass 逐个打分。行星与扇区按奖励和是否已被他人领先加权（`_sector_score`）；科技按类型补缺和首研奖励加权（`_tech_value`）；牌按效果估值（`_card_value`）。
3. **探测器移动**：`_best_target_distance` 计算到“尚未入轨/着陆的行星”的距离，朝最近目标走一步（`_bot_pick_move`）。
4. **pending 决策**：`_bot_pending` 对扇区按“我方标记数 + 剩余数据 + 奖励”排序，对牌按保留价值排序，对痕迹优先未揭示板的发现格，其次已揭示板的研究格，最后溢出格。
5. **Hint**：`_hint` 对玩家复用 `_bot_decide` 的首选动作，并用 `_describe_action` 生成一句人话理由（中文 / 英文），附带优先级（high/medium/low）。前端 Hint 对话框再补充当前分数与下一块金板门槛、手牌数与 pass 上限、数据池与剩余棋子。

## 前端设计

- **布局**：桌面端（≥900px）两列同时展示太阳系 / 卡牌 / 研究 / 玩家四个区域；手机端用 4 个 tab（System / Cards / Lab / Players）。有 pending 选择时自动切到相关 tab，并在 tab 上加提醒条。
- **太阳系**：3 层圆盘 × 8 格，按当前旋转位置与 8 个扇区表头对齐；格内显示行星代码、已入轨/着陆的棋子、探测器、📣 格与缺口斜纹。可移动的目标格用虚线高亮。
- **原地确认**：所有行动都在对应板块上开半透明蒙版（Confirm / Cancel），点周围空白或按 Esc 取消；Pass / End Turn 这类大按钮不二次确认。没有专门的 ACTION 区，也没有 Clear Selection 按钮。
- **Help / Explain / Hint**：使用共享组件 `obgCreateHelp` / `obgCreateExplain` / `obgCreateHint`。Explain 模式下每个格子、卡牌、行星、扇区、科技、物种板、金板、玩家面板都有具体解释；非交互图标（花费、资源、标记等）支持悬停/点击 3 秒浮动提示。
- **轮末与终局**：`<dialog>` 结算面板；轮末显示每名玩家下一轮的收入与当前分数；终局显示每名玩家的得分来源明细表与可展开的对局得分记录；全体确认后才出现 Play Again。
- **状态栏**：轮次、轮到谁、还欠不欠主行动；轮到你时给 Room Control 的 dock 加红框提示（`body.seti-needs-action`）。
- **文案**：界面 chrome（按钮、caption、tab、状态栏）用英文；牌名、行星名、恒星名、科技、物种、日志、Help、Explain、Hint 跟随语言开关中英双语。
- **按需加载**：`GAME_ASSETS.seti` 带 `loadOnStart: true`，大厅阶段不加载游戏文件，开始对局后才加载（避免大厅阶段就拉取素材）。

## 接线清单

- `game/seti.py` → `game/definitions.py`（注册 name="SETI", name_zh="搜寻地外文明", turn_mode="turn"）→ `game/__init__.py`
- `game/tags.py`（`GAME_TAG_IDS["seti"] = ("euro",)`）→ `game/ai_metadata.py`（`STRATEGIC_AI_GAME_IDS` 加 `"seti"`）→ 重跑 `scripts/gen_dev_order.py`
- `static/games/seti.{html,css,js}` → `static/game_assets.js`（`GAME_ASSETS.seti`）→ `static/index.html`（`#setiHeaderActions`、`#setiPanel` 容器与 `game_assets.js?v=`）→ `static/app.js`（`renderGameState` 分发 `window.renderSetiGameState`）
- `static/room.js`（`GAME_WEIGHT.seti = 3.85`，取自 BGG averageweight 3.8461）→ `scripts/bgg_weight_scrape.py`（`GAME_URLS["seti"]`）
- `app.py`：seed 隐藏白名单与 `notify_confirmed_end` 白名单加 `"seti"`
- `tests/test_seti.py`、`tests/seti.browser.cjs`

## 测试与验收

- `python3 -m unittest tests.test_seti`：25 个用例（初始化与牌库守恒、每个主行动与自由行动、pending 选择、轮末/终局流程、视图隐私、动作校验、Bot 整局、序列化、注册与元数据）。
- `python3 -m unittest tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order tests.test_ai_metadata`
- `node --check static/games/seti.js`、`node scripts/smoke_load.cjs seti`
- `ROOM_TEST_URL=... node tests/seti.browser.cjs`：无 Playwright，直接用 CDP 驱动 headless Chrome。检查 320/390/1024/1440 四档宽度下的横向溢出、越界、裁切与重叠，以及 tuck 原地确认（Confirm / Cancel / 点空白取消）、Help tab 与中英切换、Explain、Hint、3 秒浮动提示、主行动蒙版、轮末暂停、终局计分明细与全员确认后才出现 Play Again。截图写入 `tmp/seti/`。

## 取舍与未实现项

- 牌组为按实体牌结构重建的原创内容（见上）。
- 三层圆盘的旋转与缺口推移采用简化模型：内层先转，停在缺口格上的探测器在旋转时被外层带着走；不模拟实体版更细的推移细节。
- 扇区结算采用“多数者胜、平手后放者胜、第二名留 1 个标记、贡献者 +1📣”的自洽实现。
- 竞争机构（中立里程碑）只做“占掉一个发现格”的简化，不实现完整的 Rival 行动。
- 外星物种专属规则为简化版，5 个特性（研究格加分、物种牌不占手牌上限、卫星着陆、回合 +1 移动力、收入 +1 数据）均已生效，但没有更细的专属牌效果。
- 不含单人模式、Space Agencies 扩展与 5 人局。
- BGG 复杂度权重 3.85 为抓取时的 averageweight，后续可能变化。

## 验收记录（2026-12-16）

### 改动文件

- 新增：`game/seti.py`、`game/assets/seti/board.json`、`game/assets/seti/cards.json`、`scripts/gen_seti_cards.py`、`static/games/seti.html`、`static/games/seti.css`、`static/games/seti.js`、`tests/test_seti.py`、`tests/seti.browser.cjs`、`designs/task239.md`。
- 接线（各文件只改 SETI 相关行）：`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`（重跑生成）、`app.py`（seed 隐藏白名单、`notify_confirmed_end` 白名单）、`static/game_assets.js`（`GAME_ASSETS.seti`，`seti.js?v=4`、`seti.css?v=4`、`seti.html?v=1`）、`static/index.html`（`#setiHeaderActions`、`#setiPanel`、`game_assets.js?v=561`）、`static/app.js`、`static/room.js`、`scripts/bgg_weight_scrape.py`。

### 检查过的宽度与交互

- 宽度：320、390（手机，触摸模拟）与 1024、1440（桌面）。每个宽度检查横向溢出、元素越界、格子裁切、卡牌 / 扇区 / 行星 / 科技 / 金板 / 物种板 / 玩家面板互不重叠；320 / 390 逐个检查 4 个 tab；结算对话框在 320 / 390 下表格不裁切、不溢出。
- 交互：开局 tuck 的原地确认蒙版（Confirm / Cancel / 点空白取消）；没有 Clear Selection 按钮；主行动在对应板块原地确认；Help 顶部 tab 与中英切换、Esc 关闭；Explain 模式问号光标、点元素弹解释且不触发行动、Esc 关闭；Hint 在 Help 左侧、给出优先级与理由、中英双语；被动图标手机点击 3 秒浮动提示、桌面悬停提示、可交互控件点击不出提示；滑动不触发行动；轮末暂停且全员点 Next Round 后才进下一轮；终局计分明细、全员确认后才出现 Play Again。

### 运行的检查

- `python3 -m unittest tests.test_seti`：25 通过。
- `python3 -m unittest tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order tests.test_ai_metadata`：22 通过（4 skipped）。
- `python3 -m py_compile game/seti.py`、`node --check static/games/seti.js`、`node scripts/smoke_load.cjs seti`、`node --check tests/seti.browser.cjs`、`git diff --check`。
- `python3 -m unittest tests.test_seti tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order tests.test_ai_metadata tests.test_room_session`：103 通过（4 skipped）。
- `ROOM_TEST_URL=http://127.0.0.1:8793 node tests/seti.browser.cjs`：121 / 121 通过（含四档宽度布局、上述交互、Explain 内容深度检查与 Play Again 重开一局），截图在 `tmp/seti/`。

### DEV_GUIDE 合规

完全遵守：没有游戏内的开局配置控件、没有专门的 ACTION 区、没有 Clear Selection 按钮、玩家用颜色 + 形状标记 + 全名、Help / Reconnect 同行、对话框支持 Esc、轮末暂停与终局详尽计分、非游戏 chrome 用英文、无整页横向滚动。

### Explain 加深（2026-12-16 追加）

Explain 不只说明「这个元素是做什么的」，还要说明「它上面显示的内容是什么意思」（task40.md 原则）。实现分三层：

1. **容器词条**（`SETI_EXPLAIN`）：牌列、手牌、太阳系、扇区表、行星、实验室、玩家面板、tab、状态栏等，说明这块区域的作用。
2. **每实例动态词条**（渲染时写入 `SETI_EXPLAIN` 并设 `data-seti-explain`）：
   - `card:<uid>`（区分牌列 / 轮末牌 / 手牌）：牌名、Play 与 Free action 的区别、花费、主效果、任务或终局计分、收入、两个扇区、物种牌说明，以及当前能否操作。
   - `sector:<id>`：这颗恒星在扇区表中的作用、已标信号与容量、剩余数据、满额奖励、当前领先者。
   - `planet:<id>`：轨道与着陆奖励、首轨 / 首陆奖励归谁、着陆位、卫星、探测器是否在位。
   - `cell:<ring>:<pos>`：圆盘旋转、移动花费、小行星 / 缺口 / 📣 格、当前探测器与可移动高亮。
   - `tech:<id>`、`alien:<index>`、`gold:<id>`、`computer:<i>:<which>`、`res:<key>`、`player:<pid>`、`mission:<uid>`、`col:<key>`（结算表列头）、`tab:<id>`：都同时给出规则含义与当前数值 / 状态。
3. **行动按钮带上下文**（`act:<act>@<hostKey>`）：先说这个行动的意义、花费与副作用，再接「Applies to / 作用对象」——把宿主（牌、行星、扇区、科技、物种板、金板、任务、格子、计算机格）的内容说明拼上；当前不能点时说明原因。

Explain 模式下所有可解释元素带问号光标与虚线描边（`body.obg-explaining #setiPanel .obg-has-explanation`）。Explain 模式开启时会吞掉点击（设计如此），所以要先退出 Explain 模式才能切换 tab。

检查：`tests/seti.browser.cjs` 追加 14 条 Explain 内容深度断言（牌列牌、手牌、资源 chip、扇区、行星、格子、科技、物种板、金板、计算机格、玩家面板、tab、行动按钮带上下文等），整脚本 121 / 121 通过；`tests.test_help_contract` 与 `tests.test_frontend_style_assets` 通过；`node --check static/games/seti.js`、`node scripts/smoke_load.cjs seti` 通过。资源版本号同步升到 `seti.js?v=4`、`seti.css?v=4`、`game_assets.js?v=561`。

### 未检查项与例外

- `tests/game_assets.browser.cjs`（Playwright 版按需加载检查）未运行：本机没有 Playwright；按需加载改由 `tests/seti.browser.cjs` 检查（大厅阶段不加载 `seti.*` 文件，开始对局后才加载）。
- 完整 `python3 -m unittest` 的结果见交付说明（共享文件有改动，故运行了全量套件）。
- 例外：牌组为按实体牌结构重建的原创内容；圆盘推移、物种特性与竞争机构为简化模型（见“取舍与未实现项”）。
