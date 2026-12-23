# Task 263: 海战棋 Battleship

## 目标与范围

实现经典两人海战棋：双方在各自的 10×10 海域里秘密布置 5 艘军舰，然后轮流开火，先击沉对方全部军舰的一方获胜。

- 两人对局，座位可以由 Bot 占据。
- 只实现经典规则，不做扩展包与变体。
- 对手未击沉的军舰位置始终保密，击沉后才公开舰型与位置。

## 规则

### 棋盘与舰队

- 棋盘 10×10，列 A–J，行 1–10。
- 每方 5 艘军舰，占 17 格，数据见 `game/assets/battleship/fleet.json`。

| 舰型 | 英文 | 格数 | 图标 |
| --- | --- | --- | --- |
| 航空母舰 | Carrier | 5 | 🛳️ |
| 战列舰 | Battleship | 4 | 🚢 |
| 巡洋舰 | Cruiser | 3 | ⛴️ |
| 潜艇 | Submarine | 3 | ⚓ |
| 驱逐舰 | Destroyer | 2 | 🚤 |

格子状态的图标：命中（💥）、未中（💧）、击沉（🔥）。

### 阶段一：布置

- 双方同时布置自己的 5 艘军舰，每艘只能横放或竖放，必须完全在棋盘内，且不能与其他军舰重叠。
- 军舰之间允许相邻，也允许贴边。这是经典规则，不额外限制间距。
- 布置完成后点「准备」。双方都准备后进入开火阶段。
- 准备后不能再改布置。

### 阶段二：开火

- 先手由系统在两名玩家中随机决定。
- 轮到自己时只能做一件事：在对方海域选一个还没打过的格子开火。
- 结果只有三种：未中、命中、击沉。击沉时会公开被击沉的舰型。
- 无论命中与否，这一回合都结束，轮到对方。
- 一方 5 艘军舰全部被击沉时游戏结束，对方获胜。

### 终局

- 终局面板列出胜负、双方的开火次数、命中次数、命中率、击沉数与损失数。
- 终局后双方舰队全部公开，便于复盘。
- 每位玩家都要点一次「确认终局」，所有人确认之后才出现 Play Again。

## 状态模型

游戏状态是纯嵌套 `dict`，不设随机种子，直接使用模块级 `random`。

```python
state = {
    "game_id": "battleship",
    "version": 1,
    "order": [pid0, pid1],
    "players": {pid: {"name", "seat", "is_bot", "ready"}},
    "config": {"ai_difficulty": "easy|normal|hard"},
    "phase": "setup|battle|game_over",
    "boards": {pid: {"ships": {ship_id: {"x", "y", "orientation"}}, "shots": {"x,y": "hit|miss"}}},
    "current_turn": pid,
    "first_player": pid,
    "round": 1,
    "shots_fired": {pid: n},
    "hits_scored": {pid: n},
    "last_shot": {...},
    "log": [...],
    "game_over": False,
    "winner": [],
    "result_reason": None,
    "confirmed": [],
}
```

`shots` 只记录开火坐标与结果，不记录舰型。未击沉军舰的命中格子不会泄露它属于哪艘船。

## 动作

| 动作 | 载荷 | 说明 |
| --- | --- | --- |
| `place` | `ship, x, y, orientation` | 放置或移动一艘军舰。`x,y` 是最左或最上的那一格 |
| `auto_place` | 无 | 随机重排自己的全部军舰 |
| `ready` | 无 | 锁定布置。要求 5 艘都已放好 |
| `fire` | `x, y` | 向对方海域开火 |
| `confirm_end` | 无 | 确认终局 |

服务端校验全部动作：坐标范围、是否重叠、是否重复开火、是否轮到该玩家、是否已准备。

## 隐私

隐私完全由 `get_public_view(state, viewer_id)` 负责：

- `own`：自己的全部军舰、每个格子的舰型与中弹情况。
- `enemy`：只有自己打过的格子的结果，以及已击沉军舰的位置。终局前绝不包含未击沉军舰的位置。
- 布置阶段的 `place` / `auto_place` / `ready` 事件只带 `player_id` 与已布置数量，不带坐标。
- Bot 动作通过 `bot_action_visibility` 回调脱敏，布置类动作只公开动作类型。
- 存档下载与房间加载会泄露隐藏信息，因此声明 `blocks_save_download` 与 `blocks_room_load`。

## 服务端钩子

```python
SERVER_HOOKS = GameServerHooks(
    bot_action_visibility=_public_bot_action,
    active_game_guard="unfinished",
    blocks_save_download=True,
    blocks_room_load=True,
    requires_confirmed_end_to_reopen=True,
    notify_confirmed_end=True,
)
```

## AI 设计（概率密度搜索）

AI 直接写在 `game/battleship.py` 里，只使用它自己有权知道的信息：我方打过的格子、结果、已击沉的舰型。

### 布置

随机放置 5 艘军舰，逐艘尝试合法位置，失败则整体重来。

### 开火

1. 统计对方还没被击沉的舰长列表。
2. 对每个舰长枚举所有横放与竖放的位置，丢掉覆盖已知未中格或已击沉军舰格子的摆法。
3. 每种摆法按它覆盖的「未击沉命中格」数量加权：`weight = 1 + bonus × 覆盖数`。当棋盘上存在未击沉的命中格时，完全不覆盖命中格的摆法权重再乘 0.2。
4. 每个未开火格的得分是所有覆盖它的摆法权重之和。取最高分开火，同分随机。

### 三档难度

| 难度 | bonus | 搜索行为 |
| --- | --- | --- |
| easy | 无 | 45% 概率在未击沉命中格的四邻里随机开火，否则全盘随机 |
| normal | 3 | 概率密度搜索 |
| hard | 8 | 概率密度搜索，叠加奇偶格偏好 |

奇偶格偏好只在剩余最短舰长为偶数时启用：与棋盘同色格得分乘 1.08，用来减少无效搜索。

### 玩家提示

`get_public_view` 在轮到我方开火时附带 `analysis`：得分最高的 5 个候选格、得分与理由代码（`extend_line` 延续连线、`adjacent_hit` 紧邻命中、`density` 摆法最多）。前端据此生成双语 Hint。

## 前端布局与交互

### 布置阶段

- 只显示自己的海域与舰队托盘，不显示对手棋盘。
- 点托盘里的军舰选中它，再点棋盘某一格，军舰以该格为中心放下。
- 点棋盘上已放好的军舰可以重新选中它，舰旁浮出操作条：旋转（⟳）与上下左右移动按钮。
- 旋转以军舰的几何中心为重心。偶数长度军舰的几何中心在两格之间，无法整格对齐，因此保持中间格不动。
- 点空白处取消选择，不设 Clear Selection 按钮。
- 托盘右侧提供「随机」（🎲）与「准备」（✅）。准备是固定位置的大按钮，不再二次确认。

### 开火阶段

- 桌面端左右并排：敌方海域在左，自己的海域在右。
- 手机端用 Tab 切换「敌方海域」与「我的舰队」，只显示当前 Tab 的棋盘，避免纵向滚动。
- 点一个未打过的格子进入瞄准（🎯），再点同一格或点棋盘标题栏右侧的「开火」按钮确认。点别的格子改瞄准目标。
- 对方行动时状态栏显示「正在瞄准…」，对方开火后在我方棋盘上标出结果并写入战报。
- 进入开火阶段时默认停在「敌方海域」，之后 Tab 由玩家自己切换；状态更新不会把玩家从「我的舰队」切走。
- 手机端（视口宽度 < 900px）自己开火命中时调用 `navigator.vibrate`：命中震 70ms，击沉震两段（`[70, 50, 140]`）；结束对局的最后一击同样震动。桌面布局不震动，被对手命中不震动。
- 手机端被对手命中、且当前停在「敌方海域」时，「我的舰队」Tab 变红（红框、浅红底、深红字），并带上 💥 与读屏文字「有新的命中 / New hit」，脉冲三次。对手打空不告警；已经停在「我的舰队」时不告警，也不会被强制切走。点开「我的舰队」即清除；终局、再来一局、离开房间时清空。

### 终局

- 终局面板显示胜负与统计表，并提供「确认终局」。全员确认后出现 Play Again。

## Help / Hint / Explain

- Help 使用共享 `obgCreateHelp`，中英双语，分「布置」「开火」「舰队与图标」「终局」四节，操作流程配带编号的界面截图。
- Hint 使用共享 `obgCreateHint`，内容来自服务端 `analysis`，讲清现在能做什么、局势如何、先做什么及理由。
- Explain 使用共享 `obgCreateExplain`，属性名 `data-bs-explain`，覆盖状态栏、两块棋盘、格子状态、舰队托盘、布置操作条、开火按钮、Tab、战报与终局面板。
- Help 的「开火」一节与 Explain 的 Tab 项都写明「我的舰队」红色提示（💥）与命中震动。

## 房间配置

- Room 配置卡只有一项：Bot level（Easy / Normal / Hard）。游戏开始后配置卡隐藏。

## 接线清单

- `game/assets/battleship/fleet.json`
- `game/battleship.py`
- `game/definitions.py` 注册
- `game/__init__.py` 导出
- `game/tags.py` 标签
- `game/ai_metadata.py` 标记专用 AI
- `game/dev_order.json`、`game/updated_at.json` 重新生成
- `static/games/battleship.html`、`.css`、`.js`
- `static/game_assets.js`
- `static/index.html` 配置卡挂载点、标题栏按钮容器、面板容器、版本号
- `static/app.js` 渲染分发
- `static/games/shared.js` 开局配置读取
- `static/room.js` 配置卡刷新与 `GAME_WEIGHT`
- `scripts/bgg_weight_scrape.py` 的 `GAME_URLS`（BGG boardgame/2425，averageweight 1.1987，`GAME_WEIGHT` 记 1.20）
- `tests/test_battleship.py`
- `tests/battleship.browser.cjs`
- `scripts/gen_battleship_help_figures.cjs`
- `static/assets/battleship/help_setup.png`、`help_fire.png`、`help_end.png`

## UI 验收记录（2026-12-23）

### 修改文件

- 新增：`game/battleship.py`、`game/assets/battleship/fleet.json`、`static/games/battleship.{html,css,js}`、`tests/test_battleship.py`、`tests/battleship.browser.cjs`、`scripts/gen_battleship_help_figures.cjs`、`static/assets/battleship/help_{setup,fire,end}.png`、`designs/task263.md`
- 修改（共享接入点）：`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/games/shared.js`、`static/room.js`

### 检查的宽度与交互

- 宽度：`320×568`（触屏）、`390×844`（触屏）、`1024×768`、`1440×900`。每个宽度都跑完整流程：选游戏 → 创建房间 → 加 Bot → 开始 → 布置 → 开火 → 终局 → 确认 → 再来一局。
- 布置：点托盘选船、点格子放船、点已放的船浮出旋转与上下左右按钮、旋转、左右/上下移动、点空白处取消、Esc 取消、越界放置被拒绝并提示、随机、准备。
- 开火：点一下瞄准、改瞄准目标、拖动不触发瞄准或开火、点「开火」按钮开火、再点同一格开火、手机端 Tab 切换敌方海域与我的舰队、桌面端两块海域并排。
- Help / Hint / Explain：Help 打开并显示「基本规则」加四个分节，布置、开火、终局三节的编号截图都能加载；Esc 关闭；Hint 给出当前局面建议；Explain 模式下点元素弹出说明并自动退出解释模式。
- 终局：结算直接印在 Game 面板里（没有边框框），显示胜负与统计表；敌方舰队全部公开，包括对手获胜时仍未击沉的敌舰；点确认后出现 Play Again（Bot 自动确认），点 Play Again 回到新的布置阶段。
- 标题栏：游戏名、Reconnect、Hint、Help 在四个宽度下都排成一行；≤420px 时隐藏英文名和 Hint 文字，只留「🚢 海战棋」和图标按钮。

### 运行的检查与测试

- `ROOM_TEST_URL=http://127.0.0.1:8766 node tests/battleship.browser.cjs`：170/170 通过（手机 320/390 共 86 项，桌面 1024/1440 共 84 项）。包含标题栏单行、Game 面板内无嵌套框、终局公开未击沉敌舰三项检查。
- `node scripts/gen_battleship_help_figures.cjs`：生成三张带编号的 Help 截图。
- `python3 -W ignore -m unittest`：全量 7937 项，15 个失败全部在 HEAD（`b8daeb83`）上同样失败（见下），与本次改动无关；`git diff --check` 通过。
- `python3 -W ignore -m unittest tests.test_battleship tests.test_help_contract tests.test_hint_contract tests.test_frontend_style_assets tests.test_game_tags tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata tests.test_server_hooks tests.test_game_names tests.test_game_catalog tests.test_game_picker_contract tests.test_agent_ui_contract`：134 项通过（10 项为旧游戏的既有跳过）。
- `node --check` 覆盖 `static/games/battleship.js`、`static/game_assets.js`、`static/app.js`、`static/room.js`、`static/games/shared.js`、`tests/battleship.browser.cjs`、`scripts/gen_battleship_help_figures.cjs`；`node scripts/smoke_load.cjs battleship` 通过。

### 与 DEV_GUIDE 的对应

- 四个宽度下都没有整页横向滚动；棋盘格子最小 24.9px（320 宽）。
- 开局配置只有 Room Control 里的 Bot level，游戏开始后配置卡隐藏。
- 没有 Clear Selection 按钮，取消靠点空白处或 Esc。
- 游戏主体直接落在 Game 面板（共享的 `.game-panel`）里，面板内不再套框：状态行是纯文字，终局结算没有边框和底色，结构容器没有边框、底色或阴影。
- 标题栏在四个宽度下都是一行：游戏名、Reconnect、Hint、Help 不换行；手机放不下时压缩游戏名（隐藏英文名）并把 Hint 收成图标。
- Help 弹窗支持 Esc。
- 标题栏的 Explain 按钮由共享外壳改成放大镜图标，并在 Room Control 收起时停靠到左侧栏，这是共享行为。

### 修订：标题栏单行与去嵌套框（2026-12-23）

- 标题栏：共享外壳允许 `.panel-header` 换行，海战棋用 `.game-panel[data-game-theme="battleship"]` 作用域把它钉成一行；标题用 `white-space: nowrap` 加省略号，≤420px 隐藏英文名（`.bs-title-sub`）和 Hint 文字，Reconnect 缩到 11px。标题拆分由 `battleship.js` 的 `syncHeaderTitle()` 完成，并用 `MutationObserver` 跟随共享外壳改写标题。
- 去嵌套框：`.bs-status` 改为纯文字加圆点（去掉底色和左边框），`.bs-end` 去掉边框、圆角和底色，只留一条分隔线。
- 美工：Game 面板顶部加一层很淡的海水渐变，标题用深海蓝；没有新增任何容器框。
- 缺陷修复：对手获胜时，前端原先只给已击沉的敌舰画船格，仍在海上的敌舰不显示。`enemyCellInfo` 现在对服务端公开的每一格都画成船格，并新增 `enemy_revealed` 解释项。浏览器验收里加了一个确定性检查（把一艘敌舰伪装成未击沉再重绘，断言 17 格都带 `bs-ship` 且未打过的格子标为 `enemy_revealed`）。
- 资源版本：`battleship.css?v=6`、`battleship.js?v=6`、`battleship.html?v=2`、Help 截图 `?v=2`。

### 修订：命中震动与「我的舰队」红色提示（2026-12-23）

- 需求：手机模式下自己开火命中对手时震动；被对手命中后「我的舰队」Tab 变红提示去看。
- 行为：
  - 震动只在自己命中时触发：命中 70ms，击沉两段 `[70, 50, 140]`，结束对局的最后一击同样震动。只在手机布局（视口宽度 < 900px，与 Tab 布局同一断点）且浏览器提供 `navigator.vibrate` 时调用；桌面布局不震动，被对手命中不震动。
  - 红色提示只在「对手命中我、且我当前停在『敌方海域』」时出现：Tab 加 `is-alert` 与 `data-bs-alert="true"`，红框（`#c53030`）、浅红底（`#fde8e8`）、深红字（`#9b1c1c`），带 💥 徽标与读屏文字「有新的命中 / New hit」，在 `prefers-reduced-motion: no-preference` 时脉冲三次。点开「我的舰队」清除；终局、再来一局、离开房间清空。
  - 开火阶段不再每次状态更新都把 Tab 切回「敌方海域」，只在进入开火阶段时设默认值，否则玩家正在看舰队时会被切走，红色提示也失去意义。
- 修改文件：`static/games/battleship.js`、`static/games/battleship.css`、`static/game_assets.js`（`battleship.js?v=8`、`battleship.css?v=7`）、`static/index.html`（`game_assets.js` 的版本号，本功能推到 793；该行与其他会话共用，交接时读到的当前值是 794）、`tests/battleship.browser.cjs`、`designs/task263.md`。
- 验收：`ROOM_TEST_URL=http://127.0.0.1:8796 node tests/battleship.browser.cjs` 195/195 通过（原有 170 项全流程 + 新增告警场景 25 项）。告警场景用两名真人玩家与已知舰队，命中与未中完全确定：
  - 自己命中震一次、击沉震两段、未中不震、最后一击仍震、桌面（1024）不震。
  - 被命中后「我的舰队」变红（边框 `rgb(197, 48, 48)`、底色 `rgb(253, 232, 232)`），带 💥 与读屏文字；两个 Tab 不重叠、不出视口、没有整页横向滚动（390 与 320 都检查）。
  - 点开「我的舰队」清除告警；已停在「我的舰队」时不告警且不被切走；回到「敌方海域」后再次被命中会再告警；终局告警清空。
  - 旧逻辑（终局提前返回、不震动）下「game over: the winning hit still buzzes」断言失败，修复后通过。
  - 截图 `tmp/battleship/alerts-390_alert_tab.png`（390×844）与 `tmp/battleship/alerts-390_alert_tab_320.png`（320×568）人工检查通过。
  - 测试脚本：双人对局场景改为两个独立 Chrome 实例。原先两个标签页共用一个窗口时，后台标签页的截图与触摸会偶发卡住（第一次完整验收里 `alerts-390` 因此超时失败）。
- 其他检查：`node --check`（`static/games/battleship.js`、`static/game_assets.js`、`tests/battleship.browser.cjs`）；`node scripts/smoke_load.cjs battleship` → `LOAD_OK battleship`；`python3 -W ignore -m unittest tests.test_battleship tests.test_help_contract tests.test_frontend_style_assets tests.test_game_picker_contract` 55 项中 1 项失败（`test_explain_keys_covered_in_markup`，`deception` 的 `tags` 键没有解释文案），失败文件是 `static/games/deception.*`，不在本次改动内；`git diff --check` 通过。

### 未检查项与例外

- iOS Safari 没有 Vibration API，iPhone 上不会震动；只有 Android Chrome 等提供 `navigator.vibrate` 的浏览器会震。震动在 headless Chrome 里用间谍函数断言了调用次数与参数，没有在实体手机上实测。
- 「手机模式」按海战棋自己的布局断点判断（视口宽度 < 900px，即使用 Tab 布局的宽度），不是按 User-Agent。
- 偶数长度军舰（4 格、2 格）的几何中心在两格之间，无法整格对齐，旋转时保持中间格不动；奇数长度军舰严格绕中心格旋转。
- 320×568 下开火阶段的整列内容高于视口，需要纵向滚动才能看到底部舰队状态；没有横向滚动。
- 本机没有 Playwright，仓库里基于 Playwright 的浏览器检查（如 `tests/game_assets.browser.cjs`）没有运行；用原生 CDP 的 `tests/battleship.browser.cjs` 覆盖了实际流程。
- 全量套件有 15 个失败，均在 HEAD（`b8daeb83`）的独立 worktree 上复现，未处理：
  - `tests.test_ark_nova_integration` 5 项、`tests.test_ark_nova_maps` 1 项（`map5a`）、`tests.test_bomb_busters_missions` 4 项（mission 45）、`tests.test_halli_galli` 4 项——在 HEAD 上运行这四个模块共 14 个失败，名称与全量日志逐一相同。
  - `tests.test_room_session.RoomSessionTests.test_reopen_moves_players_to_new_room` 1 项（用 `gold_rush`），在 HEAD 上单独复现。
  - 全量日志里没有 `battleship` 相关失败。
