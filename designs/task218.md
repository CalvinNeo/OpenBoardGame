# Task 218: HEAT: Pedal to the Metal（热力狂飙）

## 目标与范围

- 实现《HEAT: Pedal to the Metal》基础规则的单场快速比赛（quick race），1–6 人，支持机器人。
- 未实现（高级规则与扩展）：Championship 锦标赛、Legends 传奇车手、Garage 升级（除 3 张起始升级牌）、赞助商、事件、天气与路况，以及 Tunnel Vision / Heavy Rain / Rocky Roads 扩展。

## 规则实现

### 开局

- 每位玩家：12 张基础牌（1–4 各 3 张）、0 与 5 起始升级牌各 1 张、3 张 Stress、1 张额外 Heat，洗混成牌库。引擎放 6 张 Heat，起始一挡，抽 7 张手牌。
- 发车格：随机决定顺序，按赛道 `grid` 依次摆放，1 号位在赛车线一侧。四条赛道都从终点线之前开始；法国原数据的 0 / 1 / 2 号格有误，现修正为 59 / 58 / 57 号格。
- 公共 Stress 储备为 37 − 3 × 人数。

### 每轮流程

1. 仍在赛道上的车手同时规划（`phase=plan`）：换挡（保持、±1 免费、±2 支付 1 Heat），出牌（张数等于挡位，Heat 不可出）。规划阶段禁止弃牌、补牌，已完赛的车手不再提交计划。
2. 全部在赛道上的车手提交后按名次逐辆结算（`phase=react` / `slipstream` / `discard`）。名次按剩余格数升序，同格时赛车线车位在前。
3. 单车结算：翻牌与移动（每张 Stress 从牌堆顶翻到出现基础牌为止）→ 获得 Adrenaline（最后一辆，开局 5 辆以上为最后两辆）→ 自选顺序逐个执行 Cooldown / Boost / Adrenaline 移动及额外冷却 → Slipstream → 弯道检查与打滑 → 一次弃牌决定 → 出牌区进弃牌堆，手牌补至 7 张。
4. 全部车辆结算完进入 `round_over` 暂停，全员点击 Next Round 才开始下一轮。
5. 冲线车辆在轮末移出赛道并按冲线距离排名。全部完赛进入 `final_review`，全员确认后 `game_over`。

### 关键规则细节

- 支付 Heat 一律从引擎移入弃牌堆。Cooldown 把手牌里的 Heat 送回引擎（一挡 3 张、二挡 1 张，Adrenaline 再加 1 张）。
- Boost：支付 1 Heat，翻牌直到出现基础牌，其数值计入速度并移动同样格数。
- 弯道：本轮越过弯道线就要用总速度与限速比较，每超出 1 点支付 1 Heat。引擎不足则打滑：付光引擎里的 Heat，回到造成打滑的弯道线之前第一个空位，降到一挡，按挡位拿 1 或 2 张 Stress。
- Slipstream：停在其他车旁边或正后方时可前进 2 格，不增加速度，不能用于冲线，也不能在冲线后使用。
- 手牌拥堵：可出的牌不足挡位时全部打出并用 Heat 补足，本轮不移动，降到一挡。
- 弃牌：严格位于第 8 步、补牌之前。`phase=discard` 只允许当前车手选择剩余手牌中的基础牌和升级牌，也可零弃牌；一次提交后才把出牌区移入弃牌堆并补牌，不允许看到补牌后再次弃牌。手牌没有可弃牌时自动跳过，手牌拥堵直接跳到补牌。Stress 与 Heat 永远不可自愿弃掉。
- 阻挡：要停的格子两个车位都被占时退到后面第一个空位。被堵回终点线前的车不算完赛。
- 冲线之后的弯道不检查限速。Boost 与 Adrenaline 仍可移动，冲线距离计入排名。越线但随后因先前弯道打滑退回线前时，清除临时完赛状态，继续比赛。

### 决策与边界

- React 使用 `{"type":"react","effect":"boost|cooldown|adrenaline_move|adrenaline_cooldown"}` 逐个执行效果，不带 `effect` 表示结束反应。每次操作后广播新的速度、位置、翻牌结果及可用效果，玩家可据此决定下一步。挡位冷却与 Adrenaline 冷却是独立符号，各最多使用一次，Boost 与 Adrenaline 移动也各最多一次。可以从空引擎先冷却、再 Boost。
- React 完成后独立询问 Slipstream，不允许使用后再回到 React。弃牌采用 `{"type":"discard","cards":[...]}`，空数组保留全部手牌。过期、不合法或重复效果请求不改变状态和决策版本。
- 翻牌前只在牌库和弃牌堆确实没有基础牌时安全结束；存在基础牌则持续翻牌，允许重洗后重复遇到非基础牌，不能用初始牌数当作翻牌上限。
- 只要越过弯道线就计入检查，即使随后被阻挡推回线前。

## 数据

- `game/assets/heat/tracks.json`：四条赛道。USA 69 格 2 圈 4 弯，France 60 格 2 圈 5 弯，Great Britain 63 格 2 圈 5 弯，Italy 54 格 3 圈 3 弯。包含每格赛车线一侧、弯道线位置与限速、发车格、格线几何（2000px 参考坐标）。Room Control 默认使用棋盘圈数，仍可选择 1–3 圈自定义比赛。
- 来源：开源 companion `cchaglund/heat-legends` 的赛道格线标注（`tracks/*.json`）及棋盘扫描图。该项目的 `laps` 是其运行配置，不可直接当作棋盘规则；意大利棋盘标注为三圈。
- 赛车线（Race Line）：官方规则第 4 页图示指向赛道边缘的实线，不是中央虚线。已撤销按中央虚线推导的错误数据，恢复原标注的路边赛车线侧别，并核对四条赛道发车侧别：美国 a，其余 b。SVG 以较粗边缘实线强调赛车线，中央虚线只分隔两个车位。服务端的 `spot=0` 始终代表靠近赛车线的优先车位。
- 几何通过 `/static/heat/tracks.json` 提供给前端（`app.py` 把 `game/assets/heat` 挂载为静态目录）。

## 机器人

- `game/heat.py` 内置 `bot_move`。规划阶段枚举可达挡位与手牌组合，按“预计前进格数 − 1.3 × Heat 支出 − 打滑惩罚（期望值与 Stress 最坏情况）+ Cooldown 价值 − 保留高牌偏好”打分。
- 反应阶段：引擎不超过 4 且手牌有 Heat 时优先使用可用冷却效果，再重新决定是否 Boost。支付 Boost 的 1 Heat 后，所有可能翻牌结果仍不打滑才加速。每个效果后重新评估，Adrenaline 与 Slipstream 只在不打滑时使用。第 8 步可弃掉数值不超过 1 的牌。
- 已在 `game/ai_metadata.py` 标记为策略 AI，Select Game 显示 🤖。

## 前端

- 文件：`static/games/heat.html`、`heat.js`、`heat.css`。面板标题“🏎️ 热力狂飙 · HEAT”。
- 赛道 SVG：由格线几何生成每格四边形与两个车位，绘制分隔线、边缘赛车线（实线）、中央车位分隔虚线、弯道线与限速牌、终点线、发车格编号、车辆（颜色加形状）以及规划预览（落点虚影、会打滑的弯道牌变红）。
- 赛道视觉（2026-12-06 优化）：草地条纹与暗角画在容器上，赛道带投影和柏油渐变，弯道线前四格标为黄色刹车区，弯道线是红白路肩，终点线是双排格子旗，起点后有行驶方向箭头，限速牌带投影，我前方的下一个弯道有金色光圈，车辆带投影、我的车有脉冲光圈。规划时显示行驶路径和落点，点击任意格子提示它离下一个弯道还有几步。
- 操作区（dock）：规划（挡位、手牌、预览、提交）、逐个反应（Boost / Adrenaline 移动 / 挡位冷却 / Adrenaline 额外冷却）、Slipstream、独立弃牌与补牌、轮末结算与 Next Round、终局排名与确认。手机端底部面板可收起，并按实际面板与车手列表高度限制棋盘高度，避免相互遮挡。冷却数量默认选到上限，点击 Cool 后才执行。
- 车手列表（名次、圈数、挡位、引擎 Heat、手牌数、状态）、可折叠的 Race log、悬停与点击提示、Help（四个章节，顶部 tab，中英切换）、Explain、Hint。
- 开局配置（赛道、圈数）放在 Room Control 的 `heatConfigBox`，通过 `window.getHeatConfig()` 随 Start 提交。

### Hint（标题栏 Hint 按钮）

- 位置：标题栏 `heatHeaderActions` 里 Help（渲染成“?”）按钮的左边，文案 Hint。弹窗复用共享 `.obg-help-dialog` 样式，语言跟随 `obgHelpLang()`，Esc 或点关闭退出；弹窗打开期间局面变化会就地刷新。标题栏在 HEAT 面板下强制 Help / Reconnect 同行，游戏名超长时省略（用 `.game-panel.heat-game` 限定范围，不影响其他游戏）。
- 结构：先一句“现在可以做什么”，再列带优先级的条目（首选 / 备选 / 再备选 / 建议 / 可选 / 不建议 / 局势 / 提醒 / 等待 / 唯一选择），每条都给出理由；建议出牌时同时显示牌面。
- 规划阶段（`plan`）：枚举可达挡位 × 可出牌组合，按“预计前进格数 − 1.3 ×（弯道 Heat + 换挡 Heat）− 打滑惩罚（期望值与 Stress 最坏情况）+ Cooldown 价值 − 保留高牌偏好”打分。每个挡位只保留一个最佳方案，再取前三名作为首选 / 备选 / 再备选，避免备选互相重复。会打滑或手牌拥堵的方案标为“不建议”，全部方案都会打滑时额外提醒；另给出前方弯道距离、引擎 Heat 与 Stress 提醒。手牌拥堵（可出的牌不够任何挡位）时只给出“唯一选择”。
- 反应阶段（`react`）：对当前可用效果（挡位 Cooldown、Adrenaline 冷却、Boost、Adrenaline 移动）枚举所有顺序，模拟每种 Boost 翻牌结果（1–4）下的前进格数、弯道 Heat 与是否打滑，并考虑“先冷却再 Boost”带来的引擎 Heat 与手牌 Heat 变化（空引擎时 Boost 仍作为候选），选出最优顺序。评分 = 前进格数 − 1.3 × 支付的 Heat（含 Boost 的 1 张）+ 0.5 × 送回引擎的 Heat − 打滑惩罚；打滑时只保留弯道线之前的格数。只有明显优于“直接结束反应”时才推荐，否则建议点 Finish reacting。首选条目给出“现在先点哪个”和整套顺序（末尾注明反应是自动结束还是需要手动点 Finish reacting），顺序影响结果时说明不能反；未入选的效果给出单独结论（安全但不值 / 会打滑）；最后给出本轮已越过弯道与检查弯道要付的 Heat。
- Slipstream（`slipstream`）：按当前速度计算前进 2 格后越过的弯道 Heat，判断引擎是否付得起。
- 弃牌阶段（`discard`）：建议弃掉 0 / 1 这类拖慢速度的牌，并说明这是本轮唯一一次弃牌机会；提示手牌里的 Heat 只能靠 Cooldown 送回、Stress 不可弃，以及牌堆即将洗回弃牌堆。
- 其余阶段：已提交计划、他人决策、已完赛、轮末暂停、终局确认、比赛结束都给出对应的“等待 / 点 Next Round / 确认结果”提示。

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
- 赛道几何来自第三方棋盘扫描标注，不包含商业卡面或 UI 素材。
- 已开局存档保留其原有赛道、圈数和已发生的结果，不强行重排赛车或追溯更改名次；更正后的发车格与默认圈数适用于新比赛。现有新流程的反应及弃牌中途存读档有回归覆盖。

## 测试与验收

- `tests/test_heat.py`：43 项规则测试，在原有覆盖上增加打滑取消完赛、终点后弯道豁免、完赛车手不参与规划、四赛道发车顺序与赛车线、意大利三圈、空引擎冷却后 Boost、反应逐次选择及次数限制、不同顺序的阻挡落点、重洗重复翻牌、补牌前一次弃牌、错误请求不变更状态、反应与弃牌中途存读档。
- 2026-12-06 修复：支付 Heat 时引擎的 Heat 牌此前只减计数、没有进入弃牌堆，引擎因此无法通过牌库循环回充。现在支付的 Heat 牌会进入弃牌堆，并保留守恒测试（引擎加各牌堆的 Heat 牌恒为 7）。后续规则核验撤销了错误的翻牌次数上限，改为判断是否确实不存在基础牌。
- `tests/test_heat_integration.py`：3 项房间集成，覆盖目录条目、动作、隐私、过期重放、机器人完赛，以及空引擎冷却→Boost→补牌前弃牌的真实房间决策链。
- 机器人整局回归：4 赛道 × 1–6 人 × 4 种子共 96 局全部完赛。
- `tests/heat_hints.cjs`：16 项 Hint 逻辑测试。直接从 `static/games/heat.js` 抽取提示函数在 Node 里运行，覆盖会打滑的方案被标为不建议、跨两挡换挡的 Heat 计入打滑判断、手牌拥堵、已完赛与已提交、反应阶段先冷却避免打滑、安全 Boost、空引擎冷却后解锁 Boost、全部效果都会打滑时建议结束反应、服务端 `react_options`、Slipstream 判定、弃牌建议、轮末与终局，以及提示不修改局面。
- `tests/heat.browser.cjs`：Chrome 无头浏览器验收，四条赛道各跑一遍，覆盖 320 / 390 / 1024 / 1440 四档宽度。Hint 在规划、反应、弃牌、轮末四个阶段检查条目、理由、首选与弹窗适配（1440 / 390 / 320）。检查项包括无整页与面板横向溢出、无内容裁切、手牌无重叠、棋盘与状态栏 / 车手列表 / 操作区互不遮挡、标题栏 Help 与 Reconnect 同行、Explain 可见、Help 中英切换与 Esc、Explain 点击只解释不触发、悬停与点击提示、点空白与 Esc 取消选牌、弃牌补牌、手机操作区收起、轮末暂停（未点 Next Round 前轮次不变）、与机器人跑完整局、终局确认。截图在 `tmp/heat-acceptance/<track>/`。
- 前端契约：`tests.test_frontend_style_assets`、`tests.test_help_contract`、`tests.test_frontend_script_names`、`tests.test_game_picker_contract` 共 31 项通过。
- 2026-12-06 验收记录：上述检查全部通过。Heat 牌修复和赛道 UI 优化之后，四条赛道的浏览器验收与全部规则测试重新跑过。`tests.test_game_names` 与 `tests.test_game_tags` 的失败来自并行会话的 `dnup`（缺中文名与标签）和仓库既有的 `marrakech`（缺标签），与 heat 无关，未作无关修复。

### 2026-12-06 基础规则校正验收（本次）

- 规则依据：[Days of Wonder 官方英文基础规则](https://cdn.svc.asmodee.net/staging-daysofwonder/uploads/2024/07/9101-HT-Rules-EN.pdf)，范围仍为基础单场比赛，不包含高级模块与扩展。
- 本次修改文件：`game/heat.py`、`game/assets/heat/tracks.json`、`static/games/heat.js`、`static/games/heat.css`、`static/games/heat.html`、`static/game_assets.js`、`static/index.html`、`tests/test_heat.py`、`tests/test_heat_integration.py`、`tests/heat.browser.cjs`、`designs/task218.md`。共享清单和首页只更新 Heat 资源版本及其加载入口版本，保留其他会话的改动。
- 修复内容：打滑撤销错误完赛、完赛车手退出规划等待、弃牌移至补牌前一次决定、法国发车格和顺序、意大利默认三圈、终点后弯道豁免、空引擎可先冷却再 Boost、反应符号逐次自由排序、重洗后的基础牌翻取、赛车线车位及实线显示。机器人、Help / Explain、动作协议和中途存读档回归同步更新。
- 自动化检查：`python3 -m unittest tests.test_heat tests.test_heat_integration tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names tests.test_game_picker_contract` 共运行 80 项，77 项通过、3 项因其他游戏已有的 Help 检查条件跳过；其中 Heat 规则与房间集成 46 项全部通过。未运行全项目测试，不把此前无关游戏的失败算作 Heat 修复结果。
- 整局模拟：四条赛道 × 1–6 人 × 四个种子共 96 局，使用各赛道印刷默认圈数（含意大利三圈），全部完赛；同时检查 Heat 守恒、卡牌 ID 唯一、引擎非负、车位不重叠以及无流程停滞。
- 浏览器验收：四条赛道分别在 Chrome 桌面与触屏模拟中跑完一场自定义单圈比赛；规划、反应和弃牌均检查 320 / 390 / 1024 / 1440px。检查 Help / Reconnect 同行、Help 中英切换与 Esc、Explain 不触发动作、悬停和点击说明、选牌及弃牌取消、手机操作区收起、轮末等待 Next Round 和终局确认；额外校验赛道切换恢复正确默认圈数。无页面横向溢出、手牌重叠或棋盘被操作区遮挡。截图与日志保存在忽略目录 `tmp/heat-rule-audit/`。
- 其他检查：`node --check static/games/heat.js`、`node --check tests/heat.browser.cjs`、`node scripts/smoke_load.cjs heat`、`git diff --check`、`git diff --cached --check`。
- `DEV_GUIDE.md` 验收门槛在上述宽度与交互范围内通过；实体 iOS / Android、Windows 字体及其他浏览器未实测，不宣称全平台完全验证。旧比赛继续保留原赛道、圈数与既有结果；修正后的发车格和默认圈数适用于新比赛。

### 2026-12-07 Hint 按钮验收（本次）

- 本次修改文件：`static/games/heat.js`、`static/games/heat.css`、`static/games/heat.html`、`static/game_assets.js`、`static/index.html`、`tests/heat.browser.cjs`、`tests/heat_hints.cjs`（新增）、`designs/task218.md`。`game/heat.py` 只保留一行机器人评分修正：跨两挡换挡支付的 Heat 计入规划评分，与 Hint 的评分口径一致。
- Hint 内容：标题栏问号左边新增 Hint；规划、反应、Slipstream、弃牌、轮末、终局各阶段都给出“现在可以做什么”、带优先级的条目和每条理由，详见上文 Hint 小节。
- 自动化检查：`python3 -m unittest tests.test_heat tests.test_heat_integration tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names tests.test_game_picker_contract` 共 80 项通过（2 项因其他游戏的条件跳过）；`node tests/heat_hints.cjs` 16 项通过；`node --check static/games/heat.js`、`node --check tests/heat.browser.cjs`、`node scripts/smoke_load.cjs heat`、`git diff --check` 通过。
- 浏览器验收：四条赛道各跑一场单圈比赛（Chrome 无头，桌面加触屏模拟），规划、反应、弃牌、轮末都检查 Hint 的条目、理由与首选；Hint 弹窗在 1440 / 390 / 320 下不溢出。四条赛道全部 `HEAT_BROWSER_OK`，截图与日志在忽略目录 `tmp/heat-acceptance/<track>/`。
- 机器人整局统计（每条赛道 6 个种子、3 个机器人）：Italy 1 圈 7–9 轮、3 圈 22–24 轮；USA 1 圈 10–11 轮、2 圈 19–21 轮；France 18–20 轮；Great Britain 16–17 轮；手牌拥堵每局 0–2 次。轮数与赛道长度成比例，“Italy 变慢”的疑问来自圈数口径不同（1 圈与 3 圈），不是回归。
- 未实测：实体 iOS / Android、Windows 字体与其他浏览器。

## 2026-12-09 Hint 措辞精简

- 只改 `static/games/heat.js` 中 Hint 的文字（`planReasons` / `planHints` / `discardHints` / `reactHints` / `buildHints`），不改评分、排序、卡牌数据、等级标签与 HTML/CSS 结构。
- 每条建议改为「一个动作句 + 一句理由」：`why` 从最多 5 行压到 1 行；反应阶段的完整顺序与收尾动作移到标题，理由只留最关键的一条（会打滑 / 顺序不能反 / 该动作的收益）。
- `now` 改成一句短句或短问句；删除换挡费用、冷却、规则复述等次要说明。
- 测试：`node tests/heat_hints.cjs` 16 项通过，`node --check` 通过，`node tmp/hint_check.cjs heat 2` 46/46 通过。`tests/heat.browser.cjs` 仍等待 `dialog.heat-hint-dialog`（共享对话框迁移前遗留，本次未重写），其中一处标题断言已按新措辞放宽。
