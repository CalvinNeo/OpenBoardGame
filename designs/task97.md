# Task 97 — The Castles of Burgundy（勃艮第城堡）

## 范围与依据

新增 `castles_of_burgundy`，支持 2–4 人、房间机器人、旁观与存档恢复。采用 2011 基础版规则、所有玩家使用标准 1 号领地与中央起始城堡；包含六类板块、八种建筑和全部 26 张知识板块。不包含其他领地、扩展与单人模式。

核对 [Ravensburger / alea 原版英文规则书（存档）](https://cdn.1j1ju.com/medias/04/f5/f9-the-castles-of-burgundy-rulebook.pdf)。规则文字重新归纳，棋盘自行用 CSS / SVG 绘制，只用文字、颜色和 Emoji，不使用商业 UI 或原版美术。

## 规则与状态机

- 共 A–E 五阶段，每阶段五轮；每轮公开投掷每人两颗骰子和一颗公共白骰。白骰将本轮货物放到对应货站，不能作为玩家行动骰。
- 玩家按本轮开始时的船只顺序，连续完成两个骰子行动；船只改变下一轮顺序，同格后来者排在上方。起始顺序随机，依次获得 1–4 工人。
- 四种主行动：按骰点从货站拿板块到三格仓库；按骰点将仓库板块放入领地；卖出某一骰点的全部货物；用任意骰子取得工人。工人可调整骰点，1 与 6 相邻；服务端计算最少工人费用并在确认前展示。
- 领地放置检查颜色、空位、与已建板块相邻；同一城市不能有重复建筑，知识 1 例外。仓库满时必须明确选择要丢弃的旧板块。
- 每回合另可花 2 银币购买一次黑市板块；知识 6 扩展购买来源。使用 `End Turn` 保留两颗骰子用完之后购买的机会。
- 建筑、城堡与船只产生即时待选步骤，必须先处理或明确跳过允许放弃的奖励，再继续普通行动。市政厅、城堡引发的连锁逐步处理。船只取货明确选择货站和可容纳的种类，最多保留三种货物。
- 畜牧按同一牧场内相同动物累计得分；知识 7 按实际计分的板块数量加分。区域完成按大小 1 / 3 / 6 / 10 / 15 / 21 / 28 / 36 加本阶段 10 / 8 / 6 / 4 / 2 分；每色第一、第二位完成者领取相应人数奖励。
- 每阶段结束发矿山收入与知识 2 奖励。每一轮结束进入 `round_end`，保留刚完成的局面、收入与分差；全员点击 `Next Round` 后才继续，机器人仅确认自己的席位。末轮显示最终分项与胜者。
- 终局计入未售货物、银币、每两工人及知识板块；同分先比较领地空格更多者，再比较最终行动顺序中更靠后者。原版英文印刷为更少空格，按 [Yucata 规则中的勘误](https://www.yucata.de/en/Rules/CastlesOfBurgundy)更正。

## 服务端实现

- `game/castles_of_burgundy_data.py`：1 号领地坐标、骰点、区域，板块与知识说明，人数对应货站配给，严格 action / config schema。
- `game/castles_of_burgundy.py`：初始化、纯字典状态、确定性随机、合法动作与费用、待选步骤、计分、机器人、深拷贝保存恢复。
- 所有动作在副本验证与执行，失败不扣资源、不消耗骰子、不污染市场或回合；拒绝观众、非当前玩家、错误阶段及类型不正确的请求。
- 公开视图包含所有已公开的骰子、板块和玩家领地；隐藏未来供给顺序和随机状态。仅当前可操作玩家获得合法动作详情。
- 接入 `game/definitions.py`、`game/tags.py`；运行 `scripts/gen_dev_order.py` 更新开发顺序。

## 前端实现（FRONTEND.md / task40.md）

- 独立 `static/games/castles_of_burgundy.js`，IIFE 私有作用域；全局接入函数使用 Burgundy 前缀。独立 `static/castles_of_burgundy.css`，类名以 `burgundy-` 限定。`app.js` 只增加面板显示及渲染分发。
- 酒红与浅羊皮纸风格；🏰 城堡、⛵ 船只、⛏️ 矿山、📜 知识、🏘️ 建筑、动物 Emoji；🪙 银币、👷 工人、⭐ 分数，类型同时配文字以便辨识。
- 桌面左侧六角领地，右侧骰子与行动；公共货站紧凑排列。玩家领地可切换查看，知识说明、回顾、日志放可折叠或限高滚动区。移动端使用 `Estate` / `Depots` 标签切换，下方保留行动区和所选面板；拿取、购买及船只效果自动切换到货站。货站两列，禁止横向滚动、文字溢出和模块覆盖。
- 点击骰子、市场／仓库板块、目标六角格后显示具体效果与工人费用，再 `Confirm`。所有动作都通过点选完成，无 JSON、无坐标文本输入。空白与 Esc 取消选择，不添加 Clear Selection。
- `Help` 规则对话框；`Explain` 捕获点击屏蔽原操作，有说明的控件显示虚线与问号光标，disabled 控件也能通过 pointerdown 命中查看说明。解释后或 Esc 退出，弹窗支持 Esc、遮罩关闭与焦点恢复。
- 非游戏内容 UI 使用英文；按钮紧凑换行；`Next Round` 显示已确认人数，等待真人时不自动跳过。

## 验证

模块测试覆盖供给／地图、工人骰点环绕与知识折扣、仓库替换、邻接与城市约束、所有即时效果、知识 1–26、船只选货／顺序、区域与颜色奖励、收入、轮末全员确认、终局平局规则、非法请求原子性和存档一致性。用确定性 2／3／4 人机器人完整对局检查死锁与负资源。

注册与分发属于全局接入，运行房间、游戏名称、标签、开发顺序及脚本命名检查；纯 UI 调整不额外跑逻辑测试。浏览器检查实际房间交互、Help／Explain、桌面与手机布局，保存截图。

## 实现与验证记录（2026-09-19）

已完成上述服务端、前端、游戏注册、机器人与保存恢复接入。大厅复杂度通过现有 `scripts/bgg_weight_scrape.py` 查询 [BGG 游戏页](https://boardgamegeek.com/boardgame/84876/the-castles-of-burgundy)，返回 `2.9702`，显示为 `2.97`；游戏页已加入脚本的 `GAME_URLS`。已运行 `scripts/gen_dev_order.py` 更新开发顺序。

- `python3 -m unittest tests.test_castles_of_burgundy`：20 项模块测试通过；其中以种子 3 / 97 / 204 分别运行 2 / 3 / 4 人，共 9 场机器人完整对局，均正常结束，资源与仓储容量检查通过。
- `python3 -m unittest tests.test_castles_of_burgundy tests.test_room_session tests.test_game_names tests.test_game_tags tests.test_game_dev_order tests.test_frontend_script_names`：52 项测试通过。
- 新游戏脚本、`static/app.js`、`static/room.js` 的 `node --check` 通过；`git diff --check` 通过。
- 浏览器实际创建房间并加入机器人，验证拿取、选择仓储板块、调整骰点费用、放置船只与选货、卖货、取得工人、骰子用完后购买黑市板块、结束回合、轮末等待真人确认、进入下一轮及刷新重连。
- `Help` 可查看完整规则与 26 张知识说明，Esc 关闭后焦点恢复；`Explain` 可解释禁用按钮而不触发原动作。320px、375px、1280px、1440px 布局检查未发现页面横向溢出；浏览器控制台未出现错误或警告。
- 验证截图：[1440px 桌面](../tmp/task97/desktop-1440.png)、[375px 领地](../tmp/task97/mobile-375.png)、[320px 货站](../tmp/task97/mobile-320-depots.png)。

当前交付边界：2011 基础版、2–4 人、标准 1 号领地、全部 26 张知识板块；其他领地、扩展和单人模式不在本次实现范围内。机器人使用合法动作启发式选择，完整对局验证用于检查流程与资源约束，不代表策略强度。

## UI 优化与验收（2026-11-19）

- 按 `DEV_GUIDE.md` 移除独立行动面板及 Take / Place / Sell 模式选择。选择骰子后直接操作货站、仓储与货物，工人和 End Turn 保留在紧凑回合条内，不改变规则或服务端动作校验。
- 拿取、黑市购买、仓储替换和船只选货在相应货站内确认，放置在领地图下确认，卖货在货物旁确认。展示板块效果及服务端计算的工人／银币费用，未提交的选择可点空白、Cancel 或 Esc 取消。知识 6 的购买开关放在货站标题旁。
- 领地与货站直接布局，不再套通用卡片边框。桌面双列突出棋盘，手机保留 Estate / Depots 切换。地图支持放缩、Fit、560px Origin 和边界约束拖动，地图内接管触摸、地图外保留页面滚动，拖出边界后释放指针仍正确结束且不误选。
- 新增懒加载 HTML 模板，Help 位于游戏顶栏，与 Reconnect 保持一行；Explain 交由既有 Room Control dock 规则管理。接入共享双语 Help / Explain，包含快速入门、操作、板块、计分和全部 26 张知识。解释 disabled 按钮不提交动作，Esc 退出，关闭 Help 恢复焦点。
- 非操作图例和状态支持悬停／触屏点击提示，连续点击替换当前说明，三秒自动消失，功能按钮点击不额外弹提示。知识与日志可折叠并限高滚动，重绘保留展开状态与日志滚动位置。轮末继续保留全员 Next Round 暂停。
- 修改文件：`static/games/castles_of_burgundy.js`、`static/games/castles_of_burgundy.html`、`static/castles_of_burgundy.css`、`static/game_assets.js`、`static/index.html`、本设计文档及 `tests/castles_of_burgundy_ui.browser.cjs`、`tests/castles_of_burgundy_ui_fixtures.py`。资源版本同步更新，未修改公共 CSS 或规则模块，保留工作区其他游戏的并行改动。
- 自动验收命令：启动本地服务器后，运行 `PLAYWRIGHT_MODULE=<playwright module> node tests/castles_of_burgundy_ui.browser.cjs`。测试通过 Python UI fixture 生成器构造可重复的公开视图，不将运行数据纳入补丁。
- 已检查 320px、390px、1024px、1440px 的领地、货站和就地确认截图，未见横向滚动、文本溢出或面板覆盖。截图保存在忽略目录 `tmp/burgundy-ui/`。
- 已验证真实房间创建、机器人加入、开始游戏、拿板块及刷新重连，以及公开视图驱动的放置／卖货／知识 6 购买／满仓替换／船只选货、四人和终局布局、轮末确认、旁观、地图拖动并跨边界释放／触摸取消、地图内不滚页与地图外可滚页、Fit / Origin、双语分章 Help 与焦点恢复、禁用按钮 Explain、触屏提示及日志展开状态保留。
- 检查：`node --check static/games/castles_of_burgundy.js`、`python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names`（14 项）及 `git diff --check` 通过。按纯 UI 变更范围不运行游戏逻辑测试。
- 验收范围符合本次涉及的 `DEV_GUIDE.md` 布局与交互要求，无刻意保留的布局例外。真实 iOS / Windows 设备、其他浏览器与完整真人对局未实机验证，触屏交互使用 Chrome 模拟。

## 领地全图自适应（2026-11-22）

- 按当前 `DEV_GUIDE.md` 的“能完整显示就不引入放缩”要求，取代上次验收中的地图缩放方案。37 格标准领地继续按可用宽度等比完整显示，保留少量边缘留白，删除缩放比例、加减、Fit / Origin 工具栏及平移状态、变换和指针捕获代码，不改变棋盘尺寸或游戏规则。
- 领地不再接管拖动，手机可直接在地图上纵向滚动页面；保留点击与滑动的位移区分、取消手势处理，滑动和取消不会选中格子或提交放置，后续正常轻点仍可选择并确认。浏览器原生页面缩放不受限制。
- 同步更新双语 Help 与 Explain，说明全图自动适配宽度；更新游戏 JS / CSS 资源版本及首页清单版本，保留其他游戏的本地改动。
- 修改文件：`static/games/castles_of_burgundy.js`、`static/castles_of_burgundy.css`、`static/game_assets.js`、`static/index.html`、`tests/castles_of_burgundy_ui.browser.cjs`、本设计文档。
- 验收：320px、390px、1024px、1440px 检查完整 37 格均处于地图容器内、无 transform、无缩放按钮，截图复核未见裁切、横向溢出或重叠。浏览器回归覆盖地图内／外滚页、滑动不误选、取消后正常触屏放置，以及既有拿取／购买／卖货／换仓／船只取货、重连、四人和终局布局、Help / Explain。
- 检查：JS 语法、前端样式资源／Help／全局脚本命名契约（14 项）、浏览器回归及 `git diff --check`。本次符合涉及的 `DEV_GUIDE.md` 要求，无额外布局例外；未实测 iOS / Windows 真机或其他浏览器，不运行与纯 UI 变更无关的游戏逻辑测试。

## 仓储放置可用性与颜色图例（2026-11-22）

- 复现界面问题：放置合法动作在前端按当前选中骰子过滤，当前骰子无法放置时直接禁用仓储板块，即使另一颗未使用骰子存在合法落点。改为根据服务端返回的全部放置动作判断仓储可用性，优先保留当前合法骰子，仅当当前骰子不可用时自动切换到另一颗合法骰子，并在板块、落点提示和确认费用中明确标记骰子。不改变规则或服务端合法动作生成。
- 对真正无法放置的仓储板块显示简短原因，例如 No dice left、Need workers、No adjacent hex、Duplicate building；悬停、触屏点选或 Explain 可查看具体说明。拿板块与放板块仍是两个独立的骰子行动，放置仍要求同色空格、邻接已建板块、足够工人及城市建筑不重复。城堡／市政厅等奖励的免骰放置继续可用。
- 图例文字使用与领地底色对应的深色，并在文字前显示完全同色的小色块：Castle 为绿、Ship 为蓝、Mine 为灰、Knowledge 为黄、City 为棕、Pasture 为浅绿。图例、板块和格子通过共用颜色变量保持一致，双语 Help 解释颜色含义与仓储使用方式。
- 修改文件：`static/games/castles_of_burgundy.js`、`static/castles_of_burgundy.css`、`static/game_assets.js`、`static/index.html`、`tests/castles_of_burgundy_ui.browser.cjs`、`tests/castles_of_burgundy_ui_fixtures.py` 及本设计文档；同步更新资源版本。
- 验收：320px、390px、1024px、1440px 截图复核无溢出或重叠，六种图例文字颜色各不相同且色块与对应领地底色完全一致。浏览器回归新增零工人、首颗骰子不可用／第二颗骰子可放的实际合法动作视图，验证自动切骰和提交 die=1，以及无工人、无相邻格、骰子用完提示与无骰奖励放置；原有交互回归继续通过。
- 检查：JS 语法、前端样式资源／Help／脚本命名契约（14 项）、浏览器回归、`git diff --check`。本次涉及的 `DEV_GUIDE.md` 验收通过；未实测真机 iOS / Windows 和其他浏览器，纯 UI 修改未运行游戏逻辑测试。

## 局势 Hint 与验收（2026-12-08）

- 在问号 Help 左侧增加 Hint，手机优先压缩游戏标题，保持 Reconnect、Hint 与 Help 同行。使用懒加载模板中的原生对话框，紧凑标题栏固定显示中文／EN／Close，建议正文独立滚动，不挤占常驻棋盘空间。继续保留领地完整自适应，不引入缩放或平移。
- 独立 `getBurgundyHints(view, language)` 只读取当前玩家的公开视图与服务端 `view.options`，比较两颗骰子及精确工人费用，再按行动类别各显示一个较优的合法选择。提示只解释，不提交动作、不修改原视图，也不改变玩家未确认的选择。
- 排序综合区域大小与阶段完成奖励、颜色竞速、牧场重复计分、剩余矿山收入、城堡／建筑连锁、知识与终局收益、货物与船序、工人与银币费用、满仓腾位或弃置损失。明确区分拿取后的潜在建设收益和立即计分，提醒待处理奖励会改变后续选择，最后一轮降低无法再建设的拿取／购买优先级。附公开局面启发式免责声明，不承诺全局最优。
- 对话框随收到的新局面刷新。等待他人、旁观、轮末未确认／已确认、终局分别解释当前能做什么，不编造操作。支持中英文切换、Close、Esc 和点击遮罩关闭，关闭恢复 Hint 焦点。打开时退出 Explain 并关闭 Help，切换游戏时清理弹窗。双语 Help 同步说明 Hint 的位置、用途与边界。
- 修改文件：`static/games/castles_of_burgundy_hints.js`、`static/games/castles_of_burgundy.js`、`static/games/castles_of_burgundy.html`、`static/castles_of_burgundy.css`、`static/game_assets.js`、`static/index.html`、`tests/castles_of_burgundy_hints.cjs`、`tests/castles_of_burgundy_ui.browser.cjs` 及本文件。依赖脚本在主脚本前注册，同步更新游戏资源和首页清单版本；未修改规则、公共 CSS 或其他游戏，保留已有并行改动。
- Chrome 桌面／触摸模拟覆盖 320、390、1024、1440px，逐档复核 `tmp/burgundy-ui/hint-<width>.png`。Hint 位于问号左侧且不换行，弹窗在视口内、语言按钮悬停保持对比度、内容可滚动，无新增文本重叠或页面横向溢出。
- 浏览器回归通过：四档双语 Hint、排序及费用理由、状态实时刷新、Esc／Close 和焦点恢复、保留原确认选择、Explain 退出、游戏切换关闭、查看提示不提交动作；同时复验真实建房／机器人开局／拿取／刷新重连、仓储换骰与免费放置、就地确认、满仓替换、船只取货、四人／终局、轮末暂停、旁观、地图内外滚页和滑动不误选、Help／Explain 与触屏提示。
- 检查通过：`node --test tests/castles_of_burgundy_hints.cjs`（9 项）；主脚本、Hint helper 和两个测试脚本的 `node --check`；`python3 -m unittest -v tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names`（17 项，2 个既有 Explain 属性子项跳过）；`PLAYWRIGHT_MODULE=<playwright module> node tests/castles_of_burgundy_ui.browser.cjs`；`git diff --check`。本机 Python 3.9 的 urllib3／LibreSSL 提示为已有环境警告，未影响检查结果。
- 本次涉及的 `DEV_GUIDE.md` 布局与交互验收通过，无新增例外。未实测 iOS／Android／Windows 实体设备、其他浏览器及完整真人对局，不宣称这些范围通过。此次为前端建议与展示变更，未运行游戏规则或全量逻辑测试，未改变机器人策略。

## Hint 迁移到共享对话框（2026-12-09）

- 删除模板里的 `<dialog id="burgundyHintDialog">`（含 `data-burgundy-hint-lang` 语言按钮与 Close）以及脚本里的 `hintLanguage` 状态、开关 / 遮罩 / 语言 / 焦点代码，改用 `shared_help.js` 的 `obgCreateHint`（`hintWidget`，`className: "burgundy-hint-dialog"`）。`render(lang)` 把 `lang` 传给 `getBurgundyHints(view, lang)` 与标题文案；滚动位置、Escape、遮罩、焦点归还与 `aria-expanded` 由共享组件负责，状态变化调用 `hintWidget.refresh()`，切换游戏 / 隐藏页头时 `hintWidget.close()`。
- Explain 的 bypass 与面板点击守卫里的 `#burgundyHintDialog` 改为 `.obg-hint-dialog`；Hint 按钮去掉 `aria-controls`，保留 `data-burgundy-explain="hint"`。
- CSS：删除只服务旧外壳的规则（宽度 / 最大高度 / 边框 / 圆角 / 阴影 / 遮罩 / `> header` / `h2` / `.burgundy-hint-tools` 及其按钮），保留全部正文样式，并把原先挂在 `#burgundyPanel` 下的规则改挂到 `.burgundy-hint-dialog`（对话框现在挂在 `document.body`）。为保持原有正文配色可读，对话框只保留浅色背景，文字颜色写在 `.obg-help-body` 上，标题栏沿用共享深色样式。
- 修改文件：`static/games/castles_of_burgundy.js`、`static/games/castles_of_burgundy.html`、`static/castles_of_burgundy.css`、`tests/castles_of_burgundy_ui.browser.cjs`。`static/game_assets.js` 中 `castles_of_burgundy` 的 `scripts`、`styles`、`markup` 需要升级 `?v=`。
- 验收：`node --check` 通过；`node --test tests/castles_of_burgundy_hints.cjs` 9/9；`node tmp/hint_check_local.cjs castles_of_burgundy 2` 42/42，并目视复核 1024px 截图（正文浅底深字、标题栏深色、Hint 标题可读）。官方 `tmp/hint_check.cjs` 对本游戏不可用（`static/index.html` 内联的 `entropyCatsHintBtn` 在 DOM 顺序上早于 `burgundyHintBtn`，脚本取到隐藏按钮后超时），临时副本只改了按钮选择。
- 未验证：`tests/castles_of_burgundy_ui.browser.cjs` 已按共享对话框更新选择器（`dialog.obg-hint-dialog`、`.obg-help-body`、`[data-obg-help-lang]`、`.obg-help-close`），并把旧的"语言按钮悬停配色"断言换成 `aria-pressed` 断言，但本机没有 Playwright，未运行；后端测试未运行。

## Hint 文案精简（2026-12-09）

- 按 `tmp/hint_concise_brief.md` 只改文案：每条建议＝一句"现在做什么"＋一句"为什么"。`getBurgundyHints` 仍然计算全部理由并保持顺序，但新增 `cost` 字段，`hintMarkup` 每条只显示"主理由 + 骰子与工人费用"两条；优先级标签去掉序号，只留"优先考虑 / 其次考虑 / 备选行动"（First choice / Next choice / Alternative）。
- 理由改成短句：去掉"这是后续放置的收益，不是拿取立即计分"这类长前缀、规则复述和"启发式 / 不保证全局最优"的说法，说明行改为"每类行动只显示一个较好的合法选择，不保证最优。"；即时奖励摘要改用板块名（城堡 / 船只 / 市政厅 / 仓库 / 木工坊 / 教堂 / 市场），不再显示内部 kind。排序、评分、行动和 HTML / CSS 结构都没有改。
- 修改文件：`static/games/castles_of_burgundy_hints.js`、`static/games/castles_of_burgundy.js`（`hintMarkup`）、`tests/castles_of_burgundy_hints.cjs`（更新断言文案）。`static/game_assets.js` 中 `castles_of_burgundy` 的 `scripts`（`castles_of_burgundy_hints.js` 与 `castles_of_burgundy.js`）需要升级 `?v=`。
- 验收：`node --check` 通过；`node tests/castles_of_burgundy_hints.cjs` 9/9；`node tmp/hint_check.cjs castles_of_burgundy 2` 46/46。`tests/castles_of_burgundy_ui.browser.cjs` 仍断言"优先考虑"和 Available now，本机没有 Playwright，未运行。

## Help / Hint 按新版规范重做（2026-12-15）

- Help 先用三句话介绍胜负、回合行动与重点，再分为回合与行动、领地与建设、建筑奖励、货物与银币、计分、知识表六章。集中解释每套机制，不再混放操作、计分和板块效果，删除 Hint 使用方法与地图自动适配等显而易见的说明。并列行动、建筑、底色类型与计分使用表格，放置条件使用列表，并提供调骰、牧场和区域计分例子。
- 在建设操作步骤后加入可展开的手机实图，展示 Storage 选中的船只和 Estate 金色边框落点，不增加独立界面导览。图片来自本地确定性 UI fixture 的实际渲染，不使用商业素材。建议中的落点改为从上到下的行数与该行从左到右的格数，避免只给玩家看不见的内部格子编号。
- 双语知识说明由 game-scoped helper 统一提供，Help 与 Hint 共用，全部 26 项在开局前就能查看，英文不再依赖当前公开状态填充。知识按能力／收入与终局奖励分表。共享对话框继续管理语言、固定标题／章节、滚动、Escape 与焦点归还，游戏专属浅色正文、表格及基础规则卡片保持可读对比度。
- Hint 按钮改为问号左侧的 💡，保留英文可访问名称和 title。每条建议分为具体行动、关键局势理由、费用与必要提醒。理由优先展示本次区域完成、实际板块收益、收入或被工人解锁的建设，而不是只截取第一句通用规则。显式显示购买两枚银币、唯一购买机会、满仓必须弃掉的板块、即时奖励阻塞及末轮无法建设风险。中文板块名、效果和弃置名称不再夹带英文描述，取消正文中的实现方式与最优性说明。
- 推荐仍只选自服务端合法动作、每类一个较优方案，保留现有启发式评分，不读取隐藏供给、不自动提交或清空选择。市政厅后续可放目标按本次建筑已落地后的邻接与重复建筑限制判断。打开 Help 时关闭 Hint，切换游戏继续清理弹窗，不改变规则或机器人策略，也不恢复地图缩放。
- 修改文件：`static/games/castles_of_burgundy.js`、`static/games/castles_of_burgundy_hints.js`、`static/games/castles_of_burgundy.html`、`static/castles_of_burgundy.css`、`static/assets/castles_of_burgundy/help-placement.png`、`static/game_assets.js`、`static/index.html`、`tests/castles_of_burgundy_hints.cjs`、`tests/castles_of_burgundy_ui.browser.cjs` 和本文件。同步提升游戏资源与首页清单版本，保留其他并行任务的文件及暂存状态。
- Chrome 桌面／触摸模拟检查 320、390、1024、1440px，逐档检查中英文七个 Help 章节和 Hint。人工复核基础规则、建设列表与配图、计分表、知识表及建议截图，无新增重叠、容器溢出或整页横向滚动，Reconnect／💡／问号同行。截图在忽略目录 `tmp/burgundy-ui/`，基础规则文字对比度另有大于等于 4.5:1 的自动断言。
- 浏览器回归通过：开局前完整知识表、双语逐章切换、长正文滚动时标题与章节不动、示例展开和图片解码、Esc／Close／焦点恢复、Hint 左侧位置与 💡、局势刷新、弃置／购买费用／末轮提醒、选择保留及不提交动作。同时复验真实建房／机器人开局／拿取／刷新重连、仓储换骰／奖励放置、就地确认、卖货／购买／满仓替换／船只取货、完整领地与图例、四人／终局、轮末暂停、旁观、地图内外滚动、Explain 和触屏提示。
- 检查：`node --test tests/castles_of_burgundy_hints.cjs` 11/11；主脚本、helper 与两个测试脚本 `node --check`；`python3 -m unittest tests.test_frontend_style_assets tests.test_help_contract tests.test_frontend_script_names tests.test_hint_contract` 共 22 项，通过，3 个其他游戏的既有 Explain 属性检查跳过；`PLAYWRIGHT_MODULE=<playwright module> node tests/castles_of_burgundy_ui.browser.cjs` 通过；暂存与工作区 `git diff --check` 通过。本机 Python 3.9 / LibreSSL 的 urllib3 兼容性警告未影响结果。
- 本次涉及的 `DEV_GUIDE.md` 与 `designs/task40.md` 布局、双语、内容和交互要求通过，无新增例外。未实测 iOS／Android／Windows 真机、其他浏览器及完整真人对局，未运行与前端修改无关的游戏规则或全量逻辑测试。
