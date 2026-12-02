# Task 210: 黑桃大牌客（Ace of Spades）

## 游戏来源

- BGG：<https://boardgamegeek.com/boardgame/429861/ace-of-spades>（Devir，2025，设计 Benjamín Amorín，1–2 人，中文名「黑桃大牌客」）。
- 规则依据：
  1. 官方规则书 PDF（法语版，16 页，下载自 play-in.com，仅用于核对规则，不入库）。
  2. RulesPal 的英文规则书文本：<https://rulespal.com/ace-of-spades/rulebook>。
  3. B 站姬脑壳《看我用同花顺打爆你！单人卡牌桌游《黑桃大牌客》【小姬介绍】》BV16T1EzJEED（用户指定）。
  4. B 站雷电-游戏电波《黑桃大牌客玩法特色详解》BV1LWWj6NEuy（逐张敌人卡讲解）。
  5. Dale Yu 的评测（Opinionated Gamers），用于交叉核对生命值与场景数值。

## 规则实现

### 开局

- 扑克牌堆 52 张，小丑牌（🃏）放在一边，只有通过奖励才会加入牌局。
- 敌人牌堆 12 张：1 张无编号敌人（5 ❤️）在最上，编号 1–10 各随机抽 1 张，Lord Overkill（50 ❤️）在最下。
  生命值依次为 5、7、10、12、15、20、22、25、30、35、40、50；编号 2、5、8 是恶徒。
- 四个场景的子弹（🔫）与装填（🔄）分别为 2/2、3/2、3/3、4/4。
- 单人抽 8 张手牌；双人合作每人 5 张，桌面另有 3 张公共明牌（🤝）。

### 回合

- **Play Hand（🔫）**：从可用牌里选 5 张（简单难度 1–5 张），按最佳牌型结算伤害，子弹 −1，然后补满手牌。
- **Discard & Draw（🔄）** / **Renew deck（♻️）**：装填 −1。牌堆抽空不会自动洗回。
- 击败敌人后进入 `summary` 阶段，所有玩家点 Next Duel 才开始下一场。击败恶徒进入新场景时手牌、牌堆、弃牌堆全部重洗。
- 子弹归 0 而敌人仍有生命即失败；击败 Lord Overkill 即胜利。

### 牌型伤害

| 牌型 | 伤害 | 牌型 | 伤害 |
| --- | --- | --- | --- |
| 对子 | 1 | 葫芦 | 6 |
| 两对 | 2 | 四条 | 8 |
| 三条 | 3 | 同花顺 | 10 |
| 顺子 | 4 | 五条 | 12 |
| 同花 | 5 | 高牌 | 0 |

- 牌型组合里每张人头牌（J/Q/K）+1，每张 A +3；不在组合里的牌不提供加成。
- 顺子可以是 10-J-Q-K-A 或 A-2-3-4-5，不能 K-A-2-3-4 绕回。
- 引擎枚举所有可声明的牌型并取伤害最高的一种，因此「把葫芦只报成对子」这类报低牌型的规则自然成立。

### 奖励与惩罚

- 小兵给一次性奖励（⚡）：`hand` 时机改变当前这手牌（改花色、改点数、+伤害等），`instant` 时机立即生效（+子弹、+装填、多抽牌、从弃牌堆拿牌、把小丑牌放进手牌或洗进牌堆）。
- 恶徒在对决期间带惩罚（🚫），击败后给永久奖励（♾️）：免疫某种牌型、禁用某种花色或点数、减少子弹或装填、缩小手牌上限；永久奖励包括牌型改值（对子改为 3 点）、点数加成（K 改为 +3）、花色加成（每张方块 +2）等。
- Lord Overkill 按难度带胜利条件：简单无额外条件；普通要求至少一次牌型组合包含 ♠️A（用掉的黑桃 A 会被困在首领身上，不进弃牌堆）；困难要求最后一手牌的牌型组合包含 ♠️A（小丑牌可充当）；噩梦要求必须是真正的 ♠️A。
- 难度差异：简单可只打组成牌型所需的牌；困难不能查看弃牌堆；噩梦再把每场装填 −1。

### 合作模式

- 两人轮流，轮到的人必须打出一手牌，之前可以做任意多次弃牌或重整；回合结束后换人。
- 公共牌双方都能用，用掉后立即补新牌；对方手牌不可见。

## 数据

- `game/assets/ace_of_spades/enemies.json`：44 张敌人卡（无编号 4 张 + 编号 1–10 各 4 张）与 4 张难度首领卡。
- 每张卡带 `source` 字段：`rulebook`（官方规则书卡面）、`video`（视频中读到的卡面）、`designed`（原卡面无法核实，按同一套机制自拟）。
  - rulebook：秃鹫、蝎子、战士、淘金者、警长、伏都男爵、牌局之灵、莎伦、困难首领。
  - video：郊狼、掘墓人、水兵、掠鸦之徒、灾星简、强盗、恶狼、比利小子、探矿者、裁缝、屠夫、狂徒、传教士、烟囱怪、三枪客、约翰、普通与噩梦首领。
  - designed：其余 19 张。
- 视频读到的卡面文字可能有个别出入，`designed` 卡牌的效果是为本实现设计的，后续拿到实体卡后可逐张替换。

## 后端

- `game/ace_of_spades.py`：规则、牌型评估、状态机、公开视图、预览。
  - 状态：`deck` / `discard` / `shared` / `players[pid].hand` / `enemy_deck` / `enemy` / `one_time` / `permanent` / `trapped` 等。
  - 动作：`play_hand`（`cards`、`bonuses`）、`discard_draw`（`cards`）、`renew_deck`、`use_bonus`（`bonus`、`cards`、`discard_bonus`）、`next_duel`。
  - `preview_action`：只读预览，供前端显示当前选牌的最佳牌型与伤害，不修改状态。
- `app.py` 新增通用 `game:preview` 事件，仅在模块实现 `preview_action` 时回传结果。
- 没有为本作开发 AI：单人游戏不需要 bot，合作模式由两名真人轮流行动，`bot_move` 返回 `None`，Select Game 不标 🤖。

## 前端

- `static/games/ace_of_spades.html` / `.js` / `.css`，通过 `static/game_assets.js` 懒加载。
- 布局：状态条（状态、对决进度、Log 按钮）→ 敌人卡（生命、子弹、装填、剩余敌人、牌堆、弃牌堆、重整牌堆、惩罚、奖励、首领条件）→ 一次性与永久奖励 → 手牌。合作模式的公共牌并入手牌区并用 🤝 标记，日志改为弹窗。
- 手机端（宽度小于 600px）压缩为一屏：脚本按视口实测高度写入 CSS 变量 --aos-height，手牌区占满剩余高度，牌面按可用高度与宽度取小值缩放，行数由 --aos-rows 决定。
- 交互：点牌选择，选中的牌显示红框与 ✓ 标记；手牌区底部常驻操作条提供 Discard and Draw（🔄）与 Play Hand（🔫），选牌后可用，再点已选的牌或点击周围空白取消选择；一次性奖励点一下加入当前这手牌或立即使用（需要选牌时弹出选择框）。
- Help / Explain 使用共享模块 `shared_help.js` 的 `obgCreateHelp` / `obgCreateExplain`，弹窗支持 Esc 关闭。
- 开局配置只有难度，放在 Room Control 的游戏配置卡（`aceOfSpadesConfigBox`）。

## 测试

- `tests/test_ace_of_spades.py`：42 项，覆盖配置、开局、牌型伤害表、额外伤害、顺子边界、小丑牌、恶徒免疫与禁用、一次性与永久奖励、首领条件、单人与合作流程、弃牌堆可见性、预览不修改状态、序列化。
- 前端合约：`tests.test_frontend_style_assets`、`tests.test_help_contract`、`tests.test_frontend_script_names`、`tests.test_game_dev_order`、`tests.test_ai_metadata`。
- `tests/ace_of_spades.browser.cjs`：用真实公开视图夹具在本地静态服务器上跑浏览器验收（320 / 390 / 1024 / 1440 四种宽度 × 8 个视图，折叠日志展开与收起各查一次，并检查选牌、确认条、奖励、弹窗、Help、Explain、Esc、提示自动消失）。
- `tests/ace_of_spades.e2e.cjs`：对运行中的服务器做端到端冒烟（建房、开局、`game:preview`、打出一手牌）。
- 浏览器验收结论见最终回复中的 UI 验收记录。

## 未实现

- 扩展《僵尸的召唤》（Call of the Zombie）。
- 成就系统。
- BGG 权重：直接抓取 BGG 返回 403，`static/room.js` 的 `GAME_WEIGHT.ace_of_spades` 暂用二手站点公布的 2.2，URL 已加入 `scripts/bgg_weight_scrape.py` 便于以后刷新。
