# task256 · 神骰鬼脸 / Mythical Dice

## 游戏身份

- 实体桌游：**Mythical Dice**（BGG 191071，Manfred Reindl 设计；2024 年 IELLO 英文版，首次发行名为 *Skull King: Das Würfelspiel* / *Mino Dice*）。3–6 人吃墩骰子游戏，单局约 20–30 分钟。
- 中文名：神骰鬼脸（B 站试玩视频《最不可控的吃墩现场！聚会赌狗桌游〈神骰鬼脸〉》使用的译名）。
- BGG：`https://boardgamegeek.com/boardgame/191071/mythical-dice`，averageweight **1.5806**（2026-12-20 用 `scripts/bgg_weight_scrape.py` 的 `_fetch_weight` 抓取）→ `static/room.js` 的 `GAME_WEIGHT.mythical_dice = 1.58`，URL 已登记在 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS`。
- 平台登记：`game_id = "mythical_dice"`，name "Mythical Dice"，name_zh "神骰鬼脸"，`min_players = 3`，`max_players = 6`，`turn_mode = "turn"`，配置项 `variant`（`standard` / `simple`）与可选 `seed`。
- 战略 AI 标记：`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS` 已含 `mythical_dice`（专用启发式策略，见「机器人」）。
- 规则来源：IELLO 官方英文规则书 `https://iellogames.com/wp-content/uploads/2024/12/Mythical-Dice_Rulebook_EN_V1-Light.pdf` 与官方计分纸 `https://iellogames.com/wp-content/uploads/2024/12/Mythical-Dice_Scorepad_EN_V1-Revised.pdf`（本地副本在忽略目录 `tmp/mythical_dice/`，骰面数据按规则书第 3 页图示逐面核对）。视频只用于确认游戏身份与译名，规则以官方说明书为准。

## 规则摘要（与官方规则书对应）

### 骰袋（36 颗）

| 骰子 | 颗数 | 六个面 | 类型 |
| --- | --- | --- | --- |
| 牛头怪 Minotaur（棕） | 1 | 🐂×4、🏳️×2 | 特殊 |
| 狮鹫 Griffin（绿） | 3 | 🦅×4、🏳️×2 | 特殊 |
| 美人鱼 Mermaid（蓝） | 2 | 🧜×4、🏳️×2 | 特殊 |
| 红 | 7 | 7, 7, 6, 6, 5, 5 | 数字 |
| 黄 | 7 | 5, 5, 4, 4, 3, 3 | 数字 |
| 紫 | 8 | 3, 3, 2, 2, 1, 1 | 数字 |
| 灰 | 8 | 7, 1, 1, 🏳️, 🏳️, 🏳️ | 数字（面值为 7/1，🏳️ 为 0） |

### 回合结构

- 轮数：3–4 人 8 轮，5 人 7 轮，6 人 6 轮。第 N 轮每人从骰袋抽 N 颗骰子（每轮重新抽满骰袋并洗混），手牌只对自己可见。
- 每轮先同时秘密叫墩（0 到本轮骰子数），全员锁定后同时公开。
- 每墩由领出者先掷一颗骰子，其后按座位顺时针轮流。数字骰必须跟首色：本墩第一颗数字骰的颜色；特殊骰领出时不定色，由之后第一颗数字骰定色。手里有首色就必须先跟这一色，特殊骰任何时候都可以掷。
- 一墩掷满后立即结算：数字最大者赢（不看颜色），同数后掷者胜；白旗 🏳️ 记 0，整墩全是白旗时领出者胜；符号克制为 牛头怪 > 狮鹫 > 美人鱼 > 牛头怪，三种符号同墩时美人鱼胜，同符号后掷者胜；符号大于所有数字。
- 本墩赢家领出下一墩；最后一墩的赢家领出下一轮第一墩。
- 奖励（仅本轮叫准且被击败的骰面不是白旗时发放）：牛头怪赢墩，墩里每个狮鹫符号 +30；美人鱼赢墩且墩里有牛头怪符号 +50。

### 计分

- 叫墩 ≥ 1 且叫准：每墩 +20（`20 × 叫墩数`），并兑现本轮奖励。
- 叫墩 ≥ 1 未叫准：每差一墩 −10。
- 叫 0：成功 +10 × 轮次数，失败 −10 × 轮次数。
- 全部轮次结束后累计总分最高者获胜，并列共享胜利。
- 简化变体（规则书附录）：未叫准不扣分（负分按 0 计），不发放奖励。

## 状态与实现

新增 `game/mythical_dice.py`、`game/mythical_dice_ai.py`、`game/assets/mythical_dice/dice.json`（骰子目录）和 `tests/test_mythical_dice.py`，使用项目标准 `init_game / get_legal_actions / apply_action / get_public_view / bot_move / serialize / deserialize` 接口。

- 阶段：`bidding → playing → trick_review → … → round_review → bidding … → final_review → game_over`。每墩结算保留桌面，全员确认后继续；最后一墩直接展示本轮计分，全员点 Next Round 才重新抽骰；终局详尽计分需全员 Confirm Results 后才进入 `game_over`（Play Again 由房间层控制）。
- 动作：`bid`、`roll`、`next_trick`、`next_round`、`confirm_results`，均携带 `game_token`、`round_number`、`trick_number`，防止旧局、旧轮、旧墩的重复请求误作用。
- 掷骰结果由服务端根据 `base_seed` 派生的确定性随机数决定（`hide_config_seed=True`），客户端只传 `die_id`；服务端独立校验身份、阶段、字段类型、骰子归属和跟色，非法动作不改变状态。
- 公开视图不含别人的手牌、未公开的叫墩、骰袋顺序或 seed；`bot_action_visibility="type"` 保证事件与 bot:action 不泄露叫墩值和骰面。`SERVER_HOOKS` 声明活动存档下载/房间载入保护、断线重连恢复与机器人重调度，`app.py` 不出现游戏 id 分支。
- 机器人（`game/mythical_dice_ai.py`）只接收自身可见视图：按骰面期望强度、特殊骰数量和已公开信息估算叫墩；掷骰时依据剩余目标、本墩首色、公开骰面选择合法骰子（需要跟色时优先跟色，赢够之后主动躲墩）。属于练习级启发式机器人，可自动跑完整局。

## 前端约定（DEV_GUIDE.md / designs/room_control.md / designs/task40.md）

- 新增 `static/games/mythical_dice.{html,css,js}` 与 `static/games/mythical_dice_hints.js`，JS 使用 IIFE，只暴露 `MythicalDice` 前缀入口；HTML template、CSS、JS 在 `static/game_assets.js` 的 `GAME_ASSETS` 注册按需加载，`static/index.html` 只保留空面板、Room Control 配置卡和页头操作占位容器。
- 配置只有 Room Control 里的 Rules 下拉（Standard / Simplified），主面板不放配置控件；非游戏 UI 文案用英文，游戏内骰子/术语随 Help 语言在中英文间切换。
- 布局：状态条（阶段、轮到谁、轮次/墩数）→ 本墩桌面（首色、每人骰位、公开叫墩、本墩结果、确认条）→ 自己的骰子（每颗骰子显示六个面）与叫墩控件 → 本轮计分；右侧为玩家列表（已赢/叫墩/奖励/战利品堆）、骰袋余量和历史。手机单栏，≤520px 手牌四列，桌面双栏。
- 交互：点一颗骰子后在自己的骰子区覆盖半透明原地确认层（Roll / Cancel），底层骰子临时不可点，Esc 或点空白取消；叫墩先点数字再点 Confirm Bid；Next Trick / Next Round / Confirm Results 不做二次确认。
- Help（5 个章节：上手流程、骰子、每墩怎么比、计分与奖励、变体与范围）含三张带编号的手机界面截图，图例按编号写在对应段落；Explain 模式解释具体元素（轮次、首色、目标、每个骰子、确认层等）；Hint 在问号左边，结合当前局势给优先级和理由。三张图由 `scripts/gen_mythical_dice_help_figures.cjs` 从真实界面渲染生成，只带编号，中英文共用。

## 接线清单

| 文件 | 改动 |
| --- | --- |
| `game/mythical_dice.py`、`game/mythical_dice_ai.py`、`game/assets/mythical_dice/dice.json` | 新增规则、AI 与骰子数据 |
| `game/definitions.py` | 注册 `GameDefinition`（name / name_zh / 3–6 人 / turn） |
| `game/__init__.py` | 导入并加入 `__all__` |
| `game/ai_metadata.py` | `STRATEGIC_AI_GAME_IDS` 加入 `mythical_dice` |
| `game/tags.py` | 标签 `("filler", "push_your_luck", "trick_taking")` |
| `game/dev_order.json`、`game/updated_at.json` | `python3 scripts/gen_dev_order.py` 重新生成 |
| `static/index.html` | `mythicalDicePanel`、`mythicalDiceConfigBox`、`mythicalDiceHeaderActions` 占位；资源版本号 |
| `static/game_assets.js` | `GAME_ASSETS.mythical_dice` |
| `static/app.js` | `renderGameState` 分支调用 `renderMythicalDiceGameState` |
| `static/games/shared.js` | `emitRoomStart` 配置分支调用 `getMythicalDiceConfig` |
| `static/room.js` | `GAME_WEIGHT.mythical_dice = 1.58` |
| `scripts/bgg_weight_scrape.py` | `GAME_URLS` 登记 BGG 页面 |
| `scripts/gen_mythical_dice_help_figures.cjs` | 生成 Help 配图 |
| `static/assets/mythical_dice/help-{bidding,roll,review}.png` | Help 内嵌界面图 |
| `tests/test_mythical_dice.py`、`tests/mythical_dice.browser.cjs` | 规则/隐私/计分/机器人测试与浏览器回归 |

## 取舍与未确认项

- 中文术语采用 牛头怪 / 狮鹫 / 美人鱼 / 白旗；未查到官方简体中文版的统一译名，以视频与直译为准。
- 叫 0 的得分按「10 × 当前轮次数」结算（规则书原文），不是骰子数以外的固定值；两者在本实现里数值相同。
- 简化变体只去掉了扣分与奖励，叫墩与跟色规则不变。
- 机器人是练习级启发式，不读取对手手牌，强度有限。

## 验证

### 自动检查（2026-12-20）

- Python：`python3 -m unittest tests.test_mythical_dice tests.test_frontend_style_assets tests.test_help_contract tests.test_server_hooks tests.test_game_dev_order tests.test_ai_metadata tests.test_game_tags tests.test_game_updated_at` → 91 项通过。9 个跳过项全部是其他游戏 Explain 默认属性的跳过，与本游戏无关。已执行 `python3 scripts/gen_dev_order.py`。
- 前端：`node --check static/games/mythical_dice.js`、`node --check static/games/mythical_dice_hints.js`、`node scripts/smoke_load.cjs mythical_dice` 通过。
- 浏览器回归：`PLAYWRIGHT_MODULE=<playwright-core> ROOM_TEST_URL=http://127.0.0.1:8794 node tests/mythical_dice.browser.cjs` 通过。
  - 真实房间：按需加载（进房前面板为空、游戏脚本未加载）、Hint 在问号左边、Help 五个章节与三张编号截图（`naturalWidth > 0`）、中英文切换、Esc 关闭并恢复焦点、叫墩锁定、原地确认层（打开时底层手牌 `inert`、焦点在 Roll，Esc 取消）、完整一轮、轮末暂停（全员确认才进下一轮）、刷新后重连恢复座位与牌局。
  - 夹具视图：bidding / playing / trick_review / round_review / final_review / game_over / spectator 七种视图 × 1440 / 1024 / 390 / 320px，检查整页无横向滚动、面板与弹窗内无容器溢出、主要区块无重叠、320/390px 顶部状态条不被外壳吸顶栏遮挡；含超长英文名与长中文名。
  - Explain：点击具体元素弹出解释（含被禁用的骰子），解释期间不发送任何动作；战利品堆骰面保留骰子颜色。
- Help 配图：`ROOM_TEST_URL=… node scripts/gen_mythical_dice_help_figures.cjs` 生成三张图，浏览器内确认加载成功；图例 12 条在 320px 下正常换行。
- `git diff --check` 通过。

### 验收中发现并修掉的问题

- 320px 下 Score sheet 里超长名字横向溢出：给 `.mythical-dice-history-round strong` 与 `.mythical-dice-history-chips span` 加 `overflow-wrap: anywhere`。
- Help 图例用网格布局时，`</b>` 之后的文字被拆成独立网格项，逐字换行：图例改为绝对定位编号 + 块级文本。
- 确认层打开时底层手牌仍可被键盘聚焦：打开时给手牌容器设 `inert`，关闭或清场时恢复。
- 玩家战利品堆里的骰面缺少颜色变量：补 `.mythical-dice-panel .k-*` 通用变量规则。

### 未通过 / 未运行

- `tests/game_assets.browser.cjs` 在当前工作区失败：它期望首页只加载 `/static/games/shared.js`，而 `static/index.html` 现已同时加载 `shared_help.js` 与 `shared_effects.js`（并行会话/既有状态）。失败点在第 50 行的初始资源断言，与本游戏无关；本游戏的按需加载已在 `tests/mythical_dice.browser.cjs` 内单独断言。
- 完整 `python -m unittest` 未运行（只跑上面列出的相关模块）。
- 触屏三秒提示、真实 6 人满员局面的实机截图未单独覆盖；6 人只在 Python 测试中由机器人跑完整局。
- 验收截图在忽略目录 `tmp/mythical_dice/ui/`，未随补丁提交。
