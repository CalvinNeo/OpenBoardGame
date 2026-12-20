# Task 248: 行动代号：二重奏 · Codenames: Duet

## 范围与规则依据

- 实现 2 人合作的「行动代号：二重奏」，`game_id` 为 `codenames_duet`，支持 2–4 人（晨曦 Dawn / 黄昏 Dusk 两侧各至少一人）。包含文字版（Deck = Words）与图形版（Deck = Pictures）。
- 官方产品与规则入口：https://www.czechgames.com/games/codenames-duet ；BGG：https://boardgamegeek.com/boardgame/224037/codenames-duet
- 2026-12-20 使用 `scripts/bgg_weight_scrape.py` 的 `_fetch_weight` 获取 averageweight=1.36，写入 `static/room.js` 的 `GAME_WEIGHT`。
- 词库复用本项目原创的 `game/assets/codenames/words.json`。图形版复用 `game/assets/codenames/pictures.json` 和 40 张原创黑白 SVG（`game/assets/codenames/pictures/`），不复刻商业词卡或原版图片，无模型、API key 或额外运行时依赖。
- 不实现：原版战役 / 任务包的多局连打；规则书中可选的「非法线索罚 1 枚时间标记」玩家裁定动作（Help 写明由玩家自行约定）。

## 设置与状态流程

`setup → clue → guess → turn_end → clue … → sudden_death → result → game_over`

- Room Control 点 Start 后先进入独立设置界面，此时不生成卡面和身份板。Deck、语言、时间标记、先手只在设置页配置，开始后设置页隐藏并锁定。
- 座位按顺序交替分到晨曦和黄昏两侧，每侧共享同一半身份板，另一侧看不到。两侧都必须有玩家才能开始；3–4 人时多人共用一侧。
- 房主可改：Deck（Words / Pictures）、语言（中文 / English）、时间标记（9 标准 / 10 / 11）、先手（Random / Dawn / Dusk）。非房主只能选自己的侧。
- Begin mission 用系统随机源从卡面池抽 25 张并打乱双面身份板。身份板固定遵循官方 Secrets of the Key Card：每侧 9 特工、3 刺客、13 旁观者，两侧合计 15 名特工；3 个位置两侧都是特工；每侧的 3 名刺客里，1 个对面也是刺客、1 个对面是特工、1 个对面是旁观者。
- 只有出线索一侧能提交线索或 Pass，只有另一侧能猜词；同侧多人时任一人可代表全侧行动。

## 线索与猜测

- 线索是一个连续词加一个 0–9 的数字。服务器做 NFKC 归一化、去首尾空白，限制最多 32 个文字字符，只允许字母或汉字。文字版额外检查线索与桌面上未被特工卡盖住的词是否双向子串重合（英文不区分大小写）；图形版卡面是图片，只检查字形，不做词语重合。
- 数字只提供信息。二重奏没有猜词次数上限，猜中特工可以继续猜，不额外花时间标记。
- 结果按出线索一侧的身份板判定：特工用绿色特工卡盖住；旁观者在该位置放一枚只属于该侧的旁观者标记、用掉 1 枚时间标记并结束回合；刺客立即失败。
- 至少猜过一次后才能主动 End turn（拿走 1 枚时间标记）。每个回合固定消耗 1 枚时间标记。
- 旁观者标记不盖住卡面，另一侧之后仍可能需要猜它；两侧都标记过的牌和已被特工卡盖住的牌不能再猜。
- 出线索一侧没有合适线索时可以 Pass，之后该侧不再出线索，另一侧负责剩余回合。某一侧自己的特工全部找到后自动不再出线索。
- 时间标记用完，或双方都无法再出线索时进入 sudden_death：不再给线索，任一侧可依据已有线索猜词，任何一次猜错（包括旁观者）都判负。

## 结算与计分

- 找到全部 15 名特工即共同获胜；碰到刺客，或突然死亡中猜错，共同失败。
- 官方计分：主动结束回合拿走的标记每枚 1 分，放在旁观者上的标记 0 分，没用掉的标记每枚 3 分，用到突然死亡减 1 分。
- 终局公开两半身份板，结算面板列出每类时间标记的计分明细和每位玩家找到的特工、撞到的旁观者与刺客。所有玩家点 Confirm result 后才进入 game_over 并解锁 Play Again。

## 图形版（Deck = Pictures）

- 保持二重奏的 5×5 棋盘和同一套双面身份板（合计 15 特工），卡面换成从 40 张原创黑白组合图中无放回抽取的 25 张，卡面标签为 `Image NN`。不照搬行动代号图形版的 20 张 5×4。
- 公开视图对图片卡只下发 `picture_id` 与 `image_url`，不下发 `tags`、`elements`、`subject`、`drawing` 等语义信息。静态资源地址为 `/static/codenames/pictures/<id>.svg?v=2`，行动代号已挂载该路由，二重奏通过 `SERVER_HOOKS.register_routes` 兜底。
- 线索只检查字形，可以描述图中的物体或两个物体之间的关系。语言设置在图形版只决定练习机器人的线索语言，设置页标签相应变为 Bot clue language。
- 任何人都可以点图片卡打开大图。Previous / Next 只在本地浏览，不提交行动；Back to board 保留当前选择；Esc 或点遮罩关闭大图并取消选择；只有轮到猜词的一侧看得到 Confirm guess。缩略图或大图加载失败时提供 Retry image。
- 状态 revision 改变、断线、离房或切换游戏都会关闭大图并清空图片 `src` 与选择，避免残留旧身份或误提交。

## 隐私、并发与存档

- `get_public_view` 只给查看者所在一侧的 `key`，另一侧身份永不下发；旁观者没有身份板；终局（result / game_over）才附加两半 `keys`。
- 每次操作校验 `game_token` 与 `revision`，字段集合必须与动作严格一致，数值字段拒绝布尔冒充整数；非法或过期操作不修改状态。
- 公共事件只含操作类型与操作者，历史记录只含公开线索、已揭晓的词或图片和标记。图形版历史条目带 `picture_id`，不含语义标签。
- `SERVER_HOOKS` 设置 `active_game_guard="unfinished"`、`blocks_save_download`、`blocks_room_load`、`restore_for_reconnect`、`run_bots_on_reconnect`、`notify_confirmed_end`。活动任务不能下载或载入存档，全员确认结束后才允许下载。
- `deserialize` 校验版本、玩家与分侧、语言、`edition`、卡面字段集合、图片 ID 白名单与唯一性、`Image NN` 标签、历史图片引用、身份分布、阶段与确认状态。缺少 `edition` 的旧存档按 words 读取；词库版存档不允许携带 `picture_id`。

## 练习 AI

- `bot_move` 只使用合法公开视角和本地词库 / 图库的语义标签，不读取对方的半张身份板。
- 出线索：枚举己方未找到特工的全部标签，得分 = 命中的己方特工数 − 20 × 命中的刺客 − 5 × 其他命中，取最高分且合法的标签，数量为命中的特工数。
- 猜词：先匹配当前线索的标签，再参考同一身份板此前的线索；已猜过且没有把握时结束回合，必须猜时随机选一张可猜的牌。突然死亡中按所有历史线索的支持度排序。
- AI 是不依赖外部模型的练习策略，读不懂任意真人线索，也不保证避开刺客，Help 中已说明。`STRATEGIC_AI_GAME_IDS` 已登记，Select Game 显示 🤖。

## 前端实现

- 5×5 棋盘直接放在 Game 内，没有额外根容器框。米色卡面上方是己方身份板徽章（特工 ◆ / 旁观者 ○ / 刺客 ✕），下方是公开标记（✓ 已盖住、⏳ 某一侧的旁观者标记）与卡面序号。
- 设置页是 Start 后的独立界面，含 Deck、Word deck / Bot clue language、Time bank、First clue 和 Begin mission。主面板不出现配置入口。
- 点词卡只选中，在棋盘下方用 Confirm guess / Cancel 确认或取消；点空白、按 Esc 或点 Cancel 取消选择；触摸滑动不选卡、不打开大图。禁止 Clear Selection。
- Help 为共享中英双语组件，6 个章节（双面身份板、回合流程、时间标记与突然死亡、合法线索、图形版卡面、结算与计分）。Explain 覆盖设置项、状态条、身份板、词卡 / 图片卡、大图弹窗、线索、结算等 21 个键，Explain 模式下点击只解释、不提交行动、不打开大图。Hint（💡）位于 Help 左边，结合当前阶段和局势给出带理由的优先级建议。
- 回合结束暂停并要求所有玩家点 Next Round；终局面板全员 Confirm result 后才出现 Play Again。
- Room Control 收起时，共享外壳会把游戏的 Explain 按钮停靠到 Room Control，这是共享行为（见 `designs/room_control.md`），不是本游戏特有。
- 图形版样式：卡面缩略图高度 `clamp(60px, min(9vw, 12vh), 118px)`，窄屏 `clamp(46px, 16vw, 110px)`，点击放大。主按钮 hover 规则用 `button.cnd-primary` 提高特异性，避免被通用 hover 样式覆盖。
- 全部非游戏 UI 使用英文，无商业素材。脚本、样式、模板都注册在 `static/game_assets.js` 的 `GAME_ASSETS` 并懒加载，首页只保留空面板与空 header 容器。

## 实现与接线文件

- 新增：`game/codenames_duet.py`、`static/games/codenames_duet.html`、`static/games/codenames_duet.css`、`static/games/codenames_duet.js`、`tests/test_codenames_duet.py`、`tests/codenames_duet.browser.cjs`、`designs/task248.md`。
- 接线：`game/definitions.py`、`game/__init__.py`、`game/ai_metadata.py`、`game/tags.py`、`game/dev_order.json`、`game/updated_at.json`、`static/app.js`、`static/room.js`（`GAME_WEIGHT` 1.36）、`static/game_assets.js`、`static/index.html`、`scripts/bgg_weight_scrape.py`。
- 资源版本：`codenames_duet.js?v=3`、`codenames_duet.css?v=5`、`codenames_duet.html?v=3`。首页 `game_assets.js` 的加载版本在本任务期间被工作区其他会话从 `?v=631` 递增到 `?v=634`，本游戏在 `GAME_ASSETS` 里的清单项保持不变。
- 未改动共享 CSS、公共加载器逻辑、`app.py` 与其他游戏；工作区内其他会话的未提交改动保持原样。

## 验收记录

- `python3 -m unittest tests.test_codenames_duet`：29 项通过（词库版规则与流程 23 项，图形版与房间集成 6 项），包含 edition 仅房主可改、图片卡不暴露语义标签、图形版线索规则、存档往返与篡改拒绝、中英图形机器人整局、房间内图形版视角与静态路由。
- 有界回归 `tests.test_codenames_duet tests.test_codenames tests.test_server_hooks tests.test_room_session tests.test_frontend_script_names tests.test_frontend_style_assets tests.test_help_contract tests.test_game_dev_order tests.test_game_updated_at tests.test_ai_metadata tests.test_game_picker_contract tests.test_game_tags`：191 项中 190 项通过，7 项 skipped（其他游戏使用默认 Explain 属性）。唯一失败是既有的 `tests.test_game_tags` 全游戏覆盖断言缺少 `azul_sintra`、`marrakech` 标签，属于其他会话的未提交注册，本任务未修改。
- `node --check static/games/codenames_duet.js`、`node --check tests/codenames_duet.browser.cjs`、`node scripts/smoke_load.cjs codenames_duet` 通过。
- 浏览器验收 `tests/codenames_duet.browser.cjs`（无头 Chrome + playwright-core，服务器 `http://127.0.0.1:8797`）整条通过，覆盖：
  - 320 / 390 / 1024 / 1440px 四档宽度下全部夹具（词库版与图形版的设置、出线索、猜词、回合结束、突然死亡、终局、旁观者、英文、长名字）无页面横向滚动、文字溢出或相邻区域重叠；图形版大图弹窗在四档宽度下不越界、不横向溢出。
  - 懒加载（进入游戏前不加载游戏资源）、Help 中英全部页签与 Esc、Hint 内容与位置、Explain 指向具体卡牌且不触发行动。
  - 选择与取消规则、覆盖后的特工不可再猜、回合确认、终局确认、私密身份板与旁观者视角。
  - 图形版：Deck 选择器仅房主可用、25 张原创图全部加载且不携带语义标签、大图打开 / Previous / Next 仅本地浏览 / Back to board 保留选择 / Esc 与遮罩取消选择 / Confirm guess 仅猜词方可见 / 图片失败重试 / Explain 不打开大图 / Help 的图形版页签。
  - 两局真实联机：词库版 2 人局含刷新重连、活动存档拦截、全员确认后下载与再开局；图形版 2 人局从设置选 Pictures 到大图确认猜词、刺客终局与双身份板公开。
  - 320 / 390px 触摸模拟：滑动不选卡、不打开大图，轻点浏览与确认，Room Control 停靠条不遮挡面板。
- 目视复核 `tmp/codenames_duet-ui/` 中的 1440 / 320px 图形版棋盘、320px 大图弹窗、320px 设置页、390px 终局截图。验收中发现并修复三个问题：大图 Confirm guess 先关闭弹窗导致提交的 `index` 变成 `null`；主按钮 hover 被通用规则覆盖（320px 截图中按钮变灰）；桌面端图片卡过高导致页面过长。
- `git diff --check` 通过（见交付说明）。
- 未完成 / 例外：尝试在后台运行全量 `python3 -m unittest`，数分钟内只完成第一个测试便长期停在其他游戏的慢速 AI 搜索测试上，手动停止，未取得全量报告，改用上面的有界回归覆盖共享合约与相邻游戏；未实测实体 iOS / Android 手机、Safari 和 Windows 字体；未运行 `tests/game_assets.browser.cjs`（该脚本在共享首页脚本白名单上既有失败，与本任务无关）。因此本次只声明通过上述专项验收，不宣称 DEV_GUIDE 全项验收完全通过。
