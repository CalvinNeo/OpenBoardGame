# Task 135：骷髅王 / Skull King

## 规则与范围

新增独立游戏 `skull_king`（骷髅王），与已有 `skull`（骷髅）分开。支持 2–8 人、房间机器人、重连和旁观视图。依据 [Grandpa Beck's 官方规则入口与 FAQ](https://www.grandpabecksgames.com/pages/skull-king)和 [2021 英文规则书（出版方规则书镜像）](https://gamers-hq.de/media/pdf/8f/8f/1b/sk_rulebook_optimized.pdf)。实现 70 张基础牌与经典计分；不包含海怪、白鲸、战利品、海盗个人技能或 Rascal 计分。界面 Help 明示范围，卡面由 CSS、文字和 Emoji 原创绘制，不使用商业卡图。

牌组：绿鹦鹉（🦜）、黄宝箱（💰）、紫地图（🗺️）、黑海盗旗（🏴‍☠️）四种花色各 1–14；逃跑（🏳️）5 张、海盗（⚔️）5 张、美人鱼（🧜）2 张、虎女（🐯）1 张、骷髅王（💀）1 张。黑色为王牌；有首引花色时数字牌必须跟色，但特殊牌随时可以出。逃跑首引将定色权顺延，角色牌首引则本墩不限制花色。数字牌按跟色／王牌比较，海盗胜美人鱼，骷髅王胜海盗，美人鱼遇骷髅王时反胜（即便同墩还有海盗）；相同角色先出者胜。全逃跑时首出者胜。虎女出牌时必须明确选择逃跑或海盗。

默认 10 轮，每轮重新洗全部牌，逐轮发 1–10 张；8 人时第 9、10 轮仍每人 8 张。可选官方短局变体：5 轮、每轮 5 张。首轮随机首家，下一轮按座位轮转。每轮所有玩家秘密提交叫墩数后同时公开，提交后不可更改。赢家领下一墩。

经典计分：正叫且准确每墩 20 分；未中按差值每墩扣 10 分；叫 0 成功／失败为本轮**实际发牌数** × 正／负 10。仅准确叫墩才能兑现奖励：普通花色 14 每张 10 分、黑 14 为 20 分；海盗吃美人鱼每张 20 分，骷髅王吃海盗（含海盗模式虎女）每张 30 分，美人鱼吃骷髅王 40 分。第 10 轮（短局第 5 轮）后总分最高者获胜，并列共同获胜。

2 人采用 Graybeard（👻，灰胡子）规则：另发一手暗牌，自动翻顶牌、无需跟色、虎女固定逃跑、不叫墩且不参与计分。真人领墩时灰胡子第二个出；灰胡子赢墩则下一墩先出，其余按上一墩顺序轮转。首墩领家逐轮在两位真人间交替。Help 说明幽灵席位与普通房间机器人区别。

## 状态与实现

新增 `game/skull_king.py` 和 `game/skull_king_ai.py`，使用项目标准 init/apply/public_view/legal_actions/bot_move/serialize/deserialize 接口。流程：`bidding → playing → trick_review → playing … → round_review → bidding … → game_over`。每墩结算保留桌面，全员点击 Next Trick 再继续；最后一墩直接展示本轮计分，所有真人及房间机器人点击 Next Round 才重新发牌。机器人只确认自己，断线真人不自动跳过。最终结果保留。

动作包括 `bid`、`play`、`next_trick`、`next_round`，携带 `game_token`、`round_number`、`trick_number` 防止旧局、旧轮、旧墩重复请求误作用。服务端独立验证身份、阶段、字段类型、手牌归属、跟色与虎女模式；非法动作不能改变状态。公开视图不含别人的手牌、未公开叫墩、幽灵暗牌、剩余牌库或随机 seed。事件和 bot:action 同样不泄露叫墩值；保护未结束游戏的存档下载与克隆（含服务器重启后的磁盘存档）。

机器人仅接收自身可见视图，根据手牌强度估算叫墩，出牌时依据剩余目标、公开墩面和已出牌选择合法牌；不读取对手手牌或未发牌。支持从头自动跑完基础与短局，属于练习级启发式机器人。

接入游戏注册、中文名、吃墩标签、配置、资源清单和主状态分发，执行 `python scripts/gen_dev_order.py` 更新开发顺序。所有共享文件只做必要增量，保留工作区已有修改。

## 前端约定（FRONTEND.md / task40.md）

新增 `static/games/skull_king.{html,css,js}`，JS 使用 IIFE，仅暴露 SkullKing 前缀入口。首页保留空面板、配置与页头占位，HTML template 和 CSS/JS 在 `GAME_ASSETS` 注册按需加载，更新首页资源版本。初始化兼容 DOMContentLoaded 已触发并重放最新房间和游戏状态。

视觉采用深海蓝桌面、暖白牌面与金色重点。四花色同时用颜色、Emoji 与名称区分。紧凑显示轮／墩、当前首引花色、玩家叫墩与已赢墩、分数；中央保留本墩出牌、赢家和奖励，底部手牌自动换行，单张手牌保持卡牌尺寸。桌面双栏，手机单栏，320px 起无横向溢出、长名字可换行；墩面姓名最多两行并提供完整姓名提示，历史与 Help 内部滚动。叫墩用数字按钮选择再 Confirm Bid；出牌用手牌点选和同区确认（虎女显示两种模式）；点击空白或 Esc 取消，Next Trick / Next Round 无二次确认。不做 Clear Selection 或逐区域 i 按钮。轮末奖励明确区分已兑现和未兑现。

Help 集中完整规则、特殊牌、计分例子、2 人模式和实现范围。Explain 按 task40 拦截操作，只高亮有说明目标，支持 disabled 按钮，解释后退出，Esc 退出。弹窗支持关闭与焦点恢复。静态指标、图标和缩写提供悬停／键盘焦点说明，手机点按显示三秒提示且新提示替换旧提示。图标和名称在 Help/Explain 同时列出。非游戏内容 UI 使用英文。

## 验证

规则测试覆盖 70 张牌与发牌上限、所有人数、秘密叫墩、跟色及特殊首引、全逃跑、虎女模式、角色克制组合和奖励、经典计分与并列、2 人幽灵顺序、逐墩／逐轮全员确认、非法动作原子性、过期请求、视图隔离、存档回读和机器人完整对局。集成验证游戏目录、事件脱敏、存档保护与房间会话。共享接入运行相关房间／机器人／标签／开发顺序／资源测试。

浏览器检查真实房间多人流程、机器人、延迟加载与重连；覆盖叫墩、手牌确认、虎女、Help、Explain、禁用按钮、Esc、三秒提示，1440／390／320px 布局及长姓名；保留截图。UI 验证用浏览器，不为纯样式改动增加逻辑测试。

## 实现与验收结果

已实现以上基础版范围。新增模块、练习机器人、游戏注册、独立前端和资源版本接入；补齐活动存档保护和凭原座位 token 的冷启动恢复，恢复后重新调度房间机器人。

- Python：`python3 -m unittest tests.test_skull_king tests.test_skull_king_integration tests.test_room_session tests.test_bot_threading tests.test_game_tags tests.test_game_dev_order tests.test_frontend_style_assets tests.test_deception_integration`，68 项通过。其中本游戏规则与集成 19 项，包含所有 2–8 人 × 两种轮次的完整机器人对局。
- 浏览器：`tests/skull_king.browser.cjs` 通过真实双会话＋房间机器人的完整一轮、秘密叫墩、全员确认、重连、两种虎女身份、Help/Explain、禁用牌、Esc、空白取消与三秒触屏提示；320／390／768／1440px 全阶段和长姓名无横向溢出；单张手牌及最多 10 张手牌单独检查。
- 公共资源：`tests/game_assets.browser.cjs` 通过按需加载、首状态恢复、切换游戏、失败重试、CSS 顺序与重复加载回归。
- JavaScript 语法检查、`git diff --check` 通过；已执行 `python3 scripts/gen_dev_order.py`。
- 验收截图存放在 `build/skull-king-ui/`：桌面、墩末复盘、320／390px 手机、完整手机视口、Help 与最终结果。

## 2026-11-26 前端优化与 AI 联机复核

### 界面与交互

- 叫墩控件并入手牌区，先看牌再叫墩。叫墩阶段不展示空墩面，已锁定后明确显示等待状态，避免误以为还要操作。
- 去掉手牌、玩家、分数区域多余的外围卡框，用小标题与分隔线组织信息。墩末确认放在墩面旁，历史仍默认折叠并独立滚动。桌面八人桌按可用宽度采用整行或四列，手机最多四列，不使用横向页面滚动。
- 点选手牌后在手牌区覆盖半透明原地确认层，虎女提供 Pirate / Escape。底层手牌临时 inert，确认按钮获得焦点，Cancel 恢复原卡焦点，空白和 Escape 取消。交互卡不再弹出遮挡操作的触屏提示，静态指标仍支持悬停及点击三秒提示。
- 玩家使用颜色、形状和完整姓名，长姓名断行或截断并提供完整姓名提示。本人、当前行动者和赢家分别标识，轮到本人行动或确认时收起的 RC 显示红边。
- 终局按总分排序，显示全航程基础分、已兑现奖励分、总分和准确叫墩次数。Score history 可展开检查每轮每人的叫墩、赢墩、基础分、奖励及累计分，不再只显示最后一轮的得分作为最终结果。
- 最后一轮计分后进入 `final_review`，每人提交 `confirm_results` 后才切换 `game_over`。机器人仅确认自己，断线真人仍需重连确认。该状态可存档恢复，重复确认不重复计分，既有已完成的 `game_over` 存档不变。中途暂停规则与计分规则不变，Help 双语操作章节同步说明终局确认。

### AI review 结论

- **可以一起玩**：房间使用 Add Bot 添加练习机器人，支持 2–8 个房间座位、Standard 与 Quick。两席局额外存在规则里的 Graybeard，不能把它误认为另一个有策略的房间机器人。
- `SkullKingGame.bot_move` 先生成机器人自己的公开视图，再调用策略。策略只使用自己的牌、公开叫墩、当前墩面和合法牌列表，不读取其他人的手牌、秘密叫墩或未发牌库。既有隐藏信息不变性测试通过，`bot:action` 的叫墩值继续脱敏。
- 服务端调度可自动完成叫墩、合法跟色、特殊牌及虎女身份、逐墩确认、逐轮确认和本次新增的终局确认。新增真实房间处理器集成测试，分别运行真人＋1 Bot（含 Graybeard）与真人＋2 Bots 的五轮完整 Quick 对局，确认机器人不会卡在确认阶段，也不会替真人确认。
- **仅为练习级启发式，未评估强度**：叫墩使用固定手牌强度估计，出牌只比较当前局部赢家与剩余目标。没有后续座位获胜概率搜索，没有累计记牌或对手建模，也未专门优化奖励分。支持一起玩不代表具有高水平竞争力。本次不扩展或改写出牌策略，只增加终局确认动作。

### 验收记录

- 修改文件：`static/games/skull_king.html`、`static/games/skull_king.css`、`static/games/skull_king.js`、`static/game_assets.js`、`static/index.html`、`game/skull_king.py`、`game/skull_king_ai.py`、`tests/skull_king.browser.cjs`、`tests/test_skull_king.py`、`tests/test_skull_king_integration.py`、本文件。共享清单与首页仅改骷髅王资源及缓存版本，保留其他正在进行的本地修改。
- Chrome / Playwright 检查 320、390、1024、1440px：叫墩、轮到本人、等待、旁观、跟色限制、双人幽灵、8 人长姓名、单张及最多 10 张手牌、墩末、轮末、终局确认及完成状态，无游戏容器溢出或页面横向滚动。已人工查看四种宽度整页截图，以及叫墩、选牌、结算、终局和 Help 截图。截图位于忽略目录 `build/skull-king-ui/`。
- `tests/skull_king.browser.cjs` 通过：真实双会话＋服务端 Bot 的完整一轮与下一轮、秘密叫墩、刷新重连、两种虎女模式、原地确认、取消焦点恢复、Escape、空白取消、Help 中英文与章节切换、Explain 含禁用牌和无解释按钮、手机静态指标三秒提示，以及 CDP 触摸滑动不误选牌。适配既有共享 Help 弹窗和桌面 RC Explain 停靠位置，未修改共享组件。
- 本游戏规则／房间集成、前端样式资源、AI 元数据测试共 26 项通过，包含 2–8 人 × 两种模式全 Bot 完整对局。单独限定骷髅王运行 Help 合约 11 项通过。JS 语法、stub smoke 和 `git diff --check` 通过。
- 公共验收缺口：全量 Help 合约运行时被同时新增的 `modern_art` 中 `hand` Explain 静态解析断言阻断，未修改该无关游戏。`tests/game_assets.browser.cjs:50` 仍被既有首页白名单断言阻断：它只允许 `shared.js`，实际首页还加载 `shared_help.js` 和 `shared_effects.js`，因此未运行到通用失败重试／跨游戏 CSS 顺序检查。桌面 Help 中 RC 的已有 28px 折叠栏内部 2px 布局差异不属于本游戏，局部布局检查不把 portal 进去的整套 RC 当作游戏 Help 正文检查。
- 遵循本次涉及的 `DEV_GUIDE.md` 布局与交互要求，但由于上述公共测试缺口，**不宣称全项验收完成**。未检查实体 iOS / Windows 设备、所有浏览器或 AI 对战胜率，未引入商业素材、模型依赖或新全局行为。

## 2026-12-06 UI 层级与移动端优化

### 界面与交互

- 将公共 Game 标题替换为 `💀 Skull King`，删除主板内重复的游戏大标题。游戏专属标题栏样式保持 Help 与 Reconnect 同行，窄屏优先压缩标题，不改公共 CSS。
- 保留深海色牌桌与金色行动提示，用紧凑状态栏区分叫墩、出牌和结算。当前行动席位增加金色轮廓，本人姓名额外强调；每个席位直接展示赢墩／叫墩，查看牌桌即可判断其他玩家的目标。
- 卡面放大数字与主体图标，数字／角色位于左上、花色位于右上，奖励图标与名称位于底部。手机手牌固定四列、逐行展开，不引入内部横向滚动；空牌位缩短，平板八张手牌优先保持同一行，单张牌不被拉满。
- 原地确认仅覆盖选中卡牌所在的一行，避免多行手牌把确认按钮推远。虎女明确提示选择身份，保留 Pirate／Escape、Cancel、Escape 键、空白取消及取消后的焦点恢复；窗口改变宽度时同步重定位确认层。
- The crew 可折叠，收起状态在后续状态刷新时保留，牌桌上的赢墩／叫墩不受影响。姓名至多显示两行并保留完整姓名提示，历史保持默认折叠和独立滚动。
- 轮末、终局和旁观时移除空手牌区域，将得分明细放到主列、紧接墩面复盘，避免被整列玩家信息推到页面底部。逐墩、逐轮和终局的全员确认流程、游戏规则与 AI 均不变，无新增商业素材或运行依赖。

### 验收记录

- 修改文件：`static/games/skull_king.html`、`static/games/skull_king.css`、`static/games/skull_king.js`、`static/game_assets.js`、`static/index.html`、`tests/skull_king.browser.cjs`、本文件。资源清单只更新骷髅王入口与版本，首页更新清单缓存版本，保留其他游戏、共享文件及既有暂存状态中的并行修改。
- Chrome／Playwright 检查 320、390、1024、1440px：叫墩、本人行动、等待、旁观、跟色限制、Graybeard、八人长姓名、单张和十张手牌、墩末、轮末、终局确认及完成状态。游戏内容和标题栏无横向溢出，Help／Reconnect 同行；四档整页截图及选牌、轮末、终局、Help 截图已目视复核。截图保存在忽略目录 `build/skull-king-ui/`。
- `tests/skull_king.browser.cjs` 通过真实双浏览器会话与服务端 Bot 的完整一轮、下一轮及刷新重连。交互覆盖秘密叫墩、全员确认、虎女两种身份、原地确认、末行确认、选择中改变屏宽、Cancel 焦点恢复、空白／Escape 取消、crew 折叠与状态刷新、Help 双语和章节、Explain 禁用牌与无解释按钮、三秒提示以及触屏滑动不误选。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract` 的 13 项测试通过，本次全量 Help 合约不再出现上一轮记录的断言阻断。游戏脚本和浏览器回归的 `node --check`、`node scripts/smoke_load.cjs skull_king`、`git diff --check` 通过。纯 UI 改动不运行游戏逻辑或全项目测试。
- 通用资源浏览器回归仍在 `tests/game_assets.browser.cjs:50` 被既有首页脚本白名单阻断：断言只允许 `shared.js`，首页已有 `shared_help.js` 与 `shared_effects.js`。未修改无关断言，通用资源失败重试和跨游戏样式顺序未完成本轮验证；骷髅王独立回归已验证自身按需加载与首状态恢复。
- 本次已检查的布局与交互符合 `DEV_GUIDE.md`，没有新增游戏特例；因上述公共验收缺口，**不宣称全项验收完成**。未实测实体 iOS／Android／Windows、其他浏览器、全部游戏流程或 AI 强度。

## 2026-12-07 按局势排序的 Hint

### 功能与范围

- 在 Help 问号左侧加入文字 Hint，桌面与手机均与 Help、Reconnect 保持同行，空间不足时优先压缩游戏标题。通过现有 `skullKingDialog` 挂载点按需插入独立提示弹窗，避免游戏面板样式影响被 RC 临时挂入弹窗的共享控件。
- Hint 只读本人手牌、服务端下发的合法行动／合法牌、公开叫墩、当前墩面与公开得分。最多给出三项有序建议，每项同时说明当前目标、出牌理由与风险；不会选牌、锁定叫墩、出牌或代替玩家确认。
- 叫墩阶段结合人数、王牌和角色牌估计可赢墩数，给出优先值与相邻备选，说明准确得分、偏差罚分及零叫风险。锁定后只提示等待，不推断其他玩家尚未公开的叫墩。
- 出牌阶段先排除不合法手牌，再按还缺／已达／超过叫墩目标排序。需争墩时优先较小的当前领先牌，目标已达时优先趁仍落后卸掉较强牌；首引使用牌力估计，明确区分当前领先与最终获胜。若每墩都必须赢或准确目标已不可达，会说明原因与止损方向。
- 提示覆盖跟色、虎女的 Pirate／Escape 身份、全逃跑首张获胜、美人鱼与骷髅王反杀、相同角色先出者胜、当前奖励的条件兑现，以及后续公开仍缺墩的玩家。未知暗牌始终被标为不确定，不把暂时领先或低牌当作必胜／必输。
- 等待、旁观、逐墩／逐轮／终局确认和已结束状态各有对应提示；已确认者只等待，终局复盘使用全航程基础分与奖励分。断线或行动确认期间展示状态提醒，收到新状态自动更新，保持提示正文滚动位置。
- 中英文沿用 Help 语言偏好，切换语言不改变选择。弹窗支持 Close、点击遮罩、Escape、Tab／Shift+Tab、焦点恢复；关闭 Hint 不会取消底层已选手牌或叫墩。离房／切换游戏时关闭弹窗并清空内容。规则、后端、房间机器人策略及 AI 标记均不变。

### 验收记录

- 修改文件：`static/games/skull_king.html`、`static/games/skull_king.css`、`static/games/skull_king.js`、新增 `static/games/skull_king_hints.js`、`static/game_assets.js`、`static/index.html`、`tests/skull_king.browser.cjs`、新增 `tests/skull_king_hints.cjs`、本文件。Hint 依赖先于主脚本加载，更新游戏资源与首页清单缓存版本，保留其他游戏、共享文件及既有暂存状态中的并行修改。未引入商业素材、模型或新依赖。
- `node --test tests/skull_king_hints.cjs` 的 14 项测试通过：叫墩估计与零叫风险、合法牌过滤、需争墩／目标已达／超过目标／目标不可达、虎女双身份、Graybeard、确认阶段、终局累计、双语、输入不变及隐藏信息访问保护。客户端公开墩面胜负判定与服务端 `resolve_trick` 对照 33,306 组组合一致，涵盖王牌、逃跑、相同角色及美人鱼／海盗／骷髅王组合。
- `tests/skull_king.browser.cjs` 通过真实双会话＋服务端 Bot 的完整一轮、下一轮与重连，覆盖 Hint 懒加载、按钮位置、叫墩锁定前后、各阶段实时更新、断线／请求确认提醒、双语、保留选牌／叫墩、Escape／Close／遮罩、双向键盘焦点循环、触摸打开、正文滚动保持及切换游戏清理。原有虎女、全员确认、Help／Explain、三秒提示和触摸滑动不误选回归保持通过；静态指标触屏检查改用 Playwright 的稳定定位 `tap()`，避免滑动结束后旧坐标误点。
- Chrome／Playwright 检查 320、390、1024、1440px：游戏标题栏、叫墩与出牌 Hint、中英文、长姓名和各结算阶段，无本游戏内容溢出或页面横向滚动，Hint／Help／Reconnect 同行。四档 Hint 截图及手机／桌面标题栏截图已目视复核，截图保存在忽略目录 `build/skull-king-ui/`。
- `python3 -m unittest -v tests.test_frontend_style_assets tests.test_help_contract` 运行 16 项、通过 14 项、跳过 2 项；跳过原因是现有猫岛与 Sky Team 使用默认 Explain 属性，与本次修改无关。相关四个 JS／测试文件及资源清单的 `node --check`、两个游戏脚本的 stub smoke、暂存与未暂存差异的 `git diff --check` 通过。未修改后端规则，未运行全量游戏逻辑测试。
- 通用 `tests/game_assets.browser.cjs:50` 仍被既有首页脚本白名单阻断：只允许 `shared.js`，实际还有 `shared_help.js` 与 `shared_effects.js`。因此未完成通用资源失败重试和跨游戏 CSS 顺序复核；本游戏依赖顺序、懒加载与重连状态已由专项浏览器回归验证。Hint 布局检查只覆盖提示标题栏与正文，不把共享 RC 的 portal 当成本游戏内容；没有修改共享 RC 的既有 28px 折叠栏布局。
- 本次已检查的布局与交互符合 `DEV_GUIDE.md`，无新增游戏特例；由于公共资源回归阻断和上述合约跳过，**不宣称全项验收完成**。未实测实体 iOS／Android／Windows、其他浏览器、所有游戏流程或建议策略胜率，Hint 明示为可解释启发式而非保证最优行动。

## 2026-12-09 Hint 迁移到共享对话框

- 删除 `skullKingDialog` 模板里的 `<dialog id="skullKingHintDialog">`（含 `data-sk-hint-lang` 语言按钮、Close、标题栏）以及脚本里的 `openHint / closeHint / renderHint`、cancel / close / click / Tab 焦点循环监听和只重绘 Hint 的 `obg:help-lang` 监听，改用 `shared_help.js` 的 `obgCreateHint`（`skullKingHintWidget`，`className: "skull-king-hint-dialog"`）。`render(lang)` 把 `lang` 传给 `getSkullKingHints(view, lang)` 并返回 HTML 字符串（原 DOM 构建改为字符串 + `escapeHint`），条目仍带 `data-hint-type`、`.skull-king-hint-priority`、`.skull-king-hint-notice` 等类名。
- 打开时的清理（退出 Explain、关闭 Help、隐藏 tooltip）放进 `onOpen`；状态变化调用 `refresh()`；`clearState()`、切换游戏与 Help 按钮改为 `close()`；Escape 判断改为 `isOpen()`；Explain 的 bypass 里 `#skullKingHintDialog` 改为 `.obg-hint-dialog`。焦点循环、遮罩、Escape、焦点归还与 `aria-expanded` 由共享组件 / 原生 `<dialog>` 负责。
- CSS：删除旧外壳规则（宽度 / 最大高度 / 边框 / 圆角 / 遮罩 / `.skull-king-hint-heading` / `.skull-king-hint-controls` 及其按钮 / `.skull-king-hint-body`），保留全部正文样式；对话框只保留浅色背景与字号，文字颜色写在 `.obg-help-body` 上，标题栏沿用共享深色样式。
- 修改文件：`static/games/skull_king.js`、`static/games/skull_king.html`、`static/games/skull_king.css`、`tests/skull_king.browser.cjs`。`static/game_assets.js` 中 `skull_king` 的 `scripts`（`skull_king.js`）、`styles`、`markup` 需要升级 `?v=`。
- 验收：`node --check` 通过；`node --test tests/skull_king_hints.cjs` 14/14；`node tmp/hint_check.cjs skull_king 2` 42/42，并目视复核 320 / 390px 截图。
- 未验证：`tests/skull_king.browser.cjs` 已按共享对话框更新选择器（`dialog.obg-hint-dialog`、`.obg-help-body`、`[data-obg-help-lang]`、`.obg-help-close`），并删掉"切换游戏后正文清空"这一条不再成立的断言，但本机没有 Playwright，未运行；后端测试未运行。

## 2026-12-09 Hint 文案精简

- 按 `tmp/hint_concise_brief.md` 只改文案：每条建议＝一句"现在做什么"＋一句"为什么"。叫墩标题去掉"· 优先考虑 / · 备选"标签，只留叫墩数；理由改成"这手牌大约能赢 N 墩：海盗旗 X 张，能争墩的角色牌 Y 张。"加一句得分风险，不再出现"粗估 / 估计 / 启发式"。
- 目标状态（还差几墩 / 已够墩 / 已多赢）从每条建议移到摘要，不再重复三遍；每条建议只留"当前牌面领先或落后 + 还剩几位"和一句取舍理由，特殊牌（虎女声明、全逃跑、美人鱼与骷髅王、墩上奖励）保留为短句。说明行去掉"启发式"，保留"不保证结果"和"Hint 不会替你锁定"。建议顺序、合法牌过滤、胜负判定和 HTML / CSS 结构都没有改。
- 修改文件：`static/games/skull_king_hints.js`、`tests/skull_king_hints.cjs`（更新断言文案）。`static/game_assets.js` 中 `skull_king` 的 `scripts`（`skull_king_hints.js`）需要升级 `?v=`。
- 验收：`node --check` 通过；`node tests/skull_king_hints.cjs` 14/14；`node tmp/hint_check.cjs skull_king 2` 46/46。`tests/skull_king.browser.cjs` 仍断言 1/2/3 序号、"Your turn … Aim to duck"、轮到你 / 已锁定 / 尚未开局，本机没有 Playwright，未运行。


## 2026-12-17 Help 与 Hint 面向新手重做

### 功能与范围

- Help 重写为 8 个 tab：基本规则（赢 / 每回合做什么 / 重点三句）、上手流程、牌和轮次、叫墩和出牌、特殊牌、计分和奖励、双人和灰胡子、线上操作。新增首章「上手流程 / Quick start」，用四步讲清一轮怎么走，并把带红色编号的手机版实拍截图直接内嵌在对应步骤段落里（叫墩、出牌、墩末确认），编号与图例一一对应，不另设界面导览章节。
- 虎女选身份、轮末计分两张截图分别放在「特殊牌」「计分和奖励」章节。计分与奖励改用表格。图标统一写成「名称(emoji)」。删掉讲解 Hint 按钮的段落。中英文文案改成讲人话的短句，文本里不再用分号串联碎句。
- 截图资源：`static/assets/skull_king/help-bidding.png`、`help-play.png`、`help-tigress.png`、`help-review.png`、`help-scores.png`，均为 390px 手机版 2x、按相关区域裁剪，采集时收起 Room Control。样式 `.sk-help-figure`、`.sk-help-legend`、`.sk-help-table` 追加在 `static/games/skull_king.css`。
- Hint 保留原有胜负判定、合法牌过滤、叫墩估计与排序逻辑，只改文案并新增字段：顶部加步骤标签（`model.step`，如「第 1 步 · 叫墩」）、每条建议带「怎么操作 / How to play it」并指向界面上要点哪个按钮、跟色与同角色先出者胜改用讲人话的解释、play 项新增 `leads` 布尔字段供测试对照服务端。Hint 按钮改为 `💡 Hint`，仍在 Help 左边；对话框标题加 💡。
- 升版本：`static/game_assets.js` 的骷髅王条目 `skull_king_hints.js?v=3`、`skull_king.js?v=7`、`skull_king.css?v=7`、`skull_king.html?v=7`；`static/index.html` 的 `game_assets.js?v=562`。
- 规则、后端、房间机器人策略、Explain 与 AI 标记不变。

### 验收记录

- 修改文件：`static/games/skull_king.js`、`static/games/skull_king_hints.js`、`static/games/skull_king.css`、`static/games/skull_king.html`、`static/game_assets.js`、`static/index.html`、`tests/skull_king_hints.cjs`、`tests/skull_king.browser.cjs`、`tests/test_skull_king_integration.py`、新增 5 张 `static/assets/skull_king/help-*.png`、本文件。
- `node --test tests/skull_king_hints.cjs` 15/15 通过。新增步骤标签、「怎么操作」提示、讲人话的跟色说明断言；客户端公开墩面胜负判定与服务端 `resolve_trick` 对照 33,306 组组合改用 `item.leads`。
- `python3 -m unittest tests.test_help_contract tests.test_hint_contract tests.test_frontend_style_assets tests.test_skull_king_integration` 运行 31 项，全部通过、跳过 4 项（跳过的是 azul_sintra、cascadia、isle_of_cats、sky_team 使用默认 Explain 属性，与本次修改无关）。新增 `SkullKingHelpContractTests` 4 项：💡 且 Hint 在 Help 左侧；10 处图片引用对应 5 个存在的文件、10 个图例、至少 6 个表格；quickstart 排最前且 Help 块内不出现 "Hint"；相关 CSS 选择器存在。
- `tests/skull_king.browser.cjs` 完整通过（Chrome 159 + Playwright，测试服务器用独立数据目录）：真实双会话加 Bot 打完一轮、下一轮与重连；Help 切换 quickstart / specials、3 张图与 3 个图例、图片加载完成；Hint 按钮含 💡；四档宽度 bounds 无溢出。
- 两处既有断言按 Chrome 159 的实际行为改稳，约束没有放宽：其一，`close` 事件是异步派发的，`aria-expanded` 改为等待它变为 `false`；其二，模态对话框 Tab 走完最后一个元素后焦点会先停在 `<body>` 一次再绕回，改为每个方向至多允许一次 body 停靠、其余必须留在弹窗内，且任何一次都不能聚焦弹窗背后的元素。用 `git archive HEAD` 导出的未改动副本对照：HEAD 同样在 `aria-expanded` 断言失败，加等待后同样在 Tab 断言失败，说明这两处与本次 Help / Hint 改动无关。
- 目视复核 320、390、1024、1440px：Help 的基本规则、上手流程、特殊牌、计分和奖励（中英文），Hint 的叫墩与出牌（中英文）。没有横向溢出或页面报错，内嵌图片与编号图例完整。截图在忽略目录 `build/skull-king-ui/`（`acc-*.png`、`hint-*.png`、`help*.png`）。
- 其他检查：`node --check` 通过；`node scripts/smoke_load.cjs skull_king` 输出 `LOAD_OK`；`git diff --check` 无问题。
- 未验证与例外：没有跑全量游戏逻辑测试（后端规则未改）；没有实测实体 iOS / Android / Windows 或其他浏览器；通用 `tests/game_assets.browser.cjs` 没有运行。Playwright 用的是 `tmp/flip7-qa/node_modules/playwright` 副本，测试服务器使用独立 `.data`，没有写入仓库根 `.data`。
- 本次已检查的布局与交互符合 `DEV_GUIDE.md`，没有新增游戏特例；因为上述未跑项，不宣称全项验收完成。

## 2026-12-19 Help 精简与表格排版修复

### 问题与原因

- 320px 下 Help 的表格显示错乱。角色牌强弱表是三列，手机宽度下第一列只有 66px，牌名被拆成「骷髅王 / Skull / King( / 💀)」，奖励列只有 50px，「每张 10 分」被拆成两行，行高不齐。
- 根因是共享 Help 样式给正文设置了 `overflow-wrap: anywhere`，表格单元格继承了它。加上没有固定列宽，浏览器按内容分配三列。
- 文案整体偏长，8 个 tab 里有重复，角色牌强弱在「牌和轮次」和「特殊牌」各讲了一遍。

### 修改

- 表格：角色牌强弱从三列表格改成短句列表。计分和奖励保留表格，改为两列固定宽度（62% 和 38%）、`table-layout: fixed`、`overflow-wrap: break-word`，单元格不再从词中间断开。
- 结构：从 8 个 tab 精简到 6 个（基本规则、上手流程、牌和大小、叫墩和跟色、计分和奖励、双人局）。删除「特殊牌」和「线上操作」两个 tab，把虎女选身份并入「牌和大小」，取消选牌、灰牌原因、全桌确认这些非显而易见的行为留在「上手流程」的图例里。
- 文案：基本规则三句各压到一句，四步流程每步一句，图例统一成粗体名称加一句短说明，新手常犯错从三条减为两条。Help 配置文本从约 19.4K 字符降到约 12.8K。
- 版本：`skull_king.js?v=8`、`skull_king.css?v=8`，`static/index.html` 的 `game_assets.js?v=578`。Hint 未改。

### 验收记录

- 修改文件：`static/games/skull_king.js`、`static/games/skull_king.css`、`static/game_assets.js`、`static/index.html`、`tests/skull_king.browser.cjs`、`tests/test_skull_king_integration.py`、本文件。
- `node --test tests/skull_king_hints.cjs` 15/15 通过。`node scripts/smoke_load.cjs skull_king` 输出 `LOAD_OK`。
- `python3 -m unittest tests.test_help_contract tests.test_hint_contract tests.test_frontend_style_assets tests.test_skull_king_integration` 运行 31 项，全部通过、跳过 4 项（其它游戏的默认 Explain 属性）。静态合约改为断言 4 处表格和 4 处两列声明。
- `tests/skull_king.browser.cjs` 完整通过。新增断言：计分页两张表都是两列，320/390/1024/1440px 下没有单元格溢出。
- 探测脚本在 320、390、1024、1440px、中英文、全部 5 个 section 下检查：对话框和正文没有横向溢出，表格单元格 `scrollWidth <= clientWidth`，没有页面报错。目视复核 320px 和 1440px 的计分表格，以及中英文上手流程页。截图在忽略目录 `build/skull-king-ui/`（`v2-*.png`）。
- `git diff --check` 无问题。
- 未验证：实体 iOS / Android / Windows 与其他浏览器、全量后端游戏逻辑测试、通用 `tests/game_assets.browser.cjs`。因为这些未跑项，不宣称全项验收完成。
