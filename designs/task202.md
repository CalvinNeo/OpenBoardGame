# Task 202：德国蟑螂 / Cockroach Poker

## 范围与规则

- 实现经典基础版，2–6 人，无皇家牌、特殊牌或可变规则配置。
- 规则参考：https://www.ultraboardgames.com/cockroach-poker/game-rules.php 。
- BGG：https://boardgamegeek.com/boardgame/11971/cockroach-poker 。2026-11-25 动态接口查询
  averageweight 为 1.0951，Select Game 显示 1.10，并登记专门策略 AI 标记。
- 八类动物各八张，共 64 张。动物资料放在 `game/assets/cockroach_poker/creatures.json`。
  三至六人全部发完，差额最多一张，随机起手。双人随机暗移除十张，剩余每人 27 张。
- 发起者选自己的一张手牌，暗送任意另一名玩家并宣称动物，声明可真可假。
- 接牌者不看牌判断真假。正确由最后送牌者收公开罚牌，错误由接牌者收。
- 或者先私下偷看，然后必须将同一张牌转给未看过者，保留或改变声明。
  看过的人不能再次接收，最后未看过者只能判断，双人不能偷看转传。
- 罚牌收集者开启下一轮。三至六人收齐四张同类即输，双人为五张。
  必须发起新一轮却手里无牌也输，打完最后一张本身不会立即输。
  不采用“集齐八种动物即输”或按总罚牌数排名的变体，其他玩家共同获胜。
- 每次揭牌均暂停，全员 Next Round 后继续。终局公开每人的动物构成、手牌数与输因，
  全员 Confirm results 后才设 game_over，结果页才显示 Play Again，复用 room:start 重新发牌。

## 状态、隐私与接入

- `game/cockroach_poker.py` 集中实现规则、投影、序列化和策略。状态机为
  offer → receive → pass/receive 或 review → offer，终局 final_review → game_over。
- 每次行动携带 revision，拒绝重复／迟到决策。即使房间关闭 schema 校验，规则仍验证载荷，
  无效行为不修改状态。所有动作验证角色、阶段、手牌所有权、可传对象和声明。
- 同一揭牌阶段的全员确认彼此独立，允许携带该次揭牌内的旧 revision 同时到达，
  但重复确认和上次揭牌的迟到确认仍被拒绝，不会替下一次揭牌自动点确认。
- 随机不透明牌 ID 不编码动物或原始序号。只返回自己的手牌，暗牌仅发起者和已偷看者可见。
  观众没有手牌、偷看权限或确认权限。双人移除牌永不公开。
- 揭牌历史与经揭牌核实的真假／判断频率是公开数据。当前未揭牌的声明不会更新行为统计。
- 原样持久化暗牌、看牌名单、传递链、确认状态与策略统计。序列化及视图均深拷贝。
- 注册生命周期、选择器、AI 元数据、BGG 权重与开发顺序。
  共享后端仅添加本游戏的机器人活动私有牌 ID 过滤，以及机器人最后确认时的终局 Room 广播，
  避免其他客户端仍停留在 in_game 而无法获知终局。其他游戏行为不变。

## 策略 AI

- bot_move 只把 get_public_view 的授权视图交给策略，策略不可访问原始服务端暗牌或别人手牌。
- 记录所有已揭牌的每一跳声明真假，以及最后接牌人相信／怀疑的频率，平滑先验避免小样本极端化。
- 公开记牌从八张库存中扣自己的手牌和公开罚牌，排除不可能声明。双人未知移除牌保留在未知池。
- 接牌估计当前声明概率，结合自身和送牌者对每种动物的集齐风险，比较判断真假的期望收益。
  有可转传对象且判断不确定时先偷看，从而改变信息集，但必须完成传牌。
- 出牌优先选择对手危险、自身相对安全的动物。转传知道真牌后重新评估所有合法收件人和八种声明。
- 针对目标相信／怀疑倾向和声明造成的威胁估计收牌概率，以“对手风险收益减自身反噬成本”评分。
  危险第四／第五张和空手必须发牌赋予高成本，不使用简单始终说谎或固定首个合法动作。
- 用 softmax 混合出牌与声明，避免固定可预测套路，同一局面存在真话与诈唬。
- 无外部模型、训练数据、下载或新增依赖。

## 界面与 DEV_GUIDE 对照

- 主体直接置于 Game 的空挂载点，独立 HTML/CSS/JS 懒加载，不增加嵌套总面板。
- 公共收集区优先展示，角色显示形状及真实姓名，长名省略但 hover／触摸可看全名，红色标出危险同类。
- 手牌按动物合并，最多八个可选组，牌上显示数量。直接在手牌选牌，再就近选择声明和收件人，
  不提供通用 ACTION 面板，不要求 JSON 输入，不设置 Clear Selection，空白／Escape 取消。
- 接牌操作直接在暗牌下方，偷看结果仅本人显示。历史默认收起且内部限高滚动。
- 所有非游戏 UI 为英文，无商业素材。蟑螂和苍蝇用自绘 SVG，兼容缺少新 Emoji 的字体。
- Help 复用 shared_help，含中英文基本规则、暗传、八类图标和双人／终局／AI 章节。
  Explain 覆盖动态牌、声明、目标、操作与公开收集数量，沿用共享捕获与 disabled 命中机制。
- 非交互图标支持 hover 及触摸三秒提示，连续点击替换，滚动关闭。
  指针移动超过九像素不触发选牌，取消与区域外抬起正确清理。无需拖拽或缩放。
- 使用 document.readyState 初始化、注册 room:state 后同步 currentRoomState 和已有授权 game state。
  切房、离房、换身份、回大厅会清空手牌 DOM 与选择，错误／超时解除重复提交锁。

## 验收记录

- 新增文件：`game/cockroach_poker.py`、`game/assets/cockroach_poker/creatures.json`、
  `static/games/cockroach_poker.html`、`static/games/cockroach_poker.css`、
  `static/games/cockroach_poker.js`、`tests/test_cockroach_poker.py`、
  `tests/test_cockroach_poker_room.py`、`tests/cockroach_poker.browser.cjs`、本设计文档。
- 集成修改：`app.py`、`game/__init__.py`、`game/definitions.py`、`game/ai_metadata.py`、
  `game/tags.py`、`game/dev_order.json`、`game/updated_at.json`、`scripts/bgg_weight_scrape.py`、
  `static/app.js`、`static/game_assets.js`、`static/index.html`、`static/room.js`。
  保留原有拉密等未提交修改与未跟踪资料，不修改根 README，不增加依赖。
- Chrome / Playwright 真实浏览器检查 320、390、1024、1440px，覆盖发牌选择、接牌、偷看、
  三人与六人牌桌、观众、长名、揭牌结果、最终结果和双语 Help 全部章节。
  检查页面横向滚动、组件内容溢出、同级按钮重叠与 Help / Reconnect 同行，截图人工复核通过。
  Explain 沿用 RC 的移动端迁移，不重复设置第二个入口。
- 三个独立客户端通过真实建房、准备、Start、私有手牌、暗牌隔离、偷看后刷新重连、改口转传、
  最后一人只能判断、最后送牌者承担罚牌、全员 Next Round 后继续。
- 双人真人＋策略 Bot 运行完整对局，通过双人五张门槛、无偷看、终局全员确认、Bot 最后确认广播、
  Play Again 重新发牌，以及切换游戏后清空旧手牌与隐藏页头。该流程使用真实服务器而非伪造状态。
- 交互通过双语 Help、分节切换、Escape、Explain 对 disabled 手牌解释且不执行行动、
  触摸提示三秒关闭、空白取消选择、拖动目的滑动不选牌、切房清理。六人与极端长名使用授权视图夹具。
- 相关 unittest 109 项通过，包含本游戏规则／AI／房间、Room Session、Help／样式契约、
  AI／开发顺序／更新时间元数据及游戏选择器合同。本游戏 26 项规则／AI／房间用例均通过，
  覆盖所有真假组合、六人转传链、双人变体、非法行动原子性、防重放、存档、隐私不变性、
  混合诈唬、对相信／怀疑型对手的差异策略、15 局不同人数 Bot 自对弈与牌张守恒。
- 相关 JS 与浏览器脚本的 `node --check`、`git diff --check` 通过。
- 独立测试服务使用 8802 端口，没有重启或修改用户原有服务。截图与日志只在忽略目录
  `tmp/cockroach-poker-ui/` 和 `tmp/cockroach-poker-full-tests.log`。
- 已知共享验收阻碍：`tests/game_assets.browser.cjs:50` 的既有首页脚本白名单只允许 shared.js，
  但 HEAD 首页已同时包含 shared_help.js 和 shared_effects.js，本次未修改无关断言。
  本游戏自己的真实懒加载流程通过。`scripts/smoke_load.cjs` 桩未提供共享 obgCreateHelp 工厂，
  因此本游戏 stub smoke 不能运行，但完整浏览器初始化与交互通过。
- `tests.test_game_tags` 发现 HEAD 已注册 marrakech 却未在 tags 字典登记，属既有失败，
  不扩大本次范围。德国蟑螂自身已登记 filler／bluffing 与策略 AI 元数据。
- 全量 `python3 -m unittest` 完成 5041 项，15 项失败：Ark Nova 集成 5 项、地图产物 1 项，
  Bomb Busters 第 45 任务／组合数量 4 项，Marrakech 缺少标签 1 项，Halli Galli 4 项。
  未修改这些无关游戏与既有断言。最终补充的规则与 UI 边界再次使用相关套件和完整浏览器回归验证。
- 遵循 DEV_GUIDE 的布局、交互、开发、隐私、版本和文档要求，无游戏规则验收例外。
  但上述既有共享检查未通过，且未实测实体 iOS／Android／Windows、原生字体与安全区，
  因此不宣称 DEV_GUIDE 全项验收通过。

## 2026-12-08：局势化 Hint

- 页头增加英文 Hint，紧邻 Help 问号左侧，保持 Hint、问号与 Reconnect 同行，窄屏省略游戏标题。
  使用游戏专属原生 dialog，不改变 Room Control、游戏规则、机器人策略、后端或存档结构。
- 建议只消费当前 get_public_view 已授权的数据，不请求隐藏牌、其他玩家手牌或双人移除牌。
  只读、不自动选牌或发送行动，打开、关闭及 Escape 都保留原选牌、声明和目标。
- 出牌／转传最多列出三项有编号的优先建议，明确实际动物、声明动物、真假与收件人。
  综合本人反噬风险、目标第四／第五张同类、空手发起下一轮的输因与公开判断习惯评分。
  选过牌、声明或目标时在该选择范围内重排，并明确提示可点空白重新考虑。
- 偷看后只建议转传真实的同一张牌，排除已看过的人，说明不能再判断。
  接牌时排列 True、False 与合法的 Peek & pass，结合公开库存、已揭牌真假频率、
  本人／最后送牌人的危险收集区与空手风险解释理由。所有同类已知时可精确排除声明，
  其余为不确定启发式，不把历史频率包装成真实暗牌概率，明确转传会改变后续结果。
- 大厅、观众、等待、发送中、揭牌确认、已确认等待、终局与 Play Again 都提供对应可做事项，
  不给观众／非当前玩家伪造行动。弹窗内状态广播实时刷新，不沿用上次揭牌的建议。
- 原生弹窗提供 Close、遮罩、Escape、Tab／Shift+Tab 焦点循环与返回 Hint 焦点，
  与 Help／Explain 互斥。关闭即清除建议 DOM，切房、离房、换身份和隐藏游戏同步关闭清理。
- 新增 `static/games/cockroach_poker_hints.js` 纯提示工具与 `tests/cockroach_poker_hints.cjs`。
  修改游戏 JS／HTML／CSS、`tests/cockroach_poker.browser.cjs`、`static/game_assets.js`、
  `static/index.html` 及本设计文档。提示脚本作为依赖先于主脚本懒加载，原资源升级 v2，
  保留其他任务对资源清单和首页的已有修改，不改公共 CSS 或根 README，不新增依赖。
- 验收：20 项 Node 提示逻辑测试通过，覆盖合法建议、确定性、不变性、危险目标／自身风险、
  相信／怀疑型对手、已选内容约束、双人门槛、空手风险、真假库存推断、未授权字段不影响建议、
  观众与各确认阶段。德国蟑螂限定的 Help 契约 14 项检查及共享样式 2 项检查通过，
  其中 2 项原有 Help 检查跳过。完整 Help 扫描在并行工作新增的 gamblers_game 上出现
  `market` 解释键解析失败，未修改该游戏，不能宣称全项目 Help 契约通过。
- Chrome / Playwright 在 320、390、1024、1440px 检查 Hint 页头顺序、同行、弹窗与原牌桌，
  对出牌、接牌、偷看转传和终局截图人工复核，无新增重叠／溢出或页面横向滚动。
  完整原游戏回归通过，并新增只读不选牌／不行动、Close／遮罩／Escape、焦点循环及恢复、
  观众／等待／揭牌确认提示、开着时收到新状态刷新、切游戏关闭并清空建议等检查。
- JS 语法与 `git diff --check` 通过。截图仅保存在忽略目录 `tmp/cockroach-poker-ui/`。
  独立 8803 端口测试服务未影响现有服务；本次仅前端改动，未运行后端游戏逻辑或全量 Python。
- 本次相关 DEV_GUIDE 布局与交互验收通过，无新增例外。未实测实体 iOS／Android／Windows、
  原生字体／安全区，不将历史全局测试阻碍或本次未覆盖项目描述为全项目完全验收。

## 2026-12-09：Hint 改用共享组件并补齐中文

- Hint 改用 `static/games/shared_help.js` 的 `window.obgCreateHint`（设计见 `designs/task226.md`）。
  删除 `cockroach_poker.html` 里的 `<dialog id="cockroachPokerHintDialog">` 与 Hint 按钮上失效的 `aria-controls`；
  脚本不再自己开关对话框、处理遮罩、Escape、Tab 焦点循环和 `aria-expanded`，关闭时也不再手动清空建议 DOM。
- `cockroach_poker_hints.js` 的 `build(view, context, lang)` 增加 `lang`（默认 `en`），为全部提示文案补齐中文；
  动物名取 `creatures.json` 的 `en` / `zh`。文案按「一句做什么 + 至多一句为什么」精简，
  去掉 heuristic／estimate 等内部说法与规则复述；评分、排序与动作不变。
  同分时的排序键改为与语言无关的英文标题，保证中英两种语言列出同样的三项建议。
- `render(lang)` 只按传入语言生成；打开 Hint 会退出 Explain、关闭 Help 并隐藏 tooltip；
  `render()` 调用 `hintWidget.refresh()`，换房／换身份与隐藏页头时 `hintWidget.close()`；
  Explain 的 bypass 里 `#cockroachPokerHintDialog` 改为 `.obg-hint-dialog`，Escape 判断改为 `hintWidget.isOpen()`。
- CSS 删除只服务旧外壳的规则（宽度／最大高度／边框／圆角／背景／遮罩／标题栏／滚动容器），保留 `.cp-hint-*` 正文样式。
- 验收：`node --check` 通过；`tests/cockroach_poker_hints.cjs` 21 项通过（新增中英双语完整性检查）;
  `node tmp/hint_check.cjs cockroach_poker 2` 46/46 通过。
- 未确认：`tests/cockroach_poker.browser.cjs` 已改为共享对话框选择器（`dialog.obg-hint-dialog`、`.cp-hint-summary`、
  `.obg-help-close`），其中 Shift+Tab 落在 Close 上的断言依赖原生模态对话框的焦点顺序，本次未重跑该脚本验证；
  未实测实体 iOS／Android／Windows 设备。

## 2026-12-09：修正 AI 过度诚实

- 根因：原声明策略把所有目标／八种声明放在固定温度 2.5 的 softmax 中，并给每个假声明除以 7。
  集齐罚牌或空手反噬的风险评分达到 140／160 后，微小的对手倾向差异也会把真假概率推向极端；
  面对持续怀疑的对手时，发牌和偷看转传都容易退化为只说真话。
- 改为分层混合：先比较最佳真话与最佳诈唬的收益差，以本次自身成本加目标风险的最大值归一化；
  用 `0.25 + 0.5 * sigmoid(advantage / (0.2 * risk_scale))` 选择诈唬模式，再在该模式内按收益
  softmax 选收件人和声明。中性局面真假各约一半，面对爱相信者增加诈唬、爱怀疑者偏向真话；
  有可信假声明时，两种模式均保留至少 25% 概率，避免高压或后期完全可预测。此下限是防被利用的
  策略混合，不代表每局实测比例必然达到 25%，也不是必须随机送出危险牌。
- 保留选牌、自身反噬、对手危险同类、空手与合法收件人评估。假声明排除八张均已公开的动物，
  没有可用假声明时只说真话，不为满足比例而报出公开不可能的动物。
  仍只使用自身授权视图，不读取其他人的手牌／未偷看的暗牌，不修改游戏状态；无需模型或新增依赖。
- 固定随机种子 0–15、每种人数 16 局，修改前后各 64 局完整 Bot 自对弈；按每次发牌及转传声明统计：

  | 人数 | 原总诈唬率 | 新总诈唬率 | 原第 10 轮起 | 新第 10 轮起 |
  | --- | --- | --- | --- | --- |
  | 2 | 23.3% | 31.3% | 15.5% | 30.2% |
  | 3 | 27.3% | 38.7% | 19.6% | 34.9% |
  | 4 | 23.6% | 33.3% | 18.7% | 31.8% |
  | 6 | 27.3% | 39.8% | 22.8% | 38.8% |

- 回归覆盖对手／自身临界罚牌、最后一张手牌、偷看转传、中性真假平衡、公开库存排除、无可信假声明
  回退，以及对相信／怀疑型对手的差异策略。隐私测试同时覆盖接牌、发牌和偷看后的转传及状态不变性。
  2–6 人各 6 局共 30 局常规测试要求全部结束、64 张牌守恒，并分别检查发牌／转传／第 10 轮起
  均保留真假混合，防止仅开局测试通过而后半局重新退化。
- 验证：`python3 -m unittest tests.test_cockroach_poker tests.test_cockroach_poker_room tests.test_ai_metadata`
  共 37 项通过，`git diff --check` 通过。环境仍有原有 urllib3／LibreSSL 兼容警告，不影响本次测试。
- 本次仅修改 `game/cockroach_poker.py`、`tests/test_cockroach_poker.py` 和本设计文档；
  不改 UI、Hint 或规则，不重启现有服务。按 DEV_GUIDE 的开发规范更新现有文档；
  不涉及布局／交互，未重跑设备宽度与浏览器验收，不将本次后端检查描述为完整 UI 验收。
