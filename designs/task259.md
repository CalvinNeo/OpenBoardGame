# task259 · 七开得胜（Double Seven / MySeven）

## 游戏身份

- 实体桌游：**Double Seven**（Michael Schacht 设计，Tiki Editions，2025）；德语版名 **MySeven**（Schmidt Spiele，货号 49467）。2–4 人，单局约 20–30 分钟。
- 中文名：七开得胜（B 站介绍视频 BV1xaCizuEuh 使用的译名）。
- BGG：`https://boardgamegeek.com/boardgame/437939/double-seven`，averageweight **1.09**。取值说明：2026-12-20 从 `https://api.geekdo.com/api/dynamicinfo?objecttype=thing&objectid=437939` 读到 `avgweight = 1.0909`（`numweights = 11`），四舍五入为 1.09，已写入 `static/room.js` 的 `GAME_WEIGHT.double_seven`，并在 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 登记。BGG 页面与 XML API 被 Cloudflare 拦截，所以取自 geekdo 的动态信息接口。
- 平台登记：`game_id = "double_seven"`，name "Double Seven"，name_zh "七开得胜"，`min_players = 2`，`max_players = 4`，`turn_mode = "turn"`，标签 `("filler", "abstract")`。没有开局变体，配置里只有可选的 `seed`（`hide_config_seed=True`，不回传浏览器），所以 Room Control 不出现配置卡。
- 战略 AI 标记：`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS` 已含 `double_seven`，Select Game 里名字后带 🤖。
- 规则来源：官方 MySeven 说明书（德语 PDF，共 4 页，逐页核对）`https://www.schmidtspiele.de/files/Retail/72dpi_PNG/49467_My_Seven_DE.pdf`；并与 Board Game Arena 的 Double Seven 规则页交叉核对。B 站视频只是介绍，细节以说明书为准（两处冲突见「规则取舍」）。

## 组件与隐藏信息

- 板块 91 块：8 种动物各 11 块（兔子、蝴蝶、青蛙、天鹅、猫头鹰、松鼠、小鸟、刺猬），四叶草 3 块（四叶草是万能牌）。
- 标记：7 标记 8 个（每发 1 个，库存减 1），77 标记 1 个。
- 每人一个牌架，开局 3 块随机板块；起始玩家随机，之后按座位顺序轮流。
- 隐藏信息：中央暗牌的牌面、对手牌架的牌面。公开视图只下发自己的牌架、明牌、已摆出的种群、对手牌架张数和因彩虹公开过的牌；终局后全部公开。
- **暗牌令牌**：`tile_id` 可以直接推出动物（`TILE_SPECIES`），所以暗牌的真实 id 不能下发。公开视图的 `pool.hidden` 是 `h_` + `sha256(seed|hidden|id)[:20]` 的不透明令牌；人类玩家的 `draw` / `rainbow` / `two_for_one` 只能对明牌用整数 id、对暗牌用令牌，直接传暗牌真实 id 会被拒绝。机器人走服务端可信路径，可以用 id。

## 回合流程与动作

阶段：`draw` → `actions` →（牌架 ≥6 时）`discard` → 下一位；终局为 `game_over`。

1. 回合开始前：中央没有明牌时，当前玩家翻开 1 块暗牌（线上由服务端随机翻）。
2. 拿牌（`draw`）：拿 2 块到牌架，明暗自选；牌架空则拿 3 块；中央不足时按剩余数量拿。
3. 彩虹（`rainbow`）：刚拿完牌、牌架上至少 5 种不同动物（四叶草不计）、本回合还没做过行动且没用过彩虹时，亮出牌架并多拿 1 块。每回合 1 次。
4. 行动（任意顺序、任意次数）：
   - `create_group` 创建种群：至少 2 块同种动物，四叶草可替但至少 1 块真动物；自己面前已有该动物的种群时不能再建。
   - `extend` 扩张：1 块同种动物或四叶草加到自己的种群。
   - `swap` 交换种群：把自己一个种群和别人的等张数种群整组交换；种群不拆、不合。
   - `grab_clover` 抓四叶草：用牌架上 1 块匹配动物换走任意已摆出种群（含别人的）里的 1 块四叶草，四叶草回到自己牌架。
   - `two_for_one` 二换一：每回合 1 次，把 2 块牌正面朝上放回中央，再拿 1 块别的（明暗皆可）。
5. 回合结束（`pass`）：牌架 ≥6 块时进入 `discard`，必须移除 1 块（公开并移出游戏，不回中央）。回合结束时牌架空，下回合拿 3 块。

7 标记与 77 标记：种群达到 7 块时，持有者拿 1 个 7 标记（每个种群只发一次）。同一玩家拿到第 2 个 7 标记时再拿 77 标记，并触发终局。

终局：触发者打完本回合，其余每位玩家再打 1 个回合（中央已空则跳过拿牌直接行动），然后计分。

计分：面前每块 1 分，每个 7 标记 1 分，77 标记 2 分，牌架 0 分。平分时持 77 标记者胜，否则共享胜利。所有真人 `confirm_end` 之后才允许 `play_again`。

动作共 11 种：`draw`、`rainbow`、`create_group`、`extend`、`swap`、`grab_clover`、`two_for_one`、`pass`、`discard`、`confirm_end`、`play_again`。`ACTION_SCHEMA` 逐字段校验；`CONFIG_SCHEMA` 只接受可选 `seed`。

## 规则取舍

| 项目 | 实现 | 依据 / 说明 |
| --- | --- | --- |
| 7 标记发放 | 种群首次达到 ≥7 块时发 1 个，每个种群只发一次；交换来的大种群不补发，标记跟着种群走 | 说明书把标记给「让种群达到 7」的人；已拿过标记的种群再大也不重复发 |
| 77 标记 | 玩家拿到第 2 个 7 标记时发放并触发终局 | 说明书：第二个达到 7 块的种群 |
| 回合开始翻牌 | 服务端从暗牌里随机翻 1 块 | 说明书是「当前玩家翻开任意 1 块」；线上让玩家指定暗牌等于泄露位置，随机翻与盲选后亮出等价 |
| 牌架上限 | 回合结束时 ≥6 块必须移除 1 块，公开并移出游戏 | 说明书；B 站视频说法不同，以说明书为准 |
| 开局 | 每人 3 块，中央全部背面朝上 | 说明书；视频说法不同，以说明书为准 |
| 行动次数 | 人类不限次；机器人每回合最多 12 个动作、最多交换 1 次 | 说明书没有上限；机器人加安全阀，避免来回对换同一对种群 |
| 抓四叶草 | 换到的四叶草回到牌架，当回合可以再用；种群大小不变 | 说明书 |
| 二换一 | 放回的 2 块正面朝上；拿回的 1 块明暗皆可；每回合 1 次 | 说明书 |
| 中央拿空 | 拿走最后一块的人触发终局；最后一轮里中央为空则跳过拿牌直接行动 | 说明书 |
| 平局 | 持 77 标记者胜，否则共享胜利 | 说明书 |

## 机器人设计

机器人只读自己的牌架和公开桌面信息（不读暗牌真实身份，不读对手牌架）。

- 拿牌：给明牌打分（四叶草 6；自己有种群且接近 7 的同种 8、已有种群的同种 5；牌架上已有的同种 4；其他 2），优先拿 ≥3 分的明牌，不足部分随机摸暗牌。
- 彩虹：条件满足就用。
- 行动优先级：抓四叶草 → 把自己的种群补到 7 → 交换进本回合能补到 7 的家族（每回合最多 1 次）→ 创建种群（张数多的优先，四叶草只在能凑满 7 时才搭进去）→ 扩张 → 二换一（牌架 ≥4 且有值得拿的明牌）→ Pass。
- 弃牌：移除保留价值最低的 1 块。

## 服务端钩子

`DoubleSevenGame.SERVER_HOOKS`（`app.py` 不出现游戏 id）：

- `hide_config_seed=True`：seed 决定洗牌和暗牌令牌，不回传浏览器。
- `bot_action_visibility="type"`：只广播机器人动作类型，细节走公开视图。
- `bot_delay_ms=650`：让按回合游戏的他人操作过程看得清。
- `active_game_guard="unfinished"`。
- `blocks_save_download=True` / `blocks_room_load=True`：对局进行中不允许下载存档或读档覆盖（洗牌与令牌都依赖本局 seed）。
- `restore_for_reconnect=True`、`run_bots_on_reconnect=True`：重连后恢复局面并继续跑机器人。
- `notify_confirmed_end=True`。

## 前端

- 文件：`static/games/double_seven.js`（IIFE，无模板字符串）、`double_seven.html`、`double_seven.css`、`double_seven_hints.js`。
- 接线：`static/index.html`（`doubleSevenHeaderActions`、`doubleSevenPanel` 空容器）、`static/game_assets.js`（`double_seven` 条目）、`static/app.js`（`renderGameState` 分支）、`static/room.js`（`GAME_WEIGHT`）。
- 布局：桌面两栏（左：桌中央 + 你的牌架；右：玩家区 + 行动记录），面板撑满视口；手机单列，行动记录默认折叠。行动按钮放在「你的牌架」区域内，不另设面板；扩张 / 抓四叶草 / 交换的目标选择用玩家卡片上的原地 Confirm/Cancel 蒙版。
- 视觉：8 种动物 + 四叶草用 emoji + 颜色区分；座位用形状 + 颜色（●■▲◆）加玩家全名，不出现 P1/P2；没有用原版美术或商用素材。
- Help / Explain / Hint：走共享组件。Help 中英切换、Esc 关闭；Explain 覆盖状态栏、桌中央、牌架、玩家卡、每个行动按钮、每种动物和终局计分行，disabled 按钮也能解释；Hint 根据当前局面给出带优先级的建议和理由。
- 终局：计分面板分项列出家族、7 标记、77 标记、牌架和总分；真人 Confirm 之后才解锁 Play Again。

## 测试与验收

- 单元测试 `tests/test_double_seven.py`：31 项（规则、合法性、7/77 标记、终局、平局、暗牌令牌、存档校验、机器人）。
- 房间集成测试 `tests/test_double_seven_integration.py`：4 项（目录项、公开视图隐私、经房间的拿牌动作、1 人类 + 1 机器人完整对局 + `confirm_end` 门控 `play_again`）。
- 接线与契约测试：`tests.test_help_contract`、`tests.test_frontend_style_assets`、`tests.test_game_tags`、`tests.test_ai_metadata`、`tests.test_game_dev_order`、`tests.test_server_hooks` 共 54 项通过、9 项跳过（跳过的是 help_contract 里 9 个使用默认 explain 属性的其他游戏，与本游戏无关）。
- 前端语法与加载：`node --check` 全部通过；`node scripts/smoke_load.cjs double_seven` 输出 LOAD_OK。
- 多宽度布局检查（320 / 390 / 1024 / 1440px，注入中盘 / 压力 / 终局三种视图）：没有横向溢出、内容裁切或内容重叠，顶栏按钮同一行，没有 P1/P2 标签；桌面面板撑满视口。截图在忽略目录 `tmp/ds_ui/shots/`。
- 真实对局全流程（无头 Chrome，真实指针事件驱动，1 真人 + 2 机器人）：
  - 常规策略一局（37 回合，中央拿空触发终局）：点击拿牌 12 次、建家族 8 次、扩张 12 次、抓四叶草 6 次、交换 1 次、Pass 13 次。终局计分面板 3 行分项齐全；Confirm 前 Play Again 禁用，Confirm 后解锁；Play Again 后新一局正常开局（中央 82 块、牌架 3 块、计分面板隐藏）。
  - 囤牌策略一局（34 回合，77 标记触发终局）：二换一 4 次、抓四叶草 5 次。
  - 只 Pass 策略一局（34 回合）：强制弃牌 10 次；板块守恒 81 + 移除 10 = 91。
  - Help / Hint / Explain 在真实对局状态下能打开并用 Esc 关闭；Explain 在 disabled 的「Take tiles」按钮上用真实指针点击能弹出解释，且不会误触发选择；所有 Explain 目标都有说明。
  - 控制台只有 `/favicon.ico` 404，没有游戏脚本错误。
- 未验证与已知情况：
  - 本机没有 Playwright，`tests/game_assets.browser.cjs` 没有跑。
  - 手机宽度（320 / 390px）用注入视图加自动度量检查过，没有在真实对局里逐回合目视。
  - 彩虹动作只在一次对局里点过一次，没有单独的 UI 回归。
  - 终局时共享 Room Control 桌面弹层会自动展开并盖住面板左侧（DEV_GUIDE 允许 dock 与其他板块 overlap），点 Hide 可收起；本游戏没有改共享行为。
