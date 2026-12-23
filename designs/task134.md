# Task 134：犯罪现场 / Deception: Murder in Hong Kong

## 范围与规则依据

实现 `deception`，4–12 人。《犯罪现场》亦称 CS-Files / Deception: Murder in Hong Kong。依据 [Gen42 出版方英文规则书](https://www.gen42.com/wp-content/uploads/Deception_Rules_online_EN_202402.pdf)及 [Grey Fox 游戏介绍](https://greyfoxgames.com/products/deception-murder-in-hong-kong)。采用基础规则，支持 6 人以上可选帮凶、目击者（后者必须与帮凶同开），3／4／5 张每类牌的难度配置；默认 4 张。暂不含事件牌和扩展角色。词牌、场景措辞与界面为原创中英双语文本和 Emoji，不复制商业卡图；卡池与实体版不同，在 Help 明示。

随机分配法医、凶手和侦探，可选帮凶与目击者。法医公开；其他身份秘密。除法医外每人公开若干手段牌、线索牌，并获得一次指认机会。凶手秘密选择自己的一张手段牌和一张线索牌作为答案；法医、凶手、帮凶知道答案。目击者只知道两名嫌疑人，不区分凶手与帮凶。

共三轮调查。首轮法医选择地点板，与死因板和随机四张场景板组成六板，依次放置六个标记，每板六选一；标记放下后不可改动。第一枚标记之后允许公开讨论。线索完成后继续讨论，由法医开始轮流陈述；从法医左手座位起，除法医外的所有玩家依次陈述。后两轮法医各抽一张新场景板，替换四张普通场景板中的一张并重新放一个标记，不能替换地点或死因。

除法医外的玩家可在案件选择完成后随时用自己的警徽，指认另一玩家的一对牌，允许打断陈述。服务端只返回正确／错误，不提示对了几项。错误后警徽消耗，仍能讨论与陈述。两牌均正确时侦探方获胜；有目击者时先由凶手猜目击者，猜中则凶手方反胜。无人猜中且所有警徽用尽，或最后一人第三轮陈述结束，凶手方获胜。结果展示全部身份及答案。

## 线上流程与后端

新增 `game/deception.py`、`game/deception_data.py`，实现标准 init/apply/view/legal/bot/serialize 接口。阶段为 `crime → scene_setup → evidence → discussion → presentation → round_review → evidence … → reversal / game_over`。第一、二轮陈述后停留复盘，**包括法医的所有玩家**点击 Next Round 后再继续。第三轮结束直接保留最终结果。线上陈述不强制 30 秒截止，玩家自行点击 Finish Presentation；Help 说明原规则的约 30 秒建议。

提供内置讨论记录：第一枚标记之后，除法医外的玩家可聊天，陈述期仅当前发言人可发言；反转期仅凶手和帮凶可讨论。法医禁止自由文字提示，只能操作场景板。短文本经长度、身份、阶段校验；讨论记录内部滚动、服务端最多保留 120 条聊天；标记、换板、指认等案情记录独立保留，不被聊天挤掉。无需外部语音即可游玩，也可配合语音。

所有动作携带每局随机 `case_token` 和 `round`，避免前局／前轮重放；场景动作指定板 ID，防止替换后旧点击落到新板。所有字段在模块内验证，绕过 JSON Schema 也不能越权，错误动作不改变状态。公开视图严格分离本人身份、秘密答案、目击者知识、待抽／待替换板；旁观者无私密数据或动作。公开事件不携带凶手选牌者、牌库、seed 或未公开身份。

接入游戏目录、中文名、分类、配置和按需加载。更新开发顺序。保护活动存档下载与克隆（含服务冷启动后磁盘存档）；隐藏公开配置 seed。犯罪现场不显示逐座位机器人思考进度，不广播带玩家 ID 的机器人原始动作，以免从选牌行为推断凶手。

基础练习机器人只接收自身视图：法医根据自己有权知道的答案和公开词牌语义给线索；调查员按公开线索推断，罪犯参与流程，目击者使用自己的合法知识。明确为练习机器人，不声称能理解任意自由文字讨论。机器人仅确认自己的 Next Round，不替断线真人确认。

## 前端（FRONTEND.md / task40.md）

新增 `static/games/deception.{html,css,js}`，独立资源注册 `GAME_ASSETS`，首页只加入空面板、配置、页头与弹窗占位，更新公共脚本版本。JS 使用 IIFE，仅暴露 `Deception` 前缀入口；加载后同步房间及最新游戏状态。

采用案卷风格：墨蓝标题、暖纸色卡片，手段（🗡️）蓝色、线索（🧩）橙色、法医（🔬）、警徽（🛡️）配文字。桌面场景板与嫌疑人牌区双栏，手机单栏并紧凑分组；嫌疑人区、讨论区、历史记录内部滚动。320px 起无横向溢出，长姓名换行。选择同一嫌疑人的一对牌后在其卡区附近确认，不增加 Clear Selection；空白或 Esc 取消。最终指认与凶手定案有确认，Next Round 不二次确认。

私人身份默认折叠，点击 Reveal 展开；本人秘密答案与目击者知识同区展示。中央场景板始终展示当前标记，替换历史可展开查看。动作面板显示当前阶段和操作者，轮末显示已确认人数；公开讨论输入仅合法发言者可用。

Help 集中规则、角色、胜负、卡池差异与练习机器人限制；Explain 按 task40 实现点击解释模式，捕获并阻止普通操作，支持 disabled 按钮，只有可解释目标显示虚线高亮与问号，解释后退出。Esc 退出解释并关闭弹窗，弹窗具备焦点管理。静态指标和图标有鼠标悬停／键盘焦点说明，触屏点击显示三秒提示，新提示替换旧提示。Help／Explain 同时写图标和名称，不逐区放 i。非游戏内容 UI 使用英文。

## 验证计划

模块测试覆盖 4–12 人、牌池无重复、配置约束、身份视图隔离、标记顺序与锁定、场景替换限制、陈述顺序、三轮胜负、一次警徽、反转、全员 Next Round、聊天权限、过期／恶意动作原子性、序列化和机器人完整对局。集成验证广播、目录、seed、机器人事件／状态、存档保护与重连。

修改共享注册／分发，运行相应共享回归（房间、目录、分类、开发顺序、前端资源和机器人线程），其余逻辑测试限本模块。浏览器验证实际多会话对局、Help／Explain、禁用按钮、Esc、三秒提示、延迟加载／重连和 1440／390／320px 无溢出；检查 JavaScript 语法与 diff。保留工作区掼蛋与其他现有修改。


## 实施结果

已完成，游戏目录可选择 **Deception: Murder in Hong Kong · 犯罪现场**。

- 后端支持 4–12 人、3／4／5 张每类牌、基础身份及可选帮凶／目击者、秘密定案、法医六枚顺序标记、两次换板、三轮陈述、全员 Next Round、一次警徽指认、两种目击者反转结果和最终身份揭晓。
- 原创卡池为 64 张手段、64 张线索、16 张普通场景板、4 张地点板及 1 张死因板，均有中英文文本，不含商业图片。基础机器人只使用自身可见信息。
- 内置讨论限定合法发言人，法医无法发文字；聊天作为纯文本显示，最多保留 120 条，不删除案情记录。错误指认即时显示结果；历史记录可查看指认、标记顺序和被替换线索。
- 前端按需加载独立模板、CSS、JS，使用 IIFE 和专属入口。Help／Explain、disabled 按钮解释、键盘拦截、Esc／空白取消、手机三秒提示与新提示替换均已实现。手机讨论区默认折叠，场景确认后收起选项，长姓名换行，牌区与历史内部滚动。
- 隐藏 seed、其他玩家身份、秘密答案、未公开新板及牌库；不广播机器人秘密动作的操作者或逐席位思考状态。活动存档禁止直接下载／克隆。开启 Auto Save 后，服务重启可凭原 room_id、player_id 和 reconnect_token 恢复原房间与原座位，其他座位仍受原凭证保护，并恢复机器人调度；无凭证者不能借冷恢复查看秘密信息。
- BGG 查询脚本已登记游戏链接，实际取得 averageweight **1.5892**，目录显示 **1.59**。开发顺序已刷新，本游戏编号 98。保留工作区内其他任务的修改。

### 实际验证

1. `python3 -B -m unittest tests.test_deception tests.test_deception_integration tests.test_room_session tests.test_game_names tests.test_game_tags tests.test_game_dev_order tests.test_frontend_script_names tests.test_frontend_style_assets tests.test_bot_threading`：**75 项通过**，其中 23 项模块测试、10 项游戏集成测试、42 项共享回归。包含 4／5／6／8／12 人机器人完整对局、错误动作原子性、所有身份视图隔离、存档冷恢复与无效凭证拒绝。
2. `tests/deception.browser.cjs`：实际四人会话完成三轮调查、讨论、错误指认、全员确认和结案；实际六人会话完成正确指认及目击者反转。验证刷新恢复身份、Help／Esc、Explain 对 disabled 按钮和无说明按钮的鼠标／键盘拦截、空白／Esc 取消、聊天 HTML 转义、触屏提示替换与三秒消失。
3. 浏览器检查 **1440／390／320px**，另以 12 人、长姓名视图验证布局：无横向滚动、可见内容横向溢出或脚本错误。截图保存在 `tmp/deception-qa/`。
4. `tests/game_assets.browser.cjs`：全部通过，覆盖创建／开局／刷新、游戏切换、HTML／CSS／脚本失败重试、样式覆盖顺序和离开房间时的过期加载。
5. 修改的 JavaScript 通过 `node --check`，`git diff --check` 通过，已运行 `python3 -B scripts/gen_dev_order.py`。

边界：采用原创练习卡池，未实现事件牌或扩展；陈述手动结束，没有强制 30 秒计时。练习机器人使用词语关联，不理解自由文本社交推理。冷恢复需要事先开启 Auto Save 并保留原浏览器的重连凭证。

## Agent 接入

房间 Agent 只接管**机器人座位**的决策，真人座位不动。大厅配置卡新增「Bot Agent」开关（`static/games/deception.html` 模板内），由 `window.obgRoomAgent.setEnabled` 开启房间 Agent。

- 角色：`investigator`（机器人侦探／目击者：发言与指认）、`suspect`（机器人凶手／帮凶：误导发言、反转阶段猜目击者）、`forensic`（机器人法医：地点板、六枚标记、换板）。三者都是可选角色并带 fallback，读档房间移除 Agent 后回到内置 bot；Agent 开启但未配置时 `start_guard` 拒绝开局。
- 私有身份视图与出资人约束：prompt 由被扮演座位自己的公开视图构造，含该座位合法可见的身份与秘密。出资人（提供房间凭据的玩家）看不到的信息不会进 prompt：侦探出资人不接管法医、凶手、帮凶、目击者 bot；目击者出资人不接管知道答案的 bot；出资人不在座位里时只接管侦探 bot。
- 每轮多次调用：法医每局 1 次地点 + 首轮 6 枚标记 + 后两轮各 1 次换板；讨论阶段每个非法医 bot 一次；陈述阶段轮到哪个 bot 哪个 bot 一次；反转阶段帮凶、凶手各发言一次再由凶手猜目击者。机械动作（定案、开始／结束陈述、确认下一轮）仍由内置 bot 推进。
- 多轮记忆：回复里的 `note` 是私有推理摘要，存入 `state['agent']['memo']`，不进任何玩家视图，下次作为 `your_notes` 传回；prompt 同时带公开讨论、自己的历史发言和案情记录。
- 幂等与回退：决策键 `<role>:<case_token>:r<round>:<scope>:<seat>`，已处理键记入 `state['agent']['done']`；回复不合法或被规则拒绝时回退到内置 bot（发言类回退为不发言）。Agent 决策过某 bot 当轮陈述后，内置 bot 不再自行指控，只负责结束陈述。
- 内置 bot 发言：没交给 Agent 的机器人座位由内置 bot 用规则模板发言（讨论、陈述、反转三个阶段各一次，内容来自自身视图的标签匹配；罪犯 bot 的矛头避开答案和同伙，目击者只在两名嫌疑人里指认，法医和放标记阶段保持安静）。Agent 决策过某座位的发言后内置 bot 不再替它补话；内置 bot 已说过的座位也不会再被 Agent 请求。

测试见 `tests/test_deception_agent.py`（Agent 接入）、`tests/test_deception_bot_speech.py`（内置 bot 发言及两者协调）；UI 契约见 `tests/test_agent_ui_contract.py` 的 `test_deception_agent_row_contract`。
## 2026-12-22 UI 优化（DEV_GUIDE 对齐）

只改前端，不改规则、后端和机器人。

- **页头压缩**：删除主板内 26px 大标题和装饰副标题，游戏名改由 `GAME_ASSETS.panelTitle` 显示在公共页头。主板顶栏只保留轮次胶囊、剩余警徽胶囊和阶段动作按钮。
- **阶段按钮按需显示**：Begin Presentations 只在讨论阶段对法医显示，Finish Presentation 只对当前发言人显示，Next Round 只在复盘阶段显示。其他席位通过状态栏看到当前发言人和 ready 进度，不再常驻一排禁用按钮。
- **Hint（💡）**：放在 Help 左边，使用共享 `obgCreateHint`。按身份、阶段和合法动作给出有优先级的建议及理由，中英双语，随状态刷新，Esc 关闭。
- **Explain**：除通用键外，为每张牌、每张场景板、每个描述项和每位嫌疑人注册动态说明，解释具体内容而不只是控件功能。Explain 高亮改用共享的 `.obg-has-explanation`。
- **触屏提示**：只对静态图标（轮次、警徽、已放标记等）显示 3 秒浮动提示。可交互的牌和按钮点击后不再弹提示，桌面悬停和键盘焦点提示保留。
- **原地确认**：法医的地点选择、标记和换板确认框显示在被操作的面板内部（展开的场景板、地点列表或换板框内）。指认和定案确认留在该嫌疑人牌区内。Esc 和空白点击仍可取消，没有 Clear Selection。
- **手机布局**：取消嫌疑人区的内部滚动（原先一屏只露出约 1.5 名嫌疑人），改为可换行的嫌疑人标签页，一次展开一名，牌面放大占满宽度。顺序为法医报告 → 嫌疑人 → 讨论。定案和目击者选择阶段不启用标签页。
- **讨论区加大**：消息区桌面 260px、手机 210px。轮到自己发言时自动展开。消息改为行内排版，长句不再把名字单独甩到一行。
- **结案面板**：新增结案名单，列出每位玩家的身份和奖杯（🏆），答案牌在嫌疑人牌区用绿色高亮。
- **页头单行**：320px 下缩短游戏名并缩小字号，Reconnect、Hint、Help 保持同一行。
- **玩家标记**：座位色点出现在嫌疑人标题、标签页、讨论消息和结案名单。

### 验收记录

- 修改文件：`static/games/deception.html`、`static/games/deception.js`、`static/games/deception.css`、`static/game_assets.js`、`static/index.html`、本文件。
- 浏览器检查（Chrome headless，真实四人多页对局打到结案）：宽度 1440、1024、390、320，覆盖定案确认、选地点、标记原地确认、错误指认、讨论发言、轮流陈述、复盘、结案。检查了 Hint 中英文切换与 Esc、Explain 对 disabled 按钮的解释、触屏静态图标提示 3 秒后消失、触屏点牌不弹提示、Esc 与空白取消选择、手机标签页切换、页头按钮不换行、讨论区高度。全部布局断言通过，无横向滚动、溢出或脚本错误。截图在忽略目录 `tmp/deception-ui2/`。
- 运行检查：`node --check static/games/deception.js`、`node scripts/smoke_load.cjs deception`、`python -m unittest tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_agent_ui_contract`（29 项通过，9 项跳过为其他游戏）、`git diff --check`。
- 未检查：实体 iOS / Android、Windows 字体；仓库自带的 `tests/deception.browser.cjs`（本机没有 Node 版 Playwright，未重跑）；未运行游戏逻辑测试（本次只改 UI）。
- 保留的例外：游戏内状态文字和牌面为中文，属于游戏内容；非游戏 UI（按钮、表单、页头）保持英文。结案后的 Play Again 沿用 Room Control 的 Reopen，本局没有逐席位确认流程。

## 2026-12-23 快捷词条（讨论区点击填入 tag）

只改前端，不改规则、后端和机器人。

- **词条来源**：从本局公开视图生成四类词条——玩家名字（👤）、各嫌疑人的手段（🗡️）、线索（🧩）、法医已放下的现场标记（📍）。只读公开字段，不读任何私密信息。
- **点击填入**：点词条把文字插入讨论输入框的光标处（输入框未聚焦时追加到末尾），自动补空格并遵守 300 字上限；只填入不发送，可连续点多个再补自己的话。
- **座位底色**：每个词条用所属玩家的座位色做浅色底、描边和色点；现场标记用法医的座位色。手段／线索／现场词条前带所属玩家名；超长名字只在词条上截断，填入的仍是全名。
- **桌面端**：词条托盘内联在讨论区输入框上方，四类用标签切换，列表限高内部滚动。
- **手机端（≤600px）**：托盘改为固定在屏幕底部的抽屉 dock，默认只留一条横杆，点横杆展开或收起。展开时自动把输入框顶到抽屉上方，面板底部预留抽屉高度，页面仍可滚动；用 `visualViewport` 让抽屉跟随软键盘上移。
- **可见性**：仅对局进行中、已入座且非法医的玩家显示（法医不能发言）；当前不能发言时词条禁用并提示，结案后隐藏。
- **Explain / Help**：托盘注册 `tags` 说明；Help 新增「快捷词条 / Quick tags」一节（中英双语）。
- **顺带修复**：回归暴露的两处既有裁切——嫌疑人标签页的警徽标记、结案名单的身份文字（加 `flex: 0 0 auto`）。

### 验收记录

- 修改文件：`static/games/deception.html`、`static/games/deception.js`、`static/games/deception.css`、`static/game_assets.js`（`deception.js?v=8`、`deception.css?v=9`、`deception.html?v=6`）、`static/index.html`（`game_assets.js?v=794`）、`tests/deception.browser.cjs`、本文件。
- 浏览器检查（Chrome headless，真实多页对局打到结案）：宽度 1440、1024、390、320。覆盖：桌面内联托盘、四类切换、连续点词条按顺序填入、填入后发送、Explain 模式下点词条只解释不填入、法医与结案后不显示、手机抽屉贴底／默认收起／展开／收起、展开时输入框不被遮挡、面板预留抽屉高度、12 人长姓名视图下抽屉开合与桌面布局无溢出。截图在忽略目录 `tmp/deception-tags/`。
- 运行检查：`node --check static/games/deception.js`、`node scripts/smoke_load.cjs deception`（`LOAD_OK deception`）、`python3 -W ignore -m unittest tests.test_deception tests.test_deception_integration tests.test_deception_agent tests.test_deception_bot_speech tests.test_help_contract tests.test_frontend_style_assets tests.test_agent_ui_contract`（103 项通过，10 项跳过为其他游戏）、`tests/deception.browser.cjs`（PASS）、`git diff --check`。
- 回归脚本的顺带修正（原脚本自上次 UI 优化后已过期）：Room Controls 改为停靠弹层后需先展开再点 Start；Help／Explain 弹窗选择器改为 `.obg-help-dialog` / `.obg-explain-dialog`；移除已删除的面板标题选择器；布局断言前等待视口 resize 落地；手机端指认前先切到目标嫌疑人标签页。
- 未检查：实体 iOS / Android、Windows 字体；软键盘弹出时抽屉跟随上移（`--dc-kb`）只写了逻辑，没有真机验证。
