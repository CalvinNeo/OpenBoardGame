# task254 · 尖塔奇兵（Slay the Spire: The Board Game）

## 目标与范围

新增合作牌组构筑游戏「尖塔奇兵」（game_id = `spire`），1–4 人合作攀登尖塔。

- 桌游原版**行规则**：每人一行怪物；怪物只打同排玩家；玩家可以打任意敌人；任一人倒下全队失败；共享骰子决定敌人行动。
- 角色只做**铁甲战士**（Ironclad）与**静默猎手**（Silent），允许重复选同一角色（记录在案的取舍）。
- 流程：选角色 → 涅奥祝福三选一 → 地图选路 → 战斗 / 奖励 / 商人 / 篝火 / 事件 / 宝藏 → 幕间 → 下一幕 → 终局结算。三幕（完整）或一幕（快速局）。
- 开局配置只有两项：`ascension`（0–2）与 `acts`（1 或 3），放在 Room Control 配置卡 `spireConfigBox`，开局后隐藏。
- 未实现（范围外）：换行、无色牌、金色票、13 级进阶、单人 Loaded Die 遗物。

## 规则实现

### 核心数值（桌游小数值尺度）

| 项 | 值 |
| --- | --- |
| 每回合能量 / 抽牌 | 3 / 5（能量上限 6） |
| 玩家生命 | 铁甲战士 14、静默猎手 12 |
| 格挡 / 力量上限 | 20 / 8 |
| 虚弱 / 易伤上限 | 3 |
| 中毒合计上限 | 30 |
| 小刀上限 | 5 |
| 药水槽 | 3（进阶 2 为 2） |
| 篝火回复 | 3（进阶 2 为 2） |
| 地图 | 起始遭遇战 + 6 层 × 3 路 + 首领 |

### 战斗

- 共享出牌阶段：所有玩家同时出牌，全部 `end_turn` 后进入敌人回合。
- 敌人回合结束后进入 `round_end` 阶段，写入 `round_summary`（本回合骰子、每位玩家的出牌 / 生命变化 / 伤害、敌人行动列表），**全员 `ack_round` 后才开下一轮**（DEV_GUIDE「按轮次的游戏」）。
- 命中结算：力量先加、虚弱 −1、易伤 ×2；虚弱攻击者打易伤目标时两者都不生效。
- 格挡只在玩家回合内有效（路障保留）；敌人格挡在敌人行动前清除。
- 中毒在回合结束扣血、无视格挡、合计上限 30。
- 消耗 / 虚无 / 保留 / 力量 / 小刀 / X 费牌按桌游规则实现。
- 目标：单体牌可打任意敌人；整排牌只打同一排；首领视作在所有排，最后行动；首领非全体行动的目标取当前生命最高的玩家（平手取座位靠前者）——规则书未明确时的记录在案解释。
- 任意玩家生命归零（且没有 Fairy in a Bottle 之类的免死）→ 全队失败，进入终局。

### 地图、奖励、商人、篝火、事件

- 地图是有向无环图；每层 3 个房间，类型按层加权随机，并保证整张图至少有一个商人、精英、事件。
- 选路为**全队投票**，多数裁决；平票取座位最靠前者。
- 战斗 / 精英 / 首领 / 宝藏进入奖励阶段：金币、卡牌三选一、药水、遗物、首领遗物（每人限一件）。
- 商人：遗物、药水、卡牌各有 3 个摊位，另可付费移除一张牌（每次光顾限一次）。
- 篝火：休息回血或锻造升级一张牌。
- 事件：8 个，每个 2–3 个选项，部分需要金币。
- 幕间：全队投票「继续下一幕」（全员回满生命）或「到此结束」（按胜利结算）。

### 进阶（Ascension）

- 1：精英生命 ×1.25。
- 2：在 1 的基础上，玩家最大生命 −2、药水槽 2、篝火回复 2、移除卡牌涨价。

## 数据文件（`game/assets/spire/`）

- `cards.json`：51 张（两个角色的初始 / 普通 / 罕见 / 稀有牌 + 状态 / 诅咒牌），含升级版数值与中英文案。
- `enemies.json`：28 个敌人 + 三幕遭遇表。
- `items.json`：22 个遗物 + 9 个药水。
- `events.json`：8 个事件。
- `config.json`：角色、价格、房间类型、8 个涅奥祝福。

## 后端（`game/spire.py`）

- 阶段：`setup` → `blessing` → `combat` / `round_end` / `reward` / `merchant` / `campfire` / `event` / `map` → `act_transition` → `final` → `game_over`。
- 动作：`choose_character`、`choose_blessing`、`play_card`、`use_shiv`、`use_potion`、`end_turn`、`ack_round`、`claim_reward`、`skip_reward`、`buy_item`、`leave_room`、`campfire`、`event_choice`、`move`、`next_act`、`end_run`、`confirm_end`、`play_again`。全部服务端校验（JSON Schema + `get_legal_actions`）。
- 公开视图：隐藏其他玩家手牌；带 `legal_actions`、`round_summary`、`round_ack`、`stats`、`catalog`（静态目录，避免每次广播全量数据）。
- 战绩统计：每人的伤害 / 击杀 / 出牌数 / 承伤 / 回复 / 药水使用，全队的战斗数 / 击杀 / 层数 / 精英 / 首领，供终局面板使用。
- `SERVER_HOOKS`：`hide_config_seed`、`bot_action_visibility="type"`、`active_game_guard="unfinished"`、`blocks_save_download`、`blocks_room_load`、`restore_for_reconnect`、`requires_confirmed_end_to_reopen`、`notify_confirmed_end`、`bot_delay_ms=350`。`app.py` 不按 game_id 分支。
- 注册：`game/definitions.py`、`game/__init__.py`、`game/tags.py`（ameritrash + cooperative）、`game/ai_metadata.py`（加入 `STRATEGIC_AI_GAME_IDS`）、`game/dev_order.json`、`static/room.js` 的 `GAME_WEIGHT`（2.91）。

### 机器人（AI）

启发式策略，标记为 strategic AI：

- 战斗：先看本回合会打到自己的伤害，优先把格挡堆到刚好挡住，再按「伤害 / 中毒 / 力量成长 − 费用」给出牌打分；首领与精英战第 3 轮后会用火焰药水；能量不足时用能量 / 迅捷药水。
- 非战斗：按生命比例决定篝火休息或锻造；商人优先遗物，其次卡牌、药水，牌组超过 12 张才移除初始牌；地图按房间类型与当前血量打分；事件按预设收益并避开会致命的选项。

### 数值调平记录

机器人对局胜率（每档 20 局，1 幕）：进阶 0 单人 16、双人 19、四人 18；进阶 2 单人 13。三幕（每档 10 局）：单人 5、双人 5、四人 4。

## 前端（`static/games/spire.*`）

- `spire.html`：配置卡、头部动作（💡 Hint / Help / Explain）、面板骨架（大厅、状态栏、主体、弹窗、浮动提示）。
- `spire.css`：移动优先深色主题；所有容器 `min-width: 0`；900px 以上战斗区两列（队伍 | 敌人），手牌 / 回顾横跨两列；面板按视口高度撑满。
- `spire.js`：各阶段渲染、目标选择、X 费选能量、原地蒙版确认、地图 SVG 连线、牌组 / 锻造 / 移除 / 地图 / 日志弹窗、浮动提示、中英文案。
- `spire_hints.js`：按阶段与局势给出提示（做什么、优先级、理由）。

交互约定：

- **原地确认**：选角色、祝福、地图投票、奖励、购买、移除、篝火、事件、幕间、药水都在原位加蒙版（确认 / 取消）。
- **目标选择**：点牌 → 点敌人；点空白处或按 Esc 取消，不设「清除选择」按钮（目标条只显示取消方式的文字提示）。
- 不需要目标的卡牌点一下直接打出（不做蒙版确认，见「已知取舍」）。
- 非交互图标：电脑端悬停、手机端点击显示说明，3 秒后自动消失。
- 所有弹窗支持 Esc（已用真实按键事件验证）。
- 头部标题单行显示：先缩小字号，放不下再省略号截断，不换行。

## 测试与验收记录

- `python3 -m unittest tests.test_spire` → 35 项全部通过（规则、隐私视图、回合回顾暂停、地图投票、奖励 / 商人 / 篝火 / 事件、机器人整局、战绩统计）。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_hint_contract` → 21 项通过（9 项跳过属于其他游戏）。
- `node --check static/games/spire.js`、`node --check static/games/spire_hints.js`、`node scripts/smoke_load.cjs spire` → 通过。
- 无头 Chrome（CDP 直连）验收：真实流程 24 步（建房 → 选角色蒙版 → 祝福 → 战斗 → 目标选择 / Esc / 点空白取消 → 出牌 → 浮动提示 3 秒消失 → 结束回合 → 回合回顾 → 下一回合 → Help / Hint / Explain → 地图 / 牌组 / 日志弹窗），以及 11 个阶段视图 × 320 / 390 / 1024 / 1440 四档宽度共 44 份布局审计，**0 个问题**（无页面横向滚动、无越界、无文字裁切、无兄弟节点重叠、标题不换行）。

## 已知取舍与例外

1. 不需要目标的卡牌点一下直接打出，没有做原地蒙版确认。原因是战斗中出牌频繁，且目标选择本身已是两步操作；其余「选择 / 确认」类操作一律有蒙版。
2. 只实现两个角色，且允许重复选同一角色。
3. 首领非全体行动的目标取当前生命最高的玩家（平手取座位靠前者），是规则书未明确处的解释。
4. 单人：首领战不带随从、起始金币 10；未实现 Loaded Die 遗物。
5. 环境没有 Playwright，`tests/game_assets.browser.cjs` 未运行；浏览器验收改用 CDP 直连系统 Chrome 的独立脚本完成。
6. 地图使用 SVG 连线，未做缩放 / 拖动（整张图可一屏显示）。
