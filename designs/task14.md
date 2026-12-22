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

- 静态规则说明回合流程、计分、三个角色的目标与线索写法；每次请求给出当前座位的牌（带标签的图片）、线索、分数、目标分、猜题人数，以及上一轮的公开结果（2026-12-22 起，见下节）。
- 模型只回序号（`card`，从 1 开始）和一句理由（`reason`），讲述者另回 `clue`。服务端把序号映射成 `card_id` 并校验：越界、不是整数、空线索、拒答用语都改用内置 bot，并在 `state['agent']['done']` 记 `builtin`。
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

### 2026-12-22 出题 prompt 调含糊 + 结算展示 Agent 投票理由

**需求**

- 用户反馈：Agent 出题太直白，老是 everyone guessed。
- 用户要求：展示环节简短显示 Agent bot 为什么选择这张图；随后更正为——要显示的是「机器人为什么 vote 这一张」，不是「为什么出这一张」。

**改动**

| 文件 | 改动 |
| --- | --- |
| `game/ai_dixit.py` | `AGENT_RULES` 增加「线索写法」（禁止说出画面里的东西、禁止概括画面、推荐情绪 / 隐喻切入、三档尺度示例）；讲述者 prompt 写明猜题人数、目标（大约一半人猜中）、自检要求，并附上一轮公开结果作反馈（全员猜中→更含蓄，无人猜中→更贴近画面，部分猜中→保持）；三个角色的 schema 都要求 `reason`，`clue` / `reason` 的 schema 长度放宽到服务端截断之上；Agent 的理由记入 `state['agent']['reasons']`，回合结算时按座位写入 `last_result.agent_reasons`（`card` / `vote`） |
| `static/games/aidixit.js` | Last Round 每张收到 Agent 机器人投票的画，在投票胶囊之后渲染 `🤖 名字: 理由`（投票理由；同一张画有多条时用 ` · ` 连接；文本节点插入，最多两行）；理由行悬停 / 点击弹出的提示框显示完整投票理由，owner 提示框恢复为只讲出牌者；出牌理由（`card`）保留在数据里但不在结算区显示；Explain 新增 `agent_reason`；Help「投票规则」补一句；手牌 / 牌池列数规划改为对未用完的高度打折（`AIDIXIT_FILL_TARGET`） |
| `static/games/aidixit.css` | 新增 `.aidixit-card-reason`，提示框改为 `white-space: pre-line` |
| `static/game_assets.js`、`static/index.html` | 资源版本：`aidixit.js?v=app_v4_h12`、`aidixit.css?v=11`，首页加载器 `game_assets.js?v=771` |
| `tests/test_ai_dixit.py` | 新增含糊 prompt、上轮回馈、schema 必填 `reason` 且容忍长文本、理由只在结算后公开、兜底不留理由、理由清洗，以及整轮房间级测试 |
| `tests/aidixit_ui.browser.cjs` | 结算夹具加入 `agent_reasons`（1 条出牌理由 + 2 条投票理由），断言每张画的可见理由等于该画投票者的 Agent 投票理由、出牌理由不出现、理由行不溢出、不压住投票胶囊、提示框含完整投票理由；旧结算数据不臆造理由行 |
| `designs/introduce_ai.md` | 更新 aidixt 段落 |

**说明**

- 上一轮反馈只含公开信息（上一轮线索、结算类型、猜中人数），不带 `card_id` 或玩家 id。
- 理由在回合进行中不公开，只随结算进入 `last_result`；模型文本一律当文本节点插入，不走 HTML。
- 结算区平时只显示投票理由（`vote`）；出牌理由（`card`）同样随结算下发，但当时不在界面上显示（2026-12-22 后续更正：agent bot 出题时的选图理由要显示，见文末新节）。
- 理由行让结算区变高约 25px，原来的列数规划会因此从 5 列两行翻成 6 列一行、棋盘底部空出一截（1440×950 下 rootBottom 从 926 掉到 788）。因此把规划改成对未用完的高度打折，同一组夹具下恢复为 925。

**检查**

- `python3 -m unittest tests.test_ai_dixit`：36 项通过。
- `python3 -m unittest tests.test_ai_dixit tests.test_agent_runtime`：68 项通过。
- `python3 -m unittest tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names`：17 项通过（10 项为其他游戏的既有跳过）。
- agent 相关全套（`tests.test_server_hooks` … `tests.test_dare_words`）：242 项通过。
- `node --check static/games/aidixit.js`、`node --check tests/aidixit_ui.browser.cjs`：通过。
- `tests/aidixit_ui.browser.cjs`（headless Chrome + 本地服务）：20 组宽度 / 阶段通过，含理由行文案、溢出、压盖与提示框断言；截图在 `tmp/aidixit-ui-qa/`。
- 端到端验收（`tmp/aidixit-agent-qa/check.cjs`，本地假 OpenAI 端点，1 名真人 + 2 个机器人）：两回合 9 次 Agent 调用，讲述者 prompt 含含糊要求与上轮回馈，Last Round 的理由行为 `🤖 名字: 理由` 形式的投票理由（如 `🤖 Bot 3: 线索和这张最贴近`），出牌理由不出现，四档宽度无溢出；无 `agent:error`、无页面报错。
- `git diff --check`：通过。
- 未验证：真实模型在新 prompt 下线索是否真的更含糊、猜中比例是否改善（没有可用凭据，只用本地假端点验证了 prompt 内容和数据链路）；实体手机未复看。

### 2026-12-22 讲述者逐张候选 + 选最有优势的牌出题

**需求**

- 用户反馈：线索还是太直白——画面是「一个女生背着一座房子」，Agent 写的是「走在路上才知道什么最重」；问题在于用了一个直接描述画面显著特征的形容词。
- 用户要求：优化 prompt，并让 bot 出题时选一张一般来说对自己优势最大的牌。

**改动**

| 文件 | 改动 |
| --- | --- |
| `game/ai_dixit.py` | 讲述者 schema 由 `{card, clue, reason}` 改为 `{cards: [{card, clue, ambiguity, reason}]}`——每张手牌各回一个候选线索和一个 0-10 的含糊度；`_agent_story_choice` 选最接近「一半人猜中」的候选（`abs(2*ambiguity-9)`，并列取更含蓄的，再按模型顺序），理由取被选中候选的 `reason`；新增 `_agent_choice` 把回复归一化后再交给 `_agent_action`；只回一张牌的旧格式仍然接受。`AGENT_RULES` 与讲述者 prompt 新增：禁止用形容词 / 动词直接点破画面最显眼的特征或寓意、绕弯写法、三条自检，以及用户举的反面例子；prompt 要求对全部手牌各写一个候选并按尺子打 `ambiguity` |
| `tests/test_ai_dixit.py` | 新增：选中离一半最近的候选、并列取更含蓄、跳过不可用候选、全部不可用时回退、旧格式仍可用、prompt 断言；房间级假回复改为新格式；schema 测试改为新格式并断言 `ambiguity` 必填 |
| `tmp/aidixit-agent-qa/check.cjs`（忽略目录） | 假端点与 prompt 断言同步 |

**说明**

- 「优势最大」的定义：讲述者只有在「一部分人猜中、不是全部」时才有分，所以优势 = 候选的含糊度离「一半人猜中」最近；并列时偏向更含蓄，因为实际观察到的主要失败是全员猜中。
- 含糊度尺子：0-1 没人猜得到；2-3 偏晦涩，只有很细心的人能对上；4-5 一部分人能对上（最理想）；6-7 偏直白；8-10 一眼看穿。
- 每次讲述者请求的回复变长（6 张手牌 ≈ 6 条线索 + 打分）。不可用的候选逐条跳过，不会因为个别候选格式不对就整体回退；全部不可用才回退内置 bot。

**检查**

- `python3 -m unittest tests.test_ai_dixit`：42 项通过（比上一节多 6 项）。
- `python3 -m unittest tests.test_ai_dixit tests.test_agent_runtime`：74 项通过。
- `python3 -m unittest tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names`：17 项通过（10 项为其他游戏的既有跳过）。
- agent 相关全套（`tests.test_server_hooks` … `tests.test_dare_words`）：242 项通过。
- 端到端验收（`tmp/aidixit-agent-qa/check.cjs`，本地假 OpenAI 端点，1 名真人 + 2 个机器人）：9 次 Agent 调用通过；system 规则含禁止直白形容词，讲述者 prompt 要求逐张候选与 `ambiguity`；无 `agent:error`。
- `git diff --check`：通过。
- 未验证：真实模型在新 prompt 下线索是否真的更含糊、`ambiguity` 自评是否准、猜中比例是否改善（没有可用凭据，只用本地假端点验证了 prompt 内容、schema 和选择逻辑）；实体手机未复看。前端本节未改动，上一节的 20 组浏览器回归结果仍然适用。

### 2026-12-22 结算展示 Agent 出题的选图理由

**需求**

- 用户要求：展示环节（Last Round）里，如果本轮是 agent bot 出题，简短显示它为什么选择这张图；投票理由的展示保持现状。

**改动**

| 文件 | 改动 |
| --- | --- |
| `static/games/aidixit.js` | `renderAidixitResult`：故事牌（`cardId === result.story_card`）且 `last_result.agent_reasons[storyteller_id].card` 存在时，把 `🤖 名字 (storyteller): 理由` 放在该牌理由行最前面，后面仍接该牌的 Agent 投票理由（` · ` 连接，同一行，最多两行，提示框显示完整内容）；非故事牌的 `card`（出牌者的出牌理由）仍不显示；Explain `agent_reason` 与 Help「投票规则」补一句 |
| `static/game_assets.js`、`static/index.html` | 资源版本：`aidixit.js?v=app_v4_h13`，首页加载器 `game_assets.js?v=772` |
| `tests/aidixit_ui.browser.cjs` | 结算夹具补一条出牌者的出牌理由；断言故事牌理由行以 `🤖 名字 (storyteller): …` 开头且后面跟投票理由、其他牌只有投票理由、任何牌都不出现出牌者的出牌理由、提示框含选图理由但不含出牌理由；新增「讲述者没有 Agent 选牌理由时不出现 (storyteller) 行」用例 |
| `tmp/aidixit-agent-qa/check.cjs`（忽略目录） | 端到端断言改为按 `last_result` 逐牌比对可见理由行；要求故事牌出现带 `(storyteller)` 的选图理由，出牌者的出牌理由仍不出现 |
| `designs/introduce_ai.md` | 更新 aidixt「结算展示」条目 |

**说明**

- 「本轮是不是 agent bot 出题」用 `agent_reasons[storyteller_id].card` 是否存在判断：该字段只对 Agent 决策写入，真人讲述者和内置 bot 都没有，所以不会给非 Agent 的讲述者臆造说明。
- 选图理由与投票理由合在同一行，不新增一行，结算区不再变高；完整内容仍在提示框里。
- 出牌者（card_picker）的出牌理由依旧不显示。

**检查**

- `tests/aidixit_ui.browser.cjs`（headless Chrome + 本地服务，320 / 390 / 1024 / 1440）：20 组宽度 / 阶段通过；截图在 `tmp/aidixit-ui-qa/`。
- 判别性检查：临时去掉选图理由后，同一测试在 320px 报 `wrong Agent vote reason on card 1`（实际只有投票理由，期望以 `🤖 Bot 3 (storyteller): …` 开头）；恢复后重跑通过。
- 端到端验收（`tmp/aidixit-agent-qa/check.cjs`，本地假 OpenAI 端点，1 名真人 + 2 个机器人）：9 次 Agent 调用通过；Last Round 理由行为 `🤖 Bot 3: 线索和这张最贴近`（投票理由）与 `🤖 Bot 2 (storyteller): 选了这张雾里透出一点光的画`（选图理由），出牌者的出牌理由不出现；无 `agent:error`。
- `python3 -m unittest tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_ai_dixit`：59 项通过（10 项为其他游戏的既有跳过）。
- `node --check static/games/aidixit.js`、`tests/aidixit_ui.browser.cjs`、`tmp/aidixit-agent-qa/check.cjs`：通过。
- 目视检查：`tmp/aidixit-agent-qa/reveal-1440px.png`、`tmp/aidixit-ui-qa/lastround-390px.png`，故事牌理由行显示正常、无溢出、无压盖。
- 未验证：实体手机未复看；真实模型写出的选图理由质量（假端点只验证数据链路与展示）。

### 2026-12-22 讲述者线索风格与切入角度多元化

**需求**

- 用户反馈：bot 出题每次都是一句「很诗意的句子」，而且总是从整张图的气氛出发。
- 用户要求：讲述风格和出牌策略都要更多元，例如可以抓图里一个有代表性的局部来出题（同样要隐晦），并参考 11ff8f 对局里真人的出题思路。

**对局里的真人写法（11ff8f，13 轮）**

- 真人线索大多是 1 个词或 1 个短语；bot 的两次出题都是完整的抒情句（「离开时，才知道什么最重」「连梦也有重量」）。
- 真人写法归类：一个词（情绪 / 季节 / 动词：「孤单」「痛苦」「冬天」「春天」「逃离」）；抽象概念词点出画面里"不对劲"的关系（「错位」）；符号或极短记号（「+1」）；文化指代，靠图里的某个局部对上（「周杰伦」靠蜗牛对上《蜗牛》、「特洛伊」靠机械巨兽、「巴黎圣母院」靠彩窗玻璃）；一个问题或半句俗话（「知道的多就会快乐吗」）。
- 切入角度既有整体气氛（「冬天」「春天」），也有局部物件或关系（蜗牛、漩涡上的小船、缝纫机针与骆驼、彩窗玻璃、旷野里的钢琴）。

**改动**

| 文件 | 改动 |
| --- | --- |
| `game/ai_dixit.py` | 新增 `AGENT_ANGLES`（whole / detail / before_after / contrast / culture / quantity）和 `AGENT_STYLES`（word / sign / name / question / line / phrase）；讲述者 schema 的每个候选增加必填的 `angle`、`style`；`AGENT_RULES` 新增「线索要多样（讲述者）」——六种角度、六种句式、11ff8f 对局里的真实写法示范、"多样不等于直白"；prompt 要求全部候选至少覆盖 3 种角度和 3 种句式，并每轮指定该座位最近没用过的组合；讲述者 context 新增 `story_rotation`、`recent_story_mix`、`recent_clues`；`_agent_story_choice` 改为两段——先取 ambiguity 落在 3-6 的可用候选，再在其中优先选最近没用过、且命中本轮指定的 angle / style（并列仍按离 4-5 的距离、更含蓄、模型顺序），一个可用候选都没有时才退回原来的纯 ambiguity 排序；新增 `state['agent']['story_log']`（按座位记录用过的 angle / style）和 `clue_log`（记录本局公开过的线索） |
| `tests/test_ai_dixit.py` | schema 与房间级假回复补 `angle` / `style`；新增 10 项：prompt 多样性要求、规则含六角度六句式与真实写法示范、标签归一化、可用区间内优先新角度新句式、区间外仍按 ambiguity 排序、接受中文标签、轮换取最近最少用、同一份回复在不同历史下选出不同候选、同一座位第二轮被推离上一轮组合、日志隐私与存档 |
| `tmp/aidixit-agent-qa/check.cjs`（忽略目录） | 假端点按讲述者调用次序轮换 `angle` / `style`；新增 system 规则与 prompt 的多样性断言 |

**说明**

- 「更多元」不等于「更直白」：所有写法仍受「线索写法」禁止项约束；用局部物件或文化联想切入时，线索不能说出那个物件本身或它最显眼的特征。
- 原来的禁令把「孤单」「害怕」整体列为禁词；现在改为「单独一个词不是问题，问题是这个词正好把画面说明白了」，否则"一个词"这种句式和禁令自相矛盾。
- `angle` / `style` 在 schema 里是自由字符串而不是 enum，服务端 `_agent_tag` 把中文标签也归一化成 id，认不出的当作未知——模型偶尔写成中文标签时不会整条回复被判 `invalid_output` 而回退内置 bot。
- 轮换按座位分别记录；`story_log` / `clue_log` 只存在 `state['agent']` 私有本里，不进公开视图，但随存档保留。
- `recent_clues` 只含公开线索，不含任何 `card_id` 或玩家 id。
- 可用区间是 `abs(2*ambiguity-9) <= 3`，即 ambiguity 3-6。区间内多样性优先于更接近 4-5；区间外保持原规则。

**检查**

- `python3 -m unittest tests.test_ai_dixit tests.test_agent_runtime`：84 项通过（`test_ai_dixit` 52 项，比上一节多 10 项）。
- Agent 相关全套 + 前端合约（`tests.test_server_hooks` … `tests.test_frontend_script_names`）：240 项通过（10 项为其他游戏的既有跳过）。
- 判别性检查：`test_storyteller_prefers_a_fresh_angle_and_style_inside_the_band` 断言同样两份候选里 ambiguity 4 的旧句式输给 ambiguity 6 的新组合；`test_history_rotates_the_pick_away_from_the_last_combo` 断言同一份回复在无历史时选 card 1、有历史时选 card 2——纯 ambiguity 排序下这两条都会失败。
- 端到端验收（`tmp/aidixit-agent-qa/check.cjs`，本地假 OpenAI 端点，1 名真人 + 2 个机器人）：9 次 Agent 调用通过；system 规则含「线索要多样」，讲述者 prompt 含多样性要求、本轮指定与 `story_rotation`；无 `agent:error`、无页面报错。
- `tests/aidixit_ui.browser.cjs`：20 组宽度 / 阶段通过（前端本节未改动）。
- `git diff --check`：通过。
- 未验证：真实模型在新 prompt 下是否真的写出更多样的线索（没有可用凭据，只验证了 prompt、schema、轮换和选择逻辑）；轮换在真实多人局里的长期效果与对局观感。
