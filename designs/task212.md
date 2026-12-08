# Task 212: 花田筑梦 · Flower Fields

## 范围与来源

- 游戏 ID `flower_fields`，1–4 人，遵循 Horrible Guild 英文规则书的四种行动、三季、蜜蜂经济、区域与行列计分。单人使用规则书的三枚 0/1 AI 币。
- 出版社：<https://horribleguild.com/eu/product/flower-fields/>。
- 官方规则书：<https://www.dropbox.com/scl/fi/juv2uv09gs30nq34rsxp7/Flower_Fields_Rulebook_EN.pdf?rlkey=nw6z1ms4fghabkonix7tvsw8a&dl=0>。
- BGG：<https://boardgamegeek.com/boardgame/424577/flower-fields>。运行 `python scripts/bgg_weight_scrape.py --timeout 6 --out tmp/flower-fields/bgg-weights.json` 核验 `averageweight=2.0`，`GAME_WEIGHT` 显示为 **2.00**。
- **组件差异必须公开**：规则书没有完整 52 块花田、12 块小板块与底图的可核验清单。本实现使用 `game/assets/flower_fields/catalog.json` 中明确命名的 Original garden set，属于原创重建组件集，不声称精确复刻实体版。保留 52/12 的组件数量，支持半格分区与跨格单分区，不能用格数冒充分区数。大厅和双语 Help 都说明这一点。不包含 Flower Mix promo，不使用任何商业图片、字体或 UI 素材。

## 规则与状态机

- 每名玩家 9×9 花园、5 蜂。花园选择同一朝向，固定为目录中指定底边，不增加无必要配置。
- 每季市场圆环按人数给 9/8/12/16 块。中央四个小板块位和 2 蜂。每季新抽板块，不回收弃置或未用小板块。
- `turn` 选择圆环板块时，按太阳后顺时针顺序付每跳过一块 1 蜂，蜂留在跳过的板块。收取目标上所有蜂，太阳位置跟随到选中位置。拿中央小板块付 2 蜂放回该空位。拿蜂必须恰好取 2，只能取中央或已空小板块位，可跨来源取。
- 取得板块后进入 `place`，立即放置。首次必须接触底边，之后必须边邻接已放板块，底图花朵不算放置邻接。可以覆盖底图，不能覆盖已放板块、越界或只角接。服务端枚举所有合法旋转位置，确实无处可放才允许弃置。
- 带空蜂位的刚放板块进入 `bonus_bee`，仅允许其自身蜂位或 Skip。普通放蜂占一回合。成本为蜂本体 1 加同色连通区域已有蜂数，额外蜂回公库。白色不设蜂位。
- 最后一块圆环板块完全放置或弃置、可选放蜂完成后才结束本季。第 1/2 季收入为可见蜂巢减可见蛛网，最低 0。第 3 季不发收入。
- 所有人看完 `season_review` 并各点 Next Round 才继续；下季先手是最后拿圆环板块者的下一位。单人 AI 拿走末块也立即结束季节，不额外补玩家回合。
- 最终仅计每种颜色最有价值的一个连通区。红/黄/蓝按分区数×蜂数，白按分区数。底图可见分区也参与，跨多格同一分区只计一次。完整行列各 5 分，包含底图花格。平分比较储备蜂，仍平分共享胜利。
- `final_review` 展示每人四色分区/蜂/得分、完整行列、储备蜂与总分，逐人 Confirm result 后才 `game_over`，交由 Room Control 的 Play Again。
- 单人每个玩家回合前掷三枚币，和为 0 取下个小板块并放 2 蜂；没有小板块时执行 1。和为 1/2/3 时跳过 0/1/2 块并移除下一块，跳过处由公库放蜂。仅剩一两块时继续沿圆环移动，每季中央箭头重新从第一格寻找小板块。等级为 0–50/51–70/71–80/81–90/91–100/101+。

## 服务端与机器人

- 单文件 `game/flower_fields.py`，静态数据在目录 JSON，注册到 definitions、导出、tags、AI 元数据及前端资源清单。
- 每次行动严格验证身份、阶段、修订号与字段，非法行动不得改状态。轮末确认不递增决策修订号，避免同时确认的竞态。公开视图显式白名单，不泄漏未抽板块和单人 RNG。
- 序列化深拷贝，兼容 JSON 往返，重连复原待放板块、可选放蜂、太阳顺序与已确认名单。自动存档后服务器重启，仅持原座位凭证者能恢复进行中的房间；未结束存档不能公开下载或另行载入，防止泄漏未抽组件与 RNG。恢复后继续调度机器人。
- 专用启发式 AI 比较实际区域增分、未来同色增长、蜂位、收入、遮蛛网、行列进度和花园紧凑度，并扣除跳板成本。只使用公开花园/市场，不窥牌库。候选控制在固定上限，支持完整 1–4 人自对弈。Select Game 标记 🤖。

## 前端交互

- 主体直接置于 Game 面板，桌面花园在左、市场在右。手机花园优先，市场紧接，玩家花园用 Tab 切换，不在页面引入横向滚动。
- 全图 9×9 自适应，不需要地图放缩或内部平移，手机滑动照常滚页面。触摸位移超过阈值不算点击。
- 选板块在原位确认 Take/Cancel，选空格产生预览，方向移动/左右旋转/Place/Cancel 紧邻花园预览。旋转绕几何中心并吸附格点，不围绕左上角。点空白或 Escape 取消本地选择，不取消服务端必须完成的放置。
- 棋盘分区内直接选蜂位并原地确认 Pollinate。拿蜂在中央蜂来源上选择，满两蜂后原地 Take 2。非交互图标悬停或点击显示 3 秒提示。
- 使用共享双语 Help/Explain，紧凑固定标题与 Tab。Explain 动态解释当前板块、成本、花区公式，禁用按钮可解释，不执行被解释行为。无逐项 i 图标。
- 每季与终局弹窗支持 View board / Escape 临时收起，并提供恢复入口，不加二次确认。日志可折叠且限高。非游戏 UI 使用英文。

## 2026-12-02 验收记录

### 本次文件

- 新增 `game/flower_fields.py`、`game/assets/flower_fields/catalog.json`，规则数据不嵌入前端。
- 新增 `static/games/flower_fields.html`、`static/games/flower_fields.css`、`static/games/flower_fields.js`，只通过 `GAME_ASSETS` 按需加载。DOM、CSS、数据属性均使用独有前缀，避免与 Factory Funner 的旧 `ff-` 类名冲突。
- 新增 `tests/test_flower_fields.py`、`tests/flower_fields.browser.cjs`，并维护本文。
- 必要接入为 `app.py`、`game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`、`static/index.html`、`static/game_assets.js`、`static/app.js`、`static/room.js`。
- 保留工作区其他游戏与文档的并行改动，不编辑根 README，不提交、建分支或部署。测试环境、规则书参考、日志和截图均放在忽略的 `tmp/flower-fields/`。

### 布局与交互

- Chrome 真实浏览器覆盖 **320、390、1024、1440px**，移动端启用触摸上下文。对开局、四人长姓名、种植预览、可选授粉、已种植花园、储备不足、单人、强制弃置、季末、终局、旁观者和最终确认状态检查横向溢出与同级元素重叠，全部通过。
- 人工检查四档花园截图、320px 放置、320/1440px 详细结算以及 320/390px Help。棋盘为主要区域，手机使用完整可用宽度、桌面市场在右。Help/Reconnect 同行；展开 Room Control 时覆盖棋盘属于共享 dock 的既定行为，收起可正常操作游戏。
- 实际双人联网完成三季：拿板块、合法种植、可选放蜂跳过、待放板块时刷新重连、每人 Next Round、最终逐人确认和 Room Control 重开门控。确认按钮不额外弹确认；最后一人确认前不能开始下一季或重开。
- 检查无效预览禁用 Place、几何中心旋转、方向按钮/方向键、Escape 与空白取消本地选择、必须放置状态保留、分来源拿两蜂、蜂位授粉、他人花园只读、长名字可访问完整名称、非交互图标提示更新与三秒消失、可交互板块点击无提示。
- 检查双语 Help 全部分页、固定标题与 Tab、Escape；禁用控件与当前板块的动态 Explain 不触发行动；Room Control 展开/收起始终保留唯一真实 Explain 入口。修复切换游戏后已移入 dock 的 Explain 残留，并验证加载 Factory Funner 不改变本游戏样式、重复加载不执行第二次脚本。
- 实际 CDP 触摸滑动验证全图状态下棋盘正常滚动页面，不触发授粉；模拟 pointer 移出、抬起和点击验证滑动不选牌；选牌不改变当前滚动位置。
- 截图位于 `tmp/flower-fields/browser/`，主要文件为 `planted-{320,390,1024,1440}.png`、`place-320.png`、`final_review-dialog-{320,390,1024,1440}.png`、`help-{320,390,1024,1440}.png`。

### 检查结果

- `python -m unittest tests.test_flower_fields`：**25 项通过**，覆盖组件/分区、四种行动、所有放置限制、同色连通计分、季节收入、确认竞态、平局、单人短圆环与箭头、非法与浮点输入原子拒绝、公开视图隔离、JSON 往返、服务器重启恢复、机器人最后确认及身份不变重开；两个种子各完成 1–4 人策略 AI 自对弈，验证不窥牌库且不修改传入状态。
- `python -m unittest tests.test_room_session tests.test_frontend_style_assets tests.test_game_dev_order tests.test_ai_metadata tests.test_game_updated_at`：**66 项通过**。
- `python -m unittest tests.test_help_contract tests.test_frontend_style_assets`：**13 项通过**。
- 资源版本更新后的最终合并复跑：`python -m unittest tests.test_flower_fields tests.test_room_session tests.test_frontend_style_assets tests.test_help_contract tests.test_game_dev_order tests.test_ai_metadata tests.test_game_updated_at`，**102 项通过**，日志为 `tmp/flower-fields/final-tests.log`。最新资源 URL 的浏览器回归再次通过，日志为 `tmp/flower-fields/browser-final.log`。
- `PLAYWRIGHT_MODULE=<existing-playwright> PYTHON=tmp/flower-fields/venv/bin/python ROOM_TEST_URL=http://127.0.0.1:8792 node tests/flower_fields.browser.cjs`：通过上述完整对局、四档布局和交互回归，无浏览器运行时错误。
- `node --check` 检查本游戏脚本、浏览器回归、`static/app.js`、`static/room.js` 和 `static/game_assets.js`，以及 `git diff --check` 均通过。执行 `python scripts/gen_dev_order.py` 更新已注册游戏元数据。
- 运行全量 `python -m unittest`：**5460 项，15 个失败，1 个跳过**。失败在未修改的 Ark Nova 前端/地图合约、Bomb Busters 第 45 任务、Halli Galli 旧阶段断言及 Marrakech 缺失标签，与本游戏测试无关，未越界修复。全量日志为 `tmp/flower-fields/full-tests.log`。最后针对 Help 的独立复跑通过。
- 两个通用检查器未通过：`node scripts/smoke_load.cjs flower_fields` 的 stub 未加载共享 `obgCreateHelp`；`tests/game_assets.browser.cjs` 首页白名单只允许 `shared.js`，但首页已有 `shared_help.js`、`shared_effects.js`。未修改通用测试器；本游戏真实浏览器回归已覆盖实际懒加载、重连和跨游戏 CSS 隔离。

### 合规结论与未检查项

本游戏上述布局、交互和开发要求的专项验收通过，未发现 UI 重叠或整页横向滚动。但不能据此声称全仓回归全部通过。明确保留 **Original garden set 而非实体组件精确复刻** 的范围差异，且未包含 Flower Mix 宣传扩展。未实测实体 iOS、Android、Windows 或长时间真人四人对局，未部署线上；四人状态与长名布局由真实浏览器夹具检查，1–4 人完整规则对局由确定性测试覆盖。无需额外模型或商业素材。

## 2026-12-07：局势化 Hint

### 行为与优先级

- 在游戏标题栏的 Help（问号）左侧增加英文 **Hint**，保持 Hint / Help / Reconnect 同行。弹窗使用游戏自身的花园配色，标题栏固定，正文独立滚动，支持中文、英文、Close、Escape 和点击遮罩关闭，不往主棋盘塞长篇建议。
- 先列出当前阶段允许的行动，再按优先级给出至多三项不同类型的建议，每项包含具体目标、局面相关理由和操作步骤。覆盖未开局、等待回合、发送中、断线、旁观、必须种植、无处可放、可选授粉、季末、终局和已经确认后的等待。
- 只读取传入的公开视图，枚举当前买得起的圆环/小花田板块的合法摆法，检查边界、已放板块冲突、首次底边和之后边邻接。待放板块直接使用服务端提供的合法位置，不读取牌库、种子或未来随机结果。
- 使用与规则相同的半格连通图、唯一分区计数、每色最佳花区和完整行列，比较实际总分变化，而非把非最佳花区的原始增长直接算成收益。同时评估覆盖底图后的蜂巢/蛛网净收入、剩余收蜂季数、同色区潜力、行列进度和新板块可选授粉潜力，扣除跳板/买板和储备蜂压力。
- 授粉建议注明分区数 × 放蜂后蜂数、相对同色最佳区域的实际增分、真实费用和剩余蜂。低储备或差两蜂可解锁有效授粉时提高取蜂优先级，并指出中央/空小花田位的合法来源。可选放蜂无即时增分时优先提示 Skip，第三季不再许诺蜂巢收入；圆环只剩一两块时提示季末风险。
- 板块建议提供编号、旋转角度和摆法左上角的一基行列坐标，额外授粉收益与即时分数分开。建议属于公开信息启发式，并非保证最优或完整多步搜索，也未读取对手未来决策。不会自动点击、发送游戏行动、消耗回合或改变当前放置预览。
- 打开 Hint 退出 Explain，并临时收起已有结算窗；新到达的季末/终局结算优先展示，Hint 不确认也不绕过暂停。局面与连接状态更新时刷新已打开的建议。切房、切游戏时关闭弹窗；脚本按需加载，建议模块先于主脚本执行。

### 本次修改文件

- `static/games/flower_fields_hints.js`：纯建议模块，浏览器与 Node 共用入口。
- `static/games/flower_fields.js`、`static/games/flower_fields.html`、`static/games/flower_fields.css`：Hint 按钮、双语只读弹窗、样式、状态同步及 Help / Explain / 结算协调。
- `static/game_assets.js`、`static/index.html`：注册依赖并更新相应缓存版本，保留同时存在的其他游戏资源更新。
- `tests/flower_fields_hints.cjs`、`tests/flower_fields.browser.cjs`：建议准确性与真实浏览器交互回归。
- 本文件 `designs/task212.md`：设计及本次验收记录。本次不改服务端规则、AI、公共样式或根 README，保留无关本地改动及暂存状态。

### 本次验收

- Chrome 真实浏览器检查 **320、390、1024、1440px**，移动端启用触摸。逐档检查标题栏和双语 Hint / Help，所有建议可滚动阅读，标题固定，无元素重叠、内容横向溢出或整页横向滚动；人工复核四档标题栏与中文弹窗，以及 320/1440px 英文弹窗截图。
- 检查各阶段建议、优先级与理由、语言切换、Close / Escape / 遮罩、只读性与放置预览保留、Explain 入口互通、切回合/断线实时更新、查看他人花园仍建议自己的行动、新结算优先、切游戏关闭及依赖仅加载一次。完整双人三季、待放板块刷新重连、逐人季末/终局确认和 Play Again 门控回归通过，保留触摸滚动与点击的区别。
- `PYTHON=tmp/flower-fields/venv/bin/python node --test tests/flower_fields_hints.cjs`：**10 项通过**。实际 Python 公开视图覆盖早期、后期和 1/2/4 人确定性对局抽样，逐条交叉核验推荐摆法、买板费用、取蜂来源、授粉费用、即时总分和收入差；同时验证只读、双语、无隐藏状态访问、非最佳色区零增分与无处可放的兜底提示。
- `python -m unittest tests.test_frontend_style_assets tests.test_help_contract`：**16 项检查，14 项通过、2 项跳过**，跳过来自既有 Help 合约中默认 Explain attribute 的路径。未修改后端，不运行本次无关的游戏逻辑或全仓规则测试。
- `PLAYWRIGHT_MODULE=<existing-playwright> PYTHON=tmp/flower-fields/venv/bin/python ROOM_TEST_URL=http://127.0.0.1:8792 node tests/flower_fields.browser.cjs`：上述对局、四档布局与 Hint 专项交互全部通过，无浏览器运行时错误。
- 相关 JS 的 `node --check`、工作区与暂存区 `git diff --check` 通过。日志为 `tmp/flower-fields/hint-tests.log`、`tmp/flower-fields/hint-contracts.log`、`tmp/flower-fields/hint-browser.log`；截图为 `tmp/flower-fields/hints/hint-{zh,en}-{320,390,1024,1440}.png` 与同目录 `hint-header-<width>.png`，均为忽略的本地产物。
- 通用 `tests/game_assets.browser.cjs` 仍在旧首页白名单断言处失败：它只允许 `shared.js`，而首页已经加载共享 `shared_help.js` / `shared_effects.js`。日志为 `tmp/flower-fields/hint-lazy-assets.log`。未越界修改该通用检查器，本游戏专项真实浏览器已验证依赖顺序、无预加载、重复进入仅加载一次和跨游戏样式隔离。

### 合规范围与限制

本次 Hint 的布局、交互、按需加载和文档已按 `DEV_GUIDE.md` 的相关要求实现并完成专项验收。由于通用懒加载检查仍存在上述旧断言失败，**不声称全部检查或全仓验收通过**。未实测实体 iOS / Android / Windows、屏幕阅读器或长期真人对局；保留既有 Original garden set 组件差异。无需额外模型、网络推理或商业素材。

## 2026-12-09：Hint 迁移到共享对话框

### 改动

- Hint 改用 `window.obgCreateHint`（设计见 `designs/task226.md`）。删除 `flower_fields.html` 里的 `<dialog id="flowerFieldsHintDialog">` 与 `data-flower-fields-hint-lang` 按钮，Hint 按钮上失效的 `aria-controls` 改为 `aria-haspopup="dialog"`；脚本不再创建或关闭对话框、切换语言、处理 Escape、遮罩和 `aria-expanded`，删除只用于重绘 Hint 的 `obg:help-lang` 监听。
- `onOpen` 退出 Explain、关闭 Help、隐藏 tooltip 并临时收起结算窗；`render(lang)` 把 `lang` 传给 `flowerFieldsHints.build(view, lang, …)`（缓存键含语言）；局面、断线状态变化时调用 `refresh()`，新结算到达时 `close()`。
- 建议序号原本中英都显示英文 `Priority N`，现按语言显示 `优先级 N` / `Priority N`；其余文案沿用建议模块已有的双语内容。
- Explain 的 bypass 选择器里 `#flowerFieldsHintDialog` 改为 `.obg-hint-dialog`；`flower_fields.css` 删除 `.flower-fields-hint`、`.flower-fields-hint-buttons`、`.flower-fields-hint-body` 等外壳样式，保留 `.flower-fields-hint-*` 正文样式。

### 验证

- `node tmp/hint_check.cjs flower_fields 2`：42/42 通过（320／390／1024／1440px）。
- `node --test tests/flower_fields_hints.cjs`：10 项通过。
- `tests/flower_fields.browser.cjs`（选择器与序号断言已同步到共享对话框）：通过。

## 2026-12-09：Hint 文案精简

- 按 `tmp/hint_concise_brief.md` 只改文案：每条建议一句“现在做什么”加至多一句理由（理由仍只一条），去掉“启发式／不保证最优”等内部措辞、规则复述和叠加数字，局势摘要不超过三短行；中英分别改写，不改建议逻辑、顺序、显示的数据结构和 HTML／CSS。
- 序号徽标只显示数字，不再显示“优先级 N／Priority N”。
- 浏览器回归曾失败：精简时删掉了局势摘要里的玩家名，而名字是显示的数据（测试用它确认建议针对自己的花园）。已恢复为 `Season 1/3 · <名字> · 5 bees · 1 point`／`第 1/3 季 · <名字> · 储备 5 蜂 · 1 分`，并顺手修正单复数。
- 共享对话框在 `close` 事件里才复位 `aria-expanded` 并归还焦点，`tests/flower_fields.browser.cjs` 先等 `close` 再做原有严格断言，没有放宽；Help 相关的未限定选择器已限定到 `[data-obg-help-game="flower_fields"]`。
- 修改文件：`static/games/flower_fields_hints.js`、`static/games/flower_fields.js`、`tests/flower_fields_hints.cjs`、`tests/flower_fields.browser.cjs`、本文件。
