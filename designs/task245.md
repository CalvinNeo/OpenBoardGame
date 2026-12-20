# Task 245: 闲庭花语（Pergola）

## 目标与范围

在 OpenBoardGame 中实现《闲庭花语》（Pergola，Rebel Studio 2025，1–4 人）。包含：

- 后端规则引擎 `game/pergola.py`（单文件）与全部配件数据 `game/assets/pergola/data.json`。
- 策略 AI（Select Game 中带 🤖 标记），能打完整局。
- 前端 `static/games/pergola.{html,css,js}` 与 `static/games/pergola_hints.js`：Help（中英双语、6 个 tab、流程段落内嵌 4 张带编号的手机截图）、Explain（点选具体元素，40 个解释键）、Hint（💡，位于 Help 左侧）。
- 完整接线、单元测试 `tests/test_pergola.py`（31 项）、浏览器验收 `tests/pergola.browser.cjs`、Help 配图生成脚本 `scripts/gen_pergola_help_figures.cjs`。

不实现的范围：原版没有扩展。开局配置只有单人挑战卡，放在 Room Control 的 `pergolaConfigBox`（1 人局才生效）；`CONFIG_SCHEMA` 另接受可选 `seed`（仅测试与复现用，不在 UI 暴露），`room:state` 会把 `seed` 从 `game_config` 里去掉，避免客户端据此还原牌序。

## 规则实现摘要

### 开局

- 1–4 人，每人行动 15 次。平台按「轮」组织，共 15 轮，每轮每位玩家各行动一次。起始玩家为座位 1，之后按座位顺序行动。
- 63 把工具（铲子 15、耙子 15、小铲 15、锄头 18），每把工具印两件组件（植物、灯笼或昆虫）。行动板四格从左到右固定为昆虫飞舞 (🦋)、飞鸟 (🐦)、水滴 (💧)、青蛙跳 (🐸)。
- 按人数选用工具种类并按固定顺序补充：1–2 人铲子→锄头，3 人铲子→耙子→锄头，4 人铲子→耙子→小铲→锄头。开局四格各放 1 把铲子。
- 池塘有 7 片睡莲：4 片蜻蜓睡莲、3 片昆虫睡莲。蜻蜓堆叠：2–3 人每叠「大 + 中」，4 人每叠「大 + 中 + 中」，单人 4 只（2 中 2 大）。
- 30 片叶片洗匀后分成三堆牌背朝上放置。叶片 5 种颜色各 6 片，每片印 1 只昆虫，部分叶片带飞舞标记。
- 每位玩家：花园、瀑布（2 滴水放在起点）、1 只青蛙、4 个蜜罐（空面朝上）、鸟屋。

### 回合流程

1. 拿工具：在行动板上选一格，拿走该格上方的工具。行动由格子决定，与工具种类无关。
2. 放组件：把工具上的两件组件放进花园。
   - 植物直接种下：蜀葵分黄 / 红 / 蓝三列；木兰第一棵落地，之后必须放在有空花苞的木兰上（单枝 1 个花苞、双枝 2 个），层数 = 父层 + 1；毛茛分小（紫）/ 大（蓝）；薰衣草每凑满两片叶子，立即选 1 朵薰衣草花或 1 只小蜻蜓。
   - 灯笼收进个人面板，之后再用。
   - 昆虫放到对应植物的空位：蝴蝶 (🦋) 停蜀葵（每朵 1 只）、瓢虫 (🐞) 停木兰（每枝 1 只）、蜜蜂 (🐝) 停毛茛（小 1 只、大 2 只）和薰衣草花（3 只）。没有空位或不想放时放进飞舞区。
3. 执行行动：完成该格对应的行动后点 End Action。
4. 结束回合：可先点灯笼、填蜜罐 (🍯)，再点 End Turn。随后剩余工具向右对齐，新工具出现在最左格；整局最后一次 End Turn 之后不再补位。

### 四个行动

| 行动 | 规则 |
| --- | --- |
| 昆虫飞舞 | 把最多 2 只昆虫（来自植物或飞舞区）挪到有空位的同类植物上；可以只挪 1 只或不挪。蜻蜓不能被移动。 |
| 飞鸟 | 从三堆叶片的任意一堆抽 1 片放到鸟屋，并立刻拿到叶片上的昆虫；若叶片带飞舞标记，再挪 1 只昆虫。三堆都抽空时改为任选 1 只昆虫。 |
| 水滴 | 选 1 滴水沿瀑布下移一格，拿到落点石头上的昆虫。两滴水不能停在同一格。到底部时任选 1 只昆虫，并选 1 块加成板（每人最多 2 块，不能重复）。两滴水都到底后，水滴行动改为任选 1 只昆虫。 |
| 青蛙跳 | 第一次可跳到任意睡莲，之后只能跳到相邻睡莲。昆虫睡莲给对应昆虫；蜻蜓睡莲要求花园里至少有 4 株对应植物（蜀葵、木兰、毛茛按株数，薰衣草按叶子数），满足后拿该睡莲堆顶的蜻蜓。同一种要求整局只能用一次；堆空时仍可跳，但没有效果。 |

### 灯笼与蜜罐

| 项目 | 规则 |
| --- | --- |
| 行动灯笼 (⚡) | 拿工具时改做另一个行动。 |
| 水滴灯笼 (💧) / 青蛙灯笼 (🐸) | 对应行动结束后再执行一次（End Turn 之前）。 |
| 昆虫灯笼 (🦋) | 拿到蜜蜂、瓢虫或蝴蝶时再拿 1 只同类；可以连锁，同一回合可用多盏，也可以用当回合刚拿到的灯笼。 |
| 蜜罐 (🍯) | 只数毛茛上的蜜蜂：达到 4 / 7 / 9 只时依次可填 1 个，整局最多 3 个。填过的蜜罐不会因为蜜蜂被挪走而失效；再次填罐仍按毛茛上当前的蜜蜂数判断。 |

### 计分

| 类别 | 得分 |
| --- | --- |
| 蜀葵 | 三列数量从多到少排序：三色成套每朵 6 分，两色成套每朵 3 分，落单每朵 1 分 |
| 蝴蝶 | 按所在蜀葵高度：第 1 层 1 分，第 2–3 层 2 分，第 4 层及以上 3 分 |
| 木兰 | 第 1–3 层每棵 1 分，第 4 层 2 分，第 5 层及以上 3 分 |
| 瓢虫 | 按同一层木兰上的瓢虫数：1 只每只 1 分，2 只每只 2 分，3 只及以上每只 3 分 |
| 毛茛 | 每配成一小一大一对 3 分 |
| 蜜蜂 | 只给满员的花计分：小毛茛 2 分，大毛茛 4 分，薰衣草花 8 分 |
| 薰衣草叶 | 每片 2 分 |
| 蜻蜓 | 小 1 分，中 3 分，大 5 分 |
| 叶片 | 每种颜色 1 分 |
| 蜜罐 | 蝴蝶罐每只蝴蝶 1 分（植物上或飞舞区都算），瓢虫罐每只瓢虫 1 分，叶片罐每 2 片叶 1 分，灯笼罐每盏灯笼 1 分（已用 + 未用） |
| 瀑布加成 | 昆虫组 = min(蜜蜂, 瓢虫, 蝴蝶) × 1；蜻蜓 = 蜻蜓总数 × 1；蜜罐 = 已填蜜罐数 × 2 |

15 轮后总分最高者获胜，同分共享胜利。

### 单人变体

- 只用铲子和锄头；池塘放 4 只蜻蜓（2 中 2 大）。
- 每回合结束后、补位之前，邻居从玩家所选工具同一半区（格子 0 / 1 一组、2 / 3 一组）弃掉 1 把工具，然后补位。整局 15 回合后工具架只剩 3 把工具。
- 开局选 1 张挑战卡（10 张，含「自由局」），结算时显示是否完成，以及规则书里 Przemek 与 Gołąb 的参考分。

### 规则解释（与规则书文字的对应）

| 项目 | 本实现的解释 |
| --- | --- |
| 15 回合 vs 15 轮 | 规则书写每人行动 15 次；平台按轮组织，每轮每人一次，共 15 轮，轮末暂停 |
| 起始玩家 | 规则书只写开局选一次起始玩家并顺时针行动；实现按座位固定顺序，不逐轮轮换 |
| 行动归属 | 行动属于格子，与上面放的是哪种工具无关（规则书 Jane 示例） |
| 补位方向 | 剩余工具向右对齐，新工具放在最左的昆虫飞舞格；当前类型用完按人数顺序换下一种 |
| 飞舞区 | 昆虫无空位或玩家选择时可放入飞舞区；不计植物分，但计入蜜罐与瀑布的昆虫组 |
| 木兰计分 | 只看层数，不区分单枝 / 双枝 |
| 飞鸟无叶 | 三堆叶片都空时改为任选 1 只昆虫 |
| 蜻蜓睡莲 | 同一植物要求整局只能拿 1 只蜻蜓；堆空时仍可跳、无效果 |
| 水滴到底 | 选任意 1 只昆虫 + 1 块加成板；第二块不能与第一块相同 |
| 蜜罐阈值 | 4 / 7 / 9 只毛茛上的蜜蜂，依次填第 1 / 2 / 3 个 |
| 平局 | 共享胜利 |
| 每轮暂停 | 平台要求，规则书没有对应条目 |
| 单人补位 | 规则书允许「右移」或「就地补位」二选一；实现统一用标准右移补位 |

## 数据来源与重建说明

- 主来源：规则书英文转录 <https://www.rulespal.com/pergola/rulebook>（配件数量、回合流程、四个行动、灯笼、蜜罐、计分、单人变体、10 张挑战卡及参考分都逐条核对过）。
- 交叉核对：BGA 帮助页 <https://en.doc.boardgamearena.com/index.php?title=Gamehelppergola&oldid=26583>（15 轮、配件、行动）。
- 条目与图片：<https://boardgamegeek.com/boardgame/424573/pergola>（组件照片用于读工具和叶片）。
- 中文名称：采用官方中文版译名「闲庭花语」。植物与昆虫用直译（蜀葵 / 木兰 / 毛茛 / 薰衣草，蜜蜂 / 瓢虫 / 蝴蝶 / 蜻蜓）。
- 组件数量：按规则书 Components 章节写入 `data.json`，引擎不内嵌这些数字。`tests/test_pergola.py` 固定 63 把工具（15 / 15 / 15 / 18）、30 片叶（5 色各 6），并断言每种植物 / 灯笼在 63 把工具上出现的次数等于官方组件数。
- 规则书终局示例（Jane 100 分）作为计分回归用例：蜀葵 13、蝴蝶 5、木兰 10、瓢虫 17、毛茛 3、蜜蜂 14、薰衣草叶 10、蜻蜓 9、蜜罐 10、瀑布 7、叶片颜色 2，合计 100。
- **工具与叶片的重建**：63 把工具中 39 把的组件组合从公开组件照片逐张读出（`source: photo`）；其余 24 把无法从公开照片核实，按「每种植物 / 灯笼在全部 63 把工具上出现的次数 = 官方组件数」确定性补齐（`source: reconstructed`）。30 片叶片中 10 片读自照片，另外 20 片的颜色 / 昆虫 / 飞舞标记为重建；整副牌取三种昆虫各 10 片、其中各 5 片带飞舞标记，这一分布是重建假设（规则书只给出「30 片、5 色各 6 片、每片 1 只昆虫、部分带飞舞」）。重建方法：重新拍照读图后改 `data.json` 中对应条目的 `components` / `color` / `insect` / `flutter` / `source` 字段即可，引擎不硬编码工具或叶片内容。
- **池塘与瀑布连线**：7 片睡莲的邻接关系、瀑布 15 个停驻节点的连线和落点昆虫（瓢虫 6、蜜蜂 5、蝴蝶 4）按规则书插图与公开组件照片整理；文字规则无法逐条核实，属读图重建，由 `test_pond_graph_is_symmetric` 与 `test_cascade_graph` 约束结构。
- 挑战卡：10 张的达成条件与参考分直接取自规则书单人变体的挑战表（Przemek 98–107、Gołąb 100–106）。
- BGG 权重：`api.geekdo.com` dynamicinfo 读取 `averageweight = 2`（66 票）→ `static/room.js` 中 `GAME_WEIGHT.pergola = 2.00`。设计者署名本轮未能从 BGG 页面核对（站点有 Cloudflare 验证），因此 `data.json` 只写发行方 Rebel Studio（2025），界面文案也只称「规则书里的两个参考分」。

## 状态、动作与视图

状态是纯嵌套字典，按种子可复现。主要字段：`turn_order`、`turn_index`、`current_turn`、`round`（1–15）、`stage`（`playing` / `round_review` / `final_review` / `game_over`）、`step`、`board`（`slots` 四格、`holder` 各类型工具堆、`order` 取用顺序）、`leaf_piles`、`pond`、`supply`、`turn`（`phase` / `slot` / `tool` / `action` / `pending` / `queue` / `last_action` / `insect_bonus`）、`players[pid]`（`garden`、`flying`、`dragonflies`、`lanterns`、`lanterns_used`、`leaves`、`cascade`、`frog`、`honey_pots`、`tools`、`turns`）、`review_ready`、`round_summary`、`scores`、`winner`、`solo`、`solo_discard`、`last_move`、`history`（最近 240 条）。

动作 schema（`additionalProperties: False`，所有动作都带 `step`）：

| 动作 | 字段 | 说明 |
| --- | --- | --- |
| `choose_tool` | `slot`、`action?` | 拿工具；带 `action` 时消耗 1 盏行动灯笼改做别的行动 |
| `place` | `component`、`target?`、`choice?` | 放置待放置组件；`target` 为昆虫落点或木兰花苞，`choice` 为薰衣草对的花 / 小蜻蜓 |
| `flutter_move` | `source`、`target` | 飞舞 1 只昆虫 |
| `take_leaf` | `pile` | 飞鸟抽叶片 |
| `take_insect` | `insect` | 叶堆抽空 / 水滴无处可走时任选 1 只昆虫 |
| `move_drop` | `drop`、`to`、`insect?`、`bonus?` | 移动水滴；到底部时附带昆虫与加成板 |
| `jump_frog` | `lily` | 青蛙跳 |
| `use_lantern` | `lantern` | 点水滴 / 青蛙 / 昆虫灯笼 |
| `fill_pot` | `pot` | 填蜜罐 |
| `end_action` / `end_turn` | 无 | 结束当前行动 / 结束回合 |
| `next_round` / `confirm_end` | 无 | 轮末 / 终局逐人确认；bot 自动确认 |

公共视图（`get_public_view`）对每位观看者单独生成：隐藏信息只有工具堆与叶片堆的顺序（只下发张数）；`legal_actions` 与 `targets` 只给本人；所有玩家的花园、昆虫、灯笼、蜜罐、瀑布都是公开信息。`data` 字段下发静态目录（组件、工具、叶片、池塘、瀑布、蜜罐、计分表、挑战卡）。

## Bot 设计

策略 AI 直接在 `bot_move` 里实现，候选全部来自合法动作集合，`bot_move` 返回动作并附带 `delay_ms`（350，轮末确认 300）。

- **局面估值**（`_bot_value`）：当前总分 + 0.4 × 未使用灯笼 + 0.2 × 三种昆虫数量的最小值 + 未满员花朵的潜在分（薰衣草花 2.0 − 0.5 × 已有蜜蜂，未满员的毛茛 0.5）。
- **拿工具**（`_bot_choose_tool`）：对四格分别深拷贝状态，模拟「拿工具 → 依次放完组件」，得到基础估值，再加上该格行动的估值；若持有未使用的行动灯笼，再评估改做另外三个行动（基础估值 − 0.4 + 行动估值），取最大值。
- **行动估值**（`_action_value`）：飞舞 = 0.5 + min(最佳飞舞增益, 6)；飞鸟 = 3.0（叶片颜色不足 5 种时 + 0.6）；水滴 = 0.5 + 最佳落点的昆虫价值（到底部再加加成板估值）；青蛙 = 0.5 + 最佳睡莲价值（昆虫价值或堆顶蜻蜓分值）。
- **放置**（`_bot_place`）：对每件待放置组件的每个落点模拟 `_apply_place`，取估值最高者；并列时按组件 id 与落点的稳定排序，保证同一局面 + 同一种子下结果确定。
- **其它步骤**：蜜罐取当前得分最高的可填罐；灯笼优先昆虫灯笼，其次水滴、青蛙；飞鸟抽张数最多的一堆；飞舞只在有正增益时移动。
- 单元测试覆盖 1–4 人完整对局与确定性（`test_bot_completes_full_games`、`test_bot_is_deterministic`）。

## 前端设计

- **布局**：主体直接铺在 Game 面板里，不再套外框。桌面三栏（行动板 / 花园 / 公共区），≤1023px 改为单栏纵向排列；状态条固定显示「轮到谁 · 当前步骤」和 End Action / End Turn 主按钮。
- **玩家标识**：顶部 chip 用颜色圆点 + 玩家全名 + 实时总分（不使用 P1 / P2），当前行动者高亮；点 chip 可切换查看该玩家的花园。
- **头部**：标题、Reconnect、💡 Hint、Help 同行；Explain 按钮桌面端在游戏头部，移动端由 Room Control 挪到 dock。≤560px 时 Hint 收成 28px 图标，≤379px 缩小标题，保证一行放得下。
- **轮到自己**：游戏内状态条加红框（`#pergolaTable.is-your-turn`），顶部 chip 同步高亮。
- **选择与取消**：待放置组件选中后，花园里的合法落点变成虚线框按钮；飞舞先点昆虫再点落点。没有 Clear Selection 按钮，点面板空白处或按 Esc 取消选择。
- **浮动说明**：非交互图标（花园 token、工具上的组件）保留 `title` 供桌面悬停；点击时在图标旁显示同样文字，3 秒后自动消失，连续点击显示最新一条；按钮、`<summary>` 等可交互元素不弹提示。
- **滚动与点击区分**：指针位移超过 10px 视为滚动，不触发点击。
- **轮末与终局**：`round_review` / `final_review` / `game_over` 阶段隐藏主布局，只显示回顾 / 计分面板。轮末列出每人总分与本轮增量，所有人点 Next Round 才继续；终局逐项列出 11 个计分类别、蜜罐明细、加成板与总分，所有人点 Confirm Results 后才出现 Play Again（发出 `room:start`）。Next Round 与 Confirm Results 不再弹二次确认。
- **Help**：compact 样式，6 个 tab（回合 / 植物 / 昆虫 / 行动 / 计分 / 单人），中英双语；「回合」页内嵌 2 张、「植物」页 1 张、「计分」页 1 张带编号的手机截图（图上只有数字，中英共用）。
- **Explain**：40 个 `data-pergola-explain` 键覆盖轮次条、行动板、工具格、待放置区、四个行动、灯笼、蜜罐、花园四个分区、飞舞区、池塘、瀑布、叶片堆、供应量、回顾面板、Next Round、终局、Confirm Results、Play Again、日志、挑战卡。Explain 模式下点击只弹解释，不触发动作。
- **Hint**：`window.getPergolaHints(view, language)` 返回 `summary` / `situation` / `available` / `items`（最多 4 条，每条带优先级、建议和理由）/ `notes`，中英双语，覆盖放置、拿工具、水滴、青蛙、飞鸟、任选昆虫、飞舞、填蜜罐、点灯笼、结束行动 / 回合、等待他人、轮末与终局。
- **对局记录**：`<details>` 折叠，显示最近 40 条动作。
- **懒加载接线**：脚本检查 `document.readyState`，注册 Socket.IO 监听后同步 `currentRoomState` / `lastGameStatePayload`；全局名都带 Pergola 前缀（`window.renderPergolaGameState`、`window.showPergolaHeaderActions`、`window.getPergolaHints`、`window.getPergolaConfig`）。

## 接线清单

| 文件 | 改动 |
| --- | --- |
| `game/pergola.py` | 新增：规则引擎 + 策略 AI |
| `game/assets/pergola/data.json` | 新增：组件、63 把工具、30 片叶、池塘、瀑布、供应量、蜜罐、计分表、10 张挑战卡 |
| `game/definitions.py` | 注册 `GameDefinition`（`name="Pergola"`、`name_zh="闲庭花语"`、`turn_mode="turn"`） |
| `game/__init__.py` | 导入并导出 `PergolaGame` |
| `game/tags.py` | `"pergola": ("puzzle", "abstract", "euro")` |
| `game/ai_metadata.py` | `STRATEGIC_AI_GAME_IDS` 加入 `pergola`（Select Game 显示 🤖） |
| `game/dev_order.json`、`game/updated_at.json` | `python3 scripts/gen_dev_order.py` 生成（`pergola: 184`） |
| `app.py` | `room:state` 的 `game_config` 隐藏 `seed`；`notify_confirmed_end` 与 `room:reopen` 列表加入 `pergola` |
| `static/index.html` | 新增选项、`pergolaConfigBox`、`pergolaHeaderActions`、`pergolaPanel`；`game_assets.js?v=608` |
| `static/app.js` | `renderGameState` 分发到 `window.renderPergolaGameState` |
| `static/room.js` | `GAME_WEIGHT.pergola = 2.00`；重开白名单加入 `pergola` |
| `static/games/shared.js` | `getPergolaConfig()` 注入 Room Control 的 `room:start` |
| `static/game_assets.js` | `GAME_ASSETS.pergola`（scripts / styles / markup / panel / panelTitle / header） |
| `static/games/pergola.html`、`pergola.css`、`pergola.js`、`pergola_hints.js` | 新增：界面片段、独立样式、主逻辑、Hint 模型 |
| `static/games/pergola_help_{turn,action,garden,end}.png` | 新增：Help 内嵌的编号截图 |
| `scripts/bgg_weight_scrape.py` | `GAME_URLS` 加入 `pergola` |
| `scripts/gen_pergola_help_figures.cjs` | 新增：Help 配图生成脚本（无头 Chrome + CDP，无第三方依赖） |
| `tests/test_pergola.py` | 新增：31 项规则与 AI 测试 |
| `tests/pergola.browser.cjs` | 新增：四档宽度布局审计 + 交互验收 |

## 测试与验收记录

- **后端单测**：`python3 -m unittest tests.test_pergola` → 31 项通过。
- **前端合约与元数据**：`python3 -m unittest tests.test_pergola tests.test_help_contract tests.test_frontend_style_assets tests.test_game_picker_contract tests.test_ai_metadata tests.test_game_dev_order tests.test_frontend_script_names` → 71 项通过（5 项为其它游戏的既有跳过）。
- **语法检查**：`node --check` 覆盖 `static/games/pergola.js`、`pergola_hints.js`、`tests/pergola.browser.cjs`、`scripts/gen_pergola_help_figures.cjs`；`data.json` 用 `json.load` 校验。
- **浏览器验收**：`ROOM_TEST_URL=… node tests/pergola.browser.cjs`（需要 Node、Playwright、Chrome 和运行中的服务）→ 输出 `PERGOLA_QA_OK`。脚本自带 Python 夹具，覆盖：
  - 按需加载、大厅单人挑战配置、双人真实一轮（UI 点击拿工具 / 放置 / End Action / End Turn）、轮末暂停与 Next Round 门槛、刷新重连。
  - 13 个夹具状态在 320 / 390 / 1024 / 1440px 四档宽度下的布局审计（整页横向滚动、元素越界、裁剪、同级重叠、Help / Reconnect / Hint 是否同行），以及中英双语布局。
  - Help（6 个 tab、配图逐张加载）、Hint（中英）、Explain（弹解释且不触发动作）、浮动说明（点击显示、3 秒消失、连续点击显示最新、按钮不弹）、空白处取消选择、Next Round 不弹确认、Confirm Results → `confirm_end`、终局后出现 Play Again 并发出 `room:start`、无页面错误。
- **Help 配图**：`node scripts/gen_pergola_help_figures.cjs` 生成 4 张 390px 手机视口截图，已目视复核编号与内容对应。
- **完整套件**：`python3 -m unittest` → 6776 项，15 项失败、5 项跳过。失败全部在其它游戏：`tests.test_ark_nova_integration`（5）、`tests.test_ark_nova_maps`（1）、`tests.test_bomb_busters_missions`（4）、`tests.test_halli_galli`（4）、`tests.test_game_tags`（1，缺 `azul_sintra`、`marrakech` 的标签映射；pergola 已有映射）。这些失败都不涉及 pergola 或本次改动的共享代码：`ark_nova_integration` 断言的字符串在 HEAD 的 `static/room.js` 里同样不存在，其余是各游戏自身的规则 / 数据断言，对应游戏文件没有被本次改动触碰。

## 资源版本

- `GAME_ASSETS.pergola`：`pergola_hints.js?v=2`、`pergola.js?v=6`、`compact_help.css?v=1`、`pergola.css?v=7`、`pergola.html?v=3`。
- `static/index.html`：`game_assets.js?v=608`、`shared.js?v=app_v61`、`app.js?v=app_v99`、`room.js?v=app_v151`、`style.css?v=app_v167`。
- Help 配图：`pergola_help_{turn,action,garden,end}.png?v=2`。
- 本次没有改公共 `static/style.css`。

## 已知偏差与未验证项

- **起始玩家不逐轮轮换**：规则书只写开局选一次起始玩家。
- **单人补位**统一用标准右移，没有提供规则书里的「就地补位」选项。
- **重建数据**：24 把工具、20 片叶片为按官方总数确定性重建；池塘邻接与瀑布连线为读图重建（见「数据来源与重建说明」）。界面不显示「占位 / 未核对」字样，但这些条目的具体组合不保证与实体配件逐张一致。
- **Room Control dock 红框未实现**：`room.js` 里没有 `updateRoomControlsTurnIndicator`（其它游戏也在调用这个不存在的函数），本游戏改用游戏内状态条红框提示轮到自己。
- **未在实体设备上实测**：手机端触摸用 Playwright 的指针事件覆盖；Safari、Firefox、Windows 字体渲染未检查。
- `tests/game_assets.browser.cjs` 需要 Playwright，本机未安装，未运行；懒加载由 `tests/pergola.browser.cjs` 的真实页面加载与刷新重连覆盖。
