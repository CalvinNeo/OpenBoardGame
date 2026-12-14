# Task 225: 赌狗的游戏 / A Gambler's Game

## 范围与依据

- 游戏 ID：`gamblers_game`，2–5 人，回合制（`turn_mode="turn"`），墨鱼工作室（MOYO GAMES STUDIO）出品的扑克盒桌游系列第三季第 13 款。
- 资料页：https://qiandao.com/spu?id=878204105959453075
- 众筹页（组件清单与规则简述）：https://zhongchou.modian.com/item/146787
- 官方玩法攻略视频（墨鱼游戏工作室，B 站 BV15H37zHEMD）：整段字幕逐句核对流程。
- 官方规则书：开箱视频（BV1wFkXzGESk）中的规则书高清特写，7 页逐页核对。
- 本实现只做基础版，不含任何扩展或变体。

## 规则与状态

### 配件

- 股票波动卡牌 × 4 张（红、蓝、绿、黄），每张双面：低面 5 / 6 / 7 / 8，高面 7 / 8 / 9 / 10。四张正反面数值均由视频逐张核对。
- 股票卡牌 × 48 张，每张印 1–4 枚贴纸，可能同色也可能混色，部分带翻转符号。
- 赌注标记（红色心形）× 15 枚。
- $1（蓝色标记）× 20 枚、$5（黄色标记）× 20 枚。

### 开局

- 每人 3 枚赌注标记。2–3 人时波动卡低面朝上，4–5 人时高面朝上。
- 首轮由座位 0 开始，顺时针行动（规则书原文是“由最近玩过炸金花的玩家开始第一轮”，属于玩笑式写法）。

### 每轮开始

- 每位玩家押 1 枚赌注标记进底池。
- 每位玩家发 1 张股票卡作手牌，称为“底仓”。
- 暗置与玩家人数相同的股票卡到场上，称为“黑天鹅事件”。

### 回合行动

- 增持股票：从牌堆摸 1 张股票卡进市场，然后检查是否触发股票崩盘。
  - 安全行情：交由下一位玩家继续行动。
  - 危险行情：必须打出底仓手牌，抵扣掉市场中对应的股票。
    - 抵扣后恢复安全：翻开 1 张黑天鹅事件加入市场。仍然安全则成功撤退并结算收益；变为危险行情则失败。
    - 抵扣后仍是危险行情：失败。
- 抛售股票：翻开 1 张黑天鹅事件加入市场，然后检查崩盘。
  - 安全行情：成功撤退并结算收益。
  - 危险行情：打出底仓手牌，抵扣后安全则成功撤退，仍危险则失败。
- 本轮最后一名玩家抛售时，需要把剩余黑天鹅事件全部翻开。

### 崩盘判定

- 某颜色在市场中的股票（贴纸）数超过该颜色波动卡数值，视为该颜色崩盘。
- 只有 < 2 只崩盘是安全行情，≥ 2 只崩盘是危险行情。
- 底仓手牌和黑天鹅事件上的翻转符号不会触发，只有从牌堆摸进市场的卡牌会触发翻转符号，把对应颜色波动卡翻面。
- 波动卡翻面后保持到下一轮。

### 收益

- 成功撤退后立刻结算，其他玩家继续本轮。
- 初始收益 = 市场股票卡牌张数 ÷ 剩余人数（向下取整，剩余人数包含正在结算的玩家）。
- 底仓收益：底仓手牌未使用则兑换 $1。
- 赌注收益：有人离场后可以选择“加倍押注”，在行动回合额外押 1 或 2 枚赌注标记并继续增持；成功撤退时倍数为 ×2 或 ×3，否则 ×1。
- 本轮最终收益 =（初始收益 + 底仓收益）×（赌注收益）。
- 结算后拿回自己本轮的赌注标记，并从市场移除与初始收益相同张数的股票卡（由该玩家选择）。
- 失败：失去本轮赌注，弃掉底仓手牌和这次翻出的黑天鹅事件，市场恢复到行动前的状态。

### 轮次与终局

- 所有人撤退或失败后本轮结束。
- 最后成功撤退的玩家获得场上所有赌注标记；场上存留的赌注标记会留到下一轮。
- 每一轮首个离场的玩家成为下一轮起始玩家。
- 有人失去全部赌注标记时，本轮为最后一轮。
- 终局每剩余 1 枚赌注标记兑换 $3，最终钱多者获胜，相同则共享胜利。

## 卡牌数据

- `game/assets/gamblers_game/cards.json` 的 `volatility` 已逐张核对。
- `cards` 当前是**推定牌组**（`deck_verified: false`）。48 张股票卡的具体贴纸构成在公开资料中查不到，只能确认：同色卡存在 1/2/3 枚贴纸，单卡最多 4 枚贴纸，存在双色与三色混搭卡，部分卡带翻转符号。
- 推定构造：每种颜色 6 张同色卡（1/1/2/3/3/4 枚），6 种颜色组合各 2 张双色卡（各 1 枚），4 种三色组合各 3 张三色卡（各 1 枚），共 48 张、每种颜色 29 枚贴纸；每种颜色 2 张带翻转符号。用户提供实际清单后应整体替换 `cards` 并把 `deck_verified` 改为 `true`。

## 实现取舍（规则书未明确）

1. 加倍押注每轮每人只能选一次，额外押注后必须增持。
2. “有玩家离场”按本轮已有玩家离开（成功撤退或失败）计算。
3. 翻转符号一旦触发就保留，即使该行动最终失败也不回滚波动卡。
4. 牌堆用尽时把弃牌堆洗回牌堆。
5. 底仓抵扣按贴纸数从市场对应颜色计数中扣除，底仓卡牌本身不进市场，用完即弃。
6. 初始收益按市场卡牌张数计算，崩盘按贴纸数计算，两者口径不同。
7. 底池在有人成功撤退时归本轮最后一名成功撤退者；无人成功撤退则留到下一轮。

## AI 设计

- `game/gamblers_game_ai.py`（约 170 行）是启发式策略，已登记到 `STRATEGIC_AI_GAME_IDS`。
- 只使用公开信息：市场、波动卡、底池、各玩家赌注与状态，以及“牌组里还剩哪些卡”这一可推信息（把牌堆、黑天鹅事件和其他玩家底仓合并后按 id 排序，不读取牌堆顺序）。
- 用蒙特卡洛抽样（60 次）估计增持与抛售的失败概率和期望收益，再按风险上限与目标收益决定：剩余 1 人时抛售；失败概率高于上限或当前收益已达标时抛售；否则增持。
- 加倍押注只在失败概率很低且赌注充裕时使用。
- 移除市场卡牌时优先移除最接近崩盘颜色的贴纸。
- 参数：风险上限 0.30、只剩 1 枚赌注时 0.15、目标收益 8。全部 bot 对局在推定牌组下 2–60 轮内结束。

## 前端

- `static/games/gamblers_game.html`：表头 Hint / Help / Explain；面板含状态条、回合提示、波动卡、市场、行动区、玩家区、轮末结算、终局结算、日志、Tooltip、Hint 弹窗。
- `static/games/gamblers_game.js`：渲染与交互。增持与抛售按钮放在市场面板内，不设独立 ACTION 区；加倍押注在按钮旁原地展开 +1 / +2 / Cancel；移除卡牌时点选市场卡牌后原地确认，点击空白取消选择；Help / Explain 走共享组件；Hint 调用 `getGamblersGameHints`。
- `static/games/gamblers_game_hints.js`：按公开视图里的 `unknown_cards` 精确枚举增持与抛售的失败、撤退、继续概率，并给出优先级与理由。
- `static/games/gamblers_game.css`：独立样式，移动端单列、桌面端市场与玩家两列。

## 接线

- `game/gamblers_game.py`、`game/gamblers_game_ai.py`、`game/assets/gamblers_game/cards.json`
- `game/definitions.py`、`game/__init__.py`、`game/tags.py`（filler + push_your_luck）、`game/ai_metadata.py`
- `scripts/gen_dev_order.py` 重跑，刷新 `game/dev_order.json` 与 `game/updated_at.json`
- `static/game_assets.js`、`static/index.html`（面板容器、表头动作容器、加载器版本 v468）、`static/app.js`（渲染分发）、`static/room.js`（`GAME_WEIGHT`）
- `app.py` 无需改动：本游戏没有 seed 配置，bot 行动也不含私密信息。

## 测试与验收

- `tests/test_gamblers_game.py`：32 项，覆盖开局、崩盘判定、底仓抵扣、黑天鹅、收益、加倍、翻转符号、轮末底池、终局计分、非法行动、公开视图隐私、存档往返、牌堆洗回、出厂牌组可完整对局。
- `tests/gamblers_game_hints.cjs`：5 项，覆盖各状态不编造行动、只给合法行动、不修改视图、加倍与移除建议。
- `tests/gamblers_game.browser.cjs`：40 项检查，真实 Chrome 驱动 320 / 390 / 1024 / 1440 四个宽度，检查无横向滚动、无元素溢出、板块不重叠、Help / Explain / Hint 开关与 Escape、点击提示、移除卡牌、轮末暂停、终局确认，并经 UI 打到终局。
- 截图位于忽略目录 `tmp/gamblers_game/`。

## 未确认项与例外

- 48 张股票卡的实际贴纸构成未确认，当前使用推定牌组。
- BGG 无收录，`GAME_WEIGHT` 记为 `null`（界面显示 N/A）。
- 未实测实体 iOS / Android 与 Windows 字体。
- `tests/test_game_tags.py` 存在与本次无关的既有失败（`marrakech` 缺少标签映射），未作无关修复。

## 2026-12-08 Hint 迁移到共享组件

- Hint 改用共享 `window.obgCreateHint`（`gameId: "gamblers_game"`，`className: "gg-hint-dialog"` 保留原有宽度）。删除 `gamblers_game.html` 的 `gamblersGameHintDialog` 弹窗与 Hint 按钮的 `aria-controls`，以及 `gamblers_game.js` 里的开关、关闭、语言按钮和只用于重绘 Hint 的 `obg:help-lang` 监听；`.gg-hint-dialog .obg-help-body` 继续承载正文样式。
- `render(language)` 调用 `window.getGamblersGameHints(view, language)`，不读取第二份语言来源。打开 Hint 会退出 Explain、关闭 Help 并隐藏 tooltip；`render()` 调用 `hintWidget.refresh()`，大厅 / 换房 / 隐藏表头时 `hintWidget.close()`；bypass 与面板点击守卫用 `.obg-hint-dialog`，Escape 用 `hintWidget.isOpen()`。
- 文案按“一眼能懂”重写：局势摘要改为三行短句，理由改为一个短句，去掉“优先级 N”“启发式”等内部标签和规则复述，中英文各自自然表达；建议顺序、显示的数据与计算逻辑未改。`tests/gamblers_game_hints.cjs` 的中文摘要断言随之更新。
- `.gg-hint-situation` / `.gg-hint-note` 颜色由 `var(--gg-muted)` 改为 `#a9b6c4`，因为共享弹窗为深色底而 `--gg-*` 只在游戏面板内有效。
- 验收：两个脚本 `node --check` 通过；`node tests/gamblers_game_hints.cjs` 5 项通过；`node tmp/hint_check.cjs gamblers_game 2` 42 项全部通过（期间一次运行为 41/42，未捕获到失败项，随后 4 次重跑均 42/42）。`tests/gamblers_game.browser.cjs` 已按共享弹窗更新选择器但未运行；未运行 `tests/test_gamblers_game.py`，未实测实体手机。
- `static/game_assets.js` 中本游戏 scripts / styles / markup 的 `?v=` 由中央任务统一提升。
