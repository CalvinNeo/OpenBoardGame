# Task 141：幽港迷城 / Gloomhaven

## 目标与版本范围

新增 `gloomhaven`，支持 1–4 位玩家、房间机器人、存档与断线重连。实现可完整打完的**战术遭遇版**：六种初始职业、三个原创双房间遭遇、可选择难度、双卡行动、先攻、六角格移动、怪物自动行动、攻击修正、状态、元素、拾取、道具、短休／长休、失去卡牌抵伤与耗尽。单人控制两名佣兵，多人各控制一名；胜利后全员确认推进下一遭遇，失败后全员确认重试。

规则骨架以 [初版规则书](https://online.flippingbook.com/view/642368833/) 第 16–32 页为准，区别于 2025 第二版。本次不是 95 个商业剧情关卡的完整战役移植：使用原创关卡、重新编写的职业精简能力牌，不复制商业卡图、地图、剧情。保留六职业的起始生命与手牌容量（蛮族 10／10、工匠 8／12、织法者 6／8、恶棍 8／9、裂岩者 10／11、心灵窃贼 6／10）；未实现召唤物、职业升级、退休、城镇事件、商店和遗产解锁。入口副标题及 Help 明示此范围。经验与金币记录为遭遇系列成绩，关卡间恢复卡牌、生命和道具。

## 游戏流程与规则

- 准备阶段选择职业，单人选择两名不同职业；房主选择三个遭遇之一作为起点、难度（0–2）。全员 Ready 后开战。
- 每轮秘密选两张手牌，第一张为先攻牌；提交可撤回，所有存活佣兵提交后一起公开。先攻小者先行动；玩家与怪物同值玩家先，同玩家先看另一张牌，再按座位／佣兵顺序稳定裁决。长休先攻 99。
- 每名佣兵在行动时自由选择一张牌的上半和另一张牌的下半，先上后下或先下后上均可。每半的技能按顺序执行，可跳过；可改成基础 Attack（⚔️）2 / Move（👣）2，基础动作不烧牌。卡牌用完立即进入弃牌或失去区。
- 六角地图以轴坐标建模；移动支持逐格及提前结束，穿过友军但不能在友军格结束，敌军和障碍阻挡。关闭的门可由角色移动开启，揭示下一房间；新怪物按本轮先攻规则加入。陷阱造成伤害、困难地形多耗 1 移动力。墙和关门阻挡视线；原创新地图不设计角点视线争议。
- 攻击按射程、视线、护盾、穿刺、中毒及 20 张标准攻击修正牌计算；远程贴身攻击劣势，优势／劣势取两张较好／较差，互相抵消。翻到 ×0／×2 后轮末洗回。每名角色独立牌堆，怪物共享牌堆。
- 支持中毒（☠️）、创伤（🩸）、缴械（⛔）、定身（⛓️）、晕眩（💫）、困惑（🌀）、强化（✨）。负面持续状态按角色回合结束时限移除；中毒／创伤由治疗清除，带中毒的治疗不恢复生命。产生的六元素在行动者回合结束变强，轮末强→弱→消失，不能在生成它的同一回合消费。
- 短休在轮末回顾期间进行：随机失去一张弃牌，可付 1 点生命重抽一次，随后回收其余弃牌；长休占整回合，选择失去一张弃牌、治疗 2 并恢复已横置道具。两种休息均要求至少两张弃牌。
- 每次角色受伤时暂停：承受伤害，或失去一张手牌／两张弃牌抵消该次伤害；本轮选定但未执行的牌不能用于抵伤。攻击附加状态仍然生效。生命归零或轮初无两张手牌且无法休息则耗尽，所有角色耗尽失败。
- 守卫、弓手、活骸自动按怪物能力牌行动；同类精英先、普通后。聚焦按到攻击位置所需步数、距离、先攻排序；优先不踩陷阱的路线，远程尽量摆脱劣势。每只怪物有独立回合／状态，怪物能力同类共用。
- 击杀掉落金币（💰），回合结束拾取脚下金币，Loot 按范围拾取；支持治疗药水（一次性）和疾行靴（长休刷新）。经验（⭐）、金币和击杀数在结算展示。
- 每轮全部行动完成进入 `round_review`；所有玩家（包括耗尽角色的控制者）点击 **Next Round** 后继续。短休尚未处理完不能确认。机器人只确认自己的席位。遭遇结算同样全员确认，再推进／重试，第三关胜利显示最终结果。

## 服务端与接入

`game/gloomhaven_data.py` 存放职业／卡牌／怪物／地图数据；`game/gloomhaven.py` 负责规则、合法动作、私有视图与基于公开视图的练习 AI。状态可 JSON 往返，随机过程用可恢复计数器，动作携带 `game_token / scenario_attempt / round / revision`。单人两佣兵通过 `hero_id` 区分；服务端校验控制权、参数类型、阶段、距离、选牌与目标，拒绝动作不产生任何状态变化。版本过期明确拒绝，客户端收到新状态后重新操作。

公开视图隐藏未揭示房间、怪物能力牌／攻击修正牌顺序、随机种子、他人手牌和未公开选牌；合法交互选项由服务端生成，AI 也只读取本人公开视图。接入 registry、中文名、标签、开发顺序、按玩家广播、活动私密存档保护及凭座位 token 的冷启动恢复；不改动其他游戏的现有逻辑。

## 前端（FRONTEND.md / task40.md）

- 新建 `static/games/gloomhaven.{html,css,js}`，IIFE 私有作用域，公开入口带 Gloomhaven 前缀。登记 `GAME_ASSETS` 按需加载；首页仅空面板、页头和弹窗挂载位，更新修改资源的版本号。兼容 DOMContentLoaded 后加载并回放最新房间状态。
- 原创 CSS／SVG／Emoji：暖灰羊皮纸外框、深蓝石室、铜金先攻标识；角色／怪物同时显示符号、名称与生命。桌面地图、行动和卡牌相邻，手机纵向重排、手牌双列。地图自适应尺寸，无拖拽或横向页面滚动；长日志内部滚动，长名字换行。
- 点选两张牌时保留列表滚动；按顺序显示 1／2，点击选中牌撤销。行动半区、基础动作、格子、目标、休息与抵伤均使用按钮，不输入 JSON。空白／Esc 取消本地选择，弹窗支持 Esc 与焦点返回。
- Help 集中完整规则、范围和线上约定；Explain 捕获所有操作，仅可解释对象显示虚线和问号，禁用按钮仍支持，解释后自动退出。静态 Emoji／缩写可悬停或聚焦提示，手机点按 3 秒自动消失、新提示替换旧提示。Help／Explain 同列文字与 Emoji。不新增逐区 i。
- 游戏无关 UI 使用英文。Next Round／End Turn 等明确按钮不重复确认。避免文字、Emoji、卡牌或地图重叠，检查 1440／768／390／320px。
- 轮末逐佣兵汇总行动，突出自己控制的佣兵；他人回合公开显示正在使用的牌／技能和地图变化。RC 隐藏时，若有需要本人处理的操作，用红色边框提示。

## 验证计划

规则测试覆盖单人双佣兵、职业容量、选牌保密、先攻破平、上／下互斥与基础动作、障碍／门／陷阱／视线、修正牌与状态、元素时机、抵伤、短休重抽／长休、耗尽、胜败、全员轮末确认、关卡推进／重试、过期和非法动作原子性、JSON 恢复、AI 完整对局。房间集成验证注册、机器人调度、私密广播、存档保护及重连。

运行 `python3 scripts/gen_dev_order.py`；本游戏运行模块与集成测试，共享接入运行房间／机器人／名称／标签／开发顺序／按需资源检查。浏览器实际建房和多视口检查、Help／Explain／触屏提示、选择与动作、存档重连；截图存于 `build/gloomhaven-ui/`。完成后补充实测结果。

## 实施记录

已按本方案完成战术遭遇版：六职业共 60 张精简能力牌、三个原创双房间关卡、单人双佣兵与 2–4 人合作、公开信息练习 AI、规则引擎、私有视图、活动存档保护、冷启动重连，以及独立按需加载的 HTML／CSS／JS。未使用商业 UI、卡图、地图或剧情素材；版本范围和线上约定在主界面副标题及 Help 中明确展示。

- `python3 -m unittest tests.test_gloomhaven tests.test_gloomhaven_integration`：38 项通过。包括 1–4 人 × 3 个关卡的 12 场完整对局，以及 1–4 人各自从第一关到第三关的完整标准难度系列；每步检查卡牌守恒。覆盖先攻破平、陷阱抵伤、休息、元素、回收能力、状态到期、怪物聚焦、胜败、原子拒绝、JSON 恢复和不读取隐藏信息的 AI。
- 房间集成涵盖目录、单人开局、私密选牌广播、跳过 schema 时的服务端校验、活动存档下载／克隆保护、凭原座位 token 冷启动恢复，以及真实机器人调度不能跨过真人轮末确认。补充用已经秘密提交选牌的实际战斗存档验证恢复；该独立回归通过。
- `python3 -m unittest tests.test_room_session tests.test_bot_threading tests.test_game_tags tests.test_game_names tests.test_game_dev_order tests.test_frontend_style_assets tests.test_frontend_script_names`：42 项通过。已执行 `python3 scripts/gen_dev_order.py`，维护目录开发顺序。
- `tests/gloomhaven.browser.cjs`：真实双会话 + 房间机器人完成一轮、双方确认后推进、刷新重连；卡牌选择／提交、半区动作、地图移动与攻击确认、烧牌抵伤、短休／长休、Help、Explain（含禁用按钮和无解释按钮拦截）、Esc／空白取消、触屏 3 秒提示、选牌保留滚动、隐藏 RC 红框提示均通过。14 种状态 × 1440／768／390／320px 共 56 组布局检查通过。
- `tests/game_assets.browser.cjs`：公共按需加载、首次状态恢复、切换／重进房间、资源失败重试、样式覆盖顺序与重复加载检查全部通过。
- JavaScript 语法检查及相关文件 `git diff --check` 通过。未运行无关游戏的全量逻辑测试。
- 截图位于 `build/gloomhaven-ui/`，包含准备、选牌、探索、抵伤、轮末回顾、Help 与最终结果；已实际查看代表性桌面、390px 和 320px 截图。

本版是完整可玩的战术遭遇系列，不声称实现原版完整剧情战役。格心视线、固定先攻终极破平、独立难度参数、精简职业／怪物牌与短休重抽抵伤边界都已在 Help 中说明。

## Agent 模式（城主模式）与 UI 重做（2026-12-22）

### 城主模式（Agent）

- 房间配置卡新增 `Mode`：Classic / Agent。选择 Agent 时同步开启房间 Agent（`agent:enable`）并发送本机 Agent 设置；游戏登记在 `static/room.js` 的 `GAMES_WITH_OWN_AGENT_CONTROL`，共享的 Bot Agent 行对它隐藏。开局后配置卡隐藏，模式不可更改。经典模式没有旁白与节拍。
- 两种模式规则完全相同。Agent 担任「城主」只做旁白：开场 `intro`、推开门 `reveal`（仅新房间被揭示时）、轮末 `round_end`、佣兵倒下 `exhaust`、遭遇结束 `ending`。`game_over` 之后框架不再调用 Agent，剩余节拍改用内置文本并清空队列。
- 接入遵循 `designs/introduce_ai.md`：角色 `narrator`（`required=False`，带 `fallback`）、`agent_rules`、`agent_request`、`agent_apply`、`start_guard`、`sync_room_config_after_start` 都在 `game/gloomhaven.py` 的 `SERVER_HOOKS` 上声明，`app.py` 没有游戏 id 分支。`agent_keeps_result_on_state_change=True`，`agent_apply` 自己按 key 丢弃过期结果。
- 决策键 `narrate:<game_token>:<scenario_attempt>:<beat.seq>`。输出为纯文本旁白；空输出或与内置文本相同时记为 `builtin`。Agent 不可用或被移除时，旁白由 `_builtin_narration` 生成。
- 隐私：prompt 只含公开信息（节拍、关卡与氛围文本、队伍职业／生命／手牌数／状态、已揭示房间里的敌人、最近 8 条公开日志），不含随机种子、他人手牌内容、未揭示房间、怪物能力牌与攻击修正牌顺序。凭据只在内存；`seed` 不进房间配置、公开视图、emit 与日志。
- 上手引导两种模式相同：💡 Hint 由内置规则生成当前步骤的建议、理由与可直接执行的按钮。当前后端不产出 Agent 建议，`view.guide` 私有建议管线（仅发给对应座位）已预留但未接入 Agent。
- 终局新增 `confirm_end`：远征通关后停在 `scenario_review`（`result.final=True`），全部玩家按 **Confirm results** 确认后才进入 `game_over`；钩子开启 `requires_confirmed_end_to_reopen` 与 `notify_confirmed_end`。战斗失败仍走 `continue` 重试，不出现 `confirm_end`。

### UI 重做（DEV_GUIDE / task40 / room_control）

- 面板去掉自造根容器框，铺满可用宽度。桌面两列（地图与情报在左、手牌在右，佣兵条跨全宽在上）。≤1024px 单列，顺序为地图 → 佣兵 → 手牌与命令 → 情报。
- 移动、攻击、治疗改为地图上原地确认：点高亮格子后在地图容器内弹出 Move / Attack / Heal 与 Cancel，浮层不越出地图。没有专门的 ACTION 区，也不在命令区列出目标按钮。命令条只保留 Commit、Long Rest、End Turn、Skip、Take Damage 等少数动作。
- 点空白地图或按 Esc 取消选择，没有 Clear Selection 按钮。界面不使用 P1/P2/H1/H2 指代，佣兵统一显示职业图标、职业名与操控者名字。
- 页头顺序为 💡 Hint → Help → Explain，Hint / Help / Reconnect 同行。Explain 解释到具体元素，包括禁用控件、模式徽章、旁白卷轴、情报区和回顾区。静态图标可悬停提示，手机点按 3 秒后消失。
- 轮末回顾显示每名佣兵本轮行动与剩余手牌。终局回顾面板列出每关结果和每名佣兵的经验、金币与击杀，并提供 **Confirm results**。
- 资源版本：`gloomhaven.js?v=8`、`gloomhaven.css?v=5`、`gloomhaven.html?v=3`，首页加载器 `game_assets.js?v=746`。

### 本轮验证

- `python3 -m unittest tests.test_gloomhaven tests.test_gloomhaven_agent tests.test_gloomhaven_integration`：59 项通过。覆盖模式校验、钩子角色、经典模式无节拍、公开 prompt 隐私、过期与回退、各类节拍、终局全员确认、失败重试、终局前拒绝 `confirm_end`、reopen 门控与旧存档兼容。
- 追加 `tests.test_server_hooks tests.test_frontend_style_assets tests.test_help_contract tests.test_hint_contract tests.test_agent_ui_contract tests.test_agent_room tests.test_agent_runtime` 后合计 173 项通过（9 项跳过）。
- `node --check static/games/gloomhaven.js` 与 `node scripts/smoke_load.cjs gloomhaven` 通过。
- `tests/gloomhaven.browser.cjs`（`ROOM_TEST_URL=http://127.0.0.1:8791`）：真实双人加房间机器人完成一轮、轮末屏障、刷新重连、大厅模式与 `agent:enable` 联动、原地确认、Hint / Help / Explain、旁白历史、触屏 3 秒提示、终局确认按钮与解释全部通过。16 种状态 × 1440／1024／390／320px 共 64 组布局无溢出。截图写入 `tmp/gloomhaven-ui/`（运行产物，不入库）。
- 未用真实模型端点做端到端调用，房间级集成使用假 `run_agent`。`tests/game_assets.browser.cjs` 在本工作区仍因共享脚本断言过期而失败，与本游戏无关。
