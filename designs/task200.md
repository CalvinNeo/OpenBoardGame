# Task 200: 骰子街 Machi Koro

## 范围与规则依据

- 游戏 ID：`machi_koro`。实现第一代原版、港口 Harbor、豪华街 Millionaire's Row，不混入 Machi Koro 2 或 Bright Lights, Big City 的替换牌。
- 2–5 人，默认同时启用两套扩展。五人原版 / 仅豪华街沿用港口附带的第五人起始材料，不引入港口地标或市政厅。
- 原版规则：https://www.rulespal.com/machi-koro/rulebook
- 港口规则（2019 合集规则转录）：https://www.rulespal.com/machi-koro-harbor/rulebook
- 豪华街规则（同一合集）：https://www.rulespal.com/machi-koro-millionaires-row/rulebook
- 扩展说明书未收录的牌面文字交叉参考：https://github.com/kevinddchen/machikoro/blob/main/src/game/establishments/metadata.ts 。采用上述 2019 版寿司店费用 4，不使用该参考实现的费用 2。家庭餐厅按原版牌面收取 2。
- 不使用商业插画、商用 UI 素材或额外字体。采用自制 CSS 城市、骰面 Unicode 与系统 Emoji。
- BGG：https://boardgamegeek.com/boardgame/143884/machi-koro 。已通过 `scripts/bgg_weight_scrape.py` 查询 `averageweight=1.5191`，选择器使用 `1.52`。

## 配置和开局

- `edition`: `base`、`harbor`、`millionaires`、`all`，默认 `all`。
- `market`: `variable` 或 `all`。默认扩展版使用十种设施的可变市场，原版未指定市场时使用全设施市场。UI 切换版本时同步推荐市场，仍可手动改选。
- Edition 与 Market 在 Room Control → Room 中配置，不放在游戏主板；仅大厅可见，开局后隐藏。
- `seed` 仅用于测试和服务端随机流，不公开到 `room:state` 或 `game:state`，也不进入公开配置。
- 每位玩家三金币、一张麦田、一张面包店。按座位顺序行动。
- 原版 15 种设施，港口增加 10 种，豪华街增加 14 种，共 39 种。普通设施每种六张，紫色重要设施每种按人数加入。起始麦田、面包店独立于市场牌。
- 可变市场洗混全部启用的供应牌，抽到十种设施，重复类型叠放。买空一堆后补足十种，牌库耗尽时保留剩余市场。全设施模式直接提供全部启用类型。

## 规则和状态机

1. `roll` 选择一骰或两骰，两骰要求火车站。广播塔进入 `reroll`，可保留或重掷全部骰子一次，可以改变允许的骰子数量。
2. 总和至少十且有港口时进入 `harbor`，选择是否加二。只改变触发总和，不改变骰面、对子或金枪鱼额外骰。
3. 按逆时针座次自动支付其他玩家红色设施，先收费后收入，不能透支，也不补付。
4. 结算蓝绿设施，最后紫色。同阶段有多项可排序效果时进入 `income`，点设施直接触发。拆迁公司先于其他蓝绿设施，贷款公司先于一般银行收入。搬家公司在一般蓝绿收入后统一锁定触发数量，防止送出尚未结算的搬家公司导致少触发。
5. 电视台、商务中心、拆迁、搬家、装修公司和展览馆进入 `choose`，由服务端提供合法选择。商务中心与展览馆可跳过，拆迁和搬家按牌效执行。
6. 收益全部处理完后，港口版市政厅仅在当前玩家金币为零时补一金币。市政厅不是地标，不参与数量门槛。
7. `build` 最多购买一张设施或一座地标，也可不建造。每种紫色设施每人最多一张。贷款公司费用为负五，购买时获得五金币。不建造且已有机场时获得十金币。
8. 建成全部地标立即获胜。否则持有科技公司且有金币时进入 `invest`，选择投资恰好一金币或跳过。投资不能取回、消费或被公园均分。
9. 最终两骰为对子且已建游乐园时额外行动，地标效果建成即生效。所有座位及其额外回合完成后进入 `round_summary`，显示每人金币变化、地标和本轮建造，所有玩家确认 Next Round 才继续。Bot 自动确认，人类不能被跳过。

## 扩展细节

- 花店按花田数计收益，购物中心使每张花田的收益由一变二。其他商店及餐饮按每张设施加一。
- 鲭鱼船、金枪鱼船和寿司店要求设施所有者已建港口。所有被触发的金枪鱼船共用一次额外两骰，同玩家多艘按数量倍增。额外骰不触发广播塔、设施或游乐园。
- 玉米田、杂货店要求所有者已建地标少于二。法国餐厅要求当前玩家至少二座，私人俱乐部要求至少三座。
- 拆迁必须选择一座已有地标，每次拆除获得八金币。后续设施用拆除后的地标状态判断门槛和购物中心加成。
- 每张设施有稳定 `uid` 和独立 `closed` 装修状态。装修中的牌下次符合触发时只复业，仍计入组合所需数量。交换、赠送保持卡牌身份和装修状态。
- 酿酒厂无葡萄园时仍停业。多家酿酒厂分别保留装修状态。
- 搬家公司可送出自身，已锁定的其他搬家触发不因卡牌转移丢失。每次转移后重新提供仍合法的赠送选项。
- 装修公司可选任意启用的非紫色类型，包括无人持有的类型。仅按新关闭的对手牌收费，不向已关闭牌重复收费。
- 展览馆退回公开供应后，额外触发自己的一张非紫色牌。不触发其他人的同类牌。选中装修牌只使该牌复业，红牌在自己的回合不产生收费。
- 公园均分现金，向上取整，银行补差，不移动科技投资。税务局十金币门槛及取半均按当时现金计算。

## 机器人

- 使用 `game/machi_koro_ai.py` 专用策略，不是随机或首合法策略。
- 根据骰子分布、港口可选加二、对手餐饮、所有者类别数、组合收益和购物中心评估设施与骰子数量。
- 广播塔比较保留结果与重掷期望。交换和搬家评估交出及获得设施的引擎价值，装修优先封锁对手。
- 前期发展引擎，随后储蓄完成地标。科技投资有限额，避免吞掉建造资金。市场与掷骰策略不读取隐藏牌库或种子。
- 已加入 `STRATEGIC_AI_GAME_IDS`，选择游戏显示机器人标记。
- 192 局确定性压力测试覆盖四种版本、两种市场、2/3/4/5 人、六个种子，全部完成，最长 252 轮。

## 前端与 DEV_GUIDE 验收

- 游戏内容直接置于共享 Game 面板，JS / CSS / HTML 懒加载。仅必要的注册、分发和配置接口进入公共文件。
- 顶部玩家现金与地标、掷骰、地标及市场。市场卡将触发数放顶部、价格放左下、收益放右下。颜色同时显示文字，不仅依赖色彩。
- 原地 Buy / Cancel 确认，Escape 和空白取消。筛选及购买选择不将市场滚动归零。市场独立限高滚动，历史及城市详情折叠，不产生页面横向滚动。
- 特殊选择紧邻地标与市场，不创建通用 ACTION 区。交易使用分级选单而非枚举上千条交易，避免移动端来回翻页。
- 共用双语 Help，基础胜利/回合/重点三句话，分章切换。Explain 支持禁用控件、阻止原操作、解释后退出及 Escape。无批量小 i 图标。
- 非交互信息支持鼠标悬停与移动端点按三秒浮层。滚动手势不会选中卡片。没有地图拖动或缩放，因此不添加无意义的 Fit / Origin 控件。
- Chrome / Playwright 真实浏览器检查 320、390、1024、1440px，并检查卡片文字、按钮和价格收益无溢出重叠。已人工查看这四档截图及 320px 商务中心目标选择。
- 已验收：双语 Help / tabs / Escape、disabled Explain 不执行操作、tooltip 自动消失、购买取消及提交、空白取消、地标原地确认、市场触摸滚动不误选、选卡保留滚动、双人轮末等待、刷新重连、查看对手城市、商务中心三级选择、Bot 执行回合及自动确认、默认十种可变市场及全设施市场。
- 截图和临时服务器数据仅保存在忽略目录 `tmp/machi_koro/`，不进入补丁。
- 实机 iOS Safari、Android Chrome 和 Windows 字体未实测，使用系统兼容 Emoji 与 Unicode，不宣称这些设备已通过。

## 文件清单

- 规则：`game/machi_koro.py`、`game/machi_koro_data.py`、`game/machi_koro_ai.py`。
- 游戏 UI：`static/games/machi_koro.html`、`static/games/machi_koro.css`、`static/games/machi_koro.js`。
- 注册与元数据：`game/definitions.py`、`game/__init__.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`。
- 房间集成：`app.py`（只增加该游戏随机种子的过滤）、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/games/shared.js`、`static/room.js`。
- BGG：`scripts/bgg_weight_scrape.py`。
- 测试：`tests/test_machi_koro.py`、`tests/test_machi_koro_room.py`、`tests/machi_koro.browser.cjs`。
- 设计与验收：本文件 `designs/task200.md`。没有修改根部 README 或现有无关未跟踪文件。

## 验证记录

- `tmp/manila-ai-venv/bin/python -m unittest tests.test_machi_koro tests.test_machi_koro_room tests.test_room_session tests.test_frontend_style_assets tests.test_help_contract tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata`。
- `node --check` 检查游戏、公共分发、配置桥接及资源清单脚本。`node scripts/smoke_load.cjs machi_koro` 检查初始化。
- `PLAYWRIGHT_MODULE=<existing playwright> node tests/machi_koro.browser.cjs` 检查真实浏览器交互与四档宽度。
- `python3 scripts/bgg_weight_scrape.py --timeout 3 --out tmp/machi_koro/weights.json` 已返回 `1.5191`。`python scripts/gen_dev_order.py` 已运行，仅保留本游戏的生成元数据变化。
- 最终聚焦检查 105 项通过，其中本游戏规则与房间测试 28 项通过。192 局种子压力对局全部完成。
- 全量 Python 回归运行 4930 项，15 项失败、1 项跳过。失败来自 Ark Nova（六项 UI/地图静态契约）、Bomb Busters（任务 45 的四项失败）、Marrakech 标签缺失（一项）及 Halli Galli（四项）。没有改动这些游戏的规则、资源或测试，不顺带修复。
- 共享资源浏览器脚本在第 50 行失败，仍假设首页只有 `shared.js`，但当前首页原本已同时加载 `shared_help.js` 和 `shared_effects.js`。本游戏懒加载、跨刷新恢复和实际页面交互由专用浏览器脚本通过。
- `tests.test_game_tags` 的全注册检查原本缺少 `marrakech` 标签，本次没有借机修改其他游戏分类。
- 本次游戏 UI 的布局、交互及 Help/Explain 验收通过，未采用 UI 例外。由于全局测试及共享浏览器检查未全绿，不将整个仓库描述为完全通过 DEV_GUIDE 全部检查。

## 2026-11-22 移动端紧凑布局与掷骰工具栏

- 修改 `static/games/machi_koro.css`、`static/games/machi_koro.js`、`static/game_assets.js`、`static/index.html`、`tests/machi_koro.browser.cjs` 和本设计文档，未修改规则或其他游戏。
- 手机地标改为三列矮条，图标与名称/价格并排。六地标默认总高 101px，购买确认时仅必要行增高，保留 Buy / Cancel。确认按钮在四档宽度下无裁切或相互覆盖。
- 手机市场卡减少内部留白，实测默认卡高 96px，保留中英文卡名、触发点数、类别、价格、收益与库存。筛选压为单行，玩家摘要和段落间距同步收紧。
- 掷骰不再保留独立大块：掷骰前隐藏无意义的占位骰子，直接显示 Roll 1 / Roll 2。掷骰后使用小骰面和合计点数，与重掷、保留、港口和投资按钮同排。
- 操作按钮已经表达的阶段提示只对视觉隐藏，仍保留状态直播区域的文字。非本人回合显示等待提示，不再占用一排禁用操作按钮。Help / Explain、骰子浮层、滚动手势、原地确认与轮末等待保持原逻辑。
- 320px、390px 实测掷骰工具栏高 45px。320/390/1024/1440px 均检查一骰/双骰、重掷、港口加二和投资工具栏不超过 48px，无按钮文字裁切或页面横向滚动。
- 扩充真实浏览器断言，覆盖手机地标/卡牌/筛选高度、四档确认弹层边界、非本人回合控件收起及五人长名字摘要。专用浏览器回归全部通过，并人工复核 320/390px 主界面、320px 重掷/港口及 1024/1440px 界面截图。
- `tests.test_frontend_style_assets` 与 `tests.test_help_contract` 共 13 项通过。`node --check`（游戏脚本、清单和浏览器测试）、`node scripts/smoke_load.cjs machi_koro`、`git diff --check` 通过。
- 本次按 DEV_GUIDE 完成所涉及的 UI 布局和交互验收，不引入 UI 例外。UI-only 未重跑游戏逻辑/全量测试，前述全局既有失败不在本次修复范围。真机 iOS/Android 与 Windows 字体仍未实测。
- 资源版本：游戏 JS / CSS 更新为 `v=2`，首页清单更新为 `v=313`，保留其他游戏已有资源版本。

## 2026-11-22 Roll 按钮移至地标标题右侧

- 修改文件：`static/games/machi_koro.html`、`static/games/machi_koro.css`、`static/games/machi_koro.js`、`static/game_assets.js`、`static/index.html`、`tests/machi_koro.browser.cjs` 和本设计文档。未修改规则或其他游戏。
- 本人掷骰阶段将原有 Roll 1 / Roll 2 按钮移到 Landmarks 标题右侧，与建造进度同行；复用原按钮和事件，不生成重复控件。独立掷骰工具栏隐藏，高度为 0px。其他阶段的重掷、港口及投资操作仍回到原紧凑工具栏，非本人回合保留等待提示。
- 真实浏览器验证 320/390/1024/1440px 的一骰及双骰布局，无标题、进度与按钮重叠，无按钮裁切或页面横向滚动；人工复核四档截图。手机地标区仍为 101px，市场卡仍为 96px。
- 专用浏览器回归通过，涵盖实际掷骰、购买、阶段切换、重掷、港口、投资、Help / Explain、Escape、原地确认、触摸滚动、刷新恢复、Bot 与五人布局。
- `tests.test_frontend_style_assets` 与 `tests.test_help_contract` 共 13 项通过；游戏脚本、资源清单和浏览器测试的 `node --check`、`node scripts/smoke_load.cjs machi_koro` 及 `git diff --check` 通过。
- 资源版本：游戏 JS / CSS 为 `v=3`，模板为 `v=2`，首页清单为 `v=317`，保留其他资源已有版本。
- 本次按 DEV_GUIDE 完成所涉及的 UI 布局和交互验收，无新增 UI 例外。UI-only 未重跑游戏逻辑或全量测试；真机 iOS/Android 和 Windows 字体未实测，前述全局既有失败不在本次范围。

## 2026-11-23 开局配置移入 Room

- 从主板欢迎界面移除 Edition / Market，改由游戏懒加载模板填入 Room 配置卡，保留原有版本、市场推荐、权限及开局载荷。缩短扩展选项文字，并注明每个版本均包含基础版，避免窄 RC 中截断。
- 仅对应大厅显示配置卡；开局、离房、切换游戏后隐藏。重连身份事件后重新计算原有首席配置权限，避免从另一个身份切回后控件一直禁用；游戏状态同步实际配置。
- 修改：`static/games/machi_koro.html`、`static/games/machi_koro.js`、`tests/machi_koro.browser.cjs`、本文件；共同修改：`DEV_GUIDE.md`、`designs/room_control.md`、`static/index.html`、`static/game_assets.js`，新增 `tests/game_setup_location.browser.cjs`。未修改规则、AI 或 CSS。
- Chrome 320 / 390 / 1024 / 1440px 检查并目视复核配置区，无内容或页面横向溢出。新增回归覆盖懒加载、Ready 不重置、切房隐藏与切回可编辑、实际 Harbor / 全市场载荷、开局隐藏及刷新重连，全部通过。
- `tests/machi_koro.browser.cjs` 完整回归通过：实际开局与掷骰、购买确认／取消、轮末暂停、重连、Bot、双语 Help / Explain / Escape、触摸滚动和四档局内布局。
- 前端样式与 Help 契约共 13 项、相关 `node --check`、`node scripts/smoke_load.cjs machi_koro`、`git diff --check` 通过。本次纯 UI 不运行游戏逻辑或全量套件。
- 本次涉及的 DEV_GUIDE 布局与交互验收通过，无新增 UI 例外；截图在忽略目录 `tmp/game-setup-location/`。未实测实体 iOS / Android、Windows 字体；不宣称已完成跨平台真机全部验收。

## 2026-12-08 当前局势 Hint

### 交互与实现

- 在问号 Help 左侧增加 Hint，不新增常驻行动面板，不改变 Roll 在 Landmarks 右侧的紧凑布局。弹窗提供当前局势、前三项优先行动及理由，其余合法选择折叠显示，支持中英切换、Close、Escape、遮罩关闭、键盘焦点限制和关闭后回到入口。
- 新增纯前端 `getMachiKoroHints`，只读取当前查看者收到的公开状态、合法行动、市场库存、可结算实例和服务端选择列表。不读取牌库顺序或随机种子，不请求模型，不发送游戏行动，不改变 Bot 策略。
- 覆盖一骰/两骰、广播塔重掷/保留、港口加二/不加、收益顺序、设施及地标建造、机场存钱、科技投资，以及电视台、商务中心、拆迁、搬家、装修公司和展览馆的扩展选择。未轮到自己、旁观、大厅、轮末已确认和游戏结束时不编造可行动项。
- 建造最后一座地标的即时胜利优先级最高。设施按当前组合、开销和各玩家可掷骰数估算收益，兼顾对手红色收费、地标领先压力、机场和现金缺口。掷骰比较点数分布和港口选择，游乐园额外回合作启发式加权。目标选择考虑实际可收金币、重建成本、交换前后组合、装修自损及展览馆的消耗。
- 建造期的每轮收益采用各玩家可选骰数中的乐观估值，不保证对手照此掷骰。复杂收益顺序、连锁及间接价值只作近似，弹窗明确提示估值局限，不预测未来骰点或隐藏牌。装修牌本次仅复业；搬家奖励已在进入赠送选择前发放，理由不会再次计入奖励。贷款、机场存钱均明确占用本回合，不暗示还能立即购买地标。
- 弹窗打开时随新状态刷新，保留展开状态和滚动位置。切换房间或游戏关闭旧提示，避免残留局势；查看 Hint 或切换语言、关闭弹窗不会触发购买或取消主板已选项目。Help 新增双语 Hint 说明，Explain 与 Hint 可切换且不会误执行行动。

### 修改与验收

- 修改文件：`static/games/machi_koro_hints.js`（新增）、`static/games/machi_koro.js`、`static/games/machi_koro.html`、`static/games/machi_koro.css`、`static/game_assets.js`、`static/index.html`、`tests/machi_koro_hints.cjs`（新增）、`tests/machi_koro.browser.cjs` 和本文件。保留工作区其他游戏及共享资源清单中已有的并行修改。
- 资源清单按顺序加载提示脚本 `v=1`、主脚本 `v=5`，CSS/模板为 `v=4`，首页清单版本在工作区已有版本之上递增。未修改共享加载器逻辑、共享 CSS、服务端规则或根 README。
- `node --test tests/machi_koro_hints.cjs` 11 项通过，涵盖四版本合法性、不修改输入、等待与旁观、轮末确认、骰数策略、红牌/装修、重掷、港口、最后地标、机场、扩展选择、投资及无效组合不优先于存钱。
- `tests/machi_koro.browser.cjs` 真实 Chrome 回归通过。320/390/1024/1440px 检查 Hint 位置与标题同行、弹窗边界、长建议内部滚动、语言、焦点、Escape、遮罩、展开/滚动保留、实时刷新、切房/切游戏及不发送行动，并保留实际掷骰、购买确认/取消、轮末暂停、重连、Bot、Help/Explain、触摸滚动等原有验收。人工复核四档截图，无新增重叠、横向溢出或主板高度浪费；截图在忽略目录 `tmp/machi_koro/qa/`。
- `tests.test_frontend_style_assets` 与 `tests.test_help_contract` 运行 16 项，结果 OK，包含两个其他游戏使用默认 Explain 属性的既有子项跳过。相关 JS 的 `node --check`、`node scripts/smoke_load.cjs machi_koro` 及 `git diff --check` 通过。
- 本次所涉及 DEV_GUIDE 布局与交互验收通过，无新增 UI 例外。未实测实体 iOS/Android 和 Windows 字体，未运行全项目/游戏规则测试；本次为前端提示功能，不宣称跨平台真机或全仓库完全验收。测试夹具读取 Python 公共视图时产生既有系统 Python LibreSSL 警告，不影响测试结果。

## 2026-12-09 Hint 措辞精简

- 只改 `static/games/machi_koro_hints.js` 与 `static/games/machi_koro.js` 的提示文字，不改评分、排序、显示数据与 HTML/CSS 结构。
- 每条建议改为「一个动作句 + 一句理由」：删除标题里的「优先级 N ·」前缀、估值数字（如 `估值约 0.45`）、`启发式 / estimate` 等内部说法，以及卡牌效果与规则复述。
- 局势摘要压到三行：状态一句、💰/★/目标缺口一句、说明一句；原来结尾那条关于估值近似与手动操作的备注已删除。
- 测试：`node tests/machi_koro_hints.cjs` 11 项通过，`node --check` 通过，`node tmp/hint_check.cjs machi_koro 2` 46/46 通过。`tests/machi_koro.browser.cjs` 的 Hint 选择器已在收尾时统一改为共享对话框（`dialog.obg-hint-dialog`、`.obg-help-body`、`[data-obg-help-lang]`、`.obg-help-close`），脚本本身未重跑（需要 Playwright）。

## 2026-12-15 Help 与 Hint 重整

- 根据当前 DEV_GUIDE 与 task40 重写 Help，按基本规则、一回合、建造与组合、基础地标、港口扩展、豪华街、图标七个标签组织。先讲胜利与回合框架，再讲配套和扩展，删除 Help/Hint 按钮导览等显然说明。
- 回合采用步骤列表，颜色结算与基础地标采用表格，扩展并列效果采用列表。补充欠费、牧场与奶酪工厂、购物中心、港口替换点数、公园均分等例子。港口相关船只、花店与收费集中在一章，装修/交换/赠送及豪华街的地标门槛集中在一章，不再把市场规则混进扩展说明。
- Hint 使用问号左侧的灯泡图标(💡)，保留英文 Hint 的可访问名称与悬停标题。继续使用共享双语对话框，不新增界面导览或常驻行动区域。保留前三项优先行动、其余折叠、实时刷新与滚动位置。
- 建议理由从泛泛的价格或卡牌规则改为当前局势：掷骰列出可触发设施并比较收费风险，建造指出现有配套与地标用途，购买按当前类别数量说明组合，装修列出双方损失，交换说明贷款负担或停业状态。公园、贷款等不再一律写成正收入，未投出的金枪鱼额外骰不承诺固定七金币。
- 保持原建议评分与合法行动边界，不改服务端规则、Bot、房间流程或隐藏信息策略。去掉“还差零金币”这类别扭措辞，改为“已买得起”。中文掷骰建议使用中文动作名称，英文保留 Roll/Reroll 对应界面按钮。
- 修改文件：`static/games/machi_koro.js`、`static/games/machi_koro_hints.js`、`static/games/machi_koro.html`、`static/games/machi_koro.css`、`static/game_assets.js`、`static/index.html`、`tests/machi_koro_hints.cjs`、`tests/machi_koro.browser.cjs`、本文件。保留其他游戏、规范及工作区已有的修改和暂存状态，不提交、不部署。
- 资源版本：提示脚本 `v=3`，主脚本 `v=8`，CSS/模板 `v=6`，首页清单版本在已有并行变动上递增。没有修改共享样式、共享弹窗实现或懒加载逻辑。
- `node --test tests/machi_koro_hints.cjs` 共 17 项通过，新增验证 Help 的章节与列表/表格、两种语言、不夹带按钮说明、配套数量理由、地标用途、特殊结算、装修自损和金枪鱼随机收益措辞。
- Chrome 浏览器完整回归通过，320/390/1024/1440px 遍历七个 Help 标签及中英两种语言，检查标题栏同行、正文/表格无横向溢出、标签不随正文滚动。四档截图人工复核通过。Hint 同时覆盖位置/图标、双语、优先项、展开、焦点、Escape/遮罩关闭、实时刷新、滚动保留、切房/切游戏及不发送行动。原实际掷骰、购买、轮末等待、Bot、重连、Explain、触摸滚动回归保留且通过。
- 前端样式、Help 与 Hint 契约共运行 21 项，结果 OK，3 个其他游戏默认 Explain 属性的既有子项跳过。相关脚本 `node --check`、`node scripts/smoke_load.cjs machi_koro`、`git diff --check` 通过。截图位于忽略目录 `tmp/machi_koro/qa/`。
- 本次所涉及 DEV_GUIDE 布局、文案与交互要求通过，无新增 UI 例外。没有复杂地图或难以指代的位置，因此未增加截图导览。未实测实体 iOS/Android、Windows 字体，也未运行全项目/服务端规则测试；不宣称全平台或全仓库验收。系统 Python 夹具的既有 LibreSSL 警告不影响测试结果。
