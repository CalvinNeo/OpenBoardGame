# Task 113：拉斯维加斯 / Las Vegas

## 范围与规则依据

实现 `las_vegas`，采用 Rüdiger Dorn 的 Ravensburger / alea 2012 基础版，支持 2–5 人和机器人；附带官方 2–4 人白骰变体。规则来源为[Ravensburger 官方英文规则书](https://www.ravensburger.org/spielanleitungen/ecm/Spielanleitungen/26938_Vegas_EN.pdf)。不混用新版或 Royale 的赌场、轮次和组件。

- 每人每轮 8 枚自己的骰子(🎲)，6 个赌场(🎰)分别对应点数 1–6。每次掷出所有剩余骰子，选一个点数，把该点数的全部骰子放进对应赌场，再轮到下一个仍有骰子的玩家。不允许只放一部分、重掷已掷的骰子或跳过行动。
- 共 54 张钞票(💵)，单位使用美元整数：10,000／40,000／50,000 各 6 张，20,000／30,000 各 8 张，60,000／70,000／80,000／90,000 各 5 张。开局洗牌；每轮按赌场顺序发到各自总额至少 50,000，奖金面额全部公开。
- 所有人用完骰子后结算：每个赌场中骰子数量相同的所有参与者全部取消资格（包括低位平手）；其他人按数量降序，每人最多获得一张剩余最高面额钞票。没拿走的钞票放回牌库底。赌场顺序固定从 1 到 6。
- 赢得的钞票面朝下保留：本人可查看金额和面额，他人仅见张数；公开获得奖金的历史仍可查看。未来牌库永不下发。初始先手线上随机决定，每轮先手顺座位轮转。
- 共 4 轮，总金额最高者胜；金额相同则钞票张数多者胜，再相同则并列。
- 可选 `neutral_dice` 默认关闭，仅 2–4 人可用。2 人每人额外 4 白骰，3／4 人额外 2 白骰；3 人局另有 2 白骰开轮自动掷入对应赌场。白骰(⚪)与自己的骰子一起掷，同点数必须一起放，可只放白骰；所有白骰属于同一个中立参与者。中立方正常参与平手／排名，所获奖金回牌库底。
- `round_end` 保留全部赌场骰子、平手状态和奖金分配。每个席位分别确认 **Next Round**，全员确认才继续，第四轮也先展示结算再进入终局。机器人只确认自身；断线真人需重连。

## 后端合同

新建 `game/las_vegas.py`，提供 `LasVegasGame`、`ACTION_SCHEMA`、`CONFIG_SCHEMA` 及标准七个接口，动作逐项检查并在变更状态之前拒绝非法输入。状态阶段为 `roll → place → roll / round_end → roll / game_over`。

- `roll` / `place` 动作必须含 `{type, round, turn}`，放置另含 `face`（1–6 整数）；`next_round` 含 `{type, round}`。拒绝未知字段、布尔值、浮点数、过期轮次和回合。掷骰后阶段改变，不可重复掷骰；放置后 `turn` 自增。
- 内部状态：`players` 按 ID 映射 `{remaining, neutral_remaining, banknotes}`；`turn_order`、`player_meta`、`banknote_deck`；`roll: {own: int[], neutral: int[]}`；`casinos: [{face, banknotes, dice: {player_id: count}, neutral_dice}]`；`start_player, current_turn, round, turn, next_ready, round_summary, final_results, log, winner, game_over`。
- 公开视图：`game_id, you, config, phase, round, total_rounds(4), turn, current_turn, start_player, game_over, winner, next_ready, legal_actions, roll, casinos, round_summary, final_results, log`；`your_banknotes: int[]`、`your_total: int|null`。
- `players: [{player_id,name,seat,is_bot,color,remaining,neutral_remaining,banknote_count,total}]`，`color` 为 0–4；`total` 仅本人或终局可见。`casinos` 保留上述结构，额外含当前推算 `tied_players: str[]`（中立 ID 为 `__neutral__`）和 `payouts: [{player_id,amount,dice}]`，明确只是当前盘面的分配预览。
- `round_summary: null | {round,casinos:[{face,banknotes,dice,neutral_dice,tied_players,payouts,returned:int[]}],earnings:[{player_id,amount,banknotes:int[]}],neutral_returned:int}`；`final_results: [{player_id,total,banknote_count,rank}]`。钞票在轮末保留于显示快照，但守恒统计使用牌库加玩家持有，避免把展示快照重复计数。
- 序列化、反序列化、公开视图均深拷贝。机器人决策仅接收自己的公开视图，比较放置后的奖金预期和骰子成本，且合法走完白骰和轮末确认。
- 注册 `game/definitions.py`、`game/__init__.py`、`game/tags.py`，刷新 `game/dev_order.json`。接入进行中私密存档导出／克隆保护；断线重连依托房间系统。

## 前端方案（FRONTEND.md / task40.md）

新建 `static/games/las_vegas.js`、`static/games/las_vegas.html`、`static/las_vegas.css`。使用 IIFE 私有作用域，仅导出 `renderLasVegasGameState`、`showLasVegasHeaderActions`。主容器 `lasVegasPanel`，头部 `lasVegasHeaderActions` / `lasVegasHelpBtn` / `lasVegasExplainBtn`。按需加载清单注册 JS/CSS/HTML 并更新首页清单版本。

- 自制 CSS 骰子、Emoji 和颜色：深蓝夜景配暖金、薄荷色，六个赌场紧凑网格，玩家骰子颜色同时带姓名，避免只靠颜色辨认。赌场直接展示全部奖金、投注数、平手取消和暂时可获奖金。
- 操作区位于赌场附近，**Roll Dice** 后按点数组展示自己／白骰数量，选择点数或赌场后 **Place Dice** 确认。点空白／Esc 取消选择；没有 Clear Selection。无合法动作时显示等待状态，发送中禁用重复提交。
- 结算展示所有奖金归属、平手取消、回收钞票和自己的收入；全员确认数量明确可见。终局显示名次、金额、张数和平手赢家。
- **Help** 对话框放完整规则；**Explain** 进入点选解释，支持 disabled 控件、全局捕获阻止原动作、解释后自动退出、Esc 退出。不逐项添加 i 按钮。
- 不可操作图标、缩写支持桌面悬停和键盘焦点、手机点击 3 秒浮动提示；连续点击替换；规则／解释同时写名称与 Emoji。对话框 Esc／背景关闭并归还焦点。
- 非游戏内容 UI 英文。宽屏赌场主栏和玩家侧栏，窄屏重排，320px 也不得横向滚动、重叠或溢出，长名字换行。日志限定高度独立滚动。
- 初始化兼容 DOMContentLoaded 已发生；注册监听后同步 `currentRoomState`，全局分发允许游戏尚未加载。

## 验证

规则测试覆盖组件组成、2–5 人、赌场补款、全部同点骰放置、跳过耗尽玩家、所有层级平手、奖金按面额分配、回收顺序、先手轮转、4 轮全员确认、金额／张数／并列决胜、白骰全流程、非法与重放请求不变更状态、私密视图与深拷贝、机器人完整对局。房间测试覆盖注册、创建、开局、广播、重连、存档保护。

因添加全局注册和存档条件，运行相关全局回归及完整 unittest；区分工作区已有失败。前端不新增逻辑单测，使用 JS 语法和真实浏览器验证桌面、390px、320px 布局、Help／Explain、触屏提示、真实操作与轮末等待。

## 实施记录

- 后端、游戏注册、按需资源、房间活局存档保护已接入；目录 BGG API `avgweight=1.1667`，展示为 `1.17`。原版官方规则链接见开头。
- 已完成 140 局机器人模拟（基础 2–5 人、白骰 2–4 人，各 20 个随机种子），每步检查 54 张钞票守恒，均完整结束；单元测试另覆盖各色骰子守恒。全员确认包含第四轮；恢复存档／重连保留已掷骰面。
- 前端已实现独立 HTML template／CSS／IIFE JS，按需加载；大厅白骰选项跟随人数限制，五人自动取消并禁用；从游戏状态恢复白骰配置，刷新后重开不丢模式。提供放置前奖金预览、平手提示、逐赌场回收和完整终局排名。
- `python3 -m unittest tests.test_las_vegas tests.test_las_vegas_integration tests.test_game_names tests.test_game_tags tests.test_game_dev_order tests.test_frontend_script_names tests.test_room_session`：68 项全部通过，其中本游戏 23 项单元测试＋7 项房间集成测试。日志：`tmp/las_vegas/focused-tests.log`。
- `python3 -m unittest`：执行 1580 项，11 处失败位于其他游戏：方舟动物园并发规则审计测试 6 处（含子测试）、掼蛋 1 处、德国心脏病 4 处；掼蛋与德国心脏病的同名失败在已有 `tmp/love_letter/full-tests.log` 亦可见。本次未改动这些模块。完整日志：`tmp/las_vegas/full-tests.log`。全量发现测试时本游戏的新测试文件尚未全部落盘，最终以以上 68 项独立回归覆盖本次新增测试。
- JS 语法检查与本次文件 `git diff --check` 通过。`scripts/gen_dev_order.py` 已运行，保留共享工作区的其他游戏注册。
- 实际 Chrome 验收通过：从大厅加载新游戏、白骰选项在加机器人／Ready 时保持、真实掷骰、刷新同骰面、选点确认、空白／Esc 取消、完整四轮人机对局、四次轮末暂停、最终排名；Help／Esc、禁用控件 Explain；基础五人／白骰三人的 8 份状态在 1440／390／320px 下无页面及内部水平溢出。截图在 `tmp/las_vegas/`。
- 手机触屏验收通过：连续点击更换 tooltip，3 秒后自动关闭；Explain 拦截原行动且解释后退出；五人大厅自动取消／禁用白骰，并成功以基础模式开局。浏览器验证脚本：`tmp/las_vegas/browser_smoke.cjs`、`tmp/las_vegas/mobile_lobby_smoke.cjs`。

## Royale 豪华版与 UI 优化（2026-11-21）

- 豪华版通过大厅 `Edition → Royale · 豪华版` 选择，复用已实现的 `edition: "royale"` 引擎：2–5 人、3 轮、7 小骰与 1 大骰、每轮 2 筹码、16 种赌场小游戏。基础版与白骰变体保持独立，旧存档缺省仍采用基础版。具体规则及线上边界见现有 `designs/las_vegas_royale.md`。
- 按 `DEV_GUIDE.md` 将掷骰栏并入棋盘，选中赌场内直接确认投放，小游戏选择也位于对应赌场内，不再使用独立 Action 面板。保留投放前奖金预览、秘密选择权限、轮末全员确认和原有重连机制。
- 桌面六赌场为三列，手机为两列。缩小板块标题、保持游戏标题与 Reconnect／Help 控件同行，版本选择标签与下拉框同行。Double Down／Knockout 仅显示实际占位玩家，避免空名单撑高棋盘。Activity 默认折叠，展开后独立滚动，点选骰子及刷新状态时保留展开状态。
- Help 支持中英文切换及快速上手、回合结算、图标操作、16 种小游戏章节，先讲胜利条件、每回合行动与策略重点。图标说明包含名字与符号，线上免费 Pass、奖金供应和现金找零例外均披露。Explain 在抬手时确认点击，超过 10px 移动或取消手势不弹解释，禁用按钮仍可解释，后续正常点击不会被误吞。
- 涉及文件：`static/games/las_vegas.js`、`static/games/las_vegas.html`、`static/las_vegas.css`、`static/game_assets.js`、`static/index.html`、`tests/las_vegas_royale.browser.cjs`、`tests/las_vegas_royale_fixtures.py` 及本设计文档。资源清单同步更新脚本、样式、模板与首页清单版本，不更改公共样式或规则引擎。
- 验收：Chrome 在 320、390、600、768、1024、1440px 检查基础版、白骰与豪华版共 31 份真实公开视图（186 组合），无页面或游戏元素水平溢出。目视检查 320／390／1024／1440px 截图及 Black Box 秘密分组，截图保存在忽略目录 `build/las-vegas-royale-qa/`。
- 交互验收：版本选项及开局载荷、放置和大骰预览、封锁、Pass、小游戏及秘密分组、旁观权限、轮末确认、双语章节与 Esc、禁用 Explain、日志折叠保留、取消选择。Chrome 触屏模拟检查点选／确认、连续 tooltip 更新与 3 秒关闭、Explain 滑动不触发及点击后退出。
- 检查：`node --check static/games/las_vegas.js`、`node --check tests/las_vegas_royale.browser.cjs`、`node scripts/smoke_load.cjs las_vegas`、`python3 -m unittest tests.test_las_vegas tests.test_las_vegas_royale tests.test_las_vegas_integration tests.test_frontend_style_assets tests.test_help_contract`（74 项）、`node tests/las_vegas_royale.browser.cjs`（配合已有 Playwright 和 `PYTHON=python3`）、`git diff --check`。
- 已覆盖本次 `DEV_GUIDE.md` 的桌面／移动布局与交互验收要求。未进行 iOS Safari／Windows 真机测试，不能将 Chrome 触屏模拟等同于跨平台真机验收。本次未改全局行为，不运行全部游戏逻辑测试。共享工作区其他游戏的修改保持不动。

## 2026-11-23 开局配置移入 Room

- 将 Edition 与白骰选项从主板移到 Room Control → Room 配置卡；模板继续懒加载，首页只提供空挂载点。Royale 隐藏白骰选项，五人仍自动取消并禁用白骰，Ready 更新不重置选择。
- 配置卡仅在本游戏大厅显示，开局、离房或切换游戏后隐藏，沿用既有 `room:start` 载荷及重连配置。游戏规则、CSS、Help / Explain 的局内行为未变。
- 本游戏修改：`static/games/las_vegas.html`、`static/games/las_vegas.js`、`tests/las_vegas_royale.browser.cjs`、本文件；共同修改：`DEV_GUIDE.md`、`designs/room_control.md`、`static/index.html`、`static/game_assets.js`，新增 `tests/game_setup_location.browser.cjs`。
- Chrome 检查配置区 320 / 390 / 1024 / 1440px 并目视复核截图，无配置内容溢出或整页横向滚动。新增回归通过：首次懒加载、Ready 保留、跨游戏切换、回到原房、实际 Royale 开局载荷、开局后隐藏及刷新重连。
- `tests/las_vegas_royale.browser.cjs` 通过：六档宽度、31 种视图，覆盖基础／白骰／豪华版、放置、大骰、秘密决策、轮末、双语 Help、禁用 Explain、Escape 与触摸交互。
- `tests.test_frontend_style_assets`、`tests.test_help_contract` 共 13 项通过；相关 JS 的 `node --check`、`node scripts/smoke_load.cjs las_vegas`、`git diff --check` 通过。纯 UI 未运行游戏逻辑或全量套件。
- 本次涉及的 DEV_GUIDE 布局与交互验收通过，无新增 UI 例外；截图在忽略目录 `tmp/game-setup-location/`。未实测实体 iOS / Android、Windows 字体，不宣称跨平台真机全部验收。

## 2026-11-26 紧凑布局二次优化

### 问题与调整

- 重新逐条核对 `DEV_GUIDE.md`：此前独立骰盘、状态／模式／赌场标题多层占位，奖金面额、预计归属和人数限制在每个赌场重复展示，空赌场保留高度，玩家与钱包又各嵌套一层框，导致手机页面过长。此次调整信息结构，而非仅缩小字体。
- 移除独立骰盘，掷骰结果直接出现在各赌场左上角：彩色骰子旁 `×N` 表示当前可放置的实体骰数，大骰额外标注两点实力。点选后在该赌场、小游戏信息之前显示 Place Dice，确认位置距赌场顶约 102px。Roll／Pass／Power Play 合入顶部状态行，保留选择预览、原地确认、空白／Escape 取消及封锁禁用。
- 六赌场继续同时展示，桌面三列、手机两列，不引入切换赌场的 Tab 或额外 Action 区。取消卡片等高拉伸、空赌场提示和冗余标题。钞票改为紧凑面额签，排名用单行的颜色＋姓名前缀／骰数／奖金展示；具体钞票归属、已结算状态及规则保留在 tooltip／Explain，二者均读取当前元素的具体内容。
- 玩家概况从侧栏嵌套卡片改成顶部紧凑列表。长姓名单行截断、保留颜色和姓名前缀，鼠标悬停／键盘聚焦／触屏轻点可查完整姓名，不使用 P1／P2。轮末确认使用紧凑状态符号及完整提示，避免长单词挤成多行。
- 钱包与 Activity 移到棋盘底部，默认折叠，展开状态在局部渲染后保留。钱包摘要仍显示私有总资产，面额按数量合并，日志与面额区各自限高滚动。实际密集盘面允许自然向下滚动，不能为了固定一屏而裁剪玩家、奖金或小游戏选项。
- Help 同步更新赌场内选骰、实体骰数／大骰计数与姓名提示说明。开局配置继续只出现在 RC → Room，本次未修改规则引擎、隐私合同或多人轮末确认。

### 验收记录

- 修改文件：`static/games/las_vegas.js`、`static/las_vegas.css`、`static/game_assets.js`、`static/index.html`、`tests/las_vegas_royale.browser.cjs`、`tests/las_vegas_royale_fixtures.py` 及本文件。共享清单和首页仅更新本游戏资源与清单版本，保留其他游戏已有修改。
- Chrome 检查 320／390／600／768／1024／1440px × 32 种视图，共 192 种组合，覆盖基础版、白骰、Royale 全部小游戏、旁观、秘密选择、轮末、终局与新增五人满盘长姓名压力状态。无页面横向滚动或游戏内容溢出，玩家标题保持单行。
- 对相同 Royale `playing` 选中视图测量：320px 游戏面板高 **720px**、六赌场高 **457px**；390px 游戏面板高 **696px**、六赌场高 **434px**；1024／1440px 游戏面板高 **526px**、六赌场高 **291px**。自动回归加入面板高度、棋盘起点和原地确认距离上限，避免仅检查不溢出却忽略纵向膨胀。
- 目视核对 320／390／1024／1440px 主板与满盘截图，以及 Black Box 分组和 390px 轮末截图。截图、尺寸 JSON 在忽略目录 `build/las-vegas-royale-qa/`，修改前截图留存在 `tmp/las-vegas-compact-before/`。
- 交互通过：大厅版本位置与开局载荷、赌场内选点／确认、大骰预览、封锁、Pass、秘密小游戏、旁观权限、轮末 Next Round、空白／Escape 取消、双语 Help 章节、禁用 Explain、不误发动作、具体面额 Explain、钱包面额合并与折叠保留、Activity 展开保留。Chrome 触屏检查长姓名全名提示、钞票提示、连续 tooltip 更新及 3 秒关闭、常规滑动不选中、Explain 滑动不弹窗与点选后退出。
- 检查通过：`node --check static/games/las_vegas.js`、`node --check tests/las_vegas_royale.browser.cjs`、`node scripts/smoke_load.cjs las_vegas`、`python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract`（13 项）、`node tests/las_vegas_royale.browser.cjs`（使用已有 Playwright，`PYTHON=python3`）及 `git diff --check`。
- 本次涉及的 DEV_GUIDE 布局与交互验收项通过，无新增 UI 例外。未实测实体 iOS／Android、Safari 与 Windows 字体，不宣称跨平台真机全部验收；本次纯 UI 修改，不运行游戏规则或全量测试。

## 轮末收入来源明细

### 行为与数据

- 每轮结算按玩家列出总收入及逐个获奖赌场（🎰）的实际奖金（💵），不再只有合计。所有席位都有一行，未获奖明确提示，自己的行高亮。基础版和白骰版直接读取既有 `round_summary.casinos[].payouts`，不改变奖金、平手和中立回收规则。
- Royale 同时列出小游戏奖励（🎁）、来源赌场及小游戏名称，Bad Luck 实付罚金（💸）和 Pass 消耗（💰）使用负数。重复来源合并，悬停、键盘聚焦或触屏提示显示完整金额及发生次数，Explain 读取具体收支内容。各项合计严格等于现有本轮资产净增，仍不包含开轮发放的两枚筹码。
- Royale 内部新增每轮 `round_adjustments: {player_id: [{kind, amount, face?, tile_id?}]}`，记录小游戏实付、实扣而非预计奖金。开轮清空，存档保留，轮末深拷贝到 `round_summary.earnings[].adjustments`；轮中不向公开视图新增私有账户信息。赌场奖金仍从原结算快照读取，避免重复计入。
- 旧存档缺省支持无 `round_adjustments` 或 `adjustments` 的状态。已知赌场奖金照常展示，缺少记录的净差额标为“未细分收支（旧存档）”，不推测或伪造具体来源。全员 Next Round、最终轮暂停、旁观权限及确认等待流程保持不变。
- 手机每位玩家使用姓名／合计一行、收支自动换行的紧凑排版；桌面姓名／合计和来源并列。无新增对话框、配置、商业素材或公共样式。

### 验收记录

- 修改文件：`game/las_vegas_royale.py`、`static/games/las_vegas.js`、`static/las_vegas.css`、`static/game_assets.js`、`static/index.html`、`tests/test_las_vegas_royale.py`、`tests/las_vegas_royale_fixtures.py`、`tests/las_vegas_royale.browser.cjs` 及本文件。清单和首页仅更新本游戏脚本／CSS 及清单版本，保留原有 Acquire、Tucano 等本地修改。
- Python 聚焦回归 77 项通过：基础／白骰／Royale、房间集成、样式与 Help 合约；新增实际罚金、重复小游戏、筹码消耗、保存／恢复、旧存档、视图深拷贝及跨轮清零测试。32 个种子完整 Royale 机器人对局逐次核对每轮所有玩家的明细总额，覆盖 16 种小游戏。
- Chrome 浏览器回归覆盖 320／390／600／768／1024／1440px × 36 种视图，共 216 组。新增逐人赌场来源及总额核对、同来源合并、无收入、自己高亮、旁观、已确认等待、旧存档与具体明细 Explain 检查。触屏上下文在 320／390px 检查来源提示、连续更新、3 秒关闭及不误发行动；既有 Help／Escape、赌场操作及轮末确认回归通过。
- 目视复核 320／390／1024／1440px Royale 收支截图，姓名与金额无重叠、来源未横向溢出。基础／白骰／Royale 各档结算截图保存在忽略目录 `build/las-vegas-royale-qa/payouts-*.png`。
- `node --check static/games/las_vegas.js`、`node --check tests/las_vegas_royale.browser.cjs`、`node scripts/smoke_load.cjs las_vegas` 及 `git diff --check` 通过。本次相关 DEV_GUIDE 布局与交互要求检查通过，无新增 UI 例外。
- 未实测实体 iOS／Android、Safari／Windows 字体与真实多人联机操作；浏览器使用真实游戏公开视图和动作捕获，房间流程由集成测试覆盖。未运行与本游戏无关的全量套件，未提交或部署。


## 2026-12-06 Help 布局统一

保留本游戏原有的双语 Help、章节内容与 Explain，仅调整弹窗结构和样式：中／英与 Close 移至紧凑标题行右侧，章节栏不随正文滚动，正文独立滚动。

标题栏与章节栏固定，仅正文滚动；中／英／Close 单行紧凑排列。切换章节重置正文滚动，保留 Escape、关闭回焦与打开后返回基本规则，不修改游戏规则或服务端动作。

本游戏已纳入 Chrome 320、390、1024、1440px 的中英文、全部章节、滚动与关闭交互检查。完整修改文件、测试命令、结果及未测平台见 [共享验收记录](task185.md#2026-12-06-help-布局统一验收)；本记录不代表完整对局或全平台验收。

## 2026-12-07 局势 Hint

### 入口与交互

- 在标题栏问号（Help）左侧增加 `Hint`，按钮随游戏模板懒加载。手机压缩游戏标题，不换行、不挤掉 Reconnect。沿用本游戏对话框与配色，顶部紧凑显示中／英／Close，正文独立滚动，默认展示前三项建议，其余合法选择可展开。
- Hint 先说明当前可以做什么，再给出优先级和局势理由。覆盖大厅、待服务器确认、自己掷骰／放置、Royale 小游戏、其他人行动、旁观、轮末及终局。状态推送时自动刷新；不提交动作、不改选骰、不泄露秘密；Escape、Close、背景关闭与回焦可用，离开游戏自动关闭。
- Help 补充 Hint 功能说明。Hint 是独立于规则与 Explain 的只读建议入口，点击会退出 Explain，不误发游戏动作。语言偏好与既有 Help 同步，提示内容按中英文切换。

### 局势与优先级

- 新增独立、纯前端 `las_vegas_hints.js`，只接收当前玩家既有公开视图与自己的合法信息，不请求服务器私密状态、未来牌库或其他人的私有金额，不改变机器人策略、游戏规则及存档格式。既有 AI 目录已经包含 `las_vegas`，无需更改标记。
- 与主板共用赌场排名函数，按每个参与者的正数计数平手取消、剩余排名和单张面额计算，白骰／灰骰分开，大骰计两点。提示明确列出投骰前后本人奖金预览、自己／白骰数量、骰子投入成本、对手剩余骰子的追平风险及对手奖金变化，不把整个奖池当成单人收入。
- 只列出现阶段合法的点数与动作，排除未掷出、封锁和不可执行的选择。Roll 阶段只提供“如果掷出”的关注点，不把未来骰面当作已知。Power Play 与 Roll、付费／免费 Pass 进行比较，说明筹码 $10,000 成本。
- Royale 同时考虑可见的 Pay Day 即时收入、High Five 是否可领取 $100,000 标记、Bad Luck 实际风险、Jackpot 中奖概率、灰骰／奖金格及独立 Double Down 赌局的机会成本。Fifty Fifty 用两骰 36 种组合与下一档奖金比较立即领取。Prime Time 比较加 0／1／2 枚骰子，避免额外骰制造平手。Nice Dice 不将奖励与损失的赌场奖金重复计算，My Choice 没有剩余骰子时不虚构金格收益。
- 秘密 Lucky Punch 猜测和 Black Box 选盒明确无法从公开盘面推断，所有未知选择同优先级，不根据标记数量猜金额。分盒者仅利用本人可见标记，按限制对手最多能拿走的金额排序；藏标记按条件奖励排序，明确对方猜法未知。所有排序标注为启发式，不保证未来收益或最优解。

### 验收记录

- 修改文件：`static/games/las_vegas_hints.js`、`static/games/las_vegas.js`、`static/games/las_vegas.html`、`static/las_vegas.css`、`static/game_assets.js`、`static/index.html`、`tests/las_vegas_hints.cjs`、`tests/las_vegas_royale.browser.cjs`、`tests/las_vegas_royale_fixtures.py`、本文件。共享文件仅更改本游戏头部空挂载点、资源依赖与缓存版本，保留工作区其他游戏及已有暂存改动，不提交或部署。
- `PYTHON=python3 node tests/las_vegas_hints.cjs`：18 项聚焦检查，含 1,024 组独立排名对照、白骰抵消、大骰、赌场单张面额／投入成本、封锁、High Five、Bad Luck、Fifty Fifty 精确概率、Prime Time、Nice Dice、Double Down、灰骰、Power Play、秘密信息、只读／确定性与合法性；另遍历 43 个真实公开视图的中英文输出。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names`：17 项，15 项通过、2 项按既有迁移条件跳过。相关新旧 JS 与浏览器脚本 `node --check`、两份游戏脚本 `node scripts/smoke_load.cjs`、`git diff --check` 通过。纯前端变更不运行游戏规则或全量测试。
- Chrome 回归通过 320／390／600／768／1024／1440px × 43 状态，258 组布局与 516 次中英文 Hint 内容检查；覆盖全部 17 类 Royale 决策、基础版／白骰、轮末及旁观。检查 Hint 左于问号、标题与 Reconnect 同行、排序与理由、余项展开、状态实时更新、发送中等待、Escape／Close／背景／回焦、键盘、Explain 退出、保留原选择及零额外动作。
- Chrome 触屏上下文在 320／390px 检查 Hint 打开、62 项秘密分盒建议展开、正文手势滚动、关闭及不误发动作，既有 Help／Explain／轮末与提示回归继续通过。目视核对 320／390／1024／1440px Hint 和主板截图，无新增重叠或页面横向滚动，截图位于忽略目录 `build/las-vegas-royale-qa/hint-*.png`。
- 本次相关 DEV_GUIDE 布局与交互验收项通过，无新增例外。未检查实体 iOS／Android、Safari／Windows 字体及真实多人服务器全流程；浏览器使用真实游戏公开视图与动作捕获，不宣称跨平台真机或全项目验收完成。

## 2026-12-08 Hint 迁移到共享组件

- Hint 改用共享 `window.obgCreateHint`（`gameId: "las_vegas"`，按钮 `#lasVegasHintBtn`），不再复用 Help 的 `lasVegasDialog`。Help 弹窗及其 `data-lv-language` 中／英按钮、章节切换与遮罩关闭保持原样，只删除 Hint 专用的语言注入、点击分支和 `aria-expanded` 维护；`las_vegas.html` 的 Hint 按钮去掉 `aria-controls`，`static/las_vegas.css` 删除只服务 Hint 外壳的 `.lv-dialog-hint*` 规则，`.lv-hint-*` 内容样式全部保留。
- `render(language)` 调用 `window.lasVegasHintTools.build(view, {language, pending})`，保留 `.lv-hint-*` 类名、`data-lv-hint-*` 属性与 `<details class="lv-hint-more">` 展开区。打开 Hint 会退出 Explain、隐藏提示并关闭已打开的 Help；`render()` 与大厅同步调用 `hintWidget.refresh()`；文档点击清除选择与 Explain bypass 改用 `.obg-hint-dialog`，Escape 用 `hintWidget.isOpen()`。
- 文案按“一眼能懂”重写：每条建议一句行动加一句理由，去掉条目里的“优先级 N”、内部估值标签和规则复述，中英文各自自然表达；建议顺序、显示的数据与计算逻辑未改。`tests/las_vegas_hints.cjs` 的断言未改即通过。
- `.lv-hint-item h3 > span` 规则因标题里的优先级标签已删除而不再命中，按“保留内容样式”的要求未删除。
- 验收：两个脚本 `node --check` 通过；`node tests/las_vegas_hints.cjs` 18 项 Hint 检查通过；`node tmp/hint_check.cjs las_vegas 2` 42 项全部通过。`tests/las_vegas_royale.browser.cjs` 已按共享弹窗更新选择器但未运行；未运行 Python 测试，未实测实体 iOS／Android 与 Safari／Windows 字体。
- `static/game_assets.js` 中本游戏 scripts / styles / markup 的 `?v=` 由中央任务统一提升。
