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
