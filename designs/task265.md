# Task 265：五猜缤纷（Got Five!）电子版

## 1. 游戏来源

- 原版：《Got Five!》，Yoann Levet 设计，Blue Orange 2026 年发行，2–4 人，约 15 分钟，8 岁以上。
- 中文名：五猜缤纷（艾赐魔袋中国引进）。规则依据官方规则书 `GOT_FIVE_RULES_USA.pdf`（2026）。
- game_id：`got_five`，英文名 `Got Five!`，中文名 `五猜缤纷`。
- BGG：`https://boardgamegeek.com/boardgame/453526/got-five`，重度约 1.29–1.34。

## 2. 配件与数据

60 枚板块，每枚唯一：5 种颜色各 12 枚，数字 1–60，正面另有 1、2 或 3 个圆点。

数据存放在 `game/assets/got_five/tiles.json`，不是占位数据，而是从官方规则书第 2 页玩家板图逐格读出，并用支架与公共明牌的实物图交叉验证：

- 颜色由数字决定：`color_index = (n - 1) % 5`，依次为 green、pink、blue、red、orange。
- 圆点数由同色内的顺序决定：`dots = ((n - 1) // 5) % 3 + 1`，即每种颜色内部按 1、2、3 循环四次。

验证点（来自规则书图像）：

| 板块 | 位置 | 图上圆点 | 公式结果 |
| --- | --- | --- | --- |
| 23 蓝 | Emma 支架 | 2 | 2 |
| 29 红 | Emma 支架 | 3 | 3 |
| 35 橙 | Emma 支架 | 1 | 1 |
| 46 绿 | Emma 支架 | 1 | 1 |
| 17 粉 | Emma 支架 | 1 | 1 |
| 45 橙 | Adam 支架 | 3 | 3 |
| 43 蓝 | Adam 支架 | 3 | 3 |
| 31 绿 | Adam 支架 | 1 | 1 |
| 14 红 | Adam 支架 | 3 | 3 |
| 57 粉 | Adam 支架 | 3 | 3 |
| 28 蓝 | 公共明牌 | 3 | 3 |
| 37 粉 | 公共明牌 | 2 | 2 |
| 50 橙 | 公共明牌 | 1 | 1 |
| 21 绿 | 公共明牌 | 2 | 2 |
| 19 红 | 公共明牌 | 1 | 1 |

其余 45 格在玩家板上未被划线遮挡，直接读出，全部与公式一致。玩家板上被划掉的 15 格恰好都在上表中出现过，因此 60 枚板块的颜色、数字、圆点数已全部实测确认。

## 3. 规则

### 3.1 准备

1. 60 枚板块洗混，数字朝下作为供应堆。
2. 每位玩家从供应堆随机抽每种颜色各 1 枚，共 5 枚，不看数字。
3. 由对手把这 5 枚按数字从小到大放进该玩家的支架，数字面朝向对手。本人只能看到每枚的颜色，看不到数字和圆点。
4. 指定一名玩家从供应堆再翻出每种颜色各 1 枚，正面朝上放在供应堆旁，作为公共明牌池，共 5 枚。
5. 每位玩家在自己记录板上划掉所有对手支架上可见的数字，以及公共明牌池中的 5 个数字。

整局游戏中，玩家不得看自己支架上的数字，也不得念出对手支架上的数字。

### 3.2 回合

从起始玩家开始按座次顺时针轮流，每回合依次执行两个动作：

1. **翻牌**：从供应堆抽 1 枚自己选择颜色的背面板块，翻开并报出数字，放到公共明牌池里。
2. **要线索**：从供应堆旁的面朝上板块里任选 1 枚，向邻座玩家要一条线索，二选一：
   - **排序（SORT）**：邻座把这枚板块放进提问者排序区的 6 个槽口之一，使它符合提问者支架上 5 枚板块的升序位置。结果告诉提问者这枚板块落在哪两枚之间。
   - **比较（COMPARE）**：把这枚板块举到提问者支架上的任意一枚上方（不限颜色），邻座只回答“是”或“否”，表示两枚板块的圆点数是否相同。

被选中的板块从明牌池移到提问者的线索区并保持公开：排序线索放在对应槽口，比较线索放在所比较板块的前方，回答“否”时斜放。

明牌池因此保持 5 枚常驻板块，加上本回合新翻的 1 枚，轮到提问时正好 6 枚可选。

### 3.3 抢答与结束

- 任何时刻（不必等到自己回合）都可以喊“GOT FIVE!”，并按升序报出自己 5 枚板块的数字。
- 5 个全对：立即获胜，游戏结束。
- 错 1 个或更多：该玩家出局，支架仍然公开，由其余玩家继续。
- 如果除 1 人外其余玩家都已猜错出局，最后一位尚未猜过的玩家自动获胜。

### 3.4 电子版的规则补全

规则书没有定义以下边界，电子版按下面的方式补全：

1. **邻座**：指座位左右相邻且仍在局中的玩家。邻座被淘汰时顺延到该方向的下一位在局玩家。2 人局只有 1 位邻座，3 人局有 2 位，4 人局有左右 2 位。线索答案是纯客观信息，由服务器按真实数据代答，不要求邻座手动确认。
2. **供应堆耗尽**：供应堆为空时跳过翻牌，直接进入要线索步骤。
3. **无牌可问**：供应堆与明牌池都为空时无人能再获得线索，游戏结束，仍在局中的玩家平局。
4. **当前玩家出局**：若当前玩家在自己回合中抢答失败出局，本回合作废，轮到下一位在局玩家重新翻牌；已翻开的板块留在明牌池。
5. **已公开数字**：对手支架、公共明牌池、所有玩家线索区里的板块对所有人可见。推理板自动划掉这些数字，这是规则要求的官方步骤，不是额外辅助。

## 4. 服务端设计（`game/got_five.py`）

### 4.1 状态

```text
game_id, config, player_meta, names, turn_order
players[pid] = {stand: [n1..n5 升序], colors: [5 色], alive, guessed, guess, turns, clues: [...]}
supply: [数字]（背面）
pool: [数字]（供应堆旁明牌）
stage: reveal | clue | final_review | game_over
active_player, turn, step
last_reveal, last_clue, history, ready, winners, end_reason, game_over
```

线索记录：

- 排序：`{kind: "sort", tile, notch 0..5, neighbor, turn}`
- 比较：`{kind: "compare", tile, slot 0..4, same, neighbor, turn}`

### 4.2 动作

| 动作 | 字段 | 说明 |
| --- | --- | --- |
| `reveal` | `color` | 当前玩家翻一枚该颜色的板块进明牌池 |
| `ask` | `tile`, `clue`(`sort`/`compare`), `neighbor`, `slot`(仅比较) | 当前玩家用一枚明牌换一条线索 |
| `guess` | `numbers`[5] | 任何在局玩家随时可抢答，必须严格升序 |
| `confirm_end` | 无 | 终局面板确认，全员确认后才允许 Play Again |

所有动作都带 `step`，用于拒绝过期决策。

### 4.3 视图与隐私

- 自己的支架只返回每槽颜色，不返回数字和圆点；淘汰后或终局阶段才公开。
- 其他玩家的支架、明牌池、所有线索区全部公开。
- 供应堆只返回各颜色剩余数量，不返回顺序。
- `analysis` 只发给本人，内容全部来自公开信息和本人已获得的线索。

### 4.4 求解器

`_solve(state, player_id)` 只使用公开信息加本人线索，枚举自己 5 个槽位的全部合法赋值：

1. 每槽候选 = 该槽颜色的 12 个数字 − 已公开数字。
2. 排序线索给出每槽的上下界：槽口 k 表示槽 0..k-1 都小于该板块，槽 k..4 都大于该板块。
3. 比较线索给出该槽允许的圆点数集合。
4. 5 个槽位严格升序。

回溯枚举并统计组合总数、每槽候选集和样本赋值。设置节点上限，超限时标记 `truncated`。

### 4.5 Bot 策略

Bot 不读取自己的支架数字，也不读取供应堆顺序，只用求解器。

- 若求解结果唯一（`total == 1` 且未截断），立刻 `guess`，不等自己的回合。
- 翻牌颜色：选自己对应槽位候选数最多的颜色，并列时选供应堆剩余更多的颜色。
- 要线索：对每枚明牌、每种线索（排序 / 对 5 个槽位分别比较），用样本赋值计算结果的期望剩余组合数 `Σ n_g² / N`，选期望剩余最小的一项。
- 邻座：选第一位合法邻座。
- 终局确认：返回 `confirm_end`。

该 Bot 是专门开发的推理策略，已加入 `STRATEGIC_AI_GAME_IDS`，Select Game 显示 🤖。

### 4.6 SERVER_HOOKS

```python
GameServerHooks(
    hide_config_seed=True,
    bot_action_visibility="type",
    active_game_guard="unfinished",
    blocks_save_download=True,
    blocks_room_load=True,
    restore_for_reconnect=True,
    run_bots_on_reconnect=True,
    requires_confirmed_end_to_reopen=True,
    notify_confirmed_end=True,
)
```

## 5. 前端设计

文件：`static/games/got_five.html`、`got_five.css`、`got_five.js`。

### 5.1 布局

- 主体直接铺在游戏面板里，不再套根容器框。
- 顶部状态条：回合数、当前阶段、当前玩家、下一步提示。
- 主区左列：自己的支架（5 槽升序）＋自己的线索区、公共明牌池＋行动、对手支架与线索。
- 推理板（60 格记录板）：桌面端放在右栏；手机端收成右下角可展开的 dock，不占主区高度。推理板不设标题行以压缩高度；手机端点击界面其他位置即关闭，拖动或滚动不会关闭。
- 抢答用独立对话框，支持 Esc 关闭。

### 5.2 操作流

1. 轮到自己翻牌时，明牌池上方出现 5 个颜色按钮，点击即翻。
2. 轮到自己要线索时，点一枚明牌，原地出现 Sort / Compare 蒙版；选 Compare 后再点自己支架的一个槽位即执行。点空白处取消选择。
3. 有 2 位合法邻座时，行动条里用小按钮选择邻座。
4. GOT FIVE! 按钮对在局玩家常驻，打开对话框后按槽位（升序）逐槽选数字，二次确认后提交。
5. 推理板自动划掉已公开数字；点击格子可在“排除 / 保留 / 确定 / 空白”之间循环，仅本地记录。顶部 5 个槽位是按钮而不是输入框，点击后进入选数模式，高亮所有没被叉掉的格子，点格子即把数字填入该槽位，再点一次按钮取消。填入的数字只做本地笔记，并用于预填 GOT FIVE! 面板。

### 5.3 Help / Explain / Hint

- Help：中英双语、带固定 tab 的章节（快速上手、两种线索、板块规律、抢答与出局、推理技巧）。基本规则用三句话讲清靠什么赢、每回合做什么、重点是什么。图标在正文中都带名称括注，例如 Green(🟩)。
- Explain：覆盖状态条、支架、线索区、明牌池、每个按钮、推理板、对手区、终局面板。
- Hint：💡 按钮放在 Help 左边。内容来自后端 `analysis`：当前剩余组合数、各槽候选数、下一步最有价值的线索及理由、能否直接抢答。双语。

## 6. 接线清单

- `game/got_five.py`、`game/assets/got_five/tiles.json`
- `tests/test_got_five.py`
- `static/games/got_five.html`、`got_five.css`、`got_five.js`
- `game/definitions.py`、`game/__init__.py` 注册
- `game/ai_metadata.py` 加入 `got_five`
- `static/game_assets.js` 注册资源，`static/index.html` 保留空面板容器和头部按钮容器
- `static/app.js` 增加 `renderGotFiveGameState` 分发
- `static/room.js` 的 `GAME_WEIGHT` 增加权重
- `scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 增加条目
- `python scripts/gen_dev_order.py` 重新生成开发顺序

## 7. 无法获取的资源

- 原版实体配件的高清美术图：未获取。电子版板块用 CSS 绘制，不使用商用素材。
- 官方中文规则书的正式译文：未获取。中文界面文案为本项目自行翻译。
- BGG 页面被 Cloudflare 拦截，权重无法由脚本抓取，取公开来源一致值 1.33 并在 `static/room.js` 注明来源。
""";

## 8. 验收记录（2026-12-23）

### 修改文件

- 新增：`game/got_five.py`、`game/assets/got_five/tiles.json`、`tests/test_got_five.py`、`static/games/got_five.js`、`static/games/got_five.html`、`static/games/got_five.css`、本文件。
- 修改：`game/definitions.py`、`game/__init__.py`、`game/ai_metadata.py`、`game/dev_order.json`、`game/updated_at.json`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`、`scripts/bgg_weight_scrape.py`。

### 检查的宽度与交互

- 宽度：320、390、1024、1440（Chrome headless 视口缩放）。
- 交互：建房、加 Bot、开局、翻牌、选明牌后排序或比较、比较模式下点自己的槽位、邻座选择、Help（tab 与中英切换）、Hint、Explain（80 个可解释目标）、GOT FIVE! 面板（升序校验、Esc 关闭）、手机推理板 dock、自动对局到终局、终局确认。
- 截图保存在忽略目录 `tmp/shots/got_five/`。

### 运行的检查与测试

- `python3 -m unittest tests.test_got_five tests.test_server_hooks tests.test_game_dev_order tests.test_ai_metadata tests.test_frontend_style_assets tests.test_help_contract`：79 通过，10 跳过。
- `node --check static/games/got_five.js`、`node scripts/smoke_load.cjs got_five` 通过。
- `git diff --check` 无输出。
- 浏览器自动化：4 档宽度下页面无横向滚动、无元素超出视口、无内容被裁切，终局面板同样无溢出。

### DEV_GUIDE 合规

- 游戏主体直接铺在游戏面板里，没有额外根容器框。
- 标题行（游戏名、Reconnect、Hint、Help）在 320 和 390 下保持单行。
- Hint(💡) 位于 Help 左边，Help 为中英双语并带固定 tab。
- Explain 模式覆盖按钮和展示元素，解释同时说明元素含义。
- 非交互信息支持悬停说明，手机端点击显示并 3 秒自动消失。
- 选牌使用原地确认，点空白处取消选择，没有 Clear Selection 按钮。
- 玩家用颜色形状标记加全名，没有 P1、P2 指代。
- 终局结算面板列出每位玩家的真实支架和线索数，全员确认后才开放 Play Again。
- 板块数据放在 `game/assets/got_five/`，游戏专用逻辑通过 `SERVER_HOOKS` 声明，`app.py` 只增加了渲染分发。

### 例外与说明

- 游戏内文字跟随共享 Help 的语言切换显示中英，通用按钮（Cancel、Confirm、Close、Table log）保持英文。
- 手机端推理板是浮动 dock，会覆盖部分主区内容，这是 DEV_GUIDE 允许的 dock 行为，面板已留出底部空间。
- Help 按钮显示为「?」是共享样式的全站约定，按钮文字仍是 Help。
- Explain 按钮由共享 Room Control 接管，全局只保留一个入口。

### 未检查项

- 真实 iOS、Android、Windows 设备，以及实体触摸滚动。
- 2 人局和 4 人局在浏览器端的完整流程（后端与 Bot 已由单元测试覆盖 2 至 4 人）。
- Safari 和 Firefox。
- BGG 权重脚本抓取（被拦截，采用公开来源值 1.33）。

## 9. 变更记录

### 2026-12-24 推理板交互调整

- 推理板顶部的 5 个「第 X 格」从输入框改为按钮。点击按钮进入选数模式，高亮所有没被叉掉的格子（已公开或手动标记排除的格子不高亮），点击格子即把数字填入该槽位，再点一次按钮取消。
- 移除推理板标题行，并缩小内边距、间距和格子高度，让推理板更矮。
- 手机端 dock 打开后，点击界面其他位置即关闭。拖动超过 10px 视为滚动，不关闭。
- 改动文件：`static/games/got_five.js`（v2）、`static/games/got_five.css`（v7）、`static/game_assets.js`（资源版本号）。
- 验证：浏览器自动化确认标题行已移除、输入框为 0、选数模式高亮数等于未叉掉格子数（公开格和排除格都不高亮）、点格子填入生效、点 dock 外部关闭而拖动不关闭；四档宽度和终局面板均无溢出。`tests.test_got_five`、`tests.test_help_contract`、`tests.test_frontend_style_assets` 通过，`node --check`、`smoke_load`、`git diff --check` 通过。
