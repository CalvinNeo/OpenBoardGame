# Task 205: Town 77

## 规则与来源

- 实现 Oink Games Town 77，1–5 人，49 枚七色与七形组合，不是 Town 66。
- 官方产品页：https://oinkgames.com/en/games/analog/town-77/
- 规则书公开预览：https://www.scribd.com/document/944409315/town77-manual-EN11-1
- 单人勘误：https://oinkgames.com/images/description/town-77/errata_town77.webp
- BGG：https://boardgamegeek.com/boardgame/402310/town-77
- 官方说明优先于第三方摘要。部分第三方错误地说空手立即赢，实际上空手退出后其他玩家继续，余牌相同者晚退出排名更高。

## 多人规则

初始每人四牌，另抽一枚先驱房屋放在左上角。共享固定 7×7 城镇。
每次放置必须共边相邻，横行及纵列中均不能重复颜色或形状，隔空格仍检查整行整列。
回合开始可把三枚同色或同形的手牌公开，放回袋中混洗，重新抽三枚。
若抽回后仍符合条件可继续换牌。四枚相同时自行选择三枚。
放一枚后，若空手则退出，不再抽牌。否则有袋牌时必须抽一枚，然后可秘密退回任意一枚手牌，或保留全部。
手牌总数只能持平或减少，不可增长。袋空则跳过补牌及弃牌。
无法放置时退出。全部退出才结束，先比较余牌少，再比较退出时间晚。
结束页面展示余牌、退出顺序和建造数，每人确认后界面开放重玩。

## 单人规则

49 枚面朝上分成 17、16、16 三堆，只能取各堆顶。
自行选堆顶作为左上角先驱，之后每次只能放一枚堆顶。
无任何可放堆顶或全部放完则结束，成绩为城镇内房屋总数（含先驱）。
采用官方勘误的约等分三堆，不使用误印的三堆各十二枚。

## 隐私与保存

对手只公开颜色背面、余牌数、退出与建造信息，隐藏形状与袋牌顺序。
弃牌日志不公开牌面，换牌只记录换出时已经公开的三枚。
公共视图不含随机种子。完整存档深拷贝，恢复后保留袋序及换牌随机计数。

## 专用 AI

AI 只读取和真人相同的 public view，不读取对手形状、袋序、随机种子或单人堆底。
枚举合法放置，评分剩余手牌可放数量、死牌风险、未知牌扩展性及对手公开颜色的封锁压力。
对排名前十的候选做第二步手牌搜索，避免消耗唯一落点。
补牌后比较弃牌后的手牌机动性，并按棋盘拥挤、死牌和对手余牌决定是否缩手。
三张换牌优先处理至少两枚死牌。单人评估可见堆顶及未知组合，不偷看未来堆顶。
为避免空袋或抽回原牌时无限换牌，AI 每回合最多换三次，并且不会重复换出相同组合。
开发期固定种子与随机合法策略对战 100 局，专用 AI 获胜 75 局。这只是开发基准，不是胜率保证。

## UI 设计与验收

城镇直接放在 Game 主体，不另套面板。原创 SVG 屋顶及颜色纹理标记，不使用商业 UI 资源。
七乘七棋盘全宽自适应，无缩放或内部拖拽。选牌、选格、邻近棋盘确认后提交，方向微调和 Escape/空白取消。
补牌后的弃牌决策就在手牌处完成。小型 Keep / Retire 控件不设独立 ACTION 面板。
Help 使用中英双语及基本规则、放置、手牌、单人章节。Explain 共用 task40 捕获与 disabled 解释机制。
被动信息支持 hover/focus 和移动点击三秒提示。对手名完整显示并允许换行。

## 实现文件

- 规则、公开视图、专用 AI 及存档：`game/town77.py`。
- 原创颜色纹理、屋顶形状及中英文名称：`game/assets/town77/catalog.json`。
- 游戏模板、样式和交互：`static/games/town77.html`、`static/games/town77.css`、`static/games/town77.js`。
- 游戏注册与导出：`game/definitions.py`、`game/__init__.py`。
- 策略 AI 标记、标签、开发顺序与更新时间：`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`。
- 资源按需加载、游戏状态分发、空挂载点及缓存版本：`static/game_assets.js`、`static/app.js`、`static/index.html`。
- 房间目录重量：`static/room.js`，BGG 原始值 1.7692，展示 1.77。来源配置在 `scripts/bgg_weight_scrape.py`。
- 房间隐私与生命周期：`app.py`，禁止活动存档下载/另存加载、凭座位令牌恢复冷房间、隐藏 seed 和机器人私有行动，重连恢复 AI，最终机器人确认后同步房间结束状态。
- 回归测试：`tests/test_town77.py`、`tests/town77.browser.cjs`。本设计与验收记录保存在 `designs/task205.md`。
- 保留工作区中其他游戏与文档的并行修改，不修改根部 README，不创建提交或分支。

## 2026-11-27 验收记录

### 布局与交互

- Chrome 实际浏览器桌面/触摸上下文检查 320、390、1024、1440px。单人、多人和终局页面均检查棋盘比例、按钮容器、标题栏 Help/Reconnect 同行以及无页面横向滚动。截图保存在忽略目录 `tmp/town77-qa/`，人工复核桌面与移动端布局。
- 棋盘直接作为 Game 主体，桌面棋盘优先、手机上下排列，无嵌套外框、独立 ACTION 区、内部小窗滚动或开局配置混入棋盘。姓名完整显示并允许换行，颜色和形状双重辨识。
- 验证选牌、合法格预览、方向微调、非法预览禁用提交、明确确认放置、Escape/空白取消、滑动不选牌、区域外抬起/取消、抽牌后保留或退回、三枚换牌、机器人响应和凭证刷新重连。
- 验证双语分章 Help、Escape 关闭、Explain 阻断实际操作、禁用 Build 按钮也能解释、被动 hover/focus/点击提示及三秒自动消失和连续点击更新。
- 验证单人三堆 17/16/16、多人最终排名和余牌展示、全员终局确认后才可 Play Again。独立异步测试覆盖最后一个确认者为机器人时房间状态更新。
- 房屋是固定方向的单格板块，方向微调用于移动预览；旋转不改变合法落点或效果，因此不提供没有规则意义的旋转操作。棋盘自适应全宽，无需缩放。

### 已通过检查

- `python3 -m unittest tests.test_town77 tests.test_room_session tests.test_ai_metadata tests.test_game_dev_order tests.test_game_updated_at tests.test_frontend_style_assets tests.test_help_contract tests.test_game_picker_contract -q`：104 项通过，其中 Town 77 专项 17 项。
- 专项覆盖牌张守恒、整行整列与隔空约束、非法行动原子性、补牌弃牌与空袋、空手退出与排名、换牌、隐藏信息、单人勘误、保存恢复、公开观察一致的 AI、1–5 人 AI 完局、换牌循环防护、房间隔离与终局确认。
- `ROOM_TEST_URL=http://127.0.0.1:8897 PLAYWRIGHT_MODULE=/tmp/obg-bomb-busters-qa/node_modules/playwright node tests/town77.browser.cjs`：真实浏览器验收通过。
- `node --check`：Town 77 脚本、浏览器测试以及改动的共享 `app.js`、`room.js`、`game_assets.js` 通过。
- `node scripts/smoke_load.cjs town77`：`LOAD_OK`。该检查仅验证初始化，不替代真实浏览器验收。
- `python3 scripts/gen_dev_order.py`：更新元数据。`python3 scripts/bgg_weight_scrape.py --timeout 2 --out /tmp/town77-weights-final.json`：查询 Town 77 的 averageweight 为 1.7692。
- `git diff --check`：通过。

### 未通过或未检查项

- 全量 `python3 -m unittest` 已尝试，运行约七分钟后中止，未得到全绿结果。独立 failfast 确认首个失败是既有 `tests.test_ark_nova_integration.ArkNovaIntegrationTests.test_action_composer_explains_why_submit_is_disabled`，期望的 `currentGameType === "ark_nova"` 在原 HEAD 的 `static/room.js` 中同样不存在。
- 通用 `tests/game_assets.browser.cjs:50` 的既有白名单只允许 `shared.js`，而原首页已经包含 `shared_help.js` 和 `shared_effects.js`，因此在资源加载流程前失败。本游戏单独检查了按需加载与实际初始化，不修改无关白名单。
- 另行检查发现既有 Marrakech 缺少游戏标签，`tests.test_game_tags` 不全绿；本次只添加 Town 77 标签，不修复无关游戏。
- 未实测实体 iOS/Android 设备和 Windows 字体。Chrome 触摸上下文不能等同于实体设备。
- 本次涉及的游戏布局与交互检查通过，未保留有意的 UI 规则例外；由于上述全局检查失败和未检查项，不能宣称 `DEV_GUIDE.md` 全项验收完成。
