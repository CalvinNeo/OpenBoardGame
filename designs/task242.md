# Task 242: R-Eco（废物利用）

## 目标与范围

在 OpenBoardGame 中实现《废物利用》（R-Eco，AMIGO 版，2–5 人）。包含：

- 后端规则引擎 `game/r_eco.py`（单文件）与牌组数据 `game/assets/r_eco/materials.json`。
- 策略 AI（Select Game 中带 🤖 标记），能打完整局。
- 前端 `static/games/r_eco.{html,css,js}` 与 `static/games/r_eco_hints.js`：Help（中英双语、5 个 tab、流程段落内嵌 3 张带编号的手机截图）、Explain（点选具体元素）、Hint（💡，位于 Help 左侧）。
- 完整接线、单元测试 `tests/test_r_eco.py`（27 项）、浏览器回归 `tests/r_eco.browser.cjs`、Help 配图生成脚本 `scripts/gen_r_eco_help_figures.cjs`。

不实现的范围：R-Eco 原版没有变体规则，因此不提供任何开局配置项。`CONFIG_SCHEMA` 只接受可选 `seed`（测试与复现用），不在 Room Control 中暴露；`room:state` 也会把 `seed` 从 `game_config` 里去掉，避免客户端据此还原牌序。

## 规则实现摘要

- 2–5 人，轮流行动。配件：88 张垃圾牌，四种材料各 22 张（19 张 1 个回收图标 + 3 张 2 个图标）；四座回收工厂，每座有回收区、倾倒站和奖励牌堆。
- 初始：每人 3 张手牌，每座工厂倾倒站 1 张牌，起始玩家由种子决定。
- 一个回合只在一座工厂完成：
  1. 出牌。把 1 张或多张同一种材料的牌放进对应工厂的回收区。
  2. 拿奖励。回收区的回收图标合计达到 4 个时，拿走这座工厂奖励牌堆最上面的一张，回收区整叠移入回收弃牌堆。不足 4 个时牌留在回收区，本回合没有奖励。
  3. 收垃圾。把这座工厂倾倒站里的牌全部拿回手里。
  4. 守住手牌上限。手牌最多 5 张，超出几张就必须盖着扔掉几张（非法倾倒），每张 −1 分。
  5. 补牌。倾倒站从牌堆补「回收区剩余图标数 + 1」张；回收区被清空时只补 1 张。
- 轮空：只有手牌为空时才可以轮空。
- 结束条件：任何一座工厂的奖励牌堆被拿空（拿走最后一张的玩家仍要照常收倾倒站并处理手牌上限，这次不再补牌）；或者所有玩家连续轮空达到人数。
- 计分：同一座工厂的奖励牌要凑够 2 张才计分，只拿 1 张不算分，但 0 分牌和 −2 分牌也计入张数；非法倾倒每张 −1；清洁奖励只发给一张非法倾倒都没有的玩家；总分最高者胜，同分时非法倾倒少的人胜，仍然同分则共享胜利。

每座工厂的奖励牌堆按人数决定（从上到下）：

| 玩家人数 | 奖励牌顺序 |
| --- | --- |
| 2 | 0, 1, 2, −2, 4, 5 |
| 3 – 4 | 0, 1, 2, 3, −2, 4, 5 |
| 5 | 0, 1, 2, 3, 3, −2, 4, 5 |

清洁奖励：

| 玩家人数 | 清洁奖励 |
| --- | --- |
| 2 | 清洁的玩家固定得 4 分 |
| 3 | 每一个有过非法倾倒的玩家，让清洁玩家得 2 分 |
| 4 – 5 | 每一个有过非法倾倒的玩家，让清洁玩家得 1 分 |

### 规则解释（与规则书文字的对应）

| 项目 | 本实现的解释 |
| --- | --- |
| 回收阈值单位 | 按回收图标数计，双图标牌算 2 个；回收区已有的图标计入 |
| 一次凑满 | 即使一次超过 4 个图标也只拿 1 张奖励，多余图标随回收区一起清空 |
| 奖励牌堆拿空 | 触发终局的那一回合仍要收倾倒站并处理手牌上限，不再补倾倒站 |
| 非法倾倒 | 盖着弃掉并移出循环（不进回收弃牌堆）；只有本人能看到弃掉的是哪些牌 |
| 轮空 | 只有手牌为空时可轮空；全体连续轮空达到人数即终局（防止死局） |
| 牌堆耗尽 | 抽牌堆空时把回收弃牌堆洗回；两者都空时少补牌 |
| 清洁奖励 | 2 人固定 4 分；3 / 4 / 5 人按「有过非法倾倒的玩家数」每人 2 / 1 / 1 分；只有零倾倒的玩家获得 |
| 平局 | 先比非法倾倒少者胜，仍同分则共享胜利 |

## 数据来源

- 主来源：Yucata 授权实现的规则页 <https://www.yucata.de/en/Rules/REco2>。该页明确实现的是 AMIGO 版：88 张回收牌、每种材料 19 张单图标 + 3 张双图标、32 张奖励牌（四种材料各 8 张），材料为 cans / glass / plastic / paper。
- 交叉核对：桌游世界的中文规则译文 <http://news.173zy.com/20101228/content-3640.html>（回合流程、奖励牌顺序、清洁奖励表与主来源一致），以及 Z-Man Games 版规则书转录 <https://www.ultraboardgames.com/r-eco/game-rules.php>（回合流程与奖励牌顺序一致，但清洁奖励算法不同，见下表）。
- 中文名称：游戏名「废物利用」沿用桌游世界等中文桌游站对该作的通用译名（用户点名也是这个）；没有查到官方简体中文版印刷，四种材料的中文名用直译（金属罐 / 玻璃瓶 / 塑料 / 纸类）。
- 材料与工厂颜色按 Yucata 卡图对应：金属罐（🥫）蓝、玻璃瓶（🍾）绿、塑料（🧴）红、纸类（📄）黄。
- 牌数、奖励牌顺序、清洁奖励全部写在 `game/assets/r_eco/materials.json`，代码不内嵌这些数据；卡牌 id 在 `game/r_eco.py` 启动时按「每种材料先 19 张单图标、再 3 张双图标」生成，共 88 张。
- BGG 条目：<https://boardgamegeek.com/boardgame/15290/r-eco>，`avgweight = 1.4843`（223 票，2026-12-20 经 `api.geekdo.com` dynamicinfo 读取）→ `static/room.js` 中 `GAME_WEIGHT.r_eco = 1.48`。

### 来源差异

不同版本印刷的规则书在下列几处不一致，本实现统一按 Yucata 的 AMIGO 实现（清洁奖励与中文规则译文一致）：

| 项目 | 本实现（Yucata AMIGO 实现） | 其它版本的说法 |
| --- | --- | --- |
| 材料类别 | 金属罐、玻璃瓶、塑料、纸类 | rulespal 转录：玻璃罐、塑料、塑料瓶、家电 |
| 单 / 双图标牌 | 每种材料 19 + 3（共 88 张） | rulespal 转录：每种颜色 20 + 2；旧版 Z-Man 规则书共 100 张 |
| 清洁奖励 | 2 人固定 4 分；3 人每个倾倒玩家 2 分；4–5 人每个 1 分 | Z-Man 转录：倾倒玩家数 + 3 / 2 / 1；rulespal 转录：按清洁玩家人数 3 / 2 / 1 分 |
| 终局回合补牌 | 奖励堆拿空后不再补倾倒站 | rulespal 转录：写到「继续到第 3 步」为止 |

## 状态、动作与视图

状态是纯嵌套字典，按种子可复现。主要字段：`turn_order`、`start_player`、`current_turn`、`phase`（`playing` / `discard` / `game_over`）、`deck`、`discard`（回收弃牌堆）、`factories[material]`（`recycle` / `dump` / `rewards`）、`players[pid]`（`hand`、`rewards`、`illegal`）、`pending`、`turn_number`、`consecutive_passes`、`last_turn`、`history`（最近 40 条）、`game_over`、`final`、`winner`、`end_reason`（`rewards_exhausted` / `stalled`）、`confirmed`。

动作 schema（`additionalProperties: False`）：

| 动作 | 字段 | 说明 |
| --- | --- | --- |
| `deliver` | `material`、`cards` | 手牌中同一材料的 1 张或多张，牌 id 不重复 |
| `discard` | `cards` | 张数必须等于 `pending.discard_count`，逐张校验在手牌里 |
| `pass` | 无 | 仅手牌为空时合法 |
| `confirm_end` | 无 | 终局逐人确认；bot 自动确认 |

公共视图（`get_public_view`）对每位观看者单独生成，隐藏信息只给本人：别人的手牌只给张数，牌堆顺序不下发，非法倾倒的牌面对别人是盖着的（只给张数），`legal_actions` 只给本人。

## Bot 设计

策略 AI 直接在 `bot_move` 里实现，候选全部来自合法动作集合，`bot_move` 返回动作并附带 `delay_ms: 450`。

- **出牌选择**（`_bot_deliver`）：枚举手牌里每种材料的全部子集，对每个候选在深拷贝状态上模拟完整的回合结算（`_resolve_delivery`，若有超限则接 `_best_dump` + `_apply_discard`），按下列分项打分后取最大值：
  - 若该步直接终局，用 `_end_value`：领先时 60 + 分差，平分 35，落后 −25 + 分差。
  - 拿到奖励牌：3.0 × 本次新增的「可计分奖励分」；如果是该材料的第一张奖励牌，再加 `_first_reward_potential`（一张牌本身不算分，价值在于开一个对子；负分牌给 0.4，非负分牌给 0.5 + 0.45 × 分值）。
  - 非法倾倒：每张 −1.5；若这是自己的第一次非法倾倒，再扣掉 `_clean_bonus_estimate`（按人数估算会丢掉的清洁奖励）。
  - 手牌价值：`_hand_value` = Σ 材料 0.35 × min(图标数, 4)^1.5（已持有该材料奖励牌时再加 0.25 × min(图标数, 3)）− 0.15 × 手牌张数。同材料的图标能一起出，所以集中比分散更值钱。
  - 给别人做嫁衣：出牌后回收区还剩 ≥2 个图标时，每个 −0.2。
  - 每出一张牌 +0.1；分值相同时优先出张数少的组合。
- **非法倾倒**（`_bot_discard` / `_best_dump`）：在必须弃掉的张数下，枚举全部组合，选剩余手牌 `_hand_value` 最高的一组。
- 同一局面 + 同一种子下结果是确定的（`tests/test_r_eco.py` 覆盖 2–5 人完整对局、确定性、奖励优先与弃牌配额）。

## 前端设计

- **布局**：四座工厂在手机和桌面上都按两列两行排列。桌面端左侧是工厂和手牌，右侧另开一栏放玩家面板、牌堆信息和可折叠的回合日志；手机端按「状态条 → 工厂 → 手牌 → 玩家 → 牌堆 → 日志」纵向排列，整页滚动，板块内不做小屏内部滚动。
- **玩家标识**：彩色形状标记 + 玩家全名，不使用 P1/P2；面板上同时显示手牌张数、清洁 / 倾倒状态和四种材料的奖励牌槽。
- **头部**：标题、Reconnect、💡 Hint、Help 同行。≤420px 时标题省略、Hint 变成纯图标，保证一行放得下。Explain 入口按 `designs/room_control.md` 的约定由 Room Control dock 承载，游戏头部不重复放置。
- **原地确认**：点手牌多选（自动限制为同一材料，换材料会切换选择），手牌区罩一层半透明蒙版，蒙版里的手牌仍可继续点选；蒙版上显示这一步的图标数、是否拿到奖励牌、收回的牌数和手牌是否超限，并提供 Deliver / Cancel。点周围空白处或按 Esc 取消，没有 Clear Selection 按钮。
- **非法倾倒阶段**：必须选满配额，Dump 才可点；同样走原地确认蒙版。
- **滚动与点击区分**：指针位移超过 10px 视为滚动，不会选中手牌。
- **Help**：compact 样式，5 个 tab（Basics / A turn / Materials / Scoring / End of game），中英双语；「一回合」「材料与工厂」「终局」三页内嵌带编号的手机截图（图上只有数字，中英共用）。
- **Explain**：21 个 `data-r-eco-explain` 键覆盖状态条、工厂、回收区、倾倒站、奖励牌堆、奖励牌、垃圾牌、手牌区、手牌、确认蒙版、轮空按钮、玩家面板、玩家奖励、牌堆信息、回合日志、终局面板、Confirm result、Play Again 等。Explain 模式下点击只会弹出解释，不会触发动作；禁用中的控件也可以解释。
- **Hint**：`window.getREcoHints(view, language)` 根据当前局面生成 1–3 条带优先级的建议和理由，中英双语，覆盖未开局、终局、等待他人、非法倾倒、轮空、出牌各分支。
- **提示气泡**：非交互图标（材料牌、奖励牌、回收进度、倾倒站、手牌张数、清洁状态、牌堆行）在桌面 hover 显示说明，在手机点击后显示并在 3 秒后自动消失；按钮、`summary`、链接不弹提示。
- **轮到本人**：Room Control dock 加红框（`r-eco-turn` 类）。
- **终局**：逐人计分卡列出四种材料的奖励牌明细、是否计分、非法倾倒扣分、清洁奖励和总分，胜者卡加高亮；Confirm result / Play Again 放在计分卡上方，每位玩家点一次 Confirm result，全部确认后才出现 Play Again。
- **懒加载接线**：脚本先检查 `document.readyState`，注册 Socket.IO 监听后同步 `currentRoomState` / `lastGameStatePayload`；全局名都带 `REco` / `rEco` 前缀（`window.renderREcoGameState`、`window.showREcoHeaderActions`、`window.getREcoHints`）。

## 接线清单

| 文件 | 改动 |
| --- | --- |
| `game/r_eco.py` | 新增：规则引擎 + 策略 AI |
| `game/assets/r_eco/materials.json` | 新增：材料、牌数、奖励牌顺序、清洁奖励 |
| `game/definitions.py` | 注册 `GameDefinition`（`name="R-Eco"`、`name_zh="废物利用"`、`turn_mode="turn"`） |
| `game/__init__.py` | 导入并导出 `REcoGame` |
| `game/tags.py` | `"r_eco": ("filler",)` |
| `game/ai_metadata.py` | `STRATEGIC_AI_GAME_IDS` 加入 `r_eco`（Select Game 显示 🤖） |
| `game/dev_order.json`、`game/updated_at.json` | `python3 scripts/gen_dev_order.py` 生成（`r_eco: 179`） |
| `app.py` | `notify_confirmed_end` 与 `room:reopen` 列表加入 `r_eco`；`room:state` 的 `game_config` 对 `r_eco` 隐藏 `seed` |
| `static/index.html` | 新增 `rEcoHeaderActions` / `rEcoPanel` 空容器；`game_assets.js?v=586` |
| `static/app.js` | `renderGameState` 分发到 `window.renderREcoGameState` |
| `static/room.js` | `GAME_WEIGHT.r_eco = 1.48` |
| `static/game_assets.js` | `GAME_ASSETS.r_eco`（scripts / styles / markup / panel / panelTitle / header） |
| `static/games/r_eco.html`、`r_eco.css`、`r_eco.js`、`r_eco_hints.js` | 新增：界面片段、独立样式、主逻辑、Hint 模型 |
| `static/games/r_eco_help_{deliver,board,end}.png` | 新增：Help 内嵌的编号截图 |
| `scripts/bgg_weight_scrape.py` | `GAME_URLS` 加入 `r_eco` |
| `scripts/gen_r_eco_help_figures.cjs` | 新增：Help 配图生成脚本（无头 Chrome + CDP） |
| `tests/test_r_eco.py` | 新增：27 项规则与 AI 测试 |
| `tests/r_eco.browser.cjs` | 新增：四档宽度布局审计 + 交互回归 |

## 测试与验收记录

- **后端单测**：`python3 -m unittest tests.test_r_eco` → 27 项通过。
- **前端合约**：`python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract` → 16 项通过（5 项为其它游戏的既有跳过）；Explain 键与 markup 一一对应的合约检查通过。
- **开发顺序与 AI 元数据**：`python3 -m unittest tests.test_game_dev_order tests.test_ai_metadata` → 6 项通过。
- **语法检查**：`node --check` 覆盖 `static/games/r_eco.js`、`r_eco_hints.js`、`tests/r_eco.browser.cjs`、`scripts/gen_r_eco_help_figures.cjs`。
- **浏览器回归**：`node tests/r_eco.browser.cjs`（需先启动 `http://127.0.0.1:8766`）→ 通过。脚本用 Node 内置 WebSocket 驱动无头 Chrome（不依赖 Playwright），在 320 / 390 / 1024 / 1440px 四档宽度下：
  - 布局审计：开局、进行中、拥挤局面（5 人 + 超长名字）、等待他人、观战、扣牌、轮空、终局、已确认终局共 9 个视图，检查元素越界、裁剪、同级重叠、整页横向滚动，以及标题 / Reconnect / Hint / Help 是否同行。
  - 交互：多选出牌与蒙版结果预览、空白处与 Esc 取消、换材料切换选择、滚动不误选、扣牌配额、轮空、等待 / 观战时无可用按钮、RC 红框、终局确认后出现 Play Again、Hint 双语、Help 的 5 个 tab 与 3 张配图逐个加载、Explain（禁用控件与启用控件都可解释且不触发动作）、提示气泡（桌面 hover、手机点击 3 秒消失、按钮不弹提示）。
  - 真实对局：建房 + 加 Bot + Start，出牌后校验状态推进，刷新页面后座位和牌桌恢复。
- **Help 配图**：`node scripts/gen_r_eco_help_figures.cjs` 生成 3 张 390px 手机视口截图，已目视复核编号与内容对应。
- **截图**：验收截图在忽略目录 `tmp/r_eco-ui/`。
- **未检查 / 例外**：
  - 没有在实体 iOS / Android 设备上实测，手机端触摸用 CDP 合成的触摸指针事件覆盖；Safari、Firefox、Windows 字体渲染未检查。
  - `tests/game_assets.browser.cjs` 需要 Playwright，本机未安装，未运行；懒加载改由 `tests/r_eco.browser.cjs` 的真实页面加载与刷新重连覆盖。
  - 既有无关失败：`tests.test_game_tags.test_every_registered_game_has_known_tags`（缺 `azul_sintra`、`marrakech` 的标签映射），与本次改动无关。

## 资源版本

- `GAME_ASSETS.r_eco`：`r_eco_hints.js?v=2`、`r_eco.js?v=3`、`compact_help.css?v=1`、`r_eco.css?v=3`、`r_eco.html?v=3`。
- `static/index.html`：`game_assets.js?v=586`、`app.js?v=app_v96`、`room.js?v=app_v147`。
- Help 配图：`r_eco_help_{deliver,board,end}.png?v=1`。
- 本次没有改公共 `static/style.css`，首页 CSS 版本不变。
