# Task 104 — 世界巡游（澳洲） / Boomerang: Australia

## 目标与依据

在现有房间中新增 `boomerang_australia`，支持 2–4 个席位、真人与机器人混合、四轮完整对局、断线重连及保存恢复。先完成本方案，再直接实现。采用澳洲版，不混入 2018 年旧版、欧洲版、美国版或中国版的规则。

规则来源：[Grail Games 官方页面](https://www.grailgames.games/our-games/boomerang-australia)、[官方规则书入口](https://www.grailgames.games/s/Boomerang_Rules_12pp_WEBVIEW.pdf)、[同版规则书镜像](https://cdn.1j1ju.com/medias/f9/c5/91-boomerang-australia-rulebook.pdf)、[官方计分纸入口](https://www.grailgames.games/s/score-card.jpg)。BGA 的帮助页只用于交叉检查；其中活动的两个图标得分存在前后矛盾，实施时以计分纸核实，不能直接抄错。

前端严格遵守 [FRONTEND.md](../FRONTEND.md) 和 [task40.md](task40.md)。地图、卡片和标记采用原创 CSS / SVG / Emoji，不复制商业卡面、地图扫描件或商业 UI 素材。28 张卡的地点、地区、数字和图标必须逐张有出处；核实过程记录到独立数据来源文档，不用随机生成的牌表冒充原版。

## 规则与计分

- 一局四轮；每轮各发七张。第一张是秘密投掷牌 Throw，自己始终可看；其他玩家到本轮结束才能看到。其余牌每次向左传，各人同时选一张公开；最后剩下的一张传给下家后自动成为 Catch，不增加无意义的确认步骤。每人最终七张都参与计分。
- 每次选牌先秘密锁定，全部席位提交后原子揭示并传牌，避免响应快慢带来信息优势。只公开是否提交，不提前公开选了哪张。
- 四人局每轮重洗全部 28 张。二／三人局下一轮将上轮未发的牌保留在顶部，将上轮使用的牌洗好放在其下，保证此前未发的牌进入下一轮；不能每轮简单重洗全部牌。
- 默认全程向左。可配置官方方向变体：三／四人局第 2、4 轮向右，其余向左；两人方向相同，不改变规则。
- Throw & Catch：两张数字的绝对差；数字相同时为零。
- 景点：全局累计不同地点，每个只计 1 分。七个地区各四个地点；首次在同一轮完成某地区的所有玩家各得 3 分，之后不再颁发。必须按全员本轮结果统一判断，不能由提交先后决定奖励。
- 收藏品：叶子(🍃) 1、野花(🌼) 2、贝壳(🐚) 3、纪念品(🎁) 5。每轮求和，1–7 翻倍，8 以上原值，0 为 0。
- 动物：袋鼠(🦘) 3、鸸鹋(🐦) 4、袋熊(🐾) 5、考拉(🐨) 7、鸭嘴兽(🦆) 9。每轮同类每两只计一次对应分值；落单不计，四只计两对。Emoji 只是原创识别符，配名称说明，不宣称图标是物种精确写实。
- 活动：游泳(🏊)、徒步(🥾)、原住民文化(🪃)、观光(📷)。每轮可以选择一种本局尚未计分的活动，也可以 Skip。每种活动整局最多记录一次；选零分仍占用该种活动。已核实官方计分纸：1／2／3／4／5／6 个图标依次得到 0／2／4／7／10／15 分；无图标记为 0。分值落入单一常量。
- 总分为四轮 Throw & Catch、收藏品、动物、活动，加累计不同景点及地区奖励；避免每轮重复加入累计景点。最高分获胜，同分比较四轮 Throw & Catch 总分，再相同并列。

## 状态、协议与信息边界

引擎实现标准 `init_game`、`get_legal_actions`、`apply_action`、`get_public_view`、`bot_move`、`serialize`、`deserialize`。

状态机：`draft` → `choose_activity` → `round_end` → 下一轮 `draft`；第四轮仍保留 `round_end`，全员确认后进入持续展示的 `game_over`。轮内五次公开选牌加最初秘密选牌共六个提交批次，末张自动接收。活动选择完成前不得开始下一轮。

动作均带 `round`；选牌另带 `pick`，由服务端校验身份、阶段、轮次、手牌归属、是否已提交及活动是否已用。动作建议为 `draft_card(card_id, round, pick)`、`choose_activity(activity|null, round)`、`next_round(round)`。严格 Schema 拒绝未知字段／类型；非法请求不修改原状态，重复回顾确认幂等，旧轮次请求不能误操作新牌。前端只用点选与按钮，不要求用户输入 JSON。

每轮结算展示完整七张牌、每项增分、地区共同获奖者、活动选择及等待名单；所有真人分别点击 `Next Round` 才继续。机器人只代自己确认；断线不自动确认，不以倒计时跳过回顾。最后一轮按钮仍保留回顾确认语义，之后展示胜者和完整计分纸。

内部保存：稳定玩家顺序、当前轮／批次、各手牌、已选牌、待提交选择、未发牌、服务端随机状态、累计景点、地区归属、已用活动、逐轮分数、回顾确认和胜者。恢复不重洗、不漏掉已提交选择。

公共视图使用白名单：所有人可看公开牌、过去计分、进度和已提交状态；仅本人可看当前手牌、秘密 Throw、自己的尚未公开选择和合法操作。旁观／未知身份无私人数据和可执行动作。未发牌、随机状态、其他人的手牌与未揭示 Throw 不出现在视图、事件、DOM、日志或机器人动作广播；房间配置也过滤测试 seed。所有缓存／数据随视图深拷贝隔离。

机器人先获取与真人相同的玩家视图，决策函数不接触他人秘密牌或牌库。选牌综合新地点／地区接近程度、收藏翻倍临界值、动物配对、尚未使用活动、Throw 与可推测 Catch 的差值；允许利用公开牌，但不读取真实未来发牌。所有阶段都有合法终止动作。

## 前端方案

- 新建 `static/games/boomerang_australia.js`（IIFE）和独立 `static/boomerang_australia.css`；只导出 `BoomerangAustralia` 专属前缀接口。`static/app.js` 仅做显示和渲染注册。
- 以米白旅行手册、海蓝和桉树绿为主色，橙色强调投掷数字。主区为可点选的手牌与本轮已获牌；相邻区域是七地区旅游记录和当前计分预览，顶部紧凑显示玩家、轮次、传牌方向与提交状态。地区记录用原创示意布局，地点字母、名称和已访问勾选同时呈现，不用纯颜色承载状态。
- 手牌同时清楚显示投掷数字、地点／地区、收藏品绿色圆标、动物金色标和活动蓝色标。点选显示高亮；`Confirm` 提交。点击周围空白或 Esc 取消本地选择，不添加 Clear Selection。提交后锁定并显示 Waiting，保留当前手牌供查看。
- 活动阶段显示四类活动本轮数量、预期分数和已用状态，点选再 Confirm 或 Skip；不可重复使用的活动仍可解释。结算详情直接位于主区，避免自动消失的弹窗。
- 桌面卡牌区与计分区相邻；手机改紧凑单列／双列卡片，320、375、768、1440px 均无横向滚动、内容溢出和面板重叠。长地名／玩家名正常断行。日志和历史有最大高度并在内部滚动。按钮成行、输入标签同行、合理留白。
- 所有通用 UI 用英文，包括 Help、Explain、Confirm、Cancel、Skip、Next Round、Close、Waiting。游戏规则和地点可中英并列。主画面只保留短指示，长规则进入 Help。
- Help 包含所有计分、地区并列、低人数发牌、信息边界与全员回顾约定；名称和图标一起列出。Explain 采用捕获阶段阻断操作；只有能解释的控件有虚线和问号，没说明的按钮不执行原功能，disabled 控件用坐标命中仍能解释；解释一次自动退出，Esc 可退出，Help/Explain/关闭按钮保留功能。
- 数字徽标、字母、图标及缩写都有即时短说明：桌面 hover／focus；手机点击显示三秒浮动提示，再点显示最新说明。独立说明入口不得提交选牌。提示保持在视口内，切换游戏／关闭弹窗清理计时器和浮层。布局不需要拖拽地图；如果后续加入平移，地图内部必须 `touch-action: none`、捕获指针并正确处理取消和防误点。

## 接入与验证

接入文件：`game/__init__.py`、`game/definitions.py`、`game/tags.py`、`static/index.html`、`static/app.js`、`static/games/shared.js`、房间配置刷新链路及 `app.py` 私密字段过滤。新增注册后执行 `python3 scripts/gen_dev_order.py`。BGG 重量只用抓取的真实值，没有核实则暂不添加估计数字。

1. 核实完整牌表与活动分值；建立静态数据校验，核对 28 张唯一 ID、七区各四张、数字及各图标分布。
2. 模块测试覆盖六次同时提交、最后一张自动 Catch、未发牌优先、方向变体、全部计分边界、地区同轮并列、活动跳过／零分／不可复用、终局同分、旧请求／重复请求／非法动作原子性、隐私和保存恢复。
3. 2／3／4 人机器人多种种子完整走完四轮，真人未确认时必须停住。集成测试验证注册、房间启动、配置过滤、机器人广播不泄密。
4. 涉及全局接入时运行房间会话、游戏名称、标签、开发顺序和前端全局命名检查。纯 UI 迭代不运行逻辑测试。
5. 浏览器真实房间操作到终局，并检查 Help、Explain（包括 disabled）、手机提示、选牌取消和全员 Next Round；分别检查桌面及窄屏，保存截图和检查结果到 `tmp/task104/`。

## 实施记录

已完成，可在游戏列表搜索“世界巡游”创建 2–4 人房间，添加机器人后开局。

### 实际文件与行为

- `game/boomerang_australia.py`：同时轮抽、秘密 Throw、自动 Catch、四轮五类计分、地区并列、方向变体、机器人及存档校验。
- `game/boomerang_australia_data.py`：完整 28 张牌和统一计分常量。[数据来源记录](boomerang_australia_data_sources.md) 保存固定版本、官方八张牌例和全部数量分布的核实结果。完整数据来自可追溯公开牌表，未逐张核验全部实物卡面；中文名称为项目译名。
- `static/games/boomerang_australia.js`、`static/boomerang_australia.css`：原创旅行手册界面、Help / Explain、即时图标说明和全员回顾。375px 使用三列手牌，320px 保留两列；窄屏隐藏英文副标题但保留中文名称及英文提示，避免把文字缩得过小。
- 已完成注册、中文名称、标签、配置提交／刷新、房间清理、公共视图及机器人动作脱敏。`python3 scripts/gen_dev_order.py` 已刷新，本游戏序号 82。
- 新游戏进行期间，原局及相关恢复房间的原始存档下载／克隆被阻止，防止从另一入口查看手牌；断线应使用 Reconnect。服务器没有相关活跃局时仍可 Load 存档，并调用本游戏 `deserialize` 校验后恢复。非活跃存档继续沿用项目原有公开恢复权限，此次没有改造整个项目的存档身份认证体系。
- 已将 BGG 游戏页加入 `scripts/bgg_weight_scrape.py` 并运行脚本；查得 `averageweight = 1.5263`，列表显示 `1.53`。

### 验证结果

执行：

```sh
python3 -m unittest tests.test_boomerang_australia tests.test_boomerang_australia_integration tests.test_room_session tests.test_game_names tests.test_game_tags tests.test_game_dev_order tests.test_frontend_script_names
```

**68 项通过**，包括 25 项本游戏规则测试、5 项房间接入测试。模块测试内包含 2／3／4 人各 12 个种子的 36 局机器人四轮完整对局；覆盖同步提交、最后一张自动接回、低人数未发牌优先且轮流发牌、方向、计分边界、地区共享奖励、重复动作、损坏存档、JSON 恢复及信息隔离。

真实 Chrome 多人验收 **44 项通过、零脚本错误**：两个独立真人席位完整四轮；秘密投掷牌直到轮末才揭示；活动选择与 Skip；每轮等待另一真人；刷新重连保持回顾状态；Help 的 Esc 关闭；Explain 对 disabled 控件生效且不提交动作；选牌通过 Esc／周围空白取消；桌面悬停和手机三秒提示、连续点击更新说明；1440／768／375／320px 的选牌、活动、回顾与终局布局以及长玩家名检查。

另一次真实浏览器对局验证一名真人加一名机器人完整四轮，共 32 次真人操作，机器人只确认自己，真人不点 Next Round 时保持回顾。最后的移动布局复查确认 375px 三列、320px 两列，页面和容器均无横向溢出，零脚本错误。浏览器验收发现并修复了游戏脚本先于 `room.js` 读取 `socket` 的加载顺序问题。

JS 语法检查及 `git diff --check` 通过。纯 UI 收尾未重跑逻辑测试。验收脚本、结果和截图位于 `tmp/task104/`：`browser-qa-results.json`、`browser-bot-results.json`、`desktop-initial.png`、`desktop-review.png`、`draft-375-compact.png`、`draft-320-compact.png`、`final-1440.png`、`final-375.png`、`mobile-tooltip.png`。

工作区同期有另一款游戏正在实现；早期仅为避开其未完成导入而使用临时隔离验证，最终上述 68 项测试和浏览器验收均已在正常完整工作区导入下通过。未修改另一游戏的专属文件，保留其共享文件接入。

## UI 优化记录（DEV_GUIDE 复核）

按 `DEV_GUIDE.md` 重新过了一遍前端，目标是去掉嵌套框、把移动端关键操作提到首屏、把决策信息放到做决定的地方。

### 复核发现的问题

1. 面板内又套了一层 `.boomerang-shell` 圆角纸框，且面板标题仍是通用 `Game`，违反“主体直接实现在 Game 内、禁止再嵌套一层框”。
2. 顶部标题块（英文 eyebrow + 中英标题 + 轮次徽章）占用约 90px，移动端把 Confirm 挤到首屏之外（390px 下 Confirm 落在 y≈860）。
3. 手牌没有“该地点是否已访问”“该地区已收几个”这两个直接影响选牌的信息，玩家必须翻到页面底部的旅行记录才能判断。
4. 轮末结果里所有人的条目样式相同，没有按交互要求加强显示自己的条目。
5. 活动阶段缺少本轮已得分概览，玩家要在活动按钮和侧栏计分之间来回滚动。

### 改动

- `static/game_assets.js`：新增 `panelTitle`（🪃 世界巡游 · 澳洲），面板标题改由游戏名与图标承担；脚本与样式版本号升到 `?v=4` / `?v=2`，首页加载器版本同步升到 `game_assets.js?v=211`。
- `static/games/boomerang_australia.js`：删除内部标题块，改为紧凑状态条（Round n/4 + 阶段标题 + 传牌方向 + Pick 进度点）；手牌新增 `n/4` 地区进度与 `✓` 已访问标记（0/4 不显示以减少噪音）；轮末结果给自己的条目加 `is-you` 高亮与 `You` 标签；活动阶段在按钮上方加入 `Round so far` 分项条（不含尚未计分的活动）；Help 补充 ✓ 与 n/4 的说明。
- `static/boomerang_australia.css`：外框、纸色背景与内边距迁到 `.game-panel[data-game-theme="boomerang_australia"]`，`.boomerang-shell` 退化为无边框容器；新增状态条、地区进度、已访问标记、预览条、`is-you` 结果卡样式；移动端手牌改为 4 列（≤350px 为 3 列），已收集牌与旅行手册同样 4 列，并整体压缩间距。

### 验证

```sh
node --check static/games/boomerang_australia.js static/game_assets.js tests/boomerang_australia.browser.cjs
python3 -m unittest tests.test_frontend_style_assets
PLAYWRIGHT_MODULE=<playwright> ROOM_TEST_URL=http://127.0.0.1:8000 node tests/boomerang_australia.browser.cjs
```

新增 `tests/boomerang_australia.browser.cjs`：1 真人 + 2 机器人完整四轮到终局，在 1440／1024／390／320px 采集 6 个阶段共 24 组布局指标与截图，并断言选牌、Esc 取消选择、Help 的 Esc 关闭、Explain 对 disabled 控件生效且不提交动作、桌面悬停提示。结果：24 组均无页面／面板横向溢出、无同类元素重叠；仅 `.boomerang-opponents`、`.boomerang-log ul`、`.boomerang-score-history` 三个刻意保留的滚动区被标记为内部滚动。截图与 `report.json` 位于 `build/boomerang-australia-ui/`。

390px 首屏高度由 1401px 降到 1186px，Confirm 回到首屏内。纯 UI 改动，未触碰规则与协议。

## 2026-11-25 图标语义与 UI 复核

### 改动

- 解决回旋镖同时代表投掷数字和文化活动的歧义：投掷接回保留 🪃，原住民文化统一改为 🎨。牌面上方的橙色数字带 🪃，下方蓝色活动用 🎨，手牌、本轮牌、活动选择、已用活动、轮末结果、历史、Help 和 Explain 保持一致。只改变显示，不改牌表、规则、计分或协议。
- 移除主手牌区额外的白色边框，游戏主体直接展示。手机手牌和本轮牌统一三列，数字与收益图标分别放在上方和下方；玩家保留全名断行，补充稳定的形状标记。
- 卡牌选择改为手牌容器内的半透明原地确认，保留所选地点、地区、数字和全部收益图标。Confirm / Cancel 紧邻显示，不再设置独立行动条。活动确认紧跟所选活动，Skip 保留独立直接操作，Next Round 不二次确认。
- 支持 Cancel、空白及 Esc 取消未提交选择，键盘选择后聚焦 Confirm，取消后焦点返回原卡牌。统一根据指针移动和 pointercancel 排除滚动误选，正常页面滚动不受阻。
- 移除各区重复的 ⓘ 按钮，改由 Explain 点选计分、旅行记录、活动、轮末结果与具体卡牌。卡牌解释包含实际地点、投掷数字、收藏品原值、动物配对分和活动；未知秘密牌只说明隐藏规则，不读取牌面。
- Help 增加中文 / English 切换，划分上手、计分、操作与变体三个章节。先解释获胜、每次行动、策略重点，再讲进阶规则，明确 🎨 与 🪃 的不同含义。对话框移入按需加载的 `static/games/boomerang_australia.html`，保留 Esc / Close 关闭。
- 更新游戏脚本、样式、模板与首页清单版本。保留工作区原有收藏相关改动，不调整共享样式、房间控制或后端逻辑。

### 验收

- 修改文件：`static/games/boomerang_australia.js`、`static/games/boomerang_australia.html`、`static/boomerang_australia.css`、`static/game_assets.js`、`static/index.html`、`tests/boomerang_australia.browser.cjs`、本文件。
- Chrome 桌面 / 触摸上下文检查 320、390、1024、1440px。四人局（1 真人 + 3 Bot）完整四轮，通过 8 个状态共 32 组布局断言，包括首轮选牌、原地确认、后续选牌、活动、活动确认、轮末、次轮、终局。无页面 / 面板横向溢出、非预期内容裁切、同级组件重叠或顶栏按钮换行。人工复核桌面、窄屏、原地确认、Help、活动与终局截图。
- 交互通过：图标区分、无重复说明按钮、Confirm / Cancel、Esc / 空白取消、键盘焦点、CDP 触摸滑动不误选、不发送动作、活动选择不提前提交、Skip、逐轮等待真人确认、轮末刷新重连、双语 Help 及三个章节、Help 的 Esc、具体卡牌 Explain、禁用活动 Explain 不提交、桌面 hover、手机三秒提示及连续替换。浏览器无脚本或控制台错误。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`：13 项通过。游戏 JS、资源清单及浏览器回归 JS 的 `node --check`、`node scripts/smoke_load.cjs boomerang_australia`、`git diff --check` 均通过。
- 浏览器命令：`ROOM_TEST_URL=http://127.0.0.1:8766 PLAYWRIGHT_MODULE=<playwright> node tests/boomerang_australia.browser.cjs`。截图、`report.json` 与日志位于忽略目录 `tmp/task104/icon-ui/` 和 `tmp/task104/icon-ui-run.log`。
- 已通过本次涉及的 DEV_GUIDE 布局和交互验收。未实测实体 iOS / Android、Windows 的字体和 Emoji，未重跑通用资源加载脚本或其他游戏回归，因此不声称跨设备、全项目的 DEV_GUIDE 全项验收完成。纯 UI 改动按规范未跑游戏逻辑或全量测试。


## 2026-12-06 Help 布局统一

保留本游戏原有的双语 Help、章节内容与 Explain，仅调整弹窗结构和样式：中／英与 Close 移至紧凑标题行右侧，章节栏不随正文滚动，正文独立滚动。

标题栏与章节栏固定，仅正文滚动；中／英／Close 单行紧凑排列。切换章节重置正文滚动，保留 Escape、关闭回焦与打开后返回基本规则，不修改游戏规则或服务端动作。

本游戏已纳入 Chrome 320、390、1024、1440px 的中英文、全部章节、滚动与关闭交互检查。完整修改文件、测试命令、结果及未测平台见 [共享验收记录](task185.md#2026-12-06-help-布局统一验收)；本记录不代表完整对局或全平台验收。
