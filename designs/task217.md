# Task 217: 瘟疫危机（Pandemic）

## 概述

- 2–4 人合作桌游，按基础版（第二版）规则实现：48 座城市、4 种疾病、7 个角色、5 张事件牌、6 张瘟疫牌。
- 共同目标：研发出 4 种解药。失败条件：爆发达到 8 次、某种颜色的方块用完、该抽牌时玩家牌堆不足 2 张。
- Select Game 中标记 🤖（`game/ai_metadata.py`），标签为 cooperative / euro（`game/tags.py`）。
- BGG averageweight 2.39：`scripts/bgg_weight_scrape.py` 抓取 2.3925，写入 `static/room.js` 的 `GAME_WEIGHT`。

## 文件与数据

| 文件 | 说明 |
| --- | --- |
| `game/assets/pandemic/board.json` | 手写规则数据：城市（含经纬度、颜色、中英文名）、93 条连接、角色、事件牌 |
| `game/assets/pandemic/layout.json` | 生成物：投影后的城市坐标、连接几何、陆地轮廓 |
| `scripts/gen_pandemic_map.py` | 由 `board.json` 与 Natural Earth 1:110m 陆地（公有领域）生成 `layout.json` 和 `static/games/pandemic_world.js` |
| `static/games/pandemic_world.js` | 浏览器端静态数据（版图几何、城市、连接、角色、事件），在主脚本之前加载 |
| `game/pandemic.py` | 全部规则与机器人 |
| `tests/test_pandemic.py` | 后端测试（67 项） |
| `tests/pandemic.browser.cjs`、`tests/pandemic_fixtures.py` | 浏览器验收与固定局面 |
| `scripts/gen_pandemic_help_figures.cjs` | 生成 Help 里的操作流程配图（需要本地服务器和 Chrome） |
| `static/games/pandemic_help_*.png` | Help 各章节引用的 14 张带红框的界面截图 |
| `static/games/pandemic.html` / `.js` / `.css` | 界面模板、逻辑、样式 |

连接表用两份独立来源交叉验证：一份第三方数字化的邻接表，以及一份按城市列出的度数表。两者只在「米兰—圣彼得堡」上不一致，度数表与规则书都不含这条连接，最终未收录。

## 规则实现

### 开局

- 9 座初始感染城市：3 座各 3 个方块、3 座各 2 个、3 座各 1 个，对应感染牌进入感染弃牌堆。
- 起手牌：2 人 4 张、3 人 3 张、4 人 2 张城市牌。发到事件牌时保留并补抽一张城市牌。
- 研究站：亚特兰大 1 座，另在起手城市牌对应的城市放 2 人 3 座、3 人 2 座、4 人 1 座。
- 玩家牌堆按瘟疫牌数量均分成几堆，每堆洗入 1 张瘟疫牌，最小的一堆在最上面。
- 角色随机分配且不重复。首位玩家按座位顺序。

### 回合流程

1. 行动阶段：4 个行动。
2. 抽 2 张玩家牌，抽到瘟疫牌立即结算。
3. 手牌超过 7 张时弃牌或打出事件牌，直到剩 7 张。
4. 感染阶段：按感染率从牌堆顶翻牌感染。
5. 回合回顾：暂停，所有玩家点击 Next Round 后才轮到下一位。

### 行动

- 移动：乘车或渡船、直飞（弃目的地牌）、包机（弃所在城市牌）、穿梭航班（两座研究站之间）。
- 治疗：移除 1 个方块，疾病已治愈时移除该颜色全部方块。某种已治愈疾病在版图上没有方块时即根除。
- 建造研究站：弃掉所在城市的牌。6 座都用完时，从版图上搬一座过来。
- 分享知识：与同城队友交换城市牌，接收方超过 7 张时立即弃牌。
- 研发解药：在研究站弃 5 张同色城市牌（科学家 4 张）。第 4 种解药研发成功时立即获胜。

### 感染、爆发与瘟疫

- 感染：放 1 个感染牌颜色的方块。已有 3 个同色方块时改为爆发，向所有相连城市各放 1 个爆发颜色的方块；可跨颜色区域，并可连锁。同一次连锁中每座城市只爆发一次。城市按颜色分别计数，治疗每次选择一种疾病，医务兵与根除也按颜色判断。旧存档的单一计数恢复为城市原色。
- 瘟疫三步：感染率前进一格；从感染牌堆底抽 1 张牌，尝试放 3 个该牌颜色的方块（已有同色方块则补到 3 个并爆发）；感染弃牌堆洗好放回牌堆顶，不再额外抽牌感染。
- 感染率轨道为 2、2、2、3、3、4、4。

### 事件牌

- 空运、预测、政府拨款、宁静一夜、韧性人群。持有者可在任意玩家的行动阶段或弃牌阶段打出，包括别人的回合。
- 预测分两步：先公开感染牌堆顶 6 张牌，再由持有者提交顺序。

### 角色

医务兵、科学家、研究员、调度员、运营专家、检疫专家、应急规划师，能力按规则书实现。调度员移动其他棋子时，航班用他自己的手牌支付。

### 胜负与结算

- 胜负出现后进入结算面板，列出回合数、爆发数、解药数以及每位玩家的治疗、研发、建站、航班、分享、事件数。全体确认后才结束，可重新开始。

## 与官方规则的取舍

- **提前结束回合**：规则要求用满 4 个行动。本实现提供 End Turn 放弃剩余行动，避免无意义地来回移动。
- **手牌公开**：规则里入门难度公开、标准与英雄难度默认保密。本实现统一公开，便于协作讨论。
- **事件时机**：抽牌与感染由服务端一次结算，事件牌不能插入瘟疫结算过程。预测排列期间其他玩家不能行动。
- **感染牌堆抽空**：把感染弃牌堆洗成新牌堆。规则书没有明确这一情形，按常见处理。
- **分享知识后超限**：按官方勘误，接收方立即弃牌，而不是等到自己抽牌时。
- **应急规划师取牌**：计 1 个行动，存放在角色卡上的事件牌不计入手牌上限，打出后移出游戏。

## 机器人

`game/pandemic.py` 内置一个贪心评估机器人，只看公开信息：

- 目标优先级：能研发解药时先研发；与队友会合交换关键牌；治疗 3 个方块的城市和感染弃牌堆里的高危城市；其余时间向最近的高危城市或会合点移动。
- 弃牌时保留自己最大的同色牌组、队友接近集齐的颜色，以及会合计划需要的牌。
- 事件牌只在自己的回合打出，规则简单固定。

实测强度（全机器人对局，每种配置 40 局）：

| 配置 | 获胜 | 平均回合 | 平均解药 |
| --- | --- | --- | --- |
| 2 人，4 张瘟疫牌 | 5 局（12.5%） | 19.1 | 2.1 |
| 2 人，5 张瘟疫牌 | 0 局 | 14.7 | 1.5 |
| 3 人，5 张瘟疫牌 | 0 局 | 14.6 | 0.8 |
| 4 人，4 张瘟疫牌 | 0 局 | 19.2 | 0.7 |

结论：机器人能稳定完成对局、协助治疗和收集牌，但独立获胜率低，主要适合作为真人队友的辅助。

## 前端

- 主体是世界地图 SVG：城市圆点按疾病颜色着色，右上方小方块是感染程度，左侧小房子是研究站，名称下方是棋子。跨太平洋的三条连接画成绕版图边缘的虚线。
- 顶部状态条：当前行动者与剩余行动、爆发计数、感染率轨道、四种解药状态与方块库存、两个牌堆张数、End Turn。
- 底部三栏：手牌、小队、日志。手机端折叠为页签，并可整体收起。
- 点击城市弹出该城市当前可用的行动，确认即发送。调度员在小队栏选择要移动的棋子。
- 需要选牌的操作（研发解药、运营专家航班、弃牌）在手牌区原地选牌并确认。
- 地图支持加号、减号、Fit、1:1、滚轮和双指缩放。手机端默认以可读的缩放居中到当前行动者。
- 难度（瘟疫牌数量）在 Room 的配置卡里选择，开局后隐藏。
- Help 与 Explain 使用共享模块，中英可切换。Help 有专门的「研究站」章节，讲清用途、建造方式、6 座上限与搬站、政府拨款。
- Explain 覆盖研究站相关元素：地图上的研究站图标、顶部状态条的研究站数量，以及建站、穿梭航班、研发解药、政府拨款和搬站选择。
- Help 讲操作流程的地方配有界面截图：红框和编号标出位置，下面是有序图例。共 14 张，覆盖结束回合、回合回顾、弃牌、移动、治疗、研发解药、建造研究站、打出事件牌、调度员选棋子、读懂地图、缩放、Hint 和手机端页签。截图本身不带文字，中英共用。
- Hint 按钮(💡)在问号左边。它按当前局势列出你现在可以做的事，按优先级排序并说明理由，下方附局势要点（爆发与感染率、下一张瘟疫牌的时间、感染弃牌堆里的高危城市）。关闭面板后最优先的一条留在提示条里。点击带 Show 的条目可以跳到对应城市、事件牌或回顾面板。
- 提示由后端的 `PandemicGame.get_hint` 计算并随视图下发，只使用公开信息（洗乱牌堆顺序不会改变提示）。不是自己回合时，提示条显示当前行动者的前两条建议，以及自己手里值得打出的事件牌。

## 测试与验收记录

### 运行过的检查

- `python -m unittest tests.test_pandemic`：67 项通过。
- `python -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_game_dev_order tests.test_ai_metadata tests.test_game_updated_at tests.test_game_catalog tests.test_game_picker_contract`：pandemic 相关项通过。
- `node --check`：pandemic.js、pandemic_world.js、shared.js、room.js、app.js、game_assets.js、tests/pandemic.browser.cjs。
- `python -m unittest tests.test_help_contract tests.test_hint_contract`：通过。
- `node tests/help_layout.browser.cjs pandemic`：通过（128 个状态，0 失败）。
- `node scripts/gen_pandemic_help_figures.cjs`：14 张配图生成成功。
- `node scripts/smoke_load.cjs pandemic`：LOAD_OK。
- `node tests/pandemic.browser.cjs`（本地服务器，Chrome 无头）：通过。

### 浏览器验收内容

- 真实流程：两人建房与加入、Room 配置卡选择难度并随 Start 发送、乘车、End Turn、回合回顾、双方 Next Round、缩放按钮、Help 与 Escape、Explain 模式点击不触发原功能。
- 固定局面：开局、4 人中局、回合回顾、弃牌、预测排列、胜利结算、失败结算。
- Hint：按钮位于问号左边，面板列出带理由的排序建议和局势要点，可收起为提示条并可隐藏，点击条目跳到对应城市并打开城市菜单。
- Help 配图：六个带操作流程的页签各至少有一张图，14 张全部加载。
- 宽度 320、390、1024、1440：检查元素不超出视口、容器无横向溢出、关键容器内子元素不重叠、Help 与 Reconnect 同一行、页面无横向滚动。手机端页面高度与视口一致，无整页滚动。
- 截图人工查看：桌面与手机端的开局、中局、城市菜单、结算面板。

### 未检查或例外

- 实体 iOS / Android 设备、Windows 字体、Safari 与 Firefox 未实测。
- 浏览器验收使用默认中文，英文界面（含 Hint 和 Help 图例的英文文案）只做了代码路径检查，没有逐张看截图。
- 双指缩放、拖动平移、刷新重连、机器人在浏览器中的表现未在自动化里覆盖。
- 没有通过界面完整打到终局，终局面板使用固定局面验证。
- 仓库既有问题：`tests.test_game_tags` 因 marrakech 缺少标签映射而失败，`tests.test_help_contract` 中并行开发的 cv_life 有一项失败，均与本游戏无关，未作修改。

## 已知限制

## 2026-12-09 Hint 迁移到共享对话框

- Hint 改用 `window.obgCreateHint`（`hintWidget`），提示条 `#pandemicHintDock` 保持不变。删除 `pandemic.html` 的 `<dialog id="pandemicHint">` 以及脚本里的 `renderHintDialog()` / `openHint()` / `showHintExplanation()` / 对话框 keydown；`#pandemicHintClose`（“View board · 查看版图”）只做关闭，已随对话框一起删除，共享组件的 Close 承担同样作用。
- `render(lang)` 用 `lang` 参数渲染（`hintText(value, lang)`），Explain 模式下打开时用 `hintExplaining` 模式位显示 Hint 的说明文字；条目的 Show 跳转移到 `onClick`，键盘 Enter / Space 改为 document 级监听 `.obg-hint-dialog [data-pd-hint]`；`onOpen` 退出 Explain、关闭 Help、隐藏 tooltip 并刷新提示条；状态变化时 `renderHint()` 调用 `refresh()`。Explain 的 bypass 增加 `.obg-hint-dialog`。
- 提示文案在 `game/pandemic.py` 按简短直白重写（只改措辞，不改评分、排序与动作）：每条建议 = 一句要做什么 + 最多一句理由，局势要点最多 3 条。
- 验证：`python3 -m unittest tests.test_pandemic` 63 项通过（含 8 项提示测试）；`node --check static/games/pandemic.js` 通过；`node tmp/hint_check.cjs pandemic 2` 42/42 通过。
- 未检查：浏览器验收时服务器仍加载改写前的 `game/pandemic.py`，42/42 只验证了共享对话框迁移，新文案仅由单元测试覆盖，重启服务器后需重跑；Explain 模式下点 Hint 按钮的路径被 Explain 的捕获阶段拦截，`hintExplaining` 模式位可能不可达；`tests/pandemic.browser.cjs` 已改为新选择器并重跑通过（Help 正文定位器排除 `.obg-hint-dialog`）；实体 iOS / Android、Windows 字体未实测。`static/game_assets.js` 的 pandemic 脚本 / 样式 / 模板版本需中枢统一升级。

## 2026-12-15 Help 操作流程配图

- Help 讲操作流程的地方现在配界面截图：红框和编号标出位置，下面是有序图例。共 14 张，分布在回合、行动、角色、事件牌、研究站、读懂地图六个页签。
- 截图由 `scripts/gen_pandemic_help_figures.cjs` 生成，写入 `static/games/pandemic_help_*.png`。脚本在真实页面上画红框后截图，固定局面是 `tests/pandemic_fixtures.py` 的 `tour` 和 `tour_build`。
- 图例文案在 `static/games/pandemic.js` 的 `FLOWS`，中英各一份，截图本身不带文字。
- 验证：`node tests/help_layout.browser.cjs pandemic` 通过，`node tests/pandemic.browser.cjs` 通过（含 14 张图全部加载的检查），`python3 -m unittest tests.test_help_contract tests.test_hint_contract` 通过。
- 未检查：英文图例没有逐张看截图。界面改动后需要重新运行生成脚本。

## 已知限制

- 机器人独立获胜率低，见上表。
- 版图是等距圆柱投影并对拥挤区域做了手工位移，不是严格地理坐标。
- 只实现基础版，不含任何扩展。
