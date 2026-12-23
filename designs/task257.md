# task257 · 逃离亚特兰蒂斯（Survive: Escape from Atlantis!）

## 游戏身份

- 实体桌游：**Survive: Escape from Atlantis! 30th Anniversary Edition**（Game Trayz / Zygomatic，2023；原版 1982，Jeffrey D. Allers 设计）。2–4 人，单局约 60 分钟。
- 中文名：逃离亚特兰蒂斯（用户 2026-12-21 更正；此前误写为「怒海求生」，那是另一款游戏）。
- BGG：`https://boardgamegeek.com/boardgame/142057/survive-escape-from-atlantis`，averageweight **2.26**。取值说明：2026-12-20 用 `https://api.geekdo.com/api/dynamicinfo?objecttype=thing&objectid=142057` 复核，`averageweight = 2.263157894736842`、`votes = 38`，四舍五入为 2.26，已写入 `static/room.js` 的 `GAME_WEIGHT.survive`，并在 `scripts/bgg_weight_scrape.py` 的 `GAME_URLS` 登记。
- 平台登记：`game_id = "survive"`，name "Survive: Escape from Atlantis!"，name_zh "逃离亚特兰蒂斯"，`min_players = 2`，`max_players = 4`，`turn_mode = "turn"`，标签 `("filler", "push_your_luck", "ameritrash")`。唯一配置项 `memory_aid`（布尔，默认开）。
- 战略 AI 标记：`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS` 已含 `survive`（专用启发式策略，见「机器人设计」）。
- 规则来源：30 周年纪念版规则书要点（布置、回合四步、移动与船、怪物攻击、地块移除顺序、火山终局）与 BGG 页面摘要。**没有拿到官方规则书 PDF 逐条比对**，下表「规则取舍」中的假设和偏离需要用实体规则书复核。

---

## 棋盘与几何

- 138 格，11 行。偶数行 13 列、奇数行 12 列，odd-r 尖顶六边形偏移坐标；`game/survive.py` 的 `_offset_deltas` 生成邻居表。
- 岛屿由 `ISLAND_SPANS` 定义，共 40 块地块格；中间 5 座潟湖（开局各 1 只海怪）；四角 4 个安全岛；安全岛的相邻海格共 8 个，是登陆点（`LANDING_CELLS`）。
- 地形分配（固定，不随种子变化）：
  1. 从外海向内做 BFS 得到环 1（临外海，22 格）、环 2（11 格）、环 3（核心，7 格）。
  2. 7 个核心格加环 2 中最封闭的 1 格为山地（8）。
  3. 海岸格按「临外海的邻居数」降序、再按离核心中心的距离降序排序，前 16 为海滩，其余 6 与环 2 剩下的 10 格为森林（16）。
  4. 结果不是 16/16/8 就直接抛错，保证每局地形一致。
- `_cube` 把偏移坐标换算成立方坐标，供 `_hex_distance`（机器人与提示的距离估算）使用。

## 组件与隐藏信息

- 探险家：每人 10 个，分值固定为 6,5,4,3,3,2,2,1,1,1，按分值从高到低摆放。摆放时界面显示当前要放的分值（只对本人显示）。
- 对手探险家的分值、对手手牌、未翻开的地块背面全程隐藏；公开视图只带自己的手牌，以及 `memory_aid` 开启时自己的分值。终局后全部公开。
- 怪物库存：海怪 5（开局在潟湖）、鲨鱼 6、鲸鱼 5、灰船 4。
- 怪物骰：6 面，假设为海怪、鲨鱼、鲸鱼各 2 面。

## 回合流程与动作

阶段：`setup_explorers` → `setup_boats` → `playing`（`start_tile` → `move` → `remove_tile` → 自动掷骰后 `monster`）→ `game_over`。两个中断式 pending：`defense`（是否打出防御板块）与 `board_select`（新船出现时选谁上船）。

动作共 14 个：`place_explorer`、`place_boat`、`auto_setup`、`play_tile`、`skip_tile`、`move_explorer`、`move_boat`、`end_move`、`remove_tile`、`move_monster`、`board_select`、`defend`、`confirm_end`、`play_again`。`ACTION_SCHEMA` 逐字段校验，`CONFIG_SCHEMA` 只接受 `memory_aid` 与 `seed`。

移动规则：

- 每回合 3 步，自由分给探险家、落水者和船。
- 陆地上一步走到相邻地块，可以和别人叠在同一格。
- 从陆地进入相邻海格：有船且有空位则上船，否则下水。下水或上船后不能再回岛上。
- 落水者每回合只能游 1 格，从陆地或船下水也算这一次；落水者只能登上同一格里的船。
- 船容量 3，每个海格最多 1 艘。空船任何人都能开；载人船由船上人数最多的玩家控制，人数并列时共同控制。
- 船停在登陆点时，乘客每名花 1 步上安全岛；落水者从相邻海格游上安全岛也花 1 步。

怪物规则：

- 海怪走 1 格，鲨鱼 1–2 格，鲸鱼 1–3 格；掷出哪种就移动盘上任意一只该类型怪物（该类型没有可移动的怪物时跳过）。
- 海怪进入有载人船的海格：毁船，船上的人和该格落水者全部损失；空船不受影响。
- 鲨鱼进入有落水者的海格即停下并吃掉他们；不影响船。
- 鲸鱼进入有载人船的海格即停下并撞沉它，乘客落水；若该格同时有鲨鱼或海怪，落水者被吃。
- 落水者游进有鲨鱼或海怪的海格立刻被吃；载人的船驶进有海怪或鲸鱼的海格沉没。

地块移除：

- 必须选与海相邻的地块，顺序为海滩 → 森林 → 山地；上面的探险家落水，然后结算背面效果。
- 被包围例外：若更低一级的地块全部不再临海，则允许一并移除（`_removable_tiles` 的 `extra` 逻辑）。

板块效果：

- 绿色立即生效：鲨鱼、鲸鱼、船（最多接走 3 名落水者）、漩涡（清空该格与相邻格的落水者、怪物、船和探险家）、火山（立即结束）。
- 红色进手牌，轮到自己时回合开始可打出一张：海豚（一名落水者游 1–3 格）、顺风（自己控制的船走 1–3 格）、移动海怪/鲨鱼/鲸鱼（任意一只移到任意海格）。
- 防御板块（防鲨鱼、防鲸鱼）只能在别人的回合使用：别人把鲨鱼或鲸鱼移到你单位所在海格时，系统排队询问，打出则移除该怪物，否则承受攻击。

终局与计分：

- 翻出火山：剩余地块与所有未上安全岛的探险家全部消失，游戏结束。
- 安全岛上探险家分值求和，最高者获胜，平手并列。
- 所有真人 `confirm_end` 后才允许 `play_again`。

## 规则取舍（假设与偏离）

| 项目 | 实现 | 说明 |
| --- | --- | --- |
| 怪物骰面 | 海怪、鲨鱼、鲸鱼各 2 面 | 规则书未印骰面，假设 |
| 40 张地块背面配比 | 鲨鱼 6、鲸鱼 5、船 4、漩涡 3、火山 1、海豚 3、顺风 3、移动海怪 3、移动鲨鱼 3、移动鲸鱼 3、防鲨鱼 3、防鲸鱼 3 | 按 30 周年配件上限自定，鲨鱼/鲸鱼/船与库存一致 |
| 火山位置 | 只放在森林或山地地块 | 原版随机；固定在后排避免开局几回合内结束 |
| 陆地进入有船的海格 | 只提供上船，不提供下水 | 去掉界面歧义；原版允许选择下水 |
| 盘面无探险家 | 立即结束（reason `all_resolved`） | 原版只以火山结束；为避免空转加入 |
| 地块全部移除 | 以 `island_sunk` 结束 | 防止无地块可翻时卡住 |
| `memory_aid` | 默认开，显示自己探险家分值 | 原版要求玩家自己记住分值 |
| 防御板块 | 打断式询问；机器人一律打出 | 原版为口头响应，这里用 pending 队列 |
| 新船选人 | 翻出者从该格全部落水者中选最多 3 人（可含对手） | 与规则一致 |

## 机器人设计

机器人只读公开视图加自己的分值（`own_values`），不接触对手手牌、地块背面和对手分值。

- 摆探险家：按 `_land_escape_cost`（走到最近登陆点的估算步数）最小化，加少量随机扰动。
- 摆船：靠近自己的陆地探险家，并偏向离登陆点近的海格。
- 回合开始板块：移动怪物板块选能打到对手落水者或载人船的目标；海豚、顺风按「离岸距离缩短量 × 分值」评分；没有正收益就 `skip_tile`。
- 移动：逐个候选评分。上岸 `save` 收益最高（分值 × 12），上船/换船、走陆、游泳按分值 × 距离缩短量计，游泳不进有鲨鱼或海怪的海格，载人的船不进有海怪或鲸鱼的海格；没有正收益就 `end_move`。
- 移除地块：`3 × 对手人数 − 6 × 自己人数 + 0.4 × 临海邻居数`，再加随机扰动。
- 移动怪物：按攻击收益评分（对手落水者 +3/人、对手船上探险家 +4/人、自己人计负分）；打不到时朝最近的猎物靠近。
- 防御板块总是打出；新船选人时自己人优先、分值高的优先，不足 3 人再用对手补位。

## 前端

文件：`static/games/survive.js`、`survive.html`、`survive.css`、`survive_hints.js`。

- 资源在 `static/game_assets.js` 的 `survive` 条目登记（先载 hints 再载主脚本），`static/index.html` 提供 `surviveConfigBox`、`surviveHeaderActions`、`survivePanel` 三个容器，`static/app.js` 的 `renderGameState` 与 `static/games/shared.js` 的 `emitRoomStart` 各加一条 survive 分支。
- 布局：状态栏（轮到谁、地块数、剩余步数、骰面）→ 最新公告 → 主体（地图 + 侧栏）→ 结算面板 → 行动记录。桌面（≥900px）地图与 300px 侧栏两列，手机单列。
- 地图用 SVG viewBox 缩放（1 / 1.5 / 2 / 3 倍），四周留 14 单位白边，避免角落安全岛被容器圆角裁切。缩放按钮放在地图下方与图例同行，不遮挡格子。
- 触摸：Fit 状态下地图 `touch-action: pan-y`（页面滚动，内部不拖动）；放大后 `touch-action: none` 并可拖动平移；点按与拖动用 6px 位移阈值区分。
- 操作：点单位再点亮起的格子；移除地块需二次确认；打板块需先点手牌再点目标和落点；Esc 取消选择并关闭弹窗；终局时结算面板排到地图上方。
- Help 7 节加基础三问，中英双语；Explain 只挂在 HTML 容器、图例和按钮上（不挂在 SVG 六边形与棋子上，避免几何命中误判）；Hint 由 `survive_hints.js` 根据公开视图给出 1–4 条带优先级和理由的建议，中英双语。

## 服务端接线

- `game/survive.py` 在类上声明 `SERVER_HOOKS`：`hide_config_seed=True`、`active_game_guard="unfinished"`、`blocks_save_download=True`、`blocks_room_load=True`、`restore_for_reconnect=True`、`run_bots_on_reconnect=True`、`notify_confirmed_end=True`。
- 登记位置：`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/ai_metadata.py`、`scripts/bgg_weight_scrape.py`、`static/room.js`，并重新生成 `game/dev_order.json`。

## 测试与验收记录

- `python3 -m unittest tests.test_survive`：41 项通过，覆盖棋盘几何、布置、移动、船控制、地块移除顺序与包围例外、板块效果、怪物与防御、隐私、终局确认、机器人整局（2/3/4 人）。
- `tests.test_help_contract tests.test_frontend_style_assets tests.test_game_dev_order tests.test_ai_metadata tests.test_server_hooks tests.test_game_tags`：与上面合计 95 项通过，9 项跳过均为其他游戏的默认属性检查。
- `node --check static/games/survive.js static/games/survive_hints.js` 通过；`node scripts/smoke_load.cjs survive` 返回 `LOAD_OK survive`；`git diff --check` 无输出。
- 浏览器验收（本机没有安装 Playwright，改用内置浏览器 + headless Chrome CDP 脚本）：
  - 1280×720 下用真实点击打完整局（1 真人 + 2 机器人），覆盖摆探险家、摆船、走陆、上船、游泳、开船、移除地块、移动三种怪物、打出红色板块、防御板块询问、终局结算、Confirm 与 Play Again，控制台无报错。
  - 1440×900、1024×768、390×844、320×640 四个宽度：无横向滚动、主体区域无重叠、无元素越出视口、138 格全部渲染。
  - 320px 下实测：点海格摆船成功；放大后拖动平移改变 viewBox 且 `touch-action` 为 `none`；Fit 后恢复 `pan-y`；Hint 弹窗宽 310px 且不产生横向滚动；Esc 关闭弹窗。
- survive_hints.js 用真实机器人对局抽样的 67 个公开视图、中英双语逐个校验（布置、摆船、板块、移动、移除地块、移动怪物、防御询问、终局），全部返回非空的 summary、items、notes，没有异常；空视图和旁观者视图也通过。
- board_select（新船出现时选落水者）分支用合成的 pending 状态验证：提示条渲染 2 个候选，确认按钮初始禁用，点选候选后启用，点击确认后发出 `{type: "board_select", explorer_ids: [...]}`。
- 过程中发现并修复的问题：空格子生成棋子位置导致地图渲染抛异常；打板块时选中的目标在重绘中被清掉；缩放按钮遮挡右上角安全岛；角落安全岛被容器圆角裁切；宽屏下地图两侧出现深色死边；终局结算面板落在首屏之外。
- 全量 `python3 -m unittest`（7384 项）：单进程运行 15 项失败，另一次 8 组并行重跑得到 16 条失败行（多出的一条在两次运行间不稳定）。失败全部落在 `tests.test_ark_nova_integration`（5）、`tests.test_ark_nova_maps`（1）、`tests.test_bomb_busters_missions`（4 个 subTest）、`tests.test_halli_galli`（4）、`tests.test_room_session`（1）、`tests.test_guandan_control_plan_search`（1），没有任何一条在 `tests.test_survive`。这些失败涉及的模块在工作区均无未提交改动；ark_nova 对 `static/room.js` 的字符串断言在 HEAD 的 `room.js` 中同样不满足，而本游戏对 `static/room.js` 只增加了一行 `GAME_WEIGHT.survive`。判断上述失败为既有问题，与本游戏无关。

- 2026-12-21 中文名更正为「逃离亚特兰蒂斯」（此前误写为「怒海求生」，那是另一款游戏）：`game/definitions.py` 的 `name_zh`、`static/game_assets.js` 的 `panelTitle`、`static/games/survive.js` 的帮助标题同步更新，资源版本升到 `survive.js?v=6`、首页 `game_assets.js?v=724`。headless Chrome 核对：选择器条目、面板标题、帮助弹窗标题均显示新名字，页面内已无旧名字；320/390/1024/1440 四个宽度无横向滚动，标题没有把 Reconnect、Hint、Help 按钮挤出视口。改名后 124 项相关测试通过。

## 未确认项

- 怪物骰面与 40 张地块背面配比未经官方规则书核对。
- 官方规则 PDF 未逐条比对，移动与怪物细节可能有出入。
- 手机端真机触摸手感（`touch-action`）只在 headless 模拟下验证。
- 仓库的 Playwright 浏览器测试（`tests/game_assets.browser.cjs` 等）本机无法运行，未执行。
