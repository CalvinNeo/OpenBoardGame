# 桌游《问非所答》(Dumb Questions to Ask Your Friends) 电子版实现设计文档

你好！我已经学习了《问非所答》这款欢乐派对桌游的规则。这是一款通过“倒推问题”来考验朋友间默契与脑洞的游戏。为了方便你进行电子版（如网页端或微信小程序）的开发，我将规则拆解成了极其详细的系统逻辑和状态机。

## 1. 游戏核心设定
* **支持人数**：3 - 8 人（电子版可灵活支持至多人，但 4-8 人体验最佳）。
* **游戏类型**：社交推理、聚会、问答。
* **获胜条件**：游玩指定轮数（例如每人轮流当 1 次或 2 次“猜题者”），最终总分最高的玩家获胜。

## 2. 电子版数据模型 (Data Models)

### 2.1 玩家 (Player)
* `player_id`: 唯一标识
* `nickname`: 玩家昵称
* `role`: `GUESSER` (猜题者) 或 `ANSWERER` (答题者)
* `score`: 玩家当前总得分
* `current_answer`: 当前回合提交的答案（仅限答题者）

### 2.2 卡牌与题库 (Card & Category)
* **六大分类**：玩家 (Player)、数字 (Number)、生物 (Creature)、食物 (Food)、物品 (Item)、名人 (Celebrity)。
* `card_id`: 卡牌唯一标识
* `category`: 所属分类
* `question_text`: 问题文本（例如：“如果在场的人必须吃掉其中一个人，大家会先吃谁？”）

### 2.3 分数板 (Score Board)
* 长度为 5 的数组，索引对应分值 `0, 1, 2, 3, 4`。
* `0` 代表“最不可能是这道题”，`4` 代表“最可能是这道题”。
* 状态：每个槽位初始为空，被放入卡牌后即 **锁定(Locked)**。

---

## 3. 游戏阶段与玩法流程 (核心状态机)

电子版的游戏进程可严格按照以下状态机运转：

### State 1: 房间准备阶段 (Lobby)
* 房主创建房间，其他玩家加入。
* 人数满足条件后，房主点击“开始游戏”。
* 系统初始化玩家分数，决定本局的轮数，并随机选定第一回合的 `GUESSER`（猜题者）。

### State 2: 选题阶段 (Category Selection)
* **UI 展示**：只有 `GUESSER` 的界面可以操作，其他玩家显示“等待猜题者选择题目类型...”。
* `GUESSER` 从六大分类中选择 1 个分类。
* **系统后台**：从选定分类的题库中，随机抽取 **5张卡牌** 组成“本轮回合牌库 (Round Deck)”。系统将其中的 **第1张** 标记为“目标问题 (Target Question)”。

### State 3: 答题阶段 (Answering)
* **系统动作**：向所有 `ANSWERER` 展示“目标问题”。`GUESSER` 界面进入黑屏或遮挡状态（显示“大家正在作答，请闭上眼睛/耐心等待”）。
* **玩家动作**：所有 `ANSWERER` 必须诚实地根据自己的真实想法，在输入框中输入答案并提交。
* **注意**：游戏规则强调必须说出真实想法，用真实的奇葩逻辑去引导（或误导）猜题者。
* 当所有 `ANSWERER` 均提交答案后，系统自动进入下一阶段。

### State 4: 猜题与放置阶段 (Guessing & Ranking) - 核心机制！
* **系统动作**：
  1. 将“本轮回合牌库”的 5 张卡牌 **彻底打乱 (Shuffle)**。
  2. 在界面上方展示所有 `ANSWERER` 提交的答案。
  3. `GUESSER` 界面恢复可视。
* **玩家动作 (GUESSER)**：
  1. `GUESSER` 点击“翻开下一张牌”。系统从打乱的 5 张牌中展示 1 张。
  2. `GUESSER` 结合上方朋友们的答案，判断这张牌是“目标问题”的概率。
  3. `GUESSER` 必须将这张牌拖拽或分配到分数板 `0, 1, 2, 3, 4` 的一个**空槽位**中。
  4. **硬性规则**：一旦放置，**不可更改！**（这就构成了推断与风险评估的博弈，比如玩家觉得这张很像，放在了4，结果下一张翻出来更像，但4已经被占用了）。
  5. 重复上述步骤，直到 5 张牌被一一翻开并填满 5 个槽位。

### State 5: 结算阶段 (Scoring)
* **系统动作**：
  1. 揭晓真正的“目标问题”是哪一张卡牌。
  2. 检查“目标问题”被 `GUESSER` 放置在了哪个槽位。
  3. **计分**：`GUESSER` 获得该槽位对应的分数（0分、1分、2分、3分 或 4分）。（可选变体规则：如果放在了 4 分，答题者也能获得 1 分奖励以鼓励认真作答，但原版规则仅猜题者得分）。
* 结算页面展示几秒后，轮换下一位玩家成为 `GUESSER`，回到 State 2。
* 当所有人都当过指定次数的 `GUESSER` 后，游戏结束，展示最终排行榜。

---

## 4. 无法获取的游戏资源清单

作为 AI，我为你梳理了规则并设计了系统架构，但在你的实际开发中，你必须自行准备以下资源（我无法直接提供）：

1. **原版卡牌题库数据 (Question Text DB)**
   * 你需要自己撰写脑洞大开的问题（例如：“最不适合在葬礼上播放的歌曲是什么？”“如果世界上所有动物体型都一样大，哪种动物最可怕？”）。
2. **游戏美术与视觉素材 (Art Assets)**
   * 包含六大分类的图标（玩家、数字、生物、食物、物品、名人）、卡牌背面图案、0-4分的分数板 UI 设计、以及游戏内背景音效和动画特效。


## 2026-12-06 Help 布局统一

为原先未分 Tab 的 Help 增加双语三句基本规则，并按原有完整规则标题拆分章节；通过独立 `_help.js` 注册到共享 Help，保留原来的 Explain、tooltip 和按需加载依赖。

标题栏与章节栏固定，仅正文滚动；中／英／Close 单行紧凑排列。切换章节重置正文滚动，保留 Escape、关闭回焦与打开后返回基本规则，不修改游戏规则或服务端动作。

本游戏已纳入 Chrome 320、390、1024、1440px 的中英文、全部章节、滚动与关闭交互检查。完整修改文件、测试命令、结果及未测平台见 [共享验收记录](task185.md#2026-12-06-help-布局统一验收)；本记录不代表完整对局或全平台验收。

## 2026-12-20 UI 大改（按 DEV_GUIDE）

### 布局
- 去掉原来的多张信息卡、常驻状态卡和独立操作区，改为“一条状态条 + 按阶段切换的主舞台 + 底部玩家条”。五个舞台依次是选类别、答题、猜题放置、轮末结算、终局，同一时刻只显示一个。
- 状态条：`Round x/y`、本轮类别、猜测者（🎯 + 颜色形状标记 + 全名）、自己的身份、当前状态文案。
- 分数板改为 4→0 阶梯，4 表示最像秘密问题。选类别、放牌、结算都用原地确认蒙版（确认 / 取消），点空白处取消，避免误触。
- 已放好的牌用 ▲▼ 调序，▲ 移向更高分、▼ 移向更低分，结算前可任意调整。
- 玩家统一用颜色 + 形状标记 + 全名，不再出现 P1 / P2。
- 响应式断点 900 / 600 / 520 / 360px；手机端页头 💡 收成图标按钮，Help 与 Reconnect 保持同一行。

### 轮末与终局确认
- 轮末：任意玩家点 `Next Round`，全员确认后才进入下一轮（事件 `dumb_questions:round_ready` / `dumb_questions:next_round`）。
- 终局：最后一轮结算后进入 `final_review`，每位玩家点 `Confirm Result`（动作 `confirm_end`），全员确认后才置 `game_over` 并解锁 `play_again`。
- 这里必须沿用共享层的约定：动作用 `confirm_end`，且 `game_over` 只能在全员确认后置位。共享 bot 调度在 `game_over` 为真时不再运行，共享房间层在 `game_over` 状态下只放行 `play_again` / `confirm_end`；过早置位会让机器人永远无法确认。
- 新增 `round_history`，终局面板显示总分、每位猜测者逐轮得分来源和逐轮明细。机器人会在轮末和终局自动确认。

### Help / Explain / Hint
- 从旧式 `obgRegisterGameHelp` / `obgOpenGameHelp` 迁到共享 `obgCreateHelp` / `obgCreateExplain` / `obgCreateHint`，删除 `static/games/dumb_questions_help.js`。
- 页头顺序：💡 Hint、Help、Explain。Explain 实际由共享层停靠到 Room Controls 头部（视口 ≤ 900px、Room Control 折叠、桌面 popover 三种情况都会停靠），所以游戏页头通常只看到 💡 和 Help。
- Help 双语 4 个 section；“分数板”章节内嵌两张带编号截图 `static/assets/dumb_questions/help_board_mobile.png`、`help_board_desktop.png`，由 `scripts/gen_dumb_questions_help_figures.cjs` 生成。
- Explain 覆盖 23 个静态锚点以及类别、玩家、回答、槽位等动态锚点；非交互元素悬停或点击显示 3 秒提示。

### 修改文件
- 服务端与动作 schema：`game/dumb_questions.py`、`game/definitions.py`
- 前端：`static/games/dumb_questions.html`、`static/games/dumb_questions.css`、`static/games/dumb_questions.js`、`static/game_assets.js`、`static/index.html`
- 资源：`static/assets/dumb_questions/help_board_mobile.png`、`static/assets/dumb_questions/help_board_desktop.png`、`scripts/gen_dumb_questions_help_figures.cjs`
- 测试：`tests/test_dumb_questions.py`、`tests/dumb_questions.browser.cjs`、`tests/test_help_contract.py`（旧式 `_help.js` 配置数下限由 48 调整为 40）

### 检查记录
- `python3 -m unittest tests.test_dumb_questions tests.test_frontend_style_assets tests.test_help_contract`
- `node --check static/games/dumb_questions.js`、`node scripts/smoke_load.cjs dumb_questions`
- `ROOM_TEST_URL=http://127.0.0.1:8841 node tests/dumb_questions.browser.cjs`：三真人客户端跑完整局，覆盖 320 / 390 / 1024 / 1440px 的溢出与重叠检查、Explain / Hint / tooltip、原地确认与取消、轮末全员确认、终局确认门槛与 Play Again，以及 Help 两张配图能正常加载。
- 配图生成命令：`ROOM_TEST_URL=http://127.0.0.1:8841 node scripts/gen_dumb_questions_help_figures.cjs`。
- 未覆盖：真实触屏设备、Safari / Firefox。

## 2026-12-23 Bot Agent 接入

### 角色与时机
- `answerer`（`{answer}`）：机器人座位是答题者时，由 Agent 写回答。
- `guesser`（`{slot, reason}`）：机器人座位是猜测者时，由 Agent 把刚翻开的候选问题放进一个空槽位。
- 选类别、翻牌、调序、结算、轮末 / 终局确认仍走内置 bot。两个角色都可选（`required=False`）并带 fallback，由房间面板的共享 Bot Agent 开关开启。

### 隐私
- 答题座位的 prompt 含秘密问题，因此只在出资人本轮也是答题者时发起；出资人当猜测者时机器人回答回退内置规则。
- 猜测者 prompt 只含匿名回答、已翻开 / 已放置的候选问题和空槽位。
- `bot_action_visibility` 限制 `submit_answer`，机器人回答文本不随 `bot:action` 广播。

### 结算展示
- `last_round_summary.answers[].agent` 与 `guesser_agent` 标记 Agent 代打的座位；前端显示 `🤖 Agent` 徽标，Explain / tooltip 锚点 `agent-tag`；Help「上手提示」新增 Bot Agent 段。终局逐轮明细不显示徽标。

### 修改文件
- 服务端：`game/dumb_questions.py`
- 前端：`static/games/dumb_questions.js`、`static/games/dumb_questions.css`、`static/game_assets.js`、`static/index.html`
- 测试：`tests/test_dumb_questions.py`、`tests/dumb_questions_agent.browser.cjs`
- 文档：`designs/introduce_ai.md`

### 检查记录
- `python3 -m unittest tests.test_dumb_questions tests.test_server_hooks tests.test_frontend_style_assets tests.test_help_contract tests.test_agent_ui_contract`：99 个测试通过（10 个跳过项属于其他游戏的既有默认属性，不涉及本游戏）。
- `node --check static/games/dumb_questions.js`、`node scripts/smoke_load.cjs dumb_questions`。
- `ROOM_TEST_URL=... node tests/dumb_questions_agent.browser.cjs`：两名真人 + 一个机器人 + 本地假 OpenAI 端点，覆盖 320 / 390 / 1024 / 1440px 的两种徽标、tooltip、Explain 与 Help。
- `ROOM_TEST_URL=... node tests/dumb_questions.browser.cjs`：原有三真人完整对局回归通过。
- 最初的检查在 `tmp/dq_verify`（干净 HEAD 导出 + 本次改动文件）里运行：当时工作区的 `game/fake_artist.py` 有一处未完成改动，`import game` 会报 `NameError`，与本游戏无关。该问题修复后，同样的测试套件已在工作区直接跑通（100 个测试通过，10 个跳过项属于其他游戏的既有默认属性）。
- 未覆盖：真实触屏设备、Safari / Firefox、真实模型端点。
