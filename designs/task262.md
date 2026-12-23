# 诡秘豪宅（Mysterium）设计与验收记录 · task262

> 注册名「诡秘豪宅」；官方中文版译名《诡秘庄园》。`game_id = "mysterum"`。
> 本文件记录规则实现、线上适配、Agent 鬼魂（Agent DM）接入、前端结构与 UI 验收。

## 1. 概览

- 类型：合作推理、拼图、创意表达（`game/tags.py`：`cooperative` / `puzzle` / `creative`）。
- 座位：真人鬼魂模式 3–7 席（第 1 席是鬼魂，其余 2–6 席是灵媒）；Agent 鬼魂模式 2–6 席，全员灵媒。
- 一局两阶段：第一阶段最多七个「小时」，灵媒各自按 嫌疑人 → 地点 → 凶器 的顺序找齐自己的三张卡；第二阶段鬼魂暗指真凶组并给出三张共享幻象卡，灵媒分组投票。全员同胜负。
- 目录权重：`static/room.js` 的 `GAME_WEIGHT.mysterum = 1.89`（BGG `boardgame/181304/mysterium`）。

## 2. 规则实现（`game/mysterium.py`）

### 2.1 开局
- 按难度 × 灵媒人数决定每类候选卡数量（`CARD_COUNTS`）：简单 4–7 张、普通 5–8 张、困难 6–9 张。
- 每位灵媒在每类里秘密分配一张目标卡（`state["assignments"]`）。
- 幻象牌堆洗匀后，鬼魂手牌 7 张（`HAND_SIZE`）。

### 2.2 第一阶段：七个「小时」
- `ghost`：鬼魂给每位尚未完成的灵媒发 1–4 张幻象卡；一张手牌只能给一位灵媒（发出即离手）。
- `guessing`：每位灵媒从当前类别的候选卡里选一张并锁定。
- 猜对：进入下一类别，丢掉手头幻象卡；猜错：保留幻象卡，下个小时鬼魂追加新卡。
- 手牌补充：每个小时开始补到 7 张；全部灵媒发完后也补一次。中途发空立即补满；牌堆也空时不再发牌，直接进入解读（`_force_guessing`）。
- 七个小时结束仍有灵媒没找齐三张卡 → 全员失败（`time_up`）。

### 2.3 灵视（Clairvoyancy）
- 灵视指示物数量按灵媒人数（`TOKENS_BY_PSYCHICS`）：1–2 人 0 枚，3–4 人 4 枚，5–6 人 6 枚；第 4 小时开始时已用掉的指示物回满。
- `tokens` 阶段：灵媒可在其他灵媒的猜测上放「同意 / 不同意」，预测正确灵视等级 +1。
- 灵媒找齐三张卡时，每剩一个小时再 +1 级。

### 2.4 乌鸦（换牌）
- `CROWS`：简单每小时一次，普通整局三次，困难整局一次。弃掉任意数量的手牌并立即补满。

### 2.5 第二阶段：指认真凶
- 每位灵媒找齐的三张卡组成一组并编号；1–2 名灵媒（无灵视指示物）时补诱饵组到 4 组，避免二选一。
- `culprit`：鬼魂暗选真凶组，再从手牌选 3 张幻象卡（洗混，灵媒看不到对应关系）。
- `vote`：按灵视等级分三波投票——等级 ≤ 4 看 1 张，5–6 看 2 张，≥ 7 看 3 张；没有灵视指示物的局三张全公开。
- 计票：票数最多的组被指认；平票时由投给平票组里等级最高的灵媒那一票决定（同等级按座位靠前）。
- 指认正确全员获胜（`culprit`），否则全员失败（`wrong_culprit`）。

### 2.6 轮末暂停与终局确认
- `round_end`（本小时回顾）与 `final_review`（终局回顾）都要所有席位确认后才继续；`final_review` 全员 `confirm_end` 后才进入 `game_over`。

## 3. 线上适配

- **一席 = 一灵媒**。实体规则里两人或三人局一人操控两位灵媒的变体没有实现，人少时改用诱饵组。
- **无沙漏**。所有待解读的灵媒锁定后进入结算，没有倒计时。
- **鬼魂手牌**每个小时开始时补满七张（实体规则是每发一位灵媒补一次），这样 Agent 鬼魂一次请求可以覆盖整轮；中途发空立即补满，牌堆也空则直接进入解读。
- 1–2 名灵媒的第二阶段三张共享卡全部公开。

## 4. 状态、动作与隐藏信息

- 动作（`ACTION_TYPES`）：`project`、`discard`、`culprit`、`guess`、`lock`、`token`、`untoken`、`lock_tokens`、`vote`、`next_round`、`confirm_end`。
- 阶段（`stage`）：`ghost` → `guessing` → `tokens` → `round_end` → … → `culprit` → `vote` → `final_review` → `game_over`。
- 隐藏信息由 `get_public_view` 按视角裁剪：灵媒拿不到任何分配表、鬼魂手牌、揭晓前的真凶组，也拿不到计票前的任何投票；机器人投票通过 `bot_action_visibility={"vote"}` 隐藏。
- 机器人：规则型灵媒（按幻象卡与线索卡的标签重合度打分）、规则型鬼魂（`_auto_ghost_plan` / `_auto_culprit_plan`，也用作 Agent 兜底）。
- `SERVER_HOOKS`：`hide_config_seed`、`active_game_guard="unfinished"`、`blocks_save_download`、`blocks_room_load`、`deserialize_on_load`、`restore_for_reconnect`、`run_bots_on_reconnect`、`notify_confirmed_end`、`start_guard`、`room_min_players`、`start_min_players`、`sync_room_config_after_start`、`agent_roles/agent_rules/agent_request/agent_apply`。`app.py` 里没有 `mysterum` 分支。

## 5. Agent 鬼魂（Agent DM）

接入方式见 `designs/introduce_ai.md`「第九个接入」。要点：

- 角色 `ghost`：`output="structured"`、`required=False`、带规则型 `fallback`（`_ghost_fallback`）、`max_retries=2`。
- 调用时机：`stage="ghost"`（任务 `visions`）与 `stage="culprit"`（任务 `culprit`）；一次请求覆盖本回合所有待发灵媒。
- Prompt 输入（鬼魂视角）：手牌（1 起编号 + 简述）、剩余乌鸦数、上次备忘 `note`；任务 `visions` 另带每位待发灵媒的当前类别、目标卡、同类候选卡、已持有的幻象卡；任务 `culprit` 带全部分组。
- 图片：手牌幻象卡以 ≤512px JPEG data URL 随请求发送（`AgentImage`，标签 `hand card N (vNN)`）。图片不进存档、预览与日志。
- 输出 schema：`visions[{psychic, cards[1..4]}]`、`discard[]`、`culprit`、`shared[3]`、`note`。玩家看不到 `note`。
- 应用与容错（`_agent_apply`）：
  - 先按「请求时展示的那手牌」把编号映射成卡 id，再执行弃牌与发牌。
  - 模型漏发的灵媒由规则型鬼魂从当前手牌补发，已发出的卡不会重复使用。
  - 第二阶段只有 `culprit` 合法且 `shared` 恰好 3 张才采用，否则用 `_auto_culprit_plan`。
  - 决策键 `ghost:<game_instance_id>:<task>:<round>:<agent_seq>`，过期结果丢弃。
- 不声明 `sponsor_id`：出资人在 Agent 模式下是灵媒，但鬼魂的分配表与手牌必须发给模型才能出题——与 AI 画物语、D&D DM 同样的取舍；这些信息只进模型端点，不进任何玩家视图。
- 失败：运行时按角色重试 2 次；仍失败时赞助人收到一次错误对话框，房间停在 Agent 行动上并覆共享蒙版，只提供 Retry；读档房间移除 Agent 后由规则型鬼魂接手。
- 开局与人数门槛：
  - `start_guard`：Agent 模式要求 2–6 席、至少一名真人、房间 Agent 已开启并已配置。
  - 目录 `min_players = 2`；`room_min_players` 在房间 Agent 已开启且已配置时给 2，否则 3；`start_min_players` 只认显式 `ghost_mode="agent"`。
  - 大厅配置在 `room:start` 才提交，`room.game_config` 在大厅为空，所以 `room_min_players` 以房间 Agent 就绪状态判断（配置卡会让 Agent 开关跟随鬼魂选择）。2026-12-22 修复前，Agent 房间的大厅仍按真人鬼魂要求 3 席，Start 按钮被禁用。

## 6. 前端

文件：`static/games/mysterum.html`、`static/games/mysterum.css`（类名 `mysterium-*`）、`static/games/mysterum.js`。

- 全局：`renderMysterumGameState`、`getMysterumConfig`、`updateMysterumConfigUI`；元素 ID 与 data 属性统一用 `mysterum` 前缀（Explain 标记为 `data-mysterum-explain`，与共享组件按 `game_id` 派生的属性一致）。
- **房间配置卡**（`mysterumConfigBox`，位于默认折叠的房间控制面板内）：鬼魂模式（Human ghost / Agent 鬼魂）与难度；开局后隐藏。选 Agent 鬼魂时自动开启房间 Agent 并发送本机设置，提示行显示当前状态；Agent 模式超过 6 席时提示先移除一个座位。
- **Header**：💡 Hint 在 ? Help 左边；Explain 由左侧共享工具坞提供。Help / Hint 支持中英切换与 Esc 关闭。
- **Explain**：46 处标记，解释到具体元素（候选卡、幻象卡、分配表、分组、灵视指示物、状态条等）。
- **Hint**：按当前阶段与视角给出排序后的建议与理由。
- 幻象卡灯箱放大、线索卡名称 tooltip（中 · 英）、轮末回顾与 Next Round / 终局确认。
- Agent 行动中显示「The Agent ghost is choosing visions…」占位；失败时由共享蒙版接管。

## 7. 资源

- `game/assets/mysterum/clues.json`：54 张线索卡（嫌疑人 / 地点 / 凶器各 18 张，名称按官方卡表核对）。
- `game/assets/mysterum/visions.json`：60 张幻象卡（id、文件名、标签、中英画面描述）。
- `static/assets/mysterum/visions/v01.jpg … v60.jpg`：60 张原创幻象图，512×768，约 4.9 MB。官方牌库是 84 张；本项目用 60 张原创图，规则不受影响。
- 生成脚本：`scripts/gen_mysterium_assets.py`。

## 8. 接线清单

| 文件 | 内容 |
| --- | --- |
| `game/mysterium.py` | 规则、视图、bot、Agent 钩子、`SERVER_HOOKS` |
| `game/definitions.py`、`game/__init__.py` | 注册 `mysterum`（`name_zh="诡秘豪宅"`） |
| `game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`、`game/updated_at.json` | 标签、🤖 标记、开发顺序、时间戳 |
| `static/games/mysterum.{html,css,js}` | 游戏前端 |
| `static/game_assets.js` | `mysterum` 条目：`mysterum.js?v=7`、`mysterum.css?v=1`、`mysterum.html?v=1` |
| `static/index.html` | `mysterumConfigBox` / `mysterumHeaderActions` / `mysterumPanel` 挂载点；`game_assets.js?v=753`、`shared.js?v=app_v76` |
| `static/games/shared.js` | Start 时带上 `getMysterumConfig()`；房间状态刷新时调用 `updateMysterumConfigUI()` |
| `static/app.js` | 渲染分发到 `renderMysterumGameState` |
| `static/room.js` | `GAMES_WITH_OWN_AGENT_CONTROL` 加 `mysterum`；`GAME_WEIGHT.mysterum = 1.89` |
| `scripts/bgg_weight_scrape.py` | `GAME_URLS["mysterum"]` |
| `tests/test_mysterium.py`、`tests/test_agent_ui_contract.py` | 规则 / Agent / 房间门槛 / 前端契约测试 |

## 9. 测试与验收记录

### 9.1 自动化检查（2026-12-22）

| 检查 | 结果 |
| --- | --- |
| `python3 -m unittest tests.test_mysterium` | 40 项通过 |
| `python3 -m unittest tests.test_agent_ui_contract tests.test_frontend_style_assets` | 通过 |
| `python3 -m unittest tests.test_help_contract` | 通过 |
| `python3 -m unittest tests.test_server_hooks` | 通过 |
| `python3 -m unittest tests.test_game_dev_order tests.test_ai_metadata tests.test_game_updated_at` | 通过 |
| `node --check static/games/mysterum.js` | 通过 |
| `node scripts/smoke_load.cjs mysterum` | `LOAD_OK mysterum` |
| `git diff --check` | 无空白错误 |

### 9.2 浏览器验收（2026-12-22）

环境：本地真实服务器（`127.0.0.1:8791`，独立数据目录）+ headless Chrome（playwright-core）；脚本在仓库外 `/Users/minimax/.minimax/obg-mysterium-qa/ui_check.cjs`，截图在同目录 `shots/`，结果 93 / 93 通过、0 失败。

- **Part A · 真人鬼魂 + 2 个机器人灵媒（真实房间）**
  - 大厅配置卡可见；鬼魂模式 `human` / `agent`、难度 `easy` / `normal` / `hard`；默认 human / normal；难度提示随选择更新。
  - 选 Agent 鬼魂会提示先在 Settings → Agent 保存设置；切回真人鬼魂会关闭房间 Agent。
  - 开局后配置卡隐藏；Header 动作可见；Hint 在 Help 左边；Explain 在共享工具坞可见。
  - 鬼魂阶段 7 张手牌、2 位灵媒；发牌流程走通；小时回顾与 Next Round。
  - 320 / 390 / 1024 / 1440 四个宽度：无整页横向滚动、无元素越界、无区块重叠、无破图。
  - Help / Explain / Hint 弹窗与 Esc；幻象灯箱与 Esc；线索卡悬停 tooltip；无页面错误。
- **Part B · 阶段夹具矩阵**
  - 44 个阶段公视图（3 / 5 / 7 人局 × 鬼魂 / 灵媒 × 各阶段，另加 Agent 视角）× 4 宽度 = 176 次渲染，全部无溢出、无重叠、无破图。
- **Part D · Agent 鬼魂端到端（本地假 OpenAI 兼容端点，不写真实凭据）**
  - 大厅提示 `Agent ready: 2–6 psychics can start without a human ghost. ✓`，2 席可开局。
  - Agent 鬼魂发牌成功，灵媒收到幻象卡；模型端点收到 7 张手牌图。
  - 灵媒选卡、锁定、小时结算、Next Round 走通。
  - 强制模型 500：赞助人收到一次错误对话框 + 共享蒙版；Esc 关闭对话框后蒙版仍在；Retry 后恢复并完成该小时。
  - 一次非法 JSON：运行时自动重试成功，蒙版不出现；无页面错误。

目视复核截图：`ghost-stage-1440.png`、`agent-guessing-1440.png`、`agent-blocked-1440.png`、`round-end-320.png`、`ghost_culprit_5-1440.png`、`psychic_vote_5-390.png`。

## 10. 已知限制与未检查项

- Agent 鬼魂模式最多 6 席；7 席时配置卡提示移除一个座位，服务端 `start_guard` 拒绝开局。
- 大厅的鬼魂模式与难度是每浏览器本地选择，随 Start 提交（共享框架行为）；非房主浏览器的选择在按下 Start 时才生效。
- Agent 端到端只用本地假模型端点验证过；未用真实商业模型跑完整局，也未评估模型出牌质量。
- 真人鬼魂模式要求第 1 席是真人；鬼魂席位不能由机器人担任。
- 只做了视口宽度仿真（320 / 390 / 1024 / 1440），没有在真机触屏上测试拖拽与滚动。
- 幻象牌库为 60 张原创图，少于官方的 84 张。
