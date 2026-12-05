# Task 213: 城堡嘉年华 · Castle Combo

## 范围与来源

- 参考聊天「寻找未收录短平快桌游」推荐的 Castle Combo（2024），实现基础版，2–5 人，九轮、每人九张角色、双市场和三乘三阵列，不含扩展。
- 英文规则书：<https://teseraru.com/images/items/2392014/castle_combo_rules_en.pdf>。78 张基础角色的名称、费用、盾徽、信使、能力和计分事实交叉核对 <https://github.com/gamepark/chateau-combo/tree/6b097d458c4710089f5eb1eef04387ace1094316/rules/src/material>。
- BGG：<https://boardgamegeek.com/boardgame/416851/castle-combo>。动态接口核验 averageweight 1.7371（445 票），房间显示 1.74。
- 卡牌事实存放于 `game/assets/castle_combo/catalog.json`，城堡与村庄各 39 张。独立实现规则和界面，不复制商业图片、字体、UI 素材或第三方程序实现；中文角色名为辅助译名，同时保留英文原名。
- 并行开发占用了原拟编号 212，本游戏改用 213，保留花田筑梦的 `designs/task212.md`。

## 规则与状态机

- 每人 15 金币、2 钥匙，随机首位玩家，之后顺时针固定顺序，信使从村庄开始。每轮每人招募一次，共九轮。
- 招募前最多用一把钥匙，二选一：移动信使到另一地，或弃掉并刷新信使当前所在地的三张市场牌。切换查看市场不改变信使位置。
- 正面招募支付现有阵列的叠加折扣，最低零；新牌的永久折扣只影响后续购买。也可免费背面放牌，获得六金币、两钥匙，不获得该牌任何印刷信息、能力或牌分，仍占位置。
- 首牌以内部原点表示，但不固定它在最终阵列中的位置。之后必须正交邻接，横向和纵向跨度均不超过三格，不移动已有牌。界面框位箭头只调整未固定的空白边界，能访问全部合法扩展方向。
- 新牌计入自身即时能力，双盾徽提供两个盾徽。行和列的并集只计交点一次。邻座效果只取左右相邻玩家中较高者，而非所有对手；对手资源赠送覆盖全部其他玩家。
- 六类能力：永久折扣、金币、钥匙、指定市场弃牌取印刷费用数量的资源、二选一、从供应向钱袋放金币。弃牌不受信使所在地限制。管家在超过两个未满钱袋时由玩家明确选择两个。
- 正面牌的信使图标在能力完全结算后移动信使，然后补满两地市场。无图标或背面牌不移动。对应牌库空时洗入公开弃牌；仍无法补足三张时整地关闭，其余市场牌移出游戏，信使固定在未关闭市场，钥匙仍能刷新但不能移动。
- 每轮结束进入 `round_over`，公开各人的本轮角色、落点和资源，全员 Next Round 才继续。逐人确认不递增决策号，最后一次确认推进阶段并递增，避免同时确认竞态。重复确认和迟到行动拒绝且不改状态。
- 九轮后剩余金币存入钱袋。基础版所有钱袋均为每金币两分，因此自动分配不会损失战略选择。`final_review` 逐张列出条件、数量、乘数与得分，加剩余钥匙每把一分；钱袋外金币平分判定，再同分共享胜利。全员确认前不结束房间、不允许 Play Again。

## 实现与 AI

- 单文件后端 `game/castle_combo.py`，严格服务端动作字段、阶段、身份、合法位置、资源和决策号校验。公开状态显式白名单，隐藏牌库顺序、随机种子和背面角色身份，机器人活动消息也不泄漏牌号。
- 深拷贝序列化，兼容 JSON 往返，保存二选一、弃牌、钱袋多选、轮末与最终确认阶段。房间注册、资源懒加载、标签、开发顺序、权重和战略 AI 标记一起维护。
- 专用启发式机器人枚举可见市场的正背面招募和合法位置，综合全部可能最终框位的当前组合分、钱袋容量、金币、钥匙、后续折扣与对手钥匙收益。钥匙比较换市场和刷新，二选一模拟即时收益，弃牌优先印刷费用，钱袋优先剩余容量。不窥牌库顺序，不声称最优策略。

## 界面与交互

- 原创纸色、森林绿和金色视觉，桌面双市场与阵列并列，手机市场 Tab、玩家阵列 Tab，主体直接在 Game 中，无额外外框、页面横向滚动或冗长主板规则。
- 选择角色、正背面和合法空位后，在该空位原地 Recruit / Cancel；钥匙操作在市场原地确认。空白和 Escape 取消本地预览。轮末与终局按钮不再二次确认，View board / Escape 只临时收起，并保留恢复入口。
- 共享双语 Help：先胜利条件、回合和重点，再分回合、阵列、能力、计分、图标与牌库固定 Tab。Explain 解释当前卡牌及禁用按钮，不执行被解释的动作。非交互图标悬停或点击提示，三秒消失。
- 颜色、形状和姓名标识玩家；完整姓名可查看。触摸位移超过阈值不算点击，抬起或取消在文档级处理。日志、弃牌和计分明细折叠且限高。非游戏 UI 使用英文，Help/Reconnect 同行。

## 验收记录

### 修改文件

- 新增规则与数据：`game/castle_combo.py`、`game/assets/castle_combo/catalog.json`。
- 新增界面：`static/games/castle_combo.js`、`static/games/castle_combo.css`、`static/games/castle_combo.html`。
- 新增测试和本设计：`tests/test_castle_combo.py`、`tests/castle_combo.browser.cjs`、`designs/task213.md`。
- 规则注册和元数据接线：`game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`。
- 房间、隐私、资源清单和缓存版本：`app.py`、`static/app.js`、`static/room.js`、`static/index.html`、`static/game_assets.js`、`static/games/shared.js`。
- BGG 查询登记：`scripts/bgg_weight_scrape.py`。共享文件仅加入本游戏所需接线，保留工作区同时进行的花田筑梦、璀璨和谐、政变和库玛搭搭改动；不修改根部 README，不创建提交或分支。

### 已验证（2026-12-02）

- 使用真实 Chrome headless，检查 320/390px 手机、1024/1440px 桌面和 320×568 短视窗。自动检测页面横向滚动、元素溢出、相邻元素重叠和 Help/Reconnect 同行；目视复核四档截图、五人满阵列、钱袋选择、原地招募确认、短屏终局与 Help。截图和日志仅保留在忽略目录 `tmp/castle-combo/`。
- 手机全 78 张角色分别验证市场牌、阵列牌和折后原价标签。额外检查五人长名字、全部钱袋、双盾徽、复杂公式、弃牌选择、二选一、旁观视图，以及展开日志/弃牌/分数明细。修复窄屏明细展开仍占三分之一宽的问题，展开项改为整行，非主要明细限高滚动。
- 双浏览器 Socket.IO 实际开房、准备、Start、市场选牌、背面放置、九轮完整对局、逐人/同时确认、轮末刷新重连、最终全员确认与 Room Control 的 Play Again。确认前重玩隐藏且服务端拒绝，确认后新房间保留玩家身份、清除旧阵列和结算窗口。
- 正背面招募原地确认/Cancel、空白/Escape 取消、换牌保留框位、框位四向合法扩展、切换市场不移动信使、钥匙确认、二选一、指定市场弃牌、钱袋多选的载荷和禁用状态。框位操作不发送行动，不移动已有牌。
- 中英文 Help 全部七个 Tab、紧凑固定标题和页签，Explain 解释动态角色与禁用钥匙按钮但不执行原操作，Escape 关闭。图标提示三秒消失，交互卡牌不冒提示。真实 CDP touchStart/touchMove/touchEnd 模拟滚动不误选，后续 tap 仍能选择。
- 游戏自身 28 项 Python 测试通过，覆盖全部基础能力和计分类型、非法动作原子性、严格整数及布尔边界、隐藏信息、存档/重连、牌库洗回与市场关闭、逐轮/终局闸门、身份保留重玩和完整机器人对局的牌数守恒。
- 另运行 2–5 人各 30 个种子的 120 场完整机器人对局，全部结束，覆盖招募、二选一、弃牌、钱袋多选、轮末和终局各阶段，约 18 秒。核验机器人不改变传入状态、不依赖未抽牌序。

### 检查命令与限制

- `python3 -m unittest tests.test_castle_combo tests.test_room_session tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata tests.test_frontend_style_assets`：94 项通过。
- `tests.test_help_contract.HelpContractTest` 限定 `migrated_games=['castle_combo']`：11 项通过。完整共享 Help 契约在并行开发的 `harmonies` 解释映射提取处失败，非本游戏失败，不修改其他游戏。
- `PLAYWRIGHT_MODULE=/Users/minimax/.cache/obg-playwright/node_modules/playwright-core ROOM_TEST_URL=http://127.0.0.1:8796 node tests/castle_combo.browser.cjs`：通过。测试服务器把 `DATA_DIR` 指向 `tmp/castle-combo/data`，不触碰已有 `.data`。
- 本游戏、共享接线和浏览器测试的 `node --check`，以及 `git diff --check`：通过。`python3 scripts/gen_dev_order.py` 已运行，开发顺序和更新时间覆盖本游戏。
- 已运行 BGG 抓取脚本；全量抓取一秒超时预算未取得本游戏值，使用同脚本的定向 20 秒请求成功返回 1.7371，房间显示 1.74，不用猜测值。
- `python3 -m unittest` 全量 5385 项，耗时 755 秒，16 个失败断言：既有 Ark Nova 6、Bomb Busters 4、Marrakech 标签 1、Halli Galli 4，以及并行开发 Harmonies 的 Help 契约 1。失败不在城堡嘉年华，未顺手修改无关功能。全量启动后补强的严格数值、重玩断言在最终 94 项定向测试重新通过。
- 公共 `tests/game_assets.browser.cjs` 在首页基线断言失败：它只允许 `shared.js`，现有首页还有 `shared_help.js` 和 `shared_effects.js`。本游戏浏览器回归单独通过空挂载点、懒加载和仅执行一次检查。旧 `scripts/smoke_load.cjs castle_combo` 没加载共享 Help 工厂而失败；以真实浏览器结果为准，不通过删掉必要依赖掩盖问题。
- 未运行 iOS Safari、Windows 或实体触摸设备，未做机器人胜率/最优性评测；不包含扩展。全员暂停是项目 DEV_GUIDE 要求，基础版等价的钱袋分配自动执行，上文与 Help 均明确说明。
- **DEV_GUIDE 合规声明**：本游戏适用的布局、Help/Explain、交互、资源加载、隐私、轮末与终局验收已通过。鉴于共享测试仍有上述失败与未覆盖平台，不宣称全仓零例外或所有检查全绿。
