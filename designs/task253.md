# task253 · 卡里巴湖（Kariba）

## 游戏身份

- 实体：**Helvetiq《Kariba》**（2019，设计师 Reiner Knizia，2–4 人，约 15 分钟，6+）。中文版《卡里巴湖》。
- 采用 Helvetiq / 中文版规则：8 种动物、64 张、2–4 人。不采用 Goliath 的 9 动物 72 张 2–6 人版。
- BGG：`https://boardgamegeek.com/boardgame/84732/kariba`，averageweight **1.0638**（2026-12-20 经 `scripts/bgg_weight_scrape.py` 从 api.geekdo.com dynamicinfo 读取）→ `static/room.js` 的 `GAME_WEIGHT` 写 1.06，并在 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 登记。
- 平台登记：`game_id = "kariba"`，name "Kariba"，name_zh "卡里巴湖"，`min_players = 2`，`max_players = 4`，`turn_mode = "turn"`；标签 `filler`；`STRATEGIC_AI_GAME_IDS` 计入 `kariba`（Select Game 显示 🤖）。
- 规则来源：Helvetiq 官方规则书与中文版规则（64 张牌、每人 5 张、3 张驱逐、进阶 3 张明牌）。

## 配件（64 张）

| 编号 | 动物 | 图标 | 张数 |
| --- | --- | --- | --- |
| 1 | 老鼠 Mouse | 🐭 | 8 |
| 2 | 狐獴 Meerkat | 自绘 SVG | 8 |
| 3 | 斑马 Zebra | 🦓 | 8 |
| 4 | 长颈鹿 Giraffe | 🦒 | 8 |
| 5 | 鸵鸟 Ostrich | 自绘 SVG | 8 |
| 6 | 猎豹 Cheetah | 🐆 | 8 |
| 7 | 犀牛 Rhino | 🦏 | 8 |
| 8 | 大象 Elephant | 🐘 | 8 |

狐獴与鸵鸟没有通用的 emoji，用内联 SVG 自绘；牌面同时印编号与英文名，不单靠图标识别。牌堆用 🎴 表示（🂠 在 Windows 上缺字形）。

## 规则

- 目标：局末计分堆里牌最多的人获胜。
- 设置：洗匀 64 张，每人 5 张，其余为牌堆；随机起始玩家，按座位轮流。
- 回合：① 打出 1 张或多张**同一种**动物牌，放到该动物的编号位置；② 若该位置达到 3 张或更多，立刻触发驱逐；③ 把手牌补到 5 张，牌堆空则不补；④ 轮到下一位。
- 驱逐：位置达到 3 张时，赶走「最近的更弱动物」——编号更小、离它最近且有牌的位置——并把那一堆牌全部收进自己的计分堆。中间空位跳过。老鼠（1）只能赶大象（8）；大象（8）只能被老鼠赶。
- 已达到 3 张的位置再补同种牌，每次结算都会再触发一次驱逐。
- 局末：有玩家打出最后一张手牌并结束回合时，本局立刻结束。
- 进阶变体（明牌）：牌堆旁翻开 3 张明牌；补牌阶段可以从牌堆抽，也可以拿走明牌；拿走的明牌在回合结束时补上新牌。

## 规则取舍（规则书未写明处）

1. 平手：计分堆张数并列最多者共享胜利（规则书未给平局细则）。
2. 局末判定：补牌完成后当前玩家手牌为空即结束本局（等价于「打出最后一张并结束回合」）；明牌变体下若牌堆与明牌都空，补牌阶段直接跳过，同样按手牌为空结束。
3. 一回合只能打同一种动物，数量不限（不超过手牌张数）；不能混打不同动物。
4. 驱逐每次出牌只结算一次；位置已 ≥3 张时再补牌仍会驱逐当前最近更弱位置。
5. 驱逐目标按「编号更小、离得最近且有牌」取，跳过空位；没有可赶目标时不收牌，牌留在原位。
6. 牌堆摸空后不再补牌，也不洗回计分堆。
7. 明牌只在回合结束时补位，不在拿牌当时补位。
8. 多局：房间可选 1 局或 3 局，3 局累计总分；每局起始玩家顺延；局间暂停，所有真人按 Next Round 后开下一局；全机器人房间自动开下一局。
9. 计分堆组成在对局中隐藏（只显示张数），局末 / 终局面板按动物揭示明细。
10. 终局：所有真人按 Confirm 之后才出现可点的 Play Again；原地重开保留玩家与配置，换新种子。

## 服务端实现（`game/kariba.py`）

- `KaribaGame`：`game_id = "kariba"`，`min_players = 2`，`max_players = 4`，`supported_player_counts = (2, 3, 4)`。
- 配置（`CONFIG_SCHEMA`）：`rounds` 取 1 或 3（默认 1）、`open_draw` 布尔（默认关）、可选 `seed`；`hide_config_seed=True`。
- 动作（`ACTION_SCHEMA`）：`play {animal, count}`、`draw_deck {count}`、`draw_open {slot}`、`next_round`、`confirm_end`、`play_again`。
- 状态：`phase` 为 `playing` / `round_over` / `game_over`；`turn_step` 为 `play` / `draw`；`stacks` 以动物编号字符串为键存牌堆；另有 `deck`、`open_cards`、`players[pid] = {hand, pile, stats}`、`totals`、`round_history`、`log`、`ready`、`winner_ids`。
- 随机性：`_rng(state)` 用 `base_seed` 加递增计数器派生 `random.Random`，存档 / 读档后可复现。
- 事件：`kariba:play`、`kariba:draw`、`kariba:draw_phase`、`kariba:turn`、`kariba:round_over`、`kariba:next_round`、`kariba:game_over`、`kariba:ready`、`kariba:confirm_end`、`kariba:play_again`。
- 隐私：公开视图只给对手手牌张数与计分堆张数，不暴露牌堆与明牌堆内容；`options`（合法出牌与逐张预览）只对当前回合玩家计算；`summary` 只在局末 / 终局给出。
- `SERVER_HOOKS`：`hide_config_seed`、`bot_action_visibility="type"`、`active_game_guard="unfinished"`、`blocks_save_download`、`blocks_room_load`、`restore_for_reconnect`、`run_bots_on_reconnect`、`notify_confirmed_end`。

## Bot 设计（局面评估，内联在本文件）

- 只使用自己的手牌与公开桌面信息，不读取对手手牌或牌堆。
- `_bot_play` 给每个「动物 × 张数」打分：`10 × 立即收获 + 2.2 × 自己下回合可继续收获 − 3.2 × 留给对手的风险 − 0.5 × 打出张数 − 2.5 × 触发但无收获的浪费`；老鼠没有大象可赶时额外扣分；加一点随机扰动打破平局。
  - 风险项：某位置达到 2 张时，按「对手至少持有一张该动物」的概率（由未见牌数与对手手牌总数估算）加权它能赶走的张数。
  - 自己潜力项：手里剩余同种牌能把某位置推到 3 张时，计入可赶走的张数；只推到 2 张时按 0.35 折算。
- `_bot_draw`（明牌变体）：优先拿能让某位置凑满 3 张或与手牌同种的明牌，否则从牌堆补满；牌堆已空时无条件拿最好的明牌。
- 计入 `STRATEGIC_AI_GAME_IDS`。

## 前端

- 文件：`static/games/kariba.html`、`kariba.css`、`kariba.js`、`kariba_hints.js`（暴露 `window.getKaribaHints(view, language)`）。
- 布局：状态条（状态 / 局数 / 牌堆）→ 最近一步播报 → 主体两栏（左侧 8 个编号位置围成一圈的水潭 + 明牌区，右侧玩家条 + 自己的手牌）→ 结算面板 → 可折叠行动记录。玩家主体直接放在游戏面板里，没有额外的根容器框；宽屏时水潭圈按视口高度伸展。
- 交互：点手牌（或点自己持有的动物位置）→ 原地弹出确认蒙版，显示「位置现有张数 + 打出张数 = 之后张数」、是否触发驱逐、赶走哪种动物、收几张，可加减张数，Play / Cancel；Esc 或点面板空白处取消。明牌变体的补牌阶段点明牌或牌堆。
- Help 用共享 `obgCreateHelp`，中英双语、顶部 tab；Explain 用共享 `obgCreateExplain`，逐元素解释，且 `spot_1..8` / `hand_1..8` 随当前局面动态改写；Hint 用 `obgCreateHint`（💡，放在问号左边），结合局势给优先级和理由。
- 提示：非交互元素电脑悬停显示说明，手机点击后 3 秒自动消失。
- 开局配置（局数 1/3、是否启用 3 张明牌）只放在 Room Control 的配置卡 `#karibaConfigBox`，开始后隐藏。

## 接线清单

- 后端：`game/kariba.py`；`game/definitions.py` 注册；`game/__init__.py` 导出；`game/tags.py` 的 `GAME_TAG_IDS`；`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS`；重跑 `scripts/gen_dev_order.py`（`game/dev_order.json`、`game/updated_at.json`）。
- 前端：`static/game_assets.js` 的 `GAME_ASSETS.kariba`（scripts / styles / markup / panel / panelTitle / header）；`static/index.html` 加 `#karibaConfigBox`、`#karibaHeaderActions`、`#karibaPanel` 三个容器并升级 `game_assets.js?v=`；`static/app.js` 的 `renderGameState` 分支；`static/games/shared.js` 的 `emitRoomStart` 配置分支；`static/room.js` 的 `GAME_WEIGHT`；`scripts/bgg_weight_scrape.py` 的 `GAME_URLS`。
- 测试：`tests/test_kariba.py`（39 项）。

## 测试与验收

- 单元测试：`python3 -m unittest tests.test_kariba` → 39 项通过。
- 接线 / 契约：`python3 -m unittest tests.test_server_hooks tests.test_game_tags tests.test_ai_metadata tests.test_game_dev_order tests.test_frontend_style_assets tests.test_help_contract tests.test_hint_contract` → 通过。
- 前端静态检查：`node --check static/games/kariba.js static/games/kariba_hints.js`；`node scripts/smoke_load.cjs kariba` → `LOAD_OK kariba`；`git diff --check` 无空白问题。
- 浏览器验收（无头 Chrome + CDP，真实鼠标事件，服务 `python3 -m uvicorn app:app --port 8771`）：202 / 202 项通过，无控制台 / 运行时错误（唯一控制台条目是共享的 `/favicon.ico` 404）。
  - 其中一次重跑为 200 / 202：终局 Confirm 点击后 Play Again 没解锁。把验收脚本加固（点击前做命中检查、点击后轮询等待而非固定 sleep）后重跑恢复 202 / 202；独立探测（`tmp/kariba_confirm_probe.mjs`）里 Confirm → Play Again 约 0.3s 生效、socket 全程连接，判定为偶发点击未命中，不是规则或状态机问题。
  - 覆盖：Select Game 出现 Kariba（🤖 + ⚖️ 1.06）、搜索、Room Control 配置卡（局数 / 明牌开关）、3 人明牌局打到 game_over（Confirm → Play Again 原地重开）、2 人基础局打到 round_over 并按 Next Round 进入第 2 局、4 人布局、手牌确认蒙版（加减张数 / 预览驱逐 / 取消）、驱逐高亮、tooltip、Help / Explain / Hint 弹窗、Esc 关闭。
  - 宽度：1440×900、1024×768、390×844、320×640。每个宽度都检查整页无横向滚动、元素不越界、关键元素两两不重叠、标签不截断。
  - 截图在 `tmp/shots/kariba_*.png`（临时目录，不进补丁）。
- 标题单行探测（`tmp/kariba_title_probe.mjs`、`tmp/kariba_final_probe.mjs`；4 人局、玩家名 `KaribaQAVeryLongName12345`）：1440 / 1024 / 390 / 320 四个宽度下，玩家名、结算面板标题、面板标题都保持单行；先压缩字号（玩家名 13px → 最低 10.5px，面板标题 24 / 20.5 / 18 / 14px），仍放不下才 ellipsis trim；徽章与名字同一行；整页无横向滚动。
- 全量 `python3 -m unittest`：7172 项中 16 项失败，全部落在其他游戏（ark_nova / bomb_busters / guandan / halli_galli / room_session），与本游戏无关；本游戏聚焦测试 98 项通过（9 项跳过）。
- 验收中发现并修复的问题：
  1. `renderPlayers()` 构建玩家卡片后漏了 `box.append(node)`，玩家区完全不显示。
  2. 牌堆用 `🂠`，在 Windows 上缺字形，改用 `🎴`。
  3. `.kariba-panel button { font: inherit }` 优先级盖过明牌卡的字号，名字被截断成 `Cheet…`；改为 `:where(.kariba-panel) button`。
  4. 结算面板原来排在棋盘下方要滚动才看得到；改为用 flex `order` 放到棋盘上方，结束后收起明牌区并缩小水潭圈。
  5. 玩家名被徽章挤成 `Karib…`。标题区改为单行：`.kariba-player-heading` 不换行，`.kariba-name` 用 `white-space: nowrap` + `text-overflow: ellipsis`；新增 `fitLabel()`，先把字号从 13px 逐步压到最低 10.5px，仍放不下才由 CSS ellipsis trim。徽章保持在同一行；面板标题 `h2` 也走同一套逻辑（最低 14px）。
  6. `renderPlayers()` 原来在循环里逐张卡调用 `fitLabel()`；第一张卡在兄弟卡插入前独占整行（`auto-fit` 折叠空轨道），名字可用宽度被高估（1440 宽时 372px vs 实际 51px），13px 就没压缩。改为全部卡片插入后统一 `fitTitles()`，每次 `render()` 结束再排一次 `requestAnimationFrame` 拟合；`ResizeObserver` 同时观察面板与玩家区，并去掉按宽度去重的短路。

## 未检查项 / 已知限制

- 只在无头 Chrome 里用鼠标事件验收；没有在真实 iOS / Android 设备上做触摸验收，也没有在 Windows 上验证 emoji 渲染（🎴 / 🃏 / 🏆 为主流 emoji，狐獴与鸵鸟为自绘 SVG）。
- 观战者视角未在浏览器中验收（服务端逻辑有单测覆盖）。
- 终局时共享的 Room Controls 浮层会自动展开并盖住游戏面板左侧约 340px；这是全局行为，需要点 Hide 收起。
- `blocks_save_download` / `blocks_room_load` 生效：本游戏不允许下载存档或从存档载入（隐藏牌信息）。
