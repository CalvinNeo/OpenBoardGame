# Task 215: 人生履历 · CV: The Game of Life

## 范围与来源

- 游戏 ID `cv_life`，2–4 人，2013 年基础盒（Filip Miłuński / Granna）。不含 Gossip（绯闻）扩充、促销卡与 CV Pocket。
- 规则来源：英文规则书附录 <https://rulespal.com/cv/rulebook>、<https://cdn.ultraboardgames.com/cv/game-rules.php>、中文规则整理 <https://www.186996.com/Rule/CV.html>。三者互相核对，冲突处以英文规则书为准。
- 卡牌数据来源：BoardGameGeek 图库 <https://boardgamegeek.com/boardgame/143986/cv/images> 的实拍原图（140 张，下载到忽略目录 `tmp/cv_research/orig/`），逐张转录后合并成 `game/assets/cv_life/cards.json`。只录入机制事实（费用、效果、胜利点），不使用任何商业插画，卡面 emoji 为本项目自选。
- BGG：<https://boardgamegeek.com/boardgame/143986/cv>。`averageweight` 1.84（页面 Complexity Weight 1.84/5），游戏选择器显示 1.84。`scripts/bgg_weight_scrape.py` 已登记 URL，但本机直连 BGG 会被 Cloudflare 拦截，数值取自 BGG 页面文本。
- 无外部模型或额外依赖。

## 规则实现

### 准备
- 童年（1–12）、青年（13–38）、壮年（39–58）、晚年（59–75）四个牌堆，洗混后牌轨翻 5 张青年卡。
- 人生目标 8 张：每人 1 张秘密目标，另公开「人数 − 1」张。
- 童年卡：4 人局用全部 12 张；2 / 3 人局用「自行车」加随机 5 / 8 张。每人 3 张，轮抽两步（选 1 留、其余传左手边，再从收到的 2 张选 1）。
- 持有「自行车」者把它翻开放进财产叠，成为起始玩家。

### 回合
1. **掷骰**：4 颗骰子（生效卡的额外骰子最多到 7 颗），可重掷 2 次；厄运骰冻结。
2. **购牌**：从牌轨买 1–2 张，用骰面符号 + 标记 + 打出的手牌支付；3 个好运可免符号费用；文字条件仍须满足。
3. **不幸**：每 3 个厄运符号弃 1 张生效卡（人寿保险可抵消一次）。
4. **写入履历**：健康 / 知识 / 关系可放栈顶或压在任意牌下；工作 / 财产必须放栈顶；事件卡留在手里；双色卡取得时选类型。带红色斜杠的维持费在回合结束前支付，付不起失去该卡。
5. **整理**：牌轨左移补满 5 张；每轮结束弃最左 1 张（2 人局每回合都弃）；牌堆抽完时触发社会援助；标记按生效卡刷新。

### 结束与计分
- 一轮结束并补完牌轨后，晚年牌堆剩余少于玩家人数即结束。
- 健康 / 知识 / 关系按张数查表（1/3/6/10/15/21/28/36/45/55）；财产按牌面分；个人目标按条件；公共目标只给完成最好者，并列各得全部分数。马拉松运动员 / 名人 / 教授生效时对应类型多算 1 张。
- 同分时履历牌少者胜，仍同分则并列。

## 状态机与动作

状态是纯嵌套 dict（`game/cv_life.py`）。阶段 `phase`：`draft` → `roll` → `buy` → `misfortune` →（下一位）→ `round_end` → … → `game_over`；牌堆抽完时插入 `social`。

| 动作 | 说明 |
| --- | --- |
| `draft_pick` | 轮抽选牌，所有人同时选，齐了自动传递 |
| `roll` / `reroll` / `end_roll` | 掷骰、选骰重掷、进入购牌 |
| `play_hand` | 打出手牌（符号、折扣、额外骰子、保险） |
| `buy` | 买牌轨上的牌，带 `kind`（双色卡）和 `under`（压在哪张下面） |
| `convert` / `neighbor_symbol` | 生效卡的符号转换、借用邻居工作卡符号 |
| `end_buy` | 结束购牌，结算厄运 |
| `discard` | 不幸时弃掉某个牌叠的生效卡 |
| `social_take` / `social_skip` | 社会援助免费拿牌或放弃 |
| `next_round` / `confirm_end` | 轮末与终局的全员确认 |

每个动作带 `step`（状态版本），过期动作直接拒绝。服务端校验全部合法性；费用支付由服务端按「先用同型符号、再用万能」自动完成，折扣在费用含对应符号时少付 1 个。

## 卡牌数据

- `game/assets/cv_life/cards.json`：75 张卡 + 8 张目标卡，字段为 `id / deck / name{en,zh} / emoji / types / cost / cost_text / condition / vp / starting_player / effect / event`。
- `effect`：`tokens / dice / throws / reroll_badluck / upkeep / discount / convert / double / neighbor_work / no_more_work`。
- `event`：`tokens / dice / discount / insurance / old_age_only`。
- 规则书点名的特殊卡（人寿保险、动物园之旅、魔术师、环球旅行、记忆大师、心理治疗、提前退休、就业中心、退休金、马拉松运动员 / 名人 / 教授）按规则书编号与效果录入，费用与符号以英文扫描图为准。
- 卡牌中文名为本项目自译，非官方译名。
- 编号存疑的卡见本文件末尾「数据存疑与推定」。

## 前端

- `static/games/cv_life.js`（IIFE，全局 `renderCvLifeGameState` / `showCvLifeHeaderActions`）、`cv_life.html`（模板片段 + Help/Explain 静态锚点）、`cv_life.css`（独立样式，经 `styles` 注册）。
- 布局：状态条 → 牌轨（5 张，主视觉）+ 牌堆计数 + 公共目标 → 骰子与符号池 + 行动按钮 → 我的履历（桌面 5 叠完整卡牌，手机 5 个药丸按钮）→ 手牌 → 玩家栏 → 可折叠日志。
- 交互：点牌轨 / 手牌 / 童年卡弹出原地确认面板（选类型、选位置、3 个好运开关、Buy / Cancel），点面板外侧或 Esc 取消；掷骰阶段点选骰子后 Reroll；点任意卡牌看完整说明；能力按钮打开转换 / 借用面板。
- 符号用 emoji：健康(➕)、知识(💡)、关系(👥)、金钱(💵)、好运(😊)、厄运(☹️)、万能(🃏)、额外骰子(🎲)、重掷(🔄)、胜利点(✌️)。卡牌分四条不同底色的横带：类型色标题栏（类型图标、名称、编号）、暖色费用带（符号靠右对齐，放在右上）、中性插画带、冷色效果带（单独一行），红色斜杠表示维持费。
- Help 用 `obgCreateHelp`（中英切换、6 个章节 tab）。Explain 用 `obgCreateExplain`：通用键 26 个，另外在渲染时为每张卡（`card_<id>`）、每个费用符号（`cost_<id>_<n>`）、每个效果元素（`eff_<id>_<n>`）、卡牌类型、牌堆、公共目标、骰子、符号池、标记、能力按钮和牌叠药丸注册专属说明，所以点任意具体元素都会解释它自己的效果。非交互图标另提供悬停 / 聚焦 / 触屏 3 秒提示。
- 轮末展示本轮小结并等全员 Next Round；终局展示逐项得分表并等全员 Confirm 后才允许 Play Again。
- 标题栏动作顺序：Hint(💡) → Help(?) → Explain(🔍)。Hint 的实现见文末「2026-12-07 Hint 按钮」。

## AI 设计

`game/cv_life_ai.py` 的 `choose_action(view)` 只读公开视图，是启发式评估而非随机或首个合法动作：

- 卡牌估值 = 套装边际分（按当前张数查表）+ 标记价值 × 剩余回合估计 + 财产分 + 目标契合奖励 − 费用权重；事件卡按一次性价值折算。
- 掷骰：保留目标卡需要的符号与好运，厄运骰不动，其余重掷；已有可买好牌时停止。
- 购牌：先看手牌 / 转换 / 借用能否让目标卡变得可买，再买估值最高的卡，最多 2 张。
- 放置：健康 / 知识 / 关系牌在当前生效卡更值钱或带「多算 1 张」时压到下面，否则放栈顶。
- 不幸：优先打保险，否则弃估值最低的生效卡；社会援助拿估值最高的牌。

Select Game 中标记 🤖（已加入 `STRATEGIC_AI_GAME_IDS`）。

## 测试

- `tests/test_cv_life.py`：卡表完整性、准备与轮抽、掷骰 / 重掷 / 冻结、购牌与折扣、3 个好运、工作卡条件、不幸与保险、维持费、标记刷新、补牌与轮末弃牌、计分与平局、隐私、序列化、动作 schema，以及 2–4 人整局机器人对局。
- 共享契约：`tests.test_help_contract`、`tests.test_frontend_style_assets`、`tests.test_game_tags`、`tests.test_game_dev_order`、`tests.test_game_picker_contract`。
- 前端：`node --check static/games/cv_life.js`、`node scripts/smoke_load.cjs cv_life`、浏览器四档宽度检查。

## 数据存疑与推定

卡牌数据由 140 张 BGG 实拍原图逐张转录后合并而成，合并脚本与全部裁剪图放在忽略目录 tmp/cv_transcribe/（不属于仓库）。已知的偏差如下：

- **版次编号不一致**：图库照片来自英文首版、波兰语 Granna 版、西班牙语 Devir 版、德语版、立陶宛语版等。波兰语版编号与英文规则书附录并不完全一致（例如波兰语版「Kumpel z podwórka」印 5、「Psychoterapia」印 55，而英文规则书把 5 给了 Life Insurance、把 53 给了 Psychotherapy）。本实现以英文规则书附录的编号为权威，其余卡牌按人生阶段区间推定，因此部分卡的编号可能与某个具体印刷版不同。
- **编号为推定**（区间内空号，照片读数冲突或缺失）：2、3、13、26、56、61、62、63、69。
- **完全没有照片证据**：童年卡 4 与 6。两者按 1/2/3 号童年事件卡（无费用、+1 基础符号）的模式补为 +1 健康与 +1 好运；名称「运动社团 / Sports club」与「幸运符 / Lucky charm」是本实现自拟的标签，不是核实过的官方卡名，待实物核对。
- **效果行被遮挡或未读到**：56 Leisure time（费用 [L] 来自实拍，效果行被相邻卡遮住）暂按「打出后获得 1 个万能(🃏)符号」处理；61 Discussion club（只有标题目击）费用按同类知识卡保守取 [K,K]，效果暂按「每回合提供 1 个知识(💡)符号」处理。两者都待实物核对。
- **费用未读到**：5 Life Insurance 与 11 Zoo trip 的费用按免费处理（规则书只给出效果；实拍里青年期的 30 号 Life Insurance 费用是 1 个金钱(💵)）。
- **有照片但放不进牌堆的目击**：Sailing（财产，费用 [M,M] + 胜利点）、Athlete / Sportsman（工作，费用 [H,H,H]，效果 [H,M]）等在各阶段牌堆已满的情况下未录入。
- **卡牌中文名**为本项目自译，不是官方译名。
- **MBA（19）的折扣是「工作」而不是「知识」**：英文扫描图与 g04 的高置信读数都显示效果行方块是蓝色「CV」图标（工作类型），因此实现为「购买工作卡时少付 1 个符号」，引擎支持按卡牌类型的折扣。
- **成功人士（82）每套 4 分**：英文规则书附录写 3 分，但目标卡实拍（4528868 / 4528872）效果行是「2 个财产方块 + 1 个工作方块 → 4」，台湾规则整理也写 4 分，本实现按卡面取 4 分。

## 验收记录

- 测试：python3 -m unittest tests.test_cv_life tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order 全部通过（48 项）。tests.test_game_tags 仍失败，原因是仓库里 marrakech 已注册但 GAME_TAG_IDS 缺它，与本任务无关。
- 前端：node --check static/games/cv_life.js、node scripts/smoke_load.cjs cv_life 通过。
- 界面：用 playwright-core 驱动本机 Chrome，在 320 / 390 / 1024 / 1440 四档宽度下渲染 draft、roll、buy、misfortune、social、round_end、game_over 七个阶段的真实对局视图，检查页面与面板横向溢出、元素裁剪和 JS 报错，全部为 0；截图在忽略目录 tmp/cv_ui/。
- 交互：同样在 390 与 1024 两档宽度下用真实点击走完童年轮抽、掷骰、购牌（含 3 个好运开关）、打出手牌、结束回合、不幸弃牌、社会援助领取、下一轮、终局确认、Help 与 Explain，并核对发出的动作负载。这一步查出并修掉了三个缺陷：购买 / 领取动作把面板类型写进了卡牌类型字段；社会援助阶段点牌轨只打开详情而没有领取面板；手机端不幸阶段没有弃牌入口。
- 未检查：实体 iOS / Android、Windows 字体、真实多房间开局与重连的完整端到端流程、其他游戏的回归。

## 并行提交说明

本任务进行期间，另一会话的提交 53caf19c（new games with m4）卷入了本任务的中间版本，其中 game/assets/cv_life/cards.json 是带占位卡的临时卡表。工作区当前的文件已是正式数据（git status 显示该文件为已修改），需要提交工作区改动才会覆盖仓库里的占位版本。

## 2026-12-06 排查与修复

- 保留原有已暂存与未跟踪的本地修改，未创建提交或分支。本次修改 `game/cv_life.py`、`game/cv_life_ai.py`、`static/games/cv_life.js`、`static/game_assets.js`、`static/index.html`、`tests/test_cv_life.py`，新增 `tests/cv_life.browser.cjs`，并更新本文件；未修改卡表和游戏 CSS。
- 动作校验：按动作要求 `card / dice / slot / kind / from / to / count / neighbor / symbol` 等必要字段，拒绝非 Python 整数的索引，避免缺字段和 `0.0` 索引导致服务端异常。购买已取走的牌轨位置、给事件卡指定履历类型时，在扣费或改动状态前返回错误。
- 人寿保险：掷骰或购牌阶段提前打出的保险会在不幸结算时抵消对应次数，一张仅抵消一次。没有履历牌时直接结束不幸，不会因为手中有保险而被迫消耗它。
- 特殊能力：魔术师与环球旅行的每回合一次能力只能转换一个符号，不能用大于一的 `count` 绕过限制。公开视图增加 `can_reroll_badluck`，前端和机器人在心理治疗可用时可以选中冻结的厄运骰，用过后恢复冻结限制，Explain 和提示同步说明例外。
- 公开视图：补齐已购但尚未放入履历的牌、本回合已打出的牌，以及当前轮和历史小结引用的卡牌，防止购牌区、已打出区与轮末小结缺牌。其他玩家和观战者可以看到当前行动者的骰子、符号池与公开操作，折扣、费用与能力按行动者计算；未公开的童年手牌、秘密目标和其他玩家的 `hand_info` 保持隐藏。
- 社会援助：日志与轮末小结记录实际领取者，而非刚结束回合的人。牌轨区域提供 `Skip`，即使所有卡牌均不满足取得条件，也能放弃援助继续游戏。保险快捷入口使用与手牌一致的确认面板，非行动者不能在手牌详情中误发出牌请求。
- 机器人：掷骰阶段也提供牌轨费用，机器人不再因为费用列表为空而盲目重掷所有基础符号；可以正确保留购牌所需骰面并使用心理治疗。

### 验证与 UI 验收

- `python3 -m unittest tests.test_cv_life tests.test_frontend_style_assets tests.test_help_contract`：66 项检查完成，无失败，其中 3 项为其他游戏的已有 Explain 合约跳过。CV 自身 50 项测试通过，覆盖错误动作不改变状态、保险、转换次数、社会援助、公开信息与隐私、轮末卡牌和机器人行为。
- 额外运行 2 / 3 / 4 人各 40 个种子的机器人完整对局，共 120 局全部完成，无非法动作或无合法行动的死局。
- `node --check static/games/cv_life.js`、`node --check static/game_assets.js`、`node --check tests/cv_life.browser.cjs`、`node scripts/smoke_load.cjs cv_life` 与 `git diff --check` 通过。
- 浏览器运行：`ROOM_TEST_URL=http://127.0.0.1:8798 PLAYWRIGHT_MODULE=<已有 Playwright 安装目录> node tests/cv_life.browser.cjs`。真实 Socket.IO 双人开局、两步童年轮抽、掷骰、可支付时购牌、轮末等待全员确认、进入第二轮及刷新重连通过。服务器存储隔离在忽略目录 `tmp/cv-review/data/`，未使用现有运行存档。
- Chrome 桌面 / 触屏上下文覆盖 320、390、1024、1440px：检查掷骰、购牌、保险确认、社会援助、对手 / 观战视图、轮末与终局。无页面横向滚动、内容越界或相邻控件重叠，Help 与 Reconnect 保持同行。四档截图人工复核，位于忽略目录 `tmp/cv-review/browser/`。
- 心理治疗的可选 / 已使用 / 无卡三种状态、保险确认负载、援助 Skip、已购 / 已打出卡牌、轮末 / 终局等待按钮、Help 中英与全部章节、Explain 含禁用按钮、Escape、鼠标提示、触屏提示替换及三秒自动消失通过，浏览器无 JavaScript 异常。
- 本次相关 DEV_GUIDE 布局、交互、懒加载和验收条目已检查，无新增商业素材或布局例外。未实测实体 iOS / Android、Windows 字体、其余游戏与全项目套件，不宣称全项目或所有设备完整验收。原有「数据存疑与推定」仍待实物核对，本次不凭推测修改卡牌数据。

## 2026-12-07 Hint 按钮

DEV_GUIDE「通用的交互」要求 Hint 放在 Help 左边，并提示当前可以做什么、结合局势给出优先级和理由。

- 入口：`cv_life.html` 的 `cvLifeHeaderActions` 在 `cvLifeHelpBtn` 之前新增 `#cvLifeHintBtn`（💡 图标，尺寸与 Help / Explain 一致：桌面 36px，≤900px 28px）。Explain 的 bypass 列表加入该按钮，Explain 模式下点它会退出 Explain 并直接打开提示。
- 实现全部在 `static/games/cv_life.js`，只用公开视图和自己的手牌 / 秘密目标，不读取别人的隐藏信息。`buildHint(view)` 按阶段给出结论：
  - 童年轮抽：按估值排 2 张候选，说明套装边际分、一次性效果与起始玩家标记。
  - 掷骰：未掷时提示先 Roll 并给出 2 张最值得瞄准的牌轨卡；已掷时若已有付得起的卡就提示 Done，否则逐颗判断哪些骰子对目标无用、建议重掷；已出现 2 个好运骰时提醒再掷 1 个好运可免费拿牌。
  - 购牌：按估值列出最多 2 张可买（或可用 3 个好运免费拿）的卡，理由含费用、套装边际分、生效效果、折扣、目标契合与放置建议（压在哪张牌下面）；买不起时先建议能补齐缺口的手牌、符号转换能力或好运，再提示 End Turn。
  - 不幸：先看能否打保险抵消，否则按估值从低到高列出要弃的生效卡。
  - 社会援助：按估值给出免费拿哪张牌及放置建议。
  - 轮末 / 终局：提示 Next Round / Confirm，并说明牌堆剩余与结束条件。
  - 额外提醒：付不起维持费的生效卡会失去；厄运达到 3 个时结束回合要弃卡。
  - 不是自己的回合 / 观战：只说明现在轮到谁、可以先看什么。
- 估值：`cardWorth` = 套装边际分（按当前张数查表）× 1.2 + 工作基础分 + 财产分 + 标记 / 骰子 / 重掷 / 折扣 / 转换 / 借用 / 多算一张等效果价值 × 剩余回合折算 + 目标契合奖励；事件卡按一次性价值折算。目标契合按单个目标算增量，只有真正加分的目标才会写进理由。
- 展示：`renderHint()` 渲染成模态 `<dialog class="cvl-hint-dialog">`（标题、Close、Esc 关闭、点遮罩关闭），条目带「优先 / 其次 / 可选」标签和逐条理由；对局状态变化时若面板开着会即时刷新；离开对局时自动关闭。
- Help 的「操作」章节补充了 Hint 的说明。

### 验证

- `node --check static/games/cv_life.js`、`node scripts/smoke_load.cjs cv_life` 通过；`python3 -m unittest tests.test_cv_life tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order` 68 项通过（2 项为其他游戏已有的跳过）。
- `tmp/cv_ui/check_hint.cjs`（playwright-core + 本机 Chrome）：7 个真实阶段（draft / roll / buy / misfortune / social / round_end / game_over）加 4 个合成局面（已掷待重掷、不是自己的回合、观战、牌轨都买不起）× 320 / 390 / 1024 / 1440 四档宽度共 44 组，全部满足：面板打开、Esc 可关、完整落在视口内、面板 / 内容 / 页面横向溢出为 0、Hint 按钮在 Help 左侧且尺寸一致、无 JS 报错。这一步查出并修掉了不幸阶段把卡牌对象当 id 二次查询、导致面板打不开的缺陷。
- 同一轮回归：`check_ui.cjs`（28 组，无溢出 / 裁剪 / 报错）、`check_interactions.cjs`（20 步真实点击，动作负载正确）、`check_explain.cjs`、`check_card_overflow.cjs`、`check_all_card_boxes.cjs`、`check_played.cjs` 全部通过。
- 版本：`cv_life.js?v=6`、`cv_life.css?v=4`、`cv_life.html?v=2`，`static/index.html` 的 `game_assets.js?v=444`。
- 未检查：实体 iOS / Android、Windows 字体、真实多房间对局中的 Hint 端到端流程。

## 2026-12-09 Hint 迁移到共享对话框

- Hint 改用 `window.obgCreateHint`（设计见 `designs/task226.md`）。删除脚本里创建的 `<dialog class="cvl-hint-dialog">`、`renderHint()` / `openHint()`、标题与 Close 文案、遮罩点击与 `aria-expanded` 处理；`cv_life.css` 删除 `.cvl-hint-dialog`、`.cvl-hint-head`、`.cvl-hint-title`、`.cvl-hint-close`、`.cvl-hint-body` 外壳样式，正文样式改挂在 `.obg-hint-dialog` 下并适配深色对话框。
- `onOpen` 退出 Explain、隐藏 tooltip；`render(lang)` 把 `lang` 传给 `buildHint(view, lang)`，并继续传给 `cardReasons` / `placementAdvice` / `upkeepNotes`；状态变化时调用 `refresh()`，离开对局时 `close()`。Explain 的 bypass 增加 `.obg-hint-dialog`。
- 文案按简短直白重写：每条建议 = 一句要做什么 + 最多一句理由（`item()` 只保留第一条理由），放置建议并入「要做什么」，局势提醒最多 3 行。评分、排序与用到的数据不变。
- 验证：`node --check static/games/cv_life.js` 通过；`node tmp/hint_check.cjs cv_life 2` 42/42 通过（320 / 390 / 1024 / 1440）。
- 未检查：实体 iOS / Android、Windows 字体；Hint 在真实多房间对局中的端到端流程。`static/game_assets.js` 的 cv_life 脚本与样式版本需由中枢统一升级。
