# Task 229: 《花砖物语：琉璃之光》(Azul: Stained Glass of Sintra) 电子版设计

## 1. 目标与范围

- 在本仓库新增游戏 `azul_sintra`（2–4 人），实现官方规则。
- 实现方式效仿现有的《花砖物语》：后端一个模块、前端一个脚本加模板和样式，再按清单接线。
- 开局配置只有一项：宫殿板使用 A 面还是 B 面（官方规则要求所有玩家使用同一面）。

## 2. 规则与数据来源

### 2.1 规则

规则全文取自 UltraBoardGames 对官方规则书的转录（https://www.ultraboardgames.com/azul/azul-stained-glass-of-sintra-rules.php），RulesPal 的同源文本用于交叉核对。要点：

- 组件：9 个工厂盘、4 块宫殿板、32 条双面花纹条（每人 8 条）、4 个工匠、8 个标记、100 块玻璃片（5 色各 20）、计分板、起始标记、布袋、玻璃塔。
- 设置：工厂数量按人数为 5 / 7 / 9，每个放 4 块。回合指示条 6 格各放一块玻璃片：第 2–6 轮是 5 种颜色各一块，第 1 轮从布袋随机抽一块。
- 回合：从工厂或中央拿走一种颜色的全部玻璃片，放到工匠所在或它右边的同一条花纹条上，工匠移到这条上；放不下的全部碎掉，每碎一块碎玻璃标记下移一格。本轮第一个从中央拿的人同时拿起始标记、碎 1 块，并成为下一轮先手。也可以花一整个回合把工匠移回最左边的花纹条。
- 完成花纹条：先得颜色奖励（条上与本轮奖励色相同的玻璃片每块 1 分），再把 5 块都取下，4 块进玻璃塔，1 块放到下方窗户的上格。第一次完成时花纹条翻面，第二次完成时窗户填满、花纹条移出游戏。每次完成得窗户下方的分值，加上右边所有已放有玻璃片的窗户的分值。
- 碎玻璃轨道：0、-1、-2、-4、-5、-8、-10、-12、-15、-18。走到最后一格立刻扣 18 分并回到起点，终局时按标记所在格扣分。
- 终局：花纹条上每剩 3 块玻璃片得 1 分，再加宫殿奖励。A 面 4 个装饰，每个装饰周围 4 个窗格，填 2 / 3 / 4 格得 3 / 6 / 10 分。B 面完成的窗户数乘上窗户上数量最多的那种颜色的玻璃片数。同分时碎玻璃扣分少的人获胜，再相同则共享胜利。

### 2.2 配件数据

配件数据在 `game/assets/azul_sintra/strips.json`，由印刷品照片逐项核对得出：

- 宫殿窗户分值 4、3、3、2、2、1、1、2（从左到右），A 面 4 个装饰位于第 1-2、3-4、5-6、7-8 扇窗户之间：规则书设置图与 Misut Meeple 的玩家板照片。
- 碎玻璃轨道 10 格：Misut Meeple 的计分板照片。
- 花纹条 16 面图案：Misut Meeple 评测照片（西班牙版，6 条的正反两面）、boardgamecafe.net 评测照片（香港版，8 条正面与背面图标）、规则书设置图。

### 2.3 花纹条数据的不确定性

不同来源的照片对 16 面图案的配对并不一致：

- 西班牙版照片里 `[white, blue, blue, blue, blue]` 的背面是 `[white, white, orange, white, white]`，香港版照片里是 `[yellow, yellow, blue, yellow, yellow]`；西班牙版里 `[orange, white, white, white, white]` 是 `[white, blue, blue, blue, blue]` 的背面，香港版里它的背面是 `[white, white, yellow, red, blue]`。
- 规则书设置图里有一面 `[blue, yellow, yellow, yellow, yellow]`，在两个版本的照片里都没有出现。
- 2018 年首版的评测照片里，花纹条图案与后续版本不同。

本实现采用西班牙版照片的配对，理由是它的颜色统计最均衡（蓝 15、黄 15、红 16、橙 16、白 16，另有 2 个万能格），并且包含规则书提到的万能格面。香港版照片的 8 条里没有任何一面带万能格，与规则书「每人有一条带 2 个灰色万能格的花纹条」矛盾。如果之后拿到实物或官方数字版数据，应优先核对这一项。

万能格的处理：规则书的设置要求万能格面开局朝下，但示例里又说万能格可以放任何颜色。本实现按设置规则处理，开局永远显示不带万能格的一面，第一次完成后翻面才会出现万能格，届时可以放任何颜色。

### 2.4 规则解释

- 「最左边的花纹条」按「最左边仍有花纹条的位置」处理，因为规则同时说明工匠不能停在空位上方。
- 分数可以为负，规则没有最低 0 分的条款。
- A 面保留哪块玻璃片不影响得分，自动保留条上第一种颜色；B 面由玩家选择，因为终局奖励会数它的颜色。
- 没有任何花纹条可放时（工匠够得着的花纹条都没有同色空格），拿到的玻璃片全部碎掉，工匠不动。

## 3. 状态与动作

状态（`game/azul_sintra.py`）：

- 公共：`bag`、`tower`、`factories`、`center`、`start_token_in_center`、`round`、`round_colors`（6 轮的颜色）、`phase`、`current_turn`、`start_player`、`next_start_player`、`turn_order`、`board_side`、`pending`、`ready`、`round_summary`、`final`、`winner`、`log`。
- 玩家：`strips`（8 个位置，每条记录花纹条编号、当前面、5 格玻璃片、是否移出）、`glazier`、`windows`（8 扇窗户的上下格）、`broken`、`broken_lost`、`score`、`score_breakdown`、`round_stats`、`has_start_token`。
- 阶段：`drafting`、`keep_choice`（B 面完成窗户时选保留的玻璃片）、`round_end`（所有人确认后才进下一轮）、`final_review`（终局计分表，所有人确认后才结束）、`game_over`。

动作：

| 动作 | 字段 | 说明 |
| --- | --- | --- |
| `take_panes` | `source`、`source_index`、`color`、`strip` | 拿一种颜色并放到一条花纹条，`strip = -1` 表示全部碎掉（仅当没有任何可放的空格时合法） |
| `reset_glazier` | 无 | 把工匠移回最左边的花纹条 |
| `keep_pane` | `color` | B 面完成窗户时选择保留的玻璃片 |
| `next_round` | 无 | 回合结束后确认，每位玩家一次 |
| `confirm_end` | 无 | 终局计分表确认，每位玩家一次 |

配置：`board_side` 为 `A` 或 `B`，在 Room Control 的 Room 区域选择，开局后隐藏。

## 4. AI

`bot_move` 对每个合法动作做一步模拟，再用启发式评估局面：当前分数、花纹条完成进度（按「完成时能得的分」加权）、右边窗户的预埋价值、碎玻璃轨道、宫殿奖励潜力、起始标记。模拟时保存并恢复随机数状态，避免影响真实对局。B 面保留玻璃片时选择窗户上数量最多的颜色。Select Game 中标记为有专门 AI。

## 5. 前端

- 文件：`static/games/azul_sintra.html`、`azul_sintra.js`、`azul_sintra.css`、`azul_sintra_hints.js`。
- 布局：状态栏、工厂与中央、自己的宫殿（8 条花纹条、8 扇窗户、装饰或立柱、碎玻璃轨道）、其他玩家的缩略宫殿、可折叠的 Log。宽度不小于 1000px 时为两栏。
- 交互：先点一种颜色，再点发亮的目标花纹条，确认条写明放几块、碎几块，点 Confirm 确认，点 Cancel 或空白处取消。Reset glazier 原地确认。回合小结、终局计分表和 B 面留片面板都可以用 View board 暂时收起。
- 玻璃片用颜色加形状区分（八角星、圆环、六辐轮、五点花、虚线圈），不依赖 emoji。
- Hint（共享对话框）给出当前最值得做的三件事和理由；Help 为中英双语的标签页；Explain 覆盖所有板块；非交互元素在桌面端悬停、手机端点击显示说明。

## 6. 测试

- `tests/test_azul_sintra.py`：设置、拿片与放置、强制放置规则、工匠、完成窗户、B 面留片、回合暂停、碎玻璃、终局计分、平局、Bot 完整对局、公开视图、序列化。
- 契约测试：`tests.test_hint_contract`、`tests.test_help_contract`、`tests.test_frontend_style_assets`、`tests.test_frontend_script_names`、`tests.test_game_dev_order`、`tests.test_ai_metadata`。
- `tests/azul_sintra.browser.cjs`：无头 Chrome 走真实开局，检查四个宽度的布局、触摸与鼠标交互、完整一局和 B 面留片。

## 7. 验收记录（2026-12-10）

修改的文件：

- 新增：`game/azul_sintra.py`、`game/assets/azul_sintra/strips.json`、`static/games/azul_sintra.html`、`static/games/azul_sintra.js`、`static/games/azul_sintra.css`、`static/games/azul_sintra_hints.js`、`tests/test_azul_sintra.py`、`tests/azul_sintra.browser.cjs`、本文件。
- 共享文件只做必要接线：`game/definitions.py`、`game/__init__.py`、`game/ai_metadata.py`、`game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/games/shared.js`、`static/room.js`、`app.py`。

检查的宽度与交互：

- 无头 Chrome，320×568、390×844（触摸），1024×768、1440×900（鼠标）。
- 布局：无整页横向滚动、宫殿网格在视口内、市场 / 宫殿 / 玩家区互不重叠、玻璃片不小于 24px、Hint 与 Help 同行、Explain 入口可见、控件文字不溢出。
- 390 触摸：点颜色选中、点花纹条出现确认条、点空白取消、点回合指示条出提示并在 3 秒后消失、Hint 中英切换、Help 标签页、Explain 模式、Reset glazier 原地确认、回合小结与 Next Round、终局计分表与 Confirm、View board 收起。
- 1024 鼠标：同上，另有悬停提示、Cancel、Escape 取消选择与关闭对话框。
- 完整对局：A 面三人局 6 轮打到终局并由全员确认；B 面两人局触发留片面板并保留所选玻璃片。
- 目视检查截图：`tmp/azul_sintra/` 下的 layout-320 / 390 / 1024 / 1440、select-390、round-end-390、final-390、game-over-390、select-1024、keep-1024。

运行的检查：

- `python3 -m unittest tests.test_azul_sintra tests.test_hint_contract tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_game_dev_order tests.test_ai_metadata`：67 项通过，3 项跳过。
- `node --check` 三个脚本、`node scripts/smoke_load.cjs azul_sintra`、`git diff --check` 通过。
- `node tests/azul_sintra.browser.cjs`：71 / 71 通过。
- `python3 scripts/bgg_weight_scrape.py`：`azul_sintra` 为 2.0127，`static/room.js` 写 2.01。

## 8. 已知限制与未检查项

- 320×568 下市场与宫殿无法同屏，需要上下滚动；390×844 可以同屏。
- 玻璃片用自绘的颜色加形状区分，没有使用 emoji。
- 花纹条 16 面图案来自照片核对，不同印刷版本不一致，见 2.3。
- 无头 Chrome 在通过 DevTools 协议派发 Escape 之后不再响应触摸事件，lobby 页同样如此，与本游戏无关。因此手机端用关闭按钮验证，Escape 只在桌面端验证。
- `app.py` 的终局房间状态白名单追加了 `azul_sintra`：最后由机器人确认终局时，客户端需要收到房间状态才会放开 Play Again。
- 未在实体 iOS / Android 和 Windows 字体上验证，未运行依赖 Playwright 的公共浏览器测试。
