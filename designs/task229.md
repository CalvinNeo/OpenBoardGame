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
- 面板标题用 `GAME_ASSETS` 里的 `panelTitle`「💠 琉璃之光」，保证手机上 Reconnect、Hint、Help 同行不换行。
- 布局（手机）：状态栏 → 工厂与中央 → 行动条 → 宫殿 → 碎玻璃 → 对手与 Log。宽度不小于 1000px 时为两栏，左边是市场、对手和 Log，右边是行动条、宫殿和碎玻璃轨道。
- 玻璃片尺寸由脚本按实测空间计算（`applyLayout`）：
  + 手机上如果整局能放进一屏且玻璃片不小于 24px，就给面板加 `sintra-fit`，整页不滚动。
  + 放不下时退回普通滚动布局，并让宫殿完整落在首屏。首屏连 24px 都放不下时按宽度取，宫殿底部会超出首屏。
  + 桌面按首屏高度和右栏宽度取，上限 60px。
  + Room Control 停靠或收起时布局会变，所以用 `ResizeObserver` 重新测量。
- 行动条固定占一行：轮到你时提示先点颜色再点花纹条。选好目标后写明放几块、碎几块，Confirm 和 Cancel 原地确认。别人行动时显示上一步做了什么。右侧是 Reset glazier，同样原地确认。
- 对手在手机上收成一行标签，点开用 dock 面板看缩略宫殿，Log 也用 dock 面板打开。一屏有富余时对手标签里直接显示缩略宫殿。桌面保留卡片和可折叠的 Log。
- 回合小结、终局计分表和 B 面留片面板都可以用 View board 暂时收起。
- 玻璃片用颜色加形状区分（八角星、圆环、六辐轮、五点花、虚线圈），空格是浅色虚线格。状态栏、碎玻璃、Help 和 Explain 里用 emoji：布袋(🎒)、玻璃塔(🏛)、碎玻璃(💥)、五种颜色和万能格(✳️)。
- Hint（共享对话框）给出当前最值得做的三件事和理由。Help 为中英双语的标签页，共九页：基本、流程、拿片、放片、工匠、完成窗户、碎玻璃、终局、操作。完成窗户和终局计分用例子和表格说明。「流程」页配三张带编号的手机版截图，图上的编号对应图下的说明。Explain 覆盖所有板块和花纹条上的每一格。非交互元素在桌面端悬停、手机端点击显示说明。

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

### 7.2 前端重做（2026-12-14）

起因：用户指出前端没有完全遵守 DEV_GUIDE.md。审计发现的问题：手机端整页滚动、320 宽度 Reconnect 与 Help 换行、Log 默认折叠看不到别人做了什么、对手缩略宫殿占高度、缺少 emoji、320×568 市场与宫殿不同屏。

修改的文件：

- 重写：`static/games/azul_sintra.html`、`static/games/azul_sintra.js`、`static/games/azul_sintra.css`、`tests/azul_sintra.browser.cjs`。
- 接线：`static/game_assets.js`（脚本、样式、模板版本升到 2，标题改为「💠 琉璃之光」）、`static/index.html`（加载器版本 487 → 488）。
- 文档：本文件第 5、7、8 节。

检查的宽度与交互：

- 无头 Chrome，320×568、360×640、375×667、390×844（触摸），1024×768、1440×900（鼠标）。
- 布局：无整页横向滚动、宫殿在视口内、市场 / 宫殿 / 对手区互不重叠、玻璃片不小于 24px、标题单行、Reconnect / Hint / Help 同行、Explain 入口可见、控件文字不溢出、回合名不被截断。
- 手机一屏：360×640 及以上整局一屏不滚动。320×568 放不下整局，退回滚动布局，宫殿完整落在首屏。
- 390 触摸：点颜色选中且宫殿尺寸不变、点花纹条出现确认且文字不被截断、点空白取消、回合指示条提示、对手面板、Log 面板、Hint 中英切换、Help 标签页、Explain 模式、Reset glazier 原地确认、回合小结、终局计分表、View board。
- 320 触摸：完整走一步。
- 390 宽鼠标：两人局一屏有富余时显示对手缩略宫殿，Escape 关闭 Log 面板。
- 1024 鼠标：选色、确认、Cancel、悬停提示、Escape、完整碎玻璃轨道、对手卡片原地展开得分组成、Log 折叠、Hint / Help / Explain 与 Escape。
- 完整对局：A 面三人局 6 轮打到终局并由全员确认，行动条在别人行动时显示其操作。B 面两人局触发留片面板并保留所选玻璃片。
- 目视检查截图：`tmp/azul_sintra/` 下的 layout-320 / 360 / 375 / 390 / 1024 / 1440、layout-390-two-players、select-390、select-320、opponent-390、log-390、round-end-390、final-390、game-over-390、select-1024、keep-1024。

运行的检查：

- `python3 -m unittest tests.test_azul_sintra tests.test_hint_contract tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_game_dev_order tests.test_ai_metadata`：67 项通过，3 项跳过。
- `node --check` 三个脚本、`node scripts/smoke_load.cjs azul_sintra`、`git diff --check` 通过。
- `node tests/azul_sintra.browser.cjs`：122 / 122 通过。

### 7.3 Help 文案改写（2026-12-15）

起因：用户指出 Help 照着规则书翻译，句子又长又绕，看不懂。

修改的文件：

- `static/games/azul_sintra.js`（重写 `HELP` 的全部中英文案）、`static/games/azul_sintra.css`（Help 里的表格样式）、`tests/azul_sintra.browser.cjs`（逐个标签页检查）。
- 接线：`static/game_assets.js`（脚本和样式版本升到 3）、`static/index.html`（加载器版本 488 → 489）。
- 文档：本文件第 5、7、8 节。

改写方式：

- 每一页只讲一件事，句子拆短，先说做什么，再说为什么。
- 第一页「流程」先解释屏幕上各部分是什么，后面的页再讲规则。
- 完成窗户用第 4、5、6 扇窗户的例子算出 2 + 2 + 1 = 5 分。
- 碎玻璃轨道和终局计分改成表格。
- 术语第一次出现时就地解释，例如万能格和起始标记(1st)。

检查的宽度与交互：

- 390×844 触摸：打开 Help，逐个点过九个标签页，每页都有文字且没有横向滚动。
- 顺带修了验收脚本里一条靠运气的检查：B 面只有花纹条上出现两种颜色时才会问留哪一块，脚本现在会主动往多色花纹条上放，一局没遇到就换一局重试，最多四局。
- 目视检查截图：`tmp/azul_sintra/help-dialog-390.png`。

运行的检查：

- `python3 -m unittest tests.test_azul_sintra tests.test_hint_contract tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_game_dev_order tests.test_ai_metadata`：67 项通过，3 项跳过。其中 Help 契约检查双语、没有分号串联、emoji 跟在名字后的括号里、至少三个章节。
- `node --check`、`node scripts/smoke_load.cjs azul_sintra`、`git diff --check` 通过。
- `node tests/azul_sintra.browser.cjs`：123 / 123 通过。

### 7.4 Help 加入带编号的截图（2026-12-15）

起因：用户指出只靠文字指代「花纹条」「窗户」这些位置还是看不懂，要求把 UI 截下来并标出对应关系。

修改的文件：

- 新增：`scripts/gen_azul_sintra_help_figures.cjs`（生成脚本）、`static/games/azul_sintra_help_market.png`、`static/games/azul_sintra_help_palace.png`、`static/games/azul_sintra_help_players.png`。
- `static/games/azul_sintra.js`（「流程」页嵌入三张图和对应的编号说明）、`static/games/azul_sintra.css`（图片和说明的样式）、`tests/azul_sintra.browser.cjs`（检查三张图能加载且不超出对话框）。
- 接线：`static/game_assets.js`（脚本和样式版本升到 4）、`static/index.html`（加载器版本 489 → 491）。
- 文档：本文件第 5、7、8 节。

做法：

- 截图取自 390×844 的真实对局：市场一张、宫殿一张、屏幕最下面一行一张。
- 图上只有编号和描边，没有文字，中英文共用同一张图。编号对应 Help 里图下方的有序列表。
- 市场图标出状态栏、工厂、中央、行动条。宫殿图标出工匠、背面图案、花纹条、空格、已放的玻璃片、窗户、分值、装饰。最下面一行标出碎玻璃、对手、Log。
- 重新生成：`ROOM_TEST_URL=http://127.0.0.1:8791 node scripts/gen_azul_sintra_help_figures.cjs`，需要 Node 22+、Chrome 和运行中的服务。每次生成的牌局不同，图里的玻璃片会不一样。

检查的宽度与交互：

- 390×844 触摸：「流程」页的三张图都能加载，宽度不超出对话框，没有横向滚动。
- 目视检查：三张图与编号说明一一对应，编号没有互相遮挡。

运行的检查：

- `python3 -m unittest`（含 Help 契约）：67 项通过，3 项跳过。
- `node --check`、`node scripts/smoke_load.cjs azul_sintra`、`git diff --check` 通过。
- `node tests/azul_sintra.browser.cjs`：124 / 124 通过。

### 7.5 修复：别人回合里行动条被放大（2026-12-16）

现象：手机上轮到别人时，行动条变成三百多像素高，里面出现一个很大的玩家标记。自己的标记是黑色圆形，机器人的是紫色三角形。

原因：行动条里的玩家标记是行内元素，宽高不生效，里面的图形按 100% 撑满整条。状态栏和对手标签里的标记是弹性布局的子项，所以只有行动条出问题。

修复：`static/games/azul_sintra.css` 里把标记和工匠棋子设为行内块，行动条恢复成一行高。桌面端同样受影响，一并修好。样式版本升到 5，加载器版本 522 → 523。

回归检查：`tests/azul_sintra.browser.cjs` 在 390 和 1024 宽度下故意渲染一次「别人的回合」，检查行动条高度不超过 44px、图标不超过 20px。

## 8. 已知限制与未检查项

- 320×568 放不下整局：宫殿完整落在首屏（24px），对手一行和碎玻璃要向下滚动约 110px 才能看到。四人局在 320×568 下工厂占三行，宫殿底部的窗户和分值会超出首屏。
- 360×640 的三人局刚好一屏（24px）。更矮的窗口会退回滚动布局。
- 横屏手机没有单独设计，沿用单栏布局，需要滚动。
- 手机上 Explain 入口由 Room Control 停靠在顶部栏（放大镜图标），不在游戏标题栏里。
- 玻璃片本身用自绘的颜色加形状区分，没有用 emoji。emoji 只用在状态栏、碎玻璃、Help 和 Explain 的文字里。
- 花纹条 16 面图案来自照片核对，不同印刷版本不一致，见 2.3。
- 无头 Chrome 在通过 DevTools 协议派发 Escape 之后不再响应触摸事件，lobby 页同样如此，与本游戏无关。因此手机端用关闭按钮验证，Escape 只在桌面端和 390 宽的鼠标流程里验证。
- `app.py` 的终局房间状态白名单追加了 `azul_sintra`：最后由机器人确认终局时，客户端需要收到房间状态才会放开 Play Again。
- 未在实体 iOS / Android 和 Windows 字体上验证，未运行依赖 Playwright 的公共浏览器测试。
