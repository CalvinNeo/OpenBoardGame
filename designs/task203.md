# Task 203 · 种豆得金（纸牌版 / Bohnanza）

## 范围与规则来源

- 实现 AMIGO 2016 / Rio Grande 2017 规则中的经典八豆种基础版，3–5 人，不是仓库已有的 `bohnanza_dice`。
- 官方规则：<https://www.riograndegames.com/wp-content/uploads/2013/02/Bohnanza-Rules.pdf>。
- BGG：<https://boardgamegeek.com/boardgame/11/bohnanza>。
- 不含 Cocoa、Wax、Coffee 的 3–7 人扩展，不混入早期版本的第三田购买规则。
- 三人各三块田，四至五人各两块田。每人五张手牌，第一座位为起始玩家，顺时针行动。
- BGG 抓取脚本于 2026-11-26 返回 `averageweight=1.6663`，Select Game 使用 `1.67`。

## 固定数据

豆种与收益由 `game/assets/bohnanza/beans.json` 加载，共 104 张牌。每张牌有唯一 ID，金币是收获时留存的真实豆牌，避免凭空增减牌。

| 豆种 | 总张数 | 获得 1/2/3/4 金币所需张数 |
| --- | --- | --- |
| Garden Bean 花园豆 🌿 | 6 | — / 2 / 3 / — |
| Red Bean 红豆 🔴 | 8 | 2 / 3 / 4 / 5 |
| Black-eyed Bean 黑眼豆 👁️ | 10 | 2 / 4 / 5 / 6 |
| Soy Bean 大豆 🟣 | 12 | 2 / 4 / 6 / 7 |
| Green Bean 绿豆 🟢 | 14 | 3 / 5 / 6 / 7 |
| Stink Bean 臭豆 💨 | 16 | 3 / 5 / 7 / 8 |
| Chili Bean 辣椒豆 🌶️ | 18 | 3 / 6 / 8 / 9 |
| Blue Bean 蓝豆 🔵 | 20 | 4 / 6 / 8 / 10 |

## 生命周期与校验

`game/bohnanza.py` 提供初始化、合法行动、行动应用、按观看者投影、深拷贝存档和专用策略 AI。注册 `bohnanza`，游戏名为 Bohnanza / 种豆得金（纸牌版）。

阶段：`plant_hand → reveal → trade → plant_traded → draw`。

- 种手牌只允许第一张，必须种一张，可再种一张，最多两张。无手牌直接进入翻牌。
- 每田只能一种豆，同种可以分种到不同田。更换豆种前须主动收获。
- 所有人均可在游戏决策阶段收获。若有田超过一张豆，自己的一张豆田禁止收获。收获整田，零收益合法。
- 翻开两张牌供当前玩家处置。所有交易必须包含当前玩家，其他人不可互相交易。
- 可选任意位置手牌，当前玩家还可提供市场牌。田地、金币及收到的待种豆不能交易。
- 一个提案包含发起人给出的具体牌、对象、索取豆种与数量。双方同意前不移牌。赠送及索取礼物均可拒绝。
- 接受方选择具体支付牌，服务端检查数量、豆种、牌权与重复 ID。剩余手牌相对顺序不变。
- 一次只保留一个协商中的提案，可接受、拒绝或由发起人撤回。结束交易前必须先解决提案。
- 结束交易后，将市场剩牌给当前玩家待种区。所有待种豆必须种下，允许任意顺序。全部种完才开放抽牌。
- 依次抽三张牌加入手牌末端，每次抽到牌库最后一张立即统计耗尽并重洗弃牌。金币不参与重洗。
- 第三次耗尽若发生在翻牌阶段，完成交易与种植后终局。若在抽三张时触发，立即停止抽牌并结算。
- 弃牌为空而无法补充时，完成本阶段后结算，防止数字对局死锁。
- 终局自动收获所有田，不受单豆保护限制。手牌不计分。平分者按距起始玩家顺时针最远的座位胜出。
- 终局保留逐田豆种、数量、收益，以及历史金币与总金币。所有玩家 `confirm` 后才设置 `game_over` 并开放终局内的 Play Again。重开保留座位、重新洗牌，并递增 revision 拒绝前一局的过期操作。
- 为遵守 DEV_GUIDE，每一圈结束进入 `round_summary`，全员 Next Round 后继续，不重置田地或手牌。AI 自动确认。
- 非法行动不修改状态。revision 拒绝过期决策，查看阶段的独立确认允许同一查看版本并发提交。

## 隐私、存档与联网

- 只有本人可见自己的手牌顺序和金币总数，其他观看者只看到手牌张数、公开田地及待种豆。
- 牌库顺序、随机种子、金币背后的豆种不进入公开状态。
- 交易提案是公开协商。只有接受方收到可支付手牌，其他人的合法按钮不根据接受方暗牌变化。
- `app.py` 将该游戏 bot 预告裁剪为行动类型，避免泄露未执行手牌。
- 活跃存档不能匿名下载或作为新房间载入。冷重连复用私有牌类凭证恢复逻辑，错误 token 不恢复房间。
- 深拷贝 JSON 存档保留阶段、提案、牌库、待种区、金币、查看确认和历史。

## 策略 AI

不需要模型或新依赖。以本人合法视图作为决策输入，依据田地匹配、下一级收益距离、边际金币和被迫换田损失进行评价。

- 优先给同豆田续种，其次用空田。必须换田时，在可收获田中按豆数与已实现收益选择损失较低者。
- 第二张手牌可选，不为低收益强行换田。
- 根据收到豆子的边际价值与付出豆子的机会成本接受或拒绝交易，检查自己的支付能力。
- 当前玩家可将不适配的市场豆赠予正在种同种豆的人，同回合不重复发起已尝试豆种的赠送。
- 不读取别人手牌、隐藏金币或未来牌库。加入 `STRATEGIC_AI_GAME_IDS` 展示 🤖。

## 前端设计与交互

- `static/games/bohnanza.html` 放主体及两个原生 dialog，首页只有空容器和空 header slot。
- `GAME_ASSETS` 按需插入 markup、独立 CSS 和 JS，清单与共享脚本均有版本更新。
- 游戏主体直接在 Game 内，标题替换为 Bohnanza · 种豆得金，无二次外层边框。
- 原创 CSS 农田、豆种文字、颜色与 Emoji，不使用商业 UI 资产。牌角是稀有度，底部是收益表，避免混淆。
- 市场、手牌、田地各自承载相关决策，无独立 ACTION 面板。手牌只内部横向滚动，不拖拽改序。
- 选豆后就地出现 Plant here。收获在田地内遮罩确认，Cancel 或空白退出。没有 Clear Selection。
- 交易编辑保留列表横向位置，给牌和索取数量均点选完成，不要求输入 JSON。
- 接受交易弹窗可以 Dock / Escape 暂存，View trade 返回，允许查看田地并收获。
- 双语 Help 包含快速上手、种植与收获、交易、豆种收益及终局操作五个 tab。
- Explain 使用共享组件，支持 disabled 按钮、Esc、无解释按钮拦截。被动状态桌面悬停或手机点击提示，三秒消失。
- pointer 移动超过阈值不触发选牌，pointerup / pointercancel 在 document 清理。相关状态更新后清空已过期选择。
- 日志默认折叠并限制内部滚动。长玩家名以形状和全名提示呈现，主板不使用 P1/P2。
- 游戏脚本隔离在 IIFE，公开 API 带 Bohnanza 前缀，支持 lazy load 后同步 room 与最近 game state。

## 验收记录

### 2026-11-26 实现文件

- 新增 `game/bohnanza.py`、`game/assets/bohnanza/beans.json`。
- 新增 `static/games/bohnanza.js`、`static/games/bohnanza.css`、`static/games/bohnanza.html`。
- 新增 `tests/test_bohnanza.py`、`tests/bohnanza.browser.cjs`、`tests/bohnanza_ui_fixtures.py`。后端规则和房间集成集中在同一测试文件，遵守最新 DEV_GUIDE。
- 必要集成：`app.py`、`game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`、`static/app.js`、`static/room.js`、`static/index.html`、`static/game_assets.js`。
- 本设计文档为该新游戏的唯一设计和验收记录。没有修改根 README，没有引入商业美术或额外依赖。保留同工作区其他进行中的修改及其暂存状态。

### 已通过

- Chrome headless 真浏览器检查 320、390、1024、1440px，手机同时使用 touch / isMobile context。已人工查看四档牌桌截图以及手机交易、Help 和最终计分截图。无页面级横向滚动，长名字不撑破容器，标题压缩但 Help / Reconnect 保持同行。
- 每档检查正常种植、三田、交易、待种、轮末查看、终局确认、已结束、观众、田地内收获确认、编辑交易和接受交易弹窗。
- 每档检查中英文 Help 的全部五个 tab。验证 Esc、Dock、View trade、具体支付副本选择、选择后保留列表滚动、空白取消、disabled Explain 不执行原行动、提示三秒自动消失、触摸滑动不选牌、断线禁用操作、终局 Play Again 发出正确行动。
- 三个独立浏览器用户真实完成创建、加入、准备、开局、种第一张、翻牌、赠送、对方接受、全员种植、抽三张及刷新重连。
- `python3 -m unittest tests.test_bohnanza tests.test_cockroach_poker_room tests.test_room_session tests.test_help_contract tests.test_frontend_style_assets tests.test_ai_metadata tests.test_game_dev_order tests.test_game_updated_at tests.test_frontend_script_names tests.test_game_picker_contract`：120 项通过。
- 本游戏覆盖八种收益、固定手牌顺序、任意位置交易、双方同意、赠送、非法支付原子性、单豆保护、任意时机收获、公开视图、种子和 bot 预告隐私、存档和冷重连、并发查看确认、终局重开、最后一个 bot 确认后的 room 状态广播。
- 3、4、5 人种子 AI 完整对局结束，逐步检查 104 张唯一牌守恒并定期保存/恢复。
- `python3 scripts/gen_dev_order.py` 更新元数据。BGG 抓取脚本运行成功，使用实际返回权重。
- 改动的游戏 JS、共享 JS 和浏览器测试的 `node --check`，以及 `git diff --check` / `git diff --cached --check` 通过。

### 未通过与未覆盖

- 全量 `python3 -m unittest` 跑完 5117 项，15 项失败：Ark Nova 前端合约及 map5a 产物 6 项、Bomb Busters mission 45 / 任务数断言 4 项、Marrakech 缺少 tags 1 项、Halli Galli 的 flip/ring 4 项。均非本游戏规则，未为本任务修改这些相关实现。全量运行后对本次最终代码重跑上述 120 项相关回归通过。
- 通用 `tests/game_assets.browser.cjs` 在第 50 行既有首页脚本白名单失败，白名单只允许 shared.js，但首页实际还包含 shared_effects.js 和 shared_help.js。未修改该无关断言。本游戏 lazy load 的空容器、资源按需加载、刷新恢复已由专用真浏览器回归验证。
- 未在实体 iOS / Android 和 Windows 字体环境实测，没有宣称跨浏览器全覆盖。
- 本次游戏布局及已列交互通过 DEV_GUIDE 验收，无新增 UI 例外。但由于通用资源浏览器检查和全量测试仍存在失败，不能将整个仓库描述为“DEV_GUIDE 全项验收通过”。
