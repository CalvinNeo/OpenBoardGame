# Task 240: Onitama（形意棋）

## 目标与范围

在 OpenBoardGame 中实现双人抽象棋《Onitama》（中文名《形意棋》）**基础版，2 人**。包含：

- 后端规则引擎 `game/onitama.py` 与牌数据 `game/assets/onitama/cards.json`。
- 专用 AI `game/onitama_ai.py`（Select Game 中带 🤖 标记），三档难度。
- 前端 `static/games/onitama.{html,css,js}`：Help（中英双语 + tab）、Explain（点选具体元素）、Hint（💡，位于 Help 左侧）、终局面板（逐人确认后才出现 Play Again）。
- 完整接线、单元测试 `tests/test_onitama.py` 与房间集成测试 `tests/test_onitama_room.py`。

不实现的范围：《Sensei's Path》《Way of the Wind》两张扩展牌组（扩展走法数据未核对，不做「未核对」占位）、网络对战以外的 AI 变体。

## 规则实现摘要

- 棋盘 5×5。座位固定颜色：seat 0 = 红方（底线 y=0，向 +y 前进），seat 1 = 蓝方（底线 y=4，向 -y 前进）。寺门在 (2,0) 与 (2,4)。
- 开局每方 5 枚棋子：1 枚宗师（师）+ 4 枚弟子（徒），摆在各自底线上，宗师居中。
- 每局从 16 张牌里随机发 5 张：红方 2 张、蓝方 2 张、中间 1 张交换牌。交换牌上的印记颜色决定先手（红印红方先）。
- 每回合必须做一件事：用一张手牌走一枚棋子，走法完全由牌面决定。走完后这张牌进入交换位，原来的交换牌回到自己手里。
- 牌面走法以持牌人视角记录为 `[dx, dy]`（+dx 向右，+dy 向前）。蓝方读同一张牌时取 `(-dx, -dy)`，前端按观看者方向翻转棋盘并镜像蓝方牌面。
- 不能落在自己的棋子上，不能走出棋盘；落在对方棋子上即吃子。没有「将军」概念，允许走到会被吃的格子。
- 胜负（二选一，先达成者立刻获胜）：
  - **石之道**：用任意棋子吃掉对方宗师。
  - **川之道**：让自己的宗师走进对方寺门。
  - 一步同时满足两条时按石之道计。
- 无路可走：轮到的一方两张牌都没有任何合法走法时，必须选一张手牌与交换牌对调并跳过回合（`pass`）。
- 三连重复：同一局面（回合方 + 棋子 + 双方手牌 + 交换牌）出现三次判和。建房配置 `repetition_draw` 可关闭（默认开）。
- 终局：结束后进入逐人确认，全部玩家确认后才允许 Play Again；bot 自动确认。

## 数据资产

`game/assets/onitama/cards.json`：16 张基础牌（虎、龙、蛙、兔、蟹、象、鹅、鸡、猴、螳螂、马、牛、鹤、野猪、鳗、眼镜蛇），红印 8 张、蓝印 8 张，每张含 `id / name / name_zh / icon / stamp / moves`。前端 `CARD_GALLERY` 与该文件逐张一致，由 `tests/test_onitama.py` 断言防止漂移。

## 状态、动作与视图

状态字段（`OnitamaGame.init_game`）：`phase`、`board`（`"x,y"` → `{owner, kind, color}`）、`hands`、`spare`、`in_play`、`order`、`players`、`config`、`current_turn`、`first_player`、`ply`、`last_move`、`activity`、`position_counts`（重复局面计数）、`game_over`、`winner`、`result_reason`、`confirmed`。

动作 schema（`additionalProperties: False`）：

| 动作 | 字段 | 说明 |
| --- | --- | --- |
| `move` | `card`, `from`, `to` | 服务端用 `legal_actions` 校验牌归属、起止格与牌面走法 |
| `pass` | `card` | 仅当没有任何合法 `move` 时可用 |
| `confirm_end` | 无 | 终局后每人一次 |

配置 schema：`ai_difficulty`（easy / normal / hard，默认 normal）、`repetition_draw`（默认 true），拒绝未知键。

公共视图对每位观看者单独生成：只暴露自己的合法动作，牌面按观看者方向转好。视图额外带 `analysis`（纯派生，不含隐藏信息）：当前可直接取胜的走法、每步是否送对手一步取胜（`master_risk` / `temple_risk`）、把某张牌换出去是否让对手立刻取胜（`handover`）、双方宗师到寺门的距离、是否只能 pass。前端 Hint 只读这个字段，不在前端判定规则。

## Bot 设计

`game/onitama_ai.py`：迭代加深 alpha-beta，候选全部来自 `legal_actions`，因此不可能走非法着。

- 终局分：取胜 `WIN - ply`，鼓励更快取胜。
- 局面评估：弟子数差 ×120、弟子到对方寺门的距离 ×3、双方宗师到对方寺门的距离 ×26、可被吃的子（`_reach`：宗师 90 / 弟子 40）。叶子节点先做一步取胜检测。
- 着法排序：取胜着 → 吃子 → 推宗师。
- 三档：`easy`（深度 1、0.12s、250 节点、jitter 35）、`normal`（深度 3、0.8s、6000 节点、jitter 5）、`hard`（深度 5、2.2s、40000 节点、无 jitter）。
- jitter 的随机种子取自 `position_key` 的 crc32，同一局面必选同一着，测试可复现。

## 前端设计

- **主体布局**：棋盘直接放在 Game 面板内，不套额外根容器。手机端自上而下：状态行 → 对手手牌 → 棋盘 → 自己手牌 + 交换牌 → 走法记录（折叠）。桌面端（≥900px）左棋盘、右侧上下放对手牌与自己牌。
- **走一步**：点手牌 → 点亮起的己方棋子 → 点落点。落点用圆点表示空位、红圈表示吃子、绿点表示可直接取胜；点其他格子取消选择。
- **牌面**：上排「图标 + 5×5 走法图」，下排牌名；印记是右上角小圆点。对手牌面按对手方向旋转显示。
- **无路可走**：不新增一块区域，自己的两张手牌直接变成虚线框的换牌按钮，上方一行小字提示「点一张牌换掉并跳过」，高度与平时一致。
- **终局**：终局时隐藏状态行与双方手牌，终局面板置顶，显示胜负、获胜方式与双方剩余棋子/弟子/吃子/被吃统计；每位玩家点「确认终局」后才出现 Play Again。
- **Room Controls 联动**：共享外壳在游戏结束时会把 Room Controls 重新展开（手机是抽屉并把游戏面板设为 inert，桌面是浮层并盖住终局面板）。`onitama.js` 在首次检测到终局后的 2 秒内把 Room Controls 收起，保证终局面板立即可点；之后玩家仍可手动展开。
- **Help / Explain / Hint**：共享组件。Help 六个 tab（基本规则、走一步、怎么赢、十六张牌、无路可走、终局），讲操作流程的三个段落各内嵌一张带编号标注的手机实拍截图（`static/assets/onitama/help-{turn,pass,end}.png`）。Explain 覆盖状态行、棋盘格、棋子、寺门、手牌、交换牌、终局面板、走法记录等具体元素。Hint 分「现在可以做什么 / 当前局势 / 先做什么」三段，并标出「换出去会让对手立刻取胜」的危险牌。
- **响应式**：≤420px 缩小走法图与字号；≤360px 进一步压缩间距，并按视口高度限制棋盘尺寸（最小 248px），保证 320×640 一屏内放完。
- **文案**：非游戏 UI 用英文；牌名、状态、Help、Explain、Hint 中英双语。
- **按需加载**：`GAME_ASSETS.onitama` 带 `loadOnStart: true`，大厅配置框静态写在 `static/index.html`。

## 接线清单

后端与元数据：

- `game/onitama.py`、`game/onitama_ai.py`、`game/assets/onitama/cards.json`
- `game/definitions.py`（`register_game`）、`game/__init__.py`（导出 `OnitamaGame`）
- `game/tags.py`（`abstract`）、`game/ai_metadata.py`（`STRATEGIC_AI_GAME_IDS`）、`game/dev_order.json`（`scripts/gen_dev_order.py` 重新生成）
- `app.py`：`notify_confirmed_end` 白名单与 `room:reopen` 确认检查白名单
- `scripts/bgg_weight_scrape.py`（`GAME_URLS`）

前端：

- `static/games/onitama.html`、`static/games/onitama.css`、`static/games/onitama.js`
- `static/assets/onitama/help-turn.png`、`help-pass.png`、`help-end.png`
- `static/game_assets.js`（`GAME_ASSETS.onitama`）、`static/index.html`（Select Game 选项、配置框、面板容器、加载器版本）
- `static/app.js`（渲染分发与配置读写）、`static/games/shared.js`（开局载荷分支）、`static/room.js`（`GAME_WEIGHT.onitama = 1.66`、配置刷新）

测试：`tests/test_onitama.py`（30 项）、`tests/test_onitama_room.py`（7 项）。

## 测试与 UI 验收记录

- `python3 -m unittest tests.test_onitama tests.test_onitama_room`：全部通过。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_help_contract`：通过。
- `python3 -m unittest tests.test_game_dev_order tests.test_ai_metadata tests.test_game_names tests.test_game_updated_at`：通过。
- `node --check static/games/onitama.js`、`node scripts/smoke_load.cjs onitama`：通过。
- 浏览器实测（Playwright + 本机 Chrome，390×844 / 320×640 / 320×700 / 1024×768 / 1440×900）：无元素重叠、无页面横向滚动、无 4xx；验证了选牌→选子→落点、Hint、Help 六个 tab、Explain、无路可走换牌跳过、终局确认→Play Again。

## 已知限制与未检查项

- 只实现基础 16 张牌，两套扩展未做。
- 320×568 这类极矮视口仍需纵向滚动（棋盘有 248px 下限以保证可点）。
- 终局逐人确认只在「1 名真人 + 1 个 bot」下实测；两名真人的双端确认流程未在浏览器里跑。
- 未在实体手机上做触摸测试，仅用桌面 Chrome 的手机视口。
- 危险牌只在 Hint 对话框里提示，牌面上不做标记，保持棋盘干净。
- `tests.test_game_tags` 有一条与本次无关的既有失败（`azul_sintra`、`marrakech` 缺标签），未改动。
