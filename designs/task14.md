# 《AI 画物语》(AiDixit) 说明书

## 1. 游戏概述
**核心体验**：在“太过直白”和“太过晦涩”之间寻找微妙的平衡。

---

## 2. 游戏流程逻辑 (Game Loop)

应遵循以下状态机（State Machine）：

### 2.1 初始化 (Setup)
* **玩家人数**：3-8人。
* **卡组**：牌库的地址可以配置，默认是 .aidixit。你需要 list 出这个目录下的所有文件夹，每个文件夹就是一个牌库。每局游戏玩家可以通过勾选的方式，选择使用哪些牌库组成卡组。
* **手牌**：每位玩家开局发 6 张牌。
* **计分板**：所有玩家初始分为 0。
* **标记**：当前回合的“讲述者”（Storyteller）标记。

### 2.2 回合流程 (Turn Phases)

#### 阶段 A：讲述 (Storytelling)
1.  **讲述者行动**：当前回合的讲述者从手牌中选出一张牌（**不公开**）。
2.  **给出线索**：讲述者输入一个线索（可以是句子、单词、拟声词，甚至是一段只有部分人懂的梗）。
    * *程序逻辑*：`Set hidden_target_card = selection`

#### 阶段 B：出牌 (Submission)
1.  **其他玩家行动**：除了讲述者以外的每一位玩家，根据线索，从自己的 6 张手牌中选出一张最符合该意境的牌（**不公开**）。
2.  **混洗**：系统收集讲述者的牌和其他所有玩家提交的牌（共 N 张），进行随机打乱。
    * *程序逻辑*：`Pool = Shuffle([hidden_target_card] + [other_submissions])`

#### 阶段 C：投票 (Voting)
1.  **展示**：系统将混洗后的 N 张牌公开展示给所有玩家。
2.  **投票**：除了讲述者以外的玩家，必须投票猜测哪一张是讲述者的牌。
    * **限制**：玩家不能投给自己出的那张牌。
    * **讲述者不参与投票**。
3.  **保密**：投票过程中只显示已投票总数，不显示各牌票数或任何人的票向。全部玩家投完后才统一揭晓结果。

#### 阶段 D：计分与结算 (Scoring) - **核心算法**
这是开发中最复杂的逻辑判断部分。

**变量定义：**
* `ST` = 讲述者 (Storyteller)
* `Players` = 其他玩家
* `Correct_Votes` = 投给 ST 原卡的票数
* `Total_Guessers` = 其他玩家总数 (N-1)

**计分规则判定：**

1.  **情况一：所有人猜中 (Too Obvious)**
    * `if Correct_Votes == Total_Guessers`:
        * ST 得分：0
        * 所有 Players 得分：2
        * *逻辑*：线索太简单了，失败。

2.  **情况二：没人猜中 (Too Obscure)**
    * `if Correct_Votes == 0`:
        * ST 得分：0
        * 所有 Players 得分：2
        * **额外奖励**：如果 Players 的混淆牌获得了投票，每得一票加 1 分。
        * *逻辑*：线索太难了，失败。混淆别人的玩家有功。

3.  **情况三：部分人猜中 (Perfect Balance)**
    * `if 0 < Correct_Votes < Total_Guessers`:
        * ST 得分：3
        * 猜中的 Players 得分：3
        * **额外奖励**：如果 Players 的混淆牌获得了投票，每得一票加 1 分。
        * *逻辑*：这是最完美的状态，讲述者和知音都得分。

#### 阶段 E：清理 (Cleanup)
1.  弃掉本回合所有用过的牌。
2.  所有玩家从牌堆补 1 张牌（手牌维持 6 张）。
    * *例外*：如果牌堆耗尽，则不补牌或洗切弃牌堆。
3.  讲述者顺时针轮换。
4.  **胜利条件检测**：某玩家达到 30 分（或当牌堆耗尽时分最高者胜）。

## 3. 开发提示

- 每一个玩家可以对应一个颜色，应该有一个得分板，告诉每个玩家获得多少分。
- 投票过程展示所有候选牌与已投票总数，但各牌得票和投票者均保密，包括对讲述者和旁观者。除讲述者外，每个玩家点按钮投票，投完不能改票。全员投完后，结算面板才显示各牌票数和投票者姓名、颜色。

### 2026-12-06 投票保密修复

- 服务端公开视图的 `votes_by_card` 保持为空，新增 `votes_cast` 提供总进度；`vote_card_id` 仅返回查看者自己的票，完整票向只在结算后的 `last_result` 中公开。存档仍保留完整票向，重载后继续按查看者裁剪。
- 前端投票牌池不渲染票数或投票者，即使收到旧版的 `votes_by_card` 也忽略；上一轮结算继续显示完整结果。中英文 Help 与 Explain 同步说明秘密投票。
- 回归覆盖讲述者、已投玩家、未投玩家、旁观者、存档重载、普通轮末与终局揭晓，以及浏览器中的投票进度和结果显示。

### 2026-12-06 Last Round 出牌者

- 结算时将每张画的出牌者 ID 保存到 `last_result.card_owners`，在清空本轮出牌前生成独立映射，存档重载后仍可回看。该映射不公开当前轮次的出牌归属。
- Last Round 每张画左下角显示 `Played by 玩家名`，左侧使用该玩家的颜色标记，与画面下方的投票者姓名胶囊分开；零票的画同样显示出牌者，长名字最多两行，可悬停或触摸查看完整姓名和说明，触摸提示 3 秒消失。中英文 Help 与 Explain 同步说明。
- 旧存档的已结算记录没有保存出牌者时，只能确定讲述者的画，其余显示 `Played by Unknown`，不推测归属；后续结算正常记录。

### 本次验收记录

- 修改文件：`game/ai_dixit.py`、`static/games/aidixit.js`、`static/games/aidixit.css`、`static/games/aidixit.html`、`static/game_assets.js`、`static/index.html`、`tests/test_ai_dixit.py`、`tests/aidixit_ui.browser.cjs`、`designs/task14.md`、`designs/14.1.md`。保留其他本地改动，不修改共享样式或无关游戏。
- Chrome 检查 320、390、1024、1440px，覆盖五个阶段共 20 组布局；四档 Last Round 截图人工复核，出牌者标签与 Story、票数、Zoom 和投票者列表不重叠，无页面横向溢出。补充中英文长名字、零票画作、旧存档、投票期间身份与票向保密检查。
- 鼠标悬停与点击提示、390px 触摸提示、连续触摸替换内容、3 秒自动关闭、Explain 与 Escape、Help、原地确认及手牌折叠回归通过。截图与布局报告位于忽略目录 `tmp/aidixit-ui-qa/`。
- `python3 -m unittest tests.test_ai_dixit tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names` 运行 29 项检查通过，Help 合约包含 3 个其他游戏的既有子检查跳过；改动 JS 的 `node --check`、`tests/aidixit_ui.browser.cjs` 和 `git diff --check` 通过。
- 本次涉及的 DEV_GUIDE 布局与交互要求已验证；未实测实体 iOS、Android、Windows，也未运行全项目逻辑测试或部署。保留 `designs/14.1.md` 已记录的轮末自动进入下一轮而不等待全员确认的既有例外，不宣称 DEV_GUIDE 全项验收完成。

### 2026-12-21 接入 Agent（`designs/introduce_ai.md`）

**需求**：让机器人座位的出题、出牌、投票可以交给玩家配置的 Agent；真人座位不变。

**改动**

| 文件 | 改动 |
| --- | --- |
| `game/ai_dixit.py` | 新增 `storyteller` / `card_picker` / `voter` 三个可选角色、规则提示词、`agent_request` / `agent_apply` / fallback / `start_guard`；状态新增 `game_token`（每局唯一）与 `agent.done`；`SERVER_HOOKS` 增加 agent 钩子、`bot_action_visibility="type"`、`run_bots_on_reconnect=True` |
| `game/agent_runtime.py` | 请求支持可选图片输入（`AgentImage` / `AgentRequest.images`）；有图时 user 消息输出 OpenAI 视觉 content parts；新增 `encode_image_file()` |
| `game/assets/aidixit.json` | 新增 `agent_image_url_template`，默认指向已发布的牌库仓库 |
| `tests/test_agent_runtime.py` | 图片输入校验、content parts 顺序、本地缩图编码 |
| `tests/test_ai_dixit.py` | `AiDixitAgentTests`（角色声明、各阶段请求、隐藏信息、过期丢弃、兜底、图片来源、共享开关合约）与 `AiDixitAgentRoomTests`（本地假 OpenAI 端点跑通房间调度到写入出牌） |
| `designs/introduce_ai.md` | 记录第五个接入与 harness 图片输入 |

**决策**

- 出资人可见范围：不做出资人座位校验。机器人手牌图会随 prompt 发到出资人的模型端点，出资人理论上能看到机器人手牌（用户 2026-12-21 确认）。若按出资人可见信息限制，Agent 只能投票，无法替机器人出题。
- 图片来源：默认由服务端把本地牌图缩成 ≤512px 的 JPEG data URL 内联进请求（`agent_image_url_template` 为空）。填入公开地址模式（如 `https://raw.githubusercontent.com/CalvinNeo/aidixitgen/master/{deck}/{file}`）可让模型端点自己取图，但要求模型端点能访问该主机、且发布仓库与本地牌库逐张一致。

**提示词与校验**

- 静态规则说明回合流程、计分与三个角色的目标；每次请求给出当前座位的牌（带标签的图片）、线索、分数和目标分。
- 模型只回序号（`card`，从 1 开始；讲述者另回 `clue`）。服务端把序号映射成 `card_id` 并校验：越界、不是整数、空线索、拒答用语都改用内置 bot，并在 `state['agent']['done']` 记 `builtin`。
- 投票阶段候选牌已排除该座位自己出的牌；牌图一张都读不出来时，该座位交给内置 bot，不调用模型。

**检查**

- `python3 -m unittest tests.test_agent_runtime tests.test_ai_dixit`：60 项通过。
- `python3 -m unittest tests.test_server_hooks tests.test_agent_ui_contract tests.test_agent_room tests.test_nine_upper_game tests.test_decrypto_agent tests.test_deception_agent tests.test_just_one tests.test_dare_words`：233 项通过。
- 浏览器验收（headless Chrome + 本地服务 + 本地假 OpenAI 端点，1 名真人 + 2 个机器人）：大厅共享 Bot Agent 开关在 320 / 390 / 1024 / 1440 四档宽度正常显示、无横向溢出；开启后显示 "Agent ready"；两个完整回合里 Agent 以 storyteller / card_picker / voter 三种角色各完成决策，图片全部走 GitHub 地址；无 `agent:error`、无蒙版、无页面报错。截图与报告在忽略目录 `tmp/aidixit-agent-qa/`。
- `git diff --check`：通过。
- 未验证：真实视觉模型的出牌质量（只用了假端点）。

### 2026-12-22 牌图默认改为内联（模型端点连不上 GitHub raw）

**现象**：房间停在 Agent 行动上，报 `Model request failed (400): invalid param: fetch url failed: Get "https://raw.githubusercontent.com/CalvinNeo/aidixitgen/master/minimax/card_221.jpg": read tcp 10.75.3.177:51680->185.199.111.133:443: read: connection reset by peer (2013)`。

**定位**：
- `185.199.111.133` 反向解析为 `cdn-185-199-111-133.github.com`（GitHub raw CDN）；`10.75.3.177` 是私网地址，属于模型服务商自己的取图服务。
- 报错文本来自模型端点返回的 400 body；游戏服务器只是把 URL 交给模型，自己不取图。
- 游戏服务器本机访问同一张牌正常（HEAD 200，GET 439,596 字节 / 0.89s）。
- 结论：模型服务商的取图后端连不上 GitHub raw，与游戏服务器和浏览器无关。

**改动**：`game/ai_dixit.py` 的 `DEFAULT_CONFIG` 与 `game/assets/aidixit.json` 中 `agent_image_url_template` 默认改为空字符串（内联本地缩图）；测试改为断言默认内联 data URL、配置地址模式时才发 URL。URL 模式仍保留为可选配置。

**检查**（2026-12-22 重跑）：
- `python3 -m unittest tests.test_agent_runtime tests.test_ai_dixit`：60 项通过。
- agent 相关全套（`tests.test_server_hooks` … `tests.test_dare_words`）：238 项通过。
- 浏览器验收（headless Chrome + 本地假 OpenAI 端点，1 名真人 + 2 个机器人，320 / 390 / 1024 / 1440）：两回合 9 次 Agent 调用（storyteller / card_picker / voter 都有），请求体只含 `data:image/jpeg;base64,`、不含任何 `card_id` 文件名，单次请求最大约 349 KB；无 `agent:error`、无蒙版、无页面报错。
- 既有 `tests/aidixit_ui.browser.cjs`：20 组宽度/阶段通过。
- `git diff --check`：通过。
- 未验证：真实视觉模型对内联 base64 图片的接受度与出牌质量（没有可用凭据，只用本地假端点跑通链路）。
