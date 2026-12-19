# Task 204: Modern Art · 现代艺术

## 版本与规则依据

- 3–5 人经典基础版，五位艺术家为 Lite Metal / Yoko / Christin P. / Karl Gitter / Krypto。
- 规则依据：原版规则英译 <http://www.gamecabinet.com/sumoRulesBank/ModernArt.html>，
  并以 <https://en.wikipedia.org/wiki/Modern_Art_(game)> 交叉核对四轮、人气及累计价值。
- 70 张牌按艺术家分别为 12 / 13 / 14 / 15 / 16 张。拍卖类型分布和发牌数存于
  `game/assets/modern_art/catalog.json`。不使用商业画作或 UI 素材。
- 每人 100K。前三轮每人发牌：3 人 10/6/6，4 人 9/4/4，5 人 8/3/3，第四轮不发。
- 首座开始，按座次轮流上拍。空手跳过卖画回合但保留竞拍权。每轮从结束上一轮玩家的下一位开始。
- 公开拍不限报价顺序、允许重入。数字界面以所有其他玩家明确 Pass 代替口头落槌，不设网络倒计时。
- 一圈拍从拍卖师下一位开始，拍卖师最后行动。暗拍所有人秘密提交，允许 0，同价拍卖师优先，
  然后顺时针，提交不可更改。定价不得超过拍卖师资金，依次买或放弃，无人买则拍卖师向银行付款。
- 双拍第二张必须是同艺术家的非双拍。可以自己供两张，或由其他人依次补牌。
  补牌者主持、获得全部收入、由其下一位继续卖画。不采用部分误译中的平分收入规则。
  拍卖师自己买向银行付款，无人补牌则原拥有者免费取得。
- 第五幅展示立即结束本轮，不拍卖且不售卖，但计入人气。双拍的第四／第五幅都不拍卖。
  若第一张已经是第五幅，尚未展示的配牌仍留在手中。
- 人气平手从左到右优先。前三名增加价值 30/20/10K，仅本轮前三名可按历轮累计价值售画，
  其余为零。画廊清空、手牌保留。全员手牌耗尽时，在最后一张拍卖前提前终局。
- 每次成交、每轮售画、最终账目都等待所有人确认。最终公开完整收支，同现金并列获胜。
  最终确认前 `game_over` 仍为 false，不能重开。
- BGG <https://boardgamegeek.com/boardgame/118/modern-art> 本次抓取 averageweight 2.2743，
  Select Game 显示 2.27，已添加 auction / euro / bluffing 标签和策略 Bot 标记。
- 不包含三人虚拟第四家等可选变体。

## 状态与安全

- 单文件引擎 `game/modern_art.py`。游戏令牌、轮号、阶段步号拒绝重放和迟到请求。
  引擎内校验严格整数、牌权、轮次、余额和动作，即使关闭房间 schema 也不能绕过。
- 公共视图只下发本人的手牌与现金、他人手牌张数及公开画廊。旁观者没有私密数据。
  暗标在全部提交前仅公开提交名单，事件及 Bot 预告只含动作种类。
- 深拷贝 JSON 保存／恢复。有效原座位凭证可从磁盘冷恢复，保留未揭暗标。
  未完成对局禁止匿名下载原始存档和另建房读档，防止手牌、资金及暗标泄露。
- 最终账目满足 `100 + bank_income + auction_receipts - purchases == cash`。

## Bot

- 策略在 `game/modern_art.py` 的 `_ModernArtPolicy` 中实现，`bot_move` 只把本人公共视图交给策略。
  不读取其他人的手牌、现金、未揭暗标或真实牌库顺序，不需要模型或新增依赖。
- 根据牌组分布、历轮已展示数、本轮人气、自己的手牌以及对方公开手牌张数推断未见画作池。
  固定 32 个采样场景为对手分配可能的艺术家手牌，再模拟顺时针上拍到第五幅或手牌耗尽。
  模拟偏好人气、历史价值和已有画廊，但不声称能准确预知真人行为。
- 每个场景严格按前三名与从左到右同分顺序计算价值。本轮未进前三时，即使历史很贵也估值为零。
  以均值扣除波动折价作为买入价值，双拍按两幅结算，预测结果在单次决策内按人气变化和先手缓存。
- 枚举不重复的单画及自己可组成的双拍，对比不同上拍方案的预期画廊收益、销售收入、对手所得和
  留牌机会成本。直接结束本轮时精确评估当前画廊结算，避免盲目为对手锁定收益。
  双拍补牌并非必选，会比较主持整组拍卖与放弃的效果，也会拒绝对己不利的第五幅配牌。
- 公开拍只加到最小合法价，不无谓跳价。一圈拍早位适当抢价，最后一位只须超过当前最高价。
  买自己的画会损失卖给对手的机会收益，因此自买限价比买对手的画更谨慎。
- 暗拍独立采样 48 组对手报价，评估可负担整数报价的相对收益，正确处理拍卖师优先的平手次序。
  定价拍枚举价格，权衡顺次被购买的可能收益和全员拒绝后自己必须向银行付款的风险。
- 资金管理保留适量前期流动资金，最后一轮释放储备，所有出价及定价均受实际现金约束。
  相对收益目标对最后一轮增加对手得益惩罚，但不是完整胜率搜索或强解。
- 使用本人可见局面导出的本地确定性随机源，不改变全局随机状态，不修改输入状态或视图。
  同一信息集的隐藏牌置换、对手余额变化和暗标金额变化不会改变决策。

### 策略回归与对测（2026-11-26）

- 本轮修改仅 `game/modern_art.py`、`tests/test_modern_art.py`、
  `scripts/benchmark_modern_art_ai.py` 及本设计说明，无规则、资源协议或 UI 改动。
- `python3 -m unittest tests.test_modern_art tests.test_modern_art_integration tests.test_ai_metadata`
  共 34 项通过，新增 9 项策略回归：确定性／输入不变、防偷看、前三价值归零、控轮、
  自买成本、最小加价、低价值拒买／零暗标、拒绝有害补牌、余额和无行动状态。
- `STRATEGIC_AI_GAME_IDS` 原已含 modern_art，维持 Select Game 的策略 Bot 标记，无需改公共元数据。
- `scripts/benchmark_modern_art_ai.py` 保留升级前策略作为基线，每局仅一个新策略，逐一轮换所有座位。
  固定牌序、不借用真实暗牌，校验所有行动合法、无停滞。胜率计入平手的分摊胜分，不代表对真人胜率。
- 初测种子 0–3 共 48 局后，用独立种子 100–111 共 144 局复测，结果如下：

| 人数 | 对测局数 | 新策略胜分率 | 均势参考 | 平均领先最强对手现金 |
| --- | --- | --- | --- | --- |
| 3 | 36 | 75.00% | 33.33% | +102.97K |
| 4 | 48 | 81.25% | 25.00% | +79.71K |
| 5 | 60 | 72.50% | 20.00% | +37.15K |

- 144 局 15,877 次新策略决策，平均 1.930ms、P95 4.770ms、最大 23.664ms，均为本机测量。
  完整原始对测记录位于忽略目录 `tmp/modern-art-ai-heldout.json`。
- 复现命令：`python3 scripts/benchmark_modern_art_ai.py --seeds 12 --seed-start 100 --json tmp/modern-art-ai-heldout.json`。
- 游戏规则、公开视图和前端未变，因此本轮不重复 UI 验收或全量无关游戏逻辑测试。
  种子 200–204 的 15 局全新策略自对弈（3 / 4 / 5 人各 5 局）全部完成，逐步校验现金非负和收支守恒。
  三个改动 Python 文件的 `py_compile` 与 `git diff --check` 通过。

## 前端与 Room Control

- `static/games/modern_art.html/.css/.js` 按需加载，首页仅空容器及 header 挂载点。
  IIFE 隔离变量，公开函数带 ModernArt 前缀。注册监听后同步房间及最近游戏状态。
- Game 主区依次显示五列市场、当前拍品或结算、私密手牌。无拍品时不留空拍卖台。
  画廊和折叠历史在桌面放于侧边，手机移到主区之后；手牌保持三列并随整页滚动，不设限高。
- 市场的每位艺术家上排逐轮显示此前各轮的加值（单位 K），下排显示上拍数与本轮单幅银行价格。
  本轮价格为 0K 时上排置灰，结算暂停时上排不重复本轮加值。四幅时突出张数，悬停／触摸或 Explain 可查看含义。
  拍品和手牌用右上角标记单幅估值，报价区同时显示整组估值。结算时手牌不显示估值。
- 确认条紧跟最后选中的画作行，不遮挡卡牌。双拍标出可配的画，收官拍品预告本轮不会成交。
  Cancel、Escape 或空白取消，拖动不选牌。报价输入与单位、提交按钮同行，无独立 ACTION 区。
- 双语 Help 先讲胜负、回合和重点，再分流程、拍卖、双拍、结算。标题栏的中／英／Close 同行，
  页签固定在正文上方。发牌用表格，银行结算用实例。Explain 解释当前估值与操作后果，含禁用控件。
  非交互信息可悬停查看，触摸提示三秒后关闭。Hint 位于 Help 左侧，只用本人的公共视图生成双语建议，
  不提交操作，不改变 Bot 策略，也不读取别人的隐私信息。
- 暗标同时揭晓金额并高亮本人。Continue 紧跟成交结果，Next Round／Confirm results 紧跟轮末或终局账目，
  全员确认才继续或允许 Play Again。RC 使用公共折叠、Explain、轮到本人提醒和重连约定。

## 文件清单

- 新增规则与数据：`game/modern_art.py`、`game/assets/modern_art/catalog.json`。
- 新增界面：`static/games/modern_art.js`、`static/games/modern_art.html`、`static/games/modern_art.css`。
- 新增测试：`tests/test_modern_art.py`、`tests/test_modern_art_integration.py`、
  `tests/modern_art.browser.cjs`、`tests/modern_art_ui_fixtures.py`，设计说明为本文件。
- 必要集成：`game/definitions.py`、`game/__init__.py`、`game/ai_metadata.py`、`game/tags.py`、
  `game/dev_order.json`、`game/updated_at.json`、`app.py`、`static/app.js`、`static/room.js`、
  `static/game_assets.js`、`static/index.html`、`scripts/bgg_weight_scrape.py`。
- 未修改根 README、共享 CSS 或其他游戏规则。保留同工作区中其他聊天进行的修改与暂存状态。
  `task203.md` 同时被种豆得金使用，故本游戏说明改为下一个空闲编号 204，不覆盖其文档。

## UI 验收与测试

- 21 项规则／联机测试通过，包含五种拍卖、双拍收入、第五幅、累计价值、提前终局、
  私密投影、非法输入、重放、关闭 schema 时校验、冷重连、存档保护及最终确认。
- 98 项相关测试通过：上述两模块、Help、frontend_style_assets、game_dev_order、
  game_updated_at、ai_metadata、room_session。
- 真实 Chrome 检查 320 / 390 / 1024 / 1440px，11 种状态覆盖五人、五类拍卖、暗标等待、
  成交、轮末、终局和旁观者。断言页面无横向滚动、元素无溢出／交叠、Help 与 Reconnect 同行。
- 双语 Help／标签／Escape、Explain 禁用卡牌、选择取消、3 秒 tooltip、触摸选择与原生滑动、
  三人完整四轮、页面刷新重连、最终确认、Play Again 和切换游戏隐藏全部通过。
- 已人工目视复核桌面、手机、双语 Help、结算和触摸截图。初次发现低对比度已修正并复验。
- 测试服务独立使用 8806 端口。55 张截图在忽略目录 `tmp/modern-art-ui/`。
- BGG 脚本、开发顺序生成、JS syntax 与 `git diff --check` 已运行。
- 共享资源浏览器测试因 `tests/game_assets.browser.cjs:50` 旧白名单仅允许 `shared.js`，
  而首页已有 `shared_help.js` 与 `shared_effects.js`，在本次游戏加载前失败，未修无关断言。
  本游戏自身真实懒加载、重连和切换均通过。
- 标签检查仍发现既有 Marrakech 缺少标签，Modern Art 标签完整，未扩大范围修复。
- 全量 `python3 -m unittest` 运行 5111 项，16 项失败：Ark Nova 集成 5 项、地图产物 1 项、
  Bomb Busters 任务 45／组合数量 4 项、Marrakech 标签 1 项、Halli Galli 4 项，均为此前已有失败。
  另 1 项为并行新增 Bohnanza 时全量进程已缓存旧 updated_at 造成目录元数据缺失，随后单独复验通过。
  未修改这些无关规则或断言，最终 98 项相关回归全部通过。
- 额外 30 局固定种子 Bot 压测通过，3 / 4 / 5 人各 10 局，均无卡死、非法行动或负现金。
- 早期验收仅检查了手牌内部滚动位置，未发现限高手牌违反主交互区域应随页面展开的规定；
  这不是允许的 UI 例外，也不能以无横向溢出替代该条验收。后续修正取消此内部滚动设计。
- 实体 iOS / Android、Windows 字体和安全区未实测。
  因上述共享检查与设备缺口，不宣称 DEV_GUIDE 全项验收通过。

### 2026-11-26 手牌展开修正

- 原先为了压缩高度给主要操作区设置限高与内部滚动，错误地把紧凑布局放在主交互区域展开规则之前。
  本次移除桌面与手机手牌的限高、内部滚动和滚动条占位；只保留辅助 History 的折叠滚动。
- 确认条改为网格中的正常流元素，放在最后点选画作所在行的下方，不再绝对定位覆盖底部画作。
  选牌复用卡牌节点，维护焦点和可见画作的页面位置；窗口宽度变化时重新定位确认条。
  同步更新复用卡牌的 Explain 内容，避免人气变化后仍解释旧数值。
- 修改文件：`static/games/modern_art.css`、`static/games/modern_art.html`、`static/games/modern_art.js`、
  `static/game_assets.js`、`static/index.html`、`tests/modern_art.browser.cjs`、
  `tests/modern_art_ui_fixtures.py` 及本文件。资源版本更新为 3，首页清单版本为 345。
- 真实 Chrome 检查 320 / 390 / 1024 / 1440px，新增 22 张长手牌场景并人工查看四种宽度截图。
  验证全部画作展开、页面无横向滚动、确认条不遮挡卡牌、首／中／末行选择与 Escape 不跳页、
  Cancel／空白取消、双拍跨行选择、同一步状态更新保留选择及跨宽度重新排布。
- 320 / 390px 触摸上下文原生滑动实际改变页面滚动位置，手牌 scrollTop 始终为零，滑动不误选。
  滚轮同样滚动页面；宽屏全部手牌已在一屏内时不要求无意义的额外滚动。
- `tests/modern_art.browser.cjs` 全部通过，包含 12 种状态、双语 Help、禁用按钮 Explain、
  tooltip、三人完整四轮、刷新重连、Play Again 和切换游戏；截图保存在忽略目录 `tmp/modern-art-ui/`。
- 13 项前端样式／Help 合约、改动 JS 的 `node --check` 与 `git diff --check` 通过。
  本次仅调整 UI，没有运行规则／AI 或全量逻辑测试，没有修改既有 DEV_GUIDE 本地改动。
- 本次所涉主板展开、原地确认与滚动交互符合 DEV_GUIDE；未增加游戏特例。
  未重跑上述共享资源浏览器测试，实体 iOS / Android、Windows 字体与安全区仍未实测，
  因而不宣称 DEV_GUIDE 全项验收完成。

### 2026-12-15 Help 与棋盘改版验收

- 修改 `static/games/modern_art.js`、`static/games/modern_art.html`、`static/games/modern_art.css`、
  `static/game_assets.js`、`static/index.html`、`tests/modern_art.browser.cjs`、
  `tests/modern_art_ui_fixtures.py` 与本文件。游戏资源版本 4，首页清单版本 499。未改后端、Bot 或公共样式。
- Chrome 在 320／390／1024／1440px 对 16 种状态做布局断言并目视复核手机和桌面截图。320／390px
  触摸验证 22 张手牌整页滑动无误选；568px 高视口首屏至少露出两整行手牌。Hint、Help、Reconnect 同行。
- 双语 Help 验证三条基本规则、五个页签、短视口正文滚动时标题栏和页签不动，以及 Close／Escape 和焦点恢复。
  Hint 验证按拍卖状态更新和切换游戏关闭。Explain 验证禁用牌，选牌验证跨行双拍、取消、拖出区域与窗口变宽。
- `tests/modern_art.browser.cjs` 通过：三个浏览器客户端用真实控件完成四轮、逐次确认、刷新重连和重开。
  截图位于忽略目录 `tmp/modern-art-ui/`。共享 Help 浏览器验证 44／44，前端样式、Help、Hint、
  脚本命名合约无失败（22 项，3 处既有跳过），改动 JS 的 `node --check` 和 `git diff --check` 通过。
- 本次涉及的关键布局与交互已按两份规范核对，无新增 UI 例外。共享资源浏览器测试仍在首页旧白名单处失败
  （`tests/game_assets.browser.cjs:50` 未包含既有 `shared_help.js`、`shared_effects.js`），本游戏懒加载已单独通过。
  未实测实体移动设备与 Windows，也未运行全量游戏逻辑测试，不宣称 DEV_GUIDE 全项验收通过。

### Market 价格分行验收

- 修改 `static/games/modern_art.js`、`static/games/modern_art.html`、`static/games/modern_art.css`、
  `static/game_assets.js`、`static/index.html`、`tests/modern_art.browser.cjs`、`tests/modern_art_ui_fixtures.py` 与本文件。
  现代艺术资源版本 5，首页清单版本 577。保留其他游戏改动，不修改规则、AI 或公共样式。
- Chrome 在 320／390／1024／1440px 检查 18 种局面并目视复核市场截图：三轮历史加值与三位数单价不溢出，
  单价从 0K 变为正数时恢复历史颜色，结算不重复显示本轮加值。触摸提示验证灰显含义和自动关闭。
- `tests/modern_art.browser.cjs` 通过，覆盖手牌整页滑动、Help／Hint／Explain、完整对局、重连和重开。
  前端样式／Help 合约 16 项（12 通过、4 跳过）、修改脚本的 `node --check` 与 `git diff --check` 无失败。
  截图位于忽略目录 `tmp/modern-art-market/`。
- 本次相关布局与交互符合 `DEV_GUIDE.md`，无新增例外。未实测实体手机或 Windows，未重跑共享资源浏览器测试或全量游戏逻辑测试。
