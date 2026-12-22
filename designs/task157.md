# Task 157：D&D Starter Set — 边陲英雄中文版

## 版本与定位

默认模组是《边陲英雄》（Heroes of the Borderlands，2025 年 9 月 16 日发行）。2026-12-22 用户要求新增第二个模组《范戴尔的失落矿坑》（Lost Mine of Phandelver，2014），两个模组在同一游戏内并列可选，见下文「第二个冒险模组」。基于新版第五版（2024）规则，标准房间 3–5 人：一名地下城主（DM）与 2–4 名冒险者，角色等级 1–3。第一席默认 DM，其他席位可用机器人补足。保留自由叙事、探索、交涉及 DM 裁定，不把本作变成固定刷怪游戏。

四种职业板：战士、牧师、游荡者、法师，搭配族裔与背景卡。冒险由边陲要塞（Keep on the Borderlands）、荒野（Wilderness）、混沌洞窟（Caves of Chaos）三个区域构成，可自由往返。使用自行编写的中文摘要、重建的角色数据与 CSS/Emoji 地图，不复制商业插画或官方地图。公开资料不足以逐项核对盒内全部 200 多张卡牌和全部房间，因此本次交付明确标为“中文线上适配”：提供可完整运行的三个区域、任务与遭遇，并提供 DM 裁定工具；不声称是官方中文授权版或实体内容的逐项数字复刻。

## 可玩流程

1. 第一席真人担任 DM；冒险者选择不重复的职业板，并搭配族裔与背景，全员 Ready 后开始。
2. DM 阅读私有场景提示并向大家叙述，选择路线，发起属性／技能／豁免检定或遭遇。玩家通过房间聊天描述行动，按按钮掷骰；DC 与未公开 DM 记录不提前发送给其他玩家。
3. 战斗使用 10×8、每格 5 尺的自制方格地图。服务器生成先攻，按顺序逐个行动；DM 控制怪物，玩家控制自己的角色。移动、近战／远程攻击、施法、闪避、疾走、撤离、援助倒地角色、药水和结束回合均使用按钮与目标选择。
4. 每个战斗轮结束后停止，展示本轮逐条结果，突出与自己相关的条目。包括 DM 的全部席位点击 Next Round 后才继续；最后一只怪物被击败、和平解决和队伍失败也先进入结果回顾。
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
- 可见范围：DM 是裁判，prompt 含场景私有提示、怪物精确数值、检定 DC 和 DM 备忘；钩子不声明 `sponsor_id`，即不做出资人可见范围限制（与 AI 画物语同样的取舍）。这些信息不会进入冒险者视图。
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
- 引擎（`game/dnd_starter_set.py`）：新增 `_adv_id / _adventure / _scenes / _scene`，开局、路线、长休、结算、撤退回据点、买药水、开场日志、公开视图、存档校验全部按当前模组取数；动作 schema 的 `scene` 枚举取所有模组场景 id 的并集，具体路线仍按当前模组校验。`_map(adventure, scene_id)` 兼容旧的单参数调用，并补 `town` / `ruins` 地形预设。旧存档没有 `adventure` 时按 `borderlands` 载入，版本号不变。
- 公开视图：新增 `adventure / adventure_name / adventure_emoji / adventure_en / adventure_goal / shop / haven / adventures`；`regions` 与 `routes` 来自当前模组。
- Agent DM：`State.adventure` 与 `round.adventure` 携带模组名、目标、简介、据点与商店；`AGENT_RULES` 与 DM 角色说明不再写死《边陲英雄》。快捷 `travel` 意图按当前模组的场景图校验。
- 前端：配置卡新增 `dndStarterSetAdventureSelect` 与提示行；`window.getDndStarterSetConfig()` 同时返回 `dm_mode` 与 `adventure`；共享面板标题在游戏内显示当前模组名（状态条不再重复模组名，见下文「界面精简」；离开游戏恢复清单标题）；探索区显示目标行；买药水快捷按钮读 `view.shop`；Help／Explain 说明两个模组。注册游戏名与清单 `panelTitle` 保持不变。
- 版权处理：场景摘要、DM 提示与地图均为本项目自行编写的紧凑改编，不照搬原书文字与地图；与《边陲英雄》同一口径。
- 验收：`tests/test_dnd_starter_set_adventures.py`（场景图闭合且连通、矿洞只能经城堡进入、出生格不被墙占用、模组选择、路线／撤退／结算／买药、存档往返与篡改、Agent 上下文）；`tests/test_agent_ui_contract.py` 同步模组下拉断言；浏览器 `tests/dnd_starter_set_agent.browser.cjs` 在 320 / 390 / 1024 / 1440 四个宽度加入大厅模组下拉、phandelver 开局流程与状态条紧凑断言（188/188 通过，截图在 `tmp/dnd_starter_set_agent/shots/`）。

## 界面精简（2026-12-22）

用户反馈探索区辅助提示啰嗦、状态条过高，要求去掉提示并突出重点。调整如下：

- 探索区删除两段辅助提示（Agent 局的「想去别处、想做点什么…」与真人 DM 局的「和同伴商量好…」）。场景卡只留所在区域、目标、场景标题与描述，规则说明留在 Help／Explain。
- 状态条压成一行：阶段 + 当前该谁做什么 + 队伍金币；去掉与面板标题重复的模组眉题，副标题改短句（如「🤖 Agent DM 正在行动…」「轮到你：告诉 DM 想做什么」「等待其他冒险者」），超长省略。四个宽度实测高度均为 33px。
- 场景标题改为 `h3.dnd-scene-title`，桌面 18px、手机 17px，作为探索区的视觉重点。样式写成 `.dnd-box h3.dnd-scene-title`，以压过通用 `.dnd-box h3` 的 13px。
- 浏览器验收新增 `STATUS_PROBE`：四个宽度下状态条高度 ≤ 40px、副标题单行、`.dnd-eyebrow` 数量为 0、场景标题字号 ≥ 16px；并继续断言探索区 `.dnd-box` 内没有 `p.dnd-muted` 提示。

## 规则自动化与 DM 裁定边界

- 自动化：六项属性、熟练加值、技能熟练／专精、优势／劣势、d20 攻击、自然 1／20、重击伤害骰、AC、HP、近远射程、墙体阻挡与视线、先攻、行动／附赠动作／移动／反应、借机攻击、撤离与闪避、死亡豁免、稳定、治疗、药水、短休生命骰、长休、1–3 级里程碑与法术位。掩体的 AC 加值由 DM 裁定。
- 职业：战士回气与动作如潮；游荡者偷袭与狡猾动作；牧师和法师使用分环法术位。包含火焰箭、圣火术、魔法飞弹、治疗伤势、治愈真言、灼热射线等常用目标法术。
- 其他法术／复杂环境／隐藏／交涉／怪物特殊能力由 DM 通过检定、叙述、生命调整、状态调整及明确的遭遇裁定处理；法术 UI 提供资源扣除与效果说明。不会把未自动实现的效果伪装成已经结算。DM 可以基于实际人数调整遭遇结果及裁定，默认遭遇按四位冒险者设计。
- 升级采用明确标识的线上里程碑，至 3 级；短休按次消耗生命骰，长休只在安全场景可用且每次旅行后最多一次。完整负重、购物经济、光照与隐蔽对抗、所有法术和怪物特殊能力不做通用规则引擎，由 DM 裁定。

## 服务端设计

新增 `game/dnd_starter_set_data.py` 与 `game/dnd_starter_set.py`。数据与规则分离，提供仓库标准的初始化、动作、个人视图、机器人与保存接口。所有动作经过严格 schema、身份／阶段／目标／资源／坐标验证；携带局标识与行动窗口，拒绝旧局与过期回合请求。错误动作通过副本事务保证不改变原状态。

状态包含 DM、队伍、角色资源、冒险进度、已解决场景、怪物、先攻、战斗轮、待掷检定、公共日志、私有 DM 记录、轮末报告与确认列表。玩家视图提供当前场景与相邻路线名称；DM 提示、私有笔记、未公开检定 DC、怪物精确数据和随机种子不进入非 DM 视图。活动存档沿用仓库保护与原席位认证重连路径；保存恢复保留骰子序列、所有资源和确认进度。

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

验证规则与房间接入：选角唯一性、DM 权限及私密信息、非法和过期动作原子性、d20 与重击、移动与借机攻击、法术位、死亡及治疗、轮末全员屏障、休息与一次性奖励、三地区冒险结算、JSON 保存重连和机器人行动。公共接入改动运行房间／目录／资源清单检查。前端使用实际浏览器验证按需加载、多人开局、Help／Explain／Esc、刷新恢复、手机提示及 1440／390／320px 布局，保存截图。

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
