# Task 139：宇航员（The Crew）1 / 2

## 目标与资料

在同一 `the_crew` 游戏入口支持 1 代《第九行星任务》和 2 代《深海任务》。创建房间时只选择版本；房间内全员准备后，由房主点击 `Start Game` 选择起始关卡，再开始游戏。支持 2–5 人、房间机器人、断线重连和存档。两版共享吃墩内核，分别使用数字目标牌／多条件任务牌，不把第二版仅做成换皮。

## 选关与 Restart 调整方案

- 建房只选择 1 / 2，版本在本房间固定。`Start Game` 打开房主专用选关弹窗，提供 Campaign / Custom、起始关卡及相应自定义参数；确认前不发牌。取消、Esc 或点击弹窗外返回原状态。
- 游戏中及最终结算后，房主可点击 `Restart` 打开相同弹窗，默认当前关卡和参数。确认后在原房间切换关卡、重新洗牌、清空本局进度；保留全部席位、机器人和重连凭据。普通成员等待房主操作。
- 服务端保存房主身份，座位调序不改变房主；临时断线保留身份，主动离房转给仍在线的真人成员。开始和 Restart 均校验房主权限，不能通过旧 Reopen 接口绕过。
- Restart 携带房间与当前游戏实例标识。全部配置验证成功后原子替换状态，拒绝非法、重复或过期请求。使用新实例标识，避免旧出牌及机器人结果写入新局；存档版本持续增加，刷新与服务重启后恢复最新关卡。
- 按 `FRONTEND.md` 保留英文操作、Help / Explain、Esc 关闭、焦点返回及手机无溢出布局。验证两版选关、非房主限制、取消不重开、同房换关、错误恢复、重连及存档。

规则以发行商的 [1 代规则书](https://www.thamesandkosmos.com/manuals/full/691868_Crew_Manual.pdf)、[2 代规则书](https://www.thamesandkosmos.co.uk/wp-content/uploads/2021/02/691869_Crew_Deep-Sea_Manual.pdf) 为依据。任务日志对照 [1 代日志](https://www.64ouncegames.com/pages/the-crew-log-book)、[2 代官方日志扫描](https://c.tabletopia.com/games/mission-deep-sea/rules/logbook/en)；转录版本与扫描不符时采用扫描值。深海 96 张任务卡的机械条件及 3／4／5 人难度以公开目录交叉核对，中文描述重新编写；不复制剧情、商业图片或现有项目的规则实现。

## 规则与状态

- 40 张牌：蓝（🔵）、绿（🟢）、黄（🟡）、粉（🩷）各 1–9，王牌（1 代 🚀／2 代潜艇）1–4。必须跟随首出花色，没有该花色才可垫牌或出王牌；王牌最大，否则首出花色最大者赢墩并领出。持王牌 4 者为指挥官。三席发 14／13／13 张，最后多余一张不出。
- 两人按官方辅助牌手规则：JARVIS／Tonoja 七列，每列暗牌上叠明牌；指挥官代选任务及出牌。只能出明牌，整墩结束才翻开下面的牌。其暗牌永不进入公开视图；任务难度按三席计算。
- 选任务从指挥官顺时针开始。1 代不能跳选；2 代仅初始任务数小于席位数时可跳选，并保证一圈内全部分配。特殊任务提供独立分配流程。
- 通讯只可在任务分配后、两墩之间进行。彩色牌必须是该颜色当前最高、最低或唯一；王牌不可通讯。展示后仍属于手牌，标记不能随手牌变化重置。支持干扰、延迟通讯和共享通讯次数。
- 1 代任务验证目标牌归属、数字次序、箭头次序、Ω 最后完成及特殊关卡。2 代按人数精确凑齐难度，支持指定牌、花色／点数收集或回避、吃墩数、首末墩、连续墩、比较、公开／秘密预测、点数和等条件。可失败的条件不能提前标完成。
- 求救通过全员同意后统一方向交换一张非王牌，秘密同时提交；同任务的求救标记在重试中保留，成功计次额外 +1。不泄漏尚未提交的交换或秘密预测。
- 状态机包含任务准备、分配、预测、出牌、墩回顾和任务回顾。每墩结算保留牌桌，全员 `Next Round` 后继续；任务成功／失败同样全员确认后推进／重试。不会由机器人跳过真人确认。
- 实时关卡使用官方允许的不限时替代条件，以适配在线全员结算确认。自由任务模式支持自选任务数／难度与次序，明确区分于编号战役。

## 服务端与接入

新增 `game/the_crew.py`、独立任务数据和公开信息机器人。动作携带游戏实例、任务尝试及步骤标识，服务端验证动作字段、权限、回合、花色、通讯真实性及选任务合法性；拒绝的动作不改变状态。JSON 存档可恢复全部阶段。公开视图只发本人手牌、公开辅助牌、通讯、任务与最近一墩，隐藏随机种子、对手手牌、暗牌及秘密预测。

接入 registry、游戏标签、开发顺序、房间公开配置脱敏和私密游戏存档保护。活动存档不能被外人下载／克隆，原座位令牌可冷启动重连。机器人仅基于自己的公开视图选择合法动作，作为练习队友，不承诺最优协作。

## 前端（FRONTEND.md / task40.md）

新增 `static/games/the_crew.{html,css,js}`，在 `GAME_ASSETS` 注册按需加载；首页只留空面板／弹窗挂载点，建房版本选择接入公共建房流程。脚本使用 IIFE，公开入口均以 TheCrew 命名，兼容延迟加载及最新状态同步。

桌面采用深色牌桌与浅色任务栏，1 代星空蓝、2 代深海青。手牌、当前墩、任务和通讯相邻；移动端重新排版，320px 起无横向溢出或文字重叠。卡面使用原创 CSS、数字、形状和 Emoji，避免只靠颜色分辨。点选牌后 `Play`，空白或 Esc 取消，无 Clear Selection。选任务、选择牌和通讯标记都采用按钮，不输入 JSON。

Help 集中规则和当前关卡说明；Explain 捕获操作，仅高亮有说明的目标，禁用按钮也能解释，查看后退出，Esc 可退出。静态图标支持悬停／焦点提示和手机点击 3 秒提示。游戏无关 UI 使用英文，日志和任务长列表内部滚动，弹窗支持 Esc、焦点返回和小屏。

## 验证

规则测试覆盖跟色／王牌、任务次序、完整任务类型、两人暗牌翻开时机、通讯、求救原子交换、秘密信息、重试／推进、全员确认、非法及过期动作、存档和机器人合法性。房间集成验证两版建房、广播、重连及私密存档。运行开发顺序生成器以及涉及的公共接入测试；UI 使用浏览器实际建房、Help／Explain、手机提示、断线重连及多尺寸截图检查。

## 实施记录

方案先行落盘后已完成实现（2026-09-29）。

- 建房选择 1 / 2，房主点击 Start Game 后选择 Campaign / Custom 和起始关卡；1 代 50 关、2 代 32 关全部录入，深海 96 张任务含 3／4／5 席难度。自由任务可设目标数／总难度、次序和通讯。
- 服务端拆分为 `the_crew.py`（状态与动作）、`the_crew_data.py`（关卡与文字）、`the_crew_tasks.py`（条件判定）、`the_crew_ai.py`（公开信息机器人），原始机械数据位于 `game/assets/the_crew/`，附来源说明。
- 实现双人明暗牌助手、秘密预测、求救交换、干扰／延迟／共享通讯、特殊分配、次序标记、5 人转交、全员墩回顾与任务回顾。指定成员与志愿者在任务栏显示。记录在重复尝试中保留，战役成功后自动推进。
- 同时完成注册、标签、开发顺序、独立资源按需加载、活动存档防下载／克隆与原席位冷启动重连。BGG 目录权重使用第九行星条目，2026-09-29 查询值 1.9685，展示为 1.97。
- Help／Explain 遵循 `FRONTEND.md` 和 `task40.md`；禁用牌可解释、无说明控件在解释模式不能触发，空白／Esc 取消选牌，手机提示 3 秒自动关闭。

验证结果：

```sh
python3 -m unittest tests.test_the_crew tests.test_the_crew_integration \
  tests.test_room_session tests.test_bot_threading tests.test_game_tags \
  tests.test_game_names tests.test_game_dev_order \
  tests.test_frontend_style_assets tests.test_frontend_script_names
```

78 项通过。其中关卡遍历覆盖 82 关 × 2／3／4／5 人共 328 种开局到结算流程；另覆盖任务判定边界、秘密信息、非法动作、确认屏障、JSON 恢复和房间接入。

```sh
python3 -m uvicorn app:app --host 127.0.0.1 --port 8139
node tests/the_crew.browser.cjs
```

浏览器检查覆盖实际建房选版、真人与机器人对局、任务确认屏障、刷新重连、特殊操作、Help／Explain、触摸提示和 1440／768／390／320px 的 92 个状态；截图输出到 `build/the-crew-ui/`。脚本可通过 `PLAYWRIGHT_MODULE` 指向已有 Playwright 安装。

线上约定明确显示在 Help：深海 14–16、26 关采用官方不限时替代条件；双人换牌由指挥官选择助手明牌；失败重试重新洗手牌和任务。机器人是只用可见信息的练习队友，不保证最优合作。

### 选关流程调整实施记录（2026-09-29）

- 建房仅选版本；房主点击 Start Game 后才打开独立选关弹窗，支持 Campaign / Custom。Restart 在游戏标题栏和房间操作区提供，复用选关弹窗并在原房间重新开局。取消、Esc 和点击弹窗外均不提交操作。
- 新增并持久化房主身份；选关与 Restart 在服务端验证权限，座位调序和刷新不会改变房主。主动离房后转交在线真人，临时断线仍保留房主。
- 重开保留成员、座位和重连凭据，重新生成牌局实例及随机种子；旧动作、重复提交和非法关卡不会影响新局。存档版本递增，冷启动恢复最新关卡。
- 已验证 78 项规则、房间、机器人调度与公共前端资源检查；其中房间集成 11 项，包含第 1 版第 50 关、第 2 版第 32 关、非房主拒绝、非法配置、旧 Reopen 绕过、过期动作、连续重开及冷启动存档恢复。
- 浏览器验证实际房主选关、同房 Restart 切至深海第 4 关、取消与刷新恢复、机器人对局、Help / Explain，以及 1440／768／390／320px 的 92 个对局视图和新增选关弹窗。截图位于 `build/the-crew-ui/`。

本次相关测试命令：

```sh
python3 -m unittest tests.test_the_crew tests.test_the_crew_integration \
  tests.test_room_session tests.test_bot_threading \
  tests.test_frontend_style_assets tests.test_frontend_script_names
node tests/the_crew.browser.cjs
```

### 任务失败的砸屎特效实施记录（2026-11-09）

本节新增任务失败时的公共特效，不改动规则、状态机和私密信息边界。

- 复用首页公共组件 `static/games/shared_effects.js` 的 `window.obgPlayPoopSplash`，与炸弹克星共用同一实现；组件契约见 `designs/task88.md` 第 22 节。宇航员不新增任何特效代码或样式。
- 责任人口径：**任务失败时，砸赢下这致命一墩的玩家**。`_finish_trick` 在结算该墩后判定失败，因此 culprit 就是该墩胜者；1 代「目标牌被别人赢走」、深海多数失败条件都指向同一口径。
- 服务端 `_finish_attempt` 增加可选参数 `culprit`，写入 `result["culprit_id"]`。它随 `result` 进入公开视图和 journal，是所有观众都看得到的公开信息（大家都看着同一墩），不携带任何隐藏牌、秘密预测或暗牌。
- 另外两条非墩结算的失败分支也指认了当事人：领取阶段「剩余任务无法由当前成员领取」记当前领取者，志愿者阶段「指挥官无法领取比较任务」记该指挥官。成功结果 `culprit_id` 为 `None`。
- `apply_action` 仍然不广播任何事件，私密约定不变；前端改为从公开视图的 `result.culprit_id` 取名，用 `name()` 从 `view.players` 解析，因此双人的 JARVIS／Tonoja 助手赢下致命一墩时也会被点名。
- `static/games/the_crew.js` 新增 `playFailEffect()`，在 `renderTheCrewGameState` 里紧跟 `view = data.view` 之后调用，早于 DOM 渲染。用 `game_token + attempt_id + reason` 组成 token 去重，避免资源延迟加载重放同一 payload 时重复播放；`clearState` 清空该 token。未加载公共组件时静默跳过。
- `static/game_assets.js` 中 `the_crew.js` 版本号升到 `v=4`。

验证结果：

```sh
python3 -m unittest tests.test_the_crew tests.test_the_crew_integration \
  tests.test_frontend_style_assets tests.test_frontend_script_names \
  tests.test_help_contract tests.test_game_dev_order
```

全部通过。新增两条回归测试：`test_finish_attempt_records_optional_culprit` 锁定 `culprit_id` 的默认值、公开视图可见性和 journal 记录；`test_failed_attempt_blames_the_fatal_trick_winner` 用机器人实跑 1 代 4 关 × 深海 4 关 × 3／4 人，断言每次墩结算导致的失败其 `culprit_id` 都等于 `trick_result["winner"]`，且成功局为 `None`。

浏览器验证使用 `build/poop-effect-qa/crew.html`（`build/` 已 gitignore）：以真实 `static/games/the_crew.js` 接收 `mission_review` 公开视图，实测失败局播放一次且名牌显示 payload 指定玩家的名字、同一 payload 重放不重复播放、`result.success` 为真时不播放、换一个 `culprit_id` 则指认对应玩家。特效本体在 320／390／1024／1440px 的布局验收见 `designs/task88.md` 第 22.3 节。

未执行：真机 iOS Safari / Android 触控验收；本机未安装 Playwright，`tests/the_crew.browser.cjs` 未运行。


## 2026-12-06 Help 布局统一

为原先未分 Tab 的 Help 增加双语三句基本规则，并按原有完整规则标题拆分章节；通过独立 `_help.js` 注册到共享 Help，保留原来的 Explain、tooltip 和按需加载依赖。完整保留原规则与当前任务的公开说明，每次打开时刷新任务参考；两种语言均可查看当前任务，原有任务正文保留其原始语言。

标题栏与章节栏固定，仅正文滚动；中／英／Close 单行紧凑排列。切换章节重置正文滚动，保留 Escape、关闭回焦与打开后返回基本规则，不修改游戏规则或服务端动作。

本游戏已纳入 Chrome 320、390、1024、1440px 的中英文、全部章节、滚动与关闭交互检查。完整修改文件、测试命令、结果及未测平台见 [共享验收记录](task185.md#2026-12-06-help-布局统一验收)；本记录不代表完整对局或全平台验收。
