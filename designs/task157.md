# Task 157：D&D Starter Set — 边陲英雄中文版

## 版本与定位

默认模组是《边陲英雄》（Heroes of the Borderlands，2025 年 9 月 16 日发行）。2026-12-22 用户要求新增第二个模组《范戴尔的失落矿坑》（Lost Mine of Phandelver，2014），两个模组在同一游戏内并列可选，见下文「第二个冒险模组」。基于新版第五版（2024）规则，标准房间 3–5 人：一名地下城主（DM）与 2–4 名冒险者，角色等级 1–3。第一席默认 DM，其他席位可用机器人补足。保留自由叙事、探索、交涉及 DM 裁定，不把本作变成固定刷怪游戏。

四种职业板：战士、牧师、游荡者、法师，搭配族裔与背景卡。冒险由边陲要塞（Keep on the Borderlands）、荒野（Wilderness）、混沌洞窟（Caves of Chaos）三个区域构成，可自由往返。使用自行编写的中文摘要、重建的角色数据与自制地图（默认模组为 CSS/Emoji 战术图，矿坑模组为原创生成的 PNG 平面图），不复制商业插画或官方地图。公开资料不足以逐项核对盒内全部 200 多张卡牌和全部房间，因此本次交付明确标为“中文线上适配”：提供可完整运行的三个区域、任务与遭遇，并提供 DM 裁定工具；不声称是官方中文授权版或实体内容的逐项数字复刻。

## 可玩流程

1. 第一席真人担任 DM；冒险者选择不重复的职业板，并搭配族裔与背景，全员 Ready 后开始。
2. DM 阅读私有场景提示并向大家叙述，选择路线，发起属性／技能／豁免检定或遭遇。玩家通过房间聊天描述行动，按按钮掷骰；DC 与未公开 DM 记录不提前发送给其他玩家。
3. 战斗使用每格 5 尺的自制方格地图（默认模组为 10×8 地形预设，矿坑模组为按场景尺寸的平面图，最大 14×11）。服务器生成先攻，按顺序逐个行动；DM 控制怪物，玩家控制自己的角色。移动、近战／远程攻击、施法、闪避、疾走、脱离、援助倒地角色、药水和结束回合均使用按钮与目标选择。
4. 每个战斗轮结束后停止，展示本轮逐条结果，突出与自己相关的条目。仍可行动的席位（含真人 DM）点击 Next Round 后才继续；角色阵亡或无法行动（倒地、被震慑）的席位由引擎自动确认，不被反复要求点确认；Agent DM 不占席位。最后一只怪物被击败、和平解决和队伍失败也先进入结果回顾。
5. 场景解决获得一次性金币奖励，可在安全据点购买治疗药水。以边陲要塞为安全据点，探索荒野的道路、林地、落叶松林与沼泽，或进入混沌洞窟的不同巢穴。DM 可授予 2 级／3 级里程碑，并按团内目标发起冒险结算，全员确认进入结局；不会强制一本道路线。

## Agent 地下城主（2026-12-22）

房间设置卡「地下城主 DM」新增「Agent DM（2–4 人）」。选它后 DM 席位由 Agent 担任，冒险者仍走原有规则引擎，两个人不需要真人 DM 就能开局。

- 开局条件：房间的 Agent 已开启且已配置凭据（`start_guard` 拦截），2–4 名冒险者、至少一名真人；目录 `min_players` 由 3 降为 2。真人 DM 模式不变，仍要求 3–5 人且第一席是真人。
- 虚拟席位：`dm_mode="agent"` 时 `state["dm"]="agent:dm"`，不出现在 `players` 里，不参与 Ready 与轮末确认。
- 调用时机（`agent_request`）：冒险者在探索或战斗中 `say`、选路线 `travel`、掷完检定或释放需 DM 裁定的法术后（scope `ruling`）；战斗中轮到怪物时（scope `monster_turn`）。准备阶段、轮末回顾和有待掷检定时不调用。
- 输出：`{narration, note, actions[]}`，actions 最多 12 条，逐条交给 `apply_action` 走规则引擎校验。非法动作跳过；阶段或当前回合变化即停止本批；怪物回合应用后仍停在 DM 回合则服务器自动 `end_turn` 兜底，牌桌不会卡在怪物回合。
- 决策键 `dm:<game_instance_id>:<scope>:<dm_seq>:<window_id>`，过期结果忽略。`say` 会推进 `window_id`，新消息不会复用旧键。
- 冒险者侧探索阶段的唯一入口是给 DM 发消息（`say`）。地点与常用动作按钮只是快捷填词：点击只把「我们前往【…】」「我想短休…」之类的句子填进输入框，不直接执行；发送时消息带上所点按钮的意图（`intent`：`travel` / `rest` / `potion` / `stabilize` / `second_wind` / `buy_potion`），由规则引擎在合法时执行，非法时保留消息并在日志里说明。Agent 模式下 `travel` 意图直接带队出发，DM 只描述到达；真人 DM 模式下 `travel` 意图只是请求，路线仍由 DM 选择。
- 已执行的意图写入 `state["dm_intent"]`，随本轮待响应的 DM 回合进入 prompt 的 `applied_intent`。Agent 被要求只描述结果；同一条消息后的重复 `travel` 会被丢弃，队伍不会被带着连走两站。
- 战斗中的移动、攻击、施法、喝药等仍由角色直接操作，不经过消息。探索中的法术卡同样直接施放（需要法术位与目标），默认收起。
- 下一步建议（2026-12-22）：DM 输出新增可选的 `options`（2–4 条短句）。引擎去重、截断到 80 字后写入 `state["dm_options"]`，随公开视图发给全队，前端在「给 DM 发消息」里渲染成「💡 DM 建议的下一步」按钮。建议只在探索阶段保留，发送新消息、队伍移动或切换阶段时清空，战斗回合不给建议。点选只把句子填进输入框（不带规则意图），不会聚焦输入框，也不会弹出输入法；原有的「下一站」「我想」快捷按钮同样不再抢输入框焦点。
- 可见范围：DM 是裁判，prompt 含场景私有提示、怪物完整记录、检定 DC 和 DM 备忘；钩子不声明 `sponsor_id`，即不做出资人可见范围限制（与 AI 画物语同样的取舍）。场景提示、检定 DC、DM 备忘、怪物敏捷与剩余行动资源不进入冒险者视图；怪物的生命、护甲、攻击、伤害、射程与速度对全桌公开（见下文「敌人名册」）。
- 前端：游戏自带房间配置卡 `dndStarterSetConfigBox` 控制 Agent DM，并登记到 `static/room.js` 的 `GAMES_WITH_OWN_AGENT_CONTROL`，隐藏共享 Bot Agent 开关。
- 测试：`tests/test_dnd_starter_set_agent.py`（角色声明、调用时机、非法动作、过期键、怪物回合兜底、隐私、存档往返、start_guard、房间级端到端）。

## 第二个冒险模组：范戴尔的失落矿坑（2026-12-22）

用户要求新增模组「范戴尔的失落矿坑」。接入方式是现有 `dnd_starter_set` 游戏里的第二个可选模组：房间设置卡「冒险模组」下拉（`borderlands` / `phandelver`），写入 `config["adventure"]`，开局后锁定；规则引擎、Agent DM 与界面全部复用，不另起一个游戏。

- 名称：按用户写法显示「范戴尔的失落矿坑」（英文 Lost Mine of Phandelver，标识 `phandelver`，图标 ⛏️）。中文圈常见译名有凡戴尔／凡达林，没有官方中文版，游戏内统一用前者。
- 数据：`game/dnd_starter_set_data.py` 新增 `ADVENTURES`，每个模组带 `name / emoji / en / start / shop / haven / regions / scenes / opening / goal / brief`；`DEFAULT_ADVENTURE = "borderlands"`。原 `REGIONS` / `SCENES` 改名为 `BORDERLANDS_*` 并保留旧别名，指向默认模组。
- 内容范围（完整四幕，17 个场景、4 个区域、15 种新怪物，共 23 种）：
  1. 崔博尔小径：伏击现场（起点）→ 克拉格茅巢穴（救出希尔达，可升 2 级）。
  2. 范达林镇：广场（安全据点与线索中心）、巴森补给店（商店）、崔森德庄园 → 红帮地窖（玻璃杖，可升 2 级）。
  3. 荒野线索：康尼贝里废墟（女妖阿加莎）、老猫头鹰井、双足飞龙崖、雷击镇废墟、龙之塔（可选高难）、克拉格茅城堡（格罗尔王，夺回地图，可升 3 级）。
  4. 回声矿洞：入口、真菌洞窟（旁观者）、冶炼洞窟（焰骷髅与食尸鬼）、杜马松神殿（缚灵）、法术工厂（终局：黑蜘蛛奈兹纳与卓尔）。
- 场景图约束：回声矿洞入口只挂在 `cragmaw_castle` 下，用拓扑实现「拿到地图才能进矿洞」，没有额外的显式解锁字段；`forge → phandalin` 是唯一有意的单向边，打完终局可直接回家结算。
- 引擎（`game/dnd_starter_set.py`）：新增 `_adv_id / _adventure / _scenes / _scene`，开局、路线、长休、结算、买药水、开场日志、公开视图、存档校验全部按当前模组取数；动作 schema 的 `scene` 枚举取所有模组场景 id 的并集，具体路线仍按当前模组校验。`_map(adventure, scene_id)` 兼容旧的单参数调用，并补 `town` / `ruins` 地形预设。旧存档没有 `adventure` 时按 `borderlands` 载入，版本号不变。
- 公开视图：新增 `adventure / adventure_name / adventure_emoji / adventure_en / adventure_goal / shop / haven / adventures`；`regions` 与 `routes` 来自当前模组。
- Agent DM：`State.adventure` 与 `round.adventure` 携带模组名、目标、简介、据点与商店；`AGENT_RULES` 与 DM 角色说明不再写死《边陲英雄》。快捷 `travel` 意图按当前模组的场景图校验。
- 前端：配置卡新增 `dndStarterSetAdventureSelect` 与提示行；`window.getDndStarterSetConfig()` 同时返回 `dm_mode` 与 `adventure`；共享面板标题在游戏内显示当前模组名（状态条不再重复模组名，见下文「界面精简」；离开游戏恢复清单标题）；探索区显示目标行；买药水快捷按钮读 `view.shop`；Help／Explain 说明两个模组。注册游戏名与清单 `panelTitle` 保持不变。
- 版权处理：场景摘要、DM 提示与地图均为本项目自行编写的紧凑改编，不照搬原书文字与地图；与《边陲英雄》同一口径。平面图与 PNG 底图见下文「场景平面图与 PNG 地图」。
- 验收：`tests/test_dnd_starter_set_adventures.py`（场景图闭合且连通、矿洞只能经城堡进入、出生格不被墙占用、模组选择、路线／结算／买药、存档往返与篡改、Agent 上下文）；`tests/test_agent_ui_contract.py` 同步模组下拉断言；浏览器 `tests/dnd_starter_set_agent.browser.cjs` 在 320 / 390 / 1024 / 1440 四个宽度加入大厅模组下拉、phandelver 开局流程、状态条紧凑断言，以及下文「战斗布局」的 `combat` 流程、「轮末回顾」的 `review`／`fallback` 流程和真人 DM 裁定面板的 `ruling` 流程（最终回归 427/427 通过，截图在 `tmp/dnd_starter_set_agent/shots/`）。

## 场景平面图与 PNG 地图（2026-12-23，按原模组结构重画）

用户要求《范戴尔的失落矿坑》的地图改成原创 PNG 图稿，整体结构与原模组一致，只是画风不同。官方模组书页的地图扫描图属于版权图稿，不复制进本项目，也不作为图像模型的参考图。做法是先按原模组的房间与连通关系用自己的几何重画每个场景的平面图，再用图像模型为每张布局生成原创 PNG 底图。

- 数据（`game/dnd_starter_set_data.py` 的 `PHANDELVER_PLANS`）：17 个场景各一张手绘布局，尺寸按场景可变（8 张 10×8、5 张 12×10、1 张 13×10、3 张 14×11，最大 14×11）。字符含义 `#` 墙／岩石、`.` 地面、`~` 困难地形、`+` 门、`o` 障碍物、`H` 队伍入口、`M` 怪物出生点。另有房间标签（模组区域编号 + 名称 + 区域范围）和道具标记（坐标 + 图标 + 名称）。校验规则：所有可走格连通，队伍入口不少于 4 个，怪物出生点不少于该场景的敌人数，房间锚点与道具不在墙上，出生点不在墙或障碍物上。
- 与原模组的对应：克拉格茅巢穴标出区域 1–8 与 S，红帮地窖标出区域 1–12，雷击镇标出区域 1–13，克拉格茅城堡标出区域 1–14 与 3b，回声矿洞入口标出 1／2／3／P。阿加莎巢穴、老猫头鹰井、双足飞龙崖在原模组里没有地图，按文字描述重建。三张 14×11 的大图受可点击尺寸限制，没有逐一复刻每一条通道，保留了文字给出的主要连接。
- 出生点与敌人顺序：城堡的弓箭手哨位从队伍入口旁上移一格，开局没有怪物站在冒险者的触及范围内。城堡与雷击镇的队伍入口挪到各自有出口的格子。巢穴、地窖、城堡的敌人顺序与房间对应（克拉格在克拉格的洞穴，玻璃杖在他的居所，格罗尔王在王之居所）。
- 引擎（`game/dnd_starter_set.py`）：`_plan_map` 把布局展开成 `width / height / walls / rough / blocks / doors / rooms / props / hero_spawns / monster_spawns / art`。障碍物挡移动、不挡视线。`_paths` 与存档校验读地图尺寸，不再写死 10×8。`_paths` 现在可以穿过友方角色所在格但不能停在那里，敌人所在格仍然挡路。队伍与怪物按出生点站位，出生点不够时落到最近的空格，落在墙或障碍物上的出生点直接拒绝。公开视图去掉出生点。旧存档缺少 `blocks` 等新字段时按当前数据重建，被篡改的战术层仍然拒绝。
- PNG 底图（`?v=6`）：先把每张布局画成同比例的平面示意参考图，再交给图像模型渲染成俯视地图，输出比例取布局自身的列行比。文件在 `static/assets/dnd_starter_set/maps/dnd_<scene>.png`，共 17 张（10×8 为 1152×912，12×10 为 1120×928，13×10 为 1168×896，14×11 为 1152×912，每张约 1.5–2.2 MB）。底图先做 PNG 签名、尺寸与比例的程序校验，2026-12-23 又逐张人工审图（结论见下文「人工审图」）。审图后按用户决定重出了 8 张中重度问题图（thundertree、dragon_tower、owl_well、lair、conyberry、wyvern_tor、cragmaw_castle、cave_entrance）：参考图换成无标记版（不画道具圈、门框、虚线框、斜线格和格线，道具改成自然色小物件轮廓，地面加纹理），提示词逐格写明道具的物件名并要求满幅绘制。复看后其中 cragmaw_castle 与 dragon_tower 因图边烤进乱序坐标又重出一次（去掉逐格坐标写法，改用阅读顺序和房间位置描述道具）。v4 复看后按用户决定把这两张再重出一版（`?v=5`）：城堡参考图把王座画成高背椅、天使雕像画成带翼人形（v3 参考图里两者是同一个灰色方块轮廓，模型因此张冠李戴），提示词逐个房间点名道具归属，并写明王座只在王之居所、天使雕像只在黑暗大厅；龙塔提示词写明大厅只有东西两处门、南北墙是连续实墙，困难地形改称塌落梁木与碎石（不再提「坍塌楼梯」，避免被画成墙上的门），蜘蛛写成仰面倒毙。用户随后要求把剩下仍是旧版的 9 张（ambush、hideout、phandalin、market、manor、fungal_cavern、smelter、temple、forge）按同一套要求全部重出（`?v=6`）：参考图同样无标记，道具用互不相同的自然物件轮廓，困难地形与障碍物按场景画成对应物件（林间灌木、浅溪碎石、岩池、真菌丛、石笋、岩柱、大理石柱、两格神像石座、石台），提示词按阅读顺序和房间位置写明每件道具属于哪个房间，并按场景说明深色块代表密林岩壁、洞岩、建筑屋顶体还是石墙；整段提示词不出现任何坐标，仍要求 label-free 满幅绘制。9 张一次生成成功，PNG 签名、尺寸与比例校验全部通过；安装后把底图 URL 升到 `?v=6`，`plans` 流程 64/64、完整浏览器验收 427/427 通过（427 项 = 原来的 407 项加并行加入的 `auto` 流程 20 项）。
- 前端（`static/games/dnd_starter_set.js`、`static/games/dnd_starter_set.css`）：探索阶段的 `plan()` 与战斗共用 `gridCells()`，探索时显示队伍棋子、房间编号和房间名称条，开战后同一张图叠加怪物、可达格与选中格。网格列数、宽高比和格间距来自地图数据（`--dnd-cols` / `--dnd-aspect` / `--dnd-gap`），格子和标签字号按容器宽度收缩。障碍物用浅色虚线格表示。有底图时格子透明，只保留墙体、门、困难地形与障碍物的半透明提示和圆形棋子。两位数房间编号不换行，窄格里自动缩小。
- 手机战斗布局：14×11 的大图加四只怪物的名册会把行动按钮挤出首屏。手机（宽度 ≤ 640px）战斗态隐藏先攻条和操作面板里与状态条重复的回合标题；矮屏（高度 ≤ 620px）再把名册改成两列紧凑版（图标 + 名字 + 生命），隐藏名册里的护甲与距离，完整数值可通过点击地图上的怪物格查看。「结束回合」按钮移到法术卡上方，与攻击／闪避／疾走／脱离等核心操作排在一起，不再被宽屏上默认展开的法术卡挤出首屏。
- 城堡战斗首屏实测（14×11、四只怪物，行动方视角）：320×568 地图 135–331、网格 200×158、首行行动按钮 432–508、「结束回合」574–609（一次短滚动内）；390×844 地图 135–452、网格 354×279、首行 666–742、「结束回合」791–826；1024×768 左右两列、网格 512×404、首行 526–602、「结束回合」657–692；1440×900 左右两列、网格 640×504、首行 387–422、「结束回合」477–512。
- 文案：Explain 新增 `plan`，`movement` 与 Help 同步说明「可以穿过友方角色所在格但不能停在那里」。房间名称条在手机战斗态隐藏。
- 验收：`tests/test_dnd_starter_set_adventures.py` 的 `ScenePlanTests` 覆盖 17 张布局的连通性、标签、出生点站位、视线、障碍物、旧存档、PNG 比例，以及四人队伍开局时每名英雄至少有 8 个可达格、没有怪物出生在英雄触及范围内。`tests/test_dnd_starter_set.py` 新增「可以穿过友方但不能停在友方格上」。`tests/test_agent_ui_contract.py` 同步平面图与障碍物契约。浏览器 `tests/dnd_starter_set_agent.browser.cjs` 新增 `plans` 流程（四个宽度：走到范达林镇与克拉格茅城堡，检查 12×10 与 14×11 平面图、标签不裁切、14 列战斗首屏、点击怪物格显示生命与护甲、在 14 列图上实际移动棋子）。聚焦 Python 回归 189 项通过（skipped=10），完整浏览器验收 427/427 通过。
- 已知限制：三张 14×11 大图是结构重建，不等同于原模组地图的逐格复刻。底图由图像模型按示意参考图生成，墙面细节不保证与规则格逐格对齐，玩法以规则格、墙体提示与棋子数据为准。320px 宽的手机上 14 列战斗网格被钳到 200px 宽（约 13px 一格），可以点击但偏小；320×568 下「结束回合」在首屏底边下方约 6px，需要一次短滚动。

- 人工审图（2026-12-23，逐张对照原图与规则格叠加）：17 张的墙体、门和房间都与规则格对得上，没有旋转或镜像。发现三类问题。一是示意参考图上的标记被烤进了成图：hideout、phandalin、lair、conyberry、owl_well、thundertree、cragmaw_castle、cave_entrance、fungal_cavern、smelter、temple 共 11 张在道具格上有红圈，ambush 有 3 处红印，cave_entrance 和 thundertree 还有青虚线框，thundertree 另有橙色门框，cave_entrance 有绿色点阵；这些在界面里会被看成怪物或目标标记。二是 dragon_tower、owl_well、conyberry、cragmaw_castle 有大片平涂留白或示意斜线格，dragon_tower 和 owl_well 的图只画了主体、四周留白。三是部分道具画错位置或画成别的物件：thundertree 的巨蜘蛛尸体和邪教徒营地画到了别的房间，lair 的赌桌和炼金台画错房间、北桥画成一条斜桥，temple 的火坑／营铺／木桌互换，cragmaw_castle 的腌肉桶画成碎石、天使雕像画成餐桌，dragon_tower 的箱／蛛／骸互换，ambush 的货车画进东侧灌木。按用户决定，8 张中重度问题图（thundertree、dragon_tower、owl_well、lair、conyberry、wyvern_tor、cragmaw_castle、cave_entrance）已用无标记参考图和逐格道具名重出，文件头、尺寸与比例校验通过，浏览器 `plans` 流程加载正常；按图像生成规范，重出的图没有再逐张人工复看。其余 9 张（ambush、hideout、phandalin、market、manor、fungal_cavern、smelter、temple、forge）当时保留上一版，仍带上文列出的红圈或道具偏差；随后按用户决定在 `?v=6` 全部重出（见上），红圈与标记的来源（带标记的参考图）已去掉，按图像生成规范没有再打开复查。规则格、墙体提示与棋子数据不受影响。重出的 8 张随后逐张复看：thundertree、lair、owl_well、cave_entrance、conyberry、wyvern_tor 六张通过，红圈与留白已消失，道具基本落在规则格上；conyberry 的 2×2 墙块被画成带地面的石围小院（规则上是墙）。cragmaw_castle 和 dragon_tower 的图边被烤进了乱序的坐标字母与数字（提示词里的逐格坐标被模型当成要画的标注），dragon_tower 的宝箱和蜘蛛各偏约 1 格。这两张随后去掉逐格坐标写法再次重出（`?v=4`），文件头与比例校验通过、浏览器 `plans` 流程加载正常。应用户要求，v4 两张又逐张复看了一遍（对照原图、规则格叠加、无标记参考图和局部放大）：
  - `cragmaw_castle`：图边不再有坐标标注，也没有参考图标记残留；14×11 的墙体、13 处门洞、两间弓箭手哨位（规则墙格 (5,9)、(8,9) 画成石墩）、城堡入口与后门都与规则格对齐，没有旋转或镜像。13 个道具里 11 个到位（帆布暗门、旧木桶、枭熊、祭坛、腌肉桶、火盆、瓦砾、绊线陷阱、宴会桌、倒塌的大门、铁门）；仍有两处错位：王之居所 (12,2) 应为王座，却画成天使雕像；黑暗大厅 (8,4) 应有的天使雕像没有画。另有小瑕疵：枭熊画成普通棕熊，没有鸮首。
  - `dragon_tower`：图边没有坐标标注；塔内大厅 (4,1,3×4)、侧室 (8,1,1×4)、山顶小径和 (3,3)、(7,3) 两处门与规则格对齐。4 个道具全部在位（骸骨 (6,1)、积灰家具 (8,2)、被砸开的宝箱 (5,4)、巨蜘蛛尸体 (2,5)），(4,1) 与 (6,4) 两处困难地形画成塌落梁木和碎石。剩余问题：北墙和南墙各多画了一处木门／木板通道（规则里是实墙，玩家可能误以为能通行）；蜘蛛画成活的；圆形外墙比规则的一格墙厚，四角格子的边缘略被墙体压住。
  - 结论：v4 两张都消除了坐标乱码；城堡剩一处道具互换，龙塔剩两处多余门洞。规则格、墙体提示与棋子数据不受影响。用户随后决定两张都再重出一版（`?v=5`）；v5 两张均生成成功，文件头、尺寸与比例校验通过，按图像生成规范没有再打开复查。至此 17 张底图都已换成无标记参考图加 label-free 提示词这一版（v3 六张、v5 两张、v6 九张）。

## 界面精简（2026-12-22）

用户反馈探索区辅助提示啰嗦、状态条过高，要求去掉提示并突出重点。调整如下：

- 探索区删除两段辅助提示（Agent 局的「想去别处、想做点什么…」与真人 DM 局的「和同伴商量好…」）。场景卡只留所在区域、目标、场景标题与描述，规则说明留在 Help／Explain。
- 状态条压成一行：阶段 + 当前该谁做什么 + 队伍金币；去掉与面板标题重复的模组眉题，副标题改短句（如「🤖 Agent DM 正在行动…」「轮到你：告诉 DM 想做什么」「等待其他冒险者」），超长省略。四个宽度实测高度均为 33px。
- 场景标题改为 `h3.dnd-scene-title`，桌面 18px、手机 17px，作为探索区的视觉重点。样式写成 `.dnd-box h3.dnd-scene-title`，以压过通用 `.dnd-box h3` 的 13px。
- 浏览器验收新增 `STATUS_PROBE`：四个宽度下状态条高度 ≤ 40px、副标题单行、`.dnd-eyebrow` 数量为 0、场景标题字号 ≥ 16px；并继续断言探索区 `.dnd-box` 内没有 `p.dnd-muted` 提示。

## 战斗布局（2026-12-22）

用户反馈战斗界面要反复滚动，并且把「撤离」当成能从战斗中逃出来的按钮。布局重排保留；撤退按用户决定不引入。

### 战斗布局重排

- 行动按钮排在消息框之前；战斗中的「给 DM 发消息」折叠进 `details.dnd-combat-say`，法术卡在手机上默认收起、在宽屏上展开（阶段切换时取新默认值，不沿用探索阶段的收起状态）。
- 战斗中的「最近行动」移到操作面板下方，不再夹在地图与按钮之间；角色卡切到紧凑样式 `.dnd-heroes.is-compact`；先攻条在手机上只显示图标与先攻值。
- 桌面地图放大到最多 640px，并按视口高度限高；手机端按视口高度收缩网格（最窄 200px），矮屏（高度 ≤ 700px）在战斗中隐藏图例。
- 「结束回合」排在核心操作之后、法术卡之前；宽屏上法术卡默认展开也不会把「结束回合」挤出首屏。手机战斗态另隐藏先攻条和操作面板里重复的回合标题（见上文「场景平面图与 PNG 地图」的手机战斗布局）。
- 实测（真实应用，Agent DM 局的战斗首屏，10×8 伏击图、行动方视角）：320×568 整页 1057px，地图 135–334、网格 200×161、首行行动按钮 407–483、「结束回合」532–567；390×844 整页 1235px，地图 135–457、网格 354×284、首行 605–681、「结束回合」730–765；1024×768 左右两列、网格 512×411、首行 387–463、「结束回合」518–553、整页 1048px；1440×900 左右两列、网格 640×513、首行 317–352、「结束回合」407–442、整页 1043px。

### 不引入撤退

- 官方规则核对：新版免费规则与规则词汇表没有 flee / retreat / escape / chase 条文。官方做法是用「脱离」（Disengage）或「疾走」离开敌人的触及范围，能否脱身由 DM 裁定；被束缚或被擒抱（速度为 0）时不能移动。来源：https://www.dndbeyond.com/sources/dnd/free-rules 、https://www.dndbeyond.com/sources/dnd/br-2024/rules-glossary 。
- 用户决定：规则不支持的机制不引入游戏。因此删除了此前试验性的冒险者「撤退」声明（动作、状态字段、Agent 裁定提示、界面提示条、测试与文档），战斗里不提供任何「撤退／撤离」按钮或动作。
- 「撤离」正名为「脱离」：它仍然只是一个动作，效果是本回合移动不触发借机攻击，不结束战斗。Explain、Help 与按钮标签同步。
- DM 裁定（2026-12-23 按用户决定更新）：「⚖️ 裁定与资源」里的 `resolve` 只剩「和平解决／判定胜利」，仍需公开理由；原先的「撤回据点」（`outcome=retreat`，回顾后把队伍送回据点）已移除——动作 schema、结算标签、回顾后的回据点分支、Agent 提示、界面按钮与中英文说明，以及四条提到「允许撤退」的 DM 场景提示同步删改。场景只能以和平解决或胜利结算。
- 测试：`tests/test_dnd_starter_set_adventures.py` 把原来的「撤退回据点」用例改成断言 `retreat` 不是合法裁定（schema 枚举只有 `peace`／`victory`，且提交后状态不变）；`tests/test_agent_ui_contract.py` 增加断言，前后端源码里不再出现 `retreat` 或「撤回据点」；浏览器套件新增 `ruling` 流程（真人 DM 三人局，320／390／1024／1440 四个宽度：裁定面板只有两个结算按钮、冒险者看不到该面板、面板展开后没有横向溢出）。

## 轮末回顾：无法行动的席位自动确认（2026-12-22）

用户反馈：战斗中角色死亡或没有任何可选行动时，不应反复要求点确认。

- 引擎（`game/dnd_starter_set.py`）：进入任何回顾阶段（`_review`）时，`_auto_ready` 把「角色无法行动」的席位直接加入 `ready`，并记录在 `state["auto_ready"]`。「无法行动」由 `_hero_inert` 判定，与 `_begin_turn` 跳过回合的条件一致：角色已死亡、HP 为 0（倒地／稳定）或处于震慑。
- 自动确认的席位 `get_legal_actions` 为空，提交 `next_round` 会被拒绝；仍可行动的席位与真人 DM 照常点 Next Round，屏障不变。
- 兜底：至少保留一个席位不自动确认，牌桌才能继续。只有全员都无法行动且没有真人 DM 席位（Agent DM 不占席位）时才会触发，此时第一席保留确认权，并记入 `state["confirm_fallback"]`，界面明确说明「其他席位都无法行动，需要你确认后继续」。
- 存档：`auto_ready` 与 `confirm_fallback` 随状态序列化，载入时校验 `auto_ready` 无重复且是 `ready` 的子集、`confirm_fallback` 为空或指向一个未被自动确认的玩家；旧存档缺字段时按空值载入。
- 前端（`static/games/dnd_starter_set.js`）：回顾面板的确认名单给自动确认的席位标「· 自动」；本人被自动确认时不显示 Next Round 按钮，改显示「角色无法行动，已自动确认。」，状态条副标题显示「角色无法行动，无需确认」，也不再触发 Room Controls 红框；兜底席位显示「其他席位都无法行动，需要你确认后继续。」并保留 Next Round 按钮。Help／Explain 与开战日志同步说明「仍可行动的玩家点 Next Round」。
- 测试：`tests/test_dnd_starter_set.py::ReviewConfirmTests`（4 项）、`tests/test_agent_ui_contract.py::test_dnd_starter_set_review_skips_inert_seats_contract`；浏览器 `tests/dnd_starter_set_agent.browser.cjs` 新增 `review` 流程（四个宽度：Agent DM 击倒一名冒险者 → 轮末回顾 → 倒下席位无按钮、无红框、已自动确认，存活席位照常确认并进入下一轮；含回顾面板溢出检查与全页截图）与 `fallback` 流程（全队倒下且无真人 DM 席位 → 只保留一个席位确认并显示原因 → 确认后进入结局），可用 `DND_FLOWS=review` / `DND_FLOWS=fallback` 单独运行。验收：聚焦 Python 回归最终 189 项通过（skipped=10），完整浏览器验收最终 427/427 通过（320／390／1024／1440 四个宽度）。

## 敌人名册：怪物的生命与战斗数值（2026-12-22）

用户反馈：战斗中看不出「哪些要打的怪物」，也看不到它们的生命值等需要关注的信息。

- 引擎（`game/dnd_starter_set.py`）：`_PUBLIC_MONSTER_FIELDS` 把怪物的 `hp / max_hp / ac / attack / damage / range / speed`、状态与位置一起发给所有视角，并附 `dodging`（闪避中）和 `marked`（曳光弹标记）两个布尔量；原有粗略 `health` 标签保留给机器人与旧逻辑。DM 视角仍是完整记录。DM 专属内容不变：场景私有提示、私有笔记、未公开检定 DC、随机种子，以及怪物的敏捷调整值、剩余移动／动作与反应不进冒险者视图。
- 前端（`static/games/dnd_starter_set.js`）：战斗与回顾阶段在操作面板上方渲染敌人名册（`.dnd-foes`）。每只怪物一张卡：名字、生命条与 `❤️ 当前/上限`、护甲 `🛡️`、攻击加值 `⚔️`、伤害骰 `💥`、射程（`🏹 80 尺`／`🗡️ 近战`）、与自己的距离 `📍`、状态（中毒、束缚、闪避中、曳光弹标记）。正在行动的怪物带金框，生命不超过一半标「残血」，已击败的变灰并排到最后；标题显示「⚔️ 敌人 · 剩余 存活/总数」。选择目标的按钮与地图格子的提示也同步显示 `❤️ 当前/上限 · 🛡️ AC`。
- Explain／Help：新增 `foes`（敌人名册）与 `threat`（怪物攻击）两条说明，图标与文字并列（❤️ HP、🛡️ AC、⚔️ 加值、💥 伤害、🏹／🗡️ 射程、📍 距离）；Help「从哪里开始」补一句名册说明，没有新增分号。
- 排版：≥1101px 两列卡片；≤1100px 单列；手机（≤640px）每只怪物压成一行，名称超长省略；≤360px 隐藏攻击／伤害／射程三项，点一下卡片仍可在提示里看到完整数值；矮屏手机（≤640px 宽且 ≤620px 高）战斗中隐藏先攻条与名册标题，把空间让给名册和行动按钮。
- 实测（真实应用，Agent DM 局《范戴尔的失落矿坑》伏击现场，2 只地精，行动方视角）：320×568 整页 874px，地图 135–334（网格 200×161），敌人名册 351–413，首行行动按钮 469–545，「结束回合」624–659（一次短滚动内）；390×844 整页 1043px，地图 135–488（网格 354×284），名册 505–603，首行 661–696，「结束回合」775–810；1024×768 左右两列，名册 137–318 在右列顶部，首行 387–463，「结束回合」678–713，整页 960px；1440×900 名册 137–248（两列并排），首行 317–352，「结束回合」567–602，整页 931px。矮屏手机的战斗中不再显示先攻条；320×568 的「结束回合」仍在首屏之下，属于既有例外。
- 测试：`tests/test_dnd_starter_set.py::test_public_monster_roster_tracks_hp_and_flags`、改写后的隐私测试 `test_private_notes_dc_and_seed_stay_hidden`；`tests/test_dnd_starter_set_agent.py::test_dm_context_sees_what_adventurers_cannot` 改为断言战斗数值公开、DM 账本字段仍隐藏；`tests/test_agent_ui_contract.py::test_dnd_starter_set_enemy_roster_contract`；浏览器 `runCombat` 新增 `ROSTER_PROBE`（名册存在、怪物数量一致、生命数值与引擎一致、数值项齐全、卡片不重叠不溢出、位于操作面板之前）与全页截图 `-15-enemy-roster-full`。

## 技能一览与金边选项（2026-12-23）

用户反馈：不知道每个人物有什么技能，职业特性、法术和通用动作混在一起分不清。

- 角色卡（`static/games/dnd_starter_set.js` 的 `heroCards`）：属性行下方新增「技能／特性／法术」三行胶囊（`.dnd-hero-skills`）。技能取自 `hero.skills`（职业 + 背景 + 族裔），特性取自前端常量 `CLASS_FEATURES`（战士：回气、2 级动作如潮；游荡者：偷袭、2 级狡猾疾走与狡猾脱离；牧师与法师：施法），法术取自职业法术表。特性胶囊带金边并显示剩余次数（如「回气 ×2」）。点任意胶囊可在提示里看到规则，Explain 新增 `special` 与 `skills` 两条说明。
- 金边选项：职业特性按钮（回气、动作如潮、狡猾疾走、狡猾脱离）与法术卡按钮加 `.dnd-special`（金边 + 浅金底）；职业特性按钮再加 `.dnd-feature` 并带「特性」小标签；探索阶段的「回气」快捷按钮同样加金边。武器、闪避、疾走、脱离、药水、稳定倒地者和结束回合保持普通样式，表示所有角色都能用。
- 选角界面：四张职业卡新增「技能／特性／法术」三行，选角前就能看到每个职业会什么，2 级特性标注等级。
- 排版：手机（≤640px）角色卡改为单列，让胶囊少换行；桌面保持四列。Help「核心规则」加入 `special` 段落，「从哪里开始」补一句金边说明，没有新增分号。
- 测试：`tests/test_agent_ui_contract.py::test_dnd_starter_set_special_options_contract`；浏览器新增 `features` 流程与 `SPECIAL_PROBE`（职业卡有技能说明、探索阶段回气按钮为金边、战斗中金边按钮的边框色为 `rgb(184, 137, 47)` 且通用按钮不是、所有法术按钮为金边、「特性」标签只出现在职业特性按钮上、每张角色卡都有技能／特性／法术行、角色卡与整页都不横向溢出、全页截图 `-16-special-options-full`）。
- 验收：聚焦 Python 回归 166 项通过（skipped=10），完整浏览器验收 303/303 通过（320／390／1024／1440 四个宽度，含新增 `features` 流程 24 项）。

## 自动战斗（2026-12-23）

用户希望战斗里有一个按钮，点一下之后，在本场遭遇战中由程序自动替冒险者行动。

- 规则边界：自动战斗是「托管自己的英雄」而不是托管全队。每个席位只有一名英雄，按钮只作用于点击者自己的席位，不替其他真人席位行动，也不替 DM 操作怪物；机器人席位本来就走 bot 调度，不暴露这个开关。托管持续到本场遭遇结束（`_resolve_encounter` 清空标记），下一场遭遇重新手动；再次点击可随时接管。
- 引擎（`game/dnd_starter_set.py`）：
  - 新增动作 `auto_battle {enabled}`，只在战斗阶段对有英雄的真人席位开放（不限是否轮到自己），DM 与机器人席位不可用；状态新增 `state["auto_battle"]`（席位列表），公开视图带同名字段。
  - 策略直接复用机器人冒险者的 `_hero_policy`（受伤先喝药 → 倒地先起身 → 射程内对最近敌人施法或攻击 → 靠近 → 结束回合），`bot_move` 改为调用同一个函数，不另造 AI。
  - `_run_auto_battle` 在每次 `apply_action` 成功后循环驱动：轮到托管席位就自动出牌，遇到 DM／怪物回合、其他真人席位或遭遇结束就停下；托管席位在轮末回顾自动确认 `next_round`，待掷检定指向托管席位时自动掷骰。策略无法出牌时清掉该席位的托管并写日志，牌桌不会被卡住。单次最多 `_MAX_AUTO_STEPS = 200` 步。
  - 重连与读档兜底：通过 `SERVER_HOOKS.timers` 声明 `GameTimer("auto_battle", _auto_deadline, _auto_resume)`，服务器在重连后重新挂定时器时会把停在托管席位上的回合补打出去，不需要改 `app.py`。
  - 存档：`auto_battle` 随状态序列化，载入时校验无重复且是英雄席位的子集；旧存档缺字段按空列表载入。
- 前端（`static/games/dnd_starter_set.js`）：战斗中的操作面板新增 `.dnd-auto` 开关，未托管时显示「🤖 自动战斗」，托管后变为按下的「✋ 接管战斗」（`aria-pressed`）。自己回合内排在「结束回合」之后，非自己回合排在等待提示之后，因此不挤占首屏的首行行动按钮。角色卡显示「🤖 自动战斗中」，状态条副标题在托管席位行动时显示「· 🤖 自动」，回顾面板的确认名单标「· 🤖 自动战斗」，托管席位被自动确认时显示「自动战斗中，已自动确认。」
- Explain／Help：新增 `auto_battle` 说明（中英文）。Help「从哪里开始」的战斗条目与「Agent 地下城主」段落补一句自动战斗，没有新增分号（Help 分号预算仍为 2）。
- 版本：`static/game_assets.js` 的 `dnd_starter_set.js?v=23`、`dnd_starter_set.css?v=19`，`static/index.html` 的 `game_assets.js?v=790`。
- 测试：`tests/test_dnd_starter_set.py::AutoBattleTests`（8 项：回合代打与交接、仅战斗阶段的英雄席位可用、非自己回合开启后等到下一回合、关闭后恢复手动、轮末自动确认且遭遇结束清空、待掷检定自动掷骰、重连定时器补打、存档往返与校验）；`tests/test_agent_ui_contract.py::test_dnd_starter_set_auto_battle_contract`；浏览器套件新增 `auto` 流程（`AUTO_PROBE`，四个宽度：开关在操作面板内且可用、点一下立刻打完自己的回合并标记托管、再点一次恢复手动、无横向溢出与页面错误，截图 `-20-auto-battle`），可用 `DND_FLOWS=auto` 单独运行。
- 验收：聚焦 Python 回归 189 项通过（skipped=10）；完整浏览器验收 427/427 通过（320／390／1024／1440 四个宽度，含新增 `auto` 流程 20 项）。

## 物品栏、状态条工具组与分块日志（2026-12-24）

用户反馈（参照 47 服务器上最新的 `dnd_starter_set` 存档 `/root/OpenBoardGame/.data/2e74f7/50.save`）：有人说给自己画了一张图却看不到；历史信息丢失；主线任务、金钱、物品栏与角色详情应当收成一组按钮；「给 DM 发消息」区域可以压缩，去掉「DM 建议的下一步」这个标题字样（建议选项本身保留）。

- 根因：那张「图」只是 Agent DM 叙述里的剧情道具（望风者画的地窖简图），存档状态里没有物品或图片字段，前端也没有物品栏，所以玩家看不到；历史被引擎截到 100 条、视图再截到 50 条，页面底部只有一个折叠日志。本游戏没有图片或物品机制，物品栏做成文字条目（名称 + 说明 + 获得地点），不生成图片。
- 引擎（`game/dnd_starter_set.py`）：
  - 新增队伍物品栏 `state["items"]`（`{id, name, text, scene}`）与计数器 `item_seq`，上限 40 件、名称 40 字、说明 600 字。动作 `item_add {name, text}` / `item_remove {id}` 只对 DM 席位开放；写入与移除都会进入公共日志（kind=`item`）。公开视图新增 `items`（附 `scene_name`）、`item_seq`、`visited_scenes`（id/name/emoji/region/complete/here）与 `scene_total`。
  - Agent DM 输出 schema 新增 `items`（每轮最多 4 件），`_agent_apply` 逐条经规则引擎写入；`AGENT_RULES` 第 8 条要求叙述里提到交出地图／画图时必须写进 `items`，且只写文字条目、不声称附图。原有 `options`／`dm_options`（2–4 条下一步建议，每条 ≤80 字，只在探索阶段保留，发消息／移动／换阶段即清空）与第 9 条规则保持不变。
  - 历史保留上限从 100 条提高到 `_HISTORY_LIMIT = 1000`，视图下发全量历史，并给出 `history_total`（累计条数）与 `history_dropped`（超出上限未保留的条数），不再静默丢行。
  - 存档：`deserialize` 校验 `items`/`item_seq`，旧存档缺字段按空列表载入。
- 前端（`static/games/dnd_starter_set.js` / `.css`）：
  - 状态条右侧收成一组紧凑按钮：💰 金币徽标 + 🎯 主线 / 🎒 物品 / 👤 角色 / 📜 日志（`data-dnd-panel`），各自打开一个对话框面板；手机（≤640px）只留图标，≤360px 隐藏副标题。页面底部不再放角色卡和折叠日志。
  - 主线面板显示模组目标、已探索／已解决进度和已到过的地点；物品面板显示名称、说明与获得地点；角色面板复用角色卡；日志面板按 40 条一块分页，导航只有一行（条数、上一块、下一块、最新），默认停在最新一块。
  - 「给 DM 发消息」：DM 建议与快捷按钮并入同一行无标题的 chips（去掉「DM 建议的下一步」组标题与 `OPTION_GROUP`，保留 `data-dnd-option` 建议 chip，点一下只把句子填进输入框、不聚焦输入框），输入框与发送按钮并排一行。地点 chip 用「→ 地点」标签、更小字号（10px）和独立的浅绿底色（`.dnd-chip.dnd-place`），与虚线的 DM 建议一眼可分；按下态仍走统一的 `aria-pressed` 高亮。
  - DM 面板新增「🎒 物品与线索」折叠区，可登记与移除物品。
  - Explain／Help 新增 `quest`、`inventory`、`journal` 三条说明；Help「Agent 地下城主」段落补一句日志分块与物品栏。
- 版本：`static/game_assets.js` 的 `dnd_starter_set.js?v=26`、`dnd_starter_set.css?v=23`；`static/index.html` 的 `game_assets.js?v=` 以交付时文件里的实际值为准（并行改动会继续递增）。
- 测试：`tests/test_dnd_starter_set_agent.py::AgentItemTests`（6 项）、`AgentOptionTests`（7 项）；`tests/test_agent_ui_contract.py` 改写 `test_dnd_starter_set_agent_dm_contract`（断言建议 chip 存在且没有组标题）、新增 `test_dnd_starter_set_status_tools_and_panels_contract`；浏览器套件检查建议 chips 存在且无标题、点击只填词不聚焦输入框、Agent DM 交出的物品出现在两名冒险者的物品栏、四个面板可开、日志填充到 95 条后分三块翻页且导航为一行，真人 DM 流程检查 DM 登记物品后冒险者可见。
- 验收：聚焦 Python 回归 196 项通过（skipped=10，含恢复的 `AgentOptionTests` 7 项）；`node --check`、`scripts/smoke_load.cjs dnd_starter_set`、`git diff --check` 通过。恢复建议选项后完整浏览器套件 475/475 通过（320／390／1024／1440 四个宽度，含 ruling／auto／fallback／blocked／unconfigured），覆盖状态条工具组、四个面板、日志 95 条分三块翻页、Escape 关闭，以及建议 chips 存在且无组标题、点击只填词不聚焦输入框、物品栏对两名冒险者可见。地点 chip 改为「→ 地点」后重跑四个宽度的 main + phandelver 流程 236/236 通过（新增探针断言地点 chip 为箭头标签、10px、底色与未按下的 DM 建议 chip 不同）。截图在 `tmp/dnd_starter_set_agent/shots/`。
- 测试稳健性修正（产品代码未改）：`fallback` 流程原先只等 `phase === 'combat'`，而 Agent 怪物回合在 mock 下 250ms 内就能把全队击倒、页面可能直接收到 `encounter_review`，等待条件改为「已开战（combat 且有先攻，或已进入战后回顾）」并附失败状态转储；页面错误检查除 favicon 外也忽略共享样式引用的 Google Fonts 域名，外网瞬时断连不再误报。

## Agent DM 开局守卫与 Start 拦截（2026-12-24）

- 症状：创房间后选择 Agent DM，开局时报「The Agent DM needs the room's Agent turned on and configured.」。这是引擎 `_start_guard` 的拒绝：Agent DM 需要房间的 Agent 已开启且已配置。
- 根因：面板只在下拉框 change 那一刻调用一次开启（`agent:enable`）与配置（`agent:configure`）——两次往返；房间状态尚未到达、换房或重连后不会重试，本机 Agent 设置不完整时也不会下发；而共享的 Start 按钮没有「Agent 未就绪」的拦截，于是直接撞上服务端守卫。
- 修复：
  - 共享 `static/room.js`：`getRoomStartReason()` 末尾咨询 `window.obgRoomStartBlocker(currentRoomState)`（游戏可选提供，返回非空字符串即禁用 Start 并显示原因）；`window.obgRoomAgent` 新增 `configure()`（显式下发本机设置并回报服务端错误，失败后允许重试）与 `localConfigIssue()`。
  - `static/games/dnd_starter_set.js`：`syncDmAgent(state, {retry})` 改为在每次 `room:state` 重试，直到房间 Agent 开启且配置完成；失败后停止自动重试，直到玩家重新选择 Agent DM 或保存新的 Agent 设置。新增 `window.obgRoomStartBlocker`：未就绪时拦截 Start，并区分「本机没有 Agent 设置」「正在开启」「正在发送设置」「设置被拒绝」四种原因。提示文案补充「接口地址、API key 和模型都要填」，配置被拒时显示错误并显示 Settings 按钮。
- 版本：`static/game_assets.js` 的 `dnd_starter_set.js?v=27`；`static/index.html` 的 `room.js?v=app_v184`。
- 测试：`tests/test_agent_ui_contract.py` 新增 `obgRoomStartBlocker` / `configureRoomAgent` / `localConfigIssue` 断言，并把 `agent:configure` 发送点数量从 2 更新为 3（新增的 `configureRoomAgent` 同样只经由 `agentConfigurePayload`）；浏览器套件 main 流程断言 Agent 就绪后 Start 恢复可用，unconfigured 流程断言本机无设置时 Start 被禁用且原因包含 Agent settings。
- 验收：聚焦 Python（`test_agent_ui_contract`、`test_agent_room`、`test_dnd_starter_set_agent`、`test_dnd_starter_set_integration`、`test_help_contract`）98 项通过（skipped=10）；`node --check` 与 `smoke_load.cjs dnd_starter_set` 通过；完整浏览器套件 484/484 通过（320／390／1024／1440，含 main／ruling／auto／fallback／blocked／unconfigured）。

## 台词情景化与关键信息加粗（2026-12-24）

- 场景文本：重写 `game/dnd_starter_set_data.py` 中 30 个场景的玩家可见描述（边陲英雄 13 个、失落矿坑 17 个）。每段先写能看到、听到或闻到的环境细节，再写可互动的线索与选择；关键信息（地点、威胁、可互动的线索）用 `**…**` 标出，篇幅保持 2–3 句。
- 前端渲染：`static/games/dnd_starter_set.js` 新增安全内联渲染 `rich()`——先 `esc()` 转义，再把 `**…**` 替换为 `<strong>`——用于日志行、场景描述、最近行动摘要和物品说明；`static/games/dnd_starter_set.css` 给场景描述、日志行和物品说明里的 `<strong>` 加深棕色强调。
- Agent DM：`game/dnd_starter_set.py` 的 `AGENT_RULES` 第 1 条改为要求先写环境细节再写 NPC 反应与结果；新增第 10 条，要求关键信息（地点、威胁、可互动的线索、检定 DC 与结果）用 `**…**` 包住、每段 narration 控制在 2–5 句。Explain「冒险日志」补充说明 `**…**` 会加粗显示。
- 测试：`tests/test_agent_ui_contract.py::test_dnd_starter_set_narration_markup_contract`（渲染函数在位、规则在位、每个场景描述至少一处 `**…**`）；浏览器套件 main 流程断言旁白与场景文本渲染出 `<strong>` 且不残留 `**`。
- 版本：`static/game_assets.js` 的 `dnd_starter_set.js?v=29`、`dnd_starter_set.css?v=25`。
- 验收：聚焦 Python 回归 198 项通过（skipped=10）；完整浏览器套件 504/504 通过（320／390／1024／1440），四个宽度各有一项断言旁白与场景文本渲染出 `<strong>` 且不残留 `**`。

## 怪物头像（2026-12-24）

怪物原先在敌人名册、先攻条、攻击目标按钮和地图棋子上都只显示一个 emoji。现在 23 种怪物各有一张原创头像，统一风格（手绘墨线水彩、深石板青底、主体居中），由 image-generation 生成，1K JPEG，存放在 `static/assets/dnd_starter_set/monsters/dnd_monster_<kind>.jpg`（共 8.7 MB）。原图按生成回执的 node_id 下载后原样使用，未做任何裁剪或缩放。

- 引擎（`game/dnd_starter_set.py`）：创建怪物时记下 `kind`；公开视图为每只怪物下发 `art`（`/static/assets/dnd_starter_set/monsters/dnd_monster_<kind>.jpg?v=1`）。旧存档没有 `kind` 时按名称回退匹配怪物档案，找不到则 `art` 为空，前端回退到 emoji。
- 前端（`static/games/dnd_starter_set.js` / `.css`）：敌人名册头像 `.dnd-foe-art`（34px 圆，手机 22px、矮屏 18px）、先攻条 `.dnd-init-art`、攻击目标按钮 `.dnd-target-art`、地图棋子 `.dnd-token-art`（圆形铺满格子，金色描边）；没有 `art` 时仍显示 emoji。
- 测试：`tests/test_agent_ui_contract.py::test_dnd_starter_set_monster_portraits_contract`（每个怪物档案在磁盘上有对应头像且大于 20 KB）；浏览器套件战斗与城堡战斗流程断言名册头像全部加载成功（`naturalWidth > 0`）且地图棋子使用同一头像。
- 生成节点（kind → node_id）：goblin 477359231311976、wolf 477359231311974、bandit 477359443727698、skeleton 477359326916790、hobgoblin 477359261090490、bugbear 477359607190721、ogre 477359617397637、cultist 477359632511620、redbrand 477359910188210、glasstaff 477360026162462、orc 477360006955701、goblin_boss 477360066265628、bugbear_chief 477360169805120、owlbear 477359960166963、giant_spider 477360065851489、zombie 477360055365985、spectator 477360169805153、flameskull 477360055365999、ghoul 477360647664599、wraith 477360503026361、drow 477360516916331、nezznar 477360555418874、green_dragon 477360560824938。
- 验收：完整浏览器套件 504/504 通过；战斗与城堡战斗流程在四个宽度各断言名册头像全部加载（`naturalWidth > 0`）且地图棋子使用同一头像（共 16 项）。界面截图核对了 1024 与 320 的名册、先攻条和地图棋子布局，无溢出；按图像生成规则未对生成画面本身做质量评审。

## 手机行动按钮压缩（2026-12-24）

战斗界面的行动按钮（武器、闪避、疾走、脱离、药水、稳定倒地者等）在手机上仍偏大，每行只排 2–3 个、留白多。

- 手机（≤640px）：`.dnd-panel .dnd-actions>button` 改为 `min-height:30px; padding:4px 7px; font-size:11px; line-height:1.3; flex:1 1 66px`，行间距 4px，每行可排 3 个以上；特性小标签同步缩小；法术卡 `.dnd-spell-list button` 用同一套紧凑规格。
- 窄屏（≤360px）：按钮再收一档（`flex-basis:58px; padding:4px 5px; font-size:10px`）。
- 行合并（所有宽度）：武器、通用动作、药水／稳定倒地者与职业特性合并为同一行自动换行，不再拆成两三行；「结束回合」与「自动战斗」共享一行（结束回合约占 2/3 宽）。等待他人回合时「自动战斗」仍单独显示。
- 桌面布局随之更紧凑；图标与文字仍然同时出现。
- 版本：`static/game_assets.js` 的 `dnd_starter_set.js?v=30`、`dnd_starter_set.css?v=27`。
- 验收：四个宽度（320／390／1024／1440）的 combat／plans／features／auto 流程 192/192 通过；320 与 390 截图确认「结束回合」与「自动战斗」并成一行、药水／稳定倒地者并入主行动行一起换行、法术卡与「给 DM 发消息」进入首屏。

## 物品补登与物品链接（2026-12-24）

- 现象（47 存档 `/root/OpenBoardGame/.data/182e10/25.save`）：物品栏有「贡德伦的家书」，说明写着"背面画着……粗略路线"，旁白也详细描述了信纸背面的炭笔地图，但物品栏里没有这张地图，玩家看不到。
- 根因：DM 只把信登记成物品，信上"背面／里面"带着的东西没有单独登记；前端只把说明当纯文本展示，没有任何入口能看到文字提到的物品。
- 修复：
  - 引擎（`game/dnd_starter_set.py`）`_derive_items`：物品说明里出现"背面画着／写着／标着…"时，自动补登一件"X背面的地图／内容"。说明优先采用旁白里对背面的描述（去掉 `**` 标记），否则取物品里的那一句。`item_add` 时即时补登，`deserialize` 加载旧存档时静默补登，幂等不重复。
  - 数据（`game/dnd_starter_set_data.py`）`ITEM_CATALOG` 与 `GENERIC_ITEM_NOUNS`：模组物品词条（名称、别名、获取方式）与通用物品名词。
  - 公开视图新增 `item_links`（每项含 key／name／terms／owned／hint／text／scene／derived）与 `item_nouns`。
  - 前端（`static/games/dnd_starter_set.js` / `.css`）：`story()` = 转义 → `**…**` 加粗 → 物品词变链接（`linkItems`，长词优先、只在标签之间的文字上替换）。点击打开"🔎 物品线索"面板：物品栏里有就显示说明与获得地点，没有就显示获取方式。获取方式只在点开链接时出现，物品面板本身只列已经拿到的物品。
  - `AGENT_RULES` 第 8 条补充：物品说明里写「背面画着…」「里面夹着…」时，要把背面的地图、夹着的东西本身也登记成单独条目。
- 版本：`static/game_assets.js` 的 `dnd_starter_set.js?v=32`、`dnd_starter_set.css?v=29`。
- 测试：`tests/test_dnd_starter_set_agent.py::ItemMentionTests`（背面地图补登、旧存档加载补登、链接的已有／获取方式）；`tests/test_agent_ui_contract.py::test_dnd_starter_set_item_links_contract`；浏览器 main 流程新增物品面板链接与缺失清单、未有物品的获取提示、已有物品的查看三项检查。
- 用 47 存档实测：把 `182e10/25.save` 拷到本地反序列化后，物品栏为「贡德伦的货单」「贡德伦的家书」「家书背面的地图」（内容取自第 33 条旁白）；「贡德伦的矿洞地图」「扁木匣」「治疗药水」「账簿」显示为未有并附获取方式。47 上未做任何改动。
- 验收：聚焦 Python 回归 202 项通过（skipped=10）；完整浏览器套件 516/516 通过（320／390／1024／1440 各 126 项 + blocked／unconfigured／fallback），其中 12 项断言物品链接、"还没有拿到"清单与"已有／获取方式"提示；补加「箭之书」词条后重跑 320／390 的 main+phandelver 128/128 通过。390 截图核对了物品面板与两个物品线索弹窗。

## 地图物品的手绘图（2026-12-25）

- 现象（47 存档 `/root/OpenBoardGame/.data/0971dd/32.save`）：物品栏里的「炭笔巢穴地图」和旁白都把地图描述了一遍，但没有任何画出来的图。
- 修复：
  - 新增 5 张原创手绘地图（image-generation 生成，4:3、1K JPEG，炭笔／墨线羊皮纸风格，只用符号不用文字），存放在 `static/assets/dnd_starter_set/items/dnd_map_{lair_map,letter_back_map,mine_map,cellar_map,generic_map}.jpg`。
  - 数据（`game/dnd_starter_set_data.py`）：物品词条可带 `art`；`ITEM_ART_KEYWORDS` 按物品名里的关键词选图；`ITEM_ART_GENERIC_MAP` 是没有关键词时的通用示意草图。
  - 引擎（`game/dnd_starter_set.py`）`_item_art`：只有地图类物品（名称含地图／简图／草图／路线图，或由物品补登而来）配图；词条匹配优先，其次名称关键词，最后通用草图并标记 `art_sketch`。公开视图的 `items` 与 `item_links` 都带 `art`／`art_sketch`。
  - 前端（`static/games/dnd_starter_set.js` / `.css`）：物品面板与"🔎 物品线索"弹窗显示地图图片（`.dnd-item-art`）；通用草图会标注"示意草图，具体内容以上面的文字为准"。物品面板不再列出未拿到物品的获取方式，那只在点台词里的链接时显示。
- 生成节点（key → node_id）：lair_map 477492702757641、letter_back_map 477492529992545、mine_map 477492048011385、cellar_map 477492416004766、generic_map 477492771337220。
- 测试：`tests/test_dnd_starter_set_agent.py::ItemMentionTests::test_maps_carry_a_drawn_picture_and_other_items_do_not`；UI 契约更新；浏览器 main 流程断言物品面板显示地图图片且没有获取方式清单、已有物品的弹窗显示地图图片并加载成功。
- 用 47 存档实测：`0971dd/32.save` 的「炭笔巢穴地图」挂上 `dnd_map_lair_map.jpg`（非草图）；`182e10/25.save` 补登的「家书背面的地图」挂上 `dnd_map_letter_back_map.jpg`（非草图），货单与家书本身不配图。
- 验收：聚焦 Python 回归 203 项通过（skipped=14，新增的 4 个 skip 来自并行会话新加的游戏）；完整浏览器套件 516/516 通过（320／390／1024／1440 各 126 项 + 收尾流程），其中 12 项断言物品面板显示地图图片且没有获取方式清单、未拿到的物品仍在点链接时给出获取方式、已有物品的弹窗显示地图图片并加载成功；320 截图核对了物品面板里的地图图片排版。

## 旧存档加载（2026-12-25）

- 现象：47 上 5 个 D&D 房间的存档用通用"读取存档"都被拒，提示 "This game is still active. Reconnect to the existing room."，包括与当前代码同版本的最新存档。
- 两个原因：
  - 隐私拦截（设计如此）：`DndStarterSetGame.SERVER_HOOKS` 声明 `blocks_room_load=True` 与 `active_game_guard="unfinished"`。未结束的对局只能用原席位凭 reconnect token 重连恢复（`restore_for_reconnect=True`）；存档含 DM 私有笔记，而通用加载不做身份校验。
  - 真 bug：`deserialize` 的旧存档兼容分支要求存档里的地图与当前平面图几何完全一致，12-22 那份"平面图之前"的地图（只有宽高／墙体／困难地形）因此被判 "Invalid scene"，连重连恢复也会失败。
- 修复（`game/dnd_starter_set.py`）：`deserialize` 对**没有任何平面图字段**的旧地图一律升级为当前平面图，并由 `_rehome_units` 把单位挪到新图的空位；仍带平面图字段但几何对不上的继续拒绝（防篡改）。
- 验证：把 47 上 55 份 D&D 存档只读拷到本地，引擎反序列化 55/55 通过；app 层两条路径用真实存档实测：通用 load 5/5 被拦（符合设计），原席位重连恢复 5/5 成功（含 12-22 的旧存档）。47 上未做任何改动。
- 测试：`tests/test_dnd_starter_set_adventures.py` 新增旧格式存档升级与战斗中单位重新落位的用例；`tests/test_dnd_starter_set_integration.py` 新增"未结束对局拒绝通用 load + 原席位重连恢复到当前平面图"的用例。
- 待定：是否放宽未结束 D&D 对局的通用 load（会削弱 DM 私有信息的保护），由产品决定。

## 失落矿坑：物品与标志的补图（2026-12-25）

扫描两个模组的场景文本、DM 提示、物品词表和 47 上 55 份存档后，本轮只处理失落矿坑里"文字提到要画、却没有图"的东西。

- 新增 13 张原创图（image-generation，1K JPEG，手绘墨线水彩），存放在 `static/assets/dnd_starter_set/items/`：望风者的木炭简图（地图）、红帮账簿、贡德伦的货单、贡德伦的家书、红帮标记的铜扣、黑蜘蛛徽记、石寻者家族锤印、扁木匣、箭之书、地精旗、兽皮旗、矮人神祇徽记、法术工厂符文。
- 数据（`game/dnd_starter_set_data.py`）：物品词条带 `art`（图路径）；`ITEM_ART_KEYWORDS` 只给地图类物品按名称关键词配图；`ITEM_ART_GENERIC_MAP` 是通用示意草图。标志类词条（徽记、旗帜、符文）用 `showcase` + `note`，点击直接看图示，不进物品栏。
- 引擎（`game/dnd_starter_set.py`）：
  - `_item_art`：词条优先，地图关键词其次，通用草图兜底；非地图物品只在命中词条时配图。
  - `_match_score` / `_catalog_entry`：每件物品归到最具体的词条（同名优先，其次更长的词条），避免"家书背面的地图"被归到"家书"。
  - `_item_links` 下发 `art` / `art_sketch` / `showcase` / `note`。
  - `_derive_items` 新增"旁白里画了图并交给队伍"的补登（词条的 `derive_when` 正则）：望风者的木炭简图因此在 47 的 5 份存档上自动进入物品栏。
- 前端（`static/games/dnd_starter_set.js` / `.css`）："🔎 物品线索"弹窗对标志类条目显示图示与说明；图片 alt 用物品名。
- 版本：`static/game_assets.js` 的 `dnd_starter_set.js?v=33`、`dnd_starter_set.css?v=30`。
- 生成节点（文件 → node_id）：dnd_map_manor_sketch 477706873840653、dnd_item_ledger 477706668400880、dnd_item_cargo_manifest 477706964009812、dnd_item_family_letter 477706964009824、dnd_item_redbrand_button 477706998162319、dnd_item_black_spider_emblem 477706964009828、dnd_item_stonefinder_seal 477706884207128、dnd_item_flat_box 477707026801062、dnd_item_book_of_arrows 477706998162348、dnd_item_goblin_banner 477707167794184、dnd_item_hide_banner 477707215638601、dnd_item_dwarf_emblem 477707026801073、dnd_item_forge_runes 477707097395567。
- 测试：`tests/test_dnd_starter_set_agent.py::ItemMentionTests` 新增词条配图与文件存在、旁白补登、标志类图示三项；UI 契约更新；浏览器 plans 流程新增"点板子上点名的地精旗显示图示"。
- 47 存档实测（只读拷贝）：55 份存档中 5 份自动补出「望风者的木炭简图」；货单、家书、巢穴地图、家书背面地图都挂上各自的图（非草图）。
- 验收：聚焦 Python 回归 208 项通过（skipped=14）；`node --check`、`scripts/smoke_load.cjs dnd_starter_set`、`git diff --check` 通过；完整浏览器套件 520/520 通过（320／390／1024／1440 各 127 项 + blocked／unconfigured／fallback），四个宽度各有一项"点板子上点名的地精旗显示图示"并保存截图（`tmp/dnd_starter_set_agent/shots/<宽度>-18b-mark-illustration.png`）。按图像生成规则未对生成画面本身做质量评审，只验证加载、接线与弹窗排版。

## 规则自动化与 DM 裁定边界

- 自动化：六项属性、熟练加值、技能熟练／专精、优势／劣势、d20 攻击、自然 1／20、重击伤害骰、AC、HP、近远射程、墙体阻挡与视线、先攻、行动／附赠动作／移动／反应、借机攻击、脱离与闪避、死亡豁免、稳定、治疗、药水、短休生命骰、长休、1–3 级里程碑与法术位。掩体的 AC 加值由 DM 裁定。
- 职业：战士回气与动作如潮；游荡者偷袭与狡猾动作；牧师和法师使用分环法术位。包含火焰箭、圣火术、魔法飞弹、治疗伤势、治愈真言、灼热射线等常用目标法术。
- 其他法术／复杂环境／隐藏／交涉／怪物特殊能力由 DM 通过检定、叙述、生命调整、状态调整及明确的遭遇裁定处理；法术 UI 提供资源扣除与效果说明。不会把未自动实现的效果伪装成已经结算。DM 可以基于实际人数调整遭遇结果及裁定，默认遭遇按四位冒险者设计。
- 升级采用明确标识的线上里程碑，至 3 级；短休按次消耗生命骰，长休只在安全场景可用且每次旅行后最多一次。完整负重、购物经济、光照与隐蔽对抗、所有法术和怪物特殊能力不做通用规则引擎，由 DM 裁定。

## 服务端设计

新增 `game/dnd_starter_set_data.py` 与 `game/dnd_starter_set.py`。数据与规则分离，提供仓库标准的初始化、动作、个人视图、机器人与保存接口。所有动作经过严格 schema、身份／阶段／目标／资源／坐标验证；携带局标识与行动窗口，拒绝旧局与过期回合请求。错误动作通过副本事务保证不改变原状态。

状态包含 DM、队伍、角色资源、冒险进度、已解决场景、怪物、先攻、战斗轮、待掷检定、公共日志、私有 DM 记录、轮末报告与确认列表。玩家视图提供当前场景与相邻路线名称，以及怪物的战斗数值（生命、护甲、攻击、伤害、射程、速度、状态）；DM 提示、私有笔记、未公开检定 DC、怪物敏捷与剩余行动资源和随机种子不进入非 DM 视图。活动存档沿用仓库保护与原席位认证重连路径；保存恢复保留骰子序列、所有资源和确认进度。

## 前端与 FRONTEND.md

- `static/games/dnd_starter_set.{js,css,html}`，IIFE 隔离；仅暴露 `renderDndStarterSetGameState` 和 `showDndStarterSetHeaderActions`。资源清单按需加载，首页只留空挂载点。加载完成同步当前房间和最新游戏状态。
- 游戏主体直接铺在共享 Game 面板内，不再套自己的外层框：面板本身带羊皮纸底色与金色分隔线，面板标题在游戏内显示当前模组名（默认「🐉 边陲英雄」，失落矿坑为「⛏️ 范戴尔的失落矿坑」），离开游戏后恢复清单标题。标题、Reconnect、Help 固定一行，手机放不下时标题省略并调小字号。
- 探索阶段布局：左列只讲故事（所在区域指示、目标、场景标题与描述、最近行动），不放辅助提示；右列（手机在下方）是「给 DM 发消息」面板——「🧭 下一站」与「🎒 我想」两组快捷按钮、输入框和发送按钮。所在区域是纯文字指示，不再做成看起来像按钮的色块；地点按钮只在真人 DM 的场景卡里保留。
- 深色石板、暖金色、羊皮纸局部卡片的原创界面。桌面把场景／地图与行动栏放在相邻列，底部紧凑队伍卡；手机纵向重排，地图缩放到容器宽度，所有容器 `min-width: 0`，长名称折行，日志局部滚动。
- 游戏内容中文；通用控件使用 Help、Explain、Ready、Next Round、Close 等英文。图标与文字同时出现，例如生命（❤️ HP）、护甲（🛡️ AC）、金币（💰）。静态指标支持悬停说明、点击显示三秒浮动提示。
- Help 集中完整操作与自动化边界；Explain 遵守 `designs/task40.md`，拦截原动作、可解释灰色按钮、无说明按钮不执行、解释后退出，Esc 退出。无散布的 i 按钮。
- 目标／格子选择在行动区域原地确认；空白和 Esc 取消。Next Round 不重复确认。保留滚动位置与输入草稿；当前轮玩家的隐藏 Room Controls 使用红框提醒。

## 接入与验收

注册英文名称 `D&D Starter Set: Heroes of the Borderlands`、中文名称 `龙与地下城：边陲英雄`、`dnd_starter_set` 标识与美式／合作／创意标签；运行 `scripts/gen_dev_order.py`。不编造 BGG weight。

验证规则与房间接入：选角唯一性、DM 权限及私密信息、非法和过期动作原子性、d20 与重击、移动与借机攻击、法术位、死亡及治疗、轮末确认屏障（无法行动席位自动确认）、自动战斗开关（托管本场遭遇、随时接管、重连补打）、休息与一次性奖励、三地区冒险结算、JSON 保存重连和机器人行动。公共接入改动运行房间／目录／资源清单检查。前端使用实际浏览器验证按需加载、多人开局、Help／Explain／Esc、刷新恢复、手机提示及 1440／390／320px 布局，保存截图。

## 核对资料

- 官方介绍 https://www.dndbeyond.com/en/heroes ：2–4 名冒险者与一名 DM，预设角色与引导式游戏。
- Wizards Play Network https://wpn.wizards.com/en/products/starter-set-heroes-of-the-borderlands ：发行日期 2025-09-16。
- 实物内容核对 https://thealexandrian.net/wordpress/52962/roleplaying-games/review-heroes-of-the-borderlands-dd-starter-set-2025 ：三个地区、四职业、1–3 级角色板、背景／族裔卡，支持多个 DM 轮换的线下玩法。
- 新版免费规则 https://www.dndbeyond.com/sources/dnd/free-rules ：自动化采用新版的治疗法术数值、药水附赠动作、法术位限制与休息资源。专注记录与受伤后的专注豁免自动处理；未自动化的法术效果、区域内详细剧情、特殊能力、光照与隐蔽由 DM 裁定，界面清楚标示。此版本固定一个 DM；多 DM 轮换不在本次自动化范围。

## 实现与验收记录（2026-10-14）

已完成游戏注册、服务端规则、机器人冒险者、存档恢复和按需加载前端，无新增运行时依赖。提供三个区域共 14 个原创摘要场景、四职业、四族裔、四背景、12 个法术条目和八类怪物；复杂法术明确标为 DM 裁定。DM 在探索或战斗中均可发起检定，待掷期间暂停其他行动，完成后恢复原行动窗口。战斗中移动、攻击目标和 DM 裁定均在相关区域原地确认；探索中的旅行与常用动作改为通过给 DM 发消息进入（快捷按钮填词，发送时由规则引擎执行意图）。

自动验证通过 69 项测试，其中新游戏规则 26 项、房间接入 3 项；同时完成房间会话、游戏名称／标签／开发顺序、前端资源与全局脚本命名检查。验证命令：

```sh
python3 -m unittest tests.test_dnd_starter_set tests.test_dnd_starter_set_integration tests.test_room_session tests.test_game_names tests.test_game_tags tests.test_game_dev_order tests.test_frontend_style_assets tests.test_frontend_script_names
node --check static/games/dnd_starter_set.js
node --check static/game_assets.js
node --check static/app.js
git diff --check
```

真实浏览器完成真人 DM + 两名机器人的开局、旅行、遭遇、攻击、轮末全员确认与刷新重连。机器人会在轮末等待 DM，不跳过结果阅读。独立 UI 验证覆盖 10 种状态 × 1440／390／320px 共 30 组布局，无横向溢出；另验证选角、移动与施法确认、Help、Explain 对灰色按钮的拦截、Esc／空白取消、手机提示三秒消失、检定、和平裁定和 Next Round。

截图保存在 `build/dnd-starter-set-ui/1440-real-combat.jpg`、`390-combat.jpg`、`320-setup.jpg`。本地可运行 `python3 -m tests.dnd_starter_set_ui`，在 `http://127.0.0.1:8158/` 切换测试场景复验布局；该工具不会给正式服务添加测试接口。

交付范围为可玩的中文线上适配。盒内全部卡牌、详细房间、完整子职／族裔／背景特性及复杂法术／怪物特殊能力不属于本次逐项复刻范围，具体自动化边界同时写入游戏 Help。
