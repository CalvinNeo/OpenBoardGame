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
