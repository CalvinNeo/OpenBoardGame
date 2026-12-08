# Task 186：铁路环游（Ticket to Ride）

## 玩法方案

- 还原 Alan R. Moon《Ticket to Ride》（Days of Wonder），2–5 人，默认 **2004 北美基础版**，开局也可选择 **经典欧洲版**，欧洲差异见后文。游戏目录保留北美基础版的 BGG Weight 1.82（`scripts/bgg_weight_scrape.py` 实测 1.8179）。
- 地图为 36 座城市、100 段线路、30 张目的地车票，全部按公开出版的北美地图逐条录入：
  - 线路颜色分布为 8 种颜色各 7 段 + 44 段灰色（🎨 任意颜色），共 100 段；其中 22 组为并行双线。
  - 长度 1–6，分值 `1→1 · 2→2 · 3→4 · 4→7 · 5→10 · 6→15`。
- 组件：110 张火车牌（8 色各 12 张 + 14 张 🚂 Locomotive 万能牌）；每人 45 辆 🚃 车厢、4 张起手牌、3 张 🎫 车票（至少保留 2 张）。
- 北美每回合三选一，欧洲另可建造车站：
  1. **抽火车牌**：抽 2 张，明牌／牌堆任意组合。拿走明牌中的 🚂 时本回合只能抽这一张；从牌堆抽到 🚂 仍可再抽一张。明牌被取走后立即补牌；明牌同时出现 3 张 🚂 时全部弃掉重发。
  2. **认领线路**：打出与线路长度相同的同色牌，🚂 可补足差额。灰色线路可用任意一种颜色，但所有牌必须同色。
  3. **抽目的地车票**：抽 3 张，至少保留 1 张，其余放回牌堆底。
- 双线规则：同一玩家永远不能占同一对双线的两条；2–3 人局中一条被占后另一条对所有人关闭，4–5 人局两条都可被不同玩家占据。
- 终局：有人回合结束时 🚃 降到 0／1／2，进入 Final Round，**每位玩家（含触发者）再行动一次**，然后结算。该条以 Days of Wonder 英文规则为准（多方信源在此处说法不一致，已按官方规则书写并写入单元测试）。
- 北美结算：线路分 + 完成的 🎫 分值 − 未完成的 🎫 分值 + 最长连续线路 10 分。最长线路可绕圈、可重复经过同一城市，但同一节车厢不能算两次；并列者都得 10 分。平分先比完成的 🎫 数量，再比是否持有最长线路。

## 判定与校验

- 服务端全量校验：回合归属、阶段、抽牌来源（`deck` / `face_up`）、明牌下标、支付牌型、手牌持有量、剩余车厢、双线归属。
- 支付牌型归一化后必须满足：总张数等于线路长度；除 🚂 外最多一种颜色；该颜色必须等于线路颜色（灰色线路除外）。
- 抽牌堆耗尽时把弃牌堆洗回；两堆都空时不再允许抽火车牌，`get_legal_actions` 只返回其余选项，全都没有时返回 `pass`。
- 车票保留数量：开局 ≥ 2，游戏中 ≥ 1；北美未保留的票放回牌堆底，欧洲开局未保留的票移出本局，欧洲局中未保留的票仍放回牌堆底。
- 所有动作都带 `revision`；`setup` 阶段是同时选票，为了容忍并发提交，该阶段不校验 `revision`。
- 种子只留在服务端：`ticket_to_ride` 已加入 `app.py` 的 `game_config` 过滤白名单，避免洗牌种子被广播出去。

## 状态与并发

- `phase`：`setup`（同时选票）→ `playing` → `final_round` → `game_over`。
- `stage`：`action` → `drawing`（`draws_left` 剩余抽数）／`choosing_tickets`（`pending_tickets` 待选票）／`tunnel`（欧洲隧道追加支付）。
- `order` 是从起始玩家开始的座位顺时针序列；`final_turns` 记录终局还剩谁没行动。
- 私有信息：手牌、已保留车票、待选车票只在 `get_public_view` 里对本人返回；`game_over` 后全部公开。`app.py` 的 `_public_bot_action` 对本游戏只回传 `type`，防止 Bot 的选票被广播。
- 公开信息：`claimed` 线路归属、明牌、牌堆／弃牌堆张数、每人车厢数与手牌张数。抽牌堆顺序与票堆顺序从不出现在视图里（浏览器测试断言 `'deck' in view === false`）。

## Bot

设计约 190 行，按 DEV_GUIDE 要求直接写在本文件，不另开文档。

- **规划**：对每张未完成的车票，在「对手已占与自己占用的双线兄弟线路」被剔除的图上跑 Dijkstra；**自己已铺的线路代价为 0**，因此规划天然识别已完成的部分，不会重复铺路。这是关键修正：早期版本把自己已占线路当作障碍，导致自对弈 30 局的车票完成率只有 12.1%。
- **认领优先级**：`线路分/长度 + 0.20×长度` 为基础分，在车票路径上的线路额外 `+8`（长票再 `+3`），一端已接到对手网络的再加 `0.7`。只要规划内的线路付得起就立刻认领；规划外的高分线路只在手牌冗余（≥26 张）、车票全部完成或已进入终局时才铺。
- **抽牌**：按规划缺口给明牌打分，🚂 在手牌 < 26 张时权重最高；第二次抽牌时明牌 🚂 被服务端拒绝，改为抽牌堆。
- **选票**：枚举所有合法子集，代价为并集里尚未占用的线路总长度，得分 `Σ分值 − 1.35×代价 − 4×超预算`，预算为剩余车厢 − 10（开局）／− 6（局中）。中盘抽票很保守（仅在当前车票全部完成且车厢 ≥ 30 时才会抽）。
- 北美版本实测（每种人数 6–8 局自对弈）：车票完成率 **99.4%**，胜者平均 99–109 分（区间 88–128），剩余车厢 1.7–3.5 辆；此数据不代表欧洲策略强度。

## 交付文件与显示约定

- 后端：`game/ticket_to_ride_data.py`（地图静态数据）、`game/ticket_to_ride.py`（规则引擎）、`game/ticket_to_ride_ai.py`（Bot）；注册在 `game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`；`app.py` 增加种子过滤与 Bot 动作脱敏。
- 前端：`static/games/ticket_to_ride.{html,css,js}`，接入 `static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`（`GAME_WEIGHT = 1.82`）；BGG 链接登记在 `scripts/bgg_weight_scrape.py`。
- 界面主体是 SVG 地图：线路画成一串车厢格，已被认领的填成玩家颜色，可认领的加粗描边。城市名的摆放位置由离线求解器逐城计算（`tmp` 脚本，代价 = 与其他标签的重叠面积 ×4 + 与线路段的重叠 ×0.55 + 偏移距离），36 个标签互不重叠、也不压住线路；偏移超过 15 单位时补一条虚线引线。
- 【原地确认】点地图上的线路会在该线路上方弹出 Claim／Cancel 蒙版；支付方案每种可用颜色只给一个「尽量少用万能牌」的组合，再配 🚂 加减器在「同色牌 ↔ 万能牌」之间调整，因此不需要穷举 26 种组合。
- 点击地图空白处或按 Esc 取消选择，不提供 Clear Selection 按钮。
- Help 与 Explain 统一走 `static/games/shared_help.js`（`designs/task40.md` + `designs/help_explain_guide.md`），满足六条要求：内置中英切换（R1）、`basic` 三句基本规则（R3）、五个章节自动出 tab（R6）、图标一律写成 `车厢(🚃)` 形式（R4）、终局与计分单独成章（R5）。
- 图标：🚃 车厢、🃏 手牌、🎫 车票、🚂 万能牌、🎨 灰色线路、🂠 抽牌堆、♻️ 弃牌堆、🏆 获胜。
- **没有任何「ACTION」区**（DEV_GUIDE「通用的交互」）。三个回合行动全部在各自板块内完成：
  + 抽火车牌 → 直接点 CARD MARKET 里的明牌或牌堆(🂠)。
  + 认领线路 → 点 MAP 上的线路，线路名、支付方案、🚂 加减器、Claim／Cancel 全部落在那条线路旁边。
  + 抽目的地车票 → `🎫 Draw 3` 按钮在 YOUR TICKETS 标题行；抽到的 3 张票就地出现在该板块顶部，勾选后按板块内的 `Keep N` 确认。
  选票从弹窗改成板块内内联，是一个实质性改进：新票下方紧接着显示已保留的车票，玩家可以直接判断新票是否与旧票顺路，而这正是这个决策需要的上下文，弹窗会把它挡住。板块在待选时加橙色描边提示。
- 整个游戏因此没有弹窗，`ticketToRideDialog` 已从 `static/games/ticket_to_ride.html` 与 `static/index.html` 中移除。
- 地图视口遵守 DEV_GUIDE「对特殊前端元素的要求 → 地图」：
  + **放缩 / Fit / Origin**：`−` `+` 缩放，`Fit` 把整张地图收进视野，`1:1` 按原始比例显示（一个地图单位对应屏幕一个像素）。
  + **padding 禁止太大**：视口不再用整块 `0 0 1000 640` 画布，而是按 36 座城市圆点与标签的实际包围盒求解，默认视图去掉约 21% 的空白边距。
  + **手机端尽可能占据一屏**：新增 `⛶` 全屏地图模式，只保留缩放控件与认领面板，其余板块全部 dock 掉。由于棋盘比手机屏幕宽得多，全屏模式把 viewBox 贴合屏幕比例，横向裁切并由拖动浏览，避免上下留出大片空白；非全屏时地图高度为 `clamp(240px, 42vh, 420px)` 并同样以填充方式取景，`Fit` 仍可一键看全图。
  + **电脑端地图优先展示**：两列布局改为 `1.75fr / 1fr`，地图高度上限 `min(64vh, 640px)`。
- 手机端顶部状态压缩为一行（回合 + 轮到谁 + 牌堆信息），四项统计在窄屏隐藏文字只留图标与数字。

## 验收记录（2026-11-08）

- 修改文件：`game/ticket_to_ride_data.py`、`game/ticket_to_ride.py`、`game/ticket_to_ride_ai.py`、`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`、`app.py`、`scripts/bgg_weight_scrape.py`；`static/games/ticket_to_ride.{html,css,js}`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`；`tests/test_ticket_to_ride.py`、`tests/ticket_to_ride.browser.cjs`、`tests/ticket_to_ride_live.browser.cjs` 和本方案。
- `python3 -m unittest tests.test_ticket_to_ride`：30 项通过。定向回归（frontend_style_assets / game_dev_order / game_tags / ai_metadata / game_names / frontend_script_names / room_session）：98 项通过。
- 视口检查 320 / 390 / 1024 / 1440 px，覆盖 `setup`、`setup_waiting`、`turn`、`claim`、`drawing`、`waiting`、`tickets`、`over`、`long_names`、`two_players`、`five_players` 共 11 个合成视图，另加板块内选票、选中线路、Help 弹窗、全屏地图四个交互态：均无横向溢出、无板块重叠、无内容溢出容器，Help／Reconnect 按钮不换行。
- 无 ACTION 区验收：页面里不存在 `.ttr-dialog` 或任何独立操作栏；选票态断言 `#ticketToRideTickets` 内同时有 3 张待选票与 2 张已保留票、`Keep N` 按钮在板块内、抽票按钮在待选时隐藏。
- 地图视口断言：`Fit` 的 viewBox 宽度落在 900–1010 之间且左边距被裁到 20 以内（证明按内容取景而非整块画布）；`1:1` 的 viewBox 宽度与地图元素像素宽度相差 < 2；手机端首屏 viewBox 宽度 < 900（证明是填充取景而非上下留白）；全屏模式地图高度 > 500px。
- 交互检查：Help 中英切换与章节 tab、Explain 模式（含对 disabled 元素解释）、Esc 关闭、桌面悬停提示、手机点击 3 秒提示、点空白取消选择、地图拖动不误选线路、地图触摸拖动不滚动页面（`scrollY === 0`）、明牌 🚂 作为第二张时被禁用、Claim 后发出合法的 `claim_route` 动作、Fit／1:1／全屏三个视口控件的往返切换。
- 真实服务端端到端（`tests/ticket_to_ride_live.browser.cjs`）：建房 → 加 2 个 Bot → 开始 → 选票 → 58 个真人回合（抽牌／认领线路／抽车票交替）→ 终局结算，全程无 `system:error`、无 pageerror；并断言选票期间其他玩家的手牌与车票始终为 `null`。
- 全量 `python3 -m unittest`：在 `HEAD` 的干净 worktree 上跑过基线，11 项失败（ark_nova_integration 5、ark_nova_maps 1、guandan_bot 1、halli_galli 4）与本次改动无关；本次改动后失败数与基线一致，未新增失败。
- 未检查：iOS / Android 真机；本机无 Playwright，用 `playwright-core` + 系统 Chrome 跑两个 `tests/*.browser.cjs`。
- 保留例外：Room Controls 收起时，游戏 Explain 按钮会被移入 RC 的 Dock（`designs/room_control.md` 规定行为），因此面板头部只并排显示 Help 与 Reconnect。

## 欧洲地图与开局选择（2026-12-06）

### 规则与数据

- 采用经典 Europe 规则，不混用 2026 改版的平手规则。依据 Days of Wonder [经典英文规则书](https://cdn.svc.asmodee.net/staging-daysofwonder/uploads/2024/07/7202-T2RE-Rules-EN.pdf)，对照出版地图和目的地车票核对线路与分值；只录入事实数据，界面由 SVG 自绘，未引入商业美术素材。
- `game/assets/ticket_to_ride/europe.json` 包含 47 座城市、101 段线路、46 张车票（40 普通、6 长途），含 18 段隧道、13 段轮渡。8 格线路计 21 分；Stockholm–Wien 票值 11 分；6 格且需 2 张万能牌的跨海线路是 Palermo–Smyrna。
- 欧洲开局每人发 1 张长途票和 3 张普通票，至少留 2 张，可以留全 4 张，也可以舍弃长途票。未发出的长途票及开局未保留票移出本局；后续抽 3 留至少 1，未保留票放回普通票堆底。
- 轮渡必须支付标记数量的万能牌(🚂)，其余用一种颜色或更多万能牌支付。所有限制由服务端校验。
- 尝试隧道(⛰️)先确定基础支付，最多翻开 3 张火车牌，匹配原支付颜色或万能牌的每张追加 1 张费用。基础支付全是万能牌时只匹配万能牌。原支付暂不扣除，翻牌暂不进入弃牌堆，补牌时不能重复翻到本次已翻牌。追加支付成功后扣除全部费用；放弃保留手牌但消耗回合；翻牌最终进入弃牌堆。无追加费时直接认领，两堆不足 3 张时按实际翻牌判定。
- 欧洲每人 3 座车站(🚉)，第一／二／三座分别需 1／2／3 张同色牌，可用万能牌替代。城市不能已有任何人的车站，可在未连接自己铁路的城市建站，不消耗车厢或增加线路分。
- 每站可借用该城相邻的一条对手线路用于车票连通，同一站对所有车票必须使用同一条线路。服务端枚举统一分配，优先最大化完成票的总分，再最大化完成张数；终局展示借用线路。不改变线路归属，不计最长连续线路。未建造的每座车站加 4 分。
- 欧洲平手顺序为总分、完成票数、未使用车站数、最长线路奖励，仍平手则共享胜利。

### 配置、存档与 Bot

- Room Control → Room 提供 `Map`，可选 `North America · 北美`／`Europe · 欧洲`，默认北美；只在对应游戏大厅显示。Ready 更新不覆盖本地选择，开局、离房及切换游戏后隐藏，断线禁用。主板只显示地图名称，不提供开局配置。
- `getTicketToRideConfig()` 经公共 Start 载荷发送 `{"map":"europe"}`。服务端拒绝未知地图，开局写入 `room.game_config`，Reopen 保留地图。
- 状态版本为 2，存储 `map_id`、车站和待结算隧道；无新字段的旧存档继续按北美读取。公开视图按地图给出城市、线路、车票与计分表，不公开洗牌种子、牌堆顺序或对手私有手牌／车票。
- Bot 的路径、票价、并行线路与付款计算改为使用所选地图。轮渡预留强制万能牌，隧道合法追加或放弃，车站能解开被阻断车票且净得分有利时优先建造，并有无其他行动时的合法建站回退。已有战略 AI 标记不变。

### 界面与验收

- 改动文件：`game/assets/ticket_to_ride/europe.json`、`game/ticket_to_ride_data.py`、`game/ticket_to_ride.py`、`game/ticket_to_ride_ai.py`、`app.py`；`static/games/ticket_to_ride.html`、`static/games/ticket_to_ride.js`、`static/games/ticket_to_ride.css`、`static/games/shared.js`、`static/game_assets.js`、`static/index.html`；`tests/test_ticket_to_ride.py`、`tests/test_room_session.py`、`tests/ticket_to_ride.browser.cjs`、`tests/ticket_to_ride_live.browser.cjs` 与本文件。不包含同一工作区其他游戏的并发改动。
- 主体仍为地图，不增加 ACTION 区或独立规则长文。虚线标识隧道，线路中的万能牌标记表示轮渡要求，方形站标表示车站。建站选择与支付锚定城市，隧道追加支付锚定线路，Escape 可暂时收起并通过 `Review tunnel` 恢复，不能借关闭跳过决策。
- Help 提供中英欧洲规则章节，计分与基础说明同步欧洲差异；Explain 覆盖轮渡、隧道、车站及禁用控件。地图全图 Fit 状态允许页面滑动，放大后接管触摸平移；移出地图抬起／取消会终止拖动且不误选线路，点空白或 Escape 取消建站选择。
- Python 专项 `python3 -m unittest tests.test_ticket_to_ride` 55 项通过，加上欧洲开局／Reopen 与未知地图拒绝的 2 项房间回归，共 57 项通过。覆盖 2–5 人初始组件、起手留 4 票、起始移票／局中回底、隐私、跨地图动作拒绝、轮渡强制万能牌、隧道追加／放弃／全万能牌／缺牌洗牌／8 格／最后回合、车站费用与唯一占位、一致借线与最长线路排除、欧洲加分平手规则、新旧存档及 2／5 人 Bot 完整对局；每次 Bot 行动检查 110 张火车牌守恒。
- `tests/ticket_to_ride.browser.cjs` 通过，覆盖原有 11 个北美视图与欧洲选票／行动／隧道／建站／终局，在 320／390／1024／1440px 检查无页面横向滚动、无板块重叠、Help／Reconnect 同行，并验证支付／放弃／Review／Escape、轮渡约束、站标与结算、双语 Help、Explain、悬停／触摸提示、Fit／1:1／全屏及拖动。新增真实触摸断言：放大地图滑动不滚页、Fit 滑动滚页且 viewBox 不变；鼠标拖出地图释放后不再跟随移动，也不误选线路。使用 `playwright-core` 和系统 Chrome，截图已人工复核。
- 真实服务端 `tests/ticket_to_ride_live.browser.cjs` 的欧洲、北美均完成建房 → 选地图 → Ready → 加 2 Bot → 选票 → 对局 → 终局 → 刷新重连；以最终规则重新启动服务后，欧洲最近一次 72 次真人操作，北美 60 次。四档宽度验证 Room 内地图选择与标签同行、Ready 保留、开局后隐藏；无 `system:error`／页面异常，私有牌保持隐藏。
- `node --check`（游戏脚本、公共 Start、两份浏览器脚本）及 `node scripts/smoke_load.cjs ticket_to_ride` 通过。游戏专属文件的 `git diff HEAD --check` 通过，最终 `git diff --check` 通过；全仓 `git diff --cached --check` 仍被其他游戏 Help 资源清单的并发暂存尾随空格阻断，未修改其他任务的暂存内容。
- 定向共享回归：前端样式／脚本命名／房间会话 59 项、开发顺序／AI 目录／游戏命名 8 项以及 Help 合约 11 项通过。Help 合约早期曾被并发新增的 `cv_life` 解释项阻断，最终完整重跑已通过。
- 公共按需加载浏览器脚本 `tests/game_assets.browser.cjs` 在首页脚本列表断言失败：测试只期望 `shared.js`，而当前首页也加载既有的 `shared_help.js`／`shared_effects.js`，尚未进入游戏资源检查。本游戏脚本的实际按需加载已由自己的浏览器回归覆盖，未修改不属于本需求的公共测试预期。
- 全量 `python3 -m unittest` 实跑 5671 项，耗时 830.923 秒，18 项失败：`ark_nova_integration` 5、`ark_nova_maps` 1、`bomb_busters_missions` 4、`cv_life` 1、`entropy_cats` 1、`game_tags` 1（Marrakech 缺标签）、`halli_galli` 4、`heat_integration` 1（Heat 配置种子公开）。均不在铁路环游测试中，本次未修改对应模块。工作区存在其他任务的并发改动，该结果不作为干净基线比较，不宣称全量通过。日志保存在忽略目录 `tmp/ticket-to-ride-europe/full-unit.log`。
- 验收范围及例外：本机 Python 3.9、Chrome 桌面与移动触摸模拟通过，未检查 Python 3.11 或 iOS／Android／Windows 真机；RC 收起时 Explain 继续按公共规范移入 Dock。本次相关 DEV_GUIDE 布局与交互已检查，但全项目测试和公共按需加载回归未全通过，不能宣称 DEV_GUIDE 全面验收完成。

## 局势 Hint（2026-12-07）

### 行为与优先级

- 游戏标题栏新增文字按钮 `Hint`，紧邻问号 Help 的左侧。窄屏优先压缩游戏名称，Reconnect、Hint、Help 保持同行；Explain 继续遵循 Room Control 的 Dock 行为。
- 提示为只读弹窗，按照当前阶段列出可执行选择、编号优先级及理由，不直接提交行动。支持中文／英文、键盘打开、Close、Escape、点击遮罩关闭及焦点返回。语言与 Help 共用，打开时收到新局面会刷新建议并保留正文滚动位置。
- 开局及局中选票枚举合法保留组合，考虑票面收益、可用连线、共用线路、剩余车厢及终局风险。抽牌阶段只建议合法的后续抽牌，第二张不会推荐明牌万能牌；行动阶段比较兑现车票、关键线路、补充手牌、抽取新票及欧洲建站。
- 铺路建议展示支付、车厢和线路分，评估车票从扣分变加分的净改善、目标路径及公开抢线压力，并提醒触发最后一轮的风险。欧洲轮渡计入强制万能牌，隧道说明基础支付后的追加余量，翻牌后仅比较合法追加与放弃。
- 车站建议枚举每站借一条相邻对手线路的一致方案，扣除失去的 4 分未用车站奖励，再与铺路、抽牌比较。净改善较小的建站不会仅因能完成车票而压过收益更高的铺路；无即时帮助时说明保留车站的理由。
- 只使用本人手牌／车票和公开地图，不读取对手私有数据、牌堆顺序或种子。等待、旁观、终局不列可执行行动；断线或等待行动确认时标明建议的状态限制。明确说明这是启发式排序，不保证最优，也不会替玩家操作。
- 新增纯函数脚本 `ticket_to_ride_hints.js`，只导出游戏前缀函数，置于主脚本之前按需加载。弹窗仍位于游戏模板，样式限定本游戏；同步更新资源清单及首页清单缓存版本，不改服务端规则或 Bot。

### 验收记录

- 修改文件：`static/games/ticket_to_ride_hints.js`、`static/games/ticket_to_ride.js`、`static/games/ticket_to_ride.html`、`static/games/ticket_to_ride.css`、`static/game_assets.js`、`static/index.html`、`tests/ticket_to_ride_hints.cjs`、`tests/ticket_to_ride.browser.cjs`、`tests/ticket_to_ride_live.browser.cjs`、本文件。保留其他任务的并发修改，不改公共样式、README 或游戏规则。
- `node --test tests/ticket_to_ride_hints.cjs`：23 项通过，覆盖优先级与得失分、动作合法性、手牌及线路缺口、选票、最后一轮、轮渡、隧道、车站一致借线、双语、只读与隐私。真实规则生成的所有浏览器夹具中，每条 Hint 动作另交给服务端 `apply_action` 校验通过。
- `tests/ticket_to_ride.browser.cjs` 通过：320／390／1024／1440px 检查两图各阶段、标题栏和 Hint 弹窗无横向溢出或新增板块重叠；另检查 390×420 矮视口的正文内部滚动、标题固定。截图位于忽略目录 `tmp/ticket-to-ride-ui/`，已人工复核。
- 交互覆盖 Hint 懒加载顺序、中文／英文切换、打开时局势更新、反复 Escape／重开、Enter、遮罩关闭、焦点返回、切游戏关闭、Explain 退出、断线提示／重连、触摸打开／关闭且不发动作；Escape 只关闭 Hint，不取消底层隧道决策。保留并通过原有 Help／Explain、支付、车站和地图 Fit／缩放／触摸拖动回归。
- 真实服务端完整对局 `tests/ticket_to_ride_live.browser.cjs`：北美 57 次、欧洲 62 次真人操作后结算，涵盖开局 Hint、选票、两 Bot 对局、终局及刷新重连后的 Hint；无页面异常或 `system:error`。对局脚本改为在实际可命中的线路线上取点击位置，避免交叉线路中心落点导致的测试停滞。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names`：17 项检查，成功，跳过 2 项。相关 5 份 JS／CJS 的 `node --check`、两份游戏脚本的 `smoke_load.cjs` 及 `git diff --check` 通过。UI-only 未重跑全量 Python 游戏逻辑测试。
- DEV_GUIDE 验收范围：本次相关布局、非游戏 UI 英文、Hint 位置、Help／Explain、Escape、按需加载及触摸交互要求已检查，无新增设计例外。环境为 Python 3.9、系统 Chrome 与移动触摸模拟，未实测 Python 3.11、实体 iOS／Android／Windows 或其他浏览器，不宣称全平台或全项目全面验收完成。

## 局势 Hint：迁移到共享对话框（2026-12-09）

### 改动

- Hint 改用 `window.obgCreateHint`（设计见 `designs/task226.md`）。删除 `ticket_to_ride.html` 里的 `<dialog id="ticketToRideHintDialog">` 与 `data-ttr-hint-lang` 按钮，Hint 按钮上失效的 `aria-controls` 已移除；脚本不再创建或关闭对话框、切换语言、处理 Escape、遮罩和 `aria-expanded`，删除只用于重绘 Hint 的 `obg:help-lang` 监听。
- `onOpen` 退出 Explain、关闭 Help、隐藏 tooltip；`render(lang)` 把 `lang` 传给 `getTicketToRideHints(view, lang)`，原 `hintView`／`hintLanguage`／`hintModel` 三个模块级状态合并为一个按视图与语言缓存的 `hintCache`；局面变化时调用 `refresh()`。
- Explain 的 bypass 选择器里 `#ticketToRideHintDialog` 改为 `.obg-hint-dialog`；`ticket_to_ride.css` 删除 `.ttr-hint-dialog`、`.ttr-hint-heading`、`.ttr-hint-controls`、`.ttr-hint-body` 外壳样式与全屏地图选择器里的 `.ttr-hint-dialog` 例外，正文排版改挂在 `.obg-hint-dialog .obg-help-body` 下，`.ttr-hint-*` 正文样式保持不变。

### 验证

- `node tmp/hint_check.cjs ticket_to_ride 2`：42/42 通过（320／390／1024／1440px）。
- `node --test tests/ticket_to_ride_hints.cjs`：23 项通过。
- `tests/ticket_to_ride.browser.cjs`（选择器已同步到共享对话框）：通过。
- `tests/ticket_to_ride_live.browser.cjs`：本次未运行。

## 局势 Hint：文案精简（2026-12-09）

- 按 `tmp/hint_concise_brief.md` 只改文案：每条建议一句“现在做什么”加至多一句理由（每项只保留一条理由），去掉“heuristic”等内部措辞、规则复述和叠加数字，局势摘要不超过三短行；中英分别改写，不改建议逻辑、顺序、显示的数据结构和 HTML／CSS。
- 共享对话框在 `close` 事件里才复位 `aria-expanded` 并归还焦点，`tests/ticket_to_ride.browser.cjs` 先等 `close` 再做原有严格断言，没有放宽。
- 文案变短后，390×420 视口下建议不再超出正文，`long hints scroll internally` 断言失去前提；测试改为在断言前给正文加一段占位高度，继续严格检查“正文内部滚动、标题不动”。
- 修改文件：`static/games/ticket_to_ride_hints.js`、`static/games/ticket_to_ride.js`、`tests/ticket_to_ride_hints.cjs`、`tests/ticket_to_ride.browser.cjs`、本文件。
