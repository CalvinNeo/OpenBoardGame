# 花火 (Hanabi) - 游戏规则与逻辑设计文档

本文档详细描述了桌游《花火 (Hanabi)》的规则逻辑，旨在为开发电子版（Web/App）提供完整的功能需求说明。

---

## 1. 游戏配置 (Game Setup)

### 1.1 基础组件 (Data Structures)
* **卡牌库 (Deck):** 共 50 张牌。
    * **颜色 (Colors):** 红 (Red)、黄 (Yellow)、绿 (Green)、蓝 (Blue)、白 (White)。
    * **数字分布 (Ranks) 每种颜色:**
        * 数字 1: 3 张
        * 数字 2: 2 张
        * 数字 3: 2 张
        * 数字 4: 2 张
        * 数字 5: 1 张
* **令牌 (Tokens):**
    * **线索标记 (Clue Tokens):** 蓝色，初始 8 个，最大 8 个。
    * **引信标记 (Fuse Tokens):** 红色，初始 3 个，最小 0 个（0即游戏失败）。
* **玩家 (Players):** 支持 2 至 5 人。

### 1.2 初始化流程 (Initialization)
1.  **洗牌:** 将 50 张牌随机打乱构成牌库。
2.  **发牌:** 按照玩家人数分发初始手牌：
    * 2-3 名玩家：每人 5 张。
    * 4-5 名玩家：每人 4 张。
    * **重要逻辑:** 玩家对象存储手牌数据，但 `Render` 时，当前玩家**不可见**自己手牌的具体 `Color` 和 `Rank`，只能看到背面或“未知”。其他玩家手牌对当前玩家完全可见。
3.  **状态重置:**
    * 线索标记 = 8。
    * 引信标记 = 3。
    * 桌面花火堆 (Tableau): 5 种颜色进度均为 0。
    * 弃牌堆 (Discard Pile): 空。
    * 回合计数器指向 Player 1。

---

## 2. 游戏循环 (Game Loop)

游戏按顺时针方向进行。轮到当前玩家 (Current Player) 时，**必须**从以下三个行动中选择一个执行。

### 2.1 行动 A：提供线索 (Give Information)
* **前置条件:** `Clue Tokens > 0`
* **输入:** 目标玩家 (Target Player, 不能是自己)、线索类型 (Type: 颜色 或 数字)、具体值 (Value)。
* **逻辑流程:**
    1.  **消耗:** `Clue Tokens` 减 1。
    2.  **验证与标记:** 检查目标玩家的所有手牌。
        * **必须指全:** 系统必须选中该玩家手中**所有**匹配该 `Value` 的牌。
        * *示例:* 如果提示“红色”，且对方手牌为 [红1, 蓝2, 红5, 黄3]，系统必须高亮第1张和第3张。
    3.  **信息记录 (Info State):**
        * 电子版应为每张牌维护 `Known_Color` 和 `Known_Rank` 布尔状态。
        * 当收到提示后，更新对应牌的已知状态，UI 界面需在卡牌上永久显示该已知信息（例如：显示红色的图标，或数字5）。
* **特殊限制:** 如果目标玩家手中不存在该属性的牌，则不允许发出此提示（空提示非法）。

### 2.2 行动 B：弃牌 (Discard)
* **前置条件:** `Clue Tokens < 8` (若线索已满，通常禁止弃牌，除非使用变体规则，标准规则强制要求有空位才能弃牌回复)。
* **输入:** 待弃卡牌索引 (Card Index)。
* **逻辑流程:**
    1.  **移除:** 将选中的牌从手牌移至弃牌堆 (Face Up)。
    2.  **回复:** `Clue Tokens` 加 1。
    3.  **抽牌:** 如果牌库 (Deck) 非空，当前玩家从牌库顶抽取 1 张牌加入手牌。
        * 新牌对拥有者初始状态为完全未知。

### 2.3 行动 C：打出卡牌 (Play)
* **输入:** 待打出卡牌索引 (Card Index)。
* **逻辑流程:**
    1.  **展示:** 将卡牌亮出。
    2.  **判定 (Check Validity):**
        * 检查 `Tableau` 中对应 `Color` 的当前数值 `Current_Rank`。
        * **成功条件:** 打出的卡牌 `Rank == Current_Rank + 1`。
    3.  **分支处理:**
        * **成功 (Success):**
            * 更新 `Tableau`: 该颜色数值 +1。
            * **奖励:** 如果打出的牌是完成数字 **5**，且 `Clue Tokens < 8`，则 `Clue Tokens` 加 1。
        * **失败 (Failure):**
            * 将卡牌移至弃牌堆。
            * **惩罚:** `Fuse Tokens` 减 1。
            * **检查失败:** 若 `Fuse Tokens == 0`，触发【游戏结束：失败】。
    4.  **抽牌:** 无论成功或失败，如果牌库非空，从牌库顶抽取 1 张牌加入手牌。

---

## 3. 游戏结束判定 (End Game Conditions)

每次行动结算后，需按顺序检查以下条件：

### 3.1 失败 (Defeat)
* **触发条件:** `Fuse Tokens == 0` (即发生了第 3 次爆炸)。
* **结果:** 游戏立即结束，得分为 0 分（或者计算当前分，视具体计分变体而定，标准规则通常视为输掉）。

### 3.2 完胜 (Perfect Victory)
* **触发条件:** `Tableau` 中所有 5 种颜色的数值都达到 5。
* **结果:** 游戏立即结束，得分为 25 分（满分）。

### 3.3 牌库耗尽 (Deck Exhaustion)
这是最复杂的结束逻辑，电子版需精确实现。
* **触发条件:** 当一名玩家执行动作（弃牌或打牌）后，抓走了牌库中的**最后一张牌**。
* **最后如合 (Last Round):**
    * 此时游戏进入“倒计时模式”。
    * **所有其他玩家**（不包括刚刚抓走最后一张牌的那位）各拥有**最后 1 个回合**。
    * 即：`Remaining_Turns = Player_Count - 1`。
* **结算:** 当所有人的最后回合结束后，游戏结束，计算分数。

---

## 4. 计分规则 (Scoring)

* **公式:** 此时 `Tableau` 上 5 种颜色顶端数字的总和。
* **评价体系 (可选):**
    * 0-5 分: 惨不忍睹
    * 6-10 分: 也就是听个响
    * 11-15 分: 值得称赞
    * 16-20 分: 优秀
    * 21-24 分: 大师级
    * 25 分: 传说级

---

## 5. 电子版特有功能建议 (UI/UX)

为了提升电子版体验，建议实现以下辅助功能：

1.  **历史记录 (Log):** 显示过去的所有操作（例如：“玩家A 提示了 玩家B 所有的 红色牌”）。
2.  **逻辑推断辅助 (Ghost/Notes):**
    * 允许玩家在自己的卡牌上手动标记“非红”、“非1”等排除法笔记。
    * 或者系统自动标记：如果你被提示“这张是红色”，系统自动将这张牌的其他颜色标记为 False。
3.  **弃牌堆统计:** 鼠标悬停弃牌堆时，显示已弃掉的每种颜色/数字的数量（方便算牌）。
4.  **防误触:** 当玩家试图打出一张逻辑上必定失败的牌（例如已知是红1，但桌面红1已存在）时，弹出二次确认警告。

---

## 6. 2026-12-19 前端调整：去掉外框、Hint、Other Hands 默认展开

### 6.1 去掉「Game」标题和外层的框

- 其他游戏的做法：`GAME_ASSETS[game].panelTitle` 把共享标题从「Game」换成游戏名，同时给 `.game-panel` 打上 `data-game-theme`；Help / Explain / Hint 按钮放进 `static/index.html` 里的 `.panel-header-actions` 挂载点，由游戏的 `header` 函数显隐（参考 `the_mind`）。
- Hanabi 现在照这个做法接线：
  - `static/game_assets.js` 的 hanabi 条目增加 `"panelTitle": "🎆 花火 · Hanabi"`（与 `game/definitions.py` 的 `name_zh="花火"` 一致）。
  - `static/index.html` 增加挂载点 `<div class="panel-header-actions" id="hanabiHeaderActions" style="display: none;"></div>`。
  - `static/games/hanabi.html` 用 `<template data-game-target="hanabiHeaderActions">` 注入 Hint、Help、Explain 三个按钮，面板内不再有重复的标题行和工具栏。
  - `static/games/hanabi.js` 的 `showHanabiHeaderActions(visible)` 切换挂载点的 `display`，隐藏时同时关闭 Explain / Hint / Help 和自有对话框。
- `.game-panel[data-game-theme="hanabi"]` 清掉共享卡片的边框、圆角、背景和阴影，只保留共享内边距。标题行强制不换行，只允许游戏名省略，Reconnect 和三个按钮保持完整。其他游戏不受影响，因为规则要求 `data-game-theme="hanabi"`。
- Explain 按钮在紧凑布局下仍由共享的 `syncRoomControlsExplainButton()` 停靠到 Room Controls 条里，和其他游戏一致。
- 依据：`DEV_GUIDE.md`「游戏的主体直接实现在 Game 内，禁止在里面再嵌套一层框」。

### 6.2 Hint

- 位置：共享标题栏的 `#hanabiHeaderActions` 挂载点里，`💡 Hint` 放在 Help 按钮左边。
- 组件：复用 `static/games/shared_help.js` 的 `obgCreateHint`，中英切换、Esc、点击遮罩关闭和焦点归还都由共享组件负责。
- 排序逻辑在 `static/games/hanabi_hints.js`，入口是纯函数 `build(view, {}, lang)`，只使用公开信息：自己手牌上的提示、所有人可见的牌面、五堆烟花的高度和弃牌堆统计。
- 轮到自己时的优先级：
  1. 已经确定能打出的牌。
  2. 能让队友确定打出一张牌的提示，否则是补信息最多的提示。
  3. 弃牌：已经用不上的牌优先，其次是没有任何提示且现在打不出去的牌。
  4. 有风险的出牌垫底，只按「可能的牌里有几种能打」估分。只剩最后一个引信时降到最低。
  5. 线索标记满 8 个时不出现弃牌建议，线索为 0 时不出现提示建议。
- 最多显示 3 条，同类最多 2 条。每条带一个「选这张牌 / 填好提示」按钮，点一下就替玩家选好牌或填好提示控件。
- 不轮到自己、观战、游戏结束和未开局各有一组说明。

### 6.3 Other Hands 默认展开

- `<details id="hanabiOtherHands">` 默认带 `open`，`clearState()` 不再按屏幕宽度收起。

### 6.4 顺带修掉的问题

- 面板隐藏或状态重置时没有关闭共享 Help 对话框，切走后弹窗会残留，现在会关。
- `tests/hanabi.browser.cjs` 还在等旧的 `#hanabiDialog`，已改成共享的 `.obg-explain-dialog` 和 `.obg-help-dialog`。
- 第一版只在面板内做了工具栏并用 `:has()` 去框，共享标题仍然显示「Game」；改成 6.1 的共享标题栏方案后，「Game」字样不再出现。

### 6.5 文件

- `static/games/hanabi.html`、`static/games/hanabi.js`、`static/games/hanabi.css`
- `static/games/hanabi_hints.js`（新增）
- `static/game_assets.js`（`panelTitle`、资源版本号）、`static/index.html`（挂载点与加载器版本号）
- `tests/hanabi_hints.cjs`（新增）、`tests/hanabi.browser.cjs`
