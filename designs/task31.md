# Just One（独家暗语）规则与实现设计

> 本文件原为《秒懂心领神会》(Just One) 的实现计划，现按仓库中的实际实现重写。
> 游戏 id：`just_one`。实现入口：`game/just_one.py`、`static/games/just_one.{html,css,js}`。

## 1. 游戏身份

- 实体桌游：**Just One**（2018，设计师 Ludovic Roudy / Bruno Sautter），3–7 人合作猜词。
- 中文正式译名：《独家暗语》（旧文档里的「秒懂心领神会」不是官方译名）。
- BGG：https://boardgamegeek.com/boardgame/254640/just-one ，重度 1.03（写入 `static/room.js` 的 `GAME_WEIGHT`）。
- 规则参考：https://186996.com/Rule/JustOne.html 。
- 人数 3–7 人，全员一队。一局 13 张词卡（短局 7 张），每张卡 5 个词。

## 2. 规则摘要

### 回合流程

1. 猜词者抽牌（自己看不到卡面），报一个 1–5 的数字。只要还没有人写下线索，猜词者可以改数字。
2. 其他玩家各写一个词。3–4 人时每人写两个不同的词，5–7 人时每人写一个。
3. 线索同时亮给写线索的人看。完全相同的词、违规线索自动作废；其余由写线索的人投票，严格过半数同意才作废。
4. 留下的线索给猜词者看。猜词者猜一次，或放弃。
5. 全员确认结果后进入下一回合，猜词者按座位轮换。

### 线索规则

- 一条线索只能是一个词：不允许空格，最长 12 个字符，必须含汉字、字母或数字。
- 不能写目标词本身、目标词的同音词，也不能写包含目标词或被目标词包含的词。
- 系统自动作废标准化后完全相同的线索。其余情况（同词族、单复数、明显错拼、翻译、自造词）由写线索的人判断并投票。
- 猜词者在比较线索时看不到任何线索内容，也看不到被作废线索的文字。

### 计分

| 结果 | 卡牌变化 |
| --- | --- |
| 猜对 | 保留当前卡，得 1 分 |
| 猜错 | 作废当前卡，并再作废牌堆顶一张；牌堆为空时退回一张已得卡 |
| 放弃 | 只作废当前卡 |
| 线索全部作废 | 只作废当前卡，不猜词 |

等级（13 张卡）：13 满分、11–12 优秀、9–10 良好、7–8 平均、4–6 有进步、0–3 再挑战一次。短局按同一比例换算，阈值写在 `game/just_one.py` 的 `_RATING_LEVELS`。

### 答案判定

与目标词完全相同，或无声调拼音一致（`pypinyin`），直接判对。其余答案进入写线索者投票，严格过半数同意才算对。

## 3. 后端设计（`game/just_one.py`）

状态是纯嵌套 dict，`serialize` / `deserialize` 为深拷贝。

- 阶段：`pick → clues → compare → guess → judge → round_end → final_review → game_over`
- 动作（`ACTION_SCHEMA`）：`pick(number)`、`clue(clue)`、`vote(cancels)`、`guess(text)`、`pass`、`judge(accept)`、`next_round`、`confirm_end`。每个动作带 `step`，与服务端不一致时拒绝。
- 配置（`CONFIG_SCHEMA`）：`seed`（整数，隐藏）、`short_game`（布尔，7 张卡）、`judge_mode`（`vote` 或 `agent`，见第 10 节）。

### 隐藏信息

全部在 `get_public_view` 强制执行，并有单元测试覆盖：

- 猜词者在回合结束前拿不到词卡和线索；
- 写线索的人在亮牌前互相看不到线索内容；
- 猜词者看不到作废线索的文字，只能看到该线索架被作废；
- 观战者看不到任何隐藏信息；
- 线索架视图带 `cancelled` 布尔值，前端据此禁止对已自动作废的线索再投票。

### 服务端钩子

`SERVER_HOOKS = GameServerHooks(hide_config_seed=True, bot_action_visibility="type", requires_confirmed_end_to_reopen=True, notify_confirmed_end=True, sync_room_config_after_start=_sync_room_config, start_guard=_start_guard, agent_roles=(CLUE_JUDGE_ROLE, ANSWER_JUDGE_ROLE), agent_rules=JUDGE_RULES, agent_request=_agent_request, agent_apply=_agent_apply)`

终局需要全员 `confirm_end` 后才进入 `game_over`。`app.py` 没有按游戏 id 分支的改动。

## 4. 机器人策略

机器人只读公开线索和历史记录，不使用任何隐藏信息。

- **写线索**：从目标词的关联表取词，按写线索者的座位错开取词位置以减少撞车，优先使用人工核对过的常用线索词。
- **投票作废**：标记与目标词违规的线索，以及与其他线索同词族的线索。
- **猜词**：用反向关联索引（线索词 → 候选目标词）累加得分，并给与线索共享汉字的候选加分。要求至少 2 条存活线索、且最佳候选被至少 2 条线索支持，否则放弃。最佳与次佳接近时，有小概率改猜次佳。
- **判定**：只接受目标词本身或同音词。这类答案已被系统自动判对，所以进入投票阶段的答案机器人一律判错。
- 机器人在 `clues` 阶段不会改选数字，改选只留给真人。

## 5. 数据与生成脚本

- `game/assets/just_one/cards.json`：110 张卡 × 5 个词 = 550 个不重复词。词来自仓库自有词包 `game/assets/ext2words.json`，并补了 55 个从 `basicwords.json` / `ext1words.json` 手工核对的词。不是实体版词卡的原文，也没有占位词。
- `game/assets/just_one/associations.json`：每个目标词 20 条关联词（约 211 KB），由本地词向量离线计算，运行时不依赖词向量文件。过滤条件：仅简体、不与目标词共享汉字、非目标词同音、相似度 ≥ 0.30。另附 1096 个已核对的常用线索词。
- 重新生成：`python3 scripts/gen_just_one_assets.py`（需要 `.decrypto/decrypto_vectors.vec`、numpy、opencc、pypinyin）。只改词卡可加 `--cards-only`。

## 6. 前端（`static/games/just_one.*`）

- 面板结构：状态栏、卡牌进度条、词卡区、线索架、操作区、结算或终局面板、回合记录。视口 ≥ 860px 时词卡与线索架并排，手机端纵向堆叠。
- 开局配置只出现在 Room Control 的配置卡（`justOneConfigBox`），开局后隐藏。
- **Explain**：属性 `data-jo-explain`，键为 `hint / status / track / card / pick / easels / easel / action / result / final`，文案随阶段和身份动态更新。
- **Hint**：使用共享 `obgCreateHint`，按当前阶段、身份和局势给出「现在能做什么 / 当前局势 / 优先级和理由」。
- **Help**：双语，含带编号的桌面端与手机端界面图（`static/assets/just_one/help_desktop.png`、`help_mobile.png`），图上编号与图例一一对应。界面图由真实页面截图后标注生成，布局改动后需要重新生成。
- 轮到我方行动时，收起态 Room Control 显示红框提醒（`body.just-one-needs-action`）。
- 进度条与结算面板的提示气泡 3 秒后自动消失。拖动或滚动不会误触按钮。

## 7. 接线清单

| 位置 | 改动 |
| --- | --- |
| `game/definitions.py` | 注册 `GameDefinition(game_id="just_one", name="Just One", name_zh="独家暗语", min_players=3, max_players=7, turn_mode="simultaneous")` |
| `game/__init__.py` | 导出 `JustOneGame` |
| `game/tags.py` | `just_one` 标签：filler / cooperative / creative / language |
| `game/ai_metadata.py` | `STRATEGIC_AI_GAME_IDS` 加入 `just_one` |
| `game/dev_order.json` | 运行 `python3 scripts/gen_dev_order.py` 重新生成 |
| `scripts/bgg_weight_scrape.py`、`static/room.js` | BGG 链接与重度 1.03 |
| `static/game_assets.js` | 注册 scripts / styles / markup / panel / panelTitle / header |
| `static/index.html` | `justOneConfigBox`、`justOneHeaderActions`、`justOnePanel` 三处挂载点 |
| `static/app.js` | `renderGameState` 分发到 `renderJustOneGameState` |
| `static/games/shared.js` | `emitRoomStart` 读取 `getJustOneConfig()`；`renderRoomState` 调用 `updateJustOneConfigUI()` |

## 8. 测试与验收

- `tests/test_just_one.py`：32 个单元测试，覆盖规则、计分、投票、隐藏信息、机器人、数据完整性和整局模拟。
- 前端契约：`tests.test_frontend_style_assets`、`tests.test_help_contract`、`tests.test_hint_contract`。
- 注册相关：`tests.test_ai_metadata`、`tests.test_game_dev_order`、`tests.test_game_updated_at`、`tests.test_server_hooks`、`tests.test_game_catalog`。
- 浏览器验收：用无头 Chrome + CDP 跑真实流程（建房、加机器人、开局、写线索、比较、猜词、判定、确认下一回合），并在 320 / 390 / 1024 / 1440 四个宽度下对每个阶段截图检查。结果：无横向滚动、无元素越出面板、无重叠，控制台无报错。

### 验收中发现并修复的问题

1. 线索架视图缺少 `cancelled` 字段，比较阶段里自动作废的重复线索仍可被点击投票。
2. 机器人判定方向写反，会把任意错误答案判成对，猜错不扣卡。
3. 猜词者看到作废线索架时，「✕ Cancelled」重复显示，占位文字还被划掉。
4. 终局阶段仍显示上一回合的词卡和线索架，现改为只显示终局面板。

## 9. 未做与已知限制

- 词卡不是实体版词卡原文，使用仓库自有词包。
- 没有写线索和猜词的倒计时。
- 没有自定义存读档逻辑，沿用默认深拷贝。
- 本机没有 Playwright，浏览器验收用 CDP 脚本完成。脚本放在 `tmp/`（已被 git 忽略），不在交付内。

## 10. Agent 判定（2026-12-21）

房间可以在 Room Control 的配置卡里选择判定方式（`judge_mode`）：

- `vote`（默认）：保持原有流程，写线索的人在 `compare` 阶段投票作废线索，在 `judge` 阶段投票决定答案算不算对。
- `agent`：这两个裁决点交给房间的 Agent，配置卡的下拉框同时驱动房间的 Agent 开关（`agent:enable`）。

### 角色与触发

| 角色 | 触发阶段 | 输出 | 作用 |
| --- | --- | --- | --- |
| `clue_judge` | `compare`（所有线索写出后） | `{cancel: [clue_id...], reason}` | 找出意思相同、应互相作废的线索 |
| `answer_judge` | `judge`（答案与目标词不完全一致时） | `{accept: bool, reason}` | 判断答案算不算对 |

- 两个角色都是必需角色，没有 fallback：选择 Agent 判定后不会退回玩家投票。调用失败时房间阻塞，游戏面板显示蒙版，只提供 Retry。
- `start_guard` 在选择 Agent 判定但房间尚未开启或配置 Agent 时拒绝开局。
- Agent 判定模式下，`compare` 与 `judge` 阶段对所有玩家和 bot 都不再提供 `vote` / `judge` 动作；若所有线索在亮牌时已被自动作废，则直接结算为「线索全部作废」，不调用 Agent。
- 服务器继续负责确定性部分：完全相同的线索、目标词本身、同音词、包含目标词的线索仍由服务端自动作废；答案与目标词完全相同或同音时仍直接判对。Agent 只裁决语义部分。

### 视角与隐私

- 裁判看到的是写线索者的视角：目标词、全部线索文本、哪些线索已被自动作废，不包含写线索者看不到的信息。
- Agent 给出的理由可能引用被作废的线索或目标词，所以 `agent_compare` / `agent_judge` 只对写线索的玩家显示，猜词者要到回合结束（`round_end` 及之后）才能看到。线索架上 `reason="agent"` 的线索对猜词者仍然只显示「已作废」，不显示文字。

### 决策键与存读档

- 决策键为 `just_one:<kind>:<game_token>:<round>`。`game_token` 在 `init_game` 里每局随机生成，保证同一房间重开一局不会回放上一局的裁决；同一局的同一裁决在重试和读档时直接回放已记录的决策。
- `sync_room_config_after_start` 把开局后的 `room.game_config` 同步为状态里的配置（含 `judge_mode`）。

### 前端

- 配置卡（`justOneConfigBox`）新增 `Judge` 下拉框、就绪提示和 `Agent settings` 按钮。下拉框变化时调用 `window.obgRoomAgent.setEnabled()`，本机 Agent 设置变化时通过 `window.obgOnAgentSettingsChanged` 重新同步。
- Agent 判定时，`compare` / `judge` 阶段不显示投票和 Accept/Reject 按钮，操作区显示「🤖 …」等待提示；线索架底部不显示票数，未被自动作废的线索显示 `Checking…`。
- 结算面板与回合记录显示 Agent 的理由（🤖），线索架的作废原因新增 `Cancelled by the Agent`。
- Help / Explain / Hint 文案补充了 Agent 判定分支。
- 资源版本：`just_one.js?v=3`、`just_one.css?v=4`、`just_one.html?v=2`。首页加载器 `static/index.html` 里的 `game_assets.js?v=` 与仓库其他改动共用，每次改资源时同步递增，以该文件里的值为准。

### 测试

- `tests/test_just_one.py`：新增 `JustOneAgentTests`，覆盖配置与钩子声明、Agent 模式下无投票动作、比较裁决、全部作废、答案裁决、理由对猜词者隐藏、过期输出忽略、决策键唯一、开局守卫。
- `tests/test_just_one_agent_room.py`：房间级流程，覆盖目录 `supports_agent`、开局守卫、两个角色的完整流程、失败阻塞与 Retry、凭据不外泄。
- `tests/just_one_agent.browser.cjs`：浏览器验收。用 CDP 驱动 3 个无头 Chrome 玩家和本地假 Agent 接口，在 320 / 390 / 1024 / 1440 四个宽度检查大厅配置、两个裁决点的等待提示与无投票控件、作废标记、猜词者看不到作废线索与理由、结算理由、无横向溢出、Help 双语文案、Escape 关闭，以及失败蒙版 + Retry 恢复。需要先起服务：`ROOM_TEST_URL=http://127.0.0.1:8766 node tests/just_one_agent.browser.cjs`，截图输出到 `tmp/just_one_agent/shots`；`JO_AGENT_ONLY=viewport|failure|unconfigured` 可以只跑其中一条流程。

### 已知限制

- 没有 fallback：读档房间若没有人提供 Agent 凭据，只能由读档者重新配置后 Retry，不能移除 Agent 降级为投票。
- Agent 的判断是语义判断，个别边界（同词族、错别字）可能和玩家的判断不一致。
- Help 里的界面编号图（`help_desktop.png` / `help_mobile.png`）没有重拍。Agent 等待提示是操作区里新增的一行文字，不影响原有编号位置。
