# Task 206: 来包洋芋片 · Bag of Chips

## 范围与规则依据

- 实现 2021 原版、2–6 人，36 张目标牌，25 片公共薯片。没有加入 2026 改版卡组。
- 规则流程参考 [BGA 游戏页](https://boardgamearena.com/gamepanel?game=bagofchips) 的规则摘要。
- 数值与特殊规则交叉核对 [BGA 实现](https://github.com/thoun/bagofchips)：
  `modules/php/Game.php` 的 `CARDS_2021`、`setupChips`、`isCardScored`、`scoreRound`、
  `getTokensToWin` 和 `modules/php/States/BeforeEndRound.php`。
- 只核对规则事实，独立实现 Python/JS/CSS，不引入该实现的代码或商业图片。
- BGG：[344114](https://boardgamegeek.com/boardgame/344114/bag-of-chips)。
  2026-11-27 查询平均重度 1.1139（79 票），Select Game 显示 1.11。

## 回合与计分

1. 重洗全部 36 张目标牌，每人六张，袋中颜色总量黄/橙/红/绿/紫为 7/6/5/4/3。
2. 抽五片，各自秘密弃两张。再抽四片，各自秘密弃一张。
3. 再抽三片，各自把一张牌分配到扣分侧，另外两张自动成为加分侧。
4. 全员提交才公开分配、揭第十三片。全员点击 Reveal last chip 才揭第十四片并结算。
5. 目标看桌上最终十四片；最后一片目标只看第十四片。数量相等允许 0=0。
6. 正向目标达成加分，负向目标达成扣分，未达成为零，每片分数乘对应颜色总数。
7. 紫多于黄是特殊牌：正向达成立即胜整局，负向达成失去本轮奖励资格。
8. 3–6 人：第一 2 枚奖励、第二 1 枚。并列第一各 2 枚且无第二，并列第二各 1 枚。
   2 人：第一 1 枚，并列则各 1 枚。负分也正常排名，特殊负向失败者除外。
9. 3–6 人达到 4 枚、2 人达到 3 枚后比较奖励数，同奖励比较刚结束一轮的分数，
   仍然并列则加赛。不用累计分数打破平手。
10. 每轮结果须全员 Next Round。终局详细计分先停在 final_review，
    全员 Confirm final scores 后置 game_over 并开放 Play Again。

## 状态、隐私与持久化

- 单文件规则实现 `game/bag_of_chips.py`，牌表位于 `game/assets/bag_of_chips/catalog.json`。
- 所有动作都在模块内校验，不依赖可跳过的外层 schema。携带 round/step，防过期重放。
- 同步阶段其他玩家的提交不会清除本地尚未确认的选牌。已提交动作不可重做。
- 仅本人可见手牌与弃牌，分配在全员提交前保密。公开视图不含牌堆顺序或 RNG 状态。
- Bot 事件只发布动作类型，不回显目标牌。未结束存档禁止匿名下载或换身份恢复。
- 带凭证的冷重连恢复原房间。序列化深复制，JSON 往返后继续使用同一 RNG 状态。

## 专用 AI

- 只根据公开薯片数量与自身手牌决策，不读未揭袋序或其他玩家手牌。
- 枚举剩余颜色数量的多元超几何分布，精确计算每个目标的达成概率和期望分数。
- 最后一片颜色的概率按各补充组合的比例计算，非把第十三片当最后一片。
- 在可保留组合中枚举负向位置，最大化两正一负的期望收益。
- 特殊正/负目标使用胜局收益与败轮惩罚权重。早期弃牌是期望分配近似，
  不宣称对后续观察信息或相对名次做完全最优求解。
- 已纳入战略 AI 元数据，游戏选择器显示机器人标记。

## 前端与交互

- 独立懒加载 HTML/JS/CSS，主体直接放在 Game 面板，不套额外游戏大框。
- 原创 CSS 脊纹薯片，颜色搭配文字，非商业素材，不需要外部资源或模型。
- 共享四次抽取区、颜色计数、两列/三列/六列响应式目标牌。
- 点牌后就近显示确认条。可点空白或 Escape 取消，明确提交才发动作。
- Help 使用共享双语组件并分流程、目标、计分章节。Explain 覆盖动态牌效和禁用按钮。
- 无交互的图标 hover/点击显示三秒提示。触摸移动超过阈值或取消后不会误选牌。
- 玩家用图形和完整名字区分并突出本人。日志默认折叠、内部限制高度。
- 无开局配置控件，不在棋盘放置版本选择。Room Control 沿用共享开局/收起/重连行为。

## 验证记录

- Python 3.9（当前可用运行时）最终运行本游戏规则/房间、前端样式、Help、战略 AI 元数据、
  开发顺序、更新时间及 Room Session 共 96 项通过。本游戏单文件包含 19 项规则与集成测试。
- 全量 Help 合同 11 项通过。`node --check` 检查本游戏、共享路由、资源清单、Room 脚本和
  浏览器测试脚本通过，`node scripts/smoke_load.cjs bag_of_chips` 通过。
- Chrome 真浏览器在 320/390/1024/1440px 检查大厅、初始六牌、确认、分配、
  揭晓、结算、六人长姓名及终局。全部 36 张牌另在 320px 检查。
  自动检测页面横向滚动、元素溢出、同级重叠、Help/Reconnect 同行均通过。
- 已目视复核四宽度初始/结果截图，图片和 acceptance.json 在忽略目录
  `tmp/bag-of-chips/browser/`，不把运行数据或截图加入补丁。
- 真实双浏览器对局覆盖秘密弃牌、同步提交不清除他人的本地选牌、刷新重连、
  第十三/十四片之间的等待、全员 Next Round、终局全员确认、Play Again。
- 真实人机对局覆盖服务器 Bot 驱动及最后确认者为 Bot 时的 Room/game_over 同步。
- Help 中英文/分栏、Explain 动态卡效/disabled 按钮/Escape、点空白与 Escape 取消、
  拖动不触发选牌、三秒浮动提示均通过。浮动提示在 resize 时隐藏，避免缩屏后越界。
  结算每张牌支持独立 Explain，特殊负向达成后正向牌标记 skipped、不再计分。
- BGG 官方动态接口及项目抓取脚本实测 1.1139，界面保留两位为 1.11。
- 更大范围验证仍有非本游戏问题：标签合同缺少既有 `marrakech` 项；通用
  `tests/game_assets.browser.cjs` 仍断言首页只有 shared.js，实际已有 shared_help.js/
  shared_effects.js，故在初始资源断言处失败。本游戏自己的真实懒加载验收通过。
- 全局 Python 套件完成：5157 项，16 个失败，分别在 Ark Nova（6）、Bomb Busters
  任务 45（4）、既有 Marrakech 标签（1）、并行新增 Town77 更新时间（1）、Halli Galli（4）。
  没有本游戏失败。Town77 更新时间在重新生成元数据后，最终聚焦重测已通过。
  未修复其余无关模块，完整输出在 `tmp/bag-of-chips-full-suite.log`。
- `git diff --check` 通过。未新增依赖、未创建 commit/branch。
- 合规范围：本游戏适用的 DEV_GUIDE 布局、交互、隐私、轮末停顿、Help/Explain
  验收通过。由于上述全局门禁失败，不宣称仓库全局验收完全通过。未做真实
  iOS/Windows 设备实机测试，以 Chrome 移动视口/触摸模拟替代，无商业素材例外。
- 工作区同时存在其他游戏的并行编辑，只提交本游戏相关改动，不覆盖这些编辑。

## 本次文件清单

- 新增：`game/bag_of_chips.py`、`game/assets/bag_of_chips/catalog.json`、
  `static/games/bag_of_chips.js`、`static/games/bag_of_chips.html`、
  `static/games/bag_of_chips.css`、`tests/test_bag_of_chips.py`、
  `tests/bag_of_chips.browser.cjs`、`designs/task206.md`。
- 接入：`app.py`（本游戏私有存档/重连、Bot 动作脱敏、终局通知）、
  `game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、`game/tags.py`、
  `game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`、
  `static/app.js`、`static/game_assets.js`、`static/index.html`、`static/room.js`。
- 未修改根 README、共享 style.css、其他游戏规则或本地模型/缓存。

## 2026-12-04 结束原因与逐轮复盘

- 保留原规则，不改为固定轮数。三至六人局每轮第一得 2 枚奖励，达到 4 枚即可
  触发终局，因此连赢两轮便可能结束。双人局目标为 3 枚。特殊加分牌(★)要求
  醋味(🟣)多于原味(🟡)，达成后不看奖励数量，立即赢得整局。
- 终局在主板顶部明确显示 Why the match ended：奖励达标、奖励相同后的末轮
  比分判定，或特殊加分牌直接获胜。奖励达标显示前值、当轮获得量和总量；特殊牌
  显示当轮两色实际数量。Help 同步说明“两轮可能结束”与非固定轮数规则。
- Match review / Round journal 保持默认折叠，终局提供直接入口。通过 Previous、
  Next 或 Round 下拉框切换已完成轮次，不发送游戏动作，不影响 Next Round、
  全员终局确认或 Play Again 的现有门禁。
- 每轮复盘展示按顺序揭出的 14 片、最后一片及颜色汇总、各玩家公开的三张目标牌、
  达成依据、正负分、按片计分乘法、总分算式、奖励名次依据及奖励累计变化。
  本人条目保持突出，长内容可内部滚动，切轮控件始终留在滚动区外。Socket 状态
  更新不清除当前浏览轮次或滚动位置，Play Again 和切房清空复盘选择。
- `_settle` 为 summary/history 保存独立的 `drawn`、`target`、`winners`、
  `end_reason` 和逐玩家 `rewards_before`。结束类型为 `reward_target`、
  `round_score_tiebreak`、`special_objective`，未结束时为 null。原有逐牌结果和
  奖励终值继续保留，序列化及重连直接沿用这些快照，不公开其他人的手牌、弃牌、
  袋序或随机状态。
- 旧存档不强制迁移：本轮可使用仍在公开视图中的薯片，历史轮缺少快照时明确标记
  Chip snapshot unavailable，不用当前轮薯片冒充过去的局面。奖励前值可由终值减
  当轮奖励恢复，历史目标条件和计分仍可查看。
- 变更范围：`game/bag_of_chips.py`、`static/games/bag_of_chips.js`、
  `static/games/bag_of_chips.html`、`static/games/bag_of_chips.css`、
  `static/game_assets.js`、`static/index.html`、`tests/test_bag_of_chips.py`、
  `tests/bag_of_chips.browser.cjs` 及本文档。不改胜负规则、共享 loader 逻辑或其他游戏，
  保留工作区同时发生的 Poison 等无关改动。
- 验收：`python3 -m unittest tests.test_bag_of_chips tests.test_frontend_style_assets
  tests.test_help_contract` 共 35 项通过；本游戏 JS、资源清单和浏览器脚本的
  `node --check`、`node scripts/smoke_load.cjs bag_of_chips` 及 `git diff --check`
  通过。规则测试覆盖两轮奖励达标、末轮分数决胜、特殊牌、快照深复制/隐私、存档
  往返及旧存档继续游戏。
- Chrome 真浏览器回归通过：320 / 390 / 1024 / 1440px 的结算与展开复盘、六人长
  姓名、奖励达标/特殊牌/末轮比分三种终局、切轮/下拉框/选中轮次保留、各轮最后一片
  和奖励累计、复盘 Explain 与 Escape、旧存档降级、刷新重连、全员确认、Play Again
  重置及真实人机对局。检查无横向滚动、溢出或同级重叠，Help/Reconnect 保持同行。
  四档终局与复盘截图已目视复核，验收产物保存在忽略目录 `tmp/bag-of-chips/browser/`。
- 修复本游戏浮动提示在缩窄视口瞬间沿用旧横坐标的问题，横向位置使用 CSS clamp
  随当前视口约束。既有房间服务不重启，浏览器验证使用独立 8786 测试服务，存档留在
  `tmp/bag-of-chips/review-saves/`，不读写用户的现存房间存档。
- 本次适用的 DEV_GUIDE 布局、交互、隐私与轮末/终局停顿要求通过，无新增 UI 例外。
  未做实体 iOS / Android / Windows 设备实测，使用 Chrome 移动视口/触摸模拟替代；
  未运行其他游戏的全量逻辑回归，不宣称全项目验收。未新增依赖、分支或提交。
