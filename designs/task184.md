# Task 184：胆敢造词（Dare to Make Words）

## 玩法方案

- 还原国产原创聚会桌游《胆敢造词》的经典竞速规则：牌堆里是单字卡，桌面上是公开字列，谁先只用桌面上的字凑出通顺词句谁得分。
- `2–8` 人。默认 Full `100` 张单字卡，可选 Short `60` 张、Extended `200` 张，或 Endless 无尽模式，洗匀后背面朝上。
- 单字池新增 `200` 个不重复的常用汉字，与原有字种无重叠，涵盖代词、动词、形容词、自然、时间、身体、亲友、学习、生活、饮食和数字。保留各自原牌堆里有重复的高频基础字及其张数，其余位置从该模式原有的单张字与新增字中不放回随机抽取，每局再洗牌。Extended 使用 Full 的字池抽满 `200` 张；Endless 每批按 Full 规则抽取 `100` 张。
- 翻牌权按座位顺时针轮转：轮到谁，谁翻开 1 张字卡接到桌面字列末尾，然后翻牌权交给下一位。
- 任何玩家（翻牌玩家也算）在 `flipping` 阶段随时可以抢答：提交一个只使用桌面字列、每个字卡最多用一次、至少 3 个字的词语/短语/短句。
- 抢答进入 `voting`：除抢答者外的所有玩家投「认可 / 不认可」。认可票多于不认可票才算成立（平票视为不成立）。
- 成立：抢答者收走这次用到的全部字卡作为分数（1 张 1 分），用过的字离开桌面，没用到的字留在桌上。
- 不成立：字卡全部留在桌面，抢答者进入冷却，要等桌上再翻出 1 张牌才能再次抢答（防止连续乱喊）。
- 每次结算后进入 `reveal`，展示词句、每人投票和得分变化；所有玩家点 Next 之后才继续（符合 DEV_GUIDE 的回合间暂停要求）。
- 有限模式结束条件：牌堆翻完且桌面字数低于房间设置的最短词句字数，或牌堆已空时任一玩家选择「结束本局」。字卡最多的玩家获胜，并列则共享胜利。
- Endless 每翻完一批即自动续牌，桌面字卡、卡牌 ID、轮转、分数、冷却和历史不重置，批次之间允许重复出现同一个字。只在翻牌阶段允许任何玩家手动结束，不在投票或结算暂停期间打断，不会自动因牌堆耗尽结束。

## 判定与校验

- 服务端只做客观校验：NFKC 规范化并去掉空白后，必须全部是汉字（`U+3400–U+4DBF`、`U+4E00–U+9FFF`）、长度 ≥ 3、字符多重集包含于桌面字列多重集。违反时返回具体原因，不消耗回合。
- 「是否通顺合理」默认由玩家投票决定；房间设置选择 Agent 判定时，由房间的 Agent 裁决（见文末「判定方式」）。两种方式下服务端都只做客观校验，不判语义，也不做同音字替换。
- 抢答成功后按字符逐个占用最靠左的同字卡，保证每张字卡只被用一次。

## 状态与并发

- `phase`：`flipping` → `voting`（玩家投票）或 `judging`（Agent 判定）→ `reveal` → （`flipping` 或 `game_over`）。
- `window_id` 只在「桌面字列变化」或「阶段切换」时递增：翻牌、抢答、结算、Next。同一投票窗口内的多次投票和同一结算窗口内的多次 Next 不改变 `window_id`，避免并发投票被误判为过期动作。
- 投票期间只公开「已投 / 未投」人数，不公开他人票向；结算后才在 `last_result` 公开每人的选择。
- 存档校验牌堆 + 桌面 + 已用字卡的字符多重集必须等于初始牌堆，防止读档篡改。
- 随机组牌的新局保存私有 `initial_deck`，先检查其数量、各字张数和高频基础字是否符合字池，再作为存档字符守恒校验的基准；公开视图不下发该字段。Endless 每次续牌追加本批初始牌堆并逐批校验，检查累计翻牌数与余牌数守恒。没有此字段的旧存档仍严格按原 Full / Short 固定牌堆校验，不给旧局补入新字，Extended / Endless 不接受缺少此字段的存档。

## Bot

- 抢答：内置约 160 条 3–4 字常用词与成语词库，命中且未冷却时以约 70% 概率抢答；测试保证词库用字全部来自牌堆。
- 翻牌：轮到 Bot 翻牌且没有可抢答的词时翻牌。
- 投票：约 75% 投认可；结算页自动点 Next。
- Endless Bot 不主动结束游戏，避免替真人终止无尽模式。
- `bot_move` 支持 `delay_ms`，让 Bot 有可观察的思考时间。

## 交付文件与显示约定

- 后端：`game/dare_words.py`；注册在 `game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/dev_order.json`；`app.py` 补 Bot 动作公开与重连跑 Bot 的名单。
- 前端：`static/games/dare_words.{html,css,js}`，接入 `static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`、`static/games/shared.js`。
- 界面主体是桌面字列；词句**只能靠点字卡拼出来**，没有任何输入框：点一次字卡接到词句末尾，再点一次同一张卡取回，已选字卡区里的字也能点掉，点击面板空白处清空全部，不提供 Clear Selection 按钮。已选区实时显示顺序号与字数校验，3–24 字之间抢答按钮才亮起。
- 房间设置：牌堆规模 `Full 100 / Short 60 / Extended 200 / Endless`，默认 Full；后端 `deck_size` 对应 `full / short / extended / endless`。
- 有限模式显示余牌 / 总数，无尽模式显示 `∞` 与累计翻牌数（`deck_total = null`，`deck_remaining` 仍为当前批次余牌）。较长字列内部纵向滚动，点选与状态更新保留滚动位置，滚动手势不触发选牌。
- 图标：🀄 字卡、🗣 抢答、✅ 认可、❌ 不认可、🏆 获胜。Help 与 Explain 中同时给出符号与文字。

## 验收记录（2026-11-07）

- 修改文件：`game/dare_words.py`、`game/definitions.py`、`game/__init__.py`、`game/tags.py`、`game/dev_order.json`、`app.py`；`static/games/dare_words.{html,css,js}`、`static/game_assets.js`、`static/index.html`、`static/app.js`、`static/room.js`、`static/games/shared.js`；`tests/test_dare_words.py`、`tests/test_dare_words_integration.py` 和本方案。
- 定向回归：`python3 -m unittest tests.test_dare_words tests.test_dare_words_integration tests.test_prepared_game_initialization tests.test_frontend_script_names tests.test_frontend_style_assets tests.test_game_dev_order tests.test_game_names tests.test_game_tags tests.test_ai_metadata tests.test_bot_threading tests.test_word_sync tests.test_word_sync_integration`：87 项通过；`node --check`、`python3 -m compileall`、`git diff --check` 通过。
- 同批次 `tests.test_room_session` 有 11 项报错，全部来自并行会话新加的 `room_auth` 用例（`app.py` 尚未实现该字段），与本游戏无关。
- 真实服务端浏览器验证：建房 → 加 2 个 Bot → 开始 → 翻牌 → Bot 抢答 → 投票 → 结算 → Next → 自己点字卡拼词并抢答，全流程通过；控制台与网络无错误。
- 视口检查 320 / 390 / 1024 / 1440 px：合成视图覆盖 `flipping`、`voting`、`reveal`、`game_over` 四种阶段，均无横向溢出、无板块重叠；手机端字卡 46×60、桌面端 58×76，记分板手机 2 列。
- 交互检查：Help 弹窗、Explain 模式（点击后自动退出）、Esc 关闭、桌面悬停提示、点击空白清空选择、连点字卡（已修复原先整行重建导致连点失效与焦点丢失的问题）。
- 未检查：iOS / Android 真机；本机未安装 Playwright，多视口通过同源 iframe + 注入脚本测量完成，未生成 `tests/*.browser.cjs` 脚本。
- 保留例外：Room Controls 收起后的 Dock 悬浮在左侧边缘，可能盖住「翻牌」按钮左侧约 36px，这是全局 Dock 行为（`designs/room_control.md` 允许 dock 与其他板块重叠），按钮仍有可点区域。

## 去掉输入框，改为纯点选拼词（2026-11-11）

- 需求：抢答词句不再提供任何打字入口，点桌面字卡出什么就是什么。
- 界面：`dareWordsInput` 输入框删除，改为 `#dareWordsPhrase` 已选字卡区，按顺序显示选中的字和序号徽标；空时显示「点字卡拼出至少 3 个字」占位。凑够 3 字且不超过 24 字时整个区域转为绿色就绪态。
- 交互：点桌面字卡追加到末尾；再点同一张卡、或点已选区里的字都能取回；点面板空白处清空全部；超过 24 字时给出「最多 24 个字。」提示并且不再追加。没有 Clear Selection 按钮。
- 逻辑：`selection`（字卡 id 数组）成为词句的唯一来源，`phraseText()` 负责拼接；客户端只保留长度校验，用字合法性由「只能点桌面卡」天然保证，服务端仍做完整校验。
- 文案：Help 的「抢答与用字」与 Explain 的 `phrase` 条目同步改写，明确说明没有输入框；`data-dw-explain="input"` 改名为 `phrase`。
- 资源版本：`dare_words.js?v=3`、`dare_words.css?v=2`、`dare_words.html?v=2`，首页 `game_assets.js?v=253`。
- 验证：真实服务端跑通翻牌 → 点选拼词 → 抢答 → 表决；点 2 张卡时提示「至少 3 个字。」且按钮禁用，点第 3 张后按钮亮起并显示「✓ 3 个字，全部来自桌面」，点已选区的字可取回并重新编号，点空白处清空全部，抢答提交后服务端收到的词句与界面一致。
- 视口 320 / 390 / 1024 / 1440 px：均无横向溢出、无板块重叠；已选字卡在四档下都单行显示，手机端 36×36、桌面端 40×40；320px 页面高度由 833px 降到 780px（刚好一屏）。控制台与网络无错误。

## 开局可选最短词句 3 / 4 / 5 字（2026-11-18）

- 需求：原规则把「至少 3 个字」写死在代码里，现在改为开局可选 3、4、5 个字。
- 后端 `game/dare_words.py`：`MIN_PHRASE_CHARS` 常量换成 `MIN_PHRASE_CHOICES = (3, 4, 5)` 与 `DEFAULT_MIN_PHRASE_CHARS = 3`；`CONFIG_SCHEMA` 增加 `min_chars` 枚举；`init_game` 把 `config` 归一化为 `{deck_size, min_chars}` 并写入 `state["min_chars"]`，非整数或越界值直接抛错（挡住 JSON Schema 里 `3.0` 与 `true` 这类相等但类型不对的值）。
- 所有下限判定改为读状态：`validate_phrase`（报错文案「至少要用 N 个字。」）、`get_legal_actions`（桌面不足 N 张不能抢答）、`_is_game_over`（牌堆空且桌面不足 N 张才自动结束）、`get_public_view` 的 `min_chars`。
- 存档：`deserialize` 接受旧档（既无 `config.min_chars` 也无 `state.min_chars`）并归一化为 3；`config` 与 `state.min_chars` 不一致视为篡改。
- Bot：新增 `BOT_PHRASES_LONG`（10 条 5 字词组，仅在最短 5 字时启用，3 / 4 字局节奏不变），并给 `BOT_PATTERNS` 补 15 条 4–5 槽模板。补的模板里有一半不含动词槽，因此 60 张短牌堆（没有任何动作字）也能凑出 4 / 5 字词。词库与模板按 `len(phrase) >= min_chars` 过滤。
- 前端：房间设置新增「最短词句 Min chars」下拉（3 个字 · 经典 / 4 个字 / 5 个字 · 最难），`getDareWordsConfig()` 一并提交 `min_chars`；已选字卡区的占位文案改为按当前下限动态生成；Help 的流程与抢答章节、Explain 的 `claim` 条目改写为「房间设置选定的字数」。资源版本 `dare_words.js?v=5`、`dare_words.html?v=3`，首页 `game_assets.js?v=258`。
- 测试：`tests/test_dare_words.py` 新增下限门槛、结束阈值随下限变化、存档保下限与旧档归一化、3 / 4 / 5 × 全副 / 短副 Bot 对局不卡死且每次抢答都不短于下限；`tests/test_dare_words_integration.py` 新增开局下发 `min_chars=5` 后 4 字抢答被拒、5 字抢答进入表决、`min_chars=6` 开局失败。

### 验收记录（2026-11-18）

- 修改文件：`game/dare_words.py`、`static/games/dare_words.{html,js}`、`static/game_assets.js`、`static/index.html`、`tests/test_dare_words.py`、`tests/test_dare_words_integration.py` 和本文件。
- 定向回归：`python3 -m unittest tests.test_dare_words tests.test_dare_words_integration tests.test_prepared_game_initialization tests.test_frontend_script_names tests.test_frontend_style_assets tests.test_game_dev_order tests.test_game_names tests.test_game_tags tests.test_ai_metadata tests.test_bot_threading` 共 61 项通过；`node --check static/games/dare_words.js`、`node scripts/smoke_load.cjs dare_words`、`git diff --check` 通过。
- 真实服务端浏览器验收（Chrome + playwright-core，脚本 `tmp/dw_viewport_check.cjs`）：320 / 390 / 1024 / 1440 px 四档各开一局**真实双人局**（无 Bot 干扰），逐档走完 开局设置 → 开始 → 交替翻 6 张 → 选 4 张被锁并提示「至少 5 个字。」→ 选第 5 张解锁 → 抢答 → 表决 → 结算暂停。四档均：面板真实可见、无横向溢出、翻牌与抢答按钮不重叠、桌面字列不压翻牌按钮、记分板与状态栏尺寸正常、结算显示 +5 张且暂停等 Next；52 项断言全通过，0 条 console / page 错误。
- 交互与文案：房间设置下拉真实提交 `min_chars`（`getDareWordsConfig()` 返回 `{deck_size,min_chars}`），开局后下拉锁定为所选值；已选字卡区占位文案随下限变为「点字卡拼出至少 5 个字」；点已选区的字可取回。
- 未检查：iOS / Android 真机；桌面宽度下 Room Control 默认收起为 Dock（`#roomControlsPanel.collapsed`，既有共享行为，牌堆下拉同样如此），验收时按玩家操作点开 Dock 后测量。
- 本机验收产生的房间只存在于运行中的服务内存里，`.data/` 未新增目录。

## 提示遮挡翻牌按钮修复（2026-11-11）

- 问题：桌面字列外层带 `data-dw-tip`，悬停字卡时事件冒泡到外层，提示被定位到整个字列区块的下方，正好压住「翻牌」按钮。
- 修复一：新增 `tipAnchor()`，命中 `button / a / input / select / textarea / label / [role=button]` 的元素一律不出提示。字卡和已选字卡本身可交互，按 DEV_GUIDE「有交互功能的元素点击后不出浮动提示」不再冒泡出外层提示；鼠标悬停、触摸点按和键盘聚焦三条路径都走同一个判定。
- 修复二：`showTip()` 改为依次尝试「锚点下方 → 锚点上方 → 视口底部」，用 `coversControl()` 逐个比对面板内所有按钮的矩形，只要会压住按钮就换位置；三处都压住时直接不显示，绝不遮挡可点元素。
- 结果：悬停任意字卡（含 `is-selected is-order` 状态）不再出现提示；悬停「桌面字列」标题或区块空白处时，提示自动翻到字列上方。
- 验证：320 / 390 / 1024 / 1440 px 四档实测，提示与按钮重叠数均为 0，提示框底边分别为 109 / 127 / 122 / 122 px，而翻牌按钮顶边在 327 / 260 / 279 / 279 px，四档都无横向溢出；牌堆数量等静态说明的提示仍正常显示。资源版本 `dare_words.js?v=4`，首页 `game_assets.js?v=254`。

## 单字池扩充（2026-11-22）

- `game/dare_words.py` 新增 `EXTRA_DECK_CHARACTERS`，恰好 `200` 个新的单字，不改变 `100 / 60` 张局长、最短词句设置、投票与计分规则。保留重复的高频基础字，避免纯随机抽样削弱基本组句能力；原 Bot 词库和模板仍可使用，词句语义仍由玩家投票判断。
- 新局保存本局初始牌堆，用于随机组牌后的读档守恒校验；保留原固定牌堆旧档兼容，新增信息不出现在任何玩家的公开视图中。
- 定向测试覆盖新增字数量、单字与唯一性、两个模式的随机组牌与高频字保留、新字翻牌和抢答计分、新旧存档往返与非法字/重复字篡改、房间广播中的剩余张数及隐藏牌堆隐私。
- 验证：`python3 -m unittest tests.test_dare_words tests.test_dare_words_integration` 共 `41` 项通过，`git diff --check` 通过；额外以 `20` 个随机种子覆盖 Full / Short × 最短 3 / 4 / 5 字，共 `120` 局 Bot 对局全部结束，开局与结束存档均能完整往返。
- 本次仅修改后端字池、测试与本文档，未改动前端资源或布局，无需刷新前端资源版本；不重复进行 UI 视口验收。

## 200 张与无尽模式（2026-11-23）

- 增加 `extended` 和 `endless` 配置，保留既有 Full / Short 和最短词句 3 / 4 / 5 字设置。无尽模式以 `100` 张为批次自动续牌，不清桌、不清分、保持翻牌顺序；累计翻牌数不再限制在单批大小以内。
- 同步中英文 Help、Explain、模式选择锁定、无尽计数提示和手动结束文案；长字列限制高度并内部滚动，点选不跳回顶部。不修改共享 CSS，资源版本更新为 `dare_words.js?v=6`、`dare_words.html?v=4`、`dare_words.css?v=3`，首页清单版本同步刷新。
- 修改文件：`game/dare_words.py`、`static/games/dare_words.{html,js,css}`、`static/game_assets.js`、`static/index.html`、`tests/test_dare_words.py`、`tests/test_dare_words_integration.py`、新增 `tests/dare_words.browser.cjs`，以及本文件。其他会话的本地改动保持原样。
- 定向检查：游戏与房间测试、前端样式 / Help / 脚本命名合约共 `61` 项通过；游戏 JS 与新增浏览器脚本的 `node --check`、`node scripts/smoke_load.cjs dare_words`、`git diff --check` 通过。
- 随机对局：`10` 个种子 × 最短 `3 / 4 / 5` 字，`90` 局有限模式 Bot 对局自然结束、`30` 局无尽模式持续到至少 `205` 次翻牌后由真人动作结束，全部通过结束存档往返校验。
- UI 验收：Chrome 在 `320 / 390 / 1024 / 1440 px` 各检查 Extended / Endless，合计 `8` 组真实双人局。覆盖房间配置提交与锁定、计数、Help 中英文模式说明、Explain 与 Escape、5 字抢答门槛、投票、得分、所有人 Next 后继续、200 张有限牌堆耗尽、无尽模式跨两次续牌、长字列滚动与选中位置保留、手动结束和 Play Again。页面无横向溢出、按钮不重叠、字列不压翻牌区，截图保存在忽略目录 `tmp/dare-words-modes/` 并逐档复核，未出现浏览器页面异常。
- `320 / 390 px` 触摸上下文额外发送真实触摸滑动事件，字列能独立滚动、页面位置不变且不误选字卡；惯性滚动停止后，选字仍保持字列滚动位置。
- 遵循 `DEV_GUIDE.md` 的按需加载、Help / Explain、非重叠、选字滚动位置和结算暂停要求；长字列使用内部滚动，以避免 200 张和无尽模式将抢答操作推至长页面底端。未检查 iOS / Android 实体设备；未重跑与本游戏无关的全量游戏回归，不宣称完成全项目的所有前端验收。

## 字池调整：删除难组词的字、提高常用字词频（2026-12-17）

- 需求：扩充字池里有一批字几乎只出现在固定词里（例如「葡」「萄」「橙」），单独上桌时谁都凑不出词句；同时希望常用字多出现一些。
- `game/dare_words.py`：
  - 新增 `BLOCKED_CHARACTERS`（20 个）并从 `EXTRA_DECK_CHARACTERS` 剔除，扩充池由 200 字降为 180 字。原 100 / 60 张牌堆、保底重复的高频字及其张数、最短词句设置、投票与计分规则全部不变。
  - 删除清单：葡 萄 橙 橘 蕉 麦 梨 / 醋 盐 饺 筷 锅 瓶 / 裤 鞋 帽 鼻 肚 骨 / 秒。
  - 新增 `COMMON_CHARACTERS`（87 个常用字）与 `COMMON_CHARACTER_EXTRA_COPIES = 3`：随机补位池里每个常用字放 4 份（1 基础份 + 3 加权份），其余字 1 份。常用字如果在该牌堆里已经是保底重复字，则不再加权，保证保底张数固定；短牌堆里只出现 1 张的保底字（人 / 天 / 上）照常加权。
  - 存档兼容：`_allowed_deck_counts` 按新补位池计算每批允许的最大张数，并允许被删除的字各保留 1 张，旧局存档仍能读回；新局不会发出这些字。
- 分布对比（2000 次随机组牌，单副牌平均张数）：
  - Full 100 张：保底高频字 28（不变）、常用字 19.3 → 44.7、其余 52.7 → 27.3；单个常用字平均出现 0.26 → 0.61 张，至少出现 1 张的概率 26% → 49%。
  - Short 60 张：保底 22、常用字 10.2 → 23.7、其余 27.8 → 14.3；单个常用字 0.16 → 0.37 张。
  - Extended 200 张：保底 28、常用字 46.2 → 106.7、其余 125.8 → 65.3；单个常用字 0.63 → 1.46 张。
- 验证：`python3 -m unittest tests.test_dare_words tests.test_dare_words_integration` 共 51 项通过；新增测试覆盖删除名单、常用字加权、被删字的旧存档可读与非法字拒绝；72 局 Bot 对局（3 / 4 / 5 字 × 三种有限牌堆 × 8 个种子）全部自然结束且存档往返一致；`git diff --check` 通过。
- 本次只改后端字池、测试与本文档，未改前端资源和布局，不需要刷新资源版本；未重跑浏览器验收。

## 判定方式：玩家投票 / Agent 判定（2026-12-21）

- 需求：在 Room 里选择抢答词句由「玩家投票」判定，还是由「Agent」判定它是否是一个合法的句子。
- 房间配置新增 `judge_mode`，枚举 `vote`（默认）/ `agent`，与其他配置一样在开局时提交并锁定，Play Again 与重新开局沿用。`CONFIG_SCHEMA` 增加该枚举，`init_game` 归一化后写入 `state["config"]` 与 `state["judge_mode"]`。
- 状态机：`judge_mode = agent` 时抢答后进入新阶段 `judging`，期间所有玩家都没有合法动作、Bot 也不行动，只有 Agent 能结算。`get_public_view` 下发 `judge_mode` 与 `claim.judging`。投票模式的流程不变。
- Agent 角色 `judge`（声明在 `SERVER_HOOKS`）：`output = structured`，返回 `{valid, reason}`；`required = True` 且没有 fallback，选择 Agent 判定后不会退回玩家投票。`agent_request` 只在 `judging` 阶段发起，决策键为 `judge:<game_token>:<round>:<window_id>`，同一个抢答只问一次，重试与读档直接回放。`agent_apply` 按 `valid` 复用 `_resolve_claim`：成立则收走字卡，不成立则字卡留在桌上并冷却抢答者。
- 裁判只看词句本身是不是一句成立的汉语（标准见文末「裁判标准：常见词句 + 正常句子」）；用字是否来自桌面、字数是否达标仍由服务端校验。词句作为数据放进 `context`，不拼进指令。
- 结算与历史新增 `judge`（`vote` / `agent`）与 `reason` 字段。前端在结算页显示「Agent 判定：成立 / 不成立」和理由，抢答记录带 🤖 标记。
- 开局守卫：`start_guard` 在选择 Agent 判定但房间尚未开启或配置 Agent 时拒绝开局并提示。房间可在 lobby 里通过新的通用事件 `agent:enable` 开启 Agent，前端在选择「Agent 判定」时自动调用，随后按现有流程发送本机 Agent 设置。
- 存档：旧档没有 `judge_mode` 时归一化为 `vote`；`judging` 阶段只允许出现在 Agent 判定的存档里，`voting` 阶段只允许出现在投票判定的存档里。
- 前端：房间设置新增「判定方式 Judge」下拉与状态提示（需要本机 Agent 设置 / 正在开启 / 已就绪），Agent 判定时抢答区显示「Agent 判定中」而不显示投票按钮。Help 与 Explain 同步补充。资源版本 `dare_words.js?v=7`、`dare_words.css?v=4`、`dare_words.html?v=5`，首页 `game_assets.js?v=725`、`room.js?v=app_v168`。
- 测试：`tests/test_dare_words.py` 新增 `DareWordsAgentJudgeTests`（配置校验、进入 `judging`、Agent 裁决成立 / 不成立、过期裁决丢弃、公开视图、投票模式不请求 Agent、Play Again 保模式、存档往返与篡改、开局守卫）；`tests/test_dare_words_integration.py` 新增目录标记、lobby 开关 Agent、Agent 模式开局守卫、Agent 裁决整条链路且任何 emit 不含 API key、失败阻塞后 Retry 恢复；`tests/test_agent_ui_contract.py` 新增 `agent:enable` 与判定控件契约。

### 验收记录（2026-12-21）

- 聚焦测试：`python3 -m unittest tests.test_dare_words tests.test_dare_words_integration tests.test_agent_room tests.test_agent_runtime tests.test_agent_ui_contract tests.test_server_hooks tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names tests.test_guandan_benchmark tests.test_game_dev_order tests.test_ai_metadata` 共 191 项通过（9 项跳过）。
- 前端检查：`node --check static/games/dare_words.js`、`node --check static/room.js`、`node scripts/smoke_load.cjs dare_words`、`git diff --check` 通过。
- 真实服务端 + 无头 Chrome 端到端（脚本在忽略目录 `tmp/dare_words_agent_e2e.mjs`，服务端用假 Agent 代替模型调用）：
  - 投票模式抢答、投票、结算保持不变。
  - lobby 里选择「Agent 判定」自动开启并配置房间 Agent，所有玩家的下拉与提示同步；切回「玩家投票」会关闭房间 Agent，再次开启会自动重发凭据。
  - 抢答后进入「Agent 判定中」且不显示投票按钮；Agent 判定成立与不成立都正确结算并显示理由。
  - Agent 失败时房间阻塞、显示蒙版与弹窗，点 Retry 恢复。
  - 全程 socket 负载不含 API key，页面无异常。
- 布局：`320 / 390 / 1024 / 1440 px` 四档检查了配置卡（未配置提示 + Agent settings 按钮 / 已就绪提示）、投票区、判定中区、结算区与蒙版，无横向溢出和重叠；截图在忽略目录 `tmp/dare_words_ui/`，已逐档目检。
- 未检查：真实模型端点调用（本机没有可用凭据，用假 Agent 验证协议与状态机）、iOS / Android 实体设备、`tests/dare_words.browser.cjs`（本机没有 Playwright，只更新了断言）。
- 完整套件：`python3 -m unittest` 共 7462 项，15 项失败 / 9 项跳过。失败的 15 项与改动前的基线完全一致（`ark_nova_integration` 5、`ark_nova_maps` 1、`bomb_busters_missions` 4、`halli_galli` 4、`room_session` 的 reopen 1），本次改动没有引入新的失败。

## 裁判标准：常见词句 + 正常句子（2026-12-21）

- 背景：Agent 判定上线后出现「男在国里」被拒而「鸟在肉里」通过的情况。两者都是 `N 在 N 里` 结构、内容都不合常理，说明最初的标准（「意思讲得通」「有创意但读得通都算成立」）在边界上不可操作；而且 Agent 每次只看当前一句，缺少一致性依据。标准先收紧为「只认常见词句」，但实际反馈过严：「你说旧车好」「你说旧车好慢」这类正常的临时造句也被拒。最终定为中间档：现成常见词句、以及结构完整、搭配自然、意思明确的正常句子都成立，只有硬凑、语序错乱、意思荒诞的组合不成立。
- 标准（`JUDGE_RULES`、`JUDGE_ROLE.responsibility` 与请求 `prompt`）：
  - 成立（满足任意一条）：
    - 现成词句：常见词语、成语、俗语、惯用语、固定搭配的短语、耳熟能详的短句。
    - 正常句子：结构完整、语序正常、词语搭配自然、意思明确，读起来就是一句正常的日常汉语，哪怕是这一局临时用桌上的字拼出来的；规则里直接给出正例「你说旧车好」「你说旧车好慢」。
  - 不成立：只是把几个字硬凑在一起、词语之间不搭配；只有语法骨架而内容荒诞或没有确定意思（反例「男在国里」「鸟在肉里」）；语序错乱、成分残缺到读不成句、无意义罗列；谐音、拆字、玩梗式的组合。
  - 明确「语法骨架成立不等于成立，还要看搭配和意思」，不要求现实中一定发生过，也不要求常见。
  - 兜底方向改为「拿不准时倾向于成立」，只有明显读不通或明显是硬凑时才判不成立。
  - 理由要求以「成立：」或「不成立：」开头，不超过 60 个字。
- 一致性：`_agent_request` 的 `context` 带 `previous_verdicts`，由 `_recent_verdicts` 从 `state["history"]` 取本局最近 8 条 Agent 裁决（只取 Agent 裁决、排除结束条目）；规则要求同类词句结论一致，并声明先例只供保持一致、不改变标准。词句与先例都只作为数据放进 `context`，不拼进 system 或 prompt。
- 前端：Help（流程 / 表决与结算，中英双语）、Explain（`claim` / `judge`）、大厅判定提示与判定中提示同步为「常见词句和读得通、意思明确的正常句子算成立」；大厅每个 Agent 状态分支都带上这条标准。资源版本 `dare_words.js?v=10`、`dare_words.html?v=7`，首页 `game_assets.js?v=736`。
- 测试：`tests/test_dare_words.py` 的规则文本用例断言新边界（正反例、「拿不准时倾向于成立」、理由前缀「成立：」/「不成立：」），并保留先例随请求下发、先例上限与只取 Agent 裁决、词句只作为数据进入请求三个用例。

### 验收记录（2026-12-21，中间档）

- 聚焦测试：`python3 -m unittest tests.test_dare_words tests.test_dare_words_integration tests.test_agent_room tests.test_agent_runtime tests.test_agent_ui_contract tests.test_server_hooks tests.test_help_contract tests.test_frontend_style_assets tests.test_frontend_script_names` 共 170 项通过（9 项跳过是缺 Playwright 的浏览器测试）。
- 前端检查：`python3 -m py_compile game/dare_words.py`、`node --check static/games/dare_words.js`、`node scripts/smoke_load.cjs dare_words`、`git diff --check` 通过。
- 端到端（无头 Chrome + 假 Agent，脚本在忽略目录 `tmp/dare_words_agent_e2e.mjs`）：18 步全过，无页面异常，socket 负载不含 API key。服务端收到的请求带中间档规则与新 prompt；同一局第二次判定时 `context.previous_verdicts` 带上了第一次的词句与结论（`tmp/dare_words_ui/agent_calls.jsonl`）。在结算理由上点 Explain 弹出的判定标准也是中间档。
- 文案与布局（`tmp/dw_judge_text_check.mjs`）：大厅提示、判定中提示、中英文 Help 六个标签页、大厅 Explain 都含「读得通、意思明确的正常句子」，且不再出现「只认常见词句」；`320 / 390 / 1024 / 1440 px` 下判定提示与 Agent settings 按钮都在配置卡内、无重叠、无横向溢出，Help 与 Explain 弹窗在 320px 不溢出；截图在 `tmp/dare_words_ui/judge-*.png`，已目检 320px 与 1024px。
- 未检查：真实模型端点（本机没有可用凭据，中间档规则对真实模型的约束力没有实测）；iOS / Android 实体设备；完整测试套件未重跑（本次只改裁判规则、请求上下文、前端文案与对应测试）。
- 后续可考虑：Agent 判定下 Bot 找不到现成词时用模板拼句的兜底抢答仍可能被判不成立，可改为只抢答词库里的现成词句（本次未改，避免顺带改变对局节奏）。

## 裁判标准补充：允许口语省略、禁生搬人名、禁名词堆叠（2026-12-22）

- 背景：实际对局里出现「路温是在好好说话」这种把不相干的字硬拼成人名的抢答，以及「小鸟和我妹」「云和月和风」这种名词并列；同时「在好好说话」「他想在高三」这类省略了主语或谓语的口语表达被误伤。原来的「结构完整」要求和「成分残缺到读不成句」的反例与玩家预期不符。
- `game/dare_words.py`：
  - `JUDGE_RULES` 的「成立」新增一条「口语省略」：日常口语里省略主语、谓语等成分是正常的，按口语读得通、意思讲得通就成立（正例「在好好说话」「他想在高三」）；原来的「结构完整」与「成分残缺到读不成句」删除。
  - 「不成立」新增两条：「简单堆叠名词」（名词并列或用「和/与/跟」串起来、没有谓语且不是固定用法，反例「小鸟和我妹」「云和月和风」）与「生搬人名」（把不相干的字硬拼成一个人名，反例「路温是在好好说话」）。「老」「小」加姓拼成的称呼（如「老王」「小王」）同样算生搬人名、不成立，只有这个组合本身是有独立含义的普通词语（如「小马」「老虎」）时才按普通词语判断。
  - 现成词句条补充「固定用法里的名词并列成立」（正例「风花雪月」）。
  - 判定方法补一句「成分省略也不等于不成立」；兜底方向不变（拿不准时倾向于成立），但把「明显堆叠名词」「明显生搬人名」列为应判不成立的情形。
  - `JUDGE_ROLE.responsibility` 与请求 `prompt` 同步改为「口语句子（允许合理省略主语或谓语）」。
- 前端：Help（流程 / 表决与结算）、Explain（`claim` / `judge`）与大厅判定提示同步为新标准。资源版本 `dare_words.js?v=11`，首页 `game_assets.js?v=765`。
- 文档：`designs/introduce_ai.md` 的「第一个接入：胆敢造词（judge）」同步更新裁判标准。
- Bot 词库：含人名的「老王家」「老王家有猫」换成「城里人」「山上有老虎」，避免 Bot 抢答被新规则判不成立。
- 测试：`tests/test_dare_words.py` 新增 `test_agent_rules_allow_ellipsis_and_reject_names_and_noun_lists`，断言三条规则的正反例都在规则文本里、旧的「结构完整」「成分残缺」不再出现、请求 prompt 提到省略主语或谓语、「老/小+姓」不再放行、Bot 词库里不含「老王」。
- 验证：聚焦测试 `tests.test_dare_words` 等通过（数量见本次回复）；`node --check static/games/dare_words.js`、`node scripts/smoke_load.cjs dare_words`、`git diff --check` 通过。未检查：真实模型端点（本机没有可用凭据，新规则对真实模型的约束力没有实测）、浏览器视口验收与文案布局复核、iOS / Android 实体设备。

## 裁判标准再补充：对口语更有包容性（2026-12-22）

- 需求：「你姐话是多」这类日常聊天、网络口语、带方言色彩或话题在前的说法被误判不成立，标准对口语还不够宽容。
- `game/dare_words.py`：
  - `JUDGE_RULES` 的「成立」新增一条「口语说法」：日常聊天、网络口语、带方言色彩或话题在前的口语语序，只要母语者一听就懂就算成立，不要求像书面语那样工整（正例「你姐话是多」）。
  - 「正常句子」与判定方法从「按正常语序」改为「按日常口语读」，并写明「成分省略、口语语序也不等于不成立」；「语序错乱」后补一句「口语里话题在前之类的语序不算错乱」。
  - 「硬凑」的判据从「现实中没人这么说」改为「按口语读也读不通」；「玩梗」收窄为「只是玩梗而没有实在意思的组合」，避免误伤有实在意思的网络口语。
  - `JUDGE_ROLE.responsibility` 与请求 `prompt` 同步加上「允许口语语序」。
- 前端：Help（流程 / 表决与结算）、Explain（`claim` / `judge`）补充「口语化或带点方言的说法也成立」。资源版本 `dare_words.js?v=13`，首页 `game_assets.js?v=770`。
- 文档：`designs/introduce_ai.md` 的「第一个接入：胆敢造词（judge）」同步更新。
- 测试：`test_agent_rules_allow_ellipsis_and_reject_names_and_noun_lists` 增加断言「口语说法」「你姐话是多」「口语语序也不等于不成立」都在规则里、请求 prompt 提到口语语序。
- 验证：聚焦测试 108 项通过（10 项跳过）；`node --check static/games/dare_words.js`、`node scripts/smoke_load.cjs dare_words`、`git diff --check` 通过。未检查：真实模型端点（本机没有可用凭据）、浏览器视口验收与文案布局复核、iOS / Android 实体设备。
