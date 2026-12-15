# Task 214: 自然和弦 · Harmonies

## 范围与来源

- 游戏 ID `harmonies`，1–4 人，2024 年基础盒。不含 Pulse、Crescendo、促销卡或其他 DLC。
- 实现基础盒 32 张动物卡、120 枚板块、A/B 双面地图及单人规则。基础盒内的 10 张自然之灵属于可选进阶规则，不是 DLC，默认关闭。
- 出版社：<https://www.libellud.com/game/harmonies/>。
- 官方规则书：<https://cdn.svc.asmodee.net/production-libelludv2/uploads/2026/07/HARMONIES_Rules_EN_compressed-1.pdf>。
- 动物与自然之灵图案、数值交叉核对机械资料：<https://github.com/davidxmoody/harmonies-ai/blob/main/harmonies_ai/cards.py>、<https://github.com/nutki/harmonies-ai/blob/main/harminies.c>。仅录入机制事实，不复制外部实现或商业插画。
- BGG：<https://boardgamegeek.com/boardgame/414317/harmonies>。通过 `scripts/bgg_weight_scrape.py` 核验 `averageweight` 约 2.0118，游戏选择器显示 2.01。
- 配置、卡牌、板块数量与计分表保存在 `game/assets/harmonies/catalog.json`。无需外部模型或额外运行时依赖。

## 规则与状态机

- 同局使用相同地图面。A 面 23 格，B 面 25 格。多人市场五组板块和五张动物卡，单人为三组和三张。
- 每回合必须取同一组的三枚板块并逐枚放完。最多领取一张动物卡，可在取板块之前、两次放置之间或之后领取。放动物不限次数，允许穿插执行。
- 树干最多两层，树冠可放在零至两层树干上。岩石最多三层。红色建筑可单独放置，或放在单枚红色、树干或岩石上成为完整建筑。水域与田野不能堆叠。已有动物或自然之灵方块的落点永久禁止叠放。
- 每人最多四张未完成卡，未完成自然之灵占一个名额。完成卡释放名额，不允许弃掉已领取的卡。动物图案精确匹配地形与高度，允许六向旋转、不允许镜像。支持格可以共享、可以有其他方块，只有新方块落点必须空闲。支撑地形后续改变不撤回已放动物。
- 动物使用当前进度对应的累计分，不累加分数轨。树木与相邻其他山峰的山峰按一至三层得 1/3/7 分，孤山零分。每片至少两格田野得 5 分。完整建筑相邻格顶层至少三种颜色才得 5 分。
- A 面仅计最佳河流，使用水域图中两点间最短路的最大长度，分叉与闭环不绕路。长度 1–6 得 0/2/5/8/11/15 分，之后每格加 4。B 面每座岛 5 分，非水域空格也属于岛。
- 每位玩家第一回合先从私有两张自然之灵中选一张，不消耗领取动物卡机会。完成图案并放方块后激活，依据终局地图额外计分。未激活零分。
- 回合结束补市场。玩家剩余最多两格空位、或补板块时袋中不足，触发最后一轮，保证所有人回合数相同。动物牌库空不触发结束。总分同分比较动物方块数，不计自然之灵方块，再同分共享胜利。
- 每整轮进入 `round_review`，所有人点击 Next Round 才继续。终局进入 `final_review`，逐项列出地形、每张动物卡与自然之灵得分；全员 Confirm results 后才 `game_over` 并允许 Room Control 的 Play Again。
- 轮末及终局同时确认共用同一个决策修订号，只有最后确认推进阶段时递增，避免多人同按导致过期错误。普通行动严格验证 `step`、身份、阶段、字段和合法位置，拒绝时保持状态原子不变。
- 单人每回合移除未选的六枚板块，再补九枚。若本回合未领动物卡，可放完三枚后轮换一张市场卡，轮换后本回合不能再领卡。太阳门槛 40/70/90/110/130/140/150/160，A 面加一，无自然之灵加二，群组计分自然之灵加一，按数量或高度计分不加。

## 服务端、隐私与机器人

- 规则、计分、序列化与机器人集中在 `game/harmonies.py`。接入游戏注册、公开目录、标签、开发顺序、更新时间及战略 AI 标记。
- 公开视图只发公开地图、市场、已选卡和剩余数量，不发袋子、牌库顺序或随机种子。未选自然之灵只对所属玩家可见。返回对象与序列化对象深拷贝。
- 进行中存档不可公开下载或通过选座载入，避免泄漏未来抽取顺序与私有选择。服务器重启后，原玩家凭 `player_id` 与正确的 `reconnect_token` 恢复完整私有存档；恢复后继续机器人。
- 专用启发式机器人比较地形实际增分、未完成动物栖息地进度、建造潜力，并对三枚板块做连续贪心模拟。优先合法安置动物，能完成单人及 2/3/4 人对局，不读取袋子或牌库未来顺序。Select Game 显示 🤖。

## 前端与规范

- 游戏主体直接置于 Game 面板，地图优先。A 面平顶六角格，B 面转置为尖顶显示以利用手机纵向空间。全图自适应，无地图内部滚动或缩放，滑动正常滚动页面且不会误选。
- 开局配置仅在 Room Control 的 Room 区域显示，开局、切房、离房后隐藏。首页仅留空挂载点，脚本、样式和模板按需加载。脚本使用 IIFE，公开入口带 Harmonies 前缀。
- 取板块、领取卡、选自然之灵均原地确认。选手中板块或动物后在地图预览，再原地 Place/Settle；六向移动与双向旋转按钮紧邻地图。旋转保持几何中心并吸附最近六角格，金色方块只表示动物落点。
- 手机辅助卡牌可打开右下角 Habitats dock，选卡后收起，避免遮挡地图。玩家用颜色、形状和姓名区分，可切换查看公开地图。不使用 P1/P2。
- 共享双语 Help 按基本规则、回合、地形、动物、自然之灵、终局/单人分 Tab。Explain 包含当前卡图案和具体计分，禁用按钮也可解释，解释时不执行行动。对话框支持 Escape，空白或 Escape 取消本地选择。
- 非交互图标悬停或触摸显示说明，触摸提示三秒消失。Help/Reconnect 同行，日志默认折叠且限高。非游戏 UI 为英文。使用原创 CSS/SVG 与系统 Emoji，不使用商业 UI 素材。

## 修改文件

- 规则与数据：`game/harmonies.py`、`game/assets/harmonies/catalog.json`。
- 游戏界面：`static/games/harmonies.js`、`static/games/harmonies.html`、`static/games/harmonies.css`。
- 注册与目录：`game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`。
- 房间与资源集成：`app.py`、`static/app.js`、`static/game_assets.js`、`static/games/shared.js`、`static/index.html`、`static/room.js`。只加入 Harmonies 分支，保留这些文件中的并行改动。
- 回归与文档：`tests/test_harmonies.py`、`tests/harmonies.browser.cjs`、本文件。未修改根部 README，未创建分支或提交，未改其他游戏规则。
- Harmonies 的 JS/CSS 资源版本为 2，模板版本为 1，本轮首页资源清单版本更新至 382。保留其他任务对公共脚本和游戏资源的版本更新。

## 2026-12-02 验收记录

- macOS 真实 Chrome 无头浏览器检查 320、390、1024、1440px，手机使用触摸上下文。覆盖 A/B 地图、四人长姓名、等候、自然之灵私选、轮末、终局、卡牌 dock、放置预览及中英文 Help 各 Tab。逐档截图人工复核，主体突出，无整页横向滚动、非 dock 重叠或可见内容溢出，Help/Reconnect 不换行。
- `tests/harmonies.browser.cjs` 通过。实际 Socket.IO 两人建房、加入、Ready、Room 配置、Start、私选自然之灵、领卡、取三枚板块、逐枚预览确认、换手、刷新重连和全员 Next Round 屏障通过。另实际完成一局单人游戏，确认详细终局后才出现 Play Again，重开创建全新空地图，离房并切换 Cabo 后 Harmonies 配置、标题入口和回合提示样式均隐藏。
- 浏览器还验证双向六十度几何中心旋转、六次旋转复位、R/Shift+R、Escape 取消、手机滑动不误选、三秒提示、禁用按钮与具体卡牌 Explain 不发送行动、单人同时提供 Take card/Cycle、最终确认载荷。所有页面无 JavaScript 异常。
- `python3 -m unittest tests.test_harmonies tests.test_game_dev_order tests.test_game_updated_at tests.test_frontend_style_assets tests.test_help_contract tests.test_ai_metadata tests.test_room_session tests.test_game_picker_contract`：最终 150 项通过，其中 Harmonies 59 项。覆盖全部卡图案、堆叠与计分、同时确认、严格数值类型、原子拒绝、私有选择、存档/重连/错误凭证、种子隐藏、终局房间状态与 Bot 最后确认，以及单人和 2/3/4 人 Bot 完整对局。
- `python3 scripts/gen_dev_order.py`、受影响公共和游戏脚本的 `node --check`、`node scripts/smoke_load.cjs harmonies`、`git diff --check` 通过。BGG 权重抓取结果和所有临时日志、规则研究文件、截图仅位于忽略目录 `tmp/harmonies-reference/`、`tmp/harmonies-ui/`，不加入补丁。
- 共享逻辑改动已运行 `python3 -m unittest`：5460 项、15 项失败。失败分别为 Ark Nova 集成 5 项、地图产物 1 项，Bomb Busters 第 45 任务与组合数 4 项，Marrakech 缺标签 1 项，Halli Galli 翻牌/铃铛 4 项。均不涉及 Harmonies，本任务不修改这些无关实现。新增并发确认和隐私等用例在最终 150 项专项回归中另行复验。
- `tests/game_assets.browser.cjs` 未通过其首页白名单断言：它只允许 `shared.js`，而当前首页在本任务前已加载 `shared_help.js`、`shared_effects.js`。未放宽无关共享测试。Harmonies 专项实际验证首页不请求本游戏资源、空面板、进入房间按需加载、刷新重连及切换游戏。
- 本游戏所涉 DEV_GUIDE 布局、交互、文档、资源和本地验收要求已落实，无新增 UI 例外。由于上述共享检查未全绿，不宣称全仓库所有验收通过。未实测实体 iOS/Android、Windows 字体与安全区，未部署线上服务，也未覆盖其他游戏完整端到端流程。

## 2026-12-07 Hint 设计

- 在游戏标题栏 Help 问号左侧增加 `Hint`，窄屏继续压缩游戏标题，Hint、Help 与 Reconnect 保持同行。建议放在独立对话框内，不在主板增加长规则或行动区。支持中英文、Close、Escape 与点击遮罩关闭，关闭后恢复入口焦点。
- `getHarmoniesHints(view, language)` 是独立、确定性的只读评估器，只使用当前玩家收到的公开视图及本人私有自然之灵候选，不读取袋子、牌库顺序、种子或其他玩家的私选。模拟复制自己的地图，不改变原始状态，也不发送游戏行动。
- 先说明当前阶段与全部合法行动，再展示最多五条按优先级排列的具体建议及理由。覆盖大厅、旁观、他人回合、自然之灵必选、取板块、放板块、领取动物卡、安置动物、单人轮换、结束回合、轮末及终局确认。等待时使用玩家姓名，不把尚未轮到的行动当作可执行行动。
- 排序结合当前地形与已激活自然之灵的净增分、动物累计分的实际增量、栖息地图案与精确堆叠高度、卡位释放、空格和最后一轮时机。动物建议提示永久锁定落点的代价，允许支持格共享。A/B 地图分别使用列／行说明具体格位。
- 对市场每组三枚板块做连续贪心试放，给出一条可行的顺序与试算收益。领卡参考可达图案及至少还需的板块数，终局避免推荐超过剩余板块预算的卡。单人轮换明确新卡未知，且轮换后本回合不能再领卡。排序属于启发式建议，不保证最优或未来抽取。
- 打开期间收到新状态时更新建议，语言偏好与 Help 共用。断线或行动等待响应时显示提醒。打开 Hint 退出 Explain、关闭 Help；对话框内按键不旋转或取消背后的本地放置选择，切房或切换游戏时关闭并清理缓存。
- 本次仅扩展基础盒前端提示，不增加 DLC，不修改服务端规则、机器人、存档格式或依赖。

## 2026-12-07 Hint 修改与验收记录

- 修改文件：`static/games/harmonies_hints.js`、`static/games/harmonies.js`、`static/games/harmonies.html`、`static/games/harmonies.css`、`static/game_assets.js`、`static/index.html`、`tests/harmonies_hints.cjs`、`tests/harmonies.browser.cjs`、本文件。保留工作区其他任务的暂存和未暂存改动，未修改根部 README，未创建分支或提交。
- 资源继续按需加载，提示评估器作为主脚本的前置依赖。评估器版本 1、主脚本和 CSS 版本 3、模板版本 2，同步首页资源清单版本并保留其他任务的版本更新。未增加首页预加载游戏资源或修改公共样式。
- macOS Chrome 无头浏览器检查 320、390、1024、1440px，手机使用触摸上下文。自动检查 Hint 位于 Help 左侧且标题操作同行、对话框边界、无整页横向滚动、正文可滚动。四档中英文行动建议截图及窄屏等待、自然之灵截图已人工复核，标题栏固定、理由清晰，无新增重叠或溢出。截图位于忽略目录 `tmp/harmonies-ui/hint-*.png`。
- Hint 浏览器回归覆盖大厅、A/B 地图、他人回合、轮末、终局及私选自然之灵，中英文切换、Close、Escape、滚动、`aria-expanded`、打开期间状态刷新、从 Explain 打开，以及查看建议不发送行动。原有两人真实 Socket.IO 建房至换手、刷新重连和轮末屏障，以及单人完整对局、确认终局、Play Again 和切换 Cabo 流程全部通过。既有放置、旋转、触摸、Help 和 Explain 回归通过，无页面 JavaScript 异常。
- `node --test tests/harmonies_hints.cjs`：13 项全部通过，覆盖阶段、合法行动、动物实际增分、卡位、自然之灵、堆叠与锁定、三枚连续模拟、田野合并损失、两种地图、终局时机、单人轮换、只读隐私、双语排序与性能。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：16 项检查完成，2 项按既有条件跳过，无失败。`tests/harmonies.browser.cjs`、相关 JavaScript 的 `node --check`、`node scripts/smoke_load.cjs harmonies`、`git diff --check` 与暂存补丁空白检查通过。
- 本次为前端提示改动，未重复运行后端游戏逻辑或全仓库测试，不将旧记录中的共享测试失败视为本轮已修复。本次所涉 DEV_GUIDE 布局、交互、按需资源、设计记录和桌面／手机本地验收要求通过，无新增 UI 例外。未实测实体 iOS/Android、Windows 字体与安全区，未部署线上，也不宣称全仓库验收通过。

## 2026-12-08 Hint 迁移到共享组件

- Hint 改用共享 `window.obgCreateHint`（`gameId: "harmonies"`，`className: "harmonies-hint-dialog"` 保留原有宽度）。删除 `harmonies.html` 的 `harmoniesHintDialog` 弹窗与 Hint 按钮的 `aria-controls`，以及 `harmonies.js` 里的开关、关闭、语言按钮、`hintView` / `hintLanguage` / `hintModel` 状态和只用于重绘 Hint 的语言监听；`.harmonies-hint-dialog .obg-help-body` 继续承载正文样式。
- `render(language)` 用传入语言构建内容，不读取第二份语言来源。打开 Hint 会退出 Explain、关闭 Help 并隐藏提示；`render()` 调用 `hintWidget.refresh()`，换房 / 隐藏表头时 `hintWidget.close()`；bypass 用 `.obg-hint-dialog`，按键守卫用 `hintWidget.isOpen()`。
- 文案按“一眼能懂”重写：局势摘要改为两行短句，理由改为一个短句，去掉“启发式”等内部标签和规则复述，中英文各自自然表达；建议顺序、显示的数据与评估逻辑未改。`tests/harmonies_hints.cjs` 的 11 处文案断言随之更新。
- 验收：两个脚本 `node --check` 通过；`node tests/harmonies_hints.cjs` 13 项通过；`node tmp/hint_check.cjs harmonies 2` 42 项全部通过（期间一次运行因外部 Google Fonts 请求被中断为 41/42，随后 3 次重跑均 42/42）。`tests/harmonies.browser.cjs` 已按共享弹窗更新选择器但未运行；未运行 Python 测试，未实测实体 iOS/Android 与 Windows 字体。
- `static/game_assets.js` 中本游戏 scripts / styles / markup 的 `?v=` 由中央任务统一提升。

## 2026-12-15 Help 与 Hint 重做

- 依据当前 `DEV_GUIDE.md` 和 `designs/task40.md` 重写双语 Help。基本规则先用三句话说明胜负、回合和关键取舍，再分为回合、堆叠、地形得分、动物图案、自然之灵、结束、单人七章。操作用有先后顺序的列表说明，堆叠、地形、十种自然之灵和单人太阳改用表格，不再把多个机制挤成一段。保留 A/B 两种水域计分、累计动物分、卡位、锁定、同分、终局屏障及基础盒范围，不增加 DLC。
- Help 的回合和动物章节加入从本游戏手机版实际界面截取的市场、狐獴卡图，紧接说明解释 Meadow market、Animal trail、金色落点、高度数字和累计得分轨。图片带双语替代文字、响应式宽度和明确尺寸，以两倍像素密度生成，只使用项目原创 UI 与系统 Emoji，不使用商业素材。需要更新图片时，用 `HARMONIES_CAPTURE_HELP=1` 运行浏览器脚本。
- Hint 入口改为问号左侧的灯泡(💡)，保留英文可访问名称 `Hint`。继续使用共享 `obgCreateHint`，中英文与 Help 共用语言设置，首条标记“优先考虑”。保留最多五条基于当前局面的建议及理由，改正已经不能领卡时仍提示领卡、动物落点与支撑格混淆、把未来可能改变的自然之灵得分说成固定收益等文案。
- 建议落点不仅报格号，还给出 A 面从左数列再从上数位置、B 面从上数行再从左数位置。板块与动物建议附本人地图的只读示意，金边和数字标出目标，虚线标出动物图案的其他格。首条直接展开，其余落点图按需展开，避免手机上反复显示大图。切语言或收到新状态时保留展开状态，关闭 Hint 不改变背后的摆放选择。
- 本次修改文件：`static/games/harmonies.js`、`static/games/harmonies_hints.js`、`static/games/harmonies.html`、`static/games/harmonies.css`、`static/assets/harmonies/help-market.png`、`static/assets/harmonies/help-card.png`、`static/game_assets.js`、`static/index.html`、`tests/harmonies.browser.cjs`、`tests/harmonies_hints.cjs`、本文件。资源版本提升为提示脚本 3、主脚本和 CSS 5、模板 4，图片版本 1，同步首页资源清单版本并保留并行任务的版本更新。未修改共享组件、公共样式、后端规则或机器人，未创建分支、提交或部署。

### 2026-12-15 验收记录

- macOS Chrome 无头浏览器使用触摸上下文和两倍像素密度检查 320、390、1024、1440px，另有桌面上下文真实双人交互。逐档人工复核 Help 与 Hint 截图，额外复核窄屏展开落点图、A/B 地图和两种语言。未发现整页横向滚动、文本溢出或控件重叠，Hint / Help / Reconnect 保持同行。标题、语言、Close 与章节标签不跟随正文滚动，窄屏标签分两行，正文独立滚动。截图和测试运行数据位于忽略目录 `tmp/harmonies-help-refresh/`，仅上述两张界面配图加入资源目录。
- `tests/harmonies.browser.cjs` 通过。覆盖八个 Help 标签、中英文、表头与章节位置固定、表格语义、十种自然之灵、图片解码和替代文字、Hint 灯泡、全部状态、合法落点示意、展开状态保持、滚动、语言共用、Close / Escape、从 Explain 打开、对话框中按键不改变放置预览、建议只读及打开期间状态更新。原有真实两人建房至换手、刷新重连与全员 Next Round，以及单人完整对局、终局确认、Play Again、切换 Cabo 流程全部通过，无页面 JavaScript 异常。
- `node --test tests/harmonies_hints.cjs`：15 项全部通过，新增用例验证领卡次数用完后的阶段摘要，以及 A/B 两种坐标中列／行内位置。既有合法行动、计分、三枚板块模拟、隐私、只读、双语和性能用例通过。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：16 项检查完成，无失败，3 项为其他游戏默认 Explain 属性的既有跳过。共享 Hint 契约限定 `harmonies` 的 5 项检查全部通过。相关 JavaScript 的 `node --check`、`node scripts/smoke_load.cjs harmonies`、`git diff --check` 和暂存补丁空白检查通过。
- 同时运行三组共享契约时，后一次 `tests.test_hint_contract` 在并行修改的 `forest_shuffle` 上有 2 项失败，原因是它已有 Hint 按钮但主脚本尚未声明共享 Hint 组件及配置。本任务未改该游戏，也未放宽测试。自然和弦的专项验收通过，但共享检查并非全绿，不宣称全仓库或全部 DEV_GUIDE 验收已完成。
- 未实测实体 iOS / Android、Windows 字体与安全区。前端改动未运行后端游戏逻辑或全量测试，也未覆盖其他游戏完整流程，无新增本游戏 UI 例外。
