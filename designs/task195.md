# Task 195: 泡泡龙 Bubble Shooter

`game_id` `bubble_shooter` · 1–8 人 · `turn_mode="simultaneous"` · 标签 `("filler", "puzzle")`

每个人打自己的板，所有板同时推进，谁也挡不住谁。
同一个种子决定所有人的地图，所以比赛比的是技术而不是运气。

## 1. 设计目标

1. 只做无尽模式：没有关卡，只有越来越厚的波次和定期下压的天花板。
2. 多人同时游玩：每人一块独立棋盘，互不干扰。
3. 同一份种子：地图、泡泡序列、天花板下压完全一致，保证分数可比。
4. 主操作面板突出：屏幕中央完全属于你自己的棋盘，其他人的分数只出现在顶部边缘细条。
5. 色盲友好：六种颜色各带独立内嵌符号（✕ ▲ ★ ✚ ● ◆），不靠颜色单独区分。

## 2. 规则

### 2.1 棋盘几何

所有坐标以「泡泡直径」为单位，浏览器可以把棋盘缩放到任意像素而规则不变。

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `COLS` | 11 | 偶数行宽度，奇数行宽度为 10 |
| `ROW_HEIGHT` | √3 / 2 ≈ 0.866 | 六角网格行距 |
| `MAX_ROWS` | 16 | 网格总行数 |
| `DEATH_ROW` | 13 | 最低行触及即出局 |
| `BOARD_WIDTH` / `BOARD_HEIGHT` | 11 / 14 | 棋盘逻辑尺寸，也是前端 `aspect-ratio` |
| `DEATH_LINE_Y` | 11.6 | 警戒线高度 |
| `SHOOTER_X` / `SHOOTER_Y` | 5.5 / 12.95 | 发射器位置 |
| `MAX_ANGLE` | 82° | 瞄准角度上限，0° 为正上方，正数偏右 |

行错位由 `top_parity` 决定：`parity(row) = (row + top_parity) % 2`。
天花板下压时翻转 `top_parity`，与街机行为一致。
格子中心：`x = col + 0.5 + (parity ? 0.5 : 0)`，`y = (row + 0.5) * ROW_HEIGHT`。

### 2.2 射击与吸附

1. 客户端发送 `{type: "shoot", angle}`，角度必须在 ±82° 内。
2. 服务端从发射器沿 `RAY_STEP = 0.06` 步进，最多 `MAX_RAY_STEPS = 900` 步。
3. 撞到左右墙（x < 0.5 或 x > BOARD_WIDTH − 0.5）按镜面反射，并记录一个拐点。
4. 与任何泡泡中心距离小于 `COLLIDE_DIST = 0.94`，或 y ≤ 0.5（顶部）时停下。
5. `_snap_cell` 在落点上下 `SNAP_SEARCH_ROWS = 3` 行内挑选最近的空格；
   除第 0 行外，空格必须至少有一个已占用邻居（防止凭空悬挂）。
6. 找不到合法落点时返回 `there is no room for that shot`，不消耗队列。

`last_shot.path` 是含拐点的完整折线，前端据此播放飞行动画，
所以动画轨迹和真实判定永远一致。

### 2.3 消除、掉落与计分

- 落点泡泡与同色泡泡连通数量 ≥ 3 时整片爆掉（`_match_group`）。
- 爆掉后，所有不再与第 0 行相连的泡泡整体掉落（`_floating_cells`）。
- 计分：`(10 × 消球 + 10 × 炸球 + 25 × 掉落) × 倍率`，倍率 = `clamp(combo, 1, 5)`。
- 本发有消除则 `combo += 1`，否则 `combo = 0`；`best_combo` 取历史最大值。
- 清空整块板额外 +300 分，并立刻生成下一波。

掉落分高于消球分，这是核心策略引导：打「支撑点」比硬凑三连更划算。

### 2.4 特殊泡泡

| 泡泡 | 行为 |
| --- | --- |
| 💣 炸弹 `bomb` | 落点即爆，清除 `BOMB_RADIUS = 2.1` 半径内所有泡泡，不需要三连 |
| 🌈 彩虹 `rainbow` | 万能色，自动视为邻居中数量最多的颜色参与 `_match_group` |

生成概率炸弹 6%、彩虹 4%。队列只从**棋盘上仍然存在的颜色**里抽取，避免发出无用颜色。

### 2.5 道具

| 道具 | 行为 | 默认次数 |
| --- | --- | --- |
| 🔨 锤子 `hammer` | 移除指定格泡泡，并结算由此产生的掉落 | 3 |
| 🎯 瞄准线 `aim` | 接下来 3 发显示完整反弹轨迹与落点虚线圈 | 3 |

次数在开局发放，用完不补充。锤子同样产生 `last_shot`（`kind: "hammer"`），
所以掉落动画走同一条重放路径。

### 2.6 波次与压迫

- `_new_wave` 生成 `min(4 + wave, 7)` 行，第 2 行起每格有 12% 概率留空。
- 清空一波后 `wave += 1` 并立刻生成更厚的一波。
- 每 `endless_push_interval` 发（默认 6）天花板下压一行：`_push_row` 翻转 `top_parity`、
  在顶部插入新行，超出新宽度的格子记入 `crushed`。

### 2.7 出局与结算

- **单板出局**：任何泡泡所在行 ≥ `DEATH_ROW`（等价于越过警戒线），该玩家的板立即冻结。
- **全场结束**：所有板都出局后比赛结束。
- **排名**：按总分降序，同分并列获胜（`winner_ids` 包含全部并列者）。
- 出局不等于比赛结束，其他人可以继续打；最后结算时所有人的分数一起排名。

## 3. 同一个种子怎么保证公平

所有随机数都来自 `_rng(seed, kind, index)`，**kind 和 index 里都不含 player_id**：

| 用途 | 种子 | 含义 |
| --- | --- | --- |
| 波次布局 | `(seed, "wave", wave)` | 第 N 波长什么样，所有人一样 |
| 天花板新行 | `(seed, "push", push_index)` | 第 N 次下压插入什么，所有人一样 |
| 发射队列 | `(seed, "queue", queue_counter)` | 第 N 次补队列抽什么 |
| bot 决策 | `(seed, "bot", shots + 1)` | 第 N 发 bot 打哪 |

因此每块板都是 `(种子, 该玩家自己的操作序列)` 的纯函数：
出牌顺序相同的人会看到完全相同的比赛，分数差异只来自技术。

注意波次是「地图」，下压时机取决于各人打了多少发，所以打得快的人会先被压——
这是无尽模式本身的压迫感，不是随机不公平。

## 4. 服务端接口

### 4.1 配置 `CONFIG_SCHEMA`

```json
{
  "endless_colors": 4,
  "endless_push_interval": 6,
  "hammer_charges": 3,
  "aim_charges": 3,
  "aim_shots_per_charge": 3,
  "seed": 0
}
```

`endless_colors` ∈ {3,4,5,6}；`endless_push_interval` ∈ {0,4,6,8}（0 = 不下压）；
`hammer_charges` / `aim_charges` ∈ {0,1,2,3,5}；`aim_shots_per_charge` 1–9。
未知键直接报错。`seed` 需要 `bubble_shooter` 在 `app.py` 的 game_config seed 白名单里才会透传。

### 4.2 动作 `ACTION_SCHEMA`

| 动作 | 载荷 | 说明 |
| --- | --- | --- |
| `shoot` | `angle` | 发射，角度 ±82° |
| `use_item` | `item`, `row?`, `col?` | `hammer` 需要目标格；`aim` 立即生效 |
| `new_game` | — | 任意时刻用同一种子重开整场 |
| `play_again` | — | 仅 `game_over` 之后 |

### 4.3 状态与视图

状态里每人一块板：`state["boards"][player_id]` 持有 `grid`、`top_parity`、`queue`、
`items`、`aim_left`、`score`、`combo`、`wave`、`push_countdown`、`last_shot`、
`game_over` 等。

`get_public_view` 顶层返回**观看者自己那一块板**，同时在 `boards` 里给出**所有人的板**
（各自复用 `_own_view`，含 `last_shot`）。
记分板仍然只显示分数摘要（名次、名字、分数、波数、是否出局、是否 bot），
但观战需要完整棋盘与最后一发，所以棋盘数据是全量下发的。

`last_shot` 是动画契约：
`{id, kind, angle?, path, cell, color, popped, exploded, dropped, crushed, gain, combo, pushed, aim_left}`。

## 5. 前端

- `static/games/bubble_shooter.html` — 三个模板片段：`bubbleShooterHeaderActions`、
  `bubbleShooterPanel`、`bubbleShooterDialog`。
- `static/games/bubble_shooter.css` — 通过 `styles` 独立注册。棋盘用
  `aspect-ratio: 11 / 14` + `container-type: size`，棋盘内尺寸用 `cqw`，外围触控按钮保留稳定点击尺寸。
- `static/games/bubble_shooter.js` — IIFE，导出 `window.renderBubbleShooterGameState` 与
  `window.showBubbleShooterHeaderActions`。

### 5.1 布局：主面板与边缘

- **顶部边缘细条** `.bs-edge` 是唯一的记分板，按名次排列所有人，
  自己那条高亮，bot 带 🤖，出局的人变灰并标 `OUT`。横向可滚动，最多 8 人也放得下。
  每一条同时是**观战按钮**（见 5.7）。
- **中央** 默认是你自己的棋盘，观战时换成别人的，棋盘左上角有 `👁 名字` 标签。
- **桌面右侧** 将当前盘数据、队列和道具紧凑排列，不再套三层信息卡，瞄准和发射直接在棋盘完成。
  侧栏从 252px 收窄到 224px，棋盘优先占用剩余宽度，按视口高度限高。
  统计标题在 `Your run` 与 `Watching 名字` 之间切换。
- **手机端** 将统计压成棋盘上方一行，队列与道具紧贴棋盘下方，不设置独立方向或发射操作栏。
  折叠的 Last shot 与 Sound / Restart 位于边缘，不挤占射击区。320px 和 390px 下棋盘与主操作同屏。
- 单人桌面细条补一句「分享房间就能用同一种子比赛」，手机隐藏该次要提示。
- 游戏面板标题使用 `panelTitle: "Bubble Shooter"`，标题窄屏截断，Help / Reconnect 不换行。

### 5.2 交互

直接在棋盘控制方向和发射，不提供独立方向按钮、角度滑杆或发射按钮：

- 鼠标：移到棋盘上就跟着瞄准（`pointermove` + `requestAnimationFrame` 节流），点击发射。
- 触摸 / 触控笔：按住拖动瞄准，棋盘内松手发射；**棋盘外松手取消**。
  `setPointerCapture` 保证拖出棋盘后事件仍然回到棋盘；`pointercancel`、捕获丢失、失焦和 Escape 都会释放拖动状态。
  棋盘 `touch-action: none` 接管瞄准手势，棋盘外保留正常页面滚动。
- 键盘（无障碍回退）：棋盘可聚焦，`←` / `→` 微调 2°（Shift 为 0.5°），
  `Space` / `Enter` 发射，`Esc` 取消锤子或当前拖动，键盘长按不会重复发射。
- 射击、锤子和瞄准道具请求在提交时立即锁定，收到本人 `shot_id` 更新或错误时解除等待。
  5 秒没有响应会解锁并提示重连，不自动重发。其他玩家更新不能提前解除本人的请求锁。
- 结算覆盖层事件独立于棋盘，不会触发射击；发射器下方触摸不映射成 ±82° 的误射。
- 默认只画 2.4 单位的短瞄准线；`aim_left > 0` 时画完整轨迹并显示落点虚线圈。

### 5.3 道具与可操作区

道具移出棋盘：桌面靠近队列，手机紧贴棋盘下方，同屏完成「选择锤子 → 点击目标」。
这样棋盘整块区域都可用于观察、瞄准与射击，低角度弹道也不再被道具挡住。
锤子按住拖动不消耗次数，只在棋盘内明确轻点目标后使用；Escape 或再次点锤子取消。
锤子待用时隐藏弹道并阻止普通发射，避免把选目标误当射击。

### 5.4 几何镜像与动画

前端复制了 `_simulate`、`_snap_cell`、`_neighbors`、`center` 四个函数，常量与服务端一致，
**只用于瞄准预览与落点虚线圈，任何判定都不在前端发生**。

动画重放：`displayGrid` 记录屏幕上当前画着的棋盘，收到 `shot.id > lastShotId` 的新
`last_shot` 时，先沿 `path` 飞行，再落子，再给 `popped` / `exploded` 加 `is-pop`、
`dropped` 加 `is-fall`，最后用权威 `view.grid` 整体重绘，
所以下压、换波等结构性变化不会错位。动画期间到达的状态进 `pendingView` 队列。

2026-11-19 的反馈增强：
- 发射器采用 CSS 绘制的炮座和随角度旋转的炮管，发射时沿反方向短促后坐。
- 飞行速度为每逻辑单位 34ms（总时长限制 160–540ms），附带朝向拉伸和同色短拖尾。
  不提前预测命中，所有转折仍来自服务器 `last_shot.path`。
- 每个墙面转折产生局部光圈与火花；落点泡泡先压扁再回弹，相邻泡泡沿碰撞方向短暂位移。
- 消球先收缩再爆开，附带同色粒子；失去支撑的泡泡先弹起，再带轻微横移旋转坠落。
  棋盘安全空白带显示本发加分和连击倍率，不新增规则或分数。
- 动效节点最多 96 个，消球最多从 14 个位置发粒子，所有临时节点定时清理。
- `replayVersion` 同时保护逐帧飞行和异步结算，切换玩家、重开或换房后旧回放不能改写新棋盘。
- `prefers-reduced-motion` 下等待归零，不生成粒子/拖尾，不飞行或震动，仍显示最终分数与落点。
- Sound 默认关闭，可本机开启 Web Audio 合成的发射、反弹、命中、消球和掉落音效。
  开关存 localStorage，不使用外部音频资产，不自动播放其他玩家设备上的声音。

### 5.5 覆盖层

- 自己出局但比赛未结束：盖住棋盘显示当前排名 + 「重开整场」。
- 全场结束：显示最终排名，自己那行高亮，获胜者标金色 + 「再来一局」。
- 等最后一发动画播完才展示结算。面板宽度适配棋盘，名单过长时在面板内滚动。

### 5.6 Help / Explain

统一使用 `static/games/shared_help.js` 的 `obgCreateHelp` / `obgCreateExplain`。
Help 中英双语，6 个分区（操作与反馈 / 消除与掉落 / 多人比赛 / 特殊泡泡 / 道具 / 压迫与结束），
所有 emoji 写成「名称(emoji)」以满足 `tests.test_help_contract` R4。
第一页由共享组件根据 `basic` 自动生成，所以自建分区不能再叫「基本规则」，否则页签重名。
Explain 覆盖 markup 中全部 `data-bs-explain` 键。
棋盘与道具同样支持 Explain，禁用控件仍可解释。进入 Explain 或打开 Help 会取消正在进行的拖动。
统计、队列和战报的非交互信息支持桌面悬停说明、手机轻点 3 秒浮动说明，滑动不触发提示。

### 5.7 观战

点记分板里任何一个人，中央就切成他的棋盘，他的每一发都会照样播出来。

- 每块板各自保存一份「已画在屏幕上的快照」（`painted` Map：grid / parity / shotId），
  所以来回切换不会把对方已经播过的动画重播一遍，也不会丢掉自己板上的画面。
- 切换时立刻按权威数据重绘，不补动画；之后该板的每一发都会照常播放飞行、消球与掉落。
- **追赶保护**：对手（尤其是 bot）可能在两次渲染之间打好几发，
  落后超过 `MAX_REPLAY_GAP = 2` 发时直接跳到权威棋盘，不排队补播，避免观战越看越滞后。
- 动画播放中途切人会递增回放版本；飞行逐帧和结算每一步都校验版本，快速切走再回来也不会复活旧回放。
- **坑（已修）**：`applyView` 必须用 `boardOf(next, activeId)` 读**传进来的**新状态，
  不能用读模块级 `view` 的 `activeBoard()`——`renderChrome(next)` 要到后面才把 `view` 换掉，
  用 `activeBoard()` 会拿到**上一个**状态，导致棋盘落后一帧、播出来的是上一发的球。
- 观战时 `canAct()` 为假：不能瞄准、不能发射、道具 chip 置灰（但仍显示对方的剩余次数），
  棋盘左上角出现 `👁 名字` 标签。
- **自己的结算面板不会盖住别人的棋盘**，只有全场结束时才对所有人显示。
- 回自己的板：点「← Back to my board」或直接点记分板里自己那条。

## 6. Bot 策略

策略在 `game/bubble_shooter_ai.py`，`BubbleShooterGame.bot_move` 只是转发过去
（惰性 import，避免与几何模块循环依赖）。

这是一个**评估型搜索策略**，不是随机或首个合法动作，所以 `bubble_shooter` 已登记进
`game/ai_metadata.py` 的 `STRATEGIC_AI_GAME_IDS`，Select Game 会显示 🤖 标记。
（`tests/test_ai_metadata.py` 也会强制：只要存在 `game/*_ai.py` 就必须登记。）

### 6.1 搜索

1. **枚举落点**：以 `ANGLE_STEP = 1.25°` 扫过 ±82°，每条射线用 `_trace_end` 求落点
   （不构造动画折线，省掉大量分配），再用 `_snap_cell` 吸附，按格子去重。
   这给出**所有真实可达且有支撑的落点**，通常十几个。
2. **逐一推演**：每个落点在棋盘副本上完整走一遍「落子 → 三连/爆炸 → 悬空掉落」，
   与服务端 `_apply_shot` 的顺序完全一致。
3. **取最高分**：同分保留先出现的候选，角度扫描顺序固定，全程无随机数，因此可复现。

### 6.2 评估函数

| 项 | 权重 | 意图 |
| --- | --- | --- |
| 得分 | 10/消球、25/掉落，乘连击倍率 | 掉落远贵于消球，逼 bot 去找支撑点而不是随便凑三连 |
| 清空棋盘 | +300 | 与服务端换波奖励一致 |
| 颜色减少 | +200 / 种 | 队列只发棋盘上还在的颜色，灭掉一种颜色后面每一发都更好打 |
| 逼近警戒线 | −320 / 行（最后三行内） | 活下去 |
| 残局球数 | −2 / 颗 | 持续把盘面压小 |
| 同色相邻 | +26 / 个（上限 2，仅未消除时） | 没消掉也要把泡泡堆到自己颜色旁边 |
| 下一颗相邻 | +34 / 个（上限 2，仅未消除时） | 为队列里的下一颗铺路 |
| 致命 | −1,000,000 | 硬分层：任何活下来的选择都排在送死前面 |

致命层内部仍然比较结构分，所以在一堆送死选项里它也会挑相对不亏的那个。

### 6.3 道具

- **锤子**：枚举所有已占用格评估「敲掉 → 悬空掉落」，再减 `HAMMER_COST = 150` 的出手成本，
  只有明显划算（大批掉落或救命）时才会用。典型场景是敲掉第 0 行的锚点，一次掉一整列。
- **瞄准线**对 bot 没有价值，不使用。

### 6.4 实测强度

同一批种子、同样打 200 发，与均匀随机角度的 bot 对比：

| 种子 | 策略 bot | 随机 bot |
| --- | --- | --- |
| 5 | 22165 分，197 发存活，最低行 1，剩 6 颗 | 1020 分，45 发阵亡，剩 107 颗 |
| 11 | 17090 分，197 发存活，最低行 4，剩 37 颗 | 640 分，24 发阵亡，剩 85 颗 |
| 42 | 14930 分，197 发存活，最低行 1，剩 10 颗 | 210 分，24 发阵亡，剩 94 颗 |

单步耗时约 50 ms（首步约 100 ms），`app.py` 用 `_run_bot_search` 放到线程里跑，不阻塞事件循环。

## 7. 接线清单

| 位置 | 内容 |
| --- | --- |
| `game/bubble_shooter.py` | 规则实现 |
| `game/definitions.py` | `GameDefinition`，`turn_mode="simultaneous"` |
| `game/__init__.py` | import 与导出 |
| `game/tags.py` | `"bubble_shooter": ("filler", "puzzle")` |
| `app.py` | game_config `seed` 白名单 |
| `static/games/bubble_shooter.{js,html,css}` | 前端三件套 |
| `static/game_assets.js` | `scripts` / `styles` / `panel` / `header` / `markup` |
| `static/index.html` | 三个空容器 + `#gameSelect` 静态 `<option>` + 加载器版本 |
| `static/app.js` | `renderGameState` 的 `bubble_shooter` 分支 |
| `game/dev_order.json` / `game/updated_at.json` | `python3 scripts/gen_dev_order.py` |
| `tests/test_bubble_shooter.py` | 规则、几何、多人、确定性、bot 测试 |

`#gameSelect` 的选项是 `static/index.html` 里的**静态列表**，不是从 `/api/games` 动态生成的。
只注册后端不会让游戏出现在 Select Game 里，必须手动补一条 `<option>`。

`GAME_WEIGHT` 登记为 `null`：泡泡龙是街机玩法，没有对应的 BGG 条目，
按 AGENTS.md 的 BGG 流程取不到 `averageweight`，Select Game 显示 `N/A`（2026-12-16 复查）。

## 8. 测试

`python3 -m unittest tests.test_bubble_shooter` — 101 项，覆盖：

- 几何（错位、邻居对称、边界）
- 射线（撞墙拐点、撞泡停止、不出界）与吸附（不落已占格、不悬空、全满时无解）
- 消除（三连、不足三连、异色不合并、彩虹取多数、炸弹半径）
- 掉落（断锚掉落、连成一片不掉、孤岛掉落）
- 射击（角度校验、队列消耗、连击、倍率、炸弹、天花板下压与关闭）
- 道具（锤子移除与掉落、瞄准线发放与递减、无次数报错）
- 出局（清板换波、波次上限、压线出局、出局后拒绝操作）
- **确定性**（同种子同布局同队列、不同种子不同、相同操作同分）
- **多人**（各自独立、互不影响、全员出局才结束、最高分获胜、同分并列、排名、名次视图、陌生人空板、人数上限）
- **观战**（`boards` 里含所有人的板、顶层仍是自己的板、他人板带 `last_shot` 与队列）
- **bot**（合法、可执行、只动自己的板、确定性、出局后停、长跑不崩）

`python3 -m unittest tests.test_bubble_shooter_ai` — 30 项，覆盖落点枚举（合法、有支撑、
可复现、满盘无解）、评估函数（掉落胜过纯消球、连击倍率、灭色加分、致命硬分层、
炸弹挑密集处、彩虹取邻色、静默时仍聚团）、锤子（取掉落最多的锚点、有出手成本）、
选择（动作合法且被服务端接受、确定性、绝不主动送死、无路可走时返回 None）、
以及强度回归（分数是随机 bot 的 3 倍以上、盘面压得更浅、随机 bot 会死它不会）。
- 配置校验与序列化往返

另外 `tests.test_help_contract` / `tests.test_frontend_style_assets` /
`tests.test_game_dev_order` / `tests.test_ai_metadata` / `tests.test_game_tags` 全绿，
`node --check static/games/bubble_shooter.js` 通过，
浏览器实测：真人对局 + bot 同场、边缘记分板实时更新、控制台零报错。

### 8.1 2026-11-19 UI 验收记录

- 修改文件：`static/games/bubble_shooter.html`、`static/games/bubble_shooter.css`、
  `static/games/bubble_shooter.js`、`static/game_assets.js` 的泡泡龙条目、
  `static/index.html` 的清单版本、`tests/bubble_shooter.browser.cjs` 和本设计文档。
  工作区中其他游戏及 `DEV_GUIDE.md` 的并行改动保持原样。
- Chrome 实际渲染并查看截图：320×740、390×844、1024×900、1440×1000。
  手机触控模拟另测 320×844 / 390×844，缩至 640px 高验证棋盘外正常滚动。
  无页面横向溢出，主棋盘、道具、Fire 同屏，Help / Reconnect 同行。
- `tests/bubble_shooter.browser.cjs` 通过：按需加载一次、滑杆和 0.5° 微调、键盘发射、
  请求连点锁与错误解锁、服务器轨迹飞行/反弹、命中回弹、消球/炸弹/掉落/下压、
  回放中切换观战/重开、减少动态效果、双语 Help / Explain、触摸拖出与取消、
  锤子拖动不消耗、非交互提示、八人长名字/高分结算，以及真实单人对局、道具、刷新重连。
  截图保存在忽略目录 `tmp/bubble-shooter-ui/`，浏览器零脚本异常。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names`
  通过，共 14 项。游戏脚本和浏览器测试 `node --check`、`node scripts/smoke_load.cjs bubble_shooter`
  及 `git diff --check` 通过。此次只改 UI，没有重跑游戏规则和 AI 测试。
- 通用 `tests/game_assets.browser.cjs` 在原有第 50 行首页资源断言失败：它只允许 `shared.js`，
  但 HEAD 已经同时加载 `shared_help.js` 和 `shared_effects.js`。该问题与本次改动无关，未修改通用测试。
  泡泡龙专项的首次惰性加载、只加载一次和刷新恢复检查通过。
- 按 `DEV_GUIDE.md` 落实主体突出、紧凑标题、棋盘外控件、触控取消、Help / Explain、
  英文非游戏 UI 和非商用 CSS/Web Audio 自绘素材。通用加载测试尚未全绿，不能宣称全部验收无缺口。
  未验证实体 iOS / Android、Safari / Firefox 和扬声器音效听感，音效开关及本机持久化已自动验证。
- 规则保留：这是连续无尽模式，不新增回合暂停；清板换波按既有规则即时进行，最终结算等待动画结束。
  固定棋盘不新增地图缩放，因为坐标比例必须保持一致，现有响应式尺寸覆盖目标设备宽度。

### 8.2 2026-11-21 棋盘直接操作

- 按反馈移除独立方向按钮、Fine aim 滑杆、角度读数和 Fire 按钮，删除对应样式、事件处理和 Explain 条目。
  鼠标移动瞄准、点击发射，触屏按住拖动瞄准、棋盘内松手发射、移出松手取消。
  保留棋盘键盘操作、道具、Sound / Restart、发射与碰撞动效，不改变规则。
- 手机布局不再为发射操作栏预留空间，棋盘高度预算从预留 320px 调整为 250px。
  Help 和状态提示同步改成棋盘直接操作，不再引导用户寻找发射按钮。
- 修改文件：`static/games/bubble_shooter.html`、`static/games/bubble_shooter.css`、
  `static/games/bubble_shooter.js`、`tests/bubble_shooter.browser.cjs`、本设计文档，以及
  `static/game_assets.js` 的泡泡龙资源版本和 `static/index.html` 的清单版本。
- Chrome 截图复核 320px、390px、1024px、1440px：无横向溢出，棋盘与道具同屏，Help / Reconnect 同行。
  专项浏览器检查通过：旧控制栏不在 DOM 中、鼠标悬停不发射、点击发射、双击只发一枪、
  键盘微调与发射、触屏拖动期间不发射、松手发射、拖出/取消、防误锤、观战、动效、减少动态效果、
  Help / Explain、八人结算、道具、重开、真实对局及刷新重连。页面零脚本异常。
- 14 项前端样式/Help/全局命名合约、游戏脚本与测试脚本语法检查、初始化 smoke、`git diff --check` 通过。
  游戏逻辑未改，未运行规则或 AI 测试。截图仍在忽略目录 `tmp/bubble-shooter-ui/`。
- 本次按 `DEV_GUIDE.md` 检查布局与交互，保留固定棋盘不加地图缩放、无尽模式不加回合暂停的既有取舍。
  未实测实体手机、Safari / Firefox 或音效听感，通用加载测试的既有断言问题本次未处理或复测。

## 9. 已知取舍

1. 前端镜像几何意味着服务端常量改动必须同步前端。已通过 `view.geometry` 下发降低风险，
   但步进与碰撞阈值仍是两处硬编码副本。
2. 天花板下压后整体重绘，泡泡会「跳」一行，只用 `is-shake` 缓冲，没有逐行下落补间。
3. 下压时机取决于各人打了多少发，所以打得快的人先被压。这是无尽模式的压迫设计，
   但意味着「地图完全一致」严格来说只对波次成立，对下压后的盘面不成立。
4. 为了观战，`boards` 现在会把所有人的棋盘全量下发给每个观看者。
   8 人满房时单个 view 的载荷明显变大（每块板 166 格 + 最后一发的折线）。
   本地/局域网对局没问题，如果将来要撑更大的房间，应该改成「按需拉取正在看的那块板」。
5. 观战是**全量棋盘**而不是只给分数，所以客户端其实能渲染所有人的小地图。
   目前 UI 只在你点击时切换中央大板，没有做多盘同屏。
5. 比赛长度由撑得最久的人决定，没有时间或波数上限；房间人少时可能拖得比较长。
6. **难度没有爬升**：波数上限是 7 行、颜色数固定、天花板按固定间隔下压，
   所以足够强的玩家（或 bot）可以无限farm下去——实测策略 bot 打 200 发仍在第 1–2 波且盘面只剩几颗。
   这意味着「全员出局才结算」在有强 bot 的房间里可能永远不触发。
   要修的话应该在 `_new_wave` 里随波数提高颜色数或加快下压，但那是玩法改动，没有擅自做。
