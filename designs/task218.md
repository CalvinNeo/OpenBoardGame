# Task 218: HEAT: Pedal to the Metal（热力狂飙）

## 目标与范围

- 实现《HEAT: Pedal to the Metal》基础规则的单场快速比赛（quick race），1–6 人，支持机器人。
- 未实现（高级规则与扩展）：Championship 锦标赛、Legends 传奇车手、Garage 升级（除 3 张起始升级牌）、赞助商、事件、天气与路况，以及 Tunnel Vision / Heavy Rain / Rocky Roads 扩展。

## 规则实现

### 开局

- 每位玩家：12 张基础牌（1–4 各 3 张）、0 与 5 起始升级牌各 1 张、3 张 Stress、1 张额外 Heat，洗混成牌库。引擎放 6 张 Heat，起始一挡，抽 7 张手牌。
- 发车格：随机决定顺序，按赛道 `grid` 依次摆放，1 号位在赛车线一侧。USA / Great Britain / Italy 的发车格在终点线之前，France 在终点线之后（依据棋盘扫描图核对）。
- 公共 Stress 储备为 37 − 3 × 人数。

### 每轮流程

1. 同时规划（`phase=plan`）：换挡（保持、±1 免费、±2 支付 1 Heat），出牌（张数等于挡位，Heat 不可出）。可先弃牌，见下。
2. 全部提交后按名次逐辆结算（`phase=react` / `slipstream`）。名次按剩余格数升序，同格时赛车线车位在前。
3. 单车结算：翻牌与移动（每张 Stress 从牌堆顶翻到出现基础牌为止）→ Adrenaline（最后一辆，开局 5 辆以上为最后两辆）→ Cooldown / Boost / Adrenaline 移动 → Slipstream → 弯道检查与打滑 → 出牌区进弃牌堆，手牌补至 7 张。
4. 全部车辆结算完进入 `round_over` 暂停，全员点击 Next Round 才开始下一轮。
5. 冲线车辆在轮末移出赛道并按冲线距离排名。全部完赛进入 `final_review`，全员确认后 `game_over`。

### 关键规则细节

- 支付 Heat 一律从引擎移入弃牌堆。Cooldown 把手牌里的 Heat 送回引擎（一挡 3 张、二挡 1 张，Adrenaline 再加 1 张）。
- Boost：支付 1 Heat，翻牌直到出现基础牌，其数值计入速度并移动同样格数。
- 弯道：本轮越过弯道线就要用总速度与限速比较，每超出 1 点支付 1 Heat。引擎不足则打滑：付光引擎里的 Heat，回到造成打滑的弯道线之前第一个空位，降到一挡，按挡位拿 1 或 2 张 Stress。
- Slipstream：停在其他车旁边或正后方时可前进 2 格，不增加速度，不能用于冲线，也不能在冲线后使用。
- 手牌拥堵：可出的牌不足挡位时全部打出并用 Heat 补足，本轮不移动，降到一挡。
- 弃牌：规则里在第 8 步（补牌之前）。实现为下一轮规划阶段开始时弃牌并立即补牌，结果等价。刚补到的牌本轮不可弃，Stress 与 Heat 永远不可弃。
- 阻挡：要停的格子两个车位都被占时退到后面第一个空位。被堵回终点线前的车不算完赛。
- 冲线之后的弯道不检查限速。Boost 与 Adrenaline 仍可移动，冲线距离计入排名。

### 实现上的取舍

- React 顺序固定为 Cooldown → Boost → Adrenaline → Slipstream。规则允许任意顺序，固定顺序不影响弯道检查。
- 如果 React 移动之后才出现 Slipstream 而玩家没有预先勾选，则追加一次 Slipstream 询问。
- 只要越过弯道线就计入检查，即使随后被阻挡推回线前。

## 数据

- `game/assets/heat/tracks.json`：四条赛道。USA 69 格 2 圈 4 弯，France 60 格 2 圈 5 弯，Great Britain 63 格 2 圈 5 弯，Italy 54 格 1 圈 3 弯。包含每格赛车线一侧、弯道线位置与限速、发车格、格线几何（2000px 参考坐标）。
- 来源：开源 companion `cchaglund/heat-legends` 的赛道格线标注（`tracks/*.json`）。我逐条对照棋盘扫描图核验了弯道限速牌、圈数、格数、Heat 6 / Stress 3 以及发车格位置。
- 赛车线（Race Line）：规则是“优先停在最靠近赛车线的车位”，棋盘上的赛车线是那条贯穿赛道的虚线。第三方标注里的“赛车线一侧”经目视核对多处有误，已弃用。现在每格的一侧由扫描图实测得出：在格内取多条横截线，找两侧都是柏油的最长白色段（虚线），取支持数最多的一簇，再沿赛道做加权平滑。虚线贴近中线的格子（占多数）一侧判定仍可能与实体版有出入。
- 几何通过 `/static/heat/tracks.json` 提供给前端（`app.py` 把 `game/assets/heat` 挂载为静态目录）。

## 机器人

- `game/heat.py` 内置 `bot_move`。规划阶段枚举可达挡位与手牌组合，按“预计前进格数 − 1.3 × Heat 支出 − 打滑惩罚（期望值与 Stress 最坏情况）+ Cooldown 价值 − 保留高牌偏好”打分。
- 反应阶段：引擎不超过 4 且手牌有 Heat 时 Cooldown。所有翻牌结果都不打滑且引擎有余量时 Boost。Adrenaline 与 Slipstream 只在不打滑时使用。
- 已在 `game/ai_metadata.py` 标记为策略 AI，Select Game 显示 🤖。

## 前端

- 文件：`static/games/heat.html`、`heat.js`、`heat.css`。面板标题“🏎️ 热力狂飙 · HEAT”。
- 赛道 SVG：由格线几何生成每格四边形与两个车位，绘制分隔线、赛车线（虚线）、弯道线与限速牌、终点线、发车格编号、车辆（颜色加形状）以及规划预览（落点虚影、会打滑的弯道牌变红）。
- 赛道视觉（2026-12-06 优化）：草地条纹与暗角画在容器上，赛道带投影和柏油渐变，弯道线前四格标为黄色刹车区，弯道线是红白路肩，终点线是双排格子旗，起点后有行驶方向箭头，限速牌带投影，我前方的下一个弯道有金色光圈，车辆带投影、我的车有脉冲光圈。规划时显示行驶路径和落点，点击任意格子提示它离下一个弯道还有几步。
- 操作区（dock）：规划（挡位、手牌、弃牌模式、预览、提交）、反应（Boost / Adrenaline / Cooldown / Slipstream）、轮末结算与 Next Round、终局排名与确认。手机端为底部面板，可收起。
- 车手列表（名次、圈数、挡位、引擎 Heat、手牌数、状态）、可折叠的 Race log、悬停与点击提示、Help（四个章节，顶部 tab，中英切换）、Explain。
- 开局配置（赛道、圈数）放在 Room Control 的 `heatConfigBox`，通过 `window.getHeatConfig()` 随 Start 提交。

## 接线

- `game/definitions.py`、`game/__init__.py`：注册。
- `game/tags.py`：`("filler", "push_your_luck")`。
- `game/ai_metadata.py`：策略 AI 标记。
- `game/dev_order.json`、`game/updated_at.json`：`python scripts/gen_dev_order.py`。
- `scripts/bgg_weight_scrape.py` 与 `static/room.js` 的 `GAME_WEIGHT`：BGG 366013，averageweight 2.2002，记为 2.20。
- `static/game_assets.js`（条目与版本）、`static/index.html`（`heatHeaderActions` / `heatPanel` / `heatConfigBox` 与脚本版本）、`static/games/shared.js`（Start 配置）、`static/app.js`（`renderHeatGameState` 分发）、`app.py`（静态挂载，`room:state` 隐藏 seed）。

## 已知限制

- 实体 iOS / Android 与 Windows 字体未实测。
- 浏览器验收需要 Playwright 与 Chrome，`HEAT_TRACK` 可切换赛道。
- 赛道格线来自第三方标注，赛车线一侧为图像实测，个别格子仍可能与实体版有出入。

## 测试与验收

- `tests/test_heat.py`：30 项规则测试，覆盖开局牌组与发车格、换挡与 Heat 支付、规划校验、手牌拥堵、Stress 翻牌、弯道支付、打滑、Boost 与 Cooldown、Adrenaline、Slipstream、阻挡、弃牌限制、结算顺序与轮末暂停、完赛排名、视图隐私、序列化、Heat 牌守恒、机器人整局。
- 2026-12-06 修复：支付 Heat 时引擎的 Heat 牌此前只减计数、没有进入弃牌堆，引擎因此无法通过牌库循环回充。现在支付的 Heat 牌会进入弃牌堆，并新增守恒测试（引擎加各牌堆的 Heat 牌恒为 7）。翻牌也加了上限，牌库与弃牌堆里没有基础牌时不再死循环。
- `tests/test_heat_integration.py`：2 项房间集成，覆盖目录条目、动作、隐私、过期重放、机器人完赛。
- 机器人整局回归：4 赛道 × 1–6 人 × 4 种子共 96 局全部完赛。
- `tests/heat.browser.cjs`：Chrome 无头浏览器验收，四条赛道各跑一遍，覆盖 320 / 390 / 1024 / 1440 四档宽度。检查项包括无整页与面板横向溢出、无内容裁切、手牌无重叠、棋盘与状态栏 / 车手列表 / 操作区互不遮挡、标题栏 Help 与 Reconnect 同行、Explain 可见、Help 中英切换与 Esc、Explain 点击只解释不触发、悬停与点击提示、点空白与 Esc 取消选牌、弃牌补牌、手机操作区收起、轮末暂停（未点 Next Round 前轮次不变）、与机器人跑完整局、终局确认。截图在 `tmp/heat-acceptance/<track>/`。
- 前端契约：`tests.test_frontend_style_assets`、`tests.test_help_contract`、`tests.test_frontend_script_names`、`tests.test_game_picker_contract` 共 31 项通过。
- 2026-12-06 验收记录：上述检查全部通过。Heat 牌修复和赛道 UI 优化之后，四条赛道的浏览器验收与全部规则测试重新跑过。`tests.test_game_names` 与 `tests.test_game_tags` 的失败来自并行会话的 `dnup`（缺中文名与标签）和仓库既有的 `marrakech`（缺标签），与 heat 无关，未作无关修复。
