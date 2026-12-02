# Task 208: 海盐折纸 · Sea Salt & Paper

## 范围与实现

- 原版基础游戏，2–4 人，58 张牌，不包括扩展。
- 游戏规则与私有状态：`game/sea_salt_paper.py`。
- 卡牌数据：`game/assets/sea_salt_paper/catalog.json`。
- 前端：`static/games/sea_salt_paper.js`、`.html`、`.css`，经 `static/game_assets.js` 按需加载。
- 规则事实核对参考：https://github.com/thoun/seasaltpaper ，仅参考规则与牌表，不使用其代码或商业图片。
- BGG：https://boardgamegeek.com/boardgame/367220/sea-salt-and-paper 。已查询 averageweight=1.4973，显示 1.50。

## 状态、计分与隐私

- 抽两张留一张，或拿取弃牌堆顶。对子效果包括抽牌、再次抽取、弃牌回收和随机偷牌。
- 至少 7 分才可 Stop 或 Last Chance，轮末必须全员确认，终局也须全员确认。
- 手牌、已打对子、收集牌、倍增牌及美人鱼共同生成实时牌分。颜色奖励按 Last Chance 规则另行结算。
- 自己的手牌及 `breakdown` 在所有阶段均可见，与当前行动者无关。
- 对手手牌和实时私有分数保持隐藏，只有规则要求亮牌或轮末结算时才公开。
- 服务端负责合法动作、步数、防重放、牌效与计分。前端只展示服务端分数，不重复实现规则计分。
- 序列化保留私有牌与随机状态，进行中存档不可公开下载或克隆，只允许原座位凭证重连。

## AI

- 用边际得分、对子潜力和牌效评估可选抽牌、弃牌及回收。
- 根据自身牌分、公开信息与叫停收益选择 Stop 或 Last Chance。
- 不读取其他玩家的隐藏手牌或未抽取的牌库顺序。

## 2026-11-29 手牌与实时得分可见性修复

### 原因

- 先前把抽牌区放在手牌上方，实时分数只混在状态提示的一行中。
- 玩家列表显示的是已结算总分，容易被误认为实时牌分。
- 已打出的对子缩成小图标，牌名与颜色不直观，看起来像拿到的牌消失了。

### 界面调整

- 顶部个人区始终显示自己的手牌和计分，等待其他玩家时也不隐藏。
- 明确分开 Round points（本轮实时牌分）、Banked total（已结算总分）与 Color bonus（最后机会颜色奖励）。
- 常显对子、收集、倍增、美人鱼四类分数，展开明细可看数量、单类分数及颜色统计。
- 个人已打对子独立展示完整牌面，包括颜色、牌名、图标和每组一分，不再只用玩家列表里的小图标代替。
- 抽取、回收、偷取或对子奖励带来的新手牌显示 NEW 与 Just received，在同轮后续状态保留，换轮清除。
- 桌面将个人区与公共抽牌区并排，手机优先展示个人区，不增加外层嵌套面板。
- Help 新增中英双语的“我的牌与得分”页签。分数、牌面和对子都可 Explain，静态信息支持悬浮或触摸提示。
- 升级三项资源版本及首页 manifest 版本，避免浏览器继续使用旧界面。

### 本次变更文件

- `static/games/sea_salt_paper.js`、`static/games/sea_salt_paper.html`、`static/games/sea_salt_paper.css`。
- `static/game_assets.js`、`static/index.html`。
- `tests/sea_salt_paper.browser.cjs`、本设计文档。
- 不修改海盐计分规则、共享布局或其他游戏。工作区已有其他游戏的未提交变更保持不动。

### 验收记录

- Chrome 真浏览器 320、390、1024、1440px 检查普通手牌、完整已打对子、等待回合及大牌量情况。
- 每种宽度自动检查页面横向滚动、元素溢出、同级重叠、Help/Reconnect 同行，目视复核四宽度实时牌分截图。
- 真实双浏览器房间验证抽两张、留企鹅、牌分从 0 更新到 1、已结算总分仍为 0、结束回合、等待他人及刷新凭证重连。
- 后端产生的状态快照验证鱼对子抽牌后完整对子与实时分数、NEW 标记、换轮清除标记和归零，明细展开状态保留。
- 验证对子选择、Cancel、Escape、模拟滑动不误选，中英 Help 页签、Explain、移动端提示更新及 3 秒消失。
- `tests/sea_salt_paper.browser.cjs` 通过，无浏览器脚本错误，且对手隐藏手牌不泄漏。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract` 13 项通过。
- JS 语法检查、海盐 stub smoke 及 `git diff --check` 通过。此修复仅改 UI，不运行无关游戏规则测试。
- 本次涉及的 DEV_GUIDE 布局与交互验收通过，无新增 UI 例外。实体 iOS、Android、Windows 字体与读屏未实测，不能声称全平台验证。
- 四款新游戏的整体开发任务尚未完成全部交付验收，本记录只覆盖本次海盐可见性修复，不代表全仓测试全部通过。

## 2026-11-30 手机紧凑布局与 Help 头部

### 布局与交互

- 手机端压缩分数条、caption、卡牌与公共抽牌区的高度，保持手牌、实时牌分和完整已打对子始终可访问。
- 卡牌采用三列两行信息布局，牌名独占一行，避免 Lighthouse 被拆成难读的碎片。图标、颜色和 NEW 标记仍保留，不继续缩小文字来强塞更多列。
- 目标分数并入 Banked total。四类得分组成移入可展开的 Score breakdown，替代先前常显的重复分数组成。
- Players 与 Table journal 默认收起，展开状态不随局内刷新丢失。无已打对子时不再占用空白区。
- 保留原地对子确认、Cancel、Escape、Explain、提示与滑动不误选。选择手牌不跳回页首，大手牌随整页自然展开，不引入手牌内部滚动视口。
- 海盐、政变、遥远之地、多米诺王国共同启用紧凑 Help。中、英、Close 在顶部标题栏靠右同行，正文独立滚动，页签不随正文滚走。实现与跨游戏验收见 `designs/task185.md` 的 2026-11-30 记录。

### 单屏实测

Chrome 触摸上下文，RC 按开局约定收起，得分明细／玩家／日志默认收起。以下为从视口顶部算起的整个 Game 面板底边，已包含公共顶栏占用：

| 状态 | 320×568 | 320×640 | 390×667 | 390×844 |
| --- | --- | --- | --- | --- |
| 六张手牌、两组已打对子、本人行动 | 567px | 567px | 566px | 566px |
| 六张手牌、两组已打对子、等待他人 | 523px | 523px | 522px | 522px |
| 七张手牌、对子打出前 | 624px | 624px | 623px | 623px |
| 抽两张后选牌并显示弃牌确认 | 638px | 638px | 637px | 637px |

- 390px 两种高度及 320×640 的上述场景可在一屏查看，320×640 选牌确认按钮底边为 595px。
- 320×568 六张手牌的常规状态可在一屏查看。七张手牌、选牌确认、展开明细、较多已打对子、回收长列表和结算内容允许自然纵向滚动，不隐藏手牌或进一步挤小字号来强求单屏。
- 数值记录与截图位于忽略目录 `tmp/sea-salt-paper/browser/`，测试自动写出 `mobile-measurements.json`。

### 文件与验收

- 本次海盐修改：`static/games/sea_salt_paper.js`、`static/games/sea_salt_paper.html`、`static/games/sea_salt_paper.css`、`tests/sea_salt_paper.browser.cjs`、本文件。
- Help 及资源清单修改：`static/games/shared_help.js`、`static/games/compact_help.css`、四款游戏 JS、`static/game_assets.js`、`static/index.html`、`tests/short_games_help.browser.cjs`、`designs/task185.md`。未修改公共 CSS、计分规则、AI 或其他游戏行为，保留已有并行改动及其暂存状态。
- 海盐浏览器回归覆盖真实双浏览器抽取／保留／结束回合／等待／刷新重连、私有手牌、实时得分、NEW、完整对子、展开状态、原地确认、选择保留滚动位置、Cancel／Escape、滑动不误选、Help／Explain／提示。
- 320、390、1024、1440px 检查页面横向滚动、元素溢出、相邻重叠、Help／Reconnect 同行，并目视复核截图。另测 320×568、320×640、390×667、390×844 的实际视口高度。
- 前端样式与 Help 契约 13 项、共享 Help／Explain 浏览器 35 项、四游戏 Help 浏览器、海盐浏览器、改动 JS 语法、四游戏 stub smoke 和 `git diff --check` 通过。仅修改 UI，不运行游戏规则测试。
- `tests/game_assets.browser.cjs:50` 仍被既有首页脚本白名单阻断：只允许 `shared.js`，而首页早已包含 `shared_help.js` 和 `shared_effects.js`。未改无关断言，不能声称全仓或 DEV_GUIDE 全部验收完成；本次四游戏真实懒加载由专门 Help 浏览器回归覆盖。
- 未实测实体 iOS／Android、Safari、Windows 字体、读屏及浏览器工具栏动态高度；大牌量与展开明细自然滚动是保留的布局例外。
- 本次未暂存 diff 的 `git diff --check` 通过。额外检查现有暂存区时，四款游戏的 `tests/test_*.py` 各有一个既有 EOF 空行警告；这些规则测试不属于本次 UI 修改，未改动或重新暂存。

## 2026-11-30 牌面常显简短效果

### 展示方式

- 参考大嘴鸟 `static/games/tucano.js` 的短效果与分格计分条，不复制其素材、不修改其实现。
- 所有正面大牌底部常显简短效果，覆盖手牌、抽两张的待选牌、弃牌堆顶、回收列表、自己的已打对子和公开手牌，不再必须打开 Help 或 Explain 才知道牌效。
- 螃蟹、小船、鱼显示对子 1 分与回收／再抽取／抽一张。鲨鱼和游泳者显示配对对象、1 分与随机偷一张。灯塔、鱼群、群落、船长显示对应图标、牌名与每张加分。美人鱼显示每张使用一个不同颜色、每牌 1 分以及四张立即获胜。
- 贝壳、章鱼、企鹅、水手参照大嘴鸟显示 `1–N cards → pts` 与逐格总分，分别为 `0/2/4/6/8/10`、`0/3/6/9/12`、`1/3/5`、`0/5`。这是按数量索引的整组得分，不是每张的边际得分；浏览器回归直接从后端 COLLECTIONS 读取期望值防止展示漂移。
- 手中卡牌与弃牌顶统一使用同一牌面渲染。弃牌 Explain 同时解释拿取动作与该张牌效果，保留原地 Take／Cancel、双语 Help 固定头栏、Explain、Escape 和静态信息提示。
- 短效果与名称、颜色分区，通过细线区分。手机继续三列，效果字号 10px、名称 11px，允许完整换行，不裁切文字或在卡牌内滚动。计分值禁止拆行，避免 10／12 显示成上下两位数字。

### 文件与验证

- 修改文件：`static/games/sea_salt_paper.js`、`static/games/sea_salt_paper.css`、`static/game_assets.js`、`static/index.html`、`tests/sea_salt_paper.browser.cjs`、本文件。海盐 JS／CSS 升至 v5，首页 manifest 升至 v359。不修改后端计分、AI、共享 CSS 或其他游戏。
- Chrome 320、390、1024、1440px 检查普通手牌和全部 14 种牌效，目视复核四宽截图；自动检查卡内信息、计分格、卡牌之间的溢出与重叠、页面横向滚动及 Help／Reconnect 同行。
- 浏览器回归通过：全部正面牌都有效果、四类计分阶梯与后端一致、两位数不折行、点弃牌效果仍触发原地确认、弃牌 Explain 包含自身效果、真实抽取／保留／等待／刷新重连、手牌隐私、实时分数、NEW、对子选择／取消／Escape、滑动不误选、选择不跳页、Help／Explain／提示。无页面脚本错误。
- `python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract` 13 项、海盐 JS／测试脚本与资源清单语法、海盐 stub smoke、`git diff --check` 通过。本次为 UI 修改，不运行游戏逻辑测试；未重跑前一节记录的既有失败通用资源测试。
- 新增常显牌效后，同一六张手牌＋两组对子场景：390px Game 面板底边为 654px，含公共顶栏可放入 390×667；七张手牌 738px、抽牌并选择 752px，均可放入 390×844。320px 三种状态分别为 655／739／753px，320×568／640 需要自然纵向滚动；不再沿用上一节无牌效时 567px 单屏承诺。截图及最新尺寸记录位于忽略目录 `tmp/sea-salt-paper/browser/`。
- 已遵循本次 DEV_GUIDE 布局与交互要求。保留例外为小高度手机、更多手牌／对子或展开明细时整页纵向滚动，不压缩为手牌内部小视口。实体 iOS／Android、Safari、Windows 字体和辅助技术未测，不能宣称全平台验证或全仓检查通过。

## 2026-12-02 特殊能力图标

- 牌名右侧增加独立能力图标，保留原有牌种大图案、配对条件和简短牌效，不用图标代替必要文字。螃蟹回收弃牌用 ♻️，小船再次抽取用 🔁，鱼抽一张用 🎴，鲨鱼／游泳者随机偷牌用 🖐️，美人鱼颜色计分用 🎨，灯塔／鱼群／群落／船长额外加分用 ➕。收集牌保留原有计分阶梯，不误标成可发动能力。
- 当前是原版基础牌表，没有代替其他牌种的百搭牌；美人鱼仍按不同颜色数量计分，没有增加或修改能力。🎨 的 Help、Explain 和辅助标签都明确区分颜色计分与百搭。
- 所有正面大牌继续共用 `cardFace`，手牌、待选、弃牌、回收列表、已打对子及亮牌使用相同图标。图标带 `role="img"` 和文字辅助名称；不可操作的牌沿用悬停／轻触完整说明与 3 秒消失。可选牌的图标不另设按钮或提示，点击仍选择该牌，避免吞掉拿牌或配对操作。
- Help 新增中英 Effect icons 页，逐一列出图标名称、发动条件和效果。卡牌及弃牌 Explain 包含图标含义，同时保留随机偷取、对子发动和每张加分条件。
- 图标放在已有牌名行内，12px，牌名 11px，手机三列和牌效 10px 不变。最长 Lighthouse 在四档宽度均保持单行；常见手机场景高度与上一节相同，不新增单独的能力栏。小高度手机、大牌量和展开明细仍自然纵向滚动。
- 本轮文件：`static/games/sea_salt_paper.js`、`static/games/sea_salt_paper.css`、`static/game_assets.js`、`static/index.html`、`tests/sea_salt_paper.browser.cjs`、本文件。海盐 JS／CSS 升至 v6，首页 manifest v372。保留工作区已有 Kingdomino 和其他游戏改动，不修改游戏规则、卡表、AI、公共 CSS 或 HTML 模板。
- Chrome 320／390／1024／1440px 目视复核全部 14 种牌面与新增图标，自动检查卡名／图标、牌面／计分格溢出与相邻重叠、整页横向滚动及 Help／Reconnect 同行；另覆盖 320×568／640、390×667／844 常见决策与大牌量自然滚动。截图与高度记录在忽略目录 `tmp/sea-salt-paper/browser/ability-icons-*.png`、`mobile-measurements.json`。
- `tests/sea_salt_paper.browser.cjs` 通过：十种能力牌的图标与辅助标签、最长牌名单行、集合牌无错误能力标记、点击图标仍选手牌或弃牌且不弹独立提示、美人鱼／偷牌图标 Explain、静态已打牌轻提示及 3 秒消失、中英图例。原有真实抽取／留牌／等待／重连、隐藏信息、得分、对子、NEW、取消／Escape／滑动与选择不跳页继续通过。
- `tests/short_games_help.browser.cjs` 四款四宽回归、前端样式／Help 合约 13 项、海盐 JS／浏览器脚本语法、海盐 stub smoke、`git diff --check` 通过。UI-only 不运行无关后端逻辑测试；通用资源浏览器测试本轮未重跑，沿用此前记录的既有失败，不宣称全仓通过。
- 本次范围按 DEV_GUIDE 完成布局与交互验收。保留上述自然纵向滚动例外，实体 iOS／Android、Safari、Windows 字体及读屏未实测，不声称全平台验证。
