# Task 201：拉密 / Rummikub

## 范围与规则

- 2–4 人，106 张牌。红、蓝、橙、黑各有两套 1–13，另有两张百搭牌。
- 每人 14 张，首轮按座位开始，后续轮换起始座位。支持 1–8 轮，默认单轮。
- 合法组为不同颜色的 3–4 张同数牌，或同色 3–13 张连续数字。1 只能作最小值。
- 首次出牌完全来自手牌，点数至少 30，百搭牌按代表数字计分。
- 破冰当回合不允许借用、延长或重排桌面。之后可以自由拆分、合并、重排合法组。
- 每次提交至少出一张手牌，全部原桌面牌必须留在桌面，不允许重复或使用对手牌。
- 不能出牌时摸一张并结束，不允许本回合打出新摸的牌。牌池为空可以 Pass。
- 牌池为空且全员连续 Pass 时堵局，任何成功出牌重置连续 Pass 数。

## 百搭牌版本选择

开局前在 Room Control 的 Room 配置中选择 `joker_rule`，默认 `classic`，开始后不可修改。
旧存档没有此字段时继续采用经典替换，公开视图通过独立的 `joker_rule` 字段告知当前规则。

- `classic` / Classic replacement：保留原组所有实体牌、且百搭牌含义不变时，可以延长该组。
  取出桌面百搭牌时，必须用它代表的实体牌补回原组，原组其余实体牌保持在一起，
  百搭牌立即与至少两张本回合手牌形成合法新组。四张同数组不能直接抽取百搭牌。
  替换牌可以来自手牌或合法重排的桌面，同数组的百搭牌颜色由服务器枚举合法解释。
- `free` / Free rearrangement：破冰后可自由移动桌面百搭牌并改变代表值，
  不要求实体牌替换、保留原组或搭配至少两张手牌。
- 两种规则都必须保留全部原桌面牌、最终各组合法、至少打出一张手牌，
  都不能将桌面百搭牌退回手牌，也不能在破冰回合借用桌面牌。

## 回合、试摆与计分

- `preview` 公开试摆，同时检查牌权、重复、原桌面完整性和破冰限制，但允许未完成牌组。
- `commit` 原子检查所有牌组、30 点门槛和百搭牌约束，失败不会更改正式状态。
- `reset` 恢复正式桌面，`draw` 同样撤销试摆。试摆不会消耗回合。
- `turn` 单调增长，拒绝上一回合的迟到行动，避免重复摸牌或提交。
- 手里出完者获胜。输家扣剩余牌面和，百搭牌每张 30，赢家获得所有输家扣分。
- 堵局最低手牌点数者胜，输家扣与最低值的差额，由并列赢家均分。
  不可整除部分按座位顺序分配，保证零和。
- 每轮结束公开手牌和分数。非最终轮停在 `round_review`，所有玩家点 Next Round 才开始。
  机器人按同样准备流程自动确认。最终轮保持结算，使用共享 Reopen 另开比赛。
- 无回合倒计时，不实现实体版超时罚三张的限时变体。Help 明确说明。

## 前端与 DEV_GUIDE.md

- 主体直接放在共享 Game 中，不嵌套第二个游戏外框。
- 原创 CSS 牌面、四色加四种形状辅助辨色，无商业 UI 素材，无外部图片依赖。
- 点选牌后在 New meld 或对应牌组的 Add 按钮完成操作，支持拆组、移组、退回本回合手牌。
- Undo 撤销一步，Reset 撤销本回合。点击空白和 Escape 取消选择，无 Clear Selection。
- 不采用拖动或平移，不存在地图缩放和旋转操作。指针移动超过 10px 不触发点选，取消手势不误触。
- 牌组可在容器内换行，禁止页面级横向滚动。桌面自然展开，只随页面滚动，不再内部限高或滑动。
- 对局中本人手牌固定 dock 在视口底部，随游戏面板宽度对齐，保留安全区和等高页面底部空间。
  长手牌在 dock 内换行、限高滚动，选牌和服务器更新保留牌架滚动位置。
  小按钮与手牌一起固定，Add 留在对应牌组旁。结算时恢复普通流，观众不显示手牌 dock，切换游戏时清理。
- 牌架默认展开，Hide rack 将手牌、排序和回合按钮收为窄条，Show rack 重新打开。
  折叠不改变选择、试摆、行动或牌架滚动位置，同一房间状态更新不会强制展开。
- Table 使用紧凑间距，桌面牌为桌面端 32×44px、手机端 28×40px。
  手牌仍为桌面端 43×58px、手机端 38×53px，保留可点击性。当前百搭牌规则只读展示。
- 次要日志默认折叠，展开后独立限高滚动。试摆实时同步给等待中的玩家。
- 双语分章节 Help 使用共享组件，Explain 支持禁用按钮、Escape 和不触发真实操作。
- 无交互的牌池、玩家信息支持桌面 hover 和移动端三秒浮动提示。
- 非游戏 UI 全英文。Help/Reconnect 保持共享头部的一行布局，Explain 由共享 RC 自动迁入 dock。
- 资源通过 GAME_ASSETS 懒加载，模板先于脚本插入。初始化同步当前房间和最后游戏状态。
- 不改根 README，不改变其他游戏的逻辑。

## AI（嵌入规则模块）

- 仅使用自己的手牌、公共桌面、破冰状态、对手手牌张数及剩余牌池张数，
  不读取对手牌面、牌池内容或顺序，不进行隐藏信息采样。
- 保留旧版“先延长、再搜索手牌组”的合法结果作保底，优先最大化本回合打出的手牌数，
  因而同一局面新策略不会比旧策略少出牌。该保证不等同于长期胜率保证。
- 将同色同数字的重复实体压缩为计数，两个百搭牌保持独立身份，枚举同数组和连续顺子。
  即使实体牌齐全也枚举主动使用百搭牌的候选，避免漏掉多组间重新分配的机会。
  同组存在多种百搭牌解释时保留最高合法点数，首次出牌仍须来自手牌且达到 30 点。
- 破冰后使用有界多重集覆盖搜索重组整个桌面：必须保留全部原桌面牌，手牌可选，
  支持拆长顺子、借四张同数组中的牌组成新顺子，以及避免贪心延长破坏完整手牌组。
  以可行候选最少的必选牌优先分支，使用位掩码、状态去重与实体牌桌面优先分配。
- 每次覆盖搜索最多 6000 个节点、默认 80000 次候选检查；旧保底手牌搜索最多 4000 个节点。
  所有改进均经过与真人相同的 `validate_table` 校验，耗尽预算继续使用已找到的合法结果。
- 经典模式下原桌面的百搭牌组作为整体保留，可在不改变百搭牌解释的前提下延长。
  另外枚举以手牌实体替换桌面百搭牌、立即与至少两张手牌成组的方案，
  保留原组其他实体；取评分最高的四个方案继续覆盖搜索，各最多 20000 次候选检查。
- 自由模式下百搭牌直接参与整桌覆盖搜索，无需锁定原组或生成替换方案。
- 出牌张数相同时，兼顾减少剩余扣分与保留同数异色、同色相邻／隔一数字的潜力组合。
  当对手剩余不超过三张或牌池接近耗尽时，提高扣分权重；手牌百搭牌按 30 点计算风险。
- 无合法出牌时摸牌／牌池空时 Pass，轮末仍按共享流程确认 Next Round。
- 搜索有预算，不承诺全局最优；经典模式暂不搜索从其他桌面组借实体牌替换百搭牌、
  同回合连续取回两个百搭牌等完整组合，也不做多回合对手预测。
- 无额外模型、服务或依赖。保留 AI 目录中的 `rummikub` 和 Select Game 机器人标记。

## 存档与隐私

- 序列化深拷贝，JSON round-trip 保留牌池顺序、试摆、回合、分数和下一轮洗牌种子。
- 反序列化校验版本、玩家、阶段、回合、配置、106 张牌守恒、正式牌组与试摆归属。
- 公共视图只提供本人手牌、对手张数、公共桌面、公开试摆、日志及结算。
- 不发送牌池内容、洗牌种子、原始玩家元数据或对手手牌。观众无可用操作。
- 按用户要求，不增加存档加密、下载限制或其他存档保护，沿用共享存档流程。

## BGG

- https://boardgamegeek.com/boardgame/811/rummikub
- 已通过 `scripts/bgg_weight_scrape.py` 的动态数据接口查询：averageweight = 1.7069，显示 1.71。
- 2026-11-22 查询。无额外模型或翻译依赖。

## 验证记录

### 文件范围

- 新增 `game/rummikub.py`，`static/games/rummikub.js`、`.html`、`.css`。
- 新增 `tests/test_rummikub.py`、`tests/test_rummikub_room.py`、`tests/rummikub.browser.cjs`。
- 新增本设计 `designs/task201.md`。
- 集成 `game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、`game/tags.py`。
- 元数据 `game/dev_order.json`、`game/updated_at.json`。
- 前端接入 `static/app.js`、`static/game_assets.js`、`static/index.html`、`static/room.js`、`static/games/shared.js`。
- BGG 映射 `scripts/bgg_weight_scrape.py`。没有修改 `app.py` 或根 README。
- 保留工作区原有的骰子街、其他设计和测试改动，以及用户后来修改的 DEV_GUIDE.md。

### 已通过

- 107 项规则、房间、共享房间会话、样式、Help、AI 元数据、游戏选择、开发顺序及更新时间测试。
  命令：`python3 -m unittest tests.test_rummikub tests.test_rummikub_room tests.test_frontend_style_assets tests.test_help_contract tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata tests.test_game_picker_contract tests.test_room_session`。
- 规则包括 2/3/4 人机器人完整两轮对局、牌守恒、30 点破冰、重复牌、顺子边界、百搭牌替换、
  堵局、零和计分、全员 Next Round、存档 JSON 往返、越权和迟到行动的原子拒绝。
- `node --check` 检查新游戏脚本及改动的 shared/app/room 脚本。
- `node scripts/smoke_load.cjs rummikub` 输出 LOAD_OK。
- 运行 BGG 权重脚本并取到 1.7069，前端显示 1.71。
- `tests/rummikub.browser.cjs` 在本机 Chrome/Playwright 通过 320、390、1024、1440px，
  各宽度覆盖开局、重排、13 张长顺子、54 张长手牌、超长姓名、结算、终局和观众视图。
- 检查无页面级横向溢出、牌面不越界、Help/Reconnect 同行，并人工查看各宽度截图。
- 浏览器交互覆盖双语 Help 与章节、Explain 与禁用按钮不执行行动、Escape、选牌、点击空白取消、
  New meld、Add、To rack、Undo、Reset turn、提交、Next Round、触摸滚动不选牌、滚动位置保留。
- 测试牌池和玩家信息的点击提示、最新提示替换、三秒关闭，桌面用原生 title 提供 hover 说明。
- 双浏览器真实房间验证懒加载、轮数配置、准备开局、本人手牌私有、试摆广播、刷新重连恢复试摆、
  撤销试摆、摸牌轮转、实际 30 点破冰提交，以及人类/机器人轮流行动。
- 截图与运行日志只保留在忽略目录 `tmp/rummikub-ui/`，不加入补丁。
- `git diff --check HEAD` 通过。

### 既有失败与验收边界

- 共享 `tests/game_assets.browser.cjs` 在首屏资源断言失败：测试只允许 shared.js，
  但现有首页还引用 shared_help.js 与 shared_effects.js。拉密专属懒加载、真实房间流程已独立验证。
- `tests.test_game_tags` 有一个既有失败：`marrakech` 未列入标签目录，与拉密标签无关。
- 完整回归的 fail-fast 复查运行 288 项，在 Ark Nova 集成的旧源码断言失败：
  `test_action_composer_explains_why_submit_is_disabled` 期待 room.js 包含已经提取走的 Ark Nova 代码。
- 全量 `python3 -m unittest discover` 已结束：4969 项，15 个失败，耗时 755 秒。
  失败分布为 Ark Nova 集成 5、Ark Nova 地图产物 1、Bomb Busters 任务 45 及其汇总 4、
  Marrakech 标签缺失 1、Halli Galli 等待/抢铃 4。拉密测试全部通过，未改动这些失败模块。
- 未在实体 iOS Safari、Windows 或真实移动设备上运行，只完成 Chrome 的移动视口与触摸模拟。
- 规则选择经典替换百搭牌、无回合限时模式，已在中英文 Help 明示，未实现其他版本变体。
- 本游戏的前端要求和目标宽度检查通过，但共享回归仍有失败，因此不宣称全仓验收完全通过。

## 2026-11-23：底部手牌 Dock 与小按钮

- 按用户要求取消主牌桌内部滚动，不增加拖动或缩放。主板随内容自然展开，浏览器负责页面滚动。
- 手牌区对齐游戏主体宽度并固定到底部，New meld、To rack、Undo、Reset、End turn、Draw 同行排列。
  操作、排序和 Add 按钮统一为 24px 高、11px 字号，320px 下六个操作按钮仍保持一行。
- Dock 使用 ResizeObserver 同步实际高度和宽度，在页面底部预留等高空间，最后一组牌和日志可以滚到 dock 上方。
- 手牌过多时只在底部牌架内部滚动，保留滚动/点击区分和选牌后的滚动位置，不限制主桌面高度。
- 大厅、观众、轮末、终局及游戏切换不保留固定牌架，Help/Explain 仍使用原有共享组件与 RC 入口。
- 双语 Help 更新底部操作方式，Draw 的 Explain 明确它会摸牌并立即结束回合。

### 本次变更文件

- `static/games/rummikub.css`：解除桌面限高滚动、底部 dock、底部安全区、紧凑按钮。
- `static/games/rummikub.html`：移动回合按钮到手牌 dock 内，并压缩按钮文案。
- `static/games/rummikub.js`：dock 布局同步、生命周期清理、状态与帮助文案。
- `static/game_assets.js`、`static/index.html`：拉密三项资源 v3 与首页加载器 v321。
- `tests/rummikub.browser.cjs`：新增 dock 固定、主板无内滚动、底部空间、按钮尺寸与一行布局的回归。
- `designs/task201.md`：本次设计与验收记录。未改后端规则，未修改用户同时编辑的 DEV_GUIDE.md。

### 本次验收

- Chrome/Playwright 在 320、390、1024、1440px 全部通过并人工查看截图。
- 覆盖四种宽度的开局、重排、长桌面、54 张手牌、长姓名、观众、结算、终局。
- 验证主桌面无内部滚动，滚轮操作滚动页面，手牌始终贴底，操作按钮全部不超过 24px 且保持一行。
- 验证滚动到页面底部时最后内容不被 dock 挡住，选牌保留滚动位置，触摸滑动不误选，切游戏移除 dock。
- 原双语 Help、Explain/禁用按钮、Escape、Add/New/To rack/Undo/Reset、Next Round 交互继续通过。
- 双人实际房间同步、刷新恢复试摆、破冰出牌、人机轮转全部通过。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：13 项通过。
- `node --check static/games/rummikub.js`、`node --check tests/rummikub.browser.cjs`、
  `node scripts/smoke_load.cjs rummikub` 通过。UI-only 改动未重复运行游戏逻辑测试。
- 本次修改路径及最终全工作区 `git diff --check` 均通过，保留用户并行修改的 DEV_GUIDE.md。
- 本次相关的 DEV_GUIDE.md UI 要求已在目标视口验收。未在实体 iOS/Windows 上验证，手机安全区采用标准 CSS 环境变量。

## 2026-11-23：AI 桌面重组与百搭牌策略

- 本次只修改 `game/rummikub.py`，新增 `tests/test_rummikub_ai.py` 和
  `scripts/benchmark_rummikub_ai.py`，并更新本设计文档；未修改 UI、规则、存档或共享模块。
- 新增 18 项 AI 回归，覆盖拆分顺子、借同数组、避免错误贪心、百搭牌替换／保留／延长、
  双百搭牌、全部 7883 种抽象牌组的合法性与最高解释点数、重复实体分配、破冰限制、
  搜索预算耗尽、状态不变性、隐藏信息不变性、确定性与剩余手牌潜力评价。
- 12 个小手牌局面与穷举最优出牌数对比；另在 2／3／4 人完整对局中逐回合确认
  新策略出牌数不低于旧策略、全部行动合法。99 张手牌加两个桌面百搭牌的压力局面可合法提交。
- `python3 -m unittest tests.test_rummikub_ai tests.test_rummikub tests.test_rummikub_room tests.test_ai_metadata`：
  46 项通过。使用当前环境 Python 3.9；已有 urllib3/LibreSSL 警告不影响测试结果。
- 对战命令：`python3 scripts/benchmark_rummikub_ai.py --seeds 24 --seed-start 100`。
  每个种子轮换新 AI 的所有座位，其余座位使用旧策略，单轮计分，共 216 局；每步校验合法性。

| 人数 | 局数 | 新 AI 胜率（平局均分胜场） | 新 AI 平均得分 | 堵局数 |
| --- | --- | --- | --- | --- |
| 2 | 48 | 91.67% | +30.333 | 0 |
| 3 | 72 | 95.83% | +72.875 | 2 |
| 4 | 96 | 84.38% | +91.240 | 12 |

- 6177 次新 AI 决策：平均 5.673ms、P95 12.003ms、最大 112.505ms（本机实测）。
  该胜率仅用于与旧策略比较，不代表对真人水平或全局最优的承诺。
- 输出与日志保存在忽略目录 `tmp/rummikub-ai/`，不加入补丁；无新增模型或依赖。
- 按 DEV_GUIDE.md 保持单文件规则／AI、复用本设计文档，只运行本模块相关检查；
  本次没有 UI 变更，不重复宽度与浏览器验收，也不宣称全仓既有失败已解决。

## 2026-11-23：可选百搭规则、折叠牌架与紧凑桌面

### 修改文件

- `game/rummikub.py`：配置枚举和默认值、按规则校验、公开当前规则、AI 按模式重排百搭牌。
- `static/games/rummikub.html`：Room 配置项、只读规则标签、带 aria-expanded/aria-controls 的折叠按钮。
- `static/games/rummikub.js`：开局载荷、折叠／展开、选牌与滚动保留、双语 Help 和按当前规则 Explain。
- `static/games/rummikub.css`：收起窄条、紧凑标题栏、较小桌面牌与牌组间距，手牌尺寸保持可点击。
- `static/game_assets.js`、`static/index.html`：拉密三项资源 v4 和首页加载器 v324。
- `tests/test_rummikub.py`：两种规则合法／非法局面、默认值、旧存档及自由模式公开／持久化，
  两种规则各 2／3／4 人完整双轮 AI 对局、牌守恒和计分检查。
- `tests/test_rummikub_ai.py`：自由规则借用百搭牌和禁止未破冰借牌。
- `tests/test_rummikub_room.py`：真实服务房间配置及规则广播／存档／重连覆盖。
- `tests/rummikub.browser.cjs`：规则选择、四种宽度布局、折叠默认值／状态更新／选择与滚动恢复，
  Enter 键操作、Explain 不误触、桌面牌大小和 320px 配置框检查。
- `designs/task201.md`：规则和本次验收记录。未改根 README 或其他游戏。

### 检查与结果

- Chrome / Playwright 在 320、390、1024、1440px 全部通过；人工查看手机、桌面、收起、展开、
  拥挤桌面与配置截图。牌架标题栏保持一行，收起高度小于 50px，操作按钮不超过 24px。
- 覆盖经典／自由标签、开局、长顺子、54 张手牌、长姓名、观众、轮末及终局，
  无横向页面溢出、桌面无内部滚动，最后内容可滚到 dock 上方，切游戏清理 dock。
- 验证默认打开，鼠标／触摸／Enter 折叠与展开，选择、试摆和滚动不丢失，
  同房间状态更新保持折叠，刷新默认展开；Help 双语、Escape、禁用按钮 Explain 继续通过。
- 双客户端验证 Room 的 Joker rule 默认经典、选择自由后真实 Start 生效、开局隐藏配置、
  双端规则一致、私有手牌、试摆广播、刷新重连、重置、实际破冰提交和人机轮转。
- `python3 -m unittest tests.test_rummikub tests.test_rummikub_ai tests.test_rummikub_room tests.test_frontend_style_assets tests.test_help_contract tests.test_ai_metadata`：66 项通过。
- 相关 JS 的 `node --check`、`node scripts/smoke_load.cjs rummikub`、补丁空白检查通过。
- `tests/game_assets.browser.cjs:50` 仍被已有首页脚本白名单断言阻断：只允许 shared.js，
  首页已有 shared_help.js 和 shared_effects.js。未修改无关断言，拉密专属懒加载和真实房间流程通过。
- 日志和截图仅存于忽略目录 `tmp/rummikub-rules/`、`tmp/rummikub-ui/`，无额外依赖。
- 本次遵守 DEV_GUIDE.md 的布局、交互和开发要求，目标视口通过；
  但共享资源回归仍有上述既有失败，实体 iOS/Android、Windows 字体及安全区未实测，
  因此不宣称 DEV_GUIDE.md 全项验收通过。

## 2026-11-25：摸牌与桌面变化高亮

### 行为

- 本人最近摸到的实体牌使用金色底与金色边框。按唯一牌 ID 比较，不会把同色同数的另一张牌一起标亮。
  排序、选牌、Escape、折叠手牌和其他玩家行动保留标记，下次摸牌时替换；打出后清除，试摆撤销后恢复。
- 桌面金色标记本次新增的牌，蓝色底与蓝色虚线边框标记发生拆组、合组、移组或百搭含义变化的原桌面牌。
  单纯添加新牌不会把原牌整组误标，单纯重排牌组编号、组内排序不算规则意义上的变化。
- 试摆相对本回合开始的正式桌面累计比较，逐步操作不会抹掉前一步变化。提交后保留本次变化，重复广播、
  其他玩家摸牌或轮转不会提前清除；下一次桌面变化更新标记。Undo、Reset 和取消试摆会恢复对应状态。
- Table 仅增加紧凑的英文颜色图例与变更数量。牌的 hover、无障碍标签和双语 Explain 显示原牌组／位置及新位置，
  手机查看等待中的牌沿用原有三秒浮动提示。双语 Help 增加“变化高亮 / Highlights”章节。
- 首次接收正式局面不把整副手牌或整张桌面误标，已有公开试摆仍按正式桌面显示差异。
  换房、换身份、下一轮、回大厅、切游戏及刷新页面清理本地比较基线，不尝试推断离线期间的摸牌历史。
- 仅比较已授权的本人手牌和公开桌面／试摆，不改后端公开视图、存档、规则、AI 或对手手牌隐私。

### 修改文件

- `static/games/rummikub.js`：快照差异、即时试摆高亮、持久与清理、牌面提示、Help 和 Explain。
- `static/games/rummikub.css`：金色新增／摸牌、蓝色虚线重组与紧凑图例，保留绿色选牌状态。
- `static/games/rummikub.html`：桌面变更数量与颜色图例的无障碍状态区域。
- `static/game_assets.js`、`static/index.html`：拉密三项资源 v5、首页资源清单 v327。
- `tests/rummikub.browser.cjs`：四种宽度的摸牌、重排、撤销／重置、清理与真实双端同步回归。
- 本设计文档。保留工作区原有未跟踪文档、测试和脚本，不改根 README 或共享业务逻辑。

### 验收记录

- Chrome / Playwright 检查 320、390、1024、1440px，并逐一查看高亮截图，无页面横向滚动、牌面溢出或重叠，
  保留紧凑桌面与底部 dock，Help / Reconnect 同行。截图与日志仅在忽略目录 `tmp/rummikub-ui/`。
- 各宽度覆盖同牌面双份牌精确标记、排序／选牌／折叠后保留、跨对手行动保留、下一次摸牌替换，
  公开试摆累计变化、提交及重复广播保留、拆组／延长／百搭变值、撤销／重置恢复、纯排序不误报，
  观众视图、换房／换轮／换身份清理，Help 双语新章节、Explain 原位置说明和 Escape。
- 真实双客户端通过懒加载、Room 配置、准备开局、私有手牌、试摆实时金色广播、刷新重连、Reset、
  摸牌本人高亮且对手不可见、跨行动保留、实际破冰提交后对手桌面金色高亮，以及人机轮流行动。
- 使用新启动的 8799 端口服务验证真实房间；原 8766 服务进程未重载，尚未注册拉密，未重启或修改该服务。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：13 项通过。
  相关三个 JS 的 `node --check`、`node scripts/smoke_load.cjs rummikub` 和 `git diff --check` 通过。
  本次 UI-only，不重复运行规则／AI 单元测试，不新增依赖或模型。
- `tests/game_assets.browser.cjs:50` 仍因原有首页脚本白名单失败：只允许 `shared.js`，实际还存在
  `shared_help.js` 和 `shared_effects.js`。本次未修改该无关断言；拉密自己的懒加载与房间回归通过。
- 遵循 DEV_GUIDE.md 的布局、交互、版本管理及文档要求；但共享资源回归存在上述既有失败，
  未在实体 iOS／Android／Windows、真实安全区和原生字体环境实测，因此不宣称全项验收通过。
