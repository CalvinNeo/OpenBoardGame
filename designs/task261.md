# task261 · 血染钟楼：暗流涌动（Blood on the Clocktower: Trouble Brewing）

## 1. 游戏身份与平台登记

- 实体桌游：《血染钟楼》（Blood on the Clocktower），设计师 Steven Medway，发行 The Pandemonium Institute，2022 年。首个剧本《暗流涌动》（Trouble Brewing）。5–15 人，一局约 60–120 分钟，隐藏身份 + 推理 + 投票。
- 官方中文译名（本项目统一使用）：镇民 / 外来者 / 爪牙 / 恶魔；洗衣妇、图书管理员、调查员、厨师、共情者、占卜师、送葬者、僧侣、守鸦人、贞洁者、猎手、士兵、市长；酒鬼、陌客、圣徒、管家；投毒者、间谍、红唇女郎、男爵；小恶魔。
- BGG：`https://boardgamegeek.com/boardgame/240980/blood-on-the-clocktower`，averageweight **3.01**（407 人评分）。取值来自 `api.geekdo.com` dynamicinfo 的 avgweight 3.0098，由 `scripts/bgg_weight_scrape.py` 的 `_fetch_weight` 实读；URL 已登记到 `GAME_URLS`，数值写入 `static/room.js` 的 `GAME_WEIGHT.blood_clocktower`。
- 平台登记：`game_id = "blood_clocktower"`，name "Blood on the Clocktower"，name_zh "血染钟楼"，`min_players = 5`，`max_players = 15`，`turn_mode = "simultaneous"`，标签 `("bluffing", "puzzle")`（`game/tags.py`）。
- 战略 AI 标记：`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS` 已含本游戏，Select Game 名字后带 🤖。
- 配置项（`hide_config_seed=True`，seed 不回传浏览器）：`storyteller`（rules / agent，默认 rules）、`day_seconds`（480）、`night_seconds`（120）、`vote_seconds`（60）、`review_seconds`（180，0 表示等待全员确认）、`seed`。
- `SERVER_HOOKS`：`hide_config_seed`、`hide_bot_activity`、`bot_action_visibility=_bot_visibility`、`bot_delay_ms=500`、`active_game_guard="unfinished"`、`blocks_save_download`、`blocks_room_load`、`deserialize_on_load`、`restore_for_reconnect`、`run_bots_on_reconnect`、`start_guard=_start_guard`、`agent_roles=(STORYTELLER_ROLE,)`、`agent_rules=AGENT_RULES`、四个 `GameTimer`（night / vote / day / review）。`app.py` 中没有本游戏的分支。

## 2. 研究结论：能不能用 Agent 做说书人

### 2.1 结论

可以，但只能做"有界裁决者"，不能做"自由叙述者"。说书人的工作分两类：

1. 确定性规则：发牌数量、夜晚结算顺序、中毒/守护/死亡、提名与表决门槛、胜负条件。这些必须由规则引擎算，任何模型都不参与。
2. 需要判断的选择：开局配置（角色组合、酒鬼以为自己是谁、占卜师的红鲱鱼、恶魔伪装）、每夜给玩家的信息（给真话还是假话、指出哪两个人）、偶发裁决（市长是否由别人代死、小恶魔自刀后谁继任）。

Agent 适合做第 2 类，前提是引擎先把合法选项列好，每个选项都是一份可以直接下发的完整结果，Agent 只提交"每个裁决选哪个 option id"。引擎不让模型计算隐藏状态、不让模型编造角色或玩家，也不让模型输出规则之外的文本。

### 2.2 实现：说书人协议

- 引擎把每次说书人工作打包成一批"裁决"（decision），每项裁决带 `id`、`kind`、`player_id`、`healthy`（该玩家是否清醒且能力有效）和 `options`。`options` 里 `truthful=true` 的只能给健康玩家，`truthful=false` 的只对醉酒/中毒玩家开放（规则说书人 80% 选假信息）。
- 裁决种类与选项上限：
  - 开局：`composition`（≤8 套合法角色组合）、`drunk_role`（≤13 个不在场镇民）、`red_herring`（≤15 名善良玩家）、`bluffs`（≤6 组 3 个不在场善良角色，7 人及以上才有）。
  - 击杀：`mayor_redirect`（照常死亡或由任一存活玩家代死）、`starpass`（自刀后由哪名爪牙继任小恶魔）。
  - 情报：`washerwoman`、`librarian`、`investigator`、`chef`、`empath`、`fortune_teller`、`undertaker`、`ravenkeeper`、`spy`，以及首夜的 `minion_info` / `demon_info`（固定下发，不进裁决）。
- Agent 角色 `storyteller`：`output="structured"`，schema 为 `{"choices": {decision_id: option_id}, "note": string<=160}`，`max_retries=2`，`required=False`，`fallback=_storyteller_fallback`。
- 逐项回退：某个裁决的选项缺失或非法时，只对这一项改用规则说书人，其余裁决仍用 Agent 的选择。回退项记入 `storyteller_log` 的 `fallbacks`，终局面板公开整份裁决记录。
- 移除 Agent：对局中途移除 Agent 时，`_storyteller_fallback` 把 `storyteller_mode` 切回 rules 并用规则说书人完成当前裁决，对局不中断。
- 开局守卫 `_start_guard`：选了 Agent 说书人但房间没有开启/配置 Agent 时拒绝开局，并在房间界面给出提示。
- Agent 说书人裁决期间阶段为 `storyteller`，前端显示"说书人裁决中"。

### 2.3 Agent 能看到什么（隐私例外）

说书人需要完整魔典，这是唯一被允许看到全部隐藏信息的角色。Agent 的 context 包含：剧本 id、裁决种类、当前昼夜、存活人数、完整魔典、开局设置（酒鬼伪装、红鲱鱼、恶魔伪装）、最近 8 条公开记录，以及本批裁决的全部选项。出资配置房间 Agent 的玩家相当于这桌的说书人。

### 2.4 这个方案的边界

- 模型延迟会直接变成"说书人裁决中"的等待时间，所以只在需要判断的地方调用，一次请求处理一批裁决。
- 规则说书人始终可用：不配置 Agent 也能完整开局和打完。
- 本次验收没有用真实模型跑完整对局：集成测试用桩替换 `app.run_agent` 验证了"Agent 返回合法选择 → 正常推进"和"非法选择 → 逐项回退"；真实模型的判断质量、延迟和成本尚未实测（见第 8 节）。

## 3. 规则实现

### 3.1 人数配置（镇民 / 外来者 / 爪牙 / 恶魔）

| 人数 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 镇民 | 3 | 3 | 5 | 5 | 5 | 7 | 7 | 7 | 9 | 9 | 9 |
| 外来者 | 0 | 1 | 0 | 1 | 2 | 0 | 1 | 2 | 0 | 1 | 2 |
| 爪牙 | 1 | 1 | 1 | 1 | 1 | 2 | 2 | 2 | 3 | 3 | 3 |
| 恶魔 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |

男爵在场时外来者 +2（从镇民里扣）。首夜恶魔不击杀；7 人及以上邪恶阵营才互相得知身份（恶魔得知爪牙和 3 个不在场善良角色）。

### 3.2 角色（22 个，数据在 `game/assets/blood_clocktower/roles.json`）

- 镇民：洗衣妇、图书管理员、调查员、厨师、共情者、占卜师、送葬者、僧侣、守鸦人、贞洁者、猎手、士兵、市长。
- 外来者：酒鬼、陌客、圣徒、管家。
- 爪牙：投毒者、间谍、红唇女郎、男爵。
- 恶魔：小恶魔。

"每个夜晚*"按规则解释为"除首夜外"。

### 3.3 夜晚流程

1. 夜晚行动者同时提交：管家（每夜）、投毒者 / 僧侣 / 小恶魔 / 占卜师（第 2 夜起）。全部提交或夜晚计时结束后结算。
2. 结算顺序：投毒者 → 僧侣守护 → 小恶魔击杀（士兵免疫、僧侣守护）→ 可选的说书人击杀裁决（市长代死、自刀传位）。
3. 若当晚死者（按其自认角色）是守鸦人，进入 `night_rk` 让他选一名玩家。
4. 说书人下发情报，随后进入黎明复核（全员点 Next 或计时结束）。
5. 情报范围：间谍和共情者每夜；洗衣妇、图书管理员、调查员、厨师仅首夜；占卜师、送葬者第 2 夜起；守鸦人仅在夜晚死亡当晚。

### 3.4 白天、提名与表决

- 白天自由讨论。活着的玩家每人每天可以提名 1 次、被提名 1 次；死者不能提名。
- 每次提名进入表决，所有存活玩家和仍有幽灵票的死者可投。处决门槛 = 存活人数的一半向上取整；达到门槛且票数严格高于当前处决台时换人；平票清空处决台。
- 每天最多处决 1 人，在白天结束时执行。
- 幽灵票每名死者 1 张，只有计入的赞成票才消耗。
- 管家只有在主人投赞成票时才能投赞成票。
- 结束白天需要存活玩家过半数选择结束；白天计时结束后也会进入黄昏。
- 贞洁者第一次被提名时，若提名者是镇民且贞洁者清醒，提名者立即被处决。
- 猎手每局一次，白天公开选择一名玩家，若对方是恶魔则其死亡。
- 黄昏复核（全员点 Next 或计时结束）后进入下一夜。

### 3.5 胜负

按顺序判定（善良优先）：

1. 没有存活恶魔：若存在清醒且存活的红唇女郎、且死亡结算后存活人数 ≥ 5，她变成小恶魔，游戏继续；否则善良阵营获胜。
2. 存活玩家 ≤ 2：邪恶阵营获胜。
3. 圣徒被处决（且清醒）：邪恶阵营获胜。
4. 仅剩 3 人存活、当天没有处决、且市长清醒：善良阵营获胜。

## 4. 规则取舍（与实体规则不同或做了简化的地方）

- 酒鬼的伪装只在"他自认的角色"这一层生效，不会登记给其他角色能力。
- 间谍 / 陌客的登记只影响共情者、厨师、调查员、洗衣妇、图书管理员、占卜师、送葬者、守鸦人；不实现"死亡后仍登记"以外的其它变体。
- 共情者信息在当晚击杀结算之后计算（邻居取天亮时的存活玩家），与实体规则夜晚顺序一致。
- 红唇女郎接管按死亡结算后的存活人数 ≥ 5 判定。
- 贞洁者只在清醒时消耗首次提名。
- 管家只在主人投赞成票时计入赞成票（投反对票不消耗任何东西）。
- 结束白天采用"存活玩家过半数"而不是"全员同意"，避免一人挂机拖住整桌。
- 市长代死和小恶魔自刀传位都做成说书人裁决：规则说书人随机选，Agent 说书人从合法选项里挑。

## 5. Bot 设计

- 所有 Bot 只使用自己的公开视图（`_public_view`）加私有信息。唯一例外是邪恶 Bot 通过 `_bot_evil_team` 共享队友集合（不足 7 人时也共享），仅用于 Bot 协调，不出现在任何玩家视图里。
- 白天：按 `_bot_scores` 给每名玩家打"可疑度"（声称冲突、情报对不上、投票历史、首夜确认等），再随机化选提名目标；有意愿时提名，否则在无事可做时选择结束白天。
- 夜晚：小恶魔避开昨晚没有致死的目标，僧侣 / 管家 / 投毒者避开昨晚的目标。
- 守鸦人、猎手、声称角色都有各自策略；结束白天规则见 3.4。
- 批量模拟：5–15 人各 8 个种子共 88 局全部正常结束（无需白天超时介入），无卡局。纯 Bot 对局邪恶胜率偏高（88 局里 74 局邪恶胜），这是当前 Bot 强度的基线，不代表平衡性目标。

## 6. 隐私与信息边界

- 玩家视图只包含：自己的角色与情报、公开声称、存亡与幽灵票、表决记录、公开日志、倒计时。别人的真实角色在对局中一律为 `None`。
- 邪恶阵营在 7 人及以上才能看到队友；小恶魔额外看到 3 个不在场善良角色。
- 终局后公开完整魔典和说书人裁决记录。
- `room:state` 不含 `seed`；未结束的对局禁止存档导出和读档；Bot 活动用 `_bot_visibility` 隐藏。

## 7. 前端与交互

- 文件：`static/games/blood_clocktower.html`（头部动作、配置卡、面板三个模板片段）、`.css`、`.js`（单 IIFE，全局只暴露 `renderBloodClocktowerGameState`、`getBloodClocktowerConfig`、`showBloodClocktowerHeaderActions`、`obgOnAgentSettingsChanged`）。
- 面板分区：状态栏（阶段、天数/夜数、存活数、门槛、说书人模式）、角色卡（角色、阵营、能力、队友、公开声称行）、城镇席位（点选目标）、行动区（当前可做的操作 + 倒计时）、表决区、情报与公开记录两栏、终局魔典与说书人裁决记录。
- 共享控件：Hint（局势建议，按阶段给优先级和理由）、Help（中英双语规则）、Explain（22 个键，逐个解释面板元素），Explain 按钮由共享 Room Control 停靠为放大镜图标。
- 移动端（≤480px）头部保持"标题 + Reconnect + Hint + Help"一行，标题用省略号截断。
- 配置卡：说书人（规则 / Agent）、白天 / 夜晚 / 表决 / 复核秒数、Agent settings 按钮；选 Agent 但房间未配置时显示提示并在开局时被拒绝。

## 8. 测试与验收记录

### 8.1 自动化测试

- `tests/test_blood_clocktower.py`：36 个用例，覆盖人数配置、男爵、首夜无击杀、僧侣保护与中毒失效、士兵免疫、小恶魔传位、表决门槛 / 平票清空 / 高票替换、提名限制、幽灵票、管家、死者不能提名、贞洁者、猎手、开局守卫、恶魔死亡 / 两人存活 / 红唇女郎（≥5 接管、<5 不接管）/ 圣徒 / 市长、间谍与陌客登记、中毒假信息、视图隐私、Agent 说书人流程、非法选择逐项回退、移除 Agent 回退规则、全 Bot 局可结束、序列化往返、结束后无合法动作。
- `tests/test_blood_clocktower_integration.py`：5 个用例，覆盖房间开局配置与隐私、Agent 说书人未启用房间 Agent 时被拒、Agent 说书人驱动开局（桩替换 `app.run_agent`）、Bot 活动隐藏、未结束对局阻止存档导出与读档。
- 接线与前端契约：`tests.test_server_hooks`、`tests.test_agent_room`、`tests.test_agent_runtime`、`tests.test_game_dev_order`、`tests.test_ai_metadata`、`tests.test_game_tags`、`tests.test_game_catalog`、`tests.test_help_contract`、`tests.test_hint_contract`、`tests.test_frontend_style_assets`、`tests.test_frontend_script_names`、`tests.test_agent_ui_contract`。
- 脚本检查：`node --check static/games/blood_clocktower.js`、`node scripts/smoke_load.cjs blood_clocktower`、`python3 scripts/gen_dev_order.py`、`git diff --check`。

### 8.2 浏览器验收（真实 Chrome，headless，脚本 `tmp/boc_ui_check.cjs`）

- 宽度：320、390、1024、1440。每个宽度各建房间、加 6 个 Bot（7 人局）、打完一整局。
- 结果：四个宽度全部走到终局；页面横向溢出 0；各分区、席位、行动按钮无重叠；头部 Hint / Help / Reconnect 同行；Help / Hint 弹窗不溢出且 Escape 可关；Explain 弹窗能解释席位；选 Agent 说书人但未配置房间 Agent 时房间保持 lobby 并给出错误提示。
- 验收中发现并已修复的问题：
  1. 前端 `pending` 标志只在阶段变化时复位，白天连续操作后按钮会一直禁用 → 改为收到更新的 `revision` 即复位。
  2. 大厅阶段空的状态胶囊显示为小空框 → `.boc-pill:empty` 隐藏。
  3. 320 / 390 头部换行成三行 → 增加 ≤480px 的主题内头部规则，标题截断、按钮同行。
  4. 终局 Hint 文案引用了作用域外的 `t2` → 修正。
- 未验证项：真实模型的 Agent 说书人对局（无凭据，仅桩验证）；多真人联机的断线重连在本轮浏览器验收中未单独走查；纯 Bot 对局邪恶胜率偏高。

## 9. 本次变更文件

- 新增：`game/blood_clocktower.py`、`game/assets/blood_clocktower/roles.json`、`tests/test_blood_clocktower.py`、`tests/test_blood_clocktower_integration.py`、`static/games/blood_clocktower.html`、`static/games/blood_clocktower.css`、`static/games/blood_clocktower.js`、`designs/task261.md`。
- 修改（共享文件，均为必要接线）：`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`、`static/room.js`（`GAME_WEIGHT`）、`static/game_assets.js`（清单条目与资源版本）、`static/index.html`（三个挂载点与资源版本）、`static/app.js`（`renderGameState` 分支）、`static/games/shared.js`（`emitRoomStart` 分支）。

## 10. 后续可做

- 用真实模型跑一批 Agent 说书人对局，量化延迟、回退率和裁决质量。
- 给纯 Bot 对局补一个善良阵营的基线策略（目前邪恶胜率偏高）。
- 增加 `dawn_review` / `dusk_review` 之外的"说书人公告"展示位。
